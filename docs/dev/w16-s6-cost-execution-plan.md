---
title: W16 S6 性价比阶段执行计划
summary: 在已验收强模型契约上并行补服务、编辑器与浏览器/视觉三域批量测试，并收敛矩阵、证据与交接
status: living
updated: 2026-11-05
sources:
  - docs/dev/w16-s6-master-acceptance.md
  - docs/dev/w16-s6-strong-execution-plan.md
  - docs/dev/w16-s6-strong-evidence.md
  - docs/adr/0073-w16-s6-studio-catalog-api.md
  - docs/adr/0074-w16-s6-shared-read-surfaces.md
  - docs/adr/0075-w16-s6-editor-write-and-resource-boundary.md
  - docs/adr/0076-w16-s6-compositions-and-migration-surface.md
  - docs/adr/0077-w16-s6-preview-resource-mount.md
  - docs/dev/w16-s5-cost-execution-plan.md
---

# W16 S6 性价比阶段执行计划

> 用户指令优先：本阶段不提交、不合并、不推送、不建分支、不改 HEAD；用并行子代理执行服务/API/CLI、编辑器、浏览器/视觉三个互不重叠写域。计划、总矩阵、总证据、交接文档、ROADMAP、ARCHITECTURE、文档索引、最终门禁和回滚清单由主线程独占。

**Goal：** 在 `ef29e08` 与已验收 S6 强模型契约之上只新增测试与证据：把「资源隔离、严格校验、失败不留部分写入、组合安装/导出、迁移源保护、复制隔离、v1/v2 边界、空态、构建预览竞争、代表性浏览器/视觉流程」里尚无断言的缺口补上，区分既有覆盖与新增覆盖，不重复计数，不改 S6 业务实现。

**Architecture：** 复用既有真实入口与夹具：服务端走 `createStudioServer` 真实 HTTP（`tests/unit/studio/server/helpers.ts`），族夹具走 `setupFamily`/`buildBlock`（`tests/unit/templates/block-helpers.ts`），编辑器模型直接调 `block-editor-model.ts` 纯函数，浏览器/视觉用独立成本夹具脚本自建 v2 项目与族根（approved + quarantined 并存 + 无 layout 旧页）。正式 registry 不入任何测试生产根。

**Tech Stack：** Node 24、TypeScript 6.0.3、Vitest 5、Playwright 1.64、React；不增依赖、不升 TypeScript。

## 1. 基线与保护边界

- 工作树 `E:/project/code/Photography/w16-s6-studio`，detached HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。开工时工作树含 S0–S6 继承与主对话验收成果（数百条修改/未跟踪条目），全部视为基线，禁止覆盖、禁止回滚。
- 锁：2026-11-05 排他创建 `.lock`，`mode=session`、`sessionId=w16-s6-cost-20261105-exec`、keeper PID 21232（真实 node 进程，tasklist 核验存活）、host `Full-champion`；首次启动因设备文件打开失败崩溃过一次，已清理陈旧锁后重启并复核。子代理不创建/删除锁；收尾只释放本对话所有物。
- 四棵保护树共 693 文件，前像聚合 SHA-256（本阶段口径：逐文件哈希按排序串联后再哈希）：
  - `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`
  - 逐文件前像在 `tests/.tmp/w16-s6-cost/protection-before.json`（gitignored，不入库）。
- `apps/site-runtime/style-families/black-gold/family.json` 开工核验：status `quarantined`、blocks/compositions/fonts 均 0；SHA-256 前 16 位 `cc5d0e813c0ef7c3`（与 S5/S6 记录一致）。
- `pnpm-lock.yaml` 开工核验 SHA-256 前 16 位 `b0433ec6dfeebff5`（与 S5/S6 记录一致；相对 `ef29e08` 的 43 行新增为 S0–S5 继承的适配器依赖，属基线，不在本阶段改动）。TypeScript 6.0.3。
- 禁止：提交/合并/推送、改 HEAD、分支/工作树、`reset`/`clean`/`checkout`/`restore`、整文件 HEAD 覆盖、删除或改写 S0–S6 继承产物、触碰其它工作树锁、改原始设计稿、生产准入、字体/许可、渲染器、server/Studio 业务实现、执行原始 12 份脚本、下载字体。

