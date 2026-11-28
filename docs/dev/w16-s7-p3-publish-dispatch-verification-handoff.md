---
title: W16 S7 P3「发布分派边界事实核对」交接
summary: S27/C05 的已定政策、实现观察、推断/未知与设计建议分层结论；两条最小政策差额（默认行为口径、显式发布归属）连来源/推荐/替代/影响交主对话；两条整改候选与残余项保持原归属
status: draft
date: 2026-11-13
sources:
  - docs/ROADMAP.md
  - docs/specs/data-model.md
  - docs/specs/skill-commands.md
  - docs/specs/build-output.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-g01-final-verification-master-acceptance.md
  - docs/dev/w16-s7-p3-g01-final-verification-handoff.md
  - docs/dev/w16-s7-p3-g01-final-verification-matrix.json
  - docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-publish-dispatch-verification-matrix.json
---

# W16 S7 P3「发布分派边界事实核对」交接

## 1. 本片做了什么（与没做什么）

只围绕原审计/覆盖表的 **S27（`POST /api/publish`）** 与 **C05（`psb publish`）**，
把「既定政策—冻结契约—当前实现—既有测试」四层逐点对账，产出
[计划](w16-s7-p3-publish-dispatch-verification-plan.md)、
[对账表](w16-s7-p3-publish-dispatch-verification-matrix.json)、
[证据](w16-s7-p3-publish-dispatch-verification-evidence.md)、本文与
[工作树手记](../records/2026-11-13-w16-s7-p3-publish-dispatch-verification-工作树手记.md)。
对账表 23 条 = 2 主入口 + 21 派生子分支，逐条带文件/行号、调用顺序或首命中、
五轴副作用、证据层级与结论依据。

**没做**：零产品代码/测试/夹具/仓内脚本/依赖/锁文件/冻结规格/ADR/ARCHITECTURE/
旧矩阵/覆盖表/兼容矩阵/S7P4 provenance 矩阵/保护资产改动；未新增专项产品写入探针、
未实跑真实发布或网络任务；未重复 65 条全入口审计；未提交/合并/推送；
未新建工作树、分支或对话；未创建或触碰开发协调锁；不代主对话裁决政策；
不宣布 G01/S7/W16 验收通过、关闭或生产放行。

## 2. 结论分层（五类，互不替代）

| 层 | 结论 | 位置 |
| --- | --- | --- |
| **已定政策** | v1 只读方向、升级须显式确认、兼容窗口未明确前不移除旧读取入口、不得把未升级 v1 的发布/默认写入/旧资产删除实现为**默认行为**、窗口不得推定且作为发布阻断项 | PA-01～PA-08、PA-12、PA-20 |
| **实现观察** | 两入口均为**显式**触发、无自动发布；发布链全程源文件轴零写；Studio 双层信封（202 + SSE）且固定 `noCommit:true`，CLI 单层信封且 Git 默认提交；`publish` 无 v2 独立分派；合法 v1 发布可达且成功 | S27/C05 及多数派生条目 |
| **推断 / 未知** | v2 与未来版本走 `versionGate(supported=1) → version/6`、坏盘/非法结构走抛错到 `internal`、SSE 具体失败形态均为静态推断；OS 进程退出码、OS 故障与竞态、P4 拦截点标 `unknown` | 4 条 `inference-unknown`、U-01～U-04 |
| **设计建议** | `canPublish` 无 `schemaVersion` 判断，但按钮受 `runCheck('publish')` 前置检查间接约束；「v2 点击后到 `runPublish` 才失败」仅在前置检查通过且确实提交 POST 时成立（本片未验证 v2 UI 可达，UI／服务端联动 `unknown`）。是否加提示/禁用取决于政策裁决，**本片不提实现变更** | DS-01 |
| **整改候选** | 旧审计矩阵 `S27.badProjectBehavior` 与当前代码不一致（坏 JSON 先命中 `internal(stage=http)`），属档案层对账差，不是政策问题 | RC-01 / S27-BJ / S27-IS |

### 2.1 三个问题必须分开

1. **默认行为**：D-227 / §11.3-6 禁止的是「把未升级 v1 的发布、默认写入或旧资产删除
   **实现为默认行为**」；原文可证明的约束对象是这一行为，权威**未定义「默认行为」的判定口径**。
2. **显式操作**：Studio 是按钮 + 确认框，CLI 是显式命令；`§5.4` 与
   `studio-http.md §3` 已冻结定义两入口的语义与写面。原文**既没有把「显式用户操作」
   排除在适用范围外，也没有给出判定其允许/禁止的依据**；§12「不在 check 或 build 中
   偷偷写回」既不构成对 publish 的豁免，也不构成禁止。
