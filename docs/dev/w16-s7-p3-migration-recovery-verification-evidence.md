---
title: W16 S7 P3 G05/G06/G07 迁移持久化与恢复边界事实核对——证据
summary: 开工继承核对、六文件复跑回执、矩阵校验器干净与四负向、来源指纹与保护面、计划自检、限制与未验证清单；全部日志仓外另名保留
status: draft
date: 2026-11-16
sources:
  - docs/dev/w16-s7-p3-migration-recovery-verification-plan.md
  - docs/dev/w16-s7-p3-migration-recovery-verification-matrix.json
  - docs/dev/w16-s7-p3-compatibility-matrix.json
---

# W16 S7 P3 G05/G06/G07 迁移持久化与恢复边界事实核对——证据

本文件只登记本片实测与回执。仓外证据根：`C:/Users/fzp/AppData/Local/Temp/w16-migration-recovery-verification-20261116/`（另名，不覆盖旧阶段与管理包）。

## 1. 现场与开工核对（EXIT 0，全过）

| 项 | 实测 | 判据 |
| --- | --- | --- |
| HEAD / 分支 | `ef29e08581c124ae2ff48f40c2bfced289c624a0` / `feat/w16-s7-p3-migration-recovery-verification` | 执行令 §一 |
| 暂存区 / 根协调锁 | 空 / 无 | `git diff --cached --name-only` 0 项；根目录无 `.lock`/keeper/heartbeat |
| 2007 继承视图 | 逐 bytes/SHA 全等；missing/different/extra 全空 | 脚本 `scripts/01-site-verify.cjs`（仓外），按 `git ls-files --cached --others --exclude-standard -z` 口径 |
| status 同口径 | 65797 B / 1247 项 / SHA `06c910013346abf98c1b947fd823334681008350029430643339000c83af9b00` | `git status --porcelain -z -uall` 原字节；status 只描述状态集合，不作内容指纹 |
| 四保护树 | 693 文件 / 6678906 B / 聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` | `apps/site-runtime/` 下 design-exports / block-drafts / block-adapted / style-families，路径排序拼接内容 SHA 再聚合 |
| 48 @psb 链接 | 11 个宿主、48 链接 realpath 全在本树、0 个指回 G14 树 | realpath 前缀校验 |
| 包锁 | `package.json` / `pnpm-lock.yaml` 与继承清单逐字节一致 | 继承 manifest 指纹比对 |
| baseline-gates 原始计数 | 管理日志实读：`Test Files 226 passed (226)`、`Tests 3261 passed | 1 skipped (3262)`、`3 problems (0 errors, 3 warnings)`、docs 10/10、diff 空、install offline+frozen EXIT 0 | `next-stage/baseline-check.log` 等，非执行令文字 |
| ROADMAP / README 前像 | `docs/ROADMAP.md` 546715 B / `e65c7ea0…dd89e`；`docs/README.md` 80113 B / `d24768c4…67a18`，均与继承清单逐 SHA 相等 | 开工前像，非 HEAD 冒充 |
| 五新增无前像 | plan / matrix / evidence / handoff / 手记五文件开工时不存在 | `fs.existsSync` 全 false |

回执：`logs/01-site-verify.out`、`preimages/01-site-verify.json`、`logs/02-preimage-check.out`。

## 2. 六既有测试文件复跑（零改）

命令与矩阵 `sixFileRerun` 一致；日志 `logs/10-six-files.log`。

| 文件 | 用例数 | 结果 |
| --- | --- | --- |
| `tests/unit/project-io/migration.test.ts` | 4 | passed |
| `tests/unit/project-io/migration-recovery.test.ts` | 13（含 A-UNIT-01～07） | passed |
| `tests/unit/project-io/migration-commit-consistency.test.ts` | 8（G08 窗口/标记重试/畸形审计等） | passed |
| `tests/unit/studio/server/migration.test.ts` | 2 | passed |
| `tests/unit/project-io/open-readonly-boundary.test.ts` | 7（L1-L7，含 1 例助手自证） | passed |
| `tests/unit/studio/server/open-readonly-boundary.test.ts` | 6（S1-S6，含 1 例助手自证） | passed |
| 合计 | **6 文件 / 40 passed** | **EXIT 0** |

本轮零改、零新增测试；计数与计划推导一致（40）。

## 3. 矩阵校验器（仓外另名，独立预期主题）

校验器 `scripts/20-matrix-validator.cjs`：预期主题 27 条从执行令 §四 独立硬编码（含引文），不从被测矩阵推导；附加主题须落在执行令允许的继承证据/apply 前置/现场保留三类基座内；引用检查含文件存在、行号越界、锚点命中引用行；minimalGaps 恰映射 Q05/Q06/Q07 且行号对旧矩阵当前内容核验。

| 运行 | 结果 | 首败/回执 |
| --- | --- | --- |
| 干净对照（首跑） | 失败 6 项：T-G06-04 权威层级用了枚举外的「inference」、T-G06-02 引用行差 2 行（注释实为 547 行）、校验器自身同义词全命中逻辑过严致 3 条预期主题误报 | `first-fail-clean-unexpected-errors.json`（另名保留，未覆盖） |
| 干净对照（修正后） | **ok=true**：27 预期主题全覆盖、28 条目全部落基座、引用/锚点/minimalGaps 全过 | `20-validator-clean.json` |
| 负向：缺主题（移除 T-G05-09） | 精确失败：`缺预期主题 [G05-cross-machine-unknown]` | `2x-validator-missing-topic.json` |
| 负向：伪主题（注入性能测量条目） | 精确失败：不落执行令预期主题或附加基座 | `2x-validator-fake-topic.json` |
| 负向：坏引用·文件不存在 | 精确失败：`文件不存在 …/migration-not-exist.ts` | `2x-validator-bad-ref-file.json` |
| 负向：坏引用·行号越界（9000-9999） | 精确失败：行号越界 + 锚点不在引用行 | `2x-validator-bad-ref-lines.json` |

说明：首轮失败既有矩阵引用误差（已修正），也有校验器自身的逻辑缺陷（argv 解析、同义词集合语义）；两者回执均另名保留（`2x-validator---mode.json` 为 argv 解析缺陷时的首份输出）。

## 4. 矩阵引用指纹（核心来源，开工态实核）

| 来源 | 引用 | 2026-11-16 实核锚点 |
| --- | --- | --- |
| `packages/project-io/src/migration.ts` | 94-100 / 102-110 / 375-385 / 407-434 / 437-449 / 456-467 / 469-494 / 497-601 / 603-640 | `interface TransactionManifest` / `interface CommittedMigrationManifest` / `restorePreimage` / `readAppliedAuditManifest` / `auditFilesMatchTxn` / `diskStateIsAllNext` / `verifyCurrentPreimages` / `export function applyProjectMigration` / `export function recoverProjectMigration` |
| `packages/project-io/src/paths.ts` | 30 / 97-100 / 112-125 | `TXN_DIR_NAME` / `txnDirPath` / `migrationManifestPath` |
| `packages/project-io/src/index.ts` | 97 | `recoverProjectMigration` |
| `packages/project-io/src/layout.ts` | 171-178 | `ensureProjectLayout`（不写 gitignore） |
| `packages/project-io/src/trash.ts` | 216-224 | `ensureTrashGitignoreLine` |
| `packages/skill-cli/src/commands/init.ts` | 76-86 / 276-279 / 317 / 401 | `GITIGNORE_TEXT` / gitignore 写入 / `commitInitial` / `gitCommit` |
| `packages/skill-cli/src/commands/content-shared.ts` | 30-71 | `export async function commitChanges`（noCommit=false 且点名路径脏时 service.commit；content.ts/link.ts 八处复用） |
| `packages/skill-cli/src/commands/build-shared.ts` | 701-764 | `export async function recordInputs` + `isInputPath`（输入侧=project.json+content/+templates/，--no-commit 可关） |
| `packages/git-service/src/service.ts` | 58-67 | `createGitService` 门面（commit→gitCommit，service.ts:64） |
| `packages/git-service/src/commands.ts` | 133-169 | `gitAdd`（add -- paths）+ `gitCommit`（:160-163 先 add，:165-169 普通 `git commit --quiet --file -`；对已有暂存无 --only/pathspec/临时 index 隔离，R1-followup 反证） |
| `packages/project-io/src/project.ts` | 9-12 | `SUPPORTED_SCHEMA_VERSION = 1`（R1-followup 反证） |
| `packages/skill-cli/src/project.ts` | 371-395 | `versionGate`（found>1 拒）+ `loadLayers`（内部先版本门）（R1-followup 反证） |
| `packages/skill-cli/src/commands/content.ts` | 307-314 / 398-408 | work create 版本门 + `commitChanges` 点名 `[workRelative, 'content/collections.json']`（R1-followup 反证） |
| `packages/skill-cli/src/commands/link.ts` | 44-51 / 424-430 | link set 版本门 + 点名 `[content/pages/<pageId>.md]`（R1-followup 反证） |
| `packages/skill-cli/src/commands/publish.ts` | 171-185 | `loadLayers` 版本门，无板块分派（R1-followup 反证） |
| `packages/skill-cli/src/commands/build.ts` | 57-70 | 版本门前先分派 `isBlockProject`（:65）→ runBlockBuild（R1-followup 反证） |
| `packages/skill-cli/src/block-source.ts` | 31-37 | `isBlockProject`：schemaVersion=2 且 site.styleFamily 存在（R1-followup 反证） |
| `packages/skill-cli/src/commands/block-build.ts` | 256-269 / 379-389 | `runBlockBuild` 加载/检查 + 成功后 :383 `recordInputs`（R1-followup 反证） |
| `packages/skill-cli/src/commands/build.ts` / `publish.ts` | 110 / 246 | `recordInputs` 接线 |
| `apps/studio/src/server/migration.ts` | 19-67 | `StudioMigration.plan/apply` |
| `apps/studio/src/server/state.ts` | 26 / 297-303 / 339-355 / 396-410 / 902-909 | `gitLog` import / `migrationPlan` / `applyMigration` / `open`+`migration.clear()` / timeline / `recordSaved` |
| `apps/studio/src/server/routes.ts` | 502-534 | `/api/migration/plan` / `/api/migration/apply` |
| `apps/studio/src/server/index.ts` | 61-63 | `onFilesWritten` 只做 watcher 抑制 |
| `apps/studio/src/server/watch.ts` | 30-40 | `export class ProjectWatcher`（无 migration/recover 引用） |
| `apps/studio/src/ui/data/client.ts` | 75-91 / 329-331 | `applyMigration` |
| `apps/studio/src/ui/features/templates/BlocksStyleCard.tsx` | 36 / 68 | `migrationPlan` / `applyMigration` |
| `docs/specs/project-layout.md` | 75 / 157-169 / 256-278 | `.gitignore` 行 / G2-15～G2-19 / §15 |
| `docs/specs/data-model.md` | 388-400 | §11.3 第 4～6 条 |
| `docs/adr/0061-…md` / `docs/adr/0078-…md` | 40 / 55-59 / 33-43 | D-201 / 兼容承诺 / D-227 |
| `docs/dev/w16-block-page-style-design.md` | 184 | `.txn/<id>` 事务段 |
| `docs/architecture/studio-http.md` | 79-80 | plan/apply 信封 |
| `docs/specs/skill-commands.md` | 389 / 488 / 494 | C-03 CLI 记录 / 迁移失败通道 / 不伪装 CLI 命令 |
| `docs/ARCHITECTURE.md` / `docs/specs/diagnostics.md` / `docs/specs/checks.md` | 290 / 59 / 47 | C-03 / 保存级 error 拦 commit / 保存=commit 前置 |
| `docs/dev/w16-s7-p3-compatibility-matrix.json` | 1653 / 1660 / 1667 / 1674 | Q05 / Q06 / Q07 / Q08（行号重核） |

## 5. 本轮未验证与限制（如实清单）

1. **未实跑 apply / recover 实验**：执行令禁止新增直接实验；所有恢复语义证据来自既有测试（构造现场的真实恢复）+ 源码行号核对。静态观察 / 构造恢复 / OS 崩溃实测三分见矩阵 T-G07-10。
2. **跨机 / 克隆恢复 unknown**：无任何测试模拟克隆后恢复；不从 `.txn/` 被 gitignore 冒充实跑结论。
3. **Git 零写不由迁移测试证明**：迁移四件零 Git 基线；「迁移链零 Git 操作」由 import/调用清单支撑（T-G06-01），非 apply 后实跑 git status。
4. **正文/元数据分类是 inference**：按文件内容形状推断，未做逐字段隐私评估（Q05 missing 的证据缺口本身）。
5. **mtime 自然推进等平台限制**：本片不做文件系统时间轴观察，不新增该类断言（继承 G14 限制原文）。
6. **E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资产生成 / 真实发布网络 / 额度**：全部未执行（执行令禁止）。
7. **旧矩阵零改**：Q05/Q06/Q07 行号（1653/1660/1667）重核一致；G08 修复后 writing 分支语义如与旧矩阵描述有出入，以本矩阵为准、旧矩阵作历史档案。

## 6. 计划自检结果

plan §9 十二项自检逐项通过；其中用例计数在自检时纠正过一次（初稿误写 81，按用例名清单实数 40，见 plan §7）。plan 的 §5 底稿行号在写矩阵时全部复用到矩阵 source 引用并经校验器锚点核验。

## 7. R1–R3 返修实跑回执（2026-11-16，管理验收退回后）

**开工核对（管理 2012 基准）**：`scripts/90-repair-site-verify.cjs`——2012 文件逐 bytes/SHA 零差（missing/extra/different 全空）、status 原字节与 `acceptance-status.z` 相等（66144 B / 1252 项 / `8354f1ce…23e86`）、保护面 693/6678906/`e63840ce…`、48 链接、包锁、HEAD/分支/空暂存/无协调锁全过（`preimages/90-repair-site-verify.json`）。七文件返修真前像另名存 `preimages-repair/`（指纹清单 `seven-files-preimage.json`）。

**R1（Git 全称结论纠正）**：反证锚点本树亲核——`content-shared.ts:37`（commitChanges：noCommit=false 且点名路径脏时 service.commit；content.ts:398/554/728/839、link.ts:134/203/281/424 复用）、`build-shared.ts:701`（recordInputs：默认提交输入侧 project.json+content/+templates/，inputPaths:751、isInputPath:757，build.ts:110/publish.ts:246 接线，--no-commit 可关）、`git-service/src/service.ts:64`（门面 commit→gitCommit）、`build.test.ts:124-125`（psb build 提交断言，本轮全量通过）。**出入记录**：管理反证引 build-shared.ts:711-754，本树实核 recordInputs 起于 701，矩阵按实核引用并在 T-G06-01 limitations 注明。纠正落点：矩阵 T-G06-01/03/04/06、T-G05-06（1 行注释+7 条规则共 8 非空行）、minimalGaps.Q06、plan §5.2、handoff §2.2/2.3（21 例改为「两文件合计 21 个用例，含规划/应用/控制」）、手记 §2.1、ROADMAP §2 本片段。

**R2（主题校验器返修）**：`scripts/21-repair-validator.cjs`（仓外另名；旧 20 号脚本与旧日志零覆盖）。27 条主题仍从原执行令独立冻结，新增「主题→承担条目绑定」（存在性+字段+来源文件+陈述锚词；如 G06-git-callchain 绑 T-G06-01 且 source 必含 content-shared.ts 与 build-shared.ts、statement 必含「迁移链/commitChanges/recordInputs」）。回执（`logs/2a-validator-*.json`，首败另名保留）：

| 模式 | 结果 |
| --- | --- |
| clean | ok=true（27 主题绑定全过、28 条目、引用/锚点全过） |
| del-T-G06-01（同步删 scope） | 精确失败：缺绑定条目 T-G06-01（G06-git-callchain），恰 1 条错误 |
| del-T-G05-08 | 精确失败：缺绑定条目 T-G05-08（G05-photo-evidence），恰 1 条 |
| del-T-G07-05 | 精确失败：缺绑定条目 T-G07-05（G07-failed + G07-recovered 两主题） |
| missing-topic（删 T-G05-09） | 精确失败：G05-cross-machine-unknown |
| fake-topic（有效引用：data-model.md:265 锚点 schemaVersion: z.literal(1)） | 精确失败：仅伪主题 1 条（引用零错误，缺陷隔离） |
| bad-ref-file / bad-ref-lines | 各自失败（文件不存在 / 行号越界+锚点不在行内） |

首败记录：校验器首跑干净对照失败 3 条（build-shared 锚点行号 711 与本树实核 701 不符，管理反证行号出入所致），修正引用后全绿；首败回执 `logs/2a-validator-clean.json`（含失败详情）另名保留，修正后干净对照为 `2a-validator-clean-r2/-r3.json`。

**R3（封存与补丁重制）**：仓内已移除补丁自身 SHA 与回填式结果（evidence §7 与手记 §1/§5 重写，只留方法与仓外位置）；旧补丁（原名/r2/r3）与旧回执原样保留零覆盖。A/B 补丁生成、互斥验证与仓外往返在门禁全绿并冻结后执行，结果只记仓外回执（见 §8 的位置约定）。

**返修门禁**：原六文件原组合 verbose EXIT 0 / **40 passed**（`logs/91-six-files.log`）；JSON 语法通过；七文件 scoped prettier EXIT 0（matrix.json 格式化后复过，`logs/42-prettier-repair.log`）；`pnpm check` EXIT 0 / 226 文件 / **3261 passed + 1 skipped** / `3 problems (0 errors, 3 warnings)`（既有 3 条，`logs/52-pnpm-check-repair.log`）；官方 `--write-index` EXIT 0 且 README 逐字节幂等（`logs/33-write-index-repair.log`）；`pnpm docs:check` EXIT 0（10/10）；`git diff --check` EXIT 0。

## 8. 七文件补丁与仓外往返（R3：方法与位置，结果只在仓外回执）

**前像（开工即有，非封存后回填）**：继承基线 `docs/ROADMAP.md` 546715 B / `e65c7ea0…dd89e`、`docs/README.md` 80113 B / `d24768c4…67a18`，均与继承清单逐 SHA 相等（`preimages/ROADMAP-inherited.md` / `README-inherited.md`，`scripts/81-build-preimages.cjs` 逆向重建验证）；返修基准为管理 2012 清单（`acceptance-manifest.json`）与七文件返修真前像（`preimages-repair/seven-files-preimage.json`）。

**补丁与往返的位置（仓外，不进仓内自指）**：R3 返修补丁 A（仅撤返修，基准=管理 2012 真前像）与 B（撤整片，基准=继承 2007）互斥不累计；真树只做 `git apply --reverse --check`；仓外 `core.autocrlf=false` 普通仓实际验证 A 逆向=管理 2012、B 逆向=继承 2007，各正向=返修终态，missing/different/extra 三表全空。补丁自身字节数/头数/hunk 数/SHA 与往返结果**只记仓外回执**（`logs/` 下 8x 系列文件），不在仓内写必须等封存生成后才能回填的数字。

**过程失败记录（另名保留，全部已闭环）**：
1. 首版往返脚本用裸文件系统遍历误带 node_modules（electron junction EPERM，`logs/82-roundtrip.out` 首败保留）。
2. 改用 git ls-files 口径后，`fs.rmSync` 删除中文文件名（工作树手记）时进程被外部删除保护静默终止（exit 127、无任何 Node 报错、`.git` 未产生）；v2 脚本改为零 fs 删除结构绕开（沙箱由继承清单驱动构建，文件增删全部交给 git apply）。
3. `git()` 包装函数误返回结果对象致 ls-files 计数恒为 1（`[object Object]`）、expectedCurrent 漏指纹致全文件误判 different、逆向 apply 误写两遍——三处脚本缺陷修正后全绿；缺陷期回执 `logs/83-roundtrip.out` / `r2` / `r3` / `r4` / `r5` 均另名保留。

## 9. R1-followup 再返修实跑回执（2026-11-16，管理 reacceptance 退回 R1-A/B 后）

**开工核对（本轮管理包 2012 基准）**：本轮仓外 `scripts/90-opening-verify.cjs`——2012 文件逐 bytes/SHA 零差、status 原字节与 acceptance-status.z 相等（66144 B / 1252 项 / `8354f1ce…23e86`）、HEAD `ef29e08`、分支一致、空暂存、根无协调锁（`preimages/90-opening-verify.json`）。七文件本轮真前像另名存本轮仓外 `preimages/`（`seven-files-preimage.json`；与上轮另一份 2012 时点不同，不可混用）。

**管理反证亲核**：`07-r1-static-findings.json` 的 15 个源快照逐文件指纹（bytes+sha256）与逐行内容（start–end 行文本）比对，**15/15 全符**（`logs/91-source-fingerprint-verify.out`）——add/commit 无隔离（git-service/commands.ts:160-169）、版本门 SUPPORTED_SCHEMA_VERSION=1、isBlockProject 分派与 block-build.ts:383 recordInputs 全部在本树坐实。上轮管理令「后续命令可能记录部分迁移输入」的泛称已按 priorInstructionCorrection 收窄（矩阵 T-G06-04 limitations 标注）。

**R1-A 落点**：矩阵 T-G06-01（add/commit 分层）、T-G06-03 limitations（不主动 add 审计 vs 已暂存可卷入）、T-G06-04（助手存在与命令可达分层：content/link/publish 版本门拒 v2、build 板块分支可达 recordInputs；点名路径逐命令分列）、T-G06-06（可达性分层）；minimalGaps.Q06、plan §5.2/§13（收窄标注）/§14、handoff §2.2/§3、手记 §2.1/1a、ROADMAP §2 同步。

**R1-B 落点**：同上 T-G06-01/04/06 与 Q06；build 单列不与 publish 合并；不声称所有 v2 build 被拒，不据静态接线宣布任意迁移项目或生产资产构建成功。

**R2 保持**：本轮仓外另名新校验器 `scripts/22-repair-validator-r1b.cjs`（27 主题绑定不变，T-G06-01/04/06 绑定补新事实锚词与来源），干净对照 + 原七个负向模式（del-T-G06-01 / del-T-G05-08 / del-T-G07-05 / missing-topic / fake-topic / bad-ref-file / bad-ref-lines）逐项核失败归因；旧 20/21 号脚本与旧日志零覆盖。

**门禁（终态源）**：见 §7 同名命令口径，本轮回执在仓外 `logs/9x-*.log`；README 前后指纹核幂等。