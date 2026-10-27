---
title: 收口批报告（closeout-batch）
summary: ADR-0050 导出 zip 与 ADR-0052 曾公开发布级升级三片交付 + 续轮 R2（ADR-0053 wouldBlock / ADR-0054 origin）——两轮五门禁实跑全绿、独立对账 23 条、硬边界零漂移、偏差与拍板清单
status: final
updated: 2026-10-27
sources:
  - docs/dev/closeout-brief.md
  - docs/adr/0050-studio-export-zip.md
  - docs/adr/0052-publish-level-series-single-member.md
  - docs/adr/0053-check-publish-level-would-block.md
  - docs/adr/0054-publish-record-blocking-origin.md
  - docs/records/2026-10-26-closeout-工作树手记.md
  - docs/records/2026-10-26-chk08-发布级-手记.md
  - docs/records/2026-10-26-studio-export-方案手记.md
---

# 收口批报告（closeout-batch）

- 工作树 `E:\project\code\Photography\closeout-batch`，分支 `feat/closeout-batch`，基线 `main@8f7ed11`；未 push、未 merge。冻结文档（`docs/specs`、`docs/architecture`、`ARCHITECTURE.md` §2/§13）相对基线零改动、零新依赖、零新诊断 code、零新 D 编号、夹具目录零改动（独立对账硬边界四条 pass 背书，见 §3.1）。
- 本报告由报告员落笔，数字全部取自本批五道门禁的实跑回传与独立对账（对账经只读 git 命令与针对性测试实跑完成），未做任何推算或补测。

## 1. 逐片提交

| 片 | 提交 | 内容 |
| --- | --- | --- |
| S1 | `685b15146d3407605c7a367313b5c42adb6c8685` | POST /api/export 同步直回导出 zip——runExport 进公开面 + 域文件与路由（ADR-0050 S1） |
| S2 | `7e94cf467e36b6a01c7f68cbd5349d1289a8b3cd` | 预览页「导出 zip」按钮——发布面板挂点 + 壳桥显档 + e2e（ADR-0050 S2） |
| S3 | `be200fe453fad74cbca880c093588024cf7b06ad` | M04-R05 曾公开一图组照发布级升级——validation 装配 + 读盘注入 + 留档真 code（ADR-0052 S3） |
| 门禁期修复 | `7d3ae45672cf8969f13507c86bac2cea9559c6cc` | docs/README.md 索引补录 closeout-brief 条目——规则 4 漂移修复（准备轮遗留漂移的门禁强制修复，非本批代码改动） |

全批 25 个文件（独立对账逐文件映射，见 §3.3 白名单行）；改动面均落在任务书 §5 白名单内，唯一白名单外是上注 README 索引补录。

## 2. 五道门禁实跑

| 门禁 | 退出码 | 修复轮数 | 关键输出 |
| --- | --- | --- | --- |
| pnpm check | 0 | 0 | skills / commands / typecheck / lint（含 depcruise 包边界）/ deps / format 六子门禁全过；vitest 134 个测试文件全过：1566 通过 + 1 跳过（共 1567），32.77s |
| pnpm test:e2e | 0 | 0 | 27 passed（24.5s）；含新增第 11 条「导出 zip：预览构建 → 点「导出 zip」→ exports/ 落 zip，解压含 index.html」（4.2s）与第 12 条「发布级升级：发布 → 组照删到剩 1 → 再发布 → 阻塞留档」（均在 tests/e2e/studio-smoke.spec.ts） |
| pnpm test:visual | 0 | 0 | 102 passed、125 skipped（2.1m）；4 张 preview-* 基线按任务书 §4-1 用 `--update-snapshots=all` 强制重制，重制后普通模式复跑稳定绿（处置细节见 §4-S2 偏差 3） |
| pnpm fixtures:verify | 0 | 0 | 8 通过 + 1 跳过（共 9）；typical 零诊断夹具（复制到临时目录后 git init → check 零错误 → build 成功、双语 dist 齐全）2 测试全绿，broken 7 绿 1 skip |
| pnpm docs:check | 0 | 1 | 9 条规则全✔；唯一一轮修复即 §1 的 `7d3ae45`（规则 4 索引漂移，基线即缺 closeout-brief 条目） |

端口口径（ADR-0049）：本树为链接树字典序第 1，段基 4520（`git worktree list` 实测；`tests/ports.ts:142-144` 排除主检出 photography-site-builder），与任务书 §0-4 一致。

收口落档轮补充（报告员落笔后）：两条新记录（本报告与配套手记）使 docs:check 规则 4 索引漂移，第 1 轮未过；已按门禁提示用 `node scripts/check-agent-docs.mjs --write-index` 重新生成 docs/README.md（diff 恰 +2 行索引条目），第 2 轮 `pnpm docs:check` 复跑 exit 0、9 条规则全✔。

