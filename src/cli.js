import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintText as lintTextWith, lintCommitMessage as lintCommitWith, fixText as fixTextWith } from './lint.js';
import { loadConfig, isExcluded, settingsForTarget } from './config.js';
import { allRules } from './rules/index.js';
import { formatPretty, toJson, toSarif } from './report.js';
import { runMcpServer } from './mcp.js';
import { loadBaseline, writeBaseline, findingKey } from './baseline.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(path.resolve(here, '../package.json'), 'utf8'));

const MARKDOWN_EXT = new Set(['.md', '.markdown', '.mdx']);

const HELP = `proseguard ${pkg.version} - natural English for developer artifacts

Usage:
  proseguard lint [options] <file...>
  proseguard lint --commit-msg <file>
  proseguard lint --fix <file...>
  proseguard rules [--json]
  proseguard init
  proseguard explain <CODE>
  proseguard validate-config [file]
  proseguard baseline create [file...]
  proseguard mcp
  proseguard --help | --version

Lint options:
  --commit-msg <file>   Lint a commit message file (e.g. .git/COMMIT_EDITMSG).
                        Use - to read from stdin.
  --fix                 Rewrite safe, map-based fixes in place (files and
                        commit-message files). With - it prints the fixed text.
  --fail-on <level>     Exit 1 when a finding at this severity or higher
                        exists: error, warn, or info. Default: error.
  --json                Print machine-readable JSON.
  --sarif               Print SARIF 2.1.0 for code scanning.
  --no-color            Disable ANSI colors.
  --config <file>       Use this configuration file.
  --no-config           Ignore project configuration.

Lint input:
  .md, .markdown, .mdx files are checked as Markdown (code fences and inline
  code are skipped). Other files are checked as plain text. Use - to read
  plain text from stdin.

Examples:
  proseguard lint README.md docs/guide.md
  proseguard lint --fix README.md
  proseguard lint --commit-msg .git/COMMIT_EDITMSG
  git log -1 --pretty=%B | proseguard lint --commit-msg -

Suppressing a false positive:
  Put "proseguard-ignore <CODE> -- <reason>" on the same line or the line above
  the finding (inside a comment when the file is code).

MCP server:
  Run "proseguard mcp" to start a stdio MCP server with the tools audit_text
  and list_rules for Claude Code, Claude Desktop, Codex, and other clients.

Exit codes:
  0  no error-severity findings
  1  at least one error-severity finding
  2  usage or read error`;

function readStdin() {
  return readFileSync(0, 'utf8');
}

function readSource(target) {
  return target === '-' ? readStdin() : readFileSync(target, 'utf8');
}

export function formatRulesTable(rules) {
  const headers = ['CODE', 'SEVERITY', 'CATEGORY', 'DESCRIPTION'];
  const rows = rules.map((rule) => [rule.code, rule.severity, rule.category, rule.description ?? '']);
  const widths = headers.map((header, column) =>
    Math.max(header.length, ...rows.map((row) => row[column].length)),
  );
  const render = (cells) => cells.map((cell, column) => cell.padEnd(widths[column])).join('  ').trimEnd();
  return [
    render(headers),
    render(widths.map((width) => '-'.repeat(width))),
    ...rows.map(render),
  ].join('\n');
}

function parseLintArgs(args) {
  const options = {
    json: false,
    sarif: false,
    fix: false,
    failOn: 'error',
    color: Boolean(process.stdout.isTTY) && !process.env.NO_COLOR,
    commitMsg: null,
    targets: [],
    error: null,
    configPath: undefined,
    noConfig: false,
    baseline: null,
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--') {
      options.targets.push(...args.slice(index + 1));
      break;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--sarif') {
      options.sarif = true;
    } else if (arg === '--fix') {
      options.fix = true;
    } else if (arg === '--no-color') {
      options.color = false;
    } else if (arg === '--no-config') {
      options.noConfig = true;
    } else if (arg === '--baseline' || arg.startsWith('--baseline=')) {
      const value = arg === '--baseline' ? args[++index] : arg.slice('--baseline='.length);
      if (!value || value.startsWith('--')) { options.error = '--baseline needs a file path.'; return options; }
      options.baseline = value;
    } else if (arg === '--config' || arg.startsWith('--config=')) {
      const value = arg === '--config' ? args[++index] : arg.slice('--config='.length);
      if (!value || value.startsWith('--')) {
        options.error = '--config needs a file path.';
        return options;
      }
      options.configPath = value;
    } else if (arg === '--fail-on' || arg.startsWith('--fail-on=')) {
      const value = arg === '--fail-on' ? args[index + 1] : arg.slice('--fail-on='.length);
      if (arg === '--fail-on') index += 1;
      if (!['error', 'warn', 'info'].includes(value)) {
        options.error = `--fail-on must be error, warn, or info (got '${value ?? ''}').`;
        return options;
      }
      options.failOn = value;
    } else if (arg === '--commit-msg' || arg === '--commit-message') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        options.error = `${arg} needs a file path (or - for stdin).`;
        return options;
      }
      options.commitMsg = value;
      index += 1;
    } else if (arg.startsWith('--commit-msg=')) {
      options.commitMsg = arg.slice('--commit-msg='.length);
      if (!options.commitMsg) {
        options.error = '--commit-msg needs a file path (or - for stdin).';
        return options;
      }
    } else if (arg === '-') {
      options.targets.push('-');
    } else if (arg.startsWith('-')) {
      options.error = `Unknown option: ${arg}`;
      return options;
    } else {
      options.targets.push(arg);
    }
  }
  return options;
}

