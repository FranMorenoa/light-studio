# W16 S7 P3 · 页面生命周期只读防护 · 实施计划

> 工作树 `w16-s7-p3-page-lifecycle-write-guard`，分支 `feat/w16-s7-p3-page-lifecycle-write-guard`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
> 依据：`ADR-0078` / D-227（v1 只读，已定不重开）、`data-model.md` §11.3-5/6、`studio-http.md` §3 五行路由契约、盘点矩阵 G01 的页面生命周期写面。
> 前序切片：page-version-guard（G02）、project-write-guard（G01 project）、work-collection-write-guard（G01 work/collection）、page-save-readonly-guard（G01 page 保存）均已主对话独立验收。

## 1. 目标与边界

**唯一产品目标**：关闭五个页面生命周期写入口在 v1 项目下的写盘路径——`POST /api/content/page`（建页面）、`POST /api/content/page/:id/duplicate`（复制页）、`POST /api/content/page/:id/structure`（父级/顺序）、`POST /api/content/page/:id/address`（地址）、`POST /api/content/page/:id/delete`（删入回收区）。v1 项目下合法请求一律 `precondition / invalid-state` 拒写且零副作用；v1 内既有 v2 页同样不能绕过。**不新增诊断 code**，不隐式升级或修复任何项目/页面。

**拒绝路径（各路实际落点）**：

| 路由 | 锁内入口 | 拒绝 path |
| --- | --- | --- |
| `POST /api/content/page` | `createPageInsideLock` | `project.json`（新建时尚未生成 id） |
| `…/:id/duplicate` | `duplicatePageInsideLock` | `content/pages/<id>.md` |
| `…/:id/structure` | `updatePageStructureInsideLock` | `content/pages/<id>.md` |
| `…/:id/address` | `updatePageAddressInsideLock` | `content/pages/<id>.md` |
| `…/:id/delete` | `deletePageInsideLock` | `content/pages/<id>.md` |

**边界**：
- 判定必须在**产品写锁内**按当前 `project.json`（锁内这次读盘），不依赖 open 缓存，也不依赖 `pageWriteOptions` 锁外那次只为选锁用途的读。
- 拒绝早于任何新文件/目录、页排序/导航/地址联动、回收区记录与 `onFilesWritten`。
- 路由层原有 token / body 形状 / id（ULID）/ confirm / kind 校验全部保留（都在锁外，先于门）。
- v1 进入锁内版本门后优先返回 invalid-state：不为保留 v1 业务错误而继续执行写入。
- 真实 v2 的既有业务拒绝优先级（首页/子页保护、重排/改父/循环、地址冲突、I-07 两向、detail-preset 唯一、地址自增上限）与成功行为逐字节保持。
- 作品/合集创建删除路由、`POST /api/save` 四类保存门、导入、registry、v2 合集创建适配、G09/Q08、兼容窗口均不代裁；局部门不上升为全部内容路由或全局 loader 的限制。

## 2. 现场结论（2026-11-10 实测）

- 目录/分支/HEAD 与交接一致；`git status --porcelain -uall -z` 与回执 `accepted-source-status.z` **逐字节相等**；1137 项 = 122 modified + 1015 untracked，1908 文件完整视图逐文件 SHA 全部一致（missing/sizeDiff/drift 全 0）。
- Node v24.11.1、TypeScript 6.0.3 复核一致；`pnpm install --frozen-lockfile` 前后 `package.json` / `pnpm-lock.yaml` SHA 不变（EXIT 0，无新增依赖）。
- 保护面：693 文件 / 6,678,906 B，聚合 SHA `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（路径字典序排序拼接逐文件 SHA-256 十六进制串再取 SHA-256）开工复算一致；`black-gold` 保持 `quarantined` / `unknown` / 0 blocks / 0 compositions / 0 fonts；两份矩阵 JSON SHA 与既定值一致（`02981946…` / `db49cb6f…`），只读。
- 前像备份：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-lifecycle-workspace/preimages/`（6 个可能写域文件 + SHA-256）。
- **缺口定位**（content.ts 复核与任务描述一致）：五路导出函数在 `ID_PATTERN` 校验后进 `withWriteLock`（`pageWriteOptions(root)` 在锁外读一次项目文档，只为 v2 时选 `purpose: 'block-project'`）；锁层 `resolveWritePermission` 对 `purpose='project'` 只拦 `schemaVersion > 2`，v1（=1）放行——五路锁内函数由此直达业务逻辑并写盘。`loadPageLayers` 锁内读 `readProjectDocument`：失败 → diagnostics 信封；v1 → `loadLayersTolerant`；v2 → `readPageDocuments`。
- **分层事实**：未来版本（schemaVersion>2）在锁层写权限判定被拦（`precondition/invalid-state` 无 path）；坏 `project.json` 在锁外 `pageWriteOptions` 的 `readProjectDocument` 即抛 `ProjectFileError` → 服务层 catch → `internal` / `stage:http` 信封（index.ts:91），零写入。两者都先于本轮门。

