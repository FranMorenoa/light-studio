---
title: W16 S7 P3 v1 普通页面保存只读防护交接
summary: 本片只关闭 G01 中 POST /api/save kind=page 的 v1 拒写；其余 G01 写面、G09、Q08 与兼容窗口继续开放，验收与复跑入口在此
status: living
updated: 2026-11-10
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-page-save-readonly-guard-plan.md
  - docs/dev/w16-s7-p3-page-save-readonly-guard-evidence.md
---

# W16 S7 P3「v1 普通页面保存只读防护」交接

## 1. 一句话范围

只关闭盘点矩阵 G01 中 `POST /api/save` 的 `kind=page` 剩余写面：v1 项目下页面补丁（含空补丁，schema 合法者）一律 `precondition / invalid-state` 拒写且零副作用（ADR-0078 / D-227，data-model.md §11.3-5）。**本片已于 2026-11-10 通过主对话独立验收，见 [验收记录](w16-s7-p3-page-save-readonly-guard-master-acceptance.md)；不能据此宣布 G01 全面关闭，更不能宣布 S7 / W16 / 生产放行。**

## 2. 开工基线

- 工作树 `w16-s7-p3-page-save-readonly-guard`，分支 `feat/w16-s7-p3-page-save-readonly-guard`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`（未提交，全程未变）。
- 继承 1131 项未提交交付（122 modified + 1009 untracked），1902 文件完整视图，与仓外回执 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-work-collection-acceptance-20261110-HpmgKU/accepted-source-manifest.json` 一致（收尾复算 1902/1902，写域外零差异）。
- Node v24.11.1（满足 engines），TypeScript 6.0.3，无新增依赖；未执行安装，`package.json` 零状态，`pnpm-lock.yaml` 与交接 manifest 逐字一致。

## 3. 交付物与逐文件职责

| 文件 | 状态 | 职责 |
| --- | --- | --- |
| `apps/studio/src/server/state.ts` | 改 | 唯一产品文件：`applyEntityPatch` page 分支在页面 schema 成功后、写盘与 `recordSaved` 前调既有 `v2WriteGateFailure`（复用，work/collection 调用点与语义未改）；门内保留带 `layout` 时的 `validateBlockPageDraft`；删除 G02 时代的内联读盘（行为逐字等价）；ULID/读实体/frontmatter/body 类型/schema 优先级保持；同步两处过时注释。锁、读写器、schema、路由、其余门零改动 |
| `tests/unit/studio/server/page-save-readonly-guard.test.ts` | 新增 | 主测试 9 例：v1 拒写面（6 组合法补丁 + 七文件字节 + schemaVersion）、G02 与 strict 对照、usage/schema 区分、revision 探针（同实例显式升 v2 由拒转成功）、坏 project.json、未来版本、锁冲突、真实 v2 保持（含 block 校验） |
| `tests/unit/studio/server/save.test.ts` | 改 | 页面正向 4 例迁 describe 级 v2 夹具实例（断言原样，页面文件保持 v1 形状）；锁释放恢复用例改在 v2 实例以 page 保存证明；文件头注释更新 |
| `tests/unit/studio/server/page-version-guard.test.ts` | 改 | revision 探针改为同一实例显式升 v2 后保存 revision=1；删除无主的 `PAGE_FILE` 常量；其余全部不动 |
| `tests/unit/studio/server/project-write-guard.test.ts` | 改 | revision 探针后半改为同一实例 `writeProjectV2` 后保存 P2 revision=1；拒绝与字节断言不变 |
| `tests/unit/studio/server/work-collection-write-guard.test.ts` | 改 | revision 探针后半改为同一实例 `writeProjectV2` 后保存 PAGE_GALLERY revision=1（保留 `modules:` 形状断言与证据边界说明）；文件头守卫引用更新 |
| `docs/dev/w16-s7-p3-page-save-readonly-guard-{plan,evidence,handoff}.md` | 新增 | 计划 / 证据 / 交接 |
| `docs/records/2026-11-10-w16-s7-p3-page-save-readonly-guard-工作树手记.md` | 新增 | 手记 |
| `docs/ROADMAP.md` / `docs/README.md` | 改 | §2/§4.5 最小增量；索引机械重生成 |
| `tests/unit/studio/server/helpers.ts` | **零改动** | 既有夹具能力够用 |

## 4. 复跑入口（主对话独立验收用）

```bash
pnpm exec vitest run tests/unit/studio/server/page-save-readonly-guard.test.ts   # 9 例
pnpm exec vitest run tests/unit/studio/server                                    # 30 文件 275 例
pnpm check                                                                       # 205 文件 3015 passed + 1 skipped
pnpm docs:check
git diff --check
```

