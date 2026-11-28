---
title: W16 S7 性价比阶段执行计划
summary: 在已验收的 S7 工程终验最小闭环上，按四个互不重叠写域并行扩展迁移恢复、桌面资源闭包、资源计量与浏览器/视觉测试，只产出测试与证据，不碰业务实现与准入政策
status: living
updated: 2026-11-07
sources:
  - docs/dev/w16-s7-master-acceptance.md
  - docs/dev/w16-s7-strong-execution-plan.md
  - docs/dev/w16-s7-strong-evidence.md
  - docs/dev/w16-s7-acceptance-matrix.json
  - docs/dev/parallel-worktrees.md
  - docs/specs/performance.md
  - docs/dev/testing.md
---

# W16 S7 性价比阶段执行计划

> **历史执行计划。** 已完成的测量和测试按各自证据使用，不覆盖新首发候选的验证；现行任务按[首发任务书](w16-first-release-stage-brief.md)。

> 用户指令优先：本阶段**只做测试、测量与证据整理**。不提交、不合并、不推送、不建分支、不改 HEAD；
> 不宣布 S7 整体完成、W16 终验或生产放行。计划、总矩阵、总证据、交接文档、ROADMAP、文档索引、
> 全部门禁与最终报告由主线程独占。

**Goal：** 在 detached `ef29e08` 与已验收的 S7 工程终验最小闭环之上，把四类「已有机制、缺少批量断言」
的缺口补成可重复的测试与原始证据：迁移恢复的幂等与新编辑保护、桌面资源闭包的打包侧对账、
按页资源计量与 B-02 方差、S7 浏览器/视觉的稳定性与零远程断言。既有覆盖与本阶段新增覆盖分列，
不重复计数，不改任何业务实现。

**Architecture：** 全部复用既有真实入口，不新建 harness：迁移域直接调 `packages/project-io` 的
`planProjectMigration` / `applyProjectMigration` / `recoverProjectMigration` 与真实 Studio HTTP；
桌面域读 `electron-builder.yml` + `packagedLayout` + `startPackagedApi` 的假内核握手；
计量域走 `scripts/measure.vitest.config.mjs`（`tests/perf/**` 自动被既有入口捞起）；
浏览器/视觉域复用 `blockBrowserFixture` 与既有 `PSB_VISUAL_SCOPE` 项目。

**Tech Stack：** Node 24.11.1、TypeScript 6.0.3、Vitest 5.0.5、Playwright 1.64.1；不增依赖、不升 TypeScript。

## 0. 开工核验回执（2026-11-07，写入前完成）

- 工作树 `E:/project/code/Photography/w16-s7-acceptance-cost`；`git rev-parse HEAD` =
  `ef29e08581c124ae2ff48f40c2bfced289c624a0`；`rev-parse --abbrev-ref HEAD` = `HEAD`（detached）。
- 继承基线：`git status --porcelain` 共 **1,074** 个变更（114 已跟踪修改 + 960 未跟踪），
  与主对话核验的展开态文件数一致；本阶段未 `reset` / `clean` / `checkout` / `restore`，
  未以 HEAD 覆盖任何继承文件。
- 保护资产：`apps/site-runtime/{design-exports,block-drafts,block-adapted,style-families}` 四前缀
  **693** 文件 / **6,678,906** 字节，聚合摘要
  `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（口径：路径默认字典序 +
  仅拼接逐文件 SHA-256 十六进制串再取 SHA-256），与 S6/S7 记录逐字一致。
- `pnpm-lock.yaml` SHA-256 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`；
  仓库 `typescript` 声明 6.0.3、`node_modules` 实装 6.0.3。
- `apps/site-runtime/style-families/black-gold/family.json` SHA-256
  `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`，`provenance.status=quarantined`，
  blocks / compositions / fonts 均 **0**。
- **锁**：本树 `.lock` 开工前不存在；由常驻 keeper 进程以 `wx` 原子创建，session
  `w16-s7-cost-20261107-exec`，keeper PID 8828（`process.kill(pid,0)` 存活核验通过）。
  `templates-w14/.lock` 与其它工作树锁未触碰。
- **流程偏差披露**：主对话筹备期在告知「先取锁」之前已完成只读核验与本计划之外的准备工作；
  本阶段正式写入（含依赖安装）一律在本树 `.lock` 取得之后进行。偏差如实记入证据文档。
- 依赖：本工作树开工时**无 `node_modules`**，为运行测试执行一次 `pnpm install --frozen-lockfile`
  （6.7s，仅写 gitignored 的 `node_modules/`，锁文件 SHA 前后不变）。

## 1. 目标与不做的事

**目标（四条，全部以真实命令产物收口）：**

