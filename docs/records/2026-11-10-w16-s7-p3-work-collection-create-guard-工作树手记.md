# 2026-11-10 · w16-s7-p3-work-collection-create-guard 工作树手记

## 一、本片做了什么

只关闭 G01 两路 v1 创建写面（`POST /api/content/work`、
`POST /api/content/collection`）：content.ts 两路 InsideLock 的**首个业务步骤**
（先于 v1-only `loadLayersTolerant`）接既有局部版本门 `contentWriteVersionGate`，
v1 合法请求一律 `precondition/invalid-state`（作品 path `project.json`——新 id
尚未生成、合集 path `content/collections.json`）且全树零副作用；真实 v2 创建
继续被既有锁层默认用途（supported=1）拒绝，未为正向测试开放产品权限，不裁决
Q03。红测 13 failed / 10 passed → 守卫 23 passed、双层受控 12 passed；六文件
定向 102 passed；server 目录 37 文件 358 passed；`pnpm check` 212 文件
3,098 passed + 1 skipped（3072 − 9 + 23 + 12 精确对账）。**已交付待主对话独立
验收；不宣布 G01 全面关闭、S7/W16 完成或生产放行。**

## 二、边界阻断与待拍板项

1. **双层受控方案（本片已授权，不外推）**：创建算法依赖 v1-only
   `loadLayersTolerant`（packages/skill-cli/src/project.ts:456，内部版本门支持
   上限 1），删除片「只替身锁」的方案在创建上不成立——磁盘换合法 v2 仍会被
   loader 拒。本片按切片指令第五节在独立测试文件局部同时替身 `withWriteLock`
   与 `loadLayersTolerant`（动态真实读盘 + 预备阶段真实 v1 元数据复用），文件
   头与证据标注两层受控、不证明真实 HTTP/真实 v2 创建可达。卡点：loader 的
   v1-only 限制是产品现状；若未来要真实 v2 创建，需要先裁决 Q03 并另开 ADR
   改 loader/权限——需要谁拍板：站长/主对话。本片未动生产 loader。
2. **Q03（v2 写入面）**：真实 v2 两路创建被锁层拒是现状不是裁决；同请求升
   v2 仍拒已固化为守卫证据（锁链三步）。需要主对话/站长裁决后另开 ADR。
3. **G09/Q08（混合版本）、Q01（兼容窗口/退场）**：继续开放，发布阻断项，
   本片不裁决。
4. **canonicalJson 写回口径（受控创建）**：创建链路整表经 `CollectionSchema`
   解析，夹具五字段条目规范化为六字段（withdrawn: false）——这与删除片
   「raw 透传五字段」**不同源、不混口径**（受控文件内注释已标明）；幸存条目
   完整值断言按规范化期望逐字段比较。无卡点，仅为口径说明。
5. **collection-tree.test.ts 孤儿实例清理**：移除连续创建用例后，该文件的 v1
   实例装配不再被任何用例引用（lint 未用变量会红）——属迁移的必然后果，非
   写域扩张；该文件其余 save 场景（v2 实例）原样保留。

## 三、试过什么与教训

- 守卫红测 13 failed / 10 passed 全部为「旧实现缺门」预期红（含坏 project.json
  旧链路 `internal` 信封的代码推断吻合），无夹具/断言缺陷；首败日志
  `red-guard-run1.log` 保留。
- 受控算法首跑 1 条自身失败（algo-run1.log）：root 路径跨用例同名复用，
  loader 调用记录全局累积（期望 2 实得 6）——加 `resetLoaderCallsFor`
  每用例清本 root 历史；属测试计数口径修正，非产品问题。
- `pnpm check` 三轮修正（日志全保留）：lint 未用导入与多余类型断言
  （vitest 5 的 `importOriginal` 类型使部分断言多余；hoisted 字段收为
  `SkillCliActual | null`）→ tsc `...actual` 展开报错（展开处补
  `as Record<string, unknown>`）→ prettier 单文件格式。教训：vi.mock 工厂里
  spread `importOriginal()` 结果前先确认其静态类型，再决定断言位置。
