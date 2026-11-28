---
title: W16 S7 P3 G04 导出/模板版本边界回归——交接
summary: G04测试片交主对话独立验收；导出与模板列表六格实测、exports空目录副作用坐实、模板schema信封分列；残余归PR-01/02、Q03、G09/Q08、P4、B-02等原归属
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-v2-export-template-boundary-plan.md
  - docs/dev/w16-s7-p3-v2-export-template-boundary-evidence.md
---

# W16 S7 P3 G04「导出/模板版本边界回归」交接

## 1. 交付什么

G04 测试片，**待主对话独立验收**，不自行宣布验收通过：

- `tests/unit/skill-cli/export-version-boundary.test.ts`：3 例（CLI 真实 `main` 合法 v2 /
  未来版本 export 两格 + 私有快照助手自证）。合法 v2 经真实 `writeProjectV2` 落盘 +
  `readProjectDocument` 复核 kind=v2；未来版本为 v1 夹具外部改盘 `schemaVersion=3`；
  git 基线四项 + `.lock` + `--out` 路径 + 全树无 zip 五轴分列；观察 `main` 返回值与
  stdout 信封，不称 OS 退出码。
- `tests/unit/studio/server/export-template-version-boundary.test.ts`：6 例（Studio 真实
  回环 HTTP：合法 v2 / 未来版本 × `POST /api/export`、`GET /api/templates` 四格 + 既有
  exports 产物保护对照 + 快照助手自证）。合法 v2 同样 writer+reader 双验后 `open ok`；
  未来版本明确「先 open 可打开的 v1，再外部改盘」时序；同步 HTTP 精确 200、非 202、
  无 taskId；模板列表为旧 `readProject` ok:false 的既有 `schema` 信封（非 version 形态）；
  产物保护对照预置两 zip（其一命中注入时钟本地时间戳名迫使 `-2` 选名探测）验证既有
  文件一字节不动。
- 四份新增文档（计划 / 证据 / 交接 / 手记）+ ROADMAP §2 一段与 §4.5 S7 一句 + 官方
  索引 README。

写域恰八文件；产品源码、既有测试/helpers/fixtures、旧矩阵、包/锁、ADR/冻结契约/
ARCHITECTURE、保护资产、registry 零改动。模板换版/复制拒绝零重复新增，由
template-write-guard 经六文件组合复跑继承。

## 2. 关键事实（验收锚点）

1. **CLI 双格同门**：合法 v2（found=2）与未来版本（found=3）都被 `versionGate`
   （supported=1）拒绝——`version{found,supported}` 信封、`main` 返回 6；`dist/` 在场
   排除「缺产物被拒」混淆（dist 缺失是 `precondition/dist-missing` 不同形）。CLI 在
   版本门前零输出（无目录、无 zip）。
2. **Studio 导出同步信封**：`POST /api/export` HTTP 精确 200（非 202、无 taskId、不走
   任务队列，ADR-0050 不建任务流）；信封 `version{found, supported}` 与 CLI 同源
   （`runExport` 共用实现）。
3. **产物目录轴 ≠ zip 文件轴**：`exportSiteZip` 先 mkdir `exports/` 并选名
   （`export.ts:56-58`），版本拒绝后 `exports/` **空目录留存**（S1/S2）；既有产物保护
   对照（S5）确认预置 zip 字节原样、无 `-2` 落盘。CLI 半边无此副作用。
4. **模板列表不是 version 形态**：`GET /api/templates` 在合法 v2 / 未来版本下走旧
   `readProject` ok:false → 既有 `schema` 信封（`template.ts:121-126`），纯只读零变化。
5. **痕迹轴实测勘误**：SSE 有限窗口内实测到 watcher 对先前 `writeProjectV2` 原子写的
   去抖 `file.changed`（project.json）（写先于订阅）；收窄后的断言是「窗口内无任务流
   事件（watcher 痕迹除外）」。两次首败日志独立保留（evidence §6）。
6. **计数对账**：两新增文件 9 passed；六文件组合 49 passed（分文件 3/6/4/4/8/24）；
   `pnpm check` 221 文件 3220 passed + 1 skipped = 基线 219/3211+1 + 2 文件 9 例精确
   对账；lint 3 条既有 warning 与 G12 验收记录一致。
7. **E09 勘误候选**：`v2.writesArtifacts: false` 对 Studio 半边不完整（目录轴 true），
   候选表述见 evidence §7；旧矩阵零改动，是否采纳归主对话。

## 3. 边界（本片不做 / 不裁决）

不修 G04 产品可用性，不改版本门、HTTP 状态、读盘顺序、错误策略、锁、文件格式或冻结
契约；不开放 v2 export/publish/template 写权限；不删除或隐藏 `exports/` 空目录副作用
（不「顺手改产品」）；不重做进度分母（G12 已收口）、不重复全仓审计；不裁决发布政策
（PR-01/02、P-A）、Q03、G09/Q08、Q01 兼容窗口、P4、B-02 与迁移恢复/Git 历史/兼容
窗口；不关闭 G01/S7/W16，不放行生产。G04 是否整体收口由主对话裁决。

## 4. 回滚

- 八文件增量补丁以继承真前像为准封存仓外
  （`C:/Users/fzp/AppData/Local/Temp/w16-g04-export-template-boundary-20261114/`），
  仓内不嵌补丁自身 SHA；回执记录 bytes/SHA/头数、完整源指纹、时间、命令 EXIT。
- 真树仅 `git apply --reverse --check`。
- 仓外 `core.autocrlf=false` 普通副本实际逆向恢复 1980 全视图并移除六新增，再正向
  恢复终态；逐 bytes/SHA 核 missing/different/extra 三表。
- 封存后零仓内编辑；确需改动另名重封重验，保留首败和旧件。

## 5. 验收建议路径

1. 复核开工核对回执（evidence §1，含 status `-z -uall` 口径说明）。
2. 复跑两新增文件与六文件组合（命令与 EXIT 见 evidence §5），对账 9 / 49 / 221-3220+1。
3. 逐格对照 evidence §3 六格表与 §6 两次首败归因（原始日志在仓外证据目录独立命名）。
4. 核对 E09 勘误候选（evidence §7）并裁决采纳与否。
5. 复核八文件白名单、保护面聚合 SHA、48 链接、HEAD/暂存区与回滚往返三表。
