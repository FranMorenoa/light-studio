---
title: W16 S7 P3「G01 全入口写面整改后覆盖复核」证据
summary: 开工核验实录、门位复核与只读抽查行号、对账脚本核验与负向探针、验证批命令与退出码、边界声明
status: draft
date: 2026-11-13
---

# W16 S7 P3「G01 全入口写面整改后覆盖复核」证据

## 1. 证据层级口径

沿用 G01 审计四层口径并区分五类，逐条在对账表 `evidenceType` 标注：

1. `accepted-real-run`：10 份已验收切片记录中主对话实跑的门禁与定向测试
   （历史实跑，本轮不重跑）。
2. `code-observed`：本轮在当前树逐行观察（文件:行号，见 §4）。
3. `doc-policy`：冻结规格 / ADR 要求（D-227、data-model §11.3、skill-commands §12）。
4. `accepted-audit-reference`：G01 审计片（2026-11-11 已验收）的 code-observed
   引用；本轮只对这些做抽查复核（14 条，见 §4.2），不逐行重审计。
5. `inference` / `unknown`：无法实证处如实标注；本轮未消除任何 unknown
   （U01/U02/U04 沿用旧边界，U03 已在 H1 轮消除）。

## 2. 开工核验实录（2026-11-13）

| 项 | 观察值 | 结论 |
| --- | --- | --- |
| 工作树路径 | `E:/project/code/Photography/w16-s7-p3-g01-final-verification` | 与执行令一致 |
| 分支 | `feat/w16-s7-p3-g01-final-verification` | 一致 |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0` | 一致 |
| Git 状态原字节 | `git status --porcelain=v1 -z --untracked-files=all`：62491 B / 1195 NUL / SHA-256 `d79e7d6c0e6afa74214d6e65c9833032d4936b1dca38e18c48ac68bd5de1b345` | 与继承证据 `source-status-final.z` 逐字节一致（statusMatchesSource） |
| 文件清单 | 对照仓外 `accepted-current-manifest.json`：1955/1955 逐文件 bytes/SHA 零缺失、零漂移 | allFilesMatch |
| 继承回执 | `next-tree-bootstrap-receipt.json`：基线命令 installFrozen/docsCheck/diffCheck/pnpmCheck 全 EXIT 0；216 文件 3181 passed + 1 skipped | 继承核验成立 |
| 依赖 | `package.json` / `pnpm-lock.yaml` SHA 与源树一致（回执 lockMatchSource/packageLockMatchSource） | 未引入依赖变化 |
| 根部协调锁 | 遍历根部目录无 `.lock` 协调锁 / keeper / heartbeat（`pnpm-lock.yaml` 为依赖锁文件，非开发协调锁） | 未创建、未触碰 |
| 开工证据目录 | `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-cli-master-acceptance-20261112-f15b48/` | 在位可读 |

说明：继承树 CLI 写防护片已把 CLI 写动作接入 `cliSourceWriteGate`，因此
7 个源写命令动作（content 6 + link set 1，15 个写子分支；对应 5 个
`withWriteLock` 锁回调——C13/C15 共用 runTrashCommand、C16/C17 共用
runHideOrRestore，动作数 ≠ 回调数）的当前实现与审计矩阵
「implementation-gap」分类已不同；
本轮不改写旧矩阵（历史事实），在其上以 `oldClassification` 照抄 + 新列
覆盖类别的方式记录这一收敛，见矩阵 `note` 与交接 §2。
（R1～R4 返修轮纠正：本段初版误写「5 个源写命令动作」，5 是锁回调数量。）

## 3. 旧矩阵零改动锚

- 文件：`docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json`
- 字节：127637 B；SHA-256 `c3c9cb360279ef37c6b0c4fecefeb8e9a8a8cf65771cb26ea2f16a5250cf9bba`
- 前像备份：仓外 `%TEMP%/w16-g01-final-preimages/audit-matrix.json`（同哈希）
- 本轮终态复验见 §6。

## 4. 本轮代码观察（code-observed）

### 4.1 版本门位复核（类别 1 的 23 条）

四组门全部在当前树在位，调用点与归属函数逐点核对：

- **Studio content.ts**（helper `contentWriteVersionGate` 定义于 `content.ts:1826`），
  九个锁内首个业务步骤调用点：
  `:427` createWorkInsideLock（S38）、`:600` deleteWorkInsideLock（S08）、
  `:657` createCollectionInsideLock（S40）、`:742` deleteCollectionInsideLock（S09）、
  `:804` createPageInsideLock（S39）、`:990` duplicatePageInsideLock（S11）、
  `:1326` updatePageStructureInsideLock（S12）、`:1575` updatePageAddressInsideLock（S13）、
  `:1722` deletePageInsideLock（S10）。
- **Studio state.ts**（`v2WriteGateFailure` 定义于 `:680-697`）：
  `:721` applyEntityPatch kind=work（S23，读实体前）、`:777` kind=page
  （S22，页面 schema 成功后、写盘前）、`:807` applyCollectionPatch（S24，读表前）；
  `applyProjectPatch`（`:609-628`）内联门 `current.value.kind !== 'v2' →
  precondition/invalid-state`（S21，先于导航槽位校验与任何落盘）。
- **template.ts**：`templateWriteVersionGate` 定义于 `:71-89`；`:212` 换版锁回调
  首部（S34，拒绝 path `project.json`）、`:314` 复制锁回调首部（S33，拒绝 path
  `templates/<to>`），均先于 mkdir/mkdtemp/cp。
- **CLI**：`cliSourceWriteGate` 定义于 `packages/skill-cli/src/commands/content-shared.ts:123`
  （非 v2 → precondition/invalid-state/`project.json`，退出 2；读盘抛错 → env/io-error）；
  五个 `withWriteLock` 回调首个业务步骤调用：
  `content.ts:327` runWorkCreate（C12，覆盖 single/series 两变体）、
  `:541` runTrashCommand（C13/C15 共用）、`:680` runCollectionCreate（C14）、
  `:822` runHideOrRestore（C16/C17 共用）、`link.ts:65` link set
  （先于 `:73` 四 mode switch，C18）。

### 4.2 只读/拒绝条目抽查复核（类别 2，共 15 个 ID）

逐 ID 清单（与矩阵 `thisRoundSpotCheck` 标记 15 个一致；返修轮 R3 统一口径，
初版「14 条」漏计 S26、「候选结论 16」为笔误，均以本表 15 ID 为准）：
S01、S05、S06、S07、S15、S18、S19、S25、S26、S28、S31、C02、C04、C10、LG01。

| 条目 | 本轮观察 |
| --- | --- |
| S01 | `routes.ts:108-115`：`/api/events` 仅 GET 放行，`openEventStream` 无写调用 |
| S05 | `content.ts:200-213`：`readEntityContent` 直接读实体文件，不走 loader，无写 |
| S06 | `content.ts:214-266`：同上（page 实体读取），无写 |
| S07 | `content.ts:267-282`（readAssetDetail）→ 容错 loader，只读链 |
| S15 | `state.ts:339-355`：open 容错读，无写 |
| S18 | `routes.ts:535-539`：`/api/state` 只读信封，无写 |
| S19 | `content.ts:341-352`（readLibrary）→ 容错 loader，只读链 |
| S25 | `state.ts:5-6` 注释与 `:48-49` 导入：复用 `runCheck`，检查端点无源文件写 |
| S26 | `state.ts:48-49` 复用 `runBuild`：源文件轴只读（readonlyScope=source-only，产物/锁轴见旧档案 PF-STUDIO-BUILD） |
| S28 | `export.ts:57-58`：`mkdir exports/` 先于 `runExport`——源文件轴只读但产物/目录轴有痕迹（readonlyScope=source-only，PF-STUDIO-EXPORT） |
| S31 | `lock.ts:261-278` `resolveWritePermission`：purpose≠project 要求文档为 v2，v1 在锁层拒；锁内二次拒（compositions.ts） |
| C02 | `commands/check.ts:113` `isBlockProject` 分派 → 经典路径 `:116` `loadLayers`（内部先跑 `versionGate` → project.ts 版本门）；无源文件写。`commands/content.ts readGate` 属 C10/C11，与本条无关（返修轮 R3 纠正：初版误挂） |
| C04 | `commands/build.ts` / `block-build.ts` 无 `writeProject`/`writeTextAtomic` 调用（grep 零命中）；readonlyScope=source-only（产物 dist 与 Git 输入侧记录有值，PF-CLI-BUILD） |
| C10 | `commands/content.ts:116-126` `readGate`：`versionGate` + isProjectRoot，无写 |
| LG01 | `compose-site.ts:91-96` `system.legacy-module` 载体在位；legacy 读取面未删除 |

上表 15 个 ID 为本轮实际抽查集合。C19（`psb export`）同样属类别 2 但未列入
本轮抽查：其源文件轴只读、产物 zip 轴有值（readonlyScope=source-only，
PF-CLI-EXPORT，永不取锁 `program.ts:113-114`），scope 与档案引用已由矩阵
条目透传旧档案；本轮不冒充对它的实测。

### 4.3 类别 3 / 4 的契约锚

- S17 迁移 apply、C01 init、C06/C08/C09 session：`skill-commands.md` §5/§12/§12.1
  显式命令面；升级显式确认（D-227-2）。
- R01/R02：`.studio/session.json` 与 `.lock` 为契约内运行痕迹（非源文件轴）。
- L01/L02：库导出面不构成产品入口（审计已核无产品调用方；本轮未新增产品代码）。
- S27/C05（P-A）：`ADR-0078` D-227-3「不得把未升级 v1 的发布实现为默认行为」，
  「是否算默认行为」归 P3 发布分派政策——本轮不裁决。

## 5. 对账脚本核验与负向探针

### 5.1 交付轮（历史时点；其内联输出未封存，如实标注）

交付轮使用仓外生成器 `…w16-g01-final-scripts/build-coverage-matrix.mjs`
（会写仓内矩阵，属构建工具、不是只读校验器）；15 项复核与 4 项负向探针为
一次性内联脚本，**其原始 stdout/stderr 未以可复现形式封存**（R4 findings
指出：所引目录中找不到对应输出文件）——如实标注为「未封存」，不后造历史
日志。其结论仅作历史时点记录：

1. entries=65；ID 唯一；分类 23/31/9/2；summary 与条目派生值对账。
2. 历史 24 行（61 引用）；反向索引 52 ID；未映射 13 条与旧矩阵
   `beyondOriginalRows` 一致。
3. CLI 15 变体门位；save 四 kind、生命周期五路门位。
4. 验收记录路径在列；类别 1 每条有验收记录与代码依据；类别 4 每条有残余原因。

负向 4 项（整条删除/门证据清空/统计篡改/同数量假变体替换）当时全部拒绝；
统计篡改探针首跑 FAIL-NOT-DETECTED（首版只比较常量），补「统计块=条目派生
值」强制对账后通过——首败事实保留。其中「假替换」探针当时的输出
`variant total mismatch` 只证明数量下降被检出，**不能证明同数量集合校验**
（R4 findings）；同数量假替换的完整校验由返修轮探针补足（下节）。

### 5.2 返修轮（持久化只读校验器与探针，可复现）

R1～R4 返修轮另名持久化只读校验器 `verify-g01-coverage.mjs` 与探针
runner `probe-g01-negative.mjs`（仓外返修脚本目录；只读仓内文件，不写
仓内矩阵；本轮已封 SHA `719eaff2…` 原样保留）。其核验范围如实陈述：
从旧矩阵、新矩阵与命令源（args.ts/program.ts/routes.ts/
content.ts/link.ts/check.ts）真源派生 ID/类别/统计/映射计数/变体预期集合，
覆盖 entries 层变体、映射**计数**与三口径新字段——**未**覆盖反向索引逐键
对照、composite 三组与 summary 旧字段（初稿「接受全量当前对象」的表述
超出实际已实现范围，F1 复验发现四个可绕过漏检后据此收窄）。负向实际
**7 项**（初稿误写 6 项，已纠正）：整条删除、门证据清空、统计篡改、
**同数量假变体替换**（真删 C16-V3 补同数假 ID 保持总数）、**整项缺变体**
（整删 C16 保持其余）、坏引用（验收记录挂不存在文件）、整条假 ID 替换
（S40→S40X 保持 65）——当时全部拒绝；每条命令、输入文件 SHA、EXIT、
stdout/stderr 保存于仓外返修日志（`verify-run.log`、`probe-run.log`）。
其中「假替换」当时输出 `variant total mismatch` 只证明 entries 层数量
下降被检出，不能扩张为复合汇总层同样被校验（F1 findings）。

### 5.3 F1 补漏轮（R4 复验四漏检的修正，另名可复现）

主对话 F1 复验用四个仓外单点坏输入绕过旧校验器（reverseIndex 混入 E99、
pageLifecycleFivePaths 置空、composite C18-V4→C18-FAKE 保持总数、
acceptanceRecordsTotal 10→11——**当前仓内矩阵数据本身正确，未被污染**）。
F1 轮另名持久化新校验器 `verify-g01-coverage-f1.mjs` 与新 runner
`probe-g01-f1.mjs`（旧脚本/日志/探针/补丁/回执原样保留，不覆盖）：

- **F1-A**：反向索引从旧矩阵正向关系派生完整反向关系，与新表
  `reverseIndex` **逐键、逐行集合**对照（键集合相等、每键集合完全相等、
  未知历史行/缺失/多余/重复全拒），不再只核计数。
- **F1-B**：`compositeWriteSubBranches` 三组（saveFourKinds、
  pageLifecycleFivePaths、cliContentVariants）全部纳入规范集合核验——
  规范集合从旧矩阵受门条目（S21–S24、S39+S10–S13）与旧矩阵 variants
  （已与命令源结构计数互核）派生；entries 层与 composite 层两处同核；
  空组、同数量假 ID、重复、缺项全拒。
- **F1-C**：`acceptanceRecordsTotal` 必须等于 `acceptanceRecords` 列表
  长度并等于 `acceptanceRecordFiles`，从真实列表派生。
- 实测：干净对照 EXIT 0；**11 项负向（历史 7 + F1 新增 4）全部 EXIT 1
  拒绝**；主对话四个坏输入文件逐一以 override 实跑均 EXIT 1。输入 SHA、
  EXIT、stdout/stderr 见仓外 F1 日志（`f1-verify-run.log`、
  `f1-probe-run.log`）与 `f1-receipt.json`。

## 6. 验证批（命令实录）

| 命令 | 退出码 | 备注 |
| --- | --- | --- |
| `pnpm check`（第 1 轮） | 1 | **首败如实保留**：Prettier 在本轮新文件 `matrix.json` 格式不合格（1 空格缩进）即失败退出；类型 `tsc`、依赖边界 `depcruise`（323 模块 1290 依赖零违规）已通过，lint 仅 3 条既有 warning，单测未执行到。首败日志 `pnpm-check-run1.log` 保留仓外 |
| `pnpm check`（第 2 轮，`--write` 修复自身新文件格式后串行复跑） | 0 | **216 文件 3181 passed + 1 skipped**；lint 仅 3 条既有 warning；与继承基线计数一致 |
| `pnpm check`（第 3 轮，§8 封存材料落定后终态确认） | 0 | 216 文件 3181 passed + 1 skipped |
| `node scripts/check-agent-docs.mjs --write-index` | 0 | 10 规则全过；`docs/README.md` 机械重生成（+144 行索引） |
| `pnpm docs:check` | 0 | 10/10 规则通过 |
| `git diff --check` | 0 | 无输出 |
| 对账脚本 15 项核验 + 4 负向探针 | 0 | 15/15 PASS、4/4 拒绝（见 §5；统计对账首败已修） |

格式修复只涉及本轮新写的 `matrix.json`（Prettier 重排后语义复验不变：65 条 /
23-31-9-2 / 15 变体 / 13 未映射 / 核验与负向探针重跑全过）。

### 6.1 R1～R4 返修轮验证批（定稿后实跑，逐命令 EXIT 见仓外回执）

按返修计划 §10 顺序在全部文档定稿后实跑：仅写域 prettier → 官方
`--write-index` → 只读校验器 `verify-g01-coverage.mjs` 与负向 7 项/干净对照
→ `pnpm check`（`CODEBUDDY_SAFE_DELETE_ENABLED=0`，仅本次命令）→
`pnpm docs:check` → `git diff --check` → 全树/保护面/锚点复核 → 两套补丁
封存与实际往返。逐命令真实退出码、日志文件名、输入 SHA 与时间记录于仓外
`repair-receipt.json` 与返修日志目录；**本节不回填退出码**——回填会形成
「封存后再编辑」循环（R1 禁止项）。pnpm check 现基线 216 文件 3181 passed +
1 skipped、3 条既有 lint warning（代码未改，实测为准）。

### 6.2 F1 补漏轮验证批（另名新校验器/runner，逐命令 EXIT 见仓外回执）

按 F1 计划 §11 顺序：文档定稿 → 仅允许域 prettier → 官方 `--write-index`
→ 新只读校验器 `verify-g01-coverage-f1.mjs`（干净对照）+ 新 runner
`probe-g01-f1.mjs`（**11 项负向 = 历史 7 + F1 新增 4，全部非零拒绝**；主
对话四个坏输入文件逐一 override 实跑均非零）→ `pnpm check` →
`pnpm docs:check` → `git diff --check` → 1960 文件 / status 原字节 / 七
白名单差异 / 保护面 / 锚点复核 → **C 仅撤 F1 / D 撤整片 v2** 两套新补丁
另名封存与实际往返（A/B 保留为本轮前有效历史对象）。逐命令真实退出码、
日志与输入 SHA 记录于仓外 `f1-receipt.json`；本节不回填退出码。

## 7. 终态封存与回滚（返修轮 R1 重封取代交付轮封存）

- **交付轮封存已成历史材料**：交付轮曾封一套补丁与其回执（仓外
  `%TEMP%/w16-g01-final-rollback/`）。主对话验收 findings R1 证实该补丁
  打包的是「待填」时点的 evidence 前像，对当前真树逆向预检不通过、仓外
  正向仅 6/7——**只适用其生成时点，不适用当前终态**；旧补丁与旧回执原样
  保留于仓外，其 bytes/SHA 等细节见旧回执，本文件不转录（避免仓内嵌包含
  本组文档的补丁摘要）。
- **返修轮两套新独立补丁**（另名封存于仓外返修目录，互斥选择、不串用）：
  - **A 仅撤本次返修**：基准 = 验收快照七文件真前像（主对话
    `repair-preimages/`）→ 返修终态；逆向应用回到验收快照 1960 视图。
  - **B 撤完整覆盖复核片**：基准 = 原 1955 继承基线（ROADMAP/README 原前像、
    无五新文档）→ 返修终态；逆向应用回到继承基线视图。
  每套均经真树 `git apply --reverse --check` 预检（不在真树实际应用）与
  仓外 `core.autocrlf=false` 草稿仓实际逆向还原前像/移除新增、正向逐字节
  等于返修终态；真实时间、bytes、SHA、全部源视图与 EXIT 记录于仓外
  `repair-receipt.json`。**本组交付文档不记录两套补丁的自身 SHA**——补丁
  包含本组文档，仓内转录会形成「生成后编辑」循环（R1 禁止项）。
- **返修轮终态对账**（数字以封存前最后一次全树复算为准，见仓外回执）：
  全量非忽略文件 1960 = 继承基线 1955（逐 bytes/SHA 零漂移）+ 5 份本轮
  新文档；ROADMAP/README 两处预期修改含返修轮事实同步（抽查 15、守卫 24
  等口径）。
- **新表返修终态**：`matrix.json` 61136 B，SHA-256
  `e14f687d80b87bf215be23d43c6532f107b28871b944125f80a447344a757c8b`
  （R1～R4 修正重生成 + Prettier 后；旧矩阵 SHA `c3c9cb36…` 不变）。
- **仓外材料**：初轮 `%TEMP%/w16-g01-final-{logs,preimages,rollback,scripts}/`；
  返修轮 `%TEMP%/w16-g01-repair-{logs,scripts}/` 与验收快照目录
  `…w16-g01-final-master-acceptance-20261113/`。
- 回滚目标：A → 验收快照视图；B → 继承基线视图；全程不使用 reset/clean/
  checkout/restore/HEAD 覆盖，不在真树实际应用补丁。

## 8. 边界声明

- 本轮（含返修轮）零产品代码/测试/夹具/包/权限/冻结契约/ADR 改动；旧矩阵
  与全部先前切片文档零改动（旧矩阵 SHA 复验见 §3）。
- 未运行 E2E、桌面、视觉、打包、性能、字体下载、导出发布、生成任务；
  未运行任何产品写入探针（无新鲜 HTTP/CLI 写行为观察）。
- 未提交、未合并、未推送；未新建工作树/分支/对话；未创建或触碰任何协调锁。
- P-A / Q03 / G09/Q08 / Q01 / P4 / B-02 保持原归属开放；不宣布 G01、S7、
  W16 关闭或生产放行。
- 回滚材料与终态清单见交接 §7 与仓外回执（不嵌入补丁自身 SHA）。
