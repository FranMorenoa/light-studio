---
title: 测试策略（G-09）
summary: 摄影建站工具的测试分层、三样本项目、写死的 e2e 清单、过期与事务的注入式验证、Windows 专项、只读模式与快测时限预算
status: frozen
updated: 2026-10-26
sources:
  - docs/ROADMAP.md
  - docs/ARCHITECTURE.md
  - docs/specs/data-model.md
  - docs/specs/project-layout.md
  - docs/specs/build-output.md
  - docs/specs/diagnostics.md
  - docs/specs/checks.md
  - docs/specs/template-contract.md
  - docs/adr/0001-diagnostic-code-set-and-template-segment.md
  - docs/adr/0002-release-blocking-scope-assets-and-template-sandbox.md
---

# 测试策略（G-09）

## 1. 这份文件管什么

- 管：有哪些测试层、每层测什么与**明确不测什么**、每层的时长上限、三样本项目的目录与覆盖面、哪几条 e2e 是写死的、「结论过期」与迁移事务怎么在不等待时间的前提下验证、Windows 与只读这类平台边界怎么测、`pnpm check` 的时限预算、反例清单、验收与冻结条件。
- 不管：字段叫什么（`data-model.md`）、code 的 severity（`diagnostics.md`）、规则的输入域与时机（`checks.md`）、模板能声明什么（`template-contract.md`）、产物结构与指纹算法（`build-output.md`）、目录与平台约束的规范本身（`project-layout.md`）。**重述即分叉**（`docs/specs/README.md` §4），本文只引编号与章节。
- 编号约定：本文的 `T-Qnn` 是 **testing question**，与 `template-contract.md` §14 的 `T-Qnn` 不在同一命名空间（那批已于 2026-10-18 全部关闭）。引用时必须写全「本文 TS-Q03」或「template-contract TS-Q05」，不得缩写。
- 用例编号：`U-` 单元、`K-` 契约、`F-` 夹具、`E2E-` 端到端、`W-` Windows 专项、`RO-` 只读。编号一经写入不得回收复用。
- 工具链视为已锁（D-028）：Node 24 LTS、pnpm、TypeScript 6.0.3、ESLint 10 + Prettier 3、vitest 5.0.5、playwright。版本细节归 G-10，本文只用「vitest 跑得快、playwright 跑得慢」这一条事实做预算。

## 2. 总原则

1. **判定逻辑放纯函数，测试只断言纯函数。** 校验器、指纹、路径拼接、过期比较都不许在测试里被「重新实现一遍」——测试若自己算一遍期望值，两边一起错就永远测不出来。期望值只能来自冻结规格的编号与夹具期望文件。
2. **平台边界不是「最好测一下」，是必须测。** Windows 是唯一交付平台，Linux CI 全绿不等于能交付；`project-layout.md` §9 的每一条都要有对应用例（§8）。
3. **「等一等」不是同步原语。** 任何 `sleep`、`setTimeout` 轮询、`waitForTimeout` 都不允许出现在断言路径上；等待只能等可观察事件（进程退出码、文件系统 watcher 的明确事件、`page.waitForResponse`）。
4. **夹具是被断言的对象，不是被截图的对象。** 期望结果一律以「code 集合 + 关键 params + 产物文件清单」表达；整页 HTML 快照与整窗截图都不能作为通过条件（§11）。唯一例外是 Studio 工作台的视觉回归层（§4.7）：它只比较固定视口下的界面基线，是**独立的验收层**，且不能替代语义断言。
5. **失败必须可归因。** 测试失败时输出：命中的 code、code 的 `params`、目标实体的 `target`、以及触发它的那一次写入/那一条规则（`diagnostics.md` §4/§5）。只报「断言 false」的测试视为不合格。

## 3. 测试分层

### 3.1 总表

| 层 | 环境与工具 | 测什么（举到编号） | 明确不测 | 时长上限 |
| --- | --- | --- | --- | --- |
| 单元 `U-` | vitest 5.0.5，node 环境，无网络，无真实 Git | 纯函数：路径拼接与 240 字符预算（`project-layout.md` §9）、字素簇计数（Q-02）、规范化与指纹（`build-output.md` §4.1）、`Result` 失败模型与 `errorKind`（`ARCHITECTURE.md` §11.1）、code 渲染与 `params` 类型（`diagnostics.md` §4.1） | 跨文件一致性、窗口、写用户项目、文件锁 | 单文件 ≤2s，全量 ≤60s |
| 契约 `K-` | vitest + 冻结规格的结构化副本 | `data-model.md` 的 zod 与 I-01～I-12 的映射；`diagnostics.md` §8.1 的四组断言（61 条 code 的 severity / `params` / `target` / 时机；ADR-0064、ADR-0067、ADR-0069）；`checks.md` 的 12 条规则与 code 双向闭合（§9 第 3 条）；`template-contract.md` §11 的 14 条；`build-output.md` §11 的 8 项 | 行为路径、真实构建、真实模板渲染结果 | 全量 ≤30s |
| 夹具 `F-` | vitest + 真实临时目录 + 本地 `git init` | 三样本的打开 / 检查 / 构建（进程内），断言 **code 集合精确相等**、产物文件清单精确相等、不变量逐条成立 | Electron、浏览器、截图、跨重启 | 单样本 ≤120s，三样本合计 ≤180s |
| 端到端 `E2E-` | playwright + Electron 壳 + 真实本地预览 | 真实窗口里的用户旅程、重启后的状态复原、跨进程边界（§5 十条，写死） | 校验器细节（属 `F-`）、像素比对、单组件渲染、接口契约 | 单条 ≤180s，全量 ≤15min |

