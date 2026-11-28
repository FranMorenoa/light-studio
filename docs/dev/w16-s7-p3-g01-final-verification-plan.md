---
title: W16 S7 P3「G01 全入口写面整改后覆盖复核」计划
summary: 只读复核 G01 审计 65 条矩阵与原 24 行历史映射在 10 份已验收防护/整改切片后的覆盖闭合；新增覆盖对账表不改旧矩阵；不宣布 G01/S7/W16 关闭
status: draft
date: 2026-11-13
---

# W16 S7 P3「G01 全入口写面整改后覆盖复核」计划

## 1. 目标与依据

以**当前树**真实代码、G01 历史审计矩阵（65 条）与已验收切片记录为依据，
逐项复核原 24 行历史映射与全部 65 条矩阵条目是否已被以下四类之一完整覆盖：

1. **主对话验收保护实现**：条目所属写面已由带主对话独立验收记录的防护/整改
   切片收口（8 份 Studio 防护 + 模板 W01/W02 + CLI W03/W04，共 10 份记录）。
2. **只读或既有契约明确拒绝**：只读面（不改盘），或由既有锁层/schema/契约
   既有拒绝层拦下。
3. **审计确认的非源文件写入或显式例外**：构建产物、运行锁、会话记录等
   非源文件轴，或按契约显式操作（init/迁移/session）。
4. **尚未解决、证据不足或另项政策决定**：政策待决（P-A 发布边界）、无法
   实证的 unknown、或归属他项的开放问题。

本片是对 CLI 验收记录 §4 指明的「下一项管理工作：对 G01 全部受保护写入口做
汇总完整性复核，确认已验收的 Studio、模板和 CLI 切片与历史矩阵逐项闭合」的执行。
**只写管理与对账文档**：不改产品、测试、夹具、包、权限、冻结契约、ADR、
历史矩阵或先前切片文档；不宣布 G01、S7、W16 关闭或生产放行。

权威锚点（只读引用）：

- `AGENTS.md`（红线、命令面）
- `docs/ROADMAP.md` §2/§4（已验收切片链与待办）
- `docs/specs/README.md` §3/§4（依赖图与字段归属）
- `docs/adr/0078-w16-s7-p3-p4-conservative-policy.md`（D-227/D-228）
- `docs/specs/data-model.md` §11.3（只读/显式升级/退场门槛）
- `docs/specs/skill-commands.md` §12/§12.1（W16 命令面边界）
- 历史 G01 审计全套：`docs/dev/w16-s7-p3-g01-write-surface-audit-{plan,matrix.json,evidence.md,handoff.md,master-acceptance.md}` 与工作树手记
  （矩阵 SHA-256 见本轮 evidence §2，**零改动**）
- 10 份已验收切片记录：`docs/dev/w16-s7-p3-{page-version,project-write,work-collection-write,page-save-readonly,page-lifecycle,import,work-collection-delete,work-collection-create,template-write,cli-write}-guard-master-acceptance.md`

## 2. 边界与禁止事项（照抄执行令，不扩大）

- 不改产品代码、测试、夹具、包、权限、冻结契约、ADR、历史矩阵、先前切片文档。
- 不新增产品行为，不替用户做政策裁决；「未升级旧版项目是否允许发布」继续
  作为单独未决政策问题（P-A）记录，不作为本轮开工阻塞，也不在本轮回答。
- Q03、G09/Q08、Q01、P4、B-02 等保持各自归属开放。
- 若核对后仍有未覆盖或未决项，如实列出；不为形成闭环而推断其已解决。
- 允许写入范围恰五份新文档 + ROADMAP 最小同步 + README 机械重生成（见 §5）。
- 不提交、不合并、不推送；不新建工作树、分支或对话；不创建开发协调锁。
- 不运行 E2E、桌面、视觉、打包、性能、字体下载、导出发布或生成任务；
  不运行产品写入探针。验证只跑既有文档/测试入口。

## 3. 证据来源与层级

四层分开标注，沿用 G01 审计口径并在对账表逐行标注：

- `accepted-record`：主对话独立验收记录（10 份），含其中实跑的门禁与定向测试。
- `code-observed`：当前树代码逐行观察（带文件:行号；本轮新核的门位与既有审计行号复核）。
- `doc-policy`：冻结规格 / ADR 要求（D-227、data-model §11.3、skill-commands §12、studio-http）。
- `historical-reference`：历史矩阵原条目与历史记录引用（不改写、不刷新 SHA）。
- `inference` / `unknown`：无法实证处如实标注，沿用矩阵 U01/U02/U04 的边界，
  不把静态推断写成实跑。

