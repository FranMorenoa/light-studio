---
title: W16 S7 B-02 性能波动专项核验计划
summary: 只测量、归因、留证的 B-02 波动核验计划：目标、取舍、允许文件、原子步骤、命令白名单、提交切片、验收清单与计划/实际偏差；不改阈值、不改产品代码
status: living
updated: 2026-11-07
sources:
  - docs/specs/performance.md
  - docs/dev/w16-s7-cost-evidence.md
  - docs/dev/w16-s7-cost-handoff.md
  - docs/dev/w16-s7-master-acceptance.md
  - tests/perf/measure.test.ts
  - scripts/measure.vitest.config.mjs
  - scripts/measure-performance.mjs
  - AGENTS.md
---

# W16 S7 B-02 性能波动专项核验计划

> 本阶段的唯一产出是**测量、归因与证据**。不修产品代码、不改性能阈值、不改性能脚本、不作发布放行判定。
> 结论口径固定为「B-02 波动核验完成，等待主对话独立验收」，不得升格为 S7 完成或生产放行。

## 0. 基线与现场核验（开工实测）

| 项 | 值 | 核验方式 |
| --- | --- | --- |
| 工作树 | `E:/project/code/Photography/w16-s7-b02-verification` | `git worktree list` |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0`（detached，全程不变） | `git rev-parse HEAD` |
| 开工变更 | `git status --porcelain -uall` **1,081** 行 = 继承 1,080 项 + 本树新建 `.lock` 1 项 | 清单 `tests/.tmp/w16-s7-b02-evidence/status-before.txt` |
| 开工 `.lock` | 无（主对话准备锁已释放，符合任务书） | `ls .lock` |
| 他树锁 | 仅 `templates-w14` 持有（pid 77924，session `w16-architecture-design-20261031`），本阶段全程只读、不触碰 | 逐树 `cat .lock` |
| 保护四树 | 693 文件 / 6,678,906 B / 聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` | `tests/.tmp/w16-s7-b02-evidence/protection.mjs before` |
| `pnpm-lock.yaml` | `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad` | `sha256sum` |
| TypeScript | 6.0.3（`pnpm install --frozen-lockfile` 后实测） | `node -p` |
| 开工 `pnpm docs:check` | EXIT=0，10 条规则全绿 | `docs-check-before.log` |

保护四树聚合摘要与 S5/S6/S7 三阶段记录**逐位相同**，说明本树继承内容与已验收树一致，未发生内容漂移。

### 0.1 锁（写前取得，常驻持有）

- 由 `tests/.tmp/w16-s7-b02-evidence/keeper.mjs` 常驻进程以 `wx` 原子独占创建 `.lock`（pid 6700，host `Full-champion`，session `w16-s7-b02-verification-20261107`，`head` 记 `ef29e08…`），每 30s 写 `lock-heartbeat.log` 心跳；心跳发现锁被删或 pid 不符即自行退出，不重建。
- 所有写入发生在取锁之后。未观察、未修改、未删除 `templates-w14` 或其他任何工作树的锁。

### 0.2 环境前置（仓库外或 gitignored，不构成仓库变更）

1. 本树开工无 `node_modules`，执行一次 `pnpm install --frozen-lockfile`（6.8s，EXIT=0）；`pnpm-lock.yaml` SHA-256 前后同为 `b0433ec6…`。
2. PATH 上的 Node 默认是 v22.22.2，而 `.node-version` 要求 24.11.1；所有测量命令统一加 `PATH=E:/software/develop/envs/nodejs-24.11.1:$PATH` 前缀，**未改任何工具链文件**。
3. 证据与日志落在 `tests/.tmp/w16-s7-b02-evidence/`（`.gitignore` 覆盖的 `tests/.tmp/` 内）与仓库根 `*.log`（`*.log` 被忽略）。两者都不进入 `git status`，不污染「前后差异仅限允许文件」的判据。

## 1. 目标

1. 用**既有测量入口**（`pnpm perf:measure` → `scripts/measure-performance.mjs` → `tests/perf/measure.test.ts`，独立 vitest 配置）在同一工作树上连续产出 ≥3 轮独立结果，每轮保留完整日志、真实退出码与 B-02 原始三次值。
2. 解释同一台机器上两次已有测量（2.387 s/张 vs 1.914 s/张，见 §2）之间约 20% 差异：能归因的写明证据链，不能归因的明确写「未归因」。
3. 明确回答：本机结果**不能**支撑性能门槛判定，并写清仍需什么条件才能判定。

## 2. 已知冲突证据（原样保留，不改写、不重算）

