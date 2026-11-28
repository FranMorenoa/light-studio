---
title: W16 S5 强模型实施计划
summary: 单执行者的顺序 SSR、资源闭包、中性状态、增强和真实 v2 构建实施与验收计划
status: living
updated: 2026-11-05
sources:
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-s4-handoff.md
  - docs/specs/build-output.md
  - docs/specs/template-contract.md
---

# W16 S5 Strong Runtime Implementation Plan

> 执行采用 writing-plans、executing-plans、test-driven-development、verification-before-completion 的计划、反例和实测方法。用户明确禁止子代理、提交、分支及新工作树，覆盖技能中的委派、提交与工作树建议。

**Goal:** 打通 v2 快照、检查、有序 SSR、按页资源、manifest v2 与安全提升；审查资源只进入既有预览目录或测试临时目录。

**Architecture:** 保留 v1 分支与 RENDER_CONTRACT_VERSION=1，增加独立 v2 构建分派。检查和渲染消费 S4 同一冻结快照，复用 S3 AST 适配原始束；不将已适配 HTML 再次套命名空间。

**Tech Stack:** 现有 Node 24、TypeScript 6.0.3、React SSR、templates 的 parse5/PostCSS、Vitest、Playwright；不增加依赖。

**Spec:** 设计 D/I/J、S4 接力、ADR-0069～0071 与冻结规格 W16 增补。

## 1. 基线和保护边界

- 工作树 E:/project/code/Photography/w16-s5-block-runtime；detached HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。
- 实测 60 tracked 修改、827 untracked，共 887 个继承文件；与 preparation 索引逐文件 SHA-256 887/887 一致。node_modules 已存在。
- 排他创建 .lock，真实保管 Node PID 35776，session w16-s5-strong-20261104；中断不自动解锁，只释放本对话所有权。
- 四棵保护树 693 文件禁止修改；85 adapted / 16 rejected、101 来源许可 unknown、字体和字形缺口、12 原脚本未执行、S3 仅两项配对事实不变。
- family.json SHA-256 保持 cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6；pnpm-lock.yaml 保持 b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad。
- 不提交/合并/推送，不改 HEAD、不创建分支，不使用 reset/clean/checkout/restore 或整文件覆盖。临时证据只作索引，不进入产品配置。

## 2. 决策门与取舍

1. P2-A、S4-B1、D-209 原样消费，不重开。P3 最终发布政策留对应阶段；本阶段保留既有 v1 机制和回归，不续批旧资产。P4 只阻官方组合，不阻测试或自由组合。
2. 12 原始脚本全部继续排除。仅建立宿主显式准入、摘要锁定的本地 ESM 生命周期；合成测试模块验证机制，不给 CLI 增加任意脚本入口。普通 DOM 作用域不是安全沙箱。
3. init({root,inputs,params,signal,reducedMotion}) 按模块摘要缓存、按实例初始化；重复挂载复用/清理、同步和异步错误及清理错误逐实例捕获。增强不生成首屏主内容，不清空 SSR。
4. 状态沿用设计 D5 和 P2-A：主内容零结果正常空态；固定构图短缺默认阻断；只有允许且确认摘要匹配才中性不足。审查局部资源错误可显示中性失效卡，生产失败。
5. auto/neutral 的导航和页脚来自 S4 已记入依赖的实际字段。替代只认唯一有效 manifest capability，不从 header/footer 装饰标签推断；neutral 遇替代冲突失败。
6. 新 v2 manifest 独立 schema，不把 presetDigest 改名。先 ADR-0072 / D-220（已核实当前最后 ADR-0071 / D-219），再补 build-output/template-contract/包公开面。
7. review-only 仅走内部审查装配，写既有 dist/.preview 或测试临时目录；正式 runBuild 不接收 review 资源开关，不注册生产族。
8. 仓库未找到合法现成字体。测试采用本阶段自行绘制的矩形 A 字形及空格，CC0，仅用于合成增强预览的本地字体加载/MIME/去重测试；不属于设计资产。生成器使用本机已有 fontTools 4.66.0，固定时间戳，不安装依赖，不下载字体，目标小于 2 KiB，精确字节与摘要记入证据。原字体缺口继续阻源稿视觉及生产准入。
9. 未发现独立 Markdown 解释/净化链；继续复用旧安全文本转义边界，正文可阅读，不引入 HTML 或新表达式解释器。若需要改变这一语义，先处理裁决。

上述机制由本提示词授权；新增产品语义或脚本视觉改写一旦需要用户选择，先记录证据、影响、阻断范围与建议并处理，不能带未处理决策交卷。

## 3. 数据流和接口

