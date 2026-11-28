---
title: W16 S7 P3 G09 混合版本读取与迁移拒绝边界——实施计划
summary: 只补当前实现事实的两份零 mock 回归测试与证据；逐例盘面/入口/信封/五轴、验证命令、八文件写域、精确回滚与自检清单，Q08 修复政策保持未决
status: draft
date: 2026-11-15
sources:
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-compatibility-inventory-handoff.md
  - docs/dev/w16-s7-p3-migration-commit-consistency-master-acceptance.md
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/migration.ts
  - apps/studio/src/server/routes.ts
  - packages/project-io/src/migration.ts
  - packages/project-io/src/page-layout.ts
  - packages/core-schema/src/page.ts
  - tests/unit/studio/server/export-template-version-boundary.test.ts
  - tests/unit/studio/server/v2-page.test.ts
  - tests/unit/project-io/migration.test.ts
---

# W16 S7 P3 G09 混合版本读取与迁移拒绝边界——实施计划

本文件是执行片的前置计划与自检记录，**不是实测证据**。所有"精确信封"栏均为按当前源码推导的
预期形状，实跑若不符，以新证据文档记录精确盘面/入口/信封/差分，旧矩阵零改，不为了迎合描述改产品。

## 1. 目标与政策边界

1. 只把 G09 登记的"混合版本读取分派不对称、v1 迁移拒绝、Studio catch 映射"从**管理代码观察**
   转成**本轮可复跑的真实库 / 真实回环 HTTP 事实回归**，并留下逐例证据与五轴保护。
2. 不实现 Q08 修复策略与诊断归属；不实现隐式升级 / 降版 / 修复入口；不批准混合盘面；不把
   "读取接纳"解释成"写入许可"。
3. 本片是事实回归，不是产品修复，**不强造产品红态**，不做红绿同源变异；助手防线（快照自证）
   单独分列，绝不冒充产品缺陷红绿，不为凑数量加 `it`。
4. 仅交候选，不自行宣布验收通过，不关闭 G09 整体 / G01 / S7 / W16，不作生产放行。

## 2. 架构取舍

| 取舍 | 决定 | 理由 |
| --- | --- | --- |
| 测试分层 | 一份 `tests/unit/project-io/`（真实库层），一份 `tests/unit/studio/server/`（真实 `createStudioServer` + 回环 HTTP） | 库层的 `readPageDocuments` 分派与 Studio 层的 `loadStudioLayers` 分派是两个不同实现，必须分列，不混成一个断言 |
| 替身范围 | 零产品模块 mock；时钟 / id 注入沿用既有 helpers 口径 | 执行令硬要求；`vi.mock` 不出现在本片两份测试 |
| 合法 v2 构造 | 真实 `writeProjectV2` + `readProjectDocument` 复核 `kind=v2`；真实 `writeFrontMatter` + `readPageDocument` / `PageV2Schema` 复核 `kind=v2` | 不得只改 `schemaVersion` 伪装合法 v2 |
| 既有辅助 | 只读 import `helpers.ts` 的 `api` / `startServerOnTypical` / `stopServer` / `freshDir` / `makeTempDir` / `sampleProject`；**零改写** | 写域恰八文件 |
| 私有辅助 | 两个测试文件各自定义类型感知快照助手，各带一例自证，与业务例分列 | 新增快照助手须自证空目录增删与类型翻转 |
| 比较基线 | 一律取在 setup、服务启动、`open` 之后、被测请求之前 | 服务启动本身写 `.studio/session.json`、启动 watcher；不把这些算成请求副作用 |
| Git 轴 | 至少一例建真实 Git 仓基线（`git init` + config + add + commit），断言 plan 前后 HEAD / status 原字节一致；其余未建仓只写"未创建 `.git`" | 不把"未建仓"说成"Git 记录零变化" |
| traces 轴 | 一回环请求做有限 SSE 窗口观察；其余明确写"HTTP 响应本身即输出，不称无痕迹；未订阅 SSE，watcher 事件流未观察" | 不把 HTTP / watcher 输出称无痕迹，不把有限窗口无限化 |

### 首命中锚（管理观察，行号已本轮复核，非实测）

- `apps/studio/src/server/state.ts:926` `loadStudioLayers`：`v1` → `loadLayersTolerant`（所有页过
  `PageSchema`）；`v2` → 逐页按 frontmatter 是否含 `layout` 分派 `PageV2Schema` / `PageSchema`。
- `packages/project-io/src/migration.ts:267` `planProjectMigration`：`v2` 项目在
  `readPageDocuments` **之前**早退 `already-v2`；`v1` 项目 `readPageDocuments` 发现 v2 页抛
  `ProjectMigrationError(reason='mixed-version', detail='v1 project contains v2 page')`。
