---
title: W16 S5 强模型实施与本机验收证据
summary: 真实 v2 构建、SSR、资源、增强、状态、失败保护与分层证据边界
status: living
updated: 2026-11-05
sources:
  - docs/dev/w16-s5-strong-execution-plan.md
  - docs/dev/w16-s5-handoff-checklist.md
  - docs/adr/0072-w16-s5-runtime-and-manifest.md
  - docs/dev/w16-s4-master-acceptance.md
---

# W16 S5 实际证据

## 1. 执行身份、基线与结论边界

工作树 E:/project/code/Photography/w16-s5-block-runtime；detached HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。本轮自开始至结束未提交、合并、推送、创建分支或修改 HEAD；无子代理、无独立代理审查、无其它执行对话或自动消息。

继承清单实际为 887 文件（60 tracked 修改、827 untracked），不能按 HEAD 当作 S0～S4 基线。开工逐项核验来自本机准备索引，收尾复核源树887文件仍与继承摘要一致，S5 差异另存，未覆盖继承成果。node_modules 开始时已存在；本轮没有安装或新增依赖，没有图像/视频生成调用。

本树锁为 sessionId=w16-s5-strong-20261104、mode=session、PID35776、host=Full-champion、startedAt=2026-11-04T13:14:09.752Z。每次续接先核验该真实 Node keeper 存活；所有业务/文档写入均在本锁持有期间。本会话只在最终保护、决策和门禁复核后释放该锁及 keeper，详见本机 final/lock-release.json。不存在中断自动解锁或跨树清锁。

本地验证具备交回主对话验收条件；主对话尚未验收，本文件不宣布 S5 整体完成、S6 开工、真实设计资产生产准入或部署。

## 2. 计划、决定与真实调用链

先落详细计划并自检，再实现业务。新增 ADR-0072 / D-220、D-221；先登记版本、产物 v2、增强和中性状态，再同步冻结 build-output §15.1、template-contract §16.7 与包公开面。无新增诊断 code，沿用 code/severity/params/target 和 i18n。

P2-A、S4-B1、D-209 不重开；P3 最终发布/兼容退出政策、P4 官方组合名单没有被默认确认。原始12脚本继续排除；仅合成 test-only 模块通过隔离预览验证生命周期。普通 DOM 作用域不是安全沙箱。正文沿用旧安全转义文本，无任意 HTML/表达式或新 Markdown 解释器。

真实链路：runBuild → 项目版本分派 → runBlockBuild → loadBlockSource → S4 checks/composeBlockPages（同一明确快照）→ createBlockPageView → renderBlockPage/prepareBlockMarkup → finalizeBlockManifest（blockPageArtifactInputs/五 scope）→ writeLocale → staging实际页面/资源摘要核验 → verifySourceSnapshot重读源/资源/历史 → 两次rename提升 → build-index。

旧 RENDER_CONTRACT_VERSION=1 保留；项目 schemaVersion2、资源 renderContractVersion3、manifest schemaVersion2 各自独立。正式构建没有 review 开关；真实85项只能内部审查装配并写 dist/.preview。测试合成 approved 族位于 tests/.tmp 项目，不写正式 registry。v2 publish/export 产品通路和 Studio v2 编辑仍未开放，本轮没有扩大 P3 政策。

实现文件与 SHA 索引：w16-s5-file-delta.json。运行时写域 blocks/neutral-chrome/neutral-state/block-enhancement，AST标记/实例重定位写域 templates，manifest/history纯函数写域 compose，源/分派/写盘写域 skill-cli；project-io仅增加经合法v2解析后的block-artifacts锁目的，默认项目写权限保持原版本边界。apps源码和桌面壳未修改。

## 3. 实际命令和失败修复

日志根为 E:/project/code/Photography/w16-s5-block-runtime/tests/.tmp/；首次失败保留，没有覆盖为最终绿灯。开工早期日志另在 C:/Users/fzp/AppData/Local/Temp/w16-s5-preparation-20261104/strong-execution。以下 exit 为实际子进程退出码，文件数取 runner 输出；格式、索引、类型检查为辅助，不替代根验收入口。

