---
status: accepted
---

# ADR-0031：阶段 2 深度三项——排除产物、用户模板与模块字段编辑

- 状态：已接受（D-162～D-165；树内实现按 `docs/dev/wave9-brief.md` 执行，汇流时由主会话复核）
- 日期：2026-10-20
- 决策者：Wave 9 单树智能体（`feat/w9-depth`）
- 关联：`docs/adr/0027-wave5-publish.md` §3（三项缺口的来源，D-139 明确「本轮只留档、不摘除」）、`docs/dev/wave9-brief.md`（任务书）、`docs/specs/skill-commands.md` §5.4、`docs/specs/build-output.md` §1 / §10、`docs/specs/project-layout.md` §2、`docs/specs/data-model.md` §6.3、`docs/architecture/studio-http.md` §3

## 1. 背景

Wave 5 收口了发布、换版与模块编排，但留下三处「界面能点、语义没走完」的深度缺口（`ADR-0027` §3 开放项 1/5、`ROADMAP.md` §2）：

1. `psb publish --exclude` 只把实体写进 `publish-record.json` 的留档（D-139），产物里仍然渲染被排除页面/作品，也没有引用闭包的裁剪通道。
2. 项目 `templates/` 的用户模板只能靠手输名字切换；Studio 的 `GET /api/templates` 只列内置与当前模板，没有「复制内置为项目模板」「打开模板目录」入口。
3. 页面模块只能上移/下移/删除（D-142），不能编辑模块内部字段：章节/画廊的标题、取材来源，目录条目的字段与增删移动。

三项都触碰冻结契约或既有判断。本 ADR 先固定语义与边界；树内实现只按第 3 节列出的最小条目改冻结正文，汇流时复核第 4 节的偏差与待拍板项。

## 2. 决定

### D-162 `--exclude` 真正摘除产物：compose 开排除通道，首页与悬空目录目标拒绝

`ComposeInput` 增可选 `exclude?: { pageIds: readonly string[]; workIds: readonly string[] }`（`core-schema`），由 `planLocale` 原样传入 `composeSite`；排除只在这一条通道发生，不靠调用方先删实体（删实体会让 `follow` / `fixed` 里的显式引用变成 `work.missing`，把用户决定误报成内容损坏）。

- **页面**：被排除页面不进 HTML、`site-manifest.json` 的 `pages[]` 与导航，地址不输出，多语言 `hreflang` 与旧地址页结转同样不输出；引用闭包按排除后的页面重算。
- **作品**：不进任何 `follow` / `fixed` 来源的解析结果、目录计数与展示，不生成详情页；只有它引用的素材不进 dist（C3 仍由引用闭包算出，不另算一套）。
- **`fixed` 来源**：显式列出的被排除作品**直接过滤**，不报 `work.missing`——排除是用户的显式决定，不是内容缺件。
- **首页不可排除**：`--exclude page:<首页 id>`（`Page.kind === 'home'`）以 `usage`、退出码 2 拒绝；产物必须有首页。
- **悬空目录目标拒绝**：任一**未排除**页面的 `catalog` 条目 `target.kind = 'page'` 指向被排除页面时，发布以 `precondition`、`reason: 'invalid-state'`、退出码 2 拒绝；顶层 `diagnostics[]` 复用既有 `page.catalog_target_missing`（params：`pageId` / `moduleIndex` / `entryIndex` / `entryTitle`）列出引用页与条目。不新增 `precondition` reason，不新增诊断 code。
- **导航**：指向被排除页面的导航项直接移除，不算悬空；其余导航项的顺序保持。
- **留档形状不变**：`publish-record.json` 仍是 §10 的七个字段。`blocking[]` 保留 `{code, pageId, target, decision:'exclude'}`，`excluded[]` 记录实际未进入产物的 `{kind, id, code}`（显式用户排除 `code` 为空串）。
- **作用面**：`build` / `--preview` 不接排除参数，预览链路不变；不实现 sitemap；`prevManifest` 的旧地址页结转不扩展，只按排除集合过滤已有结转项。

**理由**：排除必须发生在引用闭包之前，才能同时满足「页面消失、导航消失、目录计数重算、专属素材不进 dist」；把排除放在 compose 之外的「先删实体」会让合法输入变成缺件诊断，语义反了。悬空目录目标选「拒绝」而不是「静默丢弃」：目录项是用户写的可见跳转，目标被排除后静默留下一个死链，比拒绝发布更难发现。

