---
status: active
---

# ADR-0029：桌面打包与生产模式（Windows 安装包）

- 状态：已接受（2026-10-20 汇流，D-153～D-157 已落 `ARCHITECTURE.md` §2，Round 33）
- 日期：2026-10-20
- 决策者：Wave 7 A 树按 `docs/dev/wave7-brief.md` 执行；产物范围与「未签名可接受」由站长在 2026-10-19 拍板
- 关联：`docs/adr/0028-desktop-shell-v0.md`（D-151 把打包排到 v0 之后）、`docs/dev/wave7-brief.md`（任务书）、`docs/dev/toolchain.md` §4.2（electron / esbuild / electron-builder 版本单点）、`docs/architecture/studio-http.md` §1（生产模式启动一段）

## 1. 背景

薄壳 v0（D-144～D-152）只能在开发树里跑：界面由 Vite dev server 提供、API 由 `serve.mjs` 经 Vite SSR 加载 TS 源码、退出后也没有可双击的入口。Wave 7 的目标是「能装、能双击、断网也能开」：把界面与内核都变成静态产物，用 electron-builder 产出 Windows 安装包与免安装目录，且不再依赖 pnpm、Vite 或源码树。

本 ADR 只覆盖打包与生产启动。代码签名、自动更新、托盘/通知、macOS/Linux 目标仍不在本轮（与 D-151 一致）。

## 2. 决定

### D-153 生产界面的唯一提供者是内核：`--ui-dir` 同源静态 + SPA 兜底

`startStudio` 增加可选 `uiDir`（命令行 `--ui-dir <dir>`）。有值时，**非 `/api/*` 的 GET/HEAD** 由内核在同一个 `127.0.0.1:<port>` 上提供静态文件；未知路径回 `index.html` 供前端路由兜底。没有值时行为与以前完全一致，开发/测试零回归。

- 插入点在 `routes.ts` 的鉴权之后、既有 API 匹配之外；`/api/events`、`/api/preview/:locale/*`、`/api/content/**` 与 `/api/*` 的优先级、令牌校验一行未动。
- 静态面只读，URL 解码后拒绝 `.` / `..` / 盘符段 / 反斜杠；`resolve` 后再 `realpath` 复核必须落在 `uiDir` 内，越界 404 且不回落到 index。
- 生产界面因此与 API 同源，`x-psb-token`、Origin 校验与 SSE 的现有约定都不用改。

**理由**：安装包不能带 Vite；另起一个静态服务器会多一个端口、多一套生命周期，还要重新处理跨源令牌。内核本来就是唯一后端，静态能力挂在同一张路由表上是最小改动。

### D-154 内核产物：esbuild 单文件 + `kernel/node_modules` 原生依赖

生产内核在构建期用 esbuild 打成单文件：

- 入口 `apps/studio/scripts/kernel-entry.mjs`（解析 `--project` / `--port` / `--ui-dir` 后调用 `startStudio`；`main.ts` 只导出函数，不自启动）。入口放 studio 的 scripts 而不是 desktop，避免跨 workspace 相对 import 触发依赖门禁的 `no-relative-path-out-of-workspace`。
- `esbuild@0.28.2`：`--platform=node --format=esm --target=node24 --conditions=@psb/source`，`sharp` / `@img/*` 外部化；ESM 下注入 `createRequire` 垫片解决 CJS 依赖的 `__require`。
- 产物 `apps/desktop/dist/kernel/server.mjs`（约 3.13 MB）；断言不含仓库绝对路径、不含 Vite、保留 external sharp。
- `sharp`、`@img/colour`、`@img/sharp-win32-x64`、`detect-libc`、`semver` 按真实路径复制到 `kernel/node_modules`（约 20 MB，去符号链接，只收 win32-x64，断言 `.node` 在位）。
- 生成一份只含 `version` 的 `resources/package.json`：`packages/skill-cli` 在模块加载时 `require('../package.json')`，`packages/**` 不能改。

