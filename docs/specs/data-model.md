---
title: 数据模型
summary: 摄影建站工具的实体、字段、不变量与 open questions（G-01）
status: frozen
frozen: 2026-10-18
updated: 2026-10-21
sources:
  - E:\project\code\lnsylight-planning\docs\plans\2026-10-07-摄影建站工具PRD初稿.md
  - E:\project\code\lnsylight-planning\docs\product\photography-site-builder\MODULES.md
  - docs/specs/project-layout.md
  - docs/specs/build-output.md
---

> **已冻结 2026-10-18**。上级决策见 `docs/ARCHITECTURE.md` 的 D-001～D-035；本文件已无待确认项。冻结后任何改动必须开 ADR（`docs/adr/`），不得就地改。

# 数据模型（G-01 · v1.0 已冻结）

> **状态：已冻结 2026-10-18**（v1.0）。上级决策见 `docs/ARCHITECTURE.md` D-001～D-035；本文件已无待确认项。冻结后任何改动必须开 ADR。
> **上游**：PRD v0.32 §2–§4、`MODULES.md` 的 M02–M08 规则索引、`ARCHITECTURE.md` D-015 / D-021
> **下游**：`project-layout.md`（G-02，目录落位）、`build-output.md`（G-08，产物与指纹）、`packages/core-schema`
>
> 本文只定义**数据的形状与不变量**，不定义界面动作、不定义检查规则（规则见 G-04）。凡 PRD 未明确的地方，一律写进 §8「待确认」，不在这里替产品决定。

---

## 1. 建模原则

| # | 原则 | 为什么 |
| --- | --- | --- |
| P-1 | **身份不随标题变**：一切实体用不透明 id（`ulid`），标题/名称只是可改字段 | M08-R01「改标题不自动改已有地址」要求地址与标题解耦，id 是解耦的锚点 |
| P-2 | **内容与关系分离**：照片的共用正文属于照片；「它出现在哪些组/合集/页面」是关系，不写进照片 | M03-R06「共用文字影响所有引用」——正文若跟着关系走，一图多组就会分叉成多份 |
| P-3 | **地址是独立命名空间，按语言分开**：`{ locale: { entityId: slug } }` | D-021。唯一性只在同语言内成立，跨语言允许同名 |
| P-4 | **不存派生数据**：缩略图、索引、构建产物都不进数据模型，靠命令重建 | 派生数据一旦入库就会与源不一致，而它没有「谁是对的」判据 |
| P-5 | **单图身份是关系，不是标志位**：某照片"有单图身份" ⟺ 存在一个 `kind=single` 的作品引用它 | 避免「照片上有个 boolean」与「作品表里也有条记录」两处真相（M03-R03 要求逐张操作时全局同步） |

---

## 2. 实体总览

| 实体 | 存在哪 | 一句话 | 由谁创建 |
| --- | --- | --- | --- |
| `Project` | `project.json` | 站点级设置：名称、作者、语言、预设、导航、参数开关 | 初始化 |
| `Asset` | `content/assets.json` | 一张原始照片：指纹、尺寸、EXIF 摘要、共用标题与正文 | 导入 |
| `Work` | `content/works/<id>.md` | 一件作品：`single`（一图）或 `series`（组照） | 导入确认 / 组照编辑 |
| `Collection` | `content/collections.json` | 合集树：可嵌套、成员是作品引用 | 用户手工 |
| `Page` | `content/pages/<id>.md` | 一个公开页面：标题、介绍、模块列表、父页 | 页面管理 |
| `Module` | 内嵌在 `Page` | 页面里的展示单元：目录 / 章节 / 展列 | 页面编辑 |
| `AddressBook` | `project.json` 的 `addresses` | 每个语言下的 id → slug 映射 | 保存时由校验器写入 |

关系图（箭头 = 引用，不是包含）：

```text
Project ──addresses──▶ AddressBook ──(locale, entityId)──▶ slug
   │
   └─navigation─▶ NavEntry ──▶ Page

Asset ◀──assetId──── Work(kind=single)
Asset ◀──members[]── Work(kind=series)
Work  ◀──workIds──── Collection ──parentId──▶ Collection
Page  ──modules[]──▶ Module ──(follow)──▶ Collection
                            └─(fixed)───▶ Work[]
```

