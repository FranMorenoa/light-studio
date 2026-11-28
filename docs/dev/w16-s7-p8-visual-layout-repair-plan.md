---
title: W16 S7 P8 三类视觉问题修复计划
summary: 三类已复现视觉缺陷（极简页文字裁切/溢出、瀑布流伪空列与写死内容、椭圆渐变与镜像压照片）逐对象归属、最小修复、失败断言先行、派生层确定性重建、预览重渲染与回滚方案；全程不触碰四保护树、拒收块与生产登记。
status: living
updated: 2026-11-18
sources:
  - docs/dev/w16-s7-p8-visual-layout-repair-execution-prompt.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/repro-minimal-title.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/repro-waterfall.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/repro-ellipse.md
  - docs/dev/w16-s7-p7-human-review-plan.md
  - docs/dev/w16-s7-p6-asset-review-evidence.md
---

# W16 S7 P8 三类视觉问题修复计划

> 计划员产出，供冷审。本计划只新建文档，未改任何产品代码。实施者按本计划动代码，先写失败断言、后做最小修复。

## 1. 计划编写时点的实测记录（计划依据）

以下均为计划员在本次会话内实际执行的只读命令与结果，引用格式 `文件:行`：

- 边界：`git rev-parse HEAD` = `ef29e08581c124ae2ff48f40c2bfced289c624a0`，`git branch --show-current` = `feat/w16-s7-p8-visual-layout-repair`，均未变。`git status --porcelain=v1` 共 620 项 = 基线 616 + 复现轮新建的 4 个 `scripts/w16-s7-p8-repro-*.mjs`（review-assets 整树是未跟踪目录、在状态里折叠为一条 `?? apps/site-runtime/review-assets/`，故复现轮新增的截图/预览/证据不增加条目数）。
- 保护面形态实测：`apps/site-runtime/design-exports/`、`block-drafts/`、`block-adapted/`、`style-families/`、`review-assets/` 五者均为**未跟踪目录**——`git diff` 对它们恒为空、不能作为保护面核验手段；保护面核验唯一有效手段是 P5 封存脚本只读复算（`E:/project/code/Photography/_handoffs/w16-s7-p5-local-media-fonts-execution-20261117/scripts/protected-surface.mjs`，基线聚合 693 文件 / 6,678,906 B / `e63840ce433318e0…`，出处为任务场景封存值）。本计划 §10 将其列入终态复核。
- 27 个修复目标的 `index.html` 与 `style.css` 双双在位（逐块 `[ -f ]` 实测）。
- 关键行号逐条 grep 复核（-F 定长匹配，与复现矩阵一致）：`hl-new-51/index.html:1,4,6,9,15`；`hl-new-50/index.html:1`（单行文件）；`hl-new-56/index.html:1,7`；`fp-new-08/index.html:2,13`；`fp-new-29/index.html:1,4,9`；`fp-new-32/index.html:3,48,55`；`fp-new-34/index.html:51,77`（:103 同款）；`wf-old-01/index.html:4,10,13`；`wf-old-07/index.html:5`；`wf-old-13/index.html:63`；`wf-old-04/index.html:32,36,61`；`wf-old-11/index.html:4,8`；`wf-old-02/index.html` 无 `{{#items}}`（grep 计数 0）；`wf-old-14/index.html:216`；`wf-old-10-mosaic/index.html:23`；`wf-old-08/index.html:57,116`；`wf-old-03/index.html:64,108`；`wf-old-06/index.html:56`；`wf-old-09/index.html:60`；`fp-new-28/index.html:10`；`fp-new-30/index.html:70`；`fp-new-24/index.html:4`；`fp-new-05/index.html:34,37,127`；`fp-new-10/index.html:5`；`fp-new-19/index.html:36`。5 个未修复候选的机制行亦复核存在：`hl-new-63:5`、`hl-new-52:1`、`hl-new-68:1`、`fp-new-25:37`、`fp-new-06:7`。
- 共享层亲自 grep：`grep -rn 'radial-gradient|mask-image|line-clamp|whitespace-nowrap|h-screen' apps/site-runtime/src apps/site-runtime/templates` 唯一命中为 `templates/editorial-archival/styles/editorial-archival.css:45` 的一行注释文字（提到「h-screen」字样），无任何功能性规则。`apps/site-runtime/src/` 仅 `index.ts`、`resource-source.ts` 两文件。
- 共享渲染器契约亲读：`packages/templates/src/block-markers.ts:6`（字段枚举 image/alt/counter/title/index）、`:28-37`（索引式 `{{item.N.…}}` 仅限 image/alt）、`:43`（循环与索引式不可混用）、`:49`（无循环时索引须 0..N-1 连续）；`packages/templates/src/block-render.ts:74-75`（越界抛 Unresolved block marker）、`:77-81`（counter 补零、index 自增）、`:89-96`（**仅取第一对** `{{#items}}/{{/items}}` 展开为条目重复，循环外只渲染一次）、`:178`（script 在禁用标签清单）。**推论：任何块模板最多一对循环标记**——这直接约束 wf-old-14/15/16 的修复形态（§4.2）。
- P7 预览页结构亲读（`review-assets/w16-s7-p7-human-review/previews/hl-new-51-derived.html` 头尾）：页面壳 = CSP 禁脚本 + 示例图声明条 + `<link rel="stylesheet" href="../../../review-assets/system-fonts/<id>/style.css">` + 内联已渲染块标记（根带 `data-psb-instance="w16s3-<id>"`），示例图取自 `w16-s7-p6-asset-review/sample-images/`。块源文件的样式作用域实测为 `:where([data-psb-instance="w16s3-<id>"])` 系列。
- 现成渲染入口亲读：`tests/visual/serve-site.mjs:23-25` 接受 `--root`/`--port`；`scripts/w16-s7-p7-human-review.mjs:863-951` 内含确定性预览渲染函数（单对循环展开、逐项替换、残留占位报错于 `:950`），`:1148-1170` 导出清单中**不含**该函数且该脚本属 P7 产物不可改——故 P8 需自带同语义最小渲染器（§6）。
- 复现轮产物在位实测：P8 目录 `evidence/` 7 份文件（repro-ellipse.md、repro-ellipse-measurements.json、repro-minimal-title.md、repro-minimal-title-measurements.json、repro-waterfall.md、repro-waterfall-metrics.json、repro-waterfall-metrics-lg1024.json，`ls` 实测；第 1 版计划误写 6 份，修订轮已改）、`previews/` 12 份长标题副本 + `wf-old-02-selfrender-5items.html`、`screenshots/before/` 截图树；P7 派生预览 85 份（`ls …/w16-s7-p7-human-review/previews/ | grep -c derived.html` = 85），27 个目标全覆盖。
- **修订轮（冷审后）补充实测**：① fp-new-29 被裁标签的裁切者复测——`repro-minimal-title-measurements.json` entry[1]（asis@768，hl-new-51）与 fp-new-29 @390 两条记录：`clipBy` 均为 `div.relative h-full flex-1 overflow-hidden`（即 `index.html:6`/`:18` 两个竖条容器），`:4` 只是竖条矩阵外层（`absolute inset-0 … overflow-hidden`），标签 `:9`/`:21` 的包含块是各自竖条；② wf-old-02 格子形态实测——`grep -c '<img' wf-old-02/index.html` = 0、`grep -c 'bg-cover'` = 22，格子全部是 `bg-cover bg-center` + 内联 `background-image` 的 div，无 img 元素；③ button 分布实测——`grep -c '<button'` 逐块统计：27 个修复块中 18 块含 button（fp-new-08×2、fp-new-29×2、fp-new-32×2、fp-new-34×1、wf-old-03×12、wf-old-04×3、wf-old-06×12、wf-old-08×6、wf-old-09×6、wf-old-10-mosaic×3、wf-old-13×4、wf-old-14×7、fp-new-05×2、fp-new-10×2、fp-new-19×2、fp-new-24×2、fp-new-28×2、fp-new-30×4），其余 9 块为 0；复现证据记载死按钮无行为的块仅 wf-old-04、wf-old-10-mosaic、wf-old-13、wf-old-14 四块（`repro-waterfall.md:18`），wf-old-14 另有 `:18`「72」/`:22`「24」计数徽标与 `:224`「15%」死进度读数（`grep -n` 实测在位）；④ 仓外基线 `git-status-porcelain-v1-z.raw` 复测 616 条 / 134 修改 / 不含 4 个 repro 脚本与计划文档（`tr '\0' '\n' | grep -c` 实测）。
- 工具链沿用场景实测：Playwright 1.64.1（`playwright.w16-s7-p7-human-review.config.ts:10` 注释载明跑法先例）、chromium 缓存在位、Node 24.11.1 / pnpm 12.14.0。本计划员**未跑**浏览器与 `pnpm check`（计划阶段无产品代码改动，复现结论引用复现矩阵材料），先败/修复后通过由实施者实际执行并记录（§7、§10）。

