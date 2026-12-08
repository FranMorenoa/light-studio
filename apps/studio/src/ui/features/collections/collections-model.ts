/**
 * 合集树的草稿运算（纯函数；react-refresh 要求组件文件只导出组件，所以单独成文件）。
 *
 * 「移到自己的子孙下」的拦截只在这一层与选项列表：换父候选（`reparentOptions`）
 * 本来就不含自己与自己的后代，`canReparentTo` 再兜一道；服务端 `POST /api/save`
 * 的 collection 补丁只校验 schema，跨条目的环检测目前是界面的职责。
 *
 * 顺序交换沿用组照成员同款语义：上移 / 下移只与相邻同级交换 `order`，返回两条
 * `{ id, order }` 补丁（`POST /api/save` 按顶层字段替换，一条一个请求）。
 */
import type { CollectionSummaryView } from '../../data/types.js';

/** 合集树的行：合集 + 缩进深度 + 上移/下移可用性（同级按 order 排序后算出）。 */
export interface CollectionTreeRow {
  readonly collection: CollectionSummaryView;
  readonly depth: number;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
}

/**
 * 把合集列表摊平成树行：同级按 `order` 升序（同 order 按数组原序，sort 稳定），
 * 深度 = 距根的层数。防御两种「有病」的索引：孤儿（parentId 指向不存在的合集）
 * 与环（互指的父子）——没被根级遍历到的按根级追加，树不断臂也不死循环。
 */
export function treeRows(
  collections: readonly CollectionSummaryView[],
): readonly CollectionTreeRow[] {
  const byParent = new Map<string | null, CollectionSummaryView[]>();
  for (const collection of collections) {
    const siblings = byParent.get(collection.parentId) ?? [];
    siblings.push(collection);
    byParent.set(collection.parentId, siblings);
  }
  const rows: CollectionTreeRow[] = [];
  const visited = new Set<string>();
  const walk = (parentId: string | null, depth: number): void => {
    const siblings = [...(byParent.get(parentId) ?? [])].sort((a, b) => a.order - b.order);
    siblings.forEach((collection, index) => {
      if (visited.has(collection.id)) {
        return; // 环防护：互指的父子只挂一次
      }
      visited.add(collection.id);
      rows.push({
        collection,
        depth,
        canMoveUp: index > 0,
        canMoveDown: index < siblings.length - 1,
      });
      walk(collection.id, depth + 1);
    });
  };
  walk(null, 0);
  // 孤儿按根级追加（parent 不存在/成环的都落在这里），排序与上移下移可用性同上。
  const orphans = collections.filter((collection) => !visited.has(collection.id));
  if (orphans.length > 0) {
    const sorted = [...orphans].sort((a, b) => a.order - b.order);
    sorted.forEach((collection, index) => {
      visited.add(collection.id);
      rows.push({
        collection,
        depth: 0,
        canMoveUp: index > 0,
        canMoveDown: index < sorted.length - 1,
      });
    });
  }
  return rows;
}

/** 默认选中的首个合集 id（按树展示序第一条；空列表返回 null）。 */
export function defaultSelectedCollectionId(
  collections: readonly CollectionSummaryView[],
): string | null {
  return treeRows(collections)[0]?.collection.id ?? null;
}

/** `rootId` 的全部后代 id（不含自己）；父子成环时访问过的不再进队。 */
export function descendantIds(
  collections: readonly CollectionSummaryView[],
  rootId: string,
): ReadonlySet<string> {
  const childrenOf = new Map<string, string[]>();
  for (const collection of collections) {
    if (collection.parentId === null) {
      continue;
    }
    const siblings = childrenOf.get(collection.parentId) ?? [];
    siblings.push(collection.id);
    childrenOf.set(collection.parentId, siblings);
  }
  const descendants = new Set<string>();
  const queue = [...(childrenOf.get(rootId) ?? [])];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    if (descendants.has(id)) {
      continue;
    }
    descendants.add(id);
    queue.push(...(childrenOf.get(id) ?? []));
  }
  return descendants;
}

/**
 * 换父目标是否合法：根级（null）恒可；合集必须存在、不能是自己、不能是自己的后代
 * （合集树不能成环）。服务端 save 补丁不查跨条目约束，这是界面侧的拦截。
 */
export function canReparentTo(
  collections: readonly CollectionSummaryView[],
  selfId: string,
  newParentId: string | null,
): boolean {
  if (newParentId === null) {
    return true;
  }
  if (newParentId === selfId) {
    return false;
  }
  if (!collections.some((collection) => collection.id === newParentId)) {
    return false;
  }
  return !descendantIds(collections, selfId).has(newParentId);
}

/** 换父下拉的候选：根级 + 除自己与自己后代之外的全部合集（按树行顺序）。 */
export function reparentOptions(
  collections: readonly CollectionSummaryView[],
  selfId: string,
): readonly { readonly id: string; readonly name: string }[] {
  const blocked = descendantIds(collections, selfId);
  return treeRows(collections)
    .map((row) => row.collection)
    .filter((collection) => collection.id !== selfId && !blocked.has(collection.id))
    .map((collection) => ({ id: collection.id, name: collection.name }));
}

/** 一条顺序补丁：`POST /api/save` 的 collection 补丁只带 `{ order }`。 */
export interface OrderPatch {
  readonly id: string;
  readonly order: number;
}

/**
 * 上移 / 下移：只与相邻同级交换 order，返回两条补丁（发给 save）；已在同级边界
 * （或 id 不在列表里）返回空数组，容器据此原样不动。
 */
export function swapSiblings(
  collections: readonly CollectionSummaryView[],
  id: string,
  direction: 'up' | 'down',
): readonly OrderPatch[] {
  const self = collections.find((collection) => collection.id === id);
  if (self === undefined) {
    return [];
  }
  const siblings = [...collections]
    .filter((collection) => collection.parentId === self.parentId)
    .sort((a, b) => a.order - b.order);
  const index = siblings.findIndex((collection) => collection.id === id);
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= siblings.length) {
    return [];
  }
  const neighbour = siblings[target] as CollectionSummaryView;
  return [
    { id: self.id, order: neighbour.order },
    { id: neighbour.id, order: self.order },
  ];
}

/** 合集内作品的展示名：works 列表有就标题，没有（坏文件被容错跳过等）回落显示 id。 */
export function workLabel(
  works: readonly { readonly id: string; readonly title: string }[],
  workId: string,
): string {
  return works.find((work) => work.id === workId)?.title ?? workId;
}
