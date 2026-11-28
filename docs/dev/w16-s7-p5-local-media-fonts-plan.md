# W16 S7 P5「本地示例资产与系统字体闭环」实施计划

> 状态：执行中（单工作树 `w16-s7-p5-local-media-fonts`，分支 `feat/w16-s7-p5-local-media-fonts`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`）。
> 授权：执行令 `E:/project/code/Photography/_handoffs/w16-s7-p5-local-media-fonts-20261117/EXECUTION-PROMPT.md`（用户 AAAA 已确认三条产品方向：Stitch 设计导出为用户来源、系统字体不下载不打包、允许使用 `E:/fzpfile/picture/Qwen Image Local` 生成图做示例）。
> 本文先于实现建立，实施中如有偏离在文末「偏离记录」补记。

## 1. 目标

在不动四棵保护树、不动生产 registry、不动冻结规格正文的前提下，交付三个里程碑：

- **A 系统字体与本地图标**：对 85 个已适配块建立确定性的「系统字体 + 本地 SVG 图标」派生层，产出完整 85 块清单与可预览的派生资产；16 个拒收块保持拒收原状；不新增字体二进制、不新增字体网络请求、不把系统字体复制进安装包。
- **B 本地图片示例**：对 54 张生成图建全量来源清单，选至少 12 张接入一个真正可构建、可预览的示例站点项目（首页/组照列表/作品详情三个页面角色）；源目录只读；不把约 135MB 原图塞进仓。
- **C 离线视觉与打包**：断网浏览器实跑派生块与示例站、六块双视口视觉证据、Studio 构建与桌面打包路径实测、保护树与 registry 终态复核、用户一句话打开方式。

## 2. 现场与继承基线（已核对）

| 项 | 期望 | 实测 | 结论 |
| --- | --- | --- | --- |
| HEAD | `ef29e085…` | 同 | 一致 |
| 分支 | `feat/w16-s7-p5-local-media-fonts` | 同 | 一致 |
| 暂存区 | 空 | `git diff --cached` 0 文件 | 一致 |
| 开发协调锁 | 无 | 无 `.lock` / keeper / heartbeat | 一致 |
| `inherited-status.z` | 66816 B / SHA `ac183f70…` | 同 | 一致 |
| 继承文件 | 2023 个逐 bytes | 2023/2023 ok，missing 0 / different 0 | 一致 |
| 状态清单 | 1264 项 | `-uall` + `quotepath=false` 下 1264=1264，双向零差 | 一致（`.z` 为 NUL 分隔、`-uall` 口径，首跑按行分隔的偏差已复核为解析口径差） |
| 保护面 | 693 文件 / 6678906 B / `e63840ce…` | 同 | 一致 |
| 全视图聚合 | `54ff58ef…`（清单算法） | 复算一致 | 一致 |
| @psb 链接 | 48 全在本树 | 32（工作区包）+ 16（`.pnpm` 内部）= 48，抽查 realpath 全在本树 | 一致 |
| 包锁 | 继承内已含 `pnpm-lock.yaml`/`packages/templates/package.json` 的前批改动（block-adapter 子路径 + parse5 等），本轮不得再动锁 | 确认 | 继承态保留 |
| 工具 | Node 24.11.1 / pnpm 12.14.0 | 同 | 一致 |

## 3. 架构取舍

推荐架构四层，全部落地：

1. **原档/旧适配不可变**：`design-exports/`、`block-drafts/`、`block-adapted/`、`style-families/` 四树零字节改动；`adaptBlock`、`localizeFonts`、`namespaceHtml`、`scopeCss` 默认行为不变（A4 明确：系统字体替代是**用户批准的新派生版本**，不得称源稿像素还原，不得把 `fontStatus=unknown` 偷改成已闭合——派生元数据用独立字段 `derivation.fonts.sourceStatus='user-approved-system-substitution'`，不动旧 `fontStatus` 字段语义）。
2. **显式启用、可复现的派生层**：新模块 `packages/templates/src/block-derivation.ts`，只消费内存中的适配块内容，输出派生 HTML/CSS 与结构化元数据；新子路径导出 `@psb/templates/block-derivation`（与 `block-adapter`/`block-review` 同模式，不进根 barrel，不动 §5.5 白名单）。派生是显式调用，不挂进任何生产 loader/registry。
3. **独立示例内容**：`examples/local-photo-site/` 是自包含示例项目（`project.json` + `content/` + `assets/`），走既有正式模板与既有构建函数（`runBuild`），不接生产 registry，不影响任何用户项目。
4. **review-only 页面与离线验证**：派生块预览页是静态 review 页（`purpose=review` 标注，非生产构建产物），由既有隔离浏览器/静态伺服管道验证。

关键取舍：

- **派生产物物化而非纯运行时生成**：85 块派生结果物化到 `apps/site-runtime/review-assets/system-fonts/`，附完整清单；同时单测在默认运行下重派生并逐 bytes 比对（确定性证明），物化仅在 `W16_S7_P5_WRITE=1` 时发生（沿用 S3 `W16_S3_WRITE` 门先例）。理由：C 里程碑要直接静态伺服实跑，运行时生成无法支撑打包外验证。
- **图标用本地 SVG 几何实现，不复用外部图标文件**：18 个 token 全部是箭头/对勾/几何框类简单图形，本地几何实现零许可风险、零新增依赖；不引入 Material 官方 SVG 避免需要随附许可文本与网络取证。
- **字体替换按声明上下文分栈**：`Space Grotesk` 单独出现或配 sans 回落 → 系统 sans 栈；配 `monospace`/`ui-monospace` 回落 → 系统 mono 栈（Space Grotesk 源自 Space Mono，这 18 处 mono 回落声明是设计里的等宽意图）。替换用 postcss 逐声明处理，`var()` 引用与无法解析的形态记 skipped 并留因，不做全仓文本替换。
- **示例图派生两段式**：仓库内示例项目只带「预览级派生原图」（sharp 最长边 1600px WebP，12 张约 2–3MB），构建再走既有 `renderVariants` 出 webp/avif 档位；原始 54 张 PNG 的字节/SHA/尺寸/提示词/seed 全量落在示例清单里（不嵌机器绝对路径到可分发产物，绝对路径只出现在证据文档与脚本入参）。
- **不新增任何依赖**：postcss（CSS）、parse5（HTML）已在 templates 依赖内；sharp 经 `packages/media` 既有依赖用 `createRequire` 定位；Electron/打包缓存用本机已有。

## 4. 文件清单（准确列名）

### 4.1 新增（代码与资产）

| 文件 | 职责 |
| --- | --- |
| `packages/templates/src/block-derivation.ts` | 派生核心：`substituteSystemFonts(css)`（postcss）、`replaceIconGlyphs(html)`（parse5）、`deriveSystemFontAssets(bundle)` 组合入口、18 token SVG 几何表 |
| `packages/templates/src/icon-geometry.ts` | 18 个图标的本地 SVG 几何定义（viewBox 24×24、stroke currentColor、确定性路径数据）与 token→svg 映射 |
| `apps/site-runtime/review-assets/system-fonts/manifest.json` | 85 块完整派生清单：源路径/字节/SHA、派生版本/参数、字体处置、图标处置、输出摘要、拒收 16 项与未覆盖项 |
| `apps/site-runtime/review-assets/system-fonts/<blockId>/index.html` | 85 份派生 HTML（图标 SVG 化） |
| `apps/site-runtime/review-assets/system-fonts/<blockId>/style.css` | 85 份派生 CSS（系统字体栈） |
| `apps/site-runtime/review-assets/system-fonts/<blockId>/derivation.json` | 每块派生记录（源 SHA→输出 SHA、替换计数、图标计数、skipped 项） |
| `apps/site-runtime/review-assets/system-fonts/review-index.html` | review-only 预览壳页（purpose=review 标注，逐块 iframe/链接 + 主题标签），静态可开 |
| `scripts/build-local-photo-manifest.mjs` | 扫描源图目录（入参 `--source-root`、`--out-root`，禁止默认写死本机路径为可分发配置）：54 图+54 sidecar 全量清单 |
| `scripts/prepare-local-photo-example.mjs` | 选图 → 派生预览级原图（WebP 1600px）→ 写示例项目 `content/`（assets.json/works/collections/pages/project.json），幂等、源目录只读 |
| `scripts/build-local-photo-example.mjs` | 驱动 vite SSR 加载 `examples/local-photo-site/build-entry.ts` 完成派生图与正式构建 |
| `examples/local-photo-site/build-entry.ts` | 构建入口（仿 `tests/visual/prepare-site.entry.ts`：`renderVariants` + `runBuild` 固定时钟） |
| `examples/local-photo-site/README.md` | 示例说明：这是什么、怎么重建、来源声明（生成示例，非真实作者经历） |
| `examples/local-photo-site/manifest/source-inventory.json` | 54 张全量清单（相对名、原 PNG SHA/bytes、sidecar SHA、宽高、aspect、模型/提示词/seed，缺字段记 unknown） |
| `examples/local-photo-site/manifest/selection.json` | ≥12 张选中记录（用途角色、派生参数、选中理由标签），未选 42 张有状态 |
| `examples/local-photo-site/site-project/**` | 示例项目：`project.json`、`content/assets.json`、`content/works/*.md`、`content/collections.json`、`content/pages/*.md`、`assets/originals/*.webp`（预览级派生） |
| `tests/unit/templates/block-derivation.test.ts` | 派生单测：纯文本/中英混排/mono/字重斜体/图标/CSS 作用域/确定性/失败无部分写入/未知 token 失败/旧默认调用不变 |
| `tests/unit/templates/block-derivation-batch.test.ts` | 101 块重扫（85/16 分类保持）+ 物化产物确定性复核（默认）/物化（`W16_S7_P5_WRITE=1`） |
| `tests/unit/media/local-photo-manifest.test.ts` | 示例清单校验：54 全覆盖、SHA 复算、绝对路径不落可分发产物、选中 ≥12 三档长宽比覆盖 |
| `tests/e2e/local-photo-example.spec.ts` | 离线浏览器检查（C1）：断外网留回环、示例图全解码、无裸 token、无横向溢出、导航可用、无关键 console/pageerror |
| `tests/visual/system-font-blocks.spec.ts` | 六块双视口视觉（C2）：新专属基线 `system-font-<block>-<viewport>.png`，旧基线零触碰 |

### 4.2 修改（最小接线）

| 文件 | 变化 |
| --- | --- |
| `packages/templates/package.json` | exports 增加 `"./block-derivation"` 子路径（无依赖增删，不动 lock） |
| `docs/architecture/packages.md` | §5.5 追加一行本阶段增补记（不动既有行） |
| `docs/adr/0080-w16-s7-p5-local-derivation-policy.md` | 新 ADR：系统字体派生与本地示例资产策略（登记 D-229、D-230） |
| `docs/ARCHITECTURE.md` | §2 追加 D-229/D-230；§13 追加 Round 75（必要增量） |
| `docs/ROADMAP.md` | §2 追加一段本批交付事实；§4.5 S7 行补一句（不勾选 S7） |
| `docs/dev/w16-s7-p5-local-media-fonts-plan.md` | 本文件 |
| `docs/dev/w16-s7-p5-local-media-fonts-evidence.md` | 证据汇总（命令 EXIT、计数对账、清单要点） |
| `docs/dev/w16-s7-p5-local-media-fonts-handoff.md` | 交接（现场/成果/回滚/未决归属） |
| `docs/records/2026-11-17-w16-s7-p5-local-media-fonts-工作树手记.md` | 本树手记（边界阻断与待拍板项） |
| `docs/README.md` | 仅官方索引再生成（`check-agent-docs.mjs --write-index`） |
| `.prettierignore` | 如派生资产/示例产物需排除格式化则追加最小条目（先验证再改） |

### 4.3 只读不动（硬边界）

- 四保护树 `apps/site-runtime/{design-exports,block-drafts,block-adapted,style-families}/` 全部 693 文件。
- `adaptBlock` / `localizeFonts` / `namespaceHtml` / `scopeCss` 及全部既有包源码默认行为；既有测试文件（新增文件除外）。
- 生产 registry（`style-families/black-gold/family.json`）、官方组合登记、生产准入。
- `pnpm-lock.yaml`、根工具链、TS 版本、依赖清单。
- P3/P4 历史矩阵、旧证据、旧基线（`tests/visual/baselines/` 既有文件只读）。
- `E:/fzpfile/picture/Qwen Image Local/`（只读源）。
- 冻结规格正文（`docs/specs/*.md`）本轮零改动；ADR-0080 只挂必要交叉引用。

## 5. 原子步骤

### 里程碑 A（系统字体与本地图标）

- **A0** 先写真失败测试（红态）：未知图标 token 必须失败并列清单（API 存在性红态，不是导入失败）；`Space Grotesk` 替换计数与栈选择断言；`fontStatus` 语义保持断言。
- **A1** `icon-geometry.ts`：18 token 几何表（`center_focus_strong`/`arrow_forward`/`verified`/`call_made`/`view_column`/`open_in_full`/`north_east`/`grid_goldenratio`/`download`/`expand_more`/`bookmark`/`fullscreen`/`favorite`/`arrow_downward`/`arrow_back`/`chevron_left`/`chevron_right`/`mouse`）。
- **A2** `block-derivation.ts`：
  - `substituteSystemFonts(css, options)`：postcss 遍历；`font-family` 长手声明含 `Space Grotesk` → 按回落栈替换；`font` 简写含家族名 → 同规则（家族段解析用 `postcss-value-parser`）；值含 `var()` → skipped 记录；返回 `{ css, replacements, skipped }`。
  - `replaceIconGlyphs(html, options)`：parse5 解析，定位 `class` 含 `material-symbols` 的元素；文本 token 在几何表内 → 替换子内容为内联 SVG（`width/height=1em`、`aria-hidden="true"`、`focusable="false"`、`fill=none` + `stroke=currentColor`，保留原元素与全部类名/属性/父级交互结构）；token 未知 → 整体失败并返回未知清单（不产出半套 HTML）；无 token 文本（已是 SVG）→ 幂等跳过。
  - `deriveSystemFontAssets({html, css, blockId}, options)`：组合两者，返回 `{ html, css, fonts, icons, derivationVersion, params }`；任一步失败即整体失败，无部分写入语义由调用方物化层保证（先写临时名后 rename 或整目录原子重建）。
- **A3** 物化层（测试内，仿 `batch-adaptation.ts`）：重扫 101 块（读 `block-adapted/` 元数据断言 85 adapted / 16 rejected 分类与 S3 矩阵一致）→ 对 85 块跑派生 → 写 `review-assets/system-fonts/`（`W16_S7_P5_WRITE=1`）→ 汇总 `manifest.json`。默认运行（不写）：重派生 + 与已物化产物逐 bytes 比对 + 断言清单与盘面一致。
- **A4** `review-index.html` 壳页：purpose=review 声明、块导航（三类板块标签）、iframe 预览、无外链资源。
- **A5** 相邻回归定向跑：`localize-fonts` / `adapt-block` / `namespace-html` / `scope-css` / `block-output-safety` / `resource-hardening` / `review-only-source` / `block-provenance` / `block-registry`（按现场文件名）。

### 里程碑 B（本地图片示例）

- **B1** `scripts/build-local-photo-manifest.mjs`：扫源目录 → `source-inventory.json`（54 项：相对名、PNG SHA/bytes、sidecar SHA、宽高、aspect、model/prompt/seed/dit/steps/preset/created，缺字段 unknown；sidecar 无凭据字段，如发现则脱敏记 `redacted`）。硬校验：清单外的 png/json 对不上 → 报错退出。
- **B2** 选图规则（写死在 `prepare-local-photo-example.mjs`，清单里留痕）：按 aspect 三档各取 ≥3、场景标签（sidecar prompt 关键词分桶：静物/人像/风景/街拍等）尽量分散，取前 12–16 张；`selection.json` 记录每张的角色（home-hero / work-01…/ collection-cover / detail-…）与派生参数（最长边 1600、WebP quality 85）。未选 42 张状态 `not-selected`（含原因标签如 `aspect-quota-filled`）。**【已被取代】本步的「12–16 张」是开工时的中间态规划；实际执行按用户 2026-11-17 拍板扩量为 32 张（桶配额 7/9/9/1/6、三档 11/11/10、作品 4 组照 + 2 单张），见 §12 偏离记录第 6、8 条——以下游偏离记录与 `selection.json` 实际内容为准。**
- **B3** `prepare-local-photo-example.mjs`：对选中图做预览级派生（sharp resize → WebP，写出 `assets/originals/<sha>.webp`，sha 为派生文件自身 SHA）→ 生成 `content/assets.json`（id 用确定性伪 ULID 生成器、宽高/字节/SHA 来自派生文件）→ `content/works/*.md`（3 个组照 + 3 个单张，标题正文明确标注「生成示例」）→ `content/collections.json`（1 个合集）→ `content/pages/`（home / gallery / detail-preset 三角色 + about）→ `project.json`（schemaVersion 2、preset `editorial-black`、双语 zh-CN/en）。幂等：同一源根+参数重跑逐 bytes 一致（固定时间戳/ULID）；目标冲突（已存在同名不同内容）→ 报错不覆盖，`--force` 才整目录重建。源目录只读断言（全程仅读）。
- **B4** `scripts/build-local-photo-example.mjs` + `build-entry.ts`：vite SSR 加载 → `renderVariants` 派生 `assets/public/` → `runBuild`（固定时钟）→ `dist/zh-CN/`、`dist/en/`。另一条：`prepareBrowserBuild('p5-review','review')` 式隔离链只用于既有 review 用途对照（沿用现有测试，不新建生产路径）；本里程碑实跑以示例站正式构建为准。
- **B5** 定向测试：`tests/unit/media/local-photo-manifest.test.ts` 清单不变量（54 全覆盖、无绝对路径泄漏到 `site-project/` 与 README、选中覆盖三档、SHA 复算抽全量）。

### 里程碑 C（离线、视觉、打包）

- **C1** `tests/e2e/local-photo-example.spec.ts`：Playwright `context.route('**/*')` 拦截一切非 `127.0.0.1`/`localhost` 请求（abort 并记录），收集全部请求 URL 分类（文本里的 URL / 实际请求）；断言：示例页全部 `<img>` `naturalWidth>0`；派生块页无裸 token（文本断言 18 token 均不可见、SVG 元素存在）；1366 与 390 宽无横向溢出（`scrollWidth<=clientWidth`）；导航点击可达详情；console error / pageerror 为 0（过滤已知无害告警需留名单）。
- **C2** `tests/visual/system-font-blocks.spec.ts`：六块 = detail-preset×2 + custom×2 + gallery×2（从 85 块按「图标密度 + 中英混排 + mono 用法」挑选，名单写进 spec 头注与 evidence）；每块 1366×900 与 390×844 两视口截图 → 新基线 `system-font-<id>-<w>.png`；旧基线文件零触碰；长标题/中英块至少一组。产物另存 `evidence/screenshots/` 与比较结论（新基线是本版专属，不与旧字体基线比像素；人工源稿验收仍 open）。
- **C3** `pnpm --filter @psb/studio build` → EXIT 0；`pnpm --filter @psb/desktop package:dir` 实跑（本机缓存）；`node scripts/smoke-packaged.mjs`（`win-unpacked` smoke）。环境缺项如实记录原始输出。
- **C4** 保护面脚本复算 693/6678906/`e63840ce…`；registry 断言 0 blocks / 0 compositions / 0 fonts 且 `quarantined`（既有测试已盖，定向重跑）；检查 `apps/desktop/release/win-unpacked/` 资源闭包：无 `review-assets`、无字体二进制、无示例原图。
- **C5** `docs/dev/w16-s7-p5-local-media-fonts-evidence.md` 给出一句话打开方式 + 示例绝对路径 + 截图相对路径。

