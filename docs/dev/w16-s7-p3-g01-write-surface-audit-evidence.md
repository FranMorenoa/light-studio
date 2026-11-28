---
title: W16 S7 P3「G01 全入口写面事实复核」证据说明
summary: 开工核验实录、代码审计方法与逐面证据层级、新发现 W01-W04 与 P-A 的依据链、命令与退出码、事实与推断边界
status: draft
date: 2026-11-10
---

# W16 S7 P3「G01 全入口写面事实复核」证据说明

## 1. 证据层级口径

- `doc-policy`：ADR/冻结规格文字，不自动证明实现符合。
- `code-observed`：本轮在当前树（HEAD `ef29e08` + 1168 项继承未提交视图）逐行
  观察代码，引用精确到文件:行号。
- `test-evidenced`：仓内用例**存在**（逐行读过断言形态）；**不等于本轮运行通过**。
- `runtime-observed`：本轮实际运行的命令与退出码（仅文档门禁与仓外核验脚本）。
- `inference`：静态推断（本片全部 unknown 项归此层，见矩阵 `unknowns`）。

本轮（含 R1～R6 返修轮）**未实跑任何专项写面的产品 HTTP/CLI 探针**；行为判定
来自当前树代码逐行观察与仓内用例存在性。`pnpm check` 既有单测**已在新树实跑**
（交付轮与返修轮均 EXIT 0，212 文件 3099 passed + 1 skipped）；上游 8 份防护
切片的主对话独立验收含真实实跑；本树与验收快照逐字节一致（交付轮 1935 文件、
返修基线 1940 文件，均零漂移，见 §2）。代码观察、仓内用例存在、本轮
pnpm check 运行三类证据分开记录。

## 2. 开工核验实录（runtime-observed；R1～R6 返修轮已重验并追加于文末）

### 2.a 交付轮（2026-11-10 上午，基线 1935 文件）

| 项 | 结果 | 判据 |
| --- | --- | --- |
| 工作树路径 | `E:/project/code/Photography/w16-s7-p3-g01-write-surface-audit` | `git rev-parse --show-toplevel` |
| 分支 | `feat/w16-s7-p3-g01-write-surface-audit` | `git branch --show-current` |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0` | `git rev-parse HEAD`，与执行令一致 |
| status 原字节 | 60,995 B，SHA-256 `02df5d3e0a8fb62ddd1f7c9d1ff0b6c218d52ed1cbcf869fd6bcaca1019c1751` | `git status --porcelain=v1 -z -uall` 重定向后 `sha256sum`；与仓外 `accepted-source-status.z` / `target-inherited-status.z` **三份同哈希**（原字节比较，非显示文本） |
| 1168 项构成 | 126 modified + 1042 untracked | 仓外清单 `status` 字段与 status.z 解析一致 |
| 1935 文件逐项核验 | missing 0 / mismatch 0 / extra 仅 `.git`（worktree 指向文件，非内容漂移） | 仓外脚本 `verify-tree.py` 逐文件 size + SHA-256 对照 `accepted-source-manifest.json` 的 `completeView` |
| 保护面 | 693 文件 / 6,678,906 B / 聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` | 仓外脚本 `verify-protection.py`：按相对路径**原始字符串排序**（非 localeCompare），SHA-256 十六进制串接再 SHA-256 |
| black-gold family.json | SHA `cc5d0e81…`；quarantined 0 / unknown 0 / blocks 0 / compositions 0 / fonts 0 | 同脚本 + `family.json` 解析 |
| package.json / pnpm-lock.yaml | `930155f1…` / `b0433ec6…` | 同脚本 |
| 两份历史矩阵 | compatibility `02981946…` / provenance `db49cb6f…`（文件名实为 `w16-s7-p4-provenance-audit-matrix.json`） | 同脚本；两文件本轮零改动 |
| apps/studio/src/server/content.ts | `7ab5da3c…`（本片零改动） | 同脚本 |
| 根部开发协调锁 | 不存在（未创建/等待/续期/释放任何 `.lock`/keeper/heartbeat，未触碰其他树锁） | 根目录列举 |
| ROADMAP/README 前像 | 已复制仓外 `…g01-audit-work-20261110/preimages/`；ROADMAP `e74775db…`（508,498 B）、README `56a549b4…`（64,853 B） | `cp` + `sha256sum` |

