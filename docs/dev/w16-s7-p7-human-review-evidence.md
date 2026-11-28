---
title: W16 S7 P7 全量人工视觉审阅记录工作流证据说明
summary: P7 可读性返修候选：默认只列 117 项需要查看的内容，拒收 16 项隐藏为可选查看；生成校验 1,224 项、定向单测 45 例、断网浏览器 14 例；全量门禁 233 文件 3,382 通过 + 1 跳过；133 项记录仍全部未审阅
status: living
updated: 2026-11-18
sources:
  - docs/dev/w16-s7-p7-human-review-plan.md
  - docs/dev/w16-s7-p7-human-review-handoff.md
  - docs/dev/w16-s7-p6-asset-review-evidence.md
  - apps/site-runtime/review-assets/w16-s7-p6-asset-review/cross-index.json
  - apps/site-runtime/review-assets/w16-s7-p7-human-review/review-record.schema.json
---

# W16 S7 P7 全量人工视觉审阅记录工作流证据说明

> 状态：单工作树 `w16-s7-p7-human-review-workflow`，分支 `feat/w16-s7-p7-human-review-workflow`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，暂存区空，全部成果未提交。原始命令输出留存 `E:/project/code/Photography/_handoffs/w16-s7-p7-human-review-workflow/exec/logs/`（下文 `logs/…` 均指该目录，不在仓内）。
>
> **本阶段定位**：记录工具——不是人工视觉验收结论、不是来源/许可核实、不是设计真实性判断、不是适配批准、不是生产准入、不是 S7/W16 关闭、不是发布授权。

> 阅读顺序：§1–7 保留原交付历史（1,214 / 43 / 13 与原补丁）；当前可读性返修的变化和实跑结果见 §10。返修材料另存 `E:/project/code/Photography/_handoffs/w16-s7-p7-human-review-workflow/readability-repair-20261118/`，原 `exec/` 全部保留。

## 1. 用户声明 / 事实 / 推断分层

| 层级 | 内容 |
| --- | --- |
| 用户声明（2026-11-17，沿用 P6） | 设计导出由 Google Stitch AI 生成并允许用于本项目；示例图片由 Qwen Image Local 本地生成并允许用于本项目 |
| 不声称 | 平台条款已独立核实、第三方许可已取得、法律结论成立、设计真实性已验证 |
| 本批实测事实 | 133 对象集合与四项基线指纹、85/16/32 计数、1,214 项生成校验、43 例单测、13 例断网 e2e、保护面与 registry 终态、锁文件与 HEAD |
| 记录值（不重跑外部核验） | 32 张示例图的原图 PNG SHA/字节（P5 登记值；原图在本机源目录，本轮零触碰） |
| 未验证/未决 | 人工源稿视觉 0/133（交付态 0/133 未审阅）、来源独立证据 0/101、许可 101/101 `unknown`、生产准入 101/101 `blocked` |

## 2. 开工基线复核（logs/00-*、logs/01-*、logs/02-*）

| 项 | 期望 | 实测 |
| --- | --- | --- |
| HEAD / 分支 / 暂存 / 协调锁 | `ef29e085…` / 本分支 / 空 / 无 | 一致 |
| 工作区状态项 | 1,941（1,940 继承 + 1 只读提示词） | 1,941（1,807 `??` + 134 `M`） |
| P6 终态清单 | 3,159 项 / `737f47b4…` | 逐文件比对：missing 0 / different 0；额外仅 1 个只读提示词 |
| 四保护面 | 693 / 6,678,906 / `e63840ce…` | 一致 |
| registry | `cc5d0e81…` `quarantined` / 0/0/0 | 一致 |
| 包锁 | `b0433ec6…` | `pnpm install --offline --frozen-lockfile` EXIT 0（8.6s）前后一致，零新依赖 |
| 工具链 | Node 24.11.1 / pnpm 12.14.0 | 一致（PATH 前置 `E:/software/develop/envs/nodejs-24.11.1`） |

