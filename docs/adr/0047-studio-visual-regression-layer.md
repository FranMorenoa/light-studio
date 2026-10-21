# ADR-0047：Studio 视觉回归层——范围、基线与门禁

- 状态：已接受（2026-10-21 站长拍板 B1 前置 P1）
- 日期：2026-10-21
- 决策者：站长（产品负责人）
- 关联：`docs/dev/visual-restoration-plan.md` §7.0 P1 / §7.2（范围、工具、阈值与覆盖矩阵）、`docs/dev/testing.md` §2 原则 4 / §13 TS-Q03（原结论「首版不做」）、`docs/ARCHITECTURE.md` §2 D-186 / §11.1、`docs/dev/wave10-brief.md`（Wave 9 之后的新工作树流程）、`docs/adr/0028-desktop-shell-v0.md`（测试进 CI 的先例）

## 1. 背景

`docs/dev/testing.md`（`status: frozen`）的 TS-Q03 原结论是「首版不做像素比对，用结构断言 + 三条固定版式人工截图留档」，§2 原则 4 也写明「整窗截图不能作为通过条件」。这条结论针对的是阶段 1 的内核与公开站产物——那里真正的风险是数据与迁移，版式变化快、像素收益低。

Studio 工作台（阶段 2 / 3）改变了两件事：

1. **界面本身成为产品**：8 条业务路由、192px 侧栏、320px 诊断抽屉、三栏搭建器、发布面板都要长期维护，冻结的 `visual-restoration-plan.md` 把 B1 定义为「把毛坯壳换成 v06 黑金工作台」，逐片验收依赖固定视口的界面基线。
2. **人工截图不可复核**：B1 有 S0–S6 七个切片、3 种宽度、多种状态，靠人眼比 30 多张截图，既漏又不可重复；站长要求「每片独立可验收」，需要一个能在本机重复跑的红绿灯。

因此 B1 开工前必须修订冻结的测试策略：把「视觉回归」从 TS-Q03 的「不做」改成「Studio 工作台起引入的独立层」，并写清它与 e2e、语义断言、`pnpm check` 的边界。

## 2. 决定（D-186）

### 2.1 原结论

`testing.md` TS-Q03：**首版不做视觉回归（像素比对）**；用结构断言 + 三条固定版式人工截图留档。§2 原则 4：整页 HTML 快照与整窗截图都不能作为通过条件。§3.1 把「像素比对」列为 e2e 的明确不测项。

### 2.2 新结论（站长 2026-10-21 拍板授权）

1. **Studio 工作台自 B1 起引入视觉回归层**，作为独立测试层与独立命令，不并入 `pnpm check`，也不改变 e2e 的职责：
   - 工具：Playwright `toHaveScreenshot`（仓库已锁 `@playwright/test`，不新增依赖）。
   - 配置：`playwright.visual.config.ts`（`testDir: tests/visual`）；API / 界面端口 `4321` / `4322`；`reuseExistingServer: false`；不占用 e2e 的 `4319` / `4320`，更不碰开发期 `4317`。
   - 命令：`pnpm test:visual`（根脚本）；只在 Windows 生成与比对基线。
2. **范围与判据**（以 `visual-restoration-plan.md` §7.2 为准）：
   - 覆盖 8 条业务路由、壳层与关键状态（抽屉开 / 关、空态、选中态、保存中、发布阻断 / 成功等）；基准视口 `1366×900`，另按矩阵覆盖 `1120×900`、`900×600`、`1600×900`。
   - 夹具：`tests/visual/prepare-project.mjs` 把 `tests/fixtures/typical` 复制到 `tests/.tmp/visual-studio`，固定内容与时钟；预览 iframe 用 `mask` 遮住内容——**Studio 基线只对壳与面板负责，公开站版式归 B2**，避免两波互相绑死。
   - 确定性：`deviceScaleFactor: 1`、`locale: zh-CN`、`timezoneId: Asia/Shanghai`、`reducedMotion: reduce`、`animations: disabled`、`caret: hide`；等字体与图片 `decode()` 完成再截。
   - 阈值：`maxDiffPixelRatio: 0.002`；超过即失败，不自动更新。只有确认是预期变化才跑 `--update-snapshots`，并在提交说明写「哪一处视觉变了、为什么」。
   - 命名：`tests/visual/baselines/<route>-<width>x<height>-<state>.png`。
