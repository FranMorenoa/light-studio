# Wave 10 任务书：发布工程化与人工验收收口

> 阶段 3 第四切片，单工作树。基线：本文件所在提交（`main`）。执行者只改工作树，不 push、不 merge、不碰冻结契约。

## 1. 起点与目标

阶段 3 前三个切片已合入 `main`：

- Wave 6 薄壳 v0（`8fefaee`，`ADR-0028` / D-144～D-152）。
- Wave 7 打包与生产模式（`abca5c7`，`ADR-0029` / D-153～D-157）。
- Wave 8 安装器实跑、壳 e2e、托盘与通知（`e50e552`，D-158～D-161）。

Wave 8 留下两类发布工程缺口：

1. 产物目录固定为 `apps/desktop/release`；宿主锁住 `release/win-unpacked/resources/app.asar` 时，裸 `pnpm package` 会 EBUSY，只能手工改用 `release/pkg-2`。
2. 哈希、签名状态、安装/卸载结果散落在日志里，没有可重复生成的产物清单与验收单；真实 SmartScreen、托盘菜单与系统 toast 仍只有人工路径。

本片目标：

- 一次构建产出带提交锚点的版本化目录，不再覆盖上一次构建。
- 产物清单、大小、SHA-256、签名状态由脚本重复生成。
- 落一份可复用的发布验收单，并实跑本机可自动化的部分。
- 只做工程化，不实现签名、自动更新与发布渠道；`ADR-0030` 保持 draft。

## 2. 工作树

- 路径：`E:\project\code\Photography\studio-w10-release`
- 分支：`feat/w10-release`
- 基线：本文件所在 `main` 提交。

## 3. 切片

### S1 版本化打包输出

**口径**

- 构建输出到 `apps/desktop/release/<version>-<shortSha>/`：`version` 取 `apps/desktop/package.json`，`shortSha` 取当前 HEAD 前 7 位（例 `0.0.0-ec50255`）。允许 `PSB_RELEASE_ID` 覆盖，用于同一提交重跑。
- `pnpm package` 与 `pnpm --filter @psb/desktop package:dir` 都走新目录，不覆盖上一次构建。
- 保留 `pnpm package` 入口名；内部拆成几个脚本由执行者按长期可维护性决定。
- 打包完成打印输出目录，供 `PSB_SMOKE_DIR` 与清单脚本直接使用。
- 产物仍在 `apps/desktop/release` 下、被 gitignore；不提交二进制。

**实现约束**

- 不改 electron-builder 的 target、签名与安装器语义，只改输出目录与外壳脚本。
- 不新增依赖；脚本只用 Node 内置模块。
- 路径含中文或空格时正确引用：用 `spawn` 的数组参数，不经 shell。
- 若目标目录已被宿主锁住：记录真实错误，用 `PSB_RELEASE_ID` 重跑；不杀进程、不反复删目录。

**验收**

- 本机实跑一次 `pnpm package`，记录输出目录、耗时、产物文件名与大小；`release/win-unpacked` 不再被本次构建写坏。
- 在产物目录上跑 `PSB_SMOKE_DIR=<dir>/win-unpacked pnpm --filter @psb/desktop smoke:packaged`，结果 PASS。
- `pnpm check` 绿。

### S2 产物清单与校验

- 新增清单脚本，位置固定在 `apps/desktop/scripts/`（文件名由执行者定）。
- 输入：release 目录（默认取本次构建目录，或显式 `--dir`）。输出：
  - `<releaseDir>/manifest.json`；
  - stdout 打印 markdown 表格，供报告直接粘贴。
- 字段：`releaseId`、`version`、完整与短 commit、`builtAt`、platform/arch、每个产物的文件名/字节数/SHA-256/签名状态、Node/pnpm/electron-builder 版本。
- 期望产物至少三件：NSIS `摄影建站工具-<version>-x64.exe`、portable `摄影建站工具-<version>-x64-portable.exe`、`win-unpacked/摄影建站工具.exe`。缺任一 → 退出码 1 并列出缺项。
- 签名状态：Windows 用 `Get-AuthenticodeSignature` 读取；工具不可用或读取失败写 `unknown`。**只有实测为 `NotSigned` 或有效签名时才写对应值**，不得猜测。
- 清单只含产物事实，不含令牌、用户名等敏感信息；release 目录内文件不进 Git。
- 测试：用临时目录构造假产物，覆盖「三件齐全 / 缺一件退出 1 / 字节数与 SHA-256 正确 / 签名 unknown 不崩」。测试不依赖真实 400 MB 产物；纯函数导出后单测，或跑 CLI 集成测试。
- 清单是否自动挂进 `pnpm package` 由执行者定；若自动挂，清单失败必须让 `pnpm package` 也失败（缺产物就是构建失败）。把结论写进 `docs/dev/release.md`。

### S3 发布验收单与本机实跑

- 新增 `docs/dev/release-acceptance.md`（`status: living`，带 frontmatter 的 `title` / `summary` / `sources` / `status` / `updated`）：
  - **构建与产物**：命令、输出目录、三件产物、SHA-256、签名状态。
  - **安装**：静默安装命令、退出码、耗时、文件数/字节数、快捷方式、注册表；双击安装与 SmartScreen 标「人工」。
  - **运行**：安装目录内主程序加 `--smoke --project <typical 副本>`，断言 session 形状、`/api/health` 401/200、`/` 200；或等价的已安装产物冒烟。
  - **交互**：目录选择器、托盘右键菜单、关窗到托盘、构建完成 toast、单实例唤回；能自动化的写命令，不能的标「人工」并写步骤与预期。
  - **卸载**：卸载命令、退出码、耗时、安装目录/快捷方式/注册表清理、`%APPDATA%` 用户数据与项目目录保留情况。
  - 结果表分「自动化证据」与「人工待办」，**不许把人工项写成 PASS**。