## 3. 独立对账逐条（两篇 ADR「验收」节对账）

对账共 23 条：**18 pass / 3 fail / 2 unverifiable**。fail 全部如实登记（§5 与 §6），unverifiable 均为对账方未整跑的门禁类（本批施工侧已整跑，见 §2）。

### 3.1 硬边界（任务书 §0-2 / §0-3 / §0-6）

| 条目 | verdict | 证据摘要 |
| --- | --- | --- |
| 硬边界 1：冻结文档零改动 | pass | `git diff 8f7ed11..HEAD -- docs/specs docs/architecture` 为空；全批 25 文件无任何 docs/specs、docs/architecture；ADR-0050 授权的 studio-http.md:35 路由行与 project-layout.md:53/:72 exports/ 行在基线已存在，本批未动 |
| 硬边界 2：不新增第三方依赖 | pass | package.json / pnpm-lock.yaml diff 为空；新代码只用 Node 内建（node:fs/promises、node:path、node:zlib）与仓内包；e2e 解 zip 为零依赖 inflateRawSync 自写解析器，未引第三方解压包 |
| 硬边界 3：不新增诊断 code、不新增 D 编号 | pass | diagnostics.md §6 逐行清点恰 50 条（去重 50，无任何含 publish 的新 code）；升级复用既有 code `work.series_single_member`（packages/validation/src/index.ts:796）；D-189（ARCHITECTURE.md:241）/ D-191（:243）基线已由准备轮登记（docs/dev/closeout-brief.md:12），本批 ARCHITECTURE.md 零改动 |
| 硬边界 5：typical 夹具零诊断未破坏 | pass | 任务书写的 tests/fixtures/normal 不存在——夹具实名为 tests/fixtures/typical（文档路径名纠错，意图无歧义）；`git diff 8f7ed11..HEAD -- tests/fixtures` 全树为空；fixtures:verify 实跑 exit 0；发布记录样本按 ADR-0052 §2.4 放在单测内联夹具（publish.test.ts:502 写 tests/.tmp），未触碰 fixtures |

### 3.2 ADR-0050（导出 zip）

| 条目 | verdict | 证据摘要 |
| --- | --- | --- |
| §2.2 路由 POST /api/export | pass | routes.ts 新增 case `/api/export`（body 为 {} 或省略、非空参数给 usage）；新域文件 apps/studio/src/server/export.ts（137 行）调 @psb/skill-cli 的 runExport，落 `<root>/exports/site-<本地时间戳>.zip`、重名加 -2/-3 永不覆盖（nextExportPath / stat 探测）、失败经 failureOf 零加工透传、非 usage 失败清理半成品且 usage 不删；studio-http.md:35 契约行与实现逐字对上 |
| §2.4 端点级测试（dist-missing / 参数纪律 / 成功载荷 / exports 目录 / 重名不覆盖） | pass | tests/unit/studio/server/export.test.ts 4 用例：dist 缺失 → 200 + precondition/dist-missing 且 exports/ 保持空；body 带 out → usage；构建后导出 → 载荷键恰为 [bytes, files, out]、out 是绝对路径且父目录为 <root>/exports、文件名匹配 /^site-\d{8}-\d{6}\.zip$/、bytes 等盘上字节数；同一 stamp 二次导出（body 省略变体）→ site-…-2.zip 且第一份字节原样。实跑 4 tests passed（真起服务真构建） |
| §2.2 「导出 zip」按钮 + dist-missing 行内提示 + 构建入口 | pass | PublishPanel.tsx 新增按钮 data-psb="export-zip"，与「发布」并列、导出中禁用；dist-missing 帧渲染 data-testid="export-dist-missing" 的 InlineAlert「还没有构建产物，先构建再导出。」+ onBuild 构建按钮（PreviewPage.tsx:111 新传）；新状态机 export-state.ts 五帧、exportStateFromResult 按 precondition/dist-missing 归帧；单测 4 用例实跑绿 |
| §2.2 壳桥 revealInFolder（浏览器模式不渲染） | pass | 成功帧 data-psb="export-reveal" 按钮仅在 canReveal（window.psbDesktop 存在）时渲染，经既有 revealPath 传 out 绝对路径；publish-panel 单测断言 browser（无桥）不含 / shell（有桥）含；e2e 断言 Playwright 浏览器模式下计数为 0 |
| §2.2 i18n 中英双份文案 | pass | messages.ts 同一 diff 块内 zhCNMessages（:544-547）与 enMessages（:1259-1262）各新增 exportZip / exporting / exportDone / exportNeedBuild 四键；「在文件夹中显示」复用既有 publish.revealFolder 键（测试断言通过） |
| §3-2 e2e 用例 | pass | studio-smoke.spec.ts 用例 11：构建 → 点 export-zip → waitForResponse /api/export 断言 ok 与 out → 盘上存在 → toast 含「已导出到 <文件名>」且 6 秒内隐藏 → export-reveal 计数 0 → 零依赖解压断言 zh-CN/index.html 与 .preview/zh-CN/index.html 均存在且含 html 标记；断言超出 ADR 最低要求（对账侧核实断言到位；整跑结果见 §2 e2e 行） |
| §3-3 docs:check 全绿 | pass | 实跑 node scripts/check-agent-docs.mjs：exit 0，9 条规则全✔；studio-http.md:35 路由行、project-layout.md:53/:72 exports/ 行与 ADR-0050 §2.2 逐字对上 |
| §3-1 pnpm check 全绿 | unverifiable（对账方未整跑） | 对账只做了针对性实跑：6 个新增/受影响测试文件共 86 测试全绿；施工侧整跑见 §2（exit 0） |

