---
title: 文档地图
summary: docs/ 的唯一导航入口；按各篇 frontmatter 生成，不要手改
status: living
---

# 文档地图

> 本文件由 `node scripts/check-agent-docs.mjs --write-index` 生成，`pnpm docs:check` 会逐行比对防漂移。
> 要改地图，先改对应篇目的 frontmatter `title` / `summary`，再重新生成；手改必然与内容脱节。
> 收录范围是 `docs/**/*.md`（本文件除外）；没有 frontmatter 的篇目取文内一级标题。

## 根目录

- [摄影建站工具 · 项目架构设计（Living Doc）](ARCHITECTURE.md)
- [路线图（唯一状态入口）](ROADMAP.md) —— 这个项目现在在哪、还缺什么、下一步做什么；供任何 AI 会话在五分钟内接手

## 规格（specs/）

- [构建产物与指纹](specs/build-output.md) —— dist 结构、manifest 字段、指纹算法、过期判断、预览与发布（G-08）
- [分级检查规则](specs/checks.md) —— 保存 / 关系 / 源码 / 发布四级检查的规则清单（G-04）；每条规则固定五栏并绑定 code、不变量与失效 scope
- [数据模型](specs/data-model.md) —— 摄影建站工具的实体、字段、不变量与 open questions（G-01）
- [诊断 code 表](specs/diagnostics.md) —— 诊断 code、severity、参数名与目标的唯一权威表（G-03）；规则只输出 code + params，任何面向用户的句子都在 packages/i18n
- [性能预算](specs/performance.md) —— G-12 性能预算：导入 50 张图、单图派生、内存峰值、预览首屏四个可测上限，含基准机口径、超预算判定与反例
- [用户项目目录契约](specs/project-layout.md) —— 用户摄影项目目录的形状、字段落位、迁移与路径安全（G-02）
- [规格索引](specs/README.md) —— 准备物 G-01～G-12 的索引、依赖顺序、字段归属与已关闭的待确认项
- [Skill 命令规范](specs/skill-commands.md) —— psb 命令面、参数校验、退出码、stdout 机器接口与 M09-R03 只读锁语义（G-06）
- [模板契约](specs/template-contract.md) —— 模板的身份、目录、插槽、令牌、图片与链接规则，以及换版式不丢内容的兼容性校验（G-05）

## 架构（architecture/）

- [13 个包的接口与依赖](architecture/packages.md) —— 13 个包各自拥有什么、不拥有什么、导出什么符号、依赖谁，以及包边界的允许/禁止边与契约测试点（G-07）；第 13 包 i18n 由 ADR-0004 恢复
- [Studio 本机 HTTP 接口（阶段 2 第一波）](architecture/studio-http.md)

## 决策记录（adr/）