## 3. 审计方法实录（code-observed 的来源）

1. **路由层**：通读 `apps/studio/src/server/routes.ts` 全 1092 行。路由形态为
   「正则匹配 + switch 整段 + method 门（`respondRead` GET-only /
   `respondWrite` POST+JSON）」，共 40 条 studio-http **逻辑条目**（/api/save 拆四 kind 等逻辑分支）；按 method+path 去重的**物理端点为 37 = 22 POST + 15 GET**，唯一 URL 模式 36（/api/compositions GET/POST 合一）。
   鉴权门 `checkAuth`（routes.ts:102-106）覆盖全部 `/api/*`；静态面
   `serveUiRequest` 只读。
2. **服务层写点穷举**：对 `apps/studio/src/server/*.ts` 全量检索
   `writeProject/writeProjectV2/writeTextAtomic/writeFrontMatter/writeComposition/
   move*ToTrash/set*Withdrawn/mkdir/mkdtemp/cp(/rename(/writeFile`，逐调用点
   回溯到入口。结果：state.ts（save 四门 + 导航镜像 :1216）、content.ts
   （九门 + :1809-1810 writeProjectDocument 助手）、import.ts（一门 +
   :331/:538/:549/:567/:591 门后写点）、template.ts（:197/:284/:285/:307/:376
   **无门写点**）、compositions.ts（:146，v2 门内）、export.ts（:58 产物目录）、
   auth.ts（:29-31 运行痕迹）、media.ts（OS tmpdir）。
3. **CLI（R3 返修后口径）**：以 `packages/skill-cli/src/program.ts` 的
   `writes/takesLock` 规范表与 `args.ts` 的命令/动作枚举 + `main.ts` 分派为
   注册真源；逐命令、逐动作、逐写子分支核对版本门、锁、写盘与
   `commitChanges`。content 8 动作（list/show 只读，写 6）；link set 四
   mode（work :124/:130、collection :193/:199、nav :272/:277、page
   :412/:420）；work/collection delete 共用 `runTrashCommand`
   （content.ts:500-545，门 :520、提交 :545）；hide/restore 三实体分支
   （:809-814 写分派、:818-821 路径、:822-828 Git）；list/show 的
   `readGate`（:115-126，调用点 :143/:241）→ `versionGate`
   （project.ts:372-381，supported=1）→ 合法 v2 先收 version 失败。
   build 按 `isBlockProject` 分派（build.ts:65）：合法 v2 走
   `runBlockBuild`（block-build.ts:308-314，block-artifacts 用途
   supported=2）；publish 无 block 分支（v2 锁前 versionGate 拒）。
4. **桌面**：`apps/desktop/src/*` 检索 `/api/` 与写调用——壳只 spawn、校验
   拖拽路径（services.ts:341-371）、轮询读 `.studio/session.json`
   （services.ts:61-68）；零项目写。项目根校验不区分版本
   （services.ts:93-110，历史 E02 fact）。
5. **库面**：`packages/project-io/src/index.ts` 导出清单逐项归类；
   `SUPPORTED_SCHEMA_VERSION = 1`（project.ts:12）；trash.ts /
   withdrawn.ts 库内写路径逐个确认是否读 project.json（work/collection
   删除与三实体撤下均不读；page 删除读，形状不合法不动，trash.ts:589-606）。
6. **界面挂载关系**：`TemplateSwapCard` 全仓检索仅文件内自引用（无路由挂载）；
   `BlocksStyleCard` 挂载于 SettingsPage.tsx:137；`PagesPage.tsx:193` 撤下/
   取回走 `savePage {withdrawn}` → `POST /api/save kind=page`（随门收口）。
7. **历史映射重核（R5）**：逐行读原 24 行的 entry/chain 字段恢复原语义
   （E01=open/state、E02=check/build+桌面项目选择、E03=project.json 读取），
   映射按 precise/adjacent 分列；双向一致性由仓外完整性脚本机器校验。

