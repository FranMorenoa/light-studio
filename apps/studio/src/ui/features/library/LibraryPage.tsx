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
import { EmptyState } from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages } from '../../app/messages.js';
import { buttonStyle, headingStyle, inputStyle, mutedStyle, pageStyle } from '../../app/styles.js';
import type { StudioClient } from '../../data/client.js';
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
      filtered={filterAssets(props.assets, query, kind)}
      usageById={usageById}
      onOpen={openDetail}
      detail={detail}
      onCloseDetail={closeDetail}
      works={props.works}
      selectedIds={selectedIds}
      onToggleSelect={toggleSelect}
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
    <div style={pageStyle}>
      <h2 style={headingStyle}>{messages.library.heading}</h2>
      <label style={{ display: 'block', marginBottom: 'var(--space-2)' }}>
        <span style={mutedStyle}>{messages.library.searchLabel}</span>
        <input
          style={inputStyle}
          value={props.query}
          placeholder={messages.library.searchPlaceholder}
          aria-label={messages.library.searchLabel}
          onChange={(event) => {
            props.onQueryChange(event.target.value);
          }}
        />
      </label>
      <label style={{ display: 'block', marginBottom: 'var(--space-2)' }}>
        <span style={mutedStyle}>{messages.library.filterLabel}</span>
        <select
          style={inputStyle}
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
      </label>
      <p style={mutedStyle}>
        {interpolate(messages.library.total, { count: props.filtered.length })}
      </p>
      {props.selectedIds.length > 0 ? (
        <CreateSeriesBar
          selectedIds={props.selectedIds}
          assets={props.assets}
          coverAssetId={props.coverAssetId}
          onCoverChange={props.onCoverChange}
          onCreate={props.onCreateSeries}
          creating={props.creating}
          createError={props.createError}
          onClearSelection={props.onClearSelection}
        />
      ) : null}
      {empty}
      {props.filtered.length === 0 ? null : (
        <AssetGrid
          filtered={props.filtered}
          usageById={props.usageById}
          onOpen={props.onOpen}
          selectedIds={props.selectedIds}
          onToggleSelect={props.onToggleSelect}
        />
      )}
      <DetailSidebar
        detail={props.detail}
        works={props.works}
        assets={props.assets}
        onClose={props.onCloseDetail}
        onReveal={props.onReveal}
      />
    </div>
  );
}

/**
 * 建组照操作条：有勾选时出现——已选计数、封面下拉（跟随首张 / 已勾选素材）、
 * 「建组照」与「取消选择」。封面选项只列已勾选的素材，选项集合本身保证了
 * 「cover ∈ members」，服务端仍是最终权限（studio-http.md §3 的 precondition）。
 */
function CreateSeriesBar(props: {
  readonly selectedIds: readonly string[];
  readonly assets: readonly AssetSummaryView[];
  readonly coverAssetId: string | null;
  readonly onCoverChange: (id: string | null) => void;
  readonly onCreate: () => void;
  readonly creating: boolean;
  readonly createError: ErrorKind | null;
  readonly onClearSelection: () => void;
}): ReactElement {
  const selectedAssets = props.selectedIds
    .map((id) => props.assets.find((asset) => asset.id === id))
    .filter((asset): asset is AssetSummaryView => asset !== undefined);
  return (
    <section
      aria-label={messages.library.createSeriesBarLabel}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 'var(--space-2)',
        padding: 'var(--space-2) var(--space-3)',
        border: '1px solid var(--line)',
        marginBottom: 'var(--space-3)',
      }}
    >
      <strong>
        {interpolate(messages.library.selectedCount, { count: props.selectedIds.length })}
      </strong>
      <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
        <span style={mutedStyle}>{messages.library.coverLabel}</span>
        <select
          style={inputStyle}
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
      <button type="button" style={buttonStyle} disabled={props.creating} onClick={props.onCreate}>
        {props.creating ? messages.library.creating : messages.library.createSeries}
      </button>
      <button type="button" style={buttonStyle} onClick={props.onClearSelection}>
        {messages.library.clearSelection}
      </button>
      {props.createError === null ? null : (
        <p role="alert" style={{ margin: 0 }}>
          {messages.library.createFailed}：{errorKindLabels[props.createError]}
        </p>
      )}
    </section>
  );
}

