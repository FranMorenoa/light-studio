# B2 任务书：站点模板内容（黑金单方向，产品级重建）

> 波次 2 的模板内容片，单工作树。基线：本文件所在提交（`main`，Round 47 之后，含 `82bb75a` 的面包屑与选目录按钮）。执行者只改工作树，不 push、不 merge、不碰冻结契约。上游依据：[`docs/records/2026-10-20-gap-review.md`](../records/2026-10-20-gap-review.md) §4（B2 + C1 + C2 + B8）。

## 1. 起点与目标

### 1.1 已拍板（2026-10-23 站长，不要重议）

1. **视觉方向：黑金单方向，一套做精**——只重建 `editorial-black` 到产品级，不加第二套预设。
2. **跳过外部 AI 原型生成**（Stitch 等）：直接开工，视觉参考用竞品克隆库与原型 v06 的公开站部分。
3. 参考资料路径（只读，不要改它们）：
   - 竞品克隆库：`E:\project\code\Photography website product\competitor-clones`（约 30 项目；重点 `hugo-theme-gallery`、`bridget`、`Publii` 三者——justified 网格、灯箱、EXIF、页头页脚的完成度基准）；
   - 原型 v06 公开站部分：`E:\project\code\lnsylight-planning\prototypes\photography-site-builder`（黑金 tokens 来源，`packages/ui-tokens/src/tokens.css` 已落地）；
   - **在线模板资料与 GitHub 开源项目同样是一等参考**：执行时可用网络检索与网页抓取，广泛看摄影作品集模板与开源主题——Hugo / Jekyll / Astro / Gatsby 的 photography / portfolio 主题库、Cargo / Format / SmugMug / Squarespace 的模板演示页、GitHub 上 star 数高的摄影站模板。取材重点是排版手法（网格、比例、留白、标题层级、图片编排），不是代码；任何在线做法落进 CSS 前先对照 §4 的契约禁令。C2 手记里「深挖三个本地克隆项目」不变，另加一节「在线参考清单」记录看了哪些站 / 仓库、各取了什么。

### 1.2 现状

- 模板机制完备：`packages/templates` 有 10 插槽封闭集、14 条加载校验、`checkSwapCompatibility`、`scanStyles`；换版式 API 与 Studio 设置页卡片已在（Wave 5 / Wave 9）。
- 模板内容是**验证夹具，不是产品**：`apps/site-runtime/templates/editorial-black/`（`styles/base.css` + `styles/editorial-black.css`）与 `full-frame/` 合计约 470 行 CSS——无排版层级体系、无响应式、无灯箱、无空态设计。用户最终网站（产品核心交付物）没有卖相。
- 页面身份与版式的映射（`template.json` `layouts` 键即契约，不可改名）：

| 页面身份（PRD 四类） | 版式键 | 内容来源 |
| --- | --- | --- |
| Directory 首页 | `home` | `page.hero` + `page.body` 模块 |
| Gallery 图库/目录页 | `gallery` | `catalog` / `gallery` 模块 + `page.aside` + `list.item` / `list.empty` |
| Detail 详情页（作品 / 组照 / 撤下页） | `detail-preset` | `detail.gallery` + `detail.meta` |
| Narrative 叙事页（关于 / 自定义页） | `about` / `custom` | `page.body` 模块 |

- 渲染数据面是 `ComposedPage` 全量 JSON（`packages/core-schema/src/artifacts.ts`，D-084）：模块数据 `moduleData`（catalog / section / gallery 三类）、`work`、`hreflang` 等。**模板只能样式化已有字段；缺字段不是本任务补，登记手记。**

### 1.3 目标

把 `editorial-black` 从夹具重建为「拿出来就体面」的产品级黑金预设，并把换版式链路实测一遍：

- 五种版式（`home` / `gallery` / `detail-preset` / `about` / `custom`）全部有产品级排版：衬线标题 + 无衬线正文、低装饰密度、照片保留原色（C-11）、黑金 tokens。
- 响应式达标：断点只用白名单 `480 / 767 / 1120 / 1600`（T-Q06），390 宽手机布局可用。
- 公开站视觉回归基线建立（B8）：`pnpm test:visual` 覆盖公开站页面，重建前后可对比。
- 换版式实测（C1）：换模板动作下「不丢未映射内容、旧地址页可达、撤下行为正确、`list.empty` 唯一空态占位」逐条实测并留证。
- 竞品深挖只读手记（C2）：三个重点项目的排版手法落档。

