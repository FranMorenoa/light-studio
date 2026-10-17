---
title: ADR-0005 命令面：五条业务命令 + 一组会话命令，资产导入归 init
summary: 把「skill-cli 只做三个命令」读作阶段 1 落地范围而非命令面上限，并确定资产导入由 psb init --assets 承担
status: accepted
date: 2026-10-18
deciders: 站长（S-Q02 / S-Q03 拍板）
sources:
  - docs/specs/skill-commands.md
  - docs/ARCHITECTURE.md
  - docs/specs/build-output.md
  - docs/specs/checks.md
---

# ADR-0005 命令面：五条业务命令 + 一组会话命令

## 1. 背景

`ARCHITECTURE.md` §7.3 的阶段 1 写了两句互相矛盾的话：

- 「`skill-cli` 先只做 `init` / `check` / `build`」；
- 同段验收句要求「能初始化一个空项目、**导入一张图**、生成一个可打开的静态站」。

「只做三个命令」是排期，但读起来像命令面上限；而验收句需要一个导入入口。两个读法差三倍工作量，必须在写 G-06 时定死。

另有一个连带问题：`build-output.md` §10/§11 定义了发布与撤回、`checks.md` §5 要求发布级检查，M09-R03 要求只读锁——这三件事都需要 `publish` / `verify` / `session` 存在，否则规格无处落地。

## 2. 决定

### 2.1 命令面

命令面 = **5 条业务命令 + 一组会话命令**，不是三条：

| 命令 | 职责 | 阶段 1 是否实现 |
| --- | --- | --- |
| `psb init` | 初始化项目；带 `--assets <dir>` 时把目录内图片登记为 `Asset`（不建 `Work`） | 是 |
| `psb check` | 跑分级检查，按级别返回退出码 | 是 |
| `psb build` | 生成 `dist/` 与清单 | 是 |
| `psb publish` | 发布级检查 + 写 `publish-record` + 原子切换 | 否（阶段 2） |
| `psb verify` | 只读校验产物（`build-output.md` §11 八项） | 否（阶段 2） |
| `psb session` | 会话锁：`begin` / `status` / `end` / `force-unlock` | 是（最小：`begin` / `status` / `end`；`force-unlock` 阶段 2） |

「只做三个命令」自此理解为**阶段 1 的实现范围**，不再作为命令面的定义。

### 2.2 资产导入归 `init`

不新增 `psb asset add`。理由：

1. 增加一条命令就把命令面从 5 涨到 6，而它做的事情（读目录、算指纹、写 `assets.json`）与 `init` 的第一步完全重叠。
2. 产品叙事是「先有项目，再往项目里放照片」：`init --assets` 正好对应「建站时把照片目录指给它」，之后再加照片走 Studio 的导入界面（`media` 包），不必在 CLI 上开口子。
3. 阶段 1 的验收句因此可执行：`psb init --assets fixtures/photos` 之后 `assets.json` 有条目、`checks` 能对缺件报 `media.missing`。

### 2.3 退出码与级别的对应

退出码 0–6 共七值，**真源是 `skill-commands.md` §3.3**（本节只复述，不再另立一套）：

| 退出码 | `errorKind` | 含义 |
| --- | --- | --- |
| 0 | —（`ok: true`） | 成功，可含 `warning` / `info` |
| 1 | `diagnostics` | 存在阻塞结论（按「结论」判，不按 `severity` 判） |
| 2 | `usage` / `precondition` / `schema` | 请求层拒绝 |
| 3 | `readonly` / `locked` | 只读模式或锁被持有 |
| 4 | `env` | 本机环境失败（git 非零、磁盘满、权限、IO） |
| 5 | `internal` | 程序 bug |
| 6 | `version` | 版本不兼容 |

**没有 `--fail-on-warning`**：`warning` / `info` 永不改变退出码（`skill-commands.md` §3.3 推论第 3 条）。要「告警即失败」就用 `check --level publish` 的结论判据，不要给 CLI 加开关。

## 3. 后果

1. **锁语义与退出码的真源是 `docs/specs/skill-commands.md`**（§4 与 §3.3）；本 ADR 只决定「命令面是 5 条业务命令 + `session` 组」与「资产导入归 `init --assets`」，不另立退出码与子命令名。
2. **阶段 1 的验收句不用改写**，因为它现在有对应的命令。
3. **`publish` / `verify` 的规格不删**：它们仍在 `build-output.md` 里有定义，只是实现排在阶段 2。不实现不等于不冻结格式。
4. 新增风险：`init --assets` 让「初始化」变成可能失败的长操作（几百张图要算指纹）。缓解：先建 `project.json` 与目录骨架并提交一次，再逐张登记；中途失败留下的是「已初始化 + 部分资产」，可重跑（幂等按 `sha256`）。

## 4. 验证

1. `grep -c "asset add" docs/` 为 0（命令面没有多出第四条写命令）。
2. `skill-commands.md` 的命令表行数 = 6（5 业务 + `session`）。
3. 用 `fixtures/photography-minimal` 跑 `psb init --assets` 两次，第二次不产生重复 `Asset`（按 `sha256` 幂等）。
4. `psb check` 在 broken 样本上返回 1，在 minimal 上返回 0。
