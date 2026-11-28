---
title: W16 S7 P3「G04 导出/模板版本边界回归」实测证据
summary: 两新增文件9例、六文件组合49例、全量221文件3220 passed加1 skipped；CLI/Studio导出与模板列表六格实测、exports空目录副作用坐实、两次首败归因保留、E09产物轴勘误候选
status: draft
date: 2026-11-14
sources:
  - docs/dev/w16-s7-p3-v2-export-template-boundary-plan.md
  - tests/unit/skill-cli/export-version-boundary.test.ts
  - tests/unit/studio/server/export-template-version-boundary.test.ts
---

# W16 S7 P3「G04 导出/模板版本边界回归」实测证据

## 1. 现场与开工核对（全部只读，EXIT 0）

| 核对项 | 结果 |
| --- | --- |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| 分支 | `feat/w16-s7-p3-v2-export-template-boundary` |
| 暂存区 | 0 项（`git diff --cached --name-only` 空） |
| status 原字节 | `git status --porcelain -z -uall`：64081 B、1220 项、SHA-256 `701f3715f83393c43b00ce63ca09e6380ae8fa3751c9b00168d0bd68388025f2`，与继承 `inherited-status.z` **逐字节一致**（`cmp` 通过） |
| 1980 文件清单 | 逐 bytes/SHA 全一致：missing 0 / different 0 / extra（tracked-not-in-manifest）0 |
| 锁文件 | `package.json`（2180 B）与 `pnpm-lock.yaml`（185812 B）SHA 与继承清单一致 |
| 四保护树 | 693 文件、6678906 B；聚合 SHA（相对 `apps/site-runtime` 路径码元排序拼接各文件 SHA hex 再 SHA256）= `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`，与交接包一致 |
| 协调锁 | 根目录无任何协调锁（0 命中） |
| 48 个 @psb 链接 | 16（`node_modules/.pnpm/node_modules/@psb/*`）+ 32（各包 `node_modules/@psb/*`）= 48，realpath 全部落本树（outside 0） |
| ROADMAP/README 前像 | 已存仓外：ROADMAP 533056 B / `cb6f92d2…`、README 74118 B / `df0fa0ee…`，与继承清单一致 |

口径勘误记录：`inherited-status.z` 不是压缩文件，是 `git status --porcelain -z -uall` 的
NUL 分隔输出（逐文件展开未跟踪项）；默认口径 `--porcelain -z` 会折叠未跟踪目录
（518 项 / 24222 B），首次抓取口径不符后已按继承口径重抓并逐字节比对通过。管理
bootstrap 记录的「statusEqualsInherited: true」与本实测一致。

## 2. 逐文件职责（恰八文件增量）

| 文件 | 职责 |
| --- | --- |
| `tests/unit/skill-cli/export-version-boundary.test.ts` | 新增：CLI 两格（合法 v2 / 未来版本 export，真实 `main`）+ 私有快照助手自证（1 例），共 3 例 |
| `tests/unit/studio/server/export-template-version-boundary.test.ts` | 新增：Studio 四格（合法 v2 / 未来版本 × `POST /api/export`、`GET /api/templates`）+ 既有 exports 保护对照 + 快照助手自证，共 6 例 |
| `docs/dev/w16-s7-p3-v2-export-template-boundary-plan.md` | 新增：本片计划（痕迹轴按实测勘误同步过一处） |
| `docs/dev/w16-s7-p3-v2-export-template-boundary-evidence.md` | 新增：本文 |
| `docs/dev/w16-s7-p3-v2-export-template-boundary-handoff.md` | 新增：交接 |
| `docs/records/2026-11-14-w16-s7-p3-v2-export-template-boundary-工作树手记.md` | 新增：手记 |
| `docs/ROADMAP.md` | 修改：§2 顶部一段 + §4.5 S7 续一句；历史零重排、S7 未勾选 |
| `docs/README.md` | 修改：仅 `node scripts/check-agent-docs.mjs --write-index` 官方脚本重生成 |

产品源码、既有测试/helpers/fixtures、旧矩阵、包/锁、ADR/冻结契约/ARCHITECTURE、
保护资产、registry：零改动。

## 3. 六格实测（静态预期 vs 实际观察）