- 在本机新产物上实跑：
  1. 打包后在 `win-unpacked` 上跑 `smoke:packaged`；
  2. 静默安装到 `%TEMP%\psb-release-<随机>`，`/S /D=...` 必须用 Node `spawnSync`（Git Bash 会改写 `/S`，Wave 8 已踩过）；
  3. 在安装目录上再跑一次 `PSB_SMOKE_DIR=<install dir> pnpm --filter @psb/desktop smoke:packaged`；
  4. 卸载 `Uninstall*.exe /S`，检查残留；
  5. 记录真实数字。
- 不在本片实现卸载器「删除用户数据」选项；只在验收单记录当前行为，待产品拍板。
- 真实 SmartScreen、托盘右键菜单、系统 toast 不能自动化时明确标「人工待办」，写清操作步骤与预期，不伪造成 PASS。

### S4 收尾

- 更新 `docs/dev/release.md`：版本化输出目录、清单脚本、验收单指针；不重写 changesets 流程、版本策略与首次公开发布的交付形态。
- 若新增根命令，同步 `AGENTS.md` §6（命令单点）；若只是内部脚本，不改命令表。
- `docs/ARCHITECTURE.md` §13 补 Round 36（任务/交付/门禁/偏差/未验证）；本片是操作工程化，不改冻结契约、不新增 D。若发现必须改契约，停下写手记并开 ADR。
- `docs/ROADMAP.md` §2 / §4.4 / §5 标记本轮；写 `docs/records/2026-10-20-w10-log.md` 与 `docs/records/2026-10-20-w10-report.md`，报告含真实产物哈希、安装/卸载数字、未验证项。
- `node scripts/check-agent-docs.mjs --write-index` 重生成 `docs/README.md`；`pnpm check`、`pnpm docs:check`、`pnpm test:e2e`（10 条，4319/4320）全绿。`pnpm test:desktop` 可选：本片不改壳运行时代码，若跑，记录 6 passed。
- 工作树保持干净；不 push、不 merge、不删工作树。

## 4. 硬规则

1. 只改工作树 `E:\project\code\Photography\studio-w10-release`（分支 `feat/w10-release`），不动 `main`、不 push、不 merge。
2. 冻结文件（`docs/specs/*` 的 `frozen`、既有 ADR 的结论段）不得就地改；要改先开 ADR。
3. 每片 `pnpm check` 绿再提交；提交信息英文关键字 + 中文摘要，正文列关键改动、验证与风险。
4. 不引新依赖；`core-schema` 保持零运行时依赖；`packages/*` 不得 import `apps/*`。
5. 不新增诊断 code、不新增 e2e 条目、不把桌面 e2e 放进 CI；不碰签名与自动更新。
6. 不杀用户进程；4317 不碰；e2e 用 4319/4320 或空闲端口；Playwright 的夹具准备放 `webServer` 命令链，不在 config 顶层删/复制。
7. 安装器命令必须用 Node `spawnSync`（避免 MSYS 改写 `/S`）；不做全局键鼠注入。
8. 真实数字只来自实跑；跑不出来写「未验证 + 原因」。人工项只能标「人工待办」，不能写成 PASS。
9. 产物、清单二进制与令牌不进 Git；`apps/desktop/release` 继续被 gitignore。

## 5. 已知坑

- 新工作树没有 `node_modules`：先 `pnpm install`；Electron 二进制缺失时用 `node apps/desktop/scripts/ensure-electron.mjs`（走 npmmirror）。
- `pnpm --filter` 会换 cwd：相对路径用 `INIT_CWD` 或 `import.meta.url`。
- 用 `spawn(..., { windowsHide: true })` 起 Electron 会让窗口永远不可见（Wave 8 实测）；自动化起窗不要加。
- `electron-builder` 的输出目录用 `--config.directories.output=<dir>` 覆盖，target 不变。
- `smoke-packaged.mjs` 读 `PSB_SMOKE_DIR`，只验证启动、鉴权与界面首页，不验证托盘/toast。
- Windows 句柄锁：目录删不掉时记录后留待重启，不反复重试。
- `pnpm package` 可能耗时数分钟且产物约 400 MB；报告里写真实耗时与字节数。
- e2e 的端口与夹具约定见 Wave 9 日志；不要复用 4317。

## 6. 待主会话复核的点

- 版本化目录命名 `<version>-<shortSha>` 是否够用；同一提交重跑是否接受 `PSB_RELEASE_ID`。
- 清单脚本是否自动挂进 `pnpm package`，以及缺产物是否阻断构建。
- 验收单里哪些项只能标「人工」；主会话只接受有证据的 PASS。
- 卸载器数据保留选项、签名与更新仍待产品拍板，本片不实现。

## 7. 交付

- 分支 `feat/w10-release`，至少 4 笔提交（S1～S4 各一）。
- 报告 `docs/records/2026-10-20-w10-report.md` 与日志。
- 汇总给主会话：提交列表、构建耗时、产物大小与哈希、安装/卸载数字、门禁数字、未验证项、待拍板事项。
