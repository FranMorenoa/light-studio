---
title: W16 S3 强模型执行计划与自检
summary: AST 板块适配与隔离证据；仅审查态，不代表生产准入
status: living
updated: 2026-11-04
sources:
  - docs/adr/0061-block-page-style-architecture.md
  - docs/adr/0066-w16-s3-adapter-dependencies.md
  - docs/adr/0067-w16-s3-adaptation-diagnostic.md
  - docs/adr/0068-w16-s3-adapter-diagnostic-result.md
  - docs/dev/w16-s2-master-acceptance.md
  - docs/dev/w16-s2-provenance-audit.md
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/specs/template-contract.md
  - docs/specs/performance.md
  - docs/dev/testing.md
---

# W16 S3 强模型执行计划与自检

## 1. 目标与边界

在 `packages/templates` 建立确定性的纯适配 API，以 CSS/HTML AST 隔离样式、ID/引用和有证字体资源；在 `tests/visual` 建立 review-only 原稿读取，选少量样本完成原稿/适配稿独立配对及 A/B 调序、删除、双实例证据。

不批量处理 101 项、不变更首批名单、不覆写 `design-exports`、不改正式 family/block registry、不将 `quarantined` 改为 `approved`，不接 Studio、内容编译、用户项目快照或生产 loader。registry 保持 0 块、0 组合。原始脚本只静态检查且不进入适配产物。

## 2. 架构取舍

- 复用 `postcss`；ADR-0066 批准的 `postcss-selector-parser` / `postcss-value-parser` 处理 selector/value AST，`parse5` 处理 HTML fragment AST；禁止正则前缀化。
- 新增 `@psb/templates/block-adapter` 独立 export 子路径，不并入根 barrel；纯函数消费内存 `BlockBundle`，不读文件、不 import apps。按 ADR-0067 / diagnostics §12 登记 `block.adaptation_unsupported`，让无法等价隔离的资源通过标准 `Result` 拒收。
- 用稳定实例 namespace 改写 root、HTML/SVG ID/引用、CSS ID、custom property、`@property` 与 keyframes/animation。保留顺序与原声明；无法证明等价者结构化拒收，不使用 `overflow:hidden` 等视觉补丁。
- review-only 读取只在测试辅助代码，核验 S2 draft 的摘要但绕过生产 loader/registry。字体仅接纳带来源、许可、字重/轴与字形闭包证据的本地资源；当前缺件缺许可，不下载、不打包、不以 fallback/近似字体冒充一致。
- 样本：`fp-new-25` 覆盖 Tailwind preflight/root、CSS ID、动画与字体/icon 引用；`wf-old-03` 覆盖 gallery 全局 selector、utilities、keyframes、复杂 ID 和脚本风险。`fp-new-25` 与 `fp-old-30` HTML/CSS 重复，故不重复计样本；`:is()`/`:has()`、`@property`、SVG/ARIA 多引用以合成单测覆盖。脚本不执行。
- reference 直接读原始 HTML/CSS，适配侧单独调用 API；共同视口、DPR、内容和本地测试图，等待 `fonts.ready` 与图片 `decode()`，无网络/源脚本。缺字体时配对仅为 CSS 隔离证据，不是视觉验收。

## 3. 文件范围

新增：ADR-0066～0068、本计划、`docs/dev/w16-s3-evidence.md`；`packages/templates/src/{adapt-block,scope-css,namespace-html,localize-fonts}.ts`；`tests/unit/templates/{adapt-block,scope-css,namespace-html,localize-fonts}.test.ts`；`tests/visual/block-pairing.spec.ts` 和 `tests/visual/support/review-only-source.ts`。新视觉基线仅在来源/视口/内容/字体状态/人工评审记录完整后新增。

修改：`packages/templates/package.json`、`pnpm-lock.yaml`（仅批准依赖）；必要时 `docs/architecture/packages.md`；`docs/ARCHITECTURE.md`（D/轮次）、`docs/ROADMAP.md`（进度）；Playwright 配置仅在现有 chromium 项目不能承载配对时最小调整，`0.002` 阈值不改。

不改冻结契约（无 ADR 前）、W14、原始档案、S2 来源/许可状态、registry、Studio、site-runtime 生产加载、脚本、TypeScript 版本。

## 4. 原子步骤

1. 登记依赖 ADR/D-212、诊断 ADR/D-213 与方案 A 澄清 ADR/D-214，并按 ADR-0067 先登记 diagnostics §12/§6.12 与镜像；自检本计划后才写业务代码，本树 `.lock` 持有期间写入。
2. 先写 CSS/HTML/字体/API 失败单测：global/root、`*`/伪元素、selector list、嵌套 `:is()`/`:has()`、escaped utility、`@layer`、keyframes、`@property`、自定义属性、`var()`/`url()`/`@font-face`、viewport/fixed/sticky/rem、ID/for/ARIA/SVG/fragment、多实例。
3. 实现 CSS/HTML AST 改写与绑定保留、字体凭证门槛、稳定摘要/拒收；浏览器验证 A/B 插入/删除/调序时双方与中性骨架 computed style 不变。
4. 建立仅测试可用的 review-only 原稿读取，复核 source SHA；适配产物只落临时目录，测试前后复核原始档案未变。
5. 通过根 `pnpm test:visual` 完成独立上下文配对；按 0.002 记差异与字体/人工评审状态，不更新旧基线。
6. 更新 ADR、Roadmap、S3 证据与性价比交接；跑针对性单测、`pnpm test:visual`、`pnpm check`、`pnpm docs:check`；复核 diff、包边界、registry、锁、源摘要。

