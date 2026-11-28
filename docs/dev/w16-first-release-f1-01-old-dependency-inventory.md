---
title: W16 F1-01 旧格式依赖清单
summary: 按桌面外壳、命令与服务、用户侧 Skill/帮助、包导出与打包四个消费面盘点 schemaVersion 1 的入口与调用关系，逐条给出文件行号、分类与处理时点；本批只读，不删除旧实现
status: living
updated: 2026-11-19
sources:
  - docs/dev/w16-first-release-f1-01-source-init-execution-prompt.md
  - docs/dev/w16-first-release-f1a-compat-retirement-brief.md
  - docs/dev/w16-first-release-f1b-new-site-brief.md
  - docs/adr/0081-w16-first-release-single-project-format.md
  - docs/adr/0082-w16-first-release-entry-and-compat-retirement.md
---

# W16 F1-01 旧格式依赖清单

## 1. 口径

- 「旧格式」= `schemaVersion: 1`；「现行」= `schemaVersion: 2`（ADR-0081 D-232）。
- 只读盘点。本批没有删除、改写或停用任何旧实现；唯一新增的读取面是 `init` 写 v2（见 §8）。
- 行号以 HEAD `ef29e08` 加本批未提交改动后的工作树为准。
- 分类只有三类，另设「历史材料」：
  1. **只服务旧版**：代码路径只在 v1 上成立，v2 进来会被版本门拒绝或根本没有分支。
  2. **仍供现行共用**：v2 的现行功能仍调用它；接替完成前拆掉会立刻伤到新版。
  3. **通用安全措施**：与版本无关的防护（锁、原子写、回滚、根目录识别）。
  4. **历史材料**：规格、ADR、旧证据，不参与运行。

## 2. 结论（六条）

1. **v2 已能读、能建、能检查**：`readProjectDocument`（`packages/project-io/src/project-file.ts:100`）是双版本读取入口；`init` 本批改为首写 v2；`check`、`build` 遇到 v2 走 block 分支（`packages/skill-cli/src/commands/check.ts:113`、`build.ts:65`）。
2. **v1 写已被上一阶段关闭**：`cliSourceWriteGate`（`packages/skill-cli/src/commands/content-shared.ts:123`）只放行 v2；v1 项目进入内容写命令会得到 `precondition invalid-state`。本批首败 A1b 就是这个组合的真实证据。
3. **但 v2 的内容写、关联、导出、发布仍压在 v1 实现上**：`content` 的建/删/回收站、`link`、`export`、`publish` 没有 block 分支，v2 先被 `versionGate`（`packages/skill-cli/src/project.ts:372`，`supported = SUPPORTED_SCHEMA_VERSION = 1`）以退出码 6 拒绝。这是 F1-B 的主工作量。
4. **模板换版路径当前不可达**：`/api/template` 先过 `templateWriteVersionGate`（只放 v2，`apps/studio/src/server/template.ts:71-85`），随后却用 v1 的 `readProject` / `writeProject`（`template.ts:217`、`234`）。v1 被前门拒绝，v2 被后门拒绝——按代码顺序两版都换不了。未实跑，静态可见。
5. **迁移整条链只服务旧格式**：`packages/project-io/src/migration*.ts`、Studio 的 `/api/migration/{plan,apply,inspect,recover}`（`apps/studio/src/server/routes.ts:502-561`）、`StudioMigration`（`state.ts:250` 起）与界面调用（`apps/studio/src/ui/data/client.ts:80-104`、`342-347`）。F1-A 第二段的删除候选；本批不删。
6. **保护面没有变化**：`apps/site-runtime/{design-exports,block-drafts,block-adapted,style-families}` 仍是 693 文件 / 6,678,906 字节 / 聚合 `e63840ce…`；`pnpm-lock.yaml` 仍是 `b0433ec6…`；`black-gold/family.json` 仍是 `cc5d0e81…`。

## 3. 消费面 A：桌面外壳

