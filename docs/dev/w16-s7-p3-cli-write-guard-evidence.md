---
title: W16 S7 P3「CLI 源文件写入口只读防护」证据与边界
summary: W03/W04 七动作十五分支的真实入口守卫、两对同源红绿、27 例受控迁移、计数对账、三层证据分列与未实跑项
status: draft
date: 2026-11-12
---

# W16 S7 P3「CLI 源文件写入口只读防护」证据与边界

本片是 G01 审计矩阵 W03 / W04 的**实现偏差修复**，不是待重新裁决的豁免问题。政策依据
ADR-0078 / D-227、`data-model.md` §11.3-5 与 `skill-commands.md:483` 前半：v1 项目维持只读，
升级 v2 必须显式确认；后半点名的 `check/build` 不构成 content / link 写入豁免。依据见
[计划](w16-s7-p3-cli-write-guard-plan.md) 与 [G01 审计交接](w16-s7-p3-g01-write-surface-audit-handoff.md)。
审计矩阵（`w16-s7-p3-g01-write-surface-audit-matrix.json`）是历史事实，本片零改写。

## 1. 交付物与逐文件职责

| 文件 | 性质 | 职责 | 前像 → 终态 SHA-256 |
| --- | --- | --- | --- |
| `packages/skill-cli/src/commands/content-shared.ts` | 产品（改） | 新增共享门 `cliSourceWriteGate(root)`；复用既有 `preconditionError` / `ioFailureOf` | `89bb46b1…` → `69ff5d37…` |
| `packages/skill-cli/src/commands/content.ts` | 产品（改） | 4 个 `withWriteLock` 回调首步接门：`runWorkCreate` / `runTrashCommand` / `runCollectionCreate` / `runHideOrRestore` | `bd788ba1…` → `772bbddc…` |
| `packages/skill-cli/src/commands/link.ts` | 产品（改） | `runLinkSet` 锁内首步接门，早于 `loadLayers` 与四 mode 分派 | `9992ef0c…` → `dfc1c622…` |
| `tests/unit/skill-cli/cli-source-write-guard.test.ts` | 新增测试 | 真实 `main(argv, deps)` 入口 50 例，零产品模块 mock | 无前像 → `76e2137a…` |
| `tests/unit/skill-cli/cli-source-write-algorithm.test.ts` | 新增测试 | 受控算法 31 例（27 迁入 + 4 受控层自身证据） | 无前像 → `e6d27784…` |
| `tests/unit/skill-cli/content-commands.test.ts` | 既有测试（迁移） | 16 个写动作 `it` 迁出，保留 13 例只读 / 解析层 / 锁外检查 | `3649f0b1…` → `e4a75cd6…` |
| `tests/unit/skill-cli/link-set.test.ts` | 既有测试（迁移） | 11 个写动作 `it` 迁出，保留 1 例 `usage` | `1b68f2b0…` → `6a0ec36b…` |
| `tests/unit/skill-cli/lock-matrix.test.ts` | 既有测试（夹具准备） | 4 处准备阶段改本地直写 `content/collections.json`，锁断言零改动 | `76fa9b42…` → `0397dee4…` |
| `docs/dev/w16-s7-p3-cli-write-guard-plan.md` | 新增文档 | 计划先行、§6.5.1 首败例外记录 | 无前像 |
| `docs/dev/w16-s7-p3-cli-write-guard-evidence.md` | 新增文档 | 本文 | 无前像（不嵌自身 SHA） |
| `docs/dev/w16-s7-p3-cli-write-guard-handoff.md` | 新增文档 | 交接、边界、开放项、回滚 | 无前像 |
| `docs/records/2026-11-12-w16-s7-p3-cli-write-guard-工作树手记.md` | 新增文档 | 阻断与待拍板项（AGENTS.md §8） | 无前像 |
| `docs/ROADMAP.md` | 既有文档（最小同步） | 仅 §2 插一段本片事实、§4.5 末句最小改写 | `05f0404d…` → 索引脚本前定稿 |
| `docs/README.md` | 既有文档（生成） | 仅由 `node scripts/check-agent-docs.mjs --write-index` 重生成 | `84edcf0c…` → 脚本产物 |

