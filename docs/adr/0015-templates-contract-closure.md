---
title: ADR-0015 P2 `templates` 收口：内置预设归属、zod 依赖与 warning 通道
summary: P2 工作树交上来三处契约没说清/两处正文不一致。本 ADR 一次裁定：内置预设根与归属（D-064）、`templates` 直接依赖 zod@4.6.7（D-065）、warning 级发现不走 `Result` 而走 `scanStyles`（D-066）
status: accepted
date: 2026-10-18
deciders: 主会话（P2 工作树手记 A-01～A-03 的三条待拍板）
sources:
  - docs/specs/template-contract.md
  - docs/architecture/packages.md
  - docs/dev/toolchain.md
  - docs/specs/checks.md
  - "docs/records/2026-10-18-C-工作树手记.md"
---

# ADR-0015 P2 `templates` 收口：内置预设归属、zod 依赖与 warning 通道

## 1 背景

P2「`templates` 契约级实现」单工作树（`feat/c-templates`，`E:\project\code\Photography\templates-C`）已把 L3 包从空壳做到契约级：`template.json` 的 zod schema、10 个插槽封闭集、`loadTemplate` 的 14 条顺序校验、`scanStyles`（`postcss@8.5.30`）、`checkSwapCompatibility`、`resolveTemplate`、`collectPresetFiles`，外加两套真实预设数据与 97 个用例。`pnpm check` 全绿（45 个测试文件 579 个测试），**没有阻断项**。

工作树按硬规则把手记（`docs/records/2026-10-18-C-工作树手记.md`）交了上来，其中 A-01～A-04 是「契约没说清 / 两处正文不一致 / 实现选择」。三条需要主会话裁定；每一条工作树都用最小偏离兜住了，但偏离不落进契约就会在下一次会话里变成新的猜。

## 2 决定

### D-064 内置预设的根与归属

**结论**：

1. 内置预设数据的**位置以 `template-contract.md` §3.2 为准**——`apps/site-runtime/templates/<preset>/`（契约原文：「程序自带五套，内置在 `apps/site-runtime/templates/` 下」）。
2. `packages.md` §5.5 的 `resolveTemplate` 公开面补**可选**字段 `builtinTemplatesDir?: string`；由 `apps/site-runtime` 装配时传入内置预设根，`packages/templates` 不硬编码 app 目录布局。
3. 不传该字段时只解析用户目录，行为退化为「只有用户模板」——`overridesBuiltin` 只有在内置目录确实存在时才可能为 `true`，因此老调用形状（`{ preset, userTemplatesDir, renderContractVersion }`）不被破坏。
4. `packages.md` §10 的 P-Q01 行追加一句订正：`packages/templates` 收的是**加载器与预设清单逻辑**，五套预设的**数据**在 `apps/site-runtime/templates/`，根目录由 app 装配注入（原文「收『加载器 + 内置 5 套预设数据』」与 `template-contract.md` §3.2 的字面位置冲突，按「模板能力以模板契约为准」取后者）。

**为什么**：`packages.md` §5.5 原签名只有 `userTemplatesDir`，照它实现，「用户没有同名目录时回退内置」这条 §3.3 的路径**根本没有输入**——函数不知道内置在哪儿。工作树试过的三条替代都被否决：从 `@psb/site-runtime` 拿常量违反 L3↛L7；读环境变量或 `process.cwd()` 违反 G5 且让库知道 app 布局；在包里导出 `BUILTIN_TEMPLATES_DIR` 等于把 app 目录布局写死进 L3、再造一份用户目录的真源。

### D-065 `templates` 可以直接依赖 `zod@4.6.7`

**结论**：`packages/templates` 的 `dependencies` 加 `zod: 4.6.7`（与 `core-schema` 同一精确版本）；`packages.md` §5.5 的「依赖」行补上 zod 与理由；`docs/dev/toolchain.md` §4.2 的 zod 行 owner 由「`core-schema`」改为「`core-schema`、`templates`」。

**为什么**：`packages.md` §5.5 要求公开面导出 `TemplateManifestSchema: z.ZodType<TemplateManifest>`——类型签名里就带着 `z`，不依赖 zod 写不出这个导出。替代方案两条都不如加依赖：从 `core-schema` 转出 zod（`export { z }`）会把 L0 的公开面绑死到 zod 版本，且「core-schema 是 schema 唯一源」说的是**契约实体**的 schema，不是「全仓只许一个包用 zod」；把返回类型改宽（丢掉 `z.ZodType`）是改冻结签名，偏离远大于加一条依赖。zod 本来就在 `toolchain.md` §4.2 白名单里、版本精确锁死，没有新增第三方库，也未超「运行时依赖 ≤4」的限。

