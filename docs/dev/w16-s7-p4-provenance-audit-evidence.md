---
title: W16 S7 P4 本地来源与许可事实盘点证据说明
summary: 101 项板块的复制链、设计来源、许可、字体、脚本、人工视觉与生产准入证据分级与复算结果；明确 source.verified 只证存在与 SHA，不证来源与许可；不发布官方组合
status: living
updated: 2026-11-08
sources:
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/template-contract.md
  - docs/specs/data-model.md
  - docs/dev/w16-s2-provenance-audit.md
  - docs/dev/w16-s2-provenance-matrix.json
  - docs/dev/w16-s7-acceptance-matrix.json
  - docs/dev/w16-s7-p4-provenance-audit-matrix.json
  - docs/dev/w16-s3-batch-matrix.json
  - docs/dev/w16-s3-batch-risk-audit.json
  - docs/dev/w16-s2-font-inventory.json
  - docs/dev/w16-s2-script-findings.json
  - docs/dev/w16-s3-batch-visual-sampling.md
  - docs/dev/w16-s7-strong-evidence.md
  - apps/site-runtime/style-families/black-gold/family.json
---

# W16 S7 P4 本地来源与许可事实盘点证据说明

## 0. 结论边界

本文件汇总 101 项板块的来源、许可、字体、脚本、人工视觉与生产准入事实。逐项明细以 `docs/dev/w16-s7-p4-provenance-audit-matrix.json` 为唯一权威；本文件只解释口径、汇总结果与缺口。

本轮**没有**判定许可、批准资产、发布官方组合、修改生产 registry、改变生产准入或处理 P3。**P3 未处理、S7 整体未完成、生产未放行。** `black-gold` 仍为 `quarantined`，0 blocks / 0 compositions / 0 fonts。

## 1. 范围、边界与方法

- 工作树：`E:/project/code/Photography/w16-s7-p4-provenance-audit`；分支 `feat/p-w16-s7-p4-provenance-audit`；基线 HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- 主清单：以 `docs/dev/w16-s7-acceptance-matrix.json` 的 101 个 `blockId` 为准；以 `docs/dev/w16-s3-batch-matrix.json`、`docs/dev/w16-s2-provenance-matrix.json` 交叉核对。不重新拉名单，不从目录扫描反推分类。
- 本轮复算：归档 `index.html` / `style.css` / `script.mjs` 的 SHA-256；草稿 `provenance.sourceSha256` 与归档字节；草稿 `digest`（按 `packages/templates/src/family.ts:139` 的规范重算）；适配 `index.html` / `style.css` 与 `adaptation.json` 记录；拒绝记录 `rejection.json`。
- 只读边界：未访问其他工作树、仓外路径或网络；未执行导出脚本；未下载或安装字体；未运行 E2E、视觉、桌面或性能测量；未修改业务代码、测试、registry、保护资产、依赖、锁文件、冻结规格或既有 ADR。
- W14 复刻稿段：S2 矩阵记录的 `apps/site-runtime/templates/<preset>/layouts/...` 路径在当前工作树 **101/101 不存在**；本轮按边界未访问其他工作树或仓外路径，因此 W14 侧复制链只能引用既有记录，不能在本轮独立复算。这一限制不否定 S2 的既有记录，也不把它升级为本轮复算。

## 2. 证据分级与 `source.verified` 的确切含义

矩阵对每个维度使用显式等级：

| 等级 | 含义 |
| --- | --- |
| `repo-verified` | 本轮在仓库内重新读取或计算得到的事实（存在性、SHA-256、digest、字段值） |
| `recorded-in-repo` | 仓库内既有矩阵/审计文档记录了结论，本轮只读取，未重跑其测量或外部核验 |
| `declared-only` | 文件内自述（如 `source.origin='exported-design'`），无独立证据 |
| `unknown` | 证据不足，保持未知，不推定、不升级 |
| `not-found` | 在本工作树检索未见；不推断仓外是否存在 |
| `not-applicable` | 该维度不适用（如拒收项无适配产物、无脚本块无脚本审阅） |

`source.verified=true`（S7 矩阵字段）与矩阵中的 `sourceVerification` 只证明：

1. 源文件存在；
2. 字节 SHA-256 与归档 `block.json` 的 `source.sha256` 一致（101/101）；
3. 草稿 `provenance.sourceSha256` 与实际归档字节一致（101/101）；
4. 草稿 `digest` 按规范重算一致（101/101）；
5. 对 85 个 adapted 项，适配记录的来源 SHA、适配产物 SHA 与归档清单 SHA 一致（85/85）。

它**不证明**：设计来源或作者、设计稿许可或授权、字体文件或许可、人工源稿视觉验收、生产准入或官方组合资格。

## 3. 复制链复算结果

