# ADR-0026：Wave 4 单树——素材库、组照、合集树与页面编辑的判断记录

- 状态：已接受（D-129～D-135 为据 `docs/dev/wave4-brief.md` 授权的树内判断，待汇流复核）；§3 八项待拍板已于 2026-10-19 由站长逐项定夺并当日落地（D-136）
- 日期：2026-10-19
- 决策者：Wave 4 单树智能体；§3 拍板项由站长定夺
- 关联：`docs/records/2026-10-19-w4-log.md`（逐片日志与拍板落地记录）、`docs/dev/wave4-brief.md`（任务书）

## 1. 背景

Wave 4 单树（`feat/w4-solo`）把 Studio 从「能导入、能编单张、能预览」推进到「能管理素材、能组照、能建合集树、能编辑页面」。契约面在开树前由 `7f2703e` 固定（`studio-http.md` §3 的六条 content 路由与 state 增补），五片（S1 服务端读写面 → S2 素材库 → S3 组照 → S4 合集树 → S5 页面编辑）各自 `pnpm check` 全绿后逐笔提交。

本文按任务书 S6-b 汇总本轮所有实现判断：七条主判断占 D 编号进 §2 前半（D-129～D-135，编号接 `ADR-0025` 的 D-128），其余树内实现判断逐条收录进 §2 后半（不占 D 编号）；涉及契约面或已实现行为取舍的悬置点单列 §3 待拍板——它们不占 D 编号，因为尚未拍板。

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

**理由**：按契约文档自身的流程补契约再实现，而不是在界面里私造第二种形状（同一件事只有一处权威，AGENTS §3.2）。本 ADR 即该增补的追认记录（S4 日志待拍板第 2 条）；增补只动了 `studio-http.md` §3 state 行一处，未触碰 `docs/specs/*.md` 冻结集。

### D-134 删除失败信封的 `paths` / `children` 放顶层，`skill-cli` 的 `Failure` 类型不扩

`studio-http.md` §3 的两条 delete 行明文「仍被页面引用给 `precondition` 并回 `paths`」「有子合集给 `precondition` 并回 `children`」，实现把这两个机器字段放在失败信封顶层（`{ ok: false, errorKind: 'precondition', precondition: {...}, paths | children }`）；`skill-cli` 的 `Failure` 类型不动，服务端用本地 `BlockedDeleteFailure` 扩展，界面侧以 `ApiFailure.paths` / `ApiFailure.children` 镜像。

**理由**：契约是权威且已明文，实现照抄；类型面的统一是跨包决定，见 §3-1。

### D-135 界面组件测试沿用纯视图 `renderToStaticMarkup`，不引入 DOM 测试渲染器

任务书 §5.6 所说 `@testing-library/react` 在本树实际未安装（根与 `apps/studio` 均无该依赖，jsdom 同样不在），硬规则禁引新依赖；S2–S5 组件测试沿用本树既有惯例（`testing.ts` + `work-editor-page.test.tsx`）：纯视图用 `renderToStaticMarkup` 断言 props 可表达的全部状态，「改标题→保存→读回」等数据链路在与容器完全相同的 `StudioClient` 通道上断言（mock client），输入与点击等交互细节归 e2e（D-112）。

**理由**：测试基建是依赖白名单内的事，缺了就按既有惯例补覆盖率而不是破例加依赖；e2e 冒烟（本轮已加素材库用例）兜住真实交互。

### D-136 Wave 4 八项待拍板落地：page 补丁的 `body` 特权、collection 换父服务端校验与 `/api/library` 聚合路由

站长于 2026-10-19 对 §3 八项逐一拍板（逐项结论见 §3），本条记录四处契约/代码落地的口径：

1. **page 补丁开放 `body` 键**（§3 第 4 项选 A）：`studio-http.md` §3 注改为「`kind='work'` 与 `kind='page'` 都额外允许 `body: string`」，服务端 `applyEntityPatch` 对两种 kind 同款摘 `body`（不给就是正文原样保留），页面编辑器加正文 Markdown 编辑区、随同一笔 `POST /api/save` 提交。该文件无 `status: frontmatter` 且 §5 明文先改本文再实现，本次改动由拍板记录背书；`docs/specs/*.md` 冻结集仍未动。
2. **collection 换父加服务端跨条目校验**（§3 第 3 项选 A）：`POST /api/save` 的 collection 补丁在锁内校验 `parentId`——指向不存在的合集给 precondition `invalid-parent`，指向自己或自己的后代给 precondition `parent-cycle`（沿用信封惯例：业务失败 HTTP 200）；形状校验仍归 `CollectionSchema`（非 ULID 的字符串走 `schema` 失败，跨条目校验不抢形状的活）。界面侧拦截（D-131）保留不动，两者互为兜底——本地 API 与界面不是唯一调用方。
3. **新增 `GET /api/library` 聚合路由**（§3 第 5 项选 B）：契约 §3 加行，载荷 `{ assets: LibraryAsset[], series: SeriesSummary[] }`——`LibraryAsset = AssetSummary` 加 `usage`（与 `/api/content/asset/:id` 共用同一处 works 反向查询实现，不造第二套），`SeriesSummary = { id, memberCount }`（组照作品的 `members` 长度）；支持 `?kind=image|video`（mime 前缀）与 `?q=`（标题 + 路径末段文件名，大小写不敏感）服务端过滤。素材库页「被引用」标记改一次 GET 拿全量，作品列表「组照 · N 张」的成员数同源——§3 第 6 项（`WorkSummary` 是否带 `memberCount`）因此按同一路由解决，不给 `WorkSummary` 加字段。
4. **`PageSummary` 增 `intro` 字段**（§3 第 7 项选 A）：state 投影把 PageSchema 的 `intro`（`Localized<string>`）原样带出——与 `title` 同为「schema 值原样投影」（`title` 在 schema 里本就是纯字符串、`intro` 是本地化映射，契约按实情描述）；页面列表按源语言那条显示简介摘要，取值与页面编辑器同一条逻辑。

