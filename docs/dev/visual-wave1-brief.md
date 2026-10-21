# Wave 1 任务书：B1 Studio 视觉还原

> 阶段 2 之后的视觉收口，单工作树。基线：本文件所在提交（`main`，Round 45 之后）。执行者只改工作树，不 push、不 merge、不碰冻结契约；产品口径以 [`visual-restoration-plan.md`](visual-restoration-plan.md) 为准。

## 1. 起点与目标

### 1.1 现状

Studio 的八条业务路由已经能用，但界面仍是「毛坯壳」：侧栏 240px 平铺金色链接、无品牌 / 分组 / 图标 / 选中态；主区无最大宽度；诊断常驻右栏；页面里散着 325 处内联 `style=`；素材缩略图、图片台、灯箱、三栏搭建器与发布步骤都没有。视觉基准是原型 v06（`E:\project\code\lnsylight-planning\prototypes\photography-site-builder`），方向已拍板为**方案 A：黑金**；浅色主题、方案 B 与模板市场都不在 B1。

### 1.2 主会话已落地的两个前置（不要重做）

Round 45（`ADR-0047` / D-186，`main` 提交 `3e0fe7b`）已经完成：

- **P1 视觉回归规则**：`docs/dev/testing.md` 的 TS-Q03、§2 原则 4 与新增 §4.7 已修订；`pnpm test:visual`、`playwright.visual.config.ts`、`tests/visual/**`、`.github/workflows/ci.yml` 的 `visual` job **尚未创建**，归本任务 S0。
- **P2 只读取图通道**：`docs/architecture/studio-http.md` §3 / §5 已冻结两条路由；`apps/studio/src/server/media.ts`、`routes.ts` 接线、`http.ts` 二进制响应、`apps/studio/src/ui/data/client.ts` 的 `assetImage` / `importThumb`、`mock.ts` 占位实现、`apps/studio/src/ui/data/images.ts`（object URL 缓存 / 引用计数 / 失败不缓存）与端点测试
  `tests/unit/studio/server/media.test.ts`（15 条）、界面缓存测试 `tests/unit/studio/ui/images.test.ts`（9 条）都已落地并通过 `pnpm check`。

**执行者不要改 `media.ts` 的路由语义、`images.ts` 的缓存契约、`studio-http.md` 或 `ADR-0047`。** 若发现真实缺陷：先补一条失败测试，做最小修复，并在 S 片提交说明与最终报告里写「发现位置、根因、修复、测试」。若需要新增契约字段，停下写手记，交主会话开 ADR。

### 1.3 本片目标

把工作台按 v06 黑金重做，并用固定视口基线把「看起来对」变成可重复的红绿灯：

- 主题与骨架分离：工作台角色变量进 `packages/ui-kit/src/workbench-theme.css`，页面不写死色值；`@psb/ui-tokens` 公开站层一字不改。
- 壳层：192px 吸顶侧栏、品牌、三组导航、金色选中态、底部「检查 · N」、320px 诊断抽屉（推挤 / 覆盖）、内部滚动。
- 13 个新增组件与 10 项改造（§4.2 / §4.3），P0 随 S1、P1 随页面落。
- 八条路由全部换成页面身份布局（驾驶舱 / 队列 / 资产库 / 表格 / 媒体编辑器 / 成员编排 / 三栏搭建器 / 发布），交互按 §5 的四条原则与主链路落地。
- `pnpm test:visual` 在 Windows 上可重复跑；基线覆盖 §7.2 矩阵；CI 的 `windows-latest` job 先非阻塞。

### 1.4 明确不做

自动保存、拖拽排序、实时预览联动、发布中取消、批量删除 / 批量移动、灯箱缩放 / 下载 / 幻灯片、全局命令面板、模板市场 / 真实试装、浅色主题开关、公开站模板改版（B2）、About / SEO 新模块、桌面壳与 skill-cli 改动。产品决策没有剩余待拍板项；不要把「看起来像新功能」的改动夹带进切片。

## 2. 工作树

