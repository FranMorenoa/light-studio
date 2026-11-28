# W16 S7 P3「发布分派边界事实核对」· 工作树手记

日期：2026-11-13。工作树 `w16-s7-p3-publish-dispatch-verification`（分支
`feat/w16-s7-p3-publish-dispatch-verification`，HEAD `ef29e08`，未提交）。
来源为主对话 G01 覆盖复核验收后的继承基线：1961 文件逐 bytes/SHA 与仓外
`next-stage/inherited-manifest.json` 一致，`git status --porcelain=v1 -z -uall`
原字节 62859 B / 1201 项 / SHA `ac5c0540…` 与 `inherited-status.z` 逐字节相同；
保护面 693 文件 / 6678906 B / 聚合 `e63840ce…` 不变。

## 1. 本片做了什么

只围绕 S27（`POST /api/publish`）与 C05（`psb publish`）做「既定政策—冻结契约—
当前实现—既有测试」四层对账，产出
[计划](../dev/w16-s7-p3-publish-dispatch-verification-plan.md)、
[对账表](../dev/w16-s7-p3-publish-dispatch-verification-matrix.json)、
[证据](../dev/w16-s7-p3-publish-dispatch-verification-evidence.md)、
[交接](../dev/w16-s7-p3-publish-dispatch-verification-handoff.md) 与本文。
对账表 23 条 = 2 主入口 + 21 派生子分支，逐条带文件/行号、调用顺序或首命中、
五轴副作用、证据层级与结论依据；另记 20 政策锚点、4 政策引用、4 测试映射、
9 残余项、4 条 unknown。

核心结论：把「默认行为」「显式用户操作」「版本分派」三件事分开；
两入口均为显式触发、无自动发布、源文件轴零写；`publish` 无 v2 独立分派；
真正需要新政策的只剩 PR-01 / PR-02 两条（口径与显式发布归属），交主对话。

## 2. 卡在哪（文件与行）