| 文件与行 | 调用者 / 场景 | 实际影响 | 分类 | 处理时点 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `apps/desktop/src/services.ts:98-110` | 命令行参数、选择目录、最近列表、拖入、启动恢复 | 只要求 `project.json` 可解析且 `schemaVersion` 是字符串或数字，不区分 v1/v2；真正校验在内核启动后 | 通用安全措施 | 保留 | 无 |
| `apps/desktop/src/main.ts:185`、`208`、`361`、`413`、`607` | 打开项目、选择、拖入、最近列表 | 对 v2 同样放行，不写项目文件 | 通用安全措施 | 保留 | `services.ts` 的根目录识别 |
| `apps/desktop/scripts/build-kernel.mjs` | `pnpm package` / `pnpm desktop` 的内核产物 | 把整个 `skill-cli` 打进 `apps/desktop/dist`，旧实现随包进入，但不额外引用旧格式 | 打包入口 | 保留；F1-A 退役旧实现后需重新打包并跑壳 e2e | `@psb/skill-cli` 构建产物 |

## 4. 消费面 B：命令与服务

### 4.1 skill-cli

| 文件与行 | 调用者 / 场景 | 实际影响 | 分类 | 处理时点 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `packages/project-io/src/project.ts:12` `SUPPORTED_SCHEMA_VERSION = 1` | `readProject`、`writeProject`、`versionGate`、锁默认值 | 旧写链的单一常量。本批没有改它的值 | 仍供现行共用 | F1-B 接替后统一改；本批禁止改 | 无 |
| `packages/project-io/src/project-file.ts:71` `readProject` | `link.ts:245`、`publish.ts`（经 `loadLayers`）、`state.ts:538` 语言数补读 | v1 专用读取；v2 返回 `schema-too-new` | 仍供现行共用（旧读） | F1-B 换成 `readProjectDocument` 或 block 读取 | `ProjectSchema` |
| `packages/project-io/src/project-file.ts:170` `writeProject` | `link.ts:276`、Studio `content.ts:1810`（v1 分支） | v1 专用写入；没有 v2 变体 | 仍供现行共用（旧写） | F1-B 删除 v1 写入前必须先有 v2 对应实现 | `ProjectSchema` |
| `packages/project-io/src/project-file.ts:100` `readProjectDocument` | Studio `state.ts:451,665,738,950`、`import.ts`、`content.ts:1798`、`block-source.ts:100` | 双版本读取；v2 的现行读取都靠它 | **仍被新版依赖** | 保留 | 无 |
| `packages/project-io/src/project-file.ts:178` `writeProjectV2` | `init.ts:291`、Studio `state.ts` 的 v2 写入 | v2 写入入口 | **仍被新版依赖** | 保留 | `ProjectV2Schema` |
| `packages/skill-cli/src/project.ts:372-382` `versionGate` | `content.ts:119,311,525,664,777`、`link.ts:49`、`export.ts:37`、`publish.ts:199`、`session.ts:82`（未带 purpose 时） | `supported = 1`；v2 与未来版本退 6 | 仍供现行共用（旧门） | F1-B 改为版本感知或只留只读分支 | `SUPPORTED_SCHEMA_VERSION` |
| `packages/skill-cli/src/project.ts:384-404` `loadLayers` | `link`、`publish`、`check` 的非 block 分支 | 先 `versionGate` 再 `readProject`；v2 无法通过 | 仍供现行共用（旧读） | F1-B 接替 | `readProject` |
| `packages/skill-cli/src/project.ts:124-136` `loadContent` | `content list/show` 等 | 只读 v1 项目文件；没有 block 分支 | 只服务旧版 | F1-B 接替或退役 | v1 目录布局 |
| `packages/skill-cli/src/block-source.ts:31-45` `isBlockProject` / `loadBlockSource` | `check`、`build`、`content trash`、Studio | 识别 v2 并走 `readProjectDocument`；**新版入口** | **仍被新版依赖** | 保留并扩展 | `readProjectDocument` |
| `packages/skill-cli/src/commands/content.ts:119,311,664,777` | 内容列表、作品/组照/合集建删、导入回收等 | 入口先 `versionGate`；v2 退 6。v1 随后被 `cliSourceWriteGate` 以 `invalid-state` 拒绝 | 只服务旧版 | F1-B 为各写命令加 block 分支 | `versionGate` |
| `packages/skill-cli/src/commands/content.ts:512-525` | `content trash` | 先判 `isBlockProject`（v2 走 block 检查），再回落到 v1 门 | 混合（v2 已接一半） | F1-B 补齐 | `isBlockProject` |
| `packages/skill-cli/src/commands/content-shared.ts:123-136` `cliSourceWriteGate` | 内容写命令、Studio 页面写 | 只放 v2；v1 退 `precondition invalid-state` | **通用安全措施（向新版倾斜）** | 保留 | `readSchemaVersion` |
| `packages/skill-cli/src/commands/link.ts:49,245,276` | `psb link` | 全程 v1：`versionGate` → `readProject` → `writeProject`；没有 block 分支 | 只服务旧版 | F1-B 接替 | `readProject` / `writeProject` |
| `packages/skill-cli/src/commands/export.ts:37` | `psb export` | `versionGate` 后只处理 v1 | 只服务旧版 | F1-B 接替 | `versionGate` |
| `packages/skill-cli/src/commands/publish.ts:180` | `psb publish`（Studio 发布也调 `runPublish`） | 经 `loadLayers` 走 v1；v2 退 6 | 只服务旧版 | F1-B 接替；这是 v2 发布的主阻断 | `loadLayers` |
| `packages/skill-cli/src/commands/session.ts:80-98,157-178` | `psb session begin/end` | 带 `purpose: 'block-project'` 时按 v2 取锁与报版本；否则走 v1 门 | **仍被新版依赖** | 保留 | `resolveWritePermission` |
| `packages/skill-cli/src/commands/init.ts:596-730` | `psb init` | 本批改为首写 v2；旧 v1 只作为拒写输入 | 本批新增（见 §8） | — | `writeProjectV2`、`loadStyleFamily` |
| `packages/skill-cli/src/lock.ts:50` | 锁用途常量 | `purpose === 'project'` 仍以 `SUPPORTED_SCHEMA_VERSION` 为默认 | 仍供现行共用 | F1-B 随默认值一起收口 | `SUPPORTED_SCHEMA_VERSION` |

