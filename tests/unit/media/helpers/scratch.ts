import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { makeOutsideRepoDir } from '../../../support/scene.js';

/**
 * 测试辅助：解析 pnpm 严格模式下装在 @psb/media 里的 sharp，并现场生成小图。
 *
 * 测试文件不在 packages/media 的依赖范围里，`import 'sharp'` 会解析失败；
 * 用 media 包的 package.json 作为起点创建 require，运行时验证过可行。
 * 产物只写 tests/.tmp/（已 gitignore），不提交任何真实照片。
 */
const MEDIA_PACKAGE_JSON = fileURLToPath(
  new URL('../../../../packages/media/package.json', import.meta.url),
);

export interface SharpOutputInfo {
  readonly width: number;
  readonly height: number;
  readonly format: string;
  readonly size: number;
}

export interface SharpMetadata {
  readonly width?: number;
  readonly height?: number;
  readonly format?: string;
  readonly compression?: string;
  readonly orientation?: number;
  readonly autoOrient?: { readonly width: number; readonly height: number };
}

export interface SharpRawBufferResult {
  readonly data: Buffer;
  readonly info: {
    readonly width: number;
    readonly height: number;
    readonly channels: number;
  };
}

export interface SharpImage {
  jpeg(options?: { quality?: number }): SharpImage;
  png(): SharpImage;
  webp(options?: { quality?: number }): SharpImage;
  avif(options?: { quality?: number }): SharpImage;
  withMetadata(options?: { orientation?: number }): SharpImage;
  resize(options: { width: number }): SharpImage;
  rotate(): SharpImage;
  removeAlpha(): SharpImage;
  raw(): SharpImage;
  toBuffer(): Promise<Buffer>;
  toBuffer(options: { resolveWithObject: true }): Promise<SharpRawBufferResult>;
  toFile(filePath: string): Promise<SharpOutputInfo>;
  metadata(): Promise<SharpMetadata>;
}

export interface SharpFactory {
  (input: unknown, options?: unknown): SharpImage;
  readonly versions: Record<string, string>;
}

const requireFromMedia = createRequire(MEDIA_PACKAGE_JSON);
export const sharp = requireFromMedia('sharp') as unknown as SharpFactory;

/** 在系统临时目录的 `psb-tests/media-<label>-*` 下建唯一目录，测试结束后由调用方删除。 */
export async function makeScratchDir(label: string): Promise<string> {
  return makeOutsideRepoDir(`media-${label}`);
}

/**
 * 删除临时目录。Windows 上 sharp/libvips 释放文件句柄比 Promise 晚，或杀毒软件
 * 短暂占用，删除可能报 EBUSY/EPERM；临时目录已在 tests/.tmp/ 下被 gitignore，
 * 清理失败不影响测试结论，也不要让 afterAll 超时。
 */
export async function removeScratchDir(dir: string): Promise<void> {
  try {
    await rm(dir, { recursive: true, force: true, maxRetries: 2, retryDelay: 50 });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'EBUSY' && code !== 'EPERM') {
      throw error;
    }
  }
}

export interface TestImageOptions {
  readonly width: number;
  readonly height: number;
  readonly format?: 'jpeg' | 'png';
  /** 写成 EXIF 方向（1–8）；只对 jpeg 有意义。 */
  readonly orientation?: number;
}

/** 现场生成一张小图，不提交任何照片素材。 */
export async function writeTestImage(absPath: string, options: TestImageOptions): Promise<void> {
  let image = sharp({
    create: {
      width: options.width,
      height: options.height,
      channels: 3,
      background: { r: 118, g: 82, b: 48 },
    },
  });
  if (options.orientation !== undefined) {
    image = image.withMetadata({ orientation: options.orientation });
  }
  image = options.format === 'png' ? image.png() : image.jpeg({ quality: 90 });
  await image.toFile(absPath);
}
