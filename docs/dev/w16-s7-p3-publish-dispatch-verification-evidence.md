---
title: W16 S7 P3「发布分派边界事实核对」证据
summary: S27/C05 的权威原文位置与约束对象、两条发布调用叶与锁分层、版本与失败层首命中、五轴副作用、既有测试真实边界、命令实录与静态/未知边界
status: draft
date: 2026-11-13
sources:
  - docs/ROADMAP.md
  - docs/specs/README.md
  - docs/specs/data-model.md
  - docs/specs/skill-commands.md
  - docs/specs/build-output.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-g01-final-verification-master-acceptance.md
  - docs/dev/w16-s7-p3-g01-final-verification-handoff.md
  - docs/dev/w16-s7-p3-g01-final-verification-matrix.json
  - docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/routes.ts
  - apps/studio/src/ui/features/publish/PublishPanel.tsx
  - apps/studio/src/ui/features/publish/publish-state.ts
  - apps/studio/src/ui/data/client.ts
  - apps/studio/src/server/tasks.ts
  - apps/studio/src/server/index.ts
  - packages/skill-cli/src/args.ts
  - packages/skill-cli/src/program.ts
  - packages/skill-cli/src/main.ts
  - packages/skill-cli/src/cli.ts
  - packages/skill-cli/src/envelope.ts
  - packages/skill-cli/src/project.ts
  - packages/skill-cli/src/lock.ts
  - packages/skill-cli/src/commands/publish.ts
  - packages/skill-cli/src/commands/build.ts
  - packages/skill-cli/src/commands/build-shared.ts
  - packages/project-io/src/project-file.ts
  - packages/project-io/src/project.ts
  - packages/project-io/src/locate.ts
  - packages/project-io/src/lock.ts
  - tests/unit/studio/server/publish.test.ts
  - tests/unit/studio/ui/publish-panel.test.tsx
  - tests/unit/skill-cli/publish.test.ts
  - tests/unit/skill-cli/lock-matrix.test.ts
  - scripts/check-agent-docs.mjs
---

# W16 S7 P3「发布分派边界事实核对」证据

本文是 [计划](w16-s7-p3-publish-dispatch-verification-plan.md) 的事实底稿，
逐条结论的机读形态在 [对账表](w16-s7-p3-publish-dispatch-verification-matrix.json)，
分层归纳与最小政策差额在 [交接](w16-s7-p3-publish-dispatch-verification-handoff.md)。
仓外日志、校验器、负向输入、回滚回执都在
`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-publish-dispatch-20261113/`，仓内不嵌补丁自身哈希。

## 1. 证据层级与口径

对账表每个条目带 `evidenceLevel` 与 `classification` 两套标签，各不互相替代：

| 层级 | 含义 | 本片用法 |
| --- | --- | --- |
| `settled-policy` | 冻结规格 / ADR 原文已定 | 只用于政策锚点 `policyAnchors`，不用于实现条目 |
| `implementation-observation` | 当前树逐行读代码得到的调用与分支事实 | 主入口与多数派生子分支 |
| `existing-test` | 仓内既有测试对该分支有真实断言 | 只对确有测试覆盖的分支使用 |
| `inference` | 由代码路径与契约静态推得、未实跑 | v2 / 未来版本 / 坏 JSON / 非法结构分支 |
| `unknown` | 明确不实跑、也不推断 | OS 进程退出码、OS 故障与竞态、SSE 具体形态、P4 拦截点 |

分类 `classification` 另分 `implementation-observation` / `inference-unknown` /
`rectification-candidate` / `design-suggestion` / `policy-gap` / `settled-policy`。
`rectification-candidate` 只表示「档案或实现与事实有对账差，列为整改候选」，
不是政策结论；`policy-gap` 只出现在 `policyReferences`，不落在 23 条实现条目上。

**三个必须先分开的问题**（计划 §2.1）：禁止的是「把未升级 v1 的发布实现为**默认行为**」；
「用户**显式**点击/输入命令触发发布」是另一件事；「按 `schemaVersion` **分派**发布」
是第三件事。权威原文没有定义「默认行为」的判定口径，也没有把「显式用户操作」排除在适用范围外；
现有权威不足以判定显式 v1 发布的允许/禁止。
本片既不从「默认行为」反推显式发布已获豁免，也不预设所有发布入口已被禁止，
在裁决前不写合规或违规结论。

本片未运行真实发布、部署、网络或生成任务，未新增专项产品写入探针，
未改测试以迎合结论；代码观察不得包装成新的 HTTP/CLI 探针实跑。

## 2. 开工核验实录（2026-11-13）