### 收尾

- 全量 `pnpm check`（对账 228/3284+1 基线 + 新增文件数）；`node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check`；scoped prettier。
- 保护面/48 链接/HEAD/暂存终态复核；冻结全视图；生成补丁与双向回执（仓外普通副本、`core.autocrlf=false`）。

## 6. 接口与失败/幂等语义

- `substituteSystemFonts(css, {blockId})` → `Result<{css, replacements: {from,to,count}[], skipped: {reason,value}[]}>`；CSS 解析失败 → `adaptationFailure` 同款结构化诊断，不抛裸错。
- `replaceIconGlyphs(html, {blockId})` → `Result<{html, icons: {token,count}[], ariaHiddenAll: true}>`；未知 token → `{ok:false, diagnostics:[{code:'block.derivation_unknown_icon', params:{blockId, tokens[]}}]}`（诊断 code 若需登记走 diagnostics §12 闸门——本轮该 code 只存在于派生层 Result，不进产品检查规则，不触发闸门；若未来要进检查面再走 ADR）。
- `deriveSystemFontAssets(input, {blockId})` → `Result<{html, css, fonts, icons, version:'p5-system-fonts-v1'}>`；`input` 不被修改（纯函数）。
- 物化幂等：同一输入 + 同一派生版本 → 输出逐 bytes 一致（postcss/parse5 输出确定性、无时间戳、无随机序；清单按路径码元排序）；重复运行不产生增量副作用。
- 失败无部分写入：物化按块原子（先派生全部 → 再统一写盘；写盘用临时文件 + rename）；任一块失败则整轮不落盘。
- 示例生成幂等：固定 `createdAt`/`importedAt`（取 sidecar `created`）/固定 ULID（确定性计数器）/固定构建时钟；重跑逐 bytes 一致。
- 旧默认行为兼容：`adaptBlock` 不调用派生层；`localizeFonts` 输出零变化；派生层只被显式调用（测试、物化层、review 壳页装配）。

