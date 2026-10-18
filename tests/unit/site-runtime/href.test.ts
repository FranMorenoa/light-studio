import { describe, expect, it } from 'vitest';

import { resolveHref } from '../../../packages/site-runtime/src/index.js';

const NO_BASE = '';

describe('resolveHref / §8 相对深度', () => {
  it.each([
    ['index.html', 'about/index.html', 'about/index.html'],
    ['about/index.html', 'index.html', '../index.html'],
    ['works/a/index.html', 'index.html', '../../index.html'],
    ['works/a/index.html', 'about/index.html', '../../about/index.html'],
  ])('from=%s to=%s → %s', (from, to, expected) => {
    expect(resolveHref({ from, to, basePath: NO_BASE })).toBe(expected);
  });

  it('相对结果为“当前目录本身”时回退到 ./<basename>，不返回空串', () => {
    expect(resolveHref({ from: 'about/index.html', to: 'about', basePath: NO_BASE })).toBe(
      './about',
    );
  });

  it('相对结果不以 / 开头、不含反斜杠、不出现 ./../', () => {
    const cases: [string, string][] = [
      ['works/a/index.html', 'index.html'],
      ['index.html', 'works/a/index.html'],
      ['about/index.html', 'about/index.html'],
      ['works/a/index.html', 'works/b/index.html'],
    ];
    for (const [from, to] of cases) {
      const href = resolveHref({ from, to, basePath: NO_BASE });
      expect(href.startsWith('/')).toBe(false);
      expect(href).not.toContain('\\');
      // `../../x` 合法，但不应出现 `./../` 这种「先往下再往上」的拼接痕迹。
      expect(href.startsWith('./../')).toBe(false);
    }
  });
});

describe('resolveHref / 外部链接原样返回', () => {
  it.each([
    'https://example.com/snow',
    'http://example.com',
    '//cdn.example.com/a.webp',
    'mailto:someone@example.com',
    'tel:+8613800000000',
    '#top',
  ])('%s 原样返回（basePath 非空也不改写）', (to) => {
    expect(resolveHref({ from: 'works/a/index.html', to, basePath: '/portfolio' })).toBe(to);
    expect(resolveHref({ from: 'works/a/index.html', to, basePath: '' })).toBe(to);
  });
});

describe('resolveHref / basePath 优先级', () => {
  it('basePath 非空时一律站根绝对路径，不做相对推导', () => {
    expect(
      resolveHref({ from: 'index.html', to: 'about/index.html', basePath: '/portfolio' }),
    ).toBe('/portfolio/about/index.html');
    expect(
      resolveHref({ from: 'works/a/index.html', to: 'about/index.html', basePath: '/portfolio' }),
    ).toBe('/portfolio/about/index.html');
  });

  it('to 的前导斜杠被去掉，basePath 的尾斜杠被去掉，不出现双斜杠', () => {
    expect(
      resolveHref({ from: 'index.html', to: '/about/index.html', basePath: '/portfolio/' }),
    ).toBe('/portfolio/about/index.html');
  });
});
