---
title: W16 S7 P3 发布边界回归 R1～R3 主对话独立验收
summary: 两新文件15例、原五文件73例与锁矩阵20例独立通过；全量218文件3196通过加1跳过，目录集合负向与两套补丁全视图往返通过；下一片仅修G12任务进度分母
status: accepted
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-publish-boundary-regression-plan.md
  - docs/dev/w16-s7-p3-publish-boundary-regression-evidence.md
  - docs/dev/w16-s7-p3-publish-boundary-regression-handoff.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
---

# W16 S7 P3 发布边界回归 R1～R3 主对话独立验收

## 1. 结论与现场

2026-11-14，主对话独立复验通过本测试片及R1～R3最小返修。接受的是四类盘面发布失败分层与会话锁完成态回归证据，不裁决发布政策、不开放v2发布、不关闭G01/S7/W16、不放行生产。

源树为E:/project/code/Photography/w16-s7-p3-publish-boundary-regression，分支feat/w16-s7-p3-publish-boundary-regression，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。管理证据位于C:/Users/fzp/AppData/Local/Temp/w16-publish-boundary-master-reacceptance-20261114/；本记录之前1973文件与本轮冻结逐bytes/SHA零漂移。相对首轮1973验收视图，实际七文件变化，README幂等未变，不为凑八文件制造变化。

status原字节63658 B、1213项，SHA cd8e775ea7fdc52917350fae2f956c7b79e80743f2f146cee52a4dc4bc397127，与验收快照相同；它仅是状态原字节指纹，不是内容指纹。索引无暂存差异，根无开发协调锁。

## 2. Findings闭环

- R1：两文件snapshot登记稳定POSIX路径的文件SHA与目录哨兵，排除根本身。拒绝例比较新增/变化/删除三表；CLI成功对照只允许dist本身或dist/**新增。原CLI八例、Studio五例业务用例和断言保留，各新增一助手自证，不冒充产品红绿。管理从冻结源码提取助手，仅去类型，在仓外独立复现空目录新增、删除及双向文件/目录类型翻转，两助手均精确检出。管理探针v1因字符串转义语法错误未执行，v2修复后通过，未把脚本自伤算产品失败。
- R2：当前文件头/计划/交接/手记/ROADMAP本片口径限于发布前后锁字节一致、发布后status可写、end后释放；复用分支是静态依据，没有在途采样。历史首稿过强说法只作为勘误记录，不作为当前结论。
- R3：CLI八业务例、Studio五业务例与两助手自证分列；未来版本先拒open后额外publish得not-a-project仅是时序对照。执行历史替代组合66、首轮管理原组合71加锁20、本轮原组合73加锁20分别记录，不倒改历史。

## 3. 管理独立实跑

| 检查 | 结果 | 仓外日志/回执 |
| --- | --- | --- |
| 两新增文件 | EXIT 0，15 passed（业务13加助手2） | new-two.log |
| 原要求五文件，含UI publish-panel | EXIT 0，73 passed | required-five.log |
| lock-matrix另列 | EXIT 0，20 passed | lock-matrix.log |
| pnpm check | EXIT 0，218文件3196 passed加1 skipped；3条既有lint warning | pnpm-check.log |
| 官方索引/docs:check/diff --check | 全EXIT 0，README幂等、10/10规则、无空白错误 | index.log、docs-check.log、diff-check.log |
| 目录集合独立负向 | 两助手空目录增删、双向类型翻转均检出；不是产品写入探针 | directory-repair-probe-receipt.json |
| 依赖隔离 | 48个@psb链接realpath全部在本树 | dependency-revalidation.json |
| A仅撤返修 | 89154 B、7头；真树reverse-check 0；仓外1973逆向/正向全视图逐bytes/SHA无差异 | independent-repair-rollback-receipt.json |
| B撤整片 | 146497 B、8头；真树reverse-check 0；仓外逆向1967、正向1973全视图无差异 | 同上 |

A/B互斥择一，不累计应用。执行方原补丁与首败日志均保留；本管理记录不嵌补丁自身哈希。冻结源SHA：CLI ce088850a46490325abde05e0198fdc9d2828e24dfc9213de790c9e9be91016d；Studio 8e933c2fc0cfa926b53dbb20a1bd267fb46b26ca07f45e6ce2c3aeac4175b4c5。

四棵保护树693文件、6678906 B，聚合e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9未变；产品/既有测试/夹具/旧矩阵/冻结契约/依赖零改动。

## 4. 路线图位置与余量

当前处于W16板块—页面—风格族的S7全链路验收与兼容收尾，当前小片属于P3版本边界补证，不是新一轮主体功能从零开发。阶段1内核和阶段2Studio已完成，阶段3桌面壳及打包基础已落地；W16的编辑器、编译和构建基础已有大量交付。

按主体工程能力粗估约四分之五，仅为管理定性估算，无统一加权分母，不代表上线完成80%，也不能据此推出剩余20%工时。按ROADMAP严格整体勾选，S1～S7为S1/S4/S6三项关闭，即3/7；S0另计，S2基础验收不重复当成S2整体关闭。S2/S3/S5/S7仍开放但不是完全未做。

剩余工作包：新版构建/发布分派及旧升级/恢复/混合版本/兼容退场；来源许可、字体字形、官方组合与人工视觉/生产资产准入；可复现性能与桌面资源/安装器/SmartScreen人工终验；最后受控汇流发布。101项适配执行85成功/16结构化拒收不代表101项已获许可或生产准入；black-gold保持quarantined且registry 0/0/0。

## 5. 下一片：G12任务进度分母修正

当前state.ts:509-510及:548-549仍用v1-only readProject计算任务total，合法v2退化为0；tasks.ts把该total用于queued/precheck及成功时write进度帧。该已登记G12是可在现有契约内修正的任务展示缺陷，不依赖PR-01/02的发布权限裁决。

下一树目标E:/project/code/Photography/w16-s7-p3-task-progress-total，分支feat/w16-s7-p3-task-progress-total。先按完整提示词写计划、冻结首败，再仅修任务进度版本兼容读取并补真实HTTP/SSE回归；不得改变runBuild/runPublish版本门、发布成功/失败分层、锁和写权限。合法v2发布仍应被版本门拒绝；真实v2构建可用性按已有边界验证，不因进度修复放行生产资源。

PR-01/PR-02、G04/E08、Q03、G09/Q08、Q01、P4、B-02及迁移协议其余未决项保持原归属。不把有争议的恢复冲突策略或发布豁免交给执行线程自行定。

## 6. 管理增量与回滚

管理只新增本验收记录，最小同步ROADMAP§2/§4.5并由官方脚本生成README；产品测试冻结源不再改动。管理前1973视图及两文档真前像在管理证据目录；管理三文件补丁另封，真树仅reverse-check、仓外副本实际往返。accepted-source-manifest/status与next-stage继承回执记录最终指纹，不以状态SHA替代内容核验。

无提交/合并/推送、无新聊天/子代理、无开发协调锁。未跑E2E/视觉/桌面/打包/性能/真实发布任务；本轮测试内临时目录与回环服务不等于生产发布。
