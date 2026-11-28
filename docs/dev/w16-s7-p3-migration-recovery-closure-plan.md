---
title: W16 S7 P3 显式迁移与恢复最小闭环——实施计划
summary: AAAA 授权下的单树三里程碑实施计划：preimage 落 migrations/<id>/preimage、专属迁移 Git 提交（隔离 index）、只读检查与显式恢复、第三种编辑全量预检阻断、Studio 最小入口
status: living
updated: 2026-11-16
sources:
  - docs/ROADMAP.md
  - docs/specs/project-layout.md
  - docs/specs/diagnostics.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-migration-recovery-closure-stage-brief.md
---

# W16 S7 P3「显式迁移与恢复最小闭环」实施计划

> **历史实现计划，不安排继续扩展。** 候选与验证材料保留；新建流程不得走历史迁移，首发不依赖本计划完成。见 [ADR-0081](../adr/0081-w16-first-release-single-project-format.md)。

## 1. 目标

按用户 AAAA 授权闭合四个产品缺口（前片事实核对矩阵 G05/G06/G07）：

1. **Q05-A**：迁移成功后受影响文件的 preimage 真实落在 `migrations/<migrationId>/preimage/`（冻结规格 project-layout §15 已要求该路径进 Git），含项目配置与页面正文/元数据，不含照片字节。
2. **Q06-A**：迁移成功后自动生成**专属**用户项目 Git 提交——只纳入本次迁移应记录的 `project.json`、受影响页面与 `migrations/<id>/` 材料；不夹带、不清掉用户已有暂存；历史记录失败不得假报完整成功，保留现场并提供明确重试途径。
3. **Q07-A（入口）**：Studio 只读检测 + 提示 + 显式检查/确认恢复；`open` / `state` / 检查不改盘，不默认自动恢复，不自动解锁或绕过占用。
4. **Q07-A（冲突）**：盘面出现既非 preimage 也非 next 的第三种编辑时，恢复必须在覆盖前阻断，保留全部现场并列出全部冲突文件；本轮不做逐项覆盖选择界面或冲突比较编辑器。

非目标（明确不做）：Q08 混合版本修复、P4 风格族、兼容退场、全局保存自动提交、跨机恢复承诺、真实网络发布；开发树不提交/合并/推送。

## 2. 权威与现状差额

| # | 权威说法 | 当前实现事实 | 差额 |
| --- | --- | --- | --- |
| 1 | project-layout §15：`migrations/<id>/` 含 `manifest.json` 与 `preimage/`，进 Git | apply 把 preimage 写 `.txn/<id>/preimage/`（gitignored）；`migrations/<id>/` 只有审计 manifest | G05：preimage 位置不符，且不进 Git |
| 2 | project-layout §15：迁移顺序以「Git 记录」收尾 | 迁移链零 Git 操作；init/content/link/build 三处助手不主动 add migrations 审计 | G06：迁移无专属历史记录 |
| 3 | recoverProjectMigration 存在但零产品入口 | Studio 只有 plan/apply；用户无法发现或收尾中断迁移 | G07：恢复不可达 |
| 4 | §15：失败/中断不删除现场 | recover 对 prepared/writing + 盘面非全 next 一律 restorePreimage 全量覆盖 | 第三种编辑会被覆盖（Q07 冲突-A 阻断点） |
| 5 | skill-commands §7 提交信息不含 UUID/时间戳 | —— | 专属提交信息不得含 migrationId（UUID 形态被 assertDeterministicMessage 拦截），绑定关系经提交树内的 `migrations/<id>/manifest.json` 表达 |

## 3. 架构取舍与备选

### 3.1 preimage 落点（Q05-A）

**选定**：apply 直接把 preimage 写 `migrations/<id>/preimage/`，事务 manifest 的文件记录指向它（`preimagePath` 形态不变，manifest 增加可选 `preimageBase: 'migrations'` 字段；缺省按旧语义读 `.txn/<id>/` 下的相对路径）。恢复/回滚按 `preimageBase` 选基目录。

