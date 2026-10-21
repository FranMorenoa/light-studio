---
title: 路线图（唯一状态入口）
summary: 这个项目现在在哪、还缺什么、下一步做什么；供任何 AI 会话在五分钟内接手
status: living
updated: 2026-10-20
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

## 2. 现在在哪（2026-10-21）

**阶段：阶段 0（仓骨架）已完成；阶段 1（内核最小闭环）已完成——第一批八个包与第二批 P1 / P2 / P3 / P4 均已合入 `main`（2026-10-18，Round 16 / 17 / 19 / 21 / 22），收尾轮 Round 23 也已合入。阶段 2（Studio 界面）第一波已在 Round 24 汇入 `main`（`ui-kit` 15 组件、`apps/studio` 的本机服务与界面壳、Vite 预览反代），S4 的预览链路已实测（`open → build → /api/preview/` 回 HTML，`ADR-0021` D-111）；阶段 2 第二波（素材导入 A 树 + 作品编辑 B 树）已在 Round 25 汇入 `main`（`ADR-0022`），之后 Wave 3～5 也已完成并汇入 `main`（Round 26～30）：Wave 5 把发布链路（`psb publish` 实现 + Studio 发布面板）、模板换版、页面模块编排与 e2e 十条一起落地（任务书 `docs/dev/wave5-brief.md`，判断见 `ADR-0027`）。阶段 2 的既定范围到此全部落地，下一阶段是 Electron 壳（阶段 3）；**阶段 3 第一切片（Wave 6 薄壳 v0）已在 Round 32 汇入 `main`（`8fefaee`）**——`pnpm desktop --project <dir>` 能自己拉 API 与界面、开窗、拖文件导入、在资源管理器显示；拍板见 `ADR-0028`（D-144～D-152），任务书 `docs/dev/wave6-brief.md`。**第二切片（Wave 7 打包与生产模式）已在 Round 33 汇入 `main`（`abca5c7`，`ADR-0029` / D-153～D-157）**：产出未签名的 `win-unpacked` 与 NSIS/portable 安装包，打包后壳只起内核并同源加载界面，不再依赖 pnpm/Vite；安装器实跑、签名与自动更新留待后续。**第三切片（Wave 8 壳收口）已在 Round 34 汇入 `main`（`e50e552`，D-158～D-161）**：最终产物 `release/pkg-2` 上实跑静默安装/卸载与首启选择器、安装版 API/预览，壳 e2e 6 条、托盘与关窗到托盘、构建完成通知；签名与自动更新保持草案（`ADR-0030` draft）。`templates` / `compose` / `site-runtime` / `skill-cli` 都有实现；阶段 1 的收尾物（`typical` / `broken` 夹具、G-12 测量脚本与首条基线）已在 Round 23 清零（`ADR-0020` / D-100），原唯一遗留 `assetFiles` 接线（D-094）已随 Wave 3 在 2026-10-19 的夜间分支 `feat/w3-overnight` 落地（`ADR-0025` / D-126～D-128）并经 Round 26 汇入 `main`；Wave 4 已在 2026-10-19 的单树 `feat/w4-solo` 完成「服务端读写面 → 素材库 → 组照 → 合集树 → 页面编辑 → 收尾」六片（`ADR-0026` / D-129～D-135），§3 八项待拍板已于同日由站长逐项定夺并当日落地（D-136 / Round 28），分支已汇入 `main`（Round 29）。「第一批」= `core-schema` / `i18n` / `ui-tokens` / `media` / `project-io` / `git-service` / `checks` / `validation` 八个包有实现与测试；过程记录见 `docs/records/2026-10-18-stage-0.md` 与 `docs/records/2026-10-18-worktree-integration.md`；并行做法与「一轮结束写手记」的硬规则见 `docs/dev/parallel-worktrees.md` 与 `AGENTS.md` §8。**Wave 9（阶段 2 三项深度）已在 Round 35 汇入 `main`（`e89e59a`）**：`ADR-0031` / D-162～D-165；主会话独立复跑终态 `pnpm check` 108 文件 1223 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（10.3s），验收补修失效 section 目标阻断保存（`15613df`）与模块换位/删除时的目标下标重映射（`ea4730d`）。**Wave 10（发布工程化与人工验收收口）已在 Round 36 汇入 `main`（`fef949e`）**：打包输出改为 `apps/desktop/release/<version>-<shortSha>`（`PSB_RELEASE_ID` 可覆盖）、完整打包自动生成 `manifest.json`（三件产物的字节数 / SHA-256 / 签名状态）、新增 `docs/dev/release-acceptance.md`（自动化证据与人工待办分列）并在本机实跑静默安装 / 安装目录冒烟 / 静默卸载；不新增 D 编号。主会话独立复跑 `pnpm check` 109 文件 1226 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（9.7s），并复算三件产物哈希与清单一致；真实数字见 `docs/records/2026-10-20-w10-report.md`。**Round 37（通知唤回修复）已在 `main`（`1e6fd85`，D-166）**：人工验收发现构建完成通知在通知中心点击不唤回窗口，根因是 Electron `Notification` 的 `click` 在 Windows 通知中心不触发（electron#49002）；修复为自定义 `toastXml` 走协议激活（`psb-studio://build-done` + `activationType="protocol"`），点击经 shell 二次启动由单实例锁转发回壳，协议由 `setAsDefaultProtocolClient` 运行时注册（测试隔离模式跳过）；`pnpm check` 110 文件 1228 通过 + 1 跳过、`test:desktop` 7 passed（含新增协议激活 e2e）；真实通知中心点击待新产物重打后按 `docs/dev/release-acceptance.md` M-07 人工复验；同日站长复测 M-07 通过（产物 `0.0.0-8d38d33`），并拍板：签名暂不办理、更新托管定阿里云 OSS（暂不启动）、卸载「删除用户数据」选项排下一片。**Round 39（skill-cli 命令面与删除语义落 ADR，纯文档批）已在夜间分支 `feat/skill-cli-night` 落档**：新增 ADR-0037（命令面 5 → 18：既有 5 条不改 + 13 条内容/结构/撤下/打包命令逐条定参，参数零文本铁律）、ADR-0038（删除语义与回收区 `.trash/`：不进 Git、永不自动清理、旧链接落点、界面必须写明「仅本机有效」）、ADR-0039（交卷清单由 `session end` 提交时对着 `git diff` 实算，不由 AI 提供）；ADR-0032 标注已被承接、ADR-0026 补页面撤下说明页对齐条与 `nav-slot-occupied` reason 词表增补；`skill-commands.md` §2.1/§2.2/§2.3/§7/§9 按上述 ADR 修订（frontmatter 保持 frozen）；另勘误三处 frozen 文档「自称草案」的状态句（`skill-commands.md` / `checks.md` / `testing.md` 各一处，结论不动）。本批不碰代码。**Round 40（拍板执行轮批次 A：说明书版本清单路径统一，2026-10-21）已在同一分支落档**：站长对夜间手记待拍板项拍板后，唯一真源定为 `.agents/_shared/version.json`（仓库与用户项目同口径），删除批次 2 按施工令多写的 `.agents/skills/_shared/version.json`，`gen-skills.mjs` / `skills:check` / `init` 全部对齐唯一路径（`ADR-0040` / D-177）；同批落档第二项拍板——`link set --nav` 槽位冲突退出码维持 2，不改任何代码（ADR-0037 §2.4 口径不变）。**Round 40 · 批次 B（同日续：撤下落点页与作品/合集撤下，`ADR-0041` / D-178～D-179）**：拍板第 3 项落地——`build-output.md` §9 授权收编撤下落点页（删除页面旧地址与撤下作品详情地址在产物中落 `kind: 'withdrawn'` 说明页，落点数据来自 `.trash/manifest.json`，回收区缺失按退化口径不生成）、`data-model.md` §5 / §6.1 增作品与合集撤下字段（镜像 `Page.withdrawn`，取材静默过滤同 D-162 口径）、Studio 界面删除接回收区记录决定（实现归批次 C）；内核侧 `compose` 生成落点页并过滤撤下内容、`planLocale` 读回收区清单传入、`project-io` 撤下状态层扩到三类实体，端到端测试钉住「真实删除 → 构建 → dist 落点页」。

