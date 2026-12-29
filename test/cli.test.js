import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const bin = path.join(root, 'bin', 'proseguard.js');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

const run = (args, options = {}) =>
  spawnSync(process.execPath, [bin, ...args], { cwd: root, encoding: 'utf8', ...options });

test('--version prints the package version', () => {
  const result = run(['--version']);
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), pkg.version);
});

test('--help explains usage', () => {
  const result = run(['--help']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /--commit-msg/);
});

test('rules lists pattern and commit rules', () => {
  const result = run(['rules']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /STYLE-01/);
  assert.match(result.stdout, /COMMIT-03/);
  assert.match(result.stdout, /\d+ rules\./);
});

test('rules --json prints valid JSON', () => {
  const result = run(['rules', '--json']);
  assert.equal(result.status, 0);
  const payload = JSON.parse(result.stdout);
  assert.ok(Array.isArray(payload));
  const codes = payload.map((rule) => rule.code);
  assert.ok(codes.includes('SPELL-02'));
  assert.ok(codes.includes('COMMIT-01'));
});

test('explain prints rule guidance', () => {
  const result = run(['explain', 'SPELL-02']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /SPELL-02/);
  assert.match(result.stdout, /Better examples/);
  assert.match(result.stdout, /proseguard-ignore SPELL-02/);
  assert.equal(run(['explain', 'UNKNOWN-99']).status, 2);
});

test('validate-config validates the project configuration', () => {
  const result = run(['validate-config', 'test/fixtures/missing-config.json']);
  assert.equal(result.status, 2);
  const tempRoot = process.env.PROSEGUARD_TEST_TMP || path.join(root, '.tmp');
  mkdirSync(tempRoot, { recursive: true });
  const file = path.join(tempRoot, 'valid-config.json');
  writeFileSync(file, JSON.stringify({ extends: 'recommended', dictionary: ['Proseguard'] }));
  try {
    const valid = run(['validate-config', file]);
    assert.equal(valid.status, 0);
    assert.match(valid.stdout, /Configuration is valid/);
  } finally { rmSync(file, { force: true }); }
});

test('baseline create and lint suppress existing findings', () => {
  const tempRoot = process.env.PROSEGUARD_TEST_TMP || path.join(root, '.tmp');
  mkdirSync(tempRoot, { recursive: true });
  const file = path.join(tempRoot, 'baseline-sample.md');
  const baseline = path.join(tempRoot, 'baseline.json');
  writeFileSync(file, 'Please recieve it.\n');
  try {
    const created = run(['baseline', 'create', file, '--output', baseline]);
    assert.equal(created.status, 0);
    assert.match(created.stdout, /Created/);
    const clean = run(['lint', '--baseline', baseline, file]);
    assert.equal(clean.status, 0);
    assert.match(clean.stdout, /No findings/);
    writeFileSync(file, 'Please recieve it.\nPlease teh request.\n');
    const newFinding = run(['lint', '--baseline', baseline, file]);
    assert.equal(newFinding.status, 1);
  } finally { rmSync(file, { force: true }); rmSync(baseline, { force: true }); }
});

test('lint exits 1 on error-severity findings', () => {
  const result = run(['lint', 'test/fixtures/sample.md']);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /SPELL-02/);
  assert.match(result.stdout, /SPELL-09/);
  assert.match(result.stdout, /errors/);
});

test('lint --json returns structured findings', () => {
  const result = run(['lint', '--json', 'test/fixtures/sample.md']);
  assert.equal(result.status, 1);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.summary.files, 1);
  assert.ok(payload.summary.errors >= 2);
  const codes = payload.results[0].findings.map((finding) => finding.code);
  assert.ok(codes.includes('SPELL-02'));
  assert.ok(codes.includes('SPELL-09'));
});

test('lint --sarif returns SARIF 2.1.0 output', () => {
  const result = run(['lint', '--sarif', 'test/fixtures/sample.md']);
  assert.equal(result.status, 1);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.version, '2.1.0');
  assert.equal(payload.runs[0].tool.driver.name, 'proseguard');
  assert.ok(payload.runs[0].results.length > 0);
});

