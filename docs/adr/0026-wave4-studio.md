# ADR-0026：Wave 4 单树——素材库、组照、合集树与页面编辑的判断记录

- 状态：已接受（D-129～D-135 为据 `docs/dev/wave4-brief.md` 授权的树内判断，待汇流复核）；§3 四项待拍板
- 日期：2026-10-19
- 决策者：Wave 4 单树智能体；§3 待拍板项待站长与主会话
- 关联：`docs/records/2026-10-19-w4-log.md`（逐片日志）、`docs/dev/wave4-brief.md`（任务书）

## 1. 背景

Wave 4 单树（`feat/w4-solo`）把 Studio 从「能导入、能编单张、能预览」推进到「能管理素材、能组照、能建合集树、能编辑页面」。契约面在开树前由 `7f2703e` 固定（`studio-http.md` §3 的六条 content 路由与 state 增补），五片（S1 服务端读写面 → S2 素材库 → S3 组照 → S4 合集树 → S5 页面编辑）各自 `pnpm check` 全绿后逐笔提交。

本文按任务书 S6-b 汇总本轮所有实现判断：已落地并有测试咬住的进 §2（D-129～D-135，编号接 `ADR-0025` 的 D-128）；涉及契约面、合流前悬置的四项单列 §3 待拍板——它们不占 D 编号，因为尚未拍板。

## 2. 决定（树内已落地）

### D-129 素材库只读：浏览与引用反查不写盘

素材库页不改 `assets.json`、不建作品：列表走 `/api/state` 的 `assets` 投影，详情与 usage 走 `GET /api/content/asset/:id`；导入与建作品归导入页与组照链路。素材标题落 `Asset.title`（导入时按文件名落下的唯一载体——原件导入后按内容寻址改名，原始文件名无处可查）。

**理由**：素材库的用户问题是「导入之后图在哪、被谁用了」，读路径独立成页才不会和导入队列、作品编辑互相牵动；写盘面留在各自链路，出问题时有明确的归属。

### D-130 组照成员顺序 = `members` 数组顺序，勾选顺序即成员顺序

`WorkSchema.series` 的 `members` 数组顺序就是展示顺序：素材库勾选顺序即 members 顺序，组照编辑的上移/下移只做相邻交换，保存经 `POST /api/save` 的补丁按顶层字段替换整条 `members`。移出封面成员时 `coverAssetId` 归 `null`（语义 = 跟随首张），界面永不发 cover ∉ members 的补丁（服务端 precondition 是最终权限）；`members.min(1)` 落在界面上为「剩一张禁移出」。

**理由**：顺序语义只有一处权威（数组下标），「跟随首张」给了无封面组照一个不需要额外字段的默认封面，补丁顶层替换与单图编辑共用同一套保存语义，不新造第三种写法。

### D-131 合集删除不级联：只删合集记录本身

删除合集只删 `collections.json` 里的一条：`workIds` 里的作品与页面引用一律不动；有子合集给 `precondition / has-children` 并回 `children`（界面把 id 翻成名称回显）；确认走两段式。「移到自己的子孙下」本轮按任务书口径只做界面拦截（候选排除自己与后代 + 容器 `canReparentTo` 兜底），服务端 save 不查跨条目约束——是否补服务端校验见 §3-3。

**理由**：级联删除在本地单用户工具里是高破坏低收益操作，误删一个合集不该带走作品与页面；「父必须先删光子」的强约束配 `children` 回显已足够把意图表达清楚。

### D-132 页面编辑只动 `title` / `intro` / `inNavigation` / `withdrawn` 四个 frontmatter 键

页面编辑不改页面 Markdown 正文：`body` 键的补丁特权契约只给 `kind='work'`（`studio-http.md` §3 注），冻结契约不动，故「简介」按 `intro`（`Localized<string>`，PageSchema 既有字段）实现，`intro` 整对象替换但保留读盘时的其它语言键；撤下只改 `withdrawn`，文件不删。

**理由**：契约没允许的字段不碰（任务书硬规则 8）；正文能否开放给 page 补丁是要改冻结契约的独立决定，见 §3-4，不把「顺手开放」混进本片。

### D-133 `CollectionSummary` 增 `workIds`：先改契约一行再实现

`studio-http.md` §3 的 state 行从五字段补成六字段（`{ id, parentId, name, order, memberCount, workIds }`）。该文档无 `status: frontmatter`（活文档），且其 §5 明文「新增路由/形状先改本文再写实现」；任务书 S4 要求「点节点显示该合集的 workIds 作品」，没有 `workIds` 拿不到成员。`docs/specs/*.md` 冻结集未动。

