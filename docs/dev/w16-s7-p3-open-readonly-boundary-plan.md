---
title: W16 S7 P3 G14 打开/状态/迁移计划只读边界——实施计划
summary: 只补 open/state/plan 当前实现的只读事实回归；逐例 setup/入口/断言/五轴（含 mtime 与存量现场）、验证命令、八文件写域、精确回滚与自检清单，不新增产品写入或恢复策略
status: draft
date: 2026-11-15
sources:
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-mixed-version-boundary-master-acceptance.md
  - docs/dev/w16-s7-p3-mixed-version-boundary-handoff.md
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/migration.ts
  - apps/studio/src/server/routes.ts
  - apps/studio/src/server/auth.ts
  - packages/project-io/src/migration.ts
  - packages/project-io/src/project-file.ts
  - packages/project-io/src/page-layout.ts
  - packages/project-io/src/lock.ts
  - packages/skill-cli/src/project.ts
  - tests/unit/studio/server/mixed-version-boundary.test.ts
  - tests/unit/project-io/mixed-version-boundary.test.ts
  - tests/unit/studio/server/helpers.ts
  - tests/unit/project-io/helpers.ts
---

# W16 S7 P3 G14 打开/状态/迁移计划只读边界——实施计划

本文件是执行片的前置计划与自检记录，**不是实测证据**。所有「预期信封 / 预期计数」均为按当前源码推导，实跑若不符，以证据文档记录精确盘面 / 入口 / 信封 / 差分；旧矩阵零改，不为迎合描述改产品。

## 1. 目标与政策边界

1. 把旧 G14「打开只读的字节级证据只覆盖一个夹具的一次 open+plan」中仍缺的**文件元数据 / 目录 / 事务现场**保护，补成当前实现的回归证据：只扩当前入口的字节、类型、目录、mtime、事务 / 锁现场的可复跑保证。
2. 只新增测试与材料，**零产品源码修改**；不新增产品写入、恢复入口、隐式升级、风格族接入或生产准入；不把 G09 的「读取接纳」当作写入许可。
3. 不实现 Q08 修复策略与诊断归属；不调用 `applyProjectMigration` / `recoverProjectMigration` 作为本片目标入口；不裁 Q01 / Q03～Q07、PR-01/02、P4、B-02。
4. 仅交候选，不自行宣布验收通过，不关闭 G14 / G09 整体 / G01 / S7 / W16，不作生产放行。

## 2. 事实来源与实核行号

### 2.1 旧矩阵 G14 原文（只读，不改）

`docs/dev/w16-s7-p3-compatibility-matrix.json` 第 1618–1628 行：

- `id: G14`，`level: inference`，`blocking: false`；
- `title`：「打开只读的字节级证据只覆盖一个夹具的一次 open+plan」；
- `refs`：`tests/e2e/migration-recovery.spec.ts:160-190`、`tests/unit/project-io/migration-recovery.test.ts:115`；
- `risk`：「代码上 open/state 不写，但测试没有对 mtime、.txn 残留、锁文件做断言」；
- `recommendation`：「如要提高保证，可在 E2E 增加 mtime 与目录快照断言；本轮不新增测试」。

### 2.2 引用点实核（2026-11-15，本片新材料记录，旧矩阵不倒改）

| 旧引用 | 当前实际内容 | 结论 |
| --- | --- | --- |
| `tests/unit/project-io/migration-recovery.test.ts:115` | `it('planning keeps every v1 byte unchanged (project, pages, assets)')`，只比较 `project.json` / 单页 / `assets/original.jpg` 三处字节 | 矩阵描述准确：只有一次 plan，无 open/state、无 mtime、无目录集合、无 `.txn` 现场 |
| `tests/e2e/migration-recovery.spec.ts:160-190` | `test('Studio plans read-only, then applies v1→v2 with addresses, body and asset closure')`，`/api/open` 后 `/api/migration/plan`，只比较三文件字节 | 矩阵描述准确；E2E 不在 `pnpm check` 门禁内，且无 mtime / 目录 / 事务轴 |

本片取舍：执行令要求以 **unit + 回环 HTTP** 补齐，不开 E2E。这与旧矩阵 `recommendation` 的「可在 E2E 增加」不同；差异记录在本文件与证据文档，**旧矩阵零改**。

### 2.3 实现实核行号（本片计划与证据使用，不进旧矩阵）