关键事实边界（承接审计与验收记录，不得越界陈述）：

- 防护切片的 HTTP/CLI 守卫用例是已验收切片内的真实实跑；本轮不新跑产品探针。
- 合法 v2 与未来版本在多数写面由锁层或锁外读取拒绝（`versionGate` supported=1 /
  v1-only `readProject`），真实 v2 写权限未开放；门在锁内拒 v1。
- 本轮 `pnpm check` 只证明当前全量既有单测通过，不新增专项写面探针。

## 4. 逐项对账方法（五步，反向对账不沿旧行勾选）

1. **旧矩阵解析与基线核验**：解析 `w16-s7-p3-g01-write-surface-audit-matrix.json`
   （65 条、22 档案、24 行映射、coverageSummary），记录其 SHA-256 作零改动锚；
   开工核验继承清单（1955 文件逐字节）与 status 原字节（见 evidence §2）。
2. **门位复核（当前代码）**：14 条 gated 条目逐条核对门调用点在当前树在位
   （state.ts 四 save kind、content.ts 九个 InsideLock 调用点）；模板两写点
   （template.ts:212/:314 → `templateWriteVersionGate` :71）；CLI 五个
   `withWriteLock` 回调首部（content.ts:327/:541/:680/:822、link.ts:65 →
   `cliSourceWriteGate` content-shared.ts:123）。
3. **覆盖归类**：65 条逐条归入 §1 四类之一；每行列出来源 ID、端点/命令、
   旧分类（照抄）、覆盖类别、验收记录或契约依据、代码依据（文件:行号）、
   证据层级、复合子分支归属；未决/证据不足行写明原因。
4. **历史映射双向复查**：原 24 行（E01～E24）→ 精确/相邻映射逐行保留原语义
   （rowSemantics 照抄），派生反向索引核对：无原行遗漏、每个被映射 ID 存在、
   precise 非空的行逐行给出语义理由；旧矩阵原字节不动。
5. **复合写子分支逐一对账**：save 四 kind（S21～S24）、页面生命周期五路
   （S39 + S10～S13）、CLI content 六动作 11 写子分支（C12-V1/V2、C13-V1、
   C14-V1、C15-V1、C16-V1..V3、C17-V1..V3）、CLI link set 四 mode
   （C18-V1..V4）合计 15 CLI 子分支；逐子分支核对门位与验收覆盖，确认
   「整项缺子分支」类缺口不存在（对齐 H3 校验器口径的预期集合）。

## 5. 写域（恰 5 份新文档 + 2 处既有最小同步）

新增：

1. `docs/dev/w16-s7-p3-g01-final-verification-plan.md`（本文）
2. `docs/dev/w16-s7-p3-g01-final-verification-matrix.json`（新覆盖对账表，
   独立命名空间，不改写旧矩阵）
3. `docs/dev/w16-s7-p3-g01-final-verification-evidence.md`（证据与命令实录）
4. `docs/dev/w16-s7-p3-g01-final-verification-handoff.md`（交接：覆盖结论、
   残余项、未满足条件）
5. `docs/records/2026-11-13-w16-s7-p3-g01-final-verification-工作树手记.md`

既有（只允许这两处）：

- `docs/ROADMAP.md` §2 追加一段本片纪要 + §4 S7 条目内追加一句（最小同步，
  不改其他行）。
- `docs/README.md` 仅由 `node scripts/check-agent-docs.mjs --write-index` 机械重生成。

其余一切只读。发现必须改产品/契约才能继续的情形即停并报告阻断，不扩大写域。

### 对账表条目结构

每条含：`id`（沿用旧矩阵 ID，不重编）、`entry`、`oldClassification`（旧矩阵
分类照抄）、`coverageCategory`（本轮四类之一）、`acceptanceRecord`（验收记录
相对路径，适用时）、`codeEvidence`（文件:行号）、`contractAnchor`（契约条目，
适用时）、`evidenceType`（§3 五层）、`subBranches`（复合写动作子分支清单，
适用时）、`residualReason`（第 4 类条目的未决/证据不足原因，其余为 null）。

## 6. 原子步骤

1. 开工核验（已完成，证据落本轮 evidence §2）：路径/分支/HEAD、status 原字节
   （`--untracked-files=all` 62491 B / 1195 NUL / SHA `d79e7d6c…` 与继承证据
   `source-status-final.z` 逐字节一致）、1955 文件逐 bytes/SHA 对照仓外
   `accepted-current-manifest.json`（1955/1955 零漂移）、根部无开发协调锁、
   继承回执 `next-tree-bootstrap-receipt.json`（allFilesMatch/statusMatchesSource/
   lockMatchSource 均 true）。