### 4.2 Studio 服务

| 文件与行 | 调用者 / 场景 | 实际影响 | 分类 | 处理时点 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| `apps/studio/src/server/state.ts:451,665,738,950` | 打开项目、补丁、保存、状态 | 用 `readProjectDocument` 双版本读取；v2 写入分支已存在 | **仍被新版依赖** | 保留 | `readProjectDocument` |
| `apps/studio/src/server/state.ts:537-563` `readDeclaredLocaleTotal` | 进度总数 | 先 `readProject`（v1），再补读 `readProjectDocument`（v2） | 混合（v1 优先） | F1-B 去掉 v1 优先分支 | `readProject` |
| `apps/studio/src/server/state.ts:732-744` `v2WriteGateFailure` + `:773,829,859` | 页面/内容写 | 只放 v2；v1 拒写 | **通用安全措施（向新版倾斜）** | 保留 | `readProjectDocument` |
| `apps/studio/src/server/state.ts:250-298` `StudioMigration` | 迁移计划、应用、检查、恢复 | 只服务 v1→v2 的迁移 | 只服务旧版 | F1-A 第二段删除 | `project-io` migration |
| `apps/studio/src/server/import.ts:363-381` | 导入 | 显式拒 v2（导入尚未裁决），v1 放行；本批不动 | 只服务旧版（暂由安全门保护） | Q03 裁决后重做 | `readProjectDocument` |
| `apps/studio/src/server/content.ts:1808-1815` `writeProjectDocument` | 页面/集合保存 | v1 走 `writeProject`，v2 走 `writeProjectV2` | 混合（两版并存） | F1-B 删除 v1 分支 | 两个写入函数 |
| `apps/studio/src/server/content.ts:938,1087,1204,1654` | 页面、集合、作品写回 | 通过上面的双版本分流写入 | 混合 | F1-B 收口 | `writeProjectDocument` |
| `apps/studio/src/server/template.ts:71-85,217,234` | `/api/template` 换版 | 前门只放 v2，后门只读/写 v1；两版都不可达（静态可见，未实跑） | 只服务旧版（且当前死路） | F1-B 接替 | `readProject` / `writeProject` |
| `apps/studio/src/server/template.ts:45-63` `listTemplates` | `/api/templates` | 基于内置模板目录，不读 `project.json` | 通用 | 保留 | 内置模板 |
| `apps/studio/src/server/publish.ts:59` `readLatestPublishRecord` | 发布记录展示 | 用 v1 `readProject`；v2 站点读不到记录（可能报 schema） | 只服务旧版 | F1-B 接替 | `readProject` |
| `apps/studio/src/server/routes.ts:502-561` | `/api/migration/*` 四个端点 | 只服务迁移 | 只服务旧版 | F1-A 第二段删除 | `StudioMigration` |
| `apps/studio/src/server/routes.ts:776-793` | `/api/template` | 落到 `template.ts` 的换版函数 | 只服务旧版 | F1-B | `swapTemplate` |
| `apps/studio/src/server/compositions.ts:88` | 组装读 | 以 `purpose: 'block-project'` 取锁，v2 路径 | **仍被新版依赖** | 保留 | `resolveWritePermission` |
| `apps/studio/src/ui/routes/SettingsPage.tsx:104-105` | 设置页 | v1 读 `preset`；v2 读 `styleFamily`；只做展示回退 | 混合（展示层） | F1-B 删 v1 回退 | 项目文档 |
| `apps/studio/src/ui/routes/ProjectOverviewPage.tsx:50` | 概览页 | 同上 | 混合（展示层） | F1-B | 项目文档 |
| `apps/studio/src/ui/features/templates/BlocksStyleCard.tsx:73` | 板块风格卡 | 同一处 `styleFamily?.id ?? preset` 回退 | 混合（展示层） | F1-B | 项目文档 |
| `apps/studio/src/ui/data/client.ts:80-104,342-347` | 迁移界面 | 调 `/api/migration/*` | 只服务旧版 | F1-A 第二段删除 | Studio HTTP |

