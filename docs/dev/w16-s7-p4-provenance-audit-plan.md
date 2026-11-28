---
title: W16 S7 P4 本地来源与许可事实盘点实施计划
summary: 在只读边界内把 101 项板块的复制链、设计来源、许可、字体、人工视觉与生产准入事实逐项整理为可复核矩阵、证据说明和交接；不判定许可、不发布官方组合、不改生产 registry
status: living
updated: 2026-11-08
sources:
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/template-contract.md
  - docs/specs/data-model.md
  - docs/dev/w16-s2-provenance-audit.md
  - docs/dev/w16-s2-provenance-matrix.json
  - docs/dev/w16-s7-acceptance-matrix.json
  - docs/dev/w16-s7-strong-evidence.md
  - docs/dev/w16-s3-batch-matrix.json
  - docs/dev/w16-s3-batch-risk-audit.json
  - docs/dev/w16-s2-font-inventory.json
  - docs/dev/w16-s2-script-findings.json
  - docs/dev/w16-s3-batch-visual-sampling.md
  - docs/records/2026-11-07-w16-s7-工作树手记.md
  - docs/records/2026-11-08-w16-s7-p3-p4-policy-工作树手记.md
---

# W16 S7 P4 本地来源与许可事实盘点实施计划

## 0. 本计划的位置

本文件是 W16 S7 P4 的执行计划。P4 的政策结论已由 `ADR-0078`（D-228）固定：来源、许可和资产审核完成前不发布官方组合名单，生产 registry 保持 `quarantined` / 0 blocks / 0 compositions / 0 fonts。本轮只做**本地事实盘点**，为后续独立审核与 ADR 提供可逐项复核的证据面，不关闭 D-228 门槛。

工作树 `E:/project/code/Photography/w16-s7-p4-provenance-audit`，分支 `feat/p-w16-s7-p4-provenance-audit`，基线 HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。本轮交付留在未提交状态，供主对话独立验收。

## 1. 目标与非目标

### 1.1 目标

1. 对 `docs/dev/w16-s7-acceptance-matrix.json` 的 **101** 个板块逐项盘点：资产 ID 与类别、仓库记录路径、复制链证据、设计来源证据、许可证据及适用范围、字体/字形线索、人工源稿视觉状态、生产准入状态、证据出处、缺口与所需后续材料。
2. 把「仓库事实 / 文件内声明 / 未独立验证 / unknown / not found / not applicable」做成矩阵中的显式字段，避免把既有矩阵或 registry 登记当作来源、许可或生产准入的证明。
3. 明确 `source.verified=true` 只证明「源文件存在且 SHA-256 与记录一致」，不证明设计来源或授权；保持 85 adapted / 16 rejected 原分类，不升格、不改判。
4. 汇总字体、许可、原始设计文件、人工视觉与生产准入的已知证据与缺口，列出最小用户补充材料清单。
5. 以真实命令退出码、逐项计数、JSON 解析、`docs:check`、`git diff --check` 与保护资产复算作为验收证据；未运行的测试门禁如实标注。

### 1.2 非目标（硬边界）

- 不判定许可有效性，不给出「可发布 / 已授权 / 合规」结论；无法独立证明的统一记 `unknown` / `missing`。
- 不发布官方组合名单，不填充 `family.json`，不把任何板块登记为 approved / production-installable。
- 不处理 P3 兼容窗口、旧项目退场或 legacy 读取入口；不删改任何继承交付。
- 不改业务代码、测试、registry、四棵保护树、依赖、`pnpm-lock.yaml`、冻结规格或既有 ADR。
- 不运行原始导出脚本，不下载/安装字体，不联网，不访问其他工作树、仓外路径或旧机器目录。
- 不运行 E2E、视觉、桌面或性能测量，不判 B-02。
- 不执行 `git reset` / `git clean` / `git checkout --` / `git restore` / HEAD 整文件覆盖；不提交、不合并、不推送、不建额外分支、不建执行对话、不调用子代理。

## 2. 架构取舍

### 2.1 以 S7 矩阵为 101 项主清单，S3/S2 矩阵做交叉核对

`docs/dev/w16-s7-acceptance-matrix.json` 已覆盖 101 项且分类完整（85 adapted / 16 rejected），是 S7 工程终验的既有口径。本轮以它的 `blockId` 集合为主清单，按 `docs/dev/w16-s3-batch-matrix.json` 与 `docs/dev/w16-s2-provenance-matrix.json` 逐项核对，不重新拉名单、不从目录扫描反推分类。**理由**：重建名单会制造第二套口径；以既有矩阵为锚可以把「本轮新增事实」与「继承记录」分开。

