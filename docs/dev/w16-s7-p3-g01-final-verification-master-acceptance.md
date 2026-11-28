---
title: W16 S7 P3「G01 全入口写面整改后覆盖复核」主对话独立验收
summary: 覆盖复核含 R1～R4 与 F1 返修独立验收通过；四漏检及十一负向均拒绝、两补丁实际往返、全量216文件3181通过；G01保留发布边界残余，下一片只核对P3发布分派事实
status: accepted
date: 2026-11-13
sources:
  - docs/dev/w16-s7-p3-g01-final-verification-handoff.md
  - docs/dev/w16-s7-p3-g01-final-verification-matrix.json
  - docs/dev/w16-s7-p3-cli-write-guard-master-acceptance.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
---

# W16 S7 P3「G01 全入口写面整改后覆盖复核」主对话独立验收

## 1. 验收结论与固定现场

2026-11-13，主对话对覆盖复核交付、R1～R4 与 F1 最小返修独立复验通过。接受的是当前覆盖对账材料及其可复现检查，不等于 G01、S7、W16 关闭，不等于生产放行。W01～W04 源写缺口已由先前模板、CLI 两片收口；矩阵 S27/C05 的发布边界仍归 P3。

工作树 E:/project/code/Photography/w16-s7-p3-g01-final-verification，分支 feat/w16-s7-p3-g01-final-verification，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0，未提交。独立证据在 C:/Users/fzp/AppData/Local/Temp/w16-g01-f1-master-acceptance-20261113/。此前 R1～R4 主对话复验在 w16-g01-r14-reacceptance-20261113/，二者不混作执行轮历史证据。

## 2. 本轮独立实跑与检查

| 检查 | 本轮结果 | 证据 |
| --- | --- | --- |
| 完整门禁 | EXIT 0，216 文件，3181 passed + 1 skipped；3 条既有 lint warning | pnpm-check.log |
| F1 原十一项负向与干净对照 | 11/11 EXIT 1，对照 EXIT 0，runner EXIT 0 | eleven-probes.log |
| 上轮主对话四份坏输入 | 四份逐一 override，全部 EXIT 1，定位到相应关系、集合或旧统计字段 | four-probes.json |
| 同范围独立补充探针 | 反向索引已知错误行、重复行、缺键，save 空组/重复，page 假 ID，CLI 重复共七项全部 EXIT 1 | additional-probes.json |
| 官方索引幂等 | EXIT 0，README 前后字节指纹一致 | index-check.log、remaining-gates.json |
| 文档与差异 | docs:check 10/10，git diff --check EXIT 0 | docs-check.log、diff-check.log |
| 执行 C/D 两补丁 | 每套真树 reverse --check EXIT 0；独立新草稿仓正向7/7等终态、逆向7/7精确恢复各自前像 | independent-rollback.json |

本轮未运行专项产品写入探针、E2E、桌面、视觉、构建打包、性能、导出发布或生成任务；没有消耗真实额度。pnpm check 的既有单测确实在本树运行，不描述为零产品测试。

## 3. F1 与证据边界

当前仓内覆盖表本来正确，四个坏输入仅在仓外探针中。F1 修正的是校验器范围：从旧矩阵正向映射派生反向索引逐键逐行比对；save 四 kind、页面生命周期五路与 CLI 十五变体在 composite 和 entries 两层核集合；acceptanceRecordsTotal 与真实记录列表长度、文件口径对账。当前新表仍为 e14f687d80b87bf215be23d43c6532f107b28871b944125f80a447344a757c8b。

新校验器 verify-g01-coverage-f1.mjs 的 SHA-256 为 e1007858e8d690fecafb971842b0e12dc7c81f4aa9c7a20dc5cf83deef43d8e5，新 runner probe-g01-f1.mjs 为 acdf4b541b01ce3e44de1f3b6c344a710a14ff11cbbf460dd610c92baf782142；均在 C:/Users/fzp/AppData/Local/Temp/w16-g01-repair-scripts/。旧校验器 719eaff2… 与原七负向材料原样保留。历史交付轮四项内联输出仍标为未封存，未由本轮运行补造。