```text
runBuild -> schemaVersion 分派
  v1 -> 既有 loadLayers / planLocale / renderPage / writeLocale
  v2 -> loadBlockSource + 核验后的资源字节
     -> createBlockSourceSnapshot
     -> composeBlockPages / buildBlockCheckInput / runChecks（同一快照）
     -> renderBlock / renderBlockPage（只读已解析内容）
     -> finalizeBlockManifest（blockPageArtifactInputs、五 scope）
     -> writeLocale（staging、资源校验、snapshot 重检、两次 rename）
     -> dist/<locale> 或隔离预览
```

- renderBlock 消费 ResolvedBlock、精确资源身份、原始 BlockBundle 与核验标记；不得临时读用户内容。
- 标记语法复用 S4 已核验 items 协议，值按语境转义；不把绑定值再次解释成模板。
- 自动详情、文字、链接、图片、骨架仅用 S4 内容视图；增强输入为公开的最小可序列化投影。
- BlockLocalePlan 固定 SSR、manifest、输出资源字节与 verifySourceSnapshot；共享 writer 只依赖共同写盘形状，不把 v2 塞进旧 ComposedPage。
- CSS 依最终摘要与隔离语义去重；实例 ID/变量/动画规则保留独立，公共中性 CSS、模块与字体按摘要共享。

## 4. 预计文件与职责

| 写域 | 文件 | 职责 |
| --- | --- | --- |
| 类型 | packages/core-schema/src/artifacts.ts、index.ts | v2 清单/资源，保留 v1 |
| 适配 | packages/templates/src/block-review.ts、必要的标记及资源 URL 适配文件 | 提取语法供复用，复用 AST，不修改保护资产 |
| SSR | packages/site-runtime/src/blocks.ts、neutral-chrome.ts、neutral-state.ts、index.ts | 顺序页面、中性骨架及状态 |
| 增强 | packages/site-runtime/src/block-enhancement.ts | 初始化、去重、失败与清理协议 |
| 清单 | packages/compose/src/manifest.ts 或独立板块清单、index.ts | 按页输入、资源与五 scope |
| 构建 | packages/skill-cli/src/block-source.ts、commands/build.ts、build-shared.ts、独立 v2 编排文件 | 分派、字节快照、复制与提升 |
| 宿主 | apps/studio/src/server/preview.ts、tasks.ts、static.ts，仅必要 hunk | 已有预览/资源服务，不扩 S6 或 HTTP 语义 |
| 单测 | tests/unit/site-runtime、skill-cli、compose 下新增文件 | 机制与真实写盘失败保护 |
| 浏览器 | tests/e2e/block-build.spec.ts、tests/visual/block-composed.spec.ts、必要支持文件和根视觉配置 | 真构建、URL 请求、无 JS、失败增强与分列截图 |
| 文档 | 本计划、ADR/契约、evidence/handoff、ROADMAP/ARCHITECTURE、机械索引和工作树手记 | 实测、交接和逐 hunk 回滚 |

## 5. 原子步骤与失败反例

### A. 决策、契约、关键红灯

- [x] 核对 HEAD、状态、锁、node_modules、887 继承文件；保存本次独立清单及 693 保护摘要。
- [x] ADR 先行登记清单/增强/中性状态边界，再补权威契约。尽量复用已有 code，不新增并行诊断系统。
- [x] 先写三块真实构建反例与 v2 拒绝旧 renderer、review 拒绝生产、旧 dist 保留断言；运行并保存首次红灯。

### B. 有序 SSR 与中性骨架

- [x] 原始 bundle 由 S3 AST 隔离；S4 有限标记填充只接受声明输入。
- [x] 三块页面、两种顺序、同块双实例、不同绑定和当前作品切换；ID/ARIA/SVG/变量/动画无串扰。
- [x] 导航/main/页脚、空页、零结果、短缺、损坏、withdrawn/moved、自动详情有实际可访问版式。
- [x] 文本转义与既有受控 URL；可选空文字不覆盖真实主内容；无 JS 静态完整。

反例：重复 ID、未绑定内容/本机路径泄漏、装饰 footer 吞骨架、撤下照片泄漏、旧 DOM 渲染 v2 假成功。

### C. 资源闭包与增强

- [x] 仅本页 CSS/JS/font/image 按摘要输出，实例特有规则不能错误合并；本地 URL 逐个实际请求。
- [x] 远程脚本/字体/@import、未登记依赖、路径逃逸、缺文件和摘要不符失败关闭。
- [x] 模块去重、实例挂载、重复防护、AbortSignal 与清理；同步抛错、异步拒绝、单实例失败不影响其它实例。
- [x] reduced-motion 禁动态增强，SSR 可见；清理失败不清空页面。

反例：一次失败停止后续、unhandledrejection、离线出站请求、所有 101 CSS 打包、不同实例共享错误样式。

### D. v2 真写盘和分派