## 7. 验证命令

```bash
$env:SAFE_DELETE='0'; $env:PSB_TEST_PORT_BASE='4620'   # PowerShell 前置（Git Bash 下用 export）

# A 定向
pnpm --filter @psb/templates exec vitest run --root . tests  (或仓库级定向:
pnpm exec vitest run tests/unit/templates/block-derivation.test.ts tests/unit/templates/block-derivation-batch.test.ts tests/unit/templates/localize-fonts.test.ts tests/unit/templates/adapt-block.test.ts tests/unit/templates/namespace-html.test.ts tests/unit/templates/scope-css.test.ts tests/unit/templates/block-output-safety.test.ts tests/unit/templates/resource-hardening.test.ts tests/unit/templates/review-only-source.test.ts tests/unit/templates/block-provenance.test.ts tests/unit/templates/block-registry.test.ts)

# B 定向
node scripts/build-local-photo-manifest.mjs --source-root "E:/fzpfile/picture/Qwen Image Local" --out-root examples/local-photo-site
node scripts/prepare-local-photo-example.mjs --source-root "E:/fzpfile/picture/Qwen Image Local" --out-root examples/local-photo-site
node scripts/build-local-photo-example.mjs
pnpm exec vitest run tests/unit/media/local-photo-manifest.test.ts

# C 实跑
pnpm test:e2e --grep local-photo            # C1（含断网路由）
pnpm exec playwright test tests/visual/system-font-blocks.spec.ts --config playwright.visual.config.ts  # C2
pnpm --filter @psb/studio build             # C3
pnpm --filter @psb/desktop package:dir      # C3（本机缓存）
node apps/desktop/scripts/smoke-packaged.mjs  # C3 smoke

# 收尾门禁
pnpm check
node scripts/check-agent-docs.mjs --write-index
pnpm docs:check
git diff --check
node <exec>/verify-inherited.mjs + protected-surface.mjs   # 终态复核（仓外脚本）
```

