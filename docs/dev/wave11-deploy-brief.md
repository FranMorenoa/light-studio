---
title: 波次 3 任务书：Wave 11 收官 + 部署出口 S1 + B5 复核 + B2 五缺口销项
summary: 单树收尾批——卸载器删除用户数据、清 mock 与 G-12 勾选框、托管指引文档、易漏规则复核，并销项 B2 留下的五个运行时/数据面缺口
status: draft
updated: 2026-10-26
sources:
  - docs/records/2026-10-20-gap-review.md
  - docs/records/2026-10-23-b2-report.md
  - docs/records/2026-10-23-b2-工作树手记.md
  - docs/records/2026-10-25-cimaise-工作树手记.md
  - docs/dev/testing.md
  - docs/dev/parallel-worktrees.md
  - docs/adr/0049-worktree-port-segments.md
---

# 波次 3 任务书：Wave 11 收官 + 部署出口 S1 + B5 复核 + B2 五缺口销项

> 阶段 3 收尾的单树批。基线：本文件所在提交（`main`，B2 汇流 `c3a63a4` 之后）。执行者只改工作树，不 push、不 merge、不碰冻结契约；产品口径以 `docs/records/2026-10-20-gap-review.md` §4.3 波次 3 与 B2 手记 §4 的销项台账为准。

## 1. 起点与目标

### 1.1 现状（2026-10-26 主检出实测，不是照抄 6 天前盘点）

| 项 | 实测状态 | 证据 |
| --- | --- | --- |
| 卸载器「删除用户数据」 | **未做**。`electron-builder.yml` nsis 段无 `deleteAppDataOnUninstall`，无自定义 .nsh；语义只在 `docs/dev/release-acceptance.md:120` 登记 | 全仓 grep 零命中 |
| `mock.ts` | **未清，反而 945 行**（盘点时 895）。仅 `client.ts:14` 经 `VITE_MOCK === '1'`（`bootstrap.tsx:23`）激活 | `apps/studio/src/ui/data/mock.ts` |
| G-12 勾选框 | **未勾**。首条基线是半份：B-03 内存 137.3MB 通过，B-01/B-02/B-04 当时不可测；脚本 `pnpm perf:measure` 已在 | `docs/records/2026-10-18-perf-baseline.md`、`docs/ROADMAP.md:95` |
| CODEOWNERS | `.github/CODEOWNERS` 全是 `@OWNER` 占位；**站长已定搁置**（`ROADMAP.md:54`）——本批不做 | 文件头自注 |
| zip 导出 | **skill-cli 侧已落地**：`packages/skill-cli/src/commands/export.ts` + 零依赖 `zip.ts` + 契约（`skill-commands.md:70/:105/:408`）。**Studio 侧无**（`apps/studio/src/server/` 无 zip 功能） | `tests/unit/skill-cli/export.test.ts` 在册 |
| 托管指引文档 | **完全没有**。四类出口口径见 gap-review §2.4 | docs 全树 grep |
| 字素计数 | **已做**：CHK-02/CHK-04 用 `Intl.Segmenter`（`packages/checks/src/index.ts:654-656`），UI 侧 `countGraphemes`（`apps/studio/src/ui/app/title.ts:10-24`）——只写复核记录，不改码 | — |
| 删除后焦点恢复 | **未做**：UI 全树无 `.focus(` 实现，无测试；规则只在 `visual-restoration-plan.md:643` 登记 | — |
| M04-R05 发布级升级 | 保存级 warning 已有（CHK-08，`checks/src/index.ts:1190-1198`）；**发布级**「曾公开过 → 阻塞 + `previously-published`」未实现，且需改冻结 diagnostics 契约（`ADR-0027` §71、`w5-report.md:39` 已登记） | — |
| B2 五缺口 | **全部未修**，台账见 §3-S4 | b2 手记 §4、cimaise 手记 §6-1/§8-1 |

### 1.2 主会话已落地的前置（不要重做）