- [ADR-0001 诊断 code 集合与 template 段](adr/0001-diagnostic-code-set-and-template-segment.md) —— 裁决并行起草产出的两套 code 表；新增 template 段 15 条；模板检查并入 CHK-10 而不新增规则
- [ADR-0002 冻结前七条拍板：发布阻塞语义、第五个 scope、模板脚本沙箱](adr/0002-release-blocking-scope-assets-and-template-sandbox.md) —— 把 G-03/G-04/G-05 最后 7 条待确认的结论固化为跨文件决策，并把三份规格从草案转为冻结
- [ADR-0003 项目锁记录追加三个可选字段](adr/0003-lock-record-optional-fields.md) —— 在不改必填四字段的前提下，给 .lock 加 mode / sessionId / task，让 Studio 能区分「AI 正在改」与「上次崩溃」
- [ADR-0004 恢复 packages/i18n 为第 13 个包](adr/0004-restore-i18n-package.md) —— 六份冻结规格有 5 处引用 packages/i18n，但 D-014 只列了 12 个包；补回该包，包数由 12 改 13
- [ADR-0005 命令面：五条业务命令 + 一组会话命令，资产导入归 init](adr/0005-command-surface-and-asset-import.md) —— 把「skill-cli 只做三个命令」读作阶段 1 落地范围而非命令面上限，并确定资产导入由 psb init --assets 承担
- [ADR-0006 模板文案与 i18n 包的关系：数据层约定，不新增依赖边](adr/0006-template-text-vs-i18n-package.md) —— 说清 template-contract §9「模板只用 i18n 预置键」是数据层约定，不是 packages/templates → packages/i18n 的包依赖
- [ADR-0007 冻结件上的阶段性验收：允许在指定状态槽追加状态行，不改正文](adr/0007-frozen-docs-stage-gate-status.md) —— 说清 toolchain §14「阶段 0 建仓后逐条打勾」与「冻结文件不得就地改」如何共存；结论是只允许往 §14 追加带日期的验收状态行，六条正文与 §4 版本表都不动
- [ADR-0008 project-io 的外部能力改为注入：哈希原语与持锁上下文由调用方传入](adr/0008-project-io-capability-injection.md) —— 冻结的 build-output.md §4.3 与 packages.md §5.2 让 project-io 自己调哈希、自己写 appVersion，与 F9 / T8 / G5 直接冲突；结论是把这两个外部能力改成函数参数注入，字节拼接口径仍只在 project-io 一份
- [ADR-0009 阶段 1 六工作树汇流：十四处待拍板的裁定](adr/0009-stage-1-integration-decisions.md) —— 六个并行分支各自把越界处写成待拍板项；本轮把纯技术项按「长期最优」一次裁定成 D-045～D-058，并同步五处冻结正文（派生档位、令牌计数、诊断参数命名、模板地址诊断 code、门禁盲区）与两处契约缺口的下次修订时间点
- [ADR-0010 地址保留字：12 词按契约冻结，落点收进 core-schema，且不允许任何调用方或用户覆盖](adr/0010-reserved-address-home-and-lock.md) —— D-054 留下的两问本轮拍板（清单按已冻结的 12 词、不支持自定义）；核实实况时又发现清单根本不在契约指定的 core-schema/src/address-reserved.ts，而是写在 checks 里另一组 12 词，并留着 reservedAddresses 覆盖口子。本 ADR 定下落点与不可覆盖，代码在 P1 批内收口
- [开发期解析只用 @psb/source 一条条件](adr/0011-dev-time-source-resolution.md) —— P1 要做跨包引用，但阶段 1 没有 dist；ADR-0009 §3.8 的「tsc 与 vitest 仍解析 dist」不成立，改为 tsc 根 program / vitest / eslint 三处共用 @psb/source 条件，dist 只服务发布与产物
- [ADR-0012 第二批：把冻结正文对齐已经拍板的 D-051 / D-052 / D-055 / D-059](adr/0012-frozen-body-sync-p1.md) —— P1 回填跨包形状时撞到六处「冻结正文与已拍决定或实现不一致」；逐处订正正文而不是让代码将就——Result 不进 core-schema、checkAddressFormat 返回 boolean、LockInfo 归 core-schema、DIAGNOSTIC_CODES 是 spec 行、夹具层目录入表、保留字举例改为路由词
- [ADR-0013 模板 CSS 静态扫描需要 postcss：补进内核依赖白名单](adr/0013-postcss-in-whitelist.md) —— packages.md §5.5 把 postcss 写进 templates 的依赖，但 toolchain.md §4.2 的运行时白名单只有 zod / yaml / sharp / execa；templates 树第一步就会撞上「不加白名单外依赖」。本轮把 postcss@8.5.30 补进白名单（仅 templates 可用、只 parse 不装插件）
- [ADR-0014 冻结 G-12 性能预算](adr/0014-performance-budget-freeze.md) —— G-12 是准备清单里唯一没写的契约，而 template-contract §11 第 12 条已经引用「性能预算」——一个被引用的空指针。本 ADR 冻结 docs/specs/performance.md：四个可测上限（导入 50 张 ≤90s、单图派生 ≤2s、内存峰值 ≤1GB、预览首屏 ≤1.5s）+ 测量口径 + 110% 判定阈值
- [ADR-0015 P2 `templates` 收口：内置预设归属、zod 依赖与 warning 通道](adr/0015-templates-contract-closure.md) —— P2 工作树交上来三处契约没说清/两处正文不一致。本 ADR 一次裁定：内置预设根与归属（D-064）、`templates` 直接依赖 zod@4.6.7（D-065）、warning 级发现不走 `Result` 而走 `scanStyles`（D-066）
- [ADR-0016 P3 `compose` / `site-runtime` 开工前的契约收口](adr/0016-render-chain-contract-closure.md) —— P3 渲染链（L6 `compose` + L7 `site-runtime`）开工前的只读调研查出：十处冻结正文互斥或漏写、四个共享形状全仓没有定义、两条依赖边与门禁不一致、`site-runtime` 用 React 与工具链禁令冲突、构建期拿 manifest 摘要的顺序没有定。本 ADR 一次裁定：D-067 正文十处订正、D-068 `basePath` 字段化、D-069 撤下与旧地址页的语义与数据来源、D-070 十一个共享形状归 `core-schema`、D-071 依赖边（`compose`→`media`、两包→`i18n`）、D-072 `site-runtime` 的 React 例外、D-073 构建期两阶段与 `manifestDigest` 口径
- [ADR-0017 P3 渲染链工作树交付的契约裁定](adr/0017-render-chain-integration.md) —— P3 工作树（`feat/d-render-chain`，9 提交 / 57 文件 / 690 用例）交付后手记列了 A-01～A-24 二十四个待裁点。本 ADR 逐条裁定并区分三类：契约正文与已实现行为互斥（D-074 `compose` 不接模板束、D-075 `SlotAssignment` 归 `site-runtime`、D-076 补四个诊断 code、D-077 沙箱定 `node:vm`、D-083 四处正文订正）；数据与签名不完整（D-078 目录计数、D-079 `usedBy` 口径、D-080 导航投影、D-081 `toolVersion` 注入）；测试与文案纪律（D-082 条数由契约表推导）。契约优先、不为实现方便改契约，唯 A-10 渲染数据契约留待 P4 前单独定。
- [ADR-0018 渲染器数据面定为 ComposedPage 全量 JSON](adr/0018-renderer-data-surface.md) —— A-10（`renderer.mjs` 的 `render(data)` 到底能看到什么）在 ADR-0017 里被留成待拍板。站长拍板取**全量**：渲染器拿到的是 `ComposedPage` 的完整 JSON 快照，而不是受限摘要视图；理由是模板更自由，且 `ComposedPage` 已是 `core-schema` 的公共形状，再定义第二套「渲染视图」必然与它漂移。约束维持 JSON-only、只读、深拷贝、不进宿主对象；字段随 `ComposedPage` 走，删改字段要升 `contractVersion`。
- [ADR-0019 P4 skill-cli 工作树交付的契约裁定](adr/0019-skill-cli-integration.md) —— P4 工作树（`feat/e-skill-cli`，6 提交 / 32 文件 / 779 用例）交付后手记列了 E-01～E-24 二十四个待裁点。本 ADR 逐条裁定并归成四类：实现与冻结正文互斥（D-085 首页豁免 CHK-01、D-086 skill-cli 零第三方依赖、D-087 公开面用自有类型、D-093 YAML frontmatter 归 `project-io`、D-098 `locked` 载荷可空并带 `lockReadable`、D-099 产物图片路径规范化）；归属转移（D-088 结论装配归 `skill-cli`、D-089 规则时机进 `checks`、D-090 `inputs` 口径、D-091 产物事实由读盘层注入）；契约未写处的补全（D-092 `force-unlock` 回显口径、D-094 `assetFiles` 未接、D-095 未声明语言走诊断、D-096 打包与验收脚本排阶段 2、D-097 `build-index.json` 字段）。契约优先，只有「实现证明契约自相矛盾」才订正正文。
- [ADR-0020：阶段 1 收尾——典型/坏样本夹具、G-12 测量脚本与三处正文订正](adr/0020-stage-1-closeout-fixtures-and-perf.md)
- [ADR-0021：阶段 2 第一波——三树汇流裁定与预览链路](adr/0021-studio-wave-one-integration.md)
- [ADR-0022：阶段 2 第二波——导入与作品编辑两树汇流](adr/0022-studio-wave-two-integration.md)
- [ADR-0023：坏内容文件容错——总览不因一个坏文件挂掉](adr/0023-tolerant-state-reads.md)
- [ADR-0024：Studio 界面双语文案——一次定语言、读时转发、两表同构](adr/0024-studio-ui-i18n.md)
- [ADR-0025：素材派生图在导入时生成——`assets/public` 落盘、构建读盘装配](adr/0025-asset-variants-at-import.md)
- [ADR-0026：Wave 4 单树——素材库、组照、合集树与页面编辑的判断记录](adr/0026-wave4-studio.md)
- [ADR-0027：Wave 5 单树——发布链路、模板换版、页面模块编排与 e2e 扩容的判断记录](adr/0027-wave5-publish.md)
- [ADR-0028：阶段 3 起步——Electron 薄壳 v0 的判断记录](adr/0028-desktop-shell-v0.md)
- [ADR-0029：桌面打包与生产模式（Windows 安装包）](adr/0029-desktop-packaging.md)
- [ADR-0030：Windows 签名与自动更新的决策草案](adr/0030-desktop-signing-and-update-proposal.md)
- [ADR-0031：阶段 2 深度三项——排除产物、用户模板与模块字段编辑](adr/0031-stage2-depth-closure.md)
- [ADR-0032：Skill 命令面 5 条扩到 15 条——结构写走命令，文字仍走文件](adr/0032-skill-command-surface.md)
- [ADR-0033：init 默认把 16 份说明书写进项目（`--no-skill` 可关）](adr/0033-skill-bundle-in-project.md)
- [ADR-0034：收工兜底提交——`session end` 在释放锁前补一笔](adr/0034-session-end-fallback-commit.md)
- [ADR-0035：模板是可改的项目文件，升级只覆盖没被改过的](adr/0035-template-editable-upgrade.md)
- [ADR-0036：说明书的出厂形态——生成成代码，构建期校验摘要](adr/0036-skill-bundle-packaging-form.md)
- [ADR-0037：命令面 5 → 18——内容读、结构写、撤下取回与打包导出](adr/0037-command-surface-5-to-18.md)
- [ADR-0038：删除语义与回收区——可恢复删除、旧链接落点与界面告知](adr/0038-delete-semantics-and-trash.md)
- [ADR-0039：交卷清单由提交时对着真实改动算](adr/0039-delivery-manifest-from-git.md)
- [ADR-0040：说明书版本清单统一到 `.agents/_shared/`——唯一真源，仓库与用户项目同口径](adr/0040-skill-manifest-single-path.md)
- [ADR-0041：删除可恢复收尾授权——撤下落点页、作品/合集撤下字段与界面删除接线](adr/0041-withdrawn-landing-and-entity-fields.md)
- [ADR-0042：补授 project-layout.md 的 .trash/ 目录定义](adr/0042-project-layout-trash-backfill.md)
- [ADR-0043：Studio 页面删除路由——契约先行授权与路由形状](adr/0043-studio-page-delete-route.md)
- [ADR-0044：首页禁止删除与删除载荷契约收编](adr/0044-home-delete-guard-and-payload-contract.md)
- [ADR-0045：补授 checks.md 的状态句勘误](adr/0045-checks-status-sentence-erratum-backfill.md)
- [ADR-0046：补授 testing.md 的状态句勘误](adr/0046-testing-status-sentence-erratum-backfill.md)
- [ADR-0047：Studio 视觉回归层——范围、基线与门禁](adr/0047-studio-visual-regression-layer.md)
- [ADR-0048：`prevManifest` 接线——`skill-cli` 构建链读上一版产物清单，使 `moved-alias` 旧地址页按既有契约生效](adr/0048-prevmanifest-wiring-moved-alias.md)
- [ADR-0049：测试端口段按工作树错开——主检出保留 4321/4322，链接工作树确定性派生进保留段](adr/0049-worktree-port-segments.md)
- [ADR-0050：Studio「导出 zip」按钮——`POST /api/export` 同步直回，复用 `runExport` 落 `<project>/exports/`](adr/0050-studio-export-zip.md)
- [ADR-0051：`skill-commands.md` §2.1 落地阶段列勘误——13 条内容与结构命令「待实现」改「阶段 2」](adr/0051-skill-commands-implementation-labels-erratum.md)
- [ADR-0052：M04-R05「曾公开一图组照」发布级升级——按 D-038 既有设计在 validation 装配层实现，不新增 code](adr/0052-publish-level-series-single-member.md)
- [ADR-0053：`psb check --level publish` / `psb verify` 呈现发布级升级——值契约增 `wouldBlock[]`（只增字段）](adr/0053-check-publish-level-would-block.md)
- [ADR-0054：`publish-record.json` 的 `blocking[]` 增 `origin` 字段——区分「用户排除」与「规则升级排除」](adr/0054-publish-record-blocking-origin.md)
- [ADR-0055：ADR-0053 勘误——显式 `--level publish` 展开为完整检查（`--level` 语义的唯一改动点）](adr/0055-publish-level-full-check-erratum.md)
- [ADR-0056：页面生命周期四条路由——创建 / 复制 / 结构 / 地址与删除的子页守卫（D-195）](adr/0056-page-lifecycle-routes.md)
- [ADR-0057：`/api/state` 投影扩展——`PageSummary.parentId`、`WorkSummary.coverAssetId` 与 `inNavigation` 改按导航派生（D-196）](adr/0057-state-projection-page-builder.md)
- [ADR-0058：页面 `body` 在 Studio 界面退场——服务器特权保留（D-197）](adr/0058-page-body-retires-from-studio.md)
- [ADR-0059：保存后预览策略——过期自动构建一次、预览只反映构建产物（D-198）](adr/0059-preview-after-save-policy.md)
- [ADR-0060：检查更新走「手动提示」——只读清单，不下载不执行](adr/0060-check-update-manual-prompt.md)

