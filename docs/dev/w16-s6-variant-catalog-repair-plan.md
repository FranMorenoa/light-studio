---
title: W16 S6 多变体正式目录返修计划
summary: 修复 templates 对多变体资源的目录投影、注册表与快照遍历，并校正成本阶段文件口径
status: living
updated: 2026-11-06
sources:
  - docs/specs/template-contract.md
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/adr/0073-w16-s6-studio-catalog-api.md
  - docs/adr/0074-w16-s6-shared-read-surfaces.md
  - docs/adr/0075-w16-s6-editor-write-and-resource-boundary.md
  - docs/adr/0076-w16-s6-compositions-and-migration-surface.md
  - docs/adr/0077-w16-s6-preview-resource-mount.md
---

# W16 S6 多变体正式目录返修计划

## 目标

让符合既有 block.json / BlockVariant 契约的单变体和多变体板块，经同一资源校验器后进入 registry 与 approved Studio 目录投影；实际页面实例、组合引用仍按自身 variantId 解析参数 schema 与文件闭包。族快照计划完整收集每个登记版本的全部变体文件，并对合法共享文件路径只输出一次。损坏变体保持原诊断和隔离，不静默回退 default；quarantined 族仍不进入正式目录。另把成本阶段交接文档中的“全为新增文件”改为分别记录新增交付物与支持性 tracked 配置修改。

不改变公开请求/响应形状、页面/组合/变体模型、冻结规格、诊断语义、准入状态或包边界；不增加 ADR、依赖或 TypeScript 版本，不改保护资产。

## 架构取舍

- loadBlock(source, ref) 继续负责单实例显式 variantId 语义；缺失/未知变体按既有 variant-ambiguous / variant-missing 拒绝，单变体默认解析保持不变。
- 在 packages/templates/src/block-load.ts 增加仅供资源枚举方使用的 all-variants 共享入口；重用同一份族准入、manifest schema/digest/结构、参数和资源闭包校验，不在 registry、生产投影或快照路径复制验证逻辑。
- createBlockRegistry / listBlocks 仍以 blockId@version 为一条目录项，但必须复核该版本全部变体；任一变体损坏时沿既有单块隔离边界输出原诊断且不列出该块。BlockRegistry.loadBlock(ref) 仍由调用者逐实例提供 variantId。
- loadProductionFamilyCatalog 只为 approved 族生成投影，并仅包括所有变体都通过共享加载器的 approved 板块；既有 composition 过滤仍以条目声明的 variantId、对应 paramsSchema/pageKinds/bindingSlots 验证，不转换变体。
- planFamilySnapshotInstall 遍历每个块版本的所有变体闭包。多变体间完全相同的路径/字节/摘要只写一条计划项；冲突仍由既有结构或资源校验拒绝，不覆盖或忽略不一致内容。

## 文件范围

- 实现：packages/templates/src/block-load.ts、block-registry.ts、production-catalog.ts。
- 失败测试/隔离夹具：新增 tests/unit/templates/multi-variant-catalog.test.ts，扩展 block-helpers.ts、tests/unit/studio/server/blocks.test.ts 和 compositions.test.ts；既有 block-load.test.ts、block-registry.test.ts、family.test.ts 只运行回归，保持字节不变。
- 交接纠偏：精确修改 docs/dev/w16-s6-cost-evidence.md 与 docs/dev/w16-s6-handoff.md，保留 tsconfig.lint.json 支持性修改记载，不重写阶段历史。
- 本轮记录：本计划；在 docs/dev/w16-s6-strong-evidence.md 追加返修、实测命令、首败、锁/保护复核和回滚证据；按既有索引流程更新 docs/README.md。
- 若实现不需改接口/冻结文档，不改 ADR、docs/specs/template-contract.md、设计档案、生产准入清单或 family.json。

## 原子实施步骤

1. 开工审计：核验固定 HEAD、继承状态、锁、保护摘要；阅读 AGENTS §3/§4/§7、ROADMAP §2/§4、S6 原子步骤、ADR-0073～0077、变体契约和全部 loadBlock 调用点；确认包边界、生产族状态、TypeScript/lockfile 基线。
2. 先加失败测试：以临时族同时登记单变体与至少双变体板块；验证资源目录发现、registry/listBlocks、approved 目录投影、有效/无效 composition.variantId 与参数 schema、显式单实例加载、缺失/未知变体拒绝、资源闭包摘要错误隔离、合法共享文件去重、族快照包含所有变体闭包及损坏变体失败；另断言 quarantined 族投影为空。运行定向单测并保留首败。
3. 实现共享 all-variants 入口，只复用现有 loader 验证/读取路径，不改变单实例 loadBlock 语义；运行新增红测确认失败，再定向复跑转绿。
4. 改注册表目录复核、approved Studio 目录投影和 snapshot plan 使用共享入口。多变体版本列表一次；不吞诊断、不回退 default；快照只合并完全一致的重复路径，任一坏变体整体拒绝计划。
5. 执行单元、S6/S6-cost 与 S5 回归；检查 Studio/CLI 共用面和包边界；运行指定 E2E、视觉、pnpm check、docs、fixtures 与 diff whitespace 门禁。
6. 只改两处成本阶段口径：分别列新增文件、tsconfig.lint.json 的 tracked include 支持修改，并保留原 113 个继承 tracked 修改不变的语境；不覆盖旧历史。
7. 更新强模型证据、ROADMAP 当前状态与文档索引（仅按实测状态）；锁内复核 family.json、693 个保护文件、pnpm-lock、TS 6.0.3、HEAD 与自身锁。生成只含本轮精确 hunk 的反向补丁并 git apply --reverse --check，不执行回滚。
8. 全部写入/证据核验后按持有者 PID/task 校验释放本轮锁；确认标记和 .lock 消失、进程退出后交回主对话；不宣称 S6 整体关闭或放行 S7。

