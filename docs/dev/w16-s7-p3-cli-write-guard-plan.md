---
title: W16 S7 P3「CLI 源文件写入口只读防护」实施计划
summary: W03/W04 七写动作十五写子分支在锁内首步接包内共享源写版本门；真实 CLI main 入口守卫 + 受控算法回归 + 两迁移文件；写域、原子步骤、验证命令、逻辑切片、验收清单与自检
status: draft
date: 2026-11-12
---

# W16 S7 P3「CLI 源文件写入口只读防护」实施计划（W03/W04）

## 1. 目标与政策边界

### 1.1 目标

只关闭 G01 全入口写面事实复核（`docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json`，
C12～C18，新发现 W03/W04）坐实的 **7 个 CLI 写动作 / 15 个写子分支**在合法 v1 项目上的
实际源写路径：每个写入口的**既有 `withWriteLock` 回调首个业务步骤**接一道包内共享的
CLI 源写版本门，锁内重读当前 `project.json`，非 v2 一律拒写且零副作用。

政策依据是既定 v1 只读政策，不是新裁决：`ADR-0078` / D-227、`data-model.md` §11.3-5、
`skill-commands.md` §11.3 前半（后半点名 `check` / `build` 不构成 content / link 豁免）。
模板 W01/W02 及 R1/R2/R3、F1 已通过主对话独立验收
（`docs/dev/w16-s7-p3-template-write-guard-master-acceptance.md`）。本片不重新询问是否
豁免 CLI、不改冻结契约、不新开 ADR。

### 1.2 范围内（15 个写子分支）

| 编号 | 动作 | 分支 | 数量 | 矩阵 |
| --- | --- | --- | --- | --- |
| W03-1 | `content work create` | `single` / `series` | 2 | C12 |
| W03-2 | `content work delete` | 共用 `runTrashCommand` | 1 | C13 |
| W03-3 | `content collection create` | 单一 | 1 | C14 |
| W03-4 | `content collection delete` | 共用 `runTrashCommand` | 1 | C15 |
| W03-5 | `content hide` | work / collection / page | 3 | C16 |
| W03-6 | `content restore` | work / collection / page | 3 | C17 |
| W04 | `link set` | work / collection / nav / page | 4 | C18 |

合计 6 + 1 = 7 动作，11 + 4 = 15 分支。

### 1.3 范围外（不得顺手改）

`content list` / `show`、`session`、`check` / `verify`、`build`、`publish`、`export`、`init`、
Studio 全部写面、模板两写点、生产 loader、`project.ts` 的 `versionGate`、`lock.ts` 的锁用途、
`main` / `args` / `program` / CLI 包导出、`project-io`、`git-service`、`core-schema`、事务、
原子写与回收区算法。初始合法 v2 / 未来版本在 CLI 既有上游层的实际拒绝**原样保留**；
不开放真实 v2 CLI 写入，不裁决 Q03。

### 1.4 不得宣布

本片不自行宣布 G01 / S7 / W16 关闭或生产放行。仍开放 P-A、Q03、G09、Q08、Q01、
P4 与 B-02 等原事项。

## 2. 开工核验（本执行对话实测，2026-11-12）

| 项目 | 实测 | 结论 |
| --- | --- | --- |
| 分支 / HEAD | `feat/w16-s7-p3-cli-write-guard` / `ef29e08581c124ae2ff48f40c2bfced289c624a0` | 与交接一致 |
| `status --porcelain -z -uall` | 61871 B、1183 项、SHA `5739e072…` | 与 `accepted-source-status.z` 逐字节一致 |
| 继承完整视图 | `accepted-source-manifest.json` 的 1948 文件逐文件 bytes + SHA 复算，mismatch 0 | 全部继承成果保留 |
| 保护面四树 | 693 文件 / 6678906 B；相对路径原字符串排序后拼各文件 SHA hex 再 SHA = `e63840ce…` | 与回执一致（算法已实算确认） |
| 工具链 | 显式 Node `E:/software/develop/envs/nodejs-24.11.1/node.exe` = v24.11.1；corepack pnpm = 12.14.0；本树 TypeScript 6.0.3、Vitest 5.0.5 | 与交接一致；PATH 前置必须用 MSYS 形式 `/e/software/...` |
| `pnpm check` | 首跑 EXIT 1（宿主 `safe-delete` shim turn 阈值 50 拦截产品 `.lock` 释放，555 例连带失败）；`CODEBUDDY_SAFE_DELETE_ENABLED=0` 复核 **EXIT 0，214 文件 3127 passed + 1 skipped** | 环境干预，非产品缺陷；两份日志均保留 |
| `pnpm docs:check` | 首跑 EXIT 1（首跑残留 `tests/.tmp/migration-recovery/**/.txn/preimage` 相对链接被规则 1 扫到）；把该 gitignored 测试残留**整体移出**仓外保留后复核 **EXIT 0** | 残留不属于继承清单（manifest 含 0 项），未删除任何继承成果 |
| `git diff --check` | EXIT 0 | 通过 |
| 测试后状态 | 61871 B / SHA `5739e072…` | 零漂移 |

