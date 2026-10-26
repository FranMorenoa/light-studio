---
title: 发布验收单（桌面安装包）
summary: 桌面安装包的自动化验收证据与人工待办清单——版本化产物、清单哈希、冒烟、静默安装/卸载；SmartScreen、托盘菜单、系统通知等只能人工确认的项不写 PASS
status: living
updated: 2026-10-26
sources:
  - docs/dev/wave10-brief.md
  - docs/dev/release.md
  - docs/records/2026-10-20-w8-install-log.md
  - docs/adr/0029-desktop-packaging.md
  - docs/adr/0030-desktop-signing-and-update-proposal.md
  - apps/desktop/electron-builder.yml
  - apps/desktop/scripts/release-manifest.mjs
  - apps/desktop/scripts/smoke-packaged.mjs
---

# 发布验收单（桌面安装包）

> 本单只回答「这一版安装包能不能交给人用」。**自动化证据**来自本机实跑，数字与哈希必须能在产物清单和 `tests/.tmp/w10-s3/*.json` 里对上；**人工待办**是当前自动化够不到的项（Windows 安全提示、托盘与通知的真实 UI、原生对话框），在人工逐项勾选前一律不算 PASS。产物结构与撤回语义在 `docs/specs/build-output.md`，打包与签名的边界在 `ADR-0029` / `ADR-0030`。

## 1. 被测版本

| 项 | 值 |
| --- | --- |
| releaseId | `0.0.0-0e0392e` |
| 版本 | `0.0.0` |
| 完整 commit | `0e0392ec4f30e69b68f79d867ae4caf003cc794e` |
| 构建时间 | 2026-10-20T05:03:23.819Z |
| 平台 / 架构 | win32 / x64 |
| 工具链 | Node v24.11.1 / pnpm 12.14.0 / electron-builder 26.15.3 |
| 构建耗时 | 63,369 ms（`PSB_ELECTRON_DIST` 指向本机 Electron 解压目录，见 §5） |

产物清单（`<releaseDir>/manifest.json` 与 `pnpm package` stdout 同源）：

| 产物 | 文件 | 字节数 | SHA-256 | 签名 |
| --- | --- | ---: | --- | --- |
| NSIS 安装包 | `摄影建站工具-0.0.0-x64.exe` | 118,859,554 | `821cff84e7975bd23cb6aa9e3e178aace97e8d6640ff0aaf785666fd6d438343` | `NotSigned` |
| Portable 安装包 | `摄影建站工具-0.0.0-x64-portable.exe` | 118,603,692 | `703039a64f8b2e5679afeea6336d5676202e0a939ee1419ef740cd2e3b55922d` | `NotSigned` |
| 免安装主程序 | `win-unpacked/摄影建站工具.exe` | 247,199,744 | `534c28b80c357c253217f20b6ad955ed32f000cb8a07fe939119acf46ea51cb7` | `NotSigned` |

签名状态来自 `Get-AuthenticodeSignature` 实测；拿不到或返回其它状态时清单写 `unknown`，不推测。

> 本版产物构建于 `0e0392e`；从该提交到汇流（`fef949e`）之间只有 `docs/` 提交，运行时产物无需按汇流提交重打。终产物已留存到主工作树 `apps/desktop/release/0.0.0-0e0392e/`（gitignored），§3 的人工项可直接用该目录里的安装包与 `win-unpacked` 复验。

## 2. 自动化证据（2026-10-20 实跑）

### 2.1 免安装产物冒烟

命令：`PSB_SMOKE_DIR=<releaseDir>/win-unpacked pnpm --filter @psb/desktop smoke:packaged`

| 检查 | 结果 |
| --- | --- |
| 判定 | **PASS**（1,909 ms） |
| 会话 | pid 66,364，端口 63,378，令牌 48 字符 |
| 健康检查 | 无令牌 `/api/health` 401（预期）、带令牌 200、界面 `/` 200 |

### 2.2 静默安装

安装包：`<releaseDir>/摄影建站工具-0.0.0-x64.exe`；安装目录：`%TEMP%\psb-release-lFI2x1\app`。安装器用 Node `spawnSync(installer, ['/S', '/D=<dir>'])` 调用（Git Bash 会改写 `/S`，不得用 shell 直接跑）。

