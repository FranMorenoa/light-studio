import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { PSB_VERSION } from '../../../../packages/skill-cli/src/deps.js';
import { createStudioServer, type StudioServer } from '../../../../apps/studio/src/server/index.js';
import { createV2Site, writeFormalDist } from '../../skill-cli/helpers.js';
import { REPO_ROOT, api, freshDir, stopServer } from './helpers.js';

const STYLE_FAMILY_ROOTS = [
  join(REPO_ROOT, 'apps', 'site-runtime', 'style-families', 'soft-minimal'),
  join(REPO_ROOT, 'apps', 'site-runtime', 'style-families', 'swiss-editorial'),
];
const RUNTIME_VENDOR_ROOTS = [join(REPO_ROOT, 'apps', 'site-runtime', 'runtime-vendors')];

const serversToStop: { server: StudioServer; root: string }[] = [];

afterEach(async () => {
  for (const entry of serversToStop.splice(0)) {
    await stopServer(entry.server, entry.root);
  }
});

describe('Studio HTTP 第 2 期桌面端同步接口（/api/deploy/*）', () => {
  it('server 模式下全量拦截 /api/deploy/* 并返回 403 desktop-only', async () => {
    const root = await freshDir('deploy-server-authed');
    const server = await createStudioServer({
      root,
      runtimeMode: 'server',
      authMode: 'server-session',
      setupCode: '123456',
      authFailDelaysMs: [],
    });
    serversToStop.push({ server, root });

    const setupRes = await fetch(`${server.url}/api/auth/setup`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({ password: 'Valid-Password-123!', setupCode: '123456' }),
    });
    expect(setupRes.status).toBe(200);
    const cookieHeader = setupRes.headers.get('set-cookie')?.split(';')[0] ?? '';
    expect(cookieHeader).toContain('psb_session=');

    for (const [method, path] of [
      ['GET', '/api/deploy/overview'],
      ['GET', '/api/deploy/status/task-1'],
      ['POST', '/api/deploy/targets'],
      ['POST', '/api/deploy/plan'],
      ['POST', '/api/deploy/sync'],
      ['POST', '/api/deploy/rollback'],
      ['POST', '/api/deploy/snapshots/clear'],
    ] as const) {
      const blocked = await fetch(`${server.url}${path}`, {
        method,
        headers: {
          cookie: cookieHeader,
          ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
        },
        ...(method === 'POST' ? { body: '{}' } : {}),
      });
      expect(blocked.status).toBe(403);
      const body = (await blocked.json()) as { precondition?: { reason?: string } };
      expect(body.precondition?.reason).toBe('desktop-only');
    }
  });

  it('desktop 模式支持 overview / targets / plan / 202 sync / 并发锁互斥 / status 与清空快照', async () => {
    const root = await createV2Site('deploy-desktop-flow');
    await writeFormalDist(root, PSB_VERSION);

    let releaseCommitGate!: () => void;
    let waitForCommitHold = false;
    const commitHold = new Promise<void>((resolve) => {
      releaseCommitGate = resolve;
    });

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/repos/octo/gallery')) {
        return new Response(JSON.stringify({ permissions: { push: true } }), { status: 200 });
      }
      if (url.endsWith('/repos/octo/gallery/pages')) {
        return new Response(
          JSON.stringify({
            html_url: 'https://octo.github.io/gallery/',
            source: { branch: 'gh-pages', path: '/' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/git/ref/heads/gh-pages') && init?.method === 'GET') {
        return new Response('missing', { status: 404 });
      }
      if (url.endsWith('/git/blobs') && init?.method === 'POST') {
        return new Response(JSON.stringify({ sha: `blob-${String(Math.random()).slice(2, 8)}` }), {
          status: 201,
        });
      }
      if (url.endsWith('/git/trees') && init?.method === 'POST') {
        return new Response(JSON.stringify({ sha: 'tree-init' }), { status: 201 });
      }
      if (url.endsWith('/git/commits') && init?.method === 'POST') {
        if (waitForCommitHold) {
          await commitHold;
        }
        return new Response(JSON.stringify({ sha: 'commit-123' }), { status: 201 });
      }
      if (url.endsWith('/git/refs') && init?.method === 'POST') {
        return new Response(JSON.stringify({ ref: 'refs/heads/gh-pages' }), { status: 201 });
      }
      if (url.startsWith('https://octo.github.io/gallery')) {
        return new Response('<html><head></head><body>OK</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }
      return new Response('not mocked: ' + url, { status: 404 });
    }) as typeof fetch;

    const server = await createStudioServer({
      root,
      appVersion: PSB_VERSION,
      productionStyleFamilyRoots: STYLE_FAMILY_ROOTS,
      runtimeVendorRoots: RUNTIME_VENDOR_ROOTS,
      deployFetchImpl: mockFetch,
    });
    serversToStop.push({ server, root });

    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect((opened.json() as { ok: boolean }).ok).toBe(true);

    // 1. 拒写疑似包含令牌的 target
    const badSave = await api(server, 'POST', '/api/deploy/targets', {
      body: {
        target: {
          platform: 'github-pages',
          owner: 'octo',
          repo: 'ghp_1234567890abcdef',
          branch: 'gh-pages',
          publishDir: '/',
        },
      },
    });
    expect((badSave.json() as { ok: boolean }).ok).toBe(false);

    // 2. 合法保存 target
    const target = {
      platform: 'github-pages',
      owner: 'octo',
      repo: 'gallery',
      branch: 'gh-pages',
      publishDir: '/',
    };
    const goodSave = await api(server, 'POST', '/api/deploy/targets', { body: { target } });
    expect((goodSave.json() as { ok: boolean }).ok).toBe(true);

    // 3. plan 差异预览
    const creds = { token: 'ghp_TestRouteSecretValue8888' };
    const planRes = await api(server, 'POST', '/api/deploy/plan', {
      body: { target, credentials: creds },
    });
    const planBody = planRes.json() as { ok: boolean; value?: { diff: { added: string[] } } };
    expect(planBody.ok).toBe(true);
    expect(planBody.value?.diff.added.length).toBeGreaterThan(0);

    // 4. sync 202 + 并发互斥校验 + 等待 status done
    waitForCommitHold = true;
    const syncRes = await api(server, 'POST', '/api/deploy/sync', {
      body: { target, credentials: creds, editionTag: 'v1.0' },
    });
    expect(syncRes.status).toBe(202);
    const taskId = (syncRes.json() as { ok: true; value: { taskId: string } }).value.taskId;

    // 任务执行期间立即再次触发 sync 应被 TaskRunner 拦截（deploy-sync-in-progress），且 build 也返回 locked
    const duplicateSync = await api(server, 'POST', '/api/deploy/sync', {
      body: { target, credentials: creds },
    });
    expect(
      (duplicateSync.json() as { precondition?: { reason?: string } }).precondition?.reason,
    ).toBe('deploy-sync-in-progress');
    const concurrentBuild = await api(server, 'POST', '/api/build', { body: {} });
    expect((concurrentBuild.json() as { errorKind?: string }).errorKind).toBe('locked');

    // 放行任务直到结束
    releaseCommitGate();

    let taskDone = false;
    let finalCommitSha: string | undefined;
    for (let i = 0; i < 40; i += 1) {
      const st = await api(server, 'GET', `/api/deploy/status/${encodeURIComponent(taskId)}`);
      const payload = st.json() as {
        ok: true;
        value: { status: string; result?: { ok: boolean; commitSha?: string } };
      };
      if (payload.value.status === 'done') {
        taskDone = true;
        expect(payload.value.result?.ok).toBe(true);
        finalCommitSha = payload.value.result?.commitSha;
        break;
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    expect(taskDone).toBe(true);
    expect(finalCommitSha).toBe('commit-123');

    // 5. overview 写入了无密钥档案单，且绝不包含凭证
    const overview = await api(server, 'GET', '/api/deploy/overview');
    const overviewStr = JSON.stringify(overview.json());
    expect(overviewStr).toContain('commit-123');
    expect(overviewStr).not.toContain('ghp_TestRouteSecretValue8888');

    // 6. 清空快照路由正常返回
    const cleared = await api(server, 'POST', '/api/deploy/snapshots/clear', { body: {} });
    expect((cleared.json() as { ok: boolean }).ok).toBe(true);
  });
});
