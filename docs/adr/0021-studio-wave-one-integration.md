# ADR-0021：阶段 2 第一波——三树汇流裁定与预览链路

- 状态：已接受
- 日期：2026-10-18
- 决策者：站长（用户）、主会话

## 1. 背景

阶段 2 第一波（`docs/dev/studio-wave-plan.md`）按「一个脚手架提交 + 三棵并行工作树」执行：A 树补全 `@psb/ui-kit`，B 树落 `apps/studio` 的本机服务，C 树落界面壳。三棵树各自完工并提交，主会话按 A → B → C 顺序 `--no-ff` 汇流，再补预览链路（Vite 反代、`/api/state` 列表、SSE 鉴权形态、预览 iframe 同源）。

汇流与 Wave 1b 发现若干需要留档的边界：Studio 第一次引入 React/浏览器侧依赖、界面需要作品与页面列表、预览 iframe 要同源访问 `/api/preview`、以及三份手记暴露的待拍板项。本 ADR 把这一波的取舍钉住，避免后面每棵树各自发挥。

## 2. 决定

### D-101 允许 `apps/studio` 依赖四个内核包（裸包名）

Studio 服务层要在进程内复用 `@psb/project-io`、`@psb/checks`、`@psb/skill-cli`、`@psb/core-schema`。`apps/studio/package.json` 按 `workspace:*` 声明，导入一律裸包名（D-049 不变），开发期由 `@psb/source` 条件解析（D-060）。`packages/*` 仍不得 import `apps/*`，`dependency-cruiser` 的 F1–F9 不放宽；studio 不 import `@psb/site-runtime`。

### D-102 `/api/state` 增加 `works` / `pages` 只读摘要列表

界面需要渲染作品网格与页面列表，而第一波没有列表路由。决定在既有 `/api/state` 的载荷里补两个**只读投影**：

- `works?: [{ id, kind, title, badge }]`，`badge` 恒为 `'idle'`（检查状态不落服务端，见 D-103 之外的取舍）；
- `pages?: [{ id, kind, title, inNavigation }]`。

不新增路由、不缓存、不写盘：与 §3 的「state 每次重新读盘、一个字节都不写」一致。**不**把模块、素材、合集塞进 state——它们各自有 `/api/content/:kind`。

### D-103 dev 反代归 Vite，`/api` 同源；界面令牌来自 sessionStorage

预览 iframe 必须同源才能 `src="/api/preview/..."` 并带上 `x-psb-token` 头（CSP 与 Origin 校验都不接受跨端口）。决定：

- `apps/studio/vite.config.mjs` 在 dev 下读项目根的 `.studio/session.json`（`PSB_STUDIO_PROJECT` 或 `process.cwd()` 定位），把 `/api` 代理到 `http://127.0.0.1:<port>`，并**替请求补 `x-psb-token`**（浏览器里的 EventSource/fetch 都不带自定义头的能力之外，代理是唯一不把令牌写进 URL 的做法）；
- 界面从 `sessionStorage['psb.studio.token']` 读令牌（宿主注入），不把令牌渲染进 DOM；
- `/api/health` 的载荷**不回传** token。

### D-104 SSE 用 `x-psb-token` 头，不改查询参数

B 树手记的待拍板项「SSE 令牌放查询参数还是头」定为**头**：客户端用 `fetch` 读流（`ReadableStream`）而不是 `EventSource`，因此可以带自定义头；代价是失去 `EventSource` 的自动重连，界面自己按 1s 退避重连。令牌不进 URL，就不进访问日志与截图。

### D-105 ConfirmDialog 开态 SSR 为空是 Base UI 的既定行为

A 树报告：`@base-ui/react` 的 `Dialog.Popup` 强制 Portal，`renderToStaticMarkup` 会丢弃 Portal 内容，所以开态静态渲染得到空串。决定**不**在阶段 2 为它加 `ssr` 兼容层（会偏离 Base UI 行为，且需要测试专用分支）；真实 DOM 与键盘交互交给 e2e（S4 的验收项），单测只覆盖关闭态与签名。

### D-106 DiagnosisList 的跳转回退 `evidencePath ?? targetLabel`

A 树的 `DiagnosisList` 把点击回调交给消费方，`evidencePath` 可能为空。C 树用 `evidencePath ?? targetLabel` 作为跳转键，界面层做映射；不改 `packages.md` §5.11 的公开签名。