- 路径：`E:\project\code\Photography\studio-visual-A`
- 分支：`feat/b1-visual`
- 基线：本文件所在 `main` 提交；开工前 `git status` 必须干净，工作树里 `pnpm install` 后再跑门禁。
- 工作树只提交本分支；`main` 保持只读。S0～S6 每片独立提交（至少 7 笔），提交信息英文关键字 + 中文摘要，正文写验证与风险。

## 3. 切片

> 顺序即依赖顺序。每片结束：`pnpm check` 全绿；S2 起加跑 `pnpm test:e2e`；该片基线按 §7.2 跑。基线只在 Windows 生成；`--update-snapshots` 只在确认是预期变化时使用，并在提交说明写「哪一处视觉变了、为什么」。

### S0 视觉验收工具链 + 主题层 + 壳层 + 抽屉

**口径**

- 新增 `playwright.visual.config.ts`：`testDir: './tests/visual'`、`snapshotPathTemplate` 指向 `tests/visual/baselines/<route>-<width>x<height>-<state>.png`、`workers: 1`、`fullyParallel: false`、API / UI 端口 **4321 / 4322**、`reuseExistingServer: false`；两个 `webServer` 与 `playwright.config.ts` 同构：先 `node tests/visual/prepare-project.mjs` 再 `node apps/studio/scripts/serve.mjs --project tests/.tmp/visual-studio --port 4321`，界面用 `pnpm --filter @psb/studio dev --port 4322` 并注入 `PSB_STUDIO_PROJECT` / `PSB_STUDIO_PORT`。
- `tests/visual/prepare-project.mjs`：复制 `tests/fixtures/typical` → `tests/.tmp/visual-studio`，`git init` + 一次固定身份提交；不动夹具原文；`.tmp` 已被 gitignore。
- 根 `package.json` 新增 `test:visual: playwright test -c playwright.visual.config.ts`（**不进** `pnpm check`）。
- 截图公共工具（如 `tests/visual/helpers.ts`）：从 `.studio/session.json` 读 token 并 `addInitScript` 注入；等待 `document.fonts.ready` 与所有 `<img>` 的 `decode()`；截图参数 `deviceScaleFactor: 1`、`locale: 'zh-CN'`、`timezoneId: 'Asia/Shanghai'`、`reducedMotion: 'reduce'`；`animations: 'disabled'`、`caret: 'hide'`；预览 iframe 用 `mask` 遮住内容。
- 主题层：`packages/ui-kit/src/workbench-theme.css` 新增 §4.5 的 `--psb-*` 角色、字体 / 布局 / 动效 / 层级 token；`packages/ui-kit/src/index.ts` 调整导入顺序 `tokens.css → workbench-theme.css → ui-kit.css`；`ui-kit.css` 现有色值改引 `--psb-*`，公开站样式不动。`ThemeProvider` 支持 `data-theme`，默认 `dark`，不交付浅色值与切换 UI。
- 壳层：`AppShell` 改为 192px 侧栏 + 品牌区 64px + 三组导航 + 底部状态条；主区 `.psb-page` 最大宽 1600、内边距 16/28/40、`container-type: inline-size`；≥900×600 时 `body` 不滚动，侧栏 / 主区 / 抽屉各自滚动。导航分组与 8 个入口见 §3.2；图标在 ui-kit 内写 16px 线性 SVG，不引图标库。
- 抽屉：新增 `drawer.tsx`（推挤 / 覆盖、Esc、焦点归还、`aria` 标题）；`DiagnosticsPanel` 变抽屉内容；`project` / `preview` 默认展开，其余收起；≥1366 推挤、<1366 覆盖；侧栏底部「检查 · N」触发，关闭后焦点回状态条。
- `apps/studio/src/ui/app/navigation.ts` 抽出三组八项；`StudioApp.tsx` 管抽屉状态与默认展开路由；`messages.ts` 补分组名、抽屉标题、状态条文案（中英双份）。
- CI：`.github/workflows/ci.yml` 新增 `visual` job（`needs: scope`、`if: needs.scope.outputs.code == 'true'`、`runs-on: windows-latest`、`continue-on-error: true`）；步骤与 `check` 一样安装依赖，再 `pnpm exec playwright install chromium`、`pnpm test:visual`；失败时上传 `test-results/` 证据（可选）。注释写明「ADR-0047：连续三次 main 全绿后再议阻塞」。

