---
title: ADR-0096 Render Contract v4：静态参数、主题令牌、32 章头与跨块通用滚动转场
summary: 登记 D-289～D-291：Render Contract v4（兼容 v3/v4 双清单）、ParamsNode UI 元数据、三类容量门槛、轻富文本白名单、四级图注装配、32 章头与 8 套按钮令牌注入、无诊断 code 膨胀的编辑护栏（保持 62 条冻结码）以及跨块三段式滚动转场引擎
status: accepted
updated: 2026-12-08
sources:
  - docs/ARCHITECTURE.md
  - docs/specs/template-contract.md
  - docs/specs/build-output.md
  - docs/specs/diagnostics.md
  - docs/adr/0095-stage4-data-model-and-bindings.md
---

# ADR-0096 Render Contract v4：静态参数、主题令牌、32 章头与跨块通用滚动转场

- 状态：已接受（2026-12-08，阶段四 · 阶段 2）
- 影响：`packages/core-schema`、`packages/templates`、`packages/site-runtime`、`packages/checks`、`packages/compose`、`docs/specs/template-contract.md`、`docs/specs/build-output.md`、`docs/architecture/packages.md`、`docs/ARCHITECTURE.md`

## 1. 背景

配合 `ADR-0095` 的数据模型扩展，渲染契约与模板系统需要升级至 Render Contract v4，以承接阶段四双风格（瑞士风与柔弧极简风）全部视觉与交互契约，同时守住既有 `folio-paper`/`folio-gallery` v3 板块兼容、严格无 `'unsafe-inline'` CSP 策略以及 62 条冻结诊断码稳定性。

## 2. 决策

### D-289 · Render Contract v4、内容门槛、四级图注与裁剪轻富文本

1. **版本双兼容（v3 + v4）**：
   - `BLOCK_RESOURCE_RENDER_CONTRACT_VERSION = 4`（`packages/templates/src/family.ts`）与 `BLOCK_RENDER_CONTRACT_VERSION = 4`（`packages/site-runtime/src/index.ts`）。
   - `SupportedBlockRenderContractVersionSchema = z.union([z.literal(3), z.literal(4)])`，`FamilyManifestSchema`、`BlockManifestSchema`、`ProjectBlockManifestSchema`、`SiteManifestV2Schema` 均同时接受 `3 | 4`，`compose` 的 `finalizeBlockManifest` 按实际快照版本写入而不写死 `3`。
2. **清单与 UI 元数据扩展**：
   - `ParamsNodeSchema` 增加可选 UI 元数据：`title?: Localized<string>`、`description?: Localized<string>`、`uiGroup?: BlockSlug`、`widget?: 'toggle' | 'select' | 'segmented' | 'slider' | 'number' | 'text' | 'palette' | 'header-preset'`、`step?: number (>0)`、`unit?: string`。
   - `InputSchema` 与 `ProjectInputSchema` 增加可选 `richText?: boolean`；`VariantSchema` 与 `ProjectVariantSchema` 增加可选 `header?: { suppressesPageHeading?, hasHeadingSlot?, defaultPreset? }` 与 `defaultClickAction?: BlockClickAction`，并透传至 `BlockResourceView`。
   - `ContentRequirementsSchema` 增加三类容量与前提元数据：`capacityMode?: 'fixed' | 'flexible' | 'stream'`、`recommendedRange?: [number, number]`（校验 `recommendedRange[0] <= recommendedRange[1]`）、`allowUserLimit?: boolean`、`preferredAspect?: 'any' | 'landscape' | 'portrait' | 'square' | 'wide'`、`requiresExifDate?: boolean`、`requiresPairedCompare?: boolean`。
3. **四级随图文字装配与分隔符清洗**：
   - `assembleItemCaption` / `assembleItemExifLine` 按优先级计算展示元信息：**① 板块局部 `itemOverrides` > ② 组照场景 `sceneNotes` > ③ 所属作品 `title`/`text` > ④ 照片自身 `text`/`locationName`/`exif`**。
   - **禁止文件名兜底**：绝不将 `originalPath` 文件名充当可见图注或 `alt`。
   - **分隔符折叠**：先过滤空串再以 `' · '` 拼接，缺项连同分隔符一并折叠（绝不产生 `"Tokyo · · f/2.8"` 或悬空点号）；全空时输出 `''` 供 `data-psb-omit-empty` 零高度折叠。
