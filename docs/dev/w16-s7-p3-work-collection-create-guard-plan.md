---
title: W16 S7 P3「作品与合集创建只读防护」实施计划
summary: 两路创建 InsideLock 首部接既有局部版本门；真实 HTTP 守卫 + 双层受控创建算法回归 + 既有测试迁移；写域、步骤、验证与回滚
status: draft
date: 2026-11-10
---

# W16 S7 P3「作品与合集创建只读防护」实施计划

## 1. 目标与依据

只关闭盘点矩阵 G01 的两路 v1 创建写面：`POST /api/content/work` 与
`POST /api/content/collection`。在 `createWorkInsideLock` 与
`createCollectionInsideLock` 的**首个业务步骤**（先于 `loadLayersTolerant`）接既有
局部版本门 `contentWriteVersionGate`：按这次锁内读盘的当前 `project.json` 判版本，
v1 项目（或读不出有效文档）下合法请求一律 `precondition / invalid-state` 拒写且
零副作用（ADR-0078 / D-227，data-model.md §11.3-5/6）。拒绝先于素材存在性 /
cover / 父合集校验、新 ID 与时间生成、目录创建、schema 校验、落盘与
`onFilesWritten`。创建作品尚无新 ID，拒绝 path 用 `project.json`（复用
`PROJECT_FILE_NAME` 常量）；合集创建拒绝 path 用 `content/collections.json`
（`COLLECTIONS_INDEX_REL`）。真实 v2 创建继续保持既有锁层拒绝（默认 `project`
用途、supported=1，先于门可达），不裁决 Q03、不开放产品权限。

## 2. 架构取舍

1. **复用本文件私有版本门**：content.ts 已有 `contentWriteVersionGate`（页面
   生命周期五路与两路删除在用）。本片只新增两个调用点，不改门实现、判断顺序、
   信封与既有七个调用点；仅把门注释里「作品/合集创建不在门内，另片处理」一句
   最小同步为本片收口事实。
2. **不开放产品权限**：createWork / createCollection 维持默认 `withWriteLock`
   用途（supported=1），真实 v2 与未来版本继续被既有锁层拒绝
   （`resolveWritePermission` → `failureForPermission` → `precondition /
   invalid-state` 不带 path）。不为正向测试改锁用途或放开权限。
3. **创建算法的已知双层边界（本片已授权的测试方案）**：现有
   `create*InsideLock` 依赖 v1-only `loadLayersTolerant`
   （packages/skill-cli/src/project.ts:456，内部 `versionGate` 支持上限 1，磁盘
   合法 v2 也会被 loader 拒绝）。因此**不能照抄删除片「只替身锁」的受控方案**：
   新增独立 `work-collection-create-algorithm.test.ts`，仅在该文件局部同时替身
   `withWriteLock`（放行锁层）与 `loadLayersTolerant`（版本适配边界）。loader
   替身每次通过 `actual.loadContentTolerant` / `actual.loadAssetFiles` 动态读取
   当前真实内容（不静态缓存 collections/works），项目元数据复用预备阶段（磁盘
   还是 v1 时）`actual.loadLayersTolerant` 的真实读取结果组装层，保证连续创建能
   看到上次写入。禁止 mock 新门、硬编码业务层数据、运行中降版目标
   project.json、越过真实 schema 与落盘。文件头、测试名与证据清楚标注两层
   受控，不证明真实 HTTP 或真实 v2 创建可达。
4. **边界不扩**：不新增诊断 code，不改 root 判空、路由 token/body 优先级、锁
   冲突、既有版本上限、生产 loader（`packages/skill-cli` 零改动）、schema、
   原子写、事务、回收区；不改七个既有门调用点、state.ts 保存守卫、import.ts
   导入门；不把真实 v2 创建权限打开。

## 3. 准确写域（相对本工作树根）

