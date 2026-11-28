---
title: W16 S7 P3「模板两写入口只读防护」实施计划
summary: swapTemplate 与 duplicateTemplate 写锁回调首部接私有共享版本门；真实 HTTP 守卫 + 受控算法回归 + 既有 13 条声明迁移；写域、步骤、验证与回滚
status: draft
date: 2026-11-11
---

# W16 S7 P3「模板两写入口只读防护」实施计划

## 1. 目标与依据

只关闭 G01 全入口写面审计（`feat/w16-s7-p3-g01-write-surface-audit`，2026-11-11 验收）
坐实的两组模板源写面（W01/W02），落实已定只读政策（ADR-0078 / D-227，
data-model.md §11.3-5；`skill-commands.md` §11.3 前半）：

- **W01**：`POST /api/template`（`swapTemplate`）实际换版分支写 `project.json`
  的 `site.preset`；
- **W02**：`POST /api/templates/duplicate`（`duplicateTemplate`）向项目
  `templates/<to>/` 树复制。

两路在**既有写锁回调的首个业务步骤**接本文件私有共享版本门：锁内用
`readProjectDocument`（`@psb/project-io` 既有公开导出）读当前盘面，非 v2 或
读不出有效文档一律 `precondition / invalid-state` 拒写；读盘抛错走既有
`ioFailure` 信封。不新增诊断 code，不改 schema、锁用途、路由、模板语义与
生产 loader。同名换版是既有零写幂等 no-op（门在锁内，no-op 分支在锁外），
保守保留其成功。

## 2. 现场与继承核验（开工已实测）

- 工作树 `E:/project/code/Photography/w16-s7-p3-template-write-guard`，分支
  `feat/w16-s7-p3-template-write-guard`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- Git status `-z -uall`：1174 项 = 126 modified + 1048 untracked，61369 B，
  SHA-256 `141145d4…533e`，与仓外 `accepted-source-status.z` 逐字节相同。
- 1941 文件完整视图逐文件核验：缺失 0、差异 0、多余 0（`git ls-files
  --cached --others --exclude-standard` 口径）。
- 保护面四树 693 文件 / 6,678,906 B，聚合 SHA `e63840ce…add9` 实算一致；
  black-gold `quarantined` / license `unknown` / 0 blocks / 0 compositions /
  0 fonts；六锚点（content.ts、package.json、pnpm-lock.yaml、family.json、
  compatibility 矩阵 `02981946…`、provenance 矩阵 `db49cb6f…`）全部一致。
- 依赖安装（`pnpm install --frozen-lockfile`）前后 package.json / pnpm-lock.yaml
  逐字节不变；TypeScript 6.0.3。
- 现有 `template.test.ts` 基线：13 passed，EXIT 0（日志见仓外
  `wtg-logs/baseline-template-test.log`）。

## 3. 当前调用链（开工重读确认）

`swapTemplate`（template.ts:123）：usage 形状门 → 锁外 `readProject`（v1-only：
坏 JSON 抛错；合法 v2 与未来版本都走 `ok:false`——`schemaVersion 2` 高于
`SUPPORTED_SCHEMA_VERSION = 1`，命中 `project.schema_too_new` Result 分支，
不抛错）→ 当前模板加载（读不出 → `invalid-state`）→ **同名 no-op 成功返回
（零写）** → 下一模板加载（`not-found`）→ `loadLayersTolerant`（v2 上被其
内部版本门拒）→ `checkSwapCompatibility`（`incompatible`）→ `withWriteLock`
回调：锁内 `readProject` → 合并 `site.preset` → `ProjectSchema.safeParse` →
`writeProject`（v1-only 写手）。

`duplicateTemplate`（template.ts:225）：from/to 形状门 → 锁外 `readProject` →
内置根缺失/源目录防穿越/`loadTemplate` 校验（`not-found`/`invalid-state`）→
`shadowsBuiltin` 计算 → `withWriteLock` 回调：目标复核（`target-not-empty`）→
`mkdir`/`mkdtemp`/`cp`/`rewriteTemplateId`/`loadTemplate` 校验/`rename` →
`onFilesWritten` → 临时目录清理。