### 3.1 本轮可复算的三段

| 段 | 检查 | 结果 | 证据 |
| --- | --- | --- | --- |
| 归档 → 声明 | 实际 `index.html` / `style.css` / `script.mjs` SHA vs 归档 `block.json#source.sha256` | **101/101 一致** | 矩阵 `blocks[].copyChain.archive` |
| 归档 → 草稿 | 实际归档 SHA vs 草稿 `provenance.sourceSha256` | **101/101 一致** | 矩阵 `blocks[].copyChain.draft.sourceShaMatchesArchive` |
| 草稿 digest | 按规范重算 vs `block.json#digest` | **101/101 一致** | 矩阵 `blocks[].copyChain.draft.digestMatchesThisRound` |
| 归档 → 适配 | 适配记录来源 SHA、适配产物 SHA、归档清单 SHA | **85/85 一致**（每个 adapted 项三项检查） | 矩阵 `blocks[].copyChain.adapted.checks` |
| 拒收记录 | `rejection.json` 存在且诊断可读 | **16/16** | 矩阵 `blocks[].rejection` |

归档共 **315** 个文件：101 `block.json` + 101 `index.html` + 101 `style.css` + 12 `script.mjs`。草稿共 **101** 个文件（每个目录只有 `block.json`）。适配树共 **272** 个文件：1 个 README + 85×3（`index.html`、`style.css`、`adaptation.json`）+ 16×1（`rejection.json`）。

### 3.2 W14 复刻稿段只能引用记录

`docs/dev/w16-s2-provenance-matrix.json` 记录 101/101 的 W14 复制链：归档 = W14 复刻稿，html/css/script 三方 SHA 一致，`origin.status='proven'`，`origin.scope='file-copy-chain-only'`。

本轮在**当前工作树**检查这些 `copiedFrom` / `w14Css.path` / `w14Script.path`：**101/101 的 HTML 路径不存在**，CSS 与 12 个脚本路径同样不存在。原因是当前工作树的 `apps/site-runtime/templates/` 是 W16 预设集，不含 S2 记录中的 `feature-plate` / `headline-monolith` / `waterfall-atlas` 复刻稿。按任务边界，本轮不访问其他工作树或仓外路径，因此：

- W14 段证据等级：`recorded-in-repo`；
- 本轮可独立复算：归档↔草稿↔适配三段（101/101 + 85/85）；
- **不得**把 S2 的 W14 记录写成「本轮已复算」；
- 若后续需要独立复算 W14 段，需要可访问的 W14 树或等价证据包（见 §11 `w14-replica-source-access`）。

### 3.3 复制链不等于设计来源与许可

`file-copy-chain-only` 的含义是「文件从哪复制来」，不是「设计原稿由谁创作、以什么许可提供」。S2 审计已把这两层分开；本轮保持该界限，没有把复制链通过写成来源已证或许可已证。

## 4. 设计来源

| 维度 | 结果 | 说明 |
| --- | --- | --- |
| 声明来源 | **101/101** `source.origin='exported-design'` | 来自归档 `block.json#source.origin`，是文件内声明 |
| 独立来源证据 | **0/101** | 归档目录只有 `block.json` / `index.html` / `style.css` / `script.mjs`；无原始导出包、截图、作者、导出时间或授权文件 |
| S2 分级 | `designOrigin.status='declared-only'` 101/101 | `docs/dev/w16-s2-provenance-matrix.json#blocks.<id>.origin.designOrigin` |
| 本轮结论 | **仅声明，未独立验证** | 不得把 `exported-design`、复制链或 registry 登记当作设计来源证明 |

## 5. 许可

### 5.1 总体结论

**101/101 设计稿许可仍为 `unknown`；identified = 0；approved = 0。** 本轮只记录「找到什么、适用范围是什么、是否独立可证」，不作法律判断，不把任何 `unknown` 升级为 `identified` 或 `approved`。

### 5.2 仓库内可见的许可材料与适用范围

| 材料 | 位置 | 覆盖范围 | 不能证明什么 |
| --- | --- | --- | --- |
| Tailwind 工具链横幅 | 每个归档 `style.css:110`，101/101 | Tailwind v3.4.17 编译产物工具链（MIT） | 不覆盖设计稿、字体或图标资产 |
| 仓库代码许可 | `LICENSE:1`（AGPL-3.0）；`README.md:59` | 代码仓库 | 不覆盖设计稿、导出资产或字体 |
| 权利保留声明 | `apps/site-runtime/design-exports/hl-new-60/index.html:102` | 仅 `hl-new-60` | `© 2025 MONOLITH ARCHIVE — ALL RIGHTS RESERVED` 是权利保留，不是许可；需单独授权 |
| 归档内许可文件 | 0 个 `LICENSE*` / `COPYING*` | — | 无逐资产许可文件 |
| 草稿许可字段 | 101/101 `provenance.license.status='unknown'` | 全部 | 草稿注记只记录工具链/代码许可，不构成设计稿许可 |