## 3. 产品改动（唯一文件：`apps/studio/src/server/content.ts`）

**改动**（约 25 行，含注释）：新增本文件局部版本门 `pageLifecycleWriteGate(root, rejectPath)`，语义对齐 state.ts 已验收的 `v2WriteGateFailure`（不导入、不改动它——红线：不从 state.ts 导入私有门）：

```ts
async function pageLifecycleWriteGate(root: string, rejectPath: string): Promise<StudioFailure | null> {
  let document;
  try {
    document = await readProjectDocument(root);   // 锁内这次读盘，判当前版本
  } catch (error) {
    return ioFailure(error);                      // 读抛错走既有 env 信封
  }
  if (!document.ok || document.value.kind !== 'v2') {
    return preconditionFailure('invalid-state', rejectPath);
  }
  return null;
}
```

五个 `*InsideLock` 函数**函数体第一行**调门（先于 `loadPageLayers` 与一切业务判定）：

```ts
const gate = await pageLifecycleWriteGate(root, rejectPath);
if (gate !== null) return gate;
```

- `createPageInsideLock`：`rejectPath = PROJECT_FILE_NAME`（未生成 id）。
- 其余四路：`rejectPath = ${PAGES_REL_PREFIX}/${rawId}.md`（rawId 已过路由层与 `ID_PATTERN`，路径安全）。
- `deletePageInsideLock` 的首页/子页守卫在门之后：v2 下守卫顺序逐字节不变；v1 下优先返回 invalid-state（切片指令允许）。

**不动**：`pageWriteOptions`（锁外选用途）、`loadPageLayers`（v1/v2 读写分派）、schema、事务顺序、回收区实现、`bumpPageOrders`/`writePageOrders`/`writeProjectDocument`、作品/合集全部路由、`state.ts` 与其余门。

**优先级效果**（v1 项目下）：
- 路由层 usage（token/body 形状/id 非 ULID/confirm 非 true/kind: home）→ 不变（先于锁）。
- **五路合法请求 → precondition/invalid-state + 对应 path（本轮新行为）**，先于 not-found、home-protected、has-children、invalid-parent、parent-cycle、duplicate-address、I-07、detail-preset-exists、地址自增上限等一切锁内业务判定。
- 坏 `project.json` → 既有 internal 信封（锁外 pageWriteOptions 抛出，门未跑到，零写入，按实际观察记录）。
- 未来版本 → 既有锁层拦截（`precondition/invalid-state` 无 path，零写入）。

**v2 项目下**：门只是多一次锁内读盘，通过后全部行为（含 v1 形状 legacy 页的既有分派）逐字节不变。

## 4. 测试改动

### 4.1 新增 `tests/unit/studio/server/page-lifecycle-write-guard.test.ts`

真实本地 HTTP（`startServerOnTypical`，typical 是 v1 夹具）+ 独立隔离实例，每个 describe 独立 beforeAll/afterAll：

