---
title: W16 S4 强模型执行计划
summary: 内容解析、资源依赖闭包、引用删除守卫与按页 freshness 的受控实现计划
status: living
updated: 2026-11-04
baseline: ef29e08581c124ae2ff48f40c2bfced289c624a0
worktree: E:\project\code\Photography\w16-s4-content-binding
---

# W16 S4 强模型执行计划

## 1. 目标与边界

本轮在 detached 工作树 `E:\project\code\Photography\w16-s4-content-binding` 内，基于
`ef29e08581c124ae2ff48f40c2bfced289c624a0` 及继承的 S0-S3 未提交/未跟踪变更，实现：

1. 以一个 source snapshot 驱动页面板块解析、依赖闭包、检查、预览输入和正式构建输入。
2. 在 `compose` 中提供唯一的 `resolvePageBlocks` 入口，返回有序 `ResolvedBlock[]`、精确依赖集合和结构化诊断。
3. 覆盖 follow/fixed、子合集、单图、组照 cover/member、显式资产、localized text、currentWork、实体链接/锚点及 system legacyPayload。
4. 区分零结果、低于 `min`、preferred 不足和 overflow；不复制、不随机抽取、不静默截断、不擅自改变固定构图。
5. 补齐素材、作品、合集、实例删除守卫，以及跨页实例锚点和实体链接引用检查；保持 I-09/I-12 与 v1/v2 兼容。
6. 按页记录实际输入和闭包，只让被引用对象的变化使对应页面过期；构建检测 snapshot 漂移并保留上一次合法 dist。

本轮明确不做：SSR/HTML 真实渲染、中性骨架、客户端脚本、Studio UI、生产 registry 准入、family.json 改写、批次 D 发布、
S3 资产/证据修复，以及 16 个结构化拒收板块（含 html-reference）的重试、改锚点、修视觉或注册。85 个 adapted 板块仅以
`quarantined/review-only` 资源视图作为解析与测试输入。

## 2. 已拍板项与架构取舍

### 2.1 P2 方案 A

用户已选择方案 A（2026-11-04）：

- 正常零结果使用中性空态，按既有规则可发布。
- 固定构图低于 `min` 默认阻止该页发布。
- 仅当板块定义允许 `neutral-insufficient`、用户明确确认，并保存
  `fallbacks[inputName]={mode:'neutral-insufficient',acknowledgedDigest}` 后允许发布。
- 确认摘要绑定板块版本、输入绑定、内容 snapshot 与 `min` 策略；任一相关变化都会使确认失效。
- preferred 不足独立为 warning；overflow 不静默截断，18 图设计实际只有 3 张时不复制、不随机选、不改构图。

该选择在 `docs/adr/0069-w16-s4-p2-and-diagnostics.md` 登记为 D-215；实现不扩展到 S5 的中性骨架或真实渲染器。

### 2.2 解析与依赖边界

- `compose` 只消费宿主注入的结构化只读 resource view 和同一个 source snapshot，不读磁盘、不查找用户实体。
- `resolvePageBlocks` 作为唯一内容解析入口；输入解析、依赖闭包、fingerprint/freshness 各自保持独立模块，
  但共享 `ResolvedBlock`/snapshot 类型，不再让模板脚本自行解析作品或照片。
- v1 `Page.modules` 保持既有 compose 路径；v2 `layout.mode='blocks'` 走独立 block 路径，不把 modules 推断为 blocks。
- 待绑定组合槽位只属于配方元数据，不计为真实实体引用；删除实例不会删除实体；被链接引用的实例必须先解除链接。
- 页面依赖闭包只记录实际被解析和实际进入输入的实体/资源，不记录未来槽位、未引用照片、原图路径或本机绝对路径。

### 2.3 诊断与契约边界

先以 ADR 授权并登记 S4 诊断，再修改冻结的 `diagnostics.md`、`checks.md` 及代码镜像。规则只输出
`{ code, severity, params, target }`，双语文案由 i18n 查表；不新增未登记 target kind，不拼用户可见句子。

