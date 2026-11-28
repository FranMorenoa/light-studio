---
title: W16 首发首页默认骨架与页面接任首页（kind 交换）
summary: init 在新建 v2 站点时写一张可编辑的默认首页骨架（kind=home、地址 index、空内容、不入导航、每声明语言持 index 地址），解决空站语言根 404；普通站点页面经显式确认接任首页——接任=两张页面文件 frontmatter kind 互换 + 站点入口语言地址换绑，不加项目级指针字段、不造双真相；detail-preset 与合集不可接任，原首页回普通页不丢内容，导航一概不动
status: accepted
date: 2026-11-22
deciders: 站长（五条首页产品规则与路线甲方向）、工程（路线对比与契约落点）
sources:
  - docs/adr/0081-w16-first-release-single-project-format.md
  - docs/adr/0083-w16-first-release-v2-content-create.md
  - docs/adr/0044-home-delete-guard-and-payload-contract.md
  - docs/specs/data-model.md
  - docs/specs/build-output.md
  - docs/specs/skill-commands.md
  - docs/architecture/studio-http.md
---

# ADR-0086：W16 首发首页默认骨架与页面接任首页（kind 交换）

## 0. 状态与编号

ADR 末号为 0085、D 末号为 D-240；本 ADR 取 0086，登记 D-241（init 默认首页骨架）与 D-242（页面接任首页 = kind 交换语义）。

本决策只覆盖两件事：新建 v2 站点时的默认首页骨架，以及「合适的普通站点页面接任首页」这一行为的产品语义与写入口。**本决策不覆盖**：导航的任何自动改动（`init` 的 `navigation: []` 与接任后的导航一概不动）、构建期兜底首页/隐藏占位页（排除，不并列任何方案）、新的 CLI 命令（命令面零新增）、新的诊断 code 与「home 至多一个」的构建期强校验（直接改文件造多首页仍是检查链盲区，如实记录不扩大）、详情预设与合集的首页化（禁止）、旧格式（v1）站点的任何行为变化。

## 1. 原结论与缺口

1. **init 不写任何 Page**：`skill-commands.md` §5.1 原文「**不写**：任何 `Work` / `Page`——『哪张照片算一件作品、标题叫什么』是用户的意图，命令不得替用户决定」（M09-R04）；ADR-0083 / D-234 同样只放行作品与合集两类内容文件的写入。因此 `psb init` 出来的 v2 站没有任何页面：语言根地址（`/<语言>/` 与 `/<语言>/index.html`）404——这是 W16 F1-B 隔离整链实测到的缺陷（封存证据 `w16-f1b-closure-1/REPORT.md` §7.2：`/zh/` 与 `/zh/index.html` 均返回 404，首页→画廊页导航无考核对象）。契约口径「语言根 index.html = 该语言首页」（`build-output.md` §2，:49）对空站没有落点。
2. **首页身份没有项目级指针**：`ProjectV2Schema` 只有 `schemaVersion/site/settings/navigation/addresses` 五个字段（`packages/core-schema/src/project.ts:70-79`）。「谁是首页」的全部既有消费面都以 `Page.kind === 'home'` 这一单点判据工作：删除保护（ADR-0044 / D-183，`apps/studio/src/server/content.ts:1755-1782`，锁内只读目标文件 frontmatter 的 kind，注释原文「有『病』的页面也能认出首页身份」）、保留字豁免（ADR-0019 / D-085，`packages/checks/src/index.ts:843-876`，`owner?.kind !== 'home'` 才报 `address.reserved_word`）、产物落站点根（`packages/core-schema/src/artifacts.ts:395-400`，地址等于 `index` → 根 `index.html`）、界面行判定（无复制/无删除入口）、建页白名单（home 不可新建，`routes.ts:947-963`）、复制禁令、发布排除保护（`skill-commands.md` §5.4 按 kind 判）、v1/v2 页头站名链接（按地址找语言根，不依赖导航条目）。kind 枚举五值早已含 `home`（`packages/core-schema/src/page.ts:9`；契约源头 `data-model.md` §6.2，:216）。
3. **没有换绑入口**：现有写面里既不能建 home（建页白名单拒绝），也没有任何路由能把一张普通页升为首页；改地址路由对首页放行且改回 `index` 会被保留字校验拦下（`routes.ts:436-447` 无 kind 白名单、`content.ts:1635-1638` 服务层保留字校验无 home 豁免）——「首页地址被改走」是合法稳定盘面，没有修复写入口。
4. **外部权威对本批两问无定论**：PRD 初稿 §5 只说「默认有首页……四类骨架」，MODULES 对「默认页面是否逐语言」「接任语义」没有条目；站长已确认的五条产品规则是本批的设计输入（新建 v2 站自动带可编辑首页骨架、合适普通页可接任且原首页保留不丢内容、单张作品详情与合集不可接任、首页只是入口角色且默认首页不伪造照片/作者介绍/「敬请期待」、detail-preset 是详情版式预设不是普通页面）。