## 4. 核心发现与依据链

### W01 · POST /api/template（换版式）在 v1 写 project.json

- 链：routes.ts:747-773 → `swapTemplate` template.ts:123。
- v1：`readProject` 成功（:137）→ 兼容预检 → 锁内重读（:180）→
  `ProjectSchema.safeParse` → **`writeProject(root, parsed.data)`（:197）**，
  只改 `site.preset` 键；幂等 no-op（:150-153）。
- v2：`readProject` schema_too_new → schema 失败（:137-142、:180-184）。
- 无任何版本门；`readProject` 本身不是版本门（它对 v1 放行）。
- 历史对照：原 E15 行已记 v1 `writesSource: true`，但 `gaps` 只挂 G04；
  未升入 G01 引用清单——属历史映射遗漏，不是本轮新行为。
- 用例存在：`tests/unit/studio/server/template.test.ts:164-169`（v1 夹具换版
  成功断言）——`test-evidenced`；若加门会红（`inference`，未实跑）。
- 界面：`TemplateSwapCard` 未挂载；HTTP 面按 studio-http.md §3 契约存在。

### W02 · POST /api/templates/duplicate 在 v1 写 templates/ 源文件树

- 链：routes.ts:713-746 → `duplicateTemplate` template.ts:225。
- v1：`readProject` 成功（:243）→ 锁内 `mkdir templates/`（:284）+
  `mkdtemp .duplicate-*`（:285）→ 整目录 `cp` → `rewriteTemplateId`
  （writeFile :376）→ `rename` 落地 `templates/<to>/`（:307）→
  `onFilesWritten`；失败路径清理临时目录。
- v2：同 W01 拒绝路径（:243-248）。
- 原 E15 行 entry 字段只列「GET /api/templates 与 POST /api/template」，
  复制端点未单列——新条目理由在矩阵 S33 `whyNotInOriginal24`。
- 用例存在：template.test.ts:207-238（v1 夹具复制成功）。

### W03 · CLI content 写动作族（6 动作 / 11 写子分支）在 v1 写源文件 + Git（R2/R3 返修后口径）

- 注册真源：program.ts:97-106（`writes: !CONTENT_READ_ACTIONS.has(action)`）；
  content 共 8 动作，list/show 只读，写动作 6 个：work create/delete、
  collection create/delete、hide、restore。加 link set 共 **7** 个 CLI 写
  动作（不是 content 7 + link 1 = 8）。
- 政策归属（R2）：v1 只读已定（D-227 / data-model §11.3-5；
  skill-commands.md:483 **前半**「未升级项目仍按 v1 只读兼容」即只读政策，
  后半 check/build 点名不构成 content/link 豁免）→ **doc-policy 层已定**；
  当前 CLI 仍允许 v1 源文件写入 → **code-observed 层为实现偏差**。
  豁免（若未来需要）只能通过新 ADR 修订只读政策，不是并列合法解释。
- 版本门：`versionGate`（project.ts:372-381）只拒 `schemaVersion > 1`——
  v1 全放行；合法 v2 与未来版本拒绝（version 错误，退出码 6）。
- 逐动作写点（R3 补全）：work create :310 门 → :376-378 写 → :393 Git
  （single/series 同一路径）；work delete 与 collection delete 共用
  `runTrashCommand`（:500-545，v2 block 引用检查 :507-519 → 门 :520 →
  锁内回收区移动 → Git :545）；collection create :655 门 → :710 写 →
  :715 Git；hide/restore 共用 `runHideOrRestore`（:754-829）：门 :764 →
  三实体分支 :809-814 → 写路径 :818-821（work → content/works/<id>.md、
  collection → content/collections.json、page → content/pages/<id>.md）→
  Git :822-828；page 实体含首页不可撤下的锁前 usage（:772-799）。
- 历史对照：原 E17 行已记 v1 `writesSource: true`，`gaps` 只挂 G03。
- 用例存在：`tests/unit/skill-cli/content-commands.test.ts`。

### W04 · psb link set 四 mode 在 v1 写源文件 + Git（R3 返修后口径）

