# Wave 8 S1 安装器实跑与首启记录

- 工作树：`E:\project\code\Photography\desktop-finish-A`
- 分支：`feat/w8-a-finish`（基线 `8ff7b70`）
- 日期：2026-10-20
- 被测产物：`apps/desktop/release/摄影建站工具-0.0.0-x64.exe`（Wave 7 构建，未签名；S1 时尚无 S3 托盘改动）
  - 大小：118,819,027 字节
  - SHA-256：`6885813a0c38acc3c26a5ea62b71b1b0c72df348cb5b2a34d0e644e13433af78`
- 环境：Windows 10.0.26300 x64；安装器按用户安装（`perMachine: false`）；安装目录放在 `%TEMP%`，不碰真实 `%APPDATA%` 最近项目。

## 1. 静默安装

命令（Node `spawnSync`，避免 Git Bash 的 MSYS 路径转换）：

```js
spawnSync(installer, ['/S', `/D=${installDir}`], { timeout: 300_000 })
```

| 轮次 | 安装目录 | 退出码 | 耗时 | 证据 |
| --- | --- | --- | --- | --- |
| 1 | `%TEMP%\psb-install-2249\app` | 0 | 12,271 ms（控制台，未落盘） | 后续首启与运行验证用 |
| 2 | `%TEMP%\psb-install-r2\app` | 0 | 9,820 ms | `tests/.tmp/w8-s1/install2.json` |
| 3 | `%TEMP%\psb-install-r3\app` | 0 | 9,515 ms | `tests/.tmp/w8-s1/install3.json` |

第 2、3 轮 `stderr`/`stdout` 均为空。

安装副作用（第 3 轮实测，卸载前）：

| 项 | 结果 |
| --- | --- |
| 安装目录 | 212 个文件 / 411,416,808 字节 |
| 开始菜单快捷方式 | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\摄影建站工具.lnk`，2,522 字节 |
| 桌面快捷方式 | `E:\desktop\摄影建站工具.lnk`，2,410 字节（本机桌面被重定向到 `E:\desktop`，默认的 `%USERPROFILE%\Desktop` 为空） |
| 公共桌面快捷方式 | 无 |
| 注册表 | `HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\a1fd0617-4c14-5fe1-b1fc-4d71c455247b`，`DisplayName = 摄影建站工具 0.0.0`，`DisplayVersion = 0.0.0`，`UninstallString` 指向安装目录内的卸载器 |

第一次尝试时用 Git Bash 直接调安装器，`/S` 被 MSYS 当成路径改写，结果启动了交互式向导并挂起 191 秒；改为 Node `spawnSync` 后才得到上述静默安装结果。

## 2. 首次启动与目录选择器

干净用户数据目录（`%TEMP%\psb-install-2249\userdata-first`），不带 `--project` 启动：

- 文件夹选择器出现，窗口类 `#32770`，标题「选择项目文件夹」。
- 选择一个没有 `project.json` 的文件夹（`E:\fzpfile\download`）后，壳弹出错误：「不是项目根 / 所选文件夹缺 project.json（剩 2 次机会）：E:\fzpfile\download」。这证明选择器确实被调用、项目根校验生效。
- 错误对话框截图：`tests/.tmp/w8-s1/error.png`；UIA 文本：`tests/.tmp/w8-s1/error-uia.txt`。

自动选择 `tests/fixtures/typical` 没有做成，过程和原因如下：

1. 第一路用全局 `SendKeys`（`Ctrl+L` + 路径 + 回车）。期间用户切到别的窗口继续输入，注入的按键落到了用户窗口；立即停止所有全局键鼠注入，没有继续用这条路。
2. 第二路改为只对本进程对话框发消息：`SetWindowText` 写文件名编辑框（控件 ID 1152）后 `BM_CLICK` 选择按钮（ID 1）。结果选中了对话框当前目录 `E:\fzpfile\download`，没有导航到目标路径。
3. 第三路查 UIA：`1152`、`1`、`1001`（地址栏）都暴露为 `ControlType.Pane`，没有 `ValuePattern` / `InvokePattern`；现代文件夹选择器也不提供可用的程序化导航入口。

**结论（TODO）**：安装版首启的选择器「出现 + 校验」已验证；「在原生选择器中自动选中夹具目录」未自动化。后续运行验证改用 `--project`。这条路要闭环，需要主会话决定是否接受测试专用的对话框桩（S2 的 `_electron` e2e 可以 `dialog.showOpenDialog` 桩）或人工点选截图。

