---
title: 工作台与桌面界面整体重构规划
summary: 基于实机双视口视觉诊断定稿的「现代摄影暗房 + 一体化无框壳 + Figma/可画式页面编辑器」五阶段重构蓝图与验收标准
status: living
updated: 2026-12-01
sources:
  - docs/ARCHITECTURE.md
  - docs/ROADMAP.md
---

# 工作台与桌面界面整体重构规划

> 本文档为「摄影建站工具（photography-site-builder）」工作台与桌面壳整体重构的权威施工蓝图。所有设计拍板已于 2026-12-01 完成，实施过程严守仓库红线、包边界与既有冻结规格。

## 1. 重构背景与实机诊断摘要

基于 `main` 分支 `f7f2cb3`（2026-12-01），在仓库外临时目录初始化「林光摄影档案」测试站点（采用 `photography-portfolio` 搭配，导入 8 张样张、建立 3 个单图作品、1 个 3 图组照、3 个分级合集、5 个页面及 1 个自定义板块样本），真实启动 Electron 桌面端并在 **1440×900** 与 **1100×800** 双视口截取 30 张画面后，确认当前存在以下核心短板：

1. **桌面启动页与主窗口外观割裂（`apps/desktop`）**：
   - 启动页（`launcher-window.ts`、`launcher.html`、`launcher.css`）顶部直接露出 Electron 默认英文菜单栏 `File / Edit / View / Window` 和默认原子图标，浅白底配蓝圆角按钮与进入后的黑金工作台完全割裂；「网站搭配」默认落在「空白站」且缺少最近站点列表。
   - 主窗口（`window.ts`）顶部同时堆叠 Windows 原生标题栏、原生「文件 / 视图」菜单条以及左侧栏品牌区（其中 `LOCAL STUDIO` 仅 8px 几乎不可辨），右侧紧贴一条刺眼的白色系统默认滚动条。
2. **基础控件与层级故障（`packages/ui-kit`）**：
   - **严重显示故障**：素材库点击照片弹出大图灯箱（`Lightbox`）时，底层网格的勾选框、右侧「素材详情」卡片与底部工具条全部穿透浮在大图正中央，左上角文件名与页面标题「素材库」重叠。
   - `.psb-button--ghost` 常态无边框无底色，导致全站高频操作（选择文件夹、上移/下移、全选、取消、关闭、行内编辑）退化为难以辨识的纯文字。
   - `ui-kit.css` 单文件高达 5,111 行，把基础组件样式与 9 个业务页面的专属布局耦合在一起；`@base-ui/react@1.9.0` 仅使用了 `Dialog` 与 `Menu`，下拉框、开关、页签、提示气泡仍为浏览器原生控件。
   - `packages/ui-kit/package.json` 的 `sideEffects: ["*.css"]` 无法匹配子目录样式，导致 `apps/studio/vite.config.mjs` 被迫关闭构建优化（`treeshake: false`）。
