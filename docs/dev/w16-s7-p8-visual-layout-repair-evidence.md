---
title: W16 S7 P8 三类视觉问题返修证据
summary: 依据用户三类总体反馈、执行者复现——复现矩阵 27 个确认对象（极简页 7 + 瀑布流 14 块 + 椭圆镜像 6）与 5 个未复现候选 → 先败断言 77 红 / 32 绿 → 27 块派生层最小修复 → 修复后 109/109 全绿 + 207 张 after 截图 → 三类验收 2 过 1 不过（wf-old-13 修复引入结构破坏，验收员实抓）→ 返工轮（2026-11-19）当日修复复验：拼接 keepCloses 0→1、横轨/簇并列断言扩充（破损态先败 3 红 → 转绿）、派生层确定性重建（--verify 与 182 项清单断言过、manifest 差异恰为 wf-old-13），wf-old-13 三视口复验通过 + 邻近 wf-old-01/15 零回归 + 图片高度形态与原页一致性探针，27 块全部过验收口径；含 P8 基线、命令与退出码、视口与网络核对、保护面复核（文档员终测四项只读复核全过）与文档员门禁终跑（验收脚本 4 处 lint 清理后 pnpm check exit 0：233 文件 3,382 passed + 1 skipped）。
status: living
updated: 2026-11-19
sources:
  - docs/dev/w16-s7-p8-visual-layout-repair-plan.md
  - docs/dev/w16-s7-p8-visual-layout-repair-execution-prompt.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/repro-minimal-title.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/repro-waterfall.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/repro-ellipse.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/verify-minimal-title.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/verify-waterfall.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/verify-ellipse.md
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/verify-wf13-rework-metrics.json
  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/verify-wf13-rework-heights-probe.md
---

# W16 S7 P8 三类视觉问题返修证据（复现—实施—验收全轮）

## 0. 定性与 P8 基线

**定性（全轮不变）**：用户只提供了三类总体反馈（极简页文字被裁/溢出、瀑布流伪空列、椭圆渐变与镜像压照片），从未逐项审阅。本文所有对象定位、复现、修复与核验均为执行者（复现员、计划员、冷审员、实施者、验收员）逐项实测；任何输出不声称完成 117 项或 133 项逐项人工审阅。结论性质为**候选**：不提交、不合并、不推送，不关闭 S7/W16，不改生产准入。

**P8 基线（文档员 2026-11-19 终测，命令均为本仓内运行）**：

- `git rev-parse HEAD` → `ef29e08581c124ae2ff48f40c2bfced289c624a0`；`git branch --show-current` → `feat/w16-s7-p8-visual-layout-repair`；`git log --oneline -1` → `ef29e08 merge: Wave 13 收官批汇流（feat/w13-finish）`；`git stash list` 0 行；`git diff --cached --name-only` 0 项。全轮无任何 `add/commit/checkout/reset` 等 git 状态操作。
- `git status --porcelain=v1`：` M` 134 项 + `??` 495 项 = 629 项。与封存基线 616 项的差额恰为本轮 P8 新增的 13 个未跟踪条目（4 个复现脚本 + 计划 + 证据 + 3 个测试件 + review-assets 折叠目录 + 3 个验收脚本），修改集恒为 134。
- `sha256sum pnpm-lock.yaml` → `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`（185,812 B，与场景封存值逐字一致，零依赖新增）。
- `ls E:/ | grep review-assets` 无命中——实施轮曾误落盘根的 `E:/review-assets/`（129 张截图，见 §2.6）确认已整目录删除。

**产物盘点（文档员实测计数）**：

- `apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/derived/` 55 文件（27 块 × index.html + style.css + manifest.json）；`previews/repaired/` 36 份；`screenshots/after/` 207 张 PNG（直层 99 + `asis/` 108）；`screenshots/before/` 145 张 PNG；`evidence/` 14 个文件（复现轮 6 + 验收轮 8）。
- `scripts/` 下 `w16-s7-p8-*.mjs` 8 个（复现 4 + 构建 1 + 验收 3）；`tests/` 3 个（config、spec、manifest 断言）。
- 仓外 `E:/project/code/Photography/_handoffs/w16-s7-p8-visual-layout-repair/`：`baseline/`（P8 开工前快照与 git-status 原始字节封存）+ `tmp/`（两轮断言全量输出、pnpm-check 输出、未跟踪清单等）。

## 1. 复现轮（三类，27 个确认对象 + 5 个未复现候选）

### 1.0 方法与总口径

- 三类各由一名复现员在真实浏览器（Playwright 1.64.1 + chromium，独立无痕上下文）完成静态盘点 + 页面复现；盘点关键词命中只作定位、不算复现，复现以「DOM 矩形测量 + 截图目视」双重确认。
- 只读边界：四保护树与 P6/P7 树零写入；16 个拒收块（目录仅含 rejection.json）以 `[ -f index.html ]` 双重排除，未进入任何候选、预览或截图。
- 端口：按 `PSB_TEST_PORT_BASE=4620` 派生，遇他人进程占用即 net 试绑定探活换口，不终止任何他人进程（详见 §4.2 端口记录）。

### 1.1 类一：极简单图大标题页——文字裁切与溢出（12 条候选：复现 7 / 未复现 5）

复现脚本 `scripts/w16-s7-p8-repro-minimal-title.mjs`（新建可重跑）；12 份长中文标题自渲副本落 `previews/<id>-longtitle.html`（只换标题/描述文本）；截图 72 张（longtitle 36 张在 `screenshots/before/` 直层、asis 36 张在 `before/asis/`）；DOM 测量原始数据 `evidence/repro-minimal-title-measurements.json`（72 条）；逐对象证据 `evidence/repro-minimal-title.md`。

| 对象 | 复现 | 条件与测量 | 根因（path:line） | 修复前截图 |
| --- | --- | --- | --- | --- |
| hl-new-51 | 是 | P7 原预览原样在 768×900 即复现；1366/390 与长中文副本（可断行）未触发 | `apps/site-runtime/block-adapted/hl-new-51/index.html:4` 标题带固定 `h-[35%] overflow-hidden`；:6/:9 两词 `text-[11vw]→sm:text-[8vw]` 右词伸出 18px；:1 根 `h-screen overflow-hidden` 兜底 | `screenshots/before/asis/hl-new-51-768x900.png`（「PERSPECTIV」尾字母 E 被裁） |
| hl-new-50 | 是 | 长中文标题（16 字）自渲副本三视口全中；asis 英文样本未触发 | `index.html:1`（单行文件）`whitespace-nowrap` 禁止换行 + 外层 `justify-center` + 根 `overflow-hidden` 裁切墙 → 双侧对称静默裁切（1366 各 64px / 768 各 36px / 390 各 18px，无滚动条提示） | `before/hl-new-50-1366x900.png`、`before/hl-new-50-768x900.png`、`before/hl-new-50-390x844.png`（首字「山」尾字「记」各被砍半） |
| hl-new-56 | 是 | P7 原预览原样在 768×900（横向越界 80px）与 390×844（越界 12px）；1366 未越界；长中文因中文可断行反而零越界 | `index.html:7` 巨字阶梯 `text-[68px]…xl:text-[210px]` + `:1` 根 `min-h-screen` 无裁切墙 → 不可断行英文长词 MONOLITH 横向越界可见（验收禁止的「越界」形态） | `before/asis/hl-new-56-768x900.png`、`before/asis/hl-new-56-390x844.png` |
| fp-new-08 | 是 | asis 样本三视口全中：1366 h1 顶部已裁 43px、旋转容器伸出 main 左缘 314px；长中文 19 字加重（1366 上端 416px/下端 326px） | `index.html:13` `-rotate-90 origin-center whitespace-nowrap`（旋转+禁止换行，长度变纵向延伸）+ `:2` main `overflow-hidden` 裁切墙 → 标题两端被静默裁掉 | `before/fp-new-08-1366x900.png`、`before/fp-new-08-390x844.png` |
| fp-new-29 | 是 | 仅 390×844 复现；**被裁对象与候选描述不符**——裁的是绝对定位装饰标签（「RASTER_S01 // 0.18W」「APEX_NODE」右缘 17px），标题与正文零裁切；:2 内层 `h-screen overflow-hidden` 锁屏本身成立（main scrollHeight==clientHeight） | 竖条容器 `flex-1 overflow-hidden` 对装饰标签的横向定位裁切 | `before/asis/fp-new-29-390x844.png` |
| fp-new-32 | 是 | asis 在 768（7 项被裁）/390（13 项 + clamp 隐藏 19px）；长中文标题 + 90 字描述自渲副本三视口加重，390 最重被裁 234px | `index.html:48` `flex-1 grid … overflow-hidden` 网格裁切墙（按钮组整块被裁 132–218px）+ `:2` 内层锁屏 + `:3` `h-[64vh]` 全景带 + `:55` `line-clamp-3` | `before/fp-new-32-390x844.png`、`before/fp-new-32-768x900.png`、`before/asis/fp-new-32-390x844.png` |
| fp-new-34 | 是 | asis 英文描述 768（隐藏 48px）/390（24px）；90 字中文描述自渲副本三视口全中（48/144/72px）；1366 asis 未触发 | `index.html:51`、`:77`、`:103` 三处卡片描述 `line-clamp-2`（`style.css:662-666`）——靠隐藏内容而非排版通过，与验收「不靠隐藏内容通过」直接抵触 | `before/fp-new-34-390x844.png`、`before/fp-new-34-768x900.png` |

