---
title: W16 S7 P3 G14 只读边界主对话独立验收
summary: R1逐入口取证、R2精确信封、R3助手独立自证均通过复验；13/32/9及全量3261通过，独立保护面和互斥补丁往返成立，仅认可本测试片
status: living
updated: 2026-11-16
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-open-readonly-boundary-plan.md
  - docs/dev/w16-s7-p3-open-readonly-boundary-evidence.md
  - docs/dev/w16-s7-p3-open-readonly-boundary-handoff.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
---

# W16 S7 P3 G14 只读边界 · 主对话独立验收

## 1. 结论与范围

2026-11-16，本片及 R1–R3 最小返修通过主对话独立验收。只验收当前实现的测试防线、事实描述和封存材料，不关闭 G14 整体、G09 整体、G01、S7 或 W16，不作生产放行。零产品源码修改，零新增政策许可；Q08 与恢复策略仍按原归属。

原树 E:/project/code/Photography/w16-s7-p3-open-readonly-boundary，分支 feat/w16-s7-p3-open-readonly-boundary，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。未提交、合并或推送，暂存区空、根无开发协调锁。

## 2. 三项 findings 独立复验

- R1：L4、L5、L6 的 readProjectDocument 与 planProjectMigration 各自重新取入口前源基线，调用后分别比较；L5 每入口重查哨兵字节、目录集合及产物/锁，L6 每入口重查 HEAD、status 原字节和 ls-files -s。保留原业务断言。
- R2：S1、S2 显式断言 state.value 存在、problems 键存在且值严格为 []，不再把缺失回退成空数组；open 不含 problems 的反例独立保留。
- R3：L7、S6 每个结构变异恢复后重取基线，diffTrees 在结构视图中枚举精确目标差异；文件/目录/根的仅 mtime 变异在完整视图中分别断言。业务比较仍包含 mtime，结构自证的关闭 mtime 不用于业务放宽。

mtime 自然推进只是一处主机单点观测。管理定向重跑观测 deltaMs=0.9990234375，不能外推所有同字节重写可观察；同刻度重写不作已证明声明。未做新的产品入口变异探针，不能把源码审阅与助手自证称作产品红绿。

## 3. 管理独立串行实跑

环境 Node v24.11.1 / pnpm 12.14.0 / CODEBUDDY_SAFE_DELETE_ENABLED=0。日志在仓外 C:/Users/fzp/AppData/Local/Temp/w16-g14-master-reacceptance-20261116/。

| 日志 | EXIT | 结果 |
| --- | --- | --- |
| 01-focused.log | 0 | 两新增文件 13 passed，业务11、助手2 |
| 02-six-files.log | 0 | 原定六文件32 passed，未替换组合 |
| 03-g09.log | 0 | G09库层9 passed |
| 04-prettier.log | 0 | 原八文件 scoped 只读格式检查 |
| 05-pnpm-check.log | 0 | 226文件3261 passed + 1 skipped；lint 0 errors / 3 warnings |
| 06-write-index.log | 0 | 官方索引346篇，管理落档前幂等 |
| 07-docs-check.log | 0 | 10/10规则 |
| 08-diff-check.log | 0 | 无空白错误 |

全量相对 G14 继承224文件3248通过+1跳过，恰增2文件13例，skip保持1。三条既有 warning 不写成零警告。

执行方首版曾有既有 setup 的 cp UNKNOWN 与子进程异常；调整测试生命周期后全绿，但单一根因仍未知。本轮管理全量重跑通过，不据此倒推历史失败已证实是环境问题或已排除产品因素。

## 4. 独立内容、保护面和依赖核验

主对话另写 independent-audit.cjs，不仅复跑执行校验器。Git完整文件视图逐 bytes/SHA 为2006文件，等于返修冻结清单，聚合 ba0059606e1bc31a7a1713d9a72056d8dc59df1a6293fe66da8abdfaa5fbdb51，missing/different/extra 全空；执行方 verify 也已另名复跑通过。

对原2000继承视图，仅 ROADMAP/README 改变，新增恰六件；对返修前2006候选视图，差异恰原八文件，无缺失或意外新增。status原字节只描述状态集合，不替代逐文件内容指纹。

四保护树从磁盘递归独立枚举693文件、6678906 B，按路径排序拼接内容SHA再计算聚合，命中 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。11个宿主48个@psb链接的realpath均在本树；package.json/pnpm-lock.yaml与继承内容一致。

## 5. A/B 互斥补丁独立实际往返

真树仅各做 git apply --reverse --check，EXIT均0且无警告，未应用补丁。主对话自有普通草稿仓 roundtrip-1794789267062 显式关闭自动行尾转换：

- A：133794 B、8头、41 hunk，实际逆向全视图等于返修前候选2006，正向全视图等于返修后2006；各 missing/different/extra 全空。
- B：188218 B、8头、10 hunk，实际逆向全视图等于继承2000且六新增移除，正向全视图等于返修后2006；各三表全空。
- A逆向后再B逆向预检、B逆向后再A逆向预检，均精确EXIT1，证明不可累计应用。

原执行补丁及回执不覆盖，补丁自身指纹只在仓外 independent-audit.json。17项独立检查全过，往返后真树逐 bytes/SHA 再比零差。

## 6. 管理落档边界与下一片

上述2006/ba005960为管理编辑前、执行返修冻结态。本次验收通过后，管理单独新增本验收文档，最小同步 ROADMAP §2/§4.5，README仅官方脚本生成；这些管理增量不冒充执行方冻结文件、不改写执行回执，也不使原A/B补丁覆盖管理新增。下一树继承管理落档后的实时完整未提交视图，另留新清单和status，不以干净HEAD冒充。

下一最小切片为 G05/G06/G07「迁移持久化与恢复边界事实核对」：只核对既有权威、真实实现、现有测试和证据不足；不实现恢复入口、冲突覆盖策略、Git自动提交或preimage路径调整，不裁Q05/Q06/Q07，不修改历史矩阵。目标是一次性整理待决差额，不用零散绿色测试替代架构与产品决策。

## 7. 路线图位置与剩余

当前位置 W16→S7→P3→G14本测试片完成独立验收。按ROADMAP §4.5 的S1–S7总项，S1/S4/S6已勾，S2/S3/S5/S7开放，严格收口3/7约43%、仍4/7未收口；S0不入此分母，S2基础交付子项不当整体关闭。这不是全项目、工时或上线完成率，不能据此估工期。

阶段0/1/2已有交付，阶段3桌面基础与打包已有交付；剩余集中在来源/许可、字体闭包、人工视觉、生产准入、恢复/兼容退场、性能与桌面发布验收。已开放阶段也有大量实现，不把它们算成尚未开始。

## 8. 未验证事项

未执行E2E/桌面/视觉/打包/性能/字体下载/资产生成/真实网络发布，未模拟OS读盘故障；watcher事件流未观察，无无限SSE或全程持锁承诺。本片未作为目标调用apply/recover，哨兵不是合法事务；Q01、Q03–Q08、PR-01/02、P4、B-02及既有归属保持。
