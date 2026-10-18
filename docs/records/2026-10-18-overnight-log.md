# 夜间推进日志（2026-10-18 → 2026-10-19）

工作树：`E:\project\code\Photography\studio-w3-overnight`，分支 `feat/w3-overnight`，基线 `e4be442`。
任务书：`docs/dev/overnight-brief.md`。以下按时间顺序记每片的动机、改了什么、怎么验证、留了什么。

## S1 e2e 冒烟编排（提交 2612f71）

**动机**：阶段 2 至今没有一条自动化的端到端冒烟，预览 iframe 是否真的出 HTML 只能人工看。

**改了什么**：
- `tests/e2e/prepare-project.mjs`：把 `tests/fixtures/typical` 复制到 `tests/.tmp/studio-e2e`，清掉旧 `.studio/`，供 e2e 用。
- `playwright.config.ts`：`webServer` 数组起两个进程——先 `prepare-project`，再 `serve.mjs --project … --port 4319`；就绪探针用 `/api/health`。端口口径校正（2026-10-19，以现码为准）：API 固定 4319（`playwright.config.ts:26`），界面 dev 用 4320 避开开发机默认占用的 4317（:27-28），`baseURL` 指向界面 4320（:29、:40）；本段初稿误写「`baseURL` 与第二个 `webServer` 指向 4319」。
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

## S5 `assetFiles` 接线（提交 3265304；2026-10-18 夜落红测 → 2026-10-19 修绿）

**动机**：阶段 1 转来的唯一遗留（D-094）——导入链路不生成派生图，构建清单里 `assets[].files` 恒为空。按任务书「先证明再优化」：第一轮先把两条真实断言写出来跑红，失败输出即链路断点的工作单；后续按断点逐处修产品代码，不绕。

**改了什么**：
- `apps/studio/src/server/import.ts`：`apply` 复制原件后当场 `writePublicVariants` 渲染派生图，落 `assets/public/<sha256>/<w>.webp|avif`；派生元数据不进 `assets.json`（`ADR-0025` / D-126，构建侧 `loadAssetFiles` 读盘装配）。
- `packages/core-schema/src/artifacts.ts`：`AssetArtifact.files` 升序校验由严格 `<` 改非严格 `<=`——`build-output.md` §7 每档固定 webp+avif 双格式，同 `w` 双文件是契约要求的常态，严格升序会把契约自己要求的形状判非法（未修前任何导入素材的构建都回 `internal`，探针实测 ZodError「files 必须按 w 升序」）。
- `packages/skill-cli/src/commands/build.ts`：`copyAssets` 源回查键由「宽度」改「宽度+格式」——同宽 webp/avif 在只按宽度的 Map 里后写覆盖先写，dist 的 avif 产物装进 webp 字节（独立评审发现；stash 对照实证：撤修复即红，恢复即绿）。
- 测试：`import.test.ts` 快乐路径断言派生图盘上存在（`assets/public/<sha256>/8.webp|.avif`、`12.webp|.avif` 非空）；`build.test.ts` 新增「导入 → `/api/save` 补地址发布 → 构建 → SseReader 等 task.done → 用本次 buildId 的清单按 assetId 断言 2 档、D-099 产物路径、产物字节 sha256 与清单 `files[].sha256` 一致」；`helpers.ts` 增 `makePng`（含 filter 字节修正的可解码最小 PNG 工厂）/`apiBytes`（二进制响应读取）；`tests/unit/core-schema/artifacts.test.ts` 排序用例改「同 w 双格式合法、乱序仍拒」。
- 文档：新建 `docs/adr/0025-asset-variants-at-import.md`（D-126 派生图导入时生成不进 assets.json；D-127 失败按 env 上报且 HTTP 200 非 500、已落地原件保留；D-128 依赖 D-099 同一路径口径）；`ARCHITECTURE.md` §2 加 D-126/D-128、§13 加 Round 26；`ROADMAP.md` §2 同步 D-094 已落地。后续补丁提交：`3ca17c4`（chore：eslint/.prettierignore 忽略 `.zcode` 运行时产物，否则 `pnpm check` 在 lint/format 两段必挂）、`1aac7a7`（docs：补交晨报快照）。

