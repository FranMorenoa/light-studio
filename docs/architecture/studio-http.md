# Studio 本机 HTTP 接口（阶段 2 第一波）

> 依据：`ARCHITECTURE.md` §11.1（四层边界）、§11.2（三条安全约定）、`docs/specs/skill-commands.md` §3（信封与退出码）。
> 本文只冻结**路径、方法、载荷形状、错误码与 SSE 事件**；业务语义仍在各契约里。B 树按本文实现服务，C 树按本文写 mock。

## 1. 地址与鉴权

- 只 bind `127.0.0.1`，端口由服务启动时选空闲端口；开发期 Vite 在 `4317`，把 `/api` 反代到服务端口。
- 启动时生成一次性 token，写入 `<项目>/.studio/session.json`（`{ token, pid, startedAt, port }`，`git` 忽略）。
- 每个请求必须带 `x-psb-token`；缺失/不符 → `401 { ok: false, errorKind: 'precondition', reason: 'token' }`。
- 校验 `Origin` 与 `Sec-Fetch-Site`：非同源 → `403 { ok: false, errorKind: 'precondition', reason: 'origin' }`。
- 写操作只接受 `POST` + `Content-Type: application/json`。
- **启动**：`pnpm studio --project <dir> [--port <n>]` 起服务（根脚本转发 `apps/studio` 的 `serve`；`scripts/serve.mjs` 用 Vite 的 SSR 加载器跑 `src/server/main.ts`，不引 `tsx` / `ts-node`、不加构建步骤，见 `ADR-0021` D-111）；界面另起 `pnpm --filter @psb/studio dev`（`4317`，`/api` 反代到服务端口）。相对 `--project` 按调用者目录解析（`INIT_CWD`）；启动前校验目标含 `project.json`，不满足直接退出 2，不建 `.studio/`、不监听端口（`ADR-0022` D-116）。
- 桌面壳（阶段 3）：`apps/desktop` 以子进程拉起同一个 `scripts/serve.mjs`（`ELECTRON_RUN_AS_NODE=1`，只传 `--project`，端口由内核选），读 `session.json` 并校验 `pid` 后经 preload 同步交给界面；窗口只加载 `http://127.0.0.1:<port>`（`ADR-0028` D-145 / D-147）。浏览器与 e2e 的启动方式不变。
- **生产模式（安装包，`ADR-0029`）**：壳起 `resources/kernel/server.mjs`（`ELECTRON_RUN_AS_NODE=1`，传 `--project` 与 `--ui-dir`），内核在**同一个** `127.0.0.1:<port>` 提供 `resources/ui` 的静态文件与 `index.html` 兜底；非 `/api/*` 的 GET 不再经过 Vite，`/api/*` 的鉴权与路由完全不变。生产界面没有 `VITE_STUDIO_PROJECT`，壳在开窗前调 `POST /api/open { root }`；预览 iframe 的 `x-psb-token` 由壳按 origin 只对 `http://127.0.0.1:<port>/api/preview/*` 注入。端口仍由内核 `listen(0)` 选，壳只读 `session.json`，不占 4317。
- 令牌怎么进界面：宿主（Electron 壳 / 开发工具）读 `session.json` 后写 `sessionStorage` 的 `psb.studio.token`；开发期 Vite 反代从同一个文件读端口与令牌，替 `/api/**` 补 `x-psb-token`——`/api/preview/...` 是 iframe 地址，浏览器不会给 iframe 请求加自定义头，预览只能靠反代补。健康载荷**不回传** token（它本身就要令牌才能访问）。

## 2. 信封

成功：`{ ok: true, value: <载荷> }`；失败：`{ ok: false, errorKind, diagnostics? }`。
`errorKind` 取值与 `skill-commands.md` §3.4 一致（`usage` / `precondition` / `schema` / `diagnostics` / `readonly` / `locked` / `env` / `internal` / `version`）。HTTP 状态码：业务失败统一 `200`（界面按 `errorKind` 分支），仅鉴权/路由错误用 `401/403/404`。

## 3. 路由

