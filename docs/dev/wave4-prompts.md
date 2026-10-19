# Wave 4 两棵树的任务书（素材与组照 / 合集与页面）

> 用法：把「树 A」「树 B」两节分别整段贴给两个独立会话（工作目录、分支各自不同）。两棵树都基于同一个基线提交，互不等待；合并顺序 A → B。
> 基线：`main` 上含 `studio-http.md` 五条新路由与本文件的那笔提交（开树时 `git log -1 --oneline` 记下来写进手记）。
> 这两份任务书是**任务说明**，不是契约；路由与字段以 `docs/architecture/studio-http.md` §3 与 `docs/specs/data-model.md` 为准，冲突时按契约。

## 共用硬规则（两份任务书都适用）

1. 只改自己列出的写范围；共享面（`router.ts` / `StudioApp.tsx` / `messages.ts` / `routes.ts` / `client.ts` / `state.ts`）只做**最小增量**，每处改完在提交信息里点名。
2. 不改任何 `status: frozen` 的 `docs/**`；不改根配置、`.github/`、`pnpm-lock.yaml`（除非任务书包里已声明的新依赖，本波没有）。
3. 每个切片 `pnpm check` 全绿才提交；提交信息三段式（改动/验证/风险），中文正文。
4. 一轮结束前把「边界阻断 + 待拍板」写进 `docs/records/2026-10-19-w4-<A|B>-工作树手记.md` 并提交；不写等于主会话汇流时重推一遍。
5. 不 merge、不 push、不动 `main`。
6. 遇到契约没写清的判断：先按「长期最优」做，再在手记里记成待拍板，不要停下来等。

---

## 树 A：素材与组照（`features/library`）

**工作树**：`E:\project\code\Photography\studio-w4-library-A`
**分支**：`feat/w4-a-library`
**目标**：让「素材库」与「组照」真正可用——用户能看到所有照片、知道每张被谁用、能给照片建/撤单图身份、能把选中的照片建成组照并调整成员与封面。

**先读**（按序，读完再动手）：
1. `AGENTS.md` §1–§8。
2. `docs/architecture/studio-http.md` §3：`GET /api/content/asset/:id`、`POST /api/content/work`、`POST /api/content/work/:id/delete`、`/api/state` 的 `assets` / `collections` 投影。
3. `docs/specs/data-model.md` §5（Asset）与 §6.1（Work，`single` / `series` 判别联合、`coverAssetId` 语义、I-05/I-06/I-08）。
4. `docs/specs/project-layout.md` 的 `content/works/<id>.md` 与 `content/assets.json` 两节。
5. 现有实现：`apps/studio/src/server/{state,content,import,routes}.ts`、`apps/studio/src/ui/features/work-editor/**`、`apps/studio/src/ui/data/{client,mock,mapping,types}.ts`、`apps/studio/src/ui/app/{router,messages,StudioApp}.tsx`。

**写范围**：
- 新增 `apps/studio/src/server/library.ts`（读 `assets.json`、`GET /api/content/asset/:id` 的 usage 反查、`POST /api/content/work` 的建单图/建组照、`POST /api/content/work/:id/delete`）。
- 新增 `apps/studio/src/ui/features/library/**`（素材库页、照片详情、选择栏、组照编辑页 `#/works/<seriesId>` 的 series 分支）。
- 新增 `tests/unit/studio/server/library.test.ts`、`tests/unit/studio/ui/library-page.test.tsx`、`tests/unit/studio/ui/series-editor.test.tsx`。
- 共享面最小增量：`routes.ts` 三个 `case`；`state.ts` 的 `/api/state` 加 `assets` 与 `collections` 只读投影；`client.ts`/`mock.ts` 对应方法；`router.ts` 加 `library` 入口与 `ROUTE_ORDER`；`StudioApp.tsx` 一个分支；`messages.ts` 一段文案（zh-CN 与 en 两张表都要加，S4 之后两表同构是硬约束）。
- 手记：`docs/records/2026-10-19-w4-a-工作树手记.md`。

**不要做**：不改 `packages/**`（`media` 的判定直接用现成导出）；不做导入（已有）；不做合集树与发布；不给照片加新字段（`Asset` schema 冻结）；不自动提交 Git，不自动分配地址（D-128 已定「导入即发布」是待拍板项，不要替产品决定）。

**验收（逐条自测并写进手记）**：
1. 素材库页列出 `typical` 夹具的 11 张照片：缩略图（用 `originalPath` 经 `/api/preview` 之外的新只读路径或直接 `<img src>` 指本机文件——若浏览器拿不到，就用占位块 + 文件名，不引新依赖）、未使用标记、重复标记（同 `sha256` 多 id）。
2. 点一张照片进详情：显示 `usage.singleWorkId` 与 `usage.seriesWorkIds`；未使用显示「未使用」。
3. 「建单图作品」：调用 `POST /api/content/work {kind:'single',assetId}`，成功后作品列表多一条、素材详情的 usage 立即反映；「撤销单图身份」调 delete，作品消失、素材还在。
4. 勾选 ≥2 张 →「建组照」：`POST /api/content/work {kind:'series',members}` 成功，跳到 `#/works/<id>` 的组照编辑页。
5. 组照编辑页：成员排序（上移/下移或拖拽二选一，不引新依赖就用按钮）、设封面（`coverAssetId` 必须是成员，I-06）、移出成员（`members` 至少 1，I-08 一图组照给警示但不拦保存）、解散（confirm 后 `POST .../delete`，素材不动）。
6. 保存一律走既有 `POST /api/save`（`kind:'work'`，patch 只带变化的键），保存后 `revision` 递增、`.lock` 语义不变。
7. 新增单测 ≥18 条（server ≥10、UI ≥8），`pnpm check` 全绿；`pnpm test:e2e` 现有冒烟不受影响（不必新增 e2e）。
8. 手记写清：契约没覆盖的 1–3 处判断（例如「建组照后是否自动选中首张为封面」）、发现的越界点、建议主会话汇流时怎么裁。

