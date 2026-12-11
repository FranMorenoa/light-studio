---
title: ADR-0101 退役 v1 旧模板、初代 folio 风格族与 v1→v2 迁移通道
summary: 登记 D-302：正式退役 folio-paper / folio-gallery、9 套 v1 旧预设（apps/site-runtime/templates）、v1→v2 迁移及恢复通道、与 photography-portfolio 起步搭配，将默认起步搭配切换为 swiss-editorial-portfolio（5 套官方搭配 + 空白站），并取代 D-227 / D-275 / D-278 等历史保留条款
status: accepted
updated: 2026-12-11
sources:
  - docs/ARCHITECTURE.md
  - docs/ROADMAP.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/adr/0091-site-template-recipes.md
  - docs/adr/0093-personal-site-blocks-and-project-custom-blocks.md
---

# ADR-0101 退役 v1 旧模板、初代 folio 风格族与 v1→v2 迁移通道

- 状态：已接受（2026-12-11，主线 A 施工包 2）
- 影响：`apps/site-runtime/style-families/`、`packages/project-io`、`packages/skill-cli`、`apps/studio`、`apps/desktop`、`tests/`、`docs/ARCHITECTURE.md`、`docs/ROADMAP.md`
- 取代关系：
  - 取代 [ADR-0078](0078-w16-s7-p3-p4-conservative-policy.md) 中 `D-227` 关于保留 `v1 → v2` 迁移通道及历史模板资源的保留条款；
  - 取代 [ADR-0091](0091-site-template-recipes.md) 中的 `D-275`（`photography-portfolio` 初代整站搭配）；
  - 取代 [ADR-0093](0093-personal-site-blocks-and-project-custom-blocks.md) 中 `D-278` 的 `folio-paper` 三块个人站基础板块与 `photography-portfolio` 默认「关于与联系」页，以及 `D-279` 中关于 `BlocksStyleCard` 迁移升级提示显示条件的条款（`D-277` 安全外链与 `D-280`～`D-282` 自定义板块/脚本围栏保持有效）。

## 1. 背景

仓库在 `ADR-0078`（`D-227`）、`ADR-0081`（`D-232`）、`ADR-0091`（`D-275`）及 `ADR-0093`（`D-278`）时期，曾保留初代积木风格族（`folio-paper` 4 块、`folio-gallery` 3 块）、9 套 `v1` 静态旧模板（原位于 `apps/site-runtime/templates/`）、配套的 `v1 → v2` 迁移与恢复实现，以及依赖 `folio-*` 的 `photography-portfolio` 起步配方。

随着 `swiss-editorial`（270 块 / 6 组合）与 `soft-minimal`（327 块 / 6 组合）两套正式生产风格族全面成熟，且用户已确认推进初代风格退役，继续保留旧模板、初代 `folio-*` 板块与 `v1 → v2` 迁移通路会造成以下问题：

1. 新建站点桌面启动器与自托管向导默认仍推荐初代 `photography-portfolio`，与现行 5 套完全体官方搭配（`swiss-editorial-portfolio`、`soft-minimal-gallery`、`darkroom-narrative`、`swiss-exhibition-chronicle`、`soft-minimal-monograph`）体验割裂；
2. 桌面安装包（`apps/desktop`）仍需随包携带 9 套 v1 旧模板目录并注入 `PSB_BUILTIN_TEMPLATES`，增加打包体积与维护面；
3. Studio 与 `project-io` 长期背负 `v1 → v2` 迁移规划、预像恢复与四条 `/api/migration/*` 路由的维护负担。

## 2. 决策（D-302）

1. **永久退役初代 `folio-*` 风格族与 9 套 `v1` 旧模板**：
   - 从仓库移除 `apps/site-runtime/style-families/folio-paper/`（4 块：`folio-intro`、`folio-author`、`folio-pricing`、`folio-contact`）、`apps/site-runtime/style-families/folio-gallery/`（3 块：`folio-topic`、`folio-works`、`folio-detail`）及 `apps/site-runtime/templates/` 下全部 9 套 `v1` 旧预设模板目录。
   - 保持 `swiss-editorial`、`soft-minimal` 与 `black-gold`（含 `quarantined` 占位 `family.json`）原封不动。
