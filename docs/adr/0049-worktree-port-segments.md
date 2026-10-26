# ADR-0049：测试端口段按工作树错开——主检出保留 4321/4322，链接工作树确定性派生进保留段

- 状态：已接受（2026-10-26 站长拍板，B2 工作树 G2 基建片）
- 日期：2026-10-26
- 决策者：站长（产品负责人）
- 关联：`docs/dev/testing.md` §4.7（冻结，本 ADR 为修订授权载体）、`docs/adr/0047-studio-visual-regression-layer.md`（D-186，被本 ADR 增补的端口条款原结论）、`docs/ARCHITECTURE.md` §2 D-188 / §13、`playwright.visual.config.ts`、`playwright.config.ts`、`tests/visual/site-presets.ts`（端口台账）、`docs/dev/parallel-worktrees.md`、`docs/records/2026-10-25-cimaise-工作树手记.md:111-113`、`docs/records/2026-10-25-cimaise-m6-换模板与内容保留.md` §7

## 1. 背景

本机长期并行三个检出：主检出 `E:\project\code\photography-site-builder`（`main`）与两个链接工作树 `E:\project\code\Photography\studio-visual-A`（`feat/b1-visual`）、`E:\project\code\Photography\templates-b2`（`feat/b2-templates`）。三份检出带的是同一份配置：

- 视觉层 API/UI 固定 4321/4322（ADR-0047 / D-186，`playwright.visual.config.ts`）；
- e2e 固定 4319/4320（`playwright.config.ts`）；
- 公开站预设台账固定 4326-4333（`tests/visual/site-presets.ts`）。

两个口径叠加放大了冲突：测试配置一律 `reuseExistingServer: false`（端口被占直接失败，不误连别的项目——这是对的，不改）；`apps/studio/vite.config.mjs` 的 dev server `strictPort: true`（端口被占时 Vite 立即崩溃）。于是**任两会话的门禁或服务在时间上重叠，就有一方快速失败**。这不是假设，是多次实跑：

- M7 首轮门禁 `pnpm run test:visual` 退出 1，`[WebServer] $ vite --port 4322` 后 `ELIFECYCLE`（`docs/records/2026-10-25-cimaise-工作树手记.md:111-113`，裁定为并行会话瞬态占用 4322，树内零问题，复跑全绿）；
- M6 复验批同型失败**两轮**（2026-10-26，`docs/records/2026-10-25-cimaise-m6-换模板与内容保留.md:93-94`）：第一轮 4321/4322 被并行进程占用；第二轮 4319-4322 均零 LISTENING 仍失败，带占用监视器重跑全绿，定性为本工作树外的间歇性并发占用；该记录同时取证了结构性事实——`main`（e410e94）与 B1 树带同款配置同用 4321/4322，三方共用一对端口；
- M3 复验 §7-5-5、M4 复验 §5 已两次以「错峰或错端口」留主会话拍板（同文件 :94 引用）。

处置史也证明了「错峰重跑」不可持续：M4/M6/M7 复验批多轮门禁事件消耗了复验片的大量排查时间，且每次失败都与切片改动面无关、纯属并行基础设施互撞。站长 2026-10-26 拍板「按工作树错开端口段」，本 ADR 落实该拍板。

## 2. 决定（D-188）

### 2.1 原结论

ADR-0047 / D-186 与 `docs/dev/testing.md` §4.7（冻结）：视觉层 API/UI 端口**固定 4321/4322**；`playwright.config.ts` 的 e2e **固定 4319/4320**；`tests/visual/site-presets.ts` 预设台账**固定 4326-4333**（新增预设按台账顺延）。三组端口与「哪台检出在跑」无关。

### 2.2 新结论（站长 2026-10-26 拍板授权）

测试端口段按工作树身份错开，**零配置、确定性、主检出零变化**：

