---
title: W16 S7 P6 全量资产审阅与离线证据集成证据说明
summary: review-only 批的 101/85/16 与 54/32 对账、2,215 项生成校验、断网浏览器 10 用例、打包闭包复核与保护面终态的全部实测数字；机器测量与人工验收分界
status: living
updated: 2026-11-17
sources:
  - docs/dev/w16-s7-p6-asset-review-plan.md
  - docs/dev/w16-s7-p4-provenance-audit-matrix.json
  - docs/dev/w16-s7-p5-local-media-fonts-evidence.md
  - docs/adr/0080-w16-s7-p5-local-derivation-policy.md
  - apps/site-runtime/review-assets/w16-s7-p6-asset-review/cross-index.json
---

# W16 S7 P6 全量资产审阅与离线证据集成证据说明

> 状态：单工作树 `w16-s7-p6-visual-provenance-integration`，分支 `feat/w16-s7-p6-visual-provenance-integration`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，暂存区为空，全部成果未提交。原始命令输出留存 `E:/project/code/Photography/_handoffs/w16-s7-p6-visual-provenance-integration-execution-20261117/logs/`（下文 `logs/…` 均指该目录，不在仓内）。
>
> **本阶段定位**：审阅准备与证据整合——不是法律审查、不是人工源稿视觉验收、不是生产准入、不是 S7/W16 阶段关闭、不是发布授权。

## 1. 用户声明 / 事实 / 推断分层

| 层级 | 内容 |
| --- | --- |
| 用户声明（2026-11-17） | ①设计导出由 Google Stitch AI 生成并允许用于本项目；②示例图片由 Qwen Image Local 本地生成并允许用于本项目。审阅页与交叉索引按此记录为「用户声明/用户授权」 |
| 不声称 | 平台条款已独立核实、第三方许可已取得、法律结论成立——审阅页单测断言页面不出现 approved 结论措辞 |
| 仓库内复算事实 | 101 块四级 SHA 链、草稿 digest、32 张 WebP 指纹、registry 快照（见 §3/§4） |
| 记录值（不重跑外部核验） | 54 张原始 PNG 与 54 份 sidecar 的 SHA/尺寸（P5 清单登记值；原始 PNG 在用户本机源目录，本轮零触碰） |
| 未验证/未决 | 人工源稿视觉 0/101、来源独立证据 0/101、许可 101/101 unknown、生产准入 101/101 blocked——全部维持 P4 口径，不由本批闭合 |

## 2. 交接基线复核（开工时，logs/00-*）

| 项 | 期望 | 实测 |
| --- | --- | --- |
| HEAD / 分支 / 暂存区 / 协调锁 | `ef29e085…` / 本分支 / 空 / 无 | 一致 |
| P5 冻结清单 | 3,116 项 / 聚合 `c79a435b…` | 本树逐项比对：P5 的 3,116 项 missing 0 / different 0 / extra 0；P5 清单数组按同算式复现 `c79a435b6188…` 逐字一致（logs/00-baseline-manifest.json；本树全视图 3,117 = 3,116 + 本阶段计划文档） |
| 保护面 | 693 文件 / 6678906 B / `e63840ce…` | 693 / 6678906 / `e63840ce4333…` 逐字一致（logs/00-protected-surface.txt；算式照抄 P5 封存脚本 protected-surface.mjs：文件 SHA 十六进制拼接后再哈希） |
| 包锁 | `pnpm-lock.yaml` SHA `b0433ec6…` 不变 | 装依赖前后各核一次一致；`pnpm install --offline --frozen-lockfile` EXIT 0，未改锁、未增依赖 |
| 清单口径补记 | — | 本树清单比 P5 多排除两类工具链运行时：链接树根的 `.git` 指针文件与 `.husky/_/`（pnpm install 时 husky 生成的运行时垫片，gitignored；`.husky/pre-commit` 等跟踪脚本保留在清单内） |

## 3. 里程碑 M1：交叉索引（M1 校验与独立复算）

生成器 `scripts/w16-s7-p6-asset-review.mjs`（Node 内置模块，零新依赖）：