---

## 3. 基础类型

```ts
// packages/core-schema/src/primitives.ts
import { z } from 'zod';

/** ULID：26 字符、时间有序、可排序。不用 uuid v4，因为文件名排序即创建顺序很实用。 */
export const zId = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, 'ulid');

/** 语言标签，BCP-47 子集。首版只允许在 project.locales 里出现过的值。 */
export const zLocale = z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/);

/** 素材指纹：原始字节的 sha256，小写十六进制。 */
export const zSha256 = z.string().regex(/^[0-9a-f]{64}$/);

/** 显示字符计数用字素簇，不用 .length（emoji 与组合字符会算错）。 */
export const zDisplayText = (max: number) =>
  z.string().refine((s) => graphemeCount(s) <= max, `不得超过 ${max} 个显示字符`);

/**
 * 按语言存的一份内容。缺某语言时渲染层回退到 project.site.sourceLocale，
 * 但**地址不继承**——没有该语言地址 = 该语言未发布此页（D-021）。
 */
export const zLocalized = <T extends z.ZodTypeAny>(inner: T) =>
  z.record(zLocale, inner);

export type Localized<T> = Partial<Record<string, T>>;
```

**不变量**：`graphemeCount` 用 `Intl.Segmenter('zh', { granularity: 'grapheme' })`。PRD 写明「具体显示字符计数正式样例尚待设计」，所以计数函数放在 `packages/core-schema` 单点，将来改口径只改一处。

---

## 4. Asset（照片）

```ts
export const zAsset = z.object({
  id: zId,
  sha256: zSha256,              // 身份：按内容指纹判重（M02-R05，CHG-021）
  bytes: z.number().int().positive(),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/tiff', 'image/heic']),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  originalPath: z.string(),     // 相对项目根的原始文件位置；不进 dist
  importedAt: z.string().datetime(),
  title: z.string().max(200),   // 显示字符 ≤20，见 §7 I-03
  text: zLocalized(z.string()), // 共用正文，可空；按语言存，缺语言回退 sourceLocale
  exif: zExifSummary.nullable(),
  params: z.array(zParamItem),  // 可读参数的可改/可删/可补条目（M08-R05）
});

export const zExifSummary = z.object({
  capturedAt: z.string().datetime().nullable(),
  camera: z.string().nullable(),
  lens: z.string().nullable(),
  focalLength: z.string().nullable(),
  aperture: z.string().nullable(),
  shutter: z.string().nullable(),
  iso: z.number().int().nullable(),
  location: z.object({ lat: z.number(), lon: z.number() }).nullable(), // 不出表
  readOk: z.boolean(),          // false = 读取失败，UI 必须显示「未知」而不是空白（M08-R05）
});

export const zParamItem = z.object({
  key: z.string(),              // 稳定键，用于站点级开关与排序
  label: z.string(),            // 展示名，用户可改
  value: z.string(),
  source: z.enum(['exif', 'manual']), // 区分「读出来的」与「用户填的」，读取失败时不许伪造（M08-R05）
});
```

**字段取舍说明**

- `originalPath` 存相对路径而非绝对路径：项目搬目录后仍然有效（M07-R07 的搬迁要求）。
- 指纹只记 sha256，不记「文件名」或「导入批次」：M02-R05 明确不按文件名识别重复。
- `location` 位置坐标留在数据里但**允许不出表**（M08-R05「位置坐标不出表」），出表与否由渲染层决定，不在数据层删。
- 没有 `groups: []` 字段：组照归属是 `Work(kind=series).members` 的反向查询，见 P-2。

---

## 5. Work（作品）

作品只有两种形态，共用一张表；**组照不是「照片列表」而是作品**，这是 M04-R01「整组与照片共用正文分开」的直接后果。