- B2 已汇流 `main`（合并提交 `c3a63a4`）：九套模板、56 张 `site-*` 基线、ADR-0048/0049 在库。
- 测试端口段按工作树自动派生（ADR-0049 / D-188，`tests/ports.ts` 单一真相）：本树是第 3 棵链接树（名次 r=2），端口自动错开，**不需要也不允许**手工指定端口；若配置加载报端口段容量错误（ADR-0049 §2.4-5 已登记的边界），停下写手记，不要自行改端口。
- 工作树已建好并 `pnpm install`（8s，`allowBuilds` 已配）；冒烟 `tests/unit/templates/list.test.ts` 3 passed。
- `allowBuilds`（`pnpm-workspace.yaml`）已配 esbuild / electron-winstaller = false，首装不再被拦。

### 1.3 本片目标

把阶段 3 的散账一次收干净：

1. **卸载器**：卸载时提供「同时删除用户数据」选项（默认不勾），只删壳私有数据 `%APPDATA%\@psb`，绝不碰用户项目目录。
2. **散账清理**：删 `mock.ts` 通路；`pnpm perf:measure` 复测 B-01/B-02/B-04 补全基线，勾掉 ROADMAP §4.1 的 G-12 勾选框。
3. **B5 复核**：字素计数只出复核记录；实现删除后焦点恢复；M04-R05 发布级升级按契约纪律停下交 ADR。
4. **B2 五缺口销项**：详情页图片区（G-1）、参数开关运行时语义（G-4）、详情正文作品标题（G-8）、叙事页 `<h1>`、hreflang 跨语言修正——全部随后续轮次排到了本批。
5. **部署出口 S1**：四类出口托管指引文档落档；Studio「导出 zip」按钮先出方案手记，等主会话 ADR 授权后再实现（新路由动冻结的 `studio-http.md`）。

### 1.4 明确不做

CODEOWNERS 占位替换（站长定搁置）、B4-S2 平台自动化（等真实用户反馈）、B7 自动更新（阿里云 OSS，等账号）、签名与 SmartScreen（ADR-0030）、新模板 / 模板改版、浅色主题、新诊断 code（M04-R05 发布级升级的 code 变更只能由 ADR 带入，不在本树实现）、`.agents/skills/` 产品资产改动、`packages/*` import `apps/*`。

## 2. 工作树

- 路径：`E:\project\code\Photography\wave11-deploy`
- 分支：`feat/wave11-deploy`
- 基线：`main` 提交 `bd24084`；开工前 `git status` 必须干净。
- 工作树只提交本分支；`main` 保持只读。S0～S6 每片独立提交（至少 6 笔），提交信息英文关键字 + 中文摘要，正文写验证与风险。

## 3. 切片

> 顺序即依赖顺序。每片结束 `pnpm check` 全绿；S2 起加 `pnpm test:e2e`；S4 起加 `pnpm test:visual`。基线只在 Windows 生成；`--update-snapshots` 只用于预期变化，提交说明写「哪一处视觉变了、为什么」。

### S0 接手自验

- 五门禁各跑一次记基线数字（check / docs:check / fixtures:verify 必跑；e2e / visual 可只跑冒烟到对应片再全量）。
- 确认端口派生：本树跑任一 Playwright 配置 `--list`，登记实际派生端口段。
- 若发现任何与 §1.1 现状表不符的事实（文件被挪、行数漂移），先在提交正文登记再动工。

### S1 卸载器「删除用户数据」（B6-A3）

**口径**

- `electron-builder.yml` nsis 段加 `include` 自定义 `.nsh`（放 `apps/desktop/scripts/` 或同级，命名自定）；用 NSIS MUI2 卸载页机制加「同时删除用户数据」复选框，**默认不勾**。
- 勾选后只删 `%APPDATA%\@psb`（壳私有用户数据目录）；**任何情况下不枚举、不删除用户项目目录**——脚本里不得出现任何按项目位置推导的删除路径。
- `docs/dev/release-acceptance.md` 补人工验收项：实装 → 卸载不勾 → 数据仍在；再装 → 卸载勾选 → `%APPDATA%\@psb` 消失、项目目录完好。只登记待办，不写 PASS。

**实现约束**

