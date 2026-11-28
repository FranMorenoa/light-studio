# 2026-11-20 · W16 F1-B 同站联合复验（终点把关）工作树手记

> 实际执行日期 2026-11-21（文件名按执行令指定沿用 2026-11-20 前缀）。分支
> `codex/w16-first-release-f1-02-content-write`，基线 HEAD `ef29e08`（全程未动）。本轮
> **未暂存、未提交、未合并、未推送**，待主对话独立验收。报告：
> `apps/site-runtime/review-assets/w16-f1b-joint-report/REPORT.md`（证据在同级 `10-verify\`）。

## 本轮做了什么（边界：只写证据与报告，零源码改动）

- 同站联合复验五项：①站点指纹（4 提交、六原件哈希、素材索引、四条只读读回）与封存逐条一致；
  ②重开 Studio 服务层核对最后一次保存内容一致（pages 0 / works 2 / collections 1 / assets 6，
  风格族摘要 b8455529… 同封存）；③④⑤正式 dist / ZIP / 离线复验**未做到**——产物不存在，
  对应里程碑 1/2/3 交接待话标注未执行，本轮按令不补做，如实记录。
- 终局门禁按序实跑并回写报告 §3（结果与退出码见报告，命令与日志路径随文）。
- 两份落盘文件：联合候选报告 `REPORT.md` 与本手记；零源码、零暂存、零提交。

## 边界阻断与发现（下一会话/验收需要知道的）

1. **`pnpm check` 的既有基线失败**：唯一失败为 `tests/unit/media/local-photo-manifest.test.ts`
   缺 `dist/` 构建产物，与 F1-02 交付记录（`w16-f1-02-content-write\04-gates\after-impl-pnpm-check-attempt3.log`）
   及 Stage B 手记 :12 逐字一致；本轮以同文件、同断言的既有基线日志核对，未放宽、未伪造 dist、
   未隐藏新失败（本轮跑批结果与比对结论见报告 §3.1 回写）。
2. **展开项计数差额未逐项归因**：交接对账展开 3747 → 本轮实测 3818（差 71 = 本轮 13 份证据 +
   交接时点后已在场的其余未跟踪文件）。普通项 685、暂存 0、删除 0 是对账主判据，三项全部一致；
   展开项差额性质均为未跟踪证据/杂项新增（含 `.trae/documents\` 4 个工具遗留文件，未动），无删除。
   未做到逐文件归因，如实记录，不影响 HEAD/暂存/删除/保护树四项主判据。
3. **`GET /api/library` 在 v2 报 version 门（found:2/supported:1）**：与 Stage B 手记
   `2026-11-20-w16-f102-stage-b-import-工作树手记.md`「素材库读取层在 v2 仍断，属预期中间态」
   落档一致，非本轮新失败；界面素材库网格数据源 `/api/state` 已核对一致
   （`apps/studio/src/ui/features/library/LibraryPage.tsx:71-76`）。接通顺序仍属后续批次决策。
4. **浏览器界面级重开未重放**：本轮复验二以服务层接口核对（与界面同一打开顺序）替代；
   界面渲染行为对照既有截图（`20-stage-b\03-positive\13/14-restart-*.png`）未重放，如实标注。
5. **正式 dist / ZIP / 离线复验三条全部缺产物**：产物不存在是「里程碑 1/2/3 未执行」的直接后果；
   不得手拼 dist 或临时打包伪造证据。下一执行轮补产物后按报告 §1.3～§1.5 口径补验。

## 待拍板项

1. **导入素材的 Git 正式历史**（沿 Stage B 手记待拍板项 3，未决）：Studio 导入不自动提交，
   CLI 建作品/合集各自成笔——「作品在历史、素材索引未跟踪」中间态是设计语义还是需补提交入口，
   三选项（导入后补提交 / 显式提交入口 / 接受中间态+检查提示）仍在
   `w16-f1-02-repair-import\20-stage-b\01-plan.md` :237-239 待站长拍板。
2. **正式风格族准入**（沿 Stage B 手记待拍板项 4）：正式发布前至少一个 approved 风格族进
   生产登记，否则正式用户建站链路不成立；生产登记与素材准入（P4）归站长。
3. **里程碑 1/2/3 的执行时点**（本轮新增记录项）：打包（ZIP/正式 dist）、分发评审与离线复验
   全部未执行；何时补做、由哪轮执行，需工作流派发明确，验收前不得以受控产物冒充正式产物。

## 门禁与证据指针

- 报告与证据：`E:\project\code\Photography\w16-first-release-f1-02-content-write\apps\site-runtime\review-assets\w16-f1b-joint-report\`
- 上节点独立复核：`E:\project\code\Photography\_scratch-w16-f1b-r1\stageb-verify-round1\`
- 本轮一次性材料：`E:\project\code\Photography\_scratch-w16-f1b-r1\joint-verify-final\`（可丢弃）
- 回滚基线：`w16-f1-02-stage-b-repair-5\90-baseline-fingerprints.md`（本轮零源码改动，未触发）
