import { describe, expect, it, vi } from 'vitest';
import { LatestBuildQueue } from '../../../../apps/studio/src/ui/data/latest-build.js';

describe('latest real preview build queue', () => {
  it('runs the latest pending build after a failed in-flight task', async () => {
    let started = 0;
    const ready = vi.fn();
    const failed = vi.fn();
    const queue = new LatestBuildQueue({
      start: () => Promise.resolve({ ok: true, value: { taskId: 'task-' + ++started } }),
      running: vi.fn(),
      ready,
      failed,
    });
    queue.request();
    queue.request();
    await Promise.resolve();
    queue.event({ type: 'task.done', taskId: 'task-1', ok: false, errorKind: 'diagnostics' });
    await Promise.resolve();
    await Promise.resolve();
    expect(started).toBe(2);
    queue.event({ type: 'task.done', taskId: 'task-2', ok: true });
    queue.event({ type: 'preview.ready', buildId: 'latest', locales: [] });
    expect(ready).toHaveBeenCalledExactlyOnceWith('latest');
    expect(failed).not.toHaveBeenCalled();
  });
  it('does not start two builds when a request arrives while the pending build is scheduled', async () => {
    let starts = 0;
    const queue = new LatestBuildQueue({
      start: () => Promise.resolve({ ok: true, value: { taskId: 'task-' + ++starts } }),
      ready: vi.fn(),
      failed: vi.fn(),
      running: vi.fn(),
    });
    queue.request();
    queue.request();
    await Promise.resolve();
    queue.event({ type: 'task.done', taskId: 'task-1', ok: true });
    queue.event({ type: 'preview.ready', buildId: 'first', locales: [] });
    queue.request();
    await Promise.resolve();
    expect(starts).toBe(2);
  });
  it('keeps one in flight and one latest pending request and ignores old build IDs', async () => {
    const requests: Array<(taskId: string) => void> = [];
    const ready = vi.fn();
    const queue = new LatestBuildQueue({
      start: () =>
        new Promise((resolve) => {
          requests.push((taskId) => resolve({ ok: true, value: { taskId } }));
        }),
      ready,
      failed: vi.fn(),
      running: vi.fn(),
    });
    queue.request();
    queue.request();
    queue.request();
    expect(requests).toHaveLength(1);
    requests[0]?.('task-1');
    await Promise.resolve();
    queue.event({ type: 'task.done', taskId: 'task-1', ok: true });
    queue.event({ type: 'preview.ready', buildId: 'build-1', locales: ['zh-CN'] });
    await Promise.resolve();
    expect(requests).toHaveLength(2);
    expect(ready).not.toHaveBeenCalled();
    requests[1]?.('task-2');
    await Promise.resolve();
    queue.event({ type: 'preview.ready', buildId: 'build-1', locales: ['zh-CN'] });
    expect(ready).not.toHaveBeenCalled();
    queue.event({ type: 'task.done', taskId: 'task-2', ok: true });
    queue.event({ type: 'preview.ready', buildId: 'build-2', locales: ['zh-CN'] });
    expect(ready).toHaveBeenCalledExactlyOnceWith('build-2');
  });
  it('buffers events that arrive before the POST response and continues pending work after failure', async () => {
    let respond: ((value: { ok: true; value: { taskId: string } }) => void) | undefined;
    const ready = vi.fn();
    const failed = vi.fn();
    const queue = new LatestBuildQueue({
      start: () =>
        new Promise((resolve) => {
          respond = resolve;
        }),
      ready,
      failed,
      running: vi.fn(),
    });
    queue.request();
    queue.event({ type: 'task.done', taskId: 'fast', ok: true });
    queue.event({ type: 'preview.ready', buildId: 'fast-build', locales: [] });
    respond?.({ ok: true, value: { taskId: 'fast' } });
    await Promise.resolve();
    expect(ready).toHaveBeenCalledExactlyOnceWith('fast-build');
    queue.dispose();
    queue.request();
    expect(failed).not.toHaveBeenCalled();
  });
});
