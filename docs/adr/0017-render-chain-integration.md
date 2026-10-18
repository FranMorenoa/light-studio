---
title: ADR-0017 P3 渲染链工作树交付的契约裁定
summary: P3 工作树（`feat/d-render-chain`，9 提交 / 57 文件 / 690 用例）交付后手记列了 A-01～A-24 二十四个待裁点。本 ADR 逐条裁定并区分三类：契约正文与已实现行为互斥（D-074 `compose` 不接模板束、D-075 `SlotAssignment` 归 `site-runtime`、D-076 补四个诊断 code、D-077 沙箱定 `node:vm`、D-083 四处正文订正）；数据与签名不完整（D-078 目录计数、D-079 `usedBy` 口径、D-080 导航投影、D-081 `toolVersion` 注入）；测试与文案纪律（D-082 条数由契约表推导）。契约优先、不为实现方便改契约，唯 A-10 渲染数据契约留待 P4 前单独定。
status: accepted
date: 2026-10-18
deciders: 主会话（P3 汇流，手记 A-01～A-24 逐条）
sources:
  - docs/records/2026-10-18-D-工作树手记.md
  - docs/specs/build-output.md
  - docs/specs/diagnostics.md
  - docs/specs/template-contract.md
  - docs/architecture/packages.md
  - docs/dev/testing.md
  - docs/ARCHITECTURE.md
---

# ADR-0017 P3 渲染链工作树交付的契约裁定

## 1 背景

P3「渲染链」单工作树 `E:\project\code\Photography\render-chain-D`（分支 `feat/d-render-chain`，起点 `ddb0fb8`）交付 9 个提交：`core-schema` 的共享形状与三个 schema、`compose` 的引用闭包/产物清单/五类指纹/manifest 回填、`site-runtime` 的插槽/路径/srcset 与 React 渲染入口 + `node:vm` 沙箱、minimal 夹具与集成用例。`pnpm check` 57 文件 / 690 用例 / 24.5s 全绿。

树交回时手记（`docs/records/2026-10-18-D-工作树手记.md`）列了 A-01～A-24 二十四个待裁点。主会话逐条核对源码与冻结正文后，归成四类：

1. **契约正文与实现互斥**：`compose` 的摄入形状带模板束、`SlotAssignment` 被放进 L0、`template.missing_layout` 的 `targets` 只有 `artifact`、沙箱机制 `worker_threads` vs `node:vm`、`compose` 声明了未使用的依赖。
2. **借码与缺码**：作品缺失借 `work.missing_asset`、合集成环借 `collection.has_children`、layout 内重复插槽借 `slot_unknown`、渲染器结果异常借 `renderer_escape`——四种借码都会让 CLI 文案与用户该做的动作错位。
3. **数据与签名不完整**：目录条目缺 `count`、`usedBy` 混用页/作品 id、`computeFreshness` 自己读版本、地址→路径的 `index` 特例散落两处。
4. **正文笔误与测试纪律**：`testing.md` 的样本作品文件名写成 `<slug>.md`、i18n 测试把条数写死、布局内重复插槽的 `location` 值没有约定。

裁定原则：**以契约为准**；契约没写时按 ADR-0001（`checks.md` §5 是 `Conclusion` 唯一权威）/ ADR-0002（失败可归因、警告不阻塞）的既有取向补；**不为实现方便改契约**，只有「实现证明了契约自相矛盾」才订正正文。用户已授权技术细节由智能体按长期最优决定。

## 2 决定

### D-074 `compose` 不接触模板束

**结论**：`ComposeInput` 删除 `template` 字段与 `TTemplate` 泛型；`composeSite` 只遍历 `Page.modules`、展开 `follow`/`fixed`、产 `ComposedSite`。「模板是否接受某模块」「`contractVersion` 是否兼容」由编排层在 `loadTemplate` 之后用 `checkSwapCompatibility` / `slot.accepts` 校验。`packages.md` §5.8 的签名注释同步。

**理由**：P3 实现为了让 `follow` 展开知道目标页模块是否被模板接受，把 `TemplateBundle` 塞进 `ComposeInput`——这让纯函数包依赖 L3 的形状与加载结果，`compose` 的依赖表也跟着从「L0 + L4」膨胀到含 `templates`。编排层本来就要加载模板（`RenderContext` 需要 `templateId` 与 `manifestDigest`），校验挪过去只多一行，换来内核包保持纯函数、单测不需要构造模板束。

### D-075 `SlotAssignment` 归 `site-runtime`

