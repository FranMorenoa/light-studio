---
title: W16 S7 P3 v1 兼容与显式升级只读盘点证据说明
summary: 记录逐入口追踪的代码证据、契约对照、测试覆盖与缺口；区分代码直接观察、测试证据、文档政策、推断与未决决策，不裁决兼容窗口或退场
status: living
updated: 2026-11-09
sources:
  - docs/dev/w16-s7-p3-compatibility-inventory-plan.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/specs/project-layout.md
  - docs/specs/skill-commands.md
  - docs/specs/checks.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-block-page-style-design.md
---

# W16 S7 P3 v1 兼容与显式升级只读盘点证据说明

## 0. 结论摘要

1. **v1 的「只读」在打开、预览、检查三个入口成立**：三者都不写项目源文件，也没有把 `modules`/`layoutId`/`template` 改写成 `blocks[]` 的路径。打开与计划的字节不变有 E2E 证据。
2. **v1 并非整项目只读（已定政策的实现偏差）**：站点设置（含 `basePath`）、导航、页面建/复制/删/撤下、作品与合集建删，在 v1 项目上仍可写。D-227 与 `data-model.md` §11.3-5/6 已定「v1 维持只读、不得把未升级 v1 的默认写入实现为默认行为」，因此这是实现偏差（G01），不是待裁决的政策口径。
3. **项目文档保存不隐式升版；页面保存是另一套分派**：项目保存按当前文档 `kind` 选 schema 与 writer，`schemaVersion` 字面量使补丁无法升版（`state.ts:643-652`）。页面保存按「合并后 frontmatter 是否含 `layout`」选 schema（`state.ts:719-724`）：合法 v1 页必含 `modules`，加 `layout` 后被 `PageV2Schema.strict` 拒收、不写盘（原「单页变 v2」论断撤回，静态推导）；v1 项目里预先存在的 v2 页可被写回且跳过 block 草稿校验（G02 残余事实，仓内有用例、本轮未运行）。
4. **显式升级只在 Studio**：`/api/migration/plan` + `/api/migration/apply`，要求 `confirm` 与 `allowLegacyStyleFamily` 同时为真；CLI 没有迁移命令（契约明确不伪装）。计划只读、源变更拒绝、事务 preimage 与逆序恢复都有测试。
5. **事务恢复只是库能力**：`recoverProjectMigration` 没有产品入口；恢复 `writing` 事务会无条件用 preimage 覆盖，未检查崩溃后是否产生新编辑。
6. **升级后的项目被固定到不存在的 `legacy` 风格族**：仓内只有 `black-gold`（0 blocks / 0 compositions / 0 fonts / quarantined）。升级只得到中性 system 板块，无法采用设计板块，也没有切换族的入口。
7. **v2 的写入面远小于 v1**：页面与组合可写；素材导入、作品/合集、发布、导出、模板换版在 v2 均被版本门拒绝，其中导入/作品/合集的失败形态是 `precondition invalid-state`，不是明确的版本或只读提示。
8. **S7 未整体完成，生产未放行**：本盘点不改变 P3 窗口未决、P4 未审核、registry 0/0/0 与生产准入 0/101 的事实。

## 1. 方法与证据分级

本轮以「用户可触达入口」为单位，读代码分支、读测试断言、对照冻结契约；没有运行产品测试（本树无 `node_modules`），没有联网，没有访问其他工作树。证据等级定义见计划 §2.2：

- `code-observed`：本轮直接读到实现分支与写盘点；
- `test-evidenced`：仓内测试有对应断言，本轮读到用例；
- `doc-policy`：ADR/冻结规格的规定；
- `inference`：由代码与契约推出、无直接测试；
- `unverified` / `unknown`：无仓内证据。

矩阵中每条事实都带等级与引用；本文只展开关键链条，不重复矩阵全部字段。

## 2. 基线与保护面