- 备选 1（事务写 `.txn`，成功后复制到 `migrations/`）：被否——两次写盘、复制失败窗口、且「审计落盘=提交点」的 G08 裁决后复制会把成功迁移变成又一个待收尾状态。
- 备选 2（preimage 只留 `.txn`，Git 里只留审计）：被否——违反 §15 与 Q05-A 的随历史保留要求。
- 兼容：旧现场（preimage 在 `.txn/<id>/preimage/`）的 manifest 无 `preimageBase` 字段 → 按 'txn' 读，恢复语义不变；不开放混合盘面写入（新 apply 只写 migrations 基）。

### 3.2 专属 Git 提交（Q06-A）

**选定**：git-service 新增 `gitCommitPathsIsolated`——隔离 index 方案：

1. `rev-parse HEAD` → `parentHead`（无提交 = unborn-head，明确失败语义）；
2. `GIT_INDEX_FILE=<root>/.txn/<migrationId>/git-index` 下：`read-tree HEAD` → `add -- <paths>` → `write-tree` → `commit-tree <tree> -p <parentHead>`（信息走 stdin）→ `update-ref HEAD <new> <parentHead>`（CAS）；
3. 验证：`rev-parse HEAD === commitId`；`diff-tree --no-commit-id --name-only -r <commitId>` 的路径集合 === 预期；`cat-file commit` 父提交 === parentHead。

用户真实 `.git/index` 全程不被读写——已有暂存天然保持，不夹带。同路径冲突在提交前由调用方用只读 `gitStatus` 预检（暂存集合 ∩ 迁移路径 ≠ ∅ → 拒绝并列出）。

- 备选（复用现有 `gitCommit`，先 add 后普通 commit）：被否——普通 commit 会把用户全部既有暂存一并提交，正是执行令点名不得冒充隔离的旧助手。
- 身份：不读写任何 Git 配置；`user.name`/`user.email` 缺失时 commit-tree 失败 → `identity-missing` 明确语义，现场保留、配置后可重试。
- 幂等：重试前以 Git 本身为权威判定「已记录」——`git log --format=%H -- migrations/<id>/manifest.json` 的候选提交逐个 `git show <c>:migrations/<id>/manifest.json` 与盘面审计文件逐字节比对，命中即不再提交。update-ref CAS 失败（外部移动了 HEAD）时提交对象成为孤儿对象（不在任何分支历史），无害；重试以新 HEAD 为父重做。**「无重复提交」的语义 = HEAD 历史上恰含一个本迁移提交**，不承诺对象库唯一。
- 提交信息：`psb migrate: <summary>` + `- <key>: <value>` 正文（键值内容确定、无时间戳/UUID），过 `assertCommitMessage`。migrationId 不进信息，靠提交树内 `migrations/<id>/manifest.json` 绑定。
- 无仓库（`.git` 不存在）：`history: { status: 'unavailable', reason: 'no-repository' }`——如实报告不算完整成功，`psb init` 之外的用户自建仓或删除 `.git` 的项目可建仓后经恢复入口重试历史记录；工具不代替用户 `git init`。

### 3.3 状态三分与失败窗口

**选定**：以「盘面 + 审计 + Git」三层各自裁决，不合并成一个模糊 committed 标志：

| 层 | 判定 | 失败窗口 |
| --- | --- | --- |
| 盘面完成 | G08 既有：audit 落盘即提交点，全 next | audit 前失败 → 既有回滚；audit 后 → 保留 + recover 收尾 |
| 审计完成 | `migrations/<id>/manifest.json` = applied 且逐文件指纹可信 | 同上（G08 不动） |
| Git 已记录 | 权威判定 = 仓库历史里存在树中该迁移审计文件与盘面逐字节一致的提交；`.txn/<id>/git-result.json` 只是缓存展示 | 见 §3.4 失败窗口表 |

### 3.4 失败窗口表（实现必须逐条有语义）

| # | 窗口 | 行为 |
| --- | --- | --- |
| W1 | preimage 写 `migrations/<id>/preimage/` 失败 | audit 未落 → 既有回滚，迁移未发生 |
| W2 | 盘面文件写失败（audit 前） | 既有回滚 |
| W3 | 审计落盘失败 | 既有回滚（G08：audit 未落不判提交） |
| W4 | 审计后事务 committed 标记失败 | G08 既有：保持 applied，recover 补标 |
| W5 | 专属提交前置失败（无仓库 / 暂存同路径冲突 / `.git/index.lock` 被占） | 盘面+审计保持 applied；`history pending` + 明确 reason；现场保留 |
| W6 | read-tree / add / write-tree 失败 | 同 W5 |
| W7 | commit-tree 失败（身份缺失） | `history pending` + `identity-missing`；配置身份后重试 |
| W8 | update-ref CAS 失败（HEAD 被外部移动） | `history pending`；孤儿提交对象无害；重试以新 HEAD 为父 |
| W9 | git-result.json 写失败 | 不影响正确性；「已记录」以查 Git 为权威 |
| W10 | 恢复时第三种编辑 | 全量预检后阻断（收集全部冲突文件），零写入 |
| W11 | 恢复时产品锁被占 | 既有 locked 拒绝，不自动解锁 |