**验证**：
- 目标测试 `pnpm exec vitest run tests/unit/studio/server`：Test Files 9 passed (9) / Tests 68 passed (68)。
- `pnpm check` 全链：Test Files 88 passed (88) / Tests 966 passed | 1 skipped (967)。
- `pnpm docs:check` 8 条规则全绿；e2e 1 passed (6.0s)。
- `copyAssets` 修复做 stash 红绿对照：撤修复即红（`AssertionError: 产物字节应与清单 sha256 一致：assets/…-8.avif`），恢复即绿——证明新断言有鉴别力。
- 独立评审核实两条核心断言为真断言（非恒真）：`files.length===2` 由 planVariants 档位推导（8px 原宽只出一档 × webp+avif）；清单侧按 D-099 断产物路径并用 taskId 过滤等本次完成、buildId 钉死 SSE 帧，读到旧产物会响亮失败。

**遗留**：
- **派生失败路径无单测**（简报硬规则 5 的已知缺口）：`writePublicVariants` 失败走 ioFailure（`errorKind: 'env'`），经 `sendEnvelope` 以 HTTP 200 信封返回、`assets.json` 不追加、原件保留——评审已核实任务书「失败回 500」的前提不成立（`studio-http.md` §3「业务失败统一 200」，实现是对的），但「200+env + 原件保留」整条路径没有自动化覆盖；建议补法：预置让 `renderVariants` 失败的输入，断言 200+env、`assets.json` 未追加、`assets/originals/<sha256>.<ext>` 仍在。
- **「导入即发布」待拍板**：导入的单图作品不自动分配地址，不进引用闭包就不出现在 manifest.assets；测试里用 `/api/save` 补地址代表真实发布动作，产品语义是否要「导入即分配地址」由主会话裁（ADR-0025 待拍板项）。
- **文档同步尾巴**：`ARCHITECTURE.md` §2 的 D-094 行（:147）仍写「`assetFiles` 阶段 1 未接」，与同表新增的 D-126（已接）并存，汇流时应改为已接口径；§2 还缺 D-120～D-125 六行（S3/S4 只写了 ADR 没进表）。`ROADMAP.md` §2 已同步，§4 的 4.3.2 段与 §5 结论仍按「未接」描述（P4 写范围段标「留档备查」属历史记录可不动）。
- **化妆级**：`playwright.config.ts:14` 文件头注释仍写「界面 dev（Vite，4317）」，实际 `UI_PORT = 4320`（:27-28）；e2e 的照片目录（`import-photos*`、`build-import-photos`）跑完不删，靠 freshDir 同名覆盖，仅残留于已忽略的 `tests/.tmp`。
- 评审确认项（备考，均已解决）：`import.ts` 幻影 ADR-0025 引用已在 3265304 修正为 D-094 + `project-layout.md` §5 并补写 ADR；core-schema 放宽与 D-099 路径断言均符合冻结契约（`build-output.md` :122「按 w 升序」非严格 + §7 每档双格式）；测试不污染仓库（全部写入被忽略的 `tests/.tmp/studio-server`，跑完 `git status --porcelain` 与跑前一致）。

## S6 只读时间线（提交 8b591ab；2026-10-19 01:49 完成）

**动机**：任务书 S6（可选片）——Studio 界面能看项目最近 30 条提交；只读，不写 Git、不回滚。`git-service` 的 `gitLog`（`commands.ts:206`，`git log --max-count`，空仓返回空数组）已是只读日志接口且在 `index.ts:39` 导出，**不需要**在包内补新函数。

