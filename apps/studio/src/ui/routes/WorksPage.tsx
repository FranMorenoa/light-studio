/**
 * 作品列表（容器 + 纯视图）：支持「画廊网格 / 精简表格」双视图、搜索、单图/组照筛选，
 * 主行动入口导向素材库选片建作品（`#/library`）。
 *
 * 缩略图与「所属组照」来自 `GET /api/library` 的 usage 与 `work.coverAssetId`。
 * 保留 `data-psb-id`、`data-psb="empty-state-action"` 与焦点迁移逻辑。
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import {
  Badge,
  EmptyState,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  WorkbenchTable,
} from '@psb/ui-kit';
import type { WorkbenchTableColumn } from '@psb/ui-kit';

import { interpolate, messages, uiLanguage } from '../app/messages.js';
import type { StudioLang } from '../app/messages.js';
import { routeToHash, workEditorHash } from '../app/router.js';
import type { StudioClient } from '../data/client.js';
import { useSafeAssetImageUrl } from '../features/library/use-safe-image.js';
import type { AssetSummaryView, AssetUsageView, WorkSummaryView } from '../data/types.js';

export type WorksViewMode = 'gallery' | 'table';
export type WorksKindFilter = 'all' | 'single' | 'series';

interface WorksExtraText {
  readonly selectFromLibrary: string;
  readonly searchLabel: string;
  readonly searchPlaceholder: string;
  readonly typeFilterLabel: string;
  readonly typeAll: string;
  readonly viewModeLabel: string;
  readonly viewGallery: string;
  readonly viewTable: string;
  readonly noMatchTitle: string;
  readonly noMatchDescription: string;
  readonly resetFilter: string;
  readonly shownCount: string;
  readonly matchedCount: string;
}

const WORKS_EXTRA_TEXT: Readonly<Record<StudioLang, WorksExtraText>> = {
  'zh-CN': {
    selectFromLibrary: '去素材库选片建作品',
    searchLabel: '搜索作品',
    searchPlaceholder: '按作品标题搜索…',
    typeFilterLabel: '作品类型筛选',
    typeAll: '全部',
    viewModeLabel: '作品视图',
    viewGallery: '画廊网格',
    viewTable: '精简表格',
    noMatchTitle: '没有匹配的作品',
    noMatchDescription: '换个关键词，或切换作品类型筛选再试。',
    resetFilter: '重置筛选',
    shownCount: '当前显示 {count} 件',
    matchedCount: '筛选结果：{count} / {total} 件',
  },
  en: {
    selectFromLibrary: 'Select photos in Library',
    searchLabel: 'Search works',
    searchPlaceholder: 'Filter by work title…',
    typeFilterLabel: 'Filter by work type',
    typeAll: 'All',
    viewModeLabel: 'Works view',
    viewGallery: 'Gallery grid',
    viewTable: 'Compact table',
    noMatchTitle: 'No matching works',
    noMatchDescription: 'Try a different keyword or reset the type filter.',
    resetFilter: 'Reset filters',
    shownCount: 'Showing {count}',
    matchedCount: 'Filtered: {count} / {total}',
  },
};

export interface WorksPageProps {
  readonly client: StudioClient;
  readonly works: readonly WorkSummaryView[];
  readonly total: number;
  /** `/api/state` 的素材投影：缩略图与所属组照用。 */
  readonly assets?: readonly AssetSummaryView[];
  /**
   * 组照解散后的焦点迁移目标：StudioApp 在解散成功时算好相邻作品 id 传入；
   * 本页在列表落地后聚焦其标题链接，清空后聚焦空态主按钮。
   */
  readonly focusWorkId?: string | null | undefined;
  readonly onFocused?: () => void;
}

interface LibraryIndex {
  readonly seriesCounts: Readonly<Record<string, number>>;
  readonly usageByAssetId: Readonly<Record<string, AssetUsageView>>;
}

const EMPTY_INDEX: LibraryIndex = { seriesCounts: {}, usageByAssetId: {} };