### 3.5 第三种编辑阻断（Q07 冲突-A）

**选定**：recover 在覆盖前对事务清单**全部**目标文件做指纹预检：当前盘面指纹 ∈ {sourceSha256（回滚目标），nextSha256（已是迁移后，G08 场景）}；否则记入冲突集。全部文件预检完再决定——有冲突就抛 `ProjectMigrationError`（reason `'edit-conflict'`，携带完整冲突列表），零写入。G08 三条件裁决（audit + 逐文件指纹一致 + 盘面全 next → committed）保持不变；「audit 未落 + 盘面全是 source/next 混合」仍按既有语义回滚。

- 备选（逐文件边检边覆盖）：被否——正是「前面已回滚、后面才发现冲突」的禁止形态。

### 3.6 恢复入口（Q07 入口-A）

**选定**：库层新增只读 `inspectProjectMigrations(root)`（零写入、零锁、不创建目录），Studio 新增两个路由：

- `POST /api/migration/inspect`（body `{}`）：只读检测，返回每个已知迁移的状态分类与冲突预检结果；
- `POST /api/migration/recover`（body `{ migrationId, confirm: true }`）：显式恢复/重试历史；服务端在产品锁内二次校验（不信任 inspect 的缓存结论），confirm 非 true 一律拒绝。

`open` / `state` / 既有检查入口零改动（不改盘属性由既有 G14 测试继续钉住）。恢复入口不自动解锁、不清理任何现场。

### 3.7 Studio UI

**选定**：沿既有迁移入口（`BlocksStyleCard`）扩展最小恢复提示：打开项目后只读 inspect 一次，存在未完成迁移或待记录历史时显示提示与冲突/失败详情，提供显式「检查」与「恢复」按钮（恢复前再显式确认）。不建任务系统、不做恢复中心；服务端二次校验兜底，不把按钮禁用当权限。

## 4. 文件白名单

**产品**：

| 文件 | 职责 |
| --- | --- |
| `packages/project-io/src/migration.ts` | preimage 落点改 `migrations/<id>/preimage/`；`preimageBase` 兼容字段；apply 集成专属提交与 `history` 结果；recover 全量预检 + `edit-conflict` |
| `packages/project-io/src/migration-history.ts`（新） | `inspectProjectMigrations`（只读检测）、`retryMigrationHistory`（锁内幂等重试）、Git 已记录判定 |
| `packages/project-io/src/paths.ts` | 新增 `migrationPreimageDirPath` / `migrationPreimageFilePath` 与 `.txn` 下 git 结果/临时 index 路径函数 |
| `packages/project-io/src/index.ts` | 导出新增函数与类型 |
| `packages/git-service/src/commands-isolated.ts`（新） | `gitCommitPathsIsolated`（隔离 index 专属提交 + 自验证） |
| `packages/git-service/src/index.ts` | 导出新函数 |
| `apps/studio/src/server/migration.ts` | inspect / recover / apply-history 接线 |
| `apps/studio/src/server/state.ts` | `StudioService.migrationInspect` / `recoverMigration` 方法 |
| `apps/studio/src/server/routes.ts` | `/api/migration/inspect`、`/api/migration/recover` 路由 |
| `apps/studio/src/ui/data/client.ts` | client 两个方法与返回类型 |
| `apps/studio/src/ui/features/templates/BlocksStyleCard.tsx` | 未完成迁移提示 + 检查/恢复入口 |
| `apps/studio/src/ui/features/page-editor/block-editor-messages.ts` | 新文案（i18n 快照函数既有形态） |