### D-107 ui-kit 的 SSR 测试助手不进包导出

A 树加了 `packages/ui-kit/src/test-ssr.ts`（把组件渲染成字符串的测试工具）。它只被单测引用，**不**进 `package.json` 的 `exports`；公开面仍是 `packages.md` §5.11 的 15 个组件与 `toStudioCssTokens`。

### D-108 项目目录新增 `.studio/`，`init` 的 `.gitignore` 增加一行

Studio 会话把端口与一次性令牌写在 `<项目根>/.studio/session.json`。这是运行态，必须：

- `docs/specs/project-layout.md` §2 的目录树与归属表补 `.studio/`（不进 Git、由 Studio 服务写）；
- `packages/skill-cli/src/commands/init.ts` 的 `GITIGNORE_TEXT` 补 `.studio/`，让新建项目默认忽略它。

### D-109 `revision` 只在服务内存里单调，不落盘

保存冲突检测用的 `revision` 是**本次服务进程内**的写入计数：只用来回答「你保存之后有没有别人又写过」。重启服务即归零，不写 `.studio/`、不进项目文件——它是运行态，不是版本（与 M07-R02 一致）。

### D-110 构建进度第一波只发三帧

`/api/build` 的 SSE 第一波只发 `queued` / `precheck` / `write` 三种状态，不接 `compose` 的逐语言钩子：进度条只需要「在动」，逐语言进度会逼 `compose` 为界面开回调口子，等 S4 做真进度时再说。

### D-111 启动入口是 `pnpm studio`，服务端用 Vite 的 SSR 加载器跑源码

服务入口分两段：`apps/studio/src/server/main.ts`（`startStudio`）+ `apps/studio/scripts/serve.mjs`，根脚本 `studio` 转发到包脚本 `serve`。为什么不用 `node --experimental-strip-types`：源码内部的相对导入写的是 `.js` 说明符（NodeNext 的要求），类型剥离不会把它重写成 `.ts`；用 Vite 的 SSR 加载器既复用 `@psb/source` 条件（D-060），又不需要 `tsx` / `ts-node` 或给服务端加构建步骤。代价是启动多一个 Vite 实例（关闭后不占端口与文件锁）。

参数与端口：`--project <dir>`（缺省 `PSB_STUDIO_PROJECT`，再缺省当前目录）、`--port <n>`（缺省由内核选空闲端口）；界面另起 `pnpm --filter @psb/studio dev`（`4317`，反代到服务端口）。

S4 实测（`tests/fixtures/typical` 的临时副本，端口 `4319`）：`POST /api/open` → `POST /api/build` → `GET /api/preview/zh-CN/` 返回 `<title>首页</title>` 的 HTML；`GET /api/state` 带 `works` 5 条、`pages` 4 条；`/api/health` 与 `/api/state` 无令牌均 `401`。

### D-112 预览 e2e 冒烟排到 Wave 2 之前，先定启动编排

S4 已用上面的实测验证预览链路，但 Playwright 用例要同时拉起「Studio 服务 + Vite dev」两个进程、把一次性令牌注入 `sessionStorage`、并准备一份临时项目副本；这套编排没定之前写出来的用例会很脆。决定：e2e 第一条用例作为 Wave 2 的**共享前置**（与路由表、`AppShell`、i18n 文案表同批由主会话串行做），不在 S4 硬塞；`pnpm test:e2e` 目前仍是 0 用例（`--pass-with-no-tests`）。代价：`ConfirmDialog` 开态与键盘交互继续只有单测覆盖，直到 e2e 落地。

## 3. 影响

- `docs/specs/project-layout.md`（`.studio/`）、`docs/architecture/packages.md` §5.11 无需改（D-107 只作用于实现内部）。
- `apps/studio/package.json` 新增四个 `workspace:*` 依赖；`pnpm-lock.yaml` 随之更新。
- `apps/studio/vite.config.mjs` 从「只有构建配置」变成「dev 反代 + 构建配置」。
- 三份手记的待拍板项：A 的 ConfirmDialog 与测试助手、B 的 `.studio/` 与 revision、C 的 SSE/dev 反代/token 注入，全部在本 ADR 收口；剩余（明细路由、逐语言进度）留给 S4。
- 验证：`pnpm check` 与 `pnpm docs:check` 全绿；`tests/unit/studio` 的 70 条用例覆盖反代配置形态、state 列表与既有契约。
