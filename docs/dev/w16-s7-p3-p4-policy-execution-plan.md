---
title: W16 S7 P3/P4 保守方向正式化执行计划
summary: 按站长已确认方向，把旧项目只读/显式升级与官方组合名单门槛写成 ADR-0078 与两份冻结规格的最小同步；只做文档，不实现退役、不开放生产
status: living
updated: 2026-11-08
sources:
  - docs/ROADMAP.md
  - docs/ARCHITECTURE.md
  - docs/specs/data-model.md
  - docs/specs/template-contract.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-s7-master-acceptance.md
  - docs/records/2026-11-07-w16-s7-工作树手记.md
---

# W16 S7 P3/P4 保守方向正式化执行计划

> **旧政策实施记录，不再派发。** [ADR-0081](../adr/0081-w16-first-release-single-project-format.md) 仅取代把旧兼容期限和退场作为首发前置的 P3 条款；P4 的素材许可审核、隔离和生产准入不变。

> 本计划只服务一件事：把站长已经确认的 P3/P4 保守方向写成权威 ADR，并只在有归属的冻结规格里做最小同步。**不实现退役、不发布官方组合、不开放生产准入。**

## 1. 目标

1. 用一份新 ADR 正式记录两条产品决策：
   - P3：旧版项目维持只读；升级到 v2 必须显式确认；在兼容窗口和退场条件明确前，不移除旧版读取入口。
   - P4：来源、许可和资产审核完成前，不发布官方组合名单；生产 registry 继续保持 `quarantined` / 0 compositions。
2. 把两条决策分别落到唯一权威的冻结规格位置，避免在 ADR 之外重复维护决策表。
3. 明确后续执行门槛：P3 的兼容窗口与退场条件、P4 的来源/许可/资产审核与官方名单，都必须由后续 ADR 关闭；本轮不替站长补期限、不虚构审核结果。
4. 保持 S7 的整体状态为「未完成」、生产状态为「未放行」。

## 2. 已核对事实（本计划写作时）

| 项 | 值 |
| --- | --- |
| 工作树 | `E:\project\code\Photography\w16-s7-p3-p4-policy` |
| 分支 | `feat/p-w16-s7-policy-decisions` |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| ADR 末号 | 0077（`docs/adr/0077-w16-s6-preview-resource-mount.md`） |
| D 末号 | D-226（`ADR-0077`） |
| 本轮新编号 | ADR-0078；D-227（P3）、D-228（P4） |
| 本树锁 | `.lock` session `w16-s7-p3-p4-policy-20261108-exec`，keeper PID 55540（真实存活） |
| 保护面 | 四棵保护树 693 文件；聚合 SHA-256 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` |
| 生产 registry | `black-gold`：0 blocks / 0 compositions / 0 fonts，`provenance.status=quarantined`，`family.json` SHA-256 `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6` |
| 依赖与工具链 | `pnpm-lock.yaml` SHA-256 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`；TypeScript 6.0.3 |
| P3 现有权威落点 | `docs/specs/data-model.md` §11.3 第 5 条 |
| P4 现有权威落点 | `docs/specs/template-contract.md` §16.3 |
| 现有未决记录 | `docs/records/2026-11-07-w16-s7-工作树手记.md` §1（P3/P4）与 `docs/dev/w16-s7-master-acceptance.md` 文末 |

## 3. 架构取舍

1. **ADR 是决策权威，冻结规格只做下游最小同步。** 决策理由、门槛和未决项写在 `ADR-0078`；冻结规格只写「本文件的哪个语义因此变化」，不复述整张决策表。
2. **P3 只落 `data-model.md` §11.3。** 该节已经拥有「v1 只读 / v2 升级 / 兼容窗口与旧资产删除由后续裁决」的语义，是 P3 的唯一归属。`project-layout.md` §15 只定义目录形状，不重复政策；`template-contract.md` §16.3 只加一条指向 `data-model.md` 的交叉引用，说明 legacy 入口退场不得早于 P3 窗口结论。
3. **P4 只落 `template-contract.md` §16.3。** 该节已经拥有「族、组合与旧模板边界」，是生产组合名单与 registry quarantine 的唯一归属。`build-output.md` §15 的「正式产物要求 production-approved」已经存在，不再重述。
4. **不新增诊断 code、不改检查时机、不改命令面、不改性能阈值。** 本轮没有新规则，也没有新发布行为；`diagnostics.md`、`checks.md`、`skill-commands.md`、`performance.md` 不动。
5. **不编造期限与审核结果。** P3 兼容窗口时长与退场条件未定，明确写为发布阻断项；P4 来源、许可和资产审核未完成，明确写为官方组合上架的阻断项。两者都不得用「先默认」「先放行」填空。
6. **只动文档与索引。** 不碰代码、测试、registry、保护资产、依赖、性能测量和打包产物；不重跑性能，不判定 B-02。