两格 CLI + 四格 Studio 全部真实入口实跑，**零产品模块 mock**（真实 main / createStudioServer /
回环 HTTP / writeProjectV2 / readProjectDocument / 版本门 / 文件系统）。首命中与信封
实测与静态预期**全部一致，无推翻**；两处测试建模修正见 §6（不涉及产品行为差异）。

### 3.1 CLI（真实 `main`，仓内进程内观察）

| 格 | 盘面 | 首命中 | 实测信封 | 产物轴 | 其余轴 |
| --- | --- | --- | --- | --- | --- |
| C1 | 合法 v2（`writeProjectV2` + `readProjectDocument` 复核 kind=v2 + 手摆 dist + git 基线） | `versionGate`（`export.ts:37`，先于 isProjectRoot / dist / 输出占用检查） | code **6**；`{ok:false, errorKind:'version', exitCode:6, state:{found:2, supported:1}}`；`value` 缺省 | `--out` 路径不存在、全树无 zip、无新增目录 | 源文件/Git（四项）/锁轴零变化；stdout 仅信封 |
| C2 | 未来版本（v1 夹具外部改盘 schemaVersion=3） | 同门 | code **6**；`state:{found:3, supported:1}` | 同上 | 同上 |

证据限制如实标注：观察的是 `main` 返回值与 stdout 信封，**不声称 OS 退出码**；`dist/`
在场排除了「缺产物被拒」的混淆解释（dist 缺失的信封是 `precondition/dist-missing`，
与 version 不同形——既有 export.test.ts 已证）。

### 3.2 Studio（真实 `createStudioServer` + 回环 HTTP）

| 格 | 盘面 | 首命中 | 实测信封 | 产物目录轴 | zip 轴 | 其余轴 |
| --- | --- | --- | --- | --- | --- | --- |
| S1 | 合法 v2（writeProjectV2 + 复核 + open ok） | `exportSiteZip` 先 mkdir+选名，再进 CLI `runExport` 版本门 | HTTP **精确 200**（非 202）；`{ok:false, errorKind:'version', state:{found:2, supported:1}}`；无 `taskId`/`value` | **`exports/` 被创建**（mkdir 先于版本门的真实副作用） | 空目录、全树无 zip | 文件轴零变化；`.lock`/`.git` 不出现；有限窗口无任务流事件（见 §6 首败 2） |
| S2 | 未来版本（**先 open 可打开的 v1（ok:true）**，再外部改盘 schemaVersion=3） | 同门 | HTTP 200；`state:{found:3, supported:1}`；无 `taskId`/`value` | `exports/` 被创建 | 空目录、全树无 zip | 改坏盘面原字节保持；`.lock`/`.git` 不出现 |
| S3 | 合法 v2 GET `/api/templates`（同 S1 准备） | 旧 `readProject`（v1-only）`ok:false` → `schemaFailure`（`template.ts:121-126`） | HTTP 200；`{ok:false, errorKind:'schema', issues 非空}`——**非 version 形态** | 零变化（纯只读） | 无 | 全树文件+目录零变化；`.lock`/`.git` 不出现 |
| S4 | 未来版本 GET `/api/templates`（先 open v1 再外部改盘） | 同上 | HTTP 200；schema 信封同 S3 | 零变化 | 无 | 同 S3；改坏盘面原字节保持 |
| S5 | 既有产物保护对照（open v1 → 预置两 zip → 外部改盘未来版本 → export） | 同 S2 门 | HTTP 200；`state:{found:3, supported:1}` | `exports/` 保持恰两预置文件 | **两个预置 zip 字节原样**、无 `-2` 文件落盘 | 全树零追加；`.lock` 不出现 |

S5 细节：预置名其一为 `site-<注入时钟本地时间戳>.zip`（`stampOf` 与 `export.ts` 同式、
FIXED_NOW 恒定），迫使选名走 `-2` 探测——实测确认选名偏移发生在门前、被拒后无 `-2`
文件落盘、既有文件一字节未动（`exportSiteZip` 的失败清理只针对本次算出的不存在的
`outPath`，`rm(force)` 对不存在路径为无害空操作）。

### 3.3 既有覆盖分列（复跑继承，零重复新增）