| # | 卡点 | 文件与行 | 需要谁拍板 | 建议方案 |
| --- | --- | --- | --- | --- |
| 1 | 「默认行为」判定口径未定义：指系统自动发布，还是指 v1 下发布路径默认可达，两种读法结论相反；现有权威不足以判定显式 v1 发布的允许/禁止，也不足以确认显式操作已被排除 | `docs/adr/0078-w16-s7-p3-p4-conservative-policy.md:41`、`docs/specs/data-model.md:398`；实现侧 `apps/studio/src/ui/features/publish/publish-state.ts:63-74`、`packages/skill-cli/src/main.ts:129-134` | 主对话（P3 发布分派政策，P-A / PR-01） | **建议（非裁决）**：先定义口径再谈收窄，两种读法都保持待决；不预先记「不违反」或「违反」，不在口径未定时判合规/违规 |
| 2 | 显式 v1 发布是否属禁令范围：权威未就该情形给出允许/禁止判定，§12「不在 check 或 build 中偷偷写回」既非豁免也非禁止；「未点名」不等于确认排除 | `docs/specs/skill-commands.md:479-484`、`docs/specs/skill-commands.md:341-354`、`docs/architecture/studio-http.md:31-34` | 主对话（P-A / PR-02） | **建议（非裁决）**：在 P3 政策中明确写一句是否允许及是否需附加提示/阈值；写明前保持「现有权威不足以判定允许/禁止」，不标注豁免/禁止 |
| 3 | 旧审计矩阵 S27 坏盘描述与当前代码不一致：Studio 在 `startPublish` 有一次锁外读盘，坏 JSON 先命中 HTTP 层 | `docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json` 的 `S27.badProjectBehavior`；`apps/studio/src/server/state.ts:548`、`apps/studio/src/server/index.ts:89-96`、`packages/project-io/src/project-file.ts:71-94` | 主对话（RC-01，档案层） | 只登记、旧矩阵本轮零改动；是否修档案交主对话，不改产品与测试 |
| 4 | `canPublish` 无 `schemaVersion` 判断，但按钮受 `runCheck('publish')` 前置检查链间接约束（`PublishPanel.tsx:86-104` → `client.ts:382` → `routes.ts:592-599` → `state.ts:452-484` → `commands/check.ts:113`，v2 走 `:232-281`）；「v2 点击后到 `runPublish` 才失败」仅在前置检查通过且确实提交 POST 时成立，UI 联动未实跑 | `apps/studio/src/ui/features/publish/publish-state.ts:63-74`、`apps/studio/src/ui/features/publish/PublishPanel.tsx:86-104`、`packages/skill-cli/src/commands/check.ts:113` | 主对话（DS-01，设计建议） | 仅登记为有条件的代码观察，是否加提示/禁用取决于 PR-01 裁决，本片不提实现变更、不验证 v2 UI 可达 |
| 5 | TM-01/02/04 使用 typical v1 项目夹具；TM-03 是纯静态渲染与纯状态机，无项目夹具、无版本维度、无真实点击（`versionsCovered=[]`），「点击打开确认框」属代码观察而非断言；v2 / 未来版本 / 坏盘 / 非法结构 / OS 进程退出码 / Git 失败 / SSE 具体形态 / 前置检查链与 UI 联动均无断言 | `tests/unit/skill-cli/publish.test.ts`、`tests/unit/studio/server/publish.test.ts`、`tests/unit/studio/ui/publish-panel.test.tsx:111-117`、`tests/unit/skill-cli/lock-matrix.test.ts`；`packages/skill-cli/src/cli.ts:13-14` | 主对话（是否补测试属后续切片） | 本片不新增专项探针，全部按 `inference` / `unknown` 标注（U-01～U-04） |
| 6 | 兼容窗口/退场、v2 发布分派、P4 名单、`production-approved` 实际拦截点 | `docs/adr/0078-...:42`、`docs/ROADMAP.md:343-346`、`docs/specs/build-output.md:411-422` | Q01 / P3 / P4 原归属 | 保持原归属，本片不裁决、不扩写 |

## 3. 试过什么

- **开工闸门**：核路径/分支/HEAD/状态原字节/1961 文件视图/索引/保护面/black-gold/
  8 个锚点/无协调锁；另存开工快照与 `docs/ROADMAP.md`（523131 B）、
  `docs/README.md`（69923 B）真前像到仓外 `preimages/`。
  首败：默认 `git status --porcelain` 只有 23000 B / 499 行，改用 `-uall` 后吻合；
  仓外 `opening-snapshot.cjs` 首跑 EXIT=1，把 54 个中文路径按 latin1 解码成
  「意外新增」乱码，改 `.toString('utf8')` 后复跑 EXIT=0，首败日志保留不覆盖。
- **契约对账**：登记 ADR-0078 §2、`data-model.md` §11.3、`skill-commands.md`
  §3.3/§5.4/§12、`build-output.md` §2/§6/§10/§15.1、`studio-http.md` §3
  的原文位置、约束对象与已定/未定边界，共 20 锚点；确认 `docs/specs/README.md` §4
  的字段归属，不在别处重述规格。
- **Studio 链**：从 `PublishPanel` 按钮 → `ConfirmDialog` → `client.publish()` →
  `routes.ts:617-628` → `state.ts:543-582`（锁外 `readProject`、固定 `noCommit:true`）
  → `runPublish` → `tasks.ts` SSE → `index.ts:89-96` 顶层 catch；
  逐段记锁外预检、取锁、锁内 `reReadWorkspaceFingerprints`、首个可写点
  （`build-shared.ts:423` staging mkdir）、失败回滚与三层异常捕获。
- **CLI 链**：`args.ts` 两选项 → `program.ts` writes/takesLock → `main.ts dispatch` →
  `runPublish`；确认 `publish.ts` 无 `isBlockProject`（`build.ts:57-70` 才有）；
  分列 `main()` 返回值、`envelope.ts:29-60` 静态退出码表与 `cli.ts:13-14`
  OS 进程观察（未实跑，U-01）。
