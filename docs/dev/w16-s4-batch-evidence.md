---
title: W16 S4 性价比阶段执行证据
summary: 六个新增测试文件 393 项、全量 172 文件 2451 通过 + 1 跳过；85 项矩阵完整、16 项隔离；保护树 693/693 与 registry 0/0/0 不变；S4 仍未由本阶段验收
status: living
updated: 2026-11-04
sources:
  - docs/dev/w16-s4-cost-execution-plan.md
  - docs/dev/w16-s4-batch-matrix.json
  - docs/dev/w16-s4-binding-matrix.json
  - docs/dev/w16-s4-reference-audit.json
  - docs/dev/w16-s4-freshness-matrix.json
  - docs/dev/w16-s4-handoff.md
  - docs/dev/w16-s4-strong-master-acceptance.md
  - tests/unit/compose/s4-batch-support.ts
  - tests/unit/compose/s4-batch-bindings.test.ts
  - tests/unit/validation/s4-reference-matrix.test.ts
  - tests/unit/checks/s4-check-matrix.test.ts
  - tests/unit/skill-cli/s4-readonly-check-matrix.test.ts
  - tests/unit/compose/s4-freshness-matrix.test.ts
  - tests/unit/skill-cli/s4-snapshot-matrix.test.ts
---

# W16 S4 性价比阶段执行证据

本文件记录本阶段实际执行过的命令、结果与核对数据。**它不构成 S4 验收结论**；S4 是否收口由主对话判断。

## 1. 基线与继承核验