| 来源 | B-02 三次原始值（s/张） | 中位数 | 与 ≤2s 的关系 |
| --- | --- | --- | --- |
| S7 性价比阶段（`w16-s7-acceptance-cost`） | 2.451 / 2.387 / 2.288 | 2.387 | 119.4%（>110%，当时记「超预算」） |
| 主对话在同一验收工作树独立复跑 | 1.914 / 1.852 / 1.923 | 1.914 | 95.7%（<100%） |

两次测量均来自 i9-14900HX / 32 vCPU / 约 32GB 内存环境；该环境**不是** `docs/specs/performance.md` §3.1 的基准机（Windows 11 + 4 物理核 / 8GB + SSD + Node 24.11.1 + 平衡及以上电源 + 无杀毒干扰）。

**第三次记录（本阶段顺带核对，不并入上表）**：`docs/dev/w16-s7-master-acceptance.md` §独立复跑 记的是 **1.962 / 1.673 / 1.969，中位 1.962**，与任务书引用的「1.914 / 1.852 / 1.923」不是同一组数字。两者都可能真实存在，但引用时必须各自标注出处；本阶段不对二者做取舍，也不把任何一组当作基准值。

结论：同一台非基准机上，B-02 的观测区间已横跨 **1.673–2.451 s/张**（约 46% 跨度，含第三次记录）。这本身说明**波动幅度大于阈值判定所需的精度**，因此本阶段的首要问题是「波动来源」，不是「是否达标」。

## 3. 取舍（不重开的判断）

| 决策 | 选择 | 理由 | 放弃的替代 |
| --- | --- | --- | --- |
| 测量入口 | 原样 `pnpm perf:measure` | 任务书要求优先复用既有测试；改入口即失去与前两次测量的可比性 | 自写计时脚本（不可比）、改断言（掩盖波动） |
| 轮次规模 | 每轮 = 一次完整 `pnpm perf:measure`（B-01～B-04 + 3 次 B-02），共 3 轮主证据 + 1 轮隔离实验 | B-02 在同一进程内紧跟 B-01（50 张全量派生）之后执行，只有整轮复跑才能复现真实上下文 | 只跑 B-02 单用例（丢弃上下文，作为对照实验而非主证据） |
| 并发 | 严格串行，一次只跑一条性能命令 | 并发会直接污染 B-01/B-02/B-03 | 并行跑（会把波动归因变成噪声） |
| 机器状态 | 不调电源计划、不调进程优先级、不关杀毒、不设 CPU 亲和 | 任务书禁止调整系统设置；且调了之后数字不可比 | 「优化到达标」（等同改测量条件） |
| 基准机 | 若无可用的 4 物理核 / 8GB 机器，明确写「基准机复核未执行」 | 非基准机结果不得作为发布基准 | 用本机加 CPU 亲和模拟 4 核（属改测量条件，且与 §3.1 物理核口径不等价） |
| 缺陷处置 | 若测量揭示实现缺陷，只记录复现与证据并停止 | 修 `packages/**` / `apps/**` 超出本阶段授权 | 顺手修（越界） |
| 阈值 | 一个字不改 | 短期重测不得折算为阈值修改 | 按测量结果反推新阈值 |

## 4. 允许文件（写域白名单）

**允许新增**

- `docs/dev/w16-s7-b02-verification-plan.md`（本文）
- `docs/dev/w16-s7-b02-evidence.md`（实测证据与统计）
- `docs/dev/w16-s7-b02-handoff.md`（交接、回滚、遗留归属）

**允许修改**

- `docs/README.md`：唯一允许的机械重生成（新增 3 份 `docs/dev` 文档后，`docs:check` 规则 4 要求索引与 frontmatter 一致）。

**条件允许（本计划预判为 0 处）**

- `tests/perf/**` 测试辅助：仅当复现所必需时新增；**不得修改既有断言、不得放宽 `expect`、不得改 `RUNS` / 样本规模 / 计时起止点**。本阶段 §5 的实验设计不依赖新增辅助，故预期为 0 处；若最终确实为 0 处，证据与交接中须逐字写明。

**严禁修改（违反即返工）**

