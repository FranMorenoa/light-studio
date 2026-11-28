---
title: W16 首发放行 Studio 导入在合法 v2 项目写入素材链（只导照片，自动记录索引）
summary: 仅放行 Studio 的 /api/import/apply 在严格合法 v2 项目上复制原件、写最小档派生缩略图、整份重写 content/assets.json，并以隔离 index 追加一笔只含该索引的提交；导入不建作品，createWorks:true 在取锁前按 usage 拒绝；复用原件前实算字节指纹，与索引不一致即拒绝；scan/thumb 保持只读，v1 与未知版本维持拒绝，默认写入上限与其他写动作不变
status: accepted
date: 2026-11-20
deciders: 站长（首发方向 ADR-0081 / D-232；Stage B 正式历史选择「自动记录」）、工程（范围限定与验证，方案经独立验收返修）
sources:
  - docs/adr/0075-w16-s6-editor-write-and-resource-boundary.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/adr/0081-w16-first-release-single-project-format.md
  - docs/adr/0083-w16-first-release-v2-content-create.md
  - docs/architecture/studio-http.md
  - docs/specs/data-model.md
  - docs/specs/project-layout.md
  - docs/dev/w16-first-release-f1b-new-site-brief.md
---

# ADR-0084：W16 首发放行 Studio 导入在合法 v2 项目写入素材链（只导照片，自动记录索引）

## 0. 状态与编号

ADR 末号为 0083、D 末号为 D-234；本 ADR 取 0084，登记 D-235。本文件已按 Stage B 独立验收返修更新：旧稿中「导入期可选逐张建单图作品」「索引前失败重导即可自愈」两条结论作废，以 §2 与 §1.3 为准。第二轮返修（站点 Git 边界、HEAD 更新前/后失败分界、脏路径预检）见 §6；第三轮返修（HEAD 更新后安全收尾、目标路径四态判定）见 §7，登记 D-237；第四轮返修（待对齐状态不可被后续产品提交绕过、不可覆盖用户改动）见 §8，登记 D-238。D-235 主体结论不变，§6–§8 只收紧执行边界并更正失败口径。

本决策只覆盖 Studio 本机服务的 `POST /api/import/apply` 一条写链路；`POST /api/import/scan`、`GET /api/import/thumb/:sha` 与锁外后台派生补全保持只读/可重建语义不变。**本决策不覆盖**：Studio 建作品 / 建合集（`POST /api/content/work`、`/api/content/collection`）、素材库与素材详情读取、页面生命周期、模板、删除/撤下/取回/`link`、桌面新建、切站、预览导出、安装包。作品创建仍走 D-234 已接通的 CLI `content work create`（单图与组照）。

## 1. 原结论与缺口

1. ADR-0075 / D-220：v2 项目写入只经显式 `block-project` 用途；普通写入仍以 `schemaVersion 1` 为上限，`SUPPORTED_SCHEMA_VERSION=1`、`versionGate` 与 `resolveWritePermission` 默认用途不变。
2. ADR-0083 / D-234 只放行 CLI 的两个内容创建动作与两个读回，其 §0 明确把**导入**排除在决策之外；D-234 决策表条目亦写明「不放开……导入……」。
3. Stage B 独立验收未通过，暴露四项缺口（本轮返修逐项闭合）：
   - **原件完整性**：派生失败会留下已复制原件；原件字节被外部改坏后重导，旧实现只按目标文件名判断可复用并跳过复制，随后写出成功索引——索引指向坏文件，且重复导入还报 `duplicate` 成功。旧稿 §2.5「索引重写之前失败（复制 / 缩略图）重导同文件即可自愈」只在**原件字节仍与指纹一致**时成立，不能作为通用补偿口径；该结论更正为「复用前必须实算字节，不一致即拒绝」。
   - **写入范围过宽**：旧实现允许导入期逐张建单图作品（`createWorks`），界面默认勾选；Studio 导入应只导照片，建作品由 CLI 负责。
   - **正式历史缺失**：Studio 导入后 `content/assets.json` 只落在工作区；随后用默认 CLI 建作品，HEAD 版本树里有作品却没有同版本索引，作品引用的素材 ID 无法解析。
   - **门禁排除过宽**：整个 `apps/site-runtime/review-assets/` 被 ESLint、依赖检查与文档检查排除，证据目录里的报告与脚本躲过了原有检查。
