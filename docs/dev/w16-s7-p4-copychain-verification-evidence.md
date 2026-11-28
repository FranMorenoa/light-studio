---
title: W16 S7 P4 W14 复制链独立复核证据说明
summary: 只读复算 101 项板块的 214 个 W14 HTML/CSS/脚本登记文件：存在性、字节数与 SHA-256 全部一致；仅证文件级复制链，不证作者、设计来源、许可或生产准入
status: living
updated: 2026-11-08
sources:
  - docs/dev/w16-s7-p4-copychain-verification-plan.md
  - docs/dev/w16-s7-p4-copychain-verification-matrix.json
  - docs/dev/w16-s7-p4-copychain-verification-handoff.md
  - docs/dev/w16-s7-p4-provenance-audit-matrix.json
  - docs/dev/w16-s2-provenance-matrix.json
  - docs/dev/w16-s7-p4-provenance-audit-evidence.md
  - docs/ROADMAP.md
---

# W16 S7 P4 W14 复制链独立复核证据说明

## 0. 结论边界

本轮只读复算 S7 P4 矩阵 101 项板块登记的 W14 原始 HTML/CSS/脚本复制链。逐项权威数据在 `docs/dev/w16-s7-p4-copychain-verification-matrix.json`（下称"逐项矩阵"），本文件解释口径、汇总与验证命令。

**本轮没有**判定设计作者、设计来源、许可、字体闭包、人工视觉或生产准入，没有发布官方组合，没有修改 W14、P4 矩阵、registry、保护资产、产品代码或冻结规格。**P3 仍未处理、S7 整体未完成、生产未放行。** `black-gold` 仍为 `quarantined`，0 blocks / 0 compositions / 0 fonts。

文件存在与 SHA-256 相等只证明**字节级复制链**；不等于作者、设计来源或许可已证。

## 1. 范围、输入与只读基线

