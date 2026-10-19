# Wave 6 任务书：Electron 薄壳（v0）

> 给**一个**外派智能体：在独立工作树里把阶段 3 的第一切片做完——一个能双击打开、自己拉服务、自己开窗、能拖文件进来、能「在文件夹里显示」的桌面壳。
>
> 拍板依据：`docs/adr/0028-desktop-shell-v0.md`（D-144～D-152）。设计变化只在 ADR 里记，不要改冻结契约。
>
> 基线：本文件所在提交（脚手架）。分支 `feat/w6-a-desktop`，工作树 `E:\project\code\Photography\desktop-shell-A`。

## 0. 一句话目标

`pnpm desktop --project <项目根>` 起一个 Electron 窗口，里面就是现有 Studio 界面；关窗即退出，服务跟着死；导入页能拖文件；素材库能「在资源管理器里显示」。

## 1. 硬规则（违反即返工）

1. **只改这棵树**：`apps/desktop/**`、根 `package.json` 的 `desktop` 脚本、`.gitignore`、`tests/unit/studio/**`（仅新增壳的单测）、`docs/adr/0028-*.md`（只补「执行记录」）、`docs/records/2026-10-19-w6-*.md`。其它文件不动，尤其 `docs/specs/*.md` 冻结正文。
2. **不改 Studio 服务端语义**：`apps/studio/src/server/**`、路由契约、`session.json` 形状都不动。壳只 spawn + 读文件 + 开窗。
3. **不引第三方依赖**（D-149）：Electron 只放 `apps/desktop` 的 devDependency（`electron@44.9.0`，见 `docs/dev/toolchain.md`），主进程/preload 只用 `node:*` + Electron 自带 API。禁止 electron-vite、electron-builder、electron-store、electron-log。
4. **安全基线**（D-148）：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；preload 只 `contextBridge.exposeInMainWorld` 列出 `openProject` / `pickProject` / `revealInFolder` / `getSession` 四个方法；`ipcMain.handle` 四个通道各自校验参数，`shell.openPath` 只接受项目根内的绝对路径。
5. **端口不写死**：API 端口由内核选（不传 `--port`），界面端口由壳选空闲端口后经 `PSB_STUDIO_UI_PORT` 传给 Vite。**不要占用 4317**（用户自己的 `node tools/studio/server.mjs` 常驻），也不要杀任何已有进程。
6. **每片绿才提交**：`pnpm check` + `pnpm docs:check`；提交信息中文三段式（标题 / 正文要点 / 验证）。每片完成在 `docs/records/2026-10-19-w6-log.md` 记一行（追加，不新建多个文件）。
7. **不做打包**（D-151）：不碰 electron-builder / 签名 / 安装包；`pnpm desktop` 在仓库里直接起。
8. **不 push、不合并 main、不删工作树**。

## 2. 七片（按顺序，每片可独立验收）

### S1 壳骨架与窗口（能开窗）

- 新建 `apps/desktop/package.json`（`@psb/desktop`，private，`main: dist/main.js`？**不**——v0 不编译：`main: src/main.ts` 行不通，Electron 不认 TS。见下）、`tsconfig.json`、`src/main.ts`、`src/preload.ts`、`src/window.ts`。
- **TS 怎么跑**：Node 24 的类型剥离能跑 `.ts`，但 Electron 的 `main` 字段指向 `.ts` 时它自己加载（不经过 Node 的剥离开关）。因此 `apps/desktop/src/main.ts` 用**最保守的 TS 子集**（无 enum、无 namespace、无参数属性、只用 `import type`），并在 `package.json` 里写 `"main": "src/main.ts"`，启动时带 `--experimental-strip-types`？**不要猜**——S1 第一件事是写一个 20 行的探针脚本验证「Electron 44 能否直接把 `.ts` 当 main 加载」，把结论写进日志；不能就退到「一个手写的 `src/main.mjs` 做入口、只 `import('./main.ts')` 不行」→ 再退到「`tsc` 单独把 `apps/desktop` 编到 `dist/`（只给这个 app 加 `build` 脚本，不进根 `pnpm check`）」。三条路按顺序试，选最先跑通的，并在 ADR-0028「执行记录」写清选了哪条、为什么。
- 窗口：1200×800，`show: false`，`ready-to-show` 再显示；菜单只留「文件 → 打开项目…/在文件夹中显示/退出」与「视图 → 重新加载/开发者工具」；`app.on('window-all-closed')` 退出（非 macOS）。
- 验收：`pnpm desktop --project <fixture>` 开出一个空窗（先 `loadURL('about:blank')`），关窗进程退出。