每条命令分别留存原始 stdout/stderr 与真实 EXIT 到执行封存目录 `logs/`；首败另名保存。

## 8. 逻辑提交切片（仅记录，本轮不实际 commit）

1. `feat(templates): 系统字体与本地图标派生层（ADR-0080/D-229）`——block-derivation 源码 + 子路径导出 + 单测 + 85 块派生资产与清单 + review 壳页 + packages.md 行。
2. `feat(examples): 本地生成图示例站点与来源清单（D-230）`——清单/选图/准备/构建三脚本 + 示例项目 + 单测 + README。
3. `test+docs: W16 S7 P5 验证证据与文档收口`——e2e/visual 用例 + evidence/handoff/手记 + ADR/ARCHITECTURE/ROADMAP + 索引。

## 9. 验收清单（对照执行令）

| # | 要求 | 证据落点 |
| --- | --- | --- |
| A1 | 101 块重扫 85/16 保持；85 块确定性派生 | `block-derivation-batch.test.ts` + manifest.json |
| A2 | Space Grotesk → 系统栈，AST 处理，无误伤；无字体二进制/网络请求/安装包复制 | 单测 + 派生 CSS 抽查 + C1 断网 + C4 闭包 |
| A3 | 18 token 全覆盖本地 SVG；未知 token 显式失败；大小/currentColor/可访问性/点击区保留 | icon-geometry 表 + 单测 + C1 断言 |
| A4 | 完整派生清单（源 SHA→输出 SHA、版本/参数、处置、拒收、未覆盖）；不称像素还原、不改 fontStatus 语义 | manifest.json + derivation.json + ADR-0080 措辞 |
| A5 | 字体/图标静态闭包 + 确定性测试；旧默认调用与原档字节不变 | 单测 + 保护面复算 |
| B1 | 54 图/54 sidecar 全清单（SHA/bytes/尺寸/模型/提示词/seed，缺记 unknown） | source-inventory.json + 单测 |
| B2 | ≥12 张接入示例、三档长宽比覆盖、54 全有状态、135MB 原图不进仓/安装包 | selection.json + site-project 体积 + C4 |
| B3 | 三页面角色实际页面；模板通用绑定读项目照片；示例文字声明为生成示例 | site-project content + dist |
| B4 | 示例导入落盘 + 站点构建 + 本地预览实跑；隔离块只走 review 链 | build 日志 + dist + 既有 review 测试对照 |
| B5 | 幂等、源只读、失败不损坏不越界 | 单测 + 脚本守卫 |
| C1 | 断网浏览器：图全解码、无网络字体、图标有形、无裸 token、无溢出、导航可用、无关键报错 | e2e spec + 请求日志 |
| C2 | ≥6 块 × 双视口 + 中英/长标题组；新专属基线；旧基线只读；如实注明人工验收未做 | screenshots + baselines + evidence |
| C3 | Studio build EXIT 0；desktop package:dir + win-unpacked smoke 实测或如实环境阻断 | logs |
| C4 | 四保护树不变；registry 0/0/0 quarantined；打包不含 review 资产/字体/原图 | 终态复核 + 闭包检查 |
| C5 | 一句话打开方式 + 绝对路径 + 截图 | evidence 文档 |
| 收尾 | pnpm check 计数对账、docs 10/10、diff --check 0、保护面硬值、48 链接、补丁双向回执 | logs + 手记 + 回执 |

