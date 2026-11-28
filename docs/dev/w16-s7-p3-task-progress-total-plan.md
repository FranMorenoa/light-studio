---
title: W16 S7 P3 G12「构建/发布任务进度语言总数」最小修复计划
summary: state.ts 私有 readDeclaredLocaleTotal 修复 v2 任务进度分母，同源红绿回归 15 例保持全部失败层
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-publish-boundary-regression-master-acceptance.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/architecture/studio-http.md
---

# W16 S7 P3 G12「构建/发布任务进度语言总数」最小修复计划

## 1. 目标

`apps/studio/src/server/state.ts` 的 `startBuild` / `startPublish`（开工位置 509～510、548～549）用 v1-only `readProject` 计算 `site.locales.length` 作为任务进度分母。`readProject` 对 `schemaVersion=2` 在形状校验前就返回 `ok:false`（`2 > SUPPORTED_SCHEMA_VERSION(=1)`），因此合法 v2 项目的 `total` 恒为 0；`tasks.ts` 把该 `total` 透传到 `queued` / `precheck` 进度帧与成功时的 `write` 帧。盘点矩阵 G12（`docs/dev/w16-s7-p3-compatibility-matrix.json`）登记为「仅影响观感，不影响产物」。

本轮只修：**合法 v1 / v2 项目的任务 `total` 来自本次请求实际盘面的声明语言数**。不是成功语言数、不做逐语言进度；失败任务的 `queued` / `precheck` 同样反映声明总数。发布政策、版本门、失败分层全部不动。

## 2. 架构取舍（核心：非法 v2 失败层保持）

### 2.1 失败分层事实（开工代码阅读结论，逐条可在源码复核）

| 盘面 | 旧 `readProject` 行为（project-file.ts:71-94） | 旧 `readProjectDocument` 行为（project-file.ts:100-144） | 任务入口旧行为 |
| --- | --- | --- | --- |
| 合法 v1 | `ok:true` | `ok:true` kind=v1 | 任务按 v1 执行 |
| 合法 v2 | `ok:false`（schema_too_new，在形状校验前返回） | `ok:true` kind=v2 | build→`runBlockBuild`；publish→`runPublish`→`loadLayers` 版本门 → `task.done version` |
| 形状非法 v2 | `ok:false`（同样在形状校验前返回 → total=0） | **抛** `ProjectFileError('invalid-shape')` | 任务内层（版本门/读盘失败各自分类，红态实跑为准） |
| future(=3) | `ok:false`（schema_too_new） | `ok:false`（schema_too_new） | `task.done version`（上片实测） |
| 坏 JSON / 读不出 | **抛** `ProjectFileError` | **抛**（同款） | HTTP 层 `internal(stage=http)`，无任务（上片实测） |
| 非法 v1 形状 | **抛**（`parseProjectDocument`） | **抛**（同款） | HTTP 层 `internal(stage=http)`，无任务（上片实测） |

### 2.2 方案：三段式私有 helper，catch 限定在「版本已过高」分支内

`state.ts` 新增文件内私有方法 `readDeclaredLocaleTotal(root)`（不新增导出、不新增公共接口、不新增诊断 code、不新增依赖）：

1. 先调旧 `readProject(root)`：`ok:true` → 取 `site.locales.length`（v1 原行为零变化；**v1 坏盘的抛错在此原样上抛**，不经任何 catch——坏 JSON / 非法 v1 形状保持 HTTP 层 `internal(stage=http)` 原层）。
2. `ok:false`（即版本高于 1：v2 与未来版本才会走到这里）→ 调 `readProjectDocument(root).catch(() => null)`：`ok:true` → 取声明语言数（**合法 v2 修复点**）；`ok:false`（未来版本）→ 0（与旧值一致）；`null`（v2 形状非法抛错）→ 0（旧 `readProject` 对形状非法 v2 同样 `ok:false → 0`，保持同一失败层，不把它从任务内失败搬成锁外 HTTP 异常）。
3. `catch(() => null)` 只包住 fallback 分支：该分支只在「`readProject` 已返回 `ok:false`」时执行，此时 v1 坏盘根本不会进入——**不存在用全局 catch 吞 v1 坏盘抛错的路径**。
4. 无缓存：每次请求新鲜读盘，已打开项目被外部合法改语言后下一次请求反映新数量。

