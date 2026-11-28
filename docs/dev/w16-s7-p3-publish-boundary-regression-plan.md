---
title: W16 S7 P3「发布入口失败分层与会话锁回归测试」执行计划
summary: 只补 CLI 与 Studio 两份发布边界回归测试与本片文档；真实入口、真实临时夹具、零产品模块 mock；四类盘面首命中层、双信封区分与 process/自有 session 锁生命周期的用例矩阵与验证命令
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-publish-dispatch-verification-handoff.md
  - docs/dev/w16-s7-p3-publish-dispatch-verification-matrix.json
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/skill-commands.md
  - docs/architecture/studio-http.md
  - packages/skill-cli/src/commands/publish.ts
  - packages/skill-cli/src/project.ts
  - packages/skill-cli/src/lock.ts
  - packages/project-io/src/project-file.ts
  - packages/project-io/src/lock.ts
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/routes.ts
  - apps/studio/src/server/index.ts
  - apps/studio/src/server/tasks.ts
---

# W16 S7 P3「发布入口失败分层与会话锁回归测试」执行计划

## 1. 目标与边界

把上一片「发布分派边界事实核对」中**已确认但缺实跑**的结论转成仓内可复现回归测试：

1. **失败分层**：坏 JSON、非法结构、合法 v2、未来版本（`schemaVersion=3`）四类盘面，
   在 CLI 真实 `main(argv, deps)` 与 Studio 真实 `createStudioServer` + 回环 HTTP 两条入口上，
   分别观察**首命中层**与**精确信封**，并区分「main 返回 code」「HTTP 状态与信封」
   「任务信封（task.done）」三种观察面；**不 spawn OS 子进程，不声称观测 OS 退出码**。
2. **锁生命周期**：v1 临时夹具上普通 process 发布的前/后 `.lock` 对照；合法自有 session
   经真实 `session begin` 建立后，带匹配 `--session` 的真实发布前后 `.lock` 字节、
   `sessionId`、`mode` 一致，发布后 `session status` 可写，显式 `session end` 后释放；
   复用分支另有静态依据，未采样在途；另做不带 / 带错误 session 的
   他人锁拒绝与原锁字节保持。
3. **五轴对账**：拒绝例逐路径 / 文件字节 / 目录集合比较，证明源文件、产物、Git、运行锁
   四轴是否变化；痕迹轴（stdout / stderr / SSE）据实记录，不声称零写。
   正常锁对照允许临时 dist 产物，不笼统称全轴零写。

**不做**：产品实现、既有测试、helpers、共享夹具、依赖、冻结规格、ADR、旧矩阵、
既有切片材料、四保护树、`.workbuddy` 全部零改动；不迁移 / 删减既有业务断言；
不做 UI / E2E / OS 进程 / Git 故障注入 / 并发竞态 / 性能 / 桌面 / 构建打包 / 字体下载 /
导出发布脚本；不裁决 PR-01 / PR-02，不实现发布门，不开放 v2 发布，不关闭 G01 / S7 / W16，
不作生产放行。测试为既有行为补证，**不人为声称修产品的红绿闭环**。

## 2. 测试架构取舍

