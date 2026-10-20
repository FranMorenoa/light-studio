# ADR-0034：收工兜底提交——`session end` 在释放锁前补一笔

- 状态：已接受（2026-10-20 站长拍板；契约正文修改列为 §4 落地项）
- 日期：2026-10-20
- 决策者：站长（产品负责人）
- 关联：`docs/specs/skill-commands.md` §4.3（:221-235）、§7（:366-379）、`docs/records/2026-10-20-gap-review.md`

## 1. 背景

冻结契约的提交表（§7）只让 `init` / `build` / `publish` 默认 commit，`check` 永不；`session end` 不在表里。而 B5' 已定「一次落盘 = 一次提交」：命令自带、工作台保存也提交、`session end` 时兜底提交一笔（无变更不提交），不做小改动合并。

现状的风险是反过来的：AI 改完文件、人忘了在工作台点保存，收工后这批改动留在工作区，没有进入正式历史——而项目文件与 Git 是唯一正式历史，没提交就等于「没发生」。

## 2. 决定（D-164）

### 2.1 `session end` 兜底提交

`session end` 在删除 `.lock` **之前**检查工作区：有未提交变更则提交一笔，提交信息沿用 `psb <command>: <summary>` 形状（`command` = `session`，`summary` = 收工保存）；无变更不提交、不产生空提交。

### 2.2 提交失败不装成功

提交失败时**保留锁**、返回 `precondition` 或 `internal`（按失败原因），退出码按结论；人可 `force-unlock`。理由：收工没存上是比锁没放更严重的事，状态不确定时不能假装结束。

### 2.3 谁执行 end 不变

`session end` 仍**只由人执行**（§4.3）：Agent 必须被明令禁止调用，`psb-site` 的红线保留这条。本 ADR 只加「end 会补一笔提交」，不改执行者。

### 2.4 不做小改动合并

工作台每次点保存、每条结构命令、每次 `session end` 各自一笔，不把多次保存压成一笔——正式历史要能追到「哪一次改动」。

## 3. 与冻结契约的冲突点

| 冻结位置 | 原文结论 | 本次变更 |
| --- | --- | --- |
| `skill-commands.md` :366-379 §7 | init/build/publish 默认 commit，check 永不 | 表增 `session end` 一行（默认 commit，无变更不提交） |
| `skill-commands.md` :221-235 §4.3 | 人在复查通过后运行 end | 保留；补一句「end 在释放锁前兜底提交」 |

## 4. 落地清单

1. `skill-commands.md` §7 表 + §4.3 正文一句话。
2. `packages/skill-cli` `session.ts` 的 `end`：删锁前查 `git status --porcelain`，复用 `git-service` 的提交函数与消息格式。
3. `.agents/skills/psb-site/SKILL.md` §5 收工段：写明「你只交还，不调用 end；人执行时若没存过会补一笔」。
4. 测试：无变更不提交、有变更一笔、提交失败保留锁三条。

## 5. 未决

- 提交失败返回 `precondition` 还是 `internal`：按「锁被他人持有」与「git 本身报错」分流，实现轮对照 §3.4 定。
- 工作区有用户手动暂存的文件时，兜底提交是否包含它们：当前口径是全部提交（工作区整体），实现轮确认与 git-service 的既有语义一致。
