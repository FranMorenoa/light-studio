# Wave 13 · 收官批任务书：窄屏降抽屉 + 检查更新（手动提示）+ 两枚小项

- 日期：2026-10-29
- 执行方式：单工作树 `E:\project\code\Photography\studio-w13-finish`，分支 `feat/w13-finish`
- 基线：`main` @ 12-B 汇流提交 `dbc68d1` 之后（含 Round 54 汇流记录与本文档）
- 定位：**除人工项外全部在案工程遗留一次收清**。站长 2026-10-29 拍板「不需要人工，剩下的部分全收进来」。人工项（页面搭建两期实操走查、SmartScreen 真机双击、真实通知中心点击、卸载器 M-09/M-10、89 张基线观感评审）**不在本批**，维持开放。

## 0. 硬边界（违反即返工）

1. **冻结文档零改动**：`docs/specs/*.md`、`docs/architecture/*.md`、`docs/dev/testing.md` / `toolchain.md` 一律不碰。本批唯一新契约载体是新建 `docs/adr/0060-check-update-manual-prompt.md`（新 ADR 不是冻结改动）。
2. **零新增依赖、零新增诊断 code、零新增 D 编号**（ADR-0060 若需 D 编号由主会话汇流时落，执行者不开）。
3. **签名与自动下载安装不做**：`ADR-0030` §3.1 红线——未签名产物不得开启自动更新执行通道；§9 站长拍板签名暂不办理。本批 S2 只做 §3.2「手动更新」的只读提示半边，不下载、不执行、不碰 `electron-builder` 配置、不生成证书。
4. **部署平台自动化不做**：产品红线「不提供云端账号、云存储、代部署」（`AGENTS.md` §1）；分发出口以 `docs/dev/hosting-exits.md` 指引为准，本批不加一行部署代码。
5. **端口规则**：按 ADR-0049 / D-188，`tests/ports.ts` 自动派生本树端口段（旧工作树已由主会话清理，名次以树内实载为准），不手配 43xx。
6. **包边界**：`packages/*` 预期零改动；`apps/desktop` 不引第三方依赖（D-150）。
7. `typical` 夹具字节不动（`fixtures:verify` 8 过 + 1 跳过背书）。
8. 每片 `pnpm check` 绿后提交，`feat(...)` / `test(...)` / `docs(...)` 风格，正文写改动面与证据；不 push、不 merge、不动 `main`。
9. **旧工作树清理由主会话完成，执行者不动其它任何树。**

## 1. S0 开工三步

1. `git merge main`（应快进）到本分支；
2. `pnpm check` 基线绿（数字以实跑为准，写进首笔提交正文）；
3. 确认 `tests/ports.ts` 派生段加载正常（`pnpm test:visual --list` 或等价探针）。

## 2. S1 窄屏降抽屉（12-A §3-1 在案偏差销项）

1. **触发断点**：视口宽 `<1200px` 时，搭建器三栏（结构栏 240 / 画布 auto / 检查器 320）中的**结构栏与检查器降为抽屉**，画布常驻占满；`≥1200px` 维持三栏并排不变。
2. **实现口径**：断点判定放搭建器布局层（`PageEditorView` 一侧，`window.matchMedia('(max-width: 1199px)')` 或等价容器查询），**不改 ui-kit 任何组件的断点 prop 与既有断点策略**；抽屉壳复用取材器同款 Drawer 基元（B1 既有，不新增 ui-kit 组件）；`≥1200px` 的行为、DOM 结构与既有基线逐字节不动。
3. **交互**：窄屏下结构栏/检查器各有常驻入口按钮（复用既有图标风格），打开为抽屉、Esc/遮罩关闭；键盘可达（e2e 键盘走查一条：窄屏视口下 Tab 到入口 → Enter 开抽屉 → 聚焦落入抽屉 → Esc 还原焦点，沿 S3-R1 双 rAF 模式）。
4. **测试**：单测钉「窄屏/宽屏两态的布局结构与入口在场」（SSR 单测渲染本体，断言类名/结构）；e2e 一条（390 或 1120 视口下开抽屉、选模块、关闭）；视觉基线 **`builder-1120x900.png` 有意变更**（1120 视口落进 <1200 区间）——`--update-snapshots` 只跑本用例，**连跑两轮全绿为准**（12-B 手记 §2-1 规则）；其余 `builder-*` 基线必须零 diff，出现意外 diff 停下写手记。
5. **偏差登记**：若实测 1120 视口下三栏并排体验远优于抽屉（与 12-A 手记「并排仍可用」判断冲突），允许把触发点收窄为 `<1120px`，但必须在手记写明实测依据与两张基线的处置，不许静默改。

## 3. S2 检查更新·手动提示形态（ADR-0060 契约先行）