## 2. 决策门与取舍（不重开）

1. ADR-0073～0077 / D-222～D-226 原样消费：只读目录 API、共享读取面、编辑器写入与资源边界、组合/迁移面、预览资源挂载。
2. 正式 registry 继续 `quarantined` 0/0/0；review/quarantined 资源不得进入任何测试的生产根；测试族根全部放在 `tests/.tmp` 隔离目录。
3. P3 只阻旧项目最终发布/兼容退出；P4 只阻官方组合上架；来源许可、字体、人工视觉与生产准入不是本阶段前置。不替用户决定，不写成本轮阻塞。
4. 测试暴露疑似产品缺陷时：保留最小可复现失败与准确日志，停止该缺陷范围，不改业务实现，交主对话决定返修路径。仅为记录现状而写的「现状断言」必须在证据中标注「记录现状，非认可」。
5. 不运行全量 E2E/视觉/性能测量；视觉新基线只新增并人工核对，不得更新阈值或覆盖旧基线。
6. `pnpm test:desktop` 本阶段未改桌面装配，不运行，证据中记明未运行原因。

## 3. 测试缺口与既有覆盖（开工前实测盘点，不预设数字）

既有覆盖（继承，独立统计，不重复计数）：

- 服务域 `tests/unit/studio/server/`：blocks 2 用例（quarantined 族缺席、approved 返回声明）；compositions 4 用例（approved 配方、缺块清单剔除、kind/slot 不兼容剔除、POST 用例拒绝）；block-save 1 用例（未知参数/不兼容绑定/错误 page kind/重复实例拒绝且保字节、CLI 同码、导出配方剥实例 ID 与绑定实体）；migration 2 用例（源变更拒绝保字节、计划只读+确认门+可恢复应用）；v2-page 1 用例（v2 打开无旧 modules）；style-family-roots 2 用例（稳定排序、空目录）。
- 复制域 `tests/unit/studio/server/content-write.test.ts`：v2 复制重建实例 ID、仅重映射本页锚点、外部/跨页引用不改写。
- 编辑器域 `tests/unit/studio/ui/`：block-editor-model 5 用例（ULID 唯一+族/kind/摘要过滤、v2 读写不回混 modules、安装默认参数无配方依赖、替换保 ID 与兼容绑定、移动保身份且产出合法 v2）；block-components 5 用例（缺图绑定定位、两处空态同 draft、真实空库、有序列表+键盘说明、递归参数控件）；focus-after-delete 11 用例（焦点助手）；latest-build 4 用例（在途失败后补构、排定期间不重复启动、一在途+一待构+旧 buildId 忽略、POST 前事件缓冲+失败后继续）。
- 浏览器/视觉：`tests/e2e/block-editor.spec.ts` 2 条（组合安装编辑/保存重开/真实预览/诊断定位、后退未保存保护）；`tests/visual/block-editor.spec.ts` 1 场景 4 张（空态/非空/900 窄屏/390 预览）。

新增覆盖（本阶段三写域，写域互斥）：

