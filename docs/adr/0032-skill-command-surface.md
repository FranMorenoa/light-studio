# ADR-0032：Skill 命令面 5 条扩到 15 条——结构写走命令，文字仍走文件

- 状态：已接受（2026-10-20 站长拍板；`docs/specs/skill-commands.md` 正文的修改列为 §4 落地项）
- 承接（2026-10-20）：**已被 ADR-0037 承接**——命令面条数由 15 扩到 18（撤下 / 取回 / 打包定名入列），逐条参数、退出码与信封字段以 ADR-0037 §2.3 为准；本文 §2.2 三条判据、§2.3 拒绝处置与落地纪律继续有效。
- 日期：2026-10-20
- 决策者：站长（产品负责人）
- 关联：`docs/specs/skill-commands.md`（冻结）、`docs/specs/data-model.md`（I-01～I-12）、`docs/records/2026-10-20-gap-review.md` B3、`.agents/skills/psb-site/SKILL.md`

## 1. 背景

冻结契约只承认 5 条业务命令：`skill-commands.md` §2.1（:46-48）「没有第六条业务命令」；§2.2（:65-74）把内容维护定义为裸文件编辑；§2.3（:76-85）逐条拒绝 `psb content` / `psb module` / `psb repair` / `psb import`。

B5' 讨论核对了实现面：Studio 本机 API 已有 13 个写动作，内容编辑在工作台里是完整的；而 AI 侧若只能手改 JSON，等于把 12 条不变量（`data-model.md` I-01～I-12）交给模型的手感——成员是否在资产里、封面是否属于成员、合集父子成环、导航槽撞车，这些都能靠手改一次写坏，且坏在项目文件里、检查要等到下一次 `psb check` 才发现。

## 2. 决定（D-167）

### 2.1 命令面从 5 条扩到 15 条

5 条业务命令（init / check / build / publish / verify）+ 8 条结构写 + 2 条读：

- 8 条结构写：`content work create` / `content work delete` / `content collection create` / `content collection delete` / `link set --work` / `link set --collection` / `link set --nav` / `link set --page --modules`；
- 2 条读：`content list`（默认 10 条 + 翻页）、`content show`。

参数表以 `skill-commands.md` 修订版为唯一权威，本文不复述（复述即第二份权威）。

### 2.2 三条判据

1. **语义**：命令不产生会印在站上的字，只造骨架与实体边（标题、正文、intro、alt、自定义字段、合集名、导航标签一律不进命令）。
2. **来源**：命令写的语义必须已存在于 Studio 写路径；命令是同一写路径的另一个入口，不是新能力。
3. **存档**：一次调用 = 一个意图 = 一次提交（`psb <command>: <summary>`）。

### 2.3 §2.3 三条拒绝的处置

- `psb content edit|add|rm`：**保留拒绝**，文字维护仍是裸文件编辑；新增的 `content work create|delete` 只造骨架，不写字。
- `psb module`：**保留拒绝**，模块编排由 `link set --page --modules` 承担（只换模块的 source 与顺序，不改模块内部字段）。
- `psb repair` / `psb import` / `deploy` / `serve`：**继续拒绝**，理由不变。

### 2.4 理由

- 结构写需要校验不变量，这正是命令存在的价值；文字写没有结构化输入，做成命令只会变成第二编辑器。
- Studio 与 CLI 共用同一条写路径，命令不新增业务规则，只把已有动作接到终端。
- 诊断零新增：参数错走 `errorKind`（退出 2），引用断链用既有码（退出 1）。

## 3. 与冻结契约的冲突点

| 冻结位置 | 原文结论 | 本次变更 |
| --- | --- | --- |
| `skill-commands.md` :46-48 §2.1 | 只有 5 条业务命令 | 增 10 条（8 写 + 2 读） |
| `skill-commands.md` :65-74 §2.2 | 内容维护 = 裸文件编辑 | 保留；结构部分改为命令 |
| `skill-commands.md` :76-85 §2.3 | 拒绝 content/module | content 的骨架面与 module 的编排面改由 link set 承担 |
| `skill-commands.md` :400-415 §9 | 验收断言 6 组 | 需增结构命令的断言组 |

## 4. 落地清单

1. `skill-commands.md`：§2.1 命令面、§2.2 四类任务映射、§2.3 拒绝条目、§3.2 信封 `command` 取值、§7 提交表、§9 验收断言；frontmatter 保持 frozen，正文按本 ADR 修订。
2. `packages/skill-cli`：`args.ts` 的 `COMMAND_NAMES`、`program.ts` 的 `COMMAND_SPECS`、`main.ts` 的 dispatch；新增命令必须复用 `project-io` 的写路径。
3. `docs/ROADMAP.md` G-06 的括号说明（「命令面 = 5 业务 + session」）随正文一起改。
4. `.agents/skills/` 16 份说明书按新命令面复核（命令名出现处只引用、不抄参数）。

## W16 三项改进补记（2026-11-27）

`psb-audit` 扩为三段验收流程（日常改动 / 导出验收 / 上线后复查），只用既有命令
`psb check --level save|relation|source`、`psb verify`、`psb build`、`psb export --out …`；
**命令面没有新增条目**，本 ADR 的命令结论与冻结的 `skill-commands.md` 均不变。
成品检查通过 Studio 按钮交付，见 ADR-0090 / D-272。`pnpm commands:check` 已对新增的
29 处 `psb` 示例逐条核对命令名与参数。

## 5. 未决

- `content list` 的翻页游标形状（文件名 vs 排序键）留实现轮定，契约只写「默认 10 条 + 可翻页」。
- `link set --page --modules` 的 `--modules` 文件格式（JSON 数组）在实现轮定稿，说明书只引用文件名。

## W16 S6 适配（2026-11-05）

ADR-0076 / D-225 将用户任务卡的 v2 页面操作对齐单一板块草稿和声明输入；v1 保持只读与显式升级入口。CLI 沿用现有 session/check/build，锁持有者及收尾纪律不变，不新增虚构换肤或组合命令。真源仍为 `.agents/skills`，版本摘要和出厂载体由既有生成流程同步。
