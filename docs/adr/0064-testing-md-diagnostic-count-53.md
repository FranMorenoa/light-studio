---
title: ADR-0064 testing.md 诊断 code 计数随 ADR-0062 对齐为 53
summary: 冻结文档 docs/dev/testing.md §3.1 的「50 条 code」引用更正为 53 条；纯计数引用，无断言结构变化
status: accepted
date: 2026-11-03
deciders: 站长（最后一轮验收修复指认）
sources:
  - AGENTS.md
  - docs/dev/testing.md
  - docs/specs/diagnostics.md
  - docs/adr/0062-w16-s2-resource-contract-registration.md
---

# ADR-0064 testing.md 诊断 code 计数随 ADR-0062 对齐为 53

## 1. 原结论

`docs/dev/testing.md`（frozen 2026-10-18）§3.1 契约 `K-` 行写：`diagnostics.md` §8.1 的四组
断言覆盖「**50 条** code 的 severity / `params` / `target` / 时机」。该数字在其冻结时点准确
（ADR-0017 后恰为 50 条）。

## 2. 新结论与修改原因

ADR-0062 / D-207（2026-11-03）登记三条 source 级 `block.*` code（`block.invalid_manifest` /
`block.resource_invalid` / `block.version_unsupported`），冻结诊断表总数变为 **53**，其余镜像
（core-schema、validation、checks 参数映射、i18n 双语文案、计数测试）与活文档索引已同步，但
`testing.md` 这一处冻结引用在登记级联清单中被遗漏，主对话验收指认后按本 ADR 补改：该行计数
更正为「**53 条**」。仅改一个数字，§3.1 行的断言结构、覆盖范围与措辞不变。

## 3. 下游影响

- 断言实现（`tests/unit/validation/codes.test.ts`、`tests/unit/checks/codes.test.ts`、
  `tests/unit/i18n/`）均按 `DIAGNOSTIC_CODES` 动态长度对账，已为 53，无测试改动。
- 冻结条件语义不变：四组断言继续要求「文档表 ↔ 实现镜像 ↔ 文案目录」三方相等，条数随之
  为 53。
- 本 ADR 只授权这一处计数更正；testing.md 其它小节不动。

## 4. 登记

ARCHITECTURE §2 登记 D-210；本轮验收修复批（ARCHITECTURE §13 Round 59 附记）。
