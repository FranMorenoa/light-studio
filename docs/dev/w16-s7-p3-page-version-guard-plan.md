---
title: W16 S7 P3 页面保存版本防护实施计划
summary: 在既有写锁内为页面补丁增加项目版本门——v1 项目（含其中已存在的 v2 页）一律拒写并返回既有 precondition/invalid-state；不改 schema、不升版、不加诊断码，配真实 HTTP 红绿回归与保护面复核
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/specs/project-layout.md
  - docs/specs/skill-commands.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-compatibility-inventory-evidence.md
  - docs/dev/w16-s7-p3-inventory-master-acceptance.md
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/compositions.ts
  - packages/project-io/src/lock.ts
---

# W16 S7 P3 页面保存版本防护实施计划

## 0. 本计划的位置与边界

本文件是 W16 S7 P3 盘点**验收记录**（`w16-s7-p3-inventory-master-acceptance.md`）指定的下一片：只关闭矩阵 G02 的残余事实——**v1 项目内已存在的 v2 页面可经 `POST /api/save` 写回，且跳过 block 草稿校验**。政策锚点是 `ADR-0078` D-227 与 `data-model.md` §11.3 第 5 条：v1 项目维持只读。

工作树 `E:/project/code/Photography/w16-s7-p3-page-version-guard`，分支 `feat/w16-s7-p3-page-version-guard`，基线 HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。本树继承 1110 项未提交交付（119 modified + 991 untracked），本轮继续在未提交状态下交付，供主对话独立验收。

硬边界：

- 不关闭 G01（项目设置、导航、页面生命周期、素材导入等其他 v1 可写入口）；本轮结论只覆盖**页面保存这一条链**。
- 不修复 G09（混合版本读取分支不对称），不裁决 Q08（混合版本修复策略）；不迁移页面、不改项目版本、不做隐式升版。
- 不改 schema、不放松 block 校验、不新增诊断码、不改 UI、不改迁移实现。
- 不提交、不合并、不推送、不建分支；不用子代理或派生会话；不创建开发协作 `.lock` / keeper / heartbeat。

## 1. 目标与非目标

### 1.1 目标

1. 在 `POST /api/save` 的页面补丁路径上，于**既有写锁内**读取当前项目文档；v1 项目（无论目标页本身是 v1 页还是已存在的 v2 页）一律拒绝写入。
2. 拒绝复用既有失败形状：项目文档读不出（`!ok`）或不是 v2 → `precondition.invalid-state` 并带目标文件路径；锁内读抛错 → 既有 `env/io-error`。不新增 code，不吞错。
3. 拒绝必须**零副作用**：项目文件、页面字节、Git 历史不动；不触发成功保存通知（`onFilesWritten`）、不增长 `revision`。
4. 真实 v2 项目的合法页面保存仍成功；已有的非法 block 参数校验仍然拦截。
5. 用确定性红测先在旧实现上失败（保留失败日志），实现后转绿；再跑定向套件与两道门禁。
6. 复核 693 个保护面文件、registry `quarantined` 0/0/0、lockfile/package 摘要、TypeScript 6.0.3、HEAD 与 1110 项继承交付原样。

### 1.2 非目标

- 不把「页面保存拒写」表述成「整个项目只读完成」（G01 仍未关闭）。
- 不为 v2 项目新增页面、作品、合集、设置等任何新能力。
- 不覆盖性能、视觉、桌面壳、打包；本轮不跑这些门禁，如实标注未执行。
- 不改 `tests/unit/studio/server/helpers.ts`（本计划的用例不需要新夹具能力）。

## 2. 已核实的现状与根因

### 2.1 保存链与分派

