---
title: ADR-0094 阶段四底层渲染水管修复、exifr 准入与老照片 EXIF 补扫
summary: 登记 D-283～D-285：准入 exifr@7.1.3 与 GPS 隐私脱敏、打通 params 静态注入/多档响应图/装饰图与完整元数据投影、以及老照片一键补扫 EXIF 服务端接口；后续阶段 2 原规划 ADR 顺延为 ADR-0095/0096/0097
status: accepted
updated: 2026-12-08
sources:
  - docs/dev/toolchain.md
  - docs/ARCHITECTURE.md
  - docs/architecture/studio-http.md
  - docs/specs/data-model.md
  - docs/specs/build-output.md
---

# ADR-0094 阶段四底层渲染水管修复、exifr 准入与老照片 EXIF 补扫

- 状态：已接受（2026-12-08，阶段四 · 阶段 1 实施中）
- 影响：`packages/media`、`packages/core-schema`、`packages/compose`、`packages/templates`、`packages/site-runtime`、`apps/studio`（服务端与本机 HTTP 契约）、`docs/dev/toolchain.md`
- 顺延说明：原规划中阶段 2 使用的三份 ADR 编号顺延为 **ADR-0095 / ADR-0096 / ADR-0097**。

## 1. 背景

在进入阶段四（工作台与桌面界面重构，[规划](../dev/ui-desktop-redesign-plan.md)）前的底层基线排查中，发现渲染链与照片元数据链路存在四处关键断点：

1. **导入写入死值且缺 EXIF 提取器**：`apps/studio/src/server/import.ts` 导入照片时将 `exif` 与 `params` 写死为 `null` 和 `[]`，仓库内尚无 EXIF 标签解析库，老照片也缺少补扫相机参数的服务端接口；同时必须严守 M08-R05「位置坐标不出表」与默认隐私脱敏原则（GPS 经纬度绝不写入公开输出）。
2. **`params` 静态链与 `srcset` / 装饰图断裂**：
   - `packages/templates/src/block-resource-view.ts` 的 `resolveParams` 只校验 schema、未合并 `paramsSchema` 中的 `default` 值；
   - `packages/templates/src/block-render.ts` 的 `prepareBlockMarkup` 未接收 `params`，也未向块根注入受控 CSS 自定义属性与 `data-psb-param-*` 属性；
   - `packages/site-runtime/src/blocks.ts` 的 `renderBlock` 只取首档图作为 `src`（未输出多档 `srcset` / `sizes` 与 `width` / `height`），且显式丢弃 `contract.role === 'decoration'` 的装饰图片。
3. **已有实体元数据在构建链与 Studio 投影层被丢弃**：`ComposedImage` 与 `ResolvedBlockWork` 丢弃了 `Asset.text`、`Asset.exif`、`Asset.params` 与 `SeriesWork.sceneNotes`；Studio 的 `AssetSummary` 与 `LibraryAsset` 也未投影 `importedAt`、`text`、`exif`、`params`。

## 2. 决策

### D-283 · 准入 `exifr@7.1.3` 与 EXIF 隐私脱敏原则

在 `packages/media` 精确锁定引入 `exifr@7.1.3`（遵守 `.npmrc` 的 `save-exact=true`），按 [工具链文档](../dev/toolchain.md) §6「依赖准入六问」逐条审查如下：

1. **能不能用 Node 内置？**
   不能。Node 24 标准库没有 TIFF IFD / EXIF 标签解析与数值解码能力；现有 `sharp@0.35.5` 仅在 `metadata().exif` 暴露未经解析的原始 EXIF 二进制块，无法跨 JPEG / PNG / WebP / TIFF / HEIC 统一抽取机身、镜头、焦距、光圈、快门、ISO 与拍摄时间。
2. **它进产物吗？**
   不进访客静态站点产物（`dist/`）；仅作为纯 Node 内核包 `@psb/media` 的运行时依赖进入本机 Studio 服务端与桌面内核包（`apps/desktop` 打包的 `server.mjs`），不进入 `apps/studio` 浏览器前端 bundle。
3. **许可证？**
   `MIT`（与本仓兼容，无商用付费或传染性风险）。
4. **还在维护吗？**
   最近一次 npm 发布为 `2023-08-03`（`7.1.3`，超过 12 个月，单维护者 `Mike Kovarik`）。准入理由：EXIF 2.3x 基础相机参数段结构长期稳定，无高频率上游格式变动需求；`exifr@7.1.3` **零传递依赖**、纯 JS 无原生二进制编译风险；且全部调用封装在 `packages/media/src/exif.ts` 单点函数 `extractImageExif` 之内，若未来出现问题可低成本整模块替换，不影响上层接口。
5. **是纯 ESM 吗？**
   `exifr@7.1.3` 随包提供标准 ESM 产物 `./dist/full.esm.mjs`（`module` 字段）与 UMD/CJS 入口 `./dist/full.umd.js`（`main` 字段）及完整 `index.d.ts`。因上游 `package.json` 未声明 `"type": "module"` 与 `"exports"`，Node 24 原生 ESM 通过 `import exifr from 'exifr'` 默认导入兼容解析并调用 `exifr.parse`（已实测通过），`esbuild` / Vite 可消费其 ESM 入口；且仅限纯 Node 内核包使用，不进入前端浏览器构建。
