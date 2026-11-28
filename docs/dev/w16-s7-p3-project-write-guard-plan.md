---
title: W16 S7 P3 项目文档保存防护实施计划
summary: 在既有产品写锁内为 POST /api/save 的 kind=project 分支增加项目版本门——v1 项目的设置、导航、地址、其他字段与空补丁一律拒写并返回既有 precondition/invalid-state；不改 schema、不升版、不加诊断码、不动锁与原子写，配真实 HTTP 红绿回归与保护面复核
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/specs/project-layout.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-page-version-guard-master-acceptance.md
  - docs/dev/w16-s7-p3-page-version-guard-plan.md
  - docs/dev/w16-s7-p3-compatibility-inventory-handoff.md
  - apps/studio/src/server/state.ts
  - packages/project-io/src/project-file.ts
  - packages/project-io/src/lock.ts
---

# W16 S7 P3 项目文档保存防护实施计划

## 0. 本计划的位置与边界

本文件承接 `w16-s7-p3-page-version-guard-master-acceptance.md` §4 指定的下一片：**只收口矩阵 G01 中 `POST /api/save` 的 `kind=project` 写面**。政策锚点是 `ADR-0078` D-227 与 `data-model.md` §11.3 第 5 条：v1 项目维持只读，打开、预览、检查不得写回，升级必须由用户显式确认。

工作树 `E:/project/code/Photography/w16-s7-p3-project-write-guard`，分支 `feat/w16-s7-p3-project-write-guard`，基线 HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。开工实测继承 **1,116 项未提交交付 = 119 modified + 997 untracked**，完整文件视图 **1,890 文件**，与仓外 `worktree-bootstrap-verification.json` 一致（`mismatches: []`、`sourceUnchanged: true`）。

硬边界：

- **只封 `kind=project`**。work / page / collection 三类补丁仍按现状可写；G01 其余写入口（页面生命周期、作品/合集增删、导入）不在本轮。
- 不把新门放在所有 save 请求之前；不改 `save()` 的锁用途选择与 `withWriteLock` 语义。
- 不改 schema、不新增诊断 code、不改 UI、不改迁移/混合版本读取/修复策略、不做隐式升版。
- 不提交、不合并、不推送、不建分支；不调用子代理、不新开对话；不创建开发协作 `.lock` / keeper / heartbeat（产品级项目锁照常生效）。
- 不下载字体、不执行原始导出脚本、不消耗生成额度；不跑桌面 / 视觉 / 性能 / 打包门禁。

## 1. 目标与非目标

### 1.1 目标

1. v1 项目的 `kind=project` 保存——`site`、`navigation`、`settings`、`addresses`、其他顶层字段与空补丁 `{}`——**全部拒写**。
2. 版本判断在**既有产品写锁内**、从当前 `project.json` 读盘；不依赖 `open` 缓存，也不依赖 `save()` 锁外那次只为选择锁用途的读取。
3. 拒绝复用既有失败形状：`precondition / invalid-state`，`path: project.json`；读取失败、版本过高与锁冲突沿既有语义返回，不跳过门继续写。
4. 拒绝**零副作用**：不写 `project.json`、不写导航镜像、不触发 `onFilesWritten`、不增长 `revision`；`project.json`、受影响页面原始字节与正文、`schemaVersion` 全部不变。
5. 真实 v2 项目的合法设置保存与导航整表替换继续可用；导航镜像同步、槽位冲突、schema 失败零写入的既有行为全部保留。
6. 确定性红测先在旧实现上失败并保留日志，实现后转绿；再跑定向套件与三道收尾门禁。
7. 复核 693 个保护文件、registry `quarantined` 0/0/0、package/lockfile 摘要、TypeScript 6.0.3、HEAD 与 1,116 项继承交付。

### 1.2 非目标

- 不宣布「整个项目只读完成」；G01 仍有页面生命周期、作品/合集、导入等写面。
- 不修 G09（混合版本读取不对称）、不裁决 Q08（修复策略）、不定兼容窗口与退场条件。
- 不为 v2 项目新增任何能力；不做跨文件事务；不隐式升级或修复数据。
- 不覆盖 UI 在 v1 项目中的禁用态/提示文案：本轮只保证服务端拒写，界面仍可能展示可编辑表单并在保存时收到失败信封（与 G02 切片同一取舍）。

