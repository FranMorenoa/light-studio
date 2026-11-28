---
title: W16 S7 P3「v1 导入写入口只读防护」实施计划
summary: 只在 applyImport 锁内加一个 import.ts 私有版本门，v1 项目对 POST /api/import/apply 一律 precondition/invalid-state 拒写且零副作用；v2 继续被默认锁用途拒绝；正向导入算法迁入受控允许环境回归
status: draft
date: 2026-11-10
---

# W16 S7 P3 · v1 导入写入口只读防护 · 实施计划

> 任务书：主对话本轮指令（与仓外回执 `next-stage-prompt.txt` 同文）。本文件先于任何实现落盘，含自检记录；执行中发现偏差回写 §10。

## 1. 目标与边界

**目标**：关闭盘点矩阵（`docs/dev/w16-s7-p3-compatibility-matrix.json`）G01 中素材导入写面——`POST /api/import/apply` 在 v1 项目下对全部合法请求（`createWorks` true/false、缺 `content/assets.json` 的首次导入、空批次、全重复批次等）一律拒写且零副作用（ADR-0078 / D-227，`data-model.md` §11.3-5/6）。`POST /api/import/scan` 与其他只读链路继续可用。

**明确不做**（继承现场事实，不裁决 Q03）：

1. 不开放 v2 导入：`applyImport` 继续用默认 `withWriteLock` 用途（`purpose='project'`，`SUPPORTED_SCHEMA_VERSION=1`），真实 v2 与未来版本仍被既有锁层拒绝；不把「外部升 v2 后真实 HTTP 必成功」写成目标或断言。
2. 不给 apply 改 `block-project` 用途，不改产品锁、锁判定与读写权限实现（`project-layout.md` §16 没有授予导入这些权限）。
3. 不重写导入算法、去重、元数据、`createWorks`、缺索引按空表、缩略图与后台补齐语义；不新增诊断 code；不改异步任务策略；不改事务。
4. 不改 `content.ts` / `state.ts` / `routes.ts`、`packages/*`、`helpers.ts`、其他已验收守卫、冻结规格 / ADR 正文、生产 registry、保护资产、依赖、性能脚本或阈值。
5. 不提交、不合并、不推送；不运行 E2E / 桌面 / 视觉 / 构建 / 性能 / 字体 / 导出任务。
6. 发现范围外真实缺陷：保留证据并报告，不自行扩写。

## 2. 现场结论（2026-11-10 实测）

| 项 | 实测 |
| --- | --- |
| 分支 / HEAD | `feat/w16-s7-p3-import-write-guard` / `ef29e08581c124ae2ff48f40c2bfced289c624a0`，与任务书一致 |
| status | `--porcelain=v1 -z --untracked-files=all` 实测 1143 项 = 122 ` M` + 1021 `??`，与回执逐条 0 差异 |
| 完整视图 | `git ls-files --cached --others --exclude-standard` = 1914 文件；逐文件 bytes+SHA-256 与回执 `completeView` **0 处不匹配**（中文文件名的引号转义仅显示差异） |
| 工具链 | Node v24.11.1；`pnpm install --frozen-lockfile` EXIT 0；TS 6.0.3；`package.json` = `930155f1…`、`pnpm-lock.yaml` = `b0433ec6…` 装前后一致 |
| 基线测试 | 既有 `import.test.ts` 16 passed，EXIT 0（改动前基线） |
| 保护面 | 四棵保护树（design-exports 315 / block-drafts 101 / block-adapted 272 / style-families 5）= 693 文件 / 6,678,906 B，开工聚合 SHA `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`，与交接值一致（前像已存仓外） |
| 历史矩阵 | `w16-s7-p3-compatibility-matrix.json` = `02981946…`、`w16-s7-p4-provenance-audit-matrix.json` = `db49cb6f…`，只读 |
| Q03 | 矩阵 `openQuestions[Q03]`：v2 写入面是否含素材导入、作品/合集管理——未裁决；现状「这些路径未带 block-project 用途，在 v2 被版本门拒绝；无测试」。本片补的就是这个「无测试」 |
| 锁层语义 | `packages/project-io/src/lock.ts` `resolveWritePermission`：默认用途 `supported=1`，版本 >1 → `blockedBy:'version'`；`skill-cli` `failureForPermission` 把它映射为 `precondition / invalid-state`（**不带 path**）。坏 `project.json` 时 `readSchemaVersion` 返回 null → 锁放行，由门内决定 |
| 项目文档读取 | `readProjectDocument`：读不了 / JSON 坏 → **抛 `ProjectFileError`**（门内接住走 `ioFailure` → `env/io-error`）；版本高于 `LATEST_SCHEMA_VERSION` → 返回 `!ok` + diagnostics（门内 `!ok` 分支 → `precondition / invalid-state`） |
| typical 夹具 | `schemaVersion: 1`（v1）；既有 apply 正向用例全部跑在 v1 上，受新政策影响需迁移 |
| 前序切片 | `content.ts` `pageLifecycleWriteGate`（锁内首行、私有 helper、不跨模块引私有门）为同形先例；守卫测试模板：全树递归快照、`waitForLockRelease`、同请求保存重发、锁冲突三步 |