**实现约束**

- 不改 `apps/desktop`、`packages/ui-tokens`、十条 e2e、`pnpm check` 组成；不新增依赖（Playwright 已锁）。
- 抽屉与壳层的宽度用 CSS 变量 / grid，不用内联 style；页头、卡片等页面组件留给 S1。
- 基线文件与测试资产提交进 Git；不提交 `tests/.tmp/**`。

**验收**

- 8 条路由仍可达；侧栏宽 192px、选中态金色 2px、底部「检查 · N」在场；`project` / `preview` 默认展开，其余收起；≥1366 推挤、<1366 覆盖。
- 1366×900 / 1120×900 / 900×600 下 `body` 不滚动，侧栏 / 主区 / 抽屉各自滚动；纯键盘可开合抽屉，Esc 后焦点回状态条。
- 主题角色覆写检查：临时改 `--psb-bg` / `--psb-text` / `--psb-accent` 三值，壳层与现有组件跟随变化，无写死色；验证后还原。
- 基线 4 张：`shell-1366x900-drawer-open.png`、`shell-1366x900-drawer-closed.png`、`shell-1120x900-drawer-closed.png`、`shell-900x600-drawer-closed.png`；`pnpm test:visual` 本机全绿。
- `pnpm check` + 既有 `shell.test.ts` + `studio-smoke.spec.ts` 通过；CI `visual` job 已提交（本地无法验证 GitHub runner，报告里如实写「未实跑 CI」）。

### S1 P0 基础组件

**口径**

- 新增 `packages/ui-kit/src/components/`：`page-header.tsx`、`surface-card.tsx`、`save-dock.tsx`、`badge.tsx`、`inline-alert.tsx`、`skeleton.tsx`，并从 `components/index.ts` 导出；签名、槽位与 `data-psb` 钩子按 §4.7。
- 改造：`workbench-table.tsx`（`ReactNode` 单元格、行操作、选择、空态，字符串单元格保持兼容）、`empty-state.tsx`（图标 / 紧凑 / 动作槽）、`field-group.tsx`（hint / required）、`confirm-dialog.tsx`（danger / pending / 自定义确认文案，行为仍归 Base UI）、`read-only-banner.tsx`（转 InlineAlert 变体，语义不变）、`status-badge.tsx`（复用 Badge 视觉）。
- `apps/studio/src/ui/app/styles.ts` 的 `inputStyle` / `buttonStyle` 逐步迁到类；`styles.ts` 保留到 S6 删除。
- 单测：每个新组件 SSR 渲染槽位、`data-psb`、ARIA；SaveDock 四态（未保存 / 保存中 / 已保存 / 失败）与 `Ctrl/Cmd+S`；ConfirmDialog 默认焦点在安全选项；Drawer 的 Esc / 焦点归还在 S0 已测，可补键盘回归。

**验收**

- 现有 11 个调用点不改也能编译；`pnpm check` 全绿。
- 表格能渲染缩略图、徽章、按钮组；空态有图标与主行动；保存条状态用 `role="status"`，不抢输入焦点。
- 本片不单独出基线；状态由 S2–S5 的页面基线覆盖。

### S2 图片通道消费 + 总览 / 导入 / 素材库

**口径**

