---
title: ADR-0003 项目锁记录追加三个可选字段
summary: 在不改必填四字段的前提下，给 .lock 加 mode / sessionId / task，让 Studio 能区分「AI 正在改」与「上次崩溃」
status: accepted
date: 2026-10-18
deciders: 站长（S-Q01 批准）
sources:
  - docs/specs/project-layout.md
  - docs/specs/skill-commands.md
---

# ADR-0003 项目锁记录追加三个可选字段

## 1. 背景

`project-layout.md` G2-11 冻结了 `.lock` 的记录形状：

```json
{ "pid": 1234, "host": "DESKTOP", "startedAt": "2026-10-18T09:00:00Z", "appVersion": "0.1.0" }
```

四个必填字段只回答「谁、在哪台机器、什么时候、哪个版本」。写 `skill-commands.md` 时暴露出一个缺口：**AI 交接场景下，Studio 读这把锁时分不清两种状态**——

- 一个 `psb` 会话正常持有锁，AI 正在改项目；
- 上一个进程崩了，锁是陈旧的。

G2-13 要求的解冻动作是「确认无其他实例后解除」，但界面拿不出判据，用户只能猜。猜错的两种代价都不小：把正在工作的 AI 的锁点掉，两方同时写盘；或以为 AI 还在跑，一直等着不开始。

## 2. 决定

`.lock` 追加三个**可选**字段，必填四字段与现有读锁实现全部不变。

| 字段 | 类型 | 缺省 | 用途 |
| --- | --- | --- | --- |
| `mode` | `'process' \| 'session'` | `'process'` | 区分「一个进程持锁」与「一个 AI 会话持锁」。缺省值让旧实现与旧锁文件无需迁移 |
| `sessionId` | `string` | 无 | 同一会话跨多条命令的关联 id；Studio 用它显示「AI 会话 #x 正在工作」 |
| `task` | `string` | 无 | 该会话自报在做什么（如 `import-assets`）。**只进锁记录，不进任何诊断**，避免把自由文本泄进结论与日志聚合 |

两份实现都要变：`project-layout.md` 的 G2-11 记录形状（追加可选行，不改必填行）、`skill-commands.md` §4 的锁语义（按 `mode` 分支）。

## 3. 后果

1. **向后兼容**：旧锁文件缺 `mode` 时按 `'process'` 解释，因此「升级程序后旧锁突然被当成会话锁」不会发生。
2. **解冻界面有了判据**：`mode: 'session'` 且 pid 不存活 → 明确是陈旧会话锁，可以安全解除；`mode: 'session'` 且 pid 存活 → 提示「AI 正在工作」并禁用解除按钮，只留「只读打开」。
3. **`task` 是自由文本，必须当不可信输入**：只在锁定持有者自己的界面里显示，不参与判定、不进诊断 `params`、不写进 Git 记录。

## 4. 验证

1. 用旧版锁文件（无 `mode`）启动，Studio 判为 `process` 且不报错。
2. 手工构造 `mode: 'session'` + 不存在的 pid，解冻按钮可用；改成存活 pid，按钮禁用。
3. `grep -r "task" packages/*/src/**/*diagnostic*` 无命中（自由文本没有进诊断层）。