### 2.2 证据分级而不是二值「已验证」

矩阵对每个维度使用四个显式等级：

| 等级 | 含义 | 允许的表述 |
| --- | --- | --- |
| `repo-verified` | 本轮在仓库内重新计算或读取到的事实（存在性、SHA-256、字段值） | 「本轮复算一致」 |
| `recorded-in-repo` | 仓库内既有矩阵/审计文档记录了结论，本轮只读取未重跑其测量 | 「按 `<文件>` 记录」 |
| `declared-only` | 文件内自述（如 `source.origin='exported-design'`），无独立证据 | 「文件内声明，未独立验证」 |
| `unknown` / `not-found` / `not-applicable` | 无证据 / 检索未见 / 该维度不适用 | 原样标注，不推定 |

复制链、设计来源、许可、字体、人工视觉、生产准入各有独立的等级字段，不允许一个维度的通过替代另一个维度。

### 2.3 复制链 = 文件来源，不等于设计来源与许可

`w16-s2-provenance-matrix.json` 的 `origin.scope` 已明确为 `file-copy-chain-only`，`designOrigin.status` 为 `declared-only`，`license.status` 为 `unknown`。本轮沿用该界限：归档 ↔ W14 复刻稿的字节一致只证明「文件从哪复制来」，不证明「设计原稿由谁创作、以什么许可提供」。`hl-new-60` 的 `© 2025 MONOLITH ARCHIVE — ALL RIGHTS RESERVED` 只记为权利保留声明，不当作许可。

### 2.4 本轮复算只读、脚本在仓外

生成矩阵需要逐项读 101 份归档、草稿与适配目录的元数据并复算 SHA-256。脚本放在系统临时目录（仓外），只读仓库文件、只写临时目录与本轮五个交付文件；不触碰四棵保护树的内容。矩阵生成后以独立校验脚本复算计数、唯一性与分类，避免「生成器自证」。

### 2.5 文档最小增量

本轮新增五个文件（计划、矩阵、证据说明、交接、工作树手记），并按文档门禁需要机械重生成 `docs/README.md`。**不修改** `docs/ROADMAP.md`：本轮不改变阶段结论，P4 门槛仍未满足；在 463KB 长行文件中追加状态句没有信息增量，反而扩大回滚面。阶段状态由交接与手记说明，等主对话验收后按需同步。

> 返修说明（2026-11-08）：上述「不修改 `docs/ROADMAP.md`」的取舍与 AGENTS.md §7「每轮同步 `docs/ROADMAP.md` §2/§4」冲突，已被主对话独立验收驳回。纠正记录见 §10；路线图只补 P4 交付/待验收与后续依赖，不改阶段结论。

## 3. 文件边界

### 3.1 本轮写入（仅这些）

| 文件 | 作用 |
| --- | --- |
| `docs/dev/w16-s7-p4-provenance-audit-plan.md` | 本计划 |
| `docs/dev/w16-s7-p4-provenance-audit-matrix.json` | 101 项逐项事实矩阵 |
| `docs/dev/w16-s7-p4-provenance-audit-evidence.md` | 证据说明：字段语义、复算结果、字数/字体/许可汇总 |
| `docs/dev/w16-s7-p4-provenance-audit-handoff.md` | 交接：证据边界、缺口、最小补充材料、后续 ADR 输入 |
| `docs/records/2026-11-08-w16-s7-p4-provenance-工作树手记.md` | 工作树手记（卡点、试过什么、需谁拍板、建议） |
| `docs/README.md` | 仅由 `node scripts/check-agent-docs.mjs --write-index` 机械重生成 |

运行期另生成 `.lock` 与 `lock-heartbeat.log`（后者被 `.gitignore` 忽略），收尾只释放本轮自己的锁。

### 3.2 只读（不写）

`apps/site-runtime/design-exports/`、`apps/site-runtime/block-drafts/`、`apps/site-runtime/block-adapted/`、`apps/site-runtime/style-families/` 四棵保护树；`packages/`、`tests/`、`scripts/`、`docs/specs/`、`docs/adr/`、`docs/ROADMAP.md`、根配置与锁文件。

## 4. 原子步骤