| 域 | 场景 ID | 缺口 | 落点 |
| --- | --- | --- | --- |
| A | S6C-SRV-01 | 多生产根并存隔离：approved 与 quarantined 两根同时注入，两目录接口都只列 approved | 新文件 |
| A | S6C-SRV-02 | 非 approved 非 quarantined 的第三种准入状态（若存在）同样不出目录；不存在则记 notApplicable | 新文件 |
| A | S6C-SRV-03 | 严格保存反例补齐：族中不存在的 blockId、未声明的 variantId，拒绝且保字节（既有用例只盖参数/绑定/kind/重复实例） | 新文件 |
| A | S6C-SRV-04 | 关系类问题可存草稿：缺必需绑定保存成功，CLI 检查同轮报缺绑定码 | 新文件 |
| A | S6C-SRV-05 | 组合导出前置：v1 项目导出拒绝、站点风格族与目录不匹配（摘要漂移）拒绝，均不落配方文件 | 新文件 |
| A | S6C-SRV-06 | 用户配方文件失效（引用不存在块）时目录读取的如实行为（记录现状断言，标注非认可） | 新文件 |
| A | S6C-SRV-07 | 迁移计划待定态绑定：重复出计划使旧计划号失效；跨根应用被拒（按实现核对后断言） | 新文件 |
| B | S6C-UI-01 | 组合安装完整语义：配方参数覆盖默认、context 输入默认当前作品绑定、chrome 随配方替换、已有块保持在前、新实例全部新 ID | 新文件 |
| B | S6C-UI-03 | v1 兼容读取不隐式升级（界面层）：无 layout 草稿渲染只读摘要，无任何板块编辑/保存控件 | 新文件 |
| B | S6C-UI-04 | 参数/绑定更新纯函数语义：null 移除绑定、合并保留兄弟键、不改其它实例 | 新文件 |
| B | — | 撤销删除身份断言：恢复逻辑在组件内部状态（闭包），单测无 DOM 交互能力且不可增依赖，单位层 notApplicable；身份断言移交 C 域真实浏览器（S6C-E2E-04） | 记录于矩阵 |
| C | S6C-E2E-01 | 真实浏览器中 quarantined 族的块与组合对库与选择器不可见（夹具含其资源但不入生产清单） | 新 spec + 专用配置 |
| C | S6C-E2E-02 | 真实浏览器打开无 layout 旧页：只读摘要、无编辑控件、离页不改文件字节 | 新 spec + 专用配置 |
| C | S6C-E2E-03 | 浏览器复制 v2 页：界面流程后源页字节不变、副本实例 ID 全新（本页锚点深校验归既有服务端覆盖） | 新 spec + 专用配置 |
| C | S6C-E2E-04 | 浏览器删除→撤销：恢复后行实例 ID 与顺序与删除前一致（继承 E2E 只断言计数与焦点，未断言身份） | 新 spec + 专用配置 |
| C | S6C-VIS-01 | 组合选择器展开态新截图（新基线，人工核对） | 新 spec + 专用配置 |
| C | S6C-VIS-02 | 保存失败诊断态新截图：失效字段组与诊断行（新基线，人工核对） | 新 spec + 专用配置 |
| C | S6C-VIS-03 | 旧页只读摘要态新截图（新基线，人工核对） | 新 spec + 专用配置 |

不适用 / 未执行（预计，按实际执行修正）：

- 「保存→重开 v2 写边界」服务端另测：既有 v2-page + 模型读写用例 + E2E 重开已覆盖，notApplicable（避免重复计数）。
- 「旧 buildId 不覆盖新预览」浏览器层复验：既有 latest-build 单测覆盖队列竞争，浏览器层不重复建竞争用例，notApplicable。
- P3/P4、来源许可、字体、人工视觉、生产准入、全量 E2E/视觉、性能测量、桌面装配：未执行，理由见 §2。

## 4. 并行写域（子代理唯一允许写入范围）

| 写域 | 新文件 | 禁止 |
| --- | --- | --- |
| A 服务/API/CLI | `tests/unit/studio/server/s6-cost-server.test.ts`、`docs/dev/w16-s6-cost-server-evidence.json` | 改共享 helper（含 `tests/unit/studio/server/helpers.ts`）、业务代码、配置、总矩阵；不动其它测试文件 |
| B 编辑器 | `tests/unit/studio/ui/s6-cost-editor.test.tsx`、`docs/dev/w16-s6-cost-editor-evidence.json` | 改共享 UI 模型/组件、`client-fixture.ts`、业务代码、配置、总矩阵；不动其它测试文件 |
| C 浏览器/视觉 | `tests/e2e/block-editor-cost.spec.ts`、`tests/e2e/prepare-block-editor-cost.mjs`、`tests/visual/block-editor-cost.spec.ts`、`playwright.block-editor-cost.config.ts`、`playwright.block-editor-cost.visual.config.ts`、`tests/visual/baselines/s6-cost-*`（仅新命名）、`docs/dev/w16-s6-cost-browser-evidence.json` | 改既有配置（`playwright.block-editor*.config.ts` / `playwright.config.ts` / `playwright.visual.config.ts`）、既有 spec、既有基线、共享 support（含 `studio-block-fixture.ts`）、业务与产品配置；不得 `--update-snapshots` 更新旧基线 |

子代理共同约束：