**理由**：安装包不能带 TS 源码与 Vite；esbuild 是唯一新增的构建工具，产物单文件便于核对。sharp 是原生模块，必须留在 bundle 外、以真实文件随包分发。

### D-155 electron-builder 26.15.3：asar + extraResources，NSIS 与 portable 双目标

- `electron-builder@26.15.3` 只进根 `devDependencies`；`apps/desktop` 的 `dependencies` 保持空。
- `apps/desktop/electron-builder.yml`：`appId: com.psb.studio`、`productName: 摄影建站工具`、`directories.output: release`、`files` 只收 `package.json` 与 `dist/**/*`（排除 kernel 与生成的 package.json）。
- `asar: true`、`asarUnpack: **/*.node` 作为兜底；sharp 实际位于 asar 之外的 `resources/kernel/node_modules`，不依赖 unpack 路径。
- `extraResources`：`dist/kernel/**` 与 `dist/package.json` → `resources/`；`apps/studio/dist` → `resources/ui`；`apps/site-runtime/templates` → `resources/templates`。
- `win.target: [nsis, portable]`（x64）；`nsis.oneClick: false`、可改安装目录、桌面/开始菜单快捷方式；`artifactName: ${productName}-${version}-${arch}.${ext}`。
- 图标由零依赖脚本 `apps/desktop/scripts/make-icon.mjs` 生成 512×512 PNG（产物 `apps/desktop/build/icon.png` 进 `.gitignore`），electron-builder 自行转 ico。
- 产物全部在 `apps/desktop/release/`（进 `.gitignore`），不入库。

**理由**：手写 asar/NSIS 的出错面远大于一个配置文件；electron-builder 直接复用已安装的 Electron 版本。内核与原生件放 `extraResources` 而不是 asar，避免 `ERR_DLOPEN_FAILED` 与 asar 内路径解析。

### D-156 启动分支：`app.isPackaged` 决定「开发双进程」还是「生产单内核」

- `services.ts`：开发路径原样保留（`serve.mjs` + Vite + 壳选界面端口）；生产路径 `packagedLayout(process.resourcesPath)` 得到内核、界面、模板，用 `process.execPath` + `ELECTRON_RUN_AS_NODE=1` 起 `kernel/server.mjs`，参数为 `--project` + `--ui-dir`，`INIT_CWD` 指向项目根，`PSB_BUILTIN_TEMPLATES` 指向 `resources/templates`。会话等待与陈旧 pid 防护复用同一个 `awaitWithSession`。
- `REPO_ROOT` 只服务开发路径；注释写明打包后它会指进 `app.asar`，生产路径一律用 `process.resourcesPath`。
- 窗口加载 `http://127.0.0.1:<apiPort>/`（内核同时供界面）；生产路径不再 spawn pnpm。
- 生产界面没有 `VITE_STUDIO_PROJECT`：壳在开窗前 `POST /api/open { root }`，信封 `ok !== true` 视为启动失败。
- 预览 iframe 无法带自定义头：壳在 `session.defaultSession.webRequest.onBeforeSendHeaders` 中**只对** `http://127.0.0.1:<apiPort>/api/preview/*` 注入 `x-psb-token`；其它请求不补。
- 单实例、最近项目、拖拽、reveal、关窗收尾全部复用 v0 实现；`stopRunning` 兼容「只有内核、没有界面子进程」。

**理由**：分支点放在「怎么起服务」一处，窗口、菜单与 IPC 不复制。生产路径少一个 Vite 进程，启动更快，也没有 4317 的占用问题。

### D-157 签名、自动更新与验证边界：本轮不签名、不自动更新；打包冒烟独立于 `pnpm check`

- **不签名**：没有证书就不买、不用自签名。安装包与 exe 的签名状态是 `NotSigned`；SmartScreen 拦截是可接受的交付状态，写进报告的风险。
- **不自动更新**：更新需要分发渠道与签名，本轮只在 ADR 留一条后续可选项。
- **验证分层**：`pnpm check` 仍不启动 Electron；生产包用 `apps/desktop/scripts/smoke-packaged.mjs`（`smoke:packaged`，不进 `pnpm check`）拉起 `release/win-unpacked` 的 exe，轮询 `session.json`、`/api/health`（无令牌 401、带令牌 200）与 `/` 200，打印 PASS/FAIL 并以 0/1 退出。
- 冒烟用 `tests/fixtures/typical` 的新副本与临时 userData，只杀自己 spawn 的主进程树，端口全由内核选。

