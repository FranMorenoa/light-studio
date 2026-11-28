# W16 S7 工程终验最小闭环 · 稳定证据入口

**状态：待主对话独立验收。本轮不宣布 S7 完成、W16 终验或生产放行。**

- 日期：2026-11-07
- 工作树：`E:/project/code/Photography/w16-s7-acceptance`
- HEAD：`ef29e08581c124ae2ff48f40c2bfced289c624a0`（detached，未提交）
- 本树锁：`.lock`，session `w16-s7-strong-20261107-exec`，keeper PID 33044，`createdAt` `2026-11-07T01:54:08.184Z`；收尾已核验存活后释放（2026-11-07T03:18Z）。
- 继承基线：`docs/dev/w16-s7-inheritance.json`（1839 文件逐文件 SHA-256；S0～S6 未提交交付）。
- 运行环境：Windows `10.0.26300`，Intel Core i9-14900HX ×32，32GB，Node `v24.11.1`，pnpm `12.14.0`，TypeScript `6.0.3`。
- 原始日志目录（仓库外，保留不删）：`C:/Users/fzp/AppData/Local/Temp/w16-s7-strong-20261107/`。本文只摘录关键行，判定以原始日志为准。

## 1. 终验入口与命令总表

入口之间**有重叠**（`page-compat`、`migration`、`perf` 被多个入口复用），下表计数只代表该入口自身，**不跨行相加**。

| 组 | 命令 | 退出码 | 实测 | 日志 |
| --- | --- | ---: | --- | --- |
| 机制定向（6 文件） | `pnpm exec vitest run tests/unit/templates/page-compat.test.ts tests/unit/project-io/migration.test.ts tests/unit/templates/multi-variant-catalog.test.ts tests/unit/templates/block-registry.test.ts tests/unit/templates/batch-adapt-101.test.ts tests/unit/site-runtime/s5-batch-ssr.test.ts` | 0 | 6 文件 / 417 通过 | `directed-mechanism.log` |
| 迁移恢复单测 | `pnpm exec vitest run tests/unit/project-io/page-compat.test.ts tests/unit/project-io/migration.test.ts tests/unit/project-io/migration-recovery.test.ts` | 0 | 3 文件 / 14 通过 | `migration-recovery-final.log` |
| 迁移恢复 E2E | `PSB_TEST_PORT_BASE=4820 pnpm test:e2e tests/e2e/migration-recovery.spec.ts` | 0 | 1 通过（7.5s，临时项目已清理） | `migration-e2e-final2.log` |
| 失败构建保旧 dist | `pnpm exec vitest run tests/unit/skill-cli/block-snapshot.test.ts tests/unit/skill-cli/block-build-failures.test.ts` | 0 | 2 文件 / 17 通过 | `dist-preserve.log` |
| 过高版本拒写 + 锁 | `pnpm exec vitest run tests/unit/project-io/page-compat.test.ts tests/unit/project-io/lock.test.ts` | 0 | 2 文件 / 33 通过 | `too-new-version.log` |
| 资源闭包单测 | `pnpm exec vitest run tests/unit/desktop/resource-closure.test.ts` | 0 | 1 文件 / 6 通过 | `resource-closure-first.log` |
| G-12 性能 | `pnpm perf:measure` | 0 | 2 文件 / 8 通过（`measure.test.ts` 4 + `block-resources.test.ts` 4） | `perf-measure-final2.log`、`block-resources-final.log` |
| 桌面壳 E2E | `pnpm test:desktop` | 0 | 8 通过（51.3s） | `desktop-e2e.log` |
| 打包 | `pnpm package`（首次） → `PSB_ELECTRON_DIST=<Electron 44.9.0 目录> pnpm package`（重试） | 1 → 0 | 三件产物生成 | `package-full.log`、`package-full-retry.log` |
| 打包冒烟 | `node scripts/smoke-packaged.mjs` | 0 | 401/200/200，PASS | `smoke-packaged.log` |
| S6 成本 E2E | `PSB_TEST_PORT_BASE=4820 pnpm test:e2e -c playwright.block-editor-cost.config.ts` | 0 | 4 通过（11.2s） | `s6-cost-e2e.log` |
| S6 成本视觉 | `PSB_TEST_PORT_BASE=4820 pnpm test:visual -c playwright.block-editor-cost.visual.config.ts` | 0 | 2 通过（9.5s） | `s6-cost-visual.log` |
| S6 编辑器 E2E | `PSB_TEST_PORT_BASE=4820 pnpm test:e2e -c playwright.block-editor.config.ts` | 0 | 2 通过（10.0s） | `s6-editor-e2e.log` |
| S6 编辑器视觉 | `PSB_TEST_PORT_BASE=4820 pnpm test:visual -c playwright.block-editor.visual.config.ts` | 0 | 1 通过（10.2s） | `s6-editor-visual.log` |
| S5 构建 E2E | `PSB_TEST_PORT_BASE=4820 pnpm test:e2e -c playwright.config.ts tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts` | 0 | 12 通过（15.5s） | `s5-build-e2e.log` |
| S5 运行视觉 | `PSB_TEST_PORT_BASE=4820 PSB_VISUAL_SCOPE=block-runtime pnpm test:visual tests/visual/block-runtime-batch.spec.ts tests/visual/block-composed.spec.ts` | 0 | 6 通过（11.4s） | `s5-runtime-visual.log` |