## 2. 已核实的现状与根因

### 2.1 调用链

| 位置 | 事实（本轮开工读盘） |
| --- | --- |
| `apps/studio/src/server/routes.ts:565` | `/api/save` 校验 `kind ∈ {page,work,collection,project}`、`id: string`、`patch: object` 后调 `service.save` |
| `apps/studio/src/server/state.ts:425-451` | `save()` 锁外 `readProjectDocument` 只用于选锁用途（v2 → `block-project`），随后 `withWriteLock` 内调 `applyPatch` |
| `apps/studio/src/server/state.ts:599-609` | `applyPatch` 按 `kind` 分派；`project` → `applyProjectPatch` |
| `apps/studio/src/server/state.ts:611-665` | `applyProjectPatch`：锁内 `readProjectDocument` → 导航槽位查重 → 按当前版本选 `ProjectSchema` / `ProjectV2Schema` → `writeProject` / `writeProjectV2` → 导航镜像 → `recordSaved` |
| `packages/project-io/src/project-file.ts:100-144` | `readProjectDocument` 返回 `kind: 'v1' | 'v2'`；`schemaVersion > 2` 返回 `ok:false` + `project.schema_too_new`；读不出 / 非法 JSON **抛错** |
| `packages/project-io/src/lock.ts:261-295` | `resolveWritePermission` 的 `purpose='project'` 只拦 `schemaVersion > 2`；v1 在锁层是「可写」的 |
| `apps/studio/src/server/state.ts:1120-1170` | `syncNavigationMirror` 重写受影响页面的 `inNavigation` 一行，正文与其它键原样 |

### 2.2 根因

`applyProjectPatch` 按「当前文档是什么版本」选择 writer，而**没有任何一处把 v1 当作拒写条件**：v1 项目被 `ProjectSchema` 校验后照常 `writeProject` 写回。导航补丁还会在同一把锁内回写页面镜像。这与 D-227 的「v1 维持只读」直接冲突，是 G01 的实现偏差，不是待裁决口径。

### 2.3 先例与失败形状

- 页面保存版本门（G02，已验收）：`state.ts:728-746` 在锁内读项目，`!ok || kind !== 'v2'` → `preconditionFailure('invalid-state', relativePath)`；读抛错 → `ioFailure`。
- 用户组合保存 `compositions.ts` 同款：锁内 `readProjectDocument`，非 v2 → `precondition/invalid-state`。
- 版本过高：`save()` 锁外读返回 `ok:false` 后，`resolveWritePermission` 判 `blockedBy: 'version'` → `failureForPermission` → `precondition/invalid-state`（`skill-cli/src/lock.ts:44-66`），进入锁前就返回。
- 非法 JSON：`save()` 锁外读抛错 → 路由层 `internal / stage=http`（`apps/studio/src/server/index.ts:95`），页面守卫切片已实测同一形状。

## 3. 架构取舍

### 3.1 门放在 `applyProjectPatch` 的第一个判断，而不是 `save()` 入口

`applyProjectPatch` 只在 `kind=project` 时被调用，且执行在 `withWriteLock` 回调内。放在这里同时满足三件事：只影响项目文档写面、判定与写入同锁、天然先于导航槽位校验/schema/写盘/镜像/通知。若放到 `save()` 顶部会误伤 work/page/collection 的后续切片。

### 3.2 锁内读盘为唯一版本依据

`save()` 锁外那次读只决定锁用途，可能被外部编辑改盘；`open` 缓存同理。门必须在锁内重新读 `project.json`（现有 `applyProjectPatch` 第一行已经是这个读），保证「判定所用版本」与「写入发生时刻」一致。外部显式升级 v2 后，同一补丁重试应当成功——这条用独立用例固定。

### 3.3 复用既有失败形状，不新增诊断码

`precondition / invalid-state` + `path: project.json` 已是本服务「该写路径在当前项目状态下不可用」的既有表达（导航槽位冲突、页面文件缺失、组合保存、迁移计划失效都用它）。诊断表、schema、锁与原子写实现一律不动。

