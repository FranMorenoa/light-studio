/**
 * 信封与退出码（skill-commands.md §3.2 / §3.3 / §3.4）。
 *
 * 本文件是 §3.3/§3.4 两张表的**镜像**：`EXIT_BY_ERROR_KIND` 与 `ERROR_KINDS` 只允许
 * 照抄契约，不在这里另起语义。`FailInput` 用判别联合把「哪种错误带哪个载荷」钉死，
 * 于是 `fail()` 的调用方传错载荷时 `tsc` 当场红——这就是契约 §11 冻结条件第 2 条的
 * 「tsc 证明 emit()/fail() 的参数是子集」。
 *
 * 纪律（改这里之前先读 skill-commands.md）：
 * 1. 退出码由**结论**决定（`exitCodeForReport`），不由单条诊断的 severity 决定；
 * 2. stdout 只有一个 JSON 对象，人类文本一律走 stderr；
 * 3. 信封是 `Result` 的 CLI 包装，不重定义 `Result`。
 */

import type { Diagnostic } from '@psb/core-schema';

/** §3.4：九个失败通道。 */
export type ErrorKind =
  | 'usage'
  | 'precondition'
  | 'schema'
  | 'diagnostics'
  | 'readonly'
  | 'locked'
  | 'env'
  | 'internal'
  | 'version';

/** §3.4 的九个值，顺序与契约表一致。 */
export const ERROR_KINDS: readonly ErrorKind[] = [
  'usage',
  'precondition',
  'schema',
  'diagnostics',
  'readonly',
  'locked',
  'env',
  'internal',
  'version',
];

/**
 * §3.3：退出码 0–6 七值固定。
 *
 * `ok: true` 恒为 0，不在这张表里（它没有 errorKind）。
 */
export const EXIT_BY_ERROR_KIND: Readonly<Record<ErrorKind, 0 | 1 | 2 | 3 | 4 | 5 | 6>> = {
  usage: 2,
  precondition: 2,
  schema: 2,
  diagnostics: 1,
  readonly: 3,
  locked: 3,
  env: 4,
  internal: 5,
  version: 6,
};

/** 成功退出码；`ok: true` 只有这一个值。 */
export const EXIT_OK = 0;

/** §3.2：信封的 schemaVersion 只许加字段，不许改名/删除/改语义。 */
export const ENVELOPE_SCHEMA_VERSION = 1;

/** 与 core-schema 的 `Conclusion` 同形，这里只取信封需要的字段名。 */
export interface EnvelopeConclusionSummary {
  readonly ruleId: string;
  readonly level: string;
  readonly verdict: 'pass' | 'fail' | 'stale' | 'unknown';
  readonly diagnostics: readonly Diagnostic[];
}

/** 信封公共头（成功与失败都有这四个字段，§3.2 第 3 条）。 */
export interface EnvelopeBase {
  readonly schemaVersion: number;
  readonly cli: { readonly name: 'psb'; readonly version: string };
  readonly command: string;
  readonly exitCode: number;
  /**
   * 本次命令耗时（毫秒）。
   *
   * 为什么要它：`skill-commands.md` §9 第 5 条要求 `verify` 与 `check --level publish` 的
   * stdout **除 `command` 与 `durationMs` 外逐字节相同**——所以这个字段必须存在，否则
   * 「除…之外」无从比较。§3.2 第 6 条允许在 `schemaVersion: 1` 内加字段。
   */
  readonly durationMs: number;
}

export interface SuccessEnvelope<T> extends EnvelopeBase {
  readonly ok: true;
  readonly value: T;
}

/** §3.4 的载荷：每种 errorKind 带自己的字段，且只带自己的。 */
export interface UsagePayload {
  readonly usage: { readonly arg: string; readonly expected: string; readonly received: string };
}

export interface PreconditionPayload {
  readonly precondition: { readonly reason: string; readonly path?: string };
}

export interface SchemaIssue {
  readonly path: string;
  readonly expected: string;
  readonly received: string;
  readonly sourceFile: string;
}

export interface SchemaPayload {
  readonly issues: readonly SchemaIssue[];
}

export interface ReadonlyPayload {
  readonly state: { readonly readonly: true };
}

/** §3.4：锁快照是原始记录，`mode` 缺省补 `'process'`，**不含 `task`**。 */
export interface LockSnapshot {
  readonly pid: number;
  readonly host: string;
  readonly startedAt: string;
  readonly appVersion: string;
  readonly mode: 'process' | 'session';
  readonly sessionId?: string;
}

export interface LockedPayload {
  /**
   * 锁的原始记录快照。
   *
   * `.lock` 存在但**读不出来**时是 `null`（§4.2 第 4 步：不可解析也按「被占用」处理），
   * 此时 `lockReadable: false`——不伪造一个 pid/host 占位记录，否则 Studio 的
   * 「谁持有」会显示成假事实。
   */
  readonly lock: LockSnapshot | null;
  /** `.lock` 的原始记录是否读得出来（`lock === null` 时恒为 false）。 */
  readonly lockReadable: boolean;
}

export interface EnvPayload {
  readonly params: {
    readonly reason: string;
    readonly exitCode?: number;
    readonly stderrTail?: string;
  };
}

export interface InternalPayload {
  readonly params: { readonly stage: string };
}

export interface VersionPayload {
  readonly state: { readonly found: number; readonly supported: number };
}

export interface FailureEnvelopeBase extends EnvelopeBase {
  readonly ok: false;
  readonly diagnostics: readonly Diagnostic[];
}

