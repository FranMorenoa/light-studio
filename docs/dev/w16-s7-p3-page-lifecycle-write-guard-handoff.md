---
title: W16 S7 P3 页面生命周期只读防护交接
summary: 本片只关闭 G01 中页面生命周期五路写入口的 v1 拒写；内容创建删除、导入、G09、Q08 与兼容窗口继续开放，复跑入口在此
status: living
updated: 2026-11-10
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-page-lifecycle-write-guard-plan.md
  - docs/dev/w16-s7-p3-page-lifecycle-write-guard-evidence.md
---

# W16 S7 P3「页面生命周期只读防护」交接

## 1. 一句话范围

只关闭盘点矩阵 G01 中页面生命周期五路写入口（`POST /api/content/page` 建页、`…/:id/duplicate`、`…/:id/structure`、`…/:id/address`、`…/:id/delete`）在 v1 项目下的写盘路径：合法请求一律 `precondition / invalid-state` 拒写且零副作用（ADR-0078 / D-227，data-model.md §11.3-5）。**本片已交付、交主对话独立验收；不能据此宣布 G01 全面关闭，更不能宣布 S7 / W16 / 生产放行。**

## 2. 开工基线

- 工作树 `w16-s7-p3-page-lifecycle-write-guard`，分支 `feat/w16-s7-p3-page-lifecycle-write-guard`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`（未提交，全程未变）。
- 继承 1137 项未提交交付（122 modified + 1015 untracked），1908 文件完整视图，与仓外回执 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-save-acceptance-20261110-cHj8ik/accepted-source-manifest.json` 逐文件 SHA 一致（开工复算 1137/1137 + 1908/1908 零缺失零漂移；收尾复核差异白名单见 §7）。
- Node v24.11.1、TypeScript 6.0.3 复核一致；`pnpm install --frozen-lockfile` 前后 `package.json` / `pnpm-lock.yaml` SHA 不变，零新增依赖。

## 3. 交付物与逐文件职责

| 文件 | 状态 | 职责 |
| --- | --- | --- |
| `apps/studio/src/server/content.ts` | 改 | 唯一产品文件：新增本文件局部版本门 `pageLifecycleWriteGate`（锁内读当前 `project.json`，语义对齐 state.ts 已验收的保存门但不跨模块导入其私有门），接到五个 `*InsideLock` 函数首行——先于 `loadPageLayers`、业务校验、任何落盘/回收区记录/`onFilesWritten`；建页 path 用 `project.json`，带 id 四路用目标页相对路径。`pageWriteOptions` 锁外选用途、v1/v2 读写分派、schema、事务顺序、回收区实现、作品/合集路由、`state.ts` 与其余门零改动 |
| `tests/unit/studio/server/page-lifecycle-write-guard.test.ts` | 新增（验收返修轮改版，21 例） | v1 五路拒写与全树递归零副作用（含 `.gitignore`/`.txn` 不创建、预置 `.trash/manifest` 原样）、v1 内 v2 页不绕过、路由层 usage 保留；**按路由五个隔离实例的同请求先拒后过**（同一请求描述重发、目标 ID 不变、不重新 open）；锁冲突三相同请求（locked → 释放自置锁 → v1 拒写 → 升 v2 同请求成功）；坏 `project.json` internal 信封、未来版本锁层拦截、真实 v2 既有拒绝面保持 |
| `tests/unit/studio/server/content-write.test.ts` | 改 | 作品创建/删除与 `GET /api/content/page/:id` 读链路留在 v1 夹具原样；页面生命周期五路的正向业务用例迁到独立 v2 实例 `content-write-routes-v2`（项目文档显式升 v2，页面文件保持夹具 v1 形状——只保持既有分派，不裁决 G09/Q08）；共享局部夹具（五个 helper）改为显式传 root；建页成功断言改为 v2 layout 形状；45 passed |
| `tests/unit/studio/server/v2-page.test.ts` | 改 | 原断言未动；新增 1 例：真实 v2 页面上首页删除保护与有子页删除拒绝保持（零写入、不创建回收区） |
| `docs/dev/w16-s7-p3-page-lifecycle-write-guard-{plan,evidence,handoff}.md` | 新增 | 计划 / 证据 / 交接 |
| `docs/records/2026-11-10-w16-s7-p3-page-lifecycle-write-guard-工作树手记.md` | 新增 | 手记 |
| `docs/ROADMAP.md` / `docs/README.md` | 改 | §2/§4.5 最小增量（本片措辞为「已交付、交主对话独立验收」，未自行宣布验收）；索引机械重生成 |
| `tests/unit/studio/server/helpers.ts` | **零改动** | 既有夹具能力够用 |

## 4. 复跑入口（主对话独立验收用）

```bash
pnpm exec vitest run tests/unit/studio/server/page-lifecycle-write-guard.test.ts   # 21 例
pnpm exec vitest run tests/unit/studio/server/content-write.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/page-lifecycle-write-guard.test.ts   # 3 文件 68 例
pnpm exec vitest run tests/unit/studio/server                                     # 31 文件 297 例
pnpm check                                                                        # 206 文件 3037 passed + 1 skipped
pnpm docs:check
git diff --check
```