本验收认可当前源码形态下的静态派生、ID 集合与重复字段一致性检查，结合当前代码人工复核；不将它描述成通用 AST 语义证明或任意篡改识别器。门位行号属于代码观察，既有防护实跑属于十份切片验收记录的历史事实，本轮没有重做这些专项写面探针。65 条四类计数为23/31/9/2；十份验收文件、九份条目直接引用与一份审计引用锚是不同口径；抽查十五ID、七写动作与五锁回调均分列。

## 4. 终态、继承与保护面

管理写入前对1960文件视图逐文件核验：零缺失、零新增，F1相对上次快照仅plan/evidence/handoff/手记/ROADMAP五文件内容变化，其余包括新旧矩阵、README、全部产品与测试均保持。状态62793 B/1200项，SHA-256 e7d8afef30c11a03d2852c4de9341b40925dfcb2335fdc84d37d9c7b4e36df83。完整快照及七前像已另存本轮证据目录。

四棵保护树693文件/6,678,906 B，按相对路径原字符串排序后拼接各文件SHA再SHA的聚合为 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。旧审计矩阵 c3c9cb360279ef37c6b0c4fecefeb8e9a8a8cf65771cb26ea2f16a5250cf9bba 保持。依赖清单、历史矩阵、产品和测试均通过完整视图核验；black-gold维持quarantined与0 blocks/0 compositions/0 fonts。根无开发协调锁。

## 5. 回滚与管理增量

执行C仅撤F1补丁56073 B/SHA dc85a3b2d1d874e24b30ebf414b02896426786aa986608fcd1bd0d0b09675956；D撤整片v2补丁160836 B/SHA 696a6cc44d9577e4893a55ed91fc3b85b70fd195e23192b4f1b7851f7774a7a8。本轮独立仓外往返已通过。原A/B/C/D均保留为对应时点有效历史材料，不串用。

主对话仅新增本验收记录、ROADMAP §2/§4两处最小同步与官方README索引；不改执行五文档、校验器或产品。管理写入后执行C/D不再充当当前整树直接回滚保证，管理终态另封 rollback-management-only.patch 与 rollback-coverage-with-management.patch 两套互斥选择，真实bytes/SHA/时间/输入输出视图及真树预检和仓外实际往返结果见本轮证据目录 management-rollback-receipt.json。仓内不回填包含自身的补丁SHA。接受清单与状态原字节另存 accepted-source-manifest.json、accepted-source-status.z。

管理落档首跑索引与文档门禁因本验收记录的三处 sources 误用文档相对路径而失败；该字段按仓库根解析，已统一改为仓库根相对路径，保留 management-index.log 与 management-docs.log。此为主对话新增记录的问题，不计为执行方 F1 缺陷；修正后的独立复跑见 management-gates-final.json。

## 6. 残余归属与下一切片

G01 写面覆盖材料验收闭合，G01 最终关闭仍保留 S27/C05 的 P-A 发布边界残余。Q03、G09/Q08、Q01、P4、B-02 与旧unknown边界各归原事项；不删除旧资源、不开放v2写权限、不重裁既定v1只读政策。S7总项不勾选，W16不终验，生产不放行。

下一最小切片为 P3「发布分派边界事实核对」，只围绕S27/C05把ADR-0078/D-227、冻结契约、Studio/CLI发布分派和现存测试逐点对账，区分默认入口、显式用户操作、源文件与产物/Git/锁副作用。先确认已有权威究竟已定到哪里，再列出确需后续决策的最小差额，不在本片修改发布行为或预设豁免；不重复65条全入口审计。既定政策已明确的内容不得重新要求用户选择。

下一树 E:/project/code/Photography/w16-s7-p3-publish-dispatch-verification，分支 feat/w16-s7-p3-publish-dispatch-verification，从本轮已验收终态完整继承全部未提交成果，HEAD仍为ef29e08581c124ae2ff48f40c2bfced289c624a0。基线交接清单、工作树和依赖安装核验另见本轮仓外交接包。用户手动新开执行对话；主对话不新建聊天或子代理，不提交/合并/推送。