## 3. 产品改动（唯一文件：`apps/studio/src/server/import.ts`）

在 `applyImport → withWriteLock → applyInsideLock` 链内加版本门，位置 = **`applyInsideLock` 函数体第一行**——先于 assets 索引读取、源文件 stat/哈希/图片解码、复制、目录创建、ID 生成、`assets/works/public` 写入与 `onFilesWritten`。判定用**这次锁内**的 `readProjectDocument(root)`，不依赖 open 缓存。

新增本文件私有 helper（语义与 `content.ts` 的 `pageLifecycleWriteGate` 一致但不共享实现——不跨模块引私有门）：

```ts
async function importWriteGate(root: string): Promise<StudioFailure | null> {
  let document: Awaited<ReturnType<typeof readProjectDocument>>;
  try {
    document = await readProjectDocument(root);
  } catch (error) {
    return ioFailure(error);            // 读盘抛错 → 既有 env/io-error 信封
  }
  if (!document.ok || document.value.kind !== 'v2') {
    return preconditionFailure('invalid-state', 'project.json');  // 非 v2 / 读不出 → 版本拒绝
  }
  return null;
}
```

- 导入面只加一行 `import { readProjectDocument } from '@psb/project-io'`（该导出已存在）。
- 失败信封与 path 口径：导入没有「目标实体相对路径」可指（id 尚未生成、目录是项目外路径），统一用 `project.json`，与建页用例同款。
- `root=null`、路由层 token / body 校验（usage）优先级、锁冲突（locked）优先级全部保留：门在锁内、在路由校验之后，`locked` / `usage` 都先于门触发。
- 真实请求在门前 / 锁层被拒时，不会触发后台补齐（`scheduleVariantCompletion` 只在 `applied.ok` 时调用）、成功通知（`onFilesWritten` 只在写盘后调用）或保存计数——这两条是**代码路径依据**，本轮未对通知做直接事件观测，按实情记录。

## 4. 测试改动

### 4.1 新增 `tests/unit/studio/server/import-write-guard.test.ts`（真实 HTTP，无产品 mock）

全部走 `startServerOnTypical`（真实本地 HTTP + 隔离临时项目），复用 page-lifecycle 守卫测试的快照与请求重发模式：

