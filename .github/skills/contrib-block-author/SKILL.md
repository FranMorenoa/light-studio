---
name: contrib-block-author
description: Author or update official style-family blocks and variants under apps/site-runtime/style-families/ with 4-locale i18n, offline constraints, thumbnails, and digest verification.
---

# Authoring Official Blocks (`contrib-block-author`)

## 1. Scope & Isolation

- **In scope**: Creating or updating **official** blocks and variants under:
  `apps/site-runtime/style-families/<swiss-editorial|soft-minimal>/blocks/<blockId>/<version>/`
- **Out of scope**:
  - End-user project-local custom blocks under `blocks/<blockId>/<version>/` (governed by `.agents/skills/psb-custom-block`).
  - **NEVER** modify `.agents/skills/` when authoring official blocks.

## 2. Hard Constraints

1. **Zero External Network / CDN / Font URLs**:
   - Everything must work 100% offline. No `http://` or `https://` image, script, CSS `@import`, or remote `@font-face` / CDN URLs.
   - Keep `"fonts": []` in `block.json`; rely on system font stacks or style-family CSS tokens.
2. **Full 4-Locale i18n**:
   - Every user-facing string in `block.json` (`name`, `description`, `variants[].name`, `variants[].description`, and `paramsSchema.properties[]` `title` / `description`) must include complete translations for `zh-CN`, `zh-TW`, `en` (plus `en-US` matching `en`), and `ja`.
3. **Valid `block.json` Manifest**:
   - `manifestVersion`: `1`.
   - `renderContractVersion`: `3` or `4` (prefer `4` for new Render Contract v4 blocks per `docs/specs/template-contract.md`).
   - `id`, `version`, `styleFamilyId`, `familyVersion`, `category`, `provenance` (`status: "approved"`, `license`, `sourceSha256`), `pageKinds`, `inputs`, `fonts: []`, and `variants[]`.
   - `variants[]`: each variant defines `id`, `name`, optional `description`, optional `preview` (`thumbnail`, `thumbnailDark`, `thumbnailLight`, `sourceViewport`), `files` (`html`, `css`, optional `script` with `path`, `sha256`, `bytes`), `paramsSchema`, `contentRequirements`, `capabilities`, `header`, and `defaultClickAction`.
   - Optional `runtimeAssets: ["three"]` on a variant (per `docs/adr/0099-official-block-scripts-and-workbench-preview.md`) when Three.js is required; never bundle a duplicate copy of `three.min.js` inside the block directory (`apps/site-runtime/runtime-vendors/three/` provides it offline on demand).
   - All `preview` paths (`manifest.preview` and `variants[].preview`) must stay safely within the block directory with no case-insensitive filename collisions across files/variants (`docs/adr/0100-block-variant-metadata-and-preview.md`).
4. **Scoped CSS (`style.css`)**:
   - Scope selectors cleanly to the block container; never leak global `html`/`body` resets or `position: fixed` overlays that break Studio preview or adjacent blocks.
   - Support both dark and light tones (`data-psb-light="true"|"false"` / theme tokens), desktop and mobile widths, and `@media (prefers-reduced-motion: reduce)`.
5. **Progressive-Enhancement `script.mjs` (Optional)**:
   - Official block scripts run under `host-reviewed` admission (`docs/adr/0099-official-block-scripts-and-workbench-preview.md`) with strict CSP (`script-src 'self'`, zero `'unsafe-inline'`).
   - Export `init({ root, inputs, params, signal, reducedMotion })` (optionally returning a cleanup function). Pass `{ signal }` to event listeners, respect `reducedMotion`, and update dynamic styles via CSSOM or `data-*` attributes (never `setAttribute('style', ...)` or inline `<style>`/`<script>`).
   - Ensure static SSR HTML renders cleanly without JS and falls back gracefully if `init` throws.

## 3. Verification & Digest Refresh Workflow

After creating or editing a block (and registering any new block/variant in the style-family catalog/presets if applicable), run these exact commands from the repository root:

1. **Capture dark/light 480px WebP thumbnails and refresh digests** (required when adding a block/variant or changing visual layout/styles):
   ```bash
   node scripts/capture-block-thumbs.mjs --family <swiss-editorial|soft-minimal> --blocks <blockId>
   ```
   (Add `--variants <variantId1,variantId2>` when targeting specific variants.)
2. **Refresh digests without re-capturing thumbnails** (when only metadata, non-visual HTML/script, or assets changed):
   ```bash
   node scripts/refresh-block-digests.mjs --family all
   ```
3. **Verify all official block manifests, `sourceSha256`, and 3-tier digests**:
   ```bash
   node scripts/refresh-block-digests.mjs --family all --check
   ```
4. **Run the full repository gate**:
   ```bash
   pnpm check
   ```
