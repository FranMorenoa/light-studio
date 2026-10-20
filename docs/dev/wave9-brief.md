# Wave 9 任务书：阶段 2 深度三项（排除产物 / 用户模板 / 模块字段编辑）

> 阶段 2 收尾切片，单工作树。基线：本文件所在提交（`main`）。执行者只改工作树，不 push、不 merge、不改既有 ADR 的结论段。

## 1. 起点与目标

Wave 5 把发布链路、模板换版与模块编排做完，但留下三项明确的深度缺口（`ROADMAP.md` §2「未开始」行、`ADR-0027` §3 开放项 1/5）：

1. `--exclude` 目前只写进 `publish-record.json`，**不把实体从产物里摘除**；`ADR-0027` 判定这件事需要 compose 开排除通道。
2. `templates/` 的用户模板只能靠手输名字切换，Studio 不列其它用户模板，也没有创建/复制/打开目录的入口。
3. 页面模块只能上移/下移/删除，**不能编辑模块内部字段**（章节标题、取材来源、目录条目等）。

本切片把这三项做完，不碰桌面壳、签名、自动更新，不新增 e2e 条目。

## 2. 工作树

- 路径：`E:\project\code\Photography\studio-w9-depth`
- 分支：`feat/w9-depth`
- 基线：本文件所在 `main` 提交。

## 3. 切片

### S0 契约先行：`ADR-0031`

三项都触碰冻结契约或既有判断，先写 `docs/adr/0031-stage2-depth-closure.md`（`status: accepted`，可执行中细化，汇流时由主会话复核）：

- `--exclude` 的产物语义与悬空引用策略（见 S1）。
- `templates/` 在项目目录中的落位、归属与复制入口（见 S2）。
- 模块字段编辑的范围与校验边界（见 S3）。
- 记录本轮新增的 D 编号（从 **D-162** 起，接 `ARCHITECTURE.md` §2 的 D-161）。

只有 ADR 明确列出的冻结条目才能改。预计冻结文件改动仅限：

- `docs/specs/skill-commands.md` §5.4：`--exclude` 从「写进 blocking 留档」改为「实际排除 + 留档」，补首页拒绝与悬空目标拒绝。
- `docs/specs/build-output.md` §1 C3 / §10：`excluded[]` 的口径改为「实际未进入本次产物」。
- `docs/specs/project-layout.md` §2：补可选 `templates/` 树与归属行。

`docs/architecture/studio-http.md`（活文档，但冻结路径/载荷）在 S2 增补路由与清单字段；`packages.md`、`ROADMAP.md`、`ARCHITECTURE.md` 按 S4 收口。`data-model.md`、`template-contract.md`、`diagnostics.md`、`checks.md` 不改；不新增诊断 code。

### S1 `--exclude` 真正摘除产物

**实现口径（ADR-0031 固定）**

- `ComposeInput` 增可选 `exclude?: { pageIds: readonly string[]; workIds: readonly string[] }`（`core-schema`），由 `planLocale` 传入 compose。
- 页面：不进 HTML、`site-manifest.json`、导航；地址不输出；引用闭包按排除后的页面重算。
- 作品：不进任何 `follow` / `fixed` 来源的解析结果、目录计数与展示；只被它引用的素材不进 dist。`fixed` 来源里显式列出的被排除作品直接过滤，不报错。
- **首页不能排除**：`--exclude page:<homeId>` 以 `usage` / 退出码 2 拒绝（产物必须有首页）。
- **悬空目标拒绝**：任一未排除页面的 `catalog` 条目 `target.kind = page` 指向被排除页面时，发布以 `precondition` / 退出码 2 拒绝，错误信息列出引用页与条目；导航项直接移除，不算悬空。原因字符串由 ADR-0031 定，优先复用现有词表。
- `publish-record.json`：`excluded[]` 记录实际排除的 `{kind,id,code}`（显式用户排除 `code` 为空串）；`blocking[]` 保留 `decision: 'exclude'`。形状不变。
- `build` / `--preview` 不接排除参数；不改预览链路。
- 不实现 sitemap；旧地址页结转不在本片（`prevManifest` 现状不改）。

**验收**

- 在 `tests/fixtures/typical` 上：排除一件作品后，其 id 不出现在任何页面 HTML / manifest，只属于它的派生图不落盘；排除一个非首页页面后，对应 HTML 与 manifest 页面条目消失，导航项消失；排除首页与「其它页目录指向被排除页」各自退出 2。
- `publish-record.json` 的 `excluded[]` / `blocking[]` 与实跑一致。
- 单测覆盖 compose 输入过滤、闭包裁剪、导航/清单；CLI 集成测试覆盖退出码与记录。`pnpm check` 绿。

### S2 用户模板与 `templates/` 目录管理

**契约与包**

- `project-layout.md` 增可选目录：

  ```text
  templates/<templateId>/template.json   ← 用户模板；可选，进 Git，用户/工具写
  ```

  不要求 `init` 创建；第一次复制时创建。
- `packages/templates` 增 `listTemplates({ builtinTemplatesDir, userTemplatesDir })`：枚举内置与项目模板，逐目录 `loadTemplate` 校验；同 id 用户模板覆盖内置（`source: 'project'`），加载失败的跳过（CHK-10 负责报）；返回稳定排序的 `{ templateId, name, source, valid, error? }`。
- 不改变 `resolveTemplate` 的既有优先级；不新增依赖。

**Studio 服务**

