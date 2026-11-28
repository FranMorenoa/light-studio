---
title: W16 S7 P3 G04 导出模板边界主对话独立验收
summary: 新增9例及组合49例、全量221文件3220通过加1跳过和八文件补丁全视图往返独立通过；采纳E09目录轴事实勘误，不关闭G04整体与生产门禁，下一片为G08迁移提交一致性
status: living
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-v2-export-template-boundary-plan.md
  - docs/dev/w16-s7-p3-v2-export-template-boundary-evidence.md
  - docs/dev/w16-s7-p3-v2-export-template-boundary-handoff.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - tests/unit/skill-cli/export-version-boundary.test.ts
  - tests/unit/studio/server/export-template-version-boundary.test.ts
---

# G04 导出/模板版本边界独立验收

## 1. 管理结论与范围

2026-11-14，本片测试与材料通过主对话独立验收，无阻断性返修项。只收口本片六格拒绝路径回归，不把测试覆盖收口说成 v2 发布、导出或模板功能已开放；不关闭 G04 整体、G01、S7、W16，不作生产放行。未提交、合并或推送。

管理输出目录：

C:/Users/fzp/AppData/Local/Temp/w16-g04-master-acceptance-20261114/

该目录中的快照、命令日志、探针回执与补丁往返由主对话生成；执行方报告和历史日志另存原目录，未冒充管理实跑。

## 2. 独立现场与继承

- 树：E:/project/code/Photography/w16-s7-p3-v2-export-template-boundary；分支 feat/w16-s7-p3-v2-export-template-boundary；HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。
- 相对管理1980继承清单，变化仅 ROADMAP、README 两既有文件和六新增；冻结验收全视图1986文件。逐 bytes/SHA 核对，不以 status 代替内容指纹。
- 冻结 status 为 git status --porcelain -z -uall 的原字节：64471 B、1226项、SHA e2f9d2143f9a39114faafb4ae6994fc3bdaee9b0bf3f1e64da7d4f27c3d30c3f。验收实跑后全视图与 status 均零漂移。
- 保护面693文件、6678906 B、聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9；48个包链接均在本树；package/lock、HEAD、分支、暂存区、旧矩阵未变，根无协调锁。
- ROADMAP/README执行前像独立复算分别命中继承清单 cb6f92d2…、df0fa0ee…；实际 diff 为授权的§2一段、§4.5一句及四条官方索引，无历史重排。

## 3. 入口与五轴审阅

| 入口 | 管理核实 |
| --- | --- |
| CLI export 合法v2/未来3 | 真实main、writer/reader与文件系统；version信封found=2/3、supported=1、main返回6、无value；dist在场，非usage或dist缺失冒充 |
| Studio export 合法v2/未来3 | 真实回环HTTP精确200、非202、无taskId/value；未来输入明确先open v1再外部改盘 |
| Studio templates 合法v2/未来3 | 真实HTTP200与schema/issues信封，不包装成version门；合法v2经过writer/reader与open复核 |
| 既有zip保护 | 两预置zip含命中注入时钟名，拒绝后字节原样、无-2落盘、目录与文件集合不变 |

源文件字节与目录/类型集合分账核实：CLI无输出路径或zip；Studio export可新建exports空目录但不产zip，模板列表全树零变化。CLI另核Git HEAD/提交数/status/index四项；Studio无仓库，只证未创建.git；各路径无.lock。运行输出不称零痕迹，SSE只证有限窗口无任务事件，允许project.json的watcher file.changed。

独立从冻结两测试提取私有快照与比较函数，仅去类型标注，在仓外普通Node进程分别验证：干净对照通过，空目录新增/删除、文件字节变化、文件转目录、目录转文件各5项均检出。这是测试助手证据，不是产品红绿、竞态或安全故障实测。准备阶段出现两次TypeScript模块互操作失败及一次动态编译受限，均在助手运行前；改静态脚本执行，无仓内写入，回执保留说明。