| 覆盖面 | 承载文件 | 组合内用例数 | 结果 |
| --- | --- | --- | --- |
| 本片新增 | 两份新文件 | 3 + 6 = 9 | 全绿 |
| CLI `psb export` v1 成功 / usage / dist-missing / 只读旗标 | `tests/unit/skill-cli/export.test.ts` | 4 | 全绿 |
| Studio `POST /api/export` v1 成功（构建→导出、重名 -2）/ dist-missing / usage | `tests/unit/studio/server/export.test.ts` | 4 | 全绿 |
| 模板清单 / 换版 v1 面（含 GET templates 成功、no-op、未知 preset、usage 前置） | `tests/unit/studio/server/template.test.ts` | 8 | 全绿 |
| 模板换版/复制 v2/未来版本拒绝 + 锁三相 + 坏盘（W01/W02 验收面） | `tests/unit/studio/server/template-write-guard.test.ts` | 24 | 全绿 |
| 六文件组合合计 | — | **49** | 全绿（EXIT 0） |

## 4. 五轴实测汇总

- **源文件轴**：六格全部零变化（类型感知快照：文件字节 + 类型；`project.json` 显式
  字节断言 + v2 格 `readProjectDocument` 请求后复核仍 kind=v2）。
- **产物目录轴**：CLI 两格零目录新增；Studio 导出三格（S1/S2/S5）**`exports/` 目录轴
  有真实副作用**（S1/S2 新建空目录、S5 保持既有）；Studio 模板两格（S3/S4）零目录变化。
- **zip 文件轴**：六格全部零 zip 产出（S5 的既有两 zip 字节原样）。
- **Git 轴**：CLI 两格 git 基线四项（HEAD/计数/status/index）不变；Studio 夹具无仓库，
  实测流程不创建 `.git`（export 双路径均不产生 Git 记录的来源事实与实测一致）。
- **运行锁轴**：六格 `.lock` 均不出现（export 不取锁；模板 GET 亦无锁）。
- **痕迹轴**：CLI stdout 仅信封；Studio S1 有限窗口（~400ms）内**无任务流事件**——实测
  到 watcher 对先前 `writeProjectV2` 原子写的去抖 `file.changed`（project.json）（写先于
  订阅，见 §6 首败 2），除此之外零事件；只称有限窗口内观察，不声称无限序列。

## 5. 命令、EXIT 与计数

| 步骤 | 命令（Node 24 前置 / CODEBUDDY_SAFE_DELETE_ENABLED=0 / corepack pnpm 入口） | EXIT | 结果 |
| --- | --- | --- | --- |
| 1 首跑 | `pnpm exec vitest run <两新增文件> --reporter=verbose` | 1 | 2 failed / 7 passed（首败，见 §6；日志 `step1-two-new-files.log`） |
| 1 重跑一 | 同上（文件轴/目录轴断言分离修正） | 1 | 1 failed / 8 passed（首败 2，见 §6；日志 `step1-two-new-files-rerun.log`） |
| 1 终跑 | 同上（痕迹轴按实测收窄为「无任务流事件」） | **0** | **9 passed（2 文件）**（`step1-two-new-files-rerun2.log`） |
| 2 | 六文件组合 verbose | **0** | **49 passed（6 文件）**（`step2-six-files.log`；分文件计数 3/6/4/4/8/24） |
| 3a | `pnpm exec prettier --write <两新增测试>` | 0 | 两文件格式化（`step3-prettier.log`） |
| 3b | `pnpm check` | **0** | **221 文件 3220 passed + 1 skipped**；lint 3 条既有 warning（react-hooks 1 + react-refresh 2，与 G12 验收记录一致，非本片引入） |
| 4a | `node scripts/check-agent-docs.mjs --write-index` | 0 | README 官方脚本重生成（幂等复核于收尾） |
| 4b | `pnpm docs:check` | **0** | 10/10 规则 |
| 4c | `git diff --check` | **0** | 空白错误 0 |

计数对账：基线 219 文件 3211 passed + 1 skipped → 终态 221 文件 3220 passed + 1 skipped；
**+2 文件、+9 例**，恰为本片两份新增文件与其中 9 例，无既有用例增删。