### 3.2 层间边界的判定（三问，按顺序）

1. 这条断言需要**真实窗口或真实重启**吗？需要 → `E2E-`，否则进第 2 问。
2. 需要**真实文件系统与真实 Git**、且要跑完整条规则链吗？需要 → `F-`，否则进第 3 问。
3. 只是「给定输入算输出」吗？是 → `U-`；若它表达的是「规格 id ↔ 实现」的对应关系 → `K-`。

**同一条判定只允许出现在一层。** 出现两次即视为重复实现：一处改了另一处不改，测试全绿而产品是错的——这比没有测试更危险。

### 3.3 目录与产物

| 路径 | 内容 | 进 Git |
| --- | --- | --- |
| `tests/unit/**` | `U-` 用例，与被测模块同名同目录结构 | 是 |
| `tests/contract/**` | `K-` 用例 + 从冻结规格抽出的结构化清单（code 表、规则表、插槽表） | 是 |
| `tests/fixtures/minimal/` `tests/fixtures/typical/` | 两个干净样本项目（图片为占位 PNG） | 是 |
| `tests/fixtures/broken/<case>/` | 坏样本，**每目录只坏一处**（§4.4） | 是（直接进 Git；生成脚本目前没有，理由见 §4.6） |
| `tests/fixtures/broken/**/*.expected.json` | 该样本的期望 code 集合与关键 `params` | 是 |
| `tests/fixtures/git-service/` | `F-GIT-01`～`04` 的夹具：真实临时仓库的行为用例（从单元层迁入，D-055） | 是 |
| `tests/e2e/**` | playwright 用例与固定装置（启动壳、等就绪） | 是 |
| `tests/.tmp/**` | 运行时复制出来的样本工作副本 | 否（`.gitignore`） |
| `%TEMP%/psb-tests/**` | 真实 Git / 导入 / 媒体用例的仓外唯一临时根（r111/r112；`project-io`、`studio`、`skill-cli`、`templates`、`media` 的 helper 使用） | 否 |

> **临时根与并发（r111/r112）**：`makeTempDir` / `freshDir` / `makeScratchDir` 在系统临时目录下用 `mkdtemp` 建唯一根，不再使用 `tests/.tmp/<固定名>`；`migration-history` / `import-history` 把整个用例纳入 `TestScene`，先 drain 再删，无法确认退出则保留现场。`vitest.config.ts` 固定 `maxWorkers: 8`：默认 32 逻辑 CPU 并发会把 `migration-history` / `F-GIT-02` 的 20–30s 预算吃满；`initial-commit` 的 Hook ready 等待预算为 10s（r112；Vitest 30s 超时未改）。正式断言与测试范围未改。

## 4. 三样本项目

### 4.1 共同约定

- 样本一律通过**复制到临时目录再操作**使用，测试永不改写仓库内的样本本体；复制后记录目录指纹，回滚类用例用它比对「是否回到初始状态」。
- 样本内的图片是 1×1 或 8×8 的占位 PNG，字节数固定；`sha256` 写进 `assets.json`，由生成脚本计算，**不许手填**。
- 三个样本都必须能通过 `pnpm fixtures:verify`（打开 → 检查 → 构建 → 断言）单独运行，不依赖彼此的执行顺序。
- 期望结论存 `*.expected.json`，只存 `code`、`severity`、`target.kind/id`、`params` 的关键键；不存完整诊断文案（文案改动不该失败）。

### 4.2 最小样本 `minimal`

| 项 | 规格 |
| --- | --- |
| 规模 | 1 张图、1 件单图作品、1 个页面（`home`）、1 条导航项、1 种语言 |
| 目录要点 | `project.json` 最小合法集；`content/assets.json` 1 条；`content/works/<ULID>.md` 1 件 `kind=single`（作品文件名是 **ULID**，不是 slug；slug 只在 `project.addresses` 里，ADR-0017 / D-083）；`content/pages/home.md` 用 `catalog` 模块；`templates/` 用内置纯声明式预设 |
| 覆盖不变量 | I-01、I-02、I-03、I-10；另加 C-06 的引用完整性（CHK-06 / CHK-07 的输入面） |
| 覆盖 code | 干净态：**零 error、零 warning**（这条本身是断言）；演进态：改 `slug` 触发 `address.duplicate`、`address.invalid_chars`，改标题触发 `work.title_too_long` |
| 用途 | `U-` 之外唯一允许「全绿基线」的样本；e2e 冒烟与首次构建的最短路径 |
| 上限 | 打开 ≤2s，检查 ≤3s，构建 ≤15s |

### 4.3 典型样本 `typical`