`startBuild` / `startPublish` 各改一行：`const project = await readProject(root); const total = project.ok ? project.value.site.locales.length : 0;` → `const total = await this.readDeclaredLocaleTotal(root);`。其余业务（runBuild / runPublish 调用、版本门、锁、HTTP/SSE 信封、任务队列忙闲优先级、五轴副作用）零改动；`tasks.ts` 零改动。

### 2.3 明确不做

- 不改 `supported=1` / `LATEST_SCHEMA_VERSION=2`，不加发布豁免，不批准降版；合法 v2 发布仍 202 接受后 `task.done{ok:false, errorKind:'version'}`。
- 不把进度读取变成新前置拒绝层：任何此前能到达「202 + taskId + 任务内失败」的盘面，修复后仍走同层同信封。
- 不改事件 schema、UI、默认分派、事件键、事件顺序。
- 不缓存 open 时语言数。

## 3. 文件范围（写域八文件，与本执行令一致）

| 文件 | 性质 | 内容 |
| --- | --- | --- |
| `apps/studio/src/server/state.ts` | 产品修改 | 仅 startBuild / startPublish 的 total 读取 + 私有 helper；import 零新增（`readProjectDocument` 已在） |
| `tests/unit/studio/server/task-progress-total.test.ts` | 测试新增 | 15 例（见 §5） |
| `docs/dev/w16-s7-p3-task-progress-total-plan.md` | 文档新增 | 本文件 |
| `docs/dev/w16-s7-p3-task-progress-total-evidence.md` | 文档新增 | 红绿证据与矩阵实测 |
| `docs/dev/w16-s7-p3-task-progress-total-handoff.md` | 文档新增 | 交卷交接 |
| `docs/records/2026-11-14-w16-s7-p3-task-progress-total-工作树手记.md` | 文档新增 | AGENTS §8 手记 |
| `docs/ROADMAP.md` | 文档修改 | 仅 §2 本片一段 + §4.5 S7 行末一句；不重排历史、不勾 S7 |
| `docs/README.md` | 文档修改 | 仅官方索引脚本生成 |

其余一切只读：tasks.ts、既有测试/helpers/夹具、project-io / skill-cli、旧矩阵、前片文档、冻结契约 / ADR / ARCHITECTURE、资产 / registry、依赖、`.workbuddy` / memory、管理包。继承测试若失败先归因报告，不迁测试、不放宽旧断言。

## 4. 原子步骤

1. 写本计划并自检（当前步骤）。
2. 定稿回归测试源 `task-progress-total.test.ts`，冻结其 SHA 与命令，在旧 `state.ts`（前像 SHA `0e5deec9e2728042547734b935ef8eb25f2d923b163ff5482266a4aea47f1c7f`）尚未实现的唯一合法时机实跑首败（红态），逐例记录结果并归因。
3. 实现 `readDeclaredLocaleTotal` + 两处接线；同一测试源 / 同一命令转绿。
4. 验证矩阵 A～G 逐项留证（§5 用例即矩阵落地；F 组以相邻既有测试佐证）。
5. 六文件组合复跑 → `pnpm check` → scoped prettier（仅写域）→ 官方索引 → `pnpm docs:check` → `git diff --check`；若最终源变化，复跑相关定向并以最新 SHA 为准。
6. 终态复核（1974 继承视图 / status / 保护面 693 / 48 依赖 realpath）。
7. 仓外证据目录封存：前像、首败、另名日志、冻结源、命令 EXIT、补丁 bytes/SHA/头数、仓外副本正逆向逐 bytes/SHA 三表。
8. 写 evidence / handoff / 手记 + ROADMAP 最小同步（新增文件会触发再封存，封存以最终仓内文件定稿为准）。

本轮不提交（用户禁令：禁止 commit / merge / push）。

## 5. 验证矩阵 → 用例映射（真实 createStudioServer + 回环 HTTP + SSE，零产品模块 mock）

公共纪律：临时目录与 SSE 资源 `finally` 清理；SSE 等待带超时（helpers 既有 120s 上限），不用无限等待或 sleep 冒充同步；「无事件」断言注明有限窗口（约 400ms）；固定时钟 / 固定 ULID 注入沿用 helpers；快照助手沿用上一片已通过验收的 `snapshot` / `diffOf` / `DIR_ENTRY` 同构实现（文件 SHA + 目录哨兵入同一账，空目录增删与文件↔目录类型翻转可检出），并保留同构助手自证例（不冒充产品红绿）。