| 类别 | 文件 | 动作 |
| --- | --- | --- |
| 产品（唯一） | `apps/studio/src/server/content.ts` | 两路 InsideLock 首个业务步骤接门 + 门注释最小同步 |
| 测试（新增） | `tests/unit/studio/server/work-collection-create-guard.test.ts` | 真实 HTTP 守卫，零产品 mock |
| 测试（新增） | `tests/unit/studio/server/work-collection-create-algorithm.test.ts` | 双层受控创建算法回归 + v1 对照锚 |
| 测试（迁移） | `tests/unit/studio/server/content-write.test.ts` | work 创建正向 4 用例 + cover 校验 + 缺资产 2 用例迁受控；kind/assetId/members usage 保留 |
| 测试（迁移） | `tests/unit/studio/server/collection-write.test.ts` | 根级/子合集/父合集不存在 3 用例迁受控；name usage 保留 |
| 测试（迁移） | `tests/unit/studio/server/collection-tree.test.ts` | 连续创建 1 用例迁受控；随之清理孤儿 v1 实例装配；注释最小同步 |
| 测试（授权替换） | `tests/unit/studio/server/work-collection-delete-guard.test.ts` | 仅两条 HTTP 创建数据准备（159/227 行附近）改直写合法对象；删除请求、快照、manifest、空目录、计数与 path 断言保持 |
| 文档（新增） | `docs/dev/w16-s7-p3-work-collection-create-guard-{plan,evidence,handoff}.md` | 计划 / 证据 / 交接 |
| 文档（新增） | `docs/records/2026-11-10-w16-s7-p3-work-collection-create-guard-工作树手记.md` | 手记 |
| 文档（同步） | `docs/ROADMAP.md` §2/§4.5 | 最小增量，措辞「已交付待主对话独立验收」 |
| 文档（生成） | `docs/README.md` | 仅 `node scripts/check-agent-docs.mjs --write-index` 机械重生成 |

`tests/unit/studio/server/helpers.ts` 默认零改动。已实测扫描：两创建路由的测试
引用只在上述四个既有文件（content-write / collection-write / collection-tree /
work-collection-delete-guard），无其他因果依赖文件。保护面（apps/site-runtime
四树）、registry、冻结规格、ADR、兼容矩阵、provenance 矩阵、package.json、
pnpm-lock.yaml 零改动、只读不格式化。

## 4. 原子步骤

1. 前像与 SHA 存仓外（已完成：7 个拟改既有文件 →
   `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-guard-exec/preimg/`——
   路径勘误见 §12 R3；回执 `preimages-receipt.json`）。
2. 本计划落盘并自检（§10）。
3. 新增 HTTP 守卫测试（旧实现下）跑同命令红测，保存原日志与 EXIT；逐条区分
   缺门 / 夹具 / 断言缺陷，首败日志原样保留不覆盖。
4. content.ts：`createWorkInsideLock` 首部接门（path `project.json`）、
   `createCollectionInsideLock` 首部接门（path `content/collections.json`），
   门注释最小同步；同命令跑绿测。
5. 编写双层受控算法测试（迁移旧业务断言逐条映射 + v1 对照锚）；迁移三个既有
   测试文件的受影响用例；delete-guard 两条数据准备改直写；新旧断言映射表入证据。
6. 验证阶梯：新守卫 + 受控 + 受影响文件定向组合 → tests/unit/studio/server
   目录全量 → `pnpm check` → `--write-index` → `pnpm docs:check` →
   `git diff --check`；全部首败与最终绿日志分文件留仓外，不覆写。
7. 继承视图逐文件复核（1928 文件清单差异白名单）、保护面复算（693 /
   6,678,906 / `e63840ce…add9`）、固定文件与 package/lockfile 复核。
8. 证据 / 交接 / 手记落盘，ROADMAP 最小同步，README 机械重生成，文档定稿后
   复跑文档与差异门禁，最后生成回滚材料并做完整逆向预检。

## 5. 真实与受控测试边界

**真实 HTTP（守卫测试，零产品 mock）**：
- v1 两路拒写形状：`{ ok:false, errorKind:'precondition',
  precondition:{ reason:'invalid-state', path:'project.json'（作品两形）|
  'content/collections.json'（合集两形）} }`；