仓外证据根目录：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-cli-write-guard-work-20261112/`
（本轮新建，不覆盖主对话 `…-handoff-20261112/`）。真前像与 SHA 清单见该目录
`preimages/` 与 `preimages-receipt.json`（8 份既有文件逐字节前像 + 6 份新增无前像清单）。

## 3. 代码链逐动作审计（当前树，修改前）

### 3.1 公共上游顺序（锁外，全部保留）

1. `main(argv, deps)` → `parseInvocation`（`args.ts`）：参数形状 / 缺失 / 枚举越界先回 `usage`（退出码 2）。
2. 命令层 `versionGate(root)`（`project.ts`：`readSchemaVersion`，`supported = SUPPORTED_SCHEMA_VERSION = 1`）：
   `schemaVersion > 1` ⇒ `version`（退出码 6）。合法 v2 与未来版本在 CLI 写动作的这一层即被拒。
3. `isProjectRoot(root)`（`locate.ts`，只看 `project.json` 是否存在）：非项目 ⇒ `precondition / not-a-project`。
4. `withWriteLock` → `waitForWritable` → `resolveWritePermission`（默认 `purpose: 'project'`，
   `supported = 1`）：他人 `.lock` ⇒ `locked`（3）；`--wait` 只做只读轮询，不写、不删、不改 mtime。
5. **锁内回调**：回调第一个语句即新门（本片新增），之后才是 loader / 业务 / 写盘 / Git。

### 3.2 逐动作表

| 动作（分支） | 锁前读取（顺序） | 锁内第一步（现状） | 源写 | Git / manifest |
| --- | --- | --- | --- | --- |
| work create（single / series） | `versionGate` → `isProjectRoot` | `loadLayers(root)`；随后 collection / asset 存在性、`newId()`、`now()`、`WorkSchema` | `writeTextAtomic(content/works/<id>.md)`；`appendWorkToCollection` 写 `content/collections.json` | `commitChanges('content work create')` |
| work delete | `isBlockProject`（`readSchemaVersion` + 原始 JSON；命中则 `readPageDocuments`、`loadContentTolerant(skipPages)`、`checkBlockDeletion`）→ `versionGate` → `isProjectRoot` | `const input = { id, deletedAt: now() }` → `moveWorkToTrash` | `trash.ts`：`mkdir(.trash/…)`、清单 `writeTextAtomic`、源文件移除、`collections.json` 回写、必要时 `.gitignore` | `commitChanges(record.command)`；`patchTrashManifestCommit` 回填 `.trash/manifest.json` 的 `commit` |
| collection create | `versionGate` → `isProjectRoot` | `collectionsFilePath` + `readRawCollections`；随后 parent 校验、`newId()`、`CollectionSchema` | `writeTextAtomic(content/collections.json)` | `commitChanges('content collection create')` |
| collection delete | 同 work delete（共用 `runTrashCommand`） | 同 work delete，`moveCollectionToTrash` | `trash.ts`：`mkdir`、快照 `writeTextAtomic`、`collections.json` 回写、清单 | `commitChanges`；`patchTrashManifestCommit` |
| hide / restore × work / collection / page | `versionGate` → `isProjectRoot`；**`--type page` 另有锁外**读 `content/pages/<id>.md` frontmatter（首页 ⇒ `usage`；ENOENT ⇒ `not-found`） | `setWorkWithdrawn` / `setCollectionWithdrawn` / `setPageWithdrawn` | `writeTextAtomic` / `writeFrontMatter`（作品、合集或页面文件） | `commitChanges('content hide' | 'content restore')` |
| link set 四 mode | `versionGate` → `isProjectRoot`（**versionGate 在取锁前**） | `loadLayers(root)` → `switch (mode)` | work / collection ⇒ `writeTextAtomic(content/collections.json)`；nav ⇒ `writeProject(root, …)` 写 `project.json`（**旧 v1-only 读写**）；page ⇒ `writeTextAtomic(content/pages/<id>.md)` | `commitChanges('link set')` |

### 3.3 三处必须如实记录的既有事实

1. **删除的 v2 引用预检查早于 `versionGate`**：`runTrashCommand` 的 `isBlockProject` 分支在
   合法 v2 盘面（schema 必带 `site.styleFamily`）必然命中，因此删除动作的「坏 JSON / 未来版本 /
   合法 v2」首次命中层不能与其余六动作合并描述；逐动作实测后写入证据。
2. **hide / restore 的 page 首页 / 不存在页面检查在锁外**：新门在锁内，不改变这两条既有优先级。
3. **link nav 另有旧 `readProject` / `writeProject`**：受控算法回归里该适配是必需的，
   且旧 `writeProject` 最终落 v1 形状，须精确断言并声明仅记录受控环境旧算法、不批准降版。

### 3.4 审计矩阵是历史

`docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json` 与其证据、验收、兼容 / provenance
矩阵均为审计时点历史事实；本片实现后**不改写**这些文件。

```mermaid
flowchart TD
  A[main argv/deps] --> B[parseInvocation: usage 2]
  B --> C[versionGate supported=1: version 6]
  C --> D[isProjectRoot: not-a-project 2]
  D --> E[withWriteLock / resolveWritePermission: locked 3]
  E --> F[锁内首个业务步骤: 新 CLI 源写门]
  F -->|v1 或读不出有效文档| G[precondition invalid-state path project.json 退出码 2]
  F -->|读盘抛错| H[env io-error 退出码 4 经 ioFailureOf]
  F -->|kind=v2| I[loader / 业务校验 / 写盘 / Git / manifest]
