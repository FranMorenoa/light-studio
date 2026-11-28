---
title: W16 S7 P3 作品与合集保存防护实施计划
summary: 只关闭 POST /api/save 的 kind=work 与 kind=collection 写面——v1 项目一律 precondition/invalid-state 拒写且零副作用；真实 v2 与既有校验保持；含红绿步骤、受影响测试迁移清单与精确回滚
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/specs/data-model.md
  - docs/architecture/studio-http.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
---

# W16 S7 P3「作品与合集保存防护」实施计划

## 1. 目标与依据

只封住 `POST /api/save` 的 `kind=work` 与 `kind=collection` 两个写面（盘点矩阵 G01 的剩余保存子集）：

- v1 项目：合法字段补丁（标题/元信息）、work 正文补丁、合集结构补丁（改名/换父/排序/workIds）与空补丁一律拒写；失败形状沿用既有 `precondition` / `invalid-state`，`path` 使用实际受保护实体路径（work 为 `content/works/<id>.md`，collection 为 `content/collections.json`）；不新增诊断 code。
- 版本判断处于现有产品写锁（`withWriteLock` 回调内）并读取**当前** `project.json`；不依赖 open 缓存，也不依赖 `save()` 锁外那次只为选锁用途的读。读不出（抛错）、读不出文档（未来版本 `ok:false`）都不能绕过门。
- 拒绝发生在任何 `writeTextAtomic`、`recordSaved`（revision 递增 + 成功通知 `onFilesWritten`）及落盘副作用之前。
- 真实 v2 仍允许：作品标题/元信息/正文保存（含 body 替换、省略保留）、合集改名/换父/排序/workIds；schema、body 类型、路径安全（ULID）、无效父级/成环等原校验全部保留。
- 负向对照不动：`kind=project` 的 v1 拒写（G01 项目子集，已验收）、G02 的 v2 页面门与真实 v2 block 校验（已验收）、合法 v1 page 保存继续放行。

依据：`ADR-0078` D-227、`data-model.md` §11.3-5/6、`docs/architecture/studio-http.md` §3 `/api/save` 行与 §5 锁纪律。授权范围：本工作树切片指令（2026-11-09）。

**明确不做**：内容创建/删除、导入、页面生命周期、发布/构建、迁移、G09/Q08 与兼容窗口；不把门加在整个 save 入口；不改产品锁、读写器、schema、路由；不动 page 分支既有代码。

## 2. 架构取舍

### 2.1 门的位置：分支内早门，不是 save 入口整门

三个备选：

1. save 入口整门——按 kind 一刀切。否决：会拦掉合法 v1 page 保存（明确禁止）。
2. 分支内晚门（像 G02 页面门那样放在 schema 之后）——只有「合法补丁」才轮到门。否决：v1 下合法与空补丁都必须拒写，晚门会让拒绝结果取决于补丁是否合法，与项目文档门（G01 已验收）的语义不对称。
3. **分支内早门（选定）**：与项目文档门同款——进门先判版本，非 v2 一律拒。v1 下的行为确定：任何 `kind=work` / `kind=collection` 保存都是同一个 `invalid-state`；v2 下行为逐字节不变（body 类型、schema、跨条目校验照旧）。前一片（project-write-guard）已用同一取舍并通过独立验收。

### 2.2 版本判断的读盘时机

调用链：`save()` → `withWriteLock(root, …, async () => this.applyPatch(root, input))` → `applyEntityPatch`（work 分支）/ `applyCollectionPatch` → `readProjectDocument(root)`。锁内位置由该调用链支持；**不声称**已验证锁内竞态时序（不做确定性时序用例，按切片指令以调用链为据）。

读取失败的三层兜底（层层不可绕过）：

1. `save()` 锁外预读（选锁用途）遇坏 `project.json` 直接抛 `ProjectFileError` → 路由层接住 → 既有 `internal` 信封（page-version-guard readfail 用例已固定该形状）——根本到不了锁内。
2. 锁内 `readProjectDocument` 抛错（预读与锁内之间盘面被改坏）→ 门内 try/catch → `ioFailure` → `env` 信封。
3. `readProjectDocument` 返回 `ok:false`（未来版本）→ `!project.ok` → 拒写。

### 2.3 与既有两道门的代码组织

抽一个**局部私有 helper**（返回 `StudioFailure | null`），work 分支与 collection 分支共用；**不回改** page 分支已有的内联版本门（G02 已验收，不顺手重构）——页面分支保留原样的内联 try/catch。三处最终形态：project 门（内联，先于 schema）、page 门（内联，schema 后仅 `layout` 补丁触发）、work/collection 门（共用 helper，分支最前）。`applyEntityPatch` 中 ULID 形状检查（`usage`）保持在门**之前**——路径安全优先级不变，且 `path` 字段需要合法 id 才能构造。

