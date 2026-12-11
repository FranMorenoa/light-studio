---
name: psb-detail
description: "Configure how a single work looks when opened and honestly note EXIF boundaries without fabricating automatic EXIF extraction."
version: 3
---
**What** — the page you get after clicking one work.
**When** — the opened photo is too small, cannot be flipped, or shows the wrong fields.
**Stop at** — list pages, normal pages, watermarking, or claiming automatic EXIF extraction.
**Hands to** — `psb-copy` for text, `psb-custom-block` for custom detail layouts, `psb-protect` for protection advice.

# Work Detail Page

## When to Use Me

- "The photo opens too small."
- "There's no next/previous when I open a photo."
- "Show camera settings (camera / lens / shutter / aperture)."

## How I Work

1. Read a sample first with `psb content show` to see which fields the detail preset and work currently fill.
2. Separate two concerns: what is shown (work title, text, custom camera-parameter fields) vs. how it is viewed/navigated (blocks and parameters on the `detail-preset` page).
3. **State EXIF limits honestly**: This version does not automatically read camera EXIF settings from photo files into detail views. If the user wants focal length, aperture, shutter speed, or film stock shown on the detail page, guide them to fill the "Custom Fields" in Studio's work editor and enable parameter display in the detail preset—never claim EXIF was auto-extracted.
4. For v2, only adjust official block parameters and input bindings on the `detail-preset` page (or use `psb-custom-block` for a custom detail block with detail context binding); preserve context resolution and never modify official bundled blocks. Treat v1 as read-only compatible; inspect the explicit upgrade plan in Studio.
5. Run `psb check --level save`, then open both a single-photo work and a series work in preview to verify.

## What I Do Not Do

- Never fabricate automatic EXIF extraction or guess unrecorded camera settings.
- Do not handle list/regular pages (→ `psb-compose`), writing work copy (→ `psb-copy`), or watermark/protection advice (→ `psb-protect`).

## Before Wrapping Up

- Open both a single work and a series work in preview to confirm crisp image rendering and accurate custom fields (if enabled).
- Report the exact outcome honestly (including manual entry notes if camera settings are involved).
