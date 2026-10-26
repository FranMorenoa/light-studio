---
title: G-12 性能预算复测记录（B-01/B-02/B-04 首次实测）
summary: 波次 3 S2 用 pnpm perf:measure 复测四个预算：B-03/B-04 达标，B-01（端到端超集）与 B-02 实测超预算且 B-01 规格口径通路不存在；另发现空项目首次导入被拒的产品缺陷
status: final
updated: 2026-10-26
sources:
  - docs/records/2026-10-18-perf-baseline.md
  - docs/specs/performance.md
  - docs/dev/wave11-deploy-brief.md
  - docs/records/2026-10-26-w11-工作树手记.md
---

# G-12 性能预算复测记录（B-01/B-02/B-04 首次实测）

> 首条基线（`2026-10-18-perf-baseline.md`）原文不改；本条是复测记录。测量机与首条同机：win32 10.0.26300，i9-14900HX（32 核）/ 32GB / Node v24.11.1 / pnpm 12.14.0。**注意：本机比 performance.md §3.1 的基准机（4 核 / 8GB）快得多——达标项在本机达标、基准机按比例放宽才作数；超标项在本机已超标，基准机只会更慢，超标结论方向可靠。**

## 1. 测量口径（相对首条基线的变化）

`pnpm perf:measure` → `tests/perf/measure.test.ts`（本轮把三个 not-measurable 落成真测量）：

- **B-01**：空项目（`psb init` 后预写 `content/assets.json = []`，见 §4 缺陷）现场合成 50 张 24MP JPEG（6000×4000 噪声，质量 70–79 档，指纹两两不同；合计 410,640,682B ≈ 8.2MB/张，符合规格「约 8MB/张」）→ 计时 `applyImport`（`apps/studio/src/server/import.ts`，与 `/api/import/apply` 同一实现）。**口径注意**：现实现导入即全量派生（D-094），本数是「原图复制 + sha256 + 元数据 + 全量派生档」的端到端超集；B-01 规格的「只含缩略图档」通路在现实现不存在。
- **B-02**：同一张 24MP JPEG 对空目录跑 `renderVariants(planVariants())`（6000 宽 → 480/960/1440/2560 四档 × webp+avif 双格式），三跑取中位。
- **B-03**：导入 50 张与构建 typical 两场景各按 50ms 采样 `process.memoryUsage().rss`，取较高值（§2 口径，首条只测了构建半边）。
- **B-04**：typical 夹具（11 原图 / 5 作品——比规格描述的「30 图」小，如实标注）派生就绪 → `build --preview` → 静态服务直出 `dist/.preview/zh-CN`（no-store）→ Playwright chromium 每次新 context 冷导航，navigationStart → DOMContentLoaded + 首屏图片 decode。
- 三跑取中位（§3.2）；导出进程内顺序执行、不做 warm-up。

## 2. 结果

| 编号 | 上限 | 实测（中位） | 三跑 | 判定 |
| --- | --- | --- | --- | --- |
| B-01 导入 50 张 | ≤90s | **184.85s**（端到端超集） | 175.99 / 184.85 / 208.70s | **超预算 205%**（口径为超集，见 §3-1） |
| B-02 单图派生 | ≤2s/张 | **3.879s/张** | 3.983 / 3.700 / 3.879s | **超预算 194%** |
| B-03 内存峰值 | ≤1GB | **610.6MB**（导入场景；构建 typical 中位 180.6MB） | 610.6 / 569.9 / 570.1MB | 达标（60%） |
| B-04 预览首屏 | ≤1.5s | **51.2ms** | 110.9 / 47.7 / 51.2ms | 达标（3%） |

信息项：check 中位 24.6ms、build 中位 169.6ms、构建 RSS 中位峰 180.6MB（首条 137.3MB，本轮含更密的采样场景）。

## 3. 超预算归因（§5.2「归因先行」）

1. **B-01 的口径缺口**：performance.md §2 明确 B-01「不含完整派生档（见 B-02）」——设计意图是导入期只出 480 缩略图档、完整派生后台/按需。现实现（`import.ts:287` 的 `writePublicVariants` 用 `planVariants` 全量档）没有缩略图-only 通路，因此 B-01 按规格**不可测**，本记录的 184.85s 是超集实测。粗归因：50 张 × B-02 全量派生（3.88s/张）≈ 194s ≈ 超集实测——端到端时间被全量派生完全支配。
2. **B-02 的编码量**：一张 24MP 源 → 4 个宽度 × 2 格式（webp+avif）= 8 次全尺寸解码-缩放-编码，单张 ~3.9s。达标需要单张 ≤2s——首查方向（不属本片）：avif 编码耗时占比、sharp 并发（pool 默认并发度是否吃满）、以及「导入即全量派生」本身是否按 §2 设计意图拆开（缩略图导入期、全量后台期——这是架构口径，处置交主会话，见手记 §3-3）。
3. 两项超标均远超 §5.1 的 110% 阻塞线——**按 §5.1 属「阻塞发布，必须修或开 ADR」**；本树不改（超出 S2 改动面），登记交主会话。

## 4. 顺带发现的产品缺陷：空项目首次导入被拒

- **现象**：`psb init` 的空项目（无 `content/assets.json`）上 `applyImport` 返回 `precondition / invalid-state / content/assets.json`（复现：init → 导入 1 张，信封原文见 w11 手记 §3-2）。新用户「init → 打开 Studio → 导入第一批照片」的主路径会直接失败。
- **根因**：`import.ts` 的 `readAssetsIndex` 对 ENOENT 给 invalid-state；而同文件 scan 侧的 `readKnownShaMap`（:179-183）对读不出按空表容忍——两端口径不一致。`project-layout.md` 把 `content/assets.json` 标为 optional（存在才有意义），缺失是合法项目状态。
- **处置**：不在本树修（超出 S2 改动面）；建议方案 = `readAssetsIndex` 对 ENOENT 返回空数组（与 scan 侧同口径）+ 补一条「空项目首次导入成功」单测。B-01 测量以预写 `[]` 绕开（零素材的空项目，测量语义不变）。
- 已有 e2e 未暴露此缺陷的原因：导入 e2e 均跑在带 `assets.json` 的典型夹具副本上。

## 5. G-12 勾选框处置

四项中两项实测超标（B-01 超集口径、B-02），**`docs/ROADMAP.md` §4.1 的 G-12 勾选框维持未勾**；是否「勾 + 注记（B-03/B-04 达标、B-01/B-02 超标在案）」属任务书 §6 预告的主会话拍板项。测量脚本已具备四项真测量能力，后续修完派生链重跑即可出对照数。