3. **两代页面编辑器断层与高频工作流断点（`apps/studio`）**：
   - **页面列表（`PagesPage.tsx`）与现行板块编辑器（`BlockEditorView.tsx`）**：页面列表未按真实页面顺序排列（`order` 为 4→1→0→3→2，首页排在第三行）；现行 v2 板块编辑器处于裸网页表单态——顶部 4 个按钮样式雷同且缺返回入口，标题/简介/撤下硬占上半屏，中间板块清单用默认数字编号加细黄框，右侧检查器对 0 参数板块仍画空「参数」框、直接暴露 `avatar` / `headline` 等英文键名并给可选空槽打红框，且 **1100×800 窄屏未做抽屉适配**，三栏被挤成约 220px 细柱子。
   - **项目概览（`ProjectOverviewPage.tsx`）**：「最近素材」存在约 60px 莫名左缩进；左右卡片底边失衡；「最近提交」直接暴露 CLI 命令与 ULID 编号且编号与短哈希粘连（如 `导入 8 张照片5048d47`），时间折成两行；统计指标不可点击跳转。
   - **导入与素材库（`ImportPage.tsx`、`LibraryPage.tsx`）**：导入队列与底部「导入所选」栏宽不对齐；文案含内部开发术语；素材卡片因「被引用」标签高度不一；导入后缺少快捷建作品路径。
   - **作品与合集（`WorksPage.tsx`、`WorkEditorView.tsx`、`SeriesEditorView.tsx`、`CollectionsView.tsx`）**：作品列表缺画廊视图、搜索与筛选，行尾编辑按钮是下划线超链接，右上主按钮跳回导入而非建作品；单图编辑右栏上下卡片宽度错位（60% vs 100%）且直接展示字符数口径、Markdown、SHA-256 校验和与 `.trash/`；合集管理初次进入右半屏空洞，「加入合集」只能按纯文件名盲选，缺少照片缩略图。
   - **导航、设置、预览发布与检查状态（`NavigationPage.tsx`、`SettingsPage.tsx`、`PreviewPage.tsx`、`PublishPanel.tsx`）**：导航页默认空框与「源语言显示文字必填」提示误导用户；设置页「AI 协作」卡片长命令不换行撑出全页底部横向滚动条，且包含空的「模板预设」行与低对比度蓝紫链接；左下角「检查 · 通过」常驻状态与抽屉内「还没有检查结论」及预览页「发布级检查有 1 条阻塞」自相矛盾，1100px 窄屏下桌面预览框被压成手机宽度。

---

## 2. 已拍板设计基线与硬红线

### 2.1 用户已拍板的 5 项设计决策与补充要求

| 编号 | 决策主题 | 已拍板结论 |
| --- | --- | --- |
| 1 | 工作台整体视觉方向 | **「现代摄影暗房」精致深中性灰工作台**（中性深炭灰明度阶梯 + 克制柔金强调 + 暖白公开站预览置于暗房看片台） |
| 2 | 工作台控件质感 | **克制微圆角（4～6px）+ 细腻明度分层 + 定制暗色细滚动条**；公开站设计令牌 `@psb/ui-tokens` 保持冻结不动 |
| 3 | 桌面窗口顶部结构 | **无框一体化 40px 顶栏**（Electron `titleBarStyle: 'hidden'` + Windows 原生 `titleBarOverlay`），移除原生「文件 / 视图」菜单条，站点切换、在文件夹中显示、真实检查状态胶囊与预览快捷入口整合进顶栏；启动页同步统一主题并去菜单条 |
| 4 | 核心页面编辑器形态 | **宽屏分屏实时预览 + 结合 Figma / 可画（Canva）风格编辑栏**：左侧图标工具轨 + 可折叠面板、中间实时交互预览/结构舞台、右侧上下文属性检查器；窄屏自动退化为滑出抽屉 |
| 5 | 旧版（v1）页面搭建器策略 | **忽略已过时的旧版 v1 页面搭建器**（`PageEditorView.tsx` 仅保编译与基础功能不破，不投入额外视觉精修），全力聚焦现行 v2 摄影作品集工作流与 `BlockEditorView.tsx`，同时拆解瘦身 `ui-kit.css` |

### 2.2 不可逾越的仓库红线

1. **D-007 组件基座红线**：不引入 Ant Design、Mantine、MUI、Tailwind 等通用组件库做基座；继续坚持 **Base UI（`@base-ui/react@1.9.0`）行为基元 + 自研外观**。
2. **包边界红线**：`packages/*` 不得引用 `apps/*`；`packages/ui-*` 不得引用业务包；`packages/core-schema` 保持既有零业务外依赖边界。
3. **契约冻结红线**：`packages/ui-tokens/src/tokens.css` 与 `docs/specs/*.md`（含 `data-model.md`、`diagnostics.md`、`checks.md`、`template-contract.md`、`studio-http.md`）不得擅自破坏；公开站导出 HTML/CSS 不受工作台换肤影响。
4. **工程规范与可读性红线**：
   - 不堆砌冗余小标题、解释性装饰文字或大块无意义卡片；
   - 按钮禁止无区分的纯文字形态，每个可点击按钮必须具备明确交互线索（图标、轮廓、底色或清楚悬停态）；
   - 重构期间保持所有业务行为与 256 组自动化测试通过，不得删除或弱化现有断言。

