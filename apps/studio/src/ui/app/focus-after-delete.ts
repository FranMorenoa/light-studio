/**
 * 删除后的焦点迁移目标（visual-restoration-plan.md:354 口径，B5 / wave11 S3）：
 * 「删除后焦点落到下一条；没有下一条落到上一条；列表空了落到空态主按钮。」
 *
 * 各删除流自己决定「下一条」的展示顺序（页面/作品 = 列表行序、合集 = 树行序、
 * 页面编辑器 = 模块序），这里只算目标 id；聚焦哪个元素（标题链接 / 树行按钮 /
 * 模块 summary / 空态落点）由各流就近接线，不改 Base UI 行为基元的焦点管理。
 */

/** 被删条目的相邻焦点目标：优先下一条，其次上一条；没有邻居（或找不到该条）给 null。 */
export function neighborIdAfterDelete(ids: readonly string[], deletedId: string): string | null {
  const index = ids.indexOf(deletedId);
  if (index === -1) {
    return null;
  }
  return ids[index + 1] ?? ids[index - 1] ?? null;
}

/** 焦点落点的下标版（页面编辑器模块流按 index 而非 id 定位）。 */
export function neighborIndexAfterDelete(length: number, deletedIndex: number): number | null {
  if (deletedIndex < 0 || deletedIndex >= length) {
    return null;
  }
  if (deletedIndex + 1 < length) {
    return deletedIndex + 1;
  }
  return deletedIndex > 0 ? deletedIndex - 1 : null;
}