## 10. 回滚

- 仓外普通副本（`core.autocrlf=false`）做反向/正向补丁往返；真树只跑 `--check`。
- 全部本轮改动为「新增文件 + 少量已列名文件的增量行」，逐文件逆 hunk 可回退；不使用 `git reset/checkout/restore/clean`，不覆盖继承未提交成果。
- 首败与旧版补丁另名保留；封存目录 `E:/project/code/Photography/_handoffs/w16-s7-p5-local-media-fonts-execution-20261117/`。

## 11. 自检结论

- 写域核对：§4.1/4.2 全部落在执行令 §7 允许面内；4.3 与禁令逐条对齐。
- 已知风险与对策：①`parse5` 对自闭合/属性大小写的序列化差异——替换仅限图标元素的子节点，序列化用 parse5 默认 Serializer 并逐 bytes 断言其余区域不变（单测断言「除图标子节点外 HTML 字节等价」）。②vitest 物化门默认关闭，物化态由显式命令产出并纳入单测比对。③`pnpm --filter @psb/desktop package:dir` 依赖本机 Electron 缓存与 NSIS 工具链，缺项时保留原始失败并把已能做的 `build:kernel`/资源验证做完。④e2e 新用例进了 `pnpm test:e2e` 全量口径——若该 spec 在全量跑时长显著，标 `test.describe.configure` 单项目隔离并在报告中注明（不修改现有 e2e 配置口径）。