网络/控制台核对（类一 72 次访问）：控制台错误 0、页面脚本错误 0、HTTP≥400 0、外网请求 0（拦截计数 0）、字体请求 0（请求仅 document 72 / stylesheet 72 / image 138，标题均为系统字体）。端口：4629/4630 被并行会话同类服务占用（netstat 实测 PID 32520/23044），改用 4631，跑完确认释放。

**类一未复现 5 个候选（不修复、仅作邻近对照）**：

- hl-new-63：写死 `h-[520px] sm:h-[640px] lg:h-[820px]`（`index.html:5` 一带，类实测存在）在 900/844 高度视口下未被内容超出，探针两行标题放得下；更长标题（约 4 行以上）机制仍在但现实长度未触发。
- hl-new-52：巨字换行后两标题带总高约 446px，远小于 900px 锁屏列。
- hl-new-68：`break-words` 兜住断行，3 行约 459px 未触顶，底对齐向上溢出未发生。
- fp-new-25：`text-[clamp(2.75rem,7vw,6.25rem)]` 标题正常换行且根节点无裁切墙；候选所称与 fp-old-30「逐字孪生」本轮未做 diff 实测。
- fp-new-06：卡片 `min-h-[380px] lg:h-[460px] overflow-hidden` 内内容装得下，探针加长标签也未触发。
- 共同原因：中文逐字可断行 + 视口高度余量充足，现实长度内容未触及写死阈值。以上均为浏览器实测零裁切零越界后如实标注，未做任何推断性修改。

### 1.2 类二：瀑布流照片展列（12 条候选 / 覆盖 14 块，全部复现）

复现脚本 `scripts/w16-s7-p8-repro-waterfall.mjs`（新建，支持 REPRO_VIEWPORTS / REPRO_ONLY / REPRO_METRICS_SUFFIX 环境变量）；chromium 156.0.8078.4 冒烟启动成功；视口 1366×900 / 1024×900（lg 补测）/ 768×900 / 390×844；懒加载经整页逐屏滚动 + 横向容器滚动触发。证据 `evidence/repro-waterfall.md` 与测量原始数据 `evidence/repro-waterfall-metrics.json`、`repro-waterfall-metrics-lg1024.json`。页面均取 P7 派生预览（5 条目样例），wf-old-02 另有自渲演示副本。

| 对象 | 复现 | 实测要点 | 根因（path:line） |
| --- | --- | --- | --- |
| wf-old-01 | 是 | img=15=5 条目×3 同图自重复；1366 六列尾行空 1 列（rightGap≈224.3px）、1024 lg 尾空 3、768 尾空 1、390 单列无空 | `block-adapted/wf-old-01/index.html:4`（xl:grid-cols-6）+ `:7-19` 循环体每条目输出一列 3 个 img 共用 `{{item.image}}`；共享渲染器按条目数原样重复（`packages/templates/src/block-render.ts:95`，契约履行正确，缺陷在块模板把「列」当「条目」写） |
| wf-old-07 | 是 | img=20=5×4；1366（xl 5 列）恰满一行无空列、1024 尾空 3、768 尾空 2 | `index.html:5`（xl:grid-cols-5）+ `:8-23` 每条目列内 4 个 img 同用 `{{item.image}}`，同 wf-old-01 模式 |
| wf-old-13 | 是 | img=15=5×3；每 480px 簇上轨 1 张 + 下轨左右两半同一张照片；无空列无横向溢出；写死文案 `:12`「INDEX: 72 EXP (8 LOADED)」与 `:161`「72 EXPOSURES IN ARCHIVE」探针命中 | `index.html:62-119` 循环体每迭代输出 w-[480px] 簇，`:66`/`:97`/`:108` 三处 img 同 src |
| wf-old-04 | 是 | 1366 实测 3 列、每条目跨 2 列、每行右端固定空 1 列（rightGap=428.7px）；1024 同构（314.7px）；写死文案三条探针命中 | `index.html:32`（lg:grid-cols-3）+ `:36`（每条目 lg:col-span-2）→ 每行 2 列占用 + 1 列固定空位；另 `:61` INDEX 08 / 24、`:42` PH-#{{item.counter}}5 拼接 |
| wf-old-11 | 是 | 1366 六列尾行空 2 格（trailingEmptyCols=2）、1024 尾空 2、768 rightGap=252.7px；5 条目画幅全同（2×2），「非对称马赛克」失真 | `index.html:4`（xl:grid-cols-6 + 固定行高）+ `:8`（每条目 sm:col-span-2 row-span-2） |
| wf-old-02 | 是（真缺陷由源码 + 演示副本证实） | 派生预览 22 格 24 列单位三视口全整除、无伪空列（**候选空列子猜想未复现并修正**：漏算 `:38`/`:82` 两个 col-span-2 宽格）；自渲 5items 演示副本第 6..22 格全空白 + 51 条控制台 404（演示副本故意保留） | `index.html` 全文无 `{{#items}}` 循环，22 个索引式占位 `{{item.0.image}}…{{item.21.image}}` 写死 22 格；`packages/templates/src/block-markers.ts:49`（无循环时索引须 0..N-1 连续）+ `block-render.ts:73-75`（越界报错）+ `:98-99`（整块按 index.html 缺失不渲染）——真实项目照片不足 22 张即整块不渲染 |
| wf-old-14 | 是 | 首行 5 张真卡有图；TIER_02/03 十卡实测全部无 img 且塌缩为 2px 宽细条（widths=[2,2,2,2,2]×2）——比候选「空白空壳卡」**更严重**，第二三行近乎整行空白；TOTAL ENTRIES: 72 命中 | `index.html:59-79` 仅 TIER_01 走 `{{#items}}`；`:81-141`、`:143-203` 两行手写 5+5 卡（`:87`/`:98`/`:109`/`:120`/`:131`/`:149`/`:160`/`:171`/`:182`/`:193`），无 img 亦无宽度类 |
| wf-old-15 | 是 | 上轨 5 张真图；下轨 12 子项全无 img（withImg=0/12），空框有真实宽度 243~756px | `index.html:6-10` 上轨 `{{#items}}` + `:14-51` Track B 手写 12 个空 div（`:15`/:18/:21/…/:48） |
| wf-old-16 | 是 | Tier 2 实测 8 子项全无 img（宽 255~793px）、Tier 3 同，合计 16 个空白画框 | `index.html:7-11` Tier 1 `{{#items}}` + `:15-39`、`:42-66` 手写 8+8 空框 |
| wf-old-10-mosaic | 是 | 布局正确：CSS 多列 6 列、5 条目自动均分无伪空列、高度互不相同；失真在内容层：「42/42 EXPOSURES」写死、7-COL ALL/MONO/ARCH 三按钮无行为 | `index.html:23` 写死统计；`:15`/:17/:19 过滤按钮无行为（适配期脚本剥除，`block-render.ts:177-182` 禁 script） |
| wf-old-08 | 是 | 1366 五列、5 个图框高度全部 342px（单一值）→ 等高退化均匀栅格；写死「5 COLUMNS ACTIVE」「10/120」命中 | `index.html:46`（columns 分列链，分列本身正确）+ `:57` 每卡固定 `aspect-[3/4]` |
| wf-old-03（覆盖 06/09） | 是 | 三块图框高度均为单一值：03 四列 397px、06 五列 332px、09 六列 287px——错落消除；03「Showing 8 of 72 Entries」与 06「INDEX 01-08」「TOTAL 72」写死统计命中 | 同组根因：columns 自动分列 + 循环体内单卡固定 `aspect-[3/4]`（03 `:59`+:64、06 `:51`+:56、09 `:55`+:60） |