另外记录一个探针坑：用 `spawn(..., { windowsHide: true })` 启动 Electron 时，`STARTF_USESHOWWINDOW=SW_HIDE` 会让 Electron 首次 `ShowWindow` 忽略参数，窗口渲染完成但永远不可见（实测 12 秒后 `IsWindowVisible=false`，UI 正文已可读）。应用本身没问题；自动化启动时不要加 `windowsHide`。

## 3. 安装版运行验证（`--project`）

命令要点：

```text
<安装目录>\摄影建站工具.exe \
  --user-data-dir "%TEMP%\psb-install-2249\userdata" \
  --project "%TEMP%\psb-install-2249\project" \
  --remote-debugging-port <随机空闲端口>
```

项目目录是 `tests/fixtures/typical` 的副本，启动前删掉 `.studio`。证据在 `tests/.tmp/w8-s1/runtime.json`：

| 检查 | 结果 |
| --- | --- |
| 会话文件 | 出现；内核 pid 46,744，端口 54,496，令牌长度 48（令牌本身未落盘） |
| 窗口 | 可见 `true`；标题「摄影建站工具 · Studio」；URL `http://127.0.0.1:54496/` |
| `/api/health` | 无令牌 401；带令牌 200，`ok=true` |
| `/api/state` | 200；计数 pages 4 / works 5 / collections 2 / assets 11 |
| `POST /api/build` | 202；taskId `01M5BF6W0B3KM2EXMP5W5GBW9F` |
| 预览 | `GET /api/preview/zh-CN/` 200，506 ms；`.preview/zh-CN/index.html` 存在 |
| 关窗 | 只对本进程主窗口发 `WM_CLOSE`；壳退出、内核退出、端口关闭，均验证为 `true` |

第一次运行超时 60 秒，原因是在等 `session.json` 时把 `session.pid` 当成壳进程；实际它是壳 spawn 的内核子进程。改成只校验 `{ token, port, pid, startedAt }` 形状并放宽到 90 秒后通过。第二次运行还发现窗口不可见，根因是上一节的 `windowsHide`，去掉后窗口可见。

## 4. 静默卸载与残留

卸载命令（Node `spawnSync`）：`<安装目录>\Uninstall 摄影建站工具.exe /S`。

| 轮次 | 退出码 | 耗时 | 安装目录 | 开始菜单 | 桌面 | 注册表 |
| --- | --- | --- | --- | --- | --- | --- |
| 第 3 轮（r3） | 0 | 810 ms | 已删除 | 已删除 | `E:\desktop\摄影建站工具.lnk` 已删除 | 键已删除 |
| 第 1 轮（2249） | 0 | 825 ms | 已删除 | 已删除 | 未单独复查（当时查错路径） | 卸载前查询口径有误，见下 |

第 1 轮卸载后保留：

- 用户数据（`%TEMP%\psb-install-2249\userdata`）：79 个文件 / 15,656,886 字节。
- 项目目录（`%TEMP%\psb-install-2249\project`）：48 个文件 / 162,225 字节；`.studio\session.json` 仍在，但其中内核 pid 已不在运行。
- 卸载器不删除用户数据与项目目录；本次没有把它判为缺陷，是否需要「卸载时询问是否删除用户数据」留给 S4/S5 决策。

残留清单（全部在仓库外或 `tests/.tmp/`，不污染工作树）：

- `%TEMP%\psb-install-2249\{project,userdata,userdata-first,picked-project}`（测试数据，保留作证据）。
- `%TEMP%\psb-install-r2`、`%TEMP%\psb-install-r3`（空目录）。
- `tests/.tmp/w8-s1/*`（探针脚本与 JSON，已被 `.gitignore` 覆盖）。
- 注册表与快捷方式：无残留。

查询口径修正：第 1 轮卸载时用 `HKCU\...`（缺冒号）做 `Test-Path`，PowerShell 当成相对路径，误报「不存在」；第 3 轮改用 `HKCU:\...` 后，卸载前得到完整的注册表项、卸载后确认删除。

## 5. 结论

**PASS**：静默安装、快捷方式与注册表写入、安装版启动、窗口标题、项目自动打开、健康检查、构建任务、预览、关窗退出、静默卸载与安装痕迹清理。

**TODO / 待拍板**：

1. 原生目录选择器自动选中夹具目录未完成（S2 可用对话框桩覆盖；安装版需人工点选补齐截图）。
2. 卸载是否提供「同时删除用户数据」选项，属于产品决策，S4/S5 再定。
3. 本记录基于 S3 之前的产物；S3 完成后需要重新打包并在最终产物上复跑安装/首启/卸载。
