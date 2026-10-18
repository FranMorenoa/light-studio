---
title: ADR-0016 P3 `compose` / `site-runtime` 开工前的契约收口
summary: P3 渲染链（L6 `compose` + L7 `site-runtime`）开工前的只读调研查出：十处冻结正文互斥或漏写、四个共享形状全仓没有定义、两条依赖边与门禁不一致、`site-runtime` 用 React 与工具链禁令冲突、构建期拿 manifest 摘要的顺序没有定。本 ADR 一次裁定：D-067 正文十处订正、D-068 `basePath` 字段化、D-069 撤下与旧地址页的语义与数据来源、D-070 十一个共享形状归 `core-schema`、D-071 依赖边（`compose`→`media`、两包→`i18n`）、D-072 `site-runtime` 的 React 例外、D-073 构建期两阶段与 `manifestDigest` 口径
status: accepted
date: 2026-10-18
deciders: 主会话（P3 开工前的四份只读调研）
sources:
  - docs/specs/build-output.md
  - docs/specs/data-model.md
  - docs/specs/template-contract.md
  - docs/architecture/packages.md
  - docs/dev/toolchain.md
  - docs/ROADMAP.md
---

# ADR-0016 P3 渲染链开工前的契约收口

## 1 背景

P3「渲染链」是阶段 1 第二批的第三段，单工作树，写 `packages/compose`（L6）与 `packages/site-runtime`（L7）。两个包现在都是阶段 0 空壳（`src/index.ts` 只有 `export {};`，`package.json` 无依赖），而他们的公开面在 `packages.md` §5.8 / §5.9 已经写了签名——调研发现这些签名引用的形状、路径口径、依赖边大多没有落地。

四份只读调研（不写文件）交叉核对后，问题归成四类：

1. **冻结正文自相矛盾**：`build-output.md` 内部四类/五类输入指纹并存；落盘形态写了 `about.html` 而 D-030 早已定 `<slug>/index.html`；旧地址页的位置有两种读法。
2. **形状没有定义**：`ComposedSite` / `ComposedPage` / `ComposeInput` / `SlotAssignment` / `RenderedPage` / `AssetArtifactFile` 全仓只有引用、没有字段；`SiteManifest` 与 `ArtifactFreshness` 同样只有签名。
3. **依赖边与门禁不一致**：`packages.md` §5.8 写了 `media` 而 §3 分层表 L6 不含 L1；`compose` 要导出 `SiteManifestSchema: z.ZodType` 但 toolchain 只给 `core-schema` / `templates` 批了 zod；`site-runtime` 要 `react` 而 toolchain 写「内核包不得有 React」。
4. **构建期顺序没定**：`RenderContext.manifestDigest` 要用 manifest 摘要，可 manifest 里的 `pages[].bytes` / `sha256` 只有渲染完才知道。

这些都不该由写树的会话猜——猜错的代价是两个包各定义一半形状，汇流时再拆。本 ADR 在树开工前一次裁定。

## 2 决定

### D-067 冻结正文的十处订正

**结论**（全部是**订正**已拍决定在正文里的旧写法，不改变任何已拍决定本身）：