## 5. 消费面 C：用户侧 Skill、帮助与 README

| 位置 | 现状 | 分类 | 处理时点 |
| --- | --- | --- | --- |
| `.agents/skills/**` 16 份说明书 + `_shared/version.json` | 全文检索 `preset` / `schemaVersion` / `styleFamily` 无命中；说明书写的是任务与红线，不描述项目 JSON 字段 | 与版本无关 | 不改；改它等于改产品行为（AGENTS §9） |
| `psb init --help` | 只打命令摘要，不逐项列 `--preset`；实测输出见证据文档 A9 | 与版本无关 | 不改 |
| `README.md:26-29` | 本批把「首发验收前要提供一条新建命令」换成 `pnpm install` + `pnpm psb init …`，并写明首写 `schemaVersion: 2`、独立 Git 历史、`content/`、`assets/`、`.agents/skills/` | 本批新增 | — |
| `docs/specs/skill-commands.md §5.1` | 冻结文本仍按 v1 + `--preset` 描述 | 历史材料（契约滞后） | 由 ADR-0081 D-232.4 明确覆盖；不在本批改冻结文件，留给 F1-05 统一换版 |
| `docs/specs/project-layout.md §8` | 同上，冻结文本仍描述 v1 骨架 | 历史材料（契约滞后） | 同上 |

## 6. 消费面 D：包导出与打包

| 位置 | 现状 | 分类 | 处理时点 |
| --- | --- | --- | --- |
| `packages/project-io/src/index.ts` | 同时导出 `readProject` / `writeProject`（v1）、`readProjectDocument` / `writeProjectV2`（双版本）、`migration*` | 混合导出面 | F1-A 第二段删除 v1/migration 导出；本批不动 |
| `packages/skill-cli/package.json` | `bin.psb` 指向 `dist/cli.mjs`；没有第二套旧格式入口 | 通用 | 保留 |
| `apps/desktop/scripts/build-kernel.mjs` | 打包 `skill-cli` 时连旧实现一起带走 | 打包入口 | F1-A 退役后重打包 |
| `packages/skill-cli/src/skills.generated.ts` | 由 `.agents/skills` 生成的 16 份文本；与项目格式无关 | 通用 | 保留 |
| `scripts/psb.mjs` | 本批新增的源码启动器；esbuild 打包后运行 `skill-cli`，不接触项目格式 | 本批新增 | — |

## 7. 分类汇总

### 7.1 只服务旧版（本批保留，F1-B / F1-A 处理）

- `content` 的建/删/回收站入口（`content.ts:119,311,664,777`）
- `link.ts:49,245,276`
- `export.ts:37`
- `publish.ts:180`（经 `loadLayers`）
- `loadContent`（`project.ts:124`）
- Studio `template.ts` 换版链（`71-85,218,234`）
- Studio `publish.ts:59` 发布记录读取
- Studio `import.ts:371-381` 的 v2 拒绝门（Q03 未裁决）
- Studio 迁移链：`state.ts:250-298`、`routes.ts:502-561`、`client.ts:80-104,342-347`、`packages/project-io/src/migration*.ts`

### 7.2 仍供现行共用（接替前不能拆）

- `SUPPORTED_SCHEMA_VERSION`（`project.ts:12`）
- `readProject` / `writeProject`（`project-file.ts:71,170`）
- `versionGate` / `loadLayers`（`project.ts:372,384`）
- `readDeclaredLocaleTotal` 的 v1 优先分支（`state.ts:537`）- `template.ts` 的 v1 读写（同 7.1，当前死路，但代码仍被路由引用）