### 2.4 拒绝形状与既有优先级

- work 拒绝：`precondition / invalid-state / path: content/works/<id>.md`——与既有「实体不存在」同形状同路径，v1 下两者合一（不存在与否不影响拒绝结果）。
- collection 拒绝：`precondition / invalid-state / path: content/collections.json`——与既有「表缺失 / id 不在表内」同形状同路径。
- v1 下 schema 失败、body 类型错、无效父级/成环等错误被门**遮蔽**（一律 invalid-state）——与项目文档门「先于导航槽位校验、schema 校验」同款取舍；这些校验在 v2 下逐一保持（迁移后的测试继续证明）。
- 锁冲突仍先于一切：`withWriteLock` 失败 → `locked`，门不参与。
- 成功通知：拒绝路径在 `recordSaved`（其内调 `onFilesWritten`）之前返回——无直接事件观测，以代码路径为据（切片指令允许）。

## 3. 逐文件职责

### 产品（唯一）

| 文件 | 职责 |
| --- | --- |
| `apps/studio/src/server/state.ts` | ① 新增局部私有 helper（锁内读当前 project.json，非 v2 → `preconditionFailure('invalid-state', path)`，抛错 → `ioFailure`）。② `applyEntityPatch` work 分支：ULID 检查与 `relativePath` 计算之后、读实体文件之前插门（仅 `kind === 'work'`，page 分支零改动）。③ `applyCollectionPatch`：`relativePath` 计算之后、读 collections.json 之前插门。不改锁、读写器、schema、路由、page/project 分支。 |

### 测试

| 文件 | 职责 |
| --- | --- |
| `tests/unit/studio/server/work-collection-write-guard.test.ts`（新增） | 本切片主测试：A 组 v1 拒写面（work 标题/正文/空/不存在/schema-非法；collection 改名/换父/排序/workIds/空/schema-非法；字节对比含 project.json、目标 work、兄弟 work、collections.json 整表、相关页面；revision 不增长探针用合法 v1 page 保存）；B 组门输入（外部显式升 v2 同补丁由拒转成功——work 与 collection 各一；坏 project.json 读失败 → internal 信封零写入，恢复后回到拒写；未来版本 schemaVersion=99 → 拒写，恢复后同）；C 组真实 v2 保持（作品标题+正文替换、正文省略保留、合集改名/换父/排序/workIds 树操作、锁冲突 → locked 零写入、释放后同一补丁成功）；D 组负向对照（v1 下 kind=project 仍拒、合法 v1 page 保存仍成功）。全部走真实本地 HTTP + `tests/.tmp` 隔离项目。 |
| `tests/unit/studio/server/save.test.ts`（受影响场景最小调整） | 「保存作品（frontmatter 合并）」describe（4 例：标题合并+revision、schema 拒、不存在实体、坏 id）与「保存合集（collections.json 定点改）」describe（1 例改名）迁到 describe 级 v2 夹具实例（业务意图与断言全保留，只换夹具）；「锁互斥」第二例（锁释放后保存成功）从 kind=work 改为合法 v1 kind=page 保存（v1 下仍放行的写面），断言对象改为页面文件；第一例（locked）与全部 page/project 用例不动。 |
| `tests/unit/studio/server/content.test.ts`（受影响场景最小调整） | 「POST /api/save 的 work 补丁带 body」describe（8 例）迁到 describe 级 v2 夹具实例；GET 读链路 6 例与文件级 v1 实例不动。 |
| `tests/unit/studio/server/collection-tree.test.ts`（受影响场景最小调整） | save 驱动的场景（改名 2 例、换父 2 例、跨条目校验 4 例、同级顺序交换 1 例）迁到 describe 级 v2 夹具实例（换父/成环/invalid-parent 的原校验断言在 v2 下逐一保留）；v1 实例保留：建两条合集（创建路由不在本片，v1 下仍合法，保留 v1 合法性证明）与合集删除拦截 3 例；删叶合集用例的「街拍 order=2」断言随顺序交换迁走改为 order=1（v1 下不再发生交换，意图「整表重写不动其它 order」保留，附注释）。 |
| `tests/unit/studio/server/watch.test.ts`（特别授权 1） | 自写抑制用例改为自带 v2 夹具实例（it 内起独立服务：typical 复制 → `writeProjectV2` → open → SSE → kind=work 保存成功 → 2s 窗口负断言）；原观测（事件路径、窗口时长、负断言）、外层文件级 v1 实例的其余用例、确定性回归 describe 全部不动；不改 watch 产品代码。 |
| `tests/unit/studio/server/project-write-guard.test.ts`（特别授权 2） | revision 探针（「拒绝不增长 revision」第二段）从「v1 下保存 work 期望成功」改为「v1 下保存合法 page 期望成功」（本轮范围外且仍合法），不削弱拒绝与字节断言。 |
| `page-version-guard.test.ts` / `v2-page.test.ts` / `block-save.test.ts` | 零改动（全部 kind=page / kind=project，不在本门路径）。 |