- 覆盖 v1 单图 / 组照（缺省与显式 cover）与两类合集创建（根级 / 带 parentId）；
  资产不存在、cover ∉ members、父合集不存在等业务条件也须被版本门先拒
  （原业务信封不可达）；原本可创建场景改由测试直写文件为后续切片数据准备；
- 全树递归路径集合与逐文件原始字节不变；原本不存在的 `.trash` / `.txn` /
  `.gitignore` 不被创建（独立无预置项目显式断言）；预置合法
  `.trash/manifest.json` 场景原字节保持；HTTP 返回且产品锁释放（`.lock` 消失）
  后再快照；`project.json` / schemaVersion / 素材 / 作品 / 合集 / 页面不变；
  ID 与通知取证口径三层分列（返修 R2 收窄表述）：真实 HTTP 只证明信封未返回
  `value.id`、counts 不增长、原文件/路径不变（未监听通知事件）；双层受控
  v1 对照锚直接证明 idCalls/written 收集器与 loader 替身零调用；门先于
  newId/onFilesWritten 由产品调用链支持；
- 路由层 token / body / kind / members / name / parentId 类型校验保留在门之前
  （usage 优先级）；root 未 open → `not-a-project`；锁冲突（locked）优先级保留；
- 两路各用独立同服务同 root 固定 saved 请求三步链：测试自置产品锁 → locked →
  只释放自己的锁 → v1 新门带 path 拒绝 → 测试外部显式升合法 v2（不重新 open）
  → 重发完全同一 method / URL / body / headers → 仍由既有锁层拒绝，
  `precondition` 精确 `toEqual({ reason: 'invalid-state' })` 且**无 path 键**；
- 坏 project.json（env 信封，实际命中层以输出为准）与未来版本（锁层无 path）
  按实测信封精确断言；恢复盘面后回到带 path 的新门；同请求升版证明无 open
  缓存，不夸成锁内竞态实测；坏 JSON 解析抛错已由真实 HTTP 验证、系统级读盘
  故障未模拟、通知顺序为代码依据——三句边界写进证据。

**双层受控（算法回归，替身只放行锁层 + 版本适配 loader）**：合法 v2 文档经
真实版本门进入真实创建算法。保留并迁移的原业务断言映射（逐条对账，不删断言、
不 skip、不用更宽断言凑绿）：

| 原文件 | 原用例 | 受控去向 |
| --- | --- | --- |
| content-write.test.ts | 建单图作品（ULID/createdAt/title 素材名/正文空/customFields） | 受控 v2：同断言全保留，另用真实 `readWorkContent` 验正文 |
| content-write.test.ts | 建组照（未命名组照/members 有序/cover null/sceneNotes {}） | 受控 v2：全保留 |
| content-write.test.ts | coverAssetId 属于 members：原样落盘 | 受控 v2：保留 |
| content-write.test.ts | coverAssetId 不属于 members → precondition | 受控 v2：cover-not-in-members 断言保留（零写入） |
| content-write.test.ts | 引用不存在的 asset → not-found path assets.json | 受控 v2：保留（零写入） |
| content-write.test.ts | kind/assetId/members 类型 → usage | 留在原文件 v1 实例 + 守卫文件重复固定优先级（路由层校验在门之前） |
| collection-write.test.ts | 根级合集 order+1 / workIds 空 / 六字段 toEqual | 受控 v2：全保留（夹具根级 order 0 → 1） |
| collection-write.test.ts | 子合集 parentId + order+1 | 受控 v2：保留（河岸子集 order 0 → 1） |
| collection-write.test.ts | parentId 不存在 → not-found path 索引 | 受控 v2：保留（索引字节不变） |
| collection-write.test.ts | name 类型 → usage | 留在原文件 v1 实例 |
| collection-tree.test.ts | 连续创建两条根级合集 order 1、2 | 受控 v2：同一受控 root 新鲜读取验证，loader 调用计数 = 创建次数 |
| delete-guard.test.ts | 「删本可删除的作品」HTTP 创建前置 | 直写合法作品文件（ULID 常量 + `writeFrontMatter`），删除请求/快照/manifest/空目录/计数/path 断言保持 |
| delete-guard.test.ts | 「删本可删除的合集」HTTP 创建前置 | 直改 collections.json 追加叶子合集（ULID 常量），其余断言保持 |

