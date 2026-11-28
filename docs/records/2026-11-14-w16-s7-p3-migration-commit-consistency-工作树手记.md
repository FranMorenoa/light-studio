# 2026-11-14 W16 S7 P3 G08 迁移提交窗口一致性——工作树手记

工作树：`w16-s7-p3-migration-commit-consistency`；分支：`feat/w16-s7-p3-migration-commit-consistency`；基线 HEAD `ef29e08`（1987 继承，未提交）。本轮八文件写域、仓外脚本/日志/前像/副本均不进仓。

## 1. 卡点与试过什么

### 1.1 「删除审计」路线被冻结规格否决（关键卡点）

最初考虑的修复之一是「recover 回滚分支删除 migrations/<id>/manifest.json 以消除 applied 误报」。`docs/specs/project-layout.md` §15（冻结，ADR-0061）明写「成功后保留摘要，**失败/中断不删除现场**」——该路线越域，放弃。转而采用盘面指纹裁决：审计已落 + 盘面全 next 才判完成，审计未落即未完成，误报在新实现下不再产生；存量误报现场保留（§15）并如实归档为已知边界。

### 1.2 「补写审计」路线被持久化格式锁死

「盘面全 next + 审计未落」窗口若判完成需要补写审计，但审计 manifest 需要 `summary`（pageCount/moduleCount/legacyBodyCount/legacyLayoutCount），事务 manifest 不含且本轮不得改持久化格式——补写不可行。因此「审计未落 = 未完成 = 回滚」是在既有契约内的唯一一致选择（回滚后盘面 v1、无审计记录，用户可重新 plan/apply，无任何误报）。

### 1.3 测试源两轮 lint/type 返修与红绿重建

`vi.mock` 工厂内 `importOriginal<typeof import('...')>()` 先触发 `@typescript-eslint/consistent-type-imports`（首败 `green-4-check.log`），去掉类型注解后又触发 `tsc` TS18046/TS2698（`actual` 推断为 unknown，`green-4-check-r2.log`）。终稿用顶层 `import type * as atomicModule` + `importOriginal<typeof atomicModule>()`，两规则同时满足。按执行令每次测试源变化都重建红绿：red-final.log（首轮）→ red-final-r2.log → red-final-r3.log，三轮均 5 红 / 2 控制绿，旧日志全部另名保留。

### 1.4 仓外副本的 junction 复制

pnpm 的 node_modules 含 1418 个 junction（含 48 个 @psb 工作区链接，全部相对 target）。robocopy `/XJ` 排除 junction 点复制全树（22339 文件 / 307.98 MB / 失败 0），再按扫描清单逐个 `fs.symlinkSync(target, link, 'junction')` 重建，realpath 实核 1418/1418 全在副本内。教训：`execFileSync` 会把 robocopy 的成功退出码（1）当异常抛出，需捕获后继续。

### 1.5 migration.ts 在 git 里是未跟踪文件

继承树相对 HEAD（`ef29e08`）有大量未提交成果，`migration.ts` 本身就是继承树里的新文件（`git status` 为 `??`，HEAD 中不存在）。因此「公共面零变化」与回滚补丁都不能用 `git diff`（相对 HEAD）表达，改用前像文件 `git diff --no-index` 对比；回滚补丁按「前像 vs 终态」逐文件生成（见 §2）。

### 1.6 验收退回与 malformed 审计返修（2026-11-15）

主对话独立验收退回：G08 行为与全链门禁全过，但**独立坏审计探针失败**——把 `migrations/<id>/manifest.json` 的 `files[0]` 改为 null 后，`auditFilesMatchTxn` 直接读 `auditFile.relativePath` 抛裸 `TypeError: Cannot read properties of null`，未按「不可信审计」走既有恢复。返修（最小）：

1. `readAppliedAuditManifest` 加逐项结构校验（私有 `isWellFormedMigrationFileRecord`：四字段必须都是 string），任何畸形项 → 整份审计返回 null → recover 走既有未完成迁移恢复（回滚 + recovered），不抛错；校验入口唯一（`readAppliedAuditManifest` 是 `auditFilesMatchTxn` 唯一的生产数据源），不加重复防御。
2. 既有测试文件加回归断言用例 8（空值/缺字段/类型错三段现场），断言 recover 返回 recovered、盘面回 v1、txn recovered、审计按 §15 保留。该用例在旧实现下也过（旧实现 recover 不读审计），属回归保护/控制性质，不改变红态归因口径。
3. 测试源变化触发两次类型返修（`unknown[]` spread 的 TS2698 → mutate 参数改 `Array<Record<string, unknown>>`），红绿各重建一轮（`red-final-r4.log` / `red-final-r5.log` 均 5 红 / 3 控制绿）。

另一次环境教训：Temp 目录的 `red-replica` 副本 node_modules 被 Temp 环境外部清理（vite 静态文件缺失致 vitest 启动失败），副本迁至仓外 `E:/project/code/Photography/w16-g08-replica/`（非 Temp）重建（1418 junction 实核全在副本内），旧副本目录保留未删。

## 2. 需要谁拍板

**本轮无新增待拍板事项。** 修复完全落在既有契约内（提交点 = 审计 manifest 落盘；恢复判定 = 审计指纹一致 + 盘面指纹全等）。存量误报现场（旧实现遗留，如有）的清查与修正、恢复入口与冲突策略，归属 G07/Q07，需架构/产品裁决——本轮只如实归档，不代裁。

## 3. 建议方案（给后续切片）

1. 若将来需要清理存量误报现场（审计 applied + 盘面 v1），应作为恢复产品能力的一部分（G07/Q07 裁决后），在用户可见的入口里提供「审计记录与盘面不符」的显式提示，而不是恢复逻辑静默改写。
2. 事务 manifest 若将来需要携带 summary（支持「盘面全 next + 审计未落」判完成），须先开 ADR 改持久化格式——当前格式下该窗口只能按未完成回滚，语义一致但会让一次几乎成功的迁移重来。
3. `pnpm check` 的 lint 对测试文件同样生效：vitest 的 `importOriginal` 泛型要用顶层 `import type` 提供模块类型，不要用 `typeof import()` 内联注解（两轮返修的根因）。

## 4. 本轮工程事实备查

- G08 实测复现（旧实现）：`OBSERVE recover=recovered diskProjectV2=false diskPageV2=false txn=recovered audit=applied`（仓外 red-observe2.log；探针仅放副本，跑完即删，不进真树）。
- 红绿：仓外副本（1418 junction 全 realpath 在副本内、48 @psb 单列 48/48）红态 5 红 / 2 控制绿 ×3 轮（7 例）→ 返修后 5 红 / 3 控制绿 ×2 轮（8 例）；真树修复后同源同命令 8/8。
- 门禁：命令 2 四文件 27/27；命令 3 lock+atomic 39/39；`pnpm check` 222 文件 3228 passed + 1 skipped（+1 文件 +8 例对账，以 green-4-check-r5.log 实测为准）。
- 修复差异：`migration.ts` 累计 +118 行 / 0 删（前像 `git diff --no-index`），导出/接口/类型声明行零变化。
