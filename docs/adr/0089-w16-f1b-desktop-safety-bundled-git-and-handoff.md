---
title: W16 F1-B 第三批首片返修：桌面安全建站、随包 Git 与同站 AI 接手
summary: 修复桌面超时清理与 init 取锁竞态两条误删路径；Windows 安装版随包 MinGit 2.55.0.5 作为应用私有运行时（固定来源、SHA-256、许可与升级口径），提交身份与签名按命令作用域管理；正式命令入口 resources/bin/psb.cmd 在桌面关闭后从站点目录接手，AI 说明由本机生成；接替 ADR-0088 中 D-248 的随包 Git 阻断
status: draft
date: 2026-11-22
deciders: 站长（随包 Git 与命令入口拍板）、工程（清理所有权、环境隔离、身份与证据口径）
sources:
  - docs/dev/w16-first-release-f1b-new-site-brief.md
  - docs/adr/0082-w16-first-release-entry-and-compat-retirement.md
  - docs/adr/0083-w16-first-release-v2-content-create.md
  - docs/adr/0088-w16-f1b-desktop-single-site-init.md
  - docs/specs/skill-commands.md
  - apps/site-runtime/review-assets/w16-f1-03-desktop-init-repair/REPORT.md
---

# ADR-0089：W16 F1-B 第三批首片返修：桌面安全建站、随包 Git 与同站 AI 接手

## 0. 状态与编号

ADR 末号为 0088、D 末号为 D-248；本 ADR 取 0089，登记 **D-249**（桌面超时清理的退出确认与所有权证明）、**D-250**（init 取锁失败零回滚与可证明所有权的失败清理）、**D-251**（随包 MinGit 作为应用私有运行时）、**D-252**（提交身份与签名边界）、**D-253**（正式命令入口与 AI 协作说明）。

**接替关系**：D-251 接替 ADR-0088 的 D-248「随包 Git 未定，按阻断记录」；D-249 收紧 D-247 中超时分支的清理口径（原结论「先 `killTree`，再按 pid 删锁并按启动前形态清回」不再成立）。D-248 与 ADR-0088 的其他决议、旧报告、首败与封存材料原样保留。

**r90 追加**：D-254（init 回滚必须在写锁内，且 `.git` 删除需要所有权证明）、D-255（超时清理以整棵写进程树消失为确认条件）。两条分别收紧 D-250 与 D-249，不改变其余决议。

**r91 追加**：D-256（init 回滚改用内容证据认领首提交产物，路径名不再算所有权）、D-257（孤儿写进程按站点根命令行线索归属，确认失败不得误杀无关进程）。两条分别再收紧 D-254 与 D-255，不改变其余决议。

**r92 追加**：D-258（首提交用临时索引只提交本轮路径，真实索引与外部暂存全程不动）、D-259（孤儿按写运行时映像归属；命令行无站点路径的 node 后代不得当作已停止）。两条分别再收紧 D-256 与 D-257，不改变其余决议。

**r93 追加**：D-260（初始化整棵写进程树圈进 Windows 作业对象，「确认停止」改问系统；进程表与映像名名单整体撤销）、D-261（首提交先进一次性候选目录，核对候选树通过才更新 HEAD）、D-262（真实索引对齐改「持锁校验 → 影子索引 → 原子安装」，撤销 `git reset`）。三条分别接替 D-259、D-258 与 D-258 的收尾步骤，不改变其余决议。

本 ADR 不覆盖：多站切换、旧格式清退、正式风格准入（F2）、签名、自动更新、生产登记与发布；不新增 CLI 命令、不新增诊断 code、不改冻结规格字段。

## 1. 原结论与缺口

1. **超时清理可能误删**：`cleanupAfterTimeout` 在 `killTree` 发出的终止请求后即按目录形态清理；终止请求不等于写进程已退出，也不证明目录里的文件/锁属于本轮初始化。真实复现中，超时窗口内另一写入者放入的文件与外部 `.lock` 会被清掉。
2. **init 取锁失败会回滚他人文件**：`runInit` 在空目录预检与取锁之间可能遇到另一写入者；返回 `locked` 后旧实现仍走回滚，删掉他人刚写的文件与锁。
3. **Git 供应未定**：安装包没有随包 Git，首提交依赖机器级 `git` 与 `user.name/user.email`；ADR-0088 将该项记为 D-248 阻断，未实测无预装 Git 的干净 Windows。
4. **没有站点目录级的正式命令入口**：桌面与 Studio 关闭后，用户自己的 AI 或终端无法从站点目录沿用同一套检查、写锁与正式历史规则。

## 2. D-249：超时清理必须先确认写进程退出，再证明对象归属

- 终止改为 `terminateTreeAndWait(child, 10s)`：先挂 `close` 监听再 `killTree`，与超时竞速；**无法确认退出**（无 pid、等待超时）→ 返回 `timeout-unconfirmed`，零删除、保留现场并提示手动检查目标目录与 `.lock`。
- 确认退出后才进入清理，且每一步都要能证明归属：
  - `.lock`：仅当 `pid` 等于本轮子进程、`host` 等于本机、`startedAt` 落在本轮 spawn 时间附近（±5 s）时才释放；否则记为 `foreign`，原样保留。
  - 目录：启动前缺失且现在为空 → `rmdir`；启动前为空且现在仍为空 → 不动；非空 → 保留并跑成功复核探针，只在确认已是合法 v2 站点时按成功处理，否则保留并给准确提示。
- 桌面 spawn 初始化子进程时净化外部 Git 定位变量（`GIT_DIR`、`GIT_WORK_TREE`、`GIT_INDEX_FILE`、`GIT_OBJECT_DIRECTORY`、`GIT_ALTERNATE_OBJECT_DIRECTORIES`、`GIT_COMMON_DIR`、`GIT_NAMESPACE`、`GIT_PREFIX`、`GIT_CEILING_DIRECTORIES`、`GIT_DISCOVERY_ACROSS_FILESYSTEM`、`GIT_AUTHOR_*`、`GIT_COMMITTER_*`），防止用户环境把站点提交写进别的仓库。
- 成功复核同时要求 `project.json.schemaVersion === 2`、`.git/HEAD` 指向真实 ref、`git rev-list --count HEAD === 1`；随包 Git 不可用时复核明确失败，不把无历史骨架当成功。
- **r90 收紧（D-255）**：`terminateTreeAndWait` 的 `close` 只是首层退出；detached 后代可能继续写盘。确认条件改为整棵进程树消失。

## 3. D-250：取锁失败零回滚；失败清理只收回可证明属于本轮的对象

- `runInit` 取锁失败（`locked`）后**不回滚**：不删文件、不删 `.lock`、不删目录。
- 持锁后的空目录复检忽略本轮刚写的 `.lock`；发现文件/非空即 `InitAbort`，外层直接按失败返回，不触发回滚。
- 独立失败才允许清理，且只清本轮可证明拥有的对象：逐文件 SHA-256 复核后才删除（被替换则保留）、`.git` 仅在本轮创建时删除、`PROJECT_LAYOUT` 目录与 `.agents` 目录按深度倒序仅 `rmdir` 空目录、根目录仅在本轮开始前缺失时 `rmdir`。
- 正常入口验证：他人持锁时退出 3、`deleted: []`、文件与锁字节原样；独占失败（如随包 Git 缺失）时收回本轮写入的 `project.json`、首页、Skill 文件、空目录、`.git` 与 `.lock`，不留半成品。
- **r90 收紧（D-254）**：回滚移进写锁；`.git` 仅在「目录身份未变 + `git init` 快照逐字节未变 + 新增内容全是本次提交产物」时删除。

## 4. D-251：随包 MinGit 作为应用私有运行时

- **来源与锁定**：Git for Windows release `v2.55.0.windows.5` 的 `MinGit-2.55.0.5-64-bit.zip`（38,989,688 字节，SHA-256 `56d7b226b7693196cfc71fef26568f536c4a021ab6c37ff2db4287bed908e96e`），清单在 `apps/desktop/vendor/mingit.json`，下载/校验/解压在 `apps/desktop/scripts/fetch-git.mjs`，打包脚本 `package` / `package:dir` 先跑 `fetch-git`，构建产物 `build/git` 不入库；支持 `PSB_MINGIT_ZIP` 指向仓外离线包。解压用系统自带 `tar.exe`，并对 `LICENSE.txt` 与 `cmd/git.exe` 做在场断言。
- **许可与声明**：MinGit 以 GPL-2.0-only 分发，包内许可文件实际为 `LICENSE.txt`（不是计划初稿写的 `COPYING`），依赖许可在 `mingw64/share/licenses/`；`THIRD-PARTY-NOTICES.txt` 记录组件、版本、来源、字节数、SHA-256、许可位置与未修改说明，随 `resources/git` 一起安装。
- **解析与隔离**：桌面、内核与正式入口统一先看 `PSB_GIT_EXECUTABLE`（必须是存在的文件），打包态回退到 `resources/git/cmd/git.exe`，开发态才回退到 PATH 上的 `git`；**不因用户后来安装系统 Git 而切换**、不修改系统 `PATH`、不改用户 Git 配置或其他仓库。`runGit` 使用 `extendEnv:false`，删除外部 `GIT_*` 定位变量并设 `GIT_TERMINAL_PROMPT=0`，保留用户的 `GIT_CONFIG_GLOBAL`/`GIT_CONFIG_SYSTEM`。
- **缺失即失败**：随包 Git 缺失或不可执行时，init 按 `env` 失败并在信封里带上「随包 Git 不可用：<路径>」，桌面映射为「安装包自带的 Git 组件不可用（随包 Git 缺失或无法执行），站点未建成。请重新安装应用。」，目标目录零残留。
- **升级维护**：升级只改 `apps/desktop/vendor/mingit.json` 的版本/字节/SHA-256 与 notices，跑 `fetch-git` 后重打包；禁止在 `build/git` 上手改文件。安装包断言 `git.exe`、`LICENSE.txt`、`THIRD-PARTY-NOTICES.txt`、`kernel/server.mjs`、`ui/index.html`、`bin/psb.cmd` 六项必需资源。