4. 缺口不在算法层之外：逐文件重验、内容寻址原件、整份原子重写索引、最小档缩略图与锁内 `importWriteGate` 的既有路径本身已 v2 就绪。

## 2. D-235：放行 Studio 导入在严格合法 v2 项目写入素材链（只导照片，自动记录索引）

**结论：仅 Studio 的 `POST /api/import/apply` 在严格合法 v2 项目上获准写入素材链（原件复制、最小档派生缩略图、`content/assets.json` 整份重写，并自动追加一笔只含该索引的 Git 提交）；导入不建作品；scan 与缩略图通道保持只读；v1 与未知版本维持拒绝；默认写入上限与其他写动作不变。ARCHITECTURE.md §2 中 D-234 条目的「不放开导入」边界自本决策起放宽为 Studio 导入一项。**

具体含义：

1. **放行范围（白名单）**：只此一条写链路。进入写锁前锁外读一次 `project.json` 判定版本：严格合法 v2（`readProjectDocument` 返回 `kind==='v2'`）才给写锁追加 `block-project` 用途（ADR-0075 已定义的显式 v2 用途，与 `state.ts` 保存门、`content.ts` 页面门同款写法）；锁外读盘抛错按既有 `env` 信封返回，不进锁、零写入。不新增写权限用途、不绕过锁、`waitSeconds:0`（不等待）不变。
2. **写入面**：`assets/originals/<sha256><ext>`、`assets/public/<sha>/`（导入期只出最小档缩略图，完整派生档锁外后台补全，既有性能批口径不变）、`content/assets.json`（全批验证通过后一次原子重写），以及自动记录产生的一笔 Git 提交。`project.json` 必须逐字节不变；不建作品、不建页面、不写 `dist/`、不迁移。
3. **只导照片**：`/api/import/apply` 的请求不再接受建作品语义，`createWorks` 唯一合法值是 `false`；缺失、`true` 或其他类型在路由层按 `usage` 拒绝（先于取锁、版本门与一切业务动作）。界面导入页不再提供「同时建作品」开关，默认操作只导照片；成功载荷的 `imported[].workId` 恒为 `null`。作品创建由 D-234 的 CLI `content work create` 在导入后完成。
4. **原件完整性**：内容寻址目录里已有同名原件时，只有「是普通文件且实算 SHA-256 与本次指纹一致」才复用；字节不符返回 `precondition / invalid-state`（path 为原件项目内相对路径），不覆盖坏原件、不写索引。新复制走 `assets/originals/.<sha256>.importing` 临时名，复制后实算临时文件指纹；与指纹不符（源文件在指纹计算与复制读取之间变化）删除临时文件并按 `env / io-error` 返回，目标不落盘。改名后对目标再实算一次指纹，不一致按 `precondition / invalid-state` 拒绝。索引里的 `bytes` 取实际落盘大小。重复分支在报 `duplicate` 之前复核索引指向的原件（存在、普通文件、大小与 SHA-256 均一致）；坏或缺失原件返回 `precondition / invalid-state`，不再报重复成功。
5. **自动记录（用户拍板）**：只有本批确实新增素材（`imported.length > 0`）才记录。先读导入前索引字节，原子重写 canonical 索引，再用隔离临时 index（`.txn/studio-import/git-index`）只提交 `content/assets.json`：提交标题 `psb studio import: 导入 N 张照片`，正文带 `assets` 数量与 `index` 路径。原图、派生图、用户既有暂存改动都不进入这笔提交；提交成功后临时 index 与 `.txn/studio-import/` 清理。提交失败且 **HEAD 尚未更新**（无本地 Git、身份缺失、历史不可写、CAS 失配等）时把索引恢复到导入前字节（原本不存在则删除），按 `env / io-error` 返回——不留下「工作区有导入结果、正式历史没有」的半记录态；HEAD 已更新之后的失败不回滚（见 §6）。
6. **失败与空操作的状态口径**：

| 场景 | 原件 | `content/assets.json` | 锁 | 正式历史 |
| --- | --- | --- | --- | --- |
| 成功导入 | 落盘且字节 = 指纹 | 含新条目，canonical | 正常释放 | +1 笔，只改索引 |
| 派生失败（索引重写前） | 已落盘且字节有效，可复用 | 保持导入前字节（未写） | 正常释放 | 无提交 |
| 已有原件字节不匹配 | 坏原件原样保留，不覆盖 | 保持原字节 | 正常释放 | 无提交 |
| 重复导入 | 复核索引原件通过，不复制 | 不重写 | 正常释放 | 无提交（不产生空提交） |
| 重复导入但索引原件坏/缺 | 不修复、不覆盖 | 保持原字节 | 正常释放 | 无提交 |
| 源文件复制期间变化 | 临时文件删除，目标不落盘 | 保持原字节 | 正常释放 | 无提交 |
| 自动记录失败 | 保留（可复用） | 回滚到导入前字节（原不存在则删除） | 正常释放 | 无提交 |

  以上失败均不残留 `.lock` 与 `.txn/studio-import/`；返回 `env / io-error` 或 `precondition / invalid-state`，不写成功索引。
7. **不改变的上限**：`SUPPORTED_SCHEMA_VERSION` 仍为 1；`versionGate`、`resolveWritePermission` 默认用途、其他 Studio 写动作的判定均不改；`importWriteGate` 作为「锁外判定与锁内执行之间盘面被换」的第二道防线保留。本决策不构成「v2 默认写入已完成」，不覆盖 ADR-0078 / D-227 的 v1 只读与显式升级要求，不改变 `docs/specs/*.md` 冻结原文与 `docs/architecture/studio-http.md` 的路由/载荷形状。

## 3. 为什么变

- 首发新建已是 v2（ADR-0081 / D-232），Studio 导入若不能把素材写进正式历史，新站用户的「导入照片 → CLI 建作品」链路在版本树上是断的：作品引用的素材 ID 在同版本索引里不存在。用户明确选择「自动记录」，以项目 Git 作为唯一正式历史（本仓产品事实第 1 条）。
- 导入的写入面全部落在既有 v2 目录契约内（原件、派生缩略图、素材索引），格式零新增、页面零改写、`project.json` 零改动；只导照片把 Studio 的写面压到最小，作品关系仍由 D-234 的 CLI 承担。
- 原件完整性不能靠文件名推断：内容寻址只保证「名字由指纹决定」，不保证「盘上字节仍是该指纹」。复用前实算、坏字节拒绝，才能保证索引永远指向可验证的原件；自动记录失败回滚索引，才能保证工作区与 HEAD 不出现半记录。
- 自动记录要求项目有可写的本地 Git：`psb init` 建出的站点自带 Git；没有 Git 的 v2 目录按 `env` 失败并回滚索引，不静默跳过记录。

## 4. 下游影响

