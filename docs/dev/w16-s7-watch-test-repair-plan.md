---
title: W16 S7 watch.test.ts:97 不稳定失败根因修复计划
summary: 全量 pnpm check 下不稳定失败（watch 自写抑制、project-io 原子写 EPERM）与资源闭包测试清理的根因假设、取证方式、最小修复取舍、文件范围、原子步骤、验证命令与验收清单
status: living
updated: 2026-11-08
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-cost-evidence.md
  - docs/dev/parallel-worktrees.md
  - docs/dev/testing.md
  - apps/studio/src/server/watch.ts
  - tests/unit/studio/server/watch.test.ts
---

# W16 S7 watch.test.ts:97 不稳定失败根因修复计划

## 0. 基线与授权边界

- 工作树 `E:/project/code/Photography/w16-s7-watch-test-repair`，detached HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- 继承状态开工核验：**114 个跟踪修改 + 969 个未跟踪交付**，全部保留，不清理/重置/覆盖。`pnpm-lock.yaml` SHA-256 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`（它本就是 114 个继承修改之一，非本轮改动）。
- 本树 `.lock`：2026-11-08 排他创建，`mode=session`、`sessionId=w16-s7-watch-repair-20261108`、keeper PID 48008、host `Full-champion`。收尾核实归属后只释放本对话锁。
- 本轮**不**提交/合并/推送/建分支，**不** reset/clean/checkout/restore，**不**调用子代理。回滚只反向本轮 hunks、删除本轮新文件。
- 主修改范围限 `apps/studio/src/server/watch.ts`、`tests/unit/studio/server/watch.test.ts`，确有必要的 `apps/studio/src/server/index.ts` / 保存写入接线。越界先停下报告。
- **禁止的消红手段**：加长 `SELF_WRITE_WINDOW_MS`、加固定 sleep、放宽断言、重试测试、降并发、改 Vitest 配置、从 `pnpm check` 排除该测试。若正确修复必须改变自写抑制的产品语义或外部文件事件保证，**暂停并提交主对话裁定**。

## 1. 目标

查明并修复 `pnpm check` 全量运行时 `tests/unit/studio/server/watch.test.ts:97`（`保存触发的写不广播 file.changed`）的间歇失败，使全量门禁稳定通过；用一个能针对根因的回归测试证明「旧实现失败、新实现通过」。不改变「外部编辑要广播、服务自写不广播」的产品语义。

## 2. 已知事实与已做核验（证据，不是推断）

- 历史（`docs/dev/w16-s7-cost-evidence.md` §4.3）：全量第 3/4/5 轮同一断言失败；隔离 4/4 通过；排除 S7 新增单测后全量仍失败同一断言。**这些是现象记录，根因未证明。**
- 本轮定向基线 `pnpm exec vitest run tests/unit/studio/server/watch.test.ts`：**EXIT=0，4/4 通过**（`tests/.tmp/watch-repair/01-isolated-baseline.log`）。
- 本轮全量 `pnpm test` 连续 **4 轮全部 EXIT=0**（201 文件、2966 通过 + 1 跳过；`02-full-test-repro.log`、`03-repro-round1..3.log`）。**当前机器负载低于历史失败时，自然 flaky 暂未复现。** 这不等于根因不存在，只说明它是负载依赖竞态。
- 代码事实（已读源码）：
  - 保存链 `state.ts:740` `writeTextAtomic`（tmp+rename）先落盘，`state.ts:741/814` `recordSaved` 同步调 `onFilesWritten` → `index.ts:61` `watcher.suppress(paths)`，登记 `expiry = this.now() + 1500`。
  - `index.ts:54` 构造 `ProjectWatcher` **未注入 `now`**，故 watcher 用真实 `Date.now`（测试 helper 的 `FIXED_NOW` 只给 `StudioService`，不影响 watcher）。
  - `watch.ts` 的自写抑制**只在防抖到期 `emitIfFresh`（watch.ts:108）用墙钟 `now()` 复查一次**；`enqueue`（事件到达，watch.ts:81）**不查**抑制。
  - **注释与实现分叉**：`watch.ts` 文件头第 2 条自称「判定放两处——事件到达时查一次、防抖到期时再查一次」，但实现只有「到期」一处。

## 3. 根因假设与验证方式

### H1（主假设）：负载把自写事件的处理拖到墙钟抑制窗口之外

`suppress` 以 `Date.now()+1500` 登记 expiry；watcher 回调（`enqueue`）与防抖 timer 都跑在同一 worker 事件循环上。全量并发把 CPU 抢占、I/O 拖慢时，自写那条 watch 事件从「落盘」到「`emitIfFresh` 真正执行」的墙钟耗时可超过 1500ms。`emitIfFresh` 运行时 `now() >= expiry`，于是把**本服务自己的保存写**当成外部改动广播出去 → 断言 `toBe(false)` 得到 `true`。隔离运行时事件循环空闲，300ms 防抖远小于 1500ms 窗口，故稳定通过。

失败窗口推导：`emitIfFresh ≈ enqueue + 300ms`，要泄漏需 `enqueue + 300 > suppress + 1500` 且事件在测试读缓冲（约 `suppress + 2000`）前已广播，即 `enqueue` 落在 `suppress + 1200 … suppress + 1700`。这是「事件循环延迟」的具体量级，需实测确认。

两个子情形（决定修复是否能只靠「到达时补查」）：
- **(a) 事件到达（enqueue）本身被拖过窗口**：到达时 `now() >= expiry`，「到达时补查」也拦不住。
- **(b) 到达仍在窗口内、但防抖 firing 被拖过窗口**：到达时 `now() < expiry`，「到达时补查」能在排程前就丢弃，从而修复。

### H2（备选）：原子写在 Windows 上产生多条 watch 事件，防抖被反复重置

tmp+rename 可能报多条事件，`enqueue` 每次 `clearTimeout` 重排，最后一次 `emitIfFresh` 落到窗口外。与 H1 同属「处理被拖过窗口」家族，用时间线区分。

### H3（需排除）：夹具串扰 / SSE 缓冲 / watcher 注册时序

已读 `helpers.ts`：每文件独立 `freshDir` + 独立 server，`SseReader` 每用例新开，`beforeAll` 复制完成后才 `watcher.start`。初步排除，但用 instrumentation 确认失败事件确为 W004 自写、而非它用例串入。

### 验证方式（取证优先，不猜）

1. **临时 instrumentation**：在 `watch.ts` 的 `suppress` / `enqueue` / `emitIfFresh` 打时间戳日志（`now`、expiry、路径、判定），诊断后**完全还原**。在 CPU 负载下跑全量，抓失败用例的真实时间线，判定落在子情形 (a) 还是 (b)。
2. **确定性回归测试**：直接实例化 `ProjectWatcher`，注入可控 `now()`，制造「自写事件在 expiry 之外才被处理」的条件，断言旧实现泄漏（红）、修复后抑制（绿）。这是任务书要求的「针对根因的回归测试」，不依赖机器负载。
3. 若自然负载复现不到，明确记录「当前负载未复现 + 确定性测试证明机制」，不谎称自然复现。

## 4. 实现取舍（候选，最终以取证为准）

- **候选 A（倾向）**：恢复文件头已声称的「两处判定」——在 `enqueue` 事件到达时若 `now() < expiry` 直接丢弃、不排程；保留 `emitIfFresh` 到期复查兜住「登记晚于到达」的 Windows 顺序竞态。这是把实现拉回注释承诺的最小改动，能修子情形 (b)。**若取证表明失败主要是子情形 (a)，候选 A 不足以根治**，需重新评估。
- **候选 B**：若 (a) 主导，唯一不改语义的根治可能要「以文件状态（mtime/内容）判定自写后是否被外部改过」，改动更大、且可能触碰抑制机制语义——**一旦走到这一步，先暂停交主对话裁定，不擅自扩语义**。
- **不做**：加长窗口、固定 sleep、放宽断言、重试、降并发、改 Vitest 配置、排除测试（任务书明令禁止）。
- 修复不得改变「外部编辑防抖后广播」「dist/.studio/.lock 不进事件」「目录噪声丢弃」等既有保证；既有用例必须继续通过。

### 4.1 取证结论与最终选择（2026-11-08 回填）

取证确认为**子情形 (b)**（事件到达仍在窗口内、防抖回调被负载拖过窗口），最终取**候选 C**（A/B 之外的最小根治）：`enqueue` 捕获 `arrivedAt = this.now()`，`emitIfFresh` 把抑制判定从 `this.now() < expiry` 改为 `arrivedAt + DEBOUNCE_MS < expiry`——用「到达 + 防抖」的名义到期点比窗口，只去掉「回调被拖晚」这一项延迟。无拖晚时与旧判定逐字等价，有效窗口仍 1500ms，窗口外外部编辑照常广播，**不改产品语义**，故不触发第 4 条裁定。候选 A 在「登记晚于到达」的 Windows 同轮竞态下到达瞬间 expiry 尚未登记，不如 C 稳；候选 B 会扩语义，未采用。确定性回归用例 2/3 专门守住外部事件保证与有效窗口不变。详见 `docs/dev/w16-s7-watch-test-repair-evidence.md` §1–§3。

## 5. 文件范围

- 主改：`apps/studio/src/server/watch.ts`、`tests/unit/studio/server/watch.test.ts`。
- 仅当取证证明必要时：`apps/studio/src/server/index.ts` / 保存写入接线（`state.ts` 等）。**默认不动。**
- 新增：本计划、证据文档 `docs/dev/w16-s7-watch-test-repair-evidence.md`；按仓库流程机械重生成 `docs/README.md` 索引。
- 无必要时不碰 `docs/ROADMAP.md`；若修复完成需更新，只精确改 S7 flaky 状态一句，不改「S7 整体未完成、生产未放行」结论。
- 原始日志落 `tests/.tmp/watch-repair/`（`*.log` 与 `tests/.tmp/` 均被 gitignore，不污染继承 git 状态）。

## 6. 原子步骤

1. 取锁、核验基线/继承/前像（已完成）。
2. 定向基线 + 全量自然复现（已做：定向 4/4、全量 4 轮通过，未自然复现）。
3. 写本计划并自检（本文件）。
4. 临时 instrumentation + CPU 负载下复现，抓时间线，判定 (a)/(b)；随后完全还原 instrumentation。
5. 写确定性回归测试，先在旧实现上跑出红。
6. 依取证实施最小修复（候选 A 或暂停上报），使回归测试转绿、既有用例不回归。
7. 验证：定向文件连续 10 次；`pnpm check` 连续 3 次全绿；`pnpm docs:check`；`git diff --check`。
8. 机械重生成 `docs/README.md` 索引；写证据文档；必要时精确更新 ROADMAP S7 flaky 一句。
9. 核实锁归属后只释放本对话锁；核验继承状态未被覆盖；出交付报告。

## 7. 测试命令（真实退出码与输出全部留档）

- 定向基线：`pnpm exec vitest run tests/unit/studio/server/watch.test.ts`
- 回归红/绿：`pnpm exec vitest run tests/unit/studio/server/watch.test.ts`（修复前后各跑）
- 定向稳定性：同一定向命令连续 **10 次**，逐次留档。
- 全量门禁：`pnpm check` 连续 **3 次**，逐次留档（不得隐藏失败只报最后一轮）。
- 文档门禁：`pnpm docs:check`；空白门禁：`git diff --check`。
- 本轮**不**跑 E2E / visual / desktop / `pnpm perf:measure`；未运行项不写成通过。B-02 仍待合规基准机验证，不据此评定。

## 8. 提交切片（逻辑切片；本轮实际不提交）

- 切片 1：回归测试（红）——仅 `watch.test.ts` 增用例。
- 切片 2：最小根因修复（绿）——`watch.ts`（必要时 index/接线）。
- 切片 3：证据/计划/索引/ROADMAP 精确更新——纯文档。
- 任务书要求不提交，故以上仅为回滚与复核的逻辑边界；实际改动留在工作树待主对话独立复核。

## 9. 验收清单

- [ ] 根因有取证支撑（时间线或确定性红测），不是照抄历史推断。
- [ ] 回归测试在旧实现红、新实现绿。
- [ ] 定向文件连续 10 次通过，逐次留档。
- [ ] `pnpm check` 连续 3 次全绿，逐次留档。
- [ ] `pnpm docs:check`、`git diff --check` 通过。
- [ ] 未用任何禁止的消红手段；未改冻结契约/ADR/lockfile/依赖/阈值/保护资产。
- [ ] 继承 114 修改 + 969 未跟踪未被覆盖（收尾复核）。
- [ ] 锁归属核实后只释放本对话锁。
- [ ] 报告含根因时间线、红绿证据、逐文件回滚方式、剩余风险；明确 S7 整体未验收、生产未放行。

## 10. 追加授权：project-io 原子写 Windows EPERM 修复（2026-11-08，用户授权）

### 10.1 根因（取证）

- 全量 R3 首败栈：`tests/unit/project-io/migration.test.ts` → `recoverProjectMigration` → `restorePreimage`（`migration.ts:383`）→ `writeTextAtomic`（`atomic.ts:33`）的 `rename('<target>.tmp', '<target>')` 抛 `EPERM`。
- `atomic.ts` / `migration.ts` / `migration.test.ts` 与 HEAD 逐字相同（pristine，非继承改动、非本轮 watch 改动）；隔离复跑 4/4 通过；7 轮全量仅 R3 出现 1 次。**观察**：全量并行时 `rename` 偶发 `EPERM`；**候选原因**：Windows 上可能有杀软/索引/其他句柄持有者造成瞬时共享冲突（未采集持有者进程/句柄证据，不写成“已定位”）；**未自然复现**：隔离与后续定向均未再触发。
- 仓库已有同参数先例：`packages/skill-cli/src/commands/build-shared.ts` 的 `renameWithRetry`（ADR-0027 / D-137：EPERM/EBUSY/EACCES，最多 5 次尝试、4 次 50ms 等待；ADR 的归因记录为候选解释）。本次把同一模式下沉到原子写原语，覆盖全部原子写；确定性机制验证只证明“瞬时失败可被有界重试吸收”，不证明自然现场的具体持锁者。


### 10.2 修复取舍

- 在 `writeTextAtomic` 的 `rename(temp, target)` 外包**有界重试**：仅重试 `EPERM`/`EBUSY`/`EACCES`，最多 5 次尝试、4 次 50ms 等待；其他错误立即抛。成功路径零行为变化（首次成功不睡）。
- 有界即不掩盖真错误：持续 EPERM（如只读目标）在尝试用尽后抛出；计划等待合计约 200ms，不含 `rename` 自身耗时，**不是墙钟硬上限**；外层 `catch` 继续清理 `.tmp`。
- 不改 `migration.ts` / `lock.ts` / 契约 / ADR / 阈值；不改 `.tmp` 固定命名与「持锁单写者」前提。
- 这是产品健壮性修复，非测试消红：不改测试断言、不加测试 sleep、不降并发、不排除测试。

### 10.3 回归（确定性红绿）

- `tests/unit/project-io/atomic.test.ts` 增：用 `vi.mock('node:fs/promises')` 注入「前 N 次 rename 抛 EPERM，之后委托真实 rename」。
  - 用例 A：注入 1 次瞬时 EPERM → 旧实现直接失败（红）；新实现重试后成功且内容正确（绿）。
  - 用例 B：持续 EPERM 超过重试上限 → 仍抛错且不留 `.tmp`（守住有界与清理）。
- 既有 `F-TX-01/02`、`W-TX-04` 用例不得回归。

### 10.4 文件范围

- 主改：`packages/project-io/src/atomic.ts`、`tests/unit/project-io/atomic.test.ts`。
- 文档：本计划 §10、证据文档追加一节、`docs/README.md` 机械重生成、ROADMAP 精确一句。
- 不动 `migration.ts` / `lock.ts` / 其他包。

### 10.5 验证命令

- 定向红/绿：`pnpm exec vitest run tests/unit/project-io/atomic.test.ts`（修复前红、修复后绿）。
- 定向迁移复跑：`pnpm exec vitest run tests/unit/project-io/migration.test.ts`。
- 稳定性：`atomic.test.ts` + `migration.test.ts` 连续 10 次。
- 全量：`pnpm check` 连续 ≥3 次全绿，逐次留档。
- 文档：`pnpm docs:check`；空白：`git diff --check`。
- 不跑 E2E / visual / desktop / perf；B-02 仍待基准机。

## 12. 小范围返修：压力环境收尾、资源闭包清理、事实勘误（2026-11-08，用户授权）

### 12.0 授权与边界

- 用户在同一工作树追加授权：收尾本树遗留压力任务、修复 `tests/unit/desktop/resource-closure.test.ts` 的进程/沙箱清理、纠正证据表述；**不改变 watch / atomic 已交付实现的业务逻辑**。
- 新增业务与测试逻辑修改**仅限** `tests/unit/desktop/resource-closure.test.ts`；允许修正本轮新增注释/标题中的事实性表述；文档限本计划、证据、`docs/ROADMAP.md` 对应状态与 `docs/README.md` 机械索引。
- 不改桌面产品实现（`apps/desktop/**`）、不改 `packages/project-io/src/trash.ts`、不改阈值/冻结契约/依赖/lockfile。
- 禁止提交/合并/推送/建分支/子代理/安装依赖/`reset`/`clean`/`checkout`/`restore`；不覆盖继承成果。

### 12.1 事实分级与勘误口径

后续文档统一按四类表述，不再混用：

1. **观察**：命令/日志直接看到的事实（如全量某轮 `EPERM`、`EBUSY`、退出码、用例数）。
2. **候选原因**：与观察相容但**未**采集到直接证据的机制（如杀软/索引/其他句柄持有者造成的瞬时共享冲突）。不得写成“已定位/已确认”。
3. **确定性机制验证**：注入故障后在受控条件下验证修复机制（如注入 EPERM 验证有界重试；注入 close/超时验证清理时序）。只证明机制，不证明自然现场的具体持锁者。
4. **未自然复现**：如实写明“未复现”，不得据此推断此前每轮全量的负载状态。

本轮需撤回/改写：

- 撤回“已定位杀软/索引持锁”：未采集持有者进程/句柄证据，改为候选原因。
- 撤回“已确认退出后才删除”：未验证失败时子进程是否已完成退出/句柄释放，改为“清理时观察到 `EBUSY`；当时的退出/句柄状态未取证”。
- “约 200ms 后抛出”改为“最多 5 次尝试、4 次 50ms 等待（计划等待合计约 200ms，不含 `rename` 自身耗时；不是墙钟硬上限）”。
- 如实记录：本树压力任务（父 9408 + 40 忙循环）遗留至本轮，以及主对话报告的本轮全量超时现场；不推断此前各轮的负载状态。
- 勘误 `resource-closure.test.ts` 清理描述：`killTree` 只异步 spawn `taskkill` 且不等待；原清理只等 `exit` 最多 3s 且超时未暴露，随后无重试 `rm`；不能证明“子进程已退出后才删除”。

### 12.2 压力任务收尾（只终止本树归属任务）

- 原始记录：`tests/.tmp/watch-repair/stress-pids.log`（父 `9408` + 40 个子 PID）。
- 核验（`50-stress-status-before.log`）：父 9408 命令行是 40 路 spawn 忙循环脚本，创建时间 `2026-11-08T09:12:16`，PPID 57328；40 个子进程 PPID 均为 9408、命令行与创建时间与记录一致。
- CPU 采样（`52-stress-cpu-before.log`）：上述 41 个 PID 在 2 秒内合计消耗 **72.92 CPU 秒**，确认仍在忙循环。
- 处置：用 `taskkill /PID 9408 /T /F` 只终止该树；随后按同一 PID 列表复核父/子全部消失，并采样确认 CPU 归零（日志 `53`/`54`）。**不按 `node.exe` 名称批量杀进程**，不碰其它任务、服务或其它工作树锁。
- 若复核发现任何 PID 的命令行/父子关系/创建时间与记录不符，停止该项并报告，不终止。

### 12.3 清理返修设计（仅测试文件）

- 新增测试内 helper（不导出、不进产品代码）：
  - `waitForChildClose(child, timeoutMs)`：以 `close`（进程结束且 stdio 关闭）为准；已关闭则立即返回；超时抛带 `pid` 与毫秒数的错误。等待有界、可观察，不用固定 sleep。
  - `stopChildAndWait(child, timeoutMs)`：`killTree(pid)` 后调用上者；**不把“发出 taskkill”或“重试删除”当作已退出**。
  - `removeSandboxWithRetry(dir, remove?, wait?)`：只对 `EBUSY`/`EPERM`/`EACCES`/`ENOTEMPTY` 重试，最多 5 次尝试、4 次 50ms 等待；超限或不可重试错误原样抛出；默认实现调真实 `rm`。
  - `cleanupAfterChild(child, sandbox, previousEnv)`：先停止并等待子进程，**无论停止是否失败都在 `finally` 中恢复环境变量**；再尝试有界删除；返回单个错误或 `AggregateError`，不吞错。
- 第三个用例改为 `try/catch` 捕获业务断言错误，随后**无条件**执行清理；业务错误与清理错误同时存在时用 `AggregateError` 一并抛出，避免互相掩盖；期望值断言一条不改。
- 既有 6 个 `it` 业务用例全部保留。

### 12.4 确定性回归设计（同文件新增 describe）

- `close` 前不返回、`close` 后完成（假 `ChildProcess`，EventEmitter 驱动，无真实进程）。
- 永不 `close` → 在短超时内明确抛错，消息含 `pid` 与超时毫秒数（不当作已退出）。
- 已退出且 stdio 已销毁 → 立即完成。
- 删除瞬时 `EBUSY` 2 次后成功：注入 remove 计数，确认 3 次调用、2 次 50ms 等待。
- 删除持续 `EBUSY`：确认恰好 5 次调用、4 次等待后原样抛错（有界，不无限重试）。
- 不可重试错误（如 `ENOENT`）：1 次调用即抛，不误重试。
- `stop` 失败：环境变量仍在 `finally` 恢复，删除仍被尝试，原停止错误明确返回。
- `stop` 与 `remove` 都失败：返回 `AggregateError`，两个错误都保留、不互相掩盖。

真实红绿与四文件回归结果见证据文档 §12.4/§12.6。

### 12.5 文件范围、前像与逐 hunk 回滚

**修改前像（SHA-256）**：

| 文件 | 修改前 SHA-256 | 性质 |
| --- | --- | --- |
| `tests/unit/desktop/resource-closure.test.ts` | `b57fa096661c641a57dc20aa4ca3bd20961e0b2ae02092b7d91fceaed6d4c2cb` | 继承未跟踪交付（`??`），无 git 前像；先复制到 `tests/.tmp/watch-repair/resource-closure.test.ts.preimage` |
| `docs/dev/w16-s7-watch-test-repair-plan.md` | `e42209a222902e5a3cb9251ddc4e06f44acd9d46f68acc937445e4d0f1a4e178` | 本轮新增（§12 追加、summary 勘误） |
| `docs/dev/w16-s7-watch-test-repair-evidence.md` | `bf5bab94d1110affc33c702b28083ca49c2789694eabc20498eeb6f5b8aa8896` | 本轮新增（§12 追加、事实勘误） |
| `docs/ROADMAP.md` | `7302bc019fd3f8ab432f19c5b436e37e4efab1ba1451eb84f8bab3431c5eca8c` | 继承修改（仅改本轮 2026-11-08 段落） |
| `docs/README.md` | `85c81d1b02c71769e2354e6df5beed18efcf36bdebc15d9829ae14c06c7d1c2a` | 继承修改（`--write-index` 机械重生成） |

**逐 hunk 回滚范围**（`resource-closure.test.ts`）：

- Hunk A：`node:events` import 增加 `EventEmitter`。
- Hunk B：模块级新常量与 5 个清理 helper。
- Hunk C：第三个用例 `try/finally` → `try/catch` + 显式清理/错误聚合（业务断言与期望值不变）。
- Hunk D：新增确定性回归 describe 及其用例。
- Hunk E：文件头/注释的事实性补充（如有）。

回滚 = 反向 A–E；若文件被改坏，用 `tests/.tmp/watch-repair/resource-closure.test.ts.preimage`（SHA 与上表一致）覆盖还原。**不改** `apps/desktop/**`、`packages/**`、6 条既有业务断言。

### 12.6 验证命令

- 清理修复定向红绿：先在**旧清理实现**上跑新增清理回归（预期红），再在新实现上跑（预期绿）；旧实现红测通过临时反向 Hunk C/D 的清理相关部分实现，保留日志后立即恢复。
- 四文件定向回归：`pnpm exec vitest run tests/unit/desktop/resource-closure.test.ts tests/unit/studio/server/watch.test.ts tests/unit/project-io/atomic.test.ts tests/unit/project-io/migration.test.ts`，实际数量以输出为准。
- 压力任务确认收尾后，全量 `pnpm check` **一轮**；失败先分类，不靠反复运行覆盖首败。
- `pnpm docs:check`、`git diff --check`；索引用 `node scripts/check-agent-docs.mjs --write-index` 生成。
- 收尾复核：HEAD、118 跟踪修改 + 971 未跟踪（锁释放后）、693 保护文件逐文件 SHA、`pnpm-lock.yaml`、`family.json`、registry `0/0/0 quarantined`、本任务 keeper 进程；只释放本对话 `.lock`。
- 未运行 E2E / visual / desktop / perf，不写成通过。

### 12.7 自检

- [x] 修改前完成计划、前像 SHA、备份与逐 hunk 回滚范围。
- [x] 压力任务归属三重核验（命令行、创建时间、父子关系）后才终止；不按进程名批量杀。
- [x] 清理修复只在测试文件，产品实现零改动。
- [x] 退出等待有界且超时抛错；删除有界且超限抛错；环境变量恢复在 `finally`。
- [x] 不把重试当作进程已退出的证明；不加固定 sleep 掩盖时序；不吞错。
- [x] 6 条既有业务断言保留；新增确定性回归覆盖 close 等待、超时、瞬时/持续删除失败。
- [x] 事实勘误按“观察/候选原因/确定性机制验证/未自然复现”分级。
