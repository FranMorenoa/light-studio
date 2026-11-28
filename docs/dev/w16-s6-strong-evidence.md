---
title: W16 S6 强模型实现与验证证据
summary: 单一搭建器、共享校验、真实预览的实测结果、失败修复和精确回滚
status: living
updated: 2026-11-06
sources:
  - docs/dev/w16-s6-strong-execution-plan.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/adr/0073-w16-s6-studio-catalog-api.md
  - docs/adr/0074-w16-s6-shared-read-surfaces.md
  - docs/adr/0075-w16-s6-editor-write-and-resource-boundary.md
  - docs/adr/0076-w16-s6-compositions-and-migration-surface.md
  - docs/adr/0077-w16-s6-preview-resource-mount.md
---

# W16 S6 强模型实现与验证证据

本文件记录本轮实现证据，等待主对话独立验收；不声明 S6 整体完成或进入下一执行阶段。未使用子代理或派生执行对话，没有独立子代理评审。没有提交、合并、推送或创建分支。

## 环境与保护

- 工作树：E:/project/code/Photography/w16-s6-studio；detached HEAD 保持 ef29e08581c124ae2ff48f40c2bfced289c624a0。
- 继承基线以准备阶段源树/本树 948 个差异文件 SHA 一致、245 条状态一致为起点。本轮另核对源树 w16-s5-block-runtime 的 HEAD 与 245 条状态，按文件逐字节比较形成本轮差异；不把对 main 的完整 diff 当成本轮改动。
- 报告落盘期间持有本任务 .lock（pid 65184、task=W16 S6 strong execution）；交还时仅触发该持有进程的释放协议并复核，最终释放状态以最终对话为准。没有清理其他锁，测试项目锁在隔离项目内。
- design-exports / block-drafts / block-adapted / style-families 共 693 文件 SHA-256 与继承源一致；正式 black-gold 仍为 0 blocks / 0 compositions / 0 fonts、quarantined。未改原稿、适配视觉语言、生产准入或字体，未执行原始 12 脚本，未下载字体。
- pnpm-lock.yaml 与源树逐字节一致；TypeScript 保持 6.0.3，无新增依赖。测试与截图使用隔离 approved demo-family 和既有合成图片，不是官方组合或设计准入证据。

## 实现与验收对应

| 要求 | 本轮实现与可复核证据 |
| --- | --- |
| 唯一草稿 | PageEditorPage 持有 PageDraft；BlockEditorView 的组合/自由添加共用 layout，安装复制新 ULID，后续配方变化不影响实例。模型测试与真实 E2E 覆盖改参、绑定、排序、替换、删除撤销、保存重开。 |
| 声明驱动 | 参数与变体直接取 BlockManifest；递归对象/数组/数值/枚举/布尔控件，输入绑定按声明开放。缺封面/失效实体/需重绑提示在对应 fieldset；保存失败与真实构建失败的实例诊断可切回并聚焦控件。 |
| 可访问与窄屏 | Ctrl+上下排序、按钮替代拖动；删除焦点到撤销，撤销回实例；替换整页用原生 modal dialog、取消默认焦点、Escape 取消、显示前后块/变体差异。900px 是既有 Studio 最小工作台宽度，900×600 无横溢出；390px 真实站点预览单独验证。浏览器后退与点击导航均在路由卸载前确认，取消后草稿与地址保留。 |
| 服务/CLI 同源 | 保存候选页在 block-project 锁内复用 validateBlockPageDraft / resolvePageBlocks；实例重复、族、kind、变体参数、未知输入拒写且保原字节。CLI check 的同一未知参数反例命中同 code；save/source 拒写，关系/发布问题可保存草稿。 |
| 复制与版本 | v1 可读且不隐式升级，旧页面入口为只读摘要和明确升级；真实 v2 创建/复制/结构/地址/删除已分派。复制重建实例 ID，仅本页锚点重映射，跨页/外链保留。v2 save 不回混 modules/layoutId。 |
| 生产空库 | 目录仅取宿主生产根且按 approved / 摘要校验，quarantined 两个 GET 返回空表；UI 如实空态。族 ID/version/digest 与 page kind 过滤；无第二族按钮或全局皮肤。 |
| 组合导出 | 用户配方写既有 compositions，新 ID 与参数保留，实体绑定转声明槽，不复制绑定实体/实例 ID。GET 复核 kind/参数/槽位。参数本身仍是声明允许的值，不把自由文本当自动脱敏服务。 |
| 显式升级 | plan 只读，apply 明确两项确认并绑定根/planId，复用 S1 可恢复事务和源摘要复核；源文件变化拒绝且保留变化字节。P3/P4 不由该入口决策。 |
| 真实预览 | 一次在途加一次最新待构；POST 前 SSE 缓存、排定补构交错、失败后继续、旧 buildId 覆盖保护有单测。预览用同一 compose/SSR 构建，只读渲染快照注入 /api/preview 挂载；iframe 图片实际解码、manifest buildId、首页与分段地址匹配，无前端假 renderer。 |
| 命令与 Skill | 复用 check/build/session；未造板块 CLI 命令。6 份受影响 Skill 真源调整，现有 skills:gen 生成 version.json 与 skills.generated.ts；ADR-0032～0035 追加适配说明。init 默认 legacy 行为保留，最终默认初始化/发布分派归后续阶段。 |