**理由**：签名与更新是分发成本，不是产品能力；把 Electron 排除在 `pnpm check` 外，CI 才不会因无显示环境假红。冒烟必须验证「装出来的 exe」而不是源码，这是本轮唯一能证明产物可用的门。

## 3. 执行记录（Wave 7 A 树，2026-10-20 实测）

### 3.1 S0 探针结论

- 路由无冲突：所有 API 都在 `/api/` 下，静态面只接非 API GET；`/`、`/assets/*`、hash 路由与 `/api/events`、`/api/preview` 不重叠。
- esbuild 方案可行：探针 bundle 3.3 MB，`ELECTRON_RUN_AS_NODE=1 electron server.mjs --project <fixture>` 下 `/api/health` 200；需入口包装与 `createRequire` 垫片。
- 镜像可用：`ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/` 下 winCodeSign、NSIS、nsis-resources 均可下载；最终 NSIS 与 portable 均构建成功。
- 图标：零依赖 PNG 生成可用，512×512、34,218 B。

### 3.2 生产构建丢失界面的 CSS（本轮修复）

现象：打包后窗口是裸 HTML，没有任何样式。根因：`@psb/ui-kit` 的 `sideEffects: ["*.css"]` 匹配不到嵌套的 `src/ui-kit.css`；dev 由 Vite 逐模块注入不受影响，生产构建里 Rollup/Rolldown 把这条 CSS 导入当作无副作用丢掉。

试过 `moduleSideEffects` 函数式回调（从未被调用）与 `moduleSideEffects: true`（仍被丢），最终在 `apps/studio/vite.config.mjs` 设 `build.rollupOptions.treeshake: false`。CSS 6.78 KB 恢复，JS 461 KB → 472 KB（+10.5 KB）。

### 3.3 electron-builder 的两个实测坑

1. **源根 `node_modules` 被无条件排除**：`extraResources` 若把 `from` 指向含 `node_modules` 的源根，其内部 `createFilter` 对 `relative === "node_modules"` 直接返回 false，sharp 会整包丢失。改为 `from: dist` + `filter: [kernel, kernel/**/*, package.json]`，让 `kernel/node_modules` 成为嵌套路径。
2. **宿主文件锁**：Qoder CN 会持有新生成的 `app.asar`（FILE_SHARE_WRITE 但无 FILE_SHARE_DELETE），electron-builder 覆盖或清理旧输出时报 EBUSY。每次构建到 `release/pkg-<n>` 新目录，再用 `cpSync(..., { force: true })` 原位覆盖到 `release/win-unpacked`，安装包复制回 `release/` 根。这是本机工具链问题，不是产物问题；`release/` 本就 gitignore。

### 3.4 与任务书的偏差（均需汇流复核）

1. **根 `eslint.config.mjs` 加 `**/release/**`**：该文件不在任务书 §2 白名单。`pnpm lint` 是 `eslint .`，打包产物落在工作区内后会把压缩后的 `server.mjs` 与界面 bundle 当源码扫，产生 1200+ 条 `no-unused-vars`；不加这一行，S3 之后 `pnpm check` 不可能绿。只加了一行忽略，未改任何规则。
2. **入口位置**：`kernel-entry.mjs` 从 `apps/desktop/scripts/` 移到 `apps/studio/scripts/`，否则跨 workspace 相对 import 被 `no-relative-path-out-of-workspace` 拦下。
3. **静态能力落点**：任务书只点名 `apps/studio/src/server/main.ts`，实际落在同目录的 `routes.ts` / `index.ts` / `types.ts` / 新增 `static.ts`——静态服务必须挂在同一个 `handleRequest` 上，属同一处能力。
4. **`--smoke` 只是标记**：S5 冒烟脚本按任务书传 `--smoke`，但壳不特殊处理它（窗口会短暂出现后被杀）。冒烟的判定看会话文件与健康接口，不看窗口标题。
5. **生产 UI 的端到端验证**：导入 → 预览 → 发布由脚本走 `/api/*` 完成，界面只验证了加载、计数与样式；没有把 CDP 驱动 UI 的脚本入库。
6. **产物版本是 0.0.0**：沿用 `apps/desktop/package.json`，本轮不擅自改版本。正式分发前需要版本策略。