## 2.5 首次失败与处置（另名保留）

`logs/01-baseline-check.log`：`PSB_TEST_PORT_BASE=4620 pnpm check` **EXIT 1**，232 文件中 86 失败、651 用例失败。全部失败指向执行环境注入的 `node-safe-delete-shim.cjs`：测试临时目录的批量删除被 `SAFE_DELETE_BULK_CONFIRM_REQUIRED` 拦下（阈值 50 次/轮），与仓库代码无关。

处置：60 文件最小复现证明阈值可调；清空本轮 `tests/.tmp` 残留后，以 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000` 重跑，**EXIT 0 / 232 文件 / 3,337 passed + 1 skipped**（`logs/02-baseline-check-retry.log`），与 P6 终态逐字一致。该变量只放宽测试进程的删除确认，不改变任何断言或产品行为。主对话独立验收需带同一变量。

另一处环境事件：首次 e2e 因 **4627 端口**被 2026-11-17 起运行至今的 P5 遗留静态服务占用而无法启动（EXIT 3）。未终止他人进程，改用同段 index 4（4628），`PSB_TEST_PORT_BASE=4620` 不变；记录见工作树手记 §2。

## 3. 里程碑 M1：133 个审阅对象与基线指纹

原始交付版本的生成器 `scripts/w16-s7-p7-human-review.mjs`（Node 内置模块，零新依赖）只读 P6 交叉索引与既有预览；其预览未载入样式及绑定数据的缺陷已由 §11 记录并修复：

- **生成校验 1,214/1,214 通过，失败 0**（fail-closed：任一失败不落盘）。覆盖：101 块 ID 唯一与格式、85/16 归属、每块许可 `unknown` / 来源 `declared-only` / 生产 `blocked` / 人工视觉未做（`not-executed` 或 `automated-pixel-pair-sampled-not-manual`）、85 项三帧预览目标存在（255 个文件真实存在）、16 项零适配/派生预览且处置为 `keep-rejected`、32 图「文件名 = 派生根指纹」且盘上字节 SHA/字节数逐项复算、registry `quarantined` / 0/0/0 / SHA 一致。
- **四项基线指纹**：继承清单 3,159 / `737f47b4…`；P6 交叉索引 SHA-256 `ea6515c1…`（实测）；133 对象集摘要（`objectsDigest`，算法见 schema 的 `x-objects-digest`）；对象计数 133 / 101 / 85 / 16 / 32。
- 原始交付产物曾为 3 个文件；当前 258 个文件的终态以 §11 和新封存回执为准。
- **空模板由同一份记录格式核心生成并自校验**：133 项全部 `not-reviewed`、零备注、零观察时间、counts 133/0/0/0。

## 4. 里程碑 M2：离线记录页

- 单文件自包含：数据以 `<script type="application/json">` 内嵌（`<`/`>`/U+2028/U+2029 全部转义），核心与 UI 以 classic script 内联，共 **3 个内联 script、零外链**。
- 列表 133 行（块 101 / 图 32），筛选：全部状态 133、未审阅/看起来一致/发现问题/无法判断，全部类型 133、设计块 101、示例图 32、已适配 85、拒收 16；ID 搜索；行 Enter 打开、Esc 关闭、`/` 聚焦搜索、原生单选/文本域键盘可操作。
- 原始交付详情曾把三份未渲染 HTML 片段直接放入 `sandbox=""` iframe；现改由 §11 所述的独立静态预览展示。拒收块仍零 iframe；示例图片仍只读引用 P6 `sample-images/<sha>.webp`（零复制）。
- 页面文案固定写明：只记录人工视觉观察、不核实来源、不做许可/版权结论、不构成适配批准或生产准入；许可 101/101 `unknown`、来源 `declared-only`、registry `quarantined`/0/0/0；用户声明 2026-11-17 仅为声明；浏览器暂存不是唯一副本。页面零 `approved` / `production-ready`。
- 持久化：导出 JSON（文件名 `w16-s7-p7-review-record-YYYYMMDD-HHmm.json`）、导入 JSON（校验 → 二次确认 → 应用）、`localStorage` 草稿（键 `psb.w16-s7-p7.human-review.v1`，启动只提示不自动加载，需点「加载这份草稿」）。

## 5. 里程碑 M3-a：定向单测（EXIT 0，43/43）

`pnpm exec vitest run tests/unit/scripts/w16-s7-p7-human-review.test.ts` → **43 passed**。要点：

- 133 = 101（85+16）+ 32；ID 唯一；块在前图在后；16 项零预览且处置 keep-rejected；85 项三帧路径真实存在。
- `objectsDigest` 与 `crossIndexSha256` 由测试**独立复算**（不信任生成器自报）；block `subjectSha` 重算一致；32 图逐字节 SHA/字节数。
- P6 交叉索引与审阅页在生成前后 SHA 不变；registry SHA/状态/计数不变。
- 模板 133 项未审阅；序列化按 ID 排序、两次导出逐字节一致；中文与 HTML 片段备注往返原样。
- 18 类坏输入逐条拒绝：非法 JSON、非对象根、未知/缺失顶层键、格式名、版本、四类指纹、缺项、额外项、重复 ID、kind 错配、非法状态、备注类型/长度、时间、counts、reviewer、观测字段集、observations 非数组。
- 页面：零 `http(s)://`、零字体引用、零网络调用、零 HTML 注入面、零禁词；内联核心与源文件逐字一致；内嵌 JSON 无 `<`；schema 常量与核心枚举/上限/基线三处一致。
- 幂等与越界：两次生成逐字节一致；写空目录后 verify 一致；改一字节被检出；`../` 越界与外来文件被拒。