```ts
export const zWorkBase = z.object({
  id: zId,
  kind: z.enum(['single', 'series']),
  title: z.string(),            // 显示字符 ≤20（M03-R01 / M04-R01）
  text: zLocalized(z.string()), // 作品级正文，可空；与 Asset.text 是两份，互不覆盖
  customFields: z.array(zCustomField), // M03-R05 自定义文字栏，各件值独立
  createdAt: z.string().datetime(),
  withdrawn: z.boolean().default(false), // 撤下：文件与地址保留、站点不出现（ADR-0041 / D-179）
});

export const zSingleWork = zWorkBase.extend({
  kind: z.literal('single'),
  assetId: zId,                 // 恰好一张
});

export const zSeriesWork = zWorkBase.extend({
  kind: z.literal('series'),
  members: z.array(zId).min(1), // Asset id，有序；同图可多组（M04-R02）
  coverAssetId: zId.nullable(), // null = 用首张
  sceneNotes: z.record(zId, z.string()), // 组内语境补充，按 assetId；不改共用正文（M03-R04）
});

export const zWork = z.discriminatedUnion('kind', [zSingleWork, zSeriesWork]);

export const zCustomField = z.object({
  key: z.string(),              // 复用已有栏时按 key 命中，不按 label（M03-R05「同名」待确认）
  label: z.string(),
  value: z.string(),
});
```

**关键判断**

1. **单图没有 `members`，组照没有 `assetId`**：用判别联合而不是可选字段，让「组照只有一张图」这种状态在类型层就不存在。M04-R05 的一图组照是**运行时规则**（`members.length === 1` 时排除出站并暂停发布），不是另一个 schema。
2. **`text` 出现两处（Asset 与 Work）是刻意的**：照片的共用正文跟着照片走，组照的正文跟着组照走；M04-R01 要求两者分开。任何「把组正文写进成员照片」的实现都会在移出成员时丢字。
3. **`sceneNotes` 用 `Record<assetId, string>`**：它只在组内语境成立，离开这个组就该消失，所以不写进 Asset。
4. **`coverAssetId` 允许 null**：M04-R02 默认首张；用 null 表示「跟随首张」，这样重排成员时封面自动跟着动，而不是记住一个已失效的 id。
5. **`withdrawn` 镜像 `Page.withdrawn`**（ADR-0041 / D-179）：撤下 = 站点不出现、文件保留、地址保留；详情地址的产物落 `kind: 'withdrawn'` 说明页（`build-output.md` §9），取材展开按静默过滤处理（同 D-162 排除口径，不产诊断）。取回 = 置回 `false`。

---

## 6. Collection / Page / Module / Project

### 6.1 Collection（合集）

```ts
export const zCollection = z.object({
  id: zId,
  parentId: zId.nullable(),     // 树形；null = 根
  name: z.string(),             // 显示字符 ≤20
  order: z.number().int(),      // 同级排序
  workIds: z.array(zId),        // 成员是引用，不复制（M05-R01）
  withdrawn: z.boolean().default(false), // 撤下：成员不进 follow 展开（ADR-0041 / D-179）；合集无地址，无产物形态
});
```

- 合集**没有** `path` / `slug` 字段：M05-R01 明确「与文件夹/路径/导航分离」，地址只属于页面与作品。
- `withdrawn: true` 表示合集**撤下**（ADR-0041 / D-179）：`follow` 展开不再取其成员，目录计数同口径排除；子合集不受牵连（D-131 不级联），各自独立。合集无地址，撤下不产生任何产物形态。
- 删除父合集前必须先把子合集安置（M05-R01 的异常），这是校验规则（G-04），不是 schema 约束。

### 6.2 Page

```ts
export const zPage = z.object({
  id: zId,
  kind: z.enum(['home', 'about', 'gallery', 'detail-preset', 'custom']),
  parentId: zId.nullable(),     // 子页地址带父前缀（M08-R02）
  title: z.string(),
  intro: zLocalized(z.string()),// 可空（M05-R05）
  modules: z.array(zModule),
  inNavigation: z.boolean(),    // 自建页默认 false（M05-R02「不自动入导航」）
  order: z.number().int(),
  withdrawn: z.boolean().default(false), // 撤下：保留地址但不公开（ADR-0016 / D-069）
});
```

- `detail-preset` 表示「作品详情页的版式预设」，**不是**逐张照片建页（M01-R02 明确照片详情不是逐张手建）。
- `withdrawn: true` 表示页面**撤下**：地址仍在地址池里、产物仍生成一个 `kind: 'withdrawn'` 的说明页，但不进导航、不进 sitemap；恢复公开只需置回 `false`（ADR-0016 / D-069）。「撤下」与「该语言未发布此页」是两件事——后者是地址池里没有该 id 的条目。
- 页面不自带 `address` 字段：地址在 `Project.addresses` 里，按语言分开（P-3）。这样「某语言没有这个页面的地址」= 该语言未发布此页。

