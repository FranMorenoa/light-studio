---
title: W16 S7 P3「作品与合集删除只读防护」交接
summary: 两路删除 InsideLock 首部接既有局部版本门；真实 v2 仍被锁层拒；正向算法受控回归；交付物、复跑入口、开放入口与精确回滚
status: draft
date: 2026-11-10
---

# W16 S7 P3「作品与合集删除只读防护」交接

## 1. 一句话范围

只关闭盘点矩阵 G01 的两路 v1 删除写面：`POST /api/content/work/:id/delete` 与
`POST /api/content/collection/:id/delete` 在 v1 项目下对全部合法请求（本可删除
对象、被引用作品 / 有子合集对象、不存在对象）一律 `precondition / invalid-state`
拒写且全树零副作用（ADR-0078 / D-227，data-model.md §11.3-5/6）；真实 v2 与未来
版本继续被既有锁层拒绝（默认锁用途，supported=1）；作品/合集创建、Q03、
G09/Q08、兼容窗口与退场不在本片；不新增诊断 code、不改锁与权限实现、不给两路
改 block-project。**本片已交付、交主对话独立验收；不能据此宣布 G01 全面关闭，
更不能宣布 S7 / W16 / 生产放行。**

## 2. 开工基线

分支 `feat/w16-s7-p3-work-collection-delete-guard`，HEAD
`ef29e08581c124ae2ff48f40c2bfced289c624a0`，来源树
`w16-s7-p3-import-write-guard`（只读，不回写）。开工实测：1153 项 = 125
modified + 1028 untracked；完整视图 1921 文件逐文件 bytes + SHA 与回执
`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-import-acceptance-20261110-ccSbCT/accepted-source-manifest.json`
0 差异；保护面 693 文件 / 6,678,906 B / `e63840ce…add9` 开工复算一致；
`black-gold` quarantined / 0/0/0；Node v24.11.1、TypeScript 6.0.3；
`pnpm install --frozen-lockfile` EXIT 0，`package.json` / `pnpm-lock.yaml`
装前后字节与 SHA 逐字不变。

## 3. 交付物与逐文件职责

| 文件 | 状态 | 职责 |
| --- | --- | --- |
| `apps/studio/src/server/content.ts` | 改 | **唯一产品改动**：局部版本门 `pageLifecycleWriteGate` 更名 `contentWriteVersionGate`（职责注释扩为页面五路 + 两路删除，原五个页面调用点同步更名，门位置/顺序/信封/行为零改动）；`deleteWorkInsideLock` / `deleteCollectionInsideLock` 首部接门——锁内重读当前 `project.json`，非 v2 或 `!ok` → `precondition/invalid-state`（path：作品 `content/works/<id>.md`、合集 `content/collections.json`），读盘抛错 → 既有 `ioFailure`；拒绝先于 `moveWorkToTrash` / `moveCollectionToTrash`、业务引用/子合集/不存在检查、`.trash` 目录与 manifest、`.gitignore`、collections.json 写回与 `onFilesWritten`；root=null、id 形状、路由 token/body/confirm、锁冲突优先级不动；两路维持默认锁用途 |
| `tests/unit/studio/server/work-collection-delete-guard.test.ts` | 新增 20 条（验收返修 R2 后） | 真实 HTTP、零产品 mock：两路 v1 拒写与全树递归零副作用（含预置 `.trash/manifest` 原样、`/api/state` 计数不变）、**原本没有 `.trash`/`.txn`/`.gitignore` 的两路独立项目拒写前后显式断言三条路径不被创建**（R2）、路由层 token/confirm/id 先于门、坏 project.json（env/io-error 实测）、未来版本（锁层 invalid-state 精确断言无 path）、**不存在合集 v1 HTTP 对照（门先于 not-found）**（R2）、两路各独立实例同请求三步（locked → 释放自置锁 → v1 拒写 → 外部显式升合法 v2 同请求仍被锁层拒且零写入，精确断言无 path）、真实 v2 实例现状拒写（同款精确断言） |
| `tests/unit/studio/server/work-collection-delete-algorithm.test.ts` | 新增 13 条（验收返修 R1 后） | 受控算法回归（文件头注明不证明真实产品开放 v2 删除）：替身只放行 `withWriteLock`，合法 v2 夹具过真实版本门进真实回收区算法/原子写——作品移入回收区、manifest 记账、合集 workIds 解除、原文件消失、人工取回、referenced / has-children / not-found 拦截、叶子删除整表与顺序保持、**canonicalJson 精确回归**（数据准备把全部条目补齐 schema 缺省得到六字段合法输入，删除后恢复「键集合恰等于六字段全集」+ 单行/键升序/数组保序/幸存条目按 id 完整值比较；夹具原状五字段 raw 透传行为独立命名用例、逐项精确比较）；末尾 v1 对照锚 2 条证明替身之下真实门仍在 |
| `tests/unit/studio/server/content-write.test.ts` | 改 | work delete 正向 5 用例迁受控；v1 实例保留 confirm usage（路由层校验在门之前）；创建与页面读链路原样 |
| `tests/unit/studio/server/collection-tree.test.ts` | 改 | collection delete 拦截 3 用例迁受控；v1 创建与 save 驱动（v2 实例）原样 |
| `tests/unit/studio/server/collection-write.test.ts` | 改 | **任务书预期点名两文件之外的实测受影响文件**（原失败与因果链见证据 §7）：collection delete 正向 5 用例迁受控；v1 实例保留 confirm usage；创建路由 4 用例原样 |
| `tests/unit/studio/server/helpers.ts` | 零改动 | 既有夹具能力够用 |
| `docs/dev/w16-s7-p3-work-collection-delete-guard-{plan,evidence,handoff}.md` | 新增 | 计划 / 证据 / 交接 |
| `docs/records/2026-11-10-w16-s7-p3-work-collection-delete-guard-工作树手记.md` | 新增 | 手记 |
| `docs/ROADMAP.md` / `docs/README.md` | 改 | §2/§4.5 最小增量（本片措辞为「已交付、交主对话独立验收」）；索引仅由 `--write-index` 机械重生成 |

