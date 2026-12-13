/**
 * 界面侧图片缓存：二进制 → object URL（studio-http.md §3 / §5，ADR-0047 P2 / ADR-0104）。
 *
 * 图片请求同样带 `x-psb-token`，所以不能直接把 `/api/...` 塞进 `<img src>`：
 * 令牌既不能进 URL（日志 / Referer），也不能指望壳给每个 `<img>` 注入头。
 * 这里用 `StudioClient` 取 Blob，转成 object URL 交给组件，并在最后一个持有者
 * 释放时吊销。缓存键：素材 `id + width`、导入候选 `sha`。
 *
 * 支持按单张素材 `invalidateAsset(id)` 精确失效并广播版本号变更：旋转 90° 或重绘
 * 派生图后无需整页刷新，列表缩略图、右侧大图与看片灯箱立即拉取最新旋正像素。
 *
 * 失败不缓存（下次重试会重新请求）；同一个键的并发请求只发一次。
 */
import type { AssetImageWidth, StudioClient } from './client.js';

export interface ImageLease {
  readonly url: string;
  /** 幂等：多次调用只减一次引用。 */
  release(): void;
}

export interface ImageStore {
  acquireAsset(id: string, width?: AssetImageWidth): Promise<ImageLease | null>;
  acquireImportThumb(sha: string): Promise<ImageLease | null>;
  /** 使单张素材的所有宽度档缓存失效并通知订阅者立即重新拉取（ADR-0104 旋转即时刷新）。 */
  invalidateAsset?(id: string): void;
  /** 读取单张素材当前的缓存修订号（初始为 0，每次 invalidateAsset 递增）。 */
  getAssetRevision?(id: string): number;
  /** 订阅缓存失效 / 清空事件，返回取消订阅函数。 */
  subscribe?(listener: () => void): () => void;
  /** 吊销全部 object URL（界面卸载 / 项目关闭时调用）。 */
  clear(): void;
  /** 当前缓存的图片数（测试与诊断用）。 */
  readonly size: number;
}

export interface ImageStoreOptions {
  readonly createObjectUrl?: (blob: Blob) => string;
  readonly revokeObjectUrl?: (url: string) => void;
}

type ImageClient = Pick<StudioClient, 'assetImage' | 'importThumb'>;

interface CacheEntry {
  readonly url: string;
  refs: number;
  revoked: boolean;
}

export function createImageStore(client: ImageClient, options: ImageStoreOptions = {}): ImageStore {
  const createObjectUrl =
    options.createObjectUrl ?? ((blob: Blob): string => URL.createObjectURL(blob));
  const revokeObjectUrl =
    options.revokeObjectUrl ?? ((url: string): void => URL.revokeObjectURL(url));

  const entries = new Map<string, CacheEntry>();
  const detached = new Set<CacheEntry>();
  const pending = new Map<string, Promise<CacheEntry | null>>();
  const assetRevisions = new Map<string, number>();
  const listeners = new Set<() => void>();
  let generation = 0;

  const notifyListeners = (): void => {
    for (const listener of listeners) {
      listener();
    }
  };

  const revokeEntry = (entry: CacheEntry): void => {
    detached.delete(entry);
    if (entry.revoked) {
      return;
    }
    entry.revoked = true;
    revokeObjectUrl(entry.url);
  };

  const makeLease = (key: string, entry: CacheEntry): ImageLease => {
    entry.refs += 1;
    let released = false;
    return {
      url: entry.url,
      release: () => {
        if (released) {
          return;
        }
        released = true;
        entry.refs -= 1;
        if (entry.refs > 0) {
          return;
        }
        if (entries.get(key) === entry) {
          entries.delete(key);
        }
        revokeEntry(entry);
      },
    };
  };

  const acquire = async (
    key: string,
    load: () => Promise<Blob | null>,
    assetId?: string,
  ): Promise<ImageLease | null> => {
    const cached = entries.get(key);
    if (cached !== undefined) {
      return makeLease(key, cached);
    }

    let shared = pending.get(key);
    if (shared === undefined) {
      const startedIn = generation;
      const startedAssetRev = assetId === undefined ? 0 : (assetRevisions.get(assetId) ?? 0);
      const task: Promise<CacheEntry | null> = load()
        .then((blob) => {
          if (blob === null) {
            return null;
          }
          const entry: CacheEntry = { url: createObjectUrl(blob), refs: 0, revoked: false };
          const currentAssetRev = assetId === undefined ? 0 : (assetRevisions.get(assetId) ?? 0);
          if (startedIn !== generation || startedAssetRev !== currentAssetRev) {
            // clear() 或 invalidateAsset() 发生在请求途中：旧结果不再需要，立即吊销。
            revokeEntry(entry);
            return null;
          }
          entries.set(key, entry);
          return entry;
        })
        .catch(() => null)
        .finally(() => {
          if (pending.get(key) === task) {
            pending.delete(key);
          }
        });
      shared = task;
      pending.set(key, task);
    }

    const entry = await shared;
    return entry === null ? null : makeLease(key, entry);
  };

  return {
    acquireAsset: (id, width = 480) =>
      acquire(`asset:${id}:${String(width)}`, () => client.assetImage(id, width), id),
    acquireImportThumb: (sha) => acquire(`thumb:${sha}`, () => client.importThumb(sha)),
    invalidateAsset: (id: string) => {
      if (id.length === 0) {
        return;
      }
      assetRevisions.set(id, (assetRevisions.get(id) ?? 0) + 1);
      const prefix = `asset:${id}:`;
      for (const [key, entry] of [...entries.entries()]) {
        if (key.startsWith(prefix)) {
          entries.delete(key);
          if (entry.refs <= 0) {
            revokeEntry(entry);
          } else {
            detached.add(entry);
          }
        }
      }
      for (const key of [...pending.keys()]) {
        if (key.startsWith(prefix)) {
          pending.delete(key);
        }
      }
      notifyListeners();
    },
    getAssetRevision: (id: string) => assetRevisions.get(id) ?? 0,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear: () => {
      generation += 1;
      for (const entry of entries.values()) {
        entry.refs = 0;
        revokeEntry(entry);
      }
      for (const entry of [...detached]) {
        entry.refs = 0;
        revokeEntry(entry);
      }
      entries.clear();
      pending.clear();
      assetRevisions.clear();
      notifyListeners();
    },
    get size() {
      return entries.size;
    },
  };
}