| 文件 | 变化 |
| --- | --- |
| `docs/ARCHITECTURE.md` §2 | D-235 条目改写为「只导照片 + 原件字节校验 + 自动记录」 |
| `docs/ARCHITECTURE.md` §13 | Round 79 记录同步更正 |
| `docs/ROADMAP.md` §2 / §4.5 | 记录 Stage B 返修候选、范围与未验证项 |
| `apps/studio/src/server/import.ts` | 去掉建作品；原件走 `ensureOriginal`；重复前复核索引原件；索引后自动记录并在失败时回滚；第三轮：二次预检、HEAD 后失败报 env + 留下待对齐标记、下次预检自愈；第四轮：标记升 v2（`indexBefore`）、改用共享 `reconcilePendingHistory`、冲突映射 `invalid-state` |
| `packages/git-service/src/commands-isolated.ts` / `index.ts` | 第三轮：`update-index` 有界重试、成功后三向校验、`indexRefreshFailed` 状态、新增 `gitAlignIndexToCommit`（祖先校验 + `ls-tree` + `--cacheinfo` 对齐）与目标路径四态判定；第四轮：提交前捕获 `indexBefore`、对齐前核验期望遗留条目与工作目录字节、已对齐幂等 |
| `packages/skill-cli/src/import-pending.ts` / `index.ts` | 第四轮新增：待对齐标记 v1/v2 读写、`reconcilePendingHistory`（无标记放行；冲突保留现场；成功删标记） |
| `packages/skill-cli/src/commands/content-shared.ts` / `content.ts` | 第四轮：`commitChanges` 在 `status` 前兜底门；`collection create` / `work create` 在读写前调用同一门（冲突退 2，Git 层失败退 4） |
| `tests/unit/git-service/commit-isolated.test.ts` | 第三轮：持续锁重试、验证命令失败、未跟踪同路径拒绝、真不存在允许、`gitAlignIndexToCommit` 三例；第四轮：`indexBefore` 首导/已跟踪、用户暂存冲突、已对齐幂等、外部 HEAD 前进/改路径、工作目录改动拒绝 |
| `tests/unit/skill-cli/content-pending-gate.test.ts` | 第四轮新增：首次导入残留删除下合集/作品创建先自愈再提交、用户暂存同路径退 2 且现场零改动、无标记行为不变 |
| `apps/studio/src/server/import-original.ts` | 新增：复用前实算指纹、临时名复制、源变化检测、落盘后复算 |
| `apps/studio/src/server/routes.ts` | `/api/import/apply` 的 `createWorks` 只接受 `false`，其余 `usage`（取锁前） |
| `apps/studio/src/ui/features/import/ImportPage.tsx` | 去掉「同时建作品」开关；默认操作只导照片 |
| `apps/studio/src/ui/data/{types,client}.ts`、`ui/app/messages.ts` | 请求类型收窄为 `createWorks:false`；删除开关文案 |
| `tests/unit/studio/server/import-original-integrity.test.ts` | 新增：复用指纹、坏原件拒绝、复制期间源变化 |
| `tests/unit/studio/server/import-history.test.ts` | 新增：一笔提交只改索引、重复零提交、失败不动历史、用户暂存不夹带；第三轮：HEAD 后失败→env+标记→解除锁重导自愈、同路径未跟踪拒绝、TOCTOU、外部 HEAD 变化；第四轮：用户暂存同路径冲突、仅工作目录修改、其他路径暂存、外部 HEAD 前进、外部改目标路径 |
| `apps/site-runtime/review-assets/w16-f1-02-stage-b-repair-3/` | 第三轮计划、修复前复现、修复后真实链、门禁日志、增量补丁与候选报告（旧证据只读保留） |
| `apps/site-runtime/review-assets/w16-f1-02-stage-b-repair-4/` | 第四轮计划、开工快照、修复前两条复现、修复后 B1/B2/对照、真实链、门禁日志、增量补丁与候选报告（旧证据只读保留） |
| `tests/unit/studio/server/import-v2-apply.test.ts` | 成功路径与 T7a/T7b 补偿口径改写；真实锁、真实 Git |
| `tests/unit/studio/server/import-algorithm.test.ts`、`import-write-guard.test.ts`、`import-v2-window.test.ts`、`import.test.ts`、`tests/unit/studio/ui/import-page.test.ts` | 去掉建作品参数；补 `createWorks:true` usage 与自动记录断言 |
| `eslint.config.mjs`、`packages/.dependency-cruiser.js`、`scripts/check-agent-docs.mjs` | 排除收窄到 `review-assets/<候选>/00-round-start/tracked-copy/**` 与 `*-excerpt.md` 快照 |
| `apps/site-runtime/review-assets/w16-f1-02-stage-b-repair/` | 本轮计划、基线日志、实测证据与候选报告（另存，不覆盖旧证据） |

明确不动的文件与面：`docs/specs/*.md` 冻结原文、`docs/architecture/studio-http.md`、`docs/dev/toolchain.md`、`pnpm-lock.yaml`、`package.json`、`packages/*` 包代码、`apps/desktop`、`.agents/skills/`、四棵保护树、生产登记与素材准入。不新增诊断 code，不新增依赖，不改 TypeScript 版本。

## 5. 验证与回滚

