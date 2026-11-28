---
title: W16 S7 P8 三类视觉问题返修交接
summary: 实际写域与理由（仓内 8+4 个 P8 前缀脚本/测试件、review-assets P8 整树、docs 五件、ROADMAP 进度段；仓外 baseline+tmp）、未验证边界（wf-old-13 已于 r2 返工复验通过 27/27、补丁往返已实际执行、渲染器本体未运行等）、给主对话独立验收的材料清单与建议复跑命令（含返工轮 r2 专用条目）。
status: living
updated: 2026-11-19
sources:
  - docs/dev/w16-s7-p8-visual-layout-repair-plan.md
  - docs/dev/w16-s7-p8-visual-layout-repair-evidence.md
  - docs/dev/w16-s7-p8-visual-layout-repair-execution-prompt.md
---

# W16 S7 P8 三类视觉问题返修交接（候选，未提交，待主对话独立验收）

- 分支 `feat/w16-s7-p8-visual-layout-repair`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，全轮未变、零 git 状态操作（文档员 2026-11-19 终测）。
- 依据用户三类总体反馈、执行者复现；用户从未逐项审阅。候选不关闭 S7/W16，不改生产准入。

## 1. 实际写域（逐项 + 理由）

### 1.1 仓内新建（全部 P8 前缀或 P8 专属目录）

| 路径 | 内容 | 写域依据 |
| --- | --- | --- |
| `scripts/w16-s7-p8-build-derived.mjs` | --sync/--apply/--render --write/--verify 四模式确定性重建脚本（27 块修复以带命中数断言的 EDIT_OPS 固化） | 执行令允许 scripts/ 下 P8 前缀新文件 |
| `scripts/w16-s7-p8-repro-minimal-title.mjs`、`-repro-waterfall.mjs`、`-repro-ellipse.mjs`、`-repro-ellipse-mirror-probe.mjs` | 复现轮 4 个脚本 | 同上 |
| `scripts/w16-s7-p8-verify-minimal-title.mjs`、`-verify-waterfall.mjs`、`-verify-ellipse.mjs` | 三类验收员独立审计脚本（与实施者代码相互独立）；文档员门禁终跑时做了未用符号最小清理 + prettier 格式化（4 处，行为零改变，见证据文档 §2.5） | 同上 |
| `scripts/w16-s7-p8-verify-wf13-rework.mjs` | 返工轮（r2）wf-old-13 专用验收脚本：三视口结构七项 + 邻近 wf-old-01/15 回归 + 网络/解码核对，产物全部新建拒绝覆盖 | 同上；r2 新增（2026-11-19） |
| `scripts/w16-s7-p8-paircheck-r5.mjs` | r5 同输入前后配对对照脚本：13 对象 + wf-old-02 22 容量的 before（source-r5 源渲染）/after（repaired）逐视口截图与照片指纹核对；fp-new-08/fp-new-29 交叠几何随测 | 执行令允许；r5 新增（2026-11-19） |
| `tests/w16-s7-p8-visual-layout-repair.config.ts` | 断言专用 Playwright 配置。**位置偏差**：计划原定根目录 `playwright.w16-s7-p8-*.config.ts`；根目录配置需扩 tsconfig.json/tsconfig.lint.json 逐文件清单（两个既有文件在写域外），迁移入 tests/ glob 零扩清单 | 执行令允许 tests/ 下 P8 前缀新文件；偏差与理由见证据文档 §2.1 |
| `tests/e2e/w16-s7-p8-visual-layout-repair.spec.ts` | 109 例断言集（PSB_P8_TARGET=source 先败 / =derived 全绿） | 执行令允许 |
| `tests/w16-s7-p8-derived-manifest.mjs` | 清单静态断言 182 项（node 直跑，vitest 只收 tests/**/*.test.ts(x) 不会捞入） | 同上 |
| `apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/` 整树 | derived/ 55 文件、previews/repaired/ 36 份、screenshots/before/ 145 张 + after/ 212 张（含返工轮 5 张）、evidence/ 16 文件 | 执行令允许该目录下全部新建；`block-adapted/` 只读保护面零改动，修复以版本化副本承载 |
| `docs/dev/w16-s7-p8-visual-layout-repair-{execution-prompt,plan,evidence,handoff,notes}.md` | 执行令、计划、证据、交接、工作树手记 | 执行令允许 docs/dev/ 下 w16-s7-p8 前缀新文件 |
| `docs/ROADMAP.md` | §2 P8 进度段（实施轮已加，文档员补验收状态一句）+ §4.5 S7/P4 条目末尾补 P8 一句；均为既有修改条目内追加 | 执行令允许 ROADMAP 进度段 |
| `docs/README.md` | 仅由 `node scripts/check-agent-docs.mjs --write-index` 再生成 | 执行令明确该文件仅可由索引脚本生成 |