- [x] 接通 plan/write/manifest v2；保留 v1 常量、分派和兼容读取，不触碰 P3 退出政策。
- [x] 检查/渲染基于同一不可变快照；提升前重检源文件、资源及辅助历史输入。
- [x] 渲染错误、资源缺失/摘要不符、期间漂移、两次 rename 各自失败均验证旧合法 dist 字节保留。
- [x] 多语言/basePath/hreflang/sitemap/历史地址/自动详情和隔离审查输出实测。

反例：检查 A 构建 B、仅内存比较、漏派生图漂移、review 混入正式发布、提升失败丢站。

### E. 验证和交接

- [x] pnpm test <S5 具体文件>：核对实际文件与测试数，参数不能导致全量伪定向。
- [x] pnpm check；pnpm fixtures:verify；pnpm docs:check。
- [x] pnpm test:e2e：真实 v2 构建与全部资源访问。
- [x] pnpm test:visual：真实组合构建纳入根入口；合成机制、真实审查、源稿配对分开记录。
- [x] pnpm test:desktop 按实际装配影响决定；未跑说明，不冒称桌面验证。
- [x] 辅助格式、机械索引、git diff --check；复核 693 保护文件及路径集合、族 registry 0/0/0、摘要、锁依赖/TS/HEAD。
- [x] evidence、handoff、手记与 ROADMAP 同步；检查阶段待拍板项后核实锁所有权并只释放本锁/保管进程。

## 6. 提交切片建议（仅建议）

1. docs(w16): 固定 S5 清单与增强协议。
2. feat(runtime): 顺序 SSR 与中性骨架。
3. feat(runtime): 增强失败保留静态内容。
4. feat(build): v2 快照构建与提升保护。
5. test(w16): 真实组合验证与性价比写域接力。

## 7. 验收与逐 hunk 回滚

- 本地通过仅表示具备交回主对话验收条件；不宣称主对话已验收、S5 整体完成、进入 S6、人工视觉通过或生产准入。
- 后续批量任务拆 SSR/状态、资源/快照、浏览器/视觉三个不重叠测试写域；稳定接口、输入输出、断言由 handoff 固定。
- 保存本轮增量 diff 和新增文件清单；只对 S5 hunk 做反向补丁。对照本次 887 继承摘要保留 S0-S4，禁止整文件恢复覆盖。
- 只删除明确属于本轮新增清单的文件；保护资产不动。构建失败依 staging/trash 保护旧产物，保留首次失败与最终通过证据。

## 8. 自检结论

已覆盖目标、架构、数据流、涉及文件、原子步骤、反例、测试命令、提交建议、验收、保护和回滚。无重开已决事项；脚本采取继续隔离；字体和正文若涉及新语义必须先处理。现可执行契约登记与关键失败用例，不在阶段末尾遗留待拍板。

## 9. 实施自检与偏差（2026-11-05）

- 原计划的最小三块链路已拓展为真实 CLI 双语言构建、测试增强隔离预览、fp-new-25 审查构建、状态/历史落点写盘；没有改四棵保护树或重构 S4 解析器。
- S3 束带保留命名空间，直接再次 adaptBlock 会失败。先保留真实块红灯，再用 parse5/PostCSS AST 重定位旧实例；main 转等价容器同步 selector，保持唯一主地标，不改源稿文件。
- 资源列表从依赖资产收窄到渲染器实际引用的图片文件，避免把未请求的全部派生档位装入每页；实例 CSS 各自摘要，模块/中性 CSS/字体按字节共享。
- 补齐既有 build-output §9 的旧地址结转、回收区删除落点及其辅助快照；无新产品字段或目录。提升前除了输出资源还核验实际 HTML/清单字节，两个 rename 分支均有反例。
- 真实审查块使用背景图而非 img，断言据源稿改为实际 background-image URL；未改图、阈值或替换源稿获取绿灯。图标与字体缺口在截图中可见，不能称源稿视觉通过。
- 初始 E2E 端口段因第六棵工作树超额而拒绝，核对本机监听后显式设 PSB_TEST_PORT_BASE=4620。该变量只属测试，不是迁移复用配置；视觉 block-runtime scope 使用自含夹具且默认根入口仍包含新 spec。
- 计划中的桌面装配为按需项：本轮 apps/desktop、Electron、Studio HTTP 和 UI 均未修改，test:desktop 未执行。v2 build 分派已有内核入口，Studio v2 编辑/发布/导出与 P3 政策留 S6/S7；不新增批准 quarantine 的开关。
- 本阶段新增决策已由授权范围具体化为 ADR-0072 / D-220、D-221；没有本阶段尚未处理的待拍板项。所有勾选表示本阶段实现/本地验证或按明确归属登记，不表示外部证据、独立验收、生产准入已完成。
