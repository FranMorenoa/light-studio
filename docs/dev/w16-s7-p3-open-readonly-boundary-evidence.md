---
title: W16 S7 P3「G14 打开 / 状态 / 迁移计划只读边界」实测证据（含验收返修 R1–R3）
summary: 两新增 13 例（库层 7 + 真实回环 HTTP 6，含 2 例快照助手自证）、原定六文件组合 32 例、G09 库层单列 9 例、全量 226 文件 3261 passed 加 1 skipped；L4/L5/L6 改为 read 与 plan 逐入口「基线→调用→立即比较」，S1/S2 显式断言 state 的 problems 键存在且为 []，L7/S6 改为独立基线并断言差异恰为目标项；零产品改动，Q08 与恢复策略保持未决
status: draft
date: 2026-11-15
sources:
  - docs/dev/w16-s7-p3-open-readonly-boundary-plan.md
  - tests/unit/project-io/open-readonly-boundary.test.ts
  - tests/unit/studio/server/open-readonly-boundary.test.ts
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-mixed-version-boundary-master-acceptance.md
  - docs/dev/w16-s7-p3-mixed-version-boundary-handoff.md
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/migration.ts
  - apps/studio/src/server/routes.ts
  - packages/project-io/src/migration.ts
  - packages/project-io/src/project-file.ts
  - packages/project-io/src/page-layout.ts
  - packages/project-io/src/lock.ts
---

# W16 S7 P3「G14 打开 / 状态 / 迁移计划只读边界」实测证据

本文件只记录**当前实现事实**：把 `compatibility-matrix.json` gaps:G14（`level: inference`）里仍缺的
「文件元数据 / 目录 / 事务现场」保护，补成可复跑的真实库层与真实回环 HTTP 回归证据。它不是产品修复、
不是 Q08 修复策略或诊断归属的裁决，不是恢复（recover）语义证明，也不把「读取接纳」解释成「写入许可」。
**仅交候选**，不自行宣布验收通过，不关闭 G14 / G09 整体 / G01 / S7 / W16，不作生产放行。逐例「预期」
在计划文档中为按源码推导值，本文件记录实跑命中值。

本版为**主对话验收返修后**的证据：在原 G14 交卷候选基础上按 R1 / R2 / R3 三条 finding 加强取证结构
（逐入口基线、`problems` 键存在断言、助手自证独立基线），业务断言与用例数未变。

## 1. 现场与开工核对（全部只读）

