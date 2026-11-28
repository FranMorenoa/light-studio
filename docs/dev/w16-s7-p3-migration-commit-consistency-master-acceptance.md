---
title: W16 S7 P3 G08 迁移提交窗口一致性主对话独立验收
summary: 最小返修及原失败探针通过，8例与27及39组合、全量222文件3228通过加1跳过和执行补丁独立往返核实；仅收口本片缺陷，不关闭G01或S7和W16
status: living
date: 2026-11-15
sources:
  - docs/dev/w16-s7-p3-migration-commit-consistency-plan.md
  - docs/dev/w16-s7-p3-migration-commit-consistency-evidence.md
  - docs/dev/w16-s7-p3-migration-commit-consistency-handoff.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - packages/project-io/src/migration.ts
  - tests/unit/project-io/migration-commit-consistency.test.ts
---

# G08 迁移提交窗口一致性独立验收

## 1. 管理结论

2026-11-15（Asia/Shanghai），G08 提交窗口一致性修复及最小返修通过主对话独立复验，原阻断 finding 关闭，仅收口本片缺陷。G01、S7、W16 仍开放，生产未放行；未提交、合并或推送。旧兼容矩阵继续作为历史档案，不倒改其 inference 字段，本记录承接新增实测与验收结论。

管理证据目录：C:/Users/fzp/AppData/Local/Temp/w16-g08-master-acceptance-20261115/reacceptance-r1/。执行方材料保留于 C:/Users/fzp/AppData/Local/Temp/w16-g08-exec/，两者不互相冒充。

## 2. 独立现场与冻结层次

- 真树 E:/project/code/Photography/w16-s7-p3-migration-commit-consistency，分支 feat/w16-s7-p3-migration-commit-consistency，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。
- 管理编辑前冻结1992文件，等于1987继承文件加5新增；原继承改动仅 migration.ts、ROADMAP、README，非写域1984文件零漂移。返修相对上次1992验收快照仅7文件内容变化，README未变，无新增或缺失。
- 冻结 status 原字节64873 B、1232项、SHA 9d3a22f5fe2f82f4187b1c824d038216b2fccb0cbada1b56d68be5520d57cd55，与返修前验收状态相同；status不是内容指纹。管理落档前重新逐bytes/SHA核1992文件，零漂移且status逐字节相等。
- 保护面693文件、6678906 B、聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9；48包链接均在本树，package/lock、HEAD、分支、暂存区不变，根无开发协调锁。
- 产品终态SHA a65673c29718794f0bf206cd42ba392257a817cc982133ba2e8d173b08b2088a；测试终态SHA 087d88d68faf9a4bc9257223a796baf0ce9590961d9c1416651901c0e73f36b9；真实旧产品前像SHA 64582bfe2c3e70c1b946889fd5f44b352b89b435c69e44d35abf92fcd2e6464e。

## 3. 修复审阅与原阻断复验

提交窗口以已落盘 applied 审计、审计与事务文件指纹一致、盘面全等 next 三者共同判定。审计未落或指纹不一致，不进入补标 committed 分支；既有未完成恢复行为不被扩大为新的编辑冲突策略。审计落盘后 committed 标记失败先重试，持续失败保留现场供 recover 收尾，不误回滚已提交盘面。不新增公共API、状态值、持久化格式或错误reason；不删除应保留的审计现场。

上次阻断为畸形审计 files 项穿透至字段访问而抛裸 TypeError。返修在唯一读取入口增加四字段结构校验：relativePath/sourceSha256/nextSha256/preimagePath 均要求string，null、缺字段、类型错均将审计判为不可信，恢复进入既有未完成回滚。第8例含三段畸形输入，旧实现也通过，明确为控制回归，不列入G08红例。

管理在自有普通副本 E:/project/code/Photography/w16-g08-master-reacceptance-20261115 原样重放上次 probe-source.patch，3例全部通过：正常审计可补提交、指纹不一致不补提交、files[0]=null 不再裸异常。见 original-probe-replay.log。该副本1418 junction实核均在副本内，不是下一执行工作树，也未改执行方红态副本。

## 4. 管理独立实跑