| 项 | 值 |
| --- | --- |
| 目标工作树 | `E:/project/code/Photography/w16-s7-p4-copychain-verification` |
| 目标分支 / HEAD | `feat/w16-s7-p4-copychain-verification` / `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| W14 根目录 | `E:/project/code/Photography/templates-w14` |
| W14 分支 / HEAD | `feat/w14-template-families` / `cfd21db796daf0b00531e2f1951f86b80ed29771` |
| W14 工作区状态 | 318 项（只读命令记录，未清理） |
| W14 陈旧 `.lock` | SHA-256 `aecd3907b2de7ba1aecb47ec7839babb695932e015e89facae071f1113475e30`，243 字节，只读未改 |
| 目标工作树 `.lock` | 不存在；本轮未创建、等待或释放工作树协调锁 |
| P4 矩阵 | `docs/dev/w16-s7-p4-provenance-audit-matrix.json`，SHA-256 `edca1cbd3516d6679c729d53a9a64883b23e7cd2ebe96279b9087612c1e2c0b5` |
| S2 矩阵 | `docs/dev/w16-s2-provenance-matrix.json`，SHA-256 `61e9615f3abc246e6e54b9942296f21139e4449a662ae6bcf5fa18588431da4c`（与 P4 `inputs` 登记值一致） |

### 1.1 路径与预期 SHA 的提取规则

1. **路径**：从 P4 逐项 `copyChain.w14Replica.copiedFrom`、`recordedW14Css.path`、`recordedW14Script.path` 提取；与 S2 `origin.copiedFrom`、`w14Css.path`、`w14Script.path` 逐项比对，214/214 一致。
2. **预期 SHA**：P4 `w14Replica` 只有路径与布尔、没有 SHA 字段；预期 SHA 从 S2 `origin.evidence` 中筛"包含该登记路径"的行，要求每行恰有一个 `sha256=<64位十六进制>`，且匹配行内 SHA 唯一。214/214 可提取。
3. **交叉校验**：把上述 S2 预期 SHA 与 P4 `copyChain.archive.<role>.sha256` 比对，214/214 相同；预期字节数取自 P4 `copyChain.archive.<role>.bytes`，214/214 可用。
4. 以上只使用本工作树内既有矩阵；未运行 S2 生成器、未联网、未读取原始导出包或授权材料。

### 1.2 安全路径解析

对每个登记路径执行以下只读检查，任一失败即计入 `unsafe`，不读取文件：

- 必须是相对路径，拒绝空路径、NUL、反斜杠、POSIX 绝对路径、盘符路径；
- 逐段只允许 `[A-Za-z0-9._-]`，拒绝空段、`.`、`..`；
- 要求 `path.posix.normalize` 后与原文一致；
- 词法解析后必须仍在 W14 根目录内；
- 对最深已存在祖先和最终文件做 `realpath`，解析后的真实路径必须仍在 W14 根目录内，防止符号链接逃逸。

本轮 214/214 路径均安全，`unsafe=0`。

### 1.3 只读边界

未修改 W14 任何文件（包括陈旧 `.lock`），未执行 W14 脚本，未写 W14 目录；未修改 P4 矩阵、P4 证据、registry、四棵保护树、产品代码/测试、冻结规格/ADR、依赖或性能阈值；未运行全量应用测试、E2E、视觉、桌面或性能测量。

## 2. 预期文件总数（本轮重算，不沿用旧报告）

| 指标 | 值 |
| --- | ---: |
| block 总数 / 唯一 blockId | 101 / 101 |
| HTML 登记文件 | 101 |
| CSS 登记文件 | 101 |
| 脚本登记文件 | 12 |
| **HTML/CSS 合计** | **202** |
| **全部登记文件** | **214** |
| 唯一登记路径 / 重复登记 | 214 / 0 |
| 可提取预期 SHA / 可提取预期字节 | 214 / 214 |
| 预期总字节 | 2,668,591 |
| 唯一预期 SHA / 唯一实际 SHA | 196 / 196 |

- W14 模板分布：feature-plate 64 / headline-monolith 21 / waterfall-atlas 16。
- 预期 SHA 唯一值 196 个（HTML 92、CSS 92、脚本 12），意味着 18 个摘要重复组：9 对 HTML + 9 对 CSS 为跨 block 的同字节文件（如 `fp-new-01`/`fp-old-23`、`fp-new-25`/`fp-old-30`）；这是相同内容的不同登记路径，不是重复登记或失败。
- 101 项的 85 adapted / 16 rejected 分类继承自 P4 矩阵；本轮不重判。

## 3. 逐项复算结果

### 3.1 按角色汇总

| 角色 | 预期 | 已检查 | 存在 | 普通文件 | SHA 一致 | 字节一致 | missing | mismatch | unsafe |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| HTML | 101 | 101 | 101 | 101 | 101 | 101 | 0 | 0 | 0 |
| CSS | 101 | 101 | 101 | 101 | 101 | 101 | 0 | 0 | 0 |
| 脚本 | 12 | 12 | 12 | 12 | 12 | 12 | 0 | 0 | 0 |
| **合计** | **214** | **214** | **214** | **214** | **214** | **214** | **0** | **0** | **0** |

- 实际总字节：2,668,591，与预期总字节相同。
- P4 记录的 `recordedW14FileExists` / `recordedW14Sha256Matches`（含 CSS、脚本）与实际结果 214/214 一致。
- W14 三个 layouts 目录中未登记的其它文件：0；登记路径集合没有遗漏或多余。
- 脚本涉及的 12 项：`fp-new-25`、`fp-old-30`、`wf-old-03`、`wf-old-04`、`wf-old-05`、`wf-old-06`、`wf-old-09`、`wf-old-12`、`wf-old-13`、`wf-old-14`、`wf-old-15`、`wf-old-16`。

### 3.2 逐 block 状态

下表保留 101 项 block ID、W14 模板、继承的适配状态与三个角色的匹配状态。每个文件的登记路径、预期/实际 SHA-256、预期/实际字节与匹配字段见逐项矩阵 `blocks[].files[]`。

| blockId | W14 模板 | 适配状态 | HTML | CSS | 脚本 |
| --- | --- | --- | --- | --- | --- |
| `fp-new-01` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-new-02` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-new-03` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-04` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-05` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-06` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-07` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-08` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-09` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-10` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-11` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-12` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-13` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-14` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-new-15` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-new-16` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-new-17` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-18` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-19` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-20` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-21` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-new-22` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-23` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-24` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-25` | feature-plate | adapted | 一致 | 一致 | 一致 |
| `fp-new-26` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-27` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-28` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-29` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-30` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-31` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-32` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-33` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-34` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-35` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-36` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-37` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-38` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-39` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-40` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-41` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-42` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-new-43` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-new-44` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-45` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-46` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-new-47` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-48` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-new-49` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-old-17` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-old-18` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-old-19` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-old-20` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-old-21` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-old-22` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-old-23` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-old-24` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-old-25` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-old-26` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-old-27` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-old-28` | feature-plate | adapted | 一致 | 一致 | — |
| `fp-old-29` | feature-plate | adaptation-rejected | 一致 | 一致 | — |
| `fp-old-30` | feature-plate | adapted | 一致 | 一致 | 一致 |
| `fp-old-31` | feature-plate | adapted | 一致 | 一致 | — |
| `wf-old-01` | waterfall-atlas | adapted | 一致 | 一致 | — |
| `wf-old-02` | waterfall-atlas | adapted | 一致 | 一致 | — |
| `wf-old-03` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |
| `wf-old-04` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |
| `wf-old-05` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |
| `wf-old-06` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |
| `wf-old-07` | waterfall-atlas | adapted | 一致 | 一致 | — |
| `wf-old-08` | waterfall-atlas | adapted | 一致 | 一致 | — |
| `hl-new-50` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-51` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-52` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-53` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-54` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-55` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-56` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-57` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-58` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-59` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-60` | headline-monolith | adaptation-rejected | 一致 | 一致 | — |
| `hl-new-61` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-62` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-63` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-64` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-65` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-66` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-67` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-68` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-69` | headline-monolith | adapted | 一致 | 一致 | — |
| `hl-new-70` | headline-monolith | adapted | 一致 | 一致 | — |
| `wf-old-09` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |
| `wf-old-10-mosaic` | waterfall-atlas | adapted | 一致 | 一致 | — |
| `wf-old-11` | waterfall-atlas | adapted | 一致 | 一致 | — |
| `wf-old-12` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |
| `wf-old-13` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |
| `wf-old-14` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |
| `wf-old-15` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |
| `wf-old-16` | waterfall-atlas | adapted | 一致 | 一致 | 一致 |