- 不改 `pnpm package` 链的其它语义；.nsh 语法错误会让安装包报废，`pnpm package` 实跑 + 安装/卸载实走是本片唯一可信验证（Windows 本机做，产物进 `apps/desktop/release`，不提交）。
- 不引新依赖；electron-builder 版本不动。

**验收**

- `pnpm package` 产出安装包；本机实走安装 → 卸载两条路径（勾 / 不勾）；桌面 e2e 套件不受影响（`pnpm test:desktop` 若涉及安装器用例，按其现状跑，不新增用例也可）。
- 人工验收项落 `release-acceptance.md`，标「人工待办」。

### S2 mock.ts 清理 + G-12 复测勾选（B6 其余）

**口径**

- 删 `apps/studio/src/ui/data/mock.ts`（945 行）与 `VITE_MOCK` 通路（`client.ts:14`、`bootstrap.tsx:23`）及其单测（如 `mock-client.test.ts`——先全仓查 `createMockClient|VITE_MOCK` 引用面，e2e / visual / dev 脚本是否依赖逐一核实；**发现真依赖先停下登记手记**，不在本片硬拆）。
- 删除后 dev 态「不起本地服务」的能力损失如实写进报告（产品取舍：Studio 必须起服务使用，mock 是建仓期遗产）。
- `pnpm perf:measure` 复测四个预算：B-03 应仍过；B-01/B-02/B-04（导入派生档 / 预览 / 发布）现在实现已在，补出实测数字；`docs/records/2026-10-18-perf-baseline.md` **不改原文**——新建一条复测记录（命名 `2026-10-XX-perf-rebaseline.md`，日期实跑为准），勾掉 `docs/ROADMAP.md` §4.1 的 `- [ ] G-12`。
- CODEOWNERS 不动。

**验收**

- 全仓 grep `mock|VITE_MOCK`（限定 `apps/studio`、`tests/`）无残留引用；`pnpm check` / `pnpm test:e2e` 绿。
- 复测记录四预算各有实测数字或「仍不可测 + 原因」；勾选框已勾。

### S3 B5 易漏规则复核

**口径**

- 字素计数：不改码，写复核记录（CHK-02/04 与 UI `countGraphemes` 的证据链），登记进本片提交正文与最终报告。
- **删除后焦点恢复**：在组照 / 合集 / 作品列表与编辑器的删除流实现「焦点按下一条 → 上一条 → 空态主按钮」迁移（`visual-restoration-plan.md:643` 口径），键盘可达，配单测；不改 Base UI 行为基元的焦点管理。
- **M04-R05 发布级升级**（CHK-08 曾公开过 → 阻塞 + `previously-published`）：需改冻结 `diagnostics.md` 语义 → **停下写手记**（卡点、建议方案、影响面），交主会话开 ADR；本树不实现。

**验收**

- 焦点迁移有单测 + 至少一条 e2e 或视觉键盘走查证据；删除多选场景焦点落在预期条目。
- M04-R05 手记落 `docs/records/`（命名 `2026-10-XX-chk08-发布级-手记.md`）。

### S4 B2 五缺口销项（site-runtime / 模板层）

> 台账权威：`docs/records/2026-10-23-b2-工作树手记.md` §4.2/§4.3/§4.4 与 `docs/records/2026-10-25-cimaise-工作树手记.md` §6-1/§8-1。逐项销项后在那两份手记对应条目追记「已随 S4 销项」。

**口径（逐项）**

1. **G-1 详情页图片区**：详情页 `moduleData: []`（`compose-site.ts:751`）导致 `detail.gallery` 恒空。优先用现有数据面把作品的图片集送到详情页渲染（`ComposedWork.images` 已有；若判定必须新增契约字段/插槽 → 停下写手记，交 ADR）。这是产品级硬伤（详情页目前只有刊头 + 参数带 + 页脚），本项优先级最高。
2. **G-8 详情正文作品标题**：`page.title` 只进 `<title>`。优先模板层用 `ComposedPage.title` 在 `detail.meta` 补标题块（九套统一手法，一处说明）；若判定必须运行时统一注入，写清理由再动。
3. **G-4 参数开关**：`settings.params.enabled` 接运行时消费者——`false` 时 `detail.meta` 不输出空容器（对齐 I-12 / M08-R05 已冻结口径，大概率是接线不是契约变更）。
4. **叙事页 `<h1>`**：about / custom 产物零 `<h1>`（页题只在 `page.hero`，叙事 layouts 不含该插槽）。两个候选：模板层给叙事 layouts 补 `page.hero`，或运行时调整——选型理由写进提交正文；不得新增插槽。
5. **hreflang 跨语言修正**：`page.ts:390-393` 的 alternate href 不拼语言目录段，目标语言错。修 `localeArtifactPath` 生成，`render-page.test.ts:111` 的断言从「条数」升级为「条数 + 目标地址」。