非阻断性精度边界：未来版本模板格断言issues为数组，非空断言直接落在合法v2格；不把当前断言范围扩大为任意信封字段变异全拒。模板纯只读由全树文件/目录比较保护。计划个别S5“创建目录”概述须按保护对照实际理解为保持既有目录，不产生新目录；本记录不倒改执行材料。

## 4. 管理独立命令

Node24.11.1绝对入口调用pnpm12.14.0，PATH前置Node24与Git，CODEBUDDY_SAFE_DELETE_ENABLED=0。

| 管理日志 | EXIT | 实测 |
| --- | --- | --- |
| master-two.log | 0 | 两新文件9 passed |
| master-six.log | 0 | 六文件49 passed，3/6/4/4/8/24 |
| master-check.log | 0 | 221文件3220 passed + 1 skipped，既有3条lint warning |
| master-index-serial.log | 0 | 官方索引重生成幂等 |
| master-docs-serial.log | 0 | docs 10/10 |
| master-diff-serial.log | 0 | 无空白错误 |

计数相对继承219/3211+1恰增2文件9例；既有测试、产品源码、夹具与资产零改动。

管理首败诚实记录：首次把文档检查与全量单测并行调度，文档扫描遇到正在清理的tests/.tmp文件而ENOENT，index/docs均EXIT1；保留master-index.log与master-docs.log。全量单测结束后串行原命令复跑均0且README原字节不变，归管理调度竞态，不作为执行方或产品finding。

## 5. 执行补丁独立复验

原补丁124742 B、8头，SHA 2aad27449f38db0bde9a8e5c810fcd313892992c7a702bf7962f2fab1089d0e8。真树仅reverse-check EXIT0；管理自有1986文件普通副本core.autocrlf=false实际逆向后逐bytes/SHA等1980继承视图，正向后等1986冻结视图，missing/different/extra均空。见master-roundtrip.json。

本管理记录、ROADMAP同步及新索引另成管理增量，另存前像/补丁/往返回执；原执行补丁只保证管理编辑之前的冻结时点，不能冒充管理编辑后整树保证。真树不实际回滚。

## 6. E09勘误与未完成事项

采纳E09事实勘误：旧v2.writesArtifacts=false仅对CLI半边完整；Studio目录轴可写exports空目录，zip文件轴零写。事实勘误只追加此管理记录，不改旧矩阵，也不把目录副作用当待授权的新需求或顺手删掉。

本片未实测OS退出码、OS读盘故障、无限SSE、在途持锁、真实并发、UI联动、E2E、桌面/视觉/打包/性能、外网或真实项目发布；不消费真实额度。PR-01/02、Q03、G09/Q08、Q01、P4、B-02、恢复入口/冲突策略、Git历史与兼容退场仍各归原项。

## 7. 路线图位置与下一片

当前仍在W16→S7→P3兼容边界与工程收口。内核、Studio、编辑预览、CLI与桌面基础已交付；按功能层次粗估主体约五分之四，不是工时完成率、上线80%或承诺只剩20%工作量。W16 S1～S7严格整阶段关闭为S1/S4/S6共3/7，S2基础验收不能再算一个完整阶段；S2/S3/S5/S7尚开放。

85/101适配成功、16拒收不是生产准入率；当前生产准入0/101，registry仍0/0/0，black-gold仍quarantined。剩余重点是来源/许可/字体和人工视觉、发布与迁移恢复一致性/混合版本/兼容退场、性能与桌面最终验证及受控汇流；工程回归不能替代这些门。

下一片选择G08迁移提交窗口一致性：当前仍是旧矩阵推断，必须先用真实读写/恢复路径形成可复现证据，再在既有迁移状态和契约内做最小修复与同源红绿；不重新审全仓，不代裁恢复入口、后续新编辑冲突、preimage归属或Git策略。若修复必须改冻结契约或引入新的产品选择，停止越域实现，仅带证据回主对话。工作树与依赖、继承和门禁以仓外next-stage交接包实核为准，不以本段冒充已准备完成。