2. 写本计划 → §8 自检。
3. 对账执行（§4 五步），事实先落仓外脚本派生，再写矩阵 JSON。
4. 写 evidence / handoff / 手记三份文档。
5. ROADMAP §2/§4 最小同步 → `--write-index` 重生成 README。
6. 验证批（§7），保留真实退出码与日志；首败保留原时点，串行复跑。
7. 封存终态：五份新文档 + 两处既有同步的前像备份仓外、文件清单 bytes/SHA、
   回滚补丁（真树 `git apply --reverse --check` + 仓外副本往返）。
8. 交付汇报交主对话独立验收；不自行宣布 G01/S7/W16 关闭或生产放行。

## 7. 验证命令

至少运行并记录（保留实际退出码与日志，不覆盖既有日志；日志另名仓外）：

- `pnpm check`
- `node scripts/check-agent-docs.mjs --write-index`
- `pnpm docs:check`
- `git diff --check`
- 仓外对账脚本：旧矩阵解析 / 新表 65 条 / 24 行映射双向 / 15 CLI 子分支集合
  / 分类统计对账 / 新旧表 ID 交集一致性

若遇测试残留或宿主环境问题：先保留首败证据，按仓库规则处置并串行复跑；
不把环境失败记成产品通过。

## 8. 回滚方式

- 五份新文档：直接移除即回滚（新文件，无前像）。
- ROADMAP/README 两处既有文档：前像 bytes/SHA 备份仓外；回滚用前像逐字节
  还原（不用 reset/clean/checkout/restore/HEAD 覆盖）。
- 另封一套本轮回滚补丁（只含本轮 hunk 与 5 新增文件），真树
  `git apply --reverse --check` 实测 + 仓外独立副本往返验证；回执落仓外，
  不嵌入补丁自身 SHA。
- 回滚基线：本轮开工视图（1955 文件，status 原字节 `d79e7d6c…`）。

## 9. 验收清单（自检）

- [x] 目标与边界照抄执行令且不扩大；四类覆盖词表先于结论。
- [x] 方法从当前代码门位反向核对，不沿旧行勾选。
- [x] 写域恰 5 新 + 2 处既有允许面；历史矩阵旧文件零改动。
- [x] 65 条逐条归类、每条有验收记录或代码/契约依据；未决与 unknown 如实标注。
- [x] 24 行双向映射完整、precise/adjacent 语义保留原状。
- [x] 复合写子分支（save 4 kind、页面生命周期 5 路、CLI 15 子分支）逐一对账。
- [x] 证据分层：已验收实跑 / 静态代码 / 契约 / 历史引用 / 推断分开。
- [x] 不宣布 G01/S7/W16 关闭或生产放行；P-A 等保持归属开放。
- [x] 验证与回滚要求见 §6/§7/§8。

## 10. R1～R4 返修计划（2026-11-13 追加；主对话独立验收 findings 的返修执行计划）

返修基线：主对话验收快照 1960 文件逐 bytes/SHA 零漂移（本执行对话已实核，
status 原字节 62793 B / 1200 项 / SHA `e7d8afef…` 与 `acceptance-status.z`
一致）；七文件真前像已由主对话封存仓外
`…w16-g01-final-master-acceptance-20261113/repair-preimages/`（哈希与当前树
逐文件一致，本对话复核）。候选结论方向不变；产品/测试/夹具/包/冻结规格/
ADR/历史矩阵/先前切片与验收记录零改动；旧日志与旧补丁保留。

### R1 回滚补丁重封（流程错误修正）

- 承认事实：旧补丁 `a3522d75…` 打包的是「待填」时点的 evidence 前像，对当前
  真树逆向预检 EXIT 1、仓外正向仅 6/7——旧 7/7 往返只适用旧时点，不适用
  当前终态；旧补丁与旧回执保留，标注失效边界。
- 流程改为：**先定稿全部仓内文档 → 再另名重封**；仓内只引用仓外回执位置，
  不写包含自身文档的补丁 SHA；封存后零仓内编辑（凭据见仓外 repair-receipt.json）。
- 两套新独立补丁（互斥选择，不串用）：
  - **A 仅撤本次返修**：基准 = 返修真前像（repair-preimages 七文件）→
    返修终态；逆向应用回到验收快照 1960 视图。
  - **B 撤完整覆盖复核片**：基准 = 原 1955 继承基线（原 ROADMAP/README 前像
    + 无五新文档）→ 返修终态；逆向应用回到继承基线视图。
