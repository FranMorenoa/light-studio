# ADR-0056：页面生命周期四条路由——创建 / 复制 / 结构 / 地址与删除的子页守卫（D-195）

- 状态：已接受（2026-10-27 站长开工令；授权范围 = 任务书 §3）
- 日期：2026-10-27
- 决策者：站长（产品负责人）；本文由 Wave 12 单树 S0 批起草
- 关联：`docs/dev/wave12-page-building-brief.md` §2.2 / §2.3（页面生命周期与新建向导）、§3（契约表）、§5 S0 / S1 / S7、§6 硬规则、§7 已知坑；ADR-0026 §3（precondition reason 词表与「新增 token 必须先进本表」纪律）；ADR-0043 / ADR-0044（页面删除路由、首页守卫与 `detached` 载荷契约）；ADR-0048（改地址后旧地址 `moved-alias` 存根页）；`docs/architecture/studio-http.md` §3 / §5；`docs/specs/data-model.md` §6.2（Page 字段）与 I-01 / I-02 / I-03 / I-07 / I-09

## 1. 背景

任务书 §1.1 实测：页面创建与复制「完全没有」（无 HTTP 路由、无客户端方法、无界面）；`Page.parentId` 与 `order` 在 schema 里但保存补丁只发六个编辑键，页面结构（父级 / 排序）与地址（只在 `project.json`）都没有服务端写入口，只能手改文件或走 CLI；页面删除已有两段式确认与首页守卫（ADR-0044），但**没有「有子页」守卫**——删掉父页会让子页的地址前缀（I-07）悬空。搭建器（12-A 主功能）要跑通「新建页面 → 出现在列表 → 加入导航 → 预览可见」，四条写路径（创建 / 复制 / 结构 / 地址）必须有路由契约与端点测试，先把契约立起来再动代码（任务书 §3「先契约后代码」）。本文承载该授权：路由形状、载荷、错误信封、reason token 与删除守卫，实现分两步（S1 落创建 / 复制 / 删除守卫，12-B S7 落结构 / 地址），契约一次写全。

## 2. 决定（D-195）

### 2.1 原结论

1. `studio-http.md` §3 的 content 路由只有读（`GET /api/content/page/:id`）、保存（`POST /api/save` 的 page 补丁）与删除（`POST /api/content/page/:id/delete`）三类；页面创建、复制、结构（父级 / 排序）、地址（`project.addresses` 写入）均无路由——页面结构字段只能靠 save 补丁（六编辑键不含 `parentId` / `order`），地址只能手改 `project.json` 或走 CLI（ADR-0037 命令面 18 条里也没有页面创建命令）。
2. `POST /api/content/page/:id/delete` 按 ADR-0043 / D-182 落地：文件移入 `.trash/`、导航条目同步移除（I-10）、牵连清单（导航槽位、子页 id）记入载荷 `detached`（`apps/studio/src/server/content.ts` 的 `pageTrashedValue` 把 `TrashRecord.references.navigationSlots` 与 `childPageIds` 摊平进 `detached`）；首页拒绝（ADR-0044 / D-183，`home-protected`），但**有子页不拒绝**——子页 id 只是作为牵连信息随 `detached` 回显，删除照做，子页前缀悬空交检查链事后报。

### 2.2 新结论（站长 2026-10-27 开工令授权，范围 = 任务书 §3）

#### 1) `POST /api/content/page`（创建，12-A S1 实现）

请求 `{ kind: 'about' | 'gallery' | 'custom' | 'detail-preset', title: string, address: string, parentId?: string | null, order?: number, inNavigation?: boolean }` → 成功 `{ id }`。

- 服务端生成 ULID（`Page` 无 `createdAt` 字段，data-model §6.2 不增字段）；`withdrawn: false`、`modules: []`、`intro: { [sourceLocale]: '' }`（空串，不代写任何会印在站上的句子，M09-R02）；`inNavigation` 初值 `false`（M05-R02 自建页不自动入导航）。请求带 `inNavigation: true` 时**同锁**追加导航条目 `{ pageId, label: { [sourceLocale]: title }, order: 末尾 }` 并按 ADR-0057 §2.2 的两处字面一致口径把本页 frontmatter 的 `inNavigation` 回写为 `true`。
- 地址**只写源语言**：`project.addresses[sourceLocale][id] = address`，其余语言不写（默认「未发布此页」，12-B 页面设置里补）。页面文件与 `project.json` 同锁原子写。
- `order` 省略 = 同级（同 `parentId`）最大值 +1（空同级为 0，与合集创建同式）；显式 `order` 非整数或 `< 0` → `usage`，插入时同级 `order` 大于等于给定值的页面顺延 +1（与复制同式）；`parentId` 省略或 `null` = 根。
- 拒绝条件（信封按 `studio-http.md` §2，业务失败 HTTP 200）：
  - `kind: 'home'` → `usage`（首页不是可新建的类型）；
  - `title` trim 后为空或超过 20 个字素（I-03）→ `usage`；
  - 地址格式不合法或命中保留字 → `usage`——格式判定**复用 `@psb/core-schema` 的 `checkAddressFormat`、保留字用 `RESERVED_ADDRESSES`**（ADR-0010：清单与格式只在 core-schema 一处），不另写正则；
  - 同语言地址已被其他实体（页面或作品）占用（I-01）→ `precondition` / `duplicate-address`；
  - `parentId` 指向不存在的页面 → `precondition` / `invalid-parent`；
  - 带父页时地址不以「父页同语言地址 + `/`」开头（I-07）→ `usage`；
  - `kind: 'detail-preset'` 且已存在同类页面（I-09）→ `precondition` / `detail-preset-exists`。

