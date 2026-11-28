---
title: 2026-11-08 W16 S7 P4 来源与许可事实盘点工作树手记
summary: 记录本轮 101 项来源/许可/字体/视觉/生产准入盘点的过程、复算结果、W14 复算限制、pnpm 自动安装副作用、未决项与锁释放协议；不提交、不改变阶段结论
status: living
updated: 2026-11-08
sources:
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/template-contract.md
  - docs/dev/w16-s7-p4-provenance-audit-plan.md
  - docs/dev/w16-s7-p4-provenance-audit-matrix.json
  - docs/dev/w16-s7-p4-provenance-audit-evidence.md
  - docs/dev/w16-s7-p4-provenance-audit-handoff.md
  - docs/dev/w16-s7-acceptance-matrix.json
  - docs/dev/w16-s7-strong-evidence.md
  - docs/dev/parallel-worktrees.md
---

# 2026-11-08 W16 S7 P4 来源与许可事实盘点工作树手记

## 1. 工作树与基线

- 工作树：`E:/project/code/Photography/w16-s7-p4-provenance-audit`
- 分支：`feat/p-w16-s7-p4-provenance-audit`
- HEAD：`ef29e08581c124ae2ff48f40c2bfced289c624a0`（未变、未提交）
- 开工 status：118 tracked modifications + 975 untracked = **1093** 条（`git status --porcelain --untracked-files=all`；普通 `--porcelain` 因未跟踪目录折叠只显示 391，不能当基线）
- 继承保护资产：四棵树 **693** 文件（`design-exports` 315 + `block-drafts` 101 + `block-adapted` 272 + `style-families` 5）
- 本轮锁：`.lock`，PID **54484**，host `Full-champion`，session `w16-s7-p4-provenance-20261108-exec`，`startedAt` `2026-11-08T08:53:27.497Z`，keeper 心跳文件 `lock-heartbeat.log`（`.gitignore` 忽略 `*.log`）
- 开工基线（仓外临时目录）：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p4-baseline/`，含 `protected.sha256.norm`（693 行）、`status-before.txt`（1093）、`diffstat-before.txt`、`diff-before.patch`、`modified-before.txt`（118）

## 2. 本轮做了什么

1. 读取 `ADR-0078`、`template-contract.md` §16.3、`data-model.md` §11.3、S2 来源审计与三个矩阵、S7 强证据、S3 风险审计、字体清单、脚本发现、人工视觉抽样、S7 手记与 S3 交接清单。
2. 先写 `docs/dev/w16-s7-p4-provenance-audit-plan.md` 并自检只读边界，再生成矩阵与证据说明。
3. 用仓外只读脚本生成 `docs/dev/w16-s7-p4-provenance-audit-matrix.json`：以 S7 矩阵 101 个 `blockId` 为主清单，逐项读取归档/草稿/适配/拒收元数据并复算 SHA-256 与 digest。
4. 用独立校验脚本复核矩阵（不复用生成器结果）：101 项唯一、85/16、拒绝原因 15+1、归档 101、草稿 101、digest 101、适配 85 全部一致；428 项 crossChecks 全 ok。
5. 复算四棵保护树 693 文件路径与 SHA，聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` 与基线及 S7 记录一致。
6. 复核 registry、lockfile、package.json 与 TypeScript 版本；写证据说明与交接。
7. 未运行 E2E、视觉、桌面、性能或 `pnpm check`；未判 B-02。

## 3. 关键事实与限制

