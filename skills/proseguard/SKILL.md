---
name: proseguard
description: Write and review clear English developer documentation, commit messages, error messages, and UI copy.
license: MIT
---

# proseguard

Write direct, specific English for developer and user-facing text. Read `references/style.md` before editing. Preserve facts, identifiers, commands, paths, quotations, and the requested format. Do not invent details.

For commit subjects, use the project's conventions and an imperative verb, such as `feat: add CSV export`. For errors, explain what failed and an actionable next step when known. Use the project's established English variety and voice.

When available, run `proseguard lint <file>` or `proseguard lint --commit-msg <file>`. Review findings in context; never change quotations or names merely to silence a rule. For justified exceptions, use `proseguard-ignore CODE -- reason` in a comment on the same or preceding line.