| 方法 | 路径 | 请求 | 成功载荷 |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | `{ version, appVersion, startedAt }` |
| `POST` | `/api/open` | `{ root: string }` | `{ root, project, counts: { pages, works, collections, assets } }` |
| `GET` | `/api/state` | — | `{ root, project, lock: LockSnapshot \| null, counts, works?: WorkSummary[], pages?: PageSummary[], assets?: AssetSummary[], collections?: CollectionSummary[], problems?: StateProblem[] }`（`StateProblem = { path, expected }`：坏内容文件被跳过时的提示，见 ADR-0023；`path` 相对项目根）（只读投影：`WorkSummary = { id, kind, title, badge }`，`badge` 第一波恒 `idle`；`PageSummary = { id, kind, title, intro, order, inNavigation, withdrawn }`（`intro` 是 `Localized<string>`，与 `title` 同为 PageSchema 值的原样投影——`title` 在 schema 里是纯字符串、`intro` 是本地化映射，界面列表取源语言那条显示）；`AssetSummary = { id, path, mime, width, height, sha256, title }`；`CollectionSummary = { id, parentId, name, order, memberCount, workIds }`，`workIds` 是合集内的作品引用（S4 合集树页点节点显示成员用，与 `collections.json` 同源只读投影）） |
| `POST` | `/api/save` | `{ kind: 'page' \| 'work' \| 'collection' \| 'project', id: string, patch: object }` | `{ savedAt, revision }` |
| `POST` | `/api/check` | `{ level: 'save' \| 'publish' }` | `{ report, conclusions }`（形状同 CLI 信封的 `value`） |
| `POST` | `/api/build` | `{ allowPartial?: boolean }` | `202 { taskId }`（进度走 SSE） |
| `POST` | `/api/publish` | `{}`（body 可省略；**不接受任何参数**） | `202 { taskId }`（进度走 SSE，事件形状同 build；服务端内部调 `runPublish`——**强制重建**并发布到 `dist/<locale>/`，`task.done` 的 `artifacts` 是各语言正式目录；发布不更新 `.preview/`，`task.done.ok` 时**不发** `preview.ready`。发布语义（含 `--exclude` 与逐件留档）以 `skill-commands.md` §5.4 为准，本路由不透传任何发布参数；同一时刻最多一个发布任务，发布已在跑时第二个请求给 `precondition` / `publish-in-progress`） |
| `GET` | `/api/publish-record` | —（query 一律忽略） | `PublishRecord`（形状 = `build-output.md` §10 的七个字段；按 `project.site.locales` 顺序取第一份存在的 `dist/<locale>/publish-record.json`——一次发布各语言记录的 `publishId` 相同，取哪份等价；没有发布过给 `precondition` / `not-found`） |
| `POST` | `/api/export` | `{}`（body 可省略；**不接受任何参数**，与 `/api/publish` 同款纪律） | `{ out, files, bytes }`（`out` 是导出 zip 的绝对路径，`files` 是打包条目数，`bytes` 是 zip 字节数；落 `<project>/exports/site-<时间戳>.zip`，重名加序号永不覆盖；不取 `.lock`，打包的是 `dist/` 产物快照；服务端调 skill-cli 的 `runExport`，与 `psb export` 共用同一实现，ADR-0050 / D-189。`dist/` 缺失给 `precondition` / `dist-missing`，盘写不了给 `env`；同步直回，不建任务流） |
| `GET` | `/api/preview/:locale/*` | — | 静态文件（`dist/.preview/<locale>/…`，只读） |
| `GET` | `/api/asset/:id/image` | query `width`：`480` \| `960` \| `1440` \| `2160`（默认 `480`；其它值给 `usage`） | 图片二进制（派生档为 `image/webp`，回原件时按 `Asset.mime`）。按 `content/assets.json` 的 id 找 `sha256`，读 `assets/public/<sha>/<w>.webp`；缺该档位时取不大于请求宽度的最大档，再缺回原件（`originalPath`）。响应头 `cache-control: private, max-age=86400, immutable` 与 `ETag`；`If-None-Match` 命中给 `304`。素材不在 `assets.json`、id 形状不合法或原件缺失给 `precondition` / `not-found`；不接受任何路径参数 |
| `GET` | `/api/import/thumb/:sha` | —（`sha` 必须是本次扫描会话里出现过的 64 位小写十六进制；不接受任何路径参数） | 图片二进制（`image/webp`，单档 128px；`cache-control: no-store`）。用 `@psb/media` 的 `renderVariants` 渲染到系统临时目录，读入内存后删临时文件；内存 LRU 上限 256 张。未扫描、重新扫描后未命中或 `sha` 形状不符给 `precondition` / `not-found` |
| `GET` | `/api/events` | — | `text/event-stream`（见 §4） |
| `POST` | `/api/import/scan` | `{ directory?: string }` | `{ directory, candidates: ImportCandidate[] }`（`ImportCandidate = { path, fileName, bytes, mime, width, height, sha256, duplicateOf }`；`duplicateOf` 是已存在 Asset 的 id，无重复为 `null`；只读，不写盘） |
| `POST` | `/api/import/apply` | `{ directory, files: string[], createWorks: boolean }` | `{ imported: ImportedAsset[], skipped: { path, reason }[] }`（`ImportedAsset = { assetId, sha256, originalPath, workId }`，`workId` 在 `createWorks=false` 时为 `null`；复制原件、写 `content/assets.json`、可选建单图作品） |
| `GET` | `/api/content/work/:id` | — | `{ id, frontmatter, body }`（`frontmatter` 是 `Work` 去掉正文的字段，`body` 是 `.md` 的正文；找不到给 `precondition` / `not-found`） |
| `GET` | `/api/timeline` | —（query 一律忽略） | `{ commits: { id, summary, author, date }[] }`（git-service 的只读 `gitLog`，固定最近 30 条、空仓为 `[]`；**不写 Git、不做回滚**；git 不可用给 `env`） |
| `GET` | `/api/content/asset/:id` | — | `{ id, path, mime, width, height, sha256, usage }`（`usage = { singleWorkId: string \| null, seriesWorkIds: string[] }`，由 `works` 反向查：单图看 `assetId`、组照看 `members` 含该 id；素材不在 `assets.json` 给 `not-found`） |
| `GET` | `/api/library` | —（query 可选：`?kind=image\|video` 按 `mime` 前缀过滤，`?q=` 按标题与路径末段文件名大小写不敏感匹配，均在服务端过滤） | `{ assets: LibraryAsset[], series: SeriesSummary[] }`（`LibraryAsset = AssetSummary` 加 `usage: { singleWorkId: string \| null, seriesWorkIds: string[] }`，`usage` 与 `/api/content/asset/:id` 是同一处实现；`series` 是组照作品（`kind='series'`）的 `{ id, memberCount }`，`memberCount` = `members.length`，供作品列表的「组照 · N 张」一次取齐） |
| `POST` | `/api/content/work` | `{ kind: 'single', assetId }` 或 `{ kind: 'series', members: string[], coverAssetId?: string \| null }` | `{ id }`（服务端生成 ULID 与 `createdAt`，`title` 取素材文件名或「未命名组照」、`text` 空、`customFields: []`；`series` 的 `coverAssetId` 必须属于 `members`；写 `content/works/<id>.md` 走 `.lock`，**不自动提交 Git**；被引用不存在的 asset 给 `precondition`） |
| `POST` | `/api/content/work/:id/delete` | `{ confirm: true }` | `{ id, trashPath, detached }`（删除 = 只把 `content/works/<id>.md` 移入项目根 `.trash/`（ADR-0038 回收区；D-180 实现、载荷收编 ADR-0044）；素材、其它组照与页面引用一律不动；仍被页面引用给 `precondition` 并回 `paths`；`trashPath` 是回收区落点，`detached` 记一并解除的引用——所属合集 id） |
| `GET` | `/api/content/page/:id` | — | `{ id, frontmatter, body }`（形状同 `work` 那条；找不到给 `precondition` / `not-found`） |
| `POST` | `/api/content/collection` | `{ name, parentId?: string \| null }` | `{ id }`（服务端生成 ULID、`order` 取同级最大值 +1、`workIds: []`；`parentId` 不存在给 `precondition`） |
| `POST` | `/api/content/collection/:id/delete` | `{ confirm: true }` | `{ id, trashPath, detached }`（删除 = 该条从 `collections.json` 移除、单实体快照落项目根 `.trash/`（D-180 实现、载荷收编 ADR-0044）；有子合集给 `precondition` 并回 `children`；`trashPath` 是回收区快照落点，`detached` 记脱管成员 id，`workIds` 里的作品原地不动） |
| `POST` | `/api/content/page/:id/delete` | `{ confirm: true }` | `{ id, trashPath, detached }`（删除 = 把 `content/pages/<id>.md` 移入项目根 `.trash/`（ADR-0038 回收区；走 `project-io` 的 `movePageToTrash`，与 CLI 同一写路径，ADR-0043 / D-182）；指向该页的导航条目同步移除（I-10），牵连清单（导航槽位、子页）记入 `detached`；`project.addresses` 条目保留；没有「被引用先拒绝」前置（catalog 失效目标交既有检查在下次 `check` 报告）；**首页（`kind: 'home'`）禁止删除**：给 `precondition` / `home-protected`（ADR-0044 / D-183；界面首页同样不提供删除入口并保留兜底拦截）；找不到给 `precondition` / `not-found`，盘面或 `project.json` 读不了写不动、回收区清单损坏给 `env`） |
| `GET` | `/api/templates` | —（query 一律忽略） | `{ presets: { templateId, name: Localized, contractVersion, slots: { name, accepts }[], source: 'builtin' \| 'project' }[], current: string }`（**全部有效**的内置与项目模板合并清单：同 id 项目模板覆盖内置（`source: 'project'`），逐目录按 `template-contract.md` §11 校验，加载失败的目录跳过——缺失由 CHK-10 在检查里报，清单路由不拦。兼容性语义归 `template-contract.md` §10，本路由只列清单；ADR-0031 / D-163） |
| `POST` | `/api/templates/duplicate` | `{ from: string, to: string }`（两者匹配 `[a-z0-9-]+`） | `{ templateId, source: 'project', shadowsBuiltin }`（把**内置**模板整目录复制成 `<project>/templates/<to>`；`from` 只认内置、必须是内置根内的真实目录（不跟随符号链接）；`to` 与现有内置同名时允许（`shadowsBuiltin: true`，运行时用户目录整目录覆盖内置），项目里已存在同 id 目录 → `precondition` / `target-not-empty`；取 `.lock`，临时目录 + `loadTemplate` 校验 + 原子 `rename`，失败清理临时目录；源不存在 → `precondition` / `not-found`，校验失败 → `precondition` / `invalid-state` + 顶层 `diagnostics`。不从项目模板复制、不从任意目录导入；ADR-0031 / D-163） |
| `POST` | `/api/template` | `{ preset: string }`（匹配 `[a-z0-9-]+`） | `{ preset }`（换版式：服务端加载当前与新模板 bundle，用 `templates` 的 `checkSwapCompatibility(current, next, used)` 校验，`used` 从项目页面 kind 与内容模块类型汇总；通过则经 `.lock` 原子写 `project.json` 的 `site.preset`。**不自动构建**——换版后由用户决定何时重建。未知 preset → `precondition` / `not-found` + 顶层 `diagnostics`（模板加载诊断原样）；不兼容 → `precondition` / `incompatible` + `diagnostics`；当前模板本身加载失败 → `precondition` / `invalid-state` + `diagnostics`） |

