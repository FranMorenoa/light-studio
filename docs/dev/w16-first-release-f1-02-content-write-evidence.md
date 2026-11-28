---
title: W16 F1-02 源码命令接通 v2 内容创建：证据
summary: 记录首败复现、两项 v2 创建与读回的接管范围、隔离站真实链路、拒写矩阵、中途失败补偿、门禁计数与既存失败分列、封存材料与回滚方式
status: living
updated: 2026-11-19
sources:
  - docs/dev/w16-first-release-f1-02-content-write-execution-prompt.md
  - docs/adr/0083-w16-first-release-v2-content-create.md
  - docs/adr/0081-w16-first-release-single-project-format.md
  - docs/specs/skill-commands.md
---

# W16 F1-02 源码命令接通 v2 内容创建：证据

## 0. 交付结论

- **接替范围（仅四项）**：`content collection create`、`content work create`（single / series）、`content list`、`content show` 在严格合法 v2 项目上可用；写锁沿用既有 `block-project` 用途。
- **写入面**：`content/works/<id>.md` 与 `content/collections.json`；`project.json` 逐字节不变；不建页面、不迁移、不写 `dist/`、不写草稿。
- **未接替**：删除、撤下、取回、`link`、导入、Studio 写入、桌面新建、切站、预览导出、安装包与大规模旧代码清退。
- **未提交、未合并、未推送、未发布**；本批以补丁切片交付，工作区保持未提交，证据封存在工作树 `apps/site-runtime/review-assets/w16-f1-02-content-write/`。

## 1. 环境与开工基线

| 项 | 值 |
| --- | --- |
| 工作树 | `E:\project\code\Photography\w16-first-release-f1-02-content-write` |
| 分支 | `codex/w16-first-release-f1-02-content-write` |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| 开工状态条目 | 663（含 F1-01 继承改动；本轮只改 §3 列出的路径） |
| `pnpm-lock.yaml` | `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`（本批未变） |
| `package.json` | `b76fda7dd7ba5d398c0a2b71b5ed6e547b55224a5e89ed79d032fb93b99ad627`（本批未变） |
| 保护资产四棵树 | 693 文件、逐文件 SHA 清单在 `00-start/protected-trees.sha256.txt`（本批前后一致） |
| Node / pnpm | v24.11.1 / 12.14.0 |
| 基线 `pnpm check` | 1 failed / 3391 passed / 1 skipped（233 文件）；唯一失败是既有 `tests/unit/media/local-photo-manifest.test.ts`（期望 `dist/zh-CN/index.html`，该目录未构建） |
| 基线 skill-cli 定向 | 26 文件 307 通过 |
| 基线 `git diff --check` | 退出 0（`00-start/diff-check-baseline.txt`） |

开工快照：`00-start/` 下 7 份待改文件以 `.orig` 保存（4 个源码 + 3 个文档），哈希见 `00-start/files.sha256.txt`；`.ts` 与 `.md` 加 `.orig` 是为让仓库 ESLint / 文档门禁不把快照当活文件。

## 2. 首败复现（改代码前）

| 观察 | 命令 | 结果 | 证据 |
| --- | --- | --- | --- |
| 默认库无获准风格，init 在写入前停止 | `pnpm psb init --root <空目录> --name ...` | 退出 4，`approved=0 quarantined=1`，目标目录零文件 | `01-first-failure/default-init-refusal.log` |
| 受控风格（仅隔离 fixtures）可建 v2 站 | `PSB_PRODUCTION_STYLE_FAMILIES=<fixtures 风格目录> pnpm psb init ... --assets <fixtures 素材>` | 退出 0，`schemaVersion 2`、`rework-controlled@1.0.0`、17 份随站 Skill、3 个素材、1 次提交 | `01-first-failure/controlled-init.log` |
| 读命令也拒 v2 | `content list` / `content show` / `content collection create` | 全部退出 6，`found: 2, supported: 1`，盘面零变化 | `01-first-failure/first-fail-*.log`、`disk-after-first-failure.sha256.txt` |
| 启动器把 `--assets <id>` 改写成路径 | `content work create --assets <ULID>` | 退出 2 `usage`，`received` 是绝对路径 | `01-first-failure/first-fail-work-create.log` |

最后一条是源码启动器 `scripts/psb.mjs` 的自身缺陷：它对所有命令把 `--assets` 当路径改写。本轮只把该改写限定到 `init`（`--root` 仍恒为路径，全局值参数跳过），修复后同一请求走到版本门并如实返回 6（`first-fail-work-create.after-wrapper-fix.log`）。

## 3. 实现改动（逐文件）

