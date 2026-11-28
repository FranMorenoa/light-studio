---
title: W16 S4 性价比阶段执行计划与自检
summary: 在已验收的内容解析、依赖闭包与引用守卫之上补增量组合矩阵、批量测试和 S5 接力证据；不进入 S5、不取得生产准入
status: living
updated: 2026-11-04
sources:
  - docs/dev/w16-s4-strong-master-acceptance.md
  - docs/dev/w16-s4-strong-execution-plan.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-s3-handoff.md
  - docs/dev/w16-s3-batch-matrix.json
  - docs/dev/w16-s4-review-content.json
  - docs/adr/0069-w16-s4-p2-and-diagnostics.md
  - docs/adr/0070-w16-s4-source-snapshot-and-page-inputs.md
  - docs/adr/0071-w16-s4-review-content-overlay.md
  - docs/specs/template-contract.md
  - docs/specs/diagnostics.md
  - docs/specs/checks.md
  - docs/specs/build-output.md
---

# W16 S4 性价比阶段执行计划与自检

## 1. 目标与边界

本阶段只做三件事：

1. 在既有 85 项 review-only 声明上补**组合使用场景**的批量测试，不复制逐块声明/标记/最小最大数量的既有测试。
2. 把内容绑定、引用守卫、检查接线、按页 freshness 与 snapshot 提升保护的结论整理成可追溯矩阵。
3. 产出 S5 可直接消费的接力文档，说明稳定接口、输入形状、review-only 边界、数量状态、闭包与遗留归属。

**不做**：不重新设计架构；不改业务实现、公开接口或导出面；不进入 S5（SSR、脚本、中性骨架、真实 v2 构建）；不做 S6 Studio、S7 全链路验收；不取得生产准入；不改 85 项 `docs/dev/w16-s4-review-content.json` 声明或其决策含义。

## 2. 基线与不可变项

