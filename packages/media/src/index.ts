/**
 * @psb/media —— 图片派生流水线。
 *
 * 分层：L1，只允许依赖 L0 与第三方图像库（docs/architecture/packages.md §3、§5.3）。
 *
 * 职责边界（刻意不做的）：
 * - 不决定项目目录结构、不读写 `.lock`、不写 assets.json / manifest —— 那是 project-io。
 * - 不判断「哪些图该发布」—— 那是 compose。
 * - 不拼接诊断句子 —— 失败用带稳定错误码的 `MediaError` 抛出，由上层映射诊断 code。
 * - 只接收路径与元数据，返回纯数据；同一输入同一输出名（内容寻址）。
 */
export {
  MEDIA_ERROR_CODES,
  MediaError,
  abortedError,
  asMediaError,
  type MediaErrorCode,
  type MediaErrorOptions,
} from './errors.js';
export { isSha256Hex, sha256File, sha256Hex } from './hash.js';
export { type ImageFormat, type ImageMeta, type Orientation, readImageMeta } from './meta.js';
export {
  buildExifParamItems,
  extractImageExif,
  type ExifParamItem,
  type ExifSummary,
  type ExtractedImageExif,
} from './exif.js';
export {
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
  type VariantEncoding,
  type VariantFormat,
  type VariantNamingKind,
} from './formats.js';
export { type VariantPlan, type VariantPreset, planVariants } from './variants.js';
export { createWorkerPool, defaultConcurrency, type MediaWorkerPool } from './pool.js';
export {
  inspectVariant,
  renderVariants,
  type RenderedVariant,
  type RenderVariantsInput,
  type RenderVariantsResult,
  type VariantExpectation,
  type VariantFreshness,
  type VariantStaleReason,
} from './render.js';