## 5. D-252：提交身份按命令作用域，应用提交不依赖用户签名环境

- 首笔提交（`runInit`）显式使用应用身份 `PSB 摄影建站工具 <psb@localhost>`，用户无须先配置 Git 作者。
- 后续正式记录：用户同时配置了 `user.name` 与 `user.email` 时沿用用户身份，否则回退应用身份；两种身份都用 `git -c` 只作用于该条命令，不写仓库本地配置、不改全局配置。
- 每条应用提交都带 `-c commit.gpgsign=false`：随包 MinGit 不含 `ssh-keygen`，用户全局开启 SSH 签名时提交会失败；该参数只禁用这一条命令的签名，不修改用户配置。此条由打包态首败（`cannot spawn ssh-keygen`）触发。
- 每个站点拥有标准 `.git` 与独立本地历史；首次建站恰有一笔首提交。用户以后安装系统 Git，打开同一目录即可读到原有提交，无需重建仓库或迁移历史。

## 6. D-253：正式命令入口与 AI 协作说明

- 安装包提供 `resources/bin/psb.cmd`：`ELECTRON_RUN_AS_NODE=1` 调 `resources/kernel/server.mjs --cli-mode`，由内核 `ensureBundledGit()` 注入随包 Git 与模板/风格族路径；支持 `--root <站点根>`，复用既有 check、写锁与正式历史规则，不另造历史库、不提供通用 Git 透传。
- `psb.cmd` 必须 CRLF、纯 ASCII：cmd 按 OEM 代码页读批处理，UTF-8 中文注释在管道输出下会被切碎并当成命令执行（首败 `'核' is not recognized`）；应用 exe 名可能是中文，用通配符解析而不是把中文写进脚本。`.gitattributes` 为 `*.cmd` / `*.bat` 固定 `eol=crlf`。
- 桌面设置页提供可复制的「AI 协作」说明，内容含当前站点绝对目录、完整命令示例、退出码 3 / `errorKind "locked"` 的冲突处置；说明只在本机内存生成，不写入站点；随站点交付的 Skill 与版本清单保持可移用，不含机器绝对路径。
- 本轮实链：外部进程 `psb.cmd check` → `content collection create`（v2 当前开放的受保护编辑，取写锁并提交）→ 随包 Git 两笔历史 → 桌面重开读到同一合集。`link set` 在 v2 站按版本门退出 6，不作为入口示例。

## 7. D-254：init 回滚在写锁内，`.git` 删除必须有所有权证明

- **顺序**：`writeSkeleton` 的失败回滚移进 `withWriteLock` 回调内，回滚完成后才抛错、才释放锁；锁释放到清理之间的协作写入窗口不再存在。
- **`.git` 快照**：`git init` 成功后立刻记录 `.git` 内每个文件的相对路径、大小与 SHA-256，以及目录身份（`dev` / `ino` / `birthtimeMs`）。拿不到完整快照（含符号链接等无法核对类型）→ 视为没有所有权证明。
- **失败核对**：先比对 `.git` 目录身份；一致才原子重命名为 `.git.psb-rollback-<random>`（同父目录），再逐文件比对快照。只有「快照内文件全部存在且逐字节相同」且「快照外新增路径仅 `index`、`COMMIT_EDITMSG`、`objects/**`」时才 `rm` 隔离目录。`config`、`info/**`、`hooks/**`、`HEAD`、`refs/**`、`logs/**`、`packed-refs`、`index.lock` 或其它未知路径的任何出现/变化都判为外部内容。
- **保留优先**：目录身份不符、快照缺失、内容已变/缺失、出现外部新增、隔离目录删除失败，一律改回 `.git` 并保留；若 `.git` 已被外部重建，绝不覆盖，原目录留在 `.git.psb-rollback-*` 并准确报告。保留原因追加到信封 `stderrTail` 与 stderr，原错误类型不变（`env` / `git-nonzero`，或 `git-commit`）。
- **不改契约的部分**：取锁失败仍然零回滚；随包 Git 缺失仍按 `env` 失败并收回本轮骨架；有效首提交仍恰一笔、应用身份、工作区干净。独占的普通提交失败（无外部写入）仍会收回整个 `.git`，不会因为新规则变成一律保留。
- **为什么允许的只有这三类新路径**：首笔提交在失败前可能写下 `index`（stage）、`COMMIT_EDITMSG`（提交说明）与 `objects/**`（blob/tree）；`refs/**` 与 `logs/**` 只在提交真正成功时出现，失败回滚时若看到它们说明状态已不可归因，按保留处理。
- **证据**：以真实 `pre-commit` 钩子、失败后迟到写入、`.git` 整体替换三种注入复现；修复前三种都把外部内容删掉，修复后逐字节保留；打包内核探针（主对话原件）复跑同样从「`.git` 消失」转为「保留」。见 [r90 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r90-repair/REPORT.md)。

### 7.1 r91 修正（D-256）：按内容证据认领提交产物，路径名不算所有权

- **红证**：首笔提交按下述方式失败——外部进程已经用真实 Git 暂存版本 A（工作区随后改成版本 B），`pre-commit` 钩子拒绝本次提交。r90 的回滚把 `index`、`COMMIT_EDITMSG`、`objects/**` 仅按**路径名**当作本轮产物删除，于是外部暂存 A 连同对象一起消失；探针输出 `gitExistsAfter=false`、`stagedAfter=false`、`blobAfter=false`。
- **stage 前记内容**：`commitInitial` 在 `git add` 之前对每个待提交文件重新读盘、复算 SHA-256 并与本轮 `written` 记录比对（不一致即 `git-stage` 中止），记录该文件作为 Git blob 的内容 OID（sha1 与 sha256 两种算法），并记录规范化后的提交说明。
- **回滚核对**：只对隔离目录执行 `git --git-dir=<quarantine> ls-files --stage -z`，逐条要求「本轮路径 + 本轮 OID + stage 0 + mode 100644」；`objects/**` 逐个解压核对 loose object（blob OID 必须属于本轮集合，tree 只能引用本轮 blob/tree）；`COMMIT_EDITMSG` 内容必须等于本轮提交说明。其它任何新增（包括 index 里既有的外部暂存条目及其对象）一律保留现场，并把「index 含本次初始化之外的暂存条目」写进 stderr 与 `stderrTail`。
- **归类不变的部分**：目录身份、`git init` 后快照、外部 `config`/`info`/`hooks`/`HEAD`/`refs`/`logs`/整体替换仍按 D-254 保留；独占的普通提交失败仍可完整收回；取锁失败仍零回滚。
- **证据**：主对话 `staged-probe.py` 原件先复现红证，修复后在最终包上复跑：`exit=4`、`.git` 保留、`git show :user-note.txt` 与 `rev-parse`+`cat-file` 读回版本 A、工作区 B 逐字节保留。见 [r91 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r91-repair/REPORT.md)。

### 7.2 r92 修正（D-258）：首提交用临时索引，只提交本轮路径

