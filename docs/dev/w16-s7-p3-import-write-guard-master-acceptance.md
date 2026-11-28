---
title: W16 S7 P3 v1 导入写入口只读防护主对话独立验收
summary: 独立全量门禁与保护面复核通过；按原始日志修正红测计数；仅验收 G01 导入写面并准备作品与合集删除子片
status: draft
date: 2026-11-10
---

# W16 S7 P3 v1 导入写入口只读防护主对话独立验收

## 1. 验收结论与范围

2026-11-10，主对话独立验收通过，仅限 G01 的 POST /api/import/apply 在 v1 下的写入防护。来源树 E:/project/code/Photography/w16-s7-p3-import-write-guard，分支 feat/w16-s7-p3-import-write-guard，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0，全程未提交、合并或推送。

v1 合法请求由新增门拒绝；真实 v2 和未来版本继续由既有产品锁层拒绝。scan 只读保持。受控算法测试只证明在明确替代锁权限条件下真实算法、图片与落盘回归，不证明产品已开放 v2 导入，不构成 Q03 决策。G01 仍有作品/合集创建删除等入口，S7 未整体完成、W16 未终验、生产未放行。

## 2. 独立实跑与继承保护

| 项目 | 主对话本轮实际结果 |
| --- | --- |
| pnpm check | EXIT 0；208 文件，3052 passed + 1 skipped；类型、lint、依赖边界、格式与单测全部通过。 |
| pnpm docs:check | EXIT 0；10 条规则通过。 |
| git diff --check | EXIT 0；无输出。 |
| 原执行回滚补丁逆向预检 | EXIT 0；仅预检，未回滚；该结果发生于管理文档勘误之前。 |
| 验收期开工完整视图 | 1920 文件逐文件 bytes + SHA-256 零漂移；status.z 与验收开工逐字相等，1152 项 = 125 modified + 1027 untracked。 |
| 相对上一已验收基线 | 1914 文件继承零缺失，恰好 6 改 + 6 新；清单与本片实际写域一致。 |
| 四棵保护树 | 693 文件 / 6678906 字节；聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9 不变。 |
| registry | black-gold 保持 quarantined / license unknown / 0 blocks / 0 compositions / 0 fonts。 |
| 固定指纹 | package.json、pnpm-lock.yaml、family.json 与两份历史矩阵均匹配验收值。 |

主对话日志与机器回执保存在 C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-import-acceptance-20261110-ccSbCT：check-independent.log、check-independent-result.json、docs-independent.log、diff-independent.log、rollback-independent.log、docs-protection-rollback-history.json。仅测试子进程设置 CODEBUDDY_SAFE_DELETE_ENABLED=0，未改系统环境。主对话没有安装依赖，没有调用子代理。

## 3. 产品与测试审查

唯一产品变化为 import.ts：新增 readProjectDocument 引入与本文件私有 importWriteGate，在 applyInsideLock 首条调用。门在 assets 索引、外部图片处理、复制、建目录、生成 ID、写盘与 onFilesWritten 前；读盘抛错映射既有 env/io-error，非 v2 或不可解析的文档结果映射 precondition/invalid-state，path 为 project.json。算法、锁用途、权限与其他已验收守卫未改变。

无 mock 的 14 条 HTTP 守卫覆盖拒写、全树文件路径/原字节零副作用、路由与产品锁优先级、坏 project.json、未来版本、锁恢复、同实例同请求升 v2 仍拒和 scan 只读。锁内位置来自调用链，不扩写成竞态实跑；读外部图片、通知与后台补齐不可达属于代码证据。

9 条受控算法测试仅替代 withWriteLock 权限层，合法 v2 文档经过真实门，图片与落盘真实；包含 v1 对照锚。原 8 条导入正向业务覆盖迁入，HTTP state 数量证据改为盘面数量与回调收集器，不能描述为每条断言逐字未改。

build.test.ts 与 media.test.ts 原计划写域外的两处夹具变化已单独比对：关闭 HTTP 导入后原数据准备直接失效，改用真实 renderVariants、writeTextAtomic 与产品锁准备产物，D-094 清单和 15 条读图主体断言保留。仅将其纳入本片必要测试迁移，不扩大产品写域或后续授权。

## 4. 原始日志勘误与管理收尾

原执行 red-second-run.log 的 SHA-256 为 d116bfc0ddad6749f5f55c1916a1e03c7a2aadbdfcf20364d5f294e9e7bb7ef6，真实尾部是 8 failed / 6 passed（14），此前 9/5 是文档误记。8 个失败为正常批次、createWorks false、空批次、全重复、缺索引首导、坏 JSON、未来版本恢复 v1 后、释放自置锁后；均在应拒绝却响应成功处失败。不能把一个用例内未执行到的恢复步骤另算一条，也不能把空批次/重复返回成功扩大为每条已写盘。主对话未切回旧实现重跑红测，原始日志未覆盖。

保留首轮 11 failed / 3 passed、实现后首轮 3 failed / 11 passed、ULID 夹具失败、目录级前置准备失败和 lint/格式首败；最终原执行 14 条守卫、31 条定向、33 文件 312 条与全量结果分别留档。本次主对话独立全量结果来自当前最终树。

管理收尾只更正文档事实、追加本验收记录、同步 ROADMAP §2/§4.5 并机械生成 README；产品与测试未改。执行片写域总数更正为产品 1 + 测试 5 + 文档 5 + README 1 = 12，恰好 6 改 + 6 新。管理后的数量和回滚预检以本仓外 accepted-source-manifest.json 与 management-final-verification.json 为准，避免将管理追加计入执行开工基线。

## 5. 下一切片与决策边界

下一树 E:/project/code/Photography/w16-s7-p3-work-collection-delete-guard，分支 feat/w16-s7-p3-work-collection-delete-guard，完整继承本树最终已验收未提交成果。创建后需核验完整路径集、逐文件 bytes/SHA、status.z、分支与 HEAD，记录 worktree-bootstrap-verification.json；用户手动打开执行对话。

下一片仅关闭作品与合集删除两路 v1 写入，在 content.ts 对应两个 InsideLock 入口调用局部版本门，早于回收区、事务与通知。保留默认锁用途，真实 v2 管理继续按现状拦截；正向回收区算法可放入明确标注的受控权限测试，不冒充真实产品 HTTP 开放。作品/合集创建另片处理，不借机适配 loader、改 schema 或裁决 Q03。页面生命周期五路与保存四类、导入门均保留。

性能脚本 tests/perf/measure.test.ts 的 B-01/B-03 导入测量保持暂停，等 Q03 明确后再确定真实测量口径，本轮不运行不修改，不用受控算法结果作生产性能判断。B-02、G09/Q08、兼容窗口与退场、P4 来源许可及生产准入继续开放。

## 6. 回滚与未执行项

管理前像位于本验收仓外目录 management-preimages；仅撤本轮管理 hunk、删除本验收记录、机械重建 README 可回到交卷视图。原执行回滚补丁需在管理文档变更撤回后再整体预检，不能覆盖继承内容。产品/测试 hunk 可单独过滤预检；所有回滚仅预检，未实际应用。

未运行 E2E、桌面、视觉、构建/打包、性能、字体下载、导出或生成任务；未提交、合并、推送，未创建执行对话或子代理。开发协调锁禁用，产品锁、原子写与事务保护保持。