| 项 | 规格 |
| --- | --- |
| 规模 | 1 组组照（8 张，含 1 条 `sceneNotes`）＋ 3 件单图；2 种语言（源语言 zh-CN，另加 en）；2 个合集（父子各一）；3 个页面 + 1 个 `detail-preset`；1 套用户自定义模板（`templates/user-xx/`，10 个插槽中用到 7 个，覆盖 5 类页面 kind） |
| 目录要点 | 每件作品两种语言的地址；一份 `catalog` 含 `section` 目标与一个 `target.kind='missing'` 的条目；模板样式只消费令牌、断点落在白名单（`template-contract.md` §7.2） |
| 覆盖不变量 | I-01（跨语言同名合法）、I-04、I-05（同一照片进两个组照、各自顺序独立）、I-06、I-07、I-08、I-09、I-10、I-11、I-12 |
| 覆盖 code | `page.catalog_target_missing`（warning）、`page.nav_missing_translation`（warning）、`work.series_single_member` 的一图变体、`template.important_override` / `template.style_budget` 两个 warning 各一条变体 |
| 用途 | 换版式不丢内容（`E2E-02`）、多语言产物（`E2E-09`）、迁移（`E2E-04`）的基准样本 |
| 上限 | 打开 ≤5s，检查 ≤20s，构建（双语）≤60s |

### 4.4 坏样本 `broken/*`（一项目一故障）

| 目录 | 造的故障 | 期望命中 | 该用例还必须断言 |
| --- | --- | --- | --- |
| `missing-original/` | 从 `assets/originals/` 删掉一张被引用的原图 | `media.missing_original`（error） | 其余检查照常出结论；构建拒绝产出该件，其他页不受影响 |
| `sha-mismatch/` | 用同尺寸不同内容覆盖原图（保留文件名） | `media.sha256_mismatch`（error，发布级必报） | 保存级「只 `stat` 跳过」与发布级「强制哈希」的**两档差异**各自成立（`checks.md` §5 CHK-06）。**当前 `it.skip`**：检查输入的资产事实还没有哈希通道（D-100） |
| `dup-slug/` | 两个页面同语言同 `slug` | `address.duplicate`（error） | 保存被拦的是**该实体**，另一个实体仍可保存（`diagnostics.md` §2.2） |
| `cover-not-in-members/` | 组照封面指向非成员素材 | `work.cover_not_in_members`（error） | 该组照其余字段不被回滚改写；修复后同一条结论变 `pass` |
| `missing-layout/` | 模板 `layouts` 缺一类页面 kind | `template.missing_layout`（error） | 模板不出现在可选列表；`project.json` 的 `site.preset` **不被改写**（`template-contract.md` §11.1） |
| `schema-too-new/` | `project.json.schemaVersion` 高于程序支持 | `project.schema_too_new`（error） | 只读打开、拒绝写入（G2-19）；不产生部分写 |
| `readonly-acl/` | 目录 ACL 拒绝写入（Windows 用 `icacls /deny`，见 §9） | 不产 code，返回 `Result.ok=false` + `errorKind='readonly'` | 检查仍跑完、结论标 `wouldBlock`（§9）。**只做人工验证**：自动化回归靠注入 `EPERM`（§9），不做 `icacls` |

**为什么不是「一个坏项目装七种错」**：一个项目多处故障时，断言退化成「诊断列表集合相等」的快照，用户改一处、快照全变，失败信息还指不出是哪一处坏了。一项目一故障，才能写「期望集合精确相等」。

### 4.5 覆盖矩阵（不变量 × 样本）

