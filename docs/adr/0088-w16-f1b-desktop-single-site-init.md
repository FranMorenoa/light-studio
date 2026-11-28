---
title: W16 F1-B 桌面首启：新建/打开启动页与共用 v2 初始化
summary: 桌面首启只在没有 --project 且没有有效最近项目时显示「新建站点／打开站点」启动页；新建复用 @psb/skill-cli 的同一 runInit（开发态 scripts/psb.mjs、安装包内核 --init-mode），成功以 v2 + 恰好 1 个 Git 首提交复核，取消/失败留在启动页；随包 Git 未定，本片只做进程 PATH 隔离，不声称无预装 Git 已实测
status: draft
date: 2026-11-22
deciders: 站长（首启入口与 Git 阻断处置）、工程（入口条件、失败保护与证据口径）
sources:
  - docs/dev/w16-first-release-f1b-new-site-brief.md
  - docs/adr/0082-w16-first-release-entry-and-compat-retirement.md
  - docs/adr/0086-w16-f1b-homepage-default-and-succession.md
  - docs/adr/0087-w16-f1b-homepage-takeover-block-guard.md
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/07-parity/parity.log
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init/03-packaged/packaged-e2e-attempt1.log
---

# ADR-0088：W16 F1-B 桌面首启：新建/打开启动页与共用 v2 初始化

## 0. 状态与编号

ADR 末号为 0087、D 末号为 D-244；本 ADR 取 0088，登记 **D-245**（启动页入口条件）、**D-246**（桌面与源码共用同一初始化）、**D-247**（新建失败保护与不做无历史降级）、**D-248**（随包 Git 未定，按阻断记录）。本 ADR 是 F1-B 第三批首片的行为契约，不推翻 ADR-0082 的首发目标，只登记本片已实现与未实现的分界。

本决策不覆盖：双站切换与站间隔离提示、外部 AI 实际接手、旧版路径清退、生产素材/风格准入、签名、自动更新与发布；不新增 CLI 命令、不新增诊断 code、不改冻结规格与构建/预览/导出链。

## 1. 原结论与缺口

ADR-0082 要求「Windows 应用提供新建站点／打开站点，普通用户选空文件夹即建站进编辑器，不克隆源码、不用 GitHub、不要求预装 Git，并保留真实逐站点的本地 Git 历史」。开工基线（`ef29e08`）的缺口：

1. **没有新建入口**：`apps/desktop/src/main.ts` 的 `boot()` 只按 `--project` → 最近项目 → 原生选择器（最多 3 次）解析，选择器只接受已有 `project.json`；没有项目就退出。开发态 `app.isPackaged` 在 Electron 44 经 `electron.exe <appDir>` 启动时误报 `true`，把开发态错误分流到安装包路径，基线壳 e2e 因此超时。
2. **初始化只有源码入口**：`packages/skill-cli` 的 `runInit` 已能写 v2 `project.json`、可编辑首页、16 份站点 Skill + 版本清单与 Git 首提交，但只有 `pnpm psb init`（`scripts/psb.mjs`）可达；安装包内核 `resources/kernel/server.mjs` 只处理 `--project`。
3. **失败不可返回**：`startSession` 内部 `showErrorBox` + `app.quit()`，启动失败无法回到可继续操作的界面。
4. **Git 供应未定**：`packages/git-service` 只 `spawn('git', …)` 走 PATH，仓库与安装包都没有随包 Git，也没有 `isomorphic-git`；首提交还依赖机器级 `user.name/user.email`。

## 2. D-245：启动页只在「无 `--project` 且无有效最近项目」时出现

**结论：`boot()` 先按 `--project` → 最近项目解析；两者都没有才显示启动页（560×460，两个按钮「新建站点」「打开站点」+ 状态区）。`--project` 有效时直接开会话、最近项目有效时自动开会话，都不经过启动页；运行中不提供新建/切站菜单，多站入口留给后续批次。启动页与主窗口同一安全配置（`contextIsolation:true`、`sandbox:true`、`nodeIntegration:false`、同一 preload、拒绝导航与新窗），加载 `dist/launcher.html`。**

- 「新建站点」→ 原生目录选择器 → 目标分类 → 共用初始化 → 起会话 → 主窗口建成后才销毁启动页。
- 「打开站点」→ 选择器 → 校验 `project.json` → 起会话；取消或不合法留在启动页。
- 启动/重启路径（`--project`、菜单打开、最近项目重试）失败仍走「弹框 + 退出」；只有启动页路径把结构化错误留在页面上。
- 修订实现细节：运行环境判定统一为 `app.isPackaged && process.defaultApp !== true`（`isPackagedRuntime()`），修复 Electron 44 + `electron.exe <appDir>` 的误报；这条是继承基线的真实回归修复，不改变安装包行为。

## 3. D-246：桌面与源码共用同一个初始化实现