## 6. 首败归因（两次，原始日志保留仓外不覆盖）

1. **首跑 2 failed**（`step1-two-new-files.log`）：Studio 两个导出格的
   `expectTreesEqual(treeBefore, treeAfter)` 失败，差异恰为新增目录条目 `exports`。
   归因：**测试建模修正，非产品行为差异**——文件快照 map 同时登记目录条目，而
   `exports/` 空目录是 mkdir 先于版本门的**预期**副作用，混进了「文件零变化」断言。
   修正：新增 `expectFilesEqual`（只比文件条目），目录轴由 `snapshotDirs` 显式断言
   （S1/S2 期望 `+exports`，S3/S4 期望零目录变化）。修正后重跑：信封/200/无 taskId/
   SSE 断言在首跑中即已通过，产品行为观察未变。
2. **重跑一 1 failed**（`step1-two-new-files-rerun.log`）：S1 的「有限窗口零事件」
   失败，窗口内实测到 `{type:'file.changed', path:'project.json'}`。归因：**产品真实
   痕迹**——watcher（watch.ts）对本实例此前 `writeProjectV2` 原子写的去抖追踪，写先于
   SSE 订阅、事件落在窗口内；导出请求本身不发任务流事件（信封无 taskId、无 task.*
   事件）。修正：痕迹轴断言收窄为「窗口内允许且只允许 watcher 的
   `file.changed`（project.json），不允许任何任务流事件」。计划文档痕迹轴表述同步勘误。

两次首败日志与终跑日志独立命名保留，未覆盖；两次修正都只动测试断言与文档表述，
未动产品源码。

## 7. 历史矩阵勘误候选（只落新证据，不改旧矩阵、不倒改历史）

- **E09 产物轴（候选）**：E09 行覆盖「`psb export` 与 `POST /api/export`」双入口，其
  `v2.writesArtifacts: false` 对 CLI 半边实测成立（版本门前零输出、零目录新增），但对
  Studio 半边**不完整**——实测 `exports/` 目录在版本拒绝前已被创建（`export.ts:56-58`
  mkdir + 选名先于 `runExport`）。候选勘误：`v2.writesArtifacts` 应按半边分列——CLI
  `false`；Studio「目录轴 true（`exports/` 空目录）/ zip 文件轴 false」。zip 文件轴、
  Git 轴、源文件轴的 `false` 实测全部成立，`versionGate 把 v2 判为过高 → version 错误`
  的行为描述实测成立。旧矩阵未改一字。
- **E15**：`readProject 对 v2 返回 schema_too_new → 统一 schema invalid；列表与换版
  不可用`——GET /api/templates 实测成立（schema 信封）；换版半边由 template-write-guard
  已验收在册，本片未重复。
- **G04 原登记**「没有拒绝路径的测试」：本片补齐导出与模板列表半边；换版/复制半边
  由 template-write-guard 在册。G04 是否整体收口由主对话裁决，本片不代裁。

## 8. 保护面与边界

- 四保护树 693 文件 / 6678906 B / 聚合 `e63840ce…`：开工实测一致；本片零改动
  （收尾复核见手记）。
- 八文件白名单外的仓内改动：零（`git status` 对账见收尾）。
- 未运行 E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资源生成 / 真实项目导出或发布 /
  外网任务；未提交 / 合并 / 推送；未创建树 / 分支 / 聊天 / 子代理 / 协调锁。
- 未模拟 OS 级读盘故障；未实测两次读取间竞态（「先 open v1 再外部改盘」是明确时序
  安排，不是竞态探针）；未声称 OS 退出码、无限 SSE、在途持锁。
- 观察为**现状特征**：首次全绿即现状保护，未为制造红绿修改真树产品；本轮未做变异
  自证（不强制），测试断言的精确性由两次首败的实测差异佐证。

## 9. 回滚方式

见 handoff §4 与工作树手记 §5：八文件增量补丁以继承真前像为准封存仓外；真树仅
`git apply --reverse --check`；仓外 `core.autocrlf=false` 普通副本实际逆向恢复 1980
全视图并移除六新增，再正向恢复终态，逐 bytes/SHA 核 missing/different/extra 三表。
封存后零仓内编辑；确需改动另名重封重验，保留首败与旧件。
