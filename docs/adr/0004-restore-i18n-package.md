---
title: ADR-0004 恢复 packages/i18n 为第 13 个包
summary: 六份冻结规格有 5 处引用 packages/i18n，但 D-014 只列了 12 个包；补回该包，包数由 12 改 13
status: accepted
date: 2026-10-18
deciders: 站长（P-Q02 批准）
sources:
  - docs/ARCHITECTURE.md
  - docs/specs/diagnostics.md
  - docs/specs/build-output.md
  - docs/specs/template-contract.md
  - docs/architecture/packages.md
---

# ADR-0004 恢复 `packages/i18n` 为第 13 个包

## 1. 背景

D-014 定下「12 个包、平铺、不加壳包」。写 G-07（包接口）时对账发现：六份冻结规格里已有 **5 处**把 `packages/i18n` 当成既有包来引用——

| 位置 | 引用方式 |
| --- | --- |
| `diagnostics.md` §6 头注 | 文案键文件位于 `packages/i18n/codes/<locale>/` |
| `diagnostics.md` §9 门禁 3 | 每条 code 在该目录下必须有对应文案 |
| `build-output.md` §3 | 产物里的 `zh` / `en` 文案来自 `packages/i18n` |
| `template-contract.md` §9 | 模板令牌的可读名由 `packages/i18n` 提供 |
| `ARCHITECTURE.md` §6.5 | 语言切换与文案目录同源 |

也就是说，**12 包清单缺了一个被契约反复依赖的包**。这不是命名口味问题：C-12 要求规则只输出 `{ code, severity, params }`、由文案层做插值，文案层必须是一个同时被运行时、CLI 与 Studio 依赖的独立单元。

## 2. 决定

恢复 `packages/i18n` 为**第 13 个包**，D-014 的「12 个包」改为「13 个包」，其余三条（平铺、不加壳包、超过 15 个包或出现第二个消费方才分组）不变。

| 项 | 内容 |
| --- | --- |
| 拥有 | `codes/<locale>/*.json` 文案目录、`t(code, params, locale)` 插值、`LOCALES` 常量、缺键回退（回退到 `sourceLocale` 并在开发模式打日志） |
| 不拥有 | 诊断的**产生**（谁发 code 不归它）、severity 判定、任何业务规则 |
| 依赖 | 只依赖 `core-schema`（取 `Diagnostic['code']` 与 `Locale` 类型），零运行时第三方依赖 |
| 被依赖 | `validation` / `checks` / `compose` / `site-runtime` / `skill-cli` / `ui-kit` / `apps/studio` |

## 3. 后果

### 3.1 立刻发生的改动

13 包不是「原 12 包 + 1」，而是把三处早已存在的偏差一起收口。最终清单与来源：

| # | 包 | 来源 |
| --- | --- | --- |
| 1 | `core-schema` | §7 原有；并入 `address`（P-Q05） |
| 2 | `project-io` | §7 原有 |
| 3 | `media` | §7 原有 |
| 4 | `git-service` | §7 原有 |
| 5 | `validation` | §7 原有，收窄为装配/分级/退出码 |
| 6 | `checks` | **从 `validation` 拆出**（P-Q03），判定器零 I/O |
| 7 | `compose` | §7 原有 |
| 8 | `site-runtime` | 原 `apps/site-runtime`，收窄为渲染内核（P-Q01） |
| 9 | `templates` | 原 `templates/` 数据目录中的加载器与内置预设（P-Q01） |
| 10 | `ui-tokens` | 原 `design-tokens`，按规格改名 |
| 11 | `ui-kit` | 原 `ui-primitives` + `ui-workbench` 合并 |
| 12 | `skill-cli` | §7 原有 |
| 13 | `i18n` | **本次恢复**（P-Q02） |

- `ARCHITECTURE.md` §7 的包清单按上表重写为 13 个，新增 D-039 / D-040 记录锁字段与包数变更；§2 D-014 行加「包数已被 ADR-0004 改为 13」。
- `packages.md`：§1 包清单加一行、§3 依赖图加边 `i18n ← core-schema`、§5 增 5.13、§8 拓扑序加位置、§9 的 P-Q02 改写为「已定」。
- `ROADMAP.md`：阶段 0 的「12 个空壳包」改 13。

### 3.2 被否定过的两个替代方案

1. **并进 `ui-kit`**：违反包边界 F3（`ui-*` 不得被运行时与 CLI 依赖），且 `psb` 是纯 Node 进程，不该为了几条文案把 React 组件库拖进依赖树。
2. **每个包自带文案**：违反 C-12 的「同一个 code 一份文案」——12 个包各存一份 `address.too_long`，换语言要改 12 处，且「同 code 可聚合」失效。

### 3.3 风险

包数从 12 变 13 后，离「超过 15 个包就分组」的触发线只剩两个位。这不是提前分组的理由；触发线本身写在 D-027，到了再议。

## 4. 验证

1. `pnpm -r list --depth -1` 输出 13 个 workspace 包（含 `i18n`）。
2. `grep -rn "packages/i18n" docs/` 的 5 处引用都能在包清单里找到对应行。
3. 删除 `codes/zh/` 下任一文案，`check-diagnostics.mjs` 变红（缺失键被门禁挡住）。
