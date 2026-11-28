---
title: W16 S7 P3「G04 导出/模板版本边界真实回归」执行计划
summary: 只补导出与模板列表的版本边界回归测试与本片文档；CLI 真实 main 与 Studio 真实 HTTP 两条入口、合法 v2 与未来版本两盘面、六格首命中层与精确信封、五轴分列；换版/复制拒绝由 template-write-guard 继承复跑，零产品模块 mock
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-task-progress-total-master-acceptance.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-g01-final-verification-matrix.json
  - docs/adr/0050-studio-export-zip.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/skill-commands.md
  - docs/architecture/studio-http.md
  - packages/skill-cli/src/commands/export.ts
  - packages/skill-cli/src/project.ts
  - packages/project-io/src/project-file.ts
  - apps/studio/src/server/export.ts
  - apps/studio/src/server/template.ts
  - apps/studio/src/server/routes.ts
  - apps/studio/src/server/http.ts
---

# W16 S7 P3「G04 导出/模板版本边界真实回归」执行计划

## 1. 目标与边界

G04 原登记（`docs/dev/w16-s7-p3-compatibility-matrix.json` gaps）是「v2 发布、导出、模板
列表/换版不可用，且没有拒绝路径的测试」。发布失败分层已由上一片（publish-boundary-
regression）补齐；模板**换版/复制**两路的 v2/未来版本拒绝已由 template-write-guard
验收在册。本片只把剩余两类入口的版本边界变成仓内回归：

1. **导出**（CLI `psb export` 真实 `main` + Studio `POST /api/export` 真实回环 HTTP）：
   合法 v2 与未来版本（`schemaVersion=3`）两个盘面的首命中层与精确信封。
2. **模板列表**（Studio `GET /api/templates` 真实回环 HTTP）：同两盘面的首命中层与
   精确信封——该路**不是** CLI 版本门形态，是旧 `readProject`（v1-only）返回
   `ok:false` 后的既有 `schema` 信封；不得把所有入口一律写成 version。

不在本片范围：不修 G04 产品可用性，不改版本门、HTTP 状态、读盘顺序、错误策略、锁、
文件格式或冻结契约；不开放 v2 export/publish/template 写权限；不裁决 PR-01/02、
P-A 发布政策、Q03、G09/Q08、Q01、P4、B-02 与迁移恢复；不重做进度分母（G12 已收口）、
不重复全仓审计；不关闭 G01/S7/W16，不放行生产。换版/复制拒绝不新增同类业务用例，
由六文件组合复跑 template-write-guard 继承覆盖。

## 2. 测试架构取舍

- **零产品模块 mock**：CLI 走真实 `main(argv, deps)`（仓内进程内调用，只注入时钟/id/
  输出，不注入版本门、锁、loader、文件系统）；Studio 走真实 `createStudioServer` +
  `listen(0)` 回环 HTTP（helpers 既有口径）。不 spawn OS 子进程，**不声称观测 OS
  退出码**——CLI 观察面是 `main` 返回值与信封。
- **夹具**：CLI 用 `tests/fixtures/minimal` 逐项复制 + 手摆三文件 `dist/`（export 的
  契约是打包既有 dist，dist 在场可排除「缺产物被拒」的混淆解释；v1 成功对照由既有
  export.test.ts 继承，不重复新增）；Studio 用 `tests/fixtures/typical` 逐项复制。
- **合法 v2 准备**：一律真实 `writeProjectV2` 落盘 + 真实 `readProjectDocument` 复核
  （kind `v2`、schemaVersion 2）后才进入入口（CLI 进 main、Studio 进 `/api/open`，
  open 断言 `ok:true`）。
- **未来版本不是合法 v2 夹具**：Studio 明确「先 open 可打开的 v1，再外部改盘」的时序
  （open 在 v1 上成功后，外部把 `project.json` 的 schemaVersion 改为 3，再发请求）；
  CLI 无 open，直接在 v1 夹具上外部改盘。请求参数全部合法（合法项目根、合法输出路径、
  空 body），**不停在 usage 层**——拒绝必须来自真实版本门或真实 schema 读取。