## 3. 文件边界

### 3.1 允许新增/修改的实现文件

- `packages/compose/src/resolve-blocks.ts`
- `packages/compose/src/block-inputs.ts`
- `packages/compose/src/block-dependencies.ts`
- `packages/compose/src/compose-site.ts`
- `packages/compose/src/closure.ts`
- `packages/compose/src/fingerprints.ts`
- `packages/compose/src/freshness.ts`
- `packages/compose/src/page-artifact.ts`
- `packages/compose/src/manifest.ts`
- `packages/compose/src/index.ts`
- `packages/core-schema/src/artifacts.ts`
- `packages/validation/src/`
- `packages/checks/src/`
- `packages/i18n/src/messages/en/diagnostics.json`
- `packages/i18n/src/messages/zh-CN/diagnostics.json`
- `packages/skill-cli/src/check-input.ts`
- `packages/skill-cli/src/check-run.ts`
- `packages/skill-cli/src/commands/content.ts`
- `packages/skill-cli/src/check.ts`
- `packages/skill-cli/src/build-shared.ts`

只在现有导出面确有必要时扩展 `core-schema`、`project-io` 或脚手架测试辅助；不得借 S4 整体重构 compose，
不得改动无关包。

### 3.2 文档与契约文件

- `docs/adr/0069-w16-s4-p2-and-diagnostics.md`
- `docs/ARCHITECTURE.md` §2 与 §13（仅同步本轮决策和实际记录）
- `docs/specs/diagnostics.md`
- `docs/specs/checks.md`
- 必要的 `docs/dev/w16-s4-strong-execution-plan.md` 与边界手记

不改写 `apps/site-runtime/block-adapted/`、`block-drafts/`、`design-exports/`、`style-families/`、S3 证据、`family.json`、正式 registry 或批次 D 资产。

### 3.3 测试文件

- `tests/unit/compose/`
- `tests/unit/validation/`
- `tests/unit/checks/`
- 必要时新增 `tests/unit/skill-cli/` 的 S4 定向用例

测试夹具只构造 review-only 资源和最小内存 resource view，不复制生产资源，不把拒收板块当成功输入。

## 4. 原子实施步骤

1. 核对锁、基线、继承变更、TypeScript 6.0.3、生产 registry 0/0/0 和 85/16 S3 摘要；记录本轮自检基线。
2. 新增 ADR-0069，登记 D-215（P2-A）和 D-216（S4 结构诊断注册），再在 ARCHITECTURE §2 追加决策行。
3. 按 D-216 更新 diagnostics/checks 冻结契约、core-schema 诊断镜像、checks/validation 镜像和中英文 i18n 查表。
4. 定义 snapshot/resource view、解析结果、数量状态、fallback acknowledgement 和依赖标识的最小形状，复用现有 PageV2/BlockInstance/Binding，不造第二套项目模型。
5. 实现输入解析：follow/fixed、子合集、单图、组照 cover/member、显式资产、localized text、currentWork、links/anchor 与 legacyPayload；所有缺失或不兼容情况走结构诊断。
6. 实现数量策略：empty、insufficient、preferred-shortfall、overflow 分离；固定构图按 P2-A 阻断/确认规则处理，不改变资源声明顺序和数量。
7. 实现精确 dependency set 与 page closure，排除未引用实体、本机路径、原图路径和未来槽位；接入 page artifact、manifest 与五类 fingerprint scope。
8. 实现引用守卫：实体/实例删除、跨页实例 anchor、链接引用、配方槽位和 v1/v2 兼容；保留 I-09/I-12。
9. 实现按页 freshness 与 snapshot drift：同一 snapshot 用于检查/预览/构建；构建期间漂移拒绝产物，失败不覆盖旧 dist。
10. 在不改变 S3 资源状态的前提下补定向测试，先跑 compose/validation/checks/skill-cli 相关用例，再修复本轮自身失败。
11. 执行最低验证集和结果核对；如发现契约无法安全落地，停在决策门，不擅自扩展架构。
12. 收尾复核变更范围、锁归属、registry、85/16 状态、S3 摘要、pnpm-lock.yaml 与工作树，不提交、不合并、不推送。

