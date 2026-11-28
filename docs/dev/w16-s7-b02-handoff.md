---
title: W16 S7 B-02 性能波动核验交接
summary: 交回文件清单、逐文件精确回滚、保护核验、锁释放记录、返修前后摘要与遗留项归属；只做测量与证据，不判阈值、不放行
status: living
updated: 2026-11-07
sources:
  - docs/dev/w16-s7-b02-verification-plan.md
  - docs/dev/w16-s7-b02-evidence.md
  - docs/dev/w16-s7-cost-handoff.md
  - docs/specs/performance.md
  - docs/ROADMAP.md
---

# W16 S7 B-02 性能波动核验交接

> **B-02 波动核验完成，等待主对话独立验收。**
> 本阶段未提交、未合并、未推送、未创建分支；HEAD 保持 detached `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
> 未修产品代码、未改性能脚本、未改任何阈值、未改基准设备口径、未判 B-02 达标与否、未作发布放行。

## 1. 交回清单

### 1.1 新增文件（3 个，全部在 `docs/dev`）

| 文件 | 内容 |
| --- | --- |
| `docs/dev/w16-s7-b02-verification-plan.md` | 先于测量落地的计划：目标、取舍、允许文件、原子步骤、命令白名单、提交切片、验收清单、锁与流程披露；**§9 计划与实际偏差**（返修追加，不改原文） |
| `docs/dev/w16-s7-b02-evidence.md` | 5 轮实测的命令/退出码/原始值/日志、**跨配置描述统计**、有边界的对照观察（1 项排除 / 1 项前提不成立 / 1 项仅本机排除）、输入未受控因素、4 项未归因观察、基准机结论、保护核验、门禁与首败记录、§11 修订记录 |
| `docs/dev/w16-s7-b02-handoff.md` | 本文：回滚、遗留归属、锁释放、返修记录 |

### 1.2 修改文件（1 个）与终态 SHA

`docs/README.md` 的四级 SHA（同一份文件，四个时点）：

| 时点 | SHA-256 | 说明 |
| --- | --- | --- |
| 开工前像（= S7 性价比阶段交接记录的终态） | `5407a5d99f0c65a65975936bcd2c995384d20d90dc13557196ed6263339f4d22` | 不含本阶段文档索引 |
| 测量阶段收尾 | `6d72c1ea6acc669a963d45d507befdec78e27c1e4d6014d5d8b317deb12407a5` | `--write-index` 机械重生成，相对开工前像 +3 行 / −0 行 |
| 返修阶段终态 | `6a0773bbfda09632bb7e6eb5ed88fc552ad108e9e85400000ab991538c951d32` | 三条索引的 `summary` 随 frontmatter 同步，行数不变（仍为 +3 / −0） |
| **摘要勘误后终态** | `0772e58178b2062803ae3f22a33d1ee6c202884d01d7d0e307c7ddeeba99a0ce` | 仅证据文档那一条索引的 `summary` 随 frontmatter 更正，行数仍为 +3 / −0 |

三份 `docs/dev` 文档的返修前后 SHA（便于「只撤返修、保留测量证据」）：

| 文件 | 返修前 | 返修后 |
| --- | --- | --- |
| `w16-s7-b02-verification-plan.md` | `7b0ce7d627b1662ed9ad88d9ca561b8344293a75eefbb3026b7bde2d5b34760c` | `c7f2b20874cf2d33035d275ffb060487043e39108a1bfcd675874a1851bd8b1f` |
| `w16-s7-b02-evidence.md` | `8dbad062abff84764163d76e2771dba005003cebc4c5619d47c14f9ca77afa15` | `9a6c49ae469fad3737128a6d0fdb16fb1d8e6b2026b32dd4b175afbbcb509655` |
| `w16-s7-b02-handoff.md`（本文） | `57b536dade55f221429c853387ddf652800849ed08841d3f26a00cf3c936c4fa` | 见最终交卷报告（成文后不再改动） |

**注（两段式记录）**：`w16-s7-b02-evidence.md` 的「返修后」列为**摘要勘误之后**的值 `9a6c49ae…9655`；摘要勘误前的中间态为 `3771e927457985478ff7248c27c9e722d9026aacbce42ff748360d2fc59f26f8`（2026-11-07 定向返修完成时的值）。两次修改只触及 frontmatter 的 `summary` 一行，正文结论、命令、原始值、日志未动。

**摘要勘误（2026-11-07，仅 1 处事实错误）**：证据文档原 `summary` 写作「同机连续 5 轮 `pnpm perf:measure`」，与 §4 命令表不符——只有 R1–R3 走 `pnpm perf:measure`，R4/R5 是 `pnpm exec vitest run --config scripts/measure.vitest.config.mjs <file...>` 的文件过滤对照。已改为「同机连续 5 轮的退出码、原始 B-02 三值（R1–R3 走 `pnpm perf:measure`，R4/R5 为 Vitest 文件过滤对照）…」。范围：证据文档 `summary` 一行 + 机械重生成的 `docs/README.md` + 本文 §1.2。未重跑性能命令，未改计划、正文其它结论、产品代码、测试、阈值、性能脚本或原始日志。

### 1.3 返修记录（2026-11-07 主对话验收定向返修）

**范围**：只改 3 份 `docs/dev` 文档 + 机械重生成 `docs/README.md`。未重跑任何性能命令，未改 `tests/perf/**`、阈值、产品代码、原始日志。

| # | 问题 | 处置 |
| --- | --- | --- |
| 1 | 把 R1–R3 与 R4/R5 的差异整体说成「5 轮 3 种判定结论 / 随噪声翻转」 | 证据 §5.2 第 3 条改为：R1–R3（同入口、同组成）只出现**两类**输出（warning ×2、超预算 ×1）；「达标」仅出现在组成不同的 R5，三类只在合并不同组成时成立 |
| 2 | 「其它性能文件前置」叙述与日志不符；计划中 `-t` 跳过 B-01 未执行 | 证据 §4 / §6.1 按日志改为：五轮 `measure.test.ts` 均**首个**执行，其它文件在其后；R4/R5 都仍执行 B-01。计划新增 §9 D1/D3，保留原方案并记录偏差 |
| 3 | 「排除测试组成为主因」「组成差异最多解释 7%」「多跑不能降低噪声」「判定线无分辨力」 | 全部撤回，改为有边界观察：组成与时间漂移混杂、每配置仅 1 次运行，未完成因果归因或统计精度论证；15 值合并仅为跨配置描述统计 |
| 4 | 未披露输入每轮随机重生成、无 SHA | 新增证据 §5.4，引 `tests/perf/measure.test.ts:140` 与第 208 行，附五轮 `b01PhotoBytesTotal` 差异；明确不补造历史摘要 |
| 5 | 「4 物理核 ⇒ 池并发 3」 | 按 `packages/media/src/pool.ts:24` 更正为 `min(4, max(1, availableParallelism() - 1))`；基准机必须实测可用并行度 |
| 6 | 门禁只记通过；「没有失败」表述 | 补 `docs-check-pending.log` 规则 4 失败（EXIT=1）与重生成后通过；区分「五条性能命令全部成功」与「整个过程没有失败」；注明轮后快照未留存 |
| 7 | 三份文档摘要/结论/交接/SHA 不同步 | 本文 §1.1、§1.2、§3、§4、§5 与证据 §10、§11 已同步 |

**返修阶段门禁**：`--write-index` EXIT=0；`pnpm docs:check` **EXIT=0**（10/10）；`git diff --check` **EXIT=0**；保护四树 693 文件 / 6,678,906 B / `e63840ce…ccadd9` 与返修前逐位一致；22 个受保护面 `faceDiffs 0`；`git status --porcelain -uall` 路径集合返修前后逐行相同；HEAD 仍为 `ef29e08…`。

### 1.4 零改动声明（逐项）

- `packages/**`（223 文件）、`apps/**`（834 文件）、`scripts/**`（9 文件）：逐文件 SHA 前后完全一致。
- `tests/perf/**`：3 个文件，**新增 0、修改 0**。5 轮测量全部复用既有 `tests/perf/measure.test.ts` 与既有 `scripts/measure.vitest.config.mjs`；R4/R5 的对照实验通过运行期文件过滤（`vitest run <file...>`）实现，没有改 `include`、没有改断言、没有改 `RUNS`、没有改计时起止点。
- `docs/specs/**`（冻结，含 `performance.md` 的四个数字与 110% 线）、`docs/adr/**`、`docs/ROADMAP.md`、`docs/ARCHITECTURE.md`：0 改动。
- `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`tsconfig*.json`、`vitest.config.ts`、`playwright*.ts`、`.node-version`：0 改动。
- 保护四树（`apps/site-runtime/design-exports|block-drafts|block-adapted|style-families`，693 文件）、`tests/visual/baselines/**`、生产准入状态、任何资产：0 改动。
- 继承交付完整性：以开工清单 1,080 条路径为基准，与兄弟树 `w16-s7-acceptance-cost` 逐文件比对 SHA-256，**1,079 个完全一致、1 个预期改动（`docs/README.md`）、0 个意外改动、0 缺失**（`tests/.tmp/w16-s7-b02-evidence/inherited-verify.json`）。

### 1.5 不进入仓库的本阶段产物（gitignored，供主对话复核时参考）

| 位置 | 内容 |
| --- | --- |
| `w16-s7-b02-round1.log` … `round3.log` | 三轮主证据完整 `pnpm perf:measure` 输出 |
| `w16-s7-b02-round4-measure-only.log`、`w16-s7-b02-round5-two-file.log` | 两轮对照实验输出 |
| `tests/.tmp/w16-s7-b02-evidence/round{1..5}-result.json` | 每轮机读结果（含 `info.b02Seconds` 原始三值） |
| `tests/.tmp/w16-s7-b02-evidence/round{1..5}-preflight.txt` | 每轮前置现场快照（残留、进程、CPU 3 s 占用、空闲内存、电源计划、锁与 HEAD） |
| `tests/.tmp/w16-s7-b02-evidence/protection-before.json` / `protection-after.json` | 保护面前后逐文件 SHA |
| `tests/.tmp/w16-s7-b02-evidence/stats.json` | 由 5 份 result JSON 算出的分布统计 |
| `tests/.tmp/w16-s7-b02-evidence/docs-check-pending.log` / `docs-check-repair.log` | 门禁首败日志（规则 4，EXIT=1）与返修阶段门禁通过日志 |
| `tests/.tmp/w16-s7-b02-evidence/protection-repair-before.json` / `protection-repair-after.json` | 返修前后保护面逐文件 SHA |
| `tests/.tmp/w16-s7-b02-evidence/repair-status-before.txt` / `repair-status-after.txt` | 返修前后工作区路径清单（逐行相同） |
| `tests/.tmp/w16-s7-b02-evidence/{keeper,preflight,protection,env,extract,stats}.mjs` | 本阶段自用的只读工具脚本 |
| `lock-heartbeat.log` | 本树 `.lock` 心跳 |

## 2. 精确回滚（逐文件，禁止整树重置）

**红线**：不得使用 `git reset --hard` / `git clean` / `git checkout -- .` / `git restore .`。这些操作会抹掉 S0–S7 的**未提交继承交付**（1,080 项）。

### 2.1 全量回滚（撤销本阶段全部文档产出）

1. 删除 3 个新增文档（逐路径删除，不用通配符、不递归删目录）：
   `docs/dev/w16-s7-b02-verification-plan.md`、`docs/dev/w16-s7-b02-evidence.md`、`docs/dev/w16-s7-b02-handoff.md`。
2. 恢复 `docs/README.md`：用前像 `5407a5d99f0c65a65975936bcd2c995384d20d90dc13557196ed6263339f4d22` 对应内容恢复。该前像即本阶段开工态（也等于 S7 性价比阶段交接记录中的终态），**不要**从 HEAD 取——HEAD 的 `docs/README.md` 缺 S2–S7 的 60 余条继承索引。若无该前像的副本，删掉三条 `w16-s7-b02` 索引行后执行 `--write-index` 亦等价。
3. 复核：`pnpm docs:check`、`git diff --check`；确认 `.lock` 已释放、HEAD 仍为 `ef29e08…`。
4. 可选清理（不影响仓库状态）：删除 `w16-s7-b02-*.log` 与 `tests/.tmp/w16-s7-b02-evidence/`。这些都在 `.gitignore` 覆盖范围内。

### 2.2 只撤返修、保留测量证据

1. 把三份 `docs/dev` 文档的 frontmatter `summary` 改回测量阶段原文（这是 README 索引的唯一来源）：
   - plan：`只测量、归因、留证的 B-02 波动核验计划：目标、取舍、允许文件、原子步骤、命令白名单、提交切片与验收清单；不改阈值、不改产品代码`
   - evidence：`同机同码连续 5 轮 pnpm perf:measure 的退出码、原始 B-02 三值、分布统计、可比性对照、归因结论与保护面复核；不判阈值、不放行`
   - handoff：`交回文件清单、逐文件精确回滚、保护核验、锁释放记录与遗留项归属；只做测量与证据，不判阈值、不放行`
2. 执行 `node scripts/check-agent-docs.mjs --write-index`，`docs/README.md` 即回到测量阶段终态（`6d72c1ea…407a5`）。README **不能**由 SHA 反向还原，只能按此路径重建；正文（含 §9/§11）需人工回退，**SHA-256 只能校验、不能还原内容**——若需逐位回到返修前正文，必须使用外部保存的副本。
3. 复核：`pnpm docs:check`、`git diff --check`、`sha256sum` 与 §1.2 的「返修前」列逐项比对。

## 3. 遗留问题与归属

| 遗留项 | 现状 | 归属 |
| --- | --- | --- |
| **B-02 是否满足 ≤2 s** | **未判定**。基准机未复核；5 轮覆盖 3 种命令组成、每种组成仅 1 次运行，组成与时间漂移混杂，未完成因果归因；合并 15 个值只是跨配置描述统计 | 主对话。需要先决定「在哪台机器上判定」，再决定是否需要受控实验 |
| **基准机** | 不可用。全仓唯一性能记录与本阶段全部测量都在 i9-14900HX / 32 线程 / 31.73 GiB 上；`performance.md` §3.1 的 4 物理核 / 8GB 机器从未被用于测量 | 主对话 / 站长：是否申请或调配合规机器 |
| **跨会话 24.7% 差异** | **未归因**。有证据排除的只有：代码与派生参数、HEAD、电源计划、本机池并发（五轮恒为 4）。**未**排除：测试组成（与时间漂移混杂）、B-01 前置（本阶段无数据）、并发负载、内存压力、CPU 频率与温度、输入图随机性 | 主对话裁定是否需要立项做受控实验（需只读的 CPU 频率 / 温度 / 逐进程 CPU 采样，属新工具或新依赖，须先开 ADR） |
| **并发池取值与物理核数无固定换算** | `packages/media/src/pool.ts:24` 为 `min(4, max(1, availableParallelism() - 1))`，取的是**实测可用并行度**；本机实测 32 → 4。原稿「4 核基准机必为 3」已撤回。基准机必须在测量时记录 `availableParallelism()` | 未来在基准机上测量时的口径注记，本阶段不改实现、不改契约 |
| **B-02 输入每轮随机重生成** | 每轮 `beforeAll` 用 gaussian 噪声现场合成 50 张图（`tests/perf/measure.test.ts:140`），B-02 取 `photoFiles[0]`；**未留存输入 SHA**，跨轮字节相同未被验证 | 主对话：若要做受控对比，需先固定输入或逐轮留 SHA（属 `tests/perf/**` 变更，需另批授权） |
| **宿主删除守卫拦截测试清理** | 每轮 `afterAll` / `finally` 留下约 788 MB / 888 文件在 `tests/.tmp`，本阶段逐轮手工清理 | 环境层；与产品无关。若长期影响性能测量，需在测试侧改为分批删除（属 `tests/perf/**` 变更，需另批授权） |
| `pnpm check` 未全绿（继承 `watch.test.ts` 全量并发 flaky） | 本阶段未运行 `pnpm check`（无代码改动，不属本阶段问题） | 主对话，沿用 S7 性价比阶段 §4.3 的裁定 |
| S7 整体完成、W16 终验、生产放行、P3/P4、来源许可、字体闭包、人工视觉、生产准入 0/101 | 均未变 | 主对话及后续阶段；本阶段不得宣布 |

## 4. 锁

- 本树 `.lock` 由常驻 keeper 进程（pid 6700，host `Full-champion`，session `w16-s7-b02-verification-20261107`，`head` 记 `ef29e08…`）以 `wx` 原子独占创建，每 30 s 写 `lock-heartbeat.log` 心跳，全程持有到文档与门禁复核完成之后。
- 全程**未触碰** `templates-w14`（pid 77924，session `w16-architecture-design-20261031`）或其他任何工作树的锁；开工前逐树只读确认过锁状态。
- 释放：终止 pid 6700 → 核实 `.lock` 的 `pid` / `sessionId` / `head` / `worktree` 四项 → 仅删除本树 `.lock`。
- **实测释放记录**：keeper 于 `2026-11-07T09:36:21Z` 被终止（累计持有 21 分 30 秒）；末条心跳为 `2026-11-07T09:35:51.883Z … alive`，**没有 `sigterm-exit` 行**——Windows 不投递 POSIX 信号，`process.on('SIGTERM')` 处理器未执行，属预期行为，非锁状态异常。归属四项核实通过后删除 `.lock`，删除后 `ls .lock` 为空。
- 释放后复核 `templates-w14/.lock` 内容与开工时逐字相同（`startedAt` 仍为 `2026-10-31T07:49:48.6802214+00:00`，pid 77924），确认未被触碰。
- **返修会话重新取锁**：`2026-11-07T11:47:46Z` 由同一 keeper 以 `wx` 重新创建本树 `.lock`（pid 62272，host `Full-champion`，session `w16-s7-b02-verification-20261107-repair`，`head` 记 `ef29e08…`），心跳续写同一 `lock-heartbeat.log`；返修全程持有，收尾按 pid / sessionId / head / worktree 四项核实后仅删除本树 `.lock`。释放时间与末条心跳见最终交卷报告。
- 返修期间 `templates-w14/.lock` 的 SHA-256 记录为 `aecd3907b2de7ba1aecb47ec7839babb695932e015e89facae071f1113475e30`，与返修前逐位一致（只读核对，未触碰）。

## 5. 主对话独立验收建议

| 步 | 动作 |
| --- | --- |
| 1 | 核对 HEAD detached `ef29e08`、`git status --porcelain -uall` 相对开工 1,081 行的净增项（应为 3 个新文档 + `docs/README.md`，`.lock` 已释放）；返修前后路径集合应完全相同 |
| 2 | 读 `docs/dev/w16-s7-b02-evidence.md` §5.1 原始值与 §5.2 的**跨配置**统计，核对「R1–R3 两类输出、第三类仅出现在 R5」这一区分 |
| 3 | 复算保护四树 693/693 与聚合 `e63840ce…ccadd9`（含返修阶段）；确认 `packages/**`、`apps/**`、`scripts/**`、`tests/perf/**`、`docs/specs/**` 零改动 |
| 4 | 读证据 §11 修订记录，逐条核对 7 处更正与被撤回的原表述 |
| 5 | 如需复核测量，按 `w16-s7-b02-round1.log` 的命令原样重跑（`PATH` 前置 Node 24.11.1，串行，逐轮清理 `tests/.tmp/perf-*`） |
| 6 | 裁定「在哪台机器上判定 B-02」，再决定是否需要受控实验、是否开 ADR。本阶段不提供阈值建议 |