## 2. D-241：init 默认写一张可编辑的首页骨架

**结论：`psb init` 在新建 v2 站点时写一张真实的默认首页页面实体，并在 init 声明的每一个语言持 `index` 地址；首页内容是空骨架，标题取固定角色名，不入导航；写盘发生在样式族准入拒绝门之后，首页文件计入回滚清单。**

具体含义：

1. **页面实体**：一张 v2 页面文件 `content/pages/<ULID>.md`，`kind: 'home'`、`title` 固定角色名（源语言以 `zh` 开头 → 「首页」，否则 `"Home"`，单字符串 ≤20 字素）、`intro` 每语言空串、`inNavigation: false`、`parentId: null`、`order: 0`、`withdrawn: false`，`layout: { mode: 'blocks', blocks: [], chrome: { navigation: 'neutral', footer: 'neutral' } }`——与向导建页同形。空骨架合法（M01-R02「空骨架不等于已绑定作品、不等于入导航」）；角色名不是替用户决定的公开内容（规则 4 禁伪造照片/作者介绍/「敬请期待」，固定角色名不在此列）；「首页」不作为标题而是角色名落盘，避免任何伪造文案。
2. **地址**：`project.json` 的 `addresses` 对 init 声明的**每一个**语言写 `{ [首页id]: 'index' }`；`navigation` 仍为 `[]`。逐语言写地址是 D-021 地址按语言分池不继承（`data-model.md` P-3）下的唯一不回退口径：只在源语言写地址，其余语言根照样 404，缺陷没修完；PRD/MODULES 对「默认页面是否逐语言」无定论，此处按规则 1 的目的（解决空站根地址没有页面）+ 冻结契约（每语言根=该语言首页）推导；单语言站两案无差别。
3. **幂等**：二次 init 仍是 `noop`、零字节变化（不重写 project.json、不重写首页文件、不重跑 git init、不产生空 commit）；幂等比较只比 init 拥有的投影（`schemaVersion/site/settings`），首页 ULID 每次生成必不同，不得把它计入比较面误报「参数不同」。
4. **写盘顺序与回滚**：首页写入必须发生在样式族准入拒绝门（`resolveInitialStyleFamily`）**之后**——门失败仍零文件、零 `.git`、零 `.lock`；首页文件计入 `written` 清单，沿用既有失败回滚；首笔提交自然带上 `content/pages/<id>.md`。
5. **不入导航**：`navigation: []` 不变（M05-R02「不自动入导航」）。

## 3. D-242：页面接任首页 = kind 交换 + 入口语言地址换绑

**结论：「接任」是一次显式确认的操作：把目标普通页（`kind ∈ {about, gallery, custom}`、未撤下、根级且无子页）与现有首页两张页面文件的 frontmatter `kind` 互换，`project.json` 的 `addresses` 随之换绑（新首页在站点入口语言持 `index`，原首页让位 `index-2` 系空闲地址）；导航、标题、简介、正文、排序、父子关系一概不动。写入口唯一：Studio 新路由 `POST /api/content/page/:id/set-home`，锁内三文件原子写 + 失败补偿。**

具体含义：

