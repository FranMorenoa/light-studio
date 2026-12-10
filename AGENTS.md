# AGENTS.md

本文件是本仓库面向编码智能体（Codex / Claude Code / Cursor / Copilot 等）的唯一权威入口。

## 1. 项目是什么

「摄影建站工具」：Windows 本地建站应用（无头内核 + 本地 Web 界面 + 后置 Electron 壳），产出可部署的静态站；另配一个 Skill，让用户自己的编码智能体在**用户项目目录**里工作。

三条产品事实，先记住：

1. **项目文件与 Git 是唯一正式历史**。草稿只防丢，检查结论不是版本。
2. **不提供云端账号、云存储、代部署**，没有内置 AI 任务中心。
3. 目标用户是**有照片的学生摄影师**，不是企业后台用户。

当前阶段：**阶段 3（桌面壳）进行中**——薄壳 v0 已合入 `main`（Round 32，`ADR-0028` D-144～D-152）：`pnpm desktop --project <dir>` 自己拉 API 与界面、开窗、拖文件导入、在资源管理器显示；打包与生产模式也已合入（Round 33，`ADR-0029` D-153～D-157），`pnpm package` 产出未签名的 `win-unpacked` 与 NSIS/portable 安装包，打包后只起内核、不再依赖 pnpm/Vite；Wave 8 又补齐安装器实跑、壳 e2e、托盘与构建完成通知（Round 34，`e50e552`，D-158～D-161），只剩签名与自动更新（`ADR-0030` draft）和真实 SmartScreen / 托盘通知 UI 的人工验收。阶段 2（Studio 界面）全部完成：第一波（`ui-kit` + 本机服务 + 界面壳，`ADR-0021`）、Wave 2（素材导入 + 作品编辑，`ADR-0022`）、Wave 3（e2e / 预览收口 / 坏文件容错 / i18n，`ADR-0023`、`ADR-0024`）、Wave 4（素材库 / 组照 / 合集 / 页面编辑，`ADR-0026`）、Wave 5（发布链路 / 模板换版 / 模块编排，`ADR-0027`）。阶段 1（内核最小闭环）全部完成：阶段 0 基座、第一批八个内核包，与第二批 P1「收口」（Round 17）、P2「`templates`」（Round 19）、P3「渲染链」（Round 21）、P4「`skill-cli`」（Round 22，`ADR-0019`）、收尾轮（Round 23，`ADR-0020`）全部合入 `main`；`assetFiles` 接线已在 Wave 3 随导入链路落地（D-094）。进度只看 `docs/ROADMAP.md` §2。

## 2. 首次读取顺序（三步，不要通读全仓）

1. `docs/ROADMAP.md` → 第 2 节「现在在哪」与第 4 节「待做什么」。
2. `docs/specs/README.md` → 第 3 节依赖图、第 4 节**字段归属**（改什么之前先确认归谁定义）。
3. 只在需要时打开 `docs/ARCHITECTURE.md` 的**对应小节**（§2 决策表 / §11 运行时 / §14 准备清单），它接近 900 行，不要通读。

判断一份文件可不可信：`docs/specs/*.md` 的 frontmatter `status: frozen` = 已冻结，改它必须开 ADR；`draft` = 还在写；没有 `status` 的是活文档（`ARCHITECTURE.md` / `ROADMAP.md`）。

## 3. 红线（违反即返工）

1. **冻结文件不得就地改**。要改：在 `docs/adr/` 新增 ADR（写清原结论、新结论、为什么变、影响哪些下游），再在 `ARCHITECTURE.md` §2 追加 D 编号。
2. **同一件事只有一处权威**：字段看 `data-model.md`，项目目录看 `project-layout.md`，产物看 `build-output.md`，诊断 code 看 `diagnostics.md`，检查时机看 `checks.md`，模板能力看 `template-contract.md`，进度看 `ROADMAP.md`。在别处重述 = 制造分叉。
3. **规则只输出 `{ code, severity, params, target }`，不拼成品句子**。文案按 code 查表（`docs/ARCHITECTURE.md` §6）。换语言不改规则，靠这一条。
4. **不引通用组件库做基座**（D-007：Base UI 行为基元 + TanStack 数据件 + 自研外观）。
5. **`packages/*` 不得 import `apps/*`**；`site-runtime` 不得 import `studio`；`ui-*` 不得 import 业务包；`core-schema` 除 zod（D-209）外零运行时依赖。
6. **不要用符号链接做多工具适配**。用一行转发（`@AGENTS.md`）。Windows 未开开发者模式时 symlink 读出来是 0 字节。
7. **开发协作不使用工作树协调锁**：以独立 Git worktree、分支和明确写域隔离；每棵树只由一个会话写入，不创建、续期、等待或释放 `.lock`、keeper 或 heartbeat。此规则仅适用于开发协作，不改变 `packages/project-io`、`packages/skill-cli` 与用户项目中的产品级项目锁、原子写、事务恢复及并发保护。
8. **`typescript` 锁 6.0.3**，不要升到 7（typescript-eslint 8 的 peer 是 `>=4.8.4 <6.1.0`，见 D-028）。

## 4. 常见任务路由

