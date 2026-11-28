---
title: W16 S7 P3 G05/G06/G07 迁移持久化与恢复边界事实核对——计划
summary: 一次合并核对迁移成功后落了哪些盘、进没进 Git 历史、恢复由谁触发；分列冻结规格/设计材料/真实实现/既有测试四层，产出事实矩阵与最小待决差额映射；零产品源码改动、零新增测试、不裁 Q05/Q06/Q07
status: draft
date: 2026-11-16
sources:
  - docs/ROADMAP.md
  - docs/specs/README.md
  - docs/specs/project-layout.md
  - docs/specs/data-model.md
  - docs/specs/skill-commands.md
  - docs/architecture/studio-http.md
  - docs/ARCHITECTURE.md
  - docs/adr/0061-block-page-style-architecture.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-open-readonly-boundary-master-acceptance.md
  - docs/dev/w16-s7-p3-migration-commit-consistency-master-acceptance.md
  - docs/dev/w16-s7-p3-mixed-version-boundary-master-acceptance.md
  - packages/project-io/src/migration.ts
  - packages/project-io/src/paths.ts
  - packages/project-io/src/layout.ts
  - packages/skill-cli/src/commands/init.ts
  - apps/studio/src/server/migration.ts
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/routes.ts
  - apps/studio/src/ui/data/client.ts
---

# W16 S7 P3 G05/G06/G07 迁移持久化与恢复边界事实核对——计划

本文件是本片前置计划与自检记录，**不是实测证据**。行号为 2026-11-16 本工作树 HEAD `ef29e08` 上的实核值；实跑若推翻既有观察，只在本片记录新事实，旧矩阵零改，不改产品迎合旧描述。

## 1. 目标与政策边界

1. 一次合并核对三件事：
   - **G05 持久化**：迁移 apply 真实写哪些文件、写到哪里、preimage 路径与内容是什么、事务与审计记录逐字段是什么、gitignore 从哪来、哪些内容可能含用户正文/元数据、是否含照片。
   - **G06 历史**：迁移成功后有没有 Git 操作；「迁移已落盘」「审计存在」「进入 Git 历史」三层分列；「保存 = commit」的准确适用范围。
   - **G07 恢复**：恢复入口有哪些（真实调用链搜索范围注明）；prepared / writing / failed / committed / recovered 各状态在 recover 下走哪条分支；「审计 + 指纹 + 盘面全 next → already-committed」的 G08 修复后裁决；哪些证据是静态观察、哪些是构造状态的真实恢复、哪些是 OS 崩溃实测。
2. 避免继续逐个追加琐碎产品测试或提前选择策略。**零产品源码改动、零新增/修改测试、零 helpers/fixtures/脚本改动**。
3. 不裁 Q05 / Q06 / Q07 / Q08、不裁 PR-01/02、不动 P4 / B-02 / 兼容退场归属；不实现恢复策略、迁移历史策略、冲突覆盖或自动 Git 提交；不修改任何冻结契约。
4. 只交候选，不自行宣布验收通过，不关闭 G05 / G06 / G07 整体、G14 整体、G09 整体、G01、S7、W16，不放行生产。

## 2. 权威来源与读取顺序（已按序读完）

| 层 | 文件与位置 | 本片用途 |
| --- | --- | --- |
| 进度 | `docs/ROADMAP.md` §2（28-156 行）/ §4.5（359-376 行） | 继承状态：G08/G09/G14 三片已验收，下一片即本片 |
| 字段归属 | `docs/specs/README.md` §4（63-80 行） | 改什么先确认归谁定义 |
| 目录契约 | `docs/specs/project-layout.md` §15（256-278 行）、§8（157-169 行 G2-15～G2-19）、§2 gitignore 行（75 行）、§5（106-124 行） | 迁移目录形状、迁移器约定、原件进 Git 与否 |
| 数据契约 | `docs/specs/data-model.md` §11.3（388-400 行） | 升级必须用户确认、同锁备份/临时副本/迁移记录、失败保留现场、v1 只读 |
| 决策 | `docs/adr/0061-*.md` §2 D-201（40 行）、§4（55-59 行）；`docs/adr/0078-*.md` §2 D-227（33-43 行） | v1 兼容读/v2 保存、禁止打开即迁移；显式升级沿用既有恢复语义 |
| 设计材料 | `docs/dev/w16-block-page-style-design.md` 184 行（事务段） | `.txn/<id>` preimage/写清单、迁移记录落 `migrations/<id>.json`、不自动 git reset |
| 实施计划 | `docs/dev/w16-block-page-style-implementation-plan.md` 107/109/122 行 | 基础闭环范围、故障注入矩阵归 S7 的历史约定 |
| HTTP 契约 | `docs/architecture/studio-http.md` 79-80 行 | plan/apply 两入口信封；无 recover 入口 |
| CLI 契约 | `docs/specs/skill-commands.md` 488、494 行 | 迁移失败走既有失败通道并保留现场；迁移只在 Studio，不伪装 CLI 命令 |
| 旧矩阵（待核线索） | `docs/dev/w16-s7-p3-compatibility-matrix.json` 1653 / 1660 / 1667 / 1674 行 Q05/Q06/Q07/Q08 | 只作待核线索，行号已重核，字段不倒改 |

