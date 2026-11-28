---
title: W16 S7 P3 G08 迁移提交窗口一致性——实施计划
summary: 先复现 G08「审计已 applied、事务仍 writing」窗口，再在既有迁移契约内做最小一致性修复；不改公共接口、状态值与持久化格式
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - packages/project-io/src/migration.ts
  - docs/specs/project-layout.md
  - docs/specs/data-model.md
  - docs/adr/0061-block-page-style-architecture.md
---

# W16 S7 P3 G08 迁移提交窗口一致性——实施计划

## 1. 目标与范围

G08 在兼容矩阵里是 `inference` 级缺口：`applyProjectMigration` 先写 `migrations/<migrationId>/manifest.json`（审计记录，`status: 'applied'`），再把 `.txn/<migrationId>/manifest.json` 标 `committed`。若两步之间中断，恢复逻辑看到 `writing` 会无条件回滚到 v1，而审计记录仍声称 `applied`——记录与盘面矛盾。

本轮两步走：

1. **先证实**：用真实 `planProjectMigration` / 真实落盘形状构造「盘面已是 next 版本 + 审计已落 + 事务仍 writing」的中断现场，调真实 `recoverProjectMigration`，精确核对盘面、两个记录与返回值，把推断变成实测。
2. **再修复**：在既有迁移契约内做最小一致性修复——恢复的提交/回滚判定以真实盘面指纹与审计记录为依据，不是只调换两行写序。

**不做的事**（越界即停）：不新增恢复入口（Studio/CLI）、不决定后续新编辑覆盖/合并政策（G07/Q07）、不移动 preimage（G05/Q05）、不补 Git 提交（G06/Q06）、不改混合版本修复、不裁 PR-01/02 与兼容窗口、不删除应保留现场、不改公共 API/状态值/持久化格式/错误契约、不自行开 ADR。

## 2. 契约约束（修复必须同时满足）

| 来源 | 约束 |
| --- | --- |
| `project-layout.md` §15（冻结，ADR-0061） | `migrations/<migrationId>/`「成功后保留摘要，失败/中断不删除现场」→ 修复不得走「回滚时删除审计记录」路线 |
| `data-model.md` §11.3 第 4 条 | 「失败或中断保留现场，原项目字节不变」→ 未完成的迁移回滚到 v1；已完成的迁移不得被误回滚 |
| ADR-0061 D-201 | 「同锁原子替换，失败恢复原目录」；升级必须显式确认 |
| ADR-0078 D-227 | 升级沿用既有 `.lock`、preimage、临时副本、校验、原子替换与恢复记录语义 |
| 矩阵 G08 建议 | 「调整提交顺序或在恢复时校验/修正 audit 记录」 |
| 执行令 §3 | 提交/回滚判定必须有真实盘面与指纹依据；覆盖「审计已落而事务未标记」「标记写入抛错」「恢复重入」；不能只调换两行；不把未完成迁移标成功；不让回滚后的盘面被本次记录误报 applied |
| 既有测试 | committed/recovered/failed 幂等与后续编辑保护必须保持（migration-recovery.test.ts A-UNIT-01～07 等） |

## 3. 关键事实（读码结论，行号为本树现状）

- `migration.ts:465-482`：成功路径写序为「pages → project.json → 审计 manifest（applied）→ 事务标 committed」。审计写盘（479）与事务标记（481）之间存在真实窗口。
- `migration.ts:501-522`：`recoverProjectMigration` 对 `prepared`/`writing` 一律 `restorePreimage` 回滚并标 `recovered`，不看盘面当前是什么版本，也不看审计记录是否存在。
- 审计 manifest 的 `files` 与事务 manifest 的 `files` 是同一数组（apply 内直接复用），含每个文件的 `sourceSha256` / `nextSha256` / `relativePath` / `preimagePath`——恢复时可用的指纹依据已经在盘上。
- 审计写盘只在所有 next 文件写盘**之后**发生；因此「审计已落」蕴含「盘面全部为 next 版本」（锁内无并发写）。
- 事务 manifest 不含 `summary`（审计需要），且本轮不得改持久化格式 → 「审计未落」时无法补写审计，只能按未完成处理。
- 既有覆盖缺口：migration.test.ts 与 migration-recovery.test.ts（A-UNIT-01～07）没有任何用例构造「审计已落、事务仍 writing」现场；A-UNIT-01 只覆盖「审计未落」窗口。

## 4. 架构取舍

### 4.1 候选方案对比