**测试**：`tests/unit/project-io/migration.test.ts`、`migration-recovery.test.ts`、`migration-commit-consistency.test.ts` 扩展；`tests/unit/project-io/migration-history.test.ts`（新）；`tests/unit/studio/server/migration.test.ts` 扩展；既有 e2e 链路按需扩展。

**文档**：本计划、`docs/adr/0079-*.md`（新）、`docs/specs/diagnostics.md`（§6 登记 `migration.edit_conflict` + §12 状态行）、`docs/architecture/studio-http.md`（两条路由）、`docs/ARCHITECTURE.md`（§2 D-229、§13 轮次）、`docs/ROADMAP.md`（§2/§4.5）、官方生成的 `docs/README.md`、工作树手记 `docs/records/2026-11-16-w16-s7-p3-migration-recovery-closure-工作树手记.md`。

**禁止面**：package.json / pnpm-lock.yaml、生产 registry、照片/字体/生成资产、旧事实矩阵与旧执行证据、memory、`apps/site-runtime` 四保护树。

## 5. 数据 / 错误 / 状态模型

### 5.1 事务 manifest（TransactionManifest）

```text
schemaVersion: 1（不变）
migrationId, status: 'prepared'|'writing'|'committed'|'failed'|'recovered'（不变）
files[]: { relativePath, sourceSha256, nextSha256, preimagePath }（形态不变；preimagePath 现在相对 migrations/<id>/）
preimageBase?: 'migrations'   ← 新增可选字段；缺省 = 'txn'（旧现场兼容）
```

### 5.2 审计 manifest（CommittedMigrationManifest）与 Git 结果

审计 manifest 内容不变（G08 冻结行为）。Git 结果缓存 `.txn/<id>/git-result.json`：

```text
{ schemaVersion: 1, migrationId, commitId, parentHead, paths: string[] }
```

### 5.3 inspect 状态分类

```text
每迁移一项：
  migrationId
  audit: { present: boolean, status?: 'applied' }
  txn:   { present: boolean, status? }
  disk:  'all-next' | 'all-source' | 'mixed' | 'third-party'（third-party = 存在第三种编辑）
  conflicts: [{ relativePath, actualSha256 }]   ← third-party 时非空（两侧指纹都不匹配，无需标注哪一侧）
  history: { status: 'recorded' | 'pending' | 'unavailable', commitId?, reason? }
    - recorded：仓库历史命中（或 git-result.json + 仓库复核命中）
    - pending：盘面/审计完成但 Git 未记录
    - unavailable：项目无 .git
  verdict: 'complete' | 'incomplete' | 'conflict' | 'history-pending'
```

### 5.4 错误信封

- 第三种编辑冲突：`ProjectMigrationError`，`reason: 'edit-conflict'`（reason 联合类型扩展值），`conflicts` 数组随错误携带；Studio 层映射为 `{ ok:false, errorKind:'diagnostics', diagnostics:[migration.edit_conflict ×N], value:{ migrationId, conflicts } }`。
- 诊断 code（ADR-0079 登记，diagnostics.md §6 + §12 镜像）：`migration.edit_conflict`，severity `error`，params `{ migrationId, actualSha256 }`，target `{ kind: 'project', id: <冲突文件相对路径> }`（页面文件为 `{ kind: 'page', id: <页面 id> }`）。
- history pending 不造新诊断 code：apply/recover 成功信封 `value.history` 分层如实承载 `{ status:'pending', reason, detail }`。

### 5.5 专属提交信息

```text
psb migrate: <summary（不含时间戳/UUID，内容派生）>

- pages: <pageCount>
- project: <sourceProjectSha256 前 16 位十六进制>
```

## 6. 锁与外部变化

- apply 全程（盘面 + 审计 + 专属提交）在 `withProjectLock` 内；Git 失败不回滚盘面（audit 已落）。
- recover / retry 历史都在产品锁内做真正写前复核；inspect 只读、不取锁（避免「只读入口被锁卡住」；读到中间态就以中间态如实呈现）。
- Git 仓库本身不受产品锁管：HEAD/暂存的外部并发变化由 CAS（update-ref 第三参数）与提交前暂存预检把守，失败进 W5/W8 窗口。
- 外部编辑盘面：G08 既有指纹裁决 + §3.5 全量预检。

## 7. 原子步骤（实现顺序）