6. **有没有更小的替代？**
   `exifr` 零传递依赖、支持按段按需开启/关闭解析器（本实现仅开启 `ifd0` 与 `exif` 段，**不传 `tiff: true`** 以免强制激活全部 TIFF 子块，并显式关闭 `gps` / `xmp` / `icc` / `iptc` / `jfif` / `ihdr` / `interop` / `makerNote` / `userComment`），并原生覆盖本项目 `Asset.mime` 全部受支持格式（JPEG / PNG / TIFF / HEIC；WebP 兜底从 `sharp` 元数据提取 `Exif\0\0` 后的纯 TIFF 字节交 `exifr` 解析），比手写数百行 TIFF IFD 与跨容器解析器更小更可靠。

**隐私脱敏与容错原则**：

- **GPS 强制不出表**：解析时直接关闭 `gps: false`，写入与投影始终强制 `Asset.exif.location = null`，`ParamItem[]` 与公开渲染产物绝不写入、透传或渲染任何 GPS 经纬度。
- **单点容错不阻断导入**：`extractImageExif` 捕获全部读取或坏 EXIF 头部异常，安全返回全空摘要（`readOk: false`、`location: null`）与空 `params: []`，绝不因无 EXIF 或坏 EXIF 导致图片导入失败；仅含 GPS 信息的图片不计入有效相机参数，`readOk` 保持 `false`。
- **派生图去元信息**：`sharp` 生成的 `assets/public/` 与 `dist/` 派生图维持默认不复制原图 EXIF 的行为，避免原片隐私标签泄漏到公开产物。

### D-284 · 渲染水管修复与完整元数据投影

1. **`params` 默认值合并与静态安全注入**：
   - `packages/templates/src/block-resource-view.ts` 的 `resolveParams` 在 `validateParamsValue` 校验通过后，递归合并 `variant.paramsSchema` 中的 `default` 值（显式传入值优先，保留 `false`、`0`、`""`、`null`）。
   - `packages/templates/src/block-render.ts` 的 `prepareBlockMarkup` 新增可选 `params` 入参：将顶层标量参数安全注入带 `data-psb-root` 标记的块根元素，同时写入 `--psb-param-<key>` CSS 自定义属性（与现有 `style` 合并）和 `data-psb-param-<key>` 属性；模板 CSS 中的 `var(--psb-param-<key>)` 在 `rewriteCss` 保留为不加实例前缀的受控变量引用；最终 `style` 属性经 `rewriteCss` 校验并计入 `styleHashes`，与页面 CSP `style-src-attr 'unsafe-hashes' ...` 完全兼容。字符串值经安全校验与引号转义，拒绝控制字符、`url(...)` 等注入。
   - `packages/site-runtime/src/blocks.ts` 的 `renderBlock` 调用 `prepareBlockMarkup` 时传入 `block.params`。
2. **多档响应图、尺寸属性与装饰图放行**：
   - `packages/site-runtime/src/blocks.ts` 使用已规划派生档位为图片生成按宽度升序排列并去重的 `variants` 与 `srcset` / `sizes`（多档时注入，单档保持单图 `src`），并传递 `width` / `height`；`renderBlock` 将页面实际引用到的所有派生档路径完整收入返回结果的 `imagePaths`。
   - `packages/templates/src/block-render.ts` 保持对模板 HTML 手写 `srcset` 的拦截，仅由安全渲染层基于 `item.variants` 校验白名单后注入受控 `srcset` / `sizes` / `width` / `height` 并登记 `usedUrls`，不放行任何未校验或外部 URL。
   - `packages/site-runtime/src/blocks.ts` 不再过滤 `contract.role === 'decoration'` 的绑定图片（`compose/resolve-blocks.ts` 继续保留装饰槽为空不报错的原有规则）。
3. **向后兼容的完整元数据投影**：
   - `ComposedImage`（`packages/core-schema/src/artifacts.ts`）新增可选字段 `text?`、`exif?`、`params?`；`ResolvedBlockWork`（`packages/core-schema/src/block-artifacts.ts`）新增可选字段 `sceneNotes?`；`BlockRenderItem`（`packages/templates/src/block-render.ts`）同步扩展可选字段并由 `compose` 与 `site-runtime` 安全投影（`exif.location` 强制 `null`，受 `project.settings.params.enabled` 控制；组照仅投影本次展开成员的 `sceneNotes`）。
   - Studio 只读投影 `AssetSummary`（`apps/studio/src/server/state.ts`）与 `LibraryAsset`（`apps/studio/src/server/content.ts`）补全带出 `importedAt`、`text`、`exif`（`location: null`）与 `params`。

### D-285 · 老照片一键补扫 EXIF 服务端接口

- 在 `docs/architecture/studio-http.md` 登记并在 `apps/studio/src/server/` 实现 `POST /api/assets/rescan-exif`（不接收多余参数，v2 写门控 + `withWriteLock`）。
- 仅对 `exif === null || exif.readOk === false` 且原图文件存在于 `assets/originals/` 的资产执行 `extractImageExif` 补扫；保留已有 `source: 'manual'` 手填参数（同 `key` 以手填为准），`location` 强制 `null`。
- 若全部资产无有效更新（`updated === 0`），零写盘、零多余 Git 提交；有更新时重写 `content/assets.json` 并通过隔离暂存（`gitCommitPathsIsolated`）提交该索引文件。

## 3. 契约影响与回滚

- 同步更新：[工具链与版本锁定](../dev/toolchain.md)、[Studio HTTP 接口](../architecture/studio-http.md)、[架构总览](../ARCHITECTURE.md)。
- 不修改任何已冻结的规格正文（`docs/specs/*.md`）与阶段 2 预留字段。
- 回滚：如出现严重回归，移除 `packages/media` 的 `exifr` 依赖及 `exif.ts`，恢复 `import.ts` / `routes.ts` / `state.ts` / `content.ts` / `compose` / `templates` / `site-runtime` 对应文件即可回到基线 `3c94008`。
