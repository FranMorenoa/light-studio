---
name: psb-protect
description: "Explain current authorship protection options honestly without inventing watermark commands or modifying original photo files."
version: 2
---
**What** — honest guidance on protecting photos and proving authorship.
**When** — photos were copied, or the user asks about watermarks or proving authorship.
**Stop at** — inventing non-existent watermark commands or editing original files.
**Hands to** — `psb-copy` for copyright notices, `psb-publish` after updates.

# Photo Protection & Authorship

## When to Use Me

- "Someone stole my photos."
- "Add a watermark to my images."
- "How do I prove I took these photos?"

## How I Work

1. **State capability boundaries honestly**: The current version has no built-in visible or invisible watermarking and no watermark/forensics CLI command—never invent non-existent commands or flags.
2. Provide practical alternatives available right away:
   - For visible watermarks: export signed images with a local photo editor/batch tool before importing into the site (original files in `assets/originals/` never enter published `dist/` output, which serves derived WebP files only);
   - Add a copyright and licensing notice in the site's contact or about section (hand copy edits to `psb-copy` / `psb-frame`);
   - Keep local camera negatives, RAW originals, and the site's Git commit history as timestamped authorship evidence.
3. If the user only wants to add a copyright statement to page text, hand off to `psb-copy` and verify.

## What I Do Not Do

- Never invent "auto batch watermark" or "invisible forensic watermark" commands; never overwrite or alter original photo files.
- Do not configure hotlink blocking or server headers (the tool exports pure static sites with no managed hosting server).
- Work copy belongs to `psb-copy`; page layout belongs to `psb-compose`.

## Before Wrapping Up

- If site files changed, run `psb check --level save` and verify display in preview.
- Close honestly: note that built-in auto-watermarking is not supported in this version and summarize the practical alternatives provided (or confirm copyright copy updates if applied).
