import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintText, lintCommitMessage } from './lint.js';
import { allRules } from './rules/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(path.resolve(here, '../package.json'), 'utf8'));

const DEFAULT_PROTOCOL = '2025-06-18';

const TOOLS = [
  {
    name: 'audit_text',
    description:
      'Audit English developer text, Markdown, or a commit message with the deterministic proseguard rule set (STYLE, WORD, SPELL, COMMIT). Returns findings with line, column, severity, code, and suggested replacement when one exists.',
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'The text to audit.',
        },
        kind: {
          type: 'string',
          enum: ['text', 'markdown', 'commit'],
          default: 'text',
          description:
            'How to parse the text. markdown skips code fences and inline code; commit applies the COMMIT rules to a commit message.',
        },
      },
      required: ['text'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_rules',
    description:
      'List every proseguard rule with its code, severity, category, and description. Optionally filter by category or severity.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['style', 'word', 'spell', 'commit'],
          description: 'Only return rules in this category.',
        },
        severity: {
          type: 'string',
          enum: ['error', 'warn', 'info'],
          description: 'Only return rules with this severity.',
        },
      },
      additionalProperties: false,
    },
  },
];

function summarize(findings) {
  const summary = { errors: 0, warnings: 0, infos: 0, total: findings.length };
  for (const finding of findings) {
    if (finding.severity === 'error') summary.errors += 1;
    else if (finding.severity === 'warn') summary.warnings += 1;
    else summary.infos += 1;
  }
  return summary;
}

function formatFindings(label, findings) {
  if (findings.length === 0) return `${label}: no findings.`;
  const lines = findings.map(
    (finding) =>
      `${finding.line}:${finding.column} [${finding.severity}] ${finding.code} ${finding.message}`,
  );
  const summary = summarize(findings);
  lines.push(
    '',
    `${findings.length} finding(s): ${summary.errors} error(s), ${summary.warnings} warning(s), ${summary.infos} info.`,
  );
  return lines.join('\n');
}

function callTool(name, args = {}) {
  if (name === 'audit_text') {
    const text = typeof args.text === 'string' ? args.text : '';
    const kind = ['text', 'markdown', 'commit'].includes(args.kind) ? args.kind : 'text';
    const findings =
      kind === 'commit'
        ? lintCommitMessage(text)
        : lintText(text, { markdown: kind === 'markdown' });
    return {
      content: [{ type: 'text', text: formatFindings(`audit_text (${kind})`, findings) }],
      structuredContent: { kind, findings, summary: summarize(findings) },
      isError: false,
    };
  }

  if (name === 'list_rules') {
    let rules = allRules;
    if (args.category) rules = rules.filter((rule) => rule.category === args.category);
    if (args.severity) rules = rules.filter((rule) => rule.severity === args.severity);
    const plain = rules.map(({ code, category, severity, description }) => ({
      code,
      category,
      severity,
      description,
    }));
    const text = `${plain
      .map((rule) => `${rule.code} [${rule.severity}] ${rule.category}: ${rule.description}`)
      .join('\n')}\n\n${plain.length} rule(s).`;
    return {
      content: [{ type: 'text', text }],
      structuredContent: { rules: plain },
      isError: false,
    };
  }

  return null;
}

export function handleMessage(message) {
  const { id, method, params } = message ?? {};
  const isNotification = id === undefined || id === null;
  const respond = (result) => (isNotification ? null : { jsonrpc: '2.0', id, result });
  const fail = (code, text) =>
    isNotification ? null : { jsonrpc: '2.0', id, error: { code, message: text } };

  switch (method) {
    case 'initialize':
      return respond({
        protocolVersion: params?.protocolVersion || DEFAULT_PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'proseguard', version: pkg.version },
        instructions:
          'Call audit_text with English text, Markdown, or a commit message to get deterministic proseguard findings. Call list_rules to inspect the rule set. Fix every error; review warn and info in context.',
      });
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return null;
    case 'ping':
      return respond({});
    case 'tools/list':
      return respond({ tools: TOOLS });
    case 'tools/call': {
      const name = params?.name;
      const args = params?.arguments === undefined ? {} : params.arguments;
      if (name !== 'audit_text' && name !== 'list_rules') return fail(-32602, `Unknown tool: ${name}`);
      if (!args || typeof args !== 'object' || Array.isArray(args)) return fail(-32602, 'Tool arguments must be an object.');
      const allowed = name === 'audit_text' ? ['text', 'kind'] : ['category', 'severity'];
      if (Object.keys(args).some((key) => !allowed.includes(key)) ||
          (name === 'audit_text' && (typeof args.text !== 'string' || (args.kind !== undefined && !['text', 'markdown', 'commit'].includes(args.kind)))) ||
          (name === 'list_rules' && ((args.category !== undefined && !['style', 'word', 'spell', 'commit'].includes(args.category)) ||
                                    (args.severity !== undefined && !['error', 'warn', 'info'].includes(args.severity))))) {
        return fail(-32602, 'Invalid tool arguments.');
      }
      const result = callTool(name, args);
      if (!result) return fail(-32602, `Unknown tool: ${params?.name}`);
      return respond(result);
    }
    default:
      return fail(-32601, `Method not found: ${method}`);
  }
}

export function createMcpServer() {
  let buffer = '';
  return {
    push(chunk) {
      buffer += chunk;
      const responses = [];
      let newline;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          responses.push(
            JSON.stringify({
              jsonrpc: '2.0',
              id: null,
              error: { code: -32700, message: 'Parse error' },
            }),
          );
          continue;
        }
        const response = handleMessage(message);
        if (response) responses.push(JSON.stringify(response));
      }
      return responses;
    },
  };
}

export function runMcpServer() {
  return new Promise((resolve) => {
    const server = createMcpServer();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      for (const response of server.push(chunk)) process.stdout.write(`${response}\n`);
    });
    process.stdin.on('end', () => resolve(0));
    process.stdin.on('error', () => resolve(0));
  });
}
