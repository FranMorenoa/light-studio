---
title: W16 S5 性价比阶段执行计划
summary: 在已验收强模型上并行扩展 SSR、资源/snapshot、浏览器与视觉测试，并收敛矩阵、证据与回滚清单
status: living
updated: 2026-11-05
sources:
  - docs/dev/w16-s5-master-acceptance.md
  - docs/dev/w16-s5-handoff-checklist.md
  - docs/dev/w16-s5-evidence.md
  - docs/adr/0072-w16-s5-runtime-and-manifest.md
  - docs/specs/build-output.md
  - docs/specs/checks.md
---

# W16 S5 性价比阶段执行计划

> 用户指令优先于技能默认流程：本阶段不提交、不合并、不推送、不建分支/工作树、不改 HEAD；用并行子代理执行 A/B/C 三个互不重叠写域。计划、总矩阵、总证据、ROADMAP、ARCHITECTURE、文档索引、最终门禁和回滚清单由主线程独占。

**Goal:** 在 `ef29e08` 上仅新增测试与证据：SSR 批量组合、资源最小闭包与 snapshot 保护、浏览器/视觉批量场景；证明 review-only 与生产隔离仍成立，不触碰已验收实现。

**Architecture:** 复用既有真实入口（`renderBlockPage`、`planBlockLocale`、`writeLocale`、`blockBrowserFixture`/`prepareBrowserBuild`、S4 review loader）。测试只读继承快照，写入隔离临时目录或 `dist/.preview`；正式 registry 保持 0 blocks / 0 compositions / 0 fonts。

**Tech Stack:** Node 24、TypeScript 6.0.3、Vitest 5、Playwright 1.64、React SSR、现有 templates/compose/skill-cli；不增加依赖。

**Spec:** ADR-0072 / D-220 / D-221、W16 S5 强模型验收记录、`docs/specs/build-output.md`、`docs/specs/checks.md`。

## 1. 基线与保护边界

- 工作树 `E:/project/code/Photography/w16-s5-block-runtime`，detached HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`；开工时 230 个继承未提交条目（67 M / 163 ??），全部视为 S0–S5 继承成果，禁止覆盖。
- 锁：2026-11-05 排他创建 `.lock`，`mode=session`、`sessionId=w16-s5-cost-20261105-exec`、keeper PID 68484（真实 node 进程，PowerShell + tasklist 双渠道核验存活）、host `Full-champion`；子代理不创建/删除锁，收尾只释放本对话所有物。
- 四棵保护树共 693 文件（design-exports 315 / block-drafts 101 / block-adapted 272 / style-families 5），前像聚合 SHA-256：
  - design-exports `289bf1a2de490502…`
  - block-drafts `40da260a100db8e4…`
  - block-adapted `5d60d9fd12bee44d…`
  - style-families `82aff56e246a9111…`
  - 完整逐文件前像在 `tests/.tmp/w16-s5-cost/protection-before.json`（仅索引，不入库）。
- `family.json` SHA-256 必须保持 `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`；`pnpm-lock.yaml` 必须保持 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`；TypeScript 6.0.3。
- 禁止：提交/合并/推送、改 HEAD、分支/工作树、`reset`/`clean`/`checkout`/`restore`、整文件 HEAD 覆盖、删除或改写 S0–S5 继承产物、触碰其它工作树锁。

## 2. 决策门与取舍（不重开）