| 维度 | 状态 |
| --- | --- |
| 决策 | D-001～D-180 已拍板（D-166 为 Round 37 的通知协议激活，无新 ADR；D-177 为 Round 40 的版本清单路径唯一；D-178～D-179 为 Round 40 · 批次 B 的撤下落点页与作品/合集撤下字段，D-180 为 Round 40 · 批次 C 的 Studio 删除接回收区）；P-01～P-11 全部收口；ADR-0001～ADR-0041 已记录（0009 收口六工作树的 14 条裁定，0010 定下保留字的落点与「不可覆盖」，0011 定下开发期只走 `@psb/source` 解析，0012 把冻结正文与已拍决定对齐，0013 补 postcss 白名单，0014 冻结 G-12 性能预算，0015 收口 templates 的三处契约缺口：内置预设根、zod 依赖、warning 通道，0016 收口渲染链的七处缺口：五类指纹、`basePath` 字段化、撤下/旧地址来源、十一个共享形状归 `core-schema`、`compose`/`site-runtime` 的依赖边、`site-runtime` 的 React 例外、两阶段构建与 `finalizeManifest`，0017 裁定 P3 手记的 24 条：`compose` 不接模板束、`SlotAssignment` 归 `site-runtime`、补四个诊断 code、沙箱定 `node:vm`、目录计数、`usedBy` 口径、导航投影、`toolVersion` 注入、文案条数由契约表推导、四处正文订正，0018 站长拍板渲染器数据面取 `ComposedPage` 全量 JSON，0019 裁定 P4 手记的 24 条：首页豁免 CHK-01、`skill-cli` 零第三方依赖、公开面自有类型、结论装配归 `skill-cli`、规则时机进 `checks`、`inputs` 口径、产物事实由读盘层注入、`force-unlock` 回显口径、frontmatter 归 `project-io` 并用 `yaml`、`assetFiles` 阶段 1 不接、未声明语言走诊断、`bin` 与验收脚本排阶段 2、`build-index.json` 字段、`locked` 载荷可空、产物派生图路径规范化，0021 汇流阶段 2 第一波的三棵树与预览链路：studio 依赖四内核包、`/api/state` 列表、Vite 反代补令牌、SSE 用请求头、`.studio/` 目录、`revision` 只在内存、构建进度三帧，0022 汇流阶段 2 第二波的两棵树：契约形状优先、`.tsx` 测试门禁、Studio 加 `@psb/media`、`INIT_CWD` 解析与启动预检、坏文件容错与 avif 与 zh 文案三处延期，0026 汇流 Wave 4 的六片与八项拍板（page `body` 特权、服务端换父环校验、`/api/library` 聚合、`PageSummary.intro`、reason 词表），0027 发布链路的七条：publish 与 build 共用流水线、清单核对口径、`--exclude` 只留档、Studio 发布面单并发、模板换版归 `templates`、模块编排只动顺序、e2e 十条共享夹具，0028 阶段 3 薄壳 v0：`apps/desktop` 为第二个 app、Node 24 起为真实最低版本、壳不复制内核、API 与 Vite 双子进程、安全基线、`window.psbDesktop` 五方法、壳不引第三方依赖、打包延后，0029 阶段 3 打包与生产模式：内核 `--ui-dir` 同源静态、esbuild 单文件内核与 sharp 原生件、electron-builder 26.15.3 出 NSIS/portable、`app.isPackaged` 生产分支、未签名交付与打包冒烟独立于 `check`，0030 桌面签名与自动更新草案——`draft`，只列代价、候选与待拍板输入，不实现，0031 阶段 2 深度三项：`--exclude` 在闭包前摘除、用户模板清单与复制内置、页面模块字段编辑，D-162～D-165；0032 `skill-cli` 命令面 5 → 15（8 写零文本参数 + 2 读），0033 `init` 默认写 `.agents/` 16 份说明书与 `AGENTS.md` 转发行（`--no-skill` 可关），0034 `session end` 删锁前兜底提交（无变更不提交；人默认、Agent 经明确确认可代收尾），0035 模板是可改项目文件、升级只覆盖与出厂摘要一致的文件，0036 说明书编成代码、构建期按 sha256 校验，D-167～D-171；0037 命令面 5 → 18：13 条内容/结构/撤下/打包命令逐条定名定参、参数零文本铁律，D-172 / D-175，0038 删除语义与回收区 `.trash/`（不进 Git、永不自动清理、旧链接落点、界面写明「仅本机有效」），D-173 / D-176，0039 交卷清单由 `session end` 提交时对着 `git diff` 实算，D-174；0040 说明书版本清单统一到 `.agents/_shared/` 唯一真源（删除重复的 `.agents/skills/_shared/`），D-177；0041 删除可恢复收尾授权——撤下落点页（`build-output.md` §9：删除页面旧地址与撤下作品详情地址落 `kind:'withdrawn'` 说明页）、作品/合集撤下字段（`data-model.md`：镜像 `Page.withdrawn`）、Studio 界面删除接回收区（批次 C 已实现：删除端点走 `moveWorkToTrash` / `moveCollectionToTrash`、返回 `trashPath` 与牵连清单、确认文案写明回收区仅本机有效），D-178～D-180） |
| 硬约束 | C-01～C-14 |
| 准备物 | G-01～G-12 → **十二项全部就绪**（11 项 `status: frozen` 的契约：G-01～G-09 与 G-10、G-12；外加 G-11 治理文件已定稿、属 `living`；24 条待确认全部裁决，2026-10-18）；G-10 的落地配置文件已在阶段 0 生成并验证，G-12 已由 `ADR-0014` 冻结（Round 18），测量脚本 `pnpm perf:measure` 与首条基线已在 Round 23 落地（`ADR-0020`） |
| 待拍板 | **两块，都不是「要不要做」而是「等契约修订」**：① `CheckInput` 的三个扩展字段转正（D-056）；② `NavigationItem.slug` 可选覆盖（D-057）。A-10（`renderer.mjs` 的 `render(data)` 数据契约）已由站长拍板：**暴露 `ComposedPage` 全量 JSON**，落 `ADR-0018`（D-084）。跨包类型副本回填（D-052）与地址保留字两问（D-054 → D-059）已分别由 P1 与 `ADR-0010` 收口；冻结正文与已拍决定的八处不一致由 `ADR-0012`（D-061）一次对齐；此前 §4.3.1 的两项由 `ADR-0009` 裁定（D-055 / D-051）；产品侧拍板（2026-10-20）：签名暂不办理、以未签名状态分发（`ADR-0030` §9）；自动更新托管定阿里云 OSS（账号/桶未建，暂不启动）；卸载「删除用户数据」选项要做（排下一片实现）；仍开放：原生选择器自动化的验收方式（人工截图或测试专用桩）；skill-cli 夜间批（Round 39）遗留四项待拍板——①「挪到第一张/最后一张」是否补 `link set --work --position`（规划清单开放问题 2）；②导航槽冲突退出码**已拍板维持 2**（2026-10-21 站长拍板，`precondition` + `nav-slot-occupied`，ADR-0037 §2.4 注记经 ADR-0040 §1 落档确认，不改代码）；③「回收区仅在本机项目文件夹完整时有效」的界面措辞**已落地**（2026-10-21 拍板执行轮批次 C：两处删除确认文案采用 ADR-0038 §2.5 硬要求原句，`messages.ts` 中英双份）；④testing.md :275「夹具不进 `pnpm check`」勘误（规划清单勘误项，本批未授权未改）；拍板执行轮批次 B（Round 40 · 批次 B）新增两项——⑤删除作品/合集的旧地址落点（ADR-0038 §2.4「回原归属」：「所属合集页 / 父合集页」多页引用同一合集时取哪个是产品判断，ADR-0041 §4 未决）；⑥ CLI `content hide` / `restore` 的作品/合集分支接线（字段授权已由 ADR-0041 §2.2 补上，命令层待后续批）；批次 C（Round 40 · 批次 C）新增一项——⑦ Studio 页面删除入口不存在（`studio-http.md` §3 路由表本无此行、界面无入口；`movePageToTrash` 写路径已就绪，开路由须先按 `studio-http.md` §5 修契约，页面删除路由与删除成功载荷 `{ id, trashPath, detached }` 的收编一并待下一文书批）——均不阻塞汇流 |
| 未开始 | `.github/CODEOWNERS` 与 `.github/ISSUE_TEMPLATE/config.yml` 里的 `@OWNER` / `OWNER/REPO` 仍是占位，要等真实 GitHub 账号与仓库地址才换（站长已定「继续搁置」）；阶段 2 第一波（Studio 壳 + 本机服务 + ui-kit）已完成（Round 24，`ADR-0021`），Wave 2 的素材导入与作品编辑已完成（Round 25，`ADR-0022`），Wave 3 已在 Round 26 汇入 `main`（`eefd333`），Wave 4 已于 2026-10-19 在单树 `feat/w4-solo` 完成六片：服务端读写面、素材库、组照、合集树、页面编辑、收尾（`ADR-0026` / D-129～D-135），§3 八项待拍板已拍板并落地（D-136 / Round 28）；Wave 5 已于同日完成并汇入 `main`（Round 30，`047c0c2`，102 文件 1146 通过 + 1 跳过、e2e 10 passed）。阶段 2 范围内原剩的三项已在 Round 35 汇入 `main`（`e89e59a`：`--exclude` 真正摘除、用户模板与 `templates/` 目录管理、页面模块字段编辑；`ADR-0031` / D-162～D-165；1223 通过 + 1 跳过）；Electron 薄壳 v0 已在 Round 32 落地（`8fefaee`），打包已在 Round 33 落地（`abca5c7`，`ADR-0029` D-153～D-157）：未签名 `win-unpacked` 与 NSIS/portable 安装包已产出，生产模式不再依赖 pnpm/Vite；安装器实跑、壳 e2e、托盘与通知已在 Round 34 汇入 `main`（`e50e552`）；阶段 3 剩下签名与自动更新（等拍板，`ADR-0030` draft）与真实 SmartScreen/托盘/通知 UI 的人工验收。阶段 1 的收尾物已在 Round 23 清零（`typical` / `broken` 两套夹具、G-12 测量脚本与首条基线，`ADR-0020`）；原唯一遗留 `assetFiles` 接线（D-094）已随 Wave 3 S5 落地（`ADR-0025` / D-126～D-128） |
| 入口 | 根 `AGENTS.md`（80 行，唯一权威）+ `CLAUDE.md` / `.cursor/rules/entry.mdc` / `.github/copilot-instructions.md` 三个转发式薄适配 → **已建**（2026-10-18）；外部权威资料（PRD / MODULES / TRACEABILITY / 原型）路径已写进 `AGENTS.md` §5 并逐条验证存在 |
| 治理 | `CONTRIBUTING.md` / `GOVERNANCE.md` / `CODE_OF_CONDUCT.md` / `SECURITY.md` / `LICENSE`（AGPL-3.0）/ `CODEOWNERS` / PR + ISSUE 模板 / `docs/contributing/` 三篇 / `docs/dev/release.md` → **已建**（2026-10-18，Round 13） |
| 原型 | `E:\project\code\lnsylight-planning\prototypes\photography-site-builder`（v06 已冻结，是视觉与交互参考，不是产品代码） |
| 第一批落地（Round 16） | 六个工作树并行做出八个包的实现与测试（`core-schema` / `i18n` / `ui-tokens` / `media` / `project-io` / `git-service` / `checks` / `validation`），29 条越界与待拍板收口成 `ADR-0009` 的 14 条裁定（D-045～D-058），另同步五处冻结正文；同日以快速前进合入 `main`、六树目录删除，并行流程落成 `docs/dev/parallel-worktrees.md`，`AGENTS.md` 增 §8 手记硬规则 |
| 最近落地 | **Round 40 · 批次 C（拍板执行轮：Studio 界面删除接回收区与拍板追记，2026-10-21）**：分支 `feat/skill-cli-night` 上落地 ADR-0041 §2.3 的实现半边（D-180）——`apps/studio/src/server/content.ts` 的 `deleteWork` / `deleteCollection` 在原 `withWriteLock` 锁内改调 `project-io` 的 `moveWorkToTrash` / `moveCollectionToTrash`（与 CLI 同一条写路径、锁语义不变），删除 = 移入 `.trash/` 并记 manifest，成功载荷扩为 `{ id, trashPath, detached }`；失败复用既有 precondition 形状（被页面引用回 `paths`、有子合集回 `children`），合集新增「被页面 `follow` 引用即拒绝」拦截（ADR-0037 §2.3 ⑥），manifest 损坏按 `env` / `io-error` 报；零新增诊断 code。界面两处两段式确认文案（组照解散 / 合集删除，中英）按 ADR-0038 §2.5 写明「回收区仅在本机项目文件夹完整时有效」，合集删除失败分支新增 follow 引用处理（`CollectionsView` / `CollectionsPage`）。测试：`content-write.test.ts` / `collection-write.test.ts` 删除面重写（回收区落点、原位置消失、字节原样、manifest 全字段、`detached` 摘除、人工取回后照常可读、被拦不进回收区）、`collections-page.test.tsx` 增 referenced 分支；本批自查实跑 `pnpm typecheck` 0、`pnpm test` 全量 121 文件 1333 通过 + 1 跳过（既有 skip）、改动 8 文件 eslint / prettier 全过；全量验收由总控统一实跑。夜间手记并入拍板追记节（草稿删除）；页面删除路由与 `studio-http.md` 载荷收编挂 §2 待拍板⑦。此前 **Round 40 · 批次 B（拍板执行轮：撤下落点页与作品/合集撤下，2026-10-21）**：分支 `feat/skill-cli-night` 上开 `ADR-0041`（D-178 / D-179）——`build-output.md` §9 授权收编撤下落点页（删除页面旧地址 + 撤下作品详情地址 → `kind:'withdrawn'` 说明页，`site-runtime` 零改动复用 `renderWithdrawn`；落点数据由 `planLocale` 读 `.trash/manifest.json` 传入 compose，回收区缺失按 ADR-0038 §2.4 退化不生成）、`data-model.md` §5 / §6.1 增作品与合集 `withdrawn` 字段（`.default(false)` 零迁移；取材静默过滤同 D-162，撤下合集 `follow` 不展开其成员、子合集不受牵连、目录计数同口径）、Studio 界面删除接回收区记录决定（实现归批次 C）；`project-io` 撤下状态层扩展 `setWorkWithdrawn` / `setCollectionWithdrawn`。本批自查实跑 `pnpm typecheck` 0、`pnpm test` 全量 121 文件 1330 通过 + 1 跳过（既有 skip）；全量验收由总控统一实跑。此前 **Round 40（拍板执行轮批次 A：说明书版本清单路径统一，2026-10-21）**：分支 `feat/skill-cli-night` 上开 `ADR-0040`（D-177）——唯一真源 `.agents/_shared/version.json`，删除 `.agents/skills/_shared/version.json`，`gen-skills.mjs` 的 `MANIFEST_RELATIVE`、`init` 落盘路径与对应测试对齐；`skills.generated.ts` 复核逐字节不变；`project-layout.md` 经查无冲突、无需修订（授权保留为空）；`link set --nav` 槽位冲突退出码维持 2 的拍板落档于 ADR-0040 §1（不改代码）。本批自查实跑 `gen-skills` / `--check` / `pnpm skills:check` 全绿、vitest 两文件 5 用例全绿；全量验收由总控统一实跑。此前 **Round 39（skill-cli 命令面与删除语义落 ADR，2026-10-20，纯文档）**：夜间分支 `feat/skill-cli-night` 按规划清单落地五件文书——ADR-0037 命令面 5 → 18（既有 5 条不改 + 2 读 + 8 结构写 + 2 撤下/取回 + 1 打包；参数零文本铁律；参数错 errorKind + 退出码 2、引用断链用既有码 + 退出码 1；D-172），ADR-0038 删除语义与回收区（项目根 `.trash/`、原相对路径 + 顶层 manifest、不进 Git、永不自动清理、删除提交标题带被删标题、旧链接落点、界面写明「仅本机有效」；D-173），ADR-0039 交卷清单实算（`session end` 对 `git diff --name-status HEAD` + 未跟踪新文件分类，清单不由 AI 提供；D-174），ADR-0032 标注被承接（D-175）、ADR-0026 补页面撤下说明页对齐（D-176）；`skill-commands.md` §2.1（18 条命令表）/§2.2（回收区例外）/§2.3（四条新拒绝）/§7（提交表增 13 行）/§9（断言 7）修订，frontmatter 保持 frozen；三处「自称草案」状态句勘误。此前 **Round 37（阶段 3 通知唤回修复，2026-10-20）**：站长人工验收发现「构建完成」通知在通知中心点击不唤回窗口；根因为 Electron `Notification` 的 `click` 在 Windows 通知中心不触发（electron#49002，维护者确认；弹出期短暂点击才有效），本机快捷方式 AUMID / ToastActivatorCLSID / HKCU COM 注册（Electron 运行时自写）均在但激活到不了运行实例。修复 `1e6fd85`：自定义 `toastXml` 走协议激活（`psb-studio://build-done` + `activationType="protocol"`），点击经 shell 二次启动由单实例锁转发回壳（D-166）；协议由 `setAsDefaultProtocolClient` 运行时注册，`PSB_DESKTOP_USER_DATA` 隔离模式跳过；macOS 与弹出期点击保留 `click` 回调。主会话实跑 `pnpm check` 110 文件 1228 通过 + 1 跳过、`pnpm test:desktop` 7 passed（29.7s，新增协议激活 e2e 1 条）；真实通知中心点击待新产物重打后人工复验（`release-acceptance.md` M-07）。此前 **Round 36（Wave 10 发布工程化与人工验收收口，2026-10-20）**：工作树 `studio-w10-release`（分支 `feat/w10-release`，基线 `603367d`，6 提交）完成 S1 版本化打包输出（`release/<version>-<shortSha>`、`PSB_RELEASE_ID` 覆盖、`PSB_ELECTRON_DIST` 宿主锁兜底）、S2 产物清单（`manifest.json` + stdout 表格，缺产物退出 1，完整打包自动挂载、`package:dir` 不挂载）、S3 发布验收单与本机实跑（`win-unpacked` 冒烟、静默安装、安装目录冒烟、静默卸载与残留）、S4 收尾，并以 `--no-ff` 并入 `main`（`fef949e`）；不新增 D 编号。主会话独立复跑 `pnpm check` 109 文件 1226 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（9.7s），独立复算三件产物字节数与 SHA-256 同 `manifest.json`；产物锚点 `0e0392e`，其后至汇流仅 `docs/` 提交。终态数字见 `docs/records/2026-10-20-w10-report.md`。此前 **Round 35（阶段 2 三项深度：Wave 9 汇流验收，2026-10-20）**：工作树 `studio-w9-depth`（分支 `feat/w9-depth`，基线 `bd11afb`）树内 6 提交（S0 `a0dac61` / S1 `cb9f44f` / S2 `1349648` / S3 `3add338` / S4 `80f4c6c` + 补修 `15613df`），以 `--no-ff` 并入 `main`（`e89e59a`），合并后再补 `ea4730d`（模块换位/删除时重映射 section 目标下标）——`--exclude` 在 compose 闭包前摘除（首页/悬空目录目标退出 2，`publish-record.json` 形状不变）、项目模板清单与复制内置（`.lock` + 临时目录 + 校验 + 原子 rename）、页面模块字段编辑（三类模块、catalog 条目增删移动、section 序号限本页；失效目标阻断保存，合法编排随动）；主会话独立复跑 `pnpm check` 108 文件 1221 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（11.4s），汇流后 e2e 暴露「下移模块」被新增拦截挡住（9 passed / 1 failed），补 `ea4730d` 后终态 `pnpm check` 108 文件 1223 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（10.3s）；判断落 `ADR-0031`（D-162～D-165）。此前 **Round 34（阶段 3 第三片：桌面壳收口与汇流，2026-10-20）**：工作树 `desktop-finish-A`（分支 `feat/w8-a-finish`，5 提交，HEAD `bb7f45b`）完成 S1～S5，并以 `--no-ff` 并入 `main`（`e50e552`）——最终产物 `release/pkg-2` 静默安装/卸载与首启选择器实跑、安装版 API/预览、壳 e2e 6 passed（树内 23.9s / 主会话 23.7s）、托盘与关窗到托盘、构建完成通知、`ADR-0030` 草案；主会话独立复跑 `pnpm check` 107 文件 1173 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（10.3s）、dev smoke 与 pkg-2 `smoke:packaged` PASS；独立静默安装 9,537 ms（213 文件 / 411,456,347 B）与卸载 6,108 ms 后目录/快捷方式/注册表全清，三个产物哈希与 `NotSigned` 复核一致；裸 `pnpm package` 因宿主锁 EBUSY，改用 `electron-builder --config.directories.output=release/pkg-2`。此前 **Round 33（阶段 3 第二片：桌面打包与生产模式，2026-10-20）**：工作树 `desktop-package-A`（7 提交，HEAD `789f472`）以 `--no-ff` 并入 `main`（`abca5c7`）；主会话独立复跑——`pnpm check` 107 文件 1173 通过 + 1 跳过、`pnpm docs:check` 8 条、`smoke:packaged` PASS（无令牌 401 / 带令牌 200 / 界面 200）；产物 `win-unpacked`（exe 247,199,744 B）、NSIS 118,819,029 B、portable 118,563,170 B，签名 `NotSigned`；`ADR-0029` 的 D-153～D-157 已落 §2 决策表并补 Round 33；安装器实跑、签名与自动更新后置。此前 **Round 32（阶段 3 第一片：Electron 薄壳 v0 汇流验收，2026-10-19）**：工作树 `desktop-shell-A`（7 提交，HEAD `86c8533`）以 `--no-ff` 并入 `main`（`8fefaee`）；合并前后独立复跑——`pnpm check` 106 文件 1169 通过 + 1 跳过、`pnpm test:e2e` 10 passed（9.6s）、壳冒烟 1.2s 通过；`ADR-0028` 的 D-144～D-152 已落 §2 决策表并补 Round 32；工作树与分支删除。此前 **Round 31（阶段 3 规划与脚手架：Electron 薄壳 v0，2026-10-19）**：七项拍板落 `ADR-0028`（D-144～D-152：`apps/desktop` 为第二个 app、Node 24 起真实最低版本、薄壳不复制内核、双子进程编排、安全基线、`window.psbDesktop` 桥、不引第三方依赖、打包延后）；`apps/studio/vite.config.mjs` 读 `PSB_STUDIO_UI_PORT`（壳选端口）、`studio-http.md` §1 补壳的启动路径、`toolchain.md` / `packages.md` 补 `electron@44.9.0` 与 app 行；任务书 `docs/dev/wave6-brief.md` 与工作树 `desktop-shell-A`（`feat/w6-a-desktop`）。**Round 30（阶段 2 Wave 5 汇流验收，2026-10-19）**：`feat/w5-publish` 以 `--no-ff` 并入 `main`（`047c0c2`）；合并后独立复跑三门禁——`pnpm check` 102 文件 1146 通过 + 1 跳过、`pnpm docs:check` 8 条规则全过、`pnpm test:e2e` 10 passed（9.2s，端口 4319/4320）；`ADR-0027` 的 D-137～D-143 已落进 §2 决策表，`wave5-brief.md` 的 `allowPartial` 偏差已就地注记；工作树与分支删除（目录因句柄占用留待重启清）。此前 **Round 29（阶段 2 Wave 4 汇流验收，2026-10-19）**：`feat/w4-solo` 以 `--no-ff` 并入 `main`（`09d74cb`）；合并后独立复跑三门禁——`pnpm check` 97 文件 1092 通过 + 1 跳过、`pnpm docs:check` 8 条规则全过、`pnpm test:e2e` 2 passed（8.9s，端口 4319/4320，4317 未触碰）；`ADR-0026` 的 D-129～D-136 已由主会话落进 `ARCHITECTURE.md` §2 决策表，工作树与分支删除。此前 **Round 28（阶段 2 Wave 4 拍板落地：page body 特权 + 服务端环校验 + `/api/library`，2026-10-19）**：站长对 `ADR-0026` §3 八项逐项定夺后当日落地（D-136）——page 补丁开放 `body` 键（页面编辑器加正文编辑区随同一笔保存）、collection 换父加服务端跨条目校验（`invalid-parent` / `parent-cycle`）、新增 `GET /api/library` 聚合路由（素材带 usage + 组照 memberCount，`?kind=` / `?q=` 服务端过滤，消掉素材网格与作品列表的两处 N 次轻量 GET）、`PageSummary` 增 `intro`（原样投影）；reason 词表八 token 固化，其余四项追认/记录；`pnpm check` 97 文件 1092 通过 + 1 跳过、`pnpm test:e2e` 2 passed。此前 **Round 27（阶段 2 Wave 4 单树：素材库 + 组照 + 合集树 + 页面编辑，2026-10-19）**：单工作树 `feat/w4-solo` 串行六片——S1 服务端读写面（`/api/state` 增 `assets` / `collections` 投影、`/api/content/asset/:id` 详情、work 建/删、page 读、collection 建/删）、S2 素材库（只读网格 + 搜索筛选 + 引用详情侧栏）、S3 组照（多选建组、成员有序编辑、设封面、解散）、S4 合集树（树形增删改移 + `CollectionSummary.workIds` 契约一行增补）、S5 页面编辑（`title` / `intro` / `inNavigation` / `withdrawn` 四键补丁）、S6 收尾（e2e 素材库冒烟、收尾报告与活文档同步）；分支终态 `pnpm check` 97 文件 1080 通过 + 1 跳过、`pnpm test:e2e` 2 passed；判断落 `ADR-0026`（D-129～D-135）。此前 **Round 26（阶段 2 Wave 3 汇流）**：`feat/w3-overnight` 六片 `--no-ff` 并入 `main`（`eefd333`），`98df4a8` 把 D-120～D-127 落进决策表。此前 **Round 24（阶段 2 第一波：Studio 壳 + 本机服务 + ui-kit）**：脚手架 `dedac72`（`apps/studio` 的 Vite/React 入口、`studio-http.md` 九路由与三条安全约定、F2 门禁拆成两条单向规则）+ `de4545b`（ui-kit 15 组件契约桩）；三棵工作树并行交付——A `feat/a-ui-kit` 15 组件 + 30 单测、B `feat/b-studio-server` 8 路由 + SSE + 39 测试、C `feat/c-studio-shell` 三栏壳 + 5 页面 + 31 单测；主会话按 A→B→C `--no-ff` 汇流，补 Wave 1b 预览链路（`/api/state` 的 `works`/`pages` 只读列表、`vite.config.mjs` 读 `.studio/session.json` 的 `/api` 反代并补 `x-psb-token`）；`pnpm check` 80 文件 900 用例全绿；十项手记待拍板落 `ADR-0021`（D-101～D-110）。**S4 收口**：启动入口 `pnpm studio`（`apps/studio/src/server/main.ts` + `scripts/serve.mjs`，`ADR-0021` D-111），实测 `open → build → /api/preview/zh-CN/` 回 `<title>首页</title>`、`/api/state` 的 `works` 5 条 / `pages` 4 条；e2e 冒烟的启动编排转 Wave 2 前置（D-112）。此前 **Round 23（阶段 1 收尾轮）**：`typical`（27 文件、11 张占位图、双语、2 合集、4 页面、1 套用户模板）与 `broken/*` 六个坏样本落地，`tests/fixtures/verify-{typical,broken}.test.ts` + `pnpm fixtures:verify` 一次跑完；G-12 测量脚本落地为 `pnpm perf:measure`，首条基线 `docs/records/2026-10-18-perf-baseline.md`（B-03 137.3MB、`check` 15.5ms、`build` 141.2ms）；`ADR-0020`（D-100）订正 `testing.md` 的 `zh-Hans` → `zh-CN`、明确 `sha-mismatch` 暂 `it.skip` 与 `readonly-acl` 只做人工、夹具不写生成脚本。**阶段 1 的收尾物到此清零。** 此前 **Round 22（阶段 1 第二批 P4「Skill CLI」）**：单工作树 `feat/e-skill-cli`（6 提交）把 L8 `skill-cli` 从空壳做到命令面可跑——信封与退出码、`init` / `check` / `build` / `session` 组、读盘层与 `CheckInput` 装配、`.lock` 语义、渲染器数据面改 `ComposedPage` 全量 JSON（D-084）；`pnpm check` 62 文件 779 用例全绿。汇流时按手记 E-01～E-24 二十四条裁定（`ADR-0019` / D-085～D-099），同步 `skill-commands.md` §3.4、`packages.md` §5.2 / §5.6 / §5.7 / §5.9 / §5.12 与 §14 准备清单；合并后 63 文件 792 用例全绿，ff 并入 `main`，工作树与分支删除。**阶段 1 的内核闭环到此完成。**此前 **A-10 已定（2026-10-18，ADR-0018 / D-084）**：站长拍板渲染器数据面取 `ComposedPage` 全量 JSON，模板更自由；`template-contract.md` §12 与 `packages.md` §5.9 已同步，`site-runtime` 的 `rendererData()` 由受限摘要改全量投影的工作并入 P4 树。**Round 21（阶段 1 第二批 P3「渲染链」）**：单工作树 `feat/d-render-chain`（9 提交）把 L6 `compose` 与 L7 `site-runtime` 从空壳做到可跑通整条构建——共享形状与三个 schema、引用闭包、五类指纹、manifest 骨架与 `finalizeManifest` 回填、插槽填充、路径与 `srcset`、React 渲染入口、`node:vm` 沙箱、`minimal` 夹具与集成用例；`pnpm check` 57 文件 690 用例 24.5s 全绿；汇流时按手记 A-01～A-24 二十四条裁定（`ADR-0017` / D-074～D-083），补四个诊断 code 与契约测试后 57 文件 700 用例全绿，ff 并入 `main`。此前 **Round 20（阶段 1 第二批 P3 前置「渲染链契约收口」）**：三份只读调研列出 12 项契约矛盾（`Scope` 四值 vs 五值、`basePath` 只有引用没有字段、`ComposedSite` / `RenderedPage` 等十一个共享形状全仓无定义、`moved-alias` / `withdrawn` 的 address 来源未定等），据此新建 `ADR-0016`（D-067～D-073），把 `build-output.md` / `data-model.md` / `template-contract.md` / `packages.md` / `toolchain.md` / `.dependency-cruiser.js` 一次对齐。此前 **Round 19（阶段 1 第二批 P2「`templates` 契约级实现」）**：单工作树把 `packages/templates` 从空壳做到契约级（`TemplateManifestSchema` + 10 插槽封闭集、§11 十四条顺序校验、`scanStyles`、`checkSwapCompatibility`、`resolveTemplate`、`collectPresetFiles`）并落两套真实预设数据（`editorial-black` / `full-frame`），8 个测试文件 97 条用例；合并后 `pnpm check` 45 个测试文件 579 个测试全绿，同轮 `ADR-0015`（D-064～D-066）裁定内置预设根、`templates` 直接依赖 zod、warning 级发现不走 `Result`。此前 **Round 18（G-12 性能预算冻结）**：`docs/specs/performance.md` 落成并 `status: frozen`（导入 50 张 ≤90s、单图派生 ≤2s、内存峰值 ≤1GB、预览首屏 ≤1.5s，附基准机与测量口径），`ADR-0014`（D-063）；同轮把 `docs/specs/README.md` 的 G-12 行转冻结，并补齐 §6 决策表里从 ADR-0007 起断掉的八行。更早 **Round 17（阶段 1 第二批 P1「收口」）**：单工作树把 46 条诊断 code 表、横切形状（`Diagnostic` / `DiagnosticTarget` / `LockInfo` / `Conclusion`）与地址保留字收进 `core-schema`，删掉 `CheckInput.reservedAddresses` 覆盖口子，接上 `@psb/source` 开发期解析（五处接线），真实 Git 用例迁到 `tests/fixtures/git-service/`；合并后 `pnpm check` 37 个测试文件 482 个测试全绿，另出 `ADR-0010`～`ADR-0013` 与 D-059～D-062 |

