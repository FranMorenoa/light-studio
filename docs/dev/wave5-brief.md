---
status: active
---

# Wave 5 单树任务书：发布链路、模板换版、页面模块编排、e2e 扩容

> 这份文件是**一个智能体在一个工作树里连续工作到天亮**的完整任务书。它不替代 `AGENTS.md`，只把这一轮的范围、顺序、验收和已知坑写死。冲突时按 `AGENTS.md` → 契约 → 本文件处理。

## 1. 使命

把 Studio 从「能编、能预览」推进到「能发布、能换版式、能编排页面」，并把 e2e 从 2 条扩到 10 条。

当前缺口：

- **发布**：`psb publish` 仍是 `not-implemented` 占位（`packages/skill-cli/src/commands/publish.ts`）；Studio 没有发布入口，预览页只能构建到 `.preview/`，产品闭环停在「看得见、发不出去」。
- **模板换版**：`checkSwapCompatibility`（`packages/templates/src/swap.ts`）已实现，但没有命令、没有 Studio 路由、没有界面。
- **页面模块编排**：`Page.modules` 支持 `catalog` / `section` / `gallery` 三类（`core-schema/src/page.ts:38`），页面编辑页只改标题/简介/导航/撤下，模块只能原样保留。
- **e2e**：`tests/e2e/studio-smoke.spec.ts` 只有 2 条（打开工作台、构建预览）。

四块都要落地，顺序见 §4。**发布链路是主轴**：S1 不通，S2/S3 没有东西可接。

## 2. 工作树与基线

| 项 | 值 |
| --- | --- |
| 仓库 | `E:\project\code\photography-site-builder` |
| 工作树 | `E:\project\code\Photography\studio-w5-publish` |
| 分支 | `feat/w5-publish` |
| 基线 | 本文件提交（`main` 上的最新提交） |
| 只改 | 本工作树内文件；**不动 `main`** |

开工第一步（在工作树里）：

```bash
pnpm install --frozen-lockfile
pnpm check        # 基线必须全绿，记下文件数/用例数
```

## 3. 硬规则

1. **不改 `status: frozen` 的 `docs/specs/*.md`**。`skill-commands.md` §5.4 与 `build-output.md` §10 已经把发布语义写死，按契约实现；确实要改先写 ADR（`docs/adr/0027-wave5-publish.md`），拿不准就在日志里记「待拍板」。
2. **不 push、不 merge、不 rebase `main`**。本轮只在自己的分支上提交。
3. **每完成一片，`pnpm check` 必须全绿才提交**；提交信息用英文关键字 + 中文摘要 + 中文正文（`-` 列改动/验证/风险）。别把两片混在一个提交里。
4. **不引新依赖**（除 `@psb/*` workspace 包）。确实需要先写 ADR 说明理由。
5. **读写一律走 `@psb/project-io`**（原子写、`.lock`、ULID），不要在 `apps/studio` 里手写 `fs.writeFile` 或自己生成 id。
6. **界面文案进 `apps/studio/src/ui/app/messages.ts` 的两张表**（`zhCNMessages` 与 `enMessages` 键集一致，en 不能有中文）——单测会咬住；新增键两边都加。
7. **同一件事只有一处权威**：字段看 `data-model.md`，路由看 `studio-http.md` §3，包边界看 `packages.md`，发布语义看 `build-output.md` §6/§9/§10。别在界面或服务里重写一遍规则。
8. **发现契约与实现不一致**：以契约为准改实现；契约本身错了写进 ADR + 日志「待拍板」，不要默默改契约。
9. **每片结束更新日志** `docs/records/2026-10-19-w5-log.md`（一段一片：做了什么、验证输出、偏差、待拍板）。
10. **不碰用户自己的进程**：4317 端口上是用户手动跑的 Studio（PID 可能变），不要 kill；e2e 用 4319/4320。

## 4. 切片与验收

### S1 `psb publish` 内核（先做，其他片都依赖）

契约：`docs/specs/skill-commands.md` §5.4、`docs/specs/build-output.md` §6/§9/§10。

必须做到：