## 2. 归属判定（逐类一句话结论）

| 类别 | 归属 | 结论 |
| --- | --- | --- |
| 极简单图大标题页 | **适配页派生层** | 7 块复现对象在 `block-adapted/<id>/index.html` 的块内写法（锁屏+裁切墙、禁换行、行数钳制、巨字无断词）；5 块候选浏览器实测未触发，**不修复、如实报告**；共享层 `src/`、`templates/` 无任何命中（§1 亲测），无共享根因、无共享最小修复文件 |
| 瀑布流照片展列 | **适配页派生层** | 14 块全部复现：块模板把列/簇/画框当条目写、自重复、写死数量与失实计数；共享渲染器按契约正确履行（`block-render.ts:89-96`），渲染器本体**不改**；修复全部落在派生副本的模板重写 |
| 椭圆渐变/镜像压照片 | **适配页派生层** | 6 块全部复现（A/B 去层对照），遮罩/叠加/镜像类串均在各块 `index.html`，源头为 `design-exports/` 原稿自带；按硬边界 design-exports 只读，修复落在派生副本的类移除 |

三类均无共享模板根因，故本计划**不改** `apps/site-runtime/src/` 与 `apps/site-runtime/templates/` 任何文件；也不触碰冻结契约、生产 registry 与 `family.json` 隔离状态；16 个拒收块（fp-new-01/02/14/15/16/21/42/43/46、fp-old-18/19/22/23/27/29、hl-new-60）不在任何修复、预览或登记清单中。

## 3. 修复对象总表

修复 27 块；未复现 5 块不修复。写域统一为 `apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/derived/<块ID>/`（新建版本化副本），下文不再逐条重复写域路径。

- 类一（修复 7）：hl-new-51、hl-new-50、hl-new-56、fp-new-08、fp-new-29、fp-new-32、fp-new-34
- 类一（不修复，如实报告 5）：hl-new-63、hl-new-52、hl-new-68、fp-new-25、fp-new-06——三视口 × asis/长中文探针共 6 次访问全部零裁切零越界（复现矩阵 evidence），现实内容未触及写死阈值；机制虽在但不猜着改。另注：fp-new-25 与 fp-old-30「逐字孪生」之说来自场景候选描述，本轮未实测 diff，如实注明。
- 类二（修复 14）：wf-old-01、02、03、04、06、07、08、09、10-mosaic、11、13、14、15、16（排除说明：wf-old-05、wf-old-12 为横滚单轨、无缺陷，已剔除）
- 类三（修复 6）：fp-new-05、fp-new-10、fp-new-19、fp-new-24、fp-new-28、fp-new-30

修复约束（逐条对应执行令 §3/§5）：不隐藏内容（去 line-clamp 而非留钳制）、不缩字号（所有字号阶梯原样保留）、不固定减列（改自适应重排而非砍列数）、不删未被证实遮挡的装饰（fp-new-05 圆环层保留；fp-new-05 的 `text-[14vw/16vw]` 水印层不在修复范围）、不改变照片裁切语义（object-cover 一律保留）、不换素材、不删块。补充约束语义（修订轮）：**允许长词断行**（`break-words` + `overflow-wrap:anywhere`）——它让原本被裁切或溢出的长词完整显示，不属于「缩字」也不属于「隐藏内容」，但视觉上长词会在行内折断，属如实披露的结构修复变化；**button 元素只在复现证据记载为死控件的块内做 span 化**（见 §4.2.13 范围清单），其余块按钮不动。

## 4. 逐对象最小修复方案

### 4.1 类一：文字裁切与溢出（7 块）

通用手法说明：类改写在派生 `index.html`；若改后类名在派生 `style.css`（编译产物）中无对应规则，则在派生 `style.css` 末尾追加以 `/* w16-s7-p8 repair additions */` 注释包裹、`:where([data-psb-instance="w16s3-<id>"])` 作用域的等值规则（与既有作用域写法一致）；缺类由 §7 的浏览器计算样式断言兜底。

1. **hl-new-51**（RC-1a 锁屏+固定比例分栏裁切；复现：asis @768×900，「PERSPECTIVE」右伸 18px 被裁）
   - `:1` 根 `h-screen min-h-screen overflow-hidden` → `min-h-screen`（去 `h-screen`、`overflow-hidden`，整页可随内容增高）。
   - `:4` 标题带去 `h-[35%]`、`overflow-hidden`、`flex-shrink-0`（自然高度）；`:15` 图带 `h-[65%] overflow-hidden flex-shrink-0` → `min-h-[420px]`；`:15` 内 img `h-full` → `h-[420px]`（object-cover 保留，照片裁切语义不变）。
   - `:6`/`:9` 两词字号阶梯 `text-[11vw]→xl:text-[6.8vw]` 原样保留（不缩字）。
   - **断词增补（修订轮新增，否则去墙后 RC-1a 断言自相矛盾）**：`PERSPECTIVE`/`STRUCTURAL` 是不可换行的单个长词（asis@768 实测 `hOverflowDoc=0` 正是 `:1`/`:4` 两道 `overflow-hidden` 墙把 18px 溢出吞掉的结果——`evidence/repro-minimal-title-measurements.json` entry[1] `clipped[0].exceed.right=18`）。拆墙后若不加断词，单词原样溢出、18px 转为文档级横向溢出，与 §7 RC-1a「文档横向溢出 0」直接冲突。修复：`:5` h1 或两个词 span 追加 `break-words` 类 + 派生 CSS 增补 `overflow-wrap:anywhere`（与 hl-new-56 同手段；必须用 `anywhere` 而非仅 `break-word`——`anywhere` 才会把长词计入 min-content 计算，让 `sm:flex-row` 布局下的 flex 子项收缩换行）。**如实披露视觉变化**：@768 等中间视口下 PERSPECTIVE 可能由单行贴右缘改为行内折断完整显示；@1366 等大视口 6.8vw 字号下大概率仍为单行，无变化。断词只影响小屏极端情况，属「完整显示优先于保持单行」的必要取舍。