- **服务端已在 `main` 落地，不要重写。** 界面侧统一用 `createImageStore`（`data/images.ts`）：在 Studio 壳层创建一份实例（或 context），页面按需 `acquireAsset(id, width)` / `acquireImportThumb(sha)`，卸载时 `release()`；同一键并发只请求一次，失败显示占位，不显示假图；视频只显示类型图标，不做首帧。
- 取图档位：网格与队列 480；作品图片台 960；灯箱 1440；不要每次请求 2160。
- 新增组件：`metric-card.tsx`、`steps.tsx`、`asset-card.tsx`、`lightbox.tsx`；改造 `import-queue-row.tsx` 并接线（65×65、状态、进度、失败原因）。
- 页面：
  - `ProjectOverviewPage.tsx`：页头 → 4 指标卡 → 1.45fr/1fr（52×40 最近作品 / 待办状态卡）→ 时间线；指标只用 `/api/state` 现有投影，不新增内核字段。
  - `ImportPage.tsx`：页头 → 3 步 → 1.8fr/1fr（队列 / 扫描结果）→ 吸底条；扫描后新图默认全选、重复默认不选、创建作品默认开；应用后留在摘要，不自动跳页，「去预览」为次按钮；浏览器开发态保留目录输入，Electron 壳内显示 Dropzone（`dropzone.tsx`）。
  - `LibraryPage.tsx`：页头 → 一行工具栏（搜索 / 类型 / 计数 / 视图）→ 网格 + 320px 吸顶详情；卡片 4:3、选中金框 + 角标；<820 详情落到网格下方；多选条（新建组照 / 清除 / 全选当前筛选），不做批量删除。
- 交互：灯箱 `←` / `→` / `Esc`、计数、关闭后焦点回缩略图；网格加载失败显示文件名占位；筛选变化保留已选并提示「已选 N 张，其中 M 张不在当前筛选」。

**验收**

- 夹具 11 份素材在总览 / 导入队列 / 素材库可见（夹具图是 8×8 占位图，只验布局与可见性，不评价照片质量）；取图失败显示占位；视频显示图标。
- 导入：扫描 → 应用 → 摘要（总数 / 新增 / 跳过 / 异常）→「去预览」；重复项默认不选；创建作品默认开；不自动跳页。
- 素材库：选中态、详情吸顶、多选建组照、全选 / 清空、无批量删除。
- 基线 8 张：`project-1366x900.png`、`project-1366x900-empty.png`、`import-1366x900-scanned.png`、`import-1366x900-summary.png`、`library-1366x900.png`、`library-1366x900-selected.png`、`library-1120x900.png`、`library-900x600.png`。
- e2e 2 条：导入扫描 → 应用 → 摘要；素材库选择 / 灯箱键盘。
- `pnpm check`、`pnpm test:e2e`、`pnpm test:visual` 全绿。

### S3 作品列表 / 媒体编辑器 / 组照 / 合集

**口径**

- 页面：`WorksPage.tsx`、`WorkEditorView.tsx`、`WorkEditorPage.tsx`、`SeriesEditorView.tsx`、`SeriesEditorPage.tsx`、`CollectionsView.tsx`、`CollectionsPage.tsx`、`collections-model.ts`、`series-editor-model.ts`。
- 统一编辑骨架：`PageHeader` + 左内容 / 右表单 + `SaveDock`；媒体编辑器左侧 380px 图片台 + 6 列缩略图条（480 档），图片台 960 档，EXIF 只读（有则显示，不新增字段）；组照 / 合集 1.5fr/1fr、94×115 成员图、上移下移 +「3 / 8」位置提示。
- 交互：未保存离开三选一（保存并离开 / 留在本页 / 放弃）；`Ctrl/Cmd+S`；标题实时字素计数 `n/20`；保存失败保留草稿与错误摘要；删除后焦点按下一条 → 上一条 → 空态主按钮；返回列表恢复筛选 / 选中 / 滚动。删除素材被引用时列出全部引用并阻止（I-04）；多组照只提示（I-05）；单张组照提示后果（I-08）。
- 服务端跨条目约束缺口（组照 / 合集事务）不在本片修；界面按现有 API 行为展示，不假装解决。

**验收**

- 作品表格列：缩略图 + 标题、类型、所属组照、状态、更新时间、行操作；空态「导入照片」。
- 编辑器：图片台 / 缩略图条 / EXIF / 吸底保存；<820 上下堆叠且保存条仍吸底；保存中禁用、成功留状态、失败展开摘要。
- 组照 / 合集：树选中金边、成员排序、删除二次确认、引用阻止与提示齐全。
- 基线 7 张：`works-1366x900.png`、`works-1366x900-empty.png`、`work-editor-1366x900.png`、`work-editor-1366x900-drawer-open.png`、`work-editor-900x600.png`、`collections-1366x900.png`、`series-editor-1366x900.png`。
- e2e 3 条：改标题 → 保存 → 刷新仍在；未保存离开三选一；删除被引用素材被阻止。