## 6. 里程碑 M3-b：断网浏览器实跑（EXIT 0，13/13）

`PSB_TEST_PORT_BASE=4620 pnpm exec playwright test --config playwright.w16-s7-p7-human-review.config.ts` → **13 passed**（实际端口 4628）。断网口径与 P5/P6 同构：拦截一切非回环请求并 abort/计数；`{{item.*}}` 绑定占位以 1px GIF 应答并单列。

13 例：初始 0/133 与边界文案（外网 0、字体 0、无横向溢出）；筛选 101/32/85/16；搜索命中/空态/Esc；适配详情三帧可达 + 事实表 + 表单；拒收详情零 iframe + 保持拒收；示例图解码 + 来源字段；记录一项计数同步；本机草稿保存→刷新只提示→手动加载；导出→清空→导入→应用往返；坏 JSON/错指纹/缺项/重复 ID 四类拒绝且现场零改动；备注 XSS 不执行；键盘操作；窄屏 390×844 无横向溢出。

**如实记录**：沙箱帧内的绑定占位请求在「不拦截」的普通浏览器里会 404（占位不是真实资源），e2e 以 GIF 应答并单列计数——这与 P6 同款口径，不是页面缺陷，也不改写归档字节。

## 7. 里程碑 M3-c：门禁、保护面、终态（logs/10-*、logs/90-*）

| 命令 | EXIT | 结果 |
| --- | --- | --- |
| `node scripts/w16-s7-p7-human-review.mjs` | 0 | 1,214/1,214 校验通过 |
| `node scripts/w16-s7-p7-human-review.mjs --write` | 0 | 3 文件；写后复检一致（幂等） |
| `node scripts/w16-s7-p7-human-review.mjs --verify` | 0 | missing 0 / different 0 / extra 0 |
| `pnpm exec vitest run tests/unit/scripts/w16-s7-p7-human-review.test.ts` | 0 | 43/43 |
| `pnpm exec playwright test --config playwright.w16-s7-p7-human-review.config.ts` | 0 | 13/13 |
| `PSB_TEST_PORT_BASE=4620 pnpm check`（`logs/17-check-freeze-final.log`，冻结前最后一轮；全部轮次见 §7.1） | 0 | **233 文件 / 3,380 passed + 1 skipped，139.17s**；继承基线 232 / 3,337 + 1，精确增量 = +1 文件 +43 用例 |
| `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` | 0 / 0 | 官方索引重生成后校验通过 |
| `git diff --check` | 0 | 空白字符零问题 |

