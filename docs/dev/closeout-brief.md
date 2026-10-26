# 收口批任务书：Studio「导出 zip」按钮（ADR-0050）+ M04-R05 发布级升级（ADR-0052）

- 日期：2026-10-26
- 执行方式：单工作树，分支名 `feat/closeout-batch`
- 基线：`main`（准备轮提交之后——含 ADR-0050 / 0051 / 0052 与冻结文档同步，见 Round 50）
- 上游权威：`docs/adr/0050-studio-export-zip.md`（导出按钮）、`docs/adr/0052-publish-level-series-single-member.md`（M04-R05）、`docs/adr/0051-skill-commands-implementation-labels-erratum.md`（纯勘误，无实现）

## 0. 硬边界（违反即返工）

1. **三篇 ADR 的「决定」节不许就地改**。实现与 ADR 冲突时：停下写手记，交主会话。
2. **冻结文档零改动**：本批 `docs/specs/*.md`、`docs/architecture/*.md` 一律不碰——ADR-0052 的全部意义就是零冻结改动；`studio-http.md` / `project-layout.md` 已在准备轮同步完毕，按其现行文本实现即可。
3. **不新增依赖、不新增诊断 code、不新增 D 编号**（D-189/190/191 已在准备轮登记）。
4. **端口规则**：按 ADR-0049 / D-188，`tests/ports.ts` 自动派生本树端口段——本树名次按 `git worktree list` 链接树字典序为第 1（`closeout-batch` < `studio-visual-A` < `templates-b2` < `wave11-deploy`），段基 4520：e2e 4520/4521、视觉 4522/4523；以树内 `tests/ports.ts` 实际加载为准，不手配 43xx。
5. **包边界**：`packages/*` 不得 import `apps/*`；apps/studio → `@psb/skill-cli` 方向合法（既有先例）。
6. `typical` 夹具必须维持「零诊断」——历史发布记录样本放单测内联夹具或 `tests/.tmp` 驱动，不改 `tests/fixtures/normal`（ADR-0052 §2.4）。
7. 每片 `pnpm check` 绿后提交；提交信息 `feat(...)` / `test(...)` / `docs(...)` 风格，正文写清改动面与证据。

## 1. S1：`runExport` 进 skill-cli 公开面 + Studio 导出路由（ADR-0050 §2.2）

1. `packages/skill-cli/src/index.ts`：`export { runExport } from './commands/export.js';` + 载荷类型导出（与 `runBuild` / `runPublish` 同构）。更新公共面快照测试（`tests/contracts/boundaries.test.ts` 或其快照文件，T11）。
2. `apps/studio/src/server/export.ts` 新域文件：
   - `POST /api/export`，body `{}`（可省略；**收到任何非空参数给 `usage`**——不接受任何参数是契约）。
   - 输出路径：`<project>/exports/site-<yyyyMMdd-HHmmss>.zip`（本地时间）；`exports/` 不存在先创建（递归）；同名已存在加序号 `-2`、`-3`…；把算好的**绝对路径**作为 `--out` 传 `runExport`。
   - 成功载荷 `{ out, files, bytes }`（`runExport` 返回值适配）；`dist/` 缺失 → `precondition` / `dist-missing`（信封 reason 与 skill-cli 一致）；写盘失败 → `env`；失败时清理半成品文件。
   - **不取 `.lock`**。注册进 `routes.ts`。
3. endpoint 级测试：成功载荷形状 / dist-missing / exports 目录自动创建 / 重名不覆盖 / 带参数给 usage。

## 2. S2：预览页「导出 zip」按钮（ADR-0050 §2.2 UI 挂点）

1. 预览页（`#/preview`）发布面板「下一步上线」说明卡上方，与「发布」并列次级按钮「导出 zip」（`data-psb="export-zip"`）。
2. 点击 → `POST /api/export`：
   - 成功 → toast「已导出到 <文件名>」+「在文件夹中显示」动作按钮（走壳 `revealInFolder` 桥，传 `out` 绝对路径；浏览器模式（无壳桥）该动作不渲染）。
   - `dist-missing` → 行内提示「先构建再导出」并给出构建入口（复用发布面板既有空态手法）。