1. **主检出（含 CI 与任何非链接克隆）保持原值**：e2e 4319/4320、视觉 4321/4322、预设台账 4326-4333，与 2026-10-26 前行为逐字一致。判定「主检出」= `git rev-parse --show-toplevel` 等于 `--path-format=absolute --git-common-dir` 的父目录（CI 的 actions/checkout 克隆即属此类）。git 不可用或不在仓库内（如解包副本）同按主检出处理。
2. **链接工作树（`git worktree`）端口段确定性派生，落入保留段 4520-4559**：保留段按 12 端口一块分为 3 块（4520-4531、4532-4543、4544-4555；4556-4559 为余量不分配），块内布局固定——e2e API/UI = +0/+1、视觉 API/UI = +2/+3、预设台账 = +4…+11（当前 8 套预设恰好占满）。块的选择规则见 §2.3。
3. **环境变量 `PSB_TEST_PORT_BASE=<段基址>` 可覆盖**（占用 base…base+11，1024-65524）：保留段耗尽（第 4 棵及以后的链接树）或工作树集合变动导致名次漂移时人工错开；主检出同样可覆盖。覆盖值非法在配置加载时即报错。非必需——常规三检出并行不需要设。
4. **不动的面**：`reuseExistingServer: false` 口径不变（真撞上就快速失败，不静默误连）；`apps/studio` 的 `strictPort: true` 不动（apps 侧；错开段后测试 UI 端口与主检出 4322 不再同值，撞它的组合归零——见 §2.4 之 4）；e2e 十条清单、用例、基线资产、CI workflow 文件零改动。
5. **实现落点**：新增 `tests/ports.ts` 作为端口段单一真相（派生算法 + 容量自检 + `PortSegmentError` 快速失败）；`playwright.visual.config.ts`、`playwright.config.ts`、`tests/visual/site-presets.ts` 从它取值。公开站 spec 的端口经 `sitePreset` 夹具流转，无需改动。

### 2.3 派生算法（`tests/ports.ts` 实现）

1. `PSB_TEST_PORT_BASE` 设了且合法 → 直接用该基址（§2.2 之 3）。
2. 否则取 git 身份：`git rev-parse --show-toplevel`（本树根）、`git rev-parse --path-format=absolute --git-common-dir`（主仓 `.git`，其父目录即主检出根）、`git worktree list --porcelain`（全部检出）。
3. 本树根 = 主检出根 → 基准段（§2.2 之 1 的固定值）。
4. 否则为链接树：`git worktree list` 条目去裸仓库、去主检出根、路径规范化（小写、正斜杠、去尾斜杠——Windows 大小写不敏感）后按字典序排序，本树的名次 r（0 起）→ 段基址 4520 + 12r。名次 ≥3 → `PortSegmentError`（提示设 `PSB_TEST_PORT_BASE` 或删减并行树）；名次缺失（`worktree list` 里找不到本树）同样抛错，拒绝猜端口。
5. 预设台账容量自检：派生段单块 12 口 = 4 个固定口 + 8 个预设槽，`SITE_PRESETS` 超出 8 套在配置加载时抛错（扩容需先改 `SEGMENT_SIZE` 并同步本 ADR 的段定义）。

当前本机名次（按规范化路径字典序）：`studio-visual-a` r=0 → 4520-4531；`templates-b2` r=1 → 4532-4543。

### 2.4 为什么不碰撞（含同机并行场景）

