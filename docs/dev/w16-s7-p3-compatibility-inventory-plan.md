---
title: W16 S7 P3 v1 兼容与显式升级只读盘点实施计划
summary: 在只读边界内逐入口追踪 v1/v2 的识别、读取、打开、预览、检查、构建发布、写入与显式升级，产出事实矩阵、证据说明、交接与工作树手记；不裁决兼容窗口、不实施退役、不改产品行为
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/specs/project-layout.md
  - docs/specs/skill-commands.md
  - docs/specs/checks.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-s7-p4-provenance-audit-plan.md
  - docs/records/2026-11-07-w16-s7-工作树手记.md
---

# W16 S7 P3 v1 兼容与显式升级只读盘点实施计划

## 0. 本计划的位置

本文件是 W16 S7 P3「v1 兼容与显式升级」的执行计划。P3 的政策方向已由 `ADR-0078`（D-227）固定：旧版项目维持只读、升级 v2 必须显式确认、兼容窗口与退场条件明确前不移除 legacy 读取入口或必要历史资源；窗口时长与退场条件**未裁决**，作为发布阻断项。本轮只做**实现现状与影响面的只读盘点**，不关闭 D-227 门槛，不替用户决定窗口、版本节点或 legacy 退场日期。

工作树 `E:/project/code/Photography/w16-s7-p3-compatibility-inventory`，分支 `feat/w16-s7-p3-compatibility-inventory`，基线 HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。本树继承上一阶段全部未提交交付，本轮交付继续留在未提交状态，供主对话独立验收。

## 1. 目标与非目标

### 1.1 目标

1. 逐入口追踪 v1/v2 项目的**识别、读取、打开、预览、检查、构建/发布、写入、显式升级**，给出代码链与精确 `路径:行号`。
2. 判断「v1 只读」在哪些入口成立、以何种机制成立、哪些入口仍允许写 v1，以及是否存在打开即写回、隐式升级或绕过确认的路径。
3. 盘点显式升级的计划、用户确认、备份、事务恢复、失败后新编辑保护的实现与测试覆盖，区分「库能力」与「产品入口」。
4. 列出 legacy 读取入口及其依赖的历史资源，标注哪些删除会受未决政策影响、哪些即使 v1 退场也不能删（迁移后 v2 项目仍依赖）。
5. 汇总测试覆盖与缺口、无法由当前代码或仓内证据回答的问题，并把需要用户裁决的事项单列。
6. 以真实命令退出码、文档门禁与保护面复核作为验收证据；未运行的门禁如实标注。

### 1.2 非目标（硬边界）

- 不决定兼容窗口时长、版本节点、legacy 退场日期、用户告知承诺或数据保留期限；不给出任何天数或版本号。
- 不实施退役、不删除旧入口或历史资源、不切换默认写入、不改变产品行为。
- 不改产品代码、测试、冻结规格、ADR、迁移契约、产品锁语义、registry 或依赖。
- 不修复本轮发现的实现缺陷；只记录文件/行号、复现或证据、风险与建议。
- 不运行性能测量、不联网补证、不下载资产、不访问其他工作树的文件或锁。
- 不创建、续期、等待或释放 `.lock` / keeper / heartbeat（开发协作规则；不影响产品级用户项目锁、事务与原子写）。
- 不执行 `git reset` / `git clean` / `git checkout` / `git restore` / HEAD 整文件覆盖；不提交、不合并、不推送、不建额外分支。
- 不自动安装依赖；依赖缺失时准确报告并以可用门禁为准。

## 2. 架构取舍

### 2.1 以「入口」而不是「包」为盘点单位

同一份读取函数会被 Studio、CLI、桌面壳与测试以不同方式调用；按包盘点会把「谁在什么条件下能写」拆散。本轮以**用户可触达入口**为主键（HTTP 路由、CLI 命令、桌面启动），把包内函数作为 `codeChain` 记录，保证每个结论都能回到一个具体入口。

