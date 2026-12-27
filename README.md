# proseguard

proseguard checks English developer writing with 30 deterministic rules: 25 phrase and spelling checks and five commit-message checks. It includes a CLI, browser playground, MCP server, GitHub Action, and agent skill. Node.js 18 or newer is required; there are no runtime dependencies.

## Get started

From a checkout:

```sh
node bin/proseguard.js lint README.md
node bin/proseguard.js lint --commit-msg .git/COMMIT_EDITMSG
node bin/proseguard.js rules
npm run playground
```

Open `http://localhost:4173/playground/` for the browser playground. Install the skill from a hosted checkout with `npx skills add <owner>/proseguard --skill proseguard` once the repository is hosted.

## Rules and limitations

`STYLE` flags stock or promotional phrases, `WORD` flags potentially wordy phrases, `SPELL` flags a small set of common misspellings, and `COMMIT` checks Conventional Commit structure and a small set of non-imperative verbs. Phrase findings are editorial prompts, not proof that wording is wrong. Spelling checks use US English for their listed words; this is not a comprehensive grammar checker. Run `node bin/proseguard.js rules` for the complete list.

Markdown code fences, inline code, and link destinations are skipped, as are HTTP and HTTPS URLs in all input modes. Link labels remain subject to linting. `--fix` applies only mapped spelling replacements; review changes before committing. Add `--json` for structured output and `--fail-on error|warn|info` to set the failure threshold (default: `error`). Pass `-` to read plain text from standard input. Exit codes are 0 for success, 1 for findings at the threshold, and 2 for usage or read errors.

Single-line text in matching straight or curly quotation marks is skipped, including during fixes. Spelling checks also skip a word immediately after reporting verbs such as “typed” or “wrote”. These heuristics can miss errors and cannot reliably identify every quotation. STYLE-05 targets redundant conclusion boilerplate; STYLE-06 targets “cutting-edge” immediately before selected technology nouns, so broader uses may go unreported.

With `--fix -`, the corrected text is written to standard output and the exit code reflects any remaining findings. Use stdin on its own, without `--json` or additional file paths.

## Project configuration

Create `.proseguard.json` in the project directory:

```json
{
  "rules": {
    "STYLE-01": "off",
    "SPELL-02": "warn",
    "COMMIT-03": "error"
  },
  "exclude": ["vendor/**", "**/*.generated.md"]
}
```

Rule values are `off`, `error`, `warn`, or `info`; unspecified rules retain their defaults. Overrides apply to findings and fixes, including commit-message checks. `--fail-on` determines which configured severities cause exit code 1. An unknown rule, invalid severity, malformed configuration, or unknown option causes exit code 2.

For `lint`, proseguard searches the current working directory and its parents for the nearest configuration. Use `--config path/to/config.json` to select a file, or `--no-config` to skip discovery. Only one file is used; configurations are not merged. The GitHub Action runs the CLI in the checkout working directory and uses the same discovery. The `rules` command, browser playground, and MCP server use the built-in defaults.

Exclusions match file paths relative to the configuration file's directory, including explicitly supplied files and commit-message files. Patterns use forward slashes and support `*` within a path segment, `?` for one character, and `**` across segments; `**/` also matches zero directories. For example, `vendor/**` excludes files under `vendor`, and `**/*.generated.md` matches at any depth. Patterns do not support negation, character classes, or paths outside the configuration directory. Standard input is never excluded. If every file is excluded, the command succeeds with zero files checked.

Suppress a finding on its line or the preceding line with a reason:

```text
<!-- proseguard-ignore STYLE-01 -- quoted customer wording -->
```

## Integrations

The desktop VS Code extension in `extensions/vscode/` shows live diagnostics using the same engine and project configuration. Run it in a development host or package it as a VSIX using the instructions in its [README](extensions/vscode/README.md).

Run `node bin/proseguard.js mcp` to expose `audit_text` and `list_rules` over stdio. For a GitHub Action, check out the repository and use `<owner>/proseguard@<ref>` with optional `files`, `commit-msg`, and `fail-on` inputs. List files separated by spaces, or use a multiline input with one path per line to include spaces in filenames. See `action.yml` for details.

The agent skill lives in `skills/proseguard/`. The rule definitions are in `rules/rules.json`; `src/engine.js` is shared by the CLI and playground.

## Development

Run `npm test`, `npm run benchmark`, `npm run lint:docs`, and `npm run smoke`. The benchmark includes paired rule samples and an independent synthetic challenge set covering code, quotations, names, English varieties, and commit messages. It reports documented known false positives separately; unexpected findings and missed expected findings fail the check. The set is not a measure of general writing accuracy. See [CONTRIBUTING.md](CONTRIBUTING.md). MIT licensed.
