---
title: 提交信息规范
summary: 本仓新提交统一采用英文 Conventional Commits（英文关键字与英文摘要、一条提交只做一件事、英文三段正文、BREAKING CHANGE 触发条件、不提交生成物；历史中文提交保留不改写）
status: living
updated: 2026-12-13
sources:
  - AGENTS.md
  - docs/ARCHITECTURE.md
  - docs/dev/testing.md
  - docs/dev/release.md
  - docs/contributing/review.md
---

# 提交信息规范

提交信息是写给全球贡献者、评审者以及未来的自己读的：它要能单独回答「这次改了什么、为什么、验没验过」。本仓合并方式是 squash，所以 PR 标题就是合入 `main` 后的提交标题；本文管的正是这个标题和它下面的正文。工具在用户项目里自动生成的提交属于产品行为，归契约管，不归本文。

> **语言治理生效口径（自 2026-12-13 起）**：为方便国际协作并保持提交历史统一，**此后所有新提交标题与提交正文统一使用简洁英文**（Conventional Commits）；`2026-12-13` 之前的历史中文提交保持原样，**禁止重写既有历史**。贡献者在提交 PR 时，如对英文说明不熟悉，可在 PR 正文附加一段简体中文背景解释方便评审，最终 squash 合并标题与标准提交正文由维护者或协作工具按英文规范收口。

## 1. 格式

```text
<type>[(scope)]: <English summary in imperative mood>

- What: ...
- Verification: ...
- Risk: ...
```

- 第一行是标题：英文类型关键字（可选英文 scope）+ 冒号 + 一个空格 + **简洁英文摘要**（使用祈使句动词开头，如 `add`、`fix`、`update`，控制在一行内，结尾不加句号 `.` 或 `。`）。
- 摘要写「做了什么」。`fix bug`、`update code`、`minor improvements` 这类没有信息量的说法会被要求修改。
- 标题与正文之间空一行，正文用英文无序列表，三段（`What` / `Verification` / `Risk`）都写清楚。
- 一条提交只做一件事。两件不相干的事，分两次提交、两个 PR。

## 2. 类型清单

| 类型 | 用于 | 英文示例 |
| --- | --- | --- |
| `feat` | 新能力或新行为 | `feat(media): add photo culling and watermark protection` |
| `fix` | 修缺陷 | `fix(studio): launch desktop mcp via packaged kernel entrypoint` |
| `docs` | 只改文档 | `docs: update AGENTS.md and commit guidelines to English` |
| `refactor` | 不改行为的结构调整 | `refactor(project-io): extract pure address resolver` |
| `test` | 只改测试与夹具 | `test(core-schema): add address conflict contract cases` |
| `chore` | 依赖、脚本、配置、杂务 | `chore: upgrade vitest to 5.0.5` |
| `perf` | 只改性能 | `perf(media): stream file hashing for large originals` |
| `build` | 只改构建与打包 | `build(desktop): include runtime vendors in packaged kernel` |
| `ci` | 只改流水线与门禁 | `ci: run cross-platform checks on pull requests` |

类型决定读者能不能从历史里筛出「这一版改了什么行为」，选错了评审会要求改。分支名用的六个类型是其中的子集，两者的关系见 `CONTRIBUTING.md` §5。

## 3. 一条提交只做一件事

判据是「能不能被单独 revert」。一次提交如果同时改了缩进、改了行为、还顺手加了依赖，出问题时无法只回滚其中一件。

反例：

```text
feat: support series sorting and fix various issues

- reformatted indentation, fixed empty-title crash, added dayjs, updated README
```

拆成四条：`refactor(ui): normalize series list indentation`、`fix(work): prevent crash when saving empty title`、`feat(series): support manual member ordering`、`chore: add dayjs dependency`。加依赖那条要在正文里写清体积与替代方案。

## 4. 正文怎么写

三段固定（英文），缺一段就在下一轮补：

- `What`: 一到三条英文说明改动边界。只改内部实现时明写 `No external behavior change.`。
- `Verification`: 写实测命令与结果（如 `pnpm check (308/308 passed)`, `pnpm test:e2e (34/34 passed)`）。未运行某项门禁时写明 `Not run (reason: ...)`，不要留空。
- `Risk`: 说明是否影响现有用户站点、是否需要迁移、回滚成本；没有风险时写 `None.`。

PR 描述另按 `.github/pull_request_template.md` 填写（`Summary`、`Before & After`、`Why & Scope`、`Validation & Screenshots`、`Release Note`、`Checklist`）：PR 描述面向合入与发版判断，允许英文为主并可附中文补充；提交正文面向以后查历史，使用统一英文且两边避免照搬废话。

## 5. 何时需要 BREAKING CHANGE

改动会让已有的用户项目、已生成的产物或对外的契约失效时，在正文末尾加一行脚注：

```text
BREAKING CHANGE: project schema upgraded from v1 to v2; existing sites require migration
```

触发条件是冻结契约变更，例如：`project.json` 的字段或磁盘布局变化、模板导出签名变化、命令面的参数或退出码变化、诊断 code 的语义变化（新增不算）、产物目录结构变化。

流程上先有 ADR 再提交（见 `CONTRIBUTING.md` §5），脚注里写清受影响的项目与迁移方式。只新增可选字段、只新增 code、只改文案，都不算破坏性变更。

## 6. 不要提交生成物

生成物、依赖与本地状态一律不进 Git：

- `node_modules/`、各包的 `dist/`、测试临时目录 `tests/.tmp/`、构建缓存与日志。
- 编辑器与系统文件（`.DS_Store`、`Thumbs.db`）、本地配置、数据库或缓存文件。
- `*.generated.ts` 这类由脚本产出的文件：改脚本、重新生成、一起提交，不要手改产物。
- 用户素材与产物：照片原图与 `assets/public` 下的变体属于用户项目，不属于本仓。

提交前用 `git status` 和 `git diff` 各看一眼，确认没有顺手带进来的文件。

## 7. 与评审的关系

评审先看格式，再看内容（阻塞项见 `docs/contributing/review.md` §3）。格式问题不阻塞讨论，但会在合并前被要求整理；整理方式是 amend 或 fixup，不要为一个错字再叠一条「修正提交」上去。
