---
title: W16 S7 P3「G09 混合版本读取与迁移拒绝边界」执行交接
summary: 复跑命令与环境、20例逐例索引、五轴与政策边界、八文件写域、仓外材料索引、未决归属与交回主对话事项；Q08保持未决，仅交候选
status: draft
date: 2026-11-15
sources:
  - docs/dev/w16-s7-p3-mixed-version-boundary-plan.md
  - docs/dev/w16-s7-p3-mixed-version-boundary-evidence.md
  - tests/unit/project-io/mixed-version-boundary.test.ts
  - tests/unit/studio/server/mixed-version-boundary.test.ts
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-compatibility-inventory-handoff.md
  - docs/dev/w16-s7-p3-migration-commit-consistency-handoff.md
---

# W16 S7 P3「G09 混合版本读取与迁移拒绝边界」执行交接

本片只补 G09 **当前实现事实**的回归测试与证据，不实现 Q08 修复政策。**仅交候选**，交回主对话独立验收；
不自行宣布验收通过，不关闭 G09 整体 / G01 / S7 / W16，不作生产放行。

## 1. 固定现场

| 项 | 值 |
| --- | --- |
| 工作树 | `E:/project/code/Photography/w16-s7-p3-mixed-version-boundary` |
| 分支 / HEAD | `feat/w16-s7-p3-mixed-version-boundary` / `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| 继承权威 | 管理交接包 `inherited-manifest.json`（1993 文件）+ `inherited-status.z`（64945 B / 1233 项 / SHA `58125c64…`），**不是干净 HEAD** |
| 管理基线 | 222 文件 / 3228 passed + 1 skipped、docs 10/10、diff EXIT 0、48 链接全在本树 |
| 状态 | 未 `git add`、未提交 / 合并 / 推送；暂存空；根无开发协调锁 |

## 2. 复跑命令与环境

环境：Node `v24.11.1`（`E:/software/develop/envs/nodejs-24.11.1/node.exe`）、pnpm `12.14.0`
（`E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js`）、Git `2.55.0.windows.3`；
PATH 前置 Node24 与 Git；`CODEBUDDY_SAFE_DELETE_ENABLED=0`；`PATHEXT` 含 `.COM;.EXE;.BAT;.CMD`。
依赖已准备，不重装。所有命令在含 `package.json` 的工作树根执行，cwd 记为工作树绝对路径。

```text
# ① 两新增定向
node pnpm.js exec vitest run \
  tests/unit/project-io/mixed-version-boundary.test.ts \
  tests/unit/studio/server/mixed-version-boundary.test.ts --reporter=verbose

# ② 原要求六文件组合（全部真实存在）
node pnpm.js exec vitest run \
  tests/unit/project-io/mixed-version-boundary.test.ts \
  tests/unit/studio/server/mixed-version-boundary.test.ts \
  tests/unit/project-io/migration.test.ts \
  tests/unit/project-io/migration-commit-consistency.test.ts \
  tests/unit/studio/server/migration.test.ts \
  tests/unit/studio/server/tolerant-state.test.ts --reporter=verbose

# ③ 仅本片两文件，禁止全仓 format --write
node pnpm.js exec prettier --write \
  tests/unit/project-io/mixed-version-boundary.test.ts \
  tests/unit/studio/server/mixed-version-boundary.test.ts
node pnpm.js check