### D-163 用户模板：`templates/<id>/` 为可选目录，清单合并与复制内置分离

- `project-layout.md` §2 增可选目录 `templates/<templateId>/template.json`：进 Git，用户/工具写；`init` 不创建，第一次复制内置模板时创建。与内置预设同 id 的用户模板**整目录覆盖**内置（沿用 D-024 / `resolveTemplate` 的既有优先级，不改）。
- `packages/templates` 增 `listTemplates({ builtinTemplatesDir, userTemplatesDir })`：枚举内置与项目模板，逐目录 `loadTemplate` 校验；同 id 用户模板覆盖内置（`source: 'project'`），加载失败的目录**跳过**（由 CHK-10 报）；返回按 `templateId` 稳定排序的 `{ templateId, name, source, valid, error? }`。返回项全部是有效模板，`valid` 目前恒为 `true`，保留字段给调用方区分「已校验」与「仅发现」。
- `GET /api/templates`：在现有形状上把**全部有效项目模板**并入清单（`source: 'project'`）；`current` 不变；无效模板仍跳过。
- 新路由 `POST /api/templates/duplicate`：`{ from, to }`，把**内置**模板整目录复制到 `<project>/templates/<to>`。
  - `to` 必须匹配 `[a-z0-9-]+`，不得含路径分隔符或 `..`；目标已存在于项目 → `precondition`；允许同 id 覆盖内置（用户模板优先），响应带 `shadowsBuiltin: true`。
  - 取项目 `.lock`；先写 `templates/` 下的临时目录，`loadTemplate` 校验通过后再原子 `rename` 到目标；失败清理临时目录，不留半成品。
  - 复制不跟随符号链接；源必须是内置模板根内的真实目录（`realpath` 复核）。校验失败 → `precondition` + 顶层 `diagnostics`。
  - 不从项目模板复制（避免「复制一份已有用户模板」变成第二套版本管理），不上传 zip，不从任意目录导入。

**理由**：模板是数据（D-024），放进项目 Git 才能随内容一起搬迁；清单与复制拆成两个动作，复制只做「内置 → 项目」这一条可验证的路径，避免把任意文件系统导入变成安全问题。

### D-164 模块字段编辑：只改已有模块，catalog 条目可增删移动，保存仍走 page body

- 只编辑**已有模块**的字段，不新建/删除模块**类型**；Wave 5 的上移/下移/删除保留。
- `section`：`title`、`intro`（本地化，至少当前语言与 `en`）、`source`（`follow`：合集 + `includeDescendants`；`fixed`：作品多选，可增删与上下移动）。
- `gallery`：`title`、`source`（同上）。**不编辑 `intro`**：冻结的 `data-model.md` §6.3 里 `gallery` 只有 `title` + `source`；任务书写的「`title`/`intro`/`source`」与数据模型冲突，以数据模型为准，偏差记入 §4。
- `catalog`：条目可增删与上下移动；每条编辑 `title`、`intro`、`imageAssetId`（可空，从素材库选）、`target`（`page` + 页面选择 / `section` + 本页章节序号 / `missing`）、`showCount`。`target.kind = 'section'` 的序号由 UI 限制在**本页**章节范围内；服务端仍只做 `PageSchema` 形状校验，不新增字段白名单或语义校验器。
- 保存走现有 `POST /api/save` 的 page 补丁通道：界面把改后的完整 `modules` 数组作为页面顶层字段提交（与 Wave 5 的模块编排同一条路径，`body` 正文键不参与），`PageSchema` 校验失败时不写盘，照既有服务端口径回 `schema` + `issues[]`（`path` 如 `modules.0.title`，界面逐条显示；任务书写的 `precondition` 与既有实现不一致，偏差记 §4-5）；不新增服务端字段白名单，不新增诊断 code。
- 字段编辑不得改变模块顺序，除非用户显式上移/下移；`intro` 保存时保留读盘时的其它语言键，与 D-132 同口径。

**理由**：字段编辑的落点必须是页面正文本身，另开一套「模块补丁」协议会与 `body` 形成两份权威；把 section 序号限制在 UI，是因为 `PageSchema` 只表达「整数」，跨页语义（本页第几个章节）属于编辑器上下文，不是磁盘契约。

