---
name: psb-organize
description: "Move works and collections around: placement, order, parent hierarchy, nav slots, and safe deletion."
version: 1
---
**What** — change where things sit and in what order.
**When** — the user wants something moved, reordered, nested, added to nav, or deleted.
**Stop at** — creating entities (`psb-new`), words (`psb-copy`), looks (`psb-home`/`psb-skin`).
**Hands to** — `psb-copy` for labels, `psb-new` for new things.

# Organize Structure & Navigation

## When to Use Me

- "Move this series into the Graduation Trip collection at the end."
- "Add an About page to the navigation."
- "Delete this collection, keep the photos."

## How I Work

1. Run `psb content list` first to find target IDs; ask if anything is ambiguous.
2. Use `psb link set` for membership, order, parent hierarchy, and navigation slots (four target modes; run `psb --help` for flags).
3. Before deleting anything, run `psb content show` to check whether any page references it; update references first before deleting.
4. Always require explicit user confirmation before deletion, and delete only one item at a time.
5. Make one structural change at a time and state the new placement clearly afterward.

## What I Do Not Do

- Do not create entities, edit copy, or change visuals (→ `psb-new` / `psb-copy` / `psb-home`).
- Stop here; hand label wording to `psb-copy`.

## Before Wrapping Up

- Run `psb check --level save` to confirm no broken references remain.
- Close with one plain-language line: "Moved and placed last in the collection."
