---
title: W16 S7 watch.test.ts:97 不稳定失败根因修复证据
summary: 全量 pnpm check 下两处不稳定失败的根因修复（watch 自写抑制、project-io 原子写 EPERM）、资源闭包测试清理返修与事实勘误；含取证时间线、确定性红绿、逐轮全量门禁真实结果、压力进程收尾、继承状态核验与逐文件回滚
status: living
updated: 2026-11-08
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-watch-test-repair-plan.md
  - docs/dev/w16-s7-cost-evidence.md
  - docs/dev/testing.md
  - apps/studio/src/server/watch.ts
  - tests/unit/studio/server/watch.test.ts
  - packages/project-io/src/atomic.ts
---

# W16 S7 watch.test.ts:97 不稳定失败根因修复证据

> 本文件是 `docs/dev/w16-s7-watch-test-repair-plan.md` 的执行回填。所有数字均来自真实命令产物，
> 原始日志落在 `tests/.tmp/watch-repair/`（`*.log` 与 `tests/.tmp/` 均被 gitignore，不入库）。
> 结论建立在命令产物上；自然负载未复现之处如实标注，不谎称已自然复现。

## 0. 基线与授权边界

- 工作树 `E:/project/code/Photography/w16-s7-watch-test-repair`，detached HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`（收尾复核未变）。
- 继承基线：**114 个跟踪修改 + 969 个未跟踪交付**，全部保留。`pnpm-lock.yaml` SHA-256 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`（收尾复核未变；它本就是 114 个继承修改之一）。
- 本树 `.lock`（第一轮）：`mode=session`、`sessionId=w16-s7-watch-test-repair-20261108`、keeper PID 48008、host `Full-champion`、`startedAt=2026-11-08T01:02:25.578Z`。第一轮收尾核实归属后只释放本对话锁。
- 本树 `.lock`（返修轮）：`mode=session`、`sessionId=w16-s7-watch-test-repair-r2-20261108`、keeper PID 37860（Windows 进程核验存活）、host `Full-champion`、`startedAt=2026-11-08T05:53:24.000Z`。返修收尾核实归属后只释放该锁。
- 本轮**不**提交/合并/推送/建分支，**不** reset/clean/checkout/restore，**不**调用子代理。
- 主修改范围限 `apps/studio/src/server/watch.ts`、`tests/unit/studio/server/watch.test.ts`；`index.ts` / 保存写入接线**零改动**（取证证明无需）。
- 未用任何禁止的消红手段：未加长 `SELF_WRITE_WINDOW_MS`（仍 1500）、未加固定 sleep、未放宽断言、未重试测试消红、未降并发、未改 Vitest 配置、未从 `pnpm check` 排除测试。

## 1. 根因取证（不是照抄历史推断）

### 1.1 历史现象（仅现象，根因未证明）

`docs/dev/w16-s7-cost-evidence.md` §4.3：全量第 3/4/5 轮同一断言 `watch.test.ts:97`（`保存触发的写不广播 file.changed`，`expect(...).toBe(false)` 实际 `true`）失败；隔离 4/4 通过；排除 S7 新增单测后全量仍失败同一断言。历史定性「继承基线 flaky」是**现象记录**，本轮重新取证。

### 1.2 代码事实（已读源码）

- 保存链 `state.ts` `writeTextAtomic`（tmp+rename）先落盘，`recordSaved` 同步调 `onFilesWritten` → `index.ts` `watcher.suppress(paths)`，登记 `expiry = now() + 1500`。
- `index.ts` 构造 `ProjectWatcher` 未注入 `now`，watcher 用真实 `Date.now`（测试 helper 的 `FIXED_NOW` 只给 `StudioService`，不影响 watcher）。
- 旧 `watch.ts` 的自写抑制**只在防抖到期 `emitIfFresh` 用墙钟 `this.now()` 复查一次**：`if (this.now() < expiry) return;`。`enqueue`（事件到达）不查抑制。
- 注释与实现分叉：文件头自称「判定放两处」，实现只有「到期」一处。

### 1.3 instrumentation 时间线（临时打点，诊断后完全还原）

在 `suppress` / `enqueue` / `emitIfFresh` 打时间戳日志，低负载全量下抓到 W004（自写抑制用例的目标路径 `content/works/01JD8Q2W3X4Y5Z6A7B8C9DW004.md`）的真实时间线（`watch-debug.log` 第 10–15 行， epoch ms 取尾六位）：

```
400319 ENQUEUE     path=W004.md selfWrittenExpiry=undefined withinWindow=false   ← 事件到达，suppress 尚未登记（Windows 同轮顺序竞态）
400319 SUPPRESS    expiry=401819 paths=W004.md                                    ← 登记 expiry = 到达 + 1500
400321 ENQUEUE     path=W004.md selfWrittenExpiry=401819 withinWindow=true        ← 第二条事件（原子写多事件），已见 expiry
400656 EMIT_CHECK  path=W004.md expiry=401819 suppressed=true                     ← 防抖回调在到达 + 337ms 跑，墙钟 < expiry → 抑制
400657 EMIT_CHECK  path=content/works expiry=401819 suppressed=true               ← 父目录一并抑制
```