1. ADR-0072 / D-220 / D-221 原样消费：项目 schemaVersion 1/2 分派、资源 `renderContractVersion=3`、旧 `RENDER_CONTRACT_VERSION=1` 保留、产物 manifest v2、同快照检查/SSR、staging 摘要验证、提升前重检。
2. `review-only` / `quarantined` 不等于生产准入；正式 registry 保持 0/0/0；85 项真实声明只用于 review/test；16 个拒收块完全隔离，不读入成功输入。
3. 原始 12 份脚本未获执行许可：不接入、不执行、不运行；合成增强模块只验证宿主机制。
4. 字体、许可、字形闭包与人工视觉缺口继续开放；不下载字体、不用 fallback 宣称源稿视觉等价。真实审查图与合成机制图分列。
5. P2-A、S4-B1、D-209 不重开；P3 只阻最终旧项目发布/兼容退出，P4 只阻官方组合上架；S6/S7 不属于本阶段。
6. 不改业务实现、共享运行时、稳定接口、CLI/HTTP 面；测试暴露真实缺陷时只记录证据并先与用户闭环，不顺手修实现。
7. **视觉作用域裁定（主线程工程裁定，非产品决策）**：`PSB_VISUAL_SCOPE=block-runtime` 现有 `testMatch` 只匹配 `block-composed.spec.ts`，会使指定命令对新 spec 显示 0 用例。主线程仅把该正则扩为 `/block-(composed|runtime-batch)\.spec\.ts/`，不动阈值、设备、workers 或基线策略；C 子代理仍不得修改根配置。该修改记入回滚清单。

## 3. 并行写域（子代理唯一允许写入范围）

| 写域 | 新文件 | 覆盖目标 | 明确禁止 |
| --- | --- | --- | --- |
| A | `tests/unit/site-runtime/s5-batch-ssr.test.ts`、`docs/dev/w16-s5-batch-ssr-evidence.json` | 85 个 review-only 声明的 SSR 级批量矩阵：63 indexed / 22 repeat、45 context / 40 works；固定槽与循环槽内容、顺序、重复实例、实际绑定边界；复用 S4 loader | 改实现/契约/保护树；读取 16 拒收块为成功输入；重复 S4 解析级断言 |
| B | `tests/unit/skill-cli/s5-batch-resources.test.ts`、`docs/dev/w16-s5-batch-resources-evidence.json` | 真实 `planBlockLocale` + `writeLocale`：资源最小闭包、语言/页面隔离、资源摘要、生产拒绝、构建时漂移、第一次/第二次 rename 失败对旧合法 dist 字节的保护；五 scope freshness | 改实现；复制算法代替真实入口；写正式 registry；共享固定临时目录 |
| C | `tests/e2e/block-runtime-batch.spec.ts`、`tests/visual/block-runtime-batch.spec.ts`、`tests/visual/baselines/s5-batch-*`（仅新命名）、`docs/dev/w16-s5-batch-browser-evidence.json` | 浏览器顺序、多块/重复实例、无 JS、增强失败隔离/reduced-motion、basePath、本地资源请求与 MIME、真实 review 构建、状态页；真实图与合成图分列 | 改根配置/夹具/实现；`--update-snapshots`；提高阈值；覆盖既有基线；宣称源稿视觉验收 |

子代理共同约束：

- 只写上表文件；开工前不建/不删 `.lock`，不运行 `pnpm check` / `docs:check` / 全量 `pnpm test`（主线程串行负责）。
- 临时目录必须唯一：A 全内存；B 使用 `tests/.tmp/skill-cli/<唯一前缀>-*`；C 使用 `tests/.tmp/s5-batch-e2e-*` / `s5-batch-visual-*`，不得与 `s5-browser`、`s5-visual-synthetic`、`s5-visual-review` 重名。
- 每个文件报告实际命令、退出码、用例数/场景数（分开计数）、首次失败与修复；证据 JSON 记录稳定场景 ID、期望范围、实际执行数、跳过项与 notApplicable。
- 不得以命令参数推定覆盖；不得为通过而弱化断言或跳过用例。

## 4. 只读输入

