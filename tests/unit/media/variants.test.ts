import { describe, expect, it } from 'vitest';

import { MEDIA_ERROR_CODES, MediaError } from '../../../packages/media/src/errors.js';
import {
  DEFAULT_MAX_WIDTH,
  VARIANT_ENCODINGS,
  VARIANT_ENCODER_VERSION,
  VARIANT_WIDTHS,
  assetFileName,
  formatsFor,
  publicVariantFileName,
  sha12Of,
  variantFileName,
  variantParamsDigest,
} from '../../../packages/media/src/formats.js';
import type { ImageMeta } from '../../../packages/media/src/meta.js';
import { planVariants } from '../../../packages/media/src/variants.js';

const SHA = '0123456789abcdef'.repeat(4);

function metaOf(width: number, height: number): ImageMeta {
  return {
    absPath: 'E:/fake/source.jpg',
    format: 'jpeg',
    width,
    height,
    storageWidth: width,
    storageHeight: height,
    orientation: 1,
    hasAlpha: false,
    space: 'srgb',
    hasExif: false,
    bytes: 1,
  };
}

function expectMediaError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(MediaError);
    expect((error as MediaError).code).toBe(code);
    return;
  }
  throw new Error('预期抛出 MediaError，但函数正常返回');
}

describe('planVariants', () => {
  it('大图固定 4 档，最高档被原宽与 2560 双重限制', () => {
    const plan = planVariants(metaOf(3000, 2000));
    expect(plan.widths).toEqual([480, 960, 1440, 2560]);
    expect(plan.widths).toHaveLength(4);
    expect(Math.max(...plan.widths)).toBeLessThanOrEqual(DEFAULT_MAX_WIDTH);
  });

  it('原宽低于最高档时补一个原尺寸档', () => {
    expect(planVariants(metaOf(1200, 800)).widths).toEqual([480, 960, 1200]);
    expect(planVariants(metaOf(2160, 1000)).widths).toEqual([480, 960, 1440, 2160]);
    expect(planVariants(metaOf(5000, 1000), { maxWidth: 1600 }).widths).toEqual([
      480, 960, 1440, 1600,
    ]);
  });

  it('小图只保留不超过原宽的档位，不放大', () => {
    expect(planVariants(metaOf(400, 300)).widths).toEqual([400]);
    expect(planVariants(metaOf(1, 1)).widths).toEqual([1]);
    for (const width of [1, 200, 479, 480, 600, 960, 1200, 1441, 2199, 2560, 4000]) {
      const plan = planVariants(metaOf(width, 100));
      for (const variantWidth of plan.widths) {
        expect(variantWidth).toBeLessThanOrEqual(width);
        expect(variantWidth).toBeLessThanOrEqual(DEFAULT_MAX_WIDTH);
      }
      expect(plan.widths.length).toBeLessThanOrEqual(4);
      expect(new Set(plan.widths).size).toBe(plan.widths.length);
      expect([...plan.widths].sort((left, right) => left - right)).toEqual(plan.widths);
    }
  });

  it('maxWidth 超过 2560 被钳制，非法值报错', () => {
    expect(planVariants(metaOf(5000, 100)).widths).toEqual([480, 960, 1440, 2560]);
    expect(planVariants(metaOf(5000, 100), { maxWidth: 3000 }).maxWidth).toBe(2560);
    for (const maxWidth of [0, -1, 1.5, Number.NaN]) {
      expectMediaError(
        () => planVariants(metaOf(1000, 100), { maxWidth }),
        MEDIA_ERROR_CODES.invalidInput,
      );
    }
  });

  it('原图宽高非法报错', () => {
    for (const width of [0, -1, 1.5]) {
      expectMediaError(() => planVariants(metaOf(width, 100)), MEDIA_ERROR_CODES.invalidInput);
    }
  });

  it('格式默认 webp+avif，legacyJpeg 才追加 jpeg', () => {
    expect(planVariants(metaOf(1000, 100)).formats).toEqual(['webp', 'avif']);
    expect(planVariants(metaOf(1000, 100), { legacyJpeg: true }).formats).toEqual([
      'webp',
      'avif',
      'jpeg',
    ]);
    expect(formatsFor()).toEqual(['webp', 'avif']);
    expect(formatsFor({ legacyJpeg: false })).toEqual(['webp', 'avif']);
  });

  it('plan 带上原始尺寸、maxWidth 与编码器版本', () => {
    const plan = planVariants(metaOf(1200, 900));
    expect(plan.sourceWidth).toBe(1200);
    expect(plan.sourceHeight).toBe(900);
    expect(plan.maxWidth).toBe(DEFAULT_MAX_WIDTH);
    expect(plan.encoderVersion).toBe(VARIANT_ENCODER_VERSION);
  });
});

describe('常量表', () => {
  it('固定档位升序且都不超过 2560', () => {
    expect([...VARIANT_WIDTHS]).toEqual([480, 960, 1440, 2160]);
    for (const width of VARIANT_WIDTHS) {
      expect(width).toBeLessThanOrEqual(DEFAULT_MAX_WIDTH);
    }
  });

  it('三种格式都有集中的质量参数', () => {
    expect(VARIANT_ENCODINGS.webp.quality).toBeGreaterThan(0);
    expect(VARIANT_ENCODINGS.avif.quality).toBeGreaterThan(0);
    expect(VARIANT_ENCODINGS.jpeg.mozjpeg).toBe(true);
    expect(VARIANT_ENCODINGS.jpeg.progressive).toBe(true);
  });
});

describe('内容寻址命名', () => {
  it('dist 文件名是 sha 前 12 位 + 宽度 + 扩展名', () => {
    expect(assetFileName(SHA, 480, 'webp')).toBe('0123456789ab-480.webp');
    expect(sha12Of(SHA)).toBe('0123456789ab');
    expect(variantFileName(SHA, 480, 'avif')).toBe('0123456789ab-480.avif');
  });

  it('项目缓存文件名只留宽度与扩展名', () => {
    expect(publicVariantFileName(960, 'jpeg')).toBe('960.jpeg');
    expect(variantFileName(SHA, 960, 'webp', 'public')).toBe('960.webp');
  });

  it('同一输入同一参数得到同一文件名', () => {
    expect(assetFileName(SHA, 1440, 'webp')).toBe(assetFileName(SHA, 1440, 'webp'));
    expect(assetFileName(SHA, 1440, 'webp')).not.toBe(assetFileName(SHA, 1441, 'webp'));
  });

  it('非法 sha256 或宽度报错', () => {
    expectMediaError(() => assetFileName('abc', 480, 'webp'), MEDIA_ERROR_CODES.invalidInput);
    expectMediaError(
      () => assetFileName(SHA.toUpperCase(), 480, 'webp'),
      MEDIA_ERROR_CODES.invalidInput,
    );
    expectMediaError(() => assetFileName(SHA, 0, 'webp'), MEDIA_ERROR_CODES.invalidInput);
    expectMediaError(() => publicVariantFileName(-1, 'webp'), MEDIA_ERROR_CODES.invalidInput);
  });
});

describe('variantParamsDigest', () => {
  it('参数相同则摘要稳定，参数变化则摘要不同', () => {
    const base = variantParamsDigest([480, 960], ['webp', 'avif']);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(variantParamsDigest([480, 960], ['webp', 'avif'])).toBe(base);
    expect(variantParamsDigest([480, 1440], ['webp', 'avif'])).not.toBe(base);
    expect(variantParamsDigest([480, 960], ['webp', 'avif', 'jpeg'])).not.toBe(base);
    expect(VARIANT_ENCODER_VERSION).toBeGreaterThanOrEqual(1);
  });
});
