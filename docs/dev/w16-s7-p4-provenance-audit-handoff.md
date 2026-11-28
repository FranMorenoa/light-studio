---
title: W16 S7 P4 本地来源与许可事实盘点交接
summary: 向主对话交接 101 项来源、复制链、设计来源、许可、字体、人工视觉与生产准入的事实边界、缺口、最小补充材料与验证结果；不关闭 D-228，不发布官方组合
status: living
updated: 2026-11-08
sources:
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/template-contract.md
  - docs/specs/data-model.md
  - docs/dev/w16-s7-p4-provenance-audit-plan.md
  - docs/dev/w16-s7-p4-provenance-audit-matrix.json
  - docs/dev/w16-s7-p4-provenance-audit-evidence.md
  - docs/dev/w16-s7-acceptance-matrix.json
  - docs/dev/w16-s2-provenance-matrix.json
  - docs/dev/w16-s7-strong-evidence.md
  - apps/site-runtime/style-families/black-gold/family.json
---

# W16 S7 P4 本地来源与许可事实盘点交接

## 1. 交接结论

本轮完成 101 项板块的**本地来源与许可事实盘点**：

- 归档 ↔ 草稿 ↔ 适配三段的 SHA 与草稿 digest 已在本轮逐项复算；
- 设计来源仍是 **declared-only**，许可仍是 **unknown**；
- 字体闭包未成立，人工源稿视觉未执行，生产准入 101/101 仍为 blocked；
- `black-gold` 仍为 `quarantined`，0 blocks / 0 compositions / 0 fonts；
- 没有发布官方组合名单，没有关闭 D-228。

**主对话可以据此进入独立验收，但不能据此宣布 S7 完成、W16 终验或生产放行。**

## 2. 交付物与权威落点

| 文件 | 作用 | 读取方式 |
| --- | --- | --- |
| `docs/dev/w16-s7-p4-provenance-audit-plan.md` | 本轮目标、边界、原子步骤、验收与回滚 | 先读，确认边界 |
| `docs/dev/w16-s7-p4-provenance-audit-matrix.json` | 101 项逐项事实矩阵（唯一逐项权威） | 按 `blockId` 查，或读 `totals` / `crossChecks` / `gapsSummary` |
| `docs/dev/w16-s7-p4-provenance-audit-evidence.md` | 口径解释、五组汇总、缺口与材料 | 验收时与矩阵对照 |
| `docs/dev/w16-s7-p4-provenance-audit-handoff.md` | 本文件；交接与验证结果 | 验收入口 |
| `docs/records/2026-11-08-w16-s7-p4-provenance-工作树手记.md` | 工作树过程、卡点、需拍板项 | 了解过程与未决项 |

矩阵每项字段：`sourceVerification`、`copyChain`、`designOrigin`、`license`、`fonts`、`script`、`humanSourceVisual`、`productionAdmission`、`rejection`、`gaps`、`requiredMaterials`、`evidenceSources`。每项结论都带仓库路径/字段，不写「已验证」这类无出处表述。

## 3. 本轮事实摘要

| 指标 | 事实 |
| --- | --- |
| 板块总数 / adapted / rejected | 101 / 85 / 16 |
| 拒绝原因 | 15 `html-reference` + 1 `selector-global` |
| 分区 | a1 49 / a2 23 / a3 29 |
| 归档文件 | 315（101 json + 101 html + 101 css + 12 mjs） |
| 草稿文件 | 101 |
| 适配树文件 | 272（1 README + 85×3 + 16×1） |
| 本轮归档 SHA 一致 | 101/101 |
| 本轮草稿来源 SHA 一致 | 101/101 |
| 本轮草稿 digest 一致 | 101/101 |
| 本轮适配 SHA 一致 | 85/85 |
| 设计来源独立已证 | 0/101（101/101 declared-only） |
| 许可 unknown / identified / approved | 101 / 0 / 0 |
| 字体闭包 | 未成立（0 字体文件、0 `@font-face`、0 外链、0 字体许可） |
| 字体状态 unknown / not-reached | 85 / 16 |
| Material Symbols 涉及块 | 67 |
| 自动像素配对 / 人工视觉完成 / 未执行 | 2 / 0 / 99 |
| 生产准入 blocked / approved | 101 / 0 |
| registry blocks / compositions / fonts | 0 / 0 / 0 |
| `provenance.status` | `quarantined` |