- `apps/studio/src/server/migration.ts:19` `StudioMigration.plan`：`catch` 调 `ioFailure(error)`，
  当前映射 `errorKind:'env'` / `params.reason:'io-error'` / `stderrTail = error.message`，**不是**
  `schema` 或 `precondition`。
- `open()` 返回 `layersPayload`（`root` / `project` / `counts`），**不含 `problems`**；`state()` 才带
  `problems: loaded.value.issues`。两者必须分别断言。

### 已复核的失败分层（决定盘面形状）

`readPageDocuments` 遇形状/语法坏页会**抛** `ProjectFileError('invalid-shape' | 'unreadable')`，不是
跳过。所以 D 的 `v1` 混合盘面只能是"干净 v1 项目 + 若干合法 v1 页 + 一个合法 v2 页"，**不得含坏页**；
坏页控制 C 是独立盘面、独立入口（Studio 容错层 `loadContentTolerant` 才跳过并记 issue）。合法混版页
与语法/形状坏页不得混为一层。

## 3. 八文件职责

| # | 路径 | 职责 |
| --- | --- | --- |
| 1 | `tests/unit/project-io/mixed-version-boundary.test.ts` | 真实库层：读取分派、合法 v2 复核、`ProjectMigrationError` 精确字段、v2 早退、干净 v1/v2 控制、真实 Git 基线、五轴、快照自证 |
| 2 | `tests/unit/studio/server/mixed-version-boundary.test.ts` | 真实回环 HTTP：A/B/C 的 `open` / `state` 精确信封、D 的 plan catch 映射、E/F 的 plan 控制、五轴、有限 SSE 窗口、快照自证 |
| 3 | `docs/dev/w16-s7-p3-mixed-version-boundary-plan.md` | 本文件：计划与自检 |
| 4 | `docs/dev/w16-s7-p3-mixed-version-boundary-evidence.md` | 逐例事实、命令 / EXIT / 计数 / 首败归因、源指纹、保护面 / 继承、五轴分列、回滚回执索引 |
| 5 | `docs/dev/w16-s7-p3-mixed-version-boundary-handoff.md` | 交接：复跑命令、证据边界、未决归属、材料索引 |
| 6 | `docs/records/2026-11-15-w16-s7-p3-mixed-version-boundary-工作树手记.md` | 阻断与待拍板项（AGENTS §8） |
| 7 | `docs/ROADMAP.md` | 仅 §2 一段、§4.5 S7 一句最小同步，不重排历史、不勾 S7 |
| 8 | `docs/README.md` | 仅 `node scripts/check-agent-docs.mjs --write-index` 生成 |

产品源码、既有测试 / helpers / fixtures、仓内脚本、旧矩阵、ADR / 冻结契约 / ARCHITECTURE、资产 /
registry、包 / 锁文件全部零写；不写 `.workbuddy/memory`；不改管理交接包 / 旧证据。

## 4. 原子步骤

1. 开工闸门实核（已完成，仓外 `receipts/gate-audit.json`）：HEAD / 分支 / 暂存空 / 无协调锁 /
   1993 文件逐 bytes+SHA 零差异 / status 原字节相等 / package+lock 不变 / 48 链接 realpath 在本树 /
   四保护前缀 693 文件 6678906 B 聚合一致。
2. 保存 `ROADMAP.md` / `README.md` 真实继承前像并生成 1993 逐 SHA 命中清单（已完成，仓外
   `preimages/` 与 `receipts/inherited-sha-hits.json`）；六新增确认无前像。
3. 写本计划 + 自检（本步）。
4. 写两份测试（业务例与助手自证分列），仓外脚本做静态自检（零 `vi.mock`、写域、import 路径）。
5. 定向跑两新增测试 → 六文件组合 → scoped prettier + `pnpm check` → 串行官方 `--write-index` /
   `pnpm docs:check` / `git diff --check`；逐命令留原文、cwd、输入 SHA、环境、EXIT、日志、真实计数。
6. 定稿三份文档、工作树手记、`ROADMAP.md` 最小同步；`README.md` 只由官方索引生成。
7. 打包精确补丁 → 真树仅 `git apply --reverse --check` → 仓外 `core.autocrlf=false` 普通草稿仓实际
   逆向恢复 1993 / 移除六新增，再正向逐 bytes+SHA 等终态，missing/different/extra 三表全空。
8. 收尾复核与交卷候选报告。封存后仓内零编辑；任何编辑使保证失效须另名重封。

