---
title: W16 S3 CSS/HTML/字体适配与隔离证据
summary: 代表性 review-only 板块的 AST 适配、命名空间隔离和独立视觉配对证据；不代表生产准入
status: living
updated: 2026-11-04
sources:
  - docs/dev/w16-s3-strong-execution-plan.md
  - docs/dev/w16-s2-master-acceptance.md
  - docs/dev/w16-s2-provenance-audit.md
  - docs/dev/w16-s2-design-exports-evidence.json
  - docs/dev/w16-s2-font-inventory.json
  - docs/dev/w16-s2-script-findings.json
  - docs/adr/0066-w16-s3-adapter-dependencies.md
  - docs/adr/0067-w16-s3-adaptation-diagnostic.md
  - docs/adr/0068-w16-s3-adapter-diagnostic-result.md
---

# W16 S3 CSS/HTML/字体适配与隔离证据

## 1. 范围与结论

本轮基于 detached HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，工作树为
`E:\project\code\Photography\w16-s3-block-adaptation`。工作树自己的 `.lock` 由本执行对话持有，
PID 为 `66076`；没有触碰 W14 工作树或其锁。本轮不提交、不合并、不推送。

S3 已完成一套可复现的、纯内存 `adaptBlock(bundle, options): Result<AdaptedBlockBundle>` 适配路径：
CSS 使用 PostCSS、selector AST 和 value AST，HTML 使用 parse5 fragment AST；适配结果包含源/适配
HTML/CSS SHA-256、字体审计状态和脚本排除状态。review-only 视觉测试独立读取原始归档，适配侧
单独调用 API；适配结果只在隔离测试产物/内存中使用，没有写入正式 `style-families/black-gold/blocks/`。

本轮的自动化隔离和配对证据通过；这不等于人工视觉验收、字体闭包、设计稿许可、S2 最终生产准入、
S5 真实构建或 S7 终验完成。

## 2. 代表样本与选择理由

| 样本 | 选择理由 | 原始来源摘要 |
| --- | --- | --- |
| `fp-new-25` | 覆盖 Tailwind preflight/root、全局 CSS 变量、utility class、背景图 URL、字体/icon 引用和动画相关规则；适合验证新导出稿的根级收窄与资源摘要。 | `index.html` 6872 B / `style.css` 23309 B / `script.mjs` 520 B；HTML `9a6b6d069a007dbe5a4ce17199029a221656a9b5fcd1c59cb9b772b4838f7328`，CSS `3972c806768138c376e19c327473de14f9fdfd720217b82fe02fdad4d85671d7`，script `cc9c023f3b83fa5f849c5e2dc7cdf55e2b67456b5be16828bbd192268309db02`。 |
| `wf-old-03` | 覆盖旧导出稿的 gallery 全局 selector、utility 与 keyframe 结构、复杂绑定点和较大的未信任脚本风险；与 `fp-new-25` 形成新/旧来源的机制互补。 | `index.html` 8185 B / `style.css` 22711 B / `script.mjs` 3151 B；HTML `749a2e3fe9ff93491cd544332f9dfe38b66573cd4c7b06ee7da87e09eecd4158`，CSS `70fc5f3fcf3df30620359e1e96f6f866310f2a2de651ec630a5b2f382f24d416`，script `d6517a944a5ab4661c3d8352336fba5653e84fe34b3ba81d89668cff5dba560d`。 |

`fp-old-30` 与 `fp-new-25` 的 HTML/CSS 机制重复，本轮不重复计样本；`:is()`、`:has()`、`@property`、
SVG fragment、ARIA 多值引用和无法等价隔离的拒收边界由机制级单元测试覆盖。101 项首批名单保持完整，
没有因样本选择而缩水。

> 注：上表 `wf-old-03` CSS 摘要以视觉测试附件为准；源档案总复制一致性以
> `docs/dev/w16-s2-design-exports-evidence.json` 为准。

## 3. 实现与隔离边界

- `packages/templates/src/adapt-block.ts` 提供 `adaptBlock`；适配结果沿用既有 `Result`，拒收使用已登记的 `block.adaptation_unsupported`，不新增并行错误类型。
- `packages/templates/src/scope-css.ts` 使用结构化 CSS/selector/value AST，覆盖 `html`、`body`、`:root`、`*`、伪元素、selector list、嵌套 `:is()`/`:has()`、转义 utility、`@layer`、`@keyframes`、`@property`、自定义属性、`var()`、`url()`、`@font-face`、viewport 单位、fixed/sticky/rem 与 CSS ID 引用。
- 根级 `body { line-height: inherit }` 只有在同一上下文存在唯一、明确的 `html`/`:root` unitless 或 `normal` 值时才改写；动态值、混合选择器、shorthand/`all` 覆盖和其它无法证明等价的情形 fail closed。
- `packages/templates/src/namespace-html.ts` 使用 parse5 AST 改写 `id`、`for`、ARIA ID 列表、SVG `url(#id)`、片段链接、事件属性和实例标记，保持 DOM 绑定关系；不执行任意表达式、不生成装饰 DOM。
- `packages/templates/src/localize-fonts.ts` 只收集真实 family、权重/轴、`src` 和 `unicode-range`，不把系统字体或近似字体写成视觉等价；当前字体状态保持 `unknown`。
- 原始 `script.mjs` 只作 SHA/字节审计，视觉页面禁用 JavaScript、阻断网络和 service worker；脚本不进入 `AdaptedBlockBundle`。
- A/B 视觉场景使用独立 browser context、相同视口/DPR/本地测试图和静态内容；测试覆盖插入、移除、调序、重复实例、ID/ARIA/SVG/动画/变量及中性骨架 computed style。