### 2.2 五级证据，不允许跨级替代

| 等级 | 含义 | 允许表述 |
| --- | --- | --- |
| `code-observed` | 本轮直接读到实现分支与写盘点 | 「代码如此」 |
| `test-evidenced` | 仓内测试对该行为有断言且本轮读到用例 | 「测试覆盖」 |
| `doc-policy` | 冻结规格或 ADR 的规定 | 「契约要求」 |
| `inference` | 由代码与契约推出、无直接测试 | 「推断」 |
| `unverified` / `unknown` | 无代码、测试或仓内证据 | 「无法回答」 |

`code-observed` 不自动升级为 `test-evidenced`；`doc-policy` 不自动证明实现符合契约。每条事实在矩阵中带独立等级与引用。

### 2.3 只读复算优先于转述既有结论

既有 S1/S6/S7 文档已声明「v1 只读」「显式升级」「恢复幂等」。本轮不转述这些结论，而是回到代码与测试核对它们成立的范围；对范围之外的入口（例如项目设置、导航、页面生命周期、素材导入）单独记录，不把「页面编辑器只读」扩大成「整项目只读」。

### 2.4 发现与裁决分离

实现与契约不一致、或政策未覆盖的行为，一律进入 `gaps` / `openQuestions`，只写证据、风险与建议，不在本轮修复。需要用户裁决的事项（窗口、退场、升级后风格族归属、`.txn` 与 `migrations/` 的恢复材料归属）单列，不替用户选。（2026-11-09 返修注：原列「v1 是否允许继续编辑/发布」已撤销——D-227 已定只读方向，该事项归实现偏差 G01，见 §10。）

### 2.5 文档最小增量

新增五份文件（计划、矩阵、证据说明、交接、工作树手记），只对 `docs/ROADMAP.md` 做本次授权的最小进度同步（W14 复制链改为「已验收（仅文件级）」、P3 盘点交付状态），并机械重生成 `docs/README.md`。不改 `ARCHITECTURE.md`、ADR、冻结规格。

## 3. 文件范围与逐文件职责

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `docs/dev/w16-s7-p3-compatibility-inventory-plan.md` | 新增 | 本计划：目标、取舍、范围、原子步骤、验证、切片、验收 |
| `docs/dev/w16-s7-p3-compatibility-matrix.json` | 新增 | 逐入口事实矩阵：代码链、v1/v2 行为、写盘面、隐式升级、确认、测试、缺口 |
| `docs/dev/w16-s7-p3-compatibility-inventory-evidence.md` | 新增 | 证据说明：命令与退出码、关键代码摘录、契约对照、缺口与风险、未决问题 |
| `docs/dev/w16-s7-p3-compatibility-inventory-handoff.md` | 新增 | 交接：已确认事实、边界、未决项、给后续轮次的最小输入 |
| `docs/records/2026-11-08-w16-s7-p3-compatibility-inventory-工作树手记.md` | 新增 | 工作树手记：基线、继承、阻断与待拍板项、验证与回滚 |
| `docs/ROADMAP.md` | 最小修改 | §2/§4.5：P3 盘点交付待验收；W14 复制链改为「已验收（仅文件级）」；S7 仍未完成 |
| `docs/README.md` | 机械重生成 | `node scripts/check-agent-docs.mjs --write-index` |

**不触碰**：`packages/**`、`apps/**`、`tests/**`、`docs/specs/**`、`docs/adr/**`、`docs/architecture/**`、`apps/site-runtime/style-families/**`、`pnpm-lock.yaml`、`package.json`、`.agents/**`。

## 4. 原子步骤

