---
title: 2026-10-18 并行工作树：合流规则与「一轮结束写手记」定成硬规则
summary: 六工作树合入 main 的当天，把「并行树怎么拆、边界在哪、一轮结束必须写什么、主会话怎么汇流」写成 docs/dev/parallel-worktrees.md，并在 AGENTS.md 增 §8 定为硬规则；同时把 D-042 的「不用合并节点」补上本地多树汇流例外
status: living
updated: 2026-10-18
sources:
  - AGENTS.md
  - docs/dev/parallel-worktrees.md
  - docs/ARCHITECTURE.md
  - docs/ROADMAP.md
  - docs/adr/0009-stage-1-integration-decisions.md
---

# 2026-10-18 并行工作树：合流规则与手记硬规则

## 1. 当天发生了什么

阶段 1 第一批按六个工作树并行做完（`E:\project\code\Photography\` 下 `core-schema-A` … `gates-infra-F`），回到主会话汇流。汇流后用户对四件事拍板：

1. `feat/stage-0-baseline` **保留六个 `merge:` 提交**直接合入 `main`（不 squash）；
2. 六个工作树目录**当场删除**；
3. 下一轮是否继续拆树、能拆几棵，要一个明确答案；
4. 新增一条项目规则：**工作树里一轮结束，只要有边界阻断或待拍板项，必须写进自己分支的文档**。

## 2. 新定成的硬规则

原文进了 `AGENTS.md` §8：

> 用 `git worktree` 拆并行开发时，除了「只改自己目录」，还有一条必须做到：**一轮工作结束前，把边界阻断与待拍板项写进本分支的文档并提交**——落在 `docs/records/YYYY-MM-DD-<字母>-工作树手记.md`，每条写清「卡在哪（文件与行）、试过什么、需要谁拍板、建议方案」。不写就等于主会话要在汇流时重新推一遍，六个树省下的时间会被汇流吃掉。

触发条件是四类，不是「有想法就写」：要改自己范围外的文件、冻结契约说不清或互相矛盾、两个方案都成立而要人拍板、发现别处的 bug 但修它越界。

## 3. 落到了哪几处

| 文件 | 改了什么 |
| --- | --- |
| `AGENTS.md` | 新增 §8（硬规则 + 指针）；顺带修掉三处过期话：阶段还写「准备期收尾」、§6 还写「仓库尚未 `git init`」、§4 还写决策到 D-041 |
| `docs/dev/parallel-worktrees.md` | **新建**，七节：什么时候值得拆 / 目录与分支命名 / 五条硬边界 / 手记硬规则 / 主会话汇流检查单 / 开工提示词模板 / 本轮实录 |
| `docs/ARCHITECTURE.md` §2 | D-042 补「并行工作树例外：本地多树汇流保留 `merge:` 提交」，理由与状态两格同时改；对外 PR 与单树分支仍走 squash |
| `docs/ARCHITECTURE.md` §13 | Round 16 补一条「收口」记：快速前进并入 `main`、删树、新规则 |
| `docs/ROADMAP.md` §2 | 阶段句改成「第一批已合入 `main`」；「本轮落地」补合入与删树；新增并行流程指针 |
| `docs/ROADMAP.md` §4.3.2 | 新增「并行度」段：P1 必须单树，P1 后 `templates` 与 `compose`+`site-runtime` 两树并行，`skill-cli` 最后；并改掉此前把 `templates` / `compose` 先后写反的一句（`packages.md` §3 的层号是 L3 在 L6 之前） |

## 4. 为什么值得写进文件

上一轮 29 条越界与待拍板项，全部是各树写进自己文档后一次收口成 `ADR-0009` 的 14 条裁定的。对照反例也真实存在：本轮汇流时 `i18n` / `ui-tokens` 两处 `src/index.ts` 与两份 record 冲突，靠「取两边都要」逐个解——如果当初各树把决定写在对话里，这两处就只能重新推一遍。

规则的成本是一份手记；不写的成本是主会话把六个会话的推理重跑一遍。前者便宜。

## 5. 验证

- `node scripts/check-agent-docs.mjs --write-index` 后 `docs:check` 八条全绿（新文件自动进 `docs/README.md` 索引，规则 4 生效）。
- `pnpm check` 全绿（36 个测试文件、478 个测试；本次只动文档，测试数不变）。
- `git log --oneline` 可见 `docs: parallel-worktrees 与手记硬规则` 一条提交，以及 `main` 上六个保留的 `merge:` 提交。

## 6. 遗留

- 六个工作树目录在提交合入后删除（`git worktree remove` + `git branch -d`），`E:\project\code\Photography\` 下只留过 `PROMPTS.md` 与 `_handoff/`，内容已并入本文件与本记录，一并删除。
- 下一轮的实际拆树数量取决于 P1 是否单树完成（见 `docs/ROADMAP.md` §4.3.2）；未拍板前不预建工作树。