- **红证**：初始化期间另一进程用真实 Git 暂存 `user-note.txt` 版本 A，再把工作区改成 B；首提交成功后 HEAD 含 `user-note.txt`（A 被带进历史）。原因是首提交使用普通 `git commit`，会把整个索引（包括外部暂存条目）写成根提交。
- **临时索引**：`gitCommitPaths` 在 `.git/psb-init-index-<hex>` 建立临时 `GIT_INDEX_FILE`，把本轮路径 `git add` 进去，再用普通 `git commit` 提交该索引。真实 `.git/index` 全程不写入，外部暂存与其对象原样保留；`pre-commit` / `commit-msg` 钩子照常执行，但踢到的是临时索引的锁，外部 `git add` 不会撞上 `.git/index.lock`（`git commit -- <paths>` 会撞，已实测）。
- **提交前**：`commitInitial` 在 `git add` 前重新读索引；外部暂存若与本轮要提交的路径重合，直接以 `git-stage` 失败并保留现场。add 后逐个核对真实索引的 blob OID 与本轮记录一致。
- **提交后**：`gitCommitPaths` 核对真实索引里本轮路径的 OID 等于 HEAD；不等说明提交期间索引被外部改写，明确失败且不执行 `git reset`。随后只对本轮路径执行 `git reset -- <paths>` 把索引对齐到 HEAD，其它暂存条目不动。`assertInitialCommitShape` 再复核「恰一笔、提交文件集合恰好等于本轮路径、每个 blob OID 等于 stage 前的记录、工作区字节仍等于本轮记录」；任一项不满足即以 `git-commit` 失败并保留现场。
- **证据**：主对话 `first-commit-probe.py` 从红证（`headHasUserStage=true`）转为绿证（`exit=0`、HEAD 无 `user-note.txt`、索引仍是 A、`cat-file` 读回 A、工作区 B 逐字节不变）；r91 `staged-probe.py` 仍为「钩子拒绝、`.git` 保留、A 可读回、B 不变」；正常空站仍恰一笔、应用身份、工作区干净。见 [r92 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r92-repair/REPORT.md)。

### 7.3 r93 修正（D-261）：首提交先进候选目录，核对候选树通过才更新 HEAD

- **红证**：真实首提交期间，测试用的 `pre-commit` 钩子把外部文件加进本次临时索引。r92 用普通 `git commit` 提交该索引——**Git 先把 HEAD 指向新提交**，`assertInitialCommitShape` 才开始核对。实测初始化退出 4，但 `HEAD` 已存在，`git show HEAD:user-note.txt` 能读回外部内容（主对话 `git-hook-head-probe.py`）。根子在顺序：核对在「更新 HEAD」之后。
- **候选目录**：在 `<git-dir>/psb-init-<hex>/` 建一次性候选目录——复制真实 `HEAD` 与 `config` 的字节、建空 `refs/heads/`，不建自己的对象库。以 `GIT_DIR=<候选目录>`、`GIT_WORK_TREE=<站点根>`、`GIT_OBJECT_DIRECTORY=<站点根>/.git/objects` 执行 `git add -- <本轮路径>` 与普通 `git commit`。对象写进站点真实对象库；引用、操作记录、`COMMIT_EDITMSG`、索引全部落在候选目录。真实的 `HEAD`、`refs/**`、`logs/**`、`index` 此阶段一字节不动。`pre-commit` 等钩子照常运行，拒绝即失败。
- **核对（转正之前）**：候选提交无父提交；作者与提交者都是指定身份；文件集合恰好等于本轮路径（多一个或少一个都否决）；每个路径的对象 ID 等于调用方在写盘后记下的内容 ID。调用方再核对工作区仍是本轮写下的字节。任一项不符 → 否决候选，**站点仍然没有首提交**。
- **转正**：先复核真实 `HEAD` 字节未变、仍是未出生、符号引用目标未变；再 `git update-ref -m "commit (initial): <标题>" HEAD <候选> <全零旧值>`。第三个参数是「比对后才更新」：目标分支若已被别人创建，更新失败，对方历史原样保留。
- **核对与转正之间没有「先动后查」**：核对读的是候选目录里的对象，转正是单条比对式引用更新；两者之间没有任何一步会移动 HEAD 再回滚。
- **收尾按「HEAD 动没动」分流**：`not-committed`（HEAD 从未被动过）→ 走 D-254/D-256 的可证明归属回滚；`head-moved`（外部改了历史）→ 整体保留、零删除；`index-unaligned`（首提交已在 HEAD 但真实索引没对齐）→ 报失败且**不得**按「未提交」清理，否则会留下「历史里有一笔、文件却没了」的残缺站点。
- **边界（明写）**：候选阶段的钩子看到的是候选目录。它按相对路径写进 `.git/` 的外部内容照样保留在真实 `.git` 里；它用 `git config --local` 写的那一笔落在候选目录并随候选目录删除；直接放进 `.git/hooks` 的本地钩子在这一阶段不运行，用户 Git 配置指定的 `core.hooksPath` 照常生效。
- **证据**：主对话 `git-hook-head-probe.py` 在最终包上从红证（`headExistsAfter=true`、`externalPathInHead=true`）转为绿证（`exit=4`、`headExistsAfter=false`、外部文件读不回、真实索引仍是 A、工作区 B 逐字节保留）；r92 `first-commit-probe.py` 与 r91 `staged-probe.py` 仍绿；正常空站仍恰一笔应用身份提交。见 [r93 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r93-repair/REPORT.md)。

### 7.4 r93 修正（D-262）：真实索引对齐改「持锁校验 → 影子索引 → 原子安装」

- **红证**：主对话 `git-reset-boundary-probe.py` 用仓外 Git 包装器固定时序——在产品读完真实索引、即将执行 `git reset -- <paths>` 时，另一 Git 进程暂存不同字节的 `project.json`，随后恢复工作目录原字节。r92 返回退出 0，但索引里用户暂存的 OID 被换成 HEAD 的 OID。「读完再写」之间没有锁，任何落在这段窗口里的他人暂存都会被无声覆盖。
- **做法**（与 D-239 同源）：产品自己独占创建 `.git/index.lock`（存在即有界等待约 3 秒，**绝不删他人的锁**）→ 持锁状态下读现状并逐条判定 → 以真实索引当前字节为底、用 `update-index --cacheinfo` 写入本轮条目做成影子索引 → 逐条核对「其它路径原样、本轮路径是目标条目」→ 原子改名安装。验证与安装之间没有他人可写的窗口。
- **与 D-239 的差别只在判定**：目标路径上若已有**别人的**条目（用户在期间暂存了同一路径的其它内容），不整体失败，而是把那个条目原样保留、其余路径照常对齐、在结果里逐条报告并写进人类可读提示。D-239 的共享函数本身不改，导入历史与迁移的既有调用方行为不变（既有 34 条隔离提交测试照跑）。
- **撤销的东西**：不再用 `git reset`，不整份覆盖索引，不删他人的 `index.lock`。sha256 对象格式的仓库里，真实索引还不存在时影子索引的空底按 64 位校验和生成（r93 单测发现并修正）。
- **证据**：旧探针留作红证（它挂在 `git reset` 上，该命令已不存在，故其触发点不再出现——这正是「步骤已撤销」的证据）；新写的两条等价竞争探针覆盖该窗口：①**持锁期间**另一进程试图暂存同一路径 → 对方撞在产品持有的索引锁上（`index.lock` 报错），本轮条目落位、无残留锁；②**加锁之前**对方已暂存同一路径的不同内容 → 对方条目与对象原样保留、`HEAD` 是本轮内容、工作区逐字节不变、如实提示「已原样保留、未覆盖」。两条在源码内核与最终包内核上各 10/10 与 11/11 全过。

### 7.5 r94 修正（D-263）：转正把 HEAD 符号目标与原目标旧值放进同一个 prepared 事务

- **红证**：主对话 `switch-unborn-probe.py` 在产品即将执行 `update-ref` 时，由另一进程用真实 Git 把 `HEAD` 切到尚未出生的 `refs/heads/audit-user-branch`。r93 的 `git update-ref HEAD <候选> <全零>` 会解引用当时的 HEAD，于是首提交落在审计分支，原目标 `master` 仍无提交；初始化退出 4，但错误写入已发生。
- **做法**：`git update-ref --no-deref --stdin` 交互事务——`start` → `update refs/heads/<原目标> <候选> <全零>` → `prepare`。`prepare` 由 Git 同时锁住 `HEAD`（HEAD 指向该分支时）与原目标分支；锁住后重新读 `<git-dir>/HEAD` 原始字节，确认符号目标仍是开工时那一条才 `commit`；字节不一致、`HEAD.lock` 未持有、prepare 失败或超时都 `abort`。更新目标是原目标分支本身，不再经过「执行那一刻的 HEAD」解引用。
- **撤销的东西**：不再用 `git update-ref HEAD`；不做事后 `reset`；不删除任何引用；不手写 loose ref 或 reflog（操作记录仍由 Git 写，分支与 `HEAD` 两处，`commit (initial): <标题>`，应用身份）。
- **边界（明写）**：Git 2.55 的 `update-ref --stdin` 不支持在同一事务里 `symref-verify HEAD` 再更新其 referent（报 `multiple updates for 'HEAD'`）；因此用 prepared 事务的 `HEAD.lock` 作为保护，配合重新读 HEAD 字节。外部绕过 Git 直接写 `.git/HEAD` 不在该锁的保护范围（任何 ref 锁都不防这一层），但这类写入会在 pre-commit 之后的字节复核或转正后复核被发现，结果按 `head-moved` 整体保留。
- **证据**：主对话原件在 r93 最终包上仍是「首提交写进审计分支」；r94 等价探针（旧探针因实现改成交互事务而抓不到注入点，另存副本）在源码与最终包内核上三组全过：切到未出生分支（两条引用都无提交、HEAD 保留外部指向）、原目标收到外部提交（外部历史原样保留）、正常空站（恰一笔应用身份根提交，只含本轮建站文件）。见 [r94 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r94-repair/REPORT.md)。

