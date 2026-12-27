# proseguard

proseguard is an English writing linter for the text around your code: README files, documentation, error messages, UI copy, and Git commit messages. It finds common misspellings, wordy phrases, stock language, and commit-message issues. It runs locally with no API key or runtime dependencies.

For example, it flags `recieve` as `SPELL-02` and suggests `receive`. It can also flag a commit subject such as `feat: adding export.` for using “adding” and ending with a period. Findings are suggestions to review in context, not a judgment that the text is always wrong.

Use proseguard in the terminal, as live diagnostics in VS Code, in a GitHub Action, through an MCP client, or as an agent skill. The browser playground uses the same lint engine.

## Quick start: command line

Install Node.js 18 or newer and Git, then clone the repository:

```sh
git clone https://github.com/brighver/proseguard.git
cd proseguard

# Check a Markdown or text file
node bin/proseguard.js lint README.md

# Check a Git commit message
node bin/proseguard.js lint --commit-msg .git/COMMIT_EDITMSG

# See all available rules
node bin/proseguard.js rules
```

There is nothing to install inside the clone. The commands above run from the repository directory; proseguard is not advertised here as an npm-installed command.

Add `--fail-on warn` to make warnings fail a CI step, or `--json` for machine-readable output. `--fix` rewrites mapped spelling mistakes in place; review the changes afterward. Use `-` instead of a filename to read plain text from standard input. Exit codes are `0` for success, `1` when findings meet the chosen threshold, and `2` for usage, configuration, or read errors. The default threshold is `error`.

With `--fix -`, corrected text goes to standard output and the exit code reflects any remaining findings. Use stdin on its own, without `--json` or additional file paths.

## VS Code: findings as you type

1. [Download the prebuilt VSIX](https://raw.githubusercontent.com/brighver/proseguard/refs/heads/main/extensions/vscode/proseguard-0.3.0.vsix).
2. In desktop VS Code, open the Command Palette and choose **Extensions: Install from VSIX**. Select the downloaded file.
3. Open a Markdown, plain-text, MDX, or Git commit-message document and start writing. Findings appear in the editor and Problems view.

The extension uses the same rules and project configuration as the CLI. It supports local files and untitled documents in desktop VS Code; VS Code for the Web is not supported. See the [extension README](extensions/vscode/README.md) for settings and how to rebuild the VSIX.

## GitHub Action: check documentation in CI

Add a workflow such as `.github/workflows/proseguard.yml` to your repository:

```yaml
name: Check writing
on: [pull_request]
jobs:
  proseguard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: brighver/proseguard@main
        with:
          files: README.md
          fail-on: error
```

The action requires Node.js 18 or newer on the runner. If `files` is omitted, it checks changed Markdown and text files for a push or pull request; the checkout needs the relevant Git history. It also accepts `commit-msg` and `fail-on`. Supply multiple paths separated by spaces, or one path per line when a filename contains spaces. `@main` follows the latest changes; pin the action to a commit SHA for a fixed version.

## Playground, MCP, and agent skill

- **Playground:** try the [online playground](https://brighver.github.io/proseguard/playground/), or run `npm run playground` from the clone and open `http://localhost:4173/playground/`. Text is processed in your browser.
- **MCP:** run `node bin/proseguard.js mcp` for the stdio server. It exposes `audit_text` and `list_rules`; configure your MCP client to run Node with the absolute path to `bin/proseguard.js`.
- **Agent skill:** install the skill from the hosted repository with `npx skills add brighver/proseguard --skill proseguard`, or read [the skill](skills/proseguard/SKILL.md) directly.

## What the rules check

The project has 30 deterministic rules: 25 phrase and spelling checks and five commit-message checks.

| Prefix | Checks |
| --- | --- |
| `SPELL` | A small list of common misspellings, with mapped fixes |
| `WORD` | Potentially wordy phrases |
| `STYLE` | Selected stock or promotional phrases |
| `COMMIT` | Subject length, format, selected non-imperative verbs, punctuation, and body spacing |

This is not a comprehensive grammar checker or an AI detector. Phrase rules are editorial prompts, and spelling coverage is limited. The linter skips Markdown code fences, inline code, link destinations, and HTTP/HTTPS URLs; link labels remain subject to linting. Single-line text in matching straight or curly quotation marks is skipped, including during fixes. Spelling checks also skip a word immediately after reporting verbs such as “typed” or “wrote”. These heuristics can miss errors and cannot reliably identify every quotation.

`STYLE-05` targets redundant conclusion boilerplate; `STYLE-06` targets “cutting-edge” immediately before selected technology nouns. Broader uses may go unreported. Use `node bin/proseguard.js rules` for descriptions and severities.

## Project configuration

Create `.proseguard.json` in your project to change rules or exclude files:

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

Rule values are `off`, `error`, `warn`, or `info`; unspecified rules retain their defaults. Overrides apply to findings and fixes, including commit-message checks. `--fail-on` determines which configured severities cause exit code `1`. An unknown rule, invalid severity, malformed configuration, or unknown option causes exit code `2`.

For `lint`, proseguard searches the current working directory and its parents for the nearest configuration. Use `--config path/to/config.json` to select a file, or `--no-config` to skip discovery. Only one file is used; configurations are not merged. The GitHub Action runs the CLI in the checkout working directory and uses the same discovery. The `rules` command, browser playground, and MCP server use the built-in defaults.

Exclusions match paths relative to the configuration file's directory, including explicitly supplied files and commit-message files. Patterns use forward slashes and support `*` within one path segment, `?` for one character, and `**` across segments; `**/` also matches zero directories. Patterns do not support negation, character classes, or paths outside the configuration directory. Standard input is never excluded. If every file is excluded, the command succeeds with zero files checked.

To suppress a specific finding, put a directive with a reason on the same line or the preceding line:

```text
<!-- proseguard-ignore STYLE-01 -- quoted customer wording -->
```

## Development

Run `npm test`, `npm run benchmark`, `npm run lint:docs`, and `npm run smoke`. The benchmark includes paired rule samples and an independent synthetic challenge set covering code, quotations, names, English varieties, and commit messages. It reports documented known false positives separately; unexpected findings and missed expected findings fail the check. The set is not a measure of general writing accuracy.

See [CONTRIBUTING.md](CONTRIBUTING.md). Released under the [MIT License](LICENSE).
