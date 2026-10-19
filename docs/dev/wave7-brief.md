# Wave 7 任务书：打包与生产模式（可安装的桌面应用）

> 给**一个**外派智能体：在独立工作树里把「薄壳能跑」推进到「能装、能双击、断网也能开」——产出 Windows 安装包与免安装目录，并让生产模式不再依赖 Vite dev server。
>
> 依据：`docs/adr/0028-desktop-shell-v0.md`（D-151 明确把打包排到 v0 之后）、`docs/ARCHITECTURE.md` §2 决策表、`apps/desktop/src/services.ts` 的现状注释。
>
> 基线：本文件所在提交。分支 `feat/w7-a-package`，工作树 `E:\project\code\Photography\desktop-package-A`。

## 0. 一句话目标

`pnpm --filter @psb/desktop package` 产出 `apps/desktop/release/` 里的 Windows 安装包与 `win-unpacked/`；双击安装后的应用能选项目、开窗、看到 Studio、跑通「导入 → 预览 → 发布」，且关窗后不残留子进程。

**已拍板（2026-10-19，用户）**：产物范围先按本任务书——能下载到 NSIS 就交安装包，下载失败降级交 `--dir` 的 `win-unpacked` 并写清风险；安装包未签名、被 SmartScreen 拦是**可接受的交付状态**，签名留到以后（与 D-151 一致）。

## 1. 现状（先读，别猜）

- `apps/desktop/src/services.ts` 现在**只走开发模式**：`REPO_ROOT` 从 `dist/services.js` 往上三级算；API 用 `process.execPath` + `ELECTRON_RUN_AS_NODE=1` 直接跑 `apps/studio/scripts/serve.mjs`；界面用 `cmd.exe /c pnpm --filter @psb/studio dev` 起 Vite（端口经 `PSB_STUDIO_UI_PORT` 注入）。打包后没有 `pnpm`、没有 Vite dev、也没有 `apps/studio/src` 的 TS 源码。
- 界面取令牌的路径已经通了：`preload.cjs` 在窗口创建时 `sendSync('psb:session:sync')` 拿 `{ root, apiPort, token, uiUrl }`，`apps/studio/src/ui/bootstrap.tsx` 把它写进 `sessionStorage['psb.studio.token']`；`client.ts` 每个请求带 `x-psb-token`。**生产模式要保留这条路径**，不要把令牌塞进 URL。
- `apps/studio` 的界面是 Vite 构建（`vite build` 输出目录看 `vite.config.mjs`，默认 `dist/`）；服务端入口 `apps/studio/scripts/serve.mjs` 用 Vite `ssrLoadModule` 加载 `src/server/main.ts`——**生产模式不能再用这个入口**（它依赖 Vite 与源码）。
- 依赖里有原生模块：`packages/media` 用 `sharp`（`assets/public/<sha>/` 的派生图）。打包时 `sharp` 与 `@img/*` 的 `.node` 二进制不能被 asar 压住，要 `asarUnpack` 或放 `extraResources`。
- 仓库是 pnpm workspace（`node_modules` 是符号链接），**不能**把工作区 `node_modules` 整包塞进安装包。

## 2. 硬规则（违反即返工）

1. **只改这棵树**：`apps/desktop/**`、根 `package.json` / `pnpm-lock.yaml`（只加打包用 devDependency）、`apps/studio/src/server/main.ts` 与 `apps/studio/scripts/**`（只为生产模式加静态服务能力）、`apps/studio/vite.config.mjs`（只为产物路径/基础路径）、`.gitignore`、`tests/unit/studio/desktop/**`、`docs/adr/0029-*.md`、`docs/records/2026-10-19-w7-*.md`、`docs/dev/toolchain.md`（只加打包工具一行）、`docs/architecture/packages.md`（只加 desktop 的脚本/产物行）、`docs/architecture/studio-http.md` §1（只加生产模式启动一段）。**`docs/specs/*.md` 一律不动**；确实要改契约就停下写手记，不要就地改。
2. **不改内核语义**：`packages/**` 一行不动；诊断、指纹、退出码、`session.json` 形状（`{ token, pid, startedAt, port }`，见 `studio-http.md` §1）保持。
3. **不引运行时依赖进壳**：`apps/desktop` 的 `dependencies` 保持空；打包工具只进根 `devDependencies`（`electron-builder`，版本单点写进 `toolchain.md` 与 ADR-0029）。
4. **端口不写死**：生产模式 API 端口仍由内核选（`listen(0)`），壳从 `.studio/session.json` 读；**不要占用 4317**（用户常驻 `node tools/studio/server.mjs`），也不要杀任何非自己 spawn 的进程。
5. **每片绿才提交**：`pnpm check` + `pnpm docs:check`；提交信息中文三段式（标题 / 正文要点 / 验证）。每片完成在 `docs/records/2026-10-19-w7-log.md` 追加一行。
6. **不 push、不合并 `main`、不删工作树**。
7. **不签名**：没有证书就不要买、不要用自签名糊弄；安装包未签名被 SmartScreen 拦是预期，写进报告的「未做与风险」。
8. **不自动更新**：更新要分发渠道，本轮只留 `ADR-0029` 里的一条「后续可选」。