排除说明：wf-old-05 / wf-old-12 为横滚单轨机制（条目数自适应、5 图无空框），不构成候选，复现与验收两轮均作邻近对照确认零回归。网络核对（15 页×3 视口 + 4 页×1）：非 127.0.0.1 请求 0、字体请求 0（并以 grep 复核 system-fonts 无 @font-face）、页面脚本错误 0、页面横向溢出 0；唯一控制台错误为 wf-old-02 自渲演示副本 51 条 404（故意保留的未解析占位符，非产品渲染输出）。端口：自启 4630 静态服务（4629 被他人进程 PID 32520 占用，绕开），跑完已停。边界：结束时修改跟踪文件 134 不变，六个只读路径 `git diff --stat` 输出为空。

### 1.3 类三：椭圆渐变遮挡 / 镜像压照片（6 块，全部复现，含 A/B 去遮挡对照）

脚本 `scripts/w16-s7-p8-repro-ellipse.mjs`（三视口截图 + 网络拦截 + 控制台收集 + DOM 测量 + 运行时去遮挡层 A/B 对照）与 `scripts/w16-s7-p8-repro-ellipse-mirror-probe.mjs`（fp-new-30 镜像像素探针）。页面取 P7 树内 derived 预览（六候选全部实测存在），照片为 P7 本地示例填充。截图 24 张（每对象 3 视口正图 + 1366×900 stripped 对照，PNG 头逐张校验 24/24）；测量 `evidence/repro-ellipse-measurements.json`；证据 `evidence/repro-ellipse.md`。端口 4629（启动前探活空闲，结束后 000 确认退出）。

| 对象 | 机制（path:line） | A/B 对照实测 |
| --- | --- | --- |
| fp-new-28 | 前景叠加层（非遮罩）：`index.html:10` 椭圆径向渐变 `bg-[radial-gradient(ellipse…)]` 与 `:9` 纵向、`:11` 横向两层，按 DOM 后序压在 `:5`/`:7` 两照片之上；`style.css:837-838` 编译生效；源头同款 `design-exports/fp-new-28/index.html:10` | 三层 computed background-image 均为 gradient、rect 全视口 (0,36,1366,900)；移除三层（strippedCount=3）后照片整幅清晰；390×844 下照片区几乎全黑 |
| fp-new-30 | 镜像 + 渐变压顶：`index.html:70` 右幅 `scale-x-[-1]` 整幅镜像（实测 matrix(-1,0,0,1,0,0)，全 85 块唯一 CSS 镜像命中）；`:72-73` 两渐变层压顶（**实测修正：报告所写 :71-72 中 :71 为注释行**）；源头同款 | 像素探针：还原 transform 后画面与原画面水平翻转逐像素一致（flipDiff=0，directDiff=12.6%）；移除镜像 + 渐变（strippedCount=5）后右幅压黑消除；fp-new-29/36 的 rotate-180 核查为竖排文字装饰、非照片镜像 |
| fp-new-24 | 遮罩挖空（参数最激进）：`index.html:4` `mask-image:radial-gradient(ellipse…transparent_0%,transparent_38%…)`，中心 38% 完全透明；`style.css:1135-1139` 生效；源头同款 | 原版画面正中巨大透明空洞、怀表主体不可见仅存边缘环带；还原 mask（strippedCount=1）后表盘/罗马数字/指针/链条全部清晰；390×844 只剩右上残影 |
| fp-new-05 | 反向椭圆渐隐 + 圆环叠加：`index.html:34` 照片层 mask（中心实、边缘 76% 全透明）+ opacity-95；`:37` 圆环层 mask；`:127`「MASK: ELLIPSE_CENTER」标签（TreeWalker 实测文档 Y=1285）；源头同款 | 移除两层 mask（strippedCount=2）后照片显出完整矩形边界；该块为六候选中唯一非照片详情类（category=custom 字段来自候选清单、未在产物中核到，如实注明来源） |
| fp-new-10 | 遮罩挖空（较温和）：`index.html:5` transparent_0%~24%；`style.css` mask-image 5 处已编译；源头同款 | computed mask 检出（照片层 rect (0,36,1366,900)）；**视觉幅度如实记为中等**——挖空核心区恰好被页面中央卡片遮挡，可见影响在环带 |
| fp-new-19 | 遮罩挖空（最温和）：`index.html:36` transparent_0%~20%（`:35` 注释「Inward Radial Fade」）；源头同款 | **实测修正：照片层 rect (33,173,616,638) 为左列内容照片框，非报告所称「全幅」**；A/B 反差强烈：原版照片框几乎全黑，还原后整幅清晰 |

网络/控制台核对（六候选一致）：外网请求 0、字体请求 0、console error 0、pageerror 0。过程修正（如实记录）：首轮 stripped 对照误截于循环末视口（390×844）与 1366×900 命名不符，已独立一轮重跑覆盖并逐张校验尺寸；镜像探针首轮未隔离覆盖层致 flipDiff=36.3%，修正为隐藏兄弟节点后 flipDiff=0。

**本类总数维持 6 的排除依据**：85 个适配块全量扫描三类关键词（`mask-image:radial-gradient(ellipse` / `bg-[radial-gradient(ellipse` / `scale-x-[-1]`）无漏网；初查线索 `rounded-full` 在 block-adapted 85 块 index.html、各块 style.css、previews 255 文件、block-drafts 101 目录、design-exports 315 文件中 grep 全部零命中——**该线索在本树不可复现**，实际椭圆形态只有上述两种写法；design-exports 中 ellipse 命中 6 个，其中 fp-new-15 已拒收（cross-index.json status=rejected）按硬边界排除；线性渐变遮罩照片 10 块与 mix-blend 大字 3 块为同设计语言近邻（非椭圆/镜像），不进候选、在实施与验收中作对照块确认未被误伤。

### 1.4 共享层结论（三类一致）

- 类一、类三无共享根因：`apps/site-runtime/templates/`（9 个纯样式模板族，无 HTML 标记）与 `apps/site-runtime/src/`（index.ts 8 行 + resource-source.ts 91 行纯文件装载）中 grep 相关机制关键词均零命中（冷审复核唯一命中为 `templates/editorial-archival/styles/editorial-archival.css:45` 注释文字）；问题类串全部在各块 `block-adapted/<id>/index.html` 自带，源头多为 `design-exports/<id>/` 原始设计稿。
- 类二共享渲染链（`packages/templates/src/block-markers.ts` / `block-render.ts`、`packages/site-runtime/src/blocks.ts:187-193`）行为为契约履行正确，缺陷主体在各块模板把「列/簇/画框」当「条目」写或写死数量；渲染器本体不修。
- 因此三类修复归属均为 `block-adapted` 派生层逐块——该目录为只读保护面，实施轮以 `review-assets/w16-s7-p8-visual-layout-repair/derived/` 版本化修复副本承载（见 §2），是否回流原位属后续拍板项（见手记）。

## 2. 实施轮（计划 → 先败 → 修复 → 全绿）

