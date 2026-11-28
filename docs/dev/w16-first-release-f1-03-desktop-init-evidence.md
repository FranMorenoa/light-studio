---
title: W16 F1-B 第三批首片：桌面直接新建 v2 站点 证据与对账
summary: 桌面启动页「新建/打开」、与源码共用 runInit、真实 Git 首提交、同站编辑重开与五类失败保护的实现落点、原始日志索引、门禁退出码与未覆盖项；随包 Git 按阻断记录，只做进程 PATH 隔离
status: living
updated: 2026-11-22
sources:
  - docs/adr/0088-w16-f1b-desktop-single-site-init.md
  - docs/dev/w16-first-release-f1b-new-site-brief.md
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/00-start/state.txt
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/01-first-failure/current-first-launch.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/01-first-failure/default-init-refusal.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/01-first-failure/no-git-mid-init.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/02-dev-e2e/attempt4.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/02-dev-e2e/shell-regression.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/03-packaged/packaged-e2e-attempt1.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/03-packaged/packaged-site-git-audit.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/03-unit/unit-create-project.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/pnpm-check.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/dev-e2e-final.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/packaged-e2e-final.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/shell-e2e-final.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/diff-check.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/07-parity/parity.log
---

# W16 F1-B 第三批首片：桌面直接新建 v2 站点 证据与对账

## 1. 结论与边界

本片交付：Windows 桌面首启「新建站点／打开站点」、选空目录直接创建 v2 站并进入编辑器、单站编辑保存与关闭后同站重开、五类失败保护，以及桌面与源码共用同一初始化的格式对照。决策登记在 [ADR-0088 / D-245～D-248](../adr/0088-w16-f1b-desktop-single-site-init.md)。

不在本片：双站切换、外部 AI 实际接手、旧版清退、生产素材/风格准入、签名、自动更新、发布。候选未暂存、未提交、未合并、未推送、未登记生产、未发布；F1-B 未关闭。

## 2. 基线与开工前像