| 命令/批次 | exit | 实际文件/测试 | 证据/解释 |
| --- | --- | --- | --- |
| pnpm test 初始两文件 | 1 | 2文件、2通过/1失败 | 01-initial-red.log；真实构建缺派生图，复用正式media派生补夹具 |
| pnpm test 两文件初次重跑 | 1 | 2文件、2通过/1失败 | s5-initial-rerun.log；缺资源反例没有实际消费族，修成真实design引用 |
| pnpm test 三块夹具第二次 | 1 | 2文件、3通过/1失败 | s5-build-second.log；实例ID不符ULID，使用合法ID |
| pnpm test 三块夹具第三次 | 0 | 2文件、4通过 | s5-build-third.log |
| pnpm test 六类写盘失败 | 0 | 1文件、6通过 | s5-failures-first.log；包含第一次和第二次rename |
| pnpm test 真审查块首次 | 1 | 1文件、1失败 | s5-review-first.log；已适配束不能再次adaptBlock |
| pnpm test 真审查块修复 | 0 | 1文件、1通过 | s5-review-second.log；AST重新定位实例 |
| pnpm test 状态扩展首次 | 1 | 4文件、13通过/3失败 | s5-expanded-first.log；缺合法派生视图与current-work绑定夹具 |
| pnpm test 状态修复 | 0 | 1文件、6通过 | s5-states-second.log |
| pnpm test 实例AST | 0 | 1文件、2通过 | s5-reinstance-first.log |
| pnpm test 资源安全首次 | 1 | 1文件、3通过/1失败 | s5-output-safety-first.log；image-set字符串URL漏检，补AST检查 |
| pnpm test 失败/准入扩展 | 0 | 2文件、16通过 | s5-failures-expanded.log；随后再补review禁止提升反例 |
| pnpm test S5及受影响定向 | 0 | 11文件、199通过 | s5-focused-final2.log；参数实际仅执行11文件 |
| pnpm check 第1次 | 2 | 未进入单测 | s5-check-first.log；严格类型错误 |
| pnpm check 第2次 | 1 | 未进入单测 | s5-check-second.log；87 lint错误；补schema解析/明确模块类型/Promise边界 |
| pnpm check 第3次 | 2 | 未进入单测 | s5-check-third.log；selector-parser参数和索引收窄 |
| pnpm check 第4次 | 1 | 未进入单测 | s5-check-fourth.log；13 lint错误 |
| pnpm check 第5次 | 2 | 未进入单测 | s5-check-fifth.log；测试design/system联合类型 |
| pnpm check 第6次 | 1 | 未进入单测 | s5-check-sixth.log；25文件格式，不扩大修改保护树 |
| pnpm check 第7次 | 1 | 180文件、2479通过/3失败/1跳过 | s5-check-seventh.log；公开子路径和UI键集镜像未同步，补契约登记及精确白名单 |
| pnpm check 第8次 | 0 | 181文件、2486通过/1跳过 | s5-check-eighth.log；仅既有3条warning |
| pnpm check 最终 | 0 | 181文件、2489通过/1跳过（2490总） | s5-check-final.log；类型、lint、边界、格式、单测均通过，仅继承3条warning |
| pnpm test 交付定向 | 0 | 11文件、199通过 | s5-focused-delivery.log；以实际执行数为准 |
| pnpm fixtures:verify | 0 | 2文件、8通过/1跳过 | s5-fixtures-final.log |
| pnpm test:e2e 首次 | 1 | 0执行 | s5-e2e-first.log；第6工作树超测试端口段，显式4620 |
| pnpm test:e2e 第2/3次 | 1 | 各2项、1通过/1失败 | s5-e2e-second/third.log；pending-init等待及Vite/连接关闭超时，未删生命周期断言 |
| pnpm test:e2e 第4次 | 0 | 1文件、2通过 | s5-e2e-fourth.log |
| pnpm test:e2e 第5次 | 1 | 1文件、2通过/2失败 | s5-e2e-fifth.log；重复单图违反不变量、确认摘要对应源不一致；换合法已有照片并在最终快照求确认 |
| pnpm test:e2e 第6次 | 0 | 1文件、4通过 | s5-e2e-sixth.log |
| pnpm test:e2e 第7次 | 1 | 1文件、3通过/1失败 | s5-e2e-seventh.log；未在导航前设置reduced-motion，修夹具时机 |
| pnpm test:e2e 第8次/最终 | 0 | 1文件、4通过 | s5-e2e-eighth.log、s5-e2e-final.log；最终增加CSS/ARIA/SVG隔离断言 |
| pnpm test:visual 首次 | 1 | 1文件、1通过/1失败 | s5-visual-first.log；错误假定详情必在works路径 |
| pnpm test:visual 第二次 | 1 | 1文件、1通过/1失败 | s5-visual-second.log；真实源稿是CSS背景图，修成真实背景URL检查 |
| pnpm test:visual 建立基线 | 0 | 1文件、2通过 | s5-visual-third.log；新场景首次基线，无替换旧基线 |
| pnpm test:visual 最终比较 | 0 | 1文件、2通过 | s5-visual-final.log；不带update-snapshots，阈值0.002未变 |
| pnpm docs:check 首次 | 1 | 9规则通过/1失败 | s5-docs-first.log；仅机械索引未生成，未绕过门禁 |
| pnpm docs:check 最终 | 0 | 10规则通过 | s5-docs-final.log；203篇文档索引已机械生成 |