**机制判定**：抑制成立与否取决于「防抖回调真正跑起来的墙钟」与 expiry 的比较。本抓到的回调延迟是 337ms（≈300ms 防抖 + 排程），远小于 1500ms 窗口，故抑制成功、用例通过。全量并发抢占 CPU 时，`setTimeout` 回调从到达至执行的墙钟延迟可被拖过 1500ms；一旦 `emitIfFresh` 运行时 `this.now() >= expiry`，旧实现把**本服务自己的保存写**当外部改动广播 → 断言 `toBe(false)` 得 `true`。隔离运行事件循环空闲，延迟恒为 ~300ms，故稳定通过。

这落在计划 §3 的**子情形 (b)**：事件到达仍在窗口内（`arrivedAt < expiry`），但防抖 firing 被负载拖过窗口。子情形 (a)（到达本身被拖过窗口）在本取证中未出现；即便出现，锚定到达时刻的修复对 (a) 也会按「到达即窗外」正确广播（与外部编辑一致），不引入误抑制。

### 1.4 自然复现：如实标注未达成

- 定向基线 `pnpm exec vitest run tests/unit/studio/server/watch.test.ts`：EXIT=0，4/4（`01-isolated-baseline.log`）。
- 全量 `pnpm test` 连续 4 轮（`02-full-test-repro.log`、`03-repro-round1..3.log`）全部 EXIT=0，watch 4/4，**自然 flaky 未复现**（当前机器负载低于历史失败时）。
- CPU 负载下全量 1 轮（`04-full-under-load.log`）：EXIT=1，但 3 处失败均为 `block-build.test.ts` / `s5-batch-resources.test.ts` 的 `Test timed out in 30000ms`（40 路 CPU 压力下的重构建超时），**watch.test.ts 仍 4/4 通过**，与自写抑制无关。
- 结论：自然负载未复现该 flaky；根因由 §1.3 时间线 + §2 确定性红绿回归证明，**不声称已自然复现**。

## 2. 确定性回归：旧实现红、新实现绿

按 `testing.md` §6.1 注入时钟 + fake timers，直接驱动 `ProjectWatcher`，不依赖机器负载、不在断言路径加 sleep。新增 describe「自写抑制锚定事件到达时刻（负载拖晚防抖回调的根因回归）」3 用例（`watch.test.ts` 第 152–227 行）：

1. **窗口内到达、回调拖到窗口外才执行 → 仍抑制自写**：`suppress` 后 expiry=1_001_500，事件在 clock=1_000_000 到达，把 clock 拨到 expiry+100 再 `advanceTimersByTime(300)` 触发回调。断言 `onChange` 未被以 `x.md` 调用。**旧实现此处泄漏（红），修复后抑制（绿）**——这是针对根因的判据。
2. **窗口外的外部编辑：回调拖晚仍照常广播**：到达 clock=1_002_000 > expiry，回调再拖晚。断言广播。新旧都绿——守住「外部编辑要广播」保证。
3. **窗口尾带到达（到达+防抖越过 expiry）的外部编辑仍广播**：到达 clock=1_001_400 < expiry，但 到达+300=1_001_700 >= expiry。断言广播。新旧都绿——守住「有效抑制窗口不变」，排除候选 B 那种把窗口变相延长 300ms 的语义改动。

到期复检里的真实 `stat` I/O 由 `settleWatcher` 等明确事件（`onChange`）放行，墙钟上限兜底防挂死（fake timers 只接管 `setTimeout`/`clearTimeout`，`Date` 与线程池 `stat` 走真实设施）；这是本文件 `sse.next(pred, timeout)` 同款的可观察事件等待，不是定时 sleep（`testing.md` §3）。

**红绿真实结果**（最终 harness，墙钟上限版）：

- 旧实现（`watch.ts.preimage`，SHA `b80165b86b9a14a4a9d50f2b78c771afeccaadd3eed9184f0b4aff7ce8bd70bf`，== HEAD）：`11-red-final-harness.log`，EXIT=1，`Tests 1 failed | 6 passed (7)`，唯一失败正是用例 1「窗口内到达、回调拖到窗口外才执行 → 仍抑制自写（旧实现此处泄漏）」；用例 2/3 通过。
- 新实现（`watch.ts`，SHA `1607f1afe81a2c8d385e2008e1e88abf2cfdbf51b1f1d69a696a2ebe4d160074`）：`12-green-final-harness.log`，EXIT=0，`Tests 7 passed (7)`。

harness 演进留痕：单 `setImmediate` 不足以放行真实线程池 `stat`（`05-regression-red.log` 误绿）→ 50 轮 drain 得正确红（`05b`）→ 固定轮数上限在负载下与墙钟不相关、偶发尾带用例 0 调用（`10-targeted-run8`）→ 改墙钟上限等可观察事件（最终版），10 次定向全绿。

## 3. 最小修复（候选 C：锚定事件到达时刻）

取证确认子情形 (b) 主导，最终取**候选 C**（计划 §4 的 A/B 之外的最小根治，已回填计划）：

- `enqueue` 在 `isIgnored` 之后捕获 `const arrivedAt = this.now();`，传入防抖回调。
- `emitIfFresh(relative, arrivedAt)` 的抑制判定从 `if (this.now() < expiry)` 改为 `if (arrivedAt + DEBOUNCE_MS < expiry)`：用「到达 + 防抖」的**名义到期点**比窗口，不用回调真正跑起来的墙钟。