3. **版本分派**：`build.ts` 有 `isBlockProject → runBlockBuild`，`publish.ts` 没有；
   合法 v2/未来版本被既有 `versionGate(supported=1)` 拒为 `version/6`，零写零锁。
   该缺口归 P3 已登记（E08/G04 / PA-12 / PA-20），不是本片新政策。

**因此**：不得从「默认行为」反推显式发布已获政策豁免，也不得预设所有发布入口
已被政策禁止；现有权威**不足以判定**显式 v1 发布这一情形的允许/禁止，也不足以确认
显式用户操作已被排除在范围外。解释保持未定，「政策未点名」不等于「确认排除」；
本片在裁决前不写合规、违规或显式豁免。

### 2.2 五轴与失败层两个容易写错的口径

- `source-only` 只表示源文件轴零写：合法 v1 发布同时有产物写、运行痕迹写，
  CLI 另有 Git 默认提交；`mkdir` 建目录后失败仍计产物轴副作用。
  运行锁轴须按模式分列：S27 只有普通 process（`.lock` 创建并释放）；C05 普通 process
  创建并释放 `.lock`，**合法自有 session 直接复用既有锁、不创建/不改写/不释放，锁轴零写，
  离开回调后仍保持**（`publish.ts:227-236`、`skill-cli/lock.ts:114-125`、
  `project-io/lock.ts:286-291`），产物/Git 语义不因此变成零写。`C05-MM` 锁内拒绝但尚未写盘，
  运行锁轴按模式分列（process 非零写 / 自有 session 零写），不能写成全轴零写。
  `recordInputs` 在 `withWriteLock` 回调之外执行，「锁外」不等于 session 锁已释放。
  仅代码观察，本轮未实跑 session 发布。
- 读盘抛错（`ProjectFileError` → `internal/5`）、`Result ok:false`（版本诊断）、
  `versionGate` 失败（`version/6`）是三条不同路径；Studio 还多一层
  `internal(stage=http)`。三者不合并，也不把 `EXIT_BY_ERROR_KIND` 静态表
  写成 OS 进程实跑观察。

## 3. 真正剩余的最小政策差额（交主对话）

只有 **PR-01 / PR-02** 两条需要从权威之外补政策，其余要么已定、要么是实现/档案
对账差、要么保持原归属。以下按「具体问题 / 来源 / 推荐方案 / 替代方案 / 影响」
列出，**本片不代裁决**；常规命名、记录方式与已有明确结论的事项不再要求确认。

### 3.1 PR-01：「默认行为」的判定口径

| 项 | 内容 |
| --- | --- |
| **具体问题** | D-227 / §11.3-6 的「默认行为」是指「系统自动执行发布」，还是「未升级 v1 下发布路径默认可用/默认可达」？两种读法对 S27/C05 的结论相反。 |
| **来源** | `docs/adr/0078-w16-s7-p3-p4-conservative-policy.md:41`、`docs/specs/data-model.md:398`（PA-03 / PA-08 的 `boundary.undecided`）；实现侧事实见 S27/C05 `triggerFacts`：无自动触发、无版本禁用、v1 发布路径默认可达且成功。 |
| **推荐方案（建议，非裁决）** | **建议**后续 P3 发布分派政策 ADR 先**定义「默认行为」口径**再谈收窄，并把两种读法**都保持为待决**：若口径 = 系统自动执行发布，则「两入口无自动触发」是可提交给裁决的实现观察；若 = 默认可达，则需明确收窄到什么程度（提示 / 二次确认 / 版本门 / 完全禁用）及生效条件。**本片不预先记录「不违反」或「违反」，不把任一读法写成结论；候选处置只是建议，须由主对话裁决后才生效。** |
| **替代方案** | ① 直接判定当前实现违反禁令并要求立即禁用 v1 发布；② 判定「默认可达」但暂不收窄、只登记风险；③ 把口径问题并入 Q01 兼容窗口一并裁决。 |
| **影响** | ① 会与已冻结的 `§5.4` / `studio-http.md §3`（两入口语义、写面、202+SSE、退出码）冲突，需要开 ADR 改冻结规格并连带改产品与测试，超出「只核对事实」边界；② 保留现状但把 P-A 从「未决」改成「已登记风险」，不改变任何字节；③ 会扩大 Q01 范围并拖长发布阻断项关闭。口径未定前，本片所有结论都保持 `policy-gap`，不写「合规」或「违规」。 |

### 3.2 PR-02：显式 v1 发布是否属禁令范围

