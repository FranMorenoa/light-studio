---
title: W16 S7 P3 迁移 preimage 持久化、专属 Git 历史与显式恢复
summary: 实现 AAAA 决策（Q05/Q06/Q07）：preimage 落 migrations/<id>/preimage 并随用户项目 Git 历史保留、迁移成功后自动生成不夹带既有暂存的专属提交、Studio 只读检测与显式确认恢复、第三种编辑覆盖前全量阻断；并登记诊断 code migration.edit_conflict
status: accepted
date: 2026-11-16
deciders: 站长（AAAA 产品裁决）、工程（实现决策）
sources:
  - docs/ROADMAP.md
  - docs/specs/project-layout.md
  - docs/specs/diagnostics.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-migration-recovery-closure-stage-brief.md
  - docs/dev/w16-s7-p3-migration-recovery-closure-plan.md
---

# ADR-0079：W16 S7 P3 迁移 preimage 持久化、专属 Git 历史与显式恢复

## 0. 状态与编号

本 ADR 实现用户 AAAA 授权的四项产品决策（Q05-A / Q06-A / Q07 入口-A / Q07 冲突-A），闭合前片事实核对矩阵 G05（preimage 位置）、G06（迁移无 Git 记录）、G07（恢复零产品入口）。主干 `ef29e08581c124ae2ff48f40c2bfced289c624a0` 的 ADR 末号是 0078、D 末号是 D-228；本 ADR 取 0079，登记 D-229。

本 ADR 不改变冻结规格的结论——project-layout §15 已要求 `migrations/<id>/preimage/` 进 Git、迁移以「Git 记录」收尾、失败/中断不删除现场；本 ADR 把实现方式（preimageBase 兼容字段、隔离 index 专属提交、Git 已记录的权威判定、第三种编辑全量预检）与一条新诊断 code 登记为权威。

## 1. D-229：迁移持久化、专属历史与显式恢复语义

**结论：**

1. **preimage 落点（Q05-A）**：迁移 apply 把受影响文件的真实前像写到 `migrations/<migrationId>/preimage/`（project.json + 受影响页面正文/元数据；不含照片字节，不复制无关文件）。事务 manifest 新增可选字段 `preimageBase`：`'migrations'` 为新格式；字段缺省按旧语义从 `.txn/<id>/` 下相对路径读——存量旧现场（preimage 在 `.txn/<id>/preimage/`）的恢复与重试语义不变，不借兼容开放混合盘面写入。
2. **专属迁移提交（Q06-A）**：迁移审计落盘（既有 G08 提交点）后，工具在产品锁内自动生成一次专属 Git 提交：隔离 index（`GIT_INDEX_FILE` 指向 `.txn/<id>/git-index`）下 `read-tree HEAD → add -- <迁移路径> → write-tree → commit-tree -p HEAD → update-ref HEAD <new> <old>`（CAS）。用户既有暂存全程不被读写、不被夹带、不被清掉；同路径冲突在提交前以只读 status 预检拒绝并列出路径；不读写全局/本地 Git 配置，身份缺失走明确失败语义。提交信息遵守 skill-commands §7（不含时间戳/UUID），migrationId 经提交树内的 `migrations/<id>/manifest.json` 绑定。
3. **历史状态三分（Q06-A）**：盘面完成、审计完成、Git 已记录是三层独立裁决，不合并成单一 committed 标志。「Git 已记录」的权威判定是仓库历史本身——存在树中 `migrations/<id>/manifest.json` 与盘面审计文件逐字节一致的提交；`.txn/<id>/git-result.json` 只是缓存展示。历史记录失败（无仓库、暂存冲突、身份缺失、HEAD 外移等）不得假报完整成功：apply/recover 结果如实分层（`history: recorded | pending | unavailable`），保留现场，提供明确重试途径；重试幂等的语义是 HEAD 历史恰含一个本迁移提交（CAS 失败产生的孤儿提交对象不在任何分支历史，不算重复提交）。
4. **显式恢复入口（Q07-A）**：库层新增只读 `inspectProjectMigrations`（零写入、零锁、不创建目录、不解锁），Studio 新增只读检测路由与显式确认恢复路由；恢复/重试在产品锁内二次校验后才动盘。`open` / `state` / 检查入口不改盘属性不变，不默认自动恢复。
5. **第三种编辑阻断（Q07-A）**：恢复覆盖前对事务清单全部目标文件做指纹预检——当前指纹必须是 source（回滚目标）或 next（G08 已迁移形态）；既非 source 也非 next 的第三种编辑触发 `edit-conflict`，收集**全部**冲突文件后整体阻断，零写入、现场保留、列出冲突清单。G08 的「审计 + 逐文件指纹 + 盘面全 next」裁决与「审计未落按未完成回滚」语义保持不变；本轮不做逐项覆盖选择界面或冲突比较编辑器。

**否决的备选**：复用 `gitCommit`（先 add 后普通 commit）冒充隔离——会把用户全部既有暂存一并提交；事务写 `.txn` 后成功再复制 preimage 到 `migrations/`——复制失败窗口会把已提交的迁移变成新的待收尾状态；逐文件边检边覆盖——正是「前面已回滚、后面才发现冲突」的禁止形态。

## 2. 诊断 code 登记（diagnostics.md §12 闸门）

| code | severity | params | target | 层级 |
| --- | --- | --- | --- | --- |
| `migration.edit_conflict` | error | `migrationId: string`, `actualSha256: string` | `project` / 冲突文件相对路径（页面文件为 `page` / 页面 id） | 迁移保存级 |

规则层只输出 `{ code, severity, params, target }`，不拼成品句子；冲突文件集合经信封 `value` 结构化承载。历史记录失败不新增诊断 code（属操作状态，经 `history` 字段如实承载）。

## 3. 下游影响与最小同步

| 文件 | 变化 |
| --- | --- |
| `docs/specs/diagnostics.md` | §6 表登记 `migration.edit_conflict`；§12 状态行更新 |
| `docs/architecture/studio-http.md` | §3 新增 `/api/migration/inspect`、`/api/migration/recover` 两行 |
| `docs/ARCHITECTURE.md` | §2 追加 D-229；§13 轮次记录 |
| `docs/ROADMAP.md` | §2 / §4.5 进度 |
| `packages/project-io`、`packages/git-service`、`apps/studio` | 按 [实施计划](../dev/w16-s7-p3-migration-recovery-closure-plan.md) §4 白名单实现 |

## 4. 边界

- 跨机器恢复不在本轮承诺：`migrations/<id>/preimage/` 随用户项目 Git 历史保留，但克隆/跨机恢复场景仍记 unknown，归属后续阶段。
- 开发仓库不提交、不合并、不推送；产品 Git 提交只发生在临时用户项目夹具内。
- 兼容退场、Q08 混合版本修复、全局保存自动提交、P4 归属不变。
