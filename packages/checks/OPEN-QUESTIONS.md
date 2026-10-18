# 待拍板记录：checks / validation 契约冲突

- 分支 `feat/e-checks-validation`，记录基线 `d6f0f95`，日期 2026-10-17。
- 状态：**只记录，未落地**。下面三处在拍板前不改代码、不改冻结契约、不新增诊断 code；当前实现按「不碰冻结件」的方式绕行，行为已在注释与测试里固定。
- 后续（2026-10-18 汇流后更新）：P-02 已由 `ADR-0010` / D-059 裁定（保留字以契约为唯一来源）；其余条目按 `ADR-0009` / `ADR-0011` 处理。**本文件保留作历史记录，现行结论以上述 ADR 为准**。
- 完整冲突清单（12 条）与验证记录见 `docs/records/2026-10-18-worktree-integration.md` 与 `docs/adr/0009-stage-1-integration-decisions.md`。

## P-01 `template-contract.md` §11 第 8 条（required 插槽未被任何 layout 使用）

**背景**：§11 第 8 条要求判「每个 required 插槽至少被一种 layout 使用」，§8 说明里写的是 warning；但 `diagnostics.md` 里唯一对应的 `template.slot_unknown` 固定为 error，同一 code 承担不了两种严重级。当前 CHK-10 跳过该判定（见 `packages/checks/src/index.ts` 里 CHK-10 的注释），代价是「required 插槽全部未使用」的模板会漏报。

**候选**：

- A. 新增 `template.slot_required_unused`（warning，参数建议 `templateId`/`slot`）→ 需要新 ADR、改 `diagnostics.md` §6.10、改 `template-contract.md` §11、补 i18n 文案，并把 46 条计数改成 47（`scripts/check-checks.mjs` 与相关测试一起改）。
- B. 把 `template.slot_unknown` 降为 warning → 会顺带放过「插槽名不在封闭集」这种真错误，不推荐。
- C. 维持现状，该判定交给模板加载器 → 与 §11「14 条顺序、短路」的写法不一致，需要在契约里补说明。

**推荐**：A。落地面：`docs/adr/`（新 ADR）、`docs/specs/diagnostics.md` §6.10、`docs/specs/template-contract.md` §11、`packages/checks/src/index.ts`（CODE_TABLE 与 CHK-10 steps）、`packages/validation/src/index.ts`（镜像目录）、`tests/unit/checks/{codes,rules}.test.ts`、`tests/unit/validation/codes.test.ts`。

## P-02 保留字地址表的权威位置（**已裁定，2026-10-18**）

**结论**：采用候选 A 的变体——清单写进契约、落点在 `packages/core-schema/src/address-reserved.ts`，由 `ADR-0010` / D-059 定死：12 个固定页面路由词，**不允许调用方或用户自定义**（原先那个「调用方可以整份替换清单」的入口已被删除）。完整清单与判据见 `ADR-0010` §2。本批实现见 `packages/core-schema/src/address-reserved.ts` 与 `tests/unit/checks/rules.test.ts` 的逐词断言。

## P-03 `template.breakpoint_unknown.breakpoint` 的参数类型

**背景**：`diagnostics.md` §6.10 把该参数类型定为 `string`，但断点本身是数值白名单 480 / 767 / 1120 / 1600；实现按表用 `String(breakpoint)`，测试断言 `breakpoint: '999'`。字符串类型迫使所有消费方再解析一次，也在 i18n 占位符上产生歧义。

**候选**：

- A. 表改为 `breakpoint: number` → 与数值白名单和 emit 的类型校验一致；需开 ADR、改 §6 表、改 checks 的参数类型映射与 validation 镜像。
- B. 保持 `string` → 现状零改动，但消费方要多做一次 `Number()`，类型不表达语义。

**推荐**：A。

## 已记录的实现取舍（不阻塞，供确认）

- `ids` / `workIds` / `scopes` 用「去重 + 排序 + 逗号串」（依 `diagnostics.md` §6 表类型与 §9 反例 3），不是 §4.1 文字允许的 `string[]`。
- 参数键按 §6 表的 camelCase，不按 §4.2 文字的 snake_case；以 code 表为权威。
- `build-output.md` §11 第 1、2 条（manifest schema、目录名 = locale）没有对应 code，留给调用方走 `Result.ok=false`；CHK-12 只发码表内的 code。
- `NavigationItem` 在 data-model 里没有 slug 字段，导航项地址按「可选覆盖 + 回退页面地址」处理。
- `packages/.dependency-cruiser.js` 的 `no-relative-path-out-of-workspace` 当时会拦截包内任意相对 import（`ADR-0009` 的 D-049 之后已修：只拦跨包，同包内放行）；`CheckInput` 的缺口按 D-056 用可选扩展字段承载，正式字段等阶段 2 的契约修订。
- 阶段 0 各包 `exports` 指向未产出的 `dist`，当时跨包包名 import 不可用；`ADR-0011` / D-060 已接上源码解析（`@psb/source` 条件），validation 已改为 `import` 并声明 `workspace:*`，镜像目录随 `DIAGNOSTIC_CODES` 上收一并删除。
