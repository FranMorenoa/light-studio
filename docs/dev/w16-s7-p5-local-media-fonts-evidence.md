# W16 S7 P5 执行证据（候选，未提交）

> 状态：单工作树 `w16-s7-p5-local-media-fonts`，分支 `feat/w16-s7-p5-local-media-fonts`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，暂存区为空，全部成果未提交。原始命令输出留存 `E:/project/code/Photography/_handoffs/w16-s7-p5-local-media-fonts-execution-20261117/logs/`。
>
> **材料位置（全文适用）**：本文出现的 `logs/…`、`patches/…`、`scripts/…` 相对引用均指**仓外封存目录** `E:\project\code\Photography\_handoffs\w16-s7-p5-local-media-fonts-execution-20261117\` 下的对应文件，不在本仓树内；主对话按该绝对路径访问（`patches\` 与 `scripts\` 的具体指向见 §11）。

## 1. 用户声明 / 事实 / 推断分层

| 层级 | 内容 |
| --- | --- |
| 用户声明（AAAA 确认） | ①设计导出内容为用户用 Google Stitch AI 生成、愿意用于本项目；②默认系统字体，不下载/打包/外链许可不明字体；③允许用 `E:/fzpfile/picture/Qwen Image Local` 生成图替换示例占位图（该目录只读） |
| 原文件/sidecar 事实 | 54 PNG + 54 sidecar（108 项）全部扫描登记；sidecar 字段集：app/aspect/created/dit/encoder/height/mode/model/preset/prompt/references/sampleSeconds/seconds/seed/speed/steps/transparent/width/height；未发现凭据样式键 |
| 静态推断 | Space Grotesk 4 种声明形态（327 处）按回落栈分 sans/mono 替换；18 个图标 token 为伴生装饰（语义由相邻文本承载）→ aria-hidden |
| 单测/集成实测 | 见 §3/§4 |
| 真实浏览器/打包实跑 | 见 §5/§6 |
| 未验证/未决 | 见 §8 |

## 2. 交接基线复核（开工时）

- 开工时继承 2023 文件逐 bytes 全等；**终态**复核为 2014/2023 逐 bytes 不变 + 9 个文件按计划增量编辑（`.prettierignore`、`docs/ARCHITECTURE.md`、`docs/README.md`、`docs/ROADMAP.md`、`docs/architecture/packages.md`、`packages/templates/package.json`、`tests/contracts/boundaries.test.ts`、`tsconfig.json`、`tsconfig.lint.json`——全部是计划 §4.2 / 偏离记录列名的最小接线；清单 `logs/final-inherited-diffs.txt`）。
- 对既有跟踪文件的修改集合终态 134=134（全部叠加在继承已修改集合内，无新增跟踪修改文件）；本轮新增未跟踪文件（返修后终值）**633 个**（当前状态以返修日志为准：`logs/rework-status-summary.json`、`rework-status-untracked-new.txt`、`rework-status-modified.txt`；扩量前旧快照 `logs/final-status-untracked.txt` 记 1,640 = 1,130 继承 + 510，已保留并在返修 summary 中解释与终态的差别），全部在写域内。
- HEAD/分支/空暂存/无开发协调锁：一致（`00-verify-inherited.log`）。
- 继承 2023 文件逐 bytes + SHA：2023/2023 一致，missing 0 / different 0。
- 继承状态清单 1264 项：`-uall` + `core.quotepath=false` 口径下 1264=1264，双向零差（首跑按行分隔的偏差为解析口径差，已复核；`00b-status-compare.json`）。
- `inherited-status.z`：66816 B，SHA256 `ac183f7029c192ce6c84d3e9c624aa60c72417b4871174eac16769fdc60c39a5`。
- 全视图聚合：`54ff58ef90ce358d61ddd8a1f7e96a8448e402c453d7737060b23f5d83dddca7`（按清单 aggregateMethod 复算一致）。
- 保护面：693 文件 / 6678906 B / `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（开工、里程碑后、终态三次复算一致）。
- @psb 链接 48 = 工作区 32 + `.pnpm` 内部 16，全部在本树。
- 包锁：`pnpm-lock.yaml` 与 `packages/templates/package.json` 的继承内改动（block-adapter 子路径 + parse5 等）原样保留；本轮未动锁、未增依赖。本轮对 `packages/templates/package.json` 的唯一增量是 exports 增加 `"./block-derivation"` 子路径（无依赖变化，不触发锁变更）。
- 工具：Node v24.11.1 / pnpm 12.14.0。

