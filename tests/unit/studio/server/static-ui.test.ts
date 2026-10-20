/**
 * 生产模式静态界面（Wave 7 S1）：`createStudioServer({ uiDir })` 在非 `/api/*`
 * 路径上提供静态文件与 SPA 兜底，API 的令牌门一行不改。
 *
 * 四条：已知文件 200 / 未知路径回 index.html / `..` 穿越 404 / `/api/health` 仍 401。
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createStudioServer, type StudioServer } from '../../../../apps/studio/src/server/index.js';
import { api, FIXED_NOW, freshDir, TMP_ROOT } from './helpers.js';

const INDEX_HTML = '<!doctype html><html><head><title>Studio SPA</title></head></html>';

/**
 * 原样发一个 path：`fetch`/WHATWG URL 会把 `%2e%2e` 规范化掉，测不到穿越。
 * 这里用 `http.get` 的 `path` 直接交给服务端，模拟攻击者手搓请求。
 */
function rawGet(port: number, path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const request = get({ host: '127.0.0.1', port, path }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => {
        resolvePromise({
          status: response.statusCode ?? 0,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    request.on('error', rejectPromise);
  });
}

describe('生产模式静态界面（uiDir）', () => {
  let server: StudioServer;
  let root: string;
  let uiDir: string;

  beforeEach(async () => {
    root = await freshDir('static-ui-project');
    uiDir = await freshDir('static-ui-dist');
    await mkdir(join(uiDir, 'assets'), { recursive: true });
    await writeFile(join(uiDir, 'index.html'), INDEX_HTML, 'utf8');
    await writeFile(join(uiDir, 'assets', 'app.js'), 'console.log("studio");', 'utf8');
    // 穿越测试的目标：与 uiDir 同级、必须读不到。
    await writeFile(join(TMP_ROOT, 'static-ui-secret.txt'), 'TOP-SECRET', 'utf8');
    server = await createStudioServer({
      root,
      appVersion: '0.0.0-test',
      now: () => FIXED_NOW,
      uiDir,
    });
  });

  afterEach(async () => {
    await server.close();
    await rm(root, { recursive: true, force: true });
    await rm(uiDir, { recursive: true, force: true });
    await rm(join(TMP_ROOT, 'static-ui-secret.txt'), { force: true });
  });

  it('已知文件：不带令牌也能拿到 200 与正确的 content-type', async () => {
    const response = await api(server, 'GET', '/assets/app.js', { token: null });
    expect(response.status).toBe(200);
    expect(response.contentType).toContain('text/javascript');
    expect(response.text).toContain('console.log("studio");');
  });

  it('未知路径与根路径：回 index.html（SPA 兜底）', async () => {
    const unknown = await api(server, 'GET', '/works/01JD8Q2W3X4Y5Z6A7B8C9DT000', {
      token: null,
    });
    expect(unknown.status).toBe(200);
    expect(unknown.contentType).toContain('text/html');
    expect(unknown.text).toContain('Studio SPA');

    const home = await api(server, 'GET', '/', { token: null });
    expect(home.status).toBe(200);
    expect(home.text).toBe(INDEX_HTML);
  });

  it('穿越：编码后的 .. 与分隔符都 404，且读不到 uiDir 外的文件', async () => {
    for (const path of ['/%2e%2e/static-ui-secret.txt', '/..%2fstatic-ui-secret.txt']) {
      const response = await rawGet(server.port, path);
      expect(response.status).toBe(404);
      expect(response.body).not.toContain('TOP-SECRET');
    }
    const drive = await rawGet(server.port, '/C:/Windows/win.ini');
    expect(drive.status).toBe(404);
  });

  it('/api/health：没有令牌仍 401，带令牌仍是 API 信封', async () => {
    const denied = await api(server, 'GET', '/api/health', { token: null });
    expect(denied.status).toBe(401);
    expect(denied.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      reason: 'token',
    });

    const allowed = await api(server, 'GET', '/api/health');
    expect(allowed.status).toBe(200);
    expect(allowed.json()).toMatchObject({ ok: true });
  });
});