依据冷审通过的实施计划 `docs/dev/w16-s7-p8-visual-layout-repair-plan.md` 与执行令 `docs/dev/w16-s7-p8-visual-layout-repair-execution-prompt.md`。

### 2.1 执行顺序实录（实施者记录）

| 步 | 命令 | 结果 |
| --- | --- | --- |
| 1 | `node scripts/w16-s7-p7-human-review.mjs --verify` | 1224/1224 通过，exit 0 |
| 2 | `node scripts/w16-s7-p8-build-derived.mjs --sync` | 27 块 × 2 文件复制；manifest 源指纹与计划 §5 表 27/27 一致 |
| 3 | `PSB_P8_TARGET=source pnpm exec playwright test --config tests/w16-s7-p8-visual-layout-repair.config.ts` | **77 failed / 32 passed**（exit 1，`tmp/source-run-final.txt`）——先败证明 |
| 4 | `… --apply` → `… --render --write` → `… --verify` | apply 27 块（16 块追 CSS 增补）；render 36 份预览；verify 通过 |
| 5 | `PSB_P8_TARGET=derived pnpm exec playwright test …` | **109 passed / 0 failed**（exit 0，`tmp/derived-run-final.txt`），after 截图落盘 |
| 6 | `node tests/w16-s7-p8-derived-manifest.mjs` | 182 项断言通过 |
| 7 | `pnpm check`（含 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000 PSB_TEST_PORT_BASE=4620`） | 首轮 lint 12 error 逐条修复后全量复跑 exit 0（§2.5） |
| 8 | `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check` | 索引 exit 0、docs:check 十规则 exit 0、diff --check exit 0 |

### 2.2 先败断言（source 侧，对既有复现页）

同一 109 例断言集（`tests/e2e/w16-s7-p8-visual-layout-repair.spec.ts`）对未修复页面（P7 asis 预览 / longtitle 自渲副本 / wf-old-02 自渲演示页，全程只读）运行：**77 红 / 32 绿**，与复现矩阵预测逐条吻合——77 红 = 类一缺陷成立的 16 个块×视口组合（hl-new-51 仅 @768、hl-new-50 stress 三视口、hl-new-56 @768/@390、fp-new-08 三视口、fp-new-29 仅 @390、fp-new-32/34 三视口）+ 类二 47 例 + 类三 14 例；32 绿 = 27 个邻近对照 + 5 个复现矩阵记载的无缺陷组合。首败签名抽查与复现测量逐字一致：hl-new-51@768 exceed.right=18、wf-old-01 img 15≠5、fp-new-24 mask 非 none、fp-new-30 matrix(-1) 命中 1 处。文档员核对 `tmp/source-run-final.txt` 尾部：`32 passed (1.3m)` / `SOURCE FINAL EXIT=1`。

### 2.3 逐根因修复语义（全部落在 derived/ 版本化副本，manifest 绑定源/派生 SHA-256）

- 类一 7 块：锁屏/裁切墙去 `overflow-hidden`、`h-screen`→`min-h-screen`；去 `whitespace-nowrap`；去 `line-clamp` 且固定 vh 卡改 `min-h` 等值类；hl-new-51/56 `break-words` + 派生 CSS `overflow-wrap:anywhere`；字号阶梯全部原样。
- 类二 14 块：网格改 CSS 多列瀑布（列数链按原断点映射，缺 `columns-*/break-inside-*` 工具类按计划通用手法以 `:where([data-psb-instance=…])` 作用域等值增补）；循环体「列/簇当条目」改每条目 1 卡 1 图，画幅节奏改 nth-child 循环档；wf-old-02 索引写死改单循环背景图格（任意条目数可渲染）；wf-old-14/15/16 手写幽灵卡/空框删除合并单区/单轨单循环；§4.2.13 失实计数文案按全集逐条中性化；四块清单内死按钮 button→span（其余块按钮不动）。
- 类三 6 块：证实遮挡的三层渐变（fp-new-28）、`scale-x-[-1]` 镜像 + 四渐变（fp-new-30）、四组照片层椭圆 mask 双配对类（fp-new-24/10/19/05）移除；fp-new-05 圆环装饰 mask 保留、失实标签移除。

### 2.4 四处实施补全 + 渲染层图标替换（均先实测复证，逐处记录于 manifest editSummary）

1. fp-new-32 底区 `h-[36vh]` → `min-h-[36vh]`（去墙后长内容外溢到固定底区之外，与锁屏 min-h 化同一机制）。
2. fp-new-34 三联卡 `h-[62vh] sm:h-[65vh] overflow-hidden` → `min-h` 等值类并去卡内 overflow-hidden（防止隐藏接力到卡片墙）。
3. fp-new-08 标题迁出绝对定位竖轨，改为画廊上方文档流水平标题带（`p8-title-band`，flex-wrap + 原字号阶梯）——仅去旋转后实测 h1 宽 465px 在 80/112px 竖轨内左伸 −192px 越出视口，与被修缺陷同类。
4. wf-old-14 移除进度条死填充 div（保留轨道与 AXIS_X 标签；「15%」读数与填充命中同一死状态）。
5. 渲染层：derived 首轮暴露 fp-new-32（29px）/fp-new-29（97px）/wf-old-06（13px）三处文档横向溢出，溢出元素均为 material-symbols 裸 token 文本；渲染器接入生产 `packages/templates/src/icon-geometry.ts`（单一权威零复制）做裸 token → 内联 SVG 替换，与 P7 预览同约定；替换后三处溢出消失，27 块共 47 处、零裸 token 残留，未改任何块布局类。

### 2.5 全量回归（实施者记录）

- 首轮 `pnpm check` lint 阶段 12 error（全部为本轮新文件与复现轮脚本的机械问题：require-await、多余类型断言、未用变量/导入、复现轮脚本 4 处、配置 parsing error）逐条修复；复现轮 4 个 P8 前缀脚本另经 `npx prettier --write` 纯格式化（行为零改变）。修复后 **`pnpm check` 全量复跑 exit 0**：单测 233 文件 3,382 passed + 1 skipped，与 P7 轮基线逐字一致，零单测回归；apps/studio 3 条既有 warning 维持原状（继承基线未决项，非本轮引入）。
- **文档员门禁终跑（2026-11-19，本文档撰写时实测）**：验收轮三个 verify 脚本（`scripts/w16-s7-p8-verify-minimal-title.mjs`、`-verify-waterfall.mjs`、`-verify-ellipse.mjs`）在实施者终跑门禁**之后**新建，而验收轮声明不跑 pnpm check——文档员首跑 `pnpm check` exit 1，暴露 4 处 lint error：`verify-ellipse.mjs:18` 未用导入 `existsSync`、`:44` 未用函数 `sha256`（连带删除仅被它使用的 `createHash` 导入）、`verify-minimal-title.mjs:20` 未用导入 `createServer`（实际使用的是 `net.createServer`）、`verify-waterfall.mjs:270` 未用赋值 `failures`。均为删除未用导入/函数定义/数组声明的机械清理，行为零改变；其中两文件另经 `pnpm exec prettier --write` 纯格式化。复跑 **`pnpm check`（含 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000 PSB_TEST_PORT_BASE=4620`）exit 0：233 文件 3,382 passed + 1 skipped**，与实施者终态逐字一致（输出存仓外 `tmp/pnpm-check-docwriter-3.txt`，首跑输出 `tmp/pnpm-check-docwriter.txt` 如实保留）。
- `git diff --check` exit 0；`--verify`、manifest、P7 `--verify` 终态复跑全部再次通过。

### 2.6 过程异常与处置（实施者如实记录）

① Playwright worker 重载配置导致端口重探误换口（首轮 109 例全 ERR_CONNECTION_REFUSED），配置改继承生效端口后重跑——测试基建缺陷非断言缺陷；② 首轮 derived 运行 39 失败分解为图标替换缺失、标题迁移、进度条填充、对照块 URL 误随目标切换、截图路径 resolve 前导斜杠误判盘根（129 张误写 `E:/review-assets/…`，已整目录删除并修正）；③ 全部中间产物重跑先删本轮自建目录再重建，未覆盖任何既有文件（`--render --write` 的防覆盖守卫见 `scripts/w16-s7-p8-build-derived.mjs:1315`，验收轮实测该守卫生效）；④ 本机 4632 端口一个本轮自起的诊断服务（PID 49764）由本轮自行 taskkill 终止，除自起进程外未终止任何他人进程。