## 5. 逐例设计

以下"精确信封"是预期形状，实测按精确值记录。ULID 常量（26 字符 Crockford，不含 I/L/O/U）：
`V1_PAGE=01JD8Q2W3X4Y5Z6A7B8C9DP101`、`V2_PAGE=01JD8Q2W3X4Y5Z6A7B8C9DP102`、
`BAD_SHAPE=01JD8Q2W3X4Y5Z6A7B8C9DP103`、`BAD_SYNTAX=01JD8Q2W3X4Y5Z6A7B8C9DP104`、
`V1_IN_V2=01JD8Q2W3X4Y5Z6A7B8C9DP201`。

### 5.1 库层 `tests/unit/project-io/mixed-version-boundary.test.ts`

| 例 | setup（基線前） | 真实入口 / 首命中 | 预期精确结果 | 五轴 / 证据边界 |
| --- | --- | --- | --- | --- |
| L1（A 库侧） | `writeSampleProject` 式干净 v1；写 1 合法 v1 页 + 1 合法 v2 页；两页各经 `readPageDocument` 复核 `kind` | `readProjectDocument` / `readPageDocuments` / `readPageDocument` | 项目 `kind=v1`；页面数组恰 2，`kind` 分别 `v1` / `v2`；合法 v2 页 `value.layout.mode='blocks'` | 纯读；全树 bytes+SHA / 目录集合 / 类型不变。库层**不跳过** v2 页，跳过发生在 Studio 容错层，须写清 |
| L2（D 库侧） | 同 L1 盘面（无坏页） | `planProjectMigration` → `readPageDocuments` → `pages.some(kind==='v2')` | `rejects` `ProjectMigrationError`；`reason='mixed-version'`、`detail='v1 project contains v2 page'`、`name='ProjectMigrationError'`、message 精确、`path` 指向 `content/pages/<V2_PAGE>.md` | 规划只读；不生成 `migrations/` / `.txn/` / `.lock` / `.git` / 产物；全树零变化 |
| L3（C 库侧分层） | 合法 v2 页、形状坏页（`title: 42`）、语法坏页（无 frontmatter）分别单独成盘 | `readPageDocument` | 合法 v2 页 `kind=v2`；两坏页 `rejects` `ProjectFileError` `reason='invalid-shape'` | 证明"合法混版页"与"语法/形状坏页"不是同一失败原因；不把库层抛错说成 Studio 跳过 |
| L4（Git 基线） | 在 L2 盘面上真实 `git init` + `user.name`/`user.email`/`commit.gpgsign`/`core.autocrlf` + `git add` + `git commit`，基线取在提交后 | `planProjectMigration` | 抛错同 L2；`git rev-parse HEAD` 与 `git status --porcelain -z -uall` 原字节前后相等 | Git 轴有真实基线；`.git` 内部不纳入全树 bytes 快照（由 Git 命令轴单独断言），措辞明确 |
| L5（E 库侧） | `writeProjectV2` + `readProjectDocument` 复核 `kind=v2`；混入 1 合法 v1 页 | `planProjectMigration` → `readProjectDocument` 早退 | `{ok:true, value:{status:'already-v2', project:{schemaVersion:2}}}`；无 `plan` 字段 | 与 L2 分列；早退在 `readPageDocuments` 之前，证明不是全页一致性审计，不构成混版许可 |
| L6（E 坏页独立说明） | v2 项目 + 1 形状坏页 | 同上 | 仍 `already-v2` | 独立标注"坏页与 plan 早退"说明：入口根本不读页；不并入 C 的坏页跳过层、不称修复许可 |
| L7（F 库侧干净 v1） | 干净 v1 项目 + 1 合法 v1 页 | `planProjectMigration` | `{ok:true, value:{status:'planned', plan:{from:1,to:2,migrationId:<uuid>,summary,requiresLegacyStyleFamilyReview:true}}}` | 规划只读，不调用 `applyProjectMigration`；全树零变化 |
| L8（F 库侧干净 v2） | 干净 v2 项目 | `planProjectMigration` | `{ok:true, value:{status:'already-v2'}}` | 同上 |
| L9（助手自证，与业务分列） | 私有 scratch 目录 | 快照助手本身 | 完全一致通过；新增空目录 / 删除空目录 / 新增文件 / 字节变化 / 文件→目录 / 目录→文件翻转全部 `toThrow` | 明确"助手证据，非产品断言" |

### 5.2 Studio 层 `tests/unit/studio/server/mixed-version-boundary.test.ts`

