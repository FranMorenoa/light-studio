---
title: W16 S7 P3 G08 迁移提交窗口一致性——证据
summary: G08 从推断到实测的复现证据、同源红绿指纹与命令、门禁计数对账、失败窗口覆盖与证据层级
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-migration-commit-consistency-plan.md
  - tests/unit/project-io/migration-commit-consistency.test.ts
  - packages/project-io/src/migration.ts
---

# W16 S7 P3 G08 迁移提交窗口一致性——证据

## 1. 现场与继承核验

开工闸门 16 项全过（日志 `gate-check.log`，仓外）：

| 项 | 期望 | 实测 |
| --- | --- | --- |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0` | 一致 |
| 分支 | `feat/w16-s7-p3-migration-commit-consistency` | 一致 |
| 暂存区 | 空 | 空 |
| status 原字节 | 64542 B / 1227 项 / SHA `cb7f47b0…` | 一致 |
| 1987 清单 | 逐 bytes/SHA | 1987/1987 匹配，missing/bytesDiff/shaDiff 全 0 |
| 保护面 | 693 文件 / 6678906 B / 聚合 `e63840ce…` | 一致 |
| package.json / pnpm-lock.yaml | 在清单内 | 2180 B / 185812 B，清单 SHA 一致 |
| 48 个 @psb 链接 | realpath 全在本树 | 48/48 |
| 开发协调锁 | 无 | 无 |

三份将改文件的继承前像逐字节对上清单：`migration.ts` 16164 B / `64582bfe2c3e70c1…`、`ROADMAP.md` 536692 B / `0e265684a37d10d3…`、`README.md` 75702 B / `8222365f14850fd1…`（仓外 `preimages/`，以真实盘面保存，不以 HEAD 冒充）。

## 2. G08 从推断到实测

### 2.1 读码确认（行号为本树现状）

- `migration.ts:465-482`（修复前）：成功路径写序为「pages → project.json → 审计 manifest（applied）→ 事务标 committed」，审计写盘与事务标记之间是真实窗口。
- `migration.ts:501-522`（修复前）：`recoverProjectMigration` 对 `prepared`/`writing` 无条件 `restorePreimage` 回滚并标 `recovered`，不看盘面版本、不看审计记录。
- 审计与事务 manifest 的 `files` 是同一数组；审计写盘在全部迁移后文件写盘之后（锁内）。

### 2.2 实测复现（构造中断状态 / 真实恢复）

仓外隔离副本内以真实 `planProjectMigration` 真实形状构造「盘面全 next + 审计 applied + 事务 writing」，调真实旧实现 `recoverProjectMigration`（观察探针 `g08-observe.test.ts`，仅放副本、跑完即删、不进真树）：

```
OBSERVE recover=recovered diskProjectV2=false diskPageV2=false txn=recovered audit=applied
```

旧实现回滚到 v1 且审计记录仍声称 applied——**G08 从 `inference` 升级为实测成立**（日志 `red-observe2.log`）。

## 3. 同源红绿

### 3.1 冻结物

- 定稿测试：`tests/unit/project-io/migration-commit-consistency.test.ts`（7 例）。
- 真实旧 `migration.ts` 前像：仓外 `preimages/packages__project-io__src__migration.ts`，SHA `64582bfe2c3e70c1…` 与 1987 清单逐字节一致。
- 命令：`pnpm exec vitest run tests/unit/project-io/migration-commit-consistency.test.ts --reporter=verbose`（Node 24.11.1 / pnpm 12.14.0 / `CODEBUDDY_SAFE_DELETE_ENABLED=0`）。

### 3.2 红态（仓外隔离副本，旧 migration.ts）

副本为全树 robocopy 普通副本（`/XJ` 排除 junction、排除 `.git`，22339 文件 / 307.98 MB / 失败 0），1418 个 junction 按扫描清单原样重建，realpath 实核 **1418/1418 全在副本内**（含 dependency-isolation 的 48 个 @psb 链接，单列核对 48/48 通过）。副本 `migration.ts` 显式回退为继承前像，SHA 前缀 `64582bfe2c3e70c1` 与继承原版一致。副本目录先后两处：首轮 `Temp/w16-g08-exec/red-replica/`（r1～r3 轮红绿）；因其 node_modules 被 Temp 环境外部清理（vite 静态文件缺失致 vitest 启动失败）而迁至仓外 `E:/project/code/Photography/w16-g08-replica/`（r4 起红绿，非 Temp 目录；旧副本目录保留未删）。

红态运行结果（终轮 `red-final-r5.log`，8 例）：r1～r3 轮为 7 例 **5 红 / 2 控制绿**；返修轮（r4/r5，新增 malformed 审计回归断言）为 8 例 **5 红 / 3 控制绿**：

| 用例 | 归因 | 结果 | 首败断言 |
| --- | --- | --- | --- |
| 1 G08 主复现 | G08 一致性 | 红 | `expected 'recovered' to deeply equal 'already-committed'` |
| 2 审计未落回滚（控制） | — | 绿 | — |
| 3a 标记首败重试成功 | G08 一致性 | 红 | `injected commit-marker write failure`（旧实现不重试直接抛出） |
| 3b 标记持续败→recover 收尾 | G08 一致性 | 红 | 盘面被回滚成 v1 文本（`expected '{"schemaVersion":1,"site":…' to be '{…v2…}'`） |
| 4 存量误报现场（控制） | — | 绿 | — |
| 5 判 committed 后幂等与编辑保护 | G08 一致性 | 红 | `expected 'recovered' to be 'already-committed'` |
| 6 全树分列快照 | G08 一致性 | 红 | `expected 'recovered' to be 'already-committed'` |
| 8 malformed 审计（空值/缺字段/类型错） | 回归保护（控制） | 绿 | —（旧实现 recover 不读审计，同样不抛错；本用例锁住新实现的边界行为） |

红例全部归因 G08 提交窗口一致性，控制例与回归保护例通过。真树全程未切回旧源码。

### 3.3 测试源定稿后重建红绿

测试源共变化三轮，每轮均按令重建红绿并另名保留历史：

1. lint 修复（删除 `vi.mock` 工厂 `typeof import()` 注解）：红态 `red-final-r2.log` 仍 5 红 / 2 控制绿，绿态 `green-1-r2.log` 7/7；首轮 `red-final.log`、`red-observe.log` 另名保留。
2. typecheck 修复（顶层 `import type * as atomicModule`，替代 `importOriginal()` 无类型写法）：红态 `red-final-r3.log` 仍 5 红 / 2 控制绿，绿态 `green-1-r3.log` 7/7；`green-4-check-r2.log`（TS18046/TS2698）另名保留。
3. **验收返修**（malformed 审计回归断言 + mutate 类型标注）：红态 `red-final-r4.log`、`red-final-r5.log` 均 8 例 **5 红 / 3 控制绿**，绿态 `green-1-r5.log` / `green-1-r6.log` 8/8；`green-4-check-r4.log`（TS2698 spread unknown）另名保留。

### 3.4 绿态（真树，修复后 migration.ts）

修复后真树同源同命令：**8/8 通过**（终轮 `green-1-r6.log`）。四文件组合复跑（新测试 + migration.test + migration-recovery.test + Studio migration.test）：**4 文件 27 例全过**（`green-2-r4.log`）——既有恢复语义（mid-write 恢复、幂等、failed/recovered/committed 后编辑保护、A-UNIT-01～07）零回归。lock + atomic 单列：**39 例全过**（`green-3-r4.log`）。

## 4. 门禁计数对账

| 门禁 | 结果 | 对账 |
| --- | --- | --- |
| 命令 1 新测试 | 8/8 通过（EXIT 0，`green-1-r6.log`） | 本片新增 8 例（7 例 G08 窗口 + 1 例 malformed 回归） |
| 命令 2 四文件组合 | 27/27 通过（EXIT 0，`green-2-r4.log`） | 8 新 + 19 既有 |
| 命令 3 lock+atomic | 39/39 通过（EXIT 0，`green-3-r4.log`） | 单列 |
| `pnpm check` | 222 文件 / 3228 passed + 1 skipped（EXIT 0，`green-4-check-r5.log`） | 基线 221 文件 / 3220 passed + 1 skipped：+1 文件（新测试文件）+8 例，精确对账 |
| 首败 | `green-4-check.log`（lint）、`green-4-check-r2.log`（TS18046/2698）、`green-4-check-r4.log`（TS2698 spread unknown）均另名保留 | 修复后重建红绿，未追造历史 |
| scoped prettier | 仅允许域 2 产品/测试文件 + 3 新文档 + 手记（EXIT 0） | 未跑全仓 format |

注：check 计数以 `green-4-check-r5.log` 为准；本轮不与全量单测并行跑 docs 扫描。

## 5. 失败窗口覆盖表（修复后实测归属）

| 窗口 | 用例 | 修复后行为 |
| --- | --- | --- |
| prepared/writing、审计未落（盘面全 next） | 用例 2（继承既有语义） | 回滚 + recovered，无审计误报 |
| prepared/writing、盘面部分写 | 既有 A-UNIT-01 / mid-write 用例组合复跑 | 回滚 + recovered（既有） |
| **G08 主窗口：审计已落、事务 writing、盘面全 next** | 用例 1 | 补标 committed，返回 already-committed，不回滚 |
| apply 内审计落盘后、committed 标记首写抛错（重试成功） | 用例 3a | 返回 applied，三记录一致 |
| apply 内审计落盘后、committed 标记持续抛错 | 用例 3b | 抛 transaction 错误（不回滚），recover 补标 committed 收尾 |
| **malformed 审计：files 项为 null / 缺字段 / 字段类型错** | 用例 8（验收返修回归断言） | `readAppliedAuditManifest` 逐项结构校验 → 整份审计视为不可信 → 走既有未完成迁移恢复（回滚 + recovered），不抛裸 TypeError；审计文件按 §15 保留 |
| recover 回滚后、标 recovered 前中断（重入） | 用例 4（构造存量现场） | 重入回滚幂等 + recovered；审计按 §15 不删除现场 |
| committed/recovered/failed 幂等与后续编辑保护 | 既有 A-UNIT-02/03/04/05/07 + 用例 5 | 零变化（组合复跑全绿） |
| 存量误报现场（旧实现遗留） | 用例 4（控制） | 按未完成回滚 + recovered，审计保留；误报留存为已知存量边界，清理归属 G07/Q07 恢复入口与冲突政策 |

## 6. 证据层级与替身范围

- **实测（真实盘面/真实锁/真实 schema）**：命令 1～3 全部用例的盘面字节、目录集合、事务/审计记录、锁文件状态、`readProjectDocument`/`readPageDocument` 真实解析。
- **构造中断状态 / 真实恢复**：G08 窗口、存量误报现场按 apply 真实落盘形状摆放（含事务前像），不称 OS 进程崩溃实测。
- **局部注入（仅 3a/3b）**：vitest `vi.mock` 对 `atomic.js` 做模块级包装，默认透传真实实现；仅对「`.txn/<id>/manifest.json` 上写入 committed 状态」写点注入错误（3a 首次、3b 每次）。其余读写、plan、apply 主体、recover、schema、锁全部真实。该层不称零 mock；未证明事项：`writeTextAtomic` 之外的其他系统调用失败形态（如磁盘满、权限错误）未注入。
- **未测边界与归属**：恢复入口与冲突策略（G07/Q07）、preimage 归属（G05/Q05）、迁移 Git 记录（G06/Q06）、兼容窗口与退场（P3 政策）、混合版本修复行为——本轮未触碰，按旧矩阵归属继续开放。

## 7. 写域与保护面

八文件写域：`packages/project-io/src/migration.ts`（验收返修后累计 +118 行/0 删，纯私有实现，导出面/状态值/JSON 形状/错误 reason 零变化——前像对比 `git diff --no-index` 无任何 `export`/`interface`/`type` 行变化；返修增量 = 审计文件项结构校验 `isWellFormedMigrationFileRecord`）、`docs/ROADMAP.md`（§2 一段、§4.5 S7 一句）、`docs/README.md`（仅官方索引脚本生成）、新测试 1 份、计划/证据/交接/手记 4 份。保护面 693 文件聚合 SHA 终态复核不变（`final-verify.log`：非写域 1984 文件零漂移、693 保护面一致、48 链接、package/lock 未动、HEAD/分支/暂存空/无协调锁全过）。

## 8. 回滚补丁与往返

补丁按本轮八文件真实增量生成（修改三文件以继承前像对比，新增五文件以 `/dev/null` 对比，header 统一为仓库相对路径）；真树仅执行 `git apply --reverse --check`（EXIT 0）。仓外 `core.autocrlf=false` 普通副本（robocopy 终态全树 2102 文件快照，排除 `.git`/`node_modules`/junction）**实际逆向**：1987 继承全视图逐 bytes/SHA 相等（missing 0 / different 0）、清单外零新增（extra 0）、本片五处新增全部移除；再**正向应用**：与终态快照逐 bytes/SHA 相等（missing 0 / different 0 / extra 0）。missing/different/extra 三表全空（`roundtrip.log`）。补丁的 bytes/SHA/头数/生成时间与各步 EXIT 只记仓外回执（`patch-stats.json`、回执 JSON），不写入本文档。文档定稿后生成的最终补丁重跑同一往返脚本以终版结果为准；封存后若有任何源或文档改动，另名重封重验，旧回执保留。