| 入口 / 事实 | 文件与行 | 只读性依据 |
| --- | --- | --- |
| `POST /api/open` 路由 | `apps/studio/src/server/routes.ts:492-501` | 校验 `root` 为 string 后调 `service.open(root)`，`sendEnvelope` 默认 HTTP 200 |
| `POST /api/migration/plan` 路由 | `apps/studio/src/server/routes.ts:502-510` | 只接受 `{}`；`sendEnvelope` 默认 200 |
| `GET /api/state` 路由 | `apps/studio/src/server/routes.ts:535-539` | `respondRead`，`sendEnvelope` 默认 200 |
| `StudioService.open()` | `apps/studio/src/server/state.ts:339-355` | `resolve` + `isProjectRoot`（`isFile(project.json)`）+ `loadStudioLayers` + `migration.clear()` + 内存字段赋值 |
| `StudioService.state()` | `apps/studio/src/server/state.ts:358-386` | `loadStudioLayers` + `summariesPayload` + `lockSnapshot` |
| `lockSnapshot` | `apps/studio/src/server/state.ts:618-624` | 调 `readLockInfo`；`readLockInfo` 在 `packages/project-io/src/lock.ts:115-138`，`ENOENT → {ok:true,value:null}`，**不创建锁** |
| `loadStudioLayers` v1 分支 | `apps/studio/src/server/state.ts:931-944` | `loadLayersTolerant`（`packages/skill-cli/src/project.ts:138` 起，纯 `readFile` + 解析） |
| `loadStudioLayers` v2 分支 | `apps/studio/src/server/state.ts:946-998` | `loadContentTolerant({skipPages:true})` + `readdir` + `readFrontMatter(readFile)`；`ENOENT` 视为空目录 |
| `layersPayload` | `apps/studio/src/server/state.ts:1004-1021` | 纯投影，不含 `problems` |
| `StudioMigration.plan()` | `apps/studio/src/server/migration.ts:19-40` | 调 `planProjectMigration`；`already-v2` 直接返回；catch → `ioFailure` |
| `planProjectMigration` | `packages/project-io/src/migration.ts:267-330` | `readProjectDocument` → v2 早退 `already-v2`（270-272）→ `readPageDocuments` 混合拒绝（274-281）→ 纯内存 `projectToV2` / `pageToV2` / `stableJson` / `writeFrontMatter`（283-330）；**无 `writeFile` / `mkdir` / 锁调用** |
| `readProjectDocument` | `packages/project-io/src/project-file.ts:100-144` | 纯 `readFile` + `JSON.parse` + `peekSchemaVersion`；版本过高返回 `ok:false` 诊断，不抛 |
| `readPageDocument` / `readPageDocuments` | `packages/project-io/src/page-layout.ts:38-78` | 纯 `readFile` / `readdir` + `readFrontMatter` |
| `.studio/session.json` | `apps/studio/src/server/auth.ts:26-30` | `createStudioServer` 启动期写入；**在基线之前**，不算请求副作用 |
| `loadContentTolerant` | `packages/skill-cli/src/project.ts:138-260` | 纯读：`readFile` + `sha256Hex` + schema 解析 |

## 3. 架构取舍

| 取舍 | 决定 | 理由 |
| --- | --- | --- |
| 测试分层 | 一份 `tests/unit/project-io/`（真实库层），一份 `tests/unit/studio/server/`（真实 `createStudioServer` + 回环 HTTP） | 库层没有 open/state；Studio 层才有。两个入口族必须分列，不混成一个断言 |
| 不开 E2E | 用 unit + 回环 HTTP 补齐，不新增 / 不修改 `tests/e2e/**` | 执行令第四节与第五节硬要求；E2E 不在 `pnpm check` 门禁内，且本片不跑 E2E |
| 替身范围 | 零产品模块 mock；时钟 / id 注入沿用既有 `helpers.ts` 口径，`backgroundDerivation: false` | 执行令硬要求；两份测试不出现 `vi.mock` / `spyOn` / `vi.fn` |
| 合法 v2 构造 | 真实 `writeProjectV2` + `readProjectDocument` 复核 `kind=v2`；真实 `writeFrontMatter` + `readPageDocument` 复核 `kind=v2` | 禁止只改 `schemaVersion` 数字冒充合法 v2 |
| 未来版本盘面 | 直接写 `schemaVersion: 3` 的**合法 JSON**（非合法项目），用真实 `readProjectDocument` / 真实 `POST /api/open` 观察拒绝 | 这是「拒绝盘面」，不是「合法 v2」；不伪造诊断字段 |
| 比较基线 | 库层取在 setup 全部完成之后、入口之前；Studio 分三段：①服务启动后、首次 open 前 ②open 后、state 前 ③state 后、plan 前 | 首次 open 必须单独在 open 前取基线，不能先 open 再冒称覆盖 open；服务启动写 `.studio/session.json`、启动 watcher，都在基线之前 |
| mtime 轴 | 快照同时记录文件与目录 `mtimeMs`（含根本身），精确相等比较；不纳入 atime / ctime / birthtime | 读取不改 mtime；atime 可能被读取更新，不作只读保证；不靠 `sleep` 猜时钟 |
| 夹具时间固定 | **仅库层**：setup 末尾对文件 `utimes` 到明确旧值（2020-01-01T00:00:00Z），再 `stat` 读回实际值作为基线；目录 `utimes` 尝试但不强依赖。Studio 侧不 freeze（见 §11） | 「按实际 stat 精度比较」；目录在 Windows 上可能受句柄限制，失败则记录限制、仍按实际值比较，不放宽成仅字节相同 |
| 存量现场 | 只在临时夹具 setup 构造 `.txn/` / `migrations/` 哨兵，并在测试名与断言消息中明示「哨兵，非合法事务」 | 执行令 E：不冒称合法事务 / 合法会话；合法锁需真实产品会话，本片不手写真项目锁 |
| Git 轴 | 各层至少一例建真实 `git init` + config + add + commit 基线，比较 `HEAD`、`status --porcelain -z -uall` 原字节、`ls-files -s`（index 内容）；其余未建仓只写「流程未创建 `.git`」 | 不把「未建仓」说成「Git 记录零变化」；临时夹具提交不等于允许提交本工作树 |
| 助手自证 | 两份测试各自定义快照助手，各带一例自证；业务例与助手例分列计数 | 执行令 G：空目录增删、文件↔目录翻转、仅 mtime 改变都必须能检出；不为凑数量加 `it` |
| 失败处理 | 若真实入口产生预期之外写入：保留首败、现场与最小证据，停止扩大结论；不删断言、不用宽泛忽略目录 / 时间、不改产品隐瞒 | 执行令第四节末段 |