**为什么这是最小且不改语义**：

- 只去掉「回调被负载拖晚」这一项延迟。无拖晚时 `arrivedAt + DEBOUNCE_MS` 与回调墙钟逐字等价，判定不变。
- 有效抑制窗口仍是 `SELF_WRITE_WINDOW_MS=1500`（未加长）；窗口外外部编辑照常广播（用例 2/3 守住）；`dist/.studio/.lock` 不进事件、目录噪声丢弃、父目录一并抑制等保证全部不变（既有 4 用例继续通过）。
- 同时兜住 §1.3 的 Windows 同轮顺序竞态（登记晚于到达）：expiry 在 `emitIfFresh` 运行时才查 `selfWritten`（此时已登记），`arrivedAt` 在到达时捕获，两者解耦。
- **未改变自写抑制的产品语义或外部文件事件保证**，故不触发任务书第 4 条「暂停交主对话裁定」。候选 B（按文件状态判定、会扩语义）未采用。

核心逻辑改动 = 1 处比较 + 1 处到达时刻捕获；其余为注释。`DEBOUNCE_MS=300`、`SELF_WRITE_WINDOW_MS=1500` 常量未动；`this.now` 仍用于 `suppress` 与 `enqueue`（无 unused 字段）。`index.ts` / 保存接线零改动。

## 4. 验证命令真实结果（逐次留档，不隐藏失败）

### 4.1 定向稳定性（连续 10 次）

`pnpm exec vitest run tests/unit/studio/server/watch.test.ts` 连续 10 次（`13-targeted-final-run-1..10.log`、`13-targeted-final-summary.log`、`13-targeted-final-counts.log`）：**10/10 EXIT=0，每次 `Tests 7 passed (7)`，TOTAL pass=10 fail=0**。

### 4.2 全量门禁 `pnpm check`（7 轮，含 1 轮无关失败，全部如实记录）

| 轮 | 日志 | EXIT | Test Files | Tests | watch.test.ts | 耗时 |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | `14-check-round1.log` | 0 | 201 passed (201) | 2969 passed \| 1 skipped (2970) | 7/7 ✓ | 113.25s |
| R2 | `15-check-round2.log` | 0 | 201 passed (201) | 2969 passed \| 1 skipped (2970) | 7/7 ✓ | 112.83s |
| R3 | `16-check-round3.log` | **1** | 1 failed \| 200 passed (201) | 1 failed \| 2968 passed \| 1 skipped (2970) | **7/7 ✓** | 108.07s |
| R4 | `18-check-round4.log` | 0 | 201 passed (201) | 2969 passed \| 1 skipped (2970) | 7/7 ✓ | 100.93s |
| R5 | `19-check-round5.log` | 0 | 201 passed (201) | 2969 passed \| 1 skipped (2970) | 7/7 ✓ | 104.00s |
| R6 | `20-check-round6.log` | 0 | 201 passed (201) | 2969 passed \| 1 skipped (2970) | 7/7 ✓ | 101.30s |
| R7 | `24-check-round7-final-state.log` | 0 | 201 passed (201) | 2969 passed \| 1 skipped (2970) | 7/7 ✓ | 121.12s |

- **watch.test.ts 在全部 7 轮均 7/7 通过**；测试总数由继承 2967 升至 2970，恰为本轮新增 3 条回归（2967+3）。
- **R3 的失败不是 watch**：是 `tests/unit/project-io/migration.test.ts` 的 Windows `EPERM` rename（见 §5），属另一处无关继承 flaky；7 轮中仅 R3 出现一次（1/7）。
- **连续全绿由 R4–R5–R6–R7 达成（4 连绿）**；R1/R2 亦绿，R3 因无关 migration flaky 中断。**R7 是在全部代码与文档改动落地后的最终交付态复跑**，确认交付态整体通过 `pnpm check`。绝不隐藏 R3 只报末轮。
- 每轮前 6 环节（skills:check、commands:check、typecheck、lint、deps:check、format:check）均通过；R3 仅第 7 环节 test 因 migration 失败。

### 4.3 静态门禁（定向）

- `pnpm typecheck`：EXIT=0（`07-typecheck.log`）。
- 定向 lint：EXIT=0，0 error（`08-lint-targeted.log`）。
- 定向 format：EXIT=0（`09-format-targeted.log`）。
- 全量 lint / format 已随 §4.2 每轮 `pnpm check` 通过。

### 4.4 文档与空白门禁

- `pnpm docs:check`：见 §6（新增本文与计划后机械重生成索引，10/10 全绿）。
- `git diff --check`：见 §6（0 空白错误）。

## 5. 第二处无关继承 flaky：migration EPERM（交主对话裁定）

R3 全量唯一失败：

```
FAIL tests/unit/project-io/migration.test.ts > W16 v1 to v2 migration > recovers a residual transaction without automatic cleanup
Error: EPERM: operation not permitted, rename '...\tests\.tmp\migration\case-DaSlaB\project.json.tmp' -> '...\project.json'
  ❯ writeTextAtomic packages/project-io/src/atomic.ts:33:5
  ❯ restorePreimage packages/project-io/src/migration.ts:383:5
```

定性证据：