## 4. 涉及文件与逐文件职责

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `docs/adr/0078-w16-s7-p3-p4-conservative-policy.md` | 新增 | 唯一决策记录：P3/D-227、P4/D-228、执行门槛、下游同步清单、验证与回滚 |
| `docs/specs/data-model.md` | 最小修改 | §11.3 第 5～6 条：v1 只读、v2 显式升级、窗口/退场明确前不移除 legacy 读取入口；窗口未定记为发布阻断项 |
| `docs/specs/template-contract.md` | 最小修改 | §16.3：来源/许可/资产审核前不发布官方组合名单，生产族 `compositions` 为空且 `provenance.status=quarantined`；legacy 入口退场交叉引用 P3 |
| `docs/ARCHITECTURE.md` | 追加 | §2 追加 D-227、D-228；§13 追加 Round 73 |
| `docs/ROADMAP.md` | 更新 | §2 追加本轮状态；§4.5 S7 条目改写 P3/P4 的「已正式化但门槛未满足」 |
| `docs/README.md` | 机械重建 | 由 `node scripts/check-agent-docs.mjs --write-index` 生成，不手改 |
| `docs/dev/w16-s7-p3-p4-policy-execution-plan.md` | 新增 | 本计划 |
| `docs/records/2026-11-08-w16-s7-p3-p4-policy-工作树手记.md` | 新增 | 证据、逐文件职责、验证退出码、首次失败、未决项、保护面与精确回滚 |
| `.lock` / `.w16-s7-p3-p4-keeper.pid` | 运行态 | 本树锁与 keeper；收尾只释放本轮自己的两个文件 |

## 5. 原子步骤

### A. 取锁与继承基线（已完成）

- [x] 确认本树无既有 `.lock`；创建 session 锁并启动真实存活的 keeper；记录 PID 55540。
- [x] 保存 `git status --porcelain` 与 `git diff` 前像到 `tests/.tmp/w16-s7-p3-p4-policy/`（gitignored）。
- [x] 复算四棵保护树 693 文件、`pnpm-lock.yaml`、`package.json`、`family.json`、TypeScript 版本；结果与继承证据一致。

### B. 写本计划

- [x] 创建本文件。计划先于任何权威文档修改落盘。

### C. 新增 ADR-0078

- [ ] 写 `docs/adr/0078-w16-s7-p3-p4-conservative-policy.md`。
- [ ] D-227（P3）：v1 只读、v2 显式确认、窗口/退场明确前不移除 legacy 读取入口与必要历史资源；窗口时长与退场条件未定，不得推定，记为发布阻断项。
- [ ] D-228（P4）：来源、许可、资产审核完成前不发布官方组合名单；生产 registry 保持 `quarantined` / 0 compositions；不虚构审核结果。
- [ ] 写清「不做什么」：不实现退役、不删除旧入口、不发布组合、不开放生产准入、不改默认写入、不重跑性能、不判定 B-02。

### D. 最小同步 `data-model.md` §11.3

- [ ] 将第 5 条改写为 P3 的只读/显式升级/读取入口保留语义。
- [ ] 新增第 6 条，明确兼容窗口与退场条件未定、不得推定、作为发布阻断项。
- [ ] 更新 frontmatter `updated` 为 2026-11-08。
- [ ] 只改 §11.3 与 frontmatter 日期，不动其他小节。

### E. 最小同步 `template-contract.md` §16.3