### 7.6 r94 修正（D-264）：候选目录清理失败只报告，不覆盖已确定的结果

- **红证**：主对话 `held-candidate-file-probe.py` 用不允许删除共享的 Windows 句柄占住候选目录里的 `config`。r93 在 `finally` 里 `rmSync`，异常穿出 `gitCreateInitialCommit`，`runInit` 按「未提交」回滚，删掉 `project.json`、首页与 16 份 Skill，退出 4；提示里的「已保留现场，未删除」只来自 `.git` 回滚保留说明，与实际删除的文件矛盾。
- **做法**：候选目录删除移到结果收尾 `settle`，清理异常被捕获，只在已确定的结果上附 `leftover` 路径与一句遗留说明；成功仍是成功，`not-committed` / `head-moved` / `index-unaligned` 分档不变。`init` 在成功时把 `leftover` 写进 stderr（已完成步骤与遗留状态分开表述）；失败时沿用原 `keepAll` 与回滚规则。
- **四档**：`not-committed` = HEAD 未动，按 D-254/D-256 可证明归属回滚（候选残留作为外部新增使 `.git` 整体保留）；`head-moved` = 外部改了历史或 HEAD，整体保留；`index-unaligned` = 首提交已在 HEAD 但真实索引未对齐，报失败且零删除；`ok` + `leftover` = 提交与索引均完成，只报告候选目录残留。
- **证据**：主对话原件在 r93 最终包上仍是「退出 4、project.json 不存在、HEAD 已含 project.json」；r94 三组实跑（未转正 / 转正后索引未对齐 / 已对齐但候选仍被占用）在源码与最终包内核上全部符合预期：前两组退出 4 且分别按未提交回滚、整体保留；第三组退出 0，站点文件、HEAD、索引、用户暂存与锁全部正确，残留如实报告。见 [r94 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r94-repair/REPORT.md)。
### 7.7 r95 修正（D-265）：提交应答超时不得推定引用未写入

- **红证**：主对话 `post-ref-timeout-probe.py` 在真实 Git 的 `reference-transaction` 钩子进入 `committed` 阶段后暂停。r94 的 `conclude('commit')` 等待 10 秒超时后返回 `code=null`，`promoteInitialCommit` 把它当成 `failed`，上层映射成 `not-committed` 并回滚：`initExit=4`，HEAD 已是有效首提交且含 `project.json`，盘上 `project.json` 却不存在，`git status` 显示成批 `D`。及时放行的对照退出 0、工作区干净。
- **判读**：发送 commit 后超时、被终止或确认消息丢失，不能据此推定引用未写入。`classifyCommitTimeout` 在超时后读三样东西——原目标引用的实际 OID、`HEAD` 解引用后的 OID、`HEAD` 的符号目标——并按 `D-265` 的矩阵分档：
  - 原目标 = 候选、HEAD = 候选、符号目标 = 原目标 → **已写入**，继续对齐真实索引（成功或 `index-unaligned`）；
  - 原目标存在且 ≠ 候选 → **外部引用变化**，`head-moved` 整体保留；
  - 原目标 = 候选但 HEAD 不指向它 → **外部变化**，整体保留；
  - 原目标不存在、HEAD 无提交、符号目标仍是原目标，且这是**非超时**的 Git 失败并已确认进程终止 → **确证未写入**，才允许按 D-254/D-256 回滚；
  - 超时导致的原目标不存在、引用读取失败或进程未终止 → **无法确认**，新 `unconfirmed` 分档，站点文件、历史、真实索引、用户暂存与锁整体保留，不 reset、不删引用、不删他人的锁。
- **保守点（明写）**：即使超时时原目标暂时不存在，也不判未写入——Git 进程可能拉起了仍存活的钩子或子进程，稍后仍可能写引用；只有「非超时 + 正常失败 + 进程已终止 + 引用仍不存在」才允许回滚。`conclude` 用 `exit` 而不是 `close` 判断进程终止，避免钩子占住 stdio 时误判。
- **证据**：主对话原件在 r94 最终包上仍是「慢路径退出 4、HEAD 有 project.json、盘上 project.json 不存在、成批 D」；r95 最终包上慢路径退出 0，`project.json`、首页、16 份 Skill、版本清单完整，HEAD/索引/工作区一致；及时放行退出 0；prepare 阶段拒绝退出 4 且无首提交；删除引用后退出 4，`unconfirmed` 整体保留。见 [r95 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r95-repair/REPORT.md)。

### 7.8 r96 修正（D-266）：引用读取失败不得回流未提交；keepAll 保留站点锁

- **红证 A**：主对话 `ref-reader-unavailable-probe.py` 在 committed 钩子后把应用专用的 Git 副本改名。应用退出 4，HEAD 仍是有效首提交且含 `project.json`，盘上 `project.json` 却不存在。根因：`classifyCommitTimeout` / 转正后复核的 `runGit` 抛 `git-not-found`，`attemptInitialCommit` 的 catch 仍处于 `stage='candidate'`，按未提交回滚。
- **红证 B**：`unconfirmed-lock-probe.py --mode delete-ref` 返回 `unconfirmed` 后，应用返回前 `.lock` 已不存在；钩子放行后写入 `late-hook-write.txt`，此时 `lockAtLateWrite="absent"`，信封却声称锁已保留。
- **引用读取**：commit 发出后，classify 与转正后复核的全部 `runGit` 调用包在 try/catch 中；读取失败/抛错返回 `unconfirmed`，不回流到 `not-committed`。已转正、外部变化、无法确认一律保留 HEAD、真实索引、用户暂存、站点文件与锁；只有确证未写入且写进程停止才允许按既有归属回滚。
- **锁生命周期**：`withProjectLock` 的 `finally` 只在成功或普通失败时释放本轮锁；回调抛出的错误带 `keepLock: true` 时保留。`InitWriteFailed` 由 `InitError.keepAll` 设置该标记，覆盖 `head-moved` / `index-unaligned` / `unconfirmed`。桌面 `runCreateSite` 对 `init-external-history` / `init-index-unaligned` / `init-ref-unknown` 不再调用 `auditAfterFailure` 的释放路径，改为保留 `.lock` 与现场；普通失败与确认终止仍按原规则释放。
- **证据**：r96 最终包上，A 从「退出 4、盘上 project.json 不存在、成批 D」转为「退出 4、21 个文件/16 份 Skill/首页/版本清单保留、HEAD 仍是候选、锁存在」；B 从「originalLockAtResult=false、lockAtLateWrite=absent」转为「true / present」。见 [r96 证据报告](../../apps/site-runtime/review-assets/w16-first-release-f1-03-desktop-init-r96-repair/REPORT.md)。
- **r97**：主对话 `success-late-hook-probe.py` 先在 r96 最终包（manifest `100c846d…`、内核 `2b30188f…`）上复现慢路径「exit 0、`originalLockAtResult=false`、`lateHookWrite=true`、`lockAtLateWrite=absent`」。r97 最终包慢路径退出 4，`originalLockAtResult=true`，`lateHookWrite=true` 且 `lockAtLateWrite=present`；HEAD、21 个文件/16 份 Skill/首页/版本清单完整。快速对照退出 0，钩子写盘时锁在、结束后锁释放；第二写入口 `build` 返回 exit 3 / `locked`，锁字节不变。r96/r93 回归与桌面 13 例通过。见 [r97 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r97-repair/REPORT.md)。

### 7.9 r97 修正（D-267）：引用已写入但写进程未确认停止时不得提前报成功

- **红证**：主对话 `success-late-hook-probe.py` 在 committed 钩子内暂停。r96 的 `classifyCommitTimeout` 看到原目标、HEAD、符号目标都已指向候选，就返回 `promoted`；`init` 发出 `ok:true` 并释放 `.lock`。随后钩子放行，在无锁状态下写入 `late-audit-hook.txt`（`originalLockAtResult=false`、`lockAtLateWrite="absent"`）。
- **判据**：引用**是否写入**与**本次写进程是否已停止**是两件事。超时路径即使引用已经写入，只要无法确认写进程（包括 committed 钩子）已停止，就返回 `unconfirmed`：保持站点、HEAD、用户暂存与锁，并在返回前把真实索引尝试对齐到已核对的候选提交树。成功时 detail 写「真实索引已对齐」，失败时如实写「真实索引未对齐：…」；上层不再笼统声称索引已保留。提示「引用已指向候选提交，但无法确认本次写进程已停止」。
- **正常收尾**：只有非超时、进程已确认终止、引用状态可判读时才允许 `promoted`/成功并释放锁；确认停止后的正常成功与普通失败仍走既有释放规则，外部替换的锁不删。
- **不采用**：加长等待预算、跳过钩子、按映像名扫描/误停无关进程；也不把「引用已写入」直接当成「可以成功返回」。
- **证据**：r97 最终包慢路径从「exit 0、`originalLockAtResult=false`、`lockAtLateWrite=absent`」转为「exit 4、`originalLockAtResult=true`、`lockAtLateWrite=present`，HEAD 与 21 个文件/16 份 Skill/首页/版本清单完整，真实索引 21 条，`git status` 只剩钩子迟到写入的 `?? late-audit-hook.txt`」；快速对照仍 exit 0，钩子写盘时锁在、结束后锁释放；第二写入口 `build` 返回 `exit 3 / locked`，原锁字节不变。见 [r97 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r97-repair/REPORT.md)。