**改了什么**：
- `apps/studio/package.json` + `pnpm-lock.yaml`：新增 workspace 依赖 `@psb/git-service`。边界依据 `packages.md` §3 分层表（:106 `apps/studio` 允许 L0–L9；`git-service` 是 L2，:98），属允许集合；`packages.md` 的边界表一行没动。没有引任何白名单外第三方依赖。
- `apps/studio/src/server/state.ts`：`TIMELINE_LIMIT = 30` 常量 + `StudioService.timeline()`——只调 `gitLog(root, { limit: 30 })`，不写 Git；`GitServiceError`（git 没装/不是仓库）按 `env` 落信封，不炸服务。
- `apps/studio/src/server/routes.ts`：`GET /api/timeline` 走 `respondRead`（GET 专用门，POST 即 404）；不读任何 query，行为不随参数变。
- `docs/architecture/studio-http.md` §3：补路由表一行（活文档，非冻结；按 §5「新增路由必须先改本文」）。
- 界面：`ui/data/types.ts` 加 `TimelineCommitView` / `TimelinePayload` 镜像；`client.ts` 的 `StudioClient` 加 `timeline()`（http 实现）；`mock.ts` 加两条样例提交；`StudioApp` 随快照一起拉 timeline 并传给 `ProjectOverviewPage`；概览页新增「最近提交」区块（加载/失败/空仓/列表四态，哈希截短 7 位、时间取 ISO 前 16 位不做时区换算）；文案进 `messages.ts` zh-CN/en 双表各 4 键（`timeline.heading/loading/empty/loadFailed`），无硬编码文案。
- 测试：`tests/unit/studio/server/timeline.test.ts`（新，9 条）——mock `git-service` 的相对源路径（tests/ 下解析不了 `@psb/` 包名，该路径与 `state.ts` 的 `@psb/git-service` 解析到同一绝对模块）；断言恒以 `{ limit: 30 }` 调 `gitLog`、query 改变不了调用、30 条新→旧原样透传、空仓空数组、gitLog 抛错回 `200 { errorKind: 'env' }`、请求前后项目目录逐字节一致 + `gitAdd`/`gitCommit`/`gitInit` 零调用（只读语义）、无 token/错 token 401 且不触 gitLog、POST 404、未打开项目 `precondition`。

**验证**：
- 任务书指定自查 `pnpm exec vitest run tests/unit/studio/server`：Test Files 10 passed (10) / Tests 77 passed (77)。
- `pnpm check` 全链（typecheck + eslint + deps:check + format:check + test）：Test Files 89 passed (89) / Tests 975 passed | 1 skipped (976)；新增 `apps/studio → @psb/git-service` 边过 dependency-cruiser。
- e2e `pnpm test:e2e`（Playwright，API 4319 / UI 4320，未碰被占用的 4317）：1 passed (5.2s)。
- `pnpm docs:check` 8 条规则全绿。

**遗留 / 待拍板**：
- 简报 S6（`docs/dev/overnight-brief.md:56`）的「结论是否过期」提示未做（结论与提交的新旧对比）——超出本片任务书口径（列表 + 30 条上限 + 双语 + 测试）；要做得先定「结论过期」的判定基准，`packages.md:303` 明确过期判断（`isConclusionFresh`，ADR-0019 / D-088）归 `skill-cli`，界面侧拿不到；延后处理与包边界一致，**待拍板**。
- （评审非阻塞意见，已复核）`apps/studio/src/ui/data/mock.ts:190` 起的 mock `timeline()` 返回两条固定假数据，但 `tests/unit/studio/ui/mock-client.test.ts` 对它零断言（`grep -c timeline` 该文件 0 命中；只测 state/save/runCheck/probePreview/health/open），`messages.test.ts` 的 en 壳渲染也只见 loading 态（Promise 在静态渲染后才 resolve）——载荷形状从未被测到。契约风险低（`TimelinePayload` 类型 + 服务端信封已测），建议后续补一条 mock 断言。
- （评审非阻塞意见，复核**与现码不符**）评审称「Settings 页保存走 `saveProject`，其成功路径不调 `fetchSnapshot`，时间线短暂滞后」——复核 `StudioApp.tsx:166-175`：`saveProject` 成功分支实际调用 `fetchSnapshot()`（:173，timeline 拉取在 fetchSnapshot 内 :81），时间线随设置页保存一起刷新，不存在该滞后场景；此条按误报记档备考。
- mock 客户端的样例提交文案（「保存『潮汐之间』的封面」等）是假数据，正式数据由服务端 `gitLog` 给出；mock 形状与契约一致。
- 时间展示取作者时间（`%aI`）前 16 位（`YYYY-MM-DD HH:mm`），不做本地时区换算——摄影用户看到的即提交者本地时间；要不要本地化格式化留给后续 i18n 片。
