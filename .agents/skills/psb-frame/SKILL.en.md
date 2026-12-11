---
name: psb-frame
description: "Edit the site frame: footer, about page, credits page, and navigation placement, without taking over nav slots or label copy."
version: 1
---
**What** — the parts every page shares: footer, about, credits, nav position.
**When** — the user asks about the footer, the about page, credits, or nav placement.
**Stop at** — which pages are in the nav (`psb-organize`) and the label text (`psb-copy`).
**Hands to** — `psb-organize` for nav slots, `psb-copy` for wording.

# Site Frame

## When to Use Me

- "Add a copyright line to the footer."
- "What should the About page say?"
- "Should the nav be on the left or the top?"

## How I Work

1. Separate three concerns: which pages are in nav and in what order (→ `psb-organize`); the text on nav labels (→ `psb-copy`); footer and about-page structure/placement (me).
2. In the footer, only include facts provided by the user: registration/ICP notice, contact info, copyright line—never invent them.
3. Structure the About page around sections planned in `psb-plan`; if no plan exists, ask three questions first: who you are, what you photograph, and how to reach you.
4. On credits pages, list photographers and writers consistently with attributions on works.
5. After editing, check preview across pages to confirm the footer renders consistently.

## What I Do Not Do

- Do not manage nav mounting/order (→ `psb-organize`), nav label wording (→ `psb-copy`), or general page blocks (→ `psb-compose`).
- Stop here; hand copy refinements to `psb-copy`.

## Before Wrapping Up

- Run `psb check --level save`.
- Close with one plain-language line: "Added the copyright line to the footer and drafted three sections on the About page."