`POST /api/save` 的 `patch` 对 `kind='work'` 与 `kind='page'` 都额外允许一个 `body: string` 键：`body` 写正文，其余键按顶层字段替换——正文不是 frontmatter 字段，不能混进 `Write` 之外的缓存。（`kind='page'` 的 `body` 特权由 ADR-0026 §3 第 4 项于 2026-10-19 拍板开放。）

## 4. SSE 事件

每条 `data:` 是一个 JSON，`event:` 按类型；客户端按 `type` 字段也能分辨。

| type | 载荷 | 何时 |
| --- | --- | --- |
| `task.progress` | `{ taskId, phase: string, done: number, total: number }` | 构建/检查的阶段性进度 |
| `task.done` | `{ taskId, ok: boolean, artifacts?: string[], errorKind?: string }` | 任务结束 |
| `preview.ready` | `{ buildId, locales: string[] }` | `dist/.preview/` 更新完成，界面可换 `?v=` 刷新 iframe |
| `file.changed` | `{ path: string }` | 外部编辑器改了项目文件（防抖后发） |

## 5. 约定

- 预览路由是**只读**的，不允许写；`dist/.preview/` 由构建写入。
- 图片通道（`/api/asset/:id/image` 与 `/api/import/thumb/:sha`）也是**只读**的：只认 `assets.json` 的 id 与扫描会话的 sha，不接受路径；令牌仍走 `x-psb-token`，界面用 `apps/studio/src/ui/data/images.ts` 取 Blob 后转 object URL，不把令牌放进 URL。
- `POST /api/save` 必须走项目 `.lock`（一次命令一把锁，ADR-0019 / D-091）。
- 不许在服务层拼诊断文案：界面拿 `{ code, params }`，翻译在 `apps/studio`。
- 新增路由必须先改本文，再写实现——否则 C 树的 mock 会与 B 树漂移。