**理由**：四项都动契约或既有行为面，值得一条 D 编号记「拍板 → 落地」的整体口径；`studio-http.md` §3 的三处增补（state 行 `intro`、新路由行、`body` 注改写）与实现同笔提交，避免契约与实现漂移。

### 其余树内实现判断（逐条收录，不占 D 编号）

以下七条是逐片日志（`docs/records/2026-10-19-w4-log.md`）里已落地、体量不足一条 D 编号的判断，收录于此以免合流时重推：

1. **导入口径维持**：本轮不改变「导入不发布、用户分配地址后进闭包」的既有口径（`ADR-0025` 待拍板项的维持面）——素材库只读（D-129）、建组照只写 `content/works/<id>.md`，均不写 `project.addresses`、不进引用闭包与 manifest。
2. **页面引用作品的判定通道唯一**：删除与引用判定只认模块 `source.mode === 'fixed'` 的 `workIds`（`data-model.md` §6.3），follow 模式跟合集不算引用；删除合集后产生的失效引用交由检查器 `work.missing` / `collection.*` 兜住，界面与服务端不另造第二套引用扫描。
3. **新建组照的服务端缺省**：`sceneNotes` 落 `{}`（`SeriesWork` schema 必填、契约行未提但数据模型要求）；`coverAssetId` 缺省落 `null`（跟随首张，M04-R02），封面不变量的界面侧保证见 D-130。
4. **素材详情侧栏的失败分支按 `errorKind` 文案展示**，未逐 `reason` 定制（`reason` 词表固化见 §3-2）。
5. **`library` 在导航中的位置（现插在「导入」与「页面」之间）与命名（素材库 / Library）**为纯界面排序，汇流时可一句话调整，不构成约束。
6. **程序化跳转只有两处**（建组成功 → 组照编辑、解散成功 → 作品列表），由 `StudioApp` 改 hash 实现（SSR / 单测无 `window` 时跳过），页面容器收 `onOpenWork` / `onDissolved` 回调以便测试注入；页面容器自身不碰 `window`。
7. **合集成员编辑（把作品加进 / 移出合集）本树未做**：任务书 S4 未列，树页只读展示 `workIds`；后续要走只需 `save` 补丁 `{ workIds }`，与 I-11（删除前安置 follow 引用）的关系需另定。

## 3. 拍板（2026-10-19 站长逐项定夺，当日落地）

以下八项原为合流前悬置点（均按现状实现并有测试锁定），2026-10-19 由站长逐项拍板；涉代码与契约的三项半落进 D-136，其余为追认/记录：

1. **`paths` / `children` 信封顶层形状与 `skill-cli` `Failure` 类型的分叉**（D-134 的后续）→ **追认现状**：两个机器字段留在失败信封顶层，`skill-cli` 的 `Failure` 类型不扩，studio 本地 `BlockedDeleteFailure` 扩展与界面侧 `ApiFailure.paths` / `ApiFailure.children` 镜像维持；跨包类型统一待后续真有第三方消费方时再议。
2. **precondition 的 `reason` 词表固化** → **固化**（词表见本节末尾小节；token 是界面翻译的 key，不写死会漂移）。
3. **`POST /api/save` 的 collection 补丁加 `parentId` 跨条目校验** → **选 A：服务端加校验**（`invalid-parent` / `parent-cycle`，见 D-136 第 2 条），与界面拦截互为兜底。
4. **page 补丁是否开放 `body` 键**（D-132 的后续）→ **选 A：开放**（与 work 同款特权，见 D-136 第 1 条）。
5. **素材库批量 usage 通道** → **选 B：新增 `/api/library` 聚合路由**（见 D-136 第 3 条；S1 原口径「任务书提过该路由但未交付」的偏差就此关闭）。
6. **「组照 · N 张」成员数口径** → **不加 `WorkSummary` 字段，改从 `/api/library` 的 `series` 取**（见 D-136 第 3 条；比「`WorkSummary` 带 memberCount」少改一处 state 行，且与 usage 聚合同源）。
7. **`PageSummary` 是否带 `intro` 摘要** → **选 A：带 `intro` 字段**（`Localized<string>` 原样投影，见 D-136 第 4 条）。
8. **组照编辑页的标题编辑与「封面跟随首张」按钮** → **追认保留**：series 不再经过单图编辑页，标题输入是其唯一改名通道，与 `members` / `coverAssetId` 同一笔 `POST /api/save` 补丁；另带一句——分支上两笔过期「午间报告」提交（`4f70c47` 等）**保留不改写**：历史不是版本，产品事实只看项目文件与 Git 现状，重写已提交历史无收益、有风险。