### 1.2 仓外新建（`E:/project/code/Photography/_handoffs/w16-s7-p8-visual-layout-repair/`）

- `baseline/`：P8 开工前仓内快照（1,633 文件镜像：apps/site-runtime/src、templates、review-assets、docs、scripts、tests、根配置 20 文件逐字节 cmp）+ `git-status-porcelain-v1-z.raw`（616 项原始字节 29,600 B）+ `pnpm-lock-sha256.json`。
- `tmp/`：`source-run-final.txt`（先败全量输出，尾部 `32 passed (1.3m)` / `SOURCE FINAL EXIT=1`）、`derived-run-final.txt`（尾部 `109 passed (1.0m)` / `DERIVED FINAL EXIT=0`）、`pnpm-check*.txt`、`untracked-now.txt`（未跟踪清单，供独立对账）、`diag-overflow.mjs`、`check-css.mjs`（诊断脚本）、`roadmap-before-docwriter.md`（文档员改 ROADMAP 前的逐字节快照，用于最小改动证明）。

### 1.3 明确未写入（零改动实证）

- 四保护树 `apps/site-runtime/{design-exports,block-drafts,block-adapted,style-families}`：P5 聚合复算 `693 文件 / 6,678,906 B / e63840ce…` 与封存值逐字一致（文档员 exit 0 实测）。
- `review-assets/w16-s7-p6-asset-review` 与 `w16-s7-p7-human-review`、P7 树 `E:/project/code/Photography/w16-s7-p7-human-review-workflow`：`git diff --stat` 输出为空（实施/验收轮实测）。
- 生产 registry `apps/site-runtime/style-families/black-gold/family.json`：quarantined / 0/0/0 / license unknown 未变（P7 `--verify` 1224/1224，文档员 exit 0 实测）。
- 16 个拒收块：未进入任何预览、修复或登记（文件名 + 实例属性双向零进入，`--verify` 与 manifest 双重复核）。
- `pnpm-lock.yaml`：SHA-256 `b0433ec6…` 未变（文档员实测），零依赖新增。
- 共享层 `apps/site-runtime/src/`、`apps/site-runtime/templates/`、`packages/templates` 渲染器：grep 复核无共享根因，渲染器契约履行正确，均未改动。

## 2. 未验证边界（如实列出，验收时不视为已证）

