---
title: W16 S4 性价比阶段 → S5 交接材料
summary: 85 项 review-only 内容组合、引用守卫、检查接线、按页 freshness 与 snapshot 保护的稳定接口与消费形状；不含生产准入、v2 SSR 或真实 v2 构建
status: living
updated: 2026-11-04
sources:
  - docs/dev/w16-s4-strong-master-acceptance.md
  - docs/dev/w16-s4-strong-execution-plan.md
  - docs/dev/w16-s4-cost-execution-plan.md
  - docs/dev/w16-s4-batch-matrix.json
  - docs/dev/w16-s4-batch-evidence.md
  - docs/dev/w16-s3-handoff.md
  - docs/adr/0069-w16-s4-p2-and-diagnostics.md
  - docs/adr/0070-w16-s4-source-snapshot-and-page-inputs.md
  - docs/adr/0071-w16-s4-review-content-overlay.md
  - docs/specs/template-contract.md
  - docs/specs/diagnostics.md
  - docs/specs/checks.md
  - docs/specs/build-output.md
  - packages/core-schema/src/block-artifacts.ts
  - packages/templates/src/block-review.ts
  - packages/compose/src/resolve-blocks.ts
  - packages/compose/src/compose-site.ts
  - packages/compose/src/block-references.ts
  - packages/compose/src/freshness.ts
  - packages/compose/src/block-dependencies.ts
  - packages/compose/src/page-artifact.ts
  - packages/checks/src/block-references.ts
  - packages/skill-cli/src/check-input.ts
  - packages/skill-cli/src/check-run.ts
---

# W16 S4 性价比阶段 → S5 交接材料

本文件供 S5 规划直接消费。它只描述**现有、已验证**的接口与语义；不提出 S5 设计，不把 review-only 结果写成生产准入，也不声明 v2 SSR / 正式构建已完成。

## 1. 本阶段做了什么、没做什么

**已做**：在强模型已验收的逐块解析、依赖闭包、引用守卫与按页 freshness 之上，补齐三组组合覆盖：

1. 85 项 review-only 声明的真实内容组合（fixed / follow、子合集、组照封面、撤下作品、去重、详情多上下文隔离、多实例与实例顺序）；
2. 引用与守卫的组合语义（像素闭包 vs 仅删除守卫引用、实例移除不删实体、解除外部锚点后可删、配方槽位不算引用）、CHK-10 接线、`--only` 隔离与中英文诊断查表；
3. 按页 freshness 的传播与隔离（照片/alt/封面/成员顺序/follow/子合集/页脚/导航/实体字段/模板/渲染器），以及 v1 磁盘 guard 与 v2 只读路径的 snapshot 保护。

**没做**：不进入 S5；不实现 SSR、脚本、中性骨架或真实 v2 构建；不做 S6 Studio、S7 全链路；不取得生产准入；不重跑适配写入、不修锚点/视觉、不下载字体、不发布批次 D。

## 2. 数量状态（不可当作准入）

| 口径 | 数值 | 含义 |
| --- | --- | --- |
| 首批名单 | 101 | 不变 |
| `adapted` | 85 | review-only 可用输入 |
| `adaptation-rejected` | 16 | 15 `html-reference` + 1 `selector-global`，保持隔离 |
| 固定索引构图 / 循环构图 | 63 / 22 | 85 项内部构成 |
| 输入类型 | 45 `context` / 40 `works` | 详情与其它页面的绑定形状 |
| 正式 registry | 0 blocks / 0 compositions / 0 fonts | `family.json` SHA-256 `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6` |

85 项声明只说明**审查态可解析**：`admission` 为 `review-only`，不表示用户已绑定、视觉已验收或可进入生产。S3 的字体/许可/人工视觉/生产准入仍独立开放。

## 3. 稳定接口（签名与位置）

