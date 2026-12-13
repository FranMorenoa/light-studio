---
title: ADR-0102 专业看片选片、批量整理与无损图片版权防盗保护体系
summary: 登记 D-303：向后兼容扩展 Asset（rating/pickFlag）与 Settings（mediaProtection），实现原片只读无损水印/相机 EXIF 底框与 paramsDigest 缓存失效联动、严格 script-src 'self' 访客防右键/禁拖拽外置脚本、Studio 批量持久化与看片工作台及设置页实时预览
status: accepted
updated: 2026-12-12
sources:
  - docs/ARCHITECTURE.md
  - docs/specs/data-model.md
  - docs/specs/build-output.md
  - docs/adr/0094-stage4-render-plumbing-and-exifr.md
  - docs/adr/0099-official-block-scripts-and-workbench-preview.md
---

# ADR-0102 专业看片选片、批量整理与无损图片版权防盗保护体系

- 状态：已接受（2026-12-12，C2 摄影师核心工作流升级）
- 影响：`packages/core-schema`、`packages/media`、`packages/compose`、`packages/site-runtime`、`packages/project-io`、`packages/skill-cli`（构建/保护派生辅助）、`apps/studio`（服务端批处理接口、工作台看片选片、四语字典与设置页实时预览）、`tests/`

## 1. 背景

随着 597 块官方个人站板块全面落地，学生摄影师在实际导入几十上百张成片后，仍缺乏两项高频核心工作流能力：

1. **专业看片选片（Culling）与批量整理**：缺少灯箱内纯键盘极速标星（`1–5` / `0`）与插旗（`P` 精选 / `X` 弃片 / `U` 取消）、多维组合筛选以及选中多张后的批量地点/图注编辑、批量生成单作/组照与批量归入/移出合集能力。
2. **无损图片版权保护与防盗体系**：摄影师在公开站点展示作品时，需要可自由组合开关的「边角文字/PNG 徽标水印」「相机参数画廊底框（EXIF Frame，严格屏蔽 GPS）」「访客防右键/禁拖拽保护」，同时必须 100% 保证 `assets/originals/` 原始底片只读不变，并严守站点严格 `script-src 'self'` CSP 与 `paramsDigest` 缓存失效一致性。

## 2. 决策（D-303）

1. **向后兼容的契约扩展（`@psb/core-schema`）**：
   - `AssetSchema`（`packages/core-schema/src/asset.ts`）新增可选字段 `rating`（`0 | 1 | 2 | 3 | 4 | 5`）与 `pickFlag`（`'unflagged' | 'picked' | 'rejected'`），旧版 `assets.json` 无需迁移即 100% 通过校验；
   - `SettingsSchema`（`packages/core-schema/src/project.ts`）新增可选字段 `mediaProtection`，包含 `watermark`（开关、文字/PNG 徽标模式、5 角位/居中、不透明度、比例、安全边距、徽标 `logoAssetId`/`logoPath`）、`exifFrame`（开关、纸白/深墨配色、底框比例、相机/镜头/曝光/年份/标题/作者勾选，**严禁 GPS 字段**）与 `antiTheft`（开关、禁右键、禁拖拽、可选提示文案），全部开关默认 `false`；
   - 保持 `docs/specs/diagnostics.md` 与 `DIAGNOSTIC_CODES` 的 **62 条冻结诊断码** 一字不变。