**锁外旧 `readProject` 已把合法 v2 与未来版本挡在 HTTP 层（返修 R3 事实
勘误）**：两者的失败都走 `ok:false`（`schema_too_new` Result 分支，**不抛
错**）→ template.ts 既有 `schema` 信封；**只有坏 JSON 抛错**才经 HTTP 顶层
catch 成为 `internal / stage=http` 信封。因此守卫 HTTP 实测到的是锁外拒绝
面、**未到锁层**；锁层 `supported=1` 上限仅静态代码依据
（`resolveWritePermission` 默认 `project` 用途、
`SUPPORTED_SCHEMA_VERSION = 1`）。新门是锁内第二道防线（锁外读与锁内写之间
盘面被换的场景），受控正向由真实门放行合法 v2。

## 4. 产品改动（唯一写域：apps/studio/src/server/template.ts）

新增私有共享版本门（形状与 `contentWriteVersionGate` / `importWriteGate` 一致，
不跨模块引它们的私有实现）：

```ts
async function templateWriteVersionGate(
  root: string,
  rejectPath: string,
): Promise<StudioFailure | null> {
  let document: Awaited<ReturnType<typeof readProjectDocument>>;
  try {
    document = await readProjectDocument(root);
  } catch (error) {
    return ioFailure(error);
  }
  if (!document.ok || document.value.kind !== 'v2') {
    return preconditionFailure('invalid-state', rejectPath);
  }
  return null;
}
```

接线（各一行 + 判空，均为锁回调内**首个业务步骤**）：

1. `swapTemplate` 锁回调：门先行，拒绝 path `PROJECT_FILE_NAME`（`project.json`），
   先于锁内旧 `readProject`、合并、schema、`writeProject`。
2. `duplicateTemplate` 锁回调：门先行，拒绝 path 既有 POSIX `targetPath`
   （`templates/<to>`），先于目标复核、`mkdir`/`mkdtemp`/`cp`/`rewrite`/`rename`
   与成功通知。

导入变化：`@psb/project-io` 增加 `readProjectDocument`（既有公开导出）；
`./state.js` 增加 `preconditionFailure`（既有公开导出，import.ts 同款引用）与
`type StudioFailure`。锁外形状/读取/模板/兼容性检查顺序不动；锁回调其余逻辑
不动。

## 5. 测试改动

### 5.1 新增 `tests/unit/studio/server/template-write-guard.test.ts`

真实本地 HTTP（`startServerOnTypical`）、零产品 mock。覆盖：

1. 两路合法 v1 写请求（换版目标与当前不同且兼容 = editorial-black；复制源
   合法 = editorial-black 且目标原不存在）精确拒为 `invalid-state` + 对应
   path；全树递归原始字节 + 路径 + **目录集合**比对；原不存在 `templates/`
   的独立 root 验证 `templates/`、`.duplicate-*`、`.trash`、`.txn`、
   `.gitignore` 均不创建；既有 `templates/user-xx` 与 manifest 原字节保持。
2. 同名换版 no-op 仍 200 成功且 project.json 零字节变化；GET 清单、usage、
   not-found、incompatible（锁外原顺序）保留。
3. 三相 saved 请求（两路各自独立同服务同 root）：测试自置产品锁 → `locked`
   → 只移除自置锁 → v1 新门带 path 拒 → 同实例外部显式升合法 v2（不重新
   open）→ 重发同一请求 → **按实际观察**断言锁外旧 `readProject` 的
   `ok:false` → 既有 `schema` 信封（拒绝在锁外、未到锁层；与创建片「锁层
   拒不带 path」不同源），零写入。
4. 坏 `project.json`（两路 `internal / stage=http`，实际观察）、未来版本
   （`schema` 信封，实际观察）、真实合法 v2 项目 open 后两路行为（实际观察）
   分层记录；恢复后回到版本门拒写。OS 级读盘故障未模拟，如实标注未实跑。
5. 路由层 token / body / preset / from / to 校验与 root 未 open 的优先级保留
   在门之前。

### 5.2 新增 `tests/unit/studio/server/template-write-algorithm.test.ts`（受控）

**受控边界（文件头显著声明，不证明真实 HTTP / 真实 v2 模板写已开放）**：

- 替身 1：`withWriteLock`（`@psb/skill-cli` 模块替身，直接执行回调）——只放行
  锁权限层。证据层级（返修 R3 勘误）：真实 HTTP 里两路请求在锁外旧读取即被
  拒、**未到锁层**（守卫实测的是锁外拒绝面）；锁层 `supported=1` 上限仅静态
  代码依据（`resolveWritePermission` 默认 `project` 用途、
  `SUPPORTED_SCHEMA_VERSION = 1`），无锁层直接实测。