- **强制重建**：publish 自己跑一次完整构建，不接受把 `.preview/` 改名转正（`build-output.md` §6）。
- **清单校验**：构建后逐条核对 `site-manifest.sourceFingerprints` 与工作区一致；不一致 → `errorKind: 'precondition'`、`reason: 'manifest-mismatch'`、退出码 2（这是拒绝，不是诊断）。
- **`--exclude kind:id`**：`kind` ∈ `page` / `work`；id 必须是 ULID 且存在，否则退出码 2；被排除的实体写进 `publish-record.json` 的 `blocking[].decision`（M07-R08 逐件留档），同时进 `excluded[]`。
- **发布级检查**：按 `checks.md` §3 跑发布级检查（CHK-06 全量哈希、CHK-07 关系、CHK-08 发布级升级），有阻塞结论 → 退出码 1，不写正式产物。
- **产物写入**：`dist/<locale>/` 原子替换、`dist/<locale>/publish-record.json`、`dist/.trash/` **只留最近 1 次**。
- **记录字段**严格按 `build-output.md` §10 的七个字段（`publishId` / `buildId` / `publishedAt` / `previousPublishId` / `manifestDigest` / `blocking[]` / `excluded[]`）。
- **退出码**：`0` 成功；`1` 有阻塞结论；`2` 清单不一致、`--exclude` 不合法、非项目；`3` 锁冲突；`4` 内部错误；`6` schema 过新。

验收：

- `packages/skill-cli` 单测覆盖：成功发布（首次 + 第二次推进 `previousPublishId`）、`manifest-mismatch`、`--exclude` 不存在的实体、有阻塞结论、`.trash` 只留一份、publish-record 字段齐全。
- 在 `tests/fixtures/typical` 的副本上跑通一次真实发布：`node` 调 CLI 入口或直接调 `runPublish`，断言 `dist/zh-CN/publish-record.json` 存在且字段对。

### S2 Studio 发布面（契约先行）

先在 `docs/architecture/studio-http.md` §3 补行（活文档，直接改），再实现：

- `POST /api/publish` —— body 可省略；回 `202 { taskId }`，进度复用 `task.progress` / `task.done`（SSE 事件形状见 §4）。**汇流注记（2026-10-19）**：原句写的 `{ allowPartial?: boolean }` 在冻结契约里没有对应物（`skill-commands.md` §5.4 的发布是强制重建、无部分产物），服务端只接受空 body；以契约为准，`ADR-0027` D-140 记录了这条偏差。
- `GET /api/publish-record` —— 回最近一次发布记录（形状 = `build-output.md` §10）；没有发布过给 `precondition` / `not-found`。
- 服务端内部调 S1 的发布内核（同进程 import），**不要**在 Studio 里复制一遍发布逻辑；错误映射按 §2 信封（`precondition` / `diagnostics` / `locked` / `readonly`）。

验收：`tests/unit/studio/server` 覆盖成功发布、无记录、锁冲突、阻塞结论四种映射；发布任务并发最多 1 个（第二个给 `precondition`）。

### S3 发布面板

新增 `apps/studio/src/ui/features/publish/**`，入口挂在预览页（或独立路由 `#/publish`，二选一，面板逻辑自洽即可）：

- 发布前状态：最近构建 id、发布级检查结论摘要、阻塞项列表（code + 目标，不拼句子）。
- 「发布」按钮 → 进度（`task.progress`）→ 结果显示 `publishId`、`buildId`、`previousPublishId`、被排除实体、阻塞决策。
- 失败态：`precondition`（清单不一致）、`locked`、`diagnostics` 各自可读提示；文案进 `messages.ts` 两张表。

验收：组件测试（`.test.tsx`）覆盖成功、阻塞、清单不一致三种展示；`pnpm typecheck` 与 `tests/unit/studio` 全绿。

### S4 模板换版

契约先行（`studio-http.md` §3 补两行），再实现：

