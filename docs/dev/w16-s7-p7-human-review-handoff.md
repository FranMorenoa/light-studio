# W16 S7 P7 交接（候选，未提交，待主对话独立验收）

> 交接人：执行智能体（本对话）。工作树 `E:/project/code/Photography/w16-s7-p7-human-review-workflow`，分支 `feat/w16-s7-p7-human-review-workflow`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，暂存区空。
> 执行令：`docs/dev/w16-s7-p7-human-review-workflow-execution-prompt.md`（只读交接材料，本批未编辑）。
>
> **材料位置（全文适用）**：本文的 `logs/…`、`patches/…`、`scripts/…` 相对引用均指**仓外封存目录** `E:\project\code\Photography\_handoffs\w16-s7-p7-human-review-workflow\exec\` 下的对应文件，不在本仓树内。
>
> 可读性返修材料另存 `E:/project/code/Photography/_handoffs/w16-s7-p7-human-review-workflow/readability-repair-20261118/`。§6 原回执对应原交付历史；本轮终态以该返修目录的 `patches/final-manifest.json` 与 `patches/roundtrip-receipt-readability.json` 为准，不覆盖 `exec/`。

## 1. 现场与继承

- 继承基线：P6 终态清单 3,159 文件 / 聚合 `737f47b4…`，本树逐文件比对 missing 0 / different 0，额外仅 1 个只读管理提示词（`docs/dev/w16-s7-p7-human-review-workflow-execution-prompt.md`，不属 P7 产品写域）。
- 四保护面 693 文件 / 6,678,906 B / `e63840ce…` 开工与终态逐字一致；生产 `family.json` `cc5d0e81…` `quarantined` / 0/0/0；`pnpm-lock.yaml` `b0433ec6…` 装依赖前后一致。
- 工具链：Node v24.11.1（PATH 需前置 `E:/software/develop/envs/nodejs-24.11.1`；默认 `node` 是 22.22.2，不满足 `engines`）/ pnpm 12.14.0；`pnpm install --offline --frozen-lockfile` EXIT 0（8.6s），未增依赖。
- **执行环境注意**：本机注入的 `node-safe-delete-shim.cjs` 会拦下测试临时目录的批量删除（阈值 50 次/轮）。`pnpm check` 必须带 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000`，否则会出现与仓库无关的 86 文件 / 651 用例失败（首败日志 `logs/01-baseline-check.log`）。

## 2. 逐文件职责（新增 14 个，改动 4 个）

**生成器与记录格式核心**

| 文件 | 职责 |
| --- | --- |
| `scripts/w16-s7-p7-page-core.js` | 记录格式 v1 的唯一权威实现：常量、空记录、摘要、`validateRecord` / `parseRecordText`（18 类拒绝码）。零 DOM、零网络；同一份源码被生成器用 `node:vm` 加载、被页面内联、被单测从两侧逐字比对。 |
| `scripts/w16-s7-p7-page-ui.js` | 页面 UI：列表/筛选/搜索/三帧预览/观察表单/导出/导入/本机草稿/键盘。零 HTML 注入面（`textContent` 全程）。 |
| `scripts/w16-s7-p7-human-review.mjs` | 生成器：只读 P6 交叉索引、示例图和原/适配/派生源文件，构建 133 对象投影与 255 个可离线预览；`--write` 幂等、`--verify` 只读比对、`--out` 供单测；输出目录越界/外来文件拒绝。 |
| `scripts/w16-s7-p7-human-review.d.mts` | 生成器类型声明（单测从 tests 侧 import 用）。 |

**产物（`apps/site-runtime/review-assets/w16-s7-p7-human-review/`）**

| 文件 | 职责 |
| --- | --- |
| `index.html` | 自包含离线记录页（数据 + 核心 + UI 全内联，约 326 KB；零远程、零字体、3 个内联 script） |
| `review-record.schema.json` | 记录格式 v1 的机器可读 schema（字段、枚举、上限、四项指纹常量、`objectsDigest` 算法） |
| `review-record.template.json` | 空记录模板：133 项全部 `not-reviewed`，可直接手填后导入 |

**测试与配置**

| 文件 | 覆盖 |
| --- | --- |
| `tests/unit/scripts/w16-s7-p7-human-review.test.ts` | 原交付 43 例；可读性返修后 45 例：仍验证 133 = 101（85+16）+ 32、指纹、模板、导入与安全边界，并新增中文操作说明和默认 117 项断言 |
| `tests/e2e/w16-s7-p7-human-review.spec.ts` | 原交付 13 例；可读性返修后 14 例：默认只显示 117 项、拒收项主动展开、点击首项开始、分组筛选、原有断网/记录往返/XSS/键盘/双视口边界 |
| `playwright.w16-s7-p7-human-review.config.ts` | 本阶段专属 e2e 配置（单静态服务 root=仓库根、`presetPort(4)` = 4628） |

