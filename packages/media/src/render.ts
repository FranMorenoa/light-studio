import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';

import sharp, { type Metadata, type OutputInfo, type Sharp } from 'sharp';

import { MEDIA_ERROR_CODES, MediaError, abortedError, asMediaError } from './errors.js';
import {
  VARIANT_ENCODINGS,
  protectionParamsDigest,
  sha12Of,
  variantFileName,
  variantParamsDigest,
  type VariantFormat,
  type VariantNamingKind,
} from './formats.js';
import { sha256File } from './hash.js';
import { decodeHeicToRgba, inspectIsobmffBrand } from './heic.js';
import type { Orientation } from './meta.js';
import type { MediaWorkerPool } from './pool.js';
import {
  applyProtectionTransform,
  computeExpectedVariantHeight,
  hasActiveProtection,
  type VariantProtectionConfig,
} from './protection.js';
import { detectRawFormat, extractRawPreview } from './raw.js';
import type { VariantPlan } from './variants.js';

/** 渲染输入：只给绝对路径、已算好的原图 sha256、输出目录、命名口径与可选无损保护。 */
export interface RenderVariantsInput {
  /** 原图绝对路径（media 不解释项目目录）。 */
  readonly absPath: string;
  /** 原图内容指纹（sha256File 的结果，由调用方先算好）。 */
  readonly sha256: string;
  /** 派生文件输出目录（dist 的 assets/ 或项目缓存目录），media 只往里写，不清理。 */
  readonly outDir: string;
  /** 命名口径：dist 用 `<sha12>-<w>.<ext>`，项目缓存用 `<w>.<ext>`。默认 dist。 */
  readonly naming?: VariantNamingKind;
  /** 可选水印与 EXIF 底框保护配置；只作用于派生文件，绝不修改原片。 */
  readonly protection?: VariantProtectionConfig;
}

/** 一个派生文件的结果。 */
export interface RenderedVariant {
  /** 落盘绝对路径。 */
  readonly path: string;
  readonly fileName: string;
  readonly width: number;
  readonly height: number;
  readonly format: VariantFormat;
  readonly bytes: number;
  /** 编码后字节的 sha256（不是原图哈希），用于 verify 检测写入损坏。 */
  readonly sha256: string;
  /** true 表示命中已有文件、没有重新编码。 */
  readonly cached: boolean;
}

export interface RenderVariantsResult {
  /** 按宽度升序；同一宽度按 plan.formats 顺序（webp、avif、jpeg）。 */
  readonly variants: readonly RenderedVariant[];
  /** 本次参数表摘要，供上层写进构建记录；参数表变更时据此决定是否清缓存。 */
  readonly paramsDigest: string;
  /** 全部命中已有文件时为 true。 */
  readonly cached: boolean;
}

/** 缓存不命中的原因，便于上层决定是清目录还是只记日志。 */
export type VariantStaleReason =
  'missing' | 'empty' | 'unreadable' | 'format' | 'width' | 'aspect' | 'params';

export type VariantFreshness =
  | { readonly fresh: true; readonly height: number; readonly bytes: number }
  | { readonly fresh: false; readonly reason: VariantStaleReason };

export interface VariantExpectation {
  readonly width: number;
  readonly format: VariantFormat;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  /** 若包含 EXIF 底框扩展高度等非单纯等比场景，可显式给出期望高度。 */
  readonly expectedHeight?: number;
  /** 若调用方启用了摘要侧车校验，传入期望摘要与磁盘已记录摘要。 */
  readonly expectedDigest?: string;
  readonly actualDigest?: string | null;
}

function isEnoent(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'ENOENT'
  );
}

function detectFormat(metadata: Metadata): VariantFormat | undefined {
  if (metadata.format === 'webp' || metadata.format === 'jpeg') {
    return metadata.format;
  }
  // libvips 把 AVIF 报告成 heif + av1 压缩；sharp 的 Metadata.format 里没有 'avif'。
  if (metadata.format === 'heif' && metadata.compression === 'av1') {
    return 'avif';
  }
  return undefined;
}

/**
 * 判断一个已存在的派生文件能不能直接复用。
 *
 * 这里只承诺**路径即参数**能表达的三件事：身份（文件名里的 sha12 / 目录名）、宽度、
 * 格式，外加「只缩放不裁切」推出的比例。编码质量/effort/libvips 版本无法从文件反推，
 * 所以参数表一改必须靠 `VARIANT_ENCODER_VERSION` 让上层清缓存（契约允许整目录删除重建）。
 */