浏览器回归全部在最终代码态（`migration.ts` 修复后）**逐配置串行**执行，统一 `PSB_TEST_PORT_BASE=4820`；`PSB_VISUAL_SCOPE` 只在 S5 运行视觉这一条命令内设置，命令结束即清除。

### 1.1 最终门禁（文档终态前复跑）

| 门禁 | 命令 | 退出码 | 实测 | 日志 |
| --- | --- | ---: | --- | --- |
| 唯一必跑 | `pnpm check` | 0 | 200 文件 / 2950 通过 + 1 跳过（2951）；保留 3 条既有 Studio lint warning | `check-final.log`（首次 TS2345）、`check-final-success.log`（终态） |
| 文档门禁 | `pnpm docs:check` | 0 | 10 条规则全绿 | `docs-check.log`（终态）、`docs-index.log`（规则 1 首败） |
| 夹具验收 | `pnpm fixtures:verify` | 0 | 2 文件 / 8 通过 + 1 跳过 | `fixtures-final.log` |
| 空白字符 | `git diff --check` | 0 | 输出 0 行 | `git-diff-check.log` |

`check-final.log` 保留的是首次失败（TS2345）输出；修复后同一命令重跑成功并写入 `check-final-success.log`。中间两次失败（ESLint `require-await`、Prettier 6 文件）因当时以同名日志重跑，首败终端输出未单独留档，失败文本与修复见 §7；不以“无日志”写成无失败。

## 2. 交付 1：101 项矩阵重数

矩阵文件：`docs/dev/w16-s7-acceptance-matrix.json`（101 个块条目，`mismatches: []`）。

| 口径 | 数量 | 证据位置 |
| --- | ---: | --- |
| 首批名单总数 | 101 | 每块 `source` / 原档引用 |
| adapted | 85 | 每块 `adaptation` + review build 证据 |
| rejected | 16 | 15 `html-reference` + 1 `selector-global` |
| 机制复跑通过 | 101/101 | 每块 `mechanism.s7Rerun = "passed"` |
| review 构建通过 | 85/85 | adapted 块 `reviewBuild.s7Rerun = "passed"` |
| review 构建不适用 | 16/16 | rejected 块 `reviewBuild.s7Rerun = "not-applicable"` |
| 生产准入 | 101 阻断 | `productionAdmissionBlocked`，未记通过 |
| 人工源稿视觉 | 99 未执行 / 2 抽样复用 | `humanSourceVisual`，未新增人工结论 |

- 矩阵 `crossChecks` 12 条全部 `ok: true`，含 `s3.*`、`s5.*`、`s4.blocks` 与本轮 `s7.*` 三条。
- 16 个拒收项只保留原档与拒收理由，**不进入成功输入**；`reviewBuild` 状态为 `not-applicable`，不折算为通过。
- 既有证据与新证据分列：`newEvidence.items` 4 条（本轮新增），`newEvidence.reusedReruns` 3 条（复用入口本轮重跑），不重复相加。
- 生产准入、人工源稿视觉、字体/字形闭包仍开放，本轮不替用户裁决。

## 3. 交付 2：工程最小终验（场景与测试分列）

