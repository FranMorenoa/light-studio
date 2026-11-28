---
title: W16 S7 P3「发布入口失败分层与会话锁回归测试」证据
summary: 两份新增测试 13 例全绿；发布五文件定向 66 例；全量 218 文件 3194 passed + 1 skipped；四类盘面 × 两入口首命中层实测与锁生命周期完成态对照；零产品 mock、无 OS 进程观察、SSE 有限窗口
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-publish-boundary-regression-plan.md
  - tests/unit/skill-cli/publish-boundary-regression.test.ts
  - tests/unit/studio/server/publish-boundary-regression.test.ts
  - docs/dev/w16-s7-p3-publish-dispatch-verification-matrix.json
---

# W16 S7 P3「发布入口失败分层与会话锁回归测试」证据

## 1. 环境

| 项 | 值 |
| --- | --- |
| 工作树 / 分支 / HEAD | `E:/project/code/Photography/w16-s7-p3-publish-boundary-regression` / `feat/w16-s7-p3-publish-boundary-regression` / `ef29e08581c124ae2ff48f40c2bfced289c624a0`（未提交） |
| 工具链 | Node 24.11.1 / pnpm 12.14.0（corepack 入口）/ Vitest 5.0.5 / TypeScript 6.0.3（`pnpm check` 内 typecheck）/ Git `E:/software/develop/envs/Git/cmd/git.exe` |
| 环境 | Windows（Git Bash 驱动 PowerShell 同款 node+corepack 调用）；`CODEBUDDY_SAFE_DELETE_ENABLED=0`；全量门禁串行、不与其他扫描并发 |
| 仓外证据目录 | `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-publish-boundary-regression-20261114/`（首败日志逐次另名保留，不覆盖） |
| 测试源 SHA-256（前 16 位） | CLI `e6b4a25c7bec0c8a`（17856 B）；Studio `4e62eb8d8e81b9d6`（14779 B）；计划 `760674fc0bf138ba` |

## 2. 命令与计数（全部从日志统计，未预先填写）

| 序 | 命令 | EXIT | 结果 | 日志 |
| --- | --- | --- | --- | --- |
| 1 | `pnpm exec vitest run tests/unit/skill-cli/publish-boundary-regression.test.ts`（首跑） | 1 | 套件加载失败：project-io 相对导入层级写错（4 层应为 3 层），0 tests | `first-run-cli.log` |
| 2 | 同上（修正导入层级后） | 1 | 8 例中 7 过 1 败：他人锁 sessionId 少一位（25 字符非合法 ULID），`--session` 参数层 usage / 2 | `run2-cli.log` |
| 3 | 同上（sessionId 改 26 位后） | 0 | **8 passed** | `run3-cli.log` |
| 4 | `pnpm exec vitest run tests/unit/studio/server/publish-boundary-regression.test.ts`（首跑） | 0 | **5 passed**（服务端 stderr 兜底描述随输出可见，见 §4 痕迹轴） | `first-run-studio.log` |
| 5 | 发布相关五文件定向（新增两份 + 既有 CLI publish / lock-matrix / Studio publish） | 0 | **5 files 66 passed** | `directed-publish-five.log` |
| 6 | `pnpm exec prettier --check`（两份测试 + 计划） | 1 | 两份测试格式不符 → scoped `--write` | （终端记录） |
| 7 | 两份新文件复跑 | 0 | **13 passed**（格式化后行为不变） | `after-format-two.log` |
| 8 | `pnpm check`（全量，含 skills/commands/typecheck/lint/deps/format/test）首跑 | 1 | lint：Studio 测试 1 处多余类型断言（`no-unnecessary-type-assertion`）；既有 3 条 warning 不变 | `pnpm-check.log` |
| 9 | `pnpm check`（修正断言后复跑） | 0 | **218 文件 / 3194 passed + 1 skipped**（对账：基线 216 文件 / 3181 passed + 1 skipped，+2 文件 / +13 例，skip 保持 1） | `pnpm-check-r2.log` |
| 10 | 官方 `node scripts/check-agent-docs.mjs --write-index`（文档定稿后） | 0 | 见 §6 | `index.log` |
| 11 | `pnpm docs:check` | 0 | 10/10 规则 | `docs-check.log` |
| 12 | `git diff --check` | 0 | 无空白错误 | `diff-check.log` |
| 13 | 文档定稿后 `pnpm check` 终态复跑 | 0 | 218 文件 / 3194 passed + 1 skipped（与序 9 相同） | `pnpm-check-final.log` |