export async function inspectVariant(
  absPath: string,
  expected: VariantExpectation,
): Promise<VariantFreshness> {
  if (expected.expectedDigest !== undefined && expected.actualDigest !== expected.expectedDigest) {
    return { fresh: false, reason: 'params' };
  }
  let info;
  try {
    info = await stat(absPath);
  } catch (error) {
    if (isEnoent(error)) {
      return { fresh: false, reason: 'missing' };
    }
    throw asMediaError(
      error,
      MEDIA_ERROR_CODES.ioFailed,
      `读取派生文件信息失败（${absPath}）`,
      absPath,
    );
  }
  if (!info.isFile() || info.size === 0) {
    return { fresh: false, reason: 'empty' };
  }

  let metadata: Metadata;
  try {
    // 缓冲输入：sharp 对路径输入持惰性 mmap，实例到 GC 才释放句柄——Windows 上
    // 调用方（导入/后台补全）刚写完的派生图会因此被本进程滞留几百毫秒到不确定
    // 久，git clean / rm 撞 EINVAL/EBUSY（性能批 2026-10-26 实测根因）。
    metadata = await sharp(await readFile(absPath)).metadata();
  } catch {
    // 文件在但解不开：当损坏处理，重新编码覆盖。
    return { fresh: false, reason: 'unreadable' };
  }

  if (detectFormat(metadata) !== expected.format) {
    return { fresh: false, reason: 'format' };
  }
  if (metadata.width !== expected.width) {
    return { fresh: false, reason: 'width' };
  }
  const expectedHeight =
    expected.expectedHeight ??
    Math.round((expected.width * expected.sourceHeight) / expected.sourceWidth);
  if (metadata.height === undefined || Math.abs(metadata.height - expectedHeight) > 1) {
    return { fresh: false, reason: 'aspect' };
  }
  return { fresh: true, height: metadata.height, bytes: info.size };
}

type PreparedSource =
  | {
      readonly kind: 'raw-rgba';
      readonly width: number;
      readonly height: number;
      readonly rgba: Buffer;
    }
  | {
      readonly kind: 'raw-preview';
      readonly jpeg: Buffer;
      readonly previewOrientation: Orientation;
      readonly containerOrientation: Orientation;
    }
  | {
      readonly kind: 'sharp-buffer';
      readonly bytes: Buffer;
    };

async function prepareSource(absPath: string): Promise<PreparedSource> {
  let bytes: Buffer;
  try {
    bytes = await readFile(absPath);
  } catch (error) {
    throw asMediaError(error, MEDIA_ERROR_CODES.ioFailed, `读取原图失败（${absPath}）`, absPath);
  }

  const brand = inspectIsobmffBrand(bytes);
  if (brand === 'avif') {
    throw new MediaError(
      MEDIA_ERROR_CODES.unsupportedFormat,
      `不支持的图片格式：avif（${absPath}）`,
      {
        path: absPath,
      },
    );
  }
  if (brand === 'heic') {
    const decoded = await decodeHeicToRgba(bytes, absPath);
    return {
      kind: 'raw-rgba',
      width: decoded.width,
      height: decoded.height,
      rgba: decoded.rgba,
    };
  }

  const rawFormat = detectRawFormat(bytes, absPath);
  if (rawFormat !== null) {
    const preview = await extractRawPreview(bytes, rawFormat, absPath);
    return {
      kind: 'raw-preview',
      jpeg: preview.jpeg,
      previewOrientation: preview.previewOrientation,
      containerOrientation: preview.containerOrientation,
    };
  }

  return { kind: 'sharp-buffer', bytes };
}

function applyManualOrientation(pipeline: Sharp, orientation: Orientation): Sharp {
  // sharp 内部对同一实例会先执行 flip/flop 再执行 rotate；5/7 经实测与 EXIF 自动旋正逐像素等价。
  switch (orientation) {
    case 1:
      return pipeline;
    case 2:
      return pipeline.flop();
    case 3:
      return pipeline.rotate(180);
    case 4:
      return pipeline.flip();
    case 5:
      return pipeline.rotate(270).flop();
    case 6:
      return pipeline.rotate(90);
    case 7:
      return pipeline.rotate(90).flop();
    case 8:
      return pipeline.rotate(270);
  }
}

