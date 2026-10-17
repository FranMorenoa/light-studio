# 待拍板记录：checks / validation 契约冲突

- 分支 `feat/e-checks-validation`，记录基线 `d6f0f95`，日期 2026-10-17。
- 状态：**只记录，未落地**。下面三处在拍板前不改代码、不改冻结契约、不新增诊断 code；当前实现按「不碰冻结件」的方式绕行，行为已在注释与测试里固定。
- 完整冲突清单（12 条）与验证记录见 `E:\project\code\Photography\_handoff\E.md`。

## P-01 `template-contract.md` §11 第 8 条（required 插槽未被任何 layout 使用）

**背景**：§11 第 8 条要求判「每个 required 插槽至少被一种 layout 使用」，§8 说明里写的是 warning；但 `diagnostics.md` 里唯一对应的 `template.slot_unknown` 固定为 error，同一 code 承担不了两种严重级。当前 CHK-10 跳过该判定（见 `packages/checks/src/index.ts` 里 CHK-10 的注释），代价是「required 插槽全部未使用」的模板会漏报。

**候选**：

- A. 新增 `template.slot_required_unused`（warning，参数建议 `templateId`/`slot`）→ 需要新 ADR、改 `diagnostics.md` §6.10、改 `template-contract.md` §11、补 i18n 文案，并把 46 条计数改成 47（`scripts/check-checks.mjs` 与相关测试一起改）。
- B. 把 `template.slot_unknown` 降为 warning → 会顺带放过「插槽名不在封闭集」这种真错误，不推荐。
- C. 维持现状，该判定交给模板加载器 → 与 §11「14 条顺序、短路」的写法不一致，需要在契约里补说明。

**推荐**：A。落地面：`docs/adr/`（新 ADR）、`docs/specs/diagnostics.md` §6.10、`docs/specs/template-contract.md` §11、`packages/checks/src/index.ts`（CODE_TABLE 与 CHK-10 steps）、`packages/validation/src/index.ts`（镜像目录）、`tests/unit/checks/{codes,rules}.test.ts`、`tests/unit/validation/codes.test.ts`。

## P-02 保留字地址表的权威位置

**背景**：`checks.md` 的 CHK-01 引用 C-07 / M08-R01 的保留字，但冻结契约都没有枚举具体词表。当前实现用 `DEFAULT_RESERVED_ADDRESSES` 暂定 12 词（admin、api、assets、build、content、dist、drafts、lock、preview、robots、sitemap、templates），并允许 `input.reservedAddresses` 覆盖；测试只锁定 `admin` 命中。风险：真实保留字（例如 search、tag、404、feed）与临时表不一致时，会漏报或误报。

**候选**：

- A. 在 `checks.md` 补一节「保留字表」→ 「检查时机与规则」本就归 checks，位置合理；需改冻结件并开 ADR。
- B. 在 `data-model.md` 的地址约束里补注 → data-model 是地址字段的权威，但「哪些词不可用」属于规则，放这里会与 checks 分叉。
- C. 不写进契约，完全由调用方注入 → 各调用方容易漂移，不推荐。

**推荐**：A，同时拍板是否包含语言码（zh、en）、数字页（404）与 feed/search 这类约定词。落地面：`docs/specs/checks.md` CHK-01、`packages/checks/src/index.ts` 的 `DEFAULT_RESERVED_ADDRESSES`、`tests/unit/checks/rules.test.ts`。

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
- `packages/.dependency-cruiser.js` 的 `no-relative-path-out-of-workspace` 实际拦截包内任意相对 import，两个包只能保持单文件；`CheckInput` 的缺口用可选扩展字段承载，合流后需要契约补写。
- 阶段 0 各包 `exports` 指向未产出的 `dist`，跨包包名 import 不可用；validation 以镜像目录承载 46 条 code 表，并用 `tests/unit/validation/codes.test.ts` 与 checks 的 `DIAGNOSTIC_CODES` 逐条对拍，合流后改为 import 并声明 `workspace:*`。