## 4. 文件写域（恰八文件）

| # | 文件 | 动作 |
| --- | --- | --- |
| 1 | `tests/unit/project-io/open-readonly-boundary.test.ts` | 新增 |
| 2 | `tests/unit/studio/server/open-readonly-boundary.test.ts` | 新增 |
| 3 | `docs/dev/w16-s7-p3-open-readonly-boundary-plan.md` | 新增（本文件） |
| 4 | `docs/dev/w16-s7-p3-open-readonly-boundary-evidence.md` | 新增 |
| 5 | `docs/dev/w16-s7-p3-open-readonly-boundary-handoff.md` | 新增 |
| 6 | `docs/records/2026-11-15-w16-s7-p3-open-readonly-boundary-工作树手记.md` | 新增 |
| 7 | `docs/ROADMAP.md` | 仅 §2 追加本片一段、§4.5 S7 行末追加一句；不重排、不勾 S7 |
| 8 | `docs/README.md` | 仅 `node scripts/check-agent-docs.mjs --write-index` 机械生成 |

其余全部零写：产品源码、既有测试 / helpers / fixtures、仓内脚本、依赖 / 锁、ADR / 冻结规格 / ARCHITECTURE、所有历史矩阵、保护资产、registry、`.workbuddy/memory`。不创建 / 触碰开发协调锁；不建新树 / 分支；不 reset / clean / checkout / restore / stash。

## 5. 逐例设计

### 5.1 库层 `tests/unit/project-io/open-readonly-boundary.test.ts`（7 例，含 1 例助手自证）

常量沿用既有口径：`ULID` / `ULID_ALT` 风格 26 字符 Crockford；页 ID 与 G09 测试不重名。夹具用 `makeTempDir` / `removeTempDir` / `writeSampleProject`（零改写 `helpers.ts`）。

| 例 | 对应 | setup | 入口 | 断言要点 | 五轴 / 限制 |
| --- | --- | --- | --- | --- | --- |
| L1 | A 干净 v1 读取 | `writeSampleProject` + 1 个合法 v1 页（`writeFrontMatter`） | `readProjectDocument(root)` | `ok=true`、`kind='v1'`、`value.schemaVersion=1`；project.json 的 `rawText` 与磁盘字节一致 | source（键集合 / kind / bytes / mtime 含根）、artifact（`migrations`/`exports`/`dist`/`.trash`/`.txn` 不存在）、runtime-lock（`.lock` 不存在）、Git（未建仓 → 只写「流程未创建 `.git`」）、traces（库层无 HTTP / watcher，事件流未观察） |
| L2 | A 干净 v1 计划 | 同 L1 | `planProjectMigration(root)` | `ok=true`、`status='planned'`、`from=1`、`to=2`、`migrationId` 非空字符串、`summary.pageCount=1`、`requiresLegacyStyleFamilyReview=true`；**不断言两次 UUID 相等**；不调用 apply | 同上；重复 plan 只在本例内做一次「第二次 planned 仍只读」的可选控制，不引入 G11 写回断言 |
| L3 | A 合法 v2 计划 | `writeProjectV2` + `readProjectDocument` 复核 `kind='v2'` + 1 个 v2 页（真实 writer + reader 复核） | `planProjectMigration(root)` | `ok=true`、`status='already-v2'`、`Object.keys(value)` 不含 `plan`；`value.project.schemaVersion=2` | 同上；早退不等于全页一致性审计，不构成混版许可 |
| L4 | A 拒绝盘面 | `writeSampleProject` 后把 `project.json` 改写为 `schemaVersion: 3` 的合法 JSON（保留必要字段） | `readProjectDocument(root)`；随后 `planProjectMigration(root)` | 前者 `ok=false`、`diagnostics` 恰 1 条、`code='project.schema_too_new'`、`params={found:3,supported:2}`、`target.kind='project'`、`evidence.path` 指向 project.json；后者原样返回同一失败（`ok=false`，不抛） | 同上；拒绝路径同样不改源，不把「拒绝」说成「修复」 |
| L5 | E 存量现场控制 | 干净 v1 + 构造 `.txn/g14-sentinel/manifest.json`（内容含 `sentinel: true`、明示非合法事务）+ `.txn/g14-sentinel/preimage/project.json` + `migrations/g14-sentinel/committed.json`（哨兵） | `readProjectDocument(root)` + `planProjectMigration(root)` | 两个哨兵目录仍在、文件 bytes / mtime 不变；`.lock` 仍不存在；不出现新的 `.txn` / `migrations` 子项；**不调用** `recoverProjectMigration` / `applyProjectMigration` | source / artifact / runtime-lock 逐轴；Git 未建仓；明确「哨兵不是合法事务，本片不证明合法事务 recover 语义」 |
| L6 | F Git 轴 | 干净 v1 + `git init -q` + 4 条 config + `git add -A` + `git commit -q` | `readProjectDocument(root)` + `planProjectMigration(root)` | `HEAD` 不变、`status --porcelain -z -uall` 原字节相等、`git ls-files -s` 原字节相等；`.git` 内部不进 bytes 轴（用 `skipDirs=['.git']`）；`.git` 存在 | source（排除 `.git`）/ artifact / runtime-lock；traces 未观察；临时夹具提交不等于允许提交本工作树 |
| L7 | G 助手自证 | scratch 目录 | 直接调用快照助手 | 完全一致不抛；新增 / 删除空目录、新增文件、字节变化、文件→目录、目录→文件均可检出；**内容与路径相同、仅 mtime 改变可检出**（`utimes` 显式 +1 小时）；**目录 mtime 改变可检出**；**根 mtime 改变可检出**；还原后再次一致 | 助手证据，非产品断言；与 L1–L6 分列计数 |

