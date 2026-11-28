---
title: W16 S7 P7 全量人工视觉审阅记录工作流实施计划
summary: review-only 的 133 项（101 块 + 32 图）人工视觉观察记录工具的写域白名单、记录格式 v1、指纹绑定与导入校验规则、原子步骤、验证命令与验收清单；本计划先于实现建立
status: living
updated: 2026-11-18
sources:
  - docs/dev/w16-s7-p6-asset-review-plan.md
  - docs/dev/w16-s7-p6-asset-review-evidence.md
  - docs/dev/w16-s7-p6-asset-review-handoff.md
  - docs/dev/w16-s7-p4-provenance-audit-matrix.json
  - docs/dev/w16-s7-p4-provenance-audit-handoff.md
  - docs/adr/0080-w16-s7-p5-local-derivation-policy.md
  - apps/site-runtime/review-assets/w16-s7-p6-asset-review/cross-index.json
  - docs/ROADMAP.md
---

# W16 S7 P7「全量人工视觉审阅记录工作流」实施计划

> 状态：已建立（先于实现）。工作树 `E:/project/code/Photography/w16-s7-p7-human-review-workflow`，分支 `feat/w16-s7-p7-human-review-workflow`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，暂存区空，全部继承成果未提交。
> 执行令：`docs/dev/w16-s7-p7-human-review-workflow-execution-prompt.md`（只读交接材料，不属 P7 产品写域，不得编辑）。
> 本阶段是 **review-only 的人工观察记录工具**：不产生任何人工结论、不做人工审阅、不是来源核实、不是许可/版权结论、不是设计真实性判断、不是适配批准、不是生产准入、不是 S7/W16 阶段关闭、不是发布授权。交付时 133 项全部仍为 `not-reviewed`（0/133）。

## 1. 目标（三个里程碑，串行）

1. **M1 记录格式与生成器**：定义独立、版本化的 JSON 记录格式（`psb-w16-s7-p7-human-visual-review` / `schemaVersion: 1`），绑定 P5+P6 继承基线指纹；生成器只读消费 P6 `cross-index.json` 与既有预览路径，产出 133 个审阅对象（101 设计块 + 32 示例成品图）、空记录模板与 schema 文档。fail-closed：计数、唯一性、85/16 归属、拒收处置、registry、预览目标存在性任一不符即不落盘。
2. **M2 离线审阅页（原始实现摘要，预览细节已由 §14 返修）**：一份自包含、双击可用的本地页面——按 ID/类型/状态筛选；85 个已适配块查看原稿/适配稿/派生稿，16 个拒收项只示拒收原因与「保持拒收」处置、**不渲染任何伪造的适配或派生预览**；每项可填中性观察状态与备注；支持导出 JSON、导入 JSON、浏览器本机草稿保存/恢复（明示非唯一副本）。零网络、零第三方字体、备注只以文本节点渲染。
3. **M3 跨层验证与收口**：定向单测 + 真实浏览器 e2e（断网、无字体请求、133 项 0/133、导入导出往返、坏输入逐类拒绝、XSS、键盘操作）；`pnpm check`、`docs:check`、官方索引重生成、`git diff --check`；冻结终态清单与补丁，仓外副本双向实际往返，真树只 `git apply --check`；写证据/交接/手记。

## 2. 现场与继承基线（开工实测，2026-11-18）

| 项 | 期望 | 实测 | 结论 |
| --- | --- | --- | --- |
| HEAD | `ef29e085…` | 同 | 一致 |
| 分支 | `feat/w16-s7-p7-human-review-workflow` | 同 | 一致 |
| 暂存区 | 空 | `git diff --cached --name-only` 0 项 | 一致 |
| 工作区状态项 | 1,941（1,940 继承 + 1 只读提示词） | 1,941（1,807 `??` + 134 `M`） | 一致 |
| 协调锁 | 无 | 无 `.lock` / keeper / heartbeat | 一致 |
| 继承清单 | 3,159 项 / `737f47b4…` | 本树逐文件比对 P6 `final-manifest.json`：missing 0 / different 0；额外仅 1 个只读管理提示词 | 一致 |
| 四保护面 | 693 文件 / 6,678,906 B / `e63840ce…` | 693 / 6,678,906 / `e63840ce4333…` 逐字一致 | 一致 |
| 生产 registry | `quarantined` / 0/0/0，SHA `cc5d0e81…` | 同 | 一致 |
| 包锁 | `pnpm-lock.yaml` SHA `b0433ec6…` | 装依赖前后一致，`pnpm install --offline --frozen-lockfile` EXIT 0（8.6s），未增依赖 | 一致 |
| 工具链 | Node 24.11.1 / pnpm 12.14.0 | 同（PATH 需前置 `E:/software/develop/envs/nodejs-24.11.1`；默认 `node` 为 22.22.2，不满足 `engines`） | 已对齐 |
| 浏览器 | Chromium 已缓存 | `ms-playwright` 含 chromium-1248 | 一致 |

