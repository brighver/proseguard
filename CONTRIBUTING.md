# Contributing to proseguard

Use Node.js 18 or newer. Run `npm test`, `npm run benchmark`, `npm run lint:docs`, and `npm run smoke` before proposing changes.

Pattern rules live in `rules/rules.json`. Give each rule a unique code, severity, description, pattern, message, and positive and negative examples. Keep fixes conservative and cover any new behavior with tests. The engine is shared by the CLI and browser; commit rules live in `src/rules/commit.js`.

The VS Code extension bundles a copy of the engine. Run `node scripts/build-vscode.js` after changing the engine, configuration loader, or rules; tests check that the bundled copy is current. See `extensions/vscode/README.md` for the extension development workflow.

The benchmark includes paired examples and a separate synthetic challenge set in `evals/challenge.json`. Add examples that reflect real editing contexts when changing rules. Each challenge lists expected rule codes; known false positives are listed separately and reported rather than counted as successes. Do not add new known false positives merely to make a change pass without explaining the tradeoff.