### D-066 warning 级发现不走 `Result`

**结论**：`Result` 维持 D-051 的两态（`{ ok: true; value }` | `{ ok: false; diagnostics }`），**不加第三态、不给成功侧加 `warnings`**。

1. `loadTemplate` 失败时，把此前已收集的 warning 与 error 一起放进 `diagnostics`；
2. `loadTemplate` **成功时不返回** warning；
3. 成功路径要拿 §11 第 8 / 11～13 条的 warning，调 `scanStyles(bundle)`（公开面里本来就有，返回全量 `StyleFindings`）。

**为什么**：`template-contract.md` §11 的第 8 条（`template.slot_unknown`）、第 11 条（`template.important_override`）、第 12 条（`template.style_budget`）、第 13 条（`template.color_literal`）都是 warning 级，而 `packages.md` §5.5 的返回类型是 `Result<TemplateBundle>`——成功侧没有字段能装 warning。给失败侧加 `warnings` 要动仓库级失败容器约定（D-051 的两份同形别名与 `packages.md` §5.1 签名），远超一个包的一轮；而「成功 = 值，warning = 可查询的发现」本身也符合 §6「规则只输出诊断、结论由上层拼」的分层。代价是 CHK-10 在加载成功后要再调一次 `scanStyles`——这是显式的、可测的调用，而不是一个悄悄丢掉的通道。

### A-04（只记录，不产生决定）

`template.json` 的 schema 用 `z.partialRecord(PageKindSchema, …)`：允许缺 `layouts` 的某几类键，好让 §11 第 6 条（`template.missing_layout`）在**校验层**报出来；五类之外的键仍在 schema 层按第 1 条 `template.invalid_json` 拒绝。契约未规定 schema 粒度，这是实现选择，不构成偏离。

## 3 同步改动

1. `docs/architecture/packages.md`：§5.5 依赖行加 zod（D-065）、`resolveTemplate` 签名加 `builtinTemplatesDir?: string`（D-064）、代码块后补「两处装配约定」（D-064 / D-066）、§10 的 P-Q01 行追补一句（D-064）。
2. `docs/dev/toolchain.md`：§4.2 的 zod 行 owner 改为 `core-schema`、`templates`（D-065）。
3. `docs/ARCHITECTURE.md`：§2 决策表追加 D-064～D-066；§13 新增 Round 19。
4. `docs/ROADMAP.md`：§2 与 §4.3.2 把 P2 标为已完成并记验收数字；P2 的写范围留档（顺手删掉 §4.3.2 里重复粘贴的两行 P1 写范围）。
5. `docs/specs/README.md`：§6 决策表追加 `ADR-0015` 行。
6. `template-contract.md` **不改**：§3.2 已经写清了内置预设的位置，§11 的 warning 级别也没错；缺的是「根由谁注入」与「warning 从哪里取」，那是 `packages.md` 的公开面问题。

## 4 验证

1. `pnpm docs:check` 八条全绿（索引收录新 ADR 与本轮记录）。
2. `pnpm check` 不回归：P2 分支并入后 45 个测试文件 579 个测试全绿（含 `deps:check` 的 73 模块 182 依赖 0 违规）。
3. 三条决定各有一条可 grep 的落地证据：`builtinTemplatesDir` 在 `packages.md` 与 `packages/templates/src/resolve.ts` 同时出现；`zod` 在 `packages/templates/package.json` 与 `toolchain.md` 的 owner 列同时出现；`scanStyles` 的 warning 获取路径在 `packages.md` §5.5 的装配约定里写明，且 `loadTemplate` 源码里没有「成功时返回 warnings」的字段。

## 5 被否决方案

- **把内置预设数据搬进 `packages/templates`**：那是 `template-contract.md` §3.2 与 P-Q01 的另一种读法，但会让 L3 包携带 app 侧的可视内容数据，且用户自定义模板本来就不是 npm 包——「数据随 app 装配」与 D-024 一致。
- **不做 D-064、让 app 自己拼路径再调 `loadTemplate`**：那样 `resolveTemplate` 的「用户覆盖内置」永远走不到，§3.3 与 T-Q02 的检查结果没人能产出。
- **给 `Result` 加 `warnings`**：D-051 级改动，且会把「warning 是不是失败」的分歧扩散到所有包。
- **从 `core-schema` 转出 zod**：把 L0 公开面绑到第三方版本上，且并不能少一条依赖，只是把依赖藏起来。