- 只写上表文件；开工前后都不建/不删/不碰 `.lock`；不运行 `pnpm check` / `pnpm docs:check` / `pnpm fixtures:verify` / 全量 `pnpm test`（主线程串行负责）。
- 临时目录唯一：A 用 `tests/.tmp/studio-server/s6-cost-*` 前缀；C 用 `tests/.tmp/e2e-block-editor-cost` 与 `tests/.tmp/e2e-block-families-cost`；不得与既有 `s5-*`、`e2e-block-editor`、`e2e-block-families` 重名。
- 每域证据 JSON 记录：实际命令与退出码、稳定场景 ID 与期望、实际执行数、跳过与 notApplicable 及理由、首次失败与修复过程、对实现的核对结论（先读实现再断言，不臆测码值）。
- 不得为通过而弱化断言、跳过用例或提高阈值；现状断言必须标注「记录现状，非认可」。
- A、B 并行运行 Vitest（互不共享临时目录）；C 并行运行自己的 Playwright（端口段用 `PSB_TEST_PORT_BASE=4780` 显式错开，与其它树隔离）。三者互不触碰对方文件。

## 5. 只读输入

- 契约与验收：`docs/adr/0073～0077`、`docs/dev/w16-s6-master-acceptance.md`、`docs/dev/w16-s6-strong-evidence.md`、`docs/dev/w16-s6-files.json`。
- 规格：`docs/specs/data-model.md`（不变量）、`docs/specs/template-contract.md`（准入状态枚举）、`docs/specs/diagnostics.md`（code 表）、`docs/architecture/studio-http.md`（接口契约）。
- 测试支撑（只读复用）：`tests/unit/studio/server/helpers.ts`、`tests/unit/templates/block-helpers.ts`、`tests/unit/skill-cli/helpers.ts`、`tests/support/block-build-fixture.ts`、`tests/unit/studio/ui/client-fixture.ts`。
- 实现核对入口（只读）：`apps/studio/src/server/{catalog,compositions,migration,style-family-roots,routes,state}.ts`、`apps/studio/src/server/content.ts`（复制）、`apps/studio/src/ui/features/page-editor/block-editor-model.ts`、`BlockEditorView.tsx`、`LegacyPageSummary.tsx`、`PageEditorPage.tsx`、`packages/skill-cli` 生产目录加载面。

## 6. 原子步骤

1. 核验路径/HEAD/锁/保护树前像/registry/依赖指纹。**已完成**
2. 落盘本计划。**已完成**
3. 一次并行派发 A/B/C 三个子代理（互不重叠写域）。**已完成**
4. 返回后逐个审查：实际 diff 只落在声明写域、测试真实执行、场景 ID 与证据 JSON 对得上、现状断言有标注。**已完成（含主线程集成修复：B 夹具补 content 字段、A 移除未用导入、C 内联类型与两处描述笔误、tsconfig.lint.json 登记两份新配置、四个新文件格式化）**
5. 主线程串行复跑三域定向测试与既有回归，核对首败记录。**已完成（定向命令经实测等同全量单测，合并为一次全量复跑；197 文件 2926 通过 + 1 跳过）**
6. 生成 `docs/dev/w16-s6-cost-matrix.json`：既有覆盖、新增覆盖、notApplicable、notExecuted 分列，场景 ID 稳定且映射测试文件与断言。**已完成**
7. 生成 `docs/dev/w16-s6-cost-evidence.md`：全部命令/退出码/测试数、首败与修复、视觉新基线人工核对结论、保护复核、锁状态、未执行项及理由。**已完成**
8. 更新 `docs/ROADMAP.md` §2/§4 与 `docs/ARCHITECTURE.md` §13 Round 70，`node scripts/check-agent-docs.mjs --write-index` 机械生成 `docs/README.md`；落盘 `docs/dev/w16-s6-handoff.md`。**已完成**
9. 串行根门禁全部退出 0：`pnpm check`（4 轮迭代：类型/lint/格式首败已精确修复）→ `pnpm docs:check` → `pnpm fixtures:verify` → `git diff --check`；`test:desktop` 不运行（未改桌面装配）。**已完成**
10. 复算 693 文件后像与前像逐文件比对一致（diff/added/removed 均 0，聚合 SHA 一致）；family/lockfile 指纹不变；registry 0/0/0 quarantined。**已完成**
11. 全部仓库写入完成后释放本对话 `.lock`（keeper 21232 终止 + 锁文件移除），释放结果记入证据文档。**已完成**
12. 最终报告只声明「性价比阶段具备交回主对话验收条件」；待拍板 0 项。**已完成（见最终对话报告）**

