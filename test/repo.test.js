import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allRules, patternRules } from '../src/rules/index.js';
import { commitRules } from '../src/rules/commit.js';
import { handleMessage } from '../src/mcp.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (relative) => readFileSync(path.join(root, relative), 'utf8');

test('rule totals match the README claims', () => {
  assert.equal(patternRules.length, 25);
  assert.equal(commitRules.length, 5);
  assert.equal(allRules.length, 30);
  assert.match(read('README.md'), /30 deterministic rules/);
});

test('benchmark suite has paired bad and good samples', () => {
  const suite = JSON.parse(read('evals/benchmark.json'));
  assert.equal(suite.bad.length, 30);
  assert.equal(suite.good.length, 30);
  const count = (items) => {
    const map = new Map();
    for (const item of items) map.set(item.category, (map.get(item.category) ?? 0) + 1);
    return map;
  };
  assert.deepEqual(count(suite.bad), count(suite.good));
});

test('challenge cases have unique IDs and valid expected codes', () => {
  const suite = JSON.parse(read('evals/challenge.json'));
  const codes = new Set(allRules.map((rule) => rule.code));
  assert.ok(suite.cases.length >= 20);
  assert.equal(new Set(suite.cases.map((item) => item.id)).size, suite.cases.length);
  for (const id of ['legitimate-quotation', 'literal-cutting-edge', 'legitimate-transition', 'legitimate-count', 'quoted-misspelling']) {
    const item = suite.cases.find((entry) => entry.id === id);
    assert.ok(item, `missing challenge ${id}`);
    assert.deepEqual(item.expect, []);
    assert.deepEqual(item.knownFalsePositives ?? [], []);
  }
  for (const item of suite.cases) {
    assert.ok(['text', 'markdown', 'commit'].includes(item.kind));
    assert.ok(typeof item.text === 'string' && item.text.length);
    for (const code of [...item.expect, ...(item.knownFalsePositives ?? [])]) assert.ok(codes.has(code), `${item.id}: unknown ${code}`);
  }
});

test('playground files and action metadata exist', () => {
  for (const file of [
    'index.html',
    '.nojekyll',
    'action.yml',
    'playground/index.html',
    'playground/styles.css',
    'playground/app.js',
    'scripts/serve.js',
    'evals/benchmark.json',
    'evals/benchmark.js',
  ]) {
    assert.ok(existsSync(path.join(root, file)), `${file} should exist`);
  }
  const action = read('action.yml');
  assert.match(action, /using: 'composite'/);
  assert.match(action, /scripts\/action\.js/);
});

test('MCP server exposes every tool with a schema and description', () => {
  const response = handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(response.result.tools.length, 2);
  for (const tool of response.result.tools) {
    assert.ok(tool.name);
    assert.equal(tool.inputSchema.type, 'object');
    assert.ok(tool.description.length > 20);
  }
});

test('playground app.js selectors match index.html ids', () => {
  const html = read('playground/index.html');
  const app = read('playground/app.js');
  const ids = [...app.matchAll(/\$\('#([a-z-]+)'\)/g)].map((match) => match[1]);
  assert.ok(ids.length >= 10, `expected at least 10 selectors, found ${ids.length}`);
  for (const id of ids) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id} in playground/index.html`);
  }
});
