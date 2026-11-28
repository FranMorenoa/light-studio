---
title: ADR-0069 W16 S4 P2 内容不足策略与结构诊断登记
summary: 固定构图不足态与 S4 内容解析、引用守卫、闭包和 freshness 的诊断契约
status: accepted
date: 2026-11-04
deciders: 站长（方案 A 确认）、工程（记录与实施）
sources:
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-s3-handoff.md
  - docs/specs/diagnostics.md
  - docs/specs/checks.md
  - docs/adr/0061-block-page-style-architecture.md
---

# ADR-0069 W16 S4 P2 内容不足策略与结构诊断登记

## 1. 背景

S4 要把 v2 页面内的 `BlockInstance` 解析成有序内容输入、资源依赖闭包和按页 freshness。设计文档中的 P2 尚未决定时，固定构图在素材少于 `min` 的情况下可能被错误地复制、随机抽取、静默截断或未经确认地发布中性状态。与此同时，S4 需要把内容绑定、数量策略、引用守卫和构建 snapshot 漂移表达为正式结构诊断，不能在规则或模板中拼接用户可见句子。

本 ADR 只处理 P2-A 和 S4 诊断登记，不批准 S5 的真实 SSR/HTML 渲染、客户端脚本、中性骨架、Studio UI，也不改变 S3 资源的 quarantine/review-only 状态或生产 registry 准入。

## 2. 决定

### 2.1 D-215：P2 采用方案 A

1. 真实零结果使用既有中性空态规则；零结果不是固定构图的低于 `min`。
2. 固定构图实际结果低于 `min` 时，默认阻止该页发布。
3. 仅当块声明允许中性不足态、用户明确确认，并保存 `fallbacks[inputName] = { mode: 'neutral-insufficient', acknowledgedDigest }` 时，才可继续发布该页。
4. `acknowledgedDigest` 必须绑定块版本、输入绑定、内容 source snapshot 与 `min` 策略；上述任一依赖变化后确认失效，不能复用旧确认。
5. preferred 不足独立为 warning；overflow 不是静默截断。18 图设计只有 3 张时，不复制、不随机抽取、不改变构图；是否能进入中性不足态只按第 3、4 条判定。
6. 移动稿、长文本和视觉验收不在本 ADR 中获得默认放行；没有对应稿件时仍按既有阶段边界阻断或待裁决。

### 2.2 D-216：登记 S4 结构诊断

在现有 54 条诊断之后登记以下 7 条 code。每条仍只输出 `{ code, severity, params, target }`，target 仅使用现有 `page`、`asset`、`work`、`collection`、`project`、`artifact`、`module` 等已登记 kind；S4 的实例级结果以页面作为 target，双语文案由 i18n 查表。

| code | severity | 作用 | 主要 params | target | 阶段 |
| --- | --- | --- | --- | --- | --- |
| `block.incompatible` | error | 块版本/变体/族约束与页面或项目不兼容 | `blockId`, `reason` | `page` | save |
| `block.params_invalid` | error | 实例 params 不符合块声明 schema | `blockId`, `field`, `reason` | `page` | save |
| `block.binding_missing` | error | 绑定目标不存在、当前作品上下文缺失或链接目标断裂 | `blockId`, `inputName`, `entityId`, `kind` | `page` | relation |
| `block.content_insufficient` | error | 固定构图实际结果低于声明的 min，且未取得有效中性不足确认 | `blockId`, `inputName`, `actual`, `min` | `page` | publish |
| `block.empty` | warning | 输入解析为零结果并使用正常空态 | `blockId`, `inputName`, `mode` | `page` | publish |
| `block.overflow` | error | 实际结果超过构图允许上限且不能安全纳入构图 | `blockId`, `inputName`, `actual`, `max` | `page` | publish |
| `block.fallback_unconfirmed` | error | 记录了中性不足意图但确认摘要缺失、过期或不匹配 | `blockId`, `inputName`, `reason` | `page` | publish |

`preferred` 不足不新增 code，使用已登记的 warning 机制或块解析结果中的非阻塞状态；它不被误报为 `block.content_insufficient`。普通零结果也不使用 error。若未来需要改变这些 severity、参数或 target，必须另行 ADR。

### 2.3 D-217：内容数量阈值归变体级 `contentRequirements`

S4 consumes the E2 quantity contract from each variant's
`contentRequirements[inputName]`: `minItems`, `preferredItems`, and `maxItems` are
optional non-negative integers. Declared values must satisfy
`minItems <= preferredItems <= maxItems`; omitted values are not inferred. The
quantity fields stay at variant level and do not restore the rejected
`inputs[].cardinality` duplicate declaration.

## 3. 影响范围

- 冻结诊断表、检查时机表、`core-schema` 诊断镜像、checks/validation 镜像和中英文 i18n 必须保持一一对应。
- S4 的 `resolvePageBlocks`、输入解析、依赖闭包、引用守卫和按页 freshness 可以消费这些 code；模板脚本不得自行查找用户实体。
- 发布规则只允许对当前 source snapshot 计算结果；检查、预览和正式构建不得混用不同 snapshot。
- 既有 v1 `Page.modules` 兼容路径、I-09/I-12、S1/S2/S3 行为和生产 registry 不变。
- `block.empty` 可写入发布 warnings；其余新增 error 只阻断所属页面/实例/发布单元，不把整个站点一律判为不可用。

## 4. 验证与回滚

验证至少包括：诊断表和镜像数量/顺序/参数一致；两个 locale 查表完整；P2-A 的 empty/min/preferred/overflow 分支独立测试；失效确认不能放行；构建 snapshot 漂移保留旧 dist；不相关页面不因未引用实体变化而 stale。

本 ADR 不通过删除旧 code 回滚。若要撤销 P2-A 或 D-216，先新增后续 ADR 说明替代结论和下游影响，再同步冻结文档与实现；不得直接删除登记或留下未同步的诊断镜像。