1. **v1 拒写 + 零副作用（独立实例）**：`createWorks:true` 正常批次、`createWorks:false`、缺 `content/assets.json` 首次导入、空批次 `files:[]`、全重复批次——信封一律 `{ ok:false, errorKind:'precondition', precondition:{ reason:'invalid-state', path:'project.json' } }`；全树递归路径集合 + 逐文件原始字节前后零变化（`waitForLockRelease` 后采集）；预置合法 `.trash/manifest.json`（`[]`）字节保持；`assets/originals`、`content/works`、`.gitignore`、`.txn` 不被创建；`/api/state` 计数不变；`project.json` 盘面仍 v1（拒写不隐式升版）。
2. **路由层校验保留（门之前）**：缺 token → 401；body 非对象 / `directory` 空串 / `files` 非字符串数组 / `createWorks` 非布尔 → usage。这些在旧实现上也绿，是可达路径的回归锚。
3. **坏 `project.json`（独立实例）**：按真实观察信封记录（预期门内 `ioFailure` → `env/io-error`），零写入、损坏字节原样保留；恢复原始 v1 字节后回到版本门拒写。
4. **未来版本 `schemaVersion=99`（独立实例）**：锁层拦截，`precondition / invalid-state` **不带 path**（如实记录「不命中门内分支」）；零写入；恢复后回到带 path 的版本门。
5. **锁冲突与同请求恢复（独立实例）**：测试自置产品锁 → `locked`（零写入）→ 只删自置锁 → 同一保存请求 → v1 版本门拒写 → 同实例外部显式换 v2 文档（`writeProjectV2`，不重新 open，URL/body/headers 不变）→ 重发同一请求 → **仍被拒**（按实际锁层形状断言）且全树零写入。这一条是「不开放 v2」的固定证据：与页面生命周期不同，导入在同请求升 v2 后不转成功。
6. **真实 v2 项目现状（独立实例）**：外部准备合法 v2 文档 → open → apply 按实际锁层结果断言拒写 + 全树零变化；同一实例 `POST /api/import/scan` 继续可用（只读链路保持）。

「拒绝先于读外部图片」只有代码路径证据（门是 `applyInsideLock` 第一行），按实情标注，不做不可靠的读侧探针。

### 4.2 调整 `tests/unit/studio/server/import.test.ts`（只迁受政策影响用例）

- **移走（迁入受控文件，见 4.3）**：快乐路径、重复 skip、文件不存在 missing skip、伪 PNG unsupported、`createWorks:false`、同批双指纹、空项目首次导入（ENOENT→空表）、宽图缩略图 apply 正向——这 8 条的业务断言一条不删、原样迁移。
- **保留（仍可达）**：scan 全部用例（含 not-a-project、usage、total/候选字段、重复标记）、`.lock` 被他人持有 → `locked`（真实锁冲突，门不可达）、`completePublicVariants` 对缺原件按张计数（直接函数调用，不过门）。
- 共享夹具状态（`assetsCountBefore` / `worksCountBefore`）随迁移收敛，不再断言「apply 成功后计数 +N」这类在 v1 下不可达的形状。

### 4.3 新增 `tests/unit/studio/server/import-algorithm.test.ts`（受控允许环境）

文件头与每个相关用例显式标注：**受控权限下的算法回归，不证明真实产品 HTTP 已开放 v2 导入**。机制：`vi.mock('@psb/skill-cli', importOriginal)` 只把 `withWriteLock` 换成「直接执行回调」的测试替身（不改产品锁实现；mock 的是本测试文件装载视图中的模块），其余全部真实——真实版本门（v2 夹具才放得过去）、真实导入算法、真实图片处理（`makePng` + sharp）、真实落盘。被政策阻断的正向断言原样迁入，跑在合法 v2 夹具上：

1. 快乐路径（createWorks true）：ULID 形状、`originalPath` 指向内容寻址原件、字节一致、`assets/public/<sha>/480.webp|avif` 落盘非空、`assets.json` +2 全过 `AssetSchema`、works +2 过 `WorkSchema`（kind single、assetId 联动、workId 回填）、`onFilesWritten` 收到预期路径清单（依赖注入收集器，替代原 `/api/state` 计数断言——受控文件无 HTTP）。
2. 重复：已有同指纹 → skipped duplicate、索引不再追加。
3. 文件不存在 → skipped missing，同批其他照常导入。
4. 伪 PNG → skipped unsupported。
5. `createWorks:false` → workId 全 null、作品目录不变。
6. 同批两文件同指纹 → 1 imported + 1 duplicate。
7. 缺 `assets.json` 首次导入 → ENOENT 按空表，落盘索引恰一条。
8. 宽图 800 → 导入期只落 480 档；`completePublicVariants` 补齐 480+800 且 480 不重编码。
9. **对照锚**：同一替身锁下 v1 夹具 → 真实门仍拒（`precondition / invalid-state` + path `project.json`）+ 零写入——证明门没有被 mock、替身只放行了锁层。

`helpers.ts` 无需改动。

## 5. 执行顺序

