---
title: w16-s7-p3-task-progress-total 工作树手记
date: 2026-11-14
tree: w16-s7-p3-task-progress-total
branch: feat/w16-s7-p3-task-progress-total
head: ef29e08581c124ae2ff48f40c2bfced289c624a0
---

# W16 S7 P3 G12 任务进度语言总数——工作树手记（AGENTS §8）

## 1. 卡点一：T3 夹具在 Studio 链路失败 `diagnostics`

- **卡在哪**：`tests/unit/studio/server/task-progress-total.test.ts` T3 首版用 `syntheticFixture`（族写进项目内 `templates/style-families`），CLI 直调 `runBuild` 成功，但 Studio HTTP `/api/build` 的 `task.done` 是 `ok:false errorKind:'diagnostics'`（first-green.log / t3-probe*.log）。
- **试过什么**：同参直调 `runBuild` 成功（产出 dist/.preview 双语言），逐项对齐 Studio deps 与 CLI makeDeps 后定位 `packages/skill-cli/src/block-source.ts:162-195`——`productionStyleFamilyRoots !== undefined` 时（Studio 的 `systemDeps` 总会注入宿主 `apps/site-runtime/style-families`），项目内族根被完全忽略，只在宿主生产根找族，找不到报 `family-unavailable`。CLI makeDeps 未注入该键所以走项目内路径成功。
- **谁拍板**：无需用户拍板——S6 的「Studio 块资源只从宿主注入的生产族根取」是既定边界（D-222），按它调整测试夹具属测试工程选择。
- **建议方案（已执行）**：T3/T4 改用本地 `buildableV2Fixture`：minimal 夹具真实迁移升 v2（migratedFixture）+ `setupFamily` 自建 approved 族（真实清单/真实 digest/真实 block 文件），族根按 `blocks.test.ts` 既有先例经 `productionStyleFamilyRoots` 注入；不 mock、不注册生产资产、不动产品。

## 2. 卡点二：测试源四段演进与同源红绿重建

- **卡在哪**：探针定稿（A）→ T3/T4 夹具重写（B）→ prettier 格式化（C）→ eslint 修复（D：`unbound-method`、两处 `no-unnecessary-type-assertion`）各改变测试源一次；真树此时已含实现，无法就地重红。
- **试过什么**：未对真树做任何前像切回（禁令明确）；改用执行令预留的仓外隔离副本路径。
- **谁拍板**：执行令 §3/§6 已预设该路径（「终态补红只在仓外隔离普通副本、自装依赖且链接不回真树」），无需再裁。
- **建议方案（已执行）**：每段演进后立即重建同源链——副本覆盖旧 state 前像 + `pnpm install --frozen-lockfile --offline`（EXIT 0）+ 16 个 @psb 链接 realpath 全在副本内核验 + 定向跑红（4 红/11 绿，归因 v2 total=0）→ 真树同源绿（15 passed）。**历史如实分层**：A 段绿态 14/15（T3 夹具失败）是未全绿过程记录；B/C/D 段各自建立了完整同源红绿，主对话验收核实的交卷链为 D 段；旧日志均另名保留、不追造历史。教训：**能一次定稿就一次定稿**——lint/格式在红绿之前先过一遍，可省两轮副本重建。

## 3. 卡点三：status 口径差异

- **卡在哪**：开工比对 `git status --porcelain -z` 得 512 行/23870 B，与交接包 1214 项/63729 B 对不上，一度像「漂移」。
- **试过什么**：`od` 查原始字节确认交接包是 `-z`（NUL 分隔）+ 未跟踪目录**展开到文件**的口径；补 `-uall` 重新生成后逐字节相等。
- **谁拍板**：无需拍板，口径问题。
- **建议**：后续树的交接/验收凡涉及 status 指纹，统一写明 `--porcelain -z -uall` 口径，避免下一片再撞。