### 3.4 守卫后删除不可达的 v1 写分支

门通过后 `current.value.kind` 已收窄为 `v2`。保留 `ProjectSchema` / `writeProject` 的三元分支会留下一条**类型上不可达但语义上仍存在**的 v1 写路径，后续维护者容易误读为「v1 还能写」。因此同文件内把分支收成 `ProjectV2Schema.safeParse` + `writeProjectV2`，并移除不再使用的 `ProjectSchema`、`writeProject` 导入。这不改变任何可达行为（门之前 v1 已返回），属于必要的同文件清理。

### 3.5 测试拆两层：共享 v1 夹具做拒绝回归，独立 v2 夹具承接原行为意图

`save.test.ts` 的共享 `typical` 夹具是全文件 v1 基线，**不升 v2**（会影响同文件其他场景）。原「v1 项目保存成功」的两组用例（设置、导航镜像、槽位冲突）承载的行为意图移到新文件的**隔离真实 v2 夹具**；`save.test.ts` 原地替换为 v1 拒写回归。新文件用独立服务器实例覆盖 revision 零增长、升级重试、读失败、锁冲突与恢复。

### 3.6 `build.test.ts` 的地址准备改走夹具直写

该用例的意图是「导入 → 发布（分配地址）→ 构建 → manifest.assets」。它此前借 `POST /api/save kind=project` 改地址，现在该入口对 v1 关闭。只改夹具准备：读 `project.json` → 合并地址 → 用 `project-io` 的 `writeProjectLocked`（同一 writer、同一产品锁）写回，不改构建实现、不删断言。

## 4. 逐文件职责

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `apps/studio/src/server/state.ts` | 改（唯一产品文件） | `applyProjectPatch`：`!current.ok` 分支保留；新增 `kind !== 'v2'` → `preconditionFailure('invalid-state', PROJECT_FILE_NAME)`；其后分支收成 `ProjectV2Schema` + `writeProjectV2`；移除 `ProjectSchema`、`writeProject` 导入 |
| `tests/unit/studio/server/save.test.ts` | 改 | 删除两组 v1 成功用例（设置、导航镜像/槽位）；新增「v1 项目拒绝保存项目文档」：`site` / `navigation` / `settings` / `addresses` / 空补丁五类，断言失败形状、`project.json` 与全部页面原始字节不变、`schemaVersion` 仍为 1 |
| `tests/unit/studio/server/project-write-guard.test.ts` | 新增 | 独立实例：v1 拒绝 + revision 零增长；v2 锁冲突 → 恢复 → 设置保存成功且无关页面不动；v2 导航增删镜像 + 槽位冲突/schema 失败零写入；外部升 v2 后同一补丁重试成功；坏 `project.json` 走既有 `internal/stage=http` 且不写、恢复后仍拒写 |
| `tests/unit/studio/server/build.test.ts` | 改（仅该场景夹具准备） | 地址分配不再经 `POST /api/save`，改为 `readProject` + `writeProjectLocked`；构建/assetFiles 断言原样 |
| `docs/dev/w16-s7-p3-project-write-guard-plan.md` | 新增 | 本文件 |
| `docs/dev/w16-s7-p3-project-write-guard-evidence.md` | 新增 | 红绿日志、命令/退出码/计数、首败、门禁与保护面复核、证据等级 |
| `docs/dev/w16-s7-p3-project-write-guard-handoff.md` | 新增 | 交接：边界、未关闭写入口、验收指引、未执行项 |
| `docs/records/2026-11-09-w16-s7-p3-project-write-guard-工作树手记.md` | 新增 | 基线、逐文件变化、阻断与待拍板（按 AGENTS §8 格式） |
| `docs/ROADMAP.md` | 最小同步 | §2 新增本片条目；§4.5 S7 条目改写「下一切片」句 |
| `docs/README.md` | 机械重生成 | 仅 `node scripts/check-agent-docs.mjs --write-index` |