1. **候选与拒绝面**（全部通过前零写盘，任一失败保留原状态）：
   - 版本门先于一切：仅严格合法 v2 放行，v1/未来版本按 `precondition/invalid-state` 拒绝、零副作用；
   - 目标页存在（`not-found`）；`kind ∈ {about, gallery, custom}`——`home`（已是首页）与 `detail-preset` 给 `invalid-state`；`withdrawn: true` 拒绝；合集没有页面实体，天然不在候选集；
   - `parentId === null` 且无子页（I-07 两向：带父页的新地址 `index` 不以父页地址开头、带子页的子页地址不再以新地址开头）——界面入口按同一判据隐藏，服务端保留兜底拒绝；
   - 现有 `kind='home'` 的页面至多一张（多张是直接改文件造成的脏盘面 → 拒绝，不猜该换谁）；**原首页不得带子页**——「首页带子页（子页地址 `index/…`）」是现在就能造出的合法稳定盘面（向导父页候选未排除首页、建页只查父页存在并强制前缀、保留字整串比对不拦 `index/…`），接任换址后会持续触发保存级 `address.parent_prefix_mismatch` 形成无修复机制的坏盘面，故按 I-07 联动子页的既有口径拒绝并回顶层 `children: string[]`（原首页子页 id），原状态保留；
   - **站点入口语言集合非空**——集合 =「原首页持 `index` 的语言」；原首页不存在或任何语言都不持 `index`（首页地址被改走的脏盘面）时 = 「目标页已持有地址的语言」；两来源合并为空集 → `precondition/invalid-state` 拒绝（无语言可承接站点入口，确认框预告会静默落空）；
   - 逐入口语言：新首页候选恒为 `index`，与该语言全量地址表（页面+作品同池，CHK-03 口径）任一其他实体冲突 → `precondition/invalid-state` 拒绝（根地址不可顺延）；原首页让位候选 `index-2` 起在同一全量地址表上顺延不因占用拒绝（taken 集合须含作品 slug），仅顺延超 I-02 60 字素上限 → `invalid-state`（复制页同款）；集合内缺地址语言补 `index`（= 在该语言发布——「接任即成为全部入口语言的首页」，跳过会让原本可达的语言根退回 404）；集合外一切地址不动；
   - `confirm: true` 在路由层先验（缺/假 → `usage`），不做任何静默改动。
2. **不丢数据**：原首页只有 `kind` 与地址两处变化，标题/简介/正文/内容块/排序/导航镜像全保留；删除保护与复制禁令随 kind 移动——接任后原首页（custom）可按普通页规则删除/复制，新首页不可删不可复制，语义自洽。
3. **导航不动**：接任不改 `Project.navigation`；指向原首页的旧导航条目原样保留，标签仍由用户管理（M08-R04 导航手动 + 首发红线「导航默认值不擅改」）。
4. **写顺序与补偿**：锁内「内存中完成全部计算与 schema 解析」→ 写目标页文件 → 写原首页文件 → 写 `project.json`，每步原子写；写盘前把两份页面文件原字节读入内存，任一步抛错按原字节恢复已写文件（恢复失败升级 env 并如实报）——失败最坏停在「原状」，不留双首页、无首页或半切换；`project.json` 永远最后写。成功后回 `{ id, previousHomeId }`。
5. **确认框**：界面在执行前用大白话列清三件事——新首页地址变 `index`、原首页标题与内容保留且地址变 `index-2`（被占用则自动顺延，不预写死尾号）、涉及语言清单（含目标页新增发布的语言；原首页未持 `index` 的语言不提让位）。

## 4. 为什么变

**路线对比与选定理由**（「谁是首页」的唯一真相放在哪）：

1. **路线甲（选定）：页面类型转换（kind 交换）**。接任 = 一次显式操作里把两张页面文件的 `kind` 互换、`addresses` 随之换绑。零新增字段、零 schema 变化、零双真相——`kind` 枚举五值早已含 `home`，§1 第 2 条列出的全部消费面（删除保护、保留字豁免、产物落根、界面判定、建页白名单、复制禁令、发布排除、页头站名链接）自动跟着新首页走，不需要逐处改判定。代价是一次接任写三份文件（两张页面文件 + `project.json`），需要显式确认与锁内补偿；两件事都有现成先例承接（建页/复制页本就同锁写页面文件 + `project.json`，原子写有界重试）。
2. **路线乙（放弃）：项目级引用（`ProjectV2.homeId` 指针）**。按权重放弃：
   - 双真相必然分叉：`kind: 'home'` 不可能同时退役——它是五类版式契约的一类（模板契约五 kind layouts）、D-085 保留字豁免的判定键、v1 渲染找首页的依据。留下 kind 又加指针，就是「同一件事两处定义，迟早一处改一处不改」；
   - 冻结模型变更更深：动 `ProjectV2Schema` 是对冻结数据模型的字段级增补，且 v1/v2 两代渲染、检查链、Studio 全部判定点都要从「读目标文件 frontmatter」改成「先读 project.json 再解析指针」——删除保护单文件认首页的性质被破坏，改动面横跨五层；
   - 收益为负：指针方案省下的「两份文件重写」在锁内原子写 + 补偿面前没有实际风险差；
   - 构建兜底占位首页已由站长方向排除，不并列比较。
