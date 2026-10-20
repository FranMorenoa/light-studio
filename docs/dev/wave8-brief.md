# Wave 8 任务书：桌面壳收口（安装器实跑 / 壳 e2e / 托盘与通知）

> 阶段 3 第三切片，单工作树。基线：本文件所在提交。执行者只改工作树，不 push、不 merge、不改冻结契约。

## 1. 起点与目标

阶段 3 前两片已合入 `main`：

- Wave 6 薄壳 v0（`8fefaee`，`ADR-0028` / D-144～D-152）：`pnpm desktop --project <dir>` 起 API + 界面、开窗、拖拽导入、在资源管理器显示。
- Wave 7 打包与生产模式（`abca5c7`，`ADR-0029` / D-153～D-157）：`pnpm package` 产出未签名 `win-unpacked`、NSIS 与 portable；打包后壳只起内核并同源加载界面，不再依赖 pnpm/Vite；`smoke:packaged` 已验证 401/200/界面 200。

本切片把「能跑」推到「装得上、测得到、看得见」：

1. 安装器与首启真的实跑一遍，记录可复现步骤与残留。
2. 壳的关键交互有自动化 e2e（起窗、拖拽、reveal、单实例）。
3. 托盘与「构建完成」通知，最小可用。
4. 签名与自动更新只做调研与决策草案，不实现。

## 2. 切片

### S1 安装器实跑与首启复测

- 用 `pnpm package` 的 NSIS 产物做**静默安装**到 `%TEMP%\psb-install-<随机>`（`/S /D=...`）。
- 实跑：安装 → 首启（无 `--project`，验证目录选择器出现）→ 选 `tests/fixtures/typical` → 断言窗口标题与 `GET /api/health` 可用 → 关闭 → 卸载（`$INSTDIR\Uninstall*.exe /S`）。
- 记录：安装目录清单、开始菜单/桌面快捷方式、卸载后残留（目录、注册表 `HKCU\Software\<appId>`、`%APPDATA%` 用户数据保留策略）。
- 产出 `docs/records/2026-10-20-w8-install-log.md`：命令、耗时、退出码、残留清单、失败重试记录。
- 若静默安装不可行，记录实际弹窗流程与截图路径，并把「自动化安装」记为待办——不要伪造成 PASS。

> **执行注记（2026-10-20）**：静默安装 3 次与卸载均 exit 0；最终 S3 后产物 `release/pkg-2` 上又复跑一轮。原生选择器自动选中夹具未做成（UIA 无可用 Pattern；全局键鼠注入在误落用户窗口后已停），首启「选择器出现 + 项目根校验」有证据，安装版运行验证改用 `--project`。S3 后关窗语义变为隐藏到托盘：WM_CLOSE 只隐藏，`app.quit()` 才让内核与端口退出（安装日志 §6）。

### S2 壳的自动化 e2e

- 新建 `tests/e2e/desktop-shell.spec.ts`，用 Playwright `_electron.launch({ args })` 起已构建的 `apps/desktop`（先 `pnpm --filter @psb/desktop build`）。
- 至少覆盖：
  1. 起窗：窗口标题「摄影建站工具 · Studio」，`window.psbDesktop` 存在。
  2. 项目：带 `--project tests/fixtures/typical` 启动，界面自动打开该项目。
  3. 拖拽：通过 `webUtils.getPathForFile` 的桩或真实 `DataTransfer` 注入一条绝对路径，断言导入队列出现该文件（不可行则记录原因，改用主进程 IPC 直调并注明覆盖差异）。
  4. reveal：调用 `psbDesktop.revealPath` 一个项目根内的素材，断言主进程收到（stub `shell.showItemInFolder`）；根外路径必须被拒。
  5. 单实例：第二次 `launch` 同一 userData 时退出码/行为符合 `requestSingleInstanceLock`。
- 该 spec 不并入 `pnpm test:e2e` 的默认集（与 `studio-smoke` 分开跑或加 `test.describe.configure`），在任务书里写清跑法；CI 不跑 Electron。
- 报告里给出实跑命令与 `N passed`。

> **执行注记**：实际 6 条（S3 又加托盘、通知 2 条），`pnpm test:desktop` → `6 passed (23.9s)`。拖拽走真实 CDP `Input.dispatchDragEvent` + `webUtils.getPathForFile`，没有降级到 IPC 桩；reveal 用主进程 `shell.showItemInFolder` 桩；套件不并入默认 `test:e2e`，CI 不跑 Electron。

### S3 托盘与「构建完成」通知