| 接口 | 位置 | 作用 |
| --- | --- | --- |
| `reviewBlockResourceView(bundle, declaration, evidence)` | `packages/templates/src/block-review.ts:110` | 把内存 `BlockBundle` + 原始证据投影为 `BlockResourceView` 与标记；独立入口，不接生产 registry |
| `resolvePageBlocks(page, snapshot, options)` | `packages/compose/src/resolve-blocks.ts:367` | 单页按语言解析为有序 `ResolvedBlock[]`，返回依赖、诊断、`contentReady` / `publishable` |
| `composeBlockPages(snapshot, options)` | `packages/compose/src/compose-site.ts:58` | 编排正常页与 auto detail 上下文（有地址的作品），跳过 `snapshot.exclude` |
| `collectBlockReferences(pages)` | `packages/compose/src/block-references.ts:4` | 收集 `BlockEntityReference[]`（含指向不存在的目标，用于删除守卫） |
| `checkBlockDeletion(snapshot, references, deletion)` | `packages/checks/src/block-references.ts:23` | 删除预检；`deletion.kind` 为 `asset` / `work` / `collection` / `instance` |
| `buildBlockCheckInput(...)` | `packages/skill-cli/src/check-input.ts:33` | 从项目层构造带 `blockPages` 的 `CheckInput` |
| `runChecks(input, options)` | `packages/skill-cli/src/check-run.ts:101` | 执行规则，返回 `{ conclusions, diagnostics, exitCode }`；CHK-10 消费同一 resolved snapshot |
| `computeBlockPageFreshness(previous, current)` | `packages/compose/src/freshness.ts:48` | 按五 scope 指纹比较，返回 `ArtifactFreshness` |
| `createBlockSourceSnapshot(snapshot)` | `packages/compose/src/block-dependencies.ts:29` | 深克隆并冻结输入快照 |
| `blockPageArtifactInputs(page)` | `packages/compose/src/page-artifact.ts:25` | 产出页面产物的 `inputs` / `inputDigest` / `inputScopes` |

## 4. 消费形状

### 4.1 输入快照 `BlockSourceSnapshot`

`packages/core-schema/src/block-artifacts.ts:62`

- 必填：`project`、`pages`、`works`、`collections`、`assets`、`resources`、`toolVersion`、`renderContractVersion`；
- 可选：`assetFiles`（素材派生档位）、`exclude`（`pageIds` / `workIds`）；
- `resources` 是 `BlockResourceView[]`。生产 loader/registry 目前为空；review 路径由 `reviewBlockResourceView` 在内存中装配。

### 4.2 资源视图 `BlockResourceView`

`packages/core-schema/src/block-artifacts.ts:42`

- 身份：`blockId` / `blockVersion` / `variantId` / `styleFamilyId` / `familyVersion` / `digest` / `adapterVersion`；
- 准入：`admission: 'production-approved' | 'review-only'`；
- 契约：`pageKinds`、`inputs`（`BlockInputContract[]`）、`contentRequirements`、`files`、`resolveParams`。

`BlockInputContract`（`:16`）字段：`name`、`type`（`collection|works|assets|text|links|context`）、`required`、`role`（`content|decoration`）、`localizable`、`expand?`（`cover|members`）、`fields?`。

### 4.3 解析结果 `ResolvedPageBlocks`

`packages/core-schema/src/block-artifacts.ts:136`

- `pageId`、`locale`、`snapshotDigest`、`blocks: ResolvedBlock[]`、`dependencies`、`diagnostics`、`contentReady`、`publishable`。
- `ResolvedBlock`（`:122`）：`instanceId`、`source`、`blockId`、`blockVersion`、`variantId`、`params`、`inputs`、`state`（`ready|neutral-empty|neutral-insufficient|blocked`）、`dependencies`、`inputDigest`、`diagnostics`。
- `ResolvedBlockInput`（`:112`）：`type`、`value`、`count`、`status`（`ready|empty|insufficient|preferred-shortfall|overflow|missing`）、`acknowledgementDigest`、`dependencies`。

### 4.4 依赖与引用 `BlockDependencySet` / `BlockEntityReference`

`packages/core-schema/src/block-artifacts.ts:85` / `:75`

- `entries: ScopedSourceFile[]`：`{scope, path, sha256}`，`scope` 为 `content|project|templates|renderer|assets`；
- `references: BlockEntityReference[]`：`{pageId, instanceId, blockId, inputName, kind, entityId, targetPageId?}`，`kind` 为 `asset|work|collection|page|instance`；
- `assetIds`：**只含实际被消费的像素素材**；`workIds` / `collectionIds` 用于闭包与守卫；
- `fingerprints`：五 scope 各自指纹；`digest`：依赖集合摘要。

### 4.5 过期判定 `ArtifactFreshness`