#### 2) `POST /api/content/page/:id/duplicate`（复制，12-A S1 实现；body 可省略）

成功 `{ id }`（新 ULID）。标题、`intro`、`modules` 与**页面正文（body）**原样深拷贝（正文退出界面的只是编辑入口，数据仍是用户资产，见 ADR-0058）；`withdrawn: false`；**不复制导航**（新页 `inNavigation: false`，与 ADR-0057 §2.2 的「两处字面一致」口径同向）；`parentId` 与原页相同；`order` 紧随原页（同级 `order` 大于原页者顺延 +1）。

- 拒绝条件：原页 `kind: 'home'` → `precondition` / `invalid-state`（首页唯一，复制出第二个首页无处成立）；原页 `kind: 'detail-preset'` → `precondition` / `detail-preset-exists`（复制即违反 I-09）；界面（S2）对这两类行不提供复制入口。
- 地址自增：对**每个**「地址表里存在该页地址」的语言，在地址最后一段追加 `-2`，仍冲突则 `-3`、`-4`……直到不冲突；无地址的语言保持无地址。自增结果超过 I-02 的 60 字素上限 → `precondition` / `invalid-state`（不静默截断用户选的地址）。不修改任何用户文字（包括标题——「副本」之类的字不代写，改标题是用户的动作）。
- 复制的是源页当前盘面；找不到原页给 `precondition` / `not-found`。

#### 3) `POST /api/content/page/:id/structure`（结构，12-B S7 实现）

请求 `{ parentId?: string | null, order?: number }`，**至少一键**、出现未知键给 `usage` → 成功 `{ id }`。

- `parentId` 指向不存在的页面 → `precondition` / `invalid-parent`；指向自己或自己的后代 → `precondition` / `parent-cycle`（与合集换父同款信封，ADR-0026 D-136-2）。
- `order` 非整数或 `< 0` → `usage`；同级重排（原页移走后兄弟页顺延）一次写完，锁内原子。
- 本路由**不改地址**；改父级导致子页地址前缀不再合法（I-07）时拒绝：`precondition` / `invalid-state` + 信封顶层 `children: string[]`（不合法子页 id，与删除守卫的顶层 `children` 同形）；级联改写子页地址不在本路由，需要时另开 ADR。

#### 4) `POST /api/content/page/:id/address`（地址，12-B S7 实现）

请求 `{ locale: string, address: string }` → 成功 `{ id }`。

- `locale` 不在 `site.locales` → `usage`；格式 / 保留字同创建路由口径（`checkAddressFormat` / `RESERVED_ADDRESSES`，不另写正则）→ `usage`；同语言重复（I-01）→ `precondition` / `duplicate-address`。
- I-07 两个方向都在锁内判：**向上**——本页有父页且父页在同语言有地址时，新地址必须以「父页同语言地址 + `/`」开头，否则 `usage`（与创建路由同口径）；**向下**——本页在同语言有子页时，改后子页地址前缀不再合法 → `precondition` / `invalid-state` + 信封顶层 `children: string[]`（与 structure 路由同形；级联改写需要另开 ADR）。
- 锁内只改 `project.addresses[locale][id]`，页面文件不动。改地址后旧地址的 `moved-alias` 跳转存根页语义**不变**（ADR-0048 已接线：上一版产物 manifest 里有该页旧地址时，重建自动生成存根页），本路由不做额外动作。

#### 5) 删除守卫（12-A S1 实现）

`POST /api/content/page/:id/delete` 增「有子页拒绝」守卫：目标页存在 `parentId` 指向它的页面时，`precondition` / `has-children`（复用合集删除的既有 token）+ 信封顶层 `children: string[]`（子页 id，界面翻译成标题回显，与 D-134 顶层机器字段同形）。首页 `home-protected` 拒绝不变（ADR-0044）。

- **`detached` 的子页分量自本批起恒为空**：有子页的删除已被守卫拒绝，成功删除不再可能携带子页牵连——载荷 `detached` 里的子页 id 来源（`TrashRecord.references.childPageIds`）恒为空数组，**字段保留**（`project-io` 的 trash 形状与既有消费方不动，兼容优先），ADR 在此写明「恒空」语义；导航槽位照旧进 `detached`。
- 守卫在锁内、移入回收区之前判定，与首页守卫同位置；`packages/project-io` 零改动（守卫在 `apps/studio` 路由层读 pages 层判定，不动 `movePageToTrash` 的「是否拒绝属产品判断」边界）。

#### 6) 词表登记与一般纪律

