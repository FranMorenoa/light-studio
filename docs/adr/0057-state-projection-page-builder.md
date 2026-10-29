# ADR-0057：`/api/state` 投影扩展——`PageSummary.parentId`、`WorkSummary.coverAssetId` 与 `inNavigation` 改按导航派生（D-196）

- 状态：已接受（2026-10-27 站长开工令；授权范围 = 任务书 §3）
- 日期：2026-10-27
- 决策者：站长（产品负责人）；本文由 Wave 12 单树 S0 批起草
- 关联：`docs/dev/wave12-page-building-brief.md` §2.2 / §2.4（页面树与导航编辑器）、§2.6（取材器与封面口径）、§5 S0、§7 已知坑（`inNavigation` 双份 / `PageSummary` 无 `parentId` / `WorkSummary` 无封面）、§8.2（`coverAssetId` 命名待复核项——主会话定为「沿用」）；ADR-0026 D-136-4（`PageSummary.intro` 投影先例：state 行按实情描述、先改契约再实现）；ADR-0037 §2.4（`nav-slot-occupied` token）；`docs/architecture/studio-http.md` §3（state 行）；`docs/specs/data-model.md` §4（`Project.navigation`）与 §6.2（Page 字段，本文零改动）

## 1. 背景

任务书 §1.1 实测的三处投影缺口：页面列表要按 `parentId` 组树，但 `PageSummary` 没有该键；取材器（作品选择器、条目行）要显示封面缩略图，但 `WorkSummary` 只有 `id/kind/title/badge`，界面只能自己从 `/api/library` 的 series 或 `GET /api/content/work/:id` 拼封面——单图与组照口径各写一遍必然漂移；导航的真源是 `Project.navigation`（构建 `compose-site.ts` 与检查 `check-input.ts` 都从它派生），但 Studio 的「在导航」勾选框只写 `Page.inNavigation`，对站点毫无作用——同一个事实两处存放、其中一处是死数据（任务书 §7 已知坑头两条）。S0 先把读路径投影一次改到位（任务书 §5 S0），界面（页面树、取材器、导航编辑器）在 S2/S4 站上这个投影。

## 2. 决定（D-196）

### 2.1 原结论

1. `studio-http.md` §3 state 行：`WorkSummary = { id, kind, title, badge }`（`badge` 恒 `idle`）；`PageSummary = { id, kind, title, intro, order, inNavigation, withdrawn }`（`intro` 是 `Localized<string>` 原样投影，ADR-0026 D-136-4）——`inNavigation` 是 `Page` frontmatter 字段的原样投影。
2. `Page.inNavigation` 是可写字段（save 补丁六编辑键之一），与 `Project.navigation` 各存一份；勾选框改的是前者，站点构建读的是后者。

### 2.2 新结论（站长 2026-10-27 开工令授权，范围 = 任务书 §3）

1. **`PageSummary.parentId: string | null`**：PageSchema 值原样投影，界面页面树据此组层级。
2. **`WorkSummary.coverAssetId: string | null`**：派生投影——单图 = 该作品的 `assetId`；组照 = `coverAssetId ?? members[0] ?? null`（`members.min(1)` 使兜底在 schema 合法数据下不可达，仍保留 `null` 终点保持总函数）。**沿用 `coverAssetId` 字段名**（任务书 §8.2 该待复核项由主会话定为「沿用」：语义就是「封面素材」，单图的封面即其唯一素材，另起名反而制造第二套口径）。缩略图字节仍走既有 `/api/asset/:id/image?width=480`，本投影只给 id。
3. **`PageSummary.inNavigation` 改为派生投影**：按 `Project.navigation` 计算——`navigation.some(e => e.pageId === page.id)`；`Page.inNavigation` 字段**保留**（data-model.md 冻结零改动、schema 零改动），不再是投影来源。读路径一次改到位（S0），不留「frontmatter 与导航两处读」的半套。
4. **导航唯一写入口仍是 `POST /api/save` 的 project 补丁（整表替换 `navigation` 数组）**；S2 在该分支同锁做两件事：「槽位 `order` 重复 → `precondition` / `nav-slot-occupied`（token 既有，ADR-0037 §2.4）」与「回写受影响页面的 `inNavigation`（frontmatter 与导航字面一致）」。ADR-0056 的创建路由在 `inNavigation: true` 时同锁追加导航条目并回写该页 frontmatter，是同一同步口径的创建侧落点。S0 只落读路径派生，写路径（nav-slot-occupied 与回写）归 S2。
5. **页面补丁里的 `inNavigation` 键服务端继续接受、行为不变**（顶层字段替换写进 frontmatter），但不再是权威——投影不读它；S2 起 Studio 不再发送该键（界面「在导航」勾选框退场，改「管理导航」入口）。
6. `studio-http.md` §3 的 `/api/state` 行同步改写三种投影（`parentId` 原样、`coverAssetId` 派生口径、`inNavigation` 派生口径），不做其他契约改动；`docs/specs/data-model.md` 一字不动。