### 1.4 明确不做

第二套预设 / 浅色主题、Stitch 或任何外部原型导入、模板市场与在线预览、部署出口（zip 导出归波次 3）、`skill-cli` 任何改动、`mock.ts` 清理、桌面壳改动、新增插槽或版式键（要升 `contractVersion`，必须 ADR）、新增诊断 code、EXIF 之外的新数据字段（作品投影补 `updatedAt` 等 B1 已登记的缺口不在本片修）、无障碍专项审计。新想法写报告「后续建议」，不夹带。

## 2. 工作树

- 路径：`E:\project\code\Photography\templates-b2`
- 分支：`feat/b2-templates`
- 基线：`main` 最新提交（含 `82bb75a`）。开工前主仓 `git status` 干净；工作树建好后 `pnpm install` 再跑门禁。
- 只提交本分支；S0～S6 每片独立提交，提交信息英文关键字 + 中文摘要，正文写验证与真实数字。

## 3. 切片

> 顺序即依赖。每片结束 `pnpm check` 全绿；S5 起加跑 `pnpm fixtures:verify` 与 `pnpm test:e2e`；视觉基线按片更新（`pnpm exec playwright test -c playwright.visual.config.ts --update-snapshots`，只在确认是预期变化时用，提交说明写「哪一处视觉变了、为什么」）。

### S0 竞品深挖 + 数据面盘点 + 公开站基线工具链

**口径**

- **C2 手记**：只读深挖 `hugo-theme-gallery` / `bridget` / `Publii` 三个项目（网格算法、图片比例策略、页头页脚、EXIF 排版、空态与灯箱交互），并**广泛检索在线模板资料与 GitHub 开源摄影主题**（§1.1 第 3 条），落 `docs/records/2026-10-23-b2-竞品深挖.md`——本地三项逐个写「它怎么做、值不值得抄、在我们契约下能不能做」；在线参考以清单形式记录「看了哪些、各取了什么排版手法」。竞品做法与我们的 CSS 禁令冲突时（如它们用 JS 灯箱），如实记录「契约不允许，替代方案是 X」。
- **数据面盘点**：通读 `ComposedPage` / `ComposedWork` / `ComposedImage` / `ExifSummary` / `ParamItem`（`packages/core-schema/src/artifacts.ts`、`asset.ts`），列出五种版式各自「模板能拿到什么字段」；`detail.meta` 能显示哪些拍摄参数、`readOk=false` 与 `params.enabled=false` 的降级要求（I-12 / M08-R05）。落同一份手记第二节。
- **公开站基线工具链**：扩 `tests/visual/`——新增 prepare 脚本：复制 `tests/fixtures/typical` → `tests/.tmp/visual-site`，按 e2e 现有构建路径（先看 `tests/e2e` 的 prepare 怎么调 `compose` + `site-runtime`，复用同一路径，不另起炉灶）产出 `dist/`，再用静态服务器（Node 内置或既有 serve 脚本）供 Playwright 截图；`playwright.visual.config.ts` 增加对应 webServer 与项目（端口建议 4323，避开 4321/4322）。截图 helper 复用 B1 的字体 / 图片 `decode()` 等待与禁动画参数；公开站无登录态，不需要 token 注入。
- 用**重建前的** editorial-black 对五种版式各截一张「重建前参考图」，存 `docs/records/2026-10-23-b2-before/`（进 Git，作为前后对比证据，不进基线）。

**验收**

- 手记一份（C2 + 数据面两节齐）；工具链就绪：`pnpm test:visual` 含公开站项目且全绿（旧 editorial-black 截图先作为基线落 `tests/visual/baselines/site-*`，后续切片覆盖更新）；重建前参考图 5 张入库。

### S1 骨架与主题层：页头 / 导航 / 页脚 / 排版体系

**口径**