## 5. 测试、回滚与验收

- 定向：`pnpm test -- tests/unit/templates/scope-css.test.ts tests/unit/templates/namespace-html.test.ts tests/unit/templates/localize-fonts.test.ts tests/unit/templates/adapt-block.test.ts`。
- 视觉唯一入口：`pnpm test:visual`。最终门禁：`pnpm check`、`pnpm docs:check`。依赖变更后 `pnpm install --frozen-lockfile` 并核验 TypeScript 6.0.3。报告真实退出码、测试数、视觉 diff/评审与未跑项。
- 失败只撤本片新增文件与精确 hunks；不 `git reset`/`clean`，不动继承的未提交交付、W14、原件、旧基线；只释放本轮创建的 `.lock`。不创建提交。
- 验收：首批 101 项不变；quarantined / registry 0 块 0 组合；原件摘要不变且与适配摘要分开；脚本不执行；缺许可字体继续 unknown/blocked；测试/视觉人工评审结果如实；不宣称 S2 最终准入、S5/S7 完成。

## 6. 开工前自检

- [x] 符合 ADR-0061 的原子块、仅格式适配、AST 隔离、无法等价者拒收和包边界；站长确认方案 A，ADR-0068/D-214 明确 D-213 诊断作为既有 `Result` 的失败内容，并仅覆盖 ADR-0066 §3 冲突句。
- [x] 符合 S2 独立验收：名单 101 不缩水；S2 最终生产准入未完成；registry 仍空；批次 D 不阻 S3。
- [x] 依赖仅为获批精确版本；ADR-0066/D-212 先于依赖清单/锁变更；ADR-0067/D-213 先于诊断镜像与代码；TS 6.0.3 与 G-12 / 0.002 不变。
- [x] review-only 原稿读取与生产 loader/registry 隔离；reference 不经适配器；原始档案只读、脚本无执行路径。
- [x] 回滚仅撤本片内容；不提交、不合并、不推送、不建树/分支；不触碰 W14 锁或文件。

自检结论：方案 A 已由站长确认并以 ADR-0068/D-214 记录；D-213 与既有 `Result<T>` 失败形状一致，诊断镜像已先于业务实现登记。依赖、诊断、包边界、S2 quarantine、W14 只读与原始脚本不执行边界无待裁决冲突；可开始先测试后实现。该结论不代表业务实现、字体许可或视觉验收已完成。

### 接续自检（2026-11-04，补充实施边界）

- 既有 `pnpm test:visual` 默认会启动 Studio 与公开站构建；本树尚无 `core-schema/dist`，且工作树端口段曾触发容量保护。仅新增 `PSB_VISUAL_SCOPE=block-review` 配置过滤，用同一视觉入口收集 review 配对/隔离测试，不启动服务、不分配端口；默认完整视觉配置保持原样，阈值 `0.002` 不变。
- review helper 只允许 `fp-new-25` / `wf-old-03`，读取 draft 清单与只读原档，用正式 schema、结构校验、规范 digest、声明字节数和 SHA 逐项核验。仅返回 HTML/CSS 与元信息；script 仅做摘要且不进入适配束。先写 helper 拒收测试。
- 配对视口两边独立 context、相同内容占位/本地测试图、禁止 JS、拦截全部网络请求；等待 `document.fonts.ready` 和每个 image 的 `decode()` settled。截图仅写测试附件，不更新既有基线；Chromium PNG 必须由既有测试库可靠比较。
- 浏览器验证中性骨架及 A/B 插入、移除、调序、重复实例的 computed style 与 id/ARIA/SVG/动画/变量隔离；失败先修正 AST 等价改写或明确拒收，不加视觉遮挡补丁。
- `html`/`:root` 与 `body` 折叠到同一实例根时，仅当根属性只有一个明确的根值声明，且没有相关 shorthand/`all` 覆盖时，才将根级 `body { property: inherit }` 解析为该值；混合选择器、条件上下文不一致或候选歧义一律复用 `block.adaptation_unsupported` 拒收。修复不添加 DOM，也不改变声明顺序。
 实现当前进一步收窄为精确 `body { line-height: inherit }` 与同一 media/supports/container/layer 上下文中唯一的 `html`/`:root` unitless 或 `normal` 声明；动态值、`font`/`all` 覆盖及其它根级 `inherit` 均 fail closed。
- 文件边界仅增加 helper 测试、review 支撑与最小视觉配置；依赖保持已批准锁定版本，不增依赖。提交切片写作建议但不执行；回滚按本片精确差异撤销，不 reset/clean、不改继承交付/W14/原始归档。字体与设计稿许可未知仍是视觉验收/准入阻断。