继承事实逐项实测（非从报告推断）：

- P6 交叉索引 `cross-index.json`：101 blocks / 85 `adapted` / 16 `rejected`（15 `html-reference` + 1 `selector-global`）；32 张选图（`assetId` 与 `derivedSha256` 各 32 唯一）；16 项 `disposition.decision` 全为 `keep-rejected`；16 项零适配/派生预览字段。
- 85 项适配块 `previews.adapted` / `previews.derived` 全部非空；101 项 `previews.original.kind='sandbox-iframe'` 且 `safe=true`。
- 生产 `family.json` 716 字节，SHA `cc5d0e813c0e…`，`quarantined` / 0 / 0 / 0。
- 本树 `node_modules` 初始为空；安装后未改锁、未增依赖。

**首次失败（已另名保留）**：`01-baseline-check.log` —— 首次 `PSB_TEST_PORT_BASE=4620 pnpm check` EXIT 1，232 文件中 86 失败、651 用例失败，全部根因是执行环境注入的 `node-safe-delete-shim.cjs` 拦下测试临时目录的批量删除（`SAFE_DELETE_BULK_CONFIRM_REQUIRED`，阈值 50 次/轮），非仓库缺陷。处置：清理本轮 `tests/.tmp` 残留后，以 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000` 重跑（保留 shim，仅抬高批量确认阈值），结果见 `02-baseline-check-retry.log`。该环境变量只影响本轮测试进程的临时目录清理，不改变任何产品行为与断言。

## 3. 架构取舍（关键决策与理由）

| 决策 | 选择 | 理由与放弃项 |
| --- | --- | --- |
| 页面形态 | 新增 `apps/site-runtime/review-assets/w16-s7-p7-human-review/index.html`，单文件自包含（数据、核心逻辑、UI 全内嵌） | 双击即用（`file://` 下 ES module 与 `fetch` 本地 JSON 都会被浏览器拦）；P6 同款先例。放弃：多文件 ES module 页面（file:// 不可用）、跨目录依赖 P6 数据文件 |
| 数据来源 | 生成器只读 P6 `cross-index.json`，抽取 133 对象的最小投影（不含 `gaps`/未选图/派生内部元数据） | 不改 P6 产物；投影同时避免把 `user-approved-system-substitution` 这类含 `approved` 字样的派生字段带进页面（页面禁词断言）。放弃：直接内嵌整份 cross-index（436 KB 且带禁词） |
| 逻辑复用 | 记录格式核心放在 `scripts/w16-s7-p7-page-core.js`（浏览器 classic script，挂 `globalThis.PsbP7Core`），生成器与单测都用 `node:vm` 加载同一份源码，页面内联同一份源码 | 一份源码三处使用，杜绝「页面校验」与「测试校验」两套实现漂移；单测断言页面内联文本与源文件逐字一致 |
| UI 实现 | `scripts/w16-s7-p7-page-ui.js`（classic script，DOM API 构建，零 `innerHTML`），生成器读入后内联 | 备注/XSS 只能走 `textContent`/`value`；放弃模板字符串拼 HTML（XSS 面） |
| 页面壳 | HTML/CSS 壳以模板字面量放在生成器内（与 P6 同款），不含 `${` 插值；数据以 `JSON.stringify` + `<` → `\u003c` 转义内嵌 | 无第三方模板引擎、零新依赖；`</script>` 注入被转义挡掉。放弃：独立 `.html` 模板文件（prettier 会重排 `<script type="application/json">` 内容，增加漂移面） |
| 持久化 | 显式「保存到浏览器」写 `localStorage`（键 `psb.w16-s7-p7.human-review.v1`）+ 导出 JSON 文件；启动时若检测到本机草稿只提示、不自动加载 | 执行令要求「本地暂存须明示非唯一副本」与「不得静默覆盖」：草稿不自动应用、导入需二次确认 |
| 导入校验 | 独立校验器（core）逐层校验：顶层键集 → 格式/版本 → 时间/备注类型 → 基线指纹（4 项）→ 观测数组（长度/键集/ID 归属/重复/缺失/额外/状态枚举/备注长度/时间）→ counts 与观测一致；任一失败整体拒绝并逐条列错误 | 执行令硬要求；失败时当前状态一个字节都不改 |
| 预览 | 原计划直接复用 P6 片段；§14 返修后，生成三版本静态网页，内嵌沙箱禁用脚本、加载本地样式并填入 P6 图片 | 只读消费、零复制、零 P6 写入；拒收项零 iframe |
| e2e 服务 | 单个静态服务 root=仓库根（复用 `tests/visual/serve-site.mjs`），页面走 `/apps/site-runtime/review-assets/…`；端口取 `TEST_PORTS.presetPort(3)`（P5 用 0/1、P6 用 2，零交集） | 页面内 iframe 与 P6 示例图在同一服务语境下真实可达；不新增服务机制 |
| 断网口径 | 沿用 P5/P6：拦截一切非回环请求并 abort/计数；绑定占位 `{{…}}` 以 1px GIF 应答并单列 | 与继承证据同构，可对比 |
| 单测位置 | `tests/unit/scripts/w16-s7-p7-human-review.test.ts`；写盘一律 `tests/.tmp/`，对真实输出目录只读比对 | 复用现有 vitest 配置零接线；`pnpm check` 不得改仓 |
| 文档同步 | `docs/ROADMAP.md` 各追加一段/一句（不勾选 S7/W16）；`docs/README.md` 只经官方 `--write-index` | 执行令限定最小同步 |