| 项 | 值 | 来源 |
| --- | --- | --- |
| 分支 | `feat/w16-s7-p3-compatibility-inventory` | `git rev-parse --abbrev-ref HEAD` |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0` | `git rev-parse HEAD` |
| 继承交付 | 1,104 项（119 modified + 985 untracked） | `git status --porcelain -uall` |
| 状态清单哈希 | `06da21e141b387c045925b5ea6b929b0376ef0da2a33409f1d98fde03bbf443d` | 排序后 `sha256sum` |
| 工作树 `.lock` | 不存在 | `ls .lock` |
| `pnpm-lock.yaml` | `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad` | `sha256sum` |
| `package.json` | `930155f13ca1494005640b182f0931e1ca20246e75032342d116f191a3ae481b` | `sha256sum` |
| `black-gold/family.json` | `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`；0 blocks / 0 compositions / 0 fonts / `quarantined` | `sha256sum` + JSON 解析 |
| 依赖 | `node_modules` 不存在；Node 22.22.2、pnpm 12.14.0 可用 | `ls` / `node -v` / `pnpm -v` |

## 3. 识别与分派

### 3.1 两个版本常量

- `SUPPORTED_SCHEMA_VERSION = 1`（`packages/project-io/src/project.ts:12`）。这是 legacy 读写的版本上限。
- `LATEST_SCHEMA_VERSION = 2`（`packages/project-io/src/project-file.ts:59`）。只用于 `readProjectDocument` 的「过高版本」判定。

由此产生两条不同的读法：

| 函数 | v1 | v2 | 位置 |
| --- | --- | --- | --- |
| `readProject` | 解析成功 | `project.schema_too_new`（supported=1） | `project-file.ts:71-94` |
| `readProjectDocument` | 返回 `kind:'v1'` + rawText | 返回 `kind:'v2'` + rawText | `project-file.ts:100-144` |

### 3.2 CLI 的分派

`isBlockProject` 要求 `schemaVersion === 2` **且** `project.site.styleFamily !== undefined`（`packages/skill-cli/src/block-source.ts:31-37`）。分派结果：

| 命令 | v1 | v2 | 位置 |
| --- | --- | --- | --- |
| `build` | `loadLayers` + `composeSite` | `runBlockBuild` + `composeBlockPages` | `commands/build.ts:65` |
| `check` | legacy 规则 | block 规则 | `commands/check.ts:113` |
| `publish` | legacy 发布 | **无分派**，`loadLayers` 版本门拒绝 | `commands/publish.ts:178-183` |
| `export` | 版本门通过 | **拒绝** | `commands/export.ts:35-40` |
| `content` / `link` | 可用 | **拒绝**（删除前仅多做一次 block 引用检查） | `commands/content.ts:507-517` |

### 3.3 Studio 的分派

`loadStudioLayers`（`apps/studio/src/server/state.ts:838-856`）先读项目文档，两个分支的页面接纳逻辑**不对称**（G09）：

- **v1 项目打开** → `loadLayersTolerant` → `loadContentTolerant`，页面**只用 `PageSchema`**（`packages/skill-cli/src/project.ts:217`；`modules` 必填）。v1 项目里的 v2 页（无 `modules`）校验失败，被跳过并记入 issues（`project.ts:187-191`），映射进 state 的 problems（`state.ts:850-853`）——**不显示、有问题的记录**。
- **v2 项目打开** → `loadContentTolerant({skipPages:true})` 后逐页读 frontmatter，有 `layout` 用 `PageV2Schema`，否则用 `PageSchema`（`state.ts:884-887`）。v2 项目里的 v1 页（含 `modules`）经 `PageSchema` **静默接纳、不记问题**；两分支的坏页都跳过并记 issues（`state.ts:888-893`）。
- **页面被接纳 ≠ 页面可写**：写路径的分派见 §5.3。
- **迁移**：v1 项目含 v2 页时计划抛 `mixed-version`（`migration.ts:274-281`），错误在 Studio 被 `catch` 成 `ioFailure`（`server/migration.ts:37-39`），即 `errorKind: 'env'`——用户得到环境错误而非可修复的结构问题。

## 4. 打开、预览、检查：v1 只读成立的范围

### 4.1 打开

- `POST /api/open` → `StudioService.open` → `loadStudioLayers`；只设置 `activeRoot`、清空迁移计划与 revision（`state.ts:341-357`）。无写盘、无取锁。
- `GET /api/state` 每次重新读盘（`state.ts:359-388`），同样只读。
- **测试证据**：`tests/e2e/migration-recovery.spec.ts:160-190` 在 `open` 之前读取 project/page/asset 字节，`plan` 之后逐项比较，三者不变。这同时覆盖了 open 与 plan 的只读。
- **边界**：该证据只覆盖一个 v1 夹具的一次 open+plan；没有 mtime、`.txn` 残留、锁文件的断言（G14）。

### 4.2 预览

- Studio 的构建恒为预览构建：`preview:true`、只写 `dist/.preview`、`noCommit:true`（`state.ts:498-529`）。
- v1 走 `composeSite`（`build-shared.ts:223`），v2 走 `composeBlockPages`（`block-build.ts:68`）。
- 落盘只发生在 `distRoot` 下的 staging 与最终目录（`build-shared.ts:402-505`）。
- **没有专门断言**「预览构建后 v1 源文件逐字节不变」的测试；该保证由「构建只写 dist」的代码路径推出（`inference`，非 `test-evidenced`）。

### 4.3 检查

- `check` 不取锁、不写盘；`readOnly` 是常量 `true`（`commands/check.ts:192-193`）。
- v1 的 `CheckInput.project.schemaVersion=1` 且未设 `supportedSchemaVersion`，规则默认 supported=1（`check-input.ts:365-375`、`checks/src/index.ts:1370-1375`），所以不会对 v1 误报版本过高。
- v2 保存级检查不触碰项目字节、页面字节、mtime、dist、staging 有单测（`tests/unit/skill-cli/s4-readonly-check-matrix.test.ts:111`）。
- `checks.md` §6 规定 12 条规则全部只读可跑（`docs/specs/checks.md:186-198`），实现与契约一致。

## 5. 写入面：v1 可写、v2 收窄

### 5.1 写入口与锁用途

| 入口 | 位置 | 锁用途 | v1 | v2 |
| --- | --- | --- | --- | --- |
| `POST /api/save` project | `state.ts:425-451`、`:611-665` | 按版本：v2 为 `block-project` | 写 v1 | 写 v2 |
| `POST /api/save` page | `state.ts:672-742` | 同上 | 写 v1（无 layout） | 写 v2，跑 block 草稿校验 |
| 页面建/复制/删/撤下 | `content.ts:754-760`、`:934-940`、`PagesPage.tsx:152/193` | `pageWriteOptions` | 可写 | 可写 |
| 作品/合集建删 | `content.ts:406-410`、`:519-523`、`:621-625`、`:698-702` | 默认 `project` | 可写 | **拒绝** |
| 素材导入 | `import.ts:216-221` | 默认 `project` | 可写 | **拒绝** |
| 用户组合 | `compositions.ts:86-94` | `block-project` | **拒绝**（非 v2） | 可写（族须在生产 catalog） |
| 模板列表/换版 | `template.ts:91/137/180/243` | 无（只读 v1 项目） | 可用 | **schema 失败** |

写权限判定在 `packages/project-io/src/lock.ts:263-276`：`purpose === 'project'` 时支持版本为 1；`block-project` 时要求文档恰好为 v2。因此**任何忘记传 `purpose` 的写路径在 v2 上都会被拒绝**。

### 5.2 v1 写入的具体证据

- 保存 site：`tests/unit/studio/server/save.test.ts:383-405` 在 `tests/fixtures/typical`（v1）上保存 `site.author` 并读回成功。
- 导航：`save.test.ts:427-499` 在同一 v1 夹具上改写 `project.navigation` 并镜像回写页面 `inNavigation`。
- 页面生命周期：`content-write.test.ts` / `collection-write.test.ts` 均在 v1 夹具上覆盖建、删、撤下。
- 设置页：`SettingsPage.tsx:64-75` 保存 `{ site: { basePath } }`，未按 `schemaVersion` 禁用。
- 页面列表：`PagesPage.tsx:152` 删除、`:193` 撤下，未按版本隐藏。
- **没有测试**断言「v1 保存后 `schemaVersion` 仍为 1」（G13）；实现上 `state.ts:643-652` 按当前 `kind` 选择 schema 与 writer，不会升版。

### 5.3 页面保存的形状分派（G02，2026-11-09 返修收窄）

`applyEntityPatch` 的选择器是「补丁合并后是否含 `layout`」，不是项目版本（`state.ts:719-724`）：

```ts
const parsed =
  kind === 'work'
    ? WorkSchema.safeParse(merged)
    : 'layout' in merged
      ? PageV2Schema.safeParse(merged)
      : PageSchema.safeParse(merged);
