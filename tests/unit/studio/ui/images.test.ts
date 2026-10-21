/**
 * 界面图片缓存（`data/images.ts`，studio-http.md §3 / §5，ADR-0047 P2）。
 *
 * 这里不碰真实 DOM / 真实 URL：object URL 的创建与吊销都注入，断言的是
 * 「同键并发只取一次、最后一个持有者释放才吊销、失败不缓存、clear 全吊销」。
 */
import { describe, expect, it, vi } from 'vitest';

import type { AssetImageWidth, StudioClient } from '../../../../apps/studio/src/ui/data/client.js';
import { createImageStore } from '../../../../apps/studio/src/ui/data/images.js';

type ImageClient = Pick<StudioClient, 'assetImage' | 'importThumb'>;

function blob(label: string): Blob {
  return new Blob([label], { type: 'image/png' });
}

function setup() {
  const created: string[] = [];
  const revoked: string[] = [];
  const assetImage = vi.fn((_id: string, _width?: AssetImageWidth): Promise<Blob | null> =>
    Promise.resolve(blob('asset')),
  );
  const importThumb = vi.fn((_sha: string): Promise<Blob | null> => Promise.resolve(blob('thumb')));
  const client: ImageClient = { assetImage, importThumb };
  let sequence = 0;
  const store = createImageStore(client, {
    createObjectUrl: () => {
      sequence += 1;
      const url = `blob:test/${String(sequence)}`;
      created.push(url);
      return url;
    },
    revokeObjectUrl: (url) => {
      revoked.push(url);
    },
  });
  return { store, client, assetImage, importThumb, created, revoked };
}

describe('createImageStore', () => {
  it('素材按 id+width 取一次，释放后吊销 object URL', async () => {
    const { store, assetImage, created, revoked } = setup();
    const lease = await store.acquireAsset('asset-1', 960);
    expect(lease?.url).toBe(created[0]);
    expect(assetImage).toHaveBeenCalledTimes(1);
    expect(assetImage).toHaveBeenCalledWith('asset-1', 960);
    expect(store.size).toBe(1);

    lease?.release();
    expect(revoked).toEqual([created[0] as string]);
    expect(store.size).toBe(0);
  });

  it('缺省宽度按 480 请求', async () => {
    const { store, assetImage } = setup();
    await store.acquireAsset('asset-1');
    expect(assetImage).toHaveBeenCalledWith('asset-1', 480);
  });

  it('同键并发只发一次请求；引用计数归零才吊销', async () => {
    const { store, assetImage, revoked } = setup();
    let resolve!: (value: Blob | null) => void;
    assetImage.mockImplementationOnce(
      () =>
        new Promise<Blob | null>((settle) => {
          resolve = settle;
        }),
    );

    const first = store.acquireAsset('asset-1', 480);
    const second = store.acquireAsset('asset-1', 480);
    expect(assetImage).toHaveBeenCalledTimes(1);
    resolve(blob('shared'));

    const [left, right] = await Promise.all([first, second]);
    expect(left?.url).toBe(right?.url);
    left?.release();
    expect(revoked).toEqual([]);
    right?.release();
    expect(revoked).toHaveLength(1);
    expect(store.size).toBe(0);
  });

  it('不同宽度 / 素材与缩略图各走各的缓存键', async () => {
    const { store, assetImage, importThumb } = setup();
    const a = await store.acquireAsset('same', 480);
    const b = await store.acquireAsset('same', 960);
    const c = await store.acquireImportThumb('same');
    expect(a?.url).not.toBe(b?.url);
    expect(c?.url).not.toBe(a?.url);
    expect(assetImage).toHaveBeenCalledTimes(2);
    expect(importThumb).toHaveBeenCalledTimes(1);
    expect(store.size).toBe(3);
  });

  it('加载失败返回 null、不缓存；下次重试会重新请求', async () => {
    const { store, assetImage } = setup();
    assetImage.mockResolvedValueOnce(null);
    await expect(store.acquireAsset('missing')).resolves.toBeNull();
    expect(store.size).toBe(0);

    const retry = await store.acquireAsset('missing');
    expect(retry).not.toBeNull();
    expect(assetImage).toHaveBeenCalledTimes(2);
    expect(store.size).toBe(1);
  });

  it('请求抛错按失败处理，不留给界面未处理的 rejection', async () => {
    const { store, assetImage } = setup();
    assetImage.mockRejectedValueOnce(new Error('network down'));
    await expect(store.acquireAsset('boom')).resolves.toBeNull();
    expect(store.size).toBe(0);
  });

  it('release 幂等：重复调用只减一次引用', async () => {
    const { store, revoked } = setup();
    const lease = await store.acquireAsset('asset-1');
    lease?.release();
    lease?.release();
    expect(revoked).toHaveLength(1);
  });

  it('clear 吊销全部并清空缓存，之后重新请求', async () => {
    const { store, assetImage, revoked } = setup();
    const a = await store.acquireAsset('a');
    const b = await store.acquireAsset('b');
    store.clear();
    expect(revoked).toEqual([a?.url, b?.url]);
    expect(store.size).toBe(0);

    await store.acquireAsset('a');
    expect(assetImage).toHaveBeenCalledTimes(3);
  });

  it('请求途中 clear：结果不落缓存，URL 立即吊销', async () => {
    const { store, assetImage, revoked } = setup();
    let resolve!: (value: Blob | null) => void;
    assetImage.mockImplementationOnce(
      () =>
        new Promise<Blob | null>((settle) => {
          resolve = settle;
        }),
    );
    const pending = store.acquireAsset('late');
    store.clear();
    resolve(blob('late'));

    await expect(pending).resolves.toBeNull();
    expect(revoked).toHaveLength(1);
    expect(store.size).toBe(0);
  });
});
