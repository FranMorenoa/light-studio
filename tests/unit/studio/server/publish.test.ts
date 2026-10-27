/**
 * POST /api/publish + GET /api/publish-record（studio-http.md §3）。
 *
 * 覆盖任务书 S2 的验收映射：
 * 1. 成功发布：202 + taskId → task.done ok:true（artifacts = 正式目录），
 *    **不发** `preview.ready`（发布不动 `.preview/`），`publish-record.json` 落盘；
 * 2. 无记录：没发布过 → precondition / not-found；
 * 3. 锁冲突：预置他人 `.lock` → task.done ok:false 带 errorKind: locked；
 * 4. 阻塞结论：发布级检查抓到 `media.sha256_mismatch` → task.done ok:false
 *    带 errorKind: diagnostics，且不写产物；
 * 5. 并发最多 1：第二个发布请求给 precondition / publish-in-progress。
 */

import { existsSync } from 'node:fs';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, SseReader, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('publish-api');
  server = started.server;
  root = started.root;
  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

interface Envelope {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string };
  readonly value?: { readonly taskId?: string; readonly [key: string]: unknown };
}

interface PublishRecordBody {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string };
  readonly value?: {
    readonly publishId: string;
    readonly buildId: string;
    readonly publishedAt: string;
    readonly previousPublishId: string | null;
    readonly manifestDigest: string;
    readonly locale: string;
  };
}

async function publishAndWait(sse: SseReader): Promise<{
  readonly status: number;
  readonly envelope: Envelope;
  readonly done: Record<string, unknown>;
}> {
  const response = await api(server, 'POST', '/api/publish', { body: {} });
  const envelope = response.json() as Envelope;
  if (!envelope.ok) {
    return { status: response.status, envelope, done: {} };
  }
  const taskId = envelope.value?.taskId ?? '';
  const done = await sse.next((event) => event.type === 'task.done' && event['taskId'] === taskId);
  return { status: response.status, envelope, done };
}

describe('POST /api/publish 成功 → task.done → publish-record', () => {
  it('202 起 task，正式目录落地，preview.ready 不发，记录可读', async () => {
    const sse = await SseReader.open(server.url, server.token);
    try {
      // body 省略的变体也在本用例覆盖（contract 行「body 可省略」）。
      const bare = await fetch(`${server.url}/api/publish`, {
        method: 'POST',
        headers: { 'x-psb-token': server.token, 'content-type': 'application/json' },
      });
      expect(bare.status).toBe(202);
      const taskId = ((await bare.json()) as Envelope).value?.taskId ?? '';
      const done = await sse.next(
        (event) => event.type === 'task.done' && event['taskId'] === taskId,
      );
      expect(done['ok']).toBe(true);
      const artifacts = done['artifacts'] as string[];
      expect(artifacts).toContain('dist/zh-CN');
      expect(artifacts).toContain('dist/en');
      // 发布不更新 .preview/：结束帧绝不发 preview.ready（ studio-http.md §3 /api/publish 行）。
      expect(sse.events().some((event) => event.type === 'preview.ready')).toBe(false);

      // 正式产物与记录真的在盘上；预览目录没有被创建。
      expect(existsSync(join(root, 'dist', 'zh-CN', 'index.html'))).toBe(true);
      expect(existsSync(join(root, 'dist', 'zh-CN', 'publish-record.json'))).toBe(true);
      expect(existsSync(join(root, 'dist', '.preview'))).toBe(false);
    } finally {
      await sse.close();
    }

    const record = await api(server, 'GET', '/api/publish-record');
    expect(record.status).toBe(200);
    const body = record.json() as PublishRecordBody;
    expect(body.ok).toBe(true);
    expect(Object.keys(body.value ?? {}).sort()).toEqual([
      'blocking',
      'buildId',
      'excluded',
      'locale',
      'manifestDigest',
      'previousPublishId',
      'publishId',
      'publishedAt',
    ]);
    expect(body.value?.locale).toBe('zh-CN');
    expect(body.value?.previousPublishId).toBeNull();
  });

  it('第二次发布推进 previousPublishId（§10 回滚指针经 API 可见）', async () => {
    const sse = await SseReader.open(server.url, server.token);
    try {
      const first = (await api(server, 'GET', '/api/publish-record')).json() as PublishRecordBody;
      const result = await publishAndWait(sse);
      expect(result.status).toBe(202);
      expect(result.done['ok']).toBe(true);
      const second = (await api(server, 'GET', '/api/publish-record')).json() as PublishRecordBody;
      expect(second.value?.publishId).not.toBe(first.value?.publishId);
      expect(second.value?.previousPublishId).toBe(first.value?.publishId);
    } finally {
      await sse.close();
    }
  });

  it('并发最多 1：同时打两发，恰一个 202、另一个 precondition / publish-in-progress', async () => {
    const sse = await SseReader.open(server.url, server.token);
    try {
      const headers = { 'x-psb-token': server.token, 'content-type': 'application/json' };
      // 同一 tick 发出：两发都会在首个任务完成（数百毫秒）前到达。
      const [a, b] = await Promise.all([
        fetch(`${server.url}/api/publish`, { method: 'POST', headers }),
        fetch(`${server.url}/api/publish`, { method: 'POST', headers }),
      ]);
      const statuses = [a.status, b.status].sort();
      expect(statuses).toEqual([200, 202]);
      const rejected =
        a.status === 200 ? ((await a.json()) as Envelope) : ((await b.json()) as Envelope);
      expect(rejected.ok).toBe(false);
      expect(rejected.errorKind).toBe('precondition');
      expect(rejected.precondition?.reason).toBe('publish-in-progress');

      // 等被接受的那次发布跑完再收尾：后续用例要求执行槽是空闲的。
      const acceptedTaskId =
        a.status === 202
          ? ((await a.json()) as Envelope).value?.taskId
          : ((await b.json()) as Envelope).value?.taskId;
      const done = await sse.next(
        (event) => event.type === 'task.done' && event['taskId'] === acceptedTaskId,
      );
      expect(done['ok']).toBe(true);
    } finally {
      await sse.close();
    }
  });
});

