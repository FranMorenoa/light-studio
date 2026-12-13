---
title: ADR-0104 无损 90° 旋转、构图焦点、双色氛围渐变、双格式自适应与公开站灯箱架构
summary: 登记 D-305：落实 11111 五项架构决策——默认 AVIF+WebP 双格式响应图、图像旋正后上下双色柔和渐变氛围底、板块 clickAction='lightbox' 叠加站点 settings.defaultLightbox 默认便捷开关、跟随照片全局生效的原片只读无损 90° 顺时针旋转与归一化构图焦点 focalPoint，打通媒体派生与 Studio 服务端读写接口
status: accepted
updated: 2026-12-13
sources:
  - docs/ARCHITECTURE.md
  - docs/specs/data-model.md
  - docs/specs/build-output.md
  - docs/architecture/studio-http.md
  - docs/adr/0095-stage4-data-model-and-bindings.md
  - docs/adr/0098-heic-and-raw-lightweight-import.md
  - docs/adr/0102-photo-culling-and-image-protection.md
---

# ADR-0104 无损 90° 旋转、构图焦点、双色氛围渐变、双格式自适应与公开站灯箱架构

- 状态：已接受（2026-12-13，阶段 D1 串行底座 + D2-A / D2-B 双线并行共同援引）
- 影响：`packages/core-schema`、`packages/media`、`packages/templates`、`packages/compose`、`packages/site-runtime`、`packages/skill-cli`、`apps/studio`、`tests/`

## 1. 背景

在完成 597 块官方个人站板块、13 种图像与相机 RAW 轻量导入（[ADR-0098](0098-heic-and-raw-lightweight-import.md)）以及专业看片选片与无损水印防盗体系（[ADR-0102](0102-photo-culling-and-image-protection.md)）后，摄影师在日常选片修整与公开站画廊浏览中仍面临四类高频痛点：

1. **原片方向微调与局部裁切构图不可控**：部分扫描胶片、俯拍静物或相机重力传感器误判的照片需要顺时针 `90° / 180° / 270°` 摆正；竖图或人像进入横幅封面画框（`object-fit: cover`）时默认居中容易切掉人物眉眼或视觉主体，且任何调整绝对不能破坏 `assets/originals/` 原片字节或令水印/EXIF 画廊底框跟着横躺。
2. **灯箱与留白画框缺乏随图氛围过渡**：深浅纯色背景在大幅横竖作品切换时对比生硬，需要提取照片自身上下半区的柔和真实平均色构成渐变氛围底。
3. **响应式图片双格式与公开站全屏灯箱便捷开启**：构建产物已默认具备 `AVIF + WebP` 双格式档位，公开站板块与灯箱需统一按 `<picture>` 双格式自适应输出，并在板块级 `clickAction: 'lightbox'` 之外提供站点级一键默认开启灯箱的便捷开关 `settings.defaultLightbox`。
4. **并行工程零冲突推进**：上述能力横跨底层契约、媒体引擎、Studio 工作台交互（`D2-A`）与静态站点构建/灯箱运行时（`D2-B`），需由串行前置阶段 `D1` 一次性冻结契约与服务端通道并统一登记本 ADR。

## 2. 决策（D-305 · `11111` 五项拍板）

1. **默认 `AVIF + WebP` 双格式响应式输出（拍板项 1 = `1`）**：
   - 维持 `@psb/media` 与 [构建产物规格](../specs/build-output.md) §7 默认生成 `avif` + `webp` 双格式、至多 4 档宽度的策略（`legacyJpeg` 维持显式可选，不默认生成冗余 JPEG）；
   - 公开站板块与灯箱大图统一优先提供高压缩比 `image/avif` `<source>` 并由 `image/webp` 与默认 `<img>` 承接；`BlockRenderItem` 与 `ComposedImage` 预留 `fullImage` 高清档位地址供公开站灯箱按需加载。

2. **图像旋正后上下双色柔和渐变氛围底（拍板项 2 = `1`）**：
   - `AssetSchema` 新增可选字段 `ambientColors?: { top: '#rrggbb', bottom: '#rrggbb' }`（6 位小写十六进制色值，`.strict()`）；
   - `@psb/media` 新增 `extractAmbientColors(absPath, { rotation })`，复用覆盖普通图像、`HEIC` 与 8 种相机 `RAW` 的安全解码通道，在完成原片 EXIF `Orientation` 摆正与用户 `rotation` 旋转后，缩放至 `16×16` `srgb` 网格（透明通道混合中性灰底），分别计算上半区与下半区像素的柔和真实平均色（适度收敛过曝极亮/死黑与极端高饱和边缘）；
   - 在桌面导入、自托管分片上传、`psb init --assets`、保护重绘及旋转角度变更时自动提取或更新 `ambientColors`，提取异常时优雅降级不阻断主流程。

3. **板块级 `clickAction: 'lightbox'` 叠加站点级 `settings.defaultLightbox` 便捷开关（拍板项 3 = `1`）**：
   - `SettingsSchema`（`packages/core-schema/src/project.ts`）新增可选字段 `defaultLightbox?: boolean`（缺省等效 `false`）；
   - 优先级规则：板块实例显式配置 `clickAction`（`'lightbox' | 'work-detail' | 'link' | 'none'`）时严格按实例配置生效；板块实例未显式配置且未绑定整块跳转链接时，若 `project.settings.defaultLightbox === true`，公开站默认启用点击放大全屏灯箱；
   - 公开站灯箱外置 `.css` 与 `.mjs` 严格遵守 `script-src 'self'`、零内联 `<script>`、零内联事件属性与零外网请求 CSP 红线。

