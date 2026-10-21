# ADR-0042：补授 project-layout.md 的 .trash/ 目录定义

- 状态：已接受（2026-10-21 站长授权，修复收口轮补录）
- 日期：2026-10-21
- 决策者：站长（产品负责人）——授权载体为站长施工令 §3 批次 3 的明文要求，本文补录 ADR 形式
- 关联：ADR-0038 §2.1 / §2.2（回收区位置与形状、manifest）/ §3-1（「后续授权点」原句）、ADR-0041 §2.1（同一授权点的 `build-output.md` §9 半边，D-178）、`docs/specs/project-layout.md` §2、`docs/records/2026-10-21-skill-cli-夜间工作手记.md`（批次 3 卡点）、提交 `d71a725`

## 1. 背景

夜间施工把「删除可恢复」落到写路径层（提交 `d71a725`，`project-io` 回收区写路径与测试），随代码一并给冻结契约 `docs/specs/project-layout.md` 加了两行 `.trash/` 目录定义（第 52 行目录树行、第 70 行职责表行）。但 ADR-0038 §3-1 原文明言：「`docs/specs/project-layout.md` 的项目树需要收编 `.trash/` 目录契约；`docs/specs/build-output.md` §9 需要收编「旧地址去向说明页」。两份均为冻结契约，本批未授权修订——已列为本 ADR 的后续授权点，未补之前以本文为准。」此后 `ADR-0041` 只补授了 `build-output.md` §9 半边（D-178），`project-layout.md` 的修订授权一直空缺——授权链上这是一处缺口：修订已落盘、施工有站长层面的明文依据，唯独缺 ADR 形式的补授。

站长施工令 §3 批次 3 明文要求「docs/specs/project-layout.md 补 .trash/ 目录定义」。本文把这一要求落成 ADR，补齐授权链。

## 2. 决定（D-181）

### 2.1 补授 `project-layout.md` 的 `.trash/` 目录定义（D-181）

**原结论**：ADR-0038 §3-1 言明夜间批次 3 未授权修订两份冻结契约，`project-layout.md` 的 `.trash/` 目录契约收编列为该 ADR 的「后续授权点」，未补之前以 ADR-0038 本文为准。

**新结论**：站长施工令 §3 批次 3 明文要求「docs/specs/project-layout.md 补 .trash/ 目录定义」，视为站长授权；本 ADR 正式补授昨夜提交 `d71a725` 已落盘的两行——第 52 行目录树行（`├─ .trash/                        ← 回收区：删除的内容按原相对路径移入（ADR-0038；见 §2.1）`）与第 70 行职责表行（`.trash/` 的职责、进 Git 与否、由谁写三格）。此后 `docs/specs/project-layout.md` 以含 `.trash/` 的版本为准，无需进一步修订；ADR-0038 §3-1 的「后续授权点」至此全部收口（`build-output.md` 半边已由 ADR-0041 §2.1 补授）。

**为什么变**：授权链自洽——夜间施工令即站长指令，批次 3 的修订在站长层面早有明文要求，缺的只是 ADR 形式这一环；冻结契约「改动必过 ADR」的规矩补上这一环即闭环，不必也不应回滚已验收的修订。

**影响下游**：无代码影响（`d71a725` 的实现与测试已合入本分支并验收）；`docs/specs/project-layout.md` 无需进一步修订；`checks.md` / `diagnostics.md` / `data-model.md` 等其余契约不涉。

## 3. 验收

1. `docs/specs/project-layout.md` 第 52 行目录树行与第 70 行职责表行在场，内容与 `d71a725` 落盘版本一致。
2. `pnpm docs:check` 全绿（ADR 编号连续 0001～0042，索引已收编）。

## 4. 未决

无。
