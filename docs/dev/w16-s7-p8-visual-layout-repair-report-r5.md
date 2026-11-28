---
title: W16 S7 P8 视觉布局返修 r5 定向返修候选报告
summary: 主对话独立验收 r4 暂不通过后的定向返修候选——瀑布流范围重划（五现象类块回退源样、布局缺陷收窄 11 块）、fp-new-08 标题×参数面板三视口交叠修复（先败 3 红转绿）、fp-new-29 手机档标签压正文复现修复（63.5×15px→清零）、极简 7 + 椭圆 6 同输入前后配对重做（42 组照片指纹全一致）；派生态断言 97/0、源态先败 65/32、全仓检查 233 文件全过、P7 继承校验 1224/1224；结果为候选，未提交未推送，不改生产登记。
status: living
updated: 2026-11-19
sources:
  - docs/dev/w16-s7-p8-visual-layout-repair-execution-prompt.md
  - docs/dev/w16-s7-p8-visual-layout-repair-evidence.md
  - docs/dev/w16-s7-p8-visual-layout-repair-handoff.md
  - docs/dev/w16-s7-p8-visual-layout-repair-notes.md
---

# W16 S7 P8 视觉布局返修 r5 定向返修候选报告

> 状态：候选（交回主对话独立验收）。未提交、未合并、未推送；不关闭 S7/W16；不改来源、许可、拒收结论与生产登记；只在评审副本修复，原位零写入。用户只提供总体反馈与验收复审意见，未逐项人工审阅；下述复现均为执行者真实浏览器实测。

## 1. 对验收三项意见的逐项处置

### 1.1 意见 3——瀑布流范围重新划分（已执行）

- **划出现象类（不计入已修复视觉缺陷）**：wf-old-03 / 06 / 08 / 09 / 10-mosaic 五块——缺陷实为画幅偏好（等高/固定画幅）、统计文案（72/42 等写死计数）与死控件，未复现空列、空框、重复图或缺图；五块的画幅交替 CSS、文案改写、按钮改造**全部回退**，派生副本与源逐字节一致（manifest 第 7 组断言核对，192 项全过）。
- **保留布局缺陷修复（11 块）**：wf-old-01 / 07（伪空列+同图三现）、wf-old-02（照片不足整块不渲染）、wf-old-04（每行右端固定空 1 列）、wf-old-11（跨格伪空列）、wf-old-13（同图三现+空下轨）、wf-old-14 / 15 / 16（整排空框/缺图）；wf-old-13 的横向并列结构断言（七项）保留并复验通过。
- **新计数口径**：瀑布流修复对象 = 9 条矩阵 / 11 块；现象类 5 块仅作对照，不再以「视觉缺陷已修复」名义出现。

### 1.2 意见 1——fp-new-08 交叠修复、fp-new-29 复核（已执行）

- **fp-new-08**：r4 修复版标题带与右上参数面板在三视口边界盒相交（先败实测面积 20640 / 24768 / 32832 px²，三用例全红，日志 `tmp/r5-fp08-strikeout.txt`、截图 `screenshots/after-r5-strikeout/`）。修复 = 参数面板撤绝对定位入文档流 + 右对齐等值 CSS 增补（不隐藏、不缩字）；修后 spec 三用例绿、paircheck 三视口交叠 0，面板恢复右上构图、标题带独立其下（`screenshots/pair-r5/after/fp-new-08-*.png`）。
- **fp-new-29**：手机档（390×844）实测**复现** APEX_NODE 装饰标签压正文（63.5×15px，整枚落入正文框，`evidence/pair-r5-manifest.json`）；最小修复 `top-1/2 → top-8`（与同族标签同位、不触发裁切断言）；复测 overlaps = []。

### 1.3 意见 2——同输入前后对照重做（已执行）

- 新增 `--render-source`：用与修复预览**完全相同的渲染器、同一组照片、同序、同文案、同页面壳**渲染源模板，产出 `previews/source-r5/` 14 页；before 与 after 的唯一差异即模板修复本身。
- `scripts/w16-s7-p8-paircheck-r5.mjs`：13 对象 × 3 视口 + wf-old-02 22 容量 × 3 视口 = 42 组配对，before/after 截图 84 张全新落 `screenshots/pair-r5/{before,after}/`；**逐对象照片路径列表指纹（SHA-256 前 16 位）42 组全部一致**——选图漂移防线的直接证明。
- wf-old-02 容量探针：22 条目输入同输入配对（源可渲染 vs 修复版）；5 条目输入源模板**渲染失败原文留档**（`{{item.5.image}}` 未解析——「照片不足整块不渲染」缺陷的直接证据），修复版正常渲染 5 格。
- 旧图零覆盖：r1–r4 全部旧截图原位保留；r5 过程两轮中间态也分别留档（`pair-r5-prefp29fix/`、`pair-r5-fp08leftalign/`）。

## 2. 本次通过数与复跑台账

| 检查 | 结果 |
| --- | --- |
| 派生层确定性重建 + `--verify` | 27 块（22 修复 + 5 现象类零改动）、36 份预览逐字节一致，exit 0 |
| 清单断言 `tests/w16-s7-p8-derived-manifest.mjs` | 192 项（含现象类副本==源 10 项），exit 0 |
| 派生态断言（`PSB_P8_SHOT_DIR=after-r5`） | **97 passed / 0 failed**，exit 0（109−12 移除的画幅断言） |
| 源态先败 | **65 failed / 32 passed**，exit 1（恰比 r1 少 12=移除断言；先败语义保持） |
| paircheck-r5 | exit 0：指纹 42/42 一致、fp-08 零交叠、fp-29 零交叠 |
| `pnpm check` | exit 0（233 文件全过；首跑仅新脚本格式红，格式化后复跑过） |
| P7 继承校验 | 1224/1224，exit 0 |
| 文档门禁三项 | 全部 exit 0 |

## 3. 未复现项与仍未验证项（如实）

- **未复现/不改**：极简类 5 个候选（hl-new-63/52/68、fp-new-25/06）维持未复现结论；现象类 5 块维持「不算布局缺陷」。
- **仍未验证**：85 个项目未逐页全查（同根因抽样口径不变）；`pnpm test:e2e`/`test:desktop` 不在本轮清单；渲染器本体未直接运行（无构建产物）；fp-new-25 与 fp-old-30「逐字孪生」未实测；现象类五块的画幅/文案/死控件是否另行打磨属站长后续决定；用户未逐项人工审阅。
- **边界**：原位文件与四保护树零字节变化（聚合指纹 `e63840ce…` 复算一致）；未检查任何浏览器历史数据。

## 4. 封存与回滚

- r4 全部材料保留：`tmp/w16-s7-p8-r4.patch` 等 predecessors、`b-r1..b-r4` 镜像、`roundtrip-start*`、`pre-backflow/` 快照、全部首败日志。
- r5 封存（补丁正反向往返 + 真树 `--check` + 清单指纹）见回执 §10 附录；回滚 = 反向应用 r5 补丁或从 `b-r4` 镜像恢复派生树。

## 5. 材料索引

- 仓内：[证据 §10](w16-s7-p8-visual-layout-repair-evidence.md) ｜ [交接](w16-s7-p8-visual-layout-repair-handoff.md) ｜ [手记卡点 10](w16-s7-p8-visual-layout-repair-notes.md) ｜ 配对截图 `apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/screenshots/pair-r5/`
- 仓外：`E:/project/code/Photography/_handoffs/w16-s7-p8-visual-layout-repair/`（回执、补丁、清单、`tmp/r5-*.txt` 日志）
