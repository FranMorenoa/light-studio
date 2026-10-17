import { rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MEDIA_ERROR_CODES } from '../../../packages/media/src/errors.js';
import { assetFileName, variantParamsDigest } from '../../../packages/media/src/formats.js';
import { sha256File } from '../../../packages/media/src/hash.js';
import { readImageMeta, type ImageMeta } from '../../../packages/media/src/meta.js';
import { createWorkerPool } from '../../../packages/media/src/pool.js';
import { inspectVariant, renderVariants } from '../../../packages/media/src/render.js';
import { planVariants, type VariantPlan } from '../../../packages/media/src/variants.js';

import { makeScratchDir, removeScratchDir, sharp, writeTestImage } from './helpers/scratch.js';

let scratch: string;
let source: string;
let sourceSha: string;
let sourceMeta: ImageMeta;
let plan: VariantPlan;

beforeAll(async () => {
  scratch = await makeScratchDir('render');
  source = path.join(scratch, 'source.jpg');
  await writeTestImage(source, { width: 800, height: 600 });
  sourceSha = await sha256File(source);
  sourceMeta = await readImageMeta(source);
  plan = planVariants(sourceMeta);
});

afterAll(async () => {
  await removeScratchDir(scratch);
});

describe('renderVariants', () => {
  it('生成 4 个派生文件并返回结构完整的结果', async () => {
    const outDir = path.join(scratch, 'out');
    const result = await renderVariants({ absPath: source, sha256: sourceSha, outDir }, plan);

    expect(result.variants.map((variant) => variant.fileName)).toEqual([
      assetFileName(sourceSha, 480, 'webp'),
      assetFileName(sourceSha, 480, 'avif'),
      assetFileName(sourceSha, 800, 'webp'),
      assetFileName(sourceSha, 800, 'avif'),
    ]);
    expect(result.cached).toBe(false);
    expect(result.paramsDigest).toBe(variantParamsDigest(plan.widths, plan.formats));

    for (const variant of result.variants) {
      expect(variant.cached).toBe(false);
      expect(variant.width).toBeLessThanOrEqual(sourceMeta.width);
      expect(variant.path).toBe(path.join(outDir, variant.fileName));
      expect(variant.bytes).toBeGreaterThan(0);
      expect((await stat(variant.path)).size).toBe(variant.bytes);
      expect(await sha256File(variant.path)).toBe(variant.sha256);
    }
    expect(result.variants[0]?.height).toBe(360);
    expect(result.variants[1]?.format).toBe('avif');
    expect(result.variants[2]?.width).toBe(800);
    expect(result.variants[2]?.height).toBe(600);
  });

  it('第二次调用全部命中缓存，不改写文件', async () => {
    const outDir = path.join(scratch, 'cached');
    const first = await renderVariants({ absPath: source, sha256: sourceSha, outDir }, plan);
    const firstMtimes = await Promise.all(
      first.variants.map(async (variant) => (await stat(variant.path)).mtimeMs),
    );

    const second = await renderVariants({ absPath: source, sha256: sourceSha, outDir }, plan);
    expect(second.cached).toBe(true);
    expect(second.variants.every((variant) => variant.cached)).toBe(true);
    const secondMtimes = await Promise.all(
      second.variants.map(async (variant) => (await stat(variant.path)).mtimeMs),
    );
    expect(secondMtimes).toEqual(firstMtimes);
  });

  it('缺一个派生文件时只重建该文件', async () => {
    const outDir = path.join(scratch, 'partial');
    const first = await renderVariants({ absPath: source, sha256: sourceSha, outDir }, plan);
    const removed = first.variants[1];
    if (removed === undefined) {
      throw new Error('派生结果缺少第二个变体');
    }
    await rm(removed.path);

    const second = await renderVariants({ absPath: source, sha256: sourceSha, outDir }, plan);
    expect(second.cached).toBe(false);
    expect(second.variants.map((variant) => variant.cached)).toEqual([true, false, true, true]);
  });

  it('项目内缓存命名只留宽度与扩展名', async () => {
    const outDir = path.join(scratch, 'public', sourceSha);
    const result = await renderVariants(
      { absPath: source, sha256: sourceSha, outDir, naming: 'public' },
      plan,
    );
    expect(result.variants.map((variant) => variant.fileName)).toEqual([
      '480.webp',
      '480.avif',
      '800.webp',
      '800.avif',
    ]);
  });

  it('传入并发池时结果一致', async () => {
    const outDir = path.join(scratch, 'pooled');
    const pool = createWorkerPool({ concurrency: 2 });
    const result = await renderVariants({ absPath: source, sha256: sourceSha, outDir }, plan, pool);
    await pool.drain();
    expect(result.variants).toHaveLength(4);
    expect(result.variants.every((variant) => variant.cached === false)).toBe(true);
  });

  it('已中止的 signal 报 MEDIA_ABORTED', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      renderVariants(
        { absPath: source, sha256: sourceSha, outDir: path.join(scratch, 'aborted') },
        plan,
        undefined,
        controller.signal,
      ),
    ).rejects.toMatchObject({ code: MEDIA_ERROR_CODES.aborted });
  });

  it('非法输入报 MEDIA_INVALID_INPUT', async () => {
    await expect(
      renderVariants(
        { absPath: source, sha256: 'not-a-sha', outDir: path.join(scratch, 'bad') },
        plan,
      ),
    ).rejects.toMatchObject({ code: MEDIA_ERROR_CODES.invalidInput });
    await expect(
      renderVariants({ absPath: '', sha256: sourceSha, outDir: path.join(scratch, 'bad') }, plan),
    ).rejects.toMatchObject({ code: MEDIA_ERROR_CODES.invalidInput });
  });
});

describe('inspectVariant', () => {
  it('识别可复用的派生文件', async () => {
    const file = path.join(scratch, 'inspect.webp');
    await sharp({
      create: { width: 100, height: 50, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .webp()
      .toFile(file);

    const freshness = await inspectVariant(file, {
      width: 100,
      format: 'webp',
      sourceWidth: 200,
      sourceHeight: 100,
    });
    expect(freshness).toMatchObject({ fresh: true, height: 50 });
    if (freshness.fresh) {
      expect(freshness.bytes).toBeGreaterThan(0);
    }
  });

  it('按原因区分缓存失效', async () => {
    const file = path.join(scratch, 'inspect-reasons.webp');
    await sharp({
      create: { width: 100, height: 50, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .webp()
      .toFile(file);
    const expectation = {
      width: 100,
      format: 'webp' as const,
      sourceWidth: 200,
      sourceHeight: 100,
    };

    expect(await inspectVariant(path.join(scratch, 'absent.webp'), expectation)).toEqual({
      fresh: false,
      reason: 'missing',
    });
    expect(await inspectVariant(file, { ...expectation, width: 200 })).toEqual({
      fresh: false,
      reason: 'width',
    });
    expect(await inspectVariant(file, { ...expectation, format: 'avif' })).toEqual({
      fresh: false,
      reason: 'format',
    });
    expect(
      await inspectVariant(file, { ...expectation, sourceWidth: 100, sourceHeight: 100 }),
    ).toEqual({ fresh: false, reason: 'aspect' });

    const empty = path.join(scratch, 'empty.webp');
    await writeFile(empty, '');
    expect(await inspectVariant(empty, expectation)).toEqual({ fresh: false, reason: 'empty' });

    const garbage = path.join(scratch, 'garbage.webp');
    await writeFile(garbage, 'not an image');
    expect(await inspectVariant(garbage, expectation)).toEqual({
      fresh: false,
      reason: 'unreadable',
    });
  });
});
