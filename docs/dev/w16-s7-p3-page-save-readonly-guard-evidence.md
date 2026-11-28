---
title: W16 S7 P3 v1 普通页面保存只读防护证据
summary: v1 项目 kind=page 拒写的红绿实测（同一条命令 4 failed / exit 1 → 9 passed / exit 0）、迁移前 8 failed 实测、定向与全量门禁（205 文件 3015 passed + 1 skipped）与保护面复核；首败为 prettier 格式（非产品失败）
status: living
updated: 2026-11-10
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-page-save-readonly-guard-plan.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-evidence.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
---

# W16 S7 P3「v1 普通页面保存只读防护」执行证据

日期：2026-11-10。工作树 `w16-s7-p3-page-save-readonly-guard`，分支 `feat/w16-s7-p3-page-save-readonly-guard`，开工 HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`（全程未提交，HEAD 不变）。环境：Node v24.11.1，TypeScript 6.0.3，Windows。以下条目区分【实跑】（本轮真实命令与输出）与【代码路径依据】（静态调用链，切片指令允许）。全部命令日志存仓外 `C:\Users\fzp\AppData\Local\Temp\w16-s7-p3-page-save-readonly-guard-preimage-20261110\logs\`。

## 1. 开工核验【实跑】

- 继承视图：`git status --porcelain -uall` = 122 modified + 1009 untracked = **1131 项**；`git ls-files` 893 + untracked 1009 = **1902 文件**，与仓外回执 `accepted-source-manifest.json` 一致；`git rev-parse HEAD` = `ef29e085…`；`node --version` = v24.11.1；TypeScript 6.0.3。
- 依赖：未执行安装——node_modules 由继承环境提供，全部门禁可直接跑（无缺失报错）。
- `pnpm-lock.yaml` 的 43 行相对 HEAD 差异经交接 manifest 核对为**继承交付**（当前 SHA `b0433ec6…` = manifest 记录值），非本轮改动；`package.json` 零状态。

## 2. 前像【实跑】

仓外目录 `C:\Users\fzp\AppData\Local\Temp\w16-s7-p3-page-save-readonly-guard-preimage-20261110\`：8 个将改文件完整副本 + 逐文件 SHA-256（state.ts `8fda01b0…`、save.test.ts `a0c9180a…`、page-version-guard.test.ts `4ffd65ed…`、project-write-guard.test.ts `cb06dc31…`、work-collection-write-guard.test.ts `0db14e57…`、helpers.ts `c511d7c5…`、ROADMAP.md `a9644ffc…`、docs/README.md `70db1715…`）。helpers.ts 与 docs/README.md 最终零改动（见 §8）。

## 3. 红测（实现前）【实跑】

命令：`pnpm exec vitest run tests/unit/studio/server/page-save-readonly-guard.test.ts`（未注入 safe-delete 环境变量，测试不涉删除）。

- 首跑（red-run.log，EXIT=1）：5 failed / 4 passed，其中 1 个失败是测试自身夹具形状错误（`block.incompatible` vs `block.params_invalid`：夹具块声明 `pageKinds: ['home']` 且 `styleFamilyId` 为夹具族，测试页面 kind 与项目 styleFamily 未对齐）。**红测首败日志原样保留，未覆盖。**
- 修正测试夹具后重跑（red-run3.log，EXIT=1）：**4 failed / 5 passed**。产品实现未动，红的构成全部因「旧实现 v1 放行」：
  1. v1 拒写面：标题补丁被旧实现写盘成功（`ok:true`），循环断言失败。
  2. revision 探针：第一步「应拒」断言失败（旧实现 `ok:true`）。
  3. 坏 project.json 恢复后重试：「恢复后仍应拒写」失败（旧实现 `ok:true`）；internal 信封与零写入断言通过。
  4. 未来版本恢复后重试：同上（未来版本被拒的断言本身通过——锁层拦截在旧实现已存在）。
- 5 passed 为对照组：G02 对照（v1 内 v2 页拒写 + strict 拒收）、usage/schema 区分、锁冲突 locked（锁检查先于门）、真实 v2 保持两项。

## 4. 最小实现

`apps/studio/src/server/state.ts`（唯一产品文件）：`applyEntityPatch` 的 page 分支把版本门从「带 `layout` 才有（G02 内联读盘）」提升为「page 统一门」——页面 schema 校验成功后、写盘与 `recordSaved` 前调既有 `v2WriteGateFailure(root, relativePath)`（复用，语义与调用点未改），门内保留 `'layout' in parsed.data` 时的 `validateBlockPageDraft`。删除 G02 时代的内联读盘代码（与 `v2WriteGateFailure` 行为逐字等价：读抛错 → env，`!ok || 非 v2` → precondition/invalid-state）。ULID → 读实体 → frontmatter 形状 → body 类型 → schema 的既有优先级保持；work/collection/project 门、锁、读写器、schema、路由零改动；同步更新 work 门注释与 `v2WriteGateFailure` docstring 中「page 不入门」的过时说明。

**锁内位置【代码路径依据】**：`save()` → `withWriteLock(root, …, async () => this.applyPatch(root, input))` → `applyEntityPatch` page 分支调 `v2WriteGateFailure` → `readProjectDocument(root)`，每次保存锁内重读，不用 open 缓存（外部升 v2 转成功用例佐证）。不做锁内时序确定性用例声明。

**成功通知【代码路径依据】**：拒绝路径在 `recordSaved`（其内调 `onFilesWritten`）之前 return，revision 不递增、不发抑制通知；无直接 SSE 观测。

## 5. 绿测（实现后，同一条命令）【实跑】

- 结果：**9 passed**，退出码 **0**（green-run1.log）。
- 覆盖：v1 下标题/`inNavigation`/`intro`/`body`/`modules`/空共 6 组合法补丁全部 `precondition/invalid-state` 且 path=`content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP002.md`；`project.json`、目标页、兄弟页 DP001/DP003/DP004、相关作品 DW001、`collections.json` 七文件字节逐一相等，`schemaVersion` 仍 1；G02 对照（v1 内 v2 页三补丁拒写）与 `PageV2Schema.strict` 拒收对照保持；`body:42` → usage、modules 未知 type / title 非字符串 → schema（门不遮蔽既有校验）；revision 探针——同一实例显式升 v2（清 pages 目录 + `writeProjectV2`，同文件 upgrade 先例）后同一 patch 变量由拒转成功 revision=1、落盘内容验证（不用 open 缓存；此用例不证锁内竞态）；坏 `project.json` → `internal`/`stage:http` 信封零写入、恢复后回到门；schemaVersion=99 → `precondition/invalid-state` 零写入（【说明】该拒绝由锁的写权限判定产生，版本门的 `!ok` 分支为第二道防线——测试断言实际观察形状）；锁冲突 → `locked` 零写入、释放后升 v2 保存成功；真实 v2 的合法保存/正文替换/省略保留（revision 1→2）与 `block.params_invalid` diagnostics 拦截保持。

## 6. 受影响测试迁移【实跑】

实现后、迁移前的破坏面实测（pre-migration.log，EXIT=1）：save 5 例、page-version-guard 1 例、project-write-guard 1 例、work-collection-write-guard 1 例，共 **8 failed | 37 passed**——与计划迁移清单逐条对应，只读回归七文件零失败。

迁移后定向组合五文件（migration-green1.log）：**54 passed**，EXIT=0（45 − 8 失败转迁 + 9 新文件用例）。

| 文件 | 改动 |
| --- | --- |
| save.test.ts | 页面正向 4 例迁既有 describe 级 v2 实例（body 整体替换/省略保留、modules 编排、模块字段；断言原样，页面文件保持 v1 形状——无 layout 走 PageSchema 分派）；锁释放恢复用例改在 v2 实例以 page 保存证明；`body:42` usage、modules/schema 失败、locked、G02 对照、strict 对照留 v1 实例（行为不变） |
| page-version-guard.test.ts | revision 探针改为：先拒（v2 页补丁）→ 同一实例显式升 v2 → 合法保存 revision=1（同文件 upgrade describe 先例）；删除不再使用的 `PAGE_FILE` 常量；G02/strict/v2/block 对照全部不动 |
| project-write-guard.test.ts | revision 探针后半改为：拒（kind=project）→ 同一实例 `writeProjectV2`（P2 文件保持 v1 形状）→ 保存 P2 revision=1；该 it 为 v1 describe 最后一个，升级不影响其余断言 |
| work-collection-write-guard.test.ts | revision 探针后半改为：拒（kind=project 对照保留）→ 同一实例 `writeProjectV2` → 保存 PAGE_GALLERY revision=1 + 落盘内容与 `modules:` 保留断言（证据边界注明只涉保存路径）；文件头守卫文件引用更新为 page-save-readonly-guard.test.ts |
| helpers.ts | **零改动**（既有 `startServerOnTypical` 够用，未加可选夹具能力） |

## 7. 回归与门禁【实跑】

| 命令 | 结果 | EXIT | 日志 |
| --- | --- | --- | --- |
| `pnpm exec vitest run tests/unit/studio/server/page-save-readonly-guard.test.ts`（实现前） | 4 failed / 5 passed | 1 | red-run3.log（首跑 red-run.log、中间 red-run2.log 均保留） |
| 同上（实现后） | 9 passed | 0 | green-run1.log |
| 定向五文件（save + 三守卫 + 新文件） | 54 passed | 0 | migration-green1.log |
| 只读回归七文件（content/collection-tree/watch/v2-page/block-save/migration/s6-cost-server） | 44 passed | 0 | readonly-regression.log |
| `pnpm exec vitest run tests/unit/studio/server` | 30 文件 275 passed | 0 | dir-suite.log |
| `pnpm check`（首轮） | **失败：prettier 格式（新测试文件一处）** | 1 | pnpm-check.log（首败保留） |
| `pnpm check`（prettier --write 新文件后复跑） | 205 文件 **3,015 passed + 1 skipped** | 0 | pnpm-check2.log |
| `node scripts/check-agent-docs.mjs --write-index` | 索引重生成 | 0 | write-index.log |
| `pnpm docs:check` | 通过 | 0 | docs-check.log |
| `git diff --check` | 无空白错误 | 0 | diff-check.log |

全量计数与上一片（204 文件 3,006 passed + 1 skipped）相差净增 1 文件 9 用例，与新增守卫测试吻合。测试子进程未注入 `CODEBUDDY_SAFE_DELETE_ENABLED`（测试不依赖删除行为）；无常驻压力任务，`stopServer` 按用例收尾。

## 8. 保护面复核【实跑】

- 四棵保护树（`apps/site-runtime/` 下 block-adapted 272 + block-drafts 101 + design-exports 315 + style-families 5）：复算 **693 文件 / 6,678,906 B**，聚合 SHA `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（口径：路径字典序排序后拼接逐文件 SHA-256 十六进制串再取 SHA-256），与验收值一致。
- `black-gold`：`provenance.status=quarantined`、`provenance.license.status=unknown`、0 blocks / 0 compositions / 0 fonts。
- 两份继承矩阵只读：`w16-s7-p3-compatibility-matrix.json` SHA `02981946f4c7acec2ad5c73284f722567beb4616e3e6ffbbf066de0f45d2d52b`、`w16-s7-p4-provenance-audit-matrix.json` SHA `db49cb6f296729a887332a2de5d0fc725dcb262657bfeb837403c70d7cd242f5`，均与既定值一致。
- HEAD 全程 `ef29e085…`；`package.json` 零状态；`pnpm-lock.yaml` 与交接 manifest 逐字一致（继承差异，非本轮）。
- 继承视图逐文件核对：交接 manifest completeView 1902 文件全部可读、**写域外零差异、零缺失**；写域内差异恰为本轮 5 个既有文件（ROADMAP.md 在核对时点后同步，回滚补丁覆盖）。

## 9. 未执行项

E2E、桌面、视觉、构建/打包、性能测量、字体下载、导出脚本、生成额度：全部未执行（按切片指令）。Git 提交/合并/推送/建分支：未执行。读盘抛错（env 信封）的 I/O 分支：仅有代码路径依据（`v2WriteGateFailure` 的 try/catch 与 G02/work/collection 三片同款），未独立实跑系统级故障，不写成实跑结论。