## 4. 视觉配对结果

命令：

```text
PSB_VISUAL_SCOPE=block-review pnpm test:visual --reporter=json
```

实际结果：退出码 `0`；3 项通过、0 跳过、0 unexpected，Chromium `1.64.1`，视口 `1366×900`，
DPR `1`，门槛保持 `maxDiffPixelRatio=0.002`，未更新旧基线。

| 样本 | 适配 HTML SHA-256 | 适配 CSS SHA-256 | pixel diff ratio | 字体状态 | script loaded | 人工评审 |
| --- | --- | --- | ---: | --- | --- | --- |
| `fp-new-25` | `7cffa5b39b2cd1d8fb82b64c248d5caf603055083ae70e35eb55ff8484128168` | `2f9f1abb27e62867d35a7c7098a8729a660922c8cd7cd2364b9da255b69b4c4d` | `0` | `unknown` | `false` | 未完成 |
| `wf-old-03` | `c1e702385078b0d9b495d765016a5bb3ff80c8157146846cf7be905586d8c12f` | `cec446221cf39f18b0e8127a843dff4179f5b6ab1f484ad5cdd01be1944ec848` | `0` | `unknown` | `false` | 未完成 |

像素比对只证明本轮参考侧和适配侧在当前无脚本、无网络、缺字体替身状态下的截图一致；它不证明
字体授权、字形闭包、脚本安全或生产准入。

## 5. 字体、许可与生产准入

- S2 静态字体清单记录 `Space Grotesk` 404 处、`Material Symbols Outlined` 87 处；当前没有随档字体文件、具体版本、字重/可变轴、字形闭包或许可证据。
- 因证据不足，适配器不打包字体、不下载字体、不用系统字体或其它近似字体冒充一致；`fontStatus` 保持 `unknown`，字体闭包、人工视觉验收和生产准入继续阻断。
- 设计来源许可仍为 `unknown`（101/101）；不得把 W14 代码仓库许可证或工具链横幅当作设计稿许可。
- 正式 `black-gold` family 清单仍为 `blocks: []`、`compositions: []`、`fonts: []`，`provenance.status=quarantined`；生产 registry 保持 0 块、0 组合。
- 本轮没有发布批次 D、没有修改 `family.json` 的生产清单、没有把任何 `quarantined` 项改为 `approved`。

## 6. 命令与回滚

| 命令 | 结果 |
| --- | --- |
| `pnpm test -- tests/unit/templates/scope-css.test.ts` | 退出 `0`；1 文件、10 测试通过（先前定向复核）。 |
| `pnpm test -- tests/unit/templates/scope-css.test.ts tests/unit/templates/namespace-html.test.ts tests/unit/templates/localize-fonts.test.ts tests/unit/templates/adapt-block.test.ts tests/unit/templates/review-only-source.test.ts` | 退出 `0`；5 文件、22 测试通过。 |
| `PSB_VISUAL_SCOPE=block-review pnpm test:visual` | 退出 `0`；3 测试通过，两个样本 pixel diff ratio 均为 `0`。 |
| `PSB_VISUAL_SCOPE=block-review pnpm test:visual --reporter=json` | 退出 `0`；3 通过、0 跳过、0 unexpected；临时 JSON 已删除，附件中的两项 pixel diff ratio 均为 `0`。 |
| `pnpm typecheck` | 退出 `0`；TypeScript `6.0.3`。 |
| `pnpm check` | 最终退出 `0`；157 文件、1867 通过、1 跳过；lint 仅 3 条既有 Studio warning。收敛期间首次运行曾因 S3 新文件格式/类型规则失败，修正后最终通过。 |
| `pnpm docs:check` | 最终退出 `0`；10 条规则通过。首次运行因 `docs/README.md` 新 ADR/S3 文档索引缺口失败，补齐生成顺序与摘要后通过。 |
| `git diff --check` | 退出 `0`。 |

回滚只撤销本轮 S3 文件和精确文档 hunk：适配器、单测、视觉 review helper/配对测试、批准依赖、
ADR-0066～0068、S3 计划/证据以及路线图/架构轮次记录；不使用 `git reset`、`git clean` 或覆盖
S2 继承交付，不删除 W14/原始档案，不触碰其它工作树锁。依赖回滚须同步删除 adapter export、
三项直接依赖和仅由本轮引入的锁记录。

## 7. 后续性价比阶段交接

后续批量阶段可以复用 `adaptBlock`、review-only 校验和视觉配对结构，但必须逐项保留原始/适配
摘要、字体与许可状态、脚本静态审计和拒收诊断；不得把批量处理结果直接写入生产 registry。建议将
后续工作拆为三片互不冲突的写入范围：适配产物与摘要、代表性/抽样视觉证据、准入矩阵与站长确认记录。
批次 D、字体本地化、人工视觉评审和生产批准仍由主对话/站长按既有门槛另行处理。

