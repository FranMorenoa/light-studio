---
name: psb-new
description: "Create the structural skeleton: project, works, series and collections, without naming or writing copy."
version: 1
---
**What** — create entries: the project, works, series, collections.
**When** — the user asks to add a work, series or collection.
**Stop at** — names, text and layout; those belong to `psb-copy`.
**Hands to** — `psb-copy` (names and text), `psb-organize` (placement).

# Create Structural Skeleton

## When to Use Me

- "Make a series out of these photos."
- "Create a new collection called Graduation Trip."
- "Set up the project first."

## How I Work

1. Run `psb content list` first to confirm asset IDs and existing structure.
2. Create works/series with `psb content work create`, and collections with `psb content collection create`; run `psb --help` for exact options.
3. Create one entity at a time; immediately remind the user to name it—placeholder names do not count as finished content.
4. Use `psb link set` when attaching covers or members; never hand-edit files for linking.
5. Hand back control.

## What I Do Not Do

- Do not invent titles, write intros, or compose pages (→ `psb-copy` / `psb-compose`).
- Do not build ownership/placement hierarchies beyond creation (→ `psb-organize`).
- Stop here; hand naming and wording to `psb-copy`.

## Before Wrapping Up

- Run `psb check --level save` to confirm no new errors were introduced.
- Close with one plain-language line: "Skeleton created—let's give it a title next."