**结论：壳不复制骨架逻辑，也不 import `packages/*`；新建时 spawn 既有入口——开发态 `process.execPath` 跑 `<repo>/scripts/psb.mjs init --root <abs> [--name <basename>]`（cwd=仓库根，`ELECTRON_RUN_AS_NODE=1`，继承 `PSB_PRODUCTION_STYLE_FAMILIES` 以便受控风格注入），安装包跑 `<resources>/kernel/server.mjs --init-mode init …`（cwd=目标父目录，`INIT_CWD`、`PSB_BUILTIN_TEMPLATES`、`PSB_PRODUCTION_STYLE_FAMILIES` 指向 `resources/`）。两条路最终都调 `@psb/skill-cli` 的 `main` → `runInit`；`--init-mode` 是内核的内部模式（`apps/studio/scripts/kernel-entry.mjs` 静态引入 `main, systemDeps`），不新增依赖、不改变 `--project` 路径与打包布局。**

- 站点名取目标文件夹 basename；盘符根等空 basename 不传 `--name`，交给 `runInit` 的默认名。
- `ELECTRON_RUN_AS_NODE=1` 用 Electron 自带的 Node：用户不需要系统 Node 或 pnpm。
- 格式对照（同一受控风格、同名站点、源码 `pnpm psb init` vs 桌面启动页新建）实测：目录/文件集合、`project.json`（归一首页 id 后）、`.agents/_shared/version.json`、16 份 `SKILL.md`、`git ls-files` 集合与 1 次首提交全部一致；唯一差异是桌面进入编辑器产生的 `.studio/session.json`（被 init 的 `.gitignore` 忽略），首页 id/页面文件名/提交哈希按预期不同。

## 4. D-247：新建失败保护与「不做无历史降级」

**结论：新建目标只接受「缺失」或「空目录」；已有 `project.json` 提示改用「打开站点」，非空目录在 spawn 之前拒绝、一个字节都不写。成功条件不是退出码 0，而是写后复核：`project.json.schemaVersion===2`、`.git/HEAD` 指向真实 ref、`git rev-list --count HEAD===1`；退出码 0 但信封丢失时仍走复核，通过才认成功。任何失败都不得以「无 Git 历史的骨架」冒充成功；取消/失败/超时都回到启动页，按钮恢复可用。**

- 超时（180 s）：先 `killTree`，只删除 pid 匹配本轮子进程的 `.lock`，并按启动前形态（缺失/空）清回；不删用户原有文件。
- 普通失败：信任 `runInit` 自身的空目录回滚；桌面只复核目标为空/缺失、无残留 `.lock`，不重复清理。
- 创建成功但编辑器启动失败：保留已建成的合法站点，提示用「打开站点」重试，不删除站点。
- 错误按 `errorKind`/`reason`/`stderrTail` 映射为稳定 code + 中文消息（非空、已有站点、无获准风格、找不到 Git、权限、磁盘、锁、版本、schema、内部错误、信封缺失、复核失败）。

## 5. D-248：随包 Git 未定，本片按阻断记录

**结论：本片不实现随包 Git，也不引入 `isomorphic-git`；首提交继续使用 PATH 上的系统 Git 与机器级 `user.name/user.email`。验证只做「进程 PATH 隔离」：在测试进程内把 PATH 置空，证明壳在找不到 Git 时按 `git-unavailable` 失败、目标回滚为空、无 `.lock`、启动页可用。不得据此声称「无预装 Git 的干净 Windows 已实测通过」——那是 ADR-0082 的验收条件，仍待主对话在随包 Git 的来源/许可/产品取舍上拍板后另行验证。**

- 未改系统级 PATH、未改任何 Git 配置、未写 HKCU/HKLM；测试只在 Electron 测试进程内改 `process.env.PATH`。
- 安装包测试产物只做内部候选：复制 `win-unpacked` 到仓库外临时目录，只向副本的 `resources/style-families` 注入受控风格族；生产登记与仓库内的风格库零改动。
- 阻断点：随包 Git 的二进制来源与许可、体积、升级责任、以及「机器未装 Git / 未配置 user.name」时的产品处置（内置身份、提示配置、还是随包 Git）均未拍板。

## 6. 影响与下游

- 新增 `apps/desktop/src/create-project.ts`、`launcher-window.ts`、`launcher.html/js/css`、`tests/unit/desktop/create-project.test.ts`、`tests/e2e/desktop-new-site.spec.ts`、`tests/e2e/desktop-new-site.packaged.spec.ts`。
- 修改 `apps/desktop/src/main.ts`、`preload.cjs`、`apps/desktop/scripts/sync-preload.mjs`、`apps/studio/scripts/kernel-entry.mjs`、`playwright.desktop.config.ts`。
- 冻结规格、`packages/*`、`apps/studio` 业务代码、构建/预览/导出链零改动；零新增诊断 code、零新增公开 CLI 命令（`--init-mode` 只在安装包内核内部使用）。
- 既有 `--project`、最近项目自动打开、菜单「打开站点」、Studio 内导入/编辑/构建/导出不回归（壳 e2e 8 条恢复通过）。

## 7. 边界与未覆盖

- 未做：双站切换、外部 AI 实际接手、旧版路径清退、生产素材/风格准入、签名、自动更新、发布。
- 未验证：无预装 Git 的干净 Windows、真实用户机器上的原生目录选择器（自动化用受控替身注入所选路径，之后的校验/初始化/起会话全是生产代码）、安装包在真实用户账户下的 SmartScreen/杀软行为。
- 候选状态：未暂存、未提交、未合并、未推送、未登记生产、未发布；F1-B 整体验收与 S7/W16 关闭不由本 ADR 改变。