**实现约束**

- 受影响的 `site-*` 基线重制：G-1 / G-8 会改九套模板的 detail 基线，叙事页改动会改 about / custom 基线；每张重制在提交说明写明「哪个缺口、哪个视觉面变了」。hreflang 无像素变化，不重制。
- 修复不得让 56 张基线之外的任何模板行为悄悄漂移：改完跑全量 `pnpm test:visual`，出现非预期 diff 即停。
- 不改冻结契约；`template-contract.md` / `build-output.md` / `diagnostics.md` 一字不动；拿不准是不是契约问题 → 手记。

**验收**

- 任取一套模板构建：详情页有图、有标题；`params.enabled=false` 的页面无空容器；叙事页有 `<h1>`；hreflang 条目指向跨语言正确地址（双语夹具实测）。
- 全量 `pnpm test:visual` / `test:e2e` 绿；两份手记的销项追记已提交。

### S5 部署出口 S1（B4-S1）

**口径**

- 新建 `docs/dev/hosting-exits.md`（living）：面向站长（懂产品不懂代码）的四类出口指引——① zip 手动上传（对接已有 `psb export`，讲清 zip 里是什么、传到哪、解压即站）；② 对象存储（阿里云 OSS / 腾讯云 COS：桶、静态网站开关、`basePath` 与子路径注意点）；③ 托管平台（Vercel / Netlify / GitHub Pages：拖拽或 Git、`basePath` 决定子路径形态）；④ 自托管（NAS / 服务器：dist 目录直接挂静态服务）。每类写「前置条件 → 步骤 → 常见坑」，从 `build-output.md` 的产物事实出发，不发明未实现的开关；国内备案 / 域名证书提一句即可（B1 S5 的「下一步上线」卡已有三行口径，保持一致）。
- **Studio「导出 zip」按钮**：涉及新 HTTP 路由（`studio-http.md` 冻结）→ 本片只写方案手记（路由形态、复用 `packages/skill-cli/src/zip.ts` 的包边界论证、UI 挂点），交主会话开 ADR-0050；**ADR 落地且同步进本树之前不实现**。若到收口 ADR 仍未批，按钮列入报告「后续建议」。

**验收**

- `docs:check` 绿（索引再生成）；四类出口每类步骤可照做（至少 zip 一类实走一遍：`psb export` → 解压 → 本地起静态服务可开站）；`basePath` 的坑在 ②③④ 各有对应提示。

### S6 收口

- `docs/ROADMAP.md` §2 / §4 更新波次 3 状态；`docs/ARCHITECTURE.md` §13 追记（不改冻结契约、不新增 D；发现必须改契约 → 停下写手记）。
- 报告 `docs/records/2026-10-26-wave3-report.md`（日期以实际完成为准）：每片提交、门禁真实数字、perf 复测数字、基线重制清单与理由、销项对照表（五缺口逐项「销项提交号」）、未验证项与待复核项。
- 全量验收：`pnpm check`、`pnpm test:e2e`、`pnpm test:visual`、`pnpm fixtures:verify`、`pnpm docs:check`。

## 4. 硬规则