- **生成时校验 2,216 项全过，失败 0**（fail-closed：任一失败不落盘；2,215 = 初版全量校验 + 1 项拒收处置一致性检查）。覆盖：101 块 ID 唯一、85/16 归属、拒收原因 15 `html-reference` + 1 `selector-global`、每块「归档 SHA ↔ 归档清单声明 ↔ 草稿 provenance 引用」三方一致、草稿 digest 规范重算（与 `packages/templates/src/family.ts` 同规范，等价实现已用 fp-new-01 逐字验证）、85 项「适配产物 SHA ↔ adaptation.json ↔ P4 矩阵 ↔ P5 派生 sourceSha」四点一致、85 项「派生 SHA ↔ derivation.json ↔ P5 manifest」三点一致、拒收 16 项「无适配产物 / 无派生目录 / 无预览页」、54/32/22 图像对账、registry `quarantined` / 0/0/0 且 SHA 与 P4 记录一致。
- **单测内独立复算**（不信任生成器自报）：`tests/unit/scripts/w16-s7-p6-asset-review.test.ts` 21 用例全过——101/101 归档 HTML/CSS SHA 与草稿 digest 重算、85/85 适配与派生 SHA 重算、32 张 WebP 盘上字节 SHA = `selection.derivedSha256` = `assets.json.sha256` 且审阅副本逐字节相等、101/101 原稿「无脚本标签 + 无外链引用」安全分类（附纯函数负向用例）、拒收项无伪造预览（含页面内嵌数据层断言）、产物无机器绝对路径、零远程 URL、零字体引用、两次构建逐字节一致、重复写盘幂等、外来文件拒绝覆盖、输出路径越界拒绝、真实输出目录与重生成逐字节一致。
- 原稿可安全预览分类：当前语料 **101/101 safe**（禁脚本沙箱前置条件全部成立）；「不可安全预览→显示文件清单与原因」分支由分类纯函数单测覆盖，当前语料不触发（如实记录）。

产物（`apps/site-runtime/review-assets/w16-s7-p6-asset-review/`，34 个文件 ≈ 7.0 MB）：`cross-index.json`（101 块 + 54 图 + registry 快照 + 校验报告）、`index.html`（数据内嵌自包含审阅页，350 KB）、`sample-images/*.webp` ×32（复制自示例项目，源不动）。

## 4. 里程碑 M2：离线审阅页

- 数据内嵌（`file://` 双击可用，无本地 fetch 跨源问题）；列表/详情/图像/缺口总表全部由 JS 以 DOM API 从内嵌 JSON 构建（无字符串拼 HTML）；搜索框、状态过滤、行按钮、详情面板、Esc 关闭全部为原生可聚焦元素（键盘可操作）。
- 详情三帧并列：原稿（`design-exports/<id>/index.html`）、适配稿（`block-adapted/<id>/index.html`）、P5 派生稿（`review-assets/system-fonts/<id>/index.html`，横幅版预览页以链接提供）；全部 `sandbox=""`（禁脚本、独立源）；页内说明「`{{item.*}}` 为归档/适配稿自带绑定占位，本页按字节展示、不注入内容、不伪造预览」。
- 拒收详情：仅拒收代码/原因/诊断与证据路径 + 「不提供任何伪造的适配或派生预览」；无 iframe。
- 边界文案逐项在页：用户声明（2026-11-17）、`license = unknown`、`declared-only`、生产准入 `blocked`、registry `quarantined`/0/0/0、人工源稿视觉 0/101、「不是法律审查/人工视觉验收/生产准入/阶段关闭/发布授权」。
- 双语示例站入口为相对链接（`../../../../examples/local-photo-site/site-project/dist/{zh-CN,en}/index.html`），在文件方式与服务方式下均真实可达。

## 2.5 事故与修复记录（git 元数据；工作区文件零损失）

冻结阶段在仓外基线副本建仓时发生一次 git 元数据事故：本树根部的 `.git` 是**链接工作树指针文件**，被 robocopy 一并复制进副本后，`git init` 沿指针解析到主仓共享元数据，后续「副本内」git 操作实际作用于本树注册的工作树元数据——分支被推进到 `c6082b0`（内容为副本 staging 的 P5 终态）、本树索引被覆盖。**真树工作区文件全程未被触碰**：事故后立即全量复算 3,159 项 / 聚合 `c1a71a14…` 与事故前逐字节一致（`logs/99-incident-worktree-intact-check.json`）。修复用一次 `git reset ef29e08`（mixed，不接触工作区文件）把分支与索引恢复到事故前精确状态；修复后 HEAD=`ef29e085…`、分支正确、暂存区空、134 修改集精确一致。事故提交 `c6082b0` 成为悬空对象（无害），reflog 完整保留。详见手记 §3.1。**2026-11-18 用户已追认该修复方式**（记录见手记 §3.1 追认记录）；事故提交保持悬空留查，不再做其他 git 动作。这是对「不运行 git reset」边界的一次刻意、可完整追溯的例外——该例外的目的是恢复继承成果而非覆盖它，恢复结果已由上述清单复算证明。