```

## 4. 架构取舍

### 4.1 门的位置

选「**既有写锁回调内首个业务步骤**」，理由：

- 判定必须用**这次锁内重读**的当前盘面，不能用锁外 `versionGate` / open 缓存 / 外层版本；
- 不把门提前到取锁前，否则 `locked` 优先级会被改写（红线：保留原参数、项目根、锁外读取、
  版本上限、锁冲突与业务预检查的既有顺序）；
- 共用函数（`runTrashCommand` 两个删除、`runHideOrRestore` 六个 hide/restore 分支、
  `runLinkSet` 四 mode）**各只接一次门**，不复制算法、不按实体分叉。

### 4.2 门的形状（唯一新增机制）

`content-shared.ts` 增加包内共享函数（例如 `cliSourceWriteGate(root)`）：

1. `readProjectDocument(root)`（`@psb/project-io` 公开导出）读锁内当前真实文档；
2. `!document.ok || document.value.kind !== 'v2'` ⇒ `preconditionError('invalid-state', PROJECT_FILE_NAME)`；
   既有 `envelope.ts` 映射为 `errorKind: 'precondition'`、`exitCode: 2`，
   载荷精确为 `{ reason: 'invalid-state', path: 'project.json' }`；
3. 读取抛错 ⇒ 复用本文件既有 `ioFailureOf(error)`（既有 `env` 封闭 reason）；
4. 不新增 `errorKind` / `reason` / 诊断 code / 公共包导出；`packages/skill-cli/src/index.ts`
   是显式导出清单，不 re-export `content-shared`，故新增模块内导出不扩大公共面；
5. 这不是另一套写权限判定器，`resolveWritePermission` / 锁用途零改动。
   必要时只最小同步 `content-shared.ts` 文件头职责注释。

### 4.3 调用点（三文件、五处）

| 文件 | 调用点 | 覆盖分支数 |
| --- | --- | --- |
| `content.ts` | `runWorkCreate` 的 withWriteLock 回调首行 | 2 |
| `content.ts` | `runTrashCommand` 的 withWriteLock 回调首行 | 2 |
| `content.ts` | `runCollectionCreate` 的 withWriteLock 回调首行 | 1 |
| `content.ts` | `runHideOrRestore` 的 withWriteLock 回调首行 | 6 |
| `link.ts` | `runLinkSet` 的 withWriteLock 回调首行（早于 `loadLayers` 与四 mode 分派） | 4 |

回调内统一 `const gate = await cliSourceWriteGate(root); if (gate !== null) return { failure: gate };`，
其余锁内代码一行不动。

## 5. 写域白名单与禁止面

### 5.1 产品写域（恰三文件）

1. `packages/skill-cli/src/commands/content-shared.ts`
2. `packages/skill-cli/src/commands/content.ts`
3. `packages/skill-cli/src/commands/link.ts`

### 5.2 测试写域

- 新增 `tests/unit/skill-cli/cli-source-write-guard.test.ts`（真实 `main(argv, deps)` 入口守卫）；
- 新增 `tests/unit/skill-cli/cli-source-write-algorithm.test.ts`（受控算法回归）；
- 允许迁移的既有主文件：`content-commands.test.ts`、`link-set.test.ts`；
- `lock-matrix.test.ts` **默认只复跑、不改**；如实测确被本片影响，按 §6.5 例外流程处理。

### 5.3 文档写域

- 新增本计划、`…-evidence.md`、`…-handoff.md`、
  `docs/records/2026-11-12-w16-s7-p3-cli-write-guard-工作树手记.md`；
- `docs/ROADMAP.md` 仅 §2 本片事实段 + §4.5 末句最小同步；
- `docs/README.md` **只能**由 `node scripts/check-agent-docs.mjs --write-index` 生成。

### 5.4 明确不改

冻结规格、ADR、历史审计矩阵、兼容 / provenance 矩阵、以前片证据与验收记录、
`helpers.ts`（公共测试脚手架）、`apps/site-runtime` 四树、`package.json`、`pnpm-lock.yaml`、
Studio content / import / template、`black-gold/family.json`、依赖清单、Git 服务与 schema。

## 6. 原子步骤与证据纪律

### 6.1 步骤序列（严格按序）

1. **计划先行**：本文件 + 仓外真前像 / SHA（已完成，见 §2）。
2. **红**：只新增 `cli-source-write-guard.test.ts`，用**旧产品**跑定向命令，保存完整首败日志；
   冻结测试源 SHA、命令、夹具源。逐条按**实际首先失败断言**互斥归类：
   缺门 / 夹具 / 断言 / 继承后果。
3. **绿**：只改三份产品文件（§4.2、§4.3），**原命令**转绿。若测试源中途变动，
   必须重建同源证据，不拼接中间版红与终版绿，不覆盖旧日志。
4. **受控算法**：新增 `cli-source-write-algorithm.test.ts`，迁移映射见 §7.3。
5. **迁移**：改 `content-commands.test.ts` / `link-set.test.ts`；`lock-matrix.test.ts` 定向复跑。
6. **门禁**：按 §8 顺序实跑，定稿后必须是最终态门禁。
7. **文档**：evidence / handoff / 手记 / ROADMAP 最小同步 / 机械索引。
8. **保护面与回滚**：完整继承清单复核白名单 → 生成仅含本片文件的仓外精确回滚补丁 →
   真树 `git apply --reverse --check` → 仓外 `core.autocrlf=false` 普通副本实际逆向逐字节
   恢复前像、移除新增 → 正向重放与最终态逐字节一致 → 回执。

### 6.2 补红边界

如需补红，只在**仓外完全隔离的普通副本**（依赖 realpath 全部在副本内）进行；
真实树不切回、不覆盖产品文件。禁止用 `reset` / `clean` / `checkout` / `restore` / `stash`
覆盖或隐藏继承成果。

### 6.3 证据分列（三层，不得混称）

| 层 | 含义 | 不得写成 |
| --- | --- | --- |
| 真实入口 | 经生产 `main(argv, deps)` 实跑，零产品模块 mock；真实文件 / 产品锁 / 项目读取 / Git | 「已观测操作系统进程退出」（未起独立进程） |
| 受控算法 | 局部替身放行旧上限层 / 锁层 / loader 版本适配 / link nav 旧 readProject；门、业务、写盘、Git 真实 | 「真实 v2 / CLI 写权限已开放」 |
| 静态依据 | 调用链、代码行号、退出码表推导 | 「已实测到该层」 |

### 6.4 逻辑提交切片（不实际提交，供汇流）

1. 计划与前像；2. 守卫红测与首败；3. 三文件产品实现；4. 受控算法与两迁移文件；
5. 门禁证据；6. 文档与索引；7. 保护面与精确回滚回执。

### 6.5 其他既有测试受影响的例外流程

先保留首败日志、因果链、真前像，在本计划追加说明后，**仅迁移受影响部分**；
不得借机改公共 `helpers.ts` 或业务实现。无法在 §7.2 适配边界内保留的实测回归，
如实列为阻断并交主对话，不自行增加替身。

#### 6.5.1 本片实测例外执行记录（首败已保留后补写）

真实首败：`migration-first-fail.log`（仓外），命令为三文件定向组合，EXIT 1，
3 文件 / 61 例：31 failed / 30 passed。逐例首败断言映射见
`migration-first-fail-plain.log`，互斥归因如下：

| 文件 | 失败例数 | 首败形态 | 归因 | 处置 |
| --- | --- | --- | --- | --- |
| `content-commands.test.ts` | 16 | `2→0`（9）、`invalid-state→not-found`（4）、`2→1`（2）、`--collection→--assets`（1） | 合法 v1 写请求 / 锁内业务拒绝被新门先拒 | 按 §7.3 迁 `cli-source-write-algorithm.test.ts`，业务断言逐条保留 |
| `link-set.test.ts` | 11 | `2→0`（5）、`invalid-state→parent-cycle / invalid-parent / nav-slot-occupied / not-found`（4）、`precondition→usage`（1）、`undefined→--slot`（1） | 同上 | 同上 |
| `lock-matrix.test.ts` | 4 | `2→0`（2，准备阶段 `expect(created.code).toBe(0)`）、`2→3`（2，准备失败后 `collectionId='undefined'` 使后续请求在锁外 usage/2） | **准备阶段**经 `content collection create` 造合集被新门拒；锁断言与业务实现未受影响 | 仅把这 4 例准备改为直写 `content/collections.json`（本地 helper，用 `canonicalJson` + `writeTextAtomic`）；不改 `helpers.ts`、不动锁断言、不 mock 任何产品模块 |

四条用例：`content work create`、`content collection delete`、`link --work`、`link --collection`。
零改动边界：其余 57 例原样；`helpers.ts` 与三份产品文件不因此迁移而改动。首败日志、
真前像（`preimages/`）与本节说明保留，不覆盖、不删除。

## 7. 测试设计

### 7.1 `cli-source-write-guard.test.ts`（真实入口，零产品模块 mock）

固定装置：独立 v1 root（复制 `minimal` / `typical` 夹具后**直接写文件**准备实体，
不经 CLI 写动作，因为新门会拒）；准备完成后 `git init` + 一次夹具基线提交。
`makeDeps` 只注入时钟 / id / stdout（`newId` 可直接计数，不从「无 value.id」反推）。

必须覆盖：

1. **15 分支合法 v1 请求**：每条都有真实存在的对象 / 素材 / 父子关系 / 页面 / 模块文件；
   restore 准备「已撤下实体」，page 用非首页，link 用可发生实际变化的输入。
   精确断言 `ok:false` / `errorKind:'precondition'` / `{ reason:'invalid-state', path:'project.json' }`、
   返回码与 `envelope.exitCode` 都是 2、无成功 `value`、可注入处 `newId` 零调用。
2. **零副作用三层**：全树文件路径集合、逐字节、目录集合前后一致；显式断言原本没有的
   `.trash/` / `.txn/` / `.gitignore` 不被创建；另设预置 `.trash/manifest.json` 原字节对照、
   已有目录 / 原实体对照。产品 `.lock` 的正常临时取放**单独记录**（等释放后再比快照），
   不称为「从未创建任何文件」。
3. **真实临时 Git 基线**：准备完成后取 HEAD、index 字节、工作区状态、提交数、日志；
   拒写后全部保持；另覆盖 `--no-commit` 证明它不成为绕过门的方法。只读 Git 查询用
   `--no-optional-locks` 且直接读 index 字节，避免自身刷新 index 混淆观测。
   测试临时项目的 `git init` / 夹具提交是获准准备；**严禁提交本工程**。
4. **既有优先级**：解析层 `usage`、非项目、他人 process / session 锁、自有 session 锁、
   `--wait` 关键顺序；不删改他人锁，不把未退出的锁当作无副作用。
5. **坏 JSON / 未来版本 / 合法 v2 逐动作真实现状**：写明实际首先命中层与信封；
   删除两动作单列（v2 引用预检查早于 `versionGate`）。
6. **不存在 ID / 坏业务输入优先级对照**：与 15 条合法请求分列，证明不是被
   `not-found` / `usage` 抢先假证明版本门。
7. **三相连续**：至少 content 一路与 link 一路，同 root、同一保存的 `argv` / `deps`：
   自置产品锁 ⇒ `locked`；只释放自置锁 ⇒ v1 新门带 path 拒；外部显式准备合法 v2 后
   重发同 argv ⇒ 仍按原有上游规则拒写。升版是测试准备，原 v2 字节不被请求改动；
   明确「不是并发竞态实测」。
8. **只读回归**：`content list` / `show` 在 v1 仍可用；`session status` 默认事实陈述
   不因本片改成失败。不为只读测试开写权限。

### 7.2 `cli-source-write-algorithm.test.ts`（受控，文件头显著声明）

承接实测受影响的既有正向与锁内业务回归，**业务断言逐条保留**，禁止整文件跳过或把成功
断言改为拒写。独立文件明确声明不证明真实 v2 / CLI 写权限。

授权替身**仅限**下列最小集合，并列清单写入文件头；均通过 `actual` 展开保留其他真实导出：

1. CLI `versionGate` 旧上限层（放行合法 v2 的锁外版本门）；
2. `withWriteLock` 层（只放行锁权限；产品锁 / 权限判定器不改）；
3. `loadLayers` / `loadLayersTolerant` 的版本适配（每次经 `actual.loadContentTolerant` +
   `actual.loadAssetFiles` **动态真实读盘**，项目元数据复用预备阶段真实 v1 视图；
   不静态缓存集合、作品或资产）；
4. link nav 必需的旧 `readProject` 适配（v1 盘面透传真实读取，合法 v2 盘面回预备期
   真实 v1 元数据视图）。

`readProjectDocument`、**新源写门**、业务 / schema、真实写函数、Git / 回收区 / manifest
**一律不 mock**；合法 v2 盘面经真实新门。至少一条连续操作验证动态读盘。
相同替身下保留独立 v1 对照锚：真实新门拒写、loader / 算法 / Git 不被调用（能直接观测
才这样写）、盘面不变。link nav 受控旧 `writeProject` 最终落 v1：精确断言并明确仅记录
旧算法、不批准降版、不改生产写手。

### 7.3 原用例 → 去向 → 完整业务断言映射（初步，实测后定稿）

| 原文件 / 组 | 去向 | 保留的断言性质 |
| --- | --- | --- |
| `content-commands.test.ts` ① list（4）/ ② show（4） | 原处不动 | 只读目录卡、分页、坏文件、参数错、not-found |
| 同文件写动作的解析层 `usage`（缺 `--assets` / `--id` / `--type` 越界等） | 原处不动 | 参数解析优先级 |
| 同文件 `hide` 首页 `usage`、page 不存在 `not-found` | 原处不动 | 锁外检查优先级 |
| 同文件 ③ work create 两 happy + ghost asset / 无 collection | 迁算法文件 | 成功骨架、series 顺序、collections workIds、提交 subject；业务 `not-found` |
| 同文件 ④ work delete happy / 被引用拒绝 / ghost id | 迁算法文件 | 回收区路径、manifest、提交 subject、`work.missing`、not-found |
| 同文件 ⑤ collection create happy / ghost parent | 迁算法文件 | 缺省名、parentId、order、not-found |
| 同文件 ⑥ collection delete happy / has_children / follow 引用 / 缺 id usage | happy 与两业务拒绝迁算法；`usage` 留原处 | detached、成员作品保留、`has_children`、`delete_blocked_by_page` |
| 同文件 ⑪⑫ hide/restore 三实体 happy、ghost work/collection | 迁算法文件 | withdrawn 翻转、目录卡状态、文件保留、精确 value、not-found |
| `link-set.test.ts` 解析层 `usage`（缺 `--collection` / `--parent` 等） | 原处不动 | 参数解析优先级 |
| 同文件四 mode happy、锁内业务拒绝（parent-cycle / invalid-parent / nav-slot-occupied / `--modules` 内容 usage / not-found） | 迁算法文件 | before/after、盘上变化、既有业务拒绝形状 |
| `lock-matrix.test.ts` | 默认只复跑 | 他人锁 `locked`、只读命令不碰 `.lock` |

**注意**：`lock-matrix.test.ts` 有 4 条用例的准备阶段经 `content collection create` 造合集
（v1 夹具，期望退出 0）。加门后该准备会被新门拒。按 §6.5 先保留首败、因果链与真前像，
追加计划说明后仅把准备改为**直写夹具**（不改 `helpers.ts`、不动锁断言与业务实现）；
若复跑显示未受影响则零改动，如实记录。

## 8. 验证顺序与计数对账

### 8.1 固定命令形态

PATH 前置必须用 MSYS 形式，`CODEBUDDY_SAFE_DELETE_ENABLED=0` 是本机宿主 shim 的必需开关：

```bash
cd E:/project/code/Photography/w16-s7-p3-cli-write-guard
PATH="/e/software/develop/envs/nodejs-24.11.1:$PATH" CODEBUDDY_SAFE_DELETE_ENABLED=0 \
  E:/software/develop/envs/nodejs-24.11.1/node.exe \
  E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js <script>
