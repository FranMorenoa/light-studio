/**
 * 单测里的图片 store 桩：视图内的取图 hooks 只要求 Provider 存在。
 *
 * `renderToStaticMarkup` 不跑 effect，租约请求根本不会发出；桩只负责让
 * `useImageStore` 不抛错，渲染结果保持占位态（图片 URL 恒为 null）。
 */
import { createElement } from '../../../../apps/studio/src/ui/testing.js';
import { ImageStoreContext } from '../../../../apps/studio/src/ui/data/image-context.js';
import type { ImageStore } from '../../../../apps/studio/src/ui/data/images.js';

const store: ImageStore = {
  acquireAsset: () => Promise.resolve(null),
  acquireImportThumb: () => Promise.resolve(null),
  invalidateAsset: () => undefined,
  getAssetRevision: () => 0,
  subscribe: () => () => undefined,
  clear: () => undefined,
  size: 0,
};

export function withImageStore(node: ReturnType<typeof createElement>) {
  return createElement(ImageStoreContext.Provider, { value: store }, node);
}
