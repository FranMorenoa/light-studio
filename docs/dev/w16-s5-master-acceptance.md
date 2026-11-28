---
title: W16 S5 强模型主对话独立验收
summary: S5 强模型最小交付独立差异复核、目标门禁复跑与性价比阶段放行
status: living
updated: 2026-11-05
sources:
  - docs/dev/w16-s5-strong-execution-plan.md
  - docs/dev/w16-s5-evidence.md
  - docs/dev/w16-s5-file-delta.json
  - docs/dev/w16-s5-handoff-checklist.md
  - docs/dev/w16-s4-master-acceptance.md
  - docs/adr/0072-w16-s5-runtime-and-manifest.md
---

# W16 S5 强模型主对话独立验收

## 结论与范围

2026-11-05 主对话独立复核后，接受 S5 强模型最小交付，放行同一工作树的 S5 性价比批量测试扩展。
这不是 S5 整体完成，不放行 S6，不代表真实源稿视觉通过、生产准入、部署或 P3/P4 决策完成。

工作树为 `E:/project/code/Photography/w16-s5-block-runtime`，detached HEAD 为
`ef29e08581c124ae2ff48f40c2bfced289c624a0`。执行者单人完成，没有子代理；不提交、合并、推送或改 HEAD。
P2-A、S4-B1、D-209 继续按既有结论；S5 新增决策记于 ADR-0072 / D-220、D-221，阶段待拍板项为 0。

## 独立核验

- `docs/dev/w16-s5-file-delta.json` 的文件数组登记 57 个唯一路径：35 新增、22 修改；其中 `docs/README.md` 已是修改项，
  因此 `counts.index=1` 不能再重复相加为另一唯一文件。阶段报告的“58”应理解为计数口径待修，不改变已核验的 57 个路径。
  57 项 after SHA 全匹配；22 项 before SHA 与 S4 源树对应文件全匹配。
- 有序 SSR、资源清单、项目/manifest 版本分派、生产与 review 隔离、增强失败保留 SSR 等关键路径与用例已抽查。
  E2E 实际验证三块顺序、重复实例、无 JS、当前作品上下文、资源请求和中性状态；失败提升反例由写盘测试覆盖。
- 四棵保护树 693/693 路径与摘要一致。`family.json` SHA-256 为
  `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`，registry 仍为
  0 blocks / 0 compositions / 0 fonts、quarantined。
- `pnpm-lock.yaml` SHA-256 仍为
  `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`；TypeScript 为 6.0.3。
  与 S4 基线相比没有新增依赖，core-schema 运行时仍只有既有 zod。
- 真实 `fp-new-25` 只作为 review 构建机制样本；缺原字体和许可，不能证明源稿视觉等价。12 份原脚本未执行。
  16 个拒收项、来源/许可缺口、S6/S7 工作保持原归属。

## 主对话实跑门禁

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| S5 定向 `pnpm test -- ...` | 0 | 11 文件、199 通过 |
| `pnpm check` | 0 | 181 文件、2489 通过、1 跳过；0 lint error，3 条既有 Studio warning |
| `pnpm fixtures:verify` | 0 | 2 文件、8 通过、1 跳过 |
| `PSB_TEST_PORT_BASE=4620 pnpm test:e2e tests/e2e/block-build.spec.ts` | 0 | 1 文件、4 通过 |
| `PSB_VISUAL_SCOPE=block-runtime pnpm test:visual tests/visual/block-composed.spec.ts` | 0 | 1 文件、2 通过 |
| `pnpm docs:check` | 0 | 10 条规则通过 |
| `git diff --check` | 0 | 无空白错误 |

Windows PowerShell 下须用 `$env:PSB_TEST_PORT_BASE='4620'` 和 `$env:PSB_VISUAL_SCOPE='block-runtime'` 设置环境变量；
执行环境专用语法调整不改变命令和验收范围。并行运行测试时一次 docs 检查碰到测试临时目录的短暂清理，
停止并发后独立重跑通过。`test:desktop` 未运行：本轮没有 apps/desktop 或桌面装配改动。

## 下一步与回滚边界

性价比阶段沿用本工作树，不再从旧 HEAD 新开树；按 `docs/dev/w16-s5-handoff-checklist.md` 拆分三个互不冲突的测试写域：
85 项适用 SSR 组合、资源/freshness/snapshot 矩阵、浏览器与视觉扩展。子代理不得改共享运行时、稳定接口、生产 registry、四棵保护资产或根配置；
若暴露真实接口缺陷，先以失败证据报告，不通过批量测试自行扩范围。性价比主线程独占整合、最终证据、路线图和根门禁。

回滚仅反转增量清单中 S5 hunk；新增文件先核对 SHA，保护继承成果；不得 reset、clean、checkout、restore 或整文件覆盖。
本次主对话只改管理文档与索引：路线图、架构轮次、接力清单、此验收记录及机械生成的 docs README；未改业务实现。

主对话验收叠加在强模型原始快照之上，影响 `docs/ARCHITECTURE.md`、`docs/ROADMAP.md`、
`docs/dev/w16-s5-handoff-checklist.md`，并机械重生成 `docs/README.md`。为保留回滚边界，原 file-delta 的 after SHA
仅表示强模型交卷时点；当前完整验收后 SHA 如下，后续反向操作须先分离这些验收增量，不得用旧摘要覆盖：

| 文件 | 主对话验收后 SHA-256 |
| --- | --- |
| `docs/ARCHITECTURE.md` | `4f08e530631cb98f7b37a3a9850300ede3210b6296e1d371a00fc1e0726a16cd` |
| `docs/ROADMAP.md` | `1dd1b2e09b8fab6ee9af49693dd406c731290d3b3c30404425456ecc63d7c2a7` |
| `docs/dev/w16-s5-handoff-checklist.md` | `596758cb1d977f7715c947dfb41ab301de03b9c8ab155f56789ab4220285ebac` |
| `docs/README.md` | `c4a46d16af47ea1661bb4a11861e8f13868fcb15231ec02a428597bf552080eb` |
