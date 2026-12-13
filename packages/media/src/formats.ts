import { MEDIA_ERROR_CODES, MediaError } from './errors.js';
import { sha256Hex } from './hash.js';
import { normalizeProtectionForDigest, type VariantProtectionConfig } from './protection.js';

/**
 * 派生参数的唯一常量表（调参只改这里）。
 *
 * 契约依据（docs/specs/build-output.md §7，已冻结）：
 * - 档位 `480 / 960 / 1440 / 2160`，外加「不超过原宽的原尺寸档」，`maxWidth` 默认 2560；
 * - 主格式 `webp` + `avif`，`jpeg` 仅在 `preset.legacyJpeg === true` 时生成；
 * - 每张图最多 4 档，命名 `<sha256 前 12 位>-<w>.<ext>`（dist），项目缓存另用 `<w>.<ext>`。
 *
 * 质量/effort 数值是本包的技术默认值（契约没有写死质量），集中在这里便于以后调；
 * 调完要递增 `VARIANT_ENCODER_VERSION`，让上层知道旧缓存应按新参数重建（缓存可全删）。
 */

/** 固定档位表，升序。 */
export const VARIANT_WIDTHS = [480, 960, 1440, 2160] as const;

/** 最高档位上限（像素），也是 `preset.maxWidth` 的默认值与硬上限。 */
export const DEFAULT_MAX_WIDTH = 2560;

/** 编码参数版本：编码表一改就 +1，上层据此判断旧派生缓存是否该清。 */
export const VARIANT_ENCODER_VERSION = 1;

export type VariantFormat = 'avif' | 'webp' | 'jpeg';

/** 顺时针无损旋转角度（0 / 90 / 180 / 270，缺省 0，原片 100% 只读，ADR-0104 / D-305）。 */
export type VariantRotation = 0 | 90 | 180 | 270;

export function normalizeVariantRotation(rotation: VariantRotation | undefined): VariantRotation {
  if (rotation === undefined || rotation === 0) {
    return 0;
  }
  if (rotation === 90 || rotation === 180 || rotation === 270) {
    return rotation;
  }
  throw new MediaError(
    MEDIA_ERROR_CODES.invalidInput,
    `rotation 必须是 0 | 90 | 180 | 270：${String(rotation)}`,
  );
}

export interface VariantEncoding {
  readonly quality: number;
  readonly effort?: number;
  readonly mozjpeg?: boolean;
  readonly progressive?: boolean;
}

/** 编码参数表：sharp 的 avif / webp / jpeg 输出参数。 */
export const VARIANT_ENCODINGS = {
  avif: { quality: 55, effort: 4 },
  webp: { quality: 82, effort: 4 },
  jpeg: { quality: 82, mozjpeg: true, progressive: true },
} as const satisfies Record<VariantFormat, VariantEncoding>;

/** 默认格式顺序：主格式 webp 在前，avif 其次，legacyJpeg 最后。 */
export function formatsFor(preset: { legacyJpeg?: boolean } = {}): VariantFormat[] {
  return preset.legacyJpeg === true ? ['webp', 'avif', 'jpeg'] : ['webp', 'avif'];
}

/**
 * 派生参数摘要：宽度档、格式、编码参数、版本号、可选图片保护参数与可选顺时针旋转角度的规范序列化结果。
 *
 * 未启用任何水印/底框保护且 `rotation` 为 0（或省略）时，保持与既往版本逐字节一致的哈希输出；
 * 一旦启用或变更保护参数或旋转角度，摘要立即变化并触发缓存失效重建。
 */
export function variantParamsDigest(
  widths: readonly number[],
  formats: readonly VariantFormat[],
  protection?: VariantProtectionConfig,
  rotation?: VariantRotation,
): string {
  const normalizedProtection = normalizeProtectionForDigest(protection);
  const normalizedRotation = normalizeVariantRotation(rotation);
  const payload: Record<string, unknown> = {
    version: VARIANT_ENCODER_VERSION,
    widths,
    formats,
    encodings: VARIANT_ENCODINGS,
    ...(normalizedProtection === null ? {} : { protection: normalizedProtection }),
    ...(normalizedRotation === 0 ? {} : { rotation: normalizedRotation }),
  };
  return sha256Hex(new TextEncoder().encode(JSON.stringify(payload)));
}

/**
 * 派生侧车保护与旋转参数摘要（不含 widths 数组，避免首档缩略图与全档补齐互相击穿缓存）。
 */
export function protectionParamsDigest(
  protection?: VariantProtectionConfig,
  rotation?: VariantRotation,
): string {
  const normalizedProtection = normalizeProtectionForDigest(protection);
  const normalizedRotation = normalizeVariantRotation(rotation);
  const payload: Record<string, unknown> = {
    version: VARIANT_ENCODER_VERSION,
    encodings: VARIANT_ENCODINGS,
    protection: normalizedProtection,
    ...(normalizedRotation === 0 ? {} : { rotation: normalizedRotation }),
  };
  return sha256Hex(new TextEncoder().encode(JSON.stringify(payload)));
}

function requirePositiveInteger(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new MediaError(MEDIA_ERROR_CODES.invalidInput, `${label} 必须是正整数：${value}`);
  }
}

/** 校验并返回 `<sha12>` 前缀（要求小写 64 位十六进制）。 */
export function sha12Of(sha256: string): string {
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    throw new MediaError(
      MEDIA_ERROR_CODES.invalidInput,
      `sha256 必须是 64 位小写十六进制：${sha256}`,
    );
  }
  return sha256.slice(0, 12);
}

/**
 * dist 产物文件名：`<sha256 前 12 位>-<w>.<ext>`（docs/specs/build-output.md §7）。
 * 同一输入同一参数得到同一文件名；改名规则变化属于契约变更，不在这里悄悄改。
 */
export function assetFileName(sha256: string, width: number, format: VariantFormat): string {
  requirePositiveInteger(width, 'width');
  return `${sha12Of(sha256)}-${width}.${format}`;
}

/**
 * 项目内派生缓存文件名：`<w>.<ext>`。
 * 契约里缓存目录已带全量 sha256（docs/specs/project-layout.md §5：`assets/public/<sha256>/`），
 * 所以文件名只留宽度与扩展名；dist 用 `assetFileName`，两套命名不要混用。
 */
export function publicVariantFileName(width: number, format: VariantFormat): string {
  requirePositiveInteger(width, 'width');
  return `${width}.${format}`;
}

/** 落位类型：dist 产物（`<sha12>-<w>.<ext>`）或项目内缓存（`<w>.<ext>`）。 */
export type VariantNamingKind = 'dist' | 'public';

export function variantFileName(
  sha256: string,
  width: number,
  format: VariantFormat,
  kind: VariantNamingKind = 'dist',
): string {
  return kind === 'public'
    ? publicVariantFileName(width, format)
    : assetFileName(sha256, width, format);
}