function createPipeline(source: PreparedSource, width: number): Sharp {
  // 只给 width、不传 height：保持比例，不裁切；
  // keepIccProfile() 保留原色彩空间，不转 sRGB（契约 C-11 保色）。
  // 不调用 withMetadata：EXIF/GPS 默认被剥离，不把作者隐私带进产物。
  switch (source.kind) {
    case 'raw-rgba':
      // libheif 已应用 irot/imir，不能再次调用 rotate()。
      return sharp(source.rgba, {
        raw: {
          width: source.width,
          height: source.height,
          channels: 4,
        },
      })
        .resize({ width, withoutEnlargement: true })
        .keepIccProfile();
    case 'raw-preview': {
      const oriented =
        source.previewOrientation !== 1
          ? sharp(source.jpeg).rotate()
          : applyManualOrientation(sharp(source.jpeg), source.containerOrientation);
      return oriented.resize({ width, withoutEnlargement: true }).keepIccProfile();
    }
    case 'sharp-buffer':
      // 缓冲输入（同 inspectVariant 的理由）：路径输入的 mmap 句柄要等 GC，
      // 调用方删目录会撞 EINVAL/EBUSY。
      return sharp(source.bytes)
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .keepIccProfile();
  }
}

async function encodeToFile(
  source: PreparedSource,
  tmpPath: string,
  width: number,
  format: VariantFormat,
  protection?: VariantProtectionConfig,
): Promise<OutputInfo> {
  let pipeline = createPipeline(source, width);
  if (hasActiveProtection(protection)) {
    const { data, info } = await pipeline.png({ compressionLevel: 0 }).toBuffer({
      resolveWithObject: true,
    });
    const transformed = await applyProtectionTransform(data, info.width, info.height, protection);
    pipeline = transformed.pipeline;
  }
  switch (format) {
    case 'webp':
      return pipeline
        .webp({
          quality: VARIANT_ENCODINGS.webp.quality,
          effort: VARIANT_ENCODINGS.webp.effort,
        })
        .toFile(tmpPath);
    case 'avif':
      return pipeline
        .avif({
          quality: VARIANT_ENCODINGS.avif.quality,
          effort: VARIANT_ENCODINGS.avif.effort,
        })
        .toFile(tmpPath);
    case 'jpeg':
      return pipeline
        .jpeg({
          quality: VARIANT_ENCODINGS.jpeg.quality,
          mozjpeg: VARIANT_ENCODINGS.jpeg.mozjpeg,
          progressive: VARIANT_ENCODINGS.jpeg.progressive,
        })
        .toFile(tmpPath);
  }
}

function digestSidecarPath(outDir: string, sha256: string, naming: VariantNamingKind): string {
  return naming === 'public'
    ? path.join(outDir, '.psb-digest')
    : path.join(outDir, `.psb-digest-${sha12Of(sha256)}`);
}

async function readSidecarDigest(sidecarPath: string): Promise<string | null> {
  try {
    const text = (await readFile(sidecarPath, 'utf8')).trim();
    return /^[0-9a-f]{64}$/u.test(text) ? text : null;
  } catch {
    return null;
  }
}

async function writeSidecarDigestAtomic(sidecarPath: string, digest: string): Promise<void> {
  const tmpPath = `${sidecarPath}.${randomUUID()}.tmp`;
  try {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(tmpPath, `${digest}\n`, 'utf8');
    await rename(tmpPath, sidecarPath);
  } catch {
    await rm(tmpPath, { force: true }).catch(() => undefined);
  }
}

async function renderOne(
  input: RenderVariantsInput,
  plan: VariantPlan,
  width: number,
  format: VariantFormat,
  fileName: string,
  getPreparedSource: () => Promise<PreparedSource>,
  digestCheck: { readonly expectedDigest?: string; readonly actualDigest?: string | null },
  signal?: AbortSignal,
): Promise<RenderedVariant> {
  const targetPath = path.join(input.outDir, fileName);
  const expectedHeight = computeExpectedVariantHeight(
    width,
    plan.sourceWidth,
    plan.sourceHeight,
    input.protection,
  );
  const freshness = await inspectVariant(targetPath, {
    width,
    format,
    sourceWidth: plan.sourceWidth,
    sourceHeight: plan.sourceHeight,
    expectedHeight,
    ...(digestCheck.expectedDigest === undefined
      ? {}
      : {
          expectedDigest: digestCheck.expectedDigest,
          actualDigest: digestCheck.actualDigest ?? null,
        }),
  });
  if (freshness.fresh) {
    return {
      path: targetPath,
      fileName,
      width,
      height: freshness.height,
      format,
      bytes: freshness.bytes,
      sha256: await sha256File(targetPath),
      cached: true,
    };
  }

  if (signal?.aborted === true) {
    throw abortedError(input.absPath);
  }

  const tmpPath = `${targetPath}.${randomUUID()}.tmp`;
  try {
    const source = await getPreparedSource();
    const info = await encodeToFile(source, tmpPath, width, format, input.protection);
    const encodedSha = await sha256File(tmpPath);
    await rename(tmpPath, targetPath);
    return {
      path: targetPath,
      fileName,
      width: info.width,
      height: info.height,
      format,
      bytes: info.size,
      sha256: encodedSha,
      cached: false,
    };
  } catch (error) {
    await rm(tmpPath, { force: true }).catch(() => undefined);
    throw asMediaError(
      error,
      MEDIA_ERROR_CODES.encodeFailed,
      `编码 ${format} ${width}px 派生图失败（${input.absPath}）`,
      input.absPath,
    );
  }
}

