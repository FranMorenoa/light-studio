---
title: ADR-0098 苹果 HEIC 完整解码与相机 RAW 轻量快解导入
summary: 登记 D-294～D-296：准入 libheif-js@1.23.7 解决预编译 sharp 缺 HEVC 解码器的断口、纯 TS 轻量提取 8 种主流相机 RAW 内嵌高清预览与扩展 Asset.mime 枚举，以及 HEIC/RAW EXIF 补扫、GPS 严格脱敏与全入口放行契约
status: accepted
updated: 2026-12-09
sources:
  - docs/dev/toolchain.md
  - docs/specs/data-model.md
  - docs/architecture/studio-http.md
  - docs/ARCHITECTURE.md
  - docs/adr/0094-stage4-render-plumbing-and-exifr.md
  - docs/adr/0097-self-hosted-single-admin-mode.md
---

# ADR-0098 苹果 HEIC 完整解码与相机 RAW 轻量快解导入

- 状态：已接受（2026-12-09，阶段二 · 轻量快解批）
- 影响：`packages/media`、`packages/core-schema`、`packages/skill-cli`、`apps/studio`（导入、分片上传、预览图通道与 UI 入口）、`docs/specs/data-model.md`、`docs/dev/toolchain.md`、`docs/architecture/studio-http.md`、`docs/ARCHITECTURE.md`、`pnpm-lock.yaml`

## 1. 背景

实测仓库既有环境发现两处手机与相机摄影师高频导入断点：

1. **HEIC 解码在默认预编译包里实际断链**：尽管 `data-model.md` §4 与 `AssetSchema` 已包含 `'image/heic'`，但 `sharp@0.35.5` 预编译二进制内置的 `libheif`（`heif: 1.23.5`）受 HEVC 专利约束，仅编译了 `aom`（AV1/AVIF），未包含 HEVC（`libde265`）解码器。任何 iPhone 默认拍摄的 `.heic`/`.heif` 在 `readImageMeta` 与 `renderVariants` 阶段均会在底层解码报错或无法转出派生 `webp`/`avif`。
2. **相机 RAW 原片无法直接导入**：学生摄影师日常从相机导出的 `.dng`、`.cr2`、`.cr3`、`.nef`、`.arw`、`.raf`、`.orf`、`.rw2` 被扩展名白名单与 `AssetSchema.mime` 拦截，无法直接纳入图库、读取相机参数或生成网站多档响应式派生图；同时如整包塞入完整原生 C++ LibRaw / RawTherapee 引擎会导致 Windows 安装包与容器镜像大幅膨胀并引入多平台 `.node` 原生编译维护风险。

## 2. 决策

### D-294 · 准入 `libheif-js@1.23.7` 实现跨平台 `HEIC` 完整解码

在 `packages/media` 精确锁定引入 `libheif-js@1.23.7`（遵守 `.npmrc` 的 `save-exact=true`），按 [工具链文档](../dev/toolchain.md) §6「依赖准入六问」逐条审查如下：

1. **能不能用 Node 内置？**
   不能。Node 24 标准库与预编译 `sharp@0.35.5` 均不提供 HEVC 帧内解码能力（已实测 `sharp.format.heif.input.fileSuffix` 仅含 `['.avif']`）。
2. **它进产物吗？**
   不进访客静态站点产物（`dist/`）与 `apps/studio` 浏览器前端 bundle；仅进入纯 Node 内核包 `@psb/media` 与桌面内核单文件 `apps/desktop/dist/kernel/server.mjs`（使用预内嵌 WASM 的 `libheif-js/libheif-wasm/libheif-bundle.mjs`，单包额外增加约 `2.0 MB`，不新增任何原生 `.node` 动态库或系统 PATH 依赖）。
3. **许可证？**
   `LGPL-3.0`（`package.json` 声明 `"LGPL-3.0"`，随包携带 `LICENSE`），与本仓 **AGPL-3.0** 开源主协议完全兼容，无商业独占或反开源条款。
4. **还在维护吗？**
   上游 `catdad-experiments/libheif-js` 持续随 `libheif` 更新维护，通过 GitHub Actions OIDC 于 **2026-12-07** 发布 `1.23.7`，且**零传递依赖**。