- **快照**：同时登记文件指纹与目录集合（含空目录与文件/目录类型），POSIX 相对路径，
  业务例基线一律取在 setup/open 之后、请求之前。新增 `exports/` 空目录、文件与目录
  类型互换均应可检出。
- **新写私有助手自证**：两份测试各自内含一个独立的「快照助手自证」describe（与业务例
  分列），实证助手能检出：新增空目录、新增文件、字节变化、文件/目录类型互换四类差异。
- **既有覆盖复用**：换版/复制 v2/未来版本拒绝（template-write-guard）、CLI/Studio
  export 的 v1 成功与 dist-missing/usage（export.test.ts 两份）通过六文件组合复跑，
  本片零重复新增同业务例。

## 3. 文件

仅新增（八文件增量，产品源码、既有测试/helpers/fixtures、旧矩阵、包/锁、ADR/冻结
契约/ARCHITECTURE、保护资产、registry 全部零改动）：

1. `tests/unit/skill-cli/export-version-boundary.test.ts` — CLI 两条格 + 快照助手自证。
2. `tests/unit/studio/server/export-template-version-boundary.test.ts` — Studio 四格 +
  既有 exports 保护对照 + 快照助手自证。
3. `docs/dev/w16-s7-p3-v2-export-template-boundary-plan.md` — 本计划。
4. `docs/dev/w16-s7-p3-v2-export-template-boundary-evidence.md` — 实测证据。
5. `docs/dev/w16-s7-p3-v2-export-template-boundary-handoff.md` — 交接。
6. `docs/records/2026-11-14-w16-s7-p3-v2-export-template-boundary-工作树手记.md` — 手记。

仅修改：

7. `docs/ROADMAP.md` — §2 追加一段、§4.5 S7 续一句；不重排历史、不勾 S7。
8. `docs/README.md` — 仅由 `node scripts/check-agent-docs.mjs --write-index` 官方脚本生成。

脚本、日志、快照、补丁、回执全部放仓外目录
`C:/Users/fzp/AppData/Local/Temp/w16-g04-export-template-boundary-20261114/`，旧件不覆盖。

## 4. 六格用例表（setup / 入口 / 首命中 / 信封 / 五轴 / 证据限制）

首命中与信封均为**静态预期**（按当前源码顺序推定，实跑后按实际观察落证据；若实测与
预期不符，以实测为准并在 evidence 勘误，不改产品）。源码依据：
`packages/skill-cli/src/commands/export.ts:37`（versionGate 先于 isProjectRoot/dist 检查/
输出占用检查，门前不创建任何输出）；`apps/studio/src/server/export.ts:56-58`
（mkdir `exports/` + 选名**先于** runExport 版本门）；`packages/project-io/src/project-file.ts`
（旧 `readProject`：found > 1 → Result ok:false + `project.schema_too_new`；坏 JSON 抛错）；
`apps/studio/src/server/template.ts:121-126`（listTemplates 旧读取 ok:false → schemaFailure）；
`apps/studio/src/server/http.ts:77`（sendEnvelope 默认 200）；`routes.ts:629-651`（export
同步直回、无 taskId）；`routes.ts:653-669`（templates 只读 GET）。

### 4.1 CLI（`tests/unit/skill-cli/export-version-boundary.test.ts`）

| 格 | 盘面 | setup | 入口与参数 | 静态预期 |
| --- | --- | --- | --- | --- |
| C1 | 合法 v2 | minimal 夹具 + 手摆 dist + git 基线；`writeProjectV2` + `readProjectDocument` 复核 kind=v2 | 真实 `main(['export','--root',root,'--out',<root>/boundary-export.zip])` | code 6；`{ok:false, errorKind:'version', exitCode:6, state:{found:2, supported:1}}`；`value` 缺省 |
| C2 | 未来版本 | 同 C1 前置，但外部把 v1 夹具 `project.json` 改 `schemaVersion: 3` | 同 C1 | code 6；`state:{found:3, supported:1}`；其余同 C1 |