1. **红测先行**：先在现有测试上写关键失败用例（preimage 位置、edit-conflict 阻断、隔离提交、幂等重试），旧实现上确认红。
2. git-service `gitCommitPathsIsolated` + 单测（真实临时仓）。
3. project-io：paths 增量 → migration.ts preimage 落点 + preimageBase + edit-conflict → migration-history.ts（inspect / retry）。
4. Studio 服务端：migration.ts → state.ts → routes.ts。
5. Studio UI：client.ts → 文案 → BlocksStyleCard。
6. 全量验证（§8），文档定稿，封存。

## 8. 验证命令

```powershell
$env:CODEBUDDY_SAFE_DELETE_ENABLED='0'
# 定向（先新测试，后回归）
pnpm exec vitest run tests/unit/project-io/migration-history.test.ts --reporter=verbose
# 原六文件原组合（继承 40 通过，不以替换组合凑数）
pnpm exec vitest run tests/unit/project-io/migration.test.ts tests/unit/project-io/migration-recovery.test.ts tests/unit/project-io/migration-commit-consistency.test.ts tests/unit/project-io/open-readonly-boundary.test.ts tests/unit/studio/server/migration.test.ts tests/unit/studio/server/open-readonly-boundary.test.ts --reporter=verbose
# 相邻回归
pnpm exec vitest run tests/unit/git-service tests/unit/project-io/lock.test.ts tests/unit/project-io/atomic.test.ts --reporter=verbose
# G09 / G14 库层与 HTTP 回归
pnpm exec vitest run tests/unit/project-io/mixed-version-boundary.test.ts tests/unit/studio/server/mixed-version-boundary.test.ts tests/unit/project-io/open-readonly-boundary.test.ts tests/unit/studio/server/open-readonly-boundary.test.ts --reporter=verbose
# 全量
pnpm check
# 文档门禁（定稿后串行）
node scripts/check-agent-docs.mjs --write-index
pnpm docs:check
git diff --check
```

隔离浏览器链路：按既有 Playwright 配置（不下载浏览器、不取外部素材）；环境缺失则如实留阻断记录。

## 9. 逻辑提交切片（仅说明实现顺序，不授权开发树实际提交）

1. git-service 隔离提交能力 + 测试；
2. project-io preimage/恢复语义 + 测试；
3. project-io 历史检查/重试 + 测试；
4. Studio 服务端路由 + 测试；
5. Studio UI 接线；
6. 文档与登记。

## 10. 回滚

全部改动走仓外封存补丁；真树只 `git apply --reverse --check` 预检，不实际回滚。实际逆向/正向在 `core.autocrlf=false` 的仓外普通副本逐 bytes/SHA 核对，missing/different/extra 三表全空为准。

## 11. 验收清单

- [ ] 新迁移 preimage 真实落 `migrations/<id>/preimage/` 且含 project.json 与全部页面，不含照片字节；
- [ ] 旧 `.txn` 现场（无 preimageBase）恢复语义不变（兼容用例）；
- [ ] 专属提交真实存在：提交对象、父提交、变更路径集合、blob 内容全部验证；
- [ ] 非空且无关既有暂存前后逐字节保持；同路径冲突拒绝并列出路径；
- [ ] 身份缺失 / HEAD 外移 / index.lock 占用 → history pending 明确语义，配置/处理后重试成功且 HEAD 历史恰一个迁移提交；
- [ ] G08 主窗口/审计未落/committed 写点失败用例全部保持绿；
- [ ] 第三种编辑：全量预检阻断、列出全部冲突文件、全树零覆盖；处理后确认恢复成功；重复恢复幂等；恢复后新编辑保留；
- [ ] inspect 逐入口只读（零写入、零目录创建）；未 confirm 拒绝；锁占用拒绝且不解锁；
- [ ] 过期检查（inspect 后盘面变化再 recover）→ 锁内二次校验拒绝或如实冲突；
- [ ] Studio 真实回环 HTTP + 隔离浏览器交互：检测→检查→确认→成功/冲突/历史失败重试；
- [ ] 诊断 `migration.edit_conflict` 走登记链（ADR-0079 + diagnostics.md §6/§12）；
- [ ] 保护面 693 文件 / 6678906 B / 聚合 e63840ce… 不变；48 链接在本树；包锁不改；
- [ ] `pnpm check` / docs 门禁 / `git diff --check` 全过，索引幂等。
