---
title: 路线图（唯一状态入口）
summary: 这个项目现在在哪、还缺什么、下一步做什么；供任何 AI 会话在五分钟内接手
status: living
updated: 2026-10-18
sources:
  - docs/ARCHITECTURE.md
  - docs/specs/README.md
---

# 路线图

> **这份文件是「进度」的唯一权威**。设计对不对看 `ARCHITECTURE.md`，规格怎么写看 `docs/specs/`，但「现在做到哪、下一步干什么」只看这里。
>
> 规则：每轮工作结束时更新本文件的第 2 节与第 4 节。**不要在别处再维护一份进度表**——两处写进度，早晚一处改一处不改。

## 1. 新会话怎么接手（五分钟）

按这四步，不要一上来就通读全仓：

1. 读本文件第 2 节 → 知道现在在哪、什么已经冻结。
2. 读本文件第 4 节 → 知道下一步该做什么、做完的判据是什么。
3. 只在需要时打开 `docs/ARCHITECTURE.md` 的**对应小节**（§2 决策表、§11 运行时、§14 准备清单），它是 830 行，不要通读。
4. 动手前确认：这件事属于**哪份契约**（见 `docs/specs/README.md` §4 字段归属），改的是不是已冻结的文件。

**判断文件是否可信**：`docs/specs/*.md` 的 frontmatter 里 `status: frozen` 表示已冻结（改它必须开 ADR）；`status: draft` 表示还在写。

## 2. 现在在哪（2026-10-18）

**阶段：阶段 0（仓骨架）已完成，阶段 1（内核最小闭环）未开始。仓库已 `git init` 并接上 pnpm workspace，13 个内核包与 2 个宿主都是能通过 `pnpm check` 的空壳（过程记录见 `docs/records/2026-10-18-stage-0.md`）。**

| 维度 | 状态 |
| --- | --- |
| 决策 | D-001～D-042 已拍板；P-01～P-11 全部收口；ADR-0001～ADR-0006 已记录 |
| 硬约束 | C-01～C-14 |
| 准备物 | G-01 / G-02 / G-08 / G-03 / G-04 / G-05 / G-06 / G-07 / G-09 / G-10 / G-11 → **十一项已就绪**（10 项 `status: frozen` 的契约 + G-11 治理文件已定稿、属 `living`；24 条待确认全部裁决，2026-10-18）；G-10 的落地配置文件已在阶段 0 生成并验证 |
| 待拍板 | **两项**（阶段 1 落地时暴露，详见 §4.3.1，**暂不实施**）：① `F-GIT-*` 故障注入用例该留在单测层还是搬去夹具层；② git 失败该不该新增 `repo.*` 诊断码。此前的 G-06 / G-07 / G-09 的 24 条待确认（S-Q 7 / P-Q 7 / TS-Q 10）仍已全部裁决并入正文并转 frozen；G-11 的七处文档口径冲突已同批改正 |
| 未开始 | G-12 性能预算（阶段 0 末）；`.github/CODEOWNERS` 与 `.github/ISSUE_TEMPLATE/config.yml` 里的 `@OWNER` / `OWNER/REPO` 仍是占位，要等真实 GitHub 账号与仓库地址才换 |
| 入口 | 根 `AGENTS.md`（80 行，唯一权威）+ `CLAUDE.md` / `.cursor/rules/entry.mdc` / `.github/copilot-instructions.md` 三个转发式薄适配 → **已建**（2026-10-18）；外部权威资料（PRD / MODULES / TRACEABILITY / 原型）路径已写进 `AGENTS.md` §5 并逐条验证存在 |
| 治理 | `CONTRIBUTING.md` / `GOVERNANCE.md` / `CODE_OF_CONDUCT.md` / `SECURITY.md` / `LICENSE`（AGPL-3.0）/ `CODEOWNERS` / PR + ISSUE 模板 / `docs/contributing/` 三篇 / `docs/dev/release.md` → **已建**（2026-10-18，Round 13） |
| 原型 | `E:\project\code\lnsylight-planning\prototypes\photography-site-builder`（v06 已冻结，是视觉与交互参考，不是产品代码） |
| 本轮落地 | 阶段 0 的整套基座：15 个工作区空壳、根配置、eslint 10 + prettier 3、包边界门禁、文档门禁（五条规则）、单个 `ci.yml`、changesets → `pnpm check` 32 个测试全绿，两条门禁各有负例自测（细节见 `docs/records/2026-10-18-stage-0.md`） |

## 3. 已经有什么（文档地图）

