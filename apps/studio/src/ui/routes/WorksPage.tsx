/**
 * 作品列表（容器 + 纯视图）：对象视图表格 + 空态，与媒体编辑器共用页头。
 *
 * 缩略图与「所属组照」来自 `GET /api/library` 的 usage（一次取齐，替代逐作品
 * 请求详情）：单图按 `usage.singleWorkId` 认领素材，组照取任一成员的素材作
 * 行内缩略图（不声称是封面）。组照成员数仍走 `library.series`，取不到回退
 * 「组照」。服务端 work 投影没有更新时间，表格不摆假时间（登记在 B1 报告）。
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { EmptyState, PageHeader, StatusBadge, SurfaceCard, WorkbenchTable } from '@psb/ui-kit';
import type { WorkbenchTableColumn } from '@psb/ui-kit';

import { interpolate, messages } from '../app/messages.js';
import { routeToHash, workEditorHash } from '../app/router.js';
import type { StudioClient } from '../data/client.js';
import { useAssetImageUrl } from '../data/image-context.js';
import type { AssetSummaryView, AssetUsageView, WorkSummaryView } from '../data/types.js';

export interface WorksPageProps {
  readonly client: StudioClient;
  readonly works: readonly WorkSummaryView[];
  readonly total: number;
  /** `/api/state` 的素材投影：行内缩略图与所属组照用。 */
  readonly assets?: readonly AssetSummaryView[];
  /**
   * 组照解散后的焦点迁移目标（visual-restoration-plan.md:354）：StudioApp 在
   * 解散成功时算好相邻作品 id 传入；本页在列表落地后聚焦其标题链接，清空后
   * 聚焦空态主按钮（导入照片）。落焦完成经 onFocused 回调清掉提示。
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

  // 焦点迁移（解散组照 → 跳回本列表）：目标行落地即聚焦标题链接；列表空了
  // 聚焦空态主按钮（导入照片）。目标还没出现（重拉未落地）就等下一次 works
  // 变化，不提前清账；目标彻底不存在则保持静默（无害的悬置请求）。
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
}

// 表头文案渲染时取（Wave 13 S4）：模块级常量存 messages 的字符串值会锁死
// 加载时的语言，?lang=en 下表头不翻译（与页面列表同款在案偏差）。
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
  const header = (
    <PageHeader
      title={messages.nav.works}
      description={interpolate(messages.works.description, { count: props.total })}
    />
  );
  if (props.works.length === 0) {
    return (
      <div>
        {header}
        <EmptyState
          title={messages.works.emptyTitle}
          description={messages.works.emptyDescription}
          action={
            <a className="psb-button psb-button--primary" href={routeToHash('import')}>
              {messages.works.importAction}
            </a>
          }
        />
      </div>
    );
  }

  const index = indexLibrary(props.assets, props.usageByAssetId, props.works);
  const rows = props.works.map((work) => {
    const asset = index.assetByWork.get(work.id);
    const seriesRefs = work.kind === 'single' ? (index.seriesByWork.get(work.id) ?? []) : [];
    return {
      id: work.id,
      cells: {
        title: (
          <span className="psb-works-title-cell">
            <WorkThumb asset={asset} />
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
          <a className="psb-button psb-button--ghost psb-button--sm" href={workEditorHash(work.id)}>
            {work.kind === 'series' ? messages.works.editSeriesAction : messages.works.editAction}
          </a>
        ),
      },
    };
  });

  return (
    <div>
      <PageHeader
        title={messages.nav.works}
        description={interpolate(messages.works.description, { count: props.total })}
        actions={
          <a className="psb-button psb-button--primary" href={routeToHash('import')}>
            {messages.works.importAction}
          </a>
        }
      />
      <SurfaceCard flush>
        <WorkbenchTable columns={columns()} label={messages.nav.works} rows={rows} />
      </SurfaceCard>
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

function WorkThumb(props: { asset: AssetSummaryView | undefined }): ReactElement {
  const url = useAssetImageUrl(props.asset?.id, 480);
  const ready = props.asset !== undefined && url !== null;
  return (
    <span className="psb-works-thumb" data-image={ready ? 'ready' : 'placeholder'}>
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