- **前版「只写导航」为事实错误**。四 mode（link.ts:69-77 分派）：
  work → collections.json（写 :124、Git :130）；collection →
  collections.json（写 :193、Git :199）；nav → project.json 导航
  （v1-only readProject :241 → writeProject :272、Git :277）；page →
  content/pages/<pageId>.md（writeTextAtomic :412、Git :420）。
- 整命令一把锁（link.ts:60-80）；`loadLayers` 内 versionGate
  （project.ts:391）对 v2/未来版本拒绝，四分支不执行；nav 的
  readProject 是第二层 v1-only 约束。
- 政策归属同 W03（doc-policy 已定 + code-observed 实现偏差）。

### P-A · v1 发布（POST /api/publish 与 psb publish）

- 事实：v1 发布受支持（历史 E08「大量单测」；当前链 S27/C05 未改）；
  源文件写入轴为零；产物轴写 `dist/` + `publish-record.json`（随产物落
  dist，build-output.md §10）；CLI Git 轴默认开。
- 政策界面：`ADR-0078` §2-3 与 data-model §11.3-6 禁止「把未升级 v1 的
  发布实现为默认行为」；当前发布是显式动作但 Studio 界面一键可达——
  「一键可达是否算默认行为」归 P3 发布分派政策（ROADMAP 既有归属），
  本片只落事实，不裁决。

### 已受门保护的 14 面（复核确认，非重复验收）

S08-S13（六路：work/collection delete、page delete/duplicate/structure/address）、
S21-S24（save 四 kind）、S37（import apply）、S38（建作品）、**S39（建页）**、
S40（建合集）。逐门行号见矩阵各条目 `chain`；`contentWriteVersionGate` 定义于
content.ts:1826-1840，九个调用点 :427/:600/:657/:742/:804/:990/:1326/:1575/:1722；
`v2WriteGateFailure` 定义于 state.ts:680-694，调用点 :721（work）/ :777（page）/
:807（collection）；applyProjectPatch 内联门 state.ts:624-626；
`importWriteGate` 定义于 import.ts:374-390，调用点 :234。
对应**8 份**防护实现的主对话独立验收记录（page-version、project、
work-collection-write、page-save、page-lifecycle、import、delete、create）；
只读盘点是事实审计，不计入防护实现。

### 拒绝层顺序（R4 返修后口径）

Studio 已设门写面与 CLI content/link 写面都遵守同一顺序事实：
**先锁，后门**。Studio 这些入口先 `withWriteLock`（save 在锁外另有一次只为
选用途的读；页面族经 pageWriteOptions 按项目版本选用途）——真实 v2 在锁层被
拒（默认用途 supported=1，lock.ts:266-269），锁内版本门**不执行**；v1 锁放行
后才轮到门拒。CLI content/link 的 versionGate 在锁**前**（或 loadLayers 链内），
合法 v2 同样先收 version 失败。已收口面的「门」语义只对 v1 生效；
模板两写面（S33/S34）无门且 readProject 在锁外把合法 v2 一并拒掉。

## 5. 命令实录（runtime-observed）

本轮在仓外独立目录（`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-g01-audit-work-20261110/`）
运行：

| 命令 | 结果 |
| --- | --- |
| `git rev-parse --show-toplevel` / `git branch --show-current` / `git rev-parse HEAD` | 与执行令一致 |
| `git status --porcelain=v1 -z -uall > current-status.z` + `sha256sum` | EXIT 0，三份基线同哈希 |
| `python -I verify-tree.py` | 1935/1935 一致；extra 仅 `.git`（worktree 机制文件） |
| `python -I verify-protection.py` | EXIT 0，全锚点一致（首次运行因锚点相对路径笔误失败两次，修正脚本后通过；失败输出保留仓外） |
| `python -I -X utf8 verify-matrix.py` | 首轮 EXIT 1 抓出 6 处计数/字段问题（coverageSummary 手数错误、R02/L01/L02/LG01 缺 v1/v2 行为字段），修正矩阵后 EXIT 0（ok:true，65 条） |

