---
name: psb-skin
description: "Inspect available official style families and guide custom block creation via psb-custom-block when bespoke styling or interactions are needed."
version: 3
---
**What** — available official style families, personal-site blocks, and custom block handoff.
**When** — the user wants a different look, a seasonal switch, or a custom section style.
**Stop at** — writing custom block HTML/CSS/JS directly (hand to `psb-custom-block`) and page words.
**Hands to** — `psb-custom-block` for custom site blocks, `psb-home` for per-page looks, `psb-copy` for words.

# Style Family & Visual Look

## When to Use Me

- "Give the whole site a different look—it's too bright/white right now."
- "Make it warmer for autumn."
- "Can we change the font or add a special showcase section?"

## How I Work

1. Inspect the active style family in Studio under "Blocks & Style"; keep v1 projects read-only compatible—if upgrading, review the plan first and wait for explicit confirmation.
2. Official bundled style families (`swiss-editorial` and `soft-minimal`) provide approved personal-site blocks (galleries, work showcases, artist statement, pricing & services, contact) using system fonts/bundled assets, local photos, and safe external links. Never invent unimplemented global skin toggles or draw from quarantined review assets.
3. Adjust official visual appearance by selecting block variants and declared instance parameters (plus site-level 5-field `theme` in Studio); if the user needs bespoke layout or lightweight interaction beyond official blocks, hand off to `psb-custom-block` to author a "Site Custom" block under `blocks/<block-id>/<version>/`.
4. Never fetch remote fonts over the network, never modify official bundled assets, and never write global CSS that leaks into other blocks.
5. Save valid changes, wait for a real build, and preview homepage, work detail, and mobile widths.

## What I Do Not Do

- Do not author site-private custom block code directly (→ `psb-custom-block`).
- Do not change page structure (→ `psb-compose`), copy (→ `psb-copy`), or single-page content curation (→ `psb-home` / `psb-detail`).
- Stop here; hand custom blocks to `psb-custom-block` or homepage layout to `psb-home`.

## Before Wrapping Up

- Run `psb check --level save`.
- Report honestly which official blocks or themes are in use, or what was handed off to `psb-custom-block`.