| 取舍点 | 决定 | 理由 |
| --- | --- | --- |
| mock 面 | **零产品模块 mock**（不 `vi.mock` 任何产品模块） | 执行令 §四；沿用现有 `deps` 的 `now` / `newId` / `stdout` / `stderr` 注入（`makeDeps` / `startServerOnTypical` 既有约定） |
| v2 夹具 | `writeProjectV2`（project-io 真实 v2 writer，内部走 `parseProjectV2Document` 校验）+ 落盘后 `readProjectDocument` 断言 `kind: 'v2'` | 执行令 §四「合法 v2 必须经真实 ProjectV2Schema 或 readProjectDocument 验证，不能只把 v1 的 schemaVersion 改成 2」 |
| 未来版本夹具 | 手写原始 JSON `{"schemaVersion":3,…}`，只作**未来输入** | 执行令 §四「未来版本文档只是未来输入，不能声称通过不存在的 v3 schema」；门层只读整数版本号 |
| 五轴快照 | 两份测试文件**各自内置**私有 helper（遍历项目根 → 相对路径 → sha256 映射），setup 完成后取基线，运行后逐路径对比 | 不改只读 helpers、不新增共享文件；快照在夹具就绪**之后**取，避免把 setup 自身写盘误记为命令副作用 |
| OS 进程 | 只断言 `main` 返回值与 stdout JSON 信封；不 `spawn`、不 `execFile` | 执行令 §五 A「未 spawn OS 子进程就不声称观测系统退出码」 |
| SSE 观察 | 有 taskId 例等 `task.done`；无 taskId 例（立即失败）用**有限窗口**（约 400ms）观察无 `task.*` 事件，并把窗口写进断言注释 | 执行令 §五 E「SSE 若检查未发事件，明确有限观察窗口」 |
| Studio 打开时序 | v2 在 open **之前**写盘（open 真实可达）；坏 JSON / 非法结构 / 未来版本走「先合法打开 v1，再外部改盘」，在用例内注明时点 | 执行令 §五 B/E「必须正确建立 open 状态」「坏盘需先合法打开再破坏的场景，精确说明时点」；`loadStudioLayers` 对未来版本 `readProjectDocument` 直接失败，open 门在前，版本层只有「先开后改」时序经 HTTP publish 可达，两个时序分列记录 |
| 锁在途观察 | 不采样在途锁；只断言完成态（process 释放 / session 保持）并引用真实取锁静态依据（`withWriteLock` 复用分支） | 执行令 §五 C「若无法证明 process 在途确实持锁，只报告完成后的释放与真实取锁静态依据，不使用未同步的短暂采样夸大证据」 |
| Git 轴 | 拒绝例与失败例全部 `--no-commit` 且夹具无 `.git`；快照含 `.git` 存在性 | 执行令 §五 D「默认用 --no-commit 防止对照干扰锁事实，Git .git 状态可观测且不得访问仓库真实 Git」 |
| Studio 锁 | 不新增 Studio 成功发布锁用例（`startPublish` 无 session 通道，`state.ts` 不传 session；成功发布锁对照归既有 `publish.test.ts`），失败例只断言 `.lock` 轴零写 | 执行令 §五「不追加新目标」；S27 锁轴的 process 对照已在既有测试与上片矩阵 |

## 3. 文件

**新增（全部八文件写域之内）：**

1. `tests/unit/skill-cli/publish-boundary-regression.test.ts` —— CLI 侧 8 业务例 +
   1 助手自证例（初稿写 9 例，为历史时点；终态以真实日志为准）；
2. `tests/unit/studio/server/publish-boundary-regression.test.ts` —— Studio 侧 5 业务例 +
   1 助手自证例（初稿写 4 例，为历史时点）；
3. `docs/dev/w16-s7-p3-publish-boundary-regression-plan.md`（本文）；
4. `docs/dev/w16-s7-p3-publish-boundary-regression-evidence.md`（命令、计数、SHA、首败）；
5. `docs/dev/w16-s7-p3-publish-boundary-regression-handoff.md`（交接）；
6. `docs/records/2026-11-14-w16-s7-p3-publish-boundary-regression-工作树手记.md`；
7. `docs/ROADMAP.md`（仅 §2 一段、§4.5 S7 一句）；
8. `docs/README.md`（仅官方 `node scripts/check-agent-docs.mjs --write-index` 机械生成）。

**执行日志、快照、真前像、回执、补丁与实验仓**全部放仓外
`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-publish-boundary-regression-20261114/`，
不写管理交接包或上片目录。

## 4. 用例表

### 4.1 CLI（`tests/unit/skill-cli/publish-boundary-regression.test.ts`）