## 5. 验证命令

按风险从近到远执行：

```text
pnpm test -- <S4 定向测试文件路径>
pnpm check
pnpm fixtures:verify
pnpm docs:check
```

依用户要求可补跑 `pnpm test`、`pnpm test:e2e`、`pnpm test:visual`、`pnpm test:desktop`；每条均记录实际退出码、测试数、跳过数和未运行原因，不把未运行项目写成通过。无 node_modules 时只允许 `pnpm install --frozen-lockfile`，安装前后确认 `pnpm-lock.yaml` 无新增变化且 TypeScript 仍为 6.0.3。

## 6. 建议提交切片（本轮不提交）

仅用于后续汇流审阅，不在本工作树执行：

1. `docs/adr + diagnostics/checks/i18n`：先登记决策和诊断契约。
2. `compose block resolution`：解析入口、输入展开、数量状态、依赖闭包。
3. `guards and freshness`：引用守卫、按页 fingerprint、snapshot drift 与旧 dist 保留。
4. `tests and records`：定向测试、验证记录、阶段手记和最终报告。

## 7. 验收清单

- follow/fixed、子合集边界正确；单图、组照 cover/member、显式资产、文本/currentWork、链接/锚点、legacyPayload 均覆盖。
- empty、min 不足、preferred 不足、overflow 独立可观测；P2-A 只允许已确认的中性不足态。
- 缺失引用、跨页实例 anchor、实体/实例/素材/作品/合集删除守卫正确；配方槽位不伪装成实体引用。
- asset 像素/alt、作品封面/组成员、合集成员顺序变化只影响引用它们的页面；未引用对象不使无关页面过期。
- 闭包没有未引用照片、原图路径、本机路径或未来组合槽实体；按页输入摘要可重现。
- 构建前后 snapshot 不一致时拒绝混合结果，并保留上次合法 dist。
- 新诊断严格四字段，代码、severity、params、target 与中英文 i18n 完整一致。
- v1 项目兼容、S1/S2/S3 回归不破坏；16 个拒收项未被触碰，85/16 状态和 S3 摘要不变。
- 正式 black-gold registry 仍为 `0 blocks / 0 compositions / 0 fonts`；工作树无 S3 锁遗留，仅保留本会话锁。

## 8. 回滚与停止条件

- 本轮不提交；回滚仅限删除/反向应用本轮新增文件和精确增补，绝不使用 `reset`、`clean`、`checkout`、`restore` 或整文件覆盖，也不碰继承的 S0-S3 改动。
- 若发现既有冻结契约与 P2-A 不能同时满足，停止相关实现，记录文件/行、尝试、阻断行为与所需决策。
- 若测试失败来自继承基线或环境缺失，保留失败输出，区分本轮回归、既有失败和未运行，不通过修改无关代码掩盖。
- 被中断时不自动删除 `.lock`；只有本会话正常收尾且确认锁仍由本会话持有时，才按项目锁规约处理。

## 9. 执行前自检

- [x] 用户已选择 P2 方案 A；尚未把它当作 S5 渲染授权。
- [x] 工作树为指定路径，HEAD 与基线一致，detached，未创建新树/分支。
- [x] 已创建且确认本会话 `.lock`，PID/sessionId 与交接一致。
- [x] 已确认不调用子代理、不提交、不合并、不推送。
- [x] 已确认 S3 85/16 隔离边界和生产 registry 0/0/0。
- [x] ADR-0069 与冻结契约增补完成；ADR-0070 / D-218 固定编译视图与输入接口。
- [x] 不依赖 S4-B1 的通用业务实现和定向测试完成；其早期验证不计作 85 块具体绑定验收。
- [x] 通用部分最低验证集和保护树核对完成；后续授权叠加层与最终验证另见 §13 和工作树手记。

## 10. 恢复执行的接口自检（2026-11-04）