### S4 页面列表 / 三栏搭建器 / 设置模板

**口径**

- 页面：`PagesPage.tsx`、`PageEditorView.tsx`（拆 `ModuleList` / `PreviewPane` / `SettingsPane` 三个子组件，业务判断留在 `page-editor-model.ts`）、`PageEditorPage.tsx`、`SettingsPage.tsx`、`TemplateSwapCard.tsx`。
- 组件：`segmented-control.tsx`、`device-frame.tsx`（`DeviceKind` 增 `mobile`）、`preview-frame.tsx`（设备切换）；复用 InlineAlert / ConfirmDialog。
- 三栏断点：≥1080 为 168px / minmax(0,1fr) / 286px；820–1079 两栏（设置落预览下方）；<820 单列（模块列表横向滚动）。1366 该路由抽屉默认关；手动展开后容器查询自动降两栏，不硬撑。
- 预览：现有构建产物 + 顶部工具条（桌面 / 移动、刷新、上次构建时间）；内容保存后或换模板后标「预览可能过期」，不做实时联动；视觉基线用 mask 遮 iframe。
- 设置：左站点信息 / 右 2×2 模板卡（静态版式示意、名称、版本、来源、当前徽章，明确标「示意」）；换模板必须先给四块变更预览（兼容性、内容保留清单、换前 / 换后示意、影响面），不兼容不允许确认；复制模板校验 id（小写 / 连字符 / 不重复）。
- 页面列表：页头「新建页面」、表格列（标题 / 类型 / 顺序 / 导航显示 / 状态 / 简介 / 行操作）、空态与作品列表同构。

**验收**

- 三断点布局与抽屉联动符合上述口径；模块列表序号 / 类型 / 标题 / 上移下移删除、选中金边。
- 换模板：不兼容拒绝并列出受影响页面 / 模块；兼容时四块预览齐全、确认后预览标过期；复制 id 冲突提示。
- 基线 7 张：`pages-1366x900.png`、`pages-1366x900-empty.png`、`builder-1366x900.png`、`builder-1600x900-drawer-open.png`、`builder-1120x900.png`、`settings-1366x900.png`、`settings-swap-preview-1366x900.png`。
- e2e 3 条：改模块顺序 → 保存 → 刷新仍在；换模板不兼容被拒；复制模板 id 冲突提示。

### S5 预览 / 发布

**口径**

- 页面：`PreviewPage.tsx` 改为 1.6fr / minmax(320px,1fr)（工具条 + 设备切换 + `PreviewFrame` + 发布面板），`PublishPanel.tsx`、`publish-state.ts` 落实「自检 → 确认 → 进行中 → 成功 / 失败」状态机。
- 交互：进入先自检，错误阻断 / 警告不阻断；阻断项可点，纯文件级诊断给「复制路径 / 在文件夹中显示」；发布确认框写站点名、输出目录、覆盖哪次发布、不可撤回；进行中禁重复点击、不提供取消；成功就地显示发布号 / 时间 / 上次发布号 /「在文件夹中显示」，不跳页；失败保留上次成功记录；加「下一步上线」三行说明卡（托管 / 域名与证书 / 国内备案）。
- 1366×900 抽屉展开主区 854 时发布面板 ≥320、预览 ≥480；不足时发布面板降下方单列，不压预览。
- 只完成构建不算发布成功；不实现自动上传、远程删除、打开已发布站点；无壳桥接时隐藏「在文件夹中显示」。

**验收**

- 状态机与阻断项映射单测；确认框文案；成功 / 失败分支；无桥接降级。
- 基线 5 张：`preview-1366x900-blocked.png`、`preview-1366x900-success.png`、`preview-1120x900.png`、`preview-900x600.png`、`preview-1366x900-drawer-closed.png`。
- e2e 1 条：预检阻断 → 点阻断项 → 修复 → 重检 → 发布确认 → 进度 → 成功卡；失败分支保留上次记录（可用既有夹具 / 桩，不碰真实项目）。