## 5. 里程碑 M3-a：断网浏览器实跑（EXIT 0，10/10）

配置 `playwright.w16-s7-p6-asset-review.config.ts`（本阶段专用；单静态服务 root=仓库根；端口取 `tests/ports.ts` 派生段 `presetPort(2)`，与 P5 的 0/1 槽零交集；实际跑 `PSB_TEST_PORT_BASE=4640`，端口 4646）。断网口径与 P5 相同：路由拦截一切非回环请求并 abort、计数；绑定占位 `{{…}}` 请求以 1px 透明 GIF 应答并单列计数（占位不是资源缺失）。

10 用例：①首页 1366×900（101 行全渲染、声明/统计齐备、无横向溢出）；②窄屏 390×844（过滤/搜索可用、无溢出）；③状态过滤（85/16 行与徽标一致）；④搜索（唯一命中、空结果反馈、Esc 恢复）；⑤适配详情 fp-new-03（三帧并列且帧内容可达、指纹与边界文案齐备、Esc 关闭）；⑥拒收详情 fp-new-01（零 iframe、原因与证据齐备）；⑦32 张示例图全解码 + 双语示例站相对链接核验；⑧85 个适配稿入口全量 HTTP 200；⑨85 个派生稿入口全量可达 + 抽查三块本地 SVG 图标数 = 派生清单值；⑩双语示例站 zh-CN/en 可达、图片解码、声明生成示例。

每用例断言：外网请求 0、字体请求 0、关键 console error 0、pageerror 0；横向溢出以「页面级 scrollWidth 不超视口」为准（图像/缺口宽表在显式 `data-hscroll` 容器内滚动，逐项如实记录）。

**如实记录的两处特殊处理**（证据层，非放宽）：①沙箱帧内会出现「Blocked script execution…allow-scripts」浏览器消息——这是 Playwright 对沙箱帧做定位器等待时注入辅助脚本被拒的**测试工具痕迹**，恰好证明沙箱禁脚本生效；人工打开页面不会出现（没有可执行脚本）。用例单列 `sandboxBlocked` 计数并断言其 URL 全部指向本地帧（附件 `sandbox-audit.json`/`network-audit.json`）。②页内 iframe 不做内容级断言的用例不触发该消息；全量入口循环为顶层页面访问，不受影响。

**与人工验收的分界**：以上全部是机器测量。人工源稿视觉验收仍为 0/101，本批任何绿色都不闭合它；机器视觉结论与人工验收在证据上分开报告。

## 6. 里程碑 M3-b/c：门禁、构建、打包闭包、保护面

| 命令 | EXIT | 结果 |
| --- | --- | --- |
| `node scripts/w16-s7-p6-asset-review.mjs --verify` | 0 | missing 0 / different 0 / extra 0（真实输出 = 重生成，幂等） |
| `pnpm exec vitest run tests/unit/scripts/w16-s7-p6-asset-review.test.ts` | 0 | 20/20 |
| `pnpm exec playwright test --config playwright.w16-s7-p6-asset-review.config.ts` | 0 | 10/10（logs/p6-e2e-final.log） |
| `pnpm check`（处置版终跑） | 0 | **Test Files 232/232；Tests 3337 passed + 1 skipped**；基线（P5 终态）231 文件 / 3316+1，精确增量 = 本阶段 1 个新单测文件 +21 用例（含处置一致性用例），无其他变化 |
| `pnpm --filter @psb/studio build` | 0 | chunk 体积提示为既有行为 |
| `pnpm --filter @psb/desktop package:dir` | 0 | `apps/desktop/release/0.0.0-ef29e08/win-unpacked/`（signtool 行为 asar 完整性默认处理，非发布签名，P5 已确认口径） |
| `node apps/desktop/scripts/smoke-packaged.mjs` | 0 | PASS：会话就绪、无令牌 401、带令牌 200、界面 200 |
| `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` | 0 / 0 | 官方索引重生成后校验通过 |
| `git diff --check` | 0 | 空白字符零问题 |

**打包闭包扫描**（win-unpacked 233 个文件 + app.asar 字节级检索）：无 `w16-s7-p6-asset-review`、`review-assets`、`block-adapted`、`block-drafts`、`design-exports`、`local-photo-site`、`sample-images`；无 `.woff/.ttf/.otf/.webp` 文件；包内 `resources/style-families/black-gold/family.json` SHA `cc5d0e813c0e…` 与仓内生产 registry 逐字节一致且为 `quarantined` / 0 blocks / 0 compositions / 0 fonts。