| ID | setup | 调用入口 | 首命中层 | 精确信封（main 返回 + stdout） | 五轴断言 | 证据限制 |
| --- | --- | --- | --- | --- | --- | --- |
| C-CLI-V2 | `copyTypicalFixture` → `writeProjectV2`（真实 v2 校验落盘）→ `readProjectDocument` 断言 `kind:'v2'` → 快照 | `main(['publish','--root',dir,'--no-commit'], deps)` | `loadLayers` → `versionGate`（锁外，取锁前） | `exit 6`；`{ok:false,errorKind:'version',state:{found:2,supported:1},diagnostics:[]}`；`command:'publish'` | 源：快照逐字节不变；产物：`dist` 不存在；Git：`.git` 不存在；锁：`.lock` 不存在；痕迹：stdout 信封 + stderr 按实记录 | 不声称 OS 退出码；不裁决 v2 发布政策；不声称 UI 可达 |
| C-CLI-FV | 同上，`project.json` 改写为 `{"schemaVersion":3,…}` 原始 JSON（未来输入） | 同上 | 同上 | `exit 6`；`{…,state:{found:3,supported:1}}` | 同 C-CLI-V2 | 不声称 v3 合法；同上 |
| C-CLI-BJ | `copyTypicalFixture` → `project.json` 写非法 JSON（`{ broken`） | 同上 | `loadLayers` → `readProject` 抛 `ProjectFileError('invalid-json')` → `runPublish` 顶层 catch（锁外、取锁前） | `exit 5`；`{ok:false,errorKind:'internal',params:{stage:'publish'},diagnostics:[]}`；stderr 含 `psb: 发布内部错误：` | 同 C-CLI-V2（含坏 project.json 自身字节保持） | 同 C-CLI-V2 |
| C-CLI-IS | `copyTypicalFixture` → `project.json` 写合法 JSON 但形状非法（`{"schemaVersion":1,"site":{}}`） | 同上 | `readProject` → `parseProjectDocument` 抛 `ProjectFileError('invalid-shape')` → 同上顶层 catch | 同 C-CLI-BJ | 同 C-CLI-V2 | 与坏 JSON 同层、与版本失败不同层，不合并 |
| C-CLI-LOCK-PROCESS | `copyTypicalFixture` → 断言 `.lock` 不存在 → 快照 | `main(['publish','--root',dir,'--no-commit'], deps)` | —（成功路径对照） | `exit 0`；`{ok:true,value:{locales:['zh-CN','en'],publishId,buildId,artifacts,…,committed:false}}` | 源：逐字节不变；产物：`dist/zh-CN/`、`dist/en/` 真写（不称零写）；Git：`.git` 不存在；锁：前无后无（process 模式完成态释放）；痕迹：stderr 据实 | 在途持锁不采样；产物轴允许写 |
| C-CLI-LOCK-SESSION | 同上 → `main(['session','begin'])` `exit 0` → 记 `.lock` 原字节（mode=session、sessionId=X） | `main(['publish','--root',dir,'--no-commit','--session',X], deps)` | —（成功路径 + 复用分支） | `exit 0`（发布成功） | 源：逐字节不变；产物：允许写；Git：无；锁：`.lock` **逐字节不变**（sessionId/mode/pid/startedAt 保持）→ `session status --session X --assert-writable` `exit 0` → `session end --session X` `exit 0` → `.lock` 不存在 | 复用分支的静态依据：`withWriteLock` 中 `permission.lock !== null` 直接执行；在途不采样 |
| C-CLI-LOCK-OTHER-A | `copyTypicalFixture` → 预写他人 `.lock`（mode=session、sessionId=Y≠X、合法形状）→ 快照 + 锁原字节 | `main(['publish','--root',dir,'--no-commit'])`（不带 session） | `waitForWritable` → `resolveWritePermission` `blockedBy:'lock'`（锁外等待阶段） | `exit 3`；`{ok:false,errorKind:'locked',lock:{pid,host,startedAt,appVersion,mode:'session',sessionId:Y},lockReadable:true,diagnostics:[]}` | 源：逐字节不变；产物：`dist` 不存在；Git：无；锁：`.lock` 原字节不变；痕迹：据实 | `pid` 用真实存活进程 pid 无妨——判定不看 pid 存活；不重复既有 process 锁矩阵 |
| C-CLI-LOCK-OTHER-B | 同 C-CLI-LOCK-OTHER-A | `main(['publish','--root',dir,'--no-commit','--session',Z])`（错误 session） | 同上 | 同 C-CLI-LOCK-OTHER-A | 同上 | session 不匹配同样拒绝，锁字节保持 |

