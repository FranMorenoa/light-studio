/**
 * 图片供给的 React 接线（S2-B）：上下文、缺省报错、SSR 安全。
 *
 * 取图缓存本身在 `images.test.ts` 里逐个状态验过；这里只锁「谁拿到哪个
 * store」与「服务端渲染不炸」（effect 不执行，URL 只能是 null）。真实的
 * blob URL 出现、灯箱换图与释放属于浏览器行为，由 e2e 证明。
 */
import { describe, expect, it } from 'vitest';

import {
  ImageStoreContext,
  useAssetImageUrl,
  useImageStore,
} from '../../../../apps/studio/src/ui/data/image-context.js';
import { createImageStore } from '../../../../apps/studio/src/ui/data/images.js';
import type { StudioClient } from '../../../../apps/studio/src/ui/data/client.js';
import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';

type ImageClient = Pick<StudioClient, 'assetImage' | 'importThumb'>;

const CLIENT: ImageClient = {
  assetImage: () => Promise.resolve(null),
  importThumb: () => Promise.resolve(null),
};

describe('图片上下文', () => {
  it('Provider 内的组件拿到同一个 store', () => {
    const store = createImageStore(CLIENT);
    function Probe(): React.ReactElement {
      const value = useImageStore();
      return createElement('span', null, value === store ? 'same' : 'different');
    }
    const html = renderToStaticMarkup(
      createElement(ImageStoreContext.Provider, { value: store }, createElement(Probe)),
    );
    expect(html).toContain('same');
  });

  it('没有 Provider 时明确报错，不静默退回空图', () => {
    function Probe(): React.ReactElement {
      useImageStore();
      return createElement('span', null, 'unreachable');
    }
    expect(() => renderToStaticMarkup(createElement(Probe))).toThrow(/ImageStore/);
  });

  it('SSR 不取图：hook 返回 null，组件走占位分支', () => {
    const store = createImageStore(CLIENT);
    function Probe(): React.ReactElement {
      const url = useAssetImageUrl('asset-1', 480);
      return createElement('span', null, url ?? 'placeholder');
    }
    const html = renderToStaticMarkup(
      createElement(ImageStoreContext.Provider, { value: store }, createElement(Probe)),
    );
    expect(html).toContain('placeholder');
    expect(store.size).toBe(0);
  });
});
