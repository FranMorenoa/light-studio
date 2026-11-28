---
title: ADR-0068 W16 S3 适配失败使用正式结构诊断
summary: 明确 D-213 诊断由适配器经既有 Result 结构返回，并覆盖 ADR-0066 的冲突句
status: accepted
date: 2026-11-03
deciders: 站长（方案 A 确认）、工程（记录与实施）
sources:
  - docs/adr/0066-w16-s3-adapter-dependencies.md
  - docs/adr/0067-w16-s3-adaptation-diagnostic.md
  - docs/specs/diagnostics.md
  - docs/dev/w16-s3-strong-execution-plan.md
---

# ADR-0068 W16 S3 适配失败使用正式结构诊断

## 1. 背景与结论

ADR-0066 §3 曾规定适配器错误使用专用结构化结果且不扩展诊断；随后 ADR-0067 / D-213 已依 diagnostics.md §12 闸门登记 `block.adaptation_unsupported`，并同步冻结诊断表及实现镜像。站长确认方案 A：保留 D-213，让此诊断作为 `adaptBlock` 既有 `Result<T>` 的结构化失败内容。

## 2. 决定（D-214）

`adaptBlock` 返回 `Result<AdaptedBlockBundle>`。不可等价隔离、无法安全改写绑定引用或 CSS 解析失败时，返回 `{ ok: false, diagnostics: [{ code, severity, params, target }] }`，沿用 `block.adaptation_unsupported` 的既有参数与 target 契约；不得另造并行错误 code、拼接用户可见句子或以成功产物掩盖拒收。

本 ADR 仅覆盖并取代 ADR-0066 §3 中“不扩展诊断 / 适配器错误不伪装为用户诊断”的冲突句。ADR-0066 的精确依赖版本、独立子路径、宿主依赖边界、生产 registry 准入与性能边界继续有效。D-213 的 code 表、双语文案及跨包镜像保持不变；本 ADR 不将适配器接入 checks、validation 流程或生产 loader。

## 3. 影响与验证

- `@psb/templates/block-adapter` 只在其适配子路径里生成结构诊断；调用方可按现有 `Result` 消费，不新增依赖和 code。
- 字体来源、许可或字形覆盖未知仍是单独的适配审计状态；不得转换为该诊断或宣称授权。
- 验证 `Result` 失败结构与已登记 code 一致；生产 registry、quarantine 与原始资产摘要不变。

## 4. 回滚与登记

若回滚方案 A，先新增 ADR 明确撤销 D-214，再同步调整适配器及其调用契约；不得删除 D-213 的冻结登记或镜像而不重新走 diagnostics.md §12 闸门。