2. **hl-new-50**（RC-1b 禁换行双侧对称裁切；复现：长中文 16 字标题 @1366 左右各裁 64px）
   - `:1` h1 去 `whitespace-nowrap`（允许换行）；根 `h-screen min-h-screen overflow-hidden` → `min-h-screen`。字号 `text-[7.2vw]`、`leading-none`、居中布局全保留。
3. **hl-new-56**（RC-1c 巨字无断词横向越界；复现：asis @768 越界 80px、@390 越界 12px）
   - `:7` h1 追加 `break-words` 类 + 派生 CSS 增补 `overflow-wrap:anywhere`（长词可断行）；`:68px…210px` 字号阶梯原样；`:1` 根本无裁切墙、保持（不新增裁切）。
4. **fp-new-08**（RC-1d 旋转+禁换行纵向裁切；复现：asis @1366 标题上裁 43px/左伸 314px，长中文加重至上 416/下 326px）
   - `:13` 标题容器去 `-rotate-90 origin-center whitespace-nowrap`（标题改水平排版、可换行、随列增高）；`:2` 根 `main` 去 `overflow-hidden`（`min-h-screen` 保留）。竖排旋转效果取消属结构修复：字号不变、画廊双栏版式保留；旋转排版在任意长度下无法既不缩字又不裁切，去旋转是唯一不违约束的消除路径。
5. **fp-new-29**（RC-1a 变体；复现：@390 装饰标签右裁 17px、底部 STRIP_COUNT 行被切）
   - `:1` 内层 `h-screen overflow-hidden` → `min-h-screen`（去 `overflow-hidden`；行号无误——main 与内层锁屏 div 同在第 1 行）。
   - `:4` 竖条矩阵外层容器（`absolute inset-0 … overflow-hidden`）去 `overflow-hidden`。
   - **5 个竖条容器全部去 `overflow-hidden`（修订轮更正，第 1 版只写 `:4` 指错了容器）**：`repro-minimal-title-measurements.json` fp-new-29 @390 两条 `clipped` 记录实测——被裁标签「RASTER_S01 // 0.18W」「APEX_NODE」的 `clipBy` 均为 `div.relative h-full flex-1 overflow-hidden`，即 `:6`（Slit 01）与 `:18`（Slit 03）两个竖条容器；绝对定位标签（`:9`/`:15`/`:21`/`:27`/`:33`）的包含块是各自竖条，`:4` 只是矩阵外层、不在标签的直接裁切链上。只动 `:4` 标签仍被竖条裁切，derived 断言必红。统一对 `:6`/`:12`/`:18`/`:24`/`:30` 全部竖条去 `overflow-hidden`（保证「无 overflow hidden 祖先」断言全链路成立；竖条内背景层均为 `absolute inset-0`，去墙无溢出风险）。
   - 各竖条的 `mask-image` 上下渐隐**保留**（线性渐隐是设计装饰，不裁内容几何，非本轮缺陷对象）。标签本身与偏移不动（不删装饰）。
   - **去墙后的几何推算（如实记录）**：两标签将伸出竖条右缘各 17px；按复现测量几何推算（Slit 01 右缘 ≈ 视口左 103px、Slit 03 右缘 ≈ 253px，均远离 390px 视口右缘），伸出部分仍在文档宽度内，`hOverflowDoc=0` 应保持——该推算由 §7 RC-1a 断言实测兜底，若实测出现文档横向溢出，实施者须记录并回到本计划（不得自行改标签偏移）。
6. **fp-new-32**（RC-1a+RC-1e 组合；复现：asis @768 7 项被裁、@390 13 项；长中文 390 被裁 234px，按钮组整块消失）
   - `:1-2` 内层锁屏 `h-screen overflow-hidden` → `min-h-screen`；`:48` 网格裁切墙去 `overflow-hidden`；`:55` 描述去 `line-clamp-3`。`:3` 的 `h-[64vh]` 全景图带**保留**（图片带、object-cover，属设计；被裁的是文字与按钮）。
7. **fp-new-34**（RC-1e 行数钳制隐藏；复现：asis @768/390 隐藏 48/24px，长中文三视口 48/144/72px）
   - `:51`、`:77`、`:103` 三处 `line-clamp-2` 全部移除（描述完整显示、columns 分列自适应增高）。

### 4.2 类二：瀑布流（14 块）

通用手法说明：伪空列的正确消除语义 = 每条目恰一卡一图 + 自适应重排。仓内已有被复现矩阵证实无空列的同族模式：CSS 多列瀑布（`columns-N` + `break-inside-avoid`，wf-old-03/06/09/08/10 实测正确）。网格块统一换成该模式，列数链按原断点映射（`grid-cols-1 sm:2 md:3 lg:4 xl:6` ↔ `columns-1 sm:columns-2 md:columns-3 lg:columns-4 xl:columns-6`）。若派生 `style.css` 缺 `columns/break-inside` 规则则按 §4.1 通用手法增补。**共享渲染器只支持一对 `{{#items}}`（§1 契约亲读），所有重写遵守单循环。**

1. **wf-old-01**（RC-2a 列当条目+自重复 ×3；复现：15 img=5×3，xl 尾空 1 列、lg 尾空 3 列）
   - `:7-19` 循环体「整列 3 img」重写为每条目 1 卡 1 img（保留原 `h-[480px]/h-[320px]` 画幅与 object-cover）；`:4` 网格 → columns 多列瀑布（列数链同上映射）+ 卡加 `break-inside-avoid`。
2. **wf-old-07**（同 RC-2a ×4 变体；20 img=5×4）——`:8-23` 同上重写；`:5` → `columns-1 sm:columns-2 md:columns-3 lg:columns-4 xl:columns-5`。
3. **wf-old-13**（RC-2a 横排簇变体；15 img=5×3 同图三现；无空列）
   - `:62-119` 循环体每簇 3 img → 1 img（簇宽 `w-[480px]` 与横滚容器保留）；`:12`「INDEX: 72 EXP」与 `:161`「72 EXPOSURES IN ARCHIVE」计数中性化（见 RC-2f 文案原则）。
   - **死按钮 span 化（修订轮新增）**：`:18` DENSE、`:20` COMPACT（模式切换）与 `:29` Pan Left、`:32` Pan Right（平移）4 个 button——`repro-waterfall.md:18` 点名该块按钮全部无行为（适配期剥除了 script），button → span 中性标签（去可点假象、保留文字视觉），纳入 RC-2f 的 `button==0` 块清单。