| 项 | 观察值 | 结论 |
| --- | --- | --- |
| 工作树 | `git rev-parse --show-toplevel` = `E:/project/code/Photography/w16-s7-p3-publish-dispatch-verification` | 与执行令一致 |
| 分支 / HEAD | `feat/w16-s7-p3-publish-dispatch-verification` / `ef29e08581c124ae2ff48f40c2bfced289c624a0` | 一致，未变 |
| 状态原字节 | `git status --porcelain=v1 -z -uall` = 62859 B / 1201 NUL 记录 / SHA-256 `ac5c0540913310fb439d119f5a54c5f20b1d076e085ef6f44a669131b3b31fcf` | 与 `next-stage/inherited-status.z` 逐字节 `EQUAL` |
| 文件视图 | 对照 `inherited-manifest.json`：1961/1961 逐文件 bytes + SHA-256 零漂移、零缺失、零意外新增 | 全部通过 |
| 索引 | `git diff --cached` 为空；阶段清单 SHA `70161ab9b892f929df242aba6e138b936340254be1b9dbdf09ee54ca72ed066a` | 未暂存任何东西 |
| 保护面 | 四目录 693 文件 / 6678906 B / 聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` | 与继承回执一致 |
| `black-gold` | `family.json` 716 B，`provenance.status=quarantined`、`license.status=unknown`、blocks/compositions/fonts 均 0 | 保持 |
| 协调锁 | 根与两层深度无 `.lock` / keeper / heartbeat（`pnpm-lock.yaml` 是依赖锁文件） | 未创建、未触碰 |
| 工具链 | Node 24.11.1 / pnpm 12.14.0 / TypeScript 6.0.3 / Vitest 5.0.5；48 个 `@psb/*` 链接 realpath 均在本树 | 在位 |
| 真前像 | `docs/ROADMAP.md` 523131 B、`docs/README.md` 69923 B，另存仓外 `preimages/` | 供精确回滚 |

两处口径与首败如实记录：

1. **状态字节口径**：默认 `git status --porcelain`（`-unormal`）为 23000 B / 499 行，
   与交接的 62859 B / 1201 项不符；改用 `-uall` 展开未跟踪目录后才逐字节吻合。
   不是继承基线变化，是统计口径不同。
2. **开工核验器首败**：仓外 `validators/opening-snapshot.cjs` 首跑 `EXIT=1`，
   `view.zeroUnexpectedExtra` 报 54 个「意外新增」乱码文件名。根因是
   `git ls-files -z` 的输出被 `.toString('binary')` 按 latin1 解码，
   把 54 个中文路径拆碎；改为 `.toString('utf8')` 后复跑 `EXIT=0`、
   `ok:true`、`mismatches:[]`、8/8 anchors 通过。首败日志保留在
   `logs/opening-snapshot.firstfail.stdout`，修正后输出在 `logs/opening-snapshot.fixed.stdout`，
   未覆盖首败、未改动任何仓内文件。

## 3. 契约对账：原文位置与约束对象

对账表 `policyAnchors` 共 20 条（PA-01～PA-20），每条带 `ref.path:lines`、
`claim`、`constraintObject` 与 `boundary.decided/undecided`。按权威文件分组：

| 权威 | 锚点 | 约束对象 | 已定 | 未定 |
| --- | --- | --- | --- | --- |
| `docs/adr/0078-...conservative-policy.md` §2（33–42 行） | PA-01～PA-04 | v1 项目整体；打开/预览/检查三动作；**默认行为**；退旧删除 | 只读方向、升级须显式确认、读取入口保留、禁止把三类事项实现为默认行为、窗口不得推定且作为发布阻断项 | 兼容窗口时长、退场触发条件、**默认行为判定口径**、**显式发布是否属禁令范围**、是否需在 v1 上加提示/收窄 |
| `docs/specs/data-model.md` §11.3（391–398 行） | PA-05～PA-08 | 版本分派、升级事务、v1 只读、默认行为 + 发布阻断项 | 与 D-227 同义，是 P3 唯一权威落点；高于当前版本拒写 | v2 发布分派是否实现、默认行为定义、显式发布判定 |
| `docs/specs/skill-commands.md`（130–170、222–239、341–354、387–395、479–494 行） | PA-09～PA-15 | `psb publish` 命令面、Git 记录、check/build 写回与 publish 检查前置、退出码与失败信封、写权限顺序 | §5.4 冻结语义、七值退出码、九种 errorKind、版本门先于取锁 | v2 发布分派；§12 那句「不在 check 或 build 中偷偷写回」既不构成对 publish 的显式豁免，也不构成禁止，现有权威不足以据此判定允许/禁止 |
| `docs/specs/build-output.md`（232–247、316–332、411–422 行） | PA-16～PA-18 | 正式产物目录、发布记录与前置、产物准入 | 正式目录只在 publish 替换、两步 rename、`.trash` 只留 1 次、`sourceFingerprints` 前置校验、`production-approved` | P4 逐资产审核（原归属） |
| `docs/architecture/studio-http.md` §3（31–34 行） | PA-19 | `POST /api/publish` | body 省略或 `{}`、202 + taskId、SSE 进度、内部调 `runPublish`、并发第二个给 `publish-in-progress` | 版本分派、v1 发布是否收窄 |
| `docs/ROADMAP.md` §4.5（343–346 行）与兼容盘点 | PA-20 | v2 发布分派缺口的归属 | 「P3 只阻最终发布分派政策」已登记；E08/G04 记录 v2 发布无独立分派且无断言测试 | 是否/何时实现 v2 发布 |

**关键原文**（D-227 §2-3 / §11.3-6）：「不得把未升级 v1 的发布、默认写入或旧资产删除实现为默认行为」。
原文可证明的约束对象是「把三类事项**实现为默认行为**」这一行为；它没有定义「默认行为」的判定口径，
也没有把「显式用户操作」排除在适用范围外。现有权威不足以判定显式 v1 发布这一情形的允许/禁止，
解释保持未定；「政策未点名」不等于「确认排除」。
`docs/specs/README.md` §4 的字段归属规则要求不在别处重述，因此本片只登记原文位置、约束对象
与未定边界，不改写、不新增规格条文，也不写合规或违规结论。

由此得到两条「不能自行推出」的结论，落到 `policyReferences`：

- **PR-01**：权威未定义「默认行为」判定口径——是指系统自动执行发布，
  还是指未升级 v1 下发布路径默认可用/默认可达；两种读法结论相反。
- **PR-02**：不得反推显式发布已获政策豁免，也不得预设发布入口已被禁止；
  现有权威不足以判定显式 v1 发布这一情形的允许/禁止，也不足以确认显式用户操作已被排除在
  适用范围外；解释保持未定，「政策未点名」不等于「确认排除」。

PR-03（v2 发布分派）与 PR-04（兼容窗口/退场）分类为 `settled-policy`，
即**归属已定、内容未裁**，保持 P3 与 Q01 原归属，不是本片新政策。

## 4. Studio 发布链（S27）

### 4.1 调用顺序（对账表 S27.callOrder）

1. `apps/studio/src/ui/features/publish/PublishPanel.tsx:305-313`：发布按钮，
   `disabled={!canPublish(...)}`。
2. `publish-state.ts:63-74`：`canPublish()` = `precheck.status==='ready' && errors===0 &&
   blocking.length===0 && action.status!=='running'`；**没有 `schemaVersion` 条件**。
3. `PublishPanel.tsx:124-148`：用户点击只打开 `ConfirmDialog`（:420-443），
   确认后才 `void client.publish()`。
4. `apps/studio/src/ui/data/client.ts:384`：`post<PublishPayload>('/api/publish', {})`。
5. `apps/studio/src/server/routes.ts:617-628`：`respondWrite` 先做传输形状与 body 校验
   （非空/带参数即 `usage`），再 `deps.service.startPublish()`，
   `envelope.ok ? 202 : 200`。
6. `apps/studio/src/server/state.ts:543-582`：`startPublish()` 先判 `activeRoot`，
   再**锁外** `await readProject(root)` 取任务进度 `total`，
   然后 `runner.submit(taskId, total, 'publish', ...)`；回调里调
   `runPublish(commandContext(), { global: { root, waitSeconds: 0, noCommit: true, quiet: true }, ... })`。
7. `packages/skill-cli/src/commands/publish.ts:171-280`：`runPublish`（与 CLI 共享实现）。
8. `apps/studio/src/server/tasks.ts:127-180`：`task.progress` / `task.done` SSE 广播，
   `catch` 兜底 `errorKind=internal`。
9. `apps/studio/src/server/index.ts:89-96`：`handleRequest(...).catch` →
   `internal(stage=http)` 并写 stderr。

### 4.2 触发事实（S27.triggerFacts）

- **无自动发布**：`PublishPanel.tsx:101-113` 挂载时 `useEffect` 只自动调只读的
  `client.runCheck('publish')` 与 `client.publishRecord()`；成功后也只是再拉一次只读记录与自检。
- **显式触发**：按钮 + 确认框两道用户动作。
- **`canPublish` 无版本判断，但按钮受发布级前置检查间接约束**：
  `canPublish` 与 `PublishPanelProps` 均不含 `schemaVersion`，`StudioApp.tsx:431` 的
  `ReadOnlyBanner` 只由 `.lock` 决定；然而容器挂载即调
  `PublishPanel.tsx:86-104` 的 `client.runCheck('publish')` → `client.ts:382`
  `POST /api/check` → `routes.ts:592-599` `service.check` → `state.ts:452-484`
  `runCheck` → `commands/check.ts:113`（`isBlockProject` 时走 `:232-281`
  `runBlockProjectCheck`）；`CheckPayload` 经 `precheckFromPayload`
  （`publish-state.ts:133-165`，error 诊断进 `blocking` 并累加 `errors`）→
  `canPublish`（`:67-74`）可禁用按钮。故「UI 无版本门」只指 `canPublish` 函数本身，
  **不能推出任意合法 v2 项目都能点击进入发布提交**；该联动本轮未实跑，标 `unknown`。
  代码层「点击 → 打开确认框而非直接发布」见 `PublishPanel.tsx:124-148`、`:428-443`。
- **不接受参数**：路由层拒绝非空 body，符合 PA-19。

### 4.3 锁分层、首写点与回滚（S27.lockFacts）

| 阶段 | 位置 | 事实 |
| --- | --- | --- |
| 锁外预检查 | `routes.ts` 传输/形状门；`state.ts:545-547` `not-a-project`；`state.ts:548` 锁外 `readProject`；`runner.submit` 忙 | 全只读，不取锁 |
| 锁外拒绝面 | `runPublish` 第 1–4 步：`loadLayers`/`versionGate`、语言与 exclude 校验、`publishInputCheck` | 版本失败、diagnostics、usage 都在锁外 |
| 取锁 | `publish.ts:227` `withWriteLock(root, ..., {waitSeconds:0}, publishToDist)`；`packages/project-io/src/lock.ts:264-276` `resolveWritePermission`（purpose 默认 project，supported=1） | `.lock` 是运行锁轴首个可写点 |
| 锁内读取/拒绝 | `publish.ts:405-535` `publishToDist` 内 `reReadWorkspaceFingerprints`（:597-632 再次 `loadLayers`）→ `manifestMismatchFailure` | 锁内、写盘之前仍可拒绝 |
| 产物首个可写点 | `build-shared.ts:423` `mkdir(dist/.staging/<locale>-<buildId>/, {recursive:true})` | **目录先建即失败也算产物轴副作用** |
| 失败回滚 | `build-shared.ts:504-508` 写盘异常先 `rm(staging, recursive)` 再返回 `env`；`promote` :589-595 第二步 rename 失败把 `previous` 从 `.trash` 复位 | `publish.ts:276-279` 顶层 catch 只转 `internal(stage=publish)`，不额外清理；`recordInputs` 失败不回滚已落盘产物 |
| 异常捕获 | 内层 `runPublish` catch → `internal(stage=publish)`；`tasks.ts:172-174` → `task.done ok:false`；未捕获到 `handleRequest` → `index.ts:89-96` `internal(stage=http)` | 三层不合并 |

### 4.4 双层信封

Studio 是「HTTP `202 {ok:true,value:{taskId}}` 接受任务」+「SSE `task.done`
给出最终 `ok/errorKind`」两层；失败可能发生在**接受前**（HTTP 200 直接给失败信封，
无 taskId、无 SSE）或**接受后**（202 已发，失败只在 `task.done` 出现）。
`stage` 与 `exitCode` 是 CLI 概念，Studio 条目一律记 `n/a（HTTP 服务）`。

### 4.5 S27 派生子分支首命中（10 条）

| ID | 场景 | 可达层 / 首命中 | 信封 | 阶段 |
| --- | --- | --- | --- | --- |
| S27-V1 | 合法 v1 | full；锁外 `readProject` ok → 202 | 202 + `task.done ok:true` | publish-success |
| S27-V2 | 合法 v2 | accepted-then-failed；锁外读 `Result ok:false`（`total=0` 仍提交）→ `versionGate` | 202 + `task.done errorKind=version` | version-gate（锁外） |
| S27-FV | 未来版本 | 同 V2；`versionGate` 只判 `found>1` | 202 + `task.done version` | version-gate |
| S27-BJ | 坏 JSON | rejected-before-task；`state.ts:548` 抛 `ProjectFileError` → `index.ts:89-96` | HTTP 200 `internal(stage=http)`，无 taskId | http（锁外预检查） |
| S27-IS | 合法 JSON、结构非法 | 同上（`parseProjectDocument` 抛 `invalid-shape`） | HTTP 200 `internal(stage=http)` | http |
| S27-LK | 他人 `.lock` | accepted-then-failed；`withWriteLock` → `blockedBy=lock` | 202 + `task.done locked` | lock |
| S27-PIP | 并发第二个请求 | rejected-before-task；`runner.submit` 返回 false 且 `runningKind==='publish'` | HTTP 200 `precondition/publish-in-progress` | task-slot |
| S27-USG | 带参数 body / 非 JSON 写请求 | rejected-at-router；`routes.ts:617-628` | HTTP 200 `usage` | http（路由层） |
| S27-NP | 未 open | rejected-before-task；`activeRoot===null` | HTTP 200 `precondition/not-a-project` | http |
| S27-DG | 发布级检查阻塞 | accepted-then-failed；`publishInputCheck` → `diagnosticsError`（锁外） | 202 + `task.done diagnostics` | publish-check |

**S27-V2 / S27-FV 的可达性条件（R3 返修）**：上表的 `accepted-then-failed` 描述的是
`POST /api/publish` **已被接受之后**的服务端路径，成立前提是发布级前置检查未禁用按钮、
请求确实提交（见 §4.2 的前置检查链与 DS-01）。现有材料未验证任意合法 v2 的 UI 可达性，
UI 与服务端联动未实跑，标 `unknown`。

**S27-BJ / S27-IS 标为 `rectification-candidate`**：旧审计矩阵
`w16-s7-p3-g01-write-surface-audit-matrix.json` 的 `S27.badProjectBehavior`
写成「`runPublish` 顶层 catch → `internal(stage=publish)`」，但 Studio 在
`startPublish` 有一次额外的锁外 `readProject`，坏盘会先冒泡到 HTTP 层。
这是**档案与当前代码的对账差（RC-01）**，不是新政策、不是产品缺陷认定；
旧矩阵本轮零改动，只在此登记，交主对话处置。

## 5. CLI 发布链（C05）

### 5.1 参数注册、program 与 main 分派

- `packages/skill-cli/src/args.ts`：`publish` 只注册 `--locale`（repeatable）与
  `--exclude`（repeatable）两个 value 选项；注释明确 `--ack-i-checked` 已从
  `publish` 选项表删除，传了按 `usage` 拒。
- `packages/skill-cli/src/program.ts:108-115`：`writes` / `takesLock` 对
  `init/build/publish/link` 为真。
- `packages/skill-cli/src/main.ts:129-134`：`case 'publish'` 校验
  `invocation.publish` 存在后 `return runPublish(ctx, {global, publish})`；
  `main()` 自身返回 `number`（`emit(...)` 后的退出码）。
- `packages/skill-cli/src/commands/publish.ts:171-280`：`runPublish` 六步——
  版本闸 + 读盘 → 语言/exclude 校验 → 发布级检查（锁外只读）→ `withWriteLock` →
  `recordInputs` → 外层 `try/catch`。

### 5.2 publish 没有 v2 独立分派

`runBuild()`（`packages/skill-cli/src/commands/build.ts:57-70`）有
`if (await isBlockProject(root)) return await runBlockBuild(ctx, input);`；
`runPublish()` 全文没有 `isBlockProject` / `runBlockBuild`。
因此合法 v2 / 未来版本走 `loadLayers → versionGate(supported=1) → version/6`，
**不得把 build 的 v2 分派套到 publish**。这与兼容盘点 E08/G04 的登记一致。

### 5.3 退出码三层，不可混为一层

| 层 | 位置 | 本片状态 |
| --- | --- | --- |
| `main()` 返回值 | `packages/skill-cli/src/main.ts` | 既有测试断言的是这一层（配合 JSON 信封） |
| 静态退出码表 | `packages/skill-cli/src/envelope.ts:29-60` `EXIT_BY_ERROR_KIND`（usage/precondition/schema=2、diagnostics=1、readonly/locked=3、env=4、internal=5、version=6） | 契约 PA-13/PA-14 + 代码观察 |
| OS 进程观察 | `packages/skill-cli/src/cli.ts:13-14` `process.exitCode = await main(...)` | **U-01：未实跑真实 CLI 进程，标 `unknown`** |

本片所有 C05 条目的 `exitCode` 都写成「静态表 + main 返回值」口径，
不写成「OS 进程退出码已验证」。

### 5.4 C05 派生子分支首命中（11 条）

| ID | 场景 | 首命中 | 信封 / 退出码 | 阶段 |
| --- | --- | --- | --- | --- |
| C05-V1 | 合法 v1 | `loadLayers` ok → `publishInputCheck` → `withWriteLock` → `publishToDist` → `recordInputs` | `{ok:true,...committed}` / 0 | publish-success |
| C05-V2 | 合法 v2 | `publish.ts:180` `loadLayers` → `project.ts:391` `versionGate(found=2>1)` | `version` / 6 | version-gate（锁外） |
| C05-FV | 未来版本 | `versionGate(found>1)`，不区分 2 与 >2 | `version` / 6 | version-gate |
| C05-BJ | 坏 JSON | `readSchemaVersion` catch 吞异常返回 null（不拦）→ `readProject` 抛 `invalid-json` → `runPublish` 顶层 catch | `internal(stage=publish)` / 5 | internal（锁外读盘抛错） |
| C05-IS | 合法 JSON、结构非法 | `parseProjectDocument` 抛 `invalid-shape` → 顶层 catch | `internal(stage=publish)` / 5 | internal |
| C05-LK | 他人 `.lock` | `withWriteLock` → `blockedBy=lock` → `lockedError` | `locked` / 3 | lock |
| C05-USG | exclude 不存在/排除首页/悬空 catalog/未知参数 | args 层 `usage` 或 `publish.ts:197-209` 拒绝函数 | `usage` 或 `precondition` / 2 | request-validation |
| C05-NP | 非项目根 | `isProjectRoot` false（`locate.ts:60-63` 只看 `project.json` 是否存在） | `precondition/not-a-project` / 2 | project-root |
| C05-DG | 发布级检查阻塞 | `publishInputCheck` → `diagnosticsError` | `diagnostics` / 1 | publish-check（锁外） |
| C05-MM | `sourceFingerprints` 不一致 | `publishToDist` 内 `reReadWorkspaceFingerprints` → `manifestMismatchFailure`（`commands/publish.ts:468-470`，定义在 `:150-168`） | `precondition/manifest-mismatch` / 2 | manifest-check（**锁内、写盘之前**） |
| C05-GT | Git 提交失败 | `publish.ts:246` `recordInputs` → `build-shared.ts:715-747` `envError` | `env` / 4 | git-record（锁外，产物已落盘） |

### 5.5 三类失败不可合并

| 类型 | 触发 | 落点 |
| --- | --- | --- |
| 读盘抛错 `ProjectFileError` | 坏 JSON / 非法结构 | `internal(stage=publish)` / 5（Studio 是 `internal(stage=http)`） |
| `Result ok:false` | `schemaVersion > supported` 由 `readProject` 返回 `schema_too_new` 诊断 | 版本失败，不抛错 |
| `versionGate` 失败 | `readSchemaVersion` 读到 `found>1` | `version` / 6，先于 `readProject` |

`versionGate` 在 `loadLayers` 内先于 `readProject` 执行，因此
`loadLayers` 里 `result.ok===false → schemaError([...])` 这一分支在 publish 链上
**静态不可达**（除非两次读盘之间盘面被改，属 U-02 竞态）。
`readSchemaVersion`（`project-file.ts:146-159`）对坏 JSON 返回 null、对合法整数返回该值，
所以坏 JSON 不会在版本门被拦，会落到后面的抛错分支。

## 6. 五轴副作用

五轴定义见矩阵 `sideEffectAxes`：`sourceFiles` / `artifacts` / `git` /
`runtimeLock` / `runtimeTrace`。23 条条目逐条带五轴 `status + detail`
（校验器复算 `entriesWithFullAxes = 23`）。

**两条不能写错的口径**：

1. `readonlyScope=source-only` 只表示**源文件轴零写**；产物、Git、产品运行锁、
   运行痕迹轴必须逐轴独立登记。合法 v1 发布是「源文件零写 + 产物写 + 运行痕迹写」，
   CLI 还多一个 Git 默认提交；**运行锁轴须按模式分列**（见下文 §6.1）。
2. `mkdir(dist/.staging/...)` 之后才失败，产物轴仍非零写；成功路径的
   `dist/.trash/<locale>-<stamp>/` 回收区与 `dist/build-index.json` 也计入产物轴。

两入口主路径对照（运行锁轴分列见 §6.1）：

| 轴 | S27（`POST /api/publish`） | C05（`psb publish`） |
| --- | --- | --- |
| sourceFiles | zero-write | zero-write |
| artifacts | write-on-success（staging、正式目录原子替换、`publish-record.json`、`.trash`、build-index） | 同左 |
| git | zero-write（`state.ts:555` 固定 `noCommit:true`） | write-by-default（PA-10；`--no-commit` 关闭） |
| runtimeLock | create-and-release（无 session 参数，仅 process） | process: create-and-release / 自有 session: reuse-no-write |
| runtimeTrace | write（202 + SSE） | write（stdout 单层 JSON 信封 + stderr） |

锁外拒绝面（版本门、发布级检查、参数校验、锁等待）不取锁、不建 `.lock`；
`C05-MM` 是**锁内拒绝但尚未写盘**的典型——产物轴零写，运行锁轴按模式分列
（普通 process 非零写、自有 session 零写），不能写成全轴零写。`C05-GT` 是产物已落盘后
Git 轴 `attempted-failed`，`recordInputs` 注释明确「提交失败不回滚产物」。

### 6.1 CLI 运行锁轴按锁模式分列（R2 返修，仅代码观察）

`publish.ts:227-236` 把 `global.session`（仅当 `!== undefined`）作为 `sessionId` 传入
`withWriteLock`；`skill-cli/lock.ts:114` 先 `waitForWritable` → `project-io/lock.ts:261-295`
`resolveWritePermission`。存在两条互斥路径：

| 路径 | 条件 | 运行锁轴 | 首个可写点 | 离开回调后 |
| --- | --- | --- | --- | --- |
| 普通 process | `permission.lock === null` | `.lock` 创建、`fn` 返回或抛错后按 process 释放（`project-io/lock.ts:220-231`） | `.lock`，随后 `build-shared.ts:423` staging mkdir | `.lock` 已释放 |
| 合法自有 session | `resolveWritePermission` 匹配到 `holder.mode==='session'` 且 `sessionId` 相同（`project-io/lock.ts:286-291`），返回该持有锁 | **零写**：`skill-cli/lock.ts:122-125` 直接 `await fn()`，不创建/不改写/不释放 `.lock` | `build-shared.ts:423` staging mkdir | session 锁仍保持（只有 session end / 人工 force-unlock 才放人，`project-io/lock.ts:190-194`） |

两条路径的 `publishToDist`（含 `reReadWorkspaceFingerprints` 与
`manifestMismatchFailure`）都在 `withWriteLock` 的 `fn` 内执行，`recordInputs`
（`publish.ts:245-246`）都在回调之外、产物落盘之后执行——**此处「锁外」指回调已返回，
不等于 session 锁已释放**；产物/Git/运行痕迹轴语义不因锁复用变成零写。
Studio 的 `global` 固定 `{root,waitSeconds:0,noCommit:true,quiet:true}`
（`state.ts:555`）无 `session` 参数，因此 S27 只有普通 process 路径。
本轮未实跑 session 发布，以上均为当前树代码观察，不冒称实跑证据。

## 7. 既有测试证据（TM-01～TM-04）

矩阵 `testMapping` 四份，逐份记真实/替身边界、覆盖版本、断言与空白：

| ID | 文件 | 规模 | 真实边界 | 覆盖版本 | 主要空白 |
| --- | --- | --- | --- | --- | --- |
| TM-01 | `tests/unit/skill-cli/publish.test.ts` | 24 `it` / 7 `describe` | 真实 `main(argv, deps)` + 真实临时夹具（`copyTypicalFixture`，`schemaVersion=1`）+ 真实 git；`deps` 的 stdout/stderr/now/newId 为注入替身 | v1 | 无 v2/未来版本、无坏 `project.json`/非法结构、无 OS 进程退出码、无 Git 提交失败分支 |
| TM-02 | `tests/unit/studio/server/publish.test.ts` | 9 `it` / 4 `describe` | 真实 `createStudioServer` + 真实 HTTP `api()` + 真实 `SseReader` + typical v1 夹具，先 `/api/open`；now/newId 注入固定替身 | v1 | 无 v2/未来版本、无坏 `project.json`/非法结构、无 UI 联动、无 version 失败形态断言 |
| TM-03 | `tests/unit/studio/ui/publish-panel.test.tsx` | 25 `it` / 8 `describe` | `renderToStaticMarkup(PublishPanelView)` + 纯状态机；零 client、零 HTTP、零真实点击、**零项目夹具、零 `schemaVersion` 输入**（`versionsCovered=[]`） | 无版本维度 | 无项目夹具/版本维度、无真实点击链路（`onClick` 未触发）、不覆盖发布级前置检查链与 UI／服务端联动、不证明服务端行为；「点击打开确认框」属代码观察而非测试断言 |
| TM-04 | `tests/unit/skill-cli/lock-matrix.test.ts` | publish 相关 1 `it` | 真实 `main()` + 真实临时夹具 + 真实 git；预置他人 process `.lock` | v1 | 非发布专项文件，仅覆盖他人 process 锁 |

**结论（R3 返修，按测试分列）**：**TM-01 / TM-02 / TM-04 使用 typical v1 项目夹具**；
**TM-03 是纯静态渲染与纯状态机，无项目夹具、无版本维度、无真实点击**（`versionsCovered=[]`，
`test.tsx:111-117` 只断言按钮 HTML 存在 / `disabled` / 文案），不能计入「v1 夹具」。
`main()` 返回值与信封、真实 HTTP/SSE、纯 UI 状态机各有真实断言；
OS 进程退出码、v2 / 未来版本、坏盘与非法结构的发布分支、Git 失败分支、
Studio SSE 的具体失败形态、发布级前置检查链与 UI／服务端联动均无既有断言。
本片只复跑既有单测，不新增专项探针。

`unknowns` 四条（U-01～U-04）：U-01 OS 进程退出码；U-02 OS 故障与竞态
（rename EPERM/EBUSY、磁盘满、权限、Git commit 失败、SSE 断连、两次读盘间改盘）；
U-03 v2/未来/坏盘/非法结构/PIP 的 Studio SSE 具体形态，以及 v2 项目经发布级前置检查后按钮是否可点、UI 与服务端联动；
U-04 `production-approved` 与 P4 名单在发布链上的实际拦截点。
四条均标 `unknown`，不因复跑既有单测而消除。

## 8. 对账表与只读校验器

新对账表 `w16-s7-p3-publish-dispatch-verification-matrix.json` 采用独立编号空间：
2 个主入口 + 21 个派生子分支 = 23 条；20 政策锚点、4 政策引用、4 测试映射、
9 残余项、4 unknown。每条带稳定 ID、当前文件与行号、调用顺序或首命中、
五轴、证据层级与结论依据。分类分布
`implementation-observation 17 / inference-unknown 4 / rectification-candidate 2`；
证据层级分布 `implementation-observation 10 / existing-test 9 / inference 4`，
合计均 23。

仓外持久化只读校验器 `validators/verify-matrix.cjs` 复算：主入口与派生集合、
每入口六类必需子分支、五轴齐全、引用路径与行号在范围内、政策引用锚点存在、
测试映射反向引用存在、`statistics` 与实际列表派生一致。首跑 `EXIT=1`
（44 项报错），归因如下，全部如实保留：

- **43 项是校验器自身字段名假设错误**：真实矩阵用 `path` / `claim` /
  `ref:{path,lines}` / `topic`，而脚本初版按 `file` / `quote` / `source` /
  `question` 取字段。修正脚本后消失，未改动矩阵去迎合脚本。
- **2 项是矩阵真实缺陷**：① `statistics.entriesByClassification.inference-unknown`
  写成 3（实际 4，分布合计 22≠23）；② `unknowns` 数组里的 U-03 标成
  `level:inference`，与另三条及该章节语义不一致。两处均已修正。
- 修正后干净对照 `EXIT=0`、`ok:true`、`errorCount:0`；日志在
  `logs/verify-matrix.first.stdout` 与 `logs/verify-matrix.clean.stdout`。

负向 runner 的输入、脚本 SHA、stdout 与 EXIT 见 `negative/` 与 `receipts/`，
覆盖类别与结果见 §9。该校验器只核对可机械复算的不变量，**不宣称通用语义证明**。

### 8.1 R4 返修：独立预期集合校验器（2026-11-14）

主对话独立验收指出：`validators/verify-matrix.cjs:76-115` 只让
`scope.derivedSubBranches` 与 `entries` 彼此对齐，并固定检查两入口六类必需后缀，
**21 个派生 ID 没有独立预期**。因此把 `C05-GT` 在 `entries` 与 `scope` 里
联动换成 `C05-FAKE`（保持 23/21 与全部统计），或整项删除 `C05-GT` 并据剩余列表
调整统计（剩 22/20），两种坏输入都被旧校验器以 `EXIT=0 / ok:true` 接受。本轮在
仓外 `repair-r1-r4/logs/r4-reproduce-branch-id.stdout` 与
`repair-r1-r4/logs/r4-reproduce-branch-removed.stdout` 复现了两个 `EXIT=0`。

另名 `repair-r1-r4/validators/verify-branch-set.cjs` 补漏：把两入口 23 个 ID
（2 主入口 + 21 派生）作为**校验器顶层冻结常量**硬编码，逐 ID 附契约 / 代码来源
（`studio-http.md §3`、`skill-commands.md §5.4`、本证据 §4.2 / §4.5 分支表、
`state.ts` / `commands/publish.ts` / `commands/check.ts` / `project-io/lock.ts`
失败层）；`scope.primaryEntries`、`scope.derivedSubBranches`、`entries` 全集合、
`entries` 的 primary / derived 两组、`statistics` 计数分别对齐这份**独立预期**，
不从待测 `scope` / `entries` / `statistics` 派生预期；另以本证据分支表 ID 集合
作独立第二来源交叉复核。边界：这是本片封闭场景清单，增项须先人工复核，
不宣称通用语义证明、不解析源码 AST、不穷举未来分支。

另名 `repair-r1-r4/validators/run-negative-r1r4.cjs` 基于本轮终态重新派生
9 类坏输入（原执行片 7 类 + R4 新增 2 类联动篡改）与干净对照，逐项分别调用
新旧两个校验器，记录命令、输入 SHA-256、stdout、EXIT 与首败归因；回执见
`repair-r1-r4/receipts/negative-r1r4-receipt.json`。结果：干净对照两校验器均 0；
原 7 项组合门禁全部非零；新增 2 项旧校验器仍 `EXIT=0`（复现漏检）、新校验器
`EXIT=1` 并精确报出 `C05-GT` 缺失 / `C05-FAKE` 多余；9/9 通过。
**历史 `negative/` 目录、7 项输入、旧 runner 与日志原样保留，不追认成 9 项。**

本轮两套互斥回滚补丁另名重封于仓外 `repair-r1-r4/rollback/`，回执位置
`repair-r1-r4/rollback/rollback-r1r4-receipt.json`（A 仅撤本返修、B 撤完整发布
分派事实片）；原 `rollback/` 为原执行片时点记录，原样保留但不代表本轮终态。
仓内只引用回执位置，不嵌补丁自身哈希。

## 9. 验证命令实录

实际命令、EXIT、计数与首败归因按 [计划](w16-s7-p3-publish-dispatch-verification-plan.md) §5
的串行顺序执行，逐项结果见仓外 `receipts/verification-receipt.json` 与 `logs/`；
仓内只引用回执位置，不嵌补丁自身哈希。汇总：

| # | 步骤 | EXIT | 计数 / 首败归因 |
| --- | --- | --- | --- |
| V1 | 只读校验器 + 负向 runner | 0 | 干净对照 0、7/7 负向非零；`entries=23 / fullAxes=23 / errorCount=0`。校验器首跑 44 项中 43 项为脚本字段名假设错误、2 项为矩阵真实缺陷（已修） |
| V2 | 定向既有发布单测（3 文件） | 0 | 3 文件 58 passed / 0 failed（25.07s）。首两败 EXIT=1：`pnpm` 借 PATH 上 Node `v22.22.2`，项目要求 `>=24.11.0 <25`；改 POSIX 风格 PATH 前置 Node 24.11.1 后通过 |
| V3 | `pnpm check`（`CODEBUDDY_SAFE_DELETE_ENABLED=0`） | 0 | 216 文件 / 3181 passed + 1 skipped（46.77s），与继承基线一致 |
| V4 | scoped 格式确认 + 官方索引 | 0 / 0 | `prettier --check` 0；`--write-index` 0、316 篇、10/10 规则、README SHA `c19b2d23…` 幂等。初查 matrix.json 格式不合规，验证 JSON 语义等价后 scoped 回写，未用全仓 `format --write` |
| V5 | `pnpm docs:check` | 0 | 10/10 规则 |
| V6 | `git diff --check` | 0 | 无空白错误 |
| V7 | 完整视图与保护面 | 0 | 视图 1966 = 1961 + 5 新增；白名单外零漂移、意外新增 0；693 文件 / 6678906 B / `e63840ce…`；8/8 锚点；索引 SHA `70161ab9…` 不变；无协调锁；状态 1206 项 / 63196 B |
| V8 | 精确回滚封存 | 见回执 | 见仓外 `rollback/rollback-receipt.json`；真树只 `--reverse --check`，仓外实验仓实际往返 |

### 9.1 负向 runner

`negative/` 下逐类保存坏输入 JSON、脚本 SHA-256、stdout 与 EXIT，
干净对照为 `negative/results/00-clean-control.*`。7 类坏输入全部 `EXIT=1`、
干净对照 `EXIT=0`、runner `EXIT=0`，首败归因逐条如下（同一份
`validators/verify-matrix.cjs`，脚本 SHA 记入 `negative/negative-receipt.json`）：

| 类别 | 首败归因 |
| --- | --- |
| 整入口缺失（移除 C05，保留其派生） | `primary entries mismatch: actual=["S27"] declared=["S27","C05"]` |
| 同数量假 ID 替换（`S27-V1` → `S27-XX`，条目数仍 23） | `scope.derivedSubBranches id not in entries: S27-V1` |
| 调用链/轴缺失（删 `S27.callOrder` 与 `C05-V1.axes.artifacts`） | `S27 missing non-empty callOrder` |
| 坏引用（`S27.refs[0].path` 指向不存在文件） | `S27 ref path missing: apps/studio/src/server/__missing_file__.ts` |
| 统计篡改（`totalEntries` 23→24、`inference-unknown` 4→3） | `statistics.totalEntries = 24, derived 23` |
| 政策引用悬空（追加 `PA-99`） | `C05.policyRefs unknown anchor: PA-99` |
| 测试映射文件缺失（`testMapping[0].path` 改不存在） | `C05.testRefs not in testMapping: tests/unit/skill-cli/publish.test.ts` |

runner 首版解析 stdout 时只取最后一行 `}`，导致 `firstError` 全为 null；
该缺陷已修正并复跑，日志 `logs/negative-runner.stdout` 为修正后结果。
负向 runner 与校验器都只核对可机械复算的不变量，不宣称通用语义证明。
本节是原执行片记录（7 类）。R4 返修轮的 9 项负向与独立预期集合校验器见 §8.1
及仓外回执，两批记录互不覆盖、互不追认。

## 10. 边界声明

- 零产品代码、测试、夹具、仓内脚本、依赖、锁文件、冻结规格、ADR、
  ARCHITECTURE、旧矩阵、覆盖表、兼容矩阵、S7P4 provenance 矩阵与保护资产改动。
- 未运行 E2E、桌面、视觉、构建打包、性能、字体下载、导出部署/发布、生成任务；
  未消耗真实额度；未运行真实发布或网络任务。
- 未提交、未合并、未推送；未新建工作树、分支或对话；未创建/等待/续期/释放
  开发协调锁；未使用 `reset`/`clean`/`checkout`/`restore`/`stash`，不以 HEAD 重建继承成果。
- 不宣布 G01 / S7 / W16 验收通过或关闭、不作生产放行；Q03、G09/Q08、Q01、
  P4、B-02 与兼容退场保持原归属。
- 精确回滚补丁以开工真前像为基准、只含本片 7 文件；真树只做
  `git apply --reverse --check`，实际逆向/正向往返在仓外 `core.autocrlf=false`
  普通实验仓完成，回执落 `rollback/`。