日志留档（仓外）：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-lifecycle-workspace/logs/`——`red-run1.log`（红基线 7 failed / 9 passed，未覆盖）、`green-run1.log`、`content-write-mig1/mig2/mig3.log`（迁移两次测试自身缺陷与最终全绿）、`v2-page-strengthen.log`、`directed-combo.log`、`dir-suite.log`、`pnpm-check1.log`（首败：prettier 格式）、`pnpm-check2.log`（全绿）、后续 `write-index.log` / `docs-check.log` / `diff-check.log`。仓外前像与回滚：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-lifecycle-workspace/preimages/`（6 文件前像 + SHA）与 `rollback.patch`（先 `git apply --reverse --check`）。验收返修轮日志另存 `…/repair-logs/`（`guard-single.log`/`guard-single2.log`、`three-files.log`/`three-files2.log`、`dir-suite.log`/`dir-suite2.log`、`pnpm-check.log`（返修轮首败：prettier 格式）/`pnpm-check2.log`、`rollback-repair-reverse.log`），返修前像在 `…/repair-preimages/`；旧红绿与首败日志未覆盖。

## 5. 关键事实与口径

- 拒绝形状：`precondition / invalid-state`；path——建页 `project.json`（未生成 id），带 id 四路 `content/pages/<id>.md`。v1 下与「实体不存在」等既有业务错误合一（门优先，切片指令允许）。
- 门的位置：五个 `*InsideLock` 函数首行（`withWriteLock` 回调内），每次请求重读当前盘面；锁内读取位置由代码调用链支持。验收返修轮后，同请求重发由拒转成功（同一 URL/body/headers、目标 ID 不变、不重新 open）证明运行结果不依赖 open 缓存；锁内竞态时序不做声称、不冒充实跑。
- 分层观察：坏 `project.json` 在锁外 `pageWriteOptions` 预读即抛 → `internal / stage:http`（零写入）；未来版本在锁层写权限判定被拦（`invalid-state` 无 path）；两者都先于本轮门，形状未改。
- 迁移取舍：正向页面生命周期用例迁 v2 实例、页面文件保持 v1 形状——这只保持「v2 项目下 legacy 页形状分派」的既有行为，不构成 G09/Q08 或自动迁移的裁决；建页成功断言改为 v2 layout 形状（不再期待 v1 modules）。
- v1 夹具实例继续覆盖作品创建/删除与 GET 读链路；页面 confirm/id 路由层校验随 delete describe 迁到 v2 实例（行为同形）。

## 6. 仍开放入口（不要本片宣布关闭）

- G01 其余写面：内容创建/删除（`/api/content/work|collection` 的创建与删除）、导入、v2 项目下合集创建路由经 v1 容错读取不可用（现状）。
- G09 混合版本读取、Q08 修复策略、Q01/Q03～Q07 未决项、兼容窗口与退场条件（发布阻断）。
- `POST /api/save` 四个 kind 与页面生命周期五路的 v1 拒写均已设门，**但分别验收、不合并宣布 G01 关闭**。

## 7. 继承视图与保护面（收尾口径）

- 交付轮：1908 文件完整视图逐文件复核，差异白名单 = **5 个既有差异**（content.ts、content-write.test.ts、v2-page.test.ts、ROADMAP.md、docs/README.md）**+ 5 个新增**（守卫测试 + 3 份 dev 文档 + 1 份手记）；helpers.ts 只是前像备份、**零变化**；写域外零缺失零漂移。
- 验收返修轮：相对验收开工快照 1913 文件逐文件复核，差异白名单 = 返修写域（守卫测试、plan、evidence、handoff、手记、ROADMAP.md、docs/README.md）；产品实现（content.ts 等）未改，其余零缺失零漂移。
- 保护面：693 文件 / 6,678,906 B、聚合 SHA `e63840ce…add9` 三轮复算一致；`black-gold` quarantine / 0/0/0；两份矩阵 SHA 与既定值一致。

## 8. 未执行项

E2E、桌面、视觉、构建/打包、性能测量、字体下载、原始导出脚本、生成额度消耗：全部未执行（按切片指令）。Git 提交/合并/推送/建分支/子代理：未执行。锁内 I/O 分支与成功通知只有代码路径证据（见证据 §6）。

## 9. 精确回滚

1. `git apply --reverse --check <仓外>/rollback.patch` 通过后 `git apply --reverse <仓外>/rollback.patch`——恢复本轮改动的既有文件（content.ts、content-write.test.ts、v2-page.test.ts、ROADMAP.md）到开工前像。
2. 删除本轮新增：守卫测试、3 份 docs/dev 文档、1 份 records 手记。
3. `node scripts/check-agent-docs.mjs --write-index` 重生成 README（或用前像恢复）。
4. 复核 `git status` 回到继承视图（1137 项）、HEAD 仍为 `ef29e085…`、保护树聚合 SHA `e63840ce…`。

禁止 `git reset` / `git clean` / `git checkout` / `git restore` 或 HEAD 整文件覆盖；不得损害 1137 项继承交付。


## 主对话独立验收回执（2026-11-10）

本片及验收返修已通过主对话独立复核：完整门禁 EXIT 0（206 文件、3037 passed + 1 skipped），文档/差异、返修补丁及原产品/既有测试 hunk 逆向预检均 EXIT 0；1913 文件验收期无漂移、693 保护文件聚合不变。首次未验收回执保留为历史，不再代表当前状态；验收范围和证据边界见 [主对话验收](w16-s7-p3-page-lifecycle-write-guard-master-acceptance.md)。下一片只关闭 v1 导入，不裁决 Q03、不开放 v2 导入。S7 未完成，W16 未终验，生产未放行。