1. **两段不相交**：基准段含本机全部已知测试/开发占用（4317 开发、4319/4320 e2e、4321/4322 视觉、4323-4325 主检出他会话服务、4326-4333 预设台账），保留段 4520-4559 与 4317-4333 **零交集**。主检出永远只用基准段，链接树永远只用保留段——主 × 链接不可能撞。
2. **保留段内三块互斥**：名次是同一份 `git worktree list`（所有检出看到的列表相同）上的唯一序号，r 互异 → 基址互异 → 块不相交。同机三检出场景：main 占 4319-4333，studio-visual-A 占 4520-4531，templates-b2 占 4532-4543——两两无交集。
3. **过渡期不撞**：尚未合入本规则的旧分支树（如 B1 树当前检出）仍打 43xx 固定端口；派生段与 43xx 整段不相交，升级树与未升级树并行也不撞。旧树与主检出之间的既有互撞维持现状（status quo），随各分支合入逐步消除。
4. **strictPort 组合归零**：历史失败形态是「两树同时要 4322，Vite strictPort 崩」。错开后测试 UI 端口在各树取值互异（主检出 4322 / B2 树 4535），同一端口的竞争者只剩同树自身的重复启动，`reuseExistingServer: false` 按原口径快速失败。
5. **已知边界（如实登记，不宣称绝对无碰撞）**：工作树集合在服务运行中变化（`git worktree add/remove/prune`）会使名次漂移——已运行的服务持旧端口，重启方按新名次取段，可能与第三树的新段重叠；此时 `reuseExistingServer: false` 快速失败（不静默误连），处置 = 错峰重启或临时设 `PSB_TEST_PORT_BASE`。第 4 棵链接树并行时保留段不够，按 §2.2 之 3 报错并覆盖。这两类是登记在案的容量边界，不是缺陷隐瞒。

### 2.5 为什么主检出不改

1. 4321/4322 已写进 D-186 决策文本、`testing.md` §4.7 与 CI `visual` job 的运行历史，主检出单树无互撞对象，改它只制造无收益的漂移。
2. CI（`actions/checkout`）是非链接克隆，走主检出分支，**workflow 文件零改动**、云端行为逐字节不变。
3. 主检出保留基准段使「回归原点」永远是固定值：任何树上的端口疑问都能对着主检出一眼核对，也是 `PSB_TEST_PORT_BASE` 未设时的兜底语义（git 不可用时退回基准段，即 2026-10-26 前行为）。

### 2.6 影响下游

- `tests/ports.ts`（新增，端口段单一真相）；`playwright.visual.config.ts`、`playwright.config.ts`（端口常量改从 `TEST_PORTS` 取）；`tests/visual/site-presets.ts`（预设端口改段内槽位，台账头注更新）。
- `docs/dev/testing.md` §4.7（**本 ADR 授权的冻结文档修订**，范围仅限：§4.7 增补「端口段」条款 + frontmatter `updated` 改 2026-10-26；§2 / §13 / §3.1 与其他章节一字不动）。
- `docs/dev/parallel-worktrees.md`（活文档）：补端口段规则一段。
- `docs/README.md`：索引按 frontmatter 再生成（ADR-0049 收编）。
- `docs/ARCHITECTURE.md` §2 追加 D-188。
- **不影响**：`packages/**`、`apps/**`（含 `apps/studio` 的 strictPort）、e2e 十条清单与用例、视觉基线资产、CI workflow、诊断 code、包边界、`pnpm check` 组成。

## 3. 验收

1. 本片自跑派生验证：本工作树端口段 ≠ 4321/4322 且落入 4520-4559；主检出路径按同一算法回推得到基准段 4319/4320/4321/4322/4326-4333（实测数字进片内证据，不入库为脚本）。
2. 外部门禁脚本代跑五条全绿：`pnpm run check`、`pnpm run test:visual`、`pnpm run test:e2e`、`pnpm run docs:check`、`pnpm run fixtures:verify`。
3. `pnpm docs:check` 对 ADR 编号连续（0001-0049）与 `docs/README.md` 索引一致性放行。

## 4. 未决

1. 保留段容量 3 块是否扩容（加宽 4520-4559 或加大块宽）：待真实出现第 4 棵并行链接树或第 9 套预设再议；届时改 `SEGMENT_SIZE` / 段定义并回填本 ADR，不提前扩。
2. `tests/visual/serve-site.mjs:25` 的 `--port` 缺省值仍写 4323（仅缺省，配置恒显式传参，实际不可达）：随下一笔动该文件的机会一并清理，不单开片。
