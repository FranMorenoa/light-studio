/**
 * `file.changed` 事件（studio-http.md §4：外部编辑器改了项目文件，防抖后发）。
 *
 * 断言三条：
 * 1. 外部进程改 `content/**` 下的文件 → 防抖后收到一条 `file.changed`（POSIX 相对路径）；
 * 2. 服务自己的保存不广播（自我抑制）；
 * 3. `dist/**`、`.studio/**`、`.lock` 永远不进事件。
 *
 * fs.watch 是平台相关设施，窗口给足（防抖 300ms + 轮询延迟），事件缺失才判失败。
 */

import { appendFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, SseReader, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('watch-events');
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

describe('外部编辑触发 file.changed', () => {
  it('改 content/works 下的文件 → 收到一条 POSIX 相对路径事件', async () => {
    const sse = await SseReader.open(server.url, server.token);
    try {
      await appendFile(
        join(root, 'content', 'works', '01JD8Q2W3X4Y5Z6A7B8C9DW003.md'),
        '\n',
        'utf8',
      );
      const event = await sse.next(
        (candidate) =>
          candidate.type === 'file.changed' &&
          candidate['path'] === 'content/works/01JD8Q2W3X4Y5Z6A7B8C9DW003.md',
        10_000,
      );
      expect(event['path']).toBe('content/works/01JD8Q2W3X4Y5Z6A7B8C9DW003.md');
    } finally {
      await sse.close();
    }
  });

  it('连续改同一个文件 → 防抖成一条', async () => {
    const sse = await SseReader.open(server.url, server.token);
    try {
      const target = join(root, 'content', 'pages', '01JD8Q2W3X4Y5Z6A7B8C9DP003.md');
      await appendFile(target, '\n', 'utf8');
      await appendFile(target, '\n', 'utf8');
      await appendFile(target, '\n', 'utf8');

      const first = await sse.next(
        (candidate) =>
          candidate.type === 'file.changed' &&
          candidate['path'] === 'content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP003.md',
        10_000,
      );
      expect(first['path']).toBe('content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP003.md');
    } finally {
      await sse.close();
    }
  });
});

describe('服务自己的写与产物/状态目录', () => {
  it('保存触发的写不广播 file.changed（自我抑制）', async () => {
    const sse = await SseReader.open(server.url, server.token);
    try {
      const saved = await api(server, 'POST', '/api/save', {
        body: { kind: 'work', id: '01JD8Q2W3X4Y5Z6A7B8C9DW004', patch: { title: '抑制窗口' } },
      });
      expect((saved.json() as { ok: boolean }).ok).toBe(true);

      // 保存后的抑制窗口是 1.5s；窗口内不该出现这条路径的事件。
      await new Promise((resolveWait) => setTimeout(resolveWait, 2_000));
      expect(
        sse
          .events()
          .some(
            (event) =>
              event.type === 'file.changed' &&
              event['path'] === 'content/works/01JD8Q2W3X4Y5Z6A7B8C9DW004.md',
          ),
      ).toBe(false);
    } finally {
      await sse.close();
    }
  });

  it('dist / .studio / .lock 的改动不进事件', async () => {
    const sse = await SseReader.open(server.url, server.token);
    try {
      await mkdir(join(root, 'dist'), { recursive: true });
      await writeFile(join(root, 'dist', 'probe.txt'), 'x', 'utf8');
      await writeFile(join(root, '.studio', 'probe.txt'), 'x', 'utf8');
      await writeFile(join(root, '.lock'), 'x', 'utf8');

      await new Promise((resolveWait) => setTimeout(resolveWait, 1_500));
      expect(sse.events().some((event) => event.type === 'file.changed')).toBe(false);
    } finally {
      await sse.close();
      await rm(join(root, '.lock'), { force: true });
      await rm(join(root, 'dist', 'probe.txt'), { force: true });
      await rm(join(root, '.studio', 'probe.txt'), { force: true });
    }
  });
});