| 方案 | 内容 | 判定 |
| --- | --- | --- |
| A 只调换两行 | 先标事务 committed 再写审计 | 把不一致搬到另一侧：事务 committed、审计缺失时 recover 返回 already-committed 却无记录；且补审计需要 summary（事务 manifest 不含），不可行。**否决** |
| B 回滚时删审计 | recover 回滚分支删除 migrations 记录 | 违反 §15「失败/中断不删除现场」（冻结约束）。**否决** |
| C 新增审计状态 | 审计 manifest 增加 rolled-back 等状态 | 新增持久化协议/状态，越域。**否决** |
| D 盘面指纹裁决（采纳） | recover 对 prepared/writing 先按真实盘面逐文件指纹裁决；apply 在审计落盘后不再回滚 | 全部约束可满足；「提交判定」以盘面指纹 + 审计记录为依据，不是顺序的副产品 |

### 4.2 采纳方案 D 的语义

**提交点 = 审计 manifest 落盘**。它是既有契约里唯一把迁移标记为 applied 的动作（`CommittedMigrationManifest` 只在成功路径写），且写序保证它落盘时迁移内容已全部完成。由此三分：

1. **审计未落**（审计写盘前中断/失败）：迁移未完成 → 按既有语义回滚 + failed/recovered，无审计即无误报。既有行为，保持。
2. **审计已落、事务未标**（G08 窗口，含「标记写入抛错」）：迁移实质完成 → 不回滚；事务补标 committed（apply 内重试 / recover 收尾），终态三个记录一致。
3. **事务已 committed**：既有幂等 no-op，保持。

### 4.3 修复的两处私有实现

**`applyProjectMigration` catch 分支**（`migration.ts:483-497`）：

- 新增局部跟踪 `auditWritten`（审计写盘成功后置 true）。
- `auditWritten === false`：保持既有行为（回滚 + failed + 抛原错误）。
- `auditWritten === true`：迁移实质已完成。不再回滚（回滚会让盘面回 v1 而审计仍 applied，正是 G08 误报形态）。改为重试写 committed 标记：
  - 重试成功 → 正常返回 `applied`（用户无感自愈）。
  - 重试仍失败 → 抛 `ProjectMigrationError(reason: 'transaction')`（原错误与重试错误都进 detail），现场保留为「审计 applied + 盘面 v2 + 事务 writing」，交给 `recoverProjectMigration` 以盘面指纹收尾。

**`recoverProjectMigration`**（`migration.ts:501-522`）：

- committed / recovered / failed 三态分支不动（幂等与编辑保护保持）。
- prepared / writing 分支先做盘面裁决（新增两个私有函数，不导出）：
  - `readAuditManifest(root, migrationId)`：读审计 manifest；文件缺失、解析失败、`migrationId` 不匹配或 `status !== 'applied'` 一律返回 null（审计不可信即视为未落）。
  - `diskStateIsAllNext(root, manifest)`：对 `manifest.files` 逐文件读当前文本并比对 `nextSha256`；全部匹配返回 true，任一缺失/不匹配返回 false（读失败、v1 原文、混合态、被编辑过都归入 false）。
- 裁决：审计存在且 `files` 与事务 manifest 逐项一致（relativePath / sourceSha256 / nextSha256 / preimagePath）**且**盘面全为 next → 迁移实质完成：事务补标 committed，返回 `{ status: 'already-committed' }`（复用既有返回值，无新状态）。
- 其余情况：维持既有回滚 + recovered 行为，不删任何现场（§15）。

### 4.4 失败窗口矩阵（修复后）

| 窗口 | 盘面 | 审计 | 事务 | apply 行为 | recover 行为 | 终态一致性 |
| --- | --- | --- | --- | --- | --- | --- |
| prepared/writing、审计写盘前中断 | 全 v1 | 无 | writing/prepared | —（未到） | 回滚 + recovered（既有） | ✅ 无误报 |
| pages/project 写盘部分完成 | 混合 | 无 | writing | catch 回滚 + failed | failed → no-op recovered | ✅ 既有 |
| 盘面全 next、审计写盘前中断 | 全 v2 | 无 | writing | — | 非「审计+盘面双确认」→ 回滚 + recovered | ✅ 未完成即回滚，无记录误报 |
| **G08 主窗口**：审计已落、事务未标 | 全 v2 | applied | writing | — | 盘面指纹全 next + 审计 files 一致 → 补标 committed，返回 already-committed | ✅ 修复 |
| apply 内审计落盘后、标 committed 抛错（重试成功） | 全 v2 | applied | committed | 返回 applied | committed → no-op | ✅ |
| apply 内审计落盘后、标 committed 抛错（重试仍败） | 全 v2 | applied | writing | 抛 transaction 错误（不回滚） | 同 G08 主窗口收尾 | ✅ |
| recover 回滚后、标 recovered 前中断 | 全 v1 | 无或存量 | writing | — | 重入：回滚幂等 + recovered | ✅ |
| 存量误报现场（旧实现遗留：审计 applied + 盘面 v1 + 事务 writing/failed） | 全 v1 | applied | writing/failed | — | 按未完成回滚 + recovered；审计按 §15 不删，误报留存为已知存量边界 | ⚠️ 存量边界，如实记录，不在本轮清理（属 G07/Q07 恢复入口与冲突政策） |
| 窗口后用户编辑过 v2 再 recover | 非 next | 任意 | writing | — | 非 all-next → 既有回滚（G07 政策未决，行为不变） | ⚠️ 既有边界，未变化 |

