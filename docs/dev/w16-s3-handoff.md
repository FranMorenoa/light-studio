---
title: W16 S3 性价比阶段 → S4 交接材料
summary: 101 块批量适配 85 成功 / 16 结构化拒收；全部保持 quarantined 且生产 registry 0/0/0；视觉仅 2 块真实像素配对、99 块未做视觉；S3 未整体收口
status: living
updated: 2026-11-04
sources:
  - docs/dev/w16-s3-batch-matrix.json
  - docs/dev/w16-s3-adaptation-a1.json
  - docs/dev/w16-s3-adaptation-a2.json
  - docs/dev/w16-s3-adaptation-a3.json
  - docs/dev/w16-s3-batch-contract-audit.json
  - docs/dev/w16-s3-batch-risk-audit.json
  - docs/dev/w16-s3-batch-visual-sampling.md
  - docs/dev/w16-s3-cost-execution-plan.md
  - docs/dev/w16-s3-cost-lock.json
  - docs/dev/w16-s3-evidence.md
  - tests/unit/templates/batch-adapt-101.test.ts
  - tests/unit/templates/batch-adaptation.ts
  - apps/site-runtime/block-adapted/README.md
---

# W16 S3 性价比阶段 → S4 交接材料

## 1. 本阶段做了什么、没做什么

**已做**：用已验收的 `adaptBlock(bundle, { instanceId: 'w16s3-<blockId>' })` 对首批名单全部 101 块逐块执行
批量适配；85 块产出隔离适配产物，16 块产出结构化拒收；每块保留原始/适配摘要、输入核验、
字体/脚本/来源/许可状态与诊断；产物可重跑、顺序无关、单块失败不影响其它块。

**没做**：S3 整体未收口。字体文件与许可、字形闭包、设计来源许可、人工视觉评审、生产准入
全部仍开放；101 块全部 `production-quarantined`，正式 `black-gold` registry 仍为
0 blocks / 0 compositions / 0 fonts。**适配成功 ≠ 字体许可闭环 ≠ 人工视觉验收 ≠ 生产准入。**

## 2. 数字

| 口径 | 数值 |
| --- | --- |
| 首批名单 | 101（未缩减） |
| 成功适配 `adapted` | 85 |
| 结构化拒收 `adaptation-rejected` | 16 |
| 缺失资源 | 0 |
| 原始/适配 digest 不一致 | 0 |
| 重复或遗漏 | 0 / 0 |
| 分片 a1 | 49 块 = 40 adapted + 9 rejected |
| 分片 a2 | 23 块 = 17 adapted + 6 rejected |
| 分片 a3 | 29 块 = 28 adapted + 1 rejected |
| 视觉真实像素配对 | 2 块（`fp-new-25`、`wf-old-03`，ratio 均为 0，门槛 0.002） |
| 视觉未做 | 99 块（`visually-pending`；6 块拒收块另登记结构化证据） |
| `provenanceStatus` | 101/101 `quarantined` |
| `licenseStatus` | 101/101 `unknown` |
| `scriptLoaded` | 101/101 `false` |
| 生产 registry | 0 blocks / 0 compositions / 0 fonts |

分片运行标识（确定性 `runId`，重算可复现）：

- a1 `54dc85e53a613ee3adc5f69186f3425eebc2fa17e8bdc134ff58a55bca0549aa`
- a2 `e648997c9328bca516c5707b83fef2702c098306af41318e048deceb016611e1`
- a3 `112a414524c7bf6d756ac46a069cae7e692187fb8bd4cce6f4ce768fae0a780d`

## 3. 证据地图