1. **复制链三段可复算**：归档↔声明 101/101、归档↔草稿 101/101、草稿 digest 101/101、适配 85/85。归档 315 文件、草稿 101 文件、适配树 272 文件。
2. **W14 段不可在本轮复算**：S2 矩阵记录 W14 复刻稿复制链 101/101，但记录中的 `apps/site-runtime/templates/<preset>/layouts/...` 在当前工作树 101/101 不存在；按任务边界未访问其他工作树或仓外路径。矩阵把 W14 段标为 `recorded-in-repo`，没有写成 `repo-verified`。
3. **设计来源**：101/101 `declared-only`，独立证据 0；`exported-design` 只是归档 `block.json#source.origin` 的文件内声明。
4. **许可**：101/101 `unknown`，identified 0，approved 0；Tailwind MIT 横幅（`style.css:110`，101/101）只覆盖工具链，根 `LICENSE:1` AGPL-3.0 只覆盖代码，`hl-new-60/index.html:102` 是权利保留声明而非许可。
5. **字体**：Space Grotesk 404 处/101 块、Material Symbols 87 处/67 块；归档 0 字体文件、0 `@font-face`、0 字体外链、0 字体许可；85/85 adapted `fontStatus=unknown`，16/16 rejected `not-reached`；闭包未成立。
6. **脚本**：12 份，静态审阅完成（0 网络/0 动态执行/0 存储；12/12 全局 DOM；3 份 `innerHTML`；5 份非 passive wheel）；`scriptLoaded=false`；不是 approved / safe-to-run。
7. **人工视觉**：仅 2 块自动像素配对（`fp-new-25`、`wf-old-03`，1366×900，ratio 0）；人工 0/101，99 未执行。
8. **生产准入**：101/101 blocked，approved 0；registry 0 blocks / 0 compositions / 0 fonts，`provenance.status=quarantined`，`license.status=unknown`；未发布官方组合名单。
9. **拒收项**：16 项保持拒收（15 `html-reference` + 1 `selector-global`），不作为成功输入、review 构建输入或生产候选。

## 4. 需要拍板 / 后续处理

| 事项 | 卡在哪 | 需要谁 | 建议 |
| --- | --- | --- | --- |
| P4 官方组合门槛 | 来源/许可/资产审核未完成；D-228 未关闭 | 站长 + 后续 ADR | 保持 registry quarantined 0/0/0；先补 §5 材料，再开 ADR |
| 设计来源与设计稿许可 | 原始导出包/截图/作者/授权未随档；101 项 unknown | 站长 | 逐资产或成套提供来源与授权；`hl-new-60` 单独处理权利保留 |
| Space Grotesk 字体 | 字体文件、许可、字形覆盖均缺 | 站长 + 后续资产阶段 | 提供字体包与许可，或确认替换方案；不得推定 OFL |
| Material Symbols | 无字体/许可；67 块引用 | 站长 + 后续资产阶段 | 提供字体与许可，或确认替代图标方案 |
| 人工源稿视觉 | 99 未执行，2 块仅自动像素配对 | 站长/人工验收 | 先约定抽样范围与原稿基线，再逐项记录 |
| W14 复制链独立复算 | 当前工作树无 W14 复刻稿路径 | 主对话 | 如验收需要，提供可访问的 W14 树或等价证据包 |
| 16 项拒收处置 | 保持拒收，未决定是否重试适配 | 主对话 | 本轮不重判；如重试，另开任务并保留拒收记录 |
| P3 兼容窗口/legacy 退场 | 本轮未处理 | 站长 + 后续 ADR | 不在本轮范围；维持只读兼容与显式升级 |

## 5. 试过与失败/修正记录

1. 开工统计：`git status --porcelain | wc -l` 得 391（未跟踪目录折叠），改用 `--untracked-files=all` 得 1093，与任务书基线一致。
2. 保护资产哈希：`sha256sum` 输出 `hash *path`，最初按 `sed 's/^\*//'` 归一失败；改用 `sed 's/ \*/ /'` 得到 693 行规范清单。
3. 矩阵生成器首跑失败：适配记录路径被拼成 `design-exports/block-adapted/...`；改为 `apps/site-runtime/block-adapted/<id>/adaptation.json` 后通过。
4. 独立矩阵校验首跑失败 1 条：`sourceVerifiedMeaning.doesNotProve` 未显式包含「设计来源」字样；修正矩阵措辞后重跑，failures 0。
5. **副作用**：`pnpm exec tsc --version` 首次执行时触发从既有 lockfile 自动安装（node_modules 原本缺失），输出 `Lockfile is up to date, resolution step is skipped`，安装 523 个包；`pnpm-lock.yaml` SHA 仍为 `b0433ec6...`，`package.json` 未变，`node_modules/` 被 `.gitignore:2` 忽略。未新增/升级依赖声明。
6. 未修改四棵保护树、registry、冻结规格、ADR、业务代码、测试或锁文件；未执行导出脚本；未联网；未下载字体。