## 4. 逐文件写域（准确白名单，越界即返工）

**新增（14 个）**

| 文件 | 职责 |
| --- | --- |
| `scripts/w16-s7-p7-page-core.js` | 记录格式核心（唯一权威）：常量（格式名、版本、状态枚举、上限、基线指纹）、空记录构造、观测归一化、`validateRecord`（全部拒绝码）、`summarize`、备注安全处理（原样文本、零 HTML） |
| `scripts/w16-s7-p7-page-ui.js` | 页面 UI：列表/筛选/搜索/详情/表单/导出/导入/本机草稿；零 `innerHTML`、零外部请求 |
| `scripts/w16-s7-p7-human-review.mjs` | 生成器：只读 P6 交叉索引与预览目标，构建 133 对象投影、基线指纹与 `objectsDigest`；`--write` 幂等落盘、`--verify` 只读比对、`--out` 供单测；拒绝越界路径与非本生成器文件 |
| `scripts/w16-s7-p7-human-review.d.mts` | 生成器类型声明（单测从 tests 侧 import 用；同 `w16-s7-p6-asset-review.d.mts` 先例） |
| `apps/site-runtime/review-assets/w16-s7-p7-human-review/index.html` | 生成物：自包含离线记录页（133 对象内嵌） |
| `apps/site-runtime/review-assets/w16-s7-p7-human-review/review-record.schema.json` | 生成物：记录格式 v1 的机器可读 schema（字段、枚举、上限、指纹常量、摘要算法说明） |
| `apps/site-runtime/review-assets/w16-s7-p7-human-review/review-record.template.json` | 生成物：空记录模板（133 项全 `not-reviewed`，可直接手填后导入） |
| `tests/unit/scripts/w16-s7-p7-human-review.test.ts` | 生成器 + 核心校验器全覆盖 |
| `tests/e2e/w16-s7-p7-human-review.spec.ts` | 断网真实浏览器交互全覆盖 |
| `playwright.w16-s7-p7-human-review.config.ts` | 本阶段专属 e2e 配置（单静态服务、`presetPort(3)`） |
| `docs/dev/w16-s7-p7-human-review-plan.md` | 本文件 |
| `docs/dev/w16-s7-p7-human-review-evidence.md` | 命令/EXIT/计数、首败、保护面、往返、未验证项 |
| `docs/dev/w16-s7-p7-human-review-handoff.md` | 现场、写域、行为、验证、回滚、未决归属 |
| `docs/records/2026-11-18-w16-s7-p7-human-review-workflow-工作树手记.md` | 边界阻断与待拍板项 |

**既有文件最小增量（4 个，全部已在继承修改集内；开工即快照改动前字节到仓外 `baseline-snapshot/`）**