只读：原盘点矩阵、旧证据、冻结规格、ADR、`packages/*`、UI、路由（除只读引用）、导入、内容生命周期、迁移、产品锁、原子写、根配置、依赖、性能脚本/阈值、保护资产与生产 registry。`helpers.ts` 预期不改（新文件自带夹具函数）。

## 5. 原子步骤

1. **S1 基线**：记录 `state.ts`、`save.test.ts`、`build.test.ts`、`helpers.ts`、`ROADMAP.md`、`README.md`、`package.json`、`pnpm-lock.yaml` 与两份矩阵的前像 SHA（仓外 `preimage-sha.json`）；复核 1,116 项继承与 693 保护文件聚合。
2. **S2 依赖**：`node_modules` 缺失。执行 `pnpm install --frozen-lockfile`（Node 24.11.1），记录退出码；复核 `package.json` 与 `pnpm-lock.yaml` 摘要不变、无新增依赖。
3. **S3 计划**：本文件，先自检（§11）再进入测试。
4. **S4 红测**：新增 `project-write-guard.test.ts`、改 `save.test.ts`、改 `build.test.ts` 夹具准备。**在未改产品代码的旧实现上**跑三个文件并留存日志。预期红：v1 项目设置/导航/地址/空补丁保存成功并写盘；v2 相关用例与 build 用例在旧实现上应通过（它们是行为保持与夹具调整的对照，不是红测）。
5. **S5 实现**：只改 `applyProjectPatch`（门 + 收分支 + 导入清理）。
6. **S6 转绿**：重跑三文件，保存红/绿两份日志，不覆盖失败记录。
7. **S7 定向套件**：`save` / `project-write-guard` / `page-version-guard` / `v2-page` / `block-save` / `build` / Studio migration。
8. **S8 收尾门禁**：`pnpm check`、`pnpm docs:check`、`git diff --check`。
9. **S9 保护面与继承复核**：693 文件聚合 `e63840ce…`、registry `quarantined` 0/0/0、`family.json` / lockfile / package 摘要、TypeScript 6.0.3、HEAD、1,116 项继承路径（预期差异只含本轮写域）。
10. **S10 文档**：evidence、handoff、工作树手记；ROADMAP 最小同步；`--write-index` 重生成索引后再跑 `docs:check`。

## 6. 测试矩阵

| # | 场景 | 夹具/输入 | 旧实现预期 | 新实现预期 |
| --- | --- | --- | --- | --- |
| R1 | v1 `site` 补丁 | 共享 typical v1；`patch:{site:{...author}}` | `ok:true`，写盘 | `precondition.invalid-state`、`path: project.json`；字节不变 |
| R2 | v1 `navigation` 补丁 | 同上；删一页 + 加一页 | `ok:true`，project 与镜像写盘 | 同上拒绝；project.json 与**全部四个页面**原始字节不变、正文不变、`schemaVersion=1` |
| R3 | v1 `settings` 补丁 | 同上 | `ok:true` | 同上拒绝，字节不变 |
| R4 | v1 `addresses` 补丁 | 同上 | `ok:true` | 同上拒绝，字节不变 |
| R5 | v1 空补丁 `{}` | 同上 | `ok:true` | 同上拒绝，字节不变 |
| R6 | 拒绝不增长 revision | 独立 v1 实例；先拒一次，再保存合法作品 | — | 保存作品返回 `revision: 1` |
| V1 | v2 设置保存成功 | 独立 v2 夹具（3 个 v2 页）；`patch:{settings:{params:{enabled:false}}}` | 成功 | 成功、`revision:1`、`schemaVersion:2`、三页字节不动 |
| V2 | v2 锁冲突 → 恢复 | 同一 v2 实例先预置他人 `.lock` 保存设置，再删锁重试 | — | 先 `locked` 且零写入（revision 未动），后同一补丁成功 `revision:1` |
| V3 | v2 导航增删 + 镜像 | 同一 v2 实例：导航加 P2/P3，再删 P2 | 成功 | 成功；两页 `inNavigation` 行翻转、正文与其它键原样；未涉及页字节不动 |
| V4 | v2 槽位冲突 | 导航两项同 `order` | `precondition/nav-slot-occupied` | 不变；project 与三页字节不动 |
| V5 | v2 schema 失败 | `settings.params.enabled` 给字符串 | `schema` + issues | 不变；字节不动 |
| U1 | 外部显式升 v2 后重试 | 独立 v1 实例：先拒 → 外部写 v2 项目与 v2 页 → 同一补丁重试 | 成功（旧实现本就成功） | 成功，证明锁内读盘而非 open 缓存 |
| F1 | 项目读取失败 | 打开 v1 后把 `project.json` 写成坏 JSON | `internal/stage=http`，不写盘 | 不变；恢复后重试仍拒写、字节不变 |
| B1 | 构建地址夹具 | `build.test.ts` 原场景 | 经 `POST /api/save` 准备 | 改 `readProject` + `writeProjectLocked` 直写；构建与 manifest.assets 断言原样 |

