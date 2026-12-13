---
name: contrib-create-pr
description: Prepare, verify, and create a pull request for this repository following branch, commit/PR title, changeset, ADR, and template conventions.
---

# Contributor PR Workflow (`contrib-create-pr`)

Use this skill when preparing to push changes and open a Pull Request against `main`.

## 1. Inspect Scope & Branch

1. Run `git status` and `git diff` to confirm all changes stay strictly within the intended task scope:
   - No generated artifacts (`dist/`, `node_modules/`, `tests/.tmp/`), stray formatting edits, or unrelated file changes.
   - `.agents/skills/` has NOT been modified unless explicitly updating end-user site skills (which also requires updating `.agents/_shared/version.json` and ADRs).
2. Check the current branch name (`git branch --show-current`):
   - Must follow `<type>/<topic>` in lowercase kebab-case (e.g., `feat/address-pool-naming`, `fix/import-dedupe`).
   - Allowed contributor branch types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `perf` (`release/*` and `hotfix/*` are Owner-only).

## 2. Run Mandatory Verification

Run the required checks locally before drafting the PR:

1. **Always run**:
   ```bash
   pnpm check
   ```
   (`skills:check` + `commands:check` + `typecheck` + `lint` + `deps:check` + `format:check` + `test`)
2. **If official blocks or style families under `apps/site-runtime/style-families/` changed**:
   ```bash
   node scripts/refresh-block-digests.mjs --family all --check
   ```
3. **If any `.md` documentation changed**:
   ```bash
   pnpm docs:check
   ```

Do not claim a check passed unless you ran it after your final edit and observed it exit `0`.

## 3. Check Changeset, ADR & Governance Gates

- **Changeset (`packages/*`)**: If any package under `packages/*` changed in user-facing behavior, public types, or build output, add a changeset via `pnpm changeset`. All 13 packages share a `fixed` version group in `.changeset/config.json`; never manually edit `package.json` versions or `CHANGELOG.md`. Pure docs, CI, or test-only PRs do not need a changeset.
- **Frozen Contracts (`docs/specs/*`, `docs/architecture/packages.md`, `docs/dev/testing.md`, `docs/dev/toolchain.md`)**: Any change to a `status: frozen` document requires an ADR (`docs/adr/NNNN-*.md`) and a `D-NNN` entry in `docs/ARCHITECTURE.md` §2 linked in the PR. Use `contrib-draft-adr` if not yet drafted.
- **Governance Files (`GOVERNANCE.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `.github/CODEOWNERS`, `.github/pull_request_template.md`)**: Requires Owner approval and an append-only record under `docs/records/YYYY-MM-DD-治理变更.md` per `GOVERNANCE.md` §8.

## 4. Draft PR Title & Body

1. **PR Title** (CI enforces this format; it becomes the squash-merged commit title):
   - Format: `<type>[(scope)]: <concise English summary>` (imperative mood in English, optional `!` before `:` for breaking changes).
   - Valid `<type>` values: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `perf`, `revert`.
   - Optional `(scope)` uses `[a-z0-9._/-]+` (e.g., `feat(studio): add AI assistant hub`, `fix(media): strip GPS from EXIF frame`).
   - Do **NOT** end the title with a period (`。` or `.`).
   - Direct commits (when made by maintainers) also use English `<type>[(scope)]: <summary>` + `What` / `Verification` / `Risk` body per `docs/contributing/commits.md`.
2. **PR Body** strictly matching `.github/pull_request_template.md`:
   - `## Summary` — concise overview and `Closes #<issue>` (or remove/leave `Closes #` if no issue).
   - `## Before & After` — `- **Before**: ...` and `- **After**: ...` (`No behavior change` if internal).
   - `## Why & Scope` — root cause, trade-offs, rejected alternatives, and `改动范围 / Scope: <paths>`.
   - `## Validation & Screenshots` — exact `Command(s)` run with observed results; include desktop + mobile screenshots for UI or official block changes.
   - `## Release Note` — user-facing sentence inside the ```` ```release-note ```` fence, or `NONE`.
   - `## Checklist` — mark verified items only (scope, `pnpm check`, block digests if applicable, changeset if applicable, ADR + `D-NNN` if applicable, and the `AGPL-3.0` + lightweight CLA confirmation referencing `GOVERNANCE.md` §3).
   - **Rule**: Keep NO strict AI disclosure checkboxes or "author can explain every line without AI" attestations. Use backticks for repo paths (e.g., `` `docs/ARCHITECTURE.md` ``) instead of relative Markdown links so `.github/` paths never break.

## 5. Confirm & Create PR

1. Show the user the exact drafted PR title, PR body, target base branch (`main`), and verification summary.
2. **Wait for explicit user confirmation** before pushing the branch or creating the PR.
3. Once confirmed, push and create the PR:
   ```bash
   git push -u origin "$(git branch --show-current)"
   gh pr create --base main --title "<title>" --body-file <draft-body-file>
   ```
