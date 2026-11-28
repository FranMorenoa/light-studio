---
title: W16 S7 P4 复制链独立复核计划
summary: 独立复算 W14 到 S7 矩阵的 101 项复制链声明，并把开发协作改为不依赖工作树锁；不改变产品数据锁或 S7 准入结论
status: active
updated: 2026-11-08
sources:
  - AGENTS.md
  - docs/dev/w16-s7-p4-provenance-audit-matrix.json
  - docs/dev/w16-s7-p4-provenance-audit-handoff.md
  - docs/dev/parallel-worktrees.md
---

# W16 S7 P4 复制链独立复核计划

## 1. 目标

在独立工作树中只读复算 S7 P4 矩阵所记录的 W14 原始 HTML/CSS 复制链，核对来源工作树中的实际文件与矩阵记录的 SHA-256，并保留逐项结果。同步移除开发协作对 `.lock`、keeper、heartbeat 的要求，使工作树隔离与 Git 状态成为协作边界；不得改变产品运行时锁语义。

本阶段只报告可复算的文件存在性与字节摘要，不证明设计作者、原始导出来源或许可，不批准资产、不建立官方组合，不改变任何生产准入状态。S7 仍未完成，生产未放行。

## 2. 架构取舍

- 用独立 Git worktree、分支、基线与明确文件写域隔离开发，不使用仓库外协调锁文件、keeper 进程或心跳文件作为写入前置条件。
- 此规则只适用于开发会话协调；`packages/project-io`、`packages/skill-cli` 及用户项目中的产品级锁、原子写、事务恢复和并发保护保持原样。
- 复制链以 P4 矩阵的 101 项清单为输入；逐项解析 HTML/CSS 路径和声明 SHA，不从目录猜测遗漏项，也不以历史报告替代本轮复算。
- 使用仓库现有 Node.js / Git 能力进行只读散列，不新增依赖、不修改 W14 源文件、保护资产或 registry。

## 3. 涉及文件与边界

- 已限量修改：`AGENTS.md` §3 的开发协作规则与 `docs/dev/parallel-worktrees.md` §2，只移除 `.lock` / keeper / heartbeat 强制要求，并明确独立工作树是开发隔离边界；产品运行时锁不变。
- 允许新增：本计划对应的证据、交接和工作树手记；只有验证结果与 `docs/ROADMAP.md` 当前状态直接相关时才作最小同步。
- 允许机械更新：`docs/README.md`，仅由 `node scripts/check-agent-docs.mjs --write-index` 生成。
- 不得修改：101 项矩阵和既有 P4 证据、`templates-w14` 的源码/模板资产、产品代码与测试、保护树、registry、冻结规格/ADR、依赖与性能阈值。
- 不创建或删除新的工作树协调锁、keeper、heartbeat；Git 自身必要的仓库完整性操作不等同于应用级工作树协调机制。

## 4. 原子步骤

1. 复核基线 HEAD、分支、继承文件清单及本计划限定的工作树；确认仅本工作树发生写入。
2. 读取 P4 矩阵并校验 101 个 block ID 唯一，按矩阵字段提取 W14 HTML/CSS 文件及其归档 SHA，报告预期文件数量。
3. 对 `templates-w14` 中每个登记路径检查安全的规范化路径、文件存在性、大小和 SHA-256；逐项对照矩阵并记录 missing、extra、mismatch，不修补源资产或声明值。
4. 独立复核归档、草稿、digest 与 adapted 子集计数仅作为复制链上下文；不得把不可访问的 W14 旧复刻路径标成已复算。
5. 生成带命令、输入基线、逐项结果、失败/偏差、限制与未决项的证据和交接；更新文档索引，必要时最小同步路线图且保持 S7 未完成。
6. 运行针对性只读复算、`pnpm docs:check` 与 `git diff --check`；逐项核对产品锁语义、保护资产、registry、HEAD、继承文件和工作树写入范围。

## 5. 测试与验证命令

- 独立复制链脚本：以矩阵登记的路径与 SHA 为输入；保存完整逐项输出和真实退出码，必须重数 101 个 ID 及预期 HTML/CSS 文件数。
- `node scripts/check-agent-docs.mjs --write-index`：只重建文档索引。
- `pnpm docs:check`：验证文档规则与索引一致。
- `git diff --check`：验证补丁无空白错误。
- 只读检查：`git rev-parse HEAD`、`git branch --show-current`、`git status --porcelain=v1 -uall`；复核 693 个保护文件、black-gold `quarantined` 与 0/0/0 registry 声明未变化。
- 本轮纯文档和哈希复算不运行全量应用测试、E2E、视觉、桌面、性能测量；不得把未运行项写成通过。

## 6. 提交切片

本阶段不提交、不合并、不推送、不建额外分支。证据、交接、计划、工作树手记和必要的路线图/索引更新作为单一可审查工作树切片交回主对话。

## 7. 验收清单

- [ ] 101 个 block ID 唯一；HTML/CSS 预期路径集合由矩阵逐项导出。
- [ ] 每个登记文件均报告存在性、字节数、预期 SHA、实际 SHA 与匹配结果；missing / extra / mismatch 如实列出。
- [ ] 不将文件存在或 SHA 相等表述为作者、设计来源或许可证明。
- [ ] 不修改 W14 源文件、P4 矩阵、registry、保护资产、产品实现、冻结规格、依赖或阈值。
- [ ] 开发工作树规则不再要求协调 `.lock`、keeper 或 heartbeat；产品运行时项目锁规则明确保留。
- [ ] `pnpm docs:check` 与 `git diff --check` 有本轮真实退出码和输出摘要。
- [ ] 工作树基线、继承内容、保护资产和 registry 终态均复核；S7 未完成、生产未放行。
- [ ] 未提交、未合并、未推送，并给出精确的可逆回滚说明。