注：

- R1–R5 在共享 `typical` 服务器上执行，该服务器此前已被其他用例写过盘，因此**不在这里断言 revision**；revision 零增长由 R6 与 V2 的独立实例覆盖。
- v2 夹具必须把 `content/pages` 换成只含 v2 页的目录，避免 v1 页干扰镜像断言；`site.styleFamily` 用不存在的 `legacy` 引用即可（项目保存不解析族，`page-version-guard.test.ts` 已先例）。
- V3 的字节断言以「只换 `inNavigation:` 一行」为准；若 YAML 往返产生与产品无关的差异，退化为「frontmatter 除 `inNavigation` 外逐字段相等 + 正文逐字相等」，并在 evidence 中记录实际口径。
- 成功通知 `onFilesWritten` **不直接观测**：拒绝路径的证据是代码顺序（门在 `recordSaved` 之前返回）+ 可观测代理（字节与 revision）。evidence 中明确标注为「代码路径依据」。

## 7. 命令清单

```bash
PATH="/e/software/develop/envs/nodejs-24.11.1:$PATH" pnpm install --frozen-lockfile
pnpm exec vitest run tests/unit/studio/server/save.test.ts tests/unit/studio/server/project-write-guard.test.ts tests/unit/studio/server/build.test.ts
pnpm exec vitest run tests/unit/studio/server/page-version-guard.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/block-save.test.ts
pnpm exec vitest run tests/unit/project-io/migration.test.ts tests/unit/studio/server/migration.test.ts
pnpm check
pnpm docs:check
git diff --check
node scripts/check-agent-docs.mjs --write-index
```

红测与绿测各留一份日志到仓外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/`；失败记录不覆盖。

## 8. 仅建议的提交切片（本轮不提交）

1. `fix(studio): 项目文档保存锁内校验版本，v1 项目 kind=project 一律拒写`——`state.ts` + `save.test.ts` + `project-write-guard.test.ts` + `build.test.ts` 夹具准备。
2. `docs: W16 S7 P3 项目文档保存防护计划/证据/交接/手记`——四份新文档 + ROADMAP 最小同步 + 索引重生成。

## 9. 验收清单

- [ ] R1–R6、V1–V5、U1、F1、B1 全部通过；R1–R5 在旧实现上有明确失败记录。
- [ ] 拒绝形状为既有 `precondition/invalid-state`（`path: project.json`），无新诊断 code。
- [ ] 拒绝后 `project.json`、全部页面原始字节与正文、`schemaVersion` 不变；`revision` 不增长。
- [ ] v2 设置保存、导航镜像、槽位冲突、schema 失败行为与之前一致；构建/assetFiles 断言未被削弱。
- [ ] `pnpm check`、`pnpm docs:check`、`git diff --check` 退出码 0。
- [ ] 693 文件聚合仍为 `e63840ce…`；registry `quarantined` 0/0/0；`package.json` / `pnpm-lock.yaml` 摘要不变；TypeScript 6.0.3；HEAD 未变。
- [ ] 1,116 项继承交付完整；新增文件仅限本计划允许范围；两份矩阵 SHA 仍为验收值。
- [ ] 手记写清 G01 其余写入口、G09/Q08、兼容窗口仍未关闭。
- [ ] 不声称主对话验收通过；结论只限 G01 的项目文档保存子集。

## 10. 前像与精确回滚

前像在仓外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/preimage-sha.json`（开工实测）：