`packages/core-schema/src/artifacts.ts:196`

- `{state:'fresh'}` 或 `{state:'stale', scopes: SourceFingerprintScope[]}` 或 `{state:'unknown', reason:'tool-version'|'schema-version'}`；
- `blockPageArtifactInputs` 的 `inputScopes` 决定页面产物归哪个 scope 过期。

### 4.6 检查 `CheckInput` / `CheckRun`

- `CheckInput`（`packages/checks/src/index.ts:649`）含 `blockPages` / `blockDiagnostics`；CHK-10 同时跑 `save` 与 `source` 两个阶段；
- `runChecks` 的 `CheckRunOptions` 支持 `levels`、`only`、`inputs`、`externalInputs`、`checkedAt`、`sha256Hex`、`artifactMissing`；
- 返回 `CheckRun = { conclusions, diagnostics, exitCode: 0 | 1 }`；`--only` 只执行选中规则，未执行规则不产生“通过”。

## 5. 闭包与引用语义（S5 必须保持）

1. **像素闭包只认实际消费**：`dependencies.assetIds` 只含真正进入渲染的素材；实体的标题/文字/链接、合集封面引用等可以产生 `references`，但不得强行把照片带入像素闭包。
2. **守卫引用可指向缺失目标**：`collectBlockReferences` 保留目标已不存在的引用，供删除预检解释“为什么不能删”；这类引用不要求有对应素材文件。
3. **实例不是实体**：删除页面上的 `instance` 不删除被引用实体；解除外部锚点引用后，守卫才允许删除原实体。
4. **配方待绑定槽不算引用**：`recipe` 中尚未绑定具体目标的槽位不得伪装成实际引用，也不得进入像素闭包。
5. **详情闭包隔离**：auto detail 每个 `currentWorkId` 只消费该作品的 `members`；不同作品的成员照片不得混入同一详情页依赖。
6. **follow 绑定**：合集子项开关、组照封面、撤下作品、重复成员去重都按实际解析结果进入闭包；撤下/移除会导致地址依赖消失，相关页面按 `content+project+assets` 变 stale（保守行为，见 §7）。
7. **五 scope 不新增**：`content|project|templates|renderer|assets` 是唯一口径；不另写摘要或 freshness 算法。

## 6. 数量状态与诊断

### 6.1 P2-A 状态语义（已验收，不得回退）

- 真正主内容零结果 → 正常中性空态（`neutral-empty`），不是错误；
- 固定构图低于 `minItems` → 默认阻断（`blocked`）；
- 只有“块声明允许 + 用户确认 + 有效 `acknowledgedDigest`”才允许 `neutral-insufficient`；
- `preferred-shortfall` 与 `overflow` 分开，不混为 insufficient；
- 不复制照片、不随机选择、不静默截断、不改变构图。

### 6.2 诊断

七个 S4 code：`block.incompatible`、`block.params_invalid`、`block.binding_missing`、`block.content_insufficient`、`block.empty`、`block.overflow`、`block.fallback_unconfirmed`。

- 每条诊断严格四字段：`{ code, severity, params, target }`；
- code 必须在 `docs/specs/diagnostics.md` 已登记；
- 中英文查表位于 `packages/i18n/src/messages/{en,zh-CN}/diagnostics.json`，本阶段验证了 7/7 完整；
- 规则不拼成品句子，文案按 code 查表。

## 7. 按页 freshness 与 snapshot 保护（边界如实）

- **已验证的传播**：照片像素、alt、作品标题/文本、成员顺序、组照封面、follow 成员增减、子合集开关、页脚（zh/en）、导航标签、地址隐藏、页面标题/intro、实体字段、模板摘要、渲染器版本、未引用资源隔离；
- **保守行为（记录，不改）**：`type:text` 整条绑定记为页面输入依赖，任一语言文本变动会使该页在所有语言变 stale；该依赖是页内局部，不跨页扩散。follow 子项移除/合集撤下会同时影响 `content+project+assets`，因为作品地址依赖消失；
- **磁盘 guard vs 内存视图**：v1 构建路径的真实写盘 staging→target 失败恢复、旧 dist 字节不变已由 7 个 disk-guard 场景断言；v2 只有只读 `loadBlockSource` + check，4 个 in-memory 场景只断言解析/摘要/只读不写；
- **不适用**：v2 真实写盘 promotion、v2 SSR 渲染、派生图档位漂移、adaptation evidence 磁盘加载；
- **未执行**：v1 promotion 第一次 rename（旧 dist→`.trash`）失败分支。S5 不得把上述任何“不适用/未执行”当作已覆盖，也不得据此声称 v2 正式构建完成。