## 4. 复跑入口（主对话独立验收用；验收返修 R1/R2 后更新）

```bash
pnpm exec vitest run tests/unit/studio/server/work-collection-delete-guard.test.ts   # 20 passed
pnpm exec vitest run tests/unit/studio/server/work-collection-delete-algorithm.test.ts   # 13 passed
pnpm exec vitest run tests/unit/studio/server/work-collection-delete-guard.test.ts tests/unit/studio/server/work-collection-delete-algorithm.test.ts tests/unit/studio/server/content-write.test.ts tests/unit/studio/server/collection-tree.test.ts tests/unit/studio/server/collection-write.test.ts   # 5 文件 89 passed
pnpm exec vitest run tests/unit/studio/server   # 35 文件 332 passed
pnpm check                                       # 210 文件 / 3072 passed + 1 skipped
pnpm docs:check                                  # 10 条
git diff --check                                 # 0
```

日志留档（仓外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-delete-guard-work/`，
交付轮）：`red-run1.log`（红基线 9 failed / 8 passed，未覆盖）、`green-run1.log`、
`algorithm-run1.log`（受控首跑 3 条自身缺陷：copyFile 从 node:fs 误导入 /
DW001 被首页引用不能当可删对象 / canonicalJson 六字段断言依赖创建路由规范化——
前两条修正、第三条当时按受控边界放宽，验收返修 R1 已恢复精确口径，原失败日志
保留不洗）、`legacy-affected-before-mig.log`（接门后三既有文件 12 failed /
57 passed 原失败记录）、`directed-combo-run1.log`（首跑 copyFile 导入误删致
页面用例 10 条级联失败，恢复导入后 run2 全绿）、`dir-suite-run1.log`、
`pnpm-check-run1~4.log`（首败：类型 readonly push → lint 3 error → prettier
格式 → 全绿）、`docs-check-run1.log`（首败预期：README 索引未重生成）、
`diff-check-run1.log`。测试自置产品锁只在隔离临时项目内放置与释放，不触碰
其他工作树或用户项目。

验收返修日志（仓外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-delete-guard-repair/`）：
`vitest-entry-check.log`（显式 Node 入口进入 Vitest 验证，12 passed）、
`algorithm-run1.log`（R1 后 13 passed）、`guard-run1.log`（R2 后 20 passed）、
`directed-combo.log`（5 文件 89 passed）、`dir-suite.log`（35 文件 332 passed）、
`pnpm-check-repair.log`、`docs-check-repair.log`、`diff-check-repair.log`、
`rollback-reverse-check-final.log`（最终完整补丁逆向预检）与
`rollback-final-receipt.json`（补丁回执）。返修轮无首败（测试改动一次通过）。