- `git diff --stat HEAD -- packages/project-io/src/atomic.ts packages/project-io/src/migration.ts tests/unit/project-io/migration.test.ts` **为空**——三者与 HEAD 逐字相同，既非继承修改也非本轮改动，是 pristine HEAD 代码。
- **观察**：失败路径是 Windows 原子写 `rename` 抛 `EPERM`，与 `watch.ts` 的事件抑制时序零依赖；本轮改动不可能影响 Windows 是否授予 `project.json.tmp` 的 rename 权限。
- **候选原因（未证实）**：Windows 上杀毒/索引服务或其它句柄持有者对临时文件持有瞬时句柄，把 `rename` 挡成 `EPERM`。本仓无系统级取证（未抓句柄持有者），仅凭「隔离通过、并行失败、瞬时错误码」推断为可重试的环境型瞬时失败。
- 隔离复跑 `pnpm exec vitest run tests/unit/project-io/migration.test.ts`：EXIT=0，`Tests 4 passed (4)`（`17-migration-isolated.log`）——说明失败与并行负载相关、隔离下不复现；**未自然复现**同一次失败（7 轮全量仅 R3 出现 1 次）。

**处置**：该 flaky 在本轮授权范围（`watch.ts` / `watch.test.ts` / index / 保存接线）**之外**，属 `packages/project-io` + `tests/unit/project-io`。按任务书第 3 条「根因要求扩大到范围以外，先停下并报告依据与所需授权」，本轮**零改动** migration 相关代码，记录复现并交主对话裁定是否另开修复授权。**未**用重试/sleep/降并发/排除等手段掩盖它。（后续：主对话已在同一工作树追加授权，见 §11 的修复与验证。）

## 6. 文档索引与门禁回填

- 新增本文与计划后，按仓库流程机械重生成索引：`node scripts/check-agent-docs.mjs --write-index`（不手改 `docs/README.md`）。
- `pnpm docs:check`：重生成前仅规则 4 失败（索引缺计划/本文条目，`21-docs-check-before.log`）；重生成后 10/10 全绿（`22-docs-check-after.log`）。规则 1 全程通过——本轮未跑 E2E，`tests/.tmp` 无带坏链的 `.md` 残留，无需清理。
- `git diff --check`：0 空白错误（`23-git-diff-check.log`）。
- `docs/ROADMAP.md`：仅在 §2 新增一条 2026-11-08  dated 段落记录本修复树成果与 migration 待裁定项；**未改写**历史性价比段落、**未改** S7 总项 `[ ]`、**未改**「S7 整体未完成、生产未放行」结论。

## 7. 改动文件与逐文件回滚

本轮实际改动（`git diff --stat HEAD` 与新增文件）：

| 文件 | 性质 | 回滚方式 |
| --- | --- | --- |
| `apps/studio/src/server/watch.ts` | 跟踪修改（HEAD 干净→修改，26 行） | 反向本轮 hunks；或以 `tests/.tmp/watch-repair/watch.ts.preimage`（SHA `b80165b8…`==HEAD）覆盖还原 |
| `tests/unit/studio/server/watch.test.ts` | 跟踪修改（HEAD 干净→修改，+111 行） | 反向本轮 hunks（删新增 import / `settleWatcher` / 第 152–227 行 describe），既有 4 用例不动 |
| `docs/dev/w16-s7-watch-test-repair-plan.md` | 本轮新增 | 删除该文件 |
| `docs/dev/w16-s7-watch-test-repair-evidence.md` | 本轮新增（本文） | 删除该文件 |
| `docs/README.md` | 继承已修改，本轮机械重生成索引 | 反向本轮新增的计划/本文两条索引行（其余继承索引不动） |
| `docs/ROADMAP.md` | 继承已修改，本轮新增 §2 一段 | 反向本轮新增的 2026-11-08 段落（历史段落不动） |
| `packages/project-io/src/atomic.ts` | 跟踪修改（§11 追加授权，+41/-1） | 反向本轮 hunks（删 `renameWithRetry`/`sleep`/`errorCode` 与头注释段，恢复 `await rename(temp, target)`）；HEAD 原像 SHA `4b31ba84…` |
| `tests/unit/project-io/atomic.test.ts` | 跟踪修改（§11 追加授权，+48/-1） | 反向本轮 hunks（删 `vi.mock` 故障注入、`afterEach` 重置、两个新用例与 import）；HEAD 原像 SHA `f7354af5…` |

`index.ts` / 保存接线：**零改动**。`packages/project-io/**` 仅上表两文件（§11 授权）。冻结契约 / ADR / lockfile / 依赖 / 阈值 / 保护资产：**零改动**。

## 8. 继承状态核验（收尾复核）

- HEAD：`ef29e08581c124ae2ff48f40c2bfced289c624a0`（未变）。
- `pnpm-lock.yaml` SHA-256：`b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`（未变）。
- 跟踪修改：`git ls-files -m | wc -l` = **118** = 114 继承 + watch 修复 2（`watch.ts`、`watch.test.ts`）+ §11 授权修复 2（`atomic.ts`、`atomic.test.ts`），四者 HEAD 均干净。`docs/README.md`、`docs/ROADMAP.md` 本就在 114 继承修改内，本轮精确编辑不新增计数。
- 未跟踪交付：`git ls-files --others --exclude-standard | wc -l` = **972**（释放锁前）= 969 继承 + 计划 + 本文 + `.lock`（`.lock` 未被 gitignore）；释放本对话 `.lock` 后回到 971 = 969 + 计划 + 本文。
- 114 继承跟踪修改与 969 继承未跟踪交付**未被覆盖或删除**；计数增量恰为本轮已知产物。

