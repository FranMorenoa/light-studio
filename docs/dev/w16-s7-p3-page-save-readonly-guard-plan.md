# W16 S7 P3 · v1 普通页面保存只读防护 · 实施计划

> 工作树 `w16-s7-p3-page-save-readonly-guard`，分支 `feat/w16-s7-p3-page-save-readonly-guard`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
> 依据：`ADR-0078` / D-227（v1 只读，已定不重开）、`data-model.md` §11.3-5、`studio-http.md` §3 保存契约、盘点矩阵 G01 残余（`POST /api/save` `kind=page` 写面）。
> 前序切片：page-version-guard（G02）、project-write-guard（G01 project）、work-collection-write-guard（G01 work/collection）均已主对话独立验收。

## 1. 目标与边界

**唯一产品目标**：关闭 `POST /api/save` 的 `kind=page` 在 v1 项目下的剩余写盘路径。v1 项目下，合法标题/元数据补丁、`body` 正文补丁、`modules` 补丁与空补丁一律不再成功写回；v1 内既有 v2 页继续拒写（G02 保持）。失败形状沿用 `precondition / invalid-state`，`path` 为 `content/pages/<id>.md`；不新增诊断 code，不隐式升级或修复任何项目/页面。

**边界**：
- v2 项目下的页面保存行为逐字节不变：legacy 页（无 `layout`）走 `PageSchema` 分派、v2 页（带 `layout`）走 `PageV2Schema` + `validateBlockPageDraft`，全部保持。
- 合法 v1 页加 `layout` 被 `PageV2Schema.strict` 拒收（schema 失败）的对照保留——schema 校验先于版本门。
- 局部门不提升为全部 save 分支或路由层拦截；`v2WriteGateFailure` 复用其既有语义（读盘抛错 → env、非 v2/读不出文档 → precondition/invalid-state），不改 work/collection 调用。
- 版本判断读取产品写锁内当前 `project.json`（锁内这次读盘），在任何落盘与 `recordSaved` 之前，不依赖 open 缓存。
- 页面生命周期（创建/复制/删除/结构/地址）、导入、内容创建删除、G09/Q08、兼容窗口均不代裁。

## 2. 现场结论（2026-11-10 实测）