| 例 | setup（全部在基線前） | 真实入口 / 首命中 | 预期精确信封（HTTP 状态一律 200） | 五轴 / 证据边界 |
| --- | --- | --- | --- | --- |
| S1（A） | `startServerOnTypical` → typical v1（4 个 v1 页）；追加 1 合法 v2 页并经真实 reader 复核；`POST /api/open` | `POST /api/open` → `loadStudioLayers` v1 分支 `loadLayersTolerant` | `200 {ok:true, value:{root, project:{schemaVersion:1}, counts:{pages:4,...}}}`；`value` **不含 `problems`** 字段，显式断言，且不据此声称无问题 | `GET /api/state` 另断言 `problems` 恰 1 条、`path='content/pages/<V2_PAGE>.md'`、`expected` 含 `modules`；`pages` 含 4 个正常页 id、不含 v2 页；`counts.pages=4` |
| S2（B） | `writeProjectV2` + `readProjectDocument` 复核；清空 `content/pages/`，写 1 合法 v2 页 + 1 合法 v1 页（各经 reader 复核）；`open` | `POST /api/open` → `loadStudioLayers` v2 分支逐页 `layout` 分派 | `200 {ok:true, value:{counts:{pages:2}, project:{schemaVersion:2}}}`；`state.problems=[]`（合法 v1 页零 issue），`pages` 含两 id | 不调用任何写接口；明确"读取接纳不代表写入许可"；与纯 v2 控制分列 |
| S3（C-v1 形状坏） | v1 项目 + 1 形状坏页（`title: 42`）+ 正常页；`open` | `loadContentTolerant` 的 `PageSchema.safeParse` 失败 | `state.problems` 恰 1 条、`path` 指向坏页、`expected` 含 `title`；正常页保留 | 与 S1 的合法 v2 页（`expected` 含 `modules`）分列，说明不是同一失败原因 |
| S4（C-v1 语法坏） | v1 项目 + 1 无 frontmatter 页 + 正常页 | `readFrontMatter` 返回 `null` → `issueOf` 的"不是可解析的 YAML 映射" | `state.problems` 恰 1 条、`path` 指向坏页、`expected` 含"frontmatter"；正常页保留 | 语法坏页与形状坏页分列 |
| S5（C-v2） | v2 项目 + 1 合法 v2 页 + 1 形状坏页；`open` | v2 分支逐页 `PageSchema.safeParse` 失败 | `state.problems` 恰 1 条、`path='content/pages/<BAD_SHAPE>.md'`；合法页保留，`counts.pages=1` | v2 分支坏页的 `expected` 是 zod issue path join，与 v1 分支格式不同，按实测记录 |
| S6（D） | 与 S1 同盘面（v1 + 合法 v2 页，无坏页）；`open` 成功后取基线 | `POST /api/migration/plan {}` → `StudioMigration.plan` → `planProjectMigration` 抛错 → `catch` `ioFailure` | `200 {ok:false, errorKind:'env', params:{reason:'io-error', stderrTail:'project migration mixed-version: <path> (v1 project contains v2 page)'}}`；**无 `value` / 无成功 `planId`**；`errorKind` 不是 `schema` / `precondition` | 全树不生成 `migrations/` / `.txn/` / `exports/` / `.lock` / `.git` / 产物；有限 SSE 窗口内无任务流事件（watcher 去抖 `file.changed` 可能出现，写先于订阅，不称无痕迹） |
| S7（E） | v2 项目（混 1 合法 v1 页）；`open` | `POST /api/migration/plan {}` → `readProjectDocument` 早退 | `200 {ok:true, value:{status:'already-v2'}}`；无 `planId` | 与 S6 分列；不称全页一致性审计，不批准混版或自动修复 |
| S8（F 干净 v1） | 原样 typical；`open` | `POST /api/migration/plan {}` | `200 {ok:true, value:{status:'planned', planId:<uuid>, summary, requiresLegacyStyleFamilyReview:true}}` | 规划只读，不调用 `apply`；全树零变化 |
| S9（F 干净 v2） | 干净 v2 项目；`open` | `POST /api/migration/plan {}` | `200 {ok:true, value:{status:'already-v2'}}`；无 `planId` | 同上 |
| S10（纯控制分列） | 纯 v1 / 纯 v2 两个独立实例 | `POST /api/open` + `GET /api/state` | `problems=[]`、`counts.pages` 与实际页数相符 | 纯 v1/v2 控制与混合盘面分列，不与 A/B 混算 |
| S11（助手自证，与业务分列） | 私有 scratch 目录 | 快照助手本身 | 同 L9 | 明确"助手证据，非产品断言" |

### 5.3 五轴统一口径

