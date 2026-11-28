---
title: W16 S4 性价比阶段主对话独立验收
summary: S4 增量测试与保护边界复核、证据口径订正及 S5 工作树准备计划
status: living
updated: 2026-11-04
sources:
  - docs/dev/w16-s4-strong-master-acceptance.md
  - docs/dev/w16-s4-cost-execution-plan.md
  - docs/dev/w16-s4-batch-evidence.md
  - docs/dev/w16-s4-batch-matrix.json
  - docs/dev/w16-s4-handoff.md
  - docs/dev/w16-block-page-style-implementation-plan.md
---

# W16 S4 性价比阶段主对话独立验收

## 1. 验收结论与范围

2026-11-04 主对话独立核对实际差异、断言、矩阵与保护文件，并复跑定向、全量、夹具与文档门禁，接受 S4 性价比阶段交付。
结合已验收的强模型及返修，S4 内容编译与闭包阶段收口，允许准备 S5 强模型阶段。进度以 ROADMAP §2/§4.5 为准。
S3 字体、许可、人工视觉和生产准入继续开放；S4 不提供 v2 SSR 或真实 v2 发布验收证据。

源工作树为 `E:/project/code/Photography/w16-s4-content-binding`，detached HEAD 为
`ef29e08581c124ae2ff48f40c2bfced289c624a0`。本轮没有业务实现变更，不提交、合并、推送或创建执行对话。

## 2. 独立检查与证据口径订正

- 性价比阶段新增 14 文件：6 个测试文件、1 个测试辅助、4 份矩阵/审计 JSON、3 份计划/证据/接力文档。
  继承业务实现、既有测试、85 项声明、冻结规格和 ADR 未被本阶段改动；活文档仅 ROADMAP 与机械索引更新。
- 85 个唯一 ID 与 S3 adapted 清单及 S4 review 声明一致；63 indexed / 22 repeat，45 context / 40 works。
  baseline 85、fixedVsFollow 40、detailContext 45、multiInstance 85，16 个拒收项未进入成功输入。
- 六文件测试数为 342 + 5 + 4 + 3 + 27 + 12 = 393。执行对话把全量输出写进定向命令结果；
  主对话真实定向为 6 文件、393 项通过。保留原记录归属并订正其解释，不声称执行对话当时隔离跑过六文件。
- snapshot 共 11 场景，分为 7 个 disk-guard 与 4 个 in-memory；执行报告“11 个 disk-guard 加 4 个 in-memory”有误。
  落盘矩阵和交接已按 7 + 4 记录，主对话据实际断言验收。矩阵校验测试另计，不把场景数直接当测试数。
- 真实磁盘 guard 只证明既有 v1 写入路径；v2 是只读加载和解析。v1 第一次 rename 失败、派生图档位漂移等未执行项保持开放。
- `type:text` 整条多语言绑定的保守摘要仍可能令同页全部语言 stale，但不跨页扩散；本阶段没有改变这一行为。

## 3. 主对话本轮实际验证

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| `pnpm test -- tests/unit/compose/s4-batch-bindings.test.ts tests/unit/validation/s4-reference-matrix.test.ts tests/unit/checks/s4-check-matrix.test.ts tests/unit/skill-cli/s4-readonly-check-matrix.test.ts tests/unit/compose/s4-freshness-matrix.test.ts tests/unit/skill-cli/s4-snapshot-matrix.test.ts` | 0 | 6 文件、393 项通过 |
| `pnpm check` | 0 | 172 文件、2451 通过、1 跳过；类型、lint、依赖边界、格式通过，3 条既有 Studio warning |
| `pnpm fixtures:verify` | 0 | 2 文件、8 通过、1 跳过 |
| `pnpm docs:check` | 0 | 10 条规则通过；管理记录变更后重新生成索引并复核 |
| `git diff --check` | 0 | 无空白错误 |

本轮未运行 E2E、visual、desktop，没有独立子代理审查；主对话亲自验收。
执行对话开发期失败和修复记录继续保留在 batch-evidence，不把最终绿灯描述成首次即通过。