| 项 | 内容 |
| --- | --- |
| **具体问题** | 用户显式点击/显式命令触发的 v1 发布，是否落在「不得实现为默认行为」的禁令范围内？权威未点名，也不能从「默认行为」反推豁免。 |
| **来源** | `docs/adr/0078-...:41`、`docs/specs/data-model.md:398`、`docs/specs/skill-commands.md:479-484`（PA-03 / PA-08 / PA-11）；实现侧 Studio 按钮 + 确认框、CLI 显式命令；契约侧 §5.4 与 `studio-http.md §3` 已定义两入口。 |
| **推荐方案（建议，非裁决）** | **建议**由主对话在 P3 发布分派政策中明确写一句：显式 v1 发布是否允许、若允许需不需要附加提示或阈值（如 `production-approved` / P4 名单）。在写明之前，两入口状态保持为「**现有权威不足以判定此情形的允许/禁止**」，既不标注豁免、禁止，也不确认「显式操作不在范围内」；本片不新增 ADR、不改发布行为，也不写合规或违规结论。 |
| **替代方案** | ① 视为已被冻结契约（§5.4 / §3）默认允许，直接关闭 P-A；② 视为政策空白期一律阻断，要求加版本门；③ 拆成 Studio / CLI 两种不同结论（两入口信封、Git 与锁外读盘本就不同，见证据 §4/§5）。 |
| **影响** | ① 等于用「契约存在」代替「政策裁决」，会把 PR-01 的口径问题掩盖掉；② 会改变已冻结契约与既有 TM-01/TM-02/TM-04 三份 v1 项目夹具测试（TM-03 无项目夹具与版本维度）的通过语义，属产品改动；③ 需要分别说明两入口，且 Studio 的 `internal(stage=http)` 与 CLI 的 `internal(stage=publish)/5` 不能合并成同一事实。 |

**归属**：两条均归「主对话（P3 发布分派政策）」，对应 P-A。
P-A 是两条发布边界残余的**内部编号**，不是要求用户重选旧项目只读方向——
旧项目只读方向已由 ADR-0078 / §11.3 固定，本片不重开。

## 4. 实现偏差 / 整改候选（不需要新政策）

| ID | 事实 | 建议 | 归属 |
| --- | --- | --- | --- |
| **RC-01** | 旧审计矩阵 `S27.badProjectBehavior` 写「`runPublish` 顶层 catch → `internal(stage=publish)`」；当前树 `state.ts:548` 在 `startPublish` 有一次锁外 `readProject`，坏 `project.json` 会先抛到 `index.ts:89-96` → `internal(stage=http)`，无 taskId、无 SSE。非法结构同层。 | 只更新档案描述或在该切片的历史对账材料中加注；**旧矩阵本轮零改动**，不改产品、不改测试。是否修档案由主对话决定。 | 主对话 |
| **DS-01** | **有条件的代码观察**：`canPublish()` 与 `PublishPanelProps` 不含 `schemaVersion`，但容器挂载即跑 `runCheck('publish')`（`PublishPanel.tsx:86-104` → `client.ts:382` → `routes.ts:592-599` → `state.ts:452-484` → `commands/check.ts:113`，v2 走 `:232-281`），其 error 诊断 / 失败信封经 `precheckFromPayload` → `canPublish` 可禁用按钮。故「v2 点击后到 `runPublish` 才失败」**仅在前置检查通过、按钮未禁用且确实提交 POST 时成立**；本片未验证任意合法 v2 UI 可达，UI／服务端联动标 `unknown`。 | 仅登记为设计建议；是否加提示/禁用取决于 PR-01 裁决，**不作为必须整改**，本片不提实现变更。 | 主对话 |

`C05` 侧无对应档案冲突：旧 `PF-CLI-PUBLISH` 对坏盘走 `internal(stage=publish)/5`
的描述与本片 `C05-BJ / C05-IS` 观察一致。

## 5. 既有测试与静态边界

四份既有测试按**项目夹具与版本维度分列**（R3 返修）：
**TM-01（24 `it`）/ TM-02（9 `it`）/ TM-04（1 条 publish）使用 typical v1 项目夹具**；
**TM-03（25 `it`）是纯 `renderToStaticMarkup` 与纯状态机，无项目夹具、无版本维度、
无真实点击**（`versionsCovered=[]`，只断言按钮 HTML 存在 / `disabled` / 文案），
不能称作「v1 夹具」。

- 有真实断言：`main()` 返回值 + JSON 信封（CLI）、真实 HTTP/SSE 202 + `task.done`（Studio）、
  真实临时夹具与真实 git、他人 `.lock` 锁矩阵、纯 UI 状态机的静态 HTML 与事件归约。
  代码层「点击 → 打开确认框而非直接发布」（`PublishPanel.tsx:124-148`）**不是测试断言**。
- **空白**：无 v2 / 未来版本 publish；无坏 `project.json` / 非法结构 publish；
  无 OS 进程退出码观察；无 Git 提交失败分支；无 UI 与服务端联动；
  无发布级前置检查链断言；无 `version` 失败形态断言；无自有 session 锁发布分支。

本片只复跑既有定向单测，不新增专项探针。U-01～U-04 保持 `unknown`；
代码观察不包装成新 HTTP/CLI 实跑；SSE 具体失败形态、OS 故障与竞态、
`production-approved` / P4 实际拦截点都不据此宣称已验证。