4. **wf-old-04**（RC-2b 固定跨列系统性空列；每行右端必空 1 列）
   - `:36` 去 `lg:col-span-2`；`:32` 网格 → columns 瀑布（`columns-1 md:columns-2 lg:columns-3`）；`:61`「INDEX 08 / 24」、`:11`「24 ENTRIES CURATED」、`:42` `PH-#{{item.counter}}5` 拼接、`:57`「FETCH NEXT BATCH [08 - 16]」计数中性化；`:16`/`:20`/`:56` 3 个死按钮（复现证据记载无行为，含 load-more）button → span 中性标签（去可点假象、保留文字视觉）。
5. **wf-old-11**（RC-2b 2×2 跨格伪空列 + 均质化；xl 尾空 2 格）
   - `:8` 去 `sm:col-span-2 row-span-2`；`:4` 网格 → columns 瀑布（`columns-1 sm:columns-2 md:columns-3 lg:columns-4 xl:columns-6`）+ `break-inside-avoid`；错落感用派生 CSS `nth-child` 画幅交替恢复（与 RC-2e 同手段）。
6. **wf-old-02**（RC-2c 无循环 22 索引占位写死；真实项目 <22 张即整块不渲染——`block-markers.ts:49`+`block-render.ts:74-75,:98-99` 契约）
   - 22 个 `{{item.N.image}}` 格重写为 `{{#items}}` 单循环每条目 1 格 1 图；容器 → columns 瀑布（`columns-2 md:columns-4 xl:columns-6`，对应原 6/4/2 断点倒序）。任何条目数可渲染；派生预览出 5 条目与 22 条目两版（§6）。
   - **格子最终形态（修订轮写明）**：源块全文 0 个 `<img>`（`grep -c` 实测），22 格均为 `bg-cover bg-center` + 内联 `style="background-image: url('{{item.N.image}}')"` 的 div——重写时**保留背景图 div 形态**（最小改动、视觉形态不变），仅把 22 个写死索引格换成 `{{#items}}` 循环内 1 格 1 背景图（`background-image: url('{{item.image}}')`）。因此 §7 RC-2c 断言相应改为「已解析背景图格子数==条目数」（不按 img 元素计数，第 1 版断言按 img 计数在修复后必为 0≠条目数，属断言与形态脱节）。
7. **wf-old-14**（RC-2d 仅首行走数据，二/三行 10 个幽灵卡实测塌缩为 2px 细条）
   - `:59-79` TIER_01 循环保留；`:81-141` TIER_02 与 `:143-203` TIER_03 手写幽灵卡**删除**。
   - **最终形态（修订轮改定：每条目 1 卡，5 卡 5 图）**：因渲染器契约仅支持一对循环（§1 契约亲读），第 1 版「15 卡（每条目 3 卡）流成 3×5」与 §7「img 总数==5」互斥——15 卡则 img=15 断言红；若改 5 卡，第 1 版的**区间档** nth-child（`-n+5`/`n+6..10`/`n+11`）在 5 卡下后两区段无卡，画幅高度集合 size==1，「size>1」断言红。两读必居其一红，修订为：三行合并为**单区单循环 5 卡**（TIER_01 行标签保留、TIER_02/TIER_03 幽灵行标签随空卡移除并如实记录），外层网格 `grid-cols-2 md:grid-cols-3 lg:grid-cols-5`；错落感改用**循环档**画幅交替——派生 CSS `:nth-child(3n+1)`/`:nth-child(3n+2)`/`:nth-child(3n)` 三档画幅高（5 卡下三档各有卡：1,4 / 2,5 / 3，画幅高度集合 size=3>1 成立），与 wf-old-15/16 同手段。
   - **失实计数与死控件补齐（修订轮新增）**：除 `:216`「TOTAL ENTRIES: 72」外，复现证据（`repro-waterfall.md:78`）还记载 `:18`「ALL 72」计数徽标、`:22`「ARCHITECTURE 24」计数徽标、`:224`「15%」死进度读数（脚本剥除后永不更新的写死状态）——三项一并按 RC-2f 文案原则中性化/移除读数（保留进度条轨道视觉），改前→改后在实施记录列明。
   - **死按钮 span 化**：`:15`/`:20`/`:24`/`:28`/`:32` 5 个过滤器按钮与 `:46`/`:49` 左右滑动按钮共 7 个（`repro-waterfall.md:18` 点名无行为）→ span 中性标签（去可点假象、保留文字视觉），纳入 RC-2f 的 `button==0` 块清单。
   - 结构变化如实记录：三行各自重复全部条目的原版式在单循环契约下不可表达（多对循环会在产物残留 `{{#items}}` 字面标记），改为条目驱动的等价节奏；若主会话要求保留 15 卡三行版式，属 §12 拍板项 2，须决策后再改断言，不得带矛盾进实施。
