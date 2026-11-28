---
title: W16 S7 P3「作品与合集删除只读防护」证据
summary: 红绿命令与原日志、信封实测、真实/受控边界、断言迁移对照、保护面与回滚预检
status: draft
date: 2026-11-10
---

# W16 S7 P3「作品与合集删除只读防护」证据

仓外工作区：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-delete-guard-work/`
（全部日志与回滚补丁都在这里，仓内只落计划/证据/交接/手记四份文档）。

## 1. 开工继承核验（实测，不照抄回执）

- 分支 `feat/w16-s7-p3-work-collection-delete-guard`、HEAD
  `ef29e08581c124ae2ff48f40c2bfced289c624a0` 实测一致；
- `git status --porcelain=v1 -z -uall` 实测 1153 项 = 125 modified + 1028
  untracked（与回执 `accepted-source-status.z` 口径一致）；
- 回执 `accepted-source-manifest.json` completeView 1921 文件逐文件 bytes +
  SHA-256 实测 **0 缺失 0 漂移**；
- 保护面（`apps/site-runtime` 下 block-adapted / block-drafts / design-exports /
  style-families 四树）实测 693 文件 / 6,678,906 字节 / 聚合 SHA
  `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`；
- `black-gold` family.json：`provenance.status=quarantined`、license
  `unknown`、blocks/compositions/fonts 全空（0/0/0）；
- `package.json`（930155f1…481b）与 `pnpm-lock.yaml`（b0433ec6…f3ad）开工
  SHA 与回执一致；`pnpm install --frozen-lockfile` EXIT 0，装后两文件字节
  与 SHA 逐字不变，零新增依赖；TypeScript 6.0.3（install 输出确认）。

## 2. 拟改文件前像（仓外）

`preimages/` 六文件（开工原始字节 + SHA-256 前 16 位）：

| 前像 | 字节 | SHA 前 16 位 |
| --- | --- | --- |
| apps_studio_src_server_content.ts | 66,394 | a3826ab878efa3f6 |
| tests_…_content-write.test.ts | 63,019 | b87fc85c77035dc0 |
| tests_…_collection-tree.test.ts | 14,305 | 3f93037342dcf1c2 |
| tests_…_collection-write.test.ts | 11,114 | 6dfc7acfb4d3f96a |
| docs_ROADMAP.md | 502,931 | 8532c1c1fe43a9aa |
| docs_README.md | 62,514 | 652bee627ff5972c |

## 3. 红测（旧实现下，唯一新测试文件）

命令：`pnpm exec vitest run tests/unit/studio/server/work-collection-delete-guard.test.ts`
日志：`red-run1.log`，**EXIT 1，9 failed / 8 passed**。

逐条归类（全部为「旧实现缺门」的预期红，无夹具或断言缺陷；不覆盖首败）：

1. 本可删除作品（先建后删）→ 实际删除成功（ok:true）——缺门；
2. 被引用作品 DW002 → 实际 referenced——缺门；
3. 不存在作品 → 实际 not-found——缺门；
4. 本可删除合集（先建后删）→ 实际删除成功——缺门；
5. 有子合集 DC001 → 实际 has-children——缺门；
6. 坏 project.json → 实际 precondition（referenced 等），期待 env/io-error——
   门内 `readProjectDocument` 抛错分支不可达，缺门；
7. 未来版本换盘后期待锁层拒绝、恢复 v1 后重试期待带 path 的 invalid-state，
   实际恢复 v1 后进入**旧业务检查**（Received 为作品
   `precondition/referenced`、path 为作品相对路径）而非「锁层无 path」——
   缺门（验收返修勘误：原记录把该条归因误写为锁层无 path，红测
   9 failed / 8 passed 的真实总数不变）；
8. 作品路释放自置锁后 → 实际 referenced，期待 invalid-state + path——缺门；
9. 合集路释放自置锁后 → 实际 has-children，期待 invalid-state + path——缺门。

## 4. 实现（唯一产品文件 content.ts）

- 局部版本门 `pageLifecycleWriteGate` 改名 `contentWriteVersionGate`（职责注释
  同步扩为「页面生命周期五路 + 作品/合集删除两路」），原五个页面调用点同步
  改名，门的位置、判断顺序、信封与行为零改动（由 page-lifecycle-write-guard
  测试原样回归证明）；
- `deleteWorkInsideLock` 首部接门：path = `content/works/<id>.md`；
  `deleteCollectionInsideLock` 首部接门：path = `content/collections.json`；
  门先于 `moveWorkToTrash` / `moveCollectionToTrash`（业务 referenced /
  has-children / not-found 检查、`.trash` 目录与 manifest、`.gitignore`、
  collections.json 写回）与 `onFilesWritten`；
- root=null / id 形状（锁外）、token / body / confirm（路由层）、locked（锁层）
  现有优先级不动；deleteWork / deleteCollection 维持默认锁用途，不为测试开放
  产品权限。

## 5. 绿测（同命令）

日志：`green-run1.log`，**EXIT 0，17 passed**。两路 v1 拒写信封（实测）：

- work：`{ ok:false, errorKind:'precondition',
  precondition:{ reason:'invalid-state', path:'content/works/<id>.md' } }`；
- collection：同形，path `content/collections.json`。

## 6. 真实 / 受控 / 代码依据的边界

**真实 HTTP（work-collection-delete-guard.test.ts，验收返修后 20 条，零产品
mock）**：两路 v1 拒写（本可删除 / 被引用 / 有子合集 / 不存在作品与**不存在
合集**，门先于业务判定）+ 全树递归零副作用（路径集合与逐文件原始字节）+
**原本没有 `.trash` / `.txn` / `.gitignore` 的独立 v1 项目拒写前后显式断言三
条路径不被创建**（作品路与合集路各一，验收返修 R2 补齐——纯文件快照发现不了
空目录创建）+ 预置 `.trash/manifest.json` 原字节保持 + `/api/state` 计数不变 +
token/confirm/id 路由校验先于门 + 坏 project.json（env / io-error 实测）+
未来版本（锁层 invalid-state，**精确断言不带 path**）+ 两路各独立实例的同请求
三步链（locked → 只释放测试自置锁 → 同请求 v1 invalid-state → 同实例外部显式
升合法 v2、不重新 open、重发同一请求仍被锁层拒且零写入，**升 v2 重试精确断言
不带 path**）+ 真实 v2 实例现状拒写零副作用（同款精确断言）。快照口径：HTTP
返回且 `.lock` 消失（waitForLockRelease）后采集，不把锁瞬态算副作用，不制造
未完成事务。

**受控（work-collection-delete-algorithm.test.ts，验收返修后 13 条）**：文件头
注明不证明真实产品开放 v2 删除。替身只放行 `withWriteLock` 一层
（import-algorithm.test.ts 同款先例，相对源码路径 vi.mock）；合法 v2 夹具经
**真实版本门**进入**真实回收区算法**与真实原子写。保留并迁移的原业务断言见
计划 §5 映射表。边界调整与返修记录：

1. 「删自己建的作品 / 删所属合集里的作品」的删除对象改由测试直写作品文件、
   直改 collections.json 准备归属——创建路由的 legacy loader 适配另片处理，
   本文件不解决也不绕开真实链路（原用例经创建路由准备对象）；
2. **canonicalJson 六字段回归（验收返修 R1 已恢复精确口径）**：原断言「所有
   条目键集合精确等于 id/name/order/parentId/withdrawn/workIds 六字段」在交付
   轮曾被放宽为「六或五字段任选」（首跑 3 failed 的经过与 algorithm-run1.log
   保留，不洗历史）；返修在数据准备阶段用测试夹具把全部合集条目补齐
   `withdrawn: false` 等 schema 缺省得到六字段合法输入，删除仍走真实版本门与
   真实回收区算法，删除后恢复精确断言——单行 canonicalJson、键升序、数组
   保序、每条键集合恰等于六字段全集、幸存条目按 id 完整值比较（禁止静默丢
   字段）；夹具原状五字段 raw 透传行为另立**独立命名用例**，按输入逐项精确
   比较（恰为五字段全集且完整值不变），不以「五或六任选」替代原六字段回归。

**v1 对照锚（受控文件末尾 2 条）**：同一替身之下，纯 v1 夹具两路直调仍
`precondition / invalid-state` + 各自 path，文件与索引字节原样、`.trash` 不
创建、`onFilesWritten` 零回调——证明受控环境没有软化真实版本门。

**代码路径依据（无直接事件观测，同前四片口径）**：门是 InsideLock 的第一条
语句——「拒绝先于回收区写路径 / 事务 / 文件修改 / 通知」由调用顺序保证；不
另做读侧探针。

## 7. 既有测试迁移对照（新旧断言映射）

旧实现接门后定向复跑（`legacy-affected-before-mig.log`，EXIT 1）实测
**12 failed / 57 passed**，与下表一一对应；因果链均为「v1 删除由新门
invalid-state 先拒，原正向/业务拦截断言不可达」。原任务书预期点名两文件
（content-write / collection-tree），**collection-write.test.ts 为实测新增
受影响文件**：前像已存（§2），原失败与因果链见本节与
`legacy-affected-before-mig.log`，仅迁受政策影响用例。

| 原文件.原用例 | 原断言（保留） | 去向 |
| --- | --- | --- |
| content-write.删自己建的作品 | trashPath/detached=[]/manifest 全字段记账/原位置消失/回收区字节原样 | algorithm.受控 v2 直写对象 |
| content-write.人工取回后照常可读 | copyFile 搬回 + 读回 id/title/body | algorithm.受控 v2（readWorkContent 直调） |
| content-write.删所属合集里的作品 | detached=[合集id]/workIds 摘除/其他成员原样/文件进回收区 | algorithm.受控 v2（直写归属） |
| content-write.被页面引用 → referenced+paths | referenced/paths/文件字节不动/不进回收区 | algorithm.受控 v2 |
| content-write.作品不存在 → not-found | not-found + path | algorithm.受控 v2 |
| content-write.confirm 不是 true → usage | usage confirm / 什么都不删 | **原文件保留**（路由层校验在门之前） |
| collection-tree.有子合集 → has-children | has-children/children/本条不动 | algorithm.受控 v2 |
| collection-tree.删叶子成功（整表/顺序保持） | 整表移除/order 保持/parentId 原样 | algorithm.受控 v2（直写叶子） |
| collection-tree.合集不存在 → not-found | not-found + path | algorithm.受控 v2 |
| collection-write.有子合集 → has-children | children 数量与内容 | algorithm.受控 v2 |
| collection-write.被 follow 引用 → referenced | referenced/paths/条目不动 | algorithm.受控 v2 |
| collection-write.删叶子成功（快照/manifest/作品不动） | 快照原条目/manifest 全字段/works 目录不变 | algorithm.受控 v2（直写叶子） |
| collection-write.合集不存在 → not-found | not-found + path | algorithm.受控 v2 |
| collection-write.confirm 不是 true → usage | usage confirm / 索引不动 | **原文件保留** |
| collection-write.canonicalJson 写回形状 | 单行/键升序/字段集 | algorithm.受控 v2（边界调整见 §6） |

未迁移且保持原样的断言面：创建路由全部用例（collection-write 创建 4 条、
collection-tree 创建 1 条、content-write work 创建 6 条——创建不在本片）、
页面生命周期五路与读链路（v2 实例 + page-lifecycle-write-guard.test.ts）、
`GET /api/content/page/:id` 读链路。`helpers.ts` 零改动。

## 8. 验证命令与计数（真实输出）

| 命令 | 日志 | 结果 |
| --- | --- | --- |
| `pnpm exec vitest run tests/unit/studio/server/work-collection-delete-guard.test.ts`（红） | red-run1.log | EXIT 1，9 failed / 8 passed |
| 同上（绿） | green-run1.log | EXIT 0，17 passed |
| `pnpm exec vitest run …work-collection-delete-algorithm.test.ts`（首跑，含自身缺陷 3 条） | algorithm-run1.log | EXIT 1，3 failed / 9 passed |
| 同上（修正后） | algorithm-run2.log | EXIT 0，12 passed |
| 旧实现接门后三既有文件定向复跑 | legacy-affected-before-mig.log | EXIT 1，12 failed / 57 passed |
| 定向五文件组合（交付轮） | directed-combo-run1.log（首跑：copyFile 导入误删致 10 条级联失败，测试缺陷已修）/ directed-combo-run2.log | run1 EXIT 1；run2 EXIT 0，5 文件 85 passed |
| `pnpm exec vitest run tests/unit/studio/server`（交付轮） | dir-suite-run1.log | EXIT 0，35 文件 328 passed |
| `pnpm check`（交付轮） | pnpm-check-run1.log（首败：类型错误 readonly push）/ run2.log（首败：lint 3 error）/ run3.log（首败：prettier 格式 2 文件）/ run4.log | run1–3 EXIT 非 0；run4 EXIT 0，210 文件 3068 passed + 1 skipped |
| `pnpm docs:check`（交付轮） | docs-check-run1.log | 首败预期（README 索引未重生成）；重生成后复跑通过 |
| `git diff --check`（交付轮） | diff-check-run1.log | EXIT 0 |
| **验收返修：显式 Node 入口进入 Vitest 验证** | vitest-entry-check.log | EXIT 0，12 passed（返修前基线复跑） |
| **返修：受控算法（R1 后）** | algorithm-repair-run1.log → algorithm-run1.log（返修目录） | EXIT 0，13 passed |
| **返修：守卫（R2 后）** | guard-run1.log（返修目录） | EXIT 0，20 passed |
| **返修：定向五文件** | directed-combo.log（返修目录） | EXIT 0，5 文件 89 passed |
| **返修：server 目录** | dir-suite.log（返修目录） | EXIT 0，35 文件 332 passed |
| **返修：`pnpm check`** | pnpm-check-repair.log | 见文末最终计数 |
| **返修：docs / diff / 回滚预检** | docs-check-repair.log / diff-check-repair.log / rollback-reverse-check-final.log | 见文末 |

**计数对账（验收返修勘误并更新）**：上游导入片全量基线 3052 passed + 1
skipped；本片三份迁移测试合计移出 **13 条声明**，受控文件合并重复覆盖后落地
10 条业务用例 + 2 条 v1 对照锚 = 12 条（守卫 17 条）；交付轮
3052 − 13 + 12 + 17 = **3068 passed + 1 skipped**（210 文件），与主对话独立
复跑一致。验收返修 R1/R2 加例后：受控 13 条、守卫 20 条，全量
3052 − 13 + 13 + 20 = **3072 passed + 1 skipped**（210 文件，以最终
`pnpm check` 真实输出为准）。交付轮把「迁移前定向复跑的 12 个失败」误当移出
声明总数的口径已在本次勘误更正——12 是受控合并后的落地数，移出声明总数是 13。

红测与各首败日志全部保留未覆盖；失败步骤数不冒算用例数（计数以 runner
输出为准）。

## 9. 宿主 safe-delete 干预检查

测试全程未观察到宿主 safe-delete 干预（无文件被宿主移除、无相应报错），
因此**未**设置 `CODEBUDDY_SAFE_DELETE_ENABLED`，符合「没有干预则不需要该
变量」。

## 10. 保护面与收尾复核（明细见 handoff §7/§9）

- 开工与收尾各复算一次：693 文件 / 6,678,906 字节 / 聚合 SHA
  `e63840ce…add9` 不变；`black-gold` quarantined / 0/0/0 不变；
- 1921 文件完整视图逐文件复核（`final-view-recheck.log`）：缺失 0、消失 0、
  修改恰为白名单 6、新增恰为白名单 6；另有 61 个 `.gitignore` 忽略的工具链/
  测试副产物（`.husky/_` 18 + `tests/.tmp` 43）不进 Git 视图；
- Git 口径：1153（125 M + 1028 ??）→ 1160（126 M + 1034 ??），差 7 项恰为
  本轮写域（6 新增 + collection-write.test.ts clean→M——该文件开工盘面与
  HEAD 一致，manifest SHA 即 HEAD 版本字节）；
- 回滚补丁 `w16-s7-p3-work-collection-delete-guard-rollback.patch`（149,803
  字节，12 hunk：6 修改对照仓外前像 + 6 新文件）`git apply --reverse
  --check` 实测 EXIT 0（`rollback-reverse-check.log`）。
