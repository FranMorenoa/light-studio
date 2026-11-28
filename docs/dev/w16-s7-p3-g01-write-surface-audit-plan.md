---
title: W16 S7 P3「G01 全入口写面事实复核」审计计划
summary: 从路由注册、服务层写点、CLI 命令面、桌面调用链与库导出反向穷举 v1/v2 写面；映射已验收子片、独立编号新发现；只写文档不改产品
status: draft
date: 2026-11-10
---

# W16 S7 P3「G01 全入口写面事实复核」审计计划

## 1. 目标与依据

用**当前树**的代码与既定政策（`ADR-0078` / D-227、`data-model.md` §11.3、
`docs/specs/README.md` §3/§4 字段归属）重新审计盘点矩阵缺口 G01
（「v1 项目仍有多个可写入口，未被版本门拦截」）是否仍有未覆盖写面，给主对话
一个可复核的「G01 候选可收口 / 仍不可收口」结论候选与后续最小切片建议。

边界（继承执行令）：

- 只写文档；不实现新门、不开放真实 v2 权限、不改 loader/schema/锁用途/原子写/
  事务/回收区、不删 legacy、不裁 Q03 / G09/Q08 / Q01 兼容窗口与退场。
- 既有 v1 只读方向不重裁；显式升级/恢复按既有契约分类。
- 构建产物、Git 副作用、运行锁、源文件写入分开记录；不把自己的例外假设当政策。
- 关闭权在主对话；本片不自行验收、不宣布 G01/S7/W16 完成或生产放行。

权威只读锚点：

- `AGENTS.md`（红线、命令面）
- `docs/ROADMAP.md` §2/§4.5（九个已验收防护子片的准确范围）
- `docs/specs/README.md` §3/§4（依赖图与字段归属）
- `docs/adr/0078-w16-s7-p3-p4-conservative-policy.md`（D-227/D-228）
- `docs/specs/data-model.md` §11.3（只读/显式升级/退场门槛）
- `docs/dev/w16-s7-p3-compatibility-matrix.json`（历史快照，**只读不改**：
  SHA-256 `02981946f4c7acec2ad5c73284f722567beb4616e3e6ffbbf066de0f45d2d52b`）

## 2. 方法：反向穷举，不沿旧行勾选

1. **路由层反向检索**：通读 `apps/studio/src/server/routes.ts`（1092 行），
   枚举全部 method+URL（含正则路由与 switch 整段路由），逐一标注读/写。
2. **服务层写点反向穷举**：对 `apps/studio/src/server/*.ts` 全量检索
   `writeProject/writeProjectV2/writeTextAtomic/writeFrontMatter/writeComposition/
   move*ToTrash/set*Withdrawn/mkdir/mkdtemp/cp/rename/writeFile`，把每个磁盘写
   调用点回溯到路由或启动链，确认前置门。
3. **CLI 命令面**：以 `packages/skill-cli/src/program.ts` 的 `writes/takesLock`
   规范表与 `args.ts` 的 `COMMAND_NAMES/SESSION_ACTIONS/CONTENT_ACTIONS/
   LINK_ACTIONS` 为准，逐命令核对版本门（`versionGate`，supported=1）与写盘链。
4. **桌面调用链**：`apps/desktop/src/*` 检索项目写面（预期无：spawn + 路径校验）。
5. **库导出面**：`packages/project-io/src/index.ts` 写入类导出清单；确认产品
   入口之外无调用方。
6. **历史映射**：24 个 E01～E24 逐项映射到新矩阵条目；旧文件不改、旧结论/旧
   SHA 不刷新；原 14 缺口与 7 未决只作历史 ID 对照。
7. **组合入口拆分**：凡一行旧入口覆盖多条可写分支的（save 四 kind、页面生命周期
   五路、content 多动作），在新矩阵拆到每个可写路由/分支独立编号。

## 3. 证据层级

沿用历史矩阵口径，四层分开标注：

