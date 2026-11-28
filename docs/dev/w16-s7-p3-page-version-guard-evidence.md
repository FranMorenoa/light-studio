---
title: W16 S7 P3 页面保存版本防护证据说明
summary: 记录 G02 残余保存路径的修复点、旧实现 5 项红测与新实现全绿、门禁与 693 文件保护面复核；收尾轮仅格式整理两份继承矩阵并修正证据口径，明确实跑与代码依据的分层
status: living
updated: 2026-11-09
sources:
  - docs/dev/w16-s7-p3-page-version-guard-plan.md
  - docs/dev/w16-s7-p3-inventory-master-acceptance.md
  - docs/dev/w16-s7-p3-compatibility-inventory-evidence.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/architecture/studio-http.md
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/compositions.ts
  - tests/unit/studio/server/save.test.ts
  - tests/unit/studio/server/page-version-guard.test.ts
---

# W16 S7 P3 页面保存版本防护证据说明

## 0. 结论与边界

本片只关闭盘点矩阵 G02 的残余事实：**v1 项目内已存在的 v2 页面可经 `POST /api/save` 写回并跳过 block 草稿校验**。修复后该写路径在锁内读项目文档，v1（或读失败）一律拒写，失败形状复用既有 `precondition.invalid-state`；项目文件、页面字节与 `revision` 零变化。

不构成本片结论的：G01 其余 v1 可写入口、G09 混合版本读取分支、Q08 修复策略、P3 兼容窗口与退场条件。**S7 未整体完成，W16 未终验，生产未放行。**

失败形状按观测分层（实跑与代码依据分开）：

| 场景 | 返回 | 依据 |
| --- | --- | --- |
| 非 v2 项目内既有 v2 页保存 | `precondition` / `invalid-state` | 本轮实跑（R1-R3、V1） |
| 锁内 `readProjectDocument` 抛错 | `env` / `io-error` | 代码路径依据；无独立用例（坏 JSON 的异常在 `save()` 锁外读取处先被捕获） |
| 坏 JSON 当前用例：锁外读取失败 | `internal` / `stage=http` | 本轮实跑（V2，实际观测） |
| 拒绝时不发成功通知 / 不执行自写抑制 | 不执行 `recordSaved` / `onFilesWritten` | 代码路径依据；实跑断言为字节不变与 `revision` 不增长 |

## 1. 修复点

