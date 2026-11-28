---
title: W16 S7 P3 G05/G06/G07 迁移持久化与恢复边界事实核对——交接
summary: 只交候选：三组事实核对结论、最小待决差额到 Q05/Q06/Q07 的映射、归-attribution 保持、主对话验收入口；不裁任何 Q 项、不关闭任何整体、不放行生产
status: draft
date: 2026-11-16
sources:
  - docs/dev/w16-s7-p3-migration-recovery-verification-plan.md
  - docs/dev/w16-s7-p3-migration-recovery-verification-matrix.json
  - docs/dev/w16-s7-p3-migration-recovery-verification-evidence.md
---

# W16 S7 P3 G05/G06/G07 迁移持久化与恢复边界事实核对——交接

## 1. 交的是什么

本片是**事实核对片**：一次合并核对迁移持久化（G05）、迁移历史（G06）、恢复边界（G07）三件事，产出矩阵（28 条事实条目 + 3 条最小待决差额映射）与证据回执。零产品源码改动、零新增/修改测试、零 helpers/fixtures/脚本改动；写域恰七文件（两处既有文件只做 ROADMAP §2/§4.5 最小同步与 README 官方索引）。

**只交候选，不自行宣布验收通过。**不关闭 G05/G06/G07 整体、G14 整体、G09 整体、G01、S7、W16；不裁 Q05/Q06/Q07/Q08 或 PR-01/02；不放行生产；P4/B-02/兼容退场及来源许可等原归属不变。

## 2. 一页结论

