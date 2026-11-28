---
title: W16 S7 P3 作品与合集保存防护证据
summary: v1 项目 kind=work / kind=collection 拒写的红绿实测（同一条命令 6 failed / exit 1 → 11 passed / exit 0）、定向回归 29 文件 266 例、全量 pnpm check 204 文件 3006 通过 + 1 跳过与保护面复核；首败为 prettier 格式（非产品失败）
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-plan.md
  - docs/dev/w16-s7-p3-project-write-guard-evidence.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
---

# W16 S7 P3「作品与合集保存防护」执行证据

日期：2026-11-09。工作树 `w16-s7-p3-work-collection-write-guard`，分支 `feat/w16-s7-p3-work-collection-write-guard`，开工 HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`（全程未提交，HEAD 不变）。环境：Node v24.11.1，pnpm v12.14.0，TypeScript 6.0.3，Windows。以下条目区分【实跑】（本轮真实命令与输出）与【代码路径依据】（静态调用链，切片指令允许）。

## 1. 开工核验【实跑】

- 继承视图：`git status --porcelain -uall` = 120 modified + 1003 untracked = 1123 项，与仓外回执 `accepted-source-manifest.json` 一致；`git rev-parse HEAD` = `ef29e085…`；`node --version` = v24.11.1。
- 依赖：`pnpm install --frozen-lockfile` 退出码 0（4.2s）；安装前后 `package.json` SHA `930155f1…` 与 `pnpm-lock.yaml` SHA `b0433ec6…` 逐字相同（清单存仓外 `lockfile-sha.txt`）。

## 2. 前像【实跑】

仓外目录 `C:\Users\fzp\AppData\Local\Temp\w16-s7-p3-work-collection-write-guard-preimage-20261109\`：8 个将改文件完整副本 + `preimage-manifest.txt`（逐文件 SHA-256）+ `head-at-start.txt` + `lockfile-sha.txt`。将改文件开工 SHA：state.ts `156a7a43…`、save.test.ts `e577d997…`、content.test.ts `acce0405…`、collection-tree.test.ts `d20e9670…`、watch.test.ts `606e32e5…`、project-write-guard.test.ts `5ddc6b40…`、ROADMAP.md `49fc51c2…`、docs/README.md `42b3886c…`。

## 3. 红测（实现前）【实跑】

命令：`CODEBUDDY_SAFE_DELETE_ENABLED=0 pnpm vitest run tests/unit/studio/server/work-collection-write-guard.test.ts`（宿主注入 safe-delete shim，仅在测试子进程环境变量中关闭，未改系统环境）。

- 结果：**6 failed | 5 passed（11）**，退出码 **1**。日志：`tests/.tmp/logs/red-run.log`。
- 红的构成（全部因「旧实现 v1 放行」而红，符合设计）：
  1. work 拒写面：标题补丁被旧实现写盘成功（`ok:true`），循环断言失败。
  2. collection 拒写面：改名补丁被旧实现写盘成功。
  3. 负向对照（revision 探针）：kind=project 拒写断言通过；revision=1 断言失败，实收 3——前两个红测的意外 v1 写入各占一次 revision，属红测连带而非产品缺陷（绿测下拒绝不计数，回落 1）。
  4. 外部升版由拒转成功：升级前「应拒」断言失败（旧实现 `ok:true`）。
  5. 读失败恢复后重试：「恢复后仍应拒写」失败（旧实现 `ok:true`）；internal 信封与零写入断言通过。
  6. 未来版本恢复后重试：同上（未来版本被拒的断言本身通过——锁层拦截在旧实现已存在）。
- 5 passed 为对照组：v2 成功保存、v2 原校验、锁冲突恢复、（部分）负向对照。

## 4. 最小实现

`apps/studio/src/server/state.ts`：新增私有 helper `v2WriteGateFailure(root, rejectPath)`（锁内 `readProjectDocument`，抛错 → `ioFailure`；`!ok` 或非 v2 → `preconditionFailure('invalid-state', rejectPath)`），`applyEntityPatch` work 分支在 ULID 检查与路径计算后、读实体前插门（仅 `kind === 'work'`），`applyCollectionPatch` 在路径计算后、读表前插门。page / project 分支、锁、读写器、schema、路由零改动。diff 见仓外回滚补丁。

**锁内位置【代码路径依据】**：`save()` → `withWriteLock(root, …, async () => this.applyPatch(root, input))` → 两个分支内调 `readProjectDocument(root)`。不做锁内时序确定性用例声明。

**成功通知【代码路径依据】**：拒绝路径在 `recordSaved`（其内调 `onFilesWritten`）之前 return，revision 不递增、不发抑制通知；无直接 SSE 观测。

## 5. 绿测（实现后，同一条命令）【实跑】

- 结果：**11 passed**，退出码 **0**。日志：`tests/.tmp/logs/green-new.log`。
- 覆盖：v1 下 work 标题/正文/合并/空/schema 非法/不存在 id 共 6 组补丁全部 `precondition/invalid-state` 且 path=`content/works/<id>.md`；collection 改名/换父(null)/换父(ULID)/排序/workIds/空/schema 非法/根合集/不存在 id 全部同形状且 path=`content/collections.json`；五文件字节（project.json、目标 work、兄弟 work、collections.json 整表、相关页面 DP002）逐一相等，`schemaVersion` 仍 1；kind=project 拒写保持；合法 v1 page 保存放行且 revision 从 1 开始；外部 `writeProjectV2` 后同补丁同实例由拒转成功（work revision 1、collection revision 2，不重开项目）；坏 project.json → `internal`/`stage:http` 信封零写入、恢复后回到门；schemaVersion=99 → `precondition/invalid-state` 零写入（【说明】该拒绝由锁的写权限判定产生（`readSchemaVersion > SUPPORTED` → `blockedBy: 'version'`），版本门的 `!ok` 分支为第二道防线——两层都不可绕过，测试断言的是实际观察形状）；真实 v2 标题合并/正文替换/省略保留、合集改名/换父/排序/workIds、usage 与 invalid-parent/parent-cycle/schema 原校验、锁冲突 → `locked` 零写入 → 释放后同补丁成功。

## 6. 受影响测试迁移【实跑】

实现后、迁移前的破坏面实测（`tests/.tmp/logs/pre-migration.log`，退出码 1）：save 4 例、content 6 例、collection-tree 11 例、watch 1 例、project-write-guard 1 例，共 **23 failed | 38 passed**——与计划的迁移清单逐条对应。迁移后六文件（含新测试文件）**73 passed**，退出码 0（`tests/.tmp/logs/migration-green2.log`）。

| 文件 | 改动 |
| --- | --- |
| save.test.ts | 作品 4 例与合集 1 例迁 describe 级 v2 实例（断言原样）；锁释放恢复用例改用合法 v1 page 保存；locked 用例与其余 page/project 用例不动 |
| content.test.ts | save describe 8 例迁 describe 级 v2 实例（断言原样，GET 回读改打实例自身）；文件级 v1 实例只承载 GET 读链路；删除无主 helper `workFile` |
| collection-tree.test.ts | save 驱动 10 例迁 v2 实例（跨条目校验断言原样）；顺序交换改为「换父提级 + 相邻交换」纯 save 路径（创建路由走 v1 容错读取，v2 项目下不可用——G01 其余写面现状，不在本片收口）；v1 实例新增创建合法性用例 1 例（order 1/2）；删叶用例 order 断言 2→1 并注明原因；删除路由 3 例不动 |
| watch.test.ts | 自写抑制 1 例自带 v2 夹具实例（观测窗口与负断言原样）；其余用例、确定性回归、watch 产品代码零改动 |
| project-write-guard.test.ts | revision 探针从「保存 work 期望成功」改为「合法 v1 page 保存期望成功」，拒绝与字节断言不变；移除随之无用的 WORK_FILE 常量 |

## 7. 定向回归【实跑】

`CODEBUDDY_SAFE_DELETE_ENABLED=0 pnpm vitest run tests/unit/studio/server`（覆盖指令点名的 save / content / collection-tree / watch / project-write-guard / page-version-guard / v2-page / block-save / migration 及同目录生命周期回归 read、tolerant-state、collection-write、content-write、import、library、check、publish、build、template、export、auth 等）：**29 文件 266 passed**，退出码 **0**（`tests/.tmp/logs/targeted-suite.log`）。

## 8. 全量门禁【实跑】

- `pnpm check`：第三次通过，退出码 **0**，**204 文件 3006 passed + 1 skipped**（继承基线 203 文件 2994 passed + 1 skipped；增量 = 新测试文件 11 例 + collection-tree 新增 v1 创建合法性 1 例，对得上）。日志 `tests/.tmp/logs/pnpm-check-3.log`。
- 首败记录（如实保留）：
  1. 第 1 次 `pnpm check`（exit 1）：lint 报 content.test.ts `workFile` 未使用——迁移产物，删 helper 后消失；3 条 react-refresh warning 为继承既有，非本轮引入。
  2. 第 2 次（exit 1）：prettier 报新测试文件格式——仅 `pnpm exec prettier --write` 该文件（106ms），未触碰其它文件。
  3. 本轮无产品失败首败；红测首败见 §3。
- `pnpm docs:check` 与 `git diff --check`：见 §10（文档收尾后）。

## 9. 保护面复核【实跑】

- 四棵保护树（`apps/site-runtime/` 下 block-adapted 272 + block-drafts 101 + design-exports 315 + style-families 5）：复算 **693 文件 / 6,678,906 B**，聚合 SHA `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（口径与 S7 成本片相同：路径字典序排序后拼接逐文件 SHA-256 十六进制串再取 SHA-256），与验收值一致；逐文件清单存 `tests/.tmp/logs/protection-verify.json`。
- 两份历史矩阵 SHA：compatibility `02981946…`、provenance `db49cb6f…` 复算一致。
- registry：`family.json` SHA `cc5d0e81…`，`provenance.status=quarantined`、license `unknown`、0 blocks / 0 compositions / 0 fonts 不变。
- HEAD、`package.json` SHA `930155f1…`、`pnpm-lock.yaml` SHA `b0433ec6…` 与开工一致。

