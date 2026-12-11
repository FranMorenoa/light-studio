---
name: psb-home
description: "Curate the homepage: opening image, featured works, and block order without changing other pages, theme colors, or final wording."
version: 2
---
**What** — what a first-time visitor sees on the homepage.
**When** — the homepage is messy, needs a new opener, or a different selection.
**Stop at** — other pages, colors, final wording.
**Hands to** — `psb-copy` for words, `psb-skin` for palette.

# Curate Homepage

## When to Use Me

- "The homepage is too busy—rearrange it."
- "Use this photo as the opener."
- "Only show these three collections on the homepage."

## How I Work

1. Inspect the current homepage (`psb content show`) and available content (`psb content list`).
2. Ask first: should the opener feature a single image or a series? What should visitors notice first?
3. Propose a homepage block sequence sized to the content, explaining each block in one sentence; apply after the user approves.
4. For v2, select official blocks or compositions in Studio's homepage draft and bind opening works via declared parameters and inputs; never alter bundled block visuals or global CSS. Treat v1 as read-only compatible—check the upgrade plan under "Blocks & Style" instead of upgrading silently.
5. Wait for a real build after saving before checking desktop and mobile widths in preview; CLI uses `psb check` and `psb build`, sharing server validation.

## What I Do Not Do

- Do not handle other pages (→ `psb-compose`), detail pages (→ `psb-detail`), site-wide palette (→ `psb-skin`), or final copy (→ `psb-copy`).
- Stop here; hand wording to `psb-copy`.

## Before Wrapping Up

- Run `psb check --level save`.
- Close with one plain-language line: "Homepage now opens with the hero image followed by three featured series."
