const path = require('node:path');
const { pathToFileURL } = require('node:url');
const vscode = require('vscode');
const { createController } = require('./lib/controller.cjs');

async function activate(context) {
  const runtime = path.join(context.extensionPath, 'dist', 'src');
  try {
    const [lint, config] = await Promise.all([
      import(pathToFileURL(path.join(runtime, 'lint.js')).href),
      import(pathToFileURL(path.join(runtime, 'config.js')).href),
    ]);
    const controller = createController(vscode, { ...lint, ...config });
    context.subscriptions.push(controller);
    controller.start();
  } catch (error) {
    vscode.window.showErrorMessage(`proseguard could not start: ${error.message}. Run the extension build script.`);
  }
}

module.exports = { activate };