- `doc-policy`：ADR/冻结规格要求，不自动证明实现符合。
- `code-observed`：当前树代码逐行观察（带文件:行号）。
- `test-evidenced`：仓内用例存在（**不等于本轮通过**；本轮只读引用）。
- `runtime-observed`：本轮实际运行（仅文档门禁与核验脚本，无产品 HTTP/CLI 实跑）。

推断（`inference`）与受控环境（`controlled`）结论单独标注；无法证明的写
unknown，不填想象中的成功/拒绝形状。锁内位置来自调用链不等于竞态实跑；
counts/字节观察不等于直接观察 newId；受控锁/loader 算法不等于真实 HTTP。

## 4. 分类词表

每条写面归入恰一类，附依据：

1. **已受门保护**：当前树存在按锁内读盘判版本的门，v1 一律
   `precondition/invalid-state` 拒写（引用门文件:行号与已验收子片）。
2. **其他既有拒绝层**：非版本门的既有拒绝（usage/confirm/schema/锁层 purpose）。
3. **按契约显式操作**：显式确认链路（迁移 plan/apply、init、session）。
4. **只读**：路径不写盘（或仅 OS 临时目录）。
5. **实现缺口**：与 D-227 只读政策同类的偏差（v1 可写源文件且无版本门）。
6. **政策待决**：事实已坐实、是否允许归产品/架构裁决（如 v1 发布的
   「默认行为」边界）。
7. **无法证实**：本轮不能证明的，写 unknown。

构建产物/运行锁/运行痕迹/Git 副作用不进「源文件写入」分类，单独字段记录。

## 5. 写域（恰 5 份新文档 + 2 处既有最小同步）

新增：

1. `docs/dev/w16-s7-p3-g01-write-surface-audit-plan.md`（本文）
2. `docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json`（新矩阵）
3. `docs/dev/w16-s7-p3-g01-write-surface-audit-evidence.md`（证据与命令实录）
4. `docs/dev/w16-s7-p3-g01-write-surface-audit-handoff.md`（交接与建议切片）
5. `docs/records/2026-11-10-w16-s7-p3-g01-write-surface-audit-工作树手记.md`

既有（只允许这两处）：

- `docs/ROADMAP.md` §2 追加一段本片纪要 + §4.5 S7 条目内追加一句（最小同步）。
- `docs/README.md` 仅由 `node scripts/check-agent-docs.mjs --write-index` 机械重生成。

其余一切（产品代码、测试、夹具、apps/site-runtime、packages、冻结规格、ADR、
AGENTS、依赖、两份历史矩阵 JSON、先前切片文档与验收记录）只读。

## 6. 原子步骤

1. 开工核验（已完成，证据落 evidence §2）：路径/分支/HEAD/status 原字节、
   1935 文件 bytes/SHA 对照仓外 `accepted-source-manifest.json`、保护指纹
   693/6678906/聚合 `e63840ce…`、六个单点锚 SHA、根部无开发协调锁、
   ROADMAP/README 前像备份仓外（SHA 记录在 evidence）。
2. 写本计划（本文）→ 自检 §7 清单。
3. 代码审计（已完成，事实落矩阵）：路由枚举、写点穷举、CLI/桌面/库面、
   测试现状只读引用。
4. 写新矩阵 JSON → 解析 + ID 唯一 + 映射完整性核验（脚本放仓外）。
5. 写证据、交接、手记三份文档。
6. ROADMAP §2/§4.5 最小同步 → `--write-index` 重生成 README。
7. 验证批：JSON 解析核验、`pnpm docs:check`、`git diff --check`、`pnpm check`
   （需 `pnpm install --frozen-lockfile`，装前后 lockfile/package.json 摘要一致）。
8. 回滚补丁：基于两份既有文档前像与本轮最终树生成只含本轮 hunk/5 新增文件的
   补丁；`git apply --reverse --check` 实测；仓外 `core.autocrlf=false` 实际
   逆向还原两前像并移除 5 新增；回执落仓外。
9. 定稿后以 1935 文件开工视图重验（缺失 0、差异仅 ROADMAP/README、新增仅 5 文件）。

## 7. 计划自检清单