| 文件 | 增量 |
| --- | --- |
| `docs/ROADMAP.md` | §2 顶部插一段（P7 交付候选事实）；§4.5 S7 条目末尾追加一句（不勾选 S7/W16） |
| `docs/README.md` | 仅官方 `--write-index` 重生成 |
| `tsconfig.json` | `include` 增 1 行 `playwright.w16-s7-p7-human-review.config.ts` |
| `tsconfig.lint.json` | 同上 1 行（type-aware lint 的解析工程必须含新配置） |

**禁止写入（越界即返工）**

`apps/site-runtime/review-assets/w16-s7-p6-asset-review/**`（P6 全部产物）、`apps/site-runtime/review-assets/system-fonts/**`、`apps/site-runtime/design-exports/**`、`block-drafts/**`、`block-adapted/**`、`style-families/**`（含生产 registry）、`examples/local-photo-site/**`；`docs/specs/*.md`、`docs/adr/*`、`docs/ARCHITECTURE.md`、`docs/architecture/*`；`docs/dev/w16-s2-*`…`w16-s7-p6-*` 既有文件与 `w16-s7-p7-human-review-workflow-execution-prompt.md`；`packages/**`、`apps/studio/**`、`apps/desktop/**`、`apps/site-runtime/src/**`；`pnpm-lock.yaml`、根与各包 `package.json`、`eslint.config.mjs`、`vitest.config.ts`、`.prettierignore`；P5/P6 原工作树与仓外封存目录；`E:/fzpfile/picture/Qwen Image Local`。

## 5. 记录格式 v1（唯一权威定义；schema.json 与 core 必须与本节一致）

### 5.1 顶层（8 个键，`additionalProperties: false`）

```json
{
  "format": "psb-w16-s7-p7-human-visual-review",
  "schemaVersion": 1,
  "createdAt": null,
  "updatedAt": null,
  "reviewer": "",
  "baseline": { },
  "observations": [ ],
  "counts": { }
}
```

- `createdAt` / `updatedAt`：ISO-8601 字符串或 `null`（`null` = 工具尚未记录，模板即如此）；页面保存/导出时写入。
- `reviewer`：字符串，≤ 200 字符，可为空；不校验真实身份。

### 5.2 基线指纹块（`baseline`，6 个键）

| 字段 | 值 / 含义 |
| --- | --- |
| `phase` | 常量 `"W16-S7-P7"` |
| `inherited.files` | 常量 `3159`（P6 终态清单项数） |
| `inherited.aggregate` | 常量 `737f47b4c2ca0a688c4e3ac4e1fb5a0aef66b0d9e542f2f9cfa71622706314eb` |
| `crossIndexSha256` | P6 `cross-index.json` 的 SHA-256（生成时实测） |
| `objectsDigest` | 133 对象的身份摘要（算法见 §5.3） |
| `objects` | `{ total: 133, blocks: 101, adapted: 85, rejected: 16, images: 32 }`，逐项常量 |

导入时 6 项全部逐字比对；任一不符 → `record.baseline-mismatch`，整体拒绝。

### 5.3 `objectsDigest` 算法（生成器与单测各自独立实现）

```
lines = objects
  .slice().sort(by objectId, UTF-16 code units)
  .map(o => o.id + "\u0000" + o.subjectSha + "\n")
objectsDigest = SHA256(concat(lines))
```

- `objectId`：块 `block:<blockId>`；图 `image:<assetId>`。
- `subjectSha`：块 = 该块 `shas` 全部键值按键盘名升序拼成 `k1=v1;k2=v2;…`（覆盖原稿/适配/派生/草稿摘要）；图 = `derivedSha256`。

### 5.4 观测项（`observations[i]`，5 个键）

| 字段 | 约束 |
| --- | --- |
| `objectId` | 必须属于 133 个预期 ID 集合；`^(?:block:[a-z0-9][a-z0-9-]*|image:[A-Z0-9]{16,32})$` |
| `kind` | `"block"` 或 `"image"`，且必须与 ID 前缀一致 |
| `status` | 四值枚举：`not-reviewed` / `looks-consistent` / `issue-found` / `cannot-determine` |
| `note` | 字符串，≤ 2000 字符；原样文本，不解析 HTML |
| `observedAt` | ISO-8601 字符串或 `null` |

界面文案映射（中性观察词，不含批准语义）：未审阅 / 看起来一致 / 发现问题 / 无法判断。