| 文件 | 字节 | SHA-256（前像） |
| --- | ---: | --- |
| `apps/studio/src/server/state.ts` | 46,184 | `a085767230b50f63edee0d3c3e92d86ae58cbda660bb6903661ddcf1d5e10352` |
| `tests/unit/studio/server/save.test.ts` | 23,648 | `ee206c1de156b19c90f165f8c6d4a2af1adb89ef0617915c25d493a867578c38` |
| `tests/unit/studio/server/build.test.ts` | 12,281 | `5dacfb600ead6eaeabb5820100dc46ce498edbbe9f5af89066a04b87f465f20e` |
| `tests/unit/studio/server/helpers.ts` | 11,851 | `c511d7c555545bc14cf6950bcc358975c9ece9b8c5504beddf0231d46fbb5522`（本轮不改） |
| `docs/ROADMAP.md` | 484,193 | `755add25c56810df456e1f9c5a31edf20889b8c13af10208907f9319a2f55ec1` |
| `docs/README.md` | 55,683 | `9300984f4b1ef4d9dd66c1dee5f60f7321d1a824f39ccc2a7f7309e4f801b32d` |
| `package.json` | 2,180 | `930155f13ca1494005640b182f0931e1ca20246e75032342d116f191a3ae481b` |
| `pnpm-lock.yaml` | 185,812 | `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad` |

回滚步骤：

1. 先核当前终态（§9 的 SHA 对照），确认只动了本计划 §4 列出的路径。
2. 用前像逐字节还原 `state.ts`、`save.test.ts`、`build.test.ts`、`ROADMAP.md`；删除新增的 `project-write-guard.test.ts`、三份 `docs/dev` 文档与一份手记；再 `node scripts/check-agent-docs.mjs --write-index` 让 `README.md` 回到不含新文档的状态，并与前像 SHA 核对。
3. 若以逆向补丁方式回滚，先 `git apply --reverse --check <patch>`，通过后才应用。
4. **禁止** `git reset` / `git clean` / `git checkout` / `git restore` / HEAD 整文件覆盖；回滚后复核其余 1,116 项继承交付 SHA 不变。

## 11. 自检

- [x] 「只封 `kind=project`」在代码层可验证：门只出现在 `applyProjectPatch`，`applyEntityPatch` / `applyCollectionPatch` 一行不改。
- [x] 门位于导航槽位校验、schema、`writeProjectV2`、`syncNavigationMirror`、`recordSaved` 之前；拒绝路径没有任何写调用。
- [x] 版本依据是锁内 `readProjectDocument`；`save()` 锁外读与 `open` 缓存都不参与判定。
- [x] 失败形状与页面守卫、组合保存一致；未新增 code、未新增文案。
- [x] 不可达 v1 写分支删除不改变可达行为；`ProjectSchema` / `writeProject` 导入同步清理，避免 lint 未使用报错。
- [x] 测试用真实 HTTP + 隔离临时项目；不 mock 版本门；不写保护面；不依赖真实 registry。
- [x] `build.test.ts` 只改夹具准备，构建实现与断言零改动。
- [x] 共享 `typical` 夹具不升 v2；v2 夹具独立建立，避免影响同文件其他场景。
- [x] 红测能区分新旧实现：R1–R5 在旧实现返回 `ok:true` 并写盘，新实现拒绝且字节不变。
- [x] 回滚材料齐全（前像 SHA + 逆向补丁检查），且不触碰继承交付。

## 12. 已知未覆盖

- G01 其余写入口：页面建/复制/删除/撤下、作品与合集增删、素材导入、页面地址/结构路由。
- G09 混合版本读取不对称；Q08 修复策略；Q01、Q03～Q08 兼容窗口与退场条件（发布阻断项）。
- v1 项目界面（设置页/导航页）的禁用态与提示文案；服务端拒写后界面如何呈现失败不在本轮。
- 锁内「读项目 → 判定 → 写盘」与外部直接改盘之间的极端竞态：沿用既有锁语义，不新增跨文件事务。
- E2E / 视觉 / 桌面 / 打包 / 性能：本轮不执行，如实标注。
