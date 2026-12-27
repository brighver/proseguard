import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import * as lint from '../extensions/vscode/dist/src/lint.js';
import * as config from '../extensions/vscode/dist/src/config.js';

const require = createRequire(import.meta.url);
const { createController } = require('../extensions/vscode/lib/controller.cjs');
const root = fileURLToPath(new URL('..', import.meta.url));
const tempRoot = process.env.PROSEGUARD_TEST_TMP || path.join(root, '.tmp');
const flush = () => delay(25);

function harness(folder) {
  const listeners = new Map();
  const values = new Map();
  const errors = [];
  const state = { enabled: true, languages: ['markdown', 'plaintext', 'mdx', 'git-commit'] };
  const register = (name) => (callback) => {
    listeners.set(name, callback);
    return { dispose() { listeners.delete(name); } };
  };
  const emit = (name, event) => listeners.get(name)?.(event);
  const collection = {
    set(uri, findings) { values.set(uri.toString(), findings); },
    delete(uri) { values.delete(uri.toString()); },
    dispose() { values.clear(); },
  };
  const watcher = { onDidChange: register('watchChange'), onDidCreate: register('watchCreate'), onDidDelete: register('watchDelete'), dispose() {} };
  const vscode = {
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    Range: class { constructor(startLine, startCol, endLine, endCol) { Object.assign(this, { startLine, startCol, endLine, endCol }); } },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    languages: { createDiagnosticCollection: () => collection },
    window: { showErrorMessage(message) { errors.push(message); } },
    workspace: {
      textDocuments: [],
      getConfiguration: () => ({ get: (name, fallback) => state[name] ?? fallback }),
      getWorkspaceFolder: () => folder ? { uri: { fsPath: folder } } : undefined,
      onDidOpenTextDocument: register('open'), onDidChangeTextDocument: register('change'),
      onDidCloseTextDocument: register('close'), onDidChangeConfiguration: register('settings'),
      onDidChangeWorkspaceFolders: register('folders'), onDidSaveTextDocument: register('save'),
      createFileSystemWatcher: () => watcher,
    },
  };
  return { vscode, emit, values, errors, state };
}

function document(filename, text, languageId = 'markdown') {
  const doc = {
    uri: { scheme: 'file', fsPath: filename, toString() { return `file:${filename}`; } },
    languageId, text, isClosed: false,
    getText() { return this.text; },
    get lineCount() { return this.text.split('\n').length; },
    lineAt(index) { return { text: this.text.split('\n')[index] }; },
  };
  return doc;
}