### precondition `reason` 词表（2026-10-19 固化）

`precondition` 失败信封的 `reason` 是 kebab 风格机器 token（界面按 token 查表翻译，服务端不拼成品句子），固化词表如下：

| token | 语义 | 出处 |
| --- | --- | --- |
| `not-a-project` | 目标目录不是项目根（缺 `project.json` 等） | Wave 1 既有 |
| `invalid-state` | 实体文件/索引缺失或状态不满足保存前提 | Wave 2 既有 |
| `not-found` | 按 id 找不到 work / page / asset / collection | Wave 4 S1 新增 |
| `referenced` | 作品仍被页面引用（删除被拦，信封顶层回 `paths`） | Wave 4 S1 新增 |
| `has-children` | 合集仍有下级（删除被拦，信封顶层回 `children`） | Wave 4 S1 新增 |
| `cover-not-in-members` | 组照封面不在 members 里 | Wave 4 S1 新增 |
| `invalid-parent` | 换父时 `parentId` 指向不存在的合集 | 2026-10-19 拍板新增 |
| `parent-cycle` | 换父时 `parentId` 指向自己或自己的后代 | 2026-10-19 拍板新增 |
| `nav-slot-occupied` | 设导航槽时目标下标已有其他导航项，或该页已在导航中 | 2026-10-20 ADR-0037 §2.4 新增 |
| `home-protected` | 首页禁止删除 | ADR-0044 / D-183（2026-10-27 ADR-0056 回填入表，结清 ADR-0044 §2.2-2 遗留） |
| `duplicate-address` | 同语言地址已被其他实体占用（I-01） | 2026-10-27 ADR-0056 / D-195 新增 |
| `detail-preset-exists` | 已有 detail-preset 页面（I-09） | 2026-10-27 ADR-0056 / D-195 新增 |

新增 token 必须先进本表再实现（与 studio-http.md §5「先改本文再写实现」同款纪律）。

辨析（2026-10-27 ADR-0056 登记）：检查期诊断 code `address.duplicate`（`diagnostics.md` 既有，`/api/check` 报告对全量地址表的只读发现）与写路径 reason token `duplicate-address`（锁内对本次写请求的拒绝原因）不是一回事，不得互换。

### 追记（2026-10-20）：页面撤下保留说明页，与 ADR-0038 删除语义对齐

D-132「撤下只改 `withdrawn`，文件不删」的口径不变，此处补一句对齐：撤下（`withdrawn: true`）的页面**保留地址、保留文件、产物保留 `kind:'withdrawn'` 说明页**（`build-output.md` §9 既有机制，无去向按钮）；它与服务端的删除（`content work|collection delete` 移入项目根 `.trash/`，ADR-0038）是**两条路**——撤下的可恢复性靠 `withdrawn` 翻回（`content restore`），删除的可恢复性靠回收区人工取回，两者不互相承担。

## 4. 影响

- 门禁终态：`pnpm check` 97 文件 / 1080 通过 + 1 跳过（S5 后），`pnpm docs:check` 8 条规则通过；e2e 冒烟两条（原有作品链路 + 本轮新增素材库链路）。拍板落地后（2026-10-19，见日志「拍板落地」段）：`pnpm check` 97 文件 / 1092 通过 + 1 跳过，契约与行为的新增面各有测试锁定（library 路由成功/过滤/失败、page body 保存读回、`parentId` 环校验拒绝、messages 双表）。
- 已知边界：合集相邻交换仍是两条独立 save 补丁，无事务；`/api/library` 一次性聚合全量素材（本地单用户量级下一次响应可承受，服务端 `?kind=` / `?q=` 过滤为后续放大留了口子）。
- mock 建了可变 works / collections / pages 存储，state 投影同源推导，组件测试在 mock client 上全链路往返；拍板落地后 mock 的 `library()` / `savePage`（body 键）/ `saveCollection`（环校验）与真实服务同口径。
- 合流时：D-129～D-136 需按 Wave 3 惯例（`98df4a8`）由主会话落进 `ARCHITECTURE.md` §2 决策表；`ARCHITECTURE.md` §13 的本轮轮次记录（Round 27）与拍板落地轮（Round 28）已由本树补记，合流复核即可；§3 八项已全部拍板，无悬置项。
