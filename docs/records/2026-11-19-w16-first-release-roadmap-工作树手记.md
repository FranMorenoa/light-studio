---
title: W16 首发路线改版工作树手记
summary: 记录基线、现有新建缺口、首发素材与 Windows 实测的审核边界
status: living
updated: 2026-11-19
sources:
  - docs/ROADMAP.md
  - docs/adr/0081-w16-first-release-single-project-format.md
  - docs/dev/w16-first-release-roadmap-revision-plan.md
  - docs/dev/w16-first-release-stage-brief.md
  - docs/dev/w16-first-release-f1-execution-prompt.md
---

# W16 首发路线改版工作树手记

- **新建缺口**：`packages/skill-cli/src/commands/init.ts:600` 经 `packages/project-io/src/project.ts:12` 写入 v1。已读初始化代码及政策，未修改或运行产品新建。站长已定主架构，不需再裁旧版窗口。执行者按 F1 先复现首写，再验证真实建站链路。
- **首发素材**：`apps/site-runtime/style-families/black-gold/family.json:19` 仍隔离。P8 只验收评审副本且不回流；P7 未逐项人工审阅。AI 给有据清单，站长在 F2 只决定首发随包范围。无证据不批准，不把阶段路线调整当成素材通过。
- **实机和放行**：旧安装/性能记录只作参考。F3 用同一候选重新实测，系统安全提示等由站长看证据；F4 再决定发布。签发、提交、合并、推送、生产登记都不在本轮。
- **工作视图**：新树 `codex/w16-first-release-roadmap` 基于 `ef29e08581c124ae2ff48f40c2bfced289c624a0`，继承 P8 当前 3,977 个文件视图（含 207 个封存记录及清单自身），暂存空；原树和仓外报告保留。在用户手动开启 F1 执行前，本树只改文档；不在主对话写产品功能。
- **桌面快照**：`E:/desktop/摄影建站工具-首发路线图.html` 只供快速审阅；不维护第二套实时进度。状态以路线图 §2 和 §4.5 为准。

## 收尾复核

- 索引重建、文档门禁与空白检查通过；相对开工视图仅修改 12 份文档、新增 5 份文档。原 P8 工作树展开状态仍 3,189 项；本树为 3,194 项，暂存与删除为零。逐文件复核其余 3,965 个继承文件；P8 封存指纹 207 项、四保护树 693 文件和依赖锁均相符。
- 桌面页在本地 Chromium 的 1440 像素宽屏和 390 像素手机视口打开并检查。无外链依赖。没有运行产品全量测试或新建实际站点；F1 尚未执行。