- **source**：全树相对 POSIX 路径条目集合（文件记原始 bytes + SHA-256，目录记 `kind='dir'`），
  `expectTreesEqual` 比对键集合、`kind`、bytes；`snapshotDirs` 单独排序比对目录集合（含空目录增删）。
- **artifact**：显式断言 `migrations/` / `.txn/` / `exports/` / `dist/` / `.trash/` 等产物目录在基线与
  终态都不存在（或集合不变），不把"无 zip"说成"无目录副作用"。
- **Git**：L4 有真实 `git init` 基线，断言 HEAD / status 原字节；其余夹具无仓，只写"流程未创建 `.git`"，
  不声称 Git 记录零变化。
- **runtime-lock**：`.lock` 前后不存在；`.studio/session.json` 由服务启动写入、在基线之内，其 bytes 不变。
- **traces**：HTTP 响应本身即输出，不称无痕迹；S6 做有限 SSE 窗口，只说窗口内观察；其余未订阅 SSE
  的用例明确标注 watcher 事件流未观察，不作无限化断言。

## 6. 验证命令与环境

- Node `v24.11.1`：`E:/software/develop/envs/nodejs-24.11.1/node.exe`；pnpm `12.14.0` 入口
  `E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js`；PATH 前置 Node24 与 Git；
  `CODEBUDDY_SAFE_DELETE_ENABLED=0`；确认 `PATHEXT` 含 `.COM;.EXE;.BAT;.CMD`（本轮已确认含）。
  依赖已准备，不重装；异常先记录并上报。
- ① 两新增定向 `pnpm exec vitest run <两文件> --reporter=verbose`。
- ② 原要求六文件组合：两新增 + `tests/unit/project-io/migration.test.ts` +
  `tests/unit/project-io/migration-commit-consistency.test.ts` +
  `tests/unit/studio/server/migration.test.ts` + `tests/unit/studio/server/tolerant-state.test.ts`，
  `--reporter=verbose`，分文件计数从日志取，不用替代组合冒充。
- ③ scoped prettier 只写本片允许域；`pnpm check`。终态应为 224 文件、3228 + 实际新增用例、
  `skipped` 保持 1；不符查明，不硬改数。
- ④ 全量结束后**串行**官方 `--write-index`、`pnpm docs:check`、`git diff --check`，禁止文档扫描与
  同树单测清理并行。
- ⑤ 收尾复核逐文件继承 / 白名单、保护面、status 条目增量、HEAD / 分支 / 暂存空、package / lock、
  48 链接、无协调锁。
- 各命令保存原文、cwd、输入 SHA、Node / pnpm、安全变量、EXIT 与日志；首败及修正另名保留，统计分清
  业务 / 助手、历史 / 本轮。测试源变更后重新执行相关终态命令，不拼接旧通过证据。

## 7. 提交切片（不提交）与验收清单

切片终点即八文件终态：两份测试 + 计划 / 证据 / 交接 / 手记 + `ROADMAP.md` 两处 + 官方索引。
不 `git add`、不提交、不合并、不推送、不新建工作树 / 分支 / 聊天 / 子代理 / 开发协调锁；不
`reset` / `clean` / `checkout` / `restore` / `stash`。

验收清单：① 八文件之外零写；② 六新增无前像、两既有以前像为准；③ 两新增测试零 `vi.mock`、
零产品源码改动；④ 逐例精确信封与实测一致；⑤ 五轴分列、助手自证与业务分列；⑥ 命令 EXIT 与计数
对账；⑦ 保护面 / 继承 / status / 48 链接 / HEAD / 暂存空；⑧ 回滚三表全空；⑨ 文档只经官方索引
生成；⑩ 仅交候选。

## 8. 精确回滚

基准为 1993 文件真实继承前像（非 HEAD）：两既有文件用真实继承前像对比，六新增以 `/dev/null` 对比，
header 统一仓库相对路径；`README.md` 若官方索引幂等则按真实头数、不造 diff。真树仅执行
`git apply --reverse --check`，不实际应用。仓外 `core.autocrlf=false` 普通草稿仓实际逆向恢复 1993
全视图、移除六新增，再正向逐 bytes+SHA 等终态，`missing` / `different` / `extra` 三表全空才通过。
补丁 bytes / SHA / 头数 / 时间 / 源视图 / 命令 EXIT 只入仓外回执，仓内不嵌补丁自身 SHA。重封必须
另名，旧件保留；冻结后仓内零编辑。

## 9. 计划自检（写测试之前）