**提交切片**（3–6 笔）：① server `library.ts` + 单测；② 素材库页与路由/文案；③ 组照编辑页；④ 共享面接线与手记。

---

## 树 B：合集与页面（`features/collections`）

**工作树**：`E:\project\code\Photography\studio-w4-collections-B`
**分支**：`feat/w4-b-collections`
**目标**：让「合集树」与「页面编辑」可用——建/改名/删除合集（先安置子合集）、把作品放进合集、页面列表能新建页面、页面能改标题/简介/导航/撤下。

**先读**：
1. `AGENTS.md` §1–§8。
2. `docs/architecture/studio-http.md` §3：`GET /api/content/page/:id`、`POST /api/content/collection`、`POST /api/content/collection/:id/delete`、`/api/state` 的 `collections` 投影、`POST /api/save` 的 `kind:'page'|'collection'`。
3. `docs/specs/data-model.md` §6.2（Collection：`parentId`/`order`/`workIds`，无 path/slug）、§6.3（Page：`kind`/`title`/`intro`/`navigation`/`withdrawn` 等，以文件为准）。
4. `docs/specs/project-layout.md` 的 `content/collections.json` 与 `content/pages/<id>.md`。
5. 现有实现：`apps/studio/src/server/{state,content,routes}.ts`、`apps/studio/src/ui/routes/PagesPage.tsx`、`apps/studio/src/ui/data/**`、`apps/studio/src/ui/app/**`。

**写范围**：
- 新增 `apps/studio/src/server/collections.ts`（建/删/更新合集，写 `content/collections.json` 走 `.lock`；删前查子合集）、`apps/studio/src/server/pages.ts`（读单页）。
- 新增 `apps/studio/src/ui/features/collections/**`（合集树页、合集编辑、加入/移出作品）、`apps/studio/src/ui/features/page-editor/**`（页面编辑页 `#/pages/<id>`：标题、简介、导航开关、撤下开关）。
- 新增 `tests/unit/studio/server/{collections,pages}.test.ts`、`tests/unit/studio/ui/{collections-page,page-editor}.test.tsx`。
- 共享面最小增量：`routes.ts` 三个 `case`；`state.ts` 的 `collections` 投影；`client.ts`/`mock.ts`；`router.ts` 加 `collections` 入口与 `#/pages/<id>` 解析（`RouteId` 加 `pages` 详情分支）；`StudioApp.tsx` 两个分支；`messages.ts` 两表各一段。
- 手记：`docs/records/2026-10-19-w4-b-工作树手记.md`。

**不要做**：不做页面模块编排（`Page.modules[]` 的增删排序留 Wave 5）；不做发布；不改 `packages/**`；不改冻结契约；不自动建页面（M05-R02：合集没有建页按钮）。

**验收**：
1. 合集树页：`typical` 夹具的 2 个合集按 `parentId` 正确嵌套、按 `order` 排序；每行显示成员数。
2. 新建合集（可指定父合集）：`POST /api/content/collection` 成功、树刷新、`order` 为同级最大值 +1。
3. 改名/换父级：走 `POST /api/save {kind:'collection'}`，保存后树更新；换父级造成环给 `precondition`（在 server 里拦，不靠界面）。
4. 删除：有子合集时 `precondition` 并列出 `children`；无子合集才允许删；`workIds` 里的作品不动。
5. 合集编辑：勾选作品加入/移出（写 `workIds`，不改作品文件）。
6. 页面列表每行可点进 `#/pages/<id>`：读 `GET /api/content/page/:id`，改标题/简介/`navigation`/`withdrawn` 保存（`POST /api/save`，保存后 `revision` 递增）；撤下开关旁必须写清「撤下不删产物，生成说明页」（data-model §6.3 的语义）。
7. 新增单测 ≥18 条，`pnpm check` 全绿；现有 e2e 冒烟不受影响。
8. 手记写清 1–3 处待拍板（例如页面 `order` 与合集 `order` 是否共用一个排序域、新建页面的默认 `kind`）。

**提交切片**（3–6 笔）：① server 合集模块 + 单测；② 合集树页与路由/文案；③ 页面读接口与编辑页；④ 共享面接线与手记。

---

## 汇流检查单（主会话用，不贴给树）

1. 先合 A（`--no-ff`），跑 `pnpm check`；再让 B `git merge main` 后合 B，冲突只在共享面，按「两边都要」解。
2. 契约对齐：A 的建作品/删作品回执、B 的集合建/删回执逐字段对 `studio-http.md`；界面里的示例形状一律以契约为准。
3. 跑 `pnpm check`、`docs:check`、`test:e2e`；`docs/README.md` 索引重生成。
4. 补 `ADR-0026`（素材与组照 UI 的裁定，D-129 起）与 `Round 27`；更新 `ROADMAP.md` §2/§4.4。
5. 删两棵树与分支，清空目录；写 `docs/records/2026-10-19-w4-integration.md`。