**结论**：`SlotAssignment { slot, blocks }` 定义在 `packages/site-runtime`；其 `slot` 字段类型 `SlotName` 仍归 `templates`（L3）。`packages.md` §5.8 的「十一个共享形状」去掉它，`core-schema` 的 `artifacts.ts` 不再定义它。

**理由**：D-070 把它列进 L0 时只看了「两包共用」，漏了「字段类型来自 L3」——放 L0 会让零运行时依赖的 `core-schema` 反向依赖模板契约，`deps:check` 必然红。`site-runtime` 在 L6，同时依赖 `templates` 与 `core-schema` 是合法边。

### D-076 诊断补四个 code（46 → 50）与一处 `targets` 放宽

**结论**：

1. 新增 `work.missing { workId, field }`（`targets: ['work']`），取代借用的 `work.missing_asset`。
2. 新增 `collection.cycle { collectionId, count, ids }`，取代借用的 `collection.has_children`。
3. 新增 `template.slot_duplicate { templateId, slot, location }`：同一 layout 内同名插槽出现两次（`location='layout'`）——「重复」与「未知」是两种修法。
4. 新增 `template.renderer_invalid { templateId, reason }`，`reason` ∈ `syntax` / `render.missing` / `render.return` / `script.result` / `data.not-serializable`。
5. `template.missing_layout` 的 `targets` 由 `['artifact']` 放宽为 `['artifact', 'page']`：已知命中页时指向 `page/<pageId>`，未知时仍给 `artifact/…`。
6. `DIAGNOSTIC_CODES` 由 46 条变 50 条；四个 code 都在既有段内（`work` / `collection` / `template`），不新增第 10 段。

**理由**：借码不是省事而是把修复动作指向错的对象——`work.missing_asset` 的文案会让用户去补图片，实际该补的是作品；渲染器语法错误报 `renderer_escape` 会误导用户以为模板越权。四个新 code 的 `params` 全部用既有键名风格（`lowerCamelCase`，集合型参数用排序后逗号串 + 同名 `Count`，D-046）。

### D-077 渲染脚本沙箱定为 `node:vm`

**结论**：`template-contract.md` §12 的机制由 `worker_threads` 改为「独立 `vm` 上下文、同步执行、5s 超时」；明确 `node:vm` **不是安全边界**，只防模板写错与死循环拖死构建；四条约束（不传 `fs`/`net`/`child_process`、不暴露 `require`/`process`/`import()`、输出必须是字符串片段、越权即 `template.renderer_escape`）不变。真隔离（worker / 权限模型）留作未来实现选项，换实现不破坏契约。

**理由**：首版每次渲染起一个 worker 的启动与序列化成本，与「模板是用户自己项目里的代码」这一威胁模型不匹配——这里防的是作者写错，不是不可信第三方。`vm.Script` 的 `timeout` 对同步脚本有效，而 `renderer.mjs` 按契约只允许同步 `render`，实现与约束自洽。

### D-078 `ComposedCatalogEntry.count`

**结论**：目录条目带 `count: number | null`。目标页首个非 `catalog` 模块是 `follow` 时，取所解析合集 `workIds.length`；否则 `null`。`site-runtime` 只在模块开 `showCount` 且 `count !== null` 时输出 `<span class="tpl-count">N</span>`。

**理由**：目录条目的「N 件」不能由渲染层自己数（它只拿到条目，没有合集全集），也不能让模板读 `workIds`（越权）。`null` 与 `0` 必须区分：`0` 是空合集，`null` 是没开计数——混用会让「空合集」显示成「未计数」。

### D-079 `AssetArtifact.usedBy` 用产物 id

**结论**：`usedBy` 收集引用该素材的**产物 id**：正页/旧地址页/撤下页填 `PageArtifact.id`（即 `Page.id`），作品详情页填 `Work.id`（detail 页的 `PageArtifact.id` 就是作品 id）。同一页多次引用只计一次，按 id 排序。`build-output.md` §3.2 的措辞同步。

**理由**：P3 实现把 `Page.id` 与 `Work.id` 混在一个数组，而正文原文只写「引用它的作品 id」——不写清会让人以为正页不该出现，或去猜数组里哪个 id 是页。产物 id 是**已存在的口径**（`PageArtifact.id` 的 kind 规则），不引入新概念。

### D-080 导航由 `compose` 投影

**结论**：新增 `ComposedNavEntry { pageId, label, order, path }` 与 `ComposedSite.navigation`。`compose` 从 `Project.navigation` 取条目，只保留 `kind='page'` 且有地址的页，按 `order` 排序，`path` 用该页地址算；`site-runtime` 直接消费，不重排、不筛选、不补文案（`label` 已按 locale 解析）。