## 6. 本轮写入文件

- `docs/dev/w16-s7-p4-provenance-audit-plan.md`
- `docs/dev/w16-s7-p4-provenance-audit-matrix.json`
- `docs/dev/w16-s7-p4-provenance-audit-evidence.md`
- `docs/dev/w16-s7-p4-provenance-audit-handoff.md`
- `docs/records/2026-11-08-w16-s7-p4-provenance-工作树手记.md`（本文件）
- `docs/README.md`（仅由 `node scripts/check-agent-docs.mjs --write-index` 机械重生成）
- 运行期：`.lock` 与 `lock-heartbeat.log`（后者被忽略）

未提交、未合并、未推送、未建额外分支、未建执行对话、未调用子代理。

## 7. 验证结果

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| 矩阵生成（仓外脚本） | 0 | 101 项；85/16；428 项自检 0 失败 |
| 矩阵独立校验（仓外脚本） | 0 | 101 项唯一；85/16；归档 101、草稿 101、digest 101、适配 85 复算一致；failures [] |
| 保护资产校验（仓外脚本） | 0 | 693/693 路径与 SHA 一致；聚合 `e63840ce...` 与基线一致 |
| `sha256sum family.json pnpm-lock.yaml package.json` | 0 | `cc5d0e81...` / `b0433ec6...` / `930155f1...` |
| `pnpm exec tsc --version` | 0 | `Version 6.0.3`（伴随自动安装副作用，见 §5.5） |
| `node scripts/check-agent-docs.mjs --write-index` | 0 | 重生成 `docs/README.md`，收录 243 篇；+76 行、0 删除 |
| `pnpm docs:check` | 0 | 规则 1～10 全绿 |
| `git diff --check` | 0 | 无输出 |
| 新增文件行尾空白扫描 | 0 | 五个 `.md` + 一个 `.json` 均 0 处 |

### 7.1 主对话验收返修（2026-11-08）

主对话独立验收的唯一阻断：AGENTS.md §7 要求每轮同步 `docs/ROADMAP.md` §2/§4，而原计划 §2.5 明确排除了路线图，导致路线图仍写「下一轮正式化 P3/P4」，与 P4 事实盘点已交付的状态不符。返修已更新 §2 与 §4.5，只写「P4 本地来源与许可事实盘点已交付、等待主对话独立验收」与后续材料依赖；未写已验收、许可确认、资产批准、官方组合发布或生产放行。P3 兼容窗口/退场条件仍待决，S7 未完成，`black-gold` 仍 `quarantined` 0/0/0，来源/许可/字体/人工视觉/生产准入继续阻断。返修验证：

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| `pnpm docs:check` | 0 | 规则 1～10 全绿 |
| `git diff --check` | 0 | 无输出 |
| 保护资产校验（仓外脚本） | 0 | 693/693；聚合 `e63840ce...` 与基线一致；changed/missing/extra 均 0 |
| registry / HEAD / 分支 / status 复核 | 0 | 0/0/0 `quarantined`；HEAD `ef29e08...` 与分支未变；剔除运行期 `.lock` 后 status 1098 条 |

## 8. 收尾与锁

- 收尾时只终止本轮 keeper（PID 54484）、只删除本轮 `.lock`；核验 PID 不在、锁文件不存在；未触碰其他树的锁。
- 释放后不再写仓库；终态复核（HEAD/分支/status/保护资产）以只读命令执行，结果由主对话独立验收与最终报告记录。
- 本树保持在未提交状态；回滚只需删除 §6 的本轮文件并重新生成 `docs/README.md`，不使用 `git reset` / `git clean` / `git checkout --` / `git restore` 或 HEAD 整文件覆盖。

## 9. 状态

**本轮本地来源与许可事实盘点完成，等待主对话独立验收。**

**P3 未处理、S7 整体未完成、生产未放行。**