- [x] 目标与边界照抄执行令且不扩大。
- [x] 方法从真实注册面反向检索，不搜版本门名称了事。
- [x] 写域恰 5 新 + 2 处既有允许面。
- [x] 证据层级与分类词表先于结论。
- [x] 提交切片 = 交付结构说明，不授权 git commit。
- [x] 测试命令只跑既有入口（docs:check / diff --check / pnpm check），不新增
      产品测试、不改断言/夹具。

## 8. 审计问题与既有测试映射（只读引用，不新增测试）

本轮不改测试；映射仅说明「若未来收口某面，哪些既有用例会红」：

| 审计问题 | 既有用例（仓内存在） |
| --- | --- |
| save 四 kind 门在位 | `tests/unit/studio/server/save.test.ts`（page-save-readonly-guard 等子片红测） |
| 页面生命周期五路门在位 | `tests/unit/studio/server/content-write.test.ts`（page-lifecycle 子片） |
| 导入 apply 门在位 | `tests/unit/studio/server/import.test.ts`（import-write-guard 子片） |
| 作品/合集建删门在位 | `tests/unit/studio/server/collection-write.test.ts`、`content-write.test.ts` |
| 换版 v1 现状（缺口候选） | `tests/unit/studio/server/template.test.ts:164-169`（v1 夹具换版成功用例） |
| 复制模板 v1 现状（缺口候选） | `tests/unit/studio/server/template.test.ts:207-238`（v1 夹具复制成功用例） |
| CLI content/link v1 现状（缺口候选） | `tests/unit/skill-cli/content-commands.test.ts` |
| 组合保存 v1 拒绝 | `tests/unit/studio/server/compositions.test.ts` |

## 9. 提交切片（交付结构说明，不执行 commit）

单切片：5 份新文档 + ROADMAP 两处最小 hunk + README 机械重生成。无产品/测试
改动，不需要拆分。回滚 = 移除 5 新增 + 逆向 ROADMAP 两 hunk + README 重生成。

## 10. 验收清单（交主对话）

1. 开工核验记录（status 原字节 SHA、1935/1935、保护指纹）可复算。
2. 新矩阵 JSON 可解析、ID 唯一、原 24 行映射齐全、矩阵外检索清单与边界在列。
3. 每条分类有依据引用（文件:行号或文档:行号），unknown 如实标注。
4. `pnpm docs:check`、`git diff --check`、`pnpm check` 全绿且首败保留。
5. 回滚补丁逆向预检实跑通过，仓外回执齐全。
6. 定稿后 1935 文件视图重验通过。
7. 结论候选措辞不越权：不宣布 G01 关闭/S7/W16 完成/生产放行。

## 11. R1～R6 返修计划（2026-11-10 追加）

返修基线：1940 文件（1173 项 = 126 modified + 1047 untracked），HEAD `ef29e08`；
主对话验收材料在仓外 `…g01-acceptance-20261110-Dlpvis`（状态原字节与本树一致
`e8d29a73…`，1940 文件逐项 bytes/SHA 一致）。候选结论「G01 仍不可整体收口」
保留，但依据按下列各项校正。

### R1 统计与口径

- CLI 写动作数自动重数：content 注册表 8 动作（list/show 只读，写 6：
  work create/delete、collection create/delete、hide、restore），加 link set
  共 **7** 个 CLI 写动作（不是 content 7 + link 1 = 8）。统计字段全部由
  仓外完整性脚本从注册表事实与矩阵条目**自动派生**，不再手数。
- 术语区分：命令（command，9 个）/ 动作（action，session 4 + content 8 +
  link 1）/ 子分支（variant，如 link set 四 mode、hide/restore 三实体）/
  物理端点（HTTP route）/ 逻辑分支（save kind 等）。
- 14 个已设门入口枚举补齐 **S39**（建页）；防护实现主对话验收记录为
  **8 份**（page-version、project、work-collection-write、page-save、
  page-lifecycle、import、delete、create），「九个子片」口径撤销，事实盘点
  不算防护实现。
- handoff「不运行产品测试」改为：未新增专项写面运行探针；实际运行了
  `pnpm check` 既有单测（212 文件 3099 passed + 1 skipped，新树实跑）。
  历史首败与旧计数保留原时点，不改写旧日志。