1. 本计划落盘并自检（§10）。
2. **红测**：新增 4.1 → `pnpm exec vitest run tests/unit/studio/server/import-write-guard.test.ts` 在旧实现上跑红，保留完整日志与 EXIT；夹具 / 测试自身失败单列归因，不冒充产品缺门。
3. **最小实现**：按 §3 改 `import.ts` → 同一命令转绿，保留绿日志；红绿命令完全相同。
4. 迁移 4.2 + 新增 4.3 → 三文件定向跑。
5. `tests/unit/studio/server` 全目录跑。
6. `pnpm check`（全量单测 + 类型 + lint + 格式）。
7. `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check`。
8. 文档收尾：evidence / handoff / 工作树手记 / ROADMAP §2 与 §4.5 最小同步 / README 索引再生成。
9. 仓外生成仅本轮 hunk 的回滚补丁，`git apply --reverse --check` 实测。
10. 终检：继承视图（1914+ 本轮新增）只允许写域变化；保护面 693 复算；历史矩阵与 registry、black-gold 口径复核。

## 6. 命令清单（逐条记录真实 EXIT 与日志）

| # | 命令 | 时机 |
| --- | --- | --- |
| 1 | `pnpm exec vitest run tests/unit/studio/server/import-write-guard.test.ts` | 步骤 2 红 / 步骤 3 绿，同命令 |
| 2 | `pnpm exec vitest run tests/unit/studio/server/import.test.ts tests/unit/studio/server/import-write-guard.test.ts tests/unit/studio/server/import-algorithm.test.ts` | 步骤 4 |
| 3 | `pnpm exec vitest run tests/unit/studio/server` | 步骤 5 |
| 4 | `pnpm check` | 步骤 6 |
| 5 | `node scripts/check-agent-docs.mjs --write-index` | 步骤 7 |
| 6 | `pnpm docs:check` | 步骤 7 |
| 7 | `git diff --check` | 步骤 7 |
| 8 | `git apply --reverse --check <仓外回滚补丁>` | 步骤 9 |