## 3. 验收轮（三类，验收员独立实测）

### 3.1 类一：验收通过（7/7）

- 自动断言：`PSB_P8_TARGET=derived pnpm exec playwright test --config tests/w16-s7-p8-visual-layout-repair.config.ts` → 109 passed（exit 0），类一 RC-1 21 条 + 邻近对照 15 条全绿。
- 验收员独立补充核对（自建 `scripts/w16-s7-p8-verify-minimal-title.mjs`，与实施者代码相互独立）：57 页（42 类一页 + 15 邻近页）审计全零异常、exit 0——控制台错误 0、页面脚本错误 0、HTTP≥400 0、外网请求 0（拦截计数 0）、字体请求 0、img 未解码页 0、背景图格坏地址 0、文档横向溢出页 0（原始数据 `evidence/verify-minimal-title-decode.json`）；证据 `evidence/verify-minimal-title.md`。
- 截图目视：stress 直层 21 张逐张查看，asis 抽验 7 张，邻近 5 块 @1366 全看，修复前对照 2 张（hl-new-51@768 确见修复前尾字母被裁、fp-new-08@1366 确见原旋转裁切）；其余 asis 视口由逐页 DOM 断言与独立审计覆盖、未谎称全部目视。
- after 截图：`screenshots/after/hl-new-51-{1366x900,768x900,390x844}.png` 等（每对象三视口，stress 直层 + asis 样例）；修复前对照 `screenshots/before/`。
- 残留观察（如实记录、不构成验收口径失败）：fp-new-08 stress 长标题下标题带与右上参数元数据条视觉交叠（字形完整、非裁切/越界/隐藏；交叠现象修复前已存在部分）；fp-new-29 去墙后个别装饰标签 390 视口与正文首行小面积交叠（计划阻断 5 预告的取舍）；hl-new-51/56 英文长词断词点行内折断（计划阻断 1 明示披露）。

### 3.2 类二：11/12 条目通过，wf-old-13 不通过（修复引入的结构破坏，待返工）

通过面实测（54 次加载全部：外网 0、字体 0、控制台错误 0、页面脚本错误 0、HTTP≥400 0、图片解码失败 0、文档横向溢出 0）：全部页面 img==5、唯一地址==5、同图重复组 0；wf-old-02 任意条目数可渲染（5/22 两版背景图格==条目数、零 `{{` 残留零 404）；wf-old-14/15/16 幽灵卡/空框删除后每卡真图；失实文案 16 页探针全过；四块死按钮 button==0；wf-old-05/12 邻近零回归。重渲等价性由 `node scripts/w16-s7-p8-build-derived.mjs --verify` EXIT=0 证明（`--render --write` 未重跑：脚本拒绝覆盖既有预览，硬边界禁止覆盖）。

**不通过项 wf-old-13 三证链**：

1. 源码：修复脚本 `scripts/w16-s7-p8-build-derived.mjs:514-521` 的 splice（`keepCloses: 0`，文档员已亲读该行区间核对）把原始 `apps/site-runtime/block-adapted/wf-old-13/index.html:117-118` 的下轨收口与簇收口两个 `</div>` 一并删除且只回插 0 个；
2. 派生模板 `derived/wf-old-13/index.html` 循环内簇 div 永不闭合，浏览器 DOM 实测第 2-5 簇层层嵌套在簇 1 内，页面横向滚动容器实测 0 个；
3. 三视口截图（`screenshots/after/wf-old-13-{1366x900,768x900,390x844}.png`）全部渲染为约 480px 单列竖排、页面右侧大面积空白，对照 before 为横向五簇；计划与 manifest editSummary 声明的「簇宽 480px 与横滚容器保留」在渲染结果中不成立。实施轮 spec 对 wf-old-13 只断言 img 计数/文案/按钮、未含横轨并列断言，故未拦住。

处置建议（验收员提出，本轮未改动实施者产物）：实施轮返工——keepCloses 改 1 或改删除区间保住簇收口，派生目录为本轮自建可整目录重建后重跑全链，并补横轨并列断言。

验收产物：`scripts/w16-s7-p8-verify-waterfall.mjs`、after 直层 54 张截图、`evidence/verify-waterfall-metrics.json`、`verify-waterfall-metrics-asis.json`、`evidence/verify-waterfall.md`（首轮验收脚本缺陷致测量失败的空壳 metrics 已删并重跑，全程记录于证据 §6.6）。

共性记录（非缺陷判定，留拍板）：样本为 5 条目，凡 1366 下容器为 6 列的块（wf-old-01/11/02 五条目版/10-mosaic/参照块 wf-old-09）第 6 列无内容——5 图填不满 6 列是结构性组合，从未被判空列缺陷的 wf-old-09 修复后同样如此；模板缺陷型伪空列（列当条目、跨列吞列位、行对齐空位）已全部消除。范围外残留（不在计划 §4.2.13 清单、属原设计装饰，未改动）：wf-old-06 顶部「ALL 72」徽标、各块品类徽标计数与分页序号、wf-old-09 页脚「18 OF 144 RENDERED」。

### 3.3 类三：验收通过（6/6）

- 验收员自建 `scripts/w16-s7-p8-verify-ellipse.mjs`（本轮新建）在真实 Chromium 独立上下文执行，EXIT=0：fp-new-28 前景三层渐变叠加层清零（两照片层 1366×585/1366×468 保留）、fp-new-30 镜像清零（scale-x 类=0、computed matrix(-1)=0）且四层渐变清零、fp-new-24/10/19/05 照片层 mask-image 与 -webkit-mask-image 均 none、fp-new-05 装饰环 mask 按设计保留、失实标签全文档 0 次。
- 目视核对 before/after 逐对查看真实截图：六对象照片主体不再被压黑/挖空/镜像（fp-new-30 修复前右幅表盘数字左右反转、修复后自然；fp-new-24 修复前中央巨大透明空洞、修复后整幅清晰）。
- 邻近回归：fp-new-07/09/12（线性渐变遮罩同设计语言、不在修复清单）各 2 视口共 6 次加载，线性遮罩 computed 全部非 none（未被误伤）、零错误零溢出。
- 24 次加载：console error 0、pageerror 0、HTTP≥400 0、外网 0、字体 0；18 张修复页 PNG 头与尺寸逐张校验通过。
- 差异与未跑项（如实）：实施者此前落在 `screenshots/after/asis/` 的既有截图未覆盖、spec 本验收未重跑（避免覆盖既有文件，硬边界禁止），全部断言以独立脚本重新执行；before 与 after 截图照片内容不同系 P7/P8 两代预览页各自本地示例填图来源不同，与遮挡机制无关；fp-new-19 右栏 OPTIC 50mm P… 省略号截断为设计自身 truncate、修复前后一致，非回归。证据 `evidence/verify-ellipse.md` 与 `verify-ellipse-measurements.json`。

## 4. 视口与网络核对汇总

### 4.1 视口

- 全轮统一三视口：1366×900 / 768×900 / 390×844；瀑布流类另补 1024×900（lg 档跨列行为）。
- 触发方式：整页逐屏滚动 + 横向容器滚动到右端触发懒加载；判定依据 = DOM 矩形测量（祖先 overflow-hidden/clip 裁切墙比对、scrollWidth/scrollHeight 差值、-webkit-line-clamp 隐藏量、文档横向越界）+ 截图目视双重确认。

### 4.2 端口记录（全轮零冲突、零终止他人进程）