- 工作树 `E:\project\code\Photography\w16-s4-content-binding`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，detached。
- 继承基线独立核对：受保护四树 693/693 路径集合与 SHA-256 一致；继承文件 872/873 一致，唯一差集 `.lock` 在主对话验收后已释放、由本执行对话重新持有，不构成内容漂移。
- 正式 registry 保持 0 blocks / 0 compositions / 0 fonts；`family.json` SHA-256 为 `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`。
- TypeScript 6.0.3；`pnpm-lock.yaml` SHA-256 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`，本轮不新增依赖。
- 101 项首批名单、85 adapted / 16 adaptation-rejected、15 html-reference + 1 selector-global 的拒收构成不变。
- 本轮锁由执行对话持有：`.lock` 会话模式，session `w16-s4-cost-20261104-exec`，长期持有进程 57953；子代理不争抢、不释放主线程锁。

## 3. 已有覆盖（强模型，已验收，不重复）

| 文件 | 已覆盖 |
| --- | --- |
| `tests/unit/compose/block-review.test.ts` | 85 项声明逐项解析、标记偏移、indexed/repeat 数量边界、证据漂移失败、生产用途拒绝、wf-old-02 固定 22 槽、fp-new-03 详情成员、wf-old-01 子合集 follow |
| `tests/unit/compose/block-closure.test.ts` | 85 项 review-only 资源闭包、`blockPageArtifactInputs` 投影、撤下页面空结果、`composeBlockPages` 自动详情页 |
| `tests/unit/compose/resolve-blocks.test.ts` | fixed 顺序、follow 子树、封面/成员/显式素材、本地化文字与实体字段、current-work、跨页锚点、legacy 模块与空态、可选文字角色、P2-A 确认、空/不足/偏好不足/overflow、review-only 拒绝生产、快照不可变、缺失引用与像素闭包分离 |
| `tests/unit/compose/block-freshness.test.ts` | auto/neutral 导航与本地化页脚、语言回退、未消费语言/隐藏标签隔离、素材 alt/哈希、封面/成员顺序、follow 顺序与子合集、templates/renderer scope、未引用资源与全局快照摘要 |
| `tests/unit/validation/block-references.test.ts` | 素材/作品/合集/实例四类删除守卫、实例跨页引用、无变更、文字不误判 |
| `tests/unit/checks/block-content.test.ts` | save/relation/publish 阶段分离、偏好不足非阻断、空态 warning |
| `tests/unit/skill-cli/block-checks.test.ts` | 同一 snapshot 双语言检查、`--only CHK-10` 只产出一条结论、退出码 |
| `tests/unit/skill-cli/block-snapshot.test.ts` | project/trash 漂移拒绝、旧 dist 保留、暂存目录清理、提升失败回滚、v2 只读 check、legacyPayload 删除预检 |

以上测试断言保持原样。新增测试只验证尚未组合覆盖的真实使用场景。

## 4. 新增缺口

### 分片 A：85 项实际资源的内容组合

- 非详情块：同一有序内容分别走 fixed 与 follow，比较引用照片集合、数量与顺序；覆盖子合集开关、组照封面、撤下作品、重复成员去重。
- 详情块：多个 `currentWork` 上下文的内容隔离、成员顺序、封面与成员区别，确保不同作品照片不混入同一详情闭包。
- 单页多实例：实例顺序、不同内容绑定、每个块保持自身输入契约。
- 85 项适用矩阵：从声明与 S3 矩阵读取名单，16 项拒收保持隔离；不适用项记录原因，不绕过 `pageKinds`。

### 分片 B：引用守卫、检查接线与本地化

- 组合引用：显式素材、fixed 作品、follow 合集、实体字段、实体链接、跨页实例锚点、legacyPayload。
- 对照解析依赖与守卫引用：像素闭包 vs 仅删除守卫引用，不要求所有引用都带入照片。
- 语义：实例移除不删实体；解除外部锚点后允许移除；配方待绑定槽不是实际引用。
- 检查接线：同一 snapshot 多语言、显式 `--only` 不暗中执行其它规则、CHK-10 不产生未执行的通过结论。
- 诊断四字段、已登记 code、中英文查表完整；只验证现有 v2 只读 check 与删除预检。

### 分片 C：按页 freshness 与 snapshot 提升保护

- 组合传播：像素、alt、作品封面、成员顺序、follow 成员、子合集变更只影响相关页面。
- 多页多语言隔离：未引用照片/板块、未消费语言、无关字段不使无关页面过期。
- 五个 scope 保持 content / project / templates / renderer / assets。
- 补 snapshot 漂移与提升失败组合，旧合法 dist 字节不变。
- 区分内存编译视图与实际写盘 guard；不声称 v2 SSR 或正式构建完成。

## 5. 架构边界与稳定接口

只调用现有实现，不新增第二套解析器、schema、摘要算法或准入逻辑：

- `reviewBlockResourceView(bundle, declaration, evidence)`（`@psb/templates/block-review`）→ `Result<{ resource, markers }>`；review-only 独立入口，不接生产 registry。
- `resolvePageBlocks(page, snapshot, options)` → `ResolvedPageBlocks`；单页入口。
- `composeBlockPages(snapshot, options)` → `ResolvedPageBlocks[]`；只编排普通页与自动详情页。
- `collectBlockReferences(pages)` → `BlockEntityReference[]`；删除守卫引用含缺失目标。
- `checkBlockDeletion(snapshot, references, deletion)` → `Diagnostic[]`。
- `buildBlockCheckInput(snapshot, options, facts)` / `runChecks(input, options)`；检查层只消费内存事实。
- `computeBlockPageFreshness(previous, current)` → `ArtifactFreshness`；五 scope。
- `createBlockSourceSnapshot(snapshot)`；不可变内容快照。
- `blockPageArtifactInputs(page)` → `{ inputs, inputDigest, inputScopes }`。

约束：`packages/*/src`、`apps/*`、公开导出面零改动；85 项声明、冻结规格、ADR、已验收测试断言零改动；不新增依赖。

## 6. 文件范围

本轮允许新增（均为主线程或分片独占写域）：

| 文件 | 所有者 | 用途 |
| --- | --- | --- |
| `docs/dev/w16-s4-cost-execution-plan.md` | 主线程 | 本计划 |
| `tests/unit/compose/s4-batch-support.ts` | 主线程 | 公共装载辅助（并行前冻结） |
| `tests/unit/compose/s4-batch-bindings.test.ts` | 分片 A | 内容组合测试 |
| `docs/dev/w16-s4-binding-matrix.json` | 分片 A | 内容组合矩阵 |
| `tests/unit/validation/s4-reference-matrix.test.ts` | 分片 B | 引用矩阵测试 |
| `tests/unit/checks/s4-check-matrix.test.ts` | 分片 B | 检查接线测试 |
| `tests/unit/skill-cli/s4-readonly-check-matrix.test.ts` | 分片 B | 只读 check/删除预检测试 |
| `docs/dev/w16-s4-reference-audit.json` | 分片 B | 引用审计矩阵 |
| `tests/unit/compose/s4-freshness-matrix.test.ts` | 分片 C | freshness 传播测试 |
| `tests/unit/skill-cli/s4-snapshot-matrix.test.ts` | 分片 C | snapshot 提升保护测试 |
| `docs/dev/w16-s4-freshness-matrix.json` | 分片 C | freshness 矩阵 |
| `docs/dev/w16-s4-batch-matrix.json` | 主线程 | 合并后的 85 项适用矩阵 |
| `docs/dev/w16-s4-batch-evidence.md` | 主线程 | 执行证据与门禁记录 |
| `docs/dev/w16-s4-handoff.md` | 主线程 | S5 接力材料 |

另做精确增量修改：`docs/ROADMAP.md` §2/§4 当前条目；`docs/README.md` 由脚本机械再生。受保护四树只读。

公共辅助 `s4-batch-support.ts` 只做文件装载：读取 85 项声明、原始/适配/证据字节，调用 `BlockReviewDeclarationSchema` 与 `reviewBlockResourceView`，不实现摘要、解析或准入。分片只读导入，不修改。

## 7. 子代理分工

三个分片并行执行，写域互不重叠，均受主线程统一锁管理。

### 分片 A 任务书要点

- 输入：`docs/dev/w16-s4-review-content.json`、`docs/dev/w16-s3-batch-matrix.json`、受保护适配树、`tests/unit/compose/block-helpers.ts`、`s4-batch-support.ts`。
- 允许写：`tests/unit/compose/s4-batch-bindings.test.ts`、`docs/dev/w16-s4-binding-matrix.json`。
- 禁止：其它任何文件；不改 lock、不建工作树/对话、不跑门禁、不做 git 操作。
- 验证：`pnpm test -- tests/unit/compose/s4-batch-bindings.test.ts`；首次失败记录命令/退出码/失败用例，修复只限本分片测试或矩阵。
- 失败上报：接口或实现缺陷给出最小复现与实际失败，暂停依赖项，不自行放宽断言。

### 分片 B 任务书要点

- 输入：既有 helper、`s4-batch-support.ts`、`packages/checks`/`validation`/`compose`/`skill-cli` 的稳定接口、`packages/i18n` 诊断文案表。
- 允许写：`tests/unit/validation/s4-reference-matrix.test.ts`、`tests/unit/checks/s4-check-matrix.test.ts`、`tests/unit/skill-cli/s4-readonly-check-matrix.test.ts`、`docs/dev/w16-s4-reference-audit.json`。
- 禁止与验证同上，定向命令为三个测试文件。

### 分片 C 任务书要点

- 输入：既有 freshness/resolve 测试辅助、`s4-batch-support.ts`、`tests/unit/skill-cli/helpers.ts`、最小/典型夹具。
- 允许写：`tests/unit/compose/s4-freshness-matrix.test.ts`、`tests/unit/skill-cli/s4-snapshot-matrix.test.ts`、`docs/dev/w16-s4-freshness-matrix.json`。
- 禁止与验证同上；正常测试只读仓库，不改资产、证据或视觉基线。

## 8. 原子步骤

1. 基线核验与执行锁（已完成）。
2. 审计既有测试并写本计划（本文件）。
3. 新增并冻结 `s4-batch-support.ts`；先跑一次类型/加载冒烟。
4. 并行启动 A/B/C 三个子代理，各自只写允许文件。
5. 分片各自跑定向测试并回报首次失败/最终结果。
6. 主线程逐个审查变更是否越界，核对断言是否建立在实际声明与实现上。
7. 合并三份矩阵为 `w16-s4-batch-matrix.json`：85 项适用记录、无重复 ID、16 项隔离、每条结论带测试文件与场景。
8. 写 `w16-s4-batch-evidence.md` 与 `w16-s4-handoff.md`，区分既有/新增/不适用/未执行。
9. 精确更新 `docs/ROADMAP.md` §2/§4；用脚本再生 `docs/README.md`。
10. 定向测试全量重跑；`pnpm check`、`pnpm fixtures:verify`、`pnpm docs:check`、`git diff --check`。
11. 结束态核验：693 个保护文件路径与 SHA-256、registry、family 哈希、`pnpm-lock.yaml`、TypeScript 版本、git 状态、锁归属。
12. 释放本执行对话的 `.lock` 与 keeper 文件，提交最终报告。

## 9. 验证命令

```bash
pnpm test -- tests/unit/compose/s4-batch-bindings.test.ts
pnpm test -- tests/unit/validation/s4-reference-matrix.test.ts tests/unit/checks/s4-check-matrix.test.ts tests/unit/skill-cli/s4-readonly-check-matrix.test.ts
pnpm test -- tests/unit/compose/s4-freshness-matrix.test.ts tests/unit/skill-cli/s4-snapshot-matrix.test.ts
pnpm check
pnpm fixtures:verify
pnpm docs:check
git diff --check
```

补充核验：受保护文件 SHA-256 清单比对、registry 计数、`family.json` 哈希、`pnpm-lock.yaml` 哈希、`tsc --version`、`.lock` 持有者。

本轮不要求 E2E、visual、desktop，未执行即如实标记，不冒充通过。

## 10. 建议提交切片（本轮不实际提交）

1. `test(s4): add shared review-resource loader for cost-phase matrices`
2. `test(s4): cover 85 review-only bindings in combined page scenarios`
3. `test(s4): cover reference guards, check wiring and localized diagnostics`
4. `test(s4): cover per-page freshness and snapshot promotion protection`
5. `docs(s4): merge batch matrices and S4→S5 handoff evidence`
6. `docs(roadmap): record S4 cost phase delivery status`

## 11. 验收清单

- [ ] 三个分片实际由子代理并行执行，分工、允许写域、实际变更可追溯。
- [ ] 新增覆盖建立在 85 项声明与 S3 矩阵上，未复制解析/schema/摘要/准入逻辑。
- [ ] 85 项适用矩阵完整、无重复 ID，16 项拒收保持隔离。
- [ ] 内容组合、引用守卫、闭包、多语言传播结论均有断言支持。
- [ ] snapshot 验证范围准确，未声称 S5/真实 v2 构建完成。
- [ ] `pnpm check`、`pnpm fixtures:verify`、`pnpm docs:check`、定向测试全部通过；未运行项明确。
- [ ] 693 个保护文件、依赖、registry、生产状态、继承实现未变。
- [ ] 阶段待拍板项已与用户闭环。
- [ ] `w16-s4-handoff.md` 可直接供 S5 规划使用。

## 12. 回滚

只删除本轮新增文件（§6 表内全部新文件），保留继承交付；`ROADMAP.md` 做精确反向编辑；删除新文档后重新运行 `node scripts/check-agent-docs.mjs --write-index` 恢复 `docs/README.md`。最后释放本执行对话的 `.lock` 与 keeper 文件。不使用整文件恢复、`reset`、`clean`、`checkout` 或 `restore`。

## 13. 待拍板项

截至计划编写时无新增阶段待拍板项。执行中若出现真实产品行为与冻结契约冲突、或需要改变 review-only/数量/准入语义，按既有流程保存最小复现与实际失败，暂停依赖分片并向用户报告，不自行放宽契约。