`source.verified=true` 的确切含义与不证明事项见证据说明 §2；**不得**把复制链、registry 登记或既有矩阵当作设计来源或许可证明。

## 4. 证据边界与限制

1. **W14 复刻稿段本轮不可独立复算**：S2 矩阵记录 101/101，但记录中的 `copiedFrom` / `w14Css` / `w14Script` 路径在当前工作树 101/101 不存在；按任务边界未访问其他工作树或仓外路径。矩阵将该段标为 `recorded-in-repo`，未标 `repo-verified`。
2. **设计来源仅声明**：归档 `block.json#source.origin='exported-design'` 是文件内声明；原始导出包、截图、作者、导出时间与授权未随档。
3. **许可保持 unknown**：Tailwind MIT 横幅只覆盖工具链；仓库 AGPL-3.0 只覆盖代码；`hl-new-60` 的 `© 2025 MONOLITH ARCHIVE — ALL RIGHTS RESERVED` 是权利保留而非许可。本轮不作法律判断。
4. **字体闭包未成立**：Space Grotesk 101 块、Material Symbols 67 块均无字体文件、`@font-face`、外链与许可；系统栈不构成闭包缺口，但也不构成许可证据。
5. **脚本只到静态审阅**：12 份脚本 0 网络/0 动态执行/0 存储访问，但 12/12 全局 DOM 查询、3 份 `innerHTML`、5 份非 passive wheel；结论是 `static-review-complete`，不是 `approved`。
6. **自动像素配对不等于人工视觉**：仅 `fp-new-25`、`wf-old-03` 两块，1366×900 首屏、`pixelDiffRatio=0`；人工源稿视觉 0/101。
7. **拒收项保持拒收**：16 项不作为成功输入、review 构建输入或生产候选；本轮不升格、不重判。
8. **未执行测试与性能门禁**：未运行 `pnpm check` / `pnpm test` / E2E / 视觉 / 桌面 / `pnpm perf:measure`；**B-02 未判**。

## 5. 验证结果（真实命令）