1. `build-output.md` §3 字段表的 `Scope` 由四个值补成五个（加 `assets`）。五个 scope 的权威在 §4.3 表与 ADR-0002，字段表漏一个。
2. `ARCHITECTURE.md` §11.6「manifest 记四类输入指纹」改为「五类」。
3. 页面落盘形态一律 `<slug>/index.html`（D-030）：`build-output.md` §2 目录树、§3.1 `path` 示例、§8 表的相对路径示例里的 `about.html` / `works/x.html` 全部改目录式。
4. `build-output.md` §2 目录树删掉 `moved/…` 与 `withdrawn/…` 两个子目录行：两类页面都落在**各自 slug 的 `<slug>/index.html`**，不另开目录（旧 URL 必须可访问，见 D-069）。
5. `build-output.md` §3.1 `id` 行补语义：`page` / `moved-alias` / `withdrawn` 用 `Page.id`，`detail` 用 `Work.id`（作品详情页不是 `Page` 实体，`detail-preset` 只是版式预设）。
6. §3.1 `address` 行补：`detail` 取 `Project.addresses[locale][workId]`；其余取 `[pageId]`。
7. §3 字段表 `inputCounts` 写明口径 = **去重后的实体数**（不是引用次数）；`warnings` 写明 = 本次构建非阻塞诊断按 `code` 计数，不存 `params` 与文案。
8. §4 的 `renderer` scope 写明：它没有文件，`sourceFingerprints.renderer = sha256Hex('v1\n' + renderContractVersion + '\n' + toolVersion + '\n')`，**不套** `scopeDigest(files(scope))`；其余四个 scope 仍走 `scopeDigest`。§4.3 表末加一句「`renderer` 是唯一没有文件列表的 scope」。
9. §5 的 `unknown` 触发条件写明：`schema-version` = 产物 `schemaVersion ≠ 1`；`tool-version` = 产物 `toolVersion` 与当前工具版本**任意不等**（semver 主/次/补丁任一不同都可能改变渲染）。`renderer` scope 变化仍按 `stale`。
10. §9 旧地址页/撤下页的「产物位置」两格改为「**旧 slug** 的 `<old-slug>/index.html`」与「**原位 slug** 的 `<slug>/index.html`」，并补来源：旧 slug 来自上一次产物 manifest（见 D-069）。

**为什么**：这十处里没有一条是新决策，全是「正文没跟上已拍的 D」或「正文自己写了两遍」。P1 的 D-061 与 P2 的 ADR-0015 各做过一次同类订正，本条的教训同上一轮：**冻结正文的旧表述不会自己跟着后来的 D 走**，每轮收口要顺手 grep 相关关键词。

### D-068 `basePath` 是 `project.json` 的字段

**结论**：

1. `data-model.md` §6.4 的 `zProject.site` 增加 `basePath: z.string().default('')`，约束：空串，或以 `/` 开头、不以 `/` 结尾、只含路径安全字符（`zBasePath`）。不合法时按 schema 诊断拒绝，**不新增诊断 code**。
2. `build-output.md` §8 的「可选绝对前缀」来源写明是 `project.site.basePath`（不是构建参数）；manifest `site.basePath` 与 `RenderContext.basePath` 都取该字段，缺省 `''`。
3. `template-contract.md` §9 的「`basePath` 由构建参数统一加」改为「由 `project.site.basePath` 经 `resolveHref` 统一加」。

**为什么**：`build-output.md` §3 与 §8 两处早就写 `project.site.basePath`，`data-model.md` 却没有这个字段——照 data-model 实现，子路径部署这条路径没有输入。放构建参数（`--base-path`）的替代方案被否：① manifest 要记 `site.basePath`，参数化会让「同一份项目文件 + 不同参数」产出两份互不认识的产物；② Studio 与 Skill 需要读到同一个值，参数只是 CLI 的；③ 部署前缀是站点的属性，不是某次构建的属性。

### D-069 撤下与旧地址页：`Page.withdrawn` + 上一次产物 manifest

**结论**：