## 4. 独立第二实现核验

除 Node 复算脚本外，另把 214 个"预期 SHA + 登记路径"生成校验清单，在 W14 根目录用 coreutils 的 `sha256sum -c` 独立核验：

- 命令退出码：0
- 输出行数：214
- `: OK` 行数：214
- 失败行：0

该核验不经过 Node 的 SHA 计算实现，仅依赖系统 `sha256sum`；结果与逐项矩阵一致。

## 5. 命令、退出码与首次失败

| 用途 | 命令 | 退出码 | 结果 |
| --- | --- | ---: | --- |
| 矩阵 schema 探查（首次） | `node -e ...` 读取 `blocks[0]` | 1 | 误把 `blocks` 当数组，`TypeError: Cannot read properties of undefined (reading 'slice')`；改为按对象 schema 读取后修复，未写仓库 |
| 逐项复算（临时输出） | `node <系统临时目录>/w14-verify.js <临时 JSON>` | 0 | 101 项 / 214 文件；214/214 存在、SHA、字节一致；missing/mismatch/unsafe 均 0 |
| 逐项复算（正式落盘） | `node <系统临时目录>/w14-verify.js docs/dev/w16-s7-p4-copychain-verification-matrix.json` | 0 | 同上；生成逐项矩阵 |
| 独立哈希核验 | `cd templates-w14 && sha256sum -c <系统临时目录>/w14-expected-sha256.txt` | 0 | 214 行全部 `: OK`，失败 0 |
| 保护资产 | `node <系统临时目录>/w14-protected.js` | 0 | 693/693，聚合 `e63840ce...`，与来源树逐文件一致；changed/missing/extra 均 0 |
| 产品锁与依赖 | Node 逐文件 SHA 比对 | 0 | `packages/project-io/src/atomic.ts`、`lock.ts`、`packages/skill-cli/src/lock.ts`、`pnpm-lock.yaml`、`package.json` 均与来源树一致 |
| 文档索引 | `node scripts/check-agent-docs.mjs --write-index` | 0 | 重生成 `docs/README.md`，收录 247 篇；10 条规则全绿 |
| 文档门禁 | `pnpm docs:check` | 0 | 规则 1～10 全绿 |
| 空白字符 | `git diff --check` | 0 | 无输出（0 字节） |
| 继承终态 | `node <系统临时目录>/w14-final-audit.js` | 0 | 继承 1,098 项：1,095 项相同 + 3 项预期变化（`AGENTS.md`、`docs/README.md`、`docs/ROADMAP.md`）；目标树 1,104 项（119 modified + 985 untracked）；W14 318 项 / `.lock` 未变；目标树无 `.lock` |
| registry | 读取 `family.json` 并复算 SHA | 0 | 0/0/0；`quarantined`；`license=unknown`；SHA `cc5d0e81...` |

