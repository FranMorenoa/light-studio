# W16 板块—页面—风格族 Implementation Plan

> **历史设计实施计划，不是当前派发入口。** 首发排期见[路线图 §4.5](../ROADMAP.md#45-w16-首发排期与任务依赖)。本文的 v1 兼容方向与阶段划分记录当时的开发过程；首次向用户交付的项目格式按 [ADR-0081](../adr/0081-w16-first-release-single-project-format.md)，历史迁移不在首发关键路径。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. 如站长另行明确授权子代理，可改用 superpowers:subagent-driven-development；本计划本身不授权分派。步骤用复选框跟踪。

**Goal:** 在不丢旧项目内容、不改变导出稿视觉语言的前提下，实现族内原子板块组页、组合配方、内容绑定与 Studio 编辑。

**Architecture:** 宿主装配族/块资源，templates 负责声明与适配，compose 解析内容与闭包，site-runtime 顺序 SSR 和渐进增强；Page 保存有序实例。项目 v1 兼容读，v2 事务升级；新板块渲染协议 v3，旧模块与整页片段只走显式历史适配器。

**Tech Stack:** Windows、现有工作区、TypeScript 6.0.3、现有 PostCSS、React SSR、Base UI/TanStack/自研 UI、Vitest/Playwright。选择器/值 AST 解析依赖先准入，不在本轮安装。

**Spec:** [完整设计](w16-block-page-style-design.md)（完整设计推导）与 [ADR-0061](../adr/0061-block-page-style-architecture.md)（已接受改判与权威生效顺序）。字段权威已落入八份冻结规格的 W16 增补节。

## Global Constraints

- S0 已完成架构/契约正式化；S1 已完成双版本读取、组合读写与显式可恢复迁移的基础闭环，S2～S7 仍是未来工作，尚未接入生产板块资产或 Studio 默认行为。
- packages/* 不得 import apps/*；site-runtime 不得 import studio；core-schema 不新增运行时依赖，现有 zod 与零依赖红线差异须 S0 裁决。
- typescript 锁 6.0.3；新增依赖有 license、确切 bytes、传递依赖、桌面/客户端增量回执；不得引通用组件库作基座。
- 用户项目任何写操作先取 .lock；中断/刷新不自动解锁。升级不静默写旧项目，不自动 git reset，不覆盖迁移后新编辑。
- 101 屏 = 101 原子板块；来源为站长导出，只格式适配；原始档案与适配产物摘要分别记录。
- 只有确认的黑金稿入首版生产目录；不改色、不自创手机稿、不把组合脚本当设计稿。
- 先获批 ADR，再登记 ARCHITECTURE §2 D 编号，再改相关 frozen 规格；S0 已按此顺序完成，后续切片仍须遵守。
- 全部修改使用 apply_patch；源稿搬迁可用受控原样复制，不用格式化工具重写原始 HTML/CSS。
- 以下提交信息是建议切片，执行时仍须明确授权才能提交；不得据本计划自动建分支、提交、合并或推送。

---

## 1. 切片总览与统一验收命令

S0～S7 顺序有依赖；先打通技术闭环，再上线目录和编辑器。每片先写下表所列失败用例，再实现，再跑同一命令确认。可以在所属包/模块内细分提交，但不得跨过开工闸门。

| 切片 | 可独立验收产物                               | 验收入口                                                                                                               |
| ---- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| S0   | 裁决、正式契约差异、接入/编号/依赖准入与基线 | pnpm docs:check / pnpm check                                                                                           |
| S1   | V1/V2 兼容读、类型/组合、可恢复项目升级      | pnpm test / pnpm check / pnpm docs:check / pnpm fixtures:verify                                                        |
| S2   | 101 原始档案 + 已批准块注册表与加载校验      | pnpm test / pnpm check / pnpm docs:check                                                                               |
| S3   | 可复现 CSS/字体/ID 适配与静态配对证据        | pnpm test / pnpm check / pnpm docs:check / pnpm test:visual                                                            |
| S4   | 内容绑定、依赖闭包、引用守卫与过期规则       | pnpm test / pnpm check / pnpm fixtures:verify / pnpm docs:check                                                        |
| S5   | 真构建多块 SSR、中性状态与脚本失败不白页     | pnpm test / pnpm check / pnpm test:e2e / pnpm test:visual / pnpm docs:check                                            |
| S6   | 一个搭建器的组合/自己搭/保存后预览闭环       | pnpm check / pnpm test:e2e / pnpm test:visual / pnpm docs:check                                                        |
| S7   | 正式验收、桌面资源装配、旧资产退出与恢复演练 | pnpm check / pnpm docs:check / pnpm test / pnpm test:e2e / pnpm test:visual / pnpm test:desktop / pnpm fixtures:verify |

只使用以上七个根入口；不新增 test:blocks、独立 layout Playwright 调用或其它验收脚本入口。针对性测试通过 `pnpm test -- <相对测试文件>` 过滤，不另造入口；check 已包含 test 时可不重复全量运行，但报告必须说明覆盖来源。

新配对/组合视觉用例必须挂入根 test:visual，替换分支「另跑 layouts 配置」的断链。性能场景测试收在现有 tests/perf 并由本轮已允许的 test/e2e/visual 入口执行，保留测量日志；本计划不调用另一个性能命令，不修改 G-12 数值。

## S0. 先裁决、冻结差异与建基线

**文件清单（未来修改）**

- 本提案 ADR（当前主干本地 0061，接入 W14 历史则先重编号）；docs/ARCHITECTURE.md §2/§11/§13、docs/ROADMAP.md §2/§4、docs/README.md。
- docs/specs/{data-model,project-layout,template-contract,diagnostics,checks,build-output,skill-commands,performance}.md；每篇只改设计 H 标明的归属，不复制字段表到其它权威。
- docs/architecture/{packages,studio-http}.md、docs/dev/{testing,toolchain}.md；仅在契约或依赖准入有影响时调整。
- 接入后可编辑的旧 w14/w15/w16 任务书补失效说明；保留历史报告原数字。

**输入 / 输出**

- 输入：设计 J 的 P1～P6、main/W14 的实时 HEAD 与 dirty 清单、既有门禁结果。
- 输出：站长裁决记录、批准的黑金 block-id 名单/官方组合名单、正式 ADR/D 映射、版本矩阵、code 登记、依赖准入回执与门禁基线。

**原子步骤**

- [x] 重新核对两仓状态与 `.lock`；不接管其它 session 锁，任何复制使用只读源。
- [x] P5 已确认：接入 W14 的 101 个原始导出稿、证据和必要适配历史；不接入三套自创模板或转译资产，不把「汇流」术语当用户已授权。
- [x] P1 已确认：101 个已复刻导出屏全部进入首批生产名单；仍须逐项完成来源、摘要、资源、字体、脚本和视觉验收，失败项阻断对应资产。
- [ ] P2/P3/P4 仍未裁决；分别只阻断短缺降级发布、旧项目发布例外/legacy 退出、官方页面组合上架，不阻断 S2 原稿归档和 loader 基础工作。
- [x] P6 已确认：发现 `core-schema` 的 zod/运行时依赖边界问题时允许单列最小修复；不新增依赖、不升级 TypeScript、不夹带无关重构。
- [x] ADR 正式号为 0061，ARCHITECTURE §2 登记 D-199～D-206；冻结规格保留 v1 兼容读语义并追加 W16 新写入/新资源边界。
- [ ] 对拟引入 AST 依赖记录 license、npm unpacked bytes、传递包数、桌面增量和客户端 0B 证据；字体母版/许可不足不联网盲下替代品。
- [x] 更新文档地图，复跑文档门禁；保留原先规则4失败与修复后结果，不宣称首次全绿。

**验收断言**

1. ADR/D 编号唯一连续，主干与 W14 的不同 0061 不同时存在；旧过渡 ADR 的替代关系清楚。
2. P1～P6 的已定/未定与阻断范围可追溯；没有仍未准入却注册 approved 的资产。
3. 契约字段只有一份权威，诊断 code 不拼句子，TS 不变，包边界未放宽。

**回滚**：仅撤本片新增/修改的设计与契约内容；未写用户项目、未接入生产注册表。若只是草案不通过，保留 proposed 与阻断说明，不伪造 accepted。

**提交切片建议**：`docs(architecture): 确立板块页面与风格族契约`；正文中文无序列表列裁决、验证、尚未准入资源。

## S1. 双版本读、实例模型与可恢复升级

**创建**

- packages/core-schema/src/{block,composition}.ts（仅形状/协议；具体实现依 S0 的零依赖裁决）。
- packages/project-io/src/{project-v2,page-layout,migration,compositions}.ts。
- tests/unit/core-schema/block-page-v2.test.ts；tests/unit/project-io/{page-compat,migration,compositions}.test.ts。

**修改**

- packages/core-schema/src/{page,project,index}.ts。
- packages/project-io/src/{project-file,layout,paths,index}.ts；复用现有 atomic/lock/事务边界，不加自动解锁。
- 现有 project-io 单测覆盖 v1 modules、v1 layoutId、混合冲突、v2、过高版本、正文保留与残留事务恢复；暂不接 `skill-cli` 默认读写。

**接口**

- 消费：S0 版本矩阵、诊断、字段定义。
- 产出：`readProjectDocument` 按版本返回有 discriminant 的 V1/V2 文档与 raw；`planProjectMigration` 返回纯 dry-run；`applyProjectMigration` 在同锁事务应用计划；`readComposition/writeComposition` 读写项目组合。
- 页面迁移可用 system.legacy-module/body，不把旧样式注册成 DesignBlock。项目升级依赖目标生产资产时，只生成计划，S2/S3 准入后才允许提交实际升级。

**原子步骤**

- [x] 先加反例：新解析器不丢 v1 未知 `layoutId`、body、modules；版本高不准写；v2 同时带 `modules`/`layoutId` 必须报错。
- [x] 先版本探测，再分别严格解析；不以新 schema parse 后 strip 未知字段当兼容。
- [x] PageV2 有序实例、稳定 ID、参数 JSON 子集、组合局部 key 与安装新 ID；无重复 order 字段。
- [x] 升级计划生成旧 module index→新 instanceId 映射并保留旧模块原始 payload；把指向旧模块的目录/锚点引用重写到新实例语义留给 S4 内容编译片，避免 `project-io` 依赖页面内容解析规则。
- [x] 实现原始 frontmatter/body 保留、preimage 摘要、`.txn` 写清单与 `project.json` 最后切版本；失败恢复不触碰原图/旧 dist。
- [x] 实现组合去实体化与局部文字保留，拒绝绝对路径、HTML/脚本和意外个人引用。
- [x] 建立事务 preimage、`.txn` 写清单、异常回滚与残留事务显式恢复；当前覆盖基础残留事务恢复与源文件冲突。每个写入点故障注入和重开恢复矩阵归入 S7 终验，不作为本基础闭环的完成条件。

**S1 实际状态（2026-11-02）**

- 已落地 `core-schema` 的 Page/Project v2 形状、`project-io` 双版本读取、页面原文保留、组合读写和显式确认的 v1→v2 可恢复迁移。
- v1 读取与预览不自动写盘；迁移会把旧 modules/body/layoutId 放入 `system.legacy-*`，不把旧 preset 冒充生产风格族；尚未接入 101 个板块、黑金注册表、渲染器、compose 或 Studio 默认读写。
- 定向测试：4 个文件、14 个测试通过；完整 `pnpm check`：144 个测试文件、1745 个测试通过、1 个跳过；`pnpm docs:check` 和 `pnpm fixtures:verify` 均通过。Lint 保留仓库既有 3 条 warning，无 error。
- S1 收尾闸门已关闭：P1、P5、P6 已由站长确认；P2、P3、P4 保留为各自后续政策的局部阻断项，不带入 S2 的原稿归档与 loader 基础工作。

**验收断言**

1. V1 只打开/预览后全文件摘要不变；V2 被旧版本识别为过高且拒写。
2. 迁移计划稳定生成旧 module index→新 instanceId 映射，并保留旧模块 payload、正文和 `layoutId`；目录引用/锚点的语义重写在 S4 验收。
3. 显式确认后按锁执行 v1→v2；基础异常回滚与残留 `.txn` 恢复可用，所有写入点故障注入矩阵在 S7 验收。
4. 用户组合不含原用户实体 ULID/原图路径；重复安装生成两组不同 instanceId；删配方不改已安装页。

**回滚**：程序可禁新写、保留双读；对尚未升级项目零影响；已升级项目用本片受控恢复计划，不把旧程序直接拿来打开并写 v2。

**提交建议**：`feat(schema): 增加板块页面模型与兼容读升级`，可按类型/读器/事务三个独立可测子提交切开。

## S2. 原始资产归档、准入与资源加载

**创建**

- apps/site-runtime/design-exports/<原id>/{index.html,style.css,script.mjs?,block.json}（101份原样档案）。
- apps/site-runtime/style-families/black-gold/{family.json,blocks,fonts,previews,compositions}（仅批准子集，内容路径见设计 G）。
- packages/templates/src/{family,block-manifest,block-load,block-registry,composition}.ts。
- tests/unit/templates/{block-manifest,block-load,block-provenance}.test.ts；tests/fixtures/blocks 的非法路径/重复id/坏摘要等夹具。

**修改**

- packages/templates/src/{types,source,index}.ts；宿主资源装配入口 apps/site-runtime/src（如目录不存在则新增宿主入口，不改包依赖方向）。
- tests/fixtures 的资源 source 实现；docs 的单点准入清单（资产元数据，不另建进度表）。

**接口**

- 消费：S0 名单/资源政策，S1 类型。
- 产出：`loadStyleFamily`、`loadBlock(resourceSource,ref)`、`listBlocks`、`listCompositions`；manifest/bundle 不认识用户项目 ULID；宿主提供 source。

**原子步骤**

- [ ] 先测试 manifestVersion/renderContractVersion、id/目录/族/version/digest、params default、pageKinds 的反例。
- [ ] 读取 W14 101 清单，记录 html/css/script bytes/hash；原样复制到 design-exports，复制后重新计算，源不移动不删除。
- [ ] 逐项核对原始导出、字体和12脚本来源；无法独立证明的明确 unknown/quarantined，不用当前清单自证来源。
- [ ] 对所有资源执行绝对路径/..、大小写碰撞、symlink/junction、realpath 根与普通文件检查。
- [ ] 将原始摘要与适配摘要分离；只有 approved 黑金进入生产 registry，其他仍在档案清单可审阅。
- [ ] 将实际使用的已批准族/块/字体快照同锁安装到用户项目 templates/style-families 的精确版本目录；断网和卸载应用后仍可用，旧同id覆盖规则不能穿透新版资源。
- [ ] 移除 packages 直接读取 apps 目录的设计假设，单测用内存/临时目录 source。

**验收断言**：101 原档案与清单一致；id/version 摘要唯一；未知族/来源不可发布；缺一个块只隔离该块；包依赖图无新增反向边；旧模板目录不能从新列表混入。

**回滚**：生产 registry 关闭，保留原档案/清单以便重做；原 W14 目录始终未删。尚未升级用户项目，不产生不可读的新引用。

**提交建议**：`chore(assets): 归档101份导出板块与准入证据`、`feat(templates): 增加风格族与板块资源加载`。

**S2 实际状态（2026-11-03 性价比阶段收口交卷；S2 仍未收口）**

- 已交付：101 份 v3 清单草稿（`apps/site-runtime/block-drafts/<原id>/block.json`，101/101 过 schema、结构校验与 digest 重算，见 `docs/dev/w16-s2-draft-verification.json`）；101 项来源/许可/字体/12 脚本只读审计（`docs/dev/w16-s2-provenance-audit.md` 与三份 `w16-s2-*.json` 附件）；`tests/unit/templates/batch-resource.test.ts` 7 个 loader/registry 新用例。
- 未做：适配（S3 起）、视觉配对与像素基线、生产准入。生产 `family.json` 的 `blocks/compositions/fonts` 仍为空、provenance quarantined，生产注册表 0 块；**101 项未准入，S2 未收口**。
- 草稿是清单层草稿，不是可加载的生产 `BlockBundle`：目录内只有 `block.json`，变体 `files` 摘要指向归档原字节；S3 产出适配稿后必须重算摘要，不得沿用草稿摘要。
- 来源证据分级：复制链 101/101 可证，设计来源 101/101 仅站长声明（declared-only），许可 101/101 unknown；字体缺口（Space Grotesk 无字体文件/无许可、Material Symbols 无资产/无许可）阻断 S3 字体闭包与生产准入，归属见审计 §9。
- 批次 D（族根转正）不在本阶段：前置是 S3 受审适配产物 + 站长逐块确认，由主对话单独发布；不得要求 S3 之前先填生产清单。S3～S7 未开始。

**2026-11-03 主对话验收与调度边界**：S2 强模型基础与性价比 A/B/C 已独立验收通过，
允许进入 S3；S2 最终准入仍待验。批次 D 须等待 S3 受审适配、视觉证据和站长确认后，
单独收口，不得反设为 S3 开工前置。S2 快照仍为纯计划，实际项目写入交 S4/S5 构建接线。
此澄清不放宽任何准入规则，实测详见 `w16-s2-master-acceptance.md`。

## S3. CSS/HTML/字体适配与隔离证据

**创建**

- packages/templates/src/{adapt-block,scope-css,namespace-html,localize-fonts}.ts；适配器版本纳入缓存键。
- tests/unit/templates/{scope-css,namespace-html,localize-fonts}.test.ts。
- tests/visual/{block-reference,block-pairing}.spec.ts 与对应 reference/构建夹具、源图和配对差异附件。
- 已批准块的适配产物及字体许可/摘要；不覆写 design-exports。

**修改**

- packages/templates/package.json、pnpm-lock.yaml（仅 S0 准入项）；playwright.visual.config.ts（根入口加入配对项目）。
- tests/visual/baselines 的新资产基线；旧基线不批量自动更新。

**接口**

- 消费：S2 BlockBundle 与本地字体/资源。
- 产出：`adaptBlock(bundle,adapterOptions): Result<AdaptedBlockBundle>`，包含作用域 CSS、静态绑定标记、实例 ID 模板、局部脚本适配和可复现摘要；无网络访问。

**原子步骤**

- [ ] 先加 CSS 测试：html/body/:root、*与伪元素、selector list、嵌套 :is/:has、escaped utility、@layer、keyframes、@property、var/url/font-face。
- [ ] 以 AST 改写而非正则替换；root/body 虚拟化保留原层叠；同 CSS 摘要共享，实例 ID 补丁独立。
- [ ] HTML 重写 id/for/ARIA/SVG/锚点，绑定点不执行任意表达式；不新增设计 DOM，不删装饰条。
- [ ] 字体按实际权重/轴/字形与许可证本地打包；固定母版/子集工具参数，记录 woff2 bytes 与字形覆盖；不依赖外链 fallback。
- [ ] 审计 viewport/fixed/sticky/rem；有不可等价项隔离并登记阻断，不把 overflow:hidden 当修复。
- [ ] 同宽参考源稿与单块样本配对；等待字体/图片，断网与无 JS 均可看；不经过三套自创模板的 base CSS。

**验收断言**：插入/移除/调序 B 后 A 与中性骨架 computed style 不变；两个相同块无 ID/动画/变量干扰；源稿视觉差异在既有 0.002 候选门内且人工基本一致；不符合的具体资产不准入，不能抬阈值。

此片建立静态适配配对，S5/S7 必须追加真实构建验证，不能把 setContent 配对当完整产品验收。

**回滚**：适配器按版本回退，registry 只保留仍验收的旧适配摘要；不覆盖用户锁定的版本。原始档案保持可重建，未通过块不进入生产。

**提交建议**：`feat(templates): 隔离导出板块样式并本地化字体`；测试与适配同片，不另把失败块伪装成完成。

## S4. 内容解析、闭包与引用守卫

**创建**

- packages/compose/src/{resolve-blocks,block-inputs,block-dependencies}.ts。
- tests/unit/compose/{resolve-blocks,block-closure,block-freshness}.test.ts。
- tests/unit/validation/block-references.test.ts；tests/unit/checks/block-content.test.ts。

**修改**

- packages/compose/src/{compose-site,closure,fingerprints,freshness,page-artifact,manifest}.ts。
- packages/checks/src/index.ts、packages/validation/src/index.ts（内部拆文件按现有风格）；packages/core-schema/src/artifacts.ts。
- packages/i18n/src/{catalog,index}.ts 与 messages 下对应语言；诊断镜像与冻结契约同步。
- packages/skill-cli/src/{check-input,check-run}.ts、commands/{content,check,build-shared}.ts 的数据读取/诊断接线。

**接口**

- 消费：S1 实例/绑定和 S2/S3 资源。
- 产出：`resolvePageBlocks` 返回有序 ResolvedBlock[]、精确 dependency set、结构化诊断；正式构建/预览/删除守卫共同使用，不各算一套。

**原子步骤**

- [ ] 先写矩阵：follow/fixed、子合集、单图/组照封面/成员、显式资产、localized text、currentWork、实体链接/锚点、系统 legacyPayload。
- [ ] 所有内容解析在 compose，不让模板脚本自行找图；无效引用输出指定 code 与 page target/instanceId params。
- [ ] 分清零结果、低于 min、preferred 不足与 overflow；18→3 不自动重复、不截断多余内容、不随机构图。
- [ ] 增加素材/作品/合集/实例删除守卫与跨页引用；保留 I-09/I-12；禁参数时不输出空参数条。
- [ ] 每页 inputs 精确归五 scope，模板/字体/adapter 版本入摘要；改引用照片触发相关页 stale，改未引用块不影响其它页。
- [ ] 构建前后校验同一 snapshot 摘要，内容并发改动拒混合产物；正式失败保持旧 dist。

**验收断言**：修改 asset 的像素/alt/封面/组成员分别影响正确实例；无闭包外照片、原图路径或未来配方实体引用；下架照片不泄漏；目录 section.index 迁移后能跳同一实例；全部新诊断只输出四字段结构、两语言查表完整。

**回滚**：保留旧 compose 分派路径；v2 功能关闭后仍可读/恢复，不能把 v2 按 v1 modules 解析。摘要/manifest schema 回退需明确清理重建缓存，不复用语义不同的旧缓存。

**提交建议**：`feat(compose): 解析板块绑定与构建依赖闭包`、`fix(validation): 覆盖板块引用与内容短缺规则`。

## S5. 真实构建、SSR 与中性骨架

**创建**

- packages/site-runtime/src/{blocks,block-enhancement,neutral-chrome,neutral-state}.ts。
- tests/unit/site-runtime/{blocks,neutral-state,block-enhancement}.test.ts。
- tests/e2e/block-build.spec.ts；tests/visual/block-composed.spec.ts。

**修改**

- packages/site-runtime/src/{page,render-context,aliases,index}.ts；旧片段逻辑留 legacy reader 不混入新分支。
- packages/compose/src/manifest.ts（产物 v2）；packages/skill-cli/src/commands/{build,build-shared}.ts；apps/studio/src/server/{preview,tasks,static}.ts 的资源装配。
- 产物资源拷贝与 CSP 声明所在既有入口；playwright.visual.config.ts 加真实 build 项目。

**接口**

- 消费：ResolvedBlock[] + AdaptedBlockBundle + 已算好的 URLs。
- 产出：`renderBlock` 与页面 SSR；中性状态、资源引用清单和客户端 initializer，脚本不生成首屏主内容。

**原子步骤**

- [ ] 先写有3块页面的真实 build 反例，验证顺序、DOM、不同重复实例、局部 CSS 资源。
- [ ] SSR 输出中性文档与有序 block roots，族变量不进 :root；neutral/auto 骨架替代只按系统能力，不按 header/footer 标签。
- [ ] 所有零图、无块、短缺、损坏、withdrawn、moved-alias 与中性作品详情有可访问导航/文本；失败不泄漏原照片与本机路径。
- [ ] ESM 模块按资产去重、实例初始化与 abort 清理；注入同步抛错、Promise拒绝、重复挂载、无JS与 reduced-motion。
- [ ] 引用 CSS/JS/fonts/image 全部来自本地闭包，basePath 下每个 URL 实际可请求；断网零远程请求。
- [ ] 真实构建与源稿配对，S3 静态样本只是诊断辅助；资源错误阻新发布但不覆盖上次合法产物。

**验收断言**：无 JS 仍见全部主内容；任一增强坏不白页、其余块可用；装饰条不吞导航/页脚；所有 CSS/JS/font 按实际页引用、同摘要去重；作品详情数据按当前作品解析，不复用上一件缓存。

**回滚**：新 renderer 关闭/按协议分派回退；不以旧 DOM 渲染 v2 冒充成功。已保存 v2 仍可读与恢复；产物按 manifest 版本区分，不覆盖旧 dist。

**提交建议**：`feat(runtime): 顺序渲染板块并提供中性骨架`、`feat(runtime): 增强脚本失败保留静态页面`。

## S6. Studio 单一搭建器与命令面

主对话收口（2026-11-06）：强模型、性价比及多变体返修均通过独立验收；下列 S6 工程步骤关闭，依据见 `w16-s6-master-acceptance.md` 文末。仅放行 S7 强模型工程终验，资产准入与生产/退旧门禁仍独立开放。

**创建**

- apps/studio/src/ui/features/page-editor/{BlockLibrary,BlockList,BlockInspector,CompositionPicker}.tsx 与对应模型文件。
- apps/studio/src/server/{blocks,compositions,migration}.ts（已批准 HTTP 契约入口）。
- tests/unit/studio/{block-editor,block-bindings,composition-install,page-migration}.test.ts；tests/e2e/block-editor.spec.ts。

**修改**

- apps/studio/src/ui/features/page-editor/{PageEditorView,PageEditorPage}.tsx、page-editor-model.ts、builder-narrow.css。
- apps/studio/src/ui/features/page-create/{PageCreateWizard,PageCreateDrawer}.tsx、page-create-model.ts。
- apps/studio/src/ui/features/templates/{TemplateSwapCard.tsx,template-swap-model.ts}、apps/studio/src/server/{content,state,template,routes,http,types}.ts（页面保存/复制/删除/状态投影全部接线）。
- packages/skill-cli/src/{program,cli}.ts、commands/{content,init}.ts；.agents/skills 中受影响任务卡、.agents/_shared/version.json、skills.generated.ts（从真源生成，不手工双写），相关 ADR-0032～0035。
- tests/visual/{pages,editors,preview}.spec.ts 与新 block-editor 状态截图。

**接口**

- 消费：同一 manifest 参数/输入 schema、组合配方、迁移计划与页面读写服务。
- 产出：可增删排换/安装组合/重绑内容/保存组合的 PageDraft；buildPagePatch 只在 v2 写 layout，不将旧 modules 空数组混回；HTTP/CLI 同一锁/验证器。

**原子步骤**

- [x] 先测试空页的使用组合/自己搭两入口进入同一个 draft；安装新 ID、修改独立、不依赖配方后续更新。
- [x] 块库按族/kind/类别过滤，预览图优先；拖动+键盘排序、移除可撤销、替换保留实例 ID 与兼容绑定。
- [x] 参数面板完全来自被选块声明；缺图/需重绑定位到控件，不加全局皮肤调节器，不塞多余说明标签。
- [x] 非空页替换组合需 diff/确认，未保存输入保护；用户配方导出时实体引用转输入槽。
- [x] 服务端严格校验，复制页重建实例 ID并同步本页锚点映射；跨页锚点仍指源页，不误改外链。
- [x] 保持 D-198 保存后真实构建，一在途一补构，过期 buildId 不覆盖新预览；前端即时排序不冒称已更新构建。
- [x] 模板换版改为板块与风格，旧项目只读/升级入口；首版只有黑金，不做第二族灰按钮和自动映射。
- [x] Skill 任务卡更新版本摘要并通过既有门禁；不在卡内复刻旧模块写法或添加未实现命令。

**验收断言**：同页先装组合、删过渡、换瀑布变体、键盘换位、保存、重开与预览全一致；工作区刷新不自动解锁；CLI 绕 UI 仍拒跨族/错kind/未知参数；升级失败与缺图都不丢草稿。

**回滚**：关闭 v2 编辑入口但保留只读/恢复；不把 v2 draft 映射为空 modules 保存。可回退 UI 提交，持久化版本不倒退。用户组合文件/页面实例不自动删除。

**提交建议**：`feat(studio): 统一组合安装与板块搭建编辑`、`feat(skill): 对齐板块页面命令与任务卡`。

## S7. 终验、桌面装配与旧资产退出

**接口 / 输入与产出**

- 消费：S0～S6 的已批准契约、可恢复项目、准入板块、同一 compose/renderer、Studio 与命令面。
- 产出：逐资产与逐切片验收回执、实际生产资源清单、旧目录退场结果及可执行恢复记录；不新增运行时公共接口。

**创建/补齐**

- tests/visual 的101逐资产证据清单、source/adapted/build 三方对照、组合/双实例/断点与错误态；测试用例引用受控档案，不偷用旧模板 base CSS。
- tests/unit/templates/legacy-catalog.test.ts；tests/e2e/block-migration-recovery.spec.ts；桌面资源闭包测试（落 tests/unit/desktop 与既有 desktop spec）。
- tests/perf 的多实例/字体请求计量样本（通过已允许入口调用）。
- 执行时 docs/records/YYYY-MM-DD-w16-acceptance.md 记录真实结果；如未来在工作树执行，按 AGENTS §8 另写该树手记并在获准提交时提交。

**修改/删除（满足退出条件后）**

- apps/site-runtime/templates 的旧生产登记，分支三套自创载体与 pageLayouts 生产入口；保留最小 legacy reader/必要历史本地资源直至 P3 窗口结束。
- apps/desktop 的资源复制/构建配置实际文件（执行前重新定位）、默认 init 与 templates/list/swap 的新旧分派。
- playwright.visual.config.ts / 分支 playwright.layouts.config.ts（旧专用配置不再是唯一验收入口，可删除或仅作历史注释）。
- docs/ROADMAP.md §2/§4、ARCHITECTURE §13、已批准 ADR、文档地图、正式准入与发布记录。

**原子步骤**

- [ ] 数量重数，不照抄旧114张/通过数；保存所有第一次失败与修复证据，不只留最终绿色截图。
- [ ] 101 全保留源档案清单；按 P1 列批准子集、隔离原因；所有生产子集有源稿配对/真实 build 证据，非黑金在审阅 harness 不冒充可发布。
- [ ] 执行设计 I 的单块原样重装、三块两种顺序、同块双实例、中文长字/替图/1-3-18张、桌面/手机与断网/无JS/抛错；站长对照确认基本一致。
- [ ] 真实命令构建的多语言/basePath/详情/下架/失效路由全部可用；用户项目升级故障注入与恢复完整演练。
- [ ] 全链路计量按 G-12 四预算与现有样式/字体上限记录；库原始大小、按页资源、客户端请求、桌面资源分开，不互相冒充。
- [ ] 验证桌面加载新库/本地字体/预览与保存，无旧机器用户名/绝对路径/旧 MCP/密钥；发现只登记迁移待办，不自动沿用。
- [ ] 旧九套不在新建/选择/init/发布目录；三套自创载体抽离后删除；没有把旧装饰样式混到 system block。
- [ ] 只有 P3 退出条件满足，才删除旧视觉运行资源；先保证用户内容/原图/正文/地址/迁移记录都可读可恢复。
- [ ] 运行表中全部入口并记录真实退出码/数量/平台/跳过项；不足外部条件的人工项保持未验收，不宣称全面完成。

**最终验收清单**

- [ ] 模型：Page 是可编辑有序实例；组合复制可拆改；风格归族，无全局皮肤；101不拆。
- [ ] 数据：旧项目只读打开字节不变；升级不丢内容/正文/地址/章节链接，事务恢复可证明；过高版本拒写。
- [ ] 视觉：生产板块来源已核、原字体/占位内容本地化、配对与组合观感通过；无转译品/自创载体混入。
- [ ] 隔离：CSS全局符号/ID/字体/双实例无串扰；JS坏不白页，零远程请求，CSP/脚本信任边界说明完整。
- [ ] 引用：闭包/删除守卫/变化传播/过期/下架正确；不泄露原图、本机路径、第三方照片。
- [ ] 编辑：两条起步路径同一编辑器、排序替换绑定可撤销、保存后真实预览正确，无偷偷丢字段。
- [ ] 资源：只载实际引用，样式/字体/首屏/内存计量留档；桌面壳资源路径能工作。
- [ ] 治理：ADR/D/冻结契约/文档地图一致；所有未决项显式关闭或阻断相关发布；提交与推送另行授权。

**回滚**：先停新建/升级/新发布功能开关，保留双读/恢复和用户文件；按受控 v2→原版本恢复计划处理项目，不整体回退到不识别 v2 的旧程序。已生成合法 dist 可继续托管，不以新构建失败覆盖；资产版本不可原位改，回退为旧的已验收摘要。旧资源删除放最后一个独立提交，便于恢复兼容窗口。

**提交建议**：`test(blocks): 验收源稿重组与迁移恢复链路`、`refactor(templates): 退出旧模板与整页片段生产入口`、`docs(w16): 记录真实验收与剩余边界`。

## 2. 本计划自检与执行许可

- [x] 八片均有文件、接口输入/输出、原子步骤、先失败反例、验收与回滚；新增文件是明确计划路径，不假装已存在。
- [x] S1 默认只读、迁移需显式确认，且不在 S2/S3 资源未准入时切换生产默认或接入 Studio；S7 才切默认与退旧入口。
- [x] 视觉参考与实际构建分层，根 test:visual 必须覆盖最终链路；没有漏在独立配置里的第八个入口。
- [x] 无自动提交/并行授权、无额外云服务/账号/生成额度；所有外部依赖与机器绑定差异都先裁决。
- [x] P1/P5/P6 与 P2/P3/P4 的确认状态和阻断范围已明确，不把站长已定模型重新当开放题；源稿不足不会由工程自创补完。
- [x] S0 已执行架构/契约正式化；S1 已按本计划落地并完成定向与全量门禁，S2～S7 未执行。真实结果与未覆盖边界见本节 S1 实际状态。

建议下一步按已确认的 P1（101 项纳入首批名单）、P5（W14 接入范围）与 P6（发现问题可单列修复）进入 S2；P2/P3/P4 继续只阻断各自对应的降级、旧资产退出和官方组合政策，不阻断 S2 档案与 loader 基础工作。
