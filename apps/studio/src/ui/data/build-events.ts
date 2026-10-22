/**
 * 构建状态机（studio-http.md §4 的 `task.progress` / `task.done` / `preview.ready`）。
 *
 * 抽成纯函数是为了可测：界面只把事件喂进来，不自己拼「进行到哪了」。三帧阶段的
 * 语义见 ADR-0021 D-110——只报排队 / 前置检查 / 写完，不编造逐语言进度。
 */

export type BuildPhase = 'queued' | 'precheck' | 'write';

export interface TaskProgressEvent {
  readonly type: 'task.progress';
  readonly taskId: string;
  readonly phase: BuildPhase;
  readonly done: number;
  readonly total: number;
}

export interface TaskDoneEvent {
  readonly type: 'task.done';
  readonly taskId: string;
  readonly ok: boolean;
  readonly errorKind?: string;
}

export interface PreviewReadyEvent {
  readonly type: 'preview.ready';
  readonly buildId: string;
  readonly locales: readonly string[];
}

export type BuildEvent = TaskProgressEvent | TaskDoneEvent | PreviewReadyEvent;

/** 预览页要展示的构建状态；`done` 才允许把 iframe 当「新产物」刷新。 */
export type BuildViewState =
  | Readonly<{ status: 'idle' }>
  | Readonly<{ status: 'running'; phase: BuildPhase; done: number; total: number }>
  | Readonly<{ status: 'done'; buildId: string | null }>
  | Readonly<{ status: 'failed'; errorKind: string }>;

export const initialBuildView: BuildViewState = { status: 'idle' };

/**
 * 事件 → 状态。`task.done` 成功但还没收到 `preview.ready` 时停在 running，
 * 由 `preview.ready` 落 buildId——两个事件之间 iframe 不该提前换成半成品。
 */
export function reduceBuildEvent(state: BuildViewState, event: BuildEvent): BuildViewState {
  switch (event.type) {
    case 'task.progress':
      return { status: 'running', phase: event.phase, done: event.done, total: event.total };
    case 'task.done':
      if (!event.ok) {
        return { status: 'failed', errorKind: event.errorKind ?? 'internal' };
      }
      // 成功但等 preview.ready；若上一态已经是 done（重复完成事件），不动。
      return state.status === 'done'
        ? state
        : { status: 'running', phase: 'write', done: 1, total: 1 };
    case 'preview.ready':
      return { status: 'done', buildId: event.buildId };
  }
}

/**
 * 事件是否属于本次构建：发布任务也走 `task.progress` / `task.done`，不按 taskId
 * 认领会把发布进度画进预览工具条。`preview.ready` 不带 taskId，只由构建产生。
 */
export function isEventForBuildTask(event: BuildEvent, taskId: string | null): boolean {
  if (event.type === 'preview.ready') {
    return true;
  }
  return taskId !== null && event.taskId === taskId;
}

/** 「构建预览」按钮在什么时候可点：只有空闲/失败/已完成时；进行中与提交中不可重复点。 */
export function canStartBuild(state: BuildViewState): boolean {
  return state.status !== 'running';
}