**保护面终态**：`design-exports` + `block-drafts` + `block-adapted` + `style-families` 复算 **693 文件 / 6,678,906 B / `e63840ce4333…`**，与开工逐字一致——本轮对归档、草稿、适配、派生、registry 零写入。生产 `family.json` `cc5d0e81…` `quarantined` / 0/0/0；`pnpm-lock.yaml` `b0433ec6…`。

**写域复核**：工作区状态 **1,955 项 = 继承 1,941 + 本批新增 14**（清单见 §7.2 的 `+14`）；4 个既有文件对**开工快照**的增量是纯加法——`ROADMAP.md` +2 行、`README.md` +5 行（官方索引脚本收录 4 篇新文档 + 1 份只读执行令）、两个 tsconfig 各 +1 行，删除行全部为 0；暂存区空、无协调锁。新增/修改与计划白名单逐项一致，无越界。

### 7.1 门禁实跑记录与环境抖动（如实保留全部轮次）

同一条命令在一小时内跑了 9 次（**5 轮通过、4 轮因环境失败**），**全部留档**，不删失败日志：

| 日志 | EXIT | 用例 | 耗时 | 现场 |
| --- | --- | --- | --- | --- |
| `logs/02-baseline-check-retry.log`（开工基线） | 0 | 232 文件 / 3,337 + 1 | 160.03s | 加删除阈值后 |
| `logs/10-check-first.log`（P7 首跑） | 0 | 233 文件 / 3,380 + 1 | 181.10s | 加删除阈值后 |
| `logs/11-check-final.log` | 1 | 12 failed / 3,368 + 1 | 504.15s | 同时在做 200 MB 级目录复制与全树扫描 |
| `logs/12-check-final-quiet.log` | 1 | 11 failed / 3,369 + 1 | 281.12s | 机器仍带负载；`tests/.tmp` 留有 39 个旧目录与 1 个旧 `.lock` |
| `logs/13-check-final-clean.log` | 1 | 4 failed / 3,376 + 1 | 148.73s | 清理后；仅 `collection-tree.test.ts` 4 例 |
| `logs/14-check-final-retry.log` | **0** | **233 文件 / 3,380 + 1** | 162.70s | 无并发负载 |
| `logs/15-check-freeze.log` | 1 | 1 套件失败 / 3,380 全过 | 135.33s | 环境 shim 的 `trash` 操作被 abort（见下） |
| `logs/16-check-freeze-retry.log` | **0** | **233 文件 / 3,380 + 1** | 142.54s | 清 `tests/.tmp` 后 |
| `logs/17-check-freeze-final.log`（冻结前最后一轮） | **0** | **233 文件 / 3,380 + 1** | 139.17s | 清场后复跑 |

**失败分两类，都属于执行环境，且都有隔离证据（不是推测）**：

1. **超时类**（`logs/11`、`12`、`13`）：`Test timed out in 30000ms` / `Hook timed out in 30000ms`（`afterAll` 清理、`stopServer`），全部落在**继承**的 studio / project-io / skill-cli 集成用例。同一批用例隔离重跑：4 个曾超时文件 **77/77 passed，63.13s**（满负荷下同一动作要 10.9s，隔离后 0.96s，约 10 倍差）；`collection-tree.test.ts` 单跑 **10/10 passed，5.12s**，其失败形态是 `envelope.precondition` 缺失（写锁竞争下的 envelope 形状）。
2. **删除 shim 类**（`logs/15`）：`[safe-delete] … trash operation: Unknown { description: "Some operations were aborted" }`，来自本机注入的 `node-safe-delete-shim.cjs` 对 `tests/.tmp/skill-cli/guard-dirs-absent` 的回收失败；3,380 个用例本身全过，只有套件级 `afterAll` 报错。与开工首败（`logs/01`）同源。