# ④ 全量结束后串行（禁止文档扫描与 tests/.tmp 清理并行）
node scripts/check-agent-docs.mjs --write-index
node pnpm.js docs:check
git diff --check
```

实跑计数：① 2 文件 / 20 passed；② 6 文件 / 36 passed；`pnpm check` 224 文件 /
3248 passed + 1 skipped（3249），与管理基线精确对账 +2 文件 / +20 用例、skip 保持 1。
测试源经 scoped prettier 变更后，① / ② 与静态自检均另名 `-final` 重跑，不拼接旧通过证据。

## 3. 逐例索引

| 矩阵 | 例 | 入口 |
| --- | --- | --- |
| A v1 项目含合法 v2 页 | L1 / S1 | 真实库 `readProjectDocument` / `readPageDocuments`；Studio `POST /api/open` + `GET /api/state` |
| B v2 项目含合法 v1 页 | S2 | Studio v2 分支逐页按 frontmatter 是否含 `layout` 分派 |
| C 坏页控制 | L3 / S3 / S4 / S5 | 库层 `readPageDocument` 抛错层；Studio v1/v2 容错跳过记 issue 层 |
| D v1 混合盘面 plan 拒绝 | L2 / L4 / S6 | 真实 `planProjectMigration`；Studio `POST /api/migration/plan {}` 当前 catch 映射 |
| E v2 项目 plan 早退 | L5 / L6 / S7 | 库层与 HTTP 层 `already-v2`，含混 v1 页与坏页独立说明 |
| F 干净 v1 / v2 控制 | L7 / L8 / S8 / S9 / S10 | `planned` 与 `already-v2`；纯 v1 / 纯 v2 独立实例控制 |
| 助手自证（与业务分列） | L9 / S11 | 私有类型感知快照助手，空目录增删与双向类型翻转 |

关键精确值、五轴口径、首败归因与源指纹见 `docs/dev/w16-s7-p3-mixed-version-boundary-evidence.md`。
S6 的精确信封是 `{ok:false, errorKind:'env', params:{reason:'io-error', stderrTail:<异常 message>}}`，
HTTP 200、无 `value` / 无成功 `planId`；这是当前 `ioFailure` 映射的事实记录，**不是** Q08 的诊断归属裁决。

## 4. 证据边界

- 零产品模块 mock（两份测试无 `vi`、无 `vi.mock` / `spyOn` / `fn`）；真实 `@psb/project-io`、真实
  `createStudioServer` + 回环 HTTP、真实文件系统；时钟 / id 注入沿用既有 helpers，零改写 helpers。
- 合法 v2 一律由真实 writer + reader 复核 `kind=v2`；合法 v2 页经真实 `writeFrontMatter` +
  `readPageDocument` 复核；不只改 `schemaVersion` 伪装。
- `readPageDocuments` 遇坏页会抛 `ProjectFileError`，因此 D 的 v1 混合盘面**不含坏页**；坏页控制 C 独立
  成盘、独立入口。合法混版页与语法 / 形状坏页不是同一失败原因。
- 五轴分列：source（全树 bytes/kind/目录集合）、artifact（迁移 / 事务 / 产物目录显式断言）、Git（L4 真实
  基线断言 HEAD 与 status 原字节；其余只写「流程未创建 `.git`」）、runtime-lock（`.lock`、`session.json`
  在基线内）、traces（HTTP 响应本身即输出，不称无痕迹；S6 仅有限 SSE 窗口，其余 watcher 事件流未观察）。
- 未执行 E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资源生成 / 真实网络发布 / 真实额度；OS 级读盘故障
  未模拟。规划只读，未调用 `applyProjectMigration`，未做真实发布 / 构建 / 导出任务。

## 5. 八文件写域

新增 6 份：两份测试、`-plan.md`、`-evidence.md`、`-handoff.md`、
`docs/records/2026-11-15-w16-s7-p3-mixed-version-boundary-工作树手记.md`。
既有 2 份：`docs/ROADMAP.md` 仅 §2 一段与 §4.5 S7 一句最小同步（不重排历史、不勾 S7）；
`docs/README.md` 仅由 `node scripts/check-agent-docs.mjs --write-index` 官方生成。
产品源码、既有测试 / helpers / fixtures、仓内脚本、旧矩阵、ADR / 冻结契约 / ARCHITECTURE、资产 /
registry、包 / 锁文件全部零写；未写 `.workbuddy/memory`；未改管理交接包与旧证据。

## 6. 仓外材料索引

根目录：`C:/Users/fzp/AppData/Local/Temp/w16-g09-mixed-version-boundary-20261115/`

| 子目录 | 内容 |
| --- | --- |
| `scripts/` | `gate-audit.mjs`（开工闸门）、`plan-selfcheck.mjs`、`test-static-check.mjs`、`record-command.mjs`、回滚脚本 |
| `logs/` | 各命令原文 / 环境 / EXIT / 输出；首败另名 `-first-fail`，格式化前后另名 `preformat` / `-final` |
| `receipts/` | `gate-audit.json`、`inherited-sha-hits.json`、`plan-selfcheck.json`、`test-static-check*.json`、`t1-*`、`t2-*`、`t3-*`、`t4-*`、`t5-*`、`t6-*`、`t7-*`、`rollback-*.json` |
| `preimages/` | `ROADMAP.md`、`README.md` 真实继承前像；六新增无前像 |
| `patches/` / `snapshots/` | 精确补丁与草稿仓往返快照（封存阶段） |

## 7. 未决归属与交回事项

1. **Q08 混合版本修复策略与诊断归属未决**：选项（回退页面到 v1、显式确认后的修复迁移、人工介入）与
   诊断 code 归属需主对话 / 产品 / 架构裁决；**不含隐式升版**。本片不实现、不预判、不把 S6 的 `env`
   映射解释成已允许或已禁止的新产品策略。
2. G09 整体、G01 全面复核、S7 / W16 仍开放；P3 兼容退场、P4、B-02、Q01 / Q03 / Q04、
   Q05 / Q06 / Q07、PR-01 / PR-02 保持原归属。生产未放行。
3. 请主对话独立复跑定向 ① / 组合 ② / `pnpm check`、串行文档门禁与 `git diff --check`，并复核八文件写域、
   1993 继承视图、四保护前缀 693 文件 / 6678906 B 聚合、48 链接、status 增量、HEAD / 分支 / 暂存空。
4. 若复跑推翻任一精确观察，只把精确盘面 / 入口 / 信封 / 差分记入新证据，旧矩阵零改，不改产品迎合描述。
5. 精确回滚以 1993 真实继承前像为基准：真树仅 `git apply --reverse --check`，仓外
   `core.autocrlf=false` 普通草稿仓实际逆向 / 正向逐 bytes/SHA，`missing` / `different` / `extra`
   三表全空才通过；补丁自身 SHA 只入仓外回执，仓内不嵌。重封另名，冻结后仓内零编辑。

无 `reset` / `clean` / `checkout` / `restore` / `stash`、提交 / 合并 / 推送、新建工作树 / 分支 / 聊天 /
子代理 / 开发协调锁；产品运行锁只在隔离测试正常路径下由产品创建释放，未手改真项目锁。

## 8. R1 最小返修交接（主对话独立验收 finding）

2026-11-15 主对话独立验收提出唯一阻断项 R1：库测试 L3 三盘面（`goodRoot` / `shapeRoot` /
`syntaxRoot`，原第 344–375 行）缺 source 轴入口前后快照，本仓 `evidence.md` 原第 114 行
「所有只读 / 拒绝用例前后全等」过强。管理在仓外副本给 `readPageDocument` 注入写
`g09-l3-read-sideeffect.probe` 的变异后 L3 仍 EXIT 0，坐实**测试防线漏检与材料过强**；这不是当前
产品写盘故障，不推翻混版分派 / 迁移拒绝 / Studio catch 事实，也不是 Q08 策略许可。

本树最小返修：只在 L3 三盘面各加 `snapshotTree` + `snapshotDirs` 基线（各自 setup 后、被测
`readPageDocument` 前）与 1 处既有 `expectSourceUnchanged`（成功 / 精确 `rejects` 后），共
**纯插入 12 行、零删除零改写**；`it` 仍 9 + 11 = 20，原业务 / 异常 / artifact / Git / 锁断言与
L9 自证全保留，Studio 测试零改。计划追加在 `plan.md` §10，逐例与实测证据在 `evidence.md` §10。

复跑命令（环境同 §2，另显式 `CODEBUDDY_SAFE_DELETE_ENABLED=0`）：

```text
# 真树
node pnpm.js exec prettier --check <两新增测试文件>       # scoped，只读；本轮已合规，无需 --write
node pnpm.js exec vitest run <两新增> --reporter=verbose                    # 2 文件 20 passed
node pnpm.js exec vitest run <原六文件> --reporter=verbose                 # 6 文件 36 passed
node pnpm.js check                                                         # 224 文件 3248 passed + 1 skipped

