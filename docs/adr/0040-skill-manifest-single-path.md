# ADR-0040：说明书版本清单统一到 `.agents/_shared/`——唯一真源，仓库与用户项目同口径

- 状态：已接受（2026-10-21 站长拍板，夜间手记「待拍板」批次2 项 1 与批次1 项 1/2）
- 日期：2026-10-21
- 决策者：站长（产品负责人）
- 关联：ADR-0033 §2.1（用户项目写 `.agents/_shared/version.json`）、ADR-0035 §2.3（升级按出厂摘要比对）、ADR-0036 §2.1 / §5.6（生成脚本读 `.agents/_shared/version.json`）、ADR-0037 §2.4（导航槽冲突退出码注记）、`docs/specs/project-layout.md`、`docs/records/2026-10-21-skill-cli-夜间工作手记.md`（输入）

## 1. 背景

夜间施工（2026-10-21，Round 39 之后的批次 2）按施工令落地 ADR-0036 时，施工令把版本清单的落点写成 `.agents/skills/_shared/version.json`。执行者核出该路径与既有口径冲突：ADR-0036 §2.1 与 §5.6、ADR-0033 §2.1、ADR-0035 §2.3、根 `AGENTS.md` §9、`.agents/README.md` 六处全部写 `.agents/_shared/version.json`，且现状文件就在那里。按无人值守默认表「清单有错：按清单执行 + 记疑点」，产出先落在清单指定的新路径，仓库出现**两份逐字节一致**的 `version.json` 并存、只有新路径被 `skills:check` 维护，留哪个要人定（手记批次2 卡在哪 1 / 需要谁拍板 1）。

站长拍板（2026-10-21，两项）：

1. **版本清单统一回既有口径**：唯一真源为 `.agents/_shared/version.json`，仓库与用户项目同一口径；删除夜间批次 2 多写的 `.agents/skills/_shared/version.json`；`gen-skills.mjs`、`skills:check`、`init` 全部对齐唯一路径。本文即为收口。
2. **`link set --nav` 槽位冲突退出码维持 2**（`errorKind: 'precondition'` + reason token `nav-slot-occupied`）：不改任何代码。理由维持 ADR-0037 §2.4 的注记原文——冻结退出码表要求退出码 1 必须携带诊断表内 code，既有 46 条诊断 code 无「导航槽冲突」条目，且红线禁止私加 code。ADR-0037 的口径不变，本节即为该拍板的落档处（对应手记批次 1 卡在哪 1、批次 4 需要谁拍板 1，至此闭环）。

## 2. 决定（D-177）

### 2.1 原结论

版本清单有两份并存：`.agents/_shared/version.json`（既有，六处文档引用指向它）与 `.agents/skills/_shared/version.json`（夜间批次 2 按施工令落，`skills:check` 实际维护的是它）。两者内容逐字节一致，属同一事实两处存放的过渡态。

### 2.2 新结论

`.agents/_shared/version.json` 是说明书出厂摘要的**唯一真源**，仓库（生成物落点）与用户项目（`init` 落盘落点）同一口径：

- 删除 `.agents/skills/_shared/version.json`；
- `scripts/gen-skills.mjs` 的 `MANIFEST_RELATIVE` 指向 `.agents/_shared/version.json`（生成与 `--check` 两个模式随之对齐）；
- `packages/skill-cli/src/commands/init.ts` 的 `writeSkillBundle` 把清单写进用户项目 `.agents/_shared/version.json`。

`SKILL.md` 的真源仍是 `.agents/skills/`（ADR-0036 §2.2 不变）；本决策只收编摘要清单的路径。

### 2.3 为什么变

同一件事只有一处权威（根 `AGENTS.md` 红线 2）。两份逐字节一致的文件在第一次摘要重算时必然分叉：只有一份被 `skills:check` 维护，另一份变成无人认领的陈旧文件，而升级比对（ADR-0035 §2.3「与出厂摘要一致才更新」）读哪份就成了悬而未决的问题。既有口径有六处文档引用与一个在盘文件，统一回它是改动最小、且让全部既有引用自动恢复正确的一侧。

### 2.4 影响下游

| 下游 | 变更 |
| --- | --- |
| `scripts/gen-skills.mjs` | `MANIFEST_RELATIVE` 常量与头部注释改为 `.agents/_shared/version.json`（本轮已做） |
| `pnpm skills:check` / `pnpm skills:gen` | 比对与产出目标随常量走，无独立改动（本轮已实跑验证） |
| `packages/skill-cli/src/skills.generated.ts` | 重新生成，产物逐字节不变（清单内容不随路径变） |
| `packages/skill-cli/src/commands/init.ts` | `writeSkillBundle` 的落盘路径改 `.agents/_shared/version.json`（本轮已做） |
| `tests/unit/skill-cli/init-skills.test.ts` | 落盘位置与 `created` 信封断言随唯一口径更新（本轮已做） |
| `docs/specs/project-layout.md` | **无需修订**：经查该文（冻结）全文不含 `.agents/` 条目，本决策与其任何现行文字无冲突；「`.agents/` 收编进项目根目录树与进 Git 表」是 ADR-0033 §4 的独立落地项，至今未做，不在本授权内，待其成批时一并处理 |

## 3. 验收

1. 仓库只有一份 `version.json`（`.agents/_shared/`）；`node scripts/gen-skills.mjs` 后 `git status` 无新变化（生成物与清单逐字节不变），`pnpm skills:check` 退出 0。
2. `psb init` 在用户项目把清单写到 `.agents/_shared/version.json`，成功信封 `created` 列出该唯一路径（`tests/unit/skill-cli/init-skills.test.ts` 钉住）。
3. 改一份 `SKILL.md` 不重算摘要 → `pnpm skills:check` 退出 1 并点名（`tests/gates/skills-gate.negative.test.ts` 既有负例，路径迁移后仍生效）。

## 4. 未决

- ADR-0033 §4 落地项「`project-layout.md` §2 树与进 Git 表加 `.agents/`」仍未做（与本决策不同源、不阻塞；见 §2.4 末行）。
- ADR-0036 §5.5 剩余项（`AGENTS.md` 转发行、`--no-skill`、用户级目录、二次 init 摘要幂等）照旧，待下一实现批。