/** 素材网格：卡片可点开详情，卡片前的勾选框进建组照的多选（勾选顺序 = members 顺序）。 */
function AssetGrid(props: {
  readonly filtered: readonly AssetSummaryView[];
  readonly usageById: Readonly<Record<string, AssetUsageView>>;
  readonly onOpen: (id: string) => void;
  readonly selectedIds: readonly string[];
  readonly onToggleSelect: (id: string, selected: boolean) => void;
}): ReactElement {
  const cardStyle = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 'var(--space-1)',
    padding: 'var(--space-3)',
    border: '1px solid var(--line)',
    background: 'var(--raised)',
    cursor: 'pointer',
    textAlign: 'left',
    width: '100%',
    fontFamily: 'var(--sans)',
    fontSize: 'var(--text-base)',
    color: 'var(--ink)',
  } as const;
  return (
    <ul
      style={{
        listStyle: 'none',
        margin: 0,
        padding: 0,
        display: 'grid',
        gap: 'var(--space-3)',
        gridTemplateColumns: 'repeat(auto-fill, minmax(10rem, 1fr))',
      }}
    >
      {props.filtered.map((asset) => {
        const usage = props.usageById[asset.id];
        const used = usage === undefined ? false : isUsed(usage);
        const selected = props.selectedIds.includes(asset.id);
        return (
          <li key={asset.id}>
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 'var(--space-1)',
              }}
            >
              <input
                type="checkbox"
                checked={selected}
                aria-label={interpolate(messages.library.selectAria, { title: asset.title })}
                onChange={(event) => {
                  props.onToggleSelect(asset.id, event.currentTarget.checked);
                }}
              />
              <button
                type="button"
                style={cardStyle}
                onClick={() => {
                  props.onOpen(asset.id);
                }}
              >
                <span>{asset.title}</span>
                <span style={mutedStyle}>
                  {asset.width}×{asset.height}
                </span>
                {used ? <span>{messages.library.usageMark}</span> : null}
              </button>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** 详情侧栏：尺寸、sha256 前 8 位、被哪些作品/组照引用（workId 翻标题）；
 * 桌面壳里多一个「在文件夹中显示」按钮（D-148）。 */
function DetailSidebar(props: {
  readonly detail: LibraryDetailState;
  readonly works: readonly WorkSummaryView[];
  readonly assets: readonly AssetSummaryView[];
  readonly onClose: () => void;
  readonly onReveal?: ((assetPath: string) => void) | undefined;
}): ReactElement {
  if (props.detail.phase === 'idle') {
    return <></>;
  }
  const workTitle = (workId: string): string =>
    props.works.find((work) => work.id === workId)?.title ?? workId;
  const ready = props.detail.phase === 'ready' ? props.detail.detail : null;
  const readyAssetId = props.detail.phase === 'ready' ? props.detail.assetId : null;
  const readyAssetPath =
    readyAssetId === null
      ? null
      : (props.assets.find((asset) => asset.id === readyAssetId)?.path ?? null);
  const canReveal = typeof window !== 'undefined' && window.psbDesktop !== undefined;
  const usage = ready === null ? null : ready.usage;
  const seriesTitles = usage === null ? [] : usage.seriesWorkIds.map(workTitle);
  return (
    <section
      aria-label={messages.library.detailHeading}
      style={{
        marginTop: 'var(--space-4)',
        padding: 'var(--space-3)',
        border: '1px solid var(--line)',
        background: 'var(--raised)',
      }}
    >
      <h3 style={{ ...headingStyle, margin: '0 0 var(--space-2)' }}>
        {messages.library.detailHeading}
      </h3>
      <button type="button" style={buttonStyle} onClick={props.onClose}>
        {messages.library.detailClose}
      </button>
      {props.detail.phase === 'loading' ? (
        <p role="status">{messages.library.detailLoading}</p>
      ) : null}
      {props.detail.phase === 'failed' ? (
        <p role="alert">
          {messages.library.detailLoadFailed}：{errorKindLabels[props.detail.errorKind]}
        </p>
      ) : null}
      {ready !== null && usage !== null ? (
        <>
          <p>{props.assets.find((asset) => asset.id === readyAssetId)?.title ?? readyAssetId}</p>
          <dl
            style={{
              display: 'grid',
              gridTemplateColumns: 'max-content 1fr',
              columnGap: 'var(--space-4)',
              rowGap: 'var(--space-1)',
              margin: 0,
            }}
          >
            <dt style={mutedStyle}>{messages.library.detailLabels.dimensions}</dt>
            <dd style={{ margin: 0 }}>
              {ready.width}×{ready.height}
            </dd>
            <dt style={mutedStyle}>{messages.library.detailLabels.sha256}</dt>
            <dd style={{ margin: 0 }}>{ready.sha256.slice(0, 8)}</dd>
          </dl>
          {canReveal && readyAssetPath !== null && props.onReveal !== undefined ? (
            <button
              type="button"
              style={{ ...buttonStyle, marginTop: 'var(--space-2)' }}
              onClick={() => {
                props.onReveal?.(readyAssetPath);
              }}
            >
              {messages.library.revealInFolder}
            </button>
          ) : null}
          <h4 style={{ margin: 'var(--space-3) 0 var(--space-1)' }}>
            {messages.library.usageHeading}
          </h4>
          {isUsed(usage) ? (
            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'max-content 1fr',
                columnGap: 'var(--space-4)',
                rowGap: 'var(--space-1)',
                margin: 0,
              }}
            >
              <dt style={mutedStyle}>{messages.library.usageSingleLabel}</dt>
              <dd style={{ margin: 0 }}>
                {usage.singleWorkId === null ? '—' : workTitle(usage.singleWorkId)}
              </dd>
              <dt style={mutedStyle}>{messages.library.usageSeriesLabel}</dt>
              <dd style={{ margin: 0 }}>
                {seriesTitles.length === 0 ? '—' : seriesTitles.join('、')}
              </dd>
            </dl>
          ) : (
            <p style={mutedStyle}>{messages.library.usageNone}</p>
          )}
        </>
      ) : null}
    </section>
  );
}
