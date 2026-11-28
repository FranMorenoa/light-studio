---
title: W16 S7 P3「发布入口失败分层与会话锁回归测试」交接
summary: 上片四类盘面 × 两入口首命中层与锁生命周期完成态转成 13 例真实回归测试并全部实测通过；零产品改动、零 mock、无 OS 进程观察；不裁 PR-01/02、不关 G01/S7/W16、不放行生产
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-publish-boundary-regression-plan.md
  - docs/dev/w16-s7-p3-publish-boundary-regression-evidence.md
  - docs/dev/w16-s7-p3-publish-dispatch-verification-handoff.md
  - docs/dev/w16-s7-p3-publish-dispatch-verification-matrix.json
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
---

# W16 S7 P3「发布入口失败分层与会话锁回归测试」交接

## 1. 本片做了什么（与没做什么）

把上一片「发布分派边界事实核对」中已确认但缺实跑的发布失败层、版本分派拒绝与
锁生命周期，转成仓内可复现回归测试：
[计划](w16-s7-p3-publish-boundary-regression-plan.md)、
[证据](w16-s7-p3-publish-boundary-regression-evidence.md)、本文与
[工作树手记](../records/2026-11-14-w16-s7-p3-publish-boundary-regression-工作树手记.md)。

- **CLI**（`tests/unit/skill-cli/publish-boundary-regression.test.ts`，8 例）：真实
  `main(argv, deps)` 上四类盘面（合法 v2 / 未来版本 3 / 坏 JSON / `schemaVersion=1`
  形状非法）的首命中层与精确信封，加锁生命周期三例（process 对照、自有 session
  发布前后锁字节一致且显式 `session end` 后释放、他人 session 锁拒绝两式）。
- **Studio**（`tests/unit/studio/server/publish-boundary-regression.test.ts`，5 例）：
  真实 `createStudioServer` + 回环 HTTP + SSE 上同样四类盘面，精确区分
  HTTP 层立即失败（`internal(stage=http)`，无 taskId、无任务事件）与
  202 接受后任务信封失败（`task.done errorKind:'version'`）两层，并分列
  「先开后改盘」与「先改盘后打开」两个时序。

**没做**：产品实现、既有测试、helpers、共享夹具、依赖、锁文件、冻结规格、ADR、
旧矩阵、既有切片材料、四保护树全部零改动；不迁移 / 删减既有业务断言；
不新增 UI / E2E / OS 进程 / Git 故障注入 / 并发竞态 / 性能 / 桌面 / 构建打包目标；
零产品模块 mock（`vi.mock` 零次；只沿用既有 `now` / `newId` / `stdout` / `stderr` 注入）；
不提交 / 合并 / 推送；不新建树、分支、聊天或子代理；不创建或触碰协调锁；
不裁决 PR-01 / PR-02，不实现发布门，不开放 v2 发布；
不关闭 G01 / S7 / W16，不作生产放行。

## 2. 实测结论（与上片矩阵逐条对上，无推翻）

| 上片条目 | 当时层级 | 本片实测 |
| --- | --- | --- |
| S27-BJ / S27-IS | implementation-observation | HTTP 200 `{internal, stage:http}`，无 taskId，有限窗口无任务事件；坏 JSON 与形状非法同层 |
| S27-V2 / S27-FV | inference-unknown | 202 + taskId → `task.done{ok:false,errorKind:'version'}`（合法 v2 先写盘后打开；未来版本走「先开后改」时序，另附 open 门对照） |
| C05-BJ / C05-IS | implementation-observation | main 返回 5，`{internal, stage:publish}`，stderr 含发布内部错误；与 version 不同层实测确认 |
| C05-V2 / C05-FV | inference-unknown | main 返回 6，`{version, state:{found,supported}}`；锁在版本门前未创建 |
| C05-LK（session 维度） | existing-test（process 锁）+ 代码观察（session） | 他人 session 锁拒绝 exit 3、原锁字节保持；合法自有 session 发布前后 `.lock` 逐字节一致、发布后 status 可写、显式 `session end` 后释放；复用分支另有静态依据，未采样在途；process 对照前无后无 |

实测未推翻任何静态材料结论，无需要交主对话处理的矛盾；上片矩阵文件零改动。

## 3. 证据边界（本片不声称的事项）

1. **OS 进程**：全部断言基于 `main` 返回值 / HTTP 信封 / SSE 事件；
   未 spawn OS 子进程，**不声称观测 OS 退出码**。
2. **在途持锁**：不做短暂采样；锁生命周期结论限完成态
   （process 释放 / session 保持 / 他人锁字节不变），复用分支引用真实静态依据
   （`skill-cli/src/lock.ts` 的 `permission.lock !== null` 直接执行）。
3. **SSE**：无 taskId 例的「无任务事件」是**有限窗口（约 400ms）观察**，
   不是全事件序列证明；有 taskId 例按 id 等待 `task.done`。
4. **UI 可达**：合法 v2 的 UI 可达与 UI／服务端联动仍未验证（DS-01 保持原样）；
   本片 v2 用例只证服务端入口行为，不泛化。
5. **时序**：Studio 坏盘 / 未来版本用例是「先合法打开 v1，再外部改盘」；
   未来版本不可直接打开（open 门在前），两个时序在测试与证据中分列。