- `styles/base.css` 重写为结构层：CSS reset 级别的最小重置、`site.header` / `site.nav` / `page.footer` 骨架、正文排版层级（衬线 `--serif` 标题 + 无衬线 `--sans` 正文 + `--mono` 参数）、焦点态（`--focus`）、`--public-max` 最大宽度与留白节奏（只用 `--space-*`）。
- `styles/editorial-black.css` 只做黑金主题：全部颜色经 `--canvas/--ink/--muted/--subtle/--line/--gold/--raised/--surface-edge` 消费，**零颜色字面量**；字号间距零裸 px（字号用 `--text-*`，间距用 `--space-*`）。
- `template.json`：`version` 升 `2.0.0`；`slots` / `layouts` / `tokens.allowed` **逐字不动**；`styles` 文件名清单若变，同步 `template.json.styles[]`。
- 响应式：`@media` 条件数字只允许 `480 / 767 / 1120 / 1600`；390 宽截图为验收口径（页面在 390 不横向滚动、导航可用）。
- 基线：`site-home-1366x900.png`、`site-home-390x844.png`、`site-about-1366x900.png`、`site-about-390x844.png`（按 S0 工具链命名约定执行）。

**实现约束**

- 禁令逐条来自 `template-contract.md` §10（TC-01～TC-08）：不写标签选择器或 `nth-child`/`+`/`~` 定位 `data-slot` 钩子；不引入 `.js` / 内联事件 / `<script>`；不用 `!important` 覆盖布局；图片比例由容器表达、不靠裁切凑比例。
- 装饰性图形（分隔线、角标、纹理）可用 `renderer.mjs` 受控脚本产出字符串 SVG/HTML（`template-contract.md` §12），克制使用；每处写注释说明为什么需要它。
- 基线里的夹具照片是 8×8 占位图，只验布局不验观感；不要为好看改夹具。

**验收**

- `packages/templates` 的 14 条加载校验对重建后模板全过（负例测试不动）；`pnpm fixtures:verify` 全绿；`pnpm check` 全绿。
- 基线 4 张更新且 `pnpm test:visual` 全绿；390 宽无横向滚动。

### S2 首页与叙事页正文：三类模块的产品级排版

**口径**

- `page.body` 内三类模块（`catalog` / `section` / `gallery`）的排版成品：`catalog` 目录条目卡（图、标题、简介、计数——`count: null` 时不显示计数位）、`section` 图文段落、`gallery` 图片展列（`srcset`/`sizes` 由运行时注入，模板只管容器与比例）。
- `page.hero` 首页大区：标题、引导语、行动入口的层级排版；`list.empty` 空态唯一占位（不凑假卡片）。
- 叙事页（`about` / `custom`）长图文阅读排版：段落宽度、图注、标题层级。
- 基线：`site-home-1366x900.png` / `site-home-390x844.png` 覆盖更新（含模块内容）、`site-custom-1366x900.png`、`site-empty-1366x900.png`（空态页，可用空目录夹具或临时清空内容的副本项目截图，方式写进报告）。

**验收**

- 三类模块 × 首页 / 叙事页排版在 1366 与 390 两档可用；`catalog` 计数 `null` 不留空位；空态只有 `list.empty` 占位。
- 基线 4 张全绿；`pnpm check` 全绿。

### S3 图库与列表：作品卡网格

**口径**

- `gallery` 版式成品：作品卡网格（`list.item`）——参考竞品深挖结论在 **justified（等高行）与 masonry（瀑布流）之间定一种**，CSS 能表达哪种就定哪种，另一种做不到的手记记录原因；卡片含封面图（`ComposedWork.cover`，比例容器表达）、标题、（有则）所属。
- `page.aside` 侧栏目录（`catalog`）与无侧栏的降级布局（`gallery` layout 声明了 aside，但页面无 aside 内容时的表现要定义）。
- `list.empty` 在 gallery 版式的空态。
- 基线：`site-gallery-1366x900.png`、`site-gallery-390x844.png`、`site-gallery-empty-1366x900.png`。

**验收**

- 网格在 12 / 5 / 1 张作品三档数量下都不破版（夹具作品数不够就用临时副本项目补，方式写进报告）；390 宽单列或两列可读。
- 基线 3 张全绿；`pnpm check` 全绿。

