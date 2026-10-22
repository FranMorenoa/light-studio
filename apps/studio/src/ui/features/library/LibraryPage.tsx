/**
 * 素材库页（Wave 4 S2 网格与详情；S3 加多选建组照；ADR-0026 §3-5 拍板后接
 * 聚合路由）：网格、搜索（按文件名/标题）、类型筛选、空态、被引用标记、
 * 多选 →「建组照」。
 *
 * 数据面（studio-http.md §3）：列表来自 `/api/state` 的 `assets` 投影（容器由
 * StudioApp 传入）；「被引用」标记走 `GET /api/library` 一次拿全量 usage（与
 * `GET /api/content/asset/:id` 同一处实现的反向查询，替代此前逐素材 N 次轻量
 * GET）；详情侧栏点开时仍按 id 调 asset/:id（单份详情带引用，不用为侧栏再
 * 解析聚合载荷）。失败的素材只是不亮标记，不挡整页。
 *
 * 展示逻辑全部收在 `LibraryView`（纯 props），容器只管状态与请求——与导入页同款，
 * renderToStaticMarkup 测视图（输入与点击的交互归 e2e，D-112）。建组照走
 * `POST /api/content/work`（kind series，members = 勾选顺序，封面可选），成功后经
 * `onOpenWork` 跳到组照编辑；不在界面里重写服务端校验（cover ∈ members 由服务端
 * 拦，界面只在选项里给已勾选的素材）。
 */
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { AssetCard, EmptyState, Lightbox, PageHeader } from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages } from '../../app/messages.js';
import type { StudioClient } from '../../data/client.js';
import { useAssetImageUrl } from '../../data/image-context.js';
import type {
  AssetDetailPayload,
  AssetSummaryView,
  AssetUsageView,
  ErrorKind,
  WorkSummaryView,
} from '../../data/types.js';
import { filterAssets, isUsed } from './library-filter.js';
import type { LibraryKindFilter } from './library-filter.js';

/** 详情侧栏的四态：未打开 / 读取中 / 就绪 / 失败（errorKind 兜底）。 */
export type LibraryDetailState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'loading'; assetId: string }>
  | Readonly<{ phase: 'ready'; assetId: string; detail: AssetDetailPayload }>
  | Readonly<{ phase: 'failed'; errorKind: ErrorKind }>;

export interface LibraryPageProps {
  readonly client: StudioClient;
  /** `/api/state` 的 `assets` 投影（容器随快照刷新重传）。 */
  readonly assets: readonly AssetSummaryView[];
  /** 作品列表：把 usage 里的 workId 翻成标题（没有的回落显示 id）。 */
  readonly works: readonly WorkSummaryView[];
  /** 建组照成功后跳到组照编辑（外层实现成设置 hash；测试可注入假函数）。 */
  readonly onOpenWork?: (workId: string) => void;
  /**
   * 建组照成功后通知外层重拉 `/api/state`（Wave 5 S6 修）：不刷新的话，路由按
   * 旧的作品列表找不到新 series，会把组照 id 渲染成单图编辑页（e2e 实测踩中）。
   */
  readonly onImported?: () => void;
}