5. **是纯 ESM 吗？**
   包内 `./libheif-wasm/libheif-bundle.mjs` 直接提供标准 ESM 工厂导出（`wasm` 二进制已内嵌为静态数据并在内存实例化），不产生运行期外部路径读取竞态，在 Node 24 与 `esbuild`（`apps/desktop/scripts/build-kernel.mjs`）下均可直接加载，不引入 `.cjs` interop 负担。
6. **有没有更小的替代？**
   对比自行编译带 `libde265` 的自定义 `sharp/libvips` Windows/Linux 二进制包（需长期维护双端原生编译 CI 与 ABI 对齐）或依赖外置 `ffmpeg`（违背 C-01 开箱离线可用），`libheif-js` 是零传递依赖、双端行为逐字节一致且体积受控的最小替代。

**范围与上限约束**：
- `packages/media` 运行时依赖从 `2` 个增至 `3` 个（`sharp` + `exifr` + `libheif-js`），仍严格满足内核包 `≤ 4` 上限。
- 严格保持 `Asset.mime` 对 AVIF 的既定边界：当 ISOBMFF `ftyp` 盒主/兼容品牌表明为 `avif`/`avis`（而非 `heic`/`heix`/`hevc`/`hevx`）时，明确抛出 `MEDIA_UNSUPPORTED_FORMAT`，不得将 AVIF 误放行为 HEIC。
- `readHeicMeta` 与 `decodeHeicToRgba` 绕过自带调试日志的 `HeifDecoder` 包装层，直接经低层导出 API 读取 `ispe`/旋转后显示尺寸、解码为紧致 `RGBA` 交给 `sharp` 缩放与编码为 `webp`/`avif`/`jpeg`，并在 `finally` 释放所有 `handle`/`image`/`ctx`。

### D-295 · 相机 RAW 轻量快解策略与 `Asset.mime` 扩展

采用**零新增第三方依赖**的纯 TypeScript 容器解析实现（`packages/media/src/raw.ts`），对主流相机的 RAW 底片走「原片保真留档 + 内嵌高清预览快速派生」轻量路径：

1. **受支持相机 RAW 格式与 `Asset.mime` 扩充（8 → 共 13 种）**：
   - `'dng'` → `'image/x-adobe-dng'`（`.dng`）
   - `'cr2'` → `'image/x-canon-cr2'`（`.cr2`）
   - `'cr3'` → `'image/x-canon-cr3'`（`.cr3`）
   - `'nef'` → `'image/x-nikon-nef'`（`.nef`）
   - `'arw'` → `'image/x-sony-arw'`（`.arw`）
   - `'raf'` → `'image/x-fuji-raf'`（`.raf`）
   - `'orf'` → `'image/x-olympus-orf'`（`.orf`）
   - `'rw2'` → `'image/x-panasonic-rw2'`（`.rw2`）
2. **容器识别安全护栏**：
   - 仅当文件魔数或 TIFF IFD 结构确认为 RAW（如 `FUJIFILMCCD-RAW `、`ftyp/crx `、`IIRO`/`IIRS`/`MMOR`、`IIU\0`、`II*\0`+`CR\x02\x00`、带 `0xC612` `DNGVersion`、或带 CFA `PhotometricInterpretation` `32803`/`34892` 或 RAW `Compression` `32767`/`34713` 结合 `.nef`/`.arw`）时判定为对应 RAW。
   - **普通 RGB/灰度 TIFF 严禁误判**：即便携带相机厂商（如 `SONY`/`NIKON`）的普通 `.tif`/`.tiff` 也必须继续判定为 `'tiff'` 并交由 `sharp` 完整解码。