| 检查项 | 状态 |
| --- | --- |
| 目标、架构取舍、八文件职责、原子步骤齐备 | 本文件 §1–§4 |
| 逐例 setup / 真实入口 / 首命中 / 精确信封 / 文件与目录集合 / 五轴 / 证据边界齐备 | 本文件 §5 |
| 验证命令、不提交切片、验收清单、精确回滚齐备 | 本文件 §6–§8 |
| A–F 最小矩阵全覆盖，纯 v1/v2 控制与混合盘面分列 | §5.1 / §5.2 对照 A=L1/S1、B=S2、C=L3/S3/S4/S5、D=L2/L4/S6、E=L5/L6/S7、F=L7/L8/S8/S9/S10 |
| `open` 与 `state` 分别断言，不因 `open` 无 `problems` 说无问题 | S1 显式 |
| 合法 v2 由真实 writer / schema / reader 复核，不只改 `schemaVersion` | §2、L1/L5、S1/S2 |
| 坏页与合法混版页分层；D 盘面无坏页 | §2 末段、L2/L3 |
| 快照助手自证空目录增删与类型翻转，与产品证据分列 | L9 / S11 |
| Git 轴有真实基线，未建仓只写"未创建 `.git`" | L4 / §5.3 |
| HTTP / watcher 不称无痕迹、SSE 有限窗口不无限化 | §5.3、S6 |
| 不实现 Q08、不隐式升/降版、不批准混版、不调用 apply | §1、§5 |
| 前像与逐 SHA 命中清单已保存，六新增无前像 | §4 步骤 2，仓外回执 |

## 10. R1 最小返修计划（主对话独立验收 finding；先计划后改测试）

本章是 2026-11-15 主对话独立验收提出 R1 后追加的**本轮返修前置计划与自检记录**，不改写 §1–§9
原片计划与自检，不追改历史通过日志、旧矩阵或管理验收材料。基准从 1993 继承切换为管理验收包
`repair-request/acceptance-manifest.json`（1999 文件）+ `acceptance-status.z`
（65305 B / 1239 项 / SHA `0358f15f…`）+ `repair-preimages/`（原八文件管理验收真前像）。

### 10.1 发现与性质

- 定位：库测试 `tests/unit/project-io/mixed-version-boundary.test.ts` 的 L3（原第 344–375 行）有
  `goodRoot` / `shapeRoot` / `syntaxRoot` 三个独立盘面，各自调用 `readPageDocument`，但**没有**在
  setup 之后、被测调用之前保存 `snapshotTree` / `snapshotDirs`，也没有调用既有
  `expectSourceUnchanged`；末尾只查五个产物目录、`.lock`、`.git`。
- 后果：`evidence.md` 第 114 行「所有只读 / 拒绝用例前后全等」的 source 覆盖断言，无法由 L3 支撑。
- 管理实证：仓外普通副本离线 frozen 安装（48 链接 realpath 全在副本），只对
  `packages/project-io/src/page-layout.ts` 的 `readPageDocument` 注入写
  `g09-l3-read-sideeffect.probe` + stderr 踪迹的变异（`l3-sideeffect-replay.patch` 763 B），
  L3 定向仍 EXIT 0 / 1 passed + 8 skipped、3 条写入踪迹均出现；还原源码后同命令仍绿。
- 性质：**测试防线漏检与材料过强**，不是当前产品写盘故障；不推翻 G09 的混版分派、迁移拒绝与
  Studio catch 事实，不涉及 Q08 修复策略或诊断归属。

### 10.2 目标与边界

1. 只补 L3 三盘面的 source 轴入口前后快照，让逐例断言与 evidence 的 source 覆盖范围一致。
2. 不删例、不放宽任何业务 / 异常精确字段 / artifact / Git / 锁断言、不额外凑 `it`；L3 仍是 1 例，
   全片仍是 20 例（18 业务 + 2 助手自证）。
3. 零产品源码、既有 helpers / fixtures、仓内脚本、包锁、资产 registry、ADR / 冻结规格 / ARCHITECTURE、
   `.workbuddy/memory` 改动；不裁 Q08 及任何其他未决政策。
4. 仅交候选，不自行宣布验收通过；不关闭 G09 整体 / G01 / S7 / W16，不作生产放行。

### 10.3 架构取舍