- `Tray`：图标复用 `scripts/make-icon.mjs` 的产物；菜单至少「显示窗口 / 打开最近项目 / 退出」。
- 窗口关闭到托盘（`close` 拦截 + `hide`），托盘退出才真正 `app.quit()`；单实例第二次启动时把窗口唤到前台。
- 通知：Studio 构建任务完成（SSE `task.done` 成功）时，若窗口不可见则发 `new Notification({ title, body })`，点击聚焦窗口；不做通知中心与历史。
- 托盘/通知失败（无图标、系统禁用通知）必须降级为日志，不得让主流程抛错。

> **执行注记**：通知实现为「任意成功 `task.done`」——预览与发布都会在窗口不可见时通知，未区分任务类型。真实系统 toast 的显示/点击与托盘右键菜单未自动化（需要全局输入）；e2e 用 `Notification.prototype.show/on` 桩验证 title/body 与点击聚焦。托盘创建失败时 `tray === null`，关窗退回「关窗即退出」。

### S4 签名与自动更新：只出决策草案

- 写 `docs/adr/0030-desktop-signing-and-update-proposal.md`（`status: draft`，不写进 §2 决策表）：
  - Windows 签名三条路径（EV 证书 / OV + SmartScreen 信誉 / 不签 + 用户提示）的代价与适用性；
  - 自动更新候选（electron-updater + 静态 feed、无服务器方案）与「不做自动更新」的取舍；
  - 需要用户提供的东西（证书、发布渠道、预算）。
- 明确本片**不实现**签名与更新，不引新依赖。

> **执行注记**：保持 `draft`；S5 在 ADR §8 写明理由（证书类型/预算、主体材料、私钥载体、发布渠道、版本策略、未签名公开分发均待拍板）。§2 只落 D-161「不实现签名与更新」，不产生签名/更新的 D 编号。

### S5 收尾

- `ADR-0030` 定稿或保持 draft（二选一写清理由）；把本片结论补进 `docs/ARCHITECTURE.md` §2（新 D 编号从 **D-158** 起）与 §13 Round 34。
- 写 `docs/records/2026-10-20-w8-report.md`（含真实 `pnpm check`、e2e、安装日志摘要）。
- 同步 `docs/ROADMAP.md` §2 / §4.4 / §5；`docs/dev/wave8-brief.md` 的偏差就地注记。
- 门禁：`pnpm check`、`pnpm docs:check` 全绿；`pnpm --filter @psb/desktop smoke` 通过。

> **执行注记**：实际 5 提交（S1～S5 各一，前四笔 `ea619a1` / `63303f3` / `4468a1f` / `5e13760`）。最终产物构建受阻于宿主对 `release/win-unpacked/resources/app.asar` 的句柄锁（裸 `pnpm package` EBUSY），改用 `electron-builder --config.directories.output=release/pkg-2`；`smoke:packaged` 新增 `PSB_SMOKE_DIR` 指向实际产物。四道门禁均绿，详见 `docs/records/2026-10-20-w8-report.md`。

## 3. 硬规则

1. 只改工作树 `E:\project\code\Photography\desktop-finish-A`（分支 `feat/w8-a-finish`），不动 `main`、不 push、不 merge。
2. 冻结文件（`docs/specs/*` 的 `frozen` 契约、`docs/adr/` 既有 ADR 的结论段）不得就地改；要改先开新 ADR。
3. 每片 `pnpm check` 绿再提交；提交信息英文关键字 + 中文摘要，正文列关键改动、验证与风险。
4. 不引新依赖，除非在本片 ADR 里写清理由；`apps/desktop` 保持零业务依赖。
5. 不杀用户进程（4317 常被用户自己的 `node tools/studio/server.mjs` 占用）；端口从空闲端口选。
6. 真实数字只来自实跑输出；跑不出来就写「未验证 + 原因」，不许估。
7. 每片结束追加 `docs/records/2026-10-20-w8-log.md` 一行（时间、片号、结论、命令）。

## 4. 已知坑

- `pnpm --filter` 会把 cwd 换到包目录：相对路径用 `INIT_CWD`，壳启动前校验项目根（D-116）。
- Playwright 的 `webServer` 命令链会先跑准备脚本；Electron spec 不要复用 `studio-smoke` 的 4319/4320 端口。
- `tests/.tmp` 每轮会被清理；安装日志写进 `docs/records`，不要放临时目录。
- 打包产物在 `apps/desktop/release/`，已被 `.gitignore`；不要把产物提交进库。
- Windows 句柄会锁住工作树目录：删不掉时注销后留待重启清理，不要反复重试。

## 5. 交付

- 分支 `feat/w8-a-finish`，HEAD 上至少 4 笔提交（S1～S3 各一，S5 收尾一）。
- 报告：`docs/records/2026-10-20-w8-report.md`。
- 汇总给主会话：每片结论、门禁数字、未验证项、需要用户提供的东西（证书/渠道）。