### 6.3 Module（页面里的展示单元）

```ts
export const zModule = z.discriminatedUnion('type', [
  z.object({ type: z.literal('catalog'), entries: z.array(zCatalogEntry) }),
  z.object({ type: z.literal('section'),  title: z.string(), intro: zLocalized(z.string()), source: zGallerySource }),
  z.object({ type: z.literal('gallery'),  title: z.string(), source: zGallerySource }),
]);

export const zGallerySource = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('follow'), collectionId: zId, includeDescendants: z.boolean() }), // 默认 true（M05-R03）
  z.object({ mode: z.literal('fixed'),  workIds: z.array(zId) }),                              // 固定成员与排序（M05-R04）
]);

export const zCatalogEntry = z.object({
  title: z.string(),
  intro: z.string(),            // 可空短简介
  imageAssetId: zId.nullable(), // 代表图可含组照子图（M05-R06）
  target: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('page'), pageId: zId }),
    z.object({ kind: z.literal('section'), index: z.number().int() }), // 本页章节
    z.object({ kind: z.literal('missing') }),                          // 无目标：可保存，发布需处理
  ]),
  showCount: z.boolean(),       // 默认 false（M05-R05）
});
```

- **模块只有三类**（目录 / 章节 / 展列），对应 M05-R03–R07 的三种取材方式；不设「自由 HTML 模块」，那会让源码级定制与内容模型混在一起（M09 要求源码变更走 Skill 与声明）。
- `follow` 与 `fixed` 是判别联合而非 `mode` 字段 + 可选数组：M05-R04 要求「跟随切固定保留当前展示结果」，实现时先解析出当前作品列表再落成 `fixed`，数据结构上不保留"半固定"状态。

### 6.4 Project（`project.json`）

```ts
export const zProject = z.object({
  schemaVersion: z.literal(1),
  site: z.object({
    name: z.string(),
    author: z.string(),
    sourceLocale: zLocale,        // 作者原文语言；缺语言的内容回退到它
    locales: z.array(zLocale).min(1),
    preset: z.string(),           // 模板预设名，引用 templates/ 下的目录名
    favicon: z.string().nullable(),
    footer: zLocalized(z.string()),
    basePath: zBasePath,          // 部署子路径，缺省 ""（ADR-0016 / D-068）
  }),
  settings: z.object({
    params: z.object({ enabled: z.boolean() }), // 站点级整体开关（M08-R05）
  }),
  navigation: z.array(z.object({
    pageId: zId,
    label: zLocalized(z.string()),
    order: z.number().int(),
  })),
  addresses: z.record(zLocale, z.record(zId, z.string())), // P-3
});
```

`addresses` 的形状是 `{ [locale]: { [entityId]: slug } }`：一层语言、一层实体 id。**不是**平铺的 slug 池，也不是 `{ [slug]: entityId }`——后者在「同名不同语言」时无法表达（D-021 允许同名）。撤下页面的条目**保留**，不因为 `withdrawn: true` 被删（ADR-0016 / D-069）。

`basePath` 的约束（`zBasePath`，ADR-0016 / D-068）：空串，或以 `/` 开头、不以 `/` 结尾，只含路径安全字符（小写字母、数字、连字符，与 I-02 同集，另允许 `/` 分隔）；不合法按 schema 诊断拒绝，**不新增诊断 code**。它是站点的部署属性，不是某次构建的参数。

---

## 7. 不变量（必须由校验器保证，不是 schema 保证）

跨字段、跨文件的约束 zod 表达不了，单独列成可测条目。每条都要有对应测试与诊断 code（G-03 编号）。