| 步 | 动作 | 产物 | 完成判据 |
| --- | --- | --- | --- |
| S0 | 核验 HEAD、分支、工作树清单与继承基线；记录状态哈希与保护面哈希 | 基线事实 | 1,104 项、无 `.lock`、HEAD 与任务一致 |
| S1 | 读政策锚点：`ROADMAP` §2/§4、`ADR-0078` D-227、`data-model.md` §11.3、`project-layout.md` §8/§15、`skill-commands.md` §3.5/§7 | 政策事实表 | 每条政策有精确文件与行号 |
| S2 | 追踪识别与读取：`readSchemaVersion` / `readProjectDocument` / `isBlockProject` / `loadStudioLayers` / `PageDocument` | 识别链 | v1/v2 分派点与版本上限清楚 |
| S3 | 追踪打开、预览、检查：`/api/open`、`/api/state`、`/api/build`、`/api/check`、CLI `check`/`build` | 只读入口表 | 每个入口的写盘面（源码/产物/Git）明确 |
| S4 | 追踪构建/发布/导出：`runBuild`、`runPublish`、`runExport`、Studio 对应路由 | 写入面表 | v2 发布/导出行为有代码证据 |
| S5 | 追踪全部写入口：`/api/save`、`/api/content/*`、`/api/import/apply`、`/api/compositions`、`/api/template*` | 写入口表 | 每个写入口的锁 purpose 与版本门明确 |
| S6 | 追踪显式升级：`planProjectMigration`、`applyProjectMigration`、`recoverProjectMigration`、Studio 路由与 `BlocksStyleCard` | 升级链 | 计划/确认/备份/事务/恢复/失败保护逐项有代码与测试 |
| S7 | 盘点 legacy 读取入口与历史资源；区分「可安全保留」「受政策影响」「v1 退场也不可删」 | legacy 面 | 每项有路径、依赖、删除影响 |
| S8 | 汇总测试覆盖与缺口；写矩阵、证据、交接、工作树手记 | 四份交付 | 结论分级、路径行号齐全 |
| S9 | ROADMAP 最小同步；`--write-index`；`pnpm docs:check`；`git diff --check`；保护面复核 | 验证回执 | 命令真实退出码，失败如实记录 |

## 5. 验证命令

```bash
# 文档门禁（纯 Node，不依赖 node_modules）
node scripts/check-agent-docs.mjs --write-index
pnpm docs:check
git diff --check

# 基线/保护面（只读）
git rev-parse HEAD
git status --porcelain -uall | wc -l
sha256sum pnpm-lock.yaml package.json apps/site-runtime/style-families/black-gold/family.json
```

**依赖状态**：本树无 `node_modules`，不安装依赖。因此不运行 `pnpm check`、`pnpm test`、E2E、视觉、桌面或性能测量；相关结论只引用仓内既有测试文件，不声称本轮执行过。

## 6. 提交切片（本轮不提交）

| 切片 | 内容 | 目的 |
| --- | --- | --- |
| C1 | 计划 + 矩阵 + 证据 | 事实面可独立复核 |
| C2 | 交接 + 工作树手记 | 未决项与回滚面 |
| C3 | ROADMAP 最小同步 + `docs/README.md` 索引 | 状态入口与门禁一致 |

三片均不触碰产品代码与测试；若后续需要提交，按 C1→C2→C3 顺序，每片单独可回滚。

## 7. 验收清单

依 §9 回执逐条勾选：

- [x] 1,104 项继承交付未被删除、移动或覆盖；`git status` 只多出本轮文档与 ROADMAP/README 预期变化（1,109 = 1,104 + 5）。
- [x] 分支、HEAD、无 `.lock` 与任务书一致。
- [x] 每个入口都有 `路径:行号` 与证据等级；v1/v2 行为分列。
- [x] 「v1 只读」按入口分别陈述，不扩大为「整项目只读」。
- [x] 显式升级的计划、确认、备份、事务、恢复、失败后保护逐项有实现与测试证据。
- [x] legacy 读取入口与历史资源清单完整，删除影响分级。
- [x] 未决事项写明「需要谁裁决 + 缺少什么证据」，不含天数、版本号或保留期限。
- [x] 未改产品代码、测试、冻结规格、ADR、registry、依赖、产品锁语义。
- [x] `node scripts/check-agent-docs.mjs --write-index`、`pnpm docs:check`、`git diff --check` 真实退出码入档。
- [x] 明确声明 S7 未整体完成、生产未放行。
- [x] 给出精确回滚方式（按文件撤销本轮文档增量，不使用 reset/clean/checkout/restore）。