### D-165 本轮边界与验证口径

- **不做**：新增诊断 code、新增 e2e 条目、桌面壳/签名/自动更新、模板内容编辑、模板 zip 导入、从任意目录导入、sitemap、`build`/`--preview` 的排除参数。
- **测试**：compose/闭包/导航/清单用单测；CLI 退出码与 `publish-record.json` 用集成测试；模板清单/复制用 `packages/templates` 单测 + Studio 路由测试 + 纯视图组件测试；模块字段编辑用模型/视图单测 + 服务端保存测试；页面编辑的既有 e2e 场景补一次「改字段 → 保存 → 重开仍在」断言，不增加条目数（`testing.md` 冻结 10 条）。
- **真实数字**：只来自实跑；跑不出来的项在 `docs/records/2026-10-20-w9-report.md` 写「未验证 + 原因」。Windows 句柄锁住产物时记录并改产物目录，不杀进程。

## 3. 冻结契约的最小改动（只允许这些）

1. `docs/specs/skill-commands.md` §5.4：`--exclude` 从「只留档」改为「实际排除 + 留档」；补首页拒绝、悬空目录目标拒绝与退出码；`updated` 改 `2026-10-20`。
2. `docs/specs/build-output.md` §1 C3：注明发布级 `--exclude` 先于引用闭包生效；§10 `excluded[]` 口径改为「实际未进入本次产物的实体」；`updated` 改 `2026-10-20`。
3. `docs/specs/project-layout.md` §2：补可选 `templates/<templateId>/template.json` 树与归属行；`updated` 改 `2026-10-20`。
4. `docs/architecture/studio-http.md`（活文档，S2）：`/api/templates` 行改为「全部有效项目模板」，新增 `/api/templates/duplicate` 行。
5. `docs/architecture/packages.md` §5.5：公开面补 `listTemplates` 一行（D-163 的包级出口）；其余包边界、依赖不变；`updated` 改 `2026-10-20`。

`data-model.md`、`template-contract.md`、`diagnostics.md`、`checks.md` 不改；不新增诊断 code。

## 4. 偏差与待主会话复核

1. **gallery 的 `intro`**：任务书 S3 写「`section` / `gallery`：`title`、`intro`…」，但冻结的 `data-model.md` §6.3 里 `gallery` 只有 `title` + `source`。本树按数据模型实现（gallery 不提供 `intro` 编辑），不改数据模型；若产品确实需要 gallery 简介，应另开 ADR 改 `data-model.md` 与 `PageSchema`。
2. **catalog 条目增删**：任务书写「只编辑已有模块」又允许「条目可增删」，条目增删会改变模块内部的条目数量。本树按任务书实现，视为「模块字段编辑」的合法边界；若产品认为应只改现有条目，需要收回删除/新增按钮。
3. **悬空目录目标选择「拒绝」**：与任务书一致，但会阻止一种「先排除页面、再逐个清理目录项」的工作流；备选是静默丢弃并留档。
4. **复制只支持内置源、允许同名覆盖内置**：与任务书一致；项目模板之间不能互拷，同名覆盖时旧用户模板会被整目录替换（原子 rename 前先备份？本树不做备份，按「目标已存在于项目则拒绝」只拦项目内已存在的非同名目标；同名覆盖内置不涉及旧项目目录）。汇流时确认这条是否够用。
5. **保存失败的 errorKind**：任务书 S3 与 D-164 草稿写 `precondition`，但既有 `applyEntityPatch` 对 `PageSchema` 失败一直回 `schema` + 顶层 `issues[]`（每条带 `path` / `expected` / `received` / `sourceFile`），`tests/unit/studio/server/save.test.ts` 早已锁定这一形状。本树不改错误分类：界面把 `issues` 逐条显示（`page-save-issues`），服务端测试锁定字段级定位（`modules.0.title`）且失败时文件字节不动。汇流时若要把口径统一成 `precondition`，需要同时改 `state.ts`、既有测试与 `studio-http.md`，不属于本树。
6. **模块数组的保存键**：任务书写「保存走现有 page body 替换」，实现沿用 Wave 5 的顶层 `modules` 字段（`buildPagePatch`），`body` 正文原样保留。两者都经过同一条 `POST /api/save`；`studio-http.md` §3 的 page 补丁本就是顶层字段替换，因此未新增协议，也不存在第二套模块补丁。