1. **v1 拒写面（实例 `page-lifecycle-guard-v1`）**：五路各一发合法请求 → 全部 `precondition/invalid-state`（create path `project.json`，其余四路 path 目标页相对路径）；零副作用用**原始字节 + 路径集合**证明：`project.json`、四页、DW002、`collections.json` 字节不变，`content/pages` 清单不变，**`.trash` 与 `.txn` 目录不被创建**（夹具原本不存在）；盘面仍是 v1。v1 内写一个带 `layout` 的 v2 页文件后 duplicate/delete 仍拒（不能绕过），用完删除。路由层校验保留对照：confirm 非 true → usage、id 非 ULID → usage、structure 缺键 → usage、address 缺 locale → usage。
2. **同实例外部显式升 v2 → 五路由拒转成功（不用 open 缓存）**：清 pages 目录 + `writeProjectV2`（同 page-version-guard 升级先例）+ 两个 v2 形状页面（home + custom，导航两条、地址 zh/en），按 create → duplicate → structure → address → delete 顺序重发同类合法请求 → 全部成功；逐项验证落盘（新建页带 `layout: blocks/blocks: []` 且无 `modules`、复制地址 `-2`、structure 后 order 落盘、address 只动 project.json、delete 进 `.trash` 且导航摘除/地址保留）。注释说明这证明「不用 open 缓存」，不是锁内竞态。
3. **坏 `project.json`（实例 `page-lifecycle-guard-readfail`）**：五路 → 既有 internal 信封（`stage:http`）零写入、损坏字节原样保留；恢复原字节后重试 → 回到版本门拒写。
4. **未来版本（实例 `page-lifecycle-guard-future`）**：schemaVersion=99 → 五路 `precondition/invalid-state` 无 path（锁层拦截）零写入；恢复 v1 后 → 版本门拒写（带 path）。
5. **锁冲突（实例 `page-lifecycle-guard-lock`）**：`.lock` 被他人持有 → 五路 `locked` 且零写入；删除锁文件后**同一实例**重发同一请求 → 不再 locked（v1 下落到版本门拒写）；外部显式升 v2 后同一实例同请求成功（恢复不用另一实例冒充）。
6. **真实 v2 保持与既有失败面**（实例 `page-lifecycle-guard-v2`，LEGACY_FAMILY，v2 形状页面含父子与 detail-preset）：首页 duplicate → invalid-state、detail-preset duplicate → detail-preset-exists、有子页 delete → has-children + children、structure invalid-parent/parent-cycle、address duplicate-address 与 I-07 两向、create duplicate-address——v2 的既有拒绝面零变化。block 草稿校验属 save 链路，本片不重复（page-save-readonly-guard 已验收）。

I/O 分支（锁内读盘抛错 → env）只引用代码路径证据（与 state.ts 门同款 try/catch），不伪造系统级故障实跑；成功通知 `onFilesWritten` 无直接事件观测，以代码路径为据（拒绝先于调用返回）。

### 4.2 迁移既有用例（`tests/unit/studio/server/content-write.test.ts`）

- **保留在 v1 夹具（实例不变）**：`POST /api/content/work` 全部、`POST /api/content/work/:id/delete` 全部、`GET /api/content/page/:id` 全部（读链路）；页面 delete describe 的 confirm-usage 与 id-非-ULID 两例（纯路由层）。
- **迁到独立 v2 实例（`content-write-routes-v2`，新文件级 beforeAll）**：页面 delete（首页保护/删导航页/人工取回/有子页/not-found）、建页面全部、复制页面全部、结构全部、地址全部、v2 板块实例复制。v2 夹具 = typical 复制 + `writeProjectV2`（site 同源、导航/地址表与 v1 夹具同形、LEGACY_FAMILY），**页面文件保持既有 v1 形状**（无 layout 走 PageSchema 分派——这只保持既有分派行为，不裁决 G09/Q08、不构成自动迁移）；新建页断言改为 v2 layout 形状（`layout` + `mode: blocks` + `blocks: []`，不再期待 `modules: []`）。业务断言（排序/导航/地址/正文/首页与子页保护/回收区与 manifest 记账/失败零写入）逐条保留。
- 共享局部夹具（`readProjectFile` / `pagesDirFileNames` / `pageFrontmatterValue` / `readPageTree`）改为显式传 root；文件头注释同步。

### 4.3 补强（`tests/unit/studio/server/v2-page.test.ts`）

不删原断言；追加一个用例：真实 v2 项目下五路既有失败面（home duplicate invalid-state、有子页 delete has-children、structure parent-cycle、address duplicate-address）+ 删除成功后 `schemaVersion` 仍为 2。

### 4.4 `tests/unit/studio/server/helpers.ts`

预计零改动（既有能力够用）；若迁移中发现确需可选夹具能力再最小添加，不改默认语义。

### 4.5 只读回归

`content.test.ts`、`collection-tree.test.ts`、`watch.test.ts`、`save.test.ts`、`block-save.test.ts`、`migration.test.ts`、`s6-cost-server.test.ts`、四个守卫文件、`collection-write.test.ts` 零改动；目录级定向跑确认无连带失败。

## 5. 执行顺序