- `GET /api/templates` —— 内置预设清单（`templateId`、`name`、`contractVersion`、`slots` 摘要）+ 当前 `project.site.preset`。
- `POST /api/template` —— `{ preset: string }`；加载当前与新模板 bundle，用 `checkSwapCompatibility(current, next, used)` 校验（`used` 从 `project.json` 页面 kind + 内容模块类型汇总）；通过则经 `project-io` 写 `project.json` 的 `site.preset`，回 `{ preset, warnings? }`；不通过回 `precondition` + 诊断数组。
- 界面：设置页加「版式」卡片，列出预设、当前值、兼容性提示；换版成功后提示「需要重新构建」；不自动构建。

验收：路由单测覆盖兼容/不兼容/未知 preset；组件测试覆盖选择与提示；`templates` 包已有测试不回归。

### S5 页面模块编排

范围限定（别扩成模块编辑器）：

- 页面编辑页展示 `modules` 列表，支持**上移 / 下移 / 删除**三类模块（`catalog` / `section` / `gallery`），并显示每项的关键字段（`title` / 条目数 / `source.kind`）。
- 保存仍然走 `POST /api/save`（`kind: 'page'`，patch 里带新的 `modules` 数组）；排序只改数组顺序，**不改模块内部字段**（gallery 的 source 选择器留给后续片）。
- 删除模块前给一次确认（`ConfirmDialog`）；保存后 `state` 重新拉取。

验收：组件测试覆盖上移/下移/删除/保存；服务端 patch 校验（`modules` 必须过 `PageSchema`）有单测。

### S6 e2e 扩到 10 条

现有 2 条（`tests/e2e/studio-smoke.spec.ts`）保留，新增到 **10 条**，优先覆盖本轮新面：

1. 打开工作台
2. 构建预览（已有）
3. 发布：构建 → 发布 → 面板出现 `publishId`
4. 发布后 `dist/<locale>/publish-record.json` 存在（通过预览静态路由或文件断言）
5. 模板换版：切 preset → 提示重建
6. 页面模块：上移/下移后保存并回显
7. 素材库过滤
8. 组照创建
9. 合集创建
10. 导入扫描 + 应用

约束：复用 `tests/e2e/prepare-project.mjs`（必须在 Playwright `webServer.command` 链里跑，否则 worker 求值会删掉 `.studio/session.json`）；端口 4319/4320；单条 ≤ 20s，全套 ≤ 3min。

### S7 收尾（时间不够就只做 ADR 与日志）

- `docs/adr/0027-wave5-publish.md`：本轮的判断与理由（发布面的落点、Studio 与内核的边界、换版与模块编排的范围裁剪、e2e 口径）。
- `docs/records/2026-10-19-w5-log.md` 与 `2026-10-19-w5-report.md`（报告写给主会话：交付面、验证数字、偏差、待拍板）。
- 不更新 `docs/ROADMAP.md` / `docs/ARCHITECTURE.md`（主会话汇流时统一写 Round 30）。

## 5. 已知坑（省时间的）

- `pnpm studio` 的相对 `--project` 按 `INIT_CWD` 解析；直接从 `apps/studio` 里跑 `node scripts/serve.mjs` 会把项目解析错。
- 端口 4317 被用户自己的进程占着，别 kill；e2e 用 4319（API）/ 4320（界面）。
- 构建 SSE 只发三帧（`queued` / `precheck` / `write`），发布进度不要另造一套事件形状。
- 诊断只发 `{code, params, target}`，界面按 `messages.ts` 查表；不要在服务端或面板里拼中文句子。
- `dist/.preview/` 是草稿，`dist/<locale>/` 才是正式产物；发布必须重建，不能改名。
- `.trash/` 用 `project-io` 的原子移动，失败要先回滚再报错，别留下半套产物。
- 工作树里跑 e2e 如果 Chromium 未装：`pnpm exec playwright install chromium`。

## 6. 时间与交付

- 建议节奏：S1 两小时、S2 一小时、S3 一小时、S4 一小时、S5 一小时、S6 一小时、S7 半小时；卡住先记日志跳过，不硬耗。
- 每片三段式提交：`feat: …` / `fix: …` / `test: …` 或合一；提交数 8–14 笔。
- 早上交付：工作树干净、`pnpm check` 绿、日志与报告齐、ADR-0027 成文。