## 开发与发布（dev/）

- [B2 任务书：站点模板内容（黑金单方向，产品级重建）](dev/b2-templates-brief.md)
- [Cimaise 摄影模板移植任务书](dev/cimaise-template-migration-brief.md) —— 在不复制 Cimaise 服务端运行时的前提下，把其成熟的摄影展示版式重建为本项目可验证、可换版、可静态发布的模板
- [收口批任务书：Studio「导出 zip」按钮（ADR-0050）+ M04-R05 发布级升级（ADR-0052）](dev/closeout-brief.md)
- [托管出口指引（四类出口）](dev/hosting-exits.md) —— 面向站长的部署出口指南——zip 手动上传、对象存储、托管平台、自托管四条路各写「前置条件 → 步骤 → 常见坑」，全部从 build-output.md 的产物事实出发，不发明未实现的开关
- [夜间推进简报（Wave 3）](dev/overnight-brief.md)
- [并行工作树](dev/parallel-worktrees.md) —— 什么时候值得拆工作树、目录与分支怎么命名、每个树的硬边界、一轮结束必须写什么、主会话怎么汇流并删树
- [发布验收单（桌面安装包）](dev/release-acceptance.md) —— 桌面安装包的自动化验收证据与人工待办清单——版本化产物、清单哈希、冒烟、静默安装/卸载；SmartScreen、托盘菜单、系统通知等只能人工确认的项不写 PASS
- [发布流程](dev/release.md) —— 主干与合并动作、changesets fixed 的六步发版、热修、回滚、0.x 版本号语义、release note 面向用户的写法，以及桌面安装包的版本化输出与产物清单
- [阶段 2 第一波：Studio 壳、预览与 ui-kit 的并行方案](dev/studio-wave-plan.md) —— 第一波切成「ui-kit 外观层 / Studio 本地服务 / Studio 界面壳」三棵树并行，外加一个必须先落地的共享脚手架提交与一个汇流后的预览串行片；给出写范围、依赖、合并顺序、门禁与不可并行的理由
- [测试策略（G-09）](dev/testing.md) —— 摄影建站工具的测试分层、三样本项目、写死的 e2e 清单、过期与事务的注入式验证、Windows 专项、只读模式与快测时限预算
- [工具链与版本锁定（G-10）](dev/toolchain.md) —— 这家仓库用哪个运行时、哪个包管理器、每个关键依赖锁在哪个版本、为什么锁在这里，以及什么条件下才允许升
- [视觉还原规划清单（定稿）](dev/visual-restoration-plan.md)
- [Wave 1 任务书：B1 Studio 视觉还原](dev/visual-wave1-brief.md)
- [Wave 10 任务书：发布工程化与人工验收收口](dev/wave10-brief.md)
- [波次 3 任务书：Wave 11 收官 + 部署出口 S1 + B5 复核 + B2 五缺口销项](dev/wave11-deploy-brief.md) —— 单树收尾批——卸载器删除用户数据、清 mock 与 G-12 勾选框、托管指引文档、易漏规则复核，并销项 B2 留下的五个运行时/数据面缺口
- [波次 12 任务书：页面搭建（产品主功能）](dev/wave12-page-building-brief.md) —— 把「页面搭建」立成产品主功能——页面生命周期、导航、模块组装、三类取材器、保存预览闭环、多语言填充与页面结构编辑，分 12-A 收口与 12-B 深化两期
- [Wave 13 · 收官批任务书：窄屏降抽屉 + 检查更新（手动提示）+ 两枚小项](dev/wave13-finish-brief.md)
- [Wave 4 单树任务书：素材库、组照、合集树、页面编辑](dev/wave4-brief.md)
- [Wave 4 两棵树的任务书（素材与组照 / 合集与页面）](dev/wave4-prompts.md)
- [Wave 5 单树任务书：发布链路、模板换版、页面模块编排、e2e 扩容](dev/wave5-brief.md)
- [Wave 6 任务书：Electron 薄壳（v0）](dev/wave6-brief.md)
- [Wave 7 任务书：打包与生产模式（可安装的桌面应用）](dev/wave7-brief.md)
- [Wave 8 任务书：桌面壳收口（安装器实跑 / 壳 e2e / 托盘与通知）](dev/wave8-brief.md)
- [Wave 9 任务书：阶段 2 深度三项（排除产物 / 用户模板 / 模块字段编辑）](dev/wave9-brief.md)