| 项 | 结果 |
| --- | --- |
| 退出码 / 耗时 | 0 / 11,758 ms |
| stdout / stderr | 均为空 |
| 安装目录 | 213 文件 / 411,493,542 B |
| 开始菜单快捷方式 | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\摄影建站工具.lnk` |
| 桌面快捷方式 | `E:\desktop\摄影建站工具.lnk`（本机桌面重定向；公共桌面无） |
| HKCU 卸载键 | `...\Uninstall\a1fd0617-4c14-5fe1-b1fc-4d71c455247b`，`DisplayName = 摄影建站工具 0.0.0` |

### 2.3 安装目录冒烟与安装版运行

命令：`PSB_SMOKE_DIR=<安装目录> pnpm --filter @psb/desktop smoke:packaged`

| 检查 | 结果 |
| --- | --- |
| 判定 | **PASS**（1,642 ms） |
| 会话 | pid 55,160，端口 64,571，令牌 48 字符 |
| 健康检查 | 无令牌 401、带令牌 200、界面 200 |

另以 `--project` + 隔离 userData 启动安装版一次（验证用户数据落在安装目录之外）：

| 检查 | 结果 |
| --- | --- |
| 会话 | pid 60,660，端口 60,425，令牌 48 字符 |
| 健康检查 | 无令牌 401、带令牌 200、界面 200 |
| 用户数据 | 66 文件 / 13,804,203 B（`%TEMP%\psb-release-lFI2x1\userdata`） |

### 2.4 静默卸载与残留

命令：Node `spawnSync('<安装目录>\Uninstall 摄影建站工具.exe', ['/S'])`；卸载器退出后轮询等待安装目录、快捷方式、注册表三项都清空。

| 项 | 结果 |
| --- | --- |
| 退出码 / 耗时 | 0 / 906 ms |
| 清理收尾 | 6,038 ms 后三项全清（快捷方式与注册表晚于安装目录） |
| 安装目录 | 已删除 |
| 开始菜单 / 桌面 / 公共桌面快捷方式 | 全部已删除 |
| HKCU 卸载键 | 已删除 |
| 用户数据 | 保留：66 文件 / 13,804,203 B（卸载器不删） |
| 项目目录 | 保留：28 文件 / 20,883 B（卸载器不删） |

证据文件：`tests/.tmp/w10-s3/install.json`、`tests/.tmp/w10-s3/uninstall.json`（本机临时目录，已 gitignore）。

## 3. 人工待办（未自动化，勾选前不算 PASS）

| # | 项 | 步骤 | 预期 |
| --- | --- | --- | --- |
| M-01 | SmartScreen（未签名） | 在资源管理器双击 `摄影建站工具-0.0.0-x64.exe` | 出现「Windows 已保护你的电脑」；「更多信息 → 仍要运行」后可进入安装向导。记录是否被拦截、能否继续 |
| M-02 | 安装向导交互 | 双击安装包走完整向导（选择目录 → 安装 → 完成） | 非一键式向导可改目录；完成后开始菜单与桌面快捷方式可用 |
| M-03 | 快捷方式首启 | 双击桌面与开始菜单快捷方式（不带 `--project`） | 无最近项目时出现「选择项目文件夹」；选中项目后开窗，标题「摄影建站工具 · Studio」 |
| M-04 | 原生目录选择器 | 首启选择器选中 `tests/fixtures/typical` 的副本；再启动一次取消 | 选中后正常进入；取消后壳退出，不留后台进程。自动选中未自动化（见 §4） |
| M-05 | 托盘菜单 | 关窗收进托盘 → 右键托盘图标 | 菜单为「显示窗口 / 打开最近项目（子菜单）/ 退出」；逐项可点，「退出」后进程结束 |
| M-06 | 托盘唤回 | 窗口收进托盘后单击托盘图标；再启动第二个实例 | 单击恢复并聚焦；第二实例唤回已有窗口而非新开 |
| M-07 | 构建完成通知 | 窗口收进托盘后在 Studio 触发构建，等任务完成；先点弹出期 toast（约 5 秒内），再等几秒从通知中心点同一条 | 出现标题「构建完成」、正文「预览已更新，点击回到 Studio。」的系统通知；两种点击都恢复窗口。**Round 37（D-166）起通知走协议激活（`psb-studio://`），electron#49002：旧产物只有弹出期点击有效，通知中心点击无效——本项必须用 `1e6fd85` 之后的产物复测**。✅ **已复测通过（2026-10-20，站长人工，产物 `0.0.0-8d38d33`）** |
| M-08 | Portable 首次运行 | 双击 `摄影建站工具-0.0.0-x64-portable.exe` | 解包后进入项目选择；无安装目录、快捷方式与注册表写入；托盘与通知行为与安装版一致 |
| M-09 | 交互式卸载（不勾选） | 设置 → 应用 → 摄影建站工具 → 卸载（不用 `/S`）；卸载向导出现「同时删除用户数据」复选框（`scripts/nsis-uninstall.nsh`，默认**不勾**），保持不勾选走完 | 卸载向导正常完成；安装目录与快捷方式移除；`%APPDATA%\@psb` 壳私有数据保留、项目目录保留 |
| M-10 | 交互式卸载（勾选删除用户数据） | 再安装一次 → 交互式卸载，勾选「同时删除用户数据」走完 | `%APPDATA%\@psb` 目录消失（含其下任何作用域子目录）；项目目录与项目外文件完好；不勾选复选框（M-09 路径）永远不触发删除 |