终态 8 业务例；另有 snapshot/diffOf **助手自证例** 1 条（验证目录集合差分自身、标注非产品断言），不计入业务矩阵。

### 4.2 Studio（`tests/unit/studio/server/publish-boundary-regression.test.ts`）

| ID | setup | 调用入口 | 首命中层 | 精确信封 | 五轴断言 | 证据限制 |
| --- | --- | --- | --- | --- | --- | --- |
| S-ST-V2 | `freshDir` → `writeProjectV2`（真实校验）→ `readProjectDocument` 断言 v2 → `createStudioServer` → `POST /api/open` ok → SSE 订阅 | `POST /api/publish {}`（回环 HTTP） | `startPublish` 锁外 `readProject` 返回 `ok:false`（Result 不抛）→ 202 提交任务 → 任务内 `runPublish` → `loadLayers.versionGate` | HTTP `202`；`{ok:true,value:{taskId}}`；`task.done{taskId,ok:false,errorKind:'version'}`（SSE）；HTTP 层无 internal | 源：快照逐字节不变；产物：`dist` 不存在；Git：无；锁：`.lock` 不存在（version 在取锁前拒绝）；痕迹：202 + taskId + task.done 事件 | 合法 v2 的 UI 可达不泛化；不裁决发布政策；task.done 失败事件无 `publish` 字段为当前实现事实 |
| S-ST-FV-A | `freshDir`+typical → open ok（合法 v1）→ SSE 订阅 → **外部改写** `project.json` 为 `{"schemaVersion":3,…}`（时点：open 后、publish 前，用例内注明） | `POST /api/publish {}` | 同 S-ST-V2（`readProject` Result 分支） | HTTP `202` + taskId；`task.done{ok:false,errorKind:'version'}` | 同 S-ST-V2 | 「先打开 v1 再外部改盘」场景，不泛化到未来版本可打开；不声称 v3 合法 |
| S-ST-FV-B | `freshDir`+typical → 外部改写 `project.json` 为 `{"schemaVersion":3,…}` → `POST /api/open` | `POST /api/open` +（open 拒绝后）额外 `POST /api/publish` | `loadStudioLayers` → `readProjectDocument` 返回 `ok:false`（open 门在前） | HTTP `200`；`{ok:false,errorKind:'diagnostics',diagnostics:[{code:'project.schema_too_new',severity:'error',params:{found:3,supported:2}}]}`；额外 publish → HTTP `200` `{ok:false,errorKind:'precondition',precondition:{reason:'not-a-project'}}`（无 taskId） | open 拒绝后额外调用 publish 得到 not-a-project，**仅作时序对照**，不代替先开后改的 publish 场景（该场景由 S-ST-FV-A 实测，不拿 open 失败代替 publish 实测） | open 门与 publish 版本层两个时序分列，不合并 |
| S-ST-BJ | `freshDir`+typical → open ok → SSE 订阅 → **外部破坏** `project.json`（时点：open 后） | `POST /api/publish {}` | `startPublish` 锁外 `readProject` 抛 `ProjectFileError('invalid-json')` → `handleRequest` catch → `sendEnvelope`（HTTP 层，无任务） | HTTP `200`；`{ok:false,errorKind:'internal',params:{stage:'http'}}`（无 taskId、无 schemaVersion 等信封头——Studio internal 信封形状）；有限窗口（约 400ms）内无任何 `task.*` 事件 | 源：逐字节不变（含坏 project.json 自身）；产物：`dist` 不存在；Git：无；锁：`.lock` 不存在（锁未取）；痕迹：HTTP 失败信封 + 服务端 stderr 有栈描述（据实） | 与任务信封（version）**不合并**；有限观察窗口显式声明；先开后破时点注明 |
| S-ST-IS | 同 S-ST-BJ，`project.json` 改为 `{"schemaVersion":1}` 形状非法 | 同上 | `readProject` → `parseProjectDocument` 抛 `invalid-shape` → 同上 HTTP 层 | 同 S-ST-BJ | 同 S-ST-BJ | 同上 |