### 2.3 为什么变

三处缺口都挡在主功能的第一步：没有 `parentId`，页面树与「有子页」守卫的回显都拿不到父级；没有 `coverAssetId`，取材器只能显示文字行，而「封面」这个口径（单图唯一素材 / 组照显式封面 → 首张兜底）在 D-130（组照封面跟随首张）与 M04-R02 已定，界面各写一遍必然漂移，投影收进服务端一处。`inNavigation` 改派生是消灭「同一事实两处存放」：构建与检查早已以 `Project.navigation` 为准，frontmatter 那份对站点零作用，用户勾了不生效是**当前真实缺陷**（不是新需求）——勾选框退场、导航编辑器（S2）成为唯一编辑面，读路径先改派生保证过渡期界面显示的就是构建真相。兼容面：投影是只读接口的加键与改口径，`Page.inNavigation` 字段不动、save 补丁不动，旧客户端与新服务端可共存（多出的字段忽略、`inNavigation` 值与导航一致后语义更准）。

### 2.4 影响下游

- `docs/architecture/studio-http.md` §3：state 行三处投影改写（本文授权的唯一契约改动）。
- 实现（S0 本批）：`apps/studio/src/server/state.ts`（`StateSummaries` 的 works / pages 两个列表类型改形状、`summariesPayload` 增 `parentId` / `coverAssetId` / `inNavigation` 派生，导航从 `loadLayersTolerant` 的 `layers.project` 取，容错口径与现有一致）；`apps/studio/src/ui/data/types.ts`（`WorkSummaryView` 增 `coverAssetId`、`PageSummaryView` 增必填 `parentId`，`client.ts` 只引用 `StatePayload` 自动跟进）；测试夹具与端点断言随类型补键（含「改导航后 `inNavigation` 跟变」的派生用例，临时副本改 `project.json`，typical 原目录零改动）。
- 后续切片：S2 导航编辑器与 `nav-slot-occupied` 写路径校验、「在导航」勾选框退场；S4 取材器消费 `coverAssetId`（缩略图经 `/api/asset/:id/image`）。
- 不改：`docs/specs/**`、诊断 code、`packages/*`、`ui/data/mapping.ts`（诊断文案表与投影无关）。

## 3. 验收

1. `studio-http.md` §3 state 行与本文 §2.2 一致；`pnpm docs:check` 9 条规则全绿。
2. S0 本批：`GET /api/state` 端点断言收紧——pages 含 `parentId`（4 页）、works 含 `coverAssetId`（5 作品；单图 = `assetId`、组照 W001 = 封面 DA001）；派生用例——临时副本改 `project.json` 的 `navigation`（去 P002 / 加 P004）后 `inNavigation` 跟变，typical 原目录字节不变。
3. `pnpm check` 全绿（类型收紧后所有夹具与测试补齐新键）。
4. 全程零新增诊断 code、零新增依赖、`packages/*` 零改动。
