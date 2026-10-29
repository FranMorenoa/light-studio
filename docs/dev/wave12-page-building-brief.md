---
title: 波次 12 任务书：页面搭建（产品主功能）
summary: 把「页面搭建」立成产品主功能——页面生命周期、导航、模块组装、三类取材器、保存预览闭环、多语言填充与页面结构编辑，分 12-A 收口与 12-B 深化两期
status: draft
updated: 2026-10-27
sources:
  - docs/ROADMAP.md
  - docs/specs/data-model.md
  - docs/specs/template-contract.md
  - docs/architecture/studio-http.md
  - docs/adr/0026-wave4-studio.md
  - docs/adr/0031-stage2-depth-closure.md
  - docs/dev/visual-restoration-plan.md
  - docs/records/2026-10-20-gap-review.md
---

# 波次 12 任务书：页面搭建（产品主功能）

> 这不是又一次「把编辑器修修补补」。本波把页面搭建立为**产品主功能**：用户 80% 的时间花在这里，其余功能（素材、作品、组照、发布）都服务于它。基线：`main`（Round 52 合并后，HEAD `56b4acd`）。执行者只改工作树，不 push、不 merge；冻结契约的改动一律先 ADR 后动笔。

## 1. 起点与目标

### 1.1 现状（2026-10-27 主检出实读，不是照抄旧盘点）

| 能力 | 实测状态 | 证据 |
| --- | --- | --- |
| 页面创建 | **完全没有**。无 HTTP 路由、无客户端方法、无界面；`PagesPage` 头注自认缺口，空态刻意不摆假按钮 | `apps/studio/src/ui/routes/PagesPage.tsx:20`、`:93`；`studio-http.md` §3 无 create 行 |
| 页面复制 | 不存在 | 全仓零命中 |
| 页面结构（父级 / 排序 / 地址） | `Page.parentId` 与 `order` 在 schema 里，但保存补丁**只发** `title / intro / inNavigation / withdrawn / body / modules`；Studio 无地址入口（地址只在 `project.json`，只能手改或走 CLI） | `docs/specs/data-model.md:214-224`；`page-editor-model.ts:126-146`；`buildPagePatch` 六键 |
| 导航 | `Project.navigation` 是构建唯一真相；Studio 的「在导航」勾选框只写 `Page.inNavigation`，**对站点无效**；无导航编辑器 | `packages/compose/src/compose-site.ts:979-999`；`packages/skill-cli/src/check-input.ts:80` 从导航派生 |
| 模块新增 / 复制 / 拖拽 | **全部没有**。只有上移/下移/删除与既有模块的字段编辑 | `page-editor-model.ts:335`（`moveModule`）、`:356`（`removeModule`），无 insert / duplicate / moveTo |
| 取材器 | 全部是 `<select>` 下拉；作品行无封面缩略图（`WorkSummary` 只有 `id/kind/title/badge`）；组照张数要靠 `/api/library` 另取 | `apps/studio/src/ui/data/types.ts:120-125`；`CollectionSummaryView` 有 `memberCount` |
| 预览 | 上一次构建的 iframe，手动刷新；状态只有 `probe / buildId / builtAt / stale` | `PageEditorView.tsx` 的 `PagePreviewState` |
| 页面正文 `body` | 可编辑、可保存（特权键），但 **compose / site-runtime 从不渲染页面 body** | `studio-http.md:56`；`grep` 全仓无页面 body 渲染 |
| 多语言 | 页面 intro 只编辑源语言 + 硬编码 `'en'`；section intro 同款；不看 `site.locales` | `page-editor-model.ts` 的 intro 处理；`PageEditorView.tsx` |
| 页面删除 | 两段式确认 + 首页保护（`home-protected`）已有；**无「有子页」守卫** | `apps/studio/src/server/content.ts:772`、`:779` |
| 模块类型 | 封闭三类：`catalog` / `section` / `gallery`；页面无独立版式，模板是站点级 | `data-model.md:231-255`；`template-contract.md` T-Q07 |

工程底座（可以直接站上去）：`pnpm check` 135 文件 1579 通过 + 1 跳过、`test:e2e` 27 过、`test:visual` 102 过 + 125 跳过、`fixtures:verify` 8 + 1 跳过、`docs:check` 9 规则（Round 52 合并后实测）。

### 1.2 前置（已完成，不要重做）

