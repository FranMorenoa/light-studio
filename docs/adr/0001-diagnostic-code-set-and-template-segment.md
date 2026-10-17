---
title: ADR-0001 诊断 code 集合与 template 段
summary: 裁决并行起草产出的两套 code 表；新增 template 段 15 条；模板检查并入 CHK-10 而不新增规则
status: accepted
date: 2026-10-18
deciders: 站长
sources:
  - docs/specs/diagnostics.md
  - docs/specs/checks.md
  - docs/specs/template-contract.md
  - docs/ARCHITECTURE.md
---

# ADR-0001：诊断 code 集合与 `template` 段

## 1. 状态

**已接受**（2026-10-18）。本 ADR 是 `diagnostics.md` §3.2 说的「加段须开 ADR」的第一次执行。

## 2. 上下文

2026-10-18 同一批并行写了三份规格：G-03（`diagnostics.md`）、G-04（`checks.md`）、G-05（`template-contract.md`）。因为 G-03/G-04 与 G-05 分别落在两条独立线上，**同一路径被两个作者先后写过两次**，留下两套互相不认识的编号体系：

| 版本 | code 数 | 段数 | 规则数 | 现状 |
| --- | --- | --- | --- | --- |
| A（G-03/G-04 线） | 30 | 9 | 12 | 被 B 覆盖过一次，又覆盖回来 |
| B（某次扩展稿） | 47 | 10 | 23 | 现已被 A 取代 |

两套的差异不是「多写了几条」，而是**同一失败在不同段落里换了说法**：B 版把「标题超长」「名称超长」「组照封面不在成员里」等拆成独立 code，A 版按归因段合并。此外 G-05 定稿后暴露一个真缺口：模板加载与换版式兼容性有 15 种明确失败，而 A 版 `project` 段只有 `project.preset_missing` 一条能表达，其余只能落进「环境错误」通道——外部 agent 拿到 stderr 无法归因，不能区分「你的内容错了」与「模板不合契约」。

## 3. 决策

### 3.1 采用 A 版（30 条），不采用 47 条扩展版

理由：

1. §14 的 G-03 目标就是 **20–30 条**；47 条已越界，且越界部分不是新语义，是把同一句文案拆成四份。
2. 47 条里出现「一个失败原因配多个 code」的形状（例如标题超长按实体拆四个），直接违背 `diagnostics.md` 自己写的「避免一个失败原因配四个 code」。
3. code 是**跨语言的稳定键**，也是 Skill/agent 的判定输入。同一判据在两种实体上产两个 code，会让「聚合同类问题」「按 code 配文案」两件事同时变难。

**代价**：`work.title_too_long` 的段名与受检实体不完全对应（它同时管 asset/collection/page 的标题）。这是刻意接受的——`params.entityKind` 承担区分，已在 `diagnostics.md` §6.3 注明。

### 3.2 新增第 10 段 `template`（15 条）

按 `diagnostics.md` §3.2 预设的路径执行「加段」：`template.*` 只覆盖模板加载与换版式兼容性失败，**不改动既有 30 条的任何语义**，`project.preset_missing` 保留并缩小职责为「预设目录不存在 / 缺 `template.json`」。

15 条见 `diagnostics.md` §6.10；其中 `template.renderer_timeout` / `template.renderer_escape` 标为**第二阶段启用**（见 3.5）。

### 3.3 模板检查并入 CHK-10，不新增 CHK-13

`checks.md` 的规则数保持 **12 条**。理由：CHK-10 的输入集合本来就含 `templates/<preset>/template.json` 与 `project.json`；拆两条会让同一次换版式读两遍同一批文件、产出两份指纹，用户改一行 CSS 会看到两条「已过期」。合并后 `verdict` 只有一个，失败项全在 `diagnostics[]` 里。

代价：CHK-10 的 code 面从 3 条涨到 18 条，因此它必须按 `template-contract.md` §11 的固定顺序短路——清单/契约不过就不跑样式预算。

### 3.4 放宽 `Diagnostic` 的三个字段

`ARCHITECTURE.md` §11.5 的原类型与实现冲突，按 `diagnostics.md` §10 的 D-Q01/D-Q03 结论修订：