**既有文件最小增量（4 个，全部在继承修改集内，改动前字节已快照至仓外 `baseline-snapshot/`）**

| 文件 | 增量 |
| --- | --- |
| `docs/ROADMAP.md` | §2 顶部一段 + §4.5 S7/P4 条目末尾一句（均为 P7 交付候选记录，不勾选 S7/W16） |
| `docs/README.md` | 仅官方 `--write-index` 重生成：新增 **5 条索引**（本批 4 篇新文档 + 官方脚本自行收录的只读执行令 `…-workflow-execution-prompt.md`）；纯增 5 行、零删除，无手写条目 |
| `tsconfig.json` | `include` 增 1 行（新 Playwright 配置） |
| `tsconfig.lint.json` | 同上 1 行（type-aware lint 工程必须含新配置） |

**文档**：`docs/dev/w16-s7-p7-human-review-{plan,evidence,handoff}.md`、`docs/records/2026-11-18-w16-s7-p7-human-review-workflow-工作树手记.md`。

## 3. 记录格式与导入校验（摘要；权威定义在计划的 §5 与 `schema.json`）

- 顶层 8 键、观测 5 键、counts 4 键，全部 `additionalProperties: false`；schemaVersion 1。
- 四项基线指纹：继承清单（3,159 / `737f47b4…`）、P6 交叉索引 SHA-256、133 对象集摘要、对象计数（133/101/85/16/32）。
- 观察状态四值：`not-reviewed` / `looks-consistent` / `issue-found` / `cannot-determine`，界面文案为未审阅 / 看起来一致 / 发现问题 / 无法判断。
- 导入：JSON 语法 → 顶层键集 → 格式/版本 → 时间/备注类型 → 四项指纹 → 观测数组（长度/键集/ID 归属/重复/缺失/额外/kind/状态/备注长度/时间）→ counts 一致；任一失败 `{ok:false}` 且零状态改动，页面逐条显示错误码；通过后仍需用户点「应用这份记录」。
- 持久化三条路径：导出 JSON 文件（可交接副本）、导入 JSON 恢复、浏览器 `localStorage` 本机草稿（明示非唯一副本、启动只提示不自动加载、需点「加载这份草稿」）。

## 4. 验证结论（细节与原始日志见 evidence）

- 生成器（可读性返修后历史）：当时仅生成 3 个记录页文件。本轮新增 255 个独立预览页后，当前终态为 258 个文件；准确结果以本轮证据 §11 为准。
- 单测（返修后）：`pnpm exec vitest run tests/unit/scripts/w16-s7-p7-human-review.test.ts` EXIT 0，45/45（原交付 43 例）。
- e2e（返修后）：`PSB_TEST_PORT_BASE=4620 pnpm exec playwright test --config playwright.w16-s7-p7-human-review.config.ts` EXIT 0，14/14；外网请求 0、字体请求 0；默认显示 117 项，记录仍包含 133 项。
- 全量（返修后）：`CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000 PSB_TEST_PORT_BASE=4620 pnpm check` EXIT 0，233 个测试文件 / 3,382 passed + 1 skipped；lint 0 errors / 3 warnings（与原交付同位）。
- 文档收尾：官方索引 EXIT 0（README 370 篇）、`pnpm docs:check` 10/10、`git diff --check` EXIT 0；返修文件 Prettier 检查通过。
- **环境敏感，验收请先清场**：同一条命令 9 轮里有 4 轮失败（3 轮超时 12 / 11 / 4 例；另 1 轮是删除 shim 的 `trash` 被 abort、用例本身全过），失败全落在**继承**的 studio / project-io / skill-cli 集成用例；隔离复跑同一批文件 77/77、单文件 10/10 通过，P7 自己的 43 例在 9 轮中每轮都过。处置是清空 `tests/.tmp`（39 个旧目录 + 1 个旧 `.lock`）、停掉仓外临时树与自建静态服务后重跑，**未**放宽超时或跳过用例。5 轮日志全部留档，见 evidence §7.1。
- `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` EXIT 0；`git diff --check` EXIT 0。
- 保护面、registry、锁文件、HEAD/分支/暂存/协调锁终态复核见 evidence §7。

## 4.1 用户使用说明（可读性返修后）

打开 `apps/site-runtime/review-assets/w16-s7-p7-human-review/index.html` 后，按页面上的四步做：

1. 点「从第一项开始」。
2. 设计看三张图，示例图片看一张；不用读英文，不评判设计好坏，只留意文字是否被切、内容是否挤在一起、图片是否缺失、版面是否错位。
3. 选最接近的感受；没把握就选「我不确定」，也可暂时留空。可以分次完成。
4. 看完或暂告一段落后点「下载记录文件」，把下载的文件作为附件发回这段对话。

页面默认列出 117 个需要查看的对象（85 个设计对比、32 张示例图片）。另有 16 项已决定保持拒收，不需要审阅；只有主动展开「查找某一项或查看不用审阅的内容」才会显示。交付仍为 133 项全部未审阅；自动化测试通过不等于用户已完成审阅。首轮界面反馈、修复及真实验证见 evidence §10。