## 实测命令

以下是本轮实际执行结果；不同测试入口有覆盖重叠，数量不相加冒充唯一用例。端口变量只对对应进程生效。

| 命令 | 退出码 | 实际结果 |
| --- | --- | --- |
| pnpm test -- tests/unit/studio/server tests/unit/studio/ui/block-editor-model.test.ts tests/unit/studio/ui/block-components.test.ts tests/unit/studio/ui/latest-build.test.ts tests/unit/skill-cli/v2-session.test.ts tests/unit/skill-cli/block-build.test.ts | 0 | 增量时点 30 文件 244 通过；后续新增场景由最终 check 覆盖。 |
| pnpm test -- tests/unit/studio/server/compositions.test.ts tests/unit/studio/server/block-save.test.ts tests/unit/studio/ui/latest-build.test.ts | 0 | 3 文件 10 通过；组合 kind/槽类型、CLI 校验与失败后补构。 |
| pnpm test -- tests/unit/studio/server/migration.test.ts tests/unit/templates/exports.test.ts | 0 | 2 文件 7 通过；源变更保护和根导出。 |
| pnpm skills:gen | 0 | 16 份说明书生成与摘要同步；最终 skills:check / commands:check 通过，35 条示例。 |
| pnpm check | 0 | 195 文件，2912 通过 + 1 跳过；类型、lint、323 模块/1288 依赖边界、格式均通过，保留 3 条既有 lint warnings。 |
| PSB_TEST_PORT_BASE=4740 pnpm test:e2e -c playwright.block-editor.config.ts | 0 | 2 条通过；长闭环覆盖安装编辑、保存重开、键盘焦点、取消替换、900px、真实 iframe 图片和失败诊断定位；另一条覆盖未保存草稿的后退/点击取消导航与明确放弃后重开。 |
| PSB_TEST_PORT_BASE=4740 pnpm test:visual -c playwright.block-editor.visual.config.ts --update-snapshots | 0 | 1 条生成场景，4 张本轮新截图；只更新 s6-*。 |
| PSB_TEST_PORT_BASE=4740 pnpm test:visual -c playwright.block-editor.visual.config.ts | 0 | 1 条、4 张实际像素比对通过；1366空态/非空、900窄屏、390真实预览；截图经本执行对话目视检查，不是站长视觉验收。 |
| pnpm test:desktop | 0 | 桌面 build 后 Electron 8 条通过；开发壳自动开项目、拖拽、reveal、单实例、托盘、协议、通知和本地更新清单。没有安装包/SmartScreen 人工验收。 |
| pnpm fixtures:verify | 0 | 2 文件 8 通过 + 1 跳过。 |
| pnpm docs:check | 0 | 10条规则全部通过；首次地图漂移已由既有生成算法同步。 |
| git diff --check | 0 | 无空白错误。 |
| PSB_TEST_PORT_BASE=4740 pnpm test:e2e tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts | 0 | 继承 S5 真实渲染回归12通过。 |
| PSB_VISUAL_SCOPE=block-runtime pnpm test:visual tests/visual/block-composed.spec.ts tests/visual/block-runtime-batch.spec.ts | 0 | 继承 S5 真实构建/审查/中性状态视觉6通过，未更新旧基线。 |

