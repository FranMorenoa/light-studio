---
title: W16 S7 P3/P4 保守方向正式化
summary: 旧版项目维持只读并以显式确认升级，兼容窗口与退场条件明确前不移除 legacy 读取入口；来源、许可和资产审核完成前不发布官方组合名单，生产 registry 保持 quarantined / 0 compositions
status: accepted
date: 2026-11-08
deciders: 站长（产品裁决）、工程（文档正式化）
sources:
  - docs/ROADMAP.md
  - docs/specs/data-model.md
  - docs/specs/template-contract.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-s7-master-acceptance.md
  - docs/records/2026-11-07-w16-s7-工作树手记.md
---

# ADR-0078：W16 S7 P3/P4 保守方向正式化

## 0. 状态与编号

本 ADR 把站长已确认的 P3/P4 保守方向写成权威决策。主干 `ef29e08581c124ae2ff48f40c2bfced289c624a0` 的 ADR 末号是 0077、D 末号是 D-226；本 ADR 取 0078，登记 D-227（P3）与 D-228（P4）。

本轮**只做决策与文档正式化**：不实现退役、不删除旧入口、不发布官方组合、不开放生产准入、不切换默认写入、不重跑性能、不判定 B-02。S7 整体仍未完成，W16 终验与生产放行未发生。

## 1. 缺口

P3 与 P4 在 S1 收尾时被保留为局部政策项：

- P3 问的是「旧项目可否不升级继续发布、兼容多久、legacy 何时退场」。S7 工程切片只验证了 v1 只读、显式 v2 升级与恢复，没有裁决兼容窗口和退场条件。
- P4 问的是「首批官方页面组合用哪几组导出块、哪些用途」。S3/S4/S5/S6/S7 只验证了 quarantined 不可见与 0/0/0 口径，没有完成来源、许可和资产审核，也没有发布官方组合名单。

这两项如果只留在工作树手记或对话里，后续阶段容易把「工程已验证」误读成「政策已放行」。本 ADR 把保守方向固定为可引用的决策，并明确后续执行门槛。

## 2. D-227：P3 旧项目读取与升级政策（legacy 迁移通道保留条款已于 2026-12-11 superseded by D-302 / ADR-0101）

**结论：旧版项目维持只读；升级到 v2 必须显式确认；在兼容窗口和退场条件明确前，不移除旧版读取入口。**

具体含义：

1. `schemaVersion=1` 项目继续只读兼容：打开、预览和检查不得写回，不得隐式升级，不得把 `modules`/`layoutId`/旧 `template` 自动改写成 `blocks[]`。
2. 升级到 `schemaVersion=2` 必须由用户明确确认；升级沿用既有 `.lock`、preimage、临时副本、校验、原子替换与恢复记录语义。失败或中断保留原项目字节与现场。
3. 在兼容窗口和退场条件明确前，不得移除旧版读取入口或必要的历史本地资源；不得把未升级 v1 的发布、默认写入或旧资产删除实现为默认行为。
4. 兼容窗口时长与退场条件**尚未裁决**。本 ADR 不给出天数、版本号或时间点，也不允许后续实现自行推定；该未决项作为**发布阻断项**记录，必须由后续 ADR 明确窗口、退出触发条件、用户告知、迁移兜底、数据保留与回滚方式后才能执行删除。
5. 当前 S1/S6/S7 的已实现行为与本决策一致；本 ADR 只是把该行为固定为政策，不扩大生产准入，也不代表 v2 默认写入已完成。

## 3. D-228：P4 官方组合名单门槛

**结论：来源、许可和资产审核完成前，不发布官方组合名单；生产 registry 继续保持 `quarantined` / 0 compositions。**

具体含义：

1. 在来源、许可和资产审核完成前，不发布任何官方组合名单，不把导出块或组合登记为 approved，不生成生产可安装的官方组合配方。
2. 生产 registry 保持当前事实：`black-gold` 为 0 blocks / 0 compositions / 0 fonts，`provenance.status=quarantined`。不得为了「看起来完整」而填入占位组合、猜测来源或推测许可。
3. 来源、许可和资产审核结果必须逐项有证据；无法独立证明的继续记为 unknown / quarantined，不得用当前清单自证来源，不得用系统字体、合成图或转译品冒充源稿。
4. 用户自建组合、中性系统骨架与 review-only 预览不属于「官方组合名单」，不受本门槛直接阻断；但它们也不构成生产准入或官方上架。
5. 官方组合名单、生产 registry 变更与逐资产审核必须由后续 ADR 成套登记；在那之前，P4 仍是官方组合上架的阻断项。

## 4. 下游影响与最小同步

| 文件 | 变化 |
| --- | --- |
| `docs/specs/data-model.md` §11.3 | 第 5～6 条固定 P3 的只读、显式升级、读取入口保留与「窗口未定即发布阻断」；这是 P3 的唯一权威落点 |
| `docs/specs/template-contract.md` §16.3 | 固定 P4 的官方组合名单门槛与生产 registry quarantine；并交叉引用 `data-model.md` §11.3，说明 legacy 入口退场不得早于 P3 窗口结论 |
| `docs/ARCHITECTURE.md` §2 | 追加 D-227、D-228 |
| `docs/ARCHITECTURE.md` §13 | 追加 Round 73 |
| `docs/ROADMAP.md` §2/§4.5 | 记录 P3/P4 已正式化但门槛未满足；S7 仍未完成 |

明确不动的文件与面：

- `docs/specs/project-layout.md`：目录形状不变，不重复政策。
- `docs/specs/build-output.md`：正式产物已要求 production-approved，不重述。
- `docs/specs/checks.md`、`docs/specs/diagnostics.md`：本轮不新增规则或 code。
- `docs/specs/skill-commands.md`：命令面不变。
- `docs/specs/performance.md`：预算与阈值不变，不重跑测量。
- 代码、测试、registry、四棵保护树、`pnpm-lock.yaml`、依赖与 TypeScript 版本：零改动。

## 5. 执行门槛

1. **P3 退旧删除前**：必须先有后续 ADR 明确兼容窗口时长、退场触发条件、用户告知与迁移兜底、历史资源保留范围、失败回滚；未满足前只能维持只读兼容与显式升级。
2. **P4 官方组合上架前**：必须先有后续 ADR 登记逐资产来源、许可、资产审核与人工视觉结论，并同步生产 registry 与官方组合名单；未满足前 `compositions` 保持为空、`provenance` 保持 `quarantined`。
3. 两条门槛都不因本 ADR 自动关闭；S7 不能据此勾选，W16 不能据此宣布终验，生产不能据此放行。

## 6. 验证与回滚

**验证**：本轮只改文档。以 `pnpm docs:check`、`git diff --check`、保护树 693/693 复算、`pnpm-lock.yaml` / `package.json` / `family.json` 哈希、TypeScript 6.0.3 与 registry 0/0/0 `quarantined` 为判据；不运行性能测量，不判定 B-02。

**回滚**：只撤本 ADR 与两份冻结规格的精确文档 hunk、ARCHITECTURE §2/§13 与 ROADMAP §2/§4 的本轮增量，并重新生成 `docs/README.md`；不使用 `git reset`、`git clean`、`git checkout`、`git restore` 或 HEAD 整文件覆盖，不删除继承交付。

**取代方式**：如果未来窗口或审核结论变化，新增 ADR 并在本 ADR 标注 `superseded by D-0xx`，不就地改写 D-227/D-228 的历史。
