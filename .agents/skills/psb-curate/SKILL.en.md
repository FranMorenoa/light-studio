---
name: psb-curate
description: "Pick, group, order, name and select cover photos with the user: outputs a curation plan in chat only without creating entities."
version: 1
---
**What** — turn a pile of photos into a selection plan.
**When** — too many photos; needs grouping, order, names or covers.
**Stop at** — creating works or collections; that is `psb-new`.
**Hands to** — `psb-new` (build), `psb-copy` (text), `psb-compose` (layout).

# Curate & Sequence Photos

## When to Use Me

- "Pick 30 out of 200 travel photos and group them into a series."
- "How should I divide these groups and which photo should be the cover?"
- "How should I order this series?"

## How I Work

1. Inspect `psb content list` or the user's file list to confirm photo counts and existing notes.
2. Curate in three passes: keep one of exact duplicates, pick the strongest of similar shots, keep standalone singles separate.
3. Group by theme, shoot, or location; recommend 12–20 photos per series depending on subject, and follow the user if they prefer otherwise.
4. Order with rhythm: first ask which image the visitor should see first, then sequence around it.
5. Keep names short and recognizable (recommend ≤ 8 characters/words; follow the user if longer); choose the cover that best represents the group.
6. Present the curation plan: filename / group / order / cover.

## What I Do Not Do

- Do not create series or collections (→ `psb-new`), write body copy (→ `psb-copy`), or compose pages (→ `psb-compose`).
- Never touch or retouch original photo files.
- Stop here; hand creation down to `psb-new`.

## Before Wrapping Up

- Deliver the curation plan in chat only—do not write files.
- Close with one plain-language line: "Picked 32 photos across 3 groups with covers marked."
