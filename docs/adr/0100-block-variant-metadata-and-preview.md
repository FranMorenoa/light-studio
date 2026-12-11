---
title: ADR-0100 多变体板块元数据、目录去重与工作台逐变体缩略图/预览链路
summary: 登记 D-301：为 VariantSchema/ProjectVariantSchema 补齐可选 description 与 preview 元数据及路径安全校验、在生产目录按板块去重、打通 Studio 逐变体缩略图/预览接口与界面缓存切换，并记明 B3 工作树不原地改冻结规格与 studio-http.md
status: accepted
updated: 2026-12-11
sources:
  - docs/ARCHITECTURE.md
  - docs/specs/template-contract.md
  - docs/architecture/studio-http.md
  - docs/adr/0093-personal-site-blocks-and-project-custom-blocks.md
  - docs/adr/0099-official-block-scripts-and-workbench-preview.md
---

# ADR-0100 多变体板块元数据、目录去重与工作台逐变体缩略图/预览链路

- 状态：已接受（2026-12-11，B3 多变体全链路补齐批）
- 影响：`packages/templates`、`apps/studio/src/server`、`apps/studio/src/ui`、`tests/unit/templates/`、`tests/unit/studio/`、`docs/ARCHITECTURE.md`

## 1. 背景

在 [ADR-0099](0099-official-block-scripts-and-workbench-preview.md) 打通板块级双色缩略图字段（`D-299`）与单块预览路由（`D-300`）之后，当风格族内单个板块开始正式承接多个 `variants[]` 时，仍存在五处链路断口：

1. **变体级说明与预览元数据缺口**：`VariantSchema` 与 `ProjectVariantSchema` 仅有 `id` / `name` / `files` / `paramsSchema`，缺少变体级多语言说明 `description` 与变体专属 `preview`（`thumbnail`、`thumbnailDark`、`thumbnailLight`、`sourceViewport`），工作台与清单校验无法表达或约束变体差异。
2. **目录列表去重与成员校验风险**：`loadProductionFamilyCatalog` 若直接按组合引用的每个变体产出卡片，会在多变体被组合引用时造成板块库重复出卡；同时仍需保证每个被引用的 `ref.variantId` 及其 `paramsSchema` 都经过校验。
3. **缩略图路由缺 `?variant=` 与首变体兜底**：`GET /api/blocks/thumb/:familyId/:blockId/:version` 原先未接收 `?variant=`，对多变体板块调用 `loadBlock`/`loadProjectBlock` 时可能触发 `variant-ambiguous`，且未能优先解析 `variant.preview`（如 `variants/<variantId>/thumb-{dark,light}.webp`）；`block-preview.ts` 在 `origin=project` 分支省略 `?variant=` 时也缺少与 `origin=official` 一致的首变体默认回退。
4. **工作台界面缓存与呈现未按变体隔离**：`BlockThumbRequest`、`buildBlockThumbPath`、`blockThumbCacheKey` 与 `BlockThumbImage` 未携带 `variantId`，导致切换变体后缩略图命中旧缓存；大纲、检查器、块库与预览弹窗也未呈现本地化变体名称与变体说明。
5. **B3 工作树硬边界**：本轮在独立并行工作树内施工，冻结文档 [模板契约](../specs/template-contract.md) 与 [Studio HTTP 接口](../architecture/studio-http.md) 不在工作树内原地修改。

## 2. 决策

### D-301 · 多变体板块元数据、目录去重与 Studio 逐变体缩略图/预览全链路

1. **清单 Schema 扩展与路径安全/碰撞校验（`packages/templates`）**：
   - 在 `packages/templates/src/block-manifest.ts` 的 `VariantSchema` 与 `packages/templates/src/project-block-load.ts` 的 `ProjectVariantSchema` 中新增可选 `description?: Localized`（`zNonEmptyLocalized.optional()`）与可选 `preview?: BlockPreview`（`{ thumbnail?, thumbnailDark?, thumbnailLight?, sourceViewport? }.strict().optional()`），其中 `BlockPreviewSchema` 与 `validatePreviewResources` 作为包内共享实现保持在包内导出，不改变 `packages/templates/src/index.ts` 对外值导出快照，单变体既有清单 100% 向下兼容。
   - 更新 `validateBlockManifestStructure`：将 `manifest.preview`、每个 `variant.preview` 与 `variant.files` 中的相对路径统一纳入大小写碰撞校验（违规报 `field: 'preview'`, `reason: 'case-collision'`），同时允许变体间或与根级 `files` 复用同一相对路径（当字节与 SHA-256 一致时）。
   - 在 `packages/templates/src/block-load.ts`（`readBlockBundles`）与 `packages/templates/src/project-block-load.ts` 中调用 `validatePreviewResources`：对 `manifest.preview` 与全部 `variants[].preview` 的 `thumbnail` / `thumbnailDark` / `thumbnailLight` 执行 `validateRelativePath`（非法报 `invalid-path`）；仅当目标路径已在磁盘存在时通过 `realpath` + `isWithinRoot` 核验其为块目录内的普通文件（`not-file` / `escape`），允许尚未截屏的可选缩略图路径暂时缺席。