1. **~~wf-old-13 待返工~~ → 已返工复验通过（r2，2026-11-19 当日）**：r1 修复脚本 splice `keepCloses: 0` 误删簇收口致横滚塌缩（r1 唯一不通过项，历史证据保留于证据文档 §3.2）；r2 修正为 `keepCloses: 1`、扩充横轨/簇并列七项结构断言（破损态先败 3 红 → 转绿）、派生层确定性重建（manifest 差异恰为 wf-old-13）、独立脚本三视口复验 + 邻近 wf-old-01/15 零回归 + 图片高度形态与原页一致性探针。**当前 27 块全部过验收口径**，全过程见证据文档 §8。
2. **5 个未复现候选未修复**（hl-new-63/52/68、fp-new-25/06）：现实长度内容未触发写死阈值，仅作邻近对照；fp-new-25 与 fp-old-30「逐字孪生」未做 diff 实测。
3. **派生修复未回流 `block-adapted/`（授权回流尝试后触发决策门，当日回滚待拍板）**：2026-11-19 站长授权回流，回流本身执行成功（守卫+read-back 全过，证据文档 §9.3），但回流后 `pnpm check` 出现 8 文件 38 处产品基准失败（S3 批适配黄金基准要求原位==管线重建输出；P6 cross-index 哈希一致性等），超出本轮授权，已按决策门规则回滚至仓外快照（现场全绿）。回流能力（`--backflow`）、54 文件快照（`_handoffs/…/pre-backflow/`）与守卫全部保留；主对话待拍板项已拍板（2026-11-19 站长选①）：**保持派生层修复、原位不回流**，P6 重算不适用；回流能力与仓外快照留档备查。
4. **补丁往返演练已执行**（r1 封存轮实跑正向应用→逐字节比对→反向还原→真树 `--check --reverse`，回执 §2 #10–#16；r2 重新封存再次执行，见回执返工轮附录）：镜像与往返不含 screenshots 大二进制（352+5 张，以清单 SHA 单独登记）。
5. **packages/templates 渲染器本体未运行**：该包无 dist 构建，TS 源不可直跑；wf-old-02「照片不足 22 张整块不渲染」的结论依据为源码逐行引用（`block-markers.ts:49`、`block-render.ts:73-75`/`:98-99`）+ 自渲演示副本，两者在证据中分开陈述。
6. **spec 的 after/asis 既有截图未在验收轮重跑 spec**（避免覆盖既有文件，硬边界禁止）：验收全部断言以三个独立 verify 脚本重新执行；`repaired/wf-old-02.html` 默认样例页未被 spec 直接访问（断言页为 -5items/-22items 两版，默认页已生成在盘、生成器相同仅条目集不同）。
7. **残留观察与范围外残留**：fp-new-08 stress@1366 标题与右上装饰小字局部叠压（后续打磨项，超出本轮授权）；fp-new-29 390 个别标签与正文小面积交叠（计划预告取舍）；断词折断披露（hl-new-51/56）；wf-old-06「ALL 72」徽标等范围外原设计文案未动（不在计划 §4.2.13 清单）。
8. **`pnpm test:e2e` / `pnpm test:desktop` 未跑**：不在计划回归清单，执行令亦未要求。
9. **用户逐项审阅与主对话独立验收未发生**：本批所有「验收」均为验收员机器实测 + 目视核对，不构成逐项人工审阅；该两项按流程不属于 P8 执行轮。
10. **端口占用为时点事实**：4629 在多数时点被他人进程占用（实测 PID 32520/23044/33608 等不同时点）；全轮以探活换口绕开、零终止他人进程，主对话复验时需同样先探活。

## 3. 给主对话独立验收的材料清单

### 3.1 仓内（仓根 `E:/project/code/Photography/w16-s7-p8-visual-layout-repair`）

1. 五份文档：`docs/dev/w16-s7-p8-visual-layout-repair-{execution-prompt,plan,evidence,handoff,notes}.md`。
2. 派生修复：`apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/derived/`（27 块 ×2 + manifest.json，绑定源/派生 SHA-256）。
3. 修复后预览：`…/previews/repaired/` 36 份（含 wf-old-02 的 5items/22items 两版）。
4. 截图：`…/screenshots/before/` 145 张（含 `asis/` 子目录）与 `…/screenshots/after/` 207 张（直层 + `asis/`）——修复前同一视口对照可直接逐对查看。
5. 证据与测量：`…/evidence/` 14 文件（repro-* 6 个、verify-* 8 个）。
6. 断言与脚本：`tests/w16-s7-p8-visual-layout-repair.config.ts`、`tests/e2e/w16-s7-p8-visual-layout-repair.spec.ts`、`tests/w16-s7-p8-derived-manifest.mjs`、`scripts/` 下 8 个 `w16-s7-p8-*.mjs`。

### 3.2 仓外（`E:/project/code/Photography/_handoffs/w16-s7-p8-visual-layout-repair/`）

1. `baseline/`：开工前快照与 git-status 原始字节（616 项）、pnpm-lock SHA 封存——独立验收对账的基准。
2. `tmp/source-run-final.txt` 与 `tmp/derived-run-final.txt`：先败与全绿的全量输出。
3. `tmp/pnpm-check*.txt`、`tmp/untracked-now.txt`：全量门禁与未跟踪对账材料。
4. `tmp/roadmap-before-docwriter.md`：文档员改 ROADMAP 前快照（可用 `cmp`/`diff` 证明仅追加最小文字）。
5. r5 定向返修新增：`previews/source-r5/`（14 页源态渲染）、`screenshots/pair-r5/{before,after}/`（84 张同输入配对图）与两轮过程留档 `pair-r5-prefp29fix/`、`pair-r5-fp08leftalign/`、`screenshots/after-r5/`、`screenshots/after-r5-strikeout/`、`evidence/pair-r5-manifest.json`、`evidence/verify-wf13-rework-heights-probe.md`、`evidence/r5-wf-old-02-source-5items-render-failure.txt`；仓外 `tmp/r5-*.txt`。
6. 回流尝试（2026-11-19）新增：`pre-backflow/`（54 文件缺陷原件 + SHA256SUMS.txt）、`tmp/manifest-backflow-attempt.json`、`tmp/backflow-pnpm-check.txt`（38 失败日志）、`tmp/backflow-revert-pnpm-check.txt`（回滚后全绿）。
6. 返工轮（r2）新增：`tmp/wf13-rework-fail-first.txt`（破损态先败 3 红）、`tmp/wf13-rework-derived-pass.txt`（修正后 3 绿）、`tmp/wf13-rework-derived-full.txt`（全量 derived 全绿）、`tmp/wf13-rework-source-fail.txt`（源页先败复录）、`tmp/wf13-rework-pnpm-check2.txt`（pnpm check 复跑 exit 0）、`tmp/manifest-pre-wf13-rework.json`（r1 清单留档，供逐块比对「差异恰为 wf-old-13」）。

