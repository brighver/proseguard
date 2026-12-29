# proseguard

proseguard is an English writing linter for the text around your code, including README files, documentation, error messages, UI copy, and Git commit messages. It finds common misspellings, wordy phrases, stock language, and commit-message issues. It runs locally with no API key or runtime dependencies.

For example, it flags `recieve` as `SPELL-02` and suggests `receive`. It can also flag a commit subject such as `feat: adding export.` for using “adding” and ending with a period. Findings are suggestions to review in context, not a judgment that the text is always wrong.

Use proseguard in the terminal, as live diagnostics in VS Code, in a GitHub Action, through an MCP client, or as an agent skill. The browser playground uses the same lint engine.

## Check your project from the command line

Install Node.js 18 or newer and Git. Clone proseguard into a folder next to your own project, then run the linter from your project directory.

```sh
git clone https://github.com/brighver/proseguard.git
cd your-project

# Check a file in your project
node ../proseguard/bin/proseguard.js lint README.md

# Check a Git commit message in your project
node ../proseguard/bin/proseguard.js lint --commit-msg .git/COMMIT_EDITMSG

# See all available rules
node ../proseguard/bin/proseguard.js rules
```

Replace `your-project` with your project's folder name. This example assumes your project and the proseguard clone share a parent directory. If they do not, replace `../proseguard/bin/proseguard.js` with the path to the cloned script. `README.md` and `.git/COMMIT_EDITMSG` refer to files in your own project. The commit-message file is created by Git when you make a commit.

There is nothing to install inside the proseguard clone. Run the commands from your project directory so proseguard can find your project's configuration.

Add `--fail-on warn` to make warnings fail a CI step, or `--json` for machine-readable output. `--fix` rewrites mapped spelling mistakes in place; review the changes afterward. Use `-` instead of a filename to read plain text from standard input. Exit codes are `0` for success, `1` when findings meet the chosen threshold, and `2` for usage, configuration, or read errors. The default threshold is `error`.

Use `--sarif` to emit SARIF 2.1.0 for GitHub code scanning and other compatible tools. SARIF and JSON output cannot be selected together.

For an existing project, create a baseline and enforce only new findings:

```sh
node ../proseguard/bin/proseguard.js baseline create README.md docs/*.md --output .proseguard-baseline.json
node ../proseguard/bin/proseguard.js lint --baseline .proseguard-baseline.json README.md docs/*.md
```

Commit the baseline file. Refresh it intentionally after fixing old findings. A baseline matches the file, rule, location, and text of each existing finding.

With `--fix -`, corrected text goes to standard output and the exit code reflects any remaining findings. Use stdin on its own, without `--json` or additional file paths.

## See findings as you type in VS Code