## 8. 已有覆盖 vs 新增覆盖

**已有（强模型验收，本阶段只引用）**：`resolve-blocks.test.ts`（逐块输入/数量/P2-A）、`block-freshness.test.ts`（基础传播）、`block-closure.test.ts`（闭包条目/指纹）、`block-review.test.ts`（85 项声明/标记/review-only 拒绝生产）、`block-references.test.ts`（基础删除守卫）、`block-content.test.ts`（CHK-10）、`block-checks.test.ts`（v2 显式选择）、`block-snapshot.test.ts`（只读检查/删除）。

**新增（本阶段）**：

| 文件 | 场景 |
| --- | --- |
| `tests/unit/compose/s4-batch-bindings.test.ts` | 85 项 baseline + 40 fixedVsFollow + 45 detailContext + 85 multiInstance |
| `tests/unit/validation/s4-reference-matrix.test.ts` | 25 个引用/守卫场景（23 断言 + 2 引用既有覆盖） |
| `tests/unit/checks/s4-check-matrix.test.ts` | 9 个检查接线场景 + 1 引用既有覆盖 + 1 不适用 |
| `tests/unit/skill-cli/s4-readonly-check-matrix.test.ts` | 3 个 CLI 只读/隔离场景 |
| `tests/unit/compose/s4-freshness-matrix.test.ts` | 26 个按页传播/隔离场景 |
| `tests/unit/skill-cli/s4-snapshot-matrix.test.ts` | 11 个 snapshot 保护场景（7 disk-guard + 4 in-memory） |

场景与断言的逐条映射见 `docs/dev/w16-s4-batch-matrix.json`；执行结果与计数见 `docs/dev/w16-s4-batch-evidence.md`。不适用与未执行项在两份矩阵中分别标注，未计入覆盖。

## 9. 遗留归属

| 事项 | 归属 | 状态 |
| --- | --- | --- |
| 字体文件/许可/字形闭包、设计来源许可、人工视觉评审、生产准入 | S3 后续 | 开放；85/85 `fontStatus=unknown`、101/101 `licenseStatus=unknown` |
| v2 真实写盘 / planLocale / writeLocale / promote / SSR / 脚本 / 中性骨架 / 真实 v2 构建 | S5 | 未实现；本阶段明确不冒充 |
| `blocks[]` 组合安装与自由搭建编辑器、排序/替换/删除/参数/真实预览 | S6 | 未开始 |
| 拆开再拼回视觉证据、迁移恢复、性能计量、桌面资源、旧入口退出 | S7 | 未开始 |
| v1 promotion 第一次 rename 失败分支、派生图档位漂移 | 后续构建/测试补强 | 未执行/不适用，已登记 |
| `type:text` 整条绑定导致全语言页面 stale 的保守语义 | 现有实现 | 已知行为，文档记录，未改动 |

## 10. S5 可以直接依赖 / 不能假设

**可以依赖**：§3 接口签名、§4 类型形状、§5 闭包与引用语义、§6 状态与诊断、§7 已验证传播与磁盘 guard。

**不能假设**：生产 registry 已有资源；`review-only` 声明等于用户绑定；v2 已有 SSR 或写协议；所有 85 项都已视觉验收；`--only` 会隐含执行其它规则；删除实例会删除实体；待绑定配方槽位是实际引用。

## 11. 验证与回滚

本阶段验证：六个新增测试文件定向执行、`pnpm check`、`pnpm fixtures:verify`、`pnpm docs:check`，实际命令、退出码与计数见 `docs/dev/w16-s4-batch-evidence.md`。E2E / visual / desktop 本轮未执行，不冒充通过。

回滚仅删除本阶段新增文件（计划、辅助、A/B/C 测试与矩阵、合并矩阵、证据、本文件），删除 `docs/README.md` 中对应索引行，并精确反向修改 `docs/ROADMAP.md` §2/§4 的本阶段状态句。继承交付、85 项声明、冻结规格、ADR 与业务实现不动。