设计稿授权/许可、字体许可与图标资产许可均未随档；生产准入前需要站长提供或确认替换方案。

## 6. 字体与字形

| 家族 | 引用数 | 涉及块 | 本地文件 | 许可 | 闭包相关 |
| --- | ---: | ---: | ---: | --- | --- |
| Space Grotesk | 404 | 101 | 0 | `unknown` | 是 |
| Material Symbols Outlined | 87 | 67 | 0 | `unknown` | 是 |
| ui-sans-serif | 87 | 87 | 0 | 系统栈 | 否（不随包分发） |
| ui-monospace | 96 | 90 | 0 | 系统栈 | 否（不随包分发） |

本轮在归档 315 个文件中复算：

- 字体二进制（woff/woff2/ttf/otf）：**0**；
- 含 `@font-face` 的归档 CSS：**0**；
- 含 Google Fonts 外链（`fonts.googleapis.com` / `fonts.gstatic.com`）的归档文件：**0**；
- 字体许可文件：**0**。

适配记录：85/85 adapted 的 `fontStatus='unknown'`，`missingFontEvidence` 为 `source` / `license` / `font-file` / `glyph-coverage`；16/16 rejected 为 `not-reached`。字体闭包**未成立**。不得据 Google Fonts 常识推定 OFL，也不得用系统字体或合成图冒充源稿等价。

Material Symbols Outlined 仅有 HTML class 引用，归档 CSS 无对应规则；67 块图标在缺字体时可能以字形名文本呈现。字体文件、许可、字重/可变轴与字形覆盖均需后续材料。

## 7. 脚本（证据面附注）

12 个归档含 `script.mjs`（`fp-new-25`、`fp-old-30`、`wf-old-03/04/05/06/09/12/13/14/15/16`）。静态审阅结论：

- 0 网络请求、0 动态执行（eval / new Function / 动态 import）、0 存储访问；
- 12/12 使用全局 DOM 查询；3 份含 `innerHTML` 写入；5 份非 passive wheel 劫持纵向滚动；
- 12 份 `index.html` 均无 `<script>` 引用，脚本是分离外挂文件；
- 来源注释未给出原始文件路径、作者或许可，逐字来源不可证。

结论只能是 `static-review-complete`；**不是** `approved` / `safe-to-run`。适配记录中 12/12 `scriptLoaded=false`、`scriptStatus='excluded-static-audit-only'`；本轮未执行任何脚本。

## 8. 人工源稿视觉

| 项 | 数量 | 说明 |
| --- | ---: | --- |
| 自动像素配对样本 | 2（`fp-new-25`、`wf-old-03`） | 1366×900 首屏，`pixelDiffRatio=0`，阈值 `0.002` |
| 人工源稿视觉完成 | 0 | 本轮未做人工验收 |
| 未执行 | 99 | 无自动化像素配对，也无人工结论 |
| 生产视觉通过 | 0 | 不构成生产准入 |

自动像素相等只说明两块在给定视口无像素差；它不等同人工源稿视觉验收，也不覆盖字体缺失、许可与 101 项逐项确认。

## 9. 生产准入与官方组合门槛

| 事实 | 值 | 出处 |
| --- | --- | --- |
| 生产准入状态 | 101/101 `blocked` | S7 矩阵与逐项矩阵 |
| 生产 registry blocks | 0 | `apps/site-runtime/style-families/black-gold/family.json` |
| 生产 registry compositions | 0 | 同上 |
| 生产 registry fonts | 0 | 同上 |
| `provenance.status` | `quarantined` | 同上 |
| `license.status` | `unknown` | 同上 |
| 官方组合名单 | 未发布 | D-228 门槛未满足 |
| 生产 approved | 0 | 本轮未登记任何 approved |
| `family.json` SHA-256 | `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6` | 本轮复算 |

`ADR-0078`（D-228）与 `docs/specs/template-contract.md` §16.3 要求：来源、许可和资产审核完成前，不发布官方组合名单，不把板块登记为 approved，不生成生产可安装的官方组合配方。本轮没有关闭该门槛。

## 10. 16 个拒收项

| 原因 | 数量 | 板块 |
| --- | ---: | --- |
| `html-reference` | 15 | `fp-new-01`、`fp-new-02`、`fp-new-14`、`fp-new-16`、`fp-new-21`、`fp-new-42`、`fp-new-43`、`fp-new-46`、`fp-old-18`、`fp-old-19`、`fp-old-22`、`fp-old-23`、`fp-old-27`、`fp-old-29`、`hl-new-60` |
| `selector-global` | 1 | `fp-new-15` |