1. **锁与基线**（已完成）：读取 HEAD/分支/status/diffstat；对四棵保护树做逐文件 SHA-256 清单；由仓外 keeper 以原子 `wx` 创建 `.lock`，记录 PID/session/HEAD；核验 keeper 存活与心跳。
2. **读取与对账**（已完成）：读取 `ADR-0078`、`template-contract.md` §16.3、`data-model.md` §11.3、S2 审计与三个矩阵、S7 强证据与执行计划、S3 风险审计、字体清单、脚本发现、人工视觉抽样、S7 手记、S3 交接清单。核对 101/85/16、拒绝原因 15+1、字体引用数、registry 0/0/0。
3. **计划与自检**（本文件）：写出目标、取舍、边界、步骤、验证、验收与回滚；自检「只做只读事实整理，无资产/registry/政策写入」。
4. **逐项矩阵**：以仓外生成脚本读取 101 项：
   - 从 S7 矩阵取 `blockId / partition / category / pageKinds / adaptationStatus / rejection`；
   - 复算归档 `index.html` / `style.css` / `script.mjs`（如有）SHA-256，与归档 `block.json` 的 `source.sha256` 比对；
   - 复算草稿 `block.json` 的 `sourceSha256` 与实际归档字节、`digest` 与 `computeManifestDigest` 口径（按既有记录，不引运行时依赖则记录为 recorded）；
   - 复算适配目录 `adaptation.json` 的 source/adapted SHA 与磁盘文件；
   - 读取归档 `block.json.source`（设计来源声明）、`provenance`、`license`、`fonts`；
   - 读取 `adaptation.json` 的 `fontStatus / fontFamilies / missingFontEvidence / scriptStatus / provenanceStatus / licenseStatus / productionStatus`；
   - 读取拒绝目录的 `rejection.json` 诊断。
5. **汇总证据说明**：字体/字形、许可、原始设计文件、人工视觉、生产准入五组，逐组列「已知事实 / 证据出处 / 缺口 / 所需材料」。
6. **验证**：矩阵 101 项唯一、85 adapted / 16 rejected 一致；JSON 可解析；每项必填字段齐全；`pnpm docs:check`；`git diff --check`；四棵保护树 693/693 路径与 SHA 对照基线；registry、`family.json`、`pnpm-lock.yaml`、TypeScript 版本与基线一致；HEAD/分支/status 复核。记录每条真实退出码与首败。
7. **交接与手记**：写 handoff 与工作树手记，明确未执行项与归属。
8. **释放锁与终态复核**：只终止本轮 keeper、删除本轮 `.lock`，核验锁文件与进程均消失；不复用、不触碰其他树的锁；再次复核 HEAD/分支/status/保护树。

## 5. 验证命令

| 用途 | 命令 | 预期 |
| --- | --- | --- |
| 矩阵解析与计数 | `node <仓外临时目录>/verify-p4-matrix.mjs` | 101 项唯一；85/16；字段齐全；退出码 0 |
| 文档门禁 | `pnpm docs:check` | 退出码 0；规则全绿 |
| 空白字符 | `git diff --check` | 0 行输出，退出码 0 |
| 保护资产 | `node <仓外临时目录>/verify-protected.mjs` | 693/693 路径与 SHA 一致 |
| registry | 读取 `family.json` 与目录清单 | blocks/compositions/fonts 均 0；`quarantined` |
| 依赖与版本 | `pnpm-lock.yaml` / `package.json` / `family.json` SHA；`pnpm exec tsc --version` 或记录文件 | 与基线一致；TS 6.0.3 |
| 终态 | `git rev-parse HEAD`、`git status --porcelain --untracked-files=all` | HEAD 不变；新增仅本轮交付与运行期文件 |

**不运行**：`pnpm check`、`pnpm test`、`pnpm test:e2e`、`pnpm test:visual`、`pnpm test:desktop`、`pnpm perf:measure`、任何构建/打包。原因是本轮无代码改动且任务书明确禁止测试与性能门禁；未运行项在证据说明与手记中逐条标注。

## 6. 提交切片

无提交。本轮所有交付保持未提交状态，供主对话独立验收；不建分支、不合并、不推送。若主对话后续要求提交，建议单笔 `docs(w16-s7): P4 本地来源与许可事实盘点`，只含 §3.1 六个文件。

## 7. 验收清单