- 替身 2：`readProject`（`@psb/project-io` 模块替身）——v1 盘面透传
  `actual.readProject` 真实读取；合法 v2 盘面返回**预备阶段真实 v1 元数据
  视图**（磁盘还是 v1 时 `actual.readProject` 的真实读取结果），不缓存内容
  状态替代当前盘面。
- 替身 3：`loadLayersTolerant`（`@psb/skill-cli` 模块替身）——每次动态走
  `actual.loadContentTolerant` + `actual.loadAssetFiles` 真实内容读取，项目
  元数据复用预备阶段真实 v1 视图（与 work-collection-create-algorithm 同款）。
- 真实不替身：版本门（`readProjectDocument`）、`ProjectSchema`、
  `checkSwapCompatibility`、`loadPreset`/`loadTemplate`、复制/改名/校验/
  清理/原子落盘、`onFilesWritten`。
- **受控 swap 保留裁定（验收已裁，替代原「待复核」表述）**：swap 正向在合法
  v2 盘面上经真实门放行后，产品既有 `writeProject` 是 v1-only 写手，落盘即
  回到「预备期 v1 元数据 + 新 preset」的 v1 形状——这是 legacy 写径的既有
  行为，测试**显式断言**落盘结果（非静默）。该用例仅记录受控环境旧算法行为，
  不证明真实 v2 换版已开放（真实 v2 换版在产品中的既有拒绝面为锁外旧读取，
  由守卫文件实测固定），也不代表批准 v2 降版政策；生产 `writeProject` 不改、
  用例保留不删。duplicate 正向不涉 `project.json`，无此问题。

覆盖（原 13 条声明中不可达正向的全部业务断言逐项迁入）：

1. swap 正向：换版仅改 `site.preset`、其余字段深等于预备期 v1 原值、
   `ProjectSchema` 真实校验、真写盘；**不同目标连续换版**（先 editorial-black、
   后 user-xx）由真实门按当前盘面（v1）拒写（新鲜读取证据，非缓存旧状态；
   与守卫真正复用同一 saved 请求的 HTTP 三相链分列）。
2. duplicate 正向：整目录复制、`templateId` 改写、清单收录、不自动换版、
   同名遮蔽（shadowsBuiltin）、校验失败（`my-black2` → `template.duplicate_id`）
   不留半成品与临时目录、目标不覆盖（`target-not-empty`、旧模板字节不变）、
   连续复制第二条 `target-not-empty`（新鲜读取证据）。
3. v1 对照锚（即便权限层放行，真实门仍拒 v1）：swap 锚 = 锁外全链（含兼容）
   走完、锁内真实门拒 `invalid-state` + path `project.json`、盘面零变化、
   通知零调用；duplicate 锚 = 锁内真实门先于 `mkdir`，`templates/` 目录
   不被创建、盘面零变化。

### 5.3 修改 `tests/unit/studio/server/template.test.ts`

只迁实测受影响用例与准备步骤；helpers.ts 零改动。13 条声明迁移映射
（原声明 → 新归属 → 断言保持）：

| # | 原声明 | 新归属 | 断言保持 |
|---| --- | --- | --- |
| 1 | GET 清单同列 current 同源 | template.test.ts 原样保留 | 全保 |
| 2 | swap 兼容 → 真写盘 | 算法文件 §5.2-1 + 守卫文件 v1 拒写新行为 | 算法文件保留「真写盘+仅改 preset」；HTTP 层按新政策拒写（行为变化，非弱化） |
| 3 | swap 换自己 no-op 零字节 | template.test.ts 保留（no-op 目标改为当前 user-xx，不再依赖前例换版） | 200 + ok + 零字节变化全保 |
| 4 | swap 不兼容 + diagnostics | template.test.ts 保留（删去「先换回」的不可达 HTTP 写准备） | precondition/incompatible + module_not_accepted + 不写盘全保 |
| 5 | swap 未知 preset not-found | 原样保留 | 全保 |
| 6 | swap 形状不合法 usage | 原样保留 | 全保 |
| 7 | duplicate 成功整目录复制 | 算法文件 §5.2-2 + 守卫文件 v1 拒写新行为 | 算法文件全保 |
| 8 | duplicate my-black2 校验失败不留半成品 | 算法文件 §5.2-2（经真实门后走进该路径） | 全保（invalid-state + duplicate_id + 目标不存在 + 零临时目录） |
| 9 | duplicate target-not-empty 旧模板不改 | 算法文件 §5.2-2 + 守卫文件记录「门先于 target-not-empty」新顺序 | 算法文件全保业务断言 |
| 10 | duplicate 同名遮蔽 shadowsBuiltin | 算法文件 §5.2-2 | 全保 |
| 11 | duplicate 源不存在/非内置 not-found | 原样保留 | 全保 |
| 12 | duplicate usage 不拼路径 | 原样保留 | 全保 |
| 13 | strict-swap 随工作目录清理 | 原样保留 | 全保 |