| 文件 | 行数量级 | 它回答什么问题 | 读法 |
| --- | --- | --- | --- |
| `docs/ARCHITECTURE.md` | 900+ | 为什么这么设计；42 条决策及其代价 | 按需查小节，不通读 |
| `docs/specs/README.md` | 110+ | 哪份文件说哪件事；依赖图；待确认项分流 | 动手前必读 §3/§4 |
| `docs/specs/data-model.md` | 340+ | 实体、字段、12 条不变量 | 改数据结构前**必读** |
| `docs/specs/project-layout.md` | 240+ | 用户项目目录长什么样、怎么迁移、路径安全 | 涉及文件落盘前**必读** |
| `docs/specs/build-output.md` | 360+ | 产物结构、清单字段、指纹算法、过期判断 | 涉及构建/发布/撤回前**必读** |
| `docs/specs/diagnostics.md` | 371 | 46 个诊断 code、severity 语义、参数形状 | 加规则前**必读** |
| `docs/specs/checks.md` | 267 | 12 条规则分四级、只读子集、过期判断 | 改检查行为前**必读** |
| `docs/specs/template-contract.md` | 348 | 模板能做什么、不能做什么、换版式怎么不丢内容、脚本沙箱 | 做模板/预览前**必读** |
| `docs/specs/skill-commands.md` | 430+ | 命令叫什么、参数、退出码、`.lock` 语义、幂等断言 | 写 CLI / Skill 前**必读** |
| `docs/architecture/packages.md` | 480+ | 13 个包各拥有什么、导出什么、依赖谁、允许/禁止边 | 动包边界前**必读** |
| `docs/dev/testing.md` | 350+ | 三层分工、三样本项目、10 条 e2e、过期与事务怎么测 | 写测试前**必读** |
| `docs/adr/` | 6 份 | 冻结文件的每一次改动：原结论、新结论、为什么变 | 改冻结文件前必查 |

