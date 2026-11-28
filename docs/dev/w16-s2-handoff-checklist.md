---
title: W16 S2 性价比阶段交接清单
summary: 强模型阶段之后的批量登记、证据补齐与测试扩展任务；接口、输入、产物、批次与互不冲突的文件边界
status: living
updated: 2026-11-03
sources:
  - docs/adr/0061-block-page-style-architecture.md
  - docs/adr/0062-w16-s2-resource-contract-registration.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-s2-strong-execution-plan.md
  - docs/records/2026-11-03-w16-s2-block-assets-工作树手记.md
---

# W16 S2 性价比阶段交接清单

强模型阶段已交付：101 份原始档案归档与双端核验证据、black-gold 族边界骨架、资源契约 v3 的
family/block/composition 清单与 loader/registry、宿主 resource source、精确版本快照计划接口、
三条 source 级 block.* 诊断登记（ADR-0062）。**没有任何板块被准入**——以下批量任务完成后，
S2 才能按实施计划的验收口径收口。

2026-11-03 性价比阶段执行结果：批次 A/B/C 已完成（101 份清单草稿 101/101 校验通过、来源/许可/
字体/12 脚本只读审计完成、7 个 loader/registry 新用例通过）；**批次 D 未执行**，仍只由主对话在
S3 适配产物与站长确认后发布。生产注册表仍为 0 块，101 项未准入；**S2 仍未收口**。

2026-11-03 主对话独立验收：强模型基础与性价比 A/B/C 交付通过，允许开始 S3 适配基础；
批次 D 保持 S3 受审产物之后的独立生产准入门，不作为 S3 开工前置。实际项目快照写入
交 S4/S5 构建接线；本轮验收证据与未关闭事项见 `w16-s2-master-acceptance.md`。

## 0. 统一约定

- 单测一律用内存 source（`tests/unit/templates/block-helpers.ts` 的 `MemoryResourceSource`）
  或临时目录 source；**不读真实 apps 目录与 E 盘归档**。
- 诊断只输出 `{code, severity, params, target}`；新 code 先过 ADR（diagnostics.md §12 闸门）。
- 每个批次互不冲突：批次内文件不重叠，可并行派发；跨批次共享文件（家族清单、本清单）只由
  主会话改。
- 证据纪律：有证据才写结论；缺证据保持 `unknown/quarantined`，不编造 approved / 许可证 /
  摘要 / 视觉验收。

## 1. 批次 A：101 项逐块清单登记（batch-metadata）

- **接口/输入**：`docs/dev/w16-s2-design-exports-evidence.json`（每块的原始 bytes/sha256）、
  W14 `blocks/<id>/block.json`（来源批次、copiedFrom、原始摘要）。
- **产物**：每块一份 v3 `block.json` 草稿（清单层字段：id/version/styleFamilyId/familyVersion/
  name/category/provenance/preview/pageKinds/inputs/digest + 单个 default 变体的 files），
  放 `apps/site-runtime/style-families/black-gold/blocks/<id>/0.1.0-draft/block.json`？
  **否**——生产族根只收已审产物；草稿放工作区目录
  `apps/site-runtime/block-drafts/<id>/block.json`（新目录，仅草稿，registry 不扫这里）。
- **要点**：`version` 首版建议 `0.1.0`（未准入）；`provenance.status='quarantined'`、
  `license.status` 按真实证据填写；`pageKinds` 逐块人工审定（不按目录批次硬推，设计 C1）；
  不合并任何块、不造变体（源稿确有变体才登记）。
