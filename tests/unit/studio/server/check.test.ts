/**
 * POST /api/check（studio-http.md §3：值形状同 CLI 信封的 `value`）。
 *
 * 两条关键判定：
 * 1. 检查跑完了就有 report + conclusions——**有阻塞结论也是 200 ok:true**（那是
 *    检查的结果，界面要照常渲染；HTTP 层失败只留给「检查没跑成」的情形）；
 * 2. check 不写盘、不取锁（skill-commands.md §4.2 / §5.2）：发布级在 dist 缺失时
 *    结论是 `stale` + `artifactPresent: false`，但 project.json 字节不动。
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, readBytes, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';
import { join } from 'node:path';

interface ConclusionLike {
  readonly ruleId: string;
  readonly level: string;
  readonly verdict: string;
  readonly diagnostics: Array<{ code: string; severity: string }>;
}

interface CheckEnvelope {
  readonly ok: boolean;
  readonly value?: {
    readonly report: {
      readonly level: readonly string[];
      readonly diagnostics: ReadonlyArray<{ readonly code: string; readonly severity: string }>;
      readonly counts: Record<string, number>;
      readonly artifactPresent: boolean;
      readonly readOnly: boolean;
    };
    readonly conclusions: readonly ConclusionLike[];
  };
}

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('check-routes');
  server = started.server;
  root = started.root;
  const opened = await api(started.server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined) {
    await stopServer(server, root);
  }
});

describe('POST /api/check level=save', () => {
  it('typical 夹具全绿：结论齐全、verdict 全 pass、诊断零错误', async () => {
    const projectBytes = await readBytes(join(root, 'project.json'));
    const response = await api(server, 'POST', '/api/check', { body: { level: 'save' } });
    expect(response.status).toBe(200);

    const envelope = response.json() as CheckEnvelope;
    expect(envelope.ok).toBe(true);
    const value = envelope.value;
    expect(value).toBeDefined();
    expect(value?.report.level).toEqual(['save', 'relation', 'source']);
    expect(value?.report.readOnly).toBe(true);
    expect(value?.report.counts['error']).toBe(0);

    const conclusions = value?.conclusions ?? [];
    expect(conclusions.length).toBeGreaterThan(0);
    for (const conclusion of conclusions) {
      expect(conclusion.verdict).toBe('pass');
    }

    // check 永不写盘：project.json 字节逐位相同
    expect(await readBytes(join(root, 'project.json'))).toEqual(projectBytes);
  });

  it('level 缺失/非法 → 200 { errorKind: usage }', async () => {
    const response = await api(server, 'POST', '/api/check', { body: {} });
    expect(response.json()).toMatchObject({ ok: false, errorKind: 'usage' });
  });
});

describe('POST /api/check level=publish（dist 缺失）', () => {
  it('结论带 stale + artifactPresent: false，仍是 ok:true', async () => {
    const response = await api(server, 'POST', '/api/check', { body: { level: 'publish' } });
    expect(response.status).toBe(200);

    const envelope = response.json() as CheckEnvelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.report.level).toEqual(['save', 'relation', 'source', 'publish']);
    expect(envelope.value?.report.artifactPresent).toBe(false);

    const conclusions = envelope.value?.conclusions ?? [];
    expect(conclusions.length).toBeGreaterThan(0);
    // CHK-12 的发布级「缺产物」是 stale，不是缺检
    expect(conclusions.some((conclusion) => conclusion.verdict === 'stale')).toBe(true);
  });
});