仓库内验证命令（`pnpm docs:check`、`git diff --check`、`pnpm check`）的
实录在 evidence §7（验证批，文档定稿后执行并回填）；`pnpm check` 需先
`pnpm install --frozen-lockfile`，装前后 package.json/pnpm-lock.yaml
原字节与摘要一致性见 §7。

## 6. 事实与推断边界

- 全部行为判定为**当前树代码观察**；无专项写面探针实跑（U01）；pnpm check
  既有单测已实跑，与代码观察分开记录。
- 「加门会红」为静态推断（U02）；测试只引用存在性。
- S07/S19 读链版本交互已按共享容错 loader 真链核实（H1，域函数探针实跑）：
  合法 v2/未来版本在 loader 版本门返回 version 失败，坏 JSON 抛 → internal。
  U03 已消除。CLI 写分支已按 R3 全部展开，不存在「未展开」项。
- 锁内位置来自调用链阅读，不等于竞态实跑；counts/字节观察不等于直接观察
  newId/通知；受控锁/loader 算法不等于真实 HTTP 或真实 v2 写权限开放。
- 创建返修新增 24 条中的 R1 没有旧实现红线；本片不改写历史 13f/10p → 23p 的
  任何验收计数；历史首败与旧计数保留原时点。
- 仓内用例存在 ≠ 本轮通过；doc-policy ≠ 实现符合；门禁通过 ≠ 事实审计验收。

## 7. 验证批实录

### 7.a 交付轮（2026-11-10，基线 1935 文件）

本树实装依赖后**实跑**（非冒称源树结果）：

| 步骤 | 命令 | 结果 |
| --- | --- | --- |
| 安装前锚点 | `sha256sum package.json pnpm-lock.yaml` | `930155f1…` / `b0433ec6…`（与保护指纹一致） |
| 安装 | `pnpm install --frozen-lockfile` | EXIT 0（pnpm 12.14.0，5.6s；TypeScript 6.0.3 / typescript-eslint 8.71.2 / vitest 5.0.5） |
| 安装后锚点 | 同上再取并 diff | **与安装前逐字节一致**（零新增依赖、lockfile 零变化） |
| 文档门禁 | `pnpm docs:check` | EXIT 0（10 规则全过，含 `--write-index` 后一致性） |
| 差异检查 | `git diff --check` | EXIT 0（0 输出） |
| 完整门禁（首轮） | `pnpm check` | **EXIT 1——首败为 prettier 格式**：`docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json`（本轮新文档，非产品代码）；首败日志另名保留仓外 `pnpm-check-first-failure.log` |
| 格式修复 | `pnpm exec prettier --write <矩阵文件>` | 仅该文件重排；修复后矩阵完整性核验脚本复跑 EXIT 0（65 条/ID 唯一/计数一致） |
| 完整门禁（复跑） | `pnpm check` | **EXIT 0：212 文件、3099 passed + 1 skipped（3,100）**——新树实跑，与验收源树计数一致；产品测试零改动 |
| 保护面抽查 | content.ts SHA | `7ab5da3c…`（本片零改动复核） |

ROADMAP/README 交付轮增量（相对开工前像，非 HEAD）：ROADMAP 恰 2 处 hunk
（§2 插入一段、§4.5 S7 行尾追加一句）；README 纯新增 0 删除（`--write-index`
机械重生成，收录 296 篇）。首败事实如实记录：完整门禁首轮非绿，原因与修复
如上，最终绿以复跑为准。

### 7.b R1～R6 返修轮（2026-11-10，基线 1940 文件）

返修基线核验：路径/分支/HEAD 一致；status 原字节 SHA `e8d29a73…` 与验收
快照一致；1940 文件逐项 bytes/SHA 零漂移（仓外脚本 `verify-snapshot.py`）。
7 个允许修改文件前像已备份仓外并记 SHA（README `63c78f05…`、ROADMAP
`6d88f0ba…`、evidence `f4eb70c7…`、handoff `ecc3b560…`、matrix `4d0ac334…`、
plan `bbf1f6ba…`、手记 `d1d660e4…`）。### 7.c R1～R6 返修轮验证批（最终，runtime-observed）