四棵保护树路径集合和 SHA-256 共 693/693 一致，无缺失、多余或变化。
`family.json` SHA-256 为 `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`，
registry 仍为 0 blocks / 0 compositions / 0 fonts，provenance 为 quarantined。
`pnpm-lock.yaml` SHA-256 为 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`，TypeScript 为 6.0.3。

## 4. S5 工作树准备计划与自检

目标是只准备完整继承 S0-S4 成果的隔离工作树，不实现 S5 业务，不安装依赖。
目标路径为 `E:/project/code/Photography/w16-s5-block-runtime`，基线仍为上述 detached HEAD；
S0-S4 大量交付未提交，因此只有裸 HEAD 的新树不合格，必须继承已验收的 Git tracked 改动和必要 untracked 文件。

涉及文件仅本验收记录、ROADMAP 的 S4/S5 状态、batch-evidence 两处证据口径和机械 docs 索引；冻结契约与业务实现不动。
提交切片为“管理验收记录”和“工作树准备证据”两部分，均只留本地，不执行 Git 提交。

原子步骤：

1. 核验源树当前锁归属和 keeper 存活，保存管理文件前像；确认目标目录与 Git 注册均不存在。
2. 登记验收和证据订正，机械再生成索引，复跑 docs 门禁与差异检查。
3. 用精确 HEAD 创建 detached 工作树；目标取得独立锁后，复制 Git 列出的变更与必要 untracked，保留路径及字节。
4. 排除 `.git`、锁、keeper、node_modules、构建与测试产物；如有删除只处理新目标内相应文件，不删源文件。
5. 独立比较源/目标继承文件路径集合、SHA-256、Git 状态和 HEAD，复核 693 个保护文件、族状态和依赖锁。
6. 继承清单、保护摘要、复制核验落临时证据目录；正常结束只释放本主对话持有的源/目标锁。
7. 输出单一纯文本代码块中的完整 S5 强模型提示词，用户手动新开对话；强模型禁止子代理，阶段待拍板项先与用户闭环。

准备验收清单：目标路径正确；源树不丢改动；目标完整继承；未复制运行锁/依赖目录；HEAD 不变；保护摘要不变；
没有提交/合并/推送/执行对话；未把 review-only、quarantine 或字体缺口当准入完成；最终回复只按实测说明准备结果。

## 5. S5 接力边界

S5 消费 handoff 中的稳定接口，实现有序 SSR、按页资源闭包、渐进增强、中性骨架与状态、真实 v2 构建和 snapshot 提升前重检。
v1 渲染契约常量不得直接全局改为 v3；旧发布政策 P3 如被触及须先由用户裁决，P4 只阻官方组合上架。
review-only 85 项仅进入隔离审查/测试路径，正式路径继续拒绝 quarantine；不增加生产绕过开关或伪标 approved。
原始 12 份脚本不因静态审计自动获执行许可；字体和许可缺口不靠 fallback 证明视觉一致。
16 项拒收修复、Studio 编辑器、官方组合定稿、生产 registry、zod 消除和旧资产删除不属 S5 强模型默认范围。

## 6. 回滚

管理变更保存前像于本机临时证据目录 `C:/Users/fzp/AppData/Local/Temp/w16-s4-cost-master-acceptance-20261104/preimages/`，
路径仅作本次证据索引，不是运行配置或迁移前提。回滚时先取得锁并确认后像，再逐 hunk 撤销本轮管理增补及新验收文件，重生成索引。
新 S5 树只有在核对确无后续用户成果时才可撤销；保留源树所有交付，不 reset/clean/checkout/restore 或整文件覆盖继承成果。

## 7. S5 准备执行回执

已创建 `E:/project/code/Photography/w16-s5-block-runtime`，detached HEAD 与源树一致。
继承共 887 文件（60 tracked 修改 + 827 untracked）；源/目标路径集合、逐文件 SHA-256、Git 状态均一致，
693 个保护文件再次一致，registry 仍为 0/0/0，族清单和依赖锁摘要仍为 §3 数值。
复制与独立核验记录位于本机临时证据目录 `C:/Users/fzp/AppData/Local/Temp/w16-s5-preparation-20261104/`：
`inherited-baseline.json`、`protected-files.json`、`copy-receipt.json`、`copy-verification.json`。
这些路径仅定位本轮运行证据，不写入产品配置；其它机器缺少时须从实际文件重建，不沿用旧用户名或机器配置。

准备计划有一项实际差异：没有单独执行安装命令，也未复制源 node_modules；
但在目标执行 `pnpm docs:check` 时，pnpm 自动按现有 lockfile 从本机 store 装配 523 个既有包，downloaded=0，
并执行既有 prepare/husky。目标现有 node_modules，锁文件与依赖版本未变；不能描述为“目标尚未装配依赖”。
目标 docs:check 的 10 条规则和 git diff --check 均退出 0；S4 全量测试证据来自源树，未冒充目标已重跑全量。
S5 业务实现尚未开始，未创建执行对话，用户需手动新开强模型对话并粘贴完整提示词。
