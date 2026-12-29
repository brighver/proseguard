import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { changedFiles, parseInputFiles, runAction } from '../scripts/action.js';

test('explicit multiline input preserves spaces in paths', () => {
  assert.deepEqual(parseInputFiles('docs/first file.md\ndocs/second.md\n'), ['docs/first file.md', 'docs/second.md']);
  assert.deepEqual(parseInputFiles('one.md two.md'), ['one.md', 'two.md']);
});

test('changed filenames use NUL separators and git errors are reported', () => {
  const env = { EVENT_NAME: 'pull_request', PR_BASE_SHA: 'abc123' };
  const run = (command, args) => {
    assert.equal(command, 'git');
    assert.ok(args.includes('-z'));
    return { status: 0, stdout: 'a file.md\0second.md\0' };
  };
  assert.deepEqual(changedFiles(env, run), ['a file.md', 'second.md']);
  assert.throws(() => changedFiles(env, () => ({ status: 128, stderr: 'bad revision' })), /bad revision/);
});

test('action passes changed filenames as distinct arguments and retains errors', () => {
  const calls = [];
  const run = (command, args) => {
    calls.push(args);
    if (command === 'git') return { status: 0, stdout: 'a file.md\0-dash.md\0' };
    return { status: args.includes('--commit-msg') ? 2 : 1 };
  };
  const result = runAction({ EVENT_NAME: 'push', PUSH_BEFORE: 'abc', INPUT_COMMIT_MSG: 'message.txt' }, run);
  assert.equal(result, 2);
  assert.deepEqual(calls[2].slice(-3), ['--', 'a file.md', '-dash.md']);
});

test('action emits annotations and a SARIF file from JSON findings', () => {
  const calls = [];
  const sarifFile = path.join(process.cwd(), '.tmp', 'action-test.sarif');
  const env = { EVENT_NAME: 'push', INPUT_FILES: 'README.md', INPUT_ANNOTATIONS: 'true', SARIF_FILE: sarifFile };
  const run = (command, args) => {
    calls.push(args);
    return command === process.execPath
      ? { status: 1, stdout: JSON.stringify({ results: [{ file: 'README.md', findings: [{ code: 'SPELL-02', severity: 'error', line: 2, column: 4, length: 7, message: 'Use receive.' }] }] }) }
      : { status: 0, stdout: '' };
  };
  assert.equal(runAction(env, run), 1);
  assert.ok(calls[0].includes('--json'));
  rmSync(sarifFile, { force: true });
});

test('action forwards a baseline path to the CLI', () => {
  let lintArgs;
  const run = (command, args) => {
    if (command === process.execPath) lintArgs = args;
    return command === process.execPath ? { status: 0, stdout: JSON.stringify({ results: [] }) } : { status: 0, stdout: '' };
  };
  assert.equal(runAction({ EVENT_NAME: 'push', INPUT_FILES: 'README.md', INPUT_BASELINE: '.proseguard-baseline.json' }, run), 0);
  assert.deepEqual(lintArgs.slice(lintArgs.indexOf('--baseline'), lintArgs.indexOf('--baseline') + 2), ['--baseline', '.proseguard-baseline.json']);
});