export function LibraryPage(props: LibraryPageProps): ReactElement {
  const client = props.client;
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LibraryKindFilter>('all');
  const [usageById, setUsageById] = useState<Readonly<Record<string, AssetUsageView>>>({});
  const [detail, setDetail] = useState<LibraryDetailState>({ phase: 'idle' });
  // 多选建组照：勾选顺序即 members 顺序（先选的排前面，所见即所得）。
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [coverAssetId, setCoverAssetId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<ErrorKind | null>(null);

  const filtered = filterAssets(props.assets, query, kind);

  // 网格「被引用」标记：`GET /api/library` 一次拿全量 usage（ADR-0026 §3-5
  // 拍板，替代逐素材 N 次 asset/:id）；失败的素材只是不亮标记，不挡整页。
  // 空载荷同一条回调，不在 effect 体里同步 setState。
  useEffect(() => {
    let cancelled = false;
    void client.library().then((result) => {
      if (cancelled || !result.ok) {
        return;
      }
      const next: Record<string, AssetUsageView> = {};
      result.value.assets.forEach((asset) => {
        next[asset.id] = asset.usage;
      });
      setUsageById(next);
    });
    return () => {
      cancelled = true;
    };
  }, [client, props.assets]);

  const openDetail = useCallback(
    (id: string) => {
      setDetail({ phase: 'loading', assetId: id });
      void client.assetDetail(id).then((result) => {
        setDetail(
          result.ok
            ? { phase: 'ready', assetId: id, detail: result.value }
            : { phase: 'failed', errorKind: result.errorKind },
        );
      });
    },
    [client],
  );

  const closeDetail = useCallback(() => {
    setDetail({ phase: 'idle' });
  }, []);

  const toggleSelect = useCallback((id: string, selected: boolean): void => {
    setSelectedIds((current) =>
      selected
        ? current.includes(id)
          ? current
          : [...current, id]
        : current.filter((member) => member !== id),
    );
  }, []);

  // 全选当前筛选：与已有勾选取并集（先选顺序不变，新勾的按网格顺序追加）。
  const selectAllFiltered = useCallback((): void => {
    setSelectedIds((current) => {
      const next = [...current];
      filtered.forEach((asset) => {
        if (!next.includes(asset.id)) {
          next.push(asset.id);
        }
      });
      return next;
    });
  }, [filtered]);

  const clearSelection = useCallback((): void => {
    setSelectedIds([]);
    setCoverAssetId(null);
    setCreateError(null);
  }, []);

  const createSeries = useCallback((): void => {
    if (creating || selectedIds.length === 0) {
      return;
    }
    // 封面只能从当前勾选里选：集合变化后残留的旧选择回落「跟随首张」。
    const cover = coverAssetId !== null && selectedIds.includes(coverAssetId) ? coverAssetId : null;
    setCreating(true);
    setCreateError(null);
    void client
      .createWork({ kind: 'series', members: selectedIds, coverAssetId: cover })
      .then((result) => {
        setCreating(false);
        if (result.ok) {
          setSelectedIds([]);
          setCoverAssetId(null);
          props.onImported?.();
          props.onOpenWork?.(result.value.id);
        } else {
          setCreateError(result.errorKind);
        }
      });
  }, [client, coverAssetId, creating, props, selectedIds]);

  // 「在文件夹中显示」（D-148，仅壳路径）：素材路径是相对项目根的，交给主进程
  // resolve + 校验后再 shell.showItemInFolder。
  const revealAsset = useCallback((assetPath: string): void => {
    void window.psbDesktop?.revealInFolder(assetPath);
  }, []);

  return (
    <LibraryView
      query={query}
      onQueryChange={setQuery}
      kind={kind}
      onKindChange={setKind}
      assets={props.assets}
      filtered={filtered}
      usageById={usageById}
      onOpen={openDetail}
      detail={detail}
      onCloseDetail={closeDetail}
      works={props.works}
      selectedIds={selectedIds}
      onToggleSelect={toggleSelect}
      onSelectAllFiltered={selectAllFiltered}
      coverAssetId={coverAssetId}
      onCoverChange={setCoverAssetId}
      onCreateSeries={createSeries}
      creating={creating}
      createError={createError}
      onClearSelection={clearSelection}
      onReveal={revealAsset}
    />
  );
}

export interface LibraryViewProps {
  readonly query: string;
  readonly onQueryChange: (value: string) => void;
  readonly kind: LibraryKindFilter;
  readonly onKindChange: (value: LibraryKindFilter) => void;
  /** 全量素材（区分「空库」与「筛选后为空」两种空态）。 */
  readonly assets: readonly AssetSummaryView[];
  /** 过滤后的网格内容（容器算好传入，视图不做业务判断）。 */
  readonly filtered: readonly AssetSummaryView[];
  readonly usageById: Readonly<Record<string, AssetUsageView>>;
  readonly onOpen: (id: string) => void;
  readonly detail: LibraryDetailState;
  readonly onCloseDetail: () => void;
  readonly works: readonly WorkSummaryView[];
  /** 多选建组照：勾选顺序即 members 顺序（S3）。 */
  readonly selectedIds: readonly string[];
  readonly onToggleSelect: (id: string, selected: boolean) => void;
  /** 全选当前筛选：并集，不清掉筛选之外的已选。 */
  readonly onSelectAllFiltered: () => void;
  readonly coverAssetId: string | null;
  readonly onCoverChange: (id: string | null) => void;
  readonly onCreateSeries: () => void;
  readonly creating: boolean;
  readonly createError: ErrorKind | null;
  readonly onClearSelection: () => void;
  /** 「在文件夹中显示」（仅壳路径；可选——renderToStaticMarkup 测试不用传）。 */
  readonly onReveal?: (assetPath: string) => void;
}

export function LibraryView(props: LibraryViewProps): ReactElement {
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // 灯箱只收图片：视频没有首帧，点开只进详情，不装成一张空图。
  const lightboxAssets = props.filtered.filter((asset) => asset.mime.startsWith('image/'));

  const openAsset = useCallback(
    (assetId: string): void => {
      props.onOpen(assetId);
      const index = lightboxAssets.findIndex((asset) => asset.id === assetId);
      setLightboxIndex(index >= 0 ? index : null);
    },
    [lightboxAssets, props],
  );

  const closeLightbox = useCallback((): void => {
    setLightboxIndex(null);
  }, []);

  const empty =
    props.assets.length === 0 ? (
      <EmptyState
        title={messages.library.emptyTitle}
        description={messages.library.emptyDescription}
      />
    ) : props.filtered.length === 0 ? (
      <EmptyState
        title={messages.library.noMatchTitle}
        description={messages.library.noMatchDescription}
      />
    ) : null;

  return (
    <div className="psb-page">
      <PageHeader title={messages.library.heading} description={messages.library.description} />
      <div className="psb-library-toolbar">
        <input
          className="psb-input"
          value={props.query}
          placeholder={messages.library.searchPlaceholder}
          aria-label={messages.library.searchLabel}
          onChange={(event) => {
            props.onQueryChange(event.target.value);
          }}
        />
        <select
          className="psb-input"
          value={props.kind}
          aria-label={messages.library.filterLabel}
          onChange={(event) => {
            props.onKindChange(event.target.value as LibraryKindFilter);
          }}
        >
          <option value="all">{messages.library.filterAll}</option>
          <option value="image">{messages.library.filterImage}</option>
          <option value="video">{messages.library.filterVideo}</option>
        </select>
        <span className="psb-library-count">
          {interpolate(messages.library.total, { count: props.filtered.length })}
        </span>
        <div className="psb-library-view" role="group" aria-label={messages.library.viewLabel}>
          <button
            type="button"
            data-active={view === 'grid'}
            aria-pressed={view === 'grid'}
            onClick={() => {
              setView('grid');
            }}
          >
            {messages.library.viewGrid}
          </button>
          <button
            type="button"
            data-active={view === 'list'}
            aria-pressed={view === 'list'}
            onClick={() => {
              setView('list');
            }}
          >
            {messages.library.viewList}
          </button>
        </div>
      </div>
      <div className="psb-library-layout">
        <div className="psb-library-main">
          {empty}
          {props.filtered.length === 0 ? null : (
            <ul className="psb-library-grid" data-view={view}>
              {props.filtered.map((asset) => {
                const usage = props.usageById[asset.id];
                const used = usage === undefined ? false : isUsed(usage);
                const selected = props.selectedIds.includes(asset.id);
                return (
                  <li key={asset.id}>
                    <LibraryAssetCard
                      asset={asset}
                      used={used}
                      selected={selected}
                      onSelect={(next) => {
                        props.onToggleSelect(asset.id, next);
                      }}
                      onOpen={() => {
                        openAsset(asset.id);
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <DetailSidebar
          detail={props.detail}
          works={props.works}
          assets={props.assets}
          onClose={props.onCloseDetail}
          onReveal={props.onReveal}
        />
      </div>
      {props.assets.length === 0 ? null : (
        <SelectionBar
          assets={props.assets}
          filteredIds={props.filtered.map((asset) => asset.id)}
          selectedIds={props.selectedIds}
          coverAssetId={props.coverAssetId}
          onCoverChange={props.onCoverChange}
          onCreate={props.onCreateSeries}
          creating={props.creating}
          createError={props.createError}
          onClearSelection={props.onClearSelection}
          onSelectAll={props.onSelectAllFiltered}
        />
      )}
      <LibraryLightbox
        assets={lightboxAssets}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
        onClose={closeLightbox}
      />
    </div>
  );
}

/**
 * 多选条：已选计数、「不在当前筛选」提示、全选当前筛选 / 清除 / 建组照。
 * 封面选项只列已勾选的素材——选项集合本身保证了 cover ∈ members，服务端
 * 仍是最终权限（studio-http.md §3 的 precondition）。
 */
function SelectionBar(props: {
  readonly assets: readonly AssetSummaryView[];
  readonly filteredIds: readonly string[];
  readonly selectedIds: readonly string[];
  readonly coverAssetId: string | null;
  readonly onCoverChange: (id: string | null) => void;
  readonly onCreate: () => void;
  readonly creating: boolean;
  readonly createError: ErrorKind | null;
  readonly onClearSelection: () => void;
  readonly onSelectAll: () => void;
}): ReactElement {
  const selectedAssets = props.selectedIds
    .map((id) => props.assets.find((asset) => asset.id === id))
    .filter((asset): asset is AssetSummaryView => asset !== undefined);
  const hidden = props.selectedIds.filter((id) => !props.filteredIds.includes(id)).length;
  const allSelected =
    props.filteredIds.length > 0 && props.filteredIds.every((id) => props.selectedIds.includes(id));
  return (
    <section aria-label={messages.library.createSeriesBarLabel} className="psb-library-selection">
      <span className="psb-library-selection-count">
        {interpolate(messages.library.selectedCount, { count: props.selectedIds.length })}
      </span>
      {hidden > 0 ? (
        <span className="psb-library-hint">
          {interpolate(messages.library.selectedHidden, {
            count: props.selectedIds.length,
            hidden,
          })}
        </span>
      ) : null}
      <button
        type="button"
        className="psb-button psb-button--ghost psb-button--sm"
        disabled={props.filteredIds.length === 0 || allSelected}
        onClick={props.onSelectAll}
      >
        {messages.library.selectAll}
      </button>
      <button
        type="button"
        className="psb-button psb-button--ghost psb-button--sm"
        disabled={props.selectedIds.length === 0}
        onClick={props.onClearSelection}
      >
        {messages.library.clearSelection}
      </button>
      {props.selectedIds.length === 0 ? null : (
        <label className="psb-library-selection-cover">
          <span>{messages.library.coverLabel}</span>
          <select
            className="psb-input"
            value={props.coverAssetId ?? ''}
            aria-label={messages.library.coverLabel}
            onChange={(event) => {
              props.onCoverChange(event.target.value === '' ? null : event.target.value);
            }}
          >
            <option value="">{messages.library.coverFollowFirst}</option>
            {selectedAssets.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        className="psb-button psb-button--primary"
        disabled={props.creating || props.selectedIds.length === 0}
        onClick={props.onCreate}
      >
        {props.creating ? messages.library.creating : messages.library.createSeries}
      </button>
      {props.createError === null ? null : (
        <p role="alert" className="psb-library-hint">
          {messages.library.createFailed}：{errorKindLabels[props.createError]}
        </p>
      )}
    </section>
  );
}

/** 单张素材卡：取 480 档缩略图；视频不取图，只显示类型图标。 */
function LibraryAssetCard(props: {
  readonly asset: AssetSummaryView;
  readonly used: boolean;
  readonly selected: boolean;
  readonly onSelect: (selected: boolean) => void;
  readonly onOpen: () => void;
}): ReactElement {
  const isVideo = props.asset.mime.startsWith('video/');
  const imageUrl = useAssetImageUrl(isVideo ? null : props.asset.id, 480);
  return (
    <AssetCard
      title={props.asset.title}
      fallbackLabel={fileNameOf(props.asset.path)}
      meta={`${props.asset.width}×${props.asset.height}`}
      imageUrl={imageUrl}
      kind={isVideo ? 'video' : 'image'}
      selected={props.selected}
      selectionLabel={interpolate(messages.library.selectAria, { title: props.asset.title })}
      onSelect={props.onSelect}
      openLabel={interpolate(messages.library.openAria, { title: props.asset.title })}
      onOpen={props.onOpen}
      usageLabel={props.used ? messages.library.usageMark : undefined}
    />
  );
}

/** 详情卡：未选时占位；就绪后显示尺寸、sha256 前 8 位与被引用作品；
 * 桌面壳里多一个「在文件夹中显示」按钮（D-148）。 */
function DetailSidebar(props: {
  readonly detail: LibraryDetailState;
  readonly works: readonly WorkSummaryView[];
  readonly assets: readonly AssetSummaryView[];
  readonly onClose: () => void;
  readonly onReveal?: ((assetPath: string) => void) | undefined;
}): ReactElement {
  const workTitle = (workId: string): string =>
    props.works.find((work) => work.id === workId)?.title ?? workId;
  const ready = props.detail.phase === 'ready' ? props.detail.detail : null;
  const readyAssetId = props.detail.phase === 'ready' ? props.detail.assetId : null;
  const readyAsset =
    readyAssetId === null ? undefined : props.assets.find((asset) => asset.id === readyAssetId);
  const canReveal = typeof window !== 'undefined' && window.psbDesktop !== undefined;
  const usage = ready === null ? null : ready.usage;
  const seriesTitles = usage === null ? [] : usage.seriesWorkIds.map(workTitle);
  return (
    <aside aria-label={messages.library.detailHeading} className="psb-library-detail">
      <div className="psb-library-detail-head">
        <h2 className="psb-library-detail-title">
          {readyAsset?.title ?? messages.library.detailHeading}
        </h2>
        {props.detail.phase === 'idle' ? null : (
          <button
            type="button"
            className="psb-button psb-button--ghost psb-button--sm"
            onClick={props.onClose}
          >
            {messages.library.detailClose}
          </button>
        )}
      </div>
      {props.detail.phase === 'idle' ? (
        <p className="psb-library-detail-empty">{messages.library.detailPlaceholder}</p>
      ) : null}
      {props.detail.phase === 'loading' ? (
        <p className="psb-library-detail-empty" role="status">
          {messages.library.detailLoading}
        </p>
      ) : null}
      {props.detail.phase === 'failed' ? (
        <p className="psb-library-detail-empty" role="alert">
          {messages.library.detailLoadFailed}：{errorKindLabels[props.detail.errorKind]}
        </p>
      ) : null}
      {ready !== null && usage !== null ? (
        <>
          <dl className="psb-library-detail-list">
            <dt>{messages.library.detailLabels.dimensions}</dt>
            <dd>
              {ready.width}×{ready.height}
            </dd>
            <dt>{messages.library.detailLabels.sha256}</dt>
            <dd>{ready.sha256.slice(0, 8)}</dd>
          </dl>
          {canReveal && readyAsset !== undefined && props.onReveal !== undefined ? (
            <button
              type="button"
              className="psb-button psb-button--ghost psb-button--sm"
              onClick={() => {
                props.onReveal?.(readyAsset.path);
              }}
            >
              {messages.library.revealInFolder}
            </button>
          ) : null}
          <h3 className="psb-library-detail-subheading">{messages.library.usageHeading}</h3>
          {isUsed(usage) ? (
            <dl className="psb-library-detail-list">
              <dt>{messages.library.usageSingleLabel}</dt>
              <dd>{usage.singleWorkId === null ? '—' : workTitle(usage.singleWorkId)}</dd>
              <dt>{messages.library.usageSeriesLabel}</dt>
              <dd>{seriesTitles.length === 0 ? '—' : seriesTitles.join('、')}</dd>
            </dl>
          ) : (
            <p className="psb-library-detail-empty">{messages.library.usageNone}</p>
          )}
        </>
      ) : null}
    </aside>
  );
}

/** 灯箱：1440 档；开态结构走 Portal（SSR 不渲染），交互由 e2e 断言。 */
function LibraryLightbox(props: {
  readonly assets: readonly AssetSummaryView[];
  readonly index: number | null;
  readonly onIndexChange: (index: number) => void;
  readonly onClose: () => void;
}): ReactElement {
  const count = props.assets.length;
  const clamped =
    props.index === null || count === 0 ? null : Math.min(Math.max(props.index, 0), count - 1);
  const current = clamped === null ? null : (props.assets[clamped] ?? null);
  const imageUrl = useAssetImageUrl(current?.id, 1440);
  return (
    <Lightbox
      open={clamped !== null}
      items={props.assets.map((asset) => ({
        id: asset.id,
        title: asset.title,
        imageUrl: current !== null && asset.id === current.id ? imageUrl : null,
        caption: `${asset.width}×${asset.height}`,
      }))}
      index={clamped ?? 0}
      onIndexChange={props.onIndexChange}
      onClose={props.onClose}
      label={messages.library.lightboxLabel}
      closeLabel={messages.library.lightboxClose}
      prevLabel={messages.library.lightboxPrev}
      nextLabel={messages.library.lightboxNext}
      failedLabel={current === null ? undefined : fileNameOf(current.path)}
    />
  );
}

function fileNameOf(assetPath: string): string {
  return assetPath.split('/').pop() ?? assetPath;
}
