---
title: W16 S7 P4 W14 复制链独立复核交接
summary: 交接 W14 复制链只读复算结果：101 项 / 214 个登记文件存在性、字节数与 SHA-256 214/214 一致；继承状态与锁规则不变；不宣布许可、生产准入或 S7 完成
status: active
updated: 2026-11-08
sources:
  - AGENTS.md
  - docs/dev/w16-s7-p4-copychain-verification-plan.md
  - docs/dev/w16-s7-p4-copychain-verification-matrix.json
  - docs/dev/w16-s7-p4-copychain-verification-evidence.md
  - docs/dev/w16-s7-p4-provenance-audit-matrix.json
  - docs/dev/w16-s2-provenance-matrix.json
  - docs/dev/parallel-worktrees.md
  - docs/ROADMAP.md
---

# W16 S7 P4 W14 复制链独立复核交接

## 1. 当前状态

- 工作树：`E:\project\code\Photography\w16-s7-p4-copychain-verification`。
- 分支：`feat/w16-s7-p4-copychain-verification`；基线 HEAD：`ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- 继承自已验收 P4 工作树的 1,098 项未提交文件已逐项 SHA-256 对齐：118 个 tracked 修改、980 个 untracked 文件；继承内容 16,149,748 字节。本树与来源树的继承路径集合、状态和内容均核对一致。
- 本轮新增 W14 逐项矩阵与证据说明，更新本交接、工作树手记、`docs/ROADMAP.md` 与索引；未改产品代码、测试、W14 资产、P4 原矩阵、registry、保护资产、冻结契约、依赖或性能阈值。
- W14 根目录：`E:/project/code/Photography/templates-w14`；分支 `feat/w14-template-families`；HEAD `cfd21db796daf0b00531e2f1951f86b80ed29771`；工作区状态 318 项（只读记录，未清理）。
- W14 `.lock` 的记录 PID 77924 在同一主机 `FULL-CHAMPION` 上已确认不存在，锁文件 SHA-256 为 `aecd3907b2de7ba1aecb47ec7839babb695932e015e89facae071f1113475e30`（243 字节）。删除请求被当前执行环境拒绝；本轮保持只读，未改名、移动或改写该文件。目标工作树无 `.lock`，未创建、等待或释放任何工作树协调锁。

## 2. 已完成变更

- `AGENTS.md` §3 将开发协作改为独立 worktree/branch 隔离，不再要求创建、续期、等待或释放协调 `.lock`、keeper、heartbeat；明确产品级项目锁、原子写、事务恢复和并发保护保持不变。
- `docs/dev/parallel-worktrees.md` §2 明确同一 worktree 只由一个活跃写入会话使用，开发隔离不依赖协调锁。
- 工作树创建时从 P4 已验收工作树继承全部未提交交付；来源工作树保持原状，没有 reset、clean、checkout 或整树覆盖。
- 完成 W14 复制链只读复算，交付 `docs/dev/w16-s7-p4-copychain-verification-matrix.json`（逐项权威）与 `docs/dev/w16-s7-p4-copychain-verification-evidence.md`（口径、汇总与命令）。

## 3. W14 复制链复算结果

| 指标 | 结果 |
| --- | --- |
| block 总数 / 唯一 blockId | 101 / 101 |
| HTML / CSS / 脚本登记文件 | 101 / 101 / 12 |
| HTML/CSS 合计 / 全部登记文件 | 202 / 214 |
| 唯一登记路径 / 重复登记 | 214 / 0 |
| 存在 / 普通文件 | 214 / 214 |
| SHA-256 一致 | 214 / 214 |
| 字节数一致 | 214 / 214 |
| missing / mismatch / unsafe / 非普通文件 | 0 / 0 / 0 / 0 |
| 预期 / 实际总字节 | 2,668,591 / 2,668,591 |
| P4 记录布尔与实际一致 | 214 / 214 |
| S2 预期 SHA 与 P4 归档 SHA 一致 | 214 / 214 |

- 预期 SHA 来源：P4 `w14Replica` 只有路径与布尔，无 SHA 字段；从 S2 `origin.evidence` 按登记路径筛行，每行恰有一个 `sha256=<64位十六进制>`。214/214 可提取，并与 P4 `copyChain.archive.<role>.sha256` 交叉核对一致；预期字节取自 P4 归档记录。
- 路径安全：拒绝绝对路径、盘符、反斜杠、NUL、`.`/`..`、非法字符与非规范路径；词法解析与 `realpath` 均限制在 W14 根目录内；214/214 安全。
- 独立第二实现：把 214 个预期 SHA 与路径交给 W14 根目录下的 `sha256sum -c`，退出码 0，214 行全部 `: OK`。
- W14 模板分布：feature-plate 64 / headline-monolith 21 / waterfall-atlas 16；85 adapted / 16 rejected 继承自 P4 矩阵，本轮不重判。
- 196 个唯一摘要（HTML 92、CSS 92、脚本 12）；18 个重复摘要组均为跨 block 的同字节文件（9 对 HTML + 9 对 CSS），不是重复登记或失败。

**边界**：以上只证明文件级复制链（存在、字节、SHA），不证明设计作者、设计来源、许可、字体闭包、人工视觉或生产准入。

## 4. 后续执行范围

W14 复制链复算已完成，主对话可按逐项矩阵与证据说明复核。以下事项仍未关闭，且**不在本轮范围**：

- 原始导出包、截图、作者与导出时间等设计来源证据；
- 设计稿许可/授权、字体文件与许可、字形闭包；
- 人工源稿视觉验收；
- 16 项拒收项的后续处置；
- 生产准入与官方组合名单（`ADR-0078` / D-228 门槛未满足）；
- P3 兼容窗口与退场条件（仍待裁决）。

`black-gold` 保持 `quarantined` / 0 blocks / 0 compositions / 0 fonts，registry 保持 0/0/0；不得据本轮复算升级任何资产的来源、许可或生产状态。

## 5. 验证与回滚

### 5.1 本轮真实命令与退出码

| 用途 | 命令 | 退出码 | 结果 |
| --- | --- | ---: | --- |
| 逐项复算（临时输出） | `node <系统临时目录>/w14-verify.js <临时 JSON>` | 0 | 101 项 / 214 文件；214/214 存在、SHA、字节一致；missing/mismatch/unsafe 均 0 |
| 逐项复算（正式落盘） | `node <系统临时目录>/w14-verify.js docs/dev/w16-s7-p4-copychain-verification-matrix.json` | 0 | 生成逐项矩阵，结果同上 |
| 独立哈希核验 | `cd templates-w14 && sha256sum -c <系统临时目录>/w14-expected-sha256.txt` | 0 | 214 行全部 `: OK`，失败 0 |
| 保护资产 | `node <系统临时目录>/w14-protected.js` | 0 | 693/693；聚合 `e63840ce...`；changed/missing/extra 均 0 |
| 产品锁与依赖 | Node 逐文件 SHA 比对 | 0 | `packages/project-io/src/atomic.ts`、`lock.ts`、`packages/skill-cli/src/lock.ts`、`pnpm-lock.yaml`、`package.json` 均与来源树一致 |
| 文档索引 | `node scripts/check-agent-docs.mjs --write-index` | 0 | 重生成 `docs/README.md`，收录 247 篇；10 条规则全绿 |
| 文档门禁 | `pnpm docs:check` | 0 | 规则 1～10 全绿 |
| 空白字符 | `git diff --check` | 0 | 无输出（0 字节） |
| 继承终态 | `node <系统临时目录>/w14-final-audit.js` | 0 | 继承 1,098 项：1,095 项相同 + 3 项预期变化（`AGENTS.md`、`docs/README.md`、`docs/ROADMAP.md`）；目标树 1,104 项（119 modified + 985 untracked）；W14 318 项 / `.lock` 未变；目标树无 `.lock` |
| registry | 读取 `family.json` 并复算 SHA | 0 | 0/0/0；`quarantined`；`license=unknown`；SHA `cc5d0e81...` |

### 5.2 继承与终态

- 开工基线：HEAD `ef29e08...`、分支 `feat/w16-s7-p4-copychain-verification`、1,102 项状态、无 `.lock`。
- 继承的 1,098 项路径、状态与内容在开工时已与来源 P4 树核对；本轮未 reset、clean、checkout、restore 或整树覆盖。
- 终态：1,104 项（119 modified + 985 untracked）；继承 1,098 项中 1,095 项与来源树相同，3 项为预期文档变化（`AGENTS.md`、`docs/README.md`、`docs/ROADMAP.md`），另加 `docs/dev/parallel-worktrees.md` 规则修改与 5 份本轮新增文档；无缺失、无未预期新增；目标树无 `.lock`。
- 保护资产终态 693/693、聚合 `e63840ce...`；registry 0/0/0 `quarantined` / `license=unknown`；`pnpm-lock.yaml`、`package.json` 与产品锁实现文件均与来源树一致。

### 5.3 回滚

1. 删除本轮新增的 `docs/dev/w16-s7-p4-copychain-verification-matrix.json` 与 `docs/dev/w16-s7-p4-copychain-verification-evidence.md`。
2. 撤销本交接、工作树手记与 `docs/ROADMAP.md` 中本轮追加的 W14 复算结果段，恢复原文；`AGENTS.md` §3 与 `parallel-worktrees.md` §2 的协作规则修改按上一轮回滚说明处理。
3. 运行 `node scripts/check-agent-docs.mjs --write-index` 重建 `docs/README.md`。
4. **禁止** `git reset`、`git clean`、`git checkout --`、`git restore`、HEAD 整文件覆盖或删除 1,098 项继承交付；不触碰 W14、registry、保护树或其它工作树。

**W14 复制链独立复核完成，等待主对话复核。**

**P3 未处理、S7 整体未完成、生产未放行。**
