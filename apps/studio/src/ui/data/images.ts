/**
 * 界面侧图片缓存：二进制 → object URL（studio-http.md §3 / §5，ADR-0047 P2）。
 *
 * 图片请求同样带 `x-psb-token`，所以不能直接把 `/api/...` 塞进 `<img src>`：
 * 令牌既不能进 URL（日志 / Referer），也不能指望壳给每个 `<img>` 注入头。
 * 这里用 `StudioClient` 取 Blob，转成 object URL 交给组件，并在最后一个持有者
 * 释放时吊销。缓存键：素材 `id + width`、导入候选 `sha`。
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
}

export function createImageStore(client: ImageClient, options: ImageStoreOptions = {}): ImageStore {
  const createObjectUrl =
    options.createObjectUrl ?? ((blob: Blob): string => URL.createObjectURL(blob));
  const revokeObjectUrl =
    options.revokeObjectUrl ?? ((url: string): void => URL.revokeObjectURL(url));

  const entries = new Map<string, CacheEntry>();
  const pending = new Map<string, Promise<CacheEntry | null>>();
  let generation = 0;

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
        revokeObjectUrl(entry.url);
      },
    };
  };

  const acquire = async (
    key: string,
    load: () => Promise<Blob | null>,
  ): Promise<ImageLease | null> => {
    const cached = entries.get(key);
    if (cached !== undefined) {
      return makeLease(key, cached);
    }

    let shared = pending.get(key);
    if (shared === undefined) {
      const startedIn = generation;
      shared = load()
        .then((blob) => {
          if (blob === null) {
            return null;
          }
          const entry: CacheEntry = { url: createObjectUrl(blob), refs: 0 };
          if (startedIn !== generation) {
            // clear() 发生在请求途中：结果不再需要，立即吊销。
            revokeObjectUrl(entry.url);
            return null;
          }
          entries.set(key, entry);
          return entry;
        })
        .catch(() => null)
        .finally(() => {
          pending.delete(key);
        });
      pending.set(key, shared);
    }

    const entry = await shared;
    return entry === null ? null : makeLease(key, entry);
  };

  return {
    acquireAsset: (id, width = 480) =>
      acquire(`asset:${id}:${String(width)}`, () => client.assetImage(id, width)),
    acquireImportThumb: (sha) => acquire(`thumb:${sha}`, () => client.importThumb(sha)),
    clear: () => {
      generation += 1;
      for (const entry of entries.values()) {
        entry.refs = 0;
        revokeObjectUrl(entry.url);
      }
      entries.clear();
    },
    get size() {
      return entries.size;
    },
  };
}