## 10. 收尾门禁【实跑】

- `pnpm docs:check`（`node scripts/check-agent-docs.mjs --write-index` 重生成 README 后）：退出码 **0**，10 规则全过。
- `git diff --check`：退出码 **0**（无空白错误）。
- 文档收尾后终态复跑 `pnpm check`：退出码 **0**，仍为 204 文件 3006 passed + 1 skipped（`tests/.tmp/logs/pnpm-check-final.log`）；prettier 对本轮写域（3 份 docs/dev + 手记 + ROADMAP + README + state.ts + 全部 studio/server 测试）单点核验全过。
- 改动面与继承清单比对：新进入 modified 仅 `collection-tree.test.ts`、`content.test.ts`（其余 6 个写域文件本就处于继承 modified 集）；新增 untracked 仅本片 5 个文件（3 份 docs/dev、1 份手记、1 个测试文件）；离开 modified 0、意外差异 0。

## 11. 边界与诚实声明

- 本轮只关闭 G01 的 work/collection 保存子集：**结论仅限该子集**。G01 其余写入口（内容创建/删除、导入、页面生命周期）、G09 混合版本读取、Q08 修复策略与兼容窗口继续开放；S7 未整体完成，W16 未终验，生产未放行。
- 锁内时序未做确定性用例，位置以调用链为据；成功通知无直接事件观测，以代码路径为据。
- 未来版本的观察形状来自既有锁层；本片门的 `!ok` 分支为纵深防御，未单独构造「绕过锁层直抵门」的用例（该路径在现有实现中不可达）。