- ui-kit 31 个组件（Drawer / Steps / ConfirmDialog / PreviewFrame / DeviceFrame / AddressInput / EmptyState / SegmentedControl / Toast 等），B1 视觉层与 33 张编辑面基线。
- 9 套模板、56 张 `site-*` 基线（B2 五批），模板换版、`/api/templates`、换版兼容性校验。
- 页面删除进回收区、`{ id, trashPath, detached }` 载荷、首页保护（ADR-0043/0044）。
- 删除后焦点恢复（Wave 11，`focus-after-delete`）。
- 端口按工作树派生（ADR-0049 / `tests/ports.ts`）、预览 iframe 的 buildId 缓存失效、只读取图通道（`/api/asset/:id/image`）。
- `PageSummary.intro` 投影与 reason 词表（ADR-0026 §3）。

### 1.3 产品定位与目标

**一句话**：页面搭建器是这个产品的工作台。用户打开 Studio 后最常做的事是「选一页 → 摆板块 → 填内容 → 看一眼 → 发布」，其余页面（素材库、作品、组照、设置）都是为这一步供料。

三个可验收的产品句：

1. 一个不会写代码的摄影学生，能在 **10 分钟**内从空项目得到「首页 + 关于 + 一个作品集页」，并发布。
2. 换一组照片、改几句文案，**不离开搭建器**就能完成，不需要去别的页面。
3. 每次保存后，**同一次会话内**能在预览里看到这一页按当前模板渲染的真实样子。

工程句：页面创建 / 复制 / 结构 / 导航四条写路径有路由契约与端点测试；搭建器的每个交互有单测或 e2e；**不新增模块类型、不改冻结 schema、不新增诊断 code、不引新依赖**。

### 1.4 明确不做

| 不做 | 理由 |
| --- | --- |
| 新模块类型（图文块、分隔线、视频…） | `data-model.md` 冻结；9 套模板都要同步支持，是另一波 |
| 每页独立版式 / 版式选择器 | `template-contract.md` T-Q07 明确排除 |
| 未保存的实时预览（HMR 级） | 预览以构建产物为准；见 §3 ADR-0059 |
| 页面标题本地化（`Page.title` 纯字符串） | 改 schema 不在本波；页面 intro 已多语言 |
| 用户自定义配方 / 素材组合保存 | 配方只做内置只读 |
| CLI 页面创建命令 | 命令面 18 条已定（ADR-0037），新增要另开 ADR |
| 自由画布 / 网格布局编辑器 | 模块是竖向有序列表，不是绝对定位 |
| 模板改版、新模板、浅色主题 | B2 已收口，本波不碰 `apps/site-runtime/templates/**` |
| AI 生成文案 / 图片 | 产品无内置 AI 任务 |
| 新建模块时自动写标题 | M09-R02：会印在站上的字只能由用户写 |

## 2. 产品定义（本波的总设计）

> 本节是**设计定稿**，不是选项清单。执行者按此实现；发现与代码事实冲突时停下写手记，不自行改口径。

### 2.1 空间模型：三栏 + 双模式

```
┌──────────────────────────────────────────────────────────────────────┐
│ 顶栏：页面标题（可改） 类型徽章 语言 保存状态 [编辑|预览] 预览设置 发布 │
├────────────┬──────────────────────────────────┬──────────────────────┤
│ 结构栏 240 │ 画布（模块卡片竖流）              │ 检查器 320           │
│ 上：站点页 │ ┌──────────────────────────────┐ │ 选中模块的字段 /     │
│ 下：本页模 │ │ ⠿ [图集] 标题   ⋯  ⌄        │ │ 取材 / 目标          │
│    块列表  │ │  缩略图行 / 字段摘要          │ │                     │
│            │ └──────────────────────────────┘ │ 未选中时：页面设置   │
│            │ [+ 添加模块]                      │ （标题/简介/导航/撤下）│
└────────────┴──────────────────────────────────┴──────────────────────┘
```

- **结构栏 240px**：上段「站点页面」= 当前页切换器（可展开为完整页面列表，与 `#/pages` 同一数据）；下段「本页模块」= 当前页模块的有序列表，支持选中、拖拽、键盘上下移动、显示 section 序号与 catalog 目标指向。
- **画布**：模块卡片竖流。卡片头 = 拖拽手柄 + 类型图标 + 标题（截断）+ 折叠箭头 + 菜单（上移 / 下移 / 复制 / 删除）。卡片体 = 该类型的**编辑态**（缩略图行、字段摘要），不是渲染后的样子。
- **检查器 320px**：选中模块 → 字段 / 取材 / 目标；未选中 → 页面设置。
- **双模式**：顶栏 SegmentedControl 切「编辑 / 预览」。预览模式整页换成 iframe（复用 `/api/preview/<locale>/` + buildId 缓存失效），顶部保留语言、设备宽度（390 / 767 / 1120 / 1600）、刷新、在新窗口打开、退出预览。
- **窄屏（<1200px）**：结构栏与检查器降为抽屉（ui-kit `Drawer`），画布独占；不新增响应式断点，沿用 ui-kit 既有断点。
- **detail-preset 页**：模块区只读并显示说明「此页由模板渲染，模块不参与呈现」；只允许改标题 / 简介 / 撤下。

### 2.2 页面生命周期

| 动作 | 入口 | 行为 | 约束 |
| --- | --- | --- | --- |
| 新建 | 页面页头主按钮 + 列表空态 | 三步向导（见 §2.3） | 首页不可新建；`detail-preset` 至多一个（I-09） |
| 复制 | 行菜单「复制页面」 | 新 ULID、标题与模块原样复制、地址按语言加 `-2`/`-3`、不复制导航、`withdrawn: false`、`order` 排在原页之后 | 任一语言地址冲突即自动加序号；复制不修改任何用户文字；首页与详情预设页不可复制（`invalid-state` / `detail-preset-exists`），行菜单不提供入口 |
| 打开 | 行点击 | `#/pages/<id>` | — |
| 撤下 / 取回 | 行菜单 + 检查器开关 | 写 `Page.withdrawn` | 撤下后站点与导航都不出现；地址保留（既有语义） |
| 删除 | 行菜单两段式确认 | 进 `.trash/`、移除导航条目、`detached` 记槽位与子页 | 首页拒绝（`home-protected`）；**有子页拒绝**（`has-children`，新增） |
| 排序（12-B） | 列表拖拽 / 行菜单上移下移 | 写 `order` | 同级内排序；首页恒为第一 |
| 改父级（12-B） | 检查器「页面设置」 | 写 `parentId` | `invalid-parent` / `parent-cycle`；子页地址前缀不合法时拒绝并列出子页 |
| 改地址（12-B） | 检查器「页面设置」按语言一行 | 写 `project.addresses.<locale>.<id>` | I-01 / I-02；I-07 两向（自身前缀与子页前缀——子页前缀将不合法时拒绝并列出子页）；提示旧地址会生成跳转存根页（ADR-0048） |

页面状态 = `{ 正常, 撤下, 该语言未发布 }`，列表行用三种徽章表达；「该语言未发布」= 当前预览语言的地址表里没有该页 id。

### 2.3 新建页面向导（三步）

1. **选类型**：卡片式四选一（关于 / 画廊 / 作品详情预设 / 自定义），每张卡写明「这页用来做什么」与「建议包含哪些板块」——创建契约落 `modules: []`，板块由用户在搭建器里手动添加，卡面不承诺自动生成；首页与已存在的详情预设置灰并给出原因。
2. **填标题与地址**：标题（必填，≤20 字素）；地址由标题自动推导（复用地址规则 I-02 的 slug 化），可改；实时校验格式与唯一性。**只写源语言地址**——其余语言默认「未发布此页」，在 12-B 的页面设置里补。
3. **选位置**：父页面（默认根）、排序位置（默认末尾）、是否加入导航（默认否，M05-R02）。

完成后：写 `content/pages/<ULID>.md` → 写 `project.json` 地址表 → 视选择写 `navigation` → 跳转到新页面的搭建器，焦点落在标题输入框。

### 2.4 导航编辑器（新路由 `#/navigation`）

- 侧栏在「页面」之后增第 9 个入口；`router.ts` 的 `RouteId` 扩一项。
- 列表 = `Project.navigation` 的可视化编辑：条目显示页面标题、地址、槽位序号、label（按语言）；支持添加（从页面选，已在导航里的页面置灰）、删除、拖拽排序、上移/下移按钮。
- **真相源只有一个**：`Project.navigation`。`Page.inNavigation` 改为**派生投影**（服务端按导航条目计算），页面保存补丁不再发送该键；导航写入时同步回页面 frontmatter，保证两处字面一致（`data-model.md` 的字段不动，schema 零改动）。
- 槽位冲突（重复 `order`）当场拒绝，复用既有 `nav-slot-occupied`。
- 空导航是合法状态（单页站）：空态文案说明「导航为空时，站点头部不显示菜单」。
- 撤下页面的条目：显示删除线 + 「撤下中，站点不显示」，不自动删除。

### 2.5 模块库与模块操作

模块库只列三类（不新增）：

| 类型 | 名称 | 一句话 | 默认字段 |
| --- | --- | --- | --- |
| `catalog` | 目录 | 一组带目标链接的卡片，适合首页 / 索引页 | `entries: []` |
| `section` | 板块 | 带标题与引言的图片分组，适合叙事页 | `title: ''`、`intro: {}`、`source: fixed([])` |
| `gallery` | 图集 | 纯图片墙，适合作品集页 | `title: ''`、`source: fixed([])` |