### 文档

| 文件 | 职责 |
| --- | --- |
| `docs/dev/w16-s7-p3-work-collection-write-guard-plan.md`（新增） | 本计划。 |
| `docs/dev/w16-s7-p3-work-collection-write-guard-evidence.md`（新增） | 红绿命令、退出码、用例数、首败、字节对比与保护面证据。 |
| `docs/dev/w16-s7-p3-work-collection-write-guard-handoff.md`（新增） | 基线、逐文件职责、仍开放入口、未执行项、精确回滚。 |
| `docs/records/2026-11-09-w16-s7-p3-work-collection-write-guard-工作树手记.md`（新增） | 一轮结束手记（卡点、试过什么、需要谁拍板、建议方案）。 |
| `docs/ROADMAP.md` | §2 追加本切片一段（仅 work/collection 保存子集关闭）；§4.5 S7 条目追加一句。最小增量，不动其它段落。 |
| `docs/README.md` | `node scripts/check-agent-docs.mjs --write-index` 机械重生成。 |

只读不动：原盘点矩阵、旧证据、冻结规格、既有 ADR、packages、UI、依赖、根配置、保护资产、生产 registry、性能脚本/阈值。

## 4. 原子步骤

1. **前像**：把 8 个将改文件复制到仓外临时目录（`%TEMP%\w16-s7-p3-work-collection-write-guard-preimage-20261109\`），记录逐文件 SHA-256；记录 `git rev-parse HEAD`、`package.json` / `pnpm-lock.yaml` SHA。
2. **红测**：新增 `work-collection-write-guard.test.ts`（仅 A/B/C/D 组，不实现门）；`pnpm vitest run tests/unit/studio/server/work-collection-write-guard.test.ts` 预期 v1 拒写组与升级组大面积红（现行为 v1 放行）、v2 组与负向组绿；留红测输出与退出码（非零）。
3. **最小实现**：state.ts 加 helper + 两处插门；再跑同一命令 → 全绿；留绿测输出与退出码（0）。
4. **迁移**：save / content / collection-tree / watch / project-write-guard 五文件按 §3 调整；逐文件定向跑绿。
5. **定向回归**：新测试 + save + content + collection-tree + collection-write + content-write + watch + project-write-guard + page-version-guard + v2-page + block-save + migration（Studio）定向套件一次跑绿，留输出。
6. **收尾门禁**：`pnpm check`、`pnpm docs:check`、`git diff --check` 全部退出码 0；`--write-index` 重生成 README。
7. **保护面核验**：693 保护文件 / 6,678,906 B / 聚合 SHA `e63840ce…`；两份历史矩阵 SHA 不变；lockfile / package.json / HEAD 不漂移；registry `quarantined` / 0 blocks / 0 compositions / 0 fonts。
8. **交卷材料**：evidence / handoff / 手记 / ROADMAP 增量 / README 重生成；仓外终态 SHA 与仅含本轮 hunk 的逆向补丁（先 `git apply --reverse --check` 验证）。

## 5. 测试命令

```bash
# 红测 / 实现后绿测（同一条命令前后对比）
pnpm vitest run tests/unit/studio/server/work-collection-write-guard.test.ts

# 迁移后逐文件
pnpm vitest run tests/unit/studio/server/save.test.ts tests/unit/studio/server/content.test.ts tests/unit/studio/server/collection-tree.test.ts tests/unit/studio/server/watch.test.ts tests/unit/studio/server/project-write-guard.test.ts

# 定向回归（含守卫周边与生命周期对照）
pnpm vitest run tests/unit/studio/server/work-collection-write-guard.test.ts tests/unit/studio/server/save.test.ts tests/unit/studio/server/content.test.ts tests/unit/studio/server/collection-tree.test.ts tests/unit/studio/server/collection-write.test.ts tests/unit/studio/server/content-write.test.ts tests/unit/studio/server/watch.test.ts tests/unit/studio/server/project-write-guard.test.ts tests/unit/studio/server/page-version-guard.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/block-save.test.ts tests/unit/studio/server/migration.test.ts