## 3. 架构取舍

| 取舍 | 决定 | 理由 |
| --- | --- | --- |
| 片形态 | 文档事实核对片：新增 4 份 docs 文档 + 手记 + ROADMAP/README 最小同步，恰七文件 | 执行令第三节写域即此；一次合并核对，不再追加琐碎测试 |
| 证据分层 | 每行标：稳定 ID、主题、来源文件+当前行、权威层级、代码事实、测试名称/命令/是否本轮运行、证据层级、限制、关联 Q 项归属 | 执行令四 D |
| 事实/推断/建议分列 | 矩阵每条 `evidenceTier: 'fact' \| 'inference' \| 'suggestion'`；suggestion 一律注明非裁决 | 不把 policy-not-mentioned 说成允许；不新造产品待裁决 |
| 不实测项 | 不新增 apply/recover 实验；跨机/克隆恢复记 unknown；OS 崩溃实测不存在即写不存在 | 执行令四 A/C：不从「某路径 gitignored」冒充完整克隆实验，不把推断升级为实跑 |
| 旧矩阵 | 零改；Q05/Q06/Q07 的 currentEvidence 若与现状有出入，只在本片矩阵「与 Q 项对账」栏记录 | 执行令：不改历史矩阵；复跑推翻旧观察只记新事实 |
| 校验器 | 仓外另名写独立校验器：先从执行令独立列预期主题集合，再核矩阵完整性/引用 | 执行令四 E：不能只让 scope 与 entries 互相对齐 |

## 4. 逐文件职责（写域恰七文件）

| # | 文件 | 动作 | 职责 |
| --- | --- | --- | --- |
| 1 | `docs/dev/w16-s7-p3-migration-recovery-verification-plan.md` | 新增（本文件） | 目标、权威来源、取舍、步骤、验证、回滚 |
| 2 | `docs/dev/w16-s7-p3-migration-recovery-verification-matrix.json` | 新增 | 事实矩阵：scope + entries（G05/G06/G07 三组）+ minimalGaps（Q05/Q06/Q07 映射） |
| 3 | `docs/dev/w16-s7-p3-migration-recovery-verification-evidence.md` | 新增 | 复跑回执、负向校验、来源指纹、保护面、限制与未验证清单 |
| 4 | `docs/dev/w16-s7-p3-migration-recovery-verification-handoff.md` | 新增 | 交主对话的交接：已核事实、最小待决差额、归-attribution |
| 5 | `docs/records/2026-11-16-w16-s7-p3-migration-recovery-verification-工作树手记.md` | 新增 | 卡点、已试、需谁处理、建议 |
| 6 | `docs/ROADMAP.md` | 改两处 | §2 顶部新增本片一段；§4.5 S7 项（371 行）末追加一句；不重排历史、不勾 S7 |
| 7 | `docs/README.md` | 仅机械生成 | 只跑官方 `node scripts/check-agent-docs.mjs --write-index` |

其余全部零写：产品源码、既有/新增测试、helpers/fixtures、仓内脚本、旧矩阵、ADR/冻结规格/ARCHITECTURE、包/依赖锁、保护资产/registry、`.workbuddy/memory`。禁止协调锁；不提交/合并/推送；不创建树/分支/聊天/子代理；不 reset/clean/checkout/restore/stash；不碰上片或管理包。

## 5. 实现事实核对表（行号 2026-11-16 实核，写矩阵的底稿）

### 5.1 G05 持久化

