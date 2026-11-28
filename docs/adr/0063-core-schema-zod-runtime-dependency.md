---
title: ADR-0063 core-schema 运行时依赖治理：zod 例外登记与后续消除切片立项
summary: 登记 core-schema 允许且仅允许 zod 一个第三方运行时依赖；AGENTS.md 红线口径对齐；「彻底移除 zod」立项为后续独立切片
status: accepted
date: 2026-11-03
deciders: 站长（P6 治理路线与切片立项裁决）
sources:
  - AGENTS.md
  - docs/architecture/packages.md
  - docs/ARCHITECTURE.md
  - docs/adr/0061-block-page-style-architecture.md
  - tests/contracts/boundaries.test.ts
---

# ADR-0063 core-schema 运行时依赖治理：zod 例外登记与后续消除切片立项

## 0. 状态与编号

本 ADR 是 W16 S2 验收意见批的 P6 最小修复，2026-11-03 由站长裁决（治理对齐 + 立项后续切片）。
主干本地 ADR 末号 0062、D 末号 D-208；本 ADR 取 0063，ARCHITECTURE §2 登记 D-209。

## 1. 问题与证据

- `packages/core-schema/package.json` 的 `dependencies` 携带 `zod 4.6.7`；10 个源文件在运行时
  使用（全部实体 schema 的定义与解析，错误结构被 `toSchemaDiagnostics` 与 `validation` 层消费）。
- 权威口径分裂：AGENTS.md §3 红线写严格的「`core-schema` 零运行时依赖」；而 packages.md 分层
  表（已提交内容）写「core-schema 只许 zod」、ARCHITECTURE §7.1 写「零运行时依赖（除 zod）」、
  契约测试 `boundaries.test.ts` F4 早已按「只允许 zod」把关。ADR-0061 §6 承认该事实差异并把
  修复范围决定推迟，S0 未落地。

## 2. 已接受决策

| D 号  | 新结论                                                                                                                                     | 影响                                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| D-209 | `core-schema` 允许且**仅允许** `zod` 一个第三方运行时依赖（版本锁定 `4.6.7`，与 templates 同一精确版本，D-065）；AGENTS.md §3 红线口径对齐为「除 zod（D-209）外零运行时依赖」；既有 F4 守卫测试继续把关「dependencies 除 zod 外不得新增」；「彻底移除 zod」**立项为后续独立切片**（回答设计 J3 P6 遗留的「是否专片消除 zod 先定」），排期归主对话，本轮不实施。 | AGENTS.md 一行措辞、boundaries.test.ts F4 的过时注释订正；schema API、S1 迁移、全部消费者零改动。 |

## 3. 取舍

- **本轮不移除 zod**：其已用 API 面（严格对象、递归形状、可辨识联合、记录、正则与错误 issue
  结构）需自建校验器复刻并全消费方回归，动 S1 解析与诊断语义风险高，超出 P6「最小修复」授权。
- **治理对齐优于保留矛盾**：三处权威两处已记例外，只有 AGENTS.md 是严格口径孤例；不改措辞会
  让后续排查持续误判。
- **守卫不加码**：F4 已锁定「dependencies 除 zod 外不得新增」；本 ADR 不新增更严断言，避免
  夹带（版本锁定由 D-065 的既有「同精确版本」约束承载）。

## 4. 影响与边界

- 改动文件：AGENTS.md §3 红线一行措辞、`tests/contracts/boundaries.test.ts` F4 标题注释订正、
  ARCHITECTURE §2 D-209 行与 §13 Round 59。**core-schema 源码与 package.json 零改动**。
- 后续切片（已立项，不在本轮）：自建校验器替换 zod、语义对齐矩阵（strict/递归/联合/错误
  issue）、全消费方回归；由主对话排期，完成前红线按「除 zod 外零运行时依赖」执行。