## 9. 剩余风险与未运行项

- **自然负载未复现**该 watch flaky（§1.4）；根因由时间线 + 确定性红绿证明。修复后 7 轮全量 watch 恒 7/7、10 次定向恒 7/7，但更高负载机器上仍建议主对话独立复跑确认。
- **第二处 migration EPERM flaky 已修**（§11，主对话 2026-11-08 追加授权）：失败为观察事实（`rename` 抛 `EPERM`）；根因为候选解释（Windows 杀毒/索引服务的瞬时句柄，无系统级取证），未自然复现该失败；确定性机制验证为「注入瞬时 EPERM，旧实现红、有界重试后绿」。修复按 ADR-0027 / D-137 同款有界重试；定向 10 连绿、全量连续 3 轮绿。仍存在两处残留观察（§11.5）：`trash.ts` 两处裸 `rename` 未纳入本次授权，以及重试上限内的额外等待。
- **第三处无关既有 flaky：已按返修授权修复（§12）**。观察事实：全量轮 38 在 `tests/unit/desktop/resource-closure.test.ts:160` 的清理处偶发 `EBUSY: rmdir …\project`（1/1 命中）；该文件隔离复跑 6/6 通过（`39`），随后全量轮 40 全绿（`40`）。当时的「子进程退出后句柄未即时释放」只是**候选原因，未证实**。返修核实后确认：旧测试先 `killTree`（fire-and-forget，不等待）后用 `exit` 事件 3 秒超时等待且**吞掉超时**，随即 `rm` 无重试——存在「未确认关闭就删」与「瞬时 EBUSY 无退避」两处真实缺陷。确定性红绿与最终验证见 §12。
- 本轮**未运行** E2E / visual / desktop / `pnpm perf:measure`；未运行项不写成通过。**B-02 仍待合规基准机验证**，不据此评定性能或发布。
- **S7 整体仍未完成、未验收；生产未放行。** 本修复仅解决 watch.test.ts:97 一处根因，不等于 W16 终验或生产准入。

## 10. 验收清单回填

- [x] 根因有取证支撑（§1.3 时间线 + §2 确定性红测），非照抄历史推断。
- [x] 回归测试旧实现红（§2，`11`）、新实现绿（`12`）。
- [x] 定向文件连续 10 次通过，逐次留档（§4.1，`13`）。
- [x] `pnpm check` 连续全绿（R4–R5–R6–R7，4 连绿；R7 最终交付态），逐次留档；R3 无关失败如实记录（§4.2）。
- [x] `pnpm docs:check`、`git diff --check` 通过（§6）。
- [x] 未用任何禁止消红手段；未改冻结契约/ADR/lockfile/依赖/阈值/保护资产。
- [x] 继承 114 修改 + 969 未跟踪未被覆盖（§8）。
- [x] 锁归属核实后只释放本对话锁（收尾执行）。
- [x] 报告含根因时间线、红绿证据、逐文件回滚、剩余风险；明确 S7 整体未验收、生产未放行。

## 11. 追加授权修复：project-io 原子写 Windows EPERM（2026-11-08）

**授权来源**：主对话在同一工作树追加授权「授权你修复，直接在这里接着做」（原任务书第 3 条要求范围外先停下报告；已按要求报告并取得授权后才动 `packages/project-io`）。

### 11.1 根因

- §5 的失败链：`migration.test.ts` 的残留事务恢复用例 → `restorePreimage`（`packages/project-io/src/migration.ts:375–385`）→ `writeTextAtomic` → `rename(temp, target)` 在 `packages/project-io/src/atomic.ts:33` 抛 `EPERM`。
- 与 watch 修复无关：watch 在同轮 7/7 全过；该文件隔离复跑 4/4 全过（`17-migration-isolated.log`），仅在整仓并行负载下出现（1/7 轮）。
- **观察**：该失败为隔离通过、并行全量偶发、错误码 `EPERM` 瞬时出现。
- **候选原因（未证实）**：Windows 上杀毒/索引服务对刚写入的临时文件持有瞬时句柄，`rename` 被挡成 `EPERM/EBUSY`。仓库既有同类处置先例（ADR-0027 / D-137 在发布流水线 `promote` 用有界重试处理 Windows 瞬时句柄，`packages/skill-cli/src/commands/build-shared.ts`），本次沿用同一模式，而非对本次失败做过句柄级取证。
- **确定性机制验证**：在 `atomic.test.ts` 注入「前 N 次 `rename` 抛 `EPERM` 后委托真实 rename」，旧实现红、新实现绿（§11.3）——证明有界重试能覆盖该机制，**不等于**已自然复现原失败。

### 11.2 修复（最小、中心化）

