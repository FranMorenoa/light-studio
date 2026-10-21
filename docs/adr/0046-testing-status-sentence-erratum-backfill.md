# ADR-0046：补授 testing.md 的状态句勘误

- 状态：已接受（2026-10-21 站长拍板「授权链彻底闭环」，补录 ADR 形式）
- 日期：2026-10-21
- 决策者：站长（产品负责人）——勘误要求来自站长施工令批次 1，补授决定来自站长 2026-10-21 拍板，本文补录 ADR 形式
- 关联：ADR-0042 / ADR-0045（同型先例；本文承接 ADR-0045 §4 的未决登记）、ADR-0037 §3 / §4（`skill-commands.md` 正文修订的授权载体）、`docs/dev/testing.md` §12 引导句（:320；frontmatter :4 `status: frozen`）、`docs/records/2026-10-21-skill-cli-夜间工作手记.md` 批次 1（勘误三处的原始记录，:23）、`docs/ARCHITECTURE.md` §13 Round 39 偏差⑤ 与 Round 43（含本批补遗小节）、提交 `d0cefec`

## 1. 背景

夜间施工批次 1（提交 `d0cefec`）勘误了三处「自称草案」的状态句——`docs/specs/skill-commands.md:22`、`docs/specs/checks.md:17`、`docs/dev/testing.md:320`——后两处统一换成「本文结论已冻结；文中『草案』字样为历史遗留，以 frontmatter status 为准」式表述（原始记录：`docs/records/2026-10-21-skill-cli-夜间工作手记.md:23`；`docs/ARCHITECTURE.md` §13 Round 39 偏差⑤ 亦有记载）。三份文件 frontmatter 均为 `status: frozen`，按红线「冻结文件不得就地改，要改必须开 ADR」，勘误属冻结文档改动：`skill-commands.md` 的正文修订整体在 ADR-0037 授权范围内、`checks.md:17` 已由 ADR-0045（D-184）补授，唯独 `docs/dev/testing.md` 的勘误落盘时施工方误认该文件为活文档、未开 ADR。2026-10-21 ADR-0045 补授 `checks.md` 时经核对确认 `testing.md` 并非活文档（frontmatter 第 4 行 `status: frozen`；`docs/ARCHITECTURE.md` §14.1 亦列 G-09 测试策略为 11 份 frozen 契约之一），该勘误是同一提交 `d0cefec` 里与 `checks.md:17` 同型的冻结文档改动、同样无专属 ADR——ADR-0045 §2.1 对照 3 与 §4 如实登记为未决，待站长拍板。

站长 2026-10-21 拍板「授权链彻底闭环」：开本文补授 `docs/dev/testing.md` §12 引导句（:320）的勘误，ADR-0045 §4 的未决登记就此关闭。本文与 ADR-0042 / ADR-0045 完全同型。

## 2. 决定（D-185）

### 2.1 补授 testing.md 的状态句勘误（D-185）

**原结论**：红线要求冻结文档改动须开 ADR。`docs/dev/testing.md` 为冻结文档（frontmatter 第 4 行 `status: frozen`），其 §12 引导句（:320）「自称草案」状态句勘误由站长施工令批次 1 明文列出并已随提交 `d0cefec` 落盘（git diff 实录：原句「本文从 `draft` 转 `frozen` 需同时满足：」换为「本文结论已冻结；文中『草案』字样为历史遗留，以 frontmatter status 为准。下列转冻结条件保留为达成记录：」），但无专属 ADR——因当时误认该文件为活文档而未开；ADR-0045 §2.1 对照 3 与 §4 已如实登记为未决。

**新结论**：站长 2026-10-21 拍板「授权链彻底闭环」，本文补授该勘误，`docs/dev/testing.md:320` 的状态句自此有 ADR 背书；`testing.md` 以含此状态句的版本为准，无需进一步修订、正文一字不动（本批不改任何冻结文档）。本文承接 ADR-0045 §4 登记的未决项，该项就此关闭。

**为什么变**：同 ADR-0042 / ADR-0045 先例——授权在站长层一直存在（施工令批次 1 逐一列名三处勘误，即站长指令），缺的只是 ADR 形式这一环（当时误认 `testing.md` 为活文档而未开）；冻结契约「改动必过 ADR」的规矩补上这一环即闭环，不必也不应回滚已验收的勘误。勘误只换状态句、不动任何测试分层与结论（§12 的转冻结条件作为达成记录原样保留），无产品判断成分。

**影响下游**：无代码影响（`d0cefec` 的勘误已合入本分支并经多轮全量验收）；`testing.md` 无需进一步修订。至此，本轮施工涉及的冻结文档改动逐文件有 ADR 背书：`skill-commands.md` ← ADR-0037、`data-model.md` 与 `build-output.md` ← ADR-0041、`project-layout.md` ← ADR-0042、`checks.md` ← ADR-0045、`testing.md` ← 本 ADR。复核口径：日后凡改冻结文档，先开 ADR 再动笔。

## 3. 验收

1. `docs/dev/testing.md` §12 引导句（:320）状态句在场，内容与 `d0cefec` 落盘版本一致；frontmatter `status: frozen` 未动——本批对 `testing.md` 零改动。
2. `pnpm docs:check` 全绿（ADR 编号连续 0001～0046，索引已收编）。

## 4. 未决

无。