1. **撤下**用 `Page.withdrawn: z.boolean().default(false)` 表达；地址**保留**在 `Project.addresses`（「撤下」不等于「该语言未发布此页」）。`withdrawn` 页面不进导航、不进 sitemap，产物 `kind: 'withdrawn'`、`indexable: false`；恢复公开 = 置回 `false`，地址不变（`build-output.md` §9 已写）。
2. **旧地址页 `moved-alias` 的来源**不新增项目字段：以上一次产物 `dist/<locale>/site-manifest.json` 里**同 `id`** 的 `address` 为准，与当前 `address` 不同则生成，落在旧 slug 的路径上。没有上一次产物（首次构建、`dist` 被删）时不生成，**不报错**。
3. **保留最近 2 次发布**（D-034）的落地方式：生成新产物时，把上一次 manifest 里的 `moved-alias` 条目**结转**进 `pages[]`——它们天然带着旧地址；更早的条目不再结转，由用户显式清理。
4. `data-model.md` §6.2 的 `zPage` 增加 `withdrawn`（默认 `false`），并在 §6.4 的 `addresses` 说明后补一句「撤下不删地址；没有地址 = 该语言未发布此页」。
5. `PageArtifact` 的 `id` / `address` 语义按 D-067 第 5、6 条；`moved-alias` 的 `id` 指向**新地址所在页**（`build-output.md` §3.1 原文），`address` 填**旧 slug**。

**为什么**：旧地址页必须知道「旧 slug」，而当前 `addresses` 只存现值——改名一落地旧值就被覆盖了。三个候选里：① 项目文件加 `addressHistory` 是新增用户可见 schema，且要写迁移；② 让 `moved-alias` 从 Git 历史推，违反「结论只读、不碰 Git」；③ 读上一次产物 manifest——`dist` 本来就有上一版、`publish-record.json` 与 `.trash/` 也依赖它，D-034 的「最近 2 次发布」恰好可以靠结转表达。取 ③。

### D-070 十一个共享形状归 `core-schema`

**结论**：

1. `core-schema` 新增（纯形状 + zod schema，不含算法）：`SourceFingerprintScope`（五值联合）、`SiteManifest`、`PageArtifact`、`AssetArtifact`、`AssetArtifactFile`、`ComposedSite`、`ComposedPage`、`ComposeInput`、`RenderedPage`、`SlotAssignment`、`ArtifactFreshness`，连同 `SiteManifestSchema` / `PageArtifactSchema` / `AssetArtifactSchema`。
2. `compose` 与 `site-runtime` 只从 `core-schema` **转发**这些类型并实现函数；两个包都**不新增**跨包共享形状（D-052 的原文）。
3. `compose` **不再依赖 zod**：`packages.md` §5.8 的 `SiteManifestSchema: z.ZodType<SiteManifest>` 改为「从 `core-schema` 转发」，第三方依赖仍为零。这条替代「按 D-065 先例给 compose 批 zod」的候选方案。
4. `AssetArtifact` 的唯一形状 = `build-output.md` §3.2；`media` 的 `RenderVariantsResult` 不回填 `assetId` / `usedBy`，二者由 `compose` 组装（`media` 不新增该类型）。
5. `ComposedSite` 的最小字段集（以签名已暗示的为准，实现可加字段但不能改语义）：`{ locale, sourceLocale, preset, pages: ComposedPage[], assets: AssetArtifact[], manifest: SiteManifest, blocking: Diagnostic[] }`；`ComposedPage` 至少含 `{ id, kind, address, path, title, page?: Page, work?: Work, modules: Module[], outputs?: ... }` 由树按模板契约所需补齐并在 `docs/records/` 手记里列出最终形状。
6. `RenderedPage = { kind, path, html: string }`；`SlotAssignment = { slot: SlotName, modules: Module[] }`（`page.hero` / `page.footer` 等无模块插槽给空数组）。

**为什么**：`packages.md` §5.8 / §5.9 的签名引用了它们，但全仓没有定义——`compose` 与 `site-runtime` 在同一棵树里写，如果各写一半，第二个消费方（`skill-cli`、`apps/site-runtime`、阶段 2 的 Studio）就要在两份形状里选。D-052 已经定「跨包共享形状只能来自 `core-schema`」，`SiteManifest` 与 `AssetArtifact` 是产物契约的实体（`build-output.md` 定义），天然属于 L0。`core-schema` 已经持有全部实体 schema 与 `Conclusion`，把产物形状放它旁边，`compose` 的 zod 争议随之消失。