8. **wf-old-15**（RC-2d 下轨 12 手写空画框）——`:14-51` 下轨空框移除，双轨合并为**单条横滚轨 + 单循环**（`:6-10` 上轨循环体为准），卡画幅用 nth-child **循环档**两档交替（如 odd/even，修订轮写明：不得用依赖条目数的位置区间档）保留错落（复用 `:15` 一带的 `flex-none aspect-*` 卡结构）。
9. **wf-old-16**（RC-2d Tier2/3 共 16 空框）——`:15-39`、`:42-66` 空框移除，三层合并为单轨单循环 + nth-child **循环档**三档（`3n+1`/`3n+2`/`3n`，5 卡下三档各有卡；修订轮写明：不得用位置区间档）。
10. **wf-old-10-mosaic**（RC-2f 布局正确、内容失真）——`:23`「42/42 EXPOSURES」中性化；`:15/:17/:19` 三个死过滤器按钮 button → span 中性标签。布局类零改动。
11. **wf-old-08**（RC-2e 均质化；5 卡等高 342px）——`:57` 画幅类保留，派生 CSS 追加 nth-child 画幅交替（如 5 档循环 `3/4, 1/1, 4/5, 3/4, 16/10`）恢复错落；`:41`「5 COLUMNS ACTIVE」、`:116`「10/120 RECORDS SHOWN」中性化。
12. **wf-old-03 / 06 / 09**（RC-2e 同根因组）——`:64`/`:56`/`:60` 画幅类保留 + 派生 CSS nth-child 交替；写死计数中性化：wf-old-03 `:108`「Showing 8 of 72 Entries」与 `:11` 72 徽标、wf-old-06 `:97`「INDEX 01-08」/`:99`「TOTAL 72 ARCHIVED WORKS」。
13. **RC-2f 失实计数文案统一原则**：写死的 72/24/120/42/8 等数字与实际条目数（5）无关，属虚报数据而非视觉装饰——改写为不含计数的等义短语（如「TOTAL 72 ARCHIVED WORKS」→「ARCHIVED WORKS」），保留版面文字节奏；逐块改前→改后文案在实施记录中列明，断言逐条核对（§7 RC-2f）。
   - **死控件 span 化的范围清单（修订轮收紧，第 1 版「一律」表述与断言互相矛盾）**：仅对**复现证据记载为死控件**的四块做 span 化——wf-old-04（3 个视图/加载按钮）、wf-old-10-mosaic（3 个过滤器按钮）、wf-old-13（4 个模式/平移按钮）、wf-old-14（7 个过滤器/滑动按钮）；`repro-waterfall.md:18` 是唯一死控件出处。**其余含 button 的 14 块一律不动**：类一 fp-new-08/29/32/34 的按钮组是 RC-1a「按钮组 ink box」断言的核对对象（fp-new-32 按钮组被裁正是复现缺陷），span 化会使断言失去核对对象、超出本轮授权；wf-old-03/06/08/09 与类三 fp-new-05/10/19/24/28/30 的按钮虽同为静态无脚本产物，但其复现缺陷（均质化/遮挡）与按钮无关、证据未把其按钮记为失实项，不在本轮修复范围（如将来处理，须另行授权）。§7 RC-2f 的 `button==0` 断言只作用于上述四块清单。
   - **失实文案全集（断言按此逐条枚举，与各块修复清单一一对应）**：wf-old-04 `:61`「INDEX 08 / 24」、`:11`「24 ENTRIES CURATED」、`:57`「FETCH NEXT BATCH [08 - 16]」、`:42`「PH-#{{item.counter}}5」拼接；wf-old-13 `:12`「INDEX: 72 EXP」、`:161`「72 EXPOSURES IN ARCHIVE」；wf-old-14 `:216`「TOTAL ENTRIES: 72」、`:18`「72」徽标、`:22`「24」徽标、`:224`「15%」读数；wf-old-10-mosaic `:23`「RAW_INDEX: 42/42 EXPOSURES」；wf-old-08 `:41`「5 COLUMNS ACTIVE」、`:116`「STREAM_FEED: 10/120 RECORDS SHOWN」；wf-old-06 `:97`「INDEX 01-08」、`:99`「TOTAL 72 ARCHIVED WORKS」；wf-old-03 `:108`「Showing 8 of 72 Entries」、`:11`「72」过滤器徽标；fp-new-05 `:127`「MASK: ELLIPSE_CENTER」（类三）。

### 4.3 类三：椭圆渐变/镜像压照片（6 块）

约束对照：执行令明许「只改被证实的遮挡根因，不删除所有正常装饰」。以下仅移除 A/B 去层对照**证实遮挡**的层；mask 移除必须同时移除 `[mask-image:…]` 与 `[-webkit-mask-image:…]` 两个配对类（grep 实测两类并存）。

1. **fp-new-28**（三层渐变叠加压双照片；A/B strippedCount=3 照片整幅清晰）——移除 `:9` 纵向、`:10` 椭圆径向、`:11` 横向三个 `absolute inset-0` 遮挡层（`:10` 已亲验，`:9`/`:11` 行号出自复现证据）；两照片层与版式不动。
2. **fp-new-30**（镜像 + 双侧渐变压顶；镜像像素探针 flipDiff=0 实锤、A/B strippedCount=5）——`:70` 右幅照片层去 `scale-x-[-1]`；`:72-73` 右幅两渐变层与 `:9-:10` 左幅渐变层移除（`:70` 已亲验，其余行号出自复现证据）；PLATE A/B 版式保留。
3. **fp-new-24**（椭圆遮罩挖空中心 0-38%；A/B 还原后怀表整幅清晰）——`:4` 移除 mask 两配对类，照片完整显示。
4. **fp-new-10**（挖空 0-24%，幅度中等）——`:5` 同上移除。
5. **fp-new-19**（挖空 0-20%，参数最温和；照片层实测 616×638 内容框非全幅）——`:36` 同上移除。
6. **fp-new-05**（反向椭圆溶解 + 圆环装饰 + 失实标签）——`:34` 照片层 mask 两配对类移除（边缘溶解消除、照片完整矩形）；`:37` 圆环层 mask **保留**（细线装饰、A/B 未单独证实其遮挡照片主体）；`:127`「MASK: ELLIPSE_CENTER」标签在 mask 移除后失实，按 RC-2f 同原则移除该一处标签并记录。

## 5. 派生层目录、清单与源指纹绑定

目录（全部新建，不覆盖任何既有文件；`--sync` 遇目标已存在立即报错退出）：

```
apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/
├── derived/<块ID>/index.html          # 源 index.html 的复制件 + 最小修复
├── derived/<块ID>/style.css           # 源 style.css 的复制件（类三通常零改动）
└── derived/manifest.json              # 清单：绑定源/派生 SHA-256（全量 64 位）+ 改动摘要
```

源指纹表（计划员实测 SHA-256 前 16 位；实施时 `--sync` 复算**全量 64 位**写入 manifest，以复算值为准，前 16 位用于冷审比对）：

| 块ID | index.html | style.css |
| --- | --- | --- |
| hl-new-50 | 7ddd44bdd135d88a | 8843376cdfc13588 |
| hl-new-51 | a4eceba754a01c66 | 7caad6dbaf26b448 |
| hl-new-56 | eb6aee014a0bfe09 | 31232dac11f2c35d |
| fp-new-08 | b76c816c1c8b0982 | d6fdf7f914b3363e |
| fp-new-29 | cd70fef929368650 | 1e035134b715c856 |
| fp-new-32 | 69b2791b7ec35e3b | 7afcb89fcd78c563 |
| fp-new-34 | 45a2b84c16e5e821 | 499b0f53f46bd215 |
| wf-old-01 | 5b00511544bec2fb | 057dcb30dea42ac1 |
| wf-old-02 | 109590191a23283a | ae25f756b7a2f38a |
| wf-old-03 | bc0702ce05a6ec8d | 941efa5c0c72a6a0 |
| wf-old-04 | f32905283738b016 | 4e19e357ce02f23e |
| wf-old-06 | 8f92c75a52638d47 | 2620a5376ef3c1ca |
| wf-old-07 | 01341060115fe8d8 | b9b518495d333c55 |
| wf-old-08 | f941427e2731a32e | a210e0cb3fa1236a |
| wf-old-09 | 52c8fb13cec1cde6 | 796c004aa36fa3d5 |
| wf-old-10-mosaic | f2e4a9672b889ddc | cf938f736ae2519c |
| wf-old-11 | 71121c37734dcf6f | 701b3c44cd72a801 |
| wf-old-13 | 6dac47f7ce213701 | 34f2abb95a0ba3bc |
| wf-old-14 | f37a07b9bc197b30 | e266abe3ba6a44cb |
| wf-old-15 | fe395ae13ad7f503 | bff94cf06486fc6c |
| wf-old-16 | 1a484e8f16012ce1 | b49564789f03537c |
| fp-new-05 | a8c405a52b3bd5cd | fe799886744b53cd |
| fp-new-10 | d7da1dc7fbf06ba8 | 177bd496eb4b0e12 |
| fp-new-19 | 715c281b8aaf0081 | 7e568a2ed60890f4 |
| fp-new-24 | d6e6643813c4c856 | dfed79765f1e4e1e |
| fp-new-28 | a2ee775c48ccdf71 | f5ecd834046c8692 |
| fp-new-30 | c53af5a17eb92973 | 661e3d20da1789c0 |

