---
title: ADR-0066 W16 S3 AST 适配器依赖批准
summary: 为 CSS/HTML 结构化改写固定 parse5 与 PostCSS AST 依赖，不改变生产准入或宿主依赖方向
status: accepted
date: 2026-11-03
deciders: 站长（批准精确依赖）、工程（S3 实施）
sources:
  - docs/adr/0061-block-page-style-architecture.md
  - docs/specs/performance.md
  - docs/specs/template-contract.md
  - docs/dev/w16-s2-master-acceptance.md
  - docs/dev/w16-s3-strong-execution-plan.md
---

# ADR-0066 W16 S3 AST 适配器依赖批准

## 1. 背景与结论

W16 S3 需要对 CSS selector/value 与 HTML fragment 做结构化改写；简单正则不能安全覆盖 Tailwind 转义 selector、嵌套伪类、SVG/ARIA ID 引用和 CSS at-rule。`packages/templates` 已直接依赖 `postcss@8.5.30`，不重复引入 CSS 根解析器。站长已批准以下新增精确版本与其传递依赖：

| 包 | 固定版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| `parse5` | `8.1.0` | MIT | HTML fragment AST 解析与序列化 |
| `postcss-selector-parser` | `7.1.7` | MIT | CSS selector AST 读取和改写 |
| `postcss-value-parser` | `4.2.0` | MIT | CSS value AST 与 `var()` / `url()` / animation 标识改写 |

锁定的传递依赖：`parse5` → `entities@9.0.0`（BSD-2-Clause）；`postcss-selector-parser` → `cssesc@3.0.0` 与 `util-deprecate@1.0.2`（均 MIT）；`postcss-value-parser` 无运行时传递依赖。不得用范围版本代替锁定版本。

## 2. 决定（D-212）

将三项精确依赖登记到 `@psb/templates`，只供 `@psb/templates/block-adapter` 子路径使用。子路径不并入现有根 barrel，避免现有生产调用方仅导入模板 API 时加载 AST 依赖；`apps/*` 不直接依赖解析器，`packages/*` 不 import `apps/*`，site-runtime 与 Studio 边界不变。TypeScript 保持 `6.0.3`，`core-schema` 不改。

Registry 报告的解包体积：`parse5` 351,101 B、`postcss-selector-parser` 219,780 B、`postcss-value-parser` 27,193 B、`entities@9.0.0` 327,668 B，合计已报告部分 925,742 B；`cssesc` 与 `util-deprecate` 未报告解包体积，安装后另实测。浏览器产物因无生产导入点，预期增量 0 B；此为依赖图推断，非构建实测。桌面产物本片不构建，增量不声称实测为 0。

## 3. 影响与取舍

- 修改 `packages/templates/package.json` 与 `pnpm-lock.yaml`，新增 adapter export map 和三项依赖；实现通过独立子路径隔离。
- 解析/序列化输入不可信；新依赖只提供语法树，不执行源脚本、不读文件系统、不触碰生产 family registry。
- 不改 G-12 预算、不扩展诊断 code/reason、不接入 Studio/site-runtime 生产构建、不改变 S2 的 `quarantined` 状态。适配器错误由专用结构化结果表达，不伪装为用户诊断。
- 桌面最终体积待有授权的打包验证；不得以 lockfile 依赖总量冒充产物体积。

## 4. 回滚与验证

回滚时移除 adapter 子路径、三项直接依赖及其仅由本片引入的锁记录，再删本片适配/测试文件；不回滚或覆盖继承的 S2 文件，不删原档案，不用 `reset` / `clean`。验证依 `docs/dev/w16-s3-strong-execution-plan.md` 记录，比较精确依赖锁、TypeScript 版本与浏览器/桌面体积边界。

## 5. 登记

在 `docs/ARCHITECTURE.md` §2 登记 D-212；S3 实际完成度与体积实测另记 §13 和 S3 证据。
