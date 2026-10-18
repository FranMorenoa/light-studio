# core-schema 待拍板事项（已关闭）

> 记录时间：2026-10-18 · 分支：`feat/a-core-schema`
> 状态：**已关闭（2026-10-18 P1 汇流后更新）**。两项都已裁定并落地，本文件保留作历史记录。
>
> - 第 1 项 → `ADR-0009` D-050：`core-schema` **只管形状**，I-01 / I-02 / I-08 这类跨字段、跨实体的不变量归 `checks`；**不加** `refine`，也不改加载期语义（非法项目文件不会打不开）。
> - 第 2 项 → 归 A（本包）：P1 已落 `src/diagnostics.ts`（46 条 code 的 `DiagnosticCodeSpec` 表与 `Diagnostic` 形状）、`src/address-reserved.ts`（`RESERVED_ADDRESSES` / `ADDRESS_MAX_LENGTH` / `checkAddressFormat`）、`src/lock.ts`（`LockInfo` / `LockMode`）；`Result` 按 D-051 不进本包。
>
> 现行契约结论见 `docs/architecture/packages.md` §5.1（已由 `ADR-0012` / D-061 对齐）与 `docs/adr/0010-reserved-address-home-and-lock.md`。

## 1. I-01～I-12 是否改成加载期 schema 拦截（**已裁定：不改**）

- 现状：schema 只保证形状，接口定义见 `docs/specs/data-model.md` §4–§6；跨字段 / 跨文件不变量按同文件 §7 由校验器执行。`tests/unit/core-schema/invariants.test.ts` 已逐条固定「schema 管到哪、其余归 checks/validation」。
- 未做：没有给 `coverAssetId` 是否在 `members` 里、`navigation[].pageId` / `follow.collectionId` 是否存在、同一语言地址是否重复、`detail-preset` 是否唯一加 refine，也没有加地址格式约束。
- 若要做：需要先开 ADR 修改冻结契约 `docs/specs/data-model.md` §7，并确认「加载期拒绝非法项目文件、导致项目打不开」是否可接受。
- 影响面：`packages/core-schema/src/*.ts`，以及下游 project-io / validation 的报错时机与文案。

## 2. packages.md §5.1 剩余纯函数归 A 还是 E（**已裁定：归 A / 本包，P1 已落地**）

- 未做：46 条 `DIAGNOSTIC_CODES`、`Result` / `Diagnostic` 公共类型、`RESERVED_ADDRESSES`、`ADDRESS_MAX_LENGTH`、`checkAddressFormat`、`schemaVersion` 比较。
- 原因：这些与 E 的 validation 切片接口重叠；A 的任务书只要求 schema、`z.infer` 类型与 zod 错误映射器，两边同时落会各定一套。
- 若归 A：新开切片，按 `docs/architecture/packages.md` §5.1 落 `src/diagnostics.ts`（46 条 code 常量）与 `src/address-reserved.ts`，并接 `docs/specs/diagnostics.md` §8.1 的门禁比对。
- 若归 E：由 validation 一侧实现，core-schema 只在需要时补被复用的类型与常量。

## 当时的暂不做清单（历史，已被 P1 推翻的部分已注明）

- 不加任何跨字段 `refine` / `superRefine`，不改现有 schema 的加载期语义。（**仍然有效**，D-050）
- ~~不新增 `src/diagnostics.ts`、`src/address-reserved.ts`。~~（**已推翻**：P1 已新增这两个文件）
- 不改冻结文档、根配置或其他 `@psb/*` 包。（历史约束；跨包形状上收由 P1 与 `ADR-0012` 处理）
- `schema.*` 诊断 code（zod 结构错误）暂不并入 `docs/specs/diagnostics.md` 的 46 条业务 code 表。（**仍然有效**）