- **失败分层**：`ProjectFileError` 抛错 / `Result ok:false` / `versionGate` 三线不合并；
  `versionGate` 先于 `readProject`，故 `loadLayers` 内 `ok:false → schemaError`
  在 publish 链静态不可达；Studio 坏盘另有一层 `internal(stage=http)`。
- **五轴**：23 条逐条登记；明确 `source-only` 不等于全轴零写、`mkdir` 后失败
  仍计产物轴、`C05-GT` 产物已落盘且 `recordInputs` 失败不回滚。R2 返修后
  **C05 运行锁轴按模式分列**：普通 process 创建并释放 `.lock`；合法自有 session
  复用既有锁、不创建/不改写/不释放、锁轴零写，离开回调后仍保持（产物/Git 语义不变）。
  `C05-MM` 锁内拒绝的运行锁轴随之分列（process 非零写 / 自有 session 零写）。
  S27 的 `global` 无 session，只有普通 process 路径；「锁外」指回调已返回而非锁已释放。
- **只读校验器**：仓外 `validators/verify-matrix.cjs` 首跑 EXIT=1（44 项）——
  其中 43 项是脚本自身把 `path`/`claim`/`ref`/`topic` 误按
  `file`/`quote`/`source`/`question` 取字段；另 2 项是矩阵真实缺陷：
  `statistics.entriesByClassification.inference-unknown` 写成 3（实为 4，
  分布合计 22≠23）、`unknowns` 内 U-03 标成 `inference`。
  修正后干净对照 EXIT=0、`errorCount:0`；首跑与修正日志都保留。
- **负向 runner**：至少 5 类坏输入（整入口缺失、同数量假 ID 替换、
  调用链/轴缺失、坏引用、统计篡改）全部非零退出，干净对照 0；
  输入、脚本 SHA、stdout、EXIT 落 `negative/` 与 `receipts/`。
- **R4 补漏（返修轮）**：旧校验器只让 `scope` 与 `entries` 互相对齐，
  联动替换 `C05-GT` 为假 ID、联动整项删除并改统计两种坏输入都被 `EXIT=0` 接受；
  本轮另名 `verify-branch-set.cjs` 用硬编码的 21 派生 ID 独立预期集合
  （附逐 ID 契约 / 代码来源，另以 evidence 分支表交叉复核）分别对齐 `scope` 与
  `entries`，另名 runner 按当前终态重跑原 7 + 新 2 = 9 项 + 干净对照：
  新 2 项旧校验器仍 0、新校验器非零，9/9 通过。历史 `negative/` 原样保留，
  不追认成 9 项；回执落 `repair-r1-r4/receipts/negative-r1r4-receipt.json`。
- **验证批**：按计划 §5 串行（只读校验与负向 → 定向三份既有单测 →
  `pnpm check` → scoped 格式与官方索引 → `pnpm docs:check` →
  `git diff --check` → 完整视图与保护面 → 回滚封存），逐命令 EXIT 与首败归因
  见仓外 `receipts/verification-receipt.json`，仓内不回填补丁自身哈希。

## 4. 边界重申

零产品/测试/夹具/包/权限/冻结契约/ADR/ARCHITECTURE 改动；旧矩阵、覆盖表、
兼容矩阵、S7P4 provenance 矩阵与全部继承文件零改动；未运行 E2E/桌面/视觉/
构建打包/性能/字体/导出部署/发布/生成任务，未消耗真实额度，未运行真实发布或
网络任务；未提交/合并/推送；未新建工作树/分支/对话；未创建/等待/续期/释放
开发协调锁；未用 `reset`/`clean`/`checkout`/`restore`/`stash`，不以 HEAD 重建
继承成果。G01/S7/W16 是否关闭、生产是否放行，由主对话另行裁决。