---

## 3. 视觉系统与组件底座升级规范

### 3.1 工作台暗房色板与层级变量（仅改 `workbench-theme.css`）

保持 `@psb/ui-tokens` 原样不变，在 `packages/ui-kit/src/workbench-theme.css` 内将 `--psb-*` 工作台专用角色切换为中性深炭灰明度阶梯（去除早期绿灰偏色与 0 圆角硬套盒）：

| 角色类别 | 变量名建议 | 规划方向与用途 |
| --- | --- | --- |
| 背景阶梯 | `--psb-bg` / `--psb-sidebar-bg` / `--psb-surface` / `--psb-surface-raised` / `--psb-canvas-stage` | 由深到浅 4 级中性炭灰（如 `#121316` 顶栏/底轨 → `#18191d` 侧栏/主底 → `#1f2127` 卡片面 → `#272a31` 浮层/控件面），靠明度差而非 1px 粗边框区分区域 |
| 边框与分割线 | `--psb-line` / `--psb-line-soft` | 极细弱对比发丝线（如 `rgb(255 255 255 / 10%)` 与 `6%`），仅作边界辅助与输入控件描边 |
| 文字阶梯 | `--psb-text` / `--psb-text-muted` / `--psb-text-subtle` | 柔和暖白主字（`#f2f2f0`）、中灰次字（`#a6a9b3`）、低强调辅注（`#737782`），严禁 8px 极小文字（最小辅助字号 ≥ 11px） |
| 强调与焦点 | `--psb-accent` / `--psb-accent-hover` / `--psb-accent-dim` / `--psb-focus` | 柔金（`#ddc28e` 系）仅用于主 CTA、当前页/选中板块指示线、焦点环 |
| 圆角与滚动条 | `--psb-radius-sm` / `--psb-radius-md` / `--psb-radius-lg` | 工作台专用 `4px`（小按钮/标签）/ `6px`（输入框/卡片）/ `8px`（对话框/浮层）；全工作台统一窄版暗色滚动条（`8px` 宽、半透明圆角滑块） |

### 3.2 四级明确可点击按钮规范（消灭纯文字幽灵按钮）

| 按钮级别 | 类名约定 | 视觉形态 | 适用场景 |
| --- | --- | --- | --- |
| 1. 主按钮 | `.psb-button--primary` | 柔金实心底 + 深墨文字 | 页面唯一核心主操作（导入所选、保存、发布、新建页面） |
| 2. 次按钮 | `.psb-button--secondary`（或默认 `.psb-button`） | 浅灰抬升底 + 清晰 1px 描边 | 常规操作（选择文件夹、刷新、导出 zip、复制路径） |
| 3. 轻量描边按钮 | `.psb-button--subtle`（替代原透明幽灵按钮） | 常态带极淡微底或微描边 + 匹配图标，悬停明显提亮 | 行内操作（编辑、上移、下移、关闭、在文件夹中显示） |
| 4. 危险按钮 | `.psb-button--danger` | 暗红微底 + 红色文字/描边 | 删除页面、解散组照、删除合集 |

### 3.3 样式文件拆分与 Base UI 控件补齐

1. **拆解 5,111 行 `packages/ui-kit/src/ui-kit.css`**：
   - `packages/ui-kit/src/styles/`：拆分为 `tokens-bridge.css`、`base-controls.css`（按钮、输入框、下拉框、开关、标签、徽章）、`overlay.css`（Dialog、SideDialog、Drawer、Menu、Lightbox、Toast）、`layout.css`（AppShell、PageHeader、SplitPane、SaveDock、WorkbenchTable）；
   - `apps/studio/src/ui/styles/`：把各业务页面专属样式（概览、导入、素材库、作品/组照、合集、页面列表、板块编辑器、导航、设置、预览发布）迁回工作台自身管理，彻底解除页面间样式串扰；
   - 同步修正 `packages/ui-kit/package.json` 的 `sideEffects` 为 `["**/*.css"]`（或明确列出 CSS 入口），以便恢复 `apps/studio/vite.config.mjs` 的正常打包树摇优化。