全量普通 E2E/全量旧模板视觉未运行：本轮按风险执行专用 S6、S5 渲染回归和桌面路径；旧模板换版/模块编辑 UI 的历史视觉不作为新版板块编辑器验收替身。性能测量、打包安装、真实通知 UI/SmartScreen、101 项源稿视觉与生产准入均未运行，不属于本轮最小编辑机制证据。

## 首次失败与修复

1. 保存/页面路由的 v2 版本门、公开导出和会话门先有失败测试，再增加显式 block-project 与门面；错误 CLI 参数 --json（另一次 --readonly/--format）是测试调用错误，按真实 args.ts 修正，未改命令契约。CLI 业务阻塞退出码是1，非5，断言已按真实契约修正。
2. 队列在补构微任务排定期间再次请求曾启动3次（预期2）；加入 scheduled 状态，旧 Promise catch 不清掉新 active。新失败后补构测试也通过。
3. 用户组合/升级测试首先因入口缺失失败；实现中修正 MigrationPlan Result 解包、打开项目的前置条件及根导出。新增 kind/slot 反例确认目录漏校验，两例修复后通过。
4. 浏览器第一次因 defineConfig 合并重复 webServer 启动失败，改为显式展开覆盖；组合夹具因序列化时机缺配方，改为稳定 familyId；隐式 label 查询改可访问 combobox name。390px Studio 横溢出按既有900最小工作台边界区分验证，未伪称手机工作台支持。
5. 新键盘测试确认删除后焦点丢失；补撤销/实例焦点及原生确认 dialog。缺封面组件测试先失败，补对应 fieldset 状态。真实失败定位场景曾把空 works 列表当错误，按既有 neutral-empty 契约改为未绑定必需槽；随后无实例 build.stale 被错误显示为可定位按钮，改为普通诊断文本，block.binding_missing 按实例控件定位后通过。
6. 一次与桌面并行的浏览器启动出现空页且未留下具体 pageerror，独立重跑未复现；保留上下文，不归因为产品或环境已修复。后续所有闭环均独立通过。
7. 后退补测首先确认未保存草稿会直接丢失；明确等待脏状态后仍失败，排除测试前置时序。编辑器自己捕获 hashchange 的尝试也失败；改在 StudioApp 更新路由前派发可取消事件，取消时恢复原 URL，再由编辑器确认。两条最终 E2E 通过，含后退取消、点击取消、明确离开和重开不误保存草稿。补测扩展时一处字符串替换转义造成格式器语法错误，已精确修正；未改变运行时契约。红测日志保留 history-readiness.log，最小修复绿测为 history-router-gate.log。
8. pnpm check 首先暴露项目类型收窄、any/import type、测试 tsconfig 纳入、格式及 exports 白名单；逐项修正，最终完整入口退出0。文档第一次失败是新文档未进入生成地图；使用既有生成算法按精确补丁同步。

首败浏览器上下文保存在外部审计目录 C:/Users/fzp/AppData/Local/Temp/psb-s6-resume-bcEa0q 的 e2e-* 子目录；最终日志为 final-check.log、final-e2e.log、final-visual.log。测试生成物不作为正式项目历史。

## 开放事项与边界

