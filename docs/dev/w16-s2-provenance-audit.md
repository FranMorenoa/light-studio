---
title: W16 S2 来源、许可、字体与脚本审计
summary: 101 项复制链与设计来源区分、许可与字体缺口、12 份脚本静态审查、pageKinds 审定与 101 份草稿校验结论；含 S3 输入、缺失证据与逐项阻断
status: living
updated: 2026-11-03
sources:
  - docs/dev/w16-s2-cost-execution-plan.md
  - docs/dev/w16-s2-design-exports-evidence.json
  - docs/dev/w16-s2-provenance-matrix.json
  - docs/dev/w16-s2-font-inventory.json
  - docs/dev/w16-s2-script-findings.json
  - docs/dev/w16-s2-draft-verification.json
  - docs/dev/w16-s2-pagekinds-a1.json
  - docs/dev/w16-s2-pagekinds-a2.json
  - docs/dev/w16-s2-pagekinds-a3.json
---

# W16 S2 来源、许可、字体与脚本审计

本文件是只读审计与草稿校验的正稿。结论按证据分级：**已证 / 仅声明 / 未知**。本阶段没有执行任何源稿脚本、没有联网、没有下载字体、没有修改原始档案；也没有做 S3 适配与视觉验收。

## 0. 结论摘要

- 101 份 v3 清单草稿（`apps/site-runtime/block-drafts/<id>/block.json`）逐份通过 `BlockManifestSchema`、`validateBlockManifestStructure`、`computeManifestDigest` 与源字节三方核验：**101/101 通过**（`docs/dev/w16-s2-draft-verification.json`）。
- **复制链已证 101/101**（归档 = W14 复刻稿，html/css/script 三方 sha256 一致）；**设计来源仍为声明级**（`source.origin='exported-design'`，原始导出包、截图与授权未随档）。
- **许可 101/101 仍为 `unknown`**：只找到 Tailwind 工具链 MIT 横幅、代码仓库 AGPL-3.0 与 1 处版权保留声明，均不构成设计稿许可。
- **字体闭包不成立**：Space Grotesk 404 处 / 101 块、Material Symbols Outlined 87 处 / 67 块，均无字体文件、无 `@font-face`、无外链、无许可；`ui-sans-serif` / `ui-monospace` 为系统栈。
- **12 份脚本静态审阅完成**：0 网络请求、0 动态执行、0 存储访问；12/12 使用全局 DOM 查询，5 份非 passive wheel 劫持纵向滚动。结论只能是 `static-review-complete`，**不是** `approved` 或可执行准入。
- **生产族根未变**：`black-gold` registry 仍为 0 块、0 组合、0 诊断；`family.json` 本轮无写入；草稿目录不在 registry 扫描范围内。
- 本阶段相关**用户待拍板项：0**。缺失证据均有归属（S3 / 站长 / 主对话），不伪装成已决事项。

## 1. 范围与六种状态

| 状态 | 本轮结论 | 证据 |
| --- | --- | --- |
| ① 首批名单 | 101 项（P1 已确认），逐项一一对应 | `w16-s2-cost-partitions.json`、101 份草稿 |
| ② 档案复制一致性 | 101 目录 / 315 文件 / 2,719,302 字节，零差异 | `w16-s2-design-exports-evidence.json` + 本轮复测 |
| ③ 来源/许可/脚本证据 | 复制链已证；设计来源仅声明；许可未知；脚本只读审阅完成 | 本文件 + 三个机读附件 |
| ④ 草稿形状与摘要正确性 | 101/101 通过 schema、结构、digest、源字节 | `w16-s2-draft-verification.json` |
| ⑤ 适配与视觉验收 | **未做**（S3 起） | 不在本轮产物中 |
| ⑥ 生产准入 | **未做**；生产清单仍为空 | registry 0 块；`family.json` 未改 |

纪律：复制一致不等于设计来源已证；用户确认首批名单不等于确认许可；“未发现危险语句”不等于脚本安全准入。

## 2. 复制链与来源分级

对 101 个 id 逐块核验：

- 归档 `block.json.source.copiedFrom` 指向的 W14 文件存在，html/css/script 的 sha256 与归档、W14 原件、证据 JSON 四方一致：**101/101**。
- W14 对应模板的 `template.json.pageLayouts[]` 中存在该 layout，`kind` 与归档 `block.json.kind` 一致：**101/101**（0 不一致、0 查不到）。
- 因此可下结论：**归档 = W14 复刻稿的复制链已证**；但这只证明“文件来自哪里”，不证明“设计原稿由谁创作、以什么许可提供”。

分级结论：