| 事实 | 文件与行 | 层级 |
| --- | --- | --- |
| apply 前先核 preimage：`project.json` + 每页逐文件重读，sha256 与文本双重不符即 `conflict` 拒绝 | `packages/project-io/src/migration.ts:469-494` | 代码事实 |
| preimage 落盘路径：`.txn/<migrationId>/preimage/project.json` 与 `.txn/<migrationId>/preimage/content/pages/<ULID>.md`，全部 `writeTextAtomic` 原子写 | `migration.ts:514-542`；`preimagePath` 字段 `515-528`；`.txn` 常量 `paths.ts:30,97-100` | 代码事实 |
| 事务记录：`.txn/<migrationId>/manifest.json`，字段 `{schemaVersion:1, migrationId, status: prepared\|writing\|committed\|failed\|recovered, files:[{relativePath, sourceSha256, nextSha256, preimagePath}], error?}` | `migration.ts:94-100`（形状）、`339-344`（原子写）、`529-545`（prepared→writing） | 代码事实 |
| 审计记录：`migrations/<migrationId>/manifest.json`，字段 `{schemaVersion:1, migrationId, from:1, to:2, status:'applied', files:同事务 files, summary}` | `migration.ts:102-110,554-563`；`paths.ts:112-125` | 代码事实 |
| 状态机：prepared→writing→（逐页写 v2 + 写 project.json）→审计落盘（提交点）→事务 committed；审计前失败回滚 preimage 并标 failed | `migration.ts:544-598` | 代码事实 |
| 提交点语义：审计落盘后错误不再回滚；重试事务 committed 标记，重试败保留现场交 recover | `migration.ts:547-585`（G08 修复） | 代码事实 |
| 迁移文件集恰为 `project.json` + `content/pages/*.md`；`assets/` 不在事务清单——照片字节零复制 | `migration.ts:515-528`（files 构造）；`planProjectMigration` 只读 project 与 pages `267-333` | 代码事实（含照片与否的直接依据） |
| preimage/正文归属：页面 preimage = v1 页文件原文（frontmatter 元数据 + markdown 正文，含用户正文）；`project.json` preimage = 项目元数据（site/settings/navigation/addresses）；事务与审计 JSON 只含路径+指纹+计数，不含正文文本 | `migration.ts:293-304`（sourceText=rawText）、`316-319`、`94-110` | 代码事实（推断：metadata/正文分类按文件内容形状） |
| `.gitignore` 由 `psb init` 生成：忽略 `.lock` `.txn/` `.drafts/` `.studio/` `.trash/` `dist/` `assets/originals/`；`migrations/`、`compositions/` 不在忽略清单 | `packages/skill-cli/src/commands/init.ts:76-86`（内容）、`276-279`（写入）；`ensureProjectLayout` 只建目录不写 gitignore（`layout.ts:171-178`）；`.trash/` 行另有幂等补写（`trash.ts:216-224`） | 代码事实 |
| 冻结规格要求：`migrations/<migrationId>/` 进 Git ✅、「成功后保留摘要，失败/中断不删除现场」「不能代替 Git commit」；顺序「preimage → 临时副本 → 校验 → 原子替换 → Git 记录」 | `project-layout.md:262,271,275` | 冻结规格 |
| 设计材料口径：实际备份在 `.txn`，迁移记录落 `migrations/<id>.json`（仅元数据与映射，进 Git），不把照片复制进 Git | `w16-block-page-style-design.md:184` | 设计文档 |
| 规格与设计对 `.txn`/preimage 归属口径不一（冻结规格只列 `migrations/`+preimage/；设计把备份放 `.txn`）——即 Q05 的由来 | `project-layout.md:262-266` vs `design.md:184` | 事实分叉记录 |
| 跨机/克隆恢复：全仓无任何测试/代码路径模拟新机器克隆后 recover；G14 Git 轴只覆盖 read/plan | 搜索范围：`tests/unit/**`（六文件 0 处 git() 调用于迁移四件；open-readonly 两件 L6/S5 仅 read/plan） | unknown（不冒充实跑） |

### 5.2 G06 历史

| 事实 | 文件与行 | 层级 |
| --- | --- | --- |
| apply 全路径（project-io `migration.ts`）无任何 git-service import、无 add/commit 调用 | `migration.ts:8-21`（imports 清单） | 代码事实 |
| Studio 服务唯一 Git 调用是只读 `gitLog`（timeline）；`onFilesWritten` 真实接线只做 watcher 抑制 | `state.ts:26`（import）、`396-410`（timeline）、`apps/studio/src/server/index.ts:61-63` | 代码事实 |
| CLI 提交助手三处分列 + add/commit 分层 + v2 可达性分层（R1-followup 收窄）：init 首提交；content/link 的 `commitChanges`（noCommit=false 且点名路径脏时提交，点名逐命令各异：work create=[作品,collections.json]、link set page=[指定页]）；build 的 `recordInputs`（默认提交输入侧=project.json+content/+templates/ 目录级 add，--no-commit 可关）。助手只主动 add 点名/输入侧路径，不主动 add migrations 审计；最终 `git commit --quiet --file -` 无已有暂存隔离。content/link/publish 对合法 v2 先被版本门拒绝（SUPPORTED_SCHEMA_VERSION=1）；build 在版本门前分派 isBlockProject（v2 且 styleFamily 存在→板块分支，block-build.ts:383 可达 recordInputs） | `init.ts:317,401`、`content-shared.ts:37-76`（content.ts:398/554/728/839、link.ts:134/203/281/424 复用）、`build-shared.ts:701-764`（build.ts:110、publish.ts:246、block-build.ts:383 接线）、`content.ts:407`、`link.ts:429`、`git-service/commands.ts:133-169`（add+commit 无隔离）、`project-io/project.ts:12`、`skill-cli/project.ts:371-395`、`build.ts:65`、`block-source.ts:31-37`；搜索范围 packages/ apps/ 全部非测试源 | 代码事实 |
| 迁移成功后三层分列：「迁移已落盘」=是（盘面文件已原子写）；「审计存在」=是（`migrations/<id>/manifest.json` status applied）；「进入 Git 历史」=按可达性分层：手动 commit（含先暂存审计再提交）；content/link/publish 对合法 v2 先被版本门拒绝、提交助手不可达；唯一可达的自动提交面是 build 板块分支的 recordInputs（输入侧目录级 add，可覆盖已迁移 project.json 与页面）。助手不主动 add migrations 审计，但已暂存审计可能随满足条件的提交链一起进入；不声称必定提交全部迁移文件或审计，也不声称审计绝不进入提交 | 迁移链零 Git 操作为静态事实（`migration.ts:8-21`）；`git-service/commands.ts:133-169`（add+commit 无隔离）；`project-layout.md:271`「不能代替 Git commit」 | 代码事实 + 契约 |
| Studio 迁移入口恰两路：`POST /api/migration/plan`（只读）与 `POST /api/migration/apply`；无 recover 路由 | `routes.ts:502-534`；`studio-http.md:79-80`；搜索范围 routes.ts 全文 + state.ts | 代码事实 |
| UI 调用恰一处：`BlocksStyleCard` 的 migrationPlan/applyMigration | `apps/studio/src/ui/data/client.ts:75-91,329-331`；`features/templates/BlocksStyleCard.tsx:36,68` | 代码事实 |
| 「保存 = 一次 commit」的准确适用范围：C-03/C-04 是检查时机与历史模型的规格层约定；当前 Studio 保存实现 `recordSaved` 只 bump revision + 抑制 watcher，不产生 commit（Studio 侧未接线）；CLI 命令级记录提交已接线三处，但 content/link/publish 对合法 v2 先被版本门拒绝、迁移后项目上只有 build 板块分支可达 recordInputs（R1-followup 分层） | `ARCHITECTURE.md:290`（C-03）、`checks.md:47`、`diagnostics.md:59`、`skill-commands.md:389`；`state.ts:902-909`；`content-shared.ts:37-76`、`build-shared.ts:701-764`、`project-io/project.ts:12` | 代码事实 + 规格（范围分列，不得据此擅自规定迁移自动提交或宣称已入历史） |

