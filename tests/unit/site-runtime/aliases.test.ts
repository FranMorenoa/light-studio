import { describe, expect, it } from 'vitest';

import { renderMovedAlias, renderWithdrawn } from '../../../packages/site-runtime/src/index.js';

import { composedPage, pageOf, renderContext } from './fixtures.js';

function movedPage(): ReturnType<typeof composedPage> {
  return composedPage({
    id: 'page-old',
    kind: 'moved-alias',
    address: 'old',
    path: 'old/index.html',
    title: '旧作品',
    indexable: false,
    layout: 'custom',
    page: pageOf({ id: 'p-old', kind: 'custom', title: '旧作品' }),
    modules: [],
    moduleData: [],
    hreflang: [],
    movedFrom: 'old',
    movedTo: { address: 'new', path: 'new/index.html', title: '新作品' },
  });
}

function withdrawnPage(): ReturnType<typeof composedPage> {
  return composedPage({
    id: 'page-gone',
    kind: 'withdrawn',
    address: 'gone',
    path: 'gone/index.html',
    title: '撤下作品',
    indexable: false,
    layout: 'custom',
    page: pageOf({ id: 'p-gone', kind: 'custom', title: '撤下作品' }),
    modules: [],
    moduleData: [],
    hreflang: [],
  });
}

describe('renderMovedAlias / §9 旧地址页', () => {
  it('是完整 HTML：lang、标题、已移至新地址、noindex', async () => {
    const result = await renderMovedAlias({ page: movedPage(), ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { html, kind, path } = result.value;
    expect(kind).toBe('moved-alias');
    expect(path).toBe('old/index.html');
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<html lang="zh-CN"');
    expect(html).toContain('旧作品');
    expect(html).toContain('已移至新地址');
    expect(html).toContain('<meta name="robots" content="noindex"/>');
  });

  it('给出指向 movedTo 的相对链接（from=旧地址）', async () => {
    const result = await renderMovedAlias({ page: movedPage(), ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).toContain('href="../new/index.html"');
    expect(result.value.html).not.toMatch(/href="\/[^/]/);
  });

  it('不用 meta refresh、不用脚本跳转', async () => {
    const result = await renderMovedAlias({ page: movedPage(), ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).not.toContain('http-equiv="refresh"');
    expect(result.value.html).not.toContain('<script');
  });

  it('basePath 非空时链接走站根绝对路径', async () => {
    const result = await renderMovedAlias({
      page: movedPage(),
      ctx: renderContext({ basePath: '/portfolio' }),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).toContain('href="/portfolio/new/index.html"');
  });
});

describe('renderWithdrawn / §9 撤下页', () => {
  it('说明已撤下、恒为 noindex、没有去向链接', async () => {
    const result = await renderWithdrawn({ page: withdrawnPage(), ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { html, kind, path } = result.value;
    expect(kind).toBe('withdrawn');
    expect(path).toBe('gone/index.html');
    expect(html).toContain('<html lang="zh-CN"');
    expect(html).toContain('已撤下');
    expect(html).toContain('<meta name="robots" content="noindex"/>');
    expect(html).not.toContain('href="../');
    expect(html).not.toContain('http-equiv="refresh"');
    expect(html).not.toContain('<script');
  });

  it.each([
    {
      locale: 'zh-TW',
      expectedHtmlLang: '<html lang="zh-TW"',
      movedMarker: '已移至新網址',
      withdrawnMarker: '已下架',
    },
    {
      locale: 'ja',
      expectedHtmlLang: '<html lang="ja"',
      movedMarker: '新しい URL に移動しました',
      withdrawnMarker: '公開終了になりました',
    },
    {
      locale: 'en-US',
      expectedHtmlLang: '<html lang="en-US"',
      movedMarker: 'has moved',
      withdrawnMarker: 'has been withdrawn',
    },
  ])(
    '按 BCP-47 协商输出 $locale 的旧地址页与撤下页文案',
    async ({ locale, expectedHtmlLang, movedMarker, withdrawnMarker }) => {
      const moved = await renderMovedAlias({
        page: movedPage(),
        ctx: renderContext({ locale }),
      });
      expect(moved.ok).toBe(true);
      if (moved.ok) {
        expect(moved.value.html).toContain(expectedHtmlLang);
        expect(moved.value.html).toContain(movedMarker);
      }

      const withdrawn = await renderWithdrawn({
        page: withdrawnPage(),
        ctx: renderContext({ locale }),
      });
      expect(withdrawn.ok).toBe(true);
      if (withdrawn.ok) {
        expect(withdrawn.value.html).toContain(expectedHtmlLang);
        expect(withdrawn.value.html).toContain(withdrawnMarker);
      }
    },
  );
});
