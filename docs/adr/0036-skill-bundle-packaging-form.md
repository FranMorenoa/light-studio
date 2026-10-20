# ADR-0036：说明书的出厂形态——生成成代码，构建期校验摘要

- 状态：已接受（2026-10-20 站长拍板）
- 日期：2026-10-20
- 决策者：站长（产品负责人）
- 关联：ADR-0033 §4 第 4 条（说明书打包）、ADR-0032、`packages/skill-cli/package.json`、`electron-builder.yml`

## 1. 背景

16 份 `SKILL.md` 是产品交付物：`psb init` 要把它们写进用户项目的 `.agents/skills/`（ADR-0033）。但 `tsc` 与 `esbuild` 只搬代码、不搬 `.md`——`packages/skill-cli/dist/` 与桌面内核的单文件 `server.mjs` 里都没有这些文字。

「把文件带在身上」有两条白名单，彼此不联动：

1. `packages/skill-cli/package.json` 的 `files: ["dist"]`（npm 发布面）；
2. `electron-builder.yml` 的 `files` 与 `extraResources`（安装包面）。

文件形态要在两处各加一次；漏一处不会在开发机报错，只在安装包上复现。内置模板已经踩过同类问题，用的是运行时环境变量 `PSB_BUILTIN_TEMPLATES` 覆盖默认相对路径（`packages/skill-cli/src/deps.ts`）——那条路可行，但代价是 `init` 要同时处理「开发目录」与「装后目录」两套路径解析。

## 2. 决定（D-171）

### 2.1 生成成代码

新增 `scripts/gen-skills.mjs`：读 `.agents/skills/**/SKILL.md` 与 `.agents/_shared/version.json`，产出 `packages/skill-cli/src/skills.generated.ts`，导出：

```ts
export const SKILL_FILES: Readonly<Record<string, { content: string; sha256: string }>>;
export const SKILL_VERSION: string;
```

`init` 从该常量写文件，**不读任何外部资源目录**：开发态、npm 包、安装包里走同一条代码路径，没有「两套路径解析」，也没有「漏加一份白名单」。

### 2.2 生成物进 Git，禁止手改

生成物是原稿的投影，不是第二真源。文件头写死一行：

```
// 由 scripts/gen-skills.mjs 生成，不要手改；改 .agents/skills/ 后跑 pnpm skills:gen。
```

真源仍是 `.agents/skills/`（ADR-0033 §2.1）。

### 2.3 构建期校验摘要

- `pnpm skills:gen`：重新生成。
- `pnpm skills:check`：只比对、不写盘；逐份算 sha256，与生成物和 `version.json` 对照，不一致则 exit 1 并列出文件名。
- `pnpm check` 第一步跑 `skills:check`。

效果：改了说明书忘重算摘要，或手改了生成物，门禁立刻失败，而不是等安装包里出现旧文案。

### 2.4 打包清单不动

`files: ["dist"]` 与 `electron-builder.yml` 的 `files` / `extraResources` 保持现状——生成物编译进 `dist`，随内核与 CLI 一起发出去。

### 2.5 用户项目里仍是真实文件

`psb init` 在用户项目写的是 16 个真实 `.md`（ADR-0033 不变）。智能体扫描目录读到的是文件，不是编译后的 JS；「编进代码」只描述**出厂载体**，不改变**落盘形态**。

### 2.6 摘要口径

`version.json` 存 sha256 前 16 位（既有口径，ADR-0033）；生成物存全 64 位，比对时截断到 16 位对齐。`version.json` 改由生成脚本一并产出，不再手算。

## 3. 被否方案

| 方案 | 内容 | 否掉的理由 |
| --- | --- | --- |
| A 文件形态 | 构建时把 `.md` 复制进 `dist/skills`，运行时按目录读 | 两处白名单各加一次，漏写只在安装包复现；`init` 需要开发/装后双路径；与内置模板同款隐患 |
| C 独立包 `@psb/skills` | 把说明书拆成单独 workspace 包 | 包边界干净，但对单一消费者属提前拆分；要过 `deps:check`、改 `packages.md`；「包内是文件还是字符串」的问题只是延后，没有消失 |

## 4. 与冻结契约的关系

不冲突：`skill-commands.md` 未规定说明书的出厂载体，§6 的幂等断言依赖 `version.json` 摘要——本次只把摘要的**计算者**从人换成脚本，语义不变。

## 5. 落地清单

1. 新增 `scripts/gen-skills.mjs`（生成 + `--check` 两种模式）。
2. 新增 `packages/skill-cli/src/skills.generated.ts`（生成物，进 Git）。
3. 根 `package.json`：加 `skills:gen` / `skills:check`，`check` 链首步接 `skills:check`。
4. `.prettierignore` 与 `eslint.config.mjs` 的 `ignores` 各加一行 `packages/skill-cli/src/skills.generated.ts`——否则生成物的引号/换行风格会被格式化门禁反复要求改写。
5. `packages/skill-cli/src/init.ts`：从 `SKILL_FILES` 写 `.agents/skills/<name>/SKILL.md`、`AGENTS.md` 转发、`--no-skill`（ADR-0033）。
6. `.agents/_shared/version.json` 交给脚本产出。

## 6. 验收

1. 改 `.agents/skills/psb-site/SKILL.md` 一个字，不跑 `gen`：`pnpm check` 失败，输出点名该文件。
2. 删一份 `SKILL.md`：`pnpm check` 失败。
3. 跑 `pnpm skills:gen` 后 `pnpm check` 通过，`git diff` 只多出生成物。
4. 打包后从安装包目录运行 `psb init`：`.agents/skills/` 落 16 份，内容与仓库一致。

## 7. 未决

- 生成物是否也给 Studio 的「AI 协作」面板复用（同一份数据可省一次读盘）。
- 生成脚本要不要顺带检查卡片之间的交叉引用（`check-skill-refs.mjs` 仍未写，见 ADR-0032 的未决项）。
