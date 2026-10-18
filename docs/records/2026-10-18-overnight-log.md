# 夜间推进日志（2026-10-18 → 2026-10-19）

工作树：`E:\project\code\Photography\studio-w3-overnight`，分支 `feat/w3-overnight`，基线 `e4be442`。
任务书：`docs/dev/overnight-brief.md`。以下按时间顺序记每片的动机、改了什么、怎么验证、留了什么。

## S1 e2e 冒烟编排（提交 2612f71）

**动机**：阶段 2 至今没有一条自动化的端到端冒烟，预览 iframe 是否真的出 HTML 只能人工看。

**改了什么**：
- `tests/e2e/prepare-project.mjs`：把 `tests/fixtures/typical` 复制到 `tests/.tmp/studio-e2e`，清掉旧 `.studio/`，供 e2e 用。
- `playwright.config.ts`：`webServer` 数组起两个进程——先 `prepare-project`，再 `serve.mjs --project … --port 4319`；就绪探针用 `/api/health`；`baseURL` 与第二个 `webServer` 指向 4319。
- `tests/e2e/studio-smoke.spec.ts`：起浏览器 → 读 `.studio/session.json` 的 token 注入 `sessionStorage` → 断言导航、5 条作品、构建后预览 iframe 的 `title`。

**踩坑（重要）**：Playwright 的 config 会在 worker 里再求值一次，`prepare-project` 不能写在 config 顶层——否则第二个 worker 复制时会删掉正在用的 `.studio/session.json`，服务端 token 与浏览器不一致，全 401。结论：**准备工作挂进 webServer 的 command 链**。

**验证**：`pnpm exec playwright test` 1 passed；`pnpm check` 84 文件 950 通过 + 1 跳过（当时基座）。

**遗留**：`apps/studio/scripts/serve.mjs` 启动前不校验项目根（`studio-http.md` §1 只写「起服务」），错路径会留下 `.studio/`；已记入晨报待拍板。

## S2 预览收口（提交 1f371c1）

**动机**：构建结束后界面不自动刷新预览；进度只有 `task.done` 一帧，用户不知道卡在哪。

**改了什么**：
- `apps/studio/src/ui/data/build-events.ts`（新）：`BuildViewState = idle | running(phase, done, total) | done(buildId) | failed(errorKind)`；`reduceBuildEvent` 把 SSE 的 `task.progress` / `task.done` / `preview.ready` 折进状态机，`preview.ready` 带 `buildId` 时置「可刷新」。
- `StudioApp`：构建按钮接状态机，进度条读 `done/total`；`preview.ready` 到达后给 iframe 的 `src` 追加 `?v=<buildId>`（不整页重载）。
- `messages.ts`：构建三帧与失败的中英文案。
- 测试：`tests/unit/studio/ui/build-events.test.ts`（4 条：三帧进度、`preview.ready` 才落 `done` 与 `buildId`、失败保留 `errorKind`、旧事件不回退）。

**验证**：`pnpm check` 86 文件 958 通过 + 1 跳过。

**遗留**：进度条只有三帧（`queued` / `precheck` / `write`），逐语言进度沿用 D-110，不接 `compose` 钩子。

## S3 坏文件容错（本片）

**动机**：一个作品 frontmatter 写坏，`/api/state` 整体 `internal`，总览页打不开——这是 ADR-0022 / D-117 记下的后续片。

**改了什么**：
- `packages/skill-cli/src/project.ts`：新增 `loadContentTolerant`（坏条目跳过 + 记 `SchemaIssue`），并把 `loadLayers` 拆成 `loadLayersTolerant`（新）+ `loadLayers`（严格包装，`issues` 非空即 `schemaError`）。`check` / `build` 仍走严格版，语义不变。
- `packages/skill-cli/src/index.ts`：导出 `loadLayersTolerant` 与 `SchemaIssue` 类型。
- `apps/studio/src/server/state.ts`：`state()` 改用容错读，载荷加 `problems: { path, expected }[]`（`path` 取 `issue.sourceFile`，相对项目根）；`/api/open` 不变。
- `apps/studio/src/ui`：`StatePayload.problems` 进 `mapping.toProblems`，总览页顶部提示条（`messages.problemsBanner`，zh/en 都有）；编辑页无需改——`content.ts` 本就不按 `WorkSchema` 校验，字段级坏文件可打开修。
- `docs/adr/0023-tolerant-state-reads.md`（新，D-120～D-122，取代 D-117）；`docs/architecture/studio-http.md` §3 的 `state` 载荷补 `problems?`。
- 测试：`tests/unit/studio/server/tolerant-state.test.ts`——一个坏文件（`title: 42`）+ 四个好文件，断言计数 4、列表 4 条、`problems` 1 条带路径，且坏文件仍可经内容路由打开。

**验证**：`pnpm check` 87 文件 960 通过 + 1 跳过；`prettier --check` 绿。

**边界**：YAML 级坏（连映射都解析不出）仍拒——这种文件编辑页帮不上，界面给路径让用户用外部编辑器改。README/契约里「坏文件容错」从此不再是待办。

## S4 界面双语文案（本片）

**动机**：界面文案分三处落（壳的 zh 单表、编辑页的 zh/en 双表、各页内联中文），`?lang=en` 无从生效；D-119 留的 i18n 轮。

**改了什么**：
- `apps/studio/src/ui/app/messages.ts`：`zhCNMessages` + `enMessages` 两张同构表（各 110 个叶子键），`UiMessages` 由 zh 表推形状、en 用 `satisfies` 咬住；`messages` 改为按 `activeLang` 读时转发的 Proxy，缺键回退 zh-CN 且 dev 下告警；`errorKindLabels` 同样双语；新增 `setUiLanguage` / `uiLanguage` / `resolveUiLanguage`。
- `apps/studio/src/ui/bootstrap.tsx`：挂载前按 `window.location.search` 的 `?lang=en` 定一次语言（整页重载才变，不做运行时切换）；`vite-env.d.ts` 登记 `import.meta.env.DEV`。
- `WorkEditorPage`：缺省 `lang` 从写死 `zh-CN` 改为 `uiLanguage()`，编辑页跟随界面语言；`workEditorMessages` 形状不同，保留独立双表（ADR-0024 / D-125）。
- `tests/unit/studio/ui/messages.test.ts`（新）：键路径相等、en 无中文、`resolveUiLanguage` 四组输入、切换后读值、en 渲染壳无 CJK。
- `docs/adr/0024-studio-ui-i18n.md`（新，D-123～D-125）。

**验证**：`pnpm check` 88 文件 965 通过 + 1 跳过；prettier/eslint 绿。

**边界**：`<html lang>` 没同步（宿主页仍 zh-CN）；诊断文案（`@psb/i18n`）不在本片；语言菜单不做。
