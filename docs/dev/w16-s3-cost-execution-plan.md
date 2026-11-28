---
title: W16 S3 性价比批量适配执行计划与自检
summary: 101 板块批量适配、分片证据、契约审计、视觉抽样与 S3→S4 交接的执行边界；全部维持 quarantined
status: living
updated: 2026-11-04
sources:
  - docs/dev/w16-s3-strong-execution-plan.md
  - docs/dev/w16-s3-evidence.md
  - docs/dev/w16-s2-provenance-audit.md
  - docs/dev/w16-s2-cost-partitions.json
  - docs/adr/0066-w16-s3-adapter-dependencies.md
  - docs/adr/0067-w16-s3-adaptation-diagnostic.md
  - docs/adr/0068-w16-s3-adapter-diagnostic-result.md
  - docs/specs/template-contract.md
  - docs/specs/diagnostics.md
---

# W16 S3 性价比批量适配执行计划与自检

## 1. 基线与边界

- 工作树：`E:\project\code\Photography\w16-s3-block-adaptation`；HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`；detached HEAD。
- 继承的 S0/S1/S2/S3 未提交交付全部按现状保留；不 reset、不 clean、不 checkout/restore 覆盖。
- 本阶段只做批量适配、证据、有限视觉抽样和交接；不做 S4 内容绑定、S5 真实构建、S6 Studio、S7 终验或生产准入。
- 101 项首批名单保持完整；所有项 `provenance.status=quarantined`；正式 `black-gold` registry 保持 0 blocks / 0 compositions / 0 fonts。

## 2. 适配 API 调用方式

- 复用已验收的 `adaptBlock(bundle, { instanceId })`（`packages/templates/src/adapt-block.ts`），不新增适配 API、不改公开契约、不新增依赖。
- 批量 runner 位于测试侧（`tests/unit/templates/batch-adaptation.ts`，由 `batch-adapt-101.test.ts` 驱动），只读取：
  - `apps/site-runtime/block-drafts/<id>/block.json`（S2 草稿清单）；
  - `apps/site-runtime/design-exports/<id>/index.html|style.css|script.mjs|block.json`（原始档案，只读）。
- 输入先按 loader 语义独立复核：`BlockManifestSchema`、`validateBlockManifestStructure`、`computeManifestDigest` 自洽、variant 声明文件 bytes/sha256、`provenance.sourceSha256` 三方一致、`provenance.status=quarantined`。不一致时以 `block.resource_invalid` / `block.invalid_manifest` 既有 code 结构化拒收，不进入适配。
- 复核通过后构造内存 `BlockBundle`（不传 script 文本），调用 `adaptBlock`。`instanceId` 固定为 `w16s3-<block-id>`，保证多实例隔离且可重跑。
- 适配失败直接采用 `Result` 的 `{ code, severity, params, target }`（`block.adaptation_unsupported`），不拼自然语言，不用视觉补丁；
- 适配成功后再独立重算输出 SHA-256，与 `adaptedSha256` 对照；脚本只记录摘要与静态审计引用，`scriptLoaded=false`。

## 3. 产物目录与隔离

实际路径（复用 S3 “适配产物与生产 registry 分离”的既有边界，不另造第二套生产格式）：

```text
apps/site-runtime/block-adapted/          # 隔离适配区，不是 style-families 生产树
  README.md                               # 声明 review-only / quarantined / 非生产
  <block-id>/
    index.html                            # 仅适配成功项
    style.css                             # 仅适配成功项
    adaptation.json                       # 成功记录：摘要、字体、脚本、来源、运行标识
    rejection.json                        # 仅拒收项：阶段、诊断、输入摘要、重试与归属