| 轮次 | 使用端口 | 说明 |
| --- | --- | --- |
| 复现类一 | 4631 | 4629/4630 被并行会话同类服务占用（netstat PID 32520/23044），跑完释放 |
| 复现类二 | 4630（自启自停） | 4629 被他人进程（PID 32520）占用，绕开 |
| 复现类三 | 4629（自启自停，探活 000 确认退出） | 启动时探活空闲 |
| 实施 | 探活自动换口（多数时点 4630） | 4629 多数时点 BUSY（后实测 PID 33608）；另自起 4632 诊断服务已自行终止 |
| 验收类一 | 4631（自启自停，netstat 复核 4630/4631 无监听） | 4629 被他人进程（PID 33608）占用 |
| 验收类二 | 4629（自启自停，复测 FREE） | 当时点空闲 |
| 验收类三 | 4630（自启，结束杀掉自己拉起的子进程，复测 FREE） | 4629 被非本会话进程占用，未动 |

勘验时点说明（场景输入记载，如实保留时点差异）：P7 证据曾记载 4627 被 2026-11-17 起 P5 遗留静态服务占用，P8 勘验时点实测 4620-4640 段监听为零（该服务已退出），仍按硬边界绕开该槽位未使用。

### 4.3 网络红线（三轮合计口径，逐轮数据见 §1/§3）

全轮所有浏览器加载（复现类一 72 页次、类二 19 页次×视口、类三 24 次加载、实施 spec 双态、验收 57+54+24 页次）实测：外网请求 0（拦截计数 0）、字体请求 0、HTTP≥400 0、页面脚本错误 0；唯一例外为 wf-old-02 自渲演示副本故意保留的 51 条 404（演示页顶红条注明非产品渲染输出，已如实记录）。预览页 CSP 禁脚本，控制台错误为 0 的前提之一，如实注明。

## 5. 保护面与边界复核

**文档员终测（2026-11-19，全部亲手运行）**：

1. P5 封存脚本只读复算：`node E:/project/code/Photography/_handoffs/w16-s7-p5-local-media-fonts-execution-20261117/scripts/protected-surface.mjs E:/project/code/Photography/w16-s7-p8-visual-layout-repair` → `files 693 bytes 6678906` / `aggregate e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`，exit 0——与场景封存值逐字一致，四保护树（design-exports 315 / block-drafts 101 / block-adapted 272 / style-families 5）零改写。
2. `node scripts/w16-s7-p7-human-review.mjs --verify` → 对象 133（块 101：适配 85 / 拒收 16；图 32）、registry quarantined 0/0/0、校验 1224/1224 通过、`missing 0 / different 0 / extra 0`，exit 0——P7 树与生产登记零漂移。
3. `node scripts/w16-s7-p8-build-derived.mjs --verify` → 「27 块源/派生哈希一致，36 份预览重算逐字节一致，拒收块 16 个零进入」，exit 0。
4. `node tests/w16-s7-p8-derived-manifest.mjs` → 182 项断言通过（27 块绑定一致、derived/repaired 无清单外文件、36 份预览零占位符、拒收块 16 个零进入），exit 0。
5. `sha256sum pnpm-lock.yaml` → `b0433ec6…`（见 §0），零依赖新增。

各轮记录（验收员/实施者实测，与上述一致）：生产 registry = `apps/site-runtime/style-families/black-gold/family.json`，provenance.status=quarantined、blocks/compositions/fonts 0/0/0、license unknown，全程未触碰；16 个拒收块未进入任何预览、修复或登记（文件名 + 页面实例属性 `w16s3-<拒收ID>` 双向核对）；六个只读路径（四保护树 + w16-s7-p6-asset-review + w16-s7-p7-human-review）`git diff --stat` 输出为空。

## 6. 关键命令与退出码总表（按执行者归档）

| 执行者 | 命令 | 退出码/结果 |
| --- | --- | --- |
| 文档员 | `git rev-parse HEAD` / `git branch --show-current` / `git status --porcelain=v1` 计数 / `git diff --cached --name-only` / `git stash list` | ef29e08…、feat/w16-s7-p8…、134+495=629、0、0 |
| 文档员 | `sha256sum pnpm-lock.yaml` | `b0433ec6…`，exit 0 |
| 文档员 | `node …/protected-surface.mjs <仓根>`（只读） | 693 / 6,678,906 / `e63840ce…`，exit 0 |
| 文档员 | `node scripts/w16-s7-p7-human-review.mjs --verify` | 1224/1224，exit 0 |
| 文档员 | `node scripts/w16-s7-p8-build-derived.mjs --verify` | exit 0 |
| 文档员 | `node tests/w16-s7-p8-derived-manifest.mjs` | 182 项，exit 0 |
| 复现员（三类） | `node scripts/w16-s7-p8-repro-{minimal-title,waterfall,ellipse}.mjs` 等 | 复现矩阵产出（截图/测量 JSON/证据 md，见 §1） |
| 实施者 | `PSB_P8_TARGET=source pnpm exec playwright test --config tests/w16-s7-p8-visual-layout-repair.config.ts` | 77 failed / 32 passed，exit 1（先败，输出 `tmp/source-run-final.txt`） |
| 实施者 | `node scripts/w16-s7-p8-build-derived.mjs --sync / --apply / --render --write` | 27 块 / 36 份预览 |
| 实施者 | `PSB_P8_TARGET=derived pnpm exec playwright test …` | 109 passed / 0 failed，exit 0（输出 `tmp/derived-run-final.txt`） |
| 实施者 | `pnpm check`（含两个环境变量） | 修复后全量复跑 exit 0（233 文件 3,382 passed + 1 skipped） |
| 文档员 | `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check` | 索引 exit 0（375 篇） / exit 0 / exit 0 |
| 文档员 | `pnpm check`（含两个环境变量，终跑） | 首跑 exit 1（验收脚本 4 处未用符号 lint，已最小清理 + prettier 格式化）→ 复跑 exit 0（233 文件 3,382 passed + 1 skipped） |
| 实施者 | `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check` | exit 0 / exit 0 / exit 0 |
| 验收员 | `PSB_P8_TARGET=derived pnpm exec playwright test …`（类一） | 109 passed，exit 0 |
| 验收员 | `node scripts/w16-s7-p8-verify-minimal-title.mjs`（类一独立审计） | 57 页全零异常，exit 0 |
| 验收员 | `node scripts/w16-s7-p8-verify-waterfall.mjs`（类二） | 54 次加载全零异常（wf-old-13 布局破坏由断言+目视三证链判定不通过） |
| 验收员 | `node scripts/w16-s7-p8-verify-ellipse.mjs`（类三） | EXIT=0，断言全过 |
| 验收员 | `node scripts/w16-s7-p8-build-derived.mjs --render --write`（重渲尝试） | exit 1——被脚本防覆盖守卫拦截（`:1315`），零写入；等价性由 `--verify` 证明 |

## 7. 如实声明

- 用户只提供三类总体反馈、从未逐项审阅；全轮所有定位、复现、修复、验收均为执行者实测，未伪造任何观察 ID、数量、状态、截图或时间戳。
- 5 个未复现候选（hl-new-63/52/68、fp-new-25/06）未修复、仅作邻近对照；fp-new-25 与 fp-old-30「逐字孪生」之说仍未实测。
- 本轮为静态盘点 + 浏览器复现 + 派生层修复 + 独立验收的候选交付：`block-adapted/` 保护面原样不动，派生修复回流替换原位属后续轮次决策；不关闭 S7/W16，不构成生产放行。
- wf-old-13 曾为**修复自身引入**的结构破坏（r1 验收不通过，证据保留于 §3.2）；同日返工轮（§8）已修复复验，**当前 27 块全部过验收口径**——历史记录如实保留，不据此回填改写 §1–§7。
- 未跑事项汇总：`pnpm test:e2e` / `pnpm test:desktop`（不在计划回归清单）；执行令 §4.8 仓外 .git 副本正反向补丁演练（既有文件实质改动仅 ROADMAP 进度段与 docs/README.md 索引两处，均可从仓外基线逐字节回滚，派生层整目录为新建可整体删除）；packages/templates 渲染器本体未直接运行（无 dist 构建，TS 源不可直跑，wf-old-02 整块失败结论为源码逐行引用 + 演示副本，两者分开陈述）；实施者的 spec after 截图（after/asis/ 52 张 wf 与 ellipse 类）验收轮未重跑 spec，以独立脚本替代执行全部断言。

