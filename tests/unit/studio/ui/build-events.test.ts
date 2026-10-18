/**
 * U-：构建状态机（apps/studio/src/ui/data/build-events.ts）。
 * 事件形状对齐 studio-http.md §4；状态只由三个事件推进，不掺定时器。
 */
import { describe, expect, it } from 'vitest';

import {
  canStartBuild,
  initialBuildView,
  reduceBuildEvent,
} from '../../../../apps/studio/src/ui/data/build-events.js';
import type { BuildViewState } from '../../../../apps/studio/src/ui/data/build-events.js';

function feed(
  state: BuildViewState,
  events: readonly Parameters<typeof reduceBuildEvent>[1][],
): BuildViewState {
  return events.reduce(reduceBuildEvent, state);
}

describe('build-events 状态机', () => {
  it('三帧进度依次进入 running，帧里带 done/total', () => {
    const running = feed(initialBuildView, [
      { type: 'task.progress', taskId: 't1', phase: 'queued', done: 0, total: 3 },
      { type: 'task.progress', taskId: 't1', phase: 'precheck', done: 0, total: 3 },
      { type: 'task.progress', taskId: 't1', phase: 'write', done: 3, total: 3 },
    ]);
    expect(running).toEqual({ status: 'running', phase: 'write', done: 3, total: 3 });
  });

  it('preview.ready 才落 done 与 buildId；task.done 成功只是过渡', () => {
    const afterDone = feed(initialBuildView, [
      { type: 'task.progress', taskId: 't1', phase: 'write', done: 3, total: 3 },
      { type: 'task.done', taskId: 't1', ok: true },
    ]);
    expect(afterDone.status).toBe('running');

    const ready = reduceBuildEvent(afterDone, {
      type: 'preview.ready',
      buildId: 'b-42',
      locales: ['zh-CN'],
    });
    expect(ready).toEqual({ status: 'done', buildId: 'b-42' });
  });

  it('task.done 失败进 failed 并保留 errorKind（缺省 internal）', () => {
    const failed = reduceBuildEvent(
      { status: 'running', phase: 'precheck', done: 0, total: 1 },
      { type: 'task.done', taskId: 't1', ok: false, errorKind: 'precondition' },
    );
    expect(failed).toEqual({ status: 'failed', errorKind: 'precondition' });

    const fallback = reduceBuildEvent(initialBuildView, {
      type: 'task.done',
      taskId: 't1',
      ok: false,
    });
    expect(fallback).toEqual({ status: 'failed', errorKind: 'internal' });
  });

  it('重复的旧事件不把已完成状态打回 running', () => {
    const done: BuildViewState = { status: 'done', buildId: 'b-1' };
    expect(reduceBuildEvent(done, { type: 'task.done', taskId: 't1', ok: true })).toEqual(done);
    expect(canStartBuild(done)).toBe(true);
    expect(canStartBuild({ status: 'running', phase: 'queued', done: 0, total: 1 })).toBe(false);
  });
});