- 每套验证：真树 `git apply --reverse --check` EXIT 0（不实际应用）；仓外
  `core.autocrlf=false` 草稿仓实际逆向还原前像/移除新增、正向逐字节等于
  返修终态；回执记真实时间/bytes/SHA/全部源视图/EXIT。

### R2 类别 2 词表修正（源文件轴 ≠ 不改盘）

- 类别 2 定义改为「源文件轴只读（构建/导出等在产物、运行锁、运行痕迹、Git
  轴可能有写，按旧审计五轴档案的 source-only / all-axes 区分）」；明确 G01
  关注源文件轴。
- S26/C04/S28/C19 条目补 `readonlyScope`（source-only）与旧档案引用
  （writeProfiles 五轴），保留旧分类 readonly 不改；消除与类别 3（非源文件
  写入）的语义冲突。
- 不引入新政策、不把「非源写入」说成「不改盘」、不为维持统计硬改分类。

### R3 统计与来源统一（真源派生，历史时点分开）

- 验收记录三口径分列：切片记录文件 10（数组）、类别 1 实际直接引用 9 份
  （page-version-guard 为 G02 残余基础片，未被本表条目直接引用）、审计引用
  锚 1；`acceptanceRecordsTotal` 不得混成 11。
- 本轮抽查统一为 **15 个 ID**（S01/S05/S06/S07/S15/S18/S19/S25/S26/S28/S31/
  C02/C04/C10/LG01）：矩阵 spot 标记补 S26 成 15、候选 statement 的 16 改 15、
  evidence 表 15 行逐 ID 与之一致。
- S38/S40 创建守卫：**验收终态 24**（创建片验收 R1 后守卫 23→24、定向
  103 通过）；23 仅标注为交付时点历史数。
- C02 依据纠正：`psb check` 走 `commands/check.ts:113` `isBlockProject` 分派
  → 经典路径 `:116` `loadLayers`（内部 versionGate → project.ts 版本门）；
  `content.ts readGate` 属 C10/C11，不挂 C02。
- 「5」仅指 5 个 `withWriteLock` 锁回调（C13/C15 共用 runTrashCommand、
  C16/C17 共用 runHideOrRestore）；源写命令动作是 **7**（content 6 + link 1），
  子分支 15。逐条核对其余历史计数引用防同类串线；不改历史材料。

### R4 只读校验器与探针持久化（另名，可复现）

- 仓外另名保存完整**只读**校验器与独立探针 runner（不写仓内矩阵）：读旧矩阵、
  新矩阵与命令源（args.ts/program.ts/routes.ts/content.ts/link.ts/check.ts）
  派生完整 ID/类别/统计/映射/变体预期集合，真源与派生值互核，核验接受全量
  当前对象而非只查字段存在。
- 负向至少 6 项 + 干净对照：整条删除、门证据清空、统计篡改、**同数量假变体
  替换**（真删一变体补同数假 ID）、**整项缺变体**、坏映射引用；与字段级缺失
  分列报告。
- 保存每条命令、输入文件 SHA、EXIT、stdout/stderr 与干净对照输出；找不到的
  历史内联输出如实标注「未封存」，不后造历史；新运行写成返修证据。

### 返修验证顺序

文档定稿 → 仅写域 prettier → 官方 `--write-index` → 只读校验器与负向/干净
对照 → `pnpm check`（`CODEBUDDY_SAFE_DELETE_ENABLED=0`，仅本次命令）→
`pnpm docs:check` → `git diff --check` → 全树/保护面/锚点复核 → 两套补丁
封存与实际往返。保留首败；命令与日志不覆盖；若文档再编辑则重跑必要门禁并
另名重封，不再以旧 7/7 当当前保证。

### 返修自检清单

- [x] 七文件真前像已核（repair-preimages 与当前树逐文件一致）。
- [x] R1 两套补丁各过真树逆向预检与仓外实际往返；仓内不嵌自身补丁 SHA；
      封存后零仓内编辑。
- [x] R2 词表与 S26/C04/S28/C19 scope 修正；旧矩阵零改动。
- [x] R3 三口径分列（10/9/1）、抽查 15 逐 ID 统一、S38/S40 终态 24、
      C02 链路纠正、7 动作与 5 回调分列。
- [x] R4 只读校验器与 6 负向 + 对照持久化可复现，历史缺失输出标注未封存。
- [x] 不改产品/测试/历史矩阵/先前材料；不宣布 G01/S7/W16 关闭或生产放行。