export type FailureEnvelope =
  | (FailureEnvelopeBase & { readonly errorKind: 'usage' } & UsagePayload)
  | (FailureEnvelopeBase & { readonly errorKind: 'precondition' } & PreconditionPayload)
  | (FailureEnvelopeBase & { readonly errorKind: 'schema' } & SchemaPayload)
  | (FailureEnvelopeBase & {
      readonly errorKind: 'diagnostics';
      /** 见 `Failure` 的 `diagnostics` 分支：业务失败仍可带已算好的 `value`。 */
      readonly value?: unknown;
    })
  | (FailureEnvelopeBase & { readonly errorKind: 'readonly' } & ReadonlyPayload)
  | (FailureEnvelopeBase & { readonly errorKind: 'locked' } & LockedPayload)
  | (FailureEnvelopeBase & { readonly errorKind: 'env' } & EnvPayload)
  | (FailureEnvelopeBase & { readonly errorKind: 'internal' } & InternalPayload)
  | (FailureEnvelopeBase & { readonly errorKind: 'version' } & VersionPayload);

export type Envelope<T> = SuccessEnvelope<T> | FailureEnvelope;

/**
 * 一条失败：`errorKind` 决定载荷，`exitCode` 由表查出，调用方不自己填数字。
 *
 * 显式写成判别联合（而不是 `Omit<FailureEnvelope, …>`）：`Omit` 不分布到联合上，
 * 会把九个分支压成一个「载荷全都可选」的胖对象，`tsc` 就证不出「传错载荷」了。
 */
export type Failure =
  | ({ readonly errorKind: 'usage'; readonly diagnostics?: readonly Diagnostic[] } & UsagePayload)
  | ({
      readonly errorKind: 'precondition';
      readonly diagnostics?: readonly Diagnostic[];
    } & PreconditionPayload)
  | ({ readonly errorKind: 'schema'; readonly diagnostics?: readonly Diagnostic[] } & SchemaPayload)
  | {
      readonly errorKind: 'diagnostics';
      readonly diagnostics?: readonly Diagnostic[];
      /**
       * §5.2 要求业务失败时仍能读到 `value.artifactPresent`（发布级缺产物是 `stale` 而不是空手）。
       * 只给 `diagnostics` 分支开这个口子：它是唯一「结论已经算完、只是不通」的失败。
       */
      readonly value?: unknown;
    }
  | ({
      readonly errorKind: 'readonly';
      readonly diagnostics?: readonly Diagnostic[];
    } & ReadonlyPayload)
  | ({ readonly errorKind: 'locked'; readonly diagnostics?: readonly Diagnostic[] } & LockedPayload)
  | ({ readonly errorKind: 'env'; readonly diagnostics?: readonly Diagnostic[] } & EnvPayload)
  | ({
      readonly errorKind: 'internal';
      readonly diagnostics?: readonly Diagnostic[];
    } & InternalPayload)
  | ({
      readonly errorKind: 'version';
      readonly diagnostics?: readonly Diagnostic[];
    } & VersionPayload);

export interface EnvelopeMeta {
  readonly command: string;
  readonly version: string;
  /** 由 `main` 计时后传入；单测可以不传（默认 0）。 */
  readonly durationMs?: number;
}

function base(meta: EnvelopeMeta, exitCode: number): EnvelopeBase {
  return {
    schemaVersion: ENVELOPE_SCHEMA_VERSION,
    cli: { name: 'psb', version: meta.version },
    command: meta.command,
    exitCode,
    durationMs: meta.durationMs ?? 0,
  };
}

/** 成功信封；`exitCode` 恒为 0。 */
export function success<T>(meta: EnvelopeMeta, value: T): SuccessEnvelope<T> {
  return { ...base(meta, EXIT_OK), ok: true, value };
}

/** 失败信封；`exitCode` 从 `EXIT_BY_ERROR_KIND` 查，不允许传。 */
export function failure(meta: EnvelopeMeta, input: Failure): FailureEnvelope {
  const exitCode = EXIT_BY_ERROR_KIND[input.errorKind];
  const { errorKind, diagnostics = [], ...payload } = input;
  return {
    ...base(meta, exitCode),
    ok: false,
    errorKind,
    diagnostics,
    ...payload,
  } as FailureEnvelope;
}

/**
 * 结论 → 退出码（§3.3 规则：由**结论**决定，不由 severity 决定）。
 *
 * - 任一 `verdict: 'fail'` ⇒ 1；
 * - 发布级 `verdict: 'stale'` ⇒ 1（`stale` 与 `unknown` 不得折叠成 `fail`，但发布级 stale
 *   按 §3.3 与 fail 同等终止）；
 * - 其余（pass / 非发布级 stale / unknown）⇒ 0：warn/info 永不改退出码。
 */
export function exitCodeForConclusions(conclusions: readonly EnvelopeConclusionSummary[]): 0 | 1 {
  for (const conclusion of conclusions) {
    if (conclusion.verdict === 'fail') {
      return 1;
    }
    if (conclusion.level === 'publish' && conclusion.verdict === 'stale') {
      return 1;
    }
  }
  return 0;
}

/**
 * stdout 的字节形态：单行紧凑 JSON + `\n`，UTF-8 无 BOM（§3.2 第 1 条）。
 *
 * 单独成函数是为了让「一个对象、一行、末尾换行」这条能被单测直接钉住。
 */
export function serializeEnvelope(envelope: Envelope<unknown>): string {
  return `${JSON.stringify(envelope)}\n`;
}
