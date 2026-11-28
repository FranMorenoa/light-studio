---
title: W16 S7 P3 G12 最小返修 R1～R3 主对话独立验收
summary: 202精确断言变异、终态同源红绿、15及69及20定向、全量219文件3211通过加1跳过、两套回滚全视图独立复验通过
status: accepted
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-task-progress-total-plan.md
  - docs/dev/w16-s7-p3-task-progress-total-evidence.md
  - docs/dev/w16-s7-p3-task-progress-total-handoff.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
---

# W16 S7 P3 G12 R1～R3 主对话独立验收

## 1. 结论与现场

2026-11-14，管理主对话独立复验通过 G12 修复候选及 R1～R3 最小返修，G12 的合法 v2 构建/发布任务进度分母缺陷在本切片收口。接受的是隔离夹具中的产品修复和明确边界内的回归保证，不开放 v2 发布，不关闭 G01/S7/W16，不放行生产。

源树 E:/project/code/Photography/w16-s7-p3-task-progress-total，分支 feat/w16-s7-p3-task-progress-total，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0；暂存区空，根无开发协调锁。管理独立证据目录 C:/Users/fzp/AppData/Local/Temp/w16-g12-master-reacceptance-20261114/。

返修开工独立冻结 1979 文件；相对首轮管理快照缺失0、新增0，内容差异恰7项且全部在原八文件白名单，README不变。status为64018 B、1219项，SHA 0df56b84f1f47ec6ada738972bd6065cd1c25c2ded6cc168bc30b4b89709b918，与前次快照逐字节相同；此值不作为内容指纹。门禁及副本验证后真树1979全视图逐bytes/SHA零漂移。

## 2. Findings逐项结论

