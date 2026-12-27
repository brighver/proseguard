# proseguard for VS Code

Show proseguard findings as you type in Markdown, plain text, MDX, and Git commit messages. Findings appear in the editor and Problems view, with rule codes and configured severities. Changes are debounced; diagnostics are cleared when a document closes or checking is disabled.

The extension bundles the proseguard engine. It reads the nearest `.proseguard.json` starting from the document's workspace folder, using the same rule overrides and exclusions as the CLI. For a file outside a workspace it starts from that file's directory. An unsaved document uses its workspace when available. Save configuration changes to refresh diagnostics. A malformed configuration is reported as an error and diagnostics for affected documents are cleared until it is fixed.

Use the VS Code settings `proseguard.enabled` and `proseguard.languages` to control checking. Only local files and untitled documents are checked. The extension runs in the workspace extension host and does not support VS Code for the Web.

## Run locally

From the proseguard project directory, run `node scripts/build-vscode.js` after changes to the engine or rules. Open the `extensions/vscode` folder as the VS Code workspace and press F5 with **Run proseguard extension** selected. In the Extension Development Host, open a project and edit a Markdown file. For example, `Please recieve the response.` should show a `SPELL-02` diagnostic. The `publisher` field is a placeholder for development; publishing requires a publisher the maintainer controls.

## Package and install locally

From the project directory, run `pwsh -NoProfile -File scripts/package-vscode.ps1`. The script builds the bundled runtime and creates `extensions/vscode/proseguard-0.3.0.vsix`; it refuses to overwrite an existing file. In VS Code, choose **Extensions: Install from VSIX** and select that file. This local package is not published to the Marketplace.

The integration runner in `integration/run.cjs` can be run by a VS Code Extension Development Host with `--extensionDevelopmentPath` and `--extensionTestsPath`. Set `PROSEGUARD_HOST_RESULT` to a writable result file and open an isolated test workspace. The runner edits a test document and creates `.proseguard.json` in that workspace.

The engine is deterministic and uses no external service. Phrase rules are editorial suggestions and may still miss context; see the project README for limitations and suppression syntax.