根E2E命令：PSB_TEST_PORT_BASE=4620 pnpm test:e2e tests/e2e/block-build.spec.ts。根视觉命令：PSB_VISUAL_SCOPE=block-runtime pnpm test:visual tests/visual/block-composed.spec.ts；新spec也被默认根视觉配置纳入，没有第八个验收入口。未跑全套既有E2E/视觉/desktop；本轮无桌面装配变化，desktop未执行。全量单测包含v1回归；完整根入口的最后重跑与docs门禁见收尾节。

辅助类型检查曾分别 exit2/2/2/0（s5-type-second/third/history/latest.log）；格式仅处理S5增量，文档索引机械生成。历史计数仅说明那次实测，不冒充最终数量。

## 4. 真实构建与浏览器证据

- 合成测试：真实CLI build --no-commit，三块实例、同块重复、双语言zh-CN/en、basePath=/photos。先原顺序再反序；第二实例切换合法已有照片及不同作品，自动详情跟随当前作品。文本/属性转义、ID唯一、ARIA/SVG引用、变量颜色和动画名隔离、骨架不被块CSS污染，浏览器实际断言。
- 无JS上下文验证三块主内容和图片均由SSR存在；所有请求限loopback，hreflang与manifest每个资源URL实际200并核MIME。增强预览的CSS/ESM/图片/自制字体也逐资源请求，字体FontFace实际loaded。
- test-only模块按摘要仅加载1次，3实例初始化；同步抛错清空子节点/隐藏根、异步拒绝、第三实例成功，失败恢复SSR及根属性。重复挂载、pending-init后unmount、清理抛错、一次cleanup、abort与reduced-motion均覆盖，不依赖原12脚本。
- 实际中性布局：无块、零结果、未确认固定短缺的审查invalid、准确确认的insufficient、缺资源invalid、withdrawn、旧地址moved、自动详情；唯一main、可访问文本与局部状态，无原图路径/撤下照片正文。正式短缺与资源错误阻断，review不混正式。
- 旧地址结转与回收区落点沿既有契约，删除单图优先组照再follow合集，否则withdrawn；回收元数据、旧manifest在snapshot hook重检。withdrawn无去向按钮、moved无自动重定向，二者noindex且不入sitemap。
- 真写盘失败保护：项目/内容/模板/回收输入/旧manifest漂移返回build.stale；图片缺失/损坏、输出摘要错/输出缺失/HTML摘要错、review尝试正式提升、第一次rename失败、第二次rename失败均失败且旧合法dist逐文件字节SHA保持。旧manifest被外部修改测试保留该外部新字节，绝不写回覆盖。
- 生产CLI另测quarantined、远程CSS、CSS解析错、未准入原脚本；逐项拒绝并保留旧页面。没有允许实际85项quarantine进入production的开关。

## 5. 视觉与字体证据分层

