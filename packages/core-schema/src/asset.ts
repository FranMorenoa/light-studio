/**
 * Asset（照片）：docs/specs/data-model.md §4。
 * 只声明形状；判重、读文件与派生图都不在这里（media / project-io 负责）。
 */
import { z } from 'zod';
import { zId, zLocalized, zSha256 } from './primitives.js';

/** EXIF 摘要；readOk=false 时界面必须显示「未知」而不是空白（M08-R05）。 */
export const ExifSummarySchema = z.object({
  capturedAt: z.iso.datetime().nullable(),
  camera: z.string().nullable(),
  lens: z.string().nullable(),
  focalLength: z.string().nullable(),
  aperture: z.string().nullable(),
  shutter: z.string().nullable(),
  iso: z.number().int().nullable(),
  location: z.object({ lat: z.number(), lon: z.number() }).nullable(),
  readOk: z.boolean(),
});
export type ExifSummary = z.infer<typeof ExifSummarySchema>;

/** 可读参数条目：可改 / 可删 / 可补，区分读出来的与用户填的（M08-R05）。 */
export const ParamItemSchema = z.object({
  key: z.string(),
  label: z.string(),
  value: z.string(),
  source: z.enum(['exif', 'manual']),
});
export type ParamItem = z.infer<typeof ParamItemSchema>;

/** 看片星级（0 = 未定级，1–5 = 星级，ADR-0102 / D-303）。 */
export const AssetRatingSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);
export type AssetRating = z.infer<typeof AssetRatingSchema>;

/** 看片选片标记（unflagged = 未标，picked = 精选，rejected = 弃片，ADR-0102 / D-303）。 */
export const AssetPickFlagSchema = z.enum(['unflagged', 'picked', 'rejected']);
export type AssetPickFlag = z.infer<typeof AssetPickFlagSchema>;

/** 照片资产；判重只认 sha256，不认文件名或导入批次（M02-R05、CHG-021）。 */
export const AssetSchema = z.object({
  id: zId,
  sha256: zSha256,
  bytes: z.number().int().positive(),
  mime: z.enum([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/tiff',
    'image/heic',
    'image/x-adobe-dng',
    'image/x-canon-cr2',
    'image/x-canon-cr3',
    'image/x-nikon-nef',
    'image/x-sony-arw',
    'image/x-fuji-raf',
    'image/x-olympus-orf',
    'image/x-panasonic-rw2',
  ]),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  originalPath: z.string(),
  importedAt: z.iso.datetime(),
  /** 显示字符 ≤20 是校验器规则 I-03；这里只做契约字段表里的 200 字符上限。 */
  title: z.string().max(200),
  text: zLocalized(z.string()),
  /** 作者填写真实可读地点名（如 "Tokyo · Shibuya"）；不从 EXIF GPS 坐标反查，可选以向后兼容 v2。 */
  locationName: zLocalized(z.string()).optional(),
  exif: ExifSummarySchema.nullable(),
  params: z.array(ParamItemSchema),
  /** 可选看片星级（缺省等效 0，向后兼容 v1/v2 既有 assets.json）。 */
  rating: AssetRatingSchema.optional(),
  /** 可选看片标记（缺省等效 'unflagged'，向后兼容 v1/v2 既有 assets.json）。 */
  pickFlag: AssetPickFlagSchema.optional(),
});
export type Asset = z.infer<typeof AssetSchema>;