### R2 政策归属

- `skill-commands.md:483` 前半「未升级项目仍按 v1 只读兼容」是既定
  doc-policy；后半 check/build 约束**不构成** content/link 豁免。
  D-227 与 data-model §11.3-5 已定只读方向。
- W03/W04 分列：`doc-policy`（v1 只读已定）+ `code-observed`（当前 CLI
  仍允许源文件写入 = 实现偏差）。
- 撤销「契约空白，需用户重裁拒写还是豁免」的本轮待拍板；豁免只能标注为
  需要新 ADR 的未来政策变更建议。本轮不改权威文档。
- Q03 / P-A / G09/Q08 / Q01 保持各自真实未决边界。

### R3 CLI 写分支穷举

- `link set` 四 mode（link.ts:69-77）：work（写 collections.json :124，
  commit :130）、collection（:193，commit :199）、nav（readProject :241 →
  writeProject project.json :272，commit :277）、page（writeTextAtomic
  content/pages/<pageId>.md :412，commit :420）。C18/W04「只写导航」为事实
  错误，补齐四分支为稳定子条目（variants，机器可遍历）。
- `content hide/restore` 三实体（content.ts:809-814）：work →
  content/works/<id>.md、collection → content/collections.json、page →
  content/pages/<id>.md（:818-821），commit :822-828；page 实体含首页
  不可撤下的锁前 usage（:772-799）。
- 删除两路共用 `runTrashCommand`（:500-545）：v2 block 项目先做引用检查
  （:507-519）再 versionGate（:520）拒绝；v1 通过后锁内回收区移动 +
  commit（:545）。C13/C15 链接修正（原 C15 误挂 hide/restore 区间）。
- 重新核对全部 9 命令注册与分派（main.ts/program.ts/args.ts），不只修
  点名例子。

### R4 v2 与拒绝层顺序

- C10/C11 修正：list/show 分别在 content.ts:143/:241 调 `readGate` →
  `versionGate`（project.ts:372-381，supported=1）→ 合法 v2 先收 version
  失败，不是「同 v1」。
- S08-S13、S37-S40 修正：这些入口都是**先 `withWriteLock`**；真实 v2 在
  锁层被拒（purpose=project，supported=1，lock.ts:265-276），锁内版本门
  **不会执行**；v1 锁放行后才轮到门拒。撤销所有「门放行后锁拒」表述。
- 未来版本（>2 或 >1 按层）与坏 project.json 行为逐条给代码依据
  （readSchemaVersion 读坏返回 null：project-file.ts:152-158；
  contentWriteVersionGate 读抛错走 env：content.ts:1830-1838；
  state.ts v2WriteGateFailure 同款：state.ts:684-689）；不能确认的写
  带原因 unknown。
- 模板下一片建议改写：template.ts:137 等为 v1-only `readProject`，合法
  v2 在锁外已 schema 拒——**不存在「迁 v2 夹具即可保留原成功断言」**；
  保留真实权限与 loader 现状，本审计不实施权限/loader 修改或受控测试迁移。

### R5 历史映射重核

- 原文语义：E01 = `POST /api/open` + `GET /api/state`（识别/打开，不含
  asset 端点）；E02 = `psb check/build` 与桌面壳项目选择（不含 init 与
  content list/show）；E03 = project.json 读取（readProject/
  readProjectDocument 库面）。
- 映射重排：E01 → S15/S18（精确）；E02 → C02/C04/D01（精确）；E03 →
  S15/S18（作为该库面的产品调用点）；E04 → S06。逐项复核 24 行，区分
  `precise` 与 `adjacent`，adjacent 不冒充原 24 精确覆盖。
- 机器校验：正反映射一致、原行主体未漏、ID 唯一、引用存在。原历史矩阵
  原字节不动。

### R6 逐入口副作用档案

- 引入 `writeProfiles`：每个 profile 记录五轴（源文件/产物/Git/运行锁/
  其他运行痕迹）与未来版本、坏 project 行为；每条入口显式引用
  `profile`（可解析），条目数 × profile 数 ≠ 全量手写。