2. **补齐基于 `@base-ui/react@1.9.0` 的标准控件**：
   - `Select`（替代浏览器原生丑陋 `<select>`，统一暗色弹层与键盘导航）；
   - `Switch` / `Checkbox`（统一复选与开关质感）；
   - `Tabs`（用于设置页分区、素材库视图切换、检查器「板块属性 / 页面设置」切换）；
   - `Tooltip`（用于图标轨、紧凑工具按钮的悬停与键盘聚焦说明）；
   - **修复 `Lightbox`**：通过统一高层级遮罩与 Portal 隔离，确保大图预览 100% 覆盖底层导航、卡片勾选框与页面标题，支持键盘左右切换与 Esc 关闭。

---

## 4. 桌面外壳一体化方案（`apps/desktop`）

### 4.1 主窗口 40px 无框一体化顶栏

- **窗口配置（`apps/desktop/src/window.ts`）**：
  - 启用 `titleBarStyle: 'hidden'`，配置 `titleBarOverlay`（高度 `40px`，底色与顶栏一致、文字/图标色为暗房亮白 `#f2f2f0`），保留 Windows 原生最小化/最大化/关闭按钮及系统贴靠分屏特性。
  - **彻底移除原生顶部菜单条**（不再调用 `Menu.setApplicationMenu` 挂「文件 / 视图」条）；刷新、开发者工具保留快捷键（如 `Ctrl+R` / `F12`）。
- **顶栏区域布局（仅 40px 高，可拖动区标 `-webkit-app-region: drag`，所有按钮标 `no-drag`）**：
  - **左侧（项目身份区）**：精炼 `PS` 徽标 + **当前站点名下拉菜单**（展示当前站点名称与目录，下拉提供「切换最近站点」「打开其他站点…」「新建站点…」「在文件夹中打开站点目录」）；
  - **中间（导航语境区）**：纯窗口拖拽空白，进入二级编辑器（如页面编辑、作品编辑）时显示紧凑「返回 + 当前对象标题」；
  - **右侧（系统控制前）**：真实全局检查胶囊（「未检查 / 检查通过 / N 项提示 / N 项阻塞」，点击直接开关右侧诊断抽屉）+ 「预览与发布」快捷跳转按钮，右侧留出约 140px 避让系统 `titleBarOverlay` 窗口按钮。
- **桌面桥扩展（`apps/desktop/src/preload.cjs` + `main.ts`）**：
  - 按既有具名通道白名单规则（D-149）新增最小必要方法：`getRecentProjects()`、`switchProject(root)`、`newSiteFromApp()`（拉起启动页或选空目录新建），所有新通道保持严格参数校验与根路径隔离。

### 4.2 新版 `680×480` 暗房双栏启动页

- **窗口与外观（`launcher-window.ts`、`launcher.html`、`launcher.css`）**：
  - 主窗口级移除默认菜单栏（`win.setMenu(null)` / `autoHideMenuBar: true`），启用与主窗口同款的 `titleBarStyle: 'hidden'` + `titleBarOverlay`；
  - 全面切换为暗房深中性灰主题，与主工作台一脉相承；
  - 窗口调整为 `680×480` 双栏卡片：
    - **左栏（最近站点）**：读取 `recent.json` 展示最近打开的站点名称与简短路径，支持一键点击直达；无记录时显示「打开已有站点文件夹」主入口；
    - **右栏（新建站点）**：把旧下拉框升级为带简明结构示意图的双选卡片——**「摄影作品集（默认推荐）」**（含首页、街头/风光展列、关于与联系）与**「空白站」**，底部配高辨识度「选择空文件夹并创建」主按钮。

---

## 5. Figma / 可画（Canva）风格页面编辑器蓝图（`BlockEditorView`）

进入 `#/pages/<id>` 后，工作台自动进入更专注的创作画布布局（可收折全局主侧栏或提供「返回页面列表」直达），结合 Figma 的精准结构/属性栏与可画（Canva）的直觉板块流：