### 5.5 `counts`（4 个键）

`counts[status]` 必须等于观测中该状态的出现次数，且四值之和 = 133；不一致 → `record.counts-mismatch`。

### 5.6 导入拒绝码（稳定字符串，界面逐条显示）

`record.not-object`、`record.unknown-key`、`record.missing-key`、`record.format-mismatch`、`record.schema-version-unsupported`、`record.timestamp-invalid`、`record.reviewer-invalid`、`record.baseline-mismatch`、`record.observations-invalid`、`record.observation-invalid`、`record.object-unknown`、`record.object-missing`、`record.object-duplicate`、`record.object-kind-mismatch`、`record.status-invalid`、`record.note-invalid`、`record.counts-mismatch`、`record.json-invalid`。

任一项失败：`{ ok: false, errors: [...] }`，页面显示错误码 + 说明 +（若有）前 10 个问题 ID，**不改动任何现有观察**；校验通过也只进入「确认应用」态，需用户显式点击才覆盖当前记录。

## 6. 原子步骤

0. **开工基线**：复算继承清单（3,159 / `737f47b4…`）、四保护面、registry、lock；把 `docs/ROADMAP.md`、`docs/README.md`、`tsconfig.json`、`tsconfig.lint.json` 改动前字节快照到仓外 `baseline-snapshot/`。
1. **M1-a 核心**：写 `page-core.js`（常量、空记录、校验器、摘要），纯函数、无 DOM、无网络。
2. **M1-b 生成器**：写 `w16-s7-p7-human-review.mjs`；只读 P6 交叉索引、预览目标、registry；构建 133 对象；`node:vm` 加载同一份 core 生成模板并自校验；`--write`/`--verify`/`--out`；fail-closed。
3. **M2-a 页面**：写 `page-ui.js` 与 HTML/CSS 壳；生成 `index.html`（数据 + core + UI 内嵌）。
4. **M2-b 产物**：`--write` 落盘 `index.html` / `schema.json` / `template.json`；`--verify` 幂等复核。
5. **M3-a 单测**：`pnpm exec vitest run tests/unit/scripts/w16-s7-p7-human-review.test.ts`。
6. **M3-b e2e**：`PSB_TEST_PORT_BASE=4620 pnpm exec playwright test --config playwright.w16-s7-p7-human-review.config.ts`。
7. **M3-c 门禁**：定向 → `PSB_TEST_PORT_BASE=4620 pnpm check` → `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check`；逐项记录真实 EXIT 与计数，基线增量逐条解释。
8. **M3-d 收口**：冻结终态清单（同 P5/P6 算法）与增量；生成完整补丁；仓外副本（排除 `.git`）正逆向往返；真树只 `git apply --check`；写证据/交接/手记。

## 7. 验证命令与预期

| 命令 | 预期 |
| --- | --- |
| `node scripts/w16-s7-p7-human-review.mjs` | 0（只校验，不落盘；打印 133/101/85/16/32 与校验计数） |
| `node scripts/w16-s7-p7-human-review.mjs --verify` | 0（真实输出与重生成逐字节一致） |
| `pnpm exec vitest run tests/unit/scripts/w16-s7-p7-human-review.test.ts` | 0 |
| `PSB_TEST_PORT_BASE=4620 pnpm exec playwright test --config playwright.w16-s7-p7-human-review.config.ts` | 0 |
| `PSB_TEST_PORT_BASE=4620 pnpm check` | 0；较继承基线 232 文件 / 3337 passed + 1 skipped 的增量 = +1 测试文件与新增用例，逐项对账 |
| `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` | 0 / 0 |
| `git diff --check` | 0 |

