/**
 * 页面列表与 1+2 编排的纯模型函数：
 * 1. `canOfferSetHome`（行菜单「设为首页」入口判据，ADR-0086 / D-242）；
 * 2. 严格排序（首页置顶 + `order` 升序）；
 * 3. 1+2 分区（顶部菜单页 / 独立内页 / 详情预设共用页）；
 * 4. 站内跳转链路与无入口孤岛页分析（v2 `layout.blocks` + v1 `modules`）；
 * 5. 顶部导航增删与排序补丁构造。
 */
import type { PageSummaryView, ProjectView, WorkSummaryView } from '../data/types.js';

/**
 * 「设为首页」入口判据（ADR-0086 / D-242，与服务端拒绝面同向，双保险）：
 * 合规候选 = 普通页（about / gallery / custom）、未撤下、根级（parentId === null）
 * 且没有子页——首页行与详情预设行不在候选（kind 判据天然排除）；当前首页带子页时
 * 全部行都不出现：原首页换址会让子页地址 `index/…` 破前缀，服务端同判据拒绝并回
 * `children`（入口先隐藏，不让用户点完确认再被打回）。
 */
export function canOfferSetHome(
  page: Pick<PageSummaryView, 'id' | 'kind' | 'withdrawn' | 'parentId'>,
  pages: readonly PageSummaryView[],
): boolean {
  if (page.kind !== 'about' && page.kind !== 'gallery' && page.kind !== 'custom') {
    return false;
  }
  if (page.withdrawn || page.parentId !== null) {
    return false;
  }
  if (pages.some((child) => child.parentId === page.id)) {
    return false;
  }
  const home = pages.find((candidate) => candidate.kind === 'home');
  return home === undefined || !pages.some((child) => child.parentId === home.id);
}