- 在 `writeTextAtomic` 的 `rename` 调用处改为 `renameWithRetry`：仅对 `EPERM`/`EBUSY`/`EACCES` 重试；**最多 5 次尝试、4 次 50ms 等待**（与 D-137 完全同参数；计划等待合计约 200ms，不含 rename 自身耗时，**不是墙钟硬上限**），其余错误原样抛出；超过上限仍原样抛出。
- 放中心而非逐调用点：`writeTextAtomic` 是 `project-io` 所有原子写的单一入口（含迁移恢复），一处修复覆盖同类风险，且成功路径零行为变化。
- 未改契约、未改 `SELF_WRITE_WINDOW` 类语义、未加 sleep 掩盖、未放宽任何断言、未改 Vitest 配置、未动 lockfile/依赖。

### 11.3 确定性红绿

- 回归用例（`atomic.test.ts`）：用 `vi.mock('node:fs/promises')` 注入前 N 次 `rename` 抛 `EPERM`（与 `s5-batch-resources.test.ts` / `block-build-failures.test.ts` 同款注入法）。
  - 旧实现：`1 failed | 9 passed`（新增的瞬时 EPERM 用例红，`26-atomic-red.log`）。
  - 新实现：`10 passed`（`27-atomic-green.log`）。
- 反向护栏用例：持续 `EPERM`（注入 99 次）仍抛错、目标保旧内容、无 `.tmp` 残留——证明有界重试不掩盖真错误。

### 11.4 验证（真实命令与产物）

- 迁移文件修复后隔离复跑 4/4（`28-migration-after-fix.log`）。
- 定向稳定性：`atomic.test.ts` + `migration.test.ts` 两文件连续 10 轮，10/10 轮通过，每轮 14 tests（2 files）（`29-stability-run-1..10.log`）。
- `typecheck` / `lint` / `format:check`：EXIT=0（`30`/`31`/`32`）。
- 全量 `pnpm check` 连续 3 轮：EXIT=0，每轮 201 files / `2971 passed | 1 skipped`（`33`/`34`/`35-check-round1..3.log`）；轮 3 同时核对 watch 7/7、migration 4/4、atomic 10/10。
- 文档收尾后的最终态复跑：`--write-index` 重生成（`36`）、`pnpm docs:check` 10/10（`37`）、`git diff --check` 0（EXIT=0）；全量 `pnpm check` 轮 38 **EXIT=1**，命中**第三处无关既有 flaky**——`tests/unit/desktop/resource-closure.test.ts` 临时沙箱清理 `EBUSY: rmdir …\project`（**观察**；该时刻子进程是否已完全退出、句柄由谁持有，均未取证，属**候选原因**）；隔离复跑该文件 6/6 通过（`39`），随后全量轮 40 EXIT=0、201 files / 2971 passed | 1 skipped（`40`）。该 flake 与 watch / atomic 修复无因果；返修轮已按追加授权修复测试清理，见 §12。
- 已知预期变化：`F-TX-02` / `W-TX-04` 两个既有用例的失败路径会走满有界重试，单测耗时约 +330ms，断言不变仍全过——这是「持续占用仍明确失败」的预期代价，非回归。

### 11.5 剩余风险

- `packages/project-io/src/trash.ts` 仍有 2 处裸 `rename`（约 400、617 行），同类 Windows 瞬时 EPERM 风险；目前无 flaky 证据，且不在本次授权范围，**未改动**，留作后续观察项。
- 重试为**最多 5 次尝试、4 次 50ms 等待**；计划等待合计约 200ms，不含每次 `rename` 自身耗时，不是墙钟硬上限。额外延迟只在瞬时冲突时发生；成功路径无变化。

### 11.6 逐文件回滚

- `packages/project-io/src/atomic.ts`：HEAD 原像 SHA-256 `4b31ba842ce02157dbec5b854cdfb460c6d99dd939e12fb7cc6e6d75b1a3fda9`；当前 SHA-256 `17916096c13866b9d21ec492b4212632cbfb0cc7775f26934f4b81eb71927290`。回滚 = 反向 §11.2 的 hunks。
- `tests/unit/project-io/atomic.test.ts`：HEAD 原像 SHA-256 `f7354af5ec52dd9f3a86503eeb6a5aea4e462c054f4c8572660b715feb297e4b`；当前 SHA-256 `3f672be3d6e09ee94c7bb642e56a5b1835a47267184bfff4eb9f2792ae8cd072`。回滚 = 反向新增 import / `vi.mock` / `afterEach` 重置 / 两个新用例。

## 12. 小范围返修：压力环境收尾、资源闭包清理、事实勘误（2026-11-08）

### 12.1 授权与边界

