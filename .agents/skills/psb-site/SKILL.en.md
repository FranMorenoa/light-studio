---
name: psb-site
description: "Ground rules for every PSB site task: read first on entry for red lines, session begin/end, locking, handoff, and the skill routing table."
version: 3
---
**What** — the one page every task reads first.
**When** — before any change to this site project.
**Stop at** — anything this page does not authorize.
**Hands to** — the skill named by the routing table (§4).

# Site Ground Rules

## 1. Three Things on Entry

1. Read this page first, then read one task card; do not touch any file until both are read.
2. Until the user says "start editing", only discuss and propose options—change zero files; the user decides how long to discuss.
3. Run `psb session begin` before editing; hand back control by default so the user clicks "End & Save" in Studio. Only run `session end` once on the user's behalf when they explicitly say "end / wrap up".

## 2. Red Lines (Non-Negotiable)

- Never call `session end` on your own initiative (only once after the user explicitly says "end / wrap up"); never run `force-unlock` without explicit user instruction.
- Check lock status before any write operation; if locked, stop immediately—do not retry or wait.
- Never fabricate facts: keep photographer, location, camera settings, and dates strictly factual; ask if unknown.
- Never memorize or duplicate parameter tables, schema tables, diagnostic codes, or exit codes; run `psb --help` when needed.
- For v2 official content, prefer official bundled blocks from the current approved style family; if custom styling or lightweight interaction is needed, follow `psb-custom-block` and place it under `blocks/<block-id>/<version>/`. Never collide with official block names, never alter official bundled originals, never build global skin overrides, and never invent undeclared capabilities. Treat v1 projects as read-only compatible; never silently upgrade them.
- Always confirm before deleting, and check whether any page references the target first.
- One invocation = one intent = one commit; do not bundle unrelated small edits.
- Never edit frozen spec files in place; rules emit `{ code, severity, params, target }` only.

## 3. Outside the Red Lines, Everything Is Advice

- Beyond the 8 rules above, everything in a task card means "default approach"; a single sentence from the user overrides it.
- Each task card defines at most 2 hard rules, and every hard rule must explain what breaks if ignored.

## 4. Routing Table

- Don't know where to start / target audience / section structure → `psb-plan`
- Too many photos / selecting / grouping / ordering / naming → `psb-curate`
- Initialize site / create work or series / create collection → `psb-new`
- Move position / reorder / reparent / mount in nav / delete → `psb-organize`
- Which blocks go on a normal page / install or save compositions / page looks cluttered → `psb-compose`
- Edit titles / body copy / intros / alt text / collection names / nav labels → `psb-copy`
- Homepage opener / featured works on homepage / homepage block order → `psb-home`
- Opening a photo / lightbox / prev-next navigation / camera parameters → `psb-detail`
- Looks broken on mobile / text too large / buttons untappable → `psb-mobile`
- Blocks & styles / inspect active style family / font requirements → `psb-skin`
- Author or customize site-private blocks and lightweight interactions (e.g. FAQ accordion, local toggle) → `psb-custom-block`
- Watermarks / theft protection / authorship proof → `psb-protect`
- Nav placement / footer / about page / credits page → `psb-frame`
- Audit my site / verify edits / exported-site acceptance / post-launch spot check → `psb-audit`
- Check reported errors / publishing blocked → `psb-fix`
- Publish / go live / post-publish check → `psb-publish`

## 5. Four Cross-Cutting Rules

- **Start**: Run `psb session begin`, record the `sessionId`; do not run concurrent edit sessions.
- **Wrap up**: Run `psb check --level save` (warnings allowed) before handing back control, including before running `session end` on request.
- **Check**: Save-level checks are read-only, acquire no lock, and write zero bytes; if checks fail, hand off to `psb-fix`.
- **Commit**: Write commands commit automatically; file edits are committed by Studio save or by `session end` as fallback.

## 6. Block Projects

- Inspect the real schema version first; v2 pages persist `layout` only and never mix back legacy `modules`. Parameters and inputs belong to each block's manifest—do not invent separate parameter tables.
- Official bundled personal-site blocks (openers, topic portals, work grids, work detail, artist statement, pricing & services, contact) are ready to use; site-private custom blocks live under `blocks/<block-id>/<version>/` with statically checked and runtime-isolated lightweight `script.mjs`.
- Installed compositions become independent block instances; duplicating a page regenerates instance IDs and remaps same-page anchors only. External links allow safe protocols only; cross-page references keep their original targets.
- Studio and CLI `check`/`build` share the exact same validation pipeline; never invent unimplemented install or skin-switching commands. Keep unapproved review assets quarantined and out of production sites.

## 7. Reading Output

- `stdout` emits exactly one JSON object: inspect `value` on success, `errorKind` on failure, and run `--help` for exit codes; keep human-readable explanations in chat, never mixed into `stdout`.

## 8. Fallback

- Ambiguous between two cards: follow "Plan → Skeleton → Pages → Appearance → Wrap-up" and pick the earliest stage.
- Ambiguous across everything: run read-only `list`/`show` and ask the user to choose between two options; if the user names a card, follow the user.
