---
name: contrib-block-polish
description: Polish visual spacing, typography, dark/light tone balance, and responsive layout of existing official style-family blocks under apps/site-runtime/style-families/, then recapture thumbnails and refresh 3-tier digests.
---

# Polishing Official Style-Family Blocks (`contrib-block-polish`)

## 1. Scope & Hard Red Lines

- **In scope**: Refining existing official blocks under `apps/site-runtime/style-families/<swiss-editorial|soft-minimal>/blocks/<blockId>/<version>/` (`index.html`, `style.css`, optional `script.mjs`, and `block.json` preview metadata).
- **Out of scope**:
  - **NEVER** modify `.agents/skills/` or user project `blocks/`.
  - **NEVER** break existing required `inputs` / `slots` or `capabilities` contracts in `block.json` (existing compositions and site recipes must remain valid).
  - **NEVER** introduce remote fonts, CDN links, external `http(s)://` image/script URLs, or inline scripts/styles (`script-src 'self'`, zero `'unsafe-inline'`).
  - **Respect original photo proportions**: Do not force arbitrary aspect-ratio cropping unless the block's explicit framing design requires it; avoid distorting portrait/landscape originals.
  - **Preserve dark/light parity & reduced-motion**: Ensure clean contrast in both `data-psb-light="true"` and `data-psb-light="false"`, and honor `@media (prefers-reduced-motion: reduce)`.

## 2. Mandatory Three-Step Verification Workflow

Run every command from the repository root after editing a block:

1. **Re-capture dark & light `.webp` thumbnails** (pass `--variants` when polishing a non-default variant):
   ```bash
   node scripts/capture-block-thumbs.mjs --family <swiss-editorial|soft-minimal> --blocks <blockId>
   # Optional for specific variant(s):
   node scripts/capture-block-thumbs.mjs --family <swiss-editorial|soft-minimal> --blocks <blockId> --variants <variantId>
   ```
   Open and visually inspect both generated dark and light `.webp` thumbnails inside the block directory to confirm zero clipping, broken contrast, or awkward overlap.

2. **Cascade-refresh 3-tier SHA-256 digests (`block.json` -> `family.json` -> `compositions` & `site-templates.ts`)**:
   ```bash
   node scripts/refresh-block-digests.mjs --family all
   node scripts/refresh-block-digests.mjs --family all --check
   ```

3. **Verify style-family tests & dual-viewport zero horizontal overflow (`1440×900` and `390×844`)**:
   - Run `pnpm check` (all unit, contract, boundary, lint, type, and format gates must exit `0`).
   - Verify the block in Playwright or Studio live preview at both **`1440×900`** (desktop) and **`390×844`** (mobile) confirming `document.documentElement.scrollWidth <= window.innerWidth` (zero horizontal overflow) and attach before/after screenshots to your PR.
