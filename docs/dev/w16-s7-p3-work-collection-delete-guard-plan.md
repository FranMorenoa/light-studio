---
title: W16 S7 P3「作品与合集删除只读防护」实施计划
summary: 两路删除 InsideLock 首部接既有局部版本门；真实 HTTP 守卫 + 受控算法回归 + 既有测试迁移；写域、步骤、验证与回滚
status: draft
date: 2026-11-10
---

# W16 S7 P3「作品与合集删除只读防护」实施计划

## 1. 目标与依据

只关闭盘点矩阵 G01 的两路 v1 删除写面：`POST /api/content/work/:id/delete` 与
`POST /api/content/collection/:id/delete`。在 `deleteWorkInsideLock` 与
`deleteCollectionInsideLock` 的首部读取锁内当前 `project.json` 设版本门，v1 项目下
合法请求一律 `precondition / invalid-state` 拒写且零副作用（ADR-0078 / D-227，
data-model.md §11.3-5/6）。拒绝必须先于 `moveWorkToTrash` / `moveCollectionToTrash`、
业务引用/子合集/不存在检查、回收区目录或清单创建、`.gitignore`、事务与
`onFilesWritten`。保留 root=null、id 形状、路由 token/body/confirm 校验与锁冲突的
现有优先级。作品 path 为 `content/works/<id>.md`，合集 path 为
`content/collections.json`。

## 2. 架构取舍

1. **复用本文件局部版本门**：content.ts 已有 `pageLifecycleWriteGate`（上一片
   落地，服务页面生命周期五路）。本片两路删除接入后，该名不再准确——仅局部改名为
   `contentWriteVersionGate`，同步职责注释，并更新原五个页面调用点；原五路的门
   位置、判断顺序、信封与行为保持不变（由 page-lifecycle-write-guard.test.ts
   原样回归证明）。
2. **不开放产品权限**：deleteWork / deleteCollection 维持默认 `withWriteLock`
   用途（supported=1），真实 v2 与未来版本继续被既有锁层拒绝。不为正向测试改
   block-project 或放开产品权限。
3. **受控算法回归**：v2 下两路不可经真实 HTTP 走通，正向回收区算法回归迁入独立
   受控测试文件——只替身 `withWriteLock` 权限层，使用合法 v2 项目文档，经真实版本
   门与真实回收区算法/原子写落盘；文件头与用例注明不证明真实产品已开放 v2 删除；
   末尾 v1 对照锚证明替身之下新门仍拒。不 mock 门、`readProjectDocument`、回收区
   函数、原子写或文件系统。
4. **边界不扩**：不引入全局 loader 限制，不跨模块引私有门，不新增诊断 code，
   不改 `packages/project-io/src/trash.ts`、路由、schema、import.ts/state.ts/UI；
   作品/合集创建的 legacy loader 适配问题另片处理，本片不顺手解决。

## 3. 准确写域（相对本工作树根）

| 类别 | 文件 | 动作 |
| --- | --- | --- |
| 产品（唯一） | `apps/studio/src/server/content.ts` | 局部改名版本门 + 两路 InsideLock 首部接门 |
| 测试（新增） | `tests/unit/studio/server/work-collection-delete-guard.test.ts` | 真实 HTTP 守卫，零产品 mock |
| 测试（新增） | `tests/unit/studio/server/work-collection-delete-algorithm.test.ts` | 受控算法回归 + v1 对照锚 |
| 测试（迁移） | `tests/unit/studio/server/content-write.test.ts` | work delete 正向 5 用例迁受控；confirm usage 保留 |
| 测试（迁移） | `tests/unit/studio/server/collection-tree.test.ts` | collection delete 拦截 3 用例迁受控；v1 创建保留 |
| 测试（迁移） | `tests/unit/studio/server/collection-write.test.ts` | collection delete 正向 5 用例迁受控；confirm usage 保留 |
| 文档（新增） | `docs/dev/w16-s7-p3-work-collection-delete-guard-{plan,evidence,handoff}.md` | 计划 / 证据 / 交接 |
| 文档（新增） | `docs/records/2026-11-10-w16-s7-p3-work-collection-delete-guard-工作树手记.md` | 手记 |
| 文档（同步） | `docs/ROADMAP.md` §2/§4.5 | 最小增量 |
| 文档（生成） | `docs/README.md` | 仅 `node scripts/check-agent-docs.mjs --write-index` |

`tests/unit/studio/server/helpers.ts` 默认零改动。collection-write.test.ts 是
任务书预期点名两文件之外的实测受影响文件：先在旧实现下定向确认失效（绿测阶段
首败），保留前像与因果链，再只迁受政策影响的用例，不扩大产品写域。