日志统一落仓外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-import-guard-work/`；首败与最终通过日志分开保存，不覆盖。相对上轮「206 文件 / 3,037 passed + 1 skipped」的增减在 evidence 中逐项解释（新增 2 个测试文件、迁移 8 条用例、净增用例数以实跑为准）。

## 7. 提交切片设计（仅设计，本轮不提交）

1. `feat(studio): POST /api/import/apply 对 v1 项目只读拒写（W16 S7 P3 G01）`——`apps/studio/src/server/import.ts` + `tests/unit/studio/server/import-write-guard.test.ts`（红→绿同命令）。
2. `test(studio): 导入正向算法迁入受控允许环境并保留 v1 拒写回归`——`tests/unit/studio/server/import.test.ts`（迁移）+ `tests/unit/studio/server/import-algorithm.test.ts`（新增）。
3. `docs: W16 S7 P3 导入只读防护计划/证据/交接/手记与 ROADMAP 同步`——四份新文档 + ROADMAP §2/§4.5 + `docs/README.md`（--write-index 生成）。

## 8. 验收清单

- [ ] 红测在旧实现失败且首败日志留存，失败项全部归因为「产品缺门」而非夹具缺陷。
- [ ] 实现后同一命令转绿；三条定向 / 全目录 / `pnpm check` 全部 EXIT 0。
- [ ] v1 六类合法形状（createWorks true/false、缺索引、空批次、全重复、常规批次）拒写 + 全树零副作用 + `/api/state` 计数不变。
- [ ] 路由 usage / token、真实锁冲突、scan 全量、`completePublicVariants` 直调用例全部保留且通过。
- [ ] 坏 `project.json`、未来版本、真实 v2、锁冲突→释放→升 v2 同请求链按**实际观察**信封记录，不声称命中未走到的分支。
- [ ] 受控算法回归 8 条正向断言 + v1 对照锚全绿，文件头与用例标注受控性质。
- [ ] 文档四份 + ROADMAP 最小同步落地；README 仅由 `--write-index` 生成。
- [ ] 保护面 693 / 6,678,906 / `e63840ce…` 收尾复算一致；两份矩阵 SHA、`package.json` / `pnpm-lock.yaml` SHA、black-gold `quarantined` / 0/0/0 保持。
- [ ] 回滚补丁 `git apply --reverse --check` 通过；全程无 reset/clean/checkout/restore、无 HEAD 覆盖、无提交。

## 9. 精确回滚

- 仓外补丁覆盖**仅本轮 hunk**：`import.ts`（对照仓外前像）、`import.test.ts`（对照仓外前像）、ROADMAP §2/§4.5（对照仓外前像）、`docs/README.md`（--write-index 前另存前像）、`build.test.ts` 与 `media.test.ts` 的必要夹具迁移、六个新增文件（新文件 hunk）。生成方式：GNU diff -u 手工包 `a/` `b/` 头，不用 `git diff`（ROADMAP 等继承改动会混入非本轮 hunk），不动 Git 索引。
- 撤销 = 对补丁 `git apply --reverse`（先 `--check` 实测）；新增文件由逆向 hunk 删除；不使用 reset / clean / checkout / restore，不用 HEAD 整文件覆盖，不删除继承交付。
- 仓外前像另存：`preimage-import.ts`、`preimage-import.test.ts`、`preimage-ROADMAP.md`（SHA 已核对）。

## 10. 自检记录（写计划时逐条核对）

1. **门的调用链位置**：`applyInsideLock` 是 `withWriteLock` 的回调，进程锁已在身；门是函数第一条语句 → 判定在锁内、在一切读盘 / 复制 / 写盘 / 回调之前。✔
2. **不用 open 缓存**：门直接 `readProjectDocument(root)` 读盘。✔
3. **信封形状核对**：`preconditionFailure('invalid-state','project.json')` → `{ok:false, errorKind:'precondition', precondition:{reason,path}}`；`ioFailure` → `{ok:false, errorKind:'env', params:{reason:'io-error', stderrTail}}`。与任务书「precondition/invalid-state + project.json」「ioFailure/error 信封」一致。✔
4. **v2 不开放**：门放行 v2，但真实 HTTP 上 v2 到不了门（锁层 `supported=1` 先拒）——测试按锁层实际形状断言，文档明写「不证明 v2 真实可导」。✔
5. **锁冲突优先级**：`withWriteLock` 在回调执行前判 `writable`，他人锁 → `locked`，门不可达；测试三步链保持这一顺序。✔
6. **usage 优先级**：路由层 body 校验在 `applyImport` 之前，门在锁内——usage 先于版本拒绝。测试用例顺序体现。✔
7. **不新增诊断 code / 不改 schema / 不改锁用途**：实现只有 import 一行 + 一个私有函数 + `applyInsideLock` 首行调用。✔
8. **迁移不删断言**：8 条正向用例逐条对照迁移（见 4.3 清单）；`/api/state` 计数断言在受控文件不可达，以 `onFilesWritten` 收集器 + 盘面断言替代并如实说明。✔
9. **零副作用口径**：快照在 HTTP 返回且 `.lock` 消失后采集；不排除潜在受影响文件（全树递归）；预置 `.trash/manifest.json` 与缺目录两种场景都覆盖。✔
10. **编码 / 格式**：新文件走 Prettier（`pnpm check` 覆盖）；中文注释与仓库一致。文档不出现星号包裹链接。✔

## 11. 主对话收尾事实补记（2026-11-10）

最终执行写域为 6 改 + 6 新：产品 1、测试 5（3 改 + 2 新）、文档 5（含 ROADMAP）、README 机械索引 1，共 12 文件。build/media 两处因真实 HTTP 导入关闭而失效的准备步骤已独立比对，仅纳入必要测试夹具迁移，不能由此扩大下一轮产品写域。§9 按最终回滚补丁补足两处测试与六个新增文件；6 份真实前像与 12 文件 / 24 hunk 补丁在原执行仓外目录，主对话逆向预检为 0。

原日志红 2 实际 8 failed / 6 passed，计数与归因按证据 §8 勘误；不把空批次/重复成功返回扩大成每条都已写盘。B-01/B-03 测量继续暂停，等 Q03 明确后再定口径，本轮不改性能脚本。独立验收归属见 [验收记录](w16-s7-p3-import-write-guard-master-acceptance.md)。