6. **合法 v2 夹具**：经 `writeProjectV2`（真实 v2 校验落盘）+ `readProjectDocument`
   复核；未来版本只是未来输入，不声称通过不存在的 v3 schema。
7. **政策**：v1 发布正常成功仅作锁生命周期对照与既有行为补证，
   不构成发布政策许可；PR-01 / PR-02 保持未决，本片不写合规 / 违规 / 豁免。

## 4. 验证与计数

命令、EXIT、计数、首败与修正见
[证据](w16-s7-p3-publish-boundary-regression-evidence.md) §2 与仓外
`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-publish-boundary-regression-20261114/`。
要点：两份新文件 13 例全绿；发布五文件定向 66 例；
`pnpm check` 全量 **218 文件 / 3194 passed + 1 skipped**（= 基线 216 / 3181 + 1
加两文件十三例，skip 保持 1）；`pnpm docs:check` 10/10；`git diff --check` 0。
三次首败（导入层级 / 他人锁 sessionId 少一位 / lint 多余断言）逐次另名留档，
修正只动本片新增文件。

## 5. 残余与归属（全部保持原状）

| ID | 状态 | 归属 |
| --- | --- | --- |
| PR-01 / PR-02 | 未决 | 主对话（P3 发布分派政策） |
| G04 / E08 | v2 发布分派未实现——本片只补「被拒」的回归测试，不实现分派 | P3（原归属） |
| RC-01 / DS-01 | 保持上片处置状态（旧矩阵本轮零改动） | 主对话 |
| Q03、G09 / Q08、Q01、P4、B-02 | 开放 | 原归属 |
| OS 退出码 / SSE 全序列 / UI 联动 / 在途锁采样 / Git 提交失败 | 本片未覆盖，不声称 | 后续按需（不在本轮范围） |

G01 未关闭，S7 未整体完成，W16 未终验，生产未放行。

## 6. 写域与回滚

仓内写域恰八文件：新增两份测试 + 计划 / 证据 / 交接 / 手记四份文档 +
`docs/ROADMAP.md`（仅 §2 一段、§4.5 S7 一句）+ `docs/README.md`（仅官方
`--write-index` 机械生成）。其余零改动；1967 继承清单对账 = 2 既有文档改动 + 6 新增。

精确回滚以开工真前像（1967 文件逐 bytes/SHA）为基准：真树只 `git apply --reverse
--check`；仓外 `core.autocrlf=false` 实验仓逆向恢复两既有文件、移除六新增，
正向逐 bytes/SHA 等终态；补丁 bytes / SHA 与双向回执只落仓外目录，仓内不嵌补丁自身哈希。
不使用 reset / clean / checkout / restore / stash，不以 HEAD 整文件覆盖。

## 7. 验收权

本片为测试补证片：候选结论「四类盘面 × 两入口失败分层与锁生命周期完成态已有仓内
可复现回归」的关闭权在主对话独立验收；不自行宣布通过。

## 8. 返修轮响应（R1～R3，主对话验收 findings 后，2026-11-14）

主对话独立验收结论「暂不通过；原树最小返修」，三项 findings 均为交付测试的证据缺口与口径问题、无新产品故障。逐条响应（细节与日志见 [证据](w16-s7-p3-publish-boundary-regression-evidence.md) §7 与仓外 `repair-r1/`）：

1. **R1（目录集合）**：两测试私有 snapshot 同时登记文件项与目录项（目录哨兵、稳定 POSIX 相对路径、排除根本身），diffOf 同账差分；拒绝例断言信息标明「含目录集合」，CLI 两成功对照新增限制为 `dist` 自身与 `dist/**`、源目录不可删除 / 意外新增；每文件各 1 条**助手自证例**（文件字节不变时空目录新增与删除均被检出，标注非产品断言）。业务 13 例零删改；两文件终态 15 例。
2. **R2（完成态措辞）**：五处「全程」收窄为「发布前后锁字节一致、发布后 status 可写、显式 session end 后释放；复用分支另有静态依据，未采样在途」（CLI 文件头、计划 §1、本文 §1/§2、手记、ROADMAP 本片段）；未新增在途 / 并发 / UI / OS 探针。
3. **R3（计划同步与五文件组合）**：计划例数同步真实终态（初稿 9/4 标历史时点）；S-ST-FV-B 行改为真实终态（open 拒绝后额外 publish 得 not-a-project，仅时序对照）；原要求五文件（含 UI publish-panel）按权威执行令实跑 **73 passed**，lock-matrix 另列 **20 passed**。

计数分列（互不冒充）：执行方原定向 66（替代组合，历史日志保留）；管理补证 71（原组合）+ 20（锁矩阵）；返修实跑 73（原组合 = 业务 13 + 助手 2 + 既有 CLI publish 24 + Studio publish 5 + UI publish-panel 29）与 20。返修后全量 `pnpm check` **218 文件 / 3196 passed + 1 skipped**（skip 保持 1）。文档 / 测试 / 前像核验与两套补丁重封见计划 §11.4 与仓外 `repair-r1/rollback-receipt.json`；原补丁（124338 B / `71e23efb…`）原样保留为返修前时点。

残余归属不变：PR-01 / PR-02、G04/E08、Q03、G09/Q08、Q01、P4、B-02 按原归属；G01 / S7 / W16 不关闭，生产不放行；验收权在主对话独立复验。