操作：

- **添加**：模块列表底部或卡片间「+」→ 三选一面板（类型名 + 一句话 + 适用页面类型提示）→ 插入到当前选中模块之后（无选中则末尾）→ 自动选中并把焦点放到检查器标题输入框。
- **复制**：深拷贝当前模块，插到其后；**不改任何字段**，toast 提示「已复制，请修改标题与取材」。
- **删除**：既有两段式确认；删除后重映射 catalog 的 section 目标（既有逻辑），焦点回到相邻模块。
- **拖拽排序**：HTML5 原生拖拽（零依赖）；落点高亮；松手时用**索引映射表**重写所有 `target.kind === 'section'` 的 catalog 条目（不是简单 `±1`，跨多位移动要按旧→新下标映射）。同时保留上移/下移按钮供键盘与 e2e 使用。
- **折叠**：非选中模块默认折叠为摘要行；选中模块展开。
- **空标题**：新建模块标题为空串（schema 允许），检查器聚焦并要求填写；页面在标题缺失时显示「待填写」徽章，但**不阻断保存**（不代写文字）。
- **detail-preset**：模块区只读。

### 2.6 三类取材器（内容组装的核心）

统一交互：点「添加」打开右侧 Drawer，网格或树选择，确认后追加到列表；列表行显示缩略图 + 标题 + 类型徽章 + 拖拽手柄 + 移除按钮。

| 取材器 | 用在哪 | 数据来源 | 交互 |
| --- | --- | --- | --- |
| 作品选择器 | `fixed.workIds`、catalog 条目 | `/api/state` 的 `works` + 封面缩略图 | 网格多选、搜索、筛选（全部 / 单图 / 组照）、已在列表里的置灰 |
| 合集选择器 | `follow.collectionId` | `/api/state` 的 `collections`（树 + `memberCount`） | 树选择、父子展开、选后显示「含 N 个合集 / M 个作品」预览 |
| 素材选择器 | catalog 条目 `imageAssetId` | `/api/state` 的 `assets` + `/api/asset/:id/image?width=480` | 网格单选、搜索、显示已用于其他条目的标记 |

- **封面口径**：`WorkSummary` 新增 `coverAssetId` 投影——单图 = 其 `assetId`；组照 = `coverAssetId ?? members[0] ?? null`。界面不再自己推导。
- **条目列表**：作品条目 80px 缩略图 + 标题 + 移除；支持拖拽排序（顺序即 `workIds` / `entries` 顺序，会印在站上）。
- **目标选择器**（catalog）：两级「页面 / 本页板块」。页面级显示页面标题与地址；板块级显示**模块标题**（不是下标），选择时画布对应卡片高亮并滚动到可视区；`missing` 是显式选项（「暂不链接」），保存允许、发布前由检查链提示。
- **已选计数**：每个选择器入口显示「已选 N」；空态给行动文案（去素材库 / 去建组照）。
- **不做**：在取材器里新建素材 / 新建作品（引导到对应页面，保持单一职责）。

### 2.7 保存与预览循环

- **保存**：保留手动保存（写盘要取 `.lock`、要原子写），新增 `Ctrl/Cmd + S`；保存按钮在脏、保存中、成功、失败四态之间切换（SaveDock 既有）。
- **保存失败**：信封 `errorKind` + `issues[]` 的 `path` 映射到具体输入框（标题、地址、模块 N 的标题…），字段标红并滚动到首个错误；不拼句子，按 code 查表。
- **保存后**：若预览过期（`stale`）自动触发一次 `POST /api/build`，进度走 SSE；预览面板显示「正在生成预览…」，完成后自动刷新 iframe（buildId 变化即缓存失效）。
- **预览**：编辑/预览双模式；语言按 `site.locales`；设备宽度四档；iframe 直接指向**当前页**的地址而不是首页；未保存时横幅「预览是上次保存的版本」；「在新窗口打开」走同一 preview URL。
- **页面 body 退场**：移除页面编辑器的正文编辑区（服务器 `body` 特权保留不动，作品编辑仍在用）；开 ADR 登记，并删除 `buildPagePatch` 中的 `body` 键（页面侧）。
- **不做**：自动保存（锁与写盘风险）、未保存实时预览。

### 2.8 多语言填充