## 12. 偏离记录（实施期间的实际终态）

1. **决策编号**：D-229 已由本树未提交的迁移闭环批（ADR-0079）占用，本阶段实际登记 **D-230（系统字体与本地图标派生）/ D-231（本地生成图示例资产）**；计划初稿的「D-229/D-230」为编号占用核实前的笔误，ADR-0080 与 ARCHITECTURE §2 按实际编号登记。
2. **类型工程接线**：`tsconfig.json` 与 `tsconfig.lint.json` 的 include 各增三行（`playwright.local-photo.config.ts`、`playwright.system-font.visual.config.ts`、`examples/local-photo-site/build-entry.ts`）——type-aware lint 与根 typecheck 的必要接线，原清单未列。
3. **.prettierignore**：按计划 §4.2 的条件项落地——`apps/site-runtime/review-assets/`、`examples/local-photo-site/site-project/`、`examples/local-photo-site/manifest/`（派生/清单字节即证据，格式化绕行）。
4. **派生预览壳页**：`preview/<id>.html` 在计划 A4 基础上追加了内容绑定占位中性化标记（`data-psb-binding="unfilled"`）与 `data:` favicon——review 预览不注入内容，占位 `{{item.N.image}}` 会触发解析期请求，需要防 404 噪声。
5. **视觉判据补充**：六块中 fp-new-11 在 390px 有源块固有横向溢出（未派生源块实测 116px，派生后 108px），spec 按「不得劣于源块」上限处理（`NARROW_SOURCE_OVERFLOW_PX` 表），非放宽通用阈值。
6. **选图终量（已被第 8 条取代）**：~~16 张（计划写 ≥12–16 的上限值），三档长宽比 6/5/5，桶分布 4/5/5/1/1~~——本条是扩量前的中间态；终值见第 8 条（32 张，三档 11/11/10，桶 7/9/9/1/6）。
7. **包边界白名单测试**：`tests/contracts/boundaries.test.ts` 的 templates exports 白名单加 `'./block-derivation'` 一行（该测试是 packages.md §5.5 的测试镜像，子路径登记的必要配套；既有测试的最小回归改动）。
8. **示例站扩量（2026-11-17 用户拍板）**：待拍板项 2 选「扩量或调整桶配额后由脚本一键重建」——TARGET_TOTAL 16→32（三档 11/11/10，桶 7/9/9/1/6，作品 4 组照 + 2 单张）；street 桶纯街景可用仅 1（带人物街景被 people 桶先收），桶目标按实际可用分布调整；`tests/unit/media/local-photo-manifest.test.ts` 预期同步（32 张、6 作品、体积门 80 MB）；`expectImagesDecoded` 补逐屏滚动触发懒加载（长页折叠线以下图片不滚动永不加载）。
9. **返修（2026-11-17 用户返修令，并在同日第二轮返修中修正记录方式）**：冻结脚本 `freeze-fullview.mjs` 的排序比较器把路径展开成单字符后做减法——「字符字符串」相减恒得 NaN，排序从未生效，旧聚合（两代旧值，具体字面值见封存目录 `patches\final-manifest.pre-rework.json` 等历史文件，不在本文内嵌以免随文档字节变化而过期）建立在遍历原序上，不符合声明的 UTF-16 码元序；已改 `charCodeAt` 逐码元比较并重新冻结（终态 3116 文件；聚合值以封存目录 `patches\final-manifest.json` 的 `aggregate` 字段为准，独立实现复算 + 3,116 项逐文件核对 + 继承清单同法交叉核对通过，继承生成器无此缺陷）。同步更新 evidence/handoff/手记中的旧数字（2,779→3,116、765→1,102、510/1,640→633/1,763 口径），状态日志另名 `rework-status-*` 重生成并区分继承/新增/忽略面与清单-状态口径对账；`prepare-local-photo-example.mjs` 头注与计划 §5 B2 的 16 张中间态已标注为扩量方案取代。返修前清单/补丁/回执以 `.pre-rework` 后缀另名保留；产品行为、生产登记表、依赖锁、保护资产零改动。
