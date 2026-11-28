# W16 S7 P3「G09 混合版本读取与迁移拒绝边界」· 工作树手记

日期：2026-11-15。工作树 `w16-s7-p3-mixed-version-boundary`（分支
`feat/w16-s7-p3-mixed-version-boundary`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，未提交）。
继承权威是管理交接包 `inherited-manifest.json`（1993 文件）与 `inherited-status.z`
（`git status --porcelain -z -uall` 原字节，64945 B / 1233 项 / SHA
`58125c6498f05335f2747196549f08c979134068cc107df1d26a1dbec6c43ce6`），含 G08 返修与主对话管理落档，
**不是干净 HEAD**。开工实核：暂存空、根无开发协调锁、1993 文件逐 bytes/SHA missing/different/extra
全 0、status 原字节相等、包与锁一致、48 个 @psb 链接 realpath 全在本树、四保护前缀 693 文件 /
6678906 B / 聚合 `e63840ce…` 一致。`docs/ROADMAP.md` 与 `docs/README.md` 的真实继承前像及 1993
逐 SHA 命中清单已存仓外；六新增确认无前像。

## 1. 本片做了什么

只补 G09 **当前实现事实**的回归测试与证据，不实现 Q08 修复政策、不改产品源码。按「先计划并自检，再写测试」
落地：计划文档 13 项自检 13/13 通过，随后两份零 mock 测试共 20 例（库层 L1–L9 共 9 例、Studio 真实回环
HTTP S1–S11 共 11 例），六文件组合 36 例，`pnpm check` 224 文件 3248 passed + 1 skipped
（管理基线 222 / 3228+1，精确对账 +2 文件 / +20 用例、skip 保持 1）。

坐实的关键事实：v1 项目打开时合法 v2 页在 `loadLayersTolerant` 的 `PageSchema` 下被跳过并记一条
`expected` 含 `modules` 的问题；v2 项目逐页按 frontmatter 是否含 `layout` 分派，合法 v1 页静默接纳、
零 issue；`open()` 返回 `layersPayload` **不含 `problems`**，`state()` 才有；`planProjectMigration` 对 v2
项目在 `readPageDocuments` 之前早退 `already-v2`，对 v1 混合盘面抛
`ProjectMigrationError(reason='mixed-version')`；Studio `StudioMigration.plan` 的 catch 当前把它映射成
`errorKind='env'` / `params.reason='io-error'`（**不是** `schema` / `precondition`），HTTP 精确 200、
无成功 `planId`。合法 v2 全部由真实 writer + reader 复核，零产品模块 mock。

仓内写域恰八文件：两份测试、计划 / 证据 / 交接 / 手记四份文档、`docs/ROADMAP.md` 两处最小同步、
`docs/README.md` 仅官方 `--write-index` 生成。产品源码、既有测试 / helpers / fixtures、仓内脚本、旧矩阵、
冻结契约、资产、包 / 锁全部零写。

## 2. 卡在哪 / 试过什么

**没有业务首败**：两新增 20 例与六文件组合 36 例均首跑即绿，未强造产品红态、未为凑数量加 `it`。
两次首败都在助手侧工具 / 格式，已归因并保留原始日志：

1. 写前静态自检脚本首跑 44/45：脚本把 TS/ESM 的 `from './helpers.js'` 当磁盘 `.js` 文件查，未做
   `.js → .ts` 映射，误报 5 个 import 不存在。补上映射后 45/45。原始日志与回执另名
   `test-static-check-first-fail.log` / `.json` 保留。
2. scoped `prettier --check` EXIT 1：两份新测试需格式化。只对本片两文件执行 `--write`（**未做**全仓
   `format --write`），复核 `All matched files use Prettier code style!` EXIT 0。因测试源变更，按
   「不拼接旧通过证据」把定向 ①、组合 ② 与静态自检全部另名 `-final` 重跑，格式化前后 SHA 均留存，
   旧日志 / 回执（`preformat` 等）保留。

另有一处建模取舍：`readPageDocuments` 遇形状 / 语法坏页是**抛** `ProjectFileError`，不是跳过。因此 D 的
v1 混合盘面不能含坏页，坏页控制 C 必须独立成盘、独立入口；L3 与 S3/S4/S5 分列坐实该分层，避免把库层
抛错说成 Studio 的跳过记 issue。

## 3. 需要谁拍板

1. **Q08 混合版本修复策略与诊断归属（主对话 / 产品 / 架构）**：回退页面到 v1、显式确认后的修复迁移、
   人工介入三选项与诊断 code 归属均未决，**不含隐式升版**。本片只把当前 `env` / `io-error` 映射作为事实
   记录，不预判、不实现、不把它解释成已允许或已禁止的新产品策略。