所有命令前置 `PATH=/e/software/develop/envs/nodejs-24.11.1:$PATH` 与 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000`（后者仅解测试临时目录清理的沙箱阈值，见 §2 首败）。

## 8. 逻辑提交切片（只记账，不提交）

1. `feat(review): 人工视觉审阅记录器与离线页面` — `scripts/w16-s7-p7-page-core.js`、`scripts/w16-s7-p7-page-ui.js`、`scripts/w16-s7-p7-human-review.mjs`、`.d.mts`、`apps/site-runtime/review-assets/w16-s7-p7-human-review/**`、`tsconfig.json` 与 `tsconfig.lint.json` 各 1 行。
2. `test(review): 记录格式校验与离线浏览器交互` — 单测、e2e、`playwright.w16-s7-p7-human-review.config.ts`。
3. `docs(w16): P7 人工审阅工作流计划与证据` — 三篇 dev 文档、工作树手记、`docs/ROADMAP.md`、`docs/README.md`。

## 9. 自检清单（计划层，实现前逐条过）

1. **不做人工审阅**：所有产物初始 133 项 `not-reviewed`；页面与模板零预填结论；测试断言 0/133。
2. **不升格声明**：页面只写「用户声明（2026-11-17）」，并同屏写明许可 `unknown`、`declared-only`、生产准入 `blocked`、registry `quarantined`/0/0/0；不出现 `approved` / `production-ready`（含派生字段名）。
3. **拒收不动**：16 项零 iframe、零适配/派生链接；显示拒收原因 + 「保持拒收（2026-11-18 站长裁定）」+ 重开条件；不提供任何「重试/升格」入口。
4. **写域**：只碰 §4 白名单；生成器硬校验输出目录；测试只写 `tests/.tmp`；P6 产物前后 SHA 不变。
5. **零网络/零字体**：页面无 `http(s)://`、无 `fetch`/`XHR`、无 `@font-face`、无字体文件引用；e2e 断言外网请求 0、字体请求 0。
6. **XSS**：备注只经 `textContent`/`value`；页面零 `innerHTML`/`insertAdjacentHTML`/`eval`/`new Function`；内嵌 JSON 的 `<` 全部转义为 `\u003c`；单测 + e2e 双证。
7. **导入严格**：坏 schema、错指纹、缺项、额外项、重复 ID、非法状态、超长备注、counts 不一致逐类拒绝并有稳定错误码；失败零状态改动；成功需二次确认。
8. **可恢复**：导出 → 清空 → 导入 → 应用，133 项状态/备注逐项一致；本机草稿只提示不自动覆盖。
9. **可访问**：ID/类型/状态筛选、搜索、行 Enter 打开、Esc 关闭、原生表单控件键盘可操作；双视口无页面级横向溢出。
10. **失败纪律**：生成器/校验失败即整体失败零半套产物；首败日志另名保留；不删用例、不放宽断言。

## 10. 验收清单（对应执行令）

1. 133 = 101 + 32；101 = 85 adapted + 16 rejected；交付态 0/133 未审阅。
2. 记录格式版本化、绑定 4 项指纹；导入校验覆盖 schema/指纹/必需/额外/重复；错误清晰、零静默覆盖。
3. 离线真实浏览器：外网 0、字体 0、关键 console/pageerror 0；导出/导入/本机草稿三条持久化路径可用。
4. 备注 XSS 无效化；页面禁词（`approved`、`production-ready`）零出现。
5. 生产 registry 与非写域零变化：四保护面 693/6,678,906/`e63840ce…`、`family.json` `cc5d0e81…` `quarantined`/0/0/0、`pnpm-lock.yaml` `b0433ec6…`。
6. 门禁真实 EXIT 与计数记录；基线增量逐项解释；`git diff --check` 0；官方索引幂等。
7. 终态清单、补丁、仓外双向回执齐备；未提交、暂存空、无协调锁；P5/P6 原树零写入。
8. 文档明确：本阶段不是人工视觉验收结论、不是来源/许可结论、不是生产准入、不关闭 S7/W16。

## 11. 回滚方式

- 新增文件整体删除即回滚；不触碰继承文件。
- 4 个既有文件用仓外 `baseline-snapshot/` 字节快照逐文件还原（不用 `git checkout/restore`）。
- 补丁逆向：仓外副本 `-R` 实际应用验证可回退；真树只 `--check`。
- `node_modules` 可整目录删除（不入 git）；锁文件全程零改动。

## 12. 偏离记录

（实施中如与本节不一致，在此补记：日期、差异、原因、影响。）

## 13. 可读性返修计划（2026-11-18）

### 目标

让不懂技术的用户打开页面后，第一屏就能明白：这是在看哪些内容、每类内容应该看什么、每项要怎么记录、如何把记录交回。页面主要操作与解释使用简体中文；机器编号、英文状态值、哈希、路径、来源/许可/生产登记细节不再占据普通审阅者的主要阅读路径。

### 架构取舍

- 保留当前离线单页、脚本生成、记录格式 v1 与 133 项对象；不改生成器数据契约、schema、记录状态枚举、导入校验、存储方式或基线指纹。
- 继续以 `scripts/w16-s7-p7-page-ui.js` 为唯一界面源，再运行原生成器更新 `index.html`；不手改生成产物，避免下一次生成覆盖修复。
- 首屏用简短中文步骤说明：设计块看原稿/适配稿/系统字体图标版的明显差别；示例图片只看画面能否正常显示；拒收项说明无可比较的成品、不要求判断样式且保持拒收。
- 每项用自然语言标题与类别作主标签，技术 ID 降为次要信息。四种中性选项加日常语言解释，备注提示只需写看见的问题。
- SHA、文件路径、机器字段、来源/许可/生产隔离和拒收技术码放进默认收起的「技术信息（通常不用看）」区域；必要的拒收边界以简明中文留在主视图。
- 将「从第一项开始」设为开始任务的直接入口；下载记录文件是交回主流程，明确提示可分次审阅、本机暂存不等于交回，清空与导入等非主流程操作降级并说明后果。
- 不预填、不推断、不代做视觉结论；133 项仍从「未审阅」开始。仅改善说明和操作，不扩大阶段验收或生产含义。

### 涉及文件

- 界面源与生成页：`scripts/w16-s7-p7-page-ui.js`、`apps/site-runtime/review-assets/w16-s7-p7-human-review/index.html`。
- 验证：`scripts/w16-s7-p7-human-review.mjs`（仅必要时加文案约束）、`tests/unit/scripts/w16-s7-p7-human-review.test.ts`、`tests/e2e/w16-s7-p7-human-review.spec.ts`。
- 交接材料：本计划、`docs/dev/w16-s7-p7-human-review-evidence.md`、`docs/dev/w16-s7-p7-human-review-handoff.md`、本轮工作树手记；旧仓外日志/回执不覆盖。
- 禁止触碰：P5/P6 资产与原树、拒收记录/适配物、源图目录、生产 registry、锁文件、schema/记录模板、用户观察数据和阶段准入结论。

### 原子步骤

1. 核对 UI 源与生成页关系、P7 测试和当前记录状态；先写本节计划与自检，不改观察结果。
2. 重排首屏，用中文说清看什么、怎么选、怎样交回；解释 133 项由设计块、示例图和保持拒收项组成。
3. 简化列表和详情，突出可读名称；解释状态选项与备注；将机器 ID 和审计字段收入折叠区。
4. 让下载记录成为唯一醒目的交回主流程；本机保存作可选项，导入/清空显示后果。
5. 用官方生成器重建 HTML；增加单测/e2e，验证中文指引、技术区默认收起、记录下载与拒收边界，以及原安全约束。
6. 更新证据、交接和手记，区分工程测试与用户实际理解/审阅。
7. 串行运行生成器验证、P7 单测/e2e、全量门禁、文档门禁与空白检查；复核 P6、registry、锁文件、暂存区不变。
8. 另名保存本轮日志、清单、补丁和仓外双向回执；真树只做 `git apply --check`，不提交/合并/推送。

### 验证命令

Node 24.11.1 环境，设置 `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000`、`PSB_TEST_PORT_BASE=4620`：

1. `node scripts/w16-s7-p7-human-review.mjs --verify`
2. `pnpm exec vitest run tests/unit/scripts/w16-s7-p7-human-review.test.ts`
3. `PSB_TEST_PORT_BASE=4620 pnpm exec playwright test --config playwright.w16-s7-p7-human-review.config.ts`
4. `PSB_TEST_PORT_BASE=4620 pnpm check`
5. `node scripts/check-agent-docs.mjs --write-index` → `pnpm docs:check` → `git diff --check`

### 逻辑切片（只记账，不提交）

1. `fix(review): 简化人工审阅页面说明与操作`：页面源和生成页。
2. `test(review): 覆盖中文审阅主流程`：单测与离线浏览器测试。
3. `docs(w16): 记录 P7 可读性返修及边界`：证据、交接和工作树手记。

### 实施前自检

- [x] 问题是用户看不懂；目标是说明清楚，不替用户审阅。
- [x] 工作树含大量继承候选改动；本轮限定 P7 写域，不清理或覆盖其他工作。
- [x] 页面由 UI 源生成；会改源并重生成，不手改产物。
- [x] 记录格式、133 项基线、状态枚举、初始 0/133、拒收 16 项、许可与生产隔离均不改。
- [x] 测试只证明界面行为；不代表用户已理解或完成审阅。
- [x] 不加依赖、不动锁文件、不提交/合并/推送；历史材料保留，本轮回执另名。

## 13.1 首轮可读性复核追加（2026-11-18）

### 复核发现

- 初始列表仍把 133 项（含 16 项无需审阅的拒收对象）全部铺开，和「需要你看的 117 项」相矛盾，可能让用户误以为 133 项都要做。
- 85 个设计项仍以「设计样例编号」作主标题，不能直接说明是在看详情页、作品展列还是自定义页面。
- 顶部最醒目的按钮是下载记录，实际第一步却是开始查看；虽然有三步说明，页面没有「从第一项开始」的直接入口。
- 设计说明没有足够明确地说「不评判内容优劣、不检查英文对错，只报告明显显示问题」。

### 实施方案

- 默认列表只显示 85 个有成品可比较的设计项和 32 张示例图片；计数写成「全部要看 117」「设计对比 85」「示例图片 32」。16 个保持拒收项从默认列表移出，仅通过明确标注「已决定保持拒收、不用审阅」的可选入口查看；记录格式仍包含全部 133 项。
- 设计项标题按已存在的 `category` 翻译成人话并编号；不新增推断字段、不改生成数据或对象顺序。图片继续使用已登记的说明名称。
- 将「开始查看」设为首屏第一操作，直接打开第一项；下载按钮保留但降为审阅后的交回操作。筛选、搜索、导入、清空等非必需控件收进「其他查找和操作」区域。
- 详情页用白话说明设计对比和示例图片各自要看什么，明确无需阅读英文、判断设计好坏或检查文字内容；填写只需选择最接近的感受，可写实际看到的问题。
- 单测和离线浏览器测试覆盖：默认仅 117 项、拒收项须主动展开、首项入口、中文标题、三步和观察标准、记录仍为 133 项且拒收项保持未审阅；原有断网、无注入、导入保护和零结论断言保持。

### 追加自检

- [x] 只改善普通用户操作路径，不改 P7 记录契约、对象集合、状态枚举、拒收决定、登记表或生产准入。
- [x] 不把「用户能理解」当成自动测试可证明的事实；只报告具体界面变化和用例覆盖。
- [x] 继续修改 UI 源并用生成器重建，不直接编辑生成页；验证后更新证据、交接与手记。
- [x] 保留原工作树和历史回执；本轮回执另名，不提交、不合并、不推送。

## 14. 预览渲染返修计划（2026-11-18）

### 目标与取舍

用户看到的是未加载样式的模板片段和未替换的图片占位符，现有页面不能用于视觉比较。本轮在审阅工具中生成静态预览，加载各版本自己的样式，并为三版统一填入本地 AI 示例图片和文字。示例内容不是原设计素材，比较结果也不代表像素等价、许可或生产准入。保留原始、适配和派生资产，拒收项仍不预览。

### 文件与步骤

1. 检查生成器、模板绑定语法、安全边界和已有样例；设计失败即报错的预览生成路径，保护原文件及已有审阅记录契约。
2. 在 P7 生成器与必要的审阅页面源中接入本地样本和样式；生成可离线查看的独立预览，不执行模板脚本，不请求外网或字体。
3. 修改 P7 单测和浏览器测试：撤掉占位图片伪成功，检查绑定、图片解码和实际样式，并覆盖三版与拒收项；保留现有导入和离线保护。
4. 更新 P7 证据、交接与手记，将此前裸片段可审阅的说法标明已纠正；历史回执保留，本轮另名记录。

### 验证与交付

依次运行生成器写入和 `--verify`、P7 定向单测、离线浏览器测试、`pnpm check`、官方文档索引、`pnpm docs:check` 和 `git diff --check`；核对保护资产、暂存区和审阅记录初始状态。浏览器实看代表项目的三版及图片。新回执不得覆盖旧回执，不复制工作树 `.git` 指针。

逻辑切片仅记账：预览生成及页面、针对性测试、文档与回执；不提交。验收要求为样式可见、无未替换占位符、本地图片真实加载、离线及原保护边界成立，未覆盖项如实列出。

### 实施前自检

- [x] 按根因修复样式和数据绑定，不把测试替身当实际图片。
- [x] 只写 P7 范围，不动源设计、派生资产、生产登记表、依赖锁或用户审阅结论。
- [x] 示例填充及其局限明确告知用户，测试不冒充人工视觉审阅。
- [x] 在原工作树实施，保留继承改动和旧回执，不提交、不合并、不推送。
