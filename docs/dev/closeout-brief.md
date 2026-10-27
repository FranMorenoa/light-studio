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
- `assembleReport` 对未知 code / 参数不合法直接抛（`packages/validation/src/index.ts:601`；本行原写 `:760` 有误，执行方 R1 已纠正）——升级分支不要绕过 `adoptDiagnostic` 的入表校验。
- 发布记录可能同时存在多语言份（`publishId` 相同）——取第一份存在的即可，与 `/api/publish-record` 一致。
- Windows 下 zip 内路径分隔符已被 `zip.ts` 处理为 `/`，测试解压断言用 posix 名。
- 视觉基线：预览页若有基线且本按钮入镜（§4-1 处置）。

## 7. 续轮 R2（2026-10-27）：站长四项拍板落地

- **基线变化**：主会话已在 `main` 落 ADR-0053 / ADR-0054 与冻结文档同步（Round 51）。本树开工前先 `git merge main`（**不要 rebase**——R1 已复验的 6 个提交号要保住）。合并后冻结文档已含 `wouldBlock[]` 与 `origin` 的授权文本，按其现行文本实现，**不要再动冻结文档**。
- **上游权威**：`docs/adr/0053-check-publish-level-would-block.md`（R2-1）、`docs/adr/0054-publish-record-blocking-origin.md`（R2-2）、手记 §4.2（补集口径已定案，无需改代码）、手记 §4.4（样式）。
- **硬边界沿用 §0**（不新增依赖 / code / D 编号；包边界；`typical` 夹具零诊断；每片 check 绿后提交）。D-192 / D-193 已由主会话登记。

### R2-1：只读链接线（ADR-0053 §2.2 五条）

1. `packages/skill-cli/src/commands/check.ts`：`CheckCommandValue` 增**可选**字段 `wouldBlock`，元素 `{ code, target, reason }`；仅 `--level publish` 且命中时出现且非空，其余情况**整键省略**（不是空数组）。
2. 注入复用既有投影：`readPrevPublishedWorkIds`（`check-input.ts`）+ `publishInputCheck`（`build-shared.ts`）——**不写第二套读盘**；缺省三级（save/relation/source）不注入、不读发布记录（ADR-0053 §3-4 要能证明）。
3. **退出码零改动**：`wouldBlock` 非空不得改 `exitCode`（warning 永不改码）；`verify` 与 `check --level publish` 仍逐字节等价（§9 断言 5，除 `command` / `durationMs`）。
4. 形状约束进**契约测试**（`tests/contracts/`，与 T7 同层）：每项 `(code, target)` 必在 `conclusions[].diagnostics` 中；非发布级不出现该键。**不要**引用 `scripts/check-skill-commands.mjs`——该脚本在仓库里不存在（ADR-0053 §4-4）。
5. `apps/studio/src/server/state.ts`：`CheckCommandValue` 的镜像类型（注释「字段照抄」处，约 :897）同步 + `POST /api/check` 透传；**界面呈现不在本轮**（ADR-0053 §4-1）。
6. `packages/checks` 零改动；`checks.md` §5 的 `Conclusion` 形状零改动；诊断码表零改动。

### R2-2：`blocking[]` 增 `origin`（ADR-0054 §2.2 五条）

1. `packages/skill-cli`：`PublishRecord.blocking[]` 增 `origin: 'user' | 'rule'`；`excludeArchive` 写值（用户 `--exclude` → `'user'`，升级逐件排除 → `'rule'`）；**`decision` 词表不扩**（升级条目仍 `'exclude'`，不写 `'previously-published'`）。
2. 旧记录推断**只允许一处实现**：`code === '' ? 'user' : 'rule'`；所有读取方（Studio 投影、`readPrevPublishedWorkIds`）共用它。
3. `excluded[]` **不加** `origin`。
4. `apps/studio`：`server/publish.ts` 的 `PublishRecordValue.blocking[].origin`（解析容错走同一推断）；`PublishPanel.tsx` 留档文案按 `origin` 分支（`'rule'` 说清「系统因这件曾公开、组照只剩一张图而挡下」，`'user'` 维持既有文案）；`messages.ts` 中英双份。
5. `readPrevPublishedWorkIds` 的补集口径**不变**（`origin` 不参与判定，手记 §4.2 定案）。
6. 测试：两类条目的 `origin` 精确断言；旧记录缺字段的推断；`/api/publish-record` 透传；UI 两种文案分支。R1 既有的「blocking[]/excluded[] 条目精确等于」断言随键集扩展。

### R2-3：`ui-kit.css` 间距（手记 §4.4）

1. `packages/ui-kit/src/ui-kit.css` 为 `psb-publish-export` / `psb-publish-export-issue` 补间距规则（改动极小：不新增组件、不动既有类的既有声明）。
2. **视觉基线会变**：按 §4-1 处置——先查 diff 是否仅本按钮行区域，是则重制该几张并在报告登记张数与像素复核结果；否则停下写手记。

### R2-4：收口

1. 五门禁全绿。**同一棵树内不并行跑会碰同一份临时目录的门禁**——Round 51 实测：`pnpm check` 与 Playwright 并跑会让 eslint 撞 `test-results/` 的 ENOENT，exit 2 是假失败。
2. 报告追加 R2 一节（写进 `docs/records/2026-10-26-closeout-report.md`，或另出 `2026-10-27-closeout-r2-report.md`，二选一并在手记写明选了哪个）：逐片提交号、门禁实跑数字、**ADR-0053 §3 与 ADR-0054 §3 的验收逐条对账**（含两篇 §3-3 要求的实跑 stdout / `publish-record.json` 证据，不以口头结果为准）。
3. 手记追加 R2 节：卡点、试过什么、需要谁拍板。
4. `docs/ROADMAP.md` §2 那段「收口批已完成待汇流」补 R2 的提交区间与门禁数字；ARCHITECTURE §13 仍不写（汇流时主会话补）。

### R2 改动面白名单（超出即先记手记）

`packages/skill-cli`（check.ts / publish.ts / check-input.ts / build-shared.ts / 记录推断）；`packages/ui-kit`（**仅** ui-kit.css 的两条间距规则）；`apps/studio`（server/state.ts、server/publish.ts、PublishPanel.tsx、messages.ts）；`tests/**`（单测、契约、e2e、`tests/visual/baselines/**` 仅 R2-3 触发的重制）；`docs/records/2026-10-2[67]-closeout-*`；`docs/ROADMAP.md` §2。`packages/validation` 预期零改动（升级分支 R1 已落地），要动先记手记。**冻结文档一律不碰。**

### R2 已知坑

- `check.ts` 的值形状在 `apps/studio/src/server/state.ts` 有一份镜像类型（注释「字段照抄」）——加字段两处都要加，否则 Studio 侧类型丢字段。
- `wouldBlock` 是**可选**键：不命中时必须整键省略。写成 `[]` 会让「发布级零命中」与「非发布级」在 stdout 上无法区分，也给 §9 断言 5 的字节等价添噪声。
- `origin` 缺失推断只允许一处实现（ADR-0054 §2.2-4）；在 Studio 与 skill-cli 各写一份就是同一规则两处存放。
- `PublishPanel.tsx:690-693` 目前把 `item.decision` 直接插值进 `decisionExclude` 句式——R2-2 要按 `origin` 分支，别把 `'rule'` 插进「你排除了」的句式里。
- `docs/README.md` 索引由 `node scripts/check-agent-docs.mjs --write-index` 生成：R2 若新增 records 文件，跑一次再提交，否则 `docs:check` 规则 4 会红（R1 的 `7d3ae45` 就是修这个）。