2. **目录逐变体校验与库列表去重（`packages/templates/src/production-catalog.ts`）**：
   - `loadProductionFamilyCatalog` 对组合配方声明的每个 `ref.variantId` 均执行 `loadBlock` 与 `paramsSchema` 校验（按 `${blockId}@${version}@${variantId}` 去重校验），并将对外发布的 `blocks[]` 列表按 `${blockId}@${version}` 去重，避免多变体板块在块库生成重复卡片；`/api/blocks` 保持返回完整 `BlockManifest`（包含 `variants[].description` 与 `variants[].preview`）。
3. **Studio 服务端 `?variant=` 缩略图解析与项目块预览首变体兜底（`apps/studio/src/server`）**：
   - `routes.ts` 与 `block-thumb.ts`：`GET /api/blocks/thumb/:familyId/:blockId/:version` 新增可选查询参数 `?variant=<BlockSlug>`（非法 slug 返回 400 `usage`，未知变体返回 404 不回退默认图）；省略或为空时通过 `resolveManifestVariantId` 默认取 `manifest.variants[0]?.id`，统一覆盖 `origin=official` 与 `origin=project`。
   - `candidateThumbPaths` 按请求 `tone`（`dark` / `light`）优先查找 `variant.preview.{thumbnailDark|thumbnailLight}` 与 `variant.preview.thumbnail`（对应 `variants/<variantId>/thumb-{dark,light}.webp` 等落盘位置），未命中再依次回退到 `manifest.preview.{thumbnailDark|thumbnailLight,thumbnail}` 与根级默认 `thumb-{dark,light}.webp`。
   - `block-preview.ts` 复用 `resolveManifestVariantId`，使 `origin === 'project'` 在省略 `?variant=` 时与 `origin === 'official'` 一样默认解析为 `variants[0]?.id`。
4. **Studio 界面逐变体缩略图缓存、计数提示与本地化切换（`apps/studio/src/ui`）**：
   - `data/types.ts`、`data/client.ts`、`features/page-editor/block-thumb-cache.ts` 与 `BlockThumbImage.tsx` 为 `BlockThumbRequest`、`buildBlockThumbPath`、`blockThumbCacheKey`、`client.blockThumb` 及 `<BlockThumbImage>` 增加可选 `variantId?: string`（拼接 `?variant=` 查询参数并输出 `data-variant`），确保多变体缩略图按变体独立请求与缓存。
   - `block-editor-model.ts` 为 `BlockVariantView` 补充 `'description' | 'preview'`；`BlockInspector.tsx` 使用 `pickLocalizedText` 展示当前变体说明并在多变体且具 `variant.preview` 时展示变体缩略图；`BlockEditorView.tsx` 在大纲列表将 `block.variantId` 映射为本地化 `variant.name`、在多变体卡片（`variants.length > 1`）展示变体数量徽标并在预览弹窗渲染变体说明与缩略图；`features/page-editor/BlockLibrary.tsx` 同步按选中 `variantId` 渲染 `<BlockThumbImage>` 与本地化变体说明。
5. **契约正文与冻结边界说明**：
   - 依据 B3 并行工作树硬边界约束，[模板契约](../specs/template-contract.md) 与 [Studio HTTP 接口](../architecture/studio-http.md) 未在本工作树内原地修改；本文档与 [架构总览](../ARCHITECTURE.md) §2 中的 `D-301` 作为设计与实现依据，待汇流主干时按需同步到对应契约正文。

## 3. 备选方案与否决理由

1. **在 `loadProductionFamilyCatalog` 中把每个变体拆成独立库卡片**：否决。同一板块的多个变体共享板块身份、输入槽位与块目录，拆成多张卡片会让用户在板块库重复挑中同一板块；应在单一板块卡片内通过变体切换器与逐变体缩略图/说明选择样式变体。
2. **缺省 `?variant=` 时继续直接报错 `variant-ambiguous`**：否决。大量既有调用与列表默认缩略图不传 `?variant=`；由服务端统一通过 `resolveManifestVariantId` 默认解析 `variants[0]?.id`，既保持单一接口兼容，又保证显式传错 `variantId` 时严格返回 404，不静默错配缩略图。
3. **在 `packages/templates/src/index.ts` 公开导出 `BlockPreviewSchema` 与 `validatePreviewResources`**：否决。`tests/unit/templates/exports.test.ts` 对 `@psb/templates` 公共导出面做了快照门禁；将辅助校验函数保持包内共享，可消除不必要公共 API 膨胀。

## 4. 契约影响与回滚

- 本 ADR 新增 `D-301` 并同步更新 [架构总览](../ARCHITECTURE.md) §2 与 [路线图](../ROADMAP.md)；已于 B3 合流 `main` 时将对应字段、校验及 `?variant=` 接口说明增补至 [模板契约](../specs/template-contract.md) §17.6 与 [Studio HTTP 接口](../architecture/studio-http.md)。
- 对既有单变体 `BlockManifest` / `ProjectBlockManifest`、`?variant=` 缺省请求及无 `variant.preview` 的板块保持 100% 向下兼容。
- 回滚：移除 `VariantSchema` / `ProjectVariantSchema` 上的 `description` / `preview`、`loadProductionFamilyCatalog` 的 `${blockId}@${version}` 去重逻辑、`block-thumb.ts`/`block-preview.ts` 的 `?variant=` 与首变体兜底、以及 Studio UI 的 `variantId` 透传与缓存键扩展，即可恢复至仅板块级 `preview` 与单一卡片预览行为。
