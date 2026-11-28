# W16 S7 P6 交接（候选，未提交，待主对话独立验收）

> 交接人：执行智能体（本对话）。工作树 `E:/project/code/Photography/w16-s7-p6-visual-provenance-integration`，分支 `feat/w16-s7-p6-visual-provenance-integration`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，暂存区空。执行令：`_handoffs/w16-s7-p6-visual-provenance-integration/EXECUTION-PROMPT.md`。
>
> **材料位置（全文适用）**：本文出现的 `logs/…`、`patches/…` 相对引用均指**仓外封存目录** `E:\project\code\Photography\_handoffs\w16-s7-p6-visual-provenance-integration-execution-20261117\` 下的对应文件，不在本仓树内；主对话按该绝对路径访问。

## 1. 现场与继承

- 继承权威逐项核对：P5 冻结清单 3,116 项在本树逐文件比对 missing 0 / different 0 / extra 0；P5 清单原数组按同算式复现聚合 `c79a435b…` 逐字一致；保护面 693 / 6678906 / `e63840ce…` 一致；`pnpm-lock.yaml` SHA `b0433ec6…` 装依赖前后一致。复核日志 `logs/00-baseline-manifest.json`、`logs/00-protected-surface.txt`。
- 本树开工时 node_modules 为空；`pnpm install --offline --frozen-lockfile` EXIT 0（8.5s），未改锁、未增依赖；Chromium 浏览器缓存已在本机（P5 期装）。工具：Node v24.11.1 / pnpm 12.14.0。

## 2. 逐文件职责（新增）

**生成器与产物（里程碑 M1/M2）**

| 文件 | 职责 |
| --- | --- |
| `scripts/w16-s7-p6-asset-review.mjs` | 交叉索引与审阅页生成器：101/85/16 与 54/32/22 对齐；2,216 项生成校验（fail-closed，含 16 项拒收处置一致性）；四级 SHA 指纹与草稿 digest 复算；`--write` 幂等落盘、`--verify` 只读比对、`--out` 供单测；拒绝写出输出目录、拒绝覆盖非本生成器文件 |
| `scripts/w16-s7-p6-asset-review.d.mts` | 脚本类型声明（同 `check-skill-commands.d.mts` 先例） |
| `apps/site-runtime/review-assets/w16-s7-p6-asset-review/cross-index.json` | 机器交叉索引（101 块 + 54 图 + registry 快照 + 校验报告 + 输入指纹） |
| `apps/site-runtime/review-assets/w16-s7-p6-asset-review/index.html` | 自包含离线审阅页（数据内嵌；搜索/过滤/详情/拒收/图像/缺口/双语站入口；iframe sandbox 禁脚本） |
| `apps/site-runtime/review-assets/w16-s7-p6-asset-review/sample-images/*.webp` ×32 | 示例站成品图本地副本（SHA 对账） |

**测试与配置（里程碑 M3）**

| 文件 | 覆盖 |
| --- | --- |
| `tests/unit/scripts/w16-s7-p6-asset-review.test.ts` | 21 用例：计数/唯一性、指纹独立复算、54/32 对账、拒收无伪造预览、处置裁定一致性（16/16 保持拒收）、无机器路径、零远程零字体、确定性幂等、越界拒绝、真实输出比对 |
| `tests/e2e/w16-s7-p6-asset-review.spec.ts` | 断网 10 用例：首页/窄屏/过滤/搜索/详情/拒收/32 图解码/85 适配入口/85 派生入口/双语示例站；外网 0、字体 0、关键错误 0 |
| `playwright.w16-s7-p6-asset-review.config.ts` | 本阶段专属 e2e 配置（单静态服务 root=仓库根、`presetPort(2)` 槽位） |

**既有文件最小增量（4 个，全部在继承已修改集内，改动前字节已快照至仓外 `baseline-snapshot/`）**

| 文件 | 增量 |
| --- | --- |
| `docs/ROADMAP.md` | §2 顶部一段 + §4.5 S7/P4 条目一句（均为 P6 交付候选记录，不关闭任何归属） |
| `docs/README.md` | 仅官方 `--write-index` 重生成 |
| `tsconfig.json` | `include` 增 1 行（新 Playwright 配置） |
| `tsconfig.lint.json` | 同上 1 行（type-aware lint 工程必须含新配置） |

**文档**

`docs/dev/w16-s7-p6-asset-review-{plan,evidence,handoff}.md`、`docs/records/2026-11-17-w16-s7-p6-asset-review-工作树手记.md`。

## 3. 验证结论（细节见 evidence）

- 生成校验 2,216/2,216；定向单测 21/21；断网 e2e 10/10（外网 0、字体请求 0、85×2 入口全量可达、双视口）。
- 全量 `pnpm check` EXIT 0（处置版终跑）：**232 文件 / 3337 passed + 1 skipped**（基线 231/3316+1 的精确增量 = 本阶段 +1 文件 +21 用例）。
- Studio build EXIT 0；`package:dir` EXIT 0；打包后 smoke PASS（会话/令牌/界面 200）。
- 打包闭包：win-unpacked 233 文件 + app.asar 字节检索均无审阅资产/适配树/归档树/示例图痕迹，无字体二进制；包内 registry 与仓内逐字节同哈希 `cc5d0e81…` 且 `quarantined`/0/0/0。
- 保护面终态 693 / 6678906 / `e63840ce…` 与开工一致；`git diff --check` EXIT 0。

## 4. 未决与归属（不因本批关闭）

人工源稿视觉 0/101、来源独立证据 0/101、许可 101/101 `unknown`、生产 registry `quarantined`、G05/G06/G07/G14/G09/G01、S7/W16、Q08、P3 兼容窗口与退场、跨机恢复、B-02、安装器/SmartScreen 人工验收、签名与自动更新——全部维持原归属。**16 项拒收的处置已由站长 2026-11-18 裁定为「保持拒收」**（闭合 P4 的 rejection-disposition-decision 缺口；重试须另开批次且材料齐备；记录在交叉索引 `rejectionDisposition` 与证据 §6.1），拒收结论与登记隔离状态不变。本批不升格用户声明为独立核实，不升格任何拒收项，不关闭任何门槛。

## 5. 回滚与补丁

- 全部改动 = 「新增文件 + 4 个既有文件各一行/一段的最小增量」；逐文件逆 hunk 可回退；4 个既有文件的改动前字节在 `baseline-snapshot/`（ROADMAP.md、README.md、tsconfig.json、tsconfig.lint.json）。
- 唯一完整补丁与双向回执：`patches/w16-s7-p6-visual-provenance-integration.patch`（47 文件差异；字节数与 SHA 以 `patches/roundtrip-receipt.json` 实测为准，不在本文内嵌）。仓外隔离副本（自含 `.git`）实际逆向/正向各一次：正向整树 3,159 / `c1a71a14…`、逆向整树 3,116 / `c79a435b…`，均逐字节一致；真树只跑 reverse `--check`，clean。
- 终态全视图清单与聚合：`patches/final-manifest.json`（3,159 项 / `c1a71a14…`；算法与 P5 同构，路径 UTF-16 码元序）。
- **事故披露（详见手记 §3.1 与 evidence §2.5）**：冻结期一次仓外副本建仓因根部 `.git` 指针文件被复制而穿透到本树 git 元数据（分支被推进、索引被覆盖）；真树工作区文件零损失（事故后清单复算逐字节一致），已用一次 worktree 保持不动的 `git reset ef29e08` 完整恢复到事故前状态（**2026-11-18 用户已追认**）。除此之外不使用 git reset/checkout/restore/clean；P5 原树与 P5 仓外封存目录零写入；首败日志另名保留。

## 6. 待主对话验收的边界声明

- 本批是审阅准备与证据整合：**不是**法律审查、**不是**人工源稿视觉验收（0/101 维持）、**不是**生产准入、**不是** S7/W16 关闭、**不是**发布授权。
- 「原稿无法安全预览」分支当前语料不触发（101/101 可安全预览）；该分支逻辑由分类纯函数单测覆盖。
- 审阅页沙箱帧的「Blocked script execution」浏览器消息为测试工具注入痕迹（证明沙箱生效），已单列记账；详见 evidence §5。
