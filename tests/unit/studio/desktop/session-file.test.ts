/**
 * 桌面壳的会话文件解析与轮询（ADR-0028 D-152 的单测面；壳的 Electron 进程不在
 * `pnpm check` 里，这里只测纯逻辑）。位置在 `tests/unit/studio/desktop/`：
 * vitest 收 `tests/**`，按任务书允许改动的范围放在 studio 之下。
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseSessionFile, waitForSession } from '../../../../apps/desktop/src/services.js';

const VALID = JSON.stringify({
  token: 'abc',
  pid: 42,
  startedAt: '2026-10-19T00:00:00Z',
  port: 4321,
});

describe('parseSessionFile（session.json 形状 + 陈旧 pid 判定）', () => {
  it('形状齐全且 pid 相符 → 返回会话', () => {
    expect(parseSessionFile(VALID, 42)).toEqual({ token: 'abc', port: 4321 });
  });

  it('pid 不符 = 上一轮的陈旧文件 → null（继续轮询）', () => {
    expect(parseSessionFile(VALID, 43)).toBeNull();
  });

  it('坏 JSON / 非对象 / 字段缺失 → null', () => {
    expect(parseSessionFile('not json', 42)).toBeNull();
    expect(parseSessionFile('"string"', 42)).toBeNull();
    expect(parseSessionFile('{"token":"t","port":1}', 42)).toBeNull();
    expect(parseSessionFile('{"pid":42,"port":1}', 42)).toBeNull();
    expect(parseSessionFile('{"pid":42,"token":"t"}', 42)).toBeNull();
    expect(parseSessionFile('{"pid":42,"token":"t","port":1.5}', 42)).toBeNull();
  });
});

describe('waitForSession（轮询到属于本次子进程的会话为止）', () => {
  let dir = '';
  let file = '';

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'psb-desktop-session-'));
    file = join(dir, 'session.json');
  });

  afterAll(async () => {
    if (dir.length > 0) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('文件已是本次 pid → 立刻返回', async () => {
    await writeFile(file, VALID, 'utf8');
    const session = await waitForSession(file, 42, 1000);
    expect(session).toEqual({ token: 'abc', port: 4321 });
  });

  it('陈旧文件（别的 pid）→ 轮询到被覆写为止', async () => {
    const stale = JSON.stringify({ token: 'old', pid: 999, startedAt: 'x', port: 1 });
    await writeFile(file, stale, 'utf8');
    setTimeout(() => {
      void writeFile(file, VALID, 'utf8');
    }, 400);
    const session = await waitForSession(file, 42, 3000);
    expect(session).toEqual({ token: 'abc', port: 4321 });
  }, 10_000);

  it('一直不是本次 pid → 超时抛错', async () => {
    const stale = JSON.stringify({ token: 'old', pid: 999, startedAt: 'x', port: 1 });
    await writeFile(file, stale, 'utf8');
    await expect(waitForSession(file, 7, 400)).rejects.toThrow('超时');
  });

  it('文件不存在 → 超时抛错', async () => {
    await expect(waitForSession(join(dir, 'missing.json'), 7, 400)).rejects.toThrow('超时');
  });
});
