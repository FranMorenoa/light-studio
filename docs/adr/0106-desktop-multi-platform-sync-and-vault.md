---
title: ADR-0106 桌面端多平台一键同步上线与系统安全凭证保险箱
summary: 新增 @psb/skill-cli/deploy-sync 三平台（Cloudflare Pages / GitHub Pages / 阿里云 OSS）增量同步与受管防误删核心、Electron safeStorage 主进程隔离凭证保险箱与安全中继、Studio 桌面专属 /api/deploy/* 接口及发布面板「一键同步上线」四语图形界面。
status: accepted
updated: 2026-12-16
sources:
  - docs/ARCHITECTURE.md
  - docs/architecture/studio-http.md
  - docs/adr/0105-configurable-locale-switcher-and-deploy-ready-export.md
---

# ADR-0106：桌面端多平台一键同步上线与系统安全凭证保险箱（D-307）

- 状态：accepted
- 日期：2026-12-16
- 决策编号：D-307

## 背景

1. **手工解压与拖拽上线存在平台瓶颈与误操作风险**：此前用户完成导出后仍需在浏览器/终端里重复处理目录层级、`Cloudflare Pages` 网页拖拽 `1,000` 文件上限、多语言目录 `_headers` 规则、GitHub 组织推送权限核验以及阿里云 OSS `SupportSubDir` 与缓存响应头设置。
2. **多平台密钥绝不能进入站点目录、前端渲染层或无密钥档案单**：项目内的 `.studio/deployments.json` 与 `.studio/deploy-targets.json` 严禁保存任何访问令牌或秘钥，同时需严守 Electron 沙箱与 `apps/desktop` 零业务包依赖原则（ADR-0028 / D-144）。
3. **共用仓库与共用存储桶不能暴力覆盖清理**：用户在 GitHub 仓库可能保留 `README.md`、`CNAME` 或 `.github/`，在阿里云 OSS 桶内可能存有其他文件；增量同步与版本恢复必须精确计算增删且只清理光影工坊自己发布过的文件。

## 决策

### 一、零新增第三方依赖的三平台同步引擎（`packages/skill-cli/src/deploy-sync/`）

1. **同步覆盖首批三大已实测出口**：`cloudflare-pages`、`github-pages`、`alibaba-oss`。与既有 `runExport` 共用正式产物校验与脚手架规则（单语言扁平与多语言根网关、`index.html`、`.nojekyll`、单 `*` 规则 `_headers`）。
2. **密码学与平台协议原语零外部依赖**：
   - `blake3.ts`：纯 TypeScript 实现无密钥 BLAKE3-256，用于计算 Cloudflare Direct Upload 的 `blake3(base64(bytes) + extWithoutDot).slice(0, 32)` 资产指纹；
   - `oss-v4-sign.ts`：基于 `node:crypto` 实现阿里云标准 `OSS4-HMAC-SHA256` 签名；
   - GitHub Pages 使用 `node:crypto` 计算 Git Blob SHA-1 比对远端分支 Tree。
3. **受管清单防误删与三平台回退方案**：
   - 在发布目标写入专属受管清单 `.psb-sync-manifest.json`；每次增量同步与恢复时仅对「曾登记在受管清单、本次已失效」的文件执行删除，严禁删除 `CNAME` 或仓库/存储桶中的其他文件；
   - Cloudflare Pages 调用官方原子部署与部署回退 API；GitHub Pages 校验 `permissions.push === true` 并通过新建正向提交完成退回（不强推）；阿里云 OSS 自动配置 `.html`（`no-cache`）与 `assets/`（`immutable`），并在 `.studio/deploy-snapshots/` 保存最多 `K=3` 份去重本地恢复快照（支持用户一键清空）。
4. **公网生效核验与无密钥档案回写**：同步或恢复完成后自动调用 `runDeployCheck` 无缓存巡检同一公网网址，并将非敏感元数据（含可选 `remoteDeploymentId` / `commitSha` / `snapshotId`）写入 `.studio/deployments.json`。

### 二、Electron `safeStorage` 凭证保险箱与主进程安全中继（`apps/desktop/src/deploy-vault.ts`）

1. 保持 `apps/desktop` 零导入 `packages/*` 与 `apps/studio` 边界，直接使用 Electron 44 内置 `safeStorage` 将加密凭证持久化在 `app.getPath('userData')/deploy-vault.json`；加密不可用时硬性拒绝，严禁退回明文存储。
2. `preload.cjs` 仅新增 4 个具名白名单通道（`deployVaultStatus`、`deployVaultSave`、`deployVaultDelete`、`deployRunWithSecret`）。界面永不获取解密后明文凭证；执行校验/计划/同步/退回时由 Electron 主进程在内存中短暂解密并携带 `x-psb-token` 直接向同机 `127.0.0.1:<apiPort>/api/deploy/*` 发起请求，所有错误文案均执行密钥脱敏。

### 三、Studio 桌面专属接口与发布面板四语「一键同步上线」（`apps/studio`）

1. 在 `apps/studio/src/server/routes.ts` 新增 `/api/deploy/{overview,targets,preflight,plan,sync,rollback,status/:taskId,snapshots/clear}`，同步与恢复复用扩展后的 `TaskRunner`（`TaskKind = 'build' | 'publish' | 'deploy-sync'`）保持与构建/发布互斥并推送 `task.progress` / `task.done`；全部 `/api/deploy/*` 路由均纳入 `isDesktopOnlyRoute()`，自托管 `runtimeMode === 'server'` 下统一返回 `403 desktop-only`。
2. `PublishPanel` 新增四语「一键同步上线」卡片（`DeploySyncSection`）：支持三大平台切换、新手防错表单字段、脱敏凭证管理、增删差异确认框、实时进度及历史版本一键退回与快照空间清理；自托管模式保持隐藏。

## 影响与权衡

- 与并行的 AI 部署技能工作（`.agents/skills/`）完全解耦无冲突；不修改冻结的 `docs/specs/skill-commands.md`。
- 自动化验证通过本地注入式模拟服务端覆盖全部算法、防误删、安全隔离与路由边界；真实云平台账号全链路在 Windows 桌面端收尾手动验收。
