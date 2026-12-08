import { stat } from 'node:fs/promises';

import sharp, { type Metadata } from 'sharp';

import { MEDIA_ERROR_CODES, MediaError, asMediaError } from './errors.js';

/**
 * 输入图片格式。与 `docs/specs/data-model.md` §4 的 `Asset.mime` 一一对应：
 * 只接受 jpeg / png / webp / tiff / heic，其余（gif、svg、raw…）显式不支持。
 */
export type ImageFormat = 'jpeg' | 'png' | 'webp' | 'tiff' | 'heic';

/** EXIF 方向值 1–8（5–8 表示存储宽高与显示宽高互换）。 */
export type Orientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface ImageMeta {
  /** 原图绝对路径（media 只接收路径，不解释项目目录）。 */
  readonly absPath: string;
  readonly format: ImageFormat;
  /** 显示方向的宽（已按 EXIF 方向换算）。 */
  readonly width: number;
  /** 显示方向的高（已按 EXIF 方向换算）。 */
  readonly height: number;
  /** 存储方向（解码器实际字节布局）的宽，仅用于排查方向问题。 */
  readonly storageWidth: number;
  readonly storageHeight: number;
  readonly orientation: Orientation;
  readonly hasAlpha: boolean;
  /** 色彩空间字符串（libvips 原样返回，如 srgb / rgb16 / cmyk）。 */
  readonly space: string | undefined;
  /** 是否带 EXIF 块（详细相机参数摘要由 `extractImageExif` 提取）。 */
  readonly hasExif: boolean;
  /** 文件字节数。 */
  readonly bytes: number;
}

const ORIENTATIONS: readonly Orientation[] = [1, 2, 3, 4, 5, 6, 7, 8];

function isOrientation(value: number): value is Orientation {
  return ORIENTATIONS.includes(value as Orientation);
}

function toImageFormat(format: string | undefined, compression: string | undefined): ImageFormat {
  if (format === 'jpeg' || format === 'png' || format === 'webp' || format === 'tiff') {
    return format;
  }
  // HEIC 在 libvips 里是 heif 容器 + hevc 压缩；AVIF 是 heif + av1，不属于 Asset.mime。
  if (format === 'heif' && compression === 'hevc') {
    return 'heic';
  }
  throw new MediaError(
    MEDIA_ERROR_CODES.unsupportedFormat,
    `不支持的图片格式：${format ?? 'unknown'}${compression === undefined ? '' : `/${compression}`}`,
  );
}

/**
 * sharp 0.35 的错误不挂 code/errno，只能按 message 前缀区分
 * （实测：Input file is missing / unsupported image format / corrupt header）。
 */
function mapSharpReadError(error: unknown, absPath: string): MediaError {
  const message = error instanceof Error ? error.message : String(error);
  if (message.startsWith('Input file is missing')) {
    return new MediaError(MEDIA_ERROR_CODES.missingFile, `输入文件不存在：${absPath}`, {
      cause: error,
      path: absPath,
    });
  }
  if (message.includes('unsupported image format') || message.includes('Input Buffer is empty')) {
    return new MediaError(MEDIA_ERROR_CODES.unsupportedFormat, `不支持的图片格式（${absPath}）`, {
      cause: error,
      path: absPath,
    });
  }
  return new MediaError(MEDIA_ERROR_CODES.decodeFailed, `无法解码图片（${absPath}）：${message}`, {
    cause: error,
    path: absPath,
  });
}

/**
 * 只读文件元数据：格式、显示方向尺寸、方向值、alpha、色彩空间、是否带 EXIF、字节数。
 *
 * 不做 EXIF 标签解析（那由 `./exif.js` 的 `extractImageExif` 负责）；不做色彩空间转换；不写任何文件。
 * 文件不存在 → `MEDIA_MISSING_FILE`；能读但不是受支持图片 → `MEDIA_UNSUPPORTED_FORMAT`；
 * 读到了但解码失败 → `MEDIA_DECODE_FAILED`。
 */
export async function readImageMeta(absPath: string): Promise<ImageMeta> {
  let bytes: number;
  try {
    const info = await stat(absPath);
    if (!info.isFile()) {
      throw new MediaError(MEDIA_ERROR_CODES.invalidInput, `不是文件：${absPath}`, {
        path: absPath,
      });
    }
    bytes = info.size;
  } catch (error) {
    throw asMediaError(
      error,
      MEDIA_ERROR_CODES.ioFailed,
      `读取文件信息失败（${absPath}）`,
      absPath,
    );
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(absPath).metadata();
  } catch (error) {
    throw mapSharpReadError(error, absPath);
  }

  const storageWidth = metadata.width;
  const storageHeight = metadata.height;
  if (storageWidth === undefined || storageHeight === undefined) {
    throw new MediaError(MEDIA_ERROR_CODES.decodeFailed, `图片缺少宽高信息（${absPath}）`, {
      path: absPath,
    });
  }

  const rawOrientation = metadata.orientation ?? 1;
  const orientation = isOrientation(rawOrientation) ? rawOrientation : 1;
  // sharp 0.35 的 autoOrient 已按 EXIF 折算成显示方向尺寸；缺失时退回手动换算。
  const displayWidth =
    metadata.autoOrient?.width ?? (orientation >= 5 ? storageHeight : storageWidth);
  const displayHeight =
    metadata.autoOrient?.height ?? (orientation >= 5 ? storageWidth : storageHeight);

  return {
    absPath,
    format: toImageFormat(metadata.format, metadata.compression),
    width: displayWidth,
    height: displayHeight,
    storageWidth,
    storageHeight,
    orientation,
    hasAlpha: metadata.hasAlpha === true,
    space: metadata.space,
    hasExif: metadata.exif !== undefined,
    bytes,
  };
}