- 沿用同一 `w16-s4-strong-20261104-exec` 会话锁；旧短进程 PID 已退出，锁不自动清理或替换。
- `BlockSourceSnapshot` 使用既有 ProjectV2/PageV2/Work/Collection/Asset；只读资源投影由宿主提供，参数校验函数沿用 templates 的唯一实现，不增加包依赖。
- `resolvePageBlocks(page, snapshot, options)` 返回实例顺序、解析值、输入状态、四字段诊断、实体引用及按五 scope 的依赖条目。零结果和 preferred-shortfall 是非阻断状态，固定不足和溢出走 D-215。
- 每页摘要使用实际消费的实体字段和资源摘要；合集后代查询记录相关父子边，未引用块和照片不进入页面依赖。
- v1 继续使用原 composeSite；S4 的 v2 页面编译接口不调用旧 renderer。正式 v2 HTML 构建与 manifest v2 的最终装配归 S5。
- snapshot 漂移在产物提升前再次核验；失败清理 staging 并保留旧 dist。新增测试覆盖该真实写盘闸门。
- 本次写入前已留存四类 S3 保护树逐文件 SHA-256 和锁文件摘要，收尾只读比对。

## 11. 新发现的资产契约决策门 S4-B1（已授权）

- 只读核验：85 个 adapted 的草稿均为 `inputs: []`，85/85 未声明 `contentRequirements`；S3 清单和适配证据保持不变。
- 现有声明只能验证资源身份和静态闭包，无法据此知道某张照片、文字或 18 图数量策略对应哪个内容槽。
  通用解析器测试使用独立合成契约，不能把它计为这 85 个具体构图的绑定验收。
- 推荐：另立 S4 的 review-only 内容契约叠加层，逐块声明输入/展开方式/数量要求与证据关联，
  需要用户授权后才制定具体映射；不修改 S3 草稿、HTML/CSS、锚点、证据和生产 registry。
- 备选：本阶段仅交付通用解析/闭包/守卫接口，具体 85 块的内容契约及验证明确递延到后续授权切片；
  不宣称 85 块内容绑定已完成。
- 阻断：具体 85 块的实体绑定与构图数量验收；不阻通用解析、snapshot、引用守卫与基础回归。
- 用户选择：2026-11-04 本执行对话明确“授权”推荐叠加层；权威结论为 ADR-0071 / D-219。
  影响为新增独立审查契约与 85 项具体映射测试；生产准入、S3 改写与拒收重试不在授权内。

本轮文件范围补充：core-schema 的编译视图拆到 `block-artifacts.ts`，checks/validation 各用小文件承接新接口；
skill-cli 的 `block-source.ts` 复用既有内容/页面读取器做 v2 只读装配，`project.ts` 仅增加跳过旧页面解析的选项。
这些均属于 S4 内容装配，不新增 v2 renderer、Studio 操作或项目写协议。

## 12. 独立实现自检与计划差异

- 删除守卫的实际判决位于 checks；validation 仅投影关系诊断，不引入新依赖。v2 CLI 删除只做写版本门前的只读预检，未扩展项目写协议。
- 显式 CHK-10 对 v2 消费同一结果的 save/source 诊断；默认 W16 各阶段结论仍按诊断登记 category 分开。
- 输入 fields 限定 entity-field/current-work；legacy 目录保留 showCount/count，计数只依赖成员和可见性，不带入目标图片。
- 引用清单包含缺失目标以支持守卫；像素闭包仅含实际消费且存在的资产。withdrawn 合集停止子树展开，withdrawn 页面不加载设计资源。
- 只读检查逐语言解析同一 snapshot；结论记录 project.json、内容索引和实际模板资源。构建再核对内容、像素、模板、回收落点与前次 manifest。
- 必跑 pnpm check 会执行既有 S3 的拒收回归；只验证原有拒收结果，不启用 W16_S3_WRITE，不改 S3 档案、草稿、适配字节或证据。
- 完整命令结果、首次失败和保护树核验见工作树手记；S4-B1 已授权，须完成下节实现与验证后再阶段交卷。

## 13. 授权叠加层执行计划与自检