### 7.3 通用安全措施（保留）

- `isProjectRootDir`（`services.ts:98`）与桌面打开路径（`main.ts:185,208,361,413,607`）
- `cliSourceWriteGate`（`content-shared.ts:123`）
- `v2WriteGateFailure`（`state.ts:732`）
- `session` 的 `purpose` 与锁矩阵（`session.ts:80-98,157-178`、`lock.ts`）
- Studio `readProjectDocument` 双版本读取（`state.ts:451` 等）

### 7.4 历史材料

- `docs/specs/skill-commands.md §5.1`、`docs/specs/project-layout.md §8` 的 v1 描述（冻结，ADR-0081 D-232.4 已覆盖）
- 旧版发布证据与迁移记录（不在本批覆盖）

## 8. 本批改了什么（不计入旧依赖）

1. `packages/skill-cli/src/commands/init.ts`：首次写入 `ProjectV2Schema`。
   - 新增 `INIT_SCHEMA_VERSION = 2`、`gateInitVersion`（`:596-620`）：`>2` 退 6；`===1` 退 2 `precondition invalid-state`。
   - `resolveInitialStyleFamily`（`:628-670`）：从 `deps.productionStyleFamilyRoots` 用真实 `loadStyleFamily` 读取；优先 approved，没有 approved 时退回全部合法族；必须恰好一个，否则 env 4。
   - `readStoredProject`（`:680-714`）：区分 missing / legacy / invalid / v2；既有 v2 重跑用原 `styleFamily` 构造目标，参数不同也保持 noop，不覆盖。
   - `buildProject`（`:716-735`）：直接产出 `{ schemaVersion: 2, site: { styleFamily, … }, settings, navigation, addresses }`，不写 `preset`。
   - 删除 `versionGate` 调用；**没有改** `SUPPORTED_SCHEMA_VERSION`，也没有先写 v1 再迁移。
2. `packages/skill-cli/src/args.ts:94,707-720`：只记录 `presetExplicit`，继续接受 `--preset` 以免打断既有调用；init 提示该参数已被忽略。
3. `scripts/psb.mjs`（新增）：esbuild 打包 `skill-cli` 后执行；`sharp` 用 `createRequire(packages/media)` 解析并以 `file://` 外部化。
4. 根 `package.json` 新增 `"psb": "node scripts/psb.mjs"`；`README.md` 与 `AGENTS.md §6` 增加同一条命令。
5. 测试：`main.test.ts` 的 init 组改为受控 approved 族，并新增 v1 / v3 / 坏 JSON / 无族 / 多族 / 既有 v2 重跑六个用例；`init-gitignore`、`init-skills`、`perf/measure` 注入同一个受控族；`lock-matrix` 的非空目录用例在族解析之前返回，无需注入。

## 9. F1-B 交接

按依赖顺序：

1. **内容写**：给 `content` 的建/删/回收站与 `link` 加 block 分支，或把 `versionGate` 改成「只读 v1、写只 v2」。先做这个，否则 v2 站点只能用 `check`/`build`。
2. **发布**：`publish` 改走 `runBlockBuild` 或等价的 v2 装配；Studio 发布与 CLI `publish` 共用这一处。
3. **导出**：确认 `export` 对 v2 的语义（读 `dist` 还是读项目），再接。
4. **Studio 展示**：`publish.ts:59` 的发布记录改 `readProjectDocument`；`readDeclaredLocaleTotal` 去掉 v1 优先。
5. **模板换版**：先决定 v2 换版写什么（`site.styleFamily` 还是只换构建期选择），再把 `template.ts` 的后半段从 `readProject`/`writeProject` 换掉。
6. **迁移删除**：F1-A 第二段统一删 `migration*`、Studio 路由与界面；删除前保留只读旧证据。

## 10. 待查（未在本批验证）

- Studio 换版「两版都不通」是静态推断，未用真实项目跑 `/api/template`。
- `publish` 在 v2 上的具体失败形态（退出 6 的信封字段与文案）未实跑；只确认了 `loadLayers` 的版本门。
- `import` 的 v2 拒绝是否会在界面上给出可理解的提示，未验证。
- 桌面壳打开 v2 项目只验证了代码路径，没有启动 EXE（本批明确不做）。
