/**
 * POST /api/check-export（ADR-0090）的 endpoint 级验收：
 * 复用的正式产物判定与 CLI 同源，界面能拿到「哪份产物、哪些页面、哪些目标」。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PSB_VERSION } from '../../../../packages/skill-cli/src/deps.js';
import { writeFormalDist, V2_LOCALE } from '../../skill-cli/helpers.js';
import { api, startServerOnV2Site, stopServer, type StudioServer } from './helpers.js';

let server: StudioServer;
let root: string;

interface Envelope {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg: string };
  readonly value?: {
    readonly status: string;
    readonly dist: string;
    readonly artifacts: readonly {
      readonly locale: string;
      readonly dir: string;
      readonly buildId: string | null;
      readonly pages: readonly string[];
    }[];
    readonly counts: { readonly pages: number; readonly problems: number };
  };
}

beforeAll(async () => {
  const started = await startServerOnV2Site('check-export-api');
  server = started.server;
  root = started.root;
  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) await stopServer(server, root);
});

describe('POST /api/check-export', () => {
  it('无正式产物 → precondition / dist-missing', async () => {
    const response = await api(server, 'POST', '/api/check-export', { body: {} });
    const body = response.json() as Envelope;
    expect(body.ok).toBe(false);
    expect(body.precondition).toEqual({ reason: 'dist-missing', path: 'dist' });
  });

  it('带参数 → usage（与 /api/export 同款纪律）', async () => {
    const response = await api(server, 'POST', '/api/check-export', {
      body: { locale: 'zh-CN' },
    });
    expect((response.json() as Envelope).usage?.arg).toBe('body');
  });

  it('正式产物在场 → 成功报告产物目录、buildId 与页面清单', async () => {
    await writeFormalDist(root, PSB_VERSION);
    const response = await api(server, 'POST', '/api/check-export', { body: {} });
    const body = response.json() as Envelope;
    expect(body.ok).toBe(true);
    expect(body.value?.dist).toBe('dist');
    expect(body.value?.artifacts[0]?.dir).toBe(`dist/${V2_LOCALE}`);
    expect(body.value?.artifacts[0]?.buildId).toBe('01JD8Q2W3X4Y5Z6A7B8C9DEXP0');
    expect(body.value?.artifacts[0]?.pages.length).toBeGreaterThan(0);
    expect(body.value?.counts.pages).toBeGreaterThan(0);
  });
});
