# ADR-0028：阶段 3 起步——Electron 薄壳 v0 的判断记录

- 状态：已接受（D-144～D-152；壳 v0 的树内实现按 `docs/dev/wave6-brief.md` 执行，汇流时复核）
- 日期：2026-10-19
- 决策者：主会话（站长授权「先薄壳、再深度；拖拽与打开所在文件夹包含在内」）
- 关联：`docs/adr/0027-wave5-publish.md`（D 编号接 D-143）、`docs/dev/wave6-brief.md`（任务书）、`docs/dev/toolchain.md` §4.2（electron 版本单点）、`docs/architecture/studio-http.md` §1（启动与令牌）

## 1. 背景

阶段 2 的既定范围在 Round 30 全部落地：Studio 能编、能预览、能发布、能换版式、能编排页面，e2e 10 条。但它仍然只能是「终端里 `pnpm studio` + 浏览器」——普通用户摸不到，且浏览器拿不到拖入文件的绝对路径、无法选项目文件夹、无法「在资源管理器中显示」。

阶段 3 的第一件事是补上这层壳。站长已定方向：**先薄壳、再深度**，且薄壳包含「拖拽」与「打开所在文件夹」。本 ADR 只定薄壳的骨架与边界，安装包、签名、自动更新、托盘、多窗口全部不在 v0。

## 2. 决定

### D-144 壳落在 `apps/desktop`，只做 Electron 主进程与 preload，零业务依赖

新增 workspace 成员 `apps/desktop`（`@psb/desktop`，不发布）：Electron 主进程、preload、窗口与生命周期；**不 import 任何 `packages/*`**，不与 Studio 服务端共享模块。壳只做三件事：起服务、开窗口、转交能力（选目录 / 拖拽路径 / 显示文件）。业务能力全部留在 `apps/studio` 与内核包。

Electron 版本用 `docs/dev/toolchain.md` §4.2 已登记的 `44.9.0`（此前标注「阶段 3 做桌面壳时」，本轮启用）；它是 `apps/desktop` 的 devDependency，根脚本 `pnpm desktop` 转发到 `pnpm --filter @psb/desktop start`。

**理由**：壳越薄，内核与 Studio 的测试越快、越不依赖桌面运行时；把 Electron 隔离在一个不发布、不导出的 app 里，包边界不需要新增例外。反例是把窗口逻辑塞进 `apps/studio`，那会让本机服务端起一个必须带 GUI 的运行环境。

### D-145 服务生命周期：壳以子进程拉起「API 服务 + Vite 界面」，端口交给内核/系统选

壳不复制服务端启动逻辑，直接 spawn 既有入口（v0 是开发形态，打包推迟到 D-151）：

- **API 子进程**：`process.execPath` + `ELECTRON_RUN_AS_NODE=1` 跑 `apps/studio/scripts/serve.mjs`，参数只有 `--project <绝对路径>`；**不传 `--port`**，让 `createStudioServer` 监听 `0` 由内核选空闲端口（D-111 的入口不变）。Electron 自带 Node，不要求用户另装 Node。
- **界面子进程**：`pnpm --filter @psb/studio dev`，环境变量 `PSB_STUDIO_PROJECT=<项目根>`、`PSB_STUDIO_UI_PORT=<壳先选好的空闲端口>`；Vite 配置读这个变量（默认仍 4317），`strictPort` 保留。先起 API、再起界面——Vite 配置在加载时读 `session.json` 里的 `{ port, token }` 来配反代，顺序反了会拿到旧端口。
- 就绪判定：API 侧轮询 `<项目>/.studio/session.json`，读到 `{ pid, port, token }` 且 **`pid === 子进程 pid`** 才认（防陈旧文件）；界面侧轮询 `http://127.0.0.1:<uiPort>/` 返回 200。超时 15s，失败关窗并提示 stderr 尾部。
- 退出：`before-quit` 与窗口关闭时终止两棵子进程树（Windows `taskkill /pid <pid> /T /F`）；任一子进程意外退出 → 弹错误对话框并退出应用，不做静默重启。
- 单实例：`requestSingleInstanceLock()`，第二次启动只聚焦已有窗口并把新项目路径转过去。

**理由**：服务端已经有完整契约（`studio-http.md` §1）与 `startStudio` 入口，壳再实现一遍就是第二份权威；子进程隔离让「服务崩了」不等于「整个应用崩了」，也让 `pnpm studio` 与壳共用同一条被测试过的启动路径。

### D-146 项目根：原生目录选择器 + `isProjectRoot` 校验 + 最近项目（最多 5 个）

首启没有项目时显示欢迎页：`dialog.showOpenDialog({ properties: ['openDirectory'] })` 选目录；选中后先 `isProjectRoot` 校验（复用 `@psb/project-io` 的同一判定，壳内以最小实现读取 `project.json` 的 `schemaVersion` 字段并交给服务端再验一次——两次校验中服务端那次为准），再起服务、开窗。