docs/dev/w16-s3-adaptation-a1.json        # A1 分片汇总
docs/dev/w16-s3-adaptation-a2.json        # A2 分片汇总
docs/dev/w16-s3-adaptation-a3.json        # A3 分片汇总
docs/dev/w16-s3-batch-matrix.json         # 101 项合并矩阵
```

- 生产 registry 扫描根仍是 `apps/site-runtime/style-families/black-gold`，`block-adapted` 不在其中；不写 `family.json`，不写 `blocks/<id>` 生产目录。
- 成功项与拒收项互斥：拒收项目录不保留 HTML/CSS，避免空白页掩盖失败；rerun 时先清空本分片自己的块目录再写入。

## 4. 子代理拆分与互斥写域

| 任务 | 板块 | 允许写入 |
| --- | --- | --- |
| A1 | `fp-new-01`～`fp-new-49`（49） | `apps/site-runtime/block-adapted/<a1-id>/**`、`docs/dev/w16-s3-adaptation-a1.json` |
| A2 | `fp-old-17`～`fp-old-31` + `wf-old-01`～`wf-old-08`（23） | `apps/site-runtime/block-adapted/<a2-id>/**`、`docs/dev/w16-s3-adaptation-a2.json` |
| A3 | `hl-new-50`～`hl-new-70` + `wf-old-09`、`wf-old-10-mosaic`、`wf-old-11`～`wf-old-16`（29） | `apps/site-runtime/block-adapted/<a3-id>/**`、`docs/dev/w16-s3-adaptation-a3.json` |
| B1 | 批量结果契约审计 | `docs/dev/w16-s3-batch-contract-audit.json` |
| B2 | 代表性视觉抽样与配对证据 | `docs/dev/w16-s3-batch-visual-sampling.md`；必要时 `tests/visual/support/w16-s3-batch/**` |
| B3 | 脚本/字体/许可/拒收风险汇总 | `docs/dev/w16-s3-batch-risk-audit.json` |

- A1/A2/A3 并行计算与写入，各自只处理自己的板块；不共同修改任何 JSON、共享文档、schema、registry、适配 API、生产 `family.json` 或原始档案。
- B1/B2/B3 在 A 完成后并行，只读 A 的产物与 S2 审计，各自写自己的文件。
- 子代理不创建、抢占或删除 `.lock`；主线程持有会话主锁至全部子代理退出。

## 5. 汇总、诊断与矩阵

- 每个分片 JSON：`{ generated, partition, total, adapted, rejected, blocks[] }`，按 `blockId` 字典序；每条记录含原始/适配摘要、字体、脚本、来源/许可、诊断、可重跑与归属。
- 主线程合并三个分片为 `w16-s3-batch-matrix.json`，要求 101 条、唯一、无遗漏、无重复；`productionStatus` 一律 `production-quarantined`，`production-approved` 计数必须为 0。
- 诊断主结构只保留 `{ code, severity, params, target }` 与批量阶段的 `stage`；自然语言只出现在审计报告的说明栏，不进入规则输出。
- 顺序无关与重复稳定：runner 分别按升序与降序适配并逐块比较摘要；分片 JSON 与产物内容不含时间戳（`verifiedAt` 为固定运行日期），重复运行应字节一致。

## 6. 生产 registry 防污染

- 不调用 `createBlockRegistry` 之外的写入口；不写 `style-families/**`、`family.json`、`compositions/**`、`fonts/**`。
- 每次批量收尾复核：`family.json` 的 `blocks/compositions/fonts` 仍为空，`provenance.status=quarantined`，registry 0 块 / 0 组合。
- `block-adapted/README.md` 明示该目录不是生产资源，禁止直接登记或复制为生产块。

## 7. 锁、回滚与验证

- 主线程 `.lock` 记录会话与 keeper PID；只释放本轮创建的锁，不清理其它工作树/陈旧锁，不触碰 W14。
- 回滚只删除本轮新增：`block-adapted/**`、`w16-s3-*.json`、`w16-s3-*.md`、批量测试/支撑文件，以及 `ROADMAP`/`ARCHITECTURE`/`README` 的精确增补；不 reset/clean/整文件恢复。
- 验证顺序：定向批量测试 → templates 单测 → `PSB_VISUAL_SCOPE=block-review pnpm test:visual` → `pnpm check` → `pnpm docs:check`。不运行 `test:e2e` / `test:desktop` / `fixtures:verify`（本阶段未改对应夹具或行为），报告中说明。

## 8. 开工前自检

- [x] 只复用 `adaptBlock` 与既有 `Result` / `block.adaptation_unsupported`，不改公开契约、诊断结构、隔离策略或依赖。
- [x] 101 项来源为 `w16-s2-cost-partitions.json`，总数/唯一性在 runner 中断言；名单不因拒收缩减。
- [x] 原始档案只读；脚本不执行、不联网、不进入适配束；字体不下载、不以 fallback 冒充。
- [x] 适配产物与生产 registry 物理隔离；`quarantined` 与 0 块/0 组合在收尾复核。
- [x] 子代理写域互斥；主线程持锁并负责合并、矩阵、交接与最终验证。
- [x] 视觉抽样只覆盖代表项，报告不得写成 101 项视觉验收。

自检结论：本计划不触发任何待拍板项，可开始实现批量 runner 与分片执行。