| 字段 | 改前 | 改后 | 理由 |
| --- | --- | --- | --- |
| `severity` | `'error' \| 'warn' \| 'info'` | `'error' \| 'warning' \| 'info'` | `warn` 是日志库惯例，`warning` 是产品语义；两处长期各写一个值必分叉 |
| `params` | `Record<string, string \| number>` | `Record<string, string \| number \| string[]>` | M07-R05 要求「列出全部位置」，逗号串会让每种语言的文案各自处理分隔符 |
| `target` | `{ kind: string; id: string }` | 十个已知 kind 的封闭联合 | 拼错 kind 时希望是类型错误，不是运行时静默 |

另：`Conclusion` 形状以 `checks.md` §5 为准，`ARCHITECTURE.md` §11.5 只引用不重述（重述即分叉）。

### 3.5 首版不开放 `renderer.mjs`（T-Q01）

五套预设全部纯声明式（`template.json` + CSS）。`renderer.mjs` 的沙箱、超时、逃逸检测是独立工作量，且它会 **破坏「产物可由文件重算」**——一段任意代码可以读时间、读环境、读网络。两条 renderer code 先在表里占位，标第二阶段。

### 3.6 公开站断点白名单 = 480 / 767 / 1120 / 1600（T-Q06）

`ARCHITECTURE.md` C-13 的 900 / 600 是**工作台外壳**的判据，不进公开站白名单。理由：公开站是给访客的静态产物，断点只跟内容宽度有关；工作台是给作者的操作界面，断点跟侧栏折叠有关。两套数混用会让模板作者被迫适配工作台。

### 3.7 其余模板问题按建议值定（技术默认）

| 编号 | 结论 |
| --- | --- |
| T-Q02 | 用户自定义模板与内置同名时**覆盖**（用户优先），升级时保留用户版并在 `template.duplicate_id` 之外给提示 |
| T-Q03 | 允许自带字体：仅 `woff2`、单文件 ≤2MB、总数 ≤3 个，进 `presetDigest` |
| T-Q04 | 允许模板声明私有变量，但必须以 `--tpl-` 前缀且**不得用作颜色**（颜色只能来自令牌） |
| T-Q05 | 换版式不兼容时**拒绝切换并列出受影响页面**，不提供「降级为纯文本」 |
| T-Q07 | 首版**没有** `Page.layoutId`：版式是整站一个 `site.preset` |
| T-Q08 | 首版**没有** `site.templateOptions` |
| T-Q09 | 「未映射模块」**硬阻塞发布**（宁可发布失败，不可带残缺上线） |
| T-Q10 | `presetDigest` = `template.json` + `styles/*` + 字体文件；不含 docs 与示例 |

## 4. 后果

- `diagnostics.md` 由 30 条 → **45 条**（新增 `template.*` 15 条），段数 9 → **10**。
- `checks.md` 规则数保持 **12 条**，但 CHK-10 的输出 code 从 3 条扩到 18 条，且多了一个短路顺序。
- `template-contract.md` §11 的 14 条加载校验中，第 13、14 条从「待分配」变为 `template.color_literal` / `template.breakpoint_unknown`。
- `ARCHITECTURE.md` §6.4「地址池不按语言分」被 D-021 取代，标题已改并划线保留为历史。
- `scripts/check-checks.mjs` 的覆盖断言改为：43 个非 `check.*` code 至少被一条规则引用。

## 5. 未解决

| 事项 | 状态 | 去处 |
| --- | --- | --- |
| `Module` 没有稳定 `id`，`catalog.entries[].target` 用下标指向章节，删/插章节会让下标漂移 | 数据模型缺口，G-05 补不了 | 记入 `data-model.md`，下一轮决定是否加 `sectionId` |
| `build-output.md` §2/§3.1 仍提到 `about.html`，与「每语言一份 manifest + `<slug>/index.html`」不一致 | 措辞残留 | 下一轮改 `build-output.md` 描述（不动 D-030） |
| 导航项在某语言下没有地址时无 code（C-Q03） | 待产品确认导航能否部分语言缺失 | `checks.md` §9 C-Q03 |
| 原图字节不在四 scope 内（C-Q02） | 冻结文件之间的缺口 | 需新决策，建议 D-036 起编号 |
| `Page.kind` 五值 vs 六值的早期间偏差 | 已按数据模型统一为五 | 本 ADR 3.2 注记 |
