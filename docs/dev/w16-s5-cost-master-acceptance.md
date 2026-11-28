---
title: W16 S5 性价比阶段主对话独立验收
summary: 独立复跑 S5 性价比批量测试扩展门禁，核对矩阵、保护资产、回滚清单与阶段边界
status: living
updated: 2026-11-05
sources:
  - docs/dev/w16-s5-cost-execution-plan.md
  - docs/dev/w16-s5-cost-evidence.md
  - docs/dev/w16-s5-batch-matrix.json
  - docs/dev/w16-s5-handoff-checklist.md
  - docs/dev/w16-s5-master-acceptance.md
  - docs/adr/0072-w16-s5-runtime-and-manifest.md
---

# W16 S5 性价比阶段主对话独立验收

**验收结论：通过 W16 S5 性价比批量测试扩展子阶段。** 此结论不表示 S5 整体收口、真实设计资产生产准入、部署验收或 S6 开工。

## 基线与范围

- 工作树：`E:/project/code/Photography/w16-s5-block-runtime`；HEAD：`ef29e08581c124ae2ff48f40c2bfced289c624a0`，detached，验收期间未改变。
- 只读检查本阶段测试、矩阵、证据、截图及文档增量；没有修改业务代码、测试、资产、lockfile 或项目版本。
- 本阶段范围是 A/B/C 批量测试和证据；不重开 P2/P3/P4，不将 review-only 样本转为生产资产。

## 独立复核

- 矩阵 A/B/C 汇总为 126 个稳定场景 / 402 个用例；126 个场景 ID 均存在且唯一，A 为 99/383、B 为 15/7、C 为 12/12。
- 保护树逐路径、逐文件 SHA-256 复核为 693/693 一致；`family.json` 与 `pnpm-lock.yaml` 摘要匹配阶段记录，TypeScript 为 6.0.3。
- 正式 registry 仍为 0 blocks / 0 compositions / 0 fonts，provenance 为 quarantined。四张视觉基线经人工查看非空白且结构符合对应合成、review 与中性状态；真实 review 图不构成源稿视觉等价或生产准入证明。
- 回滚表有 13 行，其中最后一行合并列出执行计划和总证据两个文件，因此实际唯一新增文件为 14 个；表内 14 个路径均存在，逐项 SHA 与记录完全匹配。交卷摘要将新增文件数写为 13，实际应为 14；清单本身没有漏项。
- 不存在新的 S5 产品或架构待拍板项。S3 字体、许可、来源、人工视觉与生产准入仍未解决；S5 整体保持未收口。

## 主对话复跑

| 命令 | 结果 |
| --- | --- |
| `pnpm exec vitest run tests/unit/site-runtime/s5-batch-ssr.test.ts tests/unit/skill-cli/s5-batch-resources.test.ts` | 2 文件，390 通过 |
| S5 定向 11 文件回归 | 11 文件，199 通过 |
| `pnpm check` | 183 文件，2879 通过、1 跳过；lint 0 error，3 条既有 warning |
| `pnpm fixtures:verify` | 8 通过、1 跳过 |
| `pnpm docs:check` | 10 条规则通过 |
| 目标 `test:e2e`（block-build + block-runtime-batch） | 12 通过 |
| 目标 `test:visual`（block-composed + block-runtime-batch） | 6 通过 |
| `git diff --check` | 通过，无空白错误 |

`pnpm test:desktop`、全量 E2E、全量视觉及部署验证未运行；本阶段没有桌面装配改动，且执行计划只要求目标浏览器与视觉门禁。

## 阶段边界

本次仅验收 S5 性价比批量测试子阶段。S5 运行时强模型最小交付已另行验收，但 S5 整体仍受上游 S3 来源/许可/字体/人工视觉/生产准入未完成影响；正式 registry 继续隔离。本记录不自动放行 S6；后续 S6 的启动与范围以其自身已验收的强模型交付和当前 ROADMAP 为准，S3 生产准入、P3/P4 不设为编辑器机制开发前置。
