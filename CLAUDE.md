The sole authoritative coding-agent entry point for this repository is `AGENTS.md` at the repository root.

- Reading order, engineering red lines, command references, and task routing all live in `AGENTS.md`.
- Do not duplicate or override repository rules here (duplication causes drift).
- If `AGENTS.md` is missing or appears inconsistent with the repository, stop and report the discrepancy instead of inventing replacement rules.
- Contributor workflows for working inside this repository live under `.github/skills/` (`contrib-create-pr`, `contrib-block-author`, `contrib-block-polish`, `contrib-draft-adr`, `contrib-deploy-guide`, `contrib-showcase-site`). `.agents/skills/` is product output bundled into end-user photography sites by `psb init` — do not treat it as repository development instructions.