| 文件 | 内容 |
| --- | --- |
| `docs/dev/w16-s3-batch-matrix.json` | 101 条机器可读批量矩阵（单条真相，汇总其它证据） |
| `docs/dev/w16-s3-adaptation-a1.json` | A1 分片 49 条完整记录（含 `sourceArchiveManifestSha256`、`fontFamilies`、`inputVerified`） |
| `docs/dev/w16-s3-adaptation-a2.json` | A2 分片 23 条 |
| `docs/dev/w16-s3-adaptation-a3.json` | A3 分片 29 条 |
| `docs/dev/w16-s3-batch-contract-audit.json` | B1 独立契约审计：15/15 检查通过、digest/runId 重算 0 不一致 |
| `docs/dev/w16-s3-batch-visual-sampling.md` | B2 有限视觉抽样证据（15 块、12 类别；非 101 项验收） |
| `docs/dev/w16-s3-batch-risk-audit.json` | B3 脚本/字体/许可/拒收风险与后续归属 |
| `docs/dev/w16-s3-cost-execution-plan.md` | 本次执行计划（分片、写域、防污染、回滚） |
| `docs/dev/w16-s3-cost-lock.json` | 本阶段锁、写清单与验证记录 |
| `docs/dev/w16-s3-evidence.md` | 强模型阶段证据（继承，未改动） |

## 4. 产物目录结构

```
apps/site-runtime/block-adapted/
  README.md
  <blockId>/                     # 101 个目录，每块一个
    adaptation.json              # 适配成功：完整证据（摘要、runId、字体/脚本状态）
    index.html                   # 适配后 HTML
    style.css                    # 适配后 CSS
  <blockId>/rejection.json       # 仅拒收块：结构化结果，无 html/css
```

约定：`adaptedPath` 为 `apps/site-runtime/block-adapted/<blockId>`；拒收块的 `adaptedPath` 为 `null`。
产物目录为 **review-only 隔离区**，不接生产 loader/registry/构建链。目录内 `README.md` 已声明
quarantined 与非生产属性。

## 5. 拒收清单与分类（16 块）

全部为适配阶段诊断 `block.adaptation_unsupported`，`severity: error`，`target.kind: artifact`，
`retryable: false`，`nextStage: S3-adapter-followup`。

**`html-reference`（15 块）**——块内 HTML 引用无法在本块 id map 内解析：

`fp-new-01`、`fp-new-02`、`fp-new-14`、`fp-new-16`、`fp-new-21`、`fp-new-42`、`fp-new-43`、
`fp-new-46`、`fp-old-18`、`fp-old-19`、`fp-old-22`、`fp-old-23`、`fp-old-27`、`fp-old-29`、
`hl-new-60`。

**`selector-global`（1 块）**——`fp-new-15` 的 `.fixed` 全屏层与可组合板块语义冲突。

分类口径：这 16 块是 **fail-closed 安全拒收**，不是「文件缺失」或「适配器崩溃」；原始档案完整、
摘要可核验。是否重试、改写锚点或改造版式，分别归 S3 后续复核、S4 内容绑定与 S7 验收口径
（见 §8），本阶段不作决定。

## 6. 字体、来源、许可、脚本

- **字体**：85 块 adapted 的 `fontStatus` 全部为 `unknown`（代码硬约束，非抽样）。Space Grotesk
  101 源块 / 85 adapted，404 处 `font-family` 声明；Material Symbols Outlined 67 源块 / 51 adapted，
  68 处 HTML class。工作树内字体二进制 0、字体许可文件 0、`@font-face` 0、`unicode-range` 0。
  字重/可变轴与 glyph closure 均 unknown。未下载、未子集化、未打包、未用系统字体冒充。
- **来源**：101 块来源档案均为 W14 复刻导出稿，`archiveKey` 指向 `design-exports/<blockId>`；
  复制一致性已由 S2 与本次输入核验双端确认。`licenseStatus` 101/101 `unknown`，
  `approved` 0——复制链一致不构成设计来源授权。
- **脚本**：12 块声明脚本（`fp-new-25`、`fp-old-30`、`wf-old-03`～`wf-old-06`、`wf-old-09`、
  `wf-old-12`～`wf-old-16`）。仅登记 SHA-256 与静态审计状态；脚本文本不进入适配产物，
  `scriptLoaded=false` 101/101，`scriptInAdaptedArtifact=0`，未执行、未加载、未联网。
  静态风险分类（全局 DOM、滚轮劫持、innerHTML、定时器）见 B3 审计；静态审计不构成脚本安全批准。

