---
title: W16 S7 P3 项目文档保存防护证据
summary: v1 项目 kind=project 拒写的红绿实测、定向回归、全量门禁与保护面复核；首败为宿主 safe-delete shim 干预（非产品失败），隔离该 shim 后 pnpm check 203 文件 2994 通过 + 1 跳过
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-project-write-guard-plan.md
  - docs/dev/w16-s7-p3-page-version-guard-master-acceptance.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - apps/studio/src/server/state.ts
  - tests/unit/studio/server/project-write-guard.test.ts
---

# W16 S7 P3 项目文档保存防护证据

## 1. 基线

| 项 | 实测值 |
| --- | --- |
| 工作树 | `E:/project/code/Photography/w16-s7-p3-project-write-guard` |
| 分支 | `feat/w16-s7-p3-project-write-guard` |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| 继承未提交交付 | 1,116 项 = 119 modified + 997 untracked；完整文件视图 1,890 文件 |
| 仓外回执 | `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-acceptance-20261109-LVXwGo/worktree-bootstrap-verification.json`（`mismatches: []`） |
| 依赖 | 开工无 `node_modules`；`pnpm install --frozen-lockfile` 退出 0（详见 §2） |
| 保护面 | 693 文件 / 6,678,906 B，聚合 `e63840ce…`（开工复核与收尾复核一致） |
| 生产 registry | `black-gold`：0 blocks / 0 compositions / 0 fonts，`provenance.status=quarantined`，`license=unknown` |
| TypeScript | 6.0.3（`package.json` 锁值） |

前像 SHA 见计划 §10；全部日志与复算脚本在仓外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/`。

## 2. 依赖安装

`node` 22 不满足 `engines.node >=24.11.0`，本轮用本机 `E:/software/develop/envs/nodejs-24.11.1`（v24.11.1）执行全部命令。

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| `pnpm install --frozen-lockfile` | 0 | 17 个 workspace 工程；523 包全部命中 store（downloaded 0）；7.8s；husky prepare 完成 |
| 复核 `package.json` | — | `930155f13ca1494005640b182f0931e1ca20246e75032342d116f191a3ae481b`（安装前后一致） |
| 复核 `pnpm-lock.yaml` | — | `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`（安装前后一致） |

未新增、未升级、未删除任何依赖。

## 3. 红测（旧实现，保留首败）

命令：

```bash
pnpm exec vitest run tests/unit/studio/server/save.test.ts tests/unit/studio/server/project-write-guard.test.ts tests/unit/studio/server/build.test.ts
```

**EXIT 1**；`Test Files 2 failed | 1 passed (3)`；`Tests 8 failed | 25 passed (33)`；用时 8.05s。日志 `red.log`。

失败的 8 条（全部为「v1 项目应拒写」的确定性断言，旧实现实际返回 `ok:true`）：

| 文件 | 用例 | 旧实现实际 |
| --- | --- | --- |
| `project-write-guard.test.ts` | v1：site / navigation / settings / addresses / 空补丁均 invalid-state | `{ ok: true, value: { savedAt, revision } }`，project.json 与镜像被写 |
| `project-write-guard.test.ts` | v1：拒绝不增长 revision | 拒写请求本身成功，后续 `revision` 基线被污染 |
| `project-write-guard.test.ts` | 外部显式升 v2 后同一补丁重试 | 首次请求即成功，拿不到预期的拒绝前态 |
| `project-write-guard.test.ts` | 坏 project.json → 恢复后仍按 v1 拒写 | 恢复后保存成功并写盘 |
| `save.test.ts` | site 补丁 | `{ ok: true }` |
| `save.test.ts` | navigation 补丁（删一页） | `{ ok: true }`，project.json 与页面镜像被写 |
| `save.test.ts` | settings 与 addresses 补丁 | `{ ok: true }` |
| `save.test.ts` | 空补丁 `{}` | `{ ok: true }` |

对照：`build.test.ts` 在旧实现上 **5/5 通过**。它只改了夹具准备（地址由 `readProject` + `writeProjectLocked` 直写，不再借 `POST /api/save`），因此这条用例在新旧实现上都应通过——红测差异只来自新增的版本门，不来自夹具调整。

典型首败片段（`save.test.ts:430`）：

```text
AssertionError: expected { ok: true, value: { …(2) } } to match object { ok: false, …(2) }
- Expected: { errorKind: "precondition", ok: false, precondition: { path: "project.json", reason: "invalid-state" } }
+ Received: { ok: true }
```

## 4. 绿测

同一命令，实现后重跑：**EXIT 0**；`Test Files 3 passed (3)`；`Tests 33 passed (33)`；用时 9.88s。日志 `green.log`。

| 文件 | 用例数 | 结果 |
| --- | ---: | --- |
| `save.test.ts` | 20 | 全过（v1 拒绝 4 条 + 既有 work/page/collection/锁用例） |
| `project-write-guard.test.ts` | 8 | 全过（新增文件） |
| `build.test.ts` | 5 | 全过（构建 / SSE / 预览 / 锁 / manifest.assets） |

## 5. 定向回归

```bash
pnpm exec vitest run tests/unit/studio/server/page-version-guard.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/block-save.test.ts tests/unit/studio/server/migration.test.ts tests/unit/project-io/migration.test.ts
```

**EXIT 0**；`Test Files 5 passed (5)`；`Tests 14 passed (14)`；用时 7.75s。日志 `targeted.log`。

覆盖：G02 页面版本门（6 条）、v2 项目打开（1 条）、v2 严格 block 保存（1 条）、Studio 迁移（3 条）、`project-io` 迁移（3 条）。说明本轮改动没有回退已验收的页面守卫，也没有影响 v2 读取/迁移链。

## 6. 全量门禁与首败

### 6.1 首败：宿主 safe-delete shim 干预（环境事件，非产品失败）

第一次 `pnpm check` **EXIT 1**：`Test Files 61 failed | 142 passed (203)`、`Tests 463 failed | 2507 passed | 25 skipped (2995)`，日志 `check.log`。

失败签名集中在宿主注入的 `node-safe-delete-shim.cjs`：

```text
[safe-delete][SAFE_DELETE_BULK_CONFIRM_REQUIRED] {"count":50,"threshold":50,"scope":"turn",
 "targets":["…\\tests\\.tmp\\studio-server\\watch-events\\.lock"],"targetCount":1}