- `save()`（`apps/studio/src/server/state.ts:425-451`）在锁外读一次项目，**只用于选择锁用途**（v2 → `block-project`），随后把权威补丁交给 `withWriteLock` 内的 `applyPatch`；锁回调抛错时锁仍在 `finally` 里释放（`packages/project-io/src/lock.ts:196-232`）。
- `applyEntityPatch`（`state.ts:672-742`）先在锁内读目标文件、合并 frontmatter，再按合并结果分派 schema：含 `layout` → `PageV2Schema`，否则 → `PageSchema`（`state.ts:719-727`）。
- **根因**（`state.ts:728-739`）：

  ```ts
  if (kind === 'page' && 'layout' in parsed.data) {
    const project = await readProjectDocument(root);
    if (project.ok && project.value.kind === 'v2') {
      // …validateBlockPageDraft…
    }
  }
  await writeTextAtomic(file, writeFrontMatter(parsed.data, body));
  ```

  项目是 v1 或读取失败时，条件直接跳过，**校验不跑但写入照常**。v1 项目里已存在的 v2 页（无 `modules`、有 `layout`）恰好命中 `PageV2Schema` 分支，因此可被改标题、改正文、改 layout，且跳过 block 草稿校验——这正是 G02 记录的残余事实。

### 2.2 为什么「合法 v1 页 + layout」不是同一件事

合法 v1 页必含 `modules`（`packages/core-schema/src/page.ts:62` 必填）。把 `layout` 合进 v1 页后，`PageV2Schema` 是 `.strict()`（同文件 98-110 行），未知键 `modules` 被拒 → 返回 `schema` 失败，**根本走不到写盘**。所以旧实现从未把合法 v1 页隐式升成 v2；此前「合法 v1 页加 layout 可升版」的论断已撤回。本轮要用确定性用例把这两种输入分开固定下来。

### 2.3 先例

用户组合保存 `saveUserComposition`（`apps/studio/src/server/compositions.ts:79-154`）已是目标形状：锁内 `readProjectDocument`；`!ok || kind !== 'v2'` → `preconditionFailure('invalid-state')`（91-92 行）；整个回调包 `try/catch` → `ioFailure(error)`（148-150 行）。页面路径照此对齐，不发明新形状。

## 3. 架构取舍

### 3.1 锁内权威读，不用打开时缓存

`save()` 锁外那次读只决定锁用途，可能已过期；打开时缓存同样会掩盖外部编辑器换掉 `project.json` 的情况。版本门必须在 `withWriteLock` 回调内重新读盘，保证「判定所用版本」与「写入发生时刻」一致。

### 3.2 复用失败形状，不新增诊断码

`precondition.invalid-state` 已是本服务「该写路径在此项目状态下不可用」的既有表达（组合保存、页面文件缺失、迁移计划失效都用它）。锁内读抛错沿用 `ioFailure` 的 `env/io-error`；JSON 损坏等读失败不会退化成「跳过校验继续写」。诊断 code 表、schema、block 校验一律不动。

### 3.3 门只加在页面写路径，不扩大到全部 v1 写入

页面补丁的守卫只处理「目标页已能按 v2 解析」这一分支；作品、合集、项目设置、导航等路径本轮完全不碰。现有 v1 页面保存（`PageSchema` 分支）行为不变，仍是 G01 的开放事实，不是政策许可。

### 3.4 测试以真实 HTTP + 隔离临时项目为准

每个 describe 用 `startServerOnTypical` 复制独立夹具到 `tests/.tmp/studio-server/<name>`，通过真实 `fetch` 打 `/api/save`；断言盘上字节而不是源码字符串。v2 成功与 block 校验用例用 `setupFamily` 建 OS 临时族根（`mkdtemp(tmpdir())`），绝不改真实 `apps/site-runtime/style-families` registry。

