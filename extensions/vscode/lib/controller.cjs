const path = require('node:path');

function createController(vscode, engine, { debounceMs = 250 } = {}) {
  const diagnostics = vscode.languages.createDiagnosticCollection('proseguard');
  const subscriptions = [diagnostics];
  const timers = new Map();
  const errors = new Map();
  let disposed = false;

  function cancel(uri) {
    const key = uri.toString();
    if (timers.has(key)) clearTimeout(timers.get(key));
    timers.delete(key);
  }

  function lint(document) {
    if (disposed || document.isClosed) return;
    const settings = vscode.workspace.getConfiguration('proseguard', document.uri);
    const languages = settings.get('languages', ['markdown', 'plaintext', 'mdx', 'git-commit']);
    if (!settings.get('enabled', true) || !Array.isArray(languages) || !languages.includes(document.languageId) ||
        !['file', 'untitled'].includes(document.uri.scheme)) {
      diagnostics.delete(document.uri);
      return;
    }

    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    const cwd = folder?.uri.fsPath || (document.uri.scheme === 'file' ? path.dirname(document.uri.fsPath) : undefined);
    const errorKey = cwd || document.uri.toString();
    try {
      const config = cwd ? engine.loadConfig({ cwd }) : { rules: {}, exclude: [] };
      if (cwd && document.uri.scheme === 'file' && engine.isExcluded(document.uri.fsPath, config, cwd)) {
        errors.delete(errorKey);
        diagnostics.delete(document.uri);
        return;
      }
      const commit = document.languageId === 'git-commit' || (document.uri.scheme === 'file' && path.basename(document.uri.fsPath) === 'COMMIT_EDITMSG');
      const markdown = document.languageId === 'markdown' || document.languageId === 'mdx';
      const opts = { ruleSettings: config.rules, markdown };
      const findings = commit ? engine.lintCommitMessage(document.getText(), opts) : engine.lintText(document.getText(), opts);
      const severities = { error: vscode.DiagnosticSeverity.Error, warn: vscode.DiagnosticSeverity.Warning, info: vscode.DiagnosticSeverity.Information };
      diagnostics.set(document.uri, findings.map((finding) => {
        const line = Math.max(0, Math.min(document.lineCount - 1, finding.line - 1));
        const length = document.lineAt(line).text.length;
        const start = Math.min(length, Math.max(0, finding.column - 1));
        const end = Math.min(length, start + Math.max(0, finding.length));
        const diagnostic = new vscode.Diagnostic(new vscode.Range(line, start, line, end), finding.message, severities[finding.severity]);
        diagnostic.source = 'proseguard';
        diagnostic.code = finding.code;
        return diagnostic;
      }));
      errors.delete(errorKey);
    } catch (error) {
      diagnostics.delete(document.uri);
      const message = `proseguard: ${error.message}`;
      if (errors.get(errorKey) !== message) vscode.window.showErrorMessage(message);
      errors.set(errorKey, message);
    }
  }

  function schedule(document) {
    cancel(document.uri);
    const key = document.uri.toString();
    timers.set(key, setTimeout(() => {
      timers.delete(key);
      lint(document);
    }, debounceMs));
  }

  function refresh() {
    for (const document of vscode.workspace.textDocuments) schedule(document);
  }

  function start() {
    subscriptions.push(vscode.workspace.onDidOpenTextDocument(schedule));
    subscriptions.push(vscode.workspace.onDidChangeTextDocument((event) => schedule(event.document)));
    subscriptions.push(vscode.workspace.onDidCloseTextDocument((document) => {
      cancel(document.uri);
      diagnostics.delete(document.uri);
    }));
    subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('proseguard')) refresh();
    }));
    subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(refresh));
    subscriptions.push(vscode.workspace.onDidSaveTextDocument((document) => {
      if (document.uri.scheme === 'file' && path.basename(document.uri.fsPath) === '.proseguard.json') refresh();
    }));
    const watcher = vscode.workspace.createFileSystemWatcher('**/.proseguard.json');
    subscriptions.push(watcher, watcher.onDidChange(refresh), watcher.onDidCreate(refresh), watcher.onDidDelete(refresh));
    refresh();
  }

  return {
    start,
    dispose() {
      disposed = true;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const subscription of subscriptions) subscription.dispose();
    },
  };
}

module.exports = { createController };