function runLint(args) {
  const options = parseLintArgs(args);
  if (options.error) {
    console.error(`proseguard: ${options.error}`);
    return 2;
  }

  if (options.noConfig && options.configPath !== undefined) {
    console.error('proseguard: --config and --no-config cannot be combined.');
    return 2;
  }
  let config;
  try {
    config = loadConfig({ configPath: options.configPath, noConfig: options.noConfig });
  } catch (error) {
    console.error(`proseguard: ${error.message}`);
    return 2;
  }
  const lintText = (text, target, opts = {}) => lintTextWith(text, { ...opts, ruleSettings: settingsForTarget(target, config), customRules: config.customRules, dictionary: config.dictionary });
  const lintCommitMessage = (text, target) => lintCommitWith(text, { ruleSettings: settingsForTarget(target, config), customRules: config.customRules, dictionary: config.dictionary });
  const fixText = (text, target, opts = {}) => fixTextWith(text, { ...opts, ruleSettings: settingsForTarget(target, config), customRules: config.customRules, dictionary: config.dictionary });

  const results = [];
  let baseline;
  if (options.baseline) {
    try { baseline = loadBaseline(options.baseline); }
    catch (error) { console.error(`proseguard: ${error.message}`); return 2; }
  }
  const severityRank = { error: 0, warn: 1, info: 2 };
  const threshold = severityRank[options.failOn] ?? 0;
  const hasFailure = (findings) => findings.some((finding) => severityRank[finding.severity] <= threshold);

  if (options.fix && (options.commitMsg === '-' || options.targets.includes('-'))) {
    if (options.json || options.targets.length > 1) {
      console.error('proseguard: --fix with stdin cannot be combined with --json or other file paths.');
      return 2;
    }
  }

  const finish = () => {
    if (baseline) for (const result of results) result.findings = result.findings.filter((finding) => !baseline.has(findingKey(result.file, finding)));
    if (options.json && options.sarif) {
      console.error('proseguard: --json and --sarif cannot be combined.');
      return 2;
    } else if (options.sarif) {
      console.log(JSON.stringify(toSarif(results), null, 2));
    } else if (options.json) {
      console.log(JSON.stringify(toJson(results), null, 2));
    } else {
      console.log(formatPretty(results, { color: options.color }));
    }
    return results.some(({ findings }) => hasFailure(findings)) ? 1 : 0;
  };

  if (options.commitMsg) {
    if (options.targets.length > 0) {
      console.error('proseguard: use either --commit-msg or file paths, not both.');
      return 2;
    }
    if (isExcluded(options.commitMsg, config)) return finish();
    let text;
    try {
      text = readSource(options.commitMsg);
    } catch (error) {
      console.error(`proseguard: cannot read ${options.commitMsg}: ${error.message}`);
      return 2;
    }
    if (options.fix) {
      const fixed = fixText(text, options.commitMsg, { commit: true });
      if (options.commitMsg === '-') {
        process.stdout.write(fixed.text);
        return hasFailure(lintCommitMessage(fixed.text, options.commitMsg)) ? 1 : 0;
      }
      try {
        if (fixed.fixed > 0) writeFileSync(options.commitMsg, fixed.text, 'utf8');
      } catch (error) {
        console.error(`proseguard: cannot write ${options.commitMsg}: ${error.message}`);
        return 2;
      }
      results.push({
        file: options.commitMsg,
        findings: lintCommitMessage(fixed.text, options.commitMsg),
        fixed: fixed.fixed,
      });
      return finish();
    }
    results.push({
      file: options.commitMsg === '-' ? 'COMMIT_EDITMSG' : options.commitMsg,
      findings: lintCommitMessage(text, options.commitMsg),
    });
    return finish();
  }

  if (options.targets.length === 0) {
    console.error('proseguard: no files given. Try `proseguard lint README.md` or `proseguard --help`.');
    return 2;
  }

  for (const target of options.targets) {
    if (isExcluded(target, config)) continue;
    let text;
    try {
      text = readSource(target);
    } catch (error) {
      console.error(`proseguard: cannot read ${target}: ${error.message}`);
      return 2;
    }

    if (target === '-') {
      if (options.fix) {
        const fixed = fixText(text, target);
        process.stdout.write(fixed.text);
        return hasFailure(lintText(fixed.text, target)) ? 1 : 0;
      }
      results.push({ file: 'stdin', findings: lintText(text, target) });
      continue;
    }

    const markdown = MARKDOWN_EXT.has(path.extname(target).toLowerCase());
    if (options.fix) {
      const fixed = fixText(text, target, { markdown });
      try {
        if (fixed.fixed > 0) writeFileSync(target, fixed.text, 'utf8');
      } catch (error) {
        console.error(`proseguard: cannot write ${target}: ${error.message}`);
        return 2;
      }
      results.push({
        file: target,
        findings: lintText(fixed.text, target, { markdown }),
        fixed: fixed.fixed,
      });
    } else {
      results.push({ file: target, findings: lintText(text, target, { markdown }) });
    }
  }

  return finish();
}

