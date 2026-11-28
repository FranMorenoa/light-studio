---
title: W16 S7 P3 作品与合集创建防护主对话独立验收
summary: 创建两路及 R1/R2/R3 独立复验通过，固定回滚与继承边界，转入 G01 全入口事实复核
status: draft
date: 2026-11-10
---

# W16 S7 P3 作品与合集创建防护主对话独立验收

## 1. 结论与范围

2026-11-10，主对话独立验收通过，仅限 G01 作品与合集创建两路 v1 只读防护及 R1/R2/R3 返修。来源树 `E:/project/code/Photography/w16-s7-p3-work-collection-create-guard`，分支 `feat/w16-s7-p3-work-collection-create-guard`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，未提交、合并或推送。

两路 InsideLock 首部复用局部当前版本门，v1 拒绝先于 loader 和业务校验；作品 path 为 project.json，合集为 content/collections.json。真实 v2 创建仍由既有锁层拒绝，算法双层受控不证明真实产品开放创建，不构成 Q03 裁决。G01 整体仍待全面复核，G09/Q08、兼容窗口与退场、P4 与 B-02 继续开放；S7 未整体完成、W16 未终验、生产未放行。

## 2. 独立实跑与现场

| 项目 | 主对话实际结果 |
| --- | --- |
| 六文件定向 | EXIT 0，103 passed。 |
| pnpm check | EXIT 0，212 文件、3099 passed + 1 skipped；类型、lint、依赖边界、格式与单测通过，lint 保留3条继承 warning。 |
| pnpm docs:check / git diff --check | 均 EXIT 0，文档10条规则通过，无空白错误。 |
| 验收开工 | 1934 文件、1167项=126 modified+1041 untracked；status.z 与上轮验收快照逐字节相同；缺失0、变化恰为返修6文件。 |
| 产品与继承 | content.ts SHA 为7ab5da3c6816b95d6136996aa58c8468d5056015ff27221194c1cac620236369；算法/迁移测试/删除守卫及其余继承文件未变；新执行回执13文件全部匹配。 |
| 保护面 | 693 文件 / 6678906 字节，聚合e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9保持；family为quarantined/unknown/0/0/0。 |
| 固定指纹 | package.json、pnpm-lock.yaml、family与两份历史矩阵均与既定全SHA匹配。 |
| 原执行两补丁 | 完整185426字节、返修41265字节；SHA匹配，真实树分别完整逆向预检EXIT 0，仓外分别实际逆向EXIT 0且前像原字节恢复。 |

独立日志与结构化证据目录：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-r123-acceptance-20261110-KcLHtT`。`targeted-independent.log`、`pnpm-check-independent.log`、`docs-check-independent.log`、`diff-check-independent.log`、`baseline-verification.json`、`fixed-assets-check.json`、`rollback-preimage-verification.json`、`independent-rollback-labs.json`记录本次实际结果。一个只读检索命令因PowerShell不支持未引用花括号路径而解析失败，展开为三个明确路径后成功；原故障记录在review-command-first-failure.json，未改盘面。主对话未安装依赖、未改环境、未运行E2E/桌面/视觉/打包/性能/生成任务，未调用子代理。

## 3. R1/R2/R3 复核

R1：新增独立v1项目，members为山径02、cover为真实存在的山径03；类型合法但cover不属于members。真实HTTP必须先拒invalid-state+project.json，锁释放后全树字节、counts不变，.trash/.txn/.gitignore显式不存在。原合法cover与受控cover-not-in-members业务回归保留。守卫23→24；本轮独立六文件103通过。历史13 failed/10 passed→23 passed保持原时点，未重跑旧实现红线。

R2：文件头、注释和文档已分列：真实HTTP只证明信封未返回value.id、counts不增长及盘面不变；双层受控v1锚直接证明idCalls/written/loader零调用；真实门先于newId/onFilesWritten由代码调用链支持。未把HTTP结果扩张为通知事件或ID生成直接观测。

R3：切片前像实际位于 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-guard-exec/preimg/`，返修前像位于同目录 `repair-preimg/`。两组各七文件均逐字节/SHA匹配，返修前像同时匹配主对话上轮1934文件快照；旧错误回执、日志、补丁保留。两份新执行补丁是互斥选择，不能串用。完整补丁仓外实撤后7文件恢复、6新增移除；返修补丁仓外实撤后6文件恢复，README未变也核对原字节。

## 4. 管理收口与当前最终态回滚

管理只新增本记录，最小同步handoff验收/回滚说明、ROADMAP §2/§4.5和README机械索引，产品及测试零改动。最终管理验证与源树清单见同目录 `management-final-verification.json`、`accepted-source-manifest.json`、`accepted-source-status.z`。管理改变文档后，执行回执的finalSourceView仍是执行终态历史快照，不冒称与管理终态相同。

当前最终树回滚材料：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-r123-acceptance-20261110-KcLHtT/accepted-full-rollback.patch` 一次撤完整创建子片及管理收口，回到上游1928文件继承原貌；`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-r123-acceptance-20261110-KcLHtT/management-rollback.patch` 只撤管理收口，回到执行返修最终态，再可按需选择原完整最终补丁或原返修补丁之一。两种当前补丁也为独立选择。先运行git apply --reverse --check；实际原字节恢复证明、SHA/bytes和源视图写入仓外 `management-rollback-receipt.json`。仓内不嵌文档自身SHA，原执行材料不覆盖；不用reset/clean/checkout/restore或HEAD整文件覆盖。

## 5. 下一片与验收边界

下一树 `E:/project/code/Photography/w16-s7-p3-g01-write-surface-audit`，分支 `feat/w16-s7-p3-g01-write-surface-audit`，完整继承当前已验收未提交成果；用户手动开启执行对话。创建后以accepted-source-manifest.json与worktree-bootstrap-verification.json验证路径集、bytes/SHA、status.z、HEAD、分支和无开发协调锁；不复制node_modules及忽略的测试临时产物。

下一片是G01全入口事实复核：把历史24入口与当前真实实现、政策、切片证据逐项对照，并查矩阵外实际写面。另建当前审计矩阵，不改历史兼容矩阵/来源矩阵、产品、测试、权限或冻结契约。不因既有切片全部通过就自动宣布G01关闭；发现开放入口记录代码链、政策归属、所需决策及最小后续片。显式迁移/恢复等有既定例外的操作按其契约分类，不能把所有v1写入一概判为实现缺门，也不能替用户裁Q03/G09/Q08/兼容窗口。

