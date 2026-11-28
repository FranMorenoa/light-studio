---
title: W16 S7 P3 G12 任务进度语言总数——证据说明
summary: 同源红绿四段演进以源D为交卷链；副本补红不回真树；全部失败层实测保持
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-task-progress-total-plan.md
---

# W16 S7 P3 G12「构建/发布任务进度语言总数」证据说明

## 1. 证据分级约定

本文把每条事实标注为【实跑】（命令真实执行、日志另名保存于仓外证据目录）、【代码观察】（读源码得出、可复核）或【推断】。未做【实跑】的项在 §7「未验证」列出。

仓外证据目录：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-task-progress-total-20261114/`（preimages 前像、logs 全部另名日志、scripts 核验脚本、frozen-sources.txt 冻结 SHA、open-verification.json 开工核验）。

## 2. 开工核验【实跑】

- HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`、分支 `feat/w16-s7-p3-task-progress-total`、暂存区 0 项、根部无开发协调锁。
- `git status --porcelain -z -uall` 原字节 63729 B、1214 项，SHA `abd42dba…fc646b3`，与交接包 inherited-status.z **逐字节相等**（`cmp` 通过）。注意：交接包 status 是 `-z -uall`（NUL 分隔 + 未跟踪目录展开到文件）口径；默认口径 512 行不可比，以 `-uall` 对齐。
- 1974 继承清单逐 bytes/SHA：missing 0 / different 0；全树视图清单外 94 项（`tests/.tmp` 测试临时残留 50 项 + `node_modules` 安装产物 44 项），与基线形态一致，未改动。
- 保护面 693 文件、6678906 B，聚合 SHA `e63840ce…ccadd9`（码元排序口径；`localeCompare` 口径会得到不同聚合值，已归因为本脚本口径差异而非内容差异）。
- 48 个 `@psb` 链接 realpath 全部在本树，0 漂移。
- 前像：`state.ts` `0e5deec9…a47f1c7f`、`docs/ROADMAP.md` `12fc81c9…df1bf9`、`docs/README.md` `355f5c65…f09b5d`，存于证据目录 preimages/。其余五个写域文件为新增，无前像。

## 3. 产品修改（【实跑】+【代码观察】）

`apps/studio/src/server/state.ts`（前像 → 终态 `714bae1d…0315f1bf`）：

1. 新增私有方法 `readDeclaredLocaleTotal(root)`：先 `readProject`（v1 合法取值；v1 坏盘抛错原样上抛、不经 catch）；`ok:false`（版本高于 v1）才调 `readProjectDocument(root).catch(() => null)`——`ok:true` 取声明语言数（合法 v2 修复点），`ok:false`（未来版本）或 `null`（第二次读取抛错，典型来源为形状非法 v2）回 0（旧值）。catch 包住的是该 fallback 分支，且**不按异常类型/原因筛选**——它接住第二次读取的全部拒绝；因只在第一次 `ok:false` 后执行，v1 坏盘不进入。两次读取之间的外部变化未实测。
2. `startBuild` / `startPublish` 各改一行：`const project = await readProject(root); const total = project.ok ? … : 0;` → `const total = await this.readDeclaredLocaleTotal(root);`。
3. import 零新增（`readProjectDocument` 已在）；`tasks.ts`、`routes.ts`、`index.ts`、锁、版本门、事件 schema、UI 零改动。

失败分层保持的机制依据【代码观察】：旧 `readProject` 对 `schemaVersion=2` 在形状校验**前**返回 `ok:false`（`project-file.ts:88-93`），因此合法 v2 与形状非法 v2 旧行为同为 `total=0`；`readProjectDocument` 对非法 v2 在 `parseProjectV2Document` 抛 `ProjectFileError('invalid-shape')`（`project-v2.ts:6-10`）。fallback 的 catch（接住第二次读取的全部拒绝）正是让这类抛错折算回 `total=0`、保持「202 + 任务内失败」而不搬到锁外 HTTP 层的机制；静态输入的失败层回归已实测通过，两次读取间外部变化未验证。

## 4. 同源红绿（冻结源 → 仓外隔离副本补红 → 真树同源绿）

命令（Git Bash，PATH 前置 nodejs-24.11.1，`CODEBUDDY_SAFE_DELETE_ENABLED=0`）：
`pnpm exec vitest run tests/unit/studio/server/task-progress-total.test.ts --reporter=verbose`

