---
title: W16 S7 P3 作品与合集保存防护交接
summary: 本片只关闭 G01 中 POST /api/save kind=work 与 kind=collection 的 v1 拒写；其余 G01 写面、G09、Q08 与兼容窗口继续开放，验收与复跑入口在此
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-plan.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-evidence.md
---

# W16 S7 P3「作品与合集保存防护」交接

## 1. 一句话范围

只关闭盘点矩阵 G01 中 `POST /api/save` 的 `kind=work` / `kind=collection` 写面：v1 项目下这两类补丁（含空补丁）一律 `precondition / invalid-state` 拒写且零副作用（ADR-0078 / D-227，data-model.md §11.3-5）。**不能据此宣布 G01 全面关闭，更不能宣布 S7 / W16 / 生产放行。**

## 2. 开工基线

- 工作树 `w16-s7-p3-work-collection-write-guard`，分支 `feat/w16-s7-p3-work-collection-write-guard`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`（未提交，全程未变）。
- 继承 1123 项未提交交付（120 modified + 1003 untracked），与仓外回执 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-project-guard-acceptance-20261109-aXtUws/accepted-source-manifest.json` 一致。
- Node v24.11.1（满足 engines），TypeScript 6.0.3，无新增依赖；`pnpm install --frozen-lockfile` 退出 0，lockfile / package.json SHA 未变。

## 3. 交付物与逐文件职责

| 文件 | 状态 | 职责 |
| --- | --- | --- |
| `apps/studio/src/server/state.ts` | 改 | 唯一产品文件：新增 `v2WriteGateFailure` 私有 helper（锁内读当前 project.json，非 v2 → invalid-state，读抛错 → env）；`applyEntityPatch` work 分支与 `applyCollectionPatch` 插门；page / project 分支、锁、读写器、schema、路由零改动 |
| `tests/unit/studio/server/work-collection-write-guard.test.ts` | 新增 | 主测试 11 例：v1 拒写面（work 6 组补丁 / collection 9 组补丁，五文件字节对比 + revision 探针）、门输入（外部升版转成功、读失败、未来版本）、真实 v2 保持（正文替换/合并/树操作/原校验/锁恢复）、负向对照（kind=project 拒写、合法 v1 page 放行） |
| `tests/unit/studio/server/save.test.ts` | 改 | 作品 4 例 + 合集 1 例迁 describe 级 v2 夹具实例（断言原样）；锁释放恢复用例改用合法 v1 page 保存 |
| `tests/unit/studio/server/content.test.ts` | 改 | save describe 8 例迁 describe 级 v2 夹具实例；GET 读链路不动 |
| `tests/unit/studio/server/collection-tree.test.ts` | 改 | save 驱动 10 例迁 v2 实例；顺序交换改纯 save 路径（v2 下创建路由不可用——v1 容错读取，现状保留）；v1 实例新增创建合法性 1 例；删叶用例 order 断言 2→1 |
| `tests/unit/studio/server/watch.test.ts` | 改（特别授权 1） | 自写抑制 1 例自带 v2 夹具实例；观测/定时/断言原样；watch 产品代码零改动 |
| `tests/unit/studio/server/project-write-guard.test.ts` | 改（特别授权 2） | revision 探针从 work 改合法 v1 page 保存；拒绝与字节断言不变 |
| `docs/dev/w16-s7-p3-work-collection-write-guard-{plan,evidence,handoff}.md` | 新增 | 计划 / 证据 / 交接 |
| `docs/records/2026-11-09-w16-s7-p3-work-collection-write-guard-工作树手记.md` | 新增 | 手记 |
| `docs/ROADMAP.md` / `docs/README.md` | 改 | §2/§4.5 最小增量；索引机械重生成 |

## 4. 复跑入口（主对话独立验收用）

```bash
pnpm vitest run tests/unit/studio/server/work-collection-write-guard.test.ts   # 11 例
pnpm vitest run tests/unit/studio/server                                       # 29 文件 266 例
pnpm check                                                                     # 204 文件 3006 passed + 1 skipped
pnpm docs:check
git diff --check
```

日志留档：`tests/.tmp/logs/{red-run,green-new,pre-migration,migration-green2,targeted-suite,pnpm-check-1..3}.log`、`tests/.tmp/logs/protection-verify.json`。仓外前像与回滚：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-work-collection-write-guard-preimage-20261109/`（8 文件前像 + SHA 清单 + 逆向补丁，先 `git apply --reverse --check`）。

## 5. 关键事实与口径

- 拒绝形状：work → `precondition/invalid-state` + `path: content/works/<id>.md`；collection → 同形状 + `path: content/collections.json`；与既有「实体不存在 / 表缺失」同形状，v1 下合一。
- 版本判断在 `withWriteLock` 回调内读当前盘面（调用链：save → withWriteLock → applyPatch → 分支 → readProjectDocument）；锁内竞态时序未做确定性用例（按切片指令以调用链为据，不做声称）。
- 未来版本（schemaVersion>2）的实际观察形状是锁层写权限判定的 `precondition/invalid-state`（无 path）；版本门的 `!ok` 分支为第二道防线，现有实现中「绕过锁层直抵门」不可达。
- 读失败（坏 project.json）在 `save()` 锁外预读即抛 `ProjectFileError` → 路由层 `internal` / `stage:http`（page-version-guard 同款形状），零写入。
- 成功通知（`onFilesWritten`）无直接 SSE 观测，以代码路径为据：拒绝路径先于 `recordSaved` 返回。
- 迁移取舍：v1 成功用例迁 v2 夹具保留业务意图（非改成拒绝、不删断言、不全局升 typical）；v2 下 collection 创建路由走 v1 容错读取不可用是**现状**（G01 其余写面），本片未收口也未扩写。
- 首败均为非产品失败：lint 未使用变量（迁移产物）与 prettier 格式（新文件）；红测首败见 evidence §3。

## 6. 仍开放入口（不要本片宣布关闭）

- G01 其余写面：内容创建/删除（`/api/content/**`）、导入、页面生命周期、v2 下创建路由的版本适配。
- G09 混合版本读取、Q08 修复策略、Q01/Q03～Q07 未决项、兼容窗口与退场条件（发布阻断）。
- G02 已关闭面与 block 校验保持原样，本片未触碰。

## 7. 未执行项

E2E、桌面、视觉、打包、性能测量、字体下载、原始导出脚本、生成额度消耗：全部未执行（按切片指令）。Git 提交/合并/推送/建分支：未执行。

## 8. 精确回滚

1. `git apply --reverse --check <仓外>/rollback.patch` 通过后 `git apply --reverse <仓外>/rollback.patch`——恢复 8 个既有文件到开工前像。
2. 删除本轮新增：5 个新文件（3 份 docs/dev + 1 份 records 手记 + 1 个测试文件）。
3. `node scripts/check-agent-docs.mjs --write-index` 重生成 README。
4. 复核 `git status` 回到继承视图、HEAD 仍为 `ef29e085…`。