1. **A 迁移/恢复**：把「v1 只读字节不变、写中断恢复幂等、新编辑保护、地址/正文/章节链接/原图闭包与指纹」
   从 6 条单测 + 1 条 E2E 扩到覆盖分段中断、重复恢复、恢复后页面与素材编辑、已提交只读、源变更拒绝。
2. **B 资源闭包/桌面**：把「extraResources/packagedLayout、启动注入、生产族发现、预览落盘路径、
   机器绑定扫描」从配置对账扩到源路径在场性、注入常量单一真相、族根发现边界与预览路径拒绝面。
3. **C 资源计量/性能**：在既有 `tests/perf` 入口上补多实例页按页资源计量与重复测量样本，
   记录机器、原始值、重复次数与 B-02 方差；**不改阈值、不伪称稳定**。
4. **D 浏览器/视觉**：在既有 S7 e2e / visual 用例上补全站同源零远程、重复导航稳定性、
   无 JS 全页可读与样式作用域不泄漏断言；**不新增基线、不动阈值与设备**。

**明确不做（授权外）：**

- 不改 `packages/**`、`apps/**` 业务实现、registry、`family.json`、原始档案、适配资产、
  依赖清单与锁文件、TypeScript 版本、生产准入状态、性能/视觉阈值。
- 不执行原始 12 份导出脚本、不下载字体、不伪造许可、不生成或替换资产。
- 不宣布 S7 整体完成、W16 终验或生产放行；不把复用既有抽样写成新验收。
- 新测试若揭示真实产品缺陷：保留最小复现与日志，**停止该缺陷的实现修复**，交主对话裁定。

## 2. 架构取舍

1. **扩展优先于新建**：A/B/C/D 四域都先在既有文件上追加用例，只有在「新增文件能避免改动既有测试语义」
   时才新建（C 的多实例计量、B 的族根/预览边界）。既有 6/6/4/19 条用例保持逐字不变，便于主对话逐行审 diff。
2. **矩阵是生成物**：`w16-s7-cost-matrix.json` 由主线程从本次实测结果汇成，每场景带稳定 ID、
   断言落点（文件 + 用例名）、既有/新增分类、执行命令与退出码；既有覆盖只引用不重数。
3. **不引入第二个 harness**：迁移域用包 API 与真实 Studio HTTP；桌面域用假内核记录 argv/env；
   计量域复用 `block-build-fixture`；浏览器域复用 `blockBrowserFixture`。任何需要改共享 helper 的场景一律降级为不适用并记录。
4. **端口与串行**：浏览器场景统一 `PSB_TEST_PORT_BASE=4820`（e2e 4820/4821、视觉 4822/4823、预设台账 4824-4831），
   逐配置串行执行；`reuseExistingServer: false` 口径不动。
5. **视觉零基线变更**：D 域只在既有 visual spec 内追加 DOM/CSSOM 断言，不调用 `toHaveScreenshot`，
   不 `--update-snapshots`，不动 `maxDiffPixelRatio` 与视口。
6. **性能只记录不判定**：C 域输出原始值与中位数/MAD，本机不是 `performance.md` §3.1 基准机，
   结论只写「原始观测」，不写「达标」；B-02 方差只报告不归因到单点。

## 3. 精确文件范围

### 3.1 子代理写域（互不重叠）

| 域 | 允许写入 | 只读 |
| --- | --- | --- |
| **A 迁移/恢复** | `tests/unit/project-io/migration-recovery.test.ts`（追加用例）、`tests/e2e/migration-recovery.spec.ts`（追加用例） | `packages/project-io`、`packages/skill-cli`、`apps/studio/src/server/routes.ts` |
| **B 资源闭包/桌面** | `tests/unit/desktop/resource-closure.test.ts`（追加用例）、`tests/unit/desktop/s7-cost-resource-closure.test.ts`（新增） | `apps/desktop`、`packages/skill-cli` |
| **C 资源计量/性能** | `tests/perf/s7-cost-block-resources.test.ts`（新增；`block-resources.test.ts` 仅在必要时追加） | `scripts/measure.vitest.config.mjs`、`packages/compose`、`packages/media`、`packages/templates` |
| **D 浏览器/视觉** | `tests/e2e/block-build.spec.ts`、`tests/e2e/block-runtime-batch.spec.ts`、`tests/visual/block-runtime-batch.spec.ts`、`tests/visual/block-composed.spec.ts`（均只追加用例/断言） | 既有 Playwright 配置、`tests/support/**`、`tests/ports.ts` |

子代理共同禁止：改共享 helper/config/业务实现；运行 `pnpm check` / `pnpm docs:check` / `pnpm fixtures:verify`
（主线程串行负责）；创建或删除 `.lock`；使用 `git` 写操作；追加视觉基线；放宽任何断言。

### 3.2 主线程写域

