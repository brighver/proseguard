const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(description, predicate, timeout = 12000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (predicate()) return;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

function findings(document) {
  return vscode.languages.getDiagnostics(document.uri).filter((item) => item.source === 'proseguard');
}

async function run() {
  const completed = [];
  try {
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    assert.ok(folder, 'an isolated test workspace must be open');
    const extension = vscode.extensions.getExtension('proseguard.proseguard');
    assert.ok(extension, 'development extension was not discovered');
    await extension.activate();
    assert.ok(extension.isActive, 'extension failed to activate');
    completed.push('extension activation');

    const file = path.join(folder, 'sample.md');
    fs.writeFileSync(file, 'Please recieve `recieve`.\n');
    const document = await vscode.workspace.openTextDocument(file);
    const editor = await vscode.window.showTextDocument(document);
    await waitFor('initial Markdown diagnostic', () => findings(document).some((item) => item.code === 'SPELL-02'));
    let items = findings(document);
    assert.equal(items.length, 1, 'inline code should not be linted');
    assert.equal(items[0].severity, vscode.DiagnosticSeverity.Error);
    assert.equal(items[0].range.start.character, 7);
    assert.equal(items[0].range.end.character, 14);
    completed.push('live Markdown diagnostic and position');

    await editor.edit((edit) => edit.replace(new vscode.Range(0, 7, 0, 14), 'receive'));
    await waitFor('diagnostic to clear after an unsaved editor edit', () => findings(document).length === 0);
    assert.equal(document.isDirty, true);
    completed.push('unsaved edit clears diagnostic');

    await editor.edit((edit) => edit.replace(new vscode.Range(0, 7, 0, 14), 'recieve'));
    await waitFor('diagnostic after another editor edit', () => findings(document).some((item) => item.code === 'SPELL-02'));
    const configPath = path.join(folder, '.proseguard.json');
    fs.writeFileSync(configPath, JSON.stringify({ rules: { 'SPELL-02': 'warn' } }));
    await waitFor('configuration severity update', () => findings(document).some((item) => item.code === 'SPELL-02' && item.severity === vscode.DiagnosticSeverity.Warning));
    fs.writeFileSync(configPath, JSON.stringify({ exclude: ['sample.md'] }));
    await waitFor('configuration exclusion', () => findings(document).length === 0);
    completed.push('configuration watcher, severity and exclusion');

    const commit = await vscode.workspace.openTextDocument({ language: 'git-commit', content: 'feat: adding cache' });
    await vscode.window.showTextDocument(commit);
    await waitFor('commit message diagnostic', () => findings(commit).some((item) => item.code === 'COMMIT-03'));
    assert.equal(findings(commit).find((item) => item.code === 'COMMIT-03').severity, vscode.DiagnosticSeverity.Warning);
    completed.push('commit message diagnostic');

    await vscode.workspace.getConfiguration('proseguard').update('enabled', false, vscode.ConfigurationTarget.Global);
    await waitFor('diagnostics to clear when disabled', () => findings(commit).length === 0);
    await vscode.workspace.getConfiguration('proseguard').update('enabled', true, vscode.ConfigurationTarget.Global);
    await waitFor('diagnostics to return when enabled', () => findings(commit).some((item) => item.code === 'COMMIT-03'));
    completed.push('enabled setting refresh');

    fs.writeFileSync(process.env.PROSEGUARD_HOST_RESULT, JSON.stringify({ success: true, vscode: vscode.version, completed }, null, 2));
    console.log(`proseguard host integration passed: ${completed.join(', ')}`);
  } catch (error) {
    fs.writeFileSync(process.env.PROSEGUARD_HOST_RESULT, JSON.stringify({ success: false, completed, error: error.stack || String(error) }, null, 2));
    throw error;
  }
}

module.exports = { run };
