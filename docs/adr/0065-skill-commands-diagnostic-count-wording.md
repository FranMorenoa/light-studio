---
title: ADR-0065 skill-commands.md 诊断计数表述随 ADR-0062 改为不硬编码总数
summary: 冻结文档 §8 反例 3 与 §9 断言 6 的「46 个/46 条」现行引用改为不易漂移的表述；历史记述（S-Q07 等）原样保留
status: accepted
date: 2026-11-03
deciders: 站长（最后一轮验收修复指认）
sources:
  - AGENTS.md
  - docs/specs/skill-commands.md
  - docs/specs/diagnostics.md
  - docs/adr/0062-w16-s2-resource-contract-registration.md
---

# ADR-0065 skill-commands.md 诊断计数表述随 ADR-0062 改为不硬编码总数

## 1. 原结论

`docs/specs/skill-commands.md`（frozen 2026-10-18）两处以当时的 46 条总数为现行事实表述：

- §8 反例 3：退出码不能表达具体 code 的论证写「**46 个** code 撑爆 0–255 且与 `severity` 双写」。
- §9 断言 6：对拍诊断表写「`diagnostics[].code` 全部 ∈ `diagnostics.md` §6 的 **46 条**」。

冻结时点（2026-10-18，表恰 46 条）两处均准确。

## 2. 新结论与修改原因

ADR-0062 / D-207 登记三条 `block.*` code 后现行表为 53 条，上述两处成为指向当前表的陈旧
引用（主对话独立复核指认）。按本 ADR 将两处改为**不硬编码总数**的表述：

- §8 反例 3：论证改为「诊断 code 数量随登记演进增长，撒分 0–255 且与 `severity` 双写不可
  维护；新增 code 就要改退出码表」——论证力不变，不再随表增长而漂移。
- §9 断言 6：改为「`diagnostics[].code` 全部 ∈ `diagnostics.md` §6 现行全表」——断言语义
  不变（成员判定按解析出的现行表），不再硬编码条数。

## 3. 下游影响

- `scripts/check-skill-commands.mjs` 不解析这两处数字（已核验脚本无「46」硬编码），断言行为
  零变化；§9 七组断言继续按解析出的现行表执行。
- §10 S-Q07 等历史记述（含「46 条总数不变」）为冻结时点决策记录，**原样保留**，不在本 ADR
  范围内。

## 4. 登记

ARCHITECTURE §2 登记 D-211；本轮验收修复批（ARCHITECTURE §13 Round 59 附记）。
