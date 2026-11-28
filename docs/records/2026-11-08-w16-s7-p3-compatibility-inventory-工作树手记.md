---
title: W16 S7 P3 v1 兼容与显式升级盘点工作树手记
summary: 记录继承基线、只读盘点的边界、14 项实现缺口与 7 项待裁决问题、验证回执与精确回滚方式；不实施退役、不改产品行为
status: active
updated: 2026-11-09
sources:
  - AGENTS.md
  - docs/dev/w16-s7-p3-compatibility-inventory-plan.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-compatibility-inventory-evidence.md
  - docs/dev/w16-s7-p3-compatibility-inventory-handoff.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/ROADMAP.md
---

# W16 S7 P3 v1 兼容与显式升级盘点工作树手记

## 1. 基线与继承

- 工作树：`E:/project/code/Photography/w16-s7-p3-compatibility-inventory`（未另建工作树）。
- 分支：`feat/w16-s7-p3-compatibility-inventory`；HEAD：`ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- 继承：`git status --porcelain -uall` 1,104 项 = 119 modified + 985 untracked；排序后清单 SHA-256 `06da21e141b387c045925b5ea6b929b0376ef0da2a33409f1d98fde03bbf443d`。
- 工作树无 `.lock`；未创建、续期、等待或释放任何 `.lock` / keeper / heartbeat。
- 保护面基线：`pnpm-lock.yaml` `b0433ec6...`、`package.json` `930155f1...`、`black-gold/family.json` `cc5d0e81...`（0 blocks / 0 compositions / 0 fonts / `quarantined`）。
- 未执行 `git reset` / `git clean` / `git checkout` / `git restore`，未整树覆盖，未触碰其他工作树。

## 2. 本轮做了什么

只读盘点 v1/v2 的识别、读取、打开、预览、检查、构建/发布、写入与显式升级：

1. 读政策锚点：`ROADMAP` §2/§4、`ADR-0078` D-227、`data-model.md` §11.3、`project-layout.md` §8/§15/§16、`skill-commands.md` §3.5/§7。
2. 逐入口读代码：Studio 路由与服务层、CLI 命令与读盘层、`project-io` 迁移/锁/读盘、`compose` 的 legacy 映射、`site-runtime` 的两套渲染、`checks` 的 v1 规则。
3. 读测试用例标题与关键断言，建立覆盖/缺口表；**未运行**测试（本树无 `node_modules`）。
4. 产出计划、矩阵、证据、交接、本手记；ROADMAP 三处授权句最小同步（§2 P3 盘点段、§2/§4.5 的 W14「已验收（仅文件级）」、§4.5 S7 条目补记）；索引机械重生成。

## 3. 核心结论（与证据文档一致）

- v1 的只读在**打开、预览、检查**成立；**不是整项目只读**——与 D-227 已定只读方向存在实现偏差（G01）。
- 项目文档保存不隐式升版：按当前 `kind` 选 schema 与 writer，`schemaVersion` 字面量挡升版。
- 页面保存是另一套分派（按合并后是否含 `layout`）：合法 v1 页加 `layout` 被 `PageV2Schema.strict` 拒绝、不写盘（2026-11-09 返修撤回原「单页变 v2」论断）；v1 项目内既有 v2 页可写且跳过 block 草稿校验（G02 残余事实）。
- 显式升级只在 Studio；计划/确认/冲突/事务/恢复有测试；恢复无产品入口。
- 升级后固定到不存在的 `legacy` 族，无切换入口。
- v2 写入面仅页面与组合；导入、作品/合集、发布、导出、模板换版被拒。
- `system.legacy-*` 是已迁移 v2 项目的正式载体，不能随 v1 一起退场。

## 4. 阻断与待拍板（不替用户裁决）

### 4.1 P3 兼容窗口与退场

- **卡在哪**：`ADR-0078` §2-4 明确窗口时长与退场条件未裁决，是发布阻断项；本轮不补天数、版本号或时间点。
- **本轮新增的事实**：v1 仍有多个可写入口（G01）；v2 的可用写入面远小于 v1（G03）；升级后无可用风格族（G10）。
- **需要谁拍板**：用户。
- **建议**：先裁 Q04（升级后族归属），再谈窗口；G01 的可写入口按已定只读方向列入后续修复轮（Q02 已于 2026-11-09 返修撤销，不再要求重新裁决）；窗口未定前不删任何 legacy reader、v1 模板或 `system.legacy-*`。

### 4.2 迁移协议三处口径不一致

- **卡在哪**：preimage 在 `.txn`（gitignored）与冻结规格 `migrations/<id>/preimage`（进 Git）不一致（G05）；迁移不产生 Git 记录（G06）；恢复无产品入口且会覆盖崩溃后编辑（G07）。
- **需要谁拍板**：架构（Q05/Q06/Q07）。
- **建议**：合并成一个迁移协议 ADR，不要三处分别改。

### 4.3 混合版本与页面写路径形状分派

- **卡在哪**：v1 项目内既有 v2 页可经页面保存写回且跳过 block 草稿校验（G02，2026-11-09 返修收窄；原「合法 v1 页加 layout 可升版」论断撤回——strict 拒收不写盘）；混合版本读取分支不对称（v1 打开跳过 v2 页记问题、v2 打开静默接纳 v1 页），迁移拒绝、错误映射为 `env`（G09）。
- **需要谁拍板**：产品/架构（Q08）。
- **建议**：修复策略保持未决，选项限于回退页面到 v1、显式确认后的修复迁移、人工介入，不含隐式升版；是否加项目版本门由后续修复轮实现。

### 4.4 P4 与升级可用性联动

- **卡在哪**：升级后 `legacy` 族不在 catalog，`black-gold` 仍 0/0/0 quarantined；组合保存要求族在生产 catalog。
- **需要谁拍板**：用户（P4 审核与官方族清单）。
- **建议**：官方族可用前，升级入口只应被描述为「结构升级、视觉中性」，不得暗示可直接获得黑金。

## 5. 验证回执

| 命令 | 预期 | 实际退出码 | 结果 |
| --- | --- | --- | --- |
| `node scripts/check-agent-docs.mjs --write-index` | 0 | 0 | 重新生成 `docs/README.md`（251 篇）；10 条规则全绿 |
| `pnpm docs:check`（默认 Node v22.22.2） | 0 | 1 | `ERR_PNPM_BAD_RUNTIME_VERSION`：项目要求 Node >=24.11.0 <25，脚本未执行（首败，如实保留） |
| `pnpm docs:check`（`PATH=/e/software/develop/envs/nodejs-24.11.1:$PATH`） | 0 | 0 | 10 条规则全绿 |
| `git diff --check` | 0 | 0 | 无空白错误 |
| `sha256sum pnpm-lock.yaml package.json apps/site-runtime/style-families/black-gold/family.json` | 与基线一致 | 0 | `b0433ec6…` / `930155f1…` / `cc5d0e81…` 三项全部一致 |
| `git status --porcelain -uall \| wc -l` | 1,104 + 本轮新增 | 0 | 1,109 项 = 1,104 继承 + 5 份新增文档；跟踪修改仍 119 项 |

**副作用如实记录**：`pnpm docs:check` 在 Node 24 下首次运行时，pnpm 先自动执行了工作区安装（523 个包，全部复用本地 store，`downloaded 0`），生成 gitignored 的 `node_modules`；`pnpm-lock.yaml` 与 `package.json` 哈希未变，未新增依赖版本，未改动任何跟踪文件。该安装非本轮计划动作，也不构成测试已执行的证据。

未运行：`pnpm check`、`pnpm test`、`test:e2e`、`test:visual`、`test:desktop`、`pnpm perf:measure`、`fixtures:verify`。盘点阶段本树无 `node_modules`；收尾验证虽因 pnpm 自动安装补齐了依赖，仍按任务书不扩跑测试，测试结论只引用仓内用例，不声称本轮执行。B-02 未判。

## 6. 保护面与回滚

### 6.1 保护面

- 未改 `packages/**`、`apps/**`、`tests/**`、`docs/specs/**`、`docs/adr/**`、`docs/architecture/**`、`.agents/**`、`pnpm-lock.yaml`、`package.json`、`family.json`。
- 预计变化仅：5 份新增文档 + `docs/ROADMAP.md` 授权句 + `docs/README.md` 索引。
- 收尾验证时 `pnpm docs:check` 触发 pnpm 自动安装，生成 gitignored 的 `node_modules`（523 包、`downloaded 0`）；不属跟踪交付面，`pnpm-lock.yaml` 与 `package.json` 哈希未变。

### 6.2 精确回滚

1. 删除本轮新增的 5 个文件：
   - `docs/dev/w16-s7-p3-compatibility-inventory-plan.md`
   - `docs/dev/w16-s7-p3-compatibility-matrix.json`
   - `docs/dev/w16-s7-p3-compatibility-inventory-evidence.md`
   - `docs/dev/w16-s7-p3-compatibility-inventory-handoff.md`
   - `docs/records/2026-11-08-w16-s7-p3-compatibility-inventory-工作树手记.md`
2. 撤销 `docs/ROADMAP.md` 中本轮的两处授权句增量（P3 盘点状态、W14 已验收（仅文件级）），恢复原文措辞。
3. 重新运行 `node scripts/check-agent-docs.mjs --write-index` 生成索引。
4. 不使用 `git reset` / `git clean` / `git checkout` / `git restore` / HEAD 整文件覆盖；继承的 1,104 项交付不动。

## 7. 状态声明

**S7 未整体完成，W16 未终验，生产未放行。** 本盘点只提供事实与影响面，不关闭 D-227 门槛，不实施退役，不改变产品行为。

## 8. 2026-11-09 续核（同树继续，未重复盘点）

本轮在同一工作树继续，先核查发现 2026-11-08 的五份交付已全部落盘，故不重复盘点，只做存在性核验、关键论断抽查与门禁复跑。

### 8.1 基线复核

- HEAD 仍 `ef29e08581c124ae2ff48f40c2bfced289c624a0`，分支不变；`git status --porcelain -uall` 仍 1,109 项（119 M + 990 ??；本节原误写 985，2026-11-09 返修更正——985 是 §1 历史时点的继承数，1,104 = 119 + 985 保留原时点含义）；无 `.lock`。
- 保护面三哈希与 §1 基线逐一致：`pnpm-lock.yaml` `b0433ec6…`、`package.json` `930155f1…`、`black-gold/family.json` `cc5d0e81…`。
- 本会话默认 Node 为 v24.11.1（满足 >=24.11.0 <25），`node_modules` 已由上一轮 pnpm 自动安装存在；本轮未触发新安装。

### 8.2 矩阵引用全量存在性检查与一处修正

- 用脚本抽取矩阵 `entries[].chain/facts[].ref/tests`、`testMatrix[].file`、`legacySurfaces[].paths` 共 89 个路径逐个 `existsSync`：11 个 testMatrix 文件全部存在；带中文注解与 glob 的 6 条手工拆解后目标均存在。
- **唯一真实失修引用**：E16 `tests` 数组原列 `tests/unit/skill-cli/compositions.test.ts`，该文件不存在（`tests/unit/skill-cli/` 全目录无 compositions 用例）；真实覆盖为同数组已列的 `tests/unit/studio/server/compositions.test.ts`。已从矩阵删除幻影引用（本轮允许交付内的文档修正，非产品改动）。
- 关键论断抽查全部与代码一致：`project-file.ts:59/71-94` 双版本常量与两种读法；`block-source.ts:31-37` isBlockProject 双条件；`state.ts:341-357` open 只读；`state.ts:719-738` 按 `layout` 选 schema 且 block 校验仅 v2 执行（G02）；`lock.ts:263-276` purpose 版本门；`skill-cli/lock.ts:43-53` 版本阻断映射 `precondition invalid-state`（G03）；`migration.ts:129-135` legacy 族、`:266-281` 计划只读与 mixed-version 拒绝、`:453-497` 事务顺序与失败逆序恢复、`:501-522` 恢复语义；`routes.ts:511-533` 双确认严格校验；`check.ts:192-193` readOnly 恒真；`tests/e2e/migration-recovery.spec.ts:160-190` open+plan 字节不变断言。`recoverProjectMigration` 在 `tests/**` 之外仅定义与导出处命中，无产品入口属实。

### 8.3 门禁复跑回执（2026-11-09）

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node scripts/check-agent-docs.mjs --write-index` | 0 | 重生成 `docs/README.md`（251 篇）；10 条规则全绿 |
| `pnpm docs:check` | 0 | 10 条规则全绿；本轮无首败（默认 Node 已是 v24.11.1；上一轮 Node 22 首败回执保留在 §5） |
| `git diff --check` | 0 | 无空白错误 |

未运行任何产品测试、E2E、视觉、桌面或性能测量；未安装依赖；未提交、未合并、未推送、未建分支。矩阵修正与本节追加均落在本轮新增文档内，§6.2 回滚方式不变（删除新增文件即整体撤销）。

## 9. 2026-11-09 返修（事实、政策归属与计数；不重做盘点）

按主对话返修指令执行，范围与自检见计划 §10（R1～R6）。逐项修正前后：

| 项 | 修正前 | 修正后 | 代码依据 | 证据等级 |
| --- | --- | --- | --- | --- |
| G02 | 「v1 项目 + layout 补丁可把单页写成 v2，API 可达」 | 撤回：合法 v1 页必含 modules，合并后 PageV2Schema.strict 拒收 → schemaFailure 不写盘；残余收窄为「v1 项目内既有 v2 页可写且跳过 block 草稿校验」 | `state.ts:718-726`、`:728-740`；`core-schema/src/page.ts:62`、`:98-110`；`frontmatter.ts:28-47`；`save.test.ts:172-217`（v1 夹具既有 v2 页保存成功的仓内用例） | 静态推导 code-observed；残余事实另有 test-evidenced（本轮未运行）；不称 API 实跑 |
| G09 | 「混合版本可打开、按页分派可显示，迁移拒绝映射 env」 | 分支拆解：v1 打开只用 PageSchema，v2 页跳过并记问题；v2 打开逐页分派，v1 页静默接纳；坏页两分支均跳过记 issues；迁移 mixed-version → env | `state.ts:843-856`、`:884-895`；`skill-cli/src/project.ts:217`、`:187-191`；`migration.ts:274-281`；`server/migration.ts:37-39` | code-observed |
| 政策归属 | G01 写成「两种口径待用户裁决」；Q02 要求重新裁决 v1 可编辑范围 | 三分列：D-227/§11.3-5/6 已定只读；G01/G02 归实现偏差；Q02 撤销，未决 8→7；Q08 选项不含隐式升版 | `adr/0078…:39-42`；`data-model.md:396-398` | doc-policy vs code-observed 分列 |
| 测试计数 | save 18 / import 12 / resolve-blocks 14（口径不明） | 统一静态声明数：19 / 16 / 17（resolve-blocks 展开 22）；11 份全部逐份 grep 复核，无 skip/todo；不保留子集数字；未运行不写通过 | 11 份测试文件声明行逐一计数 | 静态计数，非运行结果 |
| 终态计数 | §8.1 误写「1,109（119 M + 985 ??）」 | 1,109 = 119 M + 990 ??；历史 1,104 = 119 + 985 保留原时点 | `git status --porcelain -uall` 实测 | 命令实测 |
| 过宽摘要 | 「保存不隐式升版、v1 写 v1/v2 写 v2」 | 项目文档保存按 kind 分派（`state.ts:643-652`）；页面保存按合并后 layout 分派（`:719-724`），两者分开陈述 | 同左 | code-observed |

### 9.1 返修验证回执（2026-11-09）

| 命令/复核 | 退出码/结果 |
| --- | --- |
| `node scripts/check-agent-docs.mjs --write-index` | 0；重生成 `docs/README.md`（251 篇），10 条规则全绿 |
| `pnpm docs:check` | 0；10/10（默认 Node v24.11.1，无首败） |
| `git diff --check` | 0 |
| 矩阵 JSON 解析与引用一致性 | 14 缺口 / 7 未决（Q01、Q03～Q08）；entries[].gaps 无悬空；247 条路径引用存在（3 条中文注解 + 1 条 glob 手工拆解复核） |
| HEAD / 分支 | `ef29e08581c124ae2ff48f40c2bfced289c624a0` / `feat/w16-s7-p3-compatibility-inventory`，不变 |
| 终态计数 | 1,109 = 119 modified + 990 untracked（`git status --porcelain -uall`） |
| 保护面 | `pnpm-lock.yaml` `b0433ec6…`、`package.json` `930155f1…`、`family.json` `cc5d0e81…` 与基线一致；registry 0/0/0 `quarantined`；无 `.lock` |

返修未运行产品测试/E2E/桌面/性能，未安装依赖，未提交/合并/推送，未建分支/工作树，未调用子代理，未用 reset/clean/checkout/restore。改动面：五份本轮文档 + ROADMAP 两处授权句 + README 索引；代码、测试、冻结规格、ADR、依赖、registry、保护资产零改动。回滚沿用 §6.2（删五份新增文档即整体撤销），另需撤 ROADMAP 的本轮返修句增量并重跑 `--write-index`。

**结论保持：等待主对话独立验收；S7 未整体完成，W16 未终验，生产未放行。**
