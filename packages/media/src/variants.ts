import { MEDIA_ERROR_CODES, MediaError } from './errors.js';
import {
  DEFAULT_MAX_WIDTH,
  VARIANT_ENCODER_VERSION,
  VARIANT_WIDTHS,
  formatsFor,
  type VariantFormat,
} from './formats.js';
import type { ImageMeta } from './meta.js';

/** 派生预设：最高档上限与是否生成 legacyJpeg。 */
export interface VariantPreset {
  /** 最高档上限，默认 2560，且不允许超过 2560（用户目标：4 档宽度上限 ≤2560）。 */
  readonly maxWidth?: number;
  /** 是否为旧浏览器额外生成 jpeg（默认 false）。 */
  readonly legacyJpeg?: boolean;
}

export interface VariantPlan {
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  /** 升序、唯一、不放大；最多 4 个宽度。 */
  readonly widths: readonly number[];
  readonly formats: readonly VariantFormat[];
  readonly maxWidth: number;
  readonly encoderVersion: number;
}

function normalizeMaxWidth(value: number | undefined): number {
  if (value === undefined) {
    return DEFAULT_MAX_WIDTH;
  }
  if (!Number.isInteger(value) || value <= 0) {
    throw new MediaError(MEDIA_ERROR_CODES.invalidInput, `maxWidth 必须是正整数：${value}`);
  }
  return Math.min(value, DEFAULT_MAX_WIDTH);
}

/**
 * 计算一张原图的派生档位。
 *
 * 契约（docs/specs/build-output.md §7）同时要求「固定档位 480/960/1440/2160 外加
 * 不超过原宽的原尺寸档」和「每张图最多 4 档」，两者相加会得到 5 个宽度。本实现取
 * **4 档预算优先**：最高档恒为 `cap = min(原宽, maxWidth, 2560)`；比 cap 小的固定档
 * 中保留最小的 3 个，cap 落在 2160–2560 之间时舍掉 2160（与 cap 相差不到 19%，
 * 体积却明显更大）。此口径已作为待拍板项上报。
 *
 * 例：原宽 3000 → 480/960/1440/2560；1200 → 480/960/1200；400 → 400；
 * maxWidth=1600 → 480/960/1440/1600。只缩放不裁切，宽度永不放大。
 */
export function planVariants(meta: ImageMeta, preset: VariantPreset = {}): VariantPlan {
  if (!Number.isInteger(meta.width) || meta.width <= 0) {
    throw new MediaError(MEDIA_ERROR_CODES.invalidInput, `原图宽度非法：${meta.width}`);
  }
  const maxWidth = normalizeMaxWidth(preset.maxWidth);
  const cap = Math.min(meta.width, maxWidth);
  const below = VARIANT_WIDTHS.filter((width) => width < cap);
  const kept = below.length > 3 ? below.slice(0, 3) : below;
  const widths = [...new Set([...kept, cap])].sort((left, right) => left - right);

  return {
    sourceWidth: meta.width,
    sourceHeight: meta.height,
    widths,
    formats: formatsFor(preset),
    maxWidth,
    encoderVersion: VARIANT_ENCODER_VERSION,
  };
}