### 5.3 G07 恢复

| 事实 | 文件与行 | 层级 |
| --- | --- | --- |
| `recoverProjectMigration` 是 project-io 公共导出；全产品源码（packages/ apps/ 非测试）零调用方——无路由、无 CLI 命令、无 UI、无 open/watch 自动触发 | `packages/project-io/src/index.ts:97`；搜索范围：packages/ apps/ 全部非测试源、skill-cli 全部命令、watch.ts、session.ts | 代码事实 |
| 状态分支：`committed`→already-committed（no-op）；`recovered`/`failed`→recovered（no-op，failed 仅在 apply 已回滚后写入，再回滚会踩后续编辑）；`prepared`/`writing`→G08 裁决 | `migration.ts:609-617,623-634` | 代码事实 |
| G08 裁决三条件：审计已落且 status applied + 审计 files 与事务 files 逐项指纹一致 + 盘面逐文件 sha256 全等 next → 补标 committed 返回 already-committed；审计未落或盘面被编辑（含第三种内容）一律走既有回滚 | `migration.ts:619-634`；`readAppliedAuditManifest` 407-434（含畸形审计四字段结构校验）、`auditFilesMatchTxn` 437-449、`diskStateIsAllNext` 456-467 | 代码事实（G08 修复后现状） |
| 回滚动作：逆序逐文件用 `.txn` preimage 覆盖当前盘面（含 project.json）；第三种编辑（既非 v1 原文也非 v2 next）会被 v1 preimage 覆盖——这是当前实现事实，不是批准的冲突策略 | `migration.ts:375-385`（restorePreimage 逆序）、`635-637` | 代码事实 |
| 既有测试证明到哪：构造中断现场的真实 recover（migration-recovery 11 例 + migration-commit-consistency 8 例，含 A-UNIT-01～07 与 G08 八例）；read/plan 只读五轴（open-readonly L1-L7/S1-S6）；malformed 审计回滚（commit-consistency 第 556 行例） | 用例名清单见证据文档 | 既有测试 |
| 测试证据边界：迁移四件零 Git 基线（git() 调用 0 处）——不能据此宣称 apply/recover 的 Git 零写证明；Git 轴证据只在 G14 两件的 L6/S5，且只覆盖 read/plan；OS 崩溃实测不存在（测试构造的是文件级中断现场，不是真崩溃） | 搜索范围：六文件 grep git()、`from '@psb/git-service'` | 既有测试边界（执行令四 C：静态观察/构造恢复/OS 实测三分） |

## 6. 原子步骤

1. 开工闸门：HEAD/分支/暂存空/根无协调锁；2007 继承视图逐 bytes/SHA（missing/different/extra 全空）；status 同口径 65797 B/1247 项/SHA `06c91001…`；保护面 693/6678906/`e63840ce…`；48 @psb 链接 realpath 在本树；package/lock 逐字节一致；baseline-gates 原始计数对账；ROADMAP/README 前像逐 SHA 对继承清单；五新增确认无前像。**（已完成，全过）**
2. 按序读权威与实现（§2、§5 底稿）；Q05/Q06/Q07 当前行号重核（1653/1660/1667）。**（已完成）**
3. 写本计划 → 机械自检（§9 清单）。
4. 串行复跑六既有测试文件（零改），完整日志+EXIT 另名保存仓外。
5. 仓外另名校验器：从执行令独立列预期主题 → 核矩阵 scope/entries 引用；负向至少缺主题/伪主题/坏引用各一 + 干净对照；首败另名保留。
6. 写 matrix.json → evidence.md（复跑回执、负向回执、指纹、保护面）。
7. `pnpm exec prettier --check` 仅七文件；JSON 语法校验；必要时只格式化本片。
8. `pnpm check`（基线 226/3261+1，3 warnings 保留；计数变动即停查）。
9. `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check`（单测后串行）。
10. 写 handoff / 手记 / ROADMAP §2 一段 + §4.5 S7 项末一句 → 再跑官方 `--write-index`（幂等）。
11. 收尾复核：2007+5=2012 视图白名单外零漂移、五新增集合完整、保护面/48 链接/包锁/HEAD/分支/暂存/无锁；status 只作状态集合描述不作内容指纹。
12. 生成七文件精确补丁（基于真实继承前像）；真树仅 `git apply --reverse --check`；仓外 `core.autocrlf=false` 普通实验仓：逆向恢复 2007 全视图、五新增移除，再正向等终态，三表全空；补丁 SHA 只记仓外。

