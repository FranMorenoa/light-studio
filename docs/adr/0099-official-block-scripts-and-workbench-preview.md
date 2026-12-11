---
title: ADR-0099 官方板块脚本通道、按需离线三维引擎、全套外观与工作台实时预览
summary: 登记 D-297～D-300：放行宿主受审官方板块 script.mjs 通道、引入按需离线 Three.js 宿主注入通道、扩展 40 套全站按钮与双色缩略图清单字段，并冻结 Studio 板块缩略图与单块实时预览只读接口
status: accepted
updated: 2026-12-11
sources:
  - docs/specs/template-contract.md
  - docs/architecture/studio-http.md
  - docs/ARCHITECTURE.md
  - docs/adr/0072-w16-s5-runtime-and-manifest.md
  - docs/adr/0093-personal-site-blocks-and-project-custom-blocks.md
  - docs/adr/0096-render-contract-v4-and-site-chrome.md
---

# ADR-0099 官方板块脚本通道、按需离线三维引擎、全套外观与工作台实时预览

- 状态：已接受（2026-12-11，B1 底座与工作台批）
- 影响：`packages/core-schema`、`packages/templates`、`packages/skill-cli`、`packages/site-runtime`、`apps/site-runtime/runtime-vendors/three/`、`apps/studio`、`scripts/`、`docs/specs/template-contract.md`、`docs/architecture/studio-http.md`、`docs/ARCHITECTURE.md`

## 1. 背景

在阶段四全量扩容两大正式风格族（`swiss-editorial` 270 块 + `soft-minimal` 317 块 = 587 块）并进入工作台与板块深度打磨阶段（B1/B2）时，底座暴露出四处耦合缺口：

1. **官方随包板块缺少受审脚本通道**：`packages/site-runtime` 已具备 `createEnhancementController` 与 `admission: 'host-reviewed'` 渲染放行能力（[ADR-0072](0072-w16-s5-runtime-and-manifest.md) / `D-221`），但 `packages/skill-cli/src/block-source.ts` 仅给站点私有自定义板块装配了 `'project-guarded'` 增强脚本，未给宿主受审官方板块的 `script.mjs` 装配 `'host-reviewed'` 增强通道，导致交互类官方板块（3D 空间、视差、对比拉杆、灯箱等）无法在正式构建与预览中运行。
2. **三维交互板块缺少按需离线引擎通道**：部分视觉特效板块需要 Three.js，但整站无差别引入 686 KB 三维库会拖累全部普通摄影页面；同时包边界红线禁止 `packages/*` 直接 import `apps/*`，必须沿用宿主注入路径并保持严格离线与零 `'unsafe-inline'` CSP。
3. **按钮套件与缩略图元数据不足**：现行 `SITE_BUTTON_KIT_IDS` 仅有 8 套，未能承接双风格原型的 40 套按钮体系；`BlockManifestSchema.preview` 仅有单张 `thumbnail`，无法在深色与浅色主题下分别呈现对应底色的真实缩略图。
4. **工作台挑积木缺少真图与单块实时交互预览通道**：现有 Studio 仅通过 `/api/blocks` 返回清单 JSON，缺乏安全的板块缩略图文件通道与免写盘单块实时预览路由，导致工作台只能以静态线框示意。

## 2. 决策

### D-297 · 官方受审板块脚本通道（`host-reviewed`）与严格 CSP 边界

1. **宿主受审通道装配**：在 `packages/skill-cli/src/block-source.ts` 的 `loadBlockSource` 中，当且仅当同时满足以下条件时，为官方板块组装 `enhancement`：
   - 板块来自宿主显式注入的 `options.productionStyleFamilyRoots`（不适用于未受宿主管控的项目内 `templates/style-families/` 目录，继续拒绝未准入本地脚本）；
   - 所属风格族与该板块的 `provenance.status` 均为 `'approved'`；
   - 变体声明 `files.script` 且经 `loadBlock` 完成字节与 SHA-256 核验，返回 `block.value.script`。