## 4. 卡点四：保护面聚合的排序口径

- **卡在哪**：首跑聚合得 `cfde4ac0…` ≠ 交接包 `e63840ce…`，但单文件 SHA 全部一致。
- **试过什么**：把排序从 `localeCompare` 换成 JS 默认码元排序后聚合值与交接包一致。
- **谁拍板**：无需拍板。
- **建议**：聚合算法描述「按相对路径排序」在实现上应写明是码元排序（`Array.prototype.sort` 默认），`localeCompare` 在 Windows 路径上顺序不同。

## 4b. 卡点五：无 .git 副本上 git apply 的行尾转写

- **卡在哪**：终态副本（tar 拷贝、无 .git）逆向补丁后 3 个修改文件与 1974 前像仍差 3 个 SHA。
- **试过什么**：副本无 repo，`git apply` 回落用全局 git 配置——全局 `core.autocrlf` 把 LF/CRLF 转写了。显式 `git -c core.autocrlf=false apply` 后逐字节恢复。
- **谁拍板**：无需拍板（执行令本就要求副本 `core.autocrlf=false`，此坑印证该要求在无 .git 目录同样必须显式传 `-c`）。
- **建议**：仓外副本的任何 `git apply` 一律带 `-c core.autocrlf=false`，不要依赖「副本在 C 盘就不会转写」的直觉。

## 7. 返修轮（R1～R3）卡点

- **R1（202 防线）**：管理探针证明旧测试对「202 改 200」不设防。最小补丁在 `runTask` 一处统一断言 `response.status === 202`（其全部调用方都是 202 场景；HTTP 层失败例走另一助手、各有 200 断言），不删例不放宽。仓外副本重放管理同款变异后 E4a/E4b 恰因 `expected 200 to be 202` 失败、干净对照 15 passed——助手防线变异与 G12 产品红绿严格分列。
- **R2（注释语义）**：原注释「catch 只接形状非法 v2」不精确——`.catch(() => null)` 无类型筛选，接住 fallback 第二次读取的全部拒绝；它只在第一次 `readProject` 返回 `ok:false` 后执行。注释与材料（plan §5 / evidence / handoff / ROADMAP）已按代码事实更正；方法体与两接线一行未动（返修后 SHA `8791630c…`，执行语义等价管理核实的 `714bae1d…`）。
- **R3（前像两层区分）**：返修涉及两个「state 前像」——旧缺陷版 `0e5deec9…`（红态输入）与管理验收基准 `714bae1d…`（补丁 A 撤返修的目标态）；副本建红时曾误用后者，发现后已换前者重跑。终态权威链：同一终态测试/命令/helpers/夹具下副本 4 红/11 绿（归因 G12）→ 15 绿 → 真树 15 绿，结构化回执 `final-freeze-receipt.json`。教训：**「前像」必须按用途分层命名**，交接材料里同名文件不同基准极易踩混。

## 5. 尝试过但放弃的路径

- 想给「合法 v2 + 项目内族」直接跑通 Studio 构建成功例（不改 deps 注入）——被 S6 边界挡住（见 §1），放弃改产品 deps 的念头（会动 S6 语义，超写域）。
- 想在 E4 非法 v2 例中断言一个统一 errorKind——实测证明 build（internal，读盘抛错在 runBuild try 内分类）与 publish（version，版本门先于形状）两入口不同，按实测分列断言。

## 6. 给下一片的交接点

- `readDeclaredLocaleTotal` 是 state.ts 内私有方法，未导出；若后续要做逐语言进度或成功语言数统计，另开片并重新过 ADR/计划闸。
- 副本补红流程脚本化程度低（手工 cp + 安装 + 跑），下片如需可把三步写成一个小脚本放仓外。
- `tests/.tmp` 里有 50 项测试残留、`node_modules` 有 44 项安装产物（全树视图 vs 1974 清单的差），属基线形态，不必当作漂移上报。