## 贡献与评审（contributing/）

- [CLA 签署台账](contributing/cla-signees.md) —— 外部贡献者签署 CLA 的追加式记录；现阶段由站长在合并时登记，未来切换自动签署工具后冻结本表
- [提交信息规范](contributing/commits.md) —— 本仓提交信息的写法：英文关键字加中文摘要、一条提交只做一件事、正文三段、BREAKING CHANGE 的触发条件、不提交生成物。
- [评审](contributing/review.md) —— 本仓评审的顺序、阻塞项、时限期望、作者自检清单与分歧处理方式。
- [代码风格](contributing/style.md) —— 本仓的 TypeScript 与命名约定：strict 与索引检查、kebab-case 文件命名、Result 失败模型、注释只写为什么、规则层只输出 code、禁 any 与文件规模建议。

## 工作记录（records/）

- [阶段 0 门禁补完：文档门禁 3/4/6 与 F5/F8](records/2026-10-17-gates-infra.md) —— 2026-10-17 把阶段 0 留下的八条门禁补满：文档门禁实现 frontmatter sources、README 地图生成与编号连续性；包边界门禁补 F5 分层矩阵与 F8 型别造假检测；两条门禁各带能在 CI 里证明会失败的负例；文末登记三处待拍板（只登记、未执行）
- [A 树工作手记 —— ui-kit 契约桩 → 真实实现（阶段 2 第一波，2026-10-18）](records/2026-10-18-A-ui-kit-工作树手记.md)
- [2026-10-18 A 树工作手记（阶段 1 第二批 P1「收口」）](records/2026-10-18-A-工作树手记.md)
- [2026-10-18 B 树工作树手记（Studio 本机服务第一波）](records/2026-10-18-B-工作树手记.md) —— B 树在 feat/b-studio-server 上实现 127.0.0.1 的 Studio HTTP+SSE 服务；记录依赖接线的边界偏离、六处解释性口径、与 C 树对接的载荷细节与四个待拍板项
- [2026-10-18 C 树工作手记（阶段 1 第二批 P2「`templates` 契约级实现」）](records/2026-10-18-C-工作树手记.md)
- [2026-10-18 C2 工作树手记（阶段 2 第一波：Studio 界面壳）](records/2026-10-18-C2-工作树手记.md)
- [2026-10-18 D 工作树手记（渲染链：compose + site-runtime）](records/2026-10-18-D-工作树手记.md)
- [2026-10-18 E 工作树手记（P4 skill-cli：命令面、构建编排、D-084）](records/2026-10-18-E-工作树手记.md)
- [i18n / ui-tokens 数据层落地与六项待拍板](records/2026-10-18-i18n-ui-tokens-待拍板.md) —— 工作树 B 把 @psb/i18n 文案骨架与 @psb/ui-tokens 令牌包写完后，pnpm check 只剩依赖门禁对包内相对导入的误伤；本记录留事实、证据与六件等拍板的事，未改任何冻结件
- [夜间推进记录：Wave 3（studio-w3-overnight）](records/2026-10-18-night-run.md)
- [夜间推进日志（2026-10-18 → 2026-10-19）](records/2026-10-18-overnight-log.md)
- [夜间推进晨报（2026-10-18 夜 → 2026-10-19 晨）· 终版](records/2026-10-18-overnight-report.md)
- [G-12 性能基线（第一条记录）](records/2026-10-18-perf-baseline.md)
- [阶段 0 仓骨架落地](records/2026-10-18-stage-0.md) —— 2026-10-18 建的基座：15 个工作区空壳、根配置、两条门禁与其负例自测、单个 ci.yml、changesets；含与冻结件的四处偏差与验收输出
- [Wave 2 A 树（素材导入）工作树手记](records/2026-10-18-w2-A-工作树手记.md) —— feat/w2-a-import 上「素材导入」闭环的做到哪、实现取舍、验收结果与待拍板项（载荷形状以冻结路由表为准、avif 进不了 Asset 数据模型、messages 未加 en 段等）
- [2026-10-18 W2 B 树工作树手记（作品编辑）](records/2026-10-18-w2-B-工作树手记.md) —— W2-B 树在 feat/w2-b-work-editor 上交付「作品列表 → 编辑页 → 保存（.lock）→ 回读」全链路；记录 .tsx 测试门禁的三处配置增量、与 studio-http.md §3 的载荷口径偏差、JSX 在 tests 下不可用的替代写法，与四个待拍板项
- [2026-10-18 并行工作树：合流规则与「一轮结束写手记」定成硬规则](records/2026-10-18-worktree-handoff-rule.md) —— 六工作树合入 main 的当天，把「并行树怎么拆、边界在哪、一轮结束必须写什么、主会话怎么汇流」写成 docs/dev/parallel-worktrees.md，并在 AGENTS.md 增 §8 定为硬规则；同时把 D-042 的「不用合并节点」补上本地多树汇流例外
- [2026-10-18 阶段 1 六工作树并行与汇流](records/2026-10-18-worktree-integration.md) —— 六个工作树并行做出八个包的实现，汇流到 feat/stage-0-baseline；记下各树产出、合并顺序、冲突解法、29 条越界项的收口口径与验证数字
- [Wave 4 工作树日志（2026-10-19，feat/w4-solo）](records/2026-10-19-w4-log.md)
- [Wave 4 收尾报告（2026-10-19）](records/2026-10-19-w4-report.md)
- [Wave 5 工作树日志（E 树：studio-w5-publish）](records/2026-10-19-w5-log.md)
- [Wave 5 单树交付报告（E 树：studio-w5-publish → 主会话）](records/2026-10-19-w5-report.md)
- [Wave 6 工作树日志（A 树：w6-a-desktop）](records/2026-10-19-w6-log.md)
- [Wave 6 单树交付报告（A 树：w6-a-desktop → 主会话）](records/2026-10-19-w6-report.md)
- [Wave 7 工作树日志（A 树：w7-a-package）](records/2026-10-19-w7-log.md)
- [Wave 7 收尾报告：Windows 安装包与生产模式](records/2026-10-19-w7-report.md)
- [缺口盘点：产品观感与排期盲区（2026-10-20）](records/2026-10-20-gap-review.md)
- [skill-cli 规划清单（2026-10-20 八题探讨合并稿）](records/2026-10-20-skill-cli-规划清单.md)
- [Wave 10 日志：发布工程化与人工验收收口](records/2026-10-20-w10-log.md)
- [Wave 10 报告：发布工程化与人工验收收口](records/2026-10-20-w10-report.md)
- [Wave 8 S1 安装器实跑与首启记录](records/2026-10-20-w8-install-log.md)
- [Wave 8 工作日志（desktop-finish-A）](records/2026-10-20-w8-log.md)
- [Wave 8 收尾报告：桌面壳收口（安装器 / e2e / 托盘与通知）](records/2026-10-20-w8-report.md)
- [Wave 9 工作日志（studio-w9-depth）](records/2026-10-20-w9-log.md)
- [Wave 9 收尾报告：阶段 2 深度三项（排除产物 / 用户模板 / 模块字段编辑）](records/2026-10-20-w9-report.md)
- [skill-cli 夜间工作手记（2026-10-21）](records/2026-10-21-skill-cli-夜间工作手记.md)
- [skill-cli 夜间分支汇流记录（2026-10-21）](records/2026-10-21-skill-cli-汇流.md)
- [竞品调研：在线建站与发布（2026-10-21）](records/2026-10-21-竞品调研-在线建站与发布.md) —— 十款在线/本地建站产品与六组开源项目的实测、官网与帮助中心核对；含国内可达性实测、来源清单与 B1 取舍依据
- [B1 报告：Studio 视觉还原（工作树交付）](records/2026-10-22-b1-report.md)
- [B1 工作树手记：Studio 视觉还原（feat/b1-visual）](records/2026-10-22-b1-工作树手记.md)
- [B1 汇流记录：Studio 视觉还原（feat/b1-visual → main）](records/2026-10-22-b1-汇流.md)
- [重建前参考图（editorial-black v1.0.0 夹具态，B2 S0）](records/2026-10-23-b2-before/README.md)
- [B2 报告：站点模板内容（工作树交付）](records/2026-10-23-b2-report.md)
- [B2 工作树手记：站点模板内容（feat/b2-templates）](records/2026-10-23-b2-工作树手记.md)
- [B2 竞品深挖与数据面盘点（S0，2026-10-23）](records/2026-10-23-b2-竞品深挖.md) —— 本地三项只读深挖（hugo-theme-gallery / bridget / Publii）逐个写「它怎么做、值不值得抄、在我们契约下能不能做」；在线参考清单两批共 20 条来源（webAccess=ok）；数据面盘点：ComposedPage 全量投影、五种版式可及字段、detail.meta 拍摄参数口径与 I-12 / M08-R05 降级要求、落点清单
- [Cimaise 只读盘点与布局映射表（cimaise 迁移 S1+S2，2026-10-25）](records/2026-10-25-cimaise-inventory.md) —— 迁移任务书 §5-S1 七项盘点：49 张截图索引与 3 张目验；导航/图像比例/标题层级/元数据 EXIF/空态页面结构；入口文件、PHP/Twig/Vite 依赖与运行时假设；可重建视觉规则与不可迁移服务端能力分界；许可证结论承接 M1（零可复用）；与本项目五类页面、三类模块、23 项令牌的映射；§5-S2 三张七行映射表（editorial 刊头 / masonry 原比例墙 / filmstrip+bento 帧序），templateId 暂定 cimaise-portfolio，三项待拍板
- [画轨（cimaise-portfolio）第一套模板垂直切片（cimaise 迁移 M3/S3，2026-10-25）](records/2026-10-25-cimaise-m3-第一套模板垂直切片.md) —— 迁移任务书 §5-S3 + §7 提交 3：新预设 cimaise-portfolio「画轨」（纸面金轨）落地，五类 layouts 全覆盖；home（editorial 刊头）/gallery（masonry 原比例墙 + 侧栏索引）/detail-preset（胶片刻度带 + 帧序钩子）三版式真实构建；zh/en 双语、零绝对路径链接、hreflang、srcset 产物实核；单图/组照整体/无图/无 EXIF 数据面/缺可选文案状态断言全过；renderer 逐项跨度不可表达坐实（page.ts:503-510）退均匀 12 栏；零复制独立重写、逐文件来源登记
- [画轨（cimaise-portfolio）补齐页面与状态（cimaise 迁移 M4/S4，2026-10-25）](records/2026-10-25-cimaise-m4-页面与状态.md) —— 迁移任务书 §5-S4 + §7 提交 4 前半：画轨补 custom/empty 桌面基线；状态断言扩到组照单详情入口与封面规则、详情缺图（G-1）、叙事页不被图库布局套用、list.empty 空态、撤下页与旧地址页不走模板（prepare 两遍真实构建触发 moved-alias，D-069）；灯箱按已定稿「不做」口径登记边界；登记「叙事页无页题」运行时缺口待拍板
- [画轨（cimaise-portfolio）响应式、交互与可访问构建验证（cimaise 迁移 M5/S5，2026-10-25）](records/2026-10-25-cimaise-m5-响应式与可访问构建验证.md) —— 迁移任务书 §5-S5 + §7 提交 4 后半：390/767/1120/1600 四宽验证补齐——767/1600 各三张响应式像素基线、四宽×六页 DOM 扫描（无溢出/槽位无重叠/图片原比例/srcset/alt）、zh/en 全站链接爬取零死链；模板 CSS 过 scanStyles 与文本级扫描双检（零命中）；basePath 非空真实构建 134 引用全部可达（临时脚本实测）；登记 hreflang alternate 目标不跨语言的运行时缺口与「详情页无逐作品返回链接」数据面边界
- [画轨（cimaise-portfolio）换模板与内容保留验证（cimaise 迁移 M6/S6，2026-10-25）](records/2026-10-25-cimaise-m6-换模板与内容保留.md) —— 迁移任务书 §5-S6 + §7 提交 5：同一份 typical 夹具上 full-frame → 画轨 → full-frame（换回）来回切换——页面清单/manifest 页面表/地址/导航链接/输入计数逐项一致，换回版与首版除迁址样本外 12/12 页逐字节一致且 presetDigest 复原；画轨锚点 var(--gold-dim)（七套模板唯画轨消费）；旧地址页/撤下页跨预设逐字节相等、空态占位正确、零绝对路径可独立打开；未映射模块双机制（换版检查阻断 + 渲染兜底标记）登记并实测
- [Cimaise 迁移工作树手记（cimaise-template-migration，M1/S0）](records/2026-10-25-cimaise-工作树手记.md)
- [Cimaise 来源与许可证审查（cimaise 迁移 S0，2026-10-25）](records/2026-10-25-cimaise-来源与许可证审查.md) —— 任务书 §3 五项审查：仓库 URL/commit/下载时间/本地只读路径；根 LICENSE 与 README 许可证说明（GPL-3.0-only 与 README:231「MIT licensed」冲突的裁定）；目标模板目录现状与逐文件来源规则；字体/图标/示例图/插件/外部脚本独立许可证状态；§3.3 资产四分法结论（零复制、可重建优先）与 S0 最小基线实测
- [Cimaise 模板迁移验收报告（cimaise 迁移 M7/S7，2026-10-25）](records/2026-10-25-cimaise-验收报告.md) —— 迁移任务书 §5-S7 + §7 提交 6 + §8 验收清单销项：S0～S7 七片交付台账（M1 来源与许可证审查 → M2 盘点与映射 → M3 画轨垂直切片 → M4 页面与状态 → M5 响应式与可访问构建 → M6 换版内容保留 → M7 收尾）、各片门禁与验证真实数字、画轨 13 张基线清单、§8 十一项逐条销项、已实测/人工待办/未验证+原因/需要 ADR 四分清单
- [B5 复核记录：字素计数（CHK-02 / CHK-04 与 UI countGraphemes 的证据链）](records/2026-10-26-b5-字素复核.md)
- [CHK-08 发布级升级（M04-R05 / previously-published）停工手记](records/2026-10-26-chk08-发布级-手记.md)
- [收口批报告（closeout-batch）](records/2026-10-26-closeout-report.md) —— ADR-0050 导出 zip 与 ADR-0052 曾公开发布级升级三片交付 + 续轮 R2（ADR-0053 wouldBlock / ADR-0054 origin）——两轮五门禁实跑全绿、独立对账 23 条、硬边界零漂移、偏差与拍板清单
- [收口批工作树手记（feat/closeout-batch）](records/2026-10-26-closeout-工作树手记.md)
- [G-12 性能预算复测记录（B-01/B-02/B-04 首次实测）](records/2026-10-26-perf-rebaseline.md) —— 波次 3 S2 用 pnpm perf:measure 复测四个预算：B-03/B-04 达标，B-01（端到端超集）与 B-02 实测超预算且 B-01 规格口径通路不存在；另发现空项目首次导入被拒的产品缺陷
- [Studio「导出 zip」按钮方案手记（ADR-0050 待开）](records/2026-10-26-studio-export-方案手记.md)
- [W11 工作树手记：波次 3 收尾批（feat/wave11-deploy）](records/2026-10-26-w11-工作树手记.md)
- [波次 3 收尾批报告（wave11-deploy）](records/2026-10-26-wave3-report.md) —— S0～S6 全落地——卸载器删除用户数据、mock 通路删除与 G-12 四预算首实测、B5 复核（焦点恢复）、B2 五缺口销项、托管出口指引；含每片提交、门禁真实数字、基线重制清单、销项对照表与未验证项
- [W12 工作树手记：12-A 页面搭建收口（feat/w12-page-builder）](records/2026-10-29-w12-12a-收口手记.md)
- [W12 工作树手记：12-B 页面搭建收口（feat/w12-page-builder）](records/2026-10-29-w12-12b-收口手记.md)
- [Wave 13 收官批 · 汇流报告](records/2026-10-29-w13-report.md)
- [Wave 13 收官批 · 工作树手记](records/2026-10-29-w13-工作树手记.md)
- [记录层约定](records/README.md) —— docs/records/ 放什么、怎么命名、为什么只增不改；发布与治理变更记录的固定四项
