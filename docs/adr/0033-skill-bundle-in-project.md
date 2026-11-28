# ADR-0033：init 默认把 16 份说明书写进项目（`--no-skill` 可关）

- 状态：已接受（2026-10-20 站长拍板；契约正文修改列为 §4 落地项）
- 日期：2026-10-20
- 决策者：站长（产品负责人）
- 关联：`docs/specs/skill-commands.md` §6（:350-364）、`docs/specs/project-layout.md` §2（:38-56）、`docs/ARCHITECTURE.md` D-025（:78）、`.agents/skills/psb-site/SKILL.md`

## 1. 背景

三条既有事实互相拉扯：

1. `skill-commands.md` §6 要求 `init` 二次执行「项目中零字节变化」（`git status --porcelain` 前后完全相同）；
2. `project-layout.md` §2 的项目根树没有 `.agents/`，进 Git 表也没有它；
3. `ARCHITECTURE.md` D-025 说 `docs/ai/` 默认不建，先走 `AGENTS.md` + `.agents/skills/`；§8.1（:612-632）写「高频流程 3–5 个起步」。

同时，目标用户（学生摄影师）不会自己去配 Codex / Claude Code 的 skill 目录；说明书不在项目里，等于只有会配环境的人用得上。

## 2. 决定（D-168）

### 2.1 init 默认写项目

`psb init` 在既有骨架之外写三样：

- `.agents/skills/<name>/SKILL.md` 共 16 份（`psb-site` + 15 张任务卡）；
- `.agents/_shared/version.json`（每份 sha256 前 16 位）；
- 根 `AGENTS.md` 若不存在则创建、只写一行转发；已存在则追加一行，**不覆盖**用户内容。

`.agents/` **进 Git**：说明书是项目的一部分，换机器、别人 clone 都能用；升级差异靠 `version.json` 的摘要判断，不靠时间戳。

### 2.2 `--no-skill` 关闭

`--no-skill` 时不写 `.agents/` 与 `AGENTS.md`；此时说明书只存在于用户级目录（见 2.3），`psb-site` 正文写明兜底路径，AI 读不到项目内那份就找用户级。

### 2.3 用户级目录

`init` 另写一份到用户级，作为「没有项目内说明书」时的兜底：`~/.codex/skills`、`~/.workbuddy/skills`、`~/.zcode/skills`、`~/.dsh/skills`、`~/.agents/skills`（中立目录）。用户级**整体刷新**（每次升级覆盖为新版），项目内才是「改过就保留」。

### 2.4 二次 init 的幂等口径

- `.agents/` 之外：仍要求零字节变化；
- `.agents/` 之内：与 `version.json` 摘要一致的文件不重写；摘要不一致（用户或 AI 改过）的**保留**并提示「已改过，未覆盖」；缺失的补齐。

## 3. 与冻结契约的冲突点

| 冻结位置 | 原文结论 | 本次变更 |
| --- | --- | --- |
| `skill-commands.md` :350-364 §6 | 二次执行项目中零字节变化 | 改为「除 `.agents/` 外零变化」，`.agents/` 按摘要决定是否变 |
| `project-layout.md` :38-56 §2 | 项目根树无 `.agents/` | 树里加 `.agents/`（进 Git） |
| `project-layout.md` :58-72 进 Git 表 | 未列 `.agents/` | 追加一行 |
| `ARCHITECTURE.md` :612-632 §8.1 | 高频流程 3–5 个起步 | 改为 16 份（1 守则 + 15 任务），说明门槛由「AGENTS.md 超 300 行」改为「任务卡超过 45 行或出现第二次跨卡重复」 |

## 4. 落地清单

1. `skill-commands.md` §6 幂等断言、§2.1 的 init 参数表（加 `--no-skill`）、§5.1 init 写盘面。
2. `project-layout.md` §2 树、§3 进 Git 表。
3. `packages/skill-cli` `init.ts`：写 `.agents/`、`AGENTS.md` 转发、`--no-skill`；`args.ts` 参数表。
4. 说明书打包：16 份以 `.agents/skills/` 为真源，进 skill-cli 的发布物（不引第三方依赖）。
5. `psb-site` 加一句「项目内没有 `.agents/` 时读用户级」。

## 5. 未决

- 未知编码工具的用户级目录怎么探测（写死五家 + 中立目录是当前口径，新增工具要补映射表）。
- `AGENTS.md` 已有内容且用户拒绝追加时的降级（提示一次、不阻断 init）。

## 6. W16 三项改进补记（2026-11-27）

本次改的是随包说明书的**内容**（`psb-audit` 三段验收流程与四张相邻卡的交接句），
不是打包/安装机制：仍是 16 份、`.agents/skills/` 仍是唯一真源，`pnpm skills:gen` 已重算
`.agents/_shared/version.json` 与 `packages/skill-cli/src/skills.generated.ts`。全新项目
`psb init` 会拿到新文案；已存在项目按本 ADR §2.4 的摘要口径保留用户改过的文件，
这一行为未变。

## W16 S6 适配（2026-11-05）

ADR-0076 / D-225 将用户任务卡的 v2 页面操作对齐单一板块草稿和声明输入；v1 保持只读与显式升级入口。CLI 沿用现有 session/check/build，锁持有者及收尾纪律不变，不新增虚构换肤或组合命令。真源仍为 `.agents/skills`，版本摘要和出厂载体由既有生成流程同步。