测试源在定稿过程中经历四段（A 探针定稿 → B 夹具重写 → C 格式化 → D lint 修复）。**历史如实分层**：A 段绿态 14/15（T3 夹具失败）是**未全绿过程记录**，不称完整转绿；B/C/D 段各自建立了完整同源红绿（红态在仓外隔离副本实跑、绿态在真树同源实测），不拼接不同源证据；**主对话验收核实的交卷链为源 D**：

| 段 | 测试源 SHA | 红态（旧 state 前像 `0e5deec9…`，仓外隔离副本） | 绿态（真树实现 `714bae1d…`） | 日志 |
| --- | --- | --- | --- | --- |
| A | `d2f01572…` | （过程记录，副本链未建，真树首败 4 红/11 绿，EXIT 1） | **14/15，T3 夹具失败——未全绿过程记录** | first-red.log、first-green.log |
| B | `5315afa8…` | 4 failed / 11 passed，EXIT 1 | 15 passed，EXIT 0 | red-replica-first.log、final-green.log |
| C | `c19bef15…` | 4 failed / 11 passed，EXIT 1 | 15 passed，EXIT 0 | red-replica-final-red.log、final-green-c.log |
| D（验收核实） | `e0430ba3…53370` | 4 failed / 11 passed，EXIT 1 | 15 passed，EXIT 0 | red-replica-red-d.log、final-green-d.log |

红态副本：`C:/…/red-replica/`，真树拷贝（排除 node_modules/.git/tests/.tmp）+ 旧 state 前像覆盖 + `pnpm install --frozen-lockfile --offline --ignore-scripts`（EXIT 0，red-replica-install.log）；副本内 16 个顶层 `@psb` 链接 realpath 全部在副本内（node -e 实测），**链接不回真树**。全程未对真树做任何 reset/checkout/restore/stash/前像切回。

### 4.1 首败归因【实跑】

4 个红例（T1/T2/T3/T4）的失败点全部是同一断言：合法 v2 项目的 `queued` 进度帧 `total` 期望 2、实收 0（`AssertionError: expected { type:'task.progress', …(4) } to match object { …, total: 2 }`）——归因唯一：v1-only `readProject` 对 `schemaVersion=2` 返回 `ok:false` → `total=0`（G12）。红例无一由夹具/断言缺陷引起；控制例 11 个全绿，证明夹具与断言机制无误。

### 4.2 过程中的夹具/断言修正（如实记录，均在定稿前）

1. 探针 v0：import 路径 `../../support/` 少一级 → 改 `../../../support/`（模块解析错误，非产品）。
2. 探针 v1：`expectArtifactOnlyDiff` 的过滤漏掉快照里的 `dist` 目录哨兵本身（`'dist'` 不以 `dist/` 开头）→ 过滤条件补 `path !== 'dist'`。该修正使 C1/C2 控制例从「断言缺陷红」恢复「旧行为绿」。
3. T3 首版用 `syntheticFixture`（族在项目内 templates）在 Studio 链路失败 `errorKind:'diagnostics'`【实跑，t3-probe*.log】：同参直调 `runBuild` 复现成功与失败的差异后定位【代码观察】`block-source.ts:162-195`——`productionStyleFamilyRoots !== undefined` 时项目内族根被完全忽略，资源只从宿主生产根找（S6 既定边界）。处置：T3/T4 改用 `buildableV2Fixture`（minimal 夹具真实迁移升 v2 + 自建 approved 族，族根按 `blocks.test.ts` 既有先例经 `productionStyleFamilyRoots` 注入），不 mock、不注册生产资产。
4. 诊断期直调探针自身的 `newId` 曾写成 27 字符触发 ZodError（ULID 26 位）——探针笔误，非产品，已修正后废弃探针。
5. prettier 格式化（C 段）与 eslint 修复（D 段：`cleanup: family.cleanup` → 箭头包装；`runTask` 的 queued/precheck 去掉多余 `as ProgressEvent`、类型改 `SseEvent`）各改变测试源一次，各自重建同源红绿。

## 5. 验证矩阵逐项结果（全部【实跑】，源 D）