describe('GET /api/publish-record 失败映射', () => {
  it('没发布过 → precondition / not-found', async () => {
    const fresh = await startServerOnTypical('publish-record-empty');
    try {
      const opened = await api(fresh.server, 'POST', '/api/open', {
        body: { root: fresh.root },
      });
      expect((opened.json() as { ok: boolean }).ok).toBe(true);
      const response = await api(fresh.server, 'GET', '/api/publish-record');
      expect(response.status).toBe(200);
      const body = response.json() as PublishRecordBody;
      expect(body.ok).toBe(false);
      expect(body.errorKind).toBe('precondition');
      expect(body.precondition?.reason).toBe('not-found');
    } finally {
      await stopServer(fresh.server, fresh.root);
    }
  });
});

describe('POST /api/publish 失败映射', () => {
  it('预置他人 .lock → task.done ok:false 带 errorKind: locked', async () => {
    const lockFile = join(root, '.lock');
    await writeFile(
      lockFile,
      JSON.stringify({
        pid: 999_999,
        host: 'OTHER-HOST',
        startedAt: '2026-10-17T00:00:00.000Z',
        appVersion: '0.0.0-other',
        mode: 'process',
      }),
      'utf8',
    );
    const sse = await SseReader.open(server.url, server.token);
    try {
      const response = await api(server, 'POST', '/api/publish', { body: {} });
      expect(response.status).toBe(202);
      const taskId = (response.json() as Envelope).value?.taskId ?? '';
      const done = await sse.next(
        (event) => event.type === 'task.done' && event['taskId'] === taskId,
      );
      expect(done['ok']).toBe(false);
      expect(done['errorKind']).toBe('locked');
    } finally {
      await sse.close();
      await rm(lockFile, { force: true });
    }
  });

  it('原图字节被改（快路径抓不到）→ task.done ok:false 带 errorKind: diagnostics，不写产物', async () => {
    const originals = join(root, 'assets', 'originals');
    const victim = readdirSync(originals)[0];
    expect(victim).toBeDefined();
    const path = join(originals, victim ?? '');
    const bytes = readFileSync(path);
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
    writeFileSync(path, bytes);

    const sse = await SseReader.open(server.url, server.token);
    try {
      const response = await api(server, 'POST', '/api/publish', { body: {} });
      expect(response.status).toBe(202);
      const taskId = (response.json() as Envelope).value?.taskId ?? '';
      const done = await sse.next(
        (event) => event.type === 'task.done' && event['taskId'] === taskId,
      );
      expect(done['ok']).toBe(false);
      expect(done['errorKind']).toBe('diagnostics');
    } finally {
      await sse.close();
    }

    // 记录仍是上一次成功发布的（本次没写任何正式产物）。
    const record = (await api(server, 'GET', '/api/publish-record')).json() as PublishRecordBody;
    expect(record.ok).toBe(true);
  });

  it('带参数的 body → usage（本路由不接受任何参数，不留假开关）', async () => {
    const response = await api(server, 'POST', '/api/publish', {
      body: { allowPartial: true },
    });
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(false);
    expect(body.errorKind).toBe('usage');
  });
});