### 4.5 与「只调换两行」的区别

提交判定不再由写序隐含，而是由两个显式依据裁决：(1) 审计 manifest 存在且与事务 manifest 指纹逐项一致；(2) 盘面逐文件指纹全等于 `nextSha256`。审计未落时即使盘面全 next 也判未完成（回滚，不补成功）；审计已落而盘面被编辑过时也不判完成（走既有回滚分支）。两个方向都拒绝盲信顺序。

## 5. 涉及文件（写域八文件）

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `packages/project-io/src/migration.ts` | 修改 | 仅私有实现：catch 分支的 auditWritten 分流、recover 的盘面裁决、两个私有 helper；导出面、状态值、格式、错误 reason 零变化 |
| `tests/unit/project-io/migration-commit-consistency.test.ts` | 新增 | G08 复现红例 + 关键持久化点 + 控制例 + 幂等/编辑保护组合 + 全树分列快照 |
| `docs/ROADMAP.md` | 修改 | §2 一段、§4.5 S7 一句（不重排历史、不勾 S7） |
| `docs/README.md` | 修改 | 仅官方索引脚本（`node scripts/check-agent-docs.mjs --write-index`）生成 |
| `docs/dev/w16-s7-p3-migration-commit-consistency-plan.md` | 新增 | 本计划 |
| `docs/dev/w16-s7-p3-migration-commit-consistency-evidence.md` | 新增 | 红绿证据、门禁计数、窗口覆盖表 |
| `docs/dev/w16-s7-p3-migration-commit-consistency-handoff.md` | 新增 | 交接：结论、边界、未决归属 |
| `docs/records/2026-11-14-w16-s7-p3-migration-commit-consistency-工作树手记.md` | 新增 | 手记：卡点、试过什么、谁拍板、建议 |

既有测试/helpers/fixtures、其他产品模块、包/锁、ADR/冻结规格/ARCHITECTURE、旧矩阵、保护资产与 registry、先前材料及管理包均不改。

## 6. 测试设计（`migration-commit-consistency.test.ts`）

夹具沿用既有形状（真实临时目录、真实 `sampleProject` v1 项目、真实 `planProjectMigration`、真实锁上下文）；中断现场一律为**构造中断状态**（按真实落盘形状摆放），不称 OS 进程崩溃实测。

| # | 用例 | 类型 | 要点 |
| --- | --- | --- | --- |
| 1 | G08 主复现：盘面全 next + 审计 applied + 事务 writing → recover | 红例 | 精确核盘面（project/page 字节）、两个记录（txn 状态、审计存在且 applied）、返回值（already-committed）、真实 schema 复核（`readProjectDocument` kind=v2、地址/导航/正文/指纹不变）；红态下旧实现返回 recovered、盘面回 v1、审计仍 applied |
| 2 | 盘面全 next 但审计未落 → recover | 控制例 | 未完成即回滚 + recovered，无审计记录误报；旧实现本就正确 |
| 3a | apply 内「标 committed」首写抛错、重试成功 | 红例 | apply 正常返回 applied；盘面/事务/审计三记录一致 |
| 3b | apply 内「标 committed」每次写都抛错 → apply 抛 transaction 错 → recover 收尾 | 红例 | 不回滚实质完成的内容；recover 补标 committed，终态全一致 |
| 4 | 存量误报现场（审计 applied + 盘面 v1 + 事务 writing）重入 recover | 控制例 | 幂等收尾 + 按 §15 不删除现场；旧实现行为相同 |
| 5 | G08 判 committed 后的幂等与后续编辑保护 | 红例 | 二次 recover 零字节变化（already-committed no-op）；committed 后编辑 project/page，再 recover 编辑保留；资产字节、地址/导航/正文、前后指纹不变 |
| 6 | 全树分列快照：文件、目录、类型、事务/审计记录、项目锁 | 红例 | setup（构造现场）在比较基线之前；含目录哨兵与助手自证（先断言中间态成立再 recover）；恢复后目录集合不变、哨兵存留、锁文件释放、txn=committed、审计 applied |
| 8 | malformed 审计（files 项 null/缺字段/字段类型错）→ 不可信 → 既有未完成恢复 | 回归保护 | 验收返修回归断言：不抛裸 TypeError，recover 返回 recovered、盘面回 v1、审计文件按 §15 保留 |