/** 严格按 `order` 升序排列页面，并把 `kind === 'home'` 置顶高亮。 */
export function sortPagesForWorkbench(
  pages: readonly PageSummaryView[],
): readonly PageSummaryView[] {
  return [...pages].sort((a, b) => {
    const aHome = a.kind === 'home' ? 0 : 1;
    const bHome = b.kind === 'home' ? 0 : 1;
    if (aHome !== bHome) {
      return aHome - bHome;
    }
    if (a.order !== b.order) {
      return a.order - b.order;
    }
    const aDetail = a.kind === 'detail-preset' ? 1 : 0;
    const bDetail = b.kind === 'detail-preset' ? 1 : 0;
    if (aDetail !== bDetail) {
      return aDetail - bDetail;
    }
    const titleCmp = a.title.localeCompare(b.title);
    if (titleCmp !== 0) {
      return titleCmp;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export interface Pages1Plus2Partition {
  readonly navPages: readonly PageSummaryView[];
  readonly innerPages: readonly PageSummaryView[];
  readonly detailPresetPage: PageSummaryView | null;
}

/**
 * 1+2 编排分区：
 * - 顶部菜单页：按 `navigation.order` 排列（未加载 navigation 时按 `page.inNavigation` + `page.order`），首页置顶；
 * - 独立内页：不在顶部菜单且非 `detail-preset` 的页面，按 `order` 升序；
 * - 详情预设页：独立锚定在底部，不占顶部菜单。
 */
export function partitionPages1Plus2(
  pages: readonly PageSummaryView[],
  navigation?: ProjectView['navigation'],
): Pages1Plus2Partition {
  const navOrderMap = new Map<string, number>();
  if (navigation !== undefined) {
    for (const entry of navigation) {
      navOrderMap.set(entry.pageId, entry.order);
    }
  }
  const hasExplicitNav = navigation !== undefined;
  const isNavPage = (page: PageSummaryView): boolean =>
    hasExplicitNav ? navOrderMap.has(page.id) : page.inNavigation;

  const detailPresetPage = pages.find((page) => page.kind === 'detail-preset') ?? null;

  const navPages = pages
    .filter((page) => page.kind !== 'detail-preset' && isNavPage(page))
    .sort((a, b) => {
      if (a.kind === 'home' && b.kind !== 'home') return -1;
      if (b.kind === 'home' && a.kind !== 'home') return 1;
      const aOrder = navOrderMap.get(a.id) ?? a.order;
      const bOrder = navOrderMap.get(b.id) ?? b.order;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.order - b.order;
    });

  const navIds = new Set(navPages.map((page) => page.id));
  const innerPages = sortPagesForWorkbench(
    pages.filter((page) => page.kind !== 'detail-preset' && !navIds.has(page.id)),
  );

  return { navPages, innerPages, detailPresetPage };
}

export interface PageOutgoingLink {
  readonly targetType: 'page' | 'work' | 'block-anchor' | 'external';
  readonly targetId?: string;
  readonly anchorInstanceId?: string;
  readonly url?: string;
  readonly label: string;
  readonly sourceLabel: string;
}

export interface PageIncomingLink {
  readonly fromPageId: string;
  readonly fromPageTitle: string;
  readonly sourceLabel: string;
  readonly label: string;
}

export interface PageLinkGraph {
  readonly incomingByPageId: Readonly<Record<string, readonly PageIncomingLink[]>>;
  readonly orphanPageIds: readonly string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickLocalizedText(value: unknown, locale: string): string {
  if (!isRecord(value)) {
    return '';
  }
  const preferred = value[locale];
  if (typeof preferred === 'string' && preferred.trim() !== '') {
    return preferred;
  }
  for (const entry of Object.values(value)) {
    if (typeof entry === 'string' && entry.trim() !== '') {
      return entry;
    }
  }
  return '';
}

function linkFromTarget(
  target: unknown,
  label: string,
  sourceLabel: string,
  pagesById: ReadonlyMap<string, PageSummaryView>,
  worksById: ReadonlyMap<string, WorkSummaryView>,
): PageOutgoingLink | null {
  if (!isRecord(target)) {
    return null;
  }
  const type = target['type'];
  if (type === 'page' && typeof target['pageId'] === 'string') {
    const targetPage = pagesById.get(target['pageId']);
    return {
      targetType: 'page',
      targetId: target['pageId'],
      label: label || targetPage?.title || target['pageId'],
      sourceLabel,
    };
  }
  if (type === 'work' && typeof target['workId'] === 'string') {
    const targetWork = worksById.get(target['workId']);
    return {
      targetType: 'work',
      targetId: target['workId'],
      label: label || targetWork?.title || target['workId'],
      sourceLabel,
    };
  }
  if (
    type === 'block-anchor' &&
    typeof target['pageId'] === 'string' &&
    typeof target['instanceId'] === 'string'
  ) {
    const targetPage = pagesById.get(target['pageId']);
    return {
      targetType: 'block-anchor',
      targetId: target['pageId'],
      anchorInstanceId: target['instanceId'],
      label: label || targetPage?.title || target['pageId'],
      sourceLabel,
    };
  }
  if (type === 'external' && typeof target['url'] === 'string') {
    return {
      targetType: 'external',
      url: target['url'],
      label: label || target['url'],
      sourceLabel,
    };
  }
  return null;
}

/**
 * 从页面 frontmatter 抽取本页的所有出口跳转（兼容 v2 `layout.blocks` 与 v1 `modules`）。
 */
export function extractOutgoingLinksFromFrontmatter(
  frontmatter: Readonly<Record<string, unknown>>,
  pages: readonly PageSummaryView[],
  works: readonly WorkSummaryView[],
  locale: string,
): readonly PageOutgoingLink[] {
  const pagesById = new Map(pages.map((page) => [page.id, page] as const));
  const worksById = new Map(works.map((work) => [work.id, work] as const));
  const out: PageOutgoingLink[] = [];

  const layout = frontmatter['layout'];
  if (isRecord(layout) && Array.isArray(layout['blocks'])) {
    for (const rawBlock of layout['blocks']) {
      if (!isRecord(rawBlock)) continue;
      const blockId = typeof rawBlock['blockId'] === 'string' ? rawBlock['blockId'] : 'block';
      const params = isRecord(rawBlock['params']) ? rawBlock['params'] : {};
      const headerTitle =
        typeof params['headerTitle'] === 'string' && params['headerTitle'].trim() !== ''
          ? params['headerTitle'].trim()
          : blockId;

      if (rawBlock['blockLink'] !== undefined) {
        const direct = linkFromTarget(rawBlock['blockLink'], '', headerTitle, pagesById, worksById);
        if (direct !== null) {
          out.push(direct);
        }
      }

      const bindings = isRecord(rawBlock['bindings']) ? rawBlock['bindings'] : {};
      for (const binding of Object.values(bindings)) {
        if (!isRecord(binding)) continue;
        if (binding['type'] === 'links' && Array.isArray(binding['entries'])) {
          for (const entry of binding['entries']) {
            if (!isRecord(entry)) continue;
            const entryLabel = pickLocalizedText(entry['label'], locale);
            const parsed = linkFromTarget(
              entry['target'],
              entryLabel,
              headerTitle,
              pagesById,
              worksById,
            );
            if (parsed !== null) {
              out.push(parsed);
            }
          }
        } else if (binding['type'] === 'works' && Array.isArray(binding['workIds'])) {
          for (const workId of binding['workIds']) {
            if (typeof workId !== 'string') continue;
            const work = worksById.get(workId);
            out.push({
              targetType: 'work',
              targetId: workId,
              label: work?.title || workId,
              sourceLabel: headerTitle,
            });
          }
        }
      }
    }
    return out;
  }

  // v1 modules 兼容读取
  const modules = frontmatter['modules'];
  if (Array.isArray(modules)) {
    for (const rawMod of modules) {
      if (!isRecord(rawMod)) continue;
      if (rawMod['type'] === 'catalog' && Array.isArray(rawMod['entries'])) {
        for (const entry of rawMod['entries']) {
          if (!isRecord(entry)) continue;
          const entryTitle = typeof entry['title'] === 'string' ? entry['title'] : '';
          const target = entry['target'];
          if (
            isRecord(target) &&
            target['kind'] === 'page' &&
            typeof target['pageId'] === 'string'
          ) {
            const targetPage = pagesById.get(target['pageId']);
            out.push({
              targetType: 'page',
              targetId: target['pageId'],
              label: entryTitle || targetPage?.title || target['pageId'],
              sourceLabel: entryTitle || '目录条目',
            });
          }
        }
      }
    }
  }
  return out;
}

/** 计算全站页面入向引用与无入口孤岛页面。 */
export function computePageLinkGraph(
  pages: readonly PageSummaryView[],
  navigation: ProjectView['navigation'] | undefined,
  outgoingByPageId: Readonly<Record<string, readonly PageOutgoingLink[]>>,
): PageLinkGraph {
  const incomingMap = new Map<string, PageIncomingLink[]>();
  for (const page of pages) {
    incomingMap.set(page.id, []);
  }
  for (const fromPage of pages) {
    const outgoing = outgoingByPageId[fromPage.id] ?? [];
    for (const link of outgoing) {
      if (
        (link.targetType === 'page' || link.targetType === 'block-anchor') &&
        link.targetId !== undefined &&
        link.targetId !== fromPage.id
      ) {
        const bucket = incomingMap.get(link.targetId);
        if (bucket !== undefined) {
          bucket.push({
            fromPageId: fromPage.id,
            fromPageTitle: fromPage.title,
            sourceLabel: link.sourceLabel,
            label: link.label,
          });
        }
      }
    }
  }

  const { innerPages } = partitionPages1Plus2(pages, navigation);
  const orphanPageIds = innerPages
    .filter((page) => !page.withdrawn && (incomingMap.get(page.id) ?? []).length === 0)
    .map((page) => page.id);

  const incomingByPageId: Record<string, readonly PageIncomingLink[]> = {};
  for (const [id, list] of incomingMap.entries()) {
    incomingByPageId[id] = list;
  }

  return { incomingByPageId, orphanPageIds };
}

/** 放入 / 移出顶部菜单，返回规范化后的 `navigation` 数组。 */
export function buildToggledNavigation(
  currentNav: ProjectView['navigation'],
  page: PageSummaryView,
  putInNav: boolean,
  sourceLocale: string,
): ProjectView['navigation'] {
  if (page.kind === 'home' || page.kind === 'detail-preset') {
    return currentNav;
  }
  const ordered = [...currentNav].sort((a, b) => a.order - b.order);
  const filtered = ordered.filter((entry) => entry.pageId !== page.id);
  const next = putInNav
    ? [
        ...filtered,
        {
          pageId: page.id,
          label: { [sourceLocale]: page.title },
          order: filtered.length,
        },
      ]
    : filtered;
  return next.map((entry, index) => ({ ...entry, order: index }));
}

/** 顶部菜单内上移 / 下移（首页保持第 0 位），返回更新后的 `navigation` 数组。 */
export function buildMovedNavigation(
  currentNav: ProjectView['navigation'],
  pageId: string,
  delta: -1 | 1,
  pages: readonly PageSummaryView[],
): ProjectView['navigation'] | null {
  const ordered = [...currentNav].sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((entry) => entry.pageId === pageId);
  if (index < 0) {
    return null;
  }
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= ordered.length) {
    return null;
  }
  const targetPage = pages.find((page) => page.id === ordered[targetIndex]?.pageId);
  const currentPage = pages.find((page) => page.id === pageId);
  if (currentPage?.kind === 'home' || targetPage?.kind === 'home') {
    return null;
  }
  const swapped = [...ordered];
  const currentItem = swapped[index]!;
  swapped[index] = swapped[targetIndex]!;
  swapped[targetIndex] = currentItem;
  return swapped.map((entry, pos) => ({ ...entry, order: pos }));
}

export interface BoardNodePosition {
  readonly x: number;
  readonly y: number;
}

/** 为动线白板计算整齐的默认卡片坐标（顶栏一行 + 内页一行）。 */
export function computeDefaultBoardPositions(
  navPages: readonly PageSummaryView[],
  innerPages: readonly PageSummaryView[],
): Readonly<Record<string, BoardNodePosition>> {
  const positions: Record<string, BoardNodePosition> = {};
  const navCols = 4;
  navPages.forEach((page, index) => {
    positions[page.id] = {
      x: 32 + (index % navCols) * 260,
      y: 112 + Math.floor(index / navCols) * 210,
    };
  });
  const navRows = Math.max(1, Math.ceil(navPages.length / navCols));
  const innerBaseY = 112 + navRows * 240;
  innerPages.forEach((page, index) => {
    positions[page.id] = {
      x: 80 + (index % 3) * 290,
      y: innerBaseY + Math.floor(index / 3) * 210,
    };
  });
  return positions;
}