1. **G05 持久化**：apply 的真实 preimage 在 `.txn/<migrationId>/preimage/`（project.json + content/pages/*.md 原文，原子写）；事务记录 `.txn/<id>/manifest.json`（prepared→writing→committed/failed/recovered，files 逐文件路径+双指纹+preimage 路径）；审计 `migrations/<id>/manifest.json`（applied + files + summary），审计落盘即提交点。文件集不含 assets/——照片字节零复制（直接依据=事务清单构造）。`.gitignore` 由 psb init 生成，忽略 `.txn/` 等 7 项，`migrations/` 不忽略。迁移文件**可能含用户正文与页面元数据**（页文件原文），`project.json` 部分是站点元数据；审计/事务 JSON 只有路径+指纹+计数。跨机/克隆恢复**未实测，记 unknown**。
2. **G06 历史（R1-followup 分层口径）**：**迁移链本身**（project-io plan/apply/recover 与 Studio plan/apply/UI）**零 Git 操作**——不 import git-service；Studio 服务对 git-service 的唯一使用是只读 gitLog（timeline），Studio 保存 recordSaved 不产生 commit。「迁移已落盘」=是；「审计存在」=是；「进入 Git 历史」按「助手存在」与「命令可达」分层：①用户/外部手动 commit（含把审计先暂存再提交）；②content/link 的 commitChanges 虽存在，但合法 v2 盘面先被版本门拒绝（SUPPORTED_SCHEMA_VERSION=1）——迁移后项目上不可达，且点名路径逐命令各异（work create=[作品,collections.json]、link set page=[指定页]，不是整个 content/）；③publish 同样被版本门拒绝、无板块分派；④build 单列双分支：legacy 走版本门（仅 v1），板块分支在版本门前分派（schemaVersion=2 且 styleFamily 存在→runBlockBuild→成功后 block-build.ts:383 recordInputs，输入侧=project.json+content/+templates/ 目录级 add，可覆盖已迁移 project.json 与页面）。**add/commit 分层**：助手不主动 add migrations 审计；但最终 `git commit --quiet --file -` 对已有暂存无隔离（git-service/commands.ts:160-169）——已暂存的审计或其他文件可能随满足条件的提交链一起进入；故不能声称必定提交全部迁移文件或审计，也不能声称审计绝不进入提交，不能声称所有 v2 build 被版本门拒绝，也不能据静态接线宣布任意迁移项目或生产资产构建成功。规格层「保存=一次 commit」（C-03/C-04）与 Studio 保存实现（只 bump revision）的差距、迁移要不要并入该模型，归 Q06 裁决。
3. **G07 恢复**：`recoverProjectMigration` 仅库导出，**零产品入口**（无路由/无 CLI/无 UI/open 与 watch 不触发）。五状态分支：committed→already-committed（no-op）；recovered/failed→no-op 保护后续编辑；prepared/writing→G08 三条件裁决（审计 applied+指纹一致+盘面全 next→补标 committed；否则回滚）。第三种编辑（盘面被改）当前会被 v1 preimage 覆盖——**实现事实，非批准的冲突策略**。证据三分：静态观察=本片行号核对；构造状态真实恢复=既有测试中用文件操作构造中断现场后真实调 recover 的用例（migration-recovery 与 commit-consistency 两文件合计 21 个用例，含规划/应用/控制，非 21 个独立崩溃恢复实验）；OS 崩溃实测=不存在。
4. **G08 修复已正确纳入**：复跑八例全过；「一切 writing 无条件回滚」的旧说法不再成立，旧矩阵若如此描述即为过时（旧矩阵零改，本矩阵承接）。

## 3. 最小待决差额（映射原 Q 项，均非裁决）

| Q 项 | 旧矩阵行（已重核） | 现有权威能否直接处理 | 缺什么证据 | 建议方向（非裁决） |
| --- | --- | --- | --- | --- |
| Q05 preimage 位置 | 1653 | 不能——冻结规格 §15 与设计/实现口径相反，须 ADR | ①preimage 逐字段隐私/体积评估；②跨机/克隆恢复实测 | 把「位置+搬迁+隐私分级」合并一次架构裁决 |
| Q06 迁移 Git 记录 | 1660 | 不能——规格顺序含「Git 记录」但迁移链零 Git；须架构/产品裁决 | 无实跑缺口，缺的是裁决（迁移算不算一次保存、由谁何时 commit；CLI 提交助手中 content/link/publish 对合法 v2 先被版本门拒绝，build 板块分支可达 recordInputs，Studio 保存侧未接线） | 与 Q05 的 ADR 一并裁决；Studio 保存链路 commit 接线另片，不被迁移倒逼 |
| Q07 恢复触发 | 1667 | 不能——实现现状与旧矩阵一致（仅库能力），缺产品/交互裁决 | ①用户场景；②冲突选择界面语义；③recover 自身失败的兜底；④open 是否提示存量现场 | 先产品裁决触发方式与冲突界面再最小实现；裁决前不给 open 加自动恢复 |

详细字段（whatAuthoritySays / missingEvidence / impact / suggestion / alternative / nonBinding）见矩阵 `minimalGaps`。

## 4. 归-attribution（全部保持，无一改变）

- Q05：架构裁决（改冻结规格须开 ADR）
- Q06：架构/产品裁决
- Q07：产品裁决 + 交互设计
- Q08 混合版本修复：原归属不变（本片只在 T-G07-12 记录 plan 阶段拒绝现状）
- PR-01/PR-02 发布分派：原归属不变
- P4 / B-02 / 兼容窗口与退场：原归属不变
- G01 / S7 / W16 / 生产门禁：不变

## 5. 验收入口（主对话）

**本件为 R1–R3 返修后候选**（2026-11-16 管理验收退回三条 finding 后的最小返修；返修范围仅原七文件写域，产品/测试/旧矩阵/包锁零改动）。

1. 返修实跑回执：evidence §7（R1 反证锚点亲核含 711/701 行号出入记录、R2 绑定式校验器八模式、R3 去自指）。
2. 开工核对与复跑回执：evidence §1-§2（仓外日志可复核）。
3. 矩阵完整性：返修校验器干净对照 + 三删变异逐个精确失败 + 原四负向保留（伪主题用有效引用隔离单一缺陷），首败另名保留（evidence §3/§7）。
4. 事实抽查入口：矩阵每条 source 的 file+lines+anchor 可直接定位（校验器已核锚点命中）。
5. 门禁：原六文件原组合 40 passed、`pnpm check`（226/3261+1 基线精确不变、3 既有 warnings 分列）、`docs:check` 10/10、`git diff --check`、官方索引幂等——回执见 evidence §7。
6. 回滚：A（仅撤返修，基准=管理 2012 真前像）/ B（撤整片，基准=继承 2007）两套互斥补丁，真树只各 reverse-check，仓外 `core.autocrlf=false` 实验仓双向验证三表全空——结果只记仓外回执（见 evidence §8 的位置约定）。

## 6. 给下一片的边界

本片不留下任何「隐性许可」：G07 的第三种编辑覆盖是当前实现事实的记录，不是对新策略的放行；Q06 的「保存=commit 实现差距」是既有缺口的事实记录，不构成「应立即接线」的主张。任何后续实现动作（恢复入口、冲突界面、自动提交、preimage 搬家）都须先走各自的裁决与 ADR。