- 用户在同一工作树追加授权（返修轮）：收尾压力测试环境、修复资源闭包测试的进程/沙箱清理、纠正证据表述；**保留已交付的 watch 与原子写修复，不改变其业务逻辑**。
- 业务与测试逻辑的新增修改仅 `tests/unit/desktop/resource-closure.test.ts`；此外只修正本轮新增注释/用例标题的事实性表述。桌面产品实现（`apps/desktop/src/services.ts`）、`watch.ts`、`atomic.ts`、`trash.ts` 均**零改动**。
- 返修轮 `.lock`：`mode=session`、`sessionId=w16-s7-watch-test-repair-r2-20261108`、keeper PID 37860（Windows 进程核验存活）、host `Full-champion`、`startedAt=2026-11-08T05:53:24.000Z`。HEAD 保持 detached `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- 未提交/合并/推送/建分支，未调用子代理，未 reset/clean/checkout/restore，未安装依赖或改阈值/冻结契约。

### 12.2 压力任务收尾（归属核验后只终止该任务树）

- **背景（观察）**：上一轮为复现 flaky 启动的后台压力任务（父 PID 9408 + 40 个忙循环子进程，原始记录 `stress-pids.log`）在返修开始时仍在运行。主对话报告本轮全量 `pnpm check` 超时。**不据此推断此前每轮测试的负载状态**。
- **归属核验**（`50-stress-status-before.log`）：父进程 9408 `PPID=57328`、`CREATED=2026-11-08T09:12:16`、命令行为 40 路 `spawn` 忙循环并打印 `STRESS_PARENT_PID` / `STRESS_KIDS`；40 个子进程全部 `PPID=9408`、同创建时间、同一忙循环命令；PID 列表与 `stress-pids.log` 完全一致。另有后台任务完成通知（`bagtkv4x7`「启动40路CPU压力源模拟超额订阅」）互证归属。
- **清理前 CPU 采样**（`52-stress-cpu-before.log`）：2 秒间隔内 CPU 总量 `476180.625 → 476253.546875` CPU-秒，`delta=72.921875` CPU-秒/2s（约 36.5 个逻辑核持续满载）。
- **终止**：`taskkill.exe //PID 9408 //T //F`（Git Bash 会把 `/PID` 当路径转换，首次 `/PID` 形式未生效，改 `//PID` 后执行）→ 41 个 PID 全部成功终止（`53-stress-kill.log`）。
- **清理后复核**：`54-stress-status-after.log` 41 个 PID 全部 `GONE`；`55-stress-cpu-after.log` CPU 总量 `0 → 0`、`delta=0`；无残留忙循环 node 进程。
- 未按 `node.exe` 名称批量杀进程，未触碰其它任务、服务或其它工作树锁。

### 12.3 清理修复（旧行为 → 新行为）

**旧测试清理（preimage，SHA-256 `b57fa096…`）的真实行为**（逐行核实，非猜测）：

- `killTree(child.pid)` 是 fire-and-forget：`apps/desktop/src/services.ts:287–300` 只 `spawn('taskkill', …)` 后立即返回，不等待终止完成。
- 仅当 `exitCode` / `signalCode` 都为 `null` 时 `Promise.race([once(child, 'exit'), delay(3_000)])`；**超时被 race 静默吞掉**，流程把「3 秒没等到」当成「已退出」继续。
- 只等 `exit` 不等 `close`；`startPackagedApi` 用 `stdio: ['ignore','pipe','pipe']`，`exit` 时 stdio 可能尚未关闭。
- 随后单次 `rm(sandbox, { recursive: true, force: true })`，对瞬时 `EBUSY` 无退避；且 body 抛错时 finally 里的清理异常会掩盖原始错误。

**新实现**（`tests/unit/desktop/resource-closure.test.ts` 第 67–185 行）：

1. `waitForChildClose` 等 `close`（进程结束**且** stdio 关闭）；已退出且 stdio 已关闭时立即返回。
2. 等待超时明确抛 `等待子进程关闭超时（…ms，pid=…）`，**不把超时当已退出**。
3. `stopChildAndWait` 先 `killTree` 再等 `close`；无 pid 明确抛错。
4. **先确认关闭，再删 sandbox**；`removeSandboxWithRetry` 仅对 `EBUSY`/`EPERM`/`EACCES`/`ENOTEMPTY` 重试，**最多 5 次尝试、4 次 50ms 等待**，持续失败原样抛错。
5. `cleanupAfterChild`：环境变量恢复放 `finally`（清理异常不会跳过恢复）；用例 body 错误与清理错误同时存在时用 `AggregateError` 保留两者，不互相掩盖。
6. 业务用例改 `try/catch` + 显式清理；**六条既有业务断言逐字保留**。

**为什么不是禁止的消红手段**：等待仍由可观察事件（`close`）门控，重试只在「已确认关闭」之后用于删除；没有固定 sleep 作为修复，没有把重试当进程已退出的证明，没有吞掉超时或持续失败。

### 12.4 确定性回归（红绿）

新增 describe「测试沙箱清理（确定性回归）」8 用例（文件第 356 行起）：

- `close` 之前不返回、`close` 之后完成；
- 等待超时明确抛错并带 pid；
- 已退出且 stdio 已关闭时立即完成；
- 瞬时 `EBUSY` ×2 → 第 3 次成功，等待恰为 `[50, 50]`；
- 持续 `EBUSY` → 5 次尝试、4 次等待后原样抛错；
- 不可重试 `ENOENT` → 只尝试 1 次；
- stop 失败仍恢复环境变量并尝试删除，返回原错误；
- stop 与 remove 都失败 → `AggregateError`，两个错误都保留。

**红绿真实结果**：

- 红（把实现临时替换为旧语义：等 `exit` + 超时吞掉 + 单次 `rm`；断言与新实现一致）：`60-cleanup-red.log`，EXIT=1，`Test Files 1 failed (1)`，`Tests 3 failed | 11 passed (14)`——超时、瞬时 EBUSY、持续 EBUSY 三条红；随后从 `resource-closure.test.ts.fixed` 恢复新实现。
- 绿：`61-cleanup-green.log` `Tests 14 passed (14)`；prettier 格式化后 `72-cleanup-green-final.log` 仍 `14 passed (14)`。
- 四文件定向回归 `74-four-files-final.log`：`Test Files 4 passed (4)`、`Tests 35 passed (35)`（watch 7 + atomic 10 + migration 4 + resource-closure 14）。

