---
title: 阶段 2 第一波：Studio 壳、预览与 ui-kit 的并行方案
summary: 第一波切成「ui-kit 外观层 / Studio 本地服务 / Studio 界面壳」三棵树并行，外加一个必须先落地的共享脚手架提交与一个汇流后的预览串行片；给出写范围、依赖、合并顺序、门禁与不可并行的理由
status: living
updated: 2026-10-19
sources:
  - AGENTS.md
  - docs/ROADMAP.md
  - docs/ARCHITECTURE.md
  - docs/architecture/packages.md
  - docs/dev/toolchain.md
  - docs/dev/testing.md
  - docs/dev/parallel-worktrees.md
---

# 阶段 2 第一波：Studio 壳、预览与 ui-kit

第一波的目标是一条**能看见的垂直切片**：打开 `typical` 项目 → 工作台外壳与导航 → 真站预览（iframe 指向本机服务）→ 改一个字段保存 → 预览刷新且检查结论更新。素材导入队列、Git 时间线、发布面板、模板切换都排在后面。

## 1. 为什么先有「共享脚手架」这一个提交

三棵树都要碰 `apps/studio`：`package.json`、`vite.config.ts`、`tsconfig.json`、`index.html`、根 `pnpm-lock.yaml`。这些文件**没法按目录拆开**，谁先改谁赢、后改的人合并必冲突。所以主会话先落一个不含业务的提交：

- `apps/studio/package.json`：`react@19.3.1` / `react-dom@19.3.1` / `vite@8.3.4` / `@vitejs/plugin-react@6.1.2` / `@psb/ui-kit`，脚本 `dev`（vite）与 `build`（vite build）。
- `apps/studio/{index.html,tsconfig.json,vite.config.ts,src/main.tsx,src/ui/README.md,src/server/README.md}`：只放入口与两个空目录的占位说明。
- `packages/ui-kit/package.json`：`react` + `@base-ui/react@1.9.0` 的 peer/dev 依赖与 `@psb/ui-tokens` 依赖；`tsconfig.json` 加 DOM lib。
- 路由表：`docs/architecture/studio-http.md`（新文件）——本机服务的路径、方法、载荷、错误码、SSE 事件形状；依据 `ARCHITECTURE.md` §11.1/§11.2 的三条安全约定展开，不新增业务规则。

**依赖口径**：`toolchain.md` §4.2 白名单里已有 `react` / `react-dom` / `vite` / `@vitejs/plugin-react` / `@base-ui/react` / `@tanstack/react-table` / `@tanstack/react-virtual` / `react-hook-form`，直接加不需 ADR；`clsx` 与 `pragmatic-drag-and-drop` **不在白名单**，第一波不用（类名拼接手写，拖拽排序留到素材/排序轮再开 ADR）。`@testing-library/react` 也不在白名单，组件单测统一用 `react-dom/server` 的 `renderToStaticMarkup` 断言 HTML，不引新依赖。

## 2. 三棵树并行（Wave 1a）

| 树 | 目录（建议） | 写范围 | 依赖 | 验收 |
| --- | --- | --- | --- | --- |
| **A `ui-kit`** | `E:\project\code\Photography\studio-ui-kit-A`，分支 `feat/a-ui-kit` | `packages/ui-kit/src/**`、`tests/unit/ui-kit/**`；不改 `package.json`（脚手架已加） | 只依赖 `ui-tokens`；`packages.md` §5.11 的公开面已冻结 | `renderToStaticMarkup` 覆盖 `AppShell` / `SplitPane` / `Toolbar` / `StatusBadge` / `DiagnosisList` / `PreviewFrame` / `DeviceFrame` / `EmptyState` / `ReadOnlyBanner` / `ThemeProvider`；令牌只经 `var(--…)`，不写字面色值 |
| **B `studio-server`** | `...\studio-server-B`，分支 `feat/b-studio-server` | `apps/studio/src/server/**`、`tests/unit/studio/server/**` | 内核（`project-io` / `checks` / `skill-cli` 的进程内函数）+ 路由表；**不实现业务规则** | 起服务→带 token 访问→无 token 403→外部 Origin 403；`GET /api/project` 回 `typical` 的实体摘要；`POST /api/check` 回诊断；SSE 进度事件形状对表 |
| **C `studio-shell`** | `...\studio-shell-C`，分支 `feat/c-studio-shell` | `apps/studio/src/ui/**` | A 的公开面（按 `packages.md` §5.11 的类型写，不等实现）+ 路由表；数据用 B 的契约做假实现 | `main.tsx` 挂载、路由（项目/作品/页面/设置/预览）、AppShell 三栏、诊断列表、预览 iframe 占位；`vite build` 通过；e2e 冒烟留给 S4 |

**为什么能并行**：三个写范围目录不相交；A 与 C 之间的接口是**已冻结的公开面**（`packages.md` §5.11），C 可以先按类型写、用假数据跑；C 与 B 之间的接口是路由表，C 用同形状的 mock。唯一共享的 `package.json` / lockfile 已由脚手架提交钉住。

## 3. 汇流后串行的一小片（Wave 1b）

三棵树合入后，主会话（或第四棵树 `studio-preview-D`）做**预览链路**，因为它是唯一横跨 B 与 C 的部分：

1. `POST /api/build` → 调 `skill-cli` 的进程内构建，产物写 `dist/.preview/`（`build-output.md` §6）。
2. 服务把 `.preview/` 挂成 `/preview/:locale/*` 静态路由，界面 `PreviewFrame` 的 `src` 指向它。
3. 构建完成后 SSE 推一条 `preview.ready`，iframe 换 `?v=<buildId>` 刷新。
4. Playwright 第一条 Studio e2e：打开 → 等 `preview.ready` → iframe 内 `document.title` 等于项目名 → 改标题保存 → iframe 标题变。

## 4. 合并顺序与冲突纪律

- 顺序：**A → B → C → Wave 1b**。C 依赖 A 的公开面（合并后才有实现），B 与 C 互不依赖，谁先合都行；树内不要改 `docs/**`（除自己的手记），文档同步归主会话。
- 每棵树开工前 `pnpm install`，收工前必须 `pnpm check` 全绿，并把「卡在哪（文件:行）/ 试过什么 / 需要谁拍板 / 建议方案」写进 `docs/records/2026-10-18-<字母>-工作树手记.md`（`AGENTS.md` §8）。
- 汇流时逐树 `pnpm check` + `docs:check`，冲突解法一律「两边都要」，冲突文件重跑门禁。

## 5. 后续波次（Wave 2+）能不能继续多树

**能，但切法要换**：第一波按「层」切（外观层 / 服务层 / 界面壳），Wave 2 起都在 `apps/studio/src/ui/features/**` 下铺功能，若还按层切就会同时改同一个目录。建议：

- Wave 2 按 **feature 目录**切：`features/import/**`（素材导入队列 + 补 B-01/B-02 的 media 接线）、`features/work-editor/**`、`features/timeline/**`（Git 时间线）、`features/publish/**`（发布面板与 `.preview` 对比）。
- 每棵树只写自己的 feature 目录与对应的 `tests/unit/studio/**`；共享的路由表、AppShell、i18n 文案表归主会话串行改。
- 同一时刻最多 2 棵树 + 主会话改共享面：本产品的瓶颈在汇流与契约同步，不在写代码的并行度（Round 16 六棵树时汇流花掉的时间已经证明过一次）。

## 6. 门禁与提交切片

| 步 | 命令 | 判据 |
| --- | --- | --- |
| 前置提交 | `pnpm check` + `pnpm docs:check` | 脚手架不改任何业务代码，门禁全绿 |
| 树 A/B/C | `pnpm check` | 新增单测通过；`deps:check` 0 违规（`apps/studio` 不许 import `site-runtime`，F2） |
| 汇流 | `pnpm check` + `docs:check` + `pnpm test:e2e` | e2e 第一条 Studio 冒烟通过（S4 之后） |
| 性能 | `pnpm perf:measure` | 构建 typical 的内存峰值仍 ≤1GB（B-03 现 137.3MB，有充足余量） |

提交切片：前置 1 个；每棵树 3–6 个（骨架 → 组件/路由 → 测试 → 手记）；Wave 1b 1–2 个；汇流后主会话补 1 个 Round 24 文档提交。

## 7. 风险

- **`@base-ui/react` 1.x**（3 次 breaking）只许在 `ui-kit` 内出现，业务与 `apps/*` 直接 import 由 `deps:check` 拦。
- **Vite 8 + React 19 首次接入**：`apps/studio` 需要 DOM lib 与 `jsx: react-jsx`；`packages/*` 仍禁 React（`site-runtime` 例外），脚手架提交里把 tsconfig 拆清楚。
- **预览同源与 token**：iframe 走同源路径，token 放 query 会进日志，按 `ARCHITECTURE.md` §11.2 用一次性 token + `Origin` 校验，预览路由只读。
- **组件单测无 testing-library**：断言 HTML 字符串会漏交互细节，交互靠 S4 的 e2e 补，不另引库。

## 8. Wave 2 执行方案（2026-10-18 定，S4 之后）

第一波与 S4 已收口（`ADR-0021` D-101～D-112）。Wave 2 按 §5 的 feature 切法只开 **2 棵树**，共享面由主会话在汇流时改。