## 4. 原子步骤

1. 前像与 SHA 存仓外（已完成：6 个拟改文件 → `preimages/`）。
2. 本计划落盘并自检。
3. 新增守卫测试（真实 HTTP），在旧实现下跑红测，保存原日志与 EXIT；逐条区分
   缺门 / 夹具 / 断言缺陷，不覆盖首败。
4. content.ts：局部改名 `pageLifecycleWriteGate` → `contentWriteVersionGate`
   （更新五个页面调用点与注释），两路 InsideLock 首部接门；同命令跑绿测。
5. 编写受控算法测试（迁移旧业务断言 + v1 对照锚）；迁移三个既有测试文件的
   受影响用例；保留新旧断言映射表。
6. 验证阶梯：定向组合 → server 目录全量 → `pnpm check` → `pnpm docs:check` →
   `git diff --check`；修正本轮问题直至通过，保留全部失败与最终日志。
7. 证据 / 交接 / 手记落盘，ROADMAP 最小同步，README 机械重生成，复跑文档与
   差异门禁。
8. 完整继承视图逐文件复核（白名单差异）、保护面复算、回滚补丁生成与
   `git apply --reverse --check` 预检。

## 5. 真实与受控测试边界

**真实 HTTP（守卫测试，零产品 mock）**：
- 两路 v1 拒写形状：`{ ok:false, errorKind:'precondition',
  precondition:{ reason:'invalid-state', path:'content/works/<id>.md' |
  'content/collections.json' } }`；
- 覆盖本可删除对象（先经 v1 仍合法的创建路由准备）、被引用作品（夹具 DW002）、
  有子合集（夹具 DC001）、不存在对象——门先于业务判定；
- 全树递归路径集合与逐文件原始字节不变；原本不存在的 `.trash` / `.txn` /
  `.gitignore` 不被创建；预置合法 `.trash/manifest.json` 的场景原字节不变；
- HTTP 返回且产品锁释放（`.lock` 消失）后再快照，不把锁瞬态算副作用，
  不制造未完成事务；
- 路由层 token / body / confirm / id 形状校验保留在门之前；锁冲突
  （locked）优先级保留；
- 两路各用独立实例保存同一请求描述：locked → 只释放测试自置锁 → 同请求
  v1 invalid-state → 同实例外部显式升合法 v2（不重新 open）→ 重发同一请求
  仍被锁层拒绝且零写入（「不开放 v2 删除」的固定证据）；
- 坏 project.json（env 信封）与未来版本（锁层无 path）按实测信封记录，
  不拿代码推断冒称实跑。

**受控（算法回归，替身只放行锁层）**：合法 v2 文档下经真实版本门进入真实
`moveWorkToTrash` / `moveCollectionToTrash` 与真实原子写。保留并迁移的原业务
断言映射：

| 原文件 | 原用例 | 受控去向 |
| --- | --- | --- |
| content-write.test.ts | 删自己建的作品（trashPath/detached/manifest 记账） | 受控 v2：直写作品文件为删除对象（创建的 legacy loader 适配另片，不在受控环境解决），detached=[] 断言保留 |
| content-write.test.ts | 人工取回后照常可读 | 受控 v2：copyFile 搬回 + `readWorkContent` 直调断言 |
| content-write.test.ts | 删所属合集里的作品（workIds 解除） | 受控 v2：直改 collections.json 准备归属，删夹具 DW001，detached=[DC001] |
| content-write.test.ts | 被页面引用 → referenced + paths | 受控 v2：DW002，referenced 断言保留 |
| content-write.test.ts | 作品不存在 → not-found | 受控 v2：not-found 断言保留 |
| content-write.test.ts | confirm 不是 true → usage | 留在原文件 v1 实例（路由层校验在门之前，行为不变） |
| collection-write.test.ts | 有子合集 → has-children + children | 受控 v2：DC001 → DC002 |
| collection-write.test.ts | 被 follow 引用 → referenced + paths | 受控 v2：DC002 被展列页 follow |
| collection-write.test.ts | 删叶子合集成功（快照/manifest/整表移除/作品不动） | 受控 v2：直改 collections.json 准备叶子 |
| collection-write.test.ts | 合集不存在 → not-found | 受控 v2 |
| collection-write.test.ts | canonicalJson 写回形状 | 受控 v2：删除后索引断言保留（验收返修 R1 恢复精确六字段口径） |
| collection-write.test.ts | confirm 不是 true → usage | 留在原文件 v1 实例 |
| collection-tree.test.ts | 有子合集 → has-children | 受控 v2（同上，children 列表断言保留） |
| collection-tree.test.ts | 删叶子成功（整表与顺序保持） | 受控 v2：顺序保持断言保留 |
| collection-tree.test.ts | 合集不存在 → not-found | 受控 v2 |