### 3.3 建议复跑命令（各附期望结果；跑 pnpm 命令先设 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000 PSB_TEST_PORT_BASE=4620`）

1. `node E:/project/code/Photography/_handoffs/w16-s7-p5-local-media-fonts-execution-20261117/scripts/protected-surface.mjs <仓根>` → `693 / 6678906 / e63840ce…`（只读）。
2. `node scripts/w16-s7-p7-human-review.mjs --verify` → 1224/1224，exit 0。
3. `node scripts/w16-s7-p8-build-derived.mjs --verify` → exit 0。
4. `node tests/w16-s7-p8-derived-manifest.mjs` → 182 项，exit 0。
5. `PSB_P8_TARGET=source pnpm exec playwright test --config tests/w16-s7-p8-visual-layout-repair.config.ts` → 77 failed / 32 passed，exit 1（对既有复现页先败）。
6. `PSB_P8_TARGET=derived PSB_P8_SHOT_DIR=after-r5 pnpm exec playwright test …` → **97 passed / 0 failed**，exit 0（r5 起移除现象类五块的 12 例画幅断言；wf-old-13 结构断言保留）。先败口径：`PSB_P8_TARGET=source …` → 65 failed / 32 passed，exit 1。
6b. `node scripts/w16-s7-p8-paircheck-r5.mjs` → exit 0（42 组配对照片指纹一致；fp-new-08 三视口零交叠；fp-new-29 零交叠）。
6c. `node scripts/w16-s7-p8-build-derived.mjs --render-source --write`（新目录首建时）→ 14 页源态渲染 + wf-old-02 5 容量失败证据。
7. `pnpm check` → exit 0（当前记录：233 文件 3,382 passed + 1 skipped；r2 复跑同值）。
8. `pnpm docs:check`、`git diff --check` → exit 0。
9. `git status --porcelain=v1` 对账：修改集 134 不变；未跟踪差额与 `tmp/untracked-now.txt` 逐条核对。
10. 返工轮（r2）专项复跑：`PSB_P8_TARGET=derived … -g wf-old-13` → 3 passed；`PSB_P8_TARGET=source … -g wf-old-13` → 3 failed / exit 1（源页先败语义）；`node scripts/w16-s7-p8-verify-wf13-rework.mjs`（先起 4629 静态服务，探活 FREE 再跑）→ 结构 PASS + 邻近 PASS，exit 0；`node scripts/w16-s7-p8-build-derived.mjs --verify` 与 `node tests/w16-s7-p8-derived-manifest.mjs` → 均 exit 0。

## 4. 回滚路径摘要（未演练，按此顺序手工执行）

1. 删除本轮新建：`apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/` 整树、`docs/dev/` 下 5 个 w16-s7-p8 文档、`scripts/` 8 个、`tests/` 3 个 P8 文件、仓外 `tmp/` 本轮临时件。
2. 恢复既有文件两处：`docs/ROADMAP.md` 用仓外 `baseline/docs/ROADMAP.md`（或 `tmp/roadmap-before-docwriter.md`，实施轮段落已在其中）逐字节覆盖回滚；`docs/README.md` 重跑 `node scripts/check-agent-docs.mjs --write-index` 再生成。
3. 验证三件套：`git status` 条目按留存清单豁免后与封存基线 616 项对账 + P5 聚合复算（§3.3 第 1 条）+ `node scripts/w16-s7-p7-human-review.mjs --verify` exit 0。禁止一切 git 恢复类命令。