终态 5 业务例；另有 snapshot/diffOf **助手自证例** 1 条（验证目录集合差分自身、标注非产品断言），不计入业务矩阵。

## 5. 原子步骤

1. 本计划落盘并自检（§7）。
2. 写 CLI 测试文件（初稿计划九例；终态 8 业务例 + 1 助手自证例，历史时点标注）。
3. 写 Studio 测试文件（初稿计划四例；终态 5 业务例 + 1 助手自证例，历史时点标注）。
4. 定向跑两份新文件，首败日志落仓外（首次失败逐次另名留档，不覆盖）；修正夹具 / 断言后复跑至绿。
5. 定向跑**权威执行令原组合**五文件（新增两份 + 既有 `tests/unit/skill-cli/publish.test.ts`、
   `tests/unit/studio/server/publish.test.ts`、`tests/unit/studio/ui/publish-panel.test.tsx`）；
   `lock-matrix.test.ts` 另列复跑、不替换 UI（初稿误把五文件写成替代组合，历史时点标注）。
6. 串行全量门禁：`pnpm check` → 官方索引 → `pnpm docs:check` → `git diff --check`；
   日志独立命名落仓外，记命令 / 环境 / EXIT / 计数 / 测试源 SHA。
7. 写 evidence / handoff / 手记；`docs/ROADMAP.md` §2 一段 + §4.5 S7 一句；
   官方 `--write-index` 重建 README；格式修复只 scoped 本轮文件。
8. 1967 继承清单对账（只能 2 既有文档改动、6 新增）；四保护树 693 / 6678906 / `e63840ce…` 复核。
9. 仓外生成八文件精确补丁、双向回滚封存回执（真树只 reverse --check）。

## 6. 实际命令

工具链：Node 24.11.1（`E:/software/develop/envs/nodejs-24.11.1/node.exe`）、
pnpm 12.14.0（corepack 入口）、TypeScript 6.0.3、Git
`E:/software/develop/envs/Git/cmd/git.exe`；`CODEBUDDY_SAFE_DELETE_ENABLED=0`；
PATH 前置 Node24，不复用 Node22。全量门禁不与其他测试 / 文档扫描并发。

```bash
# 定向（两份新文件；首败日志独立命名）
pnpm exec vitest run tests/unit/skill-cli/publish-boundary-regression.test.ts
pnpm exec vitest run tests/unit/studio/server/publish-boundary-regression.test.ts

# 原要求五文件定向（新增 CLI/Studio + 既有 CLI publish / Studio publish / UI publish-panel）
pnpm exec vitest run tests/unit/skill-cli/publish-boundary-regression.test.ts \
  tests/unit/studio/server/publish-boundary-regression.test.ts \
  tests/unit/skill-cli/publish.test.ts \
  tests/unit/studio/server/publish.test.ts \
  tests/unit/studio/ui/publish-panel.test.tsx --reporter=verbose

# lock-matrix 另列复跑（不替换 UI）
pnpm exec vitest run tests/unit/skill-cli/lock-matrix.test.ts

# 全量门禁（串行）
pnpm check
node scripts/check-agent-docs.mjs --write-index
pnpm docs:check
git diff --check

# 格式修复只 scoped 本轮文件（不全仓 --write）
pnpm exec prettier --write <本轮八文件>
```