**v1 对照锚（受控文件末尾）**：同一替身之下，纯 v1 夹具两路直调仍
`precondition / invalid-state` + 各自 path，零写入零回调——证明受控环境没有
软化真实版本门。

## 6. 验证命令

```bash
pnpm exec vitest run tests/unit/studio/server/work-collection-delete-guard.test.ts
pnpm exec vitest run tests/unit/studio/server/work-collection-delete-algorithm.test.ts
pnpm exec vitest run tests/unit/studio/server/work-collection-delete-guard.test.ts tests/unit/studio/server/work-collection-delete-algorithm.test.ts tests/unit/studio/server/content-write.test.ts tests/unit/studio/server/collection-tree.test.ts tests/unit/studio/server/collection-write.test.ts
pnpm exec vitest run tests/unit/studio/server
pnpm check
pnpm docs:check
git diff --check
```

测试计数以真实输出为准，不预填。不运行性能、E2E、桌面、视觉、构建打包或
生成任务；不消耗生成额度。

## 7. 逻辑提交切片（不实际提交）

1. `test(guard): 新增作品/合集删除两路 v1 守卫测试（红）`
2. `feat(content): deleteWork/deleteCollection 锁内版本门（绿）`
3. `test(algorithm): 受控算法回归迁入 + 既有三文件受影响用例迁移`
4. `docs: 计划/证据/交接/手记 + ROADMAP 最小同步 + README 索引`

## 8. 验收清单

- [ ] 两路 v1 拒写信封形状与 path 正确，先于回收区/事务/文件修改/通知；
- [ ] 全树零副作用（含 .trash/.txn/.gitignore 不创建、预置 manifest 原样）；
- [ ] 原五个页面入口门位置、顺序、信封、行为不变（page-lifecycle 守卫原样通过）；
- [ ] 原业务断言一条不删地迁入受控环境，映射表在证据中逐条可查；
- [ ] 真实 v2 删除仍被既有锁层拒绝；未为正向测试开放产品权限；
- [ ] 保护面 693 文件 / 6,678,906 B / 聚合 SHA `e63840ce…add9` 不变；
- [ ] `pnpm check`、`pnpm docs:check`、`git diff --check` 全绿；
- [ ] 不提交、不合并、不推送；S7/G01/W16/生产放行不由本片宣布。

## 9. 前像与精确回滚

