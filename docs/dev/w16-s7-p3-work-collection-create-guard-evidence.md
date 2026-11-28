---
title: W16 S7 P3「作品与合集创建只读防护」证据
summary: 红绿命令与原日志、信封实测、真实/双层受控/代码证据边界、断言迁移对照、保护面与回滚预检
status: draft
date: 2026-11-10
---

# W16 S7 P3「作品与合集创建只读防护」证据

仓外工作区：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-guard-exec/`
（全部日志、前像与回滚补丁都在这里，仓内只落计划/证据/交接/手记四份文档）。

## 1. 开工继承核验（实测，不照抄回执）

- 分支 `feat/w16-s7-p3-work-collection-create-guard`、HEAD
  `ef29e08581c124ae2ff48f40c2bfced289c624a0` 实测一致；仓库根无 `.lock`、
  无 keeper/heartbeat（开发协调锁未使用）；
- `git status --porcelain -uall` 实测 1161 项 = 126 modified + 1035 untracked；
  `git ls-files` 893 + untracked 1035 = 1928 文件；
- 回执 `accepted-source-manifest.json` completeView 1928 文件逐文件 bytes +
  SHA-256 实测 **0 缺失 0 漂移 0 多余**（脚本
  `scripts/verify-baseline.mjs`，日志 `baseline-verify.log`）；
- 保护面（`apps/site-runtime` 下 block-adapted / block-drafts / design-exports /
  style-families 四树）实测 693 文件 / 6,678,906 字节 / 聚合 SHA
  `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`
  （`fingerprint.mjs`，日志 `fingerprint-open.log`）；
- `black-gold` family.json（716 B / `cc5d0e81…a6f6`）、兼容矩阵（`02981946…d52b`）、
  provenance 矩阵（`db49cb6f…242f5`）、`package.json`（930155f1…481b）、
  `pnpm-lock.yaml`（b0433ec6…f3ad）开工 SHA 与回执一致；
- `pnpm install --frozen-lockfile` EXIT 0，装后两文件字节与 SHA 逐字不变
  （`pkg-lock-{before,after}-install.txt` diff 为空），零新增依赖；
  TypeScript 6.0.3、vitest 5.0.5（install 输出确认）。

## 2. 拟改文件前像（仓外）

**路径勘误（验收返修 R3，2026-11-10）**：切片七份前像实际位于
`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-guard-exec/preimg/`；本文与
旧回执 `rollback-receipt.json` 原写 `…/preimages`，该目录不存在——以 `preimg/`
为准（旧回执按验收要求保留不覆盖、不以此勘误改写；前像文件未移动/重命名）。
主对话已逐份实读核对 SHA 正确。返修轮前像另存独立目录
`…/w16-s7-p3-create-guard-exec/repair-preimg/`（回执
`repair-preimages-receipt.json`）。

`preimg/` 七文件（开工原始字节 + 全量 SHA，回执 `preimages-receipt.json`，
其中 `preimages.dir` 字段为勘误前旧值、以本节路径为准）：

| 前像 | 字节 | SHA-256 |
| --- | --- | --- |
| apps_studio_src_server_content.ts | 67,446 | 72a1ab667ed822dc333d538a70e3af07b76ed982080c14f411b59052f85a0de9 |
| tests_content-write.test.ts | 57,692 | 296552d607dd30337410790a7596dcfcf2034ad051679e80f74a401199f99666 |
| tests_collection-write.test.ts | 6,459 | d946b31437952a46cc05e2a8f4f85b270eb8d0dd0013f93c3f2b5802ac4004a9 |
| tests_collection-tree.test.ts | 12,644 | e3f31f6cb84637b3daee6ead1664bce93a0a9d977efb87ed69a81960c8716c62 |
| tests_work-collection-delete-guard.test.ts | 31,996 | e7afde6f8648bd2ebc0bc180b09de29457f484e54928751bf7680e36d5108ee1 |
| docs_ROADMAP.md | 505,468 | a6d621d8177dbe2706b364969aa2c7f99a7a0edddf53399526fc898b7138f0e7 |
| docs_README.md | 63,668 | ab761bc1ef7227f7b31b9aa10e1b74d3c1d8650b2658ea13ea72cb1b11d3a72d |

## 3. 红测（旧实现下，唯一新守卫文件）

命令：`node node_modules/vitest/vitest.mjs run
tests/unit/studio/server/work-collection-create-guard.test.ts`（显式 Node 入口
`E:/software/develop/envs/nodejs-24.11.1/node.exe`）。
日志：`red-guard-run1.log`，**EXIT 1，13 failed / 10 passed**。

逐条归类（全部为「旧实现缺门」的预期红，无夹具或断言缺陷；首败不覆盖）：

1. 建单图作品 → 实际创建成功（ok:true）——缺门；
2. 建组照（缺省 cover）→ 实际成功——缺门；
3. 建组照（显式 cover）→ 实际成功（旧实现 cover 校验通过后落盘）——缺门；
4. 引用不存在 asset → 实际走旧业务 not-found——缺门（门内业务检查不可达）；
5. 建根级合集 → 实际成功——缺门；
6. 建子合集（parentId 指向 DC001）→ 实际成功——缺门；
7. 建子合集（parentId 不存在）→ 实际走旧业务 not-found——缺门；
8. 作品路空目录项目 → 实际创建成功（`content/works/<id>.md` 新文件使树比对失败）——缺门；
9. 合集路空目录项目 → 实际创建成功——缺门；
10. 坏 project.json → 实际 `internal`（旧链路 `loadLayersTolerant` 内
    `readProject` 抛 `ProjectFileError` 未接住、由请求入口 catch 回传输层信封），
    期待门的 `env/io-error`——缺门（与计划 §10 代码推断一致）；
11. 未来版本恢复 v1 后重试期待带 path 的 invalid-state，实际进入旧业务创建
    成功——缺门（未来版本换盘后锁层无 path 拒绝的部分在旧实现下本来成立）；
12. 作品路锁链「只释放测试自置锁后同请求」→ 实际创建成功——缺门；
13. 合集路锁链同上 → 实际创建成功——缺门。

10 项通过均为门之前或锁层路径（路由 usage 4、root 未 open 1、locked 2、
升 v2 仍拒 2、真实 v2 1）——与守卫的「优先级保留」断言一致。

## 4. 实现（唯一产品写域 content.ts）

- `createWorkInsideLock` 首个业务步骤（`loadLayersTolerant` 之前）接
  `contentWriteVersionGate(root, PROJECT_FILE_NAME)`（= `project.json`）；
- `createCollectionInsideLock` 首个业务步骤接
  `contentWriteVersionGate(root, COLLECTIONS_INDEX_REL)`
  （= `content/collections.json`）；
- 门注释「作品/合集创建不在门内，另片处理」一句最小同步为本片收口事实；
  七个既有调用点、门实现、判断顺序、信封零改动；
- 未新增诊断 code，未改 root 判空、路由、锁用途、schema、原子写、事务、
  回收区、生产 loader。

## 5. 绿测与阶梯（全部原日志分文件留仓外，不覆写）

| 命令 | 日志 | 结果 | EXIT |
| --- | --- | --- | --- |
| 守卫同命令（实现后） | green-guard-run1.log | 23 passed | 0 |
| 受控算法 run1（本测试计数口径缺陷） | algo-run1.log | 11 passed / 1 failed | 1 |
| 受控算法 run2 | algo-run2.log | 12 passed | 0 |
| 六文件定向组合 | targeted-run1.log | 6 文件 102 passed | 0 |
| tests/unit/studio/server 目录 | server-dir-run1.log | 37 文件 358 passed | 0 |
| `pnpm check`（中途三轮修正见 §6） | pnpm-check-final2.log | 212 文件 3098 passed + 1 skipped | 0 |
| `--write-index` | write-index-run1.log | 规则 1–10 全过 | 0 |
| `pnpm docs:check` | docs-check-run1.log | 10 规则全过 | 0 |
| `git diff --check` | （命令行） | 无输出 | 0 |

计数对账（精确）：基线 210 文件 3072 passed + 1 skipped − 移出 9
（content-write 5 + collection-write 3 + collection-tree 1）+ 新增守卫 23 +
新增受控 12 = **3098 passed + 1 skipped**；文件 210 + 2 = **212**。
delete-guard 两处数据准备原地替换，用例数零变化。本片涉及文件无 it.each。

## 6. 中途修正（本测试自身缺陷，非产品问题）

1. 受控算法 run1「连续创建」断言 loader 调用数 2 实得 6：root 路径同名复用，
   全局调用记录跨用例累积——加 `resetLoaderCallsFor`（用例开始清本 root 历史），
   属测试计数口径修正（algo-run1.log 保留首败）；
2. lint：未用导入 `writeFile` / `writeFrontMatter`、多余类型断言两处
   （`pnpm-check-run1.log`）——删未用导入、收紧 hoisted 类型
   （`SkillCliActual | null`）；`pnpm-check-run2.log` 的 tsc
   `...actual` 展开报错——展开处补 `as Record<string, unknown>`；
   eslint --fix 后 hoisted 字段 `null as unknown` 被规整为 `null`，
   `h.actual` 赋值处补必要断言（`pnpm-check-run3.log`）；
3. prettier：delete-guard 直写准备段格式（`pnpm-check-final.log`）——
   `prettier --write` 单文件修复。

## 7. 信封实测（真实 HTTP，零产品 mock）

- v1 两路拒写：`{ ok:false, errorKind:'precondition',
  precondition:{ reason:'invalid-state', path:'project.json'（作品）|
  'content/collections.json'（合集）} }`——七种合法创建（单图 / 组照缺省 /
  组照显式 cover / 缺资产 / 根级 / 子合集父存在 / 子合集父不存在）全部带 path；
- 坏 project.json：实测 `env` + `params.reason:'io-error'`（门内
  `readProjectDocument` 抛 `ProjectFileError` → 既有 ioFailure）；损坏盘面
  原字节保留；恢复 v1 原字节后重试回到带 path 的版本门拒绝。**坏 JSON 解析
  抛错已由真实 HTTP 验证；OS 级读盘故障未模拟；通知顺序为代码依据**
  （门返回早于 `deps.onFilesWritten` 语句）；
- 未来版本（99）：锁层拒绝 `precondition` **恰为 `{ reason:'invalid-state' }`
  无 path 键**（toEqual 精确断言）；恢复 v1 后带 path；
- 真实 v2（外部显式升版 + open）：两路同上锁层拒绝无 path，盘面 v2 保持、
  零写入——「不开放 v2 创建」的现状固定，不裁决 Q03；
- 锁链三步（两路各自独立实例，saved 请求 method/URL/body/headers 完全相同）：
  测试自置产品锁 → `locked`（pid/host/mode 快照）；只释放自置锁 → v1 新门
  带 path 拒绝；同实例外部升合法 v2（不重新 open）→ 重发同一请求 → 仍锁层
  拒绝（无 path 精确断言）——同请求升版证明判定按当前盘面（无 open 缓存），
  不夸成锁内竞态实测；
- 路由 usage 优先级（先于门）：缺 token → 401 `reason:'token'`；body / kind /
  assetId / members / name / parentId 类型 → usage（arg 指明参数）；root 未
  open → `precondition / not-a-project`；真实锁冲突 → `locked`；
- 零副作用：全树递归路径集合 + 逐文件原始字节前后相等；原本不存在的
  `.trash` / `.txn` / `.gitignore` 显式断言不被创建（两独立项目）；预置
  `.trash/manifest.json` 原字节保持；`project.json` / schemaVersion / 素材 /
  作品 / 合集 / 页面不变；`GET /api/state` counts 拒写前后相等；
  快照在 HTTP 返回且 `.lock` 消失后采集；
- ID 与通知的取证口径三层分列（验收返修 R2 收窄表述，不改断言）：
  **真实 HTTP** 只证明信封未返回 `value.id`、counts 不增长、原文件/路径
  不变——HTTP 层没有 `newId` 调用计数或通知事件观测（未直接监听通知事件）；
  **双层受控 v1 对照锚**直接证明 `idCalls` / `written` 收集器与 loader 替身
  零调用（受控文件运行证据）；**门先于 `newId` / `onFilesWritten`** 由产品
  调用链支持（content.ts 两处门调用为 InsideLock 首个业务步骤）。OS 级读盘
  故障未模拟。

## 8. 双层受控边界（受控算法文件自证）

- 文件头、describe 名、用例名均标注「替身锁 + 版本适配 loader」两层受控；
- 替身只覆盖 `withWriteLock`（直接执行回调）与 `loadLayersTolerant`（动态
  `actual.loadContentTolerant` / `actual.loadAssetFiles` 每次重读盘面 + 预备
  阶段真实 v1 项目元数据复用），其余导出 spread 原样；不 mock 门、schema、
  原子写、通知；不静态缓存 collections/works；不运行中降版 project.json；
- 不证明真实 HTTP 或真实 v2 创建可达（真实链路 v2 由守卫文件锁层拒绝固定），
  不裁决 Q03，不改生产 loader（`packages/skill-cli` 零改动）；
- v1 对照锚：同一替身之下纯 v1 夹具两路仍 `invalid-state` + 各自 path，
  **loader 替身调用计数 0**（门先于 loader 的真实代码证据）、newId 零消耗、
  `onFilesWritten` 零回调、零写入、无 `.trash`；
- 新鲜读取证据：同一受控 root 连续创建 order 1、2，loader 替身调用计数 2。

## 9. 断言迁移对照（逐条对账，不删断言、不 skip、不放宽）

| 原文件（移出用例） | 原断言要点 | 受控去向（全部保留） |
| --- | --- | --- |
| content-write：建单图作品 | ULID 形状、createdAt、title 取素材名（旷野）、正文空、customFields []、works +1 老文件不动、GET 读回 body '' | 算法「建单图作品」（readWorkContent 直调替代 HTTP GET，body/frontmatter 断言同值） |
| content-write：建组照 | 未命名组照、members 有序、coverAssetId null、sceneNotes {} | 算法「建组照」 |
| content-write：coverAssetId 属于 members | cover 原样落盘 | 算法「coverAssetId 属于 members」 |
| content-write：coverAssetId 不属于 members | cover-not-in-members、零写入 | 算法同名用例（+零回调零 newId） |
| content-write：引用不存在的 asset | not-found path content/assets.json、不写文件 | 算法同名用例（+零回调零 newId） |
| content-write：kind/assetId/members 类型 | usage arg 断言 | 留原文件 v1 实例；守卫文件再固定一次（路由层在门之前） |
| collection-write：根级合集 | order 1（夹具根级 0+1）、六字段 toEqual | 算法「根级合集」 |
| collection-write：子合集 | parentId 挂父、order 1（河岸子集 0+1） | 算法「子合集」 |
| collection-write：parentId 不存在 | not-found path 索引、索引不动 | 算法同名用例（字节级不变） |
| collection-write：name 类型 | usage name | 留原文件 v1 实例 |
| collection-tree：建两条根级合集 | order 1、2（同级最大+1 连续创建）、夹具根级 0 不变 | 算法「连续创建」（同 root 新鲜读取 + loader 计数 2） |
| delete-guard：删本可删除的作品 | 创建路由前置（HTTP 建后删） | 直写合法作品文件（ULID 常量 + writeFrontMatter）；删除请求、快照、manifest、计数、path、盘面 v1 断言逐条保持 |
| delete-guard：删本可删除的合集 | 创建路由前置 | 直改 collections.json 追加叶子；其余断言保持 |

守卫文件新增覆盖（非迁移，另列）：业务条件被门先拒四例（显式 cover / 缺
资产 / 父不存在 / 父存在子合集）、空目录三路径、坏 JSON、未来版本、锁链三步、
真实 v2、usage 优先级、root 未 open。

## 10. 保护面后检（收尾复算）

- 保护面四树 693 文件 / 6,678,906 字节 / 聚合 SHA
  `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`——不变；
- `black-gold` family.json / 兼容矩阵 / provenance 矩阵 / package.json /
  pnpm-lock.yaml 收尾 SHA 与开工一致（零格式化、零依赖变化）；
- 继承视图：1928 文件逐文件复核，差异仅本片写域白名单（见 handoff §清单）。

## 11. 回滚材料预检

见 [交接](w16-s7-p3-work-collection-create-guard-handoff.md) §回滚——补丁在
全部文档定稿后生成，`git apply --reverse --check` 全量实测 EXIT 0，SHA、字节数、
生成时间与预检输出记录于仓外回执
`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-guard-exec/rollback-receipt.json`
（仓内不嵌自身 SHA）。
