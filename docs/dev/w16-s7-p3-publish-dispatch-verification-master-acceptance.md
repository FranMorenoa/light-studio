---
title: W16 S7 P3 发布分派事实核对 R1～R4 主对话独立验收
summary: 材料返修独立验收通过；发布定向58、全量3181加1跳过、九负向与两补丁往返通过；当前处于W16收尾，下一片补失败分层与会话锁回归，不裁发布政策
status: accepted
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-publish-dispatch-verification-handoff.md
  - docs/dev/w16-s7-p3-publish-dispatch-verification-matrix.json
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/dev/w16-block-page-style-implementation-plan.md
---

# W16 S7 P3 发布分派事实核对 R1～R4 主对话独立验收

## 1. 结论与固定现场

2026-11-14，主对话独立复验通过本片及 R1～R4 材料返修。接受的是事实核对材料、证据分层和封闭分支集合校验；不是发布行为实现验收，不裁决 PR-01/PR-02，不关闭 G01、S7、W16，不放行生产。

工作树 E:/project/code/Photography/w16-s7-p3-publish-dispatch-verification，分支 feat/w16-s7-p3-publish-dispatch-verification，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0，未提交、未合并、未推送。管理证据目录 C:/Users/fzp/AppData/Local/Temp/w16-publish-dispatch-master-reacceptance-20261114/。

管理落档之前：1966 文件与本轮冻结快照逐 bytes/SHA 无漂移；相对上次验收快照恰六份允许材料变化、README 幂等零改动，无缺失或新增。status 63196 B / 1206 项，SHA eb22e54378b958c93d6c2842c0508bf70077c0d99aec4d4360d5212f54211442，仅表示状态原字节，不代表内容。索引无暂存差异，根无开发协调锁。

## 2. R1～R4 独立核对

- R1：ADR-0078:41 与 data-model §11.3 的已定禁令、尚未定义的默认行为口径、显式发布适用范围分开。PA-03/PA-08、交接两项建议及同步文档不再提前判允许、禁止或豁免；旧口径只在勘误说明中出现。
- R2：publish.ts:227-235 透传 session；skill-cli/lock.ts:114-125 与 project-io/lock.ts:286-291 证明合法自有 session 复用既有锁，回调不创建或释放；普通 process 才创建并释放。Studio state.ts:555 不传 session。Git 在写锁回调之后，不等于自有 session 锁已释放。本轮为代码观察，未新增 session 发布实测。
- R3：TM-01/02/04 使用 v1 项目夹具；TM-03 仅静态渲染/纯状态机，无项目、版本、真实点击。PublishPanel.tsx:86-104 先跑 runCheck('publish')，失败可禁用按钮；合法 v2 UI 可达与联动仍 unknown，不能写成点击后才拒绝。
- R4：新 verify-branch-set.cjs 独立冻结 2 主入口和 21 派生 ID，并与 evidence 分支表交叉核验；不从待测 scope 派生预期。旧 verify-matrix.cjs 保留负责原结构/五轴/引用。它是当前封闭场景集合检查，不是通用 AST 证明或未来代码分支穷举器。

## 3. 本轮独立实跑

| 检查 | 结果 | 管理证据 |
| --- | --- | --- |
| 发布定向三文件 | EXIT 0，58 passed | targeted-publish.log |
| pnpm check | EXIT 0，216 文件、3181 passed + 1 skipped，3 条既有 lint warning | pnpm-check.log |
| 新旧校验器干净对照 | 两者 EXIT 0 | receipts/negative-r1r4-receipt.json |
| 原七项加两项联动负向 | 9/9 拒绝；两联动坏输入旧脚本均 EXIT 0、新脚本均 EXIT 1 | independent-negative.cjs、negative/、receipts/negative-r1r4-receipt.json |
| 九个仓外引用 | 全存在，无缺失 | protection-and-refs.json |
| 官方索引、docs、diff | README 幂等；docs 10/10；diff EXIT 0 | index.log、docs-check.log、diff-check.log |
| 两套补丁 | 真树逆向预检 EXIT 0；独立普通仓逆向还原各自前像、正向七文件逐字节等终态 | independent-rollback-receipt.json |

