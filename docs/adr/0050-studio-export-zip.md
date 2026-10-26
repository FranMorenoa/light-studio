# ADR-0050：Studio「导出 zip」按钮——`POST /api/export` 同步直回，复用 `runExport` 落 `<project>/exports/`

- 状态：已接受（2026-10-26 主会话按方案手记落定；两个体验点采用推荐口径，站长可否决后重开）
- 日期：2026-10-26
- 决策者：主会话（授权依据：波次 3 交付的方案手记「交主会话开 ADR」；站长 2026-10-26 拍板开工收口批）
- 关联：`docs/records/2026-10-26-studio-export-方案手记.md`（本文关闭其 §5 待拍板项）、`docs/specs/skill-commands.md` §2.1 `psb export` 行与 §7（zip 出口的 CLI 契约，本文一字不改）、`docs/records/2026-10-20-gap-review.md` §2.4 出口矩阵第 1 条（需求来源）、`docs/records/2026-10-26-wave3-report.md` §5（S5 zip 实走验证）、`docs/dev/hosting-exits.md`（四类出口，zip 是保底出口）、D-188（汇流后开发树端口规则）

## 1. 背景

`psb export`（`packages/skill-cli/src/commands/export.ts` 的 `runExport`，zip 生成在 `src/zip.ts`，零第三方依赖）已在波次 3 随托管出口指引实走验证，但 Studio 界面拿不到它——用户要开终端、进项目目录敲命令。缺口盘点出口矩阵（2026-10-20）第 1 条明确 zip 是最普适的保底出口，应在界面零门槛可得。波次 3 S5 只写了方案手记（涉及新增 HTTP 路由，受 studio-http.md §5「新增路由必须先改本文，再写实现」约束），本文即该 ADR。

## 2. 决定（D-189）

### 2.1 原结论

Studio 无任何 zip 能力；`runExport` 是 skill-cli 内部编排函数，不在公开面。方案手记留了两组待定：「同步直回 vs 任务流」「落盘 vs 浏览器下载流」。

### 2.2 新结论

**路由（同步直回）**——`studio-http.md` §3 新增一行：

| 方法 | 路径 | 请求 | 成功载荷 |
| --- | --- | --- | --- |
| `POST` | `/api/export` | `{}`（body 可省略；**不接受任何参数**，与 `/api/publish` 同款纪律） | `{ out, files, bytes }`（`out` 是导出文件的**绝对路径**，`files` 是打包条目数，`bytes` 是 zip 字节数） |

- 失败：`dist/` 缺失 → `precondition` / `dist-missing`（与 skill-cli 同 reason，文案共用）；盘写不了 → `env`。沿用「业务失败 HTTP 200 + 信封」总纪律——这是选落盘、不选浏览器下载流的直接后果之一。
- **不建任务流**：zip 只读打包 `dist/`（典型站 <100MB，本机磁盘 IO，秒级），引入 taskId / SSE 进度是伪需求；未来真有大站需求再开 ADR 升级，路由形状的升级空间（改回 `202 { taskId }`）不受本决定阻断。

**落盘（项目内 `exports/`）**：

- 输出固定 `<project>/exports/site-<yyyyMMdd-HHmmss>.zip`；`exports/` 不存在则先创建；同名冲突加序号（`-2`、`-3`…）**永不覆盖**——`runExport` 的 `--out` 已存在即 `usage` 的 CLI 语义原样保留，Studio 侧负责先算出唯一名再传入。
- **不取 `.lock`**（同 `psb export`：zip 是产物不是项目内容文件，打包的是构建产物快照）；写失败清理半成品文件。
- `project-layout.md` §2 目录表新增 `exports/` 行：工具按需创建并幂等补 `.gitignore` 的 `exports/` 行（与 `.trash/` 同型口径）；整目录可删，不影响项目。

**实现（共用同一份 zip 生成）**：

- `packages/skill-cli/src/index.ts` 新增 `export { runExport } from './commands/export.js'` 及载荷类型——与 `runBuild` / `runPublish` 的公开面先例完全同构（Studio 已在 import 这两个 runner）；`packages.md` §5.12 不逐名登记 runner（现状如此），公共面快照测试随实现更新。
- `apps/studio/src/server/export.ts` 新域文件 + `routes.ts` 一行：调 `runExport`，把 CLI 信封适配成 HTTP 信封。**两条出口共用同一实现是硬要求**（方案手记 §3：命令行能开、按钮开不了的漂移只是时间问题）。

**UI 挂点**：

- 预览页（`#/preview`）发布面板「下一步上线」说明卡上方，与「发布」并列「导出 zip」次级按钮（`data-psb="export-zip"`）。
- 成功 → 提示「已导出到 <文件名>」+「在文件夹中显示」按钮，走壳的 `revealInFolder`（越界拒绝语义已在壳里；浏览器模式下该按钮不渲染）。
- `dist-missing` → 行内提示「先构建再导出」并给出构建入口。
- i18n：`messages.ts` 中英双份新增键（`preview.exportZip` 等，命名随既有键风格）。

### 2.3 为什么这么定

- **同步直回 vs 任务流**：产物小、耗时秒级、无进度语义，任务流是伪复杂度；已核实典型站点 zip 实走（波次 3 S5）秒级完成。
- **落盘 vs 浏览器下载流**：桌面壳（Electron）是主产品面，`revealInFolder` 让「文件在哪」一目了然；浏览器下载流要把 `dist-missing` 信封拆成 HTTP 状态区分，破坏「业务失败 HTTP 200」纪律，且文件最终去向（下载目录）不可控。落 `exports/` 还让 zip 与项目同处一地、随项目目录管理。
- **复用 `runExport` vs 抽共享包**：apps→packages 方向合法（Studio 已依赖 `@psb/skill-cli`），零代码搬家、零新包、零新依赖；抽 `@psb/zip` 一次搬家两处引用，收益为零（唯一消费方就是 skill-cli 与 Studio 的这条链）。

### 2.4 影响下游

- **冻结契约改动**：`studio-http.md` §3 增一行（本文授权）；`project-layout.md` §2 目录表增 `exports/` 行（本文授权）。其余冻结文档零改动。
- **代码**：`packages/skill-cli/src/index.ts` 公开面 +1 行；`apps/studio` 新 export 域文件、路由注册、预览页按钮与 i18n 双份文案。
- **测试**：endpoint 级测试（dist-missing / 成功载荷 / exports 目录创建 / 重名不覆盖）；e2e 一条（构建 → 点导出 → zip 存在且解压含 `index.html`）。
- **`psb export` CLI 语义零变化**（不取锁、`--out` 已存在即 `usage`、退出码不变）。

## 3. 验收

1. `pnpm check` 全绿（含 skill-cli 公开面快照更新后的边界测试）。
2. `pnpm test:e2e` 新增导出用例通过。
3. `pnpm docs:check` 全绿（studio-http.md / project-layout.md 与 ADR 对账）。
4. 手记 §5 两个体验点按本文推荐口径落地；站长若否决（如要浏览器下载流），重开 ADR 调整 §2.2 对应条目，路由形状不兼容变更允许（该路由随本文新增，无历史消费者）。

## 4. 未决

无。两个体验点已按推荐口径定死；实现归收口批工作树（任务书另发）。