## 7. 重跑与验证

```bash
# 全量重跑并物化（幂等，正反序等价）
W16_S3_WRITE=1 pnpm exec vitest run tests/unit/templates/batch-adapt-101.test.ts

# 只读复核（不写盘）
pnpm exec vitest run tests/unit/templates/batch-adapt-101.test.ts

# 代表性视觉抽样（只跑 block-review，3 用例）
PSB_VISUAL_SCOPE=block-review pnpm test:visual
```

重跑会重算并比对 `docs/dev/w16-s3-adaptation-a{1,2,3}.json` 与每个产物目录的字节摘要；
不一致即测试失败，不会静默覆盖证据。

## 8. 交给后续阶段（明确归属）

| 未完成项 | 归属 | 交接说明 |
| --- | --- | --- |
| 15 块 `html-reference` 复核/锚点改写策略 | S3 后续复核 → S4 内容绑定 | 先确认是否可在块内解析；块外 section 锚点绑定归 S4 |
| 85 块内容绑定、短缺/空态、删除守卫、按页资源集合 | S4 | 消费 `adaptation.json` 与矩阵，不得把 review-only 产物直接当生产资源 |
| 真实构建/runtime、脚本渐进增强、无脚本兜底 | S5 | 12 份脚本是否启用、如何作用域化由 S5 决定；本阶段不批准执行 |
| Studio 组合安装与真实预览 | S6 | 预览策略须与 S5 一致，不得静默执行未审计脚本 |
| `fp-new-15` 页面级 fixed 层去留、旧资产退场、全链路验收 | S7 | 改造版式、保留特例或退出首批名单属产品裁决 |
| 字体文件、许可、字重/轴、unicode 闭包 | 字体许可闭包 | 0 本地资产、0 许可；不得用 fallback 冒充等价 |
| 101 块设计来源许可 | 设计来源许可 | `licenseStatus` 保持 `unknown`，`approved=0` |
| 85 块 adapted 的人工视觉评审 | 人工视觉评审 | 当前只有 2 块自动像素配对；其余 99 块未做视觉 |
| 是否/何时登记生产 registry、发布批次 D | 生产准入 | 本阶段不填 `family.json`、不写 `approved`、不发布 D |

## 9. 状态口径（写报告时不要越过）

- 可以说：**101 块完成批量适配执行；85 块适配成功、16 块结构化拒收；证据可重跑。**
- 不可以说：S3 全部完成、101 项视觉验收通过、101 块生产准入通过、字体已闭环。
- `visualStatus` 只有 `fp-new-25`、`wf-old-03` 为 `visually-sampled`；其余 99 块为
  `visually-pending`（6 块拒收块另附 `rejection-json-structural` 证据）。
- `productionStatus` 101/101 为 `production-quarantined`，**没有任何 `production-approved`**。

## 10. 回滚

只删除本阶段新增物：`apps/site-runtime/block-adapted/` 下 101 个目录与 `README.md`、
`docs/dev/w16-s3-{cost-execution-plan.md,cost-lock.json,handoff.md,adaptation-a1.json,
adaptation-a2.json,adaptation-a3.json,batch-contract-audit.json,batch-visual-sampling.md,
batch-risk-audit.json,batch-matrix.json}`、`tests/unit/templates/batch-adapt-101.test.ts`、
`tests/unit/templates/batch-adaptation.ts`；对 ROADMAP/ARCHITECTURE/README 做精确反向编辑。
不使用 `git reset` / `git clean`，不整文件恢复继承内容，不删 `design-exports`、S2 草稿与审计、
S3 适配器、W14 工作树或其它工作树锁。

## 11. 锁

本阶段主锁由主线程单一会话持有（`.lock`，session `w16-s3-cost-20261104-exec`），A1/A2/A3/B1/B2/B3
子代理未创建、抢占或删除锁，并已全部退出。锁记录与释放时间见 `docs/dev/w16-s3-cost-lock.json`。