### S2 子进程编排（窗口里真的出现 Studio）

- `src/services.ts`：`startApi(root)` → spawn `process.execPath` + `ELECTRON_RUN_AS_NODE=1` + `apps/studio/scripts/serve.mjs --project <root>`（cwd 仓库根，`env.INIT_CWD=root`）；轮询 `<root>/.studio/session.json`，`pid === child.pid` 才认，超时 15s。
- `startUi(root, apiSession, uiPort)` → spawn `pnpm --filter @psb/studio dev`（Windows 用 `pnpm.cmd`；`shell: false` 时用 `cmd.exe /c` 或 `process.env.ComSpec`），env 带 `PSB_STUDIO_PROJECT=<root>`、`PSB_STUDIO_UI_PORT=<uiPort>`、`NODE_ENV=development`；轮询 `http://127.0.0.1:<uiPort>/` 200。
- 端口选择：`net.createServer().listen(0)` 拿端口后立刻关掉再用（把竞态写进注释）；Vite `strictPort: true`，抢不到就重选一次（最多 3 次）。
- 顺序：先 API 后界面（Vite 配置加载时读 `session.json` 配反代）。
- 退出：`before-quit` 里 `taskkill /pid <pid> /T /F` 两棵；监听子进程 `exit`，非主动退出时 `dialog.showErrorBox` 后 `app.quit()`。
- 验收：窗口里出现 Studio，能点开项目、看作品列表、切预览页。

### S3 项目选择与会话交接（不靠命令行也能用）

- 启动参数：`--project <dir>`；没有则弹 `dialog.showOpenDialog({ properties: ['openDirectory'] })`，选中目录后校验含 `project.json`，不合格重选（最多 3 次后退出）。
- 最近项目：`app.getPath('userData')/recent.json`（只存路径数组，最多 5 条，写失败忽略），启动时若有最近项且目录仍含 `project.json` 直接用它，否则走选择器。**不新增配置文件格式进契约**（这是壳的私有状态）。
- `getSession`：主进程把 `{ root, apiPort, token, uiUrl }` 交给 preload，界面 `bootstrap` 只在 `window.psbDesktop` 存在时把 `token` 写进 `sessionStorage['psb.studio.token']`（D-147）；浏览器路径不变（Vite 反代照旧补头）。
- 验收：无参数启动 → 选目录 → 打开；第二次启动直接进上次项目。

### S4 拖拽导入与「在文件夹里显示」（用户点名要的两件事）

- 拖拽：`webContents.on('will-navigate')` 里拦 `file://`（Electron 默认会导航）；渲染进程捕获 `dragover/drop`，**新增** `apps/studio/src/ui/features/import/dropzone.tsx`（允许改这一个文件加一个 `DropZone`，包住现有导入页的拖放区；导入逻辑复用现有 `importFiles`），把 `File.path`（Electron 下可用）经新增 IPC `importPaths` 交给主进程 → 主进程校验每个路径在项目根内或由用户在对话框选中 → 调 `/api/import/apply`（带令牌，`fetch` 到 `http://127.0.0.1:<apiPort>`）。
  - 若 `File.path` 在 Electron 44 已废弃（webUtils.getPathForFile）：用 `preload` 暴露 `getPathForFile(file)`，走 `webUtils`。