## 7. 验证命令与预期

环境：`PATH` 前置 `E:/software/develop/envs/nodejs-24.11.1`；`CODEBUDDY_SAFE_DELETE_ENABLED=0`；pnpm 入口 `E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js`；依赖已离线 frozen 安装，不重装；不改 package/lock 修环境。

| 序 | 命令 | 预期 |
| --- | --- | --- |
| 1 | `pnpm exec vitest run tests/unit/project-io/migration.test.ts tests/unit/project-io/migration-recovery.test.ts tests/unit/project-io/migration-commit-consistency.test.ts tests/unit/studio/server/migration.test.ts tests/unit/project-io/open-readonly-boundary.test.ts tests/unit/studio/server/open-readonly-boundary.test.ts --reporter=verbose` | EXIT 0；6 文件；按继承口径 40 passed（migration 4 + migration-recovery 13 + commit-consistency 8 + studio/migration 2 + open-readonly 库层 7 + Studio 6，其中 2 例助手自证分列）；只复跑零改，计数以实跑为准 |
| 2 | 仓外校验器干净跑 + 负向组 | 干净 EXIT 0；缺主题/伪主题/坏引用各 EXIT 1；首败另名保留 |
| 3 | `pnpm exec prettier --check` 仅七文件 + JSON 语法校验 | EXIT 0 |
| 4 | `pnpm check` | EXIT 0；226 文件 / 3261 passed + 1 skipped；0 errors / 3 warnings（既有 3 条保留）；本片无新测试，计数变动须停查来源 |
| 5 | `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check` | 三条 EXIT 0；docs 10/10；索引 +4 篇（plan/matrix/evidence/handoff）+1 手记 |

不跑：E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资产生成 / 真实发布网络 / 额度；不新增直接 apply/recover 实验；不调用真实用户项目；不复制真实照片。

## 8. 逻辑提交切片（本轮不提交）

| 切片 | 内容 | 说明 |
| --- | --- | --- |
| C1 | matrix.json + evidence.md | 事实与证据 |
| C2 | plan / handoff / 手记 | 计划与交接 |
| C3 | ROADMAP 两处最小同步 + README 官方索引 | 进度与索引 |

本轮不提交、不合并、不推送；切片仅作主对话验收后的提交建议。

## 9. 验收清单（计划自检）

| # | 检查项 | 期望 |
| --- | --- | --- |
| 1 | frontmatter 合法，sources 全部存在 | 是 |
| 2 | §1–§10 齐备 | 是 |
| 3 | G05 含：规格/设计/实现三列、preimage 路径与内容逐字段、gitignore 来源与作用域、含照片与否的直接依据、跨机 unknown | 是 |
| 4 | G06 含：三层分列、「保存=commit」适用范围分列、不擅自规定自动提交 | 是 |
| 5 | G07 含：入口搜索范围、五状态分支、G08 裁决、第三种编辑路径、证据三分（静态/构造/OS） | 是 |
| 6 | 每行有稳定 ID / 来源+行号 / 权威层级 / 测试名 / 证据层级 / 限制 / Q 归属 | 是 |
| 7 | 事实/推断/建议分列；suggestion 注明非裁决 | 是 |
| 8 | 写域恰七文件；其余零写清单完整 | 是 |
| 9 | 验证命令与执行令第五节逐条对应；基线计数写明 | 是 |
| 10 | 回滚：单套七文件补丁、真树仅 reverse-check、仓外往返三表全空 | 是 |
| 11 | 政策边界：不裁 Q05/Q06/Q07/Q08、不实现策略、不关闭任何整体、不放行生产 | 是 |
| 12 | 未决归属表（§10）齐备 | 是 |

## 10. 未决归属