五轴（两格同口径）：源文件轴（全树文件字节 + `project.json` 显式字节不变 + `readProjectDocument`
复核仍 v2）；产物轴（`--out` 指定路径不存在、全树无 zip、无新增目录——CLI 在版本门前
不创建输出）；Git 轴（git init 基线：HEAD/计数/status/index 四项不变，无新提交）；运行锁
轴（`.lock` 不出现）；痕迹轴（信封即全部机器输出，deps.stdout/stderr 捕获后与信封对账，
不额外声称）。

### 4.2 Studio（`tests/unit/studio/server/export-template-version-boundary.test.ts`）

| 格 | 盘面 | setup | 入口 | 静态预期 |
| --- | --- | --- | --- | --- |
| S1 | 合法 v2 导出 | typical 复制 + `writeProjectV2` + `readProjectDocument` 复核 + `/api/open` ok:true | `POST /api/export` body `{}` | HTTP **精确 200**（同步直回，非 202）；`{ok:false, errorKind:'version', state:{found:2, supported:1}}`；无 `taskId`/`value`；不走任务队列 |
| S2 | 未来版本导出 | typical 复制 + **先 open v1（ok:true）** + 外部改盘 `schemaVersion: 3` | 同 S1 | HTTP 200；`state:{found:3, supported:1}`；其余同 S1 |
| S3 | 合法 v2 模板列表 | 同 S1 的 v2 准备 + open | `GET /api/templates` | HTTP 200；`{ok:false, errorKind:'schema', issues: 非空数组}`——旧 `readProject` ok:false 的既有 schema 信封，**非 version 形态** |
| S4 | 未来版本模板列表 | 同 S2 时序（先 open v1 再外部改盘） | 同 S3 | HTTP 200；schema 信封同 S3 |
| S5 | 既有 exports 保护对照 | typical 复制 + open v1 + 外部预置 `exports/` 两文件（其一命中注入时钟的本地时间戳名 `site-<stamp>.zip`，迫使选名走 `-2` 探测）+ 外部改盘未来版本 | `POST /api/export` body `{}` | version 信封（同 S2）；两个预置文件字节原样、`exports/` 不新增条目、无 `-2` 文件落盘 |

五轴（S1/S2/S5 同口径；S3/S4 为纯只读路由）：

- 源文件轴：全树文件字节不变（S2/S4/S5 的 `project.json` 保持外部改盘后的原字节）。
- 产物目录轴：S1/S2/S5 的 `exports/` 目录**被创建**（mkdir 先于版本门的真实副作用）；
  S3/S4 无任何目录变化。
- zip 文件轴：`exports/` 为空（S1/S2）或恰为预置两文件（S5），全树无新增 zip。
- Git 轴：夹具无仓库，断言流程不创建 `.git`（来源事实：export 双路径均不产生 Git 记录）。
- 运行锁轴：`.lock` 不出现（export 不取锁）。
- 痕迹轴：S1 开 SSE 只读订阅，**有限窗口**（请求返回后 ~400ms）内无任务流事件——实测
  勘误：watcher 对本实例此前 `writeProjectV2` 原子写的去抖追踪会在窗口内发出
  `file.changed`（project.json），写先于订阅；除该 watcher 痕迹外零事件，只称有限窗口
  内观察，不声称无限序列；信封无 `taskId`。

证据限制：不声称 OS 退出码、不声称无限 SSE、不声称两次读取间竞态（open 与请求之间的
外部改盘是**明确的时序安排**，非竞态探针）、不冒称打开拒绝为业务路由证据（open 必须
ok:true 才算到达路由）。

## 5. 原子步骤

1. 保存 ROADMAP/README 真实前像（仓外），对照继承清单 SHA（已完成：ROADMAP
   533056 B / `cb6f92d2…`、README 74118 B / `df0fa0ee…`，一致）。