Node v24.11.1、pnpm 12.14.0，CODEBUDDY_SAFE_DELETE_ENABLED=0；文档扫描在全量单测结束后串行执行。

| 日志 | EXIT | 结果 |
| --- | --- | --- |
| g08-eight.log | 0 | 新测试8 passed |
| four-files.log | 0 | 四文件27 passed |
| lock-atomic.log | 0 | 锁与原子写39 passed |
| pnpm-check.log | 0 | 222文件3228 passed + 1 skipped |
| original-probe-replay.log | 0 | 原失败探针3 passed |
| old-eight-red.log | 1 | 终态8例配真实继承旧产品，5 failed / 3 passed |
| restored-eight-green.log | 0 | 恢复返修产品后同源8 passed |
| index.log / docs.log / diff.log | 0 / 0 / 0 | 官方索引幂等、docs 10/10、无空白错误 |

相对继承221文件3220通过加1跳过，恰增1文件8例；skip保持1。红态5例仍归因于提交窗口/标记重试行为，三控制例通过；没有把新增畸形审计控制例或夹具故障算产品红例。真树从未切回旧产品。全量保留既有lint warning，不将其称为新finding。

## 5. 补丁独立往返与历史偏差

执行终版补丁88580 B、8文件头、13 hunks，SHA 0aac4f79dd1b495b2b582598113abc9b6df4571b131ec3ba4d5a795e5691595d。管理真树仅 reverse-check 通过；管理自有普通草稿仓关闭autocrlf，实际逆向恢复1987继承视图、五新增移除，正向恢复1992执行终态，逐bytes/SHA及新增残余均零差，见 roundtrip.json。

79760 B旧补丁另名保留为 g08-migration-commit-consistency-r1-v1.patch，SHA 3c8d6e82b047b225f8383acf27cc8afa5577989099ed74dd2a585dc46372e791。更早两版曾被同名覆盖、字节不能补回，偏差继续保留，不以后造对象追认历史。终版有效性由本次独立往返支持，不抹掉该流程偏差。

本管理记录、ROADMAP最小同步及官方索引独立形成管理增量，前像来自1992冻结视图，另存 management/management-receipt.json 与管理补丁。执行补丁仅保证管理编辑之前的1992时点，不能冒充管理编辑后的整树回滚保证；真树不实际回滚。

## 6. 证据边界与未完成事项

这是构造中断状态后调用真实恢复、真实临时文件系统和局部标记写点注入，不是OS进程崩溃、任意系统调用故障或真实并发实测。旧误报审计清查仍归G07/Q07；preimage归属G05/Q05、迁移Git记录G06/Q06、恢复入口与后续编辑冲突Q07均未裁决。PR-01/02、Q01/Q03/Q04/Q08、P3兼容退场、P4与B-02保持原归属。未新增E2E、桌面、视觉、打包、性能或真实网络发布证据。

## 7. 路线图位置与下一片

仍在W16→S7→P3兼容边界与工程终验。W16七阶段严格关闭为S1/S4/S6，共3/7约42.9%；S2基础交付不另算完整阶段，S2/S3/S5/S7仍开放。主体核心能力约五分之四只是功能层次的定性估计，不是工时完成率、上线80%或只剩20%工作量。整个产品路线图的阶段0/1/2已有交付，阶段3桌面基础已有交付，但签名/自动更新与人工最终验收仍开放，不能用W16的3/7代表整个项目完成率。

85项适配、16项拒收不等于准入率；生产准入0/101、registry 0/0/0、black-gold quarantined未变。剩余包括来源/许可/字体闭包、人工视觉与资产准入，混合版本/恢复与Git/兼容退场，性能与桌面安装器最终验收及受控汇流。

下一片选G09混合版本读取与迁移拒绝边界回归，仅补当前实现事实的真实库/HTTP测试，不实现Q08修复政策、不隐式升级、不批准混合盘面。至少区分v1项目含v2页与v2项目含v1页、坏页跳过/问题记录、v1迁移mixed-version及Studio映射、v2计划already-v2提前返回；页面被接纳不等于可写。下一树继承、依赖与基线以仓外next-stage交接包实核为准，不以本段冒充已准备完成。

