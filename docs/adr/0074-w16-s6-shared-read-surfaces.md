---
title: W16 S6 Studio 共享只读读取面
summary: 通过既有包门面复用容错内容读取与生产族目录，不复制校验逻辑
status: accepted
date: 2026-11-05
---

# ADR-0074：W16 S6 Studio 共享只读读取面

## 背景与原结论

W16 S6 的 Studio 需要投影 v1/v2 页面状态，并从生产根读取批准的族目录。现有实现分别位于 `skill-cli` 的容错读盘层与 `templates` 的生产目录装配器；直接在 Studio 复制 schema、读盘或生产准入逻辑会形成第二份真相，也会破坏包边界。

## D-223：公开既有读取实现

- `@psb/templates` 根门面公开 `loadProductionFamilyCatalog`；其生产准入、摘要复核与返回形状沿用 ADR-0073 / D-222，不新增资产发布资格。
- `@psb/skill-cli` 根门面公开 `loadContentTolerant`，并转口 `createNodeResourceSource` 与 `loadProductionFamilyCatalog` 供 Studio 装配。Studio 只消费返回值，不把业务规则移入 app，也不让 `packages/*` 导入 `apps/*`。
- `loadContentTolerant` 沿用其既有容错语义；该公开面扩展不改用户项目格式、诊断 code、锁语义、生产准入或构建链。

## 影响与回滚

影响 `packages/skill-cli` 与 `packages/templates` 根导出、对应公开面测试、`docs/architecture/packages.md` 与 Studio v2 状态读取。回滚时移除本 ADR 对应的转口与 Studio 消费，保留 `skill-cli` 内部原有实现及已保存 v2 文件；不得把 v2 数据回写成 v1 `modules`。
