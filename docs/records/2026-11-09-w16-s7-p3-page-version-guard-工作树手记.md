---
title: W16 S7 P3 页面保存版本防护工作树手记
summary: 记录 G02 残余保存路径的锁内版本门、红绿证据、保护面复核与收尾轮格式整理；明确 G01/G09/Q08 与兼容窗口仍开放，本片待主对话独立验收
status: active
updated: 2026-11-09
sources:
  - AGENTS.md
  - docs/dev/w16-s7-p3-page-version-guard-plan.md
  - docs/dev/w16-s7-p3-page-version-guard-evidence.md
  - docs/dev/w16-s7-p3-page-version-guard-handoff.md
  - docs/dev/w16-s7-p3-inventory-master-acceptance.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/ROADMAP.md
  - apps/studio/src/server/state.ts
  - tests/unit/studio/server/save.test.ts
  - tests/unit/studio/server/page-version-guard.test.ts
---

# W16 S7 P3 页面保存版本防护工作树手记

## 1. 基线与继承

- 工作树：`E:/project/code/Photography/w16-s7-p3-page-version-guard`；分支 `feat/w16-s7-p3-page-version-guard`；HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- 继承：1110 项未提交交付（119 modified + 991 untracked），1884 文件 SHA 视图。开工复测：completeView 0 缺失 / 0 漂移；modified 119/119、untracked 991/991 完全一致；693 保护文件聚合 `e63840ce…`；registry `quarantined` 0/0/0；lockfile 与 package 摘要未变。
- 未创建、续期、等待或释放任何开发协作 `.lock` / keeper / heartbeat；未执行 `git reset` / `clean` / `checkout` / `restore` / HEAD 整文件覆盖。

## 2. 本轮做了什么

1. 读政策锚点（`ADR-0078` D-227、`data-model.md` §11.3）与本片验收记录，确认只修 G02 残余。
2. 复算根因：`applyEntityPatch` 页面 v2 分支只在项目为 v2 时校验，v1/读失败直接写盘。
3. 先写红测（新文件 6 项 + 改写 `save.test.ts` 旧用例 2 项），在旧实现上跑出 5 failed / 21 passed。
4. 只改 `state.ts:728-744`：锁内读项目；读抛错 → 既有 `env/io-error`；`!ok || kind !== 'v2'` → `precondition.invalid-state` 带路径；v2 保留原 block 校验。
5. 同一命令转绿 26 passed；定向 v2 页 / block 保存 / 迁移 4 passed；完整单测 202 文件 2986 passed + 1 skipped。
6. 复跑门禁：typecheck / lint / deps / diff-check 退出码 0；`pnpm check` 唯一失败是 2 个继承矩阵 JSON 的格式欠账（本轮未触碰，SHA 与继承清单一致）。
7. 复核保护面与继承完整性：693 / 6,678,906 字节 / 聚合一致；registry 0/0/0 `quarantined`；根清单与 TS 6.0.3 未变；继承集合无缺失。
8. 产出计划、证据、交接、本手记；ROADMAP 最小同步；索引机械重生成。
9. 收尾轮：仅格式整理两份继承矩阵 JSON（数据等价证明通过）；修正“同一补丁”测试为同一个 `patch` 变量；修正首败 3 告警与失败形状口径；复跑定向套件与门禁。

## 3. 核心结论

- v1 项目内已存在的 v2 页，标题/正文/layout 三种补丁都被拒写；页面与 `project.json` 字节不变，`revision` 不增长（实跑断言）；无成功保存通知、不触发 `onFilesWritten`（代码路径依据：拒绝发生在 `recordSaved` 之前）。
- 合法 v1 页 + layout 仍是 `PageV2Schema.strict` 拒收（`modules` 未知键），从未隐式升版；此前撤回的论断由 D1 对照固定。
- 真实 v2 项目合法保存与非法 block 参数拦截保持不变。
- 失败形状复用既有信封，未新增诊断 code、未改 schema、未放松 block 校验、未改锁与写盘实现。

## 4. 阻断与待拍板（不替用户裁决）

### 4.1 G01 其余 v1 写入口仍未收口

- **卡在哪**：本片只处理页面保存；站点设置、导航、页面增删/撤下、作品/合集增删、素材导入等入口在 v1 仍可写（盘点矩阵 G01）。
- **试过什么**：本轮只读核对清单，未改这些路径；不在本片写域内。
- **需要谁拍板**：用户/架构安排后续收口轮。
- **建议**：主对话验收本片后，按入口逐个加门，避免一次性改动所有写路径；在收口前不要对外宣称“v1 整项目只读完成”。

### 4.2 G09 与 Q08 未处理

- **卡在哪**：混合版本读取分支不对称（v1 打开跳过 v2 页记问题、v2 打开静默接纳 v1 页），修复策略选项未裁决。
- **试过什么**：本片未迁移页面、未改项目版本、未做隐式升版。
- **需要谁拍板**：产品/架构（Q08）。
- **建议**：与 G09 合并为一个议题，固定「回退 / 显式确认后修复迁移 / 人工介入」三选一，不含隐式升版。

### 4.3 兼容窗口与退场条件仍未裁决

- **卡在哪**：`ADR-0078` §2-4 的窗口时长与退场条件未定，是发布阻断项。
- **试过什么**：未补天数、版本号或时间点；未删除任何 legacy 入口。
- **需要谁拍板**：用户。
- **建议**：先裁 Q04（升级后族归属）与 G10，再谈窗口；窗口未定前保留 legacy reader、v1 模板与 `system.legacy-*`。

### 4.4 继承的格式欠账（收尾轮已按格式整理关闭）

- **原卡点**：`pnpm check` 的 `prettier --check .` 卡在 `docs/dev/w16-s7-p3-compatibility-matrix.json` 与 `docs/dev/w16-s7-p4-provenance-audit-matrix.json`。
- **上轮处理**：核对两文件 SHA 与继承清单一致，确认非本轮引入；上轮未格式化（历史快照不在写域）。
- **收尾轮处理**：经用户批准，只对这两份文件运行 Prettier；仓外保存完整前像、SHA 与解析快照；数据等价证明（解析深比较、键序、数组序、内嵌摘要 4/4 与 1,467/1,467、去空白 token 流）全部相等。SHA `9824122a…` → `02981946…`、`edca1cbd…` → `db49cb6f…`；旧摘要保留为历史时点。
- **注意**：相对 1110 项开工继承视图，这两份文件是新增“预期格式差异”，不能再报告为 SHA 未变；其余继承文件无意外变化。
- **需要谁拍板**：无（仅格式整理，不改盘点结论与源资产 SHA）。

## 5. 验证回执

### 5.1 上一轮（红绿与首败）

- 红测：`pnpm exec vitest run save.test.ts page-version-guard.test.ts` → 退出码 1，5 failed / 21 passed。
- 绿测：同一命令 → 退出码 0，26 passed。
- 定向：v2 页 / block 保存 / 迁移 → 退出码 0，4 passed。
- 单测全量：`pnpm test` → 202 文件、2986 passed + 1 skipped。
- 门禁首败：`pnpm check` 退出码 1，`prettier --check .` 报 **3 个**告警（两份矩阵 + 新增测试文件，日志 `pnpm-check.log` 原样保留）；测试文件修正后 `format:check` 剩 2 个；`pnpm typecheck` / `lint` / `deps:check` / `git diff --check` 均 0。
- 保护面：693 文件聚合 `e63840ce…`；registry `cc5d0e81…` / `quarantined` / 0/0/0。
- 未执行：e2e、桌面、打包、性能、视觉。

### 5.2 收尾轮（格式整理与口径修正）

- 定向 5 文件 30 项：退出码 0（`round2-targeted-suites.log`）。
- 格式整理：前检查退出码 1（2 文件）→ `prettier --write` 退出码 0 → 后检查退出码 0。
- 数据等价：`round2-json-equivalence.json` 两份均 PASS（深比较 / 键序 / 数组序 / 内嵌摘要 / 去空白 token 流）。
- 门禁复跑：`pnpm check` 退出码 0（202 文件、2986 passed + 1 skipped；`prettier --check .` 全绿，日志 `round2-pnpm-check.log`）；`pnpm docs:check` 退出码 0（10 条规则全过，日志 `round2-docs-check.log`）；`git diff --check` 退出码 0、无输出（日志 `round2-diff-check.log`）。文档定稿后已在最终树复核，三条命令再次全部退出码 0（日志 `round2-pnpm-check-final*.log`、`round2-docs-check-final*.log`、`round2-diff-check-final*.log`）。

## 6. 精确回滚

只回滚本片 hunk 与新增文件：`state.ts` / `save.test.ts` / `ROADMAP.md` 用逆向补丁还原到 preimage（`1a91f6ad…`、`0a8593ed…`、`c4290e59…`）；删除 `page-version-guard.test.ts` 与四份新文档；运行 `node scripts/check-agent-docs.mjs --write-index` 恢复索引（`README.md` preimage `d1497c9d…`）。逆向补丁校验已执行：重建 preimage 的 SHA 三份全对，`git apply --check --reverse` 三份全通过（补丁 SHA 见证据 §8）。不使用 `git reset` / `clean` / `checkout` / `restore` / HEAD 整文件覆盖；回滚后复核 preimage SHA 与 1110 项继承交付。

## 7. 交接口径

本片执行对话交回主对话独立验收。**不声称主对话验收通过**；结论只限页面保存版本防护这一片。S7 未整体完成，W16 未终验，生产未放行。

## 8. 收尾轮精确回滚

在 §6 基础上，收尾轮增量按以下前像与顺序撤回：

1. 两份矩阵 JSON 用仓外前像（`round2-preimage/`）逐字节还原：`9824122a…`、`edca1cbd…`。
2. 测试文件回到本轮前像 `d873d67f…`（仅 `patch` 变量与断言差异）。
3. 文档回到本轮前像：plan `bef95f01…`、evidence `8417d217…`、handoff `531f3cec…`、手记 `aef17fea…`、ROADMAP `279f94ea…`。
4. README 先还原文档，再运行 `node scripts/check-agent-docs.mjs --write-index`，核对回到 `2585cfe8…`。
5. 全程禁止 `git reset` / `clean` / `checkout` / `restore` / HEAD 整文件覆盖；回滚后复核保护面 693 项、registry 0/0/0、lockfile/package 与 HEAD。