**首败与修正留痕**：三次首败（导入层级 / ULID 少一位 / lint 断言）日志均独立命名保留，
未覆盖、未拼接不同测试源；修正只动本片新增文件，未改产品、未改既有测试、未放宽断言迎合。

## 3. CLI 侧实测（`tests/unit/skill-cli/publish-boundary-regression.test.ts`，8 例）

真实 `main(argv, deps)` + 真实临时夹具（`tests/.tmp/skill-cli/pbr-cli-*`），
零产品模块 mock；**只断言 main 返回值与 stdout 信封，未 spawn OS 子进程，不声称 OS 退出码**。
五轴快照在夹具就绪后取基线，逐路径逐字节比较。

| ID | 观察（首命中层 → 信封） | 五轴结论 |
| --- | --- | --- |
| C-CLI-V2 | 合法 v2（`writeProjectV2` 真实校验落盘 + `readProjectDocument` 复核 `kind:'v2'`）→ `loadLayers.versionGate` 在**取锁前**拒绝；main 返回 **6**；`{ok:false,errorKind:'version',state:{found:2,supported:1},diagnostics:[]}`；stderr 无「发布内部错误」 | 源零变化、`dist` 不存在、`.git` 不存在、`.lock` 不存在（锁未取）；痕迹=stdout 信封 |
| C-CLI-FV | 未来输入 `{"schemaVersion":3,…}`（不声称 v3 合法）→ 同一版本门层；**6**；`{errorKind:'version',state:{found:3,supported:1}}` | 同 C-CLI-V2 |
| C-CLI-BJ | 坏 JSON → `readProject` 抛 `ProjectFileError('invalid-json')` → `runPublish` 顶层 catch；**5**；`{errorKind:'internal',params:{stage:'publish'}}`；stderr 含 `psb: 发布内部错误：` | 同上（含坏 `project.json` 自身字节保持）；与版本失败不同层 |
| C-CLI-IS | 合法 JSON、`schemaVersion=1`、形状非法 → `parseProjectDocument` 抛 `invalid-shape` → 同层顶层 catch；**5**；`{errorKind:'internal',params:{stage:'publish'}}` | 同上；实测确认与 C-CLI-BJ 同层、与 version 不同层 |
| C-CLI-LOCK-PROCESS | 普通 process 发布成功对照：前无 `.lock` → **0**（`committed:false`，`locales:['zh-CN','en']`）→ 后无 `.lock` | 源零变化；产物轴真写（新增全部 `dist/**`）；`.git` 不存在；锁轴完成态释放 |
| C-CLI-LOCK-SESSION | 真实 `session begin`（0，value 带生成 sessionId）→ 带匹配 `--session` 发布成功（**0**）→ `.lock` **逐字节不变**（mode/sessionId/pid/startedAt 保持）→ `session status --session X --assert-writable` **0** → `session end` **0** → `.lock` 释放 | 发布期间新增只 `dist/**`；锁字节零改；复用分支静态依据 `skill-cli/src/lock.ts` `permission.lock !== null` 直接执行；**在途持锁未采样，不夸大** |
| C-CLI-LOCK-OTHER-A | 他人 session 锁（预写，26 位 Y）不带 `--session` → **3**；`{errorKind:'locked',lock:{mode:'session',sessionId:Y,…},lockReadable:true}` | 原锁字节逐字节保持；`dist` 不存在；源零变化 |
| C-CLI-LOCK-OTHER-B | 同锁 + `--session Z`（Z≠Y，26 位）→ 同样 **3** / locked | 同上 |

## 4. Studio 侧实测（`tests/unit/studio/server/publish-boundary-regression.test.ts`，5 例）

真实 `createStudioServer` + 回环 HTTP（`listen(0)`）+ SSE（`SseReader`），
每例独立临时夹具（`tests/.tmp/studio-server/pbr-studio-*`）；快照在服务启动 + open 之后、
发布调用之前取（服务自身启动写 `.studio/session.json` 属启动痕迹，不在发布调用对账内）。