- 前像（仓外）：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-delete-guard-work/preimages/`
  —— content.ts、content-write.test.ts、collection-tree.test.ts、
  collection-write.test.ts、ROADMAP.md、README.md 六文件原始字节与 SHA；
- 回滚补丁（收尾生成，仓外）：`w16-s7-p3-work-collection-delete-guard-rollback.patch`
  —— 只含本轮 hunk；修改文件对照仓外前像生成，新增文件以新文件 hunk 表示；
  不用 git diff 全量以免混入继承成果、不动 Git 索引；
- 撤销 = 先 `git apply --reverse --check` 实测通过，再 `git apply --reverse`；
  新增文件由逆向 hunk 删除；
- 禁止 `git reset` / `git clean` / `git checkout` / `git restore` 或 HEAD 整文件
  覆盖；不得损害 1921 文件继承交付。

## 10. 计划自检记录

- 门位置：InsideLock 首部（`withWriteLock` 回调内第一语句），每次请求重读当前
  盘面，先于 `moveWorkToTrash` / `moveCollectionToTrash` 及其后一切——满足
  「拒绝先于回收区、事务、文件修改及通知」；
- path 选择：作品 `WORKS_REL_PREFIX/<id>.md`（id 已过锁外 ID_PATTERN，拼接安全）、
  合集 `COLLECTIONS_INDEX_REL`——与任务书指定一致；
- 优先级保持：root=null 与 id 形状在锁外（deleteWork/deleteCollection 现状）、
  token/body/confirm 在路由层（routes.ts 不改）、locked 在锁层——均先于门，
  现有顺序不动；
- 复用门语义：读盘抛错 → `ioFailure`（env/io-error）；`!ok` 或非 v2 →
  `precondition / invalid-state` + path——与五个页面入口同一实现，改名不改行为；
- 创建路由（work/collection）v1 下仍合法，本片不触碰；受控环境的「本可删除
  对象」用直写文件准备，不绕开也不解决创建的 legacy loader 适配问题；
- 受控替身路径：`vi.mock('../../../../packages/skill-cli/src/index.js')` 局部
  生效于本测试文件（import-algorithm.test.ts 同款先例），不影响其他测试文件
  与真实 HTTP 守卫；
- 预期外受影响文件 collection-write.test.ts 已按第五节流程登记（前像已存、
  绿测阶段记录原失败与因果链）。

## 11. 验收返修步骤（2026-11-10 追加，R1/R2/R3）

验收发现（`acceptance-findings.json`，decision=repair-required）与返修授权
（repair-prompt.txt）三组要求；开工快照 1160 项 = 126 M + 1034 ??、完整视图
1927 文件逐文件 bytes/SHA 实测零漂移，分支与 HEAD 未变；返修前像 8 文件存
仓外 `w16-s7-p3-delete-guard-repair/preimages/`。产品 content.ts 不改；写域
仅两份新增测试、四份本片文档、ROADMAP 本片事实句、README 机械索引。

1. **R1（恢复 canonicalJson 精确回归）**：受控删除用例的数据准备阶段把全部
   合集条目补齐 `withdrawn: false`（schema 缺省），得到六字段合法输入；删除
   后恢复原 collection-write.test.ts 的精确断言——单行 canonicalJson、键升序、
   数组顺序、每条键集合**恰等于六字段全集**、幸存条目按 id 比较完整值（禁止
   静默丢字段）。五字段 legacy raw 行为如需覆盖，独立用例按输入逐项精确比较，
   不以「五或六任选」替代原六字段回归。不改 trash.ts、不用受控环境当放宽理由。
2. **R2（补齐拒写证据）**：
   a. work 与 collection 各一个**原本没有 `.trash` / `.txn` / `.gitignore`**
      的合法 v1 独立项目，拒写前后显式断言三条路径不存在 + 全树文件字节比对
      （空目录不被创建由此固定）；预置 `.trash/manifest.json` 原字节保持的
      原场景保留不动；
   b. 新增「v1 删除不存在合集」HTTP 对照：合法 ULID 不在索引时仍由版本门先拒
      为 `invalid-state` + path `content/collections.json`（不是 not-found）；
   c. 真实 v2 / 未来版本 / 同请求升 v2 重试的既有断言补充「明确无 path」
      （`precondition` 对象**恰为** `{ reason: 'invalid-state' }`，不得携带
      path 键），与带 path 的新门可区分；同服务、同请求、不重新 open、产品
      权限不变等原边界保留。
3. **R3（最终回滚补丁）**：原 149,803 字节补丁完整 `git apply --reverse
   --check` EXIT 1（handoff/evidence 新文件 hunk 失败；原始失败证据
   `execution-rollback.patch.original` 与 `rollback-independent.log` 保留不
   覆盖）。文档全部定稿（含本节与勘误）后，从真实开工前像（本轮与验收返修
   两轮前像拼接为「开工原貌」）与最终树重新生成完整补丁，另命名
   `w16-s7-p3-work-collection-delete-guard-rollback-final.patch`，真实运行
   完整逆向预检 EXIT 0；命令、日志、SHA、大小、文件数、生成时间与最终源
   文件视图写仓外结果回执，仓内文档只引用回执位置。若文档再编辑，重新生成
   并复验。
4. **事实勘误（原文保留、不洗历史）**：evidence §3 第 7 条改为「未来版本
   恢复 v1 后进入旧业务检查（referenced），非锁层无 path」；handoff §8 拆分
   「坏 JSON 解析抛错已由真实 HTTP 验证 / OS 级读盘故障未模拟 / 通知顺序为
   代码依据」；canonicalJson 表述改为「本次已恢复精确口径」；计数对账按
   3052 − 13 + 12 + 17 = 3068 重新核述并随 R2 加例更新。
5. **验证阶梯**（每次首败与最终绿日志单独保留）：显式 Node 入口先验证进入
   Vitest → 新算法与守卫 → 五文件定向 → server 目录 → `pnpm check` →
   README 索引 → `pnpm docs:check` → `git diff --check` → 保护面与 1927
   快照复核 → 完整回滚逆向预检。

**返修自检**：R1 的数据准备只动测试夹具（collections.json 内容），删除仍走
真实门与真实回收区算法；R2 的空目录项目独立于预置 manifest 项目，互不污染；
R3 的补丁生成在文档定稿之后，仓内不写自身 SHA（避免自引用循环）；产品
content.ts 与交付轮字节一致（开工快照已证），不重跑历史红线。