- 页面 intro、section intro、导航 label 均按 `site.locales` 渲染语言 tab；每个 tab 一个输入框，未填的 tab 显示「未填写（构建时回退到源语言）」——回退语义见 `data-model.md:86`。
- 提供「从源语言复制」按钮（用户主动动作，允许）；不自动填充。
- 预览语言切换只影响预览，不改编辑对象；切换时若当前页在该语言无地址，预览给「该语言未发布此页」说明页而不是 404。
- 页面标题不参与（schema 是纯字符串）。

### 2.9 配方（内置只读）

新建向导第 1 步的「默认包含哪些板块」来自内置配方表（代码常量，不走项目文件）：

| 页面类型 | 配方 | 说明 |
| --- | --- | --- |
| 关于 | `section(fixed[])` ×2 | 第一段自我介绍，第二段补充 |
| 画廊 | `catalog([])` + `gallery(fixed[])` | 先索引后图墙 |
| 作品详情预设 | `[]` | 由模板渲染，不需要模块 |
| 自定义 | `section(fixed[])` | 最小可用 |

- 配方只决定「新建时插入哪些空模块」，不写任何文字。
- 不做用户自定义配方、不做跨页复用。

### 2.10 校验与发布安全网

- **保存前（编辑器内联）**：标题必填（页面 / section / gallery / catalog 条目）、section 目标有效（既有 `hasInvalidSectionTarget`）、follow 的合集存在、catalog 目标存在或显式 `missing`、地址格式与唯一（12-B）。
- **页内汇总条**：画布顶部显示「本页 N 处待处理」，点击跳到对应模块。
- **发布前**：复用既有 `/api/check` 与发布面板；发布面板按当前页过滤诊断（`target` 指向本页或本页模块），并给「先去检查页」链接。
- **零新增诊断 code**：所有提示来自既有 CHK-* 与 reason token。

### 2.11 交互与无障碍细则

- 键盘：`Ctrl/Cmd+S` 保存、`Ctrl/Cmd+Enter` 预览、`Esc` 退出预览 / 关闭抽屉、`Delete` 不直接删模块（必须经菜单与确认）。
- 模块上移/下移是可聚焦按钮，`aria-label` 带模块标题；拖拽之外必须有一条纯键盘路径。
- 删除模块 / 删除页面 / 关闭抽屉后焦点归还到合理位置（沿用 `focus-after-delete` 的相邻项规则）。
- 所有文案走 `messages.ts` 中英双份；所有颜色/间距走 ui-tokens，不写裸值。
- 画布为 `role="list"`、模块卡片为 `role="listitem"`；当前选中项 `aria-current`。

## 3. 契约与 ADR（先契约后代码）

| ADR（拟） | 内容 | 触及冻结文档 |
| --- | --- | --- |
| `0056-page-lifecycle-routes.md` | 新增四条路由：`POST /api/content/page`（create）、`POST /api/content/page/:id/duplicate`、`POST /api/content/page/:id/structure`、`POST /api/content/page/:id/address`；载荷、错误信封、reason token `duplicate-address` / `detail-preset-exists`（复用 `has-children` / `invalid-parent` / `parent-cycle` / `not-found` / `invalid-state`） | `studio-http.md` §3（+§5） |
| `0057-state-projection-page-builder.md` | `PageSummary` 增 `parentId`；`WorkSummary` 增 `coverAssetId`（单图=assetId，组照=cover ?? members[0] ?? null）；`inNavigation` 改为按 `Project.navigation` 派生 | `studio-http.md` §3 state 行 |
| `0058-page-body-retires-from-studio.md` | 页面编辑器不再读写 `body`；服务器 `POST /api/save` 的页面 `body` 特权**保留**（零行为改动），仅 UI 退场 | `studio-http.md`（引用既有条款，可能零正文改动） |
| `0059-preview-after-save-policy.md` | 保存成功后若预览过期则自动构建一次；预览只反映构建产物；失败不回滚保存 | 无（实现策略） |

- **不新增诊断 code**，reason token 由 ADR-0056 登记进 `docs/adr/0026-wave4-studio.md` §3 词表（该词表的增补方式沿用 ADR-0044 先例）。
- **不动 `data-model.md`**：页面、模块、地址表的结构零改动；`Page.inNavigation` 字段保留、值由导航同步。
- **不动 `packages/*`**：页面创建 / 复制在 `apps/studio/src/server/content.ts` 内组合既有 `project-io` 原语（`writeTextAtomic` / frontmatter 序列化 / 地址写入）。若实现时发现必须新增包导出（会改冻结的 `packages.md`），**停下写手记**，不自行加。
- 若 `studio-http.md` 的改动超出 ADR 点名范围，同样停下。

## 4. 工作树