- 阻断本轮 S6 最小机制：无新增待拍板项；仍需主对话独立差异审查、复跑和验收，不能由执行对话自验通过。
- 阻断后续生产/发布：P3 旧项目发布/兼容窗口与 legacy 删除政策；P4 首批官方组合；S2/S3 来源许可、原字体、人工视觉与生产准入。这些不阻止空库搭建器和隔离组合机制验证，也不能被本轮测试代替。
- 桌面打包的资源路径仅有代码/单测/开发壳回归；实际安装包资源闭包与签名、更新、SmartScreen 仍由对应后续阶段验收。

## 精确回滚

本轮111个文件（47新增、64修改）清单与职责见 [w16-s6-files.json](w16-s6-files.json)。外部审计目录已保存 rollback/inherited、rollback/s6、rollback/manifest.json 与 rollback/s6.patch；manifest 对每个本轮文件列继承/本轮 SHA-256，新增文件继承哈希为 null。该包只含本轮变化文件，不纳入其他继承差异，也不纳入 .lock/标记。

1. 在本工作树取得自己的 .lock；确认 HEAD、manifest 中所有当前 SHA 与归档相符。有后续改动则停止批量回滚，逐 hunk 合并，不能整文件恢复。
2. 先运行 git apply --reverse --check <外部审计目录>/rollback/s6.patch；通过后按同一个精确补丁反向。补丁只覆盖本轮 hunk；新增文件仅在 SHA 匹配时允许删除，保护资产和用户项目数据不动。
3. 如需分层，按 UI → 服务 → 共享包 → 测试/文档反向对应文件的 hunk；每层重新检查依赖和类型。不能使用 reset/clean/checkout/restore，也不能把 v2 用户文件降回空 modules。
4. 回滚后与 inherited 哈希逐项比较，再运行必要门禁；只释放自己的锁。回滚包自身、用户配方/迁移恢复点/既有 dist 不自动删除。

保护树复核693/693一致，pnpm-lock.yaml SHA-256 为 b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad 且与继承源相同。最终精确回滚包已按本轮111文件重新生成；逐文件 s6Sha256 与当前字节一致，git apply --reverse --check 退出0。补丁字节数与 SHA-256 记录在外部 rollback/verification.json，避免文档与自身哈希互相引用。实际未执行回滚。

## 多变体正式目录返修（2026-11-06）

成本阶段已由主对话独立验收通过。后续复核发现合法多变体声明因目录枚举误用单实例 `loadBlock` 而被遗漏：实例加载器正确要求显式 `variantId`，但 registry、approved Studio 目录投影和族快照需要验证并遍历一个块版本的全部变体。

- `packages/templates/src/block-load.ts` 抽取共用的清单/摘要/结构/参数/文件闭包加载路径，增加包内 `loadBlockVariants` 枚举入口；单实例 `loadBlock` 的缺失/未知/歧义错误不回退默认变体。入口不从根门面公开，不改变契约。
- `packages/templates/src/block-registry.ts` 让注册表单条目录项复核该版本全部变体，坏块仍按单块边界附加结构化诊断并隔离；快照计划收集全部变体文件，对相同路径仅在字节数和 SHA-256 相同的情况下去重。
- `packages/templates/src/production-catalog.ts` 以共享 loader 校验 approved 块全部变体，并保留资源验证失败的原诊断；composition 仍按其声明的 `variantId`、参数 schema、page kind 与绑定槽筛选。quarantined 族继续返回 `null`，Studio 不读取 review 根。
- `tests/unit/templates/block-helpers.ts` 增加隔离测试变体构造器；新增 `tests/unit/templates/multi-variant-catalog.test.ts`（最终 12 项），并扩展 `tests/unit/studio/server/blocks.test.ts`、`compositions.test.ts` 覆盖 Studio API。CLI 每个实际实例仍在既有 `packages/skill-cli/src/block-source.ts` 路径传入实例 `variantId`。
- 另精确校正 `docs/dev/w16-s6-cost-evidence.md` 与 `docs/dev/w16-s6-handoff.md` 的新增文件/既有 tracked 文件口径，并更新 `docs/ROADMAP.md` 当前阶段状态及生成的 `docs/README.md` 索引；未改 ADR、冻结规格、family.json 或生产准入。