1. [Download the prebuilt VSIX](https://raw.githubusercontent.com/brighver/proseguard/refs/heads/main/extensions/vscode/proseguard-0.3.0.vsix).
2. In desktop VS Code, open the Command Palette and choose **Extensions: Install from VSIX**. Select the downloaded file.
3. Open a Markdown, plain-text, MDX, or Git commit-message document and start writing. Findings appear in the editor and Problems view.

The extension checks documents in your own workspace using the same rules and project configuration as the CLI. You do not need to clone proseguard to use the VSIX. It supports local files and untitled documents in desktop VS Code; VS Code for the Web is not supported. See the [extension README](extensions/vscode/README.md) for settings and how to rebuild the VSIX.

## Check your documentation with GitHub Actions

Add a workflow such as `.github/workflows/proseguard.yml` to your own repository.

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

The action checks files in your repository, not the proseguard repository. Change `README.md` to the file you want to check. `brighver/proseguard@main` identifies where GitHub should get the action; it does not change the repository being checked.

The action requires Node.js 18 or newer on the runner. If `files` is omitted, it checks changed Markdown and text files for a push or pull request; the checkout needs the relevant Git history. It also accepts `commit-msg` and `fail-on`. Supply multiple paths separated by spaces, or one path per line when a filename contains spaces. `@main` follows the latest changes; pin the action to a commit SHA for a fixed version.

The action emits GitHub workflow annotations and an Actions job summary by default. Set `annotations: false` to disable inline annotations. Set `baseline: .proseguard-baseline.json` to ignore findings already recorded in a baseline. Set `sarif-file: proseguard.sarif` to write a SARIF file, then upload it with GitHub's `github/codeql-action/upload-sarif` action.

## Playground, MCP, and agent skill

- **Playground** — try the [online playground](https://brighver.github.io/proseguard/playground/), or run `npm run playground` from the proseguard clone and open `http://localhost:4173/playground/`. Text is processed in your browser.
- **MCP** — configure your MCP client to run Node with the absolute path to the cloned `bin/proseguard.js` script and the `mcp` argument. The stdio server exposes `audit_text` and `list_rules` for your own text.
- **Agent skill** — install the skill with `npx skills add brighver/proseguard --skill proseguard`, or read [the skill](skills/proseguard/SKILL.md) directly.

## What the rules check

The project has 30 deterministic rules, including 25 phrase and spelling checks and five commit-message checks.

| Prefix | Checks |
| --- | --- |
| `SPELL` | A small list of common misspellings, with mapped fixes |
| `WORD` | Potentially wordy phrases |
| `STYLE` | Selected stock or promotional phrases |
| `COMMIT` | Subject length, format, selected non-imperative verbs, punctuation, and body spacing |

This is not a comprehensive grammar checker or an AI detector. Phrase rules are editorial prompts, and spelling coverage is limited. The linter skips Markdown code fences, inline code, link destinations, and HTTP/HTTPS URLs; link labels remain subject to linting. Single-line text in matching straight or curly quotation marks is skipped, including during fixes. Spelling checks also skip a word immediately after reporting verbs such as “typed” or “wrote”. These heuristics can miss errors and cannot reliably identify every quotation.

`STYLE-05` targets redundant conclusion boilerplate; `STYLE-06` targets “cutting-edge” immediately before selected technology nouns. Broader uses may go unreported. Use `node bin/proseguard.js rules` for descriptions and severities.

## Project configuration

Create `.proseguard.json` in your project to change rules or exclude files.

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

Run `node ../proseguard/bin/proseguard.js init` from a project to create this file. Use `"extends": "strict"` to enable every rule as an error. File overrides can apply different settings to matching paths.

Use `node ../proseguard/bin/proseguard.js validate-config` to check the nearest project configuration before CI. Explain any built in rule with `node ../proseguard/bin/proseguard.js explain SPELL-02`.

```json
{
  "extends": "recommended",
  "overrides": [
    { "files": ["docs/**"], "rules": { "WORD-01": "warn" } }
  ]
}
```

Projects can add approved terms and deterministic local rules. Dictionary words suppress spelling findings. Custom rules default to error severity and use the same pattern fields as built in rules.

```json
{
  "dictionary": ["WebAssembly", "Proseguard"],
  "customRules": [
    {
      "code": "TEAM-01",
      "pattern": "utilize",
      "message": "Prefer a simpler word than {match}."
    }
  ]
}
```

## Use the library

The package exposes the same engine used by the CLI for Node.js integrations.

```js
import { lintText } from 'proseguard';

const findings = lintText('Please recieve the request.', { markdown: false });
```

The public API also includes `lintCommitMessage`, `fixText`, `allRules`, `loadConfig`, and `toSarif`.

Rule values are `off`, `error`, `warn`, or `info`; unspecified rules retain their defaults. Overrides apply to findings and fixes, including commit-message checks. `--fail-on` determines which configured severities cause exit code `1`. An unknown rule, invalid severity, malformed configuration, or unknown option causes exit code `2`.

For `lint`, proseguard searches the current working directory and its parents for the nearest configuration. Use `--config path/to/config.json` to select a file, or `--no-config` to skip discovery. Only one file is used; configurations are not merged. The GitHub Action runs the CLI in the checkout working directory and uses the same discovery. The `rules` command, browser playground, and MCP server use the built-in defaults.

Exclusions match paths relative to the configuration file's directory, including explicitly supplied files and commit-message files. Patterns use forward slashes and support `*` within one path segment, `?` for one character, and `**` across segments; `**/` also matches zero directories. Patterns do not support negation, character classes, or paths outside the configuration directory. Standard input is never excluded. If every file is excluded, the command succeeds with zero files checked.

To suppress a specific finding, put a directive with a reason on the same line or the preceding line.

```text
<!-- proseguard-ignore STYLE-01 -- quoted customer wording -->
```

## Development

From the proseguard clone, run `npm test`, `npm run benchmark`, `npm run lint:docs`, and `npm run smoke`. The benchmark includes paired rule samples and an independent synthetic challenge set covering code, quotations, names, English varieties, and commit messages. It reports documented known false positives separately; unexpected findings and missed expected findings fail the check. The set is not a measure of general writing accuracy.

See [CONTRIBUTING.md](CONTRIBUTING.md). Released under the [MIT License](LICENSE).
