---
title: W16 S7 P3「模板两写入口只读防护」交接
summary: 交主对话复验的边界、回滚与开放项；模板两写点已关门，CLI W03/W04 与其余裁决不动；含验收返修轮修正
status: draft
date: 2026-11-11
---

# W16 S7 P3「模板两写入口只读防护」交接

## 1. 交什么

工作树 `w16-s7-p3-template-write-guard`（分支
`feat/w16-s7-p3-template-write-guard`，HEAD `ef29e08` 不变，全部未提交）：

- 产品唯一改动：`apps/studio/src/server/template.ts` —— W01（`POST /api/template`
  实际换版写 `site.preset`）与 W02（`POST /api/templates/duplicate` 复制写
  `templates/<to>/` 树）两个锁回调首部接入私有共享版本门
  `templateWriteVersionGate`；v1（或读不出有效文档）一律
  `precondition / invalid-state` 拒写（path：换版 `project.json`、复制
  `templates/<to>`），读盘抛错走既有 `ioFailure`。不新增诊断 code，不改
  schema / 锁用途 / 路由 / 模板语义 / 生产 loader / state.ts / content.ts /
  import.ts / helpers.ts / packages/*。**验收返修轮产品零改动。**
- 测试（终态实测，与主对话独立实跑一致）：守卫 **24** 条（真实 HTTP、零
  mock，冻结 SHA `747f300f…`）+ 受控算法 **9** 条（含 v1 对照锚；返修轮仅改
  文件头注释，冻结 SHA `8b41b4cd…`）+ template.test.ts 13 → **8** 条迁移
  （映射表见计划 §5.3）。两新增合计 33、三文件定向 41。
- 文档：计划（含 §10 返修计划）/ 证据 / 本交接 / 工作树手记 / ROADMAP §2
  一段与 §4.5 一句 / docs/README.md（脚本生成）。返修写域仅此七文件。
- 仓外材料：执行期在 `%TEMP%\wtg-logs\`（基线 / 首跑红 / 干净红 / 中间绿 /
  定向 / 目录 / pnpm check 全部命令日志；四将改文件真前像 `preimages\`；
  首轮 `rollback.patch` 与回执）；**返修轮在 `%TEMP%\wtg-logs\repair\`**
  （隔离同源红绿 `isolated-red.log` / `isolated-green.log` 与逐例归因回执
  `isolated-redgreen-receipt.json`、冻结测试源 SHA
  `frozen-test-sources.txt`、副本链接断言等）与
  `%TEMP%\wtg-acceptance-20261111\`（findings、返修令、七文件真前像
  `repair-preimages\`）。旧日志全部保留不覆盖。

## 2. 验收建议口径（返修轮更新）

1. **同源红绿对**：以返修轮隔离副本对为准（`repair/isolated-redgreen-receipt.json`）——
   终态测试源 × 真实产品前像 = 13 failed / 20 passed（12 缺门真红 + 1 继承
   后果，无夹具失败无断言缺陷）；恢复当前产品 = 33 passed；红绿命令完全
   相同，副本 `@psb/*` 全部解析在副本内，真实树文件未切换未覆盖。历史
   `red-original.log` / `red-clean.log` 为中间版测试源记录，仅作过程留档
   （其中干净红含 1 例夹具失败与 1 例继承后果，不得称 13 项全缺门）。
2. 复跑门禁：三文件定向 → `tests/unit/studio/server` 目录 → `pnpm check`
   （214 文件 3127 passed + 1 skipped）→ 文档门禁 → `git diff --check`。
3. 复核保护面：四树 693 文件聚合 `e63840ce…add9` 开工 / 收尾各实算一致；
   content.ts / package.json / pnpm-lock.yaml / family.json / 两历史矩阵六锚
   不变。
4. 完整视图逐文件核验（执行期 1941 + 本片 6 新增 = 1947）：缺失 0、白名单
   外漂移 0，新增仅本片文件。

## 3. 已定事实与裁定（返修轮同步）

1. **合法 v2 的拒绝层与信封**：模板两路由的锁外旧 `readProject`（v1-only）对
   合法 v2 走 `ok:false`（`project.schema_too_new` Result 分支，不抛错）→
   template.ts 既有 `schema` 信封；未来版本同层同信封；**只有坏 JSON 抛错**
   才经 HTTP 顶层 catch 成为 `internal / stage=http`。守卫 HTTP 实测到的是
   **锁外拒绝面、未到锁层**；锁层 `supported=1` 上限仅静态代码依据
   （`resolveWritePermission` 默认 `project` 用途、
   `SUPPORTED_SCHEMA_VERSION = 1`），未做锁层直接实测。首跑红曾误断言 v2 →
   `internal`，已按实测勘误（red-original.log 保留）。
2. **受控 swap 保留（验收已裁，不再是待拍板项）**：受控环境（替身锁 +
   readProject / loadLayersTolerant 版本适配）下合法 v2 盘面经真实门放行后，
   产品 `writeProject`（v1-only 写手）落盘为预备期 v1 元数据 + 新 preset——
   测试显式断言该结果并在文件头声明（非静默降版）。该用例仅记录受控环境旧
   算法行为，不证明真实 v2 / HTTP 换版已开放，也不代表批准 v2 降版政策；
   生产 `writeProject` 不改、用例保留不删。

## 4. 开放项（本片不动）

- G01 整体仍未关闭：CLI `psb content` 六动作 11 写子分支（W03）与
  `psb link set` 四 mode（W04）另片处理；P-A（v1 发布边界）随 P3 发布分派
  政策裁决。
- Q03（v2 管理权限）/ Q08（修复策略）/ G09（混合版本读取）/ Q01、Q03～Q08
  兼容窗口与退场继续开放。
- S7 总项未勾选，W16 未终验，生产未放行。

## 5. 回滚

执行期回滚件：`%TEMP%\wtg-logs\rollback.patch`（真前像 → 交付轮终树，含
原双向实验回执 `rollback-verify.json`）。**返修轮重封**：`repair/rollback-r2.patch`
（真前像 → 返修后终树，覆盖七返修域文件的当前内容与六新增测试/文档；真实树
`git apply --reverse --check` EXIT 0；仓外副本 `core.autocrlf=false` 双向实验
回执 `repair/rollback-r2-verify.json`）。两套补丁均不触碰索引；旧件保留。
封存后不再编辑交付文件；如需修改须另名重封重验。

## 7. 主对话收尾（2026-11-12）

本片及 R1/R2/R3、F1 返修已通过主对话独立验收，详见[验收记录](w16-s7-p3-template-write-guard-master-acceptance.md)。本轮独立全量 214 文件 3127 passed + 1 skipped；原始 16 FAIL 互斥归因 11 直接缺门 + 1 夹具失败 + 4 断言缺陷逐项核实，执行 r3 补丁独立逆向/正向通过。产品及全部测试未改。

管理文档写入后执行 r3 不再作为当前整树的直接回滚保证；管理层另封仅撤管理与完整模板片两套互斥补丁，见验收记录与仓外 management-rollback-receipt.json。下一片为 CLI W03/W04，既定只读政策不重裁；G01/S7/W16 与生产放行仍开放。
