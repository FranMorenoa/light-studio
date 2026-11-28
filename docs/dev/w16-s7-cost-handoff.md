---
title: W16 S7 性价比阶段交接
summary: 交回主对话独立验收的文件清单、逐文件精确回滚、未完成项归属与边界声明；仅测试与证据切片，S7 未完成
status: living
updated: 2026-11-07
sources:
  - docs/dev/w16-s7-master-acceptance.md
  - docs/dev/w16-s7-strong-evidence.md
  - docs/dev/w16-s7-cost-execution-plan.md
  - docs/dev/w16-s7-cost-matrix.json
  - docs/dev/w16-s7-cost-evidence.md
  - docs/ROADMAP.md
---

# W16 S7 性价比阶段交接

> **仅性价比测试与证据切片完成，等待主对话独立验收；S7 整体未完成，生产未放行。**
> 本阶段未提交、未合并、未推送、未创建分支，HEAD 保持 detached `ef29e08581c124ae2ff48f40c2bfced289c624a0`。

## 1. 交回清单

### 1.1 新增文件（6 个）

| 文件 | 域 | 内容 |
| --- | --- | --- |
| `docs/dev/w16-s7-cost-execution-plan.md` | 主线程 | 先于任何测试改动落地的执行计划：目标、写域、原子步骤、命令白名单、逻辑提交切片、回滚与自检；含流程偏差披露 |
| `docs/dev/w16-s7-cost-matrix.json` | 主线程 | 总矩阵：29 场景 / 27 声明分域分列，既有 / 新增 / notApplicable / notExecuted 分开，边界值固化 |
| `docs/dev/w16-s7-cost-evidence.md` | 主线程 | 31 条命令的退出码、用例数、日志位置、首败归因、性能原始值、保护核验、文件前像与终态 SHA |
| `docs/dev/w16-s7-cost-handoff.md` | 主线程 | 本文：回滚、验收建议、未完成项归属 |
| `tests/unit/desktop/s7-cost-resource-closure.test.ts` | B | 9 条：extraResources / packagedLayout / 启动注入 / 生产族发现 / 预览路径 / 机器绑定扫描 |
| `tests/perf/s7-cost-block-resources.test.ts` | C | 4 条：按页闭包、5 次重复测量离散度、实例增量、生产字体缺席 |

### 1.2 修改文件（8 个）

| 文件 | 域 | 内容 |
| --- | --- | --- |
| `tests/unit/project-io/migration-recovery.test.ts` | A | 追加 A-UNIT-01～07；既有 6 条逐字未动 |
| `tests/e2e/migration-recovery.spec.ts` | A | 追加 A-E2E-01/02 与 5 个 helper；既有 1 条未动 |
| `tests/e2e/block-build.spec.ts` | D | 追加 D-E2E-04（独立无 JS 夹具） |
| `tests/e2e/block-runtime-batch.spec.ts` | D | 追加 D-E2E-01/02/03 与 `readSiteManifest()` |
| `tests/visual/block-runtime-batch.spec.ts` | D | 追加 D-VIS-01、D-VIS-02 断言组；基线零变更 |
| `tests/visual/block-composed.spec.ts` | D | 追加 `expectResourceClosure()`（D-VIS-03）；基线零变更 |
| `docs/ROADMAP.md` | 主线程 | §2 新增性价比阶段交付段；§4.5 S7 条目续写（总项仍未勾选） |
| `docs/README.md` | 主线程 | `node scripts/check-agent-docs.mjs --write-index` 机械重生成，补齐 60 条继承文档索引 + 本轮 4 条 |

`tests/unit/desktop/resource-closure.test.ts`、`tests/perf/block-resources.test.ts` 前像与终态 SHA 完全一致，**零改动**；`tests/visual/baselines/` 109 张零改动、零新增。

### 1.3 未改动但需复核的边界

101 项矩阵 85 adapted / 16 rejected；生产准入 0/101；black-gold `quarantined` 且 0 blocks / 0 compositions / 0 fonts；保护四树 693 文件 / 6,678,906 B / 聚合 `e63840ce…`；`pnpm-lock.yaml` `b0433ec6…`；TypeScript 6.0.3；`family.json` `cc5d0e81…`。

## 2. 精确回滚方案（逐文件，禁止整树重置）

**红线**：不得用 `git reset --hard` / `git clean` / `git checkout -- .` / `git restore .` / 整树或整文件覆盖来回滚；这些操作会抹掉 S0–S7 的**未提交继承交付**。本阶段任何回滚都必须按下列逐文件粒度执行，且每一步后复算 SHA 与 `git diff --check`。