### 5.2 Studio `tests/unit/studio/server/open-readonly-boundary.test.ts`（6 例，含 1 例助手自证）

服务脚手架沿用 `startServerOnTypical`（`backgroundDerivation:false`、固定时钟 / id），每例独立目录；用例结束**立即** `stopServer`，`afterAll` 仅兜底（实施期偏差与首败见 §11）。**零改写 `helpers.ts`**。

| 例 | 对应 | setup | 入口（分阶段） | 断言要点 | 五轴 / 限制 |
| --- | --- | --- | --- | --- | --- |
| S1 | B 典型 v1 三阶段 | `startServerOnTypical`（typical 原样，4 页） | ①基线 A → `POST /api/open {root}` → 比较 A；②基线 B → `GET /api/state` → 比较 B；③基线 C → `POST /api/migration/plan {}` → 比较 C | open：HTTP 200、`ok=true`、`project.schemaVersion=1`、`counts.pages=4`、`value` 不含 `problems`；state：`problems=[]`、`counts.pages=4`、4 个 typical 页 id 可见；plan：`status='planned'`、`planId` 非空、`summary` 存在、`requiresLegacyStyleFamilyReview=true`；三次比较各自独立 | source 含 `.studio/session.json` 与根 mtime；artifact 无；`.lock` 无；`.git` 无；traces：HTTP 响应本身即输出，不称「无痕迹」；未订阅 SSE，watcher 事件流未观察 |
| S2 | B 合法 v2 三阶段 | `startServerOnTypical` 后 `writeProjectV2` + reader 复核；`resetPages` 后写 1 个 v2 页（真实 writer + reader 复核） | 同 S1 三阶段 | open：`project.schemaVersion=2`、`counts.pages=1`；state：`problems=[]`、页 id 可见；plan：`status='already-v2'`、无 `planId` | 同 S1；读取接纳不等于写入许可 |
| S3 | B 拒绝盘面 | `startServerOnTypical` 后把 `project.json` 改写为 `schemaVersion: 3` 合法 JSON | 基线 → `POST /api/open {root}` → 比较 | HTTP **200**、`ok=false`、`errorKind='diagnostics'`、`diagnostics` 恰 1 条 `code='project.schema_too_new'`、`params={found:3,supported:2}`；`value` 不存在；源零变化 | 同 S1；拒绝路径不改源；不把 `diagnostics` 改写成 `schema` / `precondition` |
| S4 | E 存量现场 | typical + `.txn/g14-sentinel/**` + `migrations/g14-sentinel/**` 哨兵（明示非合法事务） | ①open → 比较；②state → 比较；③plan → 比较 | 哨兵文件 bytes / mtime 不变、目录仍在、无新增子项；`.lock` 仍不存在；`migrations` / `.txn` 未被隐式 recover 或删除 | 同 S1；哨兵不代表合法事务；不手写真项目锁 |
| S5 | F Git 轴 | typical + `git init/config/add/commit` | ①open ②state ③plan，各阶段前后比较 | `HEAD` / `status -z -uall` 原字节 / `ls-files -s` 原字节均不变；`.git` 不进 bytes 轴；`.git` 存在 | 同 S1；临时夹具提交不等于允许提交本工作树 |
| S6 | G 助手自证 | `freshDir` | 直接调用快照助手 | 同 L7：空目录增删、文件↔目录翻转、仅 mtime 改变、目录 mtime、根 mtime 均可检出；完全一致不抛 | 助手证据，与 S1–S5 分列计数 |

### 5.3 五轴统一口径

- **source**：全树相对 POSIX 路径条目集合（含根 `'.'`），每条记录 `kind`、文件 `bytes`、`mtimeMs`；目录集合与目录 mtime 单独比对；`skipDirs` 只用于把 `.git` 排除出 bytes 轴（Git 轴另有命令断言）。
- **artifact**：显式断言 `migrations/`、`exports/`、`dist/`、`.trash/`、`.txn/` 的不存在或（L5 / S4 哨兵场景）保持原样，不把「无 zip」说成「无目录副作用」。
- **Git**：L6 / S5 有真实基线并断言 `HEAD` / status 原字节 / index；其余夹具只写「流程未创建 `.git`」，不声称 Git 记录零变化。
- **runtime-lock**：`.lock` 前后不存在；`.studio/session.json` 在服务启动期写入、落在基线之内，其 bytes / mtime 由 source 轴覆盖。
- **traces**：HTTP 响应本身即输出，不称「无痕迹」；本片不订阅 SSE，watcher 事件流未观察，不作无限化或「零事件」承诺。

