---
title: W16 S6 用户组合与显式迁移入口
summary: 复用既有组合文件和迁移事务，通过 Studio 暴露最小命令面
status: accepted
date: 2026-11-05
---

# ADR-0076：组合与迁移入口

## 原结论

S1 已冻结项目内 compositions 配方和可恢复迁移服务；S6 要求保存用户组合、旧入口改为板块与风格，并提供明确升级入口。目录 API 的 D-222 不包含写路由，不能借只读接口隐式迁移或写配方。

## D-225：最小显式入口

- POST /api/compositions 接收 pageId、name 和候选 layout；在 block-project 锁内按 S4 校验候选页，将 design 实例导出为新 ULID 配方。参数保留，绑定只转为声明的 bindingSlots，全部实体 ID、实例 ID、原图路径和正文不进入配方。system legacy 实例不能伪装成生产板块。GET /api/compositions 同时返回匹配当前已准入族的本地用户配方，逐项验证声明、参数和输入槽；损坏配方拒绝而不吞错。
- POST /api/migration/plan 只读生成计划，返回 planId、summary 和 requiresLegacyStyleFamilyReview；完整 preimage 仅保留于该服务实例。POST /api/migration/apply 接收 planId、confirm:true、allowLegacyStyleFamily:true，调用原迁移事务。计划绑定项目根，源变化由原 SHA 复核拒绝。刷新不解锁，迁移失败不丢旧内容。该入口不改变 P3 发布政策、不自动映射黑金。
- session begin/status 对严格合法的 v2 项目使用显式 block-project 权限，仍用原会话锁、持有者与版本门；过高版本仍拒绝。已有 check/build 是 CLI 的 v2 校验/构建命令，不增加虚构的板块命令。用户侧 Skill 指导同一 layout 契约与现有命令。
- 设置入口展示当前族与页面编辑链接；旧模板换版不继续作为风格选择器。只有正式黑金可作为生产族，旧兼容状态保留事实与显式迁移确认。

## 影响与回滚

同步 studio-http、skill-commands、packages 公开面及 Skill 真源。无新增依赖、诊断 code 或资源准入。按精确 hunk 移除入口，保留用户组合、v2 页面和迁移恢复点；不自动倒退项目版本。