**局部注入的替身范围（诚实清单）**：仅 3a/3b 两个用例对 `atomic.js` 的 `writeTextAtomic` 做模块级包装（vitest `vi.mock`，全文件生效但默认透传真实实现）；3a/3b 用例内仅对「`.txn/<migrationId>/manifest.json` 上写入 `status: committed` 内容」这一具体写点注入错误（3a 首次、3b 每次），其余读写、plan、apply 主体、recover、schema、锁全部真实执行。其余用例零注入。该层不称零 mock；不引入通用故障框架、不加生产测试钩子。

**继承复跑**：既有 migration.test.ts / migration-recovery.test.ts / Studio migration.test.ts 组合复跑（验证命令第 2 步）覆盖「正常 apply、恢复幂等、failed/recovered 后编辑保护」，不重复新增。

## 7. 同源红绿

- **冻结物**：定稿测试文件 + 真实旧 `migration.ts` 前像（仓外 `preimages/packages__project-io__src__migration.ts`，SHA `64582bfe2c3e70c1…` 与 1987 清单逐字节核对一致）+ 命令。
- **红态**：仓外隔离普通副本（全树复制，含离线 node_modules；48 个 @psb 链接 realpath 全在副本内实核）保持旧 `migration.ts`，运行同一测试文件与命令，记录失败数与失败归因（红例失败信息必须指向 G08 一致性断言，控制例通过）。
- **绿态**：真树（新 `migration.ts`）同源同命令全部通过；真树全程不切回旧源码。
- 测试源若再变化：重建最终红绿并另名保留历史日志。

## 8. 原子步骤

1. 写本计划（已含自检：§4.4 窗口矩阵逐行对过 §2 契约约束）。
2. 写测试文件 `migration-commit-consistency.test.ts`（红态断言 = 绿态期望行为）。
3. 建仓外副本（robocopy 全树），实核副本内 48 链接；副本跑红态，记录 `5 红 / 2 控制绿`（预期，实际以日志为准）。
4. 修 `migration.ts`（§4.3 两处）。
5. 真树跑命令 1（新测试全绿）→ 命令 2（四文件组合）→ 命令 3（lock/atomic 单列）→ 命令 4（scoped prettier + `pnpm check`）→ 命令 5（索引 + docs:check + diff --check）→ 命令 6（终态复核）。
6. 写 evidence / handoff / 手记，ROADMAP §2 一段 + §4.5 S7 一句，跑 `--write-index` 再生 README。
7. 生成八文件精确增量补丁，真树 `git apply --reverse --check`；仓外 `core.autocrlf=false` 普通副本实做逆向 → 对齐 1987 继承 → 正向 → 对齐终态，三表全空后封存回执。

## 9. 验证命令（串行，日志另名保留）

环境：Node 24.11.1、pnpm 12.14.0、`CODEBUDDY_SAFE_DELETE_ENABLED=0`、PATH 前置 `E:/software/develop/envs/nodejs-24.11.1`。

1. `pnpm exec vitest run tests/unit/project-io/migration-commit-consistency.test.ts --reporter=verbose`
2. `pnpm exec vitest run tests/unit/project-io/migration-commit-consistency.test.ts tests/unit/project-io/migration.test.ts tests/unit/project-io/migration-recovery.test.ts tests/unit/studio/server/migration.test.ts --reporter=verbose`
3. `pnpm exec vitest run tests/unit/project-io/lock.test.ts tests/unit/project-io/atomic.test.ts --reporter=verbose`（单列）
4. scoped prettier（仅允许域）→ `pnpm check`
5. `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check`
6. 终态复核：全视图/继承白名单、693 保护面、48 链接、package/lock、HEAD/分支/暂存区/无协调锁

计数从基线 221 文件 / 3220 passed + 1 skipped 按实际日志对账，不预填。不与全量单测并行跑 docs 扫描。首败 stderr 与 EXIT 另名保留。

## 10. 逻辑提交切片（本轮不提交）

1. 测试红态（独立可复跑）。
2. `migration.ts` 修复（依赖切片 1 的红态证据）。
3. 文档四份 + ROADMAP 两段 + README 索引。

## 11. 验收清单

- [ ] 开工闸门 16 项全过（已过，见 gate-check 日志）
- [ ] 前像三文件与 1987 清单逐字节一致（已过）
- [ ] 红态：仓外副本同命令红例失败、控制例通过，归因 G08
- [ ] 绿态：真树命令 1～3 全绿；命令 4 `pnpm check` 精确对账；命令 5 全 0
- [ ] 公共面零变化：`migration.ts` 导出、状态值、JSON 形状、错误 reason 不变（diff 佐证）
- [ ] 保护面 693 文件聚合 SHA 不变；写域仅八文件
- [ ] 回滚补丁三表全空往返
- [ ] 报告齐全，不自行关闭 G08/G01/S7/W16