**外部权威资料**（只读，在规划仓）：PRD v0.32、`MODULES.md`（M01–M09 规则编号）、`TRACEABILITY.md`、`HISTORY-AND-OPEN-QUESTIONS.md`，路径 `E:\project\code\lnsylight-planning\docs\product\photography-site-builder\`。

## 4. 待做什么（按依赖顺序，不按重要性）

### 4.1 准备物（阶段 0 之前）

- [x] G-01 数据模型 → `docs/specs/data-model.md`（冻结 2026-10-18）
- [x] G-02 目录契约 → `docs/specs/project-layout.md`（冻结 2026-10-18）
- [x] G-08 产物契约 → `docs/specs/build-output.md`（冻结 2026-10-18）
- [x] G-03 诊断 code 表 → `docs/specs/diagnostics.md`（冻结 2026-10-18，46 条 / 10 段）
- [x] G-04 检查规则 → `docs/specs/checks.md`（冻结 2026-10-18，12 条规则）
- [x] G-05 模板契约 → `docs/specs/template-contract.md`（冻结 2026-10-18，348 行，含脚本沙箱）
- [x] G-06 Skill 命令规范 → `docs/specs/skill-commands.md`（冻结 2026-10-18，参数 / 退出码 / 锁语义 / 命令面 = 5 业务 + session）
- [x] G-07 13 个包的接口签名 → `docs/architecture/packages.md`（冻结 2026-10-18，13 包 + 依赖边 + 初始化顺序）
- [x] G-09 测试策略 → `docs/dev/testing.md`（冻结 2026-10-18，三样本项目 + 10 条 e2e + 过期注入）
- [x] G-10 工具链文档 → `docs/dev/toolchain.md`（305 行，冻结 2026-10-18）：Node 24.11.1 / pnpm 12.14.0 / TS 锁 6.0.3 / 依赖准入六问 / 升级触发条件 / Windows 约定；**其中的配置文件随建仓生成**
- [x] G-11 治理 → `CONTRIBUTING.md` / `GOVERNANCE.md` / `CODE_OF_CONDUCT.md` / `SECURITY.md` / `LICENSE` / `CODEOWNERS` / PR + ISSUE 模板 / `docs/contributing/` 三篇 / `docs/dev/release.md`（完成 2026-10-18，Round 13）
- [ ] G-12 性能预算 → `docs/specs/performance.md`（阶段 0 末）

**验收标准**（沿用 §14）：能反向生成、能被脚本检查、有反例、有冻结日期。

### 4.2 阶段 0：仓骨架（现在就可以做，十项准备物已够用）

- [x] 建仓 `E:\project\code\photography-site-builder`，`pnpm` workspace，13 个空壳包（清单见 `docs/architecture/packages.md` §1）（2026-10-18：另加 `apps/studio` 与 `apps/site-runtime` 两个宿主空壳）
- [x] 根配置：`package.json`（engines / packageManager）、tsconfig、eslint 10 + prettier 3、TS 锁 6.0.x（2026-10-18）
- [x] 入口四件：`AGENTS.md`（80 行）+ `CLAUDE.md` / `.cursor/rules/entry.mdc` / `.github/copilot-instructions.md`（**转发不用复制，禁用 symlink**）→ 已完成 2026-10-18
- [x] 单 `.github/workflows/ci.yml` + `paths` 分流；`check-agent-docs.mjs` 实现全部八条（1、2、5、7、8 先落；2026-10-17 补齐 3、4、6：`sources` 逐条存在、`docs/README.md` 由 frontmatter 生成并 `--check`、ADR 与规格编号唯一连续）
- [x] 包边界门禁（dependency-cruiser：`packages/*` 不得 import `apps/*`）（2026-10-17：F1–F9 全部落地，含 F5 分层矩阵与 F8 型别造假检测，违规信息都带 F 编号）
- [ ] 把 `.github/CODEOWNERS` 与 `.github/ISSUE_TEMPLATE/config.yml` 里的 `@OWNER` / `OWNER/REPO` 占位换成真实账号与仓库地址（不换则讨论区与安全通告链接 404）→ **卡在缺 GitHub 账号与仓库地址，本轮没动**
- [x] `pnpm check` 一条命令跑完（2026-10-17：typecheck + lint + deps:check + format:check + 43 个测试）
- [x] 两个门禁各写一个负例自测，能在 CI 里证明「门禁真的会失败」（2026-10-17：`tests/gates/deps-gate.negative.test.ts` 8 例、`tests/gates/docs-gate.negative.test.ts` 15 例）
- [x] `.changeset/config.json`（13 个包进同一个 `fixed` 组）+ 首个 changeset（2026-10-18）

#### 4.2.1 与阶段 0 并行：P-06 组件库 A/B（已排期）

- [ ] 同页复现 W06（作品批量维护）+ 批量栏，两版：**Base UI 行为基元 + 自研外观** vs **Ant Design 6 + 封装层**
- [ ] 记录四个数：手写 CSS 行数、胶水代码行数、首屏产物体积、做同一条交互的耗时
- [ ] 结论只影响一件事：D-007 的三层分工是否维持。**不论结论如何，都不在阶段 0 引入第二套库**
- 排期理由：此时只有空壳，切换成本最低；一旦 Studio 铺开，再换库的代价不是两天
### 4.3 阶段 1：内核最小闭环

按 `docs/architecture/packages.md` §3 的层号推进（层号在前，包名在后）：

`L0` `core-schema` → `L0+` `i18n` → `L1` `media` → `L2` `project-io` → `L2` `git-service` → `L4` `checks` → `L5` `validation` → `L6` `compose` → `L7` `site-runtime`；`skill-cli`（`L8`）先只做 `init` / `check` / `build`。

不在主链上、但要卡住位置的三个：`ui-tokens`（`L0`）与任何一步并行都行；`templates`（`L3`）必须在 `compose` 之前插进来；`ui-kit`（`L9`）留到阶段 2 与 Studio 一起。

上一版把 `project-io` 排在 `media` 前面，与 §3 的层号相反，2026-10-18 按契约改正。

验收：能初始化一个空项目、导入一张图、生成一个可打开的静态站。

#### 4.3.1 落地 L2 时暴露的两项待拍板（2026-10-18，**暂不实施**）

`L2` 的两个包（`project-io` / `git-service`）已按冻结契约落地，过程中的判断落 `docs/adr/0008-project-io-capability-injection.md`。下面两处是「契约与实现对不上、又不该由实现者自定」的地方，只记录、不动手：拍板前相关代码保持现状。

**① `F-GIT-*` 故障注入用例该放哪一层**

- 现状：`tests/unit/git-service/commands.test.ts` 约 6.7s、`service.test.ts` 约 3s，全量约 7.5s。
- 冲突：`docs/dev/testing.md` §3.1 给单元层（`U-`）定的规矩是「无网络、无真实 Git」、单文件预算 ≤2s；而 `F-GIT-01`～`F-GIT-04` 必须在真实临时仓里跑，天然超预算。
- 为什么没搬：这批断言是 `docs/dev/testing.md` §7.3 点名的行为，该文件 `status: frozen`；搬动等于单方面改分层，而且夹具层目录目前还不存在。
- 可选：**A** 搬去皮具层目录、单元层只留纯函数（保持 §3.1 原样）／**B** 开 ADR 承认「本仓单元层包含进程内 IO 与真实 Git」，放宽 §3.1 的时限。
- 归属：`docs/dev/testing.md` 的作者 + 用户。

**② git 失败要不要 `repo.*` 诊断码**

- 现状：`git-service` 的四类失败（git 未安装、不是仓库、命令失败、提交信息不合规）抛 `GitServiceError`，由 `skill-cli` 映射成 `errorKind` 与退出码。
- 缺口：`docs/architecture/packages.md` §5.4 写「把 git 失败映射成 `repo.*` 诊断」，但 `docs/specs/diagnostics.md` 的 46 条 code 里没有 `repo.*` 这一组，git 组只有 `git.lock_conflict` 一条。
- 为什么没加码：新增 code 要走 `docs/specs/diagnostics.md` §11 的冻结流程，实现者不能自开一条。
- 可选：**A** 维持现状（异常 + `errorKind: 'env'`，退出码 4）／**B** 走 §11 新增 `repo.unavailable` 一类的 code，git 层改走 `Result`。
- 归属：`docs/specs/diagnostics.md` 的作者 + 用户。

### 4.4 阶段 2 / 3

- 阶段 2：Studio 与真实预览（依赖 G-03/G-04/G-05/G-07/G-09 全部冻结）
- 阶段 3：骨架铺满 + Electron 壳

## 5. 什么算「可以开始写代码」

| 要动的部分 | 需要先有 | 现在具备吗 |
| --- | --- | --- |
| 数据结构 / 项目文件读写 | G-01 + G-02 | ✅ 已冻结 |
| 构建、发布、撤回 | G-08 | ✅ 已冻结 |
| 检查与诊断文案 | G-03 + G-04 | ✅ 已冻结（46 code / 12 规则） |
| 模板与预览 | G-05 + G-08 | ✅ 已冻结（含 `renderer.mjs` 沙箱约定） |
| Skill / agent 接入 | G-06 + G-02 | ✅ 已冻结 |
| Studio 界面 | G-07 + G-09 + G-05 | ✅ 已冻结 |

**结论**：阶段 0 全部具备，阶段 1 的内核闭环（见 §4.3 的层号顺序：`core-schema` → `i18n` → `media` → `project-io` → `git-service` → `checks` → `validation` → `compose` → `site-runtime`）也具备——**现在可以建仓**。十一项准备物已冻结，唯一还没写的是 G-12 性能预算（阶段 0 末交），G-10 的配置文件已在阶段 0 第一步生成。

## 6. 怎么改（保护已冻结的东西）

1. **冻结文件**（`status: frozen`）不得就地改。要改：写一份 ADR 到 `docs/adr/`，说清「原结论、新结论、为什么变、影响哪些下游」，然后在 `ARCHITECTURE.md` §2 加一条 D 编号。
2. **决策编号只增不改**：D 编号一旦用过就不复用；被推翻的写在 ADR 里并标 `superseded by D-0xx`。
3. **同一件事只有一处权威**：字段看 `data-model.md`，路径看 `project-layout.md`，产物看 `build-output.md`，进度看本文件。重述即分叉。
4. **每轮结束只改三处**：`ARCHITECTURE.md` §13 轮次记录、本文件第 2/4 节、受影响的那份契约。

## 7. 已知的坑（已经踩过，不要重踩）

| 坑 | 表现 | 正确做法 |
| --- | --- | --- |
| 缩进伪表格 | 用空格对齐、没有竖线的「表格」渲染成乱码文本 | 所有表格必须 `|` 开头结尾 + `| --- |` 分隔行 |
| 同一个字段两处定义 | 一处改一处不改，最后没人知道哪个对 | 只在一份文件定义，其余引用编号 |
| 「看起来完整」的散文 | 准备物写了 3000 字但没有判据 | 每条准备物必须有反例与冻结日期 |
| 版本不兼容只在 install 时暴露 | TS 7 + 类型感知 lint 装不上 | 锁版本前先查 peerDependencies（见 D-028） |
| symlink 当薄适配 | Windows 未开发者模式下读出来 0 字节 | 用转发（一行 `@AGENTS.md`），不用符号链接 |

## 8. 更新规则

- 本文件的第 2 节「现在在哪」与第 4 节「待做什么」**每轮必须更新**，其余小节只在方法变化时改。
- 行数列用「量级」（340+ / 830+），不要写精确行数——精确数字每改一次就过期，反而制造不可信。
- 每轮结束时的轮次记录只写「做了什么、为什么这么选、踩了什么坑」，不写过程流水账。
