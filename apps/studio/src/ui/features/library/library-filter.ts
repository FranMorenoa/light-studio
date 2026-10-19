/**
 * 素材库的展示过滤与「被引用」判定（纯函数；react-refresh 要求组件文件只导出
 * 组件，所以单独成文件）。校验与媒体分型的权威在服务端，这里只做展示过滤：
 * 关键词按 `title` 与路径末段文件名匹配（大小写不敏感），类型按 `mime` 前缀。
 */
import type { AssetSummaryView, AssetUsageView } from '../../data/types.js';

/** 类型筛选的三个取值（image / video 按 `mime` 前缀判定，与导入链路的媒体分型一致）。 */
export type LibraryKindFilter = 'all' | 'image' | 'video';

/** usage 是否「被引用」：有单图作品，或出现在任一组照的 members 里。 */
export function isUsed(usage: AssetUsageView): boolean {
  return usage.singleWorkId !== null || usage.seriesWorkIds.length > 0;
}

export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** 过滤规则（纯函数，单测直接断言）。 */
export function filterAssets(
  assets: readonly AssetSummaryView[],
  query: string,
  kind: LibraryKindFilter,
): readonly AssetSummaryView[] {
  const needle = query.trim().toLowerCase();
  return assets.filter((asset) => {
    if (kind === 'image' && !asset.mime.startsWith('image/')) {
      return false;
    }
    if (kind === 'video' && !asset.mime.startsWith('video/')) {
      return false;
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