```text
+----------------------------------------------------------------------------------------+
| 40px 顶栏: [PS] [站点▾]  ← 页面列表 / 关于与联系     [编排|分屏|预览] [保存]  [检查] [_ □ ×] |
+----+-------------------+---------------------------------------+-----------------------+
| 52 | 260px 左抽屉面板   |  中间实时交互舞台（暗房看片底板）         | 300px 右侧属性检查器   |
| px |                   |  [桌面 1440 | 平板 767 | 手机 390]     | [板块属性 | 页面设置]  |
| 图 | · 页面板块大纲     |  +---------------------------------+  |                       |
| 标 |   1. 作者介绍      |  |     （实时呈现当前页面效果）      |  | 来源：[官方] 或 [本站] |
| 轨 |   2. 报价与服务 ◀  |  |  点击文字直接高亮并在右侧编辑     |  | 版式变体：[默认 ▾]     |
|    |   3. 联系方式      |  |  点击板块直接选中并同步大纲/检查器 |  | ----------------      |
| 大 |                   |  |                                 |  | 标题 [独立摄影师...]   |
| 纲 | + 添加板块         |  |  （纯编排态时切换为高可读卡片流）  |  | 简介 [在这里写一段...] |
| 板 | · 页面组合         |  +---------------------------------+  | 头像 [缩略图选片器]    |
| 块 | · 坏块诊断提示     |                                       | （0参数时不渲染空参数框）|
| 组 +-------------------+---------------------------------------+-----------------------+
| 合 | <1200px 窄屏时：左右 260px / 300px 面板自动转为滑出 SideDialog，保持中间画布全宽         |
+----+-----------------------------------------------------------------------------------+
```

### 关键设计细节

1. **三模式顶栏分段切换（取代现行 4 个雷同按钮）**：
   - 提供清晰的「**分屏实时预览**（≥1366px 宽屏默认）」「**纯结构卡片**」「**全屏预览**」三段开关（利用 `@base-ui/react` Tabs/SegmentedControl）；
   - 保存按钮仅在有未保存修改时以柔金主按钮亮起，旁边明确显示保存状态（「已保存」/「有未保存修改 · Ctrl+S」），预览构建在保存后自动静默刷新并给出轻量状态，不再把「构建预览」当成独立灰按钮让用户猜。
2. **页面元信息退居二线（释放整个上半屏）**：
   - 原先霸占上半屏的「页面标题 / 页面简介 / 撤下页面」收纳到右侧检查器的「**页面设置**」页签（未选中任何板块时也默认展示页面设置），把 100% 黄金视野还给板块编辑与实时预览。
3. **52px 图标工具轨 + 260px 左侧功能面板（可收折）**：
   - 点击工具轨图标在「**页面大纲**（拖拽/键盘/按钮排序、上移下移、复制、删除）」「**添加板块**（分官方板块 / 本站自定义标签页、支持搜索与分类筛选、坏块以柔和行内提示展示）」「**页面组合**」之间切换，不再把「板块库」和「页面组合」永久挤在左列拉长页面。
4. **中间实时交互画布（无缝复用现有 `preview-edit-bridge.ts`）**：
   - 宽屏分屏模式下，中间舞台顶部提供 `桌面 / 平板 / 手机` 设备宽度切换，下方实时渲染页面预览，**直接挂载现有的 `mountPreviewTextBridge`**：用户在预览画面里点击任意板块文字或空占位，自动选中对应板块并把右侧检查器焦点切到对应中文输入框，真正做到“指哪改哪”。
   - 若用户切到「纯结构卡片」视图，则展示紧凑高可读的板块卡片流（显示板块名称、来源徽章、内容摘要预览与拖拽把手），不再使用裸 HTML 编号列表。