- 路径：`E:\project\code\Photography\page-builder-w12`
- 分支：`feat/w12-page-builder`
- 基线：`main` 提交 `9e2670d`（= `56b4acd` + 本任务书提交，2026-10-27 切树）；开工前 `git status` 必须干净。
- 端口按 `tests/ports.ts` 自动派生（ADR-0049），**不手工指定**；若配置加载报端口段容量错误，停下写手记。
- 本波分两期：**12-A（S0～S6）先交付并验收**，12-B（S7～S12）在 12-A 验收结论出来后再开工；两期同一工作树、同一分支，但 12-B 不得在 12-A 未验收时抢跑。
- 每片独立提交（12-A 至少 7 笔、12-B 至少 6 笔），提交信息英文关键字 + 中文摘要，正文写验证与风险。

## 5. 切片

> 顺序即依赖顺序。每片结束 `pnpm check` 全绿；S2 起加 `pnpm test:e2e`（S2 的 e2e 链留在 `studio-smoke.spec.ts` 内，共享夹具不能在独立 spec 里并行抢服务）；S2 改动到既有视觉基线覆盖的界面（侧栏第 9 入口、页面列表、页面检查器），须跑 `pnpm test:visual` 并按 `docs/dev/testing.md` §8 的更新纪律重制基线；S3 起每片必跑。五门禁串行跑，不在同一树并行。

### 12-A：收口（把主功能跑通）

#### S0 契约先行与投影落地

**口径**

- 写 ADR-0056 / 0057 / 0058 / 0059，同步 `studio-http.md`（ADR 授权范围内）。
- 服务端投影：`PageSummary.parentId`、`WorkSummary.coverAssetId`；`inNavigation` 改为按 `Project.navigation` 派生（读路径一次改到位）。
- `apps/studio/src/ui/data/types.ts` 与 `server/state.ts` 同步（`client.ts` 只引用 `StatePayload`，类型自动跟进；`mapping.ts` 是诊断 code 文案表，与投影无关）；测试夹具随类型报错逐个补键，`/api/state` 端点断言收紧为新键集。

**验收**

- 端点级测试钉投影键集与派生语义（导航加/删后 `inNavigation` 跟着变）；`docs:check` 9 规则绿。

#### S1 页面生命周期服务端

**口径**

- `POST /api/content/page`：`{ kind, title, address, parentId?, order?, inNavigation? }` → 写页面文件 + 源语言地址（+ 可选导航）；`kind: 'home'` 拒绝；`detail-preset` 已存在拒绝。
- `POST /api/content/page/:id/duplicate`：新 ULID、标题与模块原样、各语言地址加序号、不复制导航、`withdrawn: false`、`order` 紧随原页；原页 `kind: 'home'` / `'detail-preset'` 拒绝（`invalid-state` / `detail-preset-exists`）。
- 删除守卫：有子页给 `precondition` / `has-children` + `children[]`。
- 全部在 `.lock` 内、原子写；零新增诊断 code。

**验收**

- 端点测试 ≥10 条：创建成功与文件形状 / 地址重复 / 地址格式 / 父页不存在 / 详情预设已存在 / 复制成功与地址自增 / 复制首页被拒 / 复制详情预设被拒 / 子页删除被拒 / 首页创建被拒。
- 创建后 `pnpm fixtures:verify` 不受影响（`typical` 零改动）。

#### S2 页面列表、新建向导与导航编辑器

**口径**

- `PagesPage`：页头「新建页面」主按钮、行菜单（打开/复制/撤下/删除）、徽章（导航/撤下/当前语言未发布）、空态主按钮。
- 新建向导三步（ui-kit `Steps` + `Drawer`）：类型 → 标题/地址 → 位置与导航。
- 新路由 `#/navigation` + 侧栏入口：列表、添加、删除、排序、label 多语言。
- 导航写路径（ADR-0057 §2.2-4）：`POST /api/save` 的 project 补丁带 `navigation` 时，同锁校验槽位 `order` 不重复（`precondition` / `nav-slot-occupied` + `project.json`）并回写受影响页面的 `inNavigation`（frontmatter 镜像，正文与其它键原样）。
- 「在导航」勾选框从页面检查器移除，改为「管理导航」链接（`inNavigation` 不可再直接写）。
- 页面正文编辑区同步退场（ADR-0058：`PageDraft` 去 `body`、`buildPagePatch` 不发 `body`、编辑器删正文输入框；服务器 `body` 特权与已存正文一字不动）。本条原列在 S5，S2 与「在导航」退场同一批改动，前移到这里。

**验收**

- 单测覆盖向导各步与错误态、导航编辑器各态（含 `nav-slot-occupied` 与 `inNavigation` 回写的端点用例）；e2e 一条「新建页面 → 出现在列表 → 加入导航 → 预览可见」。

