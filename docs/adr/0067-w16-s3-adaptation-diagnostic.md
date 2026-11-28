---
title: ADR-0067 W16 S3 不可等价适配诊断登记
summary: 注册板块适配器源码级拒收诊断，禁止将 CSS/HTML 隔离失败误记为普通资源或隐藏视觉变化
status: accepted
date: 2026-11-03
deciders: 工程（按 W16 diagnostics §12 闸门提案）
sources:
  - docs/adr/0061-block-page-style-architecture.md
  - docs/adr/0066-w16-s3-adapter-dependencies.md
  - docs/specs/diagnostics.md
  - docs/specs/template-contract.md
  - docs/dev/w16-s3-strong-execution-plan.md
---

# ADR-0067 W16 S3 不可等价适配诊断登记

## 1. 背景

`adaptBlock` 需要按 `Result<AdaptedBlockBundle>` 返回。若 selector、at-rule 或标识引用无法在保持原规则语义时收窄到实例 root，继续产生“成功”适配稿会把不可隔离资源伪装为可发布资产；复用 `block.resource_invalid` 也会错误描述有效但不支持安全改写的源码。依据 `diagnostics.md` §12，先登记专用源码级 code，再同步契约与实现镜像。

## 2. 决定（D-213）

新增 `block.adaptation_unsupported`，severity `error`，params `{ blockId: string, resource: string, reason: string }`，target `{ kind: 'artifact', id: string }`（族根相对路径）。原因限定：`css-parse`、`selector-parse`、`selector-global`、`at-rule-unsupported`、`namespace-collision`、`html-reference`。仅表达适配语义无法证明或引用无法安全命名空间化；字体来源/许可缺失仍以独立 `fontStatus=unknown` 审计状态记录，不据此推断来源或许可。

诊断 code 与双语文案键在所有实现镜像登记；规则只输出 `{ code, severity, params, target }`，不拼用户可见句子。新的总数随本 code 从 53 增至 54；冻结计数引用按本 ADR 一并更正。

## 3. 影响与边界

- 修改冻结 `docs/specs/diagnostics.md` §6.11/§6.12，加入新行与登记闸门实况；只增 code，不改既有 code 语义。
- 同步 `packages/core-schema`、`packages/validation`、`packages/checks` 生成镜像、zh-CN/en 文案与诊断契约测试；`docs/dev/testing.md` 的冻结计数随 ADR 对齐到 54。
- `packages/templates` 仅在 AST 解析/作用域或 HTML ID 引用无法安全保真时以此 code 拒收。未登记资源、摘要/字节错误继续使用既有 resource/manifest code；无字体授权不会被误编码成此诊断。
- 不改变 production registry、S2 quarantine、脚本信任边界或视觉阈值。

## 4. 回滚与登记

回滚须在移除此 code 的所有实现与双语文案后，反向恢复本 ADR 精确授权的冻结表计数/行；不得仅删除某一镜像。先在 `docs/ARCHITECTURE.md` §2 登记 D-213，再按本 ADR 更新冻结规格和 `docs/ARCHITECTURE.md` §13 S3 记录。