- **文件边界**：只写 `apps/site-runtime/block-drafts/**`；不改 family.json、不改 packages/**。
- **验收**：每份草稿过 `FamilyManifestSchema`/`BlockManifestSchema` 同构校验（可写一个批量
  校验脚本或测试遍历 block-drafts）。
- **执行状态（2026-11-03，已完成）**：49 + 23 + 29 三个固定分片共 101 份草稿，全部通过
  `BlockManifestSchema`、`validateBlockManifestStructure`、`computeManifestDigest` 与源字节
  三方核验（101/101；合并报告 `docs/dev/w16-s2-draft-verification.json`）。逐块 pageKinds
  与理由见 `w16-s2-pagekinds-a1/a2/a3.json`；3 块 `kind-content-mismatch`
  （`fp-new-04`、`fp-new-47`、`fp-old-28`）保留原 kind 作基线待 S3/主对话复核；
  `wf-old-02` 保留 `["custom"]` 待 S3/S4 绑定策略复核。草稿目录只有 `block.json`、
  **不是可加载 Bundle**；生产注册表未收录。

## 2. 批次 B：来源与许可证据补齐（batch-provenance）

- **输入**：101 项原始档案（`apps/site-runtime/design-exports/`）、HTML/CSS 里的字体引用
  （S2 只登记，不下载）、12 份 script.mjs。
- **产物**：逐块 provenance 补全——原导出来源（站长确认记录）、字体清单（家族、字重、是否
  variable、外链 URL）、脚本来源说明（`Ported` 注释差异逐条追溯，设计 D4）。
- **纪律**：本阶段**不执行**源稿脚本、**不通过外链下载**字体；无法独立证明的一律
  `unknown`。12 份脚本完成人工逐份审阅前保持「待审」，不进任何 `approved` 状态。
- **文件边界**：只写批次 A 的 block-drafts provenance 字段与 `docs/dev/` 证据文档；不改
  design-exports（原始字节档案只读）。
- **执行状态（2026-11-03，已完成）**：正稿 `docs/dev/w16-s2-provenance-audit.md`，机读附件
  `w16-s2-provenance-matrix.json`、`w16-s2-font-inventory.json`、`w16-s2-script-findings.json`。
  复制链 101/101 已证；设计来源 101/101 仅声明；许可 101/101 仍 `unknown`；Space Grotesk
  404 处/101 块、Material Symbols 87 处/67 块均无文件/外链/许可；12 脚本只读审阅完成、
  0 网络/0 动态执行/0 存储，但 12/12 全局 DOM 无作用域，结论仅为
  `static-review-complete`。未执行脚本、未联网、未下载字体。

## 3. 批次 C：loader 测试扩展（batch-tests）

- **输入**：`packages/templates/src/{family,block-manifest,block-load,block-registry,
composition}.ts` 公开面与 `tests/unit/templates/` 既有矩阵。
- **产物**：补充用例——多版本同块并存（同 id 两个 version 目录都登记）、组合多 entry 闭包、
  族 fonts 多字体闭包、`listDir` 返回非排序输入时的行为（宿主契约已承诺排序，可在内存
  source 里构造反序验证排序假设）、`statFile` 返回 `'other'`（非常规文件）分支。
- **文件边界**：只写 `tests/unit/templates/**`；不改 packages 实现（发现 bug 写手记，不夹带）。
- **执行状态（2026-11-03，已完成）**：新增 `tests/unit/templates/batch-resource.test.ts`，7 个
  用例覆盖多版本同 id、组合多 entry、多字体闭包、`listDir` 反序、`statFile='other'` 与失败
  隔离；`tests/unit/templates` 全量 17 文件 219 通过。未改 packages，未发现实现 bug。

## 4. 批次 D：块清单填充进族根（batch-promote，主会话执行）

- **前置**：批次 A/B 完成 + 站长对逐块名单确认 + S3 适配产物就绪（受审适配产物才进
  `style-families/black-gold/blocks/<id>/<version>/`，设计 G2）。
- **产物**：family.json `blocks[]` 增项（id/version/digest）、block-drafts 转正为生产清单；
  每块 digest 用 `computeManifestDigest` 计算。
- **文件边界**：`apps/site-runtime/style-families/black-gold/**`（本清单与 family.json 只由
  主会话改，避免并行会话互相覆盖 digest）。
- **执行状态（2026-11-03）**：**未执行**。前置不变：S3 受审适配产物 + 站长确认后才由主
  对话发布；S3 之前不得要求先填生产清单。草稿继续留在 `apps/site-runtime/block-drafts/`。

## 5. 明确不做（本阶段仍未授权）

- S3：CSS AST 收窄、HTML 作用域改写、字体下载/子集化、视觉配对——适配开始后才谈 `adapted`
  字段。
- S4/S5/S6/S7：内容绑定、SSR、Studio、旧资产退场。
- `packages.md` §5.5 同步与 checks 头注订正（主对话汇流批处理，见工作树手记 §5）。
- P2/P3/P4 相关行为的任何实现。