### 7.10 r98 修正（D-268）：无有效首提交时不得写真实索引

- **红证**：主对话 `ref-index-audit.py` 在 prepared 超时与 committed 钩子删除引用两条路上，r97 最终包均 exit 4、HEAD 无提交、锁字节不变，但真实索引从用户原有 1 条变成 22 条，提示却写「真实索引已对齐」；r96 封存包同场景索引逐字节不变。根因是 r97 的 `unconfirmed` 分支无条件对齐，没有先确认候选提交已经真实成为 HEAD/原目标。
- **写入前复核**：只有重新读取到「HEAD、原目标引用、HEAD 符号目标三者都指向候选提交/原分支」时，才允许调用 `alignRealIndexEntries`。任一读取失败、引用缺失、HEAD 无提交、原目标或 HEAD 指向别的提交、符号目标变化，都判为不可写：不调用索引写入，原真实索引逐字节保留；原先没有索引就保持不存在。
- **保留与提示**：允许对齐且索引里已有与候选不同的用户暂存时，`alignRealIndexEntries` 仍逐条保留；`unconfirmed` 的 detail 写明「保留用户暂存 N 条（路径）」。锁、站点文件、引用都不因拒写而改变。
- **仍允许的正常路径**：committed 钩子暂停但 HEAD/原目标/符号目标已一致指向候选时，仍按 D-267 返回 `unconfirmed` 并条件式对齐索引，保留锁等待人工确认。
- **证据**：r98 最终包 prepared / deleted 两条从「索引 1→22、`indexByteIdentical=false`」转为「1→1、`indexByteIdentical=true`、锁字节不变、HEAD 无提交」；有效 committed 超时保留用户暂存并写明条数；源码 CLI 与最终包同样通过；引用读取失败时索引不写。见 [r98 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r98-repair/REPORT.md)。

### 7.11 r99 修正（D-269）：索引安装期间必须持有引用保护

- **红证**：主对话 `index-lock-ref-change-audit.py` 用真实 Git 先占住 `index.lock`，通过 `GIT_TRACE2_EVENT` 确认产品已完成引用复核并开始等待索引锁，再删除首提交引用，最后释放测试自己的索引锁。r98 返回 exit 4、HEAD 无提交、站点锁字节不变，但索引仍从用户 1 条变成 22 条，并提示「真实索引已对齐」；不删引用的对照正常对齐。
- **窗口**：r98 的 `candidateIsStillCurrent` 在进入 `alignRealIndexEntries` 之前执行；之后等待 `index.lock` 期间引用变化，产品不再复核，直接用旧候选树安装索引。
- **取锁顺序**：先取得真实 `index.lock`，再以 no-op 引用事务 `start → update <branch> <candidate> <candidate> → prepare` 锁住原目标分支与 HEAD，复核 HEAD 原始字节、HEAD OID、原目标 OID、符号目标，通过后才 `rename` 安装影子索引；安装后复核完再 `abort` 释放引用锁，最后释放本次 `index.lock`。顺序与 Git 提交一致，避免与 `git commit` 互等。
- **失败**：拿不到索引锁、拿不到引用锁、引用被删/切换/替换、读取失败、HEAD 字节或符号目标变化，均不安装索引；原索引逐字节保留，原先不存在则保持不存在。保留站点、用户暂存、外部引用与站点锁，不先写后回滚。
- **有界**：索引锁沿用 3 秒等待；引用事务 `prepare` 最多 2 秒；只释放本次拥有的锁。
- **证据**：r99 最终包与源码 CLI 上，等索引锁期间删除/切换/替换引用均索引字节不变；取得索引锁后外部删除被引用锁拒绝（`exit 1`、`master.lock` 存在），随后索引正常对齐；不撤引用的对照索引 1→22 且保留用户暂存。见 [r99 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r99-repair/REPORT.md)。

### 7.12 r100 修正（D-270）：只能凭本次事务的 prepare 成功应答判定持锁

- **红证**：在隔离站暂停首提交的 committed 钩子，使初始化进入 unconfirmed 对齐链路；另一真实 Git 进程发起 no-op 引用事务，收到 `prepare: ok` 后持有 HEAD.lock 与原分支锁。产品随后尝试自己的引用保护，其子进程 prepare 因锁被占退出 128；r99 只检查锁文件存在，误判为本次持锁，仍把索引 1→22 写成并提示已对齐。
- **判据**：持锁证明必须来自本次 `git update-ref --stdin` 子进程的 stdout `prepare: ok`，并且子进程仍存活、HEAD.lock 与原分支锁都在。只看到锁文件、没看到本次应答，或子进程提前退出/启动失败/2 秒超时，一律不算持锁。
- **正常首提交**：`promoteInitialCommit` 同样不能只看分支锁文件。本次 prepare 应答成功即通过；若锁已出现但应答尚未打印，允许一个短暂窗口等待（自己的 prepared 钩子可能正挡着），子进程若因外部锁失败会在这段时间退出，退出即判冲突。绝不向已退出的子进程发送 `commit`。
- **失败收尾**：hold 未确认时不安装索引，原索引逐字节保留（原先不存在则保持不存在）；站点、用户暂存、工作区、外部引用与原 `.lock` 原样保留。只 abort 本次事务，不碰外部锁。
- **证据**：r99 最终包红证索引 1→22；r100 最终包与源码在外部事务持锁时索引 1→1、外部事务可自行 abort；删除/切换/替换引用仍索引不动，取得本次锁后外部删除被拒并正常对齐。见 [r100 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r100-repair/REPORT.md)。

### 7.13 r101 修正（D-271）：正常首提交不得用等待时间推断持锁

- **红证**：在仓外隔离站，正常首次 init 开始前让另一真实 Git 事务取得 HEAD 与原分支锁并保持超过 300ms；本产品自己的 `update-ref` 子进程因锁冲突退出 128。r100 在分支锁可见 300ms 后即当作本次 prepared，向已退出子进程发送 `commit`，随后按未提交回滚：站点文件被清掉，索引保持不存在，外部事务仍持锁。
- **判据**：正常首提交只有收到本次 `update-ref` 子进程 stdout 的 `prepare: ok`、且分支锁存在，才进入提交。锁文件存在、等待时间经过、子进程未及时退出都不是锁归属证明。
- **分档**：prepared 钩子延迟可在 5 秒内有界等待；超时仍无应答 → `unconfirmed`（keepAll，不发 commit、不写索引）；外部锁导致 prepare 退出 128 → `conflict`（keepAll，不删站点）；钩子明确拒绝 → `failed`（既有未提交收尾）；启动失败/提前退出 → 明确失败且不写索引。
- **复用**：主引用保护 `holdCandidateRefs` 保持 r100 的严格 `prepare: ok` 判定；正常首提交移除 300ms 推断后，两条路都以本次应答为唯一持锁证明。
- **证据**：r100 封存包红证站点回滚；r101 最终包与源码在外部事务持锁超过 1.5 秒时，exit 4、HEAD 无提交、索引仍不存在、站点文件与外部锁完整；外部事务释放后正常 init 恰一笔、索引 21 条、工作区干净。见 [r101 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r101-repair/REPORT.md)。

## 8. D-255：桌面超时清理以整棵写进程树消失为确认条件

- **不再以首层 `close` 为充分条件**：内核可能创建 detached 后代；首层退出后后代仍能写盘。`terminateTreeAndWait(child, waitMs, spawnedAt?)` 在 Windows 上先用一次 `Get-CimInstance Win32_Process` 快照按 `ParentProcessId` 递归收集后代，再对父与每个后代逐个 `taskkill /pid <pid> /T /F`，随后每 100ms 用 `process.kill(pid, 0)` 轮询到**全部**消失；返回前再枚举一次，发现新增且仍活着的后代也判 `false`。
- **PID 复用防护**：快照同时读取每个进程的创建时间（FILETIME）；调用方把 spawn 时刻作为第三参传入，任何后代（或仍存活的父）创建时间早于该时刻 10 秒以上 → 无法排除复用，返回 `false` 且不发终止请求。枚举命令失败、`EPERM`、超时内仍有存活者同样返回 `false`。
- **调用方口径**：`false` → `timeout-unconfirmed`，**零删除、零释放**，目标目录、写入文件与 `.lock` 原样保留并在结果里报告状态；只有 `true` 才进入既有保守清理（锁按 pid/host/`startedAt` 归属、目录按启动前形态与合法 v2 复核）。已确认结束的对照仍走原清理路径。
- **非 Windows**：没有后代枚举能力时保留原 child-close 语义；本产品当前只发布 Windows 壳。
- **建站成功但编辑器启动失败**：新建成功后的会话启动失败不改站点：站点目录与首笔历史保留，提示里给出站点绝对路径与「用『打开站点』重新打开这个目录」；打包副本注入会话启动失败后，恢复入口即可经「打开站点」找回同一站点与历史。
- **证据**：真实 detached 后代红证（函数返回 `true`、后代随后写盘）先封存再转绿；注入矩阵覆盖枚举失败、`uncertain`、终止未确认、确认消失、返回前新增后代；`create-project` 的 `timeout-unconfirmed` 保留目标与锁。见 [r90 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r90-repair/REPORT.md)。