### D-071 依赖边：`compose` → `media`，两包 → `i18n`

**结论**：

1. `packages.md` §3 的 L6 行由「L0、L2、L3」改为「L0、L1（`media` 的计划件）、L2、L3」；§5.8 依赖行保留 `media`，并写明「只取 `readImageMeta` / `planVariants` 的计划与元数据，不生成派生图」。
2. `compose` 与 `site-runtime` 都可以依赖 `i18n`（ADR-0004 的被依赖名单早已包含两者）：§3 的 L6 / L7 行与 §5.8 / §5.9 依赖行补 `i18n`；`packages/.dependency-cruiser.js` 的 `compose.allowed` / `site-runtime.allowed` 同步加 `i18n`。
3. `site-runtime` 用 `i18n` 只做两类事：旧地址页 / 撤下页的固定文案、`lang` 与回退文案；模板契约 §9「文案只用 `i18n` 的预置键」在这里闭合。
4. `packages/i18n/src/messages/{zh-CN,en}/ui.json` 补四个键：`ui.page.moved.title`、`ui.page.moved.body`、`ui.page.withdrawn.title`、`ui.page.withdrawn.body`（P3 写范围内）。

**为什么**：`packages.md` §5.8 自己写了 `media`（`AssetArtifact` 的宽高与档位来自 `media` 的计划），而 §3 分层表漏了 L1——门禁按 §3 生成，照 §5.8 实现必红。`media` 是 L1，在 `compose`（L6）之下，加这条边不构成「下层依赖上层」。`i18n` 同理：ADR-0004 允许、§5.8 / §5.9 的依赖列漏写，照着漏写实现，旧地址页的「已移至新地址」就没有合规的文案来源。

### D-072 `site-runtime` 是 React 禁令的唯一例外

**结论**：`toolchain.md` §4.2 的「内核包（`packages/*`，除 `ui-*`）不得有 React / Next 依赖」改为「除 `site-runtime` 外，内核包不得有 React / Next 依赖」——`site-runtime` 渲染 HTML 用 `react` + `react-dom/server` 的 `renderToStaticMarkup`（版本沿用 §4.3 的 `react` / `react-dom` 19.3.1、`@types/*` 19.3.0），`packages.md` §5.9 依赖列已这样写。不得使用 `react-dom/client`、`next` 或任何浏览器端 React 能力。

**为什么**：`packages.md` §5.9 的依赖列与 toolchain §4.2 的禁令直接互斥。选「React 例外」而不是「自研字符串渲染」：模板契约是 JSON 声明式，渲染需要组合嵌套、转义、`dangerouslySetInnerHTML` 之类的边角，React 的 `renderToStaticMarkup` 是纯字符串、无副作用、可测，且 `apps/site-runtime`（Next）本来就在 React 生态里；自研字符串拼接会在 XSS 转义与 `lang`/`hreflang` 上重复造轮子。代价只有一条：`react` 进内核依赖（仍在白名单与 ≤4 上限内）。

### D-073 构建期两阶段：骨架 manifest → 渲染 → 回填

**结论**：

1. 顺序固定为：`composeSite(input) → ComposedSite`（内含 manifest **骨架**：不含 `pages[].bytes` / `pages[].sha256` / `builtAt` / `warnings`）→ `site-runtime` 逐页渲染（`RenderContext.manifestDigest` = **骨架**的 `canonicalJson` 摘要）→ `compose.finalizeManifest({ composed, rendered, sha256Hex, builtAt }) → SiteManifest`（回填 `bytes` / `sha256` / `builtAt` / `warnings`）。
2. `manifestDigest` 只覆盖骨架、不随页面字节变化；`publish-record.json` 的 `manifestDigest` 按**最终** manifest 序列化算——两者是不同口径，`build-output.md` §10 与 `packages.md` §5.8 / §5.9 均写明。
3. `packages.md` §5.8 公开面在 `composeSite` 后补 `finalizeManifest`；§5.9 `RenderContext.manifestDigest` 注明取骨架摘要。`serializeManifest` 仍只做 `canonicalJson`，不参与摘要计算本身。