3. **init 侧的缺口**不是「要不要首页」而是「空站连站点入口都没有」：D-232 已定新建直接写 v2、不先写旧版再升级；首页骨架是 v2 新站的组成部分，不是替用户决定未确认的公开内容（空骨架 + 固定角色名）。语言根 404 是实测缺陷，不是设计取舍。

## 5. 影响下游

| 文件 | 变化 |
| --- | --- |
| `docs/ARCHITECTURE.md` §2 | 追加 D-241 / D-242 |
| `docs/ARCHITECTURE.md` §13 | 追加本批轮次记录 |
| `docs/architecture/studio-http.md` | §3 增加 `POST /api/content/page/:id/set-home` 路由行；§5 补「首页角色由 kind 承载，接任路由是唯一换绑写入口」（新增路由必须先改本文再写实现，:104） |
| `docs/specs/skill-commands.md` §5.1 | 本 ADR 依据下最小同步两处：「不写」条款改为 Page 仅限一张默认首页骨架；「写」清单的 `content/` 表述同步含首页文件（不②则同一小节两行自相矛盾） |
| `docs/specs/data-model.md` §6.2 | 本 ADR 依据下追加两条要点：home=站点入口角色（至多一个，产品路径保证）；接任=kind 交换 + 入口语言地址换绑，导航不动 |
| `docs/specs/project-layout.md` | 零改动（§2 表 `content/pages/<ULID>.md`「由谁写 = 工具」已覆盖 init 写页） |
| `docs/specs/build-output.md` / `checks.md` / `diagnostics.md` / `template-contract.md` | 零改动（产物/检查/诊断/模板四契约已齐备：语言根=首页、保留字豁免按 kind、五 kind 版式；不新增诊断 code） |
| `.agents/skills/` | 实查 psb-home / psb-site / psb-new 无与新行为冲突的表述，本批零改动、version.json 不动；实现中若发现冲突表述按仓库惯例另行同步 ADR-0032～0035 |
| 代码（后续切片） | `packages/skill-cli/src/commands/init.ts`（首页骨架、幂等投影、写盘顺序、created 清单）；`apps/studio/src/server/content.ts` + `routes.ts`（接任服务层与路由）；`apps/studio/src/ui`（行菜单入口 + 确认框 + 双语文案）；compose / site-runtime / 构建导出零改动（只认地址） |

## 6. 保留的既有边界

1. 首页根地址沿用现有 `index` / `index.html` 规则（D-030 / D-079 / D-085），不造构建期隐藏占位页。
2. 命令面零新增；「home 至多一个」不做构建期强校验、不新增诊断 code——直接改文件造双首页仍是既有盲区，如实记录不扩大（E9 口径）。
3. v1 站点行为零变化：init 只写 v2，接任路由版本门拒绝 v1。
4. 不自动把首页加进导航；接任不动导航；init 的 `navigation: []` 不变。
5. detail-preset 与合集不可接任（规则 3、5）；界面入口隐藏 + 服务端拒绝面兜底。
6. 拒绝一律保留原状态；`confirm` 门缺失即拒绝；地址冲突清楚拒绝并保留原状态（根地址不可顺延、让位地址按全量池顺延）。

## 7. 验证概要

本 ADR 只登记契约与架构取舍（契约先行，一切代码之前）；init 默认骨架、接任服务层与界面、隔离站整链复验（语言根 200、页头站名链接、导航可达、多语言接任、离线打开）由本批后续切片实现并另行验证，验证结论不写进本 ADR——实现批按仓库惯例在 `docs/ARCHITECTURE.md` §13 轮次记录与批末 REPORT 里登记，不回改本文。