| 取舍 | 决定 | 理由 |
| --- | --- | --- |
| 快照实现 | 复用文件内既有 `snapshotTree` / `snapshotDirs` / `expectSourceUnchanged` / `expectTreesEqual` / `expectNoArtifactOrLock` | 不新增快照框架、不新增 helper、不引入新依赖 |
| 基线取样点 | 每个盘面**各自** setup 全部完成后、对应被测 `readPageDocument` 调用之前 | 与 §2 / 文件头「比较基线一律取在 setup 之后、被测入口之前」一致；不把 setup 自身的合法写盘并入只读保证，也不把入口之前已发生的行为并入后续取样 |
| 断言位置 | 每个盘面成功 / 精确 `rejects` 断言之后**立即**调用 `expectSourceUnchanged` | 三盘面独立归因；任一盘面出现新增 / 删除 / 改写都在该盘面首败，不串味、不延后到统一循环 |
| 尾轴断言 | 保留末尾 `for (const root of [...])` 的 `expectNoArtifactOrLock` 与 `.git` 检查 | 原断言零删减；source 轴与 artifact / Git / runtime-lock 轴分列 |
| Studio 测试 | 原则零改 | 管理验收未发现 Studio 侧问题 |
| README | 只经官方 `--write-index`，幂等不造 diff | 不新增 / 删除文档、不改任何 frontmatter 的 title / summary / status / date |

### 10.4 文件与写域

仓内仅原八文件白名单：库测试（改）、Studio 测试（原则零改）、`plan.md` / `evidence.md` /
`handoff.md` / 工作树手记（追加返修事实）、`ROADMAP.md`（本片最小增量）、`README.md`（只官方索引）。
八文件之外零写。

### 10.5 原子步骤

1. 开工闸门（已完成，仓外 `receipts/r1-gate-audit.json` 15/15）：1999 逐 bytes/SHA 三表全 0、
   八文件真前像四方一致、status 原字节相等、保护面 / 48 链接 / 包锁 / 身份一致。
2. 追加本章并机械自检（本步，仓外 `scripts/r1-plan-selfcheck.mjs`）。
3. 改库测试 L3：三盘面各加 2 行基线 + 1 处 `expectSourceUnchanged`（共 6 处新增调用），零删减。
4. 仓外静态自检（零 `vi.mock`、写域、`it` 数、L3 三处 `expectSourceUnchanged`、尾轴断言保留）。
5. scoped prettier 只写本片两测试文件；真树两新增 verbose（20 passed）。
6. 仓外独立普通副本离线 frozen 安装 → 核 48 链接在副本 → 用同一终态测试源重放
   `l3-sideeffect-replay.patch` → 只跑库测试 `--testNamePattern L3` → 必须 EXIT 非零且首败落在
   新增 source 差分 → 恢复产品原字节后同命令 1 passed + 8 skipped。变异永不进真树。
7. 原六文件组合 verbose（36 passed，组合不得替换）→ `pnpm check`（224 / 3248 + 1 skipped）。
8. 同步四份文档 + ROADMAP；单测结束后串行官方 `--write-index` / `pnpm docs:check` /
   `git diff --check`。
9. 终态复核（1999 白名单外零漂移、保护面、48 链接、包锁、HEAD / 分支 / 暂存空 / 根无锁）。
10. 打包 A / B 两套互斥补丁 → 真树仅 `git apply --reverse --check` → 仓外 `core.autocrlf=false`
    草稿实际双向往返、三表全空 → 冻结后仓内零编辑 → 交卷候选报告。

### 10.6 逐盘面精确改法

| 盘面 | setup 完成后新增基线 | 被测调用 | 断言后新增 source 断言 |
| --- | --- | --- | --- |
| `goodRoot` | `const goodTreeBefore = await snapshotTree(goodRoot);` + `const goodDirsBefore = await snapshotDirs(goodRoot);` | `readPageDocument(goodRoot, V2_PAGE)` → `expect(good.kind).toBe('v2')` 等 | `await expectSourceUnchanged(goodRoot, goodTreeBefore, goodDirsBefore);` |
| `shapeRoot` | `const shapeTreeBefore = await snapshotTree(shapeRoot);` + `const shapeDirsBefore = await snapshotDirs(shapeRoot);` | `readPageDocument(shapeRoot, BAD_SHAPE)` → `rejects.toMatchObject({name,reason})` | `await expectSourceUnchanged(shapeRoot, shapeTreeBefore, shapeDirsBefore);` |
| `syntaxRoot` | `const syntaxTreeBefore = await snapshotTree(syntaxRoot);` + `const syntaxDirsBefore = await snapshotDirs(syntaxRoot);` | `readPageDocument(syntaxRoot, BAD_SYNTAX)` → `rejects.toMatchObject({name,reason,detail})` | `await expectSourceUnchanged(syntaxRoot, syntaxTreeBefore, syntaxDirsBefore);` |

三处基线都落在对应 `writeSampleProject` / `writePage` / `writeRawPage` 之后、被测调用之前；
三处 `expectSourceUnchanged` 都落在该盘面业务 / 异常断言之后、下一个盘面 setup 之前。
末尾 `for` 循环的 `expectNoArtifactOrLock(root)` 与 `existsSync(join(root,'.git'))` 原样保留。