### 3.3 ADR-0052（发布级升级）

| 条目 | verdict | 证据摘要 |
| --- | --- | --- |
| §2.2-1 事实注入（上一版 publish-record 读盘与投影） | pass | check-input.ts 新增 readFirstPrevRecord（按 project.site.locales 取第一份存在的 dist/<locale>/publish-record.json、publishId 锚点、坏 JSON / 缺锚 / 列表非数组一律按「没有」）与 readPrevPublishedWorkIds（补集投影）；build-shared.ts:750 publishInputCheck 缺省走真实读盘、测试可注入；publish.ts:196 runPublish 消费；Studio 发布面板同链（state.ts:498 /api/publish 内部调 runPublish）；单测 5 用例实跑绿。**四链中 psb check --level publish / psb verify 两条只读链未注入——对账 verdict: fail，见 §3.3 下一行与 §6 拍板 1** |
| §2.2-1 的 check / verify 只读链 | fail | grep 全仓 publishInputCheck 唯一生产消费方是 publish.ts:196；本批 check.ts 零改动，无 assembleReport / previouslyPublishedWorkIds 消费——升级事实只注入 runPublish 一条链（CLI publish + Studio 发布），psb check --level publish 与 psb verify（check.ts 同一入口，options.asVerify）读不到「曾公开」事实；按 ADR §2.2-1 字面四链清单为未覆盖偏差。M04-R05 产品语义（发布拦 + 留档）已由 runPublish 链完整实现，非红线 |
| §2.2-2 升级装配（validation，不新增 code） | pass | validation/src/index.ts：BlockingItem 新增 reason?: 'previously-published' 单值 union（:709）；AssembleReportInput 新增 previouslyPublishedWorkIds（:748，缺省/空集 = 无事实不升级）；assembleReport 升级分支（:780-796）命中时改记 blocking 并 continue，其余诊断照旧；码表 / emit / params 零改动。report.test.ts :282-376 六用例实跑全绿（含未知 code 照旧抛的既有坑） |
| §2.2-3 发布落档（真 code 进 blocking[]/excluded[]，逐件排除、其余照常） | pass | publish.ts：publishToDist 新收 upgradedWorkIds 并入排除通道（用户已排除同件不重复留档，:399-408）；excludeArchive（:522-565）升级条目写真 code `work.series_single_member`（用户排除仍留空串 code）。publish.test.ts「§5.4 发布级升级（ADR-0052）」3 用例：再发布 exit 0、blocking[]/excluded[] 精确等于两条真 code 条目、升级作品详情页与 manifest 均不在、其余 3 作品 + 首页照常、inputCounts.works=3、用户 --exclude 同件不重复留档、上一版记录损坏退化不升级不报错；实跑该文件 23/23 全绿（4087ms，真实 git init + 全量发布） |
| T7 契约测试（reason 只在 publish 出现） | pass | tests/contracts/validation--blocking.test.ts 3 用例：发布级命中 → blocking 恰 1 条且 gate=publish、scope=entity、reason='previously-published'；保存级同输入 → blocking 空且诊断保持 warning；5 份报告取值域扫描——reason 只允许 undefined 或 'previously-published' 且升级条目恰 2 条；实跑全绿 |
| §3-2 e2e 用例 | pass | studio-smoke.spec.ts 用例 12：UI 内改 W001 members 到剩 1 → 预检显示「无阻塞结论」且发布按钮可点（升级是 warning 不拦）→ 确认发布成功 → 读盘断言 publish-record.json 的 blocking[]/excluded[] 精确等于 W001+W005 两条真 code 条目、previousPublishId 非空、manifest 无两升级作品且有其余 3 作品 + 首页；与 skill-cli 单测互为端到端印证（对账侧核实断言到位；整跑见 §2） |
| §3-3 docs:check 全绿且 diagnostics.md §6 恰 50 条 | pass | docs:check 实跑 exit 0；diagnostics.md §6 逐行清点恰 50 条 code（含 work.series_single_member，无含 publish 的 code），且该文件本批 diff 为空 |
| §3-4 手记 §4 拍板项关闭 + Round 记录销项 | fail（后半） | 前半由 ADR-0052 本文自证关闭（状态行「本文关闭其 §4 待拍板项」，ADR 在基线已存在）；后半（ARCHITECTURE §13 Round 记录销项）按任务书 §4-4 设计上归汇流轮主会话——属收口节待办而非本批缺陷，如实登记为树内未完成 |
| 改动面与任务书 §5 白名单对账 | pass | 全批 25 文件逐一映射均落在 skill-cli / validation / studio / tests 白名单；唯一白名单外 docs/README.md +1 行（`7d3ae45`）为 docs:check 规则 4 强制修复（基线确缺该条目，HEAD docs:check exit 0 背书）；4 张 preview 基线重制在任务书 §4-1 预案内 |
| 任务书 §4 收口产物 + 视觉基线实跑 | fail（时点） | 报告 / 手记 / ROADMAP §2 在对账时点尚未提交——本报告、配套工作树手记与 ROADMAP §2 新段落即为补齐，随分支提交后销项；test:visual 未在对账中实跑（施工侧 §2 已实跑 exit 0，重制后稳定绿） |
| 两篇 ADR 门禁类汇总 | unverifiable（对账方未整跑） | 对账针对性实跑了 86 测试 + docs:check + fixtures:verify；pnpm check 全量 / test:e2e / test:visual 由施工侧整跑，见 §2 |