- 目录/分支/HEAD 与交接一致；`git status -uall` = 122 modified + 1009 untracked = 1131 项；`git ls-files` 893 + untracked 1009 = 1902 文件视图吻合。
- Node v24.11.1、TypeScript 6.0.3 复核一致。
- 前像备份：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-save-readonly-guard-preimage-20261110/`（8 个写域文件 + SHA-256）。
- 保护面：693 文件聚合哈希待收尾重算（目标 `e63840ce…add9`）；两份矩阵 JSON SHA 以既定值为准，只读。

## 3. 产品改动（唯一文件：`apps/studio/src/server/state.ts`）

**缺口定位**：`applyEntityPatch`（state.ts:700）同时处理 page/work。work 分支已有版本门（state.ts:718，`kind === 'work'` 时先调 `v2WriteGateFailure`）；page 分支只在 `'layout' in parsed.data` 时有 G02 内联门（state.ts:767-785）。v1 项目下普通页（无 `layout`）经 `PageSchema.safeParse` 成功后直接 `writeTextAtomic` 落盘。

**改动**（约 15 行，含注释同步）：把 page 分支的版本门从「带 layout 才有」提升为「page 统一门」，位置保持在**页面 schema 成功之后、写盘之前**（保留既有 ULID → 读实体 → frontmatter 形状 → body 类型 → schema 的优先级）：

```ts
if (kind === 'page') {
  // 版本门（W16 S7 P3 G01 残余，ADR-0078 / D-227）：v1 项目下页面保存一律拒写…
  const gate = await this.v2WriteGateFailure(root, relativePath);
  if (gate !== null) return gate;
  if ('layout' in parsed.data) {
    const validation = await validateBlockPageDraft(...);  // 原样保留
    if (!validation.ok) return failureOf(validation.failure);
  }
}
```

用 `v2WriteGateFailure` 替换 G02 内联读盘（两者行为逐字等价：try/catch → ioFailure，`!ok || kind !== 'v2'` → precondition/invalid-state），注释同步更新（说明 page 现已入门、schema 校验先于门）。work 门、collection 门、project 门、锁语义、schema、`recordSaved` 全部不动。

**优先级效果**（v1 项目下 kind=page）：
- id 非 ULID → usage（不变）
- 实体文件不存在 → precondition/invalid-state（ENOENT，不变）
- frontmatter 非映射 → schema（不变）
- `body` 非字符串 → usage（不变）
- 补丁 schema 非法（title 超限、modules 未知 type 等）→ schema（不变）
- **合法补丁（标题/元数据/body/modules/空）→ precondition/invalid-state，path 为页面相对路径（本轮新行为）**
- 合法 v1 页 + `layout` → PageV2Schema.strict 拒收（schema，不变——门在 schema 之后）
- v1 内既有 v2 页 → schema 成功后版本门拒（不变，即 G02）

**v2 项目下**：门通过后 legacy/v2 分派、block 草稿校验、写盘与 `recordSaved` 全部原样。

## 4. 测试改动

### 4.1 新增 `tests/unit/studio/server/page-save-readonly-guard.test.ts`

真实本地 HTTP（`startServerOnTypical`，typical 是 v1 夹具）+ 独立隔离实例，每个 describe 独立 beforeAll/afterAll，互不共享可污染状态。覆盖：

1. **v1 拒写面（独立实例 A）**：typical 展列页 DP002 上，标题补丁、合法元数据补丁、`body` 补丁、`modules` 补丁、空补丁 → 全部 `precondition/invalid-state`（path `content/pages/01J…DP002.md`）；拒绝前后 `project.json`、目标页、兄弟页 DP001/DP003、相关作品 DW001、`collections.json` 原始字节与 `schemaVersion` 全部不变。
2. **G02 对照（同实例 A）**：v1 内既有 v2 页（写一个带 layout 的 v2 页文件）→ 三种补丁拒写（不变行为）；合法 v1 页 + layout → PageV2Schema.strict schema 拒收（不变行为）。
3. **格式非法区别于版本拒绝（同实例 A）**：`body: 42` → usage；modules 未知 type → schema——证明门不遮蔽既有校验。
4. **revision 探针（同实例 A）**：全部拒绝后 revision 未动；随后**同一实例**显式升 v2（清 pages 目录 + 写 v2 页 + `writeProjectV2`，同 page-version-guard 升级先例），同一 patch 变量由拒转成功，revision 从 1 开始，落盘内容逐字验证（证明不使用 open 缓存；注释说明这不等于锁内竞态证明）。
5. **坏 project.json（独立实例 B）**：v1 下合法页补丁 → 既有 internal 信封、零写入；恢复原字节后重试回到版本门拒写（坏 JSON 先被锁外 `save()` 的 `readProjectDocument` 拦截，属既有分层，按实际观察记录）。
6. **未来版本（独立实例 C）**：schemaVersion=99 → 锁层拦截（precondition/invalid-state 无 path），零写入；恢复 v1 后回到版本门。
7. **锁冲突（独立实例 D）**：`.lock` 被他人持有 → `locked` 且零写入；释放后显式升 v2 再保存成功。
8. **真实 v2 保持（独立实例 E，approved 族）**：v2 页合法保存 revision=1、正文替换、非法 block 参数 diagnostics 拦截——真实 v2 链路不受影响。

I/O 分支（读盘抛错 → env）只引用代码路径证据（`v2WriteGateFailure` 的 try/catch 与 G02/work 先例同款），不伪造系统级故障实跑。

### 4.2 迁移既有用例（业务断言不减、revision 证据不删）

- **save.test.ts**：
  - 「保存页面（body 特权）」前两个 it（body 整体替换 / body 省略保留）迁到本文件既有的 v2 实例 `save-routes-v2`（页面文件保持 v1 形状：PageSchema 分派；业务断言原样，含 inNavigation 原样与正文逐字对照）。`body: 42 → usage` 留 v1 实例（行为不变）。
  - 「保存页面的 modules 编排」第一个 it（合法重排成功）迁 v2 实例；第二个 it（未知 type → schema）留 v1。
  - 「保存页面的模块字段」第一个 it（三类模块字段改成功）迁 v2 实例；第二个 it（字段级 schema 定位）留 v1。
  - 「锁互斥」第二个 it（锁释放后恢复成功）改在 v2 实例上以 kind=page 保存证明（原来借 v1 page 放行）。第一个 it（locked 快照）在 v1 实例 kind=work 不变（锁检查先于一切门）。
  - revision 顺序：work 用例（revision 1/2 断言）在文件前部先执行；迁入的 page 用例在后部，不断言绝对 revision。
- **page-version-guard.test.ts**：探针 it「拒绝不增长 revision：随后保存合法 v1 页」改为：先拒（v2 页补丁，v1 下）→ 同一实例显式升 v2 → 合法保存 revision=1（同文件「外部升级」describe 先例）。
- **project-write-guard.test.ts**：探针 it（171 行）后半改为：拒（kind=project）→ 同一实例显式 `writeProjectV2`（P2 页面文件保持 v1 形状，legacy 页分派）→ 保存 P2 revision=1。该 it 是 v1 describe 最后一个，升级不影响其他断言。
- **work-collection-write-guard.test.ts**：探针 it（191 行）后半改为：拒（kind=project 对照保留）→ 同一实例显式 `writeProjectV2` → 保存 PAGE_GALLERY（v1 形状页面、modules 保留断言）revision=1。该 it 是 v1 describe 最后一个。
- **helpers.ts**：本轮预计零改动（既有 `startServerOnTypical` 已够用）；若迁移中发现确需可选夹具能力再最小添加，不改默认语义。

### 4.3 只读回归清单

`content.test.ts`、`collection-tree.test.ts`、`watch.test.ts`、`v2-page.test.ts`、`block-save.test.ts`、`migration.test.ts`、`s6-cost-server.test.ts` 不改动；定向跑确认无连带失败（page save 均在 v2 上下文或非 save 路径）。

## 5. 执行顺序

1. ✅ 现场核实与前像备份（已完成）。
2. ✅ 本计划落盘并自检（对照任务 §五～§八逐条检查）。
3. 新增守卫测试 → `pnpm exec vitest run tests/unit/studio/server/page-save-readonly-guard.test.ts` 红（预期失败集中在「合法 v1 页补丁应拒写仍成功写回」），保留命令/EXIT/日志。
4. state.ts 最小局部门 → 同命令绿，保留新日志。
5. 迁移受影响测试 → 定向组合跑（save、page-version-guard、project-write-guard、work-collection-write-guard、新文件），记录迁移前后失败面。
6. 覆盖只读回归七文件 → `pnpm exec vitest run tests/unit/studio/server` → `pnpm check` → `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check`。
7. 保护面重算（693 文件聚合哈希 + 两份矩阵 SHA + black-gold 0/0/0 + family.json 前像一致）与回滚预检（`git apply --reverse --check` 本轮 hunk）。
8. 证据/交接/手记落盘；ROADMAP §2/§4.5 最小同步；docs/README.md 仅 --write-index 重生成。
9. 报告：不提交、不合并、不推送；交回主对话独立验收。

## 6. 命令清单（逐条记录真实 EXIT 与日志）

| 用途 | 命令 |
| --- | --- |
| 红测/转绿（同命令） | `pnpm exec vitest run tests/unit/studio/server/page-save-readonly-guard.test.ts` |
| 定向组合 | `pnpm exec vitest run tests/unit/studio/server/save.test.ts tests/unit/studio/server/page-version-guard.test.ts tests/unit/studio/server/project-write-guard.test.ts tests/unit/studio/server/work-collection-write-guard.test.ts tests/unit/studio/server/page-save-readonly-guard.test.ts` |
| 只读回归 | `pnpm exec vitest run tests/unit/studio/server/content.test.ts tests/unit/studio/server/collection-tree.test.ts tests/unit/studio/server/watch.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/block-save.test.ts tests/unit/studio/server/migration.test.ts tests/unit/studio/server/s6-cost-server.test.ts` |
| 目录级 | `pnpm exec vitest run tests/unit/studio/server` |
| 全量门禁 | `pnpm check` |
| 文档门禁 | `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` |
| 差异检查 | `git diff --check` |

日志统一放仓外 `…/w16-s7-p3-page-save-readonly-guard-preimage-20261110/logs/`；红测首败日志不覆盖。safe-delete 若干预测试子进程，只对该子进程设 `CODEBUDDY_SAFE_DELETE_ENABLED=0`。

## 7. 提交切片设计（仅设计，本轮不提交）

主对话验收后建议单一提交：`feat(studio): v1 项目下 kind=page 保存一律拒写（W16 S7 P3 G01 页面写面收口）`，含产品门、五个测试文件、四份文档与 ROADMAP/索引同步。不拆分——门与测试互为红绿证据，拆开会产生中间态不可验证。

## 8. 验收清单

- [ ] 红测：新文件在旧实现上失败，失败点=合法 v1 page 仍写盘；命令/EXIT/日志保留。
- [ ] 转绿：同一命令 EXIT=0。
- [ ] v1 拒写五类补丁（标题/元数据/body/modules/空）+ v1 内 v2 页拒写 + strict 对照 + usage/schema 区分。
- [ ] 字节断言：project.json、目标页、兄弟页、作品、collections.json、schemaVersion 不变；revision 不增长。
- [ ] 同实例外部升 v2 → 同一 patch 由拒转成功 revision=1，落盘内容验证。
- [ ] 坏 project.json / 未来版本 / 恢复后行为；I/O 分支标注未独立实跑。
- [ ] 真实 v2 保存、正文替换、block 校验保持；锁冲突 locked→释放后成功。
- [ ] 定向、目录级、pnpm check、docs:check、diff --check 全部 EXIT=0。
- [ ] 保护面 693 聚合哈希、两份矩阵 SHA、black-gold、family.json 复算通过。
- [ ] `git apply --reverse --check` 本轮 hunk 通过；无 reset/clean/checkout/restore。
- [ ] 四份新文档 + ROADMAP §2/§4.5 + README 索引；未执行项如实列出。

## 9. 精确回滚

1. **产品门**：对 `apps/studio/src/server/state.ts` 生成本轮 hunk 的逆向补丁，`git apply --reverse --check` 通过后应用；或直接用前像文件逐字恢复（SHA 见 §2）。
2. **测试迁移**：save/page-version-guard/project-write-guard/work-collection-write-guard 四文件用前像逐字恢复。
3. **本轮新文件**（守卫测试 + 四份文档 + 重生成索引前的 README 若被 --write-index 改动且需回退，用前像恢复）：直接删除（新文件无继承风险）。
4. **ROADMAP**：用前像恢复（前像已含全部继承交付）。
5. 禁止 `git reset` / `git clean` / `git checkout` / `git restore` / HEAD 整文件覆盖；不得损害 1131 项继承交付。

## 10. 自检记录

- 目标唯一、边界与 ADR-0078/D-227 一致，不重开已定决策。✔
- 版本判断在锁内读当前盘面：门位于 `applyPatch`（`withWriteLock` 回调内）且每次保存重读。✔
- 错误形状沿用既有信封，不改坏 JSON/I/O/未来版本的分层观察。✔
- 不新增诊断 code、不扩大 `v2WriteGateFailure` 语义、不动 work/collection/project 门。✔
- 测试写域不超授权清单；只读回归文件零改动。✔
- 不提交/不合并/不推送；不调用子代理；不新开工作树。✔
