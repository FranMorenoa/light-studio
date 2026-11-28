---
title: W16 S7 P4 复制链独立复核工作树手记
summary: 记录继承 P4 脏基线、协作锁规则调整、W14 陈旧锁处置与 101 项 / 214 个 W14 登记文件的只读复制链复算结果
status: active
updated: 2026-11-08
sources:
  - AGENTS.md
  - docs/dev/w16-s7-p4-copychain-verification-plan.md
  - docs/dev/w16-s7-p4-copychain-verification-matrix.json
  - docs/dev/w16-s7-p4-copychain-verification-evidence.md
  - docs/dev/w16-s7-p4-copychain-verification-handoff.md
  - docs/dev/w16-s7-p4-provenance-audit-matrix.json
  - docs/dev/w16-s2-provenance-matrix.json
  - docs/ROADMAP.md
---

# W16 S7 P4 复制链独立复核工作树手记

## 工作树基线与继承

- 新工作树：`E:\project\code\Photography\w16-s7-p4-copychain-verification`。
- 分支：`feat/w16-s7-p4-copychain-verification`；detached 基线创建前 HEAD 为 `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- 来源：已验收 P4 交付树 `E:\project\code\Photography\w16-s7-p4-provenance-audit`。
- 继承快照：1,098 项 / 16,149,748 字节，118 个 tracked 修改与 980 个 untracked 文件；每个文件终态 SHA-256 在复制前后相同，路径与状态集合一致，来源树内容未变化。
- 来源树无暂存改动、无冲突；本轮未提交、未合并、未推送、未重置或清理任何继承状态。

## 开发协作锁规则

`AGENTS.md` §3 与 `docs/dev/parallel-worktrees.md` §2 已改为以 worktree、分支与写域隔离开发，不再创建或要求工作树协调 `.lock` / keeper / heartbeat。规则明确不改变产品运行时的用户项目锁、原子写、事务恢复和并发保护。S7/产品 ROADMAP 状态未因该协作约定而改变。

## W14 锁处置事实

- `templates-w14/.lock` 记录 PID 77924、主机 `FULL-CHAMPION`、会话 `w16-architecture-design-20261031`；当前主机名称大小写规范化后匹配，PID 查询结果为 GONE。
- 锁文件 SHA-256：`aecd3907b2de7ba1aecb47ec7839babb695932e015e89facae071f1113475e30`；来源 W14 HEAD `cfd21db796daf0b00531e2f1951f86b80ed29771`，工作区状态 318 条。
- 精确删除请求被当前执行环境拒绝，因此**没有删除该文件**；未尝试换工具、改名、移动或其它绕行删除。当前开发规则不再依赖该文件；本次只读复核没有清理或改写 W14 内容。

## W14 复制链复算结果

- 输入：P4 矩阵 SHA-256 `edca1cbd3516d6679c729d53a9a64883b23e7cd2ebe96279b9087612c1e2c0b5`；S2 矩阵 SHA-256 `61e9615f3abc246e6e54b9942296f21139e4449a662ae6bcf5fa18588431da4c`（与 P4 `inputs` 登记一致）。
- 预期 SHA 提取：P4 `w14Replica` 只有路径与布尔，没有 SHA 字段；从 S2 `origin.evidence` 按登记路径筛行，要求每行恰有一个 `sha256=<64位十六进制>`。214/214 可提取，并与 P4 `copyChain.archive.<role>.sha256` 交叉核对一致；预期字节取自 P4 归档记录。
- 路径安全：拒绝绝对路径、盘符、反斜杠、NUL、`.`/`..`、非法字符与非规范路径；词法解析和 `realpath` 均限制在 W14 根目录内；214/214 安全。
- 复算结果：101 项 / 214 个登记文件（101 HTML + 101 CSS + 12 脚本），存在性 214/214、普通文件 214/214、SHA-256 214/214、字节数 214/214；missing 0、mismatch 0、unsafe 0、非普通文件 0。预期与实际总字节均为 2,668,591。
- 交叉核对：P4 记录布尔与实际 214/214 一致；S2 预期 SHA 与 P4 归档 SHA 214/214 一致；214 个登记路径无重复；W14 layouts 目录无未登记文件。
- 独立第二实现：214 个预期 SHA 交给 W14 根目录下的 `sha256sum -c`，退出码 0，214 行全部 `: OK`。
- 摘要唯一值 196 个（HTML 92、CSS 92、脚本 12）；18 个重复摘要组均为跨 block 的同字节文件（9 对 HTML + 9 对 CSS），不是重复登记或失败。
- W14 模板分布：feature-plate 64 / headline-monolith 21 / waterfall-atlas 16；85 adapted / 16 rejected 继承自 P4 矩阵，本轮不重判。

**边界**：只证文件级复制链；不证明设计作者、设计来源、许可、字体闭包、人工视觉或生产准入。

## 变更、验证与限制

- 本轮新增 `docs/dev/w16-s7-p4-copychain-verification-matrix.json` 与 `docs/dev/w16-s7-p4-copychain-verification-evidence.md`；更新本交接、工作树手记、`docs/ROADMAP.md` 与生成索引。未改产品代码、测试、W14 资产、P4 原矩阵、registry、保护资产、冻结契约、依赖或性能阈值。
- 开工基线：HEAD `ef29e08...`、分支 `feat/w16-s7-p4-copychain-verification`、1,102 项状态、无 `.lock`。W14 HEAD `cfd21db...`、318 项状态、`.lock` SHA 均与交接一致。
- 复制链复算 EXIT=0；独立 `sha256sum -c` EXIT=0（214/214 OK）；保护资产 693/693、聚合 `e63840ce...`、与来源树逐文件一致；registry 0/0/0 `quarantined`、`license=unknown`、SHA `cc5d0e81...`；`pnpm-lock.yaml`、`package.json` 与产品锁实现文件均与来源树一致。
- 终验辅助脚本此前曾因脚本自身的变量名、空数组真假判断及进程环境参数错误返回失败；失败输出均指向验证脚本，不是仓库文件差异，未写入工作树。修正脚本及显式传入路径后，终验真实 EXIT=0；本轮复制链复算没有失败项，唯一一次探查脚本报错（把 `blocks` 当数组）属于脚本假设错误，按对象 schema 读取后修复。
- `node scripts/check-agent-docs.mjs --write-index` EXIT=0（收录 247 篇，10 条规则全绿）；`pnpm docs:check` EXIT=0（10/10）；`git diff --check` EXIT=0（无输出）。
- 终态 `git status --porcelain=v1 -uall` 为 1,104 项：119 个 modified、985 个 untracked。继承 1,098 项中 1,095 项与来源树相同，3 项为预期文档变化（`AGENTS.md`、`docs/README.md`、`docs/ROADMAP.md`）；另加 `docs/dev/parallel-worktrees.md` 规则修改与 5 份本轮新增文档；无缺失、无未预期新增；目标树无 `.lock`。
- W14 终态：HEAD `cfd21db...`、分支 `feat/w14-template-families`、318 项状态、`.lock` SHA `aecd3907...`（243 字节）均未变；未执行 W14 写操作。
- 保护资产终态 693/693、聚合 `e63840ce...`、与来源树逐文件一致；registry 0/0/0 `quarantined` / `license=unknown`；`pnpm-lock.yaml`、`package.json` 与产品锁实现文件均与来源树一致。
- 未运行 `pnpm check`、`pnpm test`、E2E、视觉、桌面、性能测量、W14 脚本、字体下载或导出脚本；B-02 未判；S7 整体未完成。

## 回滚

1. 删除本轮新增的 `docs/dev/w16-s7-p4-copychain-verification-matrix.json` 与 `docs/dev/w16-s7-p4-copychain-verification-evidence.md`。
2. 撤销本手记、交接与 `docs/ROADMAP.md` 中本轮追加的 W14 复算结果段，恢复原文；`AGENTS.md` §3 与 `docs/dev/parallel-worktrees.md` §2 的协作规则修改按上一轮回滚说明处理。
3. 运行 `node scripts/check-agent-docs.mjs --write-index` 重建 `docs/README.md`。
4. **禁止**整树 reset、clean、checkout、restore 或以 HEAD 覆盖；1,098 项继承交付必须完整保留；W14、registry 与保护树不得触碰。

## 状态

**W14 复制链独立复核完成，等待主对话复核。**

**P3 未处理、S7 整体未完成、生产未放行。**