3. **门禁**：
   - `pnpm test:visual` **不进** `pnpm check`；本地按切片跑，合入前由实现者跑该片新增的基线。
   - CI 在 S0 一并新增 `windows-latest` 的独立 `visual` job（`.github/workflows/ci.yml`）；**先以非阻塞（`continue-on-error: true`）跑通**，连续三次在 `main` 上全绿后再由下一轮决定是否改为阻塞合并——「先跑通再议」写死在 ADR 里，避免一上来就用跨机器字体漂移卡住所有合并。
   - 基线只在 Windows 生成；Ubuntu 的 `pnpm check` 不跑视觉。跨机器（不同 Windows 版本 / 缩放）导致的不一致按基线更新流程处理，不调阈值掩盖。
4. **基线是验收资产，不是产品代码**：`tests/visual/**` 由实现者生成，站长 / 设计评审看一次；合入后改基线视为视觉变更，必须写原因。截图不能替代语义断言——保存成功、发布记录、I-04 / I-05 / I-08 等仍由单测 / e2e 证明。
5. **同步修订冻结的 `testing.md`**（本 ADR 即授权载体）：
   - §2 原则 4 增加视觉回归层的例外，并保留「不能替代语义断言」。
   - §4.7 新增「视觉回归层（Studio 工作台）」：范围、工具、夹具、确定性、阈值与门禁。
   - §13 TS-Q03 的结论从「首版不做」改为「Studio 工作台起引入独立层，不进 `pnpm check`」；「落在哪」改为 §4.7 / §11。
   - §3.1 与 §11 反例 1 的「e2e 不测像素比对」保持不变——视觉层不是 e2e，截图仍然不能当作「看起来对」的通过条件。
   - frontmatter `updated` 改为 2026-10-21。

### 2.3 为什么变

B1 的验收对象从「内核数据正确」变成了「工作台界面长期可维护」，固定视口的像素基线是这一层唯一可重复的验收手段；同时用独立层、独立命令、独立 CI job 把这层风险隔离，不让它污染 `pnpm check` 的 180s 预算与 e2e 的旅程职责。方案 A（v06 黑金）已由站长拍板，B1 后续 30 多张基线都要以它为准，先立规则再出图，避免实现中途反复改判据。

### 2.4 影响下游

- `docs/dev/testing.md`（本 ADR 授权的冻结文档修订）：§2 / §4.7 / §13 与 frontmatter。
- `docs/dev/visual-restoration-plan.md`：§7.0 P1 从「前置待办」转为「已落」；P1 中「main 当前到 D-171 / ADR-0036」的旧编号改为「以 `main` 实际最高号为准」。
- B1 S0：新增 `playwright.visual.config.ts`、`tests/visual/prepare-project.mjs`、根脚本 `test:visual`、`windows-latest` 视觉 job（非阻塞）。
- `docs/ARCHITECTURE.md` §2 / §13、`docs/ROADMAP.md` §2 / §4。
- **不影响**：公开站模板、`ui-tokens` 公开层、`pnpm check` 的组成、十条 e2e、诊断 code、包边界。

## 3. 验收

1. `docs/dev/testing.md` 的 TS-Q03 结论与本 ADR 一致；§4.7 在场；frontmatter `updated` 为 2026-10-21；`pnpm docs:check` 全绿（ADR 编号连续、索引收编）。
2. B1 S0 落地后：`pnpm test:visual` 能跑出壳层 4 张基线；CI `visual` job 在 `windows-latest` 上跑通（首次非阻塞）。
3. 视觉层与 `pnpm check` 互不拖累：`pnpm check` 不新增慢用例；视觉失败不改变单元 / e2e 的结论。

## 4. 未决

1. `visual` job 何时从非阻塞转为阻塞合并：按本 ADR §2.2 第 3 条，连续三次 `main` 全绿后由下一轮决定；不在 B1 开工前预设。
2. 跨 Windows 版本 / 不同缩放的基线漂移处理：先按基线更新流程记录原因；若成为常态，另开 ADR 决定是否固定 runner 镜像或扩大掩码。