| 级别 | 结论 | 数量 |
| --- | --- | --- |
| 文件级复制链 | 已证（W14 原件 + 三方摘要） | 101 |
| 设计来源 | 仅声明（`origin='exported-design'`；原始导出包/截图/授权未随档，未读取仓外 `w14-scratch`） | 101 |
| 用户确认 | 仅确认 101 项进入首批名单（P1），未确认设计归属与许可 | 101 |
| 许可 | `unknown` | 101 |

机读真源：`docs/dev/w16-s2-provenance-matrix.json`（`origin.scope = file-copy-chain-only`、`designOrigin.status = declared-only`）。

## 3. 许可审计

- 101/101 草稿 `provenance.license.status = unknown`；B1 的证据注记已串行合并进草稿（仍为 `unknown`，未升级，未写 `confirmed/approved`）。
- 唯一逐块可见的许可是 Tailwind 编译横幅：`style.css:110`（`tailwindcss v3.4.17 | MIT License`）。它覆盖工具链产物，不覆盖设计稿。
- W14 `LICENSE:1` 为 AGPL-3.0，`README.md:59` 明示“代码以 AGPL-3.0 发布”；这是**代码仓库许可**，不能当设计稿或字体许可。
- W14 `apps/site-runtime/templates/*` 与 `apps/site-runtime/blocks/*` 下未找到 LICENSE/COPYING/许可声明。
- `hl-new-60` 的 `index.html:102` 有 `© 2025 MONOLITH ARCHIVE — ALL RIGHTS RESERVED`：这是权利保留声明，不是许可；该块需站长单独授权。

**阻断**：生产准入前需站长提供设计稿授权/许可（101 项）。本轮不编造 `identified`。

## 4. 字体审计

| 家族 | 引用 | 涉及块 | 字重/样式 | 可变字体 | 文件 | 外链 | 许可 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Space Grotesk | 404 | 101 | 300/400/500/600/700 + italic | unknown | 0 | 0 | unknown |
| Material Symbols Outlined | 87 | 67 | 400/700（同元素 Tailwind 类） | unknown | 0 | 0 | unknown |
| ui-sans-serif | 87 | 87 | 系统栈 | 不适用 | 0 | 0 | 系统栈，不构成闭包缺口 |
| ui-monospace | 96 | 90 | 系统栈（500 来自工具类） | 不适用 | 0 | 0 | 系统栈，不构成闭包缺口 |

关键事实：

- 全树（W14 排除 `node_modules/.git` + 归档 315 文件）**0 个 woff/woff2/ttf/otf、0 个字体许可文件、0 个 `@font-face`、0 个字体外链 URL**。
- Space Grotesk 仅有 `font-family` 名称引用；无法确定静态/可变、axes、许可与可再分发性。
- Material Symbols Outlined 仅有 87 处 HTML class，无对应 CSS 规则、无字体资产、无许可；67 块图标目前只能显示为字形名文本或依赖未随档的外部资源。
- W14 记录提到原稿曾用外链 Google Fonts（Space Grotesk + Material Symbols），但归档未附 URL 与许可；**不得据 Google Fonts 常识推定 OFL**。

**阻断**：S3 字体闭包与视觉验收受阻（101 块的 Space Grotesk，67 块的 Material Symbols）；生产准入需站长提供字体许可或确认替换方案。机读真源：`docs/dev/w16-s2-font-inventory.json`。

## 5. 12 份脚本静态审查

覆盖 12/12，总 21,477 字节，sha256 与证据 JSON 一致。逐份摘要：

| id | 字节 | 主要行为 | 关键风险 |
| --- | --- | --- | --- |
| fp-new-25 | 520 | 指针视差 | 全局 `#parallax-bg`；与 fp-old-30 的 HTML/CSS 字节相同 |
| fp-old-30 | 520 | 指针视差 | 与 fp-new-25 同一全局 id，双实例只命中第一个 |
| wf-old-03 | 3151 | 列密度切换、筛选、模拟加载更多 | 全局 `.filter-btn` / `.masonry-item` / 多个 id；`innerHTML` 替换；与 06/09/14 共用类名 |
| wf-old-04 | 1939 | 密集模式、模拟加载更多 | 全局 `.photo-card`；`innerHTML`；加载时固化列表 |
| wf-old-05 | 1142 | 拖拽横滚、滚轮转横向 | `#gallery-container` 与 15/16 同名；非 passive wheel 劫持纵向滚动 |
| wf-old-06 | 1435 | 分类筛选 | 全局 `.filter-btn` / `.masonry-item`；与 03/09/14 共用类名 |
| wf-old-09 | 1533 | 分类筛选 | 与 03/06/14 共用类名；硬编码边框色工具类 |
| wf-old-12 | 2645 | filmstrip、滑块、进度读数 | 7 个全局 id；`.strip-item` 全局查询；循环内 `data-frame` 固定为 `FRAME 001` |
| wf-old-13 | 2749 | 滚轮横滚、轴表读数、密度切换、模拟加载 | 7 个全局 id；非 passive wheel；`#btn-fetch-more` 在 HTML 中不存在（死分支） |
| wf-old-14 | 3589 | 进度条、左右滚动、拖拽、滚轮、筛选 | 5 个全局 id + 全局 `.filter-btn` / `.photo-card`；非 passive wheel；`innerHTML` |
| wf-old-15 | 1127 | 拖拽横滚、滚轮转横向 | `#gallery-container`；非 passive wheel；脚本与 16 逐字节相同（仅首行 id 注释不同） |
| wf-old-16 | 1127 | 同上 | 同上 |