> 本节记录 2026-11-10 R1～R6 轮；2026-11-11 F1～F6 轮见 §7.d。历史计数（40
> 逻辑/37 物理/13=3+7+3/21→22 档案的纠错轨迹）保留原时点不改写。

| 步骤 | 命令 | 结果 |
| --- | --- | --- |
| 矩阵完整性核验 | 仓外 `verify-matrix-r16.py`（字段/variants/五轴 profiles/分类统计自动对账/双向映射/beyondOriginalRows/CLI 注册表事实） | 首轮抓出 C16/C17/C12/C14/C18 缺顶层 chain、8 条 chain 缺行号、13 条矩阵外条目未登记理由——逐项修复后 **EXIT 0（ok:true，65 条、15 写子分支、gated 14 / implementation-gap 9 = 模板 2 + CLI 7）** |
| 格式化 | `pnpm exec prettier --write`（6 个交付文档） | 完成后矩阵完整性脚本复跑 EXIT 0 |
| 索引重生成 | `node scripts/check-agent-docs.mjs --write-index` | EXIT 0 |
| 文档门禁 | `pnpm docs:check` | EXIT 0（10 规则全绿） |
| 差异检查 | `git diff --check` | EXIT 0（0 输出） |
| 完整门禁 | `pnpm check` | **EXIT 0：212 文件、3099 passed + 1 skipped（3,100）**——本轮首跑即绿（无新首败；交付轮首败记录保留于 §7.a，不改写） |
| 锚点 | package.json / pnpm-lock.yaml / content.ts / 两历史矩阵 | 均与基线一致（零依赖变化、content.ts `7ab5da3c…` 零改动） |

统计口径最终值（脚本自动对账通过）：CLI 命令 9 / 动作 13（session 4 +
content 8 + link 1）/ **只读动作 3**（content list/show + session status）/ **源写动作 7**（content 6 + link set 1）+ **运行锁写动作 3**（session begin/end/force-unlock）），
**写子分支 15**（content 11 + link 4）；implementation-gap 9 = 模板 2 +
CLI 7；gated 14（含 S39 建页）；防护验收记录 8 份。


### 7.d F1～F6 返修轮验证批（2026-11-11，最终，runtime-observed）

| 步骤 | 结果 |
| --- | --- |
| 返修基线 | 路径/分支/HEAD 一致；status 原字节 `e8d29a73…` 与验收快照一致；1940 文件逐项 bytes/SHA 零漂移；7 文件前像备份仓外（`…g01-f16-repair-20261111/preimages/`） |
| 代码追证 | readProject/readProjectDocument 抛错语义（project-file.ts:71-94/:100-143）、HTTP internal 捕获（index.ts:89-96）、锁外预读链（state.ts:428、content.ts:1792-1800 调用点 :788/:974/:1309/:1558/:1706）、CLI 逐动作叶子（loadLayers project.ts:396-414、link.ts:49-52 锁前门、isBlockProject block-source.ts:31-37 短路、session.ts:79/:156 直读、main.ts:209-212 catch、check.ts:112-228+346-358、build.ts:140-144、publish.ts:276-279）、导出双路径（CLI export.ts:37/:55-58；Studio export.ts:55-67 mkdir 先于门）全部按调用链落实 |
| 矩阵修正 | profiles 21→**22**（PF-STUDIO-GATED 拆为 GATED-DEFAULT/GATED-PURPOSED，新增 PF-CLI-EXPORT）；S22 schema 优先级分层；S08-S09/S37-S40 归 GATED-DEFAULT；坏 JSON 各层信封逐条改写 |
| 新校验器 | 仓外 `verify-matrix-f16.py`：读 args.ts/program.ts/routes.ts 真源派生 9 命令/13 动作=3 读+7 源写+3 锁写、37=22+15 物理、36 URL 模式、40 逻辑、22 profiles 并与矩阵对账——**EXIT 0**；负向探针 4/4（错计数/缺轴/坏映射引用/缺 variant **字段**）均非零退出，干净对照通过——字段级覆盖；整项缺失由 H3 新增探针覆盖（见 §7.e） |
| 旧脚本缺陷 | verify-matrix-r16.py 的 registry_facts 为常量比较（F6 属实）；其五轴/结构/映射检查仍有效，已由新校验器整体取代并另名保留 |
| 格式化 + 索引 + 门禁 | prettier 6 文件完成；`--write-index` EXIT 0；`pnpm docs:check` EXIT 0；`git diff --check` EXIT 0 |
| 完整门禁 | `pnpm check` **EXIT 0：212 文件、3099 passed + 1 skipped**（首跑即绿，无新首败） |
| 统计终值 | Studio：40 逻辑条目 / 物理 37=22 POST+15 GET / URL 模式 36；CLI：9 命令 / 13 动作 = 3 读 + 7 源写 + 3 运行锁写；profiles 22；写子分支 15 |