| 例 | 结果 | 关键实测 |
| --- | --- | --- |
| T1 合法 v2 build | 绿 | 202+taskId；queued `{done:0,total:2}`、precheck 同；task.done 到达 `ok:false errorKind:'diagnostics'`（无族注入时 v2 构建真实失败，如实记录）；五轴零写 |
| T2 合法 v2 publish | 绿 | 202+taskId；queued/precheck `total=2`；`task.done{ok:false,errorKind:'version'}`，事件键 `['errorKind','ok','taskId','type']`；五轴零写（无 dist/.lock/.git，源含目录集合逐字节不变） |
| T3 v2 构建成功 | 绿 | 隔离夹具+宿主注入族：202；queued/precheck `total=2`；`task.done ok:true` artifacts `dist/.preview/zh-CN`+`en`；`write` 帧 `{done:2,total:2}`；`preview.ready` locales `['zh-CN','en']`；快照新增全在 `dist/` 下，源轴零变化 |
| T4 外部改语言 | 绿 | 同实例第一次 build `total=2`；外部 `writeProjectV2` 改 `['zh-CN','en','fr-FR']` 并 `readProjectDocument` 复核后第二次 build `queued/precheck total=3`——新鲜读盘、无 open 缓存；fr-FR 无地址时终态如实、不断言 |
| C1 v1 build 控制 | 绿 | queued/precheck `total=2`；`task.done ok:true`；`write` 帧 `done=2 total=2`；`preview.ready ['zh-CN','en']`；新增仅 `dist/` |
| C2 v1 publish 控制 | 绿 | queued/precheck `total=2`；`task.done ok:true` artifacts `dist/zh-CN`+`dist/en`；`publish-record.json` 落盘；新增仅 `dist/` |
| E1a/E1b future(=3) | 绿 | 先 open v1 后改盘：202 + `task.done version`；queued/precheck `total=0`（旧值保持） |
| E2a/E2b 坏 JSON | 绿 | 先 open 后破坏：HTTP 200 `internal(stage=http)`，信封键 `['errorKind','ok','params']`，无 taskId；400ms 有限窗口无 task 事件；五轴零写 |
| E3a/E3b 非法 v1 形状 | 绿 | 同 E2 层与信封 |
| E4a/E4b 非法 v2 形状 | 绿 | 先 open v1 后写非法 v2（保留 styleFamily）：**202 + taskId + 任务内失败**——build `errorKind:'internal'`（读盘抛错被 runBuild try 分类），publish `errorKind:'version'`（版本门先于形状校验）；未变成锁外 HTTP 异常；五轴零写。旧产品行为经红态实跑证实与断言一致，未硬抄 |
| H1 助手自证 | 绿 | 文件字节不变时空目录新增/删除均被 diffOf 检出（沿用上片通过验收的同构实现） |

F 组佐证（不重跑队列）：not-a-project 与锁边界由既有 `publish-boundary-regression.test.ts`（六文件组合内，69 passed 含其 5 例）与 `lock-matrix.test.ts`（20 passed，另列）覆盖；新代码不触碰 `activeRoot` 与 `TaskRunner`，无时序影响。

## 6. 门禁【实跑】

| 命令 | 结果 | 日志 |
| --- | --- | --- |
| 定向（源 D） | EXIT 0，15 passed | final-green-d.log |
| 仓外副本定向（源 D，旧前像） | EXIT 1，4 failed / 11 passed | red-replica-red-d.log |
| 六文件组合 | EXIT 0，6 文件 69 passed | six-files-d.log |
| lock-matrix（另列） | EXIT 0，20 passed | lock-matrix-d.log |
| `pnpm check` | EXIT 0，**219 文件 3211 passed + 1 skipped** | pnpm-check-final.log |
| `pnpm check` 对账 | 基线 218 文件 3196 passed + 1 skipped；新增 1 文件 15 例：3196+15=3211 ✓，文件 218+1=219 ✓，skipped 不变 | 同上 |
| eslint 定向（state.ts + 新测试） | EXIT 0（3 条既有 warning 属基线，未新增） | eslint 定向回执（/tmp/eslint-scope.log） |
| scoped prettier --check | 写域文件全部符合 | 同上 |
| `pnpm docs:check` / `--write-index` / `git diff --check` | 见 §6.1（文档定稿后回填） | docs 门禁日志 |

