---
name: contrib-draft-adr
description: Draft a sequential Architecture Decision Record (ADR) under docs/adr/, register D-NNN in docs/ARCHITECTURE.md, regenerate docs/README.md, and verify docs checks.
---

# Drafting an Architecture Decision Record (`contrib-draft-adr`)

## 1. When an ADR Is Required

An ADR is mandatory **before or alongside** changing any of the following (no exemptions for "small" changes):

- Any of the 9 core frozen contracts (`docs/specs/data-model.md`, `docs/specs/project-layout.md`, `docs/specs/build-output.md`, `docs/specs/diagnostics.md`, `docs/specs/checks.md`, `docs/specs/template-contract.md`, `docs/specs/skill-commands.md`, `docs/architecture/packages.md`, `docs/dev/testing.md`) or `docs/specs/performance.md` / `docs/dev/toolchain.md` (`status: frozen`).
- Adding new dependencies or upgrading locked toolchain versions (check `docs/dev/toolchain.md`).
- Significant architecture, package-boundary, runtime-protocol, or governance changes (`GOVERNANCE.md` §5).

## 2. Check Sequential Numbering

1. Inspect `docs/adr/` to find the highest existing `NNNN-*.md` file (e.g., `0100-block-variant-metadata-and-preview.md`).
   - The next file **must** be sequential (`0101-<kebab-slug>.md`). Gaps, duplicates, or reusing retired numbers fail `pnpm docs:check` Rule 6.
2. Inspect `docs/ARCHITECTURE.md` §2 (decision table) to find the highest `D-NNN` ID (e.g., `D-301`) so your new decision ID(s) continue sequentially (`D-302`, ...).
3. Check `docs/specs/README.md` §3 (dependency graph) to identify every downstream contract or package affected by the change.

## 3. Author the ADR File

Create `docs/adr/NNNN-<title-slug>.md` following `GOVERNANCE.md` §5.1 and `scripts/check-agent-docs.mjs`:

1. **YAML Frontmatter**:
   - `title`: `ADR-NNNN <Title>`
   - `summary`: Concise one-line summary (used to generate `docs/README.md`).
   - `status`: `accepted` | `superseded` | `rejected` (use `draft` if still awaiting Owner sign-off, or follow active repo convention).
   - `updated`: `YYYY-MM-DD` (and optionally `date` / `deciders`).
   - `sources`: Non-empty YAML list of real repo-root file paths (every entry is checked on disk by `pnpm docs:check` Rule 3).
2. **Required Body Sections**:
   - **背景 / Context**: What problem, gap, or invariant conflict motivated this ADR.
   - **决策 / Decision**: Numbered `D-NNN` decision(s) with exact scope, invariants, and boundaries.
   - **备选方案与否决理由 / Rejected Alternatives & Trade-offs**: At least one rejected alternative, why it was rejected, and the cost/trade-off accepted.
   - **契约影响与回滚 / Contract, Downstream Impact & Rollback**: Which specs, packages, or docs change, backwards compatibility notes, and how to roll back.
3. **Supersede, Never Rewrite**:
   - If reversing or revising an existing accepted ADR, write a **new** sequential ADR and only update the old ADR's `status` to `superseded` with a pointer to the new ADR number.
4. **Link Hygiene**:
   - Ensure every relative Markdown link `[...](...)` in the ADR resolves to a real file on disk (`pnpm docs:check` Rule 1).

## 4. Sync Index & Verify

1. Add the new `D-NNN` row(s) to `docs/ARCHITECTURE.md` §2 (and §13 round record if applicable), linking the new ADR.
2. Regenerate `docs/README.md` from frontmatter (never hand-edit `docs/README.md`):
   ```bash
   node scripts/check-agent-docs.mjs --write-index
   ```
3. Run the documentation gate and confirm it passes:
   ```bash
   pnpm docs:check
   ```
4. Link the ADR path (`docs/adr/NNNN-*.md`) and `D-NNN` ID in your PR description (`## Why & Scope` and Checklist).