## 4. 待拍板

1. **卸载「同时删除用户数据」选项**：站长已拍板要做（2026-10-20）→ **实现已落（波次 3 S1，2026-10-26）**：`electron-builder.yml` nsis 段 `include: scripts/nsis-uninstall.nsh`，复选框默认不勾，删除面只有 `%APPDATA%\@psb`，不碰项目目录；静默卸载（`/S`）不出现该页、不删数据。人工验收按 §3 M-09 / M-10 走，勾选前不算 PASS。
2. **签名**：站长已拍板暂不办理（2026-10-20），以未签名状态分发；公开分发启动前再议证书类型与预算（记录在 `ADR-0030` §9）。
3. **自动更新托管**：站长已定阿里云 OSS（2026-10-20）；账号与存储桶未建，实现暂不启动（记录在 `ADR-0030` §9）。
4. **原生选择器的自动化方式**：安装版选择器无法程序化导航（Wave 8 结论），需在「测试专用对话框桩」与「人工截图」之间选一种，才可能把 M-04 转成自动证据。

## 5. 复跑方法

```bash
# 1. 打包（输出 release/<version>-<shortSha>；可用 PSB_RELEASE_ID 覆盖目录名）
pnpm package

# 2. 免安装产物冒烟
PSB_SMOKE_DIR=apps/desktop/release/<releaseId>/win-unpacked pnpm --filter @psb/desktop smoke:packaged

# 3. 静默安装（必须用 Node spawnSync，参数 '/S' 与 '/D=<dir>'）
node -e "const{spawnSync}=require('node:child_process');const r=spawnSync(process.argv[1],['/S','/D='+process.argv[2]],{stdio:'inherit'});process.exit(r.status??1)" "<安装包>" "<临时安装目录>"

# 4. 安装目录冒烟
PSB_SMOKE_DIR="<临时安装目录>" pnpm --filter @psb/desktop smoke:packaged

# 5. 静默卸载并等待清理
node -e "const{spawnSync}=require('node:child_process');const r=spawnSync(process.argv[1],['/S'],{stdio:'inherit'});process.exit(r.status??1)" "<临时安装目录>/Uninstall 摄影建站工具.exe"
```

> 本机打包如遇 `EPERM: rename 'win-unpacked.tmp' -> 'win-unpacked'`，是宿主进程锁住 Electron 的 `default_app.asar` 导致（Wave 8 / Wave 10 均出现）。可把 Electron 解压目录通过 `PSB_ELECTRON_DIST` 传给 `pnpm package` 绕过解压重命名；默认不设，标准机器行为不变。