- `GET /api/templates`：在现有形状上列出全部**有效**用户模板（`source: 'project'`），`current` 不变；无效模板仍跳过。
- 新路由 `POST /api/templates/duplicate`：`{ from: string, to: string }`，把**内置**模板整目录复制到 `<project>/templates/<to>`。
  - `to` 必须匹配 `[a-z0-9-]+`；不得含路径分隔符/`..`；目标已存在于项目 → `precondition`；允许同名覆盖内置（用户模板优先），响应里带 `shadowsBuiltin: true`。
  - 取项目 `.lock`；先写临时目录，`loadTemplate` 校验通过后再原子 rename；失败清理临时目录。
  - 拷贝不得跟随符号链接；源必须解析在内置模板根内。
  - 校验失败 → `precondition` + 顶层 `diagnostics`；不留下半成品。
- 更新 `studio-http.md` 的 `/api/templates` 行与新增路由行。

**UI**

- `TemplateSwapCard`：列出内置与项目模板，标 `内置/项目`；提供「复制为项目模板」（选源、填 id、覆盖内置时警告）与「打开模板目录」（有 `window.psbDesktop.revealInFolder` 时显示，浏览器模式隐藏）；复制成功后刷新清单，不自动换版；错误原样展示。
- 不做模板内容编辑、不上传 zip、不从任意目录导入。

**验收**

- 单测：清单合并/覆盖/无效跳过；复制成功、非法 id、目标已存在、覆盖内置、源不存在、路径穿越拒绝、失败不留临时目录。
- 服务端路由测试与组件测试；现有 e2e 不改条数（可在换版场景补一条用户模板断言，若成本高则只做单测并在报告写明）。
- `pnpm check` 绿。

### S3 页面模块字段编辑

**范围**

- 只编辑**已有模块**的字段；不新建/删除模块类型（保留 Wave 5 的上移/下移/删除）。
- `section` / `gallery`：`title`、`intro`（本地化，至少当前语言与 `en`）、`source`（`follow`：合集 + `includeDescendants`；`fixed`：作品多选，可增删与上下移动）。
- `catalog`：条目可增删与上下移动；每条编辑 `title`、`intro`、`imageAssetId`（可空，从素材库选）、`target`（page + 页面选择 / section + 本页章节序号 / missing）、`showCount`。`target.kind = section` 的序号由 UI 限制在本页章节范围内。
- 保存走现有 `POST /api/save` 的 page `body` 替换；`PageSchema` 校验失败时不写盘，回 `precondition` 与可定位的错误信息。不新增服务端字段白名单、不新增诊断 code。
- 页面编辑器保留现有模块编排；字段编辑不得改变模块顺序（除非用户显式上移/下移）。

**验收**

- 组件/模型单测：三种模块的读改写、本地化 intro、follow/fixed 切换、catalog 条目增删移动、非法 section 序号被 UI 拦住。
- 服务端保存测试：非法模块形状被拒且文件未改；合法保存后重新读取一致。
- 在现有页面编辑 e2e 场景（E2E-01 或既有页面场景）补一次「改字段 → 保存 → 重开仍在」的断言；**不新增 e2e 条目**（`testing.md` 冻结 10 条）。
- `pnpm check` 绿。

### S4 收尾

- `ADR-0031` 定稿（`status: accepted`），把 D-162 起的决策写进 `ARCHITECTURE.md` §2，并补 §13 **Round 35**。
- `ROADMAP.md` §2 / §4.4 / §5：三项加深标记完成；若汇流由主会话做，树内只写「待汇流」。
- 写 `docs/records/2026-10-20-w9-log.md`（逐片）与 `docs/records/2026-10-20-w9-report.md`（真实数字、未验证项、待拍板）。
- 重生成 `docs/README.md` 索引；`pnpm check`、`pnpm docs:check` 全绿；`pnpm test:e2e` 10 passed（端口 4319/4320 或现选空闲端口，4317 不碰）。
- 工作树保持干净；不 push、不 merge、不删工作树。

## 4. 硬规则

1. 只改工作树 `E:\project\code\Photography\studio-w9-depth`（分支 `feat/w9-depth`），不动 `main`、不 push、不 merge。
2. 冻结文件（`docs/specs/*` 的 `frozen`、既有 ADR 的结论段）只能在 `ADR-0031` 列出的条目上改；不得顺手重写正文。
3. 每片 `pnpm check` 绿再提交；提交信息英文关键字 + 中文摘要，正文列改动、验证、风险。
4. 不引新依赖；`core-schema` 保持零运行时依赖；`packages/*` 不得 import `apps/*`。
5. 不新增诊断 code；不新增 e2e 条目；不改 `test:desktop` / 桌面壳。
6. 4317 常被用户进程占用，不杀；e2e 用 4319/4320 或空闲端口；Playwright 的夹具准备放 `webServer` 命令链，不在 config 顶层删/复制。
7. `pnpm --filter` 会换 cwd，相对路径用 `INIT_CWD`；写操作先取 `.lock`，不自动解锁陈旧锁。
8. 真实数字只来自实跑；跑不出来写「未验证 + 原因」。Windows 句柄锁住输出时改产物目录或记录，不杀进程。

## 5. 待主会话复核的点

- `--exclude` 的悬空目录目标选择「拒绝」而不是「静默丢弃」，是否与产品预期一致。
- 用户模板复制只支持内置源、允许同名覆盖内置，是否够用。
- catalog 条目允许增删是否超出了「字段编辑」的边界。

这三条已写进 `ADR-0031` 草案，执行者不得自行改口径；如实现中发现必须变更，停下并在日志里记为「待拍板」。