| 类型 | 真实产物/截图 | 可以证明 | 不能证明 |
| --- | --- | --- | --- |
| 合成机制 | tests/visual/baselines/s5-synthetic-composition.png；tests/.tmp/skill-cli/s5-visual-synthetic/dist/zh-CN | 三块SSR、资源与实例CSS机制在真实构建中工作 | 不是站长设计，不是源稿一致性 |
| 真实导出块审查 | tests/visual/baselines/s5-real-review-composition.png；tests/.tmp/skill-cli/s5-visual-review/dist/.preview/zh-CN/morning/index.html | fp-new-25经S4声明→v2planner→writer→浏览器，背景URL本地，scope无二次嵌套 | 缺原字体/图标字形，非生产准入，非人工视觉通过 |
| 源稿配对 | 沿用S3 fp-new-25/wf-old-03已有两项记录，本轮未重跑 | 仅历史S3的实际范围 | 不能扩大为85/101，也不能替代S5真构建 |

两个新增基线截图已目视检查，真实审查截图可见中性骨架和原源稿文字/字体缺口。没有提高像素阈值或替换保护树源稿。

测试字体 tests/support/s5-test.ttf 为本阶段自行绘制的矩形A与空格，CC0；1000字节，SHA-256 7ff3068053559ddd747bc801d3282822ecc9eafb2e574de8c2bf709a61be9dfb。生成器 create-test-font.py 使用本机已有fontTools4.66.0，固定时间戳；不下载，不装依赖，只在test-only增强预览使用。无原始字体进入产物，fallback不能证明视觉一致。

## 6. 保护、依赖与阶段归属

四棵保护树逐文件SHA实际693/693不变，另核对路径集合；正式black-gold registry仍0 blocks / 0 compositions / 0 fonts、quarantined。family.json SHA-256 cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6；pnpm-lock.yaml b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad；TypeScript6.0.3，core-schema第三方运行时仍仅zod；包边界门禁通过。

S3：85 adapted仍review-only，16 rejected不修，101设计来源许可unknown、原字体/许可/字形/人工视觉/生产准入仍开放，12原脚本仅静态审计未执行。S6：Studio板块编辑、v2默认编辑与发布装配未做。S7：全套真实源稿与人工验收、部署、旧资源退场未做。P3/P4按既有归属记录，不是本阶段未处理的新增决策；本阶段待拍板项为0。

## 7. 收尾、回滚与交接索引

w16-s5-handoff-checklist.md列稳定接口、输入输出、三个互不冲突的批量测试写域与验收标准；w16-s5-file-delta.json列本轮逐文件类型/摘要/原继承SHA。逆向补丁只反转S5 hunk，绝不整文件恢复继承成果；本轮没有实际执行回滚。

最终根 check 实测181文件、2489通过/1跳过，交付定向11文件199通过；fixtures为2文件8通过/1跳过，E2E为1文件4通过，视觉为1文件2通过，docs门禁10规则通过。最终check后只补证据、手记、机械索引及两份S5契约尾部空行，没有再改运行时代码；后续文档与差异检查另留收尾日志。

S5增量为58文件：22份已有文件的精确修改、35份新文件和1份自引用豁免的生成索引。已有文件中15份来自887继承清单，其余7份继承时与HEAD相同。继承源树887/887仍匹配原摘要、目标继承路径无丢失；保护树路径集合和693份SHA均相同。逆向补丁 git apply --reverse --check 实际exit0，只检查、不应用。最初证据生成器误复用循环临时变量，将新增二进制误列为已有文件，逆向检查拒绝；修正生成器、隔离清除该次错误证据后再生成，仓库交付字节未因此恢复或覆盖。Git差异检查首次发现两份本轮契约EOF空行，已用最小hunk修正。

最终保护路径集合、逐文件SHA、HEAD/状态、补丁检查与锁归属位于本机准备目录 strong-execution/final。回滚只反转S5 hunk，新增文件须先匹配SHA；索引自身因自引用不登记自身SHA。工作树手记为 docs/records/2026-11-05-w16-s5-工作树手记.md，接力清单含三个互不冲突测试写域。

本文最后写入时仍持有本会话锁；所有仓库写入完成后才释放自身锁和keeper。释放结果单独封存 final/lock-release.json 并在最终回复报告，避免解锁后继续修改仓库。S5新增待拍板为0；最终结论只为具备交回主对话验收条件。