## 8. 返工轮（r2，2026-11-19 当日：wf-old-13 修复复验全过，27/27 过验收口径）

r1 验收不通过项（§3.2 三证链）当日返工。主会话直接执行，过程与退出码逐条如实记录如下。

### 8.1 根因定位（现场三证）

- 修复脚本拼接参数：`scripts/w16-s7-p8-build-derived.mjs` wf-old-13 的 splice（start=`<div class="h-[42%] flex divide-x divide-surface-variant/80"`、end=`{{/items}}`）`keepCloses: 0`——删区含 4 个 `</div>`（上轨 article、下轨两 article、下轨、簇），0 回插吞掉簇收口（r1 行号 :514-521，返工前已留档 `tmp/manifest-pre-wf13-rework.json`）。
- 原始页结构：`block-adapted/wf-old-13/index.html` `:63` 簇开 / `:117` 下轨收口 / `:118` 簇收口 / `:119` `{{/items}}`。
- 计划本意：`docs/dev/w16-s7-p8-visual-layout-repair-plan.md` §4.1 第 3 条明写「簇宽 `w-[480px]` 与横滚容器保留」——r1 实现违背计划，非计划缺陷。

### 8.2 断言扩充与先败（对 r1 破损修复页，先红后绿）

`tests/e2e/w16-s7-p8-visual-layout-repair.spec.ts` wf-old-13 用例由「仅 img 计数 + 文案」扩充为七项结构断言：横滚容器 `#w16s3-wf-old-13--scroll-container` 存在且 `overflow-x: auto`、容器内容超视口可横向滚动、簇恰 5 个、簇间零嵌套、每簇宽 480px、每簇恰 1 img、页面零横向溢出。

| # | 命令（均设 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000 PSB_TEST_PORT_BASE=4620`） | 结果 |
| --- | --- | --- |
| 1 | `PSB_P8_TARGET=derived pnpm exec playwright test --config tests/w16-s7-p8-visual-layout-repair.config.ts -g wf-old-13`（对 r1 破损产物） | **3 failed**（嵌套断言红，`clusterNested=true`），exit 1，输出 `_handoffs/…/tmp/wf13-rework-fail-first.txt` |
| 2 | 修正 `keepCloses: 0→1` 后重建派生层（见 §8.3）再跑同命令 | **3 passed**，exit 0（`tmp/wf13-rework-derived-pass.txt`） |
| 3 | 全量 `PSB_P8_TARGET=derived …`（无 -g） | **109 passed / 0 failed**，exit 0（`tmp/wf13-rework-derived-full.txt`；用例数与 r1 相同——wf-old-13 三视口仍是 3 个用例，单用例内断言由 5 条扩至 12 条） |
| 4 | `PSB_P8_TARGET=source … -g wf-old-13`（对未修复源页复录先败） | **3 failed**，exit 1（`tmp/wf13-rework-source-fail.txt`；源页本就同图三现，先败语义保持） |

### 8.3 派生层确定性重建（四步全过）

`rm -rf` 本轮自有 `derived/` 与 `previews/repaired/`（均为 r1 新建物，非保护面）后依序：

1. `--sync`：27 块 ×2 文件复制，exit 0。
2. `--apply`：27 块修复应用（17 块 CSS 增补），exit 0。
3. `--render --write`：36 份修复后预览，exit 0。
4. `--verify`：源/派生哈希一致、预览重算逐字节一致、拒收块零进入，exit 0。
5. `node tests/w16-s7-p8-derived-manifest.mjs`：182 项断言通过，exit 0。
6. 清单差异对账（新旧 manifest 逐块比对）：**差异恰为 wf-old-13 一块**，其余 26 块派生哈希逐字不变。
7. 派生文件直读核验：循环体收尾恰 1 个簇收口 `</div>`（`{{/items}}` 前），全文 `<div` 38 开 38 闭平衡。

### 8.4 真实浏览器验收（r2 独立脚本，全部新建产物）

新脚本 `scripts/w16-s7-p8-verify-wf13-rework.mjs`（服务 4629 探活 FREE 后自启自停）：wf-old-13 三视口 + 邻近 wf-old-01/15（r1 产物，返工未触碰）。

- 结构与网络：**PASS**——容器可滚、5 簇并列零嵌套、簇宽 [480×5]、每簇 1 img、页面零横向溢出、img 5 张零破图、控制台/页面错误 0、HTTP≥400 0、外网 0、字体 0（逐视口数据 `evidence/verify-wf13-rework-metrics.json`）。
- 邻近回归：**PASS**——wf-old-01（15 img 零破图）/ wf-old-15（5 img 零破图）零横向溢出、零控制台错误、零外网。
- 修复后截图：`screenshots/after/wf-old-13-rework-{1366x900,768x900,390x844}.png` + 邻近 2 张（新建，不覆盖旧文件）。
- 主会话目视：1366 截图横排轨道恢复（左侧锚列、簇并列横排、每簇单图、页脚无 72 计数、DENSE/COMPACT 已 span 化）。
- **高度形态补充探针**（`evidence/verify-wf13-rework-heights-probe.md`）：截图目视发现簇内图片高度参差、簇下留深色空带，探针对比原始页与修复页（1366×900 getBoundingClientRect）——原始页 15 张 img 高度本就 479/240/239/719/359/358/319/160/159 各不相同（双轨比例在原页真实渲染中同样未解析出统一轨道高），修复页 5 张 479/719/319 与原页同类形态一致；深色空带为横滚区背景色露出，**属原设计固有形态，非返工回归**。两页页面壳均无 `<main>` 包裹（shellMainTag=none 一致），本轮未动页面壳与块外结构。

### 8.5 全量检查与格式收口

- `pnpm check` 首跑 exit 1：2 个本轮自有文件（spec、verify-wf13-rework.mjs）未过格式检查；`pnpm exec prettier --write` 仅格式化这两文件（build-derived.mjs 检查通过 unchanged），复跑 **exit 0**（`tmp/wf13-rework-pnpm-check2.txt`，233 文件口径与 r1 一致）。
- 格式化后复跑 wf-old-13 断言：3 passed，exit 0。

### 8.6 返工轮边界自证

- 改动面：`scripts/w16-s7-p8-build-derived.mjs`（1 处参数 + 注释）、`tests/e2e/w16-s7-p8-visual-layout-repair.spec.ts`（wf-old-13 用例扩充）、`scripts/w16-s7-p8-verify-wf13-rework.mjs`（新建）、P8 自有产物树（derived/wf-old-13 + manifest、previews/repaired/wf-old-13.html、evidence/ 3 份、screenshots/after/ 5 张）、本文档与交接/手记/路线图更新——全部在 r1 已声明写域内。
- 保护面零触碰：四保护树、P6/P7 review-assets、registry、拒收块、pnpm-lock 均未动（终态复算见封存回执返工轮附录）。
- 4629 端口探活 FREE 后使用、进程自起自停，未终止他人进程；全程零 `git add/commit/push` 等状态操作。

## 9. 回流尝试（2026-11-19，授权回流 → 触发决策门 → 当日回滚待拍板）

站长授权回流后，主会话当日执行，全程留痕、可逆：