## 6.1 文档门禁与回滚回执（文档定稿后补录，【实跑】）

- `node scripts/check-agent-docs.mjs --write-index`：EXIT 0（write-index.log）。
- `pnpm docs:check`：EXIT 0，10/10 规则全绿（docs-check.log）。
- `git diff --check`：EXIT 0，无空白错误。
- 终态复核（final-verification.json）：1974 清单 missing 0 / 意外差异 0；实际变化恰八文件（state.ts、docs/README.md、docs/ROADMAP.md 修改 + 五新增），零越域；保护面 693/6678906 B/`e63840ce…ccadd9` diff 0；48 依赖链接 0 漂移；package/lock 未变；HEAD/分支不变、暂存区空；status `-z -uall` 终态 64018 B / SHA `0df56b84…709b918`（基线 63729 B 的增量即本轮五新增文件的条目字节，如实记录——status SHA 变化不代表越域，逐文件核验为准）。
- 增量补丁与回滚：补丁（仅八文件增量、三既有前像来自真实 1974 继承视图、五新增按新增 hunk）封存于仓外证据目录，bytes / SHA / 头数 / 生成时间 / 命令 EXIT / 正逆向三表见仓外 `rollback-receipt.json`（本文件按纪律不嵌补丁自身哈希）。真树仅 `git apply --reverse --check` EXIT 0，未实际回滚；仓外终态副本 `core.autocrlf=false` 下逆向实际应用后 1974/1974 逐 bytes/SHA 恢复（missing/different/extra 全 0，五新增移除），正向实际应用后八文件逐 bytes/SHA 等真树终态（diffs 0）。副本首建未显式关 autocrlf 时逆向曾出现 3 文件行尾转写漂移，显式 `core.autocrlf=false` 后逐字节恢复——已录手记。

## 7. 未验证（如实）

- 未运行 E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资源生成 / 真实发布网络任务 / 真实额度消耗；`pnpm test:e2e`、`pnpm test:desktop` 未跑。
- 未验证 UI 点击（进度条在界面上的观感）、OS 进程退出码、全程持锁、无限 SSE 无事件、真实并发采样。
- SSE「无事件」断言是约 400ms 有限窗口观察。
- T3 的 v2 构建成功例依赖隔离夹具与宿主注入族（不注册生产资产），不据此宣布 v2 生产构建/发布可用；合法 v2 发布仍被版本门拒绝（T2 实测）。
- T1/T4 中 v2 构建失败例的 `errorKind:'diagnostics'` 是无族资源时的真实终态记录，不作发布政策结论。

## 8. 返修 R1～R3 轮（2026-11-14，主对话验收 findings 落地，【实跑】）

主对话独立验收核实产品修复本体与 D 链后整体暂不通过，仅返修测试防线与材料。返修基准：管理验收包 1979 快照（开工核验 missing 0 / different 0，status 64018 B 逐字节相等）与八文件 repair-preimages（逐字节等于真树）。返修脚本/日志/回执在仓外另名目录 `C:/Users/fzp/AppData/Local/Temp/w16-g12-repair-20261114/`，旧件不覆盖。

### 8.1 R1：runTask 一处统一 202 精确断言 + 仓外变异重放

- 测试源演进为返修终态 `046a0a87…458137`（仅 runTask 内新增一处 `expect(response.status).toBe(202)` 及注释；不删例、不放宽、不新增 it，不改产品 routes）。
- 仓外副本（离线安装 EXIT 0、16 个 @psb 链接 realpath 全在副本内，check-links.mjs EXIT 0）重放管理同款变异：routes.ts 两处接受响应 202→200（仅 root 含 `tpt-badv2` 的夹具命中，含探针 stderr 标记）。**变异后 2 failed / 13 passed（EXIT 1）**，失败恰为 E4a/E4b，断言原文 `/api/build 必须以 202 接受（非 200 业务响应）: expected 200 to be 202` 与 `/api/publish …: expected 200 to be 202`；stderr 探针显示变异分支实际选择 200（replica-mutated.log）。
- 干净对照：routes 恢复原样（`5e7686e1…`）后 15 passed（EXIT 0，replica-clean-control.log）。变异属**助手防线自证**（证明测试会拦截 202 层回退），与 G12 产品红绿分列、不互相冒充；不证明真实产品当前返回错误（真树当前正确，tree-green-postrepair.log 15 passed）。