2. **原片只读无损合成与 `paramsDigest` 缓存失效联动（`@psb/media` + `@psb/compose` + `@psb/skill-cli`）**：
   - 严禁修改 `assets/originals/` 内任何原片字节，所有水印与 EXIF 底框仅在派生 `assets/public/<sha256>/`（及构建产物 `dist/`）时合成；
   - 文字水印采用跨平台通用字体栈 SVG 栅格化并附纯矢量几何兜底（不写死系统字体绝对路径）；PNG 透明徽标走内存缓冲读取、等比缩放与 alpha 乘法混合；
   - EXIF 底框严格按「先写真实图像区水印、再向下 `extend` 扩展底框并压印非 GPS 相机参数」顺序执行，确保水印不覆盖底框文字且绝对不读取、不渲染 GPS 经纬度；
   - 扩展 `variantParamsDigest` 与 `inspectVariant` 侧车摘要校验机制（`public` 用 `.psb-digest`，`dist` 用 `.psb-digest-<sha12>`），保护参数开启、调整或关闭后立即触发受影响派生图重算，且 `ComposedImage.height` 与 `AssetArtifact.height` 同步计入底框扩展高度；
   - Studio `/api/asset/:id/image` 在存在 `.psb-digest` 保护侧车时返回内容哈希 ETag 与 `private, no-cache`，常规未保护派生图维持 `private, max-age=86400, immutable` 既有契约，确保保护变更后工作台立即呈现最新像素同时守住无保护缓存契约。

3. **严格 `script-src 'self'` 访客防盗外置脚本（`@psb/site-runtime`）**：
   - 仅当 `project.settings.mediaProtection?.antiTheft?.enabled === true` 时，通过 `outputFile` 输出外置 `.css` 与 `.mjs` 模块（经 `<link rel="stylesheet">` 与 `<script type="module" src="...">` 引入并登记进 `SiteManifestV2.resources`）；
   - 零内联 `<script>`、零内联事件属性、零外网请求；作用范围限定在展示图片，不拦截文字链接、翻页按钮、灯箱交互与键盘操作；关闭时产生 0 字节额外脚本。

4. **Studio 批处理通道与看片工作台（`@psb/project-io` + `apps/studio`）**：
   - 新增持 `.lock` 原子写通道：`POST /api/content/assets/batch`、`POST /api/content/works/batch-create`、`POST /api/content/collection/remove`、`POST /api/media-protection/reapply`；
   - 灯箱支持 `1–5` / `0` / `P` / `X` / `U` / `←` `→` 极速看片与「标后自动切下一张」开关（输入框聚焦时屏蔽快捷键）；照片与作品工作台及挑图弹窗支持多维组合筛选、Shift 区间连选、全选/反选与增强批量工具条，同步覆盖简中/繁中/英文/日文四语字典。

5. **设置页「图片保护与水印」实时预览面板（`SettingsPage.tsx`）**：
   - 新增「图片保护与水印」章节，提供完整三项防护配置、站内首图/样图实时效果预览与「保存并重绘派生与更新预览」按钮。

## 3. 备选方案与否决理由

1. **在原片或 CSS 叠层模拟水印与 EXIF 底框**：否决。原片不可变是本仓红线，而纯 CSS 叠层很容易被访客通过右键保存或开发者工具直接拿走无水印图，必须在派生图像素层真合成。
2. **在 HTML 内联 `<script>` 绑定 `oncontextmenu`**：否决。违反本仓严格 `script-src 'self'` CSP 策略，且会导致安全门禁报错。
3. **跨工作树同步改写 `docs/README.md` / `docs/ROADMAP.md` / `docs/ARCHITECTURE.md`**：否决。为避免并行分支汇流冲突，总控台账与索引刷新留待主控汇流时统一重刷。

## 4. 契约影响与回滚

- 本 ADR 登记 `D-303`；为避免与并行分支冲突，暂不在本分支改写 `docs/README.md`、`docs/ROADMAP.md` 与 `docs/ARCHITECTURE.md`（已将应补条目录入分支工作树手记，供主控汇流时一并同步）。
- 回滚：移除 `ADR-0102`、`packages/media/src/protection.ts`、`packages/site-runtime/src/anti-theft.ts`、`apps/studio/src/ui/features/media/CullingControls.tsx`、`apps/studio/src/ui/components/MediaProtectionSection.tsx`，并还原各层对可选字段的扩展即可回到基线 `e8e9c2c0`。
