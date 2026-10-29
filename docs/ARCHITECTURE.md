# 摄影建站工具 · 项目架构设计（Living Doc）

> 状态：准备中（未建仓）｜ 最后更新：2026-10-25 ｜ 已记录轮次：Round 0–48 ｜ 下一步见 [`docs/ROADMAP.md`](ROADMAP.md)（进度权威）
>
> **维护规则**：本文件记设计与决策，**不记进度**（进度在 `docs/ROADMAP.md`）。每轮讨论在第 13 节追加一节记录；已拍板决策只可新增，或新增一行标注「取代 D-0xx」，**不改写历史行**。
>每轮讨论在第 13 节追加一节记录；已拍板决策只可新增，或新增一行标注「取代 D-0xx」，**不改写历史行**。
>
> **权威边界**：产品范围、功能规则、异常与验收以 PRD v0.32 及其模块规格为准；本文件只记工程决策与架构约定，不复制产品规则。两者冲突时以 PRD 为准，并回写本文件。
>
> **后续拆分**：本文件进入正式实现阶段后拆为 `docs/architecture/*` 多篇，本文件转为该目录索引。

## 0. 本文件怎么用

| 你要做的事 | 改哪一节 |
| --- | --- |
| 新增一个已经拍板的决定 | 第 2 节追加一行 `D-0xx` |
| 推翻一个已定决策 | **不删旧行**，新增一行并写「取代 D-0xx」，在第 13 节记一轮 |
| 记录本轮讨论了什么 | 第 13 节追加 `Round N` |
| 把待定项定了 | 从第 9 节移入第 2 节 |
| 查建仓前还差什么 | 第 14 节「准备清单 G-01～G-12」 |
| **查现在做到哪、下一步做什么** | **docs/ROADMAP.md（进度唯一权威，不在本文件维护）** |
| 查某个做法是哪来的、为什么没抄 | 第 12 节「同行参考台账」 |
| 定义代码怎么跑起来（进程/并发/失败） | 第 11 节 |

## 1. 项目与来源

**一句话**：给已经有照片的学生摄影师与摄影爱好者，在 Windows 本地完成「初始化 → 整理照片 → 配置页面 → 保存与检查 → 交给访客网站」的工具；用户自己的编码智能体通过配套 Skill 在项目目录里做源码级定制。

**四件套**（源自 PRD §2）：模板运行时（渲染访客网站）、本地 Studio（编辑与检查）、配套 Skill（把意图映射到命令与验证）、项目文件与历史（Git 是唯一正式历史）。

**三仓关系**：

| 仓库 | 角色 | 与本项目的关系 |
| --- | --- | --- |
| `E:\project\code\lnsylight` | 真实校园摄影站（master，端口 3000） | 经验来源与首个真实用户；**不是本产品的运行时** |
| `E:\project\code\lnsylight-planning` | 规格、原型、证据的规划仓 | 上游事实源；规格后续迁入本仓 `docs/specs/`（D-008 待定） |
| `E:\project\code\photography-site-builder` | 本产品 | 全新单仓 monorepo |

**权威资料路径**（均在规划仓内，迁移后更新）：

| 资料 | 路径 |
| --- | --- |
| PRD v0.32（权威主 PRD） | `lnsylight-planning\docs\plans\2026-10-07-摄影建站工具PRD初稿.md` |
| 模块详细规格 | `lnsylight-planning\docs\product\photography-site-builder\MODULES.md` |
| 需求追溯 | `lnsylight-planning\docs\product\photography-site-builder\TRACEABILITY.md` |
| 历史与待确认项 | `lnsylight-planning\docs\product\photography-site-builder\HISTORY-AND-OPEN-QUESTIONS.md` |
| v05 可点击原型 | `lnsylight-planning\prototypes\photography-site-builder\` |
| 竞品分析（3 份） | `lnsylight-planning\docs\competitor-analysis\` |

## 2. 已拍板决策

| 编号 | 决策 | 状态 | 理由 | 可否回退 |
| --- | --- | --- | --- | --- |
| D-001 | 仓库路径 `E:\project\code\photography-site-builder` | 已定 2026-10-18 | 与 `lnsylight` / `lnsylight-desktop` / `lnsylight-mobile` / `lnsylight-planning` 平级；纯 ASCII 无空格；与 33 个竞品克隆（`Photography website product\competitor-clones`，路径含空格）隔离 | 低（改路径成本仅一次性） |
| D-002 | 单仓 monorepo + pnpm workspace + 包边界门禁 | 已定 2026-10-18 | 内容 schema、地址规则、校验规则、设计令牌必须被 Studio / 运行时 / Skill **同时**消费；拆仓最典型故障是 schema 漂移，且故障发生在用户机器上最难救。PRD 的三向分层是**进程与职责边界，不是仓库边界** | 中（拆仓需要重排发布） |
| D-003 | 先做「无头内核 + localhost Web UI」，桌面壳最后包（Electron 优先） | 已定 2026-10-18 | 现有 `npm run studio`（:4317）与 v05 原型都已是这个形态，界面语言已验证；壳是唯一「后补不欠债」的一层。反过来先锁壳，会让 sharp（原生模块）、Git、子进程、安装包签名四件事同时压上来 | 低（壳是外层） |
| D-004 | 模板运行时用 Next.js App Router + static export | 已定 2026-10-18 | 团队已有 Next 16 经验；图片优化与 SSG 现成；内核纯函数化后框架可换 | 中（换框架需重写渲染适配器） |
| D-005 | **必须支持 i18n**（多语言），且是架构级约束而非 UI 层补丁 | 已定 2026-10-18 | 用户明确要求。影响面覆盖诊断文案、运行时公开站、文档与社区协作，详见第 6 节 | 不回退 |
| D-006 | 不采用 Arco Design 作为任何一层的基座 | 已定 2026-10-18 | 功能停更（大版本 2.67.0-beta.0 停在 2025-04-14，之后仅补丁）；React 19 兼容逐个 issue 补（Modal 生产环境打不开、Select 异常、`element.ref` 告警），`peerDependencies` 仍写 `react>=16` 且无官方支持声明 | 不回退 |
| D-007 | 组件库采用「行为基元 + 数据件 + 自研外观」三层分工，**不引入通用组件库作为基座** | **已定 2026-10-18（用户拍板 P-01=A）** | 见第 5 节完整评分与反例检查；扣分项已按 5.10 复核 | 中（见 5.7 触发条件） |
| D-008 | 规划仓的规格一次性迁入本仓 `docs/specs/` 并宣布唯一权威，`lnsylight-planning` 降为归档仓 | **已定 2026-10-18（用户拍板 P-03=A）** | 不迁则长期维护两份会打架的规格；用户确认「搬到产品仓，以后只维护那一份」。搬迁后须在规划仓写明「规格已移出」并停止更新 | 中（一次性搬迁窗口） |
| D-009 | 外观层最终定案前**执行同页 A/B**（Base UI 三层 vs AntD 6 封装层），用真实摩擦定案 | **已定 2026-10-18（用户拍板 P-06=A）** | 加权分已证明不可用于定案（3.50 / 3.65 / 3.50 差异小于误差）；验收清单见 5.10.6，成本 2–3 天 | 低（只做一页，不建第二套骨架） |
| D-010 | 帧排序采用「按钮 + 键盘」优先，拖拽只作增强 | **已定 2026-10-18（用户拍板 Q2=A）** | dnd-kit 经典线停在 2024-12-05、新线版本分裂且仅 3 名 contributor；工作台里「精确移到某帧」靠按钮+键盘反而更准，且天然可访问 | 低（后续可加拖拽增强） |
| D-011 | Mantine 保留为「批量维护 / 审计看板」**单路由受控例外**，不默认引入 | **已定 2026-10-18（用户拍板 Q3=A）** | 与 D-007 不冲突：例外须单路由、按需 import、不建全局主题；若与黑金令牌冲突则直接放弃，不做折中 | 低 |
| D-012 | Studio 用 **Vite + React**，自带轻量 Node 服务；不与运行时共用 Next | **已定 2026-10-18（用户拍板 P-02=A）** | 壳内只需 `http://127.0.0.1`；文件 IO / sharp / git 走同进程 API。若用 Next，打包进 Electron 要跑 Next 服务，而静态导出又拿不到服务端能力，与本地读写冲突 | 中（后续不再讨论框架） |
| D-013 | `compose` + `site-runtime` 是**库**，两个 app 只是壳；预览与出站复用同一套渲染代码 | **已定 2026-10-18（用户拍板预览架构=A）** | 结构上消灭「预览一套、出站另一套」的漂移，这是 PRD「真实预览必须区别于已生效结果」的前提 | 中 |
| D-014 | `packages/` 保持**按职责细分**（数量由 D-040 定为 **13 包**） | **已定 2026-10-18（用户拍板）** | 用户选择细分而非合并：隔离优先，接受 pnpm 编排成本。由此**包边界门禁必须自动化**，否则包一多就会退化成一个目录 | 中（需要 CI 门禁兜底） |
| D-015 | 用户项目目录 = `project.json` + `content/*.md` + `assets/` + `.drafts/` + `.git` | **已定 2026-10-18（用户拍板）** | 作品与正文仍是人类可读 markdown（Git 可 diff），`project.json` 只存「不是作品但必须存在」的三类信息：schema 版本、站点设置、地址池。见 7.2 | 中（格式升级时要能迁移） |
| D-016 | 仓库协议 **AGPL-3.0**，外部贡献者需签 CLA | **已定 2026-10-18（用户拍板）** | 用户诉求解为「防止别人拿代码闭源改一改去卖钱」。AGPL 允许自由使用与修改，但分发或提供网络服务时必须同样开源，著作权始终归作者。CLA 保留后续商业双许可的可能。代价：部分商业用户不会采用 | 低（但必须在接收第一份外部 PR 之前就位） |
| D-017 | 首版范围 = 骨架 + 垂直切片**两者都做**，按混合顺序推进 | **已定 2026-10-18（用户拍板 P-07）** | 用户原话「这两个选项直接全部包括」。落地顺序：**阶段 A** 先跑通一条端到端链路（导入一张照片 → 作品 → 预览 → 本地发布）并定型契约；**阶段 B** 再按六个工作台补齐骨架屏幕。A 的产物直接成为 B 的模板，避免「骨架先铺满、契约后返工」 | 高（覆盖面等于原型全部 41 屏） |
| D-018 | 多语言采用**每语言一份独立站点产物** | **已定 2026-10-18（用户拍板 P-04=B）** | 隔离最彻底：每份产物自带地址池快照与导航，语言之间不共享 URL 状态。代价：构建 ×N、站点设置需声明语言覆盖、必须产 `hreflang` 交叉引用；「地址池主数据」与「产物内快照」必须分清，否则改地址要改多处。衍生待决项见 P-08 | 中 |
| D-019 | 首版前不定正式产品名，包名统一用**占位作用域** | **已定 2026-10-18（用户拍板 P-05=B）** | 占位作用域只写死在一处常量（`@psb-placeholder/*`），改名时改一处 + 一次全仓替换；禁止让占位名进入用户可见文档与安装包名 | 低 |
| D-020 | 用 **changesets** 管理 13 包版本号与 CHANGELOG | **已定 2026-10-18（用户拍板）** | 13 包手写版本必然错；changesets 与 PR 流程天然吻合，社区贡献者按模板加一条 changeset 即可 | 低 |
| D-021 | 多语言**地址池按语言独立取名**，允许不同语言出现同名字段 | **已定 2026-10-18（用户拍板 P-08=A）** | 与 D-018 自洽：各语言产物自带地址池快照，新增语言不必补齐所有页面地址。实现含义：地址唯一性只在**同一语言内**校验；`hreflang` 交叉引用靠页面 id 而不是靠同名地址；切换语言的映射表由 compose 生成，不许手写。风险：跨语言同名会让用户误以为"同一个地址"，UI 需在语言切换处显式提示不同步 | 中 |
| D-022 | 文档入口 = **单一 `AGENTS.md` + 三个 ≤5 行薄适配**（CLAUDE / Cursor / Copilot）；**禁止用符号链接做适配** | **已定 2026-10-18** | 见 8.1–8.3。反例实证：Cherry Studio 的 `AGENTS.md` 是 symlink→`CLAUDE.md`（git mode 120000），在未开 Developer Mode 的 Windows 上 checkout 为 0 字节，规则静默失效。Windows 优先的项目只能用真实文件重复三行 | 低 |
| D-023 | 文档三层（`specs/` 现行 · `adr/` 判断 · `records/` 事实）+ 七条 `docs:check` 门禁进 CI | **已定 2026-10-18** | 见 8.4–8.6。不做双语配对、不做每 PR 强制 ADR——两条都是把成本压在小团队身上的仪式，最后没人写 | 中 |
| D-024 | workspace 按**「能否发布 / 是否宿主」**划分：`apps/` 不发布、`packages/` 受控入口；示例项目独立为 `examples/`（不等于 `fixtures/`）；`templates/` 是**数据不是包** | **已定 2026-10-18** | 5 个邻近开源项目（payload / keystatic / sanity / tina / directus）实证 5/5 都按“能否发 npm”划分，但目录名各叫各的（`app/` `dev/` `dev-projects/` `examples/`）——**吸收分类规则，不吸收命名**。模板一旦做成 npm 包，用户自定义模板就要 `npm install`，直接击穿“项目文件自持”的产品前提。包数超过 15 时按 `packages/<scope>/` 分组（见 P-10） | 低 |
| D-025 | 修订 D-022 / D-023 的落地细节：薄适配**用转发而非复制**（Claude 一行 `@AGENTS.md`，Cursor/Copilot 各 3 行）；`docs/ai/` **默认不建**，先 AGENTS.md + `.agents/skills/`；`docs:check` 扩到 **8 条**并用 CI `paths:` 限定触发 | **已定 2026-10-18（同日修订，取代前两条的计数与写法）** | 依据 6 个开源项目横评（next.js / supabase / calcom / biome / TanStack Query / shadcn）：无一做到 `docs/ai/*` 分层，主流是「单入口 + skills 3–5 个」；supabase 4 个 `CLAUDE.md` 均只有一行 `@AGENTS.md`；calcom 的 47 条规则索引已漂移（1 断链 + 2 未索引）证明手守索引不可行 | 低 |
| D-026 | 发版 = changesets + **fixed**（全包同号，一个版本号走天下） | **已定 2026-10-18（用户拍板 P-09=A）** | 产品是整体交付：用户拿到的是「摄影建站工具 0.x」，不是「core-schema 0.3 + studio 1.2」。independent 只在包被外部单独消费时才有价值，而全部包现在都只服务本产品。反例：directus 的 api 40 / app 18 / sdk 27 / cli 12，代价是每次升级要写四份说明。同类先例：payload 也是 fixed（root/ui/next 全 4.0.0-beta.2） | 低 |
| D-027 | 包目录**平铺** `packages/<name>`，并写死升级触发线：**超过 15 个包**或**出现第二个消费方**才按域分组 | **已定 2026-10-18（用户拍板 P-10=A）** | 12 个包平铺时一眼能读全；提前分组会多两层空目录且每次找文件多跳一次。keystatic 把 `design-system/` 放顶层是包多之后的解法，不是起点。触发线写死是为了避免「感觉有点多」这种模糊判断 | 低 |
| D-028 | 工具链 = **ESLint 10 + typescript-eslint 8（type-aware）+ Prettier 3**；TypeScript **锁 6.0.x**，不跟 7.0 | **已定 2026-10-18（用户拍板 P-11=B）** | 实测（2026-10-18，npm registry）：`typescript-eslint@8.71.2` 的 peer 是 `typescript >=4.8.4 <6.1.0`，而 `typescript` 的 latest 已是 **7.0.2**（原生 Go 编译器线），且 typescript-eslint 没有 9.x（只有 `8.71.3-alpha.10` canary）——**TS 7 + type-aware lint 目前没有官方支持**。所以锁 `typescript@6.0.3`（6.x 是 JS 实现线的收官版本），升级触发条件写成「typescript-eslint 发布 9.x 且 peer 声明支持 7」才动。其余版本：eslint 10.13.0（peer 已含 `^10.0.0`，无冲突）、prettier 3.9.10、eslint-config-prettier 10.1.8、eslint-plugin-react-hooks 7.1.1、eslint-plugin-react-refresh 0.5.7、dependency-cruiser 18.6.0（包边界门禁）、lint-staged 17.6.0 + husky 9.1.7、vitest 5.0.5。**不装** `@stylistic/eslint-plugin`：格式全交给 Prettier，两套格式化器必然互相覆盖 | 中（TS 7 升级要等上游） |
| D-029 | 产物清单**每语言一份**：`dist/<locale>/site-manifest.json` 自包含；根下只放 `dist/build-index.json` 做本机索引（不进 Git、不参与部署） | **已定 2026-10-18（评审 G-08 时采纳，取代 §11.6 早期措辞）** | D-018 要求任一语言可单独上传，清单若放根目录，单传一个语言就丢了自证；`build-index.json` 保持「本机有哪几个产物」的全局视图。早期 §11.6 写的「根下 site-manifest.json」是单语言假设的残留 | 低 |
| D-030 | 页面落盘形态 = **`<slug>/index.html`**（目录式），不是 `<slug>.html` | **已定 2026-10-18** | 无扩展名 URL 更稳，部署到任意静态托管都不需要 rewrite；清单 `pages[].path` 抽象掉差异，模板不得自己拼路径。代价：清空目录时要连带删空目录，`git status` 会多一层 | 低 |
| D-031 | `assets/originals/` **默认不进 Git**；搬迁靠导出器打包（M07-R07），缩小导出必须列出受影响记录 | **已定 2026-10-18（L-Q02）** | 「Git 是唯一正式历史」指**内容与配置**的历史，不是二进制资产的分发渠道：一张 24MP 原图 5–15MB，40 张组照就几百 MB，进 Git 会让每次改图产生无意义的历史膨胀，且克隆/备份成本失控。代价：克隆到新机器时原件必须另外带，缺件会进「缺件」状态 | 中 |
| D-032 | 正文的**「每语言各写一份」结构先留着**（`Localized<string>`），首版只填 `sourceLocale`，界面不出现语言切换 | **已定 2026-10-18（用户拍板 Q-01=A）** | 结构留着，将来真加语言不用改 schema、也不用扫全部 `works/pages` 文件；首版不填就不产生翻译负担。反例是改成纯 `string` 再迁移，那要扫全部内容文件并为每条记录写迁移逻辑——省下的一层包装不值得 | 低 |
| D-033 | 图片派生 = **4 档（≤2560）+ 默认不生成 `legacyJpeg`** | **已定 2026-10-18（用户拍板 B-Q02/B-Q03=A）** | 4 档覆盖手机到 2K 屏；legacy JPEG 会让产物体积约 ×1.5，而受众是有照片的学生摄影师、设备偏新（M01 受众），兼容收益低于带宽代价。预设可覆盖，不写死 | 低 |
| D-034 | 改过地址的**旧跳转页保留最近 2 次发布**，更早的由用户显式清理 | **已定 2026-10-18（用户拍板 B-Q05=A）** | 两次足以接住外链与搜索引擎缓存，产物不无限膨胀。注意这条与「撤下页」不是一回事：撤下要 `noindex` 而不是靠删除 | 低 |
| D-035 | `.drafts/` 保留期**做成设置项**：14 天 / 30 天 / 不自动清理，默认 14 天 | **已定 2026-10-18（用户自定义回应）** | 三个值对应三种真实场景：日常（14）、长稿期（30）、「我就是要留到我自己删」（不自动清理，启动时提示占用）。做成设置而不是写死，是因为删草稿是不可逆动作，不该由工具替用户决定节奏 | 低 |
| D-036 | 模板**允许携带 `renderer.mjs`**，但必须跑在受控沙箱里（能力白名单 / 5s 超时 / 逃逸检测）；五套内置预设仍全部纯声明式 | **已定 2026-10-18（用户拍板 T-Q01，ADR-0002）** | 模板作者不必为了一个轮播图去改产品源码；代价是本 ADR 里唯一显著增加工作量的决定——白名单、超时、逃逸检测三件都要有测试。默认路径（纯声明式）不受影响，所以不做模板的人也付不到这个成本 | 中 |
| D-037 | 构建指纹从 **4 个 scope 变 5 个**：新增 `assets`（`assets/originals/**` + `assets/public/**`），比较时用 `assets.json` 的 `(path, sha256)` + 实际 `(size, mtime)`，不符才重哈希；发布级对进产物的原图强制一次全量哈希 | **已定 2026-10-18（用户拍板 C-Q02，ADR-0002）** | 原图被外部工具原地换掉、路径与大小都不变时，四 scope 会判 `fresh` 而派生图早已过时——这是冻结文件之间的真实缺口。不逐字节重算全部原图（几十 GB）是性能约束，所以粗筛 + 发布前一次性全量 | 中 |
| D-038 | **发布阻塞变严**：未映射模块硬阻塞发布（不再「允许发布 + 留档」）；一图组照「曾经公开过」时由 warning 升级为发布级阻塞并带 `reason: previously-published`，**不新增 code** | **已定 2026-10-18（用户拍板 T-Q09 / C-Q01，ADR-0002）** | 「带残缺上线」把可修的保存期问题变成线上故障；而同一个判定给两个级别，比造第二个 code 更能保住「一个 code 一个 severity」。代价：Studio 发布前必须把「哪些页面被挡住、挡在哪」列全，否则用户只觉得按钮坏了 | 中 |
| D-039 | `.lock` 在四个必填字段（`pid` / `host` / `startedAt` / `appVersion`）之外，**允许三个可选字段** `mode`（`process`/`session`）/ `sessionId` / `task`，缺省视为 `process` | **已定 2026-10-18（用户拍板 S-Q01，ADR-0003）** | Studio 必须区分「AI 正在改」与「上次崩溃留下的锁」：只有前者该等、后者该解。不给这个语义，用户就只能看到「上次会话异常结束」，然后在 AI 仍在写的时候手动解锁——那是双写。可选字段保证旧版本写的锁仍能读 | 低 |
| D-040 | 包数由 **12 改为 13**，清单以 `docs/architecture/packages.md` §1 为唯一权威 | **已定 2026-10-18（用户拍板 P-Q02，ADR-0004）** | 13 不是「加一个」，是三处偏差一起收口：`address` 并入 `core-schema`（地址池是 schema 级约束 + 纯函数，不是领域服务）、`ui-primitives`+`ui-workbench` 合并为 `ui-kit`（同一套令牌与基元，拆开会出现两套按钮）、`checks` 从 `validation` 拆出（判定器零 I/O 才能单测）、`templates` 与 `site-runtime` 收窄为包（壳留在 `apps/`）。`i18n` 是既有包，只是没被列进那张 12 行表 | 中 |
| D-041 | 「`skill-cli` 只做三个命令」读作**阶段 1 的落地范围**，不是命令面上限；命令面 = 5 条业务命令（`init` / `check` / `build` / `publish` / `verify`）+ `session` 组 | **已定 2026-10-18（用户拍板 S-Q02/S-Q03，ADR-0005）** | 阶段 1 先做 `init` / `check` / `build` 是排期，不是产品边界；M09-R03 的只读锁与 `build-output.md` §10/§11 的发布撤回必须有 `session` 与 `publish` 才能落地。资产导入走 `init --assets <dir>`（只入 `Asset` 不建 `Work`），因为阶段 1 验收句写了「导入 3 张图」——不给入口，那句验收无法执行 | 低 |
| D-042 | **分支与合并模型**：`main` 单一主干、禁直接 push；贡献者走 PR + **squash** 合并（保 `main` 线性），站长与 AI 会话本地也走「分支 → 验证 → 合并」，不再用规划仓的 `--no-ff` 保留合并节点；`release/*` 与 `hotfix/*` 仅 Owner 可建；分支名 `<类型>/<主题>`，类型六种（`feat` / `fix` / `docs` / `refactor` / `test` / `chore`），`release` / `hotfix` 属发布流程见 `docs/dev/release.md`。**并行工作树例外（2026-10-18 补）**：本地多树汇流保留 `merge:` 提交 | **已定 2026-10-18（G-11 收口；同日补并行树例外）** | 保留合并节点在单人 + AI 会话的仓库里只增加读图成本，而 squash 让 `main` 的每个提交都等于一次「可回退的完整改动」；本条与规划仓（`cinematic-zen`，`--no-ff`）的**有意分歧**原只针对「单人 + AI 会话」：2026-10-18 起本仓也做本地多树并行，那时合并节点本身就是分工档案（哪几个树、什么顺序、冲突怎么解），squash 成一条会把这份档案抹掉，所以本地汇流保留 `merge:` 提交。对外 PR 与单树分支仍走 squash | 中 |
| D-043 | **冻结件上的阶段性验收允许「状态槽」**：清单标题下可追加带日期的验收状态行，正文一律不动；只增不改、必须带证据指针（`docs/records/`），新增冻结件要各自开 ADR、不类推 | **已定 2026-10-18（用户拍板开 ADR，ADR-0007）** | `toolchain.md` §14 写着「建仓后逐条打勾」而它自己是 `status: frozen`——按字面打勾就是改正文，按红线不改则接手的人永远看到六条待办。开一个极窄的口（一个槽位、只增不改）比「为一次验收解冻整份文件」或「只在记录里留痕」都小；代价是冻结件从「逐字节不变」变成「正文不变、状态槽只增」，审计时要多看一眼 diff 改的是哪一块 | 低 |
| D-044 | **`project-io` 的外部能力改为注入**：`scopeDigest(entries, sha256Hex)` 把哈希原语由调用方传入，`withProjectLock(root, context, fn)` 把 `appVersion` 与三个可选会话字段由调用方传入；拼接口径、锁记录形状、锁语义一律不变 | **已定 2026-10-18（用户拍板，ADR-0008）** | 冻结的 `build-output.md` §4.3 让 `scopeDigest` 自己调 `sha256Hex`，而同套契约又要求 `project-io` 里 `createHash`/`sha256File` 出现次数为 0（T8）、不得 import `media` 或自实现哈希（F9）——三条不能同时成立，且 packages.md §5.2 的注释「摘要由调用方算好传入」与函数体本来就自相矛盾。`withProjectLock` 同理：它拿不到 `appVersion`，而 G5 禁止包内读进程参数与自身 `package.json`。注入是唯一能同时保住「拼接口径唯一」「哈希实现唯一」「包边界干净」的解法；代价是 `compose` 与 apps 各多传一个实参 | 低 |
| D-045 | 派生图档位 = **固定档 + 封顶档阶梯**：`cap = min(origWidth, preset.maxWidth, 2560)`，取固定档中所有 `< cap` 的档再以 `cap` 收尾，去重升序、永不放大，每图最多 4 档 | **已定 2026-10-18（ADR-0009）** | 冻结正文只说「固定档外加原尺寸档」没给组合规则，1440 宽的图在两份实现里会产出 `[480,960,1440]` 与 `[480,960,1500]` 两种文件名，内容寻址的跨项目复用随之失效；封顶档保住「大图不被 2160 截断」，4 档上限直接等于正文已有数字 | 中 |
| D-046 | **诊断参数名以 `diagnostics.md` §6 的 code 表为准（lowerCamelCase）**；集合型参数改为「排序后逗号串 + `…Count`」；模板硬拼地址复用 `build.link_policy_mixed`，不新造 code | **已定 2026-10-18（ADR-0009）** | §7 的 `snake_case` 与 §6 里 46 条 `assetId` / `manifestPath` 自相矛盾，而 §6 是用户可见面；参数一旦铺成 snake_case，改回要动 46 条 ICU 文案。`params` 保持 `string \| number` 就不必引可辨识联合 | 中 |
| D-047 | `tokens.css` 的覆盖范围以 `template-contract.md` §7.1 的 **11 类 36 个**为准，`packages.md` §5.10 原文「12 类」改正 | **已定 2026-10-18（ADR-0009）** | 变量清单的唯一出处是 §7.1；两处数字不一致时照「12 类」实现，测试要么断言一个不存在的变量、要么放过一个漏掉的 | 低 |
| D-048 | `i18n` 文案放 `src/messages/<locale>/<namespace>.json`（构建后进 `dist/messages/`）；`t()` 缺键返回 key 本身，不打印、不抛错，缺口由 `missingKeys()` 暴露、CI 用「两语言键集合相等」把关 | **已定 2026-10-18（ADR-0009）** | 库代码里 `console.*` 会污染 `skill-cli` 的 stdout JSON 契约；缺键静默回落中文会让漏翻变成线上中英混排，做成可查询集合则既不打断渲染又能被 CI 一次抓完 | 低 |
| D-049 | 跨包引用**只走包名 + `exports` 白名单**，禁止相对路径跨包；同包内部允许相对导入 | **已定 2026-10-18（ADR-0009）** | `exports` 白名单是第二层门禁，相对路径绕开它；跨包相对导入还会把别的包 `src` 拉进同一 program，`rootDir` 与声明输出随之错位 | 中 |
| D-050 | `core-schema` **只管形状**：I-01 / I-02 / I-08 这类需要跨字段或跨实体的不变量归 `checks`，不进 `core-schema` | **已定 2026-10-18（ADR-0009）** | L0 包若开始判断「作品有没有页面」，就得读另一个实体，零依赖与零 I/O 两条性质同时破掉；判定器本来就在 `checks` | 低 |
| D-051 | **失败模型两层**：有诊断 code 的失败返回 `Result<T, Diagnostic[]>`，无 code 的抛类型化异常并由 `skill-cli` 映射退出码；`core-schema` 不提供 `Result`；`template.slot_required_unused` 与 `repo.*` 在拿到 code 前不实现 | **已定 2026-10-18（ADR-0009）** | 「全都 `Result`」会强迫 L0 规定所有包的失败容器、绑死改形状的自由；「全都抛」则让诊断失去 code 与 severity。缺 code 的判定先不做，比自造 code 更守 §11 | 中 |
| D-052 | **跨包共享形状只能来自 `@psb/core-schema`**；现有五处同构副本（`MediaProfile` / `IndexEntry` / `LockInfo` / `Diagnostic` / `ResolvedConfig`）在阶段 2 第一批回填后删除，过渡期文件头标「临时副本」 | **已定 2026-10-18（ADR-0009）** | 副本的代价不是今天多一份文件，而是「改字段要记得改五处」，且错误只在运行时炸、症状离原因很远。回填同批加一份只给 eslint 用的 `tsconfig.lint.json`（`customConditions: ["@psb/source"]`），`tsc -p tsconfig.json` 与 `vitest` 仍解析 `dist`，不把别的包 `src` 拉进主 program……（**2026-10-18 修订**：这半句由 `ADR-0011` / D-060 推翻——`tsc` 与 `vitest` 也读源码，`dist` 只服务发布与产物；原因见 D-060 行） | 高 |
| D-053 | 门禁的两处盲区写进 `packages.md` §3：F8 只识别「type-only 边指向未声明的内部包」，读不到 `as unknown as`；解析失败时 `dependencyTypes` 记 `unknown`，方向规则失效、由「内部包必须声明依赖」兜底 | **已定 2026-10-18（ADR-0009）** | 把 F8 当成「能抓 `as unknown as`」的规则，会让下一个人放弃真正的防线；写明「门禁覆盖边、不覆盖写法」才不会误用 | 低 |
| D-054 | 地址保留字暂定 12 词（`index` / `about` / `works` / `work` / `collections` / `collection` / `contact` / `journal` / `posts` / `home` / `page` / `assets`），集合放 `core-schema` 的常量导出，加词不改签名；完整清单与可否自定义留 `data-model` 下次修订 | **已定 2026-10-18（ADR-0009）** | 没有集合就无法判「地址未被占用」，而产品级完整清单要用户拍板；常量导出让口径只有一个落点 | 低 |
| D-055 | `git-service` 的 `F-GIT-01`～`F-GIT-04` **迁到夹具层** `tests/fixtures/git-service/`，单元层只留纯函数与内存 IO；`testing.md` §3.1 的「无网络、无真实 Git、≤2s」不动 | **已定 2026-10-18（ADR-0009）** | 真实临时仓在单元层天然超预算（现 6.7s / 3s）；搬用例是「分层」该有的修法，放宽时间预算则会连带放过真正的慢测试 | 低 |
| D-056 | `CheckInput` 允许「冻结必填字段 + 可选扩展字段」：`prevManifest` / `indexEntries` / `linkTargets` 在阶段 2 走 ADR 修订为正式字段，**在此之前调用方不得依赖** | **已定 2026-10-18（ADR-0009）** | 冻结签名不足以表达 CHK-06 / CHK-10 / CHK-12 所需输入；先扩展但不承诺，能继续推进又不制造第二份契约 | 中 |
| D-057 | `NavigationItem.slug` 在阶段 2 修订为**可选覆盖**（仅「地址由导航项决定」的场景使用）；当前实现按「模板不能覆盖地址段」处理 | **已定 2026-10-18（ADR-0009）** | `TemplateNavigationItem` 无 `slug`、数据模型有，两边对不上；地址归属是用户可感知的，不能由模板偷偷改 | 低 |
| D-058 | 文档日期统一写实际日期，历史文件不回改；`ARCHITECTURE` §13 的轮次编号取现有最大号 +1（本轮 **Round 16**），不按工作树拆号 | **已定 2026-10-18（ADR-0009）** | 六树并行期间文档出现 `2026-10-17` / `2026-10-18` 混写；轮次按工作树拆会让「这一轮改了什么」变成六份互不引用的清单 | 低 |
| D-059 | 地址保留字**以契约为唯一来源**：12 词就是 D-054 那 12 个路由词，冻结在 `core-schema/src/address-reserved.ts`；删掉 `CheckInput.reservedAddresses` 覆盖口子；加词开 ADR（沿用 D-Q05） | **已定 2026-10-18（ADR-0010）** | 核实发现清单根本不在契约点名的 `address-reserved.ts`（该文件从未创建），而是写在 `checks` 里且是另一组系统目录词，还留着「调用方整份替换」的口子；站长拍板「只由契约定义，不给用户自定义」 | 低 |
| D-060 | **开发期解析只用 `@psb/source` 一条条件**：13 个包 `exports["."]` 加该条件、根 `tsconfig.json` 加 `customConditions`、`vitest` 加同名 `resolve.conditions`、`eslint` 的 `projectService` 指向 `tsconfig.lint.json`、`dependency-cruiser` 的 `conditionNames` 把它排第一（ADR-0011 §6 补记）；`dist` 只服务发布与产物，禁 `paths` 别名 | **已定 2026-10-18（ADR-0011）** | `ADR-0009` §3.8 的「`tsc` 与 `vitest` 仍解析 `dist`」在阶段 1 不成立——全仓没有一个 `dist`，也没有一条跨包 import，P1 第一步回填就会撞 `TS2307`；退化成「只有 `apps/*` 读源码」救不了 P1，因为回填本身就要按包名引用。门禁自己的解析器另算一处，缺它 `deps:check` 会误报「未声明依赖」 | 中 |
| D-061 | **冻结正文对齐已拍的 D**：八处逐条订正——G1 去掉 `Result`、§5.1 删 `Result` 行/`DIAGNOSTIC_CODES` 改 `DiagnosticCodeSpec[]`/`checkAddressFormat` 返回 `boolean`/补 `LockInfo`、§5.2 `LockInfo` 改 re-export、`testing.md` §3.3 补夹具层目录、`checks.md` §4 CHK-01 举例改路由词、`Conclusion` 两处不再重述字段 | **已定 2026-10-18（ADR-0012）** | P1 落地后冻结正文与实现/已拍决定有八处不一致，其中 3 处是旧的「五形状都归 L0」在扩散（`Result`、`Conclusion` 字段各写一遍）；订正正文而不是让代码迁就旧签名，才能保住 D-051 / D-052 / D-055 / D-059 的结论 | 低 |
| D-062 | **`postcss@8.5.30` 进内核运行时依赖白名单**，只允许 `templates` 用它做 CSS 静态扫描（parse、不装插件）；其它包要用第三方解析器必须另开 ADR | **已定 2026-10-18（ADR-0013）** | `packages.md` §5.5 已经把 postcss 写成 templates 的依赖，而 `toolchain.md` §4.2 的白名单没有它——两条冻结契约对不上，templates 树第一步就会停在「不加白名单外依赖」；正则扫 CSS 又被 §5.5 明确否掉 | 低 |
| D-063 | **冻结 G-12 性能预算**：导入 50 张 ≤90s、单图派生 ≤2s、内存峰值 ≤1GB、预览首屏 ≤1.5s；超上限 110% 阻塞、105%–110% 记 warning；预算不在 `pnpm check` 里测，基线机与实测值只进 `docs/records/` | **已定 2026-10-18（ADR-0014，站长直接拍板四个数字）** | `template-contract.md` §11-12 已经在引用「性能预算」而那份文件不存在（被引用的空指针）；且「B-01 只含缩略图档、B-02 才是完整派生」这条切分不写清，90s 与 2s×50 会自相矛盾 | 低 |
| D-064 | **内置预设的根与归属**：预设数据在 `apps/site-runtime/templates/`（`template-contract.md` §3.2 已定），`resolveTemplate` 公开面加**可选** `builtinTemplatesDir?: string`，由 `apps/site-runtime` 装配时传入；包内不硬编码 app 目录布局，不传即只查用户目录 | **已定 2026-10-18（ADR-0015）** | `packages.md` §5.5 的签名只有 `userTemplatesDir`，照它实现，「用户无同名目录时回退内置」这条 §3.3 的路径没有输入；从 `@psb/site-runtime` 拿常量违反 L3↛L7，读环境变量/`cwd` 违反 G5 且库不该知道 app 布局 | 低 |
| D-065 | **`templates` 可直接依赖 `zod@4.6.7`**（与 `core-schema` 同一精确版本）；`toolchain.md` §4.2 的 zod owner 改为「`core-schema`、`templates`」，`packages.md` §5.5 依赖行补上 | **已定 2026-10-18（ADR-0015）** | §5.5 要求公开面导出 `TemplateManifestSchema: z.ZodType<...>`，不依赖 zod 写不出；从 `core-schema` 转出 `z` 会把 L0 公开面绑到第三方版本，改宽冻结签名偏离更大 | 低 |
| D-066 | **warning 不走 `Result`**：`loadTemplate` 成功时不返回 warning、失败时把已收集的 warning 随 `diagnostics` 一并给出；成功路径的复算入口是 `scanStyles(bundle)`；`Result` 维持 D-051 的两态 | **已定 2026-10-18（ADR-0015）** | §11 第 8、11～13 条是 warning 级，而 `Result` 成功侧没有字段能装；给失败侧加 `warnings` 是 D-051 级改动（两份同形别名 + §5.1 签名），远超 P2 边界 | 低 |
| D-067 | **P3 冻结正文十处订正**：`build-output.md` 的 `Scope` 补 `assets`（五值）、落盘统一 `<slug>/index.html`、删 `moved/` `withdrawn/` 子目录、`PageArtifact.id` 分 kind、`address` 补 detail 来源、`inputCounts`/`warnings` 计数口径、`renderer` 摘要公式、`unknown` 触发条件、§9 产物位置；`ARCHITECTURE` §11.6 同步「五类」 | **已定 2026-10-18（ADR-0016）** | 契约正文与 ADR-0002（五 scope）/D-030（目录式落盘）已经不一致，P3 实现时每条都要猜一遍；订正正文而不是让代码迁就旧表述，才能保住「一处权威」 | 低 |
| D-068 | **`basePath` 字段化**：`Project.site.basePath: zBasePath`（空串或 `/` 开头、不以 `/` 结尾、路径安全字符，缺省 `''`），manifest、`RenderContext` 与 `resolveHref` 都取该字段；不是构建参数 | **已定 2026-10-18（ADR-0016）** | `build-output.md` 与 `template-contract.md` 都引用「构建参数」，而 `data-model.md` 没有这个字段——同一件事三份契约各说各话 | 低 |
| D-069 | **撤下与旧地址**：`Page.withdrawn: z.boolean().default(false)`，撤下保留地址、产物是 `kind: 'withdrawn'` 说明页；`moved-alias` 的旧 slug 来自**上一次** `dist/<locale>/site-manifest.json` 同 id 的 `address`，首次构建不生成也不报错，D-034 的「保留 2 次发布」靠结转上一版条目 | **已定 2026-10-18（ADR-0016）** | 原文既说「旧地址页指向新地址」又说「address 来自当前地址池」，而产物要落在旧 slug；撤下时 `addresses` 若被删则地址无处可取——两条都会让 P3 实现自相矛盾 | 中 |
| D-070 | **十一个共享形状归 `core-schema`**（`SiteManifest` / `PageArtifact` / `AssetArtifact` / `ComposedSite` / `ComposedPage` / `ComposedNavEntry` / `RenderedPage` / `ComposeInput` / `SourceFingerprintScope` / `ArtifactFreshness` 等 + 三个 schema）；`compose` / `site-runtime` 只转发，`compose` 因此不再依赖 zod；`SlotAssignment` 例外，归 `site-runtime`（D-075） | **已定 2026-10-18（ADR-0016）** | 两包共用的产物形状全仓只有签名引用、没有字段定义，谁先写都会把另一包钉死；归 L0 与 D-051/D-052 的「形状归 L0、逻辑归包」一致 | 中 |
| D-071 | **依赖边**：`compose` 可用 `media`（只取 `readImageMeta` / `planVariants`）与 `i18n`；`site-runtime` 可用 `i18n`（旧地址页/撤下页固定文案与 lang 回退）；`packages/i18n` 的 `ui.json` 补 4 个键；P3 实现只保留这两条为**允许边**，`compose` 的 `package.json` 实际只依赖 `core-schema` + `project-io`（D-083） | **已定 2026-10-18（ADR-0016）** | ADR-0004 已把这两包列进 i18n 消费方，但 §3 分层表与 `dependency-cruiser` 没同步；`compose` 要出 `AssetArtifact` 又必须拿到尺寸/派生计划，不引 `media` 只能重写解码 | 低 |
| D-072 | **`site-runtime` 是内核包 React 禁令的唯一例外**：只许 `react` + `react-dom/server` 的 `renderToStaticMarkup`（版本沿用 `react`/`react-dom` 19.3.1、`@types/*` 19.3.0），禁用 `react-dom/client` / `next` | **已定 2026-10-18（ADR-0016）** | 渲染内核要按插槽把模块渲成 html，不引 React 就得自造一套组件树与转义；`ui-kit` 已经在用 React，版本口径现成 | 中 |
| D-073 | **构建期两阶段**：`composeSite()` 产出带 manifest **骨架**的 `ComposedSite` → `site-runtime` 渲 html（`RenderContext.manifestDigest` 对骨架算）→ `compose.finalizeManifest()` 回填 `pages[].bytes` / `sha256` / `builtAt` / `warnings` 成最终 manifest；`publish-record.json` 的 `manifestDigest` 对最终 manifest 算 | **已定 2026-10-18（ADR-0016）** | `bytes`/`sha256` 渲染完才知道，而 manifest schema 归 `compose`、落盘归 `skill-cli`——不写清回填责任与 digest 口径，两个包会各自序列化一份 | 中 |
| D-074 | **`compose` 不接触模板束**：`ComposeInput` 去掉 `template` 与泛型 `TTemplate`；「模板是否接受某模块」「`contractVersion` 是否兼容」由编排层 `loadTemplate` + `checkSwapCompatibility` 校验，`compose` 只遍历 `Page.modules` 并产 `ComposedSite` | **已定 2026-10-18（ADR-0017）** | P3 实现把 `template` 塞进 `ComposeInput` 才能在 `follow` 展开时判断 `accepts`，但这就让纯函数包依赖 L3 的形状与加载结果——编排层本来就要加载模板（`RenderContext` 要 `templateId`/`manifestDigest`），校验放那里只多一行 | 低 |
| D-075 | **`SlotAssignment` 归 `site-runtime`**：`SlotName` 是 `templates`（L3）的类型，`core-schema`（L0）不得依赖 L3，故该形状不能放 L0；`site-runtime` 在 L6，可同时依赖 `templates` 与 `core-schema` | **已定 2026-10-18（ADR-0017）** | D-070 列它时只看了「两包共用」，漏了「字段类型来自 L3」——放 L0 会让零依赖包反向依赖模板契约，`deps:check` 也会红 | 低 |
| D-076 | **诊断补四个 code（46→50）**：`work.missing`（作品不存在，取代借用的 `work.missing_asset`）、`collection.cycle`（合集引用成环，取代借用的 `collection.has_children`）、`template.slot_duplicate`（layout 内同名插槽出现两次）、`template.renderer_invalid`（`renderer.mjs` 结果不合契约，`reason` 五值）；`template.missing_layout` 的 `targets` 放宽为 `artifact` / `page`（已知命中页时指向 `page`） | **已定 2026-10-18（ADR-0017）** | 借码会让 CLI 文案与用户动作错位（「图片缺失」提示却该修作品）；重复插槽与未知插槽是两种修法；沙箱的「语法错/缺 render/返回非串」也不该都报 `renderer_escape`（那是越权）。四个 code 都在既有段内，不新增第 10 段 | 低 |
| D-077 | **渲染脚本沙箱定为 `node:vm`**：独立上下文、同步执行、5s 超时、不暴露 `require`/`process`/`fs`/`net`；明确它**不是安全边界**，只防模板写错与死循环；`template-contract.md` §12 的 `worker_threads` 改为「未来实现选项」，四条约束不变 | **已定 2026-10-18（ADR-0017）** | 首版每次渲染起一个 worker 的代价（启动 + 序列化）与收益（真并行）不匹配；模板是用户自己项目里的代码，威胁模型不是「不可信第三方」而是「作者写错」。换实现不破坏契约 | 中 |
| D-078 | **`ComposedCatalogEntry.count`**：目录条目带 `count: number \| null`；目标页首个非 `catalog` 模块是 `follow` 时取所解析合集 `workIds.length`，否则 `null`（不是 0）；`site-runtime` 只在 `showCount` 且非 `null` 时渲染 `<span class="tpl-count">N</span>` | **已定 2026-10-18（ADR-0017）** | 目录条目的「N 件」不能由渲染层自己数（它只拿到条目），也不能让模板读 `workIds`（越权）；`null` 与 0 必须区分——0 是「空合集」，`null` 是「没开计数」 | 低 |
| D-079 | **`AssetArtifact.usedBy` 用产物 id**：正页/旧地址页/撤下页填 `PageArtifact.id`（即 `Page.id`），作品详情页填 `Work.id`（detail 页的 `PageArtifact.id` 就是作品 id）；同一页多次引用只计一次、按 id 排序 | **已定 2026-10-18（ADR-0017）** | 实现里 `Page.id` 与 `Work.id` 混在一个数组，`build-output.md` 原文又写「作品 id」——不写清会让人以为正页不该出现，或去猜哪个 id 是页 | 低 |
| D-080 | **导航由 `compose` 投影**：新增 `ComposedNavEntry { pageId, label, order, path }` 与 `ComposedSite.navigation`；`compose` 从 `Project.navigation` 取条目、只保留 `kind='page'` 且有地址的页、按 `order` 排序；`site-runtime` 直接消费，不重排、不筛选、不补文案 | **已定 2026-10-18（ADR-0017）** | 导航顺序是内容语义，不是渲染细节；两处各排一次必然在「删页/换语言」时不一致 | 低 |
| D-081 | **`computeFreshness` 收 `input.toolVersion`**：签名改为 `(manifest, current, { toolVersion })`，包内不再读 `package.json`；工具版本由 CLI/编排层注入 | **已定 2026-10-18（ADR-0017）** | 纯函数不读盘才能单测与跨包复用；`package.json` 在打包后位置会变，读它等于把部署形态钉进内核 | 低 |
| D-082 | **文案完整性由契约表驱动**：新增 4 个 code 的 zh-CN / en 文案各一条（占位符与 `params` 严格一致）；i18n 测试的条数断言不写死数字，由 `DIAGNOSTIC_CONTRACTS.length` / `UI_MESSAGE_KEYS.length` 推导 | **已定 2026-10-18（ADR-0017）** | 写死「46→50」会让每次加 code 都改两处测试，且改错时测试仍绿（两边一起错）；从单一表推导才能一次改对 | 低 |
| D-083 | **四处正文订正**：`testing.md` §4.2 样本项目作品文件名 `<slug>.md` → `<ULID>.md`；`packages.md` §5.8 `compose` 依赖收窄为 `core-schema` + `project-io`（D-071 的 `media`/`i18n` 是允许边、本轮未用）；`build-output.md` §3.2 `usedBy` 措辞按 D-079；`template-contract.md` §12 条数笔误（「七条」实为四条）与沙箱机制按 D-077 | **已定 2026-10-18（ADR-0017）** | 都是「正文与已实现行为不一致」，不是新决定；不订正会让下一轮读者按错的文件名/依赖表/沙箱机制开工 | 低 |
| D-084 | **渲染器数据面 = `ComposedPage` 全量 JSON 快照**：`render(data)` 的 `data` 就是 `ComposedPage` 的完整 JSON（深拷贝、只读、无函数/宿主引用），不再维护第二套「渲染视图」；字段随 `ComposedPage` 走，新增不升版本、删改字段要升 `contractVersion` | **已定 2026-10-18（ADR-0018，站长拍板）** | 受限摘要只给 `modules[].type`，模板渲染不了文字与图片；另立一套视图必然与 `data-model.md` / `build-output.md` 漂移（ADR-0017 的教训） | 中 |
| D-085 | **首页（`kind: 'home'`）豁免 CHK-01 的保留字判定**：12 个路由词是占位，首页正是占着 `index` 的那一个；否则默认项目第一次检查就必然报错 | **已定 2026-10-18（ADR-0019）** | 规则一上线就教用户关掉它；豁免按页面 `kind` 判，不加新字段 | 低 |
| D-086 | **`skill-cli` 零第三方运行时依赖**：参数解析、ULID、信封序列化自写，不引 `commander` / `ulid` | **已定 2026-10-18（ADR-0019）** | 第三方的错误消息与退出码对不上 `skill-commands.md` §3，包一层等于重写解析器 | 低 |
| D-087 | **公开面用本包自有类型**：`KernelDeps` / `Program` / `CommandSpec` / `OptionSpec` / `CommandOutcome`，参数校验手写、不引 zod | **已定 2026-10-18（ADR-0019）** | 这些形状不进磁盘，zod 的职责是「磁盘格式」；混用会模糊 `core-schema` 的边界（D-051 同一取向） | 低 |
| D-088 | **检查结论装配归 `skill-cli`**（`runChecks`），`validation` 只保留纯函数 | **已定 2026-10-18（ADR-0019）** | `inputs` / `inputDigest` 要「本次实际读到的文件集」，只有读盘层知道；塞进纯包会让它获得 I/O 义务 | 中 |
| D-089 | **规则所属检查时机进 `checks` 的 `RuleDescriptor.level`**（`save` / `relation` / `source` / `publish`），调用方不再另存映射表 | **已定 2026-10-18（ADR-0019）** | 规则与时机两处维护必然漂移；四值枚举与 `DiagnosticCategory` 直接对应 | 低 |
| D-090 | **`inputs` / `inputDigest` 由读盘层算**：`runChecks` 接收 `{ path, sha256 }[]`，结论里 `inputs` 只放排序后的路径 | **已定 2026-10-18（ADR-0019）** | 摘要字节口径（文本 LF 归一 / JSON `canonicalJson`）归读盘层，规则层不重复实现 | 低 |
| D-091 | **产物级事实由读盘层注入**（`artifactMissing` → CHK-12 `build.stale`），规则仍不读盘；**一条命令一把锁**，落盘前只做只读复查 | **已定 2026-10-18（ADR-0019）** | 规则自己 `stat dist` 会破 `checks.md` §8 第 6 条；命令内二次取锁会把「可重入」变成竞态 | 中 |
| D-092 | **`force-unlock` 原文回显口径**：信封 `value.contents` 是唯一副本，同一份原文原样写进 stderr；`--reason` 只进 stderr 人读行 | **已定 2026-10-18（ADR-0019）** | §4.3 要求「stdout 与 stderr 都回显」与 §3.2「stdout 恒为一个 JSON」必须合并成一条可执行口径 | 低 |
| D-093 | **Markdown frontmatter 归 `project-io`，用 `yaml@2.9.1`**：新增 `readFrontMatter` / `readFrontMatterBody` / `writeFrontMatter`，`skill-cli` 与夹具都调它，`tests/fixtures/minimal` 改 YAML | **已定 2026-10-18（ADR-0019）** | `project-layout.md` §4 写的是 YAML，树只认 JSON 等于让用户手写的内容读不进来；手写 YAML 子集被 `toolchain.md` §4.2 否掉 | 中 |
| D-094 | **`assetFiles` 阶段 1 未接**：构建与检查里 `AssetArtifact.files` 为空，`asset_missing`（CHK-06）不触发；随 `media` 接入在阶段 2 补（**已落地 2026-10-19：导入时生成派生图、构建读盘装配，见 D-126 / ADR-0025**） | **已定 2026-10-18（ADR-0019）；已落地（ADR-0025）** | 不造假字节绕过；把缺口写进 ADR 比让「永远通过」的检查静默通过更危险 | 中 |
| D-095 | **`--locale` 未声明走诊断（退出码 1）**，不是用法错误（2） | **已定 2026-10-18（ADR-0019）** | 语言代码合法、只是项目没声明，属项目状态问题；与 `project.locale_not_declared` 的归属一致 | 低 |
| D-096 | **`bin` 与 `check-skill-commands.mjs` 排阶段 2**：阶段 1 不构建 `dist`（`@psb/source` 直连 `src`），`bin` 暂不可执行 | **已定 2026-10-18（ADR-0019）** | 阶段 1 的验收是 `pnpm check`，不是 npm 包可安装性；提前做会把打包口径压进内核 | 低 |
| D-097 | **`build-index.json` 字段取最小集**：`{ schemaVersion, buildId, builtAt, formal, preview }`，每语言记 `buildId/dir/pages/warnings/manifestDigest/builtAt` | **已定 2026-10-18（ADR-0019）** | 契约只钉用途没钉字段；它是缓存不是真相，真相在 `site-manifest.json` | 低 |
| D-098 | **`locked` 载荷允许 `lock: null` 并新增 `lockReadable`**：`.lock` 不可解析时 `lock: null`、`lockReadable: false`，退出码仍为 3，不伪造 pid/host | **已定 2026-10-18（ADR-0019）** | §4.2 第 4 步（退出码 3）与 §3.4（载荷=原始快照）在「读不出来」时互斥；假快照会让 Studio 显示成事实 | 中 |
| D-099 | **产物派生图路径规范化**：清单与 HTML 用 `assets/<sha12>-<w>.<ext>`，构建按 `assetId + w` 回查项目源文件，图片 URL 走 `resolveHref` | **已定 2026-10-18（ADR-0019）** | `build-output.md` §3.2 是内容寻址短名，项目里是 `assets/public/<sha>/<w>.webp`；不映射会让清单与实物对不上、子目录页面去 `<slug>/assets/` 找图 | 中 |
| D-100 | **阶段 1 收尾轮**：① `typical` 的源语言按实现记为 `zh-CN`（订正 `testing.md` 两处 `zh-Hans`）；② `broken/*` 落地六个一项目一故障的样本，`sha-mismatch` 因检查输入还没有哈希通道而 `it.skip`，`readonly-acl` 维持人工验证；③ G-12 测量脚本落地为 `pnpm perf:measure`（`scripts/measure-performance.mjs` + `tests/perf/measure.test.ts`，不进 `pnpm check`），首条基线 `docs/records/2026-10-18-perf-baseline.md`；④ 三样本验收入口 `pnpm fixtures:verify`；⑤ 夹具直接进 Git，不写生成脚本（订正 `testing.md` §4.1 / §4.6） | **已定 2026-10-18（ADR-0020）** | 语言标签与夹具断言都只有一处权威，`zh-Hans` 与 `zh-CN` 并存会让 `E2E-09` 永远对不上；夹具的稳定性由验收用例兜住（sha256 / code 集合），生成器反而把内容维护两份；B-01 / B-02 / B-04 现在没有被测实现，记 `not-measurable` 而不是「通过」 | 低 |
| D-101 | **`apps/studio` 允许依赖四个内核包**：`project-io` / `checks` / `skill-cli` / `core-schema` 按 `workspace:*` 声明、导入走裸包名；`packages/*` 仍不得 import `apps/*`，studio 不 import `site-runtime`（F1–F9 不放宽） | **已定 2026-10-18（ADR-0021）** | Studio 服务要在进程内复用内核，走 CLI 子进程会把错误模型拆成两套；裸包名 + `@psb/source` 条件（D-060）让 dev 期无需构建 | 低 |
| D-102 | **`/api/state` 增加 `works` / `pages` 只读摘要列表**（`badge` 恒 `'idle'`，不缓存、不写盘，不把模块/素材/合集塞进 state） | **已定 2026-10-18（ADR-0021）** | 界面第一波需要列表，但每类内容已有 `/api/content/:kind`；state 只做「一眼看清项目」的投影 | 低 |
| D-103 | **dev 期 `/api` 反代归 Vite**：`vite.config.mjs` 读 `.studio/session.json`，代理并替请求补 `x-psb-token`；界面令牌来自 `sessionStorage['psb.studio.token']`；`/api/health` 不回传 token | **已定 2026-10-18（ADR-0021）** | 预览 iframe 必须同源才能带自定义头访问 `/api/preview`；令牌不进 URL 才不进日志与截图 | 中 |
| D-104 | **SSE 用 `x-psb-token` 请求头**（客户端 `fetch` 读流 + 自管重连），不改查询参数 | **已定 2026-10-18（ADR-0021）** | `EventSource` 不能带自定义头，但查询参数会把令牌写进访问日志；两者相较取头 | 中 |
| D-105 | **`ConfirmDialog` 开态 SSR 为空不修**：Base UI 的 `Dialog.Popup` 强制 Portal，`renderToStaticMarkup` 会丢内容；真实交互交给 e2e | **已定 2026-10-18（ADR-0021）** | 为 SSR 加测试专用分支会偏离 Base UI 行为，且阶段 2 的验收靠 e2e 而非静态快照 | 低 |
| D-106 | **`DiagnosisList` 跳转回退 `evidencePath ?? targetLabel`**，映射在界面层做，不改 `packages.md` §5.11 签名 | **已定 2026-10-18（ADR-0021）** | 诊断的目标可能是页面/作品/模块，`evidencePath` 只对文件类目标有意义 | 低 |
| D-107 | **ui-kit 的 `src/test-ssr.ts` 不进包导出**：公开面仍是 15 个组件 + `toStudioCssTokens` | **已定 2026-10-18（ADR-0021）** | 测试助手一旦进公开面就会被消费方当成 API 依赖，之后不敢改 | 低 |
| D-108 | **项目目录新增 `.studio/`**（界面会话：端口与一次性令牌，运行态、不进 Git），`project-layout.md` §2 与 `init` 的 `GITIGNORE_TEXT` 同步加一行 | **已定 2026-10-18（ADR-0021）** | 会话文件写在项目里才能让服务与界面互相发现；不进 Git 与 `.lock` / `.drafts/` 同理 | 低 |
| D-109 | **`revision` 只在服务内存单调，不落盘**：只回答「保存之后有没有人又写过」，重启归零 | **已定 2026-10-18（ADR-0021）** | 它是运行态不是版本；落盘会让「版本」出现第二个权威（M07-R02） | 低 |
| D-110 | **构建进度第一波只发三帧**（`queued` / `precheck` / `write`），不接 `compose` 的逐语言钩子 | **已定 2026-10-18（ADR-0021）** | 进度条只需要「在动」；逐语言进度会逼 `compose` 为界面开回调口子，留给 S4 | 低 |
| D-111 | **Studio 启动入口落为 `pnpm studio --project <dir> [--port n]`**：`apps/studio/scripts/serve.mjs` 用 Vite `ssrLoadModule` 加载 `src/server/main.ts`（Node 类型剥离不重写 `.js` 说明符；复用 `@psb/source` 条件，不引 tsx/ts-node）；界面仍单开 `pnpm --filter @psb/studio dev` | **已定 2026-10-18（ADR-0021 补记）** | 一条命令能起服务才算「本机应用」；tsx 会把 dev 解析再引一套，和 D-060 冲突 | 低 |
| D-112 | **启动成功必须真的取到预览 HTML**：`open → build(allowPartial) → GET /api/preview/:locale/` 返回含 `<title>` 的页面，S4 才算收口；health/state 必须带 `x-psb-token`（裸请求 401 是预期） | **已定 2026-10-18（ADR-0021 补记）** | 预览是阶段 2 的存在理由；只看路由 200 会把空 iframe 当成功 | 中 |
| D-113 | **作品详情与保存结果以冻结契约为准**：`GET /api/content/work/:id` 回 `{ id, frontmatter, body }`（不套 `content`、成功回执不带 `path`），`not-found` 的 reason 带作品 id；树内自创形状在汇流时改掉 | **已定 2026-10-18（ADR-0022）** | 提示词是任务说明不是契约；同一载荷两种形状会在第三棵树再分叉 | 中 |
| D-114 | **`.tsx` 测试纳入门禁**：`vitest.config.ts` include 加 `tests/**/*.test.tsx`，根与 `apps/studio` 的 tsconfig include 同步；组件测试用 `@testing-library/react`（devDependency），`jsx`/DOM lib 不再改 | **已定 2026-10-18（ADR-0022）** | 组件测试要真渲染才能断言交互；不进 include 就等于没门禁 | 低 |
| D-115 | **Studio 允许依赖 `@psb/media`**（`workspace:*`，裸包名），用于导入队列判定图片/视频与体积；`site-runtime` 仍在禁列（F2 不放宽） | **已定 2026-10-18（ADR-0022）** | 类型判定归 `media`，复制一份判定会让 mime 白名单出现第二处权威 | 低 |
| D-116 | **`pnpm studio` 的相对 `--project` 按 `INIT_CWD` 解析，启动前校验项目根**：`serve.mjs` 以调用者目录为基准，`startStudio` 先 `isProjectRoot`，缺 `project.json` 报错退出 2，不建 `.studio/`、不监听 | **已定 2026-10-18（ADR-0022）** | `pnpm --filter` 把 cwd 换成 `apps/studio`；在错位置留下会话文件会把下一次排查带偏 | 中 |
| D-117 | **坏内容文件不让项目总览整体失败，本轮不修**：单个作品 frontmatter 不合法时 state 仍 `internal`（编辑页可打开修正）；改读层与诊断出口单列后续片 | **已定 2026-10-18（ADR-0022）** | 容错要动 `project-io` 读层与诊断出口，塞进汇流会把两棵树的收口拖成半成品 | 中 |
| D-118 | **`.avif` 暂不支持**：导入白名单以 `Asset.mime` 枚举为准，`.avif` 不进；视频只记 `kind: 'video'`，封面/时长留后续片 | **已定 2026-10-18（ADR-0022）** | 数据模型没有 avif 就不能假装支持；先加枚举会把迁移一起拖进来 | 低 |
| D-119 | **新增界面文案先只用 zh**：导入/编辑页不新造第二套文案机制，locale 切换暂不覆盖；i18n 轮统一抽表补双语，规则诊断仍只发 code | **已定 2026-10-18（ADR-0022）** | 两棵树按提示词各写中文，硬抽双语会让本轮收口变文案工程；`§6` 的 code 查表不受影响 | 低 |
| D-120 | **容错读盘单独一条通道**：`skill-cli` 新增 `loadLayersTolerant`（坏条目跳过并记 `SchemaIssue`，不返回失败），`loadLayers` 成为严格薄包装；`check` / `build` / CLI 全走严格版 | **已定 2026-10-18（ADR-0023）** | 容错是界面读路径的策略，塞进 `loadLayers` 会让 `check` 静默漏检 | 中 |
| D-121 | **`/api/state` 新增 `problems: { path, expected }[]`**：坏文件不进 `works` / `pages` 列表、不计入 `counts`；`POST /api/open` 载荷不变 | **已定 2026-10-18（ADR-0023）** | 列表条数与计数必须对齐（`studio-http.md` §3）；`expected` 是提示短句，不构成第二份诊断文案 | 中 |
| D-122 | **坏文件仍可由 `GET /api/content/work/:id` 打开修补**：字段级坏可开、界面标题回退空串；YAML 级不可解析仍按 `schema` 拒 | **已定 2026-10-18（ADR-0023）** | 内容路由本就不按 `WorkSchema` 校验；能修才算「坏了不丢」 | 低 |
| D-123 | **界面文案一份目录、两张同构表，语言在挂载前定一次**：`messages.ts` 出 `zhCNMessages` / `enMessages`，`messages` 是按当前语言的 Proxy；`?lang=en` 或 `site.locales` 在 `bootstrap` 定值 | **已定 2026-10-18（ADR-0024）** | 组件不感知语言，避免每个组件各读一次环境；Proxy 让漏键立即暴露 | 低 |
| D-124 | **缺键回退 zh-CN，dev 下告警；两表键集由单测咬住** | **已定 2026-10-18（ADR-0024）** | 键集漂移是双语表最常见的腐化方式，靠类型与单测一起挡 | 低 |
| D-125 | **作品编辑页保留自己的双表；`errorKindLabels` 跟随当前语言** | **已定 2026-10-18（ADR-0024）** | 编辑页文案面独立、体量大，硬并进全局表会让一处改动牵动全站 | 低 |
| D-126 | **派生图在导入时生成、落 `assets/public/<sha256>/`，不写进 `assets.json`**：`apply` 复制原件后当场渲染派生图，构建侧 `loadAssetFiles` 读盘装配 `assets[].files`（D-094 的读盘口径落地），`AssetSchema` 零改动 | **已定 2026-10-19（ADR-0025）** | 目录可重建（`project-layout.md` §5），派生失败不脏输入侧；旁路元数据只会多一处会过期的真相 | 低 |
| D-127 | **派生失败按 `env/io-error` 上报，HTTP 层回 200 + `errorKind: env`；已落地原件保留**：`renderVariants` 抛错整批失败，`assets.json` 只在全部成功后整份重写；半成派生文件留在可重建的 `assets/public/` | **已定 2026-10-19（ADR-0025）** | 业务失败统一 200（`studio-http.md` §3）；内容寻址原件重名幂等，不回滚也不脏 | 中 |
| D-128 | **S5 接线依赖 D-099 的同一路径口径**：清单 `files[].path` 仍是产物路径 `assets/<sha12>-<w>.<format>`、与 HTML 引用同源；项目内路径只在 `loadAssetFiles` ↔ `copyAssets` 之间出现，`copyAssets` 按 assetId+宽度+格式回查源 | **已定 2026-10-19（ADR-0025）** | 两个目录的映射只在 `artifactPathOf` 一处发生；曾按「清单暴露项目内路径」出断言，与冻结契约冲突后修断言、不改产品口径 | 低 |
| D-129 | **素材库只读**：列表走 `/api/state` 的 `assets` 投影，详情与 usage 走 `GET /api/content/asset/:id`；不改 `assets.json`、不建作品，写盘面留给导入与组照链路。素材标题落 `Asset.title`（原件按内容寻址改名后唯一可溯源字段） | **已定 2026-10-19（ADR-0026）** | 素材库回答「图在哪、被谁用」，读路径独立成页才不会和导入队列、作品编辑互相牵动 | 低 |
| D-130 | **组照成员顺序 = `members` 数组顺序**：勾选顺序即成员顺序，上移/下移只做相邻交换，保存按顶层字段整条替换；移出封面成员时 `coverAssetId` 归 `null`（跟随首张），界面不发 cover ∉ members 的补丁 | **已定 2026-10-19（ADR-0026）** | 顺序语义只留数组下标一处权威；「跟随首张」给无封面组照一个不需要额外字段的默认 | 低 |
| D-131 | **合集删除不级联**：只删 `collections.json` 一条，`workIds` 与页面引用不动；有子合集给 `precondition / has-children` 并回 `children`；换父的越界只做界面拦截（服务端校验见 D-136） | **已定 2026-10-19（ADR-0026）** | 本地单用户工具里级联删除是高破坏低收益；失效引用由 `work.missing` / `collection.*` 检查兜住 | 低 |
| D-132 | **页面编辑只动 `title` / `intro` / `inNavigation` / `withdrawn` 四键**：`intro` 整对象替换但保留读盘时的其它语言键，撤下只改 `withdrawn` 不删文件；正文 `body` 特权当时不开放（D-136 放开） | **已定 2026-10-19（ADR-0026）** | 契约没允许的字段不碰；正文是否开放是要改冻结契约的独立决定 | 低 |
| D-133 | **`CollectionSummary` 增 `workIds`**：先按 `studio-http.md` §5「先改本文再实现」补契约一行，再实现树页成员展示；`docs/specs/*.md` 冻结集未动 | **已定 2026-10-19（ADR-0026）** | 按契约文档自身流程补形状，不在界面私造第二种；本 ADR 即该增补的追认记录 | 低 |
| D-134 | **删除失败信封的 `paths` / `children` 放顶层，`skill-cli` 的 `Failure` 类型不扩**：服务端用本地 `BlockedDeleteFailure` 扩展，界面以 `ApiFailure.paths` / `children` 镜像 | **已定 2026-10-19（ADR-0026）** | 契约已明文要求回这两个字段；跨包类型统一待真有第三方消费方时再议 | 低 |
| D-135 | **界面组件测试沿用纯视图 `renderToStaticMarkup`，不引入 DOM 测试渲染器**：`@testing-library/react` 与 jsdom 都不在依赖白名单；数据链路在 mock `StudioClient` 上断，输入/点击交互归 e2e（D-112） | **已定 2026-10-19（ADR-0026）** | 测试基建是依赖白名单内的事，缺了就按既有惯例补覆盖，不破例加依赖 | 低 |
| D-136 | **Wave 4 八项拍板落地**：① page 补丁开放 `body` 键（与 work 同款特权）；② collection 换父加服务端校验（`invalid-parent` / `parent-cycle`）；③ 新增 `GET /api/library` 聚合路由（素材带 usage、组照带 memberCount，`?kind=` / `?q=` 服务端过滤）；④ `PageSummary` 增 `intro` 投影；precondition `reason` 八 token 词表固化进 ADR-0026 §3 | **已定 2026-10-19（ADR-0026 §3 拍板）** | 四项都动契约或既有行为面，用一条编号记「拍板 → 落地」；先改契约再实现，避免漂移 | 中 |
| D-137 | **publish 与 build 共用同一条流水线**：`build.ts` 的 compose → render → staging → 落盘抽到 `commands/build-shared.ts`，publish 不走 `.preview/`、staging 恒 rename 到 `dist/<locale>/`；`publish-record.json` 经 `writeLocale` 的 `extraFiles` 与产物同一次 rename 落地；两步 rename 加有界重试（EPERM/EBUSY/EACCES，50ms×5），`.trash` 同名先让路 | **已定 2026-10-19（ADR-0027）** | 发布语义复用构建的全部物理过程，分叉实现等于第二份权威；同毫秒两次发布时 trash 同名是确定性 EPERM，实测第三次发布必挂 | 中 |
| D-138 | **清单核对 = 锁内重读工作区的四类文件型指纹**：内容/项目/模板/素材四个 scope 用 `scopeDigest` 重算，与刚构建的 manifest 逐一比对，漂移即 `precondition` / `manifest-mismatch` / 退出 2；`renderer` 无文件列表不核对 | **已定 2026-10-19（ADR-0027）** | 核对点放在写盘前最后一刻，才能「脚下变了就整批不写」；renderer 是纯函数，拉进核对只会把恒等式写成检查 | 低 |
| D-139 | **`--exclude` 本轮只逐件留档，不摘除产物**：做存在性校验、`blocking[].decision: 'exclude'`、进 `excluded[]`；被排除实体仍渲染进产物，`code` 留空串不私编 | **已定 2026-10-19（ADR-0027）** | §5.4 的字面要求是留档；摘除要 compose 开排除通道并影响引用闭包与 C3 口径，是独立的一步 | 中 |
| D-140 | **Studio 发布面同进程调 `runPublish(noCommit: true)`**：任务槽单并发（发布中再发 `precondition` / `publish-in-progress`，构建中发 `locked`），发布不发 `preview.ready`；发布路由不收参数（body 可省略） | **已定 2026-10-19（ADR-0027）** | 服务层不实现业务规则；发布不动 `.preview/`，发 `preview.ready` 会让界面白刷 iframe；任务书写的 `allowPartial` 在冻结契约里没有对应物 | 中 |
| D-141 | **模板换版判定归 `templates` 包**：`POST /api/template` 调 `checkSwapCompatibility`（经 skill-cli 转口），`used` 由页面 kind + 模块类型汇总；锁内重读、`ProjectSchema` 校验、原子写 `site.preset` 单字段；换成自己是幂等 no-op；不自动构建 | **已定 2026-10-19（ADR-0027）** | 三条兼容规则只有一份实现，Studio 只做加载/汇总/变信封；不自动构建与 C-10「保存 ≠ 检查 ≠ 上线」同源 | 低 |
| D-142 | **页面模块编排只动数组顺序与成员**：上移/下移/删除（删除过 `ConfirmDialog`），实现持 frontmatter 原对象引用，保存补丁发 `modules` 整数组；不做模块字段编辑、不做新增、不动 gallery 取材选择器 | **已定 2026-10-19（ADR-0027）** | 范围裁剪是任务书原话；原对象引用让「不改内部字段」成为结构保证而非纪律约定 | 低 |
| D-143 | **e2e 定为 10 条、单 worker 顺序共享同一夹具**：状态累积（发布 → 换版 → 改页面 → 导入）是有意设计，计数类断言排在前；端口 4319/4320；顺手修「建组照后 state 未刷新落错编辑器」 | **已定 2026-10-19（ADR-0027）** | Playwright 单文件本就顺序执行，把顺序写进契约比假装用例独立更诚实；共享夹具省去 10 次准备成本 | 低 |
| D-144 | **阶段 3 的壳落在 `apps/desktop`（`@psb/desktop`，不发布）**：只做 Electron 主进程、preload、窗口与生命周期，不 import 任何 `packages/*`；`electron@44.9.0` 为该 app 的 devDependency，根脚本 `pnpm desktop` 转发 | **已定 2026-10-19（ADR-0028）** | 壳越薄，内核与 Studio 的测试越快；Electron 隔离在不发布的 app 里，包边界不加例外 | 低 |
| D-145 | **壳以子进程拉起「API + 界面」两棵树，端口由内核/系统选**：API 用 `process.execPath` + `ELECTRON_RUN_AS_NODE=1` 只传 `--project`；界面用 `ComSpec` 包 `pnpm --filter @psb/studio dev` 并注入 `PSB_STUDIO_UI_PORT`；先 API 后界面；轮询 `.studio/session.json` 且 `pid` 匹配才认；15s 超时；退出杀两棵进程树；单实例锁（执行记录见 ADR-0028 §4.2） | **已定 2026-10-19（ADR-0028）** | 服务端已有 `startStudio` 与完整契约，壳再实现一遍就是第二份权威；子进程隔离让服务崩溃不等于应用崩溃；界面必须晚于 API 起，否则 Vite 反代读到旧端口 | 中 |
| D-146 | **项目根用原生目录选择器 + 最近项目**：`dialog.showOpenDialog` → 校验 `project.json`（服务端再验一次为准）→ 起服务；最近 5 个存 `userData/recent-projects.json`，命令行 `--project` 优先 | **已定 2026-10-19（ADR-0028）** | 普通用户入口只有壳，必须把「这不是项目」在起服务之前说清楚（D-116 上移一层） | 低 |
| D-147 | **令牌经 preload 同步交接**：主进程 `psb:session:sync` 回 `{root,port,token}`，preload `sendSync` 取一次；`bootstrap` 在建界面前写 `sessionStorage`；令牌不进 URL/日志 | **已定 2026-10-19（ADR-0028）** | 一次同步 IPC 换「界面挂载前令牌就位」，避免首屏 401 竞态；浏览器与 e2e 路径不变 | 低 |
| D-148 | **拖拽与 reveal 只转交绝对路径**：`webUtils.getPathForFile`；拖入文件夹 → 项目根则打开、否则作导入目录交给 `/api/import/scan`；`shell.showItemInFolder` 限项目根内 | **已定 2026-10-19（ADR-0028）** | 浏览器拿不到路径，这正是壳的价值；读图/解码/复制仍归 `media` / `project-io` | 低 |
| D-149 | **IPC 固定具名通道，禁止通用透传**：`getSession`（`psb:session:sync`）、`pickProject`、`openProject`、`revealInFolder`、`getPathForFile`、`importPaths` 六个；不暴露 `ipcMain`（执行记录见 ADR-0028 §4.4） | **已定 2026-10-19（ADR-0028）** | 通用 `invoke` 等于把主进程能力全量开放；具名通道够 v0 且可逐个审阅；拖拽链多出的两个都由 preload 白名单收口 | 低 |
| D-150 | **窗口安全基线**：`contextIsolation`/`sandbox` 开、`nodeIntegration` 关、开窗一律 deny、`will-navigate` 只允同源 | **已定 2026-10-19（ADR-0028）** | 页面渲染本地项目内容，不能当可信页面；偏离默认必须有单独理由 | 中 |
| D-151 | **v0 不打包、不签名、不自动更新、无托盘/多窗口**：交付是 `pnpm desktop` 与 `apps/desktop` 目录 | **已定 2026-10-19（ADR-0028）** | 分发成本不是产品能力；IPC 与生命周期还可能变，先打包会让签名与更新一起返工 | 低 |
| D-152 | **壳的测试边界**：纯函数进 `tests/unit/studio/desktop/*`（23 条，不起 Electron）；`_electron` e2e 不进 `pnpm test:e2e`（Windows 二进制 + CI 无显示会造假红）；`pnpm --filter @psb/desktop smoke` 只带三重隔离手工/本机跑并记日志 | **已定 2026-10-19（ADR-0028）** | 门禁要能在任何机器上稳定跑；Electron 进程级验证等壳稳定后单开 `test:desktop` | 低 |
| D-153 | **生产界面由内核同源提供**：`startStudio` 增可选 `--ui-dir`，有值时非 `/api/*` 的 GET/HEAD 走静态文件并回退 `index.html`；URL 解码后拒 `.`/`..`/盘符/反斜杠，`realpath` 复核必须落在 `uiDir` 内 | **已定 2026-10-20（ADR-0029）** | 安装包不能带 Vite；另起静态服务器会多一个端口与一套跨源令牌处理 | 低 |
| D-154 | **生产内核打单文件**：esbuild（`@psb/source` 条件、external `sharp`/`@img/*`、ESM `createRequire` 垫片）产出 `apps/desktop/dist/kernel/server.mjs`；入口在 `apps/studio/scripts/kernel-entry.mjs`；sharp 等原生件复制到 `kernel/node_modules` 并随 `extraResources` 分发 | **已定 2026-10-20（ADR-0029）** | 安装包不能带 TS 源码与 Vite；入口放 desktop 会触发跨 workspace 相对 import 门禁 | 中 |
| D-155 | **electron-builder 26.15.3 打 Windows 包**：只进根 `devDependencies`，桌面 `dependencies` 保持空；`asar + extraResources`（kernel / ui / templates）；目标 NSIS + portable x64；图标由零依赖脚本生成 | **已定 2026-10-20（ADR-0029）** | 手写 asar/NSIS 出错面更大；内核与原生件放 asar 外避免 `ERR_DLOPEN_FAILED` | 中 |
| D-156 | **启动按 `app.isPackaged` 分支**：生产只起内核（`resources/kernel/server.mjs` + `--ui-dir`）并加载其地址，不再 spawn pnpm；壳负责开窗前 `/api/open`；预览 iframe 的 `x-psb-token` 只对 `/api/preview/*` 注入；`REPO_ROOT` 只服务开发路径 | **已定 2026-10-20（ADR-0029）** | 分支点收在「怎么起服务」一处，窗口与 IPC 不复制 | 中 |
| D-157 | **本轮不签名、不自动更新**：产物为 `NotSigned`，SmartScreen 拦截是可接受交付；打包冒烟 `smoke:packaged` 独立于 `pnpm check`，以装出来的 exe 为准 | **已定 2026-10-20（ADR-0029）** | 签名与更新是分发成本；Electron 进 `check` 会在无显示环境假红 | 中 |
| D-158 | **壳的 Electron e2e 独立成套**：`tests/e2e/desktop-shell.spec.ts` + `playwright.desktop.config.ts` + `pnpm test:desktop`，覆盖起窗/项目/真实拖拽/reveal/单实例/托盘通知；不并入 `test:e2e` 默认集、不进 `pnpm check`。**本轮不接入 CI**；`docs/dev/testing.md`（冻结）TS-Q05 的目标仍是 PR 冒烟在 Windows runner 跑，接入 CI 需另开 ADR 改该契约，本轮不擅自改 | **已定 2026-10-20（Wave 8 / S2）** | Windows 二进制与无显示环境会让 Linux CI 假红；壳交互只能在真实 Electron 里验证，独立入口既跑得到又不拖累默认门禁；CI 接入方式留待 ADR | 低 |
| D-159 | **托盘与关窗收口**：托盘可用时 close 只 hide，真正退出只经托盘「退出」/`before-quit`；第二实例唤回窗口；SSE `task.done` 成功且窗口不可见时发系统通知、点击聚焦；托盘/通知失败降级为日志，不阻断主流程 | **已定 2026-10-20（Wave 8 / S3）** | 最小可用且不新增依赖；失败时退回「关窗即退出」，避免窗口藏进无法唤回的状态 | 中 |
| D-160 | **安装器验收口径**：NSIS per-user 静默安装/卸载以最终产物实测为准；安装目录、开始菜单/桌面快捷方式与 HKCU 卸载键必须清干净；用户数据与项目目录不删（本片不开删除选项）；宿主锁住旧输出时构建到 `release/pkg-<n>`，`smoke:packaged` 用 `PSB_SMOKE_DIR` 指向实际产物 | **已定 2026-10-20（Wave 8 / S1、S5）** | 安装器副作用只能实测；用户项目是正式历史，卸载不能替用户删；宿主文件锁是工具链问题，但产物仍必须可验证 | 中 |
| D-161 | **签名与自动更新仍不实现**：最终产物 `NotSigned`；`ADR-0030` 保持 draft，不引 `electron-updater`；证书类型/预算/主体/私钥载体/发布渠道/版本策略未拍板前不改变构建链 | **已定 2026-10-20（Wave 8 / S4、S5）** | 签名与更新是分发成本与供应链入口；输入未定时实现会把版本号、证书与更新通道一起返工 | 中 |
| D-162 | **`--exclude` 在 compose 引用闭包之前真正摘除**：`ComposeInput` 增可选 `exclude.pageIds/workIds`，被排除页不进 HTML / manifest / 导航 / 地址，被排除作品从 `follow`/`fixed`/目录计数中过滤、只属于它的素材不进 dist；`fixed` 里的被排除作品静默过滤；首页排除走 `usage`/2，未排除页的 catalog 指向被排除页走 `precondition`/2 并复用 `page.catalog_target_missing`；`publish-record.json` 七字段形状不变 | **已定 2026-10-20（ADR-0031 / Wave 9 / S1）** | 排除必须先于闭包，否则「先删实体」会把用户决定误报成内容缺件；悬空目录目标是可见死链，静默保留比拒绝发布更难发现 | 中 |
| D-163 | **项目模板清单与复制内置分离**：`templates/<id>/` 为可选目录（进 Git，`init` 不建）；`listTemplates` 合并内置与项目模板、同 id 项目优先、无效目录跳过；`GET /api/templates` 列出全部有效项目模板，新增 `POST /api/templates/duplicate` 只从内置复制，取 `.lock`、临时目录 + `loadTemplate` 校验 + 原子 rename，目标已存在于项目则拒绝，允许同名覆盖内置并回 `shadowsBuiltin` | **已定 2026-10-20（ADR-0031 / Wave 9 / S2）** | 模板是随项目搬迁的数据；复制只留「内置 → 项目」一条可验证路径，避免任意文件系统导入成为安全口子 | 中 |
| D-164 | **页面模块字段编辑只改已有模块**：`section` 改 title / 本地化 intro / source，`gallery` 改 title / source（无 intro，以 `data-model.md` §6.3 为准），`catalog` 条目可增删移动并改 title / intro / imageAssetId / target / showCount；section 目标序号只列本页 section 的模块下标，编排换位 / 删除按位置重映射，指向被删章节的失效值禁用保存并提示重选；保存把完整 `modules` 作为 page 顶层字段走既有 `POST /api/save`，失败照旧回 `schema` + `issues[]` 且不写盘 | **已定 2026-10-20（ADR-0031 / Wave 9 / S3、S5）** | 模块字段编辑复用页面保存通道，另开模块补丁协议会出现第二份权威；本页章节序号是编辑器上下文，磁盘只表达整数 | 中 |
| D-165 | **Wave 9 边界与验证**：不新增诊断 code / e2e 条目、不碰桌面壳与签名更新；树内三门禁——`pnpm check` S1 1182 + S2 1197 + S3 1219 通过（各 +1 跳过）、`docs:check` 8 条、`test:e2e` 10 passed（9.9s，4319/4320）；分支 6 提交已 `--no-ff` 汇入 `main`（`e89e59a`），主会话再补 `ea4730d`；汇流后复验 `pnpm check` 1223 通过 + 1 跳过、`test:e2e` 10 passed（10.3s） | **已定 2026-10-20（ADR-0031 / Wave 9 / S5 汇流）** | 阶段 2 深度缺口到此收口；汇流复验与合并由主会话按 Round 34 口径执行 | 低 |
| D-166 | **构建完成通知走协议激活唤回**：Windows 通知中心里 Electron `Notification` 的 `click` 不触发（electron#49002，维护者确认自 Electron 15 起如此），toast 改用自定义 `toastXml`——`launch="psb-studio://build-done"` + `activationType="protocol"`，点击经 shell 转成第二次启动，由既有单实例锁转发回运行中的壳（`handleSecondInstance` → `showMainWindow`）；协议由壳启动时 `setAsDefaultProtocolClient('psb-studio')` 注册，`PSB_DESKTOP_USER_DATA` 隔离（测试/冒烟）模式跳过注册避免自动化写 HKCU；macOS 与 Windows 弹出期点击仍走 `click` 回调，两条路径收敛到同一前台动作 | **已定 2026-10-20（Round 37）** | 构建耗时长，用户实际点到的几乎都是通知中心条目；应用层 click 事件在通知中心不可靠，唤回必须落在 shell 激活层 | 中 |
| D-167 | **Skill 命令面 5 → 15**：5 业务 + 8 结构写 + 2 读，零文本参数；三条判据（语义 / 来源 / 存档）；文字仍走改文件 + `psb check --level save`；`psb content edit` 与 `psb module` 的拒绝中，骨架面与编排面改由结构命令承担 | **已定 2026-10-20（ADR-0032）** | 结构写要过不变量校验（成员、封面、父子环、导航槽），手改 JSON 会坏；文字没有结构化输入，命令化只会变成第二编辑器 | 高 |
| D-168 | **`psb init` 默认写 `.agents/` 16 份说明书与 `AGENTS.md` 转发行**（`--no-skill` 关闭），`.agents/` 进 Git；二次 init 除 `.agents/` 外零字节变化，`.agents/` 内按 sha256 摘要决定是否更新；另写用户级五家与 `~/.agents` 兜底 | **已定 2026-10-20（ADR-0033）** | 目标用户不会自己配 skill 目录；说明书跟项目走才能换机可用；改过的文件是用户资产，升级不能覆盖 | 中 |
| D-169 | **`session end` 在删锁前兜底提交一笔**（无变更不提交），提交失败保留锁并报错；end 仍只由人执行，Agent 被明令禁止 | **已定 2026-10-20（ADR-0034）** | 项目文件与 Git 是唯一正式历史，忘了保存等于没发生；提交失败时装成功会让人继续在不确定状态上改 | 中 |
| D-170 | **模板是可改的项目文件**：改外观直接改 `templates/<id>/`，不碰 ui-tokens；`init` 不写 `templates/`，任何命令都不覆盖已存在模板；说明书与模板升级只覆盖与出厂摘要一致的文件，改过的保留并提示 | **已定 2026-10-20（ADR-0035）** | template-contract §3.3 本就有「用户优先、整目录覆盖」，缺的是 AI 改哪里与升级不覆盖的明文 | 中 |
| D-172 | **Skill 命令面 5 → 18**：既有 5 条业务命令语义不改 + 13 条新命令——`content list` / `content show`（2 读）、`content work create\|delete`、`content collection create\|delete`、`link set --work\|--collection\|--nav\|--page`（8 结构写）、`content hide` / `content restore`（撤下/取回）、`export`（打包，不联网、不产生「已上线」）；铁律 = 参数零文本（无 `--title/--text/--description/--name`，会印在站上的字只能改文件）；参数错 errorKind + 退出码 2、引用断链用既有码 + 退出码 1；逐条参数 / 信封 / 退出码以 ADR-0037 §2.3 为唯一权威，实现轮并入 `skill-commands.md` §5 | **已定 2026-10-20（ADR-0037）** | 承 D-167；撤下 / 取回 / 打包定名后命令面封口；导航槽冲突因冻结退出码表无对应 code，按 `precondition` + `nav-slot-occupied` 落退出码 2（任务书原写 1，待站长复核） | 中 |
| D-173 | **删除语义与回收区**：项目根 `.trash/`（原相对路径结构 + 顶层 `manifest.json`；collection 以单实体快照落盘）；不进 Git（`init` 写 `.gitignore`，存量项目幂等补行）、CLI 永不自动清理、永久清空只在界面由人点；删除提交标题带被删标题（程序从文件读出，不是参数）；旧链接落点：作品 / 合集回原归属（组照 / 父合集）、页面保留「此页已撤下」说明页，回收区缺失退化为无去向说明页；界面必须写明「回收区仅在本机项目文件夹完整时有效」 | **已定 2026-10-20（ADR-0038）** | 「删错了还能救」是第一优先；回收区跟本机文件夹走（不进 Git）是接受的代价，界面明说即可 | 中 |
| D-174 | **交卷清单由提交时对着真实改动算**：`session end` 兜底提交的正文由程序对 `git diff --name-status HEAD` + 未跟踪新文件分类计算（实体级 + 名称读自文件），subject `psb session end: <n> 项改动`；不新增任何让 AI 自报清单的参数；无改动不提交、提交失败保留锁 | **已定 2026-10-20（ADR-0039）** | 清单由系统算不由 AI 报，交卷才可信（承 D-169 / ADR-0034） | 低 |
| D-175 | **ADR-0032 的 15 条口径被 ADR-0037 承接**：D-167 的条数与「待定增量」由 18 条定名版取代；ADR-0032 的三条判据（语义 / 来源 / 存档）、拒绝处置与落地纪律继续有效 | **已定 2026-10-20（ADR-0037 §1）** | 一个口径一个权威，承接关系必须可追溯 | 低 |
| D-176 | **页面撤下保留说明页**：`withdrawn: true` 的页面地址保留、产物保留 `kind:'withdrawn'` 说明页（build-output §9 既有机制，无去向按钮），与 ADR-0038 的删除语义对齐——撤下（文件在、`content restore` 翻回）与删除（进回收区、人工取回）是两条路 | **已定 2026-10-20（ADR-0038 §2.6 / ADR-0026 追记）** | D-132 的撤下口径不变；删除的可恢复性不靠撤下机制承担 | 低 |
| D-177 | **说明书版本清单路径唯一**：出厂摘要唯一真源为 `.agents/_shared/version.json`，仓库（`skills:gen` 产出）与用户项目（`init` 落盘）同一口径；夜间批次 2 按施工令多写的 `.agents/skills/_shared/version.json` 删除，`gen-skills.mjs` / `skills:check` / `init` 全部对齐唯一路径；`link set --nav` 槽位冲突退出码经站长拍板维持 2（ADR-0037 §2.4 口径不变） | **已定 2026-10-21（ADR-0040）** | 同一件事只有一处权威；两份逐字节一致的清单在首次重算时必然分叉，升级比对读哪份会成悬案 | 低 |
| D-178 | **撤下落点页**：删除页面（实体进项目根 `.trash/`）的保留地址与撤下作品的详情地址，在构建产物中都落 `kind: 'withdrawn'` 的「此页已撤下」说明页——`withdrawn` 产物不再以「实体存在于 `content/`」为前提（`build-output.md` §9 授权修订，ADR-0041 §2.1）；落点数据来自 `.trash/manifest.json`（编排层读出传入 compose），回收区缺失/损坏按 ADR-0038 §2.4 退化：不生成、不报错 | **已定 2026-10-21（ADR-0041）** | C7 静态导出无服务器可配 410，地址保留却不落点就是 404；删除作品/合集的「回原归属」落点仍待产品定夺（ADR-0041 §4） | 低 |
| D-179 | **作品/合集撤下字段**：`Work` 与 `Collection` 各增 `withdrawn: boolean`（schema `.default(false)`，镜像 `Page.withdrawn`）——站点不出现、文件保留、地址保留；撤下作品详情地址落 D-178 的说明页，取材展开静默过滤（同 D-162 排除口径，不产诊断），撤下合集的 `follow` 不再展开其成员、子合集不受牵连（`data-model.md` §5 / §6.1 授权修订，ADR-0041 §2.2） | **已定 2026-10-21（ADR-0041）** | ADR-0037 ⑪「同款语义」需要持久落点；12 条不变量不触碰，既有项目零迁移；CLI `content hide/restore` 的作品/合集分支接线待后续批 | 低 |
| D-180 | **Studio 删除接回收区**：界面删除端点（`/api/content/work/:id/delete`、`/api/content/collection/:id/delete`）改调 `project-io` 的回收区写路径（`moveWorkToTrash` / `moveCollectionToTrash`），与 CLI 同一条写路径、不另造第二份删除语义；成功载荷带回 `trashPath` 与 `detached` 牵连清单，被拦复用既有 precondition 形状（`paths` / `children`，不新增诊断 code）；合集新增「被页面 `follow` 引用即拒绝」拦截（ADR-0037 §2.3 ⑥）；锁语义不变（一次删除一把 `.lock`）；界面删除确认文案写明「回收区仅在本机项目文件夹完整时有效」（ADR-0038 §2.5 硬要求，ADR-0041 §2.3） | **已定 2026-10-21（ADR-0041 §2.3，实现批次 C）** | 三条删除入口（CLI、界面、文件管理器）里界面曾是唯一硬删，误删即真丢；`studio-http.md` §3 的成功载荷以「`{ id }` 加机器字段」扩充、页面删除路由仍不存在（写路径 `movePageToTrash` 已就绪，开路由须先改 studio-http.md §5 规则） | 低 |
| D-181 | **project-layout.md 的 .trash/ 目录定义补授**：提交 `d71a725` 给冻结契约 `docs/specs/project-layout.md` 落盘的两行 `.trash/` 定义（§2 目录树行、职责表行）由 ADR-0042 正式补授——站长施工令 §3 批次 3 明文要求「docs/specs/project-layout.md 补 .trash/ 目录定义」，视为站长授权，本文补录 ADR 形式；此后该文件以含 `.trash/` 的版本为准，ADR-0038 §3-1 的「后续授权点」全部收口（`build-output.md` §9 半边已由 ADR-0041 §2.1 / D-178 补授）（ADR-0042 §2.1） | **已定 2026-10-21（ADR-0042）** | 冻结契约「改动必过 ADR」的授权链要自洽：修订有站长层面的明文依据、已验收落盘，缺的只是 ADR 这一环；无代码影响，`project-layout.md` 无需进一步修订 | 低 |
| D-182 | **Studio 页面删除路由（契约先行）**：`studio-http.md` §3 增 `POST /api/content/page/:id/delete`（按该文 §5 规则先改本文再写实现，ADR-0043 作授权载体）——删除 = 把 `content/pages/<id>.md` 移入项目根 `.trash/`，走 `project-io` 的 `movePageToTrash`，与 CLI 及既有两条 delete 同一写路径；指向该页的导航条目同步移除（I-10），牵连清单（导航槽位、子页）记入 `detached`，`project.addresses` 保留（ADR-0038 §2.4）；没有「被引用先拒绝」前置（catalog 失效目标交既有检查在下次 `check` 报告）；成功载荷 `{ id, trashPath, detached }`，失败复用既有 precondition 信封形状（业务失败 HTTP 200 + `errorKind`），零新增诊断 code；界面补删除入口与两段式确认文案，写明「回收区仅在本机项目文件夹完整时有效」（ADR-0038 §2.5）；实现归本轮后续批（本轮开工） | **已定 2026-10-21（ADR-0043，站长第二批拍板）** | Studio 曾无页面删除端点与入口（D-180 只覆盖作品/合集两条），`movePageToTrash` 与产物落点（D-178）已就位，缺的只是路由与入口这一层；对齐后三条删除入口（CLI、界面、文件管理器）语义一致 | 低 |
| D-183 | **首页禁止删除与删除载荷契约收编**：①`studio-http.md` §3 第 44/47 行（work / collection 两条 delete）成功载荷从 `{ id }` 收编为 `{ id, trashPath, detached }`，与 D-180 已落地实现一致（纯契约对齐，实现与既有测试零改动，ADR-0043 §2.4「本授权不含」挂账就此关闭）；②首页（`kind: 'home'`）禁止删除——路由层拒绝（`POST /api/content/page/:id/delete` 目标页为 `kind: 'home'` 给 `precondition` / `home-protected`，复用既有 precondition 信封形状与 kebab 风格 reason 命名，新 token `home-protected` 由 ADR-0044 登记、词表回填归后续批，零新增诊断 code）+ 界面拦截（首页行不提供删除入口（隐藏或置灰）并保留兜底拦截）；ADR-0043 §4 未决就此关闭（ADR-0044 §2.2） | **已定 2026-10-21（ADR-0044，站长第三批拍板）** | 首页是站点入口，误删让全站导航失去落点，靠回收区人工取回兜底不合算；双层拦截里路由层是权威、界面层是引导，代价一行级别；契约描述落后于实现即制造分叉（红线 2） | 低 |
| D-184 | **checks.md 状态句勘误补授**：提交 `d0cefec` 给冻结契约 `docs/specs/checks.md` 落盘的第 17 行状态句勘误（「自称草案、未冻结」句换为「本文结论已冻结；文中『草案』字样为历史遗留，以 frontmatter status 为准」，规则结论一字未动）由 ADR-0045 正式补授——站长施工令批次 1 明文要求勘误三处「自称草案」，视为站长授权，本文补录 ADR 形式；对照：`skill-commands.md:22` 同句勘误在 ADR-0037 对该文件正文的修订授权范围内、`testing.md:320` 同句勘误经核为 frozen 文档（frontmatter `status: frozen`，非活文档）上的同型缺口，不在本条拍板点名范围、留待站长另行补授（ADR-0045 §2.1 / §4） | **已定 2026-10-21（ADR-0045，站长第四批拍板）** | 冻结契约「改动必过 ADR」的授权链要自洽：勘误有站长施工令的明文依据、已验收落盘，缺的只是 ADR 这一环（ADR-0042 同型先例）；无代码影响，`checks.md` 无需进一步修订；此后冻结文档改动一律先 ADR 后改 | 低 |
| D-185 | **testing.md 状态句勘误补授**：提交 `d0cefec` 给冻结契约 `docs/dev/testing.md` 落盘的第 320 行状态句勘误（「本文从 `draft` 转 `frozen` 需同时满足：」换为「本文结论已冻结；文中『草案』字样为历史遗留，以 frontmatter status 为准。下列转冻结条件保留为达成记录：」，测试分层与结论一字未动）由 ADR-0046 正式补授——该文件 frontmatter 第 4 行 `status: frozen`、勘误落盘时误认活文档而未开 ADR，ADR-0045 §2.1 对照 3 与 §4 已如实登记未决；站长 2026-10-21 拍板「授权链彻底闭环」，本文补录 ADR 形式并承接该未决项。至此冻结文档改动逐文件有 ADR 背书：`skill-commands.md` ← ADR-0037、`data-model.md` 与 `build-output.md` ← ADR-0041、`project-layout.md` ← ADR-0042、`checks.md` ← ADR-0045、`testing.md` ← ADR-0046（ADR-0046 §2.1） | **已定 2026-10-21（ADR-0046）** | 同 D-181 / D-184：授权在站长层一直存在（施工令批次 1 逐一列名三处勘误），缺的只是 ADR 形式这一环；无代码影响，`testing.md` 无需进一步修订；复核口径——日后凡改冻结文档，先开 ADR 再动笔 | 低 |
| D-186 | **Studio 视觉回归层（B1 前置 P1）**：冻结的 `testing.md` TS-Q03 从「首版不做像素比对」改为「Studio 工作台自 B1 起引入独立视觉回归层」——Playwright `toHaveScreenshot`、`playwright.visual.config.ts`（`testDir: tests/visual`）、根命令 `pnpm test:visual`、API/UI 端口 4321/4322、只在 Windows 生成与比对基线、`maxDiffPixelRatio: 0.002`、夹具复制 `typical` 到 `tests/.tmp/visual-studio` 且遮罩预览 iframe；不进 `pnpm check`，CI 在 S0 新增 `windows-latest` 独立 `visual` job 并先非阻塞跑通（连续三次 `main` 全绿后再议阻塞）；基线是验收资产、不能替代语义断言。同步修订 `testing.md` §2 原则 4 / 新增 §4.7 / §13 TS-Q03 与 frontmatter `updated`（ADR-0047 §2.2） | **已定 2026-10-21（ADR-0047，站长 B1 前置拍板）** | B1 的验收对象从内核数据正确变为工作台界面长期可维护，7 个切片 × 3 种宽度 × 多状态靠人工比图不可复核；独立层与独立命令把像素漂移隔离在 `pnpm check` 的 180s 预算之外，也不把「看起来对」写进 e2e | 低 |
| D-187 | **`prevManifest` 接线使 `moved-alias` 旧地址页生效（G-9 修复）**：`skill-cli` 构建链（`build` / `build --preview` / `publish` 共用的 `planLocale`）新增可选参数 `prevLocaleDir`，构建前读上一版该语言产物 `dist/<locale>/site-manifest.json`（preview 读 `dist/.preview/<locale>/`，publish 读正式目录）传给 `composeSite` 的 `prevManifest`，使 build-output.md §9 / ADR-0016 D-069 承诺的「改地址后旧 slug 落 `moved-alias` 页」在构建链上成立；文件缺失 / JSON 损坏 / 形状不对一律退化不传、不生成、不报错（清单是缓存不是真相，与 `readIndex` / `readTrashManifest` 同口径）。**契约语义零改动**（`build-output.md` §9 等冻结文档一字不动），compose / core-schema / site-runtime 源码零改动，零新增依赖与诊断 code；测试补 `tests/unit/skill-cli/build.test.ts` 四条（别名落盘 / 无清单退化 / 坏清单退化 / preview 不从正式清单结转）（ADR-0048 §2） | **已定 2026-10-24（ADR-0048，站长拍板，B2 工作树 R1 修复片）** | 契约本就如此（M06-R05 旧地址不跳转、改地址不丢旧链），缺口纯粹是唯一调用方漏传实参、`?.` 静默吞掉使分支成死代码（B2 S4/S5 三轮实测复现：改地址重建后旧地址 404、manifest 零 `moved-alias`）；候选里改冻结契约推翻已拍板产品行为、compose 内读盘破坏「compose 纯函数不读盘」边界，均否；调用方接线与回收区清单注入完全同构，一处读盘 + 传参风险最小，并授权越过 B2 任务书 §1.4「`skill-cli` 任何改动」不动条（独立拍板的例外，非模板工作夹带） | 低 |
| D-188 | **测试端口段按工作树错开**：冻结的 `testing.md` §4.7 端口条款由「固定 4321/4322」增补为分层规则——主检出（含 CI 克隆与任何非链接克隆）保持 e2e 4319/4320、视觉 4321/4322、预设台账 4326-4333 原值不变；链接工作树（`git worktree`）三组端口由 `tests/ports.ts`（新增单一真相）确定性派生进保留段 4520-4559：12 口一块共 3 块，块 = 4520 + 12 × 本树在 `git worktree list` 链接树路径（小写正斜杠）字典序中的名次，块内 e2e API/UI = +0/+1、视觉 API/UI = +2/+3、预设台账 = +4…+11；第 4 棵链接树、预设超 8 套或名次缺失在配置加载即报错，`PSB_TEST_PORT_BASE=<段基址>` 可覆盖；`reuseExistingServer: false` 与 `apps/studio` vite `strictPort: true` 口径均不动。不相交论证：基准段 4317-4333（本机已知占用全集）与保留段零交集、名次唯一块互斥、派生段与未升级旧树的 43xx 固定口也不相交；已知边界（运行中增删树致名次漂移）按快速失败 + 覆盖处置（ADR-0049 §2.2–§2.4） | **已定 2026-10-26（ADR-0049，站长拍板，B2 工作树 G2 基建片）** | 本机 main / studio-visual-A / templates-b2 三检出共用同一对测试端口，`reuseExistingServer: false` + vite `strictPort` 使任两会话门禁重叠即快速失败——M7 首轮、M6 复验两轮实跑在案（`docs/records/2026-10-25-cimaise-工作树手记.md:111-113`、M6 记录 §7），「错峰重跑」已两次留主会话拍板、不可持续；主检出保留原值使 CI 与「回归原点」零变化 | 低 |
| D-189 | **Studio「导出 zip」按钮**：新增 `POST /api/export`（body `{}`，不接受任何参数；同步直回 `{ out, files, bytes }`，不建任务流），服务端调 skill-cli 公开面新增的 `runExport`（与 `runBuild`/`runPublish` 同构），与 `psb export` 共用同一 zip 生成——两条出口逐字节同源；落 `<project>/exports/site-<时间戳>.zip`（重名加序号永不覆盖），不取 `.lock`（zip 是产物不是项目内容文件），`project-layout.md` §2 目录表增 `exports/` 行（幂等补 `.gitignore`，与 `.trash/` 同型）；UI 挂预览页发布面板次级按钮 + 「在文件夹中显示」（`revealInFolder` 壳桥）；失败复用信封纪律（`dist-missing` / `env`）。冻结契约改动仅 `studio-http.md` §3 一行与 `project-layout.md` §2 一行（ADR-0050 授权）（ADR-0050 §2） | **已定 2026-10-26（ADR-0050，主会话按方案手记落定，站长可否决重开）** | 缺口盘点出口矩阵第 1 条：zip 是最普适保底出口，CLI 已实走但界面拿不到；同步直回因产物秒级无进度语义，落盘优于浏览器下载流（桌面壳 `revealInFolder` 可见性 + 保住「业务失败 HTTP 200」信封纪律）；复用 `runExport` 零搬家零新包，抽共享包无第二消费方 | 低 |
| D-190 | **`skill-commands.md` §2.1 落地阶段列勘误**：13 条内容与结构命令（2 读 + 8 结构写 + 2 撤下/取回 + 1 打包）的「待实现（ADR-0037）」改「阶段 2」——Round 40～43 已实现、Round 44 汇流 `main`，状态列脱节 5 天；结论零改动，语义 / 写盘 / 取锁列与 ADR-0037 参数权威逐字不动（ADR-0051 §2） | **已定 2026-10-26（ADR-0051，主会话补授，循 ADR-0045 勘误先例）** | 外部工作树实现、主会话事后汇流的模式下，冻结文档状态句需要一次显式勘误追认已落地；与 ADR-0042 / ADR-0045 同型 | 低 |
| D-191 | **M04-R05「曾公开一图组照」发布级升级按 D-038 既有设计实现，不新增 code**：skill-cli 发布级检查链读上一版 `publish-record.json` 注入已公开作品 id 集（记录缺失/损坏不注入不报错，ADR-0048 `readPrevManifest` 同构）；validation 的 `assembleReport` 在 publish 级对 `work.series_single_member` 且 workId 命中的结论改记 `blocking[]`（`reason: 'previously-published'` 单值 union，`BlockingItem` 新增可选字段；readOnly 走 `wouldBlock`）；作品不进本次产物、其余照常（逐件阻塞留档 M07-R08），整站中止口径不动。**冻结契约零改动**——checks.md C-Q01「不新增 code」原文即权威，码表 / emit / params 全不动（ADR-0052 §2） | **已定 2026-10-26（ADR-0052，主会话纠正停工手记 §5「新 code」路线后落定）** | 产品语义 ADR-0002 C-Q01 早已拍板且明写「不新增 code」；手记从 emit 入口论证死路，漏了 D-038 把升级语义放在 validation 装配层的原设计——升级不发生在规则发射层，码表 severity（三级词表，无 blocking 值）与 params 键集全不用动；新增 code 还要为不存在的 `publish` 段扩段清单，方向反了 | 低 |
| D-192 | **只读链呈现发布级升级**：`psb check --level publish` / `psb verify` 的成功值增可选字段 `wouldBlock[]`（元素 `{ code, target, reason }`，仅发布级、仅命中时出现且非空，其余情况整键省略），注入复用发布链同一份「曾公开」投影（`readPrevPublishedWorkIds`），不另写第二套读盘。三条约束：① 只增字段（`skill-commands.md` §3.2 第 6 条），既有键名与语义一字不动；② 不复制诊断——每项 `(code, target)` 必在 `conclusions[].diagnostics` 中、不带 `params` / 文案（§3.2 第 5 条）；③ **不改退出码**——升级条目是 warning 级，退出码仍只由 `verdict` 决定（阻塞发生在发布动作，只读命令只陈述「将会被挡」）。§5.2 的「读」增 `dist/<locale>/publish-record.json`（缺失 / 损坏不注入不报错，ADR-0048 同构）；`checks.md` §5 的 `Conclusion` 形状、`packages/checks`、诊断码表全部零改动（ADR-0053 §2） | **已定 2026-10-27（ADR-0053，主会话执行站长对收口批手记 §2.1 的拍板选项 2「只读链必须可观测」）** | ADR-0052 §2.2-1 点名四条链，收口批只接了发布链：升级条目是 warning 级，`check` 的四个出口（diagnostics / counts / conclusions / exitCode）都表达不出「发布时会被逐件挡下」，注入即死代码。手记引的「`checks.md` §5.2」并不存在（§5 是 `Conclusion` 形状），值形状权威在 `skill-commands.md` §5.2 + §3.2，而 §3.2 第 6 条本就允许增字段——真正要裁决的是「不撞第 5 条的形状」与「§5.2 多一项读盘」，故仍需 ADR。字段名取 `wouldBlock` 与 validation 既有的 `blocked` / `wouldBlock` 一对齐，并与 `publish-record.json` 的 `blocking[]`（已发生留档）区分时态 | 低 |
| D-193 | **`publish-record.json` 的 `blocking[]` 增 `origin` 字段**：词表 `'user' | 'rule'`，显式区分用户 `--exclude` 与规则升级导致的逐件排除；既有四键（`code` / `pageId` / `target` / `decision`）名字、类型、语义一字不动，**`decision` 词表不扩**（升级条目仍写 `'exclude'`，处置归 `decision`、来源归 `origin`）；`excluded[]` 不加 `origin`（它是事实清单，「谁决定的」归 `blocking[]`，两处都写就是同一事实两处存放）；旧记录缺该键按 `code === '' ? 'user' : 'rule'` 推断，读取方共用这一个推断函数；`readPrevPublishedWorkIds` 的补集口径不变（ADR-0054 §2） | **已定 2026-10-27（ADR-0054，站长拍板「显式区分」；主会话查证 `build-output.md` §10 已把 `decision` 钉为「用户选择（排除 / 修复后重发）」后回报两种形状，站长二次拍板选独立字段、不扩 `decision` 值）** | 拍板原本建议的 `decision: 'previously-published'` 会把「规则原因」混装进定义为「用户选择」的字段（是语义改写，不只是加值），且原因在 `code` 里已有一份（§3.2 第 5 条反对同一事实两处存放）；`revalidate`（修复后重发）尚未实现，接上时「原因 × 处置」需要两个维度同时表达，双字段天然可组合。不维持现状（手记 §2.3 推荐）是因为「`code` 空串 = 用户排除」这条隐含规则会散落到每个消费方，任何一处忘了就显示错 | 低 |
| D-194 | **显式 `--level publish` 展开为完整检查**：`psb check --level publish` / `psb verify` 的规则集为 save+relation+source+publish 四级，`value.level` 报告展开后的级别集（此前仅 CHK-12 一条）。ADR-0053 的五条决定与三条约束全部不变；`packages/checks` 的 `RULE_LEVELS`、诊断码表、`Conclusion` 形状零改动，展开只发生在 `skill-cli` 的 `resolveLevels`。退出码契约不变（仍只由 `verdict` 决定）；`--only` 仍赢过级别选择；未给 `--level` 的缺省三级不变（ADR-0055 §2） | **已定 2026-10-27（ADR-0055，主会话勘误 ADR-0053 §2.2「`--level` 不动」对既有行为的假设；站长同日拍板「接受，补 ADR 后汇流」）** | ADR-0053 §2.2-3 要求 `wouldBlock` 每项 `(code, target)` 必在 `conclusions[].diagnostics` 里，而依据的 `work.series_single_member` 由关系级 CHK-08 发出——窄口径下该约束与 §3-3 验收互斥，`wouldBlock` 永远为空。`checks.md` §2「发布是独立的一轮完整检查」与 Studio `check('publish')` 既有的四级传参都支持宽口径；§3.4「发布级 1 条聚合规则」是「该级**新增**只有 CHK-12」，不是「只跑 CHK-12」 | 低 |
| D-195 | **页面生命周期四条路由与删除的子页守卫**：`POST /api/content/page`（创建：四类 kind、地址只写源语言、`order` 缺省同级最大 +1、`inNavigation: true` 同锁追加导航条目并回写、拒绝面 = home / title 字素 / `checkAddressFormat`+`RESERVED_ADDRESSES` 复用 / `duplicate-address` / `invalid-parent` / I-07 前缀 / `detail-preset-exists`）、`POST /api/content/page/:id/duplicate`（深拷贝、`withdrawn: false`、`inNavigation: false`、不复制导航、地址逐语言 `-2`/`-3` 自增且超 60 字素拒绝、不改用户文字；原页 home → `invalid-state`、原页 `detail-preset` → `detail-preset-exists`）、`/structure`（12-B S7，改父级致子页 I-07 前缀不合法 → `invalid-state` + 顶层 `children[]`）、`/address`（12-B S7，只改 `project.addresses[locale][id]`，向上 / 向下 I-07 同款校验）四条路由契约一次立全；页面删除增「有子页拒绝」（`has-children` + 顶层 `children[]`），`detached` 的子页分量自此恒空（字段保留兼容）。全部写盘走 `.lock` + 既有 `project-io` 原语，零新增诊断 code；reason token `duplicate-address` / `detail-preset-exists` 先入 ADR-0026 §3 词表再实现，`home-protected` 一并回填（ADR-0056 §2） | **已定 2026-10-27（ADR-0056，站长开工令；授权范围 = Wave 12 任务书 §3）** | 页面搭建是产品主功能（用户 80% 时间），创建 / 复制 / 结构 / 地址没有路由则向导与页面树无处落地；地址与结构牵动 `project.json` 整表，前端拼对象走通用补丁会并发互踩，专用路由锁内收口；删父页让子页 I-07 前缀悬空是破坏性操作，「父先删光子」+ `children` 回显（与合集删除同款）比检查链事后报友好。契约含 12-B 两条是因为地址 / 父页校验必须与创建同源，分两次立契约会留漂移口子 | 低 |
| D-196 | **`/api/state` 投影扩展**：`PageSummary.parentId`（PageSchema 值原样投影）；`WorkSummary.coverAssetId: string \| null`（派生：单图 = `assetId`、组照 = `coverAssetId ?? members[0] ?? null`，沿用字段名）；`PageSummary.inNavigation` 改为按 `Project.navigation` 派生（`navigation.some(e => e.pageId === page.id)`），`Page.inNavigation` 字段保留但不再是权威。导航唯一编辑写入口仍是 `POST /api/save` 的 project 补丁（整表替换），S2 在该分支同锁加 `nav-slot-occupied` 槽位校验与受影响页面 `inNavigation` 回写；页面补丁的 `inNavigation` 键服务端继续接受（S2 起 Studio 不再发送）。`data-model.md` / schema 零改动（ADR-0057 §2） | **已定 2026-10-27（ADR-0057，站长开工令；授权范围 = Wave 12 任务书 §3；任务书 §8.2 的 `coverAssetId` 命名复核项由主会话定为「沿用」）** | 页面树与「有子页」回显拿不到 `parentId`、取材器无封面只能显示文字行是主功能第一步的硬缺口；`inNavigation` 双份是当前真实缺陷——勾选框只写 frontmatter，构建与检查早已以 `Project.navigation` 为准，用户勾了不生效。封面口径（单图唯一素材 / 组照显式封面→首张兜底）在 D-130 已定，投影收进服务端一处防界面各写漂移 | 低 |
| D-197 | **页面 `body` 在 Studio 界面退场，服务器特权保留**：界面不再读写页面 `body`（搭建器改版切片移除正文编辑区、`buildPagePatch` 删 `body` 键），`studio-http.md` §3 的 save `body` 特权一字不改、服务端零行为改动；已存正文不删不改，`GET /api/content/page/:id` 照常读出；作品编辑器的 `body` 读写不动（ADR-0058 §2） | **已定 2026-10-27（ADR-0058，站长开工令；授权范围 = Wave 12 任务书 §3）** | compose / site-runtime 从不渲染页面 body，编辑区留着是误导——写了、保存成功、产物里什么都没有，比没有功能更糟。修成可渲染要动冻结 data-model 与九套模板（任务书 §1.4 排除）；退场 + 特权保留让决定可逆，且 CLI / Skill 场景的页面正文写入不受影响 | 低 |
| D-198 | **保存后预览策略**：保存成功且 `.preview` 过期（`stale`）→ 自动触发一次 `POST /api/build`，进度走既有 SSE、`buildId` 变化刷新 iframe；预览只反映构建产物，不做编辑态实时预览（未保存挂横幅）；构建失败不回滚保存；连续保存合并为「一次在途构建 + 一次补构」。无契约改动（`/api/build`、SSE、预览路由全部复用既有），S5 实现（ADR-0059 §2） | **已定 2026-10-27（ADR-0059，站长开工令；授权范围 = Wave 12 任务书 §3）** | 「每次保存后看到这一页」是搭建器核心循环最后一环（产品句 3），多一次手动构建就多一次打断；边界钉在「保存成功 + 已过期」兼顾本地构建成本与 §1.4 排除实时预览的裁定。失败不回滚是因为保存（数据落盘）与构建（产物生成）是两件事，回滚已落盘保存反而丢数据；合并上限防快速连续保存堆积重复构建 | 低 |

## 3. 硬约束

来源标注：`PRD` = 简洁主 PRD v0.32；`MODULES` = 模块详细规格；`原型` = v05 可点击原型。

| 编号 | 约束 | 来源 | 工程含义 |
| --- | --- | --- | --- |
| C-01 | Windows 优先、离线可用，编辑与检查限本机 | PRD §2、MODULES M01-R04 | 不依赖任何云服务；本地起 HTTP 服务即可用 |
| C-02 | 不提供云端账号、云存储、代部署；无内置 AI 任务中心 | MODULES M01-R04 / M09-R04 | 认证、上传、队列全部是本机能力；不要预埋 SaaS 多租户结构 |
| C-03 | Git 是唯一正式项目历史；草稿只防丢，检查结果不是版本 | PRD §6、MODULES M07-R02 | 保存 = 一次 commit；**禁止引入第二套快照库**（CHG-007 已废弃） |
| C-04 | 顺序固定为：保存 → 分级检查 → 所需 Git 记录 → 可用版本 | MODULES M07-R01 | 状态机必须显式建模，不能把「保存成功」当成「已生效」 |
| C-05 | 素材身份与作品身份分开；按内容指纹判重，文件名不作依据 | PRD §5、CHG-021 | `media` 包以 sha256 为核心索引 |
| C-06 | 一份照片可被多个组照引用，仍保留单图身份；被引用素材不可删 | MODULES M04-R02 | 引用完整性检查必须先于删除 |
| C-07 | 页面与作品共用全站名字池，地址上限 60 字符，重名与保留字**不自动加序号**而是拦住保存 | MODULES M08-R01 | 地址注册表是独立领域对象，不是 slugify 工具函数 |
| C-08 | 分级检查结论「绑定受检状态」，外部变化即过期 | MODULES M07-R03—R04 | 检查结果要带输入指纹，否则无法判断过期 |
| C-09 | 只输出选定页面及实际引用；未使用素材不因导入自动公开 | PRD §6、MODULES M06-R01 | 发布 = 引用闭包计算，不是全量构建 |
| C-10 | 真实预览必须区别于已生效结果 | PRD、MODULES M01-R03 / M05-R08 | UI 必须能同时表达两种状态，不允许混称 |
| C-11 | 黑金视觉、低装饰密度、衬线标题 + 无衬线工具文字、**照片保留原色不被主题染色** | 原型、DESIGN 候选 | 令牌层必须保证媒体容器不参与主题着色 |
| C-12 | **i18n**：多语言可切换，中文为一等公民 | 用户要求（D-005） | 见第 6 节 |
| C-13 | 桌面优先，评审视口 1366×900 / 1366×768；宽度 <900px 或高度 <600px 回退自然滚动 | 原型 v05 | 布局必须支持「固定外壳 + 具名区域内部滚动」 |
| C-14 | 只读锁定覆盖所有窗口与写入入口；中断与刷新不自动解锁 | MODULES M09-R03 | 必须是项目级文件锁，不是 UI 禁用 |

## 4. 技术栈

版本号为 2026-10-17 检索所得（npm registry / 官方 changelog），实现前建议复核一次。

| 层 | 选型 | 状态 | 理由 | 复核点 |
| --- | --- | --- | --- | --- |
| 语言与包管理 | TypeScript strict + pnpm workspace + Node 24 LTS | 已定 | sharp / git / 子进程全在 Node 生态，一处复用 | 仓库 `engines` 钉版本，入口脚本统一选择 Node |
| 运行形态 | 无头内核 + localhost Web UI | 已定（D-003） | 见 D-003 | 端口映射与占位预检要一开始就有 |
| 桌面壳 | Electron 44（Tauri 2 备选） | 候选·实现时定 | 主进程原生带 Node，sharp 走 prebuilt；Tauri 的 sidecar 要按 target triple 命名外部二进制、更新器强制签名不可关，而 sharp + Git + spawn agent 全要 Node | 壳只在最后一步引入 |
| Studio 前端框架 | **Vite + React**，自带轻量 Node 服务 | 已定（D-012） | 壳内只需 `http://127.0.0.1`；文件 IO / sharp / git 走同进程 API。不走 Next：打包进 Electron 要跑 Next 服务，静态导出又拿不到服务端能力 | 与运行时共享 `packages/i18n` 的 message 目录，不共享框架 |
| 模板运行时 | Next.js App Router + static export | 已定（D-004） | 团队经验 + 图片优化 | 多语言下的静态导出策略（第 6.5 节） |
| 数据层 | 无数据库；人类可读文件（`content/**` + `project/*.json`）+ 可重建的只读索引 | 已定 | Git 是唯一历史；用户 agent 要能读改；diff 可审 | 索引必须可删可重建，绝不可成为第二真相 |
| 校验契约 | zod 单一事实源 → TS 类型 / 表单校验 / JSON Schema | 已定 | 同时服务 Studio、运行时与 Skill；JSON Schema 交给 agent 用 | 诊断文案必须走 code + params（第 6.2 节） |
| Git 操作 | 抽象层 + 系统 git（execa）优先，isomorphic-git 兜底 | 已定 | 退出码与命令输出可留档，符合 PRD 证据要求 | 用户机器没有 git 时的降级路径 |
| 媒体处理 | sharp；sha256 文件指纹；EXIF 读取 | 已定 | 与现仓一致（C-05） | 缩略图缓存目录不入 Git |
| 样式与令牌 | `packages/design-tokens` 输出 CSS 变量；Tailwind 只做布局工具；组件自研 | 已定（D-007） | 黑金与照片保色必须自控 | 见 5.4 |
| 行为基元 | Base UI `@base-ui/react` 1.9.0（1.0.0 于 2025-12-11） | 建议 | 弹层、选择、Tab、开关、Tooltip 的行为与无障碍不该自研，外观也不该外包 | 必须用新包名：旧名 `@base-ui-components/react` 停在 `1.0.0-rc.0`（2025-12-04）；1.x 内已有 3 次 breaking，故 `packages/ui-primitives` 封装为必需 |
| 数据密集件 | TanStack Table **v9**（9.3.1，9.0.0 于 2026-08-04）+ TanStack Virtual 3.14.21 | 建议 | 队列、诊断列表、历史列表、素材表都靠它 | v8 自 2022-06 起长期为默认版本，实现要按 v9 API 写 |
| 拖拽 | 分级：帧排序优先「按钮 + 键盘」；跨分组搬运用 pragmatic-drag-and-drop 4.0.0（2026-09-24） | 建议 | 组照帧排序规模小（≤20 帧），按键移动比拖拽更可靠、更易做无障碍；拖拽不进关键路径 | pragmatic 仅 3 名 contributor、无 Release/tag、57 条提交中 54 条是内部 monorepo 同步；dnd-kit 经典线停在 `@dnd-kit/core` 6.3.1（2024-12-05）但仓库仍在活动（12 周 31 次提交） |
| 表单 | react-hook-form 7.90.0 + zod 4.6.7 | 建议 | 与 zod 单一事实源天然对齐 | 不用组件库自带 Form，避免双套校验 |
| 状态 | zustand 5.0.15 | 建议 | 单一 store 足够；跨窗口一致性靠文件锁与文件监听 | — |
| 富文本 | 暂不引入（Tiptap 3.32.0 备查；Lexical 仍 0.52 未到 1.0） | 暂缓 | PRD 正文是结构化字段（三段必交、可为空），先按字段存 | 只在「分章叙事页」需要自由版式时再评估 |
| i18n | ICU MessageFormat 单一 message 目录；运行时用 next-intl，Studio 用自建轻量 `t()` 读同一目录 | 已定方向（D-005），细节待定 | 见第 6 节 | 见 6.5 |
| 测试 | vitest（包）+ playwright（工作台 / 公开页） | 已定 | 与现仓习惯一致 | 单一 `pnpm check` 入口 |
| CI | GitHub Actions（windows-latest） | 已定 | 产品本身是 Windows 优先 | 分支保护需 GitHub Pro |

## 5. 组件库选型（Round 1 结论）

### 5.1 先把问题问对

被问的是「有没有比 Ant Design 更适合这类产品的组件库」。但真正的结构事实是：**这套工作台里，能交给组件库的只有交互基元；占版面最大的是固定外壳、分区内部滚动、真站预览 iframe、设备框、诊断列表、拖拽排序、状态表达——业内没有任何库能开箱提供**。

所以比选的是三件事：① 它的视觉体系有多难被黑金覆盖（改造偏离度）；② 它到底替我们省掉了哪些真正贵的组件；③ 升级一次要还多少债。

### 5.2 评分维度与权重

权重由「策展感是产品卖点」与「单人主力 + 社区协作者」这两个前提反推。

| 维度 | 权重 | 说明 |
| --- | --- | --- |
| 视觉可控 / 黑金改造偏离度 | 25% | 最终界面有多少由库决定 |
| 可移交部分的覆盖度 | 15% | 只评它能真正替我们做的那些控件 |
| 与项目模型（zod / 文件 / Git）贴合度 | 15% | 是否迫使我们维护双套状态或校验 |
| 长期维护与升级 | 15% | 大版本迁移成本、维护活跃度 |
| 交付风险与单人可持续性 | 20% | 缺这个维度会得出「自研必胜」的假结论 |
| 社区贡献门槛 | 5% | 新人能否看懂并改 |
| 体积与运行性能 | 5% | Electron 下安装体积由 Chromium 主导，权重应低 |

### 5.3 四方案打分（1–5 分，分数为判断值，非实测）

| 方案 | 视觉 25% | 覆盖 15% | 贴合 15% | 维护 15% | 风险 20% | 门槛 5% | 体积 5% | 加权 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ant Design 6（6.6.6，v6.0.0 于 2025-11-21） | 2 | 5 | 2 | 4 | 5 | 5 | 2 | **3.50** |
| Mantine 9（9.7.2，9.0.0 于 2026-03-31） | 3 | 5 | 3 | 4 | 4 | 3 | 3 | **3.65** |
| Semi Design | 2 | 5 | 2 | 3 | 4 | 3 | 2 | **3.05** |
| Base UI + 自研令牌与组件 | 5 | 2 | 5 | 5 | 2 | 2 | 5 | **3.80** |
| ~~Arco Design~~（2.66.18，仅补丁） | — | — | — | 1 | 1 | 3 | 2 | 已排除（D-006） |

**关键读数不是排名，而是分差**：3.80 / 3.65 / 3.50 之间不到 0.3，说明「选哪个库」根本不是主矛盾——**主矛盾是「外观层要不要外包」**。所以结论必须是分层，不是选一家。

### 5.3.1 2026-10-18 复核后的修订

| 方案 | 修订 | 修订后加权 |
| --- | --- | --- |
| Base UI + 自研 | 「维护」5 → 3：1.x 内三次 breaking（v1.3.0 / v1.5.0 / v1.6.0），且 1.0 时刚改过一次包名 | **3.50** |
| Mantine 9 | 维持 3.65：triage 质量全表最好（纯 issue 仅 14 条），但 8 年 8 个大版本、无 codemod（改由 LLM 文档辅助迁移），peer 锁 `react ^19.2.0` | **3.65** |
| Ant Design 6 | 维持 3.50：纯 issue 962 条但 contributor 2,780、大版本约 3 年一次且提供 codemod | **3.50** |

修订后三个方向落在 **3.50–3.65**，差 0.15 小于判断值本身的误差；把「社区贡献门槛」从 5% 提到 15%（本项目明确要接社区协作者）即可让 AntD 反超。**结论：分数不能用来定案**，改用 5.10 的硬约束筛选与真实页面 A/B。

### 5.4 结论：三层分工

| 层 | 归属 | 内容 |
| --- | --- | --- |
| 行为层 | 外部库（Base UI） | 弹层、选择器、Combobox、Tab、开关、滑块、Tooltip 的行为与无障碍。**行为永不外包给外观库，外观永不由行为库决定** |
| 数据层 | 外部库（TanStack Table / Virtual、pragmatic-drag-and-drop） | 队列、诊断表、历史列表、素材表、排序 |
| 外观层 | 自研（`packages/design-tokens` + 约 18–25 个组件） | AppShell、SplitPane、Toolbar、SidebarQueue、FieldGroup、StatusBadge、DiagnosisList、DeviceFrame、PreviewFrame、AddressInput、EmptyState、ReadOnlyBanner、ImportQueueRow 等 |

### 5.5 为什么不选 Ant Design（逐条给反例检查）

1. **它最值钱的三个组件在我们这里恰好不成立**。
   - 大表格 → TanStack Table 覆盖 90%，我们需要的行高、状态色、分组头本来就要自绘。
   - 树 → 合集是「扁平列表 + 缩进 + 拖拽」，不是完整 ARIA tree，用 listbox 模式实现成本远低于自研一棵树。
   - 日期选择器 → **本产品几乎不需要**：拍摄参数是「从照片读出、可改可删」的字段，历史与版本是显示型时间戳。这一条直接砍掉 AntD 的一大半价值。
2. **Form 会与 zod 单一事实源打架**。AntD Form 自带状态与校验系统，而我们的校验契约必须是 zod（C 系列的 schema 要同时给运行时和 Skill 用）。引入它等于长期维护两套校验。
3. **视觉偏离不可逆**。AntD v6 已默认 CSS 变量、默认支持 React 19，工程上没问题；问题是表单一多、表格一密，界面会稳定地长成「Ant 系统后台」，而产品卖点恰恰是「有立场的黑金策展感」。改造要覆盖 primary 色阶、中性色、圆角、动效、控件高度一整套。
4. **它解决的是我们没有的痛点**。AntD 的价值在企业级多租户中后台；本产品是单用户本地工具，没有权限矩阵、没有多语言后台配置、没有海量表单。

**反例边界（诚实记录）**：如果后续「任意模块配置器」或「多来源条件构建器」落地，出现 ≥3 个复杂条件配置界面，AntD 的 ProComponents 会明显划算——届时允许局部引入，但必须走 5.7 的闸门。

### 5.6 业界同类产品的实证

做「本地优先 + 内容编辑工作台 + Git 为历史」这一类产品的项目，主界面几乎都不交给通用组件库：Sanity 用自研 `@sanity/ui`；Payload v3 用自研 `@payloadcms/ui`；Keystatic 用自研 `@keystar/ui`（底层 React Aria）；TinaCMS、Directus、Ghost Admin 同样是自有 UI。共同点是：**它们的外观层就是产品本身**。

（据各项目仓库结构判断，未逐行核对；若要把这条写进 ADR，应各取一个 PR 或目录作证据。）

### 5.7 什么情况下回头引入 AntD（触发条件）

任一触发即重新评估，且只允许**局部**引入并被隔离在 `packages/ui-*` 内：
- 出现 ≥3 个复杂条件配置界面（规则构建器 / 任意模块配置器）；
- MVP 排期失守，且缺口集中在「树 + 大表格」两类；
- 团队扩张到 ≥3 名前端，需要降低新人上手门槛。

### 5.8 已排除

| 方案 | 排除理由 |
| --- | --- |
| Arco Design | D-006：功能停更 + React 19 兼容不完整 |
| Semi Design | 外观不可控 + 生态薄（周下载 28,432，为 antd 的 0.7%）。**不再是「停更」理由**：GitHub Releases 停在 v2.88.2（2025-11-18，官方声明后续只在 npm 发布），npm 已到 2.104.0（2026-10-09）、12 周 85 次提交，维护仍在进行 |
| MUI | Material 视觉与黑金冲突最大；每个大版本「几乎重写 API」，且 v4→v5 曾被 React 18 逼迁 |
| Park UI | 仓库实为 `chakra-ui/park-ui`（`park-ui/park-ui` 是 404）、npm 无 `@park-ui/react`、12 周 0 提交、最新发布 2024-11-22（停更约 23 个月） |
| Radix Themes | 2026-01 后无新版，节奏放缓（Radix Primitives 本身仍可用；注意其 GitHub Releases 数为 0，版本只能看 npm） |
| dnd-kit | **排除理由改为「不用于关键路径」**：经典线 `@dnd-kit/core` 停在 6.3.1（2024-12-05），新线 `@dnd-kit/{react,state,vue,svelte,solid}@0.5.1`（2026-10-15）仍在发，仓库 12 周 31 次提交、周下载 28.7M（全表最高）——它没有停更，是「经典线冰封 + 版本线分裂」 |
| 富文本（Tiptap / Lexical） | 正文是结构化字段，编辑器后置（见第 4 节） |

### 5.9 数据来源与复核要求

版本与活跃度检索于 2026-10-17，并于 2026-10-18 用四路调研（GitHub + npm 指标、中文社区、英文社区、9 个同类产品源码核对）复核；来源为 npm registry、GitHub API、包内实际文件清单、各项目官方 changelog。**实现前必须复核**：Base UI 版本与包名、TanStack Table 主版本、Electron 主版本三项。判断性结论（视觉偏离度、覆盖度打分）无实测支撑，属本轮判断值，不得写成营销口径。

复核中已验证的四个坑（写入实现清单）：`@base-ui/react` 新包名（旧名停在 RC）、`@dnd-kit/core` 经典线冰封、`@park-ui/react` 不存在、TanStack Table 已在 v9。

### 5.10 反证与硬约束筛选（2026-10-18 四路调研）

调研结论先说清楚：**没有任何一家在四条硬线上全胜，加权分不能用于定案**。以下是复核后的事实、被推翻的说法，以及改用硬约束筛的结果。

#### 5.10.1 被推翻或修正的说法

| 上一版说法 | 复核后的事实 |
| --- | --- |
| dnd-kit 已停更 | 经典线 `@dnd-kit/core` 停在 6.3.1（2024-12-05），但仓库 12 周 31 次提交、新线 `@dnd-kit/{react,state,vue,svelte,solid}@0.5.1`（2026-10-15）仍在发，周下载 28.7M（全表最高）。它没停更，是经典线冰封 + 版本线分裂 |
| pragmatic-drag-and-drop 可放心替代 | 仍推荐但须记账：contributor 仅 3 人、57 条提交中 54 条标题是 `Synchronise latest changes`（内部 monorepo 同步，不能当 changelog 读）、无 Release 无 tag，版本只能看 npm（4.0.0，2026-09-24） |
| Semi Design 已停更 | GitHub Releases 停在 v2.88.2（2025-11-18，官方声明后续只在 npm 发），npm 已到 2.104.0（2026-10-09）、12 周 85 次提交。排除理由改为「外观不可控 + 生态薄」（周下载 28,432，antd 的 0.7%） |
| Base UI 已 1.0 稳定 | 包名已改：必须 `@base-ui/react`（1.9.0）；旧名 `@base-ui-components/react` 仍停在 `1.0.0-rc.0`（2025-12-04），装错会锁死在 RC。1.x 内三次 breaking：v1.3.0、v1.5.0、v1.6.0 |
| 未提 Table 版本 | TanStack Table 已在 **v9**（9.3.1，9.0.0 于 2026-08-04；v8 自 2022-06） |
| Park UI「预设停更」 | 仓库实为 `chakra-ui/park-ui`（`park-ui/park-ui` 是 404）、npm 无 `@park-ui/react`、12 周 0 提交、最新发布 2024-11-22 → 从候选池剔除 |
| Ghost Admin 自有 UI（Ember） | 已迁到 React + Vite + Tailwind + Radix（`apps/shade`），「自有 UI」要按版本说 |
| 未比较 i18n 能力 | 包内 locale 文件：antd 76、Semi 57、Arco 84；**Mantine / Base UI / Radix / shadcn 均为 0** |
| 未比较样式交付 | antd 与 Chakra 走 CSS-in-JS 运行时（antd 48 个运行时依赖）；Mantine 必须显式 `import '@mantine/core/styles.css'`（包内 212 个 CSS，静态、可离线）；Base UI 零 CSS |

#### 5.10.2 同类产品源码核对（内容/CMS 后台）

9 个「本地优先 + 内容编辑工作台 + Git 为历史」类项目的实际依赖：

| 产品 | 外观/行为底座 |
| --- | --- |
| Sanity | 自研 `@sanity/ui`（仅 clsx、motion、floating-ui） |
| Payload v3 | 自研 `@payloadcms/ui` + `@faceless-ui/*` + dnd-kit |
| Keystatic | 自研 `@keystar/ui`，底层 React Aria 3.50 / React Stately 3.48 |
| TinaCMS | Radix + Plate + Ariakit + TanStack Table + Tailwind |
| Directus | 全自研 Vue（约 258 个组件） |
| Strapi | 自研 `@strapi/design-system` + `@strapi/ui-primitives`（底层 14 个 Radix 包） |
| Ghost Admin | React + Vite + Tailwind + Radix（`apps/shade`） |
| Decap CMS | Emotion + `decap-cms-ui-default` |
| VS Code | 零组件库（自研 DOM） |

**没有一个用 AntD / MUI / Mantine。** 用 AntD 的反例全部集中在「低代码 / 数据表后台」：NocoDB 65,288 stars（ant-design-vue）、NocoBase 24,602（antd 5.24.2）、Apache Superset 75,175（antd 6.6.5）、Appsmith（Blueprint）、ToolJet（Bootstrap + Radix）。

这条证据的意义不是「跟着抄」，而是划出产品类别的分界：**内容工作台（外观即产品）走自研或 headless；低代码/数据表后台走整库。**

#### 5.10.3 四条硬约束的逐条比对

| 硬约束 | Ant Design 6 | Mantine 9 | Base UI + 自研外观 |
| --- | --- | --- | --- |
| 黑金外观是卖点 | 库决定界面；token 生效边界无文档（antd #56603 维护者确认「Spin 的 token 覆盖掉 List 的样式」，且修复推到 v6）；社区强定制案例：为改一个 Select 下拉背景耗时 40 分钟、最终只能 `.ant-select-dropdown{background:#1f1f1f!important}` | 库决定界面；主题可覆盖到组件级，但**无量化实测**能证明能做成本产品要的黑金；英文社区有「over-engineered」的强烈反感证词（被公司强制使用的场景） | 外观 100% 自有（本仓已存在，见 5.10.4） |
| i18n 硬要求（D-005） | 自带 76 个 locale，但只覆盖分页/日期/空态等几十个词；`message` / `notification` / `Modal.confirm` 等**静态方法拿不到 ConfigProvider context**（官方文档明写），而这正是工作台里确认/提示最主要的调用方式；CJS/ESM 混用会让 locale 静默失效（#56003、#57753，半年内两次） | 包内 0 个 locale：100% 自管，无静默英文风险；日期需自行接 dayjs locale | 同 Mantine：0 个 locale，100% 自管 |
| Electron 本地优先 | CSS-in-JS 运行时 + 48 个运行时依赖；同构 dashboard 实测 1.3 MB（antd）vs 577 KB（shadcn） | 静态 CSS（212 个文件），可离线打包；5 个运行时依赖 | 零 CSS；5 个运行时依赖 |
| 社区协作者能改 | 门槛最低（任何前台都认识 antd），但协作者会改 `antd` 的 props，而不是改我们的设计系统 | 中等；社区有现成 pattern 可抄 | 门槛最高；必须靠 `packages/ui-kit` 把「改外观」变成改一个包 |
| 单人可持续性 | 最省决策 | 最省集成（单张表可省 150–200 行胶水代码） | 需自建；公开基线：**~43 人日 / 8–9 周**（含 token、Storybook、axe-core、CI，其中约 1/4 花在基建与 a11y 验收） |

#### 5.10.4 本项目的决定性事实

**外观层不是待开发项，而是已存在的资产**：原型已有 41 屏、`src/styles/app.css` 622 行 / 607 条规则、`src/styles/tokens.css` 40 行令牌、`src/components/ui.js` 34 行内的 15 个基元（icon / link / button / badge / infoTip / sectionHeading / notice / saveDock / empty / header / image / field / statusBand / photoCard / reportRow）。

所以「买一套外观」等于买回来再覆盖，是纯亏；要买的是**行为、无障碍与数据件**。这一条不依赖市场数据，只依赖本仓已有物。

#### 5.10.5 结论（按证据强度分层）

1. **主路线不变**：Base UI（行为）+ TanStack Table/Virtual（数据）+ 自研黑金外观（卖点）。但风险要写实——`packages/ui-primitives` 封装从「可选」升为**必需**（12 个月内 3 次 breaking，禁止业务代码直接 import `@base-ui/react`）。
2. **拖拽改为分级**：帧排序（≤20 帧）优先「上移/下移按钮 + 键盘」，拖拽只作增强；跨分组搬运才用 pragmatic-drag-and-drop。理由：它只有 3 名 contributor、提交历史不可读，不该进关键路径。
3. **Mantine 保留为受控例外**：若第二批（批量维护 / 审计看板 / 内容治理）落地后，表格与字段密集页反复超预算，允许在 `apps/workbench` 的**单一路由**内引入 Mantine 的 Table / Pagination / DatePicker，覆写到黑金 token；不得扩散到首屏与访客站。
4. **AntD 的 5.7 触发条件不变**，不因本次调研升级。
5. **Rich text 维持暂缓**：正文是结构化字段，编辑器只在「分章叙事页」需自由版式时再评估。

#### 5.10.6 为什么现在不应直接定案

社区里最有操作性的判据是「当组件库开始妨碍你写功能时，才是换库的信号」。本产品还没有写过一行真实功能，现在任何定案都是**在市场印象上做决定**，不是在真实摩擦上做决定。

建议 2–3 天做一次同页 A/B：A（Base UI + 现有令牌）与 B（AntD 6 + 主题覆写）各复现 **W06 作品列表 + 批量操作栏**（原型已有像素基准），用同一套验收：

- 视觉：与原型截图逐项比对，偏离项计数（目标 A ≤ 2 处、B ≤ 5 处）；
- 行为：批量选择、全选、跨页保持、确认弹窗、撤销；
- 中文输入法：搜索框拼音输入不吞字、不误触发提交；
- i18n：切英文后无残留中文、无库文案静默退回英文；
- 键盘：Tab 走完列表 → 批量栏 → 弹窗，焦点不丢；
- 打包：Electron 冷启动与首屏产物体积（目标 B ≤ A × 1.5）。

任一项不过则该方案降级；两项都过则按「偏离项更少」定案。

## 6. i18n 架构约定（C-12 展开）

i18n 不是「界面文案抽个字典」，它先约束了**错误与状态的表达方式**。这一节是硬约定，违反会导致后期翻译要重写规则执行器。

### 6.1 必须覆盖的四个层面

| 层面 | 内容 | 边界 |
| --- | --- | --- |
| Studio 界面 | 菜单、表单标签、按钮、帮助、空态、错误提示 | 全部进 message 目录，不硬编码 |
| 运行时公开站 | 导航、空态、错误页、复制链接、页脚、无障碍标签 | 与 Studio 共用 message 规范，独立 catalog |
| 诊断与检查结论 | 分级检查的每条结果、阻塞理由、修复建议 | 必须是 code + params，见 6.2 |
| 文档与社区 | 贡献者文档、issue 模板、提交规范 | 中文为主语言，英文为第二语言（推进节奏待定） |

### 6.2 诊断与错误：code + params，禁止拼好的句子

- 规则执行器只输出 `{ code, severity, params, target }`，**不允许**在规则里拼「标题超过 20 个字符」这样的成品句子。
- 文案在 message 目录里按 `code` 查表，参数做 ICU 插值。
- 理由：① 换语言不用改规则；② Skill 与 agent 拿到的是稳定 code，可判断与复现；③ 同 code 可聚合同类问题（PRD 要求「同问题合并影响位置」）。
- 这条同时约束 Studio、运行时与 `skill-cli`：三者共用同一份 code 表。

### 6.3 内容与语言的关系

- 作者撰写的内容（标题、正文、图注）**不自动翻译**，也不做多语言内容副本；首版一种内容语言。
- 站点壳层（导航、按钮、空态、错误页）跟随站点语言设置。
- 检查器不得把「内容语言与界面语言不一致」判为错误。

### 6.4 地址与名字池不受语言影响（已被 D-021 取代）

- ~~地址是全站唯一标识（60 字符、共用名字池、父子联动、保留字拦截），按语言分池会直接破坏唯一性，明确不做。~~
- **本节结论已被 D-021 推翻（2026-10-18）**：地址池按语言独立取名，唯一性只在同一 locale 内校验；跨语言重名允许，`hreflang` 靠 `pageId` 关联。保留本条只为说明当时为什么担心——担心的是「唯一性没有定义域」，D-021 的解法是**把定义域从全站改成单语言**，唯一性并没有被放弃。
- 仍然成立的部分：60 字符上限、父子前缀联动、保留字拦截、改标题不改地址。

### 6.5 技术选型（细节待定）

- 统一使用 ICU MessageFormat 作为 message 格式，全仓一份规范。
- 运行时（Next.js App Router + static export）：locale 策略已定 = **每种语言生成一份独立站点产物**（D-018），不做 `/en/` 子路径单产物；地址池按语言独立取名（D-021），唯一性只在同一语言内校验。
- Studio（Vite + React，D-012）：自建轻量 `t()`，与运行时**共用同一份 message 目录**（`packages/i18n`），不共用框架与渲染层。
- `packages/i18n` 作为独立包，向上暴露 `t(code, params)`；诊断 code 表与界面文案分文件存放，避免耦合。

### 6.6 排版与字体

- 中文衬线标题字体栈需要显式声明（现仓已有中文渲染踩坑记录，新仓直接内置字体栈与回退顺序）。
- 中英混排：数字与英文使用无衬线工具字体，避免衬线在中英混排下断字。
- 字号与行高必须在令牌层按语言给出差异（同一套令牌，不同语言的 measure 不同）。

### 6.7 验收点

- 切换到第二语言后：无硬编码中文残留、无布局溢出、无乱码。
- 同一条诊断在两个语言下 code 相同、仅文案不同。
- 地址、素材指纹、Git 提交内容不因语言切换而变化。

## 7. 仓库结构（待建）

```
photography-site-builder/
├─ AGENTS.md / CLAUDE.md            薄入口，只做路由
├─ README.md / CONTRIBUTING.md / GOVERNANCE.md / CODE_OF_CONDUCT.md / SECURITY.md / LICENSE
├─ .github/  workflows · ISSUE_TEMPLATE/ · pull_request_template.md · CODEOWNERS · copilot-instructions.md
├─ apps/                             **不发布**的宿主与运行时
│  ├─ studio/                       工作台（先本地 web，后套 Electron 壳）
│  └─ site-runtime/                 模板运行时（访客站）
├─ packages/                         **可发布 / 可被外部引用**的单元，13 个（ADR-0004）
│  ├─ core-schema/                  zod 单一事实源 + 地址池/保留字（并入原 address）
│  ├─ project-io/                   项目目录读写与版本迁移
│  ├─ media/                        sharp、sha256 指纹、EXIF
│  ├─ git-service/                  保存 = commit、历史、保护现场
│  ├─ validation/                   装配、分级、Result、退出码
│  ├─ checks/                       12 条判定器（一条规则一个纯函数，零 I/O）
│  ├─ compose/                      取材、跟随/固定、模块 → 页面
│  ├─ site-runtime/                 渲染内核（纯函数，不落盘）
│  ├─ templates/                    模板加载器 + 5 套内置预设 + 加载校验
│  ├─ ui-tokens/                    黑金令牌，媒体容器不参与着色
│  ├─ ui-kit/                       行为基元（Base UI）+ 工作台自研组件
│  ├─ i18n/                         文案目录 + t()（C-12 的落点）
│  └─ skill-cli/                    命令白名单、参数校验、退出码
├─ examples/                        可直接打开的完整样本项目（演示 / 验收 / 新人上手）
├─ templates/                       （不存在：内置预设随 `packages/templates` 发布，见下）
├─ fixtures/                        正常 / 异常 / 缺件 三个最小样本（测试用）
├─ tests/e2e/
└─ docs/                            ROADMAP · specs · architecture · adr · dev · contributing · records
```

**划分口径：能不能发出去。** `apps/` 里的东西只在本机跑、永不发布；`packages/` 里的东西要么发布、要么被 `skill-cli` 与外部模板引用，所以它们的公共入口与版本必须受控。同类项目的实证是 5/5 都用这条口径（payload 的 45 个可发布包 vs 只做宿主的 `app/`；directus 的 `api/` `app/` `sdk/`），但目录名各叫各的（`app/` `dev/` `dev-projects/` `examples/`）。我们保留 `apps/`（pnpm 与 Turborepo 生态的通用约定），**只吸收它们真正的分类规则，不吸收命名**。

**`examples/` 与 `fixtures/` 不是同一件事**：`examples/` 是能给人看的完整项目（带真实照片与成品站），`fixtures/` 是给测试用的最小样本（几十 KB、字段边界齐全、故意含异常）。五个参照项目全部有前者（payload `examples/` 13 个、sanity `dev/` 14 个、keystatic `dev-projects/` 6 个、tina `examples/` 5 个）；只有把示例塞进 `apps/` 才会与 studio 争"谁是 app"。

**模板是数据，但加载器是包**（P-Q01 / ADR-0004 修正了本节早期结论）：`packages/templates` 只做「读取 + 校验 + 5 套内置预设」，预设本身是随包发布的 JSON 数据（`packages/templates/presets/*`），不单独占一个根目录。用户的自定义模板永远放在**用户项目目录**里（`docs/specs/template-contract.md`），不经过 npm——一旦要求 `npm install` 才能用模板，就击穿了「项目文件自持」的产品前提（PRD 四件套）。

### 7.1 包边界门禁（D-002 的配套，必须自动化）

13 包细分只有在边界被机器检查时才成立，否则半年内会退化成一个平铺目录。规则分两层：

**第一层：`package.json` 的 `exports` 白名单（最有效）**。每个包只导出明确列出的入口，深层路径一律不可达。同类项目里 sanity 的做法是 `boundaries/entry-point: error` + `default: disallow`（允许清单之外全部报错），这比"约定不许 import"强得多——因为违规会当场失败，而不是靠人 review 发现。

**第二层：方向规则（eslint `import/no-restricted-paths` 或 `dependency-cruiser`，进 `pnpm check`）**：

1. `packages/*` **不得** import `apps/*`
2. `apps/site-runtime` **不得** import `apps/studio`（反向同样禁止）
3. `ui-kit` / `ui-tokens` **不得** import 业务包（`compose` / `project-io` / `validation` / `checks`）
4. `core-schema` 保持**零运行时依赖**（除 zod），任何包都不得反向 import 依赖它的上层

执行方式：`dependency-cruiser` 或 eslint `import/no-restricted-paths` 写进 `pnpm check`，PR 时跑。规则文件本身纳入评审，改规则要说明理由。

### 7.2 用户项目目录契约（D-015）

这是**用户自己的摄影项目目录**，不是本仓。它同时是 Studio 的打开单位、Skill 的工作目录、Git 的仓库根：

```
我的作品集/                        ← 目录名由用户起，可含中文
├─ project.json          必需。schemaVersion / site / navigation / addresses（**按语言分池**，约束 4）；不存作品内容
├─ content/
│  ├─ works/<ULID>.md    作品（单图与组照同一套 schema），一件一个文件，文件名是 id 不是 slug
│  ├─ pages/<ULID>.md    站点页面（关于、联系等）
│  ├─ assets.json        全部照片的元数据（指纹、EXIF 摘要）——高频结构化数据，不拆文件
│  └─ collections.json   合集树
├─ assets/
│  ├─ originals/         原图副本（<sha256>.<ext>；默认不进 Git，见 D-031）
│  └─ public/            响应式变体与缩略图（可重建，不进 Git）
├─ .drafts/              未保存草稿：防丢，但不是版本（M07-R06）
├─ .lock                 项目级独占锁（C-14）
├─ .gitignore            工具生成，不手改
└─ .git/                 唯一正式历史（M07-R02）
```

**`content/features/` 首版不建**（L-Q01 结论）：站点级设置归 `project.json`，不设第二处。将来真出现「大段站点文案」再回来加，届时按 ADR 流程。

三条约束：

1. `project.json` **不得**存作品内容——作品只在 `content/`，否则必然双写、必然漂移。
2. 一切可重建的产物（变体图、索引、构建输出）都不进 Git，靠 `schemaVersion` + 重建命令恢复。
3. `.drafts/` 与 Git 的关系必须显式写进文档：草稿是防丢不是版本；恢复前先保护当前现场。

第四条（D-021 的落地）：`addresses` 是 `{ [locale]: { [pageId]: slug } }` 的两层结构，**不是**平铺的一个池。含义有三：唯一性只在同一 locale 内校验；某语言缺地址时视为「该语言未发布此页」，不自动继承中文地址；跨语言切换靠 `pageId` 关联，不靠地址相同。

### 7.3 落地顺序（阶段 0–3）

「先贯穿一条链路、再补齐骨架」（D-017）的具体排法。每个阶段都有可运行的验收，不靠「写完了」判断。

**前置条件**：阶段 0 开工前，第 14 节的**批 1（G-01 数据模型 / G-02 目录契约 / G-08 产物契约）**必须先产出并冻结。理由是这三项决定 `packages/*` 的导出形状与 `types` 骨架，先建仓会让空壳包按「先用着」的形状定型，之后再改就要动全部调用方。

**阶段 0 · 骨架（1–2 天，只写配置与空壳）**

- 根配置：`pnpm-workspace.yaml`、`package.json`（`packageManager` + `engines.node >=24`）、`tsconfig.base.json`、`.npmrc`、`.gitignore`、`LICENSE`、`.changeset/config.json`（`fixed` 全包组，D-026）。
- 入口四件：`AGENTS.md`（≤150 行）+ `CLAUDE.md`（一行 `@AGENTS.md`）+ 两个 3 行适配文件。
- CI：**一个** `ci.yml`（install / lint / typecheck / test / docs:check），用 `paths:` 分流；PR 模板带 Before / After / Why / release-note 四段。
- 门禁：`scripts/check-agent-docs.mjs` 先实现 8.4 的第 1、2、5、7、8 条（链接、路径、域封闭、无符号链接、命令存在性）。
- 13 个 `packages/*`：`package.json` + `src/index.ts` 空导出 + `exports` 白名单，不含业务代码。
- **验收**：`pnpm install && pnpm check` 全绿；故意把 AGENTS.md 里一条路径改错，`docs:check` 必须失败。

**阶段 1 · 内核最小闭环（可无界面跑通）**

- 实现顺序按依赖：`core-schema` → `project-io` → `media`（指纹）→ `git-service` → `validation`（先 3 条规则）→ `checks` → `compose`（先 1 个页面）→ `site-runtime` + `templates`（先 1 套预设）。**`project-io` 不得 import `media`**（P-Q04）：需要哈希时由调用方传入已算好的摘要。
- `skill-cli` 阶段 1 的落地范围是 `init` / `check` / `build` 三条（D-041：命令面本身是 5 条业务命令 + `session` 组，不是上限）。
- **验收**：在空目录里由命令行完成「初始化 → 导入 3 张图（`init --assets`）→ 写 3 件作品 → 检查 → 生成站点 → 自动 commit」；`dist/<locale>/site-manifest.json` 的 `inputs` 指纹与源文件一致；改一张图后对应页面结论变「过期」。

**阶段 2 · Studio 与真实预览**

- `apps/studio`（Vite + React）接入 11.2 的三条本机服务安全约定；预览写 `dist/.preview/`。
- **验收**：浏览器里完成与阶段 1 相同的链路；端口被占用时报错并给出更换方式，**不静默换口**；断网可用。

**阶段 3 · 骨架铺满 + 桌面壳**

- 25 个管理对象按宿主分组实现、10 个公开页、≥5 套模板预设（D-017）。
- Electron 壳：窗口、菜单、文件对话框、自动更新签名。
- **验收**：安装包在干净 Windows 上跑通全链路；卸载后用户项目目录仍可被命令行继续使用（无壳依赖）。

## 8. 文档结构与 AI 协作入口

三层，各管一件事：**入口层**回答「我该读什么」，**事实层**回答「它是什么」，**记录层**回答「当初为什么这么定」。三层之间只许链接，不许复制。

### 8.1 目录

```text
├─ AGENTS.md                  唯一权威入口（≤150 行，硬上限 300）：快照 / 读取顺序 / 红线 / 路由
├─ CLAUDE.md                  一行 `@AGENTS.md` 转发（Claude Code 支持文件导入）
├─ .cursor/rules/entry.mdc    3 行说明，指向 AGENTS.md（Cursor 不支持导入）
├─ .github/copilot-instructions.md  同上
├─ .github/                   PR 模板（Before/After/Why/Release note 四段）、ISSUE 模板、CODEOWNERS、workflows/ci.yml
├─ .agents/skills/<name>/SKILL.md    高频流程（3–5 个起步；AGENTS.md 只写「何时加载哪个」）
├─ README.md                  给人看的简介；**不写状态**
├─ CONTRIBUTING.md  GOVERNANCE.md  CODE_OF_CONDUCT.md  SECURITY.md  LICENSE(AGPL-3.0)
└─ docs/
   ├─ README.md               文档地图：唯一的导航入口（由 frontmatter 生成）
   ├─ ROADMAP.md              进度唯一权威：现在在哪、下一步做什么
   ├─ specs/                  现行权威（D-008）：PRD、模块、追溯、数据契约、objects/
   ├─ adr/                    NNNN-标题.md；只可 supersede；必带「否决了什么」
   ├─ architecture/           packages.md：13 个包各拥有什么、依赖谁、允许/禁止边
   ├─ dev/                    环境、命令、调试、测什么、怎么发布
   ├─ contributing/           代码风格、提交规范、PR 检查单、review 期望
   └─ records/                YYYY-MM-DD-主题.md，只增不改（调研、实验、迁移待办）
```

**`docs/ai/` 默认不建。** 我原本规划了 `MAP.md` / `RECIPES.md` / `PITFALLS.md` 三件，但横评 6 个开源项目（next.js、supabase、calcom、biome、TanStack Query、shadcn）后发现：**没有一家做到这个量级的分层**。主流形状是「一个 AGENTS.md + 一个 CONTRIBUTING.md + `.agents/skills/` 里 3–5 个流程」——supabase 22 个、next.js 21 个、biome 11 个 skill，全部是这个形状。所以改成：**先用单文件 + skills，真写不下再拆**；拆的门槛是 AGENTS.md 超过 300 行，或某个主题需要独立的输入输出契约。

### 8.2 AGENTS.md 只做四件事（≤150 行，硬上限 300）

1. **项目快照**：5 行——这是什么、给谁用、四件套各是什么。
2. **首次读取顺序**：3 步以内；其余一律靠任务路由，不靠顺序表。
3. **硬红线**：8 条以内，每条必须能被 grep 或脚本检查（例：`packages/*` 不得 import `apps/*`）。
4. **路由表**：任务类型 → 只读 1–2 个文件或 1 个 skill。

**参照系**：TanStack Query 的根 `AGENTS.md` 只有 **10 行**（纯路由，把 AI 条款引流到 34 行 `AI_POLICY.md`），next.js 的则是 **535 行**全量事实——两者都能工作，差别在于维护人数。单人 + 少量协作者取前者伸缩性更好；150 行是给「快照 + 红线 + 路由」留的余量，不是硬指标。

**不放**：架构细节、命令全表、目录说明、历史决策——它们分别属于 `architecture/`、`dev/`、`README`、`adr/`。入口文件越长，越容易被工具整篇塞进上下文然后被忽略。

### 8.3 六条硬规则

1. **单一入口 + 薄适配**：只有 AGENTS.md 承载规则；其余三个工具文件各 ≤5 行，一句话指向它。
2. **薄适配用「转发」，不用「复制」**。Claude Code 支持文件导入，因此 `CLAUDE.md` 只写一行 `@AGENTS.md`；Cursor 与 Copilot 不支持导入，各写 3 行说明并指向 AGENTS.md。先例：supabase 的 4 个 `CLAUDE.md` 全部只有一行 `@AGENTS.md`。**唯一不许的做法是符号链接**——Cherry Studio 的 `AGENTS.md` 就是 symlink→`CLAUDE.md`（git mode `120000`），在未开 Developer Mode 的 Windows 上 checkout 出来是 **0 字节**，读 AGENTS.md 的工具拿到空文件还照常开工，规则静默失效。本项目 Windows 优先，这条路直接封死。
3. **一个事实一个家**：同一事实只在一处展开，其余地方只链接。
4. **现行 / 决策 / 记录三分**：`specs/` 只放现行；被取代的进 `records/`；判断进 `adr/` 且必须写「否决了什么、为什么否决」。
5. **状态单一写点**：`docs/ROADMAP.md`（本文件只记设计与决策，不记进度）；README 与 AGENTS.md 都不写状态。
6. **编号由脚本分配**：ADR 与问题编号走取号器，禁止人工避让。

### 8.4 门禁：八条可自动化检查

`pnpm docs:check` 进 CI；本地 pre-commit 只跑第 1、2 条。**CI 用 `paths:` 限定触发**（只有 `docs/**` 与 `AGENTS.md` 变更时才跑），避免每次提交都等文档检查——biome 的 `lint_rule_docs.yml` 就是这么做的。

| # | 检查 | 防的是什么 |
| --- | --- | --- |
| 1 | 所有相对链接可解析 | 文档互相指向已删除的文件 |
| 2 | AGENTS.md 下**每一行提到的路径**真实存在 | 入口路由表腐化——这类体系最常见的死法 |
| 3 | 每篇文档 frontmatter 的 `sources: [路径]` 逐条存在 | 代码目录一挪，文档当天变红（最便宜的抗腐烂手段） |
| 4 | `docs/README.md` 由 frontmatter 生成，`--check` 防漂移 | 手写索引必然与内容脱节 |
| 5 | **文档域封闭集**：`docs/` 只允许 7 个子目录，根目录禁散 `.md` | 随手往 docs/ 丢文件，半年后没人知道该读哪篇 |
| 6 | ADR 与规格编号唯一且连续 | 人工避让撞号 |
| 7 | 仓库内无符号链接 | Windows 上静默失效（见 8.3 第 2 条） |
| 8 | AGENTS.md 里出现的每条 `pnpm <script>` 都存在于 `package.json`，且写明的 Node/pnpm 版本与 `engines`、`packageManager` 一致 | 规则里写了命令，命令早就不存在 |

第 2、3、8 条是同一种病：**入口文件里写着路径和命令，被测对象却悄悄搬走了**。calcom 是现成的病例——`agents/README.md` 41 条规则链接里 1 条断链（指向 `patterns-workflow-triggers.md`，实际文件叫 `patterns-trigger-dev.md`），另有 2 个存在的规则文件没被索引，而全仓没有任何机制发现这件事。

### 8.5 明确不做的四件

1. **不做中英双语配对**（`foo.md` + `foo.zh.md` + hash sidecar）。本仓文档主语言是中文、社区以中文贡献者为主；双语把每次修订成本翻倍，而它保护的是「海外贡献者读文档」这个尚未出现的需求。**产品 i18n 是另一件事**（C-12 / D-005），不受此限。
2. **不要求每个 PR 都写 ADR**。只有「维护者可能重新讨论的决定」需要写：架构、跨模块契约、磁盘/线路格式、流程变更、被否决的方案。琐碎改动强制留痕会把记录变成仪式，最后没人写。
3. **不做手写文档索引**。`docs/README.md` 由 frontmatter 生成。反例：规划仓 README 称 `plans/` 有 9 份、实际 83 份——手写索引的漂移不需要任何理由。
4. **不建「规则分节体系」**（`_sections.md` + `_template.md` + 按前缀分组的几十个规则文件）。calcom 这套有 47 个规则文件，需要人守索引，已经守漏了（见 8.4 末）。规则一旦多到需要自己的目录学，它就已经不是给 agent 读的，是给自己看的。

### 8.6 记录层的边界

`specs/` 写「现在必须怎样」，`adr/` 写「为什么是现在这样、当时否决了什么」，`records/` 写「那天发生了什么」。同一件事在三处各写一句概括可以，但**展开只能有一处**；发现两处都在展开时，删掉一处并留下链接。

## 9. 待拍板项

| 编号 | 事项 | 选项 | 推荐 |
| --- | --- | --- | --- |
| P-01 | 组件库路线（D-007） | A 三层分工不引通用库 / B AntD6 起步经封装层 / C Mantine 9 | **已拍板 A（2026-10-18）** |
| P-02 | Studio 前端框架 | A Next.js（与运行时同栈）/ B Vite + React（更轻、与壳更贴） | **已拍板 B（2026-10-18）**，见 D-012 |
| P-03 | 规格是否迁入本仓 `docs/specs/`（D-008） | A 迁入并宣布唯一权威 / B 规划仓保留权威 | **已拍板 A（2026-10-18）** |
| P-04 | 运行时多语言地址策略 | A `/en/` 子路径 / B 每语言独立产物 / C 地址前缀不入名字池 | **已拍板 B（2026-10-18）**，见 D-018 |
| P-05 | 正式产品名与正式预设命名 | — | **已拍板：首版前再定**，在此之前统一用占位作用域（D-019） |
| P-06 | 是否执行 2–3 天同页 A/B（5.10.6） | A 执行（Base UI vs AntD 6 各复现 W06 + 批量栏）/ B 跳过，直接按 A 路线定案 | **已拍板 A（2026-10-18）**，待排期执行 |
| P-07 | 首个可交付版本的范围 | A 垂直切片 / B 骨架铺满 / **C 两者都做** | **已拍板 C（2026-10-18）**：两者都做，按「先贯穿一条链路、再补齐骨架」的顺序，见 D-017 |
| P-08 | 多语言下地址池是每语言一份还是跨语言共享 | A 每语言独立取名（允许同名）/ B 一套池跨语言共享 | **已拍板 A（2026-10-18）**，见 D-021 |
| P-09 | monorepo 发版策略 | A changesets **fixed**（全包同号）/ B changesets independent（各包独立号） | **已拍板 A（2026-10-18）**，见 D-026 |
| P-10 | 13 个包的目录分组 | A 平铺 `packages/<name>` / B 按域分组 `packages/<scope>/<name>` | **已拍板 A（2026-10-18）**，触发线写死于 D-027 |
| P-11 | lint / format 工具链 | A Biome（单工具）/ B ESLint + Prettier | **已拍板 B（2026-10-18）**，见 D-028 |

## 10. 原型资产的处理（v06 冻结方案）

**现状**：规划仓 `prototypes/photography-site-builder/` 已到 v06，覆盖 15 个工作台屏（T01–T15）、9 个弹层（D01–D09）、10 个公开页（W01–W10，含 C01 大图），合计 25 个管理对象；零依赖、纯 HTML/CSS/ES modules + 内存假数据。配套证据在 `docs/product/photography-site-builder/evidence/v06/`（约 100 张截图 + VALIDATION.md + 两份 json）。

### 10.1 定性：它是参考实现，不是产品代码，也不是规格

- **不是产品代码**：vanilla JS + 内存 model + 假数据，与产品的 React + zod + Git 完全异构。把它搬进产品仓，等于把假实现焊进真架构。
- **不是规格本身**：规格是文字契约（允许什么、禁止什么、失败如何反馈）；原型只是规格的一种可运行表达，二者冲突时以规格为准。
- **是行为与像素的参考实现**：它把「空态/脏态/只读/失败/过期」这些状态真的画出来了——这是纯文字 PRD 最难表达的部分。

### 10.2 只有三样东西进产品仓

1. **`docs/specs/objects/`** — 25 个对象的登记表：身份、宿主页、形态（view/dialog/public）、所属模块、入口、**状态列表**。数据源是 `src/data.js` 的 `objectIndex`，状态列表直接转成验收用例。
2. **`design/baseline/`** — 精选像素基准 **12–20 张**（不是 100 张）：W06 作品列表、T08 单图编辑、T12 编排、T03 导入队列、W03 目录入口、D01 重复检查，外加各自的 readonly / empty 关键态。用于 D-009 的 A/B 与后续实现的偏离判定。
3. **`fixtures/states/`** — 状态矩阵（对象 × 状态 → 期望可见反馈），供 e2e 参数化。

其余全部留在规划仓：原型代码、100 张历史证据、v01–v05 的迭代记录。理由是原型依赖本仓 `public/video_import/` 的素材（跨仓依赖），迁进产品仓会把一个历史资产变成产品依赖。

### 10.3 四条纪律

1. **v06 冻结**，原型不再演进。要改设计：先改产品仓 `docs/specs`，需要视觉验证再临时改原型，改完必须回写规格。**禁止只改原型不改规格**——这是这类项目最常见的死法。
2. **引用一律带 commit**：产品仓文档引用原型时写 `prototype v06 @ <planning-repo commit>`，不写路径（路径会漂）。
3. **不搬代码**：禁止复制 `src/objects/*.js` 或 `app.css` 进产品仓。令牌可以对照重写，不能直接 import。
4. **用完就降级**：`docs/specs/objects/COVERAGE.md` 维护三列对照表（屏幕 / 产品里程碑 / 状态：参考·已实现·已降级），某屏实现通过像素基准后即降级，避免永远背着 41 屏。

### 10.4 与 D-009 的关系

A/B 的视觉基准**直接取 v06 已有的 W06 与批量操作栏截图**，不新画一版。这样 A/B 判定的不是「谁更好看」，而是「谁的偏离项更少」——基准是既有的，不可事后调整。

## 11. 运行时架构（进程、并发与失败模型）

这一节回答「代码怎么跑起来」：四层边界怎么切、重活在哪跑、失败长什么样。判据只有一条——**删掉整个界面层，`psb` 命令必须仍能完成「导入 → 检查 → 发布」全链路**。这条不成立，说明业务规则漏进了 UI。

### 11.1 四层边界

| 层 | 在哪 | 允许做 | 禁止做 |
| --- | --- | --- | --- |
| 内核 | `packages/*`（纯 Node，无 Electron API） | 读写项目文件、跑 Git、处理图片、执行规则、渲染站点 | 弹窗、菜单、任何窗口对象 |
| 服务 | `apps/studio` 的本地服务（127.0.0.1） | 把内核能力暴露为 HTTP + SSE | 自己实现业务规则 |
| 界面 | Vite + React（先浏览器，后 Electron 窗口） | 读接口、发命令、渲染诊断 | 直接碰 `fs` / `git` |
| 壳 | Electron main | 窗口、菜单、文件对话框、自动更新、看护服务进程 | 业务逻辑 |

**为什么走本机 HTTP 而不是 Electron IPC**：D-003 已定「先无头内核 + localhost Web UI」，界面本身就是个网页。用 HTTP 意味着同一个界面既能在浏览器调试，也能被 Electron 包起来，还能被 e2e 直接驱动；IPC 会把这三种能力锁在一种运行时上。代价是必须自己处理本机端口的安全（见 11.2）。

**内核同时可被进程内直接调用**：`packages/*` 导出的是普通函数，`skill-cli` 直接 import，不经 HTTP。所以「删掉界面层仍能跑全链路」在类型层面就是成立的，不需要额外抽象。

### 11.2 本机服务的三条安全约定

localhost 不是安全边界——用户浏览器里任何一个网页都能向 `127.0.0.1:端口` 发请求。因此：

1. 只 bind `127.0.0.1`，不 bind `0.0.0.0`（避免同网段可访问）。
2. 启动时生成一次性 token，界面与接口都带它；token 写进 `.studio/session.json`，重启即失效。
3. 校验 `Origin`/`Sec-Fetch-Site`，拒绝来自外部站点的跨源请求；写操作只接受 `POST` + JSON。

这三条不做，一个恶意网页就能让用户机器上的工具「保存并发布」。

### 11.3 重活不占界面线程

- `sharp` 解码/编码、批量扫描、EXIF 读取、站点构建 → `worker_threads` 池（Electron 下用 `utilityProcess`，两者接口由 `packages/media` 抽象）。
- 主进程只编排；进度用事件流 `{ taskId, phase, done, total }`，取消用 `AbortSignal` 逐层传到 worker。
- 并发上限默认 `min(4, cores - 1)`：本产品的瓶颈是笔记本散热与磁盘 IO，不是 CPU。调高只会让风扇先响。

### 11.4 一次操作 = 一个可回滚事务

- 单文件写入：临时文件 + `rename`（原子替换）。
- 多文件操作：先写 `.txn/<id>.json` 日志（列出待写/待删清单），再逐条落盘；失败按日志逆序回滚，成功后删除日志。进程被强杀时，下次启动看到残留日志就走「保护现场」而不是自动重放。
- **Git 串行队列**：同一项目同时只允许一个 git 子进程。`index.lock` 冲突是桌面工具最常见的崩溃与丢数据来源，不能靠重试掩盖。
- 项目级锁文件 `.lock`：写 pid、主机名、启动时间；**不让界面自动删锁**，交给「恢复现场」流程（对应 M07-R06）。

### 11.5 失败用返回值，不用异常

内核导出函数统一返回 `Result<T>`：

```ts
type Diagnostic = {
  code: string;
  severity: 'error' | 'warning' | 'info';          // 与 diagnostics.md §2 一致（早期写 'warn' 是笔误）
  params: Record<string, string | number | string[]>;  // 允许数组：M07-R05 要求「列出全部位置」
  target: { kind: 'asset' | 'work' | 'collection' | 'page' | 'module' | 'project' | 'address' | 'artifact' | 'repo' | 'check'; id: string };
  evidence?: { path: string; range?: [number, number] };  // 行号区间，不是单个 line
}

// Conclusion：C-08「结论必须绑定受检状态」的载体。字段以 docs/specs/checks.md §5 为唯一权威，
// 这里不重述（ADR-0001 / D-061）；形状在 core-schema 里按该定义落地。

type Result<T> = { ok: true; value: T } | { ok: false; diagnostics: Diagnostic[] }  // 约定形状；不进 core-schema，各包自带别名（D-051）
```

- 异常只表示「程序错误」（bug），不表示「用户操作不合法」。原因：分级检查（M07-R03）本来就要把失败当**结果**展示并留档；用异常会把结构化上下文（哪个文件、哪一段、什么参数）丢在栈里，UI 只能显示一句人话。
- 界面一律按 `code` 查表渲染（与 6.2 同一条规则），内核不产出成品文案。
- `evidence.path` 让界面能直接跳转到出错位置，这是「结论绑定受检状态」（C-08）能被用户信任的前提。

### 11.6 产物契约

- 输出 `dist/<locale>/`，每语言一份、**自包含**（D-018）；manifest 也每语言一份：`dist/<locale>/site-manifest.json`（D-029）。
- manifest 记**五类**输入指纹（`content` / `project` / `templates` / `renderer` / `assets`，D-067）+ 每页的 `inputs[]` 与 `inputDigest`，所以过期判断可以只读完成、精确到单页：任一 `inputs` 变化 → 该页结论标为过期（C-08），不必全量重跑。
- 根下另有 `dist/build-index.json`，只做本机索引（现存哪些语言的产物），**不参与部署、不进 Git**。
- 预览写 `dist/.preview/<locale>/`，发布走 `.staging` → 两步 `rename` 原子替换 `dist/<locale>/`——「真实预览必须区别于已生效结果」（C-10）在文件系统层面就被强制，而不是靠界面自觉；且 `publish` 必须重新构建，不接受把预览改名转正。
- 页面落盘形态：`<slug>/index.html`（D-030），清单的 `pages[].path` 是唯一真相，模板不得自己拼路径。

## 12. 同行参考台账（借用 / 不借用）

调研实证来源：`gh api` 读 payload / keystatic / sanity / tinacms / directus / next.js / supabase / calcom / biome / TanStack Query / shadcn 共 11 个仓，加上本机实读的 Cherry Studio（`E:\project\code\cherrystudio`，HEAD `cc478e3b98`）。下表只记**被采纳或被明确否决**的点；没列的不代表没看，只代表不构成决策。

### 12.1 采纳（已写进正文章节）

| 来源 | 可借鉴点 | 落点 |
| --- | --- | --- |
| payload | 内核零 React 零 Next（`packages/payload` 依赖仅 commander / busboy / dotenv 等），UI 在 `@payloadcms/ui`、框架适配在 `@payloadcms/next`、CLI 是单 bin | §11.1（四层边界） |
| payload | 全包 fixed 发版（root / ui / next 全 4.0.0-beta.2） | D-026 |
| tina | `tina-lock.json`：配置旁必有机器可读产物，供 CLI 与 agent 免编译直读 | §11.6（`site-manifest.json`） |
| tina | `@tinacms/cli` 起本地 server、`datalayer` 负责写 Git，内核与 UI 彻底分开 | §11.1 |
| sanity | `boundaries/entry-point: error` —— 用入口白名单表达边界，而非目录约定 | §7.1（`exports` 白名单 + eslint 方向规则） |
| keystatic / tina / directus | `.changeset/` 管发版流程 | D-020 |
| keystatic / sanity / payload | 每个仓都有一层「现成样本」（`dev-projects/` 6 个、`dev/` 14 个、`examples/` 13 个） | §7（新增 `examples/`，与 `fixtures/` 分工） |
| supabase | 四个工具文件各一行 `@AGENTS.md` 转发 | D-025 / 8.3 第 2 条 |
| biome | 88 行纯路由 + 11 个 skill 索引，事实全部外置 | 8.1 / 8.2 |
| biome | `lint_rule_docs.yml` 用 `paths:` 限定，文档检查只在相关路径变更时跑 | 8.4 |
| Cherry Studio | 红线写成可跑命令（"跑 `pnpm lint`，不通就别交"），并点名禁用易错的错命令 | 8.2 第 3 条 |
| Cherry Studio | `verify-doc-structure.ts`：24 项封闭域集，references 根禁散文件 | 8.4 第 5 条 |
| Cherry Studio | `verify-doc-frontmatter.ts`：`sources` 逐条 `fs.existsSync` | 8.4 第 3 条 |
| Cherry Studio | `gen-doc-index.ts --check`：索引生成而非手写 | 8.4 第 4 条 |
| Cherry Studio | PR 描述正则校验（Before / After / Why / release-note 四段） | 阶段 0 的 PR 模板 |
| Cherry Studio | `.agents/notes/{proposed,implemented,rejected}` + 强制 `## Alternatives considered` | 8.3 第 4 条（ADR 必写否决项） |
| calcom | 反面病例：47 个规则文件 + 分节模板，索引已漂移（1 断链 + 2 未索引） | 8.5 第 4 条 + 8.4 第 8 条 |

### 12.2 明确不采纳（附理由，防止以后重开）

| 来源 | 做法 | 否决理由 |
| --- | --- | --- |
| Cherry Studio / next.js / calcom | 符号链接做工具适配 | Windows 上解成 0 字节，规则静默失效（8.3 第 2 条） |
| Cherry Studio | 23 个 workflow + 多 OS 分片矩阵 | 那是应付每天几十个外部 PR 的组织规模；本仓一个 `ci.yml` 足够 |
| Cherry Studio | 中英双语文档配对 + hash sidecar | 每次都欠一笔对侧改动；文档主语言是中文，产品 i18n 另走一套（8.5 第 1 条） |
| next.js | 535 行 AGENTS.md 承载全部事实 | 依赖专职维护者；单人起步会被自己写的规则压住（8.2） |
| calcom | `_sections.md` + `_template.md` 规则分节体系 | 规则多到需要目录学时，已经不是给 agent 读的（8.5 第 4 条） |
| directus | independent 版本（api 40 / app 18 / sdk 27 / cli 12） | 每次升级写四份说明；我们不对外分发单个包（D-026） |
| directus | 把 `@directus/app` 打进 api 的 dist 一起托管 | 与无头内核 + 独立界面冲突；我们要的是 CLI 可脱离界面跑（§11.1） |
| payload / keystatic / sanity | 配置用需要编译的 TS（`payload.config.ts` / `keystatic.config.tsx` / `sanity.config.ts`） | 用户的 Skill 与编码智能体必须免编译直读项目（D-015 选 JSON 的依据） |
| sanity | 插件拆到独立仓库（`sanity-plugin-*`） | 首版没有第三方插件生态；拆出去只会增加发布协调成本 |
| shadcn（自用仓） | 干脆没有 AI 入口文件 | 它的规则由脚脚手架模板携带；我们是长期维护的单产品仓，需要入口 |

### 12.3 一条方法性结论

样本里**能长期活下来的门禁都只做一件事**：检查某个东西是否还存在（文件、路径、命令、索引项）。凡是想检查「文档写得对不对」的机制，最后都退化成人工审查。所以 8.4 的八条门禁全部是存在性与唯一性检查，没有一条判断文字质量。

## 13. 轮次记录

### Round 0（2026-10-18，规划仓对话）

- **议题**：新项目仓库放哪里、目录怎么规划、技术栈选什么、适不适合 Arco Design、面向社区协作者的文档结构怎么设计。
- **结论**：仓库独立 → 单仓 monorepo → 无头内核 + 本地 Web UI，壳后置 → 运行时 Next.js static export → 不用 Arco（当时的依据是一篇社区调查文章，Round 2 已用 registry 数据精确化）。
- **产出**：未落文档（用户要求「本次只讨论」）；创建空目录 `E:\project\code\photography-site-builder`，0 条目、无 `.git`。
- **遗留**：组件库结论待展开；i18n 尚未提出。

### Round 1（2026-10-18，组件库与 i18n 补充）

- **议题**：① 用户澄清「想知道的是业界有没有比 Ant Design 更适合这种东西的组件库」；② 新增硬要求 i18n；③ 建立本文件作为滚动架构文档。
- **讨论要点**：
  - 用 registry / 官方 changelog 复核上一版说法：Arco 2.66.18（2026-10-12）仍在发补丁，但大版本 2.67.0-beta.0 停在 2025-04-14；React 19 靠 issue 逐个补 → D-006 结论不变，理由更硬。
  - 补齐版本事实：AntD 6.6.6（v6.0.0 2025-11-21，默认 CSS 变量、默认支持 React 19）；Mantine 9.7.2；Base UI 1.9.0；shadcn CLI 4.22.0（已 Base UI / React Aria / Radix 三轨 + Tailwind v4）；TanStack Table 9.3.1 / Virtual 3.14.21；pragmatic-drag-and-drop 4.0.0；RHF 7.90.0 + zod 4.6.7；zustand 5.0.15；Tiptap 3.32.0；Electron 44.9.0。
  - 推翻上一版的一处建议：`dnd-kit`（最后发布 2024-12-05）→ `pragmatic-drag-and-drop`。
- **结论**：D-007 采用三层分工（行为基元 Base UI + 数据件 TanStack/pragmatic + 外观自研）；不引入 AntD / Mantine / Semi 作为基座；同时补 D-005（i18n 硬约束）与第 6 节约定。
- **未决**：P-01 待用户确认；P-02～P-04 待评估。
- **下一轮议题（当时记为 Round 2，因插入组件库调研，顺延为 Round 3）**：项目架构设计细化、组件库或自研方案的落地验证、仓库结构与包边界、项目文档设计（对标 Cherry Studio 等知名开源项目）。**用户要求暂不启动**。

### Round 2（2026-10-18，组件库深挖与反证）

- **议题**：用户要求上 GitHub 与社区论坛调研组件库选型经验，做对比分析并给出最终应采取的方案。
- **执行**：四路并行只读调研（GitHub + npm 指标 14 库 × 11 字段；中文社区经验；英文社区经验；9 个同类产品源码依赖核对），全部结论落到 5.10。
- **推翻/修正 6 处**：dnd-kit「已停更」（实为经典线冰封 + 新线 0.5.1）、Semi「已停更」（GitHub release 停更但 npm 2.104.0 + 12 周 85 提交）、Base UI「1.0 稳定」（须用新包名 `@base-ui/react`，旧名停在 RC）、TanStack Table（已在 v9）、Park UI（仓库名与包名都错，剔除）、Ghost Admin（已迁 React + Radix）。
- **新增证据**：i18n 自带 locale 计数（antd 76 / Semi 57 / Arco 84 / Mantine·Base UI·Radix·shadcn 均 0）；样式交付方式（antd CSS-in-JS 48 依赖 vs Mantine 212 个静态 CSS vs Base UI 零 CSS）；自研外观公开工期基线 ~43 人日 / 8–9 周；AntD 强定制黑箱的一手 bug（#56603）与 i18n 静默失效（#56003、#57753）；9 个内容/CMS 后台无一使用 antd/MUI/Mantine，antd 反例全部集中在低代码/数据表后台。
- **改判**：Base UI 方案加权分 3.80 → 3.50（维护分下调），与 AntD 持平、Mantine 3.65 最高；据此明确**分数不可用于定案**，改用 5.10.3 硬约束比对 + 5.10.6 同页 A/B 验证。
- **结论**：主路线不变（行为 Base UI + 数据 TanStack + 外观自研），但把 `packages/ui-primitives` 封装升为必需、拖拽降级为「按钮+键盘优先」、Mantine 保留为受控例外；AntD 触发条件不变。
- **未决**：P-01 待用户确认；新增 P-06（是否执行 2–3 天同页 A/B）待拍板。

### Round 2 收口：用户拍板（2026-10-18）

用户回复「AB 方案我觉得可以，A，A」，即三项全部取 A，已落入决策表：

- **P-01 = A** → 三层分工定案，D-007 由「建议」改为「已定」。
- **P-06 = A** → 执行同页 A/B（Base UI 三层 vs AntD 6 封装，各复现 W06 作品列表 + 批量操作栏），新增 D-009，待排期。
- **Q2 = A** → 帧排序「按钮 + 键盘」优先、拖拽降为增强，新增 D-010。
- **Q3 = A** → Mantine 仅作「批量维护 / 审计看板」单路由受控例外，新增 D-011。

> 注意：P-06 取 A 意味着**外观层尚未最终锁定**。D-007 锁的是「不引通用库作基座」这一结构判断，A/B 锁的是「自研外观 vs AntD 封装外观」哪个更省摩擦。A/B 结果出来前，`packages/ui-workbench` 只做与库无关的部分（布局、令牌、媒体容器）。

### Round 3（2026-10-18，顶层架构与目录设计）

- **议题**：仓库内目录与包边界、Studio 技术形态、用户项目目录契约、规格归属、开源协议——即第 7 节「待建」与第 8 节「未定」的落地。
- **已在正文给出方案（不等拍板即可执行）**：`docs/` 六分层 + 顶层三件套、包边界门禁的四条方向规则、用户项目目录 `manifest + content + assets + .drafts + .git` 的骨架。
- **待用户回答的六项**（已带推荐）：P-03 规格归属、P-02 Studio 框架、包粒度、预览架构、用户项目目录契约、开源协议。
- **结果（第一轮）**：Studio = **Vite + React**（D-012）；预览 = **compose/runtime 是库、两个 app 是壳**（D-013）；包粒度 = **保持细分、不合并**（D-014；当时记作 12 包，后由 D-040 定为 13 包）。另三项用户表示「没听懂问的是什么」——是提问措辞的问题，分别给出通俗解释后重问。
- **结果（第二轮）**：规格 = **迁入产品仓 `docs/specs/` 唯一权威**（D-008 转已定）；用户项目目录 = **要 `project.json`**（D-015）；协议 = **AGPL-3.0 + CLA**（D-016，用户原话是「比较想保护版权」，据此把诉求翻译为「防止闭源分叉」）。
- **沉淀**：第 7 节补 7.1（包边界四条门禁）与 7.2（用户项目目录契约）；第 8 节从「未定」改为完整结构 + 四条硬规则（逐条对应规划仓暴露的四个实际问题）。
- **本轮教训（保留给后续轮次）**：涉及「仓」「契约」「协议」这类有歧义的词，先给一句定义再提问；用户不选任何选项而写「没明白」时，说明问题本身没问对，不是用户不了解。

### Round 4（2026-10-18，首版范围、多语言产物与原型资产）

- **议题**：P-07 首版范围、P-04 多语言地址策略、P-05 产品名、changesets；以及「另一个对话已把 v06 原型全部画完，这些原型该怎么处理」。
- **拍板**：P-07 = 两者都做（D-017）；P-04 = 每语言独立产物（D-018）；P-05 = 首版前再定、统一占位作用域（D-019）；changesets = 使用（D-020）。
- **原型结论**：见第 10 节。核心判断是「代码留规划仓，只把状态矩阵、精选像素基准、25 对象登记表三样搬进产品仓」；v06 冻结，引用带 commit，禁止搬代码。
- **衍生待决**：P-08（地址池是每语言一份还是跨语言共享）——D-018 的直接后果，尚未定。
- **风险提示**：D-017 把首版范围定到原型全部 41 屏，是本次所有决策里最大的一项。若不在阶段 A 结束时做一次范围复核，最容易演变成「骨架铺完了、链路还不通」。

### Round 5（2026-10-18，地址池归属、文档体系与运行时架构）

- **议题**：P-08 地址池归属；顶层架构如何参考同类与著名开源项目；AI 协作文档如何参考 Cherry Studio。
- **拍板**：P-08 = A 每语言独立取名（D-021）。
- **实证一（相邻开源项目顶层结构）**：`gh api repos/<owner>/<repo>/contents` 读 payload / keystatic / sanity / tinacms / directus 五个仓，结论三条——① 5/5 都按「能否发 npm」划分，但 app 类目录命名各不相同（`app/` `dev/` `dev-projects/` `examples/`），`apps/` 是少数派；② 只有 payload 做到内核零 React 零 Next（`packages/payload` 依赖仅 commander/busboy/dotenv 等，UI 在 `@payloadcms/ui`、框架适配在 `@payloadcms/next`、CLI 是单 bin），这是「无头内核」最硬的同行先例；③ 五个项目的配置**全是需要编译的 TS/TSX**，唯一的机器可读产物是 `tina-lock.json` 与 `payload-types.ts`——反证本项目选 `project.json`（D-015）是对的，因为 Skill 与 agent 必须能免编译直读。
- **实证二（Cherry Studio 文档体系，实读 `E:\project\code\cherrystudio`）**：它不是多文件体系，而是「一文件 + 硬门禁」——`AGENTS.md` 是 0 字节符号链接指向 225 行的 `CLAUDE.md`；红线几乎都落到脚本（`verify-doc-structure.ts` 24 项封闭域集、`verify-doc-frontmatter.ts` 的 `sources` 逐条存在性校验、`gen-doc-index.ts --check`、`i18n:hardcoded:strict`）；ADR 由 `.agents/notes/` 承担但格式门禁未实现。**抄三条**：封闭域集、frontmatter `sources` 存在性校验、红线写成可跑命令。**不抄三条**：符号链接（Windows 需开发者模式，失败形态是「AI 读到空规则还照常开工」）、23 个 workflow（单人团队的提交会等 20 分钟）、双语文档配对（作者自己承认每改一次就欠一笔）。
- **产出**：§8 重写为 8.1–8.6（目录 / AGENTS.md 四件事 / 六条硬规则 / 八条门禁 / 四件不做 / 记录层边界）；新增 §11 运行时架构（四层边界、本机服务三条安全约定、worker 并发、事务与 Git 串行、`Result<T>` 失败模型、产物契约）；决策新增 D-022～D-024；待定新增 P-09（fixed vs independent）、P-10（包是否需要分组）。
- **实证三（6 个开源项目的 AI 协作文档横评，`gh api` 实测）**：next.js 只有一个 535 行的 `AGENTS.md` + 6 处嵌套 + 21 个 skill；supabase 的 4 个 `CLAUDE.md` 每个只有一行 `@AGENTS.md`；calcom 用 `agents/rules/` 47 个规则文件 + `_sections.md` 模板，结果 README 的 41 条链接里 1 条断链、2 个规则文件没被索引；biome 88 行纯路由 + 11 个 skill，并有 `lint_rule_docs.yml` 做文档-代码同源校验；TanStack Query 只有 10 行 AGENTS.md；shadcn 自用仓干脆没有入口文件。据此同日修订：薄适配改用转发、`docs/ai/` 默认不建、门禁扩到 8 条并按 `paths:` 限定触发（D-025）。
- **未完成**：P-09、P-10 待用户拍板。
### Round 6（2026-10-18，参考台账收口与落地顺序）

- **议题**：把三路调研（5 个项目顶层结构、Cherry Studio 文档体系、6 个项目 AI 协作文档横评）从「读过了」变成「写进决策」；收口发版与包分组；给出建仓顺序。
- **拍板**：P-09 = A changesets `fixed` 全包同号（D-026）；P-10 = A 平铺 `packages/<name>`，触发线写死为「超过 15 个包或出现第二个消费方」才分组（D-027）。
- **产出**：新增 §12 同行参考台账（12.1 采纳 17 条 / 12.2 明确不采纳 10 条 / 12.3 方法性结论）与 §7.3 落地顺序（阶段 0–3，每阶段带可执行验收）；P-02 从「待评估」校正为已拍板 B（D-012），消除与 §4 的自相矛盾。
- **方法性结论**：样本里能长期活下来的门禁都只做「存在性检查」，凡是想检查「文档写得对不对」的机制最终都退化成人工审查——所以 8.4 的八条没有一条判断文字质量。
- **一条自我修正**：Cherry Studio 的文档体系原本被我判断为「重门禁」，实读后确认它是「一文件 + 硬门禁」，真正可抄的是把红线写成可跑命令，而不是照搬 23 个 workflow。
- **下一步**：进入阶段 0 建仓（骨架 + 入口四件 + 门禁八条 + 12 个空包），验收为 `pnpm install && pnpm check` 全绿且断链能被抓出。

### Round 7（2026-10-18，不建仓，先把准备做全）

- **用户决定**：暂不建仓，先把准备工作讨论清楚、准备全了再动手；工具链选 **ESLint + Prettier**（P-11=B → D-028）。
- **一项实测发现（改变了工具链结论）**：`typescript-eslint@8.71.2` 的 peer 是 `typescript >=4.8.4 <6.1.0`，而 `typescript` latest 已是 `7.0.2`，且 typescript-eslint 无 9.x。也就是说「最新 TS + 类型感知 lint」目前根本组合不起来。若不查这一下，阶段 0 会在 `pnpm install` 时就撞墙，而且错误信息（peer 警告而非报错）很容易被忽略到 CI 才炸。
- **产出**：D-028（工具链与版本锁定）+ §14 建仓前准备清单（G-01～G-12，三批）。
- **判断**：准备工作的真正瓶颈不是「还有多少没写」，而是**谁依赖谁**——数据模型不定，目录契约就写不实；目录契约不定，产物契约与诊断表都没有落点。所以 §14 按依赖排批次，而不是按重要性。

### Round 8（2026-10-18，三份草案与跨文件对账）

- **用户决定**：先写三份草案（G-01 数据模型 / G-02 目录契约 / G-08 产物契约），再回来讨论草案里的问题，看哪些能当场解决。数据模型按 PRD 的模块建模（M03/M04/M05/M08 优先）。
- **做法**：G-01 我自己写（它决定另外两份的形状），G-02 与 G-08 并行派子代理写，两份草案都要求「与 G-01 逐字对齐、不重复定义、单列待确认表」。
- **产出**：`docs/specs/data-model.md`（341 行）、`docs/specs/project-layout.md`（231 行）、`docs/specs/build-output.md`（357 行），加 `docs/specs/README.md` 索引。
- **对账发现的三处真冲突**（不是笔误，是设计没定）：
  1. §7.2 的示意树还有 `content/features/`，而 G-01 把站点级设置收进 `project.json` —— 两处都自称权威。
  2. §11.6 写「根下 `site-manifest.json`」，隐含单语言；但 D-018 要求每语言可单独上传，单传一种就丢了自证。
  3. 页面落盘形态（`about.html` vs `about/index.html`）从未被决定，却同时影响相对路径深度、子路径部署和撤回时的文件清理。
- **处理**：新增 D-029（清单每语言一份 + 根 `build-index.json`）、D-030（`<slug>/index.html`）、D-031（`assets/originals` 不进 Git），并回改 §7.2 与 §11.6。**教训**：草案的价值不在文本量，而在于它能逼出「两份文档都自称权威」的地方——这类冲突靠通读发现不了，只能靠让两个作者各自写一遍再对账。
- **草案待确认项的收口（同日）**：24 条里 4 条被上述决策接管、14 条按技术默认定、5 条经用户拍板（D-032 正文多语言结构留、D-033 图片 4 档且不生成 legacy JPEG、D-034 旧地址页保留 2 次、D-035 草稿保留期做成设置项）。至此三份草案**全部可冻结**，冻结后改动必须走 ADR。用户对草稿保留的答复是「支持设置 14 / 30 / 不自动清理」——把决策做成可配置项，而不是替用户选一个天数。

### Round 9（2026-10-18，冻结三份契约，进度权威迁出本文件）

- **用户决定**：立即冻结；结论回写正文；G-03 + G-04 一起写、G-05 并行。
- **冻结动作**：三份草案 `status: frozen`、标 v1.0、加冻结提示（改动必须开 ADR）、「待确认」节改名为「已关闭的待决项」，并逐条写上结论（技术默认由起草者裁定、产品项引用 D-032～D-035）。
- **冻结前抓到的最后一类问题**：两份草案里还有 5 张「用空格对齐、没有竖线」的伪表格（建模原则、不变量、四件事、迁移约定、反例清单、待决项），渲染出来全是对齐错乱的文本。已全部转成标准 Markdown 表格并全仓扫描。**教训**：子代理回传「表格已校验」时，它校验的是自己以为的格式；冻结前的最后一道工序必须是实际的结构检查，不能只看它自报。
- **结构决定**：进度不再记在本文件。新建 `docs/ROADMAP.md` 作为「现在在哪、下一步做什么」的唯一权威，本文件只留设计与决策（§2 决策、§11 运行时、§14 准备清单）。理由：一份 830 行的设计文档不适合承担「今天该干什么」，两处记进度必然分叉。
- **并行的两份**：G-03 + G-04（诊断 code 表 + 检查规则，强耦合故合给一个作者）与 G-05（模板契约，无上游依赖）。

### Round 10（2026-10-18，批 2 的前三份：诊断、检查、模板契约）

- **任务**：按用户要求「G-03 + G-04 一起写，G-05 并行」产出三份契约草案。
- **过程事实**：并行派出的子代理全部没有回传可用内容（会话内既无错误也无产物），三份文件最终由主会话直接写成。**教训**：把「并行」当默认解法时，必须同时准备「主会话自己写」的兜底路径；子代理的「已派发」不等于「有产出」，不能据此安排后续依赖。
- **产出**：`diagnostics.md` 210 行（47 个 code / 10 个段）；`checks.md` 153 行（23 条规则分四级）；`template-contract.md` 207 行（10 个封闭插槽、6 种页面 kind、12 条加载校验、换版式三条兼容性检查）。**收口后按 ADR-0001 裁决**：`diagnostics.md` 371 行 / 45 code / 10 段，`checks.md` 267 行 / 12 条规则，`template-contract.md` 348 行 / 6 次版本冲突已消解。
- **新增的两个判断**：
  1. **诊断表是冻结后第一次修订**：写模板契约时发现需要独立的 `template` 段（15 个 code）。借 `page`/`build` 段表达会让外部 agent 无法区分「内容错了」与「模板不合契约」。已按 v1.1 追加，只增不改。
  2. ~~**模板首版不允许带代码**（T-Q01）~~ → **已被 ADR-0002 推翻：允许 `renderer.mjs`，但必须跑在受控沙箱里**。当时的理由（五套预设全部纯声明式）仍然成立，只是不再作为禁令。一旦允许 `renderer.mjs`，就必须同时回答「能读什么、能写什么、超时怎么办、能不能联网」——那是整套沙箱设计，不该和首版一起开工。
- **换版式不丢内容的落地**：不是承诺，是三条会拒绝切换的检查（contractVersion、layouts 覆盖、accepts 覆盖）。**丢内容的「成功切换」是最坏的失败**，所以宁可拒绝。
- **同路径并行覆盖事故**：两条线各写了一遍同一批文件（`diagnostics.md` 出现 30 条与 47 条两版、`checks.md` 12 条与 23 条两版），最后由主会话逐条比对裁决。已开 [ADR-0001](adr/0001-diagnostic-code-set-and-template-segment.md) 记录：采用 30 条版、新增 `template` 段 15 条（合计 45）、模板检查并入 CHK-10 保持 12 条规则、放宽 `Diagnostic.params` 到 `string[]`/`boolean`、`severity` 统一 `warning`、`§6.4` 地址分池被 D-021 取代。**教训**：并行写必须按文件分领地，同一路径两个人写一定会互相覆盖，且覆盖是静默的。

### Round 11（2026-10-18，七条拍板与三份规格冻结）

- **用户拍板**（原话顺序：允许；引入第五个 scope assets；保存级保持 warning、发布级升级为阻塞并带 `reason: previously-published`，不新增 code；要新增；按你推荐的来；按你推荐的来；按你推荐的来）：T-Q01 允许脚本、C-Q02 第五个 scope、C-Q01 发布级升级、C-Q03 新增导航诊断、C-Q04 双档哈希、C-Q05 区分过期与失败、T-Q05 不提供降级。
- **落盘**：新建 [ADR-0002](adr/0002-release-blocking-scope-assets-and-template-sandbox.md)（7 条决定 + 后果 + 被取代的表述 + 验证方法）；本文件加 D-036～D-038（脚本沙箱、五 scope、发布阻塞语义）；`diagnostics.md` / `checks.md` / `template-contract.md` 三份转 `frozen`，正文里的「待确认」小节改为「已关闭的待决项」并逐条写结论。
- **连带的数**：诊断 code 45 → 46（新增 `page.nav_missing_translation`）；`checks.md` 的 CHK-06 改双档、CHK-12 的 scope 集合 4 → 5；`template-contract.md` §12 从「第二阶段开放」改为「首版即开放」。
- **判据**：`docs/specs/` 六份文件全部 `status: frozen`，待拍板 0 条。阶段 0 与阶段 1 的内核闭环由此具备开工条件；Studio（G-07 + G-09）与 Skill（G-06）仍缺，但不挡内核。
- **教训（本轮最值得记的一条）**：七条拍板里有四条是「按推荐值走」，看起来像走过场，实际每条都会改一份冻结文件。批量确认时必须把「这条改了哪份文件、改完谁要重跑」写在同一张表里，否则「同意」之后没人知道该动哪里——ADR 的 §3.1 就是为此存在的。

### Round 12（2026-10-18，G-06 / G-07 / G-09 三份补齐与包结构收口）

- **任务**：用户要求「一起补齐」三份剩余规格，并选定「先把新目录补到 AI 能自足」的选项 A。
- **产出**：`docs/specs/skill-commands.md`（392 行 / 11 节 / 21 表）、`docs/architecture/packages.md`（446 行 / 9 节）、`docs/dev/testing.md`（345 行 / 13 节）。目录 `docs/architecture/` 与 `docs/dev/` 为新建。
- **包结构收口（ADR-0004 + D-040）**：用户拍板「恢复 `i18n`、13 包」。落盘时发现 13 不是「12 + 1」，而是三处既有偏差一起收口：`address` 并入 `core-schema`、`ui-primitives` + `ui-workbench` 合并为 `ui-kit`、`checks` 从 `validation` 拆出，另加 `templates` / `site-runtime` 从壳收窄为包。§7 的仓库树因此重写。
- **会话锁语义（ADR-0003 + D-039）**：`.lock` 在四个必填字段外允许 `mode` / `sessionId` / `task` 三个可选字段，缺省视为 `process`。理由是 Studio 必须能区分「AI 正在改」（该等）与「上次崩溃的残留」（该解），否则用户会在 AI 还在写时手动解锁，形成双写。
- **命令面（D-041）**：「skill-cli 只做三个命令」读作**阶段 1 的落地范围**，命令面本身是 5 条业务命令 + `session` 组；资产导入走 `psb init --assets <dir>`（只入 `Asset` 不建 `Work`），不另开 `asset add`。
- **三份契约的待确认项**：G-06 的 S-Q01～S-Q07、G-07 的 P-Q01～P-Q07、G-09 的 TS-Q01～TS-Q10 全部裁决，分别记录在 ADR-0003 / ADR-0004 与各文件正文。
- **冻结与冲突回写（同日）**：三份补齐后逐条核对，修掉四处「规格与决策互相打架」——`project-layout.md` G2-11 的记录形状补上 ADR-0003 的三个可选字段（原表还是空格对齐的伪表格，一并改回竖线表）；`ARCHITECTURE.md` §7.3 的「只做三个命令」与验收句按 D-041 改写；D-039 的必填字段此前误写成 `heartbeatAt` / `mode: human|ai`，已改为 `host` / `mode: process|session`；ADR-0005 的会话子命令（`acquire`/`release`）与五位退出码表改为以 `skill-commands.md` 为真源（`begin`/`status`/`end`/`force-unlock` + 七值 0–6，删掉不存在的 `--fail-on-warning`）。三份规格 `status: frozen`。
- **教训**：三份子代理文档的「未消解的差异」一栏这次立了功——`i18n` 缺席、`templates` 身份、库壳错位都是它们自己发现的，不是我事后审出来的。**给子代理的任务书里明确写「发现不一致不要自己裁定，登记下来」比写「按规格执行」更有价值。**

### Round 13（2026-10-18，G-11 治理文件全套）

- **任务**：用户要求「先写完 G-11；建仓时随 `package.json` 一起写」（即 G-11 先做完，G-10 留到建仓同批）。
- **产出（17 个文件）**：`CONTRIBUTING.md`(151) · `GOVERNANCE.md`(169) · `CODE_OF_CONDUCT.md`(71) · `SECURITY.md`(74) · `LICENSE`(AGPL-3.0 全文 235 行) · `.github/CODEOWNERS`(19) · `.github/pull_request_template.md`(40) · `.github/ISSUE_TEMPLATE/{bug_report.md,feature_request.md,config.yml}` · `docs/contributing/{style,commits,review}.md`(107/98/75) · `docs/dev/release.md`(130) · `docs/contributing/cla-signees.md`(37) · `docs/records/README.md`(41) · `README.md`(66)。
- **裁决（七处冲突）**：① `pnpm check` 不含文档门禁，文档门禁是独立命令 `pnpm docs:check`（与冻结的 `testing.md` §10 一致），`AGENTS.md` / `README.md` / `CONTRIBUTING.md` 三处错口径同批改正；② 文档路径引用统一用反引号，门禁第 1 条只校真实 markdown 链接（`package.json` 等未建文件因此不会断链）；③ 分支类型六种 + `release`/`hotfix` 属发布流程（`release` 仅 Owner 建），`CONTRIBUTING` 不重复 `GOVERNANCE` §6 的七种；④ 进度权威只有 `docs/ROADMAP.md` 一处，不另建 `STATUS.md`（否则又是双写）；⑤ 「9 份冻结契约」按实际落点表述为「`docs/specs/` 下 7 份 + `docs/architecture/packages.md` + `docs/dev/testing.md`」；⑥ `CODE_OF_CONDUCT` 不采用 Contributor Covenant 全文，改为 5 条行为准则 + 处理流程；⑦ `CLA` 用「评论签名 + `docs/contributing/cla-signees.md` 一行」的轻量形式，不接第三方机器人。
- **新增决策**：D-042（`main` 单一主干 + PR squash；`release/*`、`hotfix/*` 仅 Owner；分支类型六种），并**明确与规划仓的 `--no-ff` 是有意分歧**——那个仓多会话并行需要看合并拓扑，本仓单人 + AI 会话以回退粒度优先。
- **遗留**：G-10（工具链与版本锁定）与 G-12（性能预算）随建仓 / 阶段 0 补；`docs:check` 的具体八条实现与 `scripts/check-agent-docs.mjs` 属阶段 0 代码。

### Round 14（2026-10-18，G-10 工具链与版本锁定先行成文）

- **任务**：用户要求「把 `docs/dev/toolchain.md`（G-10）单独写出来」——先成文过目，配置文件留到建仓生成。
- **产出**：`docs/dev/toolchain.md`（305 行，`status: frozen`，14 节）：§2 运行时（Node 24.11.1、`engines` 区间、`.node-version`）、§3 包管理器（pnpm 12.14.0 的三条实测理由）、§4 版本清单（按语言工具 / 内核运行时 / 界面 / 站点运行时 / 后置五组，逐条写「为什么是这个版本」）、§5 单点映射、§6 依赖准入六问与禁用清单、§7 升级纪律（安全 7 天 / patch+minor 季度 / major 走 ADR）、§8 已知不兼容、§9 Windows 约定、§10 落成文件、§11 CI 与本地一致、§12 不做什么、§13 改动流程、§14 阶段 0 验证清单。
- **本轮的实测结论（写进 §8.1 / §8.4）**：`typescript-eslint@8.71.2` 的 peer 是 `typescript >=4.8.4 <6.1.0`，而 `typescript` latest 已是 **7.0.2**、无 9.x 稳定线 → TS 锁 **6.0.3**，升级触发条件是「typescript-eslint 发 9.x 且 peer 支持 7」。另发现 `@types/node` 的 minor 必须 ≤ 运行时 minor（latest 是 26.6.5，本项目锁 **24.11.2** 对齐 24.11.1），否则出现「TS 编过、运行时炸」。
- **与既有决策的关系**：把 D-028 的十项锁版从「一条决策」扩成「一份可执行规范」，未改任何既有版本值；新增的只是 `@changesets/cli@3.0.3`、`@types/react(-dom)@19.3.0`、`@tanstack/react-virtual@3.14.21`、`react-hook-form@7.90.0`、`zustand@5.0.15`、`yaml@2.9.1`、`sharp@0.35.5`、`execa@10.1.1` 这几条清单项。
- **遗留**：配置文件（`package.json` / `pnpm-workspace.yaml` / `.npmrc` / `.node-version` / `.gitattributes` / `.editorconfig` / `tsconfig.base.json` / `eslint.config.mjs` / `prettier.config.mjs` / `ci.yml`）随阶段 0 建仓生成；G-12 性能预算仍在阶段 0 末。

### Round 15（2026-10-18，阶段 0 仓骨架落地）

- **任务**：用户拍板「现在建仓，本轮只做基座」，范围 A1–A8 必做、B9/B10 建议同批、C 明确不做（zod schema、project-io、media、git-service、templates、UI、Electron、G-12、部署、发 npm、第二套组件库）。
- **产出（在 `feat/stage-0-baseline` 上按步切分提交）**：仓级五件（`.gitattributes` / `.editorconfig` / `.gitignore` / `.npmrc` / `.node-version`）· 根 `package.json`（`engines.node >=24.11.0 <25`、`packageManager pnpm@12.14.0`、7 个脚本）与 `tsconfig.base.json`（10 项必选开关，`noEmit` 放基座防误写盘）· 15 个工作区空壳（13 包 + `apps/studio` + `apps/site-runtime`，每包三样：exports 白名单 / tsconfig / `export {}` + TODO 指向 packages.md 小节）· `eslint.config.mjs`（flat + `projectService` 类型感知，react 两插件只对 studio）· `prettier.config.mjs` · `packages/.dependency-cruiser.js`（13 条禁止规则，违规信息带 F 编号）· `tests/contracts/boundaries.test.ts`（exports / files / sideEffects / 包名 / process 白名单）· 两个门禁负例自测 · `scripts/check-agent-docs.mjs`（§8.4 第 1/2/5/7/8 条）· 单 `.github/workflows/ci.yml`（`scope` 先算变更集，`docs` 只跑文档门禁，`check` 在 ubuntu + windows 各跑一遍）· `.changeset/config.json`（13 包同组 `fixed`）+ 首个 changeset。
- **验收结果**：`pnpm install --frozen-lockfile` 通过（16 个 workspace 项目）· `pnpm check` 全绿（typecheck + lint + deps:check + format:check + 32 个测试）· `pnpm docs:check` 五条全绿 · 三条反例均在门禁上当场失败后复原（exports 改 `"./*"` → 契约测试 3 例红；core-schema 写 `import '@psb/checks'` → F4 + 未声明依赖两条红；AGENTS.md 写不存在路径 → 规则 2 红）。细节见 `docs/records/2026-10-18-stage-0.md`。
- **与冻结件的四处偏差（不改冻结件，记账在此）**：① npm scope 用用户拍板的 `@psb/`，而 `docs/architecture/packages.md` §4 的示例写的是 `@psb-placeholder/`——两者都是「非正式产品名」的占位作用域，语义一致，正式化时再走 ADR；② 两个 app 与 `packages/site-runtime` 撞名，app 的包名用 `@psb/site-runtime-app`；③ devDependencies 只装 12 个，**未装** `@playwright/test` / `husky` / `lint-staged`（toolchain §4 是依赖白名单，不是必装清单；阶段 0 没有 e2e 与 git 钩子，装了会腐烂）；④ `docs/dev/toolchain.md` §14 是 `frozen`，本轮没有就地打勾，验收结论只写进 records。
- **踩到的三个坑**：① dependency-cruiser 18 的 `forbidden` 里 `couldNotResolve` 不能和 `dependencyTypes` 同组（会报一长串 `oneOf` 必填错误），且 `workspace` 不是合法 `dependencyTypes` 值；② 文档门禁第一版先剥掉行内代码再去反引号里找路径，**规则 2 因此一次都没真正校验**，是它的负例测试当场抓出来的；③ PowerShell 双引号里给 `git commit -m` 转义引号会被截断成 pathspec 错误，提交正文一律改用单引号。
- **教训**：负例测试的价值在本轮兑现了——它抓到的不是「门禁会不会失败」，而是「门禁根本没在检查」。凡是写「校验」的脚本，配一条反例再交付，顺序不能反。
- **遗留**：G-12 性能预算；`.github/CODEOWNERS` 与 `.github/ISSUE_TEMPLATE/config.yml` 的 `@OWNER` / `OWNER/REPO` 占位（缺真实 GitHub 账号与仓库地址）；`feat/stage-0-baseline` 尚未合入 `main`（D-042 要求走 PR）；F5 分层矩阵与 F8 类型造假两条门禁等阶段 1 有真实依赖边再补。

### Round 16（2026-10-18，阶段 1 六工作树并行落地与汇流）

- **任务**：用户要求把阶段 1 的第一批实现拆成六个互不干扰的工作树并行推进（`E:\project\code\Photography` 下带大写字母后缀的目录），各树只写自己的目录，越界处写成文档而不是猜。做完后回到主会话汇流。
- **产出（六分支 + 汇流）**：`core-schema-A`（zod 形状、地址纯函数、诊断 code 常量、`Result` 别名与类型测试）· `i18n-ui-tokens-B`（文案目录与 `createTranslator` / `missingKeys`、36 个令牌名与 `tokens.css`、窄化门禁一条）· `media-C`（`sharp` 探测与派生、内容寻址命名、档位阶梯、哈希）· `project-io-git-service-D`（`ADR-0008` 的能力注入、锁、原子写、索引与摘要、真实 Git 命令与错误映射）· `checks-validation-E`（判定器与校验器、诊断构造与文案）· `gates-infra-F`（补全 `check-agent-docs.mjs` 第 3/4/6 条、F5 分层矩阵与 F8 检测、生成 `docs/README.md` 索引）。
- **汇流结果**：六个分支按 `A → D → F → E → B → C` 顺序合并进 `feat/stage-0-baseline`；合并前把 B/C 未提交的收尾各自补成一个提交；`pnpm install` 重链后 `pnpm check` 全绿（36 个测试文件、478 个测试）、`pnpm docs:check` 八条全绿。
- **裁定（14 条，`ADR-0009`）**：派生档位阶梯（D-045）、诊断参数命名与 code 复用（D-046）、令牌计数以 §7.1 为准（D-047）、i18n 目录与缺键行为（D-048）、跨包只走包名（D-049）、`core-schema` 只管形状（D-050）、失败模型两层（D-051）、跨包类型唯一来源与五处副本限期回填（D-052）、门禁盲区写进 §3（D-053）、保留字 12 词（D-054）、真实 Git 用例迁夹具层（D-055）、`CheckInput` 可选扩展（D-056）、`NavigationItem.slug` 待修订（D-057）、日期与轮次口径（D-058）。
- **同步改动的冻结正文**：`build-output.md` §7 档位一行、`packages.md` §3 门禁段与 §5.10 令牌计数、`template-contract.md` §9 诊断 code、`diagnostics.md` §4.2 参数命名——共五处，逐处对照见 `ADR-0009` §4。
- **教训**：① 六个分支里唯一「门禁生效」的证据是 F 的门禁在 D 新增 `ADR-0008` 之后拒绝过——索引过期真的会红；② 让各树把越界项写进文档而不是就地绕，汇流时 29 条待拍板一次收口，比事后 grep 六份 diff 便宜得多；③ 分支并行不等于合并无痛：`i18n` / `ui-tokens` 两处 `src/index.ts` 与两份 record 都冲突过，冲突解法统一取「两边都要」。
- **遗留**：五处跨包类型副本的回填（阶段 2 第一批第一条）、`git-service` 夹具层搬运、`CheckInput` 与 `NavigationItem.slug` 的契约修订、`.github` 两个 `OWNER` 占位。
- **收口（同日补记）**：`feat/stage-0-baseline` 以**快速前进**并入 `main`（保留六个 `merge:` 提交，D-042 同日补「本地多树汇流保留合并节点」例外），六个工作树目录随即删除。并行流程本身写成 `docs/dev/parallel-worktrees.md`；`AGENTS.md` 新增 §8，把「一轮结束必须把边界阻断与待拍板项写进本分支文档并提交」定为硬规则——这条直接来自本轮 29 条越界项全靠文档才收得住的教训，写进文件是为了下一个会话不必重新发明。
- **收口（同日再补记）**：`ADR-0010` 把「地址保留字」从「四个未裁定项之一」变成一条硬决定（D-059：唯一来源是 `core-schema/src/address-reserved.ts`，12 词、不可自定义），核实过程顺带发现原清单根本不在契约点名的地方、而是写在 `checks` 里且是另一组系统目录词；`ADR-0011` 则推翻 `ADR-0009` §3.8 的半句（D-060：`tsc` 与 `vitest` 也读源码），因为阶段 1 没有 `dist`，P1 回填跨包引用会当场 `TS2307`。两条都是「先把地基修平再动下一批」的成本，比让 P1 的智能体在墙前猜便宜。

### Round 17（2026-10-18，阶段 1 第二批 P1「收口」，单工作树）

- **任务**：按 `docs/ROADMAP.md` §4.3.2 的 P1 收口——把跨包共享形状与常量收进 `core-schema`，让 `pnpm check` 的六条判据同时成立。**这一段必须单树**，因为它改的是六个包的 `import` 面（并行树在这里只会把冲突推迟到合并）。
- **产出（6 个提交，`feat/a-core-schema-consolidation`）**：`121e97a` 接 `@psb/source` 解析；`a8dbf63` 把 46 条 code 表与保留字收进 `core-schema`；`88db16f` 四个包的 `Diagnostic`、五处 `DiagnosticTarget`、`LockInfo` 收敛到 `core-schema`（各包加 `workspace:*` 依赖）；`3e1c913` 删掉保留字覆盖口子（D-059）；`5317cef` 真实 Git 用例迁夹具层（D-055）；`c33622a` 工作树手记。
- **主会话补的四件事**（都不在该树写范围内）：① A-01 裁定后改 `packages/.dependency-cruiser.js` 的 `conditionNames`（`@psb/source` 必须排第一，否则门禁先命中不存在的 `dist`，4 条误报）；② `ADR-0012`（D-061）把冻结正文与已拍决定对齐八处，包括 `Result` 移出 G1、`checkAddressFormat` 改 `boolean`、`LockInfo` 改 re-export、`Conclusion` 两处不再重述字段；③ 按 `checks.md` §5 补上 `Conclusion` 类型；④ 三份包内过时待拍板记录标成已裁定。
- **结果**：`pnpm check` 37 个测试文件 482 个测试全绿（含 `deps:check` 的 63 模块 138 依赖 0 违规）、`pnpm docs:check` 八条全绿；六条完成判据逐条 grep 通过（跨包引用 10 处、形状定义只剩 `core-schema`、保留字覆盖口 0 命中）。以**快速前进**并入 `main`，工作树与分支删除。
- **教训**：① 手记里的 A-01 是「冻结的门禁配置不认新解析条件」，这类阻断只有真跑一遍才会发现——所以「每块跑 `pnpm check`」的规矩救的正是这一步；② 同一份形状写两遍（`Result` 进 G1、`Conclusion` 的字段在 `packages.md` 与 `ARCHITECTURE.md` 各写一份）会持续生产新的不一致，`ADR-0012` 的办法是「只留权威定义，别处只许指针」；③ 工作树把「不猜契约」执行到位：A-02～A-08 全部停在手记里等人裁，没有一处自作主张改冻结文档。

### Round 18（2026-10-18，G-12 性能预算冻结，主会话直写）

- **任务**：`ARCHITECTURE.md` §14 的十二项准备物里，G-12 是唯一还没写的一份；而 `template-contract.md` §11 第 12 条已经引用「性能预算」（诊断 code `template.style_budget`）——引用了一个不存在的权威。站长本轮直接拍板四个数字并要求「现在就写」，于是本轮不开工作树，主会话直接写契约。
- **产出**：新建 `docs/specs/performance.md`（108 行，`status: frozen`）；`ADR-0014`（D-063）；`docs/specs/README.md` 的 G-12 行从「未写」转冻结，并补齐 §6 决策表里从 ADR-0007 起就断掉的八行；`ARCHITECTURE.md` §14 状态从「11 项已就绪」改为「12 项全部就绪」。
- **四个预算与一条关键切分**：导入 50 张 ≤90s（只含原图复制 + sha256 + 元数据 + 480 档缩略图）、单图派生 ≤2s（完整 ≤4 档）、内存峰值 ≤1GB、预览首屏 ≤1.5s。**B-01 与 B-02 不叠加**——不把「导入」与「完整派生」混成一个端到端数字，否则 `50 × 2s = 100s` 会与 90s 直接打架。超上限 110% 阻塞发布（110% 是因为同机三次测量噪声约 ±8%），且**不许靠调大预算达标**。
- **测量口径进契约、实测值进记录**：基准机 4 核 / 8GB / SSD / Windows 11；`performance.now()` 三次取中位数；内存取 RSS 采样 + Electron `app.getAppMetrics()` 合计；预算不在 `pnpm check` 里跑（CI 机器差异会让阈值变成假红灯），落地形态是本机脚本 + `docs/records/`，脚本排到 P3 渲染链之后。
- **教训**：① 一个「被引用的空权威」能藏很久——模板契约引用了性能预算，而预算文件不存在，直到清点 §14 才发现；写契约时凡出现「见某预算/某表」，都要顺手确认那个文件真的存在。② `docs/specs/README.md` §6 的手工决策表从 ADR-0007 起就停了，而自动生成的 `docs/README.md` 只给标题不给「影响面」——手工表不会有人替你更新，改 ADR 时要一起改。③ 预算给两个数字时先问「它们是不是同一个工作量」，这次 B-01/B-02 的切分就是被这个问题逼出来的。

### Round 19（2026-10-18，阶段 1 第二批 P2「`templates` 契约级实现」，单工作树）

- **任务**：`packages/templates`（L3）从空壳做到契约级实现——`TemplateManifestSchema` + 10 个插槽封闭集、`loadTemplate` 的 §11 十四条顺序校验、`scanStyles`（`postcss@8.5.30`）、`checkSwapCompatibility`、`resolveTemplate`、`collectPresetFiles`，外加 `apps/site-runtime/templates/` 下两套真实预设数据。单树：链头，`compose` 在等它的 `TemplateBundle`，没有第二棵树可并。
- **产出（6 个提交，`feat/c-templates`）**：`c1683c6` schema、插槽封闭集与诊断构造；`545030e` §11 十四条顺序短路加载 + postcss 静态扫描；`7a3f975` 换版检查、预设 digest 清单、`resolveTemplate` 与公开面；`38c9859` `editorial-black` / `full-frame` 两套预设数据；`9467377` 8 个测试文件 97 条用例（§11 逐条正反例 + 两套预设的真实目录用例）；`1da91a2` 工作树手记。`packages/templates/src` 11 个文件、总计 28 个文件 +3257/−5，未碰任何冻结文档与根配置。
- **主会话裁定的四条**（手记 A-01～A-04）：A-01 补 `packages.md` §5.5 的可选 `builtinTemplatesDir` 并订正 P-Q01 对预设数据位置的表述（D-064；手记以为契约没写内置根，其实 `template-contract.md` §3.2 写明在 `apps/site-runtime/templates/`，真正的缺口是「根怎么进函数」）；A-02 允许 `templates` 直接依赖同版本 zod（D-065，改 `toolchain.md` §4.2 的 owner 与 §5.5 依赖行）；A-03 warning 级发现不走 `Result`，成功路径用 `scanStyles` 复算（D-066，§5.5 补「两处装配约定」）；A-04（schema 用 `z.partialRecord` 让第 6 条在校验层报出）只记录、不改契约。
- **结果**：先 `git merge main` 把 Round 18 的文档并进来，再补 `ADR-0015`（D-064～D-066）与四份文档同步；`pnpm check` 45 个测试文件 579 个测试全绿（`deps:check` 73 模块 182 依赖 0 违规）、`pnpm docs:check` 八条全绿。以快速前进并入 `main`，工作树与分支删除。
- **教训**：① 工作树「不猜契约」执行到位——三条待拍板全部停在手记里；但手记的自我诊断也会错（A-01 说「契约没写内置根」，实际 §3.2 写了），**主会话核实时要回到契约原文，而不是相信手记的问题描述**。② 冻结正文里的「旧表述」（P-Q01 的「收内置 5 套预设数据」）不会自己跟着后来的契约走，每轮收口要顺手 grep 一遍相关关键词。③ 一条 `Result` 装不下 warning 这件小事，暴露的是「失败容器」与「发现容器」的分工——在两态失败模型下，warning 必须是可查询的独立入口，而不是塞进返回值。

### Round 20（2026-10-18，阶段 1 第二批 P3 前置「渲染链契约收口」）

- **任务**：在 P3（`compose` + `site-runtime`）开工前，先把两包共用的契约缺口收口。三份只读调研（契约一致性、`build-output.md` 细读、仓库现状）共发现 **12 项矛盾**，其中 7 项高优先级：`Scope` 四值 vs 五值、`basePath` 无字段只有引用、`ComposedSite` / `RenderedPage` 等共享形状全仓无定义、`PageArtifact.bytes` 回填无归属、`moved-alias` / `withdrawn` 的 address 来源未定。不先裁，P3 的树第一步就要在「不猜契约」红线前停下。
- **产出**：新建 `docs/adr/0016-render-chain-contract-closure.md`（D-067～D-073）；同步 `build-output.md`（十处）、`data-model.md`（`withdrawn` + `basePath`）、`template-contract.md`（§9 basePath）、`packages.md`（§3 L6/L7、§5.8/§5.9 依赖与公开面、`finalizeManifest`）、`toolchain.md`（§4.2 React 例外）、`packages/.dependency-cruiser.js`（两包 allowed）、`ARCHITECTURE.md`（§2 + §11.6 五类）、`ROADMAP.md`、`docs/specs/README.md` §6。切分是：能靠正文订正解决的进 D-067，需要新字段/新形状的进 D-068～D-070，依赖与工具链口径进 D-071/D-072，构建期时序进 D-073。
- **同日 P3 工作树已就位**：`git worktree add E:\project\code\Photography\render-chain-D -b feat/d-render-chain`，`pnpm install --frozen-lockfile` 后基线 `pnpm check` 全绿（45 个测试文件 579 个测试）；提示词待合同步合入 `main` 后再发。
- **教训**：① 最贵的缺口不是「写错了」而是「被引用但从未定义」——`ComposedSite` 在 `packages.md` 的签名里出现多次，全仓却没有一行字段表；冻结之后要按「下游读者能不能只靠契约写代码」通读一遍。② 同一个概念出现两套口径（`Scope` 四值 vs 五值）通常意味着某次 ADR 只改了表格没改正文，收口时用 grep 找同名词比读全文可靠。③ 契约矛盾要**先裁定再开工**，把这些留进工作树手记会让树在第一天就停下来等主会话，汇流成本高于提前一天的调研。

### Round 21（2026-10-18，阶段 1 第二批 P3「渲染链」单工作树与汇流）

- **任务**：单工作树 `E:\project\code\Photography\render-chain-D`（分支 `feat/d-render-chain`，起点 `ddb0fb8`）把 L6 `compose` 与 L7 `site-runtime` 从空壳做到可跑通整条构建：共享形状、引用闭包、五类指纹、manifest 骨架与回填、插槽填充、路径与 srcset、React 渲染入口、`node:vm` 沙箱、minimal 夹具与集成用例。
- **树的产出**：9 个提交（`64b1017` → `3be92fa`），57 文件、+5905/−18；`pnpm check` 57 文件 / 690 用例 / 24.5s 全绿；工作区干净。手记 `docs/records/2026-10-18-D-工作树手记.md`（192 行）列 A-01～A-24 二十四个待裁点。
- **主会话裁定**：新建 `docs/adr/0017-render-chain-integration.md`（D-074～D-083）——`compose` 不接模板束（D-074）、`SlotAssignment` 归 `site-runtime`（D-075）、补四个诊断 code 46→50 并放宽 `missing_layout` 的 `targets`（D-076）、沙箱定 `node:vm` 并明确它不是安全边界（D-077）、目录计数（D-078）、`usedBy` 用产物 id（D-079）、导航由 `compose` 投影（D-080）、`toolVersion` 由调用方注入（D-081）、i18n 条数由契约表推导（D-082）、四处正文订正（D-083）。同步 `diagnostics.md`（§6 四条 + 总数）、`template-contract.md`（§12）、`packages.md`（§5.8/§5.9 与计数）、`testing.md`（§4.2 + 50 条）、`build-output.md`（`usedBy`）、`data-model.md`（`basePath` 读盘落实现）。
- **结果**：汇流后 `pnpm check` 全绿并 ff 并入 `main`；P3 工作树与分支删除。
- **教训**：① 树交回的 24 条里，真正需要「新决定」的只有 5 条（D-074/075/076/077/078），其余是「正文没写清 → 实现只能猜」——下一轮提示词要显式要求树**先读契约再写代码**，并把「契约未写」与「契约矛盾」分开记。② 借码是最容易在汇流时被漏掉的一类：测试全绿、行为正确，只有对照 `diagnostics.md` 段表才看得出「文案会指向错对象」；今后汇流检查单加一条「新增诊断 code 与段表逐一对照」。③ `node:vm` 与 `worker_threads` 的分歧说明**契约里的实现细节会随时间过期**，冻结正文应只写「约束」不写「机制」，机制挪进 ADR。

### Round 22（2026-10-18，阶段 1 第二批 P4「Skill CLI」单工作树与汇流）

- **任务**：阶段 1 的最后一段——把 `packages/skill-cli` 从空壳做到命令面可跑：`init` / `check` / `build` / `session` 组、信封与退出码、读盘层与 `CheckInput` 装配、`.lock` 语义、`bin` 入口。单工作树 `E:\project\code\Photography\skill-cli-E`（分支 `feat/e-skill-cli`，起点 `a8bbca5`）。
- **树的产出**：6 个提交（`b1969fd` 渲染器数据面改 `ComposedPage` 全量 JSON、`672d1d3` 信封/参数/锁、`a654a7b` 读盘层与检查装配、`0d3b6f6` 五条命令编排、`7ce8fca` 74 条命令契约用例、`91112b4` 手记），32 文件 +6914/−19；`pnpm check` 62 文件 / 779 用例全绿；冻结正文零改动。手记 `docs/records/2026-10-18-E-工作树手记.md` 列 E-01～E-24 二十四个待裁点。
- **主会话裁定**：新建 `docs/adr/0019-skill-cli-integration.md`（D-085～D-099）——首页豁免 CHK-01（D-085）、`skill-cli` 零第三方依赖（D-086）、公开面自有类型（D-087）、结论装配归 `skill-cli`（D-088）、规则时机进 `checks`（D-089）、`inputs` 口径（D-090）、产物事实由读盘层注入（D-091）、`force-unlock` 回显口径（D-092）、frontmatter 归 `project-io` 并用 `yaml@2.9.1`（D-093）、`assetFiles` 未接（D-094）、未声明语言走诊断（D-095）、`bin` 与验收脚本排阶段 2（D-096）、`build-index.json` 字段（D-097）、`locked` 载荷可空（D-098）、产物派生图路径规范化（D-099）。同步 `skill-commands.md` §3.4、`packages.md` §5.2 / §5.6 / §5.7 / §5.9 / §5.12、`ARCHITECTURE.md`、`ROADMAP.md`、`AGENTS.md`、`docs/specs/README.md`。
- **结果**：汇流后 `pnpm check` 63 文件 / 792 用例、`docs:check` 八条全绿；ff 并入 `main`，P4 工作树与分支删除。阶段 1 的内核闭环到此完成。
- **教训**：① 手记里最值钱的不是「卡在哪」，而是「实现与正文互斥」的那几条——E-01（YAML vs JSON）、E-20（锁读不出来）、E-15（产物图路径）都是照契约写就对、照直觉写就错的点，下一轮提示词要直接要求「先读契约再写代码」。② 「契约未写」不要用假实现补：`assetFiles` 没接就写清楚不触发，比造一份空壳数据让检查通过更安全（D-094）。③ 冻结正文自相矛盾时（D-098 的两条），订正要**同时**给出退出码与载荷口径，只改一半等于把矛盾挪到下一层。

### Round 23（2026-10-18，阶段 1 收尾轮：三样本夹具与 G-12 测量脚本）

- **任务**：阶段 1 的最后三件账外物——`typical` 夹具、`broken/*` 样本、G-12 测量脚本与首条基线。用户明确定序：先收完阶段 1，再进阶段 2（Studio）。
- **调研先行**：两个只读子代理分别扫 `docs/dev/testing.md` §3.3 / §4 与 `E2E-01`～`E2E-10`（典型夹具）和 `K-10` / `F-09`～`F-15` 逐条列出故障夹具需求；主会话读 `diagnostics.md`、`project-layout.md`、`project-io` 与 `media` 的实现，按「`testing.md` §4.4 表里已有、且现有 `check` 能报出来的」锁定六个 case：`missing-original` / `sha-mismatch` / `dup-slug` / `cover-not-in-members` / `missing-layout` / `schema-too-new`。
- **夹具**：`tests/fixtures/typical`（27 文件：`project.json`、`content/{assets,collections}.json`、四个 `content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP00{1..4}.md`、11 张 8×8 PNG 原图与 8 张派生图、`themes/<preset>/template.json` 与 `styles/`）与 `tests/fixtures/broken/` 六个一项目一故障的样本目录（每个目录只坏一处，随附 `<case>.expected.json` 写清该报的 code、severity、params 与 `note`，与 `testing.md` §4.4 表逐条对齐）。全部夹具直接进 Git，不写生成脚本（订正 `testing.md` §4.1）。
- **验收入口**：`pnpm fixtures:verify` → `tests/gates/fixtures.test.ts`（8 passed / 1 skipped；`sha-mismatch` 因检查输入还没有哈希通道而 `it.skip` 并写清升级条件）。夹具里每一项断言都指向某条 code，`typical` 必须零诊断——这两条是把「夹具」变成「契约回归」的关键。
- **G-12 测量**：`scripts/measure-performance.mjs`（壳：起 vitest 子进程、读 `PERF_RESULT` JSON、打印人读摘要；`WINDOWS` 上需 `shell: true` 才能跑 `pnpm exec`）、`scripts/measure.vitest.config.mjs`（独立 config，`test.include` 只含 `tests/perf`，不进 `pnpm check`）、`tests/perf/measure.test.ts`（B-01～B-04 分项、单项失败不拖整体、三次取中位数、结果写 `/tmp` 临时文件再交壳）。根 `package.json` 加 `perf:measure`、`fixtures:verify` 两个脚本；根 `vitest.config.ts` 排除 `tests/perf/**` 防止被日常门禁带跑。
- **首条基线** `docs/records/2026-10-18-perf-baseline.md`：基准机 i9-14900HX / 32 核 / 31.6GiB / NVMe SSD / Windows 11 / Node 24.11.1；B-03 内存峰值 137.3MB（预算 1GB，通过）；B-01 / B-02 / B-04 依赖导入、派生、预览服务三条还没实现的链路，记 `not-measurable` 并写明升级条件；另测两条工程参考值（内核进程内 `check` 15.5ms、`build` 141.2ms，不含 pnpm 启动与类型检查）不进预算。
- **结果**：`pnpm check` 65 文件 / 800 用例全绿，`docs:check` 八条全绿；三份冻结正文订正（`testing.md` §4.1 / §4.2 / §4.6、`performance.md` §3 测量口径两处澄清）落 `ADR-0020` / D-100。
- **教训**：① 夹具不是数据是契约回归——每一项断言都必须指向一条 code，否则它只是「程序能跑」的另一份证据。② 测量脚本的第一价值不是数字，是「让不可测项显式记为不可测」：B-01/B-02/B-04 若强行测空壳会给出假绿色。③ 子代理做只读调研（两份需求清单）与主会话做实现并行，是对的省时方式；但两份清单的合并必须由主会话对照实现做一遍，因为「规格要求」与「现有代码能报」不是一回事。

### Round 24（2026-10-18，阶段 2 第一波：Studio 壳 + 本机服务 + ui-kit）

- **任务**：按 `docs/dev/studio-wave-plan.md` 做阶段 2 第一波——一个共享脚手架提交（`apps/studio` 的 Vite/React 依赖、`vite.config.mjs`、`docs/architecture/studio-http.md` 九路由契约、ui-kit 契约桩），然后三棵工作树并行：A `ui-kit` 组件、B `apps/studio` 本机服务、C 界面壳。用户要求「先在这个对话里做前置提交，再开三棵树并给提示词」。
- **脚手架**：`dedac72`（studio 依赖与 Vite 入口、F2 门禁拆成 studio→site-runtime 与 site-runtime→studio 两条单向规则、`studio-http.md` 冻结九路由与三条安全约定）+ `de4545b`（ui-kit 15 组件契约桩 + `toStudioCssTokens`）。三棵树各建工作树并跑基线，均 800 通过 / 1 跳过。
- **三树交付**：A（`feat/a-ui-kit`，4 提交，15 组件真实实现 + 30 单测）；B（`feat/b-studio-server`，7 提交，8 路由 + SSE + 39 测试，`apps/studio` 声明四个内核包依赖）；C（`feat/c-studio-shell`，5 提交，三栏壳 + 5 页面 + 31 单测，`VITE_MOCK` 与真 HTTP 两态）。三棵树都写了自己的手记并列出待拍板项，均未 merge / push。
- **汇流与 Wave 1b**：`main` 依次 `--ff-only` 并入 A、`--no-ff` 并入 B 与 C；`pnpm install` 后 `pnpm check` 80 文件 / 900 用例全绿。随后补预览链路：`/api/state` 增加 `works`/`pages` 只读列表；`vite.config.mjs` 的 dev 反代（读 `.studio/session.json`、补 `x-psb-token`）；`studio-http.md` §1 记令牌注入、§3 记 state 列表；`read.test.ts` 增列表断言。`pnpm typecheck` 与 `tests/unit/studio` 70 条全绿。
- **裁定**：三份手记的十项待拍板（内核包依赖、列表载荷、dev 反代、SSE 令牌形态、ConfirmDialog Portal、诊断跳转回退、测试助手可见性、`.studio/`、revision、构建进度）全部落 `ADR-0021` / D-101～D-110；明细路由与逐语言进度留给 S4。
- **S4 收口（同日补记）**：启动入口落成——`apps/studio/src/server/main.ts` + `scripts/serve.mjs` + 根脚本 `pnpm studio`（`ADR-0021` D-111）；实测 `POST /api/open` → `POST /api/build` → `GET /api/preview/zh-CN/` 返回 `<title>首页</title>`，`/api/state` 的 `works` 5 条 / `pages` 4 条，无令牌均 `401`。e2e 冒烟的「服务 + Vite dev + 令牌注入」编排留到 Wave 2 前置（D-112），`pnpm test:e2e` 仍为 0 用例。
- **教训**：① 三棵树并行时手记文件名会撞（A 与 C 都按 `<日期>-<字母>-工作树手记.md` 起名并各自改名），说明「手记带树标识」要在提示词里写死，不能只靠 AGENTS §8 的模板。② 界面要的「列表」与服务要的「内容路由」是两件事：前者进 state 投影，后者各自一条路由，混在一起会让 state 变成第二个内容接口。③ 反代放 Vite 而不是服务端，是为了同源；令牌补在代理层是唯一不把它写进 URL 的位置。④ 服务端入口用 Vite 的 SSR 加载器是「零新依赖」与「不改构建步骤」约束下的自然解；`node --experimental-strip-types` 无法重写 `.js` 说明符，这条约束值得在新增入口时复用。

### Round 25（2026-10-18，阶段 2 第二波：素材导入 + 作品编辑）

- **任务**：按 `docs/dev/studio-wave-plan.md` §8 做第二波——先由主会话提交共享面（`7f22629`：`studio-http.md` §3 三条新路由 `/api/import/scan`、`/api/import/apply`、`/api/content/work/:id`，以及 `/api/save` 的 body 键与回执），再开两棵 feature 树并行：A `features/import`（扫描、导入队列、导入页）、B `features/work-editor`（作品编辑页、frontmatter、正文保存、诊断）。共享面（路由表、AppShell、i18n 表）只由主会话改。
- **两树交付**：A（`feat/w2-a-import`，5 提交，HEAD `aaff74f`，22 条新测试）：`/api/import/scan` 回 `directory/files/mime/duplicateOf/imported`，`/api/import/apply` 在锁内复制原件、整份重写 `assets.json`、为单图建作品，导入页接 `onImported`。B（`feat/w2-b-work-editor`，5 提交，HEAD `50b2437`，23 条新测试）：`GET /api/content/work/:id`、`/api/save` 写正文、`#/works/:id` 编辑页与诊断面板。
- **汇流与契约对齐**：`main` 依次 `--no-ff` 并入 A（`d875684`）与 B（`1e18cd5`），唯一冲突在 `StudioApp` 同时接 `onImported` 与 `onWorkSaved`（取并集）；B 按提示词示例用了 `{ content, body, path }` 与 `invalid-state`，汇流时按冻结契约改成 `{ id, frontmatter, body }` 与 `precondition` / `not-found`（`ADR-0022` / D-113），类型、mock、界面与测试同步。另补启动预检：`serve.mjs` 用 `INIT_CWD` 解析 `--project`，`startStudio` 先 `isProjectRoot`，缺 `project.json` 退出 2（D-116）。
- **门禁**：`.tsx` 测试纳入 vitest 与两份 tsconfig（D-114）；`apps/studio` 增 `@psb/media` 依赖（D-115）；`pnpm check` 84 文件 / 950 通过 + 1 跳过，`pnpm docs:check` 8 条规则全绿；两棵工作树与分支删除。
- **教训**：① 提示词里的「示例形状」会被当成契约复刻——以后提示词只引用路由表与字段表，不写示例载荷；② 两棵树同时改 `StudioApp` 这类共享壳文件必然冲突，共享面归属要在脚手架提交里先写死，树只接 props；③ `pnpm --filter` 会把 cwd 换成包目录，任何「相对路径参数」都要用 `INIT_CWD` 解析并在启动前校验目标——错位置留下的会话文件比启动失败更难查。

### Round 26（2026-10-18/19，阶段 2 Wave 3 夜间推进：六片串行）

- **任务**：按 `docs/dev/overnight-brief.md` 用一个智能体夜间串行推进 Wave 3。S1 e2e 冒烟、S2 预览收口、S3 坏文件容错、S4 界面双语文案四片各自交付并记 `ADR-0023`（D-120～D-122）/ `ADR-0024`（D-123～D-125）；S5 接上阶段 1 转来的 `assetFiles` 欠账（D-094），设计落 `ADR-0025`（D-126～D-128）；S6 只读 Git 时间线进概览页。分支 `feat/w3-overnight` 共 7 笔提交。
- **S5 的三处实质修正**：① `core-schema` 的 `AssetArtifactSchema.files` 升序校验由严格 `<` 改非严格 `<=`——`build-output.md` §7 要求每档固定 webp+avif 双格式，同 `w` 双文件是契约常态，严格升序会把契约自己要求的形状判非法（实测任何导入素材的构建都 `internal`）；② `skill-cli` 的 `copyAssets` 源回查键带 format——原来只按宽度，同宽 webp/avif 在 Map 里后写覆盖先写，dist 的 avif 产物装进 webp 字节（独立评审发现，stash 对照实证：撤修复即红）；③ 端到端断言按 D-099 产物路径口径修正，并把「产物可取」升级为响应体 sha256 与清单 `files[].sha256` 比对（预览路由 content-type 按扩展名取值，测不出字节错拷）。
- **门禁**：`pnpm exec vitest run tests/unit/studio/server` 9 文件 68 用例全绿；`pnpm test` 88 文件 966 通过 + 1 跳过；`pnpm typecheck` 与触达文件 eslint / prettier 均绿；完整 `pnpm check` 与 e2e 留汇流验收。
- **汇流验收（主会话，2026-10-19 晨）**：分支终态 `pnpm check` 89 文件 975 通过 + 1 跳过、`pnpm test:e2e` 1 passed、`pnpm docs:check` 8 条规则全绿；`--no-ff` 并入 `main`（`eefd333`），另补 `98df4a8` 把 D-120～D-127 落进决策表、D-094 标为已落地。合并后 `main` 复跑 `pnpm check`（89 文件 975 + 1 跳过）、`pnpm docs:check`、`pnpm test:e2e`（1 passed，6.4s）全绿。复核期间有一次未复现的 `pnpm check` 失败（07:52），此后连续 5 次全量运行全绿，按偶发记录在 `ADR-0025` §4，不当作已解决。
- **教训**：① 冻结契约的排序约束要对照正文读——「按 `w` 升序」在「每档双格式」的语境下只能是非严格读法，实现先写、测试后锁，就把误读固化成了两层；② 端到端断言只查「能取到」不查「字节对」时，搬运类 bug（错拷、串档）全部漏网，凡有内容指纹可比对的地方就直接比指纹；③ 「导入即发布」（自动给导入作品分配地址）是产品语义变化，本轮按待拍板处理、未替产品决定。

### Round 27（2026-10-19，阶段 2 Wave 4 单树连续推进：素材库 + 组照 + 合集树 + 页面编辑）

- **任务**：按 `docs/dev/wave4-brief.md` 用一个智能体在单树 `feat/w4-solo` 串行推进 Wave 4 六片：S1 服务端读写面（`/api/state` 增 `assets` / `collections` 只读投影、`/api/content/asset/:id` 详情与 usage 反查、work 建/删、page 读、collection 建/删）、S2 素材库（只读网格 + 搜索筛选 + 引用详情侧栏）、S3 组照（素材库多选建组、成员有序编辑、设封面、解散）、S4 合集树（树形增删改移，`CollectionSummary` 按该活文档 §5 流程先补 `workIds` 再实现）、S5 页面编辑（只改 `title` / `intro` / `inNavigation` / `withdrawn` 四键，正文 `body` 特权不开放）、S6 收尾（e2e 素材库冒烟、收尾报告与本轮记录）。判断落 `ADR-0026`：D-129～D-135 七条树内判断 + §2 其余实现判断逐条收录；§3 八项契约/行为悬置点待拍板（失败信封 `paths`/`children` 形状、precondition `reason` 词表、save 的 `parentId` 跨条目约束、page 补丁 `body` 特权、批量 usage 通道、`WorkSummary.memberCount` 口径、`PageSummary` intro 摘要、组照编辑标题输入去留）。
- **门禁（分支终态，收尾轮实跑）**：`pnpm check` 退出码 0（tsc 通过、eslint 0 问题、depcruise no dependency violations（185 modules, 646 dependencies）、prettier 通过，Test Files 97 passed (97) / Tests 1080 passed | 1 skipped (1081)）；`pnpm docs:check` 8 条规则全过；`pnpm test:e2e` 2 passed（5.7s，原作品链路冒烟 + 素材库冒烟，双服务 4319/4320）。待汇流验收。
- **要点**：素材库只读（浏览与引用反查不写盘）；组照成员顺序 = `members` 数组顺序，移出封面成员回落 `null`（跟随首张）；合集删除不级联（只删自身，有子给 `has-children` 拒删）；「导入不发布、用户分配地址后进闭包」口径维持（`ADR-0025` 待拍板项）；`docs/specs/*.md` 冻结集全程未动。
- **教训**：任务书不是契约——brief S1 写的 `GET /api/library` 路由与 §5.6 的 `@testing-library/react` 都与实际交付面/依赖白名单不符，实现以契约为准并逐条记进日志偏差；e2e 冒烟的断言数字以夹具实况为准（素材 11 份，不是任务书写的 5 张）。

### Round 28（2026-10-19，阶段 2 Wave 4 拍板落地：page body 特权 + 服务端环校验 + `/api/library` 聚合路由）

- **任务**：站长对 `ADR-0026` §3 八项待拍板逐项定夺后，在 `feat/w4-solo` 单树内当日落地（D-136）：① page 补丁开放 `body` 键（`studio-http.md` §3 注改「work 与 page 双 kind」，页面编辑器加正文 Markdown 编辑区随同一笔 `POST /api/save` 提交）；② collection 换父加服务端跨条目校验（`invalid-parent` / `parent-cycle`，界面拦截保留互为兜底）；③ 新增 `GET /api/library` 聚合路由（素材带 usage、组照作品带 memberCount，`?kind=` / `?q=` 服务端过滤；素材网格「被引用」与作品列表「组照 · N 张」的 N 次轻量 GET 由此消掉）；④ `PageSummary` 增 `intro`（`Localized<string>` 原样投影，页面列表显示简介摘要）；precondition `reason` 词表八 token 固化进 `ADR-0026` §3，其余四项（信封 `paths`/`children` 形状、组照标题编辑保留、两笔过期报告提交不改写等）为追认/记录。
- **门禁**：`pnpm check` 退出码 0（tsc 通过、eslint 0 问题、depcruise no dependency violations（185 modules, 649 dependencies）、prettier 通过，Test Files 97 passed (97) / Tests 1092 passed | 1 skipped (1093)）；`pnpm docs:check` 8 条规则全过；`pnpm test:e2e` 2 passed（原作品链路冒烟 + 素材库冒烟，双服务 4319/4320，4317 未触碰）。待汇流验收。
- **要点**：契约改动全部由拍板记录背书（`studio-http.md` §3 三处：state 行 `intro`、新路由行、`body` 注改写），`docs/specs/*.md` 冻结集仍未动；「schema 管形状、precondition 管语义」的分工未破——非 ULID 的 `parentId` 仍走 `schema` 失败，跨条目校验只认 ULID 形状的 id；usage 反向查询提公共函数，`asset/:id` 与 `/api/library` 一处实现。
- **教训**：拍板项落地先定「校验归谁」再写实现——服务端环校验若抢了形状校验的活，既有契约测试（非 ULID → schema）会立刻咬住；既有的失败口径测试是变更面的第一道探测器，动行为前先读它。满载跑测时 F-GIT-02（git-service 并发保存超时）再次偶发，单独重跑全绿后复跑全量通过，仍按既有偶发口径记录、不改那些测试。另一条：界面侧（`src/ui/**`）不 import Node 侧内核包——mock 为复用 `ID_PATTERN` 引了 `@psb/project-io`，浏览器 bundle 随之拉进 `node:fs`，e2e 两条全挂（页面白屏），改本地同式常量后恢复；一个正则的复用不值得一条跨端依赖边。

### Round 29（2026-10-19，阶段 2 Wave 4 汇流验收）

- **任务**：把 `feat/w4-solo` 以 `--no-ff` 并入 `main`（`09d74cb`，父 `1fbe4b3` / `bddd6d6`），独立复跑三门禁并核对交付面；按 `ADR-0026` §4 的清单由主会话把 D-129～D-136 落进 `ARCHITECTURE.md` §2 决策表，同步 `ROADMAP.md` §2 / §4.4 / §5，删工作树与分支。
- **门禁（合并后 `main` 实跑）**：`pnpm check` 97 文件 1092 通过 + 1 跳过；`pnpm docs:check` 8 条规则全过；`pnpm test:e2e` 2 passed（8.9s，端口 4319/4320，4317 未触碰）。与分支终态同口径。
- **要点**：分支上的 Round 27 / Round 28 记录保留原样（历史不改写），验收结论与决策表回填在主会话；`ADR-0026` §2 的七条树内判断与 §3 八项拍板逐条对过，无悬置项。
- **教训**：本轮再次验证「任务书不是契约」——`wave4-brief.md` 里的 `GET /api/library` 与 `@testing-library/react` 都与当时契约/依赖白名单不符，执行侧按契约做并记偏差，汇流侧只需核对偏差是否被记录，不必重推实现。

### Round 30（2026-10-19，Wave 5 发布链路）

- **任务**：把 `feat/w5-publish` 以 `--no-ff` 并入 `main`（`047c0c2`，父 `c05a9fe` / `45cd5e7`），独立复跑三门禁并核对交付面；把 `ADR-0027` 的 D-137～D-143 落进 §2 决策表，同步 `ROADMAP.md`，清理工作树。
- **交付面**：7 笔提交、工作区干净。S1 `publish` 从 `not-implemented` 变真实现（`build-shared.ts` 抽出公共流水线，`ensureTrashDir` + `renameWithRetry` 治 Windows EPERM）；S2 `POST /api/publish` 同进程 `runPublish(noCommit)`、构建/发布共用单并发；S3 预览页发布面板；S4 `POST /api/template` 换版（`checkSwapCompatibility` 三条规则）；S5 页面模块上下移/删除（持原对象引用）；S6 e2e 5→10 条；S7 `ADR-0027`。
- **门禁（合并后 `main` 实跑）**：`pnpm check` 102 文件 1146 通过 + 1 跳过；`pnpm docs:check` 8 条全过；`pnpm test:e2e` 10 passed（9.2s）。
- **偏差记录**：① 树侧因 `tests/e2e/helpers.ts` 的 F-GIT-02 在 102 文件并行下耗时 5.26s 超过 vitest 默认 5s 而红（单跑 1.24s），改为 20s 显式超时（`bdf8500`）——是测试门限问题，不是行为缺陷；② 任务书 S2 写「body 可带 `allowPartial`」，冻结契约里发布无此参数，服务端只收空 body，已在 `wave5-brief.md` 就地标注；③ `--exclude` 只留档不摘除（D-139），是任务书范围裁剪，扩展条件写在 `ADR-0027` §5。
- **教训**：「跑得慢」也会让门禁红。用例的默认超时按单跑耗时设，遇到全量并行会翻几倍；跨 Git 子进程的用例应显式给足超时，而不是依赖默认值。

### Round 31（2026-10-19，阶段 3 规划与薄壳脚手架）

- **任务**：站长定「薄壳优先、深度随后」的方向后，把阶段 3 的第一切片切成可交给外部智能体的任务书并开树——写 `ADR-0028`（D-144～D-152）、补 `apps/desktop` 的架构位与 Electron 版本单点、让 Studio 的界面端口可由壳注入、写 `docs/dev/wave6-brief.md`、建工作树 `desktop-shell-A`。
- **拍板要点**：`apps/desktop` 作为第二个 app（不是包里的一片）；Node 24 起是真实最低版本（Node 22.18+ 才有稳定类型剥离）；壳不复制内核，以 `ELECTRON_RUN_AS_NODE=1` 拉起 `serve.mjs`，并另起 Vite 界面，端口都由系统/内核选；窗口只加载本机界面，`contextIsolation` + `sandbox`，preload 只开四个方法；壳不引第三方依赖；打包/签名/更新延后。
- **脚手架改动**：`apps/studio/vite.config.mjs` 读 `PSB_STUDIO_UI_PORT`（默认仍 4317，`strictPort` 不变）；`studio-http.md` §1 补壳的启动路径；`toolchain.md` §4.2 与 `packages.md` §2 补 `electron@44.9.0` 与 `apps/desktop` 行；`ROADMAP.md` §2 / §4.4 / §5 记 Wave 6。
- **门禁（脚手架提交前实跑）**：`pnpm check` 102 文件 1146 通过 + 1 跳过；`pnpm docs:check` 8 条全过。
- **未做**：壳本体（工作树里做）；打包、e2e 出壳、托盘/通知都排 v0 之后（D-151）。

### Round 32（2026-10-19，阶段 3 第一片：Electron 薄壳 v0）

- **任务**：在单工作树 `desktop-shell-A`（分支 `feat/w6-a-desktop`）按 `docs/dev/wave6-brief.md` 做薄壳 v0，主会话独立复验后汇流。
- **交付**：7 提交（HEAD `86c8533`），`apps/desktop` 落地 `src/main.ts`（点单例、菜单、窗口与外壳事件）、`preload.ts`（五个方法）、`session.ts`（内核回传端口、同源会话取 token）、`window-state.ts`、`open-path.ts`（拖拽与打开所在文件夹）、`smoke.ts`（无窗自检）；根命令 `pnpm desktop --project <dir> [--smoke]`；`apps/studio/vite.config.mjs` 的界面端口可注入是上一轮的脚手架。
- **独立验证**：`pnpm check` 106 文件 1169 通过 + 1 跳过（`tests/perf` 按设计不进 `check`，故 107 个测试文件中有 1 个不计）；`pnpm test:e2e`（Studio）10 passed 9.6s；壳冒烟 1.2s 通过（退出码 0、`.studio/session.json` 有 `token`/`port`）；`packages/skill-cli` 与 `packages/templates` 单跑 30 文件 125 通过。
- **汇流**：`--no-ff` 并入 `main` = `8fefaee`（父 `f195ca4` / `86c8533`）。
- **拍板补记**：D-145 的 mac 位留着不启用（v0 只做 Windows）；D-149 的「壳自选根目录」在 v0 = 必须显式 `--project` 或拖拽，不读上次；D-152 的桥面为五个方法（`openProject`/`currentProject`/`importPaths`/`revealInFolder`/`onProjectChanged`）。
- **未做**：打包 / 签名 / 自动更新（D-151）、托盘与通知、壳的完整 e2e、Vite dev 模式的外网可达收紧、`--smoke` 与 dev 代理同时开的端口双占风险（记在 `docs/records/2026-10-19-w6-report.md` §6）。

### Round 33（2026-10-20，阶段 3 第二片：桌面打包与生产模式）

- **任务**：在单工作树 `desktop-package-A`（分支 `feat/w7-a-package`）按 `docs/dev/wave7-brief.md` 把薄壳推进到可安装：生产界面同源静态、内核打单文件、electron-builder 出安装包、`app.isPackaged` 启动分支、打包冒烟；主会话独立复验后汇流。
- **交付**：7 提交（HEAD `789f472`）——S0 可行性探针、S1 内核 `--ui-dir` 同源静态、S2 esbuild 内核 + sharp 原生件、S3 electron-builder 配置与产物、S4 生产启动分支、S5 冒烟/ADR/报告、补记未实跑路径；新增 `apps/studio/src/server/static.ts`、`apps/studio/scripts/kernel-entry.mjs`、`apps/desktop/electron-builder.yml` 与四个构建/冒烟脚本；`docs/adr/0029-desktop-packaging.md`。
- **产物（实测）**：`release/win-unpacked/摄影建站工具.exe` 247,199,744 B、`release/摄影建站工具-0.0.0-x64.exe` 118,819,029 B、`摄影建站工具-0.0.0-x64-portable.exe` 118,563,170 B；`win-unpacked` 约 393 MB；签名状态 `NotSigned`；`resources` 布局 app.asar 36 KB / kernel ≈24 MB / ui 473 KB / templates 20 KB。
- **独立验证**：`pnpm check` 107 文件 1173 通过 + 1 跳过；`pnpm docs:check` 8 条全绿；`pnpm --filter @psb/desktop smoke:packaged` → PASS（会话就绪、无令牌 401、带令牌 200、界面 200）；合并后在 `main` 复跑同样数字。
- **汇流**：`--no-ff` 并入 `main` = `abca5c7`（父 `831c622` / `789f472`）；D-153～D-157 进 §2，`ADR-0029` 转「已接受」。
- **偏差（均记 ADR-0029 §3.4）**：根 `eslint.config.mjs` 加 `**/release/**` 忽略（不加则打包产物被 `eslint .` 当源码扫，`check` 必红）；内核入口放 `apps/studio/scripts/`（放 desktop 会触发跨 workspace 相对 import 门禁）；静态能力落 `routes.ts`/`index.ts`/`types.ts`/`static.ts`（必须挂在同一 `handleRequest`）；`--smoke` 只是标记、冒烟判定看会话文件与健康接口；生产界面只用 API 走通「导入 → 预览 → 发布」，未把 CDP 驱动界面入库；产物版本仍是 `0.0.0`。
- **未做 / 风险**：安装器未实跑（验收在 `win-unpacked` 上完成，NSIS/portable 只验证了构建产物）；打包包上的首次原生选择器与 `recent.json` 未复测；签名、自动更新、托盘通知、壳完整 e2e 仍后置；构建机对 `app.asar` 有只写句柄，需 `release/pkg-<n>` 镜像后再覆盖（本机工具链问题，`release/` 已 gitignore）；`apps/desktop/release-tmp/` 是被句柄占住的空壳，未入库。
- **生产构建补修**：`@psb/ui-kit` 的 CSS 在生产构建被 treeshake 丢掉（dev 不受影响），在 `apps/studio/vite.config.mjs` 设 `build.rollupOptions.treeshake: false` 恢复，CSS 6.78 KB、JS +10.5 KB（ADR-0029 §3.2）。

### Round 34（2026-10-20，阶段 3 第三片：桌面壳收口）

- **任务**：单工作树 `desktop-finish-A`（分支 `feat/w8-a-finish`）按 `docs/dev/wave8-brief.md` 完成安装器实跑、壳的 Electron e2e、托盘与「构建完成」通知、签名/更新决策草案与收尾；工作树交付后由主会话复验并汇流。
- **交付**：5 提交（S1 `ea619a1` / S2 `63303f3` / S3 `4468a1f` / S4 `5e13760` / S5 收尾）——新增 `tests/e2e/desktop-shell.spec.ts`、`playwright.desktop.config.ts`、`test:desktop`；壳加托盘、关窗到托盘、构建完成通知与单实例唤回；`scripts/make-icon.mjs` 产物进 `resources/icon.png`；`docs/adr/0030-desktop-signing-and-update-proposal.md` 草案；`docs/records/2026-10-20-w8-install-log.md` 与 `2026-10-20-w8-log.md`/`w8-report.md`。
- **S1 安装器**：Wave 7 产物静默安装 3 次均 exit 0（9,820 / 9,515 ms）；最终 S3 后产物 `release/pkg-2` 重新静默安装 exit 0（11,447 ms），安装目录 213 文件 / 411,456,347 B；首启无 `--project` 出现「选择项目文件夹」，取消后退出；`--project` 启动标题「摄影建站工具 · Studio」、health 401/200、state 4/5/2/11、build 202、preview 200（508 ms）；静默卸载 exit 0（796 ms + 约 6.5 s 收尾），安装目录、开始菜单、桌面快捷方式、HKCU 卸载键全清，用户数据（70 文件 / 13,778,827 B）与项目（48 文件 / 162,225 B）保留。
- **S2 e2e**：`pnpm test:desktop` 6 passed（23.9 s）——起窗与桥、`--project` 自动打开、CDP 真实拖拽经 `webUtils.getPathForFile` 扫描 11 张、reveal 根内放行/根外拒绝、单实例退出、托盘隐藏与第二实例唤回、构建完成通知。发布到默认 `test:e2e` 之外，本轮不接入 CI；`testing.md` TS-Q05 的 Windows runner 冒烟目标需另开 ADR 才能落地。
- **S3 托盘/通知**：关窗 hide、托盘「退出」才真退；`task.done` 成功且窗口不可见时发通知、点击聚焦；图标缺失/通知不支持时降级日志。e2e 用 `Notification.prototype` 桩记录 title/body，不弹真实 toast。
- **S4/S5 签名与更新**：`ADR-0030` 保持 `draft`（证书类型/预算、主体材料、私钥载体、发布渠道、版本策略均未拍板）；§2 只落 D-158～D-161，不引 `electron-updater`，产物仍 `NotSigned`。
- **最终产物**：`release/pkg-2/摄影建站工具-0.0.0-x64.exe` 118,853,101 B（SHA-256 `ddfa54a9…b363df`）、portable 118,597,243 B（`8a6cfe5f…31486c`）、`win-unpacked/摄影建站工具.exe` 247,199,744 B（`534c28b8…51cb7`）、`resources/app.asar` 41,433 B、`resources/icon.png` 34,218 B；三个二进制 `Get-AuthenticodeSignature` 均为 `NotSigned`。
- **门禁**：`pnpm check` 107 文件 / 1173 通过 + 1 跳过；`pnpm docs:check` 8 条全绿；`pnpm --filter @psb/desktop smoke` PASS（窗口标题「摄影建站工具 · Studio」）；`PSB_SMOKE_DIR=<repo>/apps/desktop/release/pkg-2/win-unpacked pnpm --filter @psb/desktop smoke:packaged` PASS（会话就绪、无令牌 401、带令牌 200、界面 200）。
- **汇流**：`--no-ff` 并入 `main` = `e50e552`（父 `8ff7b70` / `bb7f45b`）；主会话独立复跑——`pnpm check` 107 文件 / 1173 通过 + 1 跳过、`pnpm docs:check` 8 条全绿、`pnpm test:desktop` 6 passed（23.7 s）、`pnpm test:e2e` 10 passed（10.3 s）、dev smoke 与 pkg-2 `smoke:packaged` PASS；S1 在最终产物上独立重跑静默安装（9,537 ms、213 文件 / 411,456,347 B）与卸载（6,108 ms 后安装目录、快捷方式、注册表全清），三个产物 SHA-256 与 `NotSigned` 复核一致。
- **偏差 / 风险**：本机宿主锁住 `release/win-unpacked/resources/app.asar`，裸 `pnpm package` 报 EBUSY，最终产物用 `pnpm --filter @psb/desktop exec electron-builder --config.directories.output=release/pkg-2` 构建；`smoke:packaged` 新增 `PSB_SMOKE_DIR` 覆盖实际产物目录。真实系统 toast 的显示/点击与托盘右键菜单未自动化（不做全局输入）；原生选择器自动选中夹具仍未做成；SmartScreen 真实双击与 portable 首次运行未实测；装配版只验证了「安装 → 起窗 → API/预览 → 退出」，未在安装包里跑完整界面动作。

### Round 35（2026-10-20，阶段 2 深度三项：Wave 9 汇流验收）

- **任务**：单工作树 `studio-w9-depth`（分支 `feat/w9-depth`，基线 `bd11afb`）按 `docs/dev/wave9-brief.md` 补齐阶段 2 三项深度缺口：`--exclude` 真正摘除产物、用户模板清单与复制、页面模块字段编辑；不碰桌面壳/签名/自动更新，不新增诊断 code 与 e2e 条目。
- **交付**：7 提交——S0 `a0dac61`（`ADR-0031` / D-162～D-165，冻结正文按 ADR 最小条目改 `skill-commands.md` §5.4、`build-output.md` §1/§10、`project-layout.md` §2）、S1 `cb9f44f`（compose 排除通道、首页与悬空目录目标拒绝、CLI `--exclude` 接线）、S2 `1349648`（`listTemplates`、`/api/templates` 合并项目模板、`/api/templates/duplicate`、`TemplateSwapCard` 复制与打开目录）、S3 `3add338`（模块字段模型/视图/容器、`ApiFailure.issues`、服务端读回与字段级定位测试、既有 e2e 补字段断言）、S4 `80f4c6c` 收尾，以及主会话补修 `15613df`（失效 section 目标阻断保存）与 `ea4730d`（换位/删除时重映射目标下标）。主要范围：`packages/compose`、`packages/core-schema`、`packages/skill-cli`、`packages/templates`、`apps/studio` 服务端与页面编辑 UI、`tests/unit/**`、`tests/e2e/studio-smoke.spec.ts`。
- **S1 `--exclude`**：`ComposeInput` 增 `exclude`，闭包按排除后实体重算；被排除页不进 HTML/manifest/导航/地址，被排除作品从 follow/fixed/计数中过滤且专属素材不进 dist；首页排除 `usage`/2、未排除页 catalog 指向被排除页 `precondition`/2（复用 `page.catalog_target_missing`）；`publish-record.json` 七字段不变。新增/扩展 `closure.test.ts`、`compose-site.test.ts`、`publish.test.ts` 覆盖。
- **S2 用户模板**：`project-layout.md` 增可选 `templates/<id>/`；`listTemplates` 合并内置与项目、同 id 项目优先、无效跳过；`GET /api/templates` 列全部有效项目模板；`POST /api/templates/duplicate` 只从内置复制，`.lock` + 临时目录 + 校验 + 原子 rename，目标已存在于项目拒绝、允许同名覆盖内置（`shadowsBuiltin`）；`TemplateSwapCard` 支持复制与打开目录（浏览器模式隐藏后者），复制后刷新清单、不自动换版。
- **S3 模块字段**：模型层提供三类模块 typed 视图与 `update*`/`switchSourceMode`/catalog 条目增删移动；follow→fixed 切换按 compose 同序展开合集作品；section 目标序号只列本页 section 的模块下标，换位/删除按位置重映射，指向被删章节的失效值禁用保存并提示重选；gallery 无 intro（以 `data-model.md` §6.3 为准）；保存仍走 `POST /api/save` 的 page 顶层 `modules` 字段，失败沿用 `schema` + `issues[]` 且不写盘。
- **门禁（实跑）**：`pnpm check`——树内 S1 107 文件 1182 通过 + 1 跳过；S2 108 文件 1197 通过 + 1 跳过；S3/S4 108 文件 1219 通过 + 1 跳过。`pnpm docs:check` 8 条全绿。`pnpm test:e2e` 10 passed（9.9s，端口 4319/4320，4317 未触碰；e2e 仍 10 条，既有页面场景补「改标题 → 保存 → 重开仍在」）。主会话独立复跑：`pnpm check` 108 文件 / 1221 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（11.4s）；汇流后 e2e 暴露「下移模块」被新增保存拦截挡住（9 passed / 1 failed），补 `ea4730d` 后终验 `pnpm check` 108 文件 / 1223 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（10.3s）。
- **偏差 / 复核结论**：保存失败的 `errorKind` 沿用 `schema` + `issues[]`（与任务书草稿的 `precondition` 不同，保留）；模块数组走顶层 `modules` 而非 `body` 键（同一保存通道，无第二套协议）；任务书 S3 写 gallery 可编辑 intro，与冻结 `data-model.md` §6.3 冲突，按数据模型不提供；catalog 条目允许增删（保留）；section 失效目标由「只告警」改为「禁用保存 + 提示重选」，并由 `ea4730d` 保证合法编排不误伤；复制只支持内置源、项目内同名目标拒绝；悬空目录目标拒绝策略保留。详见 `docs/records/2026-10-20-w9-report.md` §6/§10。
- **未验证**：用户模板复制未加 e2e（任务书允许只做单测并在报告写明），浏览器/服务端/组件测试已覆盖；模块 follow/fixed 切换与 catalog 条目增删只在单测覆盖，e2e 只走「改 section 标题」；未在桌面壳/安装包内复跑本波。
- **汇流**：`--no-ff` 并入 `main` = `e89e59a`（父 `bd11afb` / `15613df`）；主会话补修 `ea4730d` 后终验如上。工作树 `E:\project\code\Photography\studio-w9-depth` 与分支 `feat/w9-depth` 已删除，无句柄锁残留。

### Round 36（2026-10-20，阶段 3 第四切片：Wave 10 发布工程化与人工验收收口）

- **任务**：单工作树 `studio-w10-release`（分支 `feat/w10-release`，基线 `603367d`）按 `docs/dev/wave10-brief.md` 完成 S1～S4：版本化打包输出、产物清单与校验、发布验收单与本机实跑、收尾。不改冻结契约、不新增 D、不引依赖、不碰签名与自动更新、不新增 e2e 条目。
- **交付**：4 提交——S1 `e2b8247`（`scripts/release-env.mjs` / `scripts/package-app.mjs`，输出 `release/<version>-<shortSha>`，`PSB_RELEASE_ID` 只接受单层目录名）+ `db0dee5`（可选 `PSB_ELECTRON_DIST` 目录模式）、S2 `0e0392e`（`scripts/release-manifest.mjs` + 3 条 CLI 集成测试；完整打包自动挂 `manifest.json`，缺产物退出 1，`package:dir` 不挂）、S3 `8f10c1e`（`docs/dev/release-acceptance.md` 与安装/卸载实跑），S4 收尾（`release.md` §9、本记录、路线图、日志与报告、索引）。
- **S1**：`pnpm package` / `package:dir` 输出按 HEAD 绑定；完整打包在本机连续两次 `EPERM: rename 'win-unpacked.tmp' -> 'win-unpacked'`，Restart Manager 指向宿主 `Qoder CN` 持有 `default_app.asar`；未杀进程、未重试，新增可选 `PSB_ELECTRON_DIST` 以目录模式复制已解压 Electron 绕行。成功构建 63,490 ms，产物 NSIS 118,859,604 B / portable 118,603,695 B / exe 247,199,744 B，冒烟 PASS（1,837 ms）。
- **S2**：清单字段 `releaseId` / `version` / `commit.full` / `commit.short` / `builtAt` / `platform` / `arch` / `artifacts[].{kind,file,bytes,sha256,signatureStatus}` / `toolchain`；签名只认 `Valid` 与 `NotSigned`，其余 `unknown`；缺产物先删旧清单再退出 1。最终构建 63,369 ms（`release/0.0.0-0e0392e`）：NSIS 118,859,554 B（SHA-256 `821cff84…8343`）、portable 118,603,692 B（`703039a6…922d`）、exe 247,199,744 B（`534c28b8…1cb7`），均 `NotSigned`；免安装冒烟 PASS（1,909 ms）。
- **S3**：静默安装（Node `spawnSync`，`/S` + `/D=`）退出 0 / 11,758 ms，213 文件 / 411,493,542 B，开始菜单与 `E:\desktop` 快捷方式、HKCU 卸载键均写入；安装版运行会话 pid 60,660 / 端口 60,425 / 令牌 48 字符，401/200/200，用户数据 66 文件 / 13,804,203 B；安装目录冒烟 PASS（1,642 ms）；静默卸载退出 0 / 906 ms，另 6,038 ms 收尾后目录、快捷方式、注册表全清，用户数据与项目目录保留。人工项（SmartScreen、托盘菜单、系统通知、原生选择器、portable 首跑、交互式卸载）分列在验收单，未写 PASS。
- **S4**：`release.md` 增 §9（版本化输出、清单、验收指针、宿主锁已知问题），修正两处「安装包要等阶段 3」的过时描述；`ROADMAP.md` §2/§4.4/§5 记 Wave 10；`docs/records/2026-10-20-w10-log.md` / `w10-report.md` 落真实数字与残留清单；`docs/README.md` 重建索引。
- **门禁（本树实跑）**：`pnpm check` 109 文件 1226 通过 + 1 跳过（测试段 13.96s）；`pnpm docs:check` 8 条全绿；`pnpm test:e2e` 10 passed（10.3s，端口 4319/4320，4317 未触碰）。本片未复跑 `pnpm test:desktop`（未改壳运行时）。
- **偏差 / 未验证**：`pnpm install` 因 `ERR_PNPM_IGNORED_BUILDS` 改用 `--config.strictDepBuilds=false`，未改工作区策略；宿主文件锁导致的失败目录 `release/0.0.0-e2b8247*` 与 `release/copy-probe` 未清理（句柄仍在）；原生选择器自动选中、SmartScreen、托盘右键、真实系统 toast、portable 首跑、交互式卸载均需人工验收。详见 `docs/records/2026-10-20-w10-report.md` §5～§7。
- **汇流（2026-10-20）**：分支 6 提交以 `--no-ff` 并入 `main` = `fef949e`（父 `603367d` / `4de70f8`）。主会话独立复跑：`pnpm check` 109 文件 1226 通过 + 1 跳过（14.16s）、`docs:check` 8 条、`test:e2e` 10 passed（9.7s，端口 4319/4320）；独立复算 NSIS 118,859,554 B / portable 118,603,692 B / exe 247,199,744 B 的 SHA-256，与 `manifest.json` 一致。产物锚点为 `0e0392e`，其后 `8f10c1e` / `e9b151f` / `4de70f8` 只改 `docs/`，运行时产物无需按 `fef949e` 重打。工作树与分支已删除；终产物 `0.0.0-0e0392e` 移到主工作树 `apps/desktop/release/` 供人工验收。孤儿目录仅剩宿主锁住的 `default_app.asar` 与父目录（`release/0.0.0-db0dee5`、`release/0.0.0-e2b8247*`、`release/copy-probe`、`node_modules/.pnpm/electron@44.9.0.../dist/resources/default_app.asar`，共约 620 KB），待重启宿主后删除。

### Round 37（2026-10-20，阶段 3 通知唤回修复：构建完成 toast 协议激活）

- **背景**：站长人工验收反馈「构建完成 / 预览已更新，点击回到 Studio。」在通知中心点击后窗口不出现；其余人工项全部通过。根因取证走 electron#49002：Electron `Notification` 在 Windows 通知中心点击不触发 `click`（维护者确认自 Electron 15 起如此，弹出期短暂点击才有效）；本机证据——安装版快捷方式 AUMID `com.psb.studio` 与 ToastActivatorCLSID `{6007CC6E-…}` 均在，HKCU COM LocalServer32（「Electron Notification Activator」）也在且由 Electron 运行时自写（electron-builder 模板只 `SetLnkAUMI`），COM 激活同样到不了运行实例。构建耗时长，用户实际点到的几乎都是通知中心条目。修复与决策见 D-166。
- **修复（`1e6fd85`）**：新增 `apps/desktop/src/toast.ts`（`buildToastXml`：`launch="psb-studio://build-done"` + `activationType="protocol"`，文本转义）；`notifyBuildDone` 在 Windows 传 `toastXml`，点击经 shell 转成第二次启动，由既有单实例锁转发回 `showMainWindow`；壳启动时 `setAsDefaultProtocolClient('psb-studio')` 注册协议，`PSB_DESKTOP_USER_DATA` 隔离模式跳过（不写 HKCU）；macOS 与弹出期点击保留 `click` 回调。D-166 落 §2。
- **测试**：单测 `tests/unit/desktop/toast.test.ts` 2 条（launch / activationType 属性、XML 转义）；壳 e2e 新增「协议激活：第二实例带 `psb-studio://` 参数把收进托盘的窗口唤回」（真实 toast 点击无法自动化，验接收端链路）。门禁（主会话实跑）：`pnpm check` 110 文件 1228 通过 + 1 跳过；`pnpm test:desktop` 7 passed（29.7s，含新增 1 条）。
- **未验证 / 后续**：真实 Windows 通知中心点击唤回需用新产物人工复验——现有 `release/0.0.0-0e0392e` 不含本修复，重打后按 `docs/dev/release-acceptance.md` M-07 复测。
- **复测与拍板（2026-10-20）**：重打产物 `0.0.0-8d38d33`（NSIS 118,943,716 B / portable 118,687,805 B / exe 247,199,744 B，均 `NotSigned`，冒烟 PASS）后站长复测 M-07 **通过**——通知中心点击正常唤回窗口，本通知问题收口。同日拍板：签名暂不办理、以未签名状态分发；自动更新托管渠道定阿里云 OSS（账号与桶未建，暂不启动）；卸载「同时删除用户数据」选项确认要做，排下一片。三项记录落 `ADR-0030` §9 与 `release-acceptance.md` §4。

### Round 38（2026-10-20，skill-cli 编排设计探讨落 ADR）

- **任务**：主会话主持 skill-cli 编排设计八题探讨——高频动作拆分、触发与输入输出、按意图动态编排、Skill 触发与执行双层测试、Skill 与 CLI 结合面、渐进式披露、决策/Skill/CLI/Agent 四层判据、能力边界——由站长逐题拍板，产物是 skill-cli 规划清单（扩充 `skill-commands.md` 的 ADR 输入）。全程约束：冻结契约改必开 ADR；规则只出 `{code,severity,params,target}`；写操作先取 `.lock` 且不自动解锁；项目文件与 Git 是唯一正式历史；skill-cli 零第三方依赖。
- **结论（D-167～D-171）**：① 命令面 5 → 15（8 条结构写、零文本参数 + 2 条读），文字仍走改文件 + `psb check --level save`（D-167 / ADR-0032）；② `init` 默认写 `.agents/` 16 份说明书与 `AGENTS.md` 转发行，`--no-skill` 可关，二次 init 除 `.agents/` 外零字节变化（D-168 / ADR-0033）；③ `session end` 在删锁前兜底提交一笔、无变更不提交，人默认、Agent 经用户明确确认可代收尾（D-169 / ADR-0034，§2.3 于本日修订）；④ 模板是可改的项目文件，升级只覆盖与出厂摘要一致的文件（D-170 / ADR-0035）；⑤ 说明书的出厂载体取「生成成代码」：`scripts/gen-skills.mjs` 产出 `skills.generated.ts`，构建期按 sha256 校验，打包清单不动（D-171 / ADR-0036）。
- **产出**：`.agents/skills/` 16 份（`psb-site` + 15 张任务卡）与 `_shared/version.json`（`858402f`）；ADR-0032～0035（`858402f`）与 ADR-0036；`psb-site` 与 ADR-0034 的收尾口径修订（本回合，未提交）。
- **订正**：新四份 ADR 原自标 D-162～D-165，与 ADR-0031（Wave 9）占用的同号重复，`ARCHITECTURE.md` §2 出现两套同名行；按先到先得改为 D-167～D-170 并调整行序，ADR 标题同步。
- **门禁**：`pnpm docs:check` 8 条全绿；本回合不碰代码，未跑 `pnpm check`。
- **未决**：`skill-commands.md` 正文仍是 5 条命令（ADR 先于正文，契约修订排实现轮）；`gen-skills.mjs` 与 `init` 写 `.agents/` 尚未实现；`check-skill-refs.mjs` 未写；16 份说明书的防混触发验收测试排在 B4。

### Round 39（2026-10-20，skill-cli 命令面与删除语义落 ADR）

- **任务**：无人值守夜间批（分支 `feat/skill-cli-night`，纯文档批次）按 `docs/records/2026-10-20-skill-cli-规划清单.md` 落五件文书；只改文档，不碰代码，不由本批提交（总控脚本统一验收后提交）。
- **结论（D-172～D-176）**：① 命令面 5 → 18：既有 5 条不改 + 13 条新命令（2 读 + 8 结构写 + 2 撤下/取回 + 1 打包）逐条定名定参，参数零文本铁律，参数错 errorKind + 退出码 2、引用断链用既有码 + 退出码 1（D-172 / ADR-0037）；② 删除语义与回收区：项目根 `.trash/`（原相对路径 + 顶层 `manifest.json`）、不进 Git、CLI 永不自动清理、删除提交标题带被删标题（程序读出）、旧链接落点（作品/合集回原归属、页面留「此页已撤下」说明页）、界面必须写明「回收区仅在本机项目文件夹完整时有效」（D-173 / ADR-0038）；③ 交卷清单由提交时对着真实改动算：`session end` 对 `git diff --name-status HEAD` + 未跟踪新文件分类写提交正文，清单不由 AI 提供，无改动不提交（D-174 / ADR-0039）；④ ADR-0032 的 15 条口径被 ADR-0037 承接（D-175）；⑤ 页面撤下保留说明页，与删除语义对齐（D-176 / ADR-0026 追记）。
- **交付**：新增 `docs/adr/0037-command-surface-5-to-18.md`、`0038-delete-semantics-and-trash.md`、`0039-delivery-manifest-from-git.md`；修订 `docs/adr/0032-skill-command-surface.md`（加承接行）、`docs/adr/0026-wave4-studio.md`（§3 追记对齐条 + reason 词表增补 `nav-slot-occupied`）；修订 `docs/specs/skill-commands.md` 五节——§2.1（18 条命令表 + 约定 4「新命令未实现纪律」）、§2.2（回收区例外）、§2.3（自由文本参数 / 批量 / 清空回收区 / export 联网四条新拒绝）、§7（提交表增 13 行）、§9（断言 7），frontmatter 保持 frozen；勘误三处「自称草案」状态句（`skill-commands.md` :22、`checks.md` :17、`testing.md` :320，结论不动）；`docs/ROADMAP.md` §2 / §4 同步。
- **门禁（本批自查实跑）**：改动前后各跑一次 `pnpm docs:check`——改动前基线 8 条全绿；新增 ADR 后规则 4 报索引缺条目，按批次授权 `node scripts/check-agent-docs.mjs --write-index` 重建 `docs/README.md`（107 篇）后复跑 8 条全绿。`pnpm check` 本批未跑（零代码改动，由总控统一实跑作准）。
- **偏差 / 待拍板**：① 导航槽冲突退出码落 2（`precondition` + `nav-slot-occupied`）——任务书原写 1，但冻结退出码表要求退出码 1 必须携带诊断表内 code、既有 46 条无导航槽冲突条目且本批禁止新增 code（ADR-0037 §2.4 注记，待站长复核）；② 重建的 `docs/README.md` 不在批次 add 清单内，但为规则 4 门禁必需，随批暂存；③ §2 决策表既有缺口：D-171（ADR-0036）从未落 §2 行（表尾 D-170 后直接 §3），本批按指示只追加 D-172～D-176、未越权补行；④ 三处冻结契约的后续授权修订点：`.trash/` 收编进 `project-layout.md`、旧地址去向页收编进 `build-output.md` §9、作品/合集 hide 的持久标记字段进 `data-model.md`——均已记入对应 ADR 未决节；⑤ 三处勘误按「只改状态句」执行：`skill-commands.md` 与 `checks.md` 各删去一句已失效的「未冻结」从句，`testing.md` 只换引导句、条件列表保留为达成记录。
- **未决**：「挪到第一张/最后一张」排序命令（`link set --work --position`）、回收区界面文案最终措辞、`testing.md` :275 夹具勘误、`content list` 游标形状、`export` 的 zip 细节——见 ADR-0037 §6 与 `ROADMAP.md` §2 待拍板行。

### Round 40（2026-10-21，拍板执行轮批次 A：说明书版本清单路径统一）

- **任务**：对夜间手记「待拍板」的站长三项决定执行第一项（另两项由同轮后续批次执行）。唯一真源定为 `.agents/_shared/version.json`（仓库与用户项目同口径），删除夜间批次 2 按施工令多写的 `.agents/skills/_shared/version.json`；`gen-skills.mjs` / `skills:check` / `init` 全部对齐唯一路径，开 ADR-0040 收口；`link set --nav` 槽位冲突退出码维持 2 的拍板结论一并落档（不改代码）。
- **结论（D-177）**：版本清单路径唯一，见 §2；ADR-0037 §2.4 的退出码 2 口径经拍板确认不变（落档于 ADR-0040 §1 背景 2）。
- **交付**：新增 `docs/adr/0040-skill-manifest-single-path.md`；`scripts/gen-skills.mjs` 的 `MANIFEST_RELATIVE` 改 `.agents/_shared/version.json`（头部注释同步）；删除 `.agents/skills/_shared/version.json`（含空目录）；`packages/skill-cli/src/commands/init.ts` 的 `writeSkillBundle` 落盘路径与 `tests/unit/skill-cli/init-skills.test.ts` 的断言随唯一口径更新；`packages/skill-cli/src/skills.generated.ts` 经 `node scripts/gen-skills.mjs` 复核逐字节不变（清单内容不随路径变，未列入本批改动）。`docs/specs/project-layout.md` 经查全文不含 `.agents/` 条目、本决策与其无冲突，ADR-0040 §2.4 明确无需修订（`.agents/` 收编进目录树属 ADR-0033 §4 遗留，另批处理）。`docs/ROADMAP.md` §2 同步（D-177、ADR-0040、待拍板行销项）。
- **门禁（本批自查实跑）**：`node scripts/gen-skills.mjs`（未落盘，生成物与清单逐字节不变）→ `node scripts/gen-skills.mjs --check` 与 `pnpm skills:check` 退出 0；`pnpm exec vitest run tests/unit/skill-cli/init-skills.test.ts tests/gates/skills-gate.negative.test.ts` 2 文件 5 用例全绿。`pnpm check` 全量与 `pnpm docs:check` 由总控统一实跑作准。
- **偏差 / 待拍板**：无新增。夜间遗留的 `ARCHITECTURE.md` §8.4「门禁八条 vs 实际 9 条」与 `AGENTS.md` §6 缺 `commands:check` / `test:trigger` 两行不在本批授权（批次任务只点名 §2 与 §13），照旧挂账。

#### Round 40 · 批次 B（同日续，撤下落点页与作品/合集撤下，ADR-0041 / D-178～D-179）

- **任务**：拍板执行轮第 3 项——撤下页在构建产物中保留「此页已撤下」落点页（授权修订 `build-output.md` §9）、作品与合集增加撤下字段（授权修订 `data-model.md`）、Studio 界面删除接回收区（本 ADR 记录决定，实现归批次 C）；内核实现产物链路读撤下状态生成落点页、project-io 把 hide/restore 从页面扩展到作品与合集。
- **结论（D-178 / D-179）**：见 §2。落点页形态为 `kind: 'withdrawn'`（删除页面旧地址 + 撤下作品详情地址共用，`site-runtime` 的 `renderWithdrawn` 零改动复用）；撤下字段镜像页面语义，取材过滤走 D-162 排除口径（静默、不产诊断），目录计数同口径排除。
- **交付**：新增 `docs/adr/0041-withdrawn-landing-and-entity-fields.md`；`build-output.md` §9 增补落点页两触发表、`data-model.md` §5 / §6.1 增字段（两文 frontmatter `updated` 随修订，其余一字未动）；`core-schema` 的 `Work` / `Collection` 增 `withdrawn`、`ComposeInput` 增 `deletedPages`（`DeletedPageLanding` 形状）；`compose` 的取材层过滤撤下作品/合集、撤下作品详情落点、删除页面落点块（`moved-alias` 同址时让位）；`skill-cli` 的 `planLocale` 读 `.trash/manifest.json` 传 `deletedPages`（`build` / `publish` / Studio 进程内 `runBuild` 三条入口同源生效）；`project-io` 撤下状态层扩展 `setWorkWithdrawn` / `setCollectionWithdrawn`；`content work create` 骨架补 `withdrawn: false`（schema 增字段的编译对齐，新建作品不撤下）。
- **测试**：`tests/unit/project-io/withdrawn.test.ts`（新，4 用例：作品/合集翻转、正文与条目字段保留、not-found / unreadable 拒绝）；`compose-site.test.ts` 增 5 用例（撤下作品落点+取材过滤+素材裁剪+取回恢复、撤下合集 follow 过滤+子合集不牵连、目录计数两向、删除页面落点+导航过滤、退化三态、moved-alias 同址优先）；`build.test.ts` 增端到端 1 用例（`movePageToTrash` 真实删除 → `psb build` → `dist` 落点页进 manifest 且 `indexable: false`）；既有 4 处严断言随 schema 增字段对齐（studio collection 三处 + `content work create` 骨架）。
- **门禁（本批自查实跑）**：`pnpm typecheck` 退出 0；`pnpm test` 全量 121 文件 / 1330 通过 + 1 跳过（仓库既有 skip）。`pnpm check` 全量与 `pnpm docs:check` 由总控统一实跑作准。
- **偏差 / 待拍板**：① 删除作品/合集的旧地址落点（ADR-0038 §2.4「回原归属」）未做——「所属合集页 / 父合集页」多页引用时取哪个是产品判断（手记批次 3 卡在哪 1b），ADR-0041 §4 未决；② CLI `content hide` / `restore` 的作品/合集分支仍是显式未实现（命令层不在本批 add 范围，现 comment 引用的 ADR-0037 §8.2 缺口已由 ADR-0041 §2.2 补上）；③ `inputCounts.works` 现计入撤下作品（其落点页仍在产物里，与撤下页面计入 `inputCounts.pages` 同口径）。

#### Round 40 · 批次 C（同日续，Studio 界面删除接回收区与拍板追记，ADR-0041 §2.3 / D-180）

- **任务**：拍板执行轮第 3 项的界面半边（批次 B 只记录决定）——Studio 删除端点改调 `project-io` 回收区写路径、删除确认文案按 ADR-0038 §2.5 写明回收区仅在本机有效；端点级测试覆盖「删除进回收区、原位置消失、牵连清单返回、取回后恢复」；把手记草稿并入夜间手记追记节；§2 落 D-180、本小节。
- **结论（D-180）**：见 §2。`deleteWork` / `deleteCollection`（`apps/studio/src/server/content.ts`）在原 `withWriteLock` 锁内改调 `moveWorkToTrash` / `moveCollectionToTrash`——锁语义不变，写路径自身不查锁；成功载荷扩为 `{ id, trashPath, detached }`；失败映射：`referenced-by-page` → `precondition` / `referenced` + `paths`（引用页面文件，与既有 UI 契约同形）、`has-children` → `children`、`not-found` 照旧、`unreadable` 与 manifest 损坏抛出 → `env` / `io-error`；零新增诊断 code。
- **交付**：`apps/studio` 服务端 `content.ts` 重写两个 delete；`routes.ts` 未动（路由表无新行）；界面两处两段式确认文案（`messages.ts` 中英：组照解散与合集删除的 confirm 句）按硬要求改写；合集删除的失败分支新增「被页面 follow 引用」处理（`CollectionsView` / `CollectionsPage`：`paths` → `deleteBlockedReferenced` + 引用文件回显——这是接写路径带来的收紧，此前硬删不查 follow）；`client.ts` 两条 delete 注释随新语义更新；夜间手记追记节并删除草稿 `_decision-notes-scratch.md`。
- **测试**：`content-write.test.ts` 删除面重写（移入回收区、回收区文件字节原样、manifest 全字段记账、返回 `trashPath`/`detached`、从所属合集删除时索引同步摘除、人工取回后照常可读、被拦不进回收区）；`collection-write.test.ts`（follow 引用的合集被拒、无引用合集删除的快照/manifest/作品原样、canonicalJson 断言改「键升序 + 五契约字段在场」——回收区写路径按原条目重写不改未知字段，夹具旧条目本无 `withdrawn`，逐键清单断言随实现口径更新）；`collections-page.test.tsx` 增 referenced 失败分支断言。全套 `pnpm test` 121 文件 / 1333 通过 + 1 跳过（仓库既有）。
- **门禁（本批自查实跑）**：`pnpm typecheck` 退出 0；受影响 5 个测试文件 68 用例全绿；改动 8 文件 eslint 0 error、prettier 全过。`pnpm check` 全量与 `pnpm docs:check` 由总控统一实跑作准。
- **偏差 / 待拍板**：① Studio 没有页面删除端点（`studio-http.md` §3 路由表本就无此行，界面也无入口）——本批任务书「作品/合集/页面删除进 `.trash/`」中页面一项无从落地：开新路由须先改 `studio-http.md`（§5：新增路由必须先改本文），该文件不在本批 add 清单；`movePageToTrash` 写路径已就绪，待下一批授权后接线。② 成功载荷 `{ id }` → `{ id, trashPath, detached }` 是对 `studio-http.md` §3 两行载荷的加字段扩充（向后兼容），该文件同不在本批 add 清单，需文书批把两行载荷与 D-180 口径收编。

#### Round 40 · 批次 D（修复收口轮，补授 project-layout.md 的 .trash/ 目录定义，ADR-0042 / D-181）

- **任务**：修复收口轮的授权链缺口——昨夜提交 `d71a725` 给冻结契约 `docs/specs/project-layout.md` 加了两行 `.trash/` 定义（§2 目录树行、职责表行），ADR-0038 §3-1 原文明言该批未授权修订此文件、后续 ADR 未补授；站长施工令 §3 批次 3 明文要求「docs/specs/project-layout.md 补 .trash/ 目录定义」。开 ADR-0042 把站长层面的授权补录成 ADR 形式；§2 落 D-181、本小节。
- **结论（D-181）**：见 §2。ADR-0042 记载：原结论（ADR-0038 §3-1 将 `project-layout.md` 的 `.trash/` 收编列为「后续授权点」，ADR-0041 只补授了 `build-output.md` §9 半边）；新结论（施工令 §3 批次 3 的明文要求视为站长授权，正式补授 `d71a725` 已落盘的第 52 行与第 70 行，此后该文件以含 `.trash/` 的版本为准）；为什么（授权链自洽：夜间施工令即站长指令，缺的只是 ADR 形式）；影响下游（无代码影响，`project-layout.md` 无需进一步修订）。
- **交付**：`docs/adr/0042-project-layout-trash-backfill.md`（新增）；`docs/ROADMAP.md` §2 决策行（D-001～D-181、ADR-0001～0042）与「最近落地」行同步；`docs/README.md` ADR 索引收编 0042；夜间手记追记节补批次台账条目。
- **门禁（本批自查实跑）**：`pnpm docs:check` 实跑全绿（9 条规则全过；首跑曾因 README 索引行多写描述后缀被规则 4 拦下，修正后复跑通过）；全量 `pnpm check` 与其余门禁由总控统一实跑作准。

### Round 41（2026-10-21，第二批拍板：三项开工决定落档与 ADR-0043 契约先行）

- **任务**：站长对遗留三项做出第二批决定（2026-10-21，不得翻案），并要求全部明确写入项目文档（不依赖对话上下文可照做）——①**暂不合流**：`feat/skill-cli-night` 继续留在本地，不合并回 `main`；②⑤⑥ 本轮开做：删除作品/合集旧地址落点按 ADR-0038 §2.4 既有口径写死、CLI `content hide`/`restore` 作品/合集分支接线（字段授权 ADR-0041 §2.2 已就位）；③⑦ 授权修订 `docs/architecture/studio-http.md` 并补 Studio「删除页面」入口：先开 ADR-0043 承载授权与路由形状，再按该文件 §5 规则「先改本文再写实现」，实现归本轮后续批。本批（落档批）承担文书：ADR-0043、studio-http.md §3 增行、ROADMAP ⑤⑥⑦ 改写为自包含执行条目、§2 落 D-182 与本小节。
- **结论（D-182）**：见 §2。`POST /api/content/page/:id/delete`：请求 `{ confirm: true }`、取 `.lock`；删除进回收区（`movePageToTrash`——导航条目同步移除记牵连清单、`project.addresses` 保留、无「被引用先拒绝」前置，catalog 失效目标交既有检查）；成功载荷 `{ id, trashPath, detached }`；失败复用既有 precondition 信封（找不到 `not-found`，盘面 / `project.json` / 回收区清单损坏 `env` / `io-error`），零新增诊断 code；界面入口与两段式确认文案写明 ADR-0038 §2.5 硬要求原句。
- **交付**：新增 `docs/adr/0043-studio-page-delete-route.md`；`docs/architecture/studio-http.md` §3 增页面删除路由行（其余未动；§5 为约定本身、无修订记录规则，无追加）；`docs/ROADMAP.md` §2（Round 41 句、决策行 D-182 / ADR-0043、待拍板行⑤⑥⑦改写为已决执行项＋暂不合流）与 §4（「2026-10-21 第二批拍板执行项」四条自包含条目：暂不合流、⑤落点、⑥CLI 接线、⑦页面删除路由的 a–d 具体缺口）；`docs/README.md` ADR 索引收编 0043；`docs/records/2026-10-21-skill-cli-夜间工作手记.md` 追记节补「2026-10-21 第二批拍板」小节。本批零代码改动。
- **门禁（本批自查实跑）**：`pnpm docs:check` 实跑全绿（9 条规则全过，新 ADR 已进索引）；全量 `pnpm check` 由总控统一实跑作准。
- **偏差 / 待拍板**：① 既有两条 delete 行（work / collection）的成功载荷在 `studio-http.md` §3 仍写 `{ id }`，D-180 实现已扩为 `{ id, trashPath, detached }`——本批授权范围只有增路由行（「其余不动」），两行收编归 ⑦ 的实现批（`ROADMAP.md` §4 执行条目 d 已写明）；② 首页（`kind:'home'`）删除是否在路由层拒绝属产品判断，写路径层未拦，ADR-0043 §4 按最小改动记未决（实现批不特判，交既有检查报告；要拦则一行改动待拍板）。

### Round 42（2026-10-21，第三批拍板：首页禁止删除与删除载荷契约收编）

- **任务**：站长对上文两处遗留做出第三批决定（2026-10-21，不得翻案）——①**暂不合流（延续）**：`feat/skill-cli-night` 继续留在本地，不合并回 `main`；②**既有两条 delete 行载荷收编**：`studio-http.md` §3 第 44/47 行从 `{ id }` 收编为 `{ id, trashPath, detached }`（与 D-180 实现一致，Round 41 偏差①销项）；③**首页（`kind:'home'`）禁止删除**：路由层拒绝 + 界面拦截双层（Round 41 偏差②销项）。本批（第三轮批次A，纯文档）承担契约与落档：ADR-0044、`studio-http.md` 三处修订、§2 落 D-183 与本小节，实现归本轮批次B。
- **结论（D-183）**：见 §2。载荷收编为纯契约描述对齐（实现与既有端点级测试零改动）；首页禁止删除——路由层复用既有 precondition 信封形状（业务失败 HTTP 200 + `{ ok: false, errorKind: 'precondition', precondition: { reason: 'home-protected', path } }`），reason 沿用 kebab 风格机器 token、新 token `home-protected` 由 ADR-0044 §2.2 登记，界面首页行不提供删除入口（隐藏或置灰，实现批取其一）并保留兜底拦截；零新增诊断 code。
- **交付**：新增 `docs/adr/0044-home-delete-guard-and-payload-contract.md`；`docs/architecture/studio-http.md` §3 三处（:44 / :47 载荷收编、页面删除行补首页拒绝语义；其余未动）；`docs/ROADMAP.md` §2（Round 42 句、决策行 D-001～D-183 / ADR-0001～ADR-0044、待拍板行第三批拍板与 ⑦ 收编销项）与 §4（「2026-10-21 第三批拍板执行项」三条自包含条目）；`docs/README.md` ADR 索引收编 0044；`docs/records/2026-10-21-skill-cli-夜间工作手记.md` 追记节补「2026-10-21 第三批拍板」小节。本批零代码改动。
- **门禁（本批自查实跑）**：`pnpm docs:check` 实跑全绿（9 条规则全过，新 ADR 已进索引）；全量 `pnpm check` 由总控统一实跑作准。
- **偏差 / 待拍板**：① ADR-0026 §3 的 reason 词表原文要求「新增 token 必须先进本表再实现」，本批硬边界禁改既有 ADR 正文，`home-protected` 的登记暂落在 ADR-0044 §2.2——词表回填一行表格行归后续有授权的批次；② 界面「隐藏 vs 置灰」由实现批取其一（拍板已授权二选一）；③ Round 40 追记的 publish 用例 5s 级偶发超时三候选方案仍待站长拍板（与本批无关，照旧挂账）。

### Round 43（2026-10-21，第四批拍板：ADR-0045 补授 checks.md 状态句勘误）

- **任务**：站长对 2026-10-21 红线复核的可疑记录做出第四批决定（2026-10-21，不得翻案）——其一，开 ADR-0045 补授 `checks.md` 第 17 行「自称草案」状态句勘误（该勘误由昨夜施工令批次 1 明文要求并已随提交 `d0cefec` 落盘，但无专属 ADR，与 ADR-0042 补授 project-layout.md 完全同型）；其二，`tests/unit/studio/server/collection-write.test.ts` 第 274-278 行被放宽的合集读回键集断言收紧为「恰为新 6 字段全集」的精确断言（含 `withdrawn`，归本轮批次B）；其三，暂不合流延续。本批（第四轮批次A，纯文档）承担文书：ADR-0045、§2 落 D-184 与本小节。
- **结论（D-184）**：见 §2。原结论（红线 1 要求冻结文档改动须开 ADR；勘误已落盘但无专属 ADR，仅夜间手记 :23 与 Round 39 偏差⑤背书，红线复核记可疑）；新结论（站长拍板开本文补授，勘误自此有 ADR 背书，`checks.md` 以含状态句的版本为准）；为什么（同 ADR-0042：授权在站长层存在，缺 ADR 形式）；影响下游（无代码影响；此后冻结文档改动一律先 ADR 后改）。
- **对照（避免后续复核重复报）**：`skill-commands.md:22` 同句勘误已由 ADR-0037 背书（该文件正文修订整体列为 ADR-0037 落地项）；`testing.md:320` 同句勘误经本批核对，`docs/dev/testing.md` frontmatter 为 `status: frozen`（非活文档），是同一提交 `d0cefec` 里的同型缺口——不在本条拍板点名范围，本批不扩范围，登记于 ADR-0045 §4 未决与 `ROADMAP.md` §2，待站长另行补授或明示豁免；在此之前「授权链闭环」仅对 `checks.md:17` 与 `skill-commands.md:22` 两处成立。
- **交付**：`docs/adr/0045-checks-status-sentence-erratum-backfill.md`（新增）；`docs/ROADMAP.md` §2（Round 43 句、决策行 D-001～D-184 / ADR-0001～ADR-0045、待拍板行第四批拍板）与 §4（「2026-10-21 第四批拍板执行项」三条自包含条目）；`docs/README.md` ADR 索引收编 0045；`docs/records/2026-10-21-skill-cli-夜间工作手记.md` 追记节补「2026-10-21 第四批拍板」小节。本批零代码改动，`checks.md` 本身一字未动。
- **偏差 / 待拍板**：① `testing.md:320` 同型缺口（见对照）——站长拍板的「彻底闭环」表述基于 testing.md 属活文档的前提，与仓库事实不符，本批如实登记不扩范围；② 断言收紧归本轮批次B，不在本小节记录。

#### Round 43 · 补批（授权链终验：补授 testing.md 状态句勘误，ADR-0046 / D-185）

- **任务**：站长对上文偏差①（ADR-0045 §4 未决：`testing.md:320` 同句勘误缺专属 ADR）做出决定（2026-10-21，不得翻案）——拍板「授权链彻底闭环」，开 ADR-0046 补授该勘误；暂不合流延续。本批纯文档：ADR-0046、§2 落 D-185 与本小节。
- **结论（D-185）**：见 §2。原结论（`docs/dev/testing.md` frontmatter 第 4 行 `status: frozen` 为冻结文档；其 §12 引导句 :320 的「自称草案」勘误由站长施工令批次 1 明文列出并已随 `d0cefec` 落盘，因当时误认活文档而未开 ADR，ADR-0045 §2.1 对照 3 与 §4 登记未决）；新结论（本批补授，`testing.md:320` 自此有 ADR 背书，ADR-0045 §4 未决就此关闭，`testing.md` 正文一字不动）；为什么（同 ADR-0042 / 0045：授权在站长层一直存在，缺的只是 ADR 形式这一环）；影响下游（无代码影响；至此冻结文档改动逐文件有 ADR 背书——`skill-commands.md` ← ADR-0037、`data-model.md` 与 `build-output.md` ← ADR-0041、`project-layout.md` ← ADR-0042、`checks.md` ← ADR-0045、`testing.md` ← ADR-0046）。
- **交付**：`docs/adr/0046-testing-status-sentence-erratum-backfill.md`（新增）；`docs/ARCHITECTURE.md` §2 落 D-185 与本小节；`docs/ROADMAP.md` §2（决策行 D-001～D-185 / ADR-0001～ADR-0046、最近落地行）与 §4（「2026-10-21 第五批拍板执行项」自包含条目）；`docs/README.md` ADR 索引收编 0046；`docs/records/2026-10-21-skill-cli-夜间工作手记.md` 追记节补「ADR-0046 补授（授权链终验）」小段。本批零代码改动，冻结文档（含 `testing.md`）一字未动，ADR-0045 正文未改（其 §4「未决」表述原样保留，由 ADR-0046 承接）。

### Round 44（2026-10-21，feat/skill-cli-night 汇流回 `main`）

- **任务**：站长拍板合流——把夜间六批施工与四轮拍板执行所在的分支 `feat/skill-cli-night`（顶端 `b9d7192`，20 个提交，起点即当时 `main` 顶点 `e371538`）按 `docs/dev/parallel-worktrees.md` §5 汇流检查单并回 `main`；第二～五批拍板的「暂不合流」就此解除。
- **执行**：预检（工作区干净、`main` 顶点 `e371538` 为分支直接祖先、无远端）；合并前在分支树实跑 `pnpm check` 全绿（121 文件 1353 通过 + 1 既有跳过）；`git merge --no-ff feat/skill-cli-night`（提交信息「merge: feat/skill-cli-night — skill-cli 命令面、删除可恢复、说明书出厂与四轮拍板执行」）零冲突完成，合并提交 `b1a6134`（89 文件，+10807/−189）；合并后依次实跑 `pnpm install --frozen-lockfile`（退出 0）→ `pnpm check`（121 文件 1353 通过 + 1 既有跳过，退出 0）→ `pnpm docs:check`（9 条规则全过，退出 0），三条全绿，汇流完成。
- **逐树手记**：`docs/records/2026-10-21-skill-cli-夜间工作手记.md` 已通读；各批「待拍板」已经四轮拍板全部落档（ADR-0037～0046、D-172～D-185），无需新增裁定；仍开放的零星项（publish 用例 5s 级偶发超时的三个候选方案、ADR-0026 §3 `home-protected` 词表回填挂账、页面删除确认文案的 catalog 提示等）均已登记在 `ROADMAP.md` §2 待拍板行，不因汇流变化。
- **分支处置**：确认并入后删除分支 `feat/skill-cli-night`（`git branch -d`；删前 `git branch --no-merged HEAD` 因他树在途分支 `docs/visual-planning` 非空，该分支不属本轮汇流范围、未动；本分支无独立工作树目录，检出于主仓目录，无可删树）。
- **交付**：合并提交 `b1a6134`；本小节、`ROADMAP.md` §2（Round 44 句、待拍板行合流拍板、最近落地行）与 §4（四条「暂不合流」销项注记）；`docs/records/2026-10-21-skill-cli-汇流.md` 新增；`docs/README.md` 索引收编该记录。不新增 D 编号、不改冻结文档、不 push（仓库无远端）。

### Round 45（2026-10-21，B1 视觉还原前置：视觉回归 ADR 与只读图片通道）

- **任务**：站长确认 B1 视觉还原的开工顺序（写任务书 → 主会话落两个前置 → 开 B1 工作树）。本批承担前置 P1：修订冻结的 `testing.md` TS-Q03，建立 Studio 视觉回归层规则；前置 P2（只读取图通道）随本批同树落地。
- **结论（D-186）**：见 §2。`testing.md` 从「首版不做视觉回归」改为「Studio 工作台自 B1 起引入独立视觉回归层」——Playwright 固定视口基线、Windows 生成与比对、独立命令 `pnpm test:visual`、不进 `pnpm check`、CI `windows-latest` 独立 job 先非阻塞；基线是验收资产、不能替代语义断言。修订落在 §2 原则 4、新增 §4.7、§13 TS-Q03 与 frontmatter `updated`，授权载体为 ADR-0047。
- **P2（只读图片通道）**：`studio-http.md` §3 增 `GET /api/asset/:id/image?width=480|960|1440|2160`（按 assets.json 的 id 找 sha，读 `assets/public/<sha>/<w>.webp`，缺档取不大于请求宽度的最大档、再缺回原件；`Cache-Control: private, max-age=86400, immutable` + `ETag`）与 `GET /api/import/thumb/:sha`（只认本次扫描会话的 64 位 sha，`renderVariants` 单档 128px/WebP 到系统临时目录、读入内存后删除，LRU 上限 256）；两条都走现有 token/Origin 门，不接受任意路径，不新增项目目录。界面侧新增 `images.ts`（带令牌取二进制 → object URL，按 id+width / sha 缓存，引用计数归零时释放）。
- **交付**：`docs/adr/0047-studio-visual-regression-layer.md`（新增）；`docs/dev/testing.md`（§2 / §4.7 / §13 / frontmatter）；`docs/dev/visual-restoration-plan.md` §7.0 P1 状态；`docs/dev/visual-wave1-brief.md`（新增）；`docs/architecture/studio-http.md` §3；`apps/studio/src/server/media.ts` 与路由/装配；`apps/studio/src/ui/data/client.ts` / `mock.ts` / 新增 `images.ts`；`tests/unit/studio/server/media.test.ts`、`tests/unit/studio/ui/images.test.ts`；`docs/ROADMAP.md` §2 / §4 与本小节；`docs/README.md` 索引。
- **偏差 / 未验证**：视觉回归的实际截图能力、`playwright.visual.config.ts`、S0 的 4 张壳层基线与 CI `visual` job 归 B1 S0——本批只落规则与前置代码，不声称「视觉回归已验收」；`pnpm test:visual` 在 S0 之前不存在。

### Round 46（2026-10-22，B1 Studio 视觉还原：工作树交付，待汇流）

- **任务**：按 `docs/dev/visual-wave1-brief.md` 在单工作树 `E:\project\code\Photography\studio-visual-A`（分支 `feat/b1-visual`，基线 `main@0d38272`）执行 B1 S0～S6：对照原型 v06 黑金方向还原 8 条路由，建立视觉回归层，收口内联样式；不 push、不 merge、不动 `main`。
- **结果**：八笔提交——S0 `74f62b3`（主题层 / 壳层 / 诊断抽屉 / 视觉配置与 4 张基线 / Windows 非阻塞 CI job）、S1 `5031081`（P0 组件与既有组件改造）、S2 `1577d1d`（图片消费与总览 / 导入 / 素材库）、S3 `4021724`（作品 / 组照 / 合集编辑器）、S4 `c190e7b` + S4-D `fc05f12`（页面列表 / 三栏搭建器 / 设置换版与基线）、S5 `7bc0fe4`（预览与发布五态）、S6（`Toast` / 跳到主内容 / 错误与保存中基线 / 样式收尾 / 文档）。`@psb/ui-kit` 扩到 29 个组件（另导出 2 个辅助函数）；视觉基线 33 张，覆盖 8 路由 × 1366×900、1600 / 1120 / 900×600 与空 / 错误 / 保存中 / 发布阻断 / 发布成功；独立 `pnpm test:visual` 不进 `pnpm check`（ADR-0047）；内联 `style={{` 从 81 个对象降到 1 个运行时对象（`packages/ui-kit/src/components/split-pane.tsx:21`），`apps/studio/src/ui/app/styles.ts` 删除。
- **门禁**：本树实跑 `pnpm check` 131 文件 1483 通过 + 1 跳过、`pnpm fixtures:verify` 8 通过 + 1 跳过、`pnpm test:e2e` 17 passed（15.7s）、`pnpm test:visual` 35 passed（39.6s）；e2e 端口 4319 / 4320、视觉端口 4321 / 4322，开发端口 4317 未触碰，视觉配置 `reuseExistingServer: false`。
- **偏差 / 未验证**：33 张基线只经执行者目检，站长 / 设计评审未开始，B1 视觉验收不算完成；Windows 视觉 CI job 从未在真实 runner 执行（无远端、未 push）；Electron 壳内界面与跨浏览器未验证；四项契约缺口按「不夹带」留档——页面创建无接口（`PagesPage.tsx:20`）、换版 `layouts` 无法预检（`template-swap-model.ts:5`）、作品投影无 `updatedAt`（`types.ts:120`）、素材删除入口缺失（`visual-wave1-brief.md:117` 的要求只有只读半边）。不新增 D 编号、不改冻结契约、不新增诊断 code、不改发布 / 检查 / 构建内核语义。
- **交付**：`docs/records/2026-10-22-b1-report.md`、`docs/records/2026-10-22-b1-工作树手记.md`（新增）；`docs/dev/visual-restoration-plan.md` §9；本小节；`docs/ROADMAP.md` §2 / §4.4；`docs/README.md` 索引。汇流由主会话按 `docs/dev/parallel-worktrees.md` §5 复跑门禁并组织基线评审后决定。

### Round 47（2026-10-22，B1 汇流验收）

- **任务**：主会话验收 `feat/b1-visual`（工作树 `studio-visual-A`，基线 `main@0d38272`，分支 HEAD `be7621d`）并本地汇流：预检、越界审计、工作树与合并后各复跑五条门禁、基线抽查、收尾文档；不 push、不改冻结契约、不新增 D 编号。
- **结果**：`git merge --no-ff feat/b1-visual` 零冲突，合并提交 `d540f3d`；8 笔提交、136 文件 +15,228/−3,050。越界审计：冻结契约零改动；`package.json` 仅新增 `test:visual`，锁文件未变；内联 `style={{` 仅 1 个运行时对象；`styles.ts` 已删；33 张基线。工作树终态与合并后主仓均全绿：`pnpm check` 131 文件 1483 通过 + 1 跳过、`fixtures:verify` 8 通过 + 1 跳过、`test:e2e` 17 passed（16.8s / 15.3s）、`test:visual` 35 passed（35.4s / 36.0s）、`docs:check` 9 条。
- **偏差 / 未验证**：33 张基线仍待站长 / 设计评审，B1 视觉验收按产品口径未完成；Windows 视觉 CI job 未在真实 runner 执行；Electron 壳内与跨浏览器未验证；四项契约缺口（页面创建、换版 `layouts` 预检、作品 `updatedAt`、素材删除）保持原状。首轮并行门禁出现 5s 超时，经主仓同批失败、单文件通过、默认并发复跑全绿，判定为机器负载抖动，非代码回归。
- **交付**：`docs/records/2026-10-22-b1-汇流.md`（新增）；`docs/ROADMAP.md` §2 / §4.4；本小节；`docs/README.md` 索引。工作树暂保留，待站长确认可清理后再移除。

### Round 48（2026-10-24，B2 站点模板内容：工作树交付，待汇流）

- **任务**：按 `docs/dev/b2-templates-brief.md` 在单工作树 `E:\project\code\Photography\templates-b2`（分支 `feat/b2-templates`，基线 `main` 含 `82bb75a`）执行 B2 S0～S6：把 `apps/site-runtime/templates/editorial-black` 从验证夹具重建为产品级黑金预设，建立公开站视觉基线（B8），实测换版式链路（C1），竞品深挖落档（C2）；不 push、不 merge、不碰 `packages/templates` / `packages/site-runtime` / `packages/compose` / `packages/ui-tokens` / `apps/studio` / `apps/desktop` / `full-frame` 与冻结契约、不新增插槽或版式键、不新增依赖与诊断 code。
- **结果**：七笔施工提交——S0 `581b502`（公开站基线工具链：`tests/visual/prepare-site.mjs` / `serve-site.mjs` / 端口 4326 的第三个 webServer 与 `site` 项目、五版式重建前参考图 5 张）＋硬化 `b85a3e3`（EADDRINUSE 明确报错、就绪超时 240s）；S1 `d38d2ba`（`base.css` 结构层 + `editorial-black.css` 黑金主题层，`template.json` 2.0.0，`slots`/`layouts`/`tokens.allowed` 逐字未动；`tokens.defaults` 扩到全部 23 个 allowed 令牌——自述经升级裁决 2026-10-23 放行（仓内无独立记录，汇流前需主会话追认，见手记 §4.13），公开站令牌唯一通道是 defaults → `:root` 注入）；S2 `796df38`（page.body 三类模块、hero、空态、叙事页排版与计数位证据）；S3 `7b70bcc`（gallery masonry 网格 = CSS multi-column，3/2/1 列随 767/480 断点递减；aside 双布局；gallery 空态；justified 判定 CSS 契约内做不到，四条障碍落档）；S4 `daea542`（`detail.meta` 参数带成品、撤下样本与 detail 四基线、实测发现 G-9）；S5 `02c62be`（full-frame ↔ editorial-black 换版实测四条 + e2e 新增 `template-swap.spec.ts` 2 条）。S6 收口（基线全量复核：13 张 `site-*` ↔ 用例 ↔ dist 页面三方一一对应、hreflang 41 条 HTML 链接 0 断链——manifest 45 条中 4 条属两份撤下 detail 页不渲染；`docs/ROADMAP.md` §2/§4 与本小节；报告与手记）为文档批提交 `3cba202`；收口后五笔：`292201c`（review 修复：hreflang 计数更正 45→41、S6 状态对账、S1 升级裁决追认登记入手记 §4.13）、`86767f0`（S2 复验门禁修复：`content-commands` 三处与 `release-manifest` 一处用例级超时 15s→30s，断言原样；改动面偏差待追认，手记 §4.14）、`7b9e2db`（S5 复验 e2e 修复：换版用例等模板清单双拉取落地再交互，修并发下 180s 超时，只改 `tests/e2e/studio-smoke.spec.ts`）、`c870636`（S6 复验对账：基线重跑复核与收口后三笔入档）、本笔（review 修复七条：470 行误引更正、ROADMAP 改动面补 `tests/unit/**`、提交计数更正、偏差追认口径补齐等）。分支 S0 起共 13 笔提交（`git rev-list --count 82bb75a..HEAD` = 17，减 4 笔早于 S0 的任务书/环境铺垫）。
- **门禁**：每片由外部脚本代跑回传全绿（S5 终态 `pnpm run check` / `test:visual` / `fixtures:verify` / `test:e2e` 均 0 失败；S6 收口终态五条回传全绿：check:0 / test:visual:0 / docs:check:0 / fixtures:verify:0 / test:e2e:0，记录于 `3cba202` 正文）；树内实跑数字见各提交正文与 `docs/records/2026-10-23-b2-report.md` §2（S5：`node tests/.tmp/s5-swap.mjs` 终轮 0 失败、`template-swap.spec.ts` 2 passed / 8.4s）；收口后两轮复验回传全绿——`86767f0` 轮 `pnpm run check` EXIT=0（vitest 131 文件 1488 通过）+ test:visual:0，`7b9e2db` 轮 `pnpm run test:e2e` 19 passed（21.5s）+ check:0 / test:visual:0 / fixtures:verify:0 / test:e2e:0；复验会话另实跑 `template-swap.spec.ts` 2 passed（8.9s）。
- **偏差 / 未验证**：数据面缺口 G-1～G-9 落档（`docs/records/2026-10-23-b2-竞品深挖.md` §2.5/§四/§五、`docs/records/2026-10-23-b2-工作树手记.md` §4），其中 G-1（作品详情页 `moduleData` 恒空 → `detail.gallery` 恒不渲染）、G-8（详情页无标题块）、G-9（`prevManifest` 接线缺失 → 改地址后旧地址 404）的修补都属 `compose` / `site-runtime` / `skill-cli` 包源码改动，超出 B2 改动面未做；撤下页与旧地址页不走模板是契约行为（build-output.md §9 / ADR-0017），模板侧工作量为零；灯箱 CSS-only 结论「机制可行、体验不合格，不做」；13 张 site 基线与重建后页面**待站长评审**；Windows 视觉 CI 未在真实 runner 执行；390 档仅四页、767/1120 未扩充（任务书 §6 开放项）。工作区另有接手前已存在的 4 个 Windows 测试基建改动（rm 重试 / 单测超时 30s），不属 B2 改动面、未提交，处置待主会话（手记 §3）；S1 两处偏差（`tokens.defaults` 扩充 + `render-page.test.ts` 断言同步）的放行依据无仓内独立记录，汇流前需主会话追认（手记 §4.13）。
- **交付**：重建后的 `apps/site-runtime/templates/editorial-black/**`（`template.json` 2.0.0 + `styles/base.css` 437 行 + `styles/editorial-black.css` 108 行）；`tests/visual/**` 公开站项目与 13 张 `site-*` 基线；`tests/e2e/template-swap.spec.ts` + `prepare-swap-site.mjs`；`docs/records/2026-10-23-b2-before/`（5 张）；`docs/records/2026-10-23-b2-竞品深挖.md`（S0～S5 追记）、`docs/records/2026-10-23-b2-report.md`、`docs/records/2026-10-23-b2-工作树手记.md`（新增）；`docs/ROADMAP.md` §2/§4 与本小节；`docs/README.md` 索引。不新增依赖、不改冻结契约、不新增诊断 code、不新增 D 编号。

### Round 48 · R1 追记（2026-10-24，站长四项拍板与 G-9 修复，待汇流）

- **任务**：站长 2026-10-24 对 B2 工作树四项待办拍板：① 追认 S1 升级裁决（`tokens.defaults` 扩 23 令牌 + `tests/unit/site-runtime/render-page.test.ts:88-97` 断言同步，手记 §4.13 销项）；② 追认 S3 定稿（gallery masonry、灯箱 CSS-only 不做，手记 §4.11 销项）；③ G-9（`prevManifest` 接线缺失）开 ADR 修复——原结论 / 新结论 / 为什么变 / 影响下游见 **ADR-0048 与 D-187**（`docs/adr/0048-prevmanifest-wiring-moved-alias.md`；契约语义零改动，记录的是实现层接线决定：`planLocale` 读上一版 `dist/<locale>/site-manifest.json` 传 `composeSite`，preview 与正式各自分系，缺失/损坏退化不传）；④ 工作树接手前的 4 个 Windows 测试基建改动拍板「保留并归属提交」（手记 §3 销项）。
- **结果**：两笔提交——遗留四文件归属一笔（`tests/fixtures/verify-broken.test.ts` / `verify-typical.test.ts` / `tests/unit/skill-cli/helpers.ts` 的 `rm` 重试与 `vitest.config.ts` 超时 30s）；ADR-0048 + D-187 + 修复（`build-shared.ts` 的 `readPrevManifest` + `planLocale` 传参、`build.ts`/`publish.ts` 传 `prevLocaleDir`）+ `tests/unit/skill-cli/build.test.ts` 四条新用例 + 文档对账（报告 §5 第 2 条改判 PASS、手记 §3/§4.1/§4.11/§4.13 更新、竞品手记 §4.5/§5.1 追记、ROADMAP 决策行）。S5 换版式实测第 2 条在 `tests/.tmp/r1-alias.mjs` 副本实跑改判 PASS：改 `studio` → `studio-log` 两趟构建后旧地址 `GET /zh-CN/studio/index.html` → 200、manifest 恰 1 条 `moved-alias`、页面 noindex + `tpl-title`/`tpl-lede` 钩子 + 去向链接指新地址、head 零 `<style>`（不走模板 CSS 仍为 ADR-0017 契约行为）。
- **门禁**：树内实跑 `pnpm exec vitest run tests/unit/skill-cli/build.test.ts` → 17 passed（13 既有 + 4 新增）；五条门禁由外部脚本代跑**回传全绿**（check:0 / test:visual:0 / docs:check:0 / fixtures:verify:0 / test:e2e:0）。
- **偏差**：本批新增 D-187 / ADR-0048 与 `skill-cli` 三文件改动，均为站长 2026-10-24 拍板的授权例外（Round 48 正文「不新增 D 编号」仅指 S0～S6 模板施工批）；对账 G-9 自缺口清单移除，G-1 / G-8 仍开放。

### Round 48 · 二期追记（2026-10-24，T1/T2/F1 与 S6 收口重跑，待汇流）

- **任务**：站长 2026-10-24 二期新指令（「基于当前已有的变换一些样式」，覆盖任务书 §1.4「不加第二套预设」旧拍板）后的三片 + 收口片：T1 第二套预设 editorial-ivory「编辑纸白」（`c125053`）、T2 第三套预设 editorial-mono「编辑银盐」（`50cd5b9`，方向依竞品手记证据线在 sepia/mono 间择 mono）+ e2e 换版扩两档锚点互斥（`template-swap.spec.ts` 第 3 条，构建档位 2→4）、F1 纯文档收口（`1840793`）；及 F1 入档后四笔 `docs/records` 复验片（`1113292` F1 review 修复、`6cef68c` S0 手记数据面节改写、`a9e0f9c`/`82ce7c4` S3/S4 追记恢复）与同日 S6 收口重跑。
- **结果**：`apps/site-runtime/templates/editorial-{ivory,mono}/`（各 v2.0.0，`slots`/`layouts`/`tokens.allowed` 与 editorial-black 逐字一致——F1 node 深比对各三项全 `true`；差异全在 `tokens.defaults` 与两份主题层 CSS，CSS 红线同 black：零颜色字面量/零裸 px 字号间距/零 `!important`/零 `<script>`，断点只用白名单）；视觉工具链按预设参数化（`tests/visual/site-presets.ts` 单一真相 → 每预设一组 webServer + Playwright 项目，black 4326 / ivory 4327 / mono 4328）；公开站基线 46→56 张 PNG（`site-*` 13→23：black 13 + ivory 5 + mono 5；附加态基线仍只由 black 出图）。`6cef68c` 改写竞品手记数据面盘点节时把 §三/§四/§五 三节定稿追记一并脱落，S3/S4 复验片与 S6 收口重跑已按「原文恢复 + 恢复说明」口径全部接回（§五 于收口重跑自 `1113292` 版恢复）；报告 §1 提交台账补齐至 S0 起 23 笔（`git rev-list --count 82bb75a..HEAD` = 27，减 4 笔早于 S0 的铺垫；该批随 `ff4f0bc` 入档，ff4f0bc 后 rev-list = 28、S0 起 24 笔）。收口重跑会话复验（HEAD `82ce7c4`，第一手实跑）：`tests/.tmp/s5-swap.mjs` 0 失败 / exit=0（S5 四条全 PASS）、`tests/.tmp/r1-alias.mjs` 13 项断言 ALL PASS / exit=0（exp② 修复后证据）、三套预设 CSS 禁令审计 AUDIT CLEAN (0 hit) ×3、hreflang 23 页 41 链 0 断链。二期台账见 `docs/records/2026-10-23-b2-report.md` §8。
- **门禁**：T1/T2/F1 三片的五条门禁均由外部脚本代跑回传全绿（记录于各片提交正文：`check:0 / test:visual:0 / docs:check:0 / fixtures:verify:0 / test:e2e:0`）；收口重跑会话的五条门禁由外部脚本代跑、结论以当轮回传为准，树内只做轻量复核。
- **偏差 / 待拍板**：T1/T2 的 `tests/unit/studio/server/template.test.ts` 清单断言 +2 落在任务书 §4.3 授权清单外，按 §4.13/§4.14 同型口径登记待追认（手记 §4.15；`86767f0` 的追认 §4.14 亦仍开放）；**二期指令对任务书 §1.4「不加第二套预设/浅色主题」旧拍板的覆盖同挂待站长追认**（2026-10-24 review 复核扩界：授权原文只在 T1/T2 提交正文转述、仓内无独立拍板记录，追认/处置路径见手记 §4.15 与报告 §7.4-7）；二期后 23 张 `site-*` 基线与三套预设的公开站页面**待站长评审**，评审通过前不写 B2 视觉验收完成。不新增依赖、不改冻结契约、不新增 D 编号（D-187 见 R1 追记）。

### Round 48 · 复验批追记（2026-10-24～25，S3/S4 复验片、S5 视觉基线修复与 S6 收口重跑第二轮，待汇流）

- **任务**：F1 入档（`82ce7c4`）后的复验批：S3/S4 复验片（`7523afe`/`13b3adb`，零跟踪文件改动，当片验证数字记于各笔提交正文）；S5 视觉基线竞态修复 `2db2067`——单图编辑器基线（`tests/visual/editors.spec.ts`，+8 行）补「strip 占位清零」等待（StripThumb 在图片租约解析前渲染占位 span，不在 `waitForStablePixels` 的 `document.images` decode 等待列；测试层等待缺口，模板与 `site-*` 基线零改动）；S6 收口重跑第二轮（2026-10-25，docs-only 对账）；同批入档站长两项追认与三项去向登记（`0db6680`/`613c733`：手记 §4.14/§4.15 销项、G-1/G-4/G-8 排入后续轮次）。
- **结果**：复验全部一手实跑（HEAD `2db2067`）：`tests/.tmp/s5-swap.mjs` 0 失败 / exit=0（S5 四条实测全 PASS）；`tests/.tmp/r1-alias.mjs` 13 项断言 ALL PASS / exit=0（G-9 / ADR-0048 修复后 exp② 证据：manifest `{"page":4,"detail":5,"moved-alias":1}`，旧地址 `GET /zh-CN/studio/index.html` → 200）；三套编辑系列预设 CSS 禁令审计 AUDIT CLEAN (0 hit) ×3；hreflang 23 页 41 条 HTML 链接 0 断链；视觉基线 56 张 PNG（`site-*` 23：black 13 + ivory 5 + mono 5）↔ `public-site.spec.ts` 用例 ↔ dist 页面三方对应，本轮零基线更新（`site-*` 最后一次变更仍为 T2 `50cd5b9`）。台账补登 `82ce7c4` 后八笔，分支 S0 起 32 笔（`git rev-list --count 82bb75a..HEAD` = 36）。
- **门禁**：五条门禁（`check` / `test:visual` / `docs:check` / `fixtures:verify` / `test:e2e`）由外部脚本代跑，结论以当轮回传为准（此前各轮回传记录见报告 §2）。
- **偏差**：零——复验批不新增依赖、不改冻结契约、不新增 D 编号、不新增插槽/版式键/诊断 code；`2db2067` 的 `tests/visual/editors.spec.ts` 改动属 B1 视觉测试层的等待补齐（任务书 §4.3 授权的 `tests/visual/**` 面），模板内容零改动。产品口径仍**待站长评审**。

### Round 48 · cimaise 追记（2026-10-25，Cimaise 模板迁移 S0～S7，待汇流）

- **任务**：按迁移任务书 `E:\project\code\photography-site-builder\docs\dev\cimaise-template-migration-brief.md`（跨仓只读权威，主仓零改动）在同一工作树（分支 `feat/b2-templates`）完成外部开源项目 Cimaise 的版式重建：先来源与许可证审查，再只读盘点与布局映射，最后在本项目模板契约内逐片重建与验证；不碰冻结契约、既有 ADR、`packages/**`、`apps/studio`、`apps/desktop`、既有模板，不新增插槽/版式键/诊断 code/依赖。
- **结果**：七片交付（M1 `3fddbe5` / M2 `cf44edf` / M3 `9d2d0b1` / M4 `3923cab` / M5 `c98afd9` / M6 `ac361b3` / M7 收口）。来源裁定：Cimaise=`github.com/fabiodalez-dev/Cimaise` @ `24659cd8f…`，GPL-3.0-only（README「MIT licensed」判笔误）；零复制、全量独立重写。新模板 **cimaise-portfolio「画轨」**（全仓第七套）：`template.json` v1.0.0 五类 layouts、28 令牌，`slots` 逐字同既有口径；CSS 零颜色字面量/零裸 px/零 `!important`/零 `<script>`，断点只用白名单 480/767/1120/1600；三候选版式映射（editorial 刊头→home、masonry 原比例墙→gallery、filmstrip 帧序+bento→detail-preset/custom）。验证面：六状态、四宽 DOM 扫描 + 767/1600 像素基线、zh/en 链接爬取零死链、basePath 134 引用全可达、WCAG 8 组 ≥4.5:1、七轮换版构建链内容保留全组断言。灯箱「未支持」（TC-07 禁 `<script>`，CSS-only 方案体验不合格不硬凑）与 EXIF「有限支持」（`detail.meta` 手填参数）边界如实落档；renderer 逐项跨度不可表达坐实（`packages/site-runtime/src/page.ts:503-510` 单容器插入），退均匀 12 栏。
- **偏差 / 待拍板**：本批零 ADR、零契约改动；M1 三项裁定（仓库认定/许可证裁定/零复制路线）待站长追认；跨预设共性缺口两项待拍板（叙事页无页题、hreflang alternate 目标不跨语言，均为运行时缺口非本批引入）；G-1 帧序可视验待数据面。**13 张画轨基线与画轨页面待站长评审。**
- **交付**：`apps/site-runtime/templates/cimaise-portfolio/**`；`tests/visual/**` 与 13 张 `site-cimaise-portfolio-*` 基线（`site-*` 33→46 张）；`tests/e2e/**` 换版链扩画轨档；`docs/records/2026-10-25-cimaise-*.md` 七份（来源审查/盘点/手记/M3–M6 记录/验收报告）；`docs/ROADMAP.md` §2/§4；本小节；`docs/README.md` 索引。不新增 D 编号。

### Round 48 · 追认与端口段批追记（2026-10-26，G1/G2/G4 收口批与 B2 汇流）

- **任务**：B2 报告 §13 登记的收口批：G1（Stitch 第二批三处登记偏差追认销项，`62193a0`，docs-only）、G2（测试端口段按工作树错开，`c813ed8` + review 修复 `96bdd62`，ADR-0049 / D-188，`tests/ports.ts` 端口段单一真相）、G4（docs-only 收口 `dfde55e`：报告 §13、手记 §12 与 ROADMAP §2/§4 落档）。
- **端口段结论（D-188）**：主检出永久保留基准段 4319-4333；链接工作树按 `git worktree list` 字典序名次确定性派生进保留段 4520-4559（12 口一块，块内 e2e / 视觉 / 预设各占其位）；基准段与保留段零交集，段内按名次互斥；第 4 棵链接树与运行中增删工作树按配置加载报错 / 快速失败处置，`PSB_TEST_PORT_BASE` 作人工逃生口（全串严格整数校验）。已知边界如实登记：真实多树并发效果未实测；旧配置树（如 `feat/b1-visual`）在合入本规则前与其余树的 43xx 互撞维持现状，随各分支合入逐步消除。
- **汇流（2026-10-26，主会话）**：站长拍板收尾后，主会话先补登主仓材料（cimaise 迁移任务书登记笔 `e9da967`——执行会话按「主仓零改动」纪律未提交主仓文件），再以 `--no-ff` 将 `feat/b2-templates`（基点 `e410e94`，`git rev-list` 实测 77 笔）并入 `main`（合并提交 `c3a63a4`）。汇流前主会话对该分支实跑五门禁全绿：`check` 131 文件 1520 过 / 1 跳、`test:e2e` 24 过、`test:visual` 102 过 / 125 跳 / 0 失败、`docs:check` 9 规则、`fixtures:verify` 8 过 / 1 跳。合并后 `main` 五门禁复验见 ROADMAP §2 Round 48 汇流行。
- **产品口径**：9 套模板 / 56 张 `site-*` 基线的观感评审待站长完成，评审通过前不写「B2 视觉验收完成」；五项运行时 / 数据面缺口（G-1 详情双档图、G-4 参数开关无运行时消费、G-8 详情正文缺作品题、叙事页无页题、hreflang alternate 不跨语言）按台账留后续轮次。

### Round 49（2026-10-26，波次 3 收尾批：wave11-deploy）

- **任务**：按 `docs/dev/wave11-deploy-brief.md` 在单工作树 `E:\project\code\Photography\wave11-deploy`（分支 `feat/wave11-deploy`，基线 `main@6b80da8`）执行 S0～S6：卸载器删除用户数据选项、mock 通路删除与 G-12 复测、B5 易漏规则复核（焦点恢复 / 字素 / M04-R05 手记）、B2 五缺口销项（G-1 / G-4 / G-8 / 叙事页 h1 / hreflang）、部署出口 S1（托管指引 + Studio 导出按钮方案手记）；不 push、不 merge、不改冻结契约、不新增依赖与诊断 code、不新增 D 编号。
- **结果**：S0 `1d6553c`（五门禁基线 + 端口段 r=2 实测）；S1 `33233bf`（`nsis-uninstall.nsh`：MUI2 自定义卸载页复选框默认不勾，删除面仅 `%APPDATA%\@psb`；静默 / 交互不勾 / 交互勾选三条路径在真实安装包上实走验证；release-acceptance M-09 更新 + M-10 人工待办）；S2 `bf3d4e9`（mock 产品通路删除零残留——9 个 UI 套件依赖其可变行为，整体迁为测试夹具 `client-fixture.ts` 待主会话追认；perf 三项 not-measurable 落成真测量：B-03 610.6MB ✓ / B-04 51.2ms ✓ / B-01 端到端超集 184.85s ✗ / B-02 3.879s/张 ✗，G-12 勾选框维持未勾）；S3 `ad01f83`（焦点恢复四条流：页面 / 合集 / 组照解散 / 模块移除，`neighborIdAfterDelete` 纯函数 + e2e 键盘走查；字素复核记录；M04-R05 停工手记）；S4 `2939591` / `6b7f065` / `74d406d`（五缺口销项：compose 详情页自带作品投影 + detailGallerySlot 全组图、detailMetaSlot 标题块 + full-frame 版式补位、params 接线（接线非契约变更，判定成立）、九套叙事版式补 `page.hero`（模板层选型待追认）、hreflang 语言目录段；23 张基线重制）；S5 `0e40e05`（`docs/dev/hosting-exits.md` 四类出口 + zip 实走留证 + Studio 导出按钮方案手记待 ADR-0050）；S6 本笔（报告 / ROADMAP §2·§4 / 本小节）。
- **门禁**：每片 `pnpm check` 绿后提交，S2 起加 `test:e2e`、S4 起加 `test:visual`；收口终态五门禁数字见报告 §1（check 132 文件 / e2e 25 过 / visual 102 过 + 0 失败 / docs:check 9 规则 / fixtures:verify 8 过 + 1 跳）。
- **偏差 / 未验证**：两个产品缺陷坐实登记（`psb init` 空项目首次导入被拒——scan/apply 两端口径不一致；desktop e2e「通知」用例自 `7bc0fe4` 起期望过期，stash 隔离基线复跑同败证实与本批无关）；mock 夹具迁移形态待追认（手记 §3-4）；detail / 叙事面 23 张基线的观感评审待站长；交互式卸载两条路径为 UIA 自动驱动，站长按 M-09/M-10 人工复核；B-01 / B-02 超预算的处置（拆「导入期缩略图 + 后台全量派生」vs 改预算）交主会话；一次 visual 复验 101 过退 1 的 webServer 瞬时抖动零改动复跑即绿（B2 既有签名）。
- **交付**：`apps/desktop/scripts/nsis-uninstall.nsh` + electron-builder.yml include；mock 通路删除与 `tests/unit/studio/ui/client-fixture.*`；`tests/perf/measure.test.ts` 四预算真测量 + `docs/records/2026-10-26-perf-rebaseline.md`；焦点恢复（`focus-after-delete.ts` + 四流接线 + e2e 1 条）与两份 B5 记录；五缺口修复（compose / page.ts / 九套 template.json）+ 23 张基线；`docs/dev/hosting-exits.md` + 导出按钮方案手记；报告 `docs/records/2026-10-26-wave3-report.md` + w11 手记；ROADMAP §2/§4。不新增依赖、不改冻结契约、不新增诊断 code、不新增 D 编号。
- **汇流（2026-10-26，主会话）**：站长确认免人工审核后，主会话以 `--no-ff` 将 `feat/wave11-deploy`（基点 `6b80da8`，16 笔提交）并入 `main`（合并提交 `68425ee`，90 文件 +2120/−325，零冲突）。汇流前主会话对该分支实跑五门禁全绿：`check` 132 文件 1541 过 / 1 跳、`test:e2e` 25 过、`test:visual` 102 过 / 125 跳 / 0 失败、`docs:check` 9 规则、`fixtures:verify` 8 过 / 1 跳。合并后 `main` 复验：`check` 132 文件 1541 过 / 1 跳、`test:e2e` 25 过、`test:visual` 102 过 / 125 跳 / 0 失败、`test:desktop` 7 过（42.5s）——执行批登记的桌面 e2e「通知」用例期望漂移由主会话一行修断言（`desktop-shell.spec.ts:321` 页题「预览」→「站点预览」，`7bc0fe4` 只改了页 H1，导航链接标签未变）。站长 w11 手记 §8 拍板项已随性能批执行：mock 夹具迁移追认、G-12 重测勾选、B-01/B-02 处置落地；仍开放的人工项：卸载器 M-09/M-10 走查与 23 张重制基线观感评审。

### Round 49 · 性能批追记（2026-10-26，站长指派本树直接执行）

- **任务**：站长拍板（w11 手记 §8-1）「拆导入期只出缩略图 + 完整派生转后台」+ 配套修空项目导入缺陷 + 批内复测四预算 + G-12 重测再勾。
- **结果**：P1 `95f12af`（`readAssetsIndex` 对缺失 `content/assets.json` 按**空表**——`psb init` 不落该文件，空项目首次导入此前被 invalid-state 拒；scan 侧同口径）；P2 `4a45c93`（`writePublicVariants` 接 media worker 池：此前不传池逐档串行，24MP 全量档 8 次编码 ≈3.9s/张 是 B-02 超标主因）；P3 `bc474e2`（导入期 `thumbnailPlan` 只出最小档 ≤480——B-01 规格口径落地；锁外后台补全 `completePublicVariants` 缓存复用只补缺档，路由层 fire-and-forget，`backgroundDerivation` 开关生产/e2e 开、单测关；信封/载荷/SSE 事件零变化——studio-http.md 一字未动；D-094 语义细化：导入期缩略图 + 后台补全，最终档位仍齐）；P4（measure verdict 对齐 §5.1 三档 + 复测）：**B-01 7.05s**（首测 184.85s）、**B-02 2.061s/张**（103.05%，判定线内）、B-03 386.8MB、B-04 55.9ms——四项全过，**G-12 勾选框勾上**（站长「重测再勾」口径）。另坐实并定案 Windows 收尾清场坑（rm+maxRetries 在 sharp 滞留句柄状态下不返回 → 无重试 rm+吞错，w11 手记 §10）。
- **门禁**：P1/P2/P3 每片 `pnpm check` 绿（P2 首笔因命令链断裂在 check 红时提交、amend 修复并登记教训）；P3 加跑 `test:e2e` 25 passed；收口五门禁见 w11 手记 §13。
- **偏差 / 未验证**：B-02 中位 2.061s 高于名义上限 2s 但在 §5.1 的 110% 判定线内（三次两贴一过，测量噪声带）；后台补全失败静默计数（无独立重试触发点，下次导入自愈）；导入后立即构建的中间态只带低档图（可开站，补全后下次构建齐全）。
- **P5（`f54cd8c`，工程发现）**：sharp/libvips 对路径输入持惰性 mmap、实例到 GC 才释放句柄——render.ts 缓冲输入根治（视觉 git clean EINVAL 19 连挂、单测 rm EBUSY/挂死同根因）；防御层（stopServer 吞错 rm、visual reset 重试）保留。

### Round 50（2026-10-26，收口批准备轮：三 ADR 与冻结文档同步，主会话纯文档批）

- **任务**：波次 3 交付的三份手记各开一篇 ADR 并做冻结文档同步，为收口批工作树（Studio 导出按钮实现 + M04-R05 实现）铺契约：ADR-0050（Studio「导出 zip」：`POST /api/export` 同步直回、复用 `runExport`、落 `<project>/exports/`）/ ADR-0051（`skill-commands.md` §2.1 十三格「待实现」勘误为「阶段 2」）/ ADR-0052（M04-R05 发布级升级按 D-038 既有设计在 validation 装配层实现，**纠正停工手记 §5 的「新 code」路线**——C-Q01 明写「不新增 code」，severity 三级词表无 blocking 值，升级语义的登记归属本来就是 validation）。
- **冻结文档同步**：`studio-http.md` §3 增 `/api/export` 路由行、`project-layout.md` §2 增 `exports/` 目录行与树图一行（均 ADR-0050 授权）；`skill-commands.md` §2.1 十三格状态勘误（ADR-0051 授权）；**diagnostics.md / checks.md / data-model.md / build-output.md / packages.md 零改动**（ADR-0052 全走既有拍板区）。决策表新增 D-189 / D-190 / D-191。
- **边界**：本批纯文档 + 三篇 ADR，零代码零测试；实现归收口批工作树（任务书 `docs/dev/closeout-brief.md`，分支另建）；「已接受」状态中 ADR-0050 的两个体验点（同步直回、落盘 exports/）为主会话按方案手记推荐口径定死，站长可否决重开。

### Round 51（2026-10-27，收口批复验与续轮准备：两 ADR 与冻结文档同步，主会话批）

- **复验**：收口批工作树（`feat/closeout-batch`，基线 `main@8f7ed11`，6 提交，28 文件 +1711/−41）主会话独立复验通过。五门禁全部自跑：`pnpm check` exit 0（134 文件 / 1566 通过 + 1 跳过）、`test:e2e` 27 passed、`test:visual` 102 passed + 125 skipped、`fixtures:verify` 8 通过 + 1 跳过、`docs:check` 9 条规则全 ✔；冻结契约（`docs/specs` + `docs/architecture`）零 diff、无新依赖与 lock 变化、诊断码表与 i18n 文案零 diff、`typical` 夹具维持零诊断。4 张重制视觉基线经 sharp 逐像素独立复核：差异全部落在单一 153×36 / 154×36 的按钮行内（占画面 ~0.3%，最大通道差 215），别处零变化——「diff 仅限导出按钮行」的断言独立成立。首轮 `pnpm check` 曾 exit 2（`ENOENT … test-results`），根因是主会话自己把 `check` 与 Playwright 两条门并行跑造成的目录竞态，单独重跑 exit 0；**教训入档：同一棵树内不并行跑会碰同一份临时目录的门禁**（与 ADR-0049 之前的 43xx 端口互撞同族）。
- **任务**：站长 2026-10-27 对收口批手记 §2 四项拍板（选项 2/1/2/1）中需要 ADR 的两项由主会话落定——ADR-0053（只读链呈现发布级升级：`check` 值增 `wouldBlock[]`、§5.2 增一项读盘、退出码不变）/ ADR-0054（`publish-record.json` 的 `blocking[]` 增 `origin: 'user' | 'rule'`，**不扩** `decision` 词表）。两篇各纠正了上游一处：手记把值契约权威引成不存在的「`checks.md` §5.2」（实为 `skill-commands.md` §5.2 + §3.2），拍板建议的 `decision: 'previously-published'` 会把「规则原因」混装进定义为「用户选择」的字段——查证 `build-output.md` §10 后回报两种形状，站长二次拍板选独立字段。
- **冻结文档同步**：`skill-commands.md` §5.2 两处（「读」增 `publish-record.json`；`wouldBlock[]` 字段说明与三条约束）+ §5.4 两处（`--exclude` 行的留档说明、D-162 排除语义句的「形状不变」改为「增 `origin` 键、`decision` 词表不变」），`build-output.md` §10 两行（`blocking[]` 类型与说明、`excluded[]` 不带 `origin` 的口径）——均 ADR-0053 / ADR-0054 授权；`checks.md` / `diagnostics.md` / `data-model.md` / `packages.md` / `studio-http.md` / `project-layout.md` 零改动。决策表新增 D-192 / D-193。
- **边界**：本批纯文档 + 两篇 ADR，主会话零代码零测试。接线（拍板 §4.1 只读链、§4.3 `origin`）与样式（§4.4 `ui-kit.css` 间距）归收口批工作树续轮，任务书另出；拍板 §4.2（补集口径的两个语义边界）已定案，随汇流轮 Round 记录落账。汇流仍待站长拍板，合并时补 Round 记录、销 ADR-0027 §3-2 的「未实现」登记（ADR-0052 §3-4）、追认工作树的 `docs/README.md` 索引 +3 行（报告写 +2，实测 +3，均为 `--write-index` 自动生成条目）。

### Round 52（2026-10-27，收口批 R1+R2 汇流：ADR-0055 勘误与「发布级=完整检查」定案，主会话批）

- **汇流**：站长 2026-10-27 拍板「接受，补 ADR 后汇流」——先接受 R2 把显式 `--level publish` 展开为完整检查的口径，由主会话开勘误 ADR，再合并。主会话落 `ADR-0055` / D-194（`49ac98d`：ADR + `skill-commands.md` §5.2 一行 + 决策表 + `docs/README.md` 索引，4 文件 +55/−1），随后以 `--no-ff` 将 `feat/closeout-batch`（基点 `ef395de`，12 笔：R1 六笔 `685b151` / `7e94cf4` / `be200fe` / `7d3ae45` / `e886cf3` / `faa7619`，并入 main 的 `5fa6f3f`，R2 五笔 `83253d6` / `1d5d8b2` / `4d6da1c` / `22e9f89` / `ffe9789`）并入 `main`（合并提交 `2749ab0`，37 文件 +2375/−61，零冲突）；未 push、未 rebase（R1/R2 提交号原样保留）。
- **发布级=完整检查定案（ADR-0055 / D-194）**：显式 `--level publish` 展开为 `save+relation+source+publish`，`value.level` 报告展开后的级别集，退出码契约不变，`packages/checks` 零改动；默认三级与 `--only` 口径不动。起因是 ADR-0053 §2.2-3（wouldBlock 项须共现于 `conclusions[].diagnostics`）与 §3-3（`check --level publish` 恰一项）在窄读法下互斥——CHK-12 是唯一 publish 级规则，`work.series_single_member` 由关系级 CHK-08 发出；实现者按 `checks.md` §2「发布是独立的一轮完整检查」宽读法落地并升级，站长复核后接受。勘误的是 ADR-0053 的隐含前提，不是实现。
- **拍板 §4.2 的两个语义边界（定案备查）**：「曾公开」维持「当前作品 − 上一版 `excluded[]`/`blocking[]`」补集口径。边界 1：上一版发布后新建的单成员组照会被误判「曾公开」；边界 2：非粘性——被升级排除一次后其 id 进入新记录 `excluded[]`/`blocking[]`，第三次发布按补集反而不拦。ADR-0052 决定节不就地改，以本记录为准。
- **销项**：ADR-0027 §3-2「CHK-08 发布级升级（previously-published）未实现」按 ADR-0052 §3-4 在本记录销项——发布级升级已由 `be200fe` 在 validation 装配层落地，零新增诊断 code。
- **追认**：① R1 的 `docs/README.md` +3 行（`--write-index` 自动生成条目；报告写 +2、实测 +3）；② R2 两处白名单外改动——`packages/skill-cli/src/index.ts` +3（导出 `inferBlockingOrigin` / `BlockingOrigin`，让 Studio 与 CLI 共用唯一推断；执行者已申报）与 `apps/studio/src/ui/data/types.ts` +1（`PublishRecordPayload.blocking[].origin: string` 投影镜像；执行者未申报）。两处均为「推断只有一份实现」的结构必需，主会话复核接受。
- **合并后门禁（`main`，串行自跑）**：`check` 首轮 exit 1——`tests/fixtures/git-service/service.test.ts` 的 F-GIT-02 在 20 000ms 超时（同文件其余真实 Git 用例 8.6s / 7.4s，机器高并发下进程启动抖动；merge 未触碰 `git-service`）；该文件隔离复跑 5/5 通过（该用例 3.1s）、整道复跑 exit 0（135 文件 / 1579 通过 + 1 跳过，41.0s）。其余四项一次通过：`test:e2e` 27 passed（45.8s）、`test:visual` 102 passed + 125 skipped（2.7m，基线零 diff）、`fixtures:verify` 8 通过 + 1 跳过、`docs:check` 9 条规则全 ✔。**门禁仍须串行**（Round 51 教训）；真实 Git 夹具用例对并行负载敏感，红灯先隔离复跑再判定。
- **边界**：合并结果与 `49ac98d` 对比 `docs/specs` + `docs/architecture` 零 diff（分支自身冻结文档零改动；全批唯一冻结改动是 main 侧 ADR-0055 授权的一行）；依赖与 lockfile 零 diff；`diagnostics.md` 与 i18n 文案零 diff。仍开放（不阻塞）：`skill-commands.md` §9 声称的 `scripts/check-skill-commands.mjs` 不存在，待站长定「补脚本」或「勘误 §9」（ADR-0053 §4-4）。

### Round 53（2026-10-29，Wave 12 · 12-A 页面搭建收口：S0～S6 六片 + S3-R1 微修，工作树批）

- **范围**：工作树 `page-builder-w12`（分支 `feat/w12-page-builder`，基线 `9983bd8`）交付任务书 `wave12-page-building-brief.md` 的 12-A 全部六片；不 push、不 merge，验收后由站长决定汇流。
- **契约落地（S0 批，前序）**：ADR-0056（页面生命周期四路由）、ADR-0057（`PageSummary.parentId` / `WorkSummary.coverAssetId` 投影、`inNavigation` 按 `Project.navigation` 派生）、ADR-0058（页面 `body` 界面退场，服务器特权保留）、ADR-0059（保存后自动构建策略）；`studio-http.md` §3 在 ADR 点名范围内同步。
- **本轮六片**：S1 页面生命周期服务端（创建 / 复制 / 删除子页守卫，锁内原子写）；S2 页面列表 + 新建三步向导 + 导航编辑器（`#/navigation` 第 9 入口，导航写入同锁回写 `inNavigation`，正文编辑退场）；S3 三栏搭建器外壳（240 / auto / 320）+ 模块添加 / 复制 / 删除 / 拖拽（`insertModule` / `duplicateModule` / `moveModuleTo`，catalog section 目标索引映射表重映射）+ detail-preset 只读；S4 内容组装（作品 / 合集 / 素材三取材器收进 Drawer，`WorkSummary.coverAssetId` 封面缩略图，条目 80px 缩略图 + 拖拽排序，目标板块级显示模块标题并联动画布高亮）；S5 保存与预览循环（`Ctrl/Cmd+S` / `Ctrl+Enter` / `Esc`，保存后自动构建 + SSE 进度 + buildId 刷新，预览语言按 `site.locales`、设备四档 390/767/1120/1600、iframe 指向当前页、脏横幅、issue.path 映射字段标红滚动）；S6 收口（搭建器四态视觉基线 4 张 + 文档 + 手记）。
- **S3-R1 微修（提交 `c382855`）**：Esc 取消选中改挂 document 级 keydown（添加面板 / 删除确认开着时不抢，`!defaultPrevented` 让路给 Base UI 弹层自管）；添加 / 复制后的焦点链改双 rAF（等 SideDialog 关闭时 Base UI 的焦点还原落地）；修一个 **S3 既有缺陷**——Base UI 菜单挂在卡片自身 React 子树里，菜单项激活点击沿传送门逻辑树冒泡回卡片 `onClick`（重选旧下标），覆盖「复制 / 删除后选中相邻模块」的迁移，四个菜单项 handler 补 `stopPropagation`；卡片摘要 section 简介从硬编码 `'zh-CN'` 改传 `sourceLocale`。
- **决策**：① S4 起取材器收进 `SideDialog`（Drawer 壳传送门内容，网格 / 树本体导出供 SSR 单测，沿用任务书「ui-kit 无通用 Dialog，浮层用 Drawer」口径）；② 设备宽度四档不动 `DeviceKind` 枚举，给 `DeviceFrame` / `PreviewFrame` 加 `maxWidth` 档位 prop（`data-device` 仍表达形态语义）；③ 预览快捷键 `isPreviewShortcut` 与 issue 定位 `issueAnchorSelector` / `issueModuleIndex` 落 `page-editor-model.ts` 纯函数层（可单测，不进 ui-kit）；④ 作品选择器按 schema 实情只接 `fixed.workIds`（任务书 §2.6 行内「catalog 条目用」无字段承接，记偏差）；⑤ 窄屏（<1200px）结构栏 / 检查器降抽屉未做（S3 起在案偏差，沿 ui-kit 既有断点口径另批处理）。
- **验证（收口态，2026-10-29 实测）**：`check` 138 文件 1664 通过 + 1 跳过（本轮自 1640 起 +24 条单测）；`docs:check` 9 规则绿；`test:e2e` 36 通过（新增 Esc / 焦点链 / 取材器链路 / 保存预览循环四条）；`test:visual` 109 通过 + 125 跳过（新增搭建器四态基线：空页 / 选中模块 / 取材抽屉 / 预览模式；`builder-*` 旧三张零变化——缩略图只出现在选中模块态）；`fixtures:verify` 8 通过 + 1 跳过（`typical` 夹具字节未动）。手记见 `docs/records/2026-10-29-w12-12a-收口手记.md`。
- **主会话复核（2026-10-29，通宵批四笔）**：S3-R1 `c382855` / S4 `196de50` / S5 `5974e76` / S6 `5f3303b` 逐笔核 diff（Esc document 级监听与对话框让路、双 rAF 焦点链、菜单四项 stopPropagation；五个取材纯函数；自动构建 ref 防重入与 issue 定位映射；四态基线），整批边界核对——基线变化恰好 4 张新增 builder 四态、冻结契约零 diff、锁文件与依赖清单零 diff、`typical` 夹具零改动；五门禁主会话串行复跑全绿（check 138 文件 **1664** 过 + 1 跳过——工作树三份文档原记 1663，主会话勘误 `1d4c548`；docs:check 9 规则；e2e 36；visual 109 过 + 125 跳基线零漂移；fixtures 8 过 + 1 跳）。
- **汇流（Round 53，2026-10-29，主会话）**：站长拍板四项——① 12-A 免实操走查放行（任务书 §1.3 三个产品句走查**后续补**，通过前不称「产品验收完成」）；② 先汇 `main` 再开 12-B；③ 窄屏（<1200px）结构栏/检查器降抽屉**另批处理**（不进 12-B）；④ catalog 条目不接作品选择器的口径**追认为最终口径**（条目 schema 无作品列表字段，将来要扩须另开 ADR）。主会话以 `--no-ff` 并入（合并提交 `364d4ef`：分支 23 笔，90 文件 +10179/−1962，零冲突；未 push、未 rebase）。合并后 `main` 五门禁串行复跑：`check` 138 文件 1664 通过 + 1 跳过（与工作树收口态同数；ui-kit `side-dialog` 等 S0～S3 侧单测已含在 138 文件口径内）、`docs:check` 9 规则绿、`test:e2e` 36 通过、`test:visual` 109 通过 + 125 跳过（基线零 diff）、`fixtures:verify` 8 通过 + 1 跳过。12-B（S7～S12）随即在同一工作树 `feat/w12-page-builder` 开工。

### Round 54（2026-10-29，Wave 12 · 12-B 页面搭建收口：S7～S12 六片，工作树批）

- **范围**：同一工作树 `page-builder-w12`（分支 `feat/w12-page-builder`，基线 `022cb6a`——开工三步把 main 并入本分支作 12-B 基线，快进合并后 `check` 138 文件 1664 过 + 1 跳过基线绿）；S7～S12 六片一批到底，不 push、不 merge，验收后由站长决定汇流。
- **本轮六片**：S7 页面结构与地址（`POST /api/content/page/:id/structure` 与 `:id/address` 按 ADR-0056 已登记契约落地——同级顺延「跨组补位/让位、组内按临时位次轮转」，I-07 子树前缀拒绝带顶层 `children`；检查器补父级/同级排序/按语言地址，逐行直发路由不走草稿保存循环）；S8 组装深度（作品选择器全选当前筛选与按合集导入、合集成员预览、条目聚焦联动画布高亮、「加一组」组合块 `insertModuleGroup`、同标题重复提示）；S9 多语言填充（页面 intro `introLocales` 与章节 intro 按 `site.locales` 语言 tab、未填写回退提示与从源语言复制、预览语言无地址「未发布此页」说明页替代 404）；S10 配方与模板联动（内置配方常量表 + 向导卡面 chips + 创建后一笔 savePage 套用空模块、版式卡当前模板能力行；换版兼容提示沿用 Round 44 的四块预览未改）；S11 校验安全网（`pagePendingItems` 六类内联口径 + 画布「本页 N 处待处理」汇总条逐项跳转、发布面板保留全部诊断并按最近编辑页过滤 + 「先去检查这一页」链接）；S12 收口（visual 连跑两轮 + 文档）。
- **决策**：① S9 页面 intro 草稿保持源语言串 `intro` 不变、新增 `introLocales` 承其余语言键（改动面最小，保存补丁整对象替换时合并）；② 导航 label 保持行内逐语言输入形态（S2 密排行），只补未填标记与复制按钮（记偏差待追认）；③ 发布面板过滤范围 = StudioApp 在 hashchange 事件里记录的最近编辑页（事件驱动，规避 effect 内同步 setState 的 lint 红线）；④ 配方套用失败的 `savePage` 静默不阻断（板块留空手动加，S2 旧行为，记偏差）；⑤ e2e 建页统一「轮询 `/api/state` 就绪 + 同地址幂等复用」（壳可见 ≠ 服务端已 open）。
- **验证（收口态，2026-10-29 实测）**：`check` 138 文件 1703 通过 + 1 跳过（本轮自 1664 起 +39 条单测）；`test:e2e` 40 通过（新增改地址→重建→旧地址 200、组合块插入、多语言预览说明、missing 目标→汇总条→发布面板本页提示四条）；`test:visual` 109 通过 + 125 跳过**连跑两轮全绿**（基线变更 6 张 builder 系 + 1 张向导开态（共 7 张）——页面设置新增区、加一组按钮、简介 tab、配方 chips、汇总条各按其提交正文；`builder-1366x900-preview-mode.png` 零变化）；`docs:check` 9 规则绿；`fixtures:verify` 8 通过 + 1 跳过（`typical` 夹具字节未动）。零新增诊断 code、零新增依赖、`packages/*` 零改动、冻结契约零 diff。手记见 `docs/records/2026-10-29-w12-12b-收口手记.md`。**12-A 三个产品句 + 12-B 各片的人工走查待做，此前不称「页面搭建验收完成」。**
- **站长追拍（2026-10-29，收口批后）**：对 12-B 手记 §5 的两项拍板——① 导航 label 页签化**另开小批**（不进 12-B，行内逐语言输入 + 标记/复制维持现状）；② 配方套用失败**补行内提示**，当批落地：向导在配方空模块的 `savePage` 失败时留在原页给行内提示（页面已创建、下一步/提交禁用防重复创建），用户点「继续前往搭建器」收尾；单测 +2（提示形态与正常流不渲染）。
- **追拍小批（2026-10-29，同一工作树）**：导航 label 页签化落地（`96b8215`：`NavigationPage` 逐语言堆叠输入改 S9 同口径语言页签，复用既有文案键 `labelUnfilled` / `copyLabelFromSource`，空语言兜底 `[sourceLocale]`，排序/增删/拖拽处理器零改动；`navigation-1366x900.png` 有意重制）+ 手记 §5-2 落地补记（`dcf2479`，提示词误写 §5-1 的落点勘正）。主会话复核：基线 delta 恰 1 张、冻结契约 / `packages/*` / 锁文件 / 夹具零 diff，五门禁串行复跑全绿（check 138 文件 1707 过 + 1 跳、docs 9、e2e 40、visual 109 过 + 125 跳两轮全绿、fixtures 8 过 + 1 跳）。
- **汇流（Round 54，2026-10-29，主会话）**：站长拍板「免人工走查放行，剩余部分全收进收官批」；主会话以 `--no-ff` 并入（合并提交 `dbc68d1`：分支 10 笔，37 文件 +3491/−104，零冲突；未 push、未 rebase），合并后 `main` 五门禁串行复跑全绿（`check` 138 文件 1707 过 + 1 跳、`docs:check` 9 规则、`test:e2e` 40、`test:visual` 109 过 + 125 跳基线零 diff、`fixtures:verify` 8 过 + 1 跳）。随后主会话清理五棵已并入的旧工作树与分支，落 **Wave 13 收官批**任务书（`docs/dev/wave13-finish-brief.md`：窄屏降抽屉 / 检查更新·手动提示（ADR-0060）/ §9 断言脚本 / 英文 i18n 缺口），工作树 `studio-w13-finish`（`feat/w13-finish`）开工；Round 55 归 Wave 13。

## 14. 建仓前准备清单（G-01～G-12）
**读法**：这 12 项是「写代码之前必须有、且写完即冻结」的设计物。冻结的意思是——后续要改，必须新增一条 ADR 说明为什么改，而不是就地改。

**排序原则是依赖，不是重要性**：数据模型不定，目录契约写不实；目录契约不定，产物契约与诊断表没有落点；接口签名不定，门禁写出来也没东西可检查。

### 14.1 清单

> **状态（2026-10-18，Round 18 更新）**：12 项 **全部就绪**——11 项 `status: frozen` 的契约：G-01 / G-02 / G-08、G-03（50 code）/ G-04（12 规则）/ G-05（模板契约）、G-06（命令面）/ G-07（13 包）/ G-09（测试策略）、G-10（工具链，Round 14）、G-12（性能预算，Round 18，`ADR-0014`）；外加 G-11（治理，Round 13，`living` 但内容定稿）。三份后补的规格共 24 条待确认（S-Q 7 / P-Q 7 / TS-Q 10）已全部裁决并入正文，分别由 ADR-0003 / ADR-0004 / ADR-0005 与各文件「已关闭的待决项」一节承载。索引与依赖图见 `docs/specs/README.md`。G-10 的配置文件随阶段 0 建仓生成（Round 15 已生成并验证：`pnpm check` / `pnpm docs:check` 全绿）；G-12 的测量脚本与首条基线记录排在阶段 1 收尾之后（P3/P4 已完成，脚本进阶段 2 首轮；预算本身已冻结，不带脚本也能判「这版变慢了」）。

| # | 准备项 | 产出物（写在哪） | 不先做的后果 | 批次 |
| --- | --- | --- | --- | --- |
| G-01 | **数据模型** | `docs/specs/data-model.md` + `packages/core-schema` 的 zod 定义：Work / Series / Frame / Page / Module / Address / ProjectManifest | schema 会被实现倒推成「好写的样子」，然后四处漏字段（M04-R02 的一图多组照、M08 的地址联动都会在这里破） | 1 |
| G-02 | **用户项目目录契约 v1** | `docs/specs/project-layout.md`：`project.json` 字段表、`content/` 布局、`assets/` 放什么、`.drafts/` 语义、`.lock` 语义、`schemaVersion` 迁移位 | 目录一旦被用户数据填充就几乎不能改；这是**唯一改一次要写迁移器**的文件 | 1 |
| G-03 | **诊断 code 表** | `docs/specs/diagnostics.md` + `packages/i18n` 的 code 目录：`{ code, severity, params[], 文案键 }`，先 20–30 条 | 规则里会开始拼中文句子，换语言要重写规则（C-12 已列此坑） | 2 |
| G-04 | **分级检查规则清单** | `docs/specs/checks.md`：12 条左右的规则，每条写「读什么 → 判什么 → 输出哪个 code → 结论过期条件」 | 「检查」会变成一个越来越大的 if 块，且无法回答「哪条结论因为什么过期了」 | 2 |
| G-05 | **模板运行时契约** | `docs/specs/template-contract.md`：模板如何声明模块、插槽、令牌消费、预设清单（≥5 套） | 模板格式会被第一套模板绑死，后面 4 套要重写 | 2 |
| G-06 | **Skill 命令规范** | `docs/specs/skill-commands.md`：命令面 = 5 条业务命令 + `session` 组；参数校验、退出码表、`.lock` 语义、幂等断言 | Skill 与 agent 会各自发明参数，兼容性无从验证（PRD 明确三 agent 兼容未验证） | 2 |
| G-07 | **13 个包的接口签名** | 每个包 `src/index.ts` 的导出清单 + `docs/architecture/packages.md` | 包边界门禁能跑，但「谁导出什么」靠实现决定 → 循环依赖从这里长出来 | 3 |
| G-08 | **构建产物契约** | `docs/specs/build-output.md`：`dist/<locale>/` 结构、`site-manifest.json` 字段、`sourceFingerprints` 算法 | 结论过期判断、部署迁移、撤回都会各自实现一套指纹 | 1 |
| G-09 | **测试策略** | `docs/dev/testing.md`：三层分工（单元 / 契约 / e2e）、minimal–typical–broken 三样本、10 条必测 e2e、结论过期的注入法 | e2e 会长成「截图冒烟」，而真正要防的是迁移与过期判断 | 3 |
| G-10 | **工具链与版本锁定** | `docs/dev/toolchain.md`（已冻结，305 行）+ 建仓时生成的 `package.json` `engines` / `packageManager` / `.npmrc` / `tsconfig.base.json` / `eslint.config.mjs` / `prettier.config.mjs` | 版本漂移没人认领：本机能跑、CI 换台机器就挂（`@types/node` 与运行时大版本不对齐是最典型的一种） | 3（文档已冻结，配置随建仓生成） |
| G-11 | **仓库治理** | `CONTRIBUTING.md` / `GOVERNANCE.md` / PR 模板 / `CODEOWNERS` / 分支与 release 步骤 | 第一个外部 PR 到来时才开始定，会被迫接受别人的默认 | 3 |
| G-12 | **性能预算** | `docs/specs/performance.md`（**已冻结 2026-10-18，Round 18，`ADR-0014`**）：导入 50 张 ≤90s、单图派生 ≤2s、内存峰值 ≤1GB、预览首屏 ≤1.5s，附基准机与测量口径 | 没有预算就没有「这版变慢了」的判断，优化永远排不上 | 3（已完成） |

### 14.2 三批交付

- **批 1（契约核心，G-01 / G-02 / G-08）**：这三项互相咬合，一起写才不会自相矛盾。产出后架构基本定形，可以开始建仓但还不写业务代码。
- **批 2（规则与对外接口，G-03 / G-04 / G-05 / G-06）**：规则、诊断、模板、Skill 四者共享同一批 code 与同一套参数约定，分开写必然漂移。
- **批 3（工程配套，G-07 / G-09 / G-10 / G-11 / G-12）**：可以边写骨架边补，但**不得晚于阶段 1 结束**。

### 14.3 每项的验收写法

准备物和代码一样要验收，否则会写成「看起来完整」的散文。四项验收标准：

1. **能反向生成**：G-01 的 zod 能生成 TS 类型且 `z.infer` 通过 `tsc`；G-08 的 manifest 字段能从一次真实构建里填满。
2. **能被脚本检查**：G-03 的每个 code 在文案目录里必须存在；G-04 的每条规则必须绑定至少一个 code。
3. **有反例**：每个准备物至少举一个「这样写就是错的」的例子，否则读的人不知道边界在哪。
4. **有冻结日期**：每条写「冻结于 YYYY-MM-DD」，未来改它时才知道要开 ADR。

