# ADR-0045：补授 checks.md 的状态句勘误

- 状态：已接受（2026-10-21 站长第四批拍板，补录 ADR 形式）
- 日期：2026-10-21
- 决策者：站长（产品负责人）——勘误要求来自站长施工令批次 1，补授决定来自站长 2026-10-21 第四批拍板，本文补录 ADR 形式
- 关联：ADR-0042（同型先例：补授 project-layout.md 的 .trash/ 目录定义，D-181）、ADR-0037 §3 / §4（`skill-commands.md` 正文修订的授权载体）、`docs/specs/checks.md` 状态行（:17）、`docs/dev/testing.md` §12 引导句（:320，同型缺口，见 §4）、`docs/records/2026-10-21-skill-cli-夜间工作手记.md` 批次 1（勘误三处的原始记录，:23）、`docs/ARCHITECTURE.md` §13 Round 39 偏差⑤、提交 `d0cefec`

## 1. 背景

夜间施工批次 1（提交 `d0cefec`）勘误了三处「自称草案」的状态句——`docs/specs/skill-commands.md:22`、`docs/specs/checks.md:17`、`docs/dev/testing.md:320`——统一换成「本文结论已冻结；文中『草案』字样为历史遗留，以 frontmatter status 为准」（原始记录：`docs/records/2026-10-21-skill-cli-夜间工作手记.md:23`；`docs/ARCHITECTURE.md` §13 Round 39 偏差⑤ 亦有记载）。三份文件 frontmatter 均为 `status: frozen`，按红线「冻结文件不得就地改，要改必须开 ADR」，勘误属冻结文档改动：`skill-commands.md` 的正文修订整体在 ADR-0037 授权范围内（该 ADR 头部状态行明言 `docs/specs/skill-commands.md` 正文的修订列为落地项，§3 冲突表与 §4 落地清单列明修订点），勘误随之有 ADR 背书；而 `checks.md` 不在 ADR-0037 或任何 ADR 的授权范围内——修订已落盘、施工有站长层面的明文依据，唯独缺 ADR 形式的补授。2026-10-21 红线复核把此处记为可疑。

站长 2026-10-21 第四批拍板：开本文补授 `checks.md` 第 17 行的勘误。本文与 ADR-0042（补授 project-layout.md 的 .trash/ 目录定义）完全同型。

## 2. 决定（D-184）

### 2.1 补授 checks.md 的状态句勘误（D-184）

**原结论**：红线要求冻结文档改动须开 ADR。`docs/specs/checks.md` 第 17 行「自称草案」状态句勘误由站长施工令批次 1 明文要求并已随提交 `d0cefec` 落盘（git diff 实录：原句「状态：草案 2026-10-18，未冻结。冻结前 §9 的 5 条待确认需要有结论。」换为「状态：本文结论已冻结；文中『草案』字样为历史遗留，以 frontmatter status 为准。」），但无专属 ADR，仅夜间手记与 Round 39 记录背书——红线复核记可疑。

**新结论**：站长 2026-10-21 第四批拍板开本 ADR 补授，该勘误自此有 ADR 背书；`docs/specs/checks.md` 以含此状态句的版本为准，无需进一步修订，正文其余部分（含 :15 标题的历史叙述「草案 v0.1」字样，批次 1 判断为历史叙述、按「结论不动」保留）一字不动。

**为什么变**：同 ADR-0042 先例——授权在站长层存在（施工令批次 1 的明文勘误要求即站长指令），缺的只是 ADR 形式这一环；冻结契约「改动必过 ADR」的规矩补上这一环即闭环，不必也不应回滚已验收的勘误。勘误只换状态句、不动任何规则结论（`checks.md` §9 的 5 条待确认已于 2026-10-18 全部关闭，状态句与这一达成事实一致），无产品判断成分。

**对照（避免后续复核重复报）**：三处同句勘误的授权状态以此为准——

1. `skill-commands.md:22`：已由 ADR-0037 背书（该文件正文修订整体列为 ADR-0037 落地项，勘误随同一提交 `d0cefec` 落盘），无需另开。
2. `checks.md:17`：本文补授（D-184），就此闭环。
3. `docs/dev/testing.md:320`：经本批核对，该文件 frontmatter 为 `status: frozen`（`docs/dev/testing.md:4`；`docs/ARCHITECTURE.md` §14.1 亦列 G-09 测试策略为 11 份 frozen 契约之一），**并非活文档**——该勘误是同一提交 `d0cefec` 里与本条同型的冻结文档改动，同样无专属 ADR；它不在站长本条拍板的点名范围，本文不扩范围补授，登记于 §4 未决。

**影响下游**：无代码影响（`d0cefec` 的勘误已合入本分支并经多轮全量验收）；`checks.md` 无需进一步修订；`skill-commands.md` / `testing.md` 不涉。此后冻结文档改动一律先 ADR 后改——状态句勘误这类「纯文书」改动同此规矩，本条即为先例。

## 3. 验收

1. `docs/specs/checks.md` 第 17 行状态句在场，内容与 `d0cefec` 落盘版本一致；frontmatter `status: frozen` 未动。
2. `pnpm docs:check` 全绿（ADR 编号连续 0001～0045，索引已收编）。

## 4. 未决

1. **`testing.md:320` 同句勘误的同型补授（或站长明示豁免）**：站长拍板的「本轮补授后冻结文档授权链彻底闭环」以「testing.md 属活文档」为前提，与仓库事实不符（见 §2.1 对照 3）。在该勘误获得同型 ADR 补授或站长明示豁免之前，「授权链闭环」仅对 `checks.md:17` 与 `skill-commands.md:22` 两处成立。待站长拍板。