async function withProject(fn) {
  mkdirSync(tempRoot, { recursive: true });
  const dir = mkdtempSync(path.join(tempRoot, 'vscode-test-'));
  try { await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('extension runtime matches the current engine and rules', () => {
  const files = ['src/engine.js', 'src/lint.js', 'src/config.js', 'src/rules/index.js', 'src/rules/commit.js', 'rules/rules.json'];
  for (const file of files) {
    assert.equal(readFileSync(path.join(root, 'extensions/vscode/dist', file), 'utf8'), readFileSync(path.join(root, file), 'utf8'), `${file} is stale; run node scripts/build-vscode.js`);
  }
});

test('live diagnostics track edits, markdown masking, and closed documents', async () => withProject(async (dir) => {
  const h = harness(dir);
  const doc = document(path.join(dir, 'notes.md'), 'Please recieve `recieve`.');
  h.vscode.workspace.textDocuments.push(doc);
  const controller = createController(h.vscode, { ...lint, ...config }, { debounceMs: 0 });
  controller.start();
  try {
    await flush();
    const [finding] = h.values.get(doc.uri.toString());
    assert.equal(finding.code, 'SPELL-02');
    assert.equal(finding.severity, h.vscode.DiagnosticSeverity.Error);
    assert.deepEqual({ ...finding.range }, { startLine: 0, startCol: 7, endLine: 0, endCol: 14 });
    doc.text = 'Please receive it.';
    h.emit('change', { document: doc });
    await flush();
    assert.deepEqual(h.values.get(doc.uri.toString()), []);
    doc.text = 'recieve';
    h.emit('change', { document: doc });
    h.emit('close', doc);
    await flush();
    assert.equal(h.values.has(doc.uri.toString()), false);
  } finally { controller.dispose(); }
}));

test('configuration overrides, exclusions, invalid files and settings refresh diagnostics', async () => withProject(async (dir) => {
  const h = harness(dir);
  const doc = document(path.join(dir, 'notes.md'), 'recieve teh');
  const cfg = path.join(dir, '.proseguard.json');
  writeFileSync(cfg, JSON.stringify({ rules: { 'SPELL-02': 'off', 'SPELL-01': 'warn' } }));
  h.vscode.workspace.textDocuments.push(doc);
  const controller = createController(h.vscode, { ...lint, ...config }, { debounceMs: 0 });
  controller.start();
  try {
    await flush();
    let findings = h.values.get(doc.uri.toString());
    assert.deepEqual(findings.map((f) => [f.code, f.severity]), [['SPELL-01', h.vscode.DiagnosticSeverity.Warning]]);
    writeFileSync(cfg, JSON.stringify({ exclude: ['notes.md'] }));
    h.emit('watchChange');
    await flush();
    assert.equal(h.values.has(doc.uri.toString()), false);
    writeFileSync(cfg, '{');
    h.emit('watchChange');
    await flush();
    h.emit('change', { document: doc });
    await flush();
    assert.equal(h.errors.length, 1);
    assert.equal(h.values.has(doc.uri.toString()), false);
    writeFileSync(cfg, '{}');
    h.emit('watchChange');
    await flush();
    assert.equal(h.values.get(doc.uri.toString()).length, 2);
    h.state.enabled = false;
    h.emit('settings', { affectsConfiguration: () => true });
    await flush();
    assert.equal(h.values.has(doc.uri.toString()), false);
  } finally { controller.dispose(); }
}));

test('commit messages and unsupported documents use the appropriate behavior', async () => withProject(async (dir) => {
  const h = harness(dir);
  const commit = document(path.join(dir, 'COMMIT_EDITMSG'), 'feat: adding cache', 'git-commit');
  const code = document(path.join(dir, 'main.js'), 'recieve', 'javascript');
  h.vscode.workspace.textDocuments.push(commit, code);
  const controller = createController(h.vscode, { ...lint, ...config }, { debounceMs: 0 });
  controller.start();
  try {
    await flush();
    assert.ok(h.values.get(commit.uri.toString()).some((f) => f.code === 'COMMIT-03' && f.severity === h.vscode.DiagnosticSeverity.Warning));
    assert.equal(h.values.has(code.uri.toString()), false);
  } finally { controller.dispose(); }
}));

test('language settings and disposal control diagnostics', async () => withProject(async (dir) => {
  const h = harness(dir);
  const doc = document(path.join(dir, 'plain.js'), 'recieve', 'javascript');
  h.vscode.workspace.textDocuments.push(doc);
  const controller = createController(h.vscode, { ...lint, ...config }, { debounceMs: 0 });
  controller.start();
  await flush();
  assert.equal(h.values.has(doc.uri.toString()), false);
  h.state.languages = ['javascript'];
  h.emit('settings', { affectsConfiguration: () => true });
  await flush();
  assert.equal(h.values.get(doc.uri.toString())[0].code, 'SPELL-02');
  doc.text = 'recieve';
  h.emit('change', { document: doc });
  controller.dispose();
  await flush();
  assert.equal(h.values.size, 0);
}));

test('extension entry activates with the packaged runtime', async () => withProject(async (dir) => {
  const h = harness(dir);
  const doc = document(path.join(dir, 'notes.md'), 'Please recieve it.');
  h.vscode.workspace.textDocuments.push(doc);
  const Module = require('node:module');
  const originalLoad = Module._load;
  let extension;
  try {
    Module._load = function (request, ...args) {
      return request === 'vscode' ? h.vscode : originalLoad.call(this, request, ...args);
    };
    extension = require('../extensions/vscode/extension.cjs');
  } finally {
    Module._load = originalLoad;
  }
  const context = { extensionPath: path.join(root, 'extensions', 'vscode'), subscriptions: [] };
  try {
    await extension.activate(context);
    await delay(300);
    assert.equal(h.errors.length, 0);
    assert.equal(context.subscriptions.length, 1);
    assert.equal(h.values.get(doc.uri.toString())[0].code, 'SPELL-02');
  } finally {
    for (const subscription of context.subscriptions) subscription.dispose();
  }
}));