export function WorksPage(props: WorksPageProps): ReactElement {
  const [index, setIndex] = useState<LibraryIndex>(EMPTY_INDEX);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let cancelled = false;
    void props.client.library().then((result) => {
      if (cancelled || !result.ok) {
        return; // 取不到只影响缩略图与组照标注，列表照常显示
      }
      const seriesCounts: Record<string, number> = {};
      result.value.series.forEach((entry) => {
        seriesCounts[entry.id] = entry.memberCount;
      });
      const usageByAssetId: Record<string, AssetUsageView> = {};
      result.value.assets.forEach((entry) => {
        usageByAssetId[entry.id] = entry.usage;
      });
      setIndex({ seriesCounts, usageByAssetId });
    });
    return () => {
      cancelled = true;
    };
  }, [props.client, props.works]);

  const { focusWorkId, onFocused } = props;
  useEffect(() => {
    if (focusWorkId === undefined || focusWorkId === null) {
      return;
    }
    const root = rootRef.current;
    if (root === null) {
      return;
    }
    const target =
      root.querySelector<HTMLElement>(
        focusWorkId === ''
          ? '[data-psb="empty-state-action"] a'
          : `a[data-psb-id="${focusWorkId}"]`,
      ) ?? null;
    if (target === null) {
      return;
    }
    target.focus();
    onFocused?.();
  }, [focusWorkId, props.works, onFocused]);

  return (
    <div ref={rootRef}>
      <WorksView
        works={props.works}
        total={props.total}
        assets={props.assets ?? []}
        seriesCounts={index.seriesCounts}
        usageByAssetId={index.usageByAssetId}
      />
    </div>
  );
}

export interface WorksViewProps {
  readonly works: readonly WorkSummaryView[];
  readonly total: number;
  readonly assets: readonly AssetSummaryView[];
  /** 组照 id → 成员数；缺项回退显示不带数量的「组照」。 */
  readonly seriesCounts: Readonly<Record<string, number>>;
  /** 素材 id → usage；缺项只影响缩略图与所属组照。 */
  readonly usageByAssetId: Readonly<Record<string, AssetUsageView>>;
  readonly initialViewMode?: WorksViewMode;
  readonly initialKindFilter?: WorksKindFilter;
  readonly initialQuery?: string;
}

function columns(): readonly WorkbenchTableColumn[] {
  return [
    { key: 'title', label: messages.works.columns.title },
    { key: 'kind', label: messages.works.columns.kind },
    { key: 'series', label: messages.works.columns.series },
    { key: 'status', label: messages.works.columns.status },
    { key: 'actions', label: messages.works.columns.actions },
  ];
}