| 事项 | 归属 | 本片动作 |
| --- | --- | --- |
| Q05 preimage 位置（`.txn` vs `migrations/<id>/preimage`）与隐私/体积评估 | 架构裁决（若改冻结规格须开 ADR） | 只列差额与证据缺口，不裁 |
| Q06 迁移成功是否必须产生 Git 记录、由谁产生 | 架构/产品裁决 | 只分列「落盘/审计/入历史」三层事实 |
| Q07 恢复触发方式（启动时/按钮/CLI/仅库能力） | 产品裁决 + 交互设计 | 只列「当前零产品入口」事实与测试证据边界 |
| Q08 混合版本修复策略 | 原归属不变 | 不涉及 |
| PR-01/02、P4、B-02、兼容窗口与退场 | 原归属不变 | 不涉及 |
| 跨机/克隆恢复实测、OS 崩溃实测 | 后续片按需立项 | 记 unknown，不推断 |

## 13. 主对话验收返修计划（2026-11-16 追加；R1–R3；其中 R1 表述已被 §14 再返修收窄）

> **收窄标注（R1-followup）**：本节 13.1 第 3 点「三条可能路径分列（…后续 build/publish recordInputs 输入侧可覆盖已迁移 project.json 与页面）」与「migrations 审计不在任何自动提交路径范围内」的表述，已被 §14 的 add/commit 分层与 v2 可达性分层收窄（审计不主动 add 但已暂存可卷入；content/link/publish 对合法 v2 先被版本门拒绝，仅 build 板块分支可达 recordInputs）。现行结论以 §14 与矩阵 T-G06-01/03/04/06 为准。

管理验收退回三条 finding（FINAL-ACCEPTANCE-RESULT.json：R1 G06 全称结论错误、R2 校验器漏检、R3 封存补丁不覆盖当前候选）。返修基准：管理包 `acceptance-manifest.json`（2012 文件）+ `acceptance-status.z`（66144 B / 1252 项 / SHA `8354f1ce…23e86`），开工逐 bytes/SHA 与 status 原字节核对已全过（仓外 `preimages/90-repair-site-verify.json`）。七文件返修真前像已另名存 `preimages-repair/`（含指纹清单 `seven-files-preimage.json`）。写域仍恰原七文件；产品/测试/helpers/fixtures/仓内脚本/旧矩阵/包锁/冻结契约/资产/memory 零写；旧执行包与管理包零覆盖。

### 13.1 R1：Git 全称结论与连带推断纠正

管理反证（本树亲核行号）：`content-shared.ts:37-71` 的 `commitChanges` 在 `noCommit=false` 且本次点名路径有变化时调 `service.commit`（content.ts:398/554/728/839 与 link.ts:134/203/281/424 复用）；`build-shared.ts:701-749` 的 `recordInputs` 默认提交输入侧（路径=project.json+content/+templates/；inputPaths:751、isInputPath:757-764；管理反证行号 711-754 与本树实核有出入，按实核为准），build.ts:110 与 publish.ts:246 接线、`--no-commit` 可关；`git-service/src/service.ts:64` 门面最终调 `gitCommit`；既有 `build.test.ts:124-125` 断言 psb build 产生提交。

| # | 位置 | 纠正 |
| --- | --- | --- |
| 1 | 矩阵 T-G06-01 | 删「全产品唯一 gitCommit 是 init 首提交」；改为：迁移链本身（project-io plan/apply/recover 与 Studio plan/apply/UI）零 git-service 引用、零提交——静态事实保留；产品的记录型提交面分列三处（init 首提交 / content-link commitChanges / build-publish recordInputs），注明条件与路径范围；source 增列三反证文件 |
| 2 | 矩阵 T-G06-03 limitations | 「进 Git 需用户手动 commit」→「迁移审计不在任何自动提交路径范围内；v2 内容入历史可经手动 commit 或后续命令的输入侧提交」 |
| 3 | 矩阵 T-G06-04 | 「取决于用户手动 commit」→三条可能路径分列（手动；后续 content/link 命令 commitChanges 点名路径；后续 build/publish recordInputs 输入侧可覆盖已迁移 project.json 与 content/ 页面），并保留「不能声称必定提交全部迁移文件或 migrations 审计」；不代裁 Q06 |
| 4 | 矩阵 T-G06-06 | 「CLI 当前源码唯一 gitCommit 是 init 首提交」→ CLI 记录型提交三处分列（Studio recordSaved 不提交与 CLI 分列） |
| 5 | 矩阵 T-G05-06 | 「内容恰 7 行」→「1 行注释 + 7 条忽略规则（8 个非空行，末尾带换行）」 |
| 6 | 矩阵 minimalGaps Q06 | impact/alternative 同步：后续 CLI 命令可能记录部分已迁移输入（project.json、content/ 在 recordInputs 输入侧范围内），migrations 审计不在其内；「保存链路 commit 接线」限 Studio 侧表述 |
| 7 | plan §5.2 底稿行、handoff §2.2、手记 §2.1、ROADMAP §2 本片段 | 同步以上口径；「21 例」只称「migration-recovery 与 commit-consistency 两文件合计 21 个用例（含规划/应用/控制）」，不等同 21 个独立崩溃恢复实验 |

### 13.2 R2：主题校验器返修（仓外另名 `scripts/21-repair-validator.cjs`）