| 文件 | 职责 |
| --- | --- |
| `docs/dev/w16-s7-cost-execution-plan.md` | 本计划 |
| `docs/dev/w16-s7-cost-matrix.json` | 场景 × 断言 × 既有/新增 × 命令 × 退出码 |
| `docs/dev/w16-s7-cost-evidence.md` | 命令/退出码/用例数/首败/保护复核/锁状态/未执行项 |
| `docs/dev/w16-s7-cost-handoff.md` | 交回主对话的边界、待拍板与回滚步骤 |
| `docs/ROADMAP.md` | §2 增一段本阶段结果；§4.5 S7 条目补「性价比阶段已交付」 |
| `docs/README.md` | `node scripts/check-agent-docs.mjs --write-index` 机械重生成 |

### 3.3 禁写（红线）

四棵保护树 693 文件、`pnpm-lock.yaml`、`package.json` 依赖面、`tsconfig*.json`、`eslint.config.mjs`、
`pnpm-workspace.yaml`、`docs/specs/**`（全部冻结）、`docs/adr/**`、`docs/architecture/packages.md`、
`docs/dev/toolchain.md`、`docs/dev/testing.md`、`apps/**`、`packages/**`、`.agents/skills/**`、
`apps/desktop/electron-builder.yml`、`tests/visual/baselines/**`、其它工作树与其锁。

## 4. 原子步骤

1. ✅ 开工核验（§0）：HEAD / detached / 1,074 继承文件 / 保护摘要 / lockfile / registry。
2. ✅ 取本树 `.lock` 并启动 keeper；核验 PID 存活。**先于任何写入。**
3. ✅ 落盘本计划并自检（§11）。
4. ✅ `pnpm install --frozen-lockfile`（仅补 `node_modules`）。
5. 并行派发 A/B/C/D 四个子代理，各带自包含任务书（写域、禁止面、命令、失败上报方式）。
6. 返回后逐个审查：`git status` 只出现声明写域；用例真实执行；断言与场景 ID 对得上；
   无阈值/基线/实现改动；失败用例均有原始日志。
7. 主线程串行定向复跑四域（先单域，再合并定向），记录每次退出码与用例数。
8. 生成 `w16-s7-cost-matrix.json`：既有覆盖、新增覆盖、notApplicable、notExecuted 分列。
9. 串行根门禁：`pnpm check` → `pnpm docs:check` → `pnpm fixtures:verify` → `pnpm perf:measure`
   → `pnpm test:desktop` → S7 迁移恢复 E2E / S5-S7 浏览器与视觉（`PSB_TEST_PORT_BASE=4820` 串行）。
10. 生成 `w16-s7-cost-evidence.md`：命令表、首败与修复、B-02 方差、未运行项及原因。
11. 更新 `docs/ROADMAP.md` §2/§4.5；`node scripts/check-agent-docs.mjs --write-index` 重生成索引；
    重跑 `pnpm docs:check`。
12. 收尾核验：保护树 693 路径与逐文件 SHA、lockfile、TypeScript、registry、`git diff --check`、
    HEAD 与 detached 状态、变更文件前像与终态 SHA。
13. 核验锁归属后只释放本树 `.lock`（keeper 终止 + 文件移除），记录释放时间与 PID。

## 5. 验证命令（唯一入口白名单）

```bash
pnpm exec vitest run tests/unit/project-io/migration-recovery.test.ts
pnpm exec vitest run tests/unit/desktop/resource-closure.test.ts tests/unit/desktop/s7-cost-resource-closure.test.ts
pnpm exec vitest run tests/perf/s7-cost-block-resources.test.ts
PSB_TEST_PORT_BASE=4820 pnpm test:e2e tests/e2e/migration-recovery.spec.ts
PSB_TEST_PORT_BASE=4820 pnpm test:e2e -c playwright.config.ts tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts
PSB_TEST_PORT_BASE=4820 PSB_VISUAL_SCOPE=block-runtime pnpm test:visual tests/visual/block-runtime-batch.spec.ts tests/visual/block-composed.spec.ts
PSB_TEST_PORT_BASE=4820 pnpm test:e2e -c playwright.block-editor-cost.config.ts
PSB_TEST_PORT_BASE=4820 pnpm test:visual -c playwright.block-editor-cost.visual.config.ts
PSB_TEST_PORT_BASE=4820 pnpm test:e2e -c playwright.block-editor.config.ts
PSB_TEST_PORT_BASE=4820 pnpm test:visual -c playwright.block-editor.visual.config.ts
pnpm check
pnpm docs:check
pnpm fixtures:verify
pnpm perf:measure
pnpm test:desktop
git diff --check
```

- 不新增命令入口；新 perf 文件由 `scripts/measure.vitest.config.mjs` 的 `tests/perf/**/*.test.ts` 自动捞起
  （该配置已有 `fileParallelism: false`，本阶段不改）。