### 8.2 R2：真实方案与异常范围说明同步

- plan §5 T3/T4 改按真实 `buildableV2Fixture`（minimal 真实迁移 + 宿主 `productionStyleFamilyRoots` 注入自建 approved 族），E4 改按源码事实「先 open typical v1 再外部写非法 v2」，成功快照允许 `dist` 目录自身及 `dist/**`。
- `state.ts` 注释更正（返修后 `8791630c…aa1b1`）：`.catch(() => null)` 不按异常类型/原因筛选，接住 fallback 第二次读取的全部拒绝；仅在第一次 `readProject` 返回 `ok:false` 后执行，第一次读取坏盘的抛错不在 catch 内；两次读取之间的外部变化未实测、不声称覆盖。**方法体与两接线执行语义保持（执行语义等价于管理核实的 `714bae1d…`）。** handoff / ROADMAP 本片段同步更正。

### 8.3 R3：终态权威冻结与历史分层

- 终态冻结与红绿结构化回执：仓外 `final-freeze-receipt.json`（新测试 `046a0a87…`、helpers、三个实际引用支持夹具源、旧 state 前像 `0e5deec9…`、管理基准 `714bae1d…`、返修后 state `8791630c…` 的完整 SHA；命令 `pnpm exec vitest run tests/unit/studio/server/task-progress-total.test.ts --reporter=verbose` 及命令文本 SHA `1f8ac275…700c3`、cwd、Node v24.11.1 / pnpm 12.14.0 / CODEBUDDY_SAFE_DELETE_ENABLED=0、安装命令 EXIT 0、EXIT 与逐例归因）。旧 `frozen-sources.txt` 与 A/B/C/D 日志保留不覆盖。
- 历史如实分层：A 段（绿态 14/15、T3 夹具失败）为**未全绿过程记录**；B/C/D 段各自完整同源红绿，D 段为主对话验收核实链——见 §4 表格修正。
- **返修终态权威同源红绿**（同一终态测试 `046a0a87…`、同一命令、同一 helpers/夹具）：副本旧 state 前像 `0e5deec9…` → **4 failed / 11 passed（EXIT 1）**，四红仍全部为合法 v2 `queued` total 期望 2 实收 0（R1 的 202 断言在红态通过，归因不变）；副本恢复返修实现 `8791630c…` → **15 passed（EXIT 0）**；真树同源 **15 passed（EXIT 0）**。真树全程未切回前像。

### 8.4 返修门禁与两套回滚（【实跑】）

- 返修轮门禁全绿：新文件 verbose 15 passed、六文件 69 passed、lock-matrix 20 passed、`pnpm check` 219 文件 3211 passed + 1 skipped（不新增 it，计数与管理独立计数一致）、scoped prettier 全符合、官方索引 / `pnpm docs:check` / `git diff --check` 均 EXIT 0。
- 终态复核：1979 管理快照基准 missing 0，差异恰 7 项全在八文件白名单内（README 幂等未变）、零越域；保护面 693/6678906 B/`e63840ce…ccadd9` diff 0；48 链接 0 漂移；package/lock 未变；HEAD/分支不变、暂存区空；status `-z -uall` 与管理验收快照逐字节相等（64018 B / SHA `0df56b84…709b918`——status 行不随文件内容变化，逐文件核验为准）。
- 两套互斥回滚补丁（真树仅 `git apply --reverse --check` EXIT 0，均通过）：A 仅撤返修（基准 = 管理 1979 快照八文件真前像，仅含实际变化 7 文件，README 无变化不造 diff）、B 撤整片（基准 = 原 1974 继承清单：三既有真实前像 + 五新增删除）。仓外副本 `core.autocrlf=false` 实际往返：A 逆向后与 1979 管理快照逐 bytes/SHA 全等（三表全空）→ 正向八文件等返修终态；B 逆向后与 1974 继承视图逐 bytes/SHA 全等（三表全空）→ 正向等返修终态。bytes / SHA / 头数 / 生成时间 / EXIT 见仓外 `repair-patch-receipt.json` 与 `repair-roundtrip-receipt.json`（本文件按纪律不嵌补丁自身哈希）。