文件头补迁移说明；真实计数按实际运行对账，不人为固定目标数。

### 5.4 文档

新增本计划、`w16-s7-p3-template-write-guard-evidence.md`（证据与边界）、
`w16-s7-p3-template-write-guard-handoff.md`（交接）、
`docs/records/2026-11-11-w16-s7-p3-template-write-guard-工作树手记.md`；
ROADMAP 仅 §2 本片段与 §4.5 本片一句；docs/README.md 仅由
`node scripts/check-agent-docs.mjs --write-index` 生成。

## 6. 红绿与验证命令

命令形态（cwd 固定本树）：
`E:/software/develop/envs/nodejs-24.11.1/node.exe E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js <args>`。

1. 基线（已跑）：`exec vitest run tests/unit/studio/server/template.test.ts`
   → 13 passed，EXIT 0。
2. 红测（旧实现）：新守卫 + 新算法两文件定向
   `exec vitest run tests/unit/studio/server/template-write-guard.test.ts tests/unit/studio/server/template-write-algorithm.test.ts`
   → 预期红（守卫两路拒写断言、零写断言、算法两锚失败），保留原始红日志；
   若夹具/断言缺陷致首败，保留首败、单列修复后另跑干净红。
3. 实现后同命令 → 全绿；再定向组合算法 + 原 template 文件。
4. `exec vitest run tests/unit/studio/server` 全目录。
5. `check`（= typecheck + lint + 格式 + 全量单测）。
6. `node scripts/check-agent-docs.mjs --write-index`；`exec prettier --write`
   仅本片写域文件；文档门禁与测试串行。
7. `git diff --check`。
8. 保护面开工/收尾各复算（693 文件聚合 `e63840ce…add9`）；收尾 1941 清单
   逐文件核验。

## 7. 逻辑提交切片（本轮不提交）

1. 产品门 + 守卫测试（红→绿同命令对）。
2. 算法受控回归 + template.test.ts 迁移。
3. 文档与 ROADMAP 两处 + 索引。

## 8. 回滚

精确 `rollback.patch`（真前像 → 最终树，仅本片 hunk 与新增文件）：真实树
`git apply --reverse --check` EXIT 0；仓外完整副本（`core.autocrlf=false`）
实际逆向恢复前像、正向重放逐字节一致。四将改文件真前像已存仓外
`wtg-logs/preimages/`（template.ts `2d191dfd…2671`、template.test.ts
`1a79e6c9…85f5`、ROADMAP.md `31f98f02…a9e8`、docs/README.md
`91256d98…4a3`）。新增文件（守卫/算法/三文档/手记）逆向即删除。

## 9. 边界与不代裁

