---
title: W16 板块—页面—风格族完整设计
summary: 架构提案与 A～J 逐项回答；字段草案、兼容读、CSS 隔离、内容绑定、编辑器、资产退场及裁决闸门
status: living
updated: 2026-10-31
sources:
  - AGENTS.md
  - docs/ROADMAP.md
  - docs/specs/README.md
  - docs/specs/data-model.md
  - docs/specs/project-layout.md
  - docs/specs/template-contract.md
  - docs/specs/build-output.md
  - docs/specs/diagnostics.md
  - docs/specs/checks.md
  - docs/specs/performance.md
  - E:/project/code/Photography/templates-w14/docs/dev/w16-page-model.md
  - E:/project/code/Photography/templates-w14/docs/dev/w16-blocks-plan.md
---

# W16 板块—页面—风格族完整设计

> **首发口径更新**：版本与开发期旧格式的支持范围由 [ADR-0081](../adr/0081-w16-first-release-single-project-format.md) 更新；以下旧版兼容、退场叙述为历史设计背景，不是当前发布前置。阶段安排见[路线图](../ROADMAP.md#45-w16-首发排期与任务依赖)。

> 本设计已获确认并完成 S0 正式化；业务实现尚未开始。决策理由见[ADR-0061](../adr/0061-block-page-style-architecture.md)，文件级执行见[实施计划](w16-block-page-style-implementation-plan.md)。字段落位以八份冻结规格的 W16 增补节为准，本文件保留完整设计推导，不再作为第二份实现契约。

## 0. 一页纸结论

```text
风格族 StyleFamily：黑金；拥有源稿板块、私有变量、字体和组合配方
  ├─ 板块定义 BlockDefinition × 101（每屏一块，不再细拆）
  │    └─ 变体 BlockVariant（只有源稿确有变体才声明，首批通常 default）
  └─ 页面组合 PageComposition：有序配方，安装时复制，无运行时继承
              ↓ 复制 + 绑定用户内容
页面 Page：用途/地址/导航不变；layout.blocks[] 是顺序唯一权威
  ├─ 实例 a：页头块 + 参数 + 文字引用
  ├─ 实例 b：过渡块 + 参数 + 图片引用
  └─ 实例 c：瀑布墙 + 参数 + 合集引用
              ↓ 内容解析 → SSR → 渐进增强
静态页面：中性导航 + 板块 a/b/c + 中性页脚
```

这不是再造「整站模板 + 全局皮肤」。族只是板块的拥有者与准入边界；颜色、字体、间距在族/板块内生效。中性系统骨架独立，不被黑金变量染色。页面组合是数据，不是新的渲染层。

字段最小面：`project.schemaVersion=2`、`site.styleFamily={id,version,digest}`；`Page.layout={mode:'blocks',blocks:[{instanceId,blockId,blockVersion,variantId,params,bindings}],chrome}`；顺序就是数组位置，不再重复保存 order；内容是引用，不塞 HTML；`originComposition` 仅溯源。完整类型见 B/C。

八个切片：S0 裁决/契约 → S1 双读与事务升级 → S2 原稿归档/资源准入 → S3 CSS/字体/静态适配 → S4 内容编译/闭包 → S5 SSR/脚本/中性状态 → S6 Studio → S7 全链路验收/旧资产退场。每片独立提交建议、验收、回滚，不在本轮提交或实施。

三大风险：① 隔离 Tailwind、字体和 viewport 语义时视觉漂移；② 旧数据升级丢引用、正文或章节链接；③ 101 资产并不等于 101 个已获黑金准入且适合任意用户内容的成品。不能用改色、假图或抬阈值掩盖。

## 1. 证据、推断与边界

### 1.1 本轮核对的代码事实

| 来源                                                                              | 事实                                                                                                                    | 能证明什么 / 不能证明什么                                                                                |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 主干 main，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`                        | page.ts:9 五 kind，:38 三 modules，:55 Page；project.ts:22 的字段实际位于 `Project.site.preset`，:38 为 schemaVersion 1 | 新模型需要项目协议升级，不是仅改 CSS。                                                                   |
| 主干 site-runtime/page.ts、templates/{load,swap}、compose/compose-site.ts         | 固定插槽 DOM、全局令牌注入、list/load/swap 链路；compose 显式传字段                                                     | 必须打通 compose，不可只改 PageSchema。                                                                  |
| W14 `feat/w14-template-families`，HEAD `cfd21db796daf0b00531e2f1951f86b80ed29771` | ADR-0064、template.pageLayouts、Page.layoutId、整 body 替换；支持模板契约 1/2                                           | 是分支事实，不是主干已具备能力。                                                                         |
| W14 未跟踪 `apps/site-runtime/blocks`                                             | 101 目录，HTML 601,825 B；CSS 2,045,289 B；12 脚本共 21,477 B；逐清单 sha256 对照 0 不匹配                              | 证明与 block.json 声明的摘要一致；未独立访问全部站长原始导出目录，也没有证明视觉/许可证/脚本来源已通过。 |
| CSS 与脚本样本                                                                    | Tailwind 有 html/:host/body 预检、全局类与层；脚本有 document.getElementById、window 事件                               | 多实例会互相污染；只给类名加一个前缀不够。                                                               |
| W16 两份讨论/初稿                                                                 | 101 不拆、风格归族、原字体本地化、占位图、中性骨架获准                                                                  | 文中 2026-11-01 是原记录时间标注；本设计按当前客户端日期 2026-10-31 记，不反改旧记录。                   |
| main 的 docs:check 写入前基线                                                     | 规则 4 文档索引已漂移，指向两份既有未跟踪 Wave14 文档                                                                   | 不是本轮新引入的唯一问题；新增文档也需后续更新索引。本轮限制不允许改 docs/README.md。                    |

两份工作区均有原有未跟踪文件；W14 还存在别的 session 的 `.lock`，本轮不动其文件或锁。只在 main 持有本轮文档锁写新文件。外部产品资料路径已核实存在；本设计以冻结契约、实码和本次站长裁决为依据，不拿旧路径推定当前资产目录可复用。

### 1.2 不可变条件与提案的区别

不可变：原子板块、组合可拆改、族内风格、首版黑金、101 不拆、只用站长导出、只作适配、中性骨架获准、包边界、TS 6.0.3、写操作同锁、不得自动解陈旧锁。

本设计建议：字段名、项目 v2/渲染 v3、普通 DOM + 构建期 AST、旧项目缺省只读、短缺用中性状态、未来单族切换必须映射。它们还不是已确认产品需求；J 明确需拍板的范围。

## A. 概念落位与命名

| 英文正式标识                   | 界面中文               | 代码 / JSON / 文案用法                                                                           |
| ------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------ |
| StyleFamily                    | 风格族（短处可写风格） | `StyleFamilyManifest` / `family.json` / `styleFamilyId`；示例黑金。不要叫皮肤。                  |
| BlockDefinition / BlockVariant | 板块模板 / 变体        | `block.json` 的 id、variants；选取器标题「添加板块」，不用「整站模板」。站长口中的模板对应这里。 |
| BlockInstance                  | 板块                   | Page 内实例；「替换板块」「更换变体」「移除板块」，移除实例不删作品。                            |
| Page                           | 页面                   | page frontmatter 的路由/用途元数据和 layout；五种 kind 是用途标签，不再限制内部只有三种模块。    |
| PageComposition                | 页面组合               | 官方/用户配方；「使用组合」「保存为组合」。避免「大模板」成为第四种模板协议。                    |
| LegacyTemplate                 | 旧版整站模板           | 仅兼容命名空间 `legacyTemplate` / 原 `template.json`；旧 JSON 的 templateId/preset 不直接改名。  |

包名 `@psb/templates` 暂不改，避免无意义连锁重命名；新导出明确 `listBlocks/loadBlock/listCompositions/loadStyleFamily`，旧 `list/load/swap` 标注 legacy。JSON 不再新增模糊的 `template` 字段。板块语义类别 `category`（瀑布墙/图文/过渡等）与 Page.kind 分开，不把「gallery 块」误当图库页。

101 屏保持 101 个独立 BlockDefinition，不因变体概念压成三块。首批每定义可只有 `variantId:'default'`；两个原稿仅在站长确认同一板块的多变体后才有共同定义，不能猜测合并。跨定义替换与同定义换 variant 都经过绑定兼容检查。

## B. 数据模型与兼容读

### B1. 项目、页面与实例

以下是协议草案，不是本轮业务代码。ID 沿用项目 ULID；资产 id 走单独稳定 slug。JSON params 仅允许 schema 描述的有限 JSON 值，无任意脚本/HTML。

```text
ProjectV2 = {
  schemaVersion: 2,
  site: { ...既有站点字段（去 preset）,
          styleFamily: { id: 'black-gold', version: 精确semver, digest: sha256 } },
  settings, navigation, addresses: 保留既有语义
}
PageV2 = {
  id, kind, parentId, title, intro, inNavigation, order, withdrawn,
  layout: {
    mode: 'blocks',
    blocks: BlockInstance[],
    chrome: { navigation: 'auto'|'neutral', footer: 'auto'|'neutral' },
    originComposition?: { id, version, digest }
  }
}
DesignBlockInstance = {
  source: 'design', instanceId: ULID,
  blockId: 稳定slug, blockVersion: 精确semver, variantId: 稳定slug,
  params: ParamsObject,
  bindings: { [inputName]: Binding },
  fallbacks?: { [inputName]: { mode:'neutral-insufficient', acknowledgedDigest:sha256 } }
}
SystemBlockInstance = {
  source: 'system', instanceId: ULID,
  blockId: 'system.legacy-module'|'system.legacy-body', blockVersion: 精确semver,
  variantId: 'catalog'|'section'|'gallery'|'markdown',
  params: {}, bindings: {}, legacyPayload: 经旧schema校验的结构数据或原有Markdown
}
BlockInstance = DesignBlockInstance | SystemBlockInstance
```

system 分支是迁移/缺省兜底，不出现在设计板块库，不装载旧模板样式，不接受自由 HTML；它只把旧内容在黑白灰骨架中完整呈现。新的普通页面不借它制造未授权视觉。原 `.md` body 原样保留；有显示职责的旧正文以 system.legacy-body 安全渲染，不因 Studio 以前隐藏 body 就删除它。

不持久化 `blocks[].order`：数组即排序唯一权威。实例 ID 不随排序/替换变；复制生成新 ID，页面锚点由 pageId + instanceId 派生。最多 32 实例作为首版工程建议（不是 32 个源稿），超限拒保存而不截断；上线前以组合样本实测确认此上限。kind=detail-preset 仍至多一个，用于作品详情路由；其绑定可用 `currentWork`，普通页面不得使用这个上下文。

ProjectV2 的 family 是资产兼容约束，不是 CSS 全局覆盖器。初版项目仅一种族，系统块不计风格族；不同族实例混放拒绝保存。族 version 与 digest、blockVersion 精确锁定并由资源校验验证存在；不把 caret 范围解析成每次不同结果。替换资产为新版本走显式升级预览，不静默覆盖同版本内容。

### B2. 内容绑定的有限联合

```text
Binding =
  {type:'collection', collectionId, includeDescendants, selection:'all'} |
  {type:'works', workIds:[ULID...]} |
  {type:'assets', assetIds:[ULID...]} |
  {type:'entity-field', entity:'site'|'page'|'work'|'asset',
     id?:ULID, field:该输入允许的字段} |
  {type:'text', value:Localized<string>} |
  {type:'current-work', fields:该输入允许的字段} |
  {type:'links', entries:[{label:Localized<string>, target:
     {type:'page',pageId}|{type:'work',workId}|{type:'block-anchor',pageId,instanceId}}]}
```

collection 按合集原定排序并遵循后代包含设置；works/assets 按显式数组排序，不暗中重排。组照展开/封面策略必须由输入声明 `expand:'cover'|'members'`，不能靠块脚本遍历项目。`selection:'all'` 不允许固定版式静默丢后面的作品；需要分页/分批必须另有源稿交互支持，且在绑定面板明确选择范围（作为可见参数，不暗藏切片）。

`entity-field` 仅字段白名单，未提供 id 的 page/site 指当前上下文；current-work 只在作品详情生成时解析。链接用实体 id/实例锚点，由运行时算 URL，保留多语言与 basePath 策略。不允许 `originalPath`、本机绝对路径、CSS 选择器或任意对象表达式作为绑定。

### B3. 页面组合是配方数据

`Composition = {schemaVersion:1,id,version,styleFamilyId,name:Localized,preview,pageKinds,entries:[{key,blockId,blockVersion,variantId,params,bindingSlots}],chrome}`。entry.key 是组合局部稳定键，安装时生成 instanceId；bindingSlots 是「请选择合集/标题」等类型化插口，不保存作者项目的真实 ULID、文件路径或照片副本。

- 官方组合位于宿主 `apps/site-runtime/style-families/<family>/compositions/<id>.json`，必须获站长批准/对应源稿搭配；不能因为技术上拼得出就自创官方组合。
- 用户组合位于**用户项目** `compositions/<ULID>.json`，进入 Git；复制到其它项目只复制配方，需重绑内容。不是 `.drafts`、全局用户目录或云端。
- 保存自己的组合时：保留局部文字/受控参数，所有实体引用转成有类型的待绑定槽；界面列出需重绑的项。未绑定可保存配方，不能把未绑定页面当完成。
- 应用是深拷贝，之后修改/删除原组合不影响页面；保留 originComposition 仅溯源，不驱动继承。替换现页先显示增删差异、保护未保存编辑，可撤销，不偷偷覆盖。
- 运行页面只依赖实例、定义和其资源，不依赖配方文件。因此删组合不触发页面过期，安装后对配方文字改名也不会改成品。

### B4. 三个版本轴不能混淆

| 轴                         | 现状 → 新值                  | 策略                                                                                                                           |
| -------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 用户项目 schemaVersion     | 1 → 2                        | 保留 V1/V2 独立解析器；版本先判，不能先用新 schema strip 未知字段。page frontmatter 受项目版本控制，不重复发明每页第三个版本。 |
| 资产 renderContractVersion | 主干 1，分支 2 整页 → 3 板块 | 运行时按 1/2/3 显式分派；支持读取不代表旧资产可上架/发布。新 family/block 使用 manifestVersion 1 + renderContractVersion 3。   |
| 资产/组合语义版本          | version semver + digest      | 结构不兼容升 major；同名同版本不同摘要拒载。依赖精确，不自动追最新。                                                           |

Site manifest 若由 preset/presetDigest 改为 family/usedBlockAssets，要升产物 schemaVersion 到 2；保留五种 sourceFingerprint scope 名，不擅自加第六类。新 family/blocks/fonts/适配器属于 templates scope，运行时与适配算法版本属 renderer；项目 family 选择属于 project，页面与用户配方属 content。配方仅在应用时进入页面输入，非运行时依赖。细粒度规则见 D/E。

### B5. 兼容读矩阵

| 磁盘输入                             | 新版打开                                                     | 编辑/保存                                                                  | 构建/发布                                                          |
| ------------------------------------ | ------------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| v1 + 九套旧模板/modules              | 原解析器 + raw 文档保留，兼容视图；不写磁盘                  | 缺省只读，明确点升级后才进 v2 编辑                                         | 可做隔离的本地历史预览；新发布缺省阻止并提示迁移，例外待站长裁决。 |
| 分支 v1 + layoutId + pageLayouts v2  | 先识别扩展，不用主干旧 PageSchema 吞未知字段；独立旧片段预览 | 不自动改写；升级提案将匹配源稿映射成一个板块实例                           | 旧片段 CSS/脚本不自动进入 v3；通过适配和准入后才可发布。           |
| v1 同时有 layoutId 和 modules        | 属于分支正常形状：modules 是片段内容输入，两者完整保留       | 片段映射为实例，modules 无损映射为实例绑定；无法映射的字段进入显式迁移审阅 | 不能只迁 layoutId 丢 modules，也不能重复输出已被绑定消费的内容。   |
| v2 blocks                            | v2 严格解析及关系校验                                        | 在锁内事务写入                                                             | 只有准入资源 + 完整引用 + 视觉验收可正式发布。                     |
| v2 仍混入 modules/layoutId           | 诊断并只读展示原始资料                                       | 拒绝普通保存，进入恢复/迁移处理                                            | 不默默忽略旧键。                                                   |
| 项目版本高于支持 / 未知 render major | 先版本判定，只读展示可理解元数据与原文件                     | 拒写且不降版本                                                             | 不构建未知布局；保留既有磁盘产物，不以失败覆盖。                   |

**modules 迁移**：catalog→系统中性目录或已获准目录块，section→中性章节或已获准图文块，gallery→中性展列或已获准图片墙。只有输入语义完全映射才可选设计块；否则先保留中性语义，不把旧模块包成旧样式 iframe。把 catalog 的 section.index 依据旧顺序一次性映射到新 instanceId；先完整生成映射再改引用，删/替换实例前运行引用守卫。follow/fixed、includeDescendants、entries、标题、正文、parentId、地址与 navigation 必须全量守恒。

**整页片段迁移**：分支 renderer 的 fragmentImageRows 从 moduleData 取图片，故 layoutId 与 modules 共存是正常输入关系，不是二选一冲突。迁移将模块取材映射为该实例的 bindings；字段有多个可解释来源或无法无损映射时才报迁移冲突，未被消费的内容保留为中性系统块并明确展示，不能重复渲染已绑定内容。用旧 preset + layoutId 查显式映射表，锁定原稿摘要，不靠名字推断；101 中能匹配者一片段→一实例，不拆。无映射保留兼容预览并阻止升级完成，不降档到视觉近似品。

**事务**：生成只读 dry-run（实体数、字段/路由差异、丢失=0、待绑定项）→ 用户确认 → 取 `.lock` → 在 `.txn/<id>` 记录带摘要的 preimage/写清单 → 暂存全部 v2 文件并验证 → 原子切换 project.json 版本最后完成 → 记录恢复点。崩溃重开先恢复事务、不自动解锁；原项目/原始照片/既有 dist 不删。回滚须确认迁移后新编辑的去向，不能直接用备份覆盖新内容；同锁恢复该次 preimage 或在独立恢复目录打开，不自动 git reset。迁移记录落 `migrations/<id>.json`（仅元数据与映射，进 Git），实际备份在 `.txn`，不得把照片复制进 Git。

## C. 板块契约与诊断

### C0. 族声明与可携带资源

`FamilyManifest = {manifestVersion:1,renderContractVersion:3,id,version,name:Localized,digest,blocks:[{id,version,digest}],compositions:[{id,version,digest}],tokens:{definitions,defaults},fonts:[{id,path,sha256,bytes,license,axes,unicodeRange}],provenance}`。tokens 只允许族/块私有名称，definitions 声明类型和值域，defaults 不覆盖已适配稿自身局部值；没有独立的用户 theme.json 或全局 ui-tokens 映射。定义中的 block.familyVersion 与 family 注册项必须一致，digest 由规范化清单和资源摘要生成，排除 digest 自身，算法在 G-05 单点定义。

精确版本不能只指向当前应用安装目录：新版 init 或升级提交时，把所选已批准族的完整版本快照（含该版本获准的块、字体、许可和资源）原子安装到**用户项目** `templates/style-families/<familyId>/<version>/`（进 Git，不含原始照片、第三方照片或 design-exports 档案）。未准入资产不在该版本生产清单里；新增资产通过显式安装新的族版本获得，不能在断网时偷偷取最新。definitions/preview 资源与公开站 dist 的按页引用闭包分开。应用升级删除某内置版本后，已安装项目仍能离线构建；缺资源先报错，不拿同名新版本替换。组合与页面只能引用经批准且摘要相符的资产，用户可改普通内容但不得直接修改已锁板块代码冒充同版本原稿。

此路径与 v1 的 `templates/<templateId>` 分离，不能沿用旧「同 id 整目录覆盖」隐式覆盖 v3 版本。S1/S2 共同承担安装/读取与事务恢复；包仍由宿主传入 source，不直接 import 资源目录。卸载应用不能删除用户项目快照，已安装原始字体许可随项目携带。

### C1. 一份板块声明

| 字段                                         | 类型与要求                                                                                                                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| manifestVersion / renderContractVersion      | 1 / 3；与项目版本独立。                                                                                                                                                                         |
| id / version / styleFamilyId / familyVersion | 稳定小写 slug（1～64 字符，不含路径）/精确 semver/族 id/精确族版本；id 与目录一致，全族唯一。                                                                                                   |
| name / description / category                | name 是 Localized 必需；description 可选，不自动塞进 UI 次要标签；category 仅分类，不是渲染规则。                                                                                               |
| provenance                                   | 导出批次、源稿相对档案键、原文件 sha256、适配版本与摘要、许可/站长确认记录；未知来源为 quarantined。机器旧绝对路径仅历史证据，不作运行时读取路径。                                              |
| preview                                      | 本地 thumbnail 路径、sourceViewport、完整示例入口、示例内容摘要；不得包含第三方照片分发。源截图与占位图基线分开记录。                                                                           |
| pageKinds                                    | 五种用途的非空子集，人工按内容语义审定；不根据原目录批次硬推。                                                                                                                                  |
| inputs                                       | 命名输入列表：type（collection/works/assets/text/links/context）、required、cardinality、允许实体字段、expand、role（内容/装饰）、可本地化性。                                                  |
| variants[]                                   | id、name、files、paramsSchema、contentRequirements、capabilities、layoutBehavior、fallback；每变体自己完整可用，不能隐式继承另一块 DOM。                                                        |
| paramsSchema                                 | JSON Schema 有限子集：object/boolean/integer/number/string/enum/array，additionalProperties=false、default、min/max、UI order/control；禁远程 $ref/表达式/任意 HTML/CSS；声明上限避免无限嵌套。 |
| contentRequirements                          | 每输入 minItems/preferredItems/maxItems、允许宽高比、crop（none/cover+ratio+可选焦点）、overflow、empty、insufficient；见 E。min 是语义可用线，preferred 是源稿最佳数量。                       |
| files                                        | html、css 必需；script 可选；全部相对板块目录、受 realpath/普通文件校验，含 sha256/bytes。                                                                                                      |
| fonts / assets                               | 族内本地资源键、字体权重/字形集/许可；不允许运行时远程下载；只列实际资源闭包。                                                                                                                  |
| capabilities                                 | `provides:[]` 缺省；允许 site-navigation/site-footer，但需提供完整导航/站点页脚语义。装饰条只作 decoration，不因此隐去系统骨架。                                                                |
| layoutBehavior                               | 自然高度/源稿最小高度、粘性/横滚/视口效果、可用断点、邻接限制；这是边界说明，不许可重设计。                                                                                                     |
| fallback                                     | 可空、图片不足、脚本失败的已批准策略键；脚本失败永远仍有静态内容。                                                                                                                              |

例如源稿没有可选列数，就不给列数滑杆。只有导出中已有 2/3 列分支才允许 `columns: enum[2,3]`；间距也只选源稿批准值。`showHeading` 只有源稿声明可关才给；不能统一增加「隐藏装饰页头/页脚」开关改变画面。用户未提供参数按定义 default 解析，落盘存显式差异与锁定版本，升级时先比对默认值变化。

### C2. 校验分层与失败行为

1. 入库（S2/S3）：schema 严格解析；ID/版本/摘要唯一；族存在；参数 schema 和 default 自洽；路径不可绝对/`..`/symlink/junction 逃逸；HTML/CSS/脚本/字体与来源、许可真实可用；HTML 不能带未审核脚本、内联事件、远程执行资源。解析失败隔离该定义，不让整个库崩溃。
2. 添加/替换与保存：实例 ID 唯一、数量上限、类型/族/kind/variant/版本正确；参数 schema；输入类型与引用可达；锚点/当前作品上下文校验。结构/安全错拒保存；缺内容允许草稿保存但有诊断，是否拦发布按 G-04 新规则。
3. compose：解析实体、组照、资产/链接闭包；断引用、缺图、overflow 产生确定性状态，不拼句子。required 未绑定/丢引用为 error；零结果正常空集合为 warning（中性空态可发布）；低于 min 的固定构图 warning + 中性不足态，是否允许发布须显式确认；源稿/版本/资源损坏 error 阻发布。
4. runtime：单板块错误边界，渲染其安全中性卡，其余板块继续；构建错误仍不成为可正式发布产物。客户端增强失败保留 SSR，Studio 报告与控制台只记 code/params，不把异常栈或路径泄漏给访客。

固定版式不足 min 时，block.content_insufficient 始终是 warning；若没有明确保存该输入的 `fallbacks[inputName]={mode:'neutral-insufficient',acknowledgedDigest}`，再产生 `block.fallback_unconfirmed` error 阻发布。只有定义声明允许此中性降级、站长 P2 批准政策、用户确认并保存后才可解除该 error；切换块/输入/内容数量或定义版本后重新确认。正常零结果不需要这项确认。这样不把 warning 临时改成 error，也不把一次弹窗确认留在不可追溯的内存里。 acknowledgedDigest 对板块精确版本、该输入绑定、内容快照和 min 策略求摘要，不含确认字段自身；任何相关变化即失效，不能永久复用一次确认。

### C3. 诊断注册边界（实现片注册，不冒充已有 code）

| code                       | severity | params 的必需信息                                             | 阶段            |
| -------------------------- | -------- | ------------------------------------------------------------- | --------------- |
| block.invalid_manifest     | error    | blockId, field, reason                                        | source          |
| block.resource_invalid     | error    | blockId, resource, reason（missing/escape/hash等）            | source          |
| block.version_unsupported  | error    | blockId, found, supported                                     | source/save     |
| block.incompatible         | error    | instanceId, expected, found, reason（family/page-kind/input） | save            |
| block.params_invalid       | error    | instanceId, field, reason                                     | save            |
| block.binding_missing      | error    | instanceId, input, entityId                                   | relation        |
| block.content_insufficient | warning  | instanceId, input, found, min, preferred, fallback            | publish         |
| block.empty                | warning  | instanceId, input                                             | publish         |
| block.overflow             | error    | instanceId, found, max, input                                 | publish         |
| block.script_failed        | warning  | instanceId, phase, reason                                     | preview/runtime |
| page.migration_required    | error    | pageId, reason                                                | publish         |
| page.migration_conflict    | error    | pageId, fields                                                | save            |

形状始终是 `{code,severity,params,target}`；例如缺图的 target 先沿用 `{kind:'page',id:pageId}`，具体 instanceId/input 放 params，不擅加未注册 `target.kind:'block'`。全库定义无 page 时沿用 repo target。code、severity、必需 params、target 种类先登记 diagnostics；checks 规定检查时机/拦截；i18n 按 code 查文案。已有诊断如 project.schema_too_new、git.lock_conflict 与模板旧诊断继续原语义，不拿旧 code 假装新的错误种类。

补充候选 `block.fallback_unconfirmed`：severity=error，params 为 instanceId/input/reason，target 为 page，检查阶段 publish；与 warning 的短缺诊断并存，注册顺序同上。

## D. 渲染管线、隔离与中性骨架

### D1. 管线与包职责

```text
宿主提供资源根 / 只读资源接口
 → templates：族/定义/资源加载与校验（不读用户照片）
 → project-io：按项目版本读入，不自动写回
 → checks：实例、关系、来源、发布条件
 → compose：绑定解析 → 内容视图 + 闭包 + ResolvedBlock[]
 → site-runtime：中性文档壳 + blocks 顺序 SSR + 状态卡
 → build：实际 CSS/字体/脚本闭包 + 哈希清单 → .preview 或正式产物
 → 浏览器：独立增强各实例，失败仍有 SSR
```

建议接口：`loadBlock(resourceSource, reference): Result<BlockBundle>`（templates），`resolvePageBlocks(page, projectSnapshot, family): Result<ResolvedBlock[]>`（compose），`renderBlock(block, renderContext): BlockHtmlResult`（site-runtime）。ResolvedBlock 含 instanceId、模板/变体引用、已校验 params、解析后的 inputs、状态、依赖摘要和 URL；不含原图路径、文件句柄或执行表达式。静态标记编译器仅支持命名输入/文本字段、显式循环/条件，不 eval 任意表达式。文本 HTML 转义；Markdown 使用现有安全渲染面；URL 来自运行时；CSS 数值来自参数白名单，不能拼任意 style。

compose 必须显式透传并测试 `layout/ResolvedBlock[]`，包括普通页、自动作品详情、withdrawn、moved-alias 的分支；不能在 renderer 临时反读用户项目绕过闭包。页面 kind 不再选固定 module DOM，只提供路由/当前作品上下文。所有站点 metadata、hreflang、basePath、sitemap、历史地址保留原语义。

### D2. CSS 采用构建期 AST 收窄，不用字符串前缀补丁

选择普通 Light DOM + SSR，因为首屏、SEO、无脚本和自然长页面可直接工作。每实例外包无额外视觉的 `section[data-block-instance]`，内部有虚拟 root/body 容器，源稿 body 子树保持。样式前缀为 `:where([data-block-style='<assetDigest>'])`，尽量不增加原选择器优先级；HTML 标签语义/背景和字体从源稿映射到虚拟容器，不用原整站模板补样式。

必须处理的项不是只有 `.container`：

| 污染点                                                           | 适配规则                                                                                                                                                            | 失败处理                                                                              |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| html、body、:root、:host、*、伪元素、Tailwind preflight          | selector AST 将文档根映射到块虚拟 root/body；所有选择器（含逗号列表、:is/:not/:has 与嵌套）限定作用域，通配也要包含块根本身；保留原顺序。                           | 无法静态等价处理的选择器拒绝入库，不能删规则凑通过。                                  |
| 全局 .container、.dark、属性与组合选择器                         | 只在本块中匹配；源稿 root class 映到虚拟根，不依赖 documentElement.dark；不得让邻块的 class 改本块。                                                                | 两块交换顺序/同类不同参数双实例回归。                                                 |
| @keyframes / animation、@property、counter/font-palette 等全局名 | 按资产摘要重命名并 AST 重写所有引用；自定义变量加族/块命名空间，含 var() 回退；@layer 改为块唯一层名，保留层序。                                                    | 无法解析动态引用则标不支持，不用全局原名泄漏。                                        |
| @font-face / font-family                                         | 用族资源注册表去重并用私有字体族名；只允许打包本地 URL，字号/字重仍以原稿为准。                                                                                     | 缺字体/许可不明阻该块准入。                                                           |
| url() / @import                                                  | AST 解析、只允许登记的本地资源；构建时解析导入并校验闭包，输出不留远程 @import。                                                                                    | 远程图床/脚本/未登记资源阻断。                                                        |
| #id、SVG url(#id)、for、ARIA IDREF、href 锚点                    | 每实例加 instanceId 前缀并同步改引用；带 ID 的规则按实例生成小补充 CSS，不为去重降低原优先级。                                                                      | 重复渲染同一块两次必须无重复 ID、互不串联。                                           |
| rem、vw/vh、媒体查询、fixed/sticky、:target                      | root 字号按源稿记录；若与文档 root 不同，声明中的 rem 解析为块根等价值；媒体查询保留源稿 viewport 口径。fixed/sticky 必须逐块登记行为，能越界遮挡骨架的先隔离审查。 | 不统一删 100vh、改 container query、加裁切/contain 来掩盖；等价适配不能证明则不准入。 |

`@page`、view-transition 等文档级能力初版不由板块控制；审计发现就停该块，不能静默吞。外层不预设强制 margin、gap、max-width、overflow:hidden 或全局字体，页面相邻边界默认零附加间距；内部空间来自源稿。可选择的拼接间距必须是站长批准的组合配置，不是临时调参美化。

族令牌只在块根注入；同族可共享字体资源和私有 token 文件，但不能把一个块的局部值变成全族强制覆盖。Studio 的 ui-tokens 与旧版令牌不作为 v3 设计源。中性骨架独立命名空间，只用黑白灰。

**去重**：按 `{blockVersion,variantId,cssDigest,adapterVersion}` 共用 CSS；实例特定变量放实例受控声明，ID 补充 CSS 独立。只抽取逐字相同且可证明层叠等价的族资源，不把 101 份 reset 合并成全站 reset。按页生成引用集合，不下载整个库；浏览器缓存资源带内容哈希。

### D3. 字体本地化、子集与体积

本轮扫描命中 Space Grotesk、Inter、Material Symbols Outlined；这只是字符串扫描，不是完整字体/字重/许可审计。S2 解析 HTML、CSS 与原字体请求，记录实际使用的字体、字重、variable axes、图标 codepoint、许可证和原文件摘要。**不采用初稿固定只打 400/500/700**：漏 600 或斜体会改字形/换行。

族 `fonts/` 保存可分发 woff2 与许可（原始母版只在构建源档案），导出到 `dist/static/fonts/<digest>.woff2`，所有 URL 走现有相对路径/basePath 规则。Space Grotesk/Inter 若源稿用 variable font 则保留原轴；按实际母版条件选择 latin/latin-ext 子集；Material Symbols 按实际图标字符/ligature 子集，不整库下载。原稿只给系统中文字体时保留该声明；若要求特定中文字体，先取得可分发母版，不能用随机替代字体假装一致。

先采用许可明确的官方预制子集，默认不增运行时字体工具。自制子集是离线可复现构建步骤，可选 fonttools/woff2 工具链须另过准入并固定版本；输入母版摘要、unicode 集、参数、输出摘要写资源清单。对动态用户文字，按**实际发布文本全集**计算字形或保留足够字形集，不能只留样例标题字形；保留 kerning/GSUB/变体轴并测试中英文、标点、音译姓名，缺字走显式诊断而非无声替代。

CSS 缺省使用 font-display:swap，首屏 preload 实际关键字体，并等待 `document.fonts.ready` 后截图；若源稿本有不同字体加载策略，则记录差异并验证，不掩盖首屏换行/布局跳动。其余字体按需要请求。字体全族打包上限继续参考现行 ≤2MB woff2，不先放宽；压缩后传输字节、原 woff2 字节、每页实际请求分别记录，不能把 gzip 数冒充磁盘上限。新族/单页额外计量需 ADR 登记。断网测试与出站请求审计必须零远程字体/图床。

### D4. 脚本：保留静态内容的渐进增强

- HTML 在无 JS 时必须完整显示文字/图片/链接，不能初始 opacity:0 等待脚本解锁。内容不从脚本首次生成。
- 只装载随受审资产打包的 ESM；每定义按摘要 import 一次，按实例 `init({root,inputs,params,signal})`。DOM ready 后初始化；依赖几何时等待该实例字体/图片，非首屏增强可 IntersectionObserver 延后；reduced-motion 禁止视差/自动动画。
- 所有查询从 root 开始；原脚本的 document.getElementById 改为实例查询；窗口监听由 AbortSignal 管理，预览换页/重载清理，禁止重复挂载。
- 逐实例 try/catch + Promise rejection 处理，失败只撤该增强，不撤 SSR；给中性、局部可读状态或留静态版，不弹整页错误罩。失败后 root 中现有内容必须可见。
- 无 eval/new Function/内联事件/远程 import；默认禁止网络、storage、cookie、顶层导航写入、任意 DOM 全局修改；只允许审核通过的指针/尺寸读取与受控监听。CSP 采用本地脚本与精确 hash/nonce 策略，样式也明确 nonce/hash，不为省事放开 unsafe-eval。
- **这不是强沙箱**：同源 JS 理论上仍能触达 document/window；静态扫描和 root API 不能隔绝恶意代码。首版只允许受审打包资产，用户不能装任意脚本。若未来接受不受信任代码，需独立安全设计的 sandbox iframe/能力通信，不能复用此承诺。

12 份当前 script 的注释有 Ported 等字样，摘要一致不等于逐字来自源稿；S2 必须把脚本适配差异逐项追溯。源稿交互若只能靠改变视觉/新增行为实现，暂停该资产请站长裁决。现行 G-05 的 Node renderer 沙箱与浏览器增强是两个执行面，不能把旧沙箱宣称为保护新浏览器脚本。

### D5. 骨架与状态

缺省输出中性导航（真实项目导航、移动端可用、键盘可达）、一个语义 main、中性页脚（site.footer）；页面所有板块放 main，普通装饰 header/footer 保留内部原样。黑金板块本身不是全站背景开关。

`chrome.navigation/footer='auto'`：仅本页一个有效、已验收且声明提供完整系统能力的块才能替代对应骨架；失效/空态无法提供能力时回到中性。多个提供者报配置冲突，不能随便取第一个。`neutral` 强制中性骨架且拒绝同页系统替代块，避免双导航。首批没有统一导航/页脚，全部默认不提供该能力。不要凭出现 `<footer>` 就隐藏系统页脚；源稿装饰条无须剪掉。

| 状态                       | 访客可见中性版式                                                                           | 数据/产物边界                                         |
| -------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| 新页面无板块               | 中性页标题、一条无内容说明、可回首页链接；编辑按钮只在 Studio 外层                         | 可保存；是否发布空页显式确认，不造假卡片。            |
| 合集零作品/零图            | 保留导航/标题，原块范围内一张简洁状态卡，可返回父级；不留满屏假空格                        | 正常空结果 warning；不展示示例照片。                  |
| 固定版式不足 min           | 显示「内容不足」中性卡和可访问返回路径，保留真实内容入口；Studio 显示 found/min 与修复入口 | 数据不删、不重复补图，允许草稿保存；发布政策按 E/J。  |
| 引用被删/资源损坏          | 局部安全失效卡，页面其它块照常；访客不见路径/堆栈                                          | 正式构建失败不覆盖原 dist；Studio 诊断直达绑定项。    |
| withdrawn                  | 独立失效页：原标题、已下架说明、首页/上级链接；不渲染旧照片                                | 沿用 withdrawn 路由/索引规则，无泄露下架内容。        |
| moved-alias / 未知路由     | 中性已迁移说明与新链接 / 静态 404 页面，元信息 noindex                                     | 不伪造静态托管可控 HTTP 410；有跳转仍提供无 JS 链接。 |
| 自动作品项目页无合规详情块 | 中性作品标题、真实图片列表、参数按开关出现、返回路径                                       | I-12 保持：禁参数时不产生空参数条。                   |

这些状态只做黑白灰、基本网格、正文与必要链接，不加入金边、纹理、大装饰或次要标签。真实作品主内容不能因为错误提示而全部消失；既有别名/下架文案复用 i18n，版式新增而非复制句子。

## E. 内容绑定、面板与失配降级

### E1. 吃什么、编辑什么

| 板块语义             | 典型输入                                                 | 参数面板（只显示被选块声明的项）                                   |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------------------------ |
| 装饰页头/过渡/文字块 | page.title、intro 或 localized text，可选图片            | 内容绑定选择器、文字编辑；不加统一的全站颜色/字体面板。            |
| 瀑布墙/作品列表      | collection follow 或 fixed works；cover/members 必须明确 | 合集选择、包含子合集、固定排序预览；有源稿变体才给列数/间距。      |
| 图文/横幅/图片墙     | assets 或 works + 文字字段                               | 图片槽、替换/编辑照片入口、比例/裁切说明；不能从任意本机路径取图。 |
| 参数条/作品详情      | current-work、作品图片元数据、settings.params            | 参数开关/字段取值只在声明范围；禁用时整个条不输出。                |
| 页脚/链接条          | site.footer、实体链接列表                                | 文字与目标选择，装饰条不自动绑定系统导航。                         |

右栏仅「内容」「布局」两个必要分组；显示当前需补的内容数量，缺项直接在对应控件旁提示。不堆类别徽章、来源标签、技术版本号；来源/版本放详情抽屉。替换变体前对输入进行同名+类型匹配，显示将保留/需重绑/失效参数；无法无损转换则保留旧实例与编辑草稿，不静默抹掉。

### E2. 18 张版式只有 3 张图

先分清 preferred 与 min：

1. 若原稿是自然重复流，定义允许 min=1、preferred=18、max=不限定，3 张只渲染 3 项并自然结束；不复制、不随机抽图，不显示设计样例照片。前提是原稿本就支持此行为且 1/3/18 张均验收。
2. 若原稿有固定 18 格构图且 min=18，3 张不能自动改成三列新版式。缺省中性不足态；Studio 提供补足、明确换另一个已导出的少图变体/块、暂时不发布该页。自动替换只在站长事先指定映射并由用户确认时允许。
3. 若 min=3、preferred=18 且源稿声明空槽占位，使用中性占位，仅在该变体已有该策略时生效；不能新增纹理/假相片填洞。
4. 多于 max 的固定构图：不静默截断，报 block.overflow，要求用户明确选固定内容或用支持分页/扩展的源稿；所有被绑定内容仍在磁盘，未选内容不进入该块发布闭包。

裁切仅显示侧 object-fit:cover 和源稿既有比例；不改原图/已有派生链。初版不新增每块烘焙裁切文件；若后续需要，必须扩展媒体派生/缓存契约另开 ADR。焦点参数若源稿不支持则不加；允许时记录归实例/图片槽，不改照片的全局原始构图。图片 alt/标题遵循内容字段，多语言同现有回退规则。

### E3. 改一张照片会影响哪里

解析后为每实例记录依赖键：asset 字节摘要/alt/title/尺寸，work 的标题/cover/members/参数，collection 的成员与排序，page/site 字段，以及板块、字体与适配版本。照片替换导致所有引用其像素的封面/图片槽/背景更新，alt 改动仅影响引用 alt 的输出，作品名不会因为图片文件名变化被改。固定列表成员不自动变化；follow 合集会随成员变化更新。

同一个 sourceSnapshot 驱动检查、预览与正式构建；每页 inputs 包含实际触达实体与资源闭包。删除守卫覆盖 bindings、system legacyPayload、组合安装后的实例、跨页锚点；配方的待绑定槽不算真实实体引用。移除实例不删除实体；有链接指向实例时先安置链接。构建中内容变化以摘要检查失败重试/重建，不能混入一半新一半旧。上次合法 dist 保持，过期状态明确。

沿用五类 fingerprint scope。每页依赖按实触达计算；渲染协议/适配算法变化要全页失效，改未引用块不让每页重出；更改 site family 需全部页面重新校验。具体摘要格式移交 build-output，不在第二处维护散落算法。

## F. Studio 编辑器

### F1. 同一界面，两条入口

保留现有页面搭建三栏骨架，不引通用 UI 库：左侧页面树，中间块顺序列表与真实页面预览，右侧当前实例参数。空页中间两个主动作「使用页面组合」「添加板块」；不是两套编辑器。选组合后也是同一份 blocks 数组，照样增删/排序/换块。

板块库以预览图为主，按当前族和 page.kind 过滤，再按语义类别；不让 101 个技术 ID 充满界面。选定前可看大预览/所需图片数。使用组合先绑定共同内容、显示预览，再复制实例；对非空页面提供明确「替换当前布局」确认，不把合并/替换藏在一键按钮后。

排序支持拖动与键盘上/下移动；移除可撤销；复制实例新 ID；替换保留 instanceId/锚点、映射兼容输入，旧参数暂留撤销栈。撤销/重做是会话编辑态，不冒充 Git 历史；草稿只防丢，刷新/中断不自动解项目锁。组合保存遵守 B3 去实体化规则。

### F2. 真实预览与保存

沿用 D-198：未保存有明确轻提示；保存成功后触发真实 compose/build，仍是一次在途 + 一次补构，预览按 buildId 刷新，不跑另一套编辑态 renderer。选块/排序可即时反映列表，但预览不冒称未保存内容已发布。该交互叫「保存后更新预览」，如站长要求真正每次输入即预览，必须单列变更，不混进本轮默认。

预览与发布同一实例解析与渲染器；不同仅在中性 Studio 错误提示和是否正式写 dist。iframe 用构建路由并携带 revision/buildId，拒绝旧构建结果覆盖新修订；局部块增强销毁重挂载。保存失败保留输入，构建失败不回滚已保存内容，继续显示上次预览与过期/失败标识。

### F3. 风格切换与旧入口

「模板换版」入口改造成「板块与风格」：新项目初版展示黑金与页面级板块入口，无独立皮肤编辑器；旧项目展示「旧版项目，查看/升级」。兼容 swap API 暂保留但不服务新布局，不能把用户导向旧九套目录。

将来第二族上线，选择新族先创建候选布局并逐页显式映射，保留所有实体和原布局快照；没有同语义块的页面阻止切换提交，列清需手工替换项；不能自动给旧块套新 token、跨族混用或删除旧引用。全页映射验证通过后同锁事务切换 family 与布局。换族 UI 目前不做灰按钮占位，也不写尚无第二族的伪迁移逻辑。

## G. 旧资产退场与 101 资产迁移

### G1. 新目录与旧兼容目录分离

| 资产                                                                        | 新建/选择/发布                                       | 历史兼容                                            | 最终处置                                                        |
| --------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------- |
| editorial-black / full-frame / editorial-ivory / editorial-mono（自建四套） | 隐藏并拒绝新引用，不转成设计板块                     | 独立 legacy 只读解析/本地预览；不把其 CSS 包进 v3   | 已有内容升级完、兼容窗口结束后移除运行时分发；Git 历史保留。    |
| editorial-cascade / archival / colonnade / lattice（转译四套）              | 同上；不可因为源头是站长稿就继续发布转译品           | 同上                                                | 未来重做必须回到原始导出稿逐屏适配，不能把转译 CSS 当源稿。     |
| cimaise-portfolio（来源待确认）                                             | quarantined，不进入新目录；不默认归类为合规          | 只读识别，等待来源证明                              | 来源即使确认，也须按导出稿保真线重验，不自动翻白。              |
| waterfall-atlas / feature-plate / headline-monolith（三套自创载体）         | 不合入新产品目录；若主干没有就不为了搬板块而整体合并 | 分支片段输入只用映射表解析；不依赖三套自创 base CSS | 抽离原稿与追溯信息后删除候选运行载体；不删仅存的一份原稿。      |
| pageLayouts / Page.layoutId / renderFragmentBody                            | 新写禁用；不作为 v3 的上位协议                       | 仅旧读适配器                                        | 旧项目窗口结束再移除 reader；字段不能在用户未迁移时直接 strip。 |
| 101 导出板块                                                                | 归档全保留；只有黑金且完成验收者上架                 | 单独源稿回归样本                                    | 不压成三块，不按旧「转译/降档/不做」表删减。                    |

标 legacy 是**退场阶段**，不是无限期上架的借口。建议两个发布阶段：首个 v3 版本只读兼容 + 显式升级，之后先统计/告知受影响项目并交付可用迁移/恢复，再由站长批准结束旧运行时分发；在用户项目仍需识别时保留最小版本识别器，不再渲染旧视觉。时间窗不擅定为已承诺版本号。

### G2. 迁移物理结构

```text
apps/site-runtime/
  design-exports/<原block-id>/
    index.html / style.css / script.mjs? / block.json   原始字节档案
  style-families/black-gold/
    family.json / fonts/ / previews/ / compositions/
    blocks/<原block-id>/<精确version>/
      block.json / index.html / style.css / script.mjs?   受审适配产物
  legacy/templates/                                    仅历史本地预览
```

宿主 `apps/site-runtime` 是资源装配位置，不是被 packages import 的源码包。测试/CLI/桌面分别传资源根或打包资源读取器。原始 design-exports 不复制到用户 dist；桌面只带兼容/生产所需资源，预览缩略图也不进每页产物。打包清单需要更新，不能改了源码目录却在 portable 里丢字体/定义。

迁移顺序：读取 W14 101 目录与 manifests → 保存每文件 bytes/sha256 清单 → 复制到主干 design-exports 原样档案 → 再验 101/101、零差异 → 站长逐项确认族/来源/内容语义 → 生成独立适配目录和新 manifest → CSS/字体/占位绑定/脚本差异逐项审计 → 配对视觉与组合测试 → 注册 approved；最后才可退出三套载体与原临时 blocks 路径。

`source.sha256` 是原始摘要，`adapted.sha256` 是适配摘要，两者不能互相覆盖；保留原 copiedFrom 作为历史，追加稳定档案键作为可重建输入，不执行旧机器绝对路径。不在本轮移动任何 W14 文件，也不清其已有 `.lock`。

**黑金歧义**：101 是源稿存量，不等于全部都属于黑金。暖纸底/其它视觉不能改成黑金，也不能直接混入黑金；族未定者先归档隔离，由站长给准入名单。已获准板块不要求复用 editorial-black，族值来自真实导出稿；不存在「先拿旧黑金模板垫底」的迁移捷径。

## H. 冻结文档冲突、ADR 与旧口径

### H1. docs/specs 中八份 frozen 的逐项矩阵

| 权威文件                                          | 具体冲突/影响                                                                                                                | ADR 获批后改什么                                                                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| data-model.md §6.2～6.4、§7                       | 三类 modules；site.preset/schemaVersion 1；I-04/I-11 引用集合；章节 index；I-09/I-12 必须守恒                                | 增 PageV2/实例/绑定/组合；旧模型读协议；锚点、引用与变体合法性；不扩 kind 作为造 DOM 手段。                                              |
| project-layout.md §2～§7                          | 用户模板目录/项目字段、pages frontmatter、草稿与事务、预设拷贝                                                               | 新 compositions 与 migrations 目录；family/block 资源保存和导出边界；升级 preimage/恢复；路径守卫与锁不变。                              |
| template-contract.md §2～§12、§14                 | 单站模板/插槽/三模块/令牌固定来源；Page 不得引用 layout；禁自定义参数；内置颜色、模板 HTML/img、裁切、脚本规则与导出原稿冲突 | 旧 v1/v2 与 v3 分章；族内变量/原稿结构、受控绑定图像、显示裁切、浏览器渐进增强、能力与参数；保留原图不进产物/URL 由运行时算/无任意代码。 |
| diagnostics.md §6、§8、§11                        | 新错误类别、旧 template 不能假装新语义                                                                                       | C3 code/params/severity/target 与注册镜像；旧 code 不改义。                                                                              |
| checks.md 规则集/保存、关系、source、publish 时机 | 仅 module/preset 验证，遗漏块引用/资源/短缺/跨族                                                                             | 验证覆盖 bindings/system payload；结构错误拦保存、内容草稿可存、发布决策独立；迁移状态与规则回执。                                       |
| build-output.md §3～§9                            | manifest 的 preset/presetDigest、固定模块输入；五 scope、资源闭包/过期与图片输出                                             | 产物 v2、family/usedBlockAssets；CSS/JS/fonts 输出与摘要；保留五 scope、多语言/basePath、图片档位/下架规则。                             |
| skill-commands.md §3～§5、§6～§9                  | 页面模块写接口、模板换版与 schemaVersion 1 写入；init/inspect/build/check                                                    | 类型化 block/组合/迁移的命令参数和退出码映射；不在本规划另造测试脚本或重复命令清单；所有写取锁。                                         |
| performance.md §2、§3、§4                         | 四项数值无模型冲突；单模板样式≤200KB、字体≤2MB 的计量对象从单模板变族/按页引用                                               | 保持 B-01～04 原上限，补真实组合 typical 与整族/每页资源计量；任何新增数值单独裁决，不以库总 2.05MB 直接宣称单页超限或达标。             |

不是八份都推倒重写：路由/源语言/原图/发布回执等保持。模板契约中的禁止自带颜色/字体与本次原稿必须保真也必须在 ADR 明确变更，不能只改 Page.blocks 假装契约仍一致。

### H2. 规格之外的受影响权威

`docs/architecture/packages.md`（公开接口/依赖）、`docs/dev/testing.md`（样本/visual）、`docs/dev/toolchain.md`（如新增依赖需 ADR 准入）、`docs/architecture/studio-http.md`（页面读写、投影、迁移状态/操作），以及 Skill 命令相关 ADR-0032～0035 和 `.agents/skills` 产品资产。修改 Skill 必须更新版本摘要与生成镜像，不把用户站点任务卡当仓库编码规约。

ARCHITECTURE §2 已追加 D-199～D-206；§11 补运行时/迁移与写入边界、§13 记录本轮已批准设计；ROADMAP §2/§4 只记录本轮文档正式化，不把业务实现标为完成。文档地图在 S0 同步，不另建第四份进度权威。

### H3. ADR 文件规划与失效范围

本轮一个 ADR 覆盖一次整体改判，避免拆成互相矛盾的八个 ADR。依赖准入或未来不受信任脚本/跨族转换可单独开后续 ADR，但不预占编号。分支 ADR-0064 的历史读支持保留，其「整页片段是最终形态」由本 ADR 替代；分支 ADR-0061/0063 中三套自创视觉不可作为新资产来源，测试端口 ADR-0062 无需废弃。

| 旧文件/结论                                               | 新地位                                                                                                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| docs/records/2026-10-31-w14-report.md                     | 转译40/降档46/不做15作废；历史命令结果只代表当时，不能证明源稿保真。                                                                             |
| docs/dev/w15-brief.md、ADR-0064                           | 一页一片段任务结束，不可继续作为 v3 开工书；101 个导出资产与来源追溯保留。                                                                       |
| docs/dev/w16-blocks-plan.md                               | 原始迁移字节核对可复用；资源根注入边界未明确、blocks 优先、字符串 params、全部内联脚本、任选字体档位、旧模板永久保留、隐装饰页脚开关等需要改判。 |
| docs/dev/w16-page-model.md                                | 本轮已确认裁决继续有效；「老九套还要不要补」不再开放（已明确退场）；三层站级唯一是技术候选，不是全局 skin 授权。                                 |
| main 的 wave14-source-inventory / template-families-brief | 源稿批次可作追溯，任何转译/自创三族终态口径过期；作为未跟踪既有文件本轮不改。                                                                    |

不重写历史文档抹掉失败/旧数字；S0 仅补失效横幅和链接，明确新权威、保留证据。所有跨工作树文件要等站长决定接入策略后再修改。

## I. 切片、命令与视觉验收

实施细节、文件和逐步检查全部见[实施计划](w16-block-page-style-implementation-plan.md)，避免这里第二次维护命令表。切片依赖是 S0→S1→S2→S3→S4→S5→S6→S7；不需要分派子代理才能成立。本轮主导者本地自检，没有独立子代理审查。

### I1. 「拆开再拼回 = 原样」不是再拆 101 屏

每屏保持一个原子块；所谓拆开是从旧载体抽离为独立资产，再用单实例页装回。不能把 101 每屏剁成 header/body/footer 后声称与裁决一致。

建立三组证据，全部挂进既有 `pnpm test:visual`，不新增命令入口：

1. **源字节证据**：101 目录的 manifest/id/HTML/CSS/script 数量、字节与原摘要一致，保存 machine-readable report；独立验证原导出文件时另记来源，不把自签 manifest 当原始真实性证明。
2. **配对单块画面**：同一 Chromium、DSF=1、1600×1280、zh-CN、固定时区、同一内容/占位照片/原字体/字重与 sourceViewport；左边为原导出隔离参考文档（只做相同允许的路径/本地图替换），右边为真实 compose/build 的单实例页，骨架只为测试显式 neutral-empty fixture 控制，不偷偷加旧模板 CSS。等待字体/图片 decode、禁动画、固定随机和时钟；对板块边界截屏，不靠遮罩把差异藏掉。当前 maxDiffPixelRatio=0.002 沿用作自动候选门，不当站长已认可的新标准；字体替换造成的旧基线失真必须给三方对照并确认后重建，不能直接更新 snapshot 过关。
3. **混排与实例隔离**：批准组合的整页截图 + [A,B,C] 与 [C,A,B] 各块边界裁图 + 同块两实例不同参数 + 手机/平板/桌面、空态/不足/长文本、无 JS/脚本抛错/断网。块内画面与同宽单块一致，导航/页脚/邻块计算样式不变，CSS/JS 不跨 root。组合的整体美感需站长人工确认，不以「各块都绿」替代。

首批 101 全部进入档案和源稿配对测试清单；非黑金/来源未定者只在隔离审阅 harness，不自动入运行注册表。实际发布清单只统计批准子集，各自标「已验收 / 阻断及原因」，不把 101 自动等同 101 可发布。手机若原稿没有定义适配效果，测试记录溢出并暂停该块相应断点，不由工程自创移动版。

当前分支的布局配置只 setContent，不构建真实页面，而且从根 visual 排除；所以它只能是参考证据，S7 必须把新配对 spec 和真实 build 组纳入根 visual，不能继续另跑未授权入口。旧 114 张等历史基线数量先重数，不能复制初稿声称全部零漂移；旧兼容样本只要求历史模式不漂移，新 v3 不要求长得像被废弃旧模板。

## J. 风险、依赖与开工前裁决

### J1. 风险与可验证缓解

| 风险                  | 对策与拒收线                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 自由拼装破坏整体观感  | 首批只站长批准组合；显示硬邻接约束与实例检查，不用隐形 gap 修图；用户可改组合但不自动称「专业搭配」。存在互遮/双导航/不可读则阻发布，单纯偏好不擅自阻。 |
| 跨 page.kind 误用     | 声明与上下文双校验；detail currentWork 不能在普通页空引用；库先过滤，API 再校验，CLI 不绕过。                                                           |
| CSS/字体/DOM 体积     | 页面资源闭包、按摘要缓存、非首屏增强延后；CSS 不全库注入。2,045,289B 是库原始和，不是每页传输体积；G-12 不先放宽。                                      |
| 静态注入/脚本安全     | 输入转义/URL 白名单、资源 realpath、无远程执行、受审包脚本、CSP；恶意同源 JS 非强隔离，接受任意脚本前必须另做安全设计。                                 |
| viewport/字体隔离保真 | AST 特性清单、各断点配对和混排测试；不适配成功就 quarantine，不能用 iframe/裁切偷偷降级。                                                               |
| 长尾维护与 101 套漂移 | 每块 owner、来源摘要、精确版本、测试样本和状态；适配工具可重跑，人工补丁有记录；不对原稿批量格式化；库升级先逐块验收，再让用户显式升级。                |
| 旧项目丢内容/版本混写 | 双解析器、raw 保留、全局引用映射、全项目事务、断电注入与恢复；不在打开时自动升级。                                                                      |
| 动态内容破坏固定版式  | 每块 cardinality/长文本策略明确，源稿无策略就提示短缺，不自动排新构图。                                                                                 |

### J2. 依赖与体积准入（不在本轮安装）

PostCSS 已是 templates 的依赖，不再引 CSS 框架或通用组件库。选择器改写优先 `postcss-selector-parser`，值/变量/animation 改写优先 `postcss-value-parser`：需要它们处理嵌套/转义，正则不足。若当前 lockfile 已有同版本，必须显式直接依赖而不是偷用传递依赖；最终版本由 S0 核实并锁定。

这两项是 Node 构建侧，不进入公开站客户端（新增客户端依赖体积目标 0B）。它们的 npm unpacked/安装传递体积本轮未实测，不编造数字；准入回执必须填写各项精确 bytes、传递依赖数、license、桌面包 delta、客户端 bundle delta。建议合计 unpacked ≤1MB 作为待批准工程预算，超出需说明而非擅自加包。HTML 若现有解析能力不足，再单独提 parser 的理由/体积，不预装多套。

字体子集工具可先用官方预制 woff2，无需新 Python 运行时分发；只有复杂字形确实需要时才提离线工具、可复现输入与体积，最终客户端仍只带 woff2。TS 必须保持 6.0.3。core-schema 新运行时依赖为 0 项，现有 zod 与红线矛盾在 S0 先裁决，不把现状当新授权。

### J3. 需要站长先拍板（有明确推荐，不反问已定模型）

| 编号 | 待裁决                                                      | 推荐默认                                                                                               | 阻断范围                                          |
| ---- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| P1   | 哪些原稿归黑金、哪些暂不发布？                              | 全101保留原样档案，只上架站长确认的黑金名单；不改色。                                                  | 阻 S2 生产注册/组合定稿，不阻协议设计与档案保全。 |
| P2   | 固定构图不足图片、没有移动稿/长文本行为时能否发布中性状态？ | 可存草稿；正常零结果空态可发布；固定图不足默认不发布该页，显式选择中性不足态需确认。移动缺稿不自创。   | 阻相应变体/发布规则验收，不阻通用 renderer。      |
| P3   | 旧项目可否不升级继续发布？兼容多久？                        | 首个 v3 只读兼容+历史本地预览，升级后再发布；不续用旧自创/转译资产。退出时间另确认。                   | 阻 S1/S7 的最终迁移/发布政策与 legacy 删除。      |
| P4   | 首批官方页面组合用哪几组导出块、哪些用途？                  | 站长确认名单后制作组合配方；home/about 无稿先用中性骨架，不自创设计组合冒充导出稿。                    | 阻官方组合上架，不阻用户自由搭建实现。            |
| P5   | W14 的什么内容接入主干？                                    | 只抽101源稿/证据与必要适配历史，不合入三套自创载体；历史 ADR 归档或接入时统一重编号。                  | 阻 S0 编号落定和 S2 接入方式；本轮不合并。        |
| P6   | 新资源计量/依赖准入与 core-schema 现有 zod 矛盾如何处置？   | 不放宽既有性能数；Node-only解析依赖逐项实测准入；core-schema 不新增运行时依赖，是否专片消除 zod 先定。 | 阻新依赖安装/契约正式冻结，不阻设计评审。         |

以上有裁决后，S0 才把建议写为 accepted；不能因主导者给出了推荐就默认用户已经同意。来源、禁止自创、原字体、101 不拆、中性骨架、无跨族与初版黑金不在待定表里反复重开。

## K. 主导者自检与本轮交付边界

- [x] A～J 均有具体落点，B/C 字段只有这一处草案；ADR 只记改判/下游，不再复制 schema。
- [x] 模型与站长已定结论一致：101 保持原子、组合可拆改、族不变成皮肤、样例来源不变成工程自创。
- [x] 兼容读、项目写协议、产物协议和模板协议分开；没有「打开即迁移」「blocks 吞 modules」「旧版 strip 新字段」。
- [x] CSS 隔离覆盖全局规则/符号/viewport；明确 JS 非安全沙箱；字体字重与子集不凭三档假设。
- [x] 中性兜底不静默丢内容；system payload 引用守卫、章节锚点、正文与失效态有去向。
- [x] 每个切片均有文件、消费者/产物、验收与回滚；仅使用允许的根命令，不把独立布局配置漏在门禁之外。
- [x] main 与 W14、字节哈希与原始真实性、静态配对与实际构建、计划与已执行测试均明确分开。
- [ ] P1～P6 的资产名单、缺图政策、旧项目发布例外、首批官方组合、资源依赖准入和 core-schema 现有 zod 收口仍是开工闸门；本轮“确认”只授权 S0 文档正式化，不把这些未决项冒充为已批准。
- [x] 本轮没有实现；已执行文档自检与现有仓库 check 回归，结果见 L；没有构建新架构、e2e/视觉/真实设备验收，没有提交、合并、推送或独立子代理评审。

## L. 本轮实际验证记录（2026-10-31）

| 验证                          | 真实结果                                                                                                                | 边界                                                                                                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| W14 源档案清单核对            | 101 个 block.json，所声明文件摘要 0 不匹配；HTML 601,825B、CSS 2,045,289B、12 脚本共 21,477B                            | 不是与全部原始站长导出目录独立比对，也不是视觉或脚本来源验收。                                                                                   |
| 三份新文档静态自检            | UTF-8 无替代字符、Prettier 通过；A～J 齐、S0～S7 齐、文件/接口/原子步骤/验收/回滚/提交建议齐、七命令白名单通过          | 自检不是独立评审。                                                                                                                               |
| pnpm check                    | 本轮首次运行退出码 0；类型、lint、包边界、格式与现有单测链通过，140 个测试文件、1731 passed / 1 skipped（1732）；最终复核因 `F-GIT-02` 并发 Git 单测一次性超时退出码 1，随后单独重跑该文件 5/5 通过 | 现有 lint 有 3 warning：CollectionsView.tsx 一条 hook 依赖、ImportPage.tsx 两条 fast-refresh，未在本轮修改。最终复核未改业务代码，不能把一次性超时伪装成全绿，也不证明新架构已经实现。 |
| pnpm docs:check（写前与写后） | 写前因规则4索引不同步退出码 1；更新 `docs/README.md` 后当前退出码 0，10 条规则全通过 | 写前失败包含两份既有未跟踪 Wave14 文档，写后失败还包含本轮三份文档；本轮已生成索引并保留该历史事实。 |
| git diff --check              | 退出码 0；本轮文档差异无空白错误                                                                                  | 不代表内容完成独立评审。                                                                                                                         |
| 修改范围                      | 12 份既有架构/规格文档 + 3 份本轮新文档；无业务代码、无测试代码、无 W14 工作树修改；既有未跟踪 Wave14 文档与 `nul` 未触碰 | 不提交、不合并、不推送；S0 文档已落盘，S1～S7 未启动。                                                                                           |

check 的全量测试耗时事实保留；它不证明 G-12 的基准机产品预算已经复测达标。没有为文档任务运行 e2e、visual、desktop 或真实新模型构建；这些仍是实施计划的未来验收项。