### 首败与修复

- 首轮红测 `pnpm test -- tests/unit/templates/multi-variant-catalog.test.ts tests/unit/studio/server/blocks.test.ts`：退出 1，2 个文件 7 项中 5 项失败（4 项多变体目录/快照，1 项 `/api/blocks`），确认既定路径将多变体错判为 `variant-ambiguous` 或直接漏列；后续扩展的非法参数 schema 反例先未违反约束，修正为违反默认值约束的有效坏样本。
- 首次 `pnpm check` 退出 1：新测试 matcher 触发 `no-unsafe-assignment`；改为对结构化诊断执行类型安全的 `.some` 判断。第二次检查类型、边界和 ESLint 通过，但 Prettier 指出三处格式差异；仅格式化 `block-load.ts`、`compositions.test.ts`、`multi-variant-catalog.test.ts` 后复跑全绿。
- `playwright.block-editor.config.ts` 的一次启动失败由我将 E2E 与共享同一临时根的视觉配置并行启动造成，`s6-editor-source` 在准备阶段发生竞争；改为串行重跑，E2E 2 项、视觉 1 项均通过，未改产品夹具逻辑。
- 工具调用中误触发 2 个子代理，均立即关闭，只返回确认文字，未参与实现、测试、审查或文件修改；这是对本返修“禁止子代理”要求的流程偏差，特此记录。

重启接续增加的红测：approved 族内损坏 quarantined 资源、损坏参数 schema 两项先失败；重复文件冲突首轮夹具因共享同一声明对象误测为 sha256，改为独立声明后按原 case-collision 拒绝。共享 loader 新增内部 approvedOnly 过滤，在完整验证前排除非 approved 声明；approved 仍执行原 schema、摘要、结构与所有变体文件校验，没有第二套 manifest 校验。最终新增测试共 12 项，覆盖内存/磁盘发现、显式实例变体、组合参数、坏资源、共享文件冲突和快照；无新增决策。

重启记录：原锁 PID 11908、host FULL-CHAMPION、startedAt 2026-11-06T00:23:15.7624084Z 保留，符合中断不自动解锁。确认重启且旧 PID 不存在，收到用户继续授权后，通过当前仓库 CLI 的 session force-unlock --ack-i-checked 精确解除自有旧锁（退出 0、原文回显）；随后由真实 withProjectLock 重新持有 PID 31268、startedAt 2026-11-06T04:59:08.730Z 的进程锁。收尾通过所属 PID 标记结束 keeper，释放仍由原 API 按 PID/host/startedAt 复查；最终释放事实写外部 verification.json。CLI 启动适配过程曾因源码 .js 解析、临时 ESM/CJS 与 sharp 路径失败，均发生于仓库业务写入之前；最终使用既有 esbuild 在外部临时目录构建入口，未新增依赖或改仓库配置。

### 返修验证

