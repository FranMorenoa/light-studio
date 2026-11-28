---
title: W16 S7 P3「G09 混合版本读取与迁移拒绝边界」实测证据
summary: 两新增文件20例、六文件组合36例、全量224文件3248 passed加1 skipped；库层与Studio真实回环HTTP逐例精确信封、五轴分列、两次助手侧首败归因、源指纹与继承保护面、回滚回执索引，Q08保持未决
status: draft
date: 2026-11-15
sources:
  - docs/dev/w16-s7-p3-mixed-version-boundary-plan.md
  - tests/unit/project-io/mixed-version-boundary.test.ts
  - tests/unit/studio/server/mixed-version-boundary.test.ts
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-compatibility-inventory-handoff.md
  - docs/dev/w16-s7-p3-migration-commit-consistency-master-acceptance.md
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/migration.ts
  - packages/project-io/src/migration.ts
  - packages/project-io/src/page-layout.ts
---

# W16 S7 P3「G09 混合版本读取与迁移拒绝边界」实测证据

本文件只记录**当前实现事实**：把 `compatibility-matrix.json` gaps:G09 从管理代码观察转成本片可复跑的
真实库层与真实回环 HTTP 回归。它不是产品修复、不是 Q08 修复策略或诊断归属的裁决，不把「读取接纳」
解释成「写入许可」，不批准混合盘面。**仅交候选**，不自行宣布验收通过，不关闭 G09 整体 / G01 / S7 / W16，
不作生产放行。逐例「精确信封」在计划文档中为按源码推导的预期，本文件记录实跑命中值。

## 1. 现场与开工核对（全部只读）