清单 schema（manifest.json）：`{ generatedBy: "scripts/w16-s7-p8-build-derived.mjs", entries: [{ id, files: [{ role: "index.html"|"style.css", sourceRelPath, sourceSha256, derivedRelPath, derivedSha256, editSummary }] }] }`——不含时间戳（保证确定性重建可比字节）。

## 6. 派生产物确定性重建：生成脚本与 --verify

新脚本 `scripts/w16-s7-p8-build-derived.mjs`（Node 直跑，零新依赖），四个互斥模式：

- `--sync`：按 §5 清单把源两文件复制到 `derived/<id>/`（目标存在即报错，不覆盖）；复制时复算并落全量 SHA-256 进 manifest。
- `--render --write`：确定性生成修复后预览页到 `previews/repaired/<id>.html`：
  1. 读派生模板，用内置最小渲染器展开——语义对齐 `block-render.ts:66-96`（仅一对 `{{#items}}`；`counter`=(序号+1) 补零两位、`index`=(序号+1)、image/alt/title 透传；索引式占位仅无循环时支持；渲染产物含 `{{` 即报错，同 P7 `renderPreviewContent:950` 先例）。
  2. 条目供给：读 `review-assets/w16-s7-p6-asset-review/cross-index.json` 的 `images.selected`（实测 32 项），按 bucket 去重取 5 条（复用 P7 `scripts/w16-s7-p7-human-review.mjs:916-946` 的 makeItem/去重口径），图址按 `previews/repaired/` 深度相对化为 `../../../w16-s7-p6-asset-review/<sampleImage>`。
  3. 页面壳照抄 P7 结构（§1 亲读）：CSP 禁脚本 + 示例图声明条 + `<link rel="stylesheet" href="../../derived/<id>/style.css">`；实例属性沿用 `w16s3-<id>`（与派生 CSS 作用域匹配）。
  4. 附加页：类一 7 块各出 `<id>-stress.html`（在渲染产物上应用与 `scripts/w16-s7-p8-repro-minimal-title.mjs:52-121` **逐条相同**的探针文案映射，保证与 before 压力页同输入可比）；wf-old-02 另出 `<id>-5items.html` 与 `<id>-22items.html`（取 selected 前 22，证明无写死容量）；其余块样例页即默认页。
  5. 确定性保证：模板、探针映射、条目口径、页面壳全部硬编码于脚本，产物不含时间戳——同输入重跑字节一致。
- `--verify`（只读，零写入）：① manifest 中每个 sourceSha256 与当前源文件复算一致（保护面未漂移）；② 每个 derivedSha256 与派生件复算一致；③ `derived/` 与 `previews/repaired/` 无清单外文件；④ 把预览重算到内存与现存文件逐字节比对一致；⑤ 检查 `block-adapted/` 下 27 个源文件 mtime 前后一致性不做（不可靠），以 SHA 比对为准。任一不符 exit 1。
- 断言配套静态检查 `tests/w16-s7-p8-derived-manifest.mjs`（node 直跑，node:assert，exit 0/1；命名不带 `.test.` 以免被 vitest 捞入——`vitest.config.ts:21` 只收 `tests/**/*.test.ts(x)`，已亲读）：manifest 绑定一致 + 派生/预览目录无清单外文件 + repaired 预览零 `{{` 残留 + 块源文件在保护面内未被改写。

## 7. 根因失败断言（先行，先败后绿）

新文件：`playwright.w16-s7-p8-visual-layout-repair.config.ts`（根目录新配置）+ `tests/e2e/w16-s7-p8-visual-layout-repair.spec.ts`（P6/P7 同款布局：testDir `./tests/e2e`、testMatch 本 spec、webServer 用 `node tests/visual/serve-site.mjs --root <仓根> --port <端口>`，先例 `playwright.w16-s7-p7-human-review.config.ts:37-44`）。端口默认 `TEST_PORTS.presetPort(5)`=4629，支持 `PSB_P8_PORT` 覆盖；跑前 Node net 试绑定探活，占用则依次换 4630/4631 并记录（不终止他人进程）。目标切换：`PSB_P8_TARGET=source`（跑既有复现页，预期**红**）/ `=derived`（跑 repaired 页，预期**绿**并落 after 截图到 `screenshots/after/`）。

每根因的具名用例与断言（断言阈值与复现矩阵测量口径一致，超出即 fail）：