4. **模板标记与裁剪轻富文本白名单**：
   - `parseBlockContentMarkers` 扩展支持 `item` 字段：`image | alt | counter | title | index | href | caption | text | sceneNote | locationName | exifLine | width | height`。
   - 同步 `block-render.ts` 与 `project-block-load.ts` 标记正则：支持 `{{link.<name>.label}}`、`{{link.<name>.href}}`、`{{link.<name>.role}}`、`{{#links.<name>}}` 内 `{{link.role}}` 与 `{{richtext.<name>}}`。
   - 仅当输入声明 `richText: true`、`binding.format === 'rich'` 或模板使用 `{{richtext.<name>}}` 时启用 `sanitizeRichTextHtml` / `renderRichTextHtml`：经 `parse5` 清洗，Tag 白名单严格限定 `<p>`、`<br>`、`<strong>`、`<em>`、`<a href>`（`<b>`/`<i>` 归一，`<script>`/`<style>`/`<iframe>`/`<object>`/`<embed>` 连同内容彻底剥离，其余标签解包保留安全纯文本）；属性仅放行 `<a>` 上通过 `isSafeExternalUrl` 或安全站内相对/锚点路径（`/...` 或 `#...`，拒绝 `//` 与控制字符）校验的 `href`，外链 `http(s)` 自动附加 `target="_blank" rel="noopener noreferrer"`，移除所有 `on*`/`style`/`class`/`id`。

**否决方案与理由**：
- 否决升版后拒绝加载 v3 清单：会导致既有 `folio-paper`/`folio-gallery` 与历史测试集立即失效。
- 否决使用正则表达式清洗 HTML 富文本：易被畸形属性或嵌套标签绕过，`parse5`（仓库已准入依赖）解析更稳健。

### D-290 · 主题令牌注入、32 章头、8 套按钮与跨块三段式滚动转场引擎

1. **`StyleFamily.tokens` + `SiteV2.theme` + 8 套正交按钮家族注入**：
   - `packages/templates/src/theme-catalog.ts` 导出结构化权威表：`SITE_PALETTES`（4）、`SITE_FONT_PAIRS`（3）、`SITE_RADIUS_TIERS`（3）、`SITE_BUTTON_KITS`（8）、`SITE_SCALE_PRESETS`（3）、`SURFACE_TONES`（5）、`SURFACE_SPACINGS`（4）、`SURFACE_WIDTHS`（4）、`SURFACE_SEAMS`（7）、`SCROLL_TRANSITIONS`（14）、`HEADING_GROUPS`（4）与 `HEADING_PRESETS`（32）。
   - `buildThemeTokensCss(theme, familyTokens)` 先按安全键名与安全 CSS 值规则输出主族 `familyTokens.defaults` 变量，再叠加 `:root` 下 `SiteTheme` 令牌（`--psb-bg`、`--psb-bg-alt`、`--psb-ink`、`--psb-muted`、`--psb-accent`、`--psb-accent-ink`、`--psb-line`、`--psb-font-display`、`--psb-font-body`、`--psb-font-mono`、`--psb-radius-card`、`--psb-radius-btn`、`--psb-radius-inner`、`--psb-scale-mul`），并生成 8 套 `buttonKit` 选择器规则（完整覆盖 `.psb-btn`、`.psb-jump-cta`、`.eb-link-pill`、`.psb-dock-btn`、`.psb-mini-btn`、`.psb-lb-btn`）、32 套 `.psb-lockup--<id>` 规则与全局护栏。
2. **32 套章头全量登记**：
   - 不减量保留 29 套原有章头并补齐 3 套轻量样式（`light-subtitle-clean`、`light-section-tag`、`light-micro-footnote`），按 4 组分类（`minimal` 6 / `editorial` 11 / `poster` 12 / `catalog` 3）导出元数据及 `renderHeadingLockupHtml`（五槽全空时返回 `''` 零高度折叠）。