### 5.4 mtime 轴的技术口径与限制

1. Node `stat().mtimeMs` 为浮点毫秒；NTFS 精度约 100ns，同一未改文件两次 `stat` 应精确相等。本片用**精确相等**，不加容差、不做 `Math.round`，避免把「未改」放宽成「大约未改」。
2. 不纳入 `atime`（读取可能更新）、`ctime`（元数据变更会更新）、`birthtime`（不可移植）。
3. 不使用 `sleep` 等待时间戳变化；助手自证用 `utimes` 显式设定（+1 小时 / +1 天），差值远大于任何平台精度。
4. setup 末尾对文件 `utimes` 到 `2020-01-01T00:00:00.000Z`，再 `stat` 读回实际值作为基线；目录 `utimes` 尝试执行，若平台拒绝（句柄占用 / EPERM），在证据中记为限制并继续按实际 `stat` 值比较——**不放宽成仅字节相同**，因为「入口是否改动目录 mtime」仍可独立比较。**Studio 侧不执行 freeze**，理由与首败见 §11。
5. 若实测发现读取本身导致 mtime 变化（预期不会），保留首败、现场与最小证据，停止扩大结论，写 `unknown` 与限制。

## 6. 原子步骤

1. 开工闸门：核 2000 继承视图逐 bytes/SHA、status 原字节、HEAD / 分支 / 暂存 / 无协调锁、保护面 693 / 6678906 / `e63840ce…`、48 链接、package / lock、六新增缺席、ROADMAP / README 真前像。（已完成，14/14）
2. 读 AGENTS、ROADMAP §2 / §4.5、矩阵 G14、G09 管理验收、两份 `mixed-version-boundary.test.ts`；读实现并实核行号。（已完成）
3. 写本计划文档 → 机械自检（frontmatter / §1–§10 / 逐例覆盖 A–G / 写域 / 验证命令 / 回滚 / 六新增缺席）。
4. 写库层测试 → 写 Studio 测试。（顺序：先库层，便于先锁住快照助手口径）
5. scoped `prettier --write` 仅本片两测试 → 静态自检（零 mock、`it` 计数、五轴与 mtime 断言存在）。
6. 定向两文件 verbose → 原定六文件组合 verbose → G09 库层单列复跑。
7. `pnpm check` → 官方 `--write-index` → `docs:check` → `git diff --check`。
8. 写证据 / 交接 / 手记 → ROADMAP 两处最小同步 → 再次官方 `--write-index`（README 幂等）。
9. 终态审计：2000 白名单外零漂移、六新增集合完整、八文件指纹、保护面、48 链接、包锁、身份、冻结基线。
10. 生成八文件精确补丁；真树仅 `git apply --reverse --check`；仓外 `core.autocrlf=false` 实验仓双向往返，三表全空。
11. 冻结后 `--verify` 复核零编辑；交卷候选报告。

## 7. 验证命令与预期

环境：`PATH` 前置 `E:/software/develop/envs/nodejs-24.11.1`；`CODEBUDDY_SAFE_DELETE_ENABLED=0`；工具入口 `node=E:/software/develop/envs/nodejs-24.11.1/node.exe`、`pnpm=E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js`；依赖已离线 frozen 安装，**不重装**。

| 序 | 命令 | 预期 |
| --- | --- | --- |
| 1 | `pnpm exec vitest run tests/unit/project-io/open-readonly-boundary.test.ts tests/unit/studio/server/open-readonly-boundary.test.ts --reporter=verbose` | EXIT 0；2 文件；**13 passed**（库 7 + Studio 6，其中业务 11 + 助手 2） |
| 2 | 原定六文件组合（两份新增 + `tests/unit/project-io/migration.test.ts` + `tests/unit/studio/server/migration.test.ts` + `tests/unit/studio/server/tolerant-state.test.ts` + `tests/unit/studio/server/mixed-version-boundary.test.ts`）verbose | EXIT 0；6 文件；**32 passed**（新增 13 + 既有 19：4+2+2+11）；不得替换组合，逐文件计数 |
| 3 | `tests/unit/project-io/mixed-version-boundary.test.ts` 单列复跑 | EXIT 0；1 文件 **9 passed**（R1 三盘面防线未回退） |
| 4 | `pnpm exec prettier --check` 仅本片文件 | EXIT 0 |
| 5 | `pnpm check` | EXIT 0；**226 文件 / 3261 passed + 1 skipped**（基线 224 / 3248+1，精确 +2 文件 / +13 例）；`0 errors / 3 warnings`（既有 3 条 lint warning，不写成 0） |
| 6 | `node scripts/check-agent-docs.mjs --write-index` | EXIT 0；索引收录篇数 +3（plan / evidence / handoff）；README 相对前像变更仅新增三行 |
| 7 | `pnpm docs:check` | EXIT 0；10/10 规则 |
| 8 | `git diff --check` | EXIT 0 |

说明：
- 上表计数为**按现有文件与用例数的推导值**；实跑若不符，以证据文档记录精确计数与差分，不改产品迎合。
- 任一测试源变化后，必须重跑同源定向与组合。
- 不跑 E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资产生成 / 真实网络发布；回环 HTTP 与临时 Git 夹具仅用于本片离线测试。

