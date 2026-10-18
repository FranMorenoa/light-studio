import { describe, expect, it } from 'vitest';

import { buildSrcset } from '../../../packages/site-runtime/src/index.js';

import { imageFile } from './fixtures.js';

const SIZES = '(min-width: 767px) 50vw, 100vw';

describe('buildSrcset / §3.2 档位', () => {
  it('按 w 升序输出（即使传入乱序也先排一次）', () => {
    const files = [imageFile(960), imageFile(480), imageFile(1440)];

    const attributes = buildSrcset({ files, sizes: SIZES });

    expect(attributes).toContain(
      '480w, assets/aaaaaaaaaaaa-960.webp 960w, assets/aaaaaaaaaaaa-1440.webp 1440w',
    );
    expect(attributes.indexOf('480w')).toBeLessThan(attributes.indexOf('1440w'));
  });

  it('包含 sizes 属性且与传入值一致', () => {
    const attributes = buildSrcset({ files: [imageFile(480)], sizes: SIZES });

    expect(attributes).toContain(`sizes="${SIZES}"`);
    expect(attributes.startsWith('srcset="')).toBe(true);
  });

  it('空 files 返回空串（调用方据此不输出该属性）', () => {
    expect(buildSrcset({ files: [], sizes: SIZES })).toBe('');
  });

  it('每个档位都带自己的 w，顺序以 files 的 w 为准而不是格式', () => {
    const files = [imageFile(1440, 'avif'), imageFile(480, 'webp'), imageFile(960, 'jpeg')];

    const attributes = buildSrcset({ files, sizes: SIZES });

    expect(attributes).toContain('-480.webp 480w');
    expect(attributes).toContain('-960.jpeg 960w');
    expect(attributes).toContain('-1440.avif 1440w');
  });
});