```

完整链条必须分两种情形（本轮均为静态推导，未实跑 API）：

1. **合法 v1 页加 `layout` 补丁 → 拒绝，不写盘**。合法 v1 页必含 `modules`（`PageSchema` 必填，`packages/core-schema/src/page.ts:62`）；`readFrontMatter` 原样返回 YAML、不剥字段（`frontmatter.ts:28-47`）；`merged = {...front, ...patchFields}` 保留 `modules`（`state.ts:718`）；`PageV2Schema` 是 `.strict()` 且无 `modules` 键（`page.ts:98-110`），未知键拒收 → `parsed.success=false` → `schemaFailure` 返回（`state.ts:725-726`），`writeTextAtomic`（`:740`）不可达。**原「对 v1 项目页面发 layout 补丁会写出 v2 页面」的论断据此撤回。**
2. **v1 项目里预先已有 v2 页 → 可保存**。该页无 `modules`、含 `layout`，合并后仍过 `PageV2Schema`；block 草稿校验只在项目本身是 v2 时执行（`state.ts:728-738`），此处跳过；`writeTextAtomic` 写回（`:740`）。仓内证据：`tests/unit/studio/server/save.test.ts:172-217` 在 v1 typical 夹具（`helpers.ts:41`，`schemaVersion:1`）里预先写入 v2 页再经 `/api/save` 保存，断言成功、正文保留、不写回 `modules`（test-evidenced；**本轮未运行**）。项目仍是 v1，迁移计划随后以 `mixed-version` 拒绝（G09/Q08）。当前 UI 不给 v1 页面保存入口（`LegacyPageSummary` 只读），该路径是本地 API 形状分派的残余写面，归实现偏差，不构成政策许可。

### 5.4 v2 写入被拒的失败形态

`withWriteLock` 在 `blockedBy='version'` 时走 `failureForPermission`，该函数把版本阻断映射为 `preconditionError('invalid-state')`（`packages/skill-cli/src/lock.ts:43-52`），因为正常路径应由调用方先跑 `versionGate` 返回真正的版本错误。导入/作品/合集没有先跑版本门，于是用户在 v2 上看到的是 `precondition invalid-state`，而不是「版本不支持」或「只读」（G03）。

## 6. 显式升级链

### 6.1 计划

`planProjectMigration`（`packages/project-io/src/migration.ts:266-333`）：

1. `readProjectDocument`；已是 v2 → `{status:'already-v2'}`。
2. 读全部页面；发现 v2 页面 → 抛 `mixed-version`。
3. 项目转 v2：`site.styleFamily = {id:'legacy', version:'0.0.0-legacy', digest: sha256('legacy-style-family:'+preset)}`（`migration.ts:129-135`）。
4. 每个 v1 页面：`modules` → `system.legacy-module` 实例；正文 → `system.legacy-body`；`layoutId` → `legacy-layout` 实例；实例 id 由 `pageId:role:index` 稳定派生（`migration.ts:120-155`、`:157-228`）。
5. 产出每页 `sourceText/nextText/sourceSha256/nextSha256` 与 summary；`requiresLegacyStyleFamilyReview:true`。

计划只读：不写盘、不取写锁。Studio 把计划保存在实例内并绑定当前 root（`server/migration.ts:13`、`state.ts:353`）。

### 6.2 确认与执行

- 路由层要求 `{planId, confirm:true, allowLegacyStyleFamily:true}`，多余键或缺失一律 usage（`routes.ts:511-533`）。
- `applyProjectMigration` 先在锁内 `verifyCurrentPreimages`：逐文件比较 SHA-256 **且**原文；任一变化即 `conflict`，不写任何文件（`migration.ts:387-412`）。
- 事务顺序：写 `.txn/<id>/preimage/project.json` 与每页 preimage → 写 `.txn/<id>/manifest.json`（prepared）→ 标 writing → 逐页写 nextText → **最后**写 `project.json` → 写 `migrations/<id>/manifest.json`（applied）→ 标 committed（`migration.ts:453-481`）。
- 失败：按 files 逆序 `restorePreimage`，标 failed；恢复本身失败再抛 `transaction`（`migration.ts:483-497`）。
- UI：`BlocksStyleCard` 先取计划，显示页数与模块数，再显示「确认升级并保留恢复点」按钮；`client.applyMigration` 固定带 `confirm:true, allowLegacyStyleFamily:true`（`BlocksStyleCard.tsx:25-90`、`ui/data/client.ts:329-331`）。

### 6.3 测试覆盖

| 行为 | 证据 |
| --- | --- |
| 计划生成 legacy 块、保留正文与 layout 元数据 | `tests/unit/project-io/migration.test.ts:58` |
| 显式确认与源冲突 | `migration.test.ts:80`；`tests/e2e/migration-recovery.spec.ts:332-389` |
| 锁内应用、可读 v2、地址/正文/资产闭包 | `migration.test.ts:115`；`migration-recovery.spec.ts:160-230` |
| 中途崩溃逐字节恢复 | `tests/unit/project-io/migration-recovery.test.ts:126` |
| 恢复幂等、恢复后新编辑不被二次覆盖 | `migration-recovery.test.ts:158`、`:195` |
| 恢复后地址/正文/章节链接/原图闭包 | `migration-recovery.test.ts:217`、`:317-483` |
| 新进程读回 v2 | `migration-recovery.spec.ts:391-463` |
| Studio 计划只读、需确认 | `tests/unit/studio/server/migration.test.ts:26` |
| 陈旧计划被拒且不覆盖 | `tests/unit/studio/server/migration.test.ts:7` |

### 6.4 恢复

`recoverProjectMigration`（`migration.ts:501-522`）：

- `committed` → `already-committed`；
- `failed` / `recovered` → no-op（避免二次覆盖）；
- `prepared` / `writing` → 恢复 preimage，标 `recovered`。

三个限制：

1. **没有产品入口**：仓库内只有测试调用（`packages/project-io/src/index.ts:97` 导出，`grep` 其余命中都在 `tests/**`）。Studio 路由与 CLI 命令都没有恢复动作。
2. **恢复 writing 不检查新编辑**：`restorePreimage` 无条件按 preimage 覆盖（`migration.ts:375-385`、`:514-518`）。设计文档要求「回滚须确认迁移后新编辑的去向，不能直接用备份覆盖新内容」（`docs/dev/w16-block-page-style-design.md:184`）。测试只覆盖「恢复之后再编辑不被二次恢复覆盖」，不覆盖「恢复之前已经改过」。
3. **提交窗口不一致**：`migrations/<id>/manifest.json`（applied）先于 `.txn` 的 committed 标记写入；两步之间崩溃会让恢复把文件退回 v1，但 audit 仍写 applied（G08，`inference`，无测试）。

## 7. 契约与实现的对照

| 契约 | 实现 | 判定 |
| --- | --- | --- |
| `data-model.md` §11.3-1：按 schemaVersion 分派；过高版本拒写 | `readProject` 拒绝 v2；`readProjectDocument` 接受 v2；锁按 purpose 判版本 | 一致 |
| §11.3-2：旧 modules → `system.legacy-module`，正文 → `system.legacy-body`，不加载旧视觉 CSS | 迁移与 compose 均按此映射；neutralBlock 渲染 | 一致 |
| §11.3-4：同锁内备份、临时副本、迁移记录，校验后原子替换；失败保留现场 | preimage + staging 写入 + project.json 最后写 + 失败逆序恢复 | 基本一致；备份位置见下 |
| §11.3-5：v1 维持只读，打开/预览/检查不得写回或隐式升级 | 三者只读；项目文档保存不升版 | 一致（按入口） |
| §11.3-5/6：v1 维持只读，不得把未升级 v1 的默认写入实现为默认行为 | v1 的设置/导航/页面生命周期/作品/合集仍可写；v1 项目内既有 v2 页可经页面保存写回 | **不一致**（G01/G02，已定政策的实现偏差） |
| `project-layout.md` §15：`migrations/<id>/` 含 `manifest.json` + `preimage/`，进 Git；顺序含 Git 记录 | `migrations/<id>/manifest.json` 有；preimage 在 `.txn`（gitignored）；不提交 | **不一致**（G05、G06） |
| `skill-commands.md` §7：迁移不在 CLI 提交表内 | 无 CLI 迁移命令 | 一致（迁移非 CLI） |
| `project-layout.md` §16：block-project 只允许 v2 页面编辑/创建/复制/结构/地址/删除/组合/会话 | 页面与组合带 purpose；导入/作品/合集未带 | 一致（范围按字面）；但产品可用性需裁决（Q03） |
| `studio-http.md:79-80`：计划只在服务实例内保存并绑定当前根；源摘要变化拒绝 | 与实现一致 | 一致 |

## 8. legacy 读取入口与历史资源

| 面 | 路径 | 受未决政策影响 | v1 退场后仍需保留 |
| --- | --- | --- | --- |
| v1 项目解析/读取 | `packages/project-io/src/project.ts`、`project-file.ts:71-94` | 是 | 否 |
| v1 页面 schema/读取 | `packages/core-schema/src/page.ts:56-71`、`page-layout.ts` | 是 | 否 |
| v1 组合/渲染 | `packages/compose/src/compose-site.ts`、`packages/site-runtime/src/page.ts:304-390` | 是 | 否 |
| v1 模板（内置 9 套 + 用户 `templates/`） | `apps/site-runtime/templates/`、`packages/templates/src/resolve.ts` | 是 | 否 |
| v1 检查规则 | `packages/checks/src/index.ts:1150-1180`、`:1266-1292` | 是 | 否 |
| 迁移计划器（依赖 `ModuleSchema`） | `packages/project-io/src/migration.ts:157-228` | 是 | 否（但升级入口本身需保留到窗口结束） |
| `system.legacy-*` 板块支持 | `core-schema/src/block.ts:92`、`resolve-blocks.ts:162-265`、`site-runtime/src/blocks.ts:95-140` | 否 | **是**：已迁移 v2 项目永久依赖 |
| v1 夹具 | `tests/fixtures/typical/`、`tests/fixtures/broken/` | 是 | 否（测试资产，不是产品入口） |

**关键区分**：`system.legacy-module` / `system.legacy-body` 不是「v1 旧入口」，而是**迁移后 v2 项目的正式内容载体**。任何「退旧」计划如果按名字把它们一起删掉，会直接破坏已升级项目。冻结规格 §11.3-2 也把这两个 blockId 写成 v2 兼容预览的一部分（`data-model.md:394`）。

## 9. 测试覆盖与缺口

覆盖（详见矩阵 `testMatrix`）。**计数口径（2026-11-09 统一）**：下列数字均为**静态声明数**（`it(`/`it.each(`/`test(` 声明条数；11 份文件均无 skip/todo），不是参数化展开数、不是覆盖子集、更不是运行结果——本轮未运行任何测试，不得表述为通过。

- 版本读：`page-compat.test.ts`（4）。
- 迁移与恢复：`migration.test.ts`（4）、`migration-recovery.test.ts`（13）、Studio `migration.test.ts`（2）、E2E `migration-recovery.spec.ts`（3，`test(` 声明）。
- v1 写入：`save.test.ts`（19，含 :172「v1 夹具内既有 v2 页再保存」用例）、`import.test.ts`（16）；另 `content-write.test.ts`（45）、`collection-write.test.ts`（10）不在矩阵 11 份之列，仅作入口证据引用。
- v2 读/写：`v2-page.test.ts`（1）、`block-save.test.ts`（1）、`s4-readonly-check-matrix.test.ts`（3）。
- legacy 解析：`resolve-blocks.test.ts`（17 条声明 = 14 个普通 `it` + 3 个 `it.each`；参数表 3+3+2 展开后合计 22 例）。
- 计数更正记录：原 save=18 / import=12 / resolve-blocks=14 与静态声明不符（少计 1 / 4 / 3 条），已更正；不保留子集数字，故无需逐项解释纳入范围。

缺口（对应矩阵 `gaps`，均未在本轮修复）：

1. **G01** v1 的可写入口没有版本门——已定只读政策（D-227/§11.3-5/6）的实现偏差，不是待裁决口径。
2. **G02** 页面保存按合并后形状分派：合法 v1 页加 `layout` 被 strict 拒绝不写盘（原「部分升版」论断撤回）；v1 项目内既有 v2 页可写且跳过 block 草稿校验（静态推导 + 仓内用例，本轮未实跑）。
3. **G03** v2 的导入/作品/合集写入被拒，错误形态是 `precondition invalid-state`，无测试。
4. **G04** v2 发布/导出/模板换版被拒，无拒绝路径测试。
5. **G05** preimage 在 `.txn`（gitignored），与冻结规格的 `migrations/<id>/preimage`（进 Git）不一致。
6. **G06** 迁移成功不产生 Git 记录。
7. **G07** 恢复无产品入口；恢复 writing 会覆盖崩溃后的新编辑。
8. **G08** 提交窗口可留下「manifest applied、文件已回滚」的不一致（推断）。
9. **G09** 混合版本读取分支不对称：v1 打开跳过 v2 页并记问题、v2 打开静默接纳 v1 页；迁移拒绝 `mixed-version`，错误映射为 `env`。
10. **G10** 升级后固定到不存在的 `legacy` 族，无切换入口；P4 未完成前无可用族。
11. **G11** 计划注释称 deterministic，`migrationId` 用 `randomUUID`。
12. **G12** v2 构建进度分母恒为 0（观感）。
13. **G13** 无「v1 保存后仍为 v1」的负向断言。
14. **G14** 打开只读的字节证据只覆盖一个夹具一次 open+plan。

## 10. 政策归属三分列（2026-11-09 返修）

对照 `ADR-0078` D-227（`docs/adr/0078-w16-s7-p3-p4-conservative-policy.md:39-42`）与 `data-model.md` §11.3-4/5/6（`:396-398`），把三类事项分开；不得把实现现状反推为政策许可，也不得要求用户重新裁决已定方向。

### 10.1 已定只读政策（doc-policy，无需再裁决）

- v1 维持只读：打开、预览、检查不得写回或隐式升级；不得把 `modules`/`layoutId`/旧 `template` 自动改写成 `blocks[]`（D-227 §2-1、§11.3-5）。
- 升级 v2 必须用户显式确认，沿用同锁备份、临时副本、校验、原子替换与恢复语义（D-227 §2-2、§11.3-4/5）。
- 窗口与退场明确前不移除 legacy 读取入口或必要历史资源；不得把未升级 v1 的发布、默认写入或旧资产删除实现为默认行为（D-227 §2-3、§11.3-6）。

### 10.2 当前实现偏差（对照已定政策，留待后续修复轮，不是政策问题）

- **G01**：v1 的设置/导航/页面生命周期/作品/合集仍可写，与「维持只读、不得默认写入」偏差。
- **G02（收窄后）**：页面保存按合并后形状分派，v1 项目内既有 v2 页可写且跳过 block 草稿校验；合法 v1 页加 `layout` 被 strict 拒绝（原升版论断撤回）。
- **G09**：混合版本读取分支不对称、迁移拒绝映射为 `env`——错误形态与结构问题不匹配。
- G05/G06/G07（迁移协议口径）、G10（legacy 族）、G11/G12（实现质量）同属实现与契约/设计要求的偏差，详见 §9。

### 10.3 真正未决事项（无仓内证据可回答，须用户或后续 ADR 裁决；详见矩阵 `openQuestions`，共 7 项）

1. 兼容窗口时长、退场触发条件、用户告知、数据保留与回滚方式（Q01；D-227 §2-4 明确未裁决，发布阻断项）。
2. v2 写入面是否包含素材导入、作品与合集（Q03）。
3. 升级后项目归属哪个风格族、如何采用已批准族（Q04）。
4. 恢复材料放 `migrations/` 还是 `.txn`（Q05）；迁移是否必须产生 Git 记录（Q06）。
5. 恢复由谁触发、冲突时如何让用户选择（Q07）。
6. 混合版本项目的修复策略（Q08；选项限于回退页面到 v1、显式确认后的修复迁移、人工介入，**不含隐式升版**）。

**Q02 撤销记录**：原 Q02「v1 升级前是否允许继续编辑与发布」要求用户在「不得隐式转换」与「整项目只读」之间选口径——但 D-227 与 §11.3-5/6 已定只读方向，该问撤销；其事实内容并入 §10.2 的 G01 实现偏差。未决项由 8 减为 7，编号 Q01、Q03～Q08 保持稳定。

**边界声明**：本盘点不判定许可、不批准资产、不发布官方组合、不改变生产准入；`black-gold` 仍 `quarantined` / 0 blocks / 0 compositions / 0 fonts。**S7 未整体完成，生产未放行。**

## 11. 验证与限制

- 本轮新增计划、矩阵、本证据说明、交接、工作树手记；`docs/ROADMAP.md` 仅做三处授权句最小同步（P3 盘点段、W14「已验收（仅文件级）」、§4.5 S7 条目补记）；`docs/README.md` 由 `--write-index` 重生成。
- 未改产品代码、测试、冻结规格、ADR、registry、依赖、产品锁语义。
- 文档门禁真实结果：`node scripts/check-agent-docs.mjs --write-index` EXIT 0（251 篇、10 条规则全绿）；`pnpm docs:check` 首跑 EXIT 1 `ERR_PNPM_BAD_RUNTIME_VERSION`（项目要求 Node >=24.11.0 <25，会话默认 v22.22.2），以 Node 24.11.1 重跑 EXIT 0（10/10）；`git diff --check` EXIT 0。
- **依赖状态与副作用**：盘点主体阶段本树无 `node_modules`；收尾验证时 `pnpm docs:check` 触发 pnpm 自动安装（523 包，全部复用本地 store，`downloaded 0`），生成 gitignored 的 `node_modules`，`pnpm-lock.yaml` / `package.json` 哈希与基线一致。因此仍**未运行** `pnpm check` / `pnpm test` / E2E / 视觉 / 桌面 / 性能，相关结论只引用仓内测试文件，不声称本轮执行。
- 保护面复核：`pnpm-lock.yaml` `b0433ec6…`、`package.json` `930155f1…`、`black-gold/family.json` `cc5d0e81…` 与基线一致；收尾 `git status --porcelain -uall` 1,109 项（1,104 继承 + 5 新增）。

### 11.1 2026-11-09 返修验证回执

- 返修范围见计划 §10（R1～R6）；只改五份本轮文档与 ROADMAP 受影响状态句，`docs/README.md` 由索引脚本机械重生成。
- `node scripts/check-agent-docs.mjs --write-index` EXIT 0（251 篇、10 条规则全绿）；`pnpm docs:check` EXIT 0（10/10，Node v24.11.1）；`git diff --check` EXIT 0。
- 矩阵复核：JSON 可解析；14 缺口 / 7 未决；entries[].gaps 无悬空引用；247 条路径引用逐查存在（3 条中文注解 + 1 条 glob 手工拆解）。
- 计数复核：11 份测试文件静态声明逐份 grep 复核（4/4/13/2/3/19/1/16/3/17/8，均无 skip/todo）；resolve-blocks 展开 22 例单独标注。
- 终态：`git status --porcelain -uall` 1,109 = 119 modified + 990 untracked；HEAD 与分支不变；三保护哈希一致；registry 0/0/0 `quarantined`；无 `.lock`；未安装依赖、未运行产品测试/E2E/桌面/性能、未提交/合并/推送、未调用子代理。