### 8.1 r91 修正（D-257）：孤儿按站点根线索归属，确认失败不得误杀

- **红证与修复缺口**：D-255 的「任何父链断开的孤儿都可能属于本次写进程树」在真实机器上会把系统短暂进程（如已退出子进程留下的 conhost）当成写者。桌面 e2e 的「无 Git 中途失败」因此从 `git-unavailable` 退化成 `init-unconfirmed`，正常失败也删不了锁。
- **归属线索**：进程表改读 `CommandLine`（PowerShell 以 `ConvertTo-Json` 输出，并用 `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe` 绝对路径调用，不依赖 PATH）。只有命令行提及本次站点根目录（含 `node -e` 中常见的 JSON 双反斜杠形态）的孤儿才被当作「无法排除仍是写者」；不传线索时不做全机孤儿推断。
- **不误杀**：已收集的后代、本进程、父 PID 仍在表内的进程都不算孤儿；创建时间早于 spawn 容差的孤儿也不参与；命中线索才返回 `uncertain`，调用方 `timeout-unconfirmed` / `init-unconfirmed` 零删除零释放并报告状态。
- **确认对照不变**：父链完整时仍逐 pid 终止并轮询到全部消失；首层已退出时按原逻辑跳过对首层 pid 的 `kill`，避免 PID 复用误杀。
- **残余风险（明写）**：命令行不含站点路径的 detached 写者无法据此识别；这种情形下宁可保留现场（锁与目录）也不能宣称已结束。见 [r91 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r91-repair/REPORT.md)。

### 8.2 r92 修正（D-259）：孤儿按写运行时映像归属，无路径后代不得当作已停止

- **红证**：最后一层写进程 `worker.cjs` 只通过工作目录访问站点，命令行只有 `node.exe ...\worker.cjs`（不含站点根），中间进程先退出。超时与提前退出两条路都把它当成「命令行没提站点根」的无关孤儿，确认返回 `true`、锁被删，worker 随后写盘（`lockAfter=false`、`lateWrite=true`）。
- **归属扩展**：进程表增加 `Name`（映像名）。孤儿在「创建于 spawn 之后、父 PID 已不在表内、不属于已收集后代」时，满足任一条即判 `uncertain`：
  1. 命令行提及本次站点根目录（D-257 原线索，含 JSON 双反斜杠形态）；
  2. 映像是初始化链可能留下的写运行时：`node`/`nodejs`/`electron`/`git`/`git-remote-https`/`sh`/`bash`/`dash`/`cmd`/`powershell`/`pwsh`/`python`/`python3`/`py`/`wscript`/`cscript`。
- **不误报**：`conhost`、`OpenConsole` 等系统控制台宿主不是写运行时，不能把正常失败（包括随包 Git 缺失、无 Git 中途失败）误报成 `init-unconfirmed`；r91 e2e 首败的噪声不再参与。创建时间无法核对、枚举失败、仍有存活后代仍按原逻辑返回 `false`。
- **确认口径不变**：`uncertain` → `timeout-unconfirmed` / `init-unconfirmed`，零删除、零释放，锁与现场逐字节保留；确认全部写进程终止的对照仍 `true`，走原清理路径；外部替换的锁按 pid/host/`startedAt` 保留。
- **残余风险（明写）**：映像名不在列表、命令行又不提站点路径的孤儿无法据此归属；当前初始化链只产生 node/git/sh 一类运行时，遇到未知写者时「保留现场」仍是默认方向。
- **证据**：主对话 `desktop-cwd-probe.mjs` 在最终包上从「`timeout` / `init-envelope-missing`、锁删、迟到写入」转为「`timeout-unconfirmed` / `init-unconfirmed`、锁在、迟到写入落在保留现场内」；有路径、无路径、确认终止、外部锁替换、随包 Git 缺失、编辑器失败恢复均有记录。见 [r92 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r92-repair/REPORT.md)。

### 8.3 r93 修正（D-260）：整棵写进程树圈进作业对象，不再靠认领孤儿

- **红证**：主对话 `desktop-helper-image-probe.mjs` 把写入程序命名为 `site-helper.exe`（与任何名单无关），它从工作目录定位站点、用相对路径写文件、命令行里没有站点路径，中间进程先退出。r92 的两条线索都不命中 → 确认返回 `true`、锁被删、它继续写盘（`writerAliveAfter=true`、`lockAfter=false`、`lateWrite=true`）。
- **r93 复跑还查明了不确定性**：同一包、同一探针，r92 有时判「无法确认」、有时判「已确认」。原因是它的规则会认领**全机任意窗口内**的写运行时孤儿——本轮实测碰到的是执行探针的那个 shell 进程（`bash.exe`，父进程已退出，落在 10 秒窗口内）。判定结果取决于机器上有没有无关的短命进程，这正是「推断不等于证明」的实证。
- **做法**：桌面不再直接 spawn 内核，而是 spawn 一个守护进程（系统自带 PowerShell 5.1，脚本作为命令参数原文传入，不落脚本文件；原文约 1.33 万字符，远低于命令行上限）。守护进程建作业对象（`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`，不允许脱离），把内核以**挂起**状态创建、加入作业后才恢复——内核执行第一条指令之前已在作业里，没有竞态窗口。
- **确认条件只有一条**：`QueryInformationJobObject` 的 `ActiveProcesses` 归零（先 `TerminateJobObject` 再查，覆盖「正在创建子进程时被终止」的边角）。不再读进程表，不再看命令行、映像名、父子链。
- **不误停**：终止只走 `TerminateJobObject`，不按名字、不按路径、不按「可疑孤儿」杀任何进程。实测每个场景都放一个与初始化无关的旁观进程，全部安然无恙。
- **撤销的东西**：`terminateTreeAndWait`、`Get-CimInstance` 进程表脚本、`WRITER_IMAGE_NAMES` / `isWriterImage`、`orphanHints` 相关逻辑整体删除（桌面服务文件里不再出现 `Get-CimInstance` 与名单）——按名单与路径继续加名字的做法到此结束。
- **报告与收尾约定**：守护进程经标准输入第一行收启动参数（UTF-8，中文路径不会被读坏），此前先写一条 `starting`（此时还没有任何子进程）；内核起来后写 `started`（带内核 pid，`.lock` 归属证明用它）；内核退出并清空作业后写 `final`（带退出码与 `jobEmpty`）。标准输入在第一行之后出现任何内容或读到结尾 = 结束整棵树，所以桌面意外退出时管道关闭也会收尾。内核的 stdout/stderr 由守护进程原样继承，桌面照旧读尾部，不经过转发。
- **圈护建不起来时**：守护进程写 `unavailable` 并退出——此时内核**从未被创建**。桌面先确认目标文件夹仍是原样，才退回无圈护直跑；那条路上 `finish` **永不确认**，失败与超时一律 `timeout-unconfirmed` / `init-unconfirmed`，零删除零释放。目标文件夹在这期间已出现内容则直接 `init-isolation-failed`，同样零删除。
- **边界（明写）**：由系统服务代理创建的进程（计划任务、WMI、提权启动）不在作业内；这类逃逸超出用户态圈护能力，遇到时仍只能靠「保留现场」方向兜住。
- **证据**：主对话 `desktop-helper-image-probe.mjs` 在最终包上从「写进程还活着、锁已删、迟到写入」转为「写进程已结束、锁正常释放、无迟到写入」，超时与提前退出两路都是；新增的桌面圈护探针在源码产物与包内代码上各 51 项全过（任意映像名 / 只继承工作目录 / 中间层先退出 / 带路径后代 / 正常确认终止 / 圈护不可用 / 他人替换锁与文件保留 / 真实初始化），每个场景的旁观进程均未被误停。见 [r93 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r93-repair/REPORT.md)。

## 9. 影响与下游

