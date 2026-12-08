/**
 * 素材库的展示过滤与 EXIF / 引用判定（纯函数；react-refresh 要求组件文件只导出
 * 组件，所以单独成文件）。校验与媒体分型的权威在服务端，这里只做展示过滤与只读摘要组装。
 *
 * 隐私红线：严禁在此读取、格式化或展示任何 GPS 经纬度坐标（exif.location 恒忽略）。
 */
import type {
  AssetSummaryView,
  AssetUsageView,
  ExifSummaryView,
  Localized,
} from '../../data/types.js';

/** 类型筛选的三个取值（image / video 按 `mime` 前缀判定，与导入链路的媒体分型一致）。 */
export type LibraryKindFilter = 'all' | 'image' | 'video';

/** EXIF 参数状态筛选。 */
export type LibraryExifFilter = 'all' | 'has-exif' | 'missing-exif';

/** 引用状态筛选。 */
export type LibraryUsageFilter = 'all' | 'used' | 'unused';

/** usage 是否「被引用」：有单图作品，或出现在任一组照的 members 里。 */
export function isUsed(usage: AssetUsageView): boolean {
  return usage.singleWorkId !== null || usage.seriesWorkIds.length > 0;
}

/** 是否已具备成功读取的相机参数（与服务端补扫跳过条件 `exif !== null && exif.readOk` 对齐）。 */
export function hasExifData(asset: AssetSummaryView): boolean {
  return asset.exif !== undefined && asset.exif !== null && asset.exif.readOk;
}

export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** 过滤规则（纯函数，单测直接断言）。 */
export function filterAssets(
  assets: readonly AssetSummaryView[],
  query: string,
  kind: LibraryKindFilter,
  exifFilter: LibraryExifFilter = 'all',
  usageFilter: LibraryUsageFilter = 'all',
  usageById?: Readonly<Record<string, AssetUsageView>>,
): readonly AssetSummaryView[] {
  const needle = query.trim().toLowerCase();
  return assets.filter((asset) => {
    if (kind === 'image' && !asset.mime.startsWith('image/')) {
      return false;
    }
    if (kind === 'video' && !asset.mime.startsWith('video/')) {
      return false;
    }
    if (exifFilter === 'has-exif' && !hasExifData(asset)) {
      return false;
    }
    if (exifFilter === 'missing-exif' && hasExifData(asset)) {
      return false;
    }
    if (usageFilter !== 'all' && usageById !== undefined) {
      const usage = usageById[asset.id];
      const used = usage !== undefined && isUsed(usage);
      if (usageFilter === 'used' && !used) {
        return false;
      }
      if (usageFilter === 'unused' && used) {
        return false;
      }
    }
    if (needle.length === 0) {
      return true;
    }
    return (
      asset.title.toLowerCase().includes(needle) ||
      fileNameOf(asset.path).toLowerCase().includes(needle)
    );
  });
}

export type ExifDisplayFieldKey =
  'capturedAt' | 'camera' | 'lens' | 'focalLength' | 'aperture' | 'shutter' | 'iso';

export interface ExifDisplayRow {
  readonly key: ExifDisplayFieldKey;
  readonly value: string;
}

/**
 * 提取只读 EXIF 展示行（缺值或 `readOk === false` 时统一回落 `unknownLabel`）。
 * 隐私红线：绝不提取 `location`（GPS 经纬度）。
 */
export function buildExifRows(
  exif: ExifSummaryView | null | undefined,
  unknownLabel: string,
): readonly ExifDisplayRow[] {
  const valid = exif !== undefined && exif !== null && exif.readOk;
  const pick = (raw: string | null | undefined): string => {
    if (!valid || raw === undefined || raw === null) {
      return unknownLabel;
    }
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : unknownLabel;
  };
  const isoValue =
    valid && exif.iso !== null && Number.isFinite(exif.iso) ? String(exif.iso) : unknownLabel;
  return [
    { key: 'capturedAt', value: pick(exif?.capturedAt) },
    { key: 'camera', value: pick(exif?.camera) },
    { key: 'lens', value: pick(exif?.lens) },
    { key: 'focalLength', value: pick(exif?.focalLength) },
    { key: 'aperture', value: pick(exif?.aperture) },
    { key: 'shutter', value: pick(exif?.shutter) },
    { key: 'iso', value: isoValue },
  ];
}

/** 从 Localized<string> 按 sourceLocale 或首个非空值提取可读文本。 */
export function pickLocalizedText(
  localized: Localized<string> | undefined,
  preferredLocale = 'zh-CN',
): string {
  if (localized === undefined) {
    return '';
  }
  const preferred = localized[preferredLocale];
  if (typeof preferred === 'string' && preferred.trim().length > 0) {
    return preferred.trim();
  }
  for (const value of Object.values(localized)) {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return '';
}
