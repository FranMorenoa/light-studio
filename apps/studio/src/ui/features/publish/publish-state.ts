/**
 * 发布面板的纯状态机（studio-http.md §3 /api/publish 行、§4 事件形状同 build）。
 *
 * 抽成纯函数与 `data/build-events.ts` 同一个理由：界面只把事件与接口结果喂进来，
 * 不自己拼「进行到哪了」。发布事件按 taskId 过滤——预览页的构建与本面板的发布
 * 共用同一条 `/api/events`，互不认领对方的任务。
 */

import type { CheckPayload, PublishRecordPayload } from '../../data/types.js';
import { interpolate, messages } from '../../app/messages.js';

/** 发布任务的阶段；与 build 共用同一套三帧（queued / precheck / write），不另造形状。 */
export type PublishPhase = 'queued' | 'precheck' | 'write';

/** 本面板关心的 SSE 事件（形状 = build-events 的投影，字段按 §4 原样）。 */
export interface PublishTaskEvent {
  readonly type: 'task.progress' | 'task.done';
  readonly taskId: string;
  readonly phase?: string;
  readonly done?: number;
  readonly total?: number;
  readonly ok?: boolean;
  readonly errorKind?: string;
}

/** 发布动作的状态；`done` 只表示任务完成，记录内容由 `RecordState` 单独展示。 */
export type PublishActionState =
  | Readonly<{ status: 'idle' }>
  | Readonly<{ status: 'running'; phase: PublishPhase; done: number; total: number }>
  | Readonly<{ status: 'done' }>
  | Readonly<{
      status: 'failed';
      errorKind: string;
      /** POST 期失败时信封带的 precondition 原因。 */ reason?: string;
    }>;

export const initialPublishAction: PublishActionState = { status: 'idle' };

/** 只认领 `taskId` 的发布任务；其它任务（预览构建）原样穿过。 */
export function reducePublishEvent(
  state: PublishActionState,
  taskId: string,
  event: PublishTaskEvent,
): PublishActionState {
  if (event.taskId !== taskId) {
    return state;
  }
  if (event.type === 'task.progress') {
    return {
      status: 'running',
      phase: (event.phase ?? 'queued') as PublishPhase,
      done: event.done ?? 0,
      total: event.total ?? 0,
    };
  }
  if (event.ok === true) {
    return { status: 'done' };
  }
  return { status: 'failed', errorKind: event.errorKind ?? 'internal' };
}

/** 「发布」按钮什么时候可点：进行中不可重复点；失败/完成后允许重试。 */
export function canStartPublish(state: PublishActionState): boolean {
  return state.status !== 'running';
}

/** 发布前状态里的阻塞项：code + 目标（kind:id），不拼句子。 */
export interface BlockingItem {
  readonly code: string;
  readonly target: string;
}

/** 发布级检查（CHK-06 全量哈希 + 关系级）的摘要状态。 */
export type PrecheckState =
  | Readonly<{ status: 'idle' }>
  | Readonly<{ status: 'loading' }>
  | Readonly<{
      status: 'ready';
      readonly errors: number;
      readonly warnings: number;
      readonly blocking: readonly BlockingItem[];
    }>
  | Readonly<{ status: 'failed'; errorKind: string }>;

export const initialPrecheck: PrecheckState = { status: 'idle' };

/** `/api/check` 的载荷 → 面板摘要：只数 error/warning、列阻塞项（severity=error）。 */
export function precheckFromPayload(payload: CheckPayload): PrecheckState {
  const diagnostics = payload.report.diagnostics ?? [];
  let errors = 0;
  let warnings = 0;
  const blocking: BlockingItem[] = [];
  for (const item of diagnostics) {
    if (item.severity === 'error') {
      errors += 1;
      blocking.push({ code: item.code, target: `${item.target.kind}:${item.target.id}` });
    } else if (item.severity === 'warning') {
      warnings += 1;
    }
  }
  return { status: 'ready', errors, warnings, blocking };
}

/** 最近一次发布记录的读取状态；`missing` 是「还没发布过」（常态，不是错误）。 */
export type RecordState =
  | Readonly<{ status: 'idle' }>
  | Readonly<{ status: 'loading' }>
  | Readonly<{ status: 'ready'; record: PublishRecordPayload }>
  | Readonly<{ status: 'missing' }>
  | Readonly<{ status: 'failed'; errorKind: string }>;

export const initialRecord: RecordState = { status: 'idle' };

/** `/api/publish-record` 的结果 → 记录状态：not-found 归 missing，其余 errorKind 归 failed。 */
export function recordFromResult(result: {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly precondition?: Readonly<{ reason: string }>;
  readonly value?: PublishRecordPayload;
}): RecordState {
  if (result.ok) {
    return { status: 'ready', record: result.value ?? ({} as PublishRecordPayload) };
  }
  if (result.errorKind === 'precondition' && result.precondition?.reason === 'not-found') {
    return { status: 'missing' };
  }
  return { status: 'failed', errorKind: result.errorKind ?? 'internal' };
}

/**
 * 失败文案的查表键：`kind` 或 `kind:reason`（precondition 按 reason 分流——
 * 清单不一致是最常见的发布失败，给可操作的提示而不是一句「前置条件不满足」）。
 */
export function failureText(errorKind: string, reason?: string): string {
  const failures = messages.publish.failures as Readonly<Record<string, string>>;
  if (errorKind === 'precondition' && reason !== undefined) {
    const keyed = failures[`precondition:${reason}`];
    if (keyed !== undefined) {
      return keyed;
    }
  }
  return failures[errorKind] ?? interpolate(messages.publish.failuresFallback, { kind: errorKind });
}