| 例 | 矩阵 | setup | 入口 | 首命中层 / 信封 | 断言要点 |
| --- | --- | --- | --- | --- | --- |
| T1 | A(build queued/precheck) | 合法 v2 两语言（`writeProjectV2` 落盘 + `readProjectDocument` 复核 kind=v2 后 open） | `/api/build` | 202 + taskId | queued `{done:0,total:2}`、precheck `{done:0,total:2}`；task.done 到达（无族资源时 v2 构建失败，errorKind 如实断言） |
| T2 | A(publish) + B | 同 T1 夹具 | `/api/publish` | 202 + taskId | queued/precheck `total=2 done=0`；`task.done{ok:false,errorKind:'version'}`，事件键 `['errorKind','ok','taskId','type']`；五轴零写（无 dist / .lock / .git，源逐字节含目录集合不变） |
| T3 | A(build 成功 write 帧) | `buildableV2Fixture`（minimal 夹具经真实迁移事务升 v2 + 真实派生图补全；自建 approved 风格族——真实清单/真实 digest/真实 block 文件——族根由用例以 `productionStyleFamilyRoots` 宿主注入，Studio 块资源只从宿主生产根取；不注册生产资产、不 mock） | `/api/build` | 202 + taskId | queued/precheck `total=2`；`task.done ok:true`；`write` 帧 `{done:2,total:2}`；`preview.ready`；快照允许 `dist` 目录自身及 `dist/**` 新增，源轴字节与目录集合不变 |
| T4 | D | 同 T3 夹具（`buildableV2Fixture` + 宿主族注入）；先跑一次 build 等 `task.done`，再读当前真实项目文档、外部改 locales 为不同的合法三语言列表并用真实 v2 writer 写回复核，等前序 done 后再发下一请求 | `/api/build` ×2 | 202 | 第一次 queued/precheck `total=2`；改盘后第二次 `total=3`（不取 open 缓存） |
| C1 | C(build 控制) | typical v1 夹具 | `/api/build` | 202 | queued/precheck `total=2`（typical 声明两语言）；`task.done ok:true`；`write` 帧 `done=2 total=2`；`preview.ready` locales `['zh-CN','en']`；产物轴允许既有 `.preview` 写入，源轴不变 |
| C2 | C(publish 控制) | typical v1 夹具 | `/api/publish` | 202 | queued/precheck `total=2`；真实终态与红态实测一致（不作发布政策结论；成功例仅允许既有产物轴路径） |
| E1a/E1b | E(future) | 先 open v1 再外部改盘 `{schemaVersion:3}`（时点注明） | build / publish | 202 | `task.done{ok:false,errorKind:'version'}`；queued/precheck `total=0`（旧值保持）；E1b 另有「先改盘再 open 被 open 门拒绝」既有对照（上片 S-ST-FV-B），本片不重复 |
| E2a/E2b | E(坏 JSON) | 先 open v1 再写坏 JSON | build / publish | HTTP `internal(stage=http)` | 信封键 `['errorKind','ok','params']`；无 taskId；400ms 窗口无 task 事件；五轴零写 |
| E3a/E3b | E(非法 v1 形状) | 先 open v1 再写 `{schemaVersion:1, site:{}}` | build / publish | 同 E2 | 同 E2 |
| E4a/E4b | E(非法 v2 形状) | 先 open typical v1（时点一），再外部写「schemaVersion=2 保留 styleFamily 但缺必填字段」的非法 v2（时点二：open 后、请求前） | build / publish | 202 + 任务内失败（红态实跑已定案：build `internal` / publish `version`） | queued/precheck `total=0`（旧值保持）；`task.done` 同层同信封；五轴零写 |
| H1 | G(助手自证) | 纯文件系统临时目录 | 无服务 | — | 文件字节不变时空目录新增 / 删除均被 diffOf 检出（沿用上片已验证实现的本文件同构自证，不冒充产品红绿） |

F 组（not-a-project / 队列与锁边界）由相邻既有测试佐证、不重写队列：`publish-boundary-regression.test.ts` 的 not-a-project 与锁生命周期例、`build.test.ts` 的预置他人锁例（errorKind locked）。新代码不触碰 `activeRoot` 判定与 `TaskRunner`，无时序影响；若验证中发现时序变化再补最小真实断言。

不声称：UI 点击、OS 进程退出码、全程持锁、无限 SSE 无事件、真实并发已验证。

## 6. 红态预期与首败归因