test('lint --commit-msg checks a commit message file', () => {
  const result = run(['lint', '--commit-msg', 'test/fixtures/COMMIT_EDITMSG']);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /COMMIT-01/);
  assert.match(result.stdout, /COMMIT-03/);
  assert.match(result.stdout, /COMMIT-04/);
});

test('lint --commit-msg - reads from stdin', () => {
  const bad = run(['lint', '--commit-msg', '-'], { input: 'feat: adding CSV export\n' });
  assert.equal(bad.status, 0);
  assert.match(bad.stdout, /COMMIT-03/);

  const good = run(['lint', '--commit-msg', '-'], { input: 'feat: add CSV export\n' });
  assert.equal(good.status, 0);
  assert.match(good.stdout, /No findings/);
});

test('lint - reads plain text from stdin', () => {
  const result = run(['lint', '-'], { input: 'This line is clean.\n' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /No findings/);
});

test('lint exits 2 on usage errors', () => {
  assert.equal(run(['lint']).status, 2);
  assert.equal(run(['lint', '--bogus', 'README.md']).status, 2);
  assert.equal(run(['lint', 'missing-file.md']).status, 2);
  assert.equal(run(['nope']).status, 2);
});

test('lint --fix rewrites a markdown file in place and re-lints it', () => {
  const tempRoot = process.env.PROSEGUARD_TEST_TMP || path.join(root, '.tmp');
  mkdirSync(tempRoot, { recursive: true });
  const dir = mkdtempSync(path.join(tempRoot, 'cli-test-'));
  const file = path.join(dir, 'fix-sample.md');
  writeFileSync(file, '# Title\n\nPlease recieve teh request.\n');
  try {
    const result = run(['lint', '--fix', file]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /fixed 2/);
    assert.match(result.stdout, /No findings/);
    assert.equal(
      readFileSync(file, 'utf8'),
      '# Title\n\nPlease receive the request.\n',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('lint --fix - prints fixed text from stdin', () => {
  const result = run(['lint', '--fix', '-'], { input: 'Please recieve it.\n' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'Please receive it.\n');
});

test('lint --fix --commit-msg - prints the fixed commit message', () => {
  const result = run(['lint', '--fix', '--commit-msg', '-'], {
    input: 'fix: handle queue\n\nPlease recieve the response.\n',
  });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'fix: handle queue\n\nPlease receive the response.\n');
});

test('--fail-on raises the exit threshold', () => {
  const warnOnly = 'It goes without saying that it works.\n';
  assert.equal(run(['lint', '-'], { input: warnOnly }).status, 0);
  assert.equal(run(['lint', '--fail-on', 'warn', '-'], { input: warnOnly }).status, 1);
  assert.equal(run(['lint', '--fail-on=info', '-'], { input: warnOnly }).status, 1);

  const infoOnly = 'The service is unavailable at this point in time.\n';
  assert.equal(run(['lint', '--fail-on', 'warn', '-'], { input: infoOnly }).status, 0);
  assert.equal(run(['lint', '--fail-on', 'info', '-'], { input: infoOnly }).status, 1);
});

test('--fail-on rejects unknown levels', () => {
  const result = run(['lint', '--fail-on', 'nope', '-'], { input: 'clean text\n' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--fail-on must be/);
});

test('stdin fixes respect the failure threshold and reject ambiguous inputs', () => {
  const input = 'In order to recieve data.\n';
  const result = run(['lint', '--fix', '--fail-on', 'warn', '-'], { input });
  assert.equal(result.stdout, 'In order to receive data.\n');
  assert.equal(result.status, 1);
  assert.equal(run(['lint', '--fix', '-', 'README.md'], { input }).status, 2);
  assert.equal(run(['lint', '--fix', '--json', '-'], { input }).status, 2);
  assert.equal(run(['lint', '--fix', '--fail-on', 'warn', '--commit-msg', '-'], { input: 'feat: adding export\n' }).status, 1);
});

test('a double dash ends option parsing', () => {
  const result = run(['lint', '--', 'test/fixtures/sample.md']);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /SPELL-02/);
});
