---
title: W16 S7 P3 v1 兼容与显式升级盘点交接
summary: 交接 P3 只读盘点的已确认事实、证据入口、未决事项与后续最小动作；S7 未整体完成、生产未放行
status: living
updated: 2026-11-09
sources:
  - docs/dev/w16-s7-p3-compatibility-inventory-plan.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-compatibility-inventory-evidence.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/specs/project-layout.md
---

# W16 S7 P3 v1 兼容与显式升级盘点交接

## 1. 本轮交付

| 文件 | 作用 |
| --- | --- |
| `docs/dev/w16-s7-p3-compatibility-inventory-plan.md` | 目标、取舍、范围、原子步骤、验证、切片、验收 |
| `docs/dev/w16-s7-p3-compatibility-matrix.json` | 24 个入口 × v1/v2 行为、写盘面、隐式升级、确认、测试、缺口；8 类 legacy 面；11 个测试文件（静态声明计数）；14 项缺口；7 项未决（2026-11-09 返修：Q02 撤销归实现偏差，G02 收窄，G09 分支补齐） |
| `docs/dev/w16-s7-p3-compatibility-inventory-evidence.md` | 关键代码链、契约对照、测试覆盖、缺口与无法回答的问题 |
| `docs/dev/w16-s7-p3-compatibility-inventory-handoff.md` | 本文件 |
| `docs/records/2026-11-08-w16-s7-p3-compatibility-inventory-工作树手记.md` | 基线、继承、阻断与待拍板、验证与回滚 |

`docs/ROADMAP.md` 只做三处授权句最小同步（P3 盘点段、W14「已验收（仅文件级）」、§4.5 S7 条目补记）；`docs/README.md` 由 `--write-index` 重生成。未改代码、测试、冻结规格、ADR、registry、依赖、产品锁语义。

验证回执：`node scripts/check-agent-docs.mjs --write-index` EXIT 0（251 篇、10 条规则全绿）；`pnpm docs:check` 首跑 EXIT 1 `ERR_PNPM_BAD_RUNTIME_VERSION`（默认 Node v22.22.2，项目要求 >=24.11.0 <25），以 Node 24.11.1 重跑 EXIT 0（10/10）；`git diff --check` EXIT 0；保护面三哈希与基线一致，`git status --porcelain -uall` 1,109 项（1,104 继承 + 5 新增）。

2026-11-09 返修回执：三门禁复跑均 EXIT 0（Node v24.11.1，无首败）；矩阵 14 缺口 / 7 未决、247 条引用存在、无悬空 gaps 引用；终态 1,109 = 119 modified + 990 untracked；HEAD 不变、三保护哈希一致、registry 0/0/0 quarantined、无 `.lock`；未运行产品测试，未安装依赖，未提交。

## 2. 已确认事实（可直接引用）

1. **打开/预览/检查不写项目源文件**：`open` 只读（`state.ts:341-357`），`check` 常量 `readOnly:true` 且不取锁（`check.ts:192-193`），预览只写 `dist/.preview`（`state.ts:498-529`）。open+plan 的 project/page/asset 字节不变有 E2E（`migration-recovery.spec.ts:160-190`）。
2. **项目文档保存不隐式升版；页面保存是另一套分派**：项目保存按当前文档 `kind` 选 schema 与 writer（`state.ts:643-652`），v1 写 v1、v2 写 v2，`schemaVersion` 字面量挡住升版。页面保存按合并后是否含 `layout` 选 schema（`state.ts:719-724`）：合法 v1 页（必含 `modules`）加 `layout` 被 `PageV2Schema.strict` 拒收、不写盘（静态推导，原「单页升版」论断已撤回）；v1 项目内既有 v2 页可写且跳过 block 草稿校验（`save.test.ts:172-217` 仓内用例，本轮未运行）。
3. **v1 仍可写多个面（已定只读政策的实现偏差）**：站点设置（含 `basePath`）、导航、页面建/复制/删/撤下、作品/合集建删；v1 夹具上有保存成功测试（`save.test.ts:383-405`、`:427-499`）。D-227/§11.3-5/6 已定「v1 维持只读」，该现状是偏差（G01），不是政策许可。
4. **v2 写入面更窄**：页面与组合可写；素材导入、作品/合集、发布、导出、模板换版在 v2 被版本门拒绝。前三者的失败形态是 `precondition invalid-state`（`lock.ts:43-52`），不是版本/只读提示。
5. **显式升级只在 Studio**：`/api/migration/plan` + `/api/migration/apply`；要求 `confirm:true` 与 `allowLegacyStyleFamily:true`；计划在实例内、绑定 root；源变更拒绝且不覆盖（`routes.ts:511-533`、`migration.ts:387-412`）。
6. **事务与恢复**：preimage 写 `.txn/<id>/preimage`，`project.json` 最后写，失败逆序恢复；`recoverProjectMigration` 只被测试调用，无产品入口（`migration.ts:453-497`、`:501-522`）。
7. **迁移产物固定 legacy 族**：`{id:'legacy', version:'0.0.0-legacy'}`（`migration.ts:129-135`）；仓内只有 `black-gold`（0/0/0 quarantined），无切换族入口。
8. **legacy 资源分两类**：v1 读取/渲染/模板/检查可随窗口结束退场；`system.legacy-module`/`system.legacy-body` 是已迁移 v2 项目的正式载体，**不能**随 v1 一起删。