| 场景 | 测试证据 | 结果 |
| --- | --- | --- |
| 真实 CLI/Studio 构建与读取 | `s5-build-e2e.log`（12）、`directed-mechanism.log` 内 `s5-batch-ssr` | 通过 |
| 组合安装后独立编辑 | `s6-editor-e2e.log`（2）、`s6-editor-visual.log`（1） | 通过 |
| 换序 / 重复实例 / 重绑 | `s6-cost-e2e.log`（含复制实例 ID 全新）、`s5-batch-ssr`、`multi-variant-catalog`、`block-registry` | 通过 |
| 长中文 / 换图 / 1-3-18 张 | 85 块 adapted 构建证据（矩阵逐块）+ S5 批测 E2E；测试字体仅证明机制 | 机制通过，源稿视觉阻断 |
| 桌面与手机站点预览 | `s5-runtime-visual.log`（6）、`s6-*` 视觉（3） | 通过 |
| 无 JS / 增强失败隔离 / 零远程请求 | `block-resources.test.ts` 增强场景：`sameOrigin: true`、`requests: 10`、`failed: 2`、`ready: 1`；S5 批测无 JS 用例 | 通过（同源零远程） |

- 视觉阈值、设备与基线未改动；本轮未新增视觉基线。
- 需要原字体的视觉结论保持阻断：生产字体缺失，未用系统替代字体或合成图冒充源稿等价。

## 4. 交付 3：迁移与恢复

| 场景 | 测试 | 结果 |
| --- | --- | --- |
| v1 只读规划字节不变 | `migration-recovery.test.ts` 第 1 条（project/pages/assets） | 通过 |
| 显式 v2 升级 | `migration-recovery.spec.ts`（Studio 先只读、后应用） | 通过 |
| 写中断故障注入与逐字节恢复 | 单测第 2 条 | 通过 |
| 恢复幂等、不覆盖恢复后新编辑 | 单测第 3 条（`recovered` 无操作） | 通过 |
| `failed` 状态不二次回滚 | 单测第 4 条（本轮红测） | 通过（修复后） |
| 已提交迁移恢复无操作 | 单测第 5 条 | 通过 |
| 地址/正文/章节链接/原图闭包、指纹与磁盘一致 | 单测第 6 条 + E2E | 通过 |
| 过高版本拒写 | `too-new-version.log`（2 文件 33） | 通过 |
| 失败构建保留旧合法 dist | `dist-preserve.log`（2 文件 17） | 通过 |

**首次失败（保留原始日志）**：`migration-recovery-first.log` 为 `2 failed | 4 passed`；失败断言在 `tests/unit/project-io/migration-recovery.test.ts:173` 与 `:193`，实际项目名被回滚成迁移前值（`林小满摄影`），期望保留恢复后的新编辑（`恢复后的新编辑` / `失败现场后的新编辑`）。

**最小修复**：`packages/project-io/src/migration.ts` 的 `recoverProjectMigration` 在 `manifest.status === 'recovered' || 'failed'` 时直接返回，不再执行 `restorePreimage`。`failed` 只在 apply 已恢复 preimage 后写入，二次恢复若再回滚会覆盖用户在恢复后的编辑。未改 P3 政策、未改公开契约、无新增 ADR/D 编号。

- 前像：`C:/Users/fzp/AppData/Local/Temp/w16-s7-strong-20261107/preimages/migration.ts`，SHA-256 `bdedd06a95e6919a9a3eecce605c5d1871c675200818203d424f5cff4f64c5c7`
- 终态：SHA-256 `64582bfe2c3e70c1b946889fd5f44b352b89b435c69e44d35abf92fcd2e6464e`

E2E 首次入口失败是端口段（`PortSegmentError`，第 8 棵链接工作树），不是产品缺陷；按任务书以 `PSB_TEST_PORT_BASE=4820` 重跑通过，首败日志 `migration-e2e-final.log` 保留。

## 5. 交付 4：G-12 性能计量

平台与样本：win32 `10.0.26300` / i9-14900HX 32C / 32GB / Node `v24.11.1`；样本 `tests/fixtures/typical`（双语、5 类页面）+ 现场合成 24MP JPEG ×50；3 次取中位数。阈值未放宽。

| 预算 | 上限 | 终轮实测 | 三跑原始值 | 判定 |
| --- | --- | ---: | --- | --- |
| B-01 导入 50 张 | ≤90s | 7.52s | 7.71 / 7.52 / 7.52s；导入 RSS 峰值 269.8 / 269.9 / 274.7MB | 达标 |
| B-02 单图派生 | ≤2s/张 | 1.94s | 1.94 / 2.171 / 1.937s | 达标 |
| B-03 内存峰值 | ≤1GB | 274.7MB | 导入峰值取 274.7MB；构建 typical 中位峰值 211.6MB | 达标 |
| B-04 预览首屏 | ≤1.5s | 52.3ms | 71 / 51.5 / 52.3ms | 达标 |