/**
 * 生成一张原图的全部派生文件（宽度 × 格式），已存在的复用。
 *
 * 纯函数式边界：只读 `absPath`、只写 `outDir`，不读 `.lock`、不写 manifest、不改项目结构。
 * 返回派生文件列表而不是 AssetArtifact：`assetId` / `usedBy` 属于 compose 与
 * project-io 的知识，media 不知道也不该猜。
 *
 * 失败用 `MediaError` 抛出（`MEDIA_INVALID_INPUT` / `MEDIA_MISSING_FILE` /
 * `MEDIA_ENCODE_FAILED` / `MEDIA_ABORTED`）。**偏差**：契约签名是
 * `Promise<Result<AssetArtifact>>`，但 core-schema 尚未实装 Result、diagnostics 也还没有
 * media 解码/编码 code，本包不伪造诊断，先抛带稳定错误码的异常，待 Result 落地再包一层。
 *
 * 并发：传 `pool` 则并行（受池上限约束），不传则串行，避免无界并发。
 */
export async function renderVariants(
  input: RenderVariantsInput,
  plan: VariantPlan,
  pool?: MediaWorkerPool,
  signal?: AbortSignal,
): Promise<RenderVariantsResult> {
  if (typeof input.absPath !== 'string' || input.absPath.length === 0) {
    throw new MediaError(MEDIA_ERROR_CODES.invalidInput, 'absPath 不能为空');
  }
  if (typeof input.outDir !== 'string' || input.outDir.length === 0) {
    throw new MediaError(MEDIA_ERROR_CODES.invalidInput, 'outDir 不能为空');
  }
  if (typeof input.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(input.sha256)) {
    throw new MediaError(
      MEDIA_ERROR_CODES.invalidInput,
      `sha256 必须是 64 位小写十六进制：${input.sha256}`,
    );
  }

  try {
    await mkdir(input.outDir, { recursive: true });
  } catch (error) {
    throw asMediaError(
      error,
      MEDIA_ERROR_CODES.ioFailed,
      `无法创建输出目录（${input.outDir}）`,
      input.outDir,
    );
  }

  const naming = input.naming ?? 'dist';
  const sidecarPath = digestSidecarPath(input.outDir, input.sha256, naming);
  const storedSidecarDigest = await readSidecarDigest(sidecarPath);
  const currentProtectionDigest = protectionParamsDigest(input.protection);
  const protectionActive = hasActiveProtection(input.protection);
  const enforceDigest = protectionActive || storedSidecarDigest !== null;
  const digestCheck = enforceDigest
    ? { expectedDigest: currentProtectionDigest, actualDigest: storedSidecarDigest }
    : {};

  const slots: { width: number; format: VariantFormat }[] = [];
  for (const width of plan.widths) {
    for (const format of plan.formats) {
      slots.push({ width, format });
    }
  }

  let preparedPromise: Promise<PreparedSource> | undefined;
  const getPreparedSource = (): Promise<PreparedSource> => {
    if (preparedPromise === undefined) {
      preparedPromise = prepareSource(input.absPath);
    }
    return preparedPromise;
  };

  const jobs = slots.map(({ width, format }) => {
    const fileName = variantFileName(input.sha256, width, format, naming);
    return async (): Promise<RenderedVariant> =>
      renderOne(input, plan, width, format, fileName, getPreparedSource, digestCheck, signal);
  });

  const variants: RenderedVariant[] = [];
  if (pool === undefined) {
    for (const job of jobs) {
      if (signal?.aborted === true) {
        throw abortedError(input.absPath);
      }
      variants.push(await job());
    }
  } else {
    variants.push(...(await Promise.all(jobs.map((job) => pool.run(job, signal)))));
  }

  if (protectionActive) {
    if (storedSidecarDigest !== currentProtectionDigest) {
      await writeSidecarDigestAtomic(sidecarPath, currentProtectionDigest);
    }
  } else if (storedSidecarDigest !== null) {
    await rm(sidecarPath, { force: true }).catch(() => undefined);
  }

  return {
    variants,
    paramsDigest: variantParamsDigest(plan.widths, plan.formats, input.protection),
    cached: variants.every((variant) => variant.cached),
  };
}
