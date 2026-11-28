---
title: W16 S4 强模型主对话独立验收
summary: S4 两项定向返修的独立复核、强模型放行与性价比阶段边界
status: living
updated: 2026-11-04
sources:
  - docs/dev/w16-s4-strong-execution-plan.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/adr/0069-w16-s4-p2-and-diagnostics.md
  - docs/adr/0070-w16-s4-source-snapshot-and-page-inputs.md
  - docs/adr/0071-w16-s4-review-content-overlay.md
---

# W16 S4 强模型主对话独立验收

## 结论与基线

2026-11-04 主对话独立复核后，接受 S4 强模型实现及两项定向返修，允许在同一工作树进入 S4 性价比阶段。
S4 整体尚未收口，不启动 S5，不等同于真实渲染、视觉验收或生产准入完成。

工作树为 `E:/project/code/Photography/w16-s4-content-binding`，HEAD 为
`ef29e08581c124ae2ff48f40c2bfced289c624a0`，detached。全部 S0-S4 未提交交付属于下一执行阶段的继承基线；
禁止从这个旧 HEAD 裸开工作树后丢弃未提交成果，也不授权提交、合并或推送。

## 返修复核

主对话逐项核对返修回执：六个文件当前 SHA-256 与 `repair-files.json` 的 afterSha256 全部一致。
返修材料由执行对话保留在临时证据目录 `C:/Users/fzp/AppData/Local/Temp/w16-s4-20261104-repair-190759`。
临时路径是本次运行证据，不是产品配置或跨机器依赖；不随项目自动迁移。

主对话另外用内存打包的实际实现重做原复现，未改业务代码或测试：

- neutral 页面修改实际导航或当前语言页脚，freshness 均变为 stale，变化 scope 为 project。
- 主内容包含真实作品、可选装饰文字为空时，板块状态为 ready；辅助输入保留 empty 状态，不产生整块空态诊断。
- legacy catalog 包含有效条目和目标链接时，板块状态为 ready，条目 count 为 1，不再因默认空标题触发 block.empty。
- 新增回归同时覆盖 auto/neutral、本地化回退、隐藏与未消费输入、legacy 三类模块和 P2-A 数量确认行为。

## 主对话本轮实测

- 四文件定向：退出 0，4 文件、155 项通过。文件为 compose 下的 resolve-blocks、block-freshness、block-closure、block-review 测试。
- `pnpm check`：退出 0，166 文件、2058 通过、1 跳过；类型、依赖边界及格式通过，保留 3 条既有 Studio warning。
- `pnpm fixtures:verify`：退出 0，2 文件、8 通过、1 跳过。
- `pnpm docs:check`：退出 0，10 条规则通过；新增本验收文档后再机械生成索引并复核。
- `git diff --check`：无空白错误；新增文档另核对格式。

以上为主对话实测，与执行对话的首次红测、lint/格式失败及修复日志分开记录。
未运行 E2E、visual 或 desktop；未进行独立子代理审查，不以解析回归替代后续渲染门禁。

## 保护边界

- 与 S3 源树比较，design-exports、block-drafts、block-adapted、style-families 四棵树的 693 个文件路径及字节全部一致。
- pnpm-lock.yaml 与 S3 一致；已安装 TypeScript 为 6.0.3，无本轮依赖变更。
- 仍为 85 adapted / 16 adaptation-rejected。全部 101 项保留首批名单，16 项继续隔离，不重试或修改。
- 正式 black-gold 清单仍为 0 blocks / 0 compositions / 0 fonts；family.json SHA-256 为
  `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`。
- P2-A 与 S4-B1 沿用 ADR-0069 / D-215 和 ADR-0071 / D-219，没有新增阶段决策。

主对话本轮只写本验收文档、ROADMAP 的当前状态及机械索引，不修改业务实现、继承测试、冻结契约或原始资产。
写入及验证期间由主对话持有独占锁，正常收尾仅释放本次锁；最终锁状态以收尾工具核验为准。

## 性价比阶段允许范围

继续复用本工作树和已验收接口，主线为增量场景矩阵、组合输入、引用守卫、五 scope 传播和接力证据。
先审计现有测试覆盖，避免重复逐块 min/max 测试；优先覆盖尚未组合验证的 follow/fixed、组照、子合集、
多页多语言与隔离资源。新测试不能另写解析器、摘要算法、schema 或生产准入逻辑。

独立写域可拆为实际板块内容组合、引用与检查、freshness 与提升保护三个分片，必须尽可能调用子代理。
执行主线程独占公共测试辅助、机读矩阵合并和阶段文档，不允许子代理争写公共文件。
批量阶段原则上只新增测试与证据，不修改 packages/apps 实现或已验收的 85 项叠加声明。
若揭示契约或实现缺陷，保留复现、说明影响，与用户明确处理路径后再交阶段报告，不能擅自放宽断言。

S3 来源许可、字体、人工视觉和生产准入继续独立开放；S5 负责 SSR、脚本和中性骨架，S6 负责 Studio，
S7 负责全链路验收。性价比阶段通过后再由主对话决定 S4 收尾及 S5 工作树准备。

## 回滚

主对话本轮仅新增此文件，对 ROADMAP 当前状态精确增补，并机械再生成 docs/README.md。
撤销本轮管理记录时，仅反向撤销这三处变更；保留执行对话全部 S0-S4 交付。
业务返修的回滚继续使用执行对话保存的逐 hunk 反向差异，不能整文件覆盖或回退已冻结决策。