计数对账：基线 216 文件 / 3181 passed + 1 skipped；变更后 = 基线 + 两份新文件的
实际 passed 数；`skip` 保持 1；不得预先填写通过数量，全部从日志统计。

## 7. 自检清单

- [x] 目标、取舍、文件、原子步骤、命令、提交切片、验收、回滚齐备；
- [x] 用例表逐行含 setup / 入口 / 首命中层 / 信封 / 五轴 / 证据限制；
- [x] 零产品模块 mock；合法 v2 经真实 writer + `readProjectDocument` 双验；
- [x] 四类盘面 × 两入口齐；main 返回 code / HTTP 信封 / 任务信封三分；
- [x] 锁生命周期三例（process 对照 / 自有 session / 他人拒绝两式）齐；
- [x] 不声称 OS 退出码、不采样在途锁、SSE 有限窗口显式、先开后破时点显式。

## 8. 提交切片（本轮不提交）

不提交 / 合并 / 推送；不新建树、分支、聊天或子代理；不创建协调锁；
不 reset / clean / checkout / restore / stash；不删除继承未跟踪文件。
本轮产出全部留在工作树未提交状态，由用户带回主对话独立验收。

## 9. 验收清单

1. 两份新测试真实通过；发布五文件定向通过；`pnpm check` / docs / diff 全绿且计数对账相符。
2. 用例矩阵 §4 实际覆盖与交卷报告一致；首败与修正逐次另名留档。
3. 八文件写域之外零漂移；1967 清单对账通过；四保护树 693 / 6678906 / `e63840ce…` 一致。
4. HEAD / 分支 / 索引 / 依赖锁不变；根无协调锁。
5. 八文件精确补丁双向往返（真树 reverse --check + 仓外实验仓逐字节恢复）封存回执。

## 10. 回滚方式

精确回滚以**开工真前像**为基准（不用 HEAD 替代继承前像）：

1. 开工前像已由继承回执固定（1967 文件逐 bytes/SHA + status 原字节）。
2. 收尾从真实开工前像生成仅本片八文件的精确补丁（某既有文件幂等则按真实 diff 数）；
   补丁自身 SHA 只放仓外，仓内引用回执位置。
3. 真树只跑 `git apply --reverse --check` 预检；实际应用仅在仓外
   `core.autocrlf=false` 普通实验仓：逆向恢复两既有文件、移除六新增，
   再正向应用逐 bytes/SHA 等于交付终态；全部记录进回执。
4. 不使用 `reset` / `clean` / `checkout` / `restore` / `stash`，不以 HEAD 整文件覆盖，
   不删除继承未跟踪文件。封存后不再改交付文件，改则另名重封。
## 11. 返修计划（R1～R3，主对话验收 findings 后，2026-11-14）

主对话独立验收结论为「暂不通过；原树最小返修」，三项 findings 全部是**交付测试的证据缺口与口径问题**，无新产品故障。返修仍在原树、原执行对话，写域仍原八文件；仓外新增 `repair-r1/` 目录存放本轮日志 / 快照 / 补丁 / 回执，旧件零覆盖。

### 11.1 R1：补目录集合证据（不改产品）

**缺口**（管理负向探针已证）：原 snapshot 遇目录只递归、Map 只登记文件路径，空目录的新增 / 删除在 added / changed / removed 三表全空，无法支撑执行令 §五 D 的目录集合对账；exists(dist/.git/.lock) 只覆盖三个名字。

**修法**（仅两新增测试文件的私有助手）：