管理重放证明旧校验器在删除 T-G06-01 / T-G05-08 / T-G07-05 时仍 ok=true（散落关键词命中替代了专门论证）。返修：主题仍从原执行令独立冻结（27 条），新增**主题→承担条目绑定**：每个必需主题绑定唯一稳定条目 id，校验该条目存在、字段齐备、statement 含该主题关键锚词、source 含指定文件（如 G06-git-callchain 绑 T-G06-01 且 source 必含 `content-shared.ts` 或 `build-shared.ts`、statement 必含「迁移链」与「commitChanges」）。绑定不靠全局关键词命中、不靠 scope/entries 互对齐、不写死总数。负向：分别删除 T-G06-01 / T-G05-08 / T-G07-05（同步删 scope）必须各自准确报对应主题缺失；保留原缺主题/伪主题/坏引用（文件不存在/行号越界）负向；伪主题变异改用**有效引用**（文件、行号、锚点均真实存在）使失败精确隔离在主题缺陷上。首败、脚本、日志另名保留，不覆盖旧件（旧校验器与旧日志原样）。

### 13.3 R3：封存与补丁重制（A/B 互斥）

先完成 R1/R2、全部文档与门禁，再冻结并生成补丁；仓内不写补丁自身 SHA/生成时间/最终往返结果（这些放仓外报告）。evidence §7 与手记 §5 中的补丁自身 SHA 及回填式结果表述移除，只引用仓外回执位置。旧补丁（原名/r2/r3）与旧回执原样保留。补丁：

| 补丁 | 基准 | 语义 |
| --- | --- | --- |
| A 仅撤返修 | 管理 2012 真前像（`preimages-repair/`） | 逆向作用于返修终态 → 等管理 2012；头数按实际改动 |
| B 撤整片 | 原 2007 真继承视图（ROADMAP/README 用 `preimages/` 继承前像，五新增删除） | 逆向作用于返修终态 → 等继承 2007 |

A/B 互斥不累计：A 逆向后再 B 逆向预检须精确失败，反之亦然。真树只各 reverse-check；仓外 `core.autocrlf=false` 普通仓实际验证 A 逆向=管理 2012、B 逆向=继承 2007，各正向=返修终态，三表全空。冻结后仓内零编辑，逐文件复验。

### 13.4 串行验证（顺序）

1. 原六文件原组合 verbose（40 例）→ 2. 返修校验器干净+全部负向（含三删变异与原四负向）→ 3. JSON 语法 + 七文件 scoped prettier → 4. `pnpm check`（226/3261+1、3 既有 warnings）→ 5. 官方 `--write-index`（幂等不造 diff）→ 6. `pnpm docs:check` → 7. `git diff --check` → 8. 冻结 → 9. A/B 生成与仓外往返 → 10. 真树 reverse-check → 11. 零编辑复验与收尾核。

### 13.5 返修自检清单

1. 现场与 2012 基准核对通过、七文件真前像已存 —— 是
2. R1 七处修正全部落实且锚点亲核 —— 是
3. R2 绑定表覆盖全部必需主题、三删变异逐个准确失败、原四负向保留、伪主题引用有效 —— 是
4. R3 仓内零自指（无补丁 SHA/生成时间/最终回执回填）、旧件零覆盖 —— 是
5. A/B 互斥（互为逆向预检失败）、仓外往返三表全空 —— 是（仓外回执）
6. 门禁计数与基线精确一致、README 幂等 —— 是
7. 管理 2012 白名单外零漂移、原 2007 白名单外 2005 文件零漂移、保护面/链接/包锁/身份全过 —— 是
8. 不新增实验、不跑禁止项、不提交、不建树/锁 —— 是
9. 旧执行证据/管理反证/返修实跑三层分列 —— 是
10. 政策归属不变 —— 是

## 14. R1 事实边界再返修计划（2026-11-16 追加；管理 reacceptance 退回 R1-A/B）

管理独立复验：R2 绑定式校验器、R3 A/B 补丁与全视图往返成立；R1 仍有两处事实错误。本轮只改事实材料，不修产品、不新立政策、无提交切片。基准：本轮管理包 `C:/Users/fzp/AppData/Local/Temp/w16-g050607-master-reacceptance-20261116/acceptance-manifest.json`（2012 文件；注意与上轮另一份 2012 时点不同，不可混用）+ `acceptance-status.z`（66144 B / 1252 项 / `8354f1ce…23e86`）。开工核对已全过（本轮仓外 `preimages/90-opening-verify.json`）；七文件本轮真前像已存本轮仓外 `preimages/`（`seven-files-preimage.json`）。

### 14.1 目标与两种取舍