独立 runner 只将执行方 runner 的输出目录重定向到管理目录，保留其输入变换规则和旧/新校验器路径，未覆盖执行方输入、日志、脚本或回执。两项新增联动分别是同数量假 ID 替换、整项删除并联动统计，不与原七项混认。

本轮未运行新的专项产品写入探针、OS 级 CLI 进程观察、UI 联动、E2E、桌面、视觉、构建打包、性能、真实发布或生成任务。既有 pnpm check 与发布单测在本树真实运行，不称为零产品测试。

## 4. 保护面与回滚

保护四树独立实算 693 文件 / 6678906 B / SHA e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。产品、测试、依赖、旧矩阵、先前材料均与冻结快照相同。

执行 A 补丁 176582 B，SHA af67168c74e8bcfd53de8164dff981b3daaf872466dd4667efbf819283b1672c；执行 B 补丁 220189 B，SHA 38415de96dcea026437310ea8b55897927f915d567932f15867def4db84361fc。A 以管理验收七文件真前像核对，B 以原执行两既有文件真前像及五新增原不存在核对；均不用 HEAD 冒充前像，实际应用仅在仓外普通实验仓，core.autocrlf=false。执行方封存对象保持不动。

本管理增量仅本验收记录、ROADMAP 两处和官方 README 索引，另封独立管理回滚；回执在本轮目录 management-rollback-receipt.json，仓内不回填包含自身的补丁 SHA。

## 5. 路线图位置与估算边界

按当前 ROADMAP §4.3～§4.5，项目已越过内核最小闭环、Studio/真实预览、桌面壳与打包、页面搭建等主功能建设，当前在 W16「板块—页面—风格族」的 S7 全链路验收与兼容/退旧收尾；本片是 S7 内 P3 发布分派事实核对子片，不是整个 S7 或新一轮主功能交付。

W16 S1～S7 共有七个业务阶段，严格整体勾选只有 S1、S4、S6，即 3/7；S0 架构正式化另计已完成，S2 基础验收那一勾不是第二个 S2，不重复计数。S2/S3/S5/S7 均已有工程交付但整体开放，因此不能把 3/7 解释成代码只写了四成，也不能因正在 S7 就说完成 6/7。101 块已执行适配，85 成功、16 结构化拒收；生产 registry 仍 0 blocks / 0 compositions / 0 fonts。

没有统一工时权重或完整剩余排期。按已落地产品能力，主体开发可粗估约四分之五；这只是管理定性估算，不是可审计完成率、剩余工时承诺或生产成熟度。剩余约五分之一集中在高权重收口，不能按波次编号算 15/16 或宣称即将上线。

主要余量：P3 版本分派、迁移/恢复与兼容退场；P4 来源/许可和官方组合、字体/字形闭包；101 项人工视觉与生产准入（含拒收资产处置）；可复现性能与最终集成、安装器/SmartScreen 人工验收；验收后的受控汇流/发布。GitHub 占位、旧组件库 A/B 等历史未勾项另存原归属，不自动扩大当前片范围。旧外部规划路径按迁移约束不自动复用，本次只以当前仓内路线图和契约定位。

## 6. 下一切片与不变边界

下一最小片为「发布入口失败分层与会话锁回归测试」。将已确认但尚无测试的坏盘/非法结构、合法 v2/未来版本首命中层、process 与自有 session 锁生命周期转成仓内可复现回归。只补测试和本片文档，不改产品、不定义允许/禁止发布、不做 UI 自动化或 v2 发布实现；正常 v1 临时夹具成功仅用于既有行为与锁生命周期对照，不构成政策许可。若实跑与材料不符，记录首败并交回主对话，不改产品强行转绿。

新树 E:/project/code/Photography/w16-s7-p3-publish-boundary-regression，分支 feat/w16-s7-p3-publish-boundary-regression，以本轮管理落档后完整已验收文件视图继承；HEAD 仍 ef29e08581c124ae2ff48f40c2bfced289c624a0。建树与依赖隔离核验、基线门禁及完整执行提示词另见本轮 next-stage/ 交接包，未新开聊天或子代理。

PR-01/PR-02 仍是原归属政策差额，后续正式处理；本轮不要求重选旧项目只读方向。G04/E08、Q03、G09/Q08、Q01、P4、B-02 保持各自归属；G01/S7/W16 不关闭，生产不放行。
