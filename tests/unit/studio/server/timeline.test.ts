/**
 * GET /api/timeline（只读时间线）。
 *
 * mock `@psb/git-service`（只换 `gitLog` 与三个写命令为空 spy，其余原样）：
 * - 上限恒为 30：服务层只以 `{ limit: 30 }` 调 `gitLog`，query 参数改变不了行为；
 * - 只读语义：请求前后项目目录逐字节一致，gitAdd / gitCommit / gitInit 一个没被调；
 * - 鉴权与方法门：无 token / 错 token 401，POST 404，未打开项目 precondition；
 * - git 抛错按 env 落信封（HTTP 200），空仓为空数组。
 */

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// 用相对源路径而不是 `@psb/git-service`：tests/ 下面没有包依赖可解析（根 node_modules
// 没有 @psb 命名空间）；这条相对路径与 state.ts 里 `@psb/git-service`（@psb/source
// 条件 → src/index.ts）解析到**同一个绝对模块**，mock 对两边同时生效。
vi.mock('../../../../packages/git-service/src/index.js', async (importOriginal) => {
  // eslint 禁 import() 类型注解，actual 按宽记录类型收；具体函数类型由下方
  // import + vi.mocked 咬住，工厂返回值不做形状校验也不影响断言。
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    gitLog: vi.fn(),
    // 写命令换成空 spy：时间线路由若真的写了 Git，这里当场露馅。
    gitAdd: vi.fn(),
    gitCommit: vi.fn(),
    gitInit: vi.fn(),
  };
});

import { gitAdd, gitCommit, gitInit, gitLog } from '../../../../packages/git-service/src/index.js';
import type { CommitEntry } from '../../../../packages/git-service/src/index.js';

import { api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const gitLogMock = vi.mocked(gitLog);

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('timeline');
  server = started.server;
  root = started.root;
  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect(opened.status).toBe(200);
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

beforeEach(() => {
  gitLogMock.mockReset();
});

/** 第 i 号新提交（id 新→旧），字段形状照 git-service 的 CommitEntry。 */
function makeCommit(index: number): CommitEntry {
  return {
    id: String(index).padStart(40, 'f'),
    summary: `提交 ${String(index)}`,
    author: '林晚',
    date: `2026-10-18T00:${String(index % 60).padStart(2, '0')}:00+08:00`,
  };
}

/** 项目目录快照：相对路径 → 字节，断言「请求前后一个字节没变」。 */
async function snapshotTree(root: string): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        files.set(full.slice(root.length + 1), await readFile(full));
      }
    }
  }
  await walk(root);
  return files;
}

interface TimelineEnvelope {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string };
  readonly value?: { readonly commits: readonly CommitEntry[] };
}

describe('GET /api/timeline（已打开项目）', () => {
  it('固定以 limit:30 调 gitLog，30 条原样透传（新→旧不重排）', async () => {
    gitLogMock.mockResolvedValue({
      ok: true,
      value: Array.from({ length: 30 }, (_, i) => makeCommit(29 - i)),
    });

    const response = await api(server, 'GET', '/api/timeline');
    expect(response.status).toBe(200);

    expect(gitLogMock).toHaveBeenCalledTimes(1);
    const callRoot = gitLogMock.mock.calls[0]?.[0] ?? '';
    expect(callRoot.toLowerCase()).toBe(root.toLowerCase());
    expect(gitLogMock.mock.calls[0]?.[1]).toEqual({ limit: 30 });

    const envelope = response.json() as TimelineEnvelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.commits).toHaveLength(30);
    expect(envelope.value?.commits[0]).toEqual(makeCommit(29));
    expect(envelope.value?.commits[29]).toEqual(makeCommit(0));
  });

  it('上限写死：query 参数改变不了调用与响应', async () => {
    gitLogMock.mockResolvedValue({ ok: true, value: [makeCommit(0)] });

    const response = await api(server, 'GET', '/api/timeline?limit=999&all=1&page=2');
    expect(response.status).toBe(200);

    expect(gitLogMock).toHaveBeenCalledTimes(1);
    expect(gitLogMock.mock.calls[0]?.[1]).toEqual({ limit: 30 });
    expect((response.json() as TimelineEnvelope).value?.commits).toHaveLength(1);
  });

  it('空仓（gitLog 返回 []）→ ok:true，commits 为空数组', async () => {
    gitLogMock.mockResolvedValue({ ok: true, value: [] });

    const response = await api(server, 'GET', '/api/timeline');
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, value: { commits: [] } });
  });

  it('git 不可用（gitLog 抛错）→ 200 { errorKind: env }，不炸服务', async () => {
    gitLogMock.mockRejectedValue(new Error('git: command not found'));

    const response = await api(server, 'GET', '/api/timeline');
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({ ok: false, errorKind: 'env' });
  });

  it('只读语义：请求前后项目目录逐字节一致，写命令一个没被调', async () => {
    gitLogMock.mockResolvedValue({
      ok: true,
      value: Array.from({ length: 30 }, (_, i) => makeCommit(i)),
    });

    const before = await snapshotTree(root);
    const response = await api(server, 'GET', '/api/timeline');
    expect(response.status).toBe(200);
    const after = await snapshotTree(root);

    expect(after).toEqual(before);
    expect(gitAdd).not.toHaveBeenCalled();
    expect(gitCommit).not.toHaveBeenCalled();
    expect(gitInit).not.toHaveBeenCalled();
  });
});

describe('GET /api/timeline（鉴权与方法门）', () => {
  it('不带 token → 401 { precondition: token }，且不触 gitLog', async () => {
    const response = await api(server, 'GET', '/api/timeline', { token: null });
    expect(response.status).toBe(401);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      reason: 'token',
    });
    expect(gitLogMock).not.toHaveBeenCalled();
  });

  it('token 不对 → 401，且不触 gitLog', async () => {
    const response = await api(server, 'GET', '/api/timeline', { token: 'wrong-token' });
    expect(response.status).toBe(401);
    expect(gitLogMock).not.toHaveBeenCalled();
  });

  it('POST /api/timeline → 404（只读路由，方法不对即路由未命中）', async () => {
    const response = await api(server, 'POST', '/api/timeline', { body: {} });
    expect(response.status).toBe(404);
    expect(gitLogMock).not.toHaveBeenCalled();
  });
});

describe('GET /api/timeline（未打开项目）', () => {
  it('没 open 过 → 200 { precondition: not-a-project }，不触 gitLog', async () => {
    const fresh = await startServerOnTypical('timeline-unopened');
    try {
      gitLogMock.mockResolvedValue({ ok: true, value: [makeCommit(0)] });
      const response = await api(fresh.server, 'GET', '/api/timeline');
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-a-project' },
      });
      expect(gitLogMock).not.toHaveBeenCalled();
    } finally {
      await stopServer(fresh.server, fresh.root);
    }
  });
});
