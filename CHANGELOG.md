# Changelog

## Unreleased

- Add a desktop VS Code extension for live proseguard diagnostics.
- Add real extension-host integration checks and a local VSIX packaging script.
- Protect URLs and Markdown link destinations, handle quoted contractions and Unicode word boundaries, and accept more Conventional Commit types and scopes.
- Reduce false positives in quoted text, reported spelling, literal descriptions, and technical type references. Narrow STYLE-05 and STYLE-06 to more specific contexts.
- Add project configuration for rule severity, disabling rules, and file exclusions.
- Expand the evaluation with independent challenge cases and report known false positives.

## 0.3.0

- Rename the project and CLI to proseguard and target English developer writing.
- Introduce English-focused STYLE, WORD, SPELL, and COMMIT rules and examples.
- Update the playground, MCP server, benchmark, and agent skill.

This release changes the CLI name, suppression directive, rule codes, and skill path. Existing integrations need updating.
## Unreleased

- Added a public Node.js API through the package root.
- Added SARIF 2.1.0 output with the `--sarif` CLI option.