- 16 项保持 `adaptation-rejected`，**不作为成功输入、review 构建输入或生产候选**；本轮不升格、不重判。
- `reviewBuild` 对拒收项仍为 `not-applicable`；拒收项的 `source` / `draft` 仍存在且 SHA 一致，但这只证明拒收记录引用的源字节，不改变拒收结论。
- 处置记录（是否重试适配、是否保留）需主对话/站长决定，见 `rejection-disposition-decision`。

## 11. 缺口与最小补充材料

| 缺口 | 影响块数 | 归属 | 最小材料 |
| --- | ---: | --- | --- |
| 设计来源独立证据缺失 | 101 | 站长 + 后续审核 | `design-source-evidence`：原始导出包、HTML/CSS/脚本、截图、作者与导出时间 |
| 设计稿许可未知 | 101 | 站长 | `design-license-or-authorization`：许可文件或授权说明，明确使用范围与再分发条件 |
| Space Grotesk 字体文件缺失 | 101 | 站长 + 后续资产阶段 | `space-grotesk-font-package`：woff2/ttf/otf、字重/可变轴、版本 |
| Space Grotesk 字体许可未知 | 101 | 站长 | `space-grotesk-font-license`：自托管/再分发条件 |
| Space Grotesk 字形覆盖未知 | 101 | 后续资产阶段 | `space-grotesk-glyph-coverage`：实际文案覆盖证明或子集方案 |
| Material Symbols 资产缺失 | 67 | 站长 + 后续资产阶段 | `material-symbols-font-package`：字体文件或替代图标方案 |
| Material Symbols 许可未知 | 67 | 站长 | `material-symbols-font-license`：再分发条件 |
| 人工源稿视觉未执行 | 101 | 站长/人工验收 | `human-source-visual-review`：逐项或约定抽样的源稿视觉记录 |
| W14 复制链本轮不可复算 | 101 | 主对话/后续审核 | `w14-replica-source-access`：可访问的 W14 树或等价证据包 |
| 16 项拒收处置未定 | 16 | 主对话 | `rejection-disposition-decision`：保持拒收或后续处置记录 |
| 生产准入与官方组合门槛 | 101 | 站长 + 后续 ADR | `production-admission-decision`：逐资产来源/许可/审核结论、官方组合名单与 registry 变更 |

这些材料不是「本轮已缺、必须立刻补」的催办清单，而是 D-228 门槛关闭所需的最小输入；没有它们，任何「官方组合可发布」的结论都缺少证据。

## 12. 计数总表与证据入口

| 指标 | 值 |
| --- | ---: |
| 板块总数 | 101 |
| adapted | 85 |
| rejected | 16（15 `html-reference` + 1 `selector-global`） |
| 分区 | a1 49 / a2 23 / a3 29 |
| 本轮归档 SHA 一致 | 101/101 |
| 本轮草稿来源 SHA 一致 | 101/101 |
| 本轮草稿 digest 一致 | 101/101 |
| 本轮适配 SHA 一致 | 85/85 |
| 设计来源独立已证 | 0 |
| 许可 unknown | 101 |
| 许可 identified / approved | 0 / 0 |
| 字体闭包成立 | 0 |
| 字体状态 unknown / not-reached | 85 / 16 |
| Material Symbols 涉及块 | 67 |
| 自动像素配对 / 人工视觉完成 / 未执行 | 2 / 0 / 99 |
| 生产准入 blocked | 101 |
| registry blocks / compositions / fonts | 0 / 0 / 0 |
| `provenance.status` | `quarantined` |

逐项证据入口：`docs/dev/w16-s7-p4-provenance-audit-matrix.json`（每项含 `sourceVerification`、`copyChain`、`designOrigin`、`license`、`fonts`、`script`、`humanSourceVisual`、`productionAdmission`、`rejection`、`gaps`、`requiredMaterials`、`evidenceSources`）。

## 13. 本轮验证与未执行项

- 矩阵生成器自检：428 项检查，0 失败，0 mismatch；101 项唯一，85/16 分类一致，拒绝原因 15+1 一致，registry 0/0/0 `quarantined`。
- 文档门禁、空白字符、保护资产与依赖版本复核结果见 `docs/dev/w16-s7-p4-provenance-audit-handoff.md` §5；该表记录真实命令与退出码。
- **未运行**：`pnpm check`、`pnpm test`、`pnpm test:e2e`、`pnpm test:visual`、`pnpm test:desktop`、`pnpm perf:measure`、构建与打包。原因是本轮无代码改动且任务书明确禁止测试与性能门禁；**B-02 未判**。

**本轮状态：本地来源与许可事实盘点完成，等待主对话独立验收。P3 未处理、S7 整体未完成、生产未放行。**