## 5. 验收（树内执行，S4 回填实测）

- `pnpm check` 每片绿：S0/S1 107 文件 1182 通过 + 1 跳过（S0 基线 1173），S2 108 文件 1197 通过 + 1 跳过，S3 108 文件 1219 通过 + 1 跳过；`pnpm docs:check` 8 条规则全绿；`pnpm test:e2e` 10 passed（10.5s，端口 4319/4320，4317 未触碰）。
- `--exclude`：typical 夹具上排除作品/非首页页面后，HTML、manifest、导航与专属派生图均消失；首页与悬空目录目标各退出 2；`publish-record.json` 七字段与实跑一致。证据：`tests/unit/compose/closure.test.ts`、`compose-site.test.ts`、`tests/unit/skill-cli/publish.test.ts`（详见 `docs/records/2026-10-20-w9-report.md` §2）。
- 用户模板：清单合并/覆盖/无效跳过；复制成功、非法 id、目标已存在、覆盖内置、源不存在、路径穿越拒绝、失败不留临时目录。证据：`tests/unit/templates/list.test.ts`、`tests/unit/studio/server/template.test.ts`、`tests/unit/studio/ui/template-card.test.tsx`。
- 模块字段：三种模块的读改写、本地化 intro、follow/fixed 切换、catalog 条目增删移动、非法 section 序号被 UI 拦住；非法模块形状保存被拒且文件未改。证据：`tests/unit/studio/ui/page-editor.test.tsx`（44 条）、`tests/unit/studio/server/save.test.ts`（15 条，含新增读回一致与字段级定位两条）；既有 e2e 场景补「改标题 → 保存 → 重开仍在」，e2e 仍 10 条。

## 6. 汇流复核（2026-10-20，主会话）

- **独立门禁**：`pnpm check` 108 文件 / 1221 通过 + 1 跳过（合并后在 `main` 13.55s）；`pnpm docs:check` 8 条；`pnpm test:e2e` 10 passed（11.4s，端口 4319/4320）；工作树干净。与 §5 的差异只有下面一条补修新增的 2 条单测。
- **补修**：§5 所称「非法 section 序号被 UI 拦住」在树内只做到告警，保存仍可提交失效目标。主会话补 `hasInvalidSectionTarget`，任一 catalog 的 section 目标越界或指向非章节时禁用保存按钮并显示重选原因；`page-editor.test.tsx` 增至 46 条。发布级语义校验仍不做，保持 D-164「服务端只做 PageSchema 形状校验」与 D-165「不新增诊断 code」。
- **回归与二次补修**：合并后首次 e2e 9 passed / 1 failed——「下移首个模块」把 section 从下标 1 换到 0，目录目标仍写 1，新拦截误挡了合法编排。`ea4730d` 在 `moveModule` / `removeModule` 时按位置重映射 section 目标（换位互换下标、删除后前移；指向被删章节的值仍保留为失效并要求重选），模型测试补 2 条。之后终验 `pnpm check` 108 文件 / 1223 通过 + 1 跳过、`docs:check` 8 条、`test:e2e` 10 passed（10.3s）。
- **§4 结论**：1. gallery 不提供 `intro`，以冻结的 `data-model.md` §6.3 为准；确有需要时另开 ADR。2. catalog 条目增删保留，属任务书允许的模块字段编辑边界。3. 悬空目录目标保留「拒绝」，比静默丢弃更早暴露死链。4. 复制保留「只从内置源、项目内同目标拒绝、同名只覆盖内置」；原措辞里「同名覆盖时旧用户模板会被整目录替换」不成立——项目内同目标已拒绝，不存在旧项目模板被替换。5. 保存失败保留 `schema` + `issues[]`，不改 `state.ts` / 既有测试 / `studio-http.md`。6. 模块数组保留页面顶层 `modules` 键，`body` 原样保留，仍只有一条 page 补丁通道。
- **合并与清理**：树内 6 提交以 `--no-ff` 并入 `main`（`e89e59a`，父 `bd11afb` / `15613df`），合并后补 `ea4730d`；工作树 `studio-w9-depth` 与分支 `feat/w9-depth` 已删除，无句柄锁残留。终验数字见 `docs/ARCHITECTURE.md` §13 Round 35 与 `docs/records/2026-10-20-w9-report.md` §10。