- 工作树：`E:\project\code\Photography\w16-first-release-f1-03-desktop-init`；HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`（分离 HEAD，未切分支）。
- 开工状态：普通 700、展开 4417、暂存 0、删除 0，另有 385 份忽略但保留的封存证据；见 [state.txt](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/00-start/state.txt) 与同目录 `status-porcelain.txt`、`inherited.sha256.txt`（4802 条）。
- 开工门禁：`pnpm check` 仅 1 个既存失败（`tests/unit/media/local-photo-manifest.test.ts` 期望未构建的 `dist/zh-CN/index.html`），退出码 1；与收工时唯一失败一致（见 §6）。

## 3. 首败与继承回归

1. **桌面没有新建入口**：基线 `boot()` 只解析 `--project` → 最近项目 → 原生选择器；无项目直接退出。开工探针记录空窗口列表：[current-first-launch.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/01-first-failure/current-first-launch.log)。
2. **默认风格库不可建站**：仓库唯一风格族未过准入，默认 `psb init` 退出 4、`approved=0`，见 [default-init-refusal.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/01-first-failure/default-init-refusal.log)。本片所有真实建站都用受控夹具，生产登记零改动。
3. **无 Git 时初始化失败**：受控风格下把 PATH 置空，`runInit` 在建骨架后于 `git init` 退出 4、目录回滚为空，见 [no-git-mid-init.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/01-first-failure/no-git-mid-init.log)。
4. **继承回归（Electron 44）**：开发态经 `electron.exe <appDir>` 启动时 `app.isPackaged` 误报 `true`，壳把开发态分流到安装包路径，首轮 dev e2e 超时且启动页报「安装包缺少初始化内核」。修复为 `app.isPackaged && process.defaultApp !== true`（`isPackagedRuntime()`）后，基线壳 e2e 8 条恢复通过（[shell-regression.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/02-dev-e2e/shell-regression.log)）。

## 4. 实现落点

- 新增 `apps/desktop/src/create-project.ts`：目标分类、初始化命令与环境、信封解析、错误映射、成功复核（v2 + 1 个 Git 提交）、超时/失败清理与残留审计。
- 新增 `apps/desktop/src/launcher-window.ts` 与 `launcher.html/js/css`：启动页，安全配置与主窗口一致。
- 修改 `apps/desktop/src/main.ts`：启动页条件、`startSession` 失败抛错、`psb:site:create` / `psb:site:open`、`isPackagedRuntime()`。
- 修改 `apps/desktop/src/preload.cjs`、`apps/desktop/scripts/sync-preload.mjs`：桥接与产物复制。
- 修改 `apps/studio/scripts/kernel-entry.mjs`：安装包内核 `--init-mode`，静态引入 `@psb/skill-cli` 的 `main, systemDeps`。
- 测试：`tests/unit/desktop/create-project.test.ts`、`tests/e2e/desktop-new-site.spec.ts`、`tests/e2e/desktop-new-site.packaged.spec.ts`；`playwright.desktop.config.ts` 扩到新 spec。
- 零改动：冻结规格、`packages/*`、`apps/studio` 业务代码、构建/预览/导出链；零新增诊断 code、零新增公开 CLI 命令。

## 5. 验证矩阵（原始日志与退出码）

| 项 | 结果 | 证据 |
| --- | --- | --- |
| 定向单测 | 17 passed，退出 0 | [unit-create-project.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/03-unit/unit-create-project.log) / `unit-create-project.exit.txt` |
| 开发态首启新建 → 编辑保存 → 关闭 → 最近项目重开 | 1 passed | [dev-e2e-final.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/dev-e2e-final.log) / `dev-e2e-final.exit.txt` |
| 开发态失败矩阵：取消 / 非空 / 已有站 / 无风格族 / PATH 无 Git | 1 passed | 同上 |
| 安装包副本（仓外）新建 → 编辑保存 → 关闭 → 重开 | 1 passed | [packaged-e2e-final.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/packaged-e2e-final.log) / `packaged-e2e-final.exit.txt` |
| 安装包失败保护：取消 / 非空 / 已有站 / PATH 无 Git | 1 passed | 同上 |
| 既有桌面壳回归 | 8 passed，退出 0 | [shell-e2e-final.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/shell-e2e-final.log) / `shell-e2e-final.exit.txt` |
| 源码 vs 桌面格式对照 | 零非预期差异，退出 0 | [parity.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/07-parity/parity.log) / `parity.exit.txt` |

格式对照事实（同一受控风格 `rework-controlled`、同名 `parity-site`）：文件 21/22、目录 27/28，非预期差异 0；`SKILL.md` 16/16；`.agents/_shared/version.json` 两侧 sha256 同为 `4a68ac27…943f`；`git ls-files` 集合一致；两侧均恰好 1 个首提交；唯一预期差异是桌面进入编辑器产生的 `.studio/session.json`，被 init 的 `.gitignore` 第 5 行 `.studio/` 忽略。首页 id、页面文件名与提交哈希按设计不同。

安装包侧 Git 与边界（[packaged-site-git-audit.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/03-packaged/packaged-site-git-audit.log)）：`git 2.55.0.windows.5`（`E:\software\develop\envs\Git\cmd\git.exe`）；站点仓库根 = `%TEMP%\psb-f1-03-site-*\`，首提交 1 个；编辑保存后工作区有 1 个未提交页面改动（保存不自动提交，符合产品行为）；release 产物内无 git 可执行文件。

## 6. 门禁

| 门禁 | 结果 | 证据 |
| --- | --- | --- |
| `pnpm check` | 退出 1：3540 passed / 1 failed / 1 skipped；失败与开工基线同为 `tests/unit/media/local-photo-manifest.test.ts`（构建产物未生成），本轮零新增失败（基线 3523 passed，+17 即新增单测） | [pnpm-check.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/pnpm-check.log) / `pnpm-check.exit.txt` |
| `pnpm docs:check` | 见候选报告 §门禁（以最终运行日志为准） | `04-gates/docs-check.log` |
| `git diff --check` | 退出 0，无输出 | [diff-check.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/diff-check.log) |

## 7. 失败保护实测

- 取消：启动页提示「已取消，可以继续选择。」，按钮可用。
- 非空目录：报「不是空的」，用户文件 `keep.txt` 字节不变；目标零写入。
- 已有站点：新建报「已经是站点」，`project.json` 字节不变；「打开站点」可进入。
- 无获准风格：退出 4，目标回滚为空、无 `.lock`、启动页可用。
- 无 Git（进程 PATH 隔离）：报「找不到或无法执行 Git」，目标为空、无 `.lock`、启动页可用。
- 以上在开发态与安装包副本两侧都跑过；安装包侧见 [packaged-e2e-final.log](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init/04-gates/packaged-e2e-final.log)。

## 8. 未覆盖与阻断

1. **无预装 Git 的干净 Windows 未实测**：只做了 Electron 测试进程内的 PATH 隔离；未改系统 PATH、未改 Git 配置、未写注册表。ADR-0082 的「安装版不要求预装 Git」仍待随包 Git 的来源/许可/体积/升级责任与「无 Git 或无身份时」的产品处置拍板（D-248）。
2. **原生目录选择器未人工操作**：自动化用 `PSB_DESKTOP_E2E_PICK_DIR` 替身注入所选路径（`__cancel__` 模拟取消）；之后的校验、初始化、起会话、窗口与 Git 均为生产代码。真实用户机器上的选择器交互仍需人工验收。
3. **SmartScreen/杀软与未签名安装包**：不在本片范围。
4. **双站切换、外部 AI 接手、旧版清退、生产准入、签名、自动更新、发布**：均未做。

## 9. 候选状态与现场对账

- 候选补丁、仓外正反向应用与字节核对见 `09-patches/` 与候选报告（`REPORT.md`）。
- 主工作树 HEAD 仍为 `ef29e085…`，暂存 0、删除 0；继承的 4417 项未清理、未回滚、未覆盖；F1-02 原候选树零改动；生产风格登记零改动。
- 本轮只停自己启动的 Studio/Vite/Electron 进程；未暂存、未提交、未合并、未推送、未发布。