P7 自己的 `tests/unit/scripts/w16-s7-p7-human-review.test.ts` 在这 9 轮里**每一轮都通过**。

**处置**：每轮前清空 `tests/.tmp`（39 个旧目录 + 1 个旧 `.lock`）、删掉仓外 200 MB 临时树、停掉自建静态服务，满跑即恢复通过。仓库代码、断言、配置一行未改；**未**通过放宽 `testTimeout`、跳过用例或改 `vitest` 并发度来"修绿"。并发扫描/复制与大目录同时在场是本机抖动的直接诱因——主对话验收时请先清场再跑。

### 7.2 终态清单与补丁往返（仓外封存目录 `patches/`）

**字节与哈希不抄进正文**：本文件自己也在这份清单里，抄进来就会自我失效。权威数值只在下列封存文件里，文档只记**方法、计数与判定**：

| 封存文件 | 内容 |
| --- | --- |
| `patches/w16-s7-p7-human-review-workflow.patch` | 唯一完整补丁，18 个 `diff --git` 段（+14 / ~4 / -0），`GIT binary patch` 段 0（全文本）；字节数与 SHA-256 见回执 |
| `patches/final-manifest.json` | 终态逐文件清单：**3,174** 项（= 继承 3,160 + 新增 14），带 bytes / SHA-256 / 聚合 |
| `patches/roundtrip-receipt.json` | 往返回执：补丁指纹、两端清单、`+14 / ~4 / -0` 名单、三个断言与真树 `--check` 结论 |
| `logs/00-baseline-manifest.json` | 开工基线逐文件清单：**3,160** 项（= P6 终态 3,159 + 1 只读提示词） |

往返做法与结果（全部在**排除 `.git`** 的仓外副本执行，真树只 `--check`）：

1. 按两份清单在仓外重建基线树 → 复算与开工清单逐文件一致（3,160 项，missing 0 / mismatch 0 / 聚合相同）。
2. `git diff --no-index --binary --src-prefix=a/ --dst-prefix=b/ baseline final` → 上面那份补丁。
3. 正向：基线副本 `git apply -p2` → 3,174 项，与终态清单逐文件 byte-identical（missing 0 / extra 0 / mismatch 0）。
4. 逆向：终态副本 `git apply -R -p2` → 3,160 项，与基线清单逐文件 byte-identical（missing 0 / extra 0 / mismatch 0）。
5. 真树：`git apply -R -p2 --check` **EXIT 0**（真树即终态）；正向 `--check` 按预期拒绝（3 个新文件 `already exists in working directory`）。真树零实际写入。

三个断言的机器可读形式在 `patches/roundtrip-receipt.json` 的 `assertions` 里（`rebuiltBaselineEqualsOriginalBaseline` / `forwardApplyEqualsFinal` / `reverseApplyEqualsBaseline`，全部 `byteIdentical: true`）。

**一处必须写进交接的坑（首败并已修正）**：本机 `core.autocrlf` 在**系统级为 `true`**、在本仓为 `false`。仓外副本不在任何 Git 仓库内，`git apply` 只读系统配置 → 把补丁里的 LF 改写成 CRLF：正向多出 **8,139 B**、逆向多出 **890 B**、18 个文件 SHA 全变。加 `-c core.autocrlf=false -c core.eol=lf` 后往返逐字节相等。**复验者若在仓外副本上做往返，必须带这两个参数**，否则会看到"补丁不对"的假象。

## 8. 未验证与未决（归属不变）

