---
title: W16 S7 P3 G05/G06/G07 迁移事实核对主对话独立验收
summary: R1事实边界再返修通过源码复核，R2绑定防线与R3互斥补丁独立重放成立；仅接受事实核对片，迁移策略和整体阶段仍开放
status: living
updated: 2026-11-16
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-migration-recovery-verification-plan.md
  - docs/dev/w16-s7-p3-migration-recovery-verification-matrix.json
  - docs/dev/w16-s7-p3-migration-recovery-verification-evidence.md
  - docs/dev/w16-s7-p3-migration-recovery-verification-handoff.md
---

# G05/G06/G07 迁移事实核对 · 主对话独立验收

## 1. 结论与身份

2026-11-16，本片及 R1–R3、R1-followup 事实边界再返修通过主对话独立验收。只接受28条事实、3项最小待决差额及其证据防线，不关闭 G05/G06/G07 整体、G14/G09 整体、G01、S7 或 W16，不放行生产。产品源码、测试、包锁、冻结契约和旧矩阵未因本片改变。

原树 E:/project/code/Photography/w16-s7-p3-migration-recovery-verification，分支 feat/w16-s7-p3-migration-recovery-verification，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。未提交、合并、推送，暂存区空，根无开发协调锁。

本轮管理证据在仓外 C:/Users/fzp/AppData/Local/Temp/w16-g050607-master-r1-final-acceptance-20261116/。执行证据在独立的 w16-g050607-r1-followup-exec-20261116/ 目录；更早执行证据、管理反证和本轮管理实跑分层保留，不互相替代。

## 2. R1 事实边界复核

管理上轮15个源码快照与当前文件逐 bytes/SHA 及行片段全部匹配，记录于 05-r1-source-verification.json。复核当前矩阵 T-G06-01/03/04/06、minimalGaps.Q06 和现行摘要：

- 主动暂存与最终提交分层：提交助手先 add 点名路径或输入侧路径，随后普通 git commit，不隔离已有 index。不主动 add migrations 审计，不能推出审计绝不随此前已暂存内容进入提交。
- content/link 按具体命令的点名文件分列；不能仅因文件位于 content/ 就推断被提交。recordInputs 的主动输入范围是 project.json 文件和 content/、templates/ 目录。
- 助手存在与入口可达性分层：SUPPORTED_SCHEMA_VERSION=1，content/link/publish 在静态合法 v2 盘面先被版本门拒绝。build 在旧版本门前检查 isBlockProject，板块分支成功后才可达 recordInputs；不据静态接线保证任意迁移项目或生产资产构建成功。
- 精确位置补充：packages/skill-cli/src/commands/block-build.ts:383 的 recordInputs 在本次 withWriteLock 调用返回并通过结果检查后。执行报告的“锁内提交”措辞不作为验收事实，当前仓内矩阵按成功后调用描述。
- 迁移链本身零 Git 操作、Studio recordSaved 不提交均仅在各自范围内成立；不再宣称全产品唯一自动提交是 init，也不把后续命令概括成迁移完整历史保证。

以上为源码静态调用链复核；本轮未新做 Git 提交实验、真实构建或发布实验，不把静态可达当作实际成功。

## 3. R2 与 R3 独立复验

R2：管理另行重放仓外22号绑定校验器，干净对照27主题/28条目/3差额通过。七个负向模式分别失败：删 T-G06-01 恰1条、删 T-G05-08 恰1条、删 T-G07-05 恰2条，缺主题、引用有效的伪主题、两类坏引用均按预期归因。管理追加三项仅内存探针：去 commands.ts 来源、去 block-source.ts 来源、去 SUPPORTED_SCHEMA_VERSION 锚词，均命中相应绑定。详见 04-validator-independent-replay.json。校验器不能自动证明自然语言语义，R1另经源码审阅。

R3：当前七文件与执行冻结回执一致；仓内不记补丁自身指纹，不封存后回填。A/B字节、SHA、头数与改动块数匹配，真树仅 reverse-check，均 EXIT 0。管理另建普通演练仓，显式 core.autocrlf=false/core.eol=lf：

| 补丁 | bytes / 文件头 / hunk | 独立全视图实际往返 |
| --- | --- | --- |
| A 仅撤本轮返修 | 51746 / 6 / 15 | 返修终态2012 → 本轮管理前像2012 → 返修终态2012 |
| B 撤整片 | 179057 / 7 / 9 | 返修终态2012 → 原继承2007 → 返修终态2012 |

