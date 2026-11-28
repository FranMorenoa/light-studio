---
title: W16 S7 P3「v1 导入写入口只读防护」证据说明
summary: 红绿同命令实测、迁移与受控回归口径、实际观察信封、范围外受影响测试的处置与保护面收尾复算
status: draft
date: 2026-11-10
---

# W16 S7 P3「v1 导入写入口只读防护」证据说明

> 日志统一存仓外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-import-guard-work/`，首败与最终通过分开保存、不覆盖。

## 1. 红绿命令与真实结果

| 轮次 | 命令（完全相同） | 结果 | EXIT | 日志 |
| --- | --- | --- | --- | --- |
| 改动前基线 | `pnpm exec vitest run tests/unit/studio/server/import.test.ts` | 16 passed | 0 | `baseline-import-test.log` |
| 红测第 1 轮 | `…vitest run tests/unit/studio/server/import-write-guard.test.ts` | 11 failed / 3 passed | 1 | `red-first-run.log` |
| 红测第 2 轮（干净红） | 同上 | **8 failed / 6 passed** | 1 | `red-second-run.log` |
| 实现后第 1 轮 | 同上 | 3 failed / 11 passed | 1 | `green-after-impl.log` |
| 实现后第 2 轮（绿） | 同上 | **14 passed** | **0** | `green-final.log` |

红绿归因：

- **第 1 轮 11 failed 中有 3 条是测试自身缺陷**（token 失败信封误按业务 precondition 嵌套断言——实际传输层失败是顶层 `reason: 'token'`；locked 步骤误等自己写的 `.lock` 消失；v2 换盘步骤零写入基线被上一步污染），修复后第 2 轮得到干净红。
- **第 2 轮原始日志为 8 failed / 6 passed**：8 个失败分别是正常批次、createWorks false、空批次、全重复、缺索引首导、坏 project.json、未来版本恢复为 v1 后、释放测试自置锁后。失败处均观察到 `ok:true`（坏 JSON 用例在 `envelope.ok` 断言失败），与应拒绝的期望冲突，支持旧实现缺少版本门；不能据此声称 8 个场景全部产生实际落盘，空批次与全重复的成功返回不等于新增写入。恢复步骤也不能拆算为额外失败用例。此前 9/5 为交卷计数误记，按原始日志勘误，不覆盖日志。
- **实现后第 1 轮 3 failed 也全是测试自身缺陷**（夹具本就含 `assets/` 目录的误断言；恢复 project.json 后与「坏版本基线」比对的口径错误 ×2）——这三条的**产品信封断言当时已通过**（env/io-error 与带 path 的版本拒绝都按预期命中）。
- 第 2 轮同命令 14 passed，红绿同命令成立。

## 2. 后续门禁实跑

| 命令 | 结果 | EXIT | 日志 |
| --- | --- | --- | --- |
| 三文件定向 `import.test.ts + import-write-guard.test.ts + import-algorithm.test.ts`（首跑） | 6 failed / 25 passed（受控文件 ULID 生成器少一位致 schema 拒收——测试自身缺陷） | 1 | `three-files-1.log` |
| 三文件定向（修复后） | **31 passed（8 + 9 + 14）** | **0** | `three-files-final.log` |
| `pnpm exec vitest run tests/unit/studio/server`（首跑） | 1 failed（build.test.ts D-094 用例依赖 v1 导入成功）+ media.test.ts 文件级失败 | 1 | `server-dir-final.log` |
| `…/build.test.ts` 单独（修复后） | 5 passed | 0 | `build-test-after.log` |
| `…/media.test.ts` 单独（修复后） | 15 passed | 0 | `media-test-after.log` |
| `…tests/unit/studio/server`（修复后） | **33 files / 312 passed** | **0** | `server-dir-final2.log` |
| `pnpm check`（第 1 轮） | lint 2 errors（新增测试文件：`import()` 类型注解、未用 `readdir`） | 1 | `pnpm-check-final.log` |
| `pnpm check`（第 2 轮） | Prettier 2 文件样式不合格 | 1 | `pnpm-check-final2.log` |
| `pnpm check`（最终） | **208 files / 3052 passed + 1 skipped** | **0** | `pnpm-check-final3.log` |
| `node scripts/check-agent-docs.mjs --write-index` | 通过（README 索引再生成） | 0 | `write-index.log` |
| `pnpm docs:check` | 10 条规则通过 | 0 | `docs-check.log` |
| `git diff --check` | 无空白错误 | 0 | `diff-check.log` |

计数对账（相对上轮 206 文件 / 3037 passed + 1 skipped）：新增 2 个测试文件共 +23 条（守卫 14 + 受控 9），`import.test.ts` 迁移 16→8 条（−8，8 条用例的业务覆盖迁入受控文件；原 HTTP state 数量证据改为盘面数量与 `onFilesWritten` 收集器，不称断言逐字迁移），3037 − 8 + 23 = 3052；文件 206 + 2 = 208；跳过数不变（1）。

## 3. 实际观察信封（真实 HTTP，无产品 mock）

| 场景 | 实际信封 | 命中层 |
| --- | --- | --- |
| v1 合法导入（六种形状） | `precondition / invalid-state`，`path: 'project.json'` | 本片新增的 `importWriteGate`（带 path 可区分） |
| 坏 `project.json` | `env / io-error`（`params.reason='io-error'`） | 门内 `readProjectDocument` 抛 `ProjectFileError` → 既有 `ioFailure`；锁层 `readSchemaVersion` 对坏文件返回 null 放行，判定落在门内读盘抛错分支 |
| 未来版本 `schemaVersion=99` | `precondition / invalid-state`，**不带 path** | 既有锁层版本上限（`SUPPORTED_SCHEMA_VERSION=1`）；门的 `!ok` 分支是第二道防线，HTTP 上不可达 |
| 真实 v2 项目 | `precondition / invalid-state`，**不带 path**，全树零写入 | 既有锁层默认锁用途版本上限（apply 未获 block-project 用途，Q03 未裁决）；升 v2 后同请求仍拒，已由锁冲突三步链与独立 v2 实例双向固定 |
| 他人持有 `.lock` | `errorKind: 'locked'` + 原始锁快照 | 既有锁层，先于版本门 |
| 缺 token | HTTP 401 `{ ok:false, errorKind:'precondition', reason:'token' }`（`reason` 在信封顶层） | 路由层传输校验，先于门 |
| body 形状非法 | `usage`（body/directory/files/createWorks 各 arg） | 路由层校验，先于门 |
| `POST /api/import/scan` | v1 与 v2 实例都 `ok:true` | 只读链路不受门影响 |

## 4. 真实可达与受控测试的边界

- **无 mock 真实 HTTP（import-write-guard.test.ts，14 条）**：v1 六形状拒写 + 全树零副作用、路由/锁层优先级、坏文件、未来版本、锁冲突→释放→升 v2 同请求仍拒、独立 v2 现状 + scan 可用。
- **受控算法回归（import-algorithm.test.ts，9 条）**：文件内局部模块替身只放行 `withWriteLock`（不改产品锁实现），合法 v2 夹具经**真实版本门**进**真实算法**（图片处理、落盘全部真实）。文件头与正文标注「受控权限下的算法回归，不证明真实产品 HTTP 已开放 v2 导入」。末尾对照锚：同一替身之下 v1 夹具仍被真实门拒写且零写入——证明门没有被 mock。
- **保持可达的既有覆盖（import.test.ts，8 条）**：scan 全量（含未打开项目、usage、total/候选字段/重复标记）、真实锁冲突（locked）、`completePublicVariants` 直调缺原件计数。
- **范围外受影响测试的最小处置**（政策关闭 HTTP 导入后 setup 不可达，主体断言未删）：
  - `build.test.ts` D-094 用例：导入步骤是前置数据，按本文件既有先例（上一片对同一文件把 `/api/save` 改 `writeProjectLocked` 做夹具准备）改为 `seedImportedAsset` 直写器（真实 `renderVariants` / `writeTextAtomic` / 产品锁，逐字节复刻导入产物），构建清单断言全部保留。
  - `media.test.ts`：beforeAll 的 HTTP 导入改为同款直写准备，15 条只读取图用例全部保留且实跑通过（此前一轮目录跑中它们因 beforeAll 崩溃被整文件跳过）。
  - `tests/perf/measure.test.ts` B-01/B-03 用 `applyImport` 测量 50 张导入——在 vitest 排除清单（不进 `pnpm check`），任务书明令不改性能脚本，**未动**；记录为已知后果：v1 导入关闭后该测量场景需等 Q03 裁决或改用 v2 夹具才能重测。

## 5. 证据边界（只有代码依据、未直接实跑）

- 「拒绝先于读外部图片」：门是 `applyInsideLock` 的第一条语句，`stat/sha256File/readImageMeta` 在其后——代码路径依据，无读侧探针。
- 「被拒请求不触发后台补齐 / 成功通知 / 保存计数」：`scheduleVariantCompletion` 只在 `applied.ok` 时被路由调用、`onFilesWritten` 只在锁内写盘后调用、`recordSaved` 不在导入链——代码路径依据；`/api/state` 计数不变是真实 HTTP 观测（守卫用例），但通知与后台补齐本身没有独立事件观测。
- 门内 `ioFailure` 分支的实测覆盖的是「JSON 坏」这一种读盘抛错；其他读盘错误（权限等）只有代码依据。

## 6. 继承交付与保护面（收尾复算）

- 继承视图：开工 1914 文件逐文件 bytes+SHA 与回执 0 差异；status -z 1143 项逐条一致。收尾复算见交接 §7。
- 保护面：693 文件 / 6,678,906 B，聚合 SHA `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（开工与收尾两次复算一致，前像与终态清单存仓外）。
- `black-gold` 保持 `provenance.status=quarantined` / `license.status=unknown` / 0 blocks / 0 compositions / 0 fonts。
- 两份历史矩阵只读：`w16-s7-p3-compatibility-matrix.json` = `02981946…`、`w16-s7-p4-provenance-audit-matrix.json` = `db49cb6f…`。
- `package.json` = `930155f1…`、`pnpm-lock.yaml` = `b0433ec6…`（`pnpm install --frozen-lockfile` 前后一致）；TypeScript 6.0.3、Node v24.11.1。
- 回滚补丁：仓外 `w16-s7-p3-import-write-guard-rollback.patch`（12 文件 / 24 hunk），`git apply --reverse --check` 实测 EXIT 0（仅本轮 hunk：产品 1、测试 5、文档 6；修改文件对照仓外前像生成，来源树核对 build/media 真前像 SHA）。

## 7. 未执行项

E2E、桌面、视觉、构建打包、性能测量（含受影响的 B-01 场景）、字体下载、导出/生成任务均未运行；未提交、未合并、未推送。归属仍是本片交付，等待主对话独立验收；不宣布 G01 关闭、Q03 已定、S7/W16 完成或生产放行。

## 8. 主对话原始证据勘误（2026-11-10）

主对话独立读取原执行 `red-second-run.log`（SHA-256 `d116bfc0ddad6749f5f55c1916a1e03c7a2aadbdfcf20364d5f294e9e7bb7ef6`），尾部明确为 8 failed / 6 passed（14）；§1 与相关手记、路线图据此修正。原始失败与通过日志均未覆盖，主对话未切回旧实现重跑红线。最终 14 条守卫、受控算法边界与全量结果不受该计数勘误影响。

执行片终态实测为 1152 项（125 modified + 1027 untracked），1920 文件；相对开工 1914 文件恰好 6 改 + 6 新，测试为 3 改 + 2 新。主对话独立验收与管理文档追加见 [验收记录](w16-s7-p3-import-write-guard-master-acceptance.md)，不将管理收尾的新增文件计入原执行片。