1. ✅ 现场核实与前像备份（已完成）。
2. ✅ 本计划落盘并自检（对照任务 §一～§六逐条检查）。
3. 新增守卫测试 → `pnpm exec vitest run tests/unit/studio/server/page-lifecycle-write-guard.test.ts` 红（预期失败集中在「五路合法 v1 请求仍成功写盘」），保留命令/EXIT/日志；夹具问题另留日志，区分测试问题与旧实现缺门。
4. content.ts 最小局部门 → 同命令绿，保留新日志。
5. 迁移受影响页面用例 + 补强 v2-page → 定向组合跑（content-write、v2-page、新守卫文件），记录迁移前后失败面。
6. 只读回归 → `pnpm exec vitest run tests/unit/studio/server` → `pnpm check` → `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check`。
7. 保护面重算（693 文件聚合哈希 + 两份矩阵 SHA + black-gold 0/0/0）与继承视图复核（1908 文件逐文件 SHA，白名单差异 = 本轮写域文件）；回滚预检（`git apply --reverse --check` 本轮 hunk）。
8. 证据/交接/手记落盘；ROADMAP §2/§4.5 最小同步；docs/README.md 仅 --write-index 重生成。
9. 报告：不提交、不合并、不推送；交回主对话独立验收。

## 6. 命令清单（逐条记录真实 EXIT 与日志）

| 用途 | 命令 |
| --- | --- |
| 红测/转绿（同命令） | `pnpm exec vitest run tests/unit/studio/server/page-lifecycle-write-guard.test.ts` |
| 定向组合 | `pnpm exec vitest run tests/unit/studio/server/content-write.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/page-lifecycle-write-guard.test.ts` |
| 目录级 | `pnpm exec vitest run tests/unit/studio/server` |
| 全量门禁 | `pnpm check` |
| 文档门禁 | `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` |
| 差异检查 | `git diff --check` |

日志统一放仓外 `…/w16-s7-p3-page-lifecycle-workspace/logs/`；红测首败日志不覆盖、不重跑洗绿。safe-delete 若干预测试子进程，只对该子进程设 `CODEBUDDY_SAFE_DELETE_ENABLED=0`，不改系统环境或产品删除保护。

## 7. 提交切片设计（仅设计，本轮不提交）

主对话验收后建议单一提交：`feat(studio): v1 项目下页面生命周期五路写入口一律拒写（W16 S7 P3 G01 页面生命周期写面收口）`，含产品门、三个测试文件、四份文档与 ROADMAP/索引同步。不拆分——门与测试互为红绿证据，拆开会产生中间态不可验证。

## 8. 验收清单

- [ ] 红测：新文件在旧实现上失败，失败点 = 五路合法 v1 请求仍写盘；命令/EXIT/日志保留。
- [ ] 转绿：同一命令 EXIT=0。
- [ ] 五路 v1 拒写（create path=project.json、带 id 路由 path=目标页）+ 零副作用（字节 + 路径集合，含 .trash/.txn 不创建）+ v1 内 v2 页不绕过 + 路由层 usage 保留。
- [ ] 同实例外部升 v2 → 同类请求由拒转成功并正确落盘；真实 v2 成功与既有失败面保持。
- [ ] 坏 project.json / 未来版本 / 锁冲突 locked → 释放后同实例恢复；I/O 与通知标注证据边界。
- [ ] 定向、目录级、pnpm check、docs:check、diff --check 全部 EXIT=0。
- [ ] 保护面 693 聚合哈希、两份矩阵 SHA、black-gold 复算通过；1908 文件视图白名单差异仅本轮写域。
- [ ] `git apply --reverse --check` 本轮 hunk 通过；无 reset/clean/checkout/restore。
- [ ] 四份新文档 + ROADMAP §2/§4.5 + README 索引；未执行项如实列出。

## 9. 精确回滚

1. **产品门**：对 `apps/studio/src/server/content.ts` 生成本轮 hunk 的逆向补丁，`git apply --reverse --check` 通过后应用；或用前像逐字恢复（SHA 见仓外 preimage-sha256.txt）。
2. **测试**：content-write.test.ts / v2-page.test.ts（若改动）/ helpers.ts（若改动）用前像逐字恢复。
3. **本轮新文件**（守卫测试 + 四份文档）：直接删除（新文件无继承风险）。
4. **ROADMAP**：用前像恢复；README 用 --write-index 重生成或前像恢复。
5. 禁止 `git reset` / `git clean` / `git checkout` / `git restore` / HEAD 整文件覆盖；不得损害 1137 项继承交付。

## 10. 自检记录

