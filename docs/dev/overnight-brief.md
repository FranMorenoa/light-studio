# 夜间推进简报（Wave 3）

> 这份文件是给「一个人连续跑一晚」的智能体的任务书。读完它、`docs/AGENTS` 与 `docs/roadmap` 指定材料后直接开工；不要在群里等人回话。
> 工作目录：`E:\project\code\Photography\studio-w3-overnight`（工作树）；分支：`feat/w3-overnight`；基线：`f7ed27b`（main 上含本简报）。
> 主线仓库 `E:\project\code\photography-site-builder` 的 `main` 今晚**不要动**：所有提交留在本工作树的分支上。

## 0. 你是谁来着

你是阶段 2（Studio 界面）第三波的实施者。前两波已经把：`ui-kit` 15 组件、`apps/studio` 的本机服务（9 路由 + SSE）、三栏界面壳与五个入口、素材导入（scan/apply）、作品编辑（content/save）跑到绿。现在缺的是「能当产品用」的那一层：预览能真的看、坏文件不炸、双语、以及 stage 1 带过来的 `assetFiles` 欠账（D-094）。

## 1. 硬规则（违反即返工）

1. **只改本工作树**；不 push、不 merge 到 `main`、不 `rebase`、不删工作树。
2. **不改 `docs/specs/*` 冻结正文**。发现契约与实现冲突：写进 `docs/records/2026-10-18-overnight-log.md` 的「待拍板」段，继续做下一片，不要停下来等。
3. **不加白名单外依赖**（`docs/dev/toolchain.md` §4.2）；要加先写进日志并跳过该做法。
4. **每个切片结束必须**：`pnpm check` 全绿 + `pnpm docs:check` 全绿（改了 docs 时）→ 三段式中文提交 → 在日志里追加一行进度。绿不了就回退该切片，别带着红进下一片。
5. **写完即测**：每个行为都要有单测或 e2e；不许「先写着，测试明天补」。
6. **不写用户看的半成品文案**：界面新增文案先 zh，i18n 切片统一抽表；规则诊断仍只发 code。
7. 时间预算：每片 ≤ 90 分钟；到 06:30 无论到哪，停下写晨报。

## 2. 切片顺序（做完一片再做下一片）

### S1 e2e 冒烟编排 + 第一条 Playwright（约 60–90 分钟）

- 目标：`pnpm test:e2e` 真跑一条 Studio 冒烟，而不是 `--pass-with-no-tests`。
- 做法：`playwright.config.ts` 用 `webServer` 数组起两个进程：① `node apps/studio/scripts/serve.mjs --project <临时项目副本> --port <固定>`；② `pnpm --filter @psb/studio dev`（4317，反代已自动读 `.studio/session.json` 补 token）。测试前把 `tests/fixtures/typical` 拷到 `tests/.tmp/e2e-studio-<rand>` 并 `git init`；测试里用 `addInitScript` 往 `sessionStorage` 写 `psb.studio.token`（值从 `.studio/session.json` 读）。
- 断言：打开 4317 → 左侧导航可见 → 作品列表有 5 条 → 预览页 iframe 的 `src` 命中 `/api/preview/zh-CN/` 且 iframe 内 `document.title` 非空。
- 验收：`pnpm test:e2e` 通过；`pnpm check` 不因新增 e2e 文件变慢（e2e 不进 check）；日志记下耗时。

### S2 预览收口（约 60 分钟）

- `PreviewPage` 在 `preview.ready` 后自动刷新 iframe（`?v=<buildId>`），构建失败/过期时给出可读状态；`/api/build` 的三帧进度（`queued`/`precheck`/`write`）接到界面上。
- 单测覆盖状态机（loading/ready/失败）；e2e 若稳定可加一条「改标题保存 → 预览标题变化」。

### S3 坏文件容错（约 90 分钟）

- 目标：单个 `content/works/<id>.md` frontmatter 损坏时，`GET /api/state` 仍返回项目总览，坏条目以一条 `schema` 诊断（带 `path`）出现在 `diagnostics`，界面列表标注「需修复」，编辑页可打开修。
- 改 `packages/project-io` 的读层：读作品/页面时逐文件收集解析错误，不整体抛；`apps/studio/src/server/state.ts` 聚合为诊断；补契约测试（坏一件、其余正常）。
- 若动到冻结契约（如 `data-model` 的失败语义），按规则 2 记待拍板并改用「诊断 + 可打开」的最小实现。
- 验收：单测覆盖「一个坏文件 + 四个好文件」；`pnpm check` 绿。

### S4 i18n 双语文案（约 90 分钟）

- 把 `apps/studio/src/ui/app/messages.ts` 与各页面内联文案抽成 `{ zh-CN, en }` 两表，`StudioApp` 按 `project.site.sourceLocale`/`locales` 或 URL 参数选择；缺键回退 zh-CN 并在控制台（仅 dev）提示。
- 不改 `packages/*` 文案（i18n 包归阶段 1）；只做 Studio 界面层。
- 验收：单测断言两表键集相等；`renderToStaticMarkup` 用 en 渲染壳与列表不出现中文；日志记键数。

### S5 `assetFiles` 接线（D-094，约 60 分钟）

- 导入时用 `media` 生成/登记派生图元数据（`AssetVariantFile[]` 形状按 `data-model.md` / `build-output.md` §3.2），写进 `content/assets.json` 或旁路索引；`compose`/`skill-cli` 构建时把 `assetFiles` 传给 manifest 的 `AssetArtifact.files`。
- 若契约没有派生图清单的落点：最小实现为「导入写 `assets/public/<sha>/<w>.webp` 并把 `(assetId,w,path,sha256)` 记到 `content/assets.json` 的预留字段」，同时记待拍板（`data-model` 需增字段）。
- 验收：`typical` 夹具导入后 `pnpm check` 绿；`apps/studio` 的导入测试断言 files 非空；构建出的 `dist` manifest 里 `assets[].files` 有值。

### S6 时间线（可选，若 04:30 前完成 S1–S5）

- 只读 Git 时间线页：`git-service` 的 `gitLog` 接 `/api/state` 旁的只读路由 `GET /api/timeline`，界面出最近 30 条与「结论是否过期」提示。不写 Git、不做回滚。

## 3. 日志与晨报

- 每片完成/放弃都在 `docs/records/2026-10-18-overnight-log.md` 追加：`时间 | 片 | 结果 | 提交 | 证据（命令+数字）`，末尾维护「待拍板」清单。
- 06:30 前写 `docs/records/2026-10-18-overnight-report.md`：完成了哪几片、`pnpm check` 数字、e2e 结果、没做完的原因、需要主会话拍板的条目、以及「下一个人从哪开始」。
- 晨报里必须有一条**真命令输出**（粘贴 `Test Files / Tests` 与 e2e 结果），不接受只写「全绿」。

## 4. 允许的自主范围

- 技术实现细节（命名、拆文件、状态机、测试写法）自己定，选长期最优。
- 产品取舍（文案、交互、字段增删、新依赖）不自己拍：写进日志「待拍板」，用最小可用实现兜住，继续下一片。
- 每片绿了才提交；提交信息三段式：`<类型>: <中文摘要>` + 改了什么 / 怎么验证 / 风险。

## 5. 晨间交接（主会话会做）

1. 读 `docs/records/2026-10-18-overnight-report.md`。
2. 在工作树跑 `pnpm check` + `pnpm test:e2e` + `pnpm docs:check`。
3. 按日志逐片验收；通过的 `--no-ff` 并入 `main`，不通过的退回或挂账。
4. 工作树与分支在确认并入后删除。