#### S3 搭建器外壳与模块操作

**口径**

- 三栏（240 / auto / 320）+ 模块卡片 + 折叠 + 菜单（上移/下移/复制/删除）+ 添加模块面板。
- `page-editor-model.ts` 新增 `insertModule` / `duplicateModule` / `moveModuleTo`，全部做 catalog section 目标重映射（`moveModuleTo` 用索引映射表）。
- 画布选中态、检查器切换、detail-preset 只读态。

**验收**

- 单测：插入位置、复制深拷贝、跨多位拖拽后目标映射、删除后映射、空标题态。
- e2e：添加两个模块、键盘下移、catalog 目标仍指向正确模块；模块拖拽本身只用单测（Windows 拖拽 e2e 不稳）。

#### S4 内容组装（三类取材器）

**口径**

- 作品 / 合集 / 素材三个 Drawer；缩略图走 `/api/asset/:id/image?width=480`；条目行 80px 缩略图 + 拖拽排序 + 移除。
- 目标选择器两级化，模块标题而非下标；画布高亮定位。
- 已选计数、空态行动文案、去重置灰。

**验收**

- 单测：选择 / 去重 / 排序 / 移除 / 计数 / 目标显示名。
- e2e：从 Drawer 选 3 张作品 → 保存 → 预览出现 3 张。

#### S5 保存与预览循环

**口径**

- `Ctrl+S` / `Ctrl+Enter`；保存后自动构建 + SSE 进度 + iframe 刷新；脏横幅；issue 定位到字段。
- 预览模式、语言、设备宽度、当前页地址、新窗口。
- 页面 `body` 退场（ADR-0058）已在 S2 落地；S5 只需在 e2e / 单测里复核页面无正文编辑区、补丁无 `body` 键。

**验收**

- e2e：改标题 → 保存 → 预览标题变化；改模块 → 未保存时横幅出现。
- 单测：issue.path → 字段映射、脏检测不变。

#### S6 收口（12-A）

- 视觉基线新增搭建器四态（空页、有模块、取材抽屉、预览模式），Windows 生成。
- 报告 + 工作树手记 + ROADMAP §2/§4 更新 + ARCHITECTURE §13 轮次记录。
- 五门禁全绿并记录真实数字。

### 12-B：深化（让搭建器好用）

#### S7 页面结构与地址

- 检查器「页面设置」：父级（排除自身与后代）、同级排序、地址按语言一行（`AddressInput`）。
- `POST /api/content/page/:id/structure` 与 `POST /api/content/page/:id/address`（ADR-0056 已定形状）。
- 校验：`duplicate-address` / I-02 格式 / I-07 两向（改父级或改本页地址致子页前缀不合法时拒绝并列出子页，`invalid-state` + 顶层 `children[]`）/ `invalid-parent` / `parent-cycle`。
- 改地址后提示「旧地址会自动保留跳转页」（ADR-0048 的 `moved-alias`，仅在上一版产物存在时生成）。
- 验收：端点测试 7 条 + e2e「改地址 → 重建 → 旧地址 200」。

#### S8 组装深度

- 作品选择器「全选当前筛选」「按合集导入」；合集选择器的成员预览。
- catalog 目标的画布连线/高亮（选中条目时高亮目标模块）。
- 「加一组」组合块（只用三类模块的组合：标题+图集 / 双段叙述）。
- 同标题模块的重复提示（不阻断）。
- 验收：单测 + e2e 一条组合块插入。

#### S9 多语言填充

- 页面 / section intro 与导航 label 按 `site.locales` 渲染 tab；未填提示回退；「从源语言复制」。
- 预览语言切换的「未发布此页」说明页。
- 验收：单测各语言态；e2e 切换语言预览。

#### S10 配方与模板联动

- 新建向导的配方卡片与模块预览。
- 当前模板能力提示（来自 `/api/templates` 的 `slots` / `layouts`）：该模板支持哪些页面类型；换版前的兼容性提示（`checkSwapCompatibility` 的结果呈现给用户，不自动换）。
- 验收：单测 + 一次真实换版提示走查。

#### S11 校验与发布安全网

- 页内校验汇总条 + 跳转；发布面板按本页过滤诊断 + 「去检查页」。
- 验收：e2e 一条「制造 missing 目标 → 发布面板出现本页提示」。

#### S12 收口（12-B）

- 全量 e2e 与视觉基线、报告、手记、ROADMAP、ARCHITECTURE §13。
- 五门禁全绿并记录真实数字。

## 6. 硬规则