- [ ] 计划先行，且计划自身不含许可判定、资产批准、registry 写入或政策变更。
- [ ] 矩阵覆盖 101 项，ID 唯一；85 adapted / 16 rejected 与 S7 矩阵一致；16 个拒收项仍为拒收，不作为成功输入或候选。
- [ ] 每项至少包含：ID、类别、仓库路径、复制链证据等级与出处、设计来源等级与出处、许可状态与适用范围、字体线索、人工视觉状态、生产准入状态、缺口、所需材料。
- [ ] `source.verified=true` 被明确解释为「存在 + SHA 一致」，未被当作设计来源或许可证明。
- [ ] 字体、许可、原始设计文件、人工视觉、生产准入五组均有已知事实、证据出处与缺口清单。
- [ ] 最小用户补充材料清单可执行（按 101 项或按缺口分组，不泛泛而谈）。
- [ ] `pnpm docs:check`、`git diff --check`、矩阵校验、保护资产复算均以真实退出码记录；首败不隐藏。
- [ ] 四棵保护树 693/693 无变化；registry 0/0/0 `quarantined`；锁文件、依赖与 TS 版本未变。
- [ ] HEAD 仍为 `ef29e08…`；未提交、未合并、未推送；本轮锁已释放且 keeper 终止。
- [ ] 明确声明「P3 未处理、S7 整体未完成、生产未放行」。

## 8. 回滚

只删除本轮新增的六个文件（§3.1），并用 `node scripts/check-agent-docs.mjs --write-index` 重新生成 `docs/README.md`；删除本轮 `.lock` 与 `lock-heartbeat.log`；终止本轮 keeper。**不使用** `git reset`、`git clean`、`git checkout --`、`git restore` 或 HEAD 整文件覆盖，不删除或重写任何继承文件。

## 9. 计划自检

- 只读事实整理：是。所有写入限于 §3.1 文档与本轮锁文件；不触碰四棵保护树与 registry。
- 无资产/政策变更：是。不新增板块、不填 `family.json`、不改 `provenance.status`、不发布组合。
- 无许可判定：是。许可只记录「找到什么、范围是什么、是否独立可证」，不写 approved。
- 无测试/性能门禁：是。验证只用文档门禁、diff、JSON 与保护资产复算。
- 无仓外证据：是。临时脚本只读本工作树，不访问其他工作树、旧目录或网络。
- 回滚可逆：是。删除本轮文件即可回到基线，继承交付不受影响。

## 10. 返修记录（2026-11-08，主对话独立验收阻断）

主对话独立验收确认 P4 矩阵 101 项唯一、85 adapted / 16 rejected 与继承矩阵一致，428 项交叉检查全通过，`pnpm docs:check` 与 `git diff --check` 通过；唯一阻断是 AGENTS.md §7 要求每轮同步 `docs/ROADMAP.md` §2/§4，而本计划 §2.5 以「阶段结论未变、文件大、回滚面」为由明确排除了 ROADMAP。该取舍与仓库硬规则冲突，属于计划缺陷，不是路线图可选项。

本次纠正（不重做来源审计、不改阶段结论）：

- `docs/ROADMAP.md` §2 新增 P4 本地来源与许可事实盘点已交付、等待主对话独立验收的条目，并修正「下一轮正式化 P3/P4」的过时表述；明确未判定许可、未批准资产、未发布官方组合、未改变生产准入。
- `docs/ROADMAP.md` §4.5 新增 S7/P4 后续依赖：先取得原始导出与来源/授权材料、字体文件及许可/字形证据、人工视觉验收材料；材料缺失时保持 `unknown` / `blocked`；P3 兼容窗口与退场条件仍单独待决。
- 保留 P3 未裁决、S7 未完成、`black-gold` quarantined 0/0/0、来源/许可/字体/人工视觉/生产准入阻断。
- 返修不改代码、测试、registry、保护资产、冻结规格或 ADR；不联网、不下载字体、不执行导出脚本。

验证结果（返修后）：

- `pnpm docs:check`：退出码 0，规则 1～10 全绿。
- `git diff --check`：退出码 0，无输出。
- 保护资产：693/693，changed / missing / extra 均 0，聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` 与基线一致。
- registry：`black-gold` 0 blocks / 0 compositions / 0 fonts，`provenance.status=quarantined`，`license.status=unknown`；registry 仍 0/0/0。
- 依赖与版本：`pnpm-lock.yaml` `b0433ec6...`、`package.json` `930155f1...`、TypeScript `6.0.3` 均未变。
- 终态：HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`、分支 `feat/p-w16-s7-p4-provenance-audit` 未变；剔除运行期 `.lock` 后 status 1098 条，新增/修改仅为本轮文档与 `docs/README.md` 索引差异。