| 文件 | 改动 |
| --- | --- |
| `packages/skill-cli/src/project.ts` | 新增 v2 读盘层：`readBlockProject`（严格 `project.json` 校验）、`readBlockPagesTolerant`、`loadBlockContentInternal` / `loadBlockContentTolerant` / `loadBlockContent(root, { includePages })`；返回 `BlockContentLayers`，不污染 v1 `ProjectLayers` |
| `packages/skill-cli/src/commands/content.ts` | `readGate` 允许 v2 读、>2 仍退出 6（`supported: 2`）；`writeGate` 对 v2 先严格校验项目再取锁，取锁用途 `block-project`；`buildContentList` 统一 v1/v2 目录卡；`collectV2ReferencedBy` 用 `collectBlockReferences` 映射 `referencedBy`；`runWorkCreate` / `runCollectionCreate` 追加合集失败时删除刚写作品文件再返回原失败；`runShow` 按 v2 分派引用收集 |
| `packages/skill-cli/src/commands/content-shared.ts` | 仅注释：说明两个 create 已在命令层定向放行合法 v2，`cliSourceWriteGate` 行为不变 |
| `scripts/psb.mjs` | `--assets` 仅对 `init` 作路径改写；修复 `content work create --assets <id>` 被误判 |
| `tests/unit/skill-cli/cli-source-write-guard.test.ts` | 按新行为更新：未来版本 `supported` 分支、合法 v2 的两个 create 断言成功其余仍 6、precheck 与三相连续 |
| `tests/unit/skill-cli/cli-source-write-algorithm.test.ts` | v2 list 走专用读取层，`loaderCallsFor` 期望 0 |
| `tests/unit/skill-cli/content-v2-commands.test.ts` | 新增 8 例：全链路、只读零写入、`--no-commit`、无效引用、坏合集、未知版本、非项目根、他人锁 |
| `tests/unit/skill-cli/content-v2-rollback.test.ts` | 新增 2 例：作品文件写失败、合集写失败后的补偿，断言零孤儿 / 零提交 / 工作区干净 |

未改：`SUPPORTED_SCHEMA_VERSION`、`versionGate`、`resolveWritePermission` 默认用途、`packages/project-io` 公共 API、数据格式、诊断 code、冻结规格原文、依赖与 TypeScript 版本。

## 4. 同一站点真实链路（隔离站）

站点在 `%TEMP%\w16-f1-02\20261119-f1-02\site-chain`，由真实 `pnpm psb` 命令创建与写入；受控风格来自 `fixtures/style-families/rework-controlled/`，素材来自 `fixtures/assets/`（3 张最小 PNG，SHA 与 `fixtures/manifest.sha256.txt` 逐项一致）。这些夹具只验证「已有素材之后的建作品」，不冒充生产素材或导入功能。

| 步骤 | 命令 | 退出码 | 关键结果 | 证据 |
| --- | --- | --- | --- | --- |
| 默认拒写 | `pnpm psb init`（无受控环境变量） | 4 | 零文件 | `05-real-chain/00-init-default-refusal.log` |
| 受控建站 | `PSB_PRODUCTION_STYLE_FAMILIES=<fixtures> pnpm psb init ...` | 0 | v2、3 素材、提交 `71bcd07` | `05-real-chain/01-init-controlled.log` |
| 建根合集 | `content collection create --root ...` | 0 | `01M7SZZZ8F2AP497K5J9PQN9WG`，提交 `fd6a06b` | `02-collection-create-root.*` |
| 建子合集 | 同上 `--parent C1` | 0 | `01M7T000KB84QB042Q0DE4CNJH`，`parentId=C1`，提交 `410aeec` | `03-collection-create-child.*` |
| 建单图 | `content work create --collection C1 --assets <A1>` | 0 | `01M7T001XWFYY66AWAJCS1CJ9B`，提交 `3278f74` | `04-work-create-single.*` |
| 建组照 | 同上 `--assets <A2>,<A3>` | 0 | `01M7T00379RXGG3Q92WSYQQF7K`，成员顺序 `[A2, A3]`，提交 `5b392b1` | `05-work-create-series.*` |
| 只读零写入 | `content list` / `show` / `check` | 0 | 27 项文件快照前后逐行相同 | `06-readonly-before/after.sha256.txt` |
| 目录卡 | `content list --root ...` | 0 | 4 条：两作品 `ownership=[C1]`、C1 根、C2 `parentId=C1`，`brokenCount=0` | `07-list.*` |
| 读回单图 | `content show --type work --id W1` | 0 | `kind: single`、素材 A1、`referencedBy: []` | `08-show-work.*` |
| 读回组照 | `content show --type work --id W2` | 0 | `kind: series`、成员顺序 `[A2, A3]`、`coverAssetId: null` | `09-show-series.*` |
| 读回合集 | `content show --type collection --id C1` | 0 | `workIds=[W1, W2]`、`parentId: null` | `10-show-collection.*` |
| 检查 | `check --root ...` | 0 | 14 条规则全 pass、0 诊断、`readOnly: true` | `11-check.*` |

站点 Git 历史 5 次提交（1 基线 + 4 写入），提交消息为 `psb content collection create: <id>` / `psb content work create: <id>`；`project.json` 在所有写入前后字节不变（单元测试与真实链路双重断言）。

**`--no-commit`**：在副本上连续执行合集与作品创建，均退出 0 且 `value` 无 `commit` 字段；提交数保持 5；`git status` 显示 ` M content/collections.json` 与 `?? content/works/<id>.md`（`12/13-nocommit-*`）。