| 项 | 值 |
| --- | --- |
| 工作树 | `E:\project\code\Photography\w16-s4-content-binding` |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0`（detached） |
| 继承基线 | 873 项未提交文件：60 tracked 修改 + 813 untracked（含 `.lock`） |
| 执行开始新增 | 0（除本阶段文件外未新建） |
| TypeScript | 6.0.3 |
| `pnpm-lock.yaml` SHA-256 | `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad` |
| 本执行锁 | `.lock` 中 `sessionId=w16-s4-cost-20261104-exec`、`pid=57953`、`mode=session` |
| keeper | `.w16-s4-cost-keeper.pid` 记录 57953；收尾前该进程已不在运行，锁未自动清理（符合 M09-R03），按归属正常释放 |

继承基线核对：开始与结束均对四棵保护树逐文件计算 SHA-256 并与 `protected-files.json` 比对，693/693 路径集合一致、0 缺失、0 多余、0 哈希变化。继承文件中仅 `.lock`、`docs/ROADMAP.md`、`docs/README.md` 发生预期变化，其余继承文件未动。

## 2. 子代理分工与写域

| 分片 | 任务 | 允许新增（且实际仅新增） | 结果 |
| --- | --- | --- | --- |
| A | 85 项真实内容组合 | `tests/unit/compose/s4-batch-bindings.test.ts`、`docs/dev/w16-s4-binding-matrix.json` | 342 项，矩阵 85 + 16 拒收 |
| B | 引用守卫 / 检查 / 本地化 | `tests/unit/validation/s4-reference-matrix.test.ts`、`tests/unit/checks/s4-check-matrix.test.ts`、`tests/unit/skill-cli/s4-readonly-check-matrix.test.ts`、`docs/dev/w16-s4-reference-audit.json` | 5 + 4 + 3 项，审计 25 引用 + 11 检查场景 |
| C | 按页 freshness / snapshot | `tests/unit/compose/s4-freshness-matrix.test.ts`、`tests/unit/skill-cli/s4-snapshot-matrix.test.ts`、`docs/dev/w16-s4-freshness-matrix.json` | 27 + 12 项，26 freshness + 11 snapshot 场景 |

执行主线程独占：`tests/unit/compose/s4-batch-support.ts`（并行前写好并保持稳定）、执行计划、合并矩阵、证据、交接、ROADMAP 与机械索引。三个子代理均未创建对话或工作树，未触碰主线程锁；子代理写域互不重叠，集成时逐个核对无越界。

## 3. 主线程集成核验

- 合并矩阵 `docs/dev/w16-s4-batch-matrix.json`：85 个块 ID 唯一且升序，与 16 个拒收 ID 完全不相交；63 indexed / 22 repeat；45 `context` / 40 `works`；拒收仍为 15 `html-reference` + 1 `selector-global`，并逐项带 S3 隔离字段（`production-quarantined`、`visually-pending`、`fontStatus`、`licenseStatus`、`scriptStatus`）。
- 场景覆盖：baseline 85/85、fixedVsFollow 40/40（45 项记录不适用原因）、detailContext 45/45（40 项不适用原因）、multiInstance 85/85；测试串中 255 个 `$blockId` 占位符全部落到真实块 ID。
- 矩阵机械校验：review-content 的 85 个 ID、S3 的 85 adapted + 16 rejected、B/C 场景计数与测试文件存在性全部一致；合并后 `pendingDecisions` 为空。
- 固定/循环、详情/非详情的不适用项不是跳过断言，而是按输入契约（`pageKinds`、`input-type`）记录拒绝路径。

## 4. 既有覆盖与新增覆盖

**既有（只引用，不重复）**：`resolve-blocks.test.ts`、`block-freshness.test.ts`、`block-closure.test.ts`、`block-review.test.ts`、`block-references.test.ts`、`block-content.test.ts`、`block-checks.test.ts`、`block-snapshot.test.ts`；合并矩阵的 `coverageLayers.existing` 记录了各文件覆盖范围与三个 existing-coverage 场景 ID。

**新增**：六个测试文件、393 项测试：

| 文件 | 测试数 | 覆盖 |
| --- | ---: | --- |
| `s4-batch-bindings.test.ts` | 342 | 85 块真实内容解析、fixed/follow、子合集、组照封面、撤下、去重、详情隔离、多实例顺序 |
| `s4-reference-matrix.test.ts` | 5 | 25 个引用/守卫场景（23 断言 + 2 引用既有覆盖），像素闭包 vs 守卫引用 |
| `s4-check-matrix.test.ts` | 4 | CHK-10 同快照、诊断四字段、中英文查表、待绑定槽位 save/publish |
| `s4-readonly-check-matrix.test.ts` | 3 | CLI `--only` 隔离、v2 只读不写、删除预检边界 |
| `s4-freshness-matrix.test.ts` | 27 | 26 个按页传播/隔离场景，五 scope、zh/en、P1–P4/W2 |
| `s4-snapshot-matrix.test.ts` | 12 | 11 个 snapshot 场景：7 disk-guard + 4 in-memory |

**不适用（7）**：A 的两个契约拒绝路径（45 + 40 个块各记原因）、`check-design-recipe-pending-slot`、`v2-real-write-promotion`、`v2-ssr-render`、`asset-derived-file-drift`、`adaptation-evidence-disk-load`。**未执行（4）**：`v1-promotion-first-rename-failure`、`test:e2e`、`test:visual`、`test:desktop`；均如实标为 not-run，不计入覆盖。

## 5. 实际命令与结果

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| `pnpm test -- <六个新测试路径>` | 0 | 执行对话原记录为 172 文件、2451 通过 + 1 跳过，属于全量口径，不作为定向计数；2026-11-04 主对话独立定向复跑为 6 文件、393 项通过（342 / 5 / 4 / 3 / 27 / 12） |
| `pnpm exec prettier --write <本轮新增文件>` | 0 | 仅 `w16-s4-batch-matrix.json` 需要重排，其余 unchanged |
| `pnpm check`（首次） | 1 | 类型、lint、依赖边界通过；`prettier --check` 报 `w16-s4-batch-matrix.json` 未格式化 |
| `pnpm check`（修复后） | 0 | 172 文件、2451 通过 + 1 跳过；lint 仅 3 条既有 warning（0 error） |
| `pnpm fixtures:verify` | 0 | 2 文件、8 通过 + 1 跳过 |
| `pnpm docs:check` | 0 | 收尾实测 10 条规则通过，见 §10；主对话独立复跑亦通过 |
| `git diff --check` | 0 | 无空白错误 |
| 保护树校验脚本 | 0 | 693/693、0 changed；`family.json` 哈希匹配；registry 0/0/0 |

开发期首次失败与处理（保留记录，不掩盖）：

1. 分片 A：`inputDigest` 位于块级而非输入级、封面视图下标判断错误 → 修正断言目标，未放宽实现。
2. 分片 B：`legacyPayload` 使用短 ID 被 `ModuleSchema` 的 ULID 规则拒绝 → 改为 26 位 ULID；`workIds` 顺序、默认作品地址触发合成详情页 `params_invalid` → 显式设置页面地址。
3. 分片 C：预期 follow 子项移除/合集撤下只影响 `content`，实际为 `content+project+assets`（作品地址依赖消失）→ 按实际依赖修正矩阵与断言，未放宽。
4. 并行期一次全量跑出现 1 个失败，原因是分片 C 的 JSON 尚未落盘；三片全部落地后复跑通过。
5. 合并脚本首次断言所有 snapshot 场景都是 disk-guard，实际为 7 + 4 → 修正脚本统计口径（不改测试）。
6. 最终门禁首次失败仅因合并矩阵格式；Prettier 修复后重跑通过。

## 6. 诊断与多语言

- 七个 S4 code 全部在 `docs/specs/diagnostics.md` 登记：`block.incompatible`、`block.params_invalid`、`block.binding_missing`、`block.content_insufficient`、`block.empty`、`block.overflow`、`block.fallback_unconfirmed`。
- 每条诊断严格 `{code,severity,params,target}` 四字段；中英文表 `packages/i18n/src/messages/{en,zh-CN}/diagnostics.json` 对 7 个 code 完整。
- CHK-10 从同一 resolved snapshot 解析；`--only` 只执行选中规则，未执行规则不产生 pass；多语言检查共享同一 snapshot。

## 7. 保护状态与不可变项（收尾实测）

| 项 | 结果 |
| --- | --- |
| 四棵保护树 | 693/693 路径一致、SHA-256 全一致 |
| 首批名单 / adapted / rejected | 101 / 85 / 16 不变 |
| 拒收构成 | 15 `html-reference` + 1 `selector-global` |
| 正式 registry | 0 blocks / 0 compositions / 0 fonts（`provenance=quarantined`） |
| `family.json` SHA-256 | `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6` |
| 依赖 | 未新增，`pnpm-lock.yaml` 哈希不变 |
| 业务实现 / 公开接口 | 未修改；85 项声明、冻结规格、ADR 未修改 |

## 8. 待拍板项与未完成事项

- 阶段相关待拍板项：**无**。本阶段未发现架构或接口缺陷；`type:text` 整条绑定导致全语言页面 stale 属既有保守语义，已记录不阻断。
- 未完成并明确归属：S3 字体/许可/人工视觉/生产准入；S5 v2 SSR/脚本/中性骨架/真实构建；S6 Studio；S7 全链路。`v1-promotion-first-rename-failure` 与派生图档位漂移留待后续构建/测试补强。
- E2E / visual / desktop 本轮未运行，不冒充通过。

## 9. 回滚

只删除本阶段新增的 14 个文件：执行计划、`s4-batch-support.ts`、A 的 2 个、B 的 4 个、C 的 3 个、合并矩阵、本证据、交接；对 `docs/ROADMAP.md` §2/§4 与本阶段状态句做精确反向修改；由 `node scripts/check-agent-docs.mjs --write-index` 反向重生成 `docs/README.md`。保留全部继承交付，不使用 reset / clean / checkout / restore 或整文件恢复。

## 10. 收尾记录

- `pnpm docs:check`：退出 0（10 条规则全过，2026-11-04 收尾实测）；`docs/README.md` 已由 `node scripts/check-agent-docs.mjs --write-index` 重新生成（收录 197 篇，规则 4 一致）。
- 锁释放：`.lock` 的 `sessionId=w16-s4-cost-20261104-exec`、`task` 与本执行对话一致，`.w16-s4-cost-keeper.pid` 记录 PID 57953（进程已不在运行）。按 M09-R03 不自动清锁；收尾在全部写入与门禁完成后核验归属，仅删除本对话的 `.lock` 与 `.w16-s4-cost-keeper.pid`，释放后不再进行仓库写入。