## 4. 逐文件职责

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `apps/studio/src/server/state.ts` | 改（唯一产品文件） | `applyEntityPatch` 页面 v2 分支：锁内读项目；抛错 → `ioFailure`；`!ok || kind !== 'v2'` → `preconditionFailure('invalid-state', relativePath)`；v2 时保留原 `validateBlockPageDraft` |
| `tests/unit/studio/server/save.test.ts` | 改 | 把现有「保存 v2 页面」用例改为**拒绝回归**（v1 项目 + 已存在 v2 页 → `precondition.invalid-state`，页面与 `project.json` 字节不变）；新增「合法 v1 页 + layout → `schema` 拒收、字节不变」 |
| `tests/unit/studio/server/page-version-guard.test.ts` | 新增 | 独立服务器实例覆盖：标题/正文/layout 三种补丁全拒、零副作用（revision 不增长）、外部换项目版本后重试成功、读失败走既有失败信封且不写、真实 v2 合法保存成功、非法 block 参数仍被拦截 |
| `docs/dev/w16-s7-p3-page-version-guard-plan.md` | 新增 | 本文件 |
| `docs/dev/w16-s7-p3-page-version-guard-evidence.md` | 新增 | 红绿日志、命令/退出码/计数、门禁与保护面复核 |
| `docs/dev/w16-s7-p3-page-version-guard-handoff.md` | 新增 | 交接：边界、未覆盖项、验收指引 |
| `docs/records/2026-11-09-w16-s7-p3-page-version-guard-工作树手记.md` | 新增 | 基线、改动、阻断与待拍板（按 §8 格式） |
| `docs/ROADMAP.md` | 最小同步 | §2 P3 条目补一句本片完成范围；§4.5 S7 条目同步。不改其他段落 |
| `docs/README.md` | 机械重生成 | 仅 `node scripts/check-agent-docs.mjs --write-index` |

其余文件只读；`helpers.ts` 预计不动，若确需改动必须无语义变化并在 evidence 里说明。

## 5. 原子步骤

1. **S1 环境**：`node_modules` 当前缺失。只有测试确实需要时执行 `pnpm install --frozen-lockfile`，记录退出码，复核 `package.json`（`930155f1…`）与 `pnpm-lock.yaml`（`b0433ec6…`）摘要不变、无新增/升级依赖；若安装失败，保留原始输出并以可用门禁为准，不降级、不改 lockfile。
2. **S2 红测**：新增 `page-version-guard.test.ts`，改 `save.test.ts`。先在**未改产品代码**的旧实现上跑这两个文件，保存失败输出（预期：v1 项目中的 v2 页保存返回 `ok:true` 并写盘；合法 v1 页 + layout 返回 `schema` 的用例此时应已通过——它是防误升版的对照，不是红测）。
3. **S3 实现**：只改 `state.ts:728-739` 一处；结构对齐 `saveUserComposition`。不触碰其他分支。
4. **S4 转绿**：重跑两个测试文件，全部通过；保留红/绿两份日志。
5. **S5 定向套件**：`save.test.ts`、`page-version-guard.test.ts`、`v2-page.test.ts`、`block-save.test.ts`、`migration.test.ts`。
6. **S6 收尾门禁**：`pnpm check`、`pnpm docs:check`、`git diff --check`。
7. **S7 保护面复核**：693 文件聚合 SHA、registry `quarantined` 0/0/0、lockfile/package 摘要、TypeScript 6.0.3、HEAD、1110 项继承路径集合与 1884 文件 SHA 视图。
8. **S8 文档**：evidence、handoff、工作树手记；ROADMAP 最小同步；`--write-index` 重生成索引后再跑 `docs:check`。

## 6. 测试矩阵

