---
name: psb-copy
description: "Write or edit every word printed on the site (titles, intros, captions, alt text, collection names, nav labels) without changing structure or appearance."
version: 1
---
**What** — every word that appears on the site.
**When** — the user wants a title, intro, caption, alt, collection name or nav label changed.
**Stop at** — structure, modules and looks; those are other skills.
**Hands to** — `psb-home`/`psb-compose` when the words need a new place.

# Edit Site Copy

## When to Use Me

- "Shorten this title."
- "Write an intro for this series."
- "Add captions to these photos."

## How I Work

1. Locate the source file holding the text: work, page, collection, or navigation entry.
2. Edit only the text fields, leaving all other fields untouched; make one focused edit at a time.
3. After editing, run `psb check --level save` (read-only, acquires no lock, writes nothing).
4. Never fabricate facts: keep photographer, location, camera settings, and dates factual; ask if unknown.
5. Match the user's voice; if the user provides examples, follow them closely.

## What I Do Not Do

- Do not change structure (→ `psb-new` / `psb-organize`), arrange blocks (→ `psb-compose`), or adjust theme colors (→ `psb-skin`).
- Which pages appear in nav belongs to `psb-organize`; where the nav sits belongs to `psb-frame`; I only edit the words.
- Stop here; hand placement work to `psb-home` or `psb-compose`.

## Before Wrapping Up

- Run a save-level check and read the updated text back to the user.
- Close with one plain-language line: "Shortened the title from 12 characters to 6."
