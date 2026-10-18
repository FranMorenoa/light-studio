# ADR-0022：阶段 2 第二波——导入与作品编辑两树汇流

- 状态：已接受
- 日期：2026-10-18
- 决策者：站长（用户）、主会话

## 1. 背景

阶段 2 第二波（`docs/dev/studio-wave-plan.md` §8）按 feature 目录切两棵树：A 树落 `features/import`（素材扫描与导入队列、`/api/import/scan`、`/api/import/apply`）与 `features/work-editor` 的编辑器接入；B 树落作品编辑页（frontmatter 表单、正文编辑、保存与诊断、导航修改）。共享面（`studio-http.md` 路由表、规则表与 `/api/save` 的 body 语义）由主会话在开树前一次提交 `7f22629` 固定。

两棵树各自 5 个提交完工（A：`aaff74f`，22 条新测试；B：`50b2437`，23 条新测试），主会话按 A → B 顺序 `--no-ff` 汇流。汇流时发现两类偏差需要留档：同类载荷在服务层出现两种形状（作品详情 `content` vs `{id, frontmatter, body}`，保存结果多带 `path`），以及测试/依赖边界第一次出现 `.tsx` 与 `@psb/media`。

## 2. 决定

### D-113 作品详情与保存结果以冻结契约为准，不保留树内自创形状

`studio-http.md` §3 的 `GET /api/content/work/:id` 返回 `{ id, frontmatter, body }`，`POST /api/save` 返回 `{ savedAt, revision }`。A 树按提示词示例先实现了 `{ content: {...}, body, path }` 与多带 `path` 的保存回执；汇流时统一到契约：

- 读到的载荷直接给 `frontmatter`，不再套 `content`；`id` 与 `path` 分开给（`path` 只在 404 说明里出现）；
- `not-found` 的 `reason` 带作品 id，便于界面定位；
- `path` 不进成功回执——它是服务端内部路径，界面拿不到才安全。

**理由**：同一件事只有一处权威（AGENTS §3.2）。树的提示词是任务说明，不是契约；两者冲突时改代码不改契约，且不把树的写法留成第二种形状。

### D-114 `.tsx` 测试纳入门禁：vitest include + 两份 tsconfig

界面组件测试第一次用 `.tsx`（`tests/unit/studio/**/*.test.tsx`）。决定：

- 根 `vitest.config.ts` 的 `include` 加 `tests/**/*.test.tsx`；
- 根 `tsconfig.json` 与 `apps/studio/tsconfig.json` 的 `include` 同步加 `.tsx` 测试，组件测试使用 `@testing-library/react`（devDependency）；
- `jsx` 与 DOM lib 已在脚手架固定，不因新测试再改编译选项。

### D-115 Studio 允许依赖 `@psb/media`，仍不得依赖 `@psb/site-runtime`

导入队列要判定图片/视频与体积，才能把 `mime`、`duplicateOf` 报给界面。决定 `apps/studio/package.json` 增 `@psb/media`（`workspace:*`），导入一律裸包名；`site-runtime` 仍不在 Studio 依赖里（F2 不放宽），需要模板能力时走 compose 层。

### D-116 `pnpm studio` 的相对 `--project` 按调用者目录解析，启动前校验项目根

`pnpm --filter` 会把脚本 cwd 换成 `apps/studio`，`resolve('--project')` 会把项目建到 `apps/studio/tests/.tmp` 这类位置。决定：

- `apps/studio/scripts/serve.mjs` 以 `INIT_CWD`（pnpm 注入的调用者目录）为基准解析相对路径，缺省 `.`；
- `startStudio` 启动前用 `@psb/project-io` 的 `isProjectRoot` 校验，缺 `project.json` 直接报错退出（`exit 2`），此时不建 `.studio/`、不监听端口。

**理由**：错路径最坏的结果不是启动失败，而是在错位置留下一份看似正常的 `.studio/session.json` 与空目录，下一次排查会被它带偏。

### D-117 坏内容文件的容错本轮不修，界面可修

某作品 `frontmatter` 不合法时 `/api/state` 整体 `internal` 失败（B 树实测），总览页打不开，但作品编辑页仍能打开并修正该文件。决定本轮不改 state 的读法：**一个坏文件不应让总览挂掉**是正确方向，但它要改 `project-io` 的读层与诊断出口，单独一片做；在 `docs/dev/studio-wave-plan.md` 记入后续片，不塞进本轮。

### D-118 `.avif` 暂不支持，导入以现有 `Asset.mime` 白名单为准

导入界面按用户提示词先用了 `.avif`，但 `data-model.md` 的 `Asset.mime` 枚举没有 avif。决定不改数据模型：`.avif` 不进导入白名单，界面按现有枚举给文案；视频只记 `kind: 'video'`，封面与时长留后续片。

### D-119 新增界面文案先写 zh，统一双语留 i18n 轮

导入与编辑两棵树按各自理解写了中文文案，个别处夹了英文占位。决定不在本轮引入第二套文案机制：新增文案只用 zh，`App` 的 locale 切换暂不覆盖这些页；i18n 轮统一抽表时一次补齐双语。这与 `ARCHITECTURE.md` §6「文案按 code 查表」不冲突——规则诊断仍只发 code。

## 3. 影响

- `apps/studio` 依赖从 4 个内核包变为 5 个（+`@psb/media`）；F2 门禁不变。
- 门禁覆盖 `.tsx` 测试；`pnpm check` 84 个文件、950 条通过 + 1 跳过。
- `studio-http.md` 的 `/api/content/work/:id` 与 `/api/save` 回执形状被代码与测试同时锁住，第三棵树不会再自创。
- 两个后续片已记入 `studio-wave-plan.md`：坏文件容错、i18n 双语文案。
