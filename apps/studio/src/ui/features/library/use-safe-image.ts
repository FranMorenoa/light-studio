/**
 * 安全的按需图片租约 hook：如果外层未挂 ImageStoreContext（如纯 SSR 单元测试），
 * 安静返回 null 走占位符而不是抛异常；挂了 ImageStoreContext 时行为与 useAssetImageUrl 一致，
 * 并在 `store.invalidateAsset(id)` 触发时自动重拉旋正后的最新画面。
 */
import { useContext, useEffect, useState } from 'react';

import type { AssetImageWidth } from '../../data/client.js';
import { ImageStoreContext } from '../../data/image-context.js';
import type { ImageLease, ImageStore } from '../../data/images.js';

interface LoadedLease {
  readonly store: ImageStore;
  readonly key: string;
  readonly url: string | null;
}

function useOptionalLeasedImage(
  request:
    | Readonly<{ kind: 'asset'; id: string; width: AssetImageWidth }>
    | Readonly<{ kind: 'thumb'; sha: string }>
    | null,
): string | null {
  const store = useContext(ImageStoreContext);
  const id = request?.kind === 'asset' ? request.id : null;
  const sha = request?.kind === 'thumb' ? request.sha : null;
  const width: AssetImageWidth = request?.kind === 'asset' ? request.width : 480;
  const [, bumpTick] = useState(0);

  useEffect(() => {
    if (store === null || id === null || typeof store.subscribe !== 'function') {
      return undefined;
    }
    return store.subscribe(() => {
      bumpTick((prev) => prev + 1);
    });
  }, [store, id]);

  const assetRev =
    store !== null && id !== null && typeof store.getAssetRevision === 'function'
      ? store.getAssetRevision(id)
      : 0;
  const key =
    store === null || request === null
      ? null
      : request.kind === 'asset'
        ? `asset:${request.id}:${String(request.width)}:r${String(assetRev)}`
        : `thumb:${request.sha}`;
  const [loaded, setLoaded] = useState<LoadedLease | null>(null);

  useEffect(() => {
    if (store === null || key === null) {
      return;
    }
    let cancelled = false;
    let lease: ImageLease | null = null;
    const pending =
      id !== null
        ? store.acquireAsset(id, width)
        : sha !== null
          ? store.acquireImportThumb(sha)
          : Promise.resolve(null);
    void pending.then((next) => {
      if (cancelled) {
        next?.release();
        return;
      }
      lease = next;
      setLoaded({ store, key, url: next?.url ?? null });
    });
    return () => {
      cancelled = true;
      lease?.release();
    };
  }, [store, key, id, sha, width]);

  if (store === null || key === null || loaded === null) {
    return null;
  }
  return loaded.store === store && loaded.key === key ? loaded.url : null;
}

export function useSafeAssetImageUrl(
  assetId: string | null | undefined,
  width: AssetImageWidth = 480,
): string | null {
  return useOptionalLeasedImage(
    assetId === null || assetId === undefined || assetId === ''
      ? null
      : { kind: 'asset', id: assetId, width },
  );
}

export function useSafeImportThumbUrl(sha256: string | null | undefined): string | null {
  return useOptionalLeasedImage(
    sha256 === null || sha256 === undefined || sha256 === ''
      ? null
      : { kind: 'thumb', sha: sha256 },
  );
}