### 12.5 事实勘误（相对此前文档表述）

1. **撤回「已定位杀软/索引持锁」**：改为——观察：`rename`/`rmdir` 瞬时 `EPERM`/`EBUSY`；候选原因：Windows 杀毒/索引服务或其它句柄持有者（**无系统级取证**）；确定性机制验证：注入瞬时错误的红绿；**未自然复现**原失败。
2. **撤回「已确认子进程退出后才删除」**：旧测试只等 `exit`，且 3 秒超时被 `Promise.race` 静默吞掉，不能证明进程/句柄已完全释放；这正是本次修复点。
3. **统一 rename 重试口径**：最多 5 次尝试、4 次 50ms 等待；计划等待合计约 200ms，不含 `rename` 自身耗时，**不是墙钟硬上限**。
4. **如实记录压力进程遗留**：上一轮后台压力任务在返修开始时仍在运行（归属核验后已终止）；主对话报告本轮全量 `pnpm check` 超时；**不推断此前每轮测试的负载状态**。
5. **第三处 flaky 的候选原因不写成结论**：`EBUSY: rmdir` 观察为真；「子进程句柄未即时释放」只是候选，未取证。

### 12.6 验证结果

- 定向红绿与四文件回归：见 §12.4。
- `pnpm typecheck`：EXIT=0（`63`/`73`）；定向 lint：EXIT=0（`71`）；`format:check`：EXIT=0（`70`）。
- 全量 `pnpm check`（压力任务已终止后）：**EXIT=0**，`Test Files 201 passed (201)`、`Tests 2979 passed | 1 skipped (2980)`（`81-check-round1.log`；比返修前 2971 通过 + 1 跳过多出恰为新增 8 条清理回归）。
- `pnpm docs:check`：**EXIT=0**，规则 1–10 全绿（最终态 `88-docs-check-final2.log`；此前 `84`/`82` 亦 EXIT=0）；`git diff --check`：**EXIT=0**，0 行输出（最终态 `89-git-diff-check-final2.log`；此前 `85`/`83` 亦 EXIT=0）。文档改动后 prettier 定向检查 EXIT=0（最终态 `87-prettier-docs-final.log`；此前 `86` 亦 EXIT=0）。
- 收尾核验：HEAD 仍为 `ef29e085…`；跟踪修改 118；保护树 693/693 逐文件 SHA 与开工前聚合一致（`90-protection-after.log`，0 mismatch）；`pnpm-lock.yaml` 与 `family.json` SHA 未变；`.lock` 归属核实后删除、keeper PID 37860 停止，未跟踪交付由 972 回到 971（= 969 继承 + 计划 + 本文）。

### 12.7 改动文件与逐文件回滚（返修轮）

| 文件 | 性质 | 回滚方式 |
| --- | --- | --- |
| `tests/unit/desktop/resource-closure.test.ts` | 未跟踪继承交付，本轮修改（+清理 helper/回归 describe/业务用例 try-catch） | 用 `tests/.tmp/watch-repair/resource-closure.test.ts.preimage`（SHA-256 `b57fa096661c641a57dc20aa4ca3bd20961e0b2ae02092b7d91fceaed6d4c2cb`）覆盖还原；或反向本轮新增块 |
| `docs/dev/w16-s7-watch-test-repair-plan.md` | 本轮新增文件，本次追加 §12、修正 §10.1/§10.2 | 反向追加段 |
| `docs/dev/w16-s7-watch-test-repair-evidence.md` | 本轮新增文件（本文），本次修正 §0/§5/§9/§11 并追加 §12 | 反向追加/修正段 |
| `docs/ROADMAP.md` | 继承已修改，本轮返修段精确更新 | 反向本轮新增/修改的 2026-11-08 段落 |
| `docs/README.md` | 继承已修改，机械重生成索引 | 反向本轮索引变化 |

- 当前测试文件 SHA-256：`a8e33f76c534eb1acae888dfb209b408d7830562ce008b35680a001efd1205ed`；preimage 备份 SHA-256：`b57fa096661c641a57dc20aa4ca3bd20961e0b2ae02092b7d91fceaed6d4c2cb`。
- `apps/desktop/src/services.ts`、`packages/project-io/src/trash.ts`、`watch.ts`、`atomic.ts` 本轮**零改动**。

### 12.8 自检

- [x] 压力任务归属经命令行、创建时间、父子关系与原始记录核验后才终止；未按名称批量杀。
- [x] 清理修复不修改桌面产品实现；不吞错、不无限等待、未用固定 sleep 作为修复。
- [x] 环境变量恢复在 `finally`，清理异常不会跳过。
- [x] 六条既有业务断言保留；新增 8 条确定性回归。
- [x] 真实红绿留档（`60`/`61`/`72`），四文件回归 35/35（`74`）。
- [x] 事实勘误按「观察 / 候选原因 / 确定性验证 / 未自然复现」分级，撤回无证据断言。