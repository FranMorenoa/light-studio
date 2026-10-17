/**
 * 本包对外的公共形状。
 *
 * 契约来源：
 * - `Result` / `Diagnostic` / `Severity` / `DiagnosticTarget`：docs/ARCHITECTURE.md §11.5
 * - `LockInfo` / `WritePermission`：docs/architecture/packages.md §5.2
 * - `.lock` 的可选字段：docs/ARCHITECTURE.md §2 D-039、docs/adr/0003
 *
 * TODO(阶段 1 收尾，需要 core-schema 落地)：packages.md §2 G1 规定上述四个形状
 * 的唯一实现在 `@psb/core-schema`，任何包不得另立一份。当前 core-schema 仍是空壳，
 * 其 package.json 的 `exports` 指向尚未构建的 `dist/`，跨包 `import type` 会让
 * `pnpm typecheck` 直接失败（TS2307）。因此在 core-schema 落地前，本文件是临时
 * 同构副本：**字段名、可选性、字面量集合与 §11.5 逐字一致**，替换成
 * `import type { ... } from '@psb/core-schema'` 时不得改动任何字段。
 */

/** 诊断级别；与 docs/specs/diagnostics.md §2 一致。 */
export type Severity = 'error' | 'warning' | 'info';

/** 诊断目标类别；与 docs/specs/diagnostics.md §5 的 `target.kind` 封闭集一致。 */
export type DiagnosticTargetKind =
  | 'asset'
  | 'work'
  | 'collection'
  | 'page'
  | 'module'
  | 'project'
  | 'address'
  | 'artifact'
  | 'repo'
  | 'check';

/** 诊断指向的对象；`id` 的取值规则见 docs/specs/diagnostics.md §5。 */
export interface DiagnosticTarget {
  kind: DiagnosticTargetKind;
  id: string;
}

/** 诊断参数值；允许数组，因为「列出全部位置」是规则要求（M07-R05）。 */
export type DiagnosticParam = string | number | string[];

/** 规则只输出这个结构，不拼成品句子（AGENTS.md 红线 3）。 */
export interface Diagnostic {
  code: string;
  severity: Severity;
  params: Record<string, DiagnosticParam>;
  target: DiagnosticTarget;
  evidence?: { path: string; range?: [number, number] };
}

/** 内核导出函数统一的失败模型（ARCHITECTURE.md §11.5）。 */
export type Result<T> = { ok: true; value: T } | { ok: false; diagnostics: Diagnostic[] };

/**
 * `.lock` 的持有模式。缺省视为 `'process'`（D-039、ADR-0003 §1）。
 * - `process`：进程自己持锁，正常退出即释放；
 * - `session`：AI 会话/人工会话持锁，只有 `session end` 或人工 force-unlock 释放。
 */
export type LockMode = 'process' | 'session';

/**
 * `.lock` 记录的完整形状（packages.md §5.2、ADR-0003）。
 *
 * 四个必填字段由 G2-11 规定；三个可选字段由 D-039 规定。可选字段缺省不得补默认值
 * 写回磁盘——旧版本写的锁必须仍然可读。
 */
export interface LockInfo {
  pid: number;
  host: string;
  startedAt: string;
  appVersion: string;
  mode?: LockMode;
  sessionId?: string;
  task?: string;
}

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