- [ ] 在既有 legacy 入口句后追加 P4 门槛：审核前不发布官方组合名单；生产族 `compositions` 为空、`provenance.status=quarantined`；不得将导出块/组合登记为 approved 或生产可安装；不得用推测填充来源/许可结论。
- [ ] 追加一句交叉引用：legacy 读取入口的保留与退场不得早于 `data-model.md` §11.3 第 5～6 条的兼容窗口结论。
- [ ] 更新 frontmatter `updated` 为 2026-11-08。
- [ ] 只改 §16.3 与 frontmatter 日期，不动 §16.1/§16.2/§16.4～§16.7。

### F. 更新 `ARCHITECTURE.md` §2/§13

- [ ] §2 追加 D-227（P3）与 D-228（P4），状态写「已定 2026-11-08（站长确认保守方向）」。
- [ ] §13 追加 Round 73，写清只改文档、不改代码/registry/依赖，S7 仍未完成。
- [ ] 不重写已有 D 条目，不复用编号。

### G. 更新 `ROADMAP.md` §2/§4

- [ ] §2 顶部追加本轮状态段：P3/P4 已正式化；P3 窗口/退场仍待裁决；P4 审核未完成、registry 仍 0/0/0；S7 未完成、生产未放行。
- [ ] §4.5 S7 条目改写：P3/P4 政策已正式化但执行门槛未满足，继续保留来源许可、字体/字形、人工视觉、生产准入与安装器/SmartScreen 开放项。
- [ ] 不勾选 S7 总项，不改其他阶段状态。

### H. 写证据与交接手记

- [ ] 新增 `docs/records/2026-11-08-w16-s7-p3-p4-policy-工作树手记.md`。
- [ ] 记录逐文件职责、实际验证命令与退出码、首次失败、未决项、保护面、锁状态、精确回滚。
- [ ] 明确「等待主对话独立验收；S7 整体仍未完成；生产未放行」。

### I. 重建索引

- [ ] 运行 `node scripts/check-agent-docs.mjs --write-index`。
- [ ] 确认 `docs/README.md` 只新增本轮 ADR、计划与手记条目，不改无关条目。

### J. 验证

- [ ] `pnpm docs:check` 退出 0。
- [ ] 对修改文档运行 Prettier 检查；记录 `.prettierignore` 对 `*.md` 的实际行为。
- [ ] `git diff --check` 退出 0。
- [ ] 复算保护树 693 文件、lockfile、package.json、TypeScript、registry、HEAD；与基线逐项一致。
- [ ] 核对 `git status` 的净变化只包含本轮预期文档与索引；无代码、测试、registry、保护资产、依赖变化。
- [ ] 不运行性能测量；不判定 B-02。

### K. 释放锁

- [ ] 全部写入与验证完成后，确认 `.lock` 仍属于本会话、keeper 55540 仍存活。
- [ ] 只删除本轮创建的 `.lock` 与 `.w16-s7-p3-p4-keeper.pid`，停止 keeper 55540。
- [ ] 不触碰其他工作树的 `.lock`；释放后不再写仓库。

## 6. 验证命令与判定

```bash
node scripts/check-agent-docs.mjs --write-index
pnpm docs:check
pnpm exec prettier --check docs/adr/0078-w16-s7-p3-p4-conservative-policy.md docs/dev/w16-s7-p3-p4-policy-execution-plan.md "docs/records/2026-11-08-w16-s7-p3-p4-policy-工作树手记.md" docs/specs/data-model.md docs/specs/template-contract.md docs/ARCHITECTURE.md docs/ROADMAP.md docs/README.md
git diff --check
node tests/.tmp/w16-s7-p3-p4-policy/baseline.mjs tests/.tmp/w16-s7-p3-p4-policy/baseline-after.json
git status --porcelain > tests/.tmp/w16-s7-p3-p4-policy/git-status-after.txt
```

判定：