**验证**：`import-original-integrity`（4）、`import-history`（4）、`import-v2-apply`（7）、`import-algorithm`（9）、`import-write-guard`（14）与 `import-v2-window` / `import` / `import-page` 定向全过；隔离 v2 新站真实链路（`psb init` → 真实浏览器 scan → apply → 用接口返回编号跑 CLI 单图与组照 → `list/show` → 重启后界面与命令读回 → `git show` 同版本索引可解析）；坏数据、重复导入、他人锁、中途失败分别实测。全量门禁与原始日志见候选报告 `apps/site-runtime/review-assets/w16-f1-02-stage-b-repair/`。故障注入只证明该注入点之后的补偿路径，不等同于断电或崩溃恢复证明。第二轮返修另见 §6，证据在 `apps/site-runtime/review-assets/w16-f1-02-stage-b-repair-2/`（旧证据只读保留）。

**回滚**：按增量补丁反向应用代码、测试与文档（以 `00-round-start/tracked-copy/` 快照为基线），逐文件 SHA-256 复核；不使用 `git reset` / `git checkout` / `git restore` 覆盖工作区。回滚不删除用户站点里已导入的原件、派生图、索引与自动记录提交；需要撤销正式历史时由用户显式处理 Git。

**取代方式**：未来扩大或缩小 Studio 导入写面（含接通 Studio 建作品 / 建合集与读取层），新增 ADR 并在本 ADR 标注 `superseded by D-0xx`，不就地改写 D-235 的历史。

## 6. 第二轮返修：站点 Git 边界、失败分界与脏路径预检（2026-11-20）

第二轮独立验收新增三项阻断，均在隔离站先复现后修复。D-235 的放行范围不变，以下只收紧执行边界并更正失败口径。

1. **失败分界（HEAD 更新前 / 后）**：`GitIsolatedCommitError` 增加只读 `headUpdated` 与 `commitId`。`update-ref` 成功之后才发生的失败一律标记 `headUpdated=true`：
   - **HEAD 更新前**（`read-tree` / `add` / `write-tree` / `commit-tree` / `update-ref` CAS 失配）：本次导入未进正式历史，`content/assets.json` 回滚到导入前字节，返回 `env / io-error`；
   - **HEAD 更新后真实 index 刷新失败**（`update-index` 遇他人锁等）：提交已是 HEAD，**不回滚索引**，按导入成功返回；正式历史已记录，真实 index 的残留由用户下一条 Git 命令对齐；
   - **HEAD 更新后自验证失败**（`verify-failed`，HEAD 被外部抢改或差异路径越界）：不回滚，返回 `env / io-error`；
   - **`head-moved`（外部 HEAD 变化）**：不覆盖外部提交，只回滚本次工作目录索引。
   任何情况下都不 `reset --hard`、不移动或删除外部提交、不删除他人的 `.git/index.lock`。
2. **站点自有 Git 边界**：新增 `assertOwnRepository`（`rev-parse --show-toplevel` 与站点根 realpath 相等）。站点没有自己的 `.git`、只有上级仓库时按 `no-repository` 拒绝；父仓 HEAD、index、暂存与文件零变化。预检与提交两处都校验，不能靠「上级仓库可被发现」写别人的历史。
3. **写前预检**：新增只读 `gitPreflightIsolatedCommit`（自有仓库 → HEAD 存在 → `--git-path index.lock` 不存在 → 对 `content/assets.json` 做 `diff --cached` / `diff` 干净检查）。预检发生在读索引、复制原件之前：`path-dirty` → `precondition / invalid-state`（path=`content/assets.json`），其余 Git 不可用 → `env / io-error`。只要求**目标索引路径**干净；其他路径的既有暂存不拦、不夹带，提交后仍保留。
4. **已知残留（已由 §7 修复）**：HEAD 更新后真实 index 刷新失败时，真实 index 与 HEAD 不一致；下一次导入预检会把 `content/assets.json` 判为 `path-dirty` 并拒绝，直到用户在 Git 中显式对齐（如 `git add content/assets.json`）。本轮不自动改写用户 index。第三轮改为有界重试 + 待对齐标记 + 下次预检自愈，见 §7 第 1–4 条（D-237）。
5. **补丁基线更正**：首轮补丁 P5 漏了 `docs/README.md` 的真实前像（真实开工文件 SHA-256 `2f2cd4ecf40a1531c6f0737ea2d9712215b53a2b8b20c7142f5450047e061e36`，旧 P5 记成 `new file`）。本轮以真实前像另封 `P5-docs-correction.patch`：正向从真实开工文件应用、反向恢复该文件而不是删除；完整指纹与临时副本正反向逐字节结果见候选报告。旧 P1–P5 与旧验证日志保留不动。