- 视觉只复用既有基线；`PSB_VISUAL_SCOPE` 只在单条命令内设置，命令结束即清除。
- `pnpm package` 与打包冒烟**默认不复测**；若某子代理的测试范围实际触及打包产物则单独记录
  「本地构建 / 打包 / 启动」三段结果，不写成安装器验收。

## 6. 逻辑提交切片（仅作计划，本阶段不实际提交）

1. `test(w16): S7 性价比迁移恢复与桌面资源闭包测试扩展`（A + B 写域）
2. `test(perf): S7 按页资源与重复测量样本并入既有 perf 入口`（C 写域）
3. `test(e2e): S7 浏览器同源/稳定性/无 JS 与视觉作用域断言扩展`（D 写域）
4. `docs(w16): S7 性价比矩阵、证据、交接与进度登记`（主线程文档与索引）

## 7. 失败处理

1. 任何失败先留完整命令、退出码、首个失败用例与堆栈摘要；不掩盖、不改写历史结论。
2. 区分「测试假设错」与「产品缺陷」：前者只改本阶段测试；后者保留最小复现，停止实现修复，交主对话。
3. 「记录现状」型断言必须在用例名或注释里标注「记录现状，非认可」。
4. 端口/临时目录冲突：只用本阶段唯一前缀 `tests/.tmp/s7-cost-*`、`tests/.tmp/e2e-migration*`，
   不动其它阶段目录；端口统一 4820 段。
5. 格式/lint 失败只对本阶段新增或修改的文件精确修复，不做全仓格式化。

## 8. 回滚方案

- 本阶段所有写入记入 evidence 的「文件前像/终态 SHA」表：修改文件记前像与终态，新增文件列全路径。
- 回滚只撤销本阶段增量：删除新增测试与四份文档；对 `docs/ROADMAP.md` 做精确反向编辑；
  `node scripts/check-agent-docs.mjs --write-index` 重生成 `docs/README.md`。
- **禁止**整树 `reset` / `clean` / `checkout` / 整文件 HEAD 覆盖：S0–S7 未提交交付不在 HEAD 里。
- 保护树、lockfile、TypeScript 本阶段零写入，无回滚面。

## 9. 阻断与归属（本阶段不裁决）

| 项 | 状态 | 归属 |
| --- | --- | --- |
| 101 项矩阵：85 adapted / 16 rejected | 保持 | 上游 S3 结论 |
| 生产准入 | 0/101，保持 | 用户 / 发布验收 |
| black-gold | quarantined，0 blocks / 0 compositions / 0 fonts | 资产验收 |
| P3 兼容窗口与 legacy 退场 | 未裁决 | 用户 |
| P4 官方组合名单 | 未裁决 | 用户 |
| 来源许可 / 字体与字形闭包 | 开放 | 用户 + 后续资产阶段 |
| 人工源稿视觉（99 项） | 未执行 | 人工验收 |
| 安装器实跑 / SmartScreen | 未执行 | 人工验收 |
| B-02 方差 | 未归因 | 主对话后续评估 |

## 10. 验收清单（交卷时回填）

- [ ] 四域场景 ID 与断言一一映射；既有/新增分列，无重复计数。
- [ ] 子代理写域互斥，主线程已逐项审 diff 与真实输出。
- [ ] `packages/**` / `apps/**` / registry / family.json / 锁文件 / 阈值 / 基线零改动。
- [ ] `pnpm check`、`pnpm docs:check`、`pnpm fixtures:verify` 退出 0；`pnpm perf:measure`、`pnpm test:desktop` 结果与未运行项如实记录。
- [ ] S7 迁移恢复 E2E（4830 段）与 S5/S6/S7 浏览器、视觉串行通过；视觉基线零 diff。
- [ ] 保护树 693/693、lockfile SHA、TypeScript 6.0.3、registry 0/0/0 quarantined 收尾复核一致。
- [ ] HEAD 仍为 `ef29e08` detached；未提交/合并/推送/建分支；`git diff --check` 通过。
- [ ] 本树 `.lock` 已核验归属并释放；其它树锁未触碰。
- [ ] 结论仅写「仅性价比测试与证据切片完成，等待主对话独立验收；S7 整体未完成，生产未放行」。

## 11. 计划自检

- [x] 目标、取舍、逐文件边界、原子步骤、命令、提交切片、失败处理、回滚、验收表齐备。
- [x] 全部写入落在测试与 `docs/dev|records` 证据面；业务实现、冻结契约、准入政策零触碰。
- [x] 既有覆盖与新增覆盖分列，数量不相加；未执行项如实 notExecuted/blocked。
- [x] 不新增性能命令、不放宽阈值、不新增或更新视觉基线。
- [x] 锁已取得且 keeper 存活，释放流程与归属核验明确。
- [x] 计划本身不含任何实现修复授权：发现缺陷只记录并停下。