**首次失败与修复**：仅有一次探查脚本失败，原因是矩阵 `blocks` 是对象而非数组，属于脚本假设错误，不涉及仓库文件差异；按实际 schema 改为对象读取后通过。复制链复算本身没有失败项。

**未执行**：`pnpm check`、`pnpm test`、`pnpm test:e2e`、`pnpm test:visual`、`pnpm test:desktop`、`pnpm perf:measure`、构建/打包、W14 脚本执行、字体下载、导出脚本、生成额度消耗。原因是本轮为只读资产核验与文档任务，任务书明确不运行这些项；B-02 未判。

## 6. 限制与未执行项

1. **只证文件级复制链**：存在性、字节数、SHA-256 相等不证明设计作者、设计来源、许可、授权、字体闭包、人工视觉或生产准入。
2. **预期值来自既有记录**：预期 SHA 取自 S2 `origin.evidence`，预期字节取自 P4 归档记录；本轮未重新运行 S2 生成器，未读取原始导出包、截图或授权材料。原始导出与授权仍缺失。
3. **W14 只读**：W14 工作区 318 项状态、陈旧 `.lock`（SHA `aecd3907...`）均未清理或修改；本轮未创建、等待或释放任何工作树协调锁。
4. **未运行产品验证**：未运行全量测试、E2E、视觉、桌面、性能；B-02 未判；S7 整体未完成。
5. **未判定来源与许可**：设计来源仍为 `declared-only`，许可仍为 `unknown`，字体闭包未成立，人工源稿视觉 0/101，生产准入 0/101；registry 仍 `quarantined` / 0/0/0。
6. **未处理 P3**：P3 兼容窗口与退场条件仍待裁决，不在本轮范围。

## 7. 保护性核验

| 项 | 结果 |
| --- | --- |
| 四棵保护树 | 693/693 文件，6,678,906 字节；聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`；与来源 P4 树逐文件一致，changed/missing/extra 均 0 |
| registry `apps/site-runtime/style-families/black-gold/family.json` | SHA-256 `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`；blocks/compositions/fonts 0/0/0；`provenance.status=quarantined`；`license.status=unknown` |
| `pnpm-lock.yaml` | `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`，与来源树一致 |
| `package.json` | `930155f13ca1494005640b182f0931e1ca20246e75032342d116f191a3ae481b`，与来源树一致 |
| 产品锁实现 | `packages/project-io/src/atomic.ts` `17916096...`；`packages/project-io/src/lock.ts` `1cfcda18...`；`packages/skill-cli/src/lock.ts` `991d322e...`；均与来源树一致 |
| W14 | HEAD `cfd21db...`、分支 `feat/w14-template-families`、318 项状态、`.lock` SHA 均未变；未执行 W14 写操作 |
| 目标树 | HEAD `ef29e08...`、分支 `feat/w16-s7-p4-copychain-verification` 未变；终态 1,104 项（119 modified + 985 untracked）；继承 1,098 项中 1,095 项相同、3 项为预期文档变化，另加 `parallel-worktrees.md` 规则修改与 5 份本轮文档；无 `.lock`；未提交、未合并、未推送 |

## 8. 回滚

1. 删除本轮新增的 `docs/dev/w16-s7-p4-copychain-verification-matrix.json` 与本证据说明。
2. 将 `docs/dev/w16-s7-p4-copychain-verification-handoff.md`、`docs/records/2026-11-08-w16-s7-p4-copychain-verification-工作树手记.md` 中本轮追加的 W14 复算结果段删除，恢复原交接/手记状态。
3. 撤销 `docs/ROADMAP.md` 中本轮最小同步的 W14 复制链事实句，恢复为"W14 复刻稿段仍是 `recorded-in-repo`"。
4. 运行 `node scripts/check-agent-docs.mjs --write-index` 重建 `docs/README.md`。
5. **禁止** `git reset`、`git clean`、`git checkout --`、`git restore`、HEAD 整文件覆盖或删除 1,098 项继承交付；不触碰 W14、registry、保护树或其它工作树。

## 9. 状态

**W14 复制链独立复核完成，等待主对话复核。** 本轮结论只限文件级复制链：101 项 / 214 个登记文件存在性、字节数与 SHA-256 全部一致；**不扩大到许可、生产准入或 S7 整体验收**。

**P3 未处理、S7 整体未完成、生产未放行。**