1. **冻结契约先 ADR**：`docs/specs/**`、`docs/architecture/**`、`docs/dev/testing.md` 不得就地改；本波只碰 `studio-http.md`（ADR-0056 / 0057 点名范围内）。
2. **不新增模块类型、不新增诊断 code、不新增依赖**；`packages/*` 预期零改动。
3. **一切写盘走 `.lock` + 原子写**；页面创建 / 复制 / 结构 / 地址都复用既有写路径原语。
4. **`typical` 夹具不动**；e2e 用临时目录副本。
5. **不在同一工作树并行跑门禁**；端口由 `tests/ports.ts` 派生。
6. **不代写用户文字**：配方、模板、默认值都不生成会印在站上的句子；默认标题为空串。
7. **不越界**：不碰 `apps/desktop`、`apps/site-runtime/templates/**`、`.agents/skills/**`；`packages/*` 不得 import `apps/*`。

## 7. 已知坑

| 坑 | 表现 | 正确做法 |
| --- | --- | --- |
| section 目标是「本页模块下标」 | 任何顺序变化都会让 catalog 指错板块 | 所有插入/删除/移动都走统一重映射；跨多位移动用索引映射表，不要 `±1` |
| `inNavigation` 是双份 | 勾选框改了页面字段，站点毫无变化 | 以 `Project.navigation` 为唯一真相，投影派生 + 导航写入时同步 frontmatter |
| `PageSummary` 无 `parentId` | 树形列表拿不到父级 | S0 先扩投影再写界面 |
| `WorkSummary` 无封面 | 取材器只能显示文字行 | S0 扩 `coverAssetId`，单图与组照统一口径 |
| 地址在 `project.json` | 改地址要整表原子写 + 锁；并发易丢 | 走专用路由，锁内读改写，不前端拼对象 |
| `detail-preset` 唯一 | 新建第二个会破坏 I-09 | 创建路由拒绝 + 向导置灰 |
| 预览是构建产物 | 「保存了但预览没变」常被误判为 bug | S5 的自动构建 + 进度提示 + 脏横幅要一起做 |
| 页面 `body` 存了不渲染 | 用户以为是功能 | UI 退场，ADR 写明 |
| Windows 拖拽 e2e 不稳 | 拖拽断言偶发失败 | 拖拽只做单测；e2e 用键盘上移/下移 |
| ui-kit 无通用 Dialog | 向导 / 取材器可能想用弹窗 | 用 `Drawer`；若要补 `Dialog`，自研、零依赖、单独提交 |
| `Page.inNavigation` 与导航不同步 | CHK 与构建结论打架 | 导航写入时同步；S0 一次改到位，不留半套 |

## 8. 已定口径与待复核

### 8.1 本设计已定（执行者照做）

- 三栏 240 / auto / 320；窄屏降抽屉。
- 导航独立路由 `#/navigation`，侧栏第 9 入口。
- 模块只做三类；模块操作 = 添加 / 复制 / 删除 / 拖拽 / 折叠。
- 预览以构建产物为准；保存后自动构建一次。
- 页面 `body` 在 Studio 退场，服务器特权保留。
- 新建页面只写源语言地址；其余语言「未发布」。
- 复制页面不改任何用户文字；地址冲突自动加序号。
- 配方只读内置，不写文字。
- 工具栏、检查器、取材器全部复用 ui-kit，不引新依赖。

### 8.2 待主会话复核

- ADR 编号 0056～0059 是否按此顺序落；reason token `duplicate-address` / `detail-preset-exists` 的命名。
- `WorkSummary.coverAssetId` 对单图返回 `assetId` 是否算「投影语义扩写」，还是应另起字段名。
- `inNavigation` 改派生后，`PageEditorView` 的勾选框移除是否需要在 ADR 里单独写一条「交互退场」。
- 12-B 是否在 12-A 验收后单独立项（建议：是）。

### 8.3 需站长拍板（开工前）

1. **12-A 先交付、验收后再开 12-B**——接受还是要求一口气做完？
2. **新建模块标题默认空串 + 聚焦填写**（不代写「未命名板块」）——接受这个产品口径吗？

## 9. 交付

- 12-A：可创建 / 复制 / 删除页面，可编辑导航，可增删复制拖拽模块，可用三类取材器组装内容，保存后在预览里看到当前页。
- 12-B：页面结构与地址可改、多语言可填、配方与模板信息可见、发布前有本页安全网。
- 每片提交正文写验证命令与真实数字；收口写报告与手记；ROADMAP §2/§4 与 ARCHITECTURE §13 同步。
- 产品验收 = 站长按 §1.3 的三个产品句实操走一遍；通过前不写「页面搭建验收完成」。