## 3. 里程碑 A 证据

**事实盘点（2026-11-17 独立 grep 口径）**：85 个 `adaptation.json`（85 adapted）/ 16 个 `rejection.json`（16 rejected）；51 个 HTML 使用 `material-symbols-outlined` 类；不同 token 18 个；`Space Grotesk` 声明 4 形态共 327 处（283 无回落 + 26 sans 回落 + 16 monospace 回落 + 2 ui-monospace 回落）；无 `@font-face`、无外部字体网络请求（`fonts.googleapis/gstatic` 0 处）。

**派生结果（`apps/site-runtime/review-assets/system-fonts/manifest.json`）**：

- 85/85 块派生成功；16 拒收块不派生、清单里有状态。
- 字体替换 327 处（与独立盘点精确相等）：sans 栈 311 处、mono 栈 16 处；skipped 0。
- 图标替换 68 处（51 个文件）、18 个 token 全覆盖，零未知 token。
- 每块 `derivation.json`：源 SHA→派生 SHA、字节、替换计数、图标计数。
- 产物规模 4.3 MB（85 块 × index.html/style.css/derivation.json + manifest.json + review-index.html + 85 个 preview/*.html）。
- `review-index.html` 与每块 `preview/<id>.html` 为 review-only 壳页（`data-purpose="review"` 横幅标注，非生产构建产物）；预览壳页对未注入的内容绑定占位（`{{item.N.image}}`）做中性化标记。

**确定性**：默认单测重派生并与已物化产物逐 bytes 比对（`block-derivation-batch.test.ts` 第 4 用例）；同一输入派生两次逐 bytes 一致（单测 + 两次批量派生 manifest 全等）。物化只在 `W16_S7_P5_WRITE=1` 时发生（S3 `W16_S3_WRITE` 同款门），写盘先派生全部成功再统一落位，失败零写入。

**测试**：`block-derivation.test.ts` 21 用例（四种声明形态、var()/简写跳过留因、中英混排不误伤、字重斜体保持、大小写精确匹配、图标替换/幂等/未知 token 整体失败、父级链接点击区保留、纯函数、确定性、adaptBlock 默认输出保持 `fontStatus=unknown` 且不产 SVG）；`block-derivation-batch.test.ts` 5 用例。

**字体与图标处置清单**（摘要，全量见 manifest.json）：

| 项 | 处置 |
| --- | --- |
| `Space Grotesk`（无回落/sans 回落） | 系统 sans 栈：`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif` |
| `Space Grotesk`（monospace/ui-monospace 回落） | 系统 mono 栈：`ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", "Courier New", monospace` |
| 18 个 Material Symbols token | 本地 SVG 几何（viewBox 24×24、stroke currentColor、`1em` 随原字号类、`aria-hidden` + `focusable=false`、`data-psb-icon` 审计标记）；自绘简单几何，非图标库路径复制，无外部复用、无许可文本需求 |
| 字体二进制/网络请求 | 零新增（C1 断网实测 + 闭包核查双证） |

## 4. 里程碑 B 证据

**来源清单**（`examples/local-photo-site/manifest/source-inventory.json`）：54 PNG + 54 sidecar 全量登记（脚本 `scripts/build-local-photo-manifest.mjs`，EXIT 0）。每项含原 PNG SHA/字节、sidecar SHA、sharp 独立解码的宽高（与 sidecar 声明全数一致，无不一致项）、aspect、model/prompt/seed/steps/preset/created 等；缺字段记 unknown；不含机器绝对路径（单测断言 `E:/`、用户名、目录名均不出现在可分发产物）。

**选图**（`selection.json`，2026-11-17 用户拍板扩量后终值）：32 张（规则：桶序 still→landscape→architecture-geometry→street→people 轮转，桶目标 7/9/9/1/6——street 桶纯街景可用仅 1（带人物街景被 people 桶先收），长宽比配额 1:1×11 / 2:3×11 / 3:2×10）；实测分布 1:1=11、2:3=11、3:2=10（三档各 ≥10），桶分布 7/9/9/1/6；未选 22 张全部有状态（`not-selected:bucket-quota-filled` / `not-selected:aspect-quota-filled`）。原始 54 张 PNG（约 135 MB）不进仓——树内零 PNG（单测断言），仓库只进 32 张预览级派生 WebP（最长边 1600、质量 85，共约 3.2 MB）。

**示例项目**（`examples/local-photo-site/site-project/`，45 个源文件）：schemaVersion 1 + 正式模板 `editorial-black`，双语 zh-CN/en；32 资产（assets.json SHA 与盘上文件逐张对账一致）、6 作品（4 组照 + 2 单张，标题与正文均明确「生成示例/AI-generated」）、2 合集、4 页面（home/gallery/custom about/detail-preset）。`content/` 全部走通用绑定（assets → works → 模块引用），无写死路径。项目体积 < 80 MB（单测断言；32 张预览派生 + public 档 + dist ≈ 57 MB，原始 135 MB 仍不入仓）。

**实跑**：`node scripts/build-local-photo-example.mjs` EXIT 0 → `dist/zh-CN/`、`dist/en/`；派生 32 张 `assets/public/`；buildId `01P5B000000000000000000114`（固定时钟）。三页面角色产物：`dist/zh-CN/index.html`（首页）、`dist/zh-CN/gallery/index.html`（展列/组照列表）、`dist/zh-CN/still|journeys|geometric-light|street-frame|portrait-row|portrait-frame/index.html`（作品详情）与 `detail/`（结构页）。构建确定性：排除构建系统旧产物残隔区 `dist/.trash`（产品行为，重复构建累积）后，两次构建全产物聚合 SHA 一致（`17ec5e7a…`）。

**幂等**：`prepare-local-photo-example.mjs` 重跑零改动（EXIT 0，输出「已是最新」）；目标冲突（存在且内容不一致）默认拒绝并提示 `--force`；源目录全程只读（脚本只读，另由清单 SHA 对账兜底）。

**测试**：`tests/unit/media/local-photo-manifest.test.ts` 6 用例（54 全覆盖、无绝对路径泄漏、选图配额、资产逐张 SHA 对账、构建产物三角色可寻址 + 声明生成示例 + 零外链、体积受控 + 零 PNG）。

## 5. 里程碑 C1：断网浏览器实跑（EXIT 0，8/8）

配置 `playwright.local-photo.config.ts`（本阶段专用，端口取派生段预设台账前两槽，`PSB_TEST_PORT_BASE=4620` 时为 4624/4625）；静态服务复用 `tests/visual/serve-site.mjs`。

断网口径：Playwright 路由拦截一切非 `127.0.0.1`/`localhost` 请求（abort 并记录），真实 Chromium 跑完全部页面。三类 URL 分层：

- 源档文字 URL：不发起请求，不计（页面里 `https?://` 外链单测断言为零）；
- 运行时资源 URL：全部本地相对路径；
- 实际网络请求：全部回环，外网请求计数 = 0（8 用例逐一断言）。

8 用例：①首页 1366（图片全解码、近作/三组照/合集文案可见、无关键 console/pageerror、无横向溢出、外网请求 0、network-audit 附件）；②窄屏 390 首页+展列；③导航 首页→展列→作品详情（真实点击链路）；④英文态首页；⑤–⑦派生块预览 fp-new-03 / wf-old-03 / hl-new-51（图标元素数与 manifest 相等、SVG 数相等、裸 token 空、无溢出）；⑧wf-old-06 计算字体：全页 0 元素解析到 Space Grotesk、mono 栈与 sans 栈均有命中。

**已知并如实记录的两处特殊处理**（证据层，非放宽）：①派生块内未注入的内容绑定占位 `{{item.N.image}}` 会在解析期按占位名发请求——预览壳页标记 `data-psb-binding="unfilled"`，测试在网络层以 1px 透明 GIF 应答并计入 audit 附件（占位不是资源缺失）；②图片解码断言先等 load/error 终态再 `img.decode()`，避免「已取字节、未完成解码」窗口的误报。

## 6. 里程碑 C2：六块双视口视觉（EXIT 0，12/12）

配置 `playwright.system-font.visual.config.ts`（本阶段专用，端口派生段 +2 槽，`PSB_TEST_PORT_BASE=4620` 时为 4626 顺延段内）。

| 块 | 类别 | 风险点 |
| --- | --- | --- |
| fp-new-47 | detail-preset | 图标 + 长标题（37 字） |
| fp-new-11 | detail-preset | 图标 |
| hl-new-51 | custom | 块内中文（中英文混排） |
| hl-new-64 | custom | 图标 + 长标题（42 字） |
| wf-old-03 | gallery | 图标最多（5 处） |
| wf-old-06 | gallery | mono 回落声明 |

双视口 1366×900 / 390×844 → 12 张截图 `tests/visual/baselines/system-font-<id>-<宽>.png`（**本版专属基线**，旧基线零触碰：`git status` 对 baselines 目录仅新增 `??`、无修改）。每用例先过结构性断言（图标数=manifest、SVG 数=manifest、裸 token 空、计算字体无 Space Grotesk、无溢出）再截图比对。

**如实记录**：①fp-new-11 在 390px 有源块固有的横向溢出——未派生源块实测 116px（探针记录），派生后 108px（未恶化）；spec 按「不得劣于源块」上限处理并留表，其余块窄屏零溢出。②新字体替代是用户批准的新派生版本，不与旧字体基线比像素、不放宽旧阈值；专属基线只服务本版回归与主对话看图复验，**不能仅由自生成基线宣布通过**。③人工源稿视觉验收仍未做（101 项开放项），本节绿色不闭合该项。

## 7. 里程碑 C3/C4：构建、打包、闭包、registry

- `pnpm --filter @psb/studio build` EXIT 0（chunk 体积警告为既有提示）。
- `pnpm --filter @psb/desktop package:dir` EXIT 0 → `apps/desktop/release/0.0.0-ef29e08/win-unpacked/`（版本化目录为继承配置行为；electron-builder 末段有 signtool 签名步骤的日志行——这是打包器对 asar 完整性可执行文件的默认处理，非本阶段引入，未做真实发布签名）。
- `PSB_SMOKE_DIR=… node apps/desktop/scripts/smoke-packaged.mjs` EXIT 0 → PASS：会话就绪（pid/端口/令牌）、无令牌 401、带令牌 200、界面 200。
- 打包闭包（C4）：`win-unpacked` 内无 `review-assets` / `block-adapted` / `design-exports` / `block-drafts`；无任何 `.woff2/.ttf/.otf`；无示例 WebP（仅 `resources/icon.png` 应用图标）；`resources/style-families/black-gold/family.json` 与仓内生产 registry 逐字节同哈希（`cc5d0e81…`）且为 quarantined / 0 blocks / 0 compositions / 0 fonts。
- 保护面终态：693 文件 / 6678906 B / `e63840ce…`（与开工一致）。
- 打包产物目录被既有忽略规则覆盖，不进 git 状态。

## 8. 未验证与未决（归属不变）

1. 人工源稿视觉验收 0/101——继续开放，不由本批任何证据闭合。
2. 来源许可 101/101 `unknown`、设计来源 declared-only——继续开放；Stitch 为用户声明来源，未独立核实平台条款。
3. 生产 registry 保持 `quarantined` / 0/0/0；不登记任何 approved；G05/G06/G07/G14/G09 整体、G01/S7/W16 不由本批关闭。
4. Q08、跨机恢复、兼容退场、B-02 维持原归属。
5. 安装器/SmartScreen 人工验收、签名、自动更新（ADR-0030 draft）继续开放。
6. 派生块窄屏源块固有溢出（fp-new-11 实测 116px）：2026-11-17 用户已拍板**列入后续适配返修清单**，本批只记录不修。
7. C1/C2 的浏览器结论来自本机 Chromium 实跑；未在其他浏览器/系统复跑。

## 9. 命令与退出码一览（原始输出在 logs/）

| 命令 | EXIT | 日志 |
| --- | --- | --- |
| `node scripts/build-local-photo-manifest.mjs --source-root … --out-root examples/local-photo-site` | 0 | （stdout 见 evidence 附注） |
| `node scripts/prepare-local-photo-example.mjs --source-root … --out-root examples/local-photo-site`（首跑/幂等重跑） | 0 / 0 | |
| `node scripts/build-local-photo-example.mjs` | 0 | |
| `pnpm exec vitest run tests/unit/templates/block-derivation… / local-photo-manifest…` | 0（32 用例） | |
| `pnpm exec playwright test --config playwright.local-photo.config.ts` | 0（8 用例） | `C1-offline-e2e.log` |
| `pnpm exec playwright test --config playwright.system-font.visual.config.ts` | 0（12 用例） | `C2-visual.log` |
| `pnpm --filter @psb/studio build` | 0 | `C3-studio-build.log` |
| `pnpm --filter @psb/desktop package:dir` | 0 | `C3-desktop-package-dir.log` |
| `node apps/desktop/scripts/smoke-packaged.mjs`（PSB_SMOKE_DIR 指向版本化产物） | 0 | `C3-smoke-packaged.log` |
| `pnpm check` | 0（Test Files 231/231；Tests **3316 passed + 1 skipped**；基线 228 文件 / 3284+1 的精确增量 +3 文件 / +32 用例 = 本阶段三个新单测文件 21+5+6） | `gate-pnpm-check.log` |
| `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check` | 0/0/0 | `gate-docs.log` |

## 11. 冻结与补丁回执（返修后）

- **材料真实位置**：本节所称 `patches/…`、`logs/…`、`scripts/…` 均指**仓外封存目录** `E:\project\code\Photography\_handoffs\w16-s7-p5-local-media-fonts-execution-20261117\` 下的对应文件——它们是该目录内的相对路径，不在本仓树内；主对话按该绝对路径访问。
- **终态全视图：3116 文件**（排除 node_modules/.git/release/tests/.tmp/.trash），清单与聚合值见封存目录 `patches\final-manifest.json` 的 `aggregate` 字段（与继承清单同构同算法；聚合随文档字节变化，不在本文内嵌任何易过期字面值）。
- **排序比较器返修（2026-11-17）**：旧冻结脚本的排序比较器把路径展开成单字符后做减法——两个「字符字符串」相减恒得 NaN，排序从未生效，旧聚合值建立在目录遍历原序上，不符合声明的「路径按 UTF-16 码元序排序」。已改为 `charCodeAt` 逐码元比较；修正后聚合以 `patches\final-manifest.json` 的 `aggregate` 字段为准。独立验证（封存目录 `scripts\rework-verify-manifest.mjs`，日志 `logs\rework-verify-manifest.log`）：3,116 项逐文件字节/SHA 复算 + 清单 vs 磁盘 missing/different/extra 三表全空 + 用独立排序实现（默认字符串排序）重建聚合与声明值一致 + 继承清单同法核对复现 `54ff58ef…` 且其文件数组本就是码元序（继承生成器无此缺陷；本缺陷只影响本轮冻结产物）。返修前清单另名 `patches\final-manifest.pre-rework.json`、前一轮日志另名 `logs\rework-verify-manifest.pre-rework2.log` 保留。
- **唯一完整补丁（返修后重新生成）：1102 个文件差异**，含二进制派生资产与示例产物；字节数与 SHA256 属随文档字节变化的易过期值，以 `patches\roundtrip-receipt-rework2.json` 的 `patchBytes` / `patchSha256` 实测为准，不在本文内嵌。历代补丁与回执按时间线保留：`.pre-rework`（首轮）、`.pre-rework2`（本轮前）、`roundtrip-receipt.json` / `roundtrip-receipt-rework.json` / `roundtrip-receipt-rework2.json`（当前有效）。
- 双向回执（返修后）：`patches\roundtrip-receipt-rework2.json`，仓外普通副本 `core.autocrlf=false` 实际应用——逆向（终态 `-R` → 基线）missing/different/extra 三表全空；正向（基线 → 终态）三表全空；真树仅跑 reverse `--check`，clean。
- 基线副本构造（返修后重跑）：终态副本剔除本轮新增文件（改名移入隔离目录，规避删除崩溃）+ 从清单源树（`w16-s7-p3-migration-recovery-closure`，9 个被编辑文件逐 SHA 核对一致）取回交接字节；基线副本 2023/2023 继承文件逐 bytes 一等。
- 状态日志（返修后）：封存目录 `logs\rework-status-summary.json` 区分继承（134 已修改 + 1,130 未跟踪）/ 本轮新增（0 已修改 + 633 未跟踪）/ 被忽略面（node_modules、release、tests/.tmp、根 `dist/` 忽略规则下的构建产物），并含冻结清单新增 1,093 = 状态可见 633 + 被忽略构建产物 460 的精确对账；旧日志 `final-status-*.txt`（扩量前口径）原样保留并已在 summary 中解释差别。

## 12. 一句话打开方式（C5）

双击 `E:\project\code\Photography\w16-s7-p5-local-media-fonts\apps\desktop\release\0.0.0-ef29e08\win-unpacked\摄影建站工具.exe` 打开桌面版（内核与界面一体）；想直接看示例站：用浏览器打开 `E:\project\code\Photography\w16-s7-p5-local-media-fonts\examples\local-photo-site\site-project\dist\zh-CN\index.html`；想逐块看 85 个派生预览：用浏览器打开 `E:\project\code\Photography\w16-s7-p5-local-media-fonts\apps\site-runtime\review-assets\system-fonts\review-index.html`。截图见 `…\execution-20261117\evidence\screenshots\`（示例站 4 张）与 `tests\visual\baselines\system-font-*.png`（派生块 12 张）。