# 仓外独立普通副本（48 链接全在副本、零条指回真树；同一终态测试源）
git -c core.autocrlf=false -c core.eol=lf apply <管理 l3-sideeffect-replay.patch>
node pnpm.js exec vitest run tests/unit/project-io/mixed-version-boundary.test.ts \
  --reporter=verbose --testNamePattern L3       # 变异态 EXIT 1，首败落在新增 source 差分
# 恢复 page-layout.ts 原字节后同命令 → EXIT 0 / 1 passed + 8 skipped

# 单测结束后串行
node scripts/check-agent-docs.mjs --write-index
node pnpm.js docs:check
git diff --check
```

本轮材料全部另名于 `C:/Users/fzp/AppData/Local/Temp/w16-g09-r1-l3-source-guard-20261115/`
（`scripts/` / `logs/` / `receipts/` / `preimages/` / `patches/` / `snapshots/` / `mutant/`）；
旧执行包、管理验收包、管理原首败与旧补丁原样保留。A「仅撤返修」以 1999 管理快照 + 八文件真前像
为基准，B「撤整片」以原 1993 继承 + 原执行包两文档真实前像为基准，两补丁互斥、不累计；真树只
`git apply --reverse --check`，仓外 `core.autocrlf=false` 草稿实际双向往返三表全空后封存。

Q08 及 §7 全部未决归属不变；G09 整体 / G01 / S7 / W16 不关闭，生产不放行。本轮仍**仅交候选**，
交回主对话独立复验。