## 11. F1 最小返修计划（2026-11-13 第二次追加；R1～R4 复验 findings 的 F1 执行计划）

返修基线：主对话 reacceptance 快照 1960 文件逐 bytes/SHA 零漂移（本执行对话
实核），status 原字节 62793 B / 1200 项 / SHA `e7d8afef…` 一致；新旧矩阵、
旧校验器（`719eaff2…`）与 r4b 七文件真前像逐项核验吻合。R1 两套补丁（A
103418 B / B 152190 B）、R2/R3 实质修正与全部门禁已由主对话独立核实通过，
不重新否定。本片只修 R4 四个可复现漏检（F1）及必要文档同步；不改产品、
测试、旧矩阵与数据已正确的仓内矩阵。

### F1-A 反向索引完整对照（不核计数了事）

从旧矩阵 `historicalMapping.map` 的 precise/adjacent 正向关系派生完整反向
关系（条目 → 历史行集合，含重复检测），与新表
`historicalMappingBidirectional.reverseIndex` **逐键、逐行集合**对照：
键集合必须相等、每键集合必须完全相等；未知历史行（如 E99）、缺失/多余
关系、重复项一律拒绝。

### F1-B composite 三组纳入规范集合核验

`compositeWriteSubBranches` 的 saveFourKinds、pageLifecycleFivePaths、
cliContentVariants 三组全部核验：规范集合从旧矩阵受门条目（S21–S24、
S39+S10–S13）与旧矩阵 variants（15，已与命令源结构计数互核）派生；
entries 层 `subBranches` 与 composite 层两处同时核验、互核一致；
逐 id 精确对照（非仅存在/长度）：空组、同数量假 ID（C18-V4→C18-FAKE）、
重复、缺项一律拒绝；保留既有真源门位派生，不引入魔法常量。

### F1-C 统计旧字段纳入对账

`coverageSummary.acceptanceRecordsTotal` 必须等于 `acceptanceRecords`
数组长度并等于 `acceptanceRecordFiles`（三口径另两字段同核），全部从真实
列表派生，不为错误值加黑名单。

### F1-D 证据与小口径同步

- 原 runner 实际 7 项负向（P1–P7，含整条假 ID 替换）；evidence/handoff/
  手记的「6 项」纠正，按**历史 7 项 / F1 新增 4 项 = 11 项 + 干净对照**
  分列，不后造旧日志、不把新通过追认为旧版覆盖。
- 撤销/收窄超出旧版已实现范围的「全量对象核验」表述：如实描述旧版覆盖
  （entries 层变体、映射计数、三口径新字段）与 F1 版补足范围（反向索引
  逐键对照、composite 三组、summary 旧字段）。
- 新校验器/runner 另名保存（`verify-g01-coverage-f1.mjs` /
  `probe-g01-f1.mjs`），旧 `verify-g01-coverage.mjs`/`probe-g01-negative.mjs`
  与七负向记录原样保留。

### F1 验证顺序与补丁

文档定稿 → 仅允许域 prettier → 官方 `--write-index` → 新 validator（干净
对照 EXIT 0）+ 新 runner（11 负向全非零）→ `CODEBUDDY_SAFE_DELETE_ENABLED=0
pnpm check` → `pnpm docs:check` → `git diff --check` → 1960 文件 / status
原字节 / 七白名单差异 / 保护面 / 锚点复核 → 两套新补丁另名重封：
**C 仅撤 F1**（基准 = r4b 七文件真前像）、**D 撤整片 v2**（基准 = 原 1955
继承基线，沿用原 B 经核基准）；A/B 保留为本轮前有效历史对象。每套真树
逆向预检 + 仓外草稿仓实际往返；回执记时间/bytes/SHA/源视图/EXIT；仓内只
引用回执路径。补丁后任何交付文件再编辑即重新封存重跑。

### F1 自检清单

- [ ] 现场/快照/锚点/r4b 前像全部核验吻合。
- [ ] 新校验器 A/B/C 三漏检全补，四坏输入（或同款构造）非零拒绝。
- [ ] 11 负向 + 干净对照全过；旧脚本/日志/探针/补丁/回执原样保留。
- [ ] handoff/evidence/手记/ROADMAP 口径同步（7 项历史 + 4 项新增；「全量
      对象核验」收窄为已实现范围）。
- [ ] C/D 补丁另名封存、往返全过；仓内不嵌补丁 SHA；封存后零仓内编辑。
- [ ] 不改产品/测试/旧矩阵/先前材料；不宣布 G01/S7/W16 关闭或生产放行。