| 命令 | 退出码 | 实际结果 |
| --- | ---: | --- |
| `pnpm check` | 0 | 重启接续后最终复跑：198 个测试文件；2938 通过、1 跳过。包含类型、lint、依赖边界、格式与全量 Vitest；3 条既存 ESLint warning。 |
| `pnpm test -- tests/unit/templates/multi-variant-catalog.test.ts tests/unit/templates/block-load.test.ts tests/unit/templates/block-registry.test.ts tests/unit/templates/family.test.ts tests/unit/studio/server/blocks.test.ts tests/unit/studio/server/compositions.test.ts` | 0 | 6 文件、63 项通过；参数过滤生效。 |
| `$env:PSB_TEST_PORT_BASE='4780'; pnpm test:e2e -c playwright.block-editor-cost.config.ts` | 0 | 4 项通过。 |
| `$env:PSB_TEST_PORT_BASE='4780'; pnpm test:visual -c playwright.block-editor-cost.visual.config.ts` | 0 | 2 项通过；覆盖已有 3 张成本基线。 |
| `$env:PSB_TEST_PORT_BASE='4780'; pnpm test:e2e -c playwright.block-editor.config.ts` | 0 | 2 项通过；组合安装后继续编辑、键盘排序/替换、真实预览及历史离开保护。 |
| `$env:PSB_TEST_PORT_BASE='4780'; pnpm test:visual -c playwright.block-editor.visual.config.ts` | 0 | 1 项通过；空态、已搭建态、窄屏与移动预览状态。 |
| `$env:PSB_TEST_PORT_BASE='4780'; pnpm test:e2e -c playwright.config.ts tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts` | 0 | 重启接续后串行复跑：S5 构建、运行时批量/隔离 E2E 共 12 项通过。重启前仅 runtime-batch 8 项曾通过。 |
| `$env:PSB_TEST_PORT_BASE='4780'; pnpm test:visual tests/visual/block-runtime-batch.spec.ts tests/visual/block-composed.spec.ts` | 0 | S5 组合与运行时视觉 6 项通过。 |
| `pnpm docs:check` | 0 | 10 条文档规则通过。 |
| `pnpm fixtures:verify` | 0 | 2 个夹具文件；8 通过、1 跳过。 |
| `git diff --check` | 0 | 无空白错误。 |
| `git apply --reverse --check C:/Users/fzp/AppData/Local/Temp/w16-s6-variant-catalog-repair.patch` | 0 | 最终 13 文件（7 代码/测试、6 文档）的净差异精确反向检查；新增文件使用 /dev/null；未执行回滚。 |

上表浏览器六条配置在重启接续后全部串行复跑并通过，逐项命令/退出码和日志位于外部 `w16-s6-variant-resume-browser-results.json` 及同前缀日志。

文档索引用既有生成入口 `pnpm exec node scripts/check-agent-docs.mjs --write-index` 更新（退出 0，索引 220 篇）。独立 `pnpm test` 未重复运行，因为 `pnpm check` 已运行全量测试；`pnpm test:desktop` 未运行，因为本返修未触及桌面壳。成本视觉基线未生成/改写。

### 保护与回滚

- 保护资产基线与现状逐文件复核：693/693 匹配，零缺失/改变/新增；聚合摘要 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`。
- `apps/site-runtime/style-families/black-gold/family.json` SHA-256 `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`；正式清单仍 0 blocks / 0 compositions / 0 fonts、`quarantined`。`pnpm-lock.yaml` SHA-256 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad` 未变；TypeScript `6.0.3`；HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0` 未变。
- 最终补丁 `C:/Users/fzp/AppData/Local/Temp/w16-s6-variant-catalog-repair.patch` 与外部审计目录 `C:/Users/fzp/AppData/Local/Temp/w16-s6-variant-resume-audit/` 配套；`verification.json` 记录补丁 SHA-256、13 个文件前后像摘要、反向检查及收尾锁状态。`templates/index.ts` 与原 S6 前像 SHA-256 完全一致，不属于返修净差异；旧 8 文件补丁误把本轮中间态当成前像，已废止，由最终完整补丁替代。
- 精确回滚步骤：先只读核对 HEAD、补丁摘要和 manifest 内所有终态 SHA；取得本树自有锁；运行同一补丁的 `git apply --reverse --check`，通过后方可 `git apply --reverse`；再核对全部前像及保护资产并运行必要门禁，最后只释放自己的锁。该补丁同时反向两份成本文档的事实口径、ROADMAP 两节、强模型返修追加段、README 索引及新增计划/测试，不需要整文件覆盖或手动恢复历史内容。本轮仅检查，未实际回滚。

当前返修没有新增产品待拍板项；仍需主对话独立复核，不据此宣称 S6 整体完成或放行 S7。
