import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, isExcluded, settingsForTarget } from '../src/config.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const bin = path.join(root, 'bin', 'proseguard.js');
const tempRoot = process.env.PROSEGUARD_TEST_TMP || path.join(root, '.tmp');
function withProject(fn) {
  mkdirSync(tempRoot, { recursive: true });
  const dir = mkdtempSync(path.join(tempRoot, 'config-test-'));
  try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const run = (cwd, args, input) => spawnSync(process.execPath, [bin, ...args], { cwd, input, encoding: 'utf8' });
const config = (dir, data, name = '.proseguard.json') => writeFileSync(path.join(dir, name), JSON.stringify(data));

test('discovers nearest configuration and excludes paths relative to it', () => withProject((dir) => {
  mkdirSync(path.join(dir, 'docs', 'nested'), { recursive: true });
  config(dir, { exclude: ['vendor/**', '**/*.generated.md', 'docs/private?.md'] });
  const nested = path.join(dir, 'docs', 'nested');
  const found = loadConfig({ cwd: nested });
  assert.equal(found.root, dir);
  assert.ok(isExcluded('vendor/a.md', found, dir));
  assert.ok(isExcluded('docs/nested/a.generated.md', found, dir));
  assert.ok(isExcluded('a.generated.md', found, dir));
  assert.ok(isExcluded('docs/private1.md', found, dir));
  assert.ok(!isExcluded('docs/public.md', found, dir));
  assert.ok(!isExcluded('-', found, dir));
  assert.ok(!isExcluded(path.join(dir, '..', 'a.generated.md'), found, dir));
  config(nested, { rules: { 'SPELL-02': 'off' } });
  assert.equal(loadConfig({ cwd: nested }).root, nested);
}));

test('configuration controls lint, fixes, commit rules, thresholds and excluded paths', () => withProject((dir) => {
  config(dir, { rules: { 'SPELL-02': 'off', 'SPELL-01': 'warn', 'COMMIT-03': 'error' }, exclude: ['ignored/**'] });
  mkdirSync(path.join(dir, 'ignored'));
  writeFileSync(path.join(dir, 'doc.md'), 'recieve teh\n');
  writeFileSync(path.join(dir, 'ignored', 'doc.md'), 'recieve teh\n');
  let result = run(dir, ['lint', '--json', 'doc.md', 'ignored/doc.md']);
  assert.equal(result.status, 0);
  let payload = JSON.parse(result.stdout);
  assert.equal(payload.summary.files, 1);
  assert.deepEqual(payload.results[0].findings.map(({ code, severity }) => [code, severity]), [['SPELL-01', 'warn']]);
  result = run(dir, ['lint', '--fix', 'doc.md', 'ignored/doc.md']);
  assert.equal(result.status, 0);
  assert.equal(readFileSync(path.join(dir, 'doc.md'), 'utf8'), 'recieve the\n');
  assert.equal(readFileSync(path.join(dir, 'ignored', 'doc.md'), 'utf8'), 'recieve teh\n');
  result = run(dir, ['lint', '--commit-msg', '-'], 'feat: adding cache\n');
  assert.equal(result.status, 1);
  assert.match(result.stdout, /error\s+COMMIT-03/);
  result = run(dir, ['lint', '--no-config', '-'], 'recieve\n');
  assert.equal(result.status, 1);
  result = run(dir, ['lint', '--fail-on', 'warn', '-'], 'teh\n');
  assert.equal(result.status, 1);
  result = run(dir, ['lint', '--fix', '-'], 'recieve teh\n');
  assert.equal(result.stdout, 'recieve the\n');
  assert.equal(result.status, 0);
  result = run(dir, ['lint', '--commit-msg', 'ignored/doc.md']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /0 files/);
}));

test('explicit configuration and invalid configurations produce useful errors', () => withProject((dir) => {
  config(dir, { rules: { 'SPELL-02': 'off' } }, 'custom.json');
  assert.equal(run(dir, ['lint', '--config', 'custom.json', '-'], 'recieve').status, 0);
  config(dir, { rules: { 'SPELL-02': 'error' } });
  assert.equal(run(dir, ['lint', '--config=custom.json', '-'], 'recieve').status, 0);
  assert.equal(run(dir, ['lint', '--config=custom.json', '--no-config', '-'], 'recieve').status, 2);
  assert.equal(run(dir, ['lint', '--config', 'missing.json', '-'], 'recieve').status, 2);
  for (const bad of [{ rules: { 'SPELL-99': 'off' } }, { rules: { 'SPELL-02': 'warning' } }, { rules: null }, { exclude: null }, { exclude: ['../outside'] }, { exclude: ['C:/outside'] }, { extra: true }]) {
    config(dir, bad);
    const result = run(dir, ['lint', '-'], 'text');
    assert.equal(result.status, 2);
    assert.match(result.stderr, /configuration|unknown|invalid|exclude|rules must/);
  }
  writeFileSync(path.join(dir, '.proseguard.json'), '{');
  assert.match(run(dir, ['lint', '-'], 'text').stderr, /invalid JSON/);
}));

test('configuration presets and file overrides resolve per target', () => withProject((dir) => {
  config(dir, { extends: 'strict', overrides: [{ files: ['docs/**'], rules: { 'SPELL-02': 'off' } }] });
  const found = loadConfig({ cwd: dir });
  assert.equal(found.rules['SPELL-02'], 'error');
  assert.equal(settingsForTarget('docs/guide.md', found, dir)['SPELL-02'], 'off');
  assert.equal(settingsForTarget('README.md', found, dir)['SPELL-02'], 'error');
}));

test('custom rules and dictionary entries are applied', () => withProject((dir) => {
  config(dir, { dictionary: ['recieve'], customRules: [{ code: 'TEAM-01', pattern: 'foobar', message: 'Use the approved term instead of {match}.' }] });
  let result = run(dir, ['lint', '-'], 'recieve foobar');
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /SPELL-02/);
  assert.match(result.stdout, /TEAM-01/);
}));
