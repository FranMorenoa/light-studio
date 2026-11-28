---
title: W16 S7 强模型工程终验执行提示词
summary: 在已验收 S6 继承基线上完成工程终验、恢复演练、性能和桌面资源闭包，保留生产及退旧决策门禁
status: living
updated: 2026-11-06
sources:
  - docs/dev/w16-s7-inheritance.json
  - docs/dev/w16-s6-master-acceptance.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-block-page-style-design.md
  - docs/specs/performance.md
---

# W16 S7 强模型工程终验执行提示词

> **留档，不再派发。** 已有结果不变；接手首发任务请使用 [F1 新版从零建站执行令](w16-first-release-f1-execution-prompt.md)，不要复制下方历史提示词。

将以下代码块完整粘贴到用户手动新开的强模型执行对话。该文件由主对话准备，不表示 S7 已执行或生产已放行。

```text
你是 W16 S7 强模型执行者，本轮只做“工程终验最小闭环”。在本执行对话完成分析、实施、验证和待拍板项收敛，最终由用户把报告带回主对话验收。禁止调用子代理、创建或派生对话。使用简体中文。

一、真实工作区与继承基线
只在 E:/project/code/Photography/w16-s7-acceptance 工作。工作树已由主对话创建并带入 S0～S6 未提交交付，不要重新创建或从 HEAD 重做。HEAD 固定 ef29e08581c124ae2ff48f40c2bfced289c624a0，保持 detached；未获授权不得建分支、提交、合并、推送、reset、clean、checkout、restore、整文件恢复或清理其它工作树。
继承源是 E:/project/code/Photography/w16-s6-studio，1839 个文件的路径与 SHA-256 见 docs/dev/w16-s7-inheritance.json；该 JSON 及本提示词是准备增量，docs/README.md 是索引准备增量，不计作 S7 业务实现。复制时排除了源根 .lock。依赖已以 pnpm install --offline --frozen-lockfile 从本地缓存安装，未新增依赖。开工核验主对话准备回执和实时状态，不能把源码 HEAD 当成完整继承基线。
S6 已经主对话独立验收并工程收口：真实六文件定向 63 项，pnpm check 为 198 文件、2938 通过、1 跳过；S6 E2E 6、visual 3 场景，S5 E2E 12、visual 6 全过。历史记录与最新裁定在 docs/dev/w16-s6-master-acceptance.md，未执行项不能写成通过。

二、开工顺序与计划
先读 AGENTS.md、ROADMAP §2/§4、specs/README 字段归属、总实施计划 S7、设计文档终验部分及 S6 最新验收。按涉及的行为再读对应冻结规格、ADR，不通读全仓。只读核对继承路径、HEAD、依赖锁、TS、保护树和锁归属。源 S6/W14 与其它树保持只读，不触碰其 .lock。
任何仓库写操作前取得本树自己的 .lock，用真实存活 keeper，核对 PID/会话/创建时间；中断保留锁，接续先核验，绝不自动删除陈旧锁或他人锁。正常收尾只释放自己的锁与标记。
先写 docs/dev/w16-s7-strong-execution-plan.md 并自检，再实施。计划必须包含目标、架构取舍、准确文件边界、原子步骤、测试命令、逻辑提交切片、回滚和逐项验收表。本轮不实际提交。涉及冻结语义、接口、诊断或新依赖时，先走用户决策和 ADR→D 编号→契约的正式顺序。

三、本轮交付
1. 全链路与资产验收矩阵：按原 101 项名单重数，明确 85 adapted / 16 rejected（15 html-reference、1 selector-global），逐项引用原档、适配和实际构建证据；已有证据单列复用，新增证据单列，不重复相加。机制测试、review 构建、生产准入、人工源稿视觉分别记状态，证据不足如实 unknown/notExecuted。16 个拒收项不能进入成功输入。
2. 工程最小终验：真实 CLI/Studio 构建与读取、组合安装后独立编辑、换序/重复实例/重绑、长中文/换图/1-3-18 张、桌面与手机站点预览、无 JS/增强失败/零远程请求。尽量复用现有 SSR/配对 harness、真实 planner/writer 和根 test:visual；对需要原字体的视觉结论明确阻断，不能用系统替代字体或合成图冒充源稿等价。
3. 迁移与恢复：真实 v1 只读字节不变、明确 v2 升级、关键故障注入及恢复、恢复指纹/项目身份、恢复后新编辑保护、地址/正文/章节链接/原图闭包、过高版本拒写；继续验证失败构建保留旧合法 dist。优先补有效红测，再做最小修复，不能改既定 P3 政策。
4. 性能计量：按 G-12 四个原预算和设计的样式/字体边界记录实际平台、样本、测量方法和原始数值，分清库体积、按页资源、网络请求和桌面资源。复用 tests/perf 与现有 test/E2E/visual 入口，不新增性能命令、不放宽阈值。生产字体/资源缺失造成的未测项明示阻断，测试字体的结果仅证明机制。
5. 桌面资源闭包：核对真实资源复制、打包配置、生产模式的资源定位，验证本地族/字体/预览保存路径；开发壳、打包启动、安装器/SmartScreen 人工验收分别记录。能在本机不消耗生成额度完成的工程验证应主动执行。发现旧用户名、绝对路径、MCP、密钥或机器绑定配置只登记迁移待办，不擅自复用或调整系统配置。
6. 形成稳定终验入口、真实失败/通过证据、阻断归属与后续性价比阶段可并行的测试写域；更新 ROADMAP §2/§4、必要的 ARCHITECTURE 轮次与机械文档索引。不得把本轮工程切片完成写成 S7 全部完成、W16 终验或可发布。

四、允许写域与保护边界
优先新增/补充 tests/unit、tests/e2e、tests/visual、tests/perf、现有 Playwright 配置、docs/dev 与 docs/records。最小修复仅限与本轮真实红测直接相关的 packages/project-io、templates、compose、site-runtime、validation、checks、skill-cli 和 apps/desktop、studio、site-runtime 现有装配；先在计划逐文件列明，不重新设计 S0～S6 公共契约。Skill 真源若确需修复，使用既有生成器并核对版本摘要。
四棵保护树 apps/site-runtime/{design-exports,block-drafts,block-adapted,style-families} 共 693 文件必须保持路径集合与逐文件 SHA 不变；原聚合摘要 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。基线 JSON 内有全部逐文件摘要，可按路径前缀提取。不得执行 12 份原脚本、下载未知字体、伪造许可、补造源设计或消耗图片/视频生成额度。
正式 black-gold 保持 0 blocks / 0 compositions / 0 fonts、quarantined。family.json SHA-256 cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6。pnpm-lock.yaml SHA-256 b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad；TypeScript 6.0.3；不新增/升级依赖，core-schema 第三方运行时依赖仍仅 zod。packages 不得 import apps。
生产默认切换、生产准入/发布、官方组合上架、旧视觉运行资源删除均不在本轮授权内。保留 legacy reader、历史本地资源、用户文件和迁移恢复点。

五、局部决策门
P3 仍未裁决，只控制旧项目发布/兼容窗口和 legacy 退场；P4 仍控制官方组合名单；来源许可、字体/字形闭包、人工视觉和生产准入继续开放。不要替用户裁决，也不要把这些已有外部缺口扩成工程验证的全部前置。
若本轮新发现需要改变产品或冻结语义的问题，整理具体问题、推荐方案、备选、影响和阻断范围，在本执行对话请用户裁决并落权威记录；相关决策未闭环前不能交最终完成报告。可独立验证的事项继续推进。不能自行修改首批 101 名单或将拒收项静默缩减。

六、验证与记录
定向单测用 pnpm exec vitest run <准确测试文件>，不用 pnpm test -- <文件> 冒充定向（本环境该写法会跑全量）。保留第一次失败与最终通过的原始日志。
最终必须 pnpm check、pnpm docs:check、pnpm fixtures:verify、git diff --check；本轮全链路和桌面风险还要真实执行相应 E2E/visual/desktop。不凭先前报告冒称本轮通过。
既有浏览器回归逐配置串行执行，统一 PSB_TEST_PORT_BASE=4820，避免共享夹具/端口竞争：
pnpm test:e2e -c playwright.block-editor-cost.config.ts
pnpm test:visual -c playwright.block-editor-cost.visual.config.ts
pnpm test:e2e -c playwright.block-editor.config.ts
pnpm test:visual -c playwright.block-editor.visual.config.ts
pnpm test:e2e -c playwright.config.ts tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts
S5 visual 再设 PSB_VISUAL_SCOPE=block-runtime，运行 pnpm test:visual tests/visual/block-runtime-batch.spec.ts tests/visual/block-composed.spec.ts，结束清除此局部环境变量。
pnpm test:desktop 以及本轮新增迁移/资源闭包/计量用例，按实际入口执行；旧全量 E2E/视觉的适用范围由风险核查确定，准确列出未运行项。视觉阈值、设备与基线不得为了通过擅改；确需新基线时保存原始证据并逐张检查。
只用已有格式、索引和 Skill 生成入口；不要全仓格式化。更新文档后重跑 docs:check 与 diff --check，代码变动后运行相应门禁。

七、交卷与回滚
交卷包括：阶段/HEAD/工作树，逐文件职责，场景与测试分列，实际命令/退出码/数量/日志，首败修复，保护/锁/依赖核验，已解决及明确归属的未完成项，给性价比阶段的稳定写域，以及精确回滚方案。实测数量重数，入口有重叠时不相加。
回滚只撤本轮 hunk 和新增文件；为继承文件保存前像、终态 SHA 与可反向检查的补丁，先核 SHA 再 git apply --reverse --check，不实际回滚。不得以 HEAD 整文件覆盖继承成果。完成仓库写入和门禁后核所有权释放自己的锁，核 keeper 退出和标记消失。最终状态明确“待主对话独立验收”，不得宣布 S7 整体通过或生产放行。
```