- **B-02 方差告警**：历史 2.266s（113.3%，超限）→ 1.884s（94.2%）→ 本轮终态 1.94s（97.0%），方向不一致，来源未归因；不据此调整阈值，也不把终轮达标写成稳定结论。
- 资源层分列（不相加）：库体积 26 文件 / 245,249B（模板）；按页资源 index 5 项 / 6 请求 / 5,019B，detail 2 项 / 3 请求 / 1,425B；增强页 9 资源 / 10 请求全部同源；桌面资源 164 文件 / 26,530,354B（kernel 129 / 25,043,354B，ui 3 / 937,704B，templates 26 / 245,249B，style-families 1 / 716B，顶层 5 / 303,331B）。
- 图片引用去重：3 次引用 / 1 个唯一文件，66.7%。
- 生产字体缺失：字体/字形闭包结论 **blocked**；测试字体（1,000B，SHA `7ff30680…`）只证明机制。
- 既有 B-02 波动与 `fileParallelism: false` 改动见 `docs/records/2026-11-07-w16-s7-perf.md`；该改动只是让性能文件串行，未改任何测量阈值。

## 6. 交付 5：桌面资源闭包

| 段 | 证据 | 结果 |
| --- | --- | --- |
| 开发壳 | `desktop-e2e.log` 8 通过（51.3s） | 通过 |
| 资源闭包单测 | `resource-closure-first.log` 6 通过 | 通过 |
| 真实打包 | `package-full-retry.log` | 通过（首次 EPERM） |
| 打包冒烟 | `smoke-packaged.log`：pid 49904 / port 52446 / token 48 字符；无令牌 401、带令牌 200、界面 200 | PASS |
| 安装器实跑 / SmartScreen / 人工开窗视觉 | — | **未执行** |

- 产物（`apps/desktop/release/0.0.0-ef29e08`）：NSIS 119,233,751B、portable 118,977,621B、主程序 247,199,744B；三者均 `NotSigned`。
- 首次打包失败为 Windows `EPERM: rename 'win-unpacked.tmp' -> 'win-unpacked'`；按既有 `PSB_ELECTRON_DIST` 目录模式指向新解压的 Electron 44.9.0 重试成功。残留 `win-unpacked.tmp/` 保留并已记录。
- 生产启动注入已在单测中证明：`--project <dir> --ui-dir <resources>/ui`、`PSB_BUILTIN_TEMPLATES`、`PSB_PRODUCTION_STYLE_FAMILIES`、`INIT_CWD`、`ELECTRON_RUN_AS_NODE=1`；`packagedLayout` 四入口与 `extraResources` 一一对应。
- `black-gold` 保持 0 blocks / 0 compositions / 0 fonts、`quarantined`；`family.json` SHA `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`；`fonts/` 只有 `.gitkeep`。
- 运行时/打包配置机器绑定扫描（旧 Windows 用户路径、Unix home、MCP、私钥、API key）0 命中；未复用或调整任何系统配置。

## 7. 首败与修复索引