- readonly 区分「仅源文件轴只读」与「全轴只读」：build/export 类条目
  改标 `artifact-side` 语义并注明源文件零写、产物/Git 轴有值。
- 完整性脚本覆盖：必填字段、variants 遍历、分类统计自动对账、双向映射、
  引用存在性。

### 自检

- [x] 六项 findings 全部落到上述条目；候选结论方向不变、依据校正。
- [x] 写域不变（7 文件）；产品/测试/夹具/规格/ADR/历史矩阵零改动。
- [x] 验证与回滚要求见 §6/§7，返修后需新封两套独立回滚补丁。
- [x] 不重裁 v1 只读；不请求重复裁决已定政策。

## 12. F1～F6 返修计划（2026-11-11 追加；主对话复验未通过的事实修正）

返修基线：1940 文件（1173 项），HEAD `ef29e08`，status 原字节 `e8d29a73…`
与本次验收快照一致；1940 文件逐项 bytes/SHA 零漂移。七文件真前像已备份
仓外 `…g01-f16-repair-20261111/preimages/`。候选结论方向不变。

### F1 坏 JSON = 抛错，不是门内信封（readProject/readDocument 语义）

`readProject`/`readProjectDocument`（project-file.ts:71-94/:100-143）对
unreadable/invalid-json/非法 schema **抛 ProjectFileError**；`Result not-ok`
只对应版本过高。修正：save（state.ts:428）与页面生命周期五路
（pageWriteOptions content.ts:1792-1800，调用点 :788/:974/:1309/:1558/:1706）
的**锁外预读**先抛出 → index.ts:89-96 捕获为 internal/stage=http，未取锁、
未进锁内门；模板锁外 readProject（template.ts:137/:243）同样抛出，
`if (!project.ok)` 分支只承接版本过高。分层记录：锁外预读实际信封（internal/
schema 失败/ioFailure env 各按所在层 catch）、锁内门可达分支（仅同锁竞态）、
未来版本 Result.not-ok（锁层或信封层）、OS 级故障未实跑。既有实跑证据：
page-lifecycle-write-guard.test.ts:699-722、project-write-guard.test.ts:453-467
（本轮 pnpm check 实跑通过）。

### F2 CLI 前置读取逐动作到叶

- work create：锁内 loadLayers（content.ts:328-337）→ readProject 严格读
  （project.ts:398，catch 仅 ENOENT，其余再抛 :413）→ 坏 JSON 抛 →
  main.ts:209-212 internal（`uncaught.*`），无写盘。
- link set：**锁前** versionGate（link.ts:49-52）——v2/future 在此拒，未取锁、
  loadLayers 未执行；坏 JSON 过门后在锁内 loadLayers 抛 → internal，四 mode
  不执行。
- session begin/status：session.ts:79/:156 直接 await readProjectDocument，
  坏 JSON 抛 → internal；撤「锁面仍可建/只读锁事实照常返回」。
- work/collection delete：isBlockProject（block-source.ts:31-37）对坏 JSON
  短路 false（readSchemaVersion null ≠ 2，不进 JSON.parse）→ versionGate 过
  → 锁内回收区移动（不读 project.json）→ **坏盘面下仍会写**（trash 移动）。
- collection create：锁内只读 collections.json（content.ts:665-675）→ 坏 JSON
  仍写。
- hide/restore：全程不读 project.json（withdrawn.ts 实体/合集表）→ 坏 JSON
  仍写。
- list/show：readGate 过（null）→ loadLayersTolerant（project.ts:475-477）的
  readProject **无 try** → 坏 JSON 抛 → internal。
- check/verify：check.ts:112-228 catch → failureForThrownError（:346-358），
  ProjectFileError 无 errno code → internal('check')。

### F3 门控档案按用途拆分 + S22 schema 优先级