| # | 场景 | 夹具/输入 | 旧实现预期 | 新实现预期 |
| --- | --- | --- | --- | --- |
| R1 | v1 项目内已存在 v2 页，改标题 | typical 复制；运行时写入无 `modules` 的 v2 页；`patch:{title}` | `ok:true`，页面写盘 | `ok:false`、`precondition.invalid-state`、`path` 指向该页；页面与 `project.json` 字节不变 |
| R2 | 同上，只改正文 | `patch:{body}` | `ok:true`，正文写盘 | 同上拒绝，字节不变 |
| R3 | 同上，改 layout | `patch:{layout}` | `ok:true`，layout 写盘 | 同上拒绝，字节不变 |
| R4 | 拒绝零副作用 | R1-R3 之后保存一个合法 v1 页 | — | 返回 `revision === 1`（打开时为 0），证明拒绝未调用 `recordSaved` |
| D1 | 合法 v1 页 + layout | `PAGE_FILE` + `patch:{layout}` | `schema` 拒收（`modules` 未知键） | 行为不变：`schema` 拒收、字节不变 |
| V1 | 外部换版本后重试 | 打开 v1 → 直接改写 `project.json` 为 v2 → 重试保存 v2 页 | 成功（旧实现本来就成功） | 成功，证明锁内重新读盘而非用打开缓存 |
| V2 | 锁内读失败 | 打开后把 `project.json` 写成坏 JSON → 保存 | `internal`/`env` 或直接抛错路径，**不写盘** | 既有失败信封、页面字节不变；恢复后重试拒绝，再换 v2 成功 |
| V3 | 真实 v2 项目合法保存 | v2 项目 + 仅含 v2 页的 `content/pages` | 成功 | 成功（回归保护） |
| V4 | 非法 block 参数仍拦截 | `setupFamily` 临时族根 + 合法 v2 页 + 非法 params | `diagnostics` / `block.params_invalid` | 不变，字节不变 |

注：

- R4 的 `revision` 断言放在 `page-version-guard.test.ts` 的独立服务器实例里；`save.test.ts` 共享服务器已被前面用例写过盘，不做该断言。
- V3/V4 的 v2 夹具必须清空 `content/pages` 只留 v2 页，否则 `loadBlockSource` 会因任一 v1 页而整体报错（这是既有行为，不在本轮修）。
- V2 的「坏 JSON」场景，`save()` 锁外那次读就会抛错并由 HTTP 层兜底为既有 `internal` 信封；锁内读失败的 `env` 分支由代码路径保证，测试以「无写入 + 既有信封」为准，不强求命中某一层。

## 7. 命令清单

```bash
pnpm install --frozen-lockfile          # 仅在依赖确需时；记录退出码并复核摘要
pnpm exec vitest run tests/unit/studio/server/save.test.ts tests/unit/studio/server/page-version-guard.test.ts
pnpm exec vitest run tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/block-save.test.ts tests/unit/studio/server/migration.test.ts
pnpm check
pnpm docs:check
git diff --check
node scripts/check-agent-docs.mjs --write-index   # 新增文档后，再跑一次 docs:check
```

红测阶段把第一条 vitest 命令的输出原样留存到临时日志；转绿后保留同名 `.green` 日志，不覆盖失败记录。

## 8. 仅建议的提交切片（本轮不提交）

1. `fix(studio): 页面保存锁内校验项目版本，v1 项目拒写 v2 页`——`state.ts` + 两个测试文件。
2. `docs: W16 S7 P3 页面保存版本防护计划/证据/交接/手记`——四份新文档 + ROADMAP 最小同步 + 索引重生成。

## 9. 验收清单

- [ ] R1-R4、D1、V1-V4 全部通过，且 R1-R3 在旧实现上有明确失败记录。
- [ ] 拒绝返回既有 `precondition.invalid-state`（带 `path`），无新诊断 code。
- [ ] 拒绝后页面字节、`project.json` 字节不变；`revision` 不增长；无成功保存通知。
- [ ] 真实 v2 保存、非法 block 参数拦截、合法 v1 页保存行为均不变。
- [ ] `pnpm check`、`pnpm docs:check`、`git diff --check` 退出码 0。
- [ ] 693 文件聚合 SHA 仍为 `e63840ce…`；registry `quarantined`、0 blocks/0 compositions/0 fonts；lockfile/package 摘要不变；TypeScript 6.0.3；HEAD 未变。
- [ ] 1110 项继承交付未被删除或移动，新增文件仅限本计划允许范围。
- [ ] 手记写清 G01 未关闭、G09/Q08 未处理、兼容窗口仍待裁决。
- [ ] 不声称主对话验收通过；结论只限本切片。