**理由**：按契约文档自身的流程补契约再实现，而不是在界面里私造第二种形状（同一件事只有一处权威，AGENTS §3.2）。

### D-134 删除失败信封的 `paths` / `children` 放顶层，`skill-cli` 的 `Failure` 类型不扩

`studio-http.md` §3 的两条 delete 行明文「仍被页面引用给 `precondition` 并回 `paths`」「有子合集给 `precondition` 并回 `children`」，实现把这两个机器字段放在失败信封顶层（`{ ok: false, errorKind: 'precondition', precondition: {...}, paths | children }`）；`skill-cli` 的 `Failure` 类型不动，服务端用本地 `BlockedDeleteFailure` 扩展，界面侧以 `ApiFailure.paths` / `ApiFailure.children` 镜像。

**理由**：契约是权威且已明文，实现照抄；类型面的统一是跨包决定，见 §3-1。

### D-135 界面组件测试沿用纯视图 `renderToStaticMarkup`，不引入 DOM 测试渲染器

任务书 §5.6 所说 `@testing-library/react` 在本树实际未安装（根与 `apps/studio` 均无该依赖，jsdom 同样不在），硬规则禁引新依赖；S2–S5 组件测试沿用本树既有惯例（`testing.ts` + `work-editor-page.test.tsx`）：纯视图用 `renderToStaticMarkup` 断言 props 可表达的全部状态，「改标题→保存→读回」等数据链路在与容器完全相同的 `StudioClient` 通道上断言（mock client），输入与点击等交互细节归 e2e（D-112）。

**理由**：测试基建是依赖白名单内的事，缺了就按既有惯例补覆盖率而不是破例加依赖；e2e 冒烟（本轮已加素材库用例）兜住真实交互。

## 3. 待拍板（合流前悬置的契约面问题）

以下四项均已按现状实现并有测试锁定当前行为，但都涉及跨包或冻结契约面，需站长拍板后才能固化：

1. **`paths` / `children` 信封顶层形状与 `skill-cli` `Failure` 类型的分叉**（D-134 的后续）
   - 选项 A：维持信封顶层，把这两个字段写进 `skill-cli` 的 `Failure` 类型与 `studio-http.md` §3 的信封描述，跨包统一（推荐：契约已明文，类型跟上即可）
   - 选项 B：把 `paths` / `children` 回收到 `precondition` 字段内（改契约 + 改实现 + 改测试，理由需另议）
2. **precondition 的 `reason` 词表固化**：本轮新增 `referenced` / `has-children` / `cover-not-in-members` 三个机器 token（kebab 风格对齐既有 `not-a-project` / `not-found` / `invalid-state`），界面按 token 翻译
   - 选项 A：词表固化进 `studio-http.md` §3（推荐：token 是界面翻译的 key，不写死会漂移）
   - 选项 B：只留实现约定，契约不写
3. **`POST /api/save` 的 collection 补丁加 `parentId` 跨条目校验**：当前服务端只做 schema 校验（`parentId` 指向不存在合集或自己后代都会被接受），环拦截只在界面
   - 选项 A：服务端加跨条目校验（存在性 + 不在自己子树内，违反给 precondition），与前端拦截互为兜底（推荐：本地 API 与界面不是唯一调用方）
   - 选项 B：树约束归界面，契约加注记说明服务端不查
4. **page 补丁是否开放 `body` 键**（D-132 的后续）：当前 page 补丁带 `body` 会被服务端静默丢弃
   - 选项 A：开放 body 给 `kind='page'`（与 work 同款特权）——需要改冻结契约 `studio-http.md` §3 注 + 服务端 `applyEntityPatch` + 测试
   - 选项 B：维持现状，页面正文编辑另走独立通道或后续片再议

## 4. 影响

- 门禁终态：`pnpm check` 97 文件 / 1080 通过 + 1 跳过（S5 后），`pnpm docs:check` 8 条规则通过；e2e 冒烟两条（原有作品链路 + 本轮新增素材库链路）。
- 已知边界：「组照 · N 张」与素材库 usage 标记为逐条 N 次轻量 GET（契约无批量通道，本地单用户可接受；批量口径可随 §3-1 一并议）；合集相邻交换是两条独立 save 补丁，无事务。
- mock 建了可变 works / collections / pages 存储，state 投影同源推导，组件测试在 mock client 上全链路往返。
- 合流时：D-129～D-135 需按 Wave 3 惯例（`98df4a8`）由主会话落进 `ARCHITECTURE.md` §2 决策表并补 §13 轮次记录；§3 四项拍板后各随其归属契约/类型面另开变更。