目标：对 85 个 adapted 的既有内容标记建立可复核声明，接入同一 resolvePageBlocks；保留生产 registry 0/0/0。
架构取舍：独立 templates/block-review 纯内存入口；复用既有 schema、参数校验与诊断，不增包依赖、不读 apps。
固定索引 63 块、循环 22 块；detail 使用 current-work.members，其他使用 works/collection 的 cover。
固定数量由真实连续索引决定，循环不猜 preferred；不把静态文字、未来组合槽或拒收锚点当实体引用。

文件边界：新增 templates/src/block-review.ts、docs/dev/w16-s4-review-content.json、
tests/unit/compose/block-review.test.ts；修改 templates/package.json、契约导出白名单、
compose/block-inputs.ts 的已有 current-work 数量投影，以及 ADR/D 编号、template-contract/packages 和阶段记录。

原子步骤：

1. 先记录授权、ADR-0071、D-219，再修改冻结契约和公开面登记。
2. 从已成功矩阵逐项核验身份和原始/草稿/适配摘要，新增独立内容声明；只读取原有字节。
3. 实现严格声明形状、证据一致性、标记范围映射与 review-only 投影；不渲染、不执行。
4. 让 current-work 的图片字段数量按实际消费图片计算，其他文字上下文行为保持。
5. 逐块验证 85 项；反例覆盖短缺、overflow、循环、摘要/标记漂移、拒收隔离和生产拒绝。
6. 定向测试后重跑 pnpm check、pnpm fixtures:verify、pnpm docs:check；记录退出码和测试数。
7. 复核 693 个保护文件、锁文件、TS6.0.3、85/16 与 registry，完成手记并仅释放本会话锁。

提交切片建议（仅审阅，不执行提交）：授权契约；独立声明/投影；current-work 修正与实际85测试；记录/验收证据。
回滚：仅对本切片新增文件及精确 hunk 反向增补，不还原或覆盖继承文件，不使用 reset/clean/checkout/restore。

验收清单：

- [x] 85/85 声明摘要与真实标记一致；16 项拒收不出现在声明中。
- [x] 固定槽 min/max 与索引一致，循环不猜张数，detail members 按实际图片计数。
- [x] 零结果、短缺、overflow 分开；不复制、不随机、不截断，不授予中性不足态。
- [x] 声明/证据漂移失败关闭；投影始终 review-only，生产 loader/registry 不引用该入口。
- [x] 四根验证、保护树和锁文件核验完成；S5/许可/视觉遗留归属明确。

自检：本计划沿用用户已授权的 S4 边界，新增独立公开子路径是隔离审查能力所需且已通过 ADR 登记。
没有新增运行时依赖、实体模型、渲染器、UI、生产准入或拒收修复。当前无新增待拍板项；实现发现边界冲突即停相关部分。

## 14. 主对话独立验收定向返修计划（2026-11-04）

目标：修复 neutral 骨架输入漏记和空辅助输入误触发整块空态；本轮只表示验收返修完成、等待主对话复核。
沿用 P2-A、S4-B1 与既有 chrome 语义；不重开政策、不进入 S5、不新增模型、依赖或诊断。

架构取舍：仍以 resolvePageBlocks 为单入口。auto/neutral 均登记骨架实际消费的导航与本地化页脚；
导航仅投影相关项的标签、顺序、地址和目标可见性，不把 project 或页面索引整体加入闭包。
输入解析保留真实空值与依赖，整块空态按 required、role 和既有 empty 策略归属，
可选辅助或装饰输入不得覆盖真实主内容；legacy 同样区分正文/作品/目录条目和标题/简介。
error、已确认不足态、正常主内容零结果的判定优先级保持，min/preferred/overflow 与确认摘要规则不变。

涉及文件：packages/compose/src/resolve-blocks.ts；tests/unit/compose/resolve-blocks.test.ts、
block-freshness.test.ts；本计划、工作树手记、ROADMAP 的现行 S4 状态。
相邻辅助文件只有确有必要才精确调整并记录原因；冻结规格、S3 资产/证据、生产 registry 不修改。

