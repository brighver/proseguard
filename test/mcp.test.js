import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMcpServer, handleMessage } from '../src/mcp.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const bin = path.join(root, 'bin', 'proseguard.js');

test('initialize echoes the protocol version and advertises tools', () => {
  const response = handleMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1.0.0' } },
  });
  assert.equal(response.result.protocolVersion, '2025-06-18');
  assert.equal(response.result.serverInfo.name, 'proseguard');
  assert.ok(response.result.capabilities.tools);
  assert.match(response.result.instructions, /audit_text/);
});

test('notifications do not produce a response', () => {
  assert.equal(handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.equal(handleMessage({ jsonrpc: '2.0', method: 'notifications/cancelled', params: {} }), null);
});

test('tools/list exposes audit_text and list_rules', () => {
  const response = handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const names = response.result.tools.map((tool) => tool.name);
  assert.deepEqual(names, ['audit_text', 'list_rules']);
  const audit = response.result.tools[0];
  assert.deepEqual(audit.inputSchema.required, ['text']);
});

test('tools/call audit_text returns findings and structured content', () => {
  const response = handleMessage({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'audit_text', arguments: { text: 'Please recieve it.', kind: 'text' } },
  });
  const payload = response.result.structuredContent;
  assert.equal(payload.kind, 'text');
  assert.equal(payload.findings[0].code, 'SPELL-02');
  assert.equal(payload.summary.errors, 1);
  assert.match(response.result.content[0].text, /SPELL-02/);
});

test('tools/call audit_text supports markdown and commit kinds', () => {
  const markdown = handleMessage({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: {
      name: 'audit_text',
      arguments: { text: '```\nPlease recieve it.\n```', kind: 'markdown' },
    },
  });
  assert.equal(markdown.result.structuredContent.findings.length, 0);

  const commit = handleMessage({
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: {
      name: 'audit_text',
      arguments: { text: 'feat: adding CSV export', kind: 'commit' },
    },
  });
  const codes = commit.result.structuredContent.findings.map((finding) => finding.code);
  assert.ok(codes.includes('COMMIT-03'));
});

test('tools/call list_rules filters by category and severity', () => {
  const response = handleMessage({
    jsonrpc: '2.0',
    id: 6,
    method: 'tools/call',
    params: { name: 'list_rules', arguments: { category: 'style', severity: 'warn' } },
  });
  const rules = response.result.structuredContent.rules;
  assert.ok(rules.length > 0);
  assert.ok(rules.every((rule) => rule.category === 'style' && rule.severity === 'warn'));
  assert.ok(rules.some((rule) => rule.code === 'STYLE-01'));
});

test('unknown methods and tools return JSON-RPC errors', () => {
  const unknownMethod = handleMessage({ jsonrpc: '2.0', id: 7, method: 'does/not/exist' });
  assert.equal(unknownMethod.error.code, -32601);
  const unknownTool = handleMessage({
    jsonrpc: '2.0',
    id: 8,
    method: 'tools/call',
    params: { name: 'nope', arguments: {} },
  });
  assert.equal(unknownTool.error.code, -32602);
});

test('invalid tool arguments return an error without crashing the server', () => {
  for (const args of [null, [], {}, { text: 42 }, { text: 'ok', kind: 'invalid' }, { text: 'ok', extra: true }]) {
    const response = handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'audit_text', arguments: args } });
    assert.equal(response.error.code, -32602);
  }
  const invalidFilter = handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_rules', arguments: { category: 'invalid' } } });
  assert.equal(invalidFilter.error.code, -32602);
  const server = createMcpServer();
  const responses = server.push('{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"audit_text","arguments":null}}\n{"jsonrpc":"2.0","id":4,"method":"ping"}\n');
  assert.equal(JSON.parse(responses[0]).error.code, -32602);
  assert.deepEqual(JSON.parse(responses[1]).result, {});
});

test('createMcpServer handles chunked newline-delimited JSON', () => {
  const server = createMcpServer();
  assert.deepEqual(server.push('{"jsonrpc":"2.0","id":1,"method":"pi'), []);
  const responses = server.push('ng"}\nnot json\n');
  assert.equal(responses.length, 2);
  assert.deepEqual(JSON.parse(responses[0]).result, {});
  assert.equal(JSON.parse(responses[1]).error.code, -32700);
});

test('proseguard mcp speaks JSON-RPC over stdio', () => {
  const requests = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'audit_text', arguments: { text: 'Please recieve it.', kind: 'text' } },
    },
  ];
  const input = `${requests.map((request) => JSON.stringify(request)).join('\n')}\n`;
  const result = spawnSync(process.execPath, [bin, 'mcp'], { cwd: root, encoding: 'utf8', input });
  assert.equal(result.status, 0);
  const responses = result.stdout.trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(responses.length, 3);
  assert.equal(responses[0].id, 1);
  assert.equal(responses[1].id, 2);
  const findings = responses[2].result.structuredContent.findings;
  assert.equal(findings[0].code, 'SPELL-02');
});