- `docs:check`、`git diff --check`、保护面复算必须以退出码 0 结束。
- Prettier：`.prettierignore` 明确忽略 `*.md`；若命令因全部文件被忽略而退出 0，记录其原始输出；不以 Prettier 结果替代 `docs:check` 或 `git diff --check`。
- 保护面：693/693 文件聚合 SHA-256 必须仍为 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`；`pnpm-lock.yaml`、`package.json`、`family.json` 哈希不变；TypeScript 仍为 6.0.3；registry 仍 0/0/0 `quarantined`。
- 任何一项不一致，先停下定位，不通过删除或覆盖继承文件来「修复」。

## 7. 逻辑提交切片（本轮不提交）

若主对话后续要求提交，建议按以下三片，保持一片一主题：

1. `docs(adr): 正式化 W16 S7 P3/P4 保守方向`——只含 `ADR-0078` 与 `ARCHITECTURE.md` §2 的 D-227/D-228。
2. `docs(specs): 同步 P3 只读升级与 P4 组合名单门槛`——只含 `data-model.md` §11.3 与 `template-contract.md` §16.3。
3. `docs(w16): 记录 P3/P4 决策状态与验证`——只含 `ROADMAP.md`、计划、工作树手记与 `docs/README.md`。

本轮按用户要求**不提交、不合并、不推送、不建其他分支**；上述切片只作为交接建议。

## 8. 验收清单

- [ ] ADR-0078 同时覆盖 P3 与 P4，编号与 D 编号连续，未复用旧号。
- [ ] P3 明确「v1 只读、v2 显式升级、窗口/退场明确前不移除 legacy 读取入口」，且没有编造窗口时长。
- [ ] P4 明确「来源/许可/资产审核前不发布官方组合名单」，且生产 registry 保持 `quarantined` / 0 compositions。
- [ ] 两条决策各自只在一个冻结规格位置落地；其他位置只引用，不重述。
- [ ] ARCHITECTURE §2/§13、ROADMAP §2/§4 状态一致：S7 未完成、生产未放行。
- [ ] `docs:check`、`git diff --check`、保护面复算全部通过。
- [ ] 工作树手记写清验证退出码、首次失败、未决项、锁状态与精确回滚。
- [ ] 只释放本轮锁；其他工作树锁未被触碰。

## 9. 精确回滚方案

**原则：不使用 `git reset`、`git clean`、`git checkout`、`git restore`，不用 HEAD 整文件覆盖；不删除继承交付。**

1. 删除本轮新增的三个文档：
   - `docs/adr/0078-w16-s7-p3-p4-conservative-policy.md`
   - `docs/dev/w16-s7-p3-p4-policy-execution-plan.md`
   - `docs/records/2026-11-08-w16-s7-p3-p4-policy-工作树手记.md`
2. 对 `docs/specs/data-model.md` 反向应用本轮精确 hunk：恢复 §11.3 原第 5 条、删除新增第 6 条、恢复 frontmatter `updated: 2026-10-31`。
3. 对 `docs/specs/template-contract.md` 反向应用本轮精确 hunk：删除 §16.3 追加的两句、恢复 frontmatter `updated: 2026-10-31`。
4. 对 `docs/ARCHITECTURE.md` 删除 §2 的 D-227/D-228 两行与 §13 的 Round 73 段。
5. 对 `docs/ROADMAP.md` 删除 §2 本轮状态段，恢复 §4.5 S7 条目原文。
6. 删除新增文档后运行 `node scripts/check-agent-docs.mjs --write-index`，让 `docs/README.md` 回到不含本轮条目的机械索引状态。
7. 复算保护面与基线；确认回滚只影响文档，不影响代码、测试、registry、保护资产与依赖。
8. 若回滚过程中断，保留 `.lock` 现场，不自动解锁；由下一会话按锁语义处理。

## 10. 风险与边界

| 风险 | 处理 |
| --- | --- |
| 把「保守方向」误读成「已实现退役」 | ADR 与 ROADMAP 明确写「只正式化决策，不实现退役」；S7 不勾选 |
| 把「兼容窗口未定」误写成具体天数 | 明确写「未定、不得推定、发布阻断项」；不出现任何天数 |
| 把 P4 误读成「官方组合已可上架」 | 明确写「审核前不发布名单；registry 保持 quarantined / 0 compositions」 |
| 冻结规格改动扩散 | 只改 `data-model.md` §11.3 与 `template-contract.md` §16.3；其他规格不动 |
| 索引手改漂移 | `docs/README.md` 只由 `--write-index` 生成 |
| 误碰继承交付或其他工作树锁 | 只用精确 hunk 编辑；只释放本轮 `.lock` 与 keeper |

**本轮不解决的真实决策**：P3 兼容窗口时长与退场条件；P4 来源、许可与资产审核结果及官方组合名单；来源许可、字体/字形闭包、人工源稿视觉、生产准入；安装器/SmartScreen 人工验收；B-02 合规基准机判定。以上均留给后续阶段与站长裁决。
