---
title: ADR-0014 冻结 G-12 性能预算
summary: G-12 是准备清单里唯一没写的契约，而 template-contract §11 第 12 条已经引用「性能预算」——一个被引用的空指针。本 ADR 冻结 docs/specs/performance.md：四个可测上限（导入 50 张 ≤90s、单图派生 ≤2s、内存峰值 ≤1GB、预览首屏 ≤1.5s）+ 测量口径 + 110% 判定阈值
status: accepted
date: 2026-10-18
deciders: 站长（直接拍板四个数字与「现在就写」）
sources:
  - docs/ARCHITECTURE.md
  - docs/ROADMAP.md
  - docs/specs/template-contract.md
  - docs/dev/testing.md
  - docs/specs/build-output.md
---

# ADR-0014 冻结 G-12 性能预算

## 1 背景

`ARCHITECTURE.md` §14 的十二项准备物里，G-12（性能预算）是唯一一份「文档都没写」的。这不是「还没轮到」，而是**已经有东西在引用它**：

- `template-contract.md` §11 第 12 条写着「样式体积 ≤ 200KB（性能预算，`assets/` 除外）」，诊断 code 叫 `template.style_budget`——引用了一个不存在的权威；
- `ROADMAP.md` §2 与 `ARCHITECTURE.md` §13 的 Round 13/14/16 都记着「G-12 留到阶段 0 末」，一直没落；
- 没有预算，任何「这版变慢了」都是感觉，优化排不进任何批次。

站长在本轮直接拍板四个数字并确定「现在就写」，所以这份 ADR 只负责把数字与口径固定下来，不再讨论要不要做。

## 2 决定（D-063）

冻结 `docs/specs/performance.md`（G-12），内容与关键口径：

1. **四个预算**：B-01 导入 50 张 ≤ 90s；B-02 单图派生 ≤ 2s；B-03 内存峰值 ≤ 1GB；B-04 预览首屏 ≤ 1.5s。
2. **B-01 与 B-02 不叠加**：B-01 只覆盖原图复制 + sha256 + 元数据 + 480 档缩略图；完整派生（≤4 档）是 B-02 的事，按需/后台进行。所以「50 张 × 2s = 100s > 90s」不是矛盾，而是两个不同操作。
3. **测量口径写进契约**：基准机 4 核 / 8GB / SSD / Windows 11、`performance.now()`、三次取中位数、内存用 RSS 采样 + Electron `app.getAppMetrics()`、首屏 = FCP 与首屏图片解码完成的较大值。
4. **判定阈值 110%**：超过上限 110% 阻塞发布，105%–110% 记 warning；阈值取 110% 是因为同机三次测量噪声约 ±8%。
5. **不在 `pnpm check` 里测**：预算依赖机器性能，CI 数字不可比；落地形态是本机脚本 + `docs/records/` 记录（脚本归后续批次）。
6. **附加预算只引用不重述**：模板样式 200KB（`template-contract.md` §11-12）、字体 2MB（T-Q03）、单测耗时（`testing.md` §3.1）——三处数字不变，本文件只给入口。

## 3 后果

1. 冻结规格从 9 份变成 **10 份**（G-01～G-09 + G-12）；`docs/specs/README.md` 的 G-12 行从「未写」改为「冻结」，§14 的状态从「11 项已就绪」改为「12 项全部就绪」。
2. `template.style_budget` 的「性能预算」引用**第一次有落点**：样式体积上限可以在预算文件里找到上下文，而不是只散落在模板契约里。
3. 四个数字一旦冻结，改它必须开新 ADR——这是「不许用调大预算来达标」的制度保证（预算文件 §5 第 3 条）。
4. 基线机的型号与实测值**不进契约**（会随机器换），只进 `docs/records/`；这样换机器不需要改冻结件。
5. 后续要补一条测量脚本（`scripts/measure-performance.mjs`）与第一条基线记录，排在 P3 渲染链之后——在脚本落地前，人工按 §3 口径测并写记录。

## 4 验证

1. `pnpm docs:check` 八条全绿：G-12 在 `docs/specs/README.md` §2 登记、编号 1–12 连续（规则 6）、`docs/specs/performance.md` 的 `sources` 逐条存在（规则 3）、索引收录（规则 4）。
2. `docs/specs/README.md` 的链接 `[performance.md](performance.md)` 可解析（规则 1）。
3. `pnpm check` 不回归（本轮只加文档）。

## 5 被否决方案

- **不写 G-12、继续留空**：`template-contract.md` §11-12 引用它，留空等于让「样式体积超了怎么判」永远没有上下文。
- **把预算写进 `ARCHITECTURE.md`**：§14 只是准备物清单，预算的测量口径与判定规则会与清单形成两处权威；按「一份规格一个文件」放进 `docs/specs/` 才符合既有结构。
- **把测量放 CI**：不同核数机器的数字差三倍，CI 里定阈值的唯一结果是假红灯，然后所有人学会忽略它。
- **把 B-01 定义成「含全量派生」**：那就与 B-02 的单图上限定成 50×2s 的下界，两个数字自相矛盾；把「导入」与「派生」按用户实际等待点切开才是可执行的预算。
