import { test } from 'node:test';
import assert from 'node:assert/strict';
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