## 3. 六片（按顺序，每片可独立验收）

### S0 只读调研与可行性探针（半天）

先回答四个问题，答案写进 `docs/records/2026-10-19-w7-log.md`「S0 调研」：

1. 生产模式界面由谁提供？推荐 **由内核静态服务**：`startStudio` 增加可选的 `uiDir`，命中 `/api/*` 走原路由，其余 GET 回 `uiDir` 里的文件（`index.html` 兜底），这样界面与 API 同源，`x-psb-token` 照旧。确认没有路由冲突（现有 `/api/*`、SSE、preview 路径与 `/` 的优先级）。
2. 内核怎么变成可打包的单文件？推荐 **esbuild 打包** `apps/studio/src/server/main.ts` → `apps/desktop/dist/kernel/server.mjs`（`--platform=node --format=esm --bundle --external:sharp --external:@img/*`），`sharp` 与其二进制放 `extraResources`。先写一个 20 行探针：bundle 后用 `ELECTRON_RUN_AS_NODE=1 electron server.mjs --project <fixture>` 起服务，`/api/health` 有响应即通。**不通就换路**（`tsc` 编 `dist` + 复制 `node_modules` 的扁平树；或 electron-builder 的 `files` + `asarUnpack`），把选择与理由写进 ADR-0029。
3. `electron-builder` 在这台机器上能否下载到 winCodeSign / NSIS？不能就设镜像（`ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`）再试；仍不能就交付 `--dir` 的 `win-unpacked` 并如实记录。
4. 图标从哪来？仓库没有品牌资产：用脚本生成一枚 512×512 PNG（光圈/快门意象，纯色几何即可），`electron-builder` 自己转 `.ico`；脚本放 `apps/desktop/scripts/make-icon.mjs`，产物进 `.gitignore` 或 `apps/desktop/build/`（二选一，写清楚）。

### S1 生产模式服务端（同源静态 + API）

- `apps/studio/src/server/main.ts`：`startStudio` 增加可选 `uiDir`（命令行 `--ui-dir <dir>`）；有值时在 `/api/*` 之外提供静态文件与 SPA 兜底；没有值时行为完全不变（开发/测试路径零回归）。
- 安全：静态服务只读、路径规范化后必须落在 `uiDir` 内（拒绝 `..`、绝对路径、盘符）；`/api/*` 的令牌校验一行不改。
- 测试：`tests/unit/studio/server/static-ui.test.ts`——已知文件 200、未知路径回 `index.html`、`../` 穿越 404、`/api/health` 仍 401（未带令牌）。
- 验收：`node apps/studio/scripts/serve.mjs --project <fixture> --ui-dir <apps/studio/dist>` 后浏览器能打开界面并完成一次 `/api/state`。

### S2 内核产物（bundle + sharp）

- 根 `package.json` 加脚本：`"desktop:kernel": "node apps/desktop/scripts/build-kernel.mjs"`（或放 apps/desktop 的 `build:kernel`，二选一并写进 ADR）。
- `build-kernel.mjs`：esbuild 打包（S0 选定的方案），产物 `apps/desktop/dist/kernel/server.mjs`；断言产物不含 `apps/studio/src` 的绝对路径、不含 `import('vite')`。
- `sharp`：`apps/desktop/scripts/copy-native.mjs` 把 `node_modules/sharp` 与 `node_modules/@img/*` 需要的目录复制到 `apps/desktop/dist/kernel/node_modules/`（保留目录结构；只复制 win32-x64 的二进制，其它平台目录跳过）；产物大小写进报告。
- 验收：`ELECTRON_RUN_AS_NODE=1 <electron> apps/desktop/dist/kernel/server.mjs --project <fixture> --ui-dir <dist>` → `/api/health` 有响应、`/` 回 `index.html`。

### S3 electron-builder 配置与产物

- 根 `devDependencies` 加 `electron-builder`（锁一个具体版本，写进 `toolchain.md` §4.2 与 ADR-0029）。
- `apps/desktop/electron-builder.yml`：`appId: com.psb.studio`、`productName: 摄影建站工具`、`directories.output: release`、`files` 只含 `dist/**` 与必要 `package.json` 字段、`asar: true`、`asarUnpack` 覆盖 sharp 的 `.node`、`win.target: [nsis, portable]`、`nsis.oneClick: false`、`artifactName: ${productName}-${version}-${arch}.${ext}`。
- `apps/desktop/package.json` 加脚本：`package`（build → kernel → electron-builder）、`package:dir`（`--dir`）。
- `.gitignore` 加 `release/`、`dist/kernel/`、图标中间产物。
- 验收：`pnpm --filter @psb/desktop package:dir` 产出 `apps/desktop/release/win-unpacked/摄影建站工具.exe`；再跑 `package` 产出 NSIS 安装包（下载失败则只交 `--dir`，写清楚）。

