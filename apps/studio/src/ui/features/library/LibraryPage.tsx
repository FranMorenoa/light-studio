/**
 * 素材库页（Wave 4 S2）：网格、搜索（按文件名/标题）、类型筛选、空态、被引用标记。
 *
 * 数据面（studio-http.md §3，本树 S1 已交付）：列表来自 `/api/state` 的 `assets`
 * 投影（容器由 StudioApp 传入）；usage 只在 `GET /api/content/asset/:id` 上——契约
 * 没有批量路由，网格的「被引用」标记靠挂载时逐个取一次详情（本地单用户工具，
 * N 次轻量 GET 可接受；失败的素材只是不亮标记，不挡整页）。
 *
 * 展示逻辑全部收在 `LibraryView`（纯 props），容器只管状态与请求——与导入页同款，
 * renderToStaticMarkup 测视图（输入与点击的交互归 e2e，D-112）。本页只读：不改
 * assets.json、不建作品（建组照入口在 S3），不在界面里重写服务端校验。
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
}

export function LibraryPage(props: LibraryPageProps): ReactElement {
  const client = props.client;
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LibraryKindFilter>('all');
  const [usageById, setUsageById] = useState<Readonly<Record<string, AssetUsageView>>>({});
  const [detail, setDetail] = useState<LibraryDetailState>({ phase: 'idle' });

  // 网格「被引用」标记：挂载（或列表刷新）后按素材取一次 usage；失败的不亮标记。
  // 空列表走 Promise.all([]) 的同一条回调，不在 effect 体里同步 setState。
  useEffect(() => {
    let cancelled = false;
    void Promise.all(props.assets.map((asset) => client.assetDetail(asset.id))).then((results) => {
      if (cancelled) {
        return;
      }
      const next: Record<string, AssetUsageView> = {};
      props.assets.forEach((asset, index) => {
        const result = results[index];
        if (result !== undefined && result.ok) {
          next[asset.id] = result.value.usage;
        }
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
      {empty}
      {props.filtered.length === 0 ? null : (
        <AssetGrid filtered={props.filtered} usageById={props.usageById} onOpen={props.onOpen} />
      )}
      <DetailSidebar
        detail={props.detail}
        works={props.works}
        assets={props.assets}
        onClose={props.onCloseDetail}
      />
    </div>
  );
}

/** 素材网格：每个卡片可点开详情；usage 已知的按 `isUsed` 亮「被引用」标记。 */
function AssetGrid(props: {
  readonly filtered: readonly AssetSummaryView[];
  readonly usageById: Readonly<Record<string, AssetUsageView>>;
  readonly onOpen: (id: string) => void;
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
        return (
          <li key={asset.id}>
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
          </li>
        );
      })}
    </ul>
  );
}

/** 详情侧栏：尺寸、sha256 前 8 位、被哪些作品/组照引用（workId 翻标题）。 */
function DetailSidebar(props: {
  readonly detail: LibraryDetailState;
  readonly works: readonly WorkSummaryView[];
  readonly assets: readonly AssetSummaryView[];
  readonly onClose: () => void;
}): ReactElement {
  if (props.detail.phase === 'idle') {
    return <></>;
  }
  const workTitle = (workId: string): string =>
    props.works.find((work) => work.id === workId)?.title ?? workId;
  const ready = props.detail.phase === 'ready' ? props.detail.detail : null;
  const readyAssetId = props.detail.phase === 'ready' ? props.detail.assetId : null;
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