### S4 详情页：图片区与拍摄参数

**口径**

- `detail-preset` 版式成品：`detail.gallery` 图片区（组照多图 / 单图作品两种密度）、`detail.meta` 拍摄参数区（`ExifSummary` / `ParamItem` 按数据面盘点结论排版；`readOk=false` 显示「未知」；`params.enabled=false` **不输出空容器**——这是渲染断言，截图必须有关闭态证据）。
- 撤下说明页（`kind: 'withdrawn'`，同一版式）的降级排版：无图可展示时的纯文字版式。
- 旧地址页（`moved-alias`）如走同一版式，确认样式不破；如不适用手记记录。
- 基线：`site-detail-1366x900.png`、`site-detail-390x844.png`、`site-detail-meta-off-1366x900.png`、`site-withdrawn-1366x900.png`。

**验收**

- 单图 / 组照两档详情、参数开 / 关、撤下页四态齐；`pnpm check` 全绿。

### S5 换版式实测（C1）+ 全链路回归

**口径**

- 用 `full-frame`（保持夹具级不动）与重建后的 `editorial-black` 互换来实测，逐条留证（截图或 e2e 断言）：
  1. **不丢未映射内容**：换模板后所有页面 / 模块 / 作品仍在（对 `tests/.tmp` 副本项目操作，`git diff` 留证）；
  2. **旧地址页可达**：改地址后旧路径落 `moved-alias` 页且样式正常；
  3. **撤下行为**：`content hide` 后站点不出现、撤下页样式正常；
  4. **`list.empty` 唯一空态**：空目录页无假卡片。
- e2e 增 1～2 条：换模板 → 构建 → 产物包含五版式页面且关键 `data-slot` 钩子在（挂进 `pnpm test:e2e`，注意 `testing.md` §10 时长预算，超了先报告）。
- `pnpm fixtures:verify`（typical 零诊断 / broken 逐个命中）必须全绿——重建后的 editorial-black 是夹具验收的一部分。

**验收**

- 四条实测每条有证据；e2e 新增条通过；三条门禁（`pnpm check` / `test:e2e` / `fixtures:verify`）全绿。

### S6 收口

**口径**

- 基线全量复核：`site-*` 基线清单与实际页面一一对应；`pnpm test:visual` 全绿（35 张既有 + 新增 site 基线）。
- 全量门禁：`pnpm check`、`pnpm docs:check`、`pnpm test:e2e`、`pnpm fixtures:verify`、`pnpm test:visual`。
- 文档：`docs/ROADMAP.md` §2 / §4 更新 B2 状态；`docs/ARCHITECTURE.md` §13 补本轮记录（不改冻结契约、不新增 D；需要改契约 → 停下写手记）。
- 报告 `docs/records/2026-10-23-b2-report.md`（日期以实际完成为准）：每片提交、门禁真实数字、基线清单、重建前后对比说明、未验证项与人工待办。
- 工作树手记（`docs/records/YYYY-MM-DD-b2-工作树手记.md`）：边界阻断与待拍板项按 `AGENTS.md` §8 写清「卡在哪、试过什么、需要谁拍板、建议方案」。

**验收**

- 五条门禁全绿；文档三处同步；报告不含「产品口径完成」字样——**产品口径验收 = 站长看过重建后的公开站页面并认可**，报告只能写「待站长评审」。

## 4. 硬规则

1. 只改工作树 `E:\project\code\Photography\templates-b2`（分支 `feat/b2-templates`）；不动 `main`、不 push、不 merge。
2. 冻结文件（`docs/specs/*` 的 `frozen`、`docs/dev/testing.md`、`docs/architecture/*`、既有 ADR）不得就地改。`template-contract.md` 是本任务的上位契约：插槽 / 版式键 / 令牌清单 / 断点白名单 / CSS 禁令全部照办，不满足就停下写手记交主会话开 ADR。
3. 改动面收敛在：`apps/site-runtime/templates/editorial-black/**`、`tests/visual/**`（新增 site 项目）、`playwright.visual.config.ts`、`tests/e2e/**`（S5 新增条）、`docs/records/**`、`docs/ROADMAP.md` / `docs/ARCHITECTURE.md` §13（S6）。**不改** `packages/templates` 校验语义、`packages/site-runtime` 与 `packages/compose` 源码、`packages/ui-tokens`、`apps/studio`、`apps/desktop`、`full-frame` 预设；`pnpm check` 组成不变。
4. 不引新依赖；不写任何构建步骤进模板目录（模板必须免编译自持：JSON + CSS + 可选 `renderer.mjs`）。
5. 真实数字只来自实跑；跑不出来写「未验证 + 原因」；人工项标「人工待办」，不写成 PASS。
6. 不杀用户进程；不碰真实项目；所有测试只写 `tests/.tmp/**`；不提交 `test-results/`、`playwright-report/` 与临时副本项目。
7. 不夹带 1.4 的「明确不做」项。