仓外证据目录：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-cli-write-guard-work-20261112/`；
主对话交接目录：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-cli-write-guard-handoff-20261112/`。
所有将改文件的真前像与 SHA 存于仓外 `preimages/`，回执为 `preimages-receipt.json`
（8 份既有文件前像 + 6 份新增文件声明无前像，全部 `crlf=false`）。

## 2. 开工核验与继承

| 项 | 实测 |
| --- | --- |
| 工作树 / 分支 / HEAD | `E:/project/code/Photography/w16-s7-p3-cli-write-guard` / `feat/w16-s7-p3-cli-write-guard` / `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| 完整继承清单 | `accepted-source-manifest.json` 1948 文件逐文件 bytes + SHA 复算，`mismatch=0` |
| 原字节状态 | `status --porcelain -z -uall` 61871 B / SHA `5739e07256bd81e014f1abb5e0695b44015d0e7e3f2fbcd8fa01d1f5216bab9f` / 1183 状态项，与主对话 `accepted-source-status.z` 逐字节相同 |
| 保护面四树 | 693 文件 / 6678906 B，按完整相对路径原字符串排序拼接各文件 SHA hex 再 SHA-256 = `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` |
| 工具链 | Node 24.11.1、pnpm 12.14.0、TypeScript 6.0.3、Vitest 5.0.5；`pnpm install --frozen-lockfile` 由主对话完成，本片不新增依赖 |
| 开工基线 `pnpm check` | 首跑 EXIT 1（宿主 safe-delete shim 拦截产品 `.lock` 释放，日志 `open-baseline-pnpm-check.log` 保留）；按既有做法置 `CODEBUDDY_SAFE_DELETE_ENABLED=0` 复核 EXIT 0，214 文件 3127 passed + 1 skipped（`open-baseline-pnpm-check-retry.log`） |
| 开工 `docs:check` | 首跑 EXIT 1：`tests/.tmp/migration-recovery/**/.txn/preimage` 残留相对链接；确认继承清单中 `tests/.tmp` 条目为 0 且 `.gitignore` 忽略该目录后，整体移出到仓外 `leftover-migration-recovery-open-baseline/`，复核 EXIT 0（10/10 规则），状态仍为 61871 B / 同 SHA |

两个环境型干扰（MSYS PATH 必须写 `/e/software/develop/envs/nodejs-24.11.1:$PATH`；
`CODEBUDDY_SAFE_DELETE_ENABLED=0` 只关宿主 shim、不改产品）均已如实记入日志，首败不覆盖、不改写为通过。

## 3. 产品实现（三文件、五调用点、15 分支）

共用门形状（唯一新增机制，与模板片 `templateWriteVersionGate` 同款裁定）：

```ts
export async function cliSourceWriteGate(root: string): Promise<CliFailure | null> {
  let document: Awaited<ReturnType<typeof readProjectDocument>>;
  try {
    document = await readProjectDocument(root);
  } catch (error) {
    return ioFailureOf(error);
  }
  if (!document.ok || document.value.kind !== 'v2') {
    return preconditionError('invalid-state', PROJECT_FILE_NAME);
  }
  return null;
}
```

- 门的落点是 **`withWriteLock` 回调的首个业务步骤**，不提前到取锁前；`locked` 优先级、
  原参数、项目根判定、锁外读取、版本上限、业务预检查顺序一律保留。
- v1 / 过高版本 / 读不出有效文档 → `precondition / invalid-state / path: project.json`，退出码 2；
  读盘抛错 → 既有 `ioFailureOf` → `env / io-error`，退出码 4。
- 未新增 `errorKind` / `reason` / 诊断 code / 公共包导出；未改 schema、锁、写盘、Git 与回收区。
- 5 个调用点覆盖 7 动作 15 写子分支：`content work create`（single / series）、
  `content work delete`、`content collection create`、`content collection delete`、
  `content hide`（work / collection / page）、`content restore`（work / collection / page）、
  `link set`（work / collection / nav / page）。
- 删除两动作在锁外还有 `runTrashCommand` 的 `isBlockProject` v2 引用预检查，
  hide / restore 的 page 首页与不存在检查也在锁外；link 的 `versionGate` 在取锁前。
  这些既有顺序零改动，守卫测试逐动作实测其首命中层。

**合法 v2 与未来版本不因此获得真实 CLI 写权限**：二者仍在既有上游
`versionGate`（`SUPPORTED_SCHEMA_VERSION = 1`）被拒为 `version / 6`；
`resolveWritePermission` 的 `purpose='project'` 上限属静态代码依据，本片不改它。

## 4. 同源红绿（两对，旧日志不覆盖）

冻结命令（仓外 `red-command.txt`，SHA `3cb939b8…`）：

```bash
PATH="/e/software/develop/envs/nodejs-24.11.1:$PATH" CODEBUDDY_SAFE_DELETE_ENABLED=0 pnpm exec vitest run tests/unit/skill-cli/cli-source-write-guard.test.ts --reporter=verbose
```

| 对 | 测试源 SHA | 红（旧产品前像） | 绿（新产品） | 回执 |
| --- | --- | --- | --- | --- |
| 第一对 | `0882eac0…`（35452 B / 50 例） | `red-final.log` EXIT 1，29 failed / 21 passed | `green-final.log` EXIT 0，50 passed | `red-green-freeze.json` / `red-green-receipt.mjs` |
| **第二对（终态权威）** | `76e2137a…`（50 例） | `red-final2.log` EXIT 1，29 failed / 21 passed | `green-final2.log` EXIT 0，50 passed | `red-green-freeze2.json` / `red-green-receipt2.json` |

**为何重建**：定稿后 `pnpm lint` / `format:check` 要求守卫测试源做纯风格修复
（`prefer-promise-reject-errors` 与 prettier 排版），同名测试源 SHA 变化。按纪律
「同名测试源变了必须重建同源红绿」，用**同一冻结命令、同一 `helpers.ts`
（`d7421d01…`）、同一 6 份 minimal 夹具**在旧产品前像上重跑红、再恢复产品实现跑绿；
旧 `red-final.log` / `green-final.log` / `red-green-freeze.json` 一律保留，不拼接中间版红与终版绿。

- 红态实测：三份产品文件 SHA 全部等于开工前像（`89bb46b1…` / `bd788ba1…` / `9992ef0c…`）。
- 绿态恢复后：三份产品文件 SHA 全部等于实现副本（`69ff5d37…` / `772bbddc…` / `dfc1c622…`）。
- 终版 29 个首败断言**互斥归因为「缺门」**：26 例数值不等断言
  （21 例 `0 → 2` 合法 v1 拒写 + 5 例 `0 → 4` 坏 JSON 转 `env/io-error`）、
  2 例 `5 → 4`（旧产品 `internal` 转 `env/io-error`）、
  1 例 `not-found → invalid-state`；零夹具失败、零断言缺陷、零继承后果类失败。
- 中间版日志 `red-01.log`（27 failed / 22 passed，源 `c46b2895…`）、
  `probe-full-current.log`、`probe-final-shape.log` 等仅作历史，不与终版绿拼接。

## 5. 三层证据（分列，不混称）

**① 真实入口守卫（零产品模块 mock）**——`cli-source-write-guard.test.ts` 50 例：

- 只注入 `makeDeps` 的时钟 / `newId` / stdout；`newId` 用计数器直接观察，不从「无 `value.id`」反推零调用。
- 15 条合法 v1 写请求在旧产品上先经 `probe-15cases.log` 逐条确认能进入真实写分支
  （14 条 `ok:true`，`work delete` 因页面引用改删不被引用的 spare work 后亦达写分支），
  故新门后的 `2` 不是 usage / not-found / 业务诊断抢先。
- 三层零副作用：文件路径集合、逐文件原始字节、目录集合；产品 `.lock` 的正常临时取放
  单独记录并等释放后比快照，**不称「从未创建任何文件」**。
- 真实临时 Git 基线：夹具准备完成后 `git init` + 一次基线提交，拒写后查 HEAD、
  `.git/index` 字节、`status --porcelain -uall`、提交数与日志；只读查询带 `--no-optional-locks`。
- 三相连续：同一 root、同一保存的 argv / deps；自置产品锁 → `locked`；释放自置锁 →
  v1 新门带 `path:'project.json'` 拒；外部显式准备合法 v2 → 重发仍由上游 `version/6` 拒。
  **明确不是并发竞态实测**。
- 未起独立 OS 进程，只观察 `main(argv, deps)` 返回值与 `emit()` 信封；
  退出码由 `EXIT_BY_ERROR_KIND` 精确断言，不冒称「观测到 OS 进程退出」。

**② 受控算法（授权边界内局部 mock）**——`cli-source-write-algorithm.test.ts` 31 例：

- 四类、且仅四类模块级替身：CLI `versionGate` 旧上限层、`withWriteLock` 层、
  `loadLayers` / `loadLayersTolerant` 版本适配、link nav 必需的旧 `readProject` 适配；
  三处 `vi.mock` 均 `importOriginal()` 展开保留其余真实导出。
- 真实新门、业务 / schema、写盘、Git / 回收区 / manifest 一律不 mock；
  loader 替身每次经 `actual.loadContentTolerant(root)` + `actual.loadAssetFiles(...)` 动态真实读盘
  （连续操作用例验证），项目元数据复用预备期真实 v1 读取结果。
- 27 例原业务断言逐条保留：`content-commands` 16（work create 4 / work delete 3 /
  collection create 2 / collection delete 3 / hide-restore 4）、`link-set` 11
  （work 1 / collection 4 / nav 3 / page 3）。
- 4 例受控层自身证据：动态真实读盘 1、v1 对照锚 2（同四类替身之下真实新门仍在、
  门先于 loader、盘面零变化）、合法 v2 `readProjectDocument` 返回 `kind=v2` 直接依据 1。
- **降版声明**：`link set --nav` 正向在受控合法 v2 盘面上经真实门放行后，产品既有
  `writeProject` 是 v1-only 写手，会把 `project.json` 写回 `schemaVersion: 1`；
  用例显式断言该落盘结果，仅记录受控环境旧算法行为，不批准 v2 降版、不改生产写手。
- 该文件**不证明真实 v2 / CLI 写权限已开放**，不裁决 Q03 / P-A / G09 / Q08。

**③ 静态依据（代码链 / 表推导，不冒称实测）**：

- `EXIT_BY_ERROR_KIND` 表推导 `precondition → 2`、`env → 4`、`version → 6`、
  `locked → 3`、`diagnostics → 1`；`failure()` 默认 `diagnostics: []`。
- `versionGate(root)` 只读 `readSchemaVersion`，仅拒 `schemaVersion > 1`；
  `readSchemaVersion` 在 `JSON.parse` 失败时返回 `null`，故坏 `project.json` 能穿过锁外检查，
  由新门 `readProjectDocument` 抛 `ProjectFileError` → `ioFailureOf` → `env/4`。
- `isProjectRoot` 只看 `project.json` 是否存在；`withWriteLock` 的
  `purpose='project'` 上限与 `--wait` 只轮询不改 mtime，均为代码链结论。
- 未来 `schemaVersion=3` 与合法 v2 在旧产品上的逐动作首命中层由
  `probe-actions.log` 实测，但「锁层对 v2 的拒绝」本身未在本片做真实锁层实测。

## 6. 迁移与计数对账

**迁移前首败**（`migration-first-fail.log` / `migration-first-fail-plain.log`）：
3 文件 / 61 例，31 failed / 30 passed。逐例归因 `content-commands` 16、
`link-set` 11、`lock-matrix` 4（全部是准备阶段经 `content collection create` 被拒的连锁）。
主对话独立复跑两组迁移测试为 **27 failed、14 passed**，与本地 31 − 4 = 27、
两文件原 41 例 − 27 = 14 完全对账；例外流程按计划 §6.5.1 记录。

| 阶段 | 文件 / 例数 | EXIT |
| --- | --- | --- |
| 受控算法单文件（首跑） | 1 failed / 30 passed (31) | 1（v1 对照锚准备误用被门的 CLI 写动作） |
| 受控算法单文件（修复后） | 31 passed (31) | 0 |
| 两迁移文件 + `lock-matrix.test.ts` 定向组合 | 34 passed (34) = 13 + 1 + 20 | 0 |
| `tests/unit/skill-cli` 全目录（两轮） | 24 文件 / 285 passed (285) | 0 |
| `pnpm exec tsc -p tsconfig.json` | 0 error | 0 |
| `pnpm lint` | 0 error / 3 既有 warning | 0 |
| `pnpm format:check` | 全仓格式一致 | 0 |
| `pnpm check`（含 skills / commands / typecheck / lint / deps / format / test） | 216 文件 3181 passed + 1 skipped | 0 |

**计数对账**：基线 214 文件 / 3127 passed + 1 skipped。
终态 `+50`（真实入口守卫）`+31`（受控算法）`−27`（两文件迁出）= `+54`，
即 3127 + 54 = **3181**，文件 214 + 2 = **216**，skipped 仍为 1。
CLI 全目录 285 例的净变化同为 +54（基线 231 例 / 22 文件）。
`lock-matrix.test.ts` 的 4 处只算夹具准备调整，不增加也不减少测试声明数。

## 7. 命令与 EXIT 清单（真实输出派生）

| # | 命令（统一 `PATH` 前缀 + `CODEBUDDY_SAFE_DELETE_ENABLED=0`） | EXIT | 输出 |
| --- | --- | --- | --- |
| 1 | 冻结命令（守卫单文件，旧产品） | 1 | 29 failed / 21 passed (50) |
| 2 | 冻结命令（守卫单文件，新产品） | 0 | 50 passed (50) |
| 3 | `vitest run cli-source-write-algorithm.test.ts` | 0 | 31 passed (31) |
| 4 | `vitest run content-commands.test.ts link-set.test.ts lock-matrix.test.ts` | 0 | 34 passed (34) |
| 5 | `vitest run tests/unit/skill-cli` | 0 | 24 文件 / 285 passed |
| 6 | `pnpm check` | 0 | 216 文件 / 3181 passed + 1 skipped |
| 7 | `node scripts/check-agent-docs.mjs --write-index` | 见封存回执 | `docs/README.md` 机械重生成 |
| 8 | `pnpm docs:check` | 见封存回执 | 10 条规则 |
| 9 | `git diff --check` | 见封存回执 | 0 |
| 10 | 定稿后最终态门禁复跑 | 见封存回执 | 与 #3–#9 同口径 |

第 7–10 项与保护面复核、精确回滚双向验证在文档 / 索引定稿后执行，
结果以仓外封存回执与最终交卷报告为准；本表不预填未实跑的 EXIT。

## 8. 继承与保护面

- 完整继承清单 1948 文件逐文件复算：本片允许差异恰为写域白名单
  （3 产品文件 + `content-commands.test.ts` + `link-set.test.ts` + `lock-matrix.test.ts` +
  `ROADMAP.md` + `README.md`），其余一律等于前像。
- 四树 693 文件 / 6678906 B / 聚合 `e63840ce…` 开工与收尾各复核一次；
  `package.json`、`pnpm-lock.yaml`、Studio content / import / template、
  `black-gold/family.json`、compatibility `02981946…`、provenance `db49cb6f…` 保持。
- `black-gold` 仍 `quarantined` / 0 blocks / 0 compositions / 0 fonts；
  根部未创建、等待、续期或释放开发协调锁。
- 写域外 `.workbuddy/memory/2026-11-12.md`（2605 B，
  SHA `68d7bcefcb305768ad9a8afe8274b7eefd9cd57bcf58044436061bc17f8a53b0`）
  按用户要求先 `cp -p` 仓外备份、记录 SHA，再 `mv` 原件到仓外留存；
  三份 SHA 实测相等，未 `rm`、未覆盖、未改写一字，工作树内不留该条目，
  可恢复且**不计入精确回滚补丁**（仓外 `out-of-scope-workbuddy-memory/disposition-receipt.json`）。

## 9. 边界、未实跑项与开放事项

- 未运行 E2E、桌面、视觉、构建打包、性能、字体下载、导出发布或生成任务；
  未消耗真实额度、未新增依赖、未提交 / 合并 / 推送、未新建工作树 / 分支 / 聊天、
  未调用子代理、未运行禁用任务。
- 本片只交卷，由用户带回主对话独立验收；**不宣布 G01 / S7 / W16 关闭或生产放行**。
- 仍开放：P-A（v1 发布默认行为）、Q03（v2 权限与导入）、G09 / Q08（混合版本读取与
  修复策略）、Q01（兼容窗口与退场）、P4（来源 / 许可 / 生产准入）、B-02（性能基准机）
  及主对话交接回执中的其余事项。
- 受控算法测试、静态依据与锁外优先级均不构成「真实 v2 CLI 写权限已开放」的证据；
  坏 JSON 的 `env/4` 是新门读盘抛错后的既有映射，不是新增诊断契约。
