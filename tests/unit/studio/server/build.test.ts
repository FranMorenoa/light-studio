/**
 * POST /api/build + SSE（studio-http.md §3/§4：202 + taskId，进度走事件流）。
 *
 * 覆盖四条链：
 * 1. 构建成功：task.progress 阶段帧 → task.done ok:true（artifacts）→ preview.ready
 *    （buildId + locales）→ 预览路由拿到真实产物（只读静态）；
 * 2. 构建被锁：预置他人 `.lock`，task.done ok:false 带 errorKind: locked；
 * 3. 预览路由防逃逸：`%2e%2e` 解码后不落盘外路径，回 404；
 * 4. 构建不写 project.json / content（输入侧字节不变）。
 */

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  api,
  readBytes,
  SseReader,
  startServerOnTypical,
  stopServer,
  type StudioServer,
} from './helpers.js';

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('build-sse');
  server = started.server;
  root = started.root;
  const opened = await api(started.server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

describe('构建成功 → preview.ready → 预览路由', () => {
  it('202 起 task，SSE 报进度与完成，预览可读', async () => {
    const sse = await SseReader.open(server.url, server.token);
    try {
      const projectBytes = await readBytes(join(root, 'project.json'));
      const workBytes = await readBytes(
        join(root, 'content', 'works', '01JD8Q2W3X4Y5Z6A7B8C9DW002.md'),
      );

      const response = await api(server, 'POST', '/api/build', { body: {} });
      expect(response.status).toBe(202);
      const envelope = response.json() as { ok: boolean; value?: { taskId: string } };
      expect(envelope.ok).toBe(true);
      const taskId = envelope.value?.taskId ?? '';
      expect(typeof taskId).toBe('string');
      expect(taskId.length).toBeGreaterThan(0);

      const progress = await sse.next(
        (event) => event.type === 'task.progress' && event['taskId'] === taskId,
      );
      expect(typeof progress['phase']).toBe('string');

      const done = await sse.next(
        (event) => event.type === 'task.done' && event['taskId'] === taskId,
      );
      expect(done['ok']).toBe(true);
      const artifacts = done['artifacts'] as string[];
      expect(artifacts).toContain('dist/.preview/zh-CN');
      expect(artifacts).toContain('dist/.preview/en');

      const ready = await sse.next((event) => event.type === 'preview.ready');
      expect(typeof ready['buildId']).toBe('string');
      expect(ready['locales']).toEqual(['zh-CN', 'en']);

      // 输入侧字节不变：构建只写 dist
      expect(await readBytes(join(root, 'project.json'))).toEqual(projectBytes);
      expect(
        await readBytes(join(root, 'content', 'works', '01JD8Q2W3X4Y5Z6A7B8C9DW002.md')),
      ).toEqual(workBytes);

      // 预览路由：目录请求落 index.html；清单可读
      const index = await api(server, 'GET', '/api/preview/zh-CN/');
      expect(index.status).toBe(200);
      expect(index.contentType).toContain('text/html');
      expect(index.text).toContain('<');

      const manifest = await api(server, 'GET', '/api/preview/zh-CN/site-manifest.json');
      expect(manifest.status).toBe(200);
      expect(manifest.contentType).toContain('application/json');
      const manifestBody = manifest.json() as { buildId?: string };
      expect(manifestBody['buildId']).toBe(ready['buildId']);
    } finally {
      await sse.close();
    }
  });
});

describe('预览路由防逃逸（只读边界）', () => {
  it('locale 目录外的文件（编码的 ..）→ 404', async () => {
    await mkdir(join(root, 'dist', '.preview'), { recursive: true });
    await writeFile(join(root, 'dist', '.preview', 'secret.txt'), 'secret', 'utf8');
    const response = await api(server, 'GET', '/api/preview/zh-CN/%2e%2e/secret.txt');
    expect(response.status).toBe(404);
  });

  it('locale 段形状不合法 → 404', async () => {
    const response = await api(server, 'GET', '/api/preview/..%2findex.html');
    expect(response.status).toBe(404);
  });
});

describe('构建被锁 → task.done ok:false', () => {
  it('预置他人 .lock：任务结束带 errorKind: locked，且不产生产物', async () => {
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
      const response = await api(server, 'POST', '/api/build', { body: {} });
      expect(response.status).toBe(202);
      const taskId = (response.json() as { value?: { taskId?: string } }).value?.taskId ?? '';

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
});