## 8. 提交切片（本轮不提交）

| 切片 | 内容 | 说明 |
| --- | --- | --- |
| C1 | 两份新增测试 | 零 mock、零产品改动；可独立回滚 |
| C2 | plan / evidence / handoff / 手记 四份文档 | 事实与证据 |
| C3 | `docs/ROADMAP.md` 两处最小同步 + `docs/README.md` 官方索引 | 进度与索引 |

本轮**不提交**、不合并、不推送；切片仅作为后续主对话验收后的提交建议。

## 9. 回滚与封存

1. 仓外材料目录：`C:/Users/fzp/AppData/Local/Temp/w16-g14-open-readonly-boundary-20261115/`（另名；旧补丁 / 回执 / 管理包原样保留，不覆盖同名旧件）。
2. 八文件精确补丁以**真实继承前像**生成：六新增以 `/dev/null` 为前像，`docs/ROADMAP.md` / `docs/README.md` 用开工真前像（`edaa0802…` / `816c9cf5…`）。
3. 真树仅 `git apply --reverse --check`，不实际回滚、不 reset / clean / checkout / restore / stash。
4. 仓外 `core.autocrlf=false` 普通实验仓：逆向恢复 2000 完整视图、六新增移除；再正向等终态；逐 bytes/SHA 的 missing / different / extra 三表全空。补丁自身 SHA 只记仓外，不进仓内材料。
5. 冻结后仓内零编辑，并复算冻结清单（`--verify`）。

## 10. 计划自检

| # | 检查项 | 期望 |
| --- | --- | --- |
| 1 | frontmatter 合法，`sources` 路径全部存在 | 是 |
| 2 | `status: draft`、`date: 2026-11-15` | 是 |
| 3 | §1–§10 齐备 | 是 |
| 4 | 旧矩阵 G14 原文与实核行号分列，声明旧矩阵零改 | 是 |
| 5 | 逐例覆盖 A–G：A（L1–L4）、B（S1–S3）、C（三阶段分段取证）、D（mtime 轴）、E（L5 / S4）、F（L6 / S5）、G（L7 / S6） | 是 |
| 6 | 首次 open 单独在 open 前取基线，明确写「不先 open 再冒称覆盖」 | 是 |
| 7 | 合法 v2 由真实 writer + reader 复核，禁止只改 `schemaVersion` | 是 |
| 8 | 存量现场明示哨兵非合法事务；不手写真项目锁；不调用 apply / recover | 是 |
| 9 | 五轴逐轴列出；HTTP 不称「无痕迹」；Git 未建仓只写「未创建 `.git`」 | 是 |
| 10 | 助手自证含空目录增删、类型双向翻转、仅 mtime 改变、目录 / 根 mtime；业务例与助手例分列 | 是 |
| 11 | 写域恰八文件；其余零写清单完整 | 是 |
| 12 | 验证命令与执行令第五节逐条对应；计数给出推导值并声明实跑为准 | 是 |
| 13 | 回滚：单套八文件补丁、真树仅 reverse-check、仓外双向往返三表全空、冻结后零编辑 | 是 |
| 14 | 政策边界：不裁 Q08、不新增写入 / 恢复入口、不关闭 G14 / G09 / G01 / S7 / W16、不放行生产 | 是 |

## 11. 实施期偏差与首败（计划同步真实终态）

初版 Studio 测试按「`afterAll` 统一停服 + 每例对夹具逐文件 `utimes`（freeze）」实现。`pnpm check` 首跑
EXIT 1：4 文件失败 / 222 通过（226）、2 用例失败 / 3252 通过 / 8 skipped（3262），四条失败全部落在
**既有测试的 setup 阶段**——`export.test.ts` 与 `template-write-guard.test.ts` 的 `cp` 报
`UNKNOWN: unknown error`（`lstat` / `chmod`），`tests/fixtures/git-service/commands.test.ts` 的
`git status` 子进程退出码 `3221225773`，`skill-cli/build.test.ts` 断言 `expected 4 to be +0`。

归因与最小修复：同批 5 个服务实例同时存活，逐文件 `utimes` 被 watcher 放大成事件流，抬高并发下的
文件系统与子进程压力。只改本片测试——每例结束立即 `finish()` 停服、`afterAll` 仅兜底；删除 Studio 侧
`freezeMtimes`（库层保留，库层无 watcher）。断言、用例数（13）、五轴与 mtime 精确相等口径均未变。
修复后同源复跑：定向 13 passed、组合 32 passed、`pnpm check` 226 文件 3261 passed + 1 skipped，均 EXIT 0。

本偏差**不**声称已定位单一根因（保留 `unknown`），也**不**把环境性失败写成产品结论；首败原日志
另名保留，未覆盖。§5.2 / §5.4 的措辞已按真实终态同步。

## 12. 主对话验收返修 R1–R3 计划（2026-11-15 追加）

主对话独立验收对 G14 交卷候选提出三条 finding。本节先于任何测试改动落盘，改测试前先跑计划自检
`scripts/g14-repair-plan-selfcheck.mjs`，通过后才动测试源。返修只改本片八文件，不改产品源码。

### 12.1 三条 finding 与最小处置