1. 迁移恢复单测红：`failed` 状态二次回滚覆盖恢复后编辑 → `migration.ts` 最小修复（见 §4）。
2. 迁移 E2E 首次入口红：`PortSegmentError`（第 8 棵链接工作树）→ `PSB_TEST_PORT_BASE=4820` 重跑。
3. 打包首次 EPERM → `PSB_ELECTRON_DIST` 目录模式重试。
4. 浏览器回归首轮在 `migration.ts` 修复前执行 → 修复后六套全部重跑，日志已覆盖为最终态。
5. `pnpm docs:check` 规则 1 首败：迁移 E2E 遗留的 `tests/.tmp/e2e-migration/.txn/<id>/preimage/content/pages/*.md` 引用了未随前像复制的 `assets/original.jpg`。根因是事务前像只备份被改写文件，而规则 1 扫描全仓 `.md`、不跳过 `tests/.tmp`。修复：E2E `afterAll` 停止服务后无条件 `rm(ROOT)`，并清掉已遗留目录；重跑 1 通过，`docs-check.log` 10 条全绿。
6. `pnpm check` 首败 TS2345：`tests/e2e/migration-recovery.spec.ts(226,45)`，`planValue['planId']` 为 `unknown`，`expect` 不收窄。修复：显式 `typeof planId !== 'string'` 抛错收窄（`check-final.log`）。
7. `pnpm check` 第二败 ESLint `@typescript-eslint/require-await`：`tests/perf/block-resources.test.ts:165` 异步箭头无 `await`。修复：改为同步 `try/catch` 的 `RequestListener`。
8. `pnpm check` 第三败 Prettier：6 个文件格式不符（矩阵 JSON、file-delta JSON、迁移 E2E、block-resources、resource-closure、migration-recovery 单测）。修复：只对上述 6 个文件执行 `pnpm exec prettier --write`，未做全仓格式化（`prettier-write.log`）。
9. 保护树聚合首次复算不一致：脚本按 `path\0sha\n` 猜测口径得 `d0046b06…`；改用 `localeCompare` + 仅 SHA 拼接得 `cfde4ac0…`。最终用 S6 基线 `protection-before.json` 的 `perFile` 反推，确认口径为**默认字典序 `Array.sort` + 仅拼接逐文件 SHA 十六进制串 + SHA-256**，复算 `e63840ce…` 匹配（`protection-final2.log`）。逐文件 693/693 零差异在三次复算中始终成立。

## 8. 未执行与阻断归属

| 项 | 状态 | 归属 |
| --- | --- | --- |
| P3 旧项目发布 / 兼容窗口 / legacy 退场 | 未裁决 | 用户 |
| P4 官方组合名单 | 未裁决 | 用户 |
| 来源许可 / 字体与字形闭包 | 开放 | 用户 + 后续阶段 |
| 人工源稿视觉 | 99 未执行 / 2 抽样复用 | 用户/人工验收 |
| 生产准入 | 101 阻断 | 用户 |
| 安装器实跑 / SmartScreen / 人工开窗视觉 | 未执行 | 人工验收 |
| 生产字体缺失导致的视觉结论 | blocked | 后续资产阶段 |
| 签名 / 自动更新 | 不在本轮 | 后续发布阶段 |

## 9. 后续性价比阶段的可并行测试写域

互不重叠、可分别开树：

- **A · 迁移/恢复**：`tests/unit/project-io/*`、`tests/e2e/migration-recovery.spec.ts`；只读 `packages/project-io`、`packages/skill-cli` 恢复入口。
- **B · 资源闭包/桌面**：`tests/unit/desktop/*`、`apps/desktop/scripts/*`；只读 `apps/desktop`、`packages/skill-cli` 构建常量。
- **C · 资源计量/性能**：`tests/perf/*`、`scripts/measure.vitest.config.mjs`；只读 `packages/compose`、`packages/media`、`packages/templates`。
- **D · 浏览器/视觉**：`tests/e2e/`、`tests/visual/` 与既有 Playwright 配置；共享夹具时统一 `PSB_TEST_PORT_BASE=4820` 串行。

## 10. 保护与依赖核验（收尾复跑）

- 四棵保护树 693 文件路径集合与逐文件 SHA-256 对齐继承基线；零缺失/新增/变化。聚合口径：路径默认字典序排序后只拼接逐文件 SHA-256 十六进制串，再取 SHA-256；复算 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` 匹配（该口径由 S6 `tests/.tmp/w16-s6-cost/protection-before.json` 的 `perFile` 反推确认）。日志 `protection-final2.log`。
- `black-gold`：`family.json` SHA `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`；`provenance.status = "quarantined"`；`blocks` / `compositions` / `fonts` 均 0。
- `pnpm-lock.yaml` SHA `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`；TypeScript `6.0.3`；无新增/升级依赖；`core-schema` 第三方运行时依赖仅 zod `4.6.7`；`packages` 无 `apps` import。
- HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0` 未变、detached（`git rev-parse --abbrev-ref HEAD` 输出 `HEAD`）；`git status --porcelain` 372 行（继承 S0～S6 未提交交付 + 本轮增量）。
- 本树 `.lock` 已于 2026-11-07T03:18Z 释放：keeper PID 33044 已终止（`tasklist` 无匹配，后台 keeper 任务以终止退出），`.lock` 已删除；未触碰其他树的锁。释放前核验的 PID/session/createdAt 与 `heartbeat.json`（最后心跳 `2026-11-07T03:18:09.771Z`）一致。

**最终状态：待主对话独立验收。**
