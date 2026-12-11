---
name: psb-mobile
description: "Check the site at phone widths and fix mobile layout issues using declared responsive variants and parameters without altering desktop design."
version: 2
---
**What** — everything that breaks on a phone.
**When** — the user saw the site on a phone and something is wrong.
**Stop at** — the desktop layout; this skill must not change it.
**Hands to** — `psb-publish` after the fix, `psb-copy` for wording, `psb-audit` for a full acceptance pass.

# Fix Mobile View

## When to Use Me

- "It looks broken on my phone."
- "I can't tap this button on mobile."
- "The text is too big on mobile and overflows the screen."

## How I Work

1. Switch the product preview to phone width and inspect at least two common widths (such as `375` and `390`) screen by screen.
2. Record four issue classes: horizontal overflow, untappable buttons, obscured elements, oversized text, plus unclosable overlays.
3. For v2, use only the block's declared responsive variants and parameters and inspect in real preview first; if a capability is not declared, report it honestly without modifying bundled originals or injecting global override CSS. Treat v1 as read-only compatible.
4. Re-check at mobile widths after editing; at most 3 fix iterations on the same issue.
5. Hand back control.

## What I Do Not Do

- Do not alter desktop design (→ `psb-home` / `psb-compose`), copy (→ `psb-copy`), or publish (→ `psb-publish`).
- Stop here; hand release to `psb-publish`.

## Before Wrapping Up

- Re-inspect both the homepage and one work detail page at mobile width.
- Close with one plain-language line: "Mobile buttons are now tappable and images no longer overflow the screen."