- 不开放真实 v2 模板写权限；不改生产 loader、路由、schema、锁用途、
  state.ts/content.ts/import.ts、helpers.ts、packages/*。
- 不裁 Q03/P-A/G09/Q08/Q01；CLI W03/W04 另片；不宣布 G01/S7/W16 关闭或
  生产放行。
- 源树 `w16-s7-p3-g01-write-surface-audit` 只读；不建协调锁。
- swap 受控正向的 legacy 写径降版为显式断言非静默（§5.2），已在本计划
  声明，交主对话复核。

## 10. 验收返修计划（2026-11-11，同树同对话）

主对话验收暂不通过，findings 与返修令在仓外
`%TEMP%\wtg-acceptance-20261111\`（快照 1947 文件 / 1182 项 / status 61807 B /
SHA `4e812a10…81079`，与本树开工实测逐字节一致，无漂移）。返修写域仅七文件
（四文档＋ROADMAP＋README＋算法测试注释），产品与其余测试冻结；不增仓内文件。

### 10.1 R1 计数勘误

终态逐文件例数实测：守卫 24、受控算法 9、`template.test.ts` 8（两新增合计
33、三文件 41；全量 214 文件 3127 passed + 1 skipped）。修正 evidence / handoff /
ROADMAP §2 与 §4.5 / 手记中「守卫 20 / 算法 13」的终态数字为实测值；历史
时点数字（各红绿日志内的计数）不改、不覆盖。

### 10.2 R2 红绿归因勘误 + 隔离同源红绿补证

1. 逐项复核 `red-clean.log`（不照抄 findings）：其中「换版路：合法换版请求
   同样零副作用（templates/ 仍不存在）」为**夹具准备失败**——该准备删除了
   当前 user-xx 模板，锁外「当前模板读不出」先回 invalid-state（无 path），
   未到新门；同例在 `green-guard-algo.log`（32P/1F）同样失败，直至守卫最终
   版把 preset 指向内置 full-frame 才转绿。三相复制 phase3 的失败为旧实现
   phase2 真写盘的**继承后果**（guard-copy 已存在），非独立缺门断言。干净红
   不得再称「13 项全为缺门」。
2. 首跑 `red-original.log` 的 16 failed 按**互斥分类**逐例归因（复验返修
   F1 勘误，映射回执 `%TEMP%\wtg-reacceptance-20261112\f1-red-original-mapping.json`）：
   直接缺门 11（序号 1、2、3、4、5、6、7、10、11、12、14）+ 夹具准备失败 1
   （序号 8，初版准备删当前 user-xx 后锁外先拒无 path、未到门）+ 断言缺陷 4
   （序号 9、13、15、16）= 16；序号 15 首败在信封期望（断言缺陷），后续
   guard-copy 存在是另一继承后果，不计入互斥首次失败统计。原「13 缺门 + 4
   断言缺陷 − 1 重叠」口径漏列序号 8 的夹具失败，已废弃不再使用。
3. **隔离同源红绿补证**：用最终测试源（守卫代码/断言不改；算法文件仅 R3
   注释变更）在仓外**隔离普通目录副本**完成红绿——副本整树复制（不含
   node_modules / .git / tests/.tmp），`pnpm install --frozen-lockfile` 于副本
   内安装（@psb/* 全部解析到副本内源码，不回原工作树）；红态仅将副本
   `template.ts` 换为仓外已核验真实前像（`wtg-logs/preimages/`，
   SHA `2d191dfd…2671`＝继承清单原值，并核实前像→当前 diff 仅本片产品
   hunk）；固定两测试源 bytes/SHA 后红绿命令完全相同，保存完整日志、退出码
   与逐例归因；随后副本恢复当前 `template.ts` 同命令全绿。夹具失败单列；
   生产树文件不切换、不覆盖；修正若涉及允许域外文件即停止报告。

### 10.3 R3 事实与证据层级同步

1. plan §3（:47-64 等）与全片文档检索纠正合法 v2 拒绝事实：锁外旧
   `readProject` 返回 `ok:false`（`schema_too_new` Result 分支）→ 模板函数
   回既有 `schema` 信封；**只有坏 JSON 抛错**才经 HTTP 顶层 catch 成为
   `internal / stage=http`。
2. algorithm 文件头与 plan §5.2 不得称「锁层对 v2 的拒绝由守卫无 mock
   固定」：当前请求在锁外读取即被拒、未到锁层；锁层 `supported=1` 行为仅列
   静态代码依据（`resolveWritePermission` 默认 `project` 用途、
   `SUPPORTED_SCHEMA_VERSION = 1`），除非另有直接实测。
3. plan「同请求紧随重发」改为「不同目标连续换版的新鲜读取证据」（算法先
   editorial-black、后 user-xx），与守卫真正复用同一 saved 请求的 HTTP 三相
   链分列。
4. **受控 swap 保留裁定落实**：保留受控正向与 legacy 落盘精确断言；明确其
   仅记录受控环境旧算法行为，不证明真实 v2 / HTTP 换版开放，也不是 v2 降版
   政策批准；不改生产 `writeProject`、不删用例、不再留作待拍板项。

### 10.4 返修步骤与自检

1. 七文件真前像＋SHA 已存 `%TEMP%\wtg-acceptance-20261111\repair-preimages\`。
2. 本节返修计划先行落盘（本条即自检记录：写域七文件、无新增仓内文件、
   产品 diff 不动、旧日志不覆盖）。
3. R3 算法注释修正 → 冻结守卫/算法两测试源 bytes/SHA → 隔离副本装依赖 →
   红态（前像 template.ts）同命令红＋逐例归因 → 恢复当前 template.ts 同命令
   绿。
4. 四文档＋ROADMAP 两处 R1/R3/裁定修正 → 索引脚本重生成 README → prettier
   仅写域 → 三文件定向复跑 + `pnpm check` 全量复跑（算法注释变更后门禁须
   重过）→ `docs:check`、`git diff --check`。
5. 重封：生成**新名**回滚补丁（`rollback-r2.patch`，真前像 → 返修后终树）
   并在仓外副本双向实验（旧 `rollback.patch` 与全部旧日志保留）。
6. 收尾核验：1947 视图逐文件（缺失 0、白名单外漂移 0——白名单仍为四文件，
   算法测试属本片新增集）、保护面 693 聚合与六锚点、HEAD 不变、状态增量
   解释，交主对话复验。

### 10.5 验证命令清单（返修轮）

命令形态同 §6；串行执行；真实命令、EXIT、计数全留仓外
`%TEMP%\wtg-logs\repair\` 日志：三文件定向、server 目录、`pnpm check`、索引
脚本、`docs:check`、`git diff --check`、隔离副本红/绿同命令、新回滚补丁双向
实验、1947 收尾核验。

## 11. 复验返修计划（2026-11-12，仅 F1：首跑历史归因）

2026-11-12 主对话独立复验：R1、R3、终态同源红绿均已闭合；唯一未闭合项
**F1 [P2]**——首跑 `red-original.log` 归因仍用「13 缺门 + 4 断言缺陷 − 1
重叠 = 16」，漏列该日志第 8 项自身的夹具失败（与 `red-clean.log` 第 8 项同
因：删除当前 user-xx 模板后锁外先回 invalid-state 无 path、未到新门，有门
版本也失败，不能列入缺门真红）。

返修口径（逐项核对 `red-original.log` 16 条 FAIL、按各用例**实际首先失败的
断言**做互斥分类，映射回执在仓外
`%TEMP%\wtg-reacceptance-20261112\f1-red-original-mapping.json`）：

- 直接缺门 11 项：FAIL 序号 1、2、3、4、5、6、7、10、11、12、14；
- 夹具准备失败 1 项：序号 8（无 templates/ 换版路，初版准备）；
- 断言缺陷 4 项：序号 9（body 信封）、13（换版升 v2 信封）、15（复制升 v2
  信封）、16（真实 v2 信封）；其中序号 15 首败在 internal/schema 信封期望，
  后续 guard-copy 存在是另一继承后果，不计入互斥首次失败统计；
- 合计 11 + 1 + 4 = 16（不使用重叠式；如需重叠式则应为 12 缺门相关 + 4
  断言缺陷 + 1 夹具 − 1 重叠 = 16，且不得再写 13 缺门）。

返修步骤（自检：写域仅六份现有文档、产品与全部测试冻结〔算法注释本轮也不
改〕、不新增仓内文件、旧日志与旧回执保留）：

1. 六文档真前像＋SHA 已存
   `%TEMP%\wtg-reacceptance-20261112\f1-preimages\`（本条即先行落盘自检）。
2. evidence 首跑段、手记第三节、plan 本节改用互斥分类并引用映射回执。
3. 门禁：文档格式、索引脚本、`docs:check`、`git diff --check`、全量
   `pnpm check` 一次（现有 214 文件 3127 passed + 1 skipped；无需定向与
   server 复跑，主对话已独立实跑且源码冻结）。
4. 收尾核验：1947 快照缺失/新增 0、差异限六文档、产品与全部测试 SHA 保持、
   HEAD 与 status 条目集不变；保护面与六锚点不变。
5. 重封：以**新名称**从真实原切片前像重封完整模板片回滚补丁（含本轮，
   `rollback-r3.patch`，不覆盖 `rollback.patch` / `rollback-r2.patch`）；
   真实树 `git apply --reverse --check` EXIT 0；仓外独立普通目录副本
   `core.autocrlf=false` 实际逆向恢复原四文件前像、移除六新增，正向重放
   终态字节一致；回执含路径 / bytes / SHA / 生成时间 / EXIT / 终态视图。
   仓内不嵌自身 SHA；封存后再改须重新封存。