1. snapshot 同时登记**文件项**（相对 POSIX 路径 → sha256）与**目录项**（相对 POSIX 路径 → 目录哨兵，排除根本身）；diffOf 按值比较，天然检出空目录新增 / 删除与文件↔目录类型翻转。
2. 拒绝例的断言信息同步标明「含目录集合」；成功 process / session 对照保留原业务断言，并限制新增项（文件与目录）只来自 `dist/` 轴、changed / removed 全空（源目录不可删除 / 意外新增）。setup / session begin / 服务启动 / open 仍在比较基线之前，不进对账。
3. **最小自证**（每份测试各 1 例，标注「助手自证，非产品断言」）：独立临时目录、文件字节不变的前提下，先新增 `unintended-empty/nested` 空目录（added 必须恰含两级目录路径、changed / removed 全空），再删除该空目录（removed 必须恰含两级路径）。不伪称产品红绿。
4. 零产品模块 mock、真实 main / HTTP / SSE、合法 v2 真实 writer 与全部原 13 例业务断言保留，不为凑计数删例；实际数量从日志重算（业务 13 + 助手 2，以实跑为准）。

### 11.2 R2：收窄全程措辞

「全程锁字节保持」统一改为「**发布前后锁字节一致、发布后 status 可写、显式 session end 后释放；复用分支另有静态依据，未采样在途**」。位置：CLI 测试文件头、本计划 §1 目标、handoff 两处、手记一处、ROADMAP 本片 §2 新增段。不新增在途 / 并发 / UI / OS 探针，不改此前切片历史文字。

### 11.3 R3：同步计划与真实终态

1. 本计划 §3 文件例数（初稿 CLI 9 / Studio 4）改为真实终态：CLI 8 业务例 + Studio 5 业务例（+ 各 1 助手自证例），并标注初稿数为历史时点。
2. §4.2 S-ST-FV-B 行「不调 publish」改为真实终态：open 拒绝后**额外调用 publish 得到 precondition / not-a-project（无 taskId）**，仅作时序对照，不代替先开后改的 publish 场景（该场景由 S-ST-FV-A 实测）。
3. 五文件组合改回权威执行令原组合：新增 CLI + 新增 Studio + 既有 CLI publish + 既有 Studio publish + **UI publish-panel**（`--reporter=verbose`）；lock-matrix 另列复跑、不替换 UI。执行方原 66 例（替代组合）保留为真实历史，管理补证 71（原组合）与 20（锁矩阵）分列引用，不把 66 伪改成 71。

### 11.4 原子步骤与验证

1. 本节计划落盘自检。
2. 改两测试文件（R1 + CLI 头 R2）；定向两文件 + 助手自证，首败另名存仓外 `repair-r1/`。
3. R2 / R3 文档同步（计划 / handoff / 手记 / ROADMAP 本片段）。
4. 原要求五文件（含 UI publish-panel）`--reporter=verbose` 实跑；lock-matrix 另列；scoped 格式 → `pnpm check` → 官方索引 → `pnpm docs:check` → `git diff --check`，全串行。
5. 对 1973 管理验收快照全视图复核（白名单=八文件，白名单外零缺失零漂移零意外新增）；保护面 / HEAD / 分支 / 索引 / 清单 / 锁不变。
6. 从真实前像另名重封两套互斥补丁：**A** 仅撤本次返修（基准=管理 1973 验收快照八文件真前像）、**B** 撤整片（基准=原 1967 继承基线，两既有文件前像再次 SHA 匹配继承清单、六新增不存在）；各据真实 diff 头数，不为凑 8 造变化；真树仅 reverse --check；仓外实验仓实际逆向逐 bytes/SHA 等对应基线、正向逐 bytes/SHA 等返修终态。原补丁（124338 B / `71e23efb…`）原样保留为返修前时点。
7. 提交切片：本轮不提交；不新建树 / 分支 / 聊天 / 子代理 / 协调锁。

### 11.5 自检

- [x] R1 只动两测试私有助手 + 各 1 自证例，业务断言零删改；
- [x] R2 五处措辞清单定位齐；
- [x] R3 例数 / FV-B 行 / 五文件组合三处同步齐；
- [x] 验证命令、计数对账口径（业务 / 助手 / 五文件 / 全量）、回滚 A/B 基准分列齐。
