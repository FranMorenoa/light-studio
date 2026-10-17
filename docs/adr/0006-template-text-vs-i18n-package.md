---
title: ADR-0006 模板文案与 i18n 包的关系：数据层约定，不新增依赖边
summary: 说清 template-contract §9「模板只用 i18n 预置键」是数据层约定，不是 packages/templates → packages/i18n 的包依赖
status: accepted
date: 2026-10-18
deciders: 站长（随 P-Q01 / ADR-0004 一并裁决）
sources:
  - docs/specs/template-contract.md
  - docs/architecture/packages.md
  - docs/adr/0004-restore-i18n-package.md
  - docs/ARCHITECTURE.md
---

# ADR-0006：模板文案与 `i18n` 包的关系

## 1. 背景

`template-contract.md`（冻结）§9 的写法表里有一行：

> 文案 | 只用 `packages/i18n` 的预置键 | 模板自带 message 字典（C-12 会漏翻）

`packages.md`（ADR-0004）把 `packages/i18n` 的消费方封闭为 7 处：`validation` / `checks` / `compose` / `site-runtime` / `skill-cli` / `ui-kit` / `apps/studio`。`templates` 与 `ui-tokens` 不在其中。

两句话单独看都对，放在一起会被读成「`packages/templates` 依赖 `packages/i18n`」，而依赖图里没有这条边。

## 2. 决定

**这是数据层约定，不是包依赖。** 具体地：

1. 模板的文案字段（`template.json` 与模块声明里的文案位）**存的是 i18n 的键**，不是成品句子。模板作者写 `nav.home`，不写「首页」。
2. 解析发生在 `compose` / `site-runtime`（两者本来就依赖 `i18n`），`packages/templates` 只负责加载与校验模板数据，**不 import `i18n`**。
3. 因此 `ADR-0004` 的 7 处消费方名单不变，`ADR-0004` 的依赖图不需要改。

## 3. 后果

1. `packages/templates` 仍是「加载器 + 内置预设数据」，保持零业务依赖（只依赖 `core-schema` / `ui-tokens`）。
2. 模板缺键时有确定的归属：`compose` 报 `template.*` 类诊断，而不是模板加载器报错。
3. `template-contract.md` §9 那一行追加一句括注，避免下一个人再问一遍。

## 4. 对冻结文件的改动

`template-contract.md` §9 的「文案」一行，在括注里补「（由 `compose` / `site-runtime` 解析，`packages/templates` 不直接依赖 `i18n`）」。这是澄清既有含义，不改变任何已冻结结论，故不触发 supersede。

## 5. 验证

1. `packages/templates` 的 `package.json` 依赖里不出现 `@psb/i18n`（阶段 0 建包时检查）。
2. `packages.md` §3 的边表与 ADR-0004 的 7 处消费方一致（脚本可断言：边表中 `i18n` 的入边数为 7）。
3. 模板 `template.json` 的文案位里不出现中文字符串字面量（`template-contract.md` §11 的加载检查之一）。

## 6. 被否决的方案

1. **让 `packages/templates` 依赖 `packages/i18n`**：加一条边只需一行，但会让加载器知道文案，`ADR-0004` 里「`i18n` 消费方 7 处」的封闭名单立刻失效，而模板加载器本来不需要知道最终渲染用哪种语言。
2. **模板自带 message 字典**：模板作者最省事，代价是 C-12（换语言无硬编码残留）在模板层失守——同一段文案要按模板分别翻译，漏翻无法被任何门禁发现。
3. **把文案解析放进模板加载校验**：加载发生在 `compose` 之前，此时 locale 还没确定，校验器只能拿到「某个键存在」而不能判断「这本语言有没有这个键」，等于把问题挪到运行时。