## 7. 验证命令（串行，禁止并发共享临时目录/端口）

```bash
pnpm test -- tests/unit/studio/server/s6-cost-server.test.ts
pnpm test -- tests/unit/studio/ui/s6-cost-editor.test.tsx
pnpm test -- tests/unit/studio/server/blocks.test.ts tests/unit/studio/server/compositions.test.ts tests/unit/studio/server/block-save.test.ts tests/unit/studio/server/migration.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/style-family-roots.test.ts tests/unit/studio/ui/block-editor-model.test.ts tests/unit/studio/ui/block-components.test.ts tests/unit/studio/ui/latest-build.test.ts tests/unit/studio/server/content-write.test.ts
PSB_TEST_PORT_BASE=4780 pnpm test:e2e -c playwright.block-editor-cost.config.ts
PSB_TEST_PORT_BASE=4780 pnpm test:visual -c playwright.block-editor-cost.visual.config.ts
pnpm check
pnpm docs:check
pnpm fixtures:verify
git diff --check
```

- 视觉基线先实跑生成（新命名）并人工核对截图后再作比对运行；禁止 `--update-snapshots` 更新旧基线；不提高阈值。
- `pnpm test:desktop` 未改桌面装配，不运行；证据记明。

## 8. 失败处理

1. 任何失败先记录完整命令、退出码、首个失败用例与堆栈摘要，不掩盖。
2. 区分测试假设错与继承实现缺陷：前者只改本阶段测试；后者停止该范围，保留最小复现与日志，交主对话返修，不顺手改实现。
3. 临时目录/端口冲突：只清理本阶段唯一前缀，不动其它阶段 `tests/.tmp` 内容。
4. 格式/lint 失败只对本阶段新文件精确修复。
5. 视觉差异先查字体栈、视口、服务资源与截图稳定性，不得用提高阈值或更新基线规避。

## 9. 回滚

只撤销本阶段自己的增量：

- 删除：三域新测试文件与专用配置/夹具脚本/新基线（`s6-cost-*`）、三份域证据 JSON、本计划、总矩阵、总证据、交接文档。
- 精确反向编辑：`docs/ROADMAP.md`（仅新增段落）、`docs/ARCHITECTURE.md`（仅新增 Round，如有）、`docs/README.md`（重新机械生成）。
- 不使用 `reset`/`clean`/`checkout`/`restore`，不整文件恢复，不触碰 S0–S6 继承成果与保护树。
- 回滚后重跑 `node scripts/check-agent-docs.mjs --write-index` 与 `pnpm docs:check` 恢复索引一致。

## 10. 验收清单

- [x] 三域场景 ID 与断言一一映射，既有/新增分开统计，无重复计数。（17 场景 / 20 条新增用例；继承引用服务域 12 条声明、界面域 24 条、浏览器 2 条 E2E + 1 场景 4 张）
- [x] 子代理写域互斥，主线程已审查全部 diff 与真实测试输出。
- [x] 强模型实现、已批准 ADR、保护资产、正式 registry、依赖锁无非授权变化（693 文件前后一致；family/lockfile 指纹一致；registry 0/0/0 quarantined）。
- [x] `pnpm check`、`pnpm docs:check`、`pnpm fixtures:verify`、`git diff --check` 通过（check 前 3 轮首败已如实记录并精确修复）。
- [x] `pnpm test:desktop` 未运行且理由成立（未改桌面装配）。
- [x] 视觉新基线只新增（3 张 s6-cost-*）并经主线程逐张人工核对。
- [x] 待处理事项按「阻断本轮性价比阶段」与「只阻后续生产/发布」分列归属；待拍板项 0 项（五条现状观察归属主对话后续评估，不阻断）。
- [x] 结论仅为「性价比阶段具备交回主对话独立验收条件」，不宣称 S6 整体完成、生产资产准入或进入 S7。