## 5. 关键事实与口径

1. **v1 拒写形状**：`{ ok:false, errorKind:'precondition',
   precondition:{ reason:'invalid-state', path:'content/works/<id>.md' |
   'content/collections.json' } }`——带 path 是它与锁层拒绝（不带 path）的
   可区分特征；v1 下与 referenced / has-children / not-found 等既有业务错误
   合一（门优先，切片指令允许）。
2. **v2 现状未变**：deleteWork / deleteCollection 用默认锁用途，真实 v2 与
   未来版本在锁层被拒（`precondition/invalid-state` 不带 path）。门放行 v2
   只是算法层一致性。**本片不构成 Q03 裁决，不开放 v2 删除，不要求「外部升
   v2 后真实 HTTP 必成功」**；同请求三步链把这一现状固化为证据。
3. **坏 project.json 走 env/io-error（实测）**：锁层 `readSchemaVersion` 对坏
   文件返回 null 放行，门内 `readProjectDocument` 抛 `ProjectFileError` →
   既有 `ioFailure` 信封；损坏字节原样保留，恢复后回到版本门拒写。
4. **受控 / 真实边界**：受控文件只替身锁一层；门、回收区算法、原子写、
   manifest 全部真实；文件头与对照锚注明不证明产品开放。真实 HTTP 文件零
   产品 mock。验收返修 R1 后 canonicalJson 回归恢复精确六字段口径（数据准备
   补齐 schema 缺省，不放宽断言、不改 trash.ts）；R2 后守卫文件补齐空目录
   场景、不存在合集对照与锁层无 path 精确断言。
5. **原五个页面入口零行为变化**：`pageLifecycleWriteGuard` 更名不改实现，
   page-lifecycle-write-guard.test.ts 21 例与 content-write / v2-page 页面
   用例在 server 目录全量（返修后 332 passed）中原样通过。

## 6. 仍开放入口（不要本片宣布关闭）

G01 是否全面关闭由主对话对照盘点矩阵裁决（本片只关两路删除写面）；作品/
合集**创建**（legacy loader 适配另片处理）、G09/Q08（混合版本修复）、Q03
（v2 写入面）、Q01（兼容窗口/退场，发布阻断）继续开放；`tests/perf`
B-01/B-03 测量保持暂停（等 Q03 明确口径，本片不改不跑）。S7 整体、W16
终验、生产放行均不在本片范围。

## 7. 继承视图与保护面（收尾口径）

交付轮 1921 文件完整视图逐文件复核（`final-view-recheck.log`）：**缺失 0、
消失 0、修改恰为白名单 6 个**（content.ts、content-write.test.ts、
collection-tree.test.ts、collection-write.test.ts、ROADMAP.md、docs/README.md），
新增恰为白名单 6 个（守卫测试、受控测试、plan、evidence、handoff、手记）。
文件系统级另有 61 个非写域新增，均为工具链与测试运行副产物且被 `.gitignore`
忽略、不进 Git 视图：`.husky/_` 18 个（`pnpm install` 的 husky 准备物，来源
树回执采集时不存在）与 `tests/.tmp` 43 个（测试一次性临时目录）。
**Git 口径**：开工 1153 项 = 125 M + 1028 ??，收尾 1160 项 = 126 M + 1034 ??，
差 7 项恰为本轮写域——6 个新增文件 + collection-write.test.ts 由 clean 转 M
（该文件在 HEAD 中存在且开工盘面与 HEAD 一致，回执 manifest 的 SHA 即 HEAD
版本字节；本轮迁移使其首次进入修改状态，其余 5 个修改文件在基线中已是 M）。
保护面：693 文件 / 6,678,906 B、聚合 SHA `e63840ce…add9` 开工与收尾各复算
一次一致；`black-gold` 口径保持；`package.json` / `pnpm-lock.yaml` 与两份
历史矩阵 SHA 保持回执值。

