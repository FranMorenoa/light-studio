---
title: W16 S6 Studio 只读板块与组合目录
summary: 为单一页面搭建器提供经生产准入的板块声明和组合配方
status: accepted
date: 2026-11-05
---

# ADR-0073：W16 S6 Studio 只读目录接口

## 背景与原结论

S6 设计要求组合安装与自由搭建落入同一 `PageDraft`，编辑器从既有板块声明读取参数/输入 schema，并允许按当前风格族和 `page.kind` 过滤。现有 Studio 有 `/api/templates` 旧模板清单，但没有板块或组合目录路由；Studio 不能为编辑器直接扫描 review/quarantined 资产目录。

用户选择方案 1：为板块和组合新增专用只读目录接口。该接口补充编辑器数据来源，不改变既有资源准入、页面 schema、保存语义或 S5 构建链。

## D-222：生产目录与 Studio 读取接口

- 新增 `GET /api/blocks` 与 `GET /api/compositions`，沿用本机 API token 与 `{ ok, value }` 信封；均为只读，不取写锁、不落盘、不触发构建。响应分别提供已验证的 `BlockManifest` 声明和 `PageComposition` 配方，直接复用现有 schema，不复制定义。
- 服务只接收宿主显式配置的生产 `style-families` 根，并通过 `skill-cli`/`templates` 现有包边界读取。只有族与块声明均为 `approved`、且资源经正式注册和摘要复核的内容才可列出；review/quarantined 目录不在读取根内，非准入内容不会通过诊断或其他字段泄漏。
- 当前黑金族状态为 quarantined，且正式登记为 0 blocks / 0 compositions / 0 fonts，因此生产接口如实返回空的 `families` 数组。编辑器只按页面所属族和 `page.kind` 过滤；首版不显示第二风格占位，不创建全局皮肤层。
- 失败诊断沿用 `{ code, severity, params, target }`。此决策不授予任何资产生产准入，不解决 P3 发布政策或 P4 官方组合名单，也不改变 D-198 保存后真实构建和 buildId 新旧保护。

## 影响与回滚

影响 `docs/architecture/studio-http.md`、`apps/studio` 服务/界面、`packages/skill-cli` 与 `packages/templates` 公共读取面及对应隔离测试；若桌面打包需提供生产族目录，则只增加已配置目录的资源映射，不扩大其准入内容。包边界保持 `packages/*` 不导入 `apps/*`，`site-runtime` 不导入 Studio。

回滚只撤销本决策新增的两个 GET 路由及其服务/界面消费、对应包读取辅助与测试；不得删除用户已保存的 v2 页面或回退项目文件格式。解除目录注入后，旧模板和 S5 构建行为保持不变。