3. **高清内嵌预览提取与方向一致性**：
   - 导入阶段仍将**原始 RAW 文件完整字节**按内容寻址写入 `assets/originals/<sha256>.<ext>`，确保跨设备迁移、SHA-256 秒传去重与未来重导出不丢失原始底片。
   - 派生阶段从容器中安全扫描所有候选内嵌 JPEG（例如 `CR3` `PRVW`/`moov` `mdat` 帧、`RAF` offset `84`/`88`、TIFF 系 `SubIFDs`/`0x0201`+`0x0202`/`0x002E` `JpgFromRaw` 与有界段扫描），经 `sharp` 校验合法性并挑选像素分辨率最大（平局选字节数最大）的一幅作为像素源生成 `assets/public/<sha256>/<w>.webp|avif`。无任何合法内嵌 JPEG 预览时抛出 `MEDIA_DECODE_FAILED`。
   - 结合外层容器 EXIF `Orientation` 与内嵌预览 JPEG 自身 `Orientation`（非 `1` 时优先使用预览方向，否则采用外层容器方向，完整覆盖 `1..8`）计算 `width`/`height` 并与 `renderVariants` 渲染旋转保持完全一致。
   - `renderVariants` 对同一张图的 HEIC RGBA 解码或 RAW 预览提取采用每轮惰性单次缓存（全缓存命中时零读取、零解码），一次提取复用到当前图片的全部宽度与输出格式。

### D-296 · EXIF 脱敏、预览回退与全入口放行

1. **隐私与 EXIF 抽取铁律延续**：
   - `extractImageExif` 维持 `gps: false`、`location: null`（[ADR-0094](0094-stage4-render-plumbing-and-exifr.md) / `D-283`）；对 `CR3` 仅抽取 `CMT1`（IFD0）与 `CMT2`（ExifIFD）及内嵌预览 JPEG，**显式跳过 `CMT4`（GPS 盒）**；对非标准 TIFF 头（`ORF`/`RW2`）提供归一化 TIFF 头部副本供 `exifr` 解析。
   - `renderVariants` 绝不调用 `.withMetadata()`，保证全部公开派生图不含原片 EXIF/GPS。
2. **全端入口同步开放**：
   - 桌面目录扫描与导入（`apps/studio/src/server/import.ts`）、自托管 3 步断点分片上传（`apps/studio/src/server/upload.ts` 及前端 `ImportPage.tsx` `EXT_TO_MIME`/`<input accept>`）与命令行建站 `psb init --assets` / `.gitattributes`（`packages/skill-cli/src/commands/init.ts` 及 `apps/studio/src/server/server-init.ts`）统一支持 `jpeg`/`png`/`webp`/`tiff`/`heic` 与全部 8 种 RAW。
   - **不可直渲原件按需 WebP 回退**：Studio `readAssetImage` 当 `assets/public/<sha>/` 尚无合适派生档且 `asset.mime` 为浏览器不直接支持展示的格式（`image/heic`、`image/tiff`、`image/x-*` RAW）时，现场用 `renderVariants` 生成对应宽度的临时 `webp` 字节流响应界面；普通 JPEG/PNG/WebP 维持原有回退原件行为。
   - **非原生上传预览防破图**：浏览器 `ImportPage` 仅对 `image/jpeg`/`image/png`/`image/webp` 创建 `URL.createObjectURL`；HEIC/TIFF/RAW 在上传队列缩略位显示格式徽标，不触发破图加载失败。
   - **损坏密文拦截**：自托管 `/api/upload/:uploadId/commit` 对非原生格式除检查 `readImageMeta` 外确保能实际解码或提取合法预览像素，损坏 HEVC 码流或无预览 RAW 同样返回 `precondition / invalid-image` 并清理分片临时目录。

## 3. 契约影响与回滚

- 同步更新：[数据模型](../specs/data-model.md) §13、[工具链与版本锁定](../dev/toolchain.md) §4.2/§6.2、[Studio HTTP 接口](../architecture/studio-http.md) §6、[架构总览](../ARCHITECTURE.md) §2/§13。
- 不修改 [数据模型](../specs/data-model.md) §4 原文（以末尾 §13 增补形式扩展 `Asset.mime`）；不改变既有 JPEG/PNG/WebP/TIFF 读盘与派生行为；AVIF 仍明确不支持；所有既有 `ExifSummary.location === null` 不变量维持不变。
- 回滚：移除 `packages/media` 的 `libheif-js` 依赖及 `src/heic.ts`、`src/raw.ts`、`src/heif-bundle.d.ts`，恢复 `AssetSchema.mime` 5 项枚举及导入/上传/CLI/UI 对应白名单即可回到提交 `28c68798`。