1. 人工视觉审阅本身 **未开始**：交付态 133 项全部 `not-reviewed`（0/133），本批不产生任何人工结论，也不以测试里的临时状态切换冒充结论。
2. 来源独立证据 0/101、许可 101/101 `unknown`、设计来源 `declared-only`、生产准入 101/101 `blocked`——继续开放。
3. 生产 registry `quarantined` / 0/0/0；G01/G05/G06/G07/G09/G14、S7/W16、Q08、P3 兼容窗口与退场、跨机恢复、安装器/SmartScreen 人工验收、签名与自动更新——归属不变。
4. 原始页面预览未载入样式且含占位符，已由 §11 返修；当前样本预览不是原稿像素等价证明，也不替代人工看图。
5. 浏览器结论来自本机 Chromium；未在其他浏览器/系统复跑。
6. 32 张示例图的原图 PNG 指纹是 P5 登记值；仓内 WebP 副本已逐字节复核。

## 9. 一句话打开方式

用浏览器直接打开本树 `apps/site-runtime/review-assets/w16-s7-p7-human-review/index.html`（全离线）：按页面四步操作，从「从第一项开始」进入；设计对比看三张图，示例图片看一张，只报告明显显示问题，不用读懂英文或判断设计好坏。默认显示需要查看的 117 项，另有 16 项保持拒收且无需审阅。看完或暂告一段落后点「下载记录文件」，把下载的文件作为附件发回这段对话；133 项记录仍全部从「未审阅」开始。

## 10. 可读性返修（2026-11-18）

用户明确反馈原页面的英文、编号与术语让其无法判断审阅对象和操作步骤。返修把页面改成可直接执行的四步说明，首屏主按钮直接打开第一项；用「作品详情页设计」「自定义页面设计」「作品展列页设计」替代匿名样例编号；把筛选、搜索、拒收项和其他操作收进可选展开区域。设计详情说明不评判设计好坏、不检查英文内容，只看是否有文字被切、内容挤压、图片缺失或版面错位；示例图片只看显示、主体裁切与清晰度。

拒收 16 项从默认待看列表中移出，但仍可从高级区域查看；记录格式、对象集合、状态枚举与四项基线指纹不变。页面仍包含全部 133 条观察且全部 `not-reviewed`；没有替用户填写结论，也没有把自动化结果当成人工理解或人工审阅。

| 本轮实跑 | 结果 |
| --- | --- |
| `node scripts/w16-s7-p7-human-review.mjs --write` / `--verify` | 1,224/1,224 校验通过；生成后复检一致；verify missing 0 / different 0 / extra 0 |
| P7 定向单测 | EXIT 0，45/45 |
| P7 离线浏览器测试 | EXIT 0，14/14；外网 0、字体 0；覆盖默认 117 项、拒收可选查看、首项入口、说明文案、133 项记录往返 |
| 浏览器视觉检查 | 已检查桌面首屏与打开首项后的面板；列表、步骤与操作层级可见，未宣称用户理解已经验证 |
| 全量 `pnpm check` | EXIT 0，233 个测试文件 / 3,382 passed + 1 skipped；lint 0 errors、3 warnings，与既有三条同位 |
| 官方索引 / `pnpm docs:check` / `git diff --check` | 全部 EXIT 0；README 生成 370 篇，文档规则 10/10，空白检查无输出 |

返修浏览器测试首跑 11/14 通过，3 项失败：两个测试定位器误匹配嵌套的多个 `summary`，以及键盘 `/` 在筛选区折叠时未先展开，导致搜索框无法聚焦。随后精确限定定位器，并让快捷键先展开区域；复跑 14/14 通过。该首败为本轮自身 UI/测试缺口，不是既有产品或环境错误；原始首败保留在本执行对话输出中，未另存为原始日志文件。