2. **永久移除 `v1 → v2` 迁移与恢复通道**：
   - 移除 `packages/project-io/src/migration.ts`、`migration-internal.ts`、`migration-history.ts` 及 `packages/project-io/src/index.ts` 的迁移函数与类型导出；
   - 移除 `apps/studio/src/server/migration.ts`、`StudioService` 迁移方法与 `/api/migration/{plan,apply,inspect,recover}` 路由，以及 `StudioClient`、`BlocksStyleCard`、`SettingsPage`、`StudioApp`、`block-editor-messages` 中的升级规划与恢复提示 UI；
   - **保留边界**：
     - 保持 `docs/specs/diagnostics.md` 与 `core-schema`/`checks`/`validation`/`i18n` 中的 62 条冻结诊断码完全不变（包含 `migration.edit_conflict`）；
     - 保持 `packages/project-io` 对 `schemaVersion: 1` 的只读兼容加载能力与 `Layout` 路径定义（`migrations/` 可选目录结构辅助函数保留不动）；
     - 保持 `TemplateSwapCard` 与 `/api/templates`、`/api/template`、`/api/templates/duplicate` 接口用于项目模板换版链路，仅将生产默认内置模板根目录改为可选（未设置 `PSB_BUILTIN_TEMPLATES` 时为 `undefined`）。
3. **退役 `photography-portfolio` 并切换默认起步搭配为 `swiss-editorial-portfolio`**：
   - 在 `packages/skill-cli/src/site-templates.ts` 移除 `photography-portfolio` 配方及 `paper`/`gallery` 引用，保留 5 套现行官方整站配方；`psb init` 命令行省略 `--site-template` 时维持 `'blank'` 默认值（遵循 [ADR-0092](0092-default-init-blank.md)）。
   - 在 Studio 自托管建站入口（`server-init.ts`、`onboarding-helpers.ts`、`StarterTemplatePicker.tsx`、`AuthGate.tsx`、`ServerOnboardingGate.tsx`、四语字典）与桌面新建向导（`launcher.html`、`launcher.js`）移除 `photography-portfolio`，提供 **5 套官方搭配 + 1 个空白站（共 6 张选卡）**，并将默认推荐项切换为 `swiss-editorial-portfolio`。
   - 从 `apps/desktop/electron-builder.yml`、`scripts/package-app.mjs` 对应布局、`src/services.ts`、`src/create-project.ts` 与 `resources/bin/psb.cmd`（保持 CRLF + 纯 ASCII）移除 `templates` 打包资源与 `PSB_BUILTIN_TEMPLATES` 默认注入。
4. **测试与兼容夹具隔离**：
   - 为仍需覆盖 `v1` 读取、模板换版、只读校验与构建渲染契约的既有测试建立最小测试专用夹具目录 `tests/fixtures/legacy-test-templates/`（保留 `editorial-black` 与 `full-frame` 两套最小 v1 测试模板），并将相关测试辅助路径指向该测试夹具目录；
   - 更新或清理直接测试已退役 `folio-*` 板块、`photography-portfolio` 及 `/api/migration/*` 接口的单元测试与端到端测试，保持核心读盘只读边界、模板换版、发布链路与桌面打包资源闭包断言不降级。

## 3. 备选方案与否决理由

1. **继续以隐藏或只读目录形式保留 `folio-*` 与 9 套 `v1` 模板**：否决。会继续占用仓库与桌面安装包随包资源（`extraResources` 从 8 项增负且需要同步维护旧式测试与样式扫描），与明确退役目标冲突。
2. **连带删除 `docs/specs/diagnostics.md` 中的迁移诊断码或移除 `TemplateSwapCard`**：否决。62 条诊断码属冻结规格硬边界，且 `TemplateSwapCard` 与 `/api/template*` 仍承载项目局部模板清单与换版契约测试，应独立保留。

## 4. 契约影响与回滚

- 本 ADR 登记 `D-302`，同步更新 [架构总览](../ARCHITECTURE.md) §2 与 §13，以及 [路线图](../ROADMAP.md) §2 与 §4，并在 [ADR-0078](0078-w16-s7-p3-p4-conservative-policy.md)、[ADR-0091](0091-site-template-recipes.md)、[ADR-0093](0093-personal-site-blocks-and-project-custom-blocks.md) 标注取代说明（不修改冻结规格原文）。
- 回滚：由 Git 历史恢复已删目录与迁移实现，并在 `site-templates.ts`、Studio/Desktop 起步配置与测试夹具中恢复对应条目即可。
