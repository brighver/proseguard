import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintCommitMessage } from '../src/lint.js';

const codes = (text) => lintCommitMessage(text).map((finding) => finding.code);

test('Conventional Commit types and scopes are not limited to a fixed vocabulary', () => {
 for (const subject of ['security: rotate token', 'feat(API): add endpoint', 'fix(core,ui): handle resize']) {
  assert.ok(!codes(subject).includes('COMMIT-02'), subject);
 }
 assert.ok(codes('security rotate token').includes('COMMIT-02'));
});

test('hyphenated adjectives are not mistaken for past-tense subject verbs', () => {
 assert.ok(!codes('fix: fixed-width output').includes('COMMIT-03'));
 assert.ok(!codes('feat: updated-at field').includes('COMMIT-03'));
 assert.ok(codes('fix: fixed output').includes('COMMIT-03'));
});

test('COMMIT-01 flags a subject longer than 72 characters', () => {
  const longSubject = `feat: ${'add '.repeat(20)}export`;
  assert.ok(longSubject.length > 72);
  const finding = lintCommitMessage(longSubject).find((item) => item.code === 'COMMIT-01');
  assert.ok(finding);
  assert.equal(finding.severity, 'error');
});

test('COMMIT-01 accepts a subject of at most 72 characters', () => {
  const subject = `feat: ${'add '.repeat(8)}export`;
  assert.ok(subject.length <= 72);
  assert.ok(!codes(subject).includes('COMMIT-01'));
});

test('COMMIT-02 flags subjects that are not Conventional Commits', () => {
  assert.ok(codes('update stuff').includes('COMMIT-02'));
  assert.ok(!codes('chore: update dependencies').includes('COMMIT-02'));
  assert.ok(!codes('feat(api)!: remove old endpoint').includes('COMMIT-02'));
});

test('COMMIT-03 asks for an imperative verb and names the replacement', () => {
  const finding = lintCommitMessage('feat: adding export CSV').find(
    (item) => item.code === 'COMMIT-03',
  );
  assert.ok(finding);
  assert.equal(finding.match, 'adding');
  assert.match(finding.message, /'add' instead of 'adding'/);
});

test('COMMIT-03 accepts an imperative verb', () => {
  assert.ok(!codes('feat: add export CSV').includes('COMMIT-03'));
});

test('COMMIT-04 suggests dropping a trailing period', () => {
  assert.ok(codes('fix: fix crash.').includes('COMMIT-04'));
  assert.ok(!codes('fix: fix crash').includes('COMMIT-04'));
});

test('COMMIT-05 requires a blank line before the body', () => {
  assert.ok(codes('feat: add cache\nBody text.').includes('COMMIT-05'));
  assert.ok(!codes('feat: add cache\n\nBody separated by a blank line.').includes('COMMIT-05'));
  assert.ok(!codes('feat: add cache').includes('COMMIT-05'));
});

test('comment lines and everything after the scissors line are ignored', () => {
  const message = [
    '# Please enter the commit message for your changes.',
    'fix: fix teh queue',
    '# ------------------------ >8 ------------------------',
    '# Do not modify or remove the line above.',
    'diff --git a/file b/file',
    'recieve the response.',
  ].join('\n');
  const found = codes(message);
  assert.deepEqual(found, ['SPELL-01']);
});

test('pattern rules also run on commit messages', () => {
  assert.ok(codes('fix: fix bug in order to preserve data').includes('WORD-01'));
});