对账侧针对性实跑汇总：6 个新增/受影响测试文件共 86 测试全绿（T7 契约 3、validation report 15、发布链 publish.test.ts 23、导出端点 4、发布面板 21、包边界 boundaries 20），另 docs:check 与 fixtures:verify exit 0。

## 4. 偏差清单（各片自报）

### S1（`685b151`）

1. 任务书 S1-1「更新公共面快照测试（T11）」未做：仓内不存在逐名导出快照——tests/contracts/boundaries.test.ts 全文（1-155 行）只测 package.json exports 白名单（63-110 行）、纯 ESM、进程 API 禁入，不逐名枚举 index.ts 导出；grep toMatchSnapshot / publicApi / 公开面 无命中。既然 index.ts 无新增导出，此测试项无对象可更新。
2. 任务书 S1-1「index.ts：export { runExport }」为既成事实：该导出基线已存在（packages/skill-cli/src/index.ts:107，git blame 指向 commit `448556c`、2026-10-21，早于本批基线）；且 runBuild/runPublish 也没有独立载荷类型导出，「与 runBuild/runPublish 同构」之下 index.ts 实际无必改项——任务书把既成事实写成了待办。实际补的是 ExportArgs 参数类型导出（index.ts 类型清单原缺它，BuildArgs/PublishArgs 等同构先例都在公开面，域文件构造 exportArgs 实参需要它）。
3. 「失败时清理半成品」的口径：runExport 回 usage（--out 已存在）时绝不清理——那是既存文件，删了就违反「永不覆盖」；其余失败尽力 rm（export.ts:93-97 写盘失败可能留半个 zip），清理失败不遮掩业务失败。
4. 「exports 目录自动创建」未单列 it，合并在成功用例内断言（导出前目录不存在 → 导出后存在且 out 的 dirname 是它），五个验收点断言全覆盖。
5. dist-missing 时 exports/ 目录已被创建（mkdir 在调 runExport 之前先备好落点）；测试相应断言「目录里没有任何 zip」而非「目录不存在」。
6. DomainContext 组装方式：service.deps 是 private（state.ts:237）且 state.ts 不在本片文件白名单，域文件改用 skill-cli 公开的生产依赖工厂 systemDeps 就地组装 CommandContext，now/newId/appVersion 从 service 公开成员原样透传（时钟同源，测试固定时钟生效）——已在文件头注释写明取舍。

### S2（`7e94cf4`）

