import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MEDIA_ERROR_CODES, MediaError } from '../../../packages/media/src/errors.js';
import { readImageMeta } from '../../../packages/media/src/meta.js';

import { makeScratchDir, removeScratchDir, writeTestImage } from './helpers/scratch.js';

let scratch: string;

beforeAll(async () => {
  scratch = await makeScratchDir('meta');
});

afterAll(async () => {
  await removeScratchDir(scratch);
});

async function expectMediaError(promise: Promise<unknown>, code: string): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(MediaError);
    expect((error as MediaError).code).toBe(code);
    return;
  }
  throw new Error('预期抛出 MediaError，但调用成功返回');
}

describe('readImageMeta', () => {
  it('读取 jpeg 的格式、显示尺寸与字节数', async () => {
    const file = path.join(scratch, 'plain.jpg');
    await writeTestImage(file, { width: 600, height: 400 });

    const meta = await readImageMeta(file);
    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBe(600);
    expect(meta.height).toBe(400);
    expect(meta.storageWidth).toBe(600);
    expect(meta.storageHeight).toBe(400);
    expect(meta.orientation).toBe(1);
    expect(meta.hasAlpha).toBe(false);
    expect(meta.hasExif).toBe(false);
    expect(meta.bytes).toBeGreaterThan(0);
    expect(meta.absPath).toBe(file);
  });

  it('读取 png', async () => {
    const file = path.join(scratch, 'plain.png');
    await writeTestImage(file, { width: 100, height: 50, format: 'png' });

    const meta = await readImageMeta(file);
    expect(meta.format).toBe('png');
    expect(meta.width).toBe(100);
    expect(meta.height).toBe(50);
    expect(meta.space).toBe('srgb');
  });

  it('EXIF 方向 6 交换显示宽高，存储宽高保持不变', async () => {
    const file = path.join(scratch, 'rotated.jpg');
    await writeTestImage(file, { width: 100, height: 60, orientation: 6 });

    const meta = await readImageMeta(file);
    expect(meta.orientation).toBe(6);
    expect(meta.storageWidth).toBe(100);
    expect(meta.storageHeight).toBe(60);
    expect(meta.width).toBe(60);
    expect(meta.height).toBe(100);
    expect(meta.hasExif).toBe(true);
  });

  it('文件不存在 → MEDIA_MISSING_FILE', async () => {
    await expectMediaError(
      readImageMeta(path.join(scratch, 'nope.jpg')),
      MEDIA_ERROR_CODES.missingFile,
    );
  });

  it('不是图片 → MEDIA_UNSUPPORTED_FORMAT', async () => {
    const file = path.join(scratch, 'not-an-image.txt');
    await writeFile(file, '这不是图片', 'utf8');
    await expectMediaError(readImageMeta(file), MEDIA_ERROR_CODES.unsupportedFormat);
  });

  it('截断的 png → MEDIA_DECODE_FAILED', async () => {
    const file = path.join(scratch, 'truncated.png');
    await writeFile(file, Buffer.from('\x89PNG\r\n\x1a\nbroken', 'binary'));
    await expectMediaError(readImageMeta(file), MEDIA_ERROR_CODES.decodeFailed);
  });

  it('目录不是输入文件 → MEDIA_INVALID_INPUT', async () => {
    await expectMediaError(readImageMeta(scratch), MEDIA_ERROR_CODES.invalidInput);
  });
});