3. i18n：`messages.ts` 中英双份新增键（`preview.exportZip` 等，键名随既有风格）；`toast` / `revealInFolder` 若 ui-kit 无现成动作按钮形态，用既有 Toast + 按钮组合，不新增 ui-kit 组件。
4. e2e 一条（`tests/e2e/`）：Studio 内构建 → 点「导出 zip」→ 断言 zip 文件存在且解压后含 `index.html`（解压用 Node 内置或测试驱动，不引第三方依赖）。

## 3. S3：M04-R05 发布级升级（ADR-0052 §2.2 三段）

1. **skill-cli 事实注入**：`check-input.ts` 装配与 `runPublish` / check `--level publish` 链——发布级读上一版 `dist/<locale>/publish-record.json`（按 `project.site.locales` 第一份存在的，与 `/api/publish-record` 同口径），取「上一版进了产物的作品 id 集」（字段语义以 build-output.md §10 为准：进了产物 = 曾公开）注入 `CheckInput`；保存级 / 关系级不注入；记录缺失 / 损坏 / 形状不对 → 不注入、不报错。
2. **validation 升级装配**：`AssembleReportInput` 扩展（可选已公开 id 集投影）；`assembleReport` 在 `level === 'publish'` 且 code 为 `work.series_single_member` 且 `params.workId` 命中时改记 `blocking[]`：`{ code, target, gate: 'publish', scope: 'entity', blocked: !readOnly, wouldBlock: readOnly, reason: 'previously-published' }`；`BlockingItem` 新增 `reason?: 'previously-published'`。不进 `excluded[]` 常规 warning 路径。
3. **发布链落档**：`runPublish` 的产物 `publish-record.json` 按本文件 build-output.md §10 把升级条目写进 `blocking[]`（逐件阻塞留档、决策工作流口径）。
4. **测试**：validation 单测（命中升级 / 未公开不升级 / 记录缺失退化 / readOnly wouldBlock / reason 仅 publish）；skill-cli 单测（读取与投影、损坏退化）；T7 契约测试扩展（`tests/contracts/validation--blocking.test.ts`：`reason` 只在 publish 出现）；e2e 一条（发布 → 组照删到剩 1 张 → 再发布 → 该作品阻塞留档、其余内容正常进产物）。

## 4. S4：收口

1. 五门禁全绿：`pnpm check` / `pnpm test:e2e` / `pnpm test:visual`（本批不预期基线变化——导出按钮在预览页发布面板，若面板区有视觉基线且按钮入镜，**先查 diff 是否仅本按钮**，仅本按钮则重制该张并在报告登记；否则停下写手记）/ `pnpm fixtures:verify` / `pnpm docs:check`。
2. 报告 `docs/records/2026-10-26-closeout-report.md`：逐片提交号、门禁数字（实跑）、ADR 验收节逐条对账、偏差与待拍板项。
3. 手记 `docs/records/2026-10-26-closeout-工作树手记.md`（AGENTS.md §8 硬规则）：卡点、试过什么、需要谁拍板。
4. ROADMAP §2 一段「收口批已完成待汇流」（含提交区间与报告链接）；ARCHITECTURE §13 不写（汇流时主会话补 Round 记录）。

## 5. 改动面白名单（超出即先记手记）

`packages/skill-cli`（index.ts 公开面、check-input、publish 链）；`packages/validation`（assembleReport / BlockingItem）；`apps/studio`（server/export.ts、routes.ts、预览页组件、messages.ts）；`tests/**`（单测、契约、e2e）；`docs/records/2026-10-26-closeout-*`、`docs/ROADMAP.md` §2。**其余一律不动。**

## 6. 已知坑

- `runExport` 的 `--out` 相对路径按 cwd 解析（export.ts:56 注记）——Studio 侧必须传绝对路径。
- `assembleReport` 对未知 code / 参数不合法直接抛（validation/index.ts:760 注记）——升级分支不要绕过 `adoptDiagnostic` 的入表校验。
- 发布记录可能同时存在多语言份（`publishId` 相同）——取第一份存在的即可，与 `/api/publish-record` 一致。
- Windows 下 zip 内路径分隔符已被 `zip.ts` 处理为 `/`，测试解压断言用 posix 名。
- 视觉基线：预览页若有基线且本按钮入镜（§4-1 处置）。