## 提交切片

按失败测试/夹具、共享加载器与目录调用、文档/审计三片组织可审阅差异；本任务明确不提交，切片只用于审查与精确回滚，不创建分支或提交。

## 提交切片

按失败测试/夹具、共享加载器与目录调用、文档/审计三片组织可审阅差异；本任务明确不提交，切片只用于审查与精确回滚，不创建分支或提交。

## 验证命令

- 增量单测：pnpm test -- tests/unit/templates/multi-variant-catalog.test.ts tests/unit/templates/block-load.test.ts tests/unit/templates/block-registry.test.ts tests/unit/templates/family.test.ts tests/unit/studio/server/blocks.test.ts tests/unit/studio/server/compositions.test.ts。实际只运行这 6 个文件，最终 63 项通过；原拟 production-catalog.test.ts 未新增，覆盖集中在 multi-variant-catalog.test.ts。
- 既有强阶段：pnpm check、pnpm fixtures:verify、pnpm docs:check、git diff --check。
- S6 cost：$env:PSB_TEST_PORT_BASE='4780'; pnpm test:e2e -c playwright.block-editor-cost.config.ts；以及 pnpm test:visual -c playwright.block-editor-cost.visual.config.ts。
- S6 editor：$env:PSB_TEST_PORT_BASE='4780'; pnpm test:e2e -c playwright.block-editor.config.ts；以及 pnpm test:visual -c playwright.block-editor.visual.config.ts。
- S5 rendering：$env:PSB_TEST_PORT_BASE='4780'; pnpm test:e2e -c playwright.config.ts tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts；以及 pnpm test:visual tests/visual/block-runtime-batch.spec.ts tests/visual/block-composed.spec.ts。

## 回滚与验收

- 仅反向本轮新增/修改的精确 hunk。禁止 reset、clean、checkout、restore 或整文件替换；保留此前 S0–S6 未提交内容、保护档案、生产 registry 与用户数据。
- 最终精确回滚补丁为 `C:/Users/fzp/AppData/Local/Temp/w16-s6-variant-catalog-repair.patch`，覆盖 7 个代码/测试文件和 6 个文档文件，共 13 个文件；其中仅新增测试与本计划使用 /dev/null 新文件标记。外部 `w16-s6-variant-resume-audit/verification.json` 登记补丁 SHA-256、逐文件前后像摘要和反向检查退出码，避免文档引用自身哈希。只在取得本树锁、全部终态哈希匹配且 `git apply --reverse --check` 退出 0 后，方可反向同一补丁；不执行整文件恢复或整树重置。默认不实际回滚。
- [x] 单/多变体均可目录发现和列出；approved API 只显示通过全部验证的声明。
- [x] composition variantId / paramsSchema 语义不变；缺失/未知变体不转 default，坏变体按既有诊断/隔离处理。
- [x] 快照闭合全部合法变体资源、字节/摘要正确、共享路径不重复；任一资源损坏则计划失败。
- [x] quarantined 投影仍为空；正式 family.json 0/0/0 和 quarantined 不变；保护文件、lockfile、TS、HEAD 不变。
- [x] 两份成本阶段文档区分新增交付文件与 tracked 支持性配置修改；历史证据只精确修订事实口径。
- [x] 门禁记录真实退出码和用例数，未运行项如实说明；返修仍等待主对话独立复核，不代表 S6 整体关闭或 S7 放行。

## 计划自检

重启接续审计（2026-11-06）：核对原 S6 前像后确认 `templates/index.ts` 根门面净差异为零，不纳入返修回滚。补测 approved 族内合法/损坏 quarantined 块均不泄漏，以及磁盘单/多变体、重复文件冲突、缺失资源、摘要和参数 schema；先观察隔离红测，再由共享 loader 的内部生产过滤选项在变体资源验证前排除非 approved 声明，仍只用原 schema 和验证实现。approved 坏资源维持结构化失败，注册表单块隔离和快照拒绝语义不变。全部浏览器配置串行运行，避免共享临时根竞争。重启遗留自有锁 PID 11908 经核对后由真实 CLI force-unlock 释放，当前重新通过 withProjectLock 持锁，未清理他人锁。

- 冻结边界：只修实现/测试；template-contract.md §16 多变体声明/闭包、设计决策表和 Page 实例显式 variantId 均不改，不新增诊断 code 或 ADR。
- S6 ADR 接口：D-222/D-223 的 production catalog 读取面、D-224 的宿主显式生产根与共享校验、D-225 组合结构、D-226 真实预览均不改变；仅 approved 数据投影给 Studio，quarantined 仍隐藏。
- 包边界：实现仅在 packages/templates 内，不 import apps/*；Studio/CLI 仍消费既有门面。
- 源码已核实：单实例 loadBlock 未给 variantId 的多变体引用按契约返回 variant-ambiguous；生产投影、registry 枚举、快照计划有省略变体 ID 的调用点；CLI 每实例已传实际 variantId。测试须确认枚举闭包完整，不改变实例语义。
- 文档口径：tsconfig.lint.json 是现存 tracked 文件，include 增补为支持性修改；新增测试/配置/证据与 tracked 配置修改分别记载。