5. **右侧检查器彻底去工程化（`BlockInspector.tsx`）**：
   - 当板块 `paramsSchema.properties` 为空时，**隐藏整个「参数」空框**；
   - 建立常见字段名中文化映射表（如 `avatar` →「头像照片」、`headline` →「主标题」、`caption` →「副标题/说明」、`bio` →「个人简介」、`highlights` →「亮点信息」、`works` →「展示作品来源」、`cover` →「封面照片」、`destination` / `links` →「跳转链接」等，未知自定义键再兜底展示）；
   - 图片槽不再只给纯文件名下拉框，升级为带缩略图预览的弹窗/网格选片器；
   - `required: false` 的可选空槽（如未选头像）不再显示刺眼红色警告框，改为中性虚线占位提示「未设置（可选）」。
6. **1100×800 窄屏完全自适应**：
   - 视口 `<1200px` 时自动切为「52px 图标轨 + 居中全宽画布 + 顶部触发按钮」，点击工具轨或检查器按钮通过 `SideDialog` 滑出抽屉完成编辑，绝不压扁主内容。

---

## 6. 五阶段施工路线图与每阶段验收标准

为保证零业务回退、每轮改动边界清晰可独立验证，全量重构拆分为 5 个串行阶段（推荐每阶段开一个独立工作树或单分支，验收通过后再合入 `main`）：

### 阶段 A：设计底座、样式拆解与桌面一体化外壳（最高优先）

- **主要改造文件**：
  - `packages/ui-kit/package.json`、`packages/ui-kit/src/workbench-theme.css`、`packages/ui-kit/src/ui-kit.css`（拆分为 `styles/` 子模块）与 `packages/ui-kit/src/components/*`（按钮 4 级样式、Base UI `Select`/`Switch`/`Tabs`/`Tooltip`、修复 `Lightbox` 层级与覆盖、`AppShell` 适配顶栏）；
  - `apps/studio/vite.config.mjs`、`apps/studio/src/ui/app/StudioApp.tsx`、`apps/studio/src/ui/app/DiagnosticsPanel.tsx`（真实检查状态：初始显「待检查」、跑完显「通过/警告/阻塞」）；
  - `apps/desktop/src/window.ts`、`launcher-window.ts`、`launcher.html`、`launcher.css`、`launcher.js`、`preload.cjs`、`main.ts`。
- **用户可见变化**：
  - 启动页与主窗口变成统一的现代暗房桌面软件，无原生白边/英文菜单/三层顶栏；
  - 全站按钮可点性清晰、滚动条变为暗色细条、素材库灯箱 100% 遮罩不再穿帮；
  - 顶栏集成站点切换、在文件夹中打开、真实检查状态胶囊与预览跳转。
- **阶段验收**：`pnpm check` + `pnpm test:e2e` + `pnpm test:desktop` 通过；实机截取启动页、主窗口整窗、1440×900 与 1100×800 壳层及素材库灯箱图确认无穿帮。

### 阶段 B：高频创作中枢——页面列表与 Figma / 可画风格页面编辑器

- **主要改造文件**：
  - `apps/studio/src/ui/routes/PagesPage.tsx`（按 `order` 排序、首页置顶高亮、行内明确「编辑页面」主操作）；
  - `apps/studio/src/ui/features/page-editor/BlockEditorView.tsx`、`BlockLibrary.tsx`、`BlockList.tsx`、`BlockInspector.tsx`、`CompositionPicker.tsx`、`block-editor-messages.ts`、新建 `BlockEditorView.css` 与中文字段映射；
  - `apps/studio/src/ui/features/page-editor/PageEditorPage.tsx`（提供同屏实时预览所需的状态与刷新回调，保持 `PageEditorView.tsx` 旧版仅兼容不破）。
- **用户可见变化**：
  - 现行页面编辑器全面升级为 Figma / 可画式四区创作工作台，支持宽屏所见即所得点击联动改字、窄屏抽屉编辑、全中文属性名、缩略图选片与隐藏空参数框。
- **阶段验收**：`pnpm check` + `tests/e2e/block-editor*.spec.ts` + `block-build.spec.ts` 全绿；实机在 1440×900 与 1100×800 下截图验收首页与「关于与联系」页的分屏/纯编排/预览/窄屏抽屉四态。

### 阶段 C：摄影资产与策展主链路——导入、素材库、作品、组照、合集

