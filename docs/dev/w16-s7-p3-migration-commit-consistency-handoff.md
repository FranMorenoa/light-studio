---
title: W16 S7 P3 G08 迁移提交窗口一致性——交接
summary: G08 实测成立并已做契约内最小修复；候选待主对话独立验收；不自行关闭 G08/G01/S7/W16、不放行生产
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-migration-commit-consistency-plan.md
  - docs/dev/w16-s7-p3-migration-commit-consistency-evidence.md
  - docs/records/2026-11-14-w16-s7-p3-migration-commit-consistency-工作树手记.md
---

# W16 S7 P3 G08 迁移提交窗口一致性——交接

## 1. 一句话结论

G08 已从旧审计推断升级为**实测成立**（构造中断状态 + 真实恢复：旧实现回滚到 v1 而审计仍 applied），并在既有迁移契约内完成**最小一致性修复**（恢复提交判定以审计记录 + 真实盘面指纹裁决；apply 在审计落盘后不再回滚）；**验收返修已闭合 malformed 审计边界**（审计 files 项为 null/缺字段/字段类型错 → 整份审计视为不可信 → 既有未完成迁移恢复，不抛裸 TypeError）。同源红绿 5 红 / 3 控制绿 → 8/8 绿，全量门禁复跑零回归。**候选交付，待主对话独立验收；不自行关闭 G08/G01/S7/W16，不放行生产。**

## 2. 修复内容（两处私有实现，累计 +118 行 / 0 删）

1. **`applyProjectMigration`**（`packages/project-io/src/migration.ts`）：新增 `auditWritten` 跟踪。审计 manifest 落盘 = 迁移实质完成；此后错误不再回滚（回滚会制造「盘面 v1 + 审计 applied」的 G08 误报），改为重试事务 committed 标记——重试成功正常返回 applied，重试失败抛 transaction 错误并保留现场（审计 applied + 盘面 v2 + 事务 writing），交给 recover 收尾。审计未落时的既有回滚语义不变。
2. **`recoverProjectMigration`**：prepared/writing 分支先做盘面裁决——审计记录存在且与事务记录逐文件指纹一致、且盘面逐文件指纹全等迁移后版本时，补标 committed 返回 already-committed（不回滚）；其余一律按既有未完成处理（回滚 + recovered），不删除任何现场（冻结规格 §15）。
3. **验收返修（malformed 边界）**：`readAppliedAuditManifest` 增加逐项结构校验（`isWellFormedMigrationFileRecord`）——审计 `files` 里任何一项为 null/缺失字段/字段类型错误，整份审计视为不可信（返回 null），recover 走既有未完成迁移恢复路径，不再让 `auditFilesMatchTxn` 抛出裸 TypeError。

**公共面零变化**：无新导出、无新状态值（committed/recovered/failed/prepared/writing 原样）、无新持久化格式、无新错误 reason；recover 返回值复用既有 `'already-committed'`。不是调换两行：提交判定由两个显式依据裁决（审计指纹一致 + 盘面指纹全等），审计未落或不可信时即使盘面全 next 也判未完成。

## 3. 验收要点（供主对话独立复跑）

1. 命令 1：`pnpm exec vitest run tests/unit/project-io/migration-commit-consistency.test.ts --reporter=verbose` → 8/8。
2. 命令 2：四文件组合（新测试 + migration.test + migration-recovery.test + tests/unit/studio/server/migration.test.ts）→ 27/27。
3. 命令 3：lock + atomic 单列 → 39/39。
4. `pnpm check`：222 文件 / 3228 passed + 1 skipped（基线 221/3220+1，+1 文件 +8 例精确对账）。
5. 红态复跑需仓外隔离副本（构造方法见 evidence §3.2；副本现址 `E:/project/code/Photography/w16-g08-replica/`；真实旧 migration.ts 前像在仓外 preimages，SHA `64582bfe2c3e70c1…`）。

## 4. 边界与未决归属（本轮未触碰）

- G07/Q07：恢复入口（仅库函数）、恢复覆盖崩溃后新编辑的冲突策略——未决如旧；本轮既有的「writing 一律按未完成回滚」行为对「盘面被编辑过」的场景未改变。
- G05/Q05：preimage 归属 .txn（gitignored）与冻结规格 migrations/<id>/preimage 的三方口径——未动。
- G06/Q06：迁移成功不产生 Git 记录——未动。
- P3 兼容窗口与退场、PR-01/02、Q01/Q03/Q04/Q08、P4、B-02——未动。
- **已知存量边界**：旧实现遗留的「审计 applied + 盘面 v1」误报现场（如有）不在本轮清理；新实现不再产生该形态。存量现场清查与修正归属恢复入口与冲突政策（G07/Q07），需架构裁决。

## 5. 本轮无新增待拍板事项

实现完全落在既有契约（ADR-0061 D-201、data-model §11.3、project-layout §15、ADR-0078 D-227、矩阵 G08 建议）之内：无需新增持久化协议/状态、未改冻结规格、未删除应保留现场、未引入产品政策。若主对话验收发现差额，以「最小复现 + 具体差额 + 建议」形式带回。

## 6. 材料索引

| 材料 | 位置 |
| --- | --- |
| 计划 | `docs/dev/w16-s7-p3-migration-commit-consistency-plan.md` |
| 证据 | `docs/dev/w16-s7-p3-migration-commit-consistency-evidence.md` |
| 手记 | `docs/records/2026-11-14-w16-s7-p3-migration-commit-consistency-工作树手记.md` |
| ROADMAP | §2 新段、§4.5 S7 一句 |
| 红绿与门禁日志、前像、副本脚本、补丁与回执 | 仓外 `C:/Users/fzp/AppData/Local/Temp/w16-g08-exec/`（logs/ preimages/ red-replica/ scripts/ patch/ roundtrip/），回执路径见 evidence §8 |