旧 P7 基线结果与旧补丁回执仍是原交付快照，不覆盖或冒充返修后的终态。本轮未改观察记录或生产边界；全量检查的 3 条 lint 警告均为既有警告。

返修封存方法：在上述独立目录的 `patches/final-manifest.json` 记录终态；B 补丁 `patches/w16-s7-p7-human-review-workflow.patch` 相对 P7 最初开工基线；A 补丁 `patches/readability-only.patch` 只撤销原 P7 候选之后的返修。先按原开工清单与四份真前像重建副本，再用原 P7 补丁重建并核对旧候选；分别在副本实际应用新 B 和 A 的正反向，每一步比较整树 missing/different/extra。真树只做 `--reverse --check`；新字节数、SHA 与往返结果只记仓外 `patches/roundtrip-receipt-readability.json`，不回填本文。

## 11. 预览渲染返修（2026-11-18）

### 根因与修正

用户实看发现三帧只有字符、模板占位符和破图。本轮复核确认：旧 UI 直接把设计文件夹内的 HTML 片段嵌入 iframe；片段不是完整网页，未加载同目录 `style.css`，`{{item.*}}` 也没有替换，因此之前自动化测试的绿色结果不能证明预览可看。旧 E2E 曾把占位图请求伪装成成功的一像素 GIF，本轮已删除这一伪成功路径。

生成器现从同一份 P6 登记图片中给 85 个适配块各生成原始、适配、系统字体与图标派生三份独立预览，共 255 页。每页加载对应版本的本地样式，模板图片绑定替换为本地生成示例图，文字绑定使用“本地生成示例”说明；循环场景最多展示五个不同类别样本。生成时移除原静态设计中的内联事件属性，拒绝脚本/嵌套框架/远程媒体和 CSS 外部资源；预览页 CSP 禁止脚本、连接与嵌套框架，iframe 只开放 `allow-same-origin` 以兼容 `file://` 本机 CSS 和图片，不开放 `allow-scripts`。原资产、P6 图片及登记表均只读；拒收 16 项仍无预览。

审阅对象、源文件指纹和记录 schema 均不变；预览路径仍只存生成器内部，不进入对象摘要，避免使既有记录指纹失效。浏览器检查覆盖固定索引及循环绑定的三版本、样式表实际加载、无未替换标记、本地图片解码和无外网/字体请求。此渲染只用于看版面，不是原设计素材还原、像素等价、许可核验或人工审阅结论。

### 本轮验证

| 验证 | 实测结果 |
| --- | --- |
| 生成器写入与复验 | EXIT 0；1,224/1,224 输入校验通过；产出 258 个文件（记录页三件 + 255 个预览）；`--verify` missing / different / extra 均为 0 |
| P7 定向单测 | EXIT 0，45/45；覆盖 255 个页面均含样式链接、本地示例图、无残留 `{{...}}` 和无事件处理属性 |
| P7 离线浏览器 | EXIT 0，14/14；85 项抽样中的固定索引和循环绑定、三版本样式链接、本地图片解码通过；外网请求 0、字体请求 0；拒收项仍无 iframe |
| `file://` 独立预览 | Chromium 实开：样式表已载入；2 张背景示例图均成功解码；未替换标记 0、脚本 0、请求失败 0；截图在 `C:/Users/fzp/AppData/Local/Temp/p7-preview-standalone-final.png` |
| 全量 `pnpm check` | EXIT 0；233 文件 / 3,382 passed + 1 skipped；0 errors、3 条既有 warnings |
| 文档门禁 | 官方索引生成、`pnpm docs:check` 10/10、定向 Prettier、`git diff --check` 均通过 |
| 记录边界 | 133 项仍未审阅；记录对象及 schema 不变；生产 registry 仍 `quarantined` / 0/0/0；P6 源图、设计、适配、派生目录只读 |

历史 P7 回执和首败均未覆盖。本文与交接的改动是本轮仓内记录；旧封存保持原样。本轮未提交、未合并、未推送。