| 核对项 | 实测 |
| --- | --- |
| 工作树 / 分支 / HEAD | `w16-s7-p3-mixed-version-boundary` / `feat/w16-s7-p3-mixed-version-boundary` / `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| 暂存区 | 空（`git diff --cached --name-only` 无输出）；根无开发协调锁 |
| 继承权威 | `inherited-manifest.json` 1993 文件逐 bytes/SHA：missing 0 / different 0 / extra 0；1993 逐 SHA 命中清单 hit 1993 / miss 0 |
| status 原字节 | `git status --porcelain -z -uall` = 64945 B / 1233 项 / SHA-256 `58125c6498f05335f2747196549f08c979134068cc107df1d26a1dbec6c43ce6`，与 `inherited-status.z` **逐字节相等** |
| 视图口径 | Git 非忽略文件清单 1993；`node_modules` 0、`tests/.tmp` 0 混入 |
| 四保护前缀 | `design-exports` / `block-drafts` / `block-adapted` / `style-families` 共 693 文件 / 6678906 B；聚合 SHA `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` 一致 |
| 48 个 @psb 链接 | realpath 全部落本树，`allInside: true` / outside 0 |
| 包与锁 | `package.json` 2180 B / `930155f1…`、`pnpm-lock.yaml` 185812 B / `b0433ec6…`，与继承回执一致 |
| 管理基线 | 222 文件 / 3228 passed + 1 skipped、docs 10/10、`git diff --check` EXIT 0 |
| 真实继承前像 | `docs/ROADMAP.md` 540535 B / `eefd39d4b8978632d42e89aae4b8fad26125b9ce74981d5756d09bbf9fc2e7fa`；`docs/README.md` 76966 B / `226bc3b3bb2dba6ac93a2e9dfecd42f60bf163c6f79535f8659da2517bba10e2`，均已存仓外 `preimages/` |
| 六新增前像 | 六份在写域核对时均不存在，确认**无前像** |

开工核验脚本与回执在仓外：`scripts/gate-audit.mjs`、`receipts/gate-audit.json`、
`receipts/inherited-sha-hits.json`，EXIT 0。计划阶段机械自检 `scripts/plan-selfcheck.mjs` 13/13 通过。

## 2. 写域与逐文件职责

| # | 路径 | 职责 |
| --- | --- | --- |
| 1 | `tests/unit/project-io/mixed-version-boundary.test.ts` | 真实库层 9 例（L1–L9）：读取分派、合法 v2 复核、`ProjectMigrationError` 精确字段、v2 早退、干净 v1/v2 控制、真实 Git 基线、五轴、快照自证 |
| 2 | `tests/unit/studio/server/mixed-version-boundary.test.ts` | 真实 `createStudioServer` + 回环 HTTP 11 例（S1–S11）：open/state 精确信封、plan catch 映射、plan 控制、五轴、有限 SSE 窗口、快照自证 |
| 3 | `docs/dev/w16-s7-p3-mixed-version-boundary-plan.md` | 先计划后写测试的实施计划与 13 项自检 |
| 4 | `docs/dev/w16-s7-p3-mixed-version-boundary-evidence.md` | 本文件：逐例事实、命令 / EXIT / 计数、源指纹、五轴、回滚回执索引 |
| 5 | `docs/dev/w16-s7-p3-mixed-version-boundary-handoff.md` | 复跑命令、证据边界、未决归属、材料索引 |
| 6 | `docs/records/2026-11-15-w16-s7-p3-mixed-version-boundary-工作树手记.md` | AGENTS §8 阻断与待拍板项 |
| 7 | `docs/ROADMAP.md` | 仅 §2 一段、§4.5 S7 一句最小同步，不重排历史、不勾 S7 |
| 8 | `docs/README.md` | 仅 `node scripts/check-agent-docs.mjs --write-index` 官方生成 |

产品源码、既有测试 / helpers / fixtures、仓内脚本、旧矩阵、ADR / 冻结契约 / ARCHITECTURE、资产 / registry、
包 / 锁文件全部零写；未写 `.workbuddy/memory`；未改管理交接包与旧证据。

## 3. 逐例事实

合法 v2 一律由真实 `writeProjectV2` + `readProjectDocument` 复核 `kind=v2`、真实 `writeFrontMatter` +
`readPageDocument` 复核 `kind=v2`；**没有**只改 `schemaVersion` 的伪装。零产品模块 mock（两份测试无 `vi`、
无 `vi.mock` / `spyOn` / `fn`）。所有 setup、服务启动、`POST /api/open` 都在明确比较基线**之前**。

### 3.1 库层 L1–L9（`tests/unit/project-io/mixed-version-boundary.test.ts`）

| 例 | 真实入口 / 首命中 | 实跑精确结果 |
| --- | --- | --- |
| L1（A） | `readProjectDocument` / `readPageDocuments` / `readPageDocument` | 项目 `kind=v1`；页面恰 2 且按文件名词法序 `['v1','v2']`；v2 页 `value.layout.mode='blocks'`、`path` 为 `join(root,'content/pages', V2_PAGE+'.md')`。**库层不跳过 v2 页**，跳过发生在 Studio 容错层 |
| L2（D） | `planProjectMigration` → `readPageDocuments` → `pages.some(kind==='v2')` | `rejects` 命中 `name='ProjectMigrationError'`、`reason='mixed-version'`、`detail='v1 project contains v2 page'`、`path` 指向混入的 v2 页、`message='project migration mixed-version: <path> (v1 project contains v2 page)'` |
| L3（C 分层） | `readPageDocument` 三个独立盘面 | 合法 v2 页 `kind=v2` 且 `layout.mode='blocks'`；形状坏页与语法坏页各抛 `ProjectFileError` `reason='invalid-shape'`，语法坏页 `detail='page frontmatter must be an object'`。库层**抛错**，不是 Studio 的跳过记 issue。**R1 返修**：三盘面各在 setup 后、被测调用前取 `snapshotTree`+`snapshotDirs`，成功 / `rejects` 后各调一次 `expectSourceUnchanged`，source 前后全等（详见 §10） |
| L4（Git 基线） | 真实 `git init` + 4 项 config + `add` + `commit` 后 `planProjectMigration` | 抛错同 L2；`existsSync('.git')=true`；`git rev-parse HEAD` 与 `git status --porcelain -z -uall` **原字节前后相等**；`.git` 内部不入全树 bytes 快照，由 Git 命令轴单独断言 |
| L5（E） | v2 项目混入合法 v1 页 → `planProjectMigration` 早退 | `{ok:true, value:{status:'already-v2', project:{schemaVersion:2}}}`；`value` 无 `plan` 字段；入口在 `readPageDocuments` 之前返回，不是全页一致性审计 |
| L6（E 独立说明） | v2 项目 + 1 形状坏页 → 同入口 | 仍 `already-v2`；单独证明早退根本不读页，不并入 C 的坏页跳过层 |
| L7（F） | 干净 v1 → `planProjectMigration` | `status='planned'`、`from=1`、`to=2`、`migrationId` 非空字符串、`summary.pageCount=1`、`requiresLegacyStyleFamilyReview=true`；未调用 `applyProjectMigration` |
| L8（F） | 干净 v2 → 同入口 | `status='already-v2'`，全树零变化 |
| L9（助手自证） | 私有快照助手 | 完全一致通过；新增空目录 / 删除空目录 / 新增文件 / 字节变化 / 文件→目录 / 目录→文件翻转全部 `toThrow`；还原后再次完全一致，证明助手不是恒抛 |

### 3.2 Studio 层 S1–S11（`tests/unit/studio/server/mixed-version-boundary.test.ts`）

业务失败与成功一律 HTTP **200**（`sendEnvelope` 默认状态）。`open()` 返回 `layersPayload`，**不含
`problems`**；`state()` 才带 `problems: loaded.value.issues`。

| 例 | 真实入口 / 首命中 | 实跑精确信封与列表 |
| --- | --- | --- |
| S1（A） | `POST /api/open` 与 `GET /api/state`（v1 分支 `loadLayersTolerant`） | open `200 {ok:true, value:{project:{schemaVersion:1}, counts:{pages:4}}}` 且 `Object.keys(value)` **不含 `problems`**（显式断言，不据此声称无问题）；state `problems` 恰 1 条、`path='content/pages/<V2_PAGE>.md'`、`expected` 含 `modules`；`counts.pages=4`，`pages` 含 typical 四个 id、不含 v2 页 |
| S2（B） | `POST /api/open` / `GET /api/state`（v2 分支逐页按 `layout` 分派） | open `200 {ok:true, value:{counts:{pages:2}, project:{schemaVersion:2}}}`；`state.problems=[]`（合法 v1 页零 issue），两页 id 均可见 |
| S3（C-v1 形状坏） | `PageSchema.safeParse` 失败 → `issueOf` | `state.problems` 恰 1 条、`path` 指向坏页、`expected` 含 `title`；4 个正常页保留 |
| S4（C-v1 语法坏） | `readFrontMatter` 返回 `null` → 「frontmatter 不是可解析的 YAML 映射」 | `state.problems` 恰 1 条、`expected` 含 `frontmatter`；4 个正常页保留 |
| S5（C-v2） | v2 分支逐页 `PageSchema.safeParse` 失败 | `state.problems` 恰 1 条、`path='content/pages/<BAD_SHAPE>.md'`；合法 v2 页保留、`counts.pages=1`；`expected` 是 zod issue path join（含 `title`），与 v1 分支「path：期望描述」格式不同 |
| S6（D） | `POST /api/migration/plan {}` → `StudioMigration.plan` catch → `ioFailure` | `200 {ok:false, errorKind:'env', params:{reason:'io-error', stderrTail:'project migration mixed-version: <abs path> (v1 project contains v2 page)'}}`；**无 `value`、无 `planId`、无 `taskId`**；`errorKind` 实测不是 `schema` / `precondition` |
| S7（E） | 同上，v2 项目混 1 合法 v1 页 | `200 {ok:true, value:{status:'already-v2'}}`，无 `planId`；与 S6 分列 |
| S8（F 干净 v1） | 同上，原样 typical | `200 {ok:true, value:{status:'planned', planId:<uuid>, summary, requiresLegacyStyleFamilyReview:true}}` |
| S9（F 干净 v2） | 同上，干净 v2 项目 | `200 {ok:true, value:{status:'already-v2'}}`，无 `planId` |
| S10（纯控制） | 纯 v1 / 纯 v2 两个独立实例 `open` + `state` | 两者 `problems=[]`；纯 v1 `counts.pages=4`、纯 v2 `counts.pages=1`，列表 id 与页数相符；与混合盘面分列 |
| S11（助手自证） | 私有快照助手 | 同 L9，明确助手证据、非产品断言 |

S1 与 S3/S4 的 `expected` 分列说明：合法混版页在 v1 分支因缺 `modules` 被 `PageSchema` 拒收，形状坏页因
`title` 类型错、语法坏页因 frontmatter 不可解析——**不是同一失败原因**。S6 的 `env` 映射是当前 catch 的
事实记录，不代表已修复、也不代表 Q08 的诊断归属已裁决。

### 3.3 失败分层（决定盘面形状）

`readPageDocuments` 遇形状 / 语法坏页会**抛** `ProjectFileError`，不是跳过。因此 D 的 v1 混合盘面只由
「干净 v1 项目 + 合法 v1 页 + 合法 v2 页」构成，**不含坏页**；坏页控制 C 是独立盘面、独立入口（Studio
容错层 `loadContentTolerant` 才跳过并记 issue）。L3 与 S3/S4/S5 分列坐实该分层。

## 4. 五轴分列

| 轴 | 口径 | 本片实测 |
| --- | --- | --- |
| source | 全树相对 POSIX 路径条目集合；文件记原始 bytes，目录记 `kind='dir'`；`expectTreesEqual` 比键集合 / kind / bytes，`snapshotDirs` 排序比目录集合（含空目录增删） | R1 返修后逐例成立：库层 L1/L2/L4/L5/L6/L7/L8 各自 setup 后取基线；**L3 的 `goodRoot` / `shapeRoot` / `syntaxRoot` 三个独立盘面**分别在各自 setup 完成后、对应被测 `readPageDocument` 之前取 `snapshotTree` + `snapshotDirs`，并在成功 / 精确 `rejects` 断言后各调用一次既有 `expectSourceUnchanged`，前后全等；Studio S1–S10 沿用原基线口径；新增 / 删除空目录与双向类型翻转由 L9 / S11 助手自证可检出 |
| artifact | 显式断言 `migrations/` / `exports/` / `dist/` / `.trash/` / `.txn/` 前后都不存在；不把「无 zip」说成「无目录副作用」 | 全部 `false`，plan 与 open/state 均不生成迁移 / 事务 / 产物目录 |
| Git | L4 建真实 Git 基线并断言 HEAD 与 status 原字节；其余夹具无仓，只写「流程未创建 `.git`」 | L4 `existsSync('.git')=true` 且两命令轴前后相等；其余 `false`，不声称 Git 记录零变化 |
| runtime-lock | `.lock` 前后不存在；`.studio/session.json` 由服务启动写入、在基线之内，其 bytes 由 source 轴覆盖 | `.lock` 全部 `false`；会话文件 bytes 不变 |
| traces | 回环 HTTP 响应本身即输出，**不称无痕迹**；S6 做有限 SSE 窗口（400 ms），只说窗口内；其余未订阅 SSE 的用例标注 watcher 事件流未观察 | S6 窗口内除 watcher 对本实例 setup 写盘的去抖 `file.changed` 外零事件、无任务流事件；不声称无限序列 |

说明：本报告不把 HTTP 响应或 watcher 输出概括为「无痕迹」；有限窗口观察也不外推为无限事件序列。

## 5. 命令 / EXIT / 计数 / 首败归因

环境：Node `v24.11.1`、pnpm `12.14.0`、Git `2.55.0.windows.3`，PATH 前置 Node24 与 Git，
`CODEBUDDY_SAFE_DELETE_ENABLED=0`，`PATHEXT=.COM;.EXE;.BAT;.CMD`。全部命令原文、cwd、输入 SHA、环境、
EXIT 与日志见仓外 `logs/` 与 `receipts/`。

| 命令 | 实跑结果 | EXIT |
| --- | --- | --- |
| 开工闸门 `gate-audit.mjs` | 1993 逐 bytes/SHA missing/different/extra 全 0；status 逐字节相等；保护面 / 48 链接 / 包锁一致 | 0 |
| 计划自检 `plan-selfcheck.mjs` | 13/13 通过 | 0 |
| 写前静态自检 `test-static-check.mjs` | 45/45 通过（零 `vi.mock`、写域恰 3 项、import 路径、五轴措辞、open/state 分列、快照自证分列、前像未漂移） | 0 |
| ① 两新增定向 `vitest run <2> --reporter=verbose` | **2 文件 / 20 passed**（库层 9 + Studio 11） | 0 |
| ② 六文件组合 `vitest run <6> --reporter=verbose` | **6 文件 / 36 passed**；分文件：mixed-io 9、mixed-studio 11、migration 4、migration-commit-consistency 8、studio-migration 2、tolerant-state 2 | 0 |
| ③ scoped `prettier --check <2>` | 2 文件报格式待改（首败，仅格式） | 1 |
| ③ scoped `prettier --write <2>` + `--check` 复核 | 两文件格式化，复核 `All matched files use Prettier code style!` | 0 |
| ①/② 格式化后终态重跑 | 2 文件 / 20 passed；6 文件 / 36 passed；静态自检 45/45（旧件另名 `-first-fail` / `preformat` / 无后缀日志保留） | 0 |
| ④ `pnpm check` | **224 文件 / 3248 passed + 1 skipped（3249）**；与管理基线 222 / 3228+1 精确对账为 +2 文件 / +20 用例、skip 保持 1 | 0 |
| ⑤ 串行官方 `--write-index`、`pnpm docs:check`、`git diff --check` | 文档定稿后串行执行；命令原文 / EXIT / 日志见仓外 `receipts/t5-*`、`t6-*`、`t7-*`（本文件不预填未实跑结果） | 以回执为准 |
| ⑥ 收尾复核与精确回滚 | 封存阶段执行；三表与往返结果见仓外 `receipts/rollback-*.json` | 以回执为准 |

**首败归因（两次，均为助手侧 / 格式，不是产品缺陷红绿）**：

1. `test-static-check.mjs` 首跑 44/45：助手脚本把 TS/ESM 的 `from './helpers.js'` 当成磁盘 `.js` 文件查，
   未做 `.js → .ts` 映射，误报 5 个 import 不存在。修正脚本后 45/45；原始日志与回执另名
   `test-static-check-first-fail.log` / `.json` 保留。
2. scoped `prettier --check` EXIT 1：两新测试文件需格式化。执行 scoped `--write`（只传本片两文件，未做全仓
   `format --write`）后复核 EXIT 0；因**测试源变更**，按「不拼接旧通过证据」重跑 ① / ② 与静态自检，全部
   另名 `-final`，格式化前后 SHA 均已留存。

两新增业务测试与六文件组合**没有业务首败**：20 例与 36 例均首跑即绿。本片是事实回归，不强造产品红态，
不为凑数量加 `it`；助手快照自证单独分列，不冒充产品缺陷红绿。

## 6. 源指纹与保护面 / 继承

| 文件 | bytes | SHA-256 |
| --- | --- | --- |
| `tests/unit/project-io/mixed-version-boundary.test.ts`（格式化后终态） | 23085 | `50ec8c5780ad0669dcfef204748af4ce08a4070e5187dc6ccf33ac63f749a962` |
| `tests/unit/studio/server/mixed-version-boundary.test.ts`（格式化后终态） | 30220 | `ebf31d0c341cf88c344189f33124a37caca8a2bc64c15615ee7194dd65711db5` |
| `docs/dev/w16-s7-p3-mixed-version-boundary-plan.md` | 20769 | `6e03e822e701f52346d08a0653cb42b50f3627d799147d9538db19bcde91c79e` |
| `docs/ROADMAP.md` 真实继承前像 | 540535 | `eefd39d4b8978632d42e89aae4b8fad26125b9ce74981d5756d09bbf9fc2e7fa` |
| `docs/README.md` 真实继承前像 | 76966 | `226bc3b3bb2dba6ac93a2e9dfecd42f60bf163c6f79535f8659da2517bba10e2` |

格式化前两测试 SHA 分别为 `3cffaaba9eceef1782355cb6fb446e936e11f18a9820b4fe80714ef990259f34` 与
`96673aa271ce33594150bdcba3784918fa823b6a7e3e4d92fdbca792e608be56`，见 `logs/t3-prettier-write.log`。
六新增确认无前像；两既有文件以真实继承前像为准。四保护前缀 693 文件 / 6678906 B / 聚合 SHA 在本片
写域内零改动，收尾复核逐项对账。

## 7. 政策边界与残余归属

- **Q08 修复策略与诊断归属保持未决**：不实现隐式升级 / 降版 / 修复入口，不批准混合盘面，不把 S6 的
  `env` / `io-error` 映射说成已修复或已允许，也不把它写成一个新的诊断 code 政策。
- S2 / S7 的「读取接纳」只是当前读取分派事实，**不代表写入许可**；本片未调用任何写接口或
  `applyProjectMigration`，未做真实发布 / 构建 / 导出任务。
- 旧矩阵 `compatibility-matrix.json` 零改。若主对话复跑推翻本片任一精确观察，只把精确盘面 / 入口 /
  信封 / 差分记入新证据，不改产品迎合描述。
- Q05 / Q06 / Q07、PR-01 / PR-02、Q01 / Q03 / Q04、P3 兼容退场、P4 与 B-02 保持原归属；G09 整体 /
  G01 / S7 / W16 不关闭，生产不放行。
- 未执行：E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资源生成 / 真实网络发布 / 真实额度；OS 级读盘故障
  未模拟；watcher 事件流除 S6 有限窗口外未观察。

## 8. 回滚回执索引

精确回滚以 **1993 文件真实继承前像**为基准（不是干净 HEAD）：两既有文件用仓外 `preimages/` 对比，六新增
以 `/dev/null` 对比，`README.md` 若官方索引幂等则按真实头数、不造 diff。真树仅 `git apply --reverse --check`，
不实际应用；仓外 `core.autocrlf=false` 普通草稿仓实际逆向恢复 1993 全视图、移除六新增，再正向逐 bytes/SHA
等终态，`missing` / `different` / `extra` 三表全空才通过。补丁 bytes / SHA / 头数 / 时间 / 源视图 / 命令
EXIT 只入仓外回执，仓内不嵌补丁自身 SHA。

索引（均在仓外 `C:/Users/fzp/AppData/Local/Temp/w16-g09-mixed-version-boundary-20261115/`）：
`patches/`、`receipts/rollback-*.json`、`logs/rollback-*.log`、`snapshots/`。本文件**不预填**尚未实跑的
往返结果；具体数值以封存阶段回执与交卷正文为准。重封必须另名，旧件保留；冻结后仓内零编辑。

## 9. 证据边界

本片只补齐 G09 登记的「混合版本读取分派不对称、v1 迁移拒绝、Studio catch 映射」的**当前事实**回归与
逐例证据；不含产品修复、不含 Q08 政策裁决、不含 G01 全面复核、不含 S7 终验。所有精确值均为本轮实跑，
不是从旧管理文档抄来的推断。仅交候选，交回主对话独立验收。

## 10. R1 最小返修实测证据（主对话独立验收 finding）

本章只记录 2026-11-15 R1 返修的**本轮实测**，不追改 §1–§9 原片通过日志与旧矩阵。唯一基准从
1993 继承切换为管理验收包 `repair-request/acceptance-manifest.json`（1999 文件）、
`acceptance-status.z`（65305 B / 1239 项 / SHA `0358f15f…`）与 `repair-preimages/`（八文件真前像）。
开工闸门 `r1-gate-audit.mjs` 15/15、计划自检 `r1-plan-selfcheck.mjs` 16/16，返修计划见 `plan.md` §10。

### 10.1 R1 发现、性质与最小修复

主对话独立验收指出：库测试 L3（原第 344–375 行）的 `goodRoot` / `shapeRoot` / `syntaxRoot` 三个独立
盘面各自调用 `readPageDocument`，却没有入口前的 `snapshotTree` / `snapshotDirs` 与
`expectSourceUnchanged`，末尾只查五个产物目录、`.lock`、`.git`；本文件原第 114 行「所有只读 / 拒绝
用例前后全等」因而不被 L3 支撑。管理在仓外副本给 `readPageDocument` 注入写
`g09-l3-read-sideeffect.probe` 的变异后，L3 仍 EXIT 0 / 1 passed + 8 skipped、3 条写入踪迹，坐实
**测试防线漏检与材料过强**；这不是当前产品写盘故障，不推翻混版分派 / 迁移拒绝 / Studio catch 事实，
也不是 Q08 策略许可。

最小修复：只在库测试 L3 三盘面各加 2 行基线（`snapshotTree` + `snapshotDirs`）与 1 处
`expectSourceUnchanged`，另加 3 行说明注释，**共纯插入 12 行，零删除 / 零改写**（仓外
`r1-test-static-check.mjs` 双指针 10/10 证明）。`it` 仍 9 例（Studio 仍 11），全文仍 20 例；原业务、
异常精确字段、artifact、Git、锁、尾轴断言与 L9 助手自证全部保留；零产品源码、既有 helpers /
fixtures、仓内脚本、包锁、资产与冻结契约改动。Studio 测试逐 bytes/SHA 等于管理前像（零改）。
`plan.md` 为纯追加、frontmatter 未变，故 `docs/README.md` 官方索引幂等、不造 diff。

### 10.2 命令 / EXIT / 计数（本轮实跑）

环境：Node `v24.11.1`、pnpm `12.14.0`、Git `2.55.0.windows.3`，PATH 前置 Node24 与 Git，
`CODEBUDDY_SAFE_DELETE_ENABLED=0`、`PATHEXT=.COM;.EXE;.BAT;.CMD`。命令原文、cwd、输入 SHA、
环境、EXIT、日志见仓外 `logs/` 与 `receipts/`。

| 命令 | 本轮实测 | EXIT |
| --- | --- | --- |
| 开工闸门 `r1-gate-audit.mjs` | 1999 逐 bytes/SHA missing/different/extra 全 0 / hit 1999；八文件真前像四方一致；status 原字节相等；保护面 / 48 链接 / 包锁 / 身份一致 | 0 |
| 计划自检 `r1-plan-selfcheck.mjs` | 16/16；plan.md 纯追加、frontmatter 未变、其余七文件仍等于前像 | 0 |
| 写前静态自检 `r1-test-static-check.mjs` | 10/10（纯插入 12 行、`it` 9+11、基线点、原断言保留、Studio 零改）；首败 9/10 为脚本把注释里的 `` `vi.mock` `` 字面词误判为调用，修正后另名保留 | 0 |
| scoped `prettier --check <两文件>` | `All matched files use Prettier code style!`；两文件已合规，**无需 `--write`**，未做全仓 write | 0 |
| ① 两新增定向 verbose | **2 文件 / 20 passed**（库 9 + Studio 11），零业务首败 | 0 |
| ③ 原六文件组合 verbose | **6 文件 / 36 passed**（9/11/4/8/2/2），组合未替换 | 0 |
| ④ `pnpm check` | **224 文件 / 3248 passed + 1 skipped（3249）**；3 条既有 lint warning 与 R1 finding 分列 | 0 |
| ⑤ 串行官方 `--write-index` / `pnpm docs:check` / `git diff --check` | 文档定稿后串行执行；精确 EXIT / 计数以仓外 `receipts/r1-t5-*` / `r1-t6-*` / `r1-t7-*` 为准，本文件不预填 | 以回执为准 |
| 终态复核 / A、B 两套回滚 | 封存阶段执行；三表与往返结果以仓外 `receipts/` 为准，本文件不预填 | 以回执为准 |

### 10.3 防线变异自证（与产品证据分列，不是产品修复红绿）

仓外独立普通副本 `mutant/replica/`：从真树返修终态复制 1999 文件（零差异），
`pnpm install --offline --frozen-lockfile` EXIT 0（7.9 s），48 个 @psb 链接 realpath 全部落在副本内、
**零条指回真树**；副本两测试逐 SHA 等于真树终态（同一测试源），产品 `page-layout.ts` 原字节 =
管理 clean `1d6dc83e…`。

重放管理 `l3-sideeffect-replay.patch`（763 B / SHA `97bf40fd…`）：首次在非仓库副本用默认
`git apply`，全局 `core.autocrlf` 把 LF 产品源写成 CRLF（SHA `4f495e46…`），与管理指纹不符；恢复
clean 后以 `git -c core.autocrlf=false -c core.eol=lf apply` 重放，得 `9f8a361d…`，与管理
`page-layout-mutant-v2.ts.txt` **逐字节相同**。

| 运行 | 命令 | EXIT | 结果 |
| --- | --- | --- | --- |
| 变异态 | `vitest run tests/unit/project-io/mixed-version-boundary.test.ts --reporter=verbose --testNamePattern L3` | **1** | 1 failed + 8 skipped；首败 `AssertionError: expected [...] to deeply equal [...]`，Received 差分恰为新增 `g09-l3-read-sideeffect.probe`；堆栈 `expectTreesEqual` → `expectSourceUnchanged` → 测试 `mixed-version-boundary.test.ts:356`；写入踪迹 1 条 |
| 干净对照 | 同上（恢复产品原字节后） | 0 | **1 passed + 8 skipped**；写入踪迹 0 条 |

写入踪迹由 3 条变 1 条不是漏检：返修后 `goodRoot` 第一个盘面即被新增 `expectSourceUnchanged`
拦下，后两盘面根本未执行，恰证明防线生效。机械归因 `r1-mutant-report.mjs` 12/12 通过，含
「非夹具 / 导入 / 类型 / 编译错误冒充」检查。变异**只在仓外副本**，真树产品源码始终
`1d6dc83e…`、status 仍 65305 B / 1239 项 / SHA `0358f15f…`。此项只称防线变异自证，不称产品红绿，
不进任何仓内文件。

### 10.4 源指纹（R1 返修终态；§6 为原片终态）

| 文件 | bytes | SHA-256 |
| --- | --- | --- |
| `tests/unit/project-io/mixed-version-boundary.test.ts` | 23999 | `142357a7147ac215848ed1fea40cb3f722dee4c6f1cbb5d713b4f4d58ce5ebce` |
| `tests/unit/studio/server/mixed-version-boundary.test.ts`（零改） | 30220 | `ebf31d0c341cf88c344189f33124a37caca8a2bc64c15615ee7194dd65711db5` |
| 产品 `packages/project-io/src/page-layout.ts`（真树始终 clean） | 2776 | `1d6dc83ec9271af16d3562308478b333ceb98c6414d2fefb6b273cc2e9a5fbd0` |
| 管理变异产物（仅仓外副本） | 2957 | `9f8a361d27110c63805ad04ff5e75c4446aff9f9749557b59ad86875effd30da` |
| 管理 replay 补丁 | 763 | `97bf40fd736580208ef2df6d9d92a835db764b23a00e797ee44141ff7589fd70` |

R1 返修前八文件真前像见管理 `repair-preimages/`（本轮 `preimages/` 副本与之 `diff -rq` 一致）。

### 10.5 范围与残余

- 写域恰原八文件白名单；Studio 测试、README 零改；`ROADMAP.md` 仅 §2 / §4.5 本片最小增量，
  不重排历史、不勾 S7；不倒改旧矩阵或历史通过日志。
- A「仅撤本次返修」以 1999 管理快照 + 八文件真前像为基准；B「撤整片」以原 1993 继承 +
  原执行包两文档真实前像为基准；两补丁互斥、不累计，真树只 `git apply --reverse --check`，
  仓外 `core.autocrlf=false` 草稿实际双向往返三表全空后封存。旧日志 / 补丁 / 回执 / 管理包 /
  原首败原样保留，本轮材料全部另名于
  `C:/Users/fzp/AppData/Local/Temp/w16-g09-r1-l3-source-guard-20261115/`。
- Q08 修复策略与诊断归属仍**未决**（不含隐式升版）；Q05 / Q06 / Q07、PR-01 / 02、Q01 / Q03 / Q04、
  P3 退场、P4、B-02 保持原归属；G09 整体 / G01 / S7 / W16 不关闭，生产不放行。
- 未跑 E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资源生成 / 真实网络发布；OS 级读盘故障未模拟。
- 本片仍**仅交候选**，交回主对话独立复验；冻结后仓内零编辑。