### S6 收口

**口径**

- 删除 `apps/studio/src/ui/app/styles.ts` 与全仓引用；清 `ui-kit.css` 被替换的旧类；静态内联清零，运行时值集中到容器 CSS 变量。
- 统计口径：`rg -o "style=" apps/studio/src/ui packages/ui-kit/src | wc -l` 从 325 降到 **≤64**；触及文件静态 `style={{` 为 0；主题层除外不得新增裸色值 / 裸字号 / 裸间距。
- 全量验收：`pnpm check`、`pnpm test:e2e`、`pnpm test:visual`、`pnpm fixtures:verify`、`pnpm docs:check`。
- 文档：`docs/dev/visual-restoration-plan.md` §9 追加切片记录；`docs/ROADMAP.md` §2 / §4 更新 B1 状态；`docs/ARCHITECTURE.md` §13 补本轮记录（不改冻结契约、不新增 D；若发现必须改契约，停下写手记）。
- 报告 `docs/records/2026-10-21-b1-visual-report.md`（日期以实际完成为准）：每片提交、门禁真实数字、基线清单、内联 style 前后计数、未验证项与待复核项。
- 交付说明：基线更新流程、已知例外（运行时 CSS 变量）、B1 不做项。

**验收**

- 8 条路由 × 1366×900 全绿；1600 / 1120 / 900×600 按 §7.2 矩阵全绿；抽屉开 / 关、空 / 错误 / 保存中 / 发布阻断 / 发布成功状态齐全。
- 键盘走查：Tab 顺序、首个停靠点「跳到主内容」、Esc、焦点归还、Toast 不抢焦点。
- 无新增依赖；`packages/*` 不 import `apps/*`；`ui-tokens` 未改；公开站不受影响。
- 基线评审：站长 / 设计评审看一次全量截图后才算 B1 视觉验收完成；报告不得在评审前写「产品口径完成」。

## 4. 硬规则

1. 只改工作树 `E:\project\code\Photography\studio-visual-A`（分支 `feat/b1-visual`）；不动 `main`、不 push、不 merge。
2. 冻结文件（`docs/specs/*` 的 `frozen`、`docs/dev/testing.md`、`docs/architecture/studio-http.md`、既有 ADR 结论段）不得就地改；P1/P2 已由 `ADR-0047` 授权落地，本任务只消费。要改契约 → 停下写手记，交主会话开 ADR。
3. 不引新依赖；不引通用组件库 / Tailwind / 图标库；`core-schema` 零运行时依赖；`packages/*` 不得 import `apps/*`；`ui-tokens` 公开层不改。
4. 每片 `pnpm check` 绿再提交；S2 起加 `pnpm test:e2e`；视觉基线按片跑。提交信息英文关键字 + 中文摘要，正文写验证、真实数字、风险。
5. 端口：4317 开发端口不碰；e2e 用 4319/4320；视觉用 4321/4322；`reuseExistingServer: false`。
6. 不新增诊断 code、不改发布 / 检查 / 构建内核语义；需要服务端新字段时停下讨论，不在 B1 夹带。
7. 真实数字只来自实跑；跑不出来写「未验证 + 原因」；人工项只能标「人工待办」，不能写成 PASS。视觉验收以截图为准，但不能替代语义断言（保存成功、发布记录、I-04 / I-05 / I-08 仍由单测 / e2e 证明）。
8. 不杀用户进程；不碰真实项目；所有测试 / 视觉 / e2e 只写 `tests/.tmp/**`，产物与基线之外不提交二进制。
9. 不夹带 1.4 的「明确不做」项；新想法写进报告「后续建议」，不在切片里实现。

## 5. 已知坑