- 新增 reason token 两个：`duplicate-address`、`detail-preset-exists`，**已登记进 ADR-0026 §3 词表**（先入表再实现）；`home-protected` 一并回填入表，结清 ADR-0044 §2.2-2「词表回填一行表格行归后续批」的遗留。
- 既有 token 复用不新增：`has-children`（合集删除已有，本批语义扩到页面）、`invalid-parent` / `parent-cycle`（合集换父已有）、`not-found` / `invalid-state`（既有）。**零新增诊断 code**（任务书硬规则 2）：本批四条路由全部是写路径信封，不走诊断码表。
- 检查期诊断 code `address.duplicate`（`diagnostics.md` 既有）与写路径 reason token `duplicate-address` **不是一回事，不得互换**：前者是 `/api/check` 报告里对全量地址表的只读发现，后者是写路径在锁内对本次请求的拒绝原因，两者的发出时机、载荷形状、消费方（检查面板 vs 调用方错误提示）都不同。
- 一切写盘走 `.lock` + 原子写（硬规则 3）：创建（页面文件 + `project.json` 两处）、复制（同）、结构（页面文件）、地址（`project.json`）都复用 `project-io` 既有原语，`packages/*` 预期零改动；实现时若发现必须新增包导出，停下写手记（任务书 §3）。

### 2.3 为什么变

页面搭建是产品主功能（任务书 §1.3：用户 80% 的时间在这里），「10 分钟从空项目得到首页 + 关于 + 一个作品集页」的第一步就是创建页面——没有创建路由，向导无处落地；没有复制路由，「再做一页类似的」只能手抄文件。结构（父级 / 排序）与地址改起来都牵动 `project.json` 整表与多语言地址表，前端拼对象再走通用 save 补丁极易并发互踩（任务书 §7 已知坑「地址在 project.json」），专用路由在锁内读改写一处收口。删除守卫补齐是既有首页守卫的自然延伸：删父页让子页前缀悬空是 I-07 的破坏性操作，「父必须先删光子」的强约束配 `children` 回显（与合集删除同款体验）已足够把意图表达清楚，且比「删了再靠检查链事后报」对用户友好。契约一次写全四条（含 12-B 的两条）是因为结构 / 地址的载荷与拒绝语义必须与创建一致（地址格式与唯一性、父页校验同源），分两次立契约会留漂移口子。

### 2.4 影响下游

- `docs/architecture/studio-http.md` §3：新增四条路由行（create / duplicate / structure / address）、页面删除行补「有子页拒绝」与 `detached` 子页分量恒空说明；§5 补一句导航写入说明（见 ADR-0057）。本文授权的改动以 §3 点名范围为限，超出即停。
- `docs/adr/0026-wave4-studio.md` §3 词表：表尾追加 `home-protected` / `duplicate-address` / `detail-preset-exists` 三行（只加行不改旧行）与「`address.duplicate` ≠ `duplicate-address`」辨析一句。
- 实现（后续切片）：S1 落创建 / 复制 / 删除守卫 + 端点测试 ≥10 条（任务书 §5 S1 验收）；12-B S7 落结构 / 地址 + 测试 7 条（§5 S7 验收）；`apps/studio/src/ui/data/client.ts` 与 `types.ts` 的请求类型随实现同步（S1 / S7 各自落）。
- `messages.ts`：`duplicate-address` / `detail-preset-exists`（及 `has-children` 页面侧文案）补中英双份按 token 查表（实现批落）。
- `packages/project-io` / `packages/core-schema` 零改动：地址格式与保留字直接 import 既有导出（`apps/studio` 已依赖 core-schema），页面文件写入复用 `writeTextAtomic` / `writeFrontMatter` / `writeProject`。
- `pnpm fixtures:verify` 不受影响（typical 夹具零改动）；`ADR-0044` §2.2-2 的词表回填遗留由本批结清。

## 3. 验收

1. `studio-http.md` §3 / §5 的修订与本文 §2.2 一致；ADR-0026 §3 词表三行齐、辨析句在；`pnpm docs:check` 9 条规则全绿（ADR 编号连续、索引收编）。
2. S1 批：`POST /api/content/page` 成功时页面文件形状（`withdrawn: false`、`modules: []`、`intro` 源语言空串、地址只落源语言）、四种拒绝（地址重复 / 格式、父页不存在、`detail-preset` 已存在、`kind: 'home'`）；复制成功与地址自增（`-2` / `-3`）、复制首页与详情预设页被拒；有子页删除被拒（`has-children` + `children[]`）；无子页删除照常、`detached` 无子页分量——端点测试 ≥10 条（任务书 §5 S1）。
3. 12-B S7 批：structure 的 `invalid-parent` / `parent-cycle` / `order` 拒绝与同级重排、子页前缀不合法被拒（`invalid-state` + `children[]`）；address 的 locale / 格式 / 重复拒绝、向上 / 向下 I-07 拒绝与「只改地址表」——测试 7 条（任务书 §5 S7）。
4. 全程零新增诊断 code、零新增依赖、`packages/*` 零改动；`pnpm check` 全绿。