### 3.5 实测输出

- 产物：`release/win-unpacked/摄影建站工具.exe` 247,199,744 B；`release/摄影建站工具-0.0.0-x64.exe` 118,819,029 B；`release/摄影建站工具-0.0.0-x64-portable.exe` 118,563,170 B；`win-unpacked` 约 393 MB。签名状态 `NotSigned`。
- 资源布局：`resources/app.asar` 36,195 B；`resources/kernel` ≈ 24 MB；`resources/ui` 473 KB；`resources/templates` 20 KB。
- 生产实机：窗口标题「摄影建站工具 · Studio」；无令牌 `/api/state` 401；sharp 在生产布局可用（扫描返回 512×512）；导入（assetId `01M5BBS2DJGY0WHXG7JDD1CKTJ`）→ 构建预览（约 2s）→ 发布（约 2s，`blocking: []`）全通；重载后计数 4 页 / 6 作品 / 2 合集 / 12 素材；预览路由带注入令牌 200、无令牌 401；关窗后主进程、渲染进程与内核全部退出。
- 冒烟：`pnpm --filter @psb/desktop smoke:packaged` → PASS（会话就绪，无令牌 401、带令牌 200、界面 200）。
- 门禁：`pnpm check` 107 文件 / 1173 通过 + 1 跳过；`pnpm docs:check` 8 条全绿。

## 4. 后续与风险

1. **未签名**：SmartScreen 与杀软误报是预期；获得证书后另开 ADR 定签名与时间戳。
2. **自动更新**：没有分发渠道前不做；未来可选「下载新安装包覆盖」或带签名的增量更新，需要单独设计。
3. **首次启动**：需要解压/扫描资源与加载 Chromium，冷启动明显慢于 dev；安装包 114 MB、解包 393 MB，报告如实写明。
4. **版本**：0.0.0 只适合内部验证；正式发布前要定版本号与 artifactName 策略。
5. **端口**：生产内核仍 `listen(0)`，不占 4317；端口竞态与 dev 一样由内核处理，壳只读 `session.json`。
6. **预览令牌注入面**：只对 `/api/preview/*` 注入，令牌来自主进程会话；若未来加其它 iframe 路由，需要同步扩白名单。
7. **构建机工具链**：宿主对 `app.asar` 的只写句柄导致不能原地重建；换机器/换终端后应复测，必要时把 `release/pkg-*` 镜像流程写进脚本（本轮是临时脚本，未入库）。

## 5. 给主会话的 D 编号清单（建议直接贴入 `ARCHITECTURE.md` §2）

| 编号 | 结论 |
| --- | --- |
| D-153 | 生产界面由内核以 `--ui-dir` 同源静态提供（非 `/api/*` GET + SPA 兜底；路径 realpath 复核） |
| D-154 | 生产内核用 esbuild 打成单文件，sharp/@img 原生件随 `kernel/node_modules` 分发，生成 version-only package.json |
| D-155 | electron-builder 26.15.3；asar + extraResources（kernel/ui/templates）；Windows NSIS + portable x64；图标由脚本生成 |
| D-156 | 壳按 `app.isPackaged` 分支：生产只起内核并 `loadURL` 其地址；壳负责 `/api/open` 与预览令牌注入；`REPO_ROOT` 仅开发路径 |
| D-157 | 本轮不签名、不自动更新；打包冒烟 `smoke:packaged` 独立于 `pnpm check`，以未签名安装包为可接受交付 |