原子步骤：

1. 实时核对 HEAD/detached、Git 状态与锁，独占创建本对话 session 锁，保存六个候选文件前像与全仓文件摘要。
2. 先新增 neutral/auto freshness、可选辅助空值、legacy catalog/section/gallery 与 P2-A 回归；运行定向命令留存首次失败。
3. 修正骨架输入投影，验证标签/顺序/地址/目标可见性/本地化回退和不相关变动的隔离。
4. 修正输入角色及整块空态聚合，保留实际输入，不特判绕过 catalog，不放松数量或确认规则。
5. 定向与全量验证，记录真实退出码、测试数、首次失败与最终通过，核对保护摘要及未改文件。
6. 精确同步记录，确认无新待拍板项；只释放本次创建且核对归属的锁，不声明主对话验收通过。

验证命令：

```text
pnpm test -- tests/unit/compose/resolve-blocks.test.ts tests/unit/compose/block-freshness.test.ts tests/unit/compose/block-closure.test.ts tests/unit/compose/block-review.test.ts
pnpm check
pnpm fixtures:verify
pnpm docs:check
git diff --check
```

另以 SHA-256 对照本轮前像、四棵 693 文件保护树、S3 证据和 pnpm-lock.yaml；核实 TypeScript 6.0.3、
85 adapted / 16 adaptation-rejected、registry 0/0/0。不运行 e2e、visual 或 desktop。

提交切片建议（仅审阅、不提交）：两个缺陷的失败回归；对应最小实现；最终证据与进度记录。
回滚：依本轮前像生成反向 hunk，只撤本轮六个文件的增补，保留此前全部未提交交付；
禁止 reset/clean/checkout/restore、整文件覆盖或自动清锁。前像与日志目录保存在本轮 .lock 的 evidenceDirectory。

验收清单：

- [x] neutral/auto 的实际导航与页脚变化产生 stale，未消费语言/字段和无关页面保持 fresh。
- [x] 可选文字未绑定与绑定为空的整块状态一致；有效 catalog/section/gallery 不因标题/简介为空而误判。
- [x] 真正主内容零结果仍为 neutral-empty；min/preferred/overflow、有效确认与确认失效均未回退。
- [x] 指定验证全部如实记录；S3 字节、85/16、隔离与 registry 0/0/0、锁文件和工具链不变。
- [x] 无新增阶段内待拍板项；已核对本轮锁归属及正常收尾释放条件，交回主对话复核。

执行前自检：基线与 detached 已复核、根锁原本不存在；新锁 sessionId 为
w16-s4-strong-20261104-acceptance-repair，持锁进程 PID 62300。已留存 1669 文件摘要、六个文件前像；
初始 git diff --check 退出 0。计划不越出获授权的两项解析修复，不创建树/分支/对话、不委派、不提交。

返修执行结果：本节计划的六个文件内完成，无相邻辅助实现或冻结契约改动。
新增 35 项回归；首次四文件定向退出 1（21 失败 / 131 通过），补显式 empty 策略后另有一次预期失败
（1 失败 / 154 通过），最终退出 0（4 文件 / 155 通过）。完整 pnpm check 首次因新增测试 lint、
后因三个返修文件格式分别退出 1；修正后退出 0（166 文件 / 2058 通过 / 1 跳过，保留 Studio 3 条既有 warning）。
fixtures:verify 退出 0（2 文件 / 8 通过 / 1 跳过）；docs:check 退出 0（10 条规则）。
日志、前像与返修差异均在本节记录的临时证据目录；最终文档复跑、diff 检查和锁释放以工作树手记及对话工具输出为准。
已复核 693 个保护文件的路径集合与 SHA-256、85/16 状态、15 html-reference + 1 selector-global、
registry 0/0/0、pnpm-lock.yaml 和 TypeScript 6.0.3 均不变。不运行 e2e/visual/desktop。
阶段内无新增待拍板项，P2-A / S4-B1 继续沿用既有权威记录；本轮只交回主对话复核。