- R1通过：真实前像diff确认测试仅在公共runTask增加202精确断言及说明，没有删例、放宽或新增it。管理自有副本重放仅影响tpt-badv2夹具的202→200变异，恰E4a/E4b失败，断言为expected 200 to be 202，其他13例通过；routes恢复后15例通过。它证明测试防线，不证明真实产品当前返回错误，也不冒充G12产品红绿。
- R2通过：state.ts相对管理前像仅块注释变化；去除块注释后整个文件逐字节相同，方法体与两接线不变。实际fallback catch接住第二次读取全部拒绝，第一次readProject抛错在catch外；两次读取间外部变化未实测。计划T3/T4已对应minimal真实迁移、宿主productionStyleFamilyRoots注入自建approved族；E4为先open typical v1后写非法v2，成功快照允许dist本身和dist/**。
- R3通过：管理复算终态测试、helpers、三个实际支持源、旧/新state及命令文本SHA，全部与新冻结回执吻合。历史A段明确为14/15未全绿过程；B/C/D为各自历史，返修终态为另名权威链。管理自有副本用终态测试与真实旧state实跑4 failed/11 passed，四红恰T1～T4的queued total期望2实收0；恢复返修state后同命令15通过。真树未切回前像。

终态测试SHA 046a0a87fc3a8e7bf6575574cd4a4579fb3d5fe1bdd064a0b53ef5260a458137；返修state SHA 8791630c86fb59142feda8fa5ffe3e4ca30072ea659d36bd13d1dd2a9a7aa1b1；旧缺陷state SHA 0e5deec9e2728042547734b935ef8eb25f2d923b163ff5482266a4aea47f1c7f。命令文本SHA 1f8ac27556c8a7786e3c8e5029759e91b126c83279b2f60e5761e3343c3700c3。

## 3. 本轮管理独立实跑

| 检查 | 结果 | 本轮日志/回执 |
| --- | --- | --- |
| 新文件verbose | EXIT0，15 passed | independent-test-15.log |
| 原指定六文件verbose | EXIT0，69 passed | independent-six.log |
| lock-matrix另列 | EXIT0，20 passed | independent-lock.log |
| pnpm check | EXIT0，219文件3211 passed加1 skipped；3条既有lint warning | independent-check.log |
| 官方索引/docs:check/diff --check | 全EXIT0，README幂等，10/10规则，空白错误0 | independent-index/docs/diff.log |
| 隔离副本离线安装 | EXIT0；48个@psb链接realpath全在副本内 | independent-install.log及independent-links-replica.json |
| HTTP200变异/干净对照 | EXIT1，2败13过；恢复后EXIT0，15过 | independent-mutation.log及independent-clean-control.log |
| 同源产品红绿 | EXIT1，4败11过→EXIT0，15过 | independent-red.log及independent-green.log |
| 补丁A仅撤返修 | 真树reverse-check0；普通副本逆向1979管理前像/正向1979终态，全视图缺失/不同/新增三表全空 | independent-patch-checks.json及independent-roundtrip.json |
| 补丁B撤整片 | 真树reverse-check0；普通副本逆向1974继承前像/正向1979终态，三表全空 | 同上 |

A/B互斥择一；core.autocrlf=false。两份补丁bytes/SHA/头数独立复算相符，真树没有实际应用回滚。四棵保护树693文件、6678906 B、聚合e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9不变；真树48包间链接全部落本树，package/lock未变。

非阻断索引勘误：执行证据§8.4额外引用repair-roundtrip-receipt.json，但该另名文件不存在；真实往返结果位于repair-patch-receipt.json的roundtrip字段及其脚本输出。本轮不把不存在路径当证据，已独立重做全视图往返并给出本管理目录真实回执；不因冗余路径误引再次启动产品或材料返修。执行冻结文件原样保留。

管理工具过程自伤如实区分：第一次从PowerShell管道调用apply_patch缺UTF8参数未写入；改绝对后端参数调用后计划写入成功。旧管理http-status-mutation.patch是apply_patch格式，不是git patch，git apply拒收后改用对应后端成功；未把工具格式错误计为产品失败。

## 4. 路线图位置、比例和剩余

当前在W16板块—页面—风格族改造的S7全链路验收与兼容收尾，当前子线P3。主体内核、Studio、编辑/预览、CLI、桌面壳与打包基础已有交付，不是主体功能从零开发。

主体工程能力粗估约五分之四，仅管理定性判断，没有统一加权分母，不等于上线完成80%，不能推出剩余20%工时。严格按ROADMAP的S1～S7整阶段勾选为S1/S4/S6，即3/7；S2基础验收不重复算整阶段关闭。S2/S3/S5/S7大量已做，但关闭条件仍缺，不能说剩余四阶段全未做。

主要余量：来源/许可/字体字形/人工视觉及生产资产准入；新版发布分派、升级恢复/混合版本/兼容窗口与退旧；可复现性能、桌面与安装器人工终验；最终受控汇流发布。101项适配85成功/16拒收不是生产准入，生产准入仍0/101，black-gold quarantined、registry0/0/0。G12新增测试不提高主体功能完成率。

## 5. 下一合法切片

G04原登记除已补发布边界外，还包括v2导出和模板入口缺少真实拒绝回归；E09/E15已观察到CLI导出version门及Studio模板readProject/schema拒绝。下一片准备w16-s7-p3-v2-export-template-boundary，只新增真实CLI main及Studio HTTP回归和对应文档，覆盖合法v2与未来版本的导出、模板列表/换版/复制现状拒绝，明确五轴与HTTP同步信封，不开放任何权限、不修政策、不重做发布进度或重复全仓审计。

PR-01/02、G04/E08实际发布可用性、Q03、G09/Q08、Q01、P4、B-02及迁移恢复材料/冲突/Git历史各按原归属开放。对G08先写审计记录再标事务提交的崩溃窗口，仍为原矩阵推断，未在本轮验证或擅自修复。

## 6. 管理增量与边界

验收通过后管理只新增本记录、ROADMAP§2追加一段并§4.5 S7续一句，README仅官方脚本生成；源代码/测试/执行材料不再改动。管理前1979快照、两文档真前像与独立管理增量补丁另封，不把执行方旧补丁冒充管理编辑后保证。最终指纹、管理往返、下一树继承与基线门禁由仓外accepted-source及next-stage回执记载，本记录不嵌补丁自身SHA。

未提交/合并/推送，未创建聊天或子代理，无开发协调锁。未跑E2E/视觉/桌面/打包/性能/真实发布网络任务；不声称OS退出码、UI点击、在途持锁、无限SSE、真实并发或两次读取间竞态。G01/S7/W16与生产放行不在本片关闭范围。