| # | finding 原文要点 | 问题实质 | 最小处置 |
| --- | --- | --- | --- |
| R1 | 库层 L4 / L5 / L6 把 read 与 plan 合并成「一次基线→两个入口→一次比较」 | 两个入口之间的写入会被同一段基线掩盖；末次比较无法归因到具体入口，等于用「两入口结束后的一次比较」冒充逐入口证据 | L4 / L5 / L6 各自拆成两段：基线 A → 入口 A → **立即**比较 A；基线 B → 入口 B → **立即**比较 B。L5 每次入口后都重查 `.txn` / `migrations` 存量现场；L6 每段都重比 `HEAD` / status 原字节 / `ls-files -s` 与源快照 |
| R2 | Studio S1 / S2 的 state 断言写成 `problems ?? []`，缺失时回退为空数组 | 「字段缺失」会被当作「没有问题」，与实现事实（`state()` 一定带 `problems`）不符，也让断言失去区分力 | 改为显式断言 `value` 上**存在** `problems` 键且值为 `[]`（`Object.keys` 含 `problems` + `toEqual([])`），保留 open 不含 `problems` 的独立断言；同步材料中的信封描述 |
| R3 | L7 / S6 助手自证在同一基线上连续施加多种变异、并靠「恢复现场」复用旧基线；Studio 未 freeze 时的时间精度限制未复核 | 后续变异时的失败可能来自先前变异的残留（父目录 mtime、键集合），无法证明「目标变化是导致比较失败的原因」；且把不可观察的改写写成已证明 | 每种变化都「恢复现场 → **重新取基线** → 施加单一变异 → 断言差异恰为目标项」；结构轴用**结构视图**（键 / `kind` / `bytes`，不含 mtime）证因果，mtime 轴用完整视图证因果；Studio S6 增一条 mtime 自然推进实测探测，把「同刻度内重写相同字节不可观察」写成限制而不是结论 |

### 12.2 事实来源

- 实现入口不变：`state.ts:339-355`（`open`）、`state.ts:358-386`（`state`，含 `problems: loaded.value.issues`
  与 `lockSnapshot`）、`state.ts:1004-1021`（`layersPayload` 不含 `problems`）、`server/migration.ts:19-40`、
  `project-io/migration.ts:267-330`、`project-file.ts:100-144`。
- 断言口径不变：`mtimeMs` 精确相等、不加容差、不纳入 atime / ctime / birthtime；artifact / Git /
  runtime-lock / traces 五轴分列；零产品模块 mock。
- finding 只涉及测试证据结构，不涉及产品行为结论；本返修不重裁 Q08、不改恢复语义、不新增政策许可。

### 12.3 助手改造（仅测试文件内私有函数）

| 助手 | 现状 | 返修后 |
| --- | --- | --- |
| `diffTrees(before, after, options?)` | 不存在 | 新增：枚举键集合（`+key` / `-key`）、`kind`、`mtime`（`mtime:key`）、`bytes`（`bytes:key`）差异；`options.mtime === false` 时只出结构视图 |
| `expectTreesEqual` | 逐项 `expect`，首个差异即短路 | 改为 `expect(diffTrees(before, after)).toEqual([])`：语义仍是「全等」，差异一次性列出，便于自证断言「差异恰为目标项」 |
| `expectSourceUnchanged` | 树 + 目录集合 | 不变（仍含目录集合单独比对） |
| L5 局部 `expectSentinelIntact(stage)` | 不存在 | 新增 it 内闭包：每次入口后重查哨兵字节、`.txn` / `migrations` 的 `readdir`、`.lock` 与其余 artifact |
| L6 局部 `assertGitUnchanged(stage)` | 不存在 | 新增 it 内闭包：每段重比 `rev-parse HEAD`、`status --porcelain -z -uall` 原字节、`ls-files -s` 原字节 |

### 12.4 逐例改造

| 例 | 返修后取证结构 | 断言变化 |
| --- | --- | --- |
| L4 | ①`beforeRead` → `readProjectDocument` → 业务断言 → `expectSourceUnchanged`；②`beforePlan` → `planProjectMigration` → 业务断言 → `expectSourceUnchanged` | 业务断言（`project.schema_too_new`、`found/supported`、plan 原样返回）逐字保留；只增加第二段基线，不放宽 |
| L5 | ①`beforeRead` → read → 比较 → `expectSentinelIntact('read')`；②`beforePlan` → plan → 比较 → `expectSentinelIntact('plan')` | 哨兵字节 / `readdir` / `.lock` / 其余 artifact 断言保留并在每段重查（原先只在末尾查一次） |
| L6 | ①`beforeReadTree` → read → `assertGitUnchanged('read')` → 源快照比较；②`beforePlanTree` → plan → `assertGitUnchanged('plan')` → 源快照比较 | Git 三命令与源快照**分别**对两个入口比较，不再只比末尾一次 |
| S1 | 不变（三段已分列） | state 断言改为「`problems` 键存在 + `[]`」；open 不含 `problems` 的断言保留 |
| S2 | 不变（三段已分列） | 同 S1 |
| L7 / S6 | 每个子场景「恢复 → 重新取基线 → 单一变异 → 断言 `diffTrees` 恰为目标差异」；结构轴 `{ mtime: false }`，mtime 轴完整视图 | 六项结构差分与三层 mtime 自证的项目不删，只补「差异恰为目标」与独立基线 |

