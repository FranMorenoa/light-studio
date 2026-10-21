/**
 * 失败构造器（skill-commands.md §3.4）。
 *
 * 九个 `errorKind` 的载荷在 `envelope.ts` 里已经用判别联合钉死；本文件只负责
 * 「按契约把每种失败的字段填对」，不判断该用哪种（那属于各命令）。
 *
 * 一条纪律写在最前面：`env` / `precondition` 的 `reason` 是**封闭枚举的键**，
 * 不是句子，也**不进**诊断表（§3.4 末段）。人读文本由 `packages/i18n` 按
 * `env.<reason>` / `precondition.<reason>` 查表，所以这里绝不放中文/英文句子。
 */

import type { Diagnostic } from '@psb/core-schema';

import type {
  EnvPayload,
  Failure,
  LockSnapshot,
  PreconditionPayload,
  SchemaIssue,
  UsagePayload,
  VersionPayload,
} from './envelope.js';

/**
 * `env.reason` 的封闭集合（§3.4 举例 + §5 各命令错误表）。
 *
 * 新增键等于改契约：它对应 i18n 里必须存在的一条 `env.<reason>`。
 */
export const ENV_REASONS = [
  'git-nonzero',
  'git-index-locked',
  'disk-full',
  'permission-denied',
  'io-error',
] as const;

/**
 * `precondition.reason` 的封闭集合。
 *
 * `not-found` / `invalid-parent` / `parent-cycle` / `nav-slot-occupied` 四个键是
 * ADR-0037 §2.3 ②④⑥⑧ 与 §2.4.3 点名的机器键（id 不存在、换父非法、换父成环、
 * 导航槽被占），不是实现自造；新增键仍等于改契约。
 */
export const PRECONDITION_REASONS = [
  'not-a-project',
  'target-not-empty',
  'not-implemented',
  'manifest-mismatch',
  'dist-missing',
  'invalid-state',
  'not-found',
  'invalid-parent',
  'parent-cycle',
  'nav-slot-occupied',
] as const;

export type EnvReason = (typeof ENV_REASONS)[number];
export type PreconditionReason = (typeof PRECONDITION_REASONS)[number];

export type CliFailure = Failure;

/** §3.4 `usage`：缺参、未知参数、越界；`expected` 是给智能体看的可选集合。 */
export function usageError(input: UsagePayload['usage']): CliFailure {
  return { errorKind: 'usage', usage: input };
}

/** §3.4 `precondition`：请求在当前状态下不被接受。 */
export function preconditionError(reason: PreconditionReason, path?: string): CliFailure {
  const payload: PreconditionPayload['precondition'] =
    path === undefined ? { reason } : { reason, path };
  return { errorKind: 'precondition', precondition: payload };
}

/** §3.4 `schema`：项目文件过不了 zod。 */
export function schemaError(
  issues: readonly SchemaIssue[],
  diagnostics?: readonly Diagnostic[],
): CliFailure {
  return {
    errorKind: 'schema',
    issues,
    ...(diagnostics === undefined ? {} : { diagnostics }),
  };
}

/** §3.4 `diagnostics`：业务失败，阻塞结论原样放进顶层 `diagnostics[]`。 */
export function diagnosticsError(diagnostics: readonly Diagnostic[]): CliFailure {
  return { errorKind: 'diagnostics', diagnostics };
}

/** §3.4 `readonly`：只读模式（只读命令不会走到这里，只有写命令会）。 */
export function readonlyError(): CliFailure {
  return { errorKind: 'readonly', state: { readonly: true } };
}

/**
 * §3.4 `locked`：`.lock` 被别人持有；快照是原始记录，`mode` 缺省补 `'process'`。
 *
 * `lock === null` 专指「`.lock` 在、但读不出来」（§4.2 第 4 步）：退出码仍是 3，但载荷
 * 不给假记录，改由 `lockReadable: false` 说明原因。
 */
export function lockedError(
  lock: LockSnapshot | null,
  diagnostics?: readonly Diagnostic[],
): CliFailure {
  return {
    errorKind: 'locked',
    lock,
    lockReadable: lock !== null,
    ...(diagnostics === undefined ? {} : { diagnostics }),
  };
}

/** §3.4 `env`：本机环境失败；`reason` 必须是 `ENV_REASONS` 里的键。 */
export function envError(params: EnvPayload['params'] & { readonly reason: string }): CliFailure {
  return { errorKind: 'env', params };
}

/** §3.4 `internal`：程序 bug；`stage` 说明崩在哪一段。 */
export function internalError(stage: string): CliFailure {
  return { errorKind: 'internal', params: { stage } };
}

/** §3.4 `version`：`schemaVersion` 高于本程序支持的版本。 */
export function versionError(state: VersionPayload['state']): CliFailure {
  return { errorKind: 'version', state };
}