- **红（应失败，归因唯一：v1-only `readProject` 对 v2 返回 ok:false → total=0）**：T1、T2、T3（T3 在旧代码下构建真实成功、仅进度帧 done/total 为 0——最干净的归因例）、T4。
- **绿（控制例，证明夹具与断言机制无误）**：C1、C2、E1～E4、H1。
- 首败日志另名保存；若控制例在红态意外变红，先归因夹具 / 断言缺陷并修正，不得带着错误夹具继续。
- 实现后同一源 / 同一命令 / 同一夹具转绿；若 lint / 格式修复改动测试源，重新建立各自同源红绿证据，不拼接不同源红绿，不覆盖旧日志。
- 禁止真树切回产品前像制造红态；终态补红只在仓外隔离普通副本、自装依赖且链接不回真树时进行（本轮计划不触发该分支）。

## 7. 命令与门禁（串行，各留 EXIT 与另名日志）

环境：PATH 前置 `E:/software/develop/envs/nodejs-24.11.1`（Git Bash 用 MSYS 形式）；`CODEBUDDY_SAFE_DELETE_ENABLED=0`；node `E:/software/develop/envs/nodejs-24.11.1/node.exe`；pnpm 入口 `E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js`。

1. 定向红 → 实现 → 同源绿：`pnpm exec vitest run tests/unit/studio/server/task-progress-total.test.ts --reporter=verbose`
2. 六文件精确组合：`task-progress-total` + `server/build.test.ts` + `server/publish.test.ts` + `server/publish-boundary-regression.test.ts` + `skill-cli/publish-boundary-regression.test.ts` + `studio/ui/publish-panel.test.tsx`（开工已核对该 UI 路径存在；lock-matrix 另列复跑，不替代 UI 文件）。
3. `pnpm check`：基线 218 文件 3196 passed + 1 skipped；新增一个测试文件，终态按实测对账（声明数与 it.each 展开数分列，不预填通过数）。
4. scoped prettier（仅写域八文件）→ `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check`。
5. 终态复核：完整 1974 继承视图、status 条目集合、索引 / HEAD / 分支、693 保护面聚合、package / lock 与 48 依赖 realpath（不得把 status SHA 不变当内容不变）。

禁止：commit / merge / push、reset / clean / checkout / restore / stash、工作树 / 分支 / 聊天 / 子代理、开发协调锁、E2E / 桌面 / 视觉 / 根构建 / 打包 / 性能 / 字体下载 / 资源生成 / 真实发布网络任务 / 真实额度消耗。Vitest 内临时项目真实构建与回环发布获准，不等于对真实项目运行 `psb publish` 或根 build / package。

## 8. 逻辑提交切片（本轮不提交）

单切片：`fix(studio): G12 任务进度分母按请求盘面声明语言数（v1/v2 兼容读取）+ 同源回归`。包含 state.ts 一处 helper 与两行接线、新增测试、四份新增文档与 ROADMAP/README 最小同步。

## 9. 验收清单

1. 定向红态：4 红归因于合法 v2 total=0，10 控制例绿（15 例含 H1）。
2. 实现后同源全绿（15 passed，EXIT 0）。
3. 六文件组合 EXIT 0；`pnpm check` EXIT 0，计数实测对账。
4. `pnpm docs:check` 10/10；`git diff --check` 干净；README 幂等。
5. 五轴实测入证据：T2/E 组零写；T3/C1 仅 dist 轴；T4 两次请求语言数更新。
6. 保护面 693 文件聚合 `e63840ce…ccadd9` 不变；48 依赖 realpath 在本树；1974 清单零差异。
7. 回滚封存：补丁仅八文件增量、仓外副本正逆向逐 bytes/SHA 三表齐全、真树仅 `git apply --reverse --check`。
8. 不自行宣布验收通过、不关 G01/S7/W16、不放行生产；PR-01/02、G04/E08、Q03、G09/Q08、Q01、P4、B-02 保持原归属。

## 10. 返修 R1～R3 追加计划（2026-11-14，主对话验收 findings 落地）

主对话独立验收整体暂不通过，仅返修测试防线与材料；产品修复本体已独立核实，本轮不重做。基准：管理验收包 `acceptance-manifest.json`（1979 文件）与 `repair-preimages/` 八文件真前像；返修脚本/日志/回执放仓外另名目录 `C:/Users/fzp/AppData/Local/Temp/w16-g12-repair-20261114/`，旧件不覆盖。写域仍为原八文件；`state.ts` 本轮仅注释。

