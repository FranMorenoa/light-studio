/**
 * 界面端口竞态的重试编排（D-152）：startUiWithRetry 用假件注入——失败一次后
 * 成功要杀掉起了一半的进程并换端口重试；连败三次要抛错。
 */
import { describe, expect, it } from 'vitest';

import { startUiWithRetry } from '../../../../apps/desktop/src/services.js';
import type { ChildProcess } from 'node:child_process';

function fakeChild(pid: number): ChildProcess {
  return { pid } as unknown as ChildProcess;
}

describe('startUiWithRetry（端口选择重试）', () => {
  it('第一次就绪 → 直接返回，不杀进程', async () => {
    const killed: number[] = [];
    const started: number[] = [];
    const result = await startUiWithRetry('E:\\proj', {
      pickPort: () => Promise.resolve(5001),
      start: (_root, port) => {
        started.push(port);
        return fakeChild(100 + port);
      },
      wait: () => Promise.resolve(),
      kill: (pid) => {
        killed.push(pid);
      },
    });
    expect(result.port).toBe(5001);
    expect(result.child.pid).toBe(5101);
    expect(started).toEqual([5001]);
    expect(killed).toEqual([]);
  });

  it('失败一次 → 杀掉半成品并重选端口，第二次成功', async () => {
    const killed: number[] = [];
    const startedPorts: number[] = [];
    let attempt = 0;
    const result = await startUiWithRetry('E:\\proj', {
      pickPort: () => Promise.resolve(6000 + attempt),
      start: (_root, port) => {
        attempt += 1;
        startedPorts.push(port);
        return fakeChild(200 + port);
      },
      wait: (port) => (port === 6000 ? Promise.reject(new Error('端口被抢')) : Promise.resolve()),
      kill: (pid) => {
        killed.push(pid);
      },
    });
    expect(result.port).toBe(6001);
    expect(startedPorts).toEqual([6000, 6001]);
    expect(killed).toEqual([6200]);
  });

  it('连败三次 → 抛最后一次的错误，每次都清理', async () => {
    const killed: number[] = [];
    const ports = [1, 2, 3];
    await expect(
      startUiWithRetry('E:\\proj', {
        pickPort: () => Promise.resolve(ports.shift() ?? 0),
        start: (_root, port) => fakeChild(300 + port),
        wait: () => Promise.reject(new Error('Vite strictPort 退出')),
        kill: (pid) => {
          killed.push(pid);
        },
      }),
    ).rejects.toThrow('Vite strictPort 退出');
    expect(killed).toEqual([301, 302, 303]);
  });
});