**矩阵关键事实修正（F1～F4 摘要）**：坏 JSON/unreadable/非法 schema 在
readProject/readProjectDocument 是**抛 ProjectFileError**（Result not-ok 只对应
版本过高）——save 与页面生命周期的锁外预读先抛（internal/stage=http，未取锁
未进门）、模板锁外 readProject 同抛（schema 失败信封只承接 v2/未来版本）、
open/state 同抛；CLI work create/link set 锁内 loadLayers 抛 → main internal
无写盘，session begin/status 直读抛 → internal，而 work/collection delete
（isBlockProject 短路 false）、collection create（只读 collections.json）、
hide/restore（不读 project.json）在坏盘面下仍会写——逐动作分列不再全族套同
结论；C18 v2/future 实际命中锁前 versionGate；PF-STUDIO-GATED 按用途拆分
（GATED-DEFAULT：合法 v2 锁层拒；GATED-PURPOSED：合法 v2 放行写）；S22 合法
v1 页 + layout 先被 PageV2Schema.strict 拒（schema 层），非版本门；导出双
路径均为版本门控，Studio 的 exports/ 目录创建先于版本拒绝。


### 7.e H1～H3 返修轮验证批（2026-11-11 第二次，最终，runtime-observed）

| 步骤 | 结果 |
| --- | --- |
| 返修基线 | status 原字节 `e8d29a73…` 一致；1940 文件零漂移；7 前像备份 `…g01-h13-repair-20261111/preimages/` |
| H1 矩阵修正 | S07/S19 v2/future/bad 与 chain 按 loader 真链改写（routes.ts:236-253/:540-558 → content.ts:267-282/:341-352 → project.ts:456-483 → :372-380 → index.ts:89-96）；U03 消除；分类仍为只读全轴零写 |
| H2 矩阵修正 | C07 拆三层（默认成功陈述 exit 0 / 显式可写断言 readonly 失败 exit 3 / 坏 JSON internal）；PF-SESSION futureVersion 拆 begin/status 两支；begin 口径不动 |
| H3 新校验器 | `verify-h13.py`：预期写子分支集合全部由真源推导（HIDE_KINDS ×2 动作、link.ts 分派 mode ×4、content.ts 建作品 single/series 字面量 ×2、单分支动作 ×3），与矩阵逐集合对齐（数量+关键字，防删一补一假）；`cliWriteSubBranches` 从集合派生对账——EXIT 0（15 子分支） |
| 负向探针 | **5 项负向全部非零退出**：错计数 / 缺轴 / 坏映射引用 / 缺 variant 字段（字段级）/ **缺整项 variant（删 C18-V4）**；干净对照 EXIT 0。主对话的整项缺失探针结论（旧脚本 EXIT 0）由新校验器复现并修复 |
| 过强表述撤回 | 「原 4/4 足以证明缺 variant」撤回——4 项仅覆盖字段级缺失；整项缺失由本轮新增探针覆盖 |
| 格式化 + 索引 + 门禁 | prettier 完成；`--write-index` EXIT 0；`pnpm docs:check` EXIT 0；`git diff --check` EXIT 0 |
| 完整门禁 | `pnpm check` EXIT 0（212 文件、3099 passed + 1 skipped） |
| 回滚 | 两套新补丁另名封存（rollback-E-h13 / rollback-D-v3），真树逆向预检 EXIT 0、仓外双向逐字节验证通过（见仓外回执 rollback-receipt-h13.json）；旧 C/D 补丁保留 |