每步 missing/different/extra 三表全空；A逆向后B逆向预检、B逆向后A逆向预检均精确 EXIT 1，互斥、不累计应用。详细指纹及命令在 06-patch-checks.json、07-independent-roundtrips.json，不嵌补丁自身SHA于仓内。

## 4. 管理独立串行门禁

Node v24.11.1 / pnpm 12.14.0 / CODEBUDDY_SAFE_DELETE_ENABLED=0。

| 日志 | EXIT | 实际结果 |
| --- | --- | --- |
| 02-six-files.log | 0 | 原六文件原组合40 passed，未替换组合 |
| 03-pnpm-check.log | 0 | 226文件3261 passed + 1 skipped；0 errors / 3既有warnings |
| 08-json-syntax.log | 0 | JSON语法有效 |
| 09-scoped-prettier.log | 0 | 原七文件只读检查 |
| 10-write-index.log | 0 | 候选态README前后逐字节幂等 |
| 11-docs-check.log | 0 | 10/10规则 |
| 12-diff-check.log | 0 | 无空白错误 |

全量计数与本片前226文件3261通过+1跳过一致，不新增或删减用例。40例包含规划、应用、恢复和控制，不是40个独立崩溃实验。原始首败保留，不把后续绿色倒推为历史从未失败。

## 5. 独立终态与管理增量

管理落盘前 candidate-manifest.json 记录2012文件，与本轮开工视图逐 bytes/SHA 三表全空；对本轮管理前像2012和原继承2007，七文件白名单外均零漂移。status 原字节66144 B/1252项与开工及本轮管理包相等；状态集合不代替逐文件指纹。

四保护树从真实磁盘独立遍历：693文件、6678906 B，按路径码元排序拼内容SHA再SHA256，聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。48个 @psb 链接 realpath 全在本树；package.json/pnpm-lock.yaml与继承相等。详见 14-candidate-final-audit.json。

本验收记录、ROADMAP的管理结论与官方README索引属于候选冻结之后的管理增量，不改执行方五份新增材料。候选冻结与管理终态清单分别保存；执行A/B补丁只对执行冻结态验证过，不声称可直接用于含管理增量的终态。管理增量的命令、差分及终态指纹另存同目录，不向仓内回填结果或自指哈希。

## 6. 下一步决策门（建议，非裁决）

本次已确认队列止于事实核对。任何恢复入口、冲突界面、自动提交或 preimage 搬家实现均须先处理 Q05/Q06/Q07，不能因本片验收通过直接准备实现树；本轮未新建工作树或执行对话。

| 待决项 | 建议先核定的方向 | 替代与影响 |
| --- | --- | --- |
| Q05 恢复材料位置 | 合并裁决位置、是否随Git搬迁及正文隐私分级；未改冻结规格前不搬文件 | 保持 .txn 必须解释跨机材料缺失并按需ADR；按冻结规格纳入 migrations 则正文进入历史，先做隐私评估。跨机恢复仍unknown |
| Q06 迁移历史 | 单独明确迁移是否属于保存、记录主体与时机，不能依赖后续build顺带提交 | 自动记录需先明确已有暂存隔离与完整范围；手动记录则必须明示未提交窗口，不能声称已入历史 |
| Q07 恢复入口 | 先确认显式触发和第三种编辑冲突保护，再设计最小入口 | 保持库能力则需明确用户不可触达；打开时自动恢复会固化覆盖语义，本片不授权 |

以上仅将三项既有差额组织成下一决策输入，不新增政策许可，不把全部其他独立工作都称作阻断。Q01/Q03/Q04/Q08、PR-01/02、P4、B-02、兼容退场及关闭权保持原归属；S1～S7严格收口仍3/7，不代表全项目或工时完成率。

## 7. 未验证边界

未新增 apply/recover、跨机、OS崩溃、故障或竞态实验；未跑E2E/桌面/视觉/打包/性能/字体下载/资产生成/真实网络发布。既有构造中断现场的真实恢复、源码事实与本轮门禁分层，不称真实断电测试。第三种编辑覆盖仅为当前行为记录，未获策略批准。
