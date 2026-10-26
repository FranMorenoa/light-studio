# ADR-0051：`skill-commands.md` §2.1 落地阶段列勘误——13 条内容与结构命令「待实现」改「阶段 2」

- 状态：已接受（2026-10-26 主会话补授；与 ADR-0045 checks.md 状态句勘误同型）
- 日期：2026-10-26
- 决策者：主会话（勘误补授授权先例：ADR-0042 project-layout.md / ADR-0045 checks.md 状态句勘误）
- 关联：`docs/specs/skill-commands.md` §2.1 命令面表、ADR-0037（13 条命令的参数权威）、ROADMAP §2 Round 40～44（B3 的 18 条命令 2026-10-21 起落地、Round 44 汇流）

## 1. 背景

ADR-0037（Round 39，2026-10-20）定下 13 条内容与结构命令的参数与信封契约时，`skill-commands.md` §2.1 表的「落地阶段」列按当时事实填「待实现（ADR-0037）」。随后 Round 40～43（分支 `feat/skill-cli-night`）把 18 条命令全部实现并带门禁合入 `main`（Round 44，2026-10-21，合并提交 `b1a6134`），但该列 13 个单元格没有随实现更新——冻结文档的「落地阶段」与仓库实况脱节 5 天。§7 的 Git 记录表、§2.3 拒绝清单等其余段落已在实现轮同步过，唯独这 13 格漏更。

## 2. 决定（D-190）

### 2.1 原结论

`skill-commands.md` §2.1 表中 `psb content list` / `content show` / `content work create` / `content work delete` / `content collection create` / `content collection delete` / `link set --work` / `link set --collection` / `link set --nav` / `link set --page` / `content hide` / `content restore` / `export` 共 13 行，「落地阶段」列为「待实现（ADR-0037）」。

### 2.2 新结论

13 个单元格「待实现（ADR-0037）」→「阶段 2」。这是状态勘误：**结论零改动**——命令的一句话语义、写盘 / 取锁两列、参数权威（ADR-0037 §2.3）逐字不动；改动仅反映「已实现并合入 `main`」这一事实（Round 40～43 实现、Round 44 汇流，`git log` 可查）。

### 2.3 为什么补授

勘误发生在外部工作树实现、主会话事后汇流的模式下：实现轮的提交不触碰冻结文档，文档状态句由「登记承诺」到「追认已落地」需要一次显式勘误。ADR-0045（checks.md「自称草案」状态句勘误）已确立「无专属 ADR 的状态脱节，事后补授勘误 ADR」的处置路径，本文循例。

### 2.4 影响下游

- `docs/specs/skill-commands.md` §2.1 表 13 个单元格（本文授权，frontmatter 保持 frozen）。
- 零代码、零测试、零其它文档改动。`docs:check` 的规格一致性断言不受影响（该列不参与断言）。

## 3. 验收

1. `pnpm docs:check` 全绿。
2. §2.1 表 13 行「落地阶段」列恰为「阶段 2」，无「待实现」残留。

## 4. 未决

无。
