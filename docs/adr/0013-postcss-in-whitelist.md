---
title: ADR-0013 模板 CSS 静态扫描需要 postcss：补进内核依赖白名单
summary: packages.md §5.5 把 postcss 写进 templates 的依赖，但 toolchain.md §4.2 的运行时白名单只有 zod / yaml / sharp / execa；templates 树第一步就会撞上「不加白名单外依赖」。本轮把 postcss@8.5.30 补进白名单（仅 templates 可用、只 parse 不装插件）
status: accepted
date: 2026-10-18
deciders: 站长（授权「纯技术细节按长期最优方案定」）+ 主会话
sources:
  - docs/architecture/packages.md
  - docs/dev/toolchain.md
  - docs/specs/template-contract.md
  - docs/adr/0009-stage-1-integration-decisions.md
---

# ADR-0013 模板 CSS 静态扫描需要 postcss

## 1 背景

`docs/architecture/packages.md` §5.5 写得很明确：`templates` 的第三方依赖是 `postcss`（「只 parse、不装插件」），理由也给了——用正则扫 CSS 会在 `@media` 嵌套与注释上误判，误判在用户侧表现为「模板莫名其妙不可用」。

但 `docs/dev/toolchain.md` §4.2 的内核运行时依赖白名单只有四个：`zod` / `yaml` / `sharp` / `execa`。两条冻结契约因此对不上：`templates` 的 `scanStyles`（TC-01 / TC-03 / TC-08、`template-contract.md` §7.2）按 §5.5 要 `postcss`，按 §4.2 又不许装。

这与 `ADR-0011` 是同一类问题——上一批已经踩过一次「契约点名的落点根本不存在」。与其让 `templates` 树在墙上停住写手记，不如在主会话里先把白名单补上：这是一行冻结正文的同步，成本极低，收益是下一棵树能直接开工。

## 2 决定（D-062）

把 `postcss@8.5.30` 加入 `docs/dev/toolchain.md` §4.2「内核运行时依赖」白名单，并限定用途：

1. **只允许 `templates` 依赖它**，用于 CSS 静态扫描（parse 出 at-rule / declaration / comment 节点），**不装任何插件**（不引 `autoprefixer` / `postcss-preset-env`）。
2. 版本精确锁定 `8.5.30`（`save-exact`，与全仓一致）。
3. 用途与边界以 `packages.md` §5.5 为准，本轮不改那句；`toolchain.md` §4.2 只是把「允许」这一步补上。
4. 这条不构成「模板可以用 CSS 预处理器」：模板的 CSS 仍是纯 CSS（`template-contract.md` 已有约束），`postcss` 在这里是**解析器**，不是编译管线。

## 3 后果

1. `packages/templates/package.json` 的 `dependencies` 会多一行 `"postcss": "8.5.30"`；`pnpm-lock.yaml` 随之变化，属预期。
2. `pnpm deps:check` 不会因此新增违规：`postcss` 是第三方包，不在内部包分层规则（F1～F9）里；`templates` 仍只依赖 `core-schema` + `ui-tokens` 两个内部包。
3. 其它包不得用它。要再引第三方解析器（例如 `yaml` 之外的东西），必须另开 ADR——白名单是「一次一个」的节奏，不是「按需随意加」。
4. `templates` 树不能再以「postcss 不在白名单」为理由停手；反向地，它也不许顺手把插件生态带进来。

## 4 验证

1. `pnpm install --frozen-lockfile` 通过；`pnpm-lock.yaml` 里 `postcss@8.5.30` 只有一份。
2. `pnpm check` 全绿；`pnpm deps:check` 的模块数与依赖数与加包前相比只多 `templates → postcss` 一条边（无内部包违规）。
3. `templates` 里 `import postcss from 'postcss'` 后 `pnpm typecheck` 通过（该包自带类型，不需要 `@types/postcss`）。

## 5 被否决方案

- **用正则扫 CSS**：`packages.md` §5.5 已经否掉，理由是 `@media` 嵌套与注释上的误判会变成用户侧的「模板不可用」。
- **延后 `scanStyles`**：§5.5 的公开面里它是六项之一，缺了这项 `templates` 的公开面就不完整，下一段 `compose` 会拿着不完整的包开工。
- **自己写一个 CSS tokenizer**：为一个「只读不写」的静态扫描写 tokenizer，等于把 postcss 十年的边界情况重做一遍，且没有测试基准。
- **把 postcss 放进 devDependencies**：`scanStyles` 是包运行时公开函数的实现细节，进 devDependencies 会让发布后的包在运行期报「找不到模块」。
