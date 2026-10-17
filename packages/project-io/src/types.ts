/**
 * 本包对外的公共形状。
 *
 * 契约来源：
 * - `Diagnostic` / `Severity` / `DiagnosticTarget`：docs/ARCHITECTURE.md §11.5
 * - `LockInfo` / `LockMode`：docs/architecture/packages.md §5.2、docs/ARCHITECTURE.md §2 D-039、
 *   docs/adr/0003 —— D-052 把唯一实现收敛到 `@psb/core-schema`，本包 re-export 保持公开面不变。
 * - `Result`：packages.md §5.1 说 core-schema 拥有它，但 D-051 与现行公开面都没有这个形状；
 *   两处契约不一致，先留在本包（手记 A-01）。
 * - `WritePermission` / `LockDescription` / `LockContext`：packages.md §5.2、skill-commands.md §3.5
 */

import type { Diagnostic, LockInfo, LockMode } from '@psb/core-schema';

export type {
  Diagnostic,
  DiagnosticParamValue as DiagnosticParam,
  DiagnosticTarget,
  DiagnosticTargetKind,
  LockInfo,
  LockMode,
  Severity,
} from '@psb/core-schema';

/** 内核导出函数统一的失败模型（ARCHITECTURE.md §11.5）。 */
export type Result<T> = { ok: true; value: T } | { ok: false; diagnostics: Diagnostic[] };

/** 写权限判定结果（packages.md §5.2、skill-commands.md §3.5）。 */
export interface WritePermission {
  writable: boolean;
  blockedBy: 'none' | 'lock' | 'version';
  lock: LockInfo | null;
}

/**
 * 锁的语义分类，只描述、不动作（skill-commands.md §3.5 / §4.5）。
 *
 * 本包**不提供**任何自动清理陈旧锁的函数：陈旧锁只允许被展示，解除必须由人显式发起
 * （AGENTS.md 红线 7、G2-13、M09-R03）。
 */
export interface LockDescription {
  kind: 'none' | 'process' | 'session-mine' | 'session-other' | 'unparsable';
  pidAlive: boolean;
  /** 仅 `session` 且 pid 已不存活时为 true；其它情形一律 false。 */
  safeToUnlock: boolean;
}

/** 取锁时需要调用方提供的上下文（内核不知道自己的 appVersion，必须由上层传入）。 */
export interface LockContext {
  appVersion: string;
  mode?: LockMode;
  sessionId?: string;
  task?: string;
}