受控写回断言：canonicalJson 单行零空白、对象键升序、数组顺序（夹具两条原序在
前、新建条目在末尾）、每条键集合恰为六字段全集、幸存条目按 id 完整值不变
（夹具五字段经 `CollectionSchema` 解析规范化为 `withdrawn: false`——这是创建
链路既有整表规范化的实测行为，与删除片 raw 透传不同源，不混用口径）。

**v1 对照锚（受控文件末尾，同替身之下）**：纯 v1 夹具两路直调仍
`precondition / invalid-state` + 各自 path；loader 替身调用计数 0（证明门先于
`loadLayersTolerant`，真实代码证据）、newId 零消耗、`onFilesWritten` 零回调、
零写入、无 `.trash`。

## 6. 验证命令

```bash
node_modules/vitest/vitest.mjs run tests/unit/studio/server/work-collection-create-guard.test.ts
node_modules/vitest/vitest.mjs run tests/unit/studio/server/work-collection-create-algorithm.test.ts
node_modules/vitest/vitest.mjs run tests/unit/studio/server/work-collection-create-guard.test.ts tests/unit/studio/server/work-collection-create-algorithm.test.ts tests/unit/studio/server/content-write.test.ts tests/unit/studio/server/collection-write.test.ts tests/unit/studio/server/collection-tree.test.ts tests/unit/studio/server/work-collection-delete-guard.test.ts
node_modules/vitest/vitest.mjs run tests/unit/studio/server
pnpm check
node scripts/check-agent-docs.mjs --write-index
pnpm docs:check
git diff --check
```

显式 Node 入口 `E:/software/develop/envs/nodejs-24.11.1/node.exe` 执行
vitest.mjs 与 pnpm.js（PowerShell 下不靠 .js 关联伪跑；保留 stdout/stderr 与
EXIT）。最终实际测试数再报，不预填通过；计数对账 = 基线 210 文件 3072 passed
+ 1 skipped − 移出声明（content-write 5 + collection-write 3 + collection-tree
1 = 9）+ 新增/迁入声明（守卫 + 受控 + 迁移后原文件净变），it.each 展开另列
（本片涉及文件无 it.each）。不运行 E2E、桌面、视觉、性能或生成任务。

## 7. 逻辑提交切片（不实际提交）

1. `test(guard): 新增作品/合集创建两路 v1 守卫测试（红）`
2. `feat(content): createWork/createCollection 锁内首个业务步骤版本门（绿）`
3. `test(algorithm): 双层受控创建算法回归迁入 + 既有三文件受影响用例迁移 + delete-guard 直写前置`
4. `docs: 计划/证据/交接/手记 + ROADMAP 最小同步 + README 索引`

## 8. 验收清单

- [ ] 两路 v1 拒写信封形状与 path 正确，先于 loader / 存在性与 cover / 父合集
      校验 / ID 与时间生成 / 目录创建 / schema / 落盘 / 通知；
- [ ] 全树零副作用（含 .trash/.txn/.gitignore 不创建、预置 manifest 原样、
      counts 不增长、信封未返回 id）；
- [ ] 原五个页面入口与两路删除门位置、顺序、信封、行为不变（既有守卫原样通过）；
- [ ] 原创建业务断言一条不删地迁入受控环境，映射表在证据中逐条可查；
- [ ] 真实 v2 创建仍被既有锁层拒绝；未为正向测试开放产品权限；未改产品 loader；
- [ ] 保护面 693 文件 / 6,678,906 B / 聚合 SHA `e63840ce…add9` 不变；
      `black-gold` family.json / 兼容矩阵 / provenance 矩阵 / package.json /
      pnpm-lock.yaml 哈希不变；
- [ ] 1928 文件继承视图逐文件复核，差异仅本片写域白名单；
- [ ] `pnpm check`、`pnpm docs:check`、`git diff --check` 全绿；
- [ ] 不提交、不合并、不推送、不新增树/分支/会话、不调子代理；G01 全面关闭、
      S7/W16 完成、生产放行不由本片宣布。