`packages/**`、`apps/**`（含 `apps/site-runtime/design-exports|block-drafts|block-adapted|style-families` 四棵保护树）、`scripts/measure-performance.mjs`、`scripts/measure.vitest.config.mjs`、`tests/perf/measure.test.ts` 的既有断言、`docs/specs/**`（冻结）、`docs/adr/**`、`docs/ROADMAP.md`、`docs/ARCHITECTURE.md`、`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`tsconfig*.json`、`vitest.config.ts`、`playwright*.ts`、`.node-version`、`tests/visual/baselines/**`、生产准入状态与任何资产。

同时禁止：`git reset` / `clean` / `checkout` / `restore`、以 HEAD 覆盖继承内容、提交 / 合并 / 推送 / 建分支、改 HEAD、删除或改写继承交付、触碰他树锁。

## 5. 原子步骤与命令

每步之间串行；每步都记录退出码与日志路径。

| 步 | 动作 | 命令 | 产出 |
| --- | --- | --- | --- |
| S0 | 基线核验（已完成） | `git rev-parse HEAD`；`git status --porcelain -uall`；`protection.mjs before`；`pnpm docs:check` | `status-before.txt`、`protection-before.json`、`docs-check-before.log` |
| S1 | 取锁并起 keeper（已完成） | `node tests/.tmp/w16-s7-b02-evidence/keeper.mjs`（后台常驻） | `.lock`、`lock-heartbeat.log` |
| S2 | 环境与样本摘要 | `node -p`（`os` 字段）；`pnpm -v`；`sha256sum pnpm-lock.yaml`；`tasklist` 并发快照 | `env.json`、`round{N}-preflight.txt` |
| S3 | 第 1 轮 | `pnpm perf:measure`（`PATH` 前置 Node 24.11.1） | `w16-s7-b02-round1.log`、`round1-result.json` |
| S4 | 第 2 轮 | 同上 | `round2.log`、`round2-result.json` |
| S5 | 第 3 轮 | 同上 | `round3.log`、`round3-result.json` |
| S6 | 隔离实验（对照） | `PERF_RESULT=... pnpm exec vitest run --config scripts/measure.vitest.config.mjs -t "B-02\|B-03"`：跳过前置 B-01，只留 B-02+B-03 汇总 | `round4-isolated-b02.log`、`round4-result.json` |
| S7 | 统计与归因 | 由 §6 口径计算（脚本读 JSON，不改仓库文件） | 证据文档 §统计 |
| S8 | 保护面复算与门禁 | `protection.mjs after`；`git status --porcelain -uall`；`git diff --check`；`pnpm docs:check`（必要时先 `node scripts/check-agent-docs.mjs --write-index`） | `protection-after.json`、`status-after.txt`、门禁日志 |
| S9 | 释放本树锁 | 终止 keeper pid 6700 → 核实 pid/session/head → 删除 `.lock` | 心跳末行 `sigterm-exit` |

**每轮开始前的固定前置检查**（任务书第 3 条）：`ls tests/.tmp` 确认无上一轮遗留 `perf-photos-*` / `perf-import-*` / `perf-derive-*` / `perf-preview-*` / `perf-build-*` 目录；`tasklist` 确认无上一轮 vitest/node 子进程残留；记录空闲内存。若出现遗留，只清理**本轮自己产生**的 `perf-*` 目录，不动任何继承数据与用户数据。

**为什么 S6 用 `-t` 过滤而不是改文件**：`-t` 是 vitest 运行期过滤，不触碰仓库任何字节；它把「B-01 在同一进程里先跑完 50 张全量派生」这一上下文移除，从而把「上下文效应」与「机器/热噪声」分开。注意该实验因跳过 B-01 会使 B-01/B-04 判定为 `not-measurable`，只用于比对 `info.b02Seconds`，不进入主证据表。

## 6. 统计口径（先写死，避免事后挑选）

- 单轮内：3 次 B-02 值 → 轮内中位数、极差（max−min）、首末差。
- 跨轮：3 轮轮内中位数 → 轮间中位数、轮间极差；全部 9 个原始值的分布 → 最小值、P25、中位数、P75、最大值、极差、MAD。
- 离散度对比：**轮内极差**（同一进程、连续三次）与**轮间中位数极差**（跨进程）分别报出；若轮间差异显著大于轮内，指向机器状态/上下文，而非单次测量噪声。
- 不删任何失败样本；若某轮退出码非 0，该轮整轮记录并保留日志，不重跑来「洗掉」。
- 判定口径只引用 `docs/specs/performance.md` §5（>110% 阻塞、105%–110% warning），**但本阶段不对 B-02 下判定**：§3.1 基准机不满足，任何判定都无效。

## 7. 提交切片（仅计划，本阶段不提交）

1. `docs(perf): 新增 W16 S7 B-02 波动核验计划`——仅 `docs/dev/w16-s7-b02-verification-plan.md`。
2. `docs(perf): 记录 B-02 三轮实测与波动归因证据`——`docs/dev/w16-s7-b02-evidence.md` + `docs/README.md` 索引重生成。
3. `docs(perf): 交接 B-02 波动核验结论与回滚入口`——`docs/dev/w16-s7-b02-handoff.md`。

三片均为文档，无代码、无测试断言、无阈值。**本阶段一律不执行提交**，切片留作主对话汇流时的可选粒度。

## 8. 验收清单

1. `pnpm perf:measure` 每轮真实退出码、完整日志、B-02 三次原始值与统计摘要齐全，失败样本不删。
2. 前后工作区差异仅限 §4 允许文件（用 `status-before.txt` 与 `status-after.txt` 逐路径比对，净增项逐条列名）。
3. 依赖锁、TypeScript、阈值、性能脚本、产品代码、保护资产零变化（前后保护面聚合摘要逐位比对）。
4. `pnpm docs:check` EXIT=0；`git diff --check` EXIT=0；`docs/README.md` 已按规则机械重生成。
5. HEAD 仍为 `ef29e08…`；未提交、未合并、未推送、未建分支；本树自有 `.lock` 已释放，他树锁未被触碰。
6. 明确写出：本证据能否支撑性能判定（预期：不能，因基准机未复核）、基准机是否可用、哪些问题仍未解决及归属。
7. 结论只表述为「B-02 波动核验完成，等待主对话独立验收」。

## 9. 计划与实际偏差（返修追加，不改上文）

> 本节由主对话验收定向返修追加（2026-11-07 晚），用于**如实记录计划与执行的不一致**。上文 §3、§5、§6 保留原计划写法，**不追溯修改**；凡本节列出的偏差，以本节为准。

| # | 计划（原文位置） | 实际执行 | 性质与影响 |
| --- | --- | --- | --- |
| D1 | S6 用 `PERF_RESULT=… pnpm exec vitest run --config scripts/measure.vitest.config.mjs -t "B-02\|B-03"`，**跳过前置 B-01**，只留 B-02+B-03 汇总（§5 S6 与末段） | **未执行**。R4/R5 改用运行期**文件过滤**（`vitest run <file...>`），**两轮都仍然执行 B-01**（日志含 B-01 用例通过记录与 `info.b01ImportSeconds`） | 原实验目标「移除 B-01 上下文」**未达成**。R4/R5 只构成「B-02 之后同进程是否还有别的性能文件」的对照；「B-01 前置是否拖慢 B-02」在本阶段**没有数据** |
| D2 | 「每轮 = 一次完整 `pnpm perf:measure`，共 3 轮主证据 + 1 轮隔离实验」（§3 轮次规模） | 3 轮主证据 + **2 轮**对照（R4 仅 `measure.test.ts`、R5 复刻主对话两文件组成） | 对照轮数增加 1，主证据轮数不变 |
| D3 | 隐含假设「同一次运行里其它性能测试文件在 `measure.test.ts` 之前」（§5 末段「前置 B-01」「前置了别的文件」的表述源头） | 原始日志显示五轮 `measure.test.ts` 都是同进程内**第一个**执行的文件（R1 第 8 行、R5 第 7 行），其它文件在其后 | 该假设**不成立**；证据文档 §4 / §6.1 已按日志改正 |
| D4 | 统计口径为 3 轮 9 个原始值的分布（§6） | 实际 5 轮 **15 个值**，跨 3 种命令组成 | 合并值只能作**跨配置描述统计**，不能当同分布样本；证据 §5.2 已改口径 |
| D5 | 未预见文档门禁会失败（§5 S8 只写「必要时先 `--write-index`」） | 新增 3 份文档后首次 `docs:check` **失败**（规则 4，EXIT=1），机械重生成索引后通过 | 属流程性失败，不涉及测量数值；证据 §9 已单列「首败记录」 |
| D6 | 未预见 B-02 输入每轮随机重生成、且不留 SHA（§6 未列该因素） | `tests/perf/measure.test.ts:132-145` 每轮用 gaussian 噪声现场合成；B-02 取 `photoFiles[0]`（第 208 行）；五轮 `b01PhotoBytesTotal` 各不相同 | 「跨轮输入字节相同」**未被验证**，列为未受控因素；证据 §5.4 |
| D7 | 未预见「4 物理核 ⇒ 池并发 3」的推算错误（证据文档 §3 / §7 曾如此写） | `packages/media/src/pool.ts:24` 为 `min(4, max(1, availableParallelism() - 1))`，取决于**实测可用并行度**，不是物理核数 | 跨机比较必须在基准机实测 `availableParallelism()`；证据 §3 / §6.1 / §7 已改 |
| D8 | 基准机复核按 §3 的条件分支处理 | **未执行**，无合规机器 | 结论仍为「基准机复核未执行」，本机数字不得作发布基准 |

**返修轮自身的边界**：本轮（2026-11-07 晚）只修改 `docs/dev/w16-s7-b02-{verification-plan,evidence,handoff}.md` 与机械重生成的 `docs/README.md`；**未重跑任何性能命令**，未改 `tests/perf/**`、未改阈值与产品代码；本树锁 pid 62272（session `w16-s7-b02-verification-20261107-repair`），收尾按归属核实后释放。

**为什么保留原方案不改写**：§5 的 S6 是「当时怎么计划的」的原始记录。事后把它改成「本来就用文件过滤」，会让读者无法判断哪些结论来自设计、哪些来自事后调整；偏差单列在本节，审计时可逐条对照。