### 10.7 验证命令与环境

Node `v24.11.1`（`E:/software/develop/envs/nodejs-24.11.1/node.exe`）、pnpm `12.14.0`
（`E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js`）、Git `2.55.0.windows.3`；
PATH 前置 Node24 与 Git；`CODEBUDDY_SAFE_DELETE_ENABLED=0`；`PATHEXT=.COM;.EXE;.BAT;.CMD`。

```text
① node pnpm.js exec vitest run <两新增> --reporter=verbose
        → 2 文件 20 passed
② 仓外副本：node pnpm.js exec vitest run tests/unit/project-io/mixed-version-boundary.test.ts \
        --reporter=verbose --testNamePattern L3
        变异态 EXIT≠0 且首败落在新增 source 差分；干净态 1 passed + 8 skipped
③ node pnpm.js exec vitest run <原六文件> --reporter=verbose
        → 6 文件 36 passed（组合不得替换）
④ node pnpm.js check
        → 224 文件 3248 passed + 1 skipped
⑤ node scripts/check-agent-docs.mjs --write-index → node pnpm.js docs:check → git diff --check
        （单测结束后串行）
```

各命令保存原文 / cwd / 输入 SHA / 环境 / EXIT / 日志 / 真实计数；首败另名保留；测试源变更后
重跑相关终态命令，不拼接旧通过证据。scoped prettier 只写本片两文件，不做全仓 write。

### 10.8 防线变异自证（与产品证据分列）

在依赖链接全部落在副本内的仓外独立普通副本离线 frozen 安装，核 48 链接 realpath 在副本、
严禁指回真树；使用**同一终态测试源**重放管理 `l3-sideeffect-replay.patch`。只跑库测试
`--testNamePattern L3`：必须 EXIT 非零，且首败精确落在新增的 `expectSourceUnchanged` /
`expectTreesEqual` 的 source 前后差分（新增 `g09-l3-read-sideeffect.probe`），不得以夹具、导入或
类型错误冒充检出；恢复产品原字节后同命令 1 passed + 8 skipped。保存源指纹 / 命令 / EXIT /
写入踪迹 / 首败。此项**只称防线变异自证，不称产品修复红绿**，变异永不进入真树、不进任何仓内文件。

### 10.9 提交切片（本轮不提交）与验收清单

切片终点是原八文件白名单的返修终态；不 `git add`、不提交 / 合并 / 推送，不新建工作树 / 分支 /
聊天 / 子代理 / 开发协调锁，不 `reset` / `clean` / `checkout` / `restore` / `stash`。

验收清单：① 八文件之外零写、Studio 测试零改、README 幂等；② L3 三盘面各有入口前后 source 快照
且保留全部原断言、不新增 `it`；③ 真树 20 / 六文件 36 / 全量 224 / 3248 + 1；④ 变异态 L3 非零
失败且归因 source 差分、干净态 1 + 8 skipped；⑤ docs 10/10、`git diff --check` 0；⑥ 1999
白名单外零漂移、保护面 / 48 链接 / 包锁 / 身份复核；⑦ A / B 两补丁互斥、真树只 reverse-check、
草稿双向三表全空；⑧ 冻结后仓内零编辑；⑨ 仅交候选。

### 10.10 精确回滚（A / B 互斥）

- A「仅撤本次返修」：基准 = 管理 1999 验收快照 + `repair-preimages/` 八文件真前像；逆向应逐
  bytes/SHA 等 1999 快照，正向等返修终态。
- B「撤整片」：基准 = 原 `inherited-manifest.json`（1993）+ 原执行包 `preimages/` 两文档真实前像；
  逆向应等 1993 继承全视图（移除六新增），正向等返修终态。沿用原执行包，不以 HEAD 冒充。
- 两补丁互斥择一、不累计应用；diff 头数以实际改动为准；README 幂等不造头。真树只
  `git apply --reverse --check`；仓外 `core.autocrlf=false` 草稿实际双向往返，missing / different /
  extra 三表全空。旧日志 / 补丁 / 回执 / 管理包 / 原首败原样保留，本次材料全部另名。

### 10.11 计划自检（改测试之前）

由仓外 `scripts/r1-plan-selfcheck.mjs` 机械核验本章章节、R1 定位、三盘面方案、验证命令、
写域白名单、前像基准、frontmatter 未变、README 幂等前提、旧件未被覆盖，结果写
`receipts/r1-plan-selfcheck.json`；不通过则不改测试。