2. **增强描述形状**：
   - `enhancement: { source: block.value.script, sha256: scriptFile.sha256, admission: 'host-reviewed', motion: Boolean(block.value.variant.layoutBehavior?.viewportEffects) }`。
   - 官方 `'host-reviewed'` 脚本由仓库审计准入，不套用站点私有自定义块的 `'project-guarded'` AST 围栏；私有自定义块继续严格走 `validateCustomBlockScript` 与 `'project-guarded'`。
3. **运行时与 CSP 不变量**：
   - 复用 `createEnhancementController`（外置内容寻址 `.mjs`），严格保持 `script-src 'self'`、零 `'unsafe-inline'`；官方 `script.mjs` 通过 CSSOM 或属性驱动样式，禁止 `setAttribute('style', ...)` 绕过 CSP。
   - 任意脚本初始化或异步执行抛错时，控制器中止监听、恢复完整静态 SSR DOM 并显示中性降级提示，不破坏相邻板块。

### D-298 · 按需离线运行时厂商脚本通道（`runtimeAssets: ['three']`）

1. **清单与视图扩展（v3/v4 向下兼容）**：
   - `VariantSchema`（及 `ProjectVariantSchema`）新增可选 `runtimeAssets?: ('three')[]`，校验元素合法且无重复；
   - `BlockResourceView`（`packages/core-schema/src/block-artifacts.ts`）新增可选 `runtimeAssets?: readonly ('three')[]`，由 `blockResourceView()` 与 `projectBlockResourceView()` 同步透传。
2. **离线厂商资产落盘与宿主注入**：
   - 将上游 MIT 许可的 Three.js r170（`REVISION: "170"`，686,479 字节，SHA-256 `16cf27816aab21466d75c37147d759855ca2a3ef890d51765400954c050938e1`）原样保存至 `apps/site-runtime/runtime-vendors/three/three.min.js`，同目录落盘 `LICENSE.txt` 记录许可全文与文件摘要；经用户批准，在 `eslint.config.mjs`（`ignores`）与 `.prettierignore` 各增补单条 `apps/site-runtime/runtime-vendors` 忽略项，确保上游压缩产物保持逐字节不变且通过全仓 lint/format 门禁。
   - 严守 `packages/*` 不 import `apps/*` 红线：在 `@psb/skill-cli` 新增 `KernelDeps.runtimeVendorRoots`、环境变量 `PSB_RUNTIME_VENDORS`（`systemDeps()` 默认探查 `apps/site-runtime/runtime-vendors`）与可复用只读加载器 `loadRuntimeVendors(vendorRoots, requested?)`（逐项校验 `realpath` 不逃逸 root 目录），供 CLI、Studio 服务端与自动化脚本共用。
   - 命中 `runtimeAssets` 的板块将已加载厂商脚本的 SHA-256 纳入 `templates` 范围依赖指纹，确保厂商文件升级时增量新鲜度准确失效。
3. **按需输出与缺件处置**：
   - `renderBlockPage` 新增可选参数 `runtimeVendors?: RuntimeVendorMap`。
   - 仅当页面内存在 `state === 'ready'` 且声明 `runtimeAssets` 含 `'three'` 的板块时，同页去重输出单份 `assets/<sha256>.js`，并在 `<script type="module" src="...boot.mjs">` **之前** 输出 `<script defer src="..."></script>`（保证 `window.THREE` / `window.THREE_ROOM_ENV` 先于增强模块就绪，仍在 `script-src 'self'` 下且零 `'unsafe-inline'`）。
   - 不含三维板块的普通页面产出 **0 字节** `three.min.js` 且不输出任何多余 `<script>` 标签。
   - 缺少厂商字节或摘要不符时，`production` 模式复用既有冻结诊断码 `block.incompatible`（`reason: 'resource-missing'`，维持 62 条冻结诊断码不变）明确失败；`review` 模式对该板块安全降级为中性失效态，不拖垮页面其他板块。

### D-299 · 全站 40 套按钮家族、32 套精修章头与双色缩略图清单字段