- 新工作树没有 `node_modules`：先 `pnpm install`；首次视觉运行要 `pnpm exec playwright install chromium`。
- 视觉的夹具准备必须放在 `webServer` 命令链里，不能放 config 顶层：Playwright 求值配置会把正在运行的服务与 `.studio/session.json` 一起删掉（e2e 已踩过）。
- Vite 界面反代读 `<项目>/.studio/session.json` 补令牌，所以 `PSB_STUDIO_PROJECT` 必须指向同一份 `tests/.tmp/visual-studio`；截图前注入 token 只是覆盖浏览器直连 API 的路径。
- `pnpm --filter` 会换 cwd：相对路径用 `INIT_CWD` 或 `import.meta.url`。Windows 路径带空格时用 `spawn` 数组参数，不经 shell。
- 跨机器字体 / 滚动条漂移：CI runner 与开发机可能不同，`visual` job 先非阻塞；不要用提高阈值掩盖，先查字体栈与视口。
- 截图要等字体与图片 `decode()`；动画关闭、caret 隐藏、iframe mask。不要用 `waitForTimeout` 当同步原语。
- 夹具图片是 8×8 占位图，缩略图会放大发虚；这是夹具事实，不要为了好看改夹具，也不要评价照片质量。图片加载失败时显示文件名占位，不能显示假图。
- `AssetSummary` 没有缩略图地址，取图只认 id + width；导入缩略图只认本次扫描会话的 sha，重新扫描后旧 sha 立即失效。
- object URL 生命周期：组件卸载必须 `release()`；不要在图片仍在使用时提前 `clear()`；失败不缓存，重试会重新请求。
- `body` 不滚动后，`SaveDock` 的 sticky 要相对主区滚动容器，不是窗口；先做壳层滚动边界再上 sticky。
- 三栏用容器查询而不是纯视口查询；每个 grid 子项加 `min-width: 0`，否则 iframe / 长标题会把布局撑破。
- 修改壳层导航文案 / ARIA 会波及 `shell.test.ts`、`studio-smoke.spec.ts` 与 `mock-client.test.ts`；语义断言要保留，允许更新选择器，不允许删断言。
- Base UI 的行为基元（Dialog / Field / Menu）不要替换；ConfirmDialog 只改外观、按钮顺序与 pending，不改焦点管理。
- 现有页面测试大量按文本查询；改页头 / 按钮文案时同步 `messages.ts` 中英双份，再改测试，不写死中文到组件。
- 内联 style 统计命令会把运行时 `style={{ '--x': value }}` 一起算进去；S6 的「≤64」是全站计数口径，触及文件的静态样式必须为 0。
- 视觉基线文件是二进制，提交前确认 diff 里只有预期的 `.png`；不要提交 `test-results/`、`playwright-report/`。

## 6. 待主会话复核的点

- S0 的壳层 4 张基线、侧栏 / 抽屉宽度与断点是否符合 v06 观感；站长 / 设计评审看一次后再进入 S1。
- 视觉基线跨 Windows 版本漂移：CI `visual` job 首次运行结果；是否继续非阻塞，按 `ADR-0047` §4 留给下一轮决定。
- SaveDock 是否在所有编辑页替换原保存按钮、空态与错误态文案是否达产品口径。
- 模板卡的静态「版式示意」是否足以支撑换模板决策；真实试装仍不做。
- 每次新增 e2e 后的总时长是否仍在预算内（`testing.md` §10）；超预算先报告，不擅自删 e2e。
- 任何需要新服务端字段 / 新契约的点：本任务应停下写手记，由主会话开 ADR，不夹带实现。

## 7. 交付

- 分支 `feat/b1-visual`，至少 7 笔提交（S0～S6 各一，S0 可含工具链与壳层两笔）；每笔提交说明写验证命令与真实结果。
- 基线目录 `tests/visual/baselines/**`（按 §7.2 矩阵），以及 `playwright.visual.config.ts`、`tests/visual/prepare-project.mjs`、根 `test:visual` 脚本、CI `visual` job。
- 报告 `docs/records/2026-10-21-b1-visual-report.md` 与工作树手记（若有边界阻断 / 待拍板项，按 `AGENTS.md` §8 写 `docs/records/YYYY-MM-DD-<字母>-工作树手记.md`）。
- 汇总给主会话：提交列表、每片 `pnpm check` / `pnpm test:e2e` / `pnpm test:visual` 真实数字、基线数量与清单、内联 style 前后计数、未验证项、待复核项、建议的下一步（B2 / Wave 11）。