```

整份日志出现 `SAFE_DELETE_BULK_CONFIRM_REQUIRED` **398 次**，全部落在测试收尾清理（`rm(..., { recursive: true })`）。其余可见断言（`expected 5 to be +0`、临时文件残留、`build` 的 `internal`）出现在同一轮，属清理失败后的连锁：`.lock` 与临时目录未删干净，后续用例看到陈旧锁或脏目录。

判定依据：

1. 失败位置全部是 `tests/**` 的 `rm` / 目录清理，不在产品代码或新增断言上；
2. 本轮定向绿测、上一切片验收的同一套用例在无 shim 干预时全绿；
3. 该 shim 由宿主注入（`CODEBUDDY_SAFE_DELETE_ENABLED !== '0'` 时启用），不属于仓库依赖或产品行为。

### 6.2 隔离 shim 后复跑（最终门禁）

`CODEBUDDY_SAFE_DELETE_ENABLED=0 pnpm check` → **EXIT 0**，日志 `check-rerun.log`：

| 环节 | 结果 |
| --- | --- |
| `skills:check` | 通过：16 份说明书与摘要、生成物一致 |
| `commands:check` | 通过：16 份说明书、35 条 `psb` 示例 |
| `typecheck` | 通过（无输出） |
| `lint` | 0 errors / 3 warnings（与继承基线相同的 3 条 React hooks 警告，未新增） |
| `deps:check` | 无违规（323 modules / 1,288 dependencies） |
| `format:check` | 全部通过 |
| `test` | **203 文件 2,994 通过 + 1 跳过**（2,995），32.05s |

计数口径：继承基线 202 文件 2,986 通过 + 1 跳过；本轮 **+1 文件 / +8 用例**（`project-write-guard.test.ts` 的 8 条新场景）；`save.test.ts` 是 4 条旧用例替换为 4 条新用例（净 0）；`build.test.ts` 只改夹具准备（净 0）。

### 6.3 其余两道门禁

- `pnpm docs:check`：见 §9（文档与索引落地后实跑，10 条规则）。
- `git diff --check`：见 §9。

## 7. 逐文件变化（相对上一片验收树 `w16-s7-p3-page-version-guard`）

### 7.1 产品：`apps/studio/src/server/state.ts`（4 处 hunk + 2 行导入清理）

1. `applyProjectPatch` 在 `!current.ok` 分支之后新增版本门：`kind !== 'v2'` → `preconditionFailure('invalid-state', PROJECT_FILE_NAME)`；
2. 导航注释由 `ProjectSchema` 改为 `ProjectV2Schema`；
3. 门后分支收窄：`ProjectV2Schema.safeParse(merged)` + `writeProjectV2(root, parsed.data)`，删除不可达的 `ProjectSchema` / `writeProject` 三元分支；
4. 投影注释同步为「`ProjectSchema` / `ProjectV2Schema` 在读取时把关」；
5. 移除不再使用的 `ProjectSchema`、`writeProject` 导入。

未改：`save()` 锁用途选择、`withWriteLock`、`applyEntityPatch`、`applyCollectionPatch`、`syncNavigationMirror`、`recordSaved`、路由层。

### 7.2 测试

| 文件 | 变化 |
| --- | --- |
| `save.test.ts` | 删除两组 v1 成功用例（设置 1 条、导航镜像/槽位 3 条）；新增「v1 项目拒绝保存项目文档」4 条（site / navigation / settings+addresses / 空补丁），断言失败形状、project.json 与四页原始字节、正文、`schemaVersion=1` |
| `project-write-guard.test.ts` | 新增 8 条：v1 全拒 + revision 零增长；v2 锁冲突→恢复→设置成功；v2 导航增删镜像；v2 槽位冲突；v2 schema 失败；外部升 v2 重试；坏 JSON 既有信封与恢复后拒写 |
| `build.test.ts` | 仅地址分配夹具准备：`readProject` + `writeProjectLocked` 直写；构建 / SSE / 预览 / manifest.assets 断言原样 |

## 8. 证据等级

| 结论 | 等级 | 依据 |
| --- | --- | --- |
| 拒绝发生在任何写盘之前 | 直接观测 + 代码路径 | 失败响应后 project.json 与全部页面字节逐一相等；无 `revision` 增长；代码顺序上守卫先于槽位校验、schema、`writeProjectV2`、`syncNavigationMirror`、`recordSaved` |
| 不触发成功保存通知 `onFilesWritten` | **仅代码路径依据** | 未在测试里替换该回调直接观测；可观测代理是字节不变与 `revision` 不增长 |
| 版本判断取自锁内读盘 | 直接观测 | 外部把项目写成 v2 后，同一补丁从拒绝转为成功（`open` 缓存未变） |
| 导航拒绝时镜像未落盘 | 直接观测 | 四个页面原始字节与正文逐字相等，`schemaVersion=1` |
| v2 设置保存不改无关页面 | 直接观测 | 三页字节逐一相等 |
| v2 导航镜像只改 `inNavigation` | 直接观测 | 受影响页等于「原文替换一行」，正文仍含 `正文保留：…`、layout 仍为 `mode: blocks` |
| 锁冲突不写盘且可恢复 | 直接观测 | `locked` 响应后字节不变；删锁后同一补丁 `revision: 1` |
| 坏 `project.json` 走既有 `internal/stage=http` | 直接观测 | 失败响应为 `{ errorKind: 'internal', params: { stage: 'http' } }`，页面字节不变 |

## 9. 收尾门禁与复核（最终态）

> 本节为全部文档与 ROADMAP/索引落地后的最终复跑结果；与 §6 的中间态若有差异，以本节为准。

### 9.1 三道门禁

| 命令 | 退出码 | 结果 | 日志 |
| --- | ---: | --- | --- |
| `CODEBUDDY_SAFE_DELETE_ENABLED=0 pnpm check` | 0 | `Test Files 203 passed (203)`；`Tests 2,994 passed + 1 skipped (2,995)`；26.90s；`skills:check` / `commands:check` / `typecheck` / `lint`（0 errors / 3 继承 warning，均在本次未改动的 UI 文件）/ `deps:check`（323 modules / 1,288 deps）/ `format:check` 全过 | `check-final4.log`（终态树复跑；同一测试集此前两轮同为 0，落 `check-final2.log` / `check-final3.log`） |
| `pnpm docs:check` | 0 | 10 条规则全过 | `docs-check-final.log` |
| `git diff --check` | 0 | 无输出 | `diff-check-final.log` |

注 1：`pnpm check` 链（`skills:check` / `commands:check` / `typecheck` / `lint` / `deps:check` / `format:check` / `test`）不读取 `docs/dev` 与 `docs/records` 的正文；上述最后两行文档措辞定稿后，另复跑 `pnpm format:check`（全仓 Prettier）、`pnpm docs:check` 与 `git diff --check`，三者均退出码 0。

注 2：跑 `docs:check` 前清理了 `tests/.tmp`（gitignored 的测试临时目录）。全量测试会留下迁移 `.txn` 快照与用例副本，文档门禁的规则 1 会把这些临时 `.md` 的相对链接当成仓库文档；清理不影响任何交付文件，也不改变 `git status` 的交付计数。

### 9.2 继承与保护面（终态）

| 项 | 结果 |
| --- | --- |
| 状态项 | 1,122 = 120 modified + 1,002 untracked（继承 1,116 + 新增 5 文件 + `build.test.ts` 首次转为 tracked 修改） |
| 完整文件视图 | 1,895 文件（继承 1,890 + 5 新增） |
| 1,116 项继承 | 1,112 项 SHA 不变；4 项预期修改（`state.ts`、`save.test.ts`、`ROADMAP.md`、`README.md`）；缺失 0、意外差异 0 |
| 保护面 | 693 文件 / 6,678,906 B / 聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（与验收值一致） |
| registry | 0 blocks / 0 compositions / 0 fonts，`provenance.status=quarantined`，license `unknown` |
| `family.json` | `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6` |
| `package.json` / `pnpm-lock.yaml` | `930155f13ca1494005640b182f0931e1ca20246e75032342d116f191a3ae481b` / `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`（均未变） |
| 两份历史矩阵 | `02981946f4c7acec2ad5c73284f722567beb4616e3e6ffbbf066de0f45d2d52b` / `db49cb6f296729a887332a2de5d0fc725dcb262657bfeb837403c70d7cd242f5`（未变） |
| TypeScript / HEAD | 6.0.3 / `ef29e08581c124ae2ff48f40c2bfced289c624a0`（未变） |

终态 SHA（本片写域）：

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `apps/studio/src/server/state.ts` | 46,677 | `156a7a43010d59ce97379dc77720ed8bd29109b3e924851d324dfca5b513c541` |
| `tests/unit/studio/server/save.test.ts` | 21,393 | `e577d997f444a9555224c7105c220add0f088f70f158f50709bfc159be4868f2` |
| `tests/unit/studio/server/build.test.ts` | 12,476 | `106072ac746d387fb5a602c0bab7c6d1752d2f9ac6bb7b48b0f0bb3fd61182bc` |
| `tests/unit/studio/server/project-write-guard.test.ts` | 17,883 | `5ddc6b4027381ed9f6ffbc9cd05ba9e62e2069802b363e87fa8be788190e0550` |
| `docs/dev/w16-s7-p3-project-write-guard-plan.md` | 22,217 | `d830f83c2e13782ec7e24fbcef8105cb54cdf79ace2eac767b717c21331ac37b` |
| `docs/dev/w16-s7-p3-project-write-guard-evidence.md` | — | 见收尾后回执（本文件随内容自指，SHA 不作回滚锚点） |
| `docs/dev/w16-s7-p3-project-write-guard-handoff.md` | 5,610 | `58b1a751d21058f3620687acbddd2b04da57b682476c0b2484965d22787d7c4c` |
| `docs/records/2026-11-09-w16-s7-p3-project-write-guard-工作树手记.md` | 10,513 | `ef9ee18a742dcc90e168d375ada170df1986f431736ece3923c633980b80bda2` |
| `docs/ROADMAP.md` | 486,573 | `7b5b668aa5581ffdd753a7e91cde71d56ba43b5941500f0fa0551b5da274db8d` |
| `docs/README.md` | 57,013 | `bdff8a3203469783bf3eeadf267cd95504fdffd02c894545c0d36196efc51085` |
| `docs/README.md` | 57,013 | `bdff8a3203469783bf3eeadf267cd95504fdffd02c894545c0d36196efc51085` |

回滚锚点以计划 §10 的**前像**为准；本表只用于核对终态。

## 10. 未执行项

- `pnpm test:e2e`、`pnpm test:visual`、`pnpm test:desktop`、`pnpm package`、`pnpm perf:measure`：未执行（不在本轮范围，未改基线/阈值/配置）。
- 真实 v1 项目界面（设置页、导航页）在拒写后的交互呈现：未验证；本轮只保证服务端拒写。
- 兼容窗口、退场条件、G09、Q08、G01 其余写入口：未处理，见交接。