### 10.1 R1 精确保护 HTTP 202

- 管理实证（探针，非产品缺陷）：在独立副本仅把 `tpt-badv2-build` / `tpt-badv2-publish` 两夹具的接受响应 202 改 200（`http-status-mutation.patch`），任务与信封保持，原 15/15 仍通过——测试未保护所声称的 202 层。
- 最小补丁：`runTask` 公共助手**一处统一精确断言** `response.status === 202`（其全部调用方都是 202 场景；HTTP 层失败例 E2/E3 不走该助手，各自已有 200 + `internal(stage=http)` 断言）。保留现有业务、taskId、事件对应与副作用断言，不删例、不放宽、不改产品 `routes.ts`。
- 仓外副本重放同款变异：变异后 E4a/E4b 应因 `200 != 202` 失败（探针红线，属助手防线自证，**与 G12 产品红绿分列、不互相冒充**），并保存干净对照（同一副本无变异 15 passed）。

### 10.2 R2 同步真实方案与异常范围

- plan §5（本文件）已按真实终态修正：T3/T4 为 `buildableV2Fixture`（minimal 真实迁移 + 宿主 `productionStyleFamilyRoots` 注入自建 approved 族），E4 为「先 open typical v1 再外部写非法 v2」，成功快照允许 `dist` 目录自身及 `dist/**`。
- `state.ts` 的 helper 注释更正：实际 `.catch(() => null)` **不按异常类型/原因筛选**，接住 fallback 第二次读取（`readProjectDocument`）的全部拒绝；它只在第一次 `readProject` 返回 `ok:false` 后才执行——第一次读取坏盘（读不出/坏 JSON/非法 v1 形状）的抛错不在 catch 内（已核实）。两次读取之间的外部变化未实测，不声称覆盖。**方法体与两接线执行语义保持，不改 reader、异常策略，不新增竞态任务。**
- handoff / ROADMAP 本片段的「catch 只接形状非法 v2」说法同步更正。

### 10.3 R3 终态冻结与历史分层

- 旧 `frozen-sources.txt` 保留不覆盖；另名新增终态冻结与红绿结构化回执（仓外 `repair/` 目录）：记录新测试、helpers、实际引用的支持夹具源（`block-build-fixture.ts`、`block-helpers.ts`、`prepare-site.entry.ts`）、真实旧 state 前像、返修后 state 的完整 SHA，以及真实完整命令、命令 SHA、cwd、Node/环境、输入复算、EXIT 与逐例归因。
- 历史如实分层：A 段绿态 14/15（T3 夹具失败）是**未全绿过程记录**，不称「完整转绿」；evidence/handoff/手记中「四段每段完整同源红绿」的泛称改为分阶段事实；B/C/D 旧日志保留、不追造历史。
- R1 会改变测试源：先 lint/格式定稿，再以同一终态测试、命令、helpers 与夹具在仓外普通副本自装离线依赖、核链接 realpath 不回真树，用旧 state 真实前像跑红、恢复返修实现跑绿；预期四红仍仅为合法 v2 total 期望 2 实收 0、十一控制例通过。真树全程禁止切回前像。

### 10.4 验证命令与验收清单（返修轮）

命令与门禁同 §7（串行、各留 EXIT 与另名日志），基准换为管理 1979 快照：全文件视图 1979、保护面 693、48 链接、`package/lock`、HEAD/分支、暂存区空、无协调锁。当前独立计数 15 / 69 / 20、219 文件 3211 passed + 1 skipped；本轮不新增 it，应保持，最终按实测。

验收清单追加：
1. `runTask` 含 202 精确断言；变异重放中 E4a/E4b 因 `200 != 202` 失败、干净对照 15 passed。
2. `state.ts` 注释与代码事实一致（catch 分支、实际捕获范围、已测/未测边界分列），方法体与两接线执行语义不变。
3. 新终态冻结回执完整（八项 SHA、命令/命令 SHA、cwd、环境、EXIT、逐例归因）；A 段按事实标注未全绿。
4. 返修终态同源红绿（仓外副本：旧 state 前像 4 红/11 绿 → 返修实现 15 绿），链接不回真树。
5. 两套互斥补丁封存：A 仅撤返修（基准管理 1979 快照 + repair-preimages）、B 撤整片（基准原 1974 继承清单）；真树仅 reverse-check，仓外 `core.autocrlf=false` 实际往返三表为空。