1. 「在文件夹中显示」未放进 Toast 内部：ui-kit Toast 的成文约定是不渲染可聚焦元素（toast.tsx 头注），故按「既有 Toast + 按钮组合」落成两件——Toast 只报文件名（3 秒自动消失，与 copiedPath 同节奏），reveal 按钮是面板里 canReveal 门控的常驻按钮（data-psb="export-reveal"，PublishPanel.tsx ExportResult 组件），语义与 ADR-0050 §2.2 一致。
2. e2e 用例放进既有 tests/e2e/studio-smoke.spec.ts（第 11 条）而非新建 spec 文件：导出链路必须走共享 Studio 服务与同一夹具项目，独立 spec 文件会在多 worker 下与冒烟并行抢同一台 API（playwright.config.ts 未设 workers，跨文件可并行）；zip 断言同时覆盖 zh-CN/ 与 .preview/zh-CN/ 两个前缀（spec 头注已写明这一约束）。
3. 视觉基线实际处置与任务书「5 张必中」预期不同：仅 4 张重制，preview-900x600 零像素差异未动（900×600 视口下发布面板在折叠线以下，按钮不入镜，git status 可证）。与预期相反，首次普通模式跑 5 张全过（maxDiffPixelRatio=0.002 容差约 2458px 未报 diff）；为让基线忠实含新按钮，按任务书 §4-1 用 `--update-snapshots=all` 强制重制，并以零依赖 PNG 解码脚本（tests/.tmp/decode-png-diff.mjs，gitignore 内）程序化核实：4 张的 diff 全部是单一连通按钮行区域（约 153×36px、约 3600 差异像素，即新按钮 + 右移的「重新检查」），无任何面板外变化，重制后普通模式复跑稳定绿。对账侧未独立复跑视觉套件（本报告 §2 视觉行为施工侧整跑数字）。
4. 导出按钮在发布进行中一并禁用（publish running 时）：发布会整目录重写 dist/<locale>/，避免 zip 打到撕裂的产物；ADR 未规定此细节，属实现侧保守处理。
5. ExportResult 的包裹 div 类名 psb-publish-export / psb-publish-export-issue 无对应 CSS：样式唯一所在 packages/ui-kit/src/ui-kit.css 超出本片白名单（任务书 §5「其余一律不动」），按钮自带 psb-button 样式，垂直间距紧凑但可接受——待拍板见 §6 第 4 条。

### S3（`be200fe`）

