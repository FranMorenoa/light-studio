---
title: W16 S7 P3 G01 全入口事实复核主对话独立验收
summary: H1-H3独立复验、事实探针与回滚往返通过；审计片收口但G01仍开放，下一片仅模板两写点
status: accepted
date: 2026-11-11
---

# W16 S7 P3 G01 全入口事实复核主对话独立验收

## 1. 结论与范围

本审计片及 R1～R6、F1～F6、H1～H3 文档返修通过主对话独立验收。验收的是当前写面事实、证据分层与追溯材料，不是模板或 CLI 防护实现完成；G01 仍不可整体收口。未重裁 v1 只读政策、Q03、P-A、G09/Q08、Q01 兼容窗口与退场；S7/W16 未完成，生产未放行。

源树：E:/project/code/Photography/w16-s7-p3-g01-write-surface-audit；分支 feat/w16-s7-p3-g01-write-surface-audit；HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。本轮只增加管理验收记录、最小同步交接/ROADMAP、机械索引，不改产品、测试、矩阵或历史交付。

## 2. 独立检查结果

证据根目录：C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-g01-h13-acceptance-20261111-qOyyAk/。下列为主对话实跑，不以执行报告代替。

| 检查 | 观察结果 | 仓外证据 |
| --- | --- | --- |
| 完整门禁 | EXIT 0，212 文件，3099 passed + 1 skipped | pnpm-check-independent.log |
| H 校验器 | EXIT 0，65 条、22 档案、15 写子分支对账 | verify-h13-independent.log |
| 原五项负向及干净对照 | 五项均 EXIT 1，对照 EXIT 0 | verify-probe-*-independent.log |
| 补充整项删除与假模式替换 | 两项均 EXIT 1；假替换保持总数，page 关键字缺失被检出 | probe-removed-whole-independent.log、probe-fake-replacement-independent.log |
| 只读事实探针 | EXIT 0，3 passed | facts-readonly-independent.log |
| 文档门禁 | 复跑 EXIT 0，10 条通过 | docs-check-independent2.log |
| 差异检查 | EXIT 0，无输出 | diff-check-independent.log |
| 执行 E/F 两套回滚 | 真树逆向预检与仓外完整副本逆向/正向重放均 EXIT 0 | rollback-independent-report.json |

文档门禁首跑发生在主对话同时运行完整测试时，扫描到被测试删除的临时 Markdown，因 ENOENT 退出 1；全量结束后串行复跑通过。首跑 docs-check-independent.log 保留，此为主对话验证调度问题，不冒称执行交付或产品首败。

## 3. H1～H3 证据边界

H1：当前源树素材详情/素材库两个域函数对合法 v2、未来版本 99 均返回 version 失败并携带 found/supported；坏 JSON 两函数均抛错，3 例只读探针中已实跑。HTTP 统一 internal/stage=http 仍是入口 catch 的静态代码依据，不冒称新 HTTP 实测。

H2：隔离样本实跑 CLI 会话状态：未来版本默认 EXIT 0、ok:true、writable:false、blockedBy:version；显式可写断言 EXIT 3、readonly。begin、status 与坏 JSON 不混作一个结论。

H3：verify-h13 从当前 args/program/routes/content/link 源码形态提取统计与分支字面量，并按当前矩阵布局核数量、名称关键字及字段；五个原负向与补充假模式替换均被拒。这里认可的是对当前源码形态的静态解析/关键字对账，不是通用 AST 语义证明，亦不声称可识别任意篡改。矩阵精确/相邻映射和事实语义仍依赖代码人工复核。

## 4. 继承与保护面

管理写入前 1940 文件、1173 项（126 modified + 1047 untracked），status 原字节 61302 B，SHA-256 e8d29a7390d449987fb44659686b5ed72e276a96761a7a929a6d88416851f105。对开工快照逐文件 bytes/SHA 核验零缺失、零漂移；上轮差异仅执行允许文档域。final-verification-before-management.log 与 final-verification.json 保留完整明细。

四棵保护树 693 文件 / 6,678,906 B，按相对路径原字符串排序并拼各 SHA 再 SHA 的聚合为 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。content.ts 为 7ab5da3c6816b95d6136996aa58c8468d5056015ff27221194c1cac620236369；package/lock、两历史矩阵均一致。black-gold 仍 quarantined / license unknown / 0 blocks / 0 compositions / 0 fonts。根无开发协调锁，不创建、续期或释放任何此类锁。

## 5. 管理终态与回滚

执行 E/F 补丁分别恢复 F 轮 1940 文件和审计上游 1935 文件，独立完整副本逐文件逆向/重放已通过；原材料不覆盖。管理文档落盘后，E/F 不再作为当前整树可直接使用的回滚保证。

管理终态另封两套互斥选择：仅撤管理的 rollback-management-only.patch；撤完整审计含全部返修及管理的 rollback-audit-with-management.patch。两者从同一管理终态出发，不串用。精确 SHA、bytes、生成时间、真树预检、完整副本逆向/重放与最终源视图存于上述证据根目录 management-rollback-receipt.json，不把自身摘要嵌入本文件。最终接受清单与原字节状态为 accepted-source-manifest.json、accepted-source-status.z。管理定稿后的门禁日志另名 management-*，与执行阶段证据分开。

## 6. 下一最小切片

按既定 v1 只读政策先将 W01/W02 合并为模板写防护一片，仅 template.ts 产品写域；CLI W03/W04 仍待后续独立切片，不需重裁政策。新树 E:/project/code/Photography/w16-s7-p3-template-write-guard，分支 feat/w16-s7-p3-template-write-guard，必须完整继承本轮已接受未提交视图，不能只从 HEAD 开空基线；交接清单逐文件、路径集合、Git 状态与保护锚点均须复核。

保留模板现有校验及同名 no-op；锁内版本门只拦实际写分支。真实合法 v2 当前在锁外 v1-only 读取即被拒，不能靠改读盘器/锁用途开放权限；算法回归如需受控，仅限独立测试局部适配。用户手动新开执行聊天，主对话不自行派生聊天，不实现下片，不提交/合并/推送，不运行 E2E/桌面/视觉/打包/性能/导出发布/生成任务。