| 核对项 | 实测 |
| --- | --- |
| 工作树 / 分支 / HEAD | `w16-s7-p3-open-readonly-boundary` / `feat/w16-s7-p3-open-readonly-boundary` / `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| 继承权威 | `inherited-manifest.json` **2000 文件**；`inherited-status.z` **65371 B / 1240 项** / SHA-256 `25c16c75a2795c2a63232b4926ae077743d0aad81fa0556580cdccea8217f653`（`git status --porcelain -z -uall` 原字节，不是压缩包，也不是干净 HEAD） |
| 继承视图逐 bytes/SHA | 2000 / 2000 命中，`missing` / `different` / `extra` 三表全空 |
| 相对上一片冻结终态（1999）差异 | 新增 1 篇 `docs/dev/w16-s7-p3-mixed-version-boundary-master-acceptance.md`；修改 `docs/README.md`、`docs/ROADMAP.md`；零删除 |
| 暂存区 / 协调锁 | `git diff --cached --name-only` 空；仓根无 `.lock` / `*.keeper` / `*.heartbeat` / `coordination` 类开发协调锁 |
| 保护资产面（四前缀） | 693 文件 / 6678906 B / 聚合 SHA-256 `e63840ce…`，与本片写域零交集 |
| 依赖链接隔离 | 48 个 `@psb/*` 链接 `realpath` 全在本树，零指回源树 |
| 包与锁 | `package.json` / `pnpm-lock.yaml` 与继承视图逐 bytes 相等，未重装 |
| 开工真前像 | `docs/ROADMAP.md` 543482 B / `edaa08027f3af4c536534188db22ac661c138a9309cb1a3cff7ed900d267d976`；`docs/README.md` 78254 B / `816c9cf50db1f972f190decb916e870f930e85920b3ef00c828546a05a7e4ff0`（存仓外 `preimages/docs/`） |

**返修开工复核（2026-11-15 追加）**：冻结基线 `2006 文件 / 聚合 1bd588ebf3125712b1cf6a9be8092f7ab23115a2e96c173eebc98438e75c39fb`
`--verify` 复核 `missing / different / extra` 全空，确认交卷候选未被外部改动；八文件「返修前」内容已复制
到仓外 `preimages-repair/`（回执 `receipts/g14-repair-preimages.json`，8/8 逐 bytes/SHA 自校验通过），
其中 `docs/ROADMAP.md` 544966 B / `25dfb34c…`、`docs/README.md` 79635 B / `68984ff2…`，
两份测试 26551 B / `b0838feb…`、28289 B / `ec3d09c5…`，计划 27089 B / `0ef0b3c1…`。发现零漂移，
未覆盖任何既有回执。

开工闸门脚本 `scripts/g14-gate-audit.mjs` 14 项 14/14 通过，回执 `receipts/g14-gate-audit.json`。
计划文档落盘后 `scripts/g14-plan-selfcheck.mjs` 17 项 17/17 通过，回执 `receipts/g14-plan-selfcheck.json`。
两份测试落盘后 `scripts/g14-test-static-check.mjs` 23 项 23/23 通过（零 mock、`it` 计数、mtime 轴存在、
首次 open 前取基线、哨兵明示、不调用 apply / recover、无 sleep 猜时钟），回执
`receipts/g14-test-static-check.json`。

返修阶段新增 `scripts/g14-repair-plan-selfcheck.mjs`（23 项 23/23，覆盖 §12 的 R1–R3、逐例、写域、
验证与回滚）与 `scripts/g14-repair-static-check.mjs`（**38 项 38/38**，机械复核逐入口基线顺序、
`problems` 键存在、禁用 `?? []`、独立基线与「差异恰为目标项」、结构 / mtime 双视图分工），回执
`receipts/g14-repair-plan-selfcheck.json`、`receipts/g14-repair-static-check.json`。

## 2. 写域与逐文件职责

| # | 文件 | 动作 | 职责 |
| --- | --- | --- | --- |
| 1 | `tests/unit/project-io/open-readonly-boundary.test.ts` | 新增 | 库层 L1–L7：真实 `readProjectDocument` / `planProjectMigration` 的读取、计划、拒绝、存量事务现场与 Git 基线；L7 为快照助手自证 |
| 2 | `tests/unit/studio/server/open-readonly-boundary.test.ts` | 新增 | Studio S1–S6：真实 `createStudioServer` + 回环 HTTP，open / state / plan **分阶段**取证；S6 为快照助手自证 |
| 3 | `docs/dev/w16-s7-p3-open-readonly-boundary-plan.md` | 新增 | 本片计划、自检与 §12 返修计划 / 结果 |
| 4 | `docs/dev/w16-s7-p3-open-readonly-boundary-evidence.md` | 新增 | 本文件 |
| 5 | `docs/dev/w16-s7-p3-open-readonly-boundary-handoff.md` | 新增 | 复跑命令、逐例索引、材料索引、交回事项 |
| 6 | `docs/records/2026-11-15-w16-s7-p3-open-readonly-boundary-工作树手记.md` | 新增 | 工作树手记 |
| 7 | `docs/ROADMAP.md` | 两处最小同步 | §2 追加本片一段；§4.5 S7 项末追加一句；不重排、不勾 S7 |
| 8 | `docs/README.md` | 仅官方索引 | `node scripts/check-agent-docs.mjs --write-index` 机械生成 |

产品源码、既有测试 / helpers / fixtures、仓内脚本、依赖与锁、ADR / 冻结规格 / `ARCHITECTURE.md`、旧矩阵、
保护资产、registry 全部零写。未建新树 / 分支，未 `reset` / `clean` / `checkout` / `restore` / `stash`，
未创建或触碰开发协调锁。两份测试均**零产品模块 mock**（无 `vi.mock` / `vi.fn` / `spyOn` / `jest.mock`），
未新增运行时依赖。

## 3. 逐例事实

### 3.1 库层 L1–L7（`tests/unit/project-io/open-readonly-boundary.test.ts`，7 例）

| 例 | 入口与取证结构 | 实测命中值 |
| --- | --- | --- |
| L1 | `readProjectDocument(root)` | `ok=true`、`kind='v1'`、`schemaVersion=1`；`rawText` 与 `project.json` 磁盘字节逐字节相等；source（键集合 / `kind` / `bytes` / `mtimeMs` 含根）、artifact（`migrations` / `exports` / `dist` / `.trash` / `.txn` 不存在）、`.lock` 不存在、流程未创建 `.git` 全部成立 |
| L2 | `planProjectMigration(root)` | `ok=true`、`status='planned'`、`from=1`、`to=2`、`migrationId` 非空字符串；`summary` 实为 `{pageCount:1, moduleCount:0, legacyBodyCount:1, legacyLayoutCount:0}`；`requiresLegacyStyleFamilyReview=true`；`sourceProjectSha256` 存在；`pages[0].relativePath` 指向唯一页；**未断言两次 UUID 相等**，未调用 apply |
| L3 | `planProjectMigration(root)` | 合法 v2 由真实 `writeProjectV2` 写入、`readProjectDocument` 复核 `kind='v2'`、页由真实 `writeFrontMatter` 写入、`readPageDocument` 复核 `kind='v2'`；plan 返回 `status='already-v2'`，`Object.keys(value)` **不含** `plan`，`value.project.schemaVersion=2`；源零变化 |
| L4 | **逐入口两段**：①`beforeRead` → `readProjectDocument` → 业务断言 → **立即** `expectSourceUnchanged`；②`beforePlan` → `planProjectMigration` → 业务断言 → **立即** `expectSourceUnchanged` | 读：`ok=false`、`diagnostics` 恰 1 条、`code='project.schema_too_new'`、`severity='error'`、`params={found:3,supported:2}`、`target.kind='project'`、`evidence.path` 指向 project.json；计划：**原样返回同一失败**（`ok=false`、不抛）；两段各自的源比较均全等 |
| L5 | **逐入口两段**：①`beforeRead` → read → 比较 → `expectSentinelIntact('read 入口')`；②`beforePlan` → plan → 比较 → `expectSentinelIntact('plan 入口')` | `.txn/g14-sentinel/**` 与 `migrations/g14-sentinel/**` 哨兵（`manifest.json` 内 `note: '夹具哨兵，非合法事务'`）在**每个入口后**都 bytes / `mtimeMs` 全等；两段各自 `readdir('.txn')=['g14-sentinel']`、`readdir('migrations')=['g14-sentinel']`、`.lock` 不存在、`exports` / `dist` / `.trash` 不存在；未调用 `applyProjectMigration` / `recoverProjectMigration` |
| L6 | **逐入口两段**：①`beforeReadTree` → read → `assertGitUnchanged('read 入口')` → 源快照比较；②`beforePlanTree` → plan → `assertGitUnchanged('plan 入口')` → 源快照比较 | 两个入口后**分别**：`rev-parse HEAD` 相等；`status --porcelain -z -uall` **原字节**相等；`ls-files -s`（index）原字节相等；`.git` 存在且不进 bytes 轴（`skipDirs=['.git']`） |
| L7 | 快照助手自证（`scratch` 独立目录），每项「恢复现场 → 重新取基线 → 单一变异」 | 完全一致不抛；六项结构差分**各自** `diffTrees(..., {mtime:false})` 恰为 `+empty2` / `-empty1` / `+b.txt` / `bytes:a.txt` / `kind:a.txt` / `kind:empty1`；`utimes` +1 小时后的「内容与路径相同、仅 mtime 改变」在文件 / 目录 / 根分别恰为 `mtime:a.txt` / `mtime:sub` / `mtime:.`；还原后再次一致 |

### 3.2 Studio 层 S1–S6（`tests/unit/studio/server/open-readonly-boundary.test.ts`，6 例）

服务脚手架沿用既有 `startServerOnTypical`（`backgroundDerivation:false`、固定时钟 / 固定 id），每例独立
目录，用例结束**立即** `stopServer`（`finish()`），`afterAll` 仅兜底。

| 例 | 分阶段入口 | 实测命中值 |
| --- | --- | --- |
| S1（B 典型 v1 三段） | ①基线 → `POST /api/open {root}` → 比较；②新基线 → `GET /api/state` → 比较；③新基线 → `POST /api/migration/plan {}` → 比较 | open：HTTP 200、`ok=true`、`project.schemaVersion=1`、`counts.pages=4`、`value` 键集合**不含** `problems`；state：`value` **存在** `problems` 键（`Object.keys` 含之）且 `toEqual([])`、`counts.pages=4`、4 个 typical 页 id 全可见；plan：`status='planned'`、`planId` 非空、`summary` 存在、`requiresLegacyStyleFamilyReview=true`；三段各自「基线→请求→比较」全等（含根与 `.studio/session.json` 的 bytes / mtime） |
| S2（B 合法 v2 三段） | 同 S1 | v2 由真实 writer + reader 复核；open：`project.schemaVersion=2`、`counts.pages=1`、不含 `problems`；state：`problems` 键存在且为 `[]`、页 id 恰为 `[V2_PAGE]`；plan：`status='already-v2'`、键集合**不含** `planId`；源零变化 |
| S3（B 拒绝盘面） | 基线 → open → 比较 | `project.json` 改 `schemaVersion:3` 合法 JSON 后：HTTP **200**、`ok=false`、`errorKind='diagnostics'`、`diagnostics` 恰 1 条且 `toMatchObject({code:'project.schema_too_new', severity:'error', params:{found:3,supported:2}, target:{kind:'project', id:'project.json'}})`、`value` 不存在；并显式断言 `errorKind` **不在** `['schema','precondition','env']` 中；源零变化 |
| S4（E 存量现场） | ①open ②state ③plan 三次比较 | 哨兵 `manifest.json` / `preimage/project.json` 原字节相等，两目录 `readdir` 恰为 `['g14-sentinel']`；`.lock` 仍不存在；`migrations` / `exports` / `dist` / `.trash` 未被创建；`.git` 未被创建；三步后 `plan` 仍 `planned`（存量现场未被隐式 recover 成 `already-v2`） |
| S5（F Git 轴） | ①open ②state ③plan 三次比较 | `rev-parse HEAD` 三步后相等；`status --porcelain -z -uall` 原字节相等；`ls-files -s` 原字节相等；`.git` 存在且不进 bytes 轴 |
| S6（G 助手自证） | `freshDir` 直接调用快照助手 | 与 L7 同口径：六项结构差分 + 文件 / 目录 / 根三层 mtime 差分均以独立基线自证「差异恰为目标项」；完全一致不抛。另记录一次 Studio 未 freeze 场景的 mtime 自然推进实测（见 §4） |

### 3.3 计数口径

- 业务例 **11**（L1–L6 共 6、S1–S5 共 5）；助手自证 **2**（L7、S6），合计 **13**。
- 助手自证单独成 `describe`，与业务例分列计数，**不**混入「只读边界覆盖」；未为凑数量加 `it`，未删例、
  未放宽既有断言。返修（R1–R3）只增加基线取点与差分断言，用例数保持 13。

## 4. 五轴分列（含 mtime 子轴）

| 轴 | 库层 L1–L6 | Studio S1–S5 | 说明 |
| --- | --- | --- | --- |
| source | 全树相对 POSIX 路径集合（含根 `'.'`）、`kind`、文件 `bytes`、文件与目录 `mtimeMs`；目录集合单独排序比对；L4 / L5 / L6 每个入口各有自己的基线 | 同左，额外覆盖服务启动期写入的 `.studio/session.json` 与根 mtime；S1 / S2 三段各自独立 | `mtimeMs` 精确相等，不加容差、不 `Math.round`；不纳入 `atime` / `ctime` / `birthtime`；库层 setup 末尾把文件 `utimes` 到 `2020-01-01T00:00:00.000Z` 并读回实际值作基线，目录 `utimes` 拒绝时记限制仍按实际值比较；Studio 侧不 freeze |
| artifact | `migrations` / `exports` / `dist` / `.trash` / `.txn` 不存在（L5 改为「哨兵保持原样 + 无新增子项」，且**每个入口后都重查**） | 同左（S4 同 L5） | 不把「无产物文件」说成「无目录副作用」 |
| Git | L6 真实 `init` + 4 条 `config` + `add -A` + `commit` 后**两个入口分别**断言 `HEAD` / status 原字节 / `ls-files -s` | S5 同口径，三步各比较一次 | 其余盘面只写「流程未创建 `.git`」，不声称 Git 记录零变化 |
| runtime-lock | `.lock` 前后不存在（L5 每段重查） | 同左 | `state()` 经 `lockSnapshot` → `readLockInfo`，`ENOENT` 返回 `{ok:true,value:null}`，不创建锁；本片不手写真项目锁，合法锁语义需真实产品会话，未在本片声称 |
| traces | 库层无 HTTP / watcher，事件流未观察 | HTTP 响应本身即输出，不称「无痕迹」；未订阅 SSE，watcher 事件流未观察 | 有限窗口不等于无限序列，不作「零事件」承诺 |

**mtime 精度与限制**：库层把夹具时间固定到明确旧值，比较按实际 `stat` 精度；Studio 侧不 freeze，基线取
实际值。S6 记录一次同内容连续重写的实测：`probeFirst=1794755390892.3481` → `probeSecond=1794755390893.3481`
（`advanced=true`，`deltaMs=1`），说明**该次观测**中改写可被 `mtimeMs` 分辨。这只是单点事实，不是
「任何时刻、任何文件系统都能分辨同内容重写」的保证；同一时钟刻度内重写相同字节仍可能不可观察，本片
不把这种情况写成已证明。mtime 轴的可确认方向是：**入口若改动 mtime，必被检出**。

## 5. 命令 / EXIT / 计数 / 首败归因

### 5.1 通过链（脚本、日志均在仓外 `logs/`，返修后终态源）

| 序 | 命令（`PATH` 前置 Node24，`CODEBUDDY_SAFE_DELETE_ENABLED=0`） | 结果 |
| --- | --- | --- |
| 1 | `pnpm exec vitest run <两份新增> --reporter=verbose` | EXIT 0；**2 文件 / 13 passed**；L1–L7 加 S1–S6 全绿 |
| 2 | 原定六文件组合（两份新增 + `project-io/migration` + `studio/server/migration` + `studio/server/tolerant-state` + `studio/server/mixed-version-boundary`）verbose | EXIT 0；**6 文件 / 32 passed**，逐文件 `7 + 6 + 4 + 2 + 2 + 11`；组合未被替换 |
| 3 | `tests/unit/project-io/mixed-version-boundary.test.ts` 单列 | EXIT 0；**1 文件 / 9 passed**（G09 R1 三盘面 source 防线未回退） |
| 4 | `pnpm exec prettier --check` 仅本片文件 | EXIT 0；`All matched files use Prettier code style!` |
| 5 | `pnpm check` | EXIT 0；**226 文件 / 3261 passed + 1 skipped（3262）**；lint `✖ 3 problems (0 errors, 3 warnings)` |
| 6 | `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check` | 串行三条，见 §8 索引；单测后执行，不并行 |

环境实测：Node `v24.11.1`、pnpm `12.14.0`、`node=E:/software/develop/envs/nodejs-24.11.1/node.exe`、
`pnpm=E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js`、`PATHEXT=.COM;.EXE;.BAT;.CMD`、
`CODEBUDDY_SAFE_DELETE_ENABLED=0`；依赖已离线 frozen 安装、48 链接全在本树，**未重装**。Git Bash 中
`PATH` 必须写成 POSIX 形式 `/e/software/...`，写成 `E:/software/...` 不生效（会回落到托管 Node 22 并报
`ERR_PNPM_BAD_RUNTIME_VERSION`）——本轮实测踩到并已按前者复跑。

### 5.2 首败与归因（原日志另名保留，未覆盖）

**G14 首版（交卷候选阶段）**：`pnpm check` 首跑 EXIT 1，**4 文件失败 / 222 通过（226）**、
**2 用例失败 / 3252 通过 / 8 skipped（3262）**，四条失败全部落在**既有测试的 setup 阶段**：

| 失败文件 | 首败形态 | 位置 |
| --- | --- | --- |
| `tests/unit/studio/server/export.test.ts` | `Error: UNKNOWN: unknown error, lstat '…tests\fixtures\typical\content\works\01JD8Q2W3X4Y5Z6A7B8C9DW004.md'` | `helpers.ts` 的 `cp`（fixtures 递归复制） |
| `tests/unit/studio/server/template-write-guard.test.ts` | `Error: UNKNOWN: unknown error, chmod '…tests\.tmp\studio-server\template-guard-v1\templates\user-xx\styles\base.css'` | 同 `cp` 处 |
| `tests/fixtures/git-service/commands.test.ts` | `GitServiceError: git status … 失败（退出码 3221225773）`（`0xC0000409`） | 子进程异常退出 |
| `tests/unit/skill-cli/build.test.ts` | `AssertionError: expected 4 to be +0` | build 子进程退出码 |

归因：首版 Studio 测试在 `afterAll` 统一停服，同批 5 个服务实例同时存活，且每例对夹具逐文件
`utimes`（freeze），watcher 把逐文件时间戳变更放大成事件流，抬高同批并发下的文件系统与子进程压力；
两处 `UNKNOWN` 与两处子进程异常退出都是**环境性**失败，不是产品行为变化（产品源码本片零改）。最小修复
只动本片测试：每例结束立即 `finish()` 停服、删除 Studio 侧 `freezeMtimes`（库层保留，库层无 watcher）。
**不**声称已定位到单一根因（保留 `unknown`），也不把这次修复写成产品结论。

**验收返修阶段（R1–R3）**：`pnpm check` **首跑即绿**（226 / 3261 + 1，EXIT 0），未复现上述环境性失败。
唯一首败在工具脚本：`scripts/g14-repair-static-check.mjs` 首跑 38 项中 4 项 FAIL——S1 / S2 的 `it` 标题
不以编号开头，切片器按 `it('S1` 取块得到空串，误判「`problems` 键存在断言缺失」。修正为按顶层
`describe('S1（` 取块后 38/38 全绿；首败日志与回执另名保留
（`logs/g14-r2-repair-static-check-first-fail.log`、`receipts/g14-repair-static-check-first-fail.json`），
未改动任何测试源。此项属自检工具的取块缺陷，不是测试失败、不是产品行为。

### 5.3 与基线的对账

| 项 | 管理基线 | 本片终态 | 差分 |
| --- | --- | --- | --- |
| 测试文件 | 224 | 226 | +2（两份新增） |
| 用例 | 3248 passed + 1 skipped | 3261 passed + 1 skipped | +13（业务 11 + 助手 2），skip 不变 |
| lint | 3 warnings / 0 errors | 3 warnings / 0 errors | 不变（**不写成 0**） |
| docs 规则 | 10 | 10 | 不变 |

## 6. 源指纹与保护面 / 继承

| 文件 | bytes | SHA-256 |
| --- | --- | --- |
| `tests/unit/project-io/open-readonly-boundary.test.ts`（返修终态，格式化后） | 31956 | `cef66b3502b0c0a83b41b70163ce10a5bf58769d299ee543e1d8316e8d895176` |
| `tests/unit/studio/server/open-readonly-boundary.test.ts`（返修终态，格式化后） | 33805 | `314e6b35919b04316b6d810311daac8a03539e75566fb7bfb7db2f2360c8d0e3` |
| `docs/dev/w16-s7-p3-open-readonly-boundary-plan.md`（含 §12 返修计划与结果） | 36658 | `69336216dc32228eb7ed72b91f72f3ecb5a89f2a9e02b5b47f58f649b8d588a4` |
| `docs/ROADMAP.md` 真实继承前像 | 543482 | `edaa08027f3af4c536534188db22ac661c138a9309cb1a3cff7ed900d267d976` |
| `docs/README.md` 真实继承前像 | 78254 | `816c9cf50db1f972f190decb916e870f930e85920b3ef00c828546a05a7e4ff0` |

返修前（管理验收前像）对照：两份测试 26551 B / `b0838feb…`、28289 B / `ec3d09c5…`；计划 27089 B /
`0ef0b3c1…`；`docs/ROADMAP.md` 544966 B / `25dfb34c…`；`docs/README.md` 79635 B / `68984ff2…`。返修后
证据 / 交接 / 手记 / `ROADMAP.md` / `README.md` 的终态指纹在封存回执中给出（本文件不能嵌自身 SHA）。
四保护前缀 693 文件 / 6678906 B / 聚合 `e63840ce…` 在本片写域内零改动；2000 继承视图在收尾复核中逐
bytes/SHA 对账，白名单外零漂移。

## 7. 政策边界与残余归属

- **Q08 修复策略与诊断归属保持未决**：不实现隐式升级 / 降版 / 修复入口，不批准混合盘面，不把
  `project.schema_too_new` 的 `diagnostics` 信封说成「已修复」，也不新增诊断 code。
- **恢复语义不在本片**：L5 / S4 的哨兵明示「非合法事务」，只证明读取与计划不会隐式 recover / 删除存量
  现场；合法 `.lock` 需真实产品会话，本片不手写真锁、不以哨兵冒称合法事务。
- **读取接纳不等于写入许可**：S2 / L3 的 `already-v2` 与 v1/v2 读取分派只是当前事实；本片未调用任何写
  接口、未调用 `applyProjectMigration` / `recoverProjectMigration`、未做发布 / 构建 / 导出 / 导入。
- **风格族未接入**：`requiresLegacyStyleFamilyReview=true` 只作为计划字段事实记录，不触发 G10 的任何变更。
- 旧矩阵 `compatibility-matrix.json` **零改**；旧矩阵 G14 的行号与 refs 只是历史观察，实核差异记在本片计划
  §2.2 与本节，不倒改旧矩阵。若主对话复跑推翻任一精确观察，只把精确盘面 / 入口 / 信封 / 差分记入新证据。
- Q01 / Q03～Q07、PR-01 / PR-02、P4、B-02 保持原归属；G14 / G09 整体 / G01 / S7 / W16 不关闭，
  生产不放行。
- 未执行：E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资源生成 / 真实网络发布 / 真实额度；OS 级读盘
  故障未模拟；watcher 事件流未观察。

## 8. 回滚回执索引

回滚分两个**互斥**补丁，都以「返修终态」为作用起点：

| 补丁 | 基准（真实前像） | 语义 | 期望结果 |
| --- | --- | --- | --- |
| A 仅撤返修 | 管理验收前像（返修前的 2006 文件视图，冻结聚合 `1bd588eb…`） | 撤销 R1–R3 对八文件的改动 | 回到 G14 交卷候选终态：两份测试 26551 / 28289 B、计划 27089 B、ROADMAP 544966 B、README 79635 B |
| B 撤整片 | 原继承前像（2000 文件视图） | 撤销整片 G14 | 六新增移除、`ROADMAP.md` 回 `edaa0802…`、`README.md` 回 `816c9cf5…` |

两者不得叠加；A 的逆向产物是 G14 交卷候选，B 的逆向产物是继承视图。真树仅
`git apply --reverse --check`，不实际应用；仓外 `core.autocrlf=false` 普通草稿仓实际逆向 / 正向逐
bytes/SHA，`missing` / `different` / `extra` 三表全空才通过。补丁 bytes / SHA / 头数 / 时间 / 源视图 /
命令 EXIT 只入仓外回执，仓内不嵌补丁自身 SHA。

索引（均在仓外 `C:/Users/fzp/AppData/Local/Temp/w16-g14-open-readonly-boundary-20261115/`）：
`preimages/docs/`（开工真前像）、`preimages-repair/`（管理验收前像 / 返修前）、`patches/`、`receipts/`、
`logs/`、`snapshots/`、`replica/`。本文件**不预填**尚未实跑的往返结果；具体数值以封存阶段回执与交卷
正文为准。重封必须另名，旧件（含上一片管理包与 R1 材料）原样保留；冻结后仓内零编辑。

## 9. 证据边界

本片只补齐 G14 登记的「打开 / 状态 / 迁移计划只读」中**文件元数据、目录集合、事务与产物现场**这一层
当前事实回归；不含产品修复、不含 Q08 裁决、不含恢复策略实现、不含 G01 全面复核、不含 S7 终验。
所有精确值均为本轮实跑，不是从旧管理文档抄来的推断。**仅交候选**，交回主对话独立验收。

## 10. 主对话验收 findings 逐项回应

| finding | 原问题 | 返修动作 | 可复跑的验证点 |
| --- | --- | --- | --- |
| R1 | L4 / L5 / L6 把 `readProjectDocument` 与 `planProjectMigration` 放在同一段基线里，只在两个入口都结束后比较一次，无法归因到具体入口 | 三个用例各自拆成两段：`beforeRead` → read → **立即** `expectSourceUnchanged`；`beforePlan` → plan → **立即** `expectSourceUnchanged`。L5 在每段后都调 `expectSentinelIntact(stage)`（哨兵字节 + `readdir` + `.lock` + 其余 artifact）；L6 在每段后都调 `assertGitUnchanged(stage)`（HEAD + status 原字节 + `ls-files -s`），并各自比较源快照 | `g14-repair-static-check.mjs` 的「L4 / L5 / L6 顺序」与「L5 每次入口后均检查存量现场」「L6 两个入口分别比较 Git 三命令与源快照」；测试 L4 / L5 / L6 源码可直接核对 |
| R2 | S1 / S2 用 `problems ?? []` 断言，字段缺失会被当作「没有问题」 | 改为 `expect(stateEnv.value).toBeDefined()` + `Object.keys(...).toContain('problems')` + `expect(stateEnv.value?.problems).toEqual([])`；保留 open 响应**不含** `problems` 的独立反例断言；材料中的信封描述同步为「state 一定带 `problems`，open 一定不带」 | `g14-repair-static-check.mjs` 的「S1 / S2 显式断言 problems 键存在且为 []」「不使用 `problems ?? []` 回退」「保留 open 不含 problems」；Studio 源码 |
| R3 | L7 / S6 在同一基线上连续施加多种变异并靠恢复复用旧基线，`toThrow()` 可能由先前残留差异触发；Studio 未 freeze 的时间精度限制未复核 | 每项子场景「恢复现场 → **重新取基线** → 施加单一变异」，并断言 `diffTrees` 的差异**恰为目标项**（结构轴用 `{mtime:false}` 的结构视图，mtime 轴用完整视图）；S6 增加一次同内容重写实测并写明「同刻度内不可观察」的限制，不把单点观测写成普适保证 | `g14-repair-static-check.mjs` 的「每项变异前重新取基线」「差异恰为目标的断言」「三种 mtime 目标差异精确断言」「六种结构差异精确断言」「mtime 自然推进实测探测与限制说明」；S6 日志中的 `[G14][S6]` 实测块 |
