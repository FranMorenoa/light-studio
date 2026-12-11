---
name: psb-publish
description: "Run publish-level verification, build and publish the static site, and verify key pages afterward without modifying content."
version: 1
---
**What** — take a passing site to the deployed folder and check it.
**When** — the user says publish, go live, or asks whether it broke.
**Stop at** — content changes; those come back to other skills first.
**Hands to** — `psb-fix` when the pre-publish check fails, `psb-audit` to inspect the exported site and spot-check after release.

# Build & Publish Site

## When to Use Me

- "Publish it."
- "Put it online / prepare the live build."
- "Check that nothing broke after publishing."

## How I Work

1. Pre-flight: ensure `psb verify` (publish-level check) passes; if not, hand off to `psb-fix` first.
2. Copy/image updates take the fast content path; newly added works require a full build.
3. Publish: run `psb build` followed by `psb publish`; run `psb --help` for flags.
4. Post-publish check: inspect the homepage, one work detail page, mobile width, and confirm images load properly.
5. Hand back control.

## What I Do Not Do

- Do not edit content (→ `psb-copy` / `psb-home`), fix errors (→ `psb-fix`), or manage domains/servers (outside product scope; state clearly).
- Stop here; hand follow-up copy edits to `psb-copy`.

## Before Wrapping Up

- Only say "published successfully" after the post-publish check passes.
- Close with one plain-language line: "Published—homepage and work detail pages both load cleanly."