## 5. 已知坑

- 新工作树没有 `node_modules`：先 `pnpm install`；视觉首次运行要 `pnpm exec playwright install chromium`。
- 视觉夹具准备必须在 `webServer` 命令链里，不能放 config 顶层（B1 踩过：Playwright 求值配置会删掉运行中的服务与 `.studio/session.json`）。
- 公开站基线不用登录态，但构建产物路径要按 `build-output.md` 的 `dist/<locale>/` 结构找 HTML；多语言夹具取 zh-CN 页面截图，en 页面挑一张验 `hreflang` 链接不破即可。
- `template.color_literal` / 裸 px 是 warning 级，**不要因为只是 warning 就带病提交**——本任务的标准是零命中。
- `scanStyles` 用 postcss 解析模板 CSS：写法太新（嵌套、`@layer`）可能解析不了，先确认 `scanStyles` 支持的语法范围再动笔。
- `--update-snapshots` 传参要走 `pnpm exec playwright test -c playwright.visual.config.ts --update-snapshots`，`pnpm test:visual -- --update-snapshots` 不转发参数（B1 踩过）。
- 夹具照片是 8×8 占位图：布局验证看盒子与层级，不看「照片好不好看」；网格用 12/5/1 张的副本项目补数量时，副本项目只存在于 `tests/.tmp`。
- `detail.meta` 的渲染断言（`params.enabled=false` 不输出空容器）是运行时行为：模板 CSS 只是「不渲染残留样式」，断言本身由 site-runtime 测试守住——如果发现模板改动能影响该断言，说明钩到了运行时语义，停下写手记。
- 修改 `template.json` 的 `styles[]` 清单时，`packages/templates` 的校验与 `presetDigest` 指纹（白名单 `.json/.css/.svg/.woff2`）都会跟着动；`fixtures:verify` 是最快的回归信号。
- 基线是二进制：提交前确认 diff 只含预期 `.png`；重建后旧基线被覆盖属预期，提交说明写清「哪个页面哪个区域变了」。

## 6. 待主会话复核的点

- S3 网格定稿（justified vs masonry）与竞品深挖结论是否一致；CSS-only 做不到的交互（灯箱）手记里给替代方案后由主会话拍板。
- 灯箱：契约禁 `<script>`，若 CSS-only 方案（`:target` 等）不可用或体验不合格，如实登记，不硬凑。
- 基线数量与视口矩阵是否需要扩充（平板档 767/1120 是否出基线）。
- 任何需要新字段 / 新插槽 / 放宽 CSS 禁令的点：停下写手记，主会话开 ADR，不夹带实现。
- 每次新增 e2e 后总时长是否仍在 `testing.md` §10 预算内。

## 7. 交付

- 分支 `feat/b2-templates`，至少 7 笔提交（S0～S6 各一）；每笔提交说明写验证命令与真实结果。
- 重建后的 `apps/site-runtime/templates/editorial-black/**`（CSS + `template.json` v2.0.0 + 可选 `renderer.mjs`）。
- `tests/visual/**` 的公开站项目与 `site-*` 基线；重建前参考图 `docs/records/2026-10-23-b2-before/`。
- 手记两份（竞品深挖 + 工作树手记）、报告一份（`docs/records/2026-10-23-b2-report.md`）。
- 汇总给主会话：提交列表、每片门禁真实数字、基线数量与清单、换版式四条实测证据、未验证项、待站长评审项。