2. 写计划文档（本文件）。
3. 写 `tests/unit/skill-cli/export-version-boundary.test.ts`。
4. 写 `tests/unit/studio/server/export-template-version-boundary.test.ts`。
5. 串行验证（§6），首败只做记录归因，不顺手改产品。
6. 写 evidence / handoff / 工作树手记；更新 ROADMAP §2 一段与 §4.5 S7 一句。
7. `node scripts/check-agent-docs.mjs --write-index` 重生成 README；`pnpm docs:check`；
   `git diff --check`。
8. 封存八文件增量补丁（仓外），真树 `git apply --reverse --check`；仓外
   `core.autocrlf=false` 普通副本实际逆向恢复 1980 全视图并移除六新增，再正向恢复
   终态，逐 bytes/SHA 核 missing/different/extra 三表。

## 6. 实际命令

```bash
# Node 24 前置（Git Bash MSYS 形式）
export PATH="/e/software/develop/envs/nodejs-24.11.1:$PATH"
export CODEBUDDY_SAFE_DELETE_ENABLED=0
RUN="node /e/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js"

# 1. 两新增文件定向（verbose，另名保留日志与 EXIT）
node /e/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js \
  exec vitest run tests/unit/skill-cli/export-version-boundary.test.ts \
        tests/unit/studio/server/export-template-version-boundary.test.ts \
  --reporter=verbose

# 2. 六文件组合（新增两份 + 四份继承复跑）
#    export.test.ts（CLI/Studio v1 成功对照）、template.test.ts、template-write-guard.test.ts

# 3. scoped prettier（仅两份新测试）→ pnpm check（全量门禁）

# 4. node scripts/check-agent-docs.mjs --write-index → pnpm docs:check → git diff --check

# 5. 收尾复核：完整视图、八文件白名单、保护面、48 链接、HEAD、暂存区、计数对账
```

## 7. 自检清单

- [ ] 六格全部真实入口实跑（无产品模块 mock、无 OS 进程、无 usage 层冒充）。
- [ ] 合法 v2 均经真实 `writeProjectV2` + `readProjectDocument` 复核；Studio 未来版本均
      「先 open v1 再外部改盘」。
- [ ] 模板列表格信封为 schema 形态，不与 CLI version 形态混淆。
- [ ] Studio 导出格登记 `exports/` 空目录副作用（产物目录轴 ≠ zip 文件轴）。
- [ ] 既有 exports 文件保护对照到位，预置文件字节原样。
- [ ] 私有快照助手自证与业务例分列；空目录/类型变化可检出。
- [ ] 换版/复制拒绝零新增用例，由组合复跑继承。
- [ ] 五轴分列，全轴零写不笼统声称。
- [ ] 命令、EXIT、计数与基线（219 文件 3211 passed + 1 skipped + 本片新增）精确对账。

## 8. 提交切片（本轮不提交）

本片不执行任何 git 提交/合并/推送；切片仅为回滚封存的逻辑划分：

- 切片 1：两份新测试（行为证据主体）。
- 切片 2：本片三份 dev/records 文档 + ROADMAP 两处 + README 索引重生成（管理材料）。
- 回滚补丁按整片八文件增量封存（继承真前像为准），仓外另存逆向/正向恢复验证回执。

## 9. 验收清单（交主对话独立复验时逐项对账）

1. 开工核对回执（HEAD/分支/暂存/status -z -uall 字节/1980 清单/锁文件/保护树聚合/48 链接）。
2. 两新增文件 verbose 全绿；六文件组合全绿；`pnpm check` 全绿且计数精确对账。
3. evidence 六格实测与静态预期逐格对账；首败（若有）归因明确。
4. E09 产物轴勘误候选（如有）只落新证据，不改旧矩阵。
5. 八文件白名单外的仓内 diff 为零；保护面 693 文件聚合 SHA 不变；README 仅官方脚本生成。
6. 回滚：真树 reverse-check 通过 + 仓外副本往返三表全空。