- **主要改造文件**：
  - `apps/studio/src/ui/features/import/ImportPage.tsx`、`dropzone.tsx`；
  - `apps/studio/src/ui/features/library/LibraryPage.tsx`（等高卡片网格、底部悬浮批量条新增「建单图作品」「建组照」「加入合集」入口、清晰详情侧栏）；
  - `apps/studio/src/ui/routes/WorksPage.tsx`（支持「画廊网格 / 精简表格」双视图、搜索与筛选、右上角「从素材库建作品」主路径）；
  - `apps/studio/src/ui/features/work-editor/WorkEditorView.tsx`、`series-editor/SeriesEditorView.tsx`（修正右栏卡片对齐错位，把校验和/物理路径收进可折叠「文件信息」，大照片占主角，去工程黑话）；
  - `apps/studio/src/ui/features/collections/CollectionsView.tsx`（默认选中首个合集；「加入合集」改用带真实缩略图的可视化选片网格，明确标出已归类作品）。
- **用户可见变化**：看图选片、建作品/组照、归类合集全链条实现“看图操作”，告别文件名盲选与表格后台感。
- **阶段验收**：`pnpm check` + `pnpm test:e2e` 全绿；实机 1440×900 / 1100×800 逐页截图核对对齐、等高网格与缩略图选片。

### 阶段 D：项目概览、导航、设置、预览发布全站收口

- **主要改造文件**：
  - `apps/studio/src/ui/routes/ProjectOverviewPage.tsx`（清除列表左缩进、4 个指标卡可点跳转+快捷操作区、将「最近提交」转为自然语言变更记录并消除编号粘连）；
  - `apps/studio/src/ui/routes/NavigationPage.tsx`（默认回退标题采用占位提示，不误报必填错误；行操作图标化）；
  - `apps/studio/src/ui/routes/SettingsPage.tsx`（AI 协作命令自动折行+一键复制消除横向溢出、清理 v2 无效「模板预设」行、蓝紫链接改次按钮、Base UI Tabs/分区整理）；
  - `apps/studio/src/ui/routes/PreviewPage.tsx`、`apps/studio/src/ui/features/publish/PublishPanel.tsx`（打通预览与发布检查状态，建立「① 检查 → ② 正式发布 → ③ 检查并导出 ZIP」清晰层次，1100px 窄屏发布栏自适应防压扁预览框）。
- **用户可见变化**：9 大页面设计语言彻底统一，全部信息自洽、零溢出、零误导文案。
- **阶段验收**：`pnpm check` + `pnpm test:e2e` 全绿；1440×900 与 1100×800 双尺寸全页无横向滚动条、无文字截断。

### 阶段 E：样式债清理、视觉基线刷新与全量整机验收

- **主要改造文件**：清理临时兼容别名与废弃 CSS、更新 `tests/visual/baselines/` 视觉回归基线、更新 `docs/ROADMAP.md` 与 `docs/ARCHITECTURE.md` 记录（必要时对桌面顶栏新交互补记一条轻量 ADR）。
- **阶段验收**：`pnpm check`、`pnpm docs:check`、`pnpm fixtures:verify`、`pnpm test:e2e`、`pnpm test:desktop`、`pnpm test:visual` 全量通过；使用 `pnpm package` 打出安装版/便携版实跑验证无框标题栏、启动页、拖动导入与在文件夹中显示。

---

## 7. 防回归与协作护栏

1. **选择器与测试接口兼容**：所有重构组件必须保留原有的 `data-psb`、`data-testid`、ARIA 语义角色（`role`、`aria-label`、`aria-current`）及既有导出类型签名，避免误伤单测与 Playwright 端到端用例。
2. **数据与服务端零耦合**：界面重构严格不触碰 `apps/studio/src/server/*` 与内核包写路径（若未来确实发现某处极小投影缺口，须先暂停并走评审确认，不夹带改契约）。
3. **每阶段必须实机双视口看图验收**：单跑代码检查不能替代视觉评审——每个阶段完成后必须在 1440×900 与 1100×800 下实机截屏看图核验，确认无穿帮、无溢出、无暗字低对比度后再合入 `main`。