4. **原片 100% 只读的无损 `90°` 旋转与构图焦点跟随 `Asset` 全局生效（拍板项 4 = `1`）**：
   - `AssetSchema`（`packages/core-schema/src/asset.ts`）新增可选字段：
     - `rotation?: 0 | 90 | 180 | 270`（顺时针旋转角度，缺省等效 `0`）；
     - `focalPoint?: { x: number, y: number }`（归一化构图焦点坐标 `0..1`，`.strict()`，缺省等效 `{ x: 0.5, y: 0.5 }`）；
   - `@psb/core-schema` 导出纯函数 `effectiveAssetDimensions`（`90°` / `270°` 时宽高互换）、`normalizeFocalPoint`（越界安全收敛并保留最多 4 位小数，缺省 `{ x: 0.5, y: 0.5 }`）与 `isDefaultFocalPoint`；
   - **派生合成顺序铁律**：严禁修改 `assets/originals/` 内任何字节。`@psb/media` 的 `renderVariants` 先按原片 EXIF `Orientation` 摆正，再顺时针旋转 `rotation` 度，**旋转完成后**再按有效宽高缩放并叠加边角水印与非 GPS 相机参数画廊底框（确保水印与底框永远端正处于旋转后画面的正下方与指定角落）；
   - **侧车摘要与复位重绘**：`variantParamsDigest`、`protectionParamsDigest` 与 `inspectVariant` 纳入 `rotation`。当 `rotation !== 0` 或启用了 `protection` 时写入 `.psb-digest` 侧车；当曾旋转过的照片改回 `rotation: 0`（且无其他保护）时，`ensureProjectProtectedVariants` 与单张保存重绘均通过 `.psb-digest` 识别参数变化，重绘恢复 `0°` 派生图、清理过期宽度档文件并移除侧车。

5. **串行底座 + 双线并行架构（拍板项 5 = `1`）与 Studio 服务端读写契约**：
   - `GET /api/state`、`GET /api/content/asset/:id` 与 `GET /api/library` 统一透出 `rotation`（默认 `0`）、`rawWidth` / `rawHeight`（原片未手动旋转宽高）、旋正后的顶层有效 `width` / `height`（使横幅/竖幅/方图筛选器与卡片比例自动准确归类）、可选 `focalPoint` / `ambientColors`，以及 `project.settings.defaultLightbox`（默认 `false`）；
   - `POST /api/save` 的 `kind: 'asset'` 新增支持受控字段 `rotation` 与 `focalPoint`（支持传 `null` 清除恢复默认居中），当 `rotation` 变更时在写锁内同步重算 `ambientColors` 并立即重绘该单张素材的 `assets/public/<sha256>/` 派生图；`kind: 'project'` 支持持久化 `settings.defaultLightbox`；`kind: 'work'` 保持对组照 `members`、`coverAssetId`、`sceneNotes` 的原子持久化；
   - `GET /api/asset/:id/image?width=`：命中含 `.psb-digest`（有保护或 `rotation !== 0`）的派生档时返回 `Cache-Control: private, no-cache` 与内容哈希 `ETag`；若缺少对应 `assets/public` 档位且 `asset.rotation !== 0`（含普通 JPEG/PNG/WebP），必须实时按 `rotation` 旋正渲染临时 WebP 并附 `private, no-cache` 返回，绝不直接回退未旋转原片字节；
   - 维持 [诊断码规格](../specs/diagnostics.md) **62 条冻结诊断码** 一字不变。

## 3. 备选方案与否决理由

1. **直接旋转改写 `assets/originals/` 原片文件**：否决。违反本仓「原片不可变、按原始字节 `sha256` 内容寻址判重」的核心不变量，且有损重编码会造成画质劣化与指纹失效。
2. **仅在前端/公开站用 CSS `transform: rotate(90deg)` 旋转 `<img>` 而不重绘派生图**：否决。CSS 旋转会导致响应式 `srcset` 宽度档错配、瀑布流排版盒子宽高失真，且已合成在派生图上的水印与 EXIF 底框会跟着横躺倒置。
3. **在板块绑定 `itemOverrides` 而非 `Asset` 上存储旋转与焦点**：否决。照片方向摆正与主体视觉焦点属于照片固有属性，一处修整应在全站所有引用（单作、组照、合集、不同板块）一致生效，避免用户重复调整。

## 4. 契约影响与回滚

- 本 ADR 登记 `D-305`，授权更新 [数据模型](../specs/data-model.md)（及英文镜像 [`data-model.en.md`](../specs/data-model.en.md)）与 [Studio HTTP 接口](../architecture/studio-http.md)。所有新增字段均为可选（`optional`），既有 `v1` / `v2` 站点无需任何迁移即可 100% 兼容读取。
- 回滚：还原 `ADR-0104` 及受影响规格段落，移除 `@psb/core-schema`、`@psb/media`、`@psb/skill-cli` 与 `apps/studio` 中对 `rotation`、`focalPoint`、`ambientColors`、`defaultLightbox` 的可选扩展即可无损退回基线 `1741ff72`。
