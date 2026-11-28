---
title: W16 S7 P3 作品与合集删除防护主对话独立验收
summary: R1/R2/R3 独立复验通过，修正回滚说明并准备创建子片
status: draft
date: 2026-11-10
---

# W16 S7 P3 作品与合集删除防护主对话独立验收

## 1. 结论与范围

2026-11-10，主对话独立验收通过，仅限 G01 的作品与合集删除两路 v1 只读防护及 R1/R2/R3 测试证据返修。来源树 E:/project/code/Photography/w16-s7-p3-work-collection-delete-guard，分支 feat/w16-s7-p3-work-collection-delete-guard，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0，未提交、合并或推送。

v1 两路在锁内当前版本门拒写，path 分别为作品相对路径和 content/collections.json。真实 v2 和未来版本仍被既有产品锁用途上限拒写且不带 path。受控测试不证明产品开放 v2 删除，不构成 Q03 裁决。G01 未全面关闭，S7 未整体完成、W16 未终验、生产未放行。

## 2. 独立实跑

| 项目 | 主对话实际结果 |
| --- | --- |
| 五文件定向 | EXIT 0；89 passed（守卫20、算法13、content-write40、collection-tree11、collection-write5）。 |
| pnpm check | EXIT 0；210 文件、3072 passed + 1 skipped；类型、lint、依赖边界、格式和单测通过。 |
| 两原执行补丁 | 完整补丁169940字节、返修补丁49343字节，SHA均匹配；管理编辑前分别完整逆向预检 EXIT 0。 |
| 返修开工视图 | 1927文件，相对上次验收快照仅六文件变化，零缺失零新增；1160项=126 modified+1034 untracked。 |
| 产品与继承 | content.ts字节未变；回执12项bytes/SHA均匹配，测试后完整视图和status无漂移。 |
| 保护面 | 693文件/6678906字节，聚合e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9保持。 |
| registry与固定指纹 | black-gold为quarantined/unknown/0/0/0；package、lockfile、family与两矩阵匹配。 |

日志目录：C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-delete-r123-acceptance-20261110-sAYW4a。targeted-independent.log、pnpm-check-independent.log、rollback-final-independent.log、rollback-repair-independent.log与rollback-order-independent.json记录实际输出。管理收口后的文档门禁、差异、索引与补丁结果见同目录management-final-verification.json。主对话未安装依赖、未改系统环境、未调用子代理。

## 3. R1/R2 断言复核

R1 已恢复六字段精确回归：补齐withdrawn:false后，真实删除验证单行canonicalJson、键升序、数组顺序、键集合恰为六字段和全部幸存条目完整值。五字段raw透传另立精确用例，不再五或六任选；算法12→13条。

R2 两个独立v1 HTTP场景显式断言拒写前后.trash/.txn/.gitignore均不存在，加全树文件字节比较；预置manifest场景保留。不存在合集由门先拒invalid-state+content/collections.json。真实v2、未来版本与同请求升v2的precondition精确为仅有reason的对象，区分新门带path形状；守卫17→20条。

产品权限、loader、schema、回收区、事务和原子写不变。锁内读取位置来自调用链；坏JSON解析故障真实HTTP已测，OS读盘故障未模拟，通知顺序仅代码依据。计数为3052−13+13+20=3072；本轮未重跑旧实现红线，历史首败保留。

## 4. 回滚勘误与管理收口

原两补丁分别预检通过，但handoff §9和原回执undoOrder误写成先撤返修再撤最终补丁。主对话在仓外副本实测逆向应用返修补丁EXIT 0后，最终补丁逆向预检EXIT 1，六个新增文件块不匹配。原回执和失败证据保留，管理勘误明确两者为互斥选择。

管理仅改handoff回滚说明、新增本记录、ROADMAP §2/§4.5与README机械索引，产品和测试零变化。当前最终树完整回滚：预检后直接逆向应用 C:\Users\fzp\AppData\Local\Temp\w16-s7-p3-delete-r123-acceptance-20261110-sAYW4a\accepted-full-rollback.patch，一次撤本删除切片及管理收口，回到上游1921文件继承原貌。只撤管理用 C:\Users\fzp\AppData\Local\Temp\w16-s7-p3-delete-r123-acceptance-20261110-sAYW4a\management-rollback.patch，回到原执行最终态后再选择原最终补丁或原返修补丁之一；二者不能串用。仓内不嵌文档自身SHA；禁止reset/clean/checkout/restore和HEAD整文件覆盖。

## 5. 下一片与边界

下一树E:/project/code/Photography/w16-s7-p3-work-collection-create-guard，分支feat/w16-s7-p3-work-collection-create-guard，完整继承最终已验收未提交成果；用户手动开启执行对话。创建后以仓外accepted-source-manifest.json和worktree-bootstrap-verification.json核验全路径集、bytes/SHA、status.z、分支、HEAD与无开发协调锁。

下一片只关作品/合集创建两路v1写面。算法依赖v1 loadLayersTolerant，合法v2即使替代锁仍被loader拒绝。不得借正向测试改产品loader/锁用途或裁决Q03。独立受控测试可明确替代锁与loader适配边界：复用真实v1读取结果为layers，磁盘project.json保持合法v2供真实门读取；真实门、业务校验、schema、ID、原子写和通知保持。必须注明两层受控，不声称真实v2创建可达或只替代锁，禁止生产临时降版或mock新门。

G01仍须对照24入口矩阵全面复核；G09/Q08、Q03、兼容窗口与退场、P4、B-02继续开放。未执行E2E、桌面、视觉、打包、性能、字体下载或生成任务。