汇总：**0** 网络请求 / **0** 动态执行（eval、new Function、动态 import）/ **0** 存储访问；**12/12** 使用全局 DOM 查询；`innerHTML` 写入 3 份（03/04/13）；非 passive wheel 劫持 5 份（05/13/14/15/16）。

结构性发现：

- 12 份 `index.html` 均**没有** `<script>` 引用（0/12）：档案本身不能复现增强行为，脚本是分离的外挂文件。
- `wf-old-13` 的 `#btn-fetch-more` 死分支说明脚本与这份 HTML 可能并非同一版本。
- `fp-new-25` 与 `fp-old-30` 的 HTML/CSS 完全相同；`wf-old-15` 与 `wf-old-16` 脚本逐字节相同。
- 12 份 `Ported` 注释均未给出原始文件路径、URL、作者或许可；逐字来源不可证。
- 触摸设备上的拖拽/横滚行为未知；12 份均无 touch/pointer 事件。

**结论**：脚本全部为 `static-review-complete`，**不是** `approved/safe-to-run`。S3 至少要完成实例作用域化（id/class 命名空间与重复初始化防护）、滚轮策略复核（passive/opt-in）、用户内容禁用 `innerHTML`、脚本与 HTML 版本配对核验；S5 必须在无脚本时保留静态内容与中性骨架。机读真源：`docs/dev/w16-s2-script-findings.json`。

## 6. pageKinds 逐块审定

分布（101 项）：

| 原 category | pageKinds | 数量 |
| --- | --- | --- |
| detail-preset | `["detail-preset"]` | 58 |
| gallery | `["gallery"]` | 8 |
| gallery | `["gallery","custom"]` | 3 |
| gallery | `["gallery","home","custom"]` | 9 |
| custom | `["custom","home"]` | 22 |
| custom | `["custom"]` | 1 |

规则：原 `kind` 只作同块基线；不按批次目录硬推；最多 3 个用途；禁止五值全开；`detail-preset` 不扩宽；每次判定写 rationale 与结构信号。逐块记录见 `docs/dev/w16-s2-pagekinds-a1.json` / `a2` / `a3`。

主线程复核与决定：

- `fp-new-05`（原 custom）：单 `{{item.0.image}}` 是首件作品图槽，标题/按钮/特性卡均硬编码，不构成作品实体上下文；与 21 个 headline 单图 Hero 同口径，改为 `["custom","home"]`。
- `wf-old-02`（原 custom）：22 个固定 `item.0..21` 图槽、无 `{{#items}}` 循环、无控件；当前无法适配任意数量集合，保留 `["custom"]`，列为 S3/S4 绑定策略复核项（若 S3 改为循环，可再评估 `gallery`）。
- `fp-new-04`、`fp-new-47`、`fp-old-28`（原 detail-preset）：内容是 `{{#items}}` 多图集合流，与单作品详情语义冲突；按“保留原 kind 基线 + 标记”处理，全部登记 `["detail-preset"]` 并标 `kind-content-mismatch`。这 3 块在 S3/主对话复核前不得用于详情组合。
- 没有块全开五值；最大 3 个用途。

## 7. 101 份草稿校验

每份草稿：

- `manifestVersion=1`、`renderContractVersion=3`、`version=0.1.0`、`styleFamilyId=black-gold`、`familyVersion=0.1.0`、`category` = 原 kind、`name` = 原名。
- `provenance.status=quarantined`、`archiveBatch=w14-2026-10`、`archiveKey=design-exports/<id>`、`sourceSha256` 记录 html/css/script 原字节摘要；`license.status=unknown` 并带证据注记；无 `adapted` / `reviewedBy` / `reviewedAt` / `approved`。
- `inputs=[]`、`fonts=[]`、单个 `default` 变体、显式空 `paramsSchema`；没有发明参数、能力、降级或预览。
- `files` 只声明归档文件名（`index.html` / `style.css` / `script.mjs`）及原字节摘要；**草稿目录只有 `block.json`**，没有复制源文件，因此**不能直接 `loadBlock`**——这是刻意状态，不是遗漏。
- 所有 digest 由 `computeManifestDigest` 计算；`validateBlockManifestStructure` 与 loader 使用同一实现。