| 根因 | source 侧页面（先败证明） | derived 侧断言（修复后通过） |
| --- | --- | --- |
| RC-1a 锁屏+固定高裁切（hl-new-51/fp-new-29/fp-new-32） | hl-new-51: P7 asis @768（「PERSPECTIV」被裁）；fp-new-29: P7 asis @390（右裁 17px）；fp-new-32: P8 longtitle @390（裁 234px） | asis+stress 三视口：目标文本/按钮组 ink box 不被任何 overflow hidden/clip 祖先裁切（超出 ≤1px）；文档横向溢出 0（hl-new-51 依赖 §4.1.1 断词增补：长词 anywhere 断行后单词完整显示、不再产生文档级溢出）；fp-new-32 描述 `-webkit-line-clamp`=none 且零隐藏 |
| RC-1b 禁换行双侧裁切（hl-new-50） | P8 longtitle @1366（左右各裁 64px） | 三视口 stress：h1 computed white-space=normal、无祖先裁切、首尾字完整 |
| RC-1c 巨字横向越界（hl-new-56） | P7 asis @768（越界 80px） | 三视口：`scrollWidth==clientWidth`（越界 0）、MONOLITH 词断行后完整 |
| RC-1d 旋转+禁换行（fp-new-08） | P7 asis @1366（上裁 43px） | 三视口：标题容器 computed transform=none、white-space=normal、ink box 完整、无祖先裁切 |
| RC-1e 行数钳制（fp-new-34） | P8 longtitle @390（隐藏 144px） | 三视口 stress：三处描述 `-webkit-line-clamp`=none、隐藏量 0 |
| RC-2a 列当条目+自重复（wf-old-01/07/13） | P7 asis @1366（15/20/15 img、地址重复、尾空列） | 1366/1024/768/390：img 数==5、地址无重复；01/07 无全高空列、13 无自重复 |
| RC-2b 固定跨列伪空列（wf-old-04/11） | P7 asis @1366/1024（每行右空 1 列 / 尾空 2 格） | 逐列 top 均有内容（无空列）；04 无 col-span 类、头部计数文案已中性化 |
| RC-2c 无循环索引写死（wf-old-02） | P8 selfrender-5items（6..22 格空白 + 404 演示） | 5items 与 22items 页：**已解析背景图格子数==条目数**（格子保留 `bg-cover` div 形态、非 img 元素——统计 computed `background-image` 指向仓内样例图的格子计数，见 §4.2.6；第 1 版按 img 计数与格子形态脱节，修订轮更正）、零 `{{` 残留、无空列 |
| RC-2d 手写幽灵格/空框（wf-old-14/15/16） | P7 asis @1366（2px 塌缩卡 / 12+16 空框） | img 总数==5（wf-old-14 为单循环 5 卡，见 §4.2.7 修订）、无 img 卡=0、卡宽>100px、画幅高度集合 size>1（**循环档** nth-child 节奏生效：wf-old-14 三档 `3n+1`/`3n+2`/`3n` 在 5 卡下三档各有卡、size=3；15/16 同为循环档，不依赖条目数）、空 flex-none 单元=0 |
| RC-2e 均质化（wf-old-03/06/09/08） | P7 asis @1366（图框高度单一值 397/332/287/342px） | 图框高度集合 size>1；img=5 无重复；无空列 |
| RC-2f 失实计数/死控件（文案断言：§4.2.13 全集所列 wf-old-03/04/06/08/10-mosaic/13/14 七块；button 断言：仅 §4.2.13 四块清单 wf-old-04/10-mosaic/13/14） | P7 asis（42/42、7-COL 死按钮命中） | 逐条文案断言：§4.2.13 失实文案全集（42/42、INDEX 08 / 24、24 ENTRIES CURATED、FETCH NEXT BATCH [08 - 16]、PH-#x5 拼接、INDEX: 72 EXP、72 EXPOSURES IN ARCHIVE、TOTAL ENTRIES: 72、ALL 72 徽标、ARCHITECTURE 24 徽标、15% 读数、Showing 8 of 72、72 徽标、INDEX 01-08、TOTAL 72 ARCHIVED WORKS、5 COLUMNS ACTIVE、10/120 RECORDS SHOWN）在渲染产物中出现次数==0（fp-new-05 的「MASK: ELLIPSE_CENTER」标签已在 RC-3b 行断言，不重复计入）；**仅四块清单内**块根 `button` 元素数==0（清单外块的 button 不检查、不改动——类一按钮组是 RC-1a 核对对象） |
| RC-3a 前景渐变叠加（fp-new-28/fp-new-30 渐变层） | P7 asis @1366（层 rect 全视口、与照片交集 100%） | 按原类串 query 遮挡层计数==0；照片层 rect 保持且无背景含 gradient 的后序覆盖层与其重叠 |
| RC-3b 椭圆遮罩挖空（fp-new-24/10/19/05） | P7 asis @1366（computed mask 检出） | 照片层 computed `mask-image` 与 `-webkit-mask-image` 均 none；fp-new-05 圆环层 mask 保持非 none（装饰未误伤）、失实标签计数==0 |
| RC-3c CSS 镜像（fp-new-30） | P7 asis（transform matrix(-1,0,0,1,0,0)） | 块内无元素 transform 含 matrix(-1 |

**先败跑法**（实施顺序，执行令 §4.4「先加根因失败断言，再做最小修复」）：

```bash
cd E:/project/code/Photography/w16-s7-p8-visual-layout-repair
export CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000 PSB_TEST_PORT_BASE=4620
node scripts/w16-s7-p8-build-derived.mjs --sync          # 复制未改
PSB_P8_TARGET=source pnpm exec playwright test --config playwright.w16-s7-p8-visual-layout-repair.config.ts
# 预期：27 个确认对象对应用例全红（逐条记录首败信息）、对照用例全绿；不得跳过或放宽断言
```

**修复后通过跑法**：应用 §4 修复到派生复制件 → `node scripts/w16-s7-p8-build-derived.mjs --render --write && node scripts/w16-s7-p8-build-derived.mjs --verify` → `PSB_P8_TARGET=derived pnpm exec playwright test --config playwright.w16-s7-p8-visual-layout-repair.config.ts`（全绿 + after 截图）→ `node tests/w16-s7-p8-derived-manifest.mjs`。

**邻近对照（执行令 §5「每个确认对象至少一个邻近未受影响对象」）**：对照块保持源样渲染（asis），断言控制台错误 0、文档横向溢出 0、无新增裁切；线性渐变对照另断言 computed `mask-image` 仍非 none（证明未误伤同设计语言的正常块）。映射表（多对一允许，对照块均不在修复清单）：

- 类一 7 对象 → hl-new-52、hl-new-63、hl-new-68、fp-new-25、fp-new-06（未复现未修复块，轮换映射）
- 类二 14 对象 → wf-old-05、wf-old-12（横滚单轨正常块，轮换映射）
- 类三 6 对象 → fp-new-07、fp-new-09、fp-new-12（线性渐变遮罩设计块，轮换映射）

## 8. 修复后页面如何重新渲染预览

- 预览页产物（只进 P8 目录）：`apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/previews/repaired/<id>.html`（样例文案）与 `<id>-stress.html`（探针文案；wf-old-02 另有 5items/22items）——由 §6 `--render --write` 确定性生成，浏览器直接打开或经静态服务访问。
- 浏览方式（与复现轮同款）：`node tests/visual/serve-site.mjs --root E:/project/code/Photography/w16-s7-p8-visual-layout-repair --port <探活空闲口>`，访问 `http://127.0.0.1:<port>/apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/previews/repaired/<id>.html`。
- 修复后截图（after）：由 `PSB_P8_TARGET=derived` 的 spec 运行落盘——`screenshots/after/<id>-<宽>x<高>.png`（stress，类一）与 `screenshots/after/asis/<id>-<宽>x<高>.png`（样例内容 + 类二/类三全部），三视口 1366×900 / 768×900 / 390×844，对照块同落 asis/ 子目录。执行令 §5 要求截图来自真实浏览器、DOM 断言不能替代可视核验——实施者须对 after 截图逐对象目视核对并在证据文档记录（特别核对 fp-new-30 去渐变后文字对比度）。
- 网络红线复核沿用复现矩阵口径：外网请求 0、字体请求 0、console error 0（预览 CSP 禁脚本天然保证）。

## 9. 回滚（逐文件，依据仓外基线快照）

本轮**零修改既有文件**（唯一例外见下），全部产物为新建，回滚 = 删除新建 + 恢复一处既有文件：

1. 删除本轮新建文件（路径模式全列）：
   - `apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/derived/`（整目录，本轮新建）
   - `…/previews/repaired/`（整目录）
   - `…/screenshots/after/`（整目录，含 asis 子目录）
   - `…/evidence/` 下本轮新增的 `w16-s7-p8-repair-*.md` 与修复后测量 JSON（复现轮的 `repro-*` 文件**不删**）
   - `docs/dev/w16-s7-p8-visual-layout-repair-plan.md`（本计划）
   - `docs/dev/w16-s7-p8-visual-layout-repair-evidence.md`、`-handoff.md` 等本轮新增 w16-s7-p8 前缀文档
   - `scripts/w16-s7-p8-build-derived.mjs`、`tests/e2e/w16-s7-p8-visual-layout-repair.spec.ts`、`tests/w16-s7-p8-derived-manifest.mjs`、`playwright.w16-s7-p8-visual-layout-repair.config.ts`
2. 恢复既有文件：`docs/ROADMAP.md` 若按写域追加了 P8 进度段——从仓外基线逐字节复制回：`cp E:/project/code/Photography/_handoffs/w16-s7-p8-visual-layout-repair/baseline/docs/ROADMAP.md docs/ROADMAP.md`（基线快照含 docs 全量 424 文件，场景封存）。
3. 禁止一切 git 恢复类命令（边界 1）；回滚正确性验证三件套：
   - `git status --porcelain=v1` 条目集与轮始清单比对（修订轮口径补严）：按 §9.1，复现轮的 4 个 `scripts/w16-s7-p8-repro-*.mjs` 与 `evidence/repro-*`、`screenshots/before/`、`previews/` 长标题副本**本轮声明留存、不删**——因此回滚后条目集不可能与轮始基线 616 条完全一致。比对口径为：**排除本轮留存清单（4 个 repro 脚本条目；evidence/screenshots/previews 三者均在未跟踪 review-assets 整树内、不产生状态条目）后**与基线 raw 逐条对照——期望条目集 = 基线 616 + 4 条 repro 脚本 = 620，其余本轮新建项（派生层、repaired 预览、after 截图、spec/配置/脚本、计划与证据文档、ROADMAP 进度段）全部消失，既有 134 修改逐文件 diff 保持原样。
   - P5 封存脚本只读复算：`node E:/project/code/Photography/_handoffs/w16-s7-p5-local-media-fonts-execution-20261117/scripts/protected-surface.mjs`（只读运行）→ 期望 693 文件 / 6,678,906 B / 聚合 `e63840ce433318e0…` 逐字一致。
   - `node scripts/w16-s7-p7-human-review.mjs --verify`（继承完整性，执行令 §6.1）退出码 0。
4. 正反向补丁演练（执行令 §4.8）：在无 `.git` 的仓外副本实际 apply/reverse 往返；真树只做 `git apply --check`，不实际 apply。

## 10. 执行顺序（映射执行令 §4/§6）与终态复核

1. `node scripts/w16-s7-p7-human-review.mjs --verify`（继承完整性）。
2. `--sync` 复制派生件 → 写 spec/配置 → `PSB_P8_TARGET=source` 先败运行并记录首败（§7）。
3. 应用 §4 最小修复 → `--render --write` → `--verify` → `PSB_P8_TARGET=derived` 通过运行（after 截图 + 目视核对）→ `node tests/w16-s7-p8-derived-manifest.mjs`。
4. 定向与全量回归：`pnpm check`（环境变量先行；端口冲突换空闲口记录）；`pnpm docs:check` 前先 `node scripts/check-agent-docs.mjs --write-index`（docs/README.md 只由索引脚本生成）；`git diff --check`。
5. 终态复核：保护面 P5 聚合复算（§9.3）；16 拒收块零进入（对 previews/repaired 与 manifest 做目录名 grep 核对，**16 个拒收 ID** 零命中——修订轮更正，第 1 版误写 17；执行令 `:54`/`:67` 与 §2 列表均为 16）；registry/family.json 隔离状态未触碰；pnpm-lock.yaml SHA-256 = `b0433ec6dfeebff5…`（场景封存值）未变、零依赖新增。
6. 证据/交接/手记落 `docs/dev/w16-s7-p8-visual-layout-repair-*` 前缀新文件；ROADMAP §4 进度段落更新（P8 写域内）。

## 11. 风险与如实声明

- 本计划员未启动浏览器、未跑任何测试与 `pnpm check`；复现结论全部引用复现矩阵材料，计划员亲自复核的是：文件存在性、行号 grep、SHA-256、渲染器契约行号、共享层 grep、P7 预览结构与 P7/P8 脚本能力边界。
- 类一修复依赖「编译 CSS 缺类则手工增补」：实施时按断言（computed 检查）兜底；若某增补规则与既有编译规则冲突导致断言不过，回退为只调整派生 CSS（不动类串）并如实记录。
- fp-new-30/28 移除遮挡层后文字对比度依赖 A/B 证据（stripped 图未记载文字不可读），仍列为 after 截图目视必查项；若目视发现文字对比不足，允许的最小手段是在文字容器自身加背景衬底（不动照片层），并记录。
- wf-old-14/15/16 的「单循环 + nth-child **循环档**节奏」是渲染器单循环契约下的唯一不违约束方案；wf-old-14 修订轮已把「15 卡三行」改为「5 卡单区 + 3n 循环档」（消除与 img==5 断言的互斥），若主会话要求保留「逐行重复全部条目」原版式，需扩展共享渲染器支持多对循环——属契约级变更，超出本轮写域与授权，见 §12 拍板项。
- 修订轮（冷审后）新增的如实披露：hl-new-51 断词增补使长词在小视口可能行内折断（§4.1.1）；fp-new-29 去竖条墙后两标签伸出竖条右缘各 17px、按复现测量几何推算仍在文档宽度内，由断言实测兜底（§4.1.5）；wf-old-14 三行合并单区、TIER_02/TIER_03 幽灵行标签随空卡移除（§4.2.7）；wf-old-02 格子保留背景图 div 形态、RC-2c 断言相应改为背景图格子计数（§4.2.6）。
- 4629-4631 端口占用具时点性（复现时 4629/4630 曾被并行会话占用），跑前探活换口并记录。
- git 状态 620 vs 基线 616 的 +4 已定位为复现轮 4 个脚本（§1），非越界改动。
- 5 个未复现候选「不修复、如实报告」；fp-new-25 孪生说未实测；无任何输出声称用户完成逐项审阅。

## 12. 待拍板项（不阻塞本轮实施，均不要求改保护面/冻结契约/生产登记）

1. **派生层回流授权**：本轮修复全部落在 P8 派生副本，`block-adapted/` 保护面原样不动；派生修复将来是否回流替换 `block-adapted/<id>/`（及以何种流程，如新 ADR）属后续轮次决策，本轮只交付「派生层 + 断言 + 预览」候选。
2. **wf-old-14 结构形态**：本计划修订轮默认实施方案为「单区 5 卡 + 3n 循环档画幅节奏」（条目驱动、无幽灵格、与 img==5 断言一致，不再等待拍板）；若主会话要求保留「三行 × 每行重复全部条目（15 卡 3×5）」原版式，需扩展共享渲染器支持多对循环，契约级变更，须另开决策门并同步改 RC-2d 断言——不得带着矛盾进实施。wf-old-15/16 的单循环 + 循环档方案无此矛盾，不属拍板项。