- 目标唯一、边界与 ADR-0078/D-227 一致，不重开已定决策；不把保存门通过说成 G01 关闭。✔
- 版本判定在锁内读当前盘面：门位于五个 `*InsideLock` 函数首行（`withWriteLock` 回调内），每次请求重读；不依赖 open 缓存与 `pageWriteOptions` 锁外读。✔
- 拒绝早于一切副作用：门先于 `loadPageLayers`、业务判定、`bumpPageOrders`/`writePageOrders`/`writeTextAtomic`/`writeProjectDocument`/`movePageToTrash`/`onFilesWritten`。✔
- 拒绝形状沿用既有信封（precondition/invalid-state + path），不新增诊断 code；坏 JSON/未来版本的既有分层观察不改坏。✔
- 局部门不上升为全部内容路由或全局 loader；不从 state.ts 导入私有门；无跨模块新依赖。✔
- 测试写域不超授权清单（新守卫文件 + content-write 迁移 + v2-page 补强 + helpers 仅必要时）；只读回归文件零改动。✔
- 不执行 E2E/桌面/视觉/构建/打包/性能/字体/导出/生成；不提交/合并/推送/建分支/子代理。✔

## 11. 返修步骤（2026-11-10 验收返修轮追加，先落盘后执行）

依据：验收回执 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-lifecycle-acceptance-20261110-1GjHZA/`（review-findings.md、repair-prompt.txt）。主对话已独立实跑全量门禁 EXIT 0、保护面与继承无损；暂不验收原因是四处**测试证据缺口**，非产品门实现错误。本轮写域：`page-lifecycle-write-guard.test.ts`、本片 plan/evidence/handoff/手记、ROADMAP 本片说明、机械 README 索引；`content.ts`、`state.ts`、其余产品、既有业务测试与 `helpers.ts` 原样保留。

1. **五路同请求先拒后过**：替换原「同实例外部显式升 v2」describe（其标题称五路先拒、实际只发一个建页请求，且升级前后 body 不同）。改为按路由五个隔离临时项目（参数化 describe）：同一服务、同一 root 内先发合法 v1 请求断言拒绝，再由测试外部显式准备合法 v2 项目（不重新 open），**重发先前保存的同一请求描述（method/URL/body/headers 引用不变）**断言成功与落盘；目标页保持相同 ID（升版在同 ID 下准备合法 v2 页面，不清旧目标换 ID）。
2. **锁恢复同请求**：重写锁冲突 describe——保存请求描述，同一服务/root 上 locked（测试自置产品锁）→ 释放后同请求 v1 invalid-state → 外部升 v2（目标 ID 仍为 PAGE_GALLERY）后同请求成功；三次请求 URL/body/headers 相同；不触碰其他工作树或用户项目的锁。
3. **零副作用补面**：除既有七文件与页面清单外，加**全树递归快照**（相对路径集合 + 原始字节）与显式 `.gitignore` / `.txn` 不被创建断言；五路同请求实例预置 `.trash/manifest.json`（`[]`）做请求前后原始字节比较（预先存在场景），原 describe 1 保留「原本不存在不被创建」场景。快照在 HTTP 返回且产品锁释放（`.lock` 消失）后采集，不把锁瞬态判成副作用；不制造未完成事务。
4. **事实勘误**：handoff §7 改为「5 个既有差异 + 5 个新增（守卫测试 + 3 份 dev 文档 + 1 份手记），helpers.ts 仅前像备份、零变化」；evidence §7「三个测试文件」改为实际 2 个；统一「运行结果证明同请求与无 open 缓存，锁内读取位置来自代码调用链」的表述；日志引用补返修轮文件。
5. **验证顺序**：守卫单文件 → 三文件组合 → Studio server 目录 → `pnpm check` → `--write-index` → `pnpm docs:check` → `git diff --check`；每步留真实 EXIT/计数/日志，首败保留。
6. **终检**：1913 文件继承视图仅返修写域变化；保护面 693 / 6,678,906 / `e63840ce…add9`；registry、package/lockfile、两份矩阵保持回执 SHA；生成仅返修 hunk 的仓外逆向补丁并 `git apply --reverse --check`；保留原切片回滚材料。

**返修自检**：产品实现未动（content.ts 前像即当前态）；测试改动只落在守卫文件；同请求约束（同 URL/body/headers、同目标 ID、不重新 open）逐条落进断言；零副作用不误判产品锁瞬态（等待 `.lock` 消失再快照）；不新增依赖、不跑禁区任务、不提交/合并/推送。✔
