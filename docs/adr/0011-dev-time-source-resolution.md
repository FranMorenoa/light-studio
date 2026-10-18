---
title: 开发期解析只用 @psb/source 一条条件
summary: P1 要做跨包引用，但阶段 1 没有 dist；ADR-0009 §3.8 的「tsc 与 vitest 仍解析 dist」不成立，改为 tsc 根 program / vitest / eslint 三处共用 @psb/source 条件，dist 只服务发布与产物
status: accepted
date: 2026-10-18
deciders: 站长（授权「纯技术细节按长期最优方案定」）+ 主会话
sources:
  - docs/adr/0009-stage-1-integration-decisions.md
  - docs/architecture/packages.md
  - docs/dev/toolchain.md
  - docs/ROADMAP.md
---

# 开发期解析只用 `@psb/source` 一条条件

## 1 背景

阶段 1 第二批 P1 的第一件事，是把六处跨包类型副本换成**按包名引用** `@psb/core-schema`（D-052 / D-059）。2026-10-18 实测：

- `packages/*/src` 里 `from '@psb/...'` 命中 **0 条**——回填之前，全仓没有一条跨包 import；
- 全仓 `**/dist` **一个目录都没有**；`pnpm typecheck` 今天能过，正是因为它还没遇到跨包引用。

而 `ADR-0009` §3.8 写的是「`tsc -p tsconfig.json` 与 `vitest` 都不读这份配置，仍解析 `dist`」。这句话在「dist 由构建产出」的前提下成立，在阶段 1 不成立：一旦 `checks` 写了 `import type { Diagnostic } from '@psb/core-schema'`，Node 与 TS 会按 `exports["."]` 解析到 `./dist/index.d.ts`，而它不存在 → `TS2307` + vitest 解析失败。ADR-0009 自己给的退化方案（「只有 `apps/*` 享受源码解析」）也救不了 P1，因为回填本身就是要按包名引用。

另有一条约束不能破：冻结的 `packages.md` §4 只禁 `.` 与 `./package.json` 之外的新子路径。在 `.` 这个出口**内部**加条件分支不属于新增子路径，白名单不受影响。

## 2 决定（D-060）

开发期解析只保留**一条**机制：`@psb/source` 条件。

1. 13 个包的 `exports["."]` 增加 `"@psb/source": "./src/index.ts"`，放在 `types` / `import` 之前；不新增子路径 key。
2. 根 `tsconfig.json` 加 `"customConditions": ["@psb/source"]`。根是**单 program、无 `rootDir`**，不会踩 ADR-0009 担心的 `rootDir` 冲突——那个担心只对包级 tsconfig 成立。
3. `vitest.config.ts` 加 `resolve: { conditions: ['@psb/source', 'node', 'import'] }`。
4. `eslint.config.mjs` 的 `projectService` 改指向新建的 `tsconfig.lint.json`（`extends ./tsconfig.base.json` + `customConditions` + `noEmit`，即 D-052 原文）。
5. `dist` 只服务两件事：发布面（`files: ["dist"]`）与将来的产物构建。阶段 1 不新增 build 步骤，`pnpm check` 不依赖任何构建产物。
6. 不再引入第二套机制：不加 `paths` 别名、不在包里加 `main` 兜底、不给 `tsconfig.base.json` 加 `customConditions`（包级 tsconfig 会因此踩 `rootDir`）。

## 3 后果

- tsc / vitest / eslint 三处解析**同一份** `src`，改类型立刻生效，不需要先构建；测到的就是将来发布的那份源码。
- 包级 `tsconfig.json` 仍指向 `dist`：同一个包被「根 program」与「包级 program」各看一眼时，编辑器可能对跨包引用报红，以根 program 的结论为准。这条不进 `toolchain.md`（冻结），写进 `docs/dev/parallel-worktrees.md` §8，供每个工作树的提示词直接引用。
- `@psb/source` 是内部条件，不构成公开承诺；将来若用打包器出 `dist`，别把它写进对外文档。

## 4 验证

- P1 落地后：`pnpm check` 全绿，且 `grep -rn "from '@psb/" packages/*/src` 命中数大于 0。
- 反例：注释掉根 `tsconfig.json` 的 `customConditions` 后 `pnpm typecheck` 必须报 `TS2307`（证明这条条件真的在起作用，而不是碰巧能过）。

## 5 被否决方案

| 方案 | 否决理由 |
| --- | --- |
| 先给 13 个包加 `build`，再让 typecheck 读 `dist` | 阶段 1 没有产物要求；多一道构建是假进度，且测试跑的是 `dist` 就测不到源码，改一行要两步才看见结果 |
| `paths` 别名映射 `@psb/*` | 第二套机制；vitest 还要再配 `alias`，两处将来必然漂移，且它与 `exports` 白名单是两套真相 |
| 退化成「只有 `apps/*` 解析源码」 | 救不了 P1：回填本身就要按包名引用 |
| 各包继续留副本 | 正是本批要消灭的东西（D-052 / D-059） |

## 6 补记（2026-10-18，第五处接线：依赖门禁）

P1 落地后实测，`pnpm deps:check` 仍报 4 条 `internal-imports-must-be-declared`（`checks` / `validation` / `project-io` / `git-service` → `@psb/core-schema`）。原因是 `packages/.dependency-cruiser.js` 的 `enhancedResolveOptions.conditionNames` 只有 `['import', 'types', 'node']`，dependency-cruiser 用 enhanced-resolve 自己解析，**不读 `customConditions`**，于是先命中 `exports["."].types → ./dist/index.d.ts`（不存在）→ 判定为未解析。

**接线表补第五处**：`packages/.dependency-cruiser.js` 的 `conditionNames` 改为 `['@psb/source', 'import', 'types', 'node']`。顺序不能反：`@psb/source` 必须排第一，否则前三个条件先命中不存在的 `dist`，等于没加。改后实测 `✔ no dependency violations found (63 modules, 138 dependencies cruised)`。

这条只影响门禁自己的解析器，不改门的规则；`@psb/source` 是内部条件，不构成对外承诺（同 §3 最后一条）。