校验结果：101/101 通过 schema、结构、digest、源字节、证据条目；101 个草稿目录无多余文件；分片报告 `w16-s2-draft-verify-a1/a2/a3.json`，合并报告 `w16-s2-draft-verification.json`。

生产侧复核：

- `createBlockRegistry` 读取 `apps/site-runtime/style-families/black-gold`：`black-gold 0.1.0`，**0 块、0 组合、0 诊断**。
- `family.json` 本轮未写入（mtime 早于本会话开始；内容仍为 `blocks/compositions/fonts` 全空、provenance quarantined）。
- 归档复测：101 目录 / 315 文件 / 2,719,302 字节，逐文件 bytes/sha256 零差异。

## 8. S3 交接输入

S3 可直接消费：

1. 101 份清单草稿：`apps/site-runtime/block-drafts/<id>/block.json`（id、name、category、pageKinds、原字节摘要）。
2. 原档案：`apps/site-runtime/design-exports/<id>/`（只读）。
3. 逐块 pageKinds 与理由：`docs/dev/w16-s2-pagekinds-a1/a2/a3.json`。
4. 来源/许可矩阵：`docs/dev/w16-s2-provenance-matrix.json`。
5. 字体清单与缺口：`docs/dev/w16-s2-font-inventory.json`。
6. 脚本审查：`docs/dev/w16-s2-script-findings.json`。
7. 复制一致性证据：`docs/dev/w16-s2-design-exports-evidence.json`。

S3 必须遵守：

- 草稿 digest 是**源稿**摘要，不是适配产物摘要；S3 产出适配稿后必须重算文件摘要与清单 digest，不能沿用草稿值。
- 只有受审适配产物才能进入 `style-families/black-gold/blocks/<id>/<version>/`；`provenance.adapted` 只能在适配器版本与摘要真实产生后写入。
- 不得把草稿目录当可加载资源；不得让 registry 扫描 `block-drafts`。
- 字体文件与许可是 S3 的前置输入；本轮未下载、未子集化。
- 批次 D（`family.json` 增项）只由主对话在 S3 适配产物与站长确认后发布；**不得要求 S3 之前先填生产清单**。

## 9. 缺失证据与阻断（归属）

| 缺口 | 归属 | 阻断对象 |
| --- | --- | --- |
| 101 项设计稿授权/许可未随档 | 站长 | 生产准入（全部 101 项） |
| Space Grotesk 字体文件、字重/可变轴与许可 | S3 + 站长 | S3 字体闭包、视觉验收、生产准入（101 块） |
| Material Symbols Outlined 资产与许可 | S3 + 站长 | 67 块图标渲染、生产准入 |
| 12 份脚本的 Ported 来源、作者、许可与 HTML-脚本版本配对 | S3 | S5 脚本增强启用；当前不可执行、不可准入 |
| 固定引用块（如 `wf-old-02` 的 `item.0..21`）的绑定策略 | S3/S4 | 该块能否用于可变数量集合 |
| 3 个 `kind-content-mismatch` 块的最终 category/pageKinds | S3 + 主对话 | 详情组合可用性 |
| 适配产物与视觉配对基线 | S3 | ⑤ 适配与视觉验收、生产准入 |
| 族快照的实际安装写入 | 后续 S1/S2 接线 | 用户项目离线构建 |
| P2/P3/P4 政策 | 主对话 | 仅各自对应的降级发布、旧资产退出、官方组合政策；不阻断本阶段 |

明确未做：S3 适配、视觉验收、SSR、内容绑定、Studio、旧资产退场、用户项目快照写入、zod 移除、生产 `family.json` 填充。

## 10. 复现方式

- 草稿生成与校验：`node <OS 临时目录>/w16-s2-cost/gen-drafts.mjs --partition a1|a2|a3`；只读复核 `--verify-only [--partition aN] --out <path>`；许可证据合并 `--merge-audit`。
- 结构画像：`node <OS 临时目录>/w16-s2-cost/profile-blocks.mjs --partition a1|a2|a3`。
- 临时工具不入仓；算法与边界见 `docs/dev/w16-s2-cost-execution-plan.md` 附录 A。机读证据 JSON 是权威产物。
- 归档复测与 registry 复核为一次性只读命令，结果已记录于本文件 §7。
- 本轮未运行 e2e / visual / desktop；未改夹具，故未跑 `fixtures:verify`。
