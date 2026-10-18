/**
 * U-：SSE 帧解析（apps/studio/src/ui/data/client.ts 的 subscribe）。
 * 用假 fetch 喂一段真实帧文本：注释心跳必须忽略，两帧事件按序到达。
 */
import { describe, expect, it } from 'vitest';

import { createHttpClient } from '../../../../apps/studio/src/ui/data/client.js';
import type { BuildEvent } from '../../../../apps/studio/src/ui/data/build-events.js';

describe('StudioClient.subscribe', () => {
  it('解析 task.progress 与 preview.ready，忽略注释心跳', async () => {
    const frames = [
      ': ping\n\n',
      'event: task.progress\ndata: {"type":"task.progress","taskId":"t1","phase":"precheck","done":0,"total":2}\n\n',
      'event: preview.ready\ndata: {"type":"preview.ready","buildId":"b-9","locales":["zh-CN"]}\n\n',
    ];
    const encoder = new TextEncoder();
    const fetchImpl = (() =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              for (const frame of frames) {
                controller.enqueue(encoder.encode(frame));
              }
              controller.close();
            },
          }),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        ),
      )) as unknown as typeof fetch;

    const client = createHttpClient({ fetchImpl, token: 'tok' });
    const seen: BuildEvent[] = [];
    const received = new Promise<void>((resolve) => {
      client.subscribe((event) => {
        seen.push(event);
        if (seen.length === 2) {
          resolve();
        }
      });
    });
    await received;
    expect(seen[0]).toMatchObject({ type: 'task.progress', phase: 'precheck' });
    expect(seen[1]).toMatchObject({ type: 'preview.ready', buildId: 'b-9' });
  });

  it('连接失败不抛，取消函数可安全调用', async () => {
    const fetchImpl = (() => Promise.reject(new Error('ECONNREFUSED'))) as unknown as typeof fetch;
    const client = createHttpClient({ fetchImpl, token: 'tok' });
    const unsubscribe = client.subscribe(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(() => {
      unsubscribe();
    }).not.toThrow();
  });
});