- **取舍一（add 与 commit 分层）**：保留「助手不主动 add migrations 审计」的正确部分；删除「审计不在任何自动提交路径范围内/绝不进入该次提交」的错误部分——`gitCommit`（git-service/commands.ts:149-169）在 `git add -- paths`（:160-163）后执行普通 `git commit --quiet --file -`（:165-169），无 --only/pathspec/临时 index/已有暂存隔离：提交链实际到达且 noCommit/相关 dirty 条件满足时，此前已被暂存的审计或其他文件会一起进入提交。静态调用链结论，不冒充实跑。
- **取舍二（助手存在与 v2 可达性分层）**：`SUPPORTED_SCHEMA_VERSION=1`（project-io/project.ts:12），`versionGate`/`loadLayers`（skill-cli/project.ts:372-395）在 content（content.ts:311 等）、link（link.ts:49）、publish（publish.ts:180 loadLayers）提交前拒绝合法 v2 盘面——不得泛称迁移后执行这些命令即可记录 v2 输入；build 单列分派：build.ts:65 先 `isBlockProject`（block-source.ts:31-37：schemaVersion=2 且 styleFamily 存在）→ runBlockBuild（block-build.ts:256-269 加载/检查）→ 成功后 :383 `recordInputs`——既不声称所有 v2 build 被旧版本门拒绝，也不据静态接线宣布任意迁移项目或生产资产构建成功。上轮管理令「后续命令可能记录部分迁移输入」的泛称同样按此收窄，不为符合旧文字保留错误。
- 连带纠正：「页只要在 content/ 内就会一并提交」——content work create 只点名 `[workRelative, 'content/collections.json']`（content.ts:407），link set page 只点名 `[content/pages/<pageId>.md]`（link.ts:429），逐命令逐路径；recordInputs 输入侧为三顶层级目录名（build-shared.ts:751-755，目录级 add）。「已暂存文件被卷入」的可能性另列。

### 14.2 逐文件职责（写域仍恰原七文件）

| 文件 | 本轮动作 |
| --- | --- |
| matrix.json | T-G06-01（补 add/commit 分层 + v2 可达性 + 新来源）、T-G06-03（limitations 改分层表述）、T-G06-04（三条路径重写为版本门可达性分层）、T-G06-06（补可达性分层；来源行号统一 701-764）、minimalGaps.Q06（收窄泛称）；历史表述若保留标注「已被本轮证据收窄」 |
| plan.md | §5.2 G06 相关行同步；§13.1 相应点标注被 §14 收窄；本节 §14 |
| evidence.md | §4 表补新锚点行；新增本轮实跑回执节 |
| handoff.md | §2.2 重写（分层口径）；§5 验收入口更新 |
| 手记 | §2.1 同步；补本轮卡点 |
| ROADMAP.md | 仅 §2 本片段口径更新 |
| README.md | 仅官方索引，幂等 |

产品、测试/helpers/fixtures、仓内脚本、旧矩阵、包锁、冻结规格/ADR/ARCHITECTURE、资产/registry、memory 零写；不建树/分支/聊天/子代理/协调锁；不提交/合并/推送；旧执行包、两轮管理包、全部旧补丁与首败零覆盖。

### 14.3 原子步骤与验证命令（串行）

1. 开工核对 + 七文件真前像（已完成）→ 2. R1-A/B 反证亲核：管理 `07-r1-static-findings.json` 15 个源快照逐指纹+逐行比对（已完成，15/15）→ 3. 本节落盘 → 4. 改七文件事实材料 → 5. R2 保持：本轮仓外另名新校验器（绑定补新事实），干净+原七负向逐项归因 → 6. JSON 语法 + 七文件 scoped prettier → 7. `pnpm exec vitest run …原六文件… --reporter=verbose`（预期 6 文件/40 passed）→ 8. `pnpm check`（预期 226/3261+1、3 既有 warnings）→ 9. 官方 `--write-index` → `pnpm docs:check` → `git diff --check`（README 前后指纹核幂等）→ 10. 冻结 → 11. 生成另名 A/B 补丁（A 基准=本管理包 2012 真前像；B 基准=原 2007 继承真前像）→ 真树只 reverse-check → 仓外 `core.autocrlf=false` 普通仓双向往返（每步全视图三表全空）→ 互斥（反向一套后另一套 reverse-check 失败，如实留 EXIT）→ 12. 双基准白名单外零漂移 + 保护面 693/6678906/`e63840ce…` + 48 链接 + 包锁 + HEAD/分支 + 空暂存 + 无锁 + 冻结后零编辑复验。

不新增直接 apply/recover、Git 提交、跨机、故障或竞态探针；不跑 E2E/桌面/视觉/打包/性能/字体/资产生成/真实网络发布或额度。补丁自身 SHA 与封存结果只放仓外，冻结后仓内不回填。

### 14.4 验收清单

1. 开工核对与真前像完成 —— 是
2. 管理反证 15 源快照逐指纹/逐行亲核 —— 是
3. R1-A：add/commit 分层落入矩阵四处 + 摘要材料；「审计不主动 add / 已暂存可能卷入」分列 —— 是
4. R1-B：版本门与 build 板块分支分列（content/link/publish 拒 v2、block-build.ts:383 可达），不泛称、不反向 —— 是
5. R2 绑定防线保持，新校验器仓外另名，干净+七负向逐项归因 —— 是
6. 门禁计数精确、README 幂等 —— 是
7. A/B 新基准正确（两份 2012 不混用）、往返三表全空、互斥预检留 EXIT —— 是（仓外回执）
8. 双基准白名单外零漂移、保护面/链接/包锁/身份全过、冻结后零编辑 —— 是
9. 旧执行/管理新反证/本轮实跑三层分列，归属不变 —— 是
