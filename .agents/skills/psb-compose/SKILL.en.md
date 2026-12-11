---
name: psb-compose
description: "Arrange approved blocks and portable compositions in one page draft for regular pages (excluding homepage and work detail preset)."
version: 2
---
**What** — decide a page's blocks, bindings and order.
**When** — the user says a normal page is messy or asks what it should contain.
**Stop at** — the homepage (`psb-home`) and the work detail page (`psb-detail`).
**Hands to** — `psb-home`, `psb-detail`, `psb-copy` for words.

# Compose Pages

## When to Use Me

- "Rearrange the About page."
- "What modules or blocks should this page have?"
- "Should we add a contact section to this page?"

## How I Work

1. Run `psb content show` first to check the project `schemaVersion` and page state; treat v1 projects as read-only compatible—view the explicit upgrade status in Studio under "Blocks & Style" instead of migrating silently.
2. Propose at least two ordering options, summarizing each in one sentence ("what visitors see first, then next"); if the user already has a plan, follow theirs.
3. For v2, install a composition or add blocks from the library inside the same Studio page draft; choose only approved official blocks (or `blocks/` custom blocks) compatible with the active style family and `pageKind`. Once installed, blocks can be reordered, swapped, and bound independently; swapping variants preserves `instanceId` and deletion can be undone.
4. Follow each block's declared parameter schema; point missing images or broken references directly to the corresponding binding control. When saving a user composition, convert bindings into input slots without copying entity IDs or raw file paths. Hand copy edits to `psb-copy`.
5. Wait for an actual build after saving before inspecting preview; live drag/sort order does not mean the build finished. On CLI, use `psb check` and `psb build`; never use legacy `psb link set --page --modules` on v2 pages.

## What I Do Not Do

- Do not handle the homepage (→ `psb-home`), work detail pages (→ `psb-detail`), copywriting (→ `psb-copy`), or colors/theme (→ `psb-skin`).
- Stop here; hand copy work down to `psb-copy`.

## Before Wrapping Up

- Run `psb check --level save`.
- Close with one plain-language line: "Page arranged from top to bottom: intro, works, and contact."
