---
title: W16 S7 P3 显式迁移与恢复最小闭环——工作树手记
summary: 单树三里程碑实现批的边界阻断、取舍与待拍板记录；候选交付，未提交、待主对话独立验收
status: living
updated: 2026-11-16
sources:
  - docs/ROADMAP.md
  - docs/adr/0079-w16-s7-p3-migration-preimage-history-recovery.md
  - docs/dev/w16-s7-p3-migration-recovery-closure-plan.md
---

# 2026-11-16 w16-s7-p3-migration-recovery-closure 工作树手记

## 1. 本轮做了什么

按用户 AAAA 授权在单工作树完成三里程碑（A 设计/ADR、B 库层、C Studio）：

- **Q05-A**：迁移 apply 的 preimage 改落 `migrations/<id>/preimage/`（project.json + 受影响页面，不含照片字节）；事务 manifest 新增可选 `preimageBase: 'migrations'`，缺省按旧语义读 `.txn/<id>/`（存量现场兼容，不开放混合盘面写入）。
- **Q06-A**：审计落盘（G08 提交点）后，经 `MigrationHistoryAdapter` 注入的 git 能力自动生成专属迁移提交。git-service 新增 `gitCommitPathsIsolated`（隔离 index：read-tree → add → write-tree → commit-tree → update-ref CAS → 自验证 → 真实 index 对齐迁移路径）与 `gitFindRecordedCommit`（「Git 已记录」的权威判定）；历史失败（无仓库/暂存同路径冲突/身份缺失/HEAD 外移/盘面已离开迁移后版本）一律如实 `pending` 分层，不假报完整成功，重试幂等（HEAD 历史恰一个迁移提交）。
- **Q07-A**：`inspectProjectMigrations`（零写入/零锁/零目录创建）+ Studio `/api/migration/inspect`、`/api/migration/recover`（`confirm: true` 必须、产品锁内二次校验）+ 设置页恢复入口（检测→检查→确认恢复/重试历史）。第三种编辑在覆盖前对事务清单**全量**预检，收集全部冲突后整体阻断（零写入），结构化信封 `migration.edit_conflict` + 冲突集合。

## 2. 关键取舍（自检记录）

1. **包边界**：project-io 与 git-service 同层（都只到 L0），不能互相依赖也不能改包清单——git 能力经 `MigrationHistoryAdapter` 接口注入，实现在 apps/studio（`createMigrationHistoryAdapter`），CLI 无迁移命令故无需接线。
2. **隔离提交后用户 index**：隔离 index 提交成功后，用户真实 `.git/index` 会对迁移路径出现「幻影删除」（真实 index 不知道新 HEAD）——提交成功后对迁移路径做一次 `update-index --add` 对齐（只动迁移路径，用户其他暂存不动；同路径冲突已在提交前预检拒绝）。
3. **盘面守卫**：已 applied 迁移的历史补记前先核对盘面仍全 next——用户迁移后的新编辑**绝不夹带**进专属提交；此时如实 `pending / disk-changed`（用户自行提交自己的编辑，`migrations/` 审计保留可手动纳管）。
4. **recover 两入口**：`recoverProjectMigration`（纯事务收尾，G08 既有语义 + 第三种编辑预检）与 `recoverMigrationWithHistory`（完整语义：事务缺失但审计可信也可达历史重试）。G08 的「审计 + 逐文件指纹 + 盘面全 next」裁决与「审计未落按未完成回滚」语义零变化。
5. **「恢复后编辑保护」与历史补记的关系**：committed 后的新编辑不阻断 recover（G08 既有），但会阻止历史补记（disk-changed）——两条语义互不侵犯。

## 3. 边界阻断与登记成本（留给后续轮）

1. **端口段**：本机 git worktree 已登记 17 棵链接树，`tests/ports.ts` 的保留段（4520-4559 × 3 块）容不下；e2e 需 `PSB_TEST_PORT_BASE=<段基址>` 显式错开（本轮用 4620）。这是环境事实，不改代码。
2. **诊断登记镜像共四处**：diagnostics.md §6.12、core-schema CODE_TABLE、checks DiagnosticParamsMap + 段联合、validation VALIDATION_CODES + DiagnosticSegment 联合 + i18n 两语言文案 + 两处计数测试（61→62）。任何后续加 code 都要走同一条链。
3. **`.txn/<id>/git-index` 与 `git-result.json`**：前者是二进制临时 index、后者是缓存展示，都在 gitignored 的 `.txn/`；「Git 已记录」权威判定永远是仓库历史本身（`gitFindRecordedCommit`），缓存不可信时以查 Git 为准。

## 4. 验证与证据（真实实跑）

| 命令 | 结果 | 日志（封存目录） |
| --- | --- | --- |
| 原六文件原组合 | 6 文件 45 通过，EXIT=0（基线 40） | logs/21-six-files-final.log |
| 相邻 git-service/lock/atomic + G09/G14 | 9 文件 101 通过，EXIT=0 | logs/22-adjacent-regression.log |
| `pnpm check` 全量 | 228 文件 3284 通过 + 1 跳过（基线 226/3261+1），lint 0 errors / 3 既有 warnings，EXIT=0 | logs/28-pnpm-check-r5.log |
| Studio 生产构建 | EXIT=0 | logs/29-studio-build.log |
| 隔离浏览器界面实跑 | `PSB_TEST_PORT_BASE=4620 pnpm exec playwright test tests/e2e/migration-recovery-ui.spec.ts` 1 passed，EXIT=0 | logs/20-e2e-ui-r6.log |

红绿与注入的诚实清单：新用例先红后绿（git-service 隔离提交 4 红→修复→9 绿；migration-history 3 红→修夹具→7 绿）；仅「HEAD 外移」一例按 G08 先例在 run.js 包装层做一次性受控注入（默认透传真实实现），其余全部真实子进程/真实盘面。各轮首败日志按编号保留于封存目录 `logs/`。

## 5. 残余归属（不自行关闭）

- 跨机/克隆恢复仍记 unknown；本轮不承诺。
- Q08 混合版本修复、P4、兼容退场、真实网络发布、字体/资产、生产准入：归属不变。
- G05/G06/G07 整体、G14/G09 整体、G01、S7、W16：不由本片关闭；本片只交候选，验收权在主对话。