首轮 e2e 有 3 项失败：两个用例定位器匹配到嵌套摘要，键盘 `/` 未展开搜索区；已修正后 14/14 通过。未把测试结果当作用户已理解或已审阅的证明。

## 4.2 预览显示返修（2026-11-18）

用户实看发现旧版三帧只有模板字符、无样式且图片未加载，旧预览**不能用于审阅**。本轮修复后请以当前页面为准：打开 `apps/site-runtime/review-assets/w16-s7-p7-human-review/index.html`，点「从第一项开始」，再点每张预览上方的「放大看完整页」查看完整布局。三版均加载对应本地样式并填入本地生成示例图片；图片只是填充样例，不是设计原图。

返修后保留 133 项记录对象、记录格式与全部未审阅状态；生产登记表和 16 项保持拒收处置未变。生成器校验 1,224/1,224、P7 单测 45/45、离线浏览器测试 14/14、全量检查 233 文件 / 3,382 passed + 1 skipped。当前版直接 `file://` 打开已在 Chromium 实测；不表示跨浏览器、像素等价、许可或人工审阅已完成。完整结果见 evidence §11。

## 5. 未决与归属（不因本批关闭）

人工源稿视觉仍 **0/133**（本工具只是记录载体，交付态 0/133 未审阅，没有任何一条人工结论）；来源独立证据 0/101、许可 101/101 `unknown`、`designOrigin=declared-only`、生产 registry `quarantined`/0/0/0、16 项保持拒收（2026-11-18 站长裁定）全部原样；G01/G05/G06/G07/G09/G14、S7/W16、Q08、P3 兼容窗口与退场、跨机恢复、安装器/SmartScreen 人工验收、签名与自动更新——归属不变。本批不关闭任何门槛，不构成生产放行。

## 6. 回滚与补丁

- 全部改动 = 新增 14 个文件 + 4 个既有文件各一行/一段的最小增量；新增文件整体删除即回滚。
- 4 个既有文件的改动前字节在 `baseline-snapshot/`（ROADMAP.md、README.md、tsconfig.json、tsconfig.lint.json），逐文件还原即可，不用 `git checkout/restore`。
- 唯一完整补丁与双向回执：`patches/w16-s7-p7-human-review-workflow.patch`（18 段 = +14 / ~4 / -0，零二进制段）；终态清单 `patches/final-manifest.json`（3,174 项 = 继承 3,160 + 新增 14）；往返回执 `patches/roundtrip-receipt.json`（补丁字节/SHA、两端清单与三个断言）。**具体字节与哈希不抄进文档**——文档自身也在清单内，抄进来会自我失效；以这三个封存文件为准。
- 往返怎么做的：仓外按两份清单重建基线树并复算一致 → 生成补丁 → 基线副本正向 `git apply -p2` 得终态（逐文件 byte-identical）→ 终态副本逆向 `git apply -R -p2` 得基线（逐文件 byte-identical）→ 真树只 `git apply -R --check`（EXIT 0）与正向 `--check`（按预期拒绝，零写入）。全部在**排除 `.git`** 的副本里，不穿透其它 worktree。
- **复验必带 `-c core.autocrlf=false -c core.eol=lf`**：本机系统级 `core.autocrlf=true`、本仓为 `false`，仓外副本只读系统配置，否则 `git apply` 把 LF 写成 CRLF（正向 +8,139 B / 逆向 +890 B / 18 文件 SHA 全变），看着像补丁坏了。细节见 evidence §7.2。
- 依赖：`node_modules` 可整目录删除（不入 git）；锁文件全程零改动。

可读性返修回滚：仓外新目录的 A 补丁 `patches/readability-only.patch` 仅撤销本轮相对原 P7 候选的变化；B 补丁 `patches/w16-s7-p7-human-review-workflow.patch` 撤整个 P7，二者选择一个目标使用。验证在不含 `.git` 指针的副本执行，真实工作树仅反向预检；字节数、SHA 与逐文件比较结果只记同目录 `patches/roundtrip-receipt-readability.json`。

## 7. 待主对话验收的边界声明

- 本批是**记录工具**：不是人工视觉验收结论、不是来源或许可结论、不是设计真实性判断、不是适配批准、不是生产准入、不是 S7/W16 关闭、不是发布授权。
- 此前版本直接展示 HTML 片段，未加载样式且保留图片占位，**不具备审阅条件，现已由本轮返修纠正**。当前预览加载原版本样式并填入本地生成示例图片；它不是原设计素材的还原，也不证明像素等价、来源或许可，更不替代人工判断。
- 浏览器结论来自本机 Chromium 实跑；未在其他浏览器/系统复跑。
- 32 张示例图的原图 PNG 指纹是 P5 登记值（原图在用户本机源目录，本轮零触碰）；仓内 WebP 副本已逐字节复核。