- 撤单一 PF-STUDIO-GATED：拆为 PF-STUDIO-GATED-DEFAULT（S08/S09/S38/S40/S37，
  默认用途，合法 v2 锁层拒、当前无 v2 可达写）与
  PF-STUDIO-GATED-PURPOSED（S10-S13/S21-S24/S39，pageWriteOptions/save 预读
  选用途，合法 v2 放行写、v1 门拒、future 预读 not-ok 回落默认用途锁层拒）。
  五轴与 v1/v2/future/bad 不再互相矛盾；条目级覆盖结构化并标合并优先级
  （条目字段优先于 profile 默认）。
- S22 修正：PageV2Schema.safeParse 在门前（state.ts:759-768）——合法 v1 页 +
  layout 补丁 strict 不通过 → **schema 失败**（先于门）；v1 内既有 v2 页
  （合法 v2 形状）→ 门 invalid-state。page-save-readonly-guard.test.ts:188-215
  为既有实跑证据。

### F4 导出双路径事实

- CLI runExport（export.ts:37）：versionGate → 合法 v2/future → version 失败
  （退出码 6），非 n/a；输出 `--out`（cwd 相对解析），不保证 exports/ 命名。
- Studio exportSiteZip（export.ts:55-67）：**mkdir exports/ 在 runExport 之前
  （:58）**——既有 open 实例盘面被外部升 v2/future 后发导出，仍会先建空
  exports 目录再吃 version 失败信封（目录副作用先于版本拒绝）；失败清理只删
  zip 半成品不删目录。
- 坏 JSON：readSchemaVersion null → 门过 → 导出继续（Studio 产出
  exports/site-*.zip；CLI 写 --out）。
- 撤「历史记录未核对」表述，以当前代码事实取代；不运行导出探针、不裁 P-A/Q03。

### F5 端点/动作/档案计数

- Studio：40 为拆 /api/save 四 kind 后的**逻辑条目**；物理端点按 method+path
  去重 = **37 = 22 POST + 15 GET**；唯一 URL 模式 36（/api/compositions
  GET/POST 合一）。
- CLI：13 动作 = **3 只读**（content list/show + session status）+ **7 源写**
  + **3 运行锁写**（session begin/end/force-unlock）；7 源写结论不变。
- 档案数：矩阵实际 **21 个 profiles**。
- 新校验脚本读真源（args.ts/program.ts/routes.ts + 矩阵 key）派生对账；
  交付轮旧计数（40/13/4 等）保留原时点并在本节纠错说明，不删除历史记录。

### F6 校验器读真源 + 映射重审

- 新脚本（仓外另名）解析 args.ts/program.ts/routes.ts 真源派生
  9/13/3+7+3、37/22/15/36、40、21，对矩阵 key 对账；旧
  verify-matrix-r16.py 的 registry_facts 常量比较缺陷在本节如实记录。
- 负向探针：错计数/缺轴/缺 variant/非法映射引用各构造一份变体矩阵，脚本须
  非零退出并保留探针输出。
- 映射重审（按原行 entry+chain）：E06 原文 POST /api/check → C02/C03 移
  adjacent；E13 原文 POST /api/import/apply → S36 移 adjacent；E16 原文
  POST /api/compositions → S32 移 adjacent；E18 原文 begin/status →
  C08/C09 移 adjacent。反向索引由 map 派生；「precise 非空」不宣传为语义
  覆盖证明，逐行理由在 rowSemantics。

### 自检

- [x] 六项 findings 全部有对应修正动作与代码依据；不改产品/测试/权限。
- [x] 写域 7 文件不变；旧补丁 A/B 与旧脚本/日志原样保留不覆盖。
- [x] 不重裁只读政策；不进入模板实现；不运行发布/导出探针。

## 13. H1～H3 返修计划（2026-11-11 第二次追加；第三轮事实返修）

返修基线：1940 文件；status 原字节 `e8d29a73…` 与本次验收快照一致；1940
文件逐项 bytes/SHA 零漂移。七文件真前像备份仓外
`…g01-h13-repair-20261111/preimages/`。候选结论方向不变。

### H1 S07/S19 共享 loader 事实（主对话域函数探针已实跑）