**验证**：隔离站复跑（预置 `.git/index.lock` → HEAD 前拒绝且锁保留；父仓 → 提前拒绝、父仓全不变；`assets.json` 已暂存 / 仅工作目录 → 拒绝且字节不动；其他路径已暂存 → 成功且只提交索引）；真实浏览器导入 → CLI 单图与组照 → 同版本素材引用 → 重启读回；定向测试三文件 34 例 + 其余导入 36 例 + 迁移原调用方 39 例；`pnpm check`、`pnpm docs:check`、`git diff --check`。证据在 `apps/site-runtime/review-assets/w16-f1-02-stage-b-repair-2/`，旧证据只读保留。第三轮返修另见 §7，证据在 `apps/site-runtime/review-assets/w16-f1-02-stage-b-repair-3/`（前两轮证据只读保留）。

## 7. 第三轮返修：HEAD 更新后的安全收尾与目标路径四态判定（2026-11-20，D-237）

第三轮独立复现暴露两项阻断：①HEAD 已更新后真实 index 刷新被他人锁挡住，接口仍按成功返回，留下暂存删除 `D content/assets.json`；锁解除后重导被预检拒绝，默认 CLI 建作品却把该删除一并提交，正式版本「有作品、无素材索引」。②预检只按 `diff` 判断，同路径「存在但未被 Git 跟踪」的用户文件被当成空站首次导入。两项均先在隔离站真实复现并封存，再修复。

1. **正常成功的三方一致**：真实 index 刷新（`update-index --add`）成功之后，提交前再校验 `git diff --cached --quiet -- content/assets.json` 与 `git diff --quiet -- content/assets.json` 都为 0（工作目录、暂存区、HEAD 对索引一致）；任一非 0 按 `verify-failed` 处理，`headUpdated=true` 且 `indexRefreshFailed=true`。
2. **有界重试，不删他人锁**：`update-index` 只在 stderr 命中 `index.lock` 时重试两次（50ms / 150ms，共三次）；仍失败即停止，绝不删除或抢占 `.git/index.lock`。
3. **HEAD 更新后失败不当成功、不回滚**：`indexRefreshFailed=true` 时接口返回 `env / io-error`（不再沿用第二轮「按成功返回」的口径），工作目录与 HEAD 保留已导入索引；同时写 `.txn/studio-import-pending.json`（`{ commitId, path }`）。
4. **下一次导入自愈**：预检开头读取标记，调用新增的 `gitAlignIndexToCommit`：要求该提交仍是 HEAD 祖先（否则 `head-moved` 拒绝），从 `ls-tree HEAD -- <path>` 取 blob，`update-index --add --cacheinfo <mode>,<blob>,<path>` 对齐真实 index，再用 `diff --cached --quiet` 验证。成功删除标记；失败保留标记并按 `env` 返回。普通用户只需重试导入，不需手敲 Git。
5. **HEAD 更新前失败与外部 HEAD 变化不变**：`headUpdated=false` 仍回滚工作目录索引并按 `env` 返回；`head-moved` 只回滚本次索引，不 reset、不覆盖外部提交、不删他人锁。
6. **目标路径四态判定**：`gitPreflightIsolatedCommit` 对每个目标路径先查真实 index（`ls-files --error-unmatch`）与 HEAD（`cat-file -e HEAD:<path>`），再查工作目录：三者都不存在 → 允许首次导入；存在但未被跟踪 → `path-conflict`；已跟踪且干净 → 允许；已暂存或未暂存修改 → `path-dirty`。两者都映射 `precondition / invalid-state`（path=`content/assets.json`），发生在复制原件、读索引、重写索引之前，用户文件字节、真实 index、暂存与 HEAD 均不动。进入写索引前再做一次同样的预检（TOCTOU），期间同路径被第三方改动即拒绝。
7. **验证**：`commit-isolated`（22 例，含持续锁重试、验证命令失败、未跟踪拒绝、真不存在允许、`gitAlignIndexToCommit` 自愈/非祖先/路径已消失）、`import-history`（12 例，含 HEAD 后失败→env+标记→解除锁重导自愈、未跟踪同路径拒绝、TOCTOU、外部 HEAD 变化、其他路径暂存不夹带）与其余导入文件共 10 文件 98 例全过；真实链在空 v2 站先真实浏览器导入，再故障注入（HEAD 已前进、暂存区出现索引条目、标记落盘、外部锁保留）→ 解除锁重导自愈（零新提交、三方一致）→ 批量导入 → 外部工具提交后继续导入（父节点为外部提交、外部文件保留）→ 默认 CLI 单图与组照 → 逐提交审计（无提交删除索引、作品引用均可解析）→ 重启读回。`pnpm check`、`pnpm docs:check`、`git diff --check` 原始日志见候选报告。