- 新增：`apps/desktop/vendor/mingit.json`、`apps/desktop/vendor/THIRD-PARTY-NOTICES.txt`、`apps/desktop/scripts/fetch-git.mjs`、`apps/desktop/resources/bin/psb.cmd`、`packages/git-service/src/identity.ts`。
- 修改：`apps/desktop/src/create-project.ts`、`apps/desktop/src/services.ts`、`apps/desktop/src/main.ts`、`apps/desktop/src/preload.cjs`、`apps/desktop/electron-builder.yml`、`apps/desktop/scripts/package-app.mjs`、`apps/studio/scripts/kernel-entry.mjs`、`apps/studio/src/ui/routes/SettingsPage.tsx`、`apps/studio/src/ui/app/*`、`packages/git-service/src/{run,commands,index}.ts`、`packages/skill-cli/src/commands/init.ts`、`.gitattributes`、`.gitignore`、桌面与 git-service 定向测试。
- 打包布局新增 `resources/git` 与 `resources/bin`；资源闭包单测与打包断言同步为七条 extraResources / 六个资源入口。
- **r93 新增**：`packages/git-service/src/index-align.ts`（真实索引条件写入）、`packages/git-service/src/initial-commit.ts`（候选 → 核对 → 转正 → 对齐）、`tests/unit/git-service/{index-align,initial-commit}.test.ts`。
- **r93 修改**：`apps/desktop/src/services.ts`（初始化守护进程与作业对象；删除进程表与映像名名单）、`apps/desktop/src/create-project.ts`（`InitProcess` 句柄与 `finish` 收尾、四类新失败提示）、`packages/git-service/src/commands.ts`（撤掉 `gitCommitPaths`）、`packages/git-service/src/index.ts`、`packages/skill-cli/src/commands/init.ts`（首提交改走新流程；`InitError.keepAll` 分流收尾）、`tests/unit/desktop/{services,create-project}.test.ts`、`tests/unit/skill-cli/main.test.ts`。
- **r93 撤销**：`terminateTreeAndWait`、`isWriterImage` / `WRITER_IMAGE_NAMES`、`orphanHints` 相关逻辑、`gitCommitPaths`、`assertInitialCommitShape`（其核对移入候选阶段）、首提交后的 `git reset`。
- **r94 修改**：`packages/git-service/src/initial-commit.ts`（转正改 `update-ref --stdin` prepared 事务；候选目录清理改 `settle`，结果附 `leftover`）、`packages/skill-cli/src/commands/init.ts`（成功时报告候选目录残留）、`tests/unit/git-service/initial-commit.test.ts`（转正冲突、外部提交、清理失败、未转正/索引未对齐 + 清理失败共 5 例）、`apps/desktop/src/create-project.ts`（注释同步到作业对象口径）；ADR/ARCHITECTURE/ROADMAP 同步 D-263、D-264。没有新增依赖、命令、诊断 code 或冻结规格字段。
- **r95 修改**：`packages/git-service/src/initial-commit.ts`（`conclude` 改用进程 `exit` 判断终止并返回 `timedOut`；新增 `classifyCommitTimeout` 与 `unconfirmed` 结果；`refCommitWaitMs` 仅作测试注入，产品默认仍 10 秒）、`packages/skill-cli/src/commands/init.ts`（`unconfirmed` → `keepAll` 提示）、`apps/desktop/src/create-project.ts`（新失败 marker `init-ref-unknown`）、`tests/unit/git-service/initial-commit.test.ts`（committed 超时、prepare 超时、prepare 拒绝）、`tests/unit/desktop/create-project.test.ts`（新 marker）；ADR/ARCHITECTURE/ROADMAP 同步 D-265。没有新增依赖、命令、诊断 code 或冻结规格字段。
- **r96 修改**：`packages/git-service/src/initial-commit.ts`（commit 发出后的 classify/复核读取失败一律 `unconfirmed`，不回流未提交）、`packages/project-io/src/lock.ts`（`withProjectLock` 遇 `keepLock: true` 保留本轮锁）、`packages/skill-cli/src/commands/init.ts`（`InitWriteFailed` 按 `keepAll` 设置 `keepLock`）、`apps/desktop/src/create-project.ts`（三类 keepAll 失败不再走 `releaseOwnLock`，改为保留锁与现场）、对应单测；ADR/ARCHITECTURE/ROADMAP 同步 D-266。没有新增依赖、命令或诊断 code。
- **r97 修改**：`packages/git-service/src/initial-commit.ts`（committed 超时且引用已指向候选时改为 `unconfirmed`，不再 `promoted`）、`tests/unit/git-service/initial-commit.test.ts`（同步断言）；锁保留沿用 D-266，无新增依赖、命令或诊断 code。
- **r98 修改**：`packages/git-service/src/initial-commit.ts`（`unconfirmed` 对齐前重新复核 HEAD/原目标/符号目标；不一致时不写真实索引；保留用户暂存写进 detail）、`tests/unit/git-service/initial-commit.test.ts`（prepared/deleted 拒写、有效超时保留暂存）、ADR-0089 §7.10 / D-268、ARCHITECTURE、ROADMAP；补丁补上 r97 漏掉的 `packages/skill-cli/src/commands/init.ts`。无新增依赖、命令或诊断 code。
- **r99 修改**：`packages/git-service/src/index-align.ts`（新增 `beforeInstall` 回调；持索引锁、安装前复核并持有引用保护）、`packages/git-service/src/initial-commit.ts`（no-op 引用事务锁住 HEAD/原分支，安装后释放；复核失败不写索引）、`tests/unit/git-service/initial-commit.test.ts`（等索引锁期间删引用的真实 Git 用例）、ADR-0089 §7.11 / D-269、ARCHITECTURE、ROADMAP。无新增依赖、命令或诊断 code。
- **r100 修改**：`packages/git-service/src/initial-commit.ts`（持锁判定必须读到本次 `prepare: ok`；hold 未确认不安装索引；正常首提交路径同样不把外部锁当成自己的 prepare，带短暂窗口防误判钩子阻塞）、`tests/unit/git-service/initial-commit.test.ts`（外部真实事务持锁时源码不写索引；正常首提交被外部事务挡住不生成提交）、ADR-0089 §7.12 / D-270、ARCHITECTURE、ROADMAP。无新增依赖、命令或诊断 code。
- **r101 修改**：`packages/git-service/src/initial-commit.ts`（删除正常首提交的 300ms 推断；只认本次 `prepare: ok`，超时/锁冲突/拒绝/提前退出分别 `unconfirmed`/`conflict`/`failed`/失败，绝不向已退出子进程发 commit）、`tests/unit/git-service/initial-commit.test.ts`（prepared 延迟 600ms 正常提交；外部锁 >300ms 不提交不写索引）、ADR-0089 §7.13 / D-271、ARCHITECTURE、ROADMAP。无新增依赖、命令或诊断 code。
- 守护进程不引入新依赖：它由系统自带的 PowerShell 5.1 与 .NET Framework 自带编译器提供，脚本内嵌在壳的源码常量里，不落脚本文件、不需要 Node 或额外运行库。

## 10. 验证与证据

