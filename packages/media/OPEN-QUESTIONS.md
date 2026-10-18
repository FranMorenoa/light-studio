# media 待拍板项（分支 feat/c-media）

- 记录时间：2026-10-17
- 状态：实现与 44 个媒体单测已完成，`typecheck` / `lint` / `format:check` / `test` 全绿；`deps:check` 被既有门禁误伤；分支**未提交**。
- 本文件用途：把当前待拍板项固定下来。**收到拍板前，以下 1–5 均不实施**，代码、配置、依赖与提交状态都不动。
- 后续（2026-10-18 汇流后更新）：第 1、2 项随门禁修复与分支合入已解决；第 3、4、5 项已由 `ADR-0009` 裁定（D-045 / D-051）；与 `core-schema` 相关的描述按该批落地更新。**本文件保留作历史记录，现行结论以 ADR 为准**。
- 完整记录见 `docs/records/2026-10-18-worktree-integration.md`。

## 1. 包边界门禁误伤（阻塞 `pnpm check` 与提交）

- 现象：`pnpm deps:check` 报 20 条 `no-relative-path-out-of-workspace`，全部是 `packages/media/src/` 内部 `./x.js` 相对导入。
- 证据：规则在 `packages/.dependency-cruiser.js:112-119`，`dependencyTypes:['local']` 命中所有相对导入、`to.path` 未排除同包；A（core-schema）与 B（i18n/ui-tokens）撞同一条，见 `_handoff/A.md` / `_handoff/B.md`。
- 当前取舍：不自修（任务书禁止改根配置），也不把 media 压成单文件绕过（同 A、B 的判断）；停手等待统一修。
- 候选：
  - A：F / 主理人统一修该规则（A.md 的 `$1/$2` 版本，建议）——一处修复解锁 A/B/C/D/E。
  - B：显式授权 C 改 `packages/.dependency-cruiser.js` 这一条。
  - C：允许把 media 压成单文件（不推荐，藏缺陷）。
- 影响：修好前本分支无法跑满 `pnpm check`，也就无法按「每片全绿」提交。

## 2. 是否授权「先提交、门禁修复后复验」

- 现状：除 `deps:check` 外四步全绿；工作区未提交（5 个计划切片见 `_handoff/C.md`）。
- 候选：
  - A：等门禁修好再提交（建议，与 A/B 的等待口径一致）。
  - B：授权先提交 5 个切片，门禁修好后补复验。
- 影响：决定本分支现在是否产生提交；若选 B，提交后 `pnpm check` 仍会红一段窗口期。

## 3. 4 档口径

- 契约原文：`docs/specs/build-output.md:251` 写固定 `480/960/1440/2160` **外加**原尺寸档（`min(原宽, maxWidth=2560)`）= 5 候选；同文 `:256` 又写「每张图最多 4 档 × 2 格式」；D-033 为 4 档且 ≤2560。
- 已实现（解释 A，`packages/media/src/variants.ts`）：`cap = min(原宽, maxWidth ?? 2560, 2560)`；`cap > 2160` 时舍 2160 → `[480, 960, 1440, cap]`；否则 `[固定档中 < cap 的档] + cap`，去重升序、不放大。
- 实例：3000 → `[480,960,1440,2560]`；1200 → `[480,960,1200]`；400 → `[400]`；`maxWidth:1600` → `[480,960,1440,1600]`；2160 → `[480,960,1440,2160]`。
- 候选：
  - A：维持解释 A（建议，满足 ≤4 档、≤2560、不放大三条）。
  - B：「固定 4 档 + 额外原尺寸档」（需先开 ADR 改 `:256` 的 4 档上限，属改冻结契约）。
- 影响：`planVariants` 与 `tests/unit/media/variants.test.ts`；若改口径需同步实现、测试与 `_handoff/C.md`。

## 4. 失败模型

- 契约原文：`docs/architecture/packages.md` 的 `renderVariants` 返回 `Promise<Result<AssetArtifact>>`；`Diagnostic` / `Severity` 等形状归 core-schema（G1），但**本包当时没有任何可导入的实现**（core-schema 尚未落地，现已落地并接上源码解析，D-060）；`docs/specs/diagnostics.md` 没有媒体解码/编码失败的 code。
- 已实现：`MediaError` 异常 + `MEDIA_*` 码（invalidInput / missingFile / ioFailed / unsupportedFormat / decodeFailed / encodeFailed / aborted），JSDoc 注明与契约的偏差及迁移路径。
- 裁定（`ADR-0009` D-051）：**维持异常模型**，无诊断 code 的失败不走 `Result`；等 `diagnostics.md` 后续真的加出媒体失败 code，再按那批 ADR 改签名。不伪造 code，也不在 `media` 里自造一份 `Result`。
- 影响：公共 API 返回值与错误处理约定，以及上层 compose / checks 的调用方式。

## 5. 编码参数与延后项

- 已实现：`formats.ts` 的 `VARIANT_ENCODINGS` —— webp `quality:82, effort:4`；avif `quality:55, effort:4`；jpeg `quality:82, mozjpeg:true, progressive:true`；`VARIANT_ENCODER_VERSION = 1`。
- 契约未写具体质量值，以上属技术默认；avif 55 未做视觉抽检。
- 未做：EXIF 摘要（任务只批 sharp、未装 exifr）；worker_threads / utilityProcess 双实现（当前是进程内并发闸门，`MediaWorkerPool` 接口已预留）。
- 候选：
  - A：接受当前默认值，EXIF 摘要与 worker 双实现延后（建议，接口与常量表已集中）。
  - B：现在调整质量参数，或补 EXIF / worker 实现（需新依赖或契约依据）。
- 影响：质量参数变更需递增 `VARIANT_ENCODER_VERSION` 并清缓存目录；EXIF / worker 属后续迭代。

## 暂不实施声明

以上 1–5 在收到拍板前不实施。本分支保持「代码与测试已就绪、未提交」的状态；门禁与提交授权到位后按 `_handoff/C.md` 的 5 个切片推进。