唯一产品改动在 [`apps/studio/src/server/state.ts:728-744`](../../apps/studio/src/server/state.ts#L728)（`applyEntityPatch` 的页面 v2 分支）：

```ts
if (kind === 'page' && 'layout' in parsed.data) {
  // 版本门以锁内读到的项目为准：打开时缓存和 save() 锁外那次读都可能已被外部改盘。
  let project: Awaited<ReturnType<typeof readProjectDocument>>;
  try {
    project = await readProjectDocument(root);
  } catch (error) {
    return ioFailure(error);
  }
  if (!project.ok || project.value.kind !== 'v2') {
    return preconditionFailure('invalid-state', relativePath);
  }
  // …原有 validateBlockPageDraft 不变…
}
```

- 旧实现的条件是 `project.ok && kind === 'v2'` 才校验，否则**直接落到写盘**；新实现把「不是 v2」从“跳过校验”改为“拒写”。
- 结构与 `saveUserComposition`（[`apps/studio/src/server/compositions.ts:91-92`](../../apps/studio/src/server/compositions.ts#L91)）一致；锁内读抛错走既有 `ioFailure`（`env/io-error`）。
- 未新增诊断 code、未改 schema、未放松 block 校验、未改锁语义与写盘函数。
- 拒绝发生在 `writeTextAtomic` 与 `recordSaved` 之前，因此不写文件、不触发 `onFilesWritten`、不增长 `revision`（代码路径依据；实跑断言为字节不变与 `revision` 不增长）。

## 2. 红绿证据

命令（同一命令，先旧实现后新实现）：

```bash
pnpm exec vitest run tests/unit/studio/server/save.test.ts \
  tests/unit/studio/server/page-version-guard.test.ts
```

| 阶段 | 结果 | 日志 |
| --- | --- | --- |
| 旧实现（未改 `state.ts`） | 退出码 1；2 文件失败；**5 failed / 21 passed（26）** | `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/red-old-impl.log` |
| 新实现 | 退出码 0；2 文件通过；**26 passed（26）** | `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/green-new-impl.log` |

旧实现上失败的 5 项（失败原因是旧实现返回 `ok:true` 并写盘）：

1. `page-version-guard.test.ts` · v1 项目中的 v2 页 · 标题 / 正文 / layout 三种补丁都拒写。
2. 同文件 · 拒绝不增长 revision：随后保存合法 v1 页，revision 从 1 开始。
3. 同文件 · 外部升级项目版本后重试：同一补丁先拒后过。
4. 同文件 · 项目文档读失败：恢复 project.json 后重试应回到版本门。
5. `save.test.ts` · v1 项目拒绝保存 v2 页面 · 已存在的 v2 页三种补丁都拒写。

对照项（新、旧实现都应通过，用于证明没有误杀）：

- 合法 v1 页 + `layout` → `PageV2Schema.strict` 因 `modules` 未知键返回 `schema` 拒收，字节不变（不是隐式升版）。
- 坏 `project.json` → 既有 `internal` 信封（`params.stage: 'http'`），页面字节不变。
- 真实 v2 项目合法保存 → `ok:true`，`revision:1`。
- 非法 block 参数 → `diagnostics` / `block.params_invalid`，字节不变。

## 3. 测试矩阵实跑

| 场景 | 断言 | 实跑结果 |
| --- | --- | --- |
| R1-R3 v1 项目内既有 v2 页 | 标题/正文/layout 均 `precondition.invalid-state`，`path` 指向该页；页面与 `project.json` 字节不变 | 通过 |
| R4 拒绝零副作用 | 三次拒绝后保存合法 v1 页，`revision === 1` | 通过 |
| D1 合法 v1 页 + layout | `schema` 拒收、字节不变 | 通过 |
| V1 外部升级版本 | 先 `invalid-state`，项目换 v2 后**同一个 `patch` 变量**重试 `ok:true`，落盘值等于该变量 | 通过 |
| V2 项目读失败 | `internal` 信封、不写盘；恢复后仍拒写 | 通过 |
| V3 真实 v2 保存 | `ok:true`、`revision:1`、不写回 `modules` | 通过 |
| V4 非法 block 参数 | `block.params_invalid`、字节不变 | 通过 |

测试规模（静态声明与实际运行分开记）：

- `page-version-guard.test.ts` 静态声明 6 个 `it`，实际运行 6 passed。
- `save.test.ts` 本片改写/新增 2 个 `it`（拒绝回归 + v1 页对照），整文件实际运行 20 passed。
- 两者合计实际运行 **26 passed**，与红测阶段同一命令的 26 项一一对应。
- 完整单测：**202 个测试文件、2986 passed + 1 skipped（2987）**，退出码 0。

## 4. 命令与退出码

| 命令 | 退出码 | 记录 |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | 0 | 523 包全部复用、0 下载；`package.json` 与 `pnpm-lock.yaml` 摘要未变 |
| 红测 vitest（两个文件） | 1 | 5 failed / 21 passed；首败日志保留 |
| 绿测 vitest（两个文件） | 0 | 26 passed |
| `pnpm exec vitest run v2-page / block-save / migration` | 0 | 3 文件、4 passed |
| `pnpm test` | 0 | 202 文件、2986 passed + 1 skipped |
| `pnpm typecheck` | 0 | — |
| `pnpm lint` | 0 | 0 error；3 个继承文件 warning（不属于本片改动） |
| `pnpm deps:check` | 0 | 323 模块 / 1288 依赖，无违规 |
| `pnpm check`（首轮，上一轮） | **1** | 前五段通过，`prettier --check .` 报 **3 个**格式告警：两份继承矩阵 JSON **与新增测试文件**（日志 `pnpm-check.log` 原样保留） |
| `pnpm docs:check` | 0 | 10 条规则全过；索引由 `--write-index` 重生成 |
| `git diff --check` | 0 | 无输出 |

首败与后续状态分开记录：首次 `pnpm check` 退出码 1、3 个告警（两份矩阵 + `page-version-guard.test.ts`）；测试文件修正后 `format:check` 退出码 1、仅剩两份矩阵（`format-check-after.log`）；收尾轮格式整理后为 0（见 §5、§9）。

## 5. 门禁首败与本片格式核验

首次 `pnpm check`（上一轮）的真实日志 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/pnpm-check.log`：退出码 1，前五段通过，`prettier --check .` 报 **3 个**格式告警——两份继承矩阵 JSON **与新增测试文件**：

```
[warn] docs/dev/w16-s7-p3-compatibility-matrix.json
[warn] docs/dev/w16-s7-p4-provenance-audit-matrix.json
[warn] tests/unit/studio/server/page-version-guard.test.ts
```

- 首败日志原样保留，不用后续日志替代。
- 新增测试文件随后用 `prettier --write` 修正；`format-check-after.log` 显示剩余 **2 个**继承矩阵 JSON（退出码 1）。
- 两份矩阵相对开工继承清单 SHA 未变：`9824122a…`、`edca1cbd…`，上一轮未格式化（不在写域内）。
- 收尾轮经用户批准仅对这两份文件运行 Prettier：前检查退出码 1（2 文件，`round2-format-check-before.log`）→ `--write` 退出码 0（`round2-prettier-write.log`）→ 后检查退出码 0（`round2-format-check-after.log`）；前后 SHA 变为 `02981946…`、`db49cb6f…`。
- 数据等价证明见 §9：深比较、键序、数组序、内嵌摘要与去空白 token 流全部相等；只改格式，未改盘点结论或源资产 SHA。

## 6. 保护面与继承完整性复核

复核脚本 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/verify-final.mjs`（只读），终态 JSON 同目录 `final-verification.json`：

| 项 | 结果 |
| --- | --- |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0`（未变） |
| 继承 1884 文件 SHA 视图 | 0 missing；差异仅白名单 **6 个**：`state.ts`、`save.test.ts`、`docs/ROADMAP.md`、`docs/README.md`、两份矩阵 JSON（仅格式差异，SHA 见 §9）；意外差异 0 |
| 继承 modified 集合 | 119 / 119，无增无减 |
| 继承 untracked 集合 | 991 / 991 全在（含两份矩阵 JSON）；实际 996 = 继承 991 + 白名单新增 5 |
| 四棵保护树 | 693 文件 / 6,678,906 字节；315 + 101 + 272 + 5；聚合 SHA `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` |
| registry `black-gold/family.json` | SHA `cc5d0e81…`；`quarantined`；license `unknown`；0 blocks / 0 compositions / 0 fonts |
| 根清单 | `package.json` `930155f1…`、`pnpm-lock.yaml` `b0433ec6…` 均未变 |
| 工具链 | Node `v24.11.1`、TypeScript `6.0.3`、pnpm `12.14.0` |

## 7. 未执行项

- `pnpm test:e2e`、`pnpm test:desktop`、`pnpm package`、性能与视觉验证：本轮未运行（不在范围）。未做浏览器手工验证；本片是服务端保存链，真实 HTTP 单测已覆盖。
- G01 其他 v1 写入口、G09 读取分支、Q08 修复策略与兼容窗口：未处理、未裁决。

## 8. 回滚

只回滚本片 hunk 与新增文件，不回滚继承交付：

1. `state.ts` 与 `save.test.ts`：按逆向补丁还原到 preimage（`1a91f6ad…`、`0a8593ed…`），删除 `page-version-guard.test.ts`。
2. `ROADMAP.md`：按逆向补丁还原（preimage `c4290e59…`）。
3. 文档：删除四份新文档，运行 `node scripts/check-agent-docs.mjs --write-index` 使 `docs/README.md` 回到原状（preimage `d1497c9d…`）。
4. 不使用 `git reset` / `clean` / `checkout` / `restore` / HEAD 整文件覆盖；回滚后复核 preimage SHA 与 1110 项继承路径集合。

已执行的校验（脚本 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/rollback-check.mjs`）：

- 用本轮旧片段重建三份 preimage，SHA 与开工记录逐一相等（`state.ts` `1a91f6ad…`、`save.test.ts` `0a8593ed…`、`ROADMAP.md` `c4290e59…`）。
- 由「重建 preimage → 当前文件」生成只含本轮 hunk 的逆向补丁，三份 `git apply --check --reverse` 全部通过；补丁 SHA：`state.ts` `430df9d9…`、`save.test.ts` `9497258e…`、`ROADMAP.md` `585f6c10…`。
- 终态 SHA：`state.ts` `a0857672…`、`save.test.ts` `ee206c1d…`、`ROADMAP.md` `279f94ea…`、`README.md` `2585cfe8…`；`helpers.ts` 保持 `c511d7c5…` 未变。

收尾轮增量回滚：两份矩阵 JSON 用仓外前像逐字节还原（`9824122a…`、`edca1cbd…`）；测试回到 `d873d67f…`；文档回到 `bef95f01…`（plan）、`8417d217…`（evidence）、`531f3cec…`（handoff）、`aef17fea…`（手记）、`279f94ea…`（ROADMAP）；README 先还原文档再运行 `--write-index`，核对回到 `2585cfe8…`。仍禁止 `git reset` / `clean` / `checkout` / `restore` / HEAD 整文件覆盖。

## 9. 收尾轮返修记录（2026-11-09）

### 9.1 授权与写域

主对话独立复跑 5 文件 30 项全过、`pnpm docs:check` 与 `git diff --check` 已通过；`pnpm check` 的唯一阻断是两份继承矩阵 JSON 的格式欠账。经用户批准，本轮只把这两份文件纳入追加写域，**仅运行 Prettier**，不改字段、值、数组顺序、盘点结论或内嵌资产 SHA，不改忽略规则与其他门禁配置。

### 9.2 前像与格式整理

前像、SHA 与解析快照存于 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-exec/round2-preimage/`（清单 `round2-preimage-manifest.json`）。

| 步骤 | 命令 | 退出码 | 日志 |
| --- | --- | --- | --- |
| 格式整理前检查 | `pnpm exec prettier --check <两份 JSON>` | 1（2 文件） | `round2-format-check-before.log` |
| 仅格式化两份 JSON | `pnpm exec prettier --write <两份 JSON>` | 0 | `round2-prettier-write.log` |
| 格式整理后检查 | 同前检查命令 | 0 | `round2-format-check-after.log` |

### 9.3 数据等价证明

脚本 `round2-json-equivalence.mjs`（退出码 0），结果 `round2-json-equivalence.json`：

| 文件 | 前 SHA-256 | 后 SHA-256 | 字节（前→后） | 深比较 | 键序 | 内嵌 64 位摘要 | 去空白 token 流 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `w16-s7-p3-compatibility-matrix.json` | `9824122a8ef819e60c26b31572bfca45437348ad51ec5410d1af3ef5fb6d647e` | `02981946f4c7acec2ad5c73284f722567beb4616e3e6ffbbf066de0f45d2d52b` | 65,021 → 71,313 | 相等 | 相等 | 4 / 4 相等 | 相等 |
| `w16-s7-p4-provenance-audit-matrix.json` | `edca1cbd3516d6679c729d53a9a64883b23e7cd2ebe96279b9087612c1e2c0b5` | `db49cb6f296729a887332a2de5d0fc725dcb262657bfeb837403c70d7cd242f5` | 1,863,631 → 1,812,743 | 相等 | 相等 | 1,467 / 1,467 相等 | 相等 |

证明口径：两侧各自 `JSON.parse` 后按对象键集合/值、数组长度与顺序递归比较；键序单独比较；收集所有 64 位十六进制摘要（路径 + 值）逐项比较；再按“字符串外空白全部剥离”的 token 流比较，证明只有格式空白变化。全部为 PASS。旧 SHA 保留为历史时点，不替换历史回执。

### 9.4 测试修正

`page-version-guard.test.ts` 的「同一补丁先拒后过」改为复用同一个 `patch` 变量：升级前请求被拒，外部升级为 v2 后重发同一变量并成功，断言落盘 frontmatter 含 `title: ${patch.title}`。产品实现未改。修正后单文件 6 passed；5 文件定向套件 30 passed（`round2-targeted-suites.log`，退出码 0）。

### 9.5 证据口径修正

1. 首次 `pnpm check` 是 **3 个**格式告警（两份矩阵 + 新增测试文件），不是 2 个；后续 `format:check` 才是 2 个；本轮整理后为 0。首败日志 `pnpm-check.log` 原样保留。
2. 失败形状分层见 §0：`precondition/invalid-state`（实跑）、`env/io-error`（代码依据）、`internal/stage=http`（实跑）；保存通知属代码路径依据，实跑断言只有字节与 `revision`。
3. 保护面“预期差异”由 4 项增至 **6 项**：两份矩阵 JSON 为格式差异，SHA 已变化，不再报告为未变；其余 1884 文件视图的意外差异仍为 0。

### 9.6 本轮回滚

只撤本轮格式与测试/文档增量：两份 JSON 用前像逐字节还原；测试回到 `d873d67f…`；文档回到 §8 收尾轮所列前像；README 重新机械生成后核对。禁止破坏性 Git 命令与 HEAD 整文件覆盖。

### 9.7 收尾轮门禁复跑

| 命令 | 退出码 | 结果 | 日志 |
| --- | --- | --- | --- |
| `pnpm check` | 0 | 202 文件、2986 passed + 1 skipped；`prettier --check .` 全绿 | `round2-pnpm-check.log` |
| `pnpm docs:check` | 0 | 10 条规则全过 | `round2-docs-check.log` |
| `git diff --check` | 0 | 无输出 | `round2-diff-check.log` |

文档定稿后已在最终树复核：三条命令再次全部退出码 0（日志 `round2-pnpm-check-final*.log`、`round2-docs-check-final*.log`、`round2-diff-check-final*.log`）。
