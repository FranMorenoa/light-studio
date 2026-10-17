---
title: 代码风格
summary: 本仓的 TypeScript 与命名约定：strict 与索引检查、kebab-case 文件命名、Result 失败模型、注释只写为什么、规则层只输出 code、禁 any 与文件规模建议。
status: living
updated: 2026-10-18
sources:
  - AGENTS.md
  - docs/ARCHITECTURE.md
  - docs/architecture/packages.md
  - docs/specs/diagnostics.md
  - docs/dev/testing.md
---

# 代码风格

本文件管「代码长什么样」。判断某个写法能不能用，先看 `AGENTS.md` §3 的红线与 `docs/adr/` 里的决策；本文只补细则，不重复红线，也不定义测试怎么写（见 `docs/dev/testing.md`）。

## 1. TypeScript 基线

- `strict: true` 与 `noUncheckedIndexedAccess: true` 写在根 `tsconfig.base.json`，所有包继承。不要在单个包里关掉任一项来「先跑通」：关掉之后漏掉的是空值和越界，不是风格问题。
- 开了索引检查后，`arr[i]` 与 `record[key]` 的类型是 `T | undefined`。处理方式只有三种：先判断再取、用 `??` 给默认值、把索引查找换成 `Map.get`。不要用 `!` 把它消掉——`!` 只是把检查推迟到运行时。
- 外部输入（用户项目里的文件、模板、命令行参数、IPC 消息）先当 `unknown`，用 zod 解析出类型。每份冻结规格只有一个 zod 源，别在调用处再手写一份形状；两份形状迟早会分叉。
- 禁 `any`，也禁 `as any`；`@typescript-eslint/no-explicit-any` 按 error 处理。需要收窄时用 `unknown` 加类型守卫，或者把类型补对。
- `@ts-expect-error` 后面必须紧跟一行说明为什么类型系统会误报；没有说明的就删掉。

## 2. 命名

| 对象 | 规则 | 例 |
| --- | --- | --- |
| 文件、目录 | kebab-case | `address-reserved.ts`、`project-io` |
| 类型、接口、枚举 | PascalCase | `Diagnostic`、`Result` |
| 函数、变量 | camelCase | `resolveAddress`、`isBlocking` |
| 模块级常量集合 | SCREAMING_SNAKE | `DIAGNOSTIC_CODES` |
| 派生与生成文件 | 加 `.generated` 后缀 | `codes.generated.ts` |

`.ts` 与 `.mjs` 的边界：

- 13 个包与 `apps/*` 的源码一律 `.ts`。包是纯 ESM（`"type": "module"`），不做 CJS 双出口。
- 不经构建、由 Node 直接执行的仓库脚本用 `.mjs`（例如文档门禁脚本 `scripts/check-agent-docs.mjs`）：它没有编译步骤，写成 `.ts` 就跑不起来。
- 用户项目的模板目录按模板契约交付 `.mjs`，那是产物契约的一部分，不受本仓源码规则约束。
- 禁 `.cjs`，也禁没有类型声明的 `.js`。

## 3. 失败用 Result，不用异常

业务失败一律走返回值，异常只表示程序错误（bug）。这是 `docs/ARCHITECTURE.md` §11.5 的规则，形状只在 `packages/core-schema` 定义一次：

```ts
type Result<T> = { ok: true; value: T } | { ok: false; diagnostics: Diagnostic[] };
```

- 用户操作不合法（标题为空、地址冲突、页面没被入口引用）返回 `{ ok: false, diagnostics }`，由界面按 `code` 查文案。
- 环境与用法失败（磁盘满、权限拒绝、git 命令非零退出、端口被占用）返回 `{ ok: false, errorKind }`，进日志不进诊断表，见 `docs/specs/diagnostics.md` §7。
- 不要用异常做业务控制流。`throw new Error('保存失败')` 再在上层 catch 翻译成一句话，会同时丢掉 `code`、`params`、`target`，也让测试没有可断言的东西。

```ts
// 反例：异常做控制流，错误被压成一句话，调用方无法按 code 处理
try { await save(work) } catch { throw new Error(`保存失败: ${work.title}`) }

// 正例：失败带着 code 与 target 回去，文案由界面查表
const r = await save(work);
if (!r.ok) return r;
```

## 4. 注释只写为什么

注释解释「为什么这么写」，不复述「代码在做什么」。代码在做什么，读代码就知道；读代码看不出来的，是当初为什么这么选、以及绕过了什么。

```ts
// 反例：复述代码
// 计算文件指纹
const fingerprint = sha256(bytes);

// 正例：写下约束与代价
// 指纹用字节级哈希而不是 mtime：拷贝与还原会保留 mtime，却可能换掉字节。
const fingerprint = sha256(bytes);
```

变更历史不写进注释（那属于提交信息与 ADR）。临时绕过要写清绕过的是什么、什么条件下能删掉。

## 5. 规则层不拼句子

检查、校验、诊断这类规则层的输出是结构化数据，不是中文句子：

```ts
// 反例：返回值里拼了中文句子，code 与参数都丢了，界面无从归因
return { message: `地址 ${slug} 超过 ${max} 个字符` };

// 正例：只给 code 与 params，文案按 code 查表
return {
  code: 'address.too_long',
  severity: 'error',
  params: { slug, length, max },
  target: { kind: 'address', id: `${locale}:${slug}` },
};
```

- 规则层只产出 `{ code, severity, params, target }`，`code` 是 `段.名` 形式的小写 snake_case（`address.too_long`），不是大写枚举、也不是句子；`params` 只允许 `string` 与 `string[]`（见 `docs/specs/diagnostics.md` §3、§4）。
- 中文 UI 文案集中在 `packages/i18n` 的 message 目录，按 `code` 查表并做参数插值；组件与规则都不持有句子。这是 C-12 的要求，也是将来加语言时不改规则层的前提。
- 界面上出现中文时确认渲染无乱码；测试与日志里出现中文是允许的。

## 6. 文件规模

建议单文件不超过 300 行，硬上限 400 行；单个函数不超过 50 行，参数不超过 4 个。超了就按职责拆：纯判定逻辑放 `packages/checks` 或 `packages/core-schema` 的纯函数里，IO 留在负责写盘的包。拆不动通常说明两个职责被塞进了一个文件，先分出职责，再拆文件。

## 7. 格式交给工具

缩进、引号、换行、import 顺序一律由 Prettier 3 决定，由 `pnpm check` 里的格式门禁把关。不要为了对齐手写空格，也不要在 PR 里重排没有改动的代码——那会让评审看不出哪几行是真的改动。