## 9. 前像与精确回滚

- 前像（仓外）：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-guard-exec/
  preimg/` 七文件（content.ts、content-write、collection-write、
  collection-tree、delete-guard、ROADMAP、README）原始字节 + 全量 SHA，回执
  `preimages-receipt.json`；package.json / pnpm-lock.yaml 安装前后哈希记录在
  `logs/pkg-lock-{before,after}-install.txt`（逐字节一致）。
- 回滚补丁（文档定稿后生成，仓外）：从仓外真前像与最终树生成只含本片 hunk
  的完整补丁，含所有新增文件；真实 `git apply --reverse --check` 全量 EXIT 0
  后才交付；仓外副本以 `core.autocrlf=false` 验证逆向后逐字节恢复前像（避免
  CRLF 假漂移）；仓内文档不嵌自身 SHA，仓外回执记录补丁/最终源文件 SHA、
  bytes、生成时间、预检结果。
- 禁止 `git reset` / `git clean` / `git checkout --` / `git restore`、HEAD
  整文件覆盖或删除继承成果；回滚只撤本片、README 机械重生成，并复核 1928
  文件继承视图与保护面聚合 SHA。

## 10. 计划自检记录

- 门位置：InsideLock 回调内**第一个业务步骤**（先于 `loadLayersTolerant` 与
  其后一切），每次请求重读当前盘面——满足任务书 §3 顺序要求；既有七调用点
  （五页面 + 两删除）不动，page-lifecycle / delete 守卫原样回归证明；
- path 选择：作品创建用 `PROJECT_FILE_NAME`（= `project.json`，与页面建/复制
  同款先例），合集创建用 `COLLECTIONS_INDEX_REL`——与任务书指定一致；
- 优先级保持：root=null 在锁外（createWork/createCollection 现状）、
  token/body/kind/members/name/parentId 类型在路由层（routes.ts 不改）、
  locked 与版本上限在锁层（skill-cli 不改）——均先于新门，现有顺序不动；
- 复用门语义：读盘抛错 → `ioFailure`（env/io-error，与删除片实测一致）；
  `!ok` 或非 v2 → `precondition / invalid-state` + path——零新增实现；
- 双层受控边界：`vi.mock('../../../../packages/skill-cli/src/index.js')` 局部
  生效于本测试文件（删除片算法测试同款先例）；替身只覆盖 `withWriteLock` 与
  `loadLayersTolerant` 两名，其余导出 spread 原样；loader 替身动态
  `actual.loadContentTolerant` / `actual.loadAssetFiles`，项目元数据来自预备
  阶段真实 `actual.loadLayersTolerant`；连续创建在同一受控 root 验证新鲜读取；
  v1 对照锚证明替身之下真实门仍在；不证明真实 HTTP / 真实 v2 创建可达，
  不裁决 Q03；
- 迁移影响面：四个文件已逐一实测（两创建路由的全部测试引用都在其中）；
  content-write 保留 usage 用例与 GET 读链路；collection-write 保留 name
  usage 与 delete confirm 用例；collection-tree 移除创建用例后清理孤儿 v1
  实例装配（否则 lint 未用变量失败），save 场景（v2 实例）原样保留；
  delete-guard 仅替换两条前置数据准备，其余断言一条不删；
- 计数对账公式：基线 3072 − 9（移出）+ 守卫新增 + 受控新增 + 迁移后原文件
  净变 = 实测总数；以最终实跑输出为准，不预填；
- 版本注释同步面：content.ts 门注释（「创建不在门内，另片处理」句）、三个
  迁移文件头注释、delete-guard 用例内注释——均为局部职责注释最小同步，不碰
  冻结规格与 ADR。

## 12. 验收返修步骤（2026-11-10 追加，R1/R2/R3）

主对话验收 findings（decision=repair-required，验收目录
`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-acceptance-20261110-icLYLZ`）
三组要求；开工快照 1934 文件逐文件 bytes/SHA 实测零漂移、状态 1167 项 = 126
modified + 1041 untracked、HEAD 与分支未变、产品 content.ts SHA
`7ab5da3c…369` 保持、保护面 693/6,678,906/`e63840ce…add9` 与五固定文件复算
一致（注意：聚合口径按路径排序时须用带 `apps/site-runtime/<树>/` 前缀的完整
路径，纯树内相对路径排序会得到不同串接顺序——核验脚本曾因此误报，换回
已验收口径复算一致，树本身零变化）。返修前像七文件另存独立仓外目录
`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-guard-exec/repair-preimg/`
（回执 `repair-preimages-receipt.json`），与切片开工前像 `preimg/` 分开、
互不覆盖。产品 content.ts 零改动；算法文件、三份迁移测试与 delete-guard
保持原字节；写域仅守卫测试、本片四份文档、ROADMAP 本片事实句（必要才改）、
README 机械索引。

1. **R1（补非法 cover 门优先级真实 HTTP 回归）**：守卫新增一个独立临时 v1
   项目用例——两素材均为夹具真实存在，`members=[ASSET_RIDGE_02]`、
   `coverAssetId=ASSET_RIDGE_03`（cover ∉ members，其余 body 类型合法），
   必须拒为 `precondition/invalid-state` + path `project.json`（不得回
   cover-not-in-members）；锁释放后全树路径/原字节与 counts 不变，原本不存在
   的 `.trash`/`.txn`/`.gitignore` 显式断言不被创建；独立 root + finally
   清理，零产品 mock。原合法 cover HTTP 用例与受控算法非法 cover 回归保留。
   预期计数（最终按实跑）：守卫 23→24、六文件 102→103、server 358→359、
   全量 3098→3099、文件 212 不变。原红测 13f/10p 与原绿 23p 历史不改写、
   不切回旧实现重跑红线；本例直接在当前树跑，不冒称属于原 23 条同命令红绿。
2. **R2（收窄 ID 与通知证据口径）**：统一三层表述——真实 HTTP 只证明
   信封未返回 `value.id`、counts 不增长、原文件/路径不变；双层受控 v1 对照
   锚直接证明 idCalls/written 收集器与 loader 替身零调用；门先于
   newId/onFilesWritten 由产品调用链（门为 InsideLock 首个业务步骤）支持。
   真实 HTTP 未直接监听通知事件、OS 级读盘故障未模拟，不得写成直接实测。
   只改守卫文件头/用例注释与 plan/evidence/handoff/手记相关措辞及 ROADMAP
   本片事实句，不改断言宽度、不加事件或 mock。
3. **R3（修正前像定位并重封回滚）**：事实勘误——切片七份前像实际在
   `…/w16-s7-p3-create-guard-exec/preimg/`，旧回执与文档所写
   `…/preimages` 目录不存在；保留旧回执/旧补丁/旧日志与验收发现不覆盖，
   不以移动/重命名前像掩盖引用错误。当前文档与新回执统一引用实际 preimg
   路径。全部文档定稿后：以切片开工继承原貌为前像、当前最终树为后像，另名
   生成完整最终回滚补丁（原 7 改 + 6 新范围内最终实际变化，含本次返修）；
   另备只撤本次返修的独立补丁；两补丁为互不串用的独立选择，分别真实
   `git apply --reverse --check` 为 0，仓外副本 `core.autocrlf=false`
   实际逆向并核对原字节/新增移除；新回执记 SHA/bytes/时间/真实路径/预检与
   最终源文件视图，仓内不嵌自身 SHA。

**返修自检**：R1 的断言只收窄不放宽（非法 cover 必须被门先拒而非业务信封）；
R2 不改任何断言与产品行为，仅证据表述分层；R3 的旧材料不覆盖、新补丁以
真实前像与最终树生成，若文档再编辑则重生成并复检。验证阶梯：守卫单文件 →
六文件 → server 目录 → `pnpm check` → `--write-index` → `docs:check` →
`git diff --check` → 1934 白名单复核 + 保护面 → 两补丁预检与原字节实验；
首败/最终绿分别留仓外，不覆盖任何旧日志。