## 10. 精确回滚

1. 产品/测试改动只涉及 `state.ts`、`save.test.ts` 两处 hunk 与新增 `page-version-guard.test.ts`；用本轮保存的 preimage SHA 校验后，按逆向补丁还原两处 hunk，删除新增测试文件。
2. 文档改动为四份新增文件 + `ROADMAP.md` 最小 hunk + `README.md` 机械重生成；逆向还原 ROADMAP hunk，重新运行 `--write-index` 使索引回到不含新文档的状态，再删除新文档。
3. 全程不用 `git reset` / `git clean` / `git checkout` / `git restore` / HEAD 整文件覆盖；回滚后复核 `state.ts`/`save.test.ts` 回到 preimage SHA，其余 1110 项继承交付 SHA 不变。

preimage（本轮开工前记录于临时目录 `preimage-sha.txt`）：

- `state.ts` `1a91f6ad2383bb80a6a5bd7b66290c6bfc4f4f3693eeb7f83076f2eacafb3357`
- `save.test.ts` `0a8593ed292607fa116f7c56250d8099870d1c6d95f643ed4939b310add2656c`
- `helpers.ts` `c511d7c555545bc14cf6950bcc358975c9ece9b8c5504beddf0231d46fbb5522`（本轮不改）
- `docs/ROADMAP.md` `c4290e59b30fce13c3884ec6fb7df720b92afafa77edceb719a60ad5ad8a3f07`
- `docs/README.md` `d1497c9d9ee4679e8fd177d6d5a46468c7e1a74fba3ec51fd6555542fd936e91`

收尾轮（2026-11-09）增量回滚（前像同样存于仓外 `round2-preimage/`）：

- 两份矩阵 JSON 用前像逐字节还原：`w16-s7-p3-compatibility-matrix.json` 回到 `9824122a…`，`w16-s7-p4-provenance-audit-matrix.json` 回到 `edca1cbd…`。
- 测试改动回到本轮前像 `d873d67f…`（仅 `patch` 变量与断言差异）。
- 文档回到本轮前像：plan `bef95f01…`、evidence `8417d217…`、handoff `531f3cec…`、手记 `aef17fea…`、ROADMAP `279f94ea…`；README 先还原文档再运行 `--write-index`，核对回到 `2585cfe8…`。
- 仍然禁止 `git reset` / `clean` / `checkout` / `restore` / HEAD 整文件覆盖。

## 11. 自检

- 根因行号与先例行号均已在本轮重新读盘确认；修复点只有一处，行为变化只发生在「v1/读失败 + v2 页补丁」这一交叉条件上。
- 红测确实能区分新旧实现：旧实现 R1-R3 返回 `ok:true` 并写盘，新实现拒绝且字节不变；D1 在新旧实现上都应通过，用来证明未引入误杀。
- 失败形状复用既有 helper，未新增字符串文案或诊断 code；未放松任何 schema 或 block 校验。
- 测试不依赖真实 registry、不联网、不写保护面目录；所有临时项目与族根都在 `tests/.tmp` 或 OS 临时目录。
- 回滚材料齐全（preimage SHA + 逆向补丁），且不触碰继承交付。

## 12. 已知未覆盖

- G01 其余 v1 可写入口；G09 混合版本读取不对称；Q08 修复策略；兼容窗口与退场条件（仍为发布阻断项，待用户裁决）。
- 页面编辑器 UI 在 v1 项目中的禁用态/提示文案：本轮只保证服务端拒写，UI 是否提前拦截不在范围内。
- 并发场景下「读项目 → 校验 → 写页」与外部直接改盘之间的极端竞态：沿用既有锁语义，不新增跨文件事务。

