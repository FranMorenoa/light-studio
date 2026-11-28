---
title: W16 S6 性价比阶段证据
summary: 三写域并行批量测试的实跑命令、退出码、首败修复、视觉人工核对与保护复核
status: living
updated: 2026-11-06
sources:
  - docs/dev/w16-s6-cost-execution-plan.md
  - docs/dev/w16-s6-cost-matrix.json
  - docs/dev/w16-s6-cost-server-evidence.json
  - docs/dev/w16-s6-cost-editor-evidence.json
  - docs/dev/w16-s6-cost-browser-evidence.json
  - docs/dev/w16-s6-master-acceptance.md
---

# W16 S6 性价比阶段证据

本文件记录本轮执行证据，等待主对话独立验收；不声明 S6 整体完成、生产资产准入或进入 S7。使用了 A/B/C 三个并行子代理（互不重叠写域），主线程负责审查、集成、总矩阵与门禁。未提交、合并、推送或建分支。

## 环境与保护

- 工作树 `E:/project/code/Photography/w16-s6-studio`，detached HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0` 保持不变。
- 锁：`.lock`（mode=session、sessionId=w16-s6-cost-20261105-exec、keeper PID 21232、host Full-champion），首次启动因子设备文件打开方式错误崩溃一次，已清理该陈旧锁后重启并经 tasklist 核验存活；子代理未触碰锁，收尾由本对话释放（结果见文末）。
- 保护树前像：693 文件，聚合 SHA-256 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（口径：逐文件哈希按路径排序串联后再哈希；逐文件索引在 gitignored 的 `tests/.tmp/w16-s6-cost/protection-before.json`）。
- `family.json` SHA-256 前 16 位 `cc5d0e813c0ef7c3`、`pnpm-lock.yaml` 前 16 位 `b0433ec6dfeebff5`，与 S5/S6 记录一致；TypeScript 6.0.3；正式 registry 保持 0 blocks / 0 compositions / 0 fonts、quarantined。锁文件相对 `ef29e08` 的 43 行新增为 S0–S5 继承的适配器依赖（parse5 / postcss 系列），属基线，本轮未动。

## 写域审计

- A（服务/API/CLI）：新增 `tests/unit/studio/server/s6-cost-server.test.ts`、`docs/dev/w16-s6-cost-server-evidence.json`；只读复用 helpers / block-helpers / skill-cli helpers。
- B（编辑器）：新增 `tests/unit/studio/ui/s6-cost-editor.test.tsx`、`docs/dev/w16-s6-cost-editor-evidence.json`。
- C（浏览器/视觉）：新增两份专用配置、`tests/e2e/prepare-block-editor-cost.mjs`、两个 spec、3 张 `s6-cost-*` 新基线、`docs/dev/w16-s6-cost-browser-evidence.json`；既有配置与基线零改动（`git status` 核对：已跟踪基线 0 修改 0 删除）。
- 主线程集成期精确修复（全部落在本阶段新文件或其登记清单内）：B 文件两处夹具缺 `content` 字段（类型检查拦下）；A 文件移除未使用导入；C e2e 内联 `import()` 类型改为顶部 `import type`；`tsconfig.lint.json` include 增两行（登记两份新配置进类型感知 lint 工程，与既有五份根配置同款）；四个新文件 prettier 格式化；C 夹具头注「两个变体」与视觉用例标题「picker expanded」两处描述与实际行为不符，已改准（基线文件名与断言未动）。
- 文件口径：写域审计所列测试、Playwright 配置、证据文件与新截图基线为新增交付物；`tsconfig.lint.json` 是既有 tracked 配置上的支持性修改（include 增两行）。`docs/ROADMAP.md`、`docs/ARCHITECTURE.md`、`docs/README.md` 也是既有 tracked 文档上的进度/轮次/索引编辑，不是新增文件。成本阶段开工时已有 113 个 tracked 修改文件属于 S0–S6 继承基线；本轮交付应按新增文件与这些精确 tracked 修改分别统计，不能概括为“全部落盘为新增文件”。

## 实测命令

子代理与主线程各自实跑；`pnpm test -- <文件>` 经实测路径过滤不生效、等同全量单测（三个子代理独立报告一致），故主线程把两条定向命令合并为一次全量复跑，未重复跑三次全量。

| 执行者 | 命令 | 退出码 | 实际结果 |
| --- | --- | ---: | --- |
| A | `pnpm test -- tests/unit/studio/server/s6-cost-server.test.ts` | 0 | 全量 197 文件 2926 通过 + 1 跳过；本文件 6 用例全绿（首轮 2 败后修复） |
| B | `pnpm test -- tests/unit/studio/ui/s6-cost-editor.test.tsx` | 0 | 全量通过（迭代时点 2921）；本文件 8 用例全绿（首轮 2 败后修复） |
| C | `PSB_TEST_PORT_BASE=4780 pnpm test:e2e -c playwright.block-editor-cost.config.ts` | 0 | 4 条通过（首轮夹具前提取舍后全绿） |
| C | `PSB_TEST_PORT_BASE=4780 pnpm test:visual -c playwright.block-editor-cost.visual.config.ts --update-snapshots` | 1→0→0 | 首轮失败修正后生成 3 张 s6-cost 新基线；两轮重生成均只写新前缀 |
| C | `PSB_TEST_PORT_BASE=4780 pnpm test:visual -c playwright.block-editor-cost.visual.config.ts` | 0 | 2 条、3 张新基线比对通过（两轮） |
| C | `PSB_TEST_PORT_BASE=4780 pnpm test:e2e -c playwright.block-editor-cost.config.ts`（视觉后复跑） | 0 | 4 条通过，e2e 与视觉互不污染 |
| 主线程 | `pnpm test -- tests/unit/studio/server/s6-cost-server.test.ts tests/unit/studio/ui/s6-cost-editor.test.tsx` | 0 | 197 文件 2926 通过 + 1 跳过（含三域新文件与全部继承用例，即定向复跑＋既有 S6/S5 回归一次性覆盖） |
| 主线程 | `PSB_TEST_PORT_BASE=4780 pnpm test:e2e -c playwright.block-editor-cost.config.ts` | 0 | 4 条通过（集成修复后复跑） |
| 主线程 | `PSB_TEST_PORT_BASE=4780 pnpm test:visual -c playwright.block-editor-cost.visual.config.ts` | 0 | 2 条、3 张新基线比对通过（集成修复后复跑） |
| 主线程 | `pnpm check` | 0 | skills:check 16 份、commands:check 35 条示例、typecheck、lint（0 error，保留 3 条既有 Studio warning）、deps:check（323 模块 / 1288 依赖边）、format:check、单测 197 文件 2926 通过 + 1 跳过 |

首次 `pnpm check` 未过的过程如实记录：第 1 轮类型检查拦下 B 文件缺 `content` 字段（2 处）；第 2 轮 lint 拦下 4 个 error（两份新配置不在 lint 工程、e2e 内联 import() 类型、A 文件未使用导入）；第 3 轮 format 拦下 4 个新文件；第 4 轮退出 0。全部修复限于本阶段新文件与 `tsconfig.lint.json` 两行 include。

未运行：`pnpm test:desktop`（apps/desktop 零改动，不满足触发条件）；默认配置全量 e2e/visual（无产品改动）；`pnpm perf:measure`；安装包 / SmartScreen / 真实通知 UI 人工验收；性能测量。

## 首次失败与修复（子代理报告归要）

1. A：套件缺 vitest 导入（describe 未定义）→ 补 import；S6C-SRV-04 首版断言 `--level save` 退出 1，实测退出 0——`--level` 是逐诊断分类值而非三级打包，按实测改写为「save 级退出 0 且无该码（记录现状）+ relation 级退出 1 且有该码」。
2. B：installComposition 空布局起步时条目一落 `blocks[0]`（首版按 `blocks[1]` 断言）→ 修正索引并以无 context 对照块钉死条目-实例对应；SSR 输出只读属性为驼峰 `readOnly=""` → 断言按实值取。
3. C：夹具首版多变体共享路径触发 case-collision 拒载；独立路径后多变体块又被生产目录装载按 variant-ambiguous 整体拒载（产品约束，不改产品代码）→ approved 族 hero 保留单变体，双变体移入 quarantined 隔离族；VIS-02 首轮保存被拒——实测 v2 项目存在无 layout 页时严格保存整体拒绝（block-source.ts:119）→ 视觉用例先用产品删除流程移走该页（VIS-03 先跑截下该页状态）；诊断截图焦点滚动出框 → 视口临时拉高 1366×1600 并复位滚动后截图。
4. 主线程：B 文件缺 `content` 字段类型错（2 处）、lint 4 error、prettier 4 文件、C 两处描述笔误——见「写域审计」；修复后全部门禁退出 0。

## 视觉新基线人工核对（主线程逐张）

- `s6-cost-composition-installed-1366.png`：板块库两块、组合「测试双板块」、已装两行块 + 键盘提示、检查器变体/size/内容绑定与「需要重新绑定」提示、脏标记「有未保存的修改」——状态真实、无泄漏资源。通过。
- `s6-cost-diagnostic-1366.png`：「读取失败，草稿保留」与 block.incompatible ×2、build.stale、block.binding_missing（可定位按钮态），检查器 content 字段组失效高亮且「未绑定」——与继承 E2E 尾段行为一致。通过。
- `s6-cost-legacy-summary-1366.png`：旧页只读摘要，兼容提示文案在场，标题/简介只读——内容真实；版式为无样式类的流式排布（标签与输入挤排），已记为现状观察（见下），不作为美观验收。通过（记录现状）。
- 基线审计：`git status tests/visual/baselines` 已跟踪基线 0 修改 0 删除；未跟踪含继承 s5/s6 基线与本轮 3 张 s6-cost。阈值沿用 0.001，未放宽；未以更新旧基线消除差异。

## 记录现状，非认可（归属主对话/用户后续评估，均不阻断本轮）

1. S6C-SRV-04：CLI 单值 `--level save` 不含 relation 类诊断（缺必需绑定在 save 级不报；省略 `--level` 或服务端 /api/check 三档口径才含）。
2. S6C-SRV-06：一条失效用户配方令整份 GET /api/compositions 失败，而非单条剔除。
3. v2 项目存在无 layout 页时，严格保存/构建面整体拒绝（block-source.ts:119）；宽容读取面仍可只读浏览，C 域夹具以产品删除流程挪页后完成保存/预览场景。
4. LegacyPageSummary 无专用样式类，桌面宽度流式挤排（外观类观察）。
5. 多变体块在生产目录装载入口按 variant-ambiguous 整体拒载。

## 保护复核与锁

- 保护树后像比对在全部仓库写入完成后执行，结果见文末「收尾记录」。
- 正式 registry 开工核验 quarantined 0/0/0；测试族根全部位于 `tests/.tmp` 隔离目录，quarantined 族 B 只用于断言「不暴露」，未进任何生产根。
- 锁释放：见文末「收尾记录」。

## 收尾记录

- 保护树后像：693/693 文件逐文件 SHA 与前像一致，聚合 SHA `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` 不变；family.json / pnpm-lock.yaml 指纹不变；registry 仍 0/0/0 quarantined。
- 根门禁：`pnpm check` 0、`pnpm docs:check` 0（10 条规则，索引经 `node scripts/check-agent-docs.mjs --write-index` 机械再生）、`pnpm fixtures:verify` 0（2 文件 8 通过 + 1 跳过）、`git diff --check` 0。
- 终态格式复检：总矩阵 JSON 落盘晚于上一轮完整 `pnpm check`，交卷前在最终树状态重跑 `pnpm exec prettier --check .`，拦下该文件后精确格式化并复检全仓通过（唯一格式差异，其余后写文档零改动）。
- 锁释放：keeper PID 21232 于全部门禁与落盘完成后按释放协议终止，`.lock` 已移除；终态复检期间重新取得同一会话锁（keeper PID 38692），复检完成后再次释放，释放后未再写仓库。