**为什么**：`RenderContext.manifestDigest` 与 `pages[].bytes/sha256` 互为输入——渲染色要 manifest 摘要，字节要渲染完才有。不分两阶段就只能让 `site-runtime` 自己算 manifest（越界）或让 `compose` 渲染（越界）。骨架摘要还有好处：它只随「取哪些页、哪些资产、哪些模板、哪些指纹」变化，正是 renderer 需要的「本次产物的身份」。

## 3 同步改动

1. `docs/specs/build-output.md`：D-067 的十处、D-069 的 §9 来源说明。
2. `docs/specs/data-model.md`：§6.2 `zPage` 加 `withdrawn`；§6.4 `site.basePath` 与 `zBasePath`；`addresses` 说明补「撤下不删地址」。
3. `docs/specs/template-contract.md`：§9 的 `basePath` 来源一句（D-068）。
4. `docs/architecture/packages.md`：§3 的 L6 / L7 行；§5.8 / §5.9 的依赖行、公开面（`SiteManifestSchema` 转发、`finalizeManifest`、`manifestDigest` 口径、共享形状来自 `core-schema`）；§10 的 P-Q 说明若涉及时补一句。
5. `docs/dev/toolchain.md`：§4.2 的 React 禁令例外（D-072）。
6. `docs/ARCHITECTURE.md`：§2 追加 D-067～D-073；§11.6「五类」；§13 新增 Round 20。
7. `docs/ROADMAP.md`：§2 与 §4.3.2 记 P3 开工前的契约收口；§4.3.2 的 P3 行补「依赖已收口」。
8. `packages/.dependency-cruiser.js`：`compose.allowed` 加 `media` / `i18n`；`site-runtime.allowed` 加 `i18n`（D-071）。
9. `docs/specs/README.md`：§6 决策表追加 `ADR-0016` 行。

## 4 验证

1. `pnpm docs:check` 八条全绿（索引收录新 ADR）。
2. `pnpm check` 不回归（本轮只改文档与门禁 allow 列表；`deps:check` 在 P3 树里接上真实 import 后再验）。
3. 可 grep 的落地证据：`basePath` 在 `data-model.md` 与 `build-output.md` 同时出现；`withdrawn` 在 `data-model.md` 的 `zPage` 里；`SiteManifestSchema` 在 `packages.md` §5.8 写成「从 core-schema 转发」；`media` 在 §3 的 L6 行；`i18n` 在 §5.8 / §5.9 依赖行；`renderToStaticMarkup` 在 §5.9 与 toolchain §4.2 的例外句里。

## 5 被否决方案

- **让 P3 树在实现里顺手定形状、汇流时再补 ADR**：两个包共享形状，谁先写谁定；等汇流再改，测试与公开面都要返工，且第二个消费者（`skill-cli`）会照错的形状写。
- **给 `compose` 批 zod（照 D-065 先例）**：能跑，但会把「产物契约的形状」再拆到 L6，`skill-cli` 与 Studio 读 manifest 时又要从 `compose` 拿类型；放 `core-schema` 一次解决。
- **`basePath` 用构建参数**：见 D-068 的三条代价。
- **旧地址加 `addressHistory` 字段**：新增用户可见 schema + 迁移器，而 `dist` 里已有上一版产物可用；D-034 的「2 次发布」也正好用 manifest 结转表达。
- **`site-runtime` 改自研字符串模板**：见 D-072。
- **一次渲染完再补 manifest，把 `manifestDigest` 改成两遍渲染**：渲染两遍在 P3 就是 2× 时间，且预览与正式产物的 `inputs` 一致性（D-013）更难保证。