## 6. 残余项归属（保持原状）

| ID | 状态 | 归属 |
| --- | --- | --- |
| P-A | 本片交出事实对账材料，**不裁决** | 主对话（P3 发布分派政策） |
| RC-01 | 整改候选（档案层） | 主对话 |
| DS-01 | 设计建议（非政策豁免、非必须整改） | 主对话 |
| G04/E08 | v2 发布分派未实现且无断言测试，已登记缺口 | P3（原归属） |
| Q03 | 开放 | 原归属 |
| G09/Q08 | 开放 | 原归属 |
| Q01 | 开放（发布阻断项） | 原归属 |
| P4 | 开放 | 原归属 |
| B-02 | 开放 | 原归属 |

兼容退场、窗口时长与退场触发条件（PR-04）不在本片回答；PR-03 的
「是否/何时实现 v2 发布」也保持 P3 原归属，本片不新增政策、不提实现方案。

## 7. 写域、验证与回滚

仓内写域**恰 7 文件**：新增 4 份 `.md` + 1 份 `.json`（见 §1），
`docs/ROADMAP.md` 仅 §2 追加一段、§4.5 S7 条目追加一句，
`docs/README.md` 仅由 `node scripts/check-agent-docs.mjs --write-index` 生成。
其余全部零改动。

验证按计划 §5 串行执行（文档扫描与测试不并行）：只读校验器与负向对照 →
定向既有发布单测 → `pnpm check`（`CODEBUDDY_SAFE_DELETE_ENABLED=0`）→
scoped 格式确认与官方索引 → `pnpm docs:check` → `git diff --check` →
完整视图与保护面 → 回滚封存。实际 EXIT、计数与首败归因见
[证据](w16-s7-p3-publish-dispatch-verification-evidence.md) §9 与仓外
`receipts/verification-receipt.json`；仓内不嵌补丁自身哈希。

**R1～R4 返修轮（2026-11-14）**：按主对话独立验收 findings 只修事实材料，
无产品 / 测试 / 夹具改动。R1 把「显式用户操作」的归属与「默认行为」判定口径
保持为「现有权威不足以判定允许/禁止」，候选处置一律标**建议（非裁决）**；
R2 把 C05 运行锁轴按普通 process / 合法自有 session（复用、不取不放）分列，
S27 保持 process；R3 把 TM-03 的纯静态断言与「点击→确认框」的代码观察分列，
并补齐 `runCheck('publish')` 前置检查链、收窄 DS-01 为有条件事实；R4 另名
补独立 21 派生 ID 预期集合校验器，原 7 + 新 2 = 9 项负向与干净对照见
[证据](w16-s7-p3-publish-dispatch-verification-evidence.md) §8.1 与仓外
`repair-r1-r4/receipts/negative-r1r4-receipt.json`。PR-01 / PR-02 仍保持待决，
本轮无新增产品政策待拍板项；验收权仍在主对话。

两套互斥回滚补丁（A 仅撤本返修，基准为本轮管理 1966 快照七文件真前像；
B 撤完整发布分派事实片，基准为原 1961 继承基线）另名重封于仓外
`repair-r1-r4/rollback/`，回执位置 `repair-r1-r4/rollback/rollback-r1r4-receipt.json`；
旧 `rollback/` 保留为原片时点记录。仓内不嵌补丁自身哈希。

精确回滚以**开工真前像**为基准（不用 HEAD 替代继承前像、不含旧阶段增量），
只含本片 7 文件：真树只跑 `git apply --reverse --check`；仓外
`core.autocrlf=false` 普通实验仓实际逆向恢复两既有文件、移除五新增，
再正向逐字节等终态；bytes、SHA、时间、命令 EXIT、前后视图与回执落 `rollback/`。
收尾按 1961 清单确认白名单外零漂移、零缺失、意外新增 0、新增恰 5、
HEAD 与索引不变、无协调锁。

## 8. 候选结论（关闭权在主对话，本片不宣布）

**候选：S27/C05 的事实对账材料已交齐**——政策、契约、实现、既有测试四层
逐点对账完成；默认/显式/版本三分层已分开；五轴与失败层口径已澄清；
真正需要新政策的只剩 PR-01 / PR-02 两条（§3）。

主对话若要据此关闭 P-A，至少还需：

1. 裁决 PR-01 的「默认行为」判定口径与 PR-02 的显式 v1 发布归属（可能需新 ADR）；
2. 独立验收本片对账材料（含只读校验器、负向 runner 与补丁往返回执的复核）；
3. 对 RC-01 档案对账差与 DS-01 设计建议分别作出处置或明确不处置。

G01 最终关闭、S7/W16 终验与生产放行仍由主对话另行作出，本片不宣布。