## 3. 已经有什么（文档地图）

| 文件 | 行数量级 | 它回答什么问题 | 读法 |
| --- | --- | --- | --- |
| `docs/ARCHITECTURE.md` | 1100+ | 为什么这么设计；100 条决策及其代价 | 按需查小节，不通读 |
| `docs/specs/README.md` | 110+ | 哪份文件说哪件事；依赖图；待确认项分流 | 动手前必读 §3/§4 |
| `docs/specs/data-model.md` | 340+ | 实体、字段、12 条不变量 | 改数据结构前**必读** |
| `docs/specs/project-layout.md` | 240+ | 用户项目目录长什么样、怎么迁移、路径安全 | 涉及文件落盘前**必读** |
| `docs/specs/build-output.md` | 360+ | 产物结构、清单字段、指纹算法、过期判断 | 涉及构建/发布/撤回前**必读** |
| `docs/specs/diagnostics.md` | 371 | 50 个诊断 code、severity 语义、参数形状 | 加规则前**必读** |
| `docs/specs/checks.md` | 267 | 12 条规则分四级、只读子集、过期判断 | 改检查行为前**必读** |
| `docs/specs/template-contract.md` | 348 | 模板能做什么、不能做什么、换版式怎么不丢内容、脚本沙箱 | 做模板/预览前**必读** |
| `docs/specs/skill-commands.md` | 430+ | 命令叫什么、参数、退出码、`.lock` 语义、幂等断言 | 写 CLI / Skill 前**必读** |
| `docs/architecture/packages.md` | 480+ | 13 个包各拥有什么、导出什么、依赖谁、允许/禁止边 | 动包边界前**必读** |
| `docs/dev/testing.md` | 350+ | 三层分工、三样本项目、10 条 e2e、过期与事务怎么测 | 写测试前**必读** |
| `docs/adr/` | 20 份 | 冻结文件的每一次改动：原结论、新结论、为什么变 | 改冻结文件前必查 |