| ID | 观察（首命中层 → 信封） | 五轴结论与证据限制 |
| --- | --- | --- |
| S-ST-V2 | 合法 v2 **先写盘后打开**（open 真实可达）→ `startPublish` 锁外 `readProject` 走 **Result ok:false（不抛）**→ HTTP **202** + `{ok:true,value:{taskId}}` → 任务内 `runPublish` 版本门 → `task.done{ok:false,errorKind:'version'}`（事件键恰为 `['errorKind','ok','taskId','type']`，无 publish 标记、无 artifacts） | 源零变化、`dist` 不存在、`.lock` 不存在、`.git` 不存在；不泛化合法 v2 的 UI 可达；不裁决发布政策 |
| S-ST-FV-A | 未来版本走「**先合法打开 v1，再外部改盘**」（时点：open 后、publish 前，用例内注明）→ 同 S-ST-V2 路径：**202** + taskId → `task.done errorKind:'version'` | 同上；「先开后改」时序，不泛化到未来版本可打开 |
| S-ST-FV-B | 对照例：未来版本**先改盘再 open** → `loadStudioLayers` 的 open 门在前：HTTP 200 `{ok:false,errorKind:'diagnostics',diagnostics:[{code:'project.schema_too_new',severity:'error',params:{found:3,supported:2}}]}`；未打开时 publish 是 `precondition/not-a-project`（无 taskId） | 只作时序对照，**不用 open 失败代替 publish 实测**（实测在 S-ST-FV-A）；两个时序分列 |
| S-ST-BJ | 坏 JSON（先打开 v1 再破坏，时点注明）→ `startPublish` 锁外 `readProject` **抛** `ProjectFileError('invalid-json')` → `handleRequest` 兜底信封：HTTP **200** `{ok:false,errorKind:'internal',params:{stage:'http'}}`（信封恰 `['errorKind','ok','params']` 三键，**无 taskId**）；**有限窗口约 400ms 内无任何 `task.*` 事件** | 源零变化（含坏 `project.json` 自身）、`dist` 不存在、`.lock` 不存在、`.git` 不存在；HTTP 层与任务信封两层不合并；服务端人类描述直接写 `process.stderr`（随测试输出可见，本片不断言其内容） |
| S-ST-IS | 合法 JSON、形状非法（先打开再破坏）→ 抛 `invalid-shape` → 同层 HTTP 兜底信封 | 同 S-ST-BJ |

## 5. 实测对上片静态材料的结论

1. **四类盘面 × 两入口首命中层与上片矩阵全部一致**：S27-BJ / S27-IS（`internal(stage=http)`、
   无 taskId）、S27-V2 / S27-FV（202 + taskId → task.done version）、C05-BJ / C05-IS
   （`internal(stage=publish)` / 5）、C05-V2 / C05-FV（`version{found,supported}` / 6）
   由「推断 / 未知」升为「真实入口实测」。矩阵文件本轮零改动。
2. **锁生命周期实测与上片静态依据一致**：process 完成态释放、合法自有 session 复用
   （`.lock` 逐字节保持）、他人 session 锁拒绝且原锁字节保持——C05-LK / C05-MM 的
   「按模式分列」口径在完成态得到实测支持；在途采样仍不做（执行令 §五 C 允许）。
3. **无推翻**：实测未发现与静态材料冲突的行为，无需要交主对话的首败矛盾。
4. **仍未覆盖（保持原归属，不声称）**：OS 进程退出码与 OS 故障 / 竞态、SSE 的完整
   事件序列（有限窗口只证「HTTP 层失败无任务事件」）、合法 v2 的 UI 可达与 UI／服务端
   联动、Studio 发布在途 `.lock`（`startPublish` 无 session 通道）、Git 提交失败分支、
   `production-approved` / P4 拦截点。PR-01 / PR-02、G04/E08、Q03、G09/Q08、Q01、P4、
   B-02 保持原归属；G01 / S7 / W16 不关闭，生产不放行。

## 6. 文档定稿后的门禁终态

- 官方索引 `--write-index`：EXIT 0，`docs/README.md` 仅机械增量；
- `pnpm docs:check`：EXIT 0，10/10 规则；
- `git diff --check`：EXIT 0；
- `pnpm check` 终态复跑：EXIT 0，218 文件 / 3194 passed + 1 skipped（日志 `pnpm-check-final.log`）。

## 7. 返修轮（R1～R3，主对话验收 findings 后，2026-11-14）

主对话独立验收结论「暂不通过；原树最小返修」与三项 findings（目录集合盲区 / 完成态措辞 / 计划不同步）见管理目录 findings.md；本节记录返修实测，前六节为首轮交付历史，原样保留。