日志留档（仓外）：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-save-readonly-guard-preimage-20261110/logs/`——`red-run.log`（首跑含测试夹具修正前的 1 个非产品失败）、`red-run2.log`、`red-run3.log`（干净红基线 4 failed / 5 passed）、`green-run1.log`（9 passed）、`pre-migration.log`（迁移前 8 failed / 37 passed）、`migration-green1.log`（54 passed）、`readonly-regression.log`（44 passed）、`dir-suite.log`（275 passed）、`pnpm-check.log`（首败：prettier 格式）、`pnpm-check2.log`（全绿）、`write-index.log`、`docs-check.log`、`diff-check.log`。仓外前像与回滚：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-save-readonly-guard-preimage-20261110/`（8 文件前像 + SHA + `rollback.patch`，先 `git apply --reverse --check`）。

## 5. 关键事实与口径

- 拒绝形状：page → `precondition/invalid-state` + `path: content/pages/<id>.md`，与「实体不存在」同形状，v1 下合一。
- 门的位置：页面 schema **之后**、写盘与 `recordSaved` **之前**——格式本来非法的请求保留既有 usage/schema 行为；ULID/读实体/frontmatter/body 类型优先级不变。这是本片与前几片（work/collection 在读实体前设门）的有意差异，理由是保留 schema 分派优先级（切片指令 §三）。
- 版本判断在 `withWriteLock` 回调内读当前盘面（调用链：save → withWriteLock → applyPatch → applyEntityPatch → v2WriteGateFailure → readProjectDocument）；外部升 v2 后同一 patch 转成功即证不用 open 缓存；锁内竞态时序未做确定性用例（按切片指令以调用链为据，不做声称）。
- 未来版本（schemaVersion>2）的实际观察形状是锁层写权限判定的 `precondition/invalid-state`（无 path）；版本门的 `!ok` 分支为第二道防线。
- 读失败（坏 project.json）在 `save()` 锁外预读即抛 `ProjectFileError` → 路由层 `internal` / `stage:http`（前三片同款形状），零写入。
- 成功通知（`onFilesWritten`）无直接 SSE 观测，以代码路径为据：拒绝路径先于 `recordSaved` 返回。
- 迁移取舍：v1 页面正向用例迁 v2 夹具保留业务意图（页面文件保持 v1 形状，无 layout 走 PageSchema 分派——这是 v2 项目下的既有 legacy 页形状分派行为，不构成混合版本读取政策的裁决）；revision 探针全部改为「同一实例显式升 v2 后保存」，未删 revision 不增长证据，也未借道其他 v1 写入口。
- `POST /api/save` 四个 kind 的 v1 拒写在本片后全部设门（page 本片、project/work/collection 前三片），**project/work/collection 此前已分别通过验收，page 本片已于 2026-11-10 通过主对话独立验收**；G01 其他写面仍开放。

## 6. 仍开放入口（不要本片宣布关闭）

- G01 其余写面：内容创建/删除（`/api/content/**`，含页面创建/复制/删除/结构/地址）、导入、v2 项目下合集创建路由经 v1 容错读取不可用（现状）。
- G09 混合版本读取、Q08 修复策略、Q01/Q03～Q07 未决项、兼容窗口与退场条件（发布阻断）。
- G02 已关闭面与 block 校验保持原样，本片未触碰其语义（仅门实现合并到统一调用）。

## 7. 未执行项

E2E、桌面、视觉、构建/打包、性能测量、字体下载、原始导出脚本、生成额度消耗：全部未执行（按切片指令）。Git 提交/合并/推送/建分支：未执行。I/O 分支（读盘抛错 → env）未独立实跑系统级故障，只有代码路径证据。

## 8. 精确回滚

1. `git apply --reverse --check <仓外>/rollback.patch` 通过后 `git apply --reverse <仓外>/rollback.patch`——恢复 6 个既有文件（state.ts、四个测试文件、ROADMAP.md）到开工前像。
2. 删除本轮新增：5 个新文件（3 份 docs/dev + 1 份 records 手记 + 1 个测试文件）。
3. `node scripts/check-agent-docs.mjs --write-index` 重生成 README。
4. 复核 `git status` 回到继承视图（1131 项）、HEAD 仍为 `ef29e085…`、保护树聚合 SHA `e63840ce…`。

禁止 `git reset` / `git clean` / `git checkout` / `git restore` 或 HEAD 整文件覆盖；不得损害 1131 项继承交付。