| # | 不变量 | 来源规则 | 违反时的行为 |
| --- | --- | --- | --- |
| I-01 | 同一语言内地址唯一；不同语言允许同名 | D-021 / M08-R01 | 拦保存，不自动加序号 |
| I-02 | 地址只用小写字母、数字、连字符；≤60 字符；不含域名与斜杠 | M08-R01 | 拦保存并给改写提示 |
| I-03 | 标题/名称的显示字符 ≤20（字素计数） | M03-R01 / M04-R01 | 拦保存，不自动截断 |
| I-04 | 被任何组照、合集、页面引用的 Asset 不可删除 | 早期规则（素材仍被引用不可删） | 拦删除，列全部引用位置 |
| I-05 | 一张照片可进多个组照，但每组各自的 `members` 顺序独立 | M04-R02 | 保存时按组校验，不做全局排序 |
| I-06 | `coverAssetId` 若存在，必须在 `members` 里 | M04-R02 | 拦保存 |
| I-07 | 子页地址必须以父页地址 + `/` 开头（同语言） | M08-R02 | 父页改地址时在「同表」列出联动子页并要求确认 |
| I-08 | 组照 `members` 长度为 1 时：可保存、可排除出站；若曾公开则暂停本次发布 | M04-R05 | 发布检查阻塞，不静默沿用旧图 |
| I-09 | `Page.kind=detail-preset` 至多一个 | M01-R02 | 拦保存 |
| I-10 | `navigation[].pageId` 必须存在且页面未被删除 | M08-R04 | 拦保存，不自动清理 |
| I-11 | `Module.follow.collectionId` 必须存在；删除合集前先安置引用 | M05-R03 | 拦删除并列出引用页面 |
| I-12 | `params.enabled=false` 时渲染层不得输出空参数容器 | M08-R05 | 渲染快照断言（不是保存拦截） |

---

## 8. 已关闭的待决项（2026-10-18 冻结）

| # | 问题 | 影响范围 | 结论 |
| --- | --- | --- | --- |
| Q-01 | 内容正文是否要支持「多语言各写一份」？ | Asset.text / Work.text / Page.intro / footer | **已定（D-032）**：结构留 `Localized<string>`，首版只填 `sourceLocale` |
| Q-02 | 显示字符计数用字素簇还是码点？ | I-03 | **已定（技术默认）**：字素簇（用户感知一致），单点封装在 `countCharacters()`，将来换口径只改一处 |
| Q-03 | 自定义文字栏的「同名」判定按 label 还是 key？ | M03-R05 | **已定（技术默认）**：按 key 判重，UI 按 label 展示 |
| Q-04 | `sceneNotes` 的键是 assetId 还是「组内序号」？ | M03-R04 | **已定（技术默认）**：assetId（成员移出后自然失效，序号会错位） |
| Q-05 | 一张照片的「单图身份」被两个 single Work 引用合法吗？ | I-04 附近 | **已定**：不合法，校验器给唯一约束错误 |
| Q-06 | 合集是否需要「排序权重」跨层？现在只同级 order | M05-R01 | **已定**：同级 order 够用；跨层排序会让移动操作产生大批重排 |

---

## 9. 与 PRD 模块的映射（抽查用）

| PRD 规则 | 落在哪个字段 / 哪条不变量 |
| --- | --- |
| M02-R05 不按文件名判重 | `Asset.sha256` 唯一 |
| M03-R03 单图身份全局同步 | P-5（关系而非标志位） |
| M03-R04 场景补充不替换正文 | `SeriesWork.sceneNotes` |
| M04-R01 整组与照片正文分开 | `Work.text` 与 `Asset.text` 并存 |
| M04-R02 同图多组、封面 | `members` + `coverAssetId` |
| M05-R01 合集成员引用而非复制 | `Collection.workIds` |
| M05-R03 默认跟随含下级 | `zGallerySource.follow.includeDescendants` |
| M05-R06 目录目标可为页面或本页章节 | `zCatalogEntry.target` 判别联合 |
| M08-R01 地址 60 字符 / 共用名字池 | `Project.addresses` + I-01 / I-02 |
| M08-R05 参数可开关、不伪造 | `params` + `zExifSummary.readOk` |
| M07-R07 搬迁后仍可用 | 一切路径相对项目根 |

---

## 10. 冻结条件

本文从「草案」转「冻结 v1」需要同时满足：

1. §8 的 Q-01～Q-06 全部有结论（或明确标注「首版不做，结构保留」）。
2. §7 的 12 条不变量每条都在 `packages/core-schema/tests/invariants.test.ts` 有对应测试。
3. `zProject` 能完整描述 G-02 定义的目录结构与 G-08 定义的产物指纹。
4. 至少一个真实样本项目通过全部校验（`fixtures/normal`）。