# 收尾
pnpm check && pnpm docs:check && git diff --check
```

说明：本树无 `node_modules`，开工先 `pnpm install --frozen-lockfile` 并确认 `package.json` / `pnpm-lock.yaml` SHA 与继承一致。宿主注入 safe-delete shim 时仅在测试子进程设 `CODEBUDDY_SAFE_DELETE_ENABLED=0`，记录实际环境与退出码。E2E / 桌面 / 视觉 / 打包 / 性能一律不跑。

## 6. 仅建议的提交切片（不执行提交）

1. `test(studio): work/collection 保存防护红测`（新测试文件）
2. `feat(studio): applyEntityPatch work 分支与 applyCollectionPatch 的 v1 只读门（D-227）`（state.ts）
3. `test(studio): 迁移 v1 夹具成功用例到 v2 实例并改写两处授权探针`（五个测试文件）
4. `docs: P3 作品与合集保存防护证据、交接、手记与 ROADMAP/README 同步`（文档）

## 7. 验收清单

- [ ] v1：work 标题 / 正文 / 空 / 不存在 / schema-非法补丁全部 `precondition/invalid-state`，path 指向 `content/works/<id>.md`。
- [ ] v1：collection 改名 / 换父 / 排序 / workIds / 空 / schema-非法补丁全部同形状，path 指向 `content/collections.json`。
- [ ] 拒绝前后 `project.json`、目标 work、兄弟 work、`collections.json` 整表、相关页面原始字节逐一相等；`schemaVersion` 仍为 1。
- [ ] 拒绝不增长 revision（后续合法 v1 page 保存 revision 从 1 开始）。
- [ ] 同一补丁外部显式升 v2 后由拒转成功（不重开项目）——证明不用 open 缓存；锁内位置以调用链为据，不做时序用例声明。
- [ ] 坏 `project.json` → `internal` 信封、零写入；恢复后回到版本门。未来版本（schemaVersion=99）→ 拒写、零写入。
- [ ] 锁冲突 → `locked` 零写入；释放后同一补丁成功。
- [ ] 真实 v2：作品标题合并、正文替换、正文省略保留、合集改名/换父/排序/workIds、usage/schema/invalid-parent/parent-cycle 原校验全部保持。
- [ ] 负向对照：kind=project v1 拒写、G02 页面门、真实 v2 block 校验、合法 v1 page 保存全部保持原样。
- [ ] 定向套件 + `pnpm check` + `pnpm docs:check` + `git diff --check` 全绿；不新增诊断 code；`packages/*`、UI、依赖、lockfile 零改动。
- [ ] 保护面：693 / 6,678,906 B / 聚合 SHA 与两份矩阵 SHA 不变。

## 8. 前像与精确回滚

**前像**：仓外 `%TEMP%\w16-s7-p3-work-collection-write-guard-preimage-20261109\` 保存 8 个将改文件的完整副本与逐文件 SHA-256 清单（`preimage-manifest.json`）；新增文件无前像，回滚即删除。

**精确回滚**（不用 `git reset` / `git clean` / `git checkout` / `git restore`，不删继承交付）：

1. `git apply --reverse --check <本轮 hunk 补丁>`（仓外保存的仅含本轮改动的 unified diff）通过后 `git apply --reverse <补丁>`，恢复 8 个既有文件到开工前像。
2. 删除本轮新增文件（4 份文档 + 1 个测试文件 + records 手记）。
3. `node scripts/check-agent-docs.mjs --write-index` 重生成 README（新增文档撤除后索引回到前态）。
4. 复核：`git status` 与开工继承视图对齐（本切片文件消失、继承 1123 项不变），`git rev-parse HEAD` 仍为 `ef29e085…`。

## 9. 自检

- 门只加在 work 分支与 collection 分支——page / project / 整个 save 入口零改动 ✓（§2.1、§3）。
- 版本判断在 `withWriteLock` 回调内读当前盘面，读不出/未来版本/锁冲突均不可绕过 ✓（§2.2）。
- 拒绝先于 `writeTextAtomic` / `recordSaved` / 成功通知 ✓（§2.4）。
- 真实 v2 与原校验保持，既有 v1 成功用例迁夹具保留业务意图而非改成拒绝，不删断言，不全局升 typical 版本门 ✓（§3）。
- 两处特别授权（watch 自写抑制 → v2 夹具；project-write-guard revision 探针 → 合法 v1 page 保存）只动被授权场景 ✓（§3）。
- 不新增诊断 code、不改 schema / 锁 / 路由 / UI / packages / 依赖 ✓（§1、§7）。
- 单会话、不提交、不合并、不推送、不建分支、不调用子代理 ✓。
- 结论只限 work/collection 保存子集：S7 未整体完成，W16 未终验，生产未放行 ✓。