| 不变量 | minimal | typical | broken/* |
| --- | --- | --- | --- |
| I-01 同语言地址唯一 | 演进态 | 正面 | `dup-slug` |
| I-02 地址词法与长度 | 演进态 | — | — |
| I-03 名称长度上限 | 演进态 | 正面 | — |
| I-04 素材删除前置引用 | — | 演进态（删被引用素材被拦） | — |
| I-05 照片可进多个组照、顺序各自独立 | — | 正面（两套组照共用一张照片） | — |
| I-06 封面 ∈ 成员 | — | 正面 | `cover-not-in-members` |
| I-07 子页地址前缀 | — | 正面 | — |
| I-08 组照成员下限 | — | 一图变体 | — |
| I-09 详情预设唯一 | — | 正面（1 个） | — |
| I-10 导航目标存在 | 正面 | 演进态 | — |
| I-11 模块取材存在 | — | 正面 | — |
| I-12 空参数区不输出 | — | 正面 | — |
| 素材在场与字节（`project-layout.md` §10，非 I 编号） | 正面 | 正面 | `missing-original` `sha-mismatch` |

表的读法：`正面` = 该样本内断言「无此 code」；`演进态` = 用例在样本副本上制造变化后断言「出现该 code 且只出现该 code」；空格 = 不由该样本覆盖，不许用「其他层已经测过」搪塞——空格必须在 §13 的待确认里有交代。

### 4.6 夹具的稳定性要求

- 夹具直接进 Git，**目前没有生成脚本**（ADR-0020 D-100：生成器会把内容维护两份，收益不抵风险；等样本增多或占位图换成真实照片时再补）。若将来引入生成脚本，它必须幂等：连跑两次产物目录指纹相同（这同时验证了 `build-output.md` §4.1 的规范化：LF、键序、无 BOM）。
- 样本内所有文本文件以 LF 落盘，`git` 属性 `* text=auto eol=lf` 之外不依赖本机配置。
- 样本不得含绝对路径；迁移用例需要路径时才在运行时替换（`E2E-04`）。

### 4.7 视觉回归层（Studio 工作台，ADR-0047 / D-186）

- **定位**：独立测试层，只对 Studio 工作台的壳与面板负责；不是 e2e，不替代语义断言（保存成功、发布记录、I-04 / I-05 / I-08 等仍由单测 / e2e 证明）。公开站版式归 B2，不进本层基线。
- **工具与命令**：Playwright `toHaveScreenshot`；`playwright.visual.config.ts`（`testDir: tests/visual`）；根命令 `pnpm test:visual`。**不进 `pnpm check`**，不占用 e2e 的 `4319` / `4320` 与开发期 `4317`。
- **端口段（ADR-0049 / D-188）**：主检出（含 CI 克隆与任何非链接克隆）沿用固定端口——视觉 `4321` / `4322`、e2e `4319` / `4320`、公开站预设台账 `4326`-`4333`；链接工作树（`git worktree`）的这三组端口由 `tests/ports.ts` 按确定性规则自动派生进保留段 `4520`-`4559`（12 口一块共 3 块：e2e API/UI = +0/+1、视觉 API/UI = +2/+3、预设台账 = +4…+11；块 = 4520 + 12 × 本树在 `git worktree list` 链接树路径字典序中的名次），与基准段及本机已知占用（4317、4319-4333）零交集，跨工作树门禁并行不互撞。保留段容不下第 4 棵链接树、预设超 8 套或名次缺失时配置加载即报错；可用 `PSB_TEST_PORT_BASE=<段基址>` 显式覆盖。`reuseExistingServer: false` 口径不变；预设端口台账的单一真相在 `tests/visual/site-presets.ts` 头注，碰撞论证见 ADR-0049 §2.4。
- **平台**：只在 Windows 生成与比对基线；Ubuntu 的 `pnpm check` 不跑视觉。CI 在 S0 新增 `windows-latest` 的独立 `visual` job，先非阻塞跑通，连续三次 `main` 全绿后再议是否阻塞合并。
- **夹具**：`tests/visual/prepare-project.mjs` 把 `tests/fixtures/typical` 复制到 `tests/.tmp/visual-studio`，固定内容与时钟；需要预览的切片先生成一次 `.preview`；截图不写回夹具；预览 iframe 用 `mask` 遮住内容。
- **确定性**：`deviceScaleFactor: 1`、`locale: zh-CN`、`timezoneId: Asia/Shanghai`、`reducedMotion: reduce`、`animations: disabled`、`caret: hide`；等字体与所有图片 `decode()` 完成再截。
- **阈值与更新**：`maxDiffPixelRatio: 0.002`；超过即失败，不自动更新。只有确认是预期变化才跑 `--update-snapshots`，并在提交说明写「哪一处视觉变了、为什么」。
- **命名与范围**：`tests/visual/baselines/<route>-<width>x<height>-<state>.png`；覆盖矩阵以 `docs/dev/visual-restoration-plan.md` §7.2 为准。
- **责任**：基线由实现者生成，站长 / 设计评审看一次；合入后改基线视为视觉变更，必须写原因。

## 5. 必须的 e2e 清单（写死）

十条，不许合并、不许「视情况」。每条都必须能在**干净临时目录**上从零跑通，且不依赖前一条的残留。

| 编号 | 旅程 | 必须断言（断到可观察结果） | 明确不测 | 上限 |
| --- | --- | --- | --- | --- |
| `E2E-01` | 导入 → 保存 → 检查 → 构建 → 预览 | 导入后素材落盘且 `assets.json` 有条目；保存后内容文件被写入且目录仍可再次打开；检查出结论；构建产出 `dist/<locale>/site-manifest.json`；本地预览打开首页，图与样式都 200（断言 `response.ok()` 与关键元素文本，不看截图） | 导入的图片质量、视觉亮度 | 180s |
| `E2E-02` | 换版式不丢内容 | 切到另一套模板后：`template-contract.md` §10.2 的「必须保留」逐条相等（地址、标题、组照成员与顺序、合集归属、导航、模块顺序与 `source`、目录条目目标）；不兼容时**拒绝**并列出受影响页面与模块（template-contract TS-Q05） | 新模板长得好不好看 | 120s |
| `E2E-03` | 撤回与旧地址页 | 改 `slug` 并发布后：旧地址返回 `moved-alias` 页（含 meta refresh）；旧地址不进新 `sitemap.xml`；撤回一次回到上一版；再撤回一次回到两版前；第三次撤回被拒并说明只保留最近 2 次（B-Q05 / D-034） | 浏览器历史、外链爬虫行为 | 150s |
| `E2E-04` | 迁移：整目录搬到新路径 | 关闭应用 → 整个项目目录复制到另一盘符/另一深度的路径 → 打开：无缺件、无绝对路径残留、检查零 error、构建产物指纹与迁移前**逐字节相同** | 其他机器、其他 Windows 版本 | 180s |
| `E2E-05` | 第二实例与锁冲突 | 同时启动两个实例指向同一项目：第二个拿到 `git.lock_conflict`（含持有者 pid 与锁路径）；第一个不受影响；退出后锁被清理，第三个实例可正常打开 | 崩溃恢复（见 `E2E-07`） | 90s |
| `E2E-06` | 只读会话 | 只读模式下：能打开、能检查、结论完整展示且标记 `wouldBlock`；点保存时报只读（`Result.ok=false`），磁盘上零改动；界面上「过期」用中性色 + 「升级后需重查」，「失败」才是红（C-Q05） | 权限模型细节 | 90s |
| `E2E-07` | 崩溃恢复与失败现场 | 构建/保存在写入中途强杀进程：重启后 `.txn` 被识别并回滚到一致状态，旧产物仍在（C-10：预览 ≠ 已生效），诊断能指向残留现场；再次构建成功 | 断电、文件系统损坏 | 150s |
| `E2E-08` | 装入坏模板 | 把 `missing-layout` 模板放进 `templates/`：模板不可用并给出 code 与文件位置；`project.json` 未被改写；项目内容零改动；恢复路径（切回上一个可用模板）不改内容 | 模板作者自查流程 | 90s |
| `E2E-09` | 多语言产物 | 双语样本构建后：`dist/zh-CN` 与 `dist/en` 目录名 = locale；两站交叉引用靠 id 不靠路径；`hreflang` 双向齐全（B-Q06）；某语言缺块的页面不被静默生成空页 | 语言回退策略（未定义） | 120s |
| `E2E-10` | 长路径与设备名 | 构造接近 240 字符的项目路径 + 长 `slug`：保存级就把超限拦下（`address.too_long` / 路径预算错误），不出现在构建中途报「找不到文件」；设备名 slug 在保存级被拒 | 超过 260 字符的注册表长路径开关 | 120s |

运行编排：PR 只跑 `E2E-01` / `E2E-02` / `E2E-07` 三条（冒烟三件套），夜间跑满十条，发版前在 Windows 真机跑满十条一次并留日志。

## 6. 「结论过期」怎么测

### 6.1 三个注入点（不是三个 mock 框架）

| 注入点 | 形态 | 替代掉的等待 |
| --- | --- | --- |
| 时钟 | 依赖注入 `now(): number`，全仓唯一时间来源 | 等 `mtime` 跨秒、`sleep` 到下一分钟 |
| 指纹 | 校验器/构建接受 `fingerprints: Record<Scope, string>` 覆盖值，或接受 `fingerprintProvider` | 真的去改一堆文件、真的去重建 |
| 版本 | `toolVersion` 与 `renderContractVersion` 由参数传入 | 改 `package.json`、重装 |

三个注入点在**测试装配层**打开，生产代码不得有「if (test)」分支——注入点是显式参数，默认值来自真实实现。

### 6.2 用例（`U-` 与 `K-` 各半）

| 编号 | 操作 | 期望 |
| --- | --- | --- |
| `U-ST-01` | 只改 `assets` scope 的指纹 | 结论 `stale`，`build.stale.params.scopes` 含 `assets`；其余 scope 不动 |
| `U-ST-02` | 只改 `templates` 指纹 | `stale`，且受影响的只有页面级结论 |
| `U-ST-03` | 改 `renderer` 指纹 | **一律 stale**（`build-output.md` §5），不接受「部分新鲜」 |
| `U-ST-04` | 只改 `toolVersion` | 全部 stale；呈现为「升级后需重查」的中性态，不是失败（ADR-0002 / C-Q05） |
| `U-ST-05` | 内容字节相同、仅换行风格不同（CRLF ↔ LF） | **不算变**：指纹相等、结论 `fresh`（验证 §4.1 的归一化） |
| `U-ST-06` | 时间前进 10 天、什么文件都没改 | 永远 `fresh`——过期只由输入指纹决定，不由时间决定 |
| `K-ST-07` | 结论的 `scopes` 字段 | 与 `diagnostics.md` §6.9 `check.result_stale` 的参数名逐字一致 |
| `F-ST-08` | 改一张被引用的原图 → 修复 | 由 `stale` 变 `pass`，且过程中**没有**跑全站构建（`checks.md` §9 第 4 条） |

### 6.3 禁止的测法

- `fs.utimes` 篡改 `mtime` 当时间旅行：它测的是文件系统精度，不是过期逻辑；在 CI 上还会因精度截断随机失败。
- 真的改一堆文件再全量重建：慢、且把「指纹变了」与「重算逻辑坏了」两种失败混在一起。
- 把 `stale` 断言成 `error`：过期是中性状态，断言成 error 会把 C-Q05 的产品要求测反。

## 7. 迁移与事务

### 7.1 单文件写入：temp + rename

| 编号 | 场景 | 断言 |
| --- | --- | --- |
| `F-TX-01` | 正常写一个内容文件 | 内容完整、LF 落盘、无 BOM；目录里不留 `*.tmp` |
| `F-TX-02` | `rename` 之前注入异常 | 目标文件保持旧内容（不是截断、不是空文件）；`*.tmp` 被清理 |
| `F-TX-03` | `rename` 之后、返回之前注入异常 | 语义上是「已写入」，上层必须能重放且结果不变（幂等） |
| `W-TX-04` | Windows 上目标文件被另一进程以读方式打开 | 要么原子成功，要么明确失败并保留旧文件；不得出现「文件存在但内容为空」 |

### 7.2 多文件事务：`.txn` 回滚

| 编号 | 场景 | 断言 |
| --- | --- | --- |
| `F-TX-05` | 5 个文件的事务在第 3 个 rename 后失败 | 回滚到初始快照：目录内容哈希与事务前**逐个相等**；`.txn/` 被清除或标记为已完成回滚 |
| `F-TX-06` | 逐个遍历失败注入点（0…N） | 每个注入点都回到初始快照；没有「半套文件」状态 |
| `F-TX-07` | 事务提交后立刻崩溃（模拟） | 重启后判定为已提交、不回滚（避免「回滚掉用户刚保存的东西」） |
| `F-TX-08` | 两个事务并发写同一批文件 | 后者拿到锁冲突或串行排队；不出现交错写入（最终内容哈希等于其中一个事务的结果，不是混合） |

### 7.3 Git 串行队列

| 编号 | 场景 | 断言 |
| --- | --- | --- |
| `F-GIT-01` | 单次保存 | 产生恰好 1 个提交；提交信息格式合规；工作区干净 |
| `F-GIT-02` | 3 个保存排队 | 串行执行、共 3 个提交，提交顺序 = 保存顺序；不出现 `index.lock` 残留 |
| `F-GIT-03` | 事务回滚后 | **不产生提交**（回滚先于 Git 步骤），`git status` 与事务前一致 |
| `F-GIT-04` | 仓库里预先存在 `.git/index.lock` | 保存被前置拦下并返回 `git.lock_conflict`，不靠重试掩盖（`diagnostics.md` §6.8） |

所有 `F-GIT-*` 只对**本地临时仓库**（`git init`）操作。禁止连真实远端、禁止 `git push`、禁止依赖全局 `user.name`（测试内显式 `-c user.name=...`）。

### 7.4 失败现场保护

- 失败的事务目录、被拒的模板、`sha256` 不符的原图，三者都必须在诊断里有可指向的路径（`diagnostics.md` §5 的 `evidence`）。
- 失败后**旧产物不改、不删**（C-10）：断言 `dist/` 内文件的 `mtime` 与哈希都没变。
- 失败现场不许静默清理：清理只能是用户显式动作或下一次成功事务的收尾，且必须在测例里分别验证「保留」与「清理」两条路径。

## 8. Windows 专项

| 编号 | 边界 | 怎么造 | 期望 |
| --- | --- | --- | --- |
| `W-01` | 大小写不敏感 | 两个文件仅大小写不同；两个 `slug` 仅大小写不同 | 后者在保存级被拒（`address.invalid_chars` 含大写）；前者若会造成覆盖，必须在写入前拦下并给出两个路径 |
| `W-02` | 设备保留名 | slug 或文件名取 `con` / `nul` / `aux` / `prn` / `com1` / `lpt1` | 保存级拒绝；不允许「构建时 EPERM」这种迟到失败 |
| `W-03` | 240 字符路径预算 | 嵌套目录 + 长 slug 拼到 235～245 之间（`project-layout.md` §9） | 落盘前算出真实长度并拦；断言用**解析后的绝对路径**长度，不是 slug 长度 |
| `W-04` | LF 落盘 | 所有写出的文本读回断言无 `\r\n` | 无 CR；写入前后位都不依赖本机 `core.autocrlf` |
| `W-05` | 云占位符 / 网络盘 | 把原图替换为未下载占位符；项目放在网络盘 | 占位符 → `media.missing_original`；网络盘 → 允许但强警告（L-Q08），且 Git 串行队列相关用例在网络盘上标为跳过并记录原因 |
| `W-06` | 符号链接 | 原图是指向项目外的 symlink | 拒绝（L-Q03），报错要说明「搬迁必缺件」 |
| `W-07` | 路径大小写与 `file://` 预览 | 预览 URL 用真实绝对路径 | 预览能打开含中文与空格的路径，不出现未编码 URL |

Windows 专项在 Linux CI 上**只能跑可移植子集**（`W-04`、`W-06` 可移植；`W-01` 的覆盖判定语义可移植但文件系统行为不可移植）。因此：

- PR 阶段在 Linux 上跑可移植子集；
- 夜间与发版前在 Windows runner 上跑全量；
- `W-03` 与 `W-05` 必须在 Windows 真机留一次人工记录，理由写进冻结条件（§12）。

## 9. 只读模式（C-14）

三种状态必须区分开（`checks.md` §6 CHK-11）：

| 状态 | 怎么判定 | 用户看到什么 | 保存时返回 |
| --- | --- | --- | --- |
| 正常 | 无只读标志、无锁冲突 | 正常界面 | 正常写入 |
| 只读模式（程序状态） | 启动参数 / 只读开关 / `schemaVersion` 过高 | 界面有明确只读标识；检查可跑 | `Result.ok=false` + `errorKind='readonly'` |
| 文件系统不可写 | 只有真去写时才知道 | 检查结果先完整展示 | `Result.ok=false` + `errorKind` 指向写失败 |

- **顺序不可颠倒**：先跑完 CHK-01～CHK-12 并展示结论，再在保存动作上报只读（`checks.md` §6）。反过来的测试是反例（§11 第 6 条）。
- **结论标 `wouldBlock`**：只读时每条「本来会被拦」的结论带 `wouldBlock` 标记，而不是被丢弃、也不是升级成 `error`。零 `wouldBlock` 与「全部 wouldBlock」都要有断言。
- **不产 code**：只读状态是模式不是诊断，不允许出现「常驻一条红」（`checks.md` §6 的实现注记）。断言：只读会话的诊断列表里没有任何 `error` 来自只读本身。

测试用例：

| 编号 | 场景 | 断言 |
| --- | --- | --- |
| `RO-01` | 只读标志打开 | 打开成功；检查出全部结论；每条结论带正确的 `wouldBlock`；磁盘零改动（比对目录指纹） |
| `RO-02` | 只读下点保存 | 先出结论再报错；无 `.txn`、无 `*.tmp`、无 `.lock` 残留；不产生 Git 提交 |
| `RO-03` | `schemaVersion` 过高 | 只读打开（G2-19）；`project.schema_too_new` 是唯一 error；不尝试写 |
| `RO-04` | 第二个实例持锁 | `git.lock_conflict` 含 `lockPath` / `pid`；不进入写入路径 |
| `RO-05` | ACL 拒绝写入 | 注入 fs 端口使 `writeFile` 抛 `EPERM`（不依赖 CI 权限）；上层归类为「文件系统不可写」，不是「只读模式」 |

**为什么注入 `EPERM` 而不是改权限**：Windows 上目录的「只读」属性不阻止新建/删除文件，`attrib +R` 对此无效；`icacls /deny` 可造但受 CI 账户权限影响，且清理失败会污染后续用例。真 ACL 只保留一条人工验证（`broken/readonly-acl`），常规回归走注入。

## 10. 快测门槛与 CI 分层

### 10.1 `pnpm check` 预算

`pnpm check` = 类型检查 + Lint + 单元 + 契约（**不含**夹具与 e2e）。4 核 CI runner 上的上限：

| 步骤 | 命令 | 预算（CI，4 核） | 预算（本地，参考） | 超时后的处理 |
| --- | --- | --- | --- | --- |
| 类型检查 | `pnpm typecheck` | 45s | 30s | 先看是否误把 `tests/` 纳入增量编译 |
| Lint + 格式 | `pnpm lint` | 30s | 20s | 不接受「只警告不失败」 |
| 单元 | `pnpm test:unit` | 60s | 45s | 查是否在 `U-` 里碰了真实 fs 或网络 |
| 契约 | `pnpm test:contract` | 30s | 25s | 查是否在 `K-` 里启动子进程 |
| 合计 | `pnpm check` | **≤180s**（超时即失败） | ≤120s | 不许用 `--bail` 掩盖慢用例，先定位 |

其余命令的硬上限：`pnpm test:fixtures` ≤180s、`pnpm test:e2e:smoke`（3 条）≤300s、夜间全量 e2e ≤20min、夜间 Windows 全量 ≤35min。

### 10.2 何时跑什么

| 阶段 | 跑什么 | 失败是否阻塞合并 |
| --- | --- | --- |
| 每次保存 | 单文件 `U-`（watch 模式，开发者自用） | 否（本地） |
| 提交前 | `pnpm check` | 是 |
| PR | `pnpm check` + `pnpm test:fixtures` + e2e 冒烟三条 | 是 |
| 夜间 | 全量 e2e + Linux 可移植 Windows 子集 + 夹具幂等检查 | 是（次日必须处理） |
| 发版前 | Windows 真机全量 e2e + `W-03`/`W-05` 人工记录 + 三样本全绿 | 是 |

夜间任务失败必须在下一个工作日开头处理；连续两次夜间失败而无人处理，视为阻断发版（写进 §12 的冻结条件）。

## 11. 反例清单

| # | 反例 | 为什么错 | 正确做法 |
| --- | --- | --- | --- |
| 1 | e2e 只截屏、断言「看起来对」 | 截图不断言任何东西；像素还会因字体与缩放漂移，最后只能靠人眼 | 断言可观察结果（元素文本、`response.ok()`、清单文件内容） |
| 2 | 用 `sleep` / `waitForTimeout` 等文件写入 | 慢机器上偶发失败，快机器上掩盖了竞态 | 等明确事件（进程退出码、watcher 事件、`waitForResponse`） |
| 3 | 快照测试整页 HTML | 任何版式改动都让快照全变，最终变成「无脑更新快照」 | 只断言结构要点（链接策略、`hreflang`、`noindex`、清单条目） |
| 4 | 测试里连真实 Git 远端 / 真 `push` | 需要网络与凭据，夜里挂、白天绿 | 只对本地 `git init` 仓库操作；远端留给发布流程 |
| 5 | 把 flaky 测试标 `skip` 或 `test.fixme` 长期留着 | 等于删了这条保障，还让它继续占位骗人 | 定位根因；确需隔离时加 issue 编号 + 到期日，到期未修即视为失败 |
| 6 | 只读会话里先报「只读」再去检查 | `checks.md` §6 明令顺序相反；审核 AI 只能看见一句话 | 先跑完检查出结论，再在保存动作上报只读 |
| 7 | 在测试里重算期望值（自己拼路径、自己算指纹） | 实现与期望一起错就永远测不出 | 期望值来自冻结规格编号与 `.expected.json`，测试不许重算 |
| 8 | 把 `stale` 断言成 `error`、「升级后需重查」画成红色 | 把 C-Q05 的产品要求测反，用户会学会忽略红色 | 中性态与失败分两个断言、两种颜色 |
| 9 | 用 `fs.utimes` 造「过期」 | 测的是文件系统精度，不是过期逻辑 | 注入指纹与时钟（§6.1） |
| 10 | 一个坏样本装七种错，断言诊断全集 | 失败信息指不出哪一处坏；用户改一处全表变 | 一项目一故障，精确集合相等 |
| 11 | 在 `U-` 里读真实用户目录 / 打网络 | 慢、不可复现、可能写到用户数据 | `U-` 无 fs 无网络；需要 fs 就下沉到 `F-` |
| 12 | 用 `attrib +R` 造只读目录 | Windows 上目录只读属性不阻止写文件，用例会「通过但没测到」 | 注入 `EPERM`；真 ACL 单独一条人工验证 |
| 13 | 断言诊断的完整文案 | 文案一改全挂，最后没人敢改文案 | 只断言 `code`、`severity`、`target`、关键 `params` |
| 14 | 把 e2e 当集成测试用（在 e2e 里逐条测校验器） | 慢十倍，失败定位差十倍 | 校验器在 `U-`/`K-`；e2e 只测跨进程旅程（§3.2 三问） |

## 12. 验收与冻结条件

本文结论已冻结；文中『草案』字样为历史遗留，以 frontmatter status 为准。下列转冻结条件保留为达成记录：

1. 四个层（`U-` / `K-` / `F-` / `E2E-`）各自有至少一个可运行的样板用例，且 `pnpm check` 有实测耗时记录（TS-Q06：目标 ≤180s，首月实测后校准，不提前拆 `check:fast`）。
2. 三样本项目落地并能被 `pnpm fixtures:verify` 一次跑完：`minimal` 与 `typical` 零 error，`broken/*` 每个目录的 code 集合与 `.expected.json` 精确相等。
3. §5 的十条 e2e 全部有 CI 记录（PR 三条 + 夜间七条），且没有一条带 `skip` / `fixme`；夜间红灯**次日必须有人处理**，超过 48 小时的失败视为阻塞发布（TS-Q09）。
4. §6 的 `U-ST-01`～`U-ST-06`、§7 的 `F-TX-*` / `F-GIT-*`、§9 的 `RO-01`～`RO-05` 全部实现，且没有一条依赖 `sleep`。
5. §8 的 `W-01`～`W-07` 在 Windows 真机全部跑过一遍并留记录；其中 `W-03`、`W-05` 必须有人工验证说明。
6. §11 反例清单被逐条对照检查过一次，仓库内不存在清单中的写法。
7. §13 的 `TS-Q01`～`TS-Q10` 全部有结论（**已达成**，2026-10-18，ADR-0003 / ADR-0004 / 本文 §13）。
8. 十条 e2e 中至少三条有「故意改坏 → 变红」的证据，否则清单只证明测试存在，不证明它有效。
9. 表格全部闭合、无控制字符、`updated` 日期为最后一次实质修改日期。
## 13. 已关闭的待决项（TS-Q，2026-10-18）

> 命名空间声明：本文前缀为 **`TS-Qnn`**（testing question），与 `template-contract.md` 已关闭的 `T-Qnn`（模板问题）分开。原 `T-Q` 已按 TS-Q07 全量改名，编号不变。

十条由站长于 2026-10-18 裁决，正文已按结论写定。

| # | 问题 | 结论 | 落在哪 |
| --- | --- | --- | --- |
| TS-Q01 | 三样本项目是否进 Git（含占位图片二进制） | **进 Git**，`broken/*` 由生成脚本产出、脚本也进 Git | §4.1 |
| TS-Q02 | 坏样本按「一项目一故障」还是「一项目多故障 + 开关」 | **一项目一故障** | §4.4 |
| TS-Q03 | 是否引入视觉回归（像素比对）作为独立层 | **Studio 工作台自 B1 起引入**（ADR-0047 / D-186）：Playwright 固定视口基线，只在 Windows 生成与比对，独立命令 `pnpm test:visual`、不进 `pnpm check`；内核与公开站仍用结构断言 + 人工截图留档 | §4.7、§11 |
| TS-Q04 | 只读测试用注入 `EPERM` 还是真 ACL | **注入 `EPERM` 跑常规回归**，真 ACL 只保留 `broken/readonly-acl` 一条人工验证 | §9 |
| TS-Q05 | e2e 的 Electron 壳在 CI 里用 xvfb 还是只 Windows runner | **PR 冒烟三条在 Windows runner 跑**；Linux 只跑可移植子集 | §10 |
| TS-Q06 | `pnpm check` 的 180s 预算是否可接受，要不要拆 `check:fast` | **先按单一 `pnpm check` ≤180s**（目标预算，首月实测后校准，不提前拆）；体验确实差再拆，但 PR 必须跑完整 `check` | §10 |
| TS-Q07 | 本文 `T-Q` 是否改名 `TS-Q` | **改为 `TS-Q`**，编号不变 | 全文 |
| TS-Q08 | `renderer.mjs` 沙箱三件测试是否进首版必测 | **进首版**（ADR-0002） | §5 |
| TS-Q09 | 夜间 e2e 失败的处理时限是否写进冻结条件 | **写进**：夜间红灯次日必须处理 | §12 第 3 条 |
| TS-Q10 | 契约层「冻结规格结构化副本」手写还是从 md 解析 | **从 `docs/specs/*.md` 解析生成**，生成脚本进 CI | §3.3 |

**为什么这一节的编号要单独声明**：本文早期的 `T-Q01～T-Q10` 与 `template-contract.md` 的 `T-Q01～T-Q10` 同号不同义，两个文件放在一起读会串。改名成本只有一次全文替换，而混淆成本是每次交叉引用都要判断「这个 T-Q 是哪份的」。