1. **删除 6 个新增文件**（按路径逐个删除，不使用通配符、不递归删目录）：
   `docs/dev/w16-s7-cost-execution-plan.md`、`docs/dev/w16-s7-cost-matrix.json`、`docs/dev/w16-s7-cost-evidence.md`、`docs/dev/w16-s7-cost-handoff.md`、`tests/unit/desktop/s7-cost-resource-closure.test.ts`、`tests/perf/s7-cost-block-resources.test.ts`。
2. **恢复 6 个既有测试文件**：从兄弟验收树 `E:/project/code/Photography/w16-s7-acceptance/` 按 §3 表的前像 SHA 逐文件复制回来（该树与本树开工前逐文件 SHA 全等）。**不要**从本树 HEAD 取，因为 HEAD 不含 S5–S7 的继承测试改动。
3. **恢复 `docs/README.md`**：用前像 `a41b0a822b26e4bae18dfa3531e159f9c87c58a25799fc84d21454a08174dae4` 对应的内容恢复（即 HEAD 版本）。注意这会让 `docs:check` 规则 4 回到**开工态即失败**的 60 条索引缺口；若要保持文档门禁可用，应保留重生成版本而只回滚本轮 4 条索引行，但那样属于人工编辑索引，需单独说明理由。
4. **恢复 `docs/ROADMAP.md`**：用前像 `d7898739443164ab0611a6ec68c40d658046b2a54ef329941b4159eb1d3d834c` 对应内容恢复（该文件属继承交付，不能取 HEAD）。
5. **复核**：逐个比对 §3 前像 SHA；复跑 `pnpm docs:check`、`pnpm exec prettier --check .`、`git diff --check`；确认 693 保护文件逐文件 SHA 与聚合摘要不变、HEAD 仍为 `ef29e08`、`.lock` 归属与释放状态按实记录。
6. 若只回滚某一写域，按 §1 的域分组单独执行该域文件（例如只回滚 C 域 = 删 `tests/perf/s7-cost-block-resources.test.ts`），其余域保持不动。

## 3. 文件前像与终态 SHA-256

前像取自 `E:/project/code/Photography/w16-s7-acceptance/`（与开工态逐文件一致），完整机读版见 `tests/.tmp/s7-cost-evidence/test-preimages.json`；终态完整机读版见 `tests/.tmp/s7-cost-evidence/final-sha.json`（两者均在 `.gitignore` 覆盖范围内，不进入变更清单）。

| 文件 | 前像 SHA-256 | 终态 SHA-256 |
| --- | --- | --- |
| `docs/dev/w16-s7-cost-execution-plan.md` | 新建，无前像 | `c200fad4cc86d28f2ae8bc53ede938a27baeb39eecf2e838cdd3b2c61703004b` |
| `docs/dev/w16-s7-cost-matrix.json` | 新建，无前像 | `a093c0339bc71181814063372f96d7606128a5596e05b4afa33d3b490395b2d0` |
| `docs/dev/w16-s7-cost-evidence.md` | 新建，无前像 | `fffdbd7fb2def3686ff282f0010e7737cc0bd719c22b927e646eedb2d14d5d17` |
| `docs/dev/w16-s7-cost-handoff.md` | 新建，无前像 | 本文自身终态 SHA 记于 `final-sha.json` |
| `tests/unit/desktop/s7-cost-resource-closure.test.ts` | 新建，无前像 | `d713952133ef0799939d1e63afa03242017aeb6003d583ad6a3c2bba85445da1` |
| `tests/perf/s7-cost-block-resources.test.ts` | 新建，无前像 | `b8f660e7bac09de1805a2ca3b1e382eefeaa2176380de08273a25bfcde9250a3` |
| `tests/unit/project-io/migration-recovery.test.ts` | `c0d4ac343acccfed584f8b7a87bbbba9a31e6441d9b8121bd33dab6693133832` | `90417ec3405fb8183768fdbce0ca4e3b86d287c75920d9592fcd654d0caed274` |
| `tests/e2e/migration-recovery.spec.ts` | `4888d77fd859d1757c5a8f7c5a8ddd78a2c16fb6ef3a632a2eea8d624760d916` | `3efb841754dcbcb16fdb8d634ee81e19d240cf69848c9d93d8e3986aec4c03cd` |
| `tests/e2e/block-build.spec.ts` | `d24598369391718a34507496b913216653f4ced31b41fac955193abc16d203f4` | `3d4ea2ba9fa52785dca858b7ae2fc3f1925b461d493bd27ecff43bc499ba4db3` |
| `tests/e2e/block-runtime-batch.spec.ts` | `19b342b5bff0eabd2a9804149987a183d24056595ad249530ea9b12a2420217e` | `5ea1f7e705536432d64a1b4dd0efc01507e32b769dc20a3eb2fccadc8172b03f` |
| `tests/visual/block-runtime-batch.spec.ts` | `d54a54f15f4d1f43d58d679ffdb5700e3353e37d1e1526ad3b39b33416f91afd` | `4cd2d7d577b727a186db2007163bd8a46b133c1ef1f47a321f75f2fe021747e3` |
| `tests/visual/block-composed.spec.ts` | `20f7ef414486afee665eebd05c4e1882871db71e5a4e629a2d8cbfd08b4767ad` | `6b9703657b8002a6ad6fb573f0c1df8fc923637a6d5b671736d25579d9251b13` |
| `docs/ROADMAP.md` | `d7898739443164ab0611a6ec68c40d658046b2a54ef329941b4159eb1d3d834c` | `226c6d7a138201bb3f0d13525c212a605c93c47eb7f95568286f9c1739d0e53e` |
| `docs/README.md` | `a41b0a822b26e4bae18dfa3531e159f9c87c58a25799fc84d21454a08174dae4` | `5407a5d99f0c65a65975936bcd2c995384d20d90dc13557196ed6263339f4d22` |
| `tests/unit/desktop/resource-closure.test.ts` | `b57fa096661c641a57dc20aa4ca3bd20961e0b2ae02092b7d91fceaed6d4c2cb` | 同前像（零改动） |
| `tests/perf/block-resources.test.ts` | `0048b088d4d801df356ea1e746219a008265fa2617f929b67f54d2fc3a434800` | 同前像（零改动） |

