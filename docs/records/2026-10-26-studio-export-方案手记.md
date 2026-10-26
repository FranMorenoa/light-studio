# Studio「导出 zip」按钮方案手记（ADR-0050 待开）

- 登记：波次 3 S5（任务书 §3-S5：涉及新 HTTP 路由 → 只写方案，交主会话开 ADR；ADR 落地并同步进本树之前不实现）。
- 日期：2026-10-26。
- 需求来源：`docs/records/2026-10-20-gap-review.md` §2.4 出口矩阵第 1 条——zip 是最普适的保底出口，`psb export` 已在 skill-cli 落地，但站长在 Studio 界面里拿不到它（要开终端、进项目目录敲命令）；界面上应有一个「导出 zip」按钮把这条出口拉到零门槛。

## 1. 现状事实（方案出发点）

- zip 生成能力已存在且零依赖：`packages/skill-cli/src/zip.ts`（`createZip` / `ZipEntryInput`，手写 ZIP：仅存储/deflate 子集、CRC-32 查表、UTF-8 名字标志，无 ZIP64/加密），命令面 `packages/skill-cli/src/commands/export.ts` 的 `runExport`（不构建、不取锁、不写项目内容文件；`dist/` 缺失 → `precondition: dist-missing`；`--out` 已存在 → `usage`）。契约登记：`docs/specs/skill-commands.md` §2.1（:70）/ §2.3（:105）/ §7（:408）。
- Studio 侧无任何 zip 能力：`apps/studio/src/server/` 按域拆文件（content / publish / preview / media / import / static / tasks / state / template / watch / auth），路由表在 `routes.ts`，HTTP 契约冻结于 `docs/architecture/studio-http.md`（§5 末行：「新增路由必须先改本文，再写实现」）。
- 包边界红线：`packages/*` 不得 import `apps/*`；**apps → packages 方向合法**（apps/studio 已依赖 @psb/skill-cli 的 `withWriteLock`，见 `server/import.ts`）。

## 2. 建议路由形态（对齐 studio-http.md §3 四栏表）

| 方法 | 路径 | 请求 | 成功载荷 |
| --- | --- | --- | --- |
| POST | `/api/export` | `{ confirm: false, out?: string }` 或空对象 | 同步小产物直接回信封 `{ ok: true, value: { out, files, bytes } }`；或走任务流 `{ taskId }`（与 build/publish 同款，完成事件 `export.done`） |

- **推荐同步直回**：zip 只读打包 `dist/`（典型站点 <100MB，本机磁盘 IO），不引入任务进度语义；`dist/` 缺失回 `precondition / dist-missing`（与 skill-cli 同 reason，文案可共用）。若主会话预期大站（几百 MB 原图全进 zip）需要进度条，再选任务流形态（SSE 事件形状同 build，复用既有 tasks 基建）。
- 导出文件落点：**默认项目内 `exports/`（gitignored）或系统「下载」目录由壳代管**——写项目目录要过 `.lock`？skill-cli 的 export 明确「不取锁」（zip 是产物不是项目文件）；Studio 侧建议同口径不取锁，但写盘位置要避开 `dist/.staging` 等工作目录（ADR 时定，倾向 `dist/../exports/<buildId>.zip` 或临时目录+浏览器下载流）。
- **浏览器下载流备选**：`GET /api/export` 直接回 `application/zip` 二进制流让浏览器走「另存为」——零落盘、最贴「用户手里的 zip 文件」产品语义；代价是信封错误（dist-missing）与二进制成功要靠 HTTP 状态区分（409/412 + 信封），与「业务失败 HTTP 200」的总信封纪律有张力，ADR 时二选一。

## 3. 复用 zip.ts 的包边界论证

- `@psb/skill-cli` 的 `exports` 目前只暴露 `.`（index）——`createZip` 是否进公开导出面要过 `docs/architecture/packages.md`（导出清单权威）。两个选项：
  - **A（推荐）**：apps/studio 直接 import `@psb/skill-cli` 并调用其导出的 `runExport`（把 CLI 信封适配成 HTTP 信封）——`runExport` 进 packages.md 的 skill-cli 公开导出面；边界方向合法（apps→packages），零代码搬家。
  - **B**：把 `zip.ts` 抽到更底层的共享包（如 `@psb/project-io` 或新 `@psb/zip`）——一次搬家两处引用，但引新包/改包结构超出「零新依赖」口径，除非主会话另有规划。
- 无论 A/B，`psb export` 与按钮**共用同一实现**是硬要求（两条出口产物必须逐字节同源，否则「命令行能开、按钮开不了」的漂移只是时间问题）。

## 4. UI 挂点

- 预览页（`#/preview`）发布面板的「下一步上线」说明卡上方，与「发布」并列一个「导出 zip」次级按钮（`data-psb="export-zip"`）；点击后：`dist-missing` → 行内提示「先构建」；成功 → 提示「已导出到 <路径>」（或浏览器下载完成）+「在文件夹中显示」走壳的 `revealInFolder`（越界拒绝语义已在壳里）。
- i18n：`messages.ts` 中英双份新增键（`preview.exportZip` 等）。

## 5. 需要谁拍板 / 影响面

- **需要谁拍板**：主会话（开 ADR-0050；站长过「同步直回 vs 任务流」「落盘 vs 浏览器下载流」两个体验点）。
- 影响面：冻结的 `studio-http.md`（新增路由行，ADR 授权后改）；`packages.md`（skill-cli 导出面或新共享包）；`apps/studio/src/server/`（新 export.ts 域文件 + routes.ts 一行）；e2e 一条（导出→解压→开站，参照本批 zip 实走）；i18n 双份文案。
- 本树（wave3）不实现；到收口 ADR 仍未批的话，本条列入报告「后续建议」。