## 5. 拒写矩阵（均零文件变化、零提交、无锁残留）

| 输入 | 命令 | 退出码 / errorKind | 证据 |
| --- | --- | --- | --- |
| 合法 v1 项目 | 两个 create | 2 `precondition` `invalid-state` `path: project.json` | `14/15-reject-v1-*` |
| `schemaVersion: 3` | collection create | 6 `version`，`found: 3, supported: 2` | `16-reject-unknown-version.*` |
| 坏 `project.json` | work create | 4 `env` `io-error` | `17-reject-bad-json.*` |
| 他人 process 锁 | collection create | 3 `locked`，锁记录 `pid: 999001` 原样 | `18-reject-foreign-lock.*` |
| 非项目根 | work create | 2 `precondition` `not-a-project` | `19-reject-not-a-project.*` |
| 不存在的合集 / 素材 / 父合集 | 对应 create | 2 `precondition` `not-found` | `20/21/22-reject-ghost-*` |

## 6. 跨文件中途失败

在另一份站点副本上把 `content/collections.json` 设为只读，再执行 `content work create --collection C1`：作品文件先写入、追加合集时命中 `permission-denied`，命令退出 4；补偿删除刚写作品文件，`collections.json` 字节不变、作品数仍 2、提交数仍 5、无 `.lock` 残留（`23-midwrite.*`）。单元层另有两条 mock 失败用例，分别覆盖「作品文件写失败」与「合集写失败」，均断言零孤儿文件、零提交、工作区干净（`content-v2-rollback.test.ts`）。

## 7. 门禁与计数

| 命令 | 退出码 | 计数 | 日志 |
| --- | --- | --- | --- |
| `pnpm exec vitest run tests/unit/skill-cli` | 0 | 28 文件 317 通过（基线 26 / 307，+2 文件 / +10 例） | `04-gates/after-impl-skill-cli-green.log` |
| `pnpm check` | 1 | 1 failed / 3401 passed / 1 skipped（235 文件）；基线 1 failed / 3391 passed / 1 skipped（233 文件） | `04-gates/after-impl-pnpm-check-attempt3.log` |
| `pnpm docs:check` | 0 | 10/10 规则通过 | `04-gates/after-impl-docs-check-attempt2.log` |
| `git diff --check` | 0 | 无空白错误 | 本轮命令输出 |

**既存失败（与基线相同，非本轮新增）**：`tests/unit/media/local-photo-manifest.test.ts` > 「构建产物存在且三页面角色可寻址」——期望 `dist/zh-CN/index.html` 等构建产物存在，当前工作区未构建 `dist/`。基线日志与本轮日志的失败签名一致。

**本轮新增失败**：无。新增 10 例全部通过；`pnpm check` 的失败数保持 1，测试总数与基线精确对齐（+10 例、+2 文件）。

**继承缺口与索引重建**：开工时 `docs/README.md` 索引落后于已继承文档（缺 ADR-0061～0082 与若干 dev 文档，共 +228 行），文档门禁规则 4 无法在旧索引上通过；本轮用生成器 `node scripts/check-agent-docs.mjs --write-index` 重建（收录 395 篇），并加入 ADR-0083 与本文档条目。这是继承缺口，不是本轮新增失败。

过程中曾出现 3 次本轮自身红灯，均已修复并留档：① guard/algorithm 断言未随新行为更新（`after-impl-skill-cli-attempt1/2.log`，7 failed）；② 新测试 ULID 长度与字符集错误（`I` 不在 ULID 字母表）；③ 新合集 `referencedBy` 断言指向了错误的合集对象。第三次修复后定向与全量均回绿。

## 8. 未验证事项

- `content work create` 的作品文字（标题、说明）仍为占位，不含用户文案；正式内容文案不在本批。
- 组照封面策略、成员增删、作品编辑未接通。
- 导入链路未接通：素材夹具为来源明确的最小 PNG，只证明「已有素材后建作品」，不证明导入。
- Windows 只读位模拟的是写失败补偿，不等于断电/崩溃级事务恢复；跨机与真实进程崩溃未测。
- Studio、桌面壳、切站、预览导出与安装包未在本批实跑。

## 9. 封存材料与回滚

- 证据根：`apps/site-runtime/review-assets/w16-f1-02-content-write/`（未跟踪，留在工作树）。含 `00-start/`、`01-first-failure/`、`04-gates/`、`05-real-chain/`、`fixtures/`、`06-patches/` 与 `manifest.json`。
- 开工前文件：`00-start/files/**`（7 份 `.orig`，SHA 见 `files.sha256.txt`）。
- 补丁：`06-patches/01-code.patch`、`02-tests.patch`、`03-docs.patch`；由独立 staging 仓的 start/final 两次提交生成，只含本轮增量，不夹带 F1-01 继承改动。
- 回滚：在临时副本按 `03 → 02 → 01` 逆序 `git apply -R`，逐文件 SHA 与开工快照比对；正向应用后与当前工作区比对。全程不使用 `git reset` / `git checkout` / `git restore` 覆盖用户文件；用户站点的 v2 文件与已写入内容不回滚。