真链：routes.ts:236-253 / :540-558 → content.ts:267-282（readAssetDetail）/
:341-352（readLibrary）→ loadLayersTolerant（project.ts:456-477）→
versionGate（:372-380，supported=1）→ 门过后严格 readProject。修正：
- S07/S19 的 v2Behavior 与 futureVersionBehavior：合法 v2 与未来版本均在
  loader 版本门返回 version 失败（found/supported 入信封），**不是「同 v1」/
  不是 n/a**；
- badProjectBehavior：readSchemaVersion 读坏返回 null → 门过 →
  readProject 抛 → index.ts:89-96 internal/stage=http；
- chain 补 loader 两跳；U03 撤销（unknown 已消除）；
- 主对话隔离夹具域函数实跑（facts-readonly.test.ts，3 passed，EXIT 0）：
  v2/99 均 ok=false、errorKind=version、found=2/99、supported=1；坏 JSON
  均抛 invalid-json——**域函数实跑**；HTTP 端 index catch 为静态代码依据，
  不冒称实跑新 HTTP 请求；
- 只读全轴零写分类不变；S05/S06 不受影响（readEntityContent 直接读实体
  文件，不走 loader，已核 content.ts:149-199）。

### H2 session status 三分层（主对话 CLI main 隔离夹具实跑）

session.ts:148-191：未来版本 document not-ok → purpose 落 project →
resolveWritePermission 返回 ok:true/writable:false/blockedBy:version →
**未带 --assert-writable 时 succeeded(value)（:191）退出 0**（事实陈述，
非失败信封）；带 --assert-writable → readonlyError（:184-188）退出 3。
修正：
- C07 拆三层：默认 status = 成功陈述（exit 0，writable:false/
  blockedBy:version）；显式可写断言 = readonly 失败（exit 3）；坏 JSON 抛
  internal（上轮修正保持）；begin 的 version 失败口径不动（不与 status
  合并）；
- PF-SESSION futureVersion 同步拆 begin/status 两支；
- evidence/handoff/摘要同步；历史错误表述保留原时点并标注纠错。

### H3 整项缺子分支校验缺口

主对话探针证实：仅移除 C18-V4 整对象、其余不动，verify-matrix-f16.py 仍
EXIT 0——该脚本只遍历存在的 variants，未对真源预期集合。修正：
- 新校验器另名（verify-h13.py），读 args.ts 真源（HIDE_KINDS、
  CONTENT_KINDS、CONTENT_ACTIONS/ENTITY_ACTIONS、CONTENT_READ_ACTIONS）
  与 link.ts 分派 switch 派生**预期写子分支集合**：
  hide×HIDE_KINDS(3)、restore×HIDE_KINDS(3)、link set×分派 mode(4)、
  work create×single/series(2)、work delete(1)、collection create(1)、
  collection delete(1)，合计 15；与矩阵各动作 variants **逐集合对齐**
  （不看数量、防删一补一假）；
- coverageSummary.cliWriteSubBranches 与实际总数对账（从集合派生）；
- 负向探针保留原 4 项，新增**整项缺子分支**（删 C18-V4）必须非 0；干净
  对照必须 0；报告分列「缺字段」与「整项缺失」；
- 撤「原 4/4 足以证明缺 variant」的过强表述（evidence 中改为字段级覆盖
  + 整项缺失由新探针覆盖）；verify-matrix-f16.py 与旧探针/输出原样保留。

### 验证与交付

必跑：新校验器真源/统计/五轴/子分支集合/映射 EXIT 0；负向 5（原 4 +
整项缺失）非 0、干净对照 0；JSON 解析；`--write-index`；`pnpm docs:check`；
`git diff --check`；文档定稿后 `pnpm check`。两套新回滚补丁（撤 H 轮 /
撤整片）另名封仓外并做真树预检 + 仓外双向逐字节验证。不实现模板/CLI
防护、不重裁 v1 只读、不裁 Q03/P-A/G09/Q08/Q01、不宣布 G01 关闭。

### 自检

- [x] H1/H2 只改文档事实与档案；不动 loader/权限/锁用途。
- [x] H3 校验器预期集合全部来自真源解析，无常量 15 替代。
- [x] 写域 7 文件；旧补丁 C/D 与旧脚本/探针/日志原样保留。