**保护面终态**：`design-exports` + `block-drafts` + `block-adapted` + `style-families` 四目录复算 693 文件 / 6678906 B / `e63840ce4333…`，与开工逐字一致（`logs/99-protected-surface-final.txt`）——本轮对归档、草稿、适配、派生、registry **零写入**。

**终态清单与补丁往返**：终态全视图 3,159 项 / 聚合 `c1a71a14…`（`patches/final-manifest.json`；与 P5 终态 3,116 项逐项比对 = 43 新文件 + 4 修改文件 + 0 缺失，`logs/99-delta-vs-p5.txt`；P5 原树以同脚本只读复算复现 `c79a435b…` 逐字一致，`logs/00b-p5tree-crosscheck.json`）。唯一完整补丁 `patches/w16-s7-p6-visual-provenance-integration.patch`（47 文件差异；字节数与 SHA256 以 `patches/roundtrip-receipt.json` 实测为准，不在本文内嵌）。双向回执：仓外隔离副本（自含 `.git`）实际应用——正向（P5 基线 → 终态）后整树 3,159 / `c1a71a14…` 逐字节一致（`logs/99-roundtrip-forward-manifest.json`），逆向（终态 → P5 基线）后整树 3,116 / `c79a435b…` 逐字节一致（`logs/99-roundtrip-reverse-manifest.json`）；真树仅跑 reverse `--check`，clean。

## 6.1 16 项拒收处置裁定（2026-11-18 站长，闭合 P4 的 rejection-disposition-decision）

站长在本会话当场裁定：**16 个拒收项全部「保持拒收」（keep-rejected）**。要点：

- 这是对 P4 遗留缺口 `rejection-disposition-decision`（「保持拒收或后续处置记录」）的**裁定闭合**，不是重判、不是升格：16 项的 `adaptation-rejected` 结论、拒收记录、登记隔离状态与「不进 review 构建、不进生产候选」的处置全部原样保持。
- 裁定不触碰任何只读面：P4 矩阵、拒收记录文件、生产 registry 均零改动；裁定只记录在本阶段新增的交叉索引（`rejectionDisposition` 块与逐拒收项 `disposition` 字段，生成校验 2,216 项含 `rejection:disposition-decision` 一致性检查）与审阅页拒收详情（「处置（2026-11-18 站长裁定）：保持拒收」）中。
- 重开条件（仅二）：①修复所需材料或适配工具到位并**另开适配批次**；②站长明确要求淘汰或替换（另行决策，不改变本裁定记录）。
- 单测（21 用例中含处置一致性断言）与 e2e（拒收详情含「保持拒收/站长裁定」文案断言）双向核验。

## 7. 未验证与未决（归属不变）

1. 人工源稿视觉验收 0/101——继续开放，不由本批任何证据闭合。
2. 来源独立证据 0/101、许可 101/101 `unknown`——继续开放；用户声明不升格为独立核实或许可结论。
3. 生产 registry `quarantined` / 0/0/0；G05/G06/G07/G14/G09/G01、S7/W16、Q08、P3 兼容窗口、跨机恢复、安装器/SmartScreen 人工验收、签名与自动更新——全部维持原归属。16 项拒收的**处置**已由站长 2026-11-18 裁定（见 §6.1），但拒收结论本身与人工视觉、来源、许可等未决项的归属不变。
4. 审阅页是工程审阅工具：其「沙箱预览」不构成对原稿的像素等价渲染证明（字体回退、占位未注入、绑定未渲染都与归档原样一致），也不替代 P4 的人工视觉验收。
5. 浏览器结论来自本机 Chromium 实跑；未在其他浏览器/系统复跑。
6. 示例图 54 项的原图指纹为 P5 清单登记值（原始 PNG 在用户本机，本轮零触碰）；如需独立复算需用户提供源目录只读访问。

## 8. 一句话打开方式

用浏览器打开本树 `apps/site-runtime/review-assets/w16-s7-p6-asset-review/index.html`（双击即可，全离线）；列表点任意块看三帧并列预览与指纹；「已拒收」过滤看 16 项拒收说明；图像区看 54 项来源清单与 32 张成品图；双语示例站在 `examples/local-photo-site/site-project/dist/zh-CN/index.html`（或 en）。