| 用途 | 命令 | 退出码 | 结果 |
| --- | --- | ---: | --- |
| 矩阵生成 | `node <仓外临时目录>/gen-matrix.mjs` | 0 | 101 项；85/16；428 项自检 0 失败；mismatches 0 |
| 矩阵独立校验 | `node <仓外临时目录>/verify-p4-matrix.mjs` | 0 | 101 项唯一；85/16；拒绝原因 15+1；归档 101、草稿 101、digest 101、适配 85 复算一致；428 项 crossChecks 全 ok；failures [] |
| 保护资产 | `node <仓外临时目录>/verify-protected.mjs` | 0 | 693/693 路径与 SHA 一致；聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` 与基线/S7 记录一致；缺失 0 / 新增 0 / 变化 0 |
| registry | 读取 `family.json` 并复算 SHA | 0 | blocks/compositions/fonts 0/0/0；`provenance.status=quarantined`；`license.status=unknown`；SHA `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6` |
| 锁文件 | `sha256sum pnpm-lock.yaml package.json` | 0 | lockfile `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`（与 S7 记录一致）；package.json `930155f13ca1494005640b182f0931e1ca20246e75032342d116f191a3ae481b` |
| TypeScript | `pnpm exec tsc --version` / `./node_modules/.bin/tsc --version` | 0 | `Version 6.0.3` |
| 文档索引 | `node scripts/check-agent-docs.mjs --write-index` | 0 | 重生成 `docs/README.md`，收录 243 篇；`git diff --stat` 显示 +76 行、0 删除（含本轮四篇 dev 文档与继承文档补齐） |
| 文档门禁 | `pnpm docs:check` | 0 | 规则 1～10 全绿（含索引一致、frontmatter sources、封闭域、编号连续、无符号链接、脚本/版本一致、§9 七组断言） |
| 空白字符 | `git diff --check` | 0 | 无输出 |
| 新增文件空白检查 | 对五个新增 `.md` 与一个 `.json` 做行尾空白扫描 | 0 | 六个文件均 0 处行尾空白/制表符 |

### 5.1 路线图同步返修（2026-11-08）

主对话独立验收确认矩阵、`pnpm docs:check` 与 `git diff --check` 通过，唯一阻断为 AGENTS.md §7 要求每轮同步 `docs/ROADMAP.md` §2/§4，而原计划 §2.5 明确排除了路线图。返修已按主对话要求更新 §2 与 §4.5：只写「P4 本地来源与许可事实盘点已交付、等待主对话独立验收」与后续材料依赖，未写已验收、许可确认、资产批准、官方组合发布或生产放行；P3 兼容窗口/退场条件仍待决，S7 未完成。返修验证：

| 用途 | 命令 | 退出码 | 结果 |
| --- | --- | ---: | --- |
| 文档门禁 | `pnpm docs:check` | 0 | 规则 1～10 全绿 |
| 空白字符 | `git diff --check` | 0 | 无输出 |
| 保护资产 | `node <仓外临时目录>/verify-protected.mjs` | 0 | 693/693；changed/missing/extra 均 0；聚合 `e63840ce...` 与基线一致 |
| registry | 读取 `family.json` 并复算 SHA | 0 | blocks/compositions/fonts 0/0/0；`quarantined`；`license=unknown`；SHA `cc5d0e81...` 未变 |
| 依赖与版本 | `pnpm-lock.yaml` / `package.json` / `node_modules/typescript` | 0 | lockfile `b0433ec6...`、package.json `930155f1...`、TypeScript `6.0.3` 均未变 |
| 终态 | `git rev-parse HEAD` / `git branch --show-current` / `git status` | 0 | HEAD `ef29e08...`、分支 `feat/p-w16-s7-p4-provenance-audit` 未变；剔除运行期 `.lock` 后 status 1098 条 |

**副作用记录**：`pnpm exec tsc --version` 在本工作树首次执行时触发了从既有 lockfile 的自动安装（node_modules 原本缺失），输出 `Lockfile is up to date, resolution step is skipped`，共安装 523 个包；`pnpm-lock.yaml` SHA 未变，`package.json` 未变，`node_modules/` 被 `.gitignore:2` 忽略。该副作用不改变依赖声明或锁文件，但已在此与工作树手记中如实记录。

## 6. 需要主对话/站长处理的事项

| 事项 | 归属 | 说明 |
| --- | --- | --- |
| 设计来源独立证据 | 站长 | 原始导出包、HTML/CSS/脚本、截图、作者与导出时间 |
| 设计稿授权/许可 | 站长 | 101 项逐资产或成套授权；`hl-new-60` 另有权利保留声明 |
| Space Grotesk 字体文件/许可/字形覆盖 | 站长 + 后续资产阶段 | 101 块 |
| Material Symbols 字体或替代方案/许可 | 站长 + 后续资产阶段 | 67 块 |
| 人工源稿视觉 | 站长/人工验收 | 99 未执行 + 2 自动抽样；人工 0/101 |
| W14 复制链独立复算 | 主对话 | 需要可访问的 W14 树或等价证据包；本轮按边界未访问 |
| 16 项拒收处置 | 主对话 | 保持拒收或后续处置记录；本轮不重判 |
| 生产准入与官方组合名单 | 站长 + 后续 ADR | D-228 门槛未满足；registry 保持 quarantined 0/0/0 |

## 7. 验收清单（给主对话）

- [ ] 计划在先，且计划边界与本轮实际写入一致。
- [ ] 矩阵 101 项唯一，85/16 与 S7 矩阵一致；16 项拒收保持拒收。
- [ ] 每项都有证据等级、仓库出处、缺口与所需材料；无无出处结论。
- [ ] `source.verified` 只被解释为存在 + SHA；未写成设计来源或许可证明。
- [ ] 五组汇总（来源/许可/字体/视觉/生产准入）与矩阵计数一致。
- [ ] `pnpm docs:check`、`git diff --check`、保护资产 693/693、registry/lockfile/TS 复核均以真实退出码记录。
- [ ] 未提交、未合并、未推送；HEAD 仍为 `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- [ ] 本轮锁已释放，keeper 已终止，未触碰其他树的锁。
- [ ] 明确声明：P3 未处理、S7 整体未完成、生产未放行。

## 8. 回滚

只删除本轮新增的六个文件（本文件、计划、矩阵、证据说明、工作树手记，以及由 `--write-index` 重生成的 `docs/README.md` 增量），删除本轮 `.lock` 与 `lock-heartbeat.log`，终止 keeper。**不使用** `git reset`、`git clean`、`git checkout --`、`git restore` 或 HEAD 整文件覆盖；不删除或重写任何继承文件。

## 9. 状态

**本轮本地来源与许可事实盘点完成，等待主对话独立验收。**

**P3 未处理、S7 整体未完成、生产未放行。**