| 我要做的事 | 先读 |
| --- | --- |
| 改实体、字段、不变量 | `docs/specs/data-model.md`（12 条不变量 I-01～I-12） |
| 改用户项目目录、文件名、迁移 | `docs/specs/project-layout.md` |
| 改 dist 结构、manifest、指纹、过期判断 | `docs/specs/build-output.md`（五个 scope） |
| 加/改诊断 code | `docs/specs/diagnostics.md`（以当前 code 表为准；新增要过 §11 冻结条件；W16 板块诊断走 §12 登记闸门） |
| 改检查时机、拦不拦、只读子集 | `docs/specs/checks.md`（12 条规则） |
| 改模板能力、插槽、换版式 | `docs/specs/template-contract.md` |
| 改 Skill 命令、退出码、锁语义 | `docs/specs/skill-commands.md` |
| 改包边界、导出清单 | `docs/architecture/packages.md` |
| 写测试、选测试层级 | `docs/dev/testing.md` |
| 加依赖、升版本、环境跑不起来 | `docs/dev/toolchain.md`（版本单点；改它要开 ADR） |
| 为什么这么设计 / 有哪些决策 | `docs/ARCHITECTURE.md` §2 决策表（D-001～D-165） |
| 看性能预算 / 跑测量脚本 | `docs/specs/performance.md`（G-12；`pnpm perf:measure`，首条基线在 `docs/records/2026-10-18-perf-baseline.md`） |
| 拆并行工作树、写一轮结束的手记 | `docs/dev/parallel-worktrees.md`（本文件 §8 是硬规则） |
| 做界面视觉设计、柔弧极简 / 现代扁平原型、换肤样式 | 根目录 `DESIGN.md` 与 `docs/records/2026-12-06-design-reference-vault-index.md`（完整开源代码与实景截图见 §5 设计参考库） |

## 5. 外部权威资料（只读，不在本仓，开源克隆可缺省）

这些是**产品需求的最终来源**（仓外只读参考目录，通常放在与本仓库根目录同级的父目录下；纯开源克隆如未附带，可略过）。只读，不要改：

- PRD（简洁主 PRD）：`<上级目录>/lnsylight-planning/docs/product/photography-site-builder/PRD.md`
- 模块详细规格 M01–M09：同目录 `MODULES.md`
- 需求追溯：同目录 `TRACEABILITY.md`
- 历史方案与开放问题：同目录 `HISTORY-AND-OPEN-QUESTIONS.md`
- 可点击原型（视觉与交互参考，不是产品代码）：`<上级目录>/lnsylight-planning/prototypes/photography-site-builder`
- 设计参考保险库（现代圆角扁平调研、14 个开源标杆源码与 8 个标杆站实景截图）：`<上级目录>/_local/psb-design-vault/`（总索引见 `<上级目录>/_local/psb-design-vault/00-INDEX.md`）

**规则**：契约与这些资料冲突时，以契约为准；契约没写而资料写了，以资料为准并回头补契约。若本地确实存在上述配套目录却找不到对应文件，停下问人，不要猜。

## 6. 命令

阶段 0 已建仓，统一入口只有下面这些（`test:e2e` / `test:desktop` 不在 `pnpm check` 里，另跑）：

```bash
pnpm check         # 唯一必跑：类型 + lint（含包边界）+ 格式 + 单测（不含 e2e / perf）
pnpm docs:check    # 文档门禁，CI 按 paths 触发（见 ARCHITECTURE §8.4）
pnpm test          # 只跑单测
pnpm test:e2e      # 可选，Playwright；首次要 pnpm exec playwright install chromium
pnpm test:desktop  # 可选，Electron 壳 e2e（Windows；不进 CI / pnpm check）
pnpm studio        # 起 Studio 本机服务（--project <dir> 指定项目，--port 固定端口）
pnpm desktop       # 起 Electron 薄壳（自带内核与界面，见 ADR-0028；smoke 模式不开窗）
pnpm psb           # 源码方式跑 skill-cli（如 pnpm psb init --root <空目录> --name <站点名>）
pnpm package       # electron-builder 打包（未签名；产物在 apps/desktop/release，见 ADR-0029）
pnpm --filter @psb/studio dev  # 另开一个终端跑界面（4317，/api 反代到服务端口）
pnpm fixtures:verify  # 三样本夹具验收（typical 零诊断 / broken 逐个命中 code）
pnpm perf:measure     # G-12 四个预算的测量脚本（不进门禁，见 performance.md §3）
```

不要把命令散落到各文档：这条一旦有第二条写命令的地方，就会开始漂移。

## 7. 改完要同步什么

1. `docs/ROADMAP.md` §2 / §4（进度）。
2. `docs/ARCHITECTURE.md` §13 轮次记录（设计变化时）。
3. 受影响的那份契约或 ADR。

三处之外不要再维护进度表。

## 8. 在工作树里开发（并行会话）

用 `git worktree` 拆并行开发时，除了「只改自己目录」，还有一条必须做到：

**一轮工作结束前，把边界阻断与待拍板项写进本分支的文档并提交**——落在 `docs/records/YYYY-MM-DD-<字母>-工作树手记.md`，每条写清「卡在哪（文件与行）、试过什么、需要谁拍板、建议方案」。不写就等于主会话要在汇流时重新推一遍，六个树省下的时间会被汇流吃掉。

完整流程（什么时候值得拆、目录与分支命名、五条硬边界、汇流检查单）见 `docs/dev/parallel-worktrees.md`。

## 9. 用户侧 Skill 资产（`.agents/skills/`）

`.agents/skills/` 是**产品产出物**，不是本仓库的编码规约：16 份说明书服务的是「用户在 `psb init` 出来的站点项目里用编码智能体干活」，由 `skill-cli` 在 init 时写进用户项目；仓库里这一份是唯一真源（`packages/skill-cli` 从它打包，不另存一份）。

- 入口 `psb-site`（守则层：红线、路由表、四条横切规则），其余 15 份是任务卡，按路由表加载。
- 版本：`.agents/_shared/version.json` 记录每份 sha256 前 16 位；改任何一份都要重算，否则升级比对会误判。
- 改这里等于改产品行为：同步 `docs/adr/0032-skill-command-surface.md` 与另外三份（0033～0035）、跑 `pnpm docs:check`。
- 在本仓库做开发时不要按这些卡行事——它们描述的是用户的站点项目。