### S4 生产模式启动（壳不再依赖 pnpm / Vite）

- `services.ts` 分两条路径：`app.isPackaged === true` → 起 `process.resourcesPath` 下的内核（`ELECTRON_RUN_AS_NODE=1`）并等 `session.json`；`false` → 保留现有开发路径。生产路径**不再 spawn pnpm**，窗口直接 `loadURL('http://127.0.0.1:<apiPort>/')`（内核同时提供界面）。
- 窗口/菜单/最近项目/拖拽/reveal 全部复用现有实现；`REPO_ROOT` 改成按 `app.isPackaged` 计算，注释写清两种树的布局。
- 首启：无 `--project` 且无最近项目 → 目录选择器；选中后写 `recent.json`；安装在 `%APPDATA%` 的路径不能影响项目目录。
- 验收：`win-unpacked\摄影建站工具.exe --project <fixture 副本>` 能开窗、看到 Studio、导入 1 张图、构建预览、发布；关窗后任务管理器无残留 electron/node。

### S5 打包冒烟与收尾

- `apps/desktop/scripts/smoke-packaged.mjs`：以 `--smoke --project <tests/.tmp/pkg-studio>` 起 `win-unpacked` 的 exe，轮询 `.studio/session.json` 与 `/api/health`（401 算通），打印 PASS/FAIL，退出码 0/1；**不进** `pnpm check`，写进 `apps/desktop/package.json` 的 `smoke:packaged`。
- `docs/records/2026-10-19-w7-report.md`：做了什么、门禁数字原文、打包产物路径与体积、安装/冒烟步骤、未做（签名、自动更新、托盘、通知）与风险（SmartScreen、asarUnpack、端口、首次启动慢）。
- `docs/adr/0029-desktop-packaging.md`：写清本轮的拍板（生产模式静态服务、bundle 策略、electron-builder、asarUnpack、`app.isPackaged` 分支、签名/更新延后），并给 D-153 起的连续编号，**编号先写「D-153～D-15x」并在报告里列出建议清单**，由主会话汇流时落到 `ARCHITECTURE.md` §2。
- 验收：`pnpm check` 绿、`pnpm docs:check` 绿、`smoke:packaged` PASS、报告与 ADR 存在。

## 4. 已知坑（省你时间）

- **`REPO_ROOT` 在打包后失效**：`fileURLToPath(new URL('../../..', import.meta.url))` 在 `app.asar` 里指到 `resources/app.asar` 内部；生产路径改用 `process.resourcesPath`。
- **asar 里的原生模块**：`sharp` 的 `.node` 必须 `asarUnpack`，否则 `ERR_DLOPEN_FAILED`；路径用 `app.asar.unpacked` 时 `require` 会自动处理，但 `import()` 绝对路径要自己拼。
- **esbuild 的 ESM 输出**：`--format=esm` 时动态 `import('sharp')` 会保留；确保 `sharp` 在 resources 的 `node_modules` 里可解析（`NODE_PATH` 不可靠，优先把 `node_modules` 放在 server.mjs 同级）。
- **pnpm 的符号链接**：直接复制 `node_modules` 会把链接指到不存在的位置；用 `pnpm deploy --prod` 到一个临时目录再复制，或按包名逐个复制。
- **electron-builder 下载**：首次会拉 `winCodeSign`、`nsis`；国内网络设镜像（见 S0）。失败不要反复重试超过 3 次，转 `--dir`。
- **`process.execPath`**：打包后是 `摄影建站工具.exe`，`ELECTRON_RUN_AS_NODE=1` 仍可用；开发时是 `electron.exe`。
- **中文 productName**：NSIS 与便携包路径里带中文没问题，但 `artifactName` 里中文可能影响 CI 缓存，写报告即可，不必改。
- **窗口加载时机**：生产模式内核起得比 dev 快，仍要等 `session.json` 的 `pid` 与自己 spawn 的一致（`parseSessionFile` 已有逻辑，复用）。

## 5. 不在本波

代码签名与证书、自动更新、托盘/通知、多窗口、安装包 UI 定制、macOS/Linux 目标、`--exclude` 真正摘除、用户模板、模块字段编辑（这些排在以后）。

## 6. 汇流检查单（主会话用）

1. `git log --oneline` 六片提交齐全、无 merge 提交、无 `docs/specs/` 改动。
2. 树里跑 `pnpm check`、`pnpm docs:check`、`pnpm --filter @psb/desktop smoke:packaged`。
3. `apps/desktop/release/win-unpacked/摄影建站工具.exe` 存在；报告里有产物路径、体积与安装步骤。
4. `ADR-0029` 的 D 编号清单能直接贴进 `ARCHITECTURE.md` §2。