**理由**：导航顺序是内容语义，不是渲染细节。P3 实现里 `site-runtime` 拿到 `ComposedSite.pages` 后自己筛 `kind`、按 `order` 排——两处各排一次，在「删页 / 换语言 / 改顺序」时必然不一致；而 `compose` 已经有全部页面与项目导航，投影一次最省。

### D-081 `computeFreshness` 收 `input.toolVersion`

**结论**：签名改为 `computeFreshness(manifest, current, { toolVersion })`，包内不再读 `package.json`；工具版本由 CLI / 编排层注入，写进 `unknown` 判定的比较项。

**理由**：纯函数不读盘才能单测与跨包复用；`package.json` 在打包后（`dist/`、全局安装、Electron 内）位置会变，读它等于把部署形态钉进内核。

### D-082 文案完整性由契约表驱动

**结论**：四个新 code 在 `zh-CN` / `en` 两份 `diagnostics.json` 各补一条，占位符与 `params` 键严格一致；`tests/unit/i18n` 的条数断言不写死数字，由 `DIAGNOSTIC_CONTRACTS.length` / `UI_MESSAGE_KEYS.length` 推导。

**理由**：写死「46 → 50」会让每次加 code 都改两处测试，且两边一起写错时测试仍绿；从单一契约表推导，加 code 只需改表与文案。

### D-083 四处正文订正

**结论**（都是「正文与已实现行为不一致」，不是新决定）：

1. `testing.md` §4.2 样本项目作品文件名 `<slug>.md` → `<ULID>.md`（作品文件名是 ULID，slug 只在 `project.addresses`）。
2. `packages.md` §5.8 `compose` 的依赖收窄为 `core-schema` + `project-io`；D-071 的 `media`/`i18n` 保留为**允许边**，本轮未用。
3. `build-output.md` §3.2 `usedBy` 措辞按 D-079。
4. `template-contract.md` §12 的「七条」笔误（实为四条）与沙箱机制按 D-077。

**理由**：不订正会让下一轮读者按错的文件名 / 依赖表 / 沙箱机制开工，而这三处都会被测试或 `deps:check` 当场打脸。

## 3 影响

- **代码**：`core-schema`（`artifacts.ts` 形状与 `pageArtifactPath`、`diagnostics.ts` 四个新 code）、`checks`（`DiagnosticParamsMap` 四条）、`i18n`（两份文案 + 测试）、`compose`（`ComposeInput` 去模板、`closure.ts` 换码、`compose-site.ts` 计数与导航、`freshness.ts` 签名、依赖收窄）、`site-runtime`（`slots.ts` 换码、`sandbox.ts` 加 `templateId` 与 reason、`page.ts` 导航/计数/路径）、`project-io`（`basePath` 读盘，ADR-0016 / D-068 的落地，本轮补实现）。
- **正文**：`diagnostics.md`（§6 四条 + 总数）、`build-output.md`（`usedBy`）、`template-contract.md`（§12）、`packages.md`（§5.8/§5.9 与计数）、`testing.md`（§4.2 与 50 条）。
- **决策表**：`ARCHITECTURE.md` §2 追加 D-074～D-083，D-070/D-071 行补注；§13 追加 Round 21。
- **进度**：`ROADMAP.md` §2 / §4.3.2，`AGENTS.md` 阶段行与决策范围。

## 4 未决

- **A-10 渲染器数据契约**：`renderer.mjs` 的 `render(data)` 究竟收到 `ComposedModuleData` 还是「模块 + 上下文」、`slot` 参数是否一并给出，P3 只实现了「收到模块 `type` + 数据」的最小版。这不是汇流阻塞项（纯声明式预设不依赖它），但**在 P4 `skill-cli` 的 `build` 编排定稿前必须单独开 ADR**，否则用户模板只能靠猜。已记入 `ROADMAP.md` §2 待拍板。
- **A-14 的延伸**：`AssetArtifact.files[].path` 与 `PageArtifact.path` 都只存相对路径，`basePath` 只在渲染时拼——已按 D-068 实现，若 P4 发现 `verify` 需要在没有渲染上下文时拼绝对路径，再议。

## 5 状态

`status: accepted`。代码、正文、决策表与进度四处已在 `feat/d-render-chain` 上同步；`pnpm check` 与 `docs:check` 全绿后 ff 并入 `main`。
