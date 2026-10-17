---
title: ADR-0008 project-io 的外部能力改为注入：哈希原语与持锁上下文由调用方传入
summary: 冻结的 build-output.md §4.3 与 packages.md §5.2 让 project-io 自己调哈希、自己写 appVersion，与 F9 / T8 / G5 直接冲突；结论是把这两个外部能力改成函数参数注入，字节拼接口径仍只在 project-io 一份
status: accepted
date: 2026-10-18
deciders: 站长（本轮直接指令：授权改冻结件，由调用方注入哈希并开 ADR）
sources:
  - docs/specs/build-output.md
  - docs/architecture/packages.md
  - docs/specs/project-layout.md
  - docs/ARCHITECTURE.md
  - AGENTS.md
---

# ADR-0008 project-io 的外部能力注入

## 1. 背景

`packages/project-io` 落地时，两处冻结签名与另外三处冻结约束互相矛盾，无法同时满足。

### 1.1 `scopeDigest` 自己算哈希，与 F9 / T8 冲突

`build-output.md` §4.3 冻结的实现是：

```ts
function scopeDigest(entries: {path: string, sha256: string}[]): string {
  const sorted = [...entries].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const lines = sorted.map(e => `${e.path}\u0000${e.sha256}`).join('\n');
  return sha256Hex(Buffer.from(`v1\n${lines}\n`, 'utf8'));
}
```

`sha256Hex` 的唯一实现在 `packages/media`（P-Q04）。而同一套契约又规定：

- `packages.md` F9：`project-io` **不得** import `media`（含 `import type`），也**不得自己再实现一份哈希**；
- `packages.md` §8.2 T8：`project-io` 里 `createHash` / `sha256File` 出现次数必须为 **0**；
- `packages.md` §5.2 第 197 行的签名却只收 `entries` 一个参数，注释写「摘要由调用方算好传入」——**注释与函数体自相矛盾**：`entries[].sha256` 由调用方算好，但把整组拼完之后那一次哈希仍然发生在 `scopeDigest` 内部。

三处约束叠起来的结论是：这个函数在 `project-io` 里**不可能**既保持冻结签名、又不出现哈希调用。

### 1.2 `withProjectLock` 自己写 `appVersion`，与 G5 冲突

`packages.md` §5.2 第 199 行冻结为 `withProjectLock<T>(root: string, fn: () => Promise<T>)`。但锁记录有四个必填字段（`project-layout.md` G2-11，`appVersion` 是其中之一），而 `project-io` 处在 L2：它既不能读进程参数，也不能读自己的 `package.json`（`tests/contracts/boundaries.test.ts` 的 G5 契约测试把 `process.argv` / `process.exit` / `process.stdout` 列为禁区；读自身 `package.json` 同属上层特权，且会让包在打包后失效）。同理，`mode` / `sessionId` / `task` 三个可选字段（ADR-0003）描述的是**调用方**的会话身份，`project-io` 无从得知。

结果是这个函数拿不到 `appVersion`，只能编一个，而编出来的值会让陈旧锁判定与「哪个版本写的锁」这条线索一起失真。

## 2. 决定

**把外部能力改为注入，两个函数各多一个参数；拼接与判定口径一律不变。**

```ts
// 哈希原语注入：拼接口径留在 project-io，哈希实现留在 media
export type Sha256Hex = (bytes: Uint8Array) => string;
export function scopeDigest(entries: readonly ScopeDigestEntry[], sha256Hex: Sha256Hex): string;

// 持锁上下文注入：会话身份与版本号由上层传入
export function withProjectLock<T>(root: string, context: LockContext, fn: () => Promise<T>): Promise<Result<T>>;
```

- `ScopeDigestEntry` 就是 §4.3 的 `{ path: string; sha256: string }`，字段一个不改。
- `LockContext` = `{ appVersion: string; mode?: 'process' | 'session'; sessionId?: string; task?: string }`，与 `LockInfo` 减去 `pid` / `host` / `startedAt` 后同形。
- `scopeDigest` 内部**不含任何哈希实现**：排序、`\u0000` 分隔、`v1\n` 前缀、末尾换行、`path` 按 UTF-16 码元比较（不用 `localeCompare`）逐条保留，只是最后一步改为 `sha256Hex(bytes)`。
- `pageDigest`（§4.4）同步改为 `pageDigest(inputs, sha256Hex)`。
- `project-io` 的公开面里不出现 `createHash`、`sha256File`、`node:crypto`（T8 由此可机器校验）。

## 3. 后果

1. **T8 变得可校验且恒真**：`project-io` 的源码里哈希相关标识符出现次数为 0，不再是一条需要人工豁免的规则。
2. **哈希仍只有一份**：`media.sha256Hex` 是唯一实现，`project-io` 只定义函数类型的形参。`compose` 调 `scopeDigest` 时必须显式把 `media.sha256Hex` 传进来——这条调用关系把「谁算哈希」写在了代码里，比注释更难腐坏。
3. **调用方多一处适配**：`compose` 与未来的 `checks` 每处调用都要多传一个实参。相对「两份哈希在换行归一与分块策略上分叉」的代价，这个改动是便宜的。
4. **`withProjectLock` 的调用方必须提供版本号**：`apps/studio` 与 `skill-cli` 各自已有版本来源，传一个字符串即可。代价是不能「只传 root 就持锁」，好处是锁记录里的 `appVersion` 一定真实。
5. **对 `project-layout.md` / `skill-commands.md` 零影响**：这两个文件约束的是**锁文件的形状**与**锁语义**，不是函数签名，本次不改。
6. **不影响实现顺序**：`core-schema → project-io → media` 维持不变（P-Q04），`project-io` 依旧不依赖 `media`。

## 4. 验证

1. `grep -rn "createHash\|sha256File\|node:crypto" packages/project-io/src` 无命中（T8）。
2. `pnpm deps:check` 的 F9 规则不触发：`project-io` 没有任何指向 `media` 的依赖边。
3. `packages/project-io` 单测里传入的 `sha256Hex` 用测试内自建实现（`tests/unit/project-io/helpers.ts`），断言 `scopeDigest` 的字节拼接口径：排序、`\u0000`、`v1\n` 前缀、末尾换行。
4. 同一组 `entries` 分别用「测试内 hasher」与「`node:crypto` 的等价实现」计算，结果必须一致——证明注入没有改变算法，只改变了实现的归属。