> `final-sha.json` 在最后一次写入后生成，含本表全部文件以及**本文自身**的终态 SHA-256；前像为「新建」的条目无前像可回滚，删除即回滚。

## 4. 主对话独立验收建议

| 步骤 | 建议动作 |
| --- | --- |
| 1 | 核对 HEAD detached `ef29e08`、`git status --porcelain -uall` 净增项、`.lock` 已释放且未触碰其他树锁 |
| 2 | 逐文件 diff：6 个新增 + 8 个修改；确认 `apps/**`、`packages/**`、registry、`family.json`、冻结规格、ADR、依赖清单、视觉基线零改动 |
| 3 | 复算保护四树 693 文件逐文件 SHA 与聚合摘要；核对 101 项矩阵、生产准入 0/101、black-gold 0/0/0 |
| 4 | 复跑定向：A 单测 + A-E2E、B 单测、C 计量、D E2E/视觉（统一 `PSB_TEST_PORT_BASE=4820` 串行） |
| 5 | 复跑 `pnpm docs:check`、`pnpm fixtures:verify`、`pnpm perf:measure`、`pnpm test:desktop`、S5/S6/S7 相关 E2E 与视觉；`pnpm check` 请单独判定继承 `watch.test.ts` flaky |
| 6 | 对 `watch.test.ts` 作裁定：是否立项独立修复（需改 `apps/**`，超出本阶段授权），或确认按既有 flaky 记录保留 |
| 7 | 裁定 B-02 超预算与方差归属；本阶段未改任何阈值、未伪称稳定 |

## 5. 未完成项与归属

| 未完成项 | 归属 |
| --- | --- |
| `pnpm check` 未全绿（`watch.test.ts` 全量并发 flaky） | 主对话裁定；是否修复属 `apps/studio` 实现改动，本阶段被禁止 |
| B-02 单图派生 2.387s/张超 ≤2s 预算、方差未归因 | 后续性能阶段 / 主对话；需基准机复核，必要时按冻结规格开 ADR |
| S7 整体完成、W16 终验、生产放行 | 主对话及后续阶段，本阶段不得宣布 |
| P3 / P4、来源许可、字体与字形闭包、人工源稿视觉 99 项、生产准入 0/101 | 后续阶段，本阶段不解决 |
| 安装器 / SmartScreen 人工验收、真实通知 UI | 后续人工验收阶段 |
| 默认全量 E2E/视觉、S1/公开站类用例 | 未运行，理由见 `docs/dev/w16-s7-cost-evidence.md` §8 |
| 视觉基线人工核对（109 张） | 仅确认零变更与逐张 SHA 一致，未做人工像素评审 |

## 6. 锁与工作树状态

- 本树 `.lock` 由常驻 keeper 进程 PID 8828 持有（session `w16-s7-cost-20261107-exec`），heartbeat 见 `lock-heartbeat.log`；全程未触碰 `templates-w14` 或其他工作树的锁。
- 收尾时核实 `.lock` 的 `pid` / `sessionId` / `worktree` / `head` 与本节一致后，仅终止自己的 keeper 并删除本树 `.lock`；释放结果记录于最终报告。
- 流程偏差（主对话准备期未先取锁）已在计划 §0 与证据 §0 披露。

**结论：仅性价比测试与证据切片完成，等待主对话独立验收；S7 整体未完成，生产未放行。**