## 3. 事实边界

- `code-observed`：本轮读到实现分支与写盘点，未运行产品测试。
- `test-evidenced`：只表示仓内测试有该断言；本轮没有执行它们（盘点阶段本树无 `node_modules`；收尾验证时 `pnpm docs:check` 触发 pnpm 自动安装，生成了 gitignored 的 `node_modules`，但测试仍未运行）。
- `doc-policy`：ADR/冻结规格要求；不自动证明实现符合。
- `inference`：G08（提交窗口）与 G14（只读证据范围）是推断，不是实测。
- 未判定：兼容窗口、退场触发、用户告知、数据保留期限、v2 写入范围、升级后族归属、恢复材料归属、混合版本修复策略。「v1 是否允许继续编辑/发布」**不在未决之列**——D-227 已定只读方向，实现现状归偏差（G01）。

## 4. 未决事项与所需输入

| # | 事项 | 需要谁 | 缺少的证据 |
| --- | --- | --- | --- |
| Q01 | 兼容窗口时长、退场触发、告知、保留、回滚 | 用户 | 产品决策；受影响项目规模与告知渠道 |
| Q03 | v2 写入面是否含素材/作品/合集 | 产品 + 规格 | v2 编辑范围定义；错误文案 |
| Q04 | 升级后风格族归属与采用路径 | 用户 + P3/P4 | 官方族清单与审核结论 |
| Q05 | 恢复材料放 `migrations/` 还是 `.txn` | 架构 | 隐私/体积评估；跨机恢复需求 |
| Q06 | 迁移是否必须产生 Git 记录 | 架构/产品 | 与「保存 = 一次 commit」的关系 |
| Q07 | 恢复入口与冲突策略 | 产品 | 用户场景与交互 |
| Q08 | 混合版本修复策略 | 产品/架构 | 修复路径与诊断归属；选项不含隐式升版 |

Q02 已撤销（2026-11-09 返修）：v1 只读方向已由 D-227 与 §11.3-5/6 定案，无需再裁决；原问题的事实内容归入 G01 实现偏差。

## 5. 后续最小动作（建议，不代拍板）

1. G01/G02 按已定只读方向列入后续修复轮（收口 v1 写入口、页面写路径项目版本门）；不需要用户重新裁决只读方向，本轮不改代码。
2. 裁决 Q04：它决定升级入口是否应在官方族可用前对用户开放，或只作为结构迁移保留。
3. Q03 与 Q04 一起裁决：v2 若不能导入照片，升级后的产品可用性不完整。
4. Q05/Q06/Q07 属于迁移协议的收口，建议合并成一个 ADR，避免三处分叉。
5. Q08 混合版本修复策略保持未决；选项限于回退页面到 v1、显式确认后的修复迁移、人工介入，不含隐式升版。
6. 在窗口与退场结论出来前，**不要**删除 `system.legacy-*`、v1 reader、v1 模板或 `tests/fixtures`。

## 6. 复验入口

- 矩阵：`docs/dev/w16-s7-p3-compatibility-matrix.json`（`entries[].facts[].level/ref`）。
- 证据：`docs/dev/w16-s7-p3-compatibility-inventory-evidence.md` §3～§9。
- 基线：`docs/records/2026-11-08-w16-s7-p3-compatibility-inventory-工作树手记.md` §1。
- 关键代码：`packages/project-io/src/migration.ts`、`packages/project-io/src/lock.ts`、`apps/studio/src/server/{state,content,import,migration}.ts`、`packages/skill-cli/src/{block-source,project}.ts`。

## 7. 状态声明

**S7 未整体完成，W16 未终验，生产未放行。** P3 兼容窗口与退场条件仍待裁决；P4 来源/许可/资产审核未完成，`black-gold` 仍 `quarantined` / 0 blocks / 0 compositions / 0 fonts；来源许可、字体/字形闭包、人工视觉、生产准入、安装器/SmartScreen 人工验收继续开放。