**前置契约（已落 `studio-http.md` §3）**：`POST /api/import/scan`、`POST /api/import/apply`、`GET /api/content/work/:id` 三条新路由；`POST /api/save` 的 `work` 补丁允许 `body` 键写正文。

| 树 | 目录 / 分支 | 写范围 | 验收 |
| --- | --- | --- | --- |
| **A `import`** | `E:\project\code\Photography\studio-w2-import-A`，`feat/w2-a-import` | 新增 `apps/studio/src/server/import.ts`、`apps/studio/src/ui/features/import/**`、`tests/unit/studio/server/import.test.ts`、`tests/unit/studio/ui/import-page.test.tsx`；`apps/studio/package.json` 加 `@psb/media`；共享面只做最小增量（`routes.ts` 一条 `case`、`data/client.ts` 两个方法、`router.ts` + `StudioApp.tsx` 一个路由、`messages.ts` 一段文案） | 扫描真实目录列出候选（sha256/尺寸/重复标记）→ apply 复制到 `assets/originals/<sha256>.<ext>`、追加 `content/assets.json`、`createWorks` 时建单图作品；带 `.lock`；`typical` 夹具上端到端跑通；新增单测 ≥15；`pnpm check` 绿 |
| **B `work-editor`** | `E:\project\code\Photography\studio-w2-editor-B`，`feat/w2-b-work-editor` | 新增 `apps/studio/src/server/content.ts`、`apps/studio/src/ui/features/work-editor/**`、`tests/unit/studio/server/content.test.ts`、`tests/unit/studio/ui/work-editor-page.test.tsx`；共享面最小增量（`routes.ts` 一条 `case`、`state.ts` 的 work 补丁支持 `body`、`client.ts` 两个方法、`router.ts` + `StudioApp.tsx` 一个带 id 的详情路由、`messages.ts` 一段文案、`WorksPage` 行内一个链接） | 从作品列表点进编辑 → 读 `content/works/<id>.md` 的 frontmatter + 正文 → 改标题/正文保存（走 `.lock`）→ 保存后 revision 递增；文件不存在给 `precondition`；新增单测 ≥15；`pnpm check` 绿 |

**合并顺序与规则**：A 先合（`--no-ff`），B 树在 A 合入后 `git merge main` 再收工；两棵树都改到的共享文件（`routes.ts` / `client.ts` / `router.ts` / `StudioApp.tsx` / `messages.ts`）冲突按「两边都要」解，合完由主会话跑 `pnpm check` 与 `docs:check`。两棵树都不改 `docs/**`（除自己的手记 `docs/records/2026-10-18-w2-<A|B>-工作树手记.md`）、不 merge、不 push。

**e2e（D-112）不塞进两棵树**：由主会话在 A/B 合完后单独做一片（Playwright `webServer` 两进程 + 令牌注入 + `representative` 项目副本），先落「打开 → 作品列表可见 → 预览 iframe 有 HTML」一条冒烟。

## 9. Wave 4：素材与组照 / 合集与页面（2026-10-19 定）

Wave 3 的六片已汇入 `main`（Round 26：89 文件 975 通过 + 1 跳过，e2e 1 passed）。下一波仍按 §5 按 feature 切 **2 棵树**，共享契约先落 `studio-http.md` §3：

- 新增 `GET /api/content/asset/:id`（含 `usage` 反查）、`POST /api/content/work`（建单图/组照）、`POST /api/content/work/:id/delete`、`GET /api/content/page/:id`、`POST /api/content/collection`、`POST /api/content/collection/:id/delete`；`/api/state` 增 `assets` 与 `collections` 只读投影。
- 树 A `features/library`（`feat/w4-a-library`）：素材库页、照片详情与使用位置、单图身份建/撤、组照建/成员/封面/移出/解散。
- 树 B `features/collections`（`feat/w4-b-collections`）：合集树建/改名/换父/删（有子合集先拦）、从合集取作品、页面编辑（标题/简介/导航/撤下）。
- 合并顺序 A → B，共享面（`routes.ts` / `client.ts` / `router.ts` / `StudioApp.tsx` / `messages.ts`）冲突按「两边都要」解；两棵树都不改 `packages/**`、不改冻结契约、不 merge。
- **不在本波**：发布面板与 `dist` 产物视图、页面模块编排（`Page.modules[]`）、模板换版、e2e 扩到 10 条、`perf` 的 B-01/B-02 复测——统一排 Wave 5。
- 任务书全文（含每棵树的读序、写范围、验收与提交切片）：[`wave4-prompts.md`](wave4-prompts.md)。