## 13. 返修记录（2026-11-09 收尾轮：格式整理与证据口径）

### 13.1 追加写域与授权

主对话独立复跑 5 文件 30 项全过、`pnpm docs:check` 与 `git diff --check` 已通过；`pnpm check` 的唯一阻断是两份继承矩阵 JSON 的格式欠账。经用户批准，本轮把以下两份文件纳入**仅格式整理**的追加写域：

- `docs/dev/w16-s7-p3-compatibility-matrix.json`
- `docs/dev/w16-s7-p4-provenance-audit-matrix.json`

限制：只运行 Prettier；不改字段、值、数组顺序、盘点结论或任何内嵌资产 SHA；不改 `.prettierignore` 或其他门禁配置；旧文件摘要保留为历史时点，不替换历史回执，也不把旧回执改写成新结果。

### 13.2 前像与数据等价证明

- 前像、SHA 与解析快照：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/round2-preimage/`（清单 `round2-preimage-manifest.json`）。
- 证明脚本：`round2-json-equivalence.mjs`；结果：`round2-json-equivalence.json`；退出码 0。

| 文件 | 前 SHA-256 | 后 SHA-256 | 字节（前→后） | 深比较 | 键序 | 数组序 | 内嵌 64 位摘要 | 去空白 token 流 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `w16-s7-p3-compatibility-matrix.json` | `9824122a…` | `02981946…` | 65,021 → 71,313 | 相等 | 相等 | 相等 | 4 / 4 相等 | 相等 |
| `w16-s7-p4-provenance-audit-matrix.json` | `edca1cbd…` | `db49cb6f…` | 1,863,631 → 1,812,743 | 相等 | 相等 | 相等 | 1,467 / 1,467 相等 | 相等 |

结论：两份文件仅字符串外空白变化（去空白 token 流逐字符相等）；字段、值、数组顺序与全部内嵌资产摘要完全一致，盘点结论未改。

### 13.3 测试修正（不改产品实现）

`page-version-guard.test.ts` 的「同一补丁先拒后过」此前两次请求使用了不同标题。现改为复用同一个 `patch` 变量：升级前发送它得到 `precondition.invalid-state`，外部升级为 v2 后再次发送同一个 `patch`，断言 `ok:true`、`revision:1`，并断言落盘 frontmatter 含 `title: ${patch.title}`。产品实现未改。

### 13.4 证据口径修正

1. 首次 `pnpm check` 的格式告警是 **3 个**：两份继承矩阵 **与新增测试文件**；测试文件修正后 `format:check` 只剩 **2 个**；本轮格式整理后为 **0**。首败日志原样保留，不用后续日志替代。
2. 失败形状按观测分层：非 v2 项目内既有 v2 页保存 → `precondition/invalid-state`（实跑）；锁内读取抛错 → `env/io-error`（仅代码依据，无独立用例）；坏 JSON 在当前用例中先被 `save()` 的锁外读取拦截 → `internal/stage=http`（实跑）。保存通知未直接观测，属代码路径依据；实跑断言只有字节与 `revision`。
3. 保护面“预期差异”由 4 项增至 6 项：两份矩阵 JSON 为**格式差异**，SHA 已由旧值变为新值，不再报告为未变。

### 13.5 本轮自检

- 两份 JSON 的深比较、键序、数组序、摘要数组与去空白 token 流全部相等（脚本退出码 0）。
- 测试修正只复用同一个 `patch` 变量并断言落盘值，未改产品实现；定向 5 文件 30 项通过。
- 未运行 E2E / 视觉 / 桌面 / 打包 / 性能；未建协调锁、未用子代理、未提交/合并/推送/建分支。
- 回滚只撤本轮格式与测试/文档增量；两份 JSON 有完整前像，可按字节还原。