- 契约与验收：`docs/adr/0072-w16-s5-runtime-and-manifest.md`、`docs/dev/w16-s5-master-acceptance.md`、`docs/dev/w16-s5-handoff-checklist.md`、`docs/dev/w16-s5-evidence.md`、`docs/specs/build-output.md`、`docs/specs/checks.md`。
- 真实声明：`docs/dev/w16-s4-review-content.json`（85 条）、`docs/dev/w16-s3-batch-matrix.json`（101/85/16）。
- 测试支撑：`tests/unit/compose/s4-batch-support.ts`、`tests/support/block-build-fixture.ts`、`tests/support/block-review-build.ts`、`tests/support/block-browser.ts`、`tests/unit/skill-cli/helpers.ts`、`tests/unit/compose/block-helpers.ts`。
- 保护资产：四棵保护树只读；`family.json`、`pnpm-lock.yaml`、`package.json` 只核验不修改。

## 5. 原子步骤

1. 核验路径/HEAD/无锁/keeper 协议，创建 `.lock` + `.w16-s5-cost-keeper.pid`，验证 PID 68484 存活。**已完成**
2. 计算并落盘 693 文件前像、family/lockfile/TS 基线。**已完成**
3. 落盘本计划。**进行中**
4. 主线程最小修改 `playwright.visual.config.ts` 的 block-runtime `testMatch`（仅加入新 spec）。
5. 一次并行派发 A/B/C 三个子代理；返回后逐个检查实际 diff、写入范围、测试数字与证据 JSON。
6. 主线程串行复跑定向测试并核对首次失败记录。
7. 生成 `docs/dev/w16-s5-batch-matrix.json`：汇总 A/B/C 稳定场景 ID、既有覆盖引用、新增覆盖、notApplicable、notExecuted，避免重复记数。
8. 生成 `docs/dev/w16-s5-cost-evidence.md`：命令/退出码/文件数/测试数、首次失败与修复、截图与字体边界、保护复核、锁状态、未完成项。
9. 精确更新 `docs/dev/w16-s5-handoff-checklist.md`、`docs/ROADMAP.md` §2/§4.5；`docs/ARCHITECTURE.md` 必要时追加新 Round，不改历史；运行 `node scripts/check-agent-docs.mjs --write-index` 机械生成 `docs/README.md`。
10. 串行根门禁：定向用例 → `pnpm check` → `pnpm fixtures:verify` → `pnpm docs:check` → E2E → visual → `git diff --check`；`test:desktop` 仅在本阶段实际修改桌面装配时运行，否则明确记未运行。
11. 复算 693 文件后像并与前像比较；核对 family/lockfile/TS、registry 0/0/0、旧 dist 字节证据。
12. 生成精确回滚清单（仅本阶段新增文件 + 精确反向编辑），确认未覆盖继承成果。
13. 全部仓库写入完成后释放本对话 `.lock` 与 keeper（先记录释放前状态，再删除自身文件），释放后不再写仓库。**注意：证据文档需在释放前落盘并注明最终报告将记录释放结果。**
14. 最终报告只声明「性价比阶段具备交回主对话验收条件」，不宣布主对话验收、S5 整体完成或 S6。

## 6. 验证命令（串行，禁止并发共享临时目录）

实际执行 shell 为 Git Bash（POSIX 语法）；若改用 PowerShell，必须写 `$env:NAME='value'`，不得混用。

```bash
pnpm test -- tests/unit/site-runtime/s5-batch-ssr.test.ts
pnpm test -- tests/unit/skill-cli/s5-batch-resources.test.ts
pnpm test -- tests/contracts/boundaries.test.ts tests/unit/i18n/catalog.test.ts tests/unit/site-runtime/blocks.test.ts tests/unit/site-runtime/block-states.test.ts tests/unit/site-runtime/block-review-render.test.ts tests/unit/templates/reinstance-block.test.ts tests/unit/templates/block-output-safety.test.ts tests/unit/skill-cli/block-build.test.ts tests/unit/skill-cli/block-build-failures.test.ts tests/unit/skill-cli/block-admission.test.ts tests/unit/compose/block-history.test.ts
pnpm test -- tests/unit/skill-cli/s5-batch-resources.test.ts tests/unit/site-runtime/s5-batch-ssr.test.ts
pnpm check
pnpm fixtures:verify
pnpm docs:check
PSB_TEST_PORT_BASE=4640 pnpm test:e2e tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts
PSB_VISUAL_SCOPE=block-runtime pnpm test:visual tests/visual/block-composed.spec.ts tests/visual/block-runtime-batch.spec.ts
git diff --check
```

- `pnpm test` 与 `docs:check`、E2E、visual 必须串行；不得并发运行读写 `tests/.tmp` 或 Playwright 输出的命令。
- 视觉新基线只在实跑后人工核对截图、阈值 0.002 与 1366×900 / DPR 1 / dark / reduced-motion 稳定后保留；禁止 `--update-snapshots` 掩盖变化，不提高阈值。
- `pnpm test:desktop` 本阶段预期未修改桌面装配，默认不运行并在证据中记明；若实际改动则补跑。

## 7. 失败处理

1. 任何失败先记录完整命令、退出码、首个失败用例与堆栈摘要，不掩盖、不重试掩盖。
2. 断言失败先判断是测试假设错还是继承实现缺陷：测试假设错只改本阶段测试 hunk；继承实现缺陷不得顺手修改，记录证据与影响并先与用户闭环。
3. 临时目录残留导致 ENOENT/占用：串行清理本阶段唯一前缀后重跑，不动其它阶段的 `tests/.tmp` 内容。
4. 格式/lint 失败只对本阶段文件执行 `prettier --write` / 精确修复，不批量格式化继承产物。
5. 视觉像素差异先查字体栈、视口、服务资源与截图稳定性；不得用提高阈值或更新基线规避。
6. 需要产品/架构决策时停止该分支，按用户要求先记录方案、影响、阻断范围与建议，处理完毕再交卷。

## 8. 回滚

只撤销本阶段自己的增量：

- 删除：`tests/unit/site-runtime/s5-batch-ssr.test.ts`、`tests/unit/skill-cli/s5-batch-resources.test.ts`、`tests/e2e/block-runtime-batch.spec.ts`、`tests/visual/block-runtime-batch.spec.ts`、新增的 `tests/visual/baselines/s5-batch-*`、三份 A/B/C 证据 JSON、本计划、总矩阵、总证据。
- 精确反向编辑：`playwright.visual.config.ts`（仅 testMatch 一行）、`docs/ROADMAP.md`（仅新增段落）、`docs/ARCHITECTURE.md`（仅新增 Round）、`docs/dev/w16-s5-handoff-checklist.md`（仅本阶段增补）、`docs/README.md`（重新机械生成）。
- 删除新增文件前核对与本清单摘要一致且无后续修改；不使用 `reset`/`clean`/`checkout`/`restore`，不整文件恢复，不触碰 S0–S5 继承成果与保护树。
- 回滚后重跑 `node scripts/check-agent-docs.mjs --write-index` 与 `pnpm docs:check` 恢复索引一致。

## 9. 验收清单

- [ ] A：85 声明全部有稳定场景 ID；63/22、45/40 分类计数自洽；16 拒收零成功输入；SSR 顺序/重复实例/绑定边界有断言。
- [ ] B：真实入口覆盖最小资源闭包、语言/页面隔离、摘要、生产拒绝、构建漂移、两次 rename 失败；旧合法 dist 字节前后完全一致。
- [ ] C：E2E 与视觉均实际执行；真实 review 构建与合成机制分列；无 JS、basePath、MIME、增强失败隔离、reduced-motion、状态页有断言；新基线人工核对。
- [ ] 总矩阵区分场景数与测试数，notApplicable / notExecuted 明确。
- [ ] `pnpm check`、`fixtures:verify`、`docs:check`、E2E、visual、`git diff --check` 全部通过（或未跑项有明确归属）。
- [ ] 693 文件前后聚合与逐文件 SHA 一致；family.json / lockfile / TS 6.0.3 不变；registry 0/0/0 quarantined。
- [ ] 回滚清单精确，未覆盖继承成果；锁按归属释放。
- [ ] 无待处理 S5 决策；结论仅为「具备交回主对话验收条件」。