## 8. 第四轮返修：待对齐状态不可被后续产品提交绕过、不可覆盖用户改动（2026-11-20，D-238）

第三轮把「下一次导入」当作唯一自愈入口，独立复现暴露两个缺口：①HEAD 已更新、真实 index 未对齐时，用户不点导入重试，直接走默认 CLI 建合集/建作品；`gitCommit` 会 `git add` 自己的路径后无路径 `git commit`，把残留的 `D content/assets.json` 一并提交，正式历史再次「有作品、无素材索引」。②用户待对齐期间对同一路径做了暂存修改，旧对齐逻辑不核对暂存条目来源就 `--cacheinfo`，把用户版本覆盖成导入版本。两项均先在隔离站复现并封存（`10-repro-b1` / `11-repro-b2`），再修复。

1. **标记升 v2，记录提交前现场**：`.txn/studio-import-pending.json` 增 `indexBefore`，值为提交前真实 index 对目标路径的 `{ mode, blob }` 或 `null`（`git ls-files --stage -z -- <paths>`）；`GitIsolatedCommitError` 新增强类型 `indexBefore`，Studio 在 `headUpdated=true` 时原样写入。v1 旧标记仍可读（按 `commitId^` 推导期望遗留），不要求用户手工升级。
2. **安全对齐的五个前置**：`gitAlignIndexToCommit` 依次核验：待对齐提交仍是 HEAD 祖先；HEAD 与待对齐提交对目标路径的树条目一致（若当前 index 已等于 HEAD 条目，则只做 `diff --cached --quiet` 校验后幂等返回）；目标路径无未合并条目；当前真实 index 条目等于 `expectedIndex`（标记里的 `indexBefore`，未给时按父提交推导）；工作目录 `git hash-object` 等于 HEAD blob。全部成立才执行一次 `update-index --cacheinfo`，随后 `diff --cached --quiet` 验证。任一不成立 → `path-conflict`，保留标记、暂存、工作目录、HEAD 原样，不删他人锁。
3. **共享门，不只修 Studio 重试入口**：新增 `packages/skill-cli/src/import-pending.ts`（`readPendingHistory` / `writePendingHistory` / `clearPendingHistory` / `reconcilePendingHistory`）。`content collection create` 与 `content work create` 在读取或写入任何文件之前调用；`commitChanges` 在 `git status` 之前再兜底一次，其他共享调用方同样受保护。冲突映射 `precondition / invalid-state`（path=`content/assets.json`，退出码 2），Git 层失败映射 `env`（退出码 4）。Studio 导入预检改为复用同一模块，不再维护私有标记实现。
4. **用户改动优先**：只有能确认「当前暂存条目仍是本次故障遗留」才自动对齐；用户暂存了不同字节、只改了工作目录、外部提交改过目标路径、外部 HEAD 前进了但目标路径未变、其他路径已有暂存、非祖先 `head-moved`——分别自愈或阻断，均不覆盖用户文件、不改外部提交、不删他人锁。对照结果见 `20-fixed/controls` 与 `21-final/controls`（C1–C7 全过）。
5. **保留的既有边界**：首次导入、未跟踪同路径拒写、重复导入零提交、坏原件拒写、父仓保护、`usage` 拒绝 `createWorks:true`、`--no-commit` 行为均不变；`D content/assets.json` 不得出现在任何产品提交里。
6. **验证**：`import-history` 17 例、`commit-isolated` 28 例、新增 `content-pending-gate` 5 例；定向与迁移原调用方 6 文件 49 例全过。修复前两条阻断与修复后 B1 两条变体、B2、C1–C7 均在最终代码上重跑并封存原始输出；真实链在空站用真实浏览器导入 3 张（一笔 `A content/assets.json` 提交），再用默认 CLI 建合集与单图/组照两个作品，5 笔提交逐笔审计：无 `D content/assets.json`，作品引用的素材 id 均出现在同版本 `assets.json`，最终暂存区、工作目录、HEAD 三方一致。`pnpm check`、`pnpm docs:check`、`git diff --check` 原始日志见候选报告。

