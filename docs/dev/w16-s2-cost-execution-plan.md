---
title: W16 S2 性价比阶段执行计划与自检
summary: 101 份 v3 板块清单草稿、来源/字体/12 脚本只读审计、loader/registry 测试扩展与接力文档收敛的执行计划；含分片边界、验证命令、验收与精确回滚
status: living
updated: 2026-11-03
sources:
  - AGENTS.md
  - docs/ROADMAP.md
  - docs/adr/0061-block-page-style-architecture.md
  - docs/adr/0062-w16-s2-resource-contract-registration.md
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-s2-handoff-checklist.md
  - docs/dev/w16-s2-strong-execution-plan.md
---

# W16 S2 性价比阶段执行计划与自检

本文件是执行前计划，不是验收报告。执行结果另见本阶段的审计证据、校验 JSON 与最终回复；
验收结论由主对话给出，本线程不宣称 S2 收口，也不进入 S3。

## 0. 执行前检查（已完成）

| 检查 | 结果 |
| --- | --- |
| 实际 git 根 | `E:/project/code/Photography/w16-s2-block-assets` |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0`（detached） |
| 暂存区 | 空（无 staged 改动） |
| 工作区基线 | 继承大量未提交的 S0/S1/S2 交付；本轮禁止 reset / checkout / restore / clean / 整文件覆盖 |
| 本工作树 `.lock` | 执行开始时不存在；已按 G2-11 取得（pid 49744，真实存活，`mode: session`） |
| W14 工作树 | `E:/project/code/Photography/templates-w14`，HEAD `cfd21db796daf0b00531e2f1951f86b80ed29771`，只读；其 `.lock`（10-31）不触碰 |
| 归档基线 | `apps/site-runtime/design-exports` 实测 101 目录 / 315 文件 / 2,719,302 字节，与证据 JSON 一致 |
| 生产族根 | `apps/site-runtime/style-families/black-gold/family.json`：`blocks/compositions/fonts` 全空、provenance quarantined、version `0.1.0` |
| 子代理能力 | 可用 `Agent`（general-purpose，具备 Read/Grep/Glob/Bash/Edit/Write）；本轮 6 个固定分片并行派发 |
| 临时工具可行性 | esbuild 0.28.2 可用；`packages/templates/src/index.ts` 以 `--conditions=@psb/source` 打成 CJS 后，`computeManifestDigest` / `computeFileSha256` / `BlockManifestSchema` 实跑可用 |

## 1. 目标与授权边界

### 1.1 本轮目标

1. 为 101 个首批板块各写一份 v3 `block.json` **清单草稿**（`apps/site-runtime/block-drafts/<id>/block.json`），逐份完成形状、结构、摘要与源字节校验。
2. 完成 101 项来源链、字体引用与 12 个脚本的**只读审计**，输出机读附件与一份可复核的审计文档。
3. 在 `tests/unit/templates/**` 扩展 loader/registry 的批量与资源闭包用例。
4. 收敛活文档中的 S2 状态：明确“草稿与审计已交付”不等于“S2 收口”，更不等于“101 项生产准入”。
5. 把 S3 所需输入、缺失证据与逐项阻断写清楚，交给主对话。

### 1.2 明确不做

- S3：CSS AST 收窄、HTML ID/ARIA/SVG 重写、字体下载/子集化、视觉配对与像素基线。
- S4～S7：内容绑定、SSR、Studio、旧资产退场、最终构建/发布验收。
- 生产准入：不改 `style-families/black-gold/family.json`，不增 `blocks[]` 条目，不复制任何适配产物进族根。
- 不改任何 `packages/**` 实现、schema、公开接口、诊断表、迁移逻辑。
- 不改原始 `design-exports` 字节、W14、主仓、其他工作树、冻结规格、历史 ADR/记录、根配置与依赖。
- 不执行任何源稿脚本、不下载字体、不访问脚本内嵌外链。

## 2. 六种状态的区分（不得互相替代）

| 状态 | 本轮结论 | 证据位置 |
| --- | --- | --- |
| ① 首批名单 | 101 项已由站长确认（P1），本轮逐项一一对应 | 本计划 §7 分片、`docs/dev/w16-s2-cost-partitions.json` |
| ② 档案复制一致性 | 101/315/2,719,302 字节，复制前后零差异 | `docs/dev/w16-s2-design-exports-evidence.json`；本轮复核值 |
| ③ 来源/许可/脚本证据 | 逐块来源链 + 字体缺口 + 12 脚本静态审阅；未知保持 unknown | `docs/dev/w16-s2-provenance-audit.md` 与 `w16-s2-*` 机读附件 |
| ④ 草稿形状与摘要正确性 | 101 份过 `BlockManifestSchema`、结构校验与 `computeManifestDigest` 复核 | `docs/dev/w16-s2-draft-verification.json` |
| ⑤ 适配与视觉验收 | **未做**（S3 起） | 不在本轮产物中 |
| ⑥ 生产准入 | **未做**；生产注册表仍为空 | `family.json` 原样、registry 复核 |

## 3. 架构取舍

1. **草稿是清单层草稿，不是可加载的生产 `BlockBundle`。**
   `block.json` 声明 `index.html` / `style.css` / `script.mjs` 的源字节摘要，但 `block-drafts/<id>/` 下**不放**这些文件。指向草稿目录调用 `loadBlock` 会在读文件阶段失败，这是刻意状态；生产注册表只扫 `style-families/<family>/blocks/**`，不会收录草稿。文档与校验 JSON 都显式写明这一点。
2. **源稿摘要与适配摘要分开。**
   变体 `files.sha256/bytes` 与 `provenance.sourceSha256` 均取归档原字节；`provenance.adapted` 缺席。S3 产出适配稿后必须重算，不能沿用草稿摘要。
3. **不发明输入、参数、变体、能力与降级策略。**
   - `inputs: []`；`paramsSchema` 为显式空对象 schema（`{type:'object',properties:{},additionalProperties:false}`，表示“源稿没有参数”，不是新设计）。
   - 仅一个 `default` 变体（`默认 / Default`）；源稿没有变体分支。
   - `capabilities` / `layoutBehavior` / `fallback` / `preview` 全部缺席；HTML 里的 `{{#items}}` / `{{item.*}}` 占位符只进审计清单，供 S4 绑定设计，不在本轮声明为 `inputs`。
   - `fonts: []`：族根当前没有字体资源，声明字体 ID 会破坏字体闭包；字体缺口由审计记录。
4. **`pageKinds` 逐块按内容语义审定，原 `kind` 只作单块证据。**
   判定规则（子代理必须逐块写 rationale）：
   - 基线：原 `block.json.kind` 是同块声明，**不是**批次推断；`feature` 批次内同时存在 `detail-preset` / `gallery` / `custom`，禁止按目录前缀一刀切。
   - `detail-preset`：实体中心的单作品版式 → `['detail-preset']`；不扩宽（扩宽需 S3 适配与视觉验收）。
   - `gallery`：集合展示 → 基础 `['gallery']`；无筛选/排序/加载更多控件且不依赖页题时加 `home`；作为自包含通用图片段时可加 `custom`。最多 3 个。
   - `custom`：静态 Hero/编辑式/声明式段 → 基础 `['custom']`；无实体依赖、无集合循环时加 `home`、`about`；含集合循环且是图库主体时可加 `gallery`。最多 3 个；若会到 4 个，停下交主线程复核。
   - 禁止五值全开；禁止无语义证据扩宽；内容与原 kind 冲突时保留原 kind 作基线、只加结构证据支持的附加用途，并在 rationale 标记 `kind-content-mismatch` 交主线程复核。
   - 依据信号：`{{#items}}` 循环、单作品引用 `{{item.0.*}}`、筛选/排序控件、页题占位符、EXIF/相机元数据、导航/页脚标记、标题层级、图片数量。
5. **`category` 取原 per-block `kind`。** 它是分类字段，不是渲染规则；不新造类别词汇。
6. **许可只写证据能支撑的状态。**
   初稿 `license: { status: 'unknown', note: ... }`；B1 只在找到许可文件/声明时升级为 `identified`，`confirmed` 需要站长确认，本轮不写。找不到证据就保持 unknown。
7. **摘要单点复用。**
   所有清单 digest 由 `packages/templates/src/family.ts` 的 `computeManifestDigest` 计算；文件摘要由 `computeFileSha256`。临时工具把包源用 esbuild 打成 OS 临时目录的 CJS（`--conditions=@psb/source`），不新增依赖、不改根配置、不在仓内留生成脚本。
8. **验证与生产加载同口径。**
   草稿逐份通过：`BlockManifestSchema.safeParse` → `validateBlockManifestStructure`（直接从 `block-manifest.ts` 引入，与 loader 同一实现）→ digest 重算 → 证据 JSON / 实际字节三方对照。
9. **子代理写范围互斥。**
   A 分片只写自己的草稿目录与两份 JSON；B1/B2 只写各自审计附件；C 只写一个新测试文件；主线程独占审计正稿、集成合并与活文档。

## 4. 文件范围

### 4.1 新增

| 路径 | 内容 | 写入者 |
| --- | --- | --- |
| `apps/site-runtime/block-drafts/<id>/block.json` × 101 | v3 清单草稿 | A1/A2/A3（各自分片） |
| `docs/dev/w16-s2-cost-execution-plan.md` | 本计划 | 主线程 |
| `docs/dev/w16-s2-cost-partitions.json` | 101 项固定分片与写边界 | 主线程 |
| `docs/dev/w16-s2-pagekinds-a1.json` / `a2` / `a3` | 逐块 pageKinds + 信号 + rationale | A1/A2/A3 |
| `docs/dev/w16-s2-draft-verify-a1.json` / `a2` / `a3` | 分片逐份校验结果 | A1/A2/A3（生成器写） |
| `docs/dev/w16-s2-draft-verification.json` | 101 份合并校验结果 | 主线程 |
| `docs/dev/w16-s2-provenance-matrix.json` | 101 项来源/许可/字体证据矩阵 | B1 |
| `docs/dev/w16-s2-font-inventory.json` | 字体引用与缺口清单 | B1 |
| `docs/dev/w16-s2-script-findings.json` | 12 脚本逐份静态审查结果 | B2 |
| `docs/dev/w16-s2-provenance-audit.md` | 审计正稿（来源+字体+脚本+S3 输入/阻断） | 主线程（汇总 B1/B2） |
| `docs/dev/w16-s2-cost-lock.json` | 本会话锁链与释放记录 | 主线程 |
| `tests/unit/templates/batch-resource.test.ts` | 批量/资源闭包/顺序/`other`/隔离用例 | C |
| `.lock` | 运行态锁，收尾删除 | 主线程 |

### 4.2 精确修改

| 路径 | 修改内容 |
| --- | --- |
| `docs/dev/w16-s2-handoff-checklist.md` | 批次 A/B/C 状态、产物指针、S3 依赖与“未准入”口径（批次 D 仍只由主会话发布） |
| `docs/dev/w16-block-page-style-implementation-plan.md` | S2 实际状态、草稿/审计/测试交付指针与 S3 前置 |
| `docs/ROADMAP.md` | §2 的 W16 S2 段落、§4.5 的 S2 勾选与状态句（仍不勾 S3，不写 S2 收口） |
| `AGENTS.md` | §4 路由行：诊断条数不再硬编码「50 条」，改为以 `diagnostics.md` 当前表为准；新增闸门指向 `diagnostics.md` §12 |
| `docs/README.md` | 仅机械重生成（`node scripts/check-agent-docs.mjs --write-index`） |

### 4.3 只读

`apps/site-runtime/design-exports/**`、W14 全树、`style-families/black-gold/**`、`packages/**`、`docs/specs/**`（冻结）、`docs/adr/**`、`docs/records/**`、S0/S1 既有交付、根 `package.json` / lockfile / TS 版本 / 根配置。

## 5. 原子步骤

| 步 | 动作 | 完成判据 |
| --- | --- | --- |
| S0 | 执行前检查 | 见 §0 表 |
| S1 | 取得 `.lock` | 保管进程真实存活；`.lock` 字段齐全；外部 `tasklist` 可核验 |
| S2 | 写本计划 + `w16-s2-cost-partitions.json` | 101 项无遗漏/无重叠；自检通过 |
| S3 | 建临时工具（bundle / 生成器 / 结构信号脚本） | digest 冒烟通过；不写仓内脚本、不改依赖 |
| S4 | 并行派发 A1、A2、A3、B1、B2、C | 每个子代理收到完整目标/输入/写范围/禁写/验证/报告格式 |
| S5 | 审阅子代理产物 | 分片覆盖 101/101；草稿形状/结构/digest 全绿；测试文件只碰 `tests/unit/templates`；审计附件齐全 |
| S6 | 串行合并 B 可证字段进草稿 | 只并 `license` 等有证据字段；不写 `adapted`/`approved`/`reviewedBy` |
| S7 | 重算全部 digest 并再校验 | 101/101 通过；合并前后差异可列举 |
| S8 | 生产注册表非收录复核 + 归档复测 | registry 仍 0 块；101/315/2,719,302 零差异 |
| S9 | 活文档收敛 + `docs/README.md` 重生成 | `docs:check` 通过 |
| S10 | 定向测试 → `pnpm check` → `pnpm docs:check` → `git diff --check` | 记录退出码、用例数、首败与复跑 |
| S11 | 释放锁并记录 | 仅释放本会话锁；保管进程停止；W14 锁未触碰 |
| S12 | 交最终报告 | 含【当前状态】【后续建议】；不宣称主对话验收 |

## 6. 临时工具（仓外，OS 临时目录）

目录：`C:/Users/fzp/AppData/Local/Temp/w16-s2-cost/`

1. `templates-bundle.cjs`：`esbuild packages/templates/src/index.ts --bundle --platform=node --format=cjs --conditions=@psb/source`。另建一个入口 `verify-entry.ts`，除公共导出外额外导出 `validateBlockManifestStructure`（直接从源文件引入，仅作校验，不改包）。
2. `profile-blocks.mjs`：对指定 ID 集合输出紧凑结构信号（循环数、单作品引用、筛选控件、页题/导航/EXIF 标记、标题与图片数、脚本存在），供 A 子代理判定 `pageKinds`。
3. `gen-drafts.mjs`：读取 `w16-s2-cost-partitions.json`、证据 JSON、归档 `block.json`、分类 JSON；构造草稿；执行三重校验；写 `block.json` 与分片校验 JSON。支持 `--partition a1|a2|a3`、`--verify-only`、`--merge-audit`。
4. 工具源码摘录写入本计划附录 A，确保算法可复核；工具本身不进仓库。

## 7. 子代理分片（委派前已固定）

机读真源：`docs/dev/w16-s2-cost-partitions.json`（写后与磁盘实测对照：101 唯一、0 缺失、0 多余）。

| 分片 | ID 集合 | 数量 | 允许写入 | 禁止写入 |
| --- | --- | --- | --- | --- |
| A1 | `fp-new-01`～`fp-new-49` | 49 | 这些 id 的 `block-drafts/<id>/block.json`；`w16-s2-pagekinds-a1.json`；生成器写出的 `w16-s2-draft-verify-a1.json` | 其他分片、生产族根、packages、原始归档、其他 docs |
| A2 | `fp-old-17`～`fp-old-31` + `wf-old-01`～`wf-old-08` | 23 | 同上（`-a2`） | 同上 |
| A3 | `hl-new-50`～`hl-new-70` + `wf-old-09`、`wf-old-10-mosaic`、`wf-old-11`～`wf-old-16` | 29 | 同上（`-a3`） | 同上 |
| B1 | 101 项来源/字体/许可证据 | — | `w16-s2-provenance-matrix.json`、`w16-s2-font-inventory.json` | `block.json`、草稿目录、其他 docs、原始归档 |
| B2 | 12 个 `script.mjs` 静态审查 | 12 | `w16-s2-script-findings.json` | 任何 block.json、草稿、脚本执行、外链访问 |
| C | loader/registry 测试扩展 | — | `tests/unit/templates/batch-resource.test.ts` | `packages/**`、既有测试文件（除发现冲突需先报告） |

A 分片的共同纪律：

- 只读 `apps/site-runtime/design-exports/<id>/`、证据 JSON、W14 同 id 原件（只读）。
- 页面用途逐块判断，先跑结构信号脚本；不按批次目录机械套用；不五值全开；每块写 rationale。
- 只通过生成器写草稿；不手改 `block.json`、不新增 schema 外字段。
- 不执行脚本、不下载字体、不改原档、不碰生产 family。
- 报告必须含：处理数量、逐块异常清单、生成器输出摘要、任何与证据不符的字节/摘要。

B1/B2 的共同纪律：只读、不执行、不联网；未知保持 unknown；区分“用户确认”与“文件可证”；每个缺口写清对适配/执行/准入的阻断。

C 的纪律：只用 `MemoryResourceSource` / 临时目录 / 测试夹具；不读真实 apps 目录；不把偶然行为写成契约；发现实现 bug 时写最小失败用例并报告，不改 packages、不放松断言。

## 8. 草稿形状（生成器唯一口径）

```json
{
  "manifestVersion": 1,
  "renderContractVersion": 3,
  "id": "<原 id>",
  "version": "0.1.0",
  "styleFamilyId": "black-gold",
  "familyVersion": "0.1.0",
  "name": { "zh-CN": "<原 name.zh-CN>", "en-US": "<原 name.en-US>" },
  "category": "<原 kind>",
  "provenance": {
    "status": "quarantined",
    "archiveBatch": "w14-2026-10",
    "archiveKey": "design-exports/<id>",
    "sourceSha256": { "html": "...", "css": "...", "script": "..." },
    "license": { "status": "unknown", "note": "源档案未附许可文件；许可与字体证据见 w16-s2-provenance-audit.md" }
  },
  "pageKinds": ["..."],
  "inputs": [],
  "fonts": [],
  "variants": [
    {
      "id": "default",
      "name": { "zh-CN": "默认", "en-US": "Default" },
      "files": {
        "html": { "path": "index.html", "sha256": "...", "bytes": 0 },
        "css": { "path": "style.css", "sha256": "...", "bytes": 0 },
        "script": { "path": "script.mjs", "sha256": "...", "bytes": 0 }
      },
      "paramsSchema": { "type": "object", "properties": {}, "additionalProperties": false }
    }
  ],
  "digest": "<computeManifestDigest 结果>"
}
```

说明：`script` 仅在源稿确有 `script.mjs` 时出现；`bytes` 为实际字节数（本示例用 0 占位，生成器写真实值）。

## 9. 验证命令与判据

| 命令 | 判据 |
| --- | --- |
| `node <temp>/gen-drafts.mjs --partition a1`（a2/a3 同） | 分片 101 子集逐份：证据存在、字节/摘要一致、schema 通过、结构 0 诊断、digest 自洽 |
| `node <temp>/gen-drafts.mjs --verify-only` | 101/101 通过；ID 集合与磁盘一一对应；草稿目录仅含 `block.json` |
| 定向测试：`pnpm exec vitest run tests/unit/templates` | 全绿；记录文件/用例数 |
| `pnpm check` | 退出码 0；记录类型/lint/格式/单测数字 |
| `pnpm docs:check` | 退出码 0；记录规则数 |
| `git diff --check` | 退出码 0（无空白错误） |
| 归档复测 | 101 目录 / 315 文件 / 2,719,302 字节，零差异 |
| 生产注册表 | `createBlockRegistry`（经现有单测或临时只读校验）仍列出 0 块；`family.json` 字节未变 |

不跑 e2e / visual / desktop；不改夹具，故不跑 `fixtures:verify`。

## 10. 建议提交切片（仅规划，本轮不提交）

1. `docs(dev): W16 S2 性价比执行计划与固定分片边界`
2. `feat(block-assets): 101 份 v3 板块清单草稿与逐份校验`
3. `docs(dev): 101 项来源/字体证据与 12 脚本只读审计`
4. `test(templates): 批量资源闭包、目录顺序与失败隔离用例`
5. `docs: S2 性价比阶段接力状态收敛（S2 仍未收口）`

## 11. 验收清单（映射用户 10 条）

1. 原始归档 101/315/2,719,302 不变、摘要零差异 —— S8 复测 + 证据 JSON 对照。
2. 101 份草稿与原 id 一一对应；形状/结构/digest 可复核 —— 分片校验 JSON + 合并校验 JSON。
3. 来源/字体/12 脚本审计完整；已知/未知分开 —— 审计正稿 + B1/B2 附件。
4. 无伪造 approved / license / adapted / 视觉结论 —— 字段白名单与审计纪律；最终全文检索复核。
5. 生产清单保持轮初状态；草稿不进 registry —— family.json 字节复核 + registry 0 块复核。
6. 新契约分支有测试；既有行为无回归 —— 新测试 + `pnpm check` 全量。
7. 子代理分工、写范围、集成结果可核验 —— 本计划 §7 + 分片 JSON + 最终报告。
8. S2→S3 接力不再要求“先生产登记再适配” —— 交接清单与实施计划的状态句。
9. 本阶段待拍板项为零；客观证据缺口有归属与阻断 —— 审计正稿 §缺口。
10. 本轮改动可与继承基线区分、可精确回滚 —— §4 清单 + §12 回滚步骤。

## 12. 精确回滚

只回滚本轮新增/修改，不整文件恢复继承内容：

1. 删除 `apps/site-runtime/block-drafts/`（本轮新建目录，删除前确认其中只有 101 个 `block.json`）。
2. 删除本轮新增的 `docs/dev/w16-s2-{cost-execution-plan,cost-partitions,pagekinds-a1,pagekinds-a2,pagekinds-a3,draft-verify-a1,draft-verify-a2,draft-verify-a3,draft-verification,provenance-matrix,font-inventory,script-findings,provenance-audit,cost-lock}.{md,json}`。
3. 删除 `tests/unit/templates/batch-resource.test.ts`。
4. 对 §4.2 的五份文档：按本轮保存的“改前副本”（OS 临时目录）做逐处反向编辑；若文件在本轮后又被他人改动，禁止覆盖，改为补丁式反做并记录。
5. 删除 `.lock`（仅在正常收尾释放后）与临时工具目录。
6. 不触碰：原始归档、W14、生产族根、packages、冻结规格、S0/S1 交付、其他工作树。

## 13. 待拍板项

本阶段相关待拍板项：**0**。理由：

- 101 项首批名单、单块原子性、仅 black-gold、资源契约版本、生产清单为空、快照仅计划接口、core-schema 仅 zod —— 均为已确认事实，不重复确认。
- `pageKinds`、`category`、`license` 的取值由内容/证据按 §3 规则决定，属于执行判断，不是用户取舍。
- 生产准入、S3 适配、P2/P3/P4 政策不在本轮授权内，不构成待拍板。
- 若执行中出现“证据只能二选一”的真实用户取舍，先在本对话向用户提出并记录决定，再继续；不得改名为“风险/后续建议”。

## 14. 自检结果

- [x] 101 项分片完整无重叠：49 + 23 + 29 = 101，程序化对照 0 缺失 / 0 多余。
- [x] 写范围互斥：A1/A2/A3 草稿目录与 JSON 互不重叠；B1/B2/C 各自独立；主线程独占审计正稿与活文档。
- [x] 禁止项核对：未计划修改 packages / 生产族根 / 原始归档 / 冻结规格 / 根配置；未计划执行脚本/下载字体。
- [x] 状态六分法写入 §2，S2 收口语义与 S3 依赖写入 §1/§9。
- [x] digest 单点复用，临时工具仅使用包内实现；无第二算法。
- [x] 草稿“非可加载”与“源摘要 ≠ 适配摘要”写入 §3/§8。
- [x] 验证命令与仓库 `package.json` 对齐（`pnpm check`、`docs:check`、定向 vitest）。
- [x] 回滚只删本轮新增 + 精确反做，不整文件恢复继承内容。
- [x] 锁：真实存活进程（pid 49744），三字段齐全，外部可核验；子代理共用本会话锁。

## 附录 A：临时工具关键实现口径

- 生成器在写入前对每个 ID 依次核对：
  1. `design-exports/<id>/` 存在，`block.json` 可解析，`id` / `kind` / `name` 与证据一致；
  2. 证据 JSON 中该 id 的每个文件 `bytes` / `sha256` 与实际文件一致；
  3. `pageKinds` 解析 JSON 中存在该 id 且有 rationale，值在 `PageKindSchema` 枚举内、无重复、1–3 个；
  4. 构造草稿 → `BlockManifestSchema.safeParse` → `validateBlockManifestStructure` → `computeManifestDigest`；
  5. 写 `block.json` 后重新读回、再算一次 digest，防写入损坏。
- 校验 JSON 的每块记录：`schema`、`structure`、`digest`、`source-bytes`、`source-sha256`、`evidence-entry`、`draft-dir-clean`（目录内是否只有 `block.json`）。
- `--merge-audit` 只接受 B1 矩阵中 `license.status ∈ {unknown, identified}` 且带证据路径的变更；`confirmed`、`approved`、`adapted` 一律拒写。