最近项目存 `app.getPath('userData')/recent-projects.json`（绝对路径 + 最后打开时间，去重、上限 5、不存在的条目在读取时丢弃）。命令行带 `--project <dir>` 时优先于最近列表。

**理由**：`pnpm studio` 已经证明「在错位置起服务」会留下 `.studio/` 与监听噪音；壳是普通用户唯一入口，必须在起服务之前把「这不是一个项目」说清楚（D-116 的同一条原则上移一层）。

### D-147 令牌交接：preload 同步取会话，`bootstrap` 在建界面前写入 sessionStorage

服务端把令牌写进 `.studio/session.json`，从 `/api/health` 不回传（D-103）。壳在窗口创建时把 `{ root, port, token }` 经 preload 暴露：

- 主进程 `ipcMain.on('psb:session:sync', …)` 回 `event.returnValue = session`；preload 用 `sendSync` 取一次，`contextBridge.exposeInMainWorld('psbDesktop', { session, pickProject, revealPath, getPathForFile })`。
- `apps/studio/src/ui/bootstrap.tsx` 在 `mountStudio()` 最前面判断 `window.psbDesktop?.session?.token`，有则写 `sessionStorage['psb.studio.token']` 并跳过环境变量注入路径；没有则保持现状（浏览器 / e2e 流程不变）。
- 令牌不进 URL、不进日志；窗口只加载 `http://127.0.0.1:<port>`。

**理由**：同步 IPC 只发生在启动一次，换来「界面挂载前令牌已就位」，避免首屏一次 401 与竞态；把「有没有壳」收在一个可选的 `window.psbDesktop` 上，浏览器与 Playwright 不用改。

### D-148 拖拽与「打开所在文件夹」：只转交绝对路径，不读文件内容

- preload 暴露 `getPathForFile(file)`，内部用 `webUtils.getPathForFile`（Electron 32+ 的官方路径）；渲染进程把 `File` 交给它，拿回绝对路径。
- 拖入**文件夹**：若是项目根 → 走「打开项目」；否则作为导入来源目录，交给既有 `POST /api/import/scan`。
- 拖入**多个文件**：取其所在目录作为导入来源（v0 不做逐文件选择），界面提示「将导入该目录」。
- `revealPath(path)` → `shell.showItemInFolder(path)`；只允许项目根之内的路径，越界拒绝。

**理由**：浏览器只能拿到内容、拿不到路径；壳的价值就是补这一块。壳不读图、不解码、不复制——那些仍是 `media` / `project-io` 的职责，壳只做路径转交。

### D-149 IPC 面固定为四个具名通道，禁止通用 `invoke` 透传

`pickProject(): Promise<{root} | null>`、`revealPath(path): void`、`getPathForFile(file): string`、`psb:session:sync`（启动一次）。不提供 `ipcRenderer.invoke(channel, …)` 的通用入口，不把 `ipcMain` 暴露给渲染进程。

**理由**：通用透传等于把主进程能力全量开放给页面；四个具名通道足够覆盖 v0，且每个都能被审阅。

### D-150 窗口安全基线：contextIsolation / sandbox 开，nodeIntegration 关，导航与开窗白名单

`webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload }`；`setWindowOpenHandler` 一律 `deny`；`will-navigate` 只允许 `http://127.0.0.1:<port>` 同源；禁用 `webSecurity: false`；不开 DevTools 之外的特权。

**理由**：页面渲染的是本地项目内容（可能包含用户模板的脚本能力边界之外的文字），壳不能把它当成可信页面；Electron 的默认安全建议就是这组值，偏离必须有单独理由。

### D-151 v0 不做打包、签名、自动更新、托盘、多窗口

交付形态是 `pnpm desktop`（开发期）与将来的 `apps/desktop` 目录；安装包、代码签名、自动更新、托盘、多窗口、窗口尺寸记忆全部推迟。原因：这些是分发成本，不是产品能力；在壳的 IPC 与生命周期还可能在 Wave 7 变动时先做打包，会把签名与更新通道一起返工。

### D-152 测试策略：纯逻辑进单测，Electron 进程不进 `pnpm check`

- 单测（必做）：`tests/unit/desktop/*` 覆盖纯函数——`buildServeArgs(root)`、`parseSession(raw)`、`waitForSession(dir, pid, timeout)`（临时目录 + 假 pid，含陈旧文件与超时分支）、`addRecent(list, path)`（去重/上限/排序）、`isInside(root, path)`。
- 手工冒烟（必做，记日志）：`pnpm desktop` 打开 `tests/fixtures/typical`，验证窗口加载、选项目、拖拽目录、reveal、退出后子进程消失；结果写 `docs/records/2026-10-19-w6-log.md`。
- 不把 `_electron` 驱动的 e2e 加进 `pnpm test:e2e`：v0 的 Electron 只在 Windows 有二进制，CI 无显示环境，加入会制造假红；等壳稳定后再单开 `test:desktop`。

