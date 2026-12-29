import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendFileSync, writeFileSync } from 'node:fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// A multiline input uses one path per line, allowing spaces in filenames.
export function parseInputFiles(input) {
  if (!input.trim()) return [];
  return input.includes('\n') ? input.split(/\r?\n/).filter(Boolean) : input.trim().split(/\s+/);
}

export function changedFiles(env, run = spawnSync) {
  const base = env.EVENT_NAME === 'pull_request' ? env.PR_BASE_SHA : env.PUSH_BEFORE;
  if (!base || /^0+$/.test(base)) return [];
  const result = run('git', ['diff', '--name-only', '-z', '--diff-filter=ACMR', base, 'HEAD', '--', '*.md', '*.markdown', '*.mdx', '*.txt'], { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    throw new Error(result.error?.message || result.stderr?.trim() || 'git diff failed');
  }
  return result.stdout.split('\0').filter(Boolean);
}

export function runAction(env = process.env, run = spawnSync) {
  const failOn = env.INPUT_FAIL_ON || 'error';
  if (!['error', 'warn', 'info'].includes(failOn)) {
    console.error('proseguard: fail-on must be error, warn, or info.');
    return 2;
  }
  let files;
  try {
    files = env.INPUT_FILES?.trim() ? parseInputFiles(env.INPUT_FILES) : changedFiles(env, run);
  } catch (error) {
    console.error(`proseguard: cannot determine changed files: ${error.message}`);
    return 2;
  }
  const findings = [];
  const lint = (...args) => {
    const baselineArgs = env.INPUT_BASELINE ? ['--baseline', env.INPUT_BASELINE] : [];
    const result = run(process.execPath, [path.join(root, 'bin/proseguard.js'), 'lint', '--json', '--fail-on', failOn, ...baselineArgs, ...args], { encoding: 'utf8' });
    if (result.error) console.error(`proseguard: ${result.error.message}`);
    if (result.stdout) {
      try { findings.push(...JSON.parse(result.stdout).results.flatMap((item) => item.findings.map((finding) => ({ ...finding, file: item.file })))); }
      catch { console.error(result.stdout); }
    }
    return result.error || result.status === null ? 2 : result.status;
  };
  let status = 0;
  if (env.INPUT_COMMIT_MSG) status = Math.max(status, lint('--commit-msg', env.INPUT_COMMIT_MSG));
  if (files.length) status = Math.max(status, lint('--', ...files));
  else if (!env.INPUT_COMMIT_MSG) console.log('proseguard: no Markdown or text files to lint; set the files input to lint specific paths.');
  for (const finding of findings) {
    const command = finding.severity === 'error' ? 'error' : finding.severity === 'warn' ? 'warning' : 'notice';
    const message = `${finding.code} ${finding.message}`.replace(/[\r\n]/g, ' ');
    if (env.INPUT_ANNOTATIONS !== 'false') console.log(`::${command} file=${finding.file},line=${finding.line},col=${finding.column},title=proseguard::${message}`);
  }
  const summary = `${findings.length} finding${findings.length === 1 ? '' : 's'} found by proseguard.`;
  if (env.GITHUB_STEP_SUMMARY) {
    const rows = findings.map((finding) => `| ${finding.file} | ${finding.line} | ${finding.code} | ${finding.message.replace(/\|/g, '\\|')} |`).join('\n');
    appendFileSync(env.GITHUB_STEP_SUMMARY, `## proseguard\n\n${summary}\n\n| File | Line | Rule | Finding |\n| --- | ---: | --- | --- |\n${rows || '|  |  |  | No findings |'}\n`);
  }
  if (env.SARIF_FILE) {
    const sarif = { version: '2.1.0', runs: [{ tool: { driver: { name: 'proseguard' } }, results: findings.map((finding) => ({ ruleId: finding.code, level: finding.severity === 'error' ? 'error' : finding.severity === 'warn' ? 'warning' : 'note', message: { text: finding.message }, locations: [{ physicalLocation: { artifactLocation: { uri: finding.file }, region: { startLine: finding.line, startColumn: finding.column } } }] })) }] };
    writeFileSync(env.SARIF_FILE, JSON.stringify(sarif, null, 2));
  }
  return status;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runAction();
}