describe('GET /api/publish-record 的 origin（ADR-0054 §3-4）', () => {
  it('旧记录（ADR-0052 时期，无 origin 字段）→ 投影按唯一推断补齐：code 空 ⇒ user、非空 ⇒ rule', async () => {
    // 一份本 ADR 之前写出的记录：升级条目 + 用户排除条目都没有 origin。
    const oldRecord = {
      publishId: '01JD8Q2W3X4Y5Z6A7B8C9DPOLD',
      buildId: '01JD8Q2W3X4Y5Z6A7B8C9DBOLD',
      publishedAt: '2026-10-26T00:00:00.000Z',
      previousPublishId: null,
      manifestDigest: 'ab'.repeat(32),
      blocking: [
        {
          code: 'work.series_single_member',
          pageId: '01JD8Q2W3X4Y5Z6A7B8C9DW005',
          target: 'work',
          decision: 'exclude',
        },
        {
          code: '',
          pageId: '01JD8Q2W3X4Y5Z6A7B8C9DW002',
          target: 'work',
          decision: 'exclude',
        },
      ],
      excluded: [
        { kind: 'work', id: '01JD8Q2W3X4Y5Z6A7B8C9DW005', code: 'work.series_single_member' },
        { kind: 'work', id: '01JD8Q2W3X4Y5Z6A7B8C9DW002', code: '' },
      ],
    };
    writeFileSync(join(root, 'dist', 'zh-CN', 'publish-record.json'), JSON.stringify(oldRecord));

    const response = await api(server, 'GET', '/api/publish-record');
    expect(response.status).toBe(200);
    const body = response.json() as {
      ok: boolean;
      value?: {
        blocking: { code: string; origin: string }[];
        excluded: { id: string; origin?: string }[];
      };
    };
    expect(body.ok).toBe(true);
    expect(body.value?.blocking).toEqual([
      {
        ...oldRecord.blocking[0],
        origin: 'rule',
      },
      {
        ...oldRecord.blocking[1],
        origin: 'user',
      },
    ]);
    // excluded[] 不加 origin（ADR-0054 §2.2-3：事实清单不是决策留档）。
    for (const entry of body.value?.excluded ?? []) {
      expect('origin' in entry).toBe(false);
    }
  });

  it('新记录（origin 词表内）→ 原样透传，推断不覆盖', async () => {
    const newRecord = {
      publishId: '01JD8Q2W3X4Y5Z6A7B8C9DPNEW',
      buildId: '01JD8Q2W3X4Y5Z6A7B8C9DBNEW',
      publishedAt: '2026-10-27T00:00:00.000Z',
      previousPublishId: '01JD8Q2W3X4Y5Z6A7B8C9DPOLD',
      manifestDigest: 'cd'.repeat(32),
      blocking: [
        {
          code: '',
          pageId: '01JD8Q2W3X4Y5Z6A7B8C9DW003',
          target: 'work',
          decision: 'exclude',
          origin: 'user',
        },
      ],
      excluded: [{ kind: 'work', id: '01JD8Q2W3X4Y5Z6A7B8C9DW003', code: '' }],
    };
    writeFileSync(join(root, 'dist', 'zh-CN', 'publish-record.json'), JSON.stringify(newRecord));

    const response = await api(server, 'GET', '/api/publish-record');
    expect(response.status).toBe(200);
    const body = response.json() as { ok: boolean; value?: { blocking: unknown[] } };
    expect(body.ok).toBe(true);
    expect(body.value?.blocking).toEqual(newRecord.blocking);
  });
});