## 8. 风险与应对

| 风险 | 应对 |
| --- | --- |
| 把「页面编辑器只读」误读为「整项目只读」 | 矩阵按入口分列；项目设置/导航/页面生命周期/导入/作品合集单独成条 |
| 把库能力（`recoverProjectMigration`）当成产品入口 | 单列「库能力 vs 产品入口」，标注调用点缺失 |
| 把冻结规格的目录形状当成实现事实 | 对照 `project-layout.md` §15 与 `packages/project-io/src/paths.ts`，差异入 `gaps` |
| 误判 v2 写入口全部可用 | 逐写路径核对 `withWriteLock` 的 `purpose`；缺省 `project` 的路径在 v2 被版本门拦 |
| ROADMAP 长行编辑引入分叉 | 只改授权句，不重写段落；改后跑文档门禁与 `git diff --check` |
| 文档门禁因索引漂移失败 | 先 `--write-index`，再 `pnpm docs:check` |

## 9. 执行后自检（交付前填写）

| 项 | 实际结果 |
| --- | --- |
| 继承交付 | 1,104 项（119 M + 985 ??）全部保留；收尾时 `git status --porcelain -uall` 为 1,109 项 = 1,104 + 本轮 5 份新增文档（`docs/ROADMAP.md`、`docs/README.md` 的改动落在既有已修改文件内，未新增跟踪条目） |
| 新增文件 | 5 份：计划、矩阵、证据说明、交接、工作树手记 |
| ROADMAP 增量 | 3 处：§2 新增 P3 盘点段；§2 与 §4.5 的 W14 改为「已验收（仅文件级）」；§4.5 S7 条目补 P3 盘点句 |
| `node scripts/check-agent-docs.mjs --write-index` | EXIT 0；重新生成 `docs/README.md`（251 篇）；10 条规则全绿 |
| `pnpm docs:check` | 首跑 EXIT 1：`ERR_PNPM_BAD_RUNTIME_VERSION`（项目要求 Node >=24.11.0 <25，会话默认 v22.22.2），脚本未执行；以 `PATH=/e/software/develop/envs/nodejs-24.11.1:$PATH` 重跑 EXIT 0，10/10 |
| `git diff --check` | EXIT 0 |
| 保护面 | `pnpm-lock.yaml` `b0433ec6…`、`package.json` `930155f1…`、`black-gold/family.json` `cc5d0e81…` 与基线一致 |
| 未运行 | `pnpm check`、`pnpm test`、`test:e2e`、`test:visual`、`test:desktop`、`pnpm perf:measure`、`fixtures:verify` |

**副作用如实记录**：`pnpm docs:check` 在 Node 24 下首次运行时，pnpm 先自动执行了工作区安装（523 个包，全部复用本地 store，`downloaded 0`），生成 gitignored 的 `node_modules`；`pnpm-lock.yaml` 与 `package.json` 哈希未变，未新增依赖版本。该安装非本轮计划动作，不改变任何跟踪文件，也不构成测试已执行的证据。

## 10. 2026-11-09 返修：范围、自检与验收清单

### 10.1 返修范围（仅事实、政策归属与计数；不重做盘点、不实现产品修复）

同树同分支继续，HEAD 不变。允许修改：本计划、矩阵、证据说明、交接、工作树手记；ROADMAP 只同步受影响的本轮状态句；`docs/README.md` 仅由索引脚本机械生成。代码、测试、冻结规格、ADR、依赖、registry 与保护资产只读。

| # | 返修项 | 落点 |
| --- | --- | --- |
| R1 | G02 完整链条复核：合法 v1 页（必含 modules）加 layout 被 PageV2Schema.strict 拒收不写盘，撤回「单页升版」论断；残余事实收窄为「v1 项目内既有 v2 页可写且跳过 block 草稿校验」（save.test.ts:172 仓内用例）；全程静态推导，不称 API 实跑 | 矩阵 G02/E11、证据 §0.3/§5.3、交接 §2.2、手记 §3/§4.3、ROADMAP §2 |
| R2 | G09 分支拆解：v1 打开跳过 v2 页并记问题；v2 打开静默接纳 v1 页；坏页跳过记 issues；迁移 mixed-version 映射 env | 矩阵 G09、证据 §3.3、交接、手记 §4.3、ROADMAP §2 |
| R3 | 政策三分列：已定只读政策（D-227/§11.3-5/6）/ 实现偏差（G01/G02 等）/ 真正未决（Q01、Q03～Q08）；撤销 Q02，未决 8→7；Q08 选项不含隐式升版 | 矩阵 gaps/openQuestions、证据 §10、交接 §3/§4/§5、手记 §4.1、本计划 §2.4 注 |
| R4 | 11 份测试文件计数统一为静态声明数；save 18→19、import 12→16、resolve-blocks 14→17（展开 22）；不保留子集数字；本轮未运行的测试不写通过 | 矩阵 testCounting/testMatrix、证据 §9 |
| R5 | 终态计数 1,109 = 119 modified + 990 untracked；历史 1,104 = 119 + 985 保留原时点 | 手记 §8.1 更正 |
| R6 | 过宽摘要收窄：项目文档保存（按 kind 分派）与页面保存（按合并后 layout 分派）分开陈述 | 证据 §0.3、交接 §2.2、手记 §3、ROADMAP §2 |

### 10.2 返修自检

- [x] G02 链条五环（frontmatter 合并、modules 保留、strict、失败返回、成功写盘）逐环有代码引用；两种情形分列；无「API 实跑」表述。
- [x] G09 按 v1/v2 项目 × 打开/接纳/跳过/问题记录/迁移分列，矩阵、正文、摘要、交接一致。
- [x] 已定政策不重新求裁决；实现现状不反推为许可；Q08 未决但不含隐式升版选项。
- [x] 11 份文件静态计数逐份 grep 复核；无 skip/todo；resolve-blocks 展开数单独标注；无「本轮测试通过」表述。
- [x] 终态 1,109 = 119 + 990 与 `git status --porcelain -uall` 实测一致；历史 1,104 表述保留原时点。
- [x] 分类调整的全部关联引用已更新（Q02 在矩阵/证据/交接/手记/计划/ROADMAP 无残留未决表述；未决计数 8→7 处处一致）。
- [x] 不改代码、测试、冻结规格、ADR、依赖、registry、保护资产；不建工作树协调锁；不提交/合并/推送；不用 reset/clean/checkout/restore；不调用子代理。

### 10.3 返修验收

| 命令/复核 | 实际结果 |
| --- | --- |
| `node scripts/check-agent-docs.mjs --write-index` | EXIT 0；重生成 `docs/README.md`（251 篇）；10 条规则全绿 |
| `pnpm docs:check` | EXIT 0；10 条规则全绿（本会话默认 Node v24.11.1，无首败） |
| `git diff --check` | EXIT 0 |
| 矩阵 JSON 解析 + gaps/openQuestions 引用一致性 | 14 缺口 / 7 未决（Q01、Q03～Q08），无悬空引用 |
| 矩阵引用存在性 | 247 条引用逐查：3 条带中文注解与 1 条 glob 手工拆解后目标均存在，其余全部存在 |
| 终态计数与保护面 | `git status --porcelain -uall` 1,109 = 119 M + 990 ??；HEAD `ef29e08` 不变；三保护哈希与基线一致；registry 0/0/0 quarantined；无 `.lock` |

**结论保持**：等待主对话独立验收；S7 未整体完成，W16 未终验，生产未放行。
