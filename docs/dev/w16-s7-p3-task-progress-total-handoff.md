---
title: W16 S7 P3 G12 任务进度语言总数——交接
summary: G12修复候选交主对话独立验收；失败层全保持；残余归PR-01/02、Q03、G09/Q08、P4、B-02等原归属
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-task-progress-total-plan.md
  - docs/dev/w16-s7-p3-task-progress-total-evidence.md
---

# W16 S7 P3 G12「构建/发布任务进度语言总数」交接

## 1. 交付什么

G12 最小修复候选，**待主对话独立验收**，不自行宣布验收通过：

- `apps/studio/src/server/state.ts`：私有 `readDeclaredLocaleTotal`（先原 `readProject` 保持 v1 取值与坏盘抛错层；`ok:false` 即版本高于 v1 时用 `readProjectDocument` 补读声明语言数；fallback 内的 `.catch(() => null)` 不按异常类型筛选，接住第二次读取的全部拒绝并折算回旧值 0——仅在第一次读取 `ok:false` 后执行，第一次读取的坏盘抛错不在 catch 内；两次读取间外部变化未实测）；`startBuild` / `startPublish` 各一行接线。每次请求新鲜读盘，不缓存。
- `tests/unit/studio/server/task-progress-total.test.ts`：15 例（合法 v2 两入口进度分母、v2 真实构建成功例 write 帧、外部改语言新鲜读盘、v1 两入口控制、future/坏 JSON/非法 v1/非法 v2 四类失败层保持、助手自证）。
- 四份新增文档 + ROADMAP §2/§4.5 最小同步 + 官方索引 README。

写域恰八文件，与执行令一致；`tasks.ts`、锁、版本门、事件 schema、UI、既有测试/夹具/契约/依赖零改动。

## 2. 关键事实（验收锚点）

1. **失败层全保持**（源 D 实测，日志在仓外证据目录）：合法 v2 发布仍 202 + `task.done{ok:false,errorKind:'version'}`；future 版本 `total=0` + version；坏 JSON/非法 v1 形状 HTTP `internal(stage=http)` 无任务；非法 v2 仍是 202 + 任务内失败（build internal / publish version），未搬到锁外 HTTP 层。
2. **同源红绿**：冻结测试源 `e0430ba3…`（源 D）在仓外隔离副本（旧 state 前像 `0e5deec9…`、离线安装、16 个 @psb 链接 realpath 全在副本内不回真树）4 红/11 绿，红例全部归因合法 v2 `total=0`；真树实现后同源 15 passed。真树全程未切回前像。
3. **计数对账**：六文件 69 passed、lock-matrix 20 passed、`pnpm check` 219 文件 3211 passed + 1 skipped（基线 218/3196+1 + 新文件 15 例，精确对账）。
4. **五轴**：T2/E 组零写（含 `.lock`/`dist`/`.git` 不存在、源目录集合同账）；T3/C2 成功例新增仅 `dist/` 轴。快照含目录哨兵 + 助手自证，沿用上片通过验收的同构实现。
5. **保护面**：693 文件聚合 `e63840ce…ccadd9` 开工与终态均一致（终态复核见仓外回执）；1974 继承清单零差异。

## 3. 测试源演进记录（诚实披露）

定稿经历 A（探针定稿）→ B（T3/T4 夹具重写）→ C（prettier）→ D（eslint）四段，**历史如实分层**：A 段绿态 14/15（T3 夹具失败）是未全绿过程记录、不称完整转绿；B/C/D 段各自重建了完整同源红绿（红态在仓外隔离副本实跑），主对话验收核实的交卷链为 D 段；A/B/C/D 旧日志均另名保留、不追造历史。T3 首版 `syntheticFixture` 在 Studio 链路失败的根因（`block-source.ts:162-195`：宿主注入存在时项目内族根被忽略）已在 evidence §4.2 记录，处置按 `blocks.test.ts` 既有先例注入自建 approved 族根，不 mock、不注册生产资产。

## 4. 残余与归属（保持原状，本轮未动）

- PR-01/PR-02（发布分派政策）、G04/E08、Q03（v2 导入等）、G09/Q08（混合版本读取/修复策略）、Q01（兼容窗口）、P4（来源/字体/许可/生产准入）、B-02（性能计量口径）：原归属不变。
- 迁移恢复冲突、Git 历史、兼容窗口、退场条件：原归属不变。
- 本片不关闭 G01/S7/W16，不放行生产，不改 `supported=1` / `LATEST_SCHEMA_VERSION=2`，不开放 v2 发布。
- 合法 v2 构建成功例（T3）只证明隔离夹具下的预览构建链路真实可用，不据此宣布 v2 生产构建/发布可用。

## 5. 回滚

增量补丁仅八文件（实际变化文件），封存于仓外证据目录（bytes/SHA/头数/生成时间/命令 EXIT/正逆向三表见回执）；真树仅做过 `git apply --reverse --check`，未实际回滚。前像三份（state.ts / ROADMAP.md / README.md）在 preimages/；新增五文件无前像。

## 6. 验收建议路径

1. 核对仓外证据目录：preimages 三份 SHA、frozen-sources.txt、red-replica-final-red.log / red-replica-red-d.log（副本红态）、final-green-d.log（真树绿）、six-files-d.log、lock-matrix-d.log、pnpm-check-final.log。
2. 主对话可独立复跑：定向 15 例、六文件 69、lock-matrix 20、`pnpm check` 219 文件 3211+1。
3. 抽查 `state.ts` diff：确认仅 `readDeclaredLocaleTotal` 与两行接线；抽查 helper 的 catch 范围注释与实现一致。

## 7. 返修 R1～R3 轮（2026-11-14，主对话验收 findings 落地）

主对话独立验收整体暂不通过，仅返修测试防线与材料；产品修复本体已核实、本轮不重做。返修证据在仓外另名目录 `C:/Users/fzp/AppData/Local/Temp/w16-g12-repair-20261114/`：

- **R1**：`runTask` 一处统一 `expect(response.status).toBe(202)`（不删例、不放宽、不新增 it、不改产品 routes）；测试源演进为 `046a0a87…458137`。仓外副本重放管理同款 202→200 变异（仅 `tpt-badv2` 夹具命中）：**E4a/E4b 恰因 `expected 200 to be 202` 失败（2 failed / 13 passed）**，干净对照 15 passed。变异属助手防线自证，与 G12 产品红绿分列。
- **R2**：plan §5 按真实终态修正（T3/T4 `buildableV2Fixture`、E4 先 open typical v1 再写非法 v2、快照允许 `dist` 自身）；`state.ts` 注释更正为「catch 不按异常类型筛选、接住 fallback 第二次读取的全部拒绝、仅在第一次 `ok:false` 后执行、第一次读取坏盘不在 catch 内、两次读取间外部变化未实测」——方法体与两接线执行语义保持（返修后 `8791630c…aa1b1`，执行语义等价管理核实的 `714bae1d…`）。
- **R3**：终态冻结与红绿结构化回执 `final-freeze-receipt.json`（八项 SHA、命令/命令文本 SHA `1f8ac275…700c3`、cwd、Node/环境、安装 EXIT、逐例归因）；旧 `frozen-sources.txt` 与 A/B/C/D 日志保留；A 段按事实标注「未全绿过程记录（绿态 14/15，T3 夹具失败）」。**返修终态权威同源红绿**：同一终态测试/命令/helpers/夹具下，副本旧 state 前像 4 红/11 绿（归因 G12 total=0）→ 副本返修实现 15 绿 → 真树 15 绿；副本 16 个 @psb 链接 realpath 全在副本内，真树未切回前像。
