---
title: W16 S7 P5 本地派生资产与系统字体策略
summary: 未随附字体的导出块走用户批准的系统字体栈派生与本地 SVG 图标派生；本地生成图只做显式标注的示例内容；review-only 资源与示例资产物理隔离于生产 registry，生产准入与 ADR-0078 门槛不变
status: accepted
date: 2026-11-17
deciders: 站长（产品方向 AAAA 确认）、工程（本 ADR 正式化）
sources:
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/dev/w16-s7-p5-local-media-fonts-plan.md
  - docs/ARCHITECTURE.md
---

# ADR-0080：W16 S7 P5 本地派生资产与系统字体策略

## 0. 状态与编号

主干 ADR 末号 0079，D 末号 D-229（D-229 已由本树未提交的迁移闭环批占用）。本 ADR 取 0080，登记 D-230（系统字体与本地图标派生）与 D-231（本地生成图示例资产）。本轮在单工作树实现并交付候选，未提交；不关闭 S7/W16，不触碰生产准入。

## 1. 缺口

S3 批量适配后，85 个已适配块全部 `fontStatus=unknown`：CSS 引用未随附的「Space Grotesk」，HTML 使用 Material Symbols 图标字体类但无字体文件，浏览器回退表现为正文默认字体与裸英文图标名。101 项来源/许可仍 `unknown`，生产 registry 仍 `quarantined` / 0/0/0。同时本机已有一批用户生成的示例照片（Qwen 本地生成），可以支撑一个真实可构建的示例站点，但此前没有落地路径。

这两件事如果停留在「等字体文件/等许可」，工程链路上的一切验证（预览、视觉、打包、离线）都被卡住；且 Material Symbols 的英文图标名会以裸文本形式出现在任何实际渲染里。

## 2. D-230：系统字体与本地图标派生

**结论：对 85 个已适配块建立显式启用、可复现的「系统字体栈 + 本地 SVG 图标」派生层；该派生是用户批准的新派生版本，不是源稿像素还原，也不闭合来源/许可事实。**

具体含义：

1. **替换范围**：仅替换已适配块派生 CSS 中未随附字体的家族名（当前事实清单：`Space Grotesk`，含 4 种声明形态）与 HTML 中 Material Symbols 图标 token（当前事实清单：51 个文件 18 个 token）。替换用 CSS/HTML 解析器逐声明/逐元素处理，不做全仓文本替换；解析不了或含变量引用的形态记 skipped 留因，不静默。
2. **字体栈语义**：声明带 mono 回落 → 系统 mono 栈；其余 → 系统 sans 栈。字号、字重、斜体、布局声明不动。不新增字体二进制、不新增字体网络请求、不把系统字体复制进安装包。
3. **图标实现**：18 个 token 用本地 SVG 几何实现（viewBox 24×24、`currentColor`、`1em` 尺寸随原字号类、装饰图标 `aria-hidden`），保留原元素类名/属性与父级交互结构；未知 token 必须整体失败并列出清单，不允许半套产物或裸英文兜底。
4. **事实语义不变**：派生元数据以独立字段（`derivation.fonts.sourceStatus='user-approved-system-substitution'`）记录；既有 `fontStatus` 字段语义、101 项 `licenseStatus`/`sourceStatus`、16 项拒收分类全部保持原值，不得把 unknown 改写为已闭合。
5. **隔离**：派生产物落在 `apps/site-runtime/review-assets/system-fonts/`，不在 `style-families/` 扫描根内、不进生产 loader/registry、不进打包资源闭包（打包校验按 D-228 既有隔离复核）。派生层是新子路径导出 `@psb/templates/block-derivation`，不进根 barrel；`adaptBlock`/`localizeFonts` 默认行为零变化。
6. **review-only**：派生块预览页为静态 review 页（`purpose=review` 标注），只用于工程验证与主对话看图复验，不是生产构建产物，不构成 P4 准入。

## 3. D-231：本地生成图示例资产

**结论：本机生成图只作为显式标注的示例内容进入一个独立的示例站点项目；来源全量清单化、源目录只读、原图不进仓不进安装包；不冒充真实摄影作者经历。**

具体含义：

1. **来源清单**：54 张 PNG + 54 份 sidecar 全量登记（相对名、字节、SHA、尺寸、aspect、模型/提示词/seed 等，缺字段记 unknown）。本批图片来源为用户本地生成（qwen-image-local），登记为用户来源与使用确认；不据此宣布已完成平台条款独立核实，不改 P4 历史矩阵。
2. **进入方式**：示例项目 `examples/local-photo-site/` 使用仓库内预览级派生图（最长边 1600 的 WebP），项目内资产 SHA 以派生文件自身为准；原始 PNG 的 SHA/bytes 保留在清单中用于追溯。原始 54 张（约 135MB）不进代码仓、不进安装包。
3. **内容边界**：示例站的标题与文字明确标注为生成示例；模板的通用图片绑定读取项目自身 `content/`（assets.json → works → pages 模块引用），不得写死任何机器绝对路径；用户自有图片流程不受影响。
4. **构建与隔离**：示例站用既有正式模板与既有构建函数（`runBuild`）产出静态站，属「用户自建组合」范畴（ADR-0078 §3.4），不构成生产准入或官方组合名单；quarantined 导出块的演示只走既有 review-only 链。
5. **只读与幂等**：源目录全程只读（不移动/删除/重命名原件）；清单、选图、派生、构建全部可重复，失败不损坏既有产物、不写用户项目。

## 4. 下游影响与最小同步

| 文件 | 变化 |
| --- | --- |
| `docs/architecture/packages.md` §5.5 | 追加 `@psb/templates/block-derivation` 子路径增补记一行 |
| `docs/ARCHITECTURE.md` §2/§13 | 追加 D-230、D-231 与 Round 75 |
| `docs/ROADMAP.md` §2/§4.5 | 记录本批交付事实；S7 不勾选 |

明确不动：`docs/specs/*.md` 全部冻结正文零改动（派生层是新增显式能力，不改变既有契约语义）；`data-model.md`/`template-contract.md` 的 registry/quarantine 门槛原样；diagnostics 表不新增 code（派生失败的诊断只存在于派生层返回值，不进产品检查规则）。

## 5. 执行门槛（保持 ADR-0078）

1. 生产 registry 维持 `quarantined` / 0 blocks / 0 compositions / 0 fonts；本 ADR 不登记任何 approved 资产、不发布官方组合名单。
2. 来源/许可/人工源稿视觉三项继续 `unknown` / 开放；派生产物与示例站不作为任何一项的证据。
3. S7 与 W16 不因本 ADR 关闭；安装器/SmartScreen 人工验收等事项归属不变。

## 6. 验证与回滚

**验证**：派生确定性（默认单测重派生逐 bytes 比对）、101 块分类保持、保护面 693 文件硬值、registry 0/0/0、断网浏览器实跑、示例站真实构建产物；全部命令 EXIT 与日志在执行封存目录。

**回滚**：全部改动为新增文件 + 已列名文件的最小增量行，逐文件逆 hunk 可回退；仓外副本做双向补丁往返验证；不使用 HEAD 覆盖继承成果。

**取代方式**：若未来字体文件/许可证据到位，新增 ADR 登记字体闭包策略并取代 D-229 的替代栈方案，不就地改写本文。