**外部权威资料**（只读，在规划仓）：PRD v0.32、`MODULES.md`（M01–M09 规则编号）、`TRACEABILITY.md`、`HISTORY-AND-OPEN-QUESTIONS.md`，路径 `E:\project\code\lnsylight-planning\docs\product\photography-site-builder\`。

## 4. 待做什么（按依赖顺序，不按重要性）

### 4.1 准备物（阶段 0 之前）

- [x] G-01 数据模型 → `docs/specs/data-model.md`（冻结 2026-10-18）
- [x] G-02 目录契约 → `docs/specs/project-layout.md`（冻结 2026-10-18）
- [x] G-08 产物契约 → `docs/specs/build-output.md`（冻结 2026-10-18）
- [x] G-03 诊断 code 表 → `docs/specs/diagnostics.md`（冻结 2026-10-18，46 条 / 10 段）
- [x] G-04 检查规则 → `docs/specs/checks.md`（冻结 2026-10-18，12 条规则）
- [x] G-05 模板契约 → `docs/specs/template-contract.md`（冻结 2026-10-18，348 行，含脚本沙箱）
- [x] G-06 Skill 命令规范 → `docs/specs/skill-commands.md`（冻结 2026-10-18，参数 / 退出码 / 锁语义 / 命令面 = 5 业务 + session + 内容与结构 13 条，ADR-0037）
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
- [x] 单 `.github/workflows/ci.yml` + `paths` 分流；`check-agent-docs.mjs` 实现全部八条（1、2、5、7、8 先落；2026-10-18 补齐 3、4、6：`sources` 逐条存在、`docs/README.md` 由 frontmatter 生成并 `--check`、ADR 与规格编号唯一连续）
- [x] 包边界门禁（dependency-cruiser：`packages/*` 不得 import `apps/*`）（2026-10-18：F1–F9 全部落地，含 F5 分层矩阵与 F8 型别造假检测，违规信息都带 F 编号；两处盲区见 D-053）
- [ ] 把 `.github/CODEOWNERS` 与 `.github/ISSUE_TEMPLATE/config.yml` 里的 `@OWNER` / `OWNER/REPO` 占位换成真实账号与仓库地址（不换则讨论区与安全通告链接 404）→ **卡在缺 GitHub 账号与仓库地址，本轮没动**
- [x] `pnpm check` 一条命令跑完（2026-10-18：typecheck + lint + deps:check + format:check + 36 个测试文件 478 个测试）
- [x] 两个门禁各写一个负例自测，能在 CI 里证明「门禁真的会失败」（2026-10-18：`tests/gates/deps-gate.negative.test.ts` 与 `tests/gates/docs-gate.negative.test.ts`，合计 23 例）
- [x] `.changeset/config.json`（13 个包进同一个 `fixed` 组）+ 首个 changeset（2026-10-18）
- [x] 阶段 1 第一批拆六个工作树并行（`core-schema` / `i18n`+`ui-tokens` / `media` / `project-io`+`git-service` / `checks`+`validation` / 门禁补全），各自分支、只写自己目录，越界处写成文档（2026-10-18：汇流成 `ADR-0009` 的 14 条裁定，`pnpm check` 478 个测试全绿）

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

#### 4.3.1 落地 L2 时暴露的两项（2026-10-18 已由 `ADR-0009` 裁定）

`L2` 的两个包（`project-io` / `git-service`）已按冻结契约落地，过程中的判断落 `docs/adr/0008-project-io-capability-injection.md`。下面两处曾是「契约与实现对不上、又不该由实现者自定」的地方，现已裁定：

- **① `F-GIT-*` 故障注入用例放哪一层** → **D-055：搬**。这批用例现在 `tests/unit/git-service/` 里约 7.5s（`commands` 6.7s / `service` 3s），而 `docs/dev/testing.md` §3.1 给单元层定的是真 Git 禁入、单文件 ≤2s；裁定迁到夹具层 `tests/fixtures/git-service/`，单元层只留纯函数与内存 IO，**§3.1 一个字不改**。排期在阶段 2 第一批，搬运时同步更新 §7.3 的指针。
- **② git 失败要不要 `repo.*` 诊断码** → **D-051：暂时不加**。维持 `GitServiceError` + `errorKind` / 退出码的现状；`packages.md` §5.4 写的「映射成 `repo.*`」等到 `docs/specs/diagnostics.md` §11 的冻结流程真的加出这组 code 之后再落地，在那之前 git 层不改走 `Result`。

#### 4.3.2 阶段 1 第二批（已全部完成，留档备查）

四个批次按依赖排序，**P1、P2、P3、P4 已于 2026-10-18 全部完成并合入 `main`（Round 17 / 19 / 21 / 22）**，阶段 1 的内核闭环到此结束。P4 的 `build` 编排同时消费 `compose` 的 `ComposedSite` 与 `site-runtime` 的 `RenderedPage`，所以它是**单树**（理由见下面的并行度）。下一段是阶段 2（Studio 界面）；阶段 1 的收尾物（`typical` / `broken` 夹具、G-12 测量脚本与首条基线）已在 Round 23 清零（`ADR-0020` / D-100），只剩 `assetFiles` 接线随阶段 2 的导入链路一起做。

| 批次 | 内容 | 依赖 | 完成判据 |
| --- | --- | --- | --- |
| **P1 收口**（已完成 2026-10-18，Round 17） | 六处跨包类型副本回填 `core-schema` 并删除（D-052）；补齐 `core-schema` 冻结公开面缺的 `RESERVED_ADDRESSES` / `checkAddressFormat` / `Conclusion`，把 `DIAGNOSTIC_CODES` 收进 `core-schema`；保留字落点收进 `core-schema/src/address-reserved.ts` 并删掉 `CheckInput.reservedAddresses` 覆盖口子（D-059）；按 D-060 接源码解析（13 包 `exports["."]` 加 `@psb/source`、根 `tsconfig.json` 加 `customConditions`、`vitest` 加同名 conditions、`eslint` 指 `tsconfig.lint.json`、门禁 `conditionNames` 排第一）；`git-service` 真实用例迁夹具层（D-055） | 无 | 已全部满足：`interface Diagnostic/DiagnosticTarget/LockInfo` 只剩 `core-schema`；保留字覆盖口 0 命中；跨包引用 10 处；`pnpm check` 全绿（37 文件 482 测试）且单元层最慢 1.5s |
| **P2 模板**（已完成 2026-10-18，Round 19） | `templates`（L3）最小闭环：`TemplateManifestSchema` + 10 个插槽的封闭集、`loadTemplate` 的 14 条顺序校验、预设解析、`checkSwapCompatibility`、`scanStyles`（`postcss@8.5.30`，D-062）；五套预设里至少两套做成声明式清单 | 无（链头） | 已全部满足：公开面与 `packages.md` §5.5 逐条对上（§5.5 同时按 D-064 / D-066 补了 `builtinTemplatesDir` 与 warning 约定）；§11 十四条逐条正反例加两套预设真实目录用例；`pnpm check` 全绿（45 文件 579 测试） |
| **P3 渲染链**（已完成 2026-10-18，Round 21） | `compose`（L6）：引用闭包、`Page.modules[]` 顺序、`SiteManifest` 骨架与 `finalizeManifest` 回填、五个 scope 的 `sourceFingerprints`、`ArtifactFreshness`；`site-runtime`（L7）：插槽填充、`srcset`/`sizes`、`build-output.md` §8 的唯一路径实现（`resolveHref`）、`lang`/`hreflang`、旧地址页与撤下页、`renderer.mjs` 沙箱；两包共用形状全部来自 `core-schema`（D-070） | P2（已完成）+ `ADR-0016`（已完成） | 已全部满足：`tests/fixtures/minimal/` 跑通 `composeSite` → `renderPage` → `finalizeManifest`，56 个 HTML 产出可直接打开；五类指纹与 `manifestDigest` 用冻结的正则复算；`pnpm check` 全绿（57 文件 690 测试，整条 24.5s）。手记 24 条由 `ADR-0017`（D-074～D-083）逐条裁定，`typical` / `broken` 两套夹具与 A-10 渲染器数据契约留给 P4 之前 |
| **P4 表面**（已完成 2026-10-18，Round 22） | `skill-cli`（L8）：信封与退出码、`init` / `check` / `build` 三条命令、`session` 组、读盘层与 `CheckInput` 装配、`.lock` 语义、渲染器数据面改 `ComposedPage` 全量 JSON（D-084） | P3（已完成）+ `ADR-0017` / `ADR-0018` | 已满足：`packages/skill-cli` 62 文件 779 用例全绿，退出码与 `skill-commands.md` §3 逐条对上；主会话按手记 E-01～E-24 裁定（`ADR-0019` / D-085～D-099），合并后 63 文件 792 用例全绿。`bin` 与 `check-skill-commands.mjs` 排阶段 2（D-096），`typical` / `broken` 夹具与 G-12 测量脚本仍待做 |
| **P5 账外**（已完成 2026-10-18，Round 18 / 23） | G-12 性能预算（Round 18，`ADR-0014` / D-063）；G-12 的测量脚本与首条基线记录（Round 23，`ADR-0020` / D-100：`pnpm perf:measure` + `docs/records/2026-10-18-perf-baseline.md`）；`.github/CODEOWNERS` 与 `ISSUE_TEMPLATE/config.yml` 的占位替换（搁置，等真实账号）；P-06 组件库 A/B | 无（随时可插，不需要树） | 已满足：测量脚本按 `performance.md` §3 口径产出四项数字（B-03 137.3MB；B-01 / B-02 / B-04 记 `not-measurable` 待对应实现）。剩两处占位与 A/B 仍搁置 |

一条硬边界：**P5 的 G-12 只写文档不写代码**（已完成），`main` 合并前不做新依赖；P4 在 P3 之后（两者均已完成，这个顺序现在只是历史约束）。

**并行度（拆树前先读这条）**：**这一批没有安全的并行窗口**，建议全部单树串行；能并行的是「主会话写文档」与「一棵树写代码」这种组合：

- **P2 单树**（已完成 Round 19）：`templates` 是链头，`compose` 在等它的 `TemplateBundle`，没有第二棵树可并。
- **P3 单树**（已完成 Round 21）：`compose` 与 `site-runtime` 共用同一批产物形状（`ComposedSite` / `ComposedPage` / `RenderedPage` / `SlotAssignment`），又处在「`composeSite` → `renderPage` → `finalizeManifest`」的强耦合时序（D-073）；实际做法就是一棵树。
- **P4 单树**（已完成 Round 22）：`skill-cli` 要调 `compose` + `site-runtime` 的产物，A-10 渲染器数据契约也由这一段落地，仍是单树。
- **阶段 1 收尾物不需要树**：`typical` / `broken` 夹具、G-12 测量脚本、`assetFiles` 接线都是小范围直写；占位替换继续搁置。

（2026-10-18 修正：上一版写「`templates` 与 `compose` + `site-runtime` 可以两棵树并行」是错的，与本节硬边界①和 `packages.md` §5.8 / §5.9 的依赖列矛盾；并入 `main` 的代码里 `compose` 若要 `import '@psb/templates'`，那棵树在 `templates` 落地前根本编译不过。）

**P1 的写范围（已完成，留档备查）**：六个包的 `src`（删副本、改按包名引用）与它们的 `package.json`（新增 `"@psb/core-schema": "workspace:*"`，D-049）、`packages/core-schema`（新建 `diagnostics.ts` / `address-reserved.ts` / `lock.ts`，补公开面）、13 个包 `exports["."]` 里的 `@psb/source` 条件（D-060）、`tests/unit/*` 与新建的 `tests/fixtures/git-service/`（D-055）、**以及只这四处根文件**：根 `tsconfig.json`、新建 `tsconfig.lint.json`、`vitest.config.ts`、`eslint.config.mjs`；另加一处门禁配置 `packages/.dependency-cruiser.js` 的 `conditionNames`（A-01 裁定后由主会话落）。`pnpm-lock.yaml` 因 workspace 依赖变化而更新，属预期。

**P2 的写范围（已完成，留档备查）**：`packages/templates/src`（11 个文件：`slots` / `manifest` / `diagnostics` / `types` / `source` / `scan` / `load` / `preset-files` / `swap` / `resolve` / `index`）、`packages/templates/package.json`（`@psb/core-schema` / `@psb/ui-tokens` / `postcss@8.5.30` / `zod@4.6.7`，D-062 / D-065）、`apps/site-runtime/templates/<preset>/`（两套预设数据，D-064）、`tests/unit/templates/`（8 个文件）；`pnpm-lock.yaml` 因依赖变化而更新，属预期。冻结文档与根配置一律不碰，三条待拍板全部写进手记等主会话裁。

**P3 的写范围（已完成，留档备查）**：`packages/core-schema/src/`（十一个共享形状 + 三个 schema，D-070；`zBasePath`、`zPage.withdrawn` 的 schema 侧实现）、`packages/compose/src`、`packages/site-runtime/src`、`packages/i18n/src/messages/{zh-CN,en}/ui.json` 与 `diagnostics.json`（4 个 UI 键 + 4 个诊断 key，D-071 / D-076）、`packages/compose/package.json` 与 `packages/site-runtime/package.json`（workspace 依赖与 `react`/`react-dom`，D-071 / D-072）、`packages/checks/src/index.ts`（`DiagnosticParamsMap` 随新 code 补四个条目）、`tests/unit/{compose,site-runtime,core-schema,checks,validation,i18n}/`、新建 `tests/fixtures/minimal/`；`pnpm-lock.yaml` 因依赖变化而更新，属预期。冻结文档与根配置未碰（`ADR-0017` 的四处正文订正由主会话落）。

**P4 的写范围（已完成，留档备查）**：`packages/skill-cli/src`（`cli` / `program` / `envelope` / `errors` / `ulid` / 五条命令 / 读盘层 / `check-run`）、`packages/skill-cli/package.json`、`packages/site-runtime/src/page.ts`（渲染器数据面，D-084）、`packages/project-io/src/frontmatter.ts` 与 `package.json`（`yaml@2.9.1`，D-093）、`tests/unit/skill-cli/`（74 条命令契约用例）、`tests/unit/{checks,skill-cli,project-io}/*` 的断言同步、`tests/fixtures/minimal/`（frontmatter 改 YAML）、`pnpm-lock.yaml`（`yaml` 依赖）。`typical` / `broken` 夹具、G-12 测量脚本、`assetFiles` 接线未在树内做，转阶段 2 首轮（D-094 / D-096）。

**不动**：其余根配置、`.github/`、任一 `status: frozen` 的 `docs/`（`ADR-0012` / `ADR-0015` / `ADR-0016` / `ADR-0017` 对齐的正文除外，那批由主会话执行）。

再往上拆（例如把 `compose` 的渲染与 `dist` 写出分给两个树）就是在同一批文件里抢写，那时并行比串行更慢。


### 4.4 阶段 2 / 3

- 阶段 2：Studio 与真实预览（依赖 G-03/G-04/G-05/G-07/G-09 全部冻结）
- 阶段 3：骨架铺满 + Electron 壳
- 阶段 2 第一波（Studio 壳 + 预览 + ui-kit）的并行方案见 [`docs/dev/studio-wave-plan.md`](dev/studio-wave-plan.md)：**一个共享脚手架前置提交 + 三棵树并行（ui-kit / Studio 本地服务 / Studio 界面壳）+ 汇流后的预览串行片**，写范围、合并顺序与门禁都写在里面。**执行状态（Round 24 + S4）**：脚手架与三棵树已全部完成并汇入 `main`，Wave 1b 的 Vite 反代与 `/api/state` 列表已落地（`ADR-0021`）；S4 的预览链路已实测（`open → build → /api/preview/zh-CN/` 回 HTML，D-111），e2e 冒烟的启动编排转入 Wave 2 前置（D-112）。

**Wave 2 切法（2026-10-18 定）**：按 feature 目录切两棵树——`features/import/**`（素材导入队列 + `assetFiles` 接线 D-094）与 `features/work-editor/**`（作品编辑与保存）；共享面（路由表、`AppShell`、i18n 文案表、e2e 编排、服务端内容路由）由主会话在开树前串行改。同一时刻最多 2 棵树，理由见 `studio-wave-plan.md` §5。

**Wave 3 / Wave 4 状态（2026-10-19）**：Wave 3 的六片（e2e 冒烟、预览收口、坏文件容错、i18n 双语、派生图接线、只读时间线）已汇入 `main`（Round 26，`eefd333`；89 文件 975 通过 + 1 跳过，e2e 1 passed，`ADR-0023`～`ADR-0025`）。**Wave 4 已按单树连续推进完成**（2026-10-19，与 Wave 3 夜班同模式）：一个工作树 `studio-w4-solo` 依次做完「服务端读写面 → 素材库 → 组照 → 合集树 → 页面编辑 → 收尾」六片（切片与验收见 [`wave4-brief.md`](dev/wave4-brief.md)），分支终态 `pnpm check` 97 文件 1080 通过 + 1 跳过、`pnpm test:e2e` 2 passed，判断落 `ADR-0026`（D-129～D-135）；同日站长对 §3 八项待拍板逐项定夺并落地（Round 28 / D-136：page 补丁 `body` 特权、collection 换父服务端环校验、`GET /api/library` 聚合路由、`PageSummary.intro` 投影与 reason 词表固化），落地后 `pnpm check` 97 文件 1092 通过 + 1 跳过、`pnpm test:e2e` 2 passed；已 `--no-ff` 汇入 `main`（`09d74cb`，Round 29），合并后三门禁独立复跑同口径；`wave4-prompts.md` 里原来的 A/B 双树任务书保留作参考，不再按双树执行。发布面板、页面模块编排、模板换版与 e2e 扩到 10 条已在 Wave 5 落地并汇入 `main`（Round 30，`047c0c2`；102 文件 1146 通过 + 1 跳过，e2e 10 passed）。

**Wave 5 任务书（2026-10-19 定，单树）**：完整任务书写在 [`wave5-brief.md`](dev/wave5-brief.md)，共七片——S1 `psb publish` 内核（强制重建、`sourceFingerprints` 校验、`--exclude` 留档、发布级检查、`publish-record.json` 七字段、`.trash` 只留一份）、S2 Studio 发布面（`POST /api/publish` + `GET /api/publish-record`，契约先行）、S3 发布面板、S4 模板换版（`GET /api/templates` + `POST /api/template`，校验走 `checkSwapCompatibility`）、S5 页面模块编排（上移/下移/删除，不改模块内部字段）、S6 e2e 扩到 10 条、S7 收尾（`ADR-0027` 与日志/报告）。工作树 `E:\project\code\Photography\studio-w5-publish`，分支 `feat/w5-publish`；执行完由主会话按 Round 29 的口径汇流复验。**执行状态（2026-10-19）**：树内 7 笔提交已交付，主会话复验后以 `--no-ff` 并入 `main`（`047c0c2`，Round 30）；第 8 笔 `bdf8500` 修 F-GIT-02 在 102 文件并行下的超时（1.24s 单跑 / 5.26s 并行，显式 20s 门限）。

**Wave 6 状态（2026-10-19）**：阶段 3 第一切片「Electron 薄壳 v0」已在单工作树 `desktop-shell-A`（分支 `feat/w6-a-desktop`，7 提交）完成并 `--no-ff` 汇入 `main`（`8fefaee`，Round 32）。v0 能：`pnpm desktop --project <dir>` 自起内核与界面、开窗、拖文件导入、在资源管理器显示，界面经 `window.psbDesktop` 取项目与导入；壳不自带内核副本、不引第三方依赖。合并后独立复验：`pnpm check` 106 文件 1169 通过 + 1 跳过、`test:e2e` 10 passed（9.6s）、壳冒烟 1.2s。阶段 3 剩下四件（`ADR-0028` D-151 与 `docs/records/2026-10-19-w6-report.md` §6）：打包 / 签名 / 更新、壳的完整 e2e（起窗、拖拽、`reveal`）、托盘与通知、Vite dev 模式只监听环回。

**Wave 6 任务书（阶段 3 第一切片：Electron 薄壳 v0，2026-10-19 定，单树）**：完整任务书写在 [`wave6-brief.md`](dev/wave6-brief.md)，共七片——S1 壳骨架与窗口（含「Electron 能否直接加载 `.ts`」的探针，三条退路写在任务书里）、S2 子进程编排（API 由内核选端口 + 界面由 `PSB_STUDIO_UI_PORT` 注入端口，先 API 后界面）、S3 项目选择与会话交接（无参数弹目录选择、最近项目、`getSession` 交给界面）、S4 拖拽导入与「在文件夹里显示」、S5 冒烟与收口（单测 + `smoke.mjs` + 报告）。工作树 `E:\project\code\Photography\desktop-shell-A`，分支 `feat/w6-a-desktop`；**打包/签名/更新不在 v0**（D-151），用完由主会话按 Round 30 的口径汇流复验。阶段 3 后续（打包、e2e 出壳、托盘/通知）等 v0 合入后再排。

**Wave 7 任务书（2026-10-19 定，单树）**：完整任务书写在 [`wave7-brief.md`](dev/wave7-brief.md)——把薄壳推进到可安装：生产模式同源静态服务（内核 `--ui-dir`）、esbuild 打内核单文件（`sharp` 走 `asarUnpack`）、`electron-builder` 产出 NSIS 与 `win-unpacked`、`app.isPackaged` 下的启动路径、打包冒烟与报告；签名 / 自动更新 / 托盘通知不在本波。工作树 `E:\project\code\Photography\desktop-package-A`，分支 `feat/w7-a-package`；执行完由主会话按 Round 32 口径复验。

**Wave 7 状态（2026-10-20）**：已在单工作树 `desktop-package-A`（7 提交，HEAD `789f472`）完成并 `--no-ff` 汇入 `main`（`abca5c7`，Round 33）。打包后壳只起「内核单文件 + 界面静态目录」，不再依赖 `pnpm` / Vite；产物为未签名 `win-unpacked`（exe 247,199,744 B）、NSIS 118,819,029 B、portable 118,563,170 B，签名状态 `NotSigned`。主会话独立复验：`pnpm check` 107 文件 1173 通过 + 1 跳过、`docs:check` 8 条、`smoke:packaged` PASS（无令牌 401 / 带令牌 200 / 界面 200）。判断落 `ADR-0029`（D-153～D-157）：内核 `--ui-dir` 同源静态、esbuild 单文件内核与 `sharp` 原生件外置、`electron-builder@26.15.3`、`app.isPackaged` 启动分支、未签名交付且打包冒烟不并入 `pnpm check`。剩下的是安装器实跑与首启复测、签名、自动更新、壳的完整 e2e（起窗 / 拖拽 / `reveal`）、托盘与通知（D-151）。

**Wave 8 任务书（阶段 3 第三切片：壳收口，2026-10-20 定，单树）**：完整任务书写在 [`wave8-brief.md`](dev/wave8-brief.md)——S1 安装器静默安装与首启实跑（含残留清单）、S2 壳的自动化 e2e（起窗 / 项目 / 拖拽 / reveal / 单实例）、S3 托盘与「构建完成」通知、S4 签名与自动更新只出决策草案（`ADR-0030` draft）、S5 收尾。工作树 `E:\project\code\Photography\desktop-finish-A`，分支 `feat/w8-a-finish`；签名与自动更新不在本片实现，已由主会话按 Round 34 口径汇流复验。

**Wave 8 状态（2026-10-20）**：已在工作树 `desktop-finish-A`（分支 `feat/w8-a-finish`，5 提交，HEAD `bb7f45b`）完成，并以 `--no-ff` 汇入 `main`（`e50e552`，Round 34）。S1 在 Wave 7 与最终 `release/pkg-2` 产物上实跑静默安装/卸载、首启选择器与安装版 API/预览；S2 新增 `pnpm test:desktop`（`desktop-shell.spec.ts`，6 passed / 23.9s）；S3 落托盘、关窗到托盘、单实例唤回与构建完成通知；S4 `ADR-0030` 保持 draft；S5 最终产物 NSIS 118,853,101 B / portable 118,597,243 B / exe 247,199,744 B，全部 `NotSigned`。裸 `pnpm package` 被宿主对 `release/win-unpacked/resources/app.asar` 的句柄锁住（EBUSY），最终产物用 `electron-builder --config.directories.output=release/pkg-2` 构建；`smoke:packaged` 增加 `PSB_SMOKE_DIR` 以便指向实际产物。判断落 D-158～D-161。

**Wave 9 任务书（阶段 2 深度三项，2026-10-20 定，单树）**：完整任务书写在 [`wave9-brief.md`](dev/wave9-brief.md)——S0 `ADR-0031` 契约先行、S1 `--exclude` 真正摘除产物（compose 排除通道、首页与悬空目标拒绝）、S2 用户模板与 `templates/` 目录管理（清单、复制内置、打开目录）、S3 页面模块字段编辑（三种模块的字段、取材与目录条目）、S4 收尾。工作树 `E:\project\code\Photography\studio-w9-depth`，分支 `feat/w9-depth`；不碰桌面壳、签名与自动更新，不新增 e2e 条目。

**Wave 9 状态（2026-10-20）**：已在工作树 `studio-w9-depth`（分支 `feat/w9-depth`，树内 6 提交，另合并后补 `ea4730d`）完成，并以 `--no-ff` 并入 `main`（`e89e59a`，Round 35）。S1 `--exclude` 实际摘除（compose 排除通道、首页与悬空目录目标拒绝、`publish-record.json` 形状不变）、S2 用户模板清单与复制内置（`listTemplates` + `POST /api/templates/duplicate` + `TemplateSwapCard` 复制/打开目录）、S3 页面模块字段编辑（section/gallery/catalog，保存走既有 page 顶层 `modules`）、S4 收尾（`ADR-0031` 回填、Round 35、路线图、日志与报告、文档索引）、主会话补修（失效 section 目标阻断保存 `15613df`；换位/删除时目标下标重映射 `ea4730d`）。终态 `pnpm check` 108 文件 1223 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（10.3s）；未新增 e2e 条目，4317 未触碰。六项复核结论（保留 `schema` + `issues[]`、gallery 无 intro、catalog 条目可增删、失效 section 目标阻断保存、复制边界、悬空目标拒绝）见 `ADR-0031` §6 与 `docs/records/2026-10-20-w9-report.md` §10；工作树与分支已删除，无句柄锁残留。

**Wave 10 任务书（阶段 3 第四切片：发布工程化与人工验收收口，2026-10-20 定，单树）**：完整任务书写在 [`wave10-brief.md`](dev/wave10-brief.md)——S1 版本化打包输出（`release/<version>-<shortSha>`、`PSB_RELEASE_ID` 覆盖）、S2 产物清单（`manifest.json` + stdout 表格、三件产物的字节数 / SHA-256 / `Get-AuthenticodeSignature` 实测、缺产物退出 1，是否自动挂进 `pnpm package` 由执行者定）、S3 发布验收单与本机实跑（`win-unpacked` 冒烟、静默安装、安装目录冒烟、静默卸载与残留；人工项不写 PASS）、S4 收尾。工作树 `E:\project\code\Photography\studio-w10-release`，分支 `feat/w10-release`；不引新依赖、不碰签名与自动更新、不新增 e2e 条目，终态由主会话汇流复验。

**Wave 10 状态（2026-10-20）**：已在工作树 `studio-w10-release`（分支 `feat/w10-release`，基线 `603367d`）完成，并以 `--no-ff` 并入 `main`（`fef949e`，Round 36）。S1 `e2b8247` + `db0dee5`（版本化目录与 `PSB_ELECTRON_DIST` 兜底）、S2 `0e0392e`（`release-manifest.mjs` + 3 条 CLI 集成测试 + `pnpm package` 自动挂清单）、S3 `8f10c1e`（`docs/dev/release-acceptance.md` 与本机安装/卸载实跑）、S4 收尾。真实数字：构建 63,369 ms（`PSB_ELECTRON_DIST` 绕过宿主锁），NSIS 118,859,554 B / portable 118,603,692 B / exe 247,199,744 B，均 `NotSigned`；静默安装 11,758 ms、213 文件 / 411,493,542 B；安装目录冒烟 1,642 ms PASS；静默卸载 906 ms + 6,038 ms 收尾，目录 / 快捷方式 / 注册表全清，用户数据与项目目录保留。主会话独立复跑 `pnpm check` 109 文件 1226 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（9.7s），并复算三件产物哈希与 `manifest.json` 一致；产物锚点 `0e0392e`，其后至汇流仅 `docs/` 提交。判断与偏差见 `docs/records/2026-10-20-w10-report.md`；不新增 D 编号。工作树与分支已删除；终产物 `0.0.0-0e0392e` 移到主工作树 `apps/desktop/release/` 供人工验收，孤儿目录只剩宿主锁住的 `default_app.asar` 与父目录（约 620 KB，含 `0.0.0-db0dee5` / `0.0.0-e2b8247*` / `copy-probe` 与 electron 包的 `default_app.asar`），待重启清理。

**产品观感缺口盘点（2026-10-20，执行方案已获站长基本认可）**：站长人工使用后指出「界面与设计稿差距非常大」「模板是占位」，并质疑 Electron 壳的投入排序。三路调研（PRD/MODULES ↔ 仓内实况 ↔ 竞品克隆）与执行方案已落 [`docs/records/2026-10-20-gap-review.md`](records/2026-10-20-gap-review.md) §4：**准备轮**——主会话起草 skill-cli 命令面契约 ADR（P1）与模板视觉方向稿（P2）；**波次 1**——B1 Studio 视觉还原（单树，对照原型 v06）；**波次 2 双树并行**——B2 模板内容（4 类页面身份成品 + 路由复核 + 竞品深挖 + 视觉回归基线）‖ B3 skill-cli 内容编辑命令（先 ADR）；**波次 3**——Wave 11 收官（卸载「删除用户数据」＋清 `mock.ts` / G-12 勾选框 / CODEOWNERS）＋ 部署出口 S1（zip 导出 + 托管指引）合并一树；**后置**——部署平台自动化（等用户反馈）与自动更新（阿里云 OSS，不急）。并行红线：波次 2 同时最多 2 棵树（`studio-wave-plan.md` §5）。此后进度汇报区分「工程口径完成」与「产品口径完成」。**准备轮 P1 已完成（Round 39，2026-10-20 夜间批）**：skill-cli 命令面契约 ADR 已落（ADR-0037 / 0038 / 0039 与两份 ADR 修订），后续代码批照契约实施；P2 模板视觉方向稿未动。**拍板执行轮已全部落地（Round 40 · 批次 A / B / C，2026-10-21，分支 `feat/skill-cli-night`）**：批次 A 版本清单路径唯一（`ADR-0040` / D-177）、批次 B 撤下落点页与作品/合集撤下字段（`ADR-0041` §2.1/§2.2 / D-178～D-179）、批次 C Studio 界面删除接回收区（`ADR-0041` §2.3 / D-180）；遗留的 CLI `content hide/restore` 作品/合集分支（待拍板⑥）、删除作品/合集旧地址落点（待拍板⑤）与 Studio 页面删除路由及 `studio-http.md` 收编（待拍板⑦）见 §2 待拍板行。

## 5. 什么算「可以开始写代码」

| 要动的部分 | 需要先有 | 现在具备吗 |
| --- | --- | --- |
| 数据结构 / 项目文件读写 | G-01 + G-02 | ✅ 已冻结 |
| 构建、发布、撤回 | G-08 | ✅ 已冻结 |
| 检查与诊断文案 | G-03 + G-04 | ✅ 已冻结（50 code / 12 规则） |
| 模板与预览 | G-05 + G-08 | ✅ 已冻结（含 `renderer.mjs` 沙箱约定） |
| Skill / agent 接入 | G-06 + G-02 | ✅ 已冻结 |
| Studio 界面 | G-07 + G-09 + G-05 | ✅ 已冻结 |

**结论**：阶段 0 与阶段 1 的全部内核（层号顺序：`core-schema` → `i18n` → `media` → `project-io` → `git-service` → `checks` → `validation` → `templates` → `compose` → `site-runtime` → `skill-cli`）到 P4 为止全部走通，`init` / `check` / `build` 三条命令能在 `minimal` 夹具上跑出可打开的静态站；不需要新的准备物——十一项契约已冻结，G-12 性能预算也已在 Round 18 冻结（`ADR-0014`）。阶段 1 的收尾物（`typical` / `broken` 夹具、G-12 测量脚本与首条基线）已在 Round 23 清零（`ADR-0020` / D-100）；阶段 2 第一波已在 Round 24 汇入 `main`（`ADR-0021`），S4 的预览链路也已实测（D-111）；Wave 2 的素材导入与作品编辑已在 Round 25 汇入 `main`（`ADR-0022`），`assetFiles` 接线（D-094）已在 Wave 3 的 S5 落地（`ADR-0025` / D-126～D-128）；Wave 3 的五片（e2e 冒烟、预览收口、坏文件容错、i18n 双语、派生图接线）加 S6 只读时间线已在 Round 26 汇入 `main`；Wave 4 的六片已汇入 `main`（Round 29，`09d74cb`；`ADR-0026` / D-129～D-136）；Wave 5 的发布链路（`psb publish` 实现 + Studio 发布面板）、模板换版、页面模块编排与 e2e 十条已在 Round 30 汇入 `main`（`047c0c2`；`ADR-0027` / D-137～D-143）。阶段 2 的既定范围已全部落地；阶段 3 的前两片已汇入 `main`：Wave 6 薄壳 v0（Round 32，`8fefaee`；`ADR-0028` / D-144～D-152）让 `pnpm desktop --project <dir>` 起窗并把导入、预览、发布放进一个窗口，Wave 7 打包与生产模式（Round 33，`abca5c7`；`ADR-0029` / D-153～D-157）产出未签名的 `win-unpacked` 与 NSIS/portable 安装包，打包后不再依赖 pnpm/Vite。Wave 8 壳收口已汇入 `main`（Round 34，`e50e552`；D-158～D-161），补上安装器实跑、壳 e2e、托盘与通知；阶段 3 只剩签名与自动更新（等站长拍板，`ADR-0030` draft）。Studio 侧原剩的三项加深（`--exclude` 摘除、用户模板、模块字段编辑）已在 Round 35 汇入 `main`（`e89e59a`；`ADR-0031` / D-162～D-165，终态 108 文件 1223 通过 + 1 跳过、e2e 10 passed）。发布工程化（Wave 10）已在 Round 36 汇入 `main`（`fef949e`）：打包输出按 `<version>-<shortSha>` 版本化、完整打包自动生成 `manifest.json`（字节数 / SHA-256 / 实测签名状态）、静默安装/卸载与安装目录冒烟在本机实跑；人工验收项（SmartScreen、托盘菜单、系统通知、原生选择器、portable 首跑）分列在 `docs/dev/release-acceptance.md`，阶段 3 仍剩签名与自动更新（`ADR-0030` draft）。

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