验收返修轮（R1/R2）：主对话验收开工/收尾快照 1160 项 = 126 M + 1034 ??、
完整视图 1927 文件逐文件 bytes/SHA 复核零漂移后开工；返修改动限两份新增测试
+ 本片四份文档 + ROADMAP 本片事实句 + README 机械索引，产品 content.ts 与
交付轮字节一致不触碰；收尾复核见 handoff §9 与仓外回执。

## 8. 未执行项

E2E、桌面、视觉、构建打包、性能测量、字体下载、导出/生成任务：全部未执行
（按切片指令）。Git 提交/合并/推送/建分支/子代理：未执行。锁内 I/O 与通知
的观测口径（验收返修勘误后）：**坏 `project.json` 导致 `readProjectDocument`
解析抛错的 env/io-error 分支已由真实 HTTP 用例实测**（坏 project.json describe，
两路同形）；**操作系统级读盘故障未模拟**（只覆盖解析抛错这一分支）；**成功
通知（`onFilesWritten`）在拒绝前不被调用的顺序是代码路径依据**（版本门是
InsideLock 第一条语句），无直接事件观测（见证据 §6）。

## 9. 精确回滚（验收返修 R3 后的最终材料）

- **最终完整补丁**（撤整个切片，回到继承原貌 1921 文件状态）：
  `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-delete-guard-repair/w16-s7-p3-work-collection-delete-guard-rollback-final.patch`
  ——从真实开工前像（`w16-s7-p3-delete-guard-work/preimages/`，继承原貌）与
  **最终树**生成，12 个改动块（6 修改 + 6 新文件）；文档定稿后生成并真实运行
  `git apply --reverse --check` **EXIT 0**（日志
  `rollback-reverse-check-final.log`）。交付轮旧补丁（149,803 字节）因生成后
  文档又经编辑而完整逆向预检 EXIT 1，原始失败证据保留于验收目录
  `execution-rollback.patch.original` 与 `rollback-independent.log`，已被本
  最终补丁取代。
- **返修补丁**（只撤验收返修 R1/R2，保留交付轮成果）：
  `…/w16-s7-p3-work-collection-delete-guard-repair.patch`（6 个改动块，
  逆向预检 EXIT 0，`rollback-reverse-check-repair.log`）。
- **撤销选择（主对话勘误）**：完整切片回滚和仅撤返修是两个独立选项。执行
  交卷最终态可直接逆向应用最终补丁回到继承原貌；只撤返修时单独逆向应用
  返修补丁并停在交付轮末态，不能再串接最终补丁。主对话在仓外副本实测：
  返修补丁逆向应用 EXIT 0 后，最终补丁逆向预检 EXIT 1，六个新增文件块
  不再匹配。原回执 undoOrder 的串用说明作废，原回执及失败证据保留。
  主对话管理收口后的当前树使用下述独立验收记录所指最终完整补丁，一步
  撤回上游继承原貌；或先撤管理收口，再选原最终/返修补丁之一。禁止
  `git reset` / `git clean` / `git checkout` / `git restore` 或 HEAD 整文件覆盖；
  不得损害 1921 文件继承交付。
- **回执**：补丁 SHA-256、字节数、改动块数、生成时间与最终源文件 12 视图
  （逐文件 bytes/SHA）见仓外
  `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-delete-guard-repair/rollback-final-receipt.json`；
  本文档不记录自身 SHA（避免自引用循环），以回执为准。
- 撤销后 `node scripts/check-agent-docs.mjs --write-index` 重生成 README，
  并复核 `git status` 回到继承视图、HEAD 仍为 `ef29e085…`、保护树聚合
  SHA `e63840ce…`。

## 10. 主对话独立复验收口（2026-11-10）

R1/R2/R3及删除子集已通过主对话独立验收；五文件89 passed、pnpm check
210文件3072 passed + 1 skipped、两原补丁管理编辑前完整预检均EXIT 0。
回滚串用说明已勘误；当前管理最终态完整补丁和独立日志以
[主对话验收记录](w16-s7-p3-work-collection-delete-guard-master-acceptance.md)
为准。只验收删除两路，不宣布G01/S7/W16完成或生产放行。