| 序 | 命令 | EXIT | 结果 | 日志（仓外 repair-r1/） |
| --- | --- | --- | --- | --- |
| 1 | 两新文件定向首跑（R1 初版） | 1 | 15 例中 11 过 4 败：两份成功对照的新增集合含 `dist` 目录本身（`startsWith('dist/')` 不含自身）；两份助手自证例的删除段差分基准误用前像快照（removed 误空） | `first-run-two.log` |
| 2 | 修正后两新文件定向 | 0 | **15 passed = 业务 13 + 助手自证 2** | `run2-two.log` |
| 3 | **原要求五文件**（新增两份 + 既有 CLI publish / Studio publish / UI publish-panel）`--reporter=verbose` | 0 | **5 文件 73 passed**（= 管理验收基线 71 + 新增助手 2） | `required-publish-five.log` |
| 4 | `lock-matrix.test.ts` 另列复跑（不替换 UI） | 0 | **20 passed** | `lock-matrix.log` |
| 5 | scoped prettier --check（两测试 + 六文档） | 1 → scoped `--write` → 复查 0 | 两测试格式不符 → 修复 | 终端记录 |
| 6 | 格式化后两新文件复跑 | 0 | **15 passed** | `after-format-two.log` |
| 7 | `pnpm check` 终态 | 0 | **218 文件 / 3196 passed + 1 skipped**（= 首轮 3194 + 助手 2；skip 保持 1） | `pnpm-check-final.log` |
| 8 | 官方索引 / `pnpm docs:check` / `git diff --check` | 0 / 0 / 0 | 索引机械重建；10/10 规则 | `index.log` / `docs-check.log` / `diff-check.log` |

首败逐次另名留档；修正只动本片新增测试文件，未改产品、未改既有测试、未放宽断言。

### 7.1 R1：目录集合补证（对 findings §2 的回应）

- snapshot 现同时登记**文件项**（相对 POSIX 路径 → sha256）与**目录项**（→ 目录哨兵，排除根本身）；diffOf 按值比较，空目录新增 / 删除与文件↔目录类型翻转均可检出。两拒绝断言助手（CLI `expectRejectionAxes`、Studio `expectRejectedAxes`）与 CLI 两成功对照全部经此差分；成功对照新增限制为 `dist` 自身与 `dist/**`（文件与目录皆然），changed / removed 全空（源目录不可删除 / 意外新增）。setup / session begin / 服务启动 / open 仍在比较基线之前。
- **助手自证**（每文件 1 例，断言处标注「非产品断言」）：文件字节完全不变时新增 `unintended-empty/nested` 空目录 → added 恰含两级目录路径、changed / removed 全空；删除后与「含目录快照」差分 → removed 恰含同两级路径。该例只自证测试助手，不伪称产品红绿。
- 管理负向探针（directory-blindspot-receipt.json / directory-probe.mjs）证明的漏检由本修复与自证闭环；产品行为零改动。

### 7.2 R2：完成态措辞（对 findings §3 的回应）

五处「全程」收窄为「**发布前后锁字节一致、发布后 status 可写、显式 session end 后释放；复用分支另有静态依据，未采样在途**」：CLI 测试文件头、计划 §1 目标、handoff §1 与 §2 表、手记 §1、ROADMAP 本片 §2 段。未新增在途 / 并发 / UI / OS 探针，未改此前切片历史文字。

### 7.3 R3：计划同步与五文件组合（对 findings §4 的回应）

- 计划 §3 / §5 例数同步真实终态（初稿 CLI 9 / Studio 4 标注为历史时点；终态 CLI 8 业务 + 1 助手、Studio 5 业务 + 1 助手）；S-ST-FV-B 行改为真实终态：open 拒绝后**额外调用 publish 得到 precondition / not-a-project（无 taskId）**，仅作时序对照，不代替 S-ST-FV-A 的真实 publish 实测。
- **原要求五文件组合**（含 UI publish-panel）已按权威执行令实跑：73 passed。计数分列：执行方原 66（替代组合含 lock-matrix，真实历史日志 `directed-publish-five.log` 保留）；管理补证 71（原组合 `required-publish-five.log`）与 20（`lock-matrix.log`）；返修后 73 / 20。未把 66 伪改成 71 或 73。

### 7.4 返修轮证据边界（保持不变并重申）

不声称 OS 退出码；在途持锁不采样；SSE「未发事件」为有限窗口观察；合法 v2 的 UI 可达不泛化；未来版本只是未来输入；v1 正常发布仅作锁对照，不构成政策许可。PR-01 / PR-02、G04/E08、Q03、G09/Q08、Q01、P4、B-02 保持原归属；G01 / S7 / W16 不关闭，生产不放行。