1. **前置**：清单断言 182 项全绿；54 个原位缺陷文件（27 块 × index.html/style.css）快照至仓外 `pre-backflow/`（逐文件 SHA 与 manifest 源哈希核对一致，`SHA256SUMS.txt` 留档）。
2. **回流能力落地**：`scripts/w16-s7-p8-build-derived.mjs` 新增 `--backflow` 模式——三重前置守卫（phase=apply、仓外快照逐文件哈希相符、原位未漂移）任一不符即整批中止零写入；写后逐文件 read-back 复核；manifest 升 phase=backflow 并把变化项缺陷前哈希留档 `preBackflow`。缺快照参数负测试 exit 2（拒绝执行）。`tests/w16-s7-p8-derived-manifest.mjs` 增加 backflow 期不变量（源哈希==派生哈希、preBackflow 逐项留档）。
3. **回流执行成功**：写回 44、字节已同跳过 10（27 index.html + 17 份带 CSS 增补的 style.css；54−17=10 份样式本就相同）；read-back 全符；manifest 281 项断言全绿；原位 wf-old-13 循环体结构与派生逐字节一致。
4. **决策门触发**：回流后 `pnpm check` **exit 1——8 个测试文件 38 处断言失败**（完整日志 `tmp/backflow-pnpm-check.txt`）。失败核心为产品级一致性基准：S3 批适配验收（`batch-adapt-101.test.ts` 等）断言**原位适配产物必须等于从设计原稿管线确定性重建的输出**，回流使 27 块原位永久偏离管线输出；P6/P7 工具测试断言 cross-index 哈希与原位一致（P6 cross-index 属 P6 只读产物，须重算才能恢复一致）。**该一致性改写超出本轮授权范围，按执行令「决策门先暂停报告」规则处置。**
5. **当日回滚**：54 个原位文件从快照逐字节还原（每文件经哈希核对）；manifest 还原 phase=apply（回流态清单留档 `tmp/manifest-backflow-attempt.json`）；复验 `--verify`、清单断言 182 项、`pnpm check`（233 文件全过，`tmp/backflow-revert-pnpm-check.txt`）、P7 继承校验（1224/1224）全部回到 exit 0。
6. **现状**：修复仍在派生层（derived/ + repaired 预览），原位保持缺陷态（与 r2 封存一致）；`--backflow` 模式、快照与守卫全部保留，任一选项拍板后均可继续。
7. **拍板结果（2026-11-19）**：站长选①——**保持派生层修复、原位不回流**（问题 2 的 P6 重算不适用）；回流能力、快照与守卫留档备查，本仓产品基准零扰动。

## 10. r5 定向返修（2026-11-19，主对话独立验收「暂不通过」三项意见的定向处置）

主对话独立验收 r4 暂不通过，提出三项定向意见；本轮全部在评审副本内处置，原位与保护面零改动。逐项执行与退出码如下（均设 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000 PSB_TEST_PORT_BASE=4620`）。

### 10.1 意见 3：瀑布流范围重新划分（先执行，决定后续口径）

- **五现象类块回退**：wf-old-03/06/08/09/10-mosaic 属画幅偏好/统计文案/死控件现象，未复现空列/空框/重复图/缺图布局缺陷——EDIT_OPS 五块操作表清空、CSS_RULES 画幅交替规则删除、EDIT_SUMMARY 改注「r5 验收划定现象类——不修复」；重建后派生副本与源逐字节一致。`tests/w16-s7-p8-derived-manifest.mjs` 新增第 7 组断言（现象类 5 块 × 2 文件副本==源，断言总数 182→192，exit 0）；spec 删除 RC-2e 画幅断言（4 块 × 3 视口 = 12 例）与 RC-2f 中五块的文案/按钮断言（口径收缩为 wf-old-04/13/14 三块）。执行中的完整恢复记录：wf-old-04/07 操作表在被删区间内误删，已从 r4 补丁逐字节提取还原并加 `--apply` 缺表防御（crash 即中止）。
- **新计数口径**：瀑布流实际布局缺陷（空列/空框/重复图/缺图）修复对象 9 条矩阵 / 11 块（wf-old-01、02、04、07、11、13、14、15、16，其中 03-group 条目撤销）；现象类 5 块不计入已修复视觉缺陷，仅作对照。
- **wf-old-13 横向并列结构保留**：keepCloses 修正与七项结构断言原样保留，derived 全量复验通过（§10.4）。

### 10.2 意见 1：fp-new-08 交叠修复与 fp-new-29 复核

- **fp-new-08**：r4 修复版标题带与右上参数面板三视口边界盒相交（先败实测面积 20640/24768/32832 px²，`tmp/r5-fp08-strikeout.txt` + after-r5-strikeout 截图）。修复 = 参数面板撤 absolute 入文档流（`p8-param-panel relative … ml-auto w-full max-w-sm`）+ CSS 增补 `.p8-param-panel { margin-left: auto }`（源块未编译 ml-auto，首拍发现面板落左后补右对齐规则，见 §10.5）——不隐藏、不缩字。修后 spec derived 三用例绿、paircheck-r5 三视口交叠 0。
- **fp-new-29**：paircheck-r5 于 390 视口实测复现 APEX_NODE 装饰标签压正文（63.5×15px，整枚落入正文框）；最小修复 `top-1/2→top-8`（与 slit-01 标签同位设计语言、既有 wallClip 断言不裁切）；复测 overlaps=[]。

### 10.3 意见 2：同输入前后配对对照重做

- 新增 `--render-source` 模式：用与 `--render` 完全相同的渲染器、条目集（bucket 去重前 5 / wf-old-02 前 22）、页面壳渲染源模板，产出 `previews/source-r5/` 14 页；wf-old-02 源模板 5 条目渲染失败原文留档 `evidence/r5-wf-old-02-source-5items-render-failure.txt`（`{{item.5.image}}` 未解析——整块不渲染缺陷的直接证据）。
- 新脚本 `scripts/w16-s7-p8-paircheck-r5.mjs`（exit 0）：13 对象 × 3 视口 + wf-old-02 22 容量 × 3 视口，before/after 截图 84 张全部落 `screenshots/pair-r5/{before,after}/`（全新文件名，r1–r4 旧图零覆盖）；逐页记录照片路径列表与列表指纹（SHA-256 前 16 位），**42 组配对指纹全部一致**（防选图漂移证明）；fp-new-08/fp-new-29 交叠几何随测。
- 过程留档：首轮配对（fp-29 修复前）存 `screenshots/pair-r5-prefp29fix/`；第二轮（fp-08 左对齐态）存 `screenshots/pair-r5-fp08leftalign/`——两轮指标 JSON 一并留档，现行有效集为 `screenshots/pair-r5/`。

### 10.4 复跑台账（全部真实退出码）

| # | 命令 | 结果 |
| --- | --- | --- |
| 1 | 派生层四步重建 + `--verify` | sync 27 块 / apply 22 块修复+5 块零改动 / render 36 份 / verify exit 0 |
| 2 | `node tests/w16-s7-p8-derived-manifest.mjs` | 192 项断言通过，exit 0 |
| 3 | `PSB_P8_TARGET=derived PSB_P8_SHOT_DIR=after-r5 pnpm exec playwright test …` | **97 passed / 0 failed**，exit 0（109−12 移除的画幅断言），截图落 `screenshots/after-r5/` |
| 4 | `PSB_P8_TARGET=source pnpm exec playwright test …` | **65 failed / 32 passed**，exit 1（先败；恰比 r1 的 77 少 12=移除的画幅断言），`tmp/r5-source-full.txt` |
| 5 | `node scripts/w16-s7-p8-paircheck-r5.mjs` | exit 0（指纹全一致、fp-08 零交叠、fp-29 零交叠） |
| 6 | `pnpm check` | exit 0（233 文件全过；首跑仅 paircheck 新脚本格式红，prettier 后复跑通过，`tmp/r5-pnpm-check2.txt`） |
| 7 | `node scripts/w16-s7-p7-human-review.mjs --verify` | 1224/1224，exit 0 |

### 10.5 过程异常（如实记录）

1. 五块操作表删除时把夹在区间内的 wf-old-04/07 一并误删——`--apply` 缺表防御当场拦截，从 r4 补丁逐字节提取还原；
2. `--render-source` 首版指纹函数误入浏览器上下文 + 返回顺序早于截图，导致首轮指标无截图——修正后重跑（无效指标留档 `pair-r5-prefp29fix/pair-r5-manifest-noshots-badrun.json`）；
3. fp-new-08 面板入文档流后发现落左（`ml-auto` 未被源块编译）——补 CSS 等值增补后右对齐，左对齐态截图留档 `pair-r5-fp08leftalign/`；
4. 派生目录 rm 一次 EBUSY（会话工作目录占用），切换目录后重试成功。