1. **外观体系扩容**：`SITE_BUTTON_KIT_IDS` 从 8 套扩展至精确 40 套（既有 8 套 + 瑞士编辑风第一梯队 21 套 + 第二梯队 6 套 + 柔弧极简 5 套）；`theme-catalog.ts` 全量提供深浅双主题（`data-psb-light="true"|"false"`）自适应 CSS 并精修 32 套 `HEADING_PRESETS`；Studio 四语消息与外观选择面板同步补齐零漏翻与可视化小样预览。
2. **双色缩略图清单字段**：`BlockManifestSchema.preview`（及 `ProjectBlockManifestSchema.preview`）新增可选 `thumbnailDark?: string` 与 `thumbnailLight?: string`，保留原有 `thumbnail?: string` 与 `sourceViewport?: string` 向下兼容，配合批量双色 `.webp` 截屏工具与三层校验码刷新脚本维护。

### D-300 · Studio 板块缩略图与单块实时预览双只读接口

在 [Studio HTTP 接口](../architecture/studio-http.md) 登记三条只读、零写盘、不取项目 `.lock` 的受鉴权路由（桌面 `x-psb-token` 与自托管 `psb_session` Cookie 双模统一保护）：

1. `GET /api/blocks/thumb/:familyId/:blockId/:version`：按 `?tone=dark|light`（默认 `dark`）与可选 `?origin=official|project` 读取双色 `.webp` 缩略图，严格校验 slug/version 与 `realpath` 防逃逸，响应 `image/webp` + `ETag`/`Cache-Control`（命中 `If-None-Match` 返回 `304`，无图返回 `404`）。
2. `GET /api/blocks/preview/:familyId/:blockId/:version`：按 `?variant=...&tone=dark|light&locale=...&buttonKit=...&origin=official|project` 实时装配内置本地样片包（零外网请求、无需打开或改动用户项目），调用 `renderBlockPage({ purpose: 'review', runtimeVendors, ... })` 返回可交互 HTML。
3. `GET /api/blocks/preview-asset/:hash`：按内容哈希白名单只读返回实时预览页面引用的 CSS、增强/转场 `.mjs`、本地样片 `.webp` 与按需 `three.min.js`，同样遵循严格鉴权与零路径穿越。

## 3. 备选方案与否决理由

1. **将官方 `script.mjs` 同样纳入 `project-guarded` AST 围栏**：否决。官方交互板块需要合法使用 `requestAnimationFrame`、`ResizeObserver`、`IntersectionObserver`、WebGL/Three.js 画布与受控 CSSOM 动画，均属于站点私有块围栏刻意收窄的高级能力；官方脚本由仓库代码审查、SHA-256 摘要锁死与宿主注入根共同保障安全边界。
2. **全站统一引入 `three.min.js` 或改用外网 CDN**：否决。外网 CDN 违背 C-01 完全离线可用与严格 `script-src 'self'` CSP；全站无差别引入会给纯静态摄影页增加 686 KB 无谓开销。
3. **新增专用诊断码表示缺少运行时厂商脚本**：否决。维持 `docs/specs/diagnostics.md` 62 条冻结诊断码不变，复用既有 `block.incompatible` + `reason: 'resource-missing'` 已完整表达构建阻塞语义。
4. **在 `packages/site-runtime` 内直接硬编码相对路径读取 `apps/site-runtime/runtime-vendors`**：否决。违反 F1 包边界红线（`packages/*` 不得依赖 `apps/*`），且在打包桌面壳与独立测试环境中不可替换。

## 4. 契约影响与回滚

- 同步更新：[模板契约](../specs/template-contract.md) §17.5、[Studio HTTP 接口](../architecture/studio-http.md)、[架构总览](../ARCHITECTURE.md) §2/§13 与 [文档地图](../README.md)。
- 不修改 `docs/specs/diagnostics.md`（维持 62 条冻结诊断码），不改变无 `script.mjs` / 无 `runtimeAssets` 既有板块与站点的渲染字节与指纹。
- 回滚：移除 `runtimeAssets`、`thumbnailDark`/`thumbnailLight` 字段、`apps/site-runtime/runtime-vendors/three/`、`loadRuntimeVendors` 接线及 Studio 板块预览路由，即可恢复既有仅私有脚本渲染行为。