- 「在文件夹里显示」：素材库详情面板加一个按钮（`window.psbDesktop?.revealInFolder(absPath)` → `shell.showItemInFolder`）；只在 Electron 下显示，浏览器下隐藏（`window.psbDesktop` 是否存在）。
- 验收：把 3 张 png 拖进导入页 → 出现在队列并可导入；素材库点按钮 → 资源管理器选中该文件。

### S5 冒烟与收口

- 单测（`tests/unit/studio/desktop/**`，纯函数）：端口选择重试、`recent.json` 裁剪、路径校验（项目根内/外）、`session.json` 陈旧 pid 判定。**不要**在单测里起 Electron。
- 手测脚本 `apps/desktop/scripts/smoke.mjs`：以 `ELECTRON_ENABLE_LOGGING=1` 起壳（headless 不可用，走 `--no-sandbox`? 不——Windows 不需要），60s 内检测窗口标题出现「Studio」后退出，打印 PASS/FAIL。写进 `pnpm --filter @psb/desktop smoke`，**不进根 `pnpm check`**。
- 收口：`docs/records/2026-10-19-w6-report.md`（做了什么、门禁数字原文、手测步骤与结果、未做与风险）；ADR-0028 末尾「执行记录」一节补实际选择（TS 加载方案、端口策略、拖拽实现路径）。
- 验收：`pnpm check` 绿、`pnpm docs:check` 绿、`pnpm --filter @psb/desktop smoke` PASS、报告存在。

## 3. 已知坑（省你时间）

- **Electron 装不上**：`pnpm install` 会跑 `electron` 的 postinstall 下载二进制；国内网络慢时设 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 再装。装不上就停下写报告，不要改成「用浏览器代替壳」。
- **Vite 端口**：`apps/studio/vite.config.mjs` 已读 `PSB_STUDIO_UI_PORT`（脚手架提交改的）；不传时仍是 4317，会和用户常驻进程撞。
- **Vite 反代读 session 只读一次**：Vite 进程必须在 API 写好 `session.json` 之后启动；API 重启（换 token）时要连 Vite 一起重启。
- **`pnpm` 在 Electron 里**：`process.env.PATH` 可能不含 pnpm 目录；用 `process.env.ComSpec` 包一层，或解析 `where pnpm` 后取绝对路径。
- **窗口白屏**：先看主进程 stderr 与 `webContents.did-fail-load`；常见是界面端口还没就绪就 `loadURL`。
- **`File.path`**：Electron 32+ 推荐 `webUtils.getPathForFile(file)`；preload 里暴露时注意 `contextBridge` 不能传 `File` 对象以外的宿主对象，只传字符串。
- **taskkill**：`/T` 杀进程树；只杀自己 spawn 的 pid，不要按名字杀 `electron` 或 `node`（用户可能有别的进程）。

## 4. 不在本波

打包/签名/自动更新（D-151）、菜单里的多项目工作区、通知与托盘、崩溃重启、性能优化、`--exclude` 发布参数、用户模板、模块字段编辑（这些排在壳之后的 Studio 深度轮）。

## 5. 汇流检查单（主会话用）

1. `git log --oneline` 七片提交齐全、无 merge 提交。
2. 在树里跑 `pnpm check` / `pnpm docs:check` / `pnpm --filter @psb/desktop smoke`。
3. 读 `docs/records/2026-10-19-w6-report.md` 与 ADR-0028「执行记录」，核对「TS 加载方案」是否与代码一致。
4. `--no-ff` 并入 main，跑 `pnpm test:e2e`（10 条不能退）。
5. 删除工作树与分支；报告里的未做项写进下一轮。

## 6. 时间盒

一晚（约 8 小时）。S1/S2 是硬骨头，占一半时间；S3 必须做完（不然「双击打开」不成立）；S4 两件事都做，做不完留一件写进报告；S5 必须做（不然没法验收）。

## 7. 提交与日志

每片一次提交，标题形如：

```
feat(desktop): 起壳并拉起 API 与界面
docs(desktop): 记录 Electron 直接加载 TS 的探针结果
```

正文三段：改了什么（文件与行为）、为什么这么选（指向 ADR/D 号）、怎么验证（命令与结果原文）。