- 两条误删红证先在仓外隔离目录复现并封存，再转绿；修复 A 覆盖初始目录缺失、空目录、外部文件/锁出现、退出无法确认四分支；修复 B 覆盖他人持锁零删除、独占失败可证明所有权的完整收回。
- 打包态 e2e（真实窗口）：PATH 只放一个假 `git`（`where.exe` 复制）仍能建站，首提交作者为应用身份；设置页 AI 说明含站点路径与 `psb.cmd`；关闭桌面后外部进程完成 check、建合集、两笔历史、桌面重开读到同一合集；随包 Git 被移走时明确失败且目录零残留。
- 受限 PATH（无系统 Git、无作者配置）下内核 init：exit 0、v2、恰一笔提交、无 `gpgsig`、工作区干净；源码 `pnpm psb init` 复跑：同一 v2 格式、首页、16 份 Skill 与逐字节相同的版本清单、一笔首提交。
- 门禁：`pnpm check` 仅剩开工基线已有的 `local-photo-manifest` 示例产物失败（零新增失败），`pnpm docs:check` 与 `git diff --check` 通过；原始日志与首败见[证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-repair/REPORT.md)。
- **r90**：init 与桌面两条红证先在仓外隔离目录/单测复现封存，再转绿；AI 只读示例改为 `status --short --branch`、`diff HEAD`、`log --oneline --decorate`、`show --stat HEAD`、`show HEAD`，在恰一笔与多笔站点逐条实跑；组合补丁在仓外副本独立正反向重放，逐文件 SHA-256 与逆向范围见 [r90 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r90-repair/REPORT.md)。
- **r91**：`staged-probe.py` 在最终包上从「`.git`/暂存/对象三消失」转为「三者保留、A 可读回、B 逐字节保留」；超时与提前失败两条桌面探针从「锁被删、后代继续写」转为「`timeout-unconfirmed` / `init-unconfirmed`、锁与现场保留」；确认终止对照仍为「子进程死、锁释放、无迟到写」；桌面 e2e 13 通过（含无 Git 失败恢复 `git-unavailable`）、打包副本编辑器启动失败后「打开站点」找回同一 HEAD。工作树继承 r90 交付态、未暂存未提交。见 [r91 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r91-repair/REPORT.md)。
- **r92**：`first-commit-probe.py` 从「首提交含外部暂存 A」转为「HEAD 只含本轮路径、索引仍是 A、`cat-file` 读回 A、工作区 B 不变」；`staged-probe.py` 仍保留 `.git` 与 A；`desktop-cwd-probe.mjs` 的超时/提前退出两条路从「锁删、迟到写」转为「锁与现场保留」；确认终止、外部锁替换、随包 Git 缺失与编辑器失败恢复均由定向/e2e 覆盖；桌面 e2e 13 通过。见 [r92 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r92-repair/REPORT.md)。
- **r93**：三条主对话红证先在 r92 最终包（整体改名封存，指纹与 r92 报告一致）上逐项复现，再改代码：
  - `desktop-helper-image-probe.mjs`（逐字节未改）在最终包上两路均为「写进程已结束、锁正常释放、无迟到写入」，r92 包上仍是「写进程存活、锁已删、迟到写入」；
  - `git-hook-head-probe.py`（逐字节未改）从「退出 4 但 HEAD 已存在、外部文件可读回」转为「退出 4、站点无首提交、外部文件读不回、索引仍是 A、工作区 B 原样」；
  - `git-reset-boundary-probe.py` 留作红证：它挂在 `git reset` 这个已撤销的步骤上，触发点不再出现（这正是「步骤已撤销」的证据），由两条新写的等价竞争探针覆盖同一窗口——持锁期间他人试图暂存同一路径（10/10 全过）、加锁之前他人已暂存（11/11 全过）。
  - 新增 Git 探针六场景（含上述两条与 r92/r91 回归、正常空站）在源码内核与最终包内核上各跑一遍，均 56/56 全过；桌面圈护探针在源码产物与包内代码上各 51 项全过；`pnpm test:desktop` 13 通过（含安装包副本新建→编辑→关闭→重开、桌面关闭后 `psb.cmd` 接手、安装包失败保护）；源码 `psb init` 一笔提交，随包 Git 与系统 Git 读到同一提交与同一作者，五条 AI 只读命令全部退出 0，正式命令入口 `check` 通过、建合集成功并使历史 1→3（后续提交沿用用户身份）。
  - 门禁：`pnpm check` 3618 通过 / 1 失败 / 2 跳过，唯一失败仍是 r91、r92 都记录过的继承项 `tests/unit/media/local-photo-manifest.test.ts:128`（缺示例产物 `dist/zh-CN/index.html`），与本轮改动零交集；`pnpm docs:check` 十条规则全绿；`git diff --check` 零输出。见 [r93 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r93-repair/REPORT.md)。
- **r94**：两处阻断先在 r93 最终包（整体改名 `0.0.0-ef29e08-r93-sealed`，manifest `f446b8fa…`、内核 `a3f96019…` 与 r93 报告一致）上按主对话原件复现：
  - `switch-unborn-observed.json`：`initExit=4`、`symbolicAfter=refs/heads/audit-user-branch`、`refs/heads/master` 与审计分支都无提交、HEAD 已含 `project.json`——首提交确实写进了被切入的分支；
  - `held-candidate-file-observed.json`：`initExit=4`、`headHasProjectJson=true`、`projectJsonExists=false`、20 个已提交文件在 `git status` 里显示为删除——清理异常回滚了已转正站点；
  - r94 等价探针（旧 switch 探针因转正改为交互事务而不再触发注入点，副本另存）：`switch-unborn` 两组引用都无提交、HEAD 保留外部指向、冲突报告且现场整体保留；`target-created` 外部历史原样保留、无产品首提交；`normal` 恰一笔应用身份根提交；源码与最终包内核各 3/3。
  - `held-candidate-file` 三组：已对齐但候选仍被占用 → 退出 0、站点文件/HEAD/索引/用户暂存与锁全部正确、残留如实报告；未转正 → 退出 4、按未提交回滚、`.git` 与候选残留保留；已转正但索引未对齐 → 退出 4、站点文件与首笔历史整体保留、他人 `index.lock` 不动；源码与最终包内核各 3/3。
  - r93 六场景 Git 探针（旧包装器补 stdin 转发后另存为 `probes/r93-git-probes-r94.py`）在源码与最终包内核上各 56/56；桌面圈护探针源码 51 项、包内 `app.asar` 8 场景 0 失败；`pnpm test:desktop` 13 通过；`pnpm check`、`pnpm docs:check`、`git diff --check` 见 r94 报告 §8/§9。见 [r94 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r94-repair/REPORT.md)。
- **r95**：主对话 `post-ref-timeout-probe.py` 先在 r94 最终包（改名 `0.0.0-ef29e08-r94-sealed`，manifest `5c8bd15e…`、内核 `1f0628b5…`）上复现：
  - 慢路径 `initExit=4`、`HEAD` 有 `project.json`、盘上 `project.json` 不存在、`git status` 成批 `D`；及时放行退出 0、工作区干净。
  - r95 最终包慢路径退出 0，21 个树条目、16 份 Skill、版本清单与首页完整，`project.json` 的索引条目等于 HEAD blob，`git status` 为空；及时放行退出 0。prepare 阶段拒绝退出 4 且无首提交；删除引用后 `unconfirmed` 退出 4、站点文件整体保留。
  - r94 分支切换/候选目录占用各 3 组、r93 六场景全部回归通过；`pnpm test:desktop` 13 通过；`pnpm check`、`pnpm docs:check`、`git diff --check` 见 r95 报告 §8/§9。见 [r95 证据报告](../../apps/site-runtime/review-assets/w16-f1-03-desktop-init-r95-repair/REPORT.md)。

## 11. 边界与未覆盖

- **干净 Windows 未实测**：没有可自动驱动的干净虚拟机/沙箱，本轮用「PATH 只有假 git + 空 Git 配置」模拟并单列结果；「无系统 Git、无 Node/pnpm 的干净机器」仍是保留验收项。Windows Sandbox 的启停需要管理员且为交互式 GUI，未纳入自动验收。
- **孤儿归属是保守启发式**：D-257 只把「命令行引用站点根目录」的孤儿当作可能写者；D-259 再纳入 node/git/sh 等写运行时映像。**D-260 起这条路线整体撤销**：初始化的整棵写进程树由 Windows 作业对象圈护，「确认停止」问系统而不是猜进程表。剩余的系统级逃逸（计划任务 / WMI / 提权启动创建的进程）不在作业内，遇到时保留锁与现场仍是明确选择的失败方向。
- **候选阶段的钩子可见性（r93 明写）**：首提交的钩子在候选目录里运行，它按相对路径写进 `.git/` 的内容照样保留，但用 `git config --local` 写的配置随候选目录删除；直接放进 `.git/hooks` 的本地钩子在这一阶段不运行，用户 Git 配置指定的 `core.hooksPath` 照常生效。要拦首提交，应通过 `core.hooksPath` 或全局/系统配置挂钩子。
- **sha256 对象格式（r93）**：真实索引尚不存在时，影子索引的空底按仓库的对象格式生成校验和；该路径由单测覆盖，未在真实用户机器上复现过「用户把全局对象格式改为 sha256」的完整场景。
- **转正边界的保护范围（r94 明写）**：prepared 事务用 Git 自己的 `HEAD.lock` 与原目标锁挡住 Git 介导的符号引用切换；绕过 Git 直接改写 `.git/HEAD` 的进程不在锁的保护范围（任何 ref 锁都不防这一层）。这类越界写入会在持锁后的字节复核或转正后复核中被发现，结果按 `head-moved` 整体保留，不会把首提交写进被切换的分支。Git 2.55 的 `update-ref --stdin` 不允许同事务 `symref-verify HEAD` 再更新其 referent（`multiple updates for 'HEAD'`），因此没有采用该形态。
- **超时后的残余写者（r95 明写）**：超时路径只能按引用现状判读；即使超时时原目标暂时不存在，也可能有仍存活的钩子/子进程稍后写入，因此不在超时路径判 `not-committed`，统一按 `unconfirmed` 整体保留。`kill` 可能只终止直接子进程，钩子进程的生命周期不由产品控制；这类残留进程不影响「已写入」判读，但会作为未覆盖项留在证据报告中。
- **提交后的写进程确认（r97 明写）**：committed 钩子可能仍活着；产品无法凭引用已写入就确认整棵写进程树已停止，因此超时一律 `unconfirmed` 并保留锁。只要钩子/子进程仍存活，锁就不释放；确认停止后的正常成功才释放。钩子进程的杀害与回收不在产品控制范围，属于已明写的未覆盖边界。
- **补装系统 Git 对照为同机模拟**：同一站点分别用随包 Git 与系统 Git 读取，提交 ID 一致；未在真正后装 Git 的机器上复测。第三方 AI 是否自动识别应用私有 Git、是否显示自己的 Git 面板，本轮只验证外部进程调用正式入口，不替第三方工具下结论。
- 真实用户账户下的 SmartScreen/杀软、原生目录选择器（自动化用受控替身）、F2 正式风格准入、双站切换、签名、自动更新与生产发布均不在本轮；F1-B 整体验收、F1、S7/W16 与生产放行不由本 ADR 关闭。
