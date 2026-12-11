---
name: psb-fix
description: "Fix errors until the check passes: resolve blocking diagnostics one by one without adding new features or redesigning."
version: 1
---
**What** — turn a failing check into a passing one.
**When** — the check reports errors, or publishing is blocked.
**Stop at** — new features and redesigns.
**Hands to** — `psb-publish` once it passes, `psb-audit` to re-test the affected paths.

# Fix Check Errors

## When to Use Me

- "The check is failing—please take a look."
- "It won't let me publish."
- "It says some images are missing."

## How I Work

1. Run `psb check` first, inspect `errorKind` and `target`; address required `error` items first and leave advisory warnings aside for now.
2. Fix one issue at a time and re-run after each fix; do not batch-guess or make unrelated edits.
3. Fix broken links, missing fields, and corrupted files as indicated; rules output codes and targets only—never invent sentences.
4. At most 3 attempts on the same issue; if it still fails, stop and state clearly where it is stuck and what human action is needed.
5. Hand back control.

## What I Do Not Do

- Do not add features, redesign pages (→ the owning card), or publish (→ `psb-publish`).
- Stop here; hand publishing to `psb-publish`.

## Before Wrapping Up

- `psb check --level save` passes (warnings allowed).
- Close with one plain-language line: "Fixed 3 errors; 1 advisory notice remains and does not block publishing."