3. **系统页头抑制 `pageHeading`**：
   - `renderBlockPage` 保持 `'withdrawn'` 与 `'moved-alias'` 永不渲染 `.psb-page-heading` 的硬守卫；对 `'page'` / `'detail'` 按 `page.pageHeading ?? 'auto'` 判断：`'show'` 必显、`'hide'` 必藏、`'auto'` 在首块为 `'ready'` 且 `bundle.resource.header?.suppressesPageHeading === true`（或配置了 `params.headerPreset` 且 `headerTitle` 非空）时自动抑制 `.psb-page-heading`。
4. **静态接缝 `data-seam` 与三段式 `data-scroll-transition` 引擎**：
   - `renderBlockPage` 将全局主题/接缝/转场 CSS 作为独立外置样式文件输出，并在页面存在非 `'none'` 的 `scrollTransition` 时按内容摘要输出外置 `scroll-transitions.mjs` 脚本，全链路保持零 `'unsafe-inline'` 严格 CSP。
   - 三段式边界引擎：阶段 1（`docking`，长块底边触底后以 `position: sticky; bottom: 0` 短暂停靠充当背景）→ 阶段 2（`entering`，滚动进度 `p ∈ [0, 1]` 通过 CSSOM 驱动 13 种轻/重转场遮罩揭幕）→ 阶段 3（`settled`，一旦 `p >= 1` 或命中 `prefers-reduced-motion: reduce` 立即清空所有临时 `clipPath`/`transform`/`opacity`/`filter` 与临时粘性定位，保证内部瀑布流/灯箱功能零阻塞）。
   - 全局强制 `html, body { overflow-x: clip; }`、以 `100dvh` 替代 `100vh`、`@media (prefers-reduced-motion: reduce)` 归零动画/过渡延迟、移动端（`<=768px`/`<=640px`）压浅弧高并自动对重模糊/斜切遮罩做轻量化保底。

### D-291 · 编辑护栏与嵌套交互静态校验（不膨胀 62 条冻结诊断码）

1. **维持 62 条冻结诊断码不变**：Stage 2 不新增任何 `DiagnosticCode`（`diagnostics.md` §6 与 `CODE_TABLE` 保持 62 条 1:1 一致）。
2. **整区点击 `clickAction` 与禁止嵌套交互校验**：
   - 模板加载/标记校验期（`prepareBlockMarkup` / `project-block-load`）：若模板内存在 `<a>`/`<button>`/`[role="button"]` 相互嵌套，立即以 **`'block.resource_invalid'`**（`reason: 'nested-interactive'`）拒绝。
   - 运行时渲染期（`renderBlock` / `renderBlockPage`）：当块级生效 `clickAction` 为 `'link'`（含有效 `blockLink.href`）或输出整区可点覆盖层且块内仍含 `<a>`/`<button>`/`[role="button"]` 时，立即以 **`'block.incompatible'`**（`reason: 'nested-interactive'`）拒绝，防止焦点与触控事件冲突。
3. **非阻断编辑建议函数（`@psb/checks` 纯函数，仅依赖 `@psb/core-schema`）**：
   - 在 `packages/checks/src/block-headings.ts` 导出 `detectConsecutiveHeadings` 与 `checkBlockEditorialReadiness`，严守 F8 边界（仅 `import` `@psb/core-schema`，不引 `@psb/templates` 或 `@psb/ui-tokens`），供 Studio 编辑台发出温和的非阻断提示。

**否决方案与理由**：
- 否决为连续大标题或容量建议新开冻结诊断 code：在 `REPORT.md` §6.1 已明确非阻断编辑台提示可暂不开诊断 code，避免无必要触动 `diagnostics.md` 四方 1:1 校验面。

## 3. 契约影响与回滚

- 同步更新：[模板契约](../specs/template-contract.md) §17、[构建产物与指纹](../specs/build-output.md) §3/§15、[包接口清单](../architecture/packages.md) §5.5/§5.6/§5.9、[架构总览](../ARCHITECTURE.md) §2/§11/§13。
- 诊断守卫：`diagnostics.md` §6 维持 62 条不变，无破坏性变动。
- 回滚：回退 `templates` / `site-runtime` / `checks` 中 Render Contract v4 模块并将版本常数还原为 `3` 即可恢复。