```

定向测试用 `pnpm exec vitest run <files...>`（同环境前缀）；索引只跑
`node scripts/check-agent-docs.mjs --write-index`。

### 8.2 顺序

1. 新增守卫文件（旧产品红 → 新产品绿，同命令）；
2. 受控算法文件；
3. 两迁移文件 + `lock-matrix.test.ts` 定向组合；
4. `tests/unit/skill-cli` 全目录；
5. `pnpm check`；
6. 官方索引脚本 `--write-index`；
7. `pnpm docs:check`；
8. `git diff --check`。

定稿后必须是**最终态**门禁：所有文档、索引、产品、测试都落地后再跑一遍，
实际命令、EXIT、文件数 / 例数写进证据，计数由真实输出派生。

### 8.3 计数对账口径

基线 **214 文件 / 3127 passed + 1 skipped**。迁移移出 / 合并 / 新增逐项对账：
「测试声明数」与「参数化执行例数」分开写；定向组合与全目录的计数分别记，不互相冒用。

## 9. 文档、保护面与精确回滚

### 9.1 文档

- `plan`（本文）/ `evidence`（红绿归因、命令、计数、三层证据、未实跑项）/
  `handoff`（交主对话的边界、开放项、回滚）；
- `docs/records/2026-11-12-w16-s7-p3-cli-write-guard-工作树手记.md`
  （边界阻断与待拍板项，按 AGENTS.md §8）；
- ROADMAP §2 只插一段本片事实，§4.5 只在末句最小追加，不改写历史段落；
- `docs/README.md` 仅由索引脚本机械重生成。

### 9.2 保护面复核（开工 / 收尾各一次）

- 完整继承清单 1948 文件逐文件 bytes + SHA（本片允许差异仅在写域白名单）；
- 四树 693 文件 / 6678906 B，排序拼接 SHA = `e63840ce…`；
- `package.json`、`pnpm-lock.yaml`、Studio content / import / template、
  `black-gold/family.json`、compatibility `02981946…`、provenance `db49cb6f…` 保持；
- `black-gold` quarantined / license unknown / 0 blocks / 0 compositions / 0 fonts 不动；
- 根部无开发协调锁：不创建、等待、续期或释放。

### 9.3 精确回滚

从**真实继承前像**生成仅含本片文件的仓外补丁：

1. 真树 `git apply --reverse --check` 实跑；
2. 仓外 `core.autocrlf=false` 的普通副本实际逆向逐字节恢复前像、移除新增；
3. 正向重放与最终态逐字节一致；
4. 回执含完整路径 / bytes / SHA / 生成时间 / EXIT / 最终源视图；**仓内不嵌自身 SHA**；
5. 全部文档和索引定稿后才封存；封存后任何编辑另名重封，旧补丁 / 回执 / 日志不覆盖。

## 10. 验收清单

| # | 项 | 判据 |
| --- | --- | --- |
| 1 | 15 分支合法 v1 一律拒写 | 真实 `main` 入口，精确信封 + path `project.json` + 退出 2 |
| 2 | 零副作用 | 文件 / 字节 / 目录三层 + `.trash` / `.txn` / `.gitignore` 显式断言 + 预置 manifest 原字节 |
| 3 | Git 保持 | HEAD / index 字节 / 工作区 / 提交数 / 日志；含 `--no-commit` |
| 4 | 既有优先级 | usage / 非项目 / 他人锁 / 自有 session 锁 / `--wait` |
| 5 | 上游拒绝保留 | 坏 JSON / 未来版本 / 合法 v2 逐动作实际首命中层与信封，删除单列 |
| 6 | 三相连续 | content 与 link 各一路，同一 argv/deps，升版为准备且原 v2 字节不动 |
| 7 | 只读不回归 | `content list` / `show` / `session status` 默认事实 |
| 8 | 受控回归 | 业务断言逐条保留、真实门、动态读盘、v1 对照锚、link nav 降版声明 |
| 9 | 红绿同源 | 旧产品首败日志 + 新产品原命令绿，互斥归因，中间版不拼接 |
| 10 | 门禁 | 定向 → 目录 → `pnpm check` → 索引 → `docs:check` → `diff --check` 全 EXIT 0 |
| 11 | 继承与保护面 | 1948 清单白名单、693 聚合、锚点、black-gold 状态 |
| 12 | 精确回滚 | 真树预检 + 副本逆向 / 正向逐字节一致 + 回执 |

## 11. 自检（计划阶段，实施后按实测复核）

1. 门是否在**锁内**，且不改变 `locked` 优先级？——设计是；实现后用他人锁用例复核。
2. 门是否只读当前盘面（`readProjectDocument`）而非缓存 / 外层版本？——是。
3. 是否新增了 `errorKind` / `reason` / code / 公共包导出？——设计否；实现后 diff 复核。
4. 五个调用点是否覆盖全部 15 分支且共用函数不复制算法？——设计是；实现后逐点核对。
5. 锁外顺序（versionGate、isProjectRoot、page 首页检查、删除 v2 预检查、link 取锁前
   versionGate）是否零改动？——设计是；实现后 diff 复核。
6. 守卫测试是否零产品模块 mock、且夹具准备不经过被门的 CLI 写动作？——设计是。
7. 15 条请求是否都「真正有效」，不会被 not-found / usage / 引用拦截抢先？——
   实现前先在旧产品上跑，确认每条在旧产品上**确实能走到写分支**（或至少走到业务校验之后）。
8. 受控替身是否严格限于四类、且 `actual` 展开？——设计是；实现后逐 mock 复核。
9. `lock-matrix.test.ts` 准备阶段风险是否已列例外流程？——已列（§6.5 / §7.3）。
10. 是否会把「合法 v2 经上游拒」误写成「v2 已到新门」？——证据中逐动作写明首命中层。
11. 索引是否只由脚本生成、ROADMAP 是否只动两处？——收尾 diff 复核。
12. 是否未提交 / 未合并 / 未推送 / 未新建树分支聊天 / 未调用子代理 / 未跑禁用任务？——
   全程约束，交卷报告逐项声明。

## 12. 开放项与未执行项（本片零裁决）

- 不运行 E2E、桌面、视觉、构建打包、性能、字体下载、导出发布或生成任务；不消耗真实额度；
  不新增依赖；不提交、不合并、不推送。
- 仍开放：P-A（v1 发布默认行为）、Q03（v2 权限与导入）、G09 / Q08（混合版本读取与修复
  策略）、Q01（兼容窗口与退场）、P4（来源 / 许可 / 生产准入）、B-02（性能基准机）等原事项。
- 本执行对话只交卷，由用户带回主对话独立验收；不宣布 G01 / S7 / W16 关闭或生产放行。