## 3. 悬置点（留给后续轮）

1. 安装包与签名（Windows 的 SmartScreen / 杀软误报）——等有真实用户与发布渠道再定。
2. 自动更新——产品不提供云服务，离线更新包还是「下载新版本覆盖」需要单独设计。
3. 壳内的多窗口 / 多项目并开——v0 单窗口单项目。
4. `--exclude` 摘除产物与用户模板管理——Wave 7 的 Studio 深度项，与本 ADR 无耦合。

## 4. 执行记录（Wave 6 A 树，2026-10-19 实测）

### 4.1 TS 加载方案：第三条路（tsc 编 dist），preload 落纯 CJS

探针（`tests/.tmp/electron-probe/`，临时产物未入库）实测：Electron 44.9.0 内嵌 **Node 24.22.0**，类型剥离默认开——`main.ts` 写进 `package.json` 的 `main` 字段能被直接加载；**沙箱 preload 不走 Node 加载器**，同一份探针里 `preload.ts` 直接语法错误。而多文件 TS 的相对导入写 `.ts` 后缀过不了根 tsc（NodeNext 报 TS2307），写 `.js` 后缀则 Node 剥离不重写、运行时找不到模块——「main.ts 直接跑 + 多文件 + 根 typecheck」三者无法同时成立。故按任务书第三条退路落地：`apps/desktop` 自带 `tsconfig.json`（`noEmit: false`，`outDir: dist`），`main` 指向 `dist/main.js`，`build` 脚本 = `tsc -p tsconfig.json && node scripts/sync-preload.mjs`（把纯 CJS 的 `src/preload.cjs` 拷进产物）；只在 `apps/desktop` 内加 `build`，不进根 `pnpm check`。

### 4.2 端口策略：`listen(0)` 选后即关 + 重选重试三次

API 不传 `--port`（内核选，D-111 不变）；界面端口 `net.createServer().listen(0)` 拿到即关（竞态写在 `pickFreePort` 注释里），Vite `strictPort: true` 抢不到会退，`startUiWithRetry` 重选重试至多 3 次、失败路径杀半成品（依赖注入，单测覆盖）。实测补充：4317 常驻的 `node tools/studio/server.mjs` 全程未受影响。

### 4.3 拖拽实现路径：`webUtils.getPathForFile` + 主进程校验 + 既有扫描导入

拖入的 File 经 preload 的 `webUtils.getPathForFile`（沙箱可用）拿绝对路径 → IPC `psb:import:paths` → 主进程校验（全部落在项目根内、目录原样认、文件取所在目录、收敛到**一个**来源目录，拒收只回原因码）→ 界面把目录交给既有 `importScan`（用户仍走候选表确认），壳不读文件内容、不直接调 `import/apply`。`revealInFolder` 接受相对素材路径，主进程 resolve 到会话根 + `isInside` + 存在性双校验后才 `shell.showItemInFolder`。

### 4.4 与拍板的偏差（均已实测或在单测覆盖）

1. **IPC 面**：D-149 定四个具名通道，实际为六个——`getSession` / `pickProject` / `openProject` / `revealInFolder` / `getPathForFile` / `importPaths`。多出的两个是拖拽链所需（`webUtils.getPathForFile` 必须经 preload 暴露；路径校验必须在主进程做），仍是具名白名单、无通用 `invoke` 透传（D-149 的安全意图不变）。命名从 D-147/D-149 的 `session` 字段 + `revealPath` 改为任务书的 `getSession()` + `revealInFolder`。
2. **界面子进程**：D-145 写「`pnpm --filter @psb/studio dev`」——照做，但经 `ComSpec /d /s /c` 包一层（`spawn` 不解析 .cmd 垫片）；`ELECTRON_RUN_AS_NODE` 只给 API 进程。
3. **最近项目格式**：D-146 定「绝对路径 + 最后打开时间」，实现为 `{ root, openedAt }`（上限 5、去重置顶、读写失败静默降级、读取时丢弃失效条目）；任务书曾写「只存路径数组」，以 ADR 为准。
4. **壳级项目校验**：`project.json` 存在且含 `schemaVersion` 字段（number 或 string 都认）即放行给服务端再验——真实夹具的 `schemaVersion` 是数字。
5. **单测位置**：D-152 写 `tests/unit/desktop/*`，实落 `tests/unit/studio/desktop/`（本轮任务书允许改动范围限定 `tests/unit/studio/**`；vitest 收 `tests/**`，语义无差）。
6. **`pnpm install` 后 Electron 二进制缺失**：pnpm 12 默认不跑第三方 postinstall，`scripts/ensure-electron.mjs` 在启动/冒烟前自检并补下（默认国内镜像，`ELECTRON_MIRROR` 环境变量优先）。
7. **冒烟隔离**：`main.ts` 支持 `PSB_DESKTOP_USER_DATA` 重定向 userData——冒烟不碰真实最近项目，也不与在跑的壳抢单实例锁。