export async function main(argv) {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    console.log(HELP);
    return 0;
  }
  if (command === '--version' || command === '-v') {
    console.log(pkg.version);
    return 0;
  }
  if (command === 'lint') return runLint(rest);
  if (command === 'mcp') return runMcpServer();
  if (command === 'init') {
    const filename = path.resolve('.proseguard.json');
    try {
      if (existsSync(filename)) { console.error(`proseguard: ${filename} already exists.`); return 2; }
      writeFileSync(filename, '{\n  "extends": "recommended",\n  "rules": {},\n  "exclude": ["vendor/**"]\n}\n', 'utf8');
      console.log(`Created ${filename}`);
      return 0;
    } catch (error) { console.error(`proseguard: cannot create ${filename}: ${error.message}`); return 2; }
  }
  if (command === 'validate-config') {
    if (rest.length > 1) { console.error('proseguard: validate-config accepts at most one file path.'); return 2; }
    try {
      const config = loadConfig({ configPath: rest[0] });
      console.log(`Configuration is valid (${Object.keys(config.rules).length} rule override${Object.keys(config.rules).length === 1 ? '' : 's'}, ${config.customRules.length} custom rule${config.customRules.length === 1 ? '' : 's'}).`);
      return 0;
    } catch (error) { console.error(`proseguard: ${error.message}`); return 2; }
  }
  if (command === 'baseline') {
    if (rest[0] !== 'create') { console.error('proseguard: use `baseline create [file...]`.'); return 2; }
    const targetArgs = rest.slice(1);
    if (!targetArgs.length) { console.error('proseguard: baseline create needs at least one file.'); return 2; }
    const outputIndex = targetArgs.indexOf('--output');
    const output = outputIndex >= 0 ? targetArgs[outputIndex + 1] : '.proseguard-baseline.json';
    const targets = outputIndex >= 0 ? targetArgs.slice(0, outputIndex) : targetArgs;
    if (!output || !targets.length) { console.error('proseguard: baseline create needs files and an output path.'); return 2; }
    const status = runLint([...targets, '--json']);
    if (status === 2) return status;
    try {
      const config = loadConfig();
      const generated = [];
      for (const target of targets) {
        if (isExcluded(target, config)) continue;
        let text;
        try { text = readSource(target); } catch (error) { console.error(`proseguard: cannot read ${target}: ${error.message}`); return 2; }
        const markdown = MARKDOWN_EXT.has(path.extname(target).toLowerCase());
        generated.push({ file: target, findings: lintTextWith(text, { markdown, ruleSettings: settingsForTarget(target, config), customRules: config.customRules, dictionary: config.dictionary }) });
      }
      writeBaseline(output, generated);
      console.log(`Created ${output} with ${generated.reduce((sum, item) => sum + item.findings.length, 0)} finding(s).`);
      return 0;
    } catch (error) { console.error(`proseguard: cannot write baseline: ${error.message}`); return 2; }
  }
  if (command === 'explain') {
    if (rest.length !== 1 || !/^[A-Z][A-Z0-9]*-\d+$/.test(rest[0])) { console.error('proseguard: explain needs one rule code, for example SPELL-02.'); return 2; }
    const rule = allRules.find((item) => item.code === rest[0].toUpperCase());
    if (!rule) { console.error(`proseguard: unknown rule ${rest[0]}.`); return 2; }
    console.log(`${rule.code}  ${rule.description}`);
    console.log(`Category  ${rule.category}`);
    console.log(`Severity  ${rule.severity}`);
    console.log(`Message   ${rule.message ?? rule.description}`);
    if (rule.examples?.bad?.length) { console.log('\nExamples to review'); for (const example of rule.examples.bad) console.log(`  ${example}`); }
    if (rule.examples?.good?.length) { console.log('\nBetter examples'); for (const example of rule.examples.good) console.log(`  ${example}`); }
    console.log(`\nSuppress with proseguard-ignore ${rule.code} -- reason`);
    return 0;
  }
  if (command === 'rules') {
    if (rest.includes('--json')) {
      const payload = allRules.map(({ code, severity, category, description }) => ({
        code,
        severity,
        category,
        description,
      }));
      console.log(JSON.stringify(payload, null, 2));
      return 0;
    }
    console.log(formatRulesTable(allRules));
    console.log(`\n${allRules.length} rules.`);
    return 0;
  }
  console.error(`proseguard: unknown command '${command}'. Try \`proseguard --help\`.`);
  return 2;
}