- `pnpm install --frozen-lockfile` 装后 package.json / pnpm-lock.yaml 逐字节
  不变（前后 SHA 对照留档），零新增依赖。

## 四、继承与保护面

开工实测继承原貌 1928 文件逐文件 bytes/SHA 零漂移（回执
`accepted-source-manifest.json`）、1161 项 = 126 modified + 1035 untracked；
保护面（block-adapted / block-drafts / design-exports / style-families 四树）
693 文件 / 6,678,906 字节 / 聚合 SHA `e63840ce…add9` 开工收尾各复算一次一致；
`black-gold` quarantined / 0/0/0 不变；兼容矩阵与 provenance 矩阵、
package.json、pnpm-lock.yaml 全程只读。开发协调锁未使用（无根 .lock / keeper /
heartbeat）；产品级用户项目 `.lock`、withWriteLock、原子写与事务保护未动。

## 五、回滚

仓外真前像七文件（**路径勘误（返修 R3）**：实际在
`w16-s7-p3-create-guard-exec/preimg/`，旧回执与本文原写 `…/preimages` 系引用
错误、该目录不存在；旧回执保留不覆盖，前像未移动），全量 SHA 见
`preimages-receipt.json`；切片完整补丁在文档定稿后生成并实际通过完整
`git apply --reverse --check`（EXIT 0）；返修后另名重封为
`…rollback-final.patch` 并另备只撤返修补丁（两补丁独立选择、不串用），材料
与回执见 [交接](../dev/w16-s7-p3-work-collection-create-guard-handoff.md) §6。
禁止 `git reset` / `git clean` / `git checkout --` / `git restore` 或 HEAD
整文件覆盖；不得损害 1928 文件继承交付。

## 六、验收返修（2026-11-10，R1/R2/R3）

主对话验收 findings（decision=repair-required）三组返修，同树执行，产品
content.ts 零改动（SHA `7ab5da3c…369` 保持），算法与迁移测试原字节不变：

1. **R1**：守卫补非法 cover 门优先级真实 HTTP 回归（独立临时 v1 项目，
   `members=[山径02]`、`coverAssetId=山径03` 两素材真实存在，必须拒为
   `invalid-state` + path `project.json`，不得回 `cover-not-in-members`）；
   守卫 23→24、定向 102→103、server 358→359，全量 3098→3099（pnpm check
   实跑为准）。原红测 13f/10p 与原绿 23p 历史不改写，新例不属于原 23 条
   同命令红绿；未切回旧实现重跑红线。
2. **R2**：ID 与通知取证口径三层分列（真实 HTTP 只证信封未返回 id 与
   counts 不增长；受控锚直接证 idCalls/written/loader 零调用；门先于
   newId/onFilesWritten 由产品调用链支持）——守卫文件头/用例注释、
   evidence/交接/本手记与 ROADMAP 本片事实句同步收窄，断言零变化。
3. **R3**：前像路径勘误（`preimg/`，旧回执与文档所写 `preimages` 目录不
   存在；旧回执/旧补丁/旧日志保留不覆盖）；返修前像另存 `repair-preimg/`；
   文档定稿后另名重封切片完整最终补丁并另备只撤返修补丁，两补丁各自真实
   逆向预检与仓外原字节实验（见 [交接](../dev/w16-s7-p3-work-collection-create-guard-handoff.md) §6
   与仓外 `rollback-receipt-final.json`）。

## 七、交回主对话

交回主对话独立复验。验收判据与命令、红绿与首败日志、真实/双层受控/代码证据
边界、迁移对照、保护面与回滚预检见
[计划](../dev/w16-s7-p3-work-collection-create-guard-plan.md)、
[证据](../dev/w16-s7-p3-work-collection-create-guard-evidence.md) 与
[交接](../dev/w16-s7-p3-work-collection-create-guard-handoff.md)。
仍开放：G01 全面复核、G09/Q08、Q03、Q01 兼容窗口与退场、P4 与 B-02；
不代拍、不宣布验收或生产放行。