### 12.5 文件写域与原子步骤

写域不变，仍为原八文件；`docs/README.md` 只由官方 `--write-index` 生成。原子步骤：

1. 保存八文件返修前真前像到仓外 `preimages-repair/`（管理验收前像，基准 2006）；
2. 本节落盘 → 计划自检通过；
3. 改两份测试（先库层后 Studio）→ 静态自检通过；
4. 串行验证：两新增 → 六文件组合 → G09 单列 → scoped prettier → `pnpm check` → 官方索引 →
   `docs:check` → `git diff --check`；
5. 同步 plan / evidence / handoff / 手记 / `ROADMAP.md` 受影响表述；
6. 终态审计与冻结；生成互斥补丁 A（撤返修，基准 2006）/ B（撤整片，基准 2000）；
7. 真树仅 `git apply --reverse --check`；仓外 `core.autocrlf=false` 实验仓双向往返。

### 12.6 验证预期

| 序 | 命令 | 预期 |
| --- | --- | --- |
| 1 | 两新增 verbose | 2 文件 / **13 passed**（用例数不变，只加强断言） |
| 2 | 原定六文件组合 | 6 文件 / **32 passed**，逐文件 7+6+4+2+2+11 |
| 3 | G09 库层单列 | 1 文件 / **9 passed** |
| 4 | scoped prettier | EXIT 0 |
| 5 | `pnpm check` | **226 文件 / 3261 passed + 1 skipped**；lint 仍 3 warnings |
| 6–8 | 官方索引 → `docs:check` → `git diff --check` | 三条 EXIT 0，docs 10/10 |

### 12.7 回滚与互斥

| 补丁 | 基准 | 语义 |
| --- | --- | --- |
| A 仅撤返修 | 管理验收前像（2006 文件 / 冻结聚合 `1bd588eb…`） | 撤销本次 R1–R3 改动，回到 G14 交卷候选终态 |
| B 撤整片 | 原继承前像（2000 文件） | 撤销整片 G14，回到继承视图 |

两补丁互斥：A 作用于「返修终态」，B 作用于「返修终态」，不得叠加使用。真树只做 `--reverse --check`。

### 12.8 计划自检项

1. §12 存在且含 R1 / R2 / R3 三条 finding 与处置；
2. 逐例改造表覆盖 L4 / L5 / L6 / S1 / S2 / L7 / S6；
3. 明确「不用两入口后的单次比较冒充逐入口」；
4. 明确 `problems` 键存在断言、禁止 `?? []` 回退；
5. 明确助手自证独立基线 / 恢复后重取基线；
6. 明确结构视图与 mtime 视图分工；
7. 明确 Studio 时间精度限制写法；
8. 写域仍为原八文件；
9. 用例数不变（13），不新增 `it`；
10. 验证命令与预期计数完整；
11. A / B 互斥补丁基准正确（2006 / 2000）；
12. 真树仅 reverse-check、仓外往返；
13. 不改产品源码 / 旧矩阵 / 包锁 / 保护资产；
14. 不关闭任何门禁、不放行生产。

### 12.9 实施结果（返修实测，与 §12.6 预期对账）

| 项 | 预期 | 实测 |
| --- | --- | --- |
| 静态自检 `scripts/g14-repair-static-check.mjs` | 全绿 | **38/38**（首跑 4 项因 S1 / S2 切片器按 `it('S1` 取块而误判，修正按 `describe` 取块后全绿；首败另名保留） |
| 定向两新增 | 2 文件 / 13 passed | **2 文件 / 13 passed**，EXIT 0 |
| 六文件组合 | 6 文件 / 32 passed（7+6+4+2+2+11） | **6 文件 / 32 passed**，逐文件计数一致，EXIT 0 |
| G09 库层单列 | 1 文件 / 9 passed | **1 文件 / 9 passed**，EXIT 0 |
| scoped prettier | EXIT 0 | EXIT 0（两份测试 + 本计划） |
| `pnpm check` | 226 / 3261 + 1 skipped，3 warnings | **226 文件 / 3261 passed + 1 skipped**，`3 problems (0 errors, 3 warnings)`，EXIT 0 |

`pnpm check` 本轮**首跑即绿**，未复现 G14 首版的环境性失败（Studio 侧仍不 freeze、每例即时停服）。
用例数保持 13（业务 11 + 助手 2），未新增 `it`、未删例、未放宽断言；R1 的拆分只增加基线取点，
R2 把「缺失即空」改成「键必须存在且为 `[]`」，R3 把「单次 `toThrow()`」升级为「差异恰为目标项」。

助手自证口径变更记入证据：结构轴用结构视图（键 / `kind` / `bytes`，忽略 mtime）证因果，mtime 轴
用完整视图证因果；两者都是「恢复现场 → 重新取基线 → 单一变异」，因此 `diffTrees` 的差异集合恰为
目标项才能通过。Studio S6 另记录一次 mtime 自然推进实测（`probeFirst=1794755390892.3481` →
`probeSecond=1794755390893.3481`，`advanced=true`，`deltaMs=1`），这是**单次观测**，只用于说明
该环境下同内容重写可被观察，不作为「任何时刻都可观察」的保证。