1. 任务文件清单里的「commands/check.ts（--level publish 链注入）」未改动：check 命令的 stdout 值形状是冻结契约（check.ts:56-63 注释「键名是契约的一部分……不能顺手改名或增删」），且退出码只由结论 verdict 决定、warning 永不改退出码（check-run.ts:82-91、130-134）——升级条目是 warning 级，在该命令任何合法出口（diagnostics / counts / conclusions / exit）都无法呈现，注入只会是死代码。发布级链的注入按 ADR-0052 §2.2-1 落在 runPublish 前置校验（publishInputCheck）；check --level publish 的可见行为（系列 warning 照常出现在 diagnostics/counts、不拦退出码）不变。详见 §6 拍板 1（对账 fail 项），本片未越权。
2. 「CheckInputOptions 加 prevPublishRecord/投影选项」未按字面实施：CheckInput 由 @psb/checks 定义且 ADR-0052 §2.4 要求 checks 包零改动（任务书白名单也不含 packages/checks），CheckInput.external（ExternalFacts）是封闭类型，选项注入 buildCheckInput 后没有任何可去的字段。投影改为 check-input.ts 新导出的 readPrevPublishedWorkIds（check-input.ts:233）直达发布级装配 publishInputCheck（build-shared.ts:750），后者留 options.prevPublishedWorkIds 参数供测试注入投影（跳过读盘）。
3. 升级条目的 decision 取值任务书/ADR 未钉死，本实现沿用 'exclude' 不扩联合：该作品确实被逐件排除出本次产物，真 code（work.series_single_member）已能区分「规则升级排除」与「用户 --exclude」（后者 code 空串）；不扩值则 apps/studio 的 PublishRecordValue.decision（apps/studio/src/server/publish.ts:37）与 PublishPanel 的 decisionExclude 文案（PublishPanel.tsx:690-693）零改动、无漂移面。详见 §6 拍板 3。
4. 「曾公开集」按读题员风险注记的补集口径实现（发布记录无正向已发布清单，site-manifest 只有 inputCounts.works 数字，core-schema/src/artifacts.ts:165-170），两个语义边界待拍板——详见 §6 拍板 2。
5. e2e 放在 tests/e2e/studio-smoke.spec.ts 内、显式接受共享夹具顺序耦合（文件头注已写明第 12 条依赖前面用例完成过一次发布），未自备独立项目——独立 webServer/项目要改根目录 playwright.config.ts，超出本片白名单（任务书 §5 只授 tests/**）；实跑确认新用例与导出 zip 用例共存无冲突。
6. 实现中途发现并修复一处自伤：用户 --exclude 与升级命中同一作品时，留档会同时出现用户条目与升级条目（首跑 publish.test.ts 1 条失败），已改为过滤后的 upgradedOnly 同时供排除通道与 excludeArchive 使用（publish.ts:400-411、452-453），复跑通过。

### 门禁期

- docs:check 的 1 轮修复 = `7d3ae45`：docs/README.md 索引补录 closeout-brief 条目（规则 4 漂移为准备轮遗留，基线即缺）。

### 读题纠错（不影响语义，供后续修订任务书参考）

- 任务书 §0-6 写 tests/fixtures/normal，仓内实为 tests/fixtures/typical（tests/unit/studio/server/helpers.ts:20 也指向它）。
- 任务书 §6 说 validation「index.ts 约 760 行附近对未知 code 会抛」：抛点实际在 createDiagnostic（packages/validation/src/index.ts:601，adoptDiagnostic 在 626 行转入），741 行只是 assembleReport 的 doc 注释复述；语义一致，行号指针略偏。
- 任务书 S1-1 的「index.ts：export { runExport }」与「更新公共面快照测试」两项分别见 §4-S1 偏差 2 与偏差 1。

## 5. 对账 fail 项（如实登记）

1. **ADR-0052 §2.2-1 的 psb check --level publish / psb verify 两条只读链未接事实注入**（对账 fail）：升级事实只注入 runPublish 一条链（CLI publish + Studio 发布面板），这两条只读命令的报告看不到升级阻塞；原因与建议方案见 §6 拍板 1。M04-R05 产品语义（发布拦 + 留档）已由 runPublish 链完整实现，非红线。
2. **ADR-0052 §3-4 后半（ARCHITECTURE §13 Round 记录销项）**：按任务书 §4-4 归汇流轮主会话，本树未写（设计如此，非缺陷）。
3. **任务书 §4 收口产物（报告 / 手记 / ROADMAP §2）**：对账时点未提交；本报告、配套工作树手记与 ROADMAP §2 新段落即为补齐，随分支提交后销项。

## 6. 待拍板项

1. **psb check --level publish / psb verify 是否也接「曾公开」升级事实**：check 命令的 stdout 值形状是冻结契约（check.ts:56-63），退出码只由 verdict 决定、warning 永不改退出码（check-run.ts:82-91、130-134）；升级条目是 warning 级，在该命令任何合法出口（diagnostics / counts / conclusions / exit）都无法呈现，注入只会是死代码，且 ADR-0052 §2.4 要求 checks 包零改动。
   - 选项 1：在 ADR-0052 补记「只读链不注入」口径，销掉 §2.2-1 字面差异（推荐——产品语义已在发布链完整实现，零契约改动）。
   - 选项 2：开 ADR 改 checks.md §5.2 值契约，给 warning 级升级一个可观测出口后再接线。
2. **「曾公开集」补集口径的两个语义边界**（发布记录无正向已发布清单，site-manifest 只有 inputCounts.works 数字，core-schema/src/artifacts.ts:165-170）：边界 1——上一版发布之后才新建的单成员组照会被误判「曾公开」（记录里没有它即视为进了产物）；边界 2——非粘性：作品被升级排除一次后其 id 进入新记录的 excluded[]/blocking[]，第三次发布按补集反而「不再曾公开」，单成员版本会作为普通 warning 正常发布（M04-R05 的「不静默沿用旧图」在该场景失效）。任务书点名的 e2e/单测场景（发布 → 删到剩 1 → 再发布 → 阻塞留档）不受影响且已被测试钉死；两个边界场景无测试（口径本身如此，非遗漏）。
   - 选项 1：维持补集口径，把边界登记进 ADR-0052（推荐——零契约改动）。
   - 选项 2：给 publish-record 增正向已发布清单（动 build-output.md / data-model.md，开 ADR）后改按清单判定。
3. **升级条目 decision 取值是否扩新值**（如 previously-published）：本实现沿用 'exclude' 不扩联合，studio 投影与 UI 零改动、真 code 已能区分两类排除；若扩新值需同步 apps/studio/src/server/publish.ts:37 与 PublishPanel 文案（:690-693）。
   - 选项 1：维持 'exclude'，靠真 code 区分升级排除与用户排除（推荐）。
   - 选项 2：扩 previously-published 新值并同步 studio 投影与 UI 文案。
4. **ExportResult 包裹类名是否补 CSS**：psb-publish-export / psb-publish-export-issue 暂无样式（ui-kit.css 在 S2 白名单外未动），按钮自带 psb-button 样式，垂直间距紧凑但可接受。
   - 选项 1：后续在 ui-kit.css 补两条间距规则（归 S4 收口节 / 主会话）。
   - 选项 2：接受现状。

## 7. 汇流时待办（主会话）

- 补 ARCHITECTURE.md §13 Round 记录（ADR-0052 §3-4 后半销项）。
- docs/README.md 索引已随收口落档轮重生成（`node scripts/check-agent-docs.mjs --write-index`，diff 恰 +2 行；第 2 轮 docs:check 复跑 9 条规则全✔），汇流时无需再处理索引。
- 视觉基线 4 张 preview-*.png 如需独立复核「diff 仅本按钮」，可在汇流后复跑 `pnpm test:visual`（施工侧已程序化核实并稳定绿）。

## 8. 续轮 R2（2026-10-27）：ADR-0053 / ADR-0054 拍板落地

基线 `5fa6f3f`（主会话已把 `main@ef395de`——ADR-0053/0054 与冻结文档授权文本——并入本分支）。三片 + 门禁期补丁四笔提交，五门禁串行实跑全绿；报告选择**追加进本文件**（二选一已在手记 §5 写明）。

### 8.1 逐片提交

| 片 | 提交 | 内容 |
| --- | --- | --- |
| R2-1 | `83253d6` | ADR-0053：`CheckCommandValue` 增可选 `wouldBlock[]`（仅 `--level publish` 命中时出现且非空）；判定复用 validation `assembleReport` + 发布链同一投影 `readPrevPublishedWorkIds`；`/api/check` 值透传（state.ts 镜像同步）；契约测试 `tests/contracts/check--would-block.test.ts` + skill-cli 单测 5 例 + studio 端点用例 |
| R2-2 | `1d5d8b2` | ADR-0054：`PublishRecord.blocking[]` 增 `origin`（`inferBlockingOrigin` 全仓唯一推断）；`excludeArchive` 写 `'user'` / `'rule'`；decision 词表不扩；`excluded[]` 不加；Studio 投影归一 + PublishPanel 双语文案分支 + 载荷类型 |
| R2-3 | `4d6da1c` | 手记 §4.4 拍板：ui-kit.css 为 `psb-publish-export` / `psb-publish-export-issue` 补两条间距规则 |
| 门禁期补 | `22e9f89` | e2e 用例 12 的 `blocking[]` 精确断言随 `origin` 键集扩展（ADR-0054 §2.4「断言随键集扩展」同款，e2e 层漏项） |

### 8.2 五道门禁实跑（串行，绝不并跑——Round 51 教训）

| 门禁 | 退出码 | 修复轮数 | 关键输出 |
| --- | --- | --- | --- |
| pnpm check | 0 | 0 | 六子门禁全过；vitest 135 个测试文件：1579 通过 + 1 跳过（共 1580） |
| pnpm test:e2e | 0 | 1 | 首跑 26 passed + 1 failed（用例 12 断言未含 `origin`，即 `22e9f89`）；复跑 27 passed（36.8s） |
| pnpm test:visual | 0 | 0 | 102 passed、125 skipped（2.9m）；**基线零 diff**——导出结果区仅在导出动作后渲染（`ExportResult` idle/running 返回 null），静态基线不入镜；任务书 §7-R2-3 预期「会变」以实跑为准，无需重制 |
| pnpm fixtures:verify | 0 | 0 | 8 通过 + 1 跳过（共 9） |
| pnpm docs:check | 0 | 0 | 9 条规则全✔ |

端口口径不变：本树链接树字典序第 1、段基 4520，以 `tests/ports.ts` 实际加载为准。

### 8.3 ADR-0053 §3 验收逐条对账

| 条目 | verdict | 证据（实跑） |
| --- | --- | --- |
| §3-1 `pnpm check` 全绿（含新契约测试与单测） | pass | 门禁表第 1 行：exit 0，135 文件 / 1579 passed + 1 skipped；新增 tests/contracts/check--would-block.test.ts（2 用例）与 check.test.ts 5 用例在其中 |
| §3-2 docs:check 全绿；冻结文档 diff 仅授权处 | pass | docs:check exit 0；`git diff 5fa6f3f..HEAD -- docs/specs docs/architecture` 为空——ADR-0053/0054 授权的 skill-commands.md §5.2、build-output.md §10 等文本已在基线 `ef395de` 落地，本树零冻结改动 |
| §3-3 实跑：已发布 → 组照单帧项目 `psb check --level publish` 的 `value.wouldBlock` 恰一项、`exitCode` 0；`verify` 除 command/durationMs 外逐字节相同 | pass | 真实 stdout（typical 夹具首发布后实跑）：`check --level publish` exit=0、stdout 2506 字节，`"wouldBlock":[{"code":"work.series_single_member","target":{"kind":"work","id":"01JD8Q2W3X4Y5Z6A7B8C9DW005"},"reason":"previously-published"}]`（恰 1 项，value 共 12 条 conclusions、3 warning、artifactPresent: true）；`verify` exit=0、2507 字节（1 字节差 = command 串长）；command/durationMs 归一后整串相等=true。采集脚本为一次性 vitest 规格（跑后即删），原始 stdout 留 `tests/.tmp/r2-evidence/` |
| §3-4 保存级零变化：缺省三级 stdout 不含 `wouldBlock`，且不读发布记录 | pass | check.test.ts「缺省三级：整键省略且不读发布记录」用例——模块 spy 断言 `readPrevPublishedWorkIds` 零调用 + 键省略，同盘面发布级命中作反证；契约测试第二用例钉「非发布级整键省略」 |

### 8.4 ADR-0054 §3 验收逐条对账

| 条目 | verdict | 证据（实跑） |
| --- | --- | --- |
| §3-1 `pnpm check` 全绿（含扩展后的精确断言） | pass | 门禁表第 1 行；publish.test.ts 三处 `toEqual` 精确断言已含 `origin`（user 空码条目 `'user'`、升级条目 `'rule'`、同件用户排除优先） |
| §3-2 docs:check 全绿；冻结 diff 仅授权处 | pass | 同 §8.3-2 |
| §3-3 实跑：`--exclude page` 再发布的 `publish-record.json`，`blocking[]` 两类 `origin` 正确、`excluded[]` 无 `origin` | pass（形态见左注） | 真实 `publish --no-commit --exclude page:01JD8Q2W3X4Y5Z6A7B8C9DP002` exit=0，落盘记录全文见下。**与验收字面的差异**：`blocking[]` 为**三条**而非两条——typical 夹具缩帧后有两只单帧组照（W001 由八帧缩到一帧、W005 天生单帧），两条规则升级条目都成立；验收要求的两类 `origin`（`{code:'',decision:'exclude',origin:'user'}` 与 `{code:'work.series_single_member',decision:'exclude',origin:'rule'}`）与「`excluded[]` 不含 `origin` 键」全部成立 |
| §3-4 旧记录可读：ADR-0052 时期记录（无 `origin`）喂 `/api/publish-record`，投影按推断给 `'rule'`，文案走「系统挡下」分支 | pass | 真起服务真路由（startServerOnTypical + GET）：studio publish.test.ts「旧记录→投影按唯一推断补齐」断言升级条目 `'rule'`、用户条目 `'user'`、`excluded[]` 零 `origin` 键；「新记录→原样透传」断言词表内不被覆盖；UI 两文案分支由 publish-panel.test.tsx 两用例钉住。该文件 9/9 实跑全绿 |

§3-3 实跑落盘的 `publish-record.json` 全文（原样，未排版）：

```json
{"blocking":[{"code":"","decision":"exclude","origin":"user","pageId":"01JD8Q2W3X4Y5Z6A7B8C9DP002","target":"page"},{"code":"work.series_single_member","decision":"exclude","origin":"rule","pageId":"01JD8Q2W3X4Y5Z6A7B8C9DW001","target":"work"},{"code":"work.series_single_member","decision":"exclude","origin":"rule","pageId":"01JD8Q2W3X4Y5Z6A7B8C9DW005","target":"work"}],"buildId":"01JD8Q2W3X4Y5Z6A7B8C9D001F","excluded":[{"code":"","id":"01JD8Q2W3X4Y5Z6A7B8C9DP002","kind":"page"},{"code":"work.series_single_member","id":"01JD8Q2W3X4Y5Z6A7B8C9DW001","kind":"work"},{"code":"work.series_single_member","id":"01JD8Q2W3X4Y5Z6A7B8C9DW005","kind":"work"}],"manifestDigest":"def50cc7244809f2f3b5ca5f234ed9d2b220a7b4922698e7bb717ad23e4640a7","previousPublishId":"01JD8Q2W3X4Y5Z6A7B8C9D002F","publishId":"01JD8Q2W3X4Y5Z6A7B8C9D002F","publishedAt":"2026-10-18T00:00:00.000Z"}
```

### 8.5 实现决策登记（供主会话复核，已在手记 §5 展开卡点）

1. **发布级=完整检查（行为变化）**：`check --level publish` / `verify` 的规则集从「仅 CHK-12」展开为全四级。依据：checks.md §2「发布是独立的一轮完整检查，不继承预览结论」+ ADR-0053 §2.2-3 成员约束（升级依据的诊断必须在 `conclusions[].diagnostics` 里）+ §3-3 验收场景 + Studio 发布面板同链既有口径（state.ts 传全四级）。窄读法下三者在逻辑上不可能同时成立。对外可见变化：这两条命令的 `value.level` 变为 `['save','relation','source','publish']`、conclusions 含 12 条规则；lock-matrix 断言随更新。**若主会话不认可，回滚点是 `resolveLevels` 一个函数 + 两处测试断言。**
2. **index.ts 一行转口**：`inferBlockingOrigin` / `BlockingOrigin` 经 `@psb/skill-cli` 根导出供 Studio 消费（package.json 无子模块出口）。R2 白名单枚举未列 index.ts，超出枚举一行，登记待追认。
3. **ADR-0054 §3-3 的「恰两条」**：验收按单一组照的想象场景写；本夹具实跑三条（1 user + 2 rule），两类 origin 与 excluded[] 口径完全符合——如实登记，不改夹具（typical 零诊断约束）。