export function WorksView(props: WorksViewProps): ReactElement {
  const [viewMode, setViewMode] = useState<WorksViewMode>(props.initialViewMode ?? 'gallery');
  const [kindFilter, setKindFilter] = useState<WorksKindFilter>(props.initialKindFilter ?? 'all');
  const [query, setQuery] = useState(props.initialQuery ?? '');
  const extra = WORKS_EXTRA_TEXT[uiLanguage()];

  const createCta = (
    <a
      className="psb-button psb-button--primary"
      data-psb="works-create-cta"
      href={routeToHash('library')}
    >
      {extra.selectFromLibrary}
    </a>
  );

  const header = (
    <PageHeader
      title={messages.nav.works}
      description={interpolate(messages.works.description, { count: props.total })}
      actions={createCta}
    />
  );

  if (props.works.length === 0) {
    return (
      <div className="psb-page" data-psb="works-page">
        <PageHeader
          title={messages.nav.works}
          description={interpolate(messages.works.description, { count: props.total })}
        />
        <EmptyState
          title={messages.works.emptyTitle}
          description={messages.works.emptyDescription}
          action={createCta}
        />
      </div>
    );
  }

  const needle = query.trim().toLowerCase();
  const filteredWorks = props.works.filter((work) => {
    if (kindFilter !== 'all' && work.kind !== kindFilter) {
      return false;
    }
    if (needle.length === 0) {
      return true;
    }
    return work.title.toLowerCase().includes(needle);
  });

  const index = indexLibrary(props.assets, props.usageByAssetId, props.works);
  const rows = filteredWorks.map((work) => {
    const asset = index.assetByWork.get(work.id);
    const thumbAssetId = asset?.id ?? work.coverAssetId;
    const seriesRefs = work.kind === 'single' ? (index.seriesByWork.get(work.id) ?? []) : [];
    return {
      id: work.id,
      cells: {
        title: (
          <span className="psb-works-title-cell">
            <WorkThumb assetId={thumbAssetId} variant="compact" />
            <a
              className="psb-works-title-link"
              data-psb-id={work.id}
              href={workEditorHash(work.id)}
            >
              {work.title}
            </a>
          </span>
        ),
        kind: kindLabel(work, props.seriesCounts),
        series:
          seriesRefs.length === 0 ? (
            <span className="psb-works-muted">{messages.works.noSeries}</span>
          ) : (
            <span className="psb-works-series">
              {seriesRefs.map((ref, position) => (
                <span key={ref.id}>
                  {position > 0 ? '、' : null}
                  <a className="psb-works-series-link" href={workEditorHash(ref.id)}>
                    {ref.title}
                  </a>
                </span>
              ))}
            </span>
          ),
        status: <StatusBadge state={work.badge} label={messages.works.badges[work.badge]} />,
        actions: (
          <a
            className="psb-button psb-button--subtle psb-button--sm"
            href={workEditorHash(work.id)}
          >
            {work.kind === 'series' ? messages.works.editSeriesAction : messages.works.editAction}
          </a>
        ),
      },
    };
  });

  return (
    <div className="psb-page" data-psb="works-page">
      {header}
      <div className="psb-works-toolbar" data-psb="works-toolbar">
        <input
          type="search"
          className="psb-input psb-works-search"
          data-psb="works-search"
          value={query}
          placeholder={extra.searchPlaceholder}
          aria-label={extra.searchLabel}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        <div
          className="psb-works-filter-chips"
          role="group"
          aria-label={extra.typeFilterLabel}
          data-psb="works-type-filter"
        >
          {(
            [
              ['all', extra.typeAll],
              ['single', messages.works.kindSingle],
              ['series', messages.works.kindSeries],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="psb-button psb-button--subtle psb-button--sm"
              data-active={kindFilter === value ? 'true' : undefined}
              aria-pressed={kindFilter === value}
              onClick={() => {
                setKindFilter(value);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="psb-works-toolbar-count">
          {filteredWorks.length === props.works.length
            ? interpolate(extra.shownCount, { count: props.works.length })
            : interpolate(extra.matchedCount, {
                count: filteredWorks.length,
                total: props.works.length,
              })}
        </span>
        <div
          className="psb-works-view-toggle"
          role="group"
          aria-label={extra.viewModeLabel}
          data-psb="works-view-toggle"
        >
          <button
            type="button"
            className="psb-button psb-button--subtle psb-button--sm"
            data-active={viewMode === 'gallery' ? 'true' : undefined}
            aria-pressed={viewMode === 'gallery'}
            onClick={() => {
              setViewMode('gallery');
            }}
          >
            {extra.viewGallery}
          </button>
          <button
            type="button"
            className="psb-button psb-button--subtle psb-button--sm"
            data-active={viewMode === 'table' ? 'true' : undefined}
            aria-pressed={viewMode === 'table'}
            onClick={() => {
              setViewMode('table');
            }}
          >
            {extra.viewTable}
          </button>
        </div>
      </div>

      {filteredWorks.length === 0 ? (
        <EmptyState
          title={extra.noMatchTitle}
          description={extra.noMatchDescription}
          action={
            <button
              type="button"
              className="psb-button psb-button--secondary"
              onClick={() => {
                setQuery('');
                setKindFilter('all');
              }}
            >
              {extra.resetFilter}
            </button>
          }
        />
      ) : viewMode === 'table' ? (
        <SurfaceCard flush>
          <WorkbenchTable columns={columns()} label={messages.nav.works} rows={rows} />
        </SurfaceCard>
      ) : (
        <ul className="psb-works-gallery" data-psb="works-gallery">
          {filteredWorks.map((work) => {
            const asset = index.assetByWork.get(work.id);
            const thumbAssetId = asset?.id ?? work.coverAssetId;
            const seriesRefs =
              work.kind === 'single' ? (index.seriesByWork.get(work.id) ?? []) : [];
            return (
              <li className="psb-works-card" data-psb="works-card" key={work.id}>
                <a
                  className="psb-works-card-media-link"
                  href={workEditorHash(work.id)}
                  tabIndex={-1}
                  aria-hidden="true"
                >
                  <WorkThumb assetId={thumbAssetId} variant="card" />
                </a>
                <div className="psb-works-card-body">
                  <div className="psb-works-card-head">
                    <a
                      className="psb-works-title-link"
                      data-psb-id={work.id}
                      href={workEditorHash(work.id)}
                    >
                      {work.title}
                    </a>
                    <Badge tone={work.kind === 'series' ? 'gold' : 'neutral'}>
                      {kindLabel(work, props.seriesCounts)}
                    </Badge>
                  </div>
                  <div className="psb-works-card-meta">
                    <StatusBadge state={work.badge} label={messages.works.badges[work.badge]} />
                    {seriesRefs.length === 0 ? null : (
                      <span className="psb-works-series">
                        {seriesRefs.map((ref, position) => (
                          <span key={ref.id}>
                            {position > 0 ? '、' : null}
                            <a className="psb-works-series-link" href={workEditorHash(ref.id)}>
                              {ref.title}
                            </a>
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                </div>
                <div className="psb-works-card-footer">
                  <a
                    className="psb-button psb-button--subtle psb-button--sm"
                    href={workEditorHash(work.id)}
                  >
                    {work.kind === 'series'
                      ? messages.works.editSeriesAction
                      : messages.works.editAction}
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface WorkLibraryIndex {
  readonly assetByWork: ReadonlyMap<string, AssetSummaryView>;
  readonly seriesByWork: ReadonlyMap<
    string,
    readonly { readonly id: string; readonly title: string }[]
  >;
}

/** 一次摊平：作品 id → 行内素材；单图 id → 引用它的组照（标题按作品投影翻）。 */
function indexLibrary(
  assets: readonly AssetSummaryView[],
  usageByAssetId: Readonly<Record<string, AssetUsageView>>,
  works: readonly WorkSummaryView[],
): WorkLibraryIndex {
  const assetByWork = new Map<string, AssetSummaryView>();
  for (const asset of assets) {
    const usage = usageByAssetId[asset.id];
    if (usage === undefined) {
      continue;
    }
    if (usage.singleWorkId !== null) {
      assetByWork.set(usage.singleWorkId, asset);
    }
    for (const seriesId of usage.seriesWorkIds) {
      if (!assetByWork.has(seriesId)) {
        assetByWork.set(seriesId, asset);
      }
    }
  }

  const seriesById = new Map(
    works.filter((work) => work.kind === 'series').map((work) => [work.id, work]),
  );
  const seriesByWork = new Map<
    string,
    readonly { readonly id: string; readonly title: string }[]
  >();
  for (const work of works) {
    if (work.kind !== 'single') {
      continue;
    }
    const asset = assetByWork.get(work.id);
    const usage = asset === undefined ? undefined : usageByAssetId[asset.id];
    if (usage === undefined || usage.seriesWorkIds.length === 0) {
      continue;
    }
    seriesByWork.set(
      work.id,
      usage.seriesWorkIds.map((id) => ({
        id,
        title: seriesById.get(id)?.title ?? messages.works.kindSeries,
      })),
    );
  }
  return { assetByWork, seriesByWork };
}

function WorkThumb(props: {
  readonly assetId: string | null | undefined;
  readonly variant: 'compact' | 'card';
}): ReactElement {
  const url = useSafeAssetImageUrl(props.assetId, 480);
  const ready = props.assetId !== undefined && props.assetId !== null && url !== null;
  const className = props.variant === 'card' ? 'psb-works-card-thumb' : 'psb-works-thumb';
  return (
    <span className={className} data-image={ready ? 'ready' : 'placeholder'}>
      {ready ? (
        <img alt="" src={url} />
      ) : (
        <span className="psb-works-thumb-placeholder">{messages.works.thumbnailPlaceholder}</span>
      )}
    </span>
  );
}

/** kind 文案：单图「单图」；组照有成员数给「组照 · N 张」，没有就「组照」。 */
function kindLabel(work: WorkSummaryView, seriesCounts: Readonly<Record<string, number>>): string {
  if (work.kind === 'single') {
    return messages.works.kindSingle;
  }
  const count = seriesCounts[work.id];
  return count === undefined
    ? messages.works.kindSeries
    : interpolate(messages.works.seriesCount, { count });
}