## 9. 第五轮返修：真实 index 条件写入（2026-11-21，D-239）

独立验收发现第四轮仍有一条并发缝隙，正常导入收尾与待对齐恢复共有：第一次更新真实 Git 暂存区遇到他人 `index.lock` → 持锁方在同一窗口内完成对同一素材索引的新暂存 → 产品的下一次尝试不核对该路径的预期旧值，直接覆盖该版本并按成功返回（有界重试只对「锁冲突」重试，重试之间不重新取证；第四轮的五道前置只在恢复入口做一次，同样挡不住重试窗口内的变化）。两条时序先在一次性站点用真实 Git 垫片复现并封存，再修复。

1. **条件写入语义（D-239 核心）**：产品对真实 index 的每一次写入——`gitCommitPathsIsolated` 的收尾刷新与 `gitAlignIndexToCommit` 的对齐——改为条件写入：先独占创建 `.git/index.lock`（`wx` 创建，被占用即让位并保持既有 50/150ms 有界重试；绝不删除他人锁），在持锁状态下用 `git ls-files --stage` 证明每个目标路径的预期旧值仍成立（收尾 = 提交前快照 `indexBefore`；对齐 = 已验证的遗留条目；无 stage-0 条目 = 必须仍未跟踪），未合并条目视为不成立；预期旧值不再成立 → `path-conflict`，用户暂存、工作目录、已有提交与待对齐现场全部原样保留，明确阻断。
2. **验证与安装之间不可被插入**：证明与写入以「影子索引」原子完成——复制已验证状态的真实 index 字节到锁文件（真实 index 缺失时用最小空索引起步），在锁文件上用 git 自己的 `update-index --cacheinfo` 更新，再原子改名安装为 `.git/index`；持锁期间任何他人写入都会撞同一把锁，因此验证结论到安装完成之间不存在被覆盖的缝隙。
3. **写入内容改取提交树**：收尾刷新不再按工作目录 `git add`（会把提交后外部写入工作目录的内容暂存进来），改用提交树的 `--cacheinfo` 条目，索引与 HEAD 精确一致；工作目录漂移由既有三方校验拦截并照旧落待对齐标记。收尾阶段的条件写入失败仍按「HEAD 已更新」口径返回 `env` 并落 v2 标记；恢复阶段的失败由下一次导入预检显式 `precondition / invalid-state` 阻断。
4. **不是靠加重试或锁外 diff**：重试次数与间隔不变（50/150ms 两次），「重新取证」不在锁外做——它发生在持锁之后的写入前一刻，这正是修复与旧实现的全部区别。
5. **验证**：`commit-isolated` 32 例、`import-history` 20 例、`content-pending-gate` 5 例，定向与迁移原调用方 8 文件 100 例全过；两条时序在一次性站点用真实 Git 垫片修复前复现（导入返回成功且用户暂存被覆盖）、修复后复跑（导入报 `env`/`precondition`，用户暂存逐字节保留，标记与既有提交保留），并补齐 S1–S6 六个场景的真实验证链（含撤销后安全重试零新提交、无人改变现场时默认 CLI 建合集/建作品不误删索引、其他路径暂存不夹带、外部提交保留、逐提交版本树审计）59/59 通过。