1. 只改工作树 `E:\project\code\Photography\wave11-deploy`（分支 `feat/wave11-deploy`）；不动 `main`、不 push、不 merge。
2. 冻结文件（`docs/specs/*` 的 `frozen`、`docs/dev/testing.md`、`docs/architecture/studio-http.md`、既有 ADR 结论段）不得就地改；要改契约 → 停下写手记交主会话开 ADR。
3. 不引新依赖；`packages/*` 不得 import `apps/*`；`core-schema` 零运行时依赖；不新增诊断 code。
4. 每片 `pnpm check` 绿再提交；S2 起 `pnpm test:e2e`；S4 起 `pnpm test:visual`。提交信息英文关键字 + 中文摘要，正文写验证、真实数字、风险。
5. 端口由 `tests/ports.ts` 自动派生（ADR-0049）：本树 e2e / 视觉端口自动错开，禁止手工指定；配置加载报端口容量错误 → 手记，不改端口。
6. 卸载器 .nsh 里禁止出现任何按项目位置推导的删除路径；删除面只有 `%APPDATA%\@psb`。
7. 基线重制逐张写理由；不要用提高阈值掩盖 diff。
8. 真实数字只来自实跑；跑不出来写「未验证 + 原因」；人工项只能标「人工待办」。
9. 不杀用户进程；不碰真实项目；所有测试只写 `tests/.tmp/**`；不提交 `test-results/`、`playwright-report/`、`apps/desktop/release` 产物。
10. 不夹带 1.4 的「明确不做」项；新想法写进报告「后续建议」。

## 5. 已知坑

- 端口段容量：预设台账口按 ADR-0049 是 +4…+11 共八口，而 B2 后全仓有九套模板——若视觉配置加载报容量错，这正是 ADR-0049 §2.4-5 预登记的边界，停下写手记（主会话修 ADR），不要自行改 `tests/ports.ts`。
- NSIS 自定义页脚本错一处就整包报废；先 `pnpm package` 小步验证再接复选框逻辑；卸载路径验证务必用真实安装包实走，不要只信编译通过。
- 删 `mock.ts` 前先全仓查引用（含 `tests/`、`*.mjs` 脚本、环境变量文档）；漏一处 `VITE_MOCK` 引用会让 dev 态白屏且不易复现。
- G-1 / G-8 会大面积动 detail 基线（九套模板 × detail 面），先改运行时 → 全量 visual → 按 diff 逐张确认 → 再重制，顺序不能反。
- hreflang 修正是行为变化：`render-page.test.ts` 现有断言只数条数，升级断言时注意 zh↔en 双向都要断到正确地址。
- 主检出与旧树（`studio-visual-A`）仍占 43xx 固定口：过渡期互撞维持现状（ADR-0049 §2.4-3），本树端口已错开，不用担心本树自己撞。
- `perf:measure` 若 B-01/B-02/B-04 仍测不出（依赖的真实数据面不全），按「不可测 + 原因」登记，不要为了勾选框编数字。
- `docs/dev/hosting-exits.md` 的步骤要经得起照做：写完自己按步骤走一遍 zip 出口。
- 修改删除流会波及既有页面测试的文本查询；改文案同步 `messages.ts` 中英双份再改测试。

## 6. 待主会话复核的点

- Studio「导出 zip」按钮的 ADR-0050 是否开、路由形态是否按方案手记走。
- 叙事页 `<h1>` 的落点（模板层 vs 运行时）看执行者选型理由后追认。
- G-12 复测若三项仍不可测，勾选框是否可带条件勾（勾 + 注记）。
- 五缺口的模板层手法（G-8 标题块、h1）是否形成「新模板开发必读」的补充说明落点。
- 基线重制量（detail 面 × 九套）是否在视觉预算内。

## 7. 交付

- 分支 `feat/wave11-deploy`，至少 6 笔提交（S0～S6 各一）；每笔提交说明写验证命令与真实结果。
- 交付物：卸载器 .nsh + `release-acceptance.md` 人工项；mock 通路删除 + perf 复测记录 + 勾选框；焦点恢复实现与测试；B2 五缺口销项（含两份手记追记）；`docs/dev/hosting-exits.md`；ADR-0050 方案手记（若走）。
- 报告 `docs/records/2026-10-26-wave3-report.md` 与工作树手记（边界阻断 / 待拍板项按 `AGENTS.md` §8）。
- 汇总给主会话：提交列表、每片门禁真实数字、perf 复测数字、基线重制清单、销项对照表、未验证项、待复核项、建议下一步。