2. **G09 整体 / G01 / S7 / W16 的关闭与生产放行**：本片不自行宣布验收通过；请主对话独立复跑门禁并复核
   八文件写域、继承视图、保护面与回滚往返后再定。
3. **若复跑推翻任一精确观察**：只把精确盘面 / 入口 / 信封 / 差分记入新证据，旧矩阵零改，不改产品迎合描述。

## 4. 未执行与残余

未执行 E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资源生成 / 真实网络发布 / 真实额度；OS 级读盘故障
未模拟；watcher 事件流除 S6 的 400 ms 有限 SSE 窗口外未观察（且只说窗口内，不声称无限序列）。规划只读，
未调用 `applyProjectMigration`，未做真实发布 / 构建 / 导出任务。

Q05 / Q06 / Q07、PR-01 / PR-02、Q01 / Q03 / Q04、P3 兼容退场、P4 与 B-02 保持原归属。
本片仅交候选，交回主对话独立验收；S7 总项仍未勾选，W16 未终验，生产未放行。

精确回滚以 1993 真实继承前像为基准（非 HEAD）：真树仅 `git apply --reverse --check`，仓外
`core.autocrlf=false` 普通草稿仓实际逆向 / 正向逐 bytes/SHA，三表全空才通过；补丁自身 SHA 只入仓外回执。
封存后仓内零编辑，任何编辑须另名重封重验。

## 5. R1 最小返修（主对话独立验收 finding，2026-11-15）

**卡在哪**：库测试 `tests/unit/project-io/mixed-version-boundary.test.ts` 的 L3（原第 344–375 行）
三个独立盘面 `goodRoot` / `shapeRoot` / `syntaxRoot` 各自调用 `readPageDocument`，却没有入口前
`snapshotTree` / `snapshotDirs`，也没有 `expectSourceUnchanged`；末尾只查五个产物目录、`.lock`、
`.git`。`docs/dev/w16-s7-p3-mixed-version-boundary-evidence.md` 原第 114 行「所有只读 / 拒绝用例
前后全等」因而不被 L3 支撑。管理仓外副本变异（`l3-sideeffect-replay.patch` 给 `readPageDocument`
加写盘）实测 L3 仍 EXIT 0 / 1 passed + 8 skipped / 3 条写入踪迹。

**试过什么 / 已修**：按「先追加返修计划并自检，再改测试」落地 `plan.md` §10（计划自检 16/16），
然后只在 L3 三盘面各加 2 行基线 + 1 处既有 `expectSourceUnchanged`，纯插入 12 行、零删除零改写，
不新增 `it`、不放宽断言、不改产品与 Studio 测试。仓外独立普通副本（1999 文件全量复制、离线
frozen 安装、48 链接全在副本且零条指回真树、同一终态测试源）重放同款变异：L3 **EXIT 1**，
首败 `AssertionError` 的 Received 差分恰为新增 `g09-l3-read-sideeffect.probe`，堆栈直达
`expectSourceUnchanged`；恢复产品原字节后 1 passed + 8 skipped。真树定向 2 文件 20 passed、
原六文件组合 6 文件 36 passed、`pnpm check` 224 文件 3248 passed + 1 skipped，均 EXIT 0。

**需要谁拍板**：① Q08 混合版本修复策略与诊断归属仍由主对话 / 产品 / 架构裁决，不含隐式升版；
本轮不预判、不实现。② G09 整体关闭与独立验收是否通过由主对话判定，本轮不自行宣布。③ 若复跑
推翻任一精确观察，只记新证据，旧矩阵零改、不改产品迎合描述。

**建议方案**：只把 R1 作为测试防线与材料同步交候选，交回主对话复跑门禁并复核八文件写域、
1999 管理快照、保护面与 A / B 回滚往返；不推进下一切片，不关闭 G09 整体 / G01 / S7 / W16，
不作生产放行。S7 总项仍未勾选。

**助手侧首败（均另名留档，不涉真树）**：① 写前静态自检脚本把文件头注释里的 `` `vi.mock` ``
字面词误判为 mock 调用（9/10），修正为只查代码行后 10/10；② 仓外副本首次默认 `git apply`
因全局 `core.autocrlf` 把 LF 产品源写成 CRLF（SHA `4f495e46…`），与管理变异指纹不符，恢复 clean
后以 `git -c core.autocrlf=false -c core.eol=lf apply` 重放得 `9f8a361d…`，与管理 mutant-v2
逐字节相同。scoped `prettier --check` 首跑即 EXIT 0、无需 `--write`。变异态 L3 的非零失败是
**防线变异自证**，不是产品缺陷红绿。