1. **先落 `docs/adr/0060-check-update-manual-prompt.md`**（accepted）：`ADR-0030` §3.2「手动更新」的只读提示半边定稿——
   - 更新清单：用户可配置的 HTTPS（本地测试可为 http）JSON URL，形状 `{ "latest": "x.y.z", "notes"?: string, "url"?: string }`；默认未配置 = 不检查、入口隐藏。
   - 行为：壳「检查更新」动作（设置页挂入口）→ 取清单 → 与 `app.getVersion()` 语义化版本比较 → 有新版给「新版本 <v> 可用」提示 + 「打开下载页」动作（`url` 存在时 `shell.openExternal`；缺失时只提示版本号）；清单缺失/损坏/超时 → 安静失败给「检查失败」行内提示，不拼句子（错误形态查表）。
   - **不下载安装包、不校验签名、不自动执行**——理由引 `ADR-0030` §3.1（未签名产物禁自动更新执行通道）；本 ADR 与 §3.1 不冲突，是 §3.2 形态的落地。
   - 浏览器模式（无壳桥 `window.psbDesktop`）不渲染入口。
2. **壳侧**：`apps/desktop` 新增 `checkUpdate` 桥方法（preload + main，纯 Node fetch，零依赖）；版本比较自写（语义化三段，无依赖）。
3. **界面**：设置页新增「检查更新」行（未配置 URL 时隐藏或置灰+说明，取其一写进 ADR）；`messages.ts` 中英双份。
4. **测试**：壳侧单测（版本比较 5 组、清单损坏退化、未配置短路）；`test:desktop` 新增 1 条——本地静态服务喂清单，断言提示内容与版本号；Studio 界面单测（有桥/无桥两态入口在场性）。

## 4. S3 `skill-commands.md` §9 断言脚本补齐（Round 51 查出的脱节销项）

1. `docs/specs/skill-commands.md` §9 声称的七组断言，逐组在 `scripts/check-skill-commands.mjs` 实装（该文件当前不存在；先读 §9 原文，断言对着 §2.1 命令表 / §5 参数与退出码 / §7 提交表逐条写，**脚本读规格文件与实现源，不硬编码结论**）。
2. 挂进 `pnpm docs:check`：作为第 10 条规则并入 `check-agent-docs.mjs` 的运行链（或等价方式，执行者定）；`docs:README` / 索引说明同步。此后 `docs:check` 规则计数为 **10**，所有门禁记录从本批起写 10 条。
3. 脚本本身配单测或最小自检（坏样本喂进去要红），放 `tests/unit/`。
4. 若 §9 原文与实现已漂移（脚本实装后发现规格声称的断言对不上现实）：**停下写手记**，不许改 `skill-commands.md`（frozen），也不许改实现迁就脚本——交主会话裁定。

## 5. S4 英文界面 i18n 缺口补齐

1. 全界面扫 `messages.ts` 双语键集不对称与英文渲染残留（已知一处：页面列表表头英文态未翻译；以实扫为准，不止一处）。
2. 补齐中英两份；若工程里没有「中英键集相等」的静态断言，补一条单测（键集 diff 为空），防再漂。
3. 视觉基线预期零变化（现有基线均为中文态）；若任何基线出现 diff，停下写手记——英文态不在基线口径内，不该被本片影响。

## 6. S5 收口

1. 五门禁全绿：`pnpm check` / `pnpm docs:check`（**10 规则**）/ `pnpm test:e2e` / `pnpm test:visual`（S1 有意基线变更连跑两轮）/ `pnpm fixtures:verify`；`pnpm test:desktop` 单独跑（不在 check 链）。
2. 报告 `docs/records/2026-10-29-w13-report.md`：逐片提交号、门禁数字（实跑）、ADR-0060 验收节对账、§9 脚本七组断言逐组结果、偏差与待拍板项。
3. 手记 `docs/records/2026-10-29-w13-工作树手记.md`（AGENTS.md §8 硬规则）：边界阻断、待拍板。
4. `docs/ROADMAP.md` §2 一段「Wave 13 收官批已完成待汇流」；ARCHITECTURE §13 不写（主会话汇流时补 Round 55）。

## 7. 改动面白名单（超出即先记手记）

`apps/studio`（搭建器布局与抽屉、设置页、messages.ts、types/client）；`apps/desktop`（checkUpdate 桥、desktop e2e）；`scripts/check-skill-commands.mjs`（新增）；`scripts/check-agent-docs.mjs`（仅第 10 规则挂接）；根 `package.json`（如 docs:check 链需调整）；`tests/**`（单测、e2e、visual 基线仅 `builder-1120x900.png`）；`docs/adr/0060-*`（新增）、`docs/records/2026-10-29-w13-*`、`docs/ROADMAP.md` §2。**其余一律不动。**

## 8. 已知坑（前批实测，直接沿用）

- vite dev 陈旧转换竞态会「误通过」视觉基线：改进基线的视觉面后，`--update-snapshots` 只跑有意用例，**连跑两轮全绿才算数**（12-B 手记 §2-1）。
- 壳可见 ≠ 服务端已开项目：e2e 写请求前先轮询 `/api/state` 就绪（12-B 手记 §2-2），建页用同地址幂等写法。
- e2e 全量顺序耦合，不依赖夹具固定页（前序用例会删「关于」页）。
- Windows 长内联命令会被截断：长内容先落临时文件再执行。
- 抽屉/弹层关闭后的焦点还原要双 rAF（S3-R1 模式，`PageEditorView.focusModuleRef` 有先例）。
- `matchMedia` 在 jsdom 不存在：SSR/单测层不要直接调，布局判定收进组件effect并允许注入。
