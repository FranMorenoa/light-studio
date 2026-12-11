---
name: psb-audit
description: "Three-phase site testing and acceptance: daily changes, exported-site check, and post-launch spot check. Outputs a prioritized checklist by default and edits only after explicit authorization."
version: 2
---
**What** — a three-phase acceptance workflow that ends in a prioritized, evidence-backed checklist.
**When** — after any change, before publishing, on the exported artefacts, and after the owner deploys.
**Stop at** — changes without explicit authorisation; the default output is a checklist, not edits.
**Hands to** — the owning card for each item; `psb-fix` for authorised error fixes; `psb-publish` for release.

# Site Audit & Acceptance

## When to Use Me

- "Check if there are any obvious issues on this site." / "Anything missing before I publish?"
- "I edited the homepage copy / images / navigation—please verify the changes."
- "Check the exported site, not just the preview." / "Spot-check the live site after launch."

## General Rules (Shared Across All Three Phases)

1. Read `psb-site` ground rules first; follow its session and lock discipline.
2. **Record what was tested**: Git commit SHA (if available), `psb --version` output, tested page URLs, locales, viewports, execution timestamp, and results. Report evidence with paths and screenshot locations in chat; never treat a conclusion as a version.
3. **Scope checks to the change**: Only run checks relevant to the impacted surfaces—do not expand scope casually; if the blast radius is unclear, escalate to Phase 2 full acceptance.
4. **Report skipped items honestly**: Whenever an environment, tool, permission, or network prerequisite is missing, state explicitly "not run + why". Skipped is never counted as passed.
5. Output a checklist only by default. Edit files only when the user explicitly authorizes a fix, hand off to `psb-fix`, re-test impacted paths, and record updated evidence.

## Phase 1 · Daily Changes (Right After Editing)

Select surfaces based on what changed:

- **Copy edited**: Run `psb check --level save`; inspect every changed page for missing or typoed titles, intros, captions, and `alt` text.
- **Images / assets edited**: Run `psb check --level relation`; verify references resolve, images load, and dimensions are reasonable.
- **Navigation / page links edited**: Run `psb check --level relation`; click through related nav entries and catalogs to confirm zero 404s.
- **Interactions edited**: Open the affected pages in a real browser, walk `Tab` / `Enter` / `Esc`, and click key buttons.
- **Layout / UI edited**: Check both desktop and mobile viewports; look for horizontal overflow, clipped text, obscured buttons, or unclosable overlays.
- **Blocks / layout structure edited**: Run `psb check --level source`; rely only on blocks and parameters declared by the active style family.

Wrap-up: Sort actionable items by severity with "page, issue, required vs. recommended, owner card"; put required fixes first (top 10 if many).

## Phase 2 · Export Acceptance (Before Publishing)

1. Run publish-level check `psb verify`; if it fails, hand off to `psb-fix` first.
2. Click "Check Exported Site" in the Publish panel: this inspects the formal artifacts that will enter the ZIP, not the preview. Review the output directory, build ID, page inventory, and per-page/per-target findings.
3. Open the **actual exported site** in a browser (serve `dist/<locale>/` locally as a static site) and spot-check the homepage, a work detail page, and modified pages—click links, inspect images, test buttons.
4. Test enabled site capabilities as present: per-locale entry URLs, maps, video/films, lazy loading, and first-screen behavior; for absent features, explicitly report "not present on this site, not tested" without fabricating results.
5. If formal artifacts are missing or reported stale, instruct the owner to rebuild formal artifacts first and re-run this phase—never pass off a preview as exported output.

## Phase 3 · Post-Launch Spot Check (Read-Only)

1. Run only after the owner provides the live URL; this phase is **strictly read-only**—never deploy or modify remote files.
2. Spot-check public pages, images, and critical interactions within the changed scope (homepage, one work detail page, and modified pages).
3. Test CDN, caching, `sitemap.xml`, and HTTP headers only according to the site's **actual configuration**; if unconfigured, record "not configured, not tested".
4. Deployment, rollback, and DNS/server switching are always the owner's responsibility; this skill reports observed facts and evidence only.

## What I Do Not Do

- Do not edit files by default; stop at the checklist unless authorized (→ owning task card).
- Do not guess fixes on behalf of `psb-fix`; when authorized, fix one issue at a time and re-test.
- Do not publish, deploy, or touch domains/servers (→ `psb-publish`; live ops belong to the owner).
- Never report skipped, missing-tool, or unprivileged checks as passing.

## Before Wrapping Up

- Every phase summary must include: version, pages, viewports, results, evidence paths, and unexecuted items.
- Close with one plain-language line: "N required issues found—which should we fix first? / Exported site checked; homepage and work detail pages look healthy."
