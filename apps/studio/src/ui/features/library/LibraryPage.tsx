/**
 * 素材库页（Stage 6 重构，Stage 7 开放安全文字与地点编辑）：
 * 网格/列表双视图、媒体/EXIF/引用筛选、一键补扫相机参数、
 * 底部悬浮批量操作条（建单图作品 / 建组照 / 加入合集）、只读 EXIF + 可编辑文字地点/图注详情、
 * 100% 隔离灯箱大图。
 *
 * 隐私红线：
 * - 严禁渲染、计算或编辑任何 GPS 经纬度坐标（`exif.location` 绝不输出）；
 * - 仅允许通过 `POST /api/save { kind: 'asset' }` 修改手动文字地点（`locationName`）与图注（`text`），
 *   原生相机 EXIF 字段保持只读。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';
import {
  AssetCard,
  Badge,
  EmptyState,
  InlineAlert,
  Lightbox,
  PageHeader,
  SideDialog,
} from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages, uiLanguage } from '../../app/messages.js';
import type { StudioLang } from '../../app/messages.js';
import type { StudioClient } from '../../data/client.js';
import { useSafeAssetImageUrl } from './use-safe-image.js';
import { useRuntimeContext } from '../../data/runtime-context.js';
import type {
  ApiResult,
  AssetDetailPayload,
  AssetSummaryView,
  AssetUsageView,
  CollectionSummaryView,
  ErrorKind,
  RescanExifPayload,
  SavePayload,
  WorkSummaryView,
} from '../../data/types.js';
import {
  buildExifRows,
  fileNameOf,
  filterAssets,
  isUsed,
  pickLocalizedText,
} from './library-filter.js';
import type {
  ExifDisplayFieldKey,
  LibraryExifFilter,
  LibraryKindFilter,
  LibraryUsageFilter,
} from './library-filter.js';

/** 详情侧栏的四态：未打开 / 读取中 / 就绪 / 失败（errorKind 兜底）。 */
export type LibraryDetailState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'loading'; assetId: string }>
  | Readonly<{ phase: 'ready'; assetId: string; detail: AssetDetailPayload }>
  | Readonly<{ phase: 'failed'; errorKind: ErrorKind }>;

export type LibraryRescanState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'running' }>
  | Readonly<{ phase: 'done'; result: RescanExifPayload }>
  | Readonly<{ phase: 'failed'; errorKind: ErrorKind }>;

interface LibraryExtraText {
  readonly exifFilterLabel: string;
  readonly exifAll: string;
  readonly exifHas: string;
  readonly exifMissing: string;
  readonly usageFilterLabel: string;
  readonly usageAll: string;
  readonly usageUsed: string;
  readonly usageUnused: string;
  readonly createSingle: string;
  readonly creatingSingle: string;
  readonly assignCollection: string;
  readonly pickerTitle: string;
  readonly pickerClose: string;
  readonly pickerEmpty: string;
  readonly pickerConfirm: string;
  readonly pickerAssigning: string;
  readonly pickerDone: string;
  readonly pickerFailed: string;
  readonly pickerHint: string;
  readonly pickerCollectionCount: string;
  readonly paramsHeading: string;
  readonly paramSourceExif: string;
  readonly paramSourceManual: string;
}

const EXTRA_TEXT: Readonly<Record<StudioLang, LibraryExtraText>> = {
  'zh-CN': {
    exifFilterLabel: '拍摄参数筛选',
    exifAll: '全部参数',
    exifHas: '有拍摄参数',
    exifMissing: '缺拍摄参数',
    usageFilterLabel: '引用状态筛选',
    usageAll: '全部引用',
    usageUsed: '已引用',
    usageUnused: '未引用',
    createSingle: '建单图作品',
    creatingSingle: '正在建作品…',
    assignCollection: '加入合集',
    pickerTitle: '加入合集',
    pickerClose: '取消',
    pickerEmpty: '还没有合集，请先到「合集」页新建。',
    pickerConfirm: '确认加入',
    pickerAssigning: '正在加入…',
    pickerDone: '已加入合集「{name}」（{count} 件）。',
    pickerFailed: '加入合集失败',
    pickerHint: '为选中的 {count} 份素材建立或匹配单图作品并加入所选合集。',
    pickerCollectionCount: '{count} 件作品',
    paramsHeading: '展示参数',
    paramSourceExif: '相机参数',
    paramSourceManual: '手工补充',
  },
  en: {
    exifFilterLabel: 'EXIF filter',
    exifAll: 'All EXIF',
    exifHas: 'Has EXIF',
    exifMissing: 'Missing EXIF',
    usageFilterLabel: 'Usage filter',
    usageAll: 'All usage',
    usageUsed: 'In use',
    usageUnused: 'Unused',
    createSingle: 'Create single work',
    creatingSingle: 'Creating…',
    assignCollection: 'Add to collection',
    pickerTitle: 'Add to collection',
    pickerClose: 'Cancel',
    pickerEmpty: 'No collections yet. Create one in Collections first.',
    pickerConfirm: 'Add selected',
    pickerAssigning: 'Adding…',
    pickerDone: 'Added {count} item(s) to "{name}".',
    pickerFailed: 'Failed to add to collection',
    pickerHint: 'Creates or matches single works for {count} selected asset(s) and assigns them.',
    pickerCollectionCount: '{count} work(s)',
    paramsHeading: 'Parameters',
    paramSourceExif: 'EXIF',
    paramSourceManual: 'Manual',
  },
};

export interface LibraryPageProps {
  readonly client: StudioClient;
  /** `/api/state` 的 `assets` 投影（容器随快照刷新重传）。 */
  readonly assets: readonly AssetSummaryView[];
  /** 作品列表：把 usage 里的 workId 翻成标题（没有的回落显示 id）。 */
  readonly works: readonly WorkSummaryView[];
  /** 可选合集列表（未传时容器自动从 `client.state()` 补齐）。 */
  readonly collections?: readonly CollectionSummaryView[];
  /** 建作品成功后跳到编辑页（外层实现成设置 hash；测试可注入假函数）。 */
  readonly onOpenWork?: (workId: string) => void;
  /** 写操作成功后通知外层重拉 `/api/state`。 */
  readonly onImported?: () => void;
  /** 别名变更回调（与 `onImported` 并存）。 */
  readonly onChanged?: () => void;
}

export function LibraryPage(props: LibraryPageProps): ReactElement {
  const client = props.client;
  const runtime = useRuntimeContext();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LibraryKindFilter>('all');
  const [exifFilter, setExifFilter] = useState<LibraryExifFilter>('all');
  const [usageFilter, setUsageFilter] = useState<LibraryUsageFilter>('all');
  const [usageById, setUsageById] = useState<Readonly<Record<string, AssetUsageView>>>({});
  const [libraryAssetsById, setLibraryAssetsById] = useState<
    Readonly<Record<string, AssetSummaryView>>
  >({});
  const [stateAssetsById, setStateAssetsById] = useState<
    Readonly<Record<string, AssetSummaryView>>
  >({});
  const [fetchedCollections, setFetchedCollections] = useState<readonly CollectionSummaryView[]>(
    [],
  );
  const [sourceLocale, setSourceLocale] = useState('zh-CN');
  const [detail, setDetail] = useState<LibraryDetailState>({ phase: 'idle' });
  // 多选建组照：勾选顺序即 members 顺序（先选的排前面，所见即所得）。
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [coverAssetId, setCoverAssetId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [creatingSingle, setCreatingSingle] = useState(false);
  const [createError, setCreateError] = useState<ErrorKind | null>(null);
  const [rescanState, setRescanState] = useState<LibraryRescanState>({ phase: 'idle' });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [assignMessage, setAssignMessage] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<ErrorKind | null>(null);

  const refreshProjections = useCallback(async (): Promise<void> => {
    const [libResult, stateResult] = await Promise.all([client.library(), client.state()]);
    if (libResult.ok) {
      const nextUsage: Record<string, AssetUsageView> = {};
      const nextLibAssets: Record<string, AssetSummaryView> = {};
      libResult.value.assets.forEach((asset) => {
        nextUsage[asset.id] = asset.usage;
        nextLibAssets[asset.id] = asset;
      });
      setUsageById(nextUsage);
      setLibraryAssetsById(nextLibAssets);
    }
    if (stateResult.ok) {
      const nextStateAssets: Record<string, AssetSummaryView> = {};
      (stateResult.value.assets ?? []).forEach((asset) => {
        nextStateAssets[asset.id] = asset;
      });
      setStateAssetsById(nextStateAssets);
      setFetchedCollections(stateResult.value.collections ?? []);
      setSourceLocale(stateResult.value.project.site.sourceLocale);
    }
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    void client.library().then((result) => {
      if (cancelled || !result.ok) {
        return;
      }
      const next: Record<string, AssetUsageView> = {};
      const nextAssets: Record<string, AssetSummaryView> = {};
      result.value.assets.forEach((asset) => {
        next[asset.id] = asset.usage;
        nextAssets[asset.id] = asset;
      });
      setUsageById(next);
      setLibraryAssetsById(nextAssets);
    });
    void client.state().then((result) => {
      if (cancelled || !result.ok) {
        return;
      }
      const nextStateAssets: Record<string, AssetSummaryView> = {};
      (result.value.assets ?? []).forEach((asset) => {
        nextStateAssets[asset.id] = asset;
      });
      setStateAssetsById(nextStateAssets);
      setFetchedCollections(result.value.collections ?? []);
      setSourceLocale(result.value.project.site.sourceLocale);
    });
    return () => {
      cancelled = true;
    };
  }, [client, props.assets]);

  // 合并 StatePayload.assets 与 LibraryAssetView，保留最新的 exif / params / locationName / text
  const joinedAssets = useMemo((): readonly AssetSummaryView[] => {
    return props.assets.map((asset) => {
      const stateAsset = stateAssetsById[asset.id];
      const libAsset = libraryAssetsById[asset.id];
      return {
        ...asset,
        ...(libAsset ?? {}),
        ...(stateAsset ?? {}),
      };
    });
  }, [libraryAssetsById, props.assets, stateAssetsById]);

  const filtered = filterAssets(joinedAssets, query, kind, exifFilter, usageFilter, usageById);
  const collections = props.collections ?? fetchedCollections;

  const notifyParentChanged = useCallback((): void => {
    props.onImported?.();
    props.onChanged?.();
  }, [props]);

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
    setAssignError(null);
  }, []);

  const createSeries = useCallback((): void => {
    if (creating || creatingSingle || selectedIds.length === 0) {
      return;
    }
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
          void refreshProjections();
          notifyParentChanged();
          props.onOpenWork?.(result.value.id);
        } else {
          setCreateError(result.errorKind);
        }
      });
  }, [
    client,
    coverAssetId,
    creating,
    creatingSingle,
    notifyParentChanged,
    props,
    refreshProjections,
    selectedIds,
  ]);

  const createSingle = useCallback((): void => {
    const targetId = selectedIds[0];
    if (creating || creatingSingle || selectedIds.length !== 1 || targetId === undefined) {
      return;
    }
    setCreatingSingle(true);
    setCreateError(null);
    void client.createWork({ kind: 'single', assetId: targetId }).then((result) => {
      setCreatingSingle(false);
      if (result.ok) {
        setSelectedIds([]);
        setCoverAssetId(null);
        void refreshProjections();
        notifyParentChanged();
        props.onOpenWork?.(result.value.id);
      } else {
        setCreateError(result.errorKind);
      }
    });
  }, [
    client,
    creating,
    creatingSingle,
    notifyParentChanged,
    props,
    refreshProjections,
    selectedIds,
  ]);

  const rescanExif = useCallback((): void => {
    if (rescanState.phase === 'running') {
      return;
    }
    setRescanState({ phase: 'running' });
    void client.rescanAssetsExif().then((result) => {
      if (result.ok) {
        setRescanState({ phase: 'done', result: result.value });
        void refreshProjections();
        notifyParentChanged();
      } else {
        setRescanState({ phase: 'failed', errorKind: result.errorKind });
      }
    });
  }, [client, notifyParentChanged, refreshProjections, rescanState.phase]);

  const assignToCollection = useCallback(
    (collectionId: string): void => {
      if (assigning || selectedIds.length === 0) {
        return;
      }
      setAssigning(true);
      setAssignError(null);
      setAssignMessage(null);
      const collectionName =
        collections.find((entry) => entry.id === collectionId)?.name ?? collectionId;
      void client.assignTopic({ collectionId, mode: 'single', ids: selectedIds }).then((result) => {
        setAssigning(false);
        if (result.ok) {
          const text = EXTRA_TEXT[uiLanguage()];
          setAssignMessage(
            interpolate(text.pickerDone, {
              name: collectionName,
              count: result.value.workIds.length || selectedIds.length,
            }),
          );
          setPickerOpen(false);
          setSelectedIds([]);
          setCoverAssetId(null);
          void refreshProjections();
          notifyParentChanged();
        } else {
          setAssignError(result.errorKind);
        }
      });
    },
    [assigning, client, collections, notifyParentChanged, refreshProjections, selectedIds],
  );

  // 「在文件夹中显示」（D-148，仅桌面路径）：素材路径是相对项目根的，交给主进程
  // resolve + 校验后再 shell.showItemInFolder。
  const revealAsset = useCallback((assetPath: string): void => {
    void window.psbDesktop?.revealInFolder(assetPath);
  }, []);

  const saveAssetMeta = useCallback(
    async (
      assetId: string,
      input: { readonly locationNameText: string; readonly captionText: string },
    ): Promise<ApiResult<SavePayload>> => {
      const existing =
        stateAssetsById[assetId] ??
        libraryAssetsById[assetId] ??
        props.assets.find((item) => item.id === assetId) ??
        (detail.phase === 'ready' && detail.assetId === assetId ? detail.detail : undefined);
      const nextText: Record<string, string> = {};
      for (const [loc, val] of Object.entries(existing?.text ?? {})) {
        if (typeof val === 'string') nextText[loc] = val;
      }
      if (input.captionText.trim() === '') {
        delete nextText[sourceLocale];
      } else {
        nextText[sourceLocale] = input.captionText;
      }
      const nextLocation: Record<string, string> = {};
      for (const [loc, val] of Object.entries(existing?.locationName ?? {})) {
        if (typeof val === 'string') nextLocation[loc] = val;
      }
      const trimmedLocation = input.locationNameText.trim();
      if (trimmedLocation === '') {
        delete nextLocation[sourceLocale];
      } else {
        nextLocation[sourceLocale] = trimmedLocation;
      }
      const patch: Record<string, unknown> = {
        text: nextText,
        locationName: Object.keys(nextLocation).length === 0 ? null : nextLocation,
      };
      const result = await client.saveAsset(assetId, patch);
      if (result.ok) {
        const detailResult = await client.assetDetail(assetId);
        if (detailResult.ok) {
          setDetail((current) =>
            current.phase === 'ready' && current.assetId === assetId
              ? { phase: 'ready', assetId, detail: detailResult.value }
              : current,
          );
        }
        await refreshProjections();
        notifyParentChanged();
      }
      return result;
    },
    [
      client,
      detail,
      libraryAssetsById,
      notifyParentChanged,
      props.assets,
      refreshProjections,
      sourceLocale,
      stateAssetsById,
    ],
  );

  return (
    <LibraryView
      query={query}
      onQueryChange={setQuery}
      kind={kind}
      onKindChange={setKind}
      exifFilter={exifFilter}
      onExifFilterChange={setExifFilter}
      usageFilter={usageFilter}
      onUsageFilterChange={setUsageFilter}
      assets={joinedAssets}
      filtered={filtered}
      usageById={usageById}
      sourceLocale={sourceLocale}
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
      onCreateSingle={createSingle}
      creating={creating}
      creatingSingle={creatingSingle}
      createError={createError}
      onClearSelection={clearSelection}
      onReveal={revealAsset}
      hideDesktopReveal={runtime.runtimeMode === 'server'}
      onSaveAssetMeta={saveAssetMeta}
      rescanState={rescanState}
      onRescanExif={rescanExif}
      collections={collections}
      collectionPickerOpen={pickerOpen}
      onOpenCollectionPicker={() => {
        setAssignError(null);
        setPickerOpen(true);
      }}
      onCloseCollectionPicker={() => {
        setPickerOpen(false);
      }}
      onAssignToCollection={assignToCollection}
      assigningCollection={assigning}
      assignMessage={assignMessage}
      assignError={assignError}
    />
  );
}

export interface LibraryViewProps {
  readonly query: string;
  readonly onQueryChange: (value: string) => void;
  readonly kind: LibraryKindFilter;
  readonly onKindChange: (value: LibraryKindFilter) => void;
  readonly exifFilter?: LibraryExifFilter;
  readonly onExifFilterChange?: (value: LibraryExifFilter) => void;
  readonly usageFilter?: LibraryUsageFilter;
  readonly onUsageFilterChange?: (value: LibraryUsageFilter) => void;
  /** 全量素材（区分「空库」与「筛选后为空」两种空态）。 */
  readonly assets: readonly AssetSummaryView[];
  /** 过滤后的网格内容（容器算好传入，视图不做业务判断）。 */
  readonly filtered: readonly AssetSummaryView[];
  readonly usageById: Readonly<Record<string, AssetUsageView>>;
  readonly sourceLocale?: string;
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
  readonly onCreateSingle?: () => void;
  readonly creating: boolean;
  readonly creatingSingle?: boolean;
  readonly createError: ErrorKind | null;
  readonly onClearSelection: () => void;
  /** 「在文件夹中显示」（仅壳路径；可选——renderToStaticMarkup 测试不用传）。 */
  readonly onReveal?: (assetPath: string) => void;
  readonly hideDesktopReveal?: boolean;
  readonly rescanState?: LibraryRescanState;
  readonly onRescanExif?: () => void;
  readonly collections?: readonly CollectionSummaryView[];
  readonly collectionPickerOpen?: boolean;
  readonly onOpenCollectionPicker?: () => void;
  readonly onCloseCollectionPicker?: () => void;
  readonly onAssignToCollection?: (collectionId: string) => void;
  readonly assigningCollection?: boolean;
  readonly assignMessage?: string | null;
  readonly assignError?: ErrorKind | null;
  readonly onSaveAssetMeta?: (
    assetId: string,
    patch: { readonly locationNameText: string; readonly captionText: string },
  ) => Promise<ApiResult<SavePayload>>;
}

export function LibraryView(props: LibraryViewProps): ReactElement {
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [chosenCollectionId, setChosenCollectionId] = useState('');
  const extra = EXTRA_TEXT[uiLanguage()];
  const exifFilter = props.exifFilter ?? 'all';
  const usageFilter = props.usageFilter ?? 'all';
  const rescanState = props.rescanState ?? { phase: 'idle' };
  const collections = props.collections ?? [];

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

  const effectiveCollectionId = collections.some((c) => c.id === chosenCollectionId)
    ? chosenCollectionId
    : (collections[0]?.id ?? '');

  return (
    <div className="psb-page" data-psb="library-page">
      <PageHeader
        title={messages.library.heading}
        description={messages.library.description}
        actions={
          props.onRescanExif === undefined ? undefined : (
            <button
              type="button"
              className="psb-button psb-button--secondary"
              data-psb="library-rescan-exif"
              disabled={rescanState.phase === 'running' || props.assets.length === 0}
              onClick={props.onRescanExif}
            >
              {rescanState.phase === 'running'
                ? messages.library.rescanningExif
                : messages.library.rescanExif}
            </button>
          )
        }
      />

      {rescanState.phase === 'done' ? (
        <div className="psb-library-banner" data-psb="library-rescan-result">
          <InlineAlert
            tone="success"
            title={interpolate(messages.library.rescanExifDone, {
              scanned: rescanState.result.scanned,
              updated: rescanState.result.updated,
              skipped: rescanState.result.skipped,
              failed: rescanState.result.failed,
            })}
          />
        </div>
      ) : rescanState.phase === 'failed' ? (
        <div className="psb-library-banner" data-psb="library-rescan-result">
          <InlineAlert
            tone="danger"
            title={`${messages.library.rescanExifFailed}：${errorKindLabels[rescanState.errorKind]}`}
          />
        </div>
      ) : null}

      {props.assignMessage ? (
        <div className="psb-library-banner" data-psb="library-assign-result">
          <InlineAlert tone="success" title={props.assignMessage} />
        </div>
      ) : null}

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

        {props.onExifFilterChange === undefined ? null : (
          <div
            className="psb-library-chips"
            role="group"
            aria-label={extra.exifFilterLabel}
            data-psb="library-exif-filter"
          >
            {(
              [
                ['all', extra.exifAll],
                ['has-exif', extra.exifHas],
                ['missing-exif', extra.exifMissing],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="psb-button psb-button--subtle psb-button--sm"
                data-active={exifFilter === value ? 'true' : undefined}
                aria-pressed={exifFilter === value}
                onClick={() => {
                  props.onExifFilterChange?.(value);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {props.onUsageFilterChange === undefined ? null : (
          <div
            className="psb-library-chips"
            role="group"
            aria-label={extra.usageFilterLabel}
            data-psb="library-usage-filter"
          >
            {(
              [
                ['all', extra.usageAll],
                ['used', extra.usageUsed],
                ['unused', extra.usageUnused],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="psb-button psb-button--subtle psb-button--sm"
                data-active={usageFilter === value ? 'true' : undefined}
                aria-pressed={usageFilter === value}
                onClick={() => {
                  props.onUsageFilterChange?.(value);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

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
          sourceLocale={props.sourceLocale ?? 'zh-CN'}
          onClose={props.onCloseDetail}
          onReveal={props.onReveal}
          hideDesktopReveal={props.hideDesktopReveal === true}
          onSaveAssetMeta={props.onSaveAssetMeta}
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
          onCreateSingle={props.onCreateSingle}
          creating={props.creating}
          creatingSingle={props.creatingSingle === true}
          createError={props.createError}
          onClearSelection={props.onClearSelection}
          onSelectAll={props.onSelectAllFiltered}
          onOpenCollectionPicker={props.onOpenCollectionPicker}
          assigningCollection={props.assigningCollection === true}
        />
      )}

      <SideDialog
        open={props.collectionPickerOpen === true}
        onClose={props.onCloseCollectionPicker ?? (() => undefined)}
        title={extra.pickerTitle}
        closeLabel={extra.pickerClose}
        dataPsb="library-collection-picker"
        footer={
          <>
            <button
              type="button"
              className="psb-button psb-button--subtle"
              onClick={props.onCloseCollectionPicker}
            >
              {extra.pickerClose}
            </button>
            <button
              type="button"
              className="psb-button psb-button--primary"
              data-psb="library-collection-confirm"
              disabled={
                effectiveCollectionId === '' ||
                props.selectedIds.length === 0 ||
                props.assigningCollection === true
              }
              onClick={() => {
                if (effectiveCollectionId !== '') {
                  props.onAssignToCollection?.(effectiveCollectionId);
                }
              }}
            >
              {props.assigningCollection === true ? extra.pickerAssigning : extra.pickerConfirm}
            </button>
          </>
        }
      >
        <div className="psb-library-picker-body">
          <p className="psb-editor-muted">
            {interpolate(extra.pickerHint, { count: props.selectedIds.length })}
          </p>
          {props.assignError !== undefined && props.assignError !== null ? (
            <InlineAlert
              tone="danger"
              title={`${extra.pickerFailed}：${errorKindLabels[props.assignError]}`}
            />
          ) : null}
          {collections.length === 0 ? (
            <p className="psb-library-detail-empty">{extra.pickerEmpty}</p>
          ) : (
            <ul className="psb-library-picker-list" data-psb="library-collection-list">
              {collections.map((collection) => {
                const checked = effectiveCollectionId === collection.id;
                return (
                  <li key={collection.id}>
                    <label
                      className="psb-library-picker-item"
                      data-selected={checked ? 'true' : undefined}
                    >
                      <input
                        type="radio"
                        name="library-target-collection"
                        value={collection.id}
                        checked={checked}
                        onChange={() => {
                          setChosenCollectionId(collection.id);
                        }}
                      />
                      <span className="psb-library-picker-name">{collection.name}</span>
                      <Badge>
                        {interpolate(extra.pickerCollectionCount, {
                          count: collection.memberCount,
                        })}
                      </Badge>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SideDialog>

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
 * 底部悬浮批量操作条：已选计数、「不在当前筛选」提示、全选当前筛选 / 取消选择 /
 * 建单图作品 / 建组照 / 加入合集。z-index 严守 30（远低于灯箱 900）。
 */
function SelectionBar(props: {
  readonly assets: readonly AssetSummaryView[];
  readonly filteredIds: readonly string[];
  readonly selectedIds: readonly string[];
  readonly coverAssetId: string | null;
  readonly onCoverChange: (id: string | null) => void;
  readonly onCreate: () => void;
  readonly onCreateSingle?: (() => void) | undefined;
  readonly creating: boolean;
  readonly creatingSingle: boolean;
  readonly createError: ErrorKind | null;
  readonly onClearSelection: () => void;
  readonly onSelectAll: () => void;
  readonly onOpenCollectionPicker?: (() => void) | undefined;
  readonly assigningCollection: boolean;
}): ReactElement {
  const extra = EXTRA_TEXT[uiLanguage()];
  const selectedAssets = props.selectedIds
    .map((id) => props.assets.find((asset) => asset.id === id))
    .filter((asset): asset is AssetSummaryView => asset !== undefined);
  const hidden = props.selectedIds.filter((id) => !props.filteredIds.includes(id)).length;
  const allSelected =
    props.filteredIds.length > 0 && props.filteredIds.every((id) => props.selectedIds.includes(id));
  const busy = props.creating || props.creatingSingle || props.assigningCollection;
  return (
    <section
      aria-label={messages.library.createSeriesBarLabel}
      className="psb-library-selection"
      data-has-selection={props.selectedIds.length > 0 ? 'true' : undefined}
    >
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
        className="psb-button psb-button--subtle psb-button--sm"
        disabled={props.filteredIds.length === 0 || allSelected}
        onClick={props.onSelectAll}
      >
        {messages.library.selectAll}
      </button>
      <button
        type="button"
        className="psb-button psb-button--subtle psb-button--sm"
        disabled={props.selectedIds.length === 0 || busy}
        onClick={props.onClearSelection}
      >
        {messages.library.clearSelection}
      </button>
      {props.onCreateSingle === undefined ? null : (
        <button
          type="button"
          className="psb-button psb-button--secondary psb-button--sm"
          data-psb="library-create-single"
          disabled={busy || props.selectedIds.length !== 1}
          onClick={props.onCreateSingle}
        >
          {props.creatingSingle ? extra.creatingSingle : extra.createSingle}
        </button>
      )}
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
        disabled={busy || props.selectedIds.length === 0}
        onClick={props.onCreate}
      >
        {props.creating ? messages.library.creating : messages.library.createSeries}
      </button>
      {props.onOpenCollectionPicker === undefined ? null : (
        <button
          type="button"
          className="psb-button psb-button--secondary"
          data-psb="library-assign-collection"
          disabled={busy || props.selectedIds.length === 0}
          onClick={props.onOpenCollectionPicker}
        >
          {extra.assignCollection}
        </button>
      )}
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
  const imageUrl = useSafeAssetImageUrl(isVideo ? null : props.asset.id, 480);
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

const EXIF_LABEL_KEYS: Readonly<Record<ExifDisplayFieldKey, keyof typeof messages.library>> = {
  capturedAt: 'exifCapturedAt',
  camera: 'exifCamera',
  lens: 'exifLens',
  focalLength: 'exifFocalLength',
  aperture: 'exifAperture',
  shutter: 'exifShutter',
  iso: 'exifIso',
};

/** 详情卡：尺寸 / 指纹 + 只读 EXIF（严禁经纬度）+ params + 可编辑文字地点/图注 + 被引用作品。 */
function DetailSidebar(props: {
  readonly detail: LibraryDetailState;
  readonly works: readonly WorkSummaryView[];
  readonly assets: readonly AssetSummaryView[];
  readonly sourceLocale: string;
  readonly onClose: () => void;
  readonly onReveal?: ((assetPath: string) => void) | undefined;
  readonly hideDesktopReveal: boolean;
  readonly onSaveAssetMeta?:
    | ((
        assetId: string,
        patch: { readonly locationNameText: string; readonly captionText: string },
      ) => Promise<ApiResult<SavePayload>>)
    | undefined;
}): ReactElement {
  const extra = EXTRA_TEXT[uiLanguage()];
  const workTitle = (workId: string): string =>
    props.works.find((work) => work.id === workId)?.title ?? workId;
  const ready = props.detail.phase === 'ready' ? props.detail.detail : null;
  const readyAssetId = props.detail.phase === 'ready' ? props.detail.assetId : null;
  const stateAsset =
    readyAssetId === null ? undefined : props.assets.find((asset) => asset.id === readyAssetId);
  const canReveal =
    !props.hideDesktopReveal && typeof window !== 'undefined' && window.psbDesktop !== undefined;
  const usage = ready === null ? null : ready.usage;
  const seriesTitles = usage === null ? [] : usage.seriesWorkIds.map(workTitle);

  const joinedExif = stateAsset?.exif ?? ready?.exif ?? null;
  const joinedParams = stateAsset?.params ?? ready?.params ?? [];
  const locationText = pickLocalizedText(
    stateAsset?.locationName ?? ready?.locationName,
    props.sourceLocale,
  );
  const captionText = pickLocalizedText(stateAsset?.text ?? ready?.text, props.sourceLocale);
  const exifRows = buildExifRows(joinedExif, messages.library.exifUnknown);

  const [prevAssetId, setPrevAssetId] = useState<string | null>(readyAssetId);
  const [prevLocationText, setPrevLocationText] = useState<string>(locationText);
  const [prevCaptionText, setPrevCaptionText] = useState<string>(captionText);
  const [draftLocation, setDraftLocation] = useState<string>(locationText);
  const [draftCaption, setDraftCaption] = useState<string>(captionText);
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaOutcome, setMetaOutcome] = useState<
    { readonly kind: 'saved' } | { readonly kind: 'failed'; readonly errorKind: ErrorKind } | null
  >(null);

  if (readyAssetId !== prevAssetId) {
    setPrevAssetId(readyAssetId);
    setPrevLocationText(locationText);
    setPrevCaptionText(captionText);
    setDraftLocation(locationText);
    setDraftCaption(captionText);
    setMetaOutcome(null);
  } else {
    if (locationText !== prevLocationText) {
      setPrevLocationText(locationText);
      setDraftLocation(locationText);
    }
    if (captionText !== prevCaptionText) {
      setPrevCaptionText(captionText);
      setDraftCaption(captionText);
    }
  }

  return (
    <aside aria-label={messages.library.detailHeading} className="psb-library-detail">
      <div className="psb-library-detail-head">
        <h2 className="psb-library-detail-title">
          {stateAsset?.title ?? messages.library.detailHeading}
        </h2>
        {props.detail.phase === 'idle' ? null : (
          <button
            type="button"
            className="psb-button psb-button--subtle psb-button--sm"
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
          {canReveal && stateAsset !== undefined && props.onReveal !== undefined ? (
            <button
              type="button"
              className="psb-button psb-button--subtle psb-button--sm"
              onClick={() => {
                props.onReveal?.(stateAsset.path);
              }}
            >
              {messages.library.revealInFolder}
            </button>
          ) : null}

          <h3 className="psb-library-detail-subheading">{messages.library.exifHeading}</h3>
          <dl className="psb-library-detail-list" data-psb="library-exif-list">
            {exifRows.map((row) => {
              const labelKey = EXIF_LABEL_KEYS[row.key];
              const label = messages.library[labelKey] as string;
              return (
                <div className="psb-library-detail-row" key={row.key}>
                  <dt>{label}</dt>
                  <dd>{row.value}</dd>
                </div>
              );
            })}
          </dl>

          {joinedParams.length > 0 ? (
            <>
              <h3 className="psb-library-detail-subheading">{extra.paramsHeading}</h3>
              <ul className="psb-library-params-list" data-psb="library-params-list">
                {joinedParams.map((param) => (
                  <li className="psb-library-param-item" key={`${param.source}:${param.key}`}>
                    <span className="psb-library-param-label">{param.label}</span>
                    <span className="psb-library-param-value">{param.value}</span>
                    <Badge tone={param.source === 'manual' ? 'gold' : 'neutral'}>
                      {param.source === 'manual' ? extra.paramSourceManual : extra.paramSourceExif}
                    </Badge>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <form
            className="psb-library-meta-form"
            data-psb="library-meta-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (savingMeta || readyAssetId === null || props.onSaveAssetMeta === undefined) {
                return;
              }
              setSavingMeta(true);
              setMetaOutcome(null);
              void props
                .onSaveAssetMeta(readyAssetId, {
                  locationNameText: draftLocation,
                  captionText: draftCaption,
                })
                .then((result) => {
                  setSavingMeta(false);
                  if (result.ok) {
                    setMetaOutcome({ kind: 'saved' });
                  } else {
                    setMetaOutcome({ kind: 'failed', errorKind: result.errorKind });
                  }
                })
                .catch(() => {
                  setSavingMeta(false);
                  setMetaOutcome({ kind: 'failed', errorKind: 'env' });
                });
            }}
          >
            <div className="psb-library-meta-field">
              <label className="psb-library-meta-label" htmlFor="psb-asset-location-input">
                {messages.library.locationNameLabel}
              </label>
              <input
                id="psb-asset-location-input"
                type="text"
                className="psb-input"
                data-psb="asset-location-input"
                value={draftLocation}
                placeholder={messages.library.locationNamePlaceholder}
                onChange={(event) => {
                  setDraftLocation(event.target.value);
                  setMetaOutcome(null);
                }}
              />
            </div>
            <p className="psb-library-detail-empty" data-psb="asset-privacy-note">
              {messages.library.privacyNotice}
            </p>
            <div className="psb-library-meta-field">
              <label className="psb-library-meta-label" htmlFor="psb-asset-caption-input">
                {messages.library.captionLabel}
              </label>
              <textarea
                id="psb-asset-caption-input"
                className="psb-input psb-library-meta-textarea"
                rows={3}
                data-psb="asset-caption-input"
                value={draftCaption}
                placeholder={messages.library.captionPlaceholder}
                onChange={(event) => {
                  setDraftCaption(event.target.value);
                  setMetaOutcome(null);
                }}
              />
            </div>
            <div className="psb-library-meta-actions">
              <button
                type="submit"
                className="psb-button psb-button--secondary psb-button--sm"
                data-psb="asset-meta-save"
                disabled={savingMeta || props.onSaveAssetMeta === undefined}
              >
                {savingMeta ? messages.library.metaSaving : messages.library.metaSave}
              </button>
              {metaOutcome?.kind === 'saved' ? (
                <span
                  className="psb-library-meta-status"
                  role="status"
                  data-psb="asset-meta-outcome"
                >
                  {messages.library.metaSaved}
                </span>
              ) : metaOutcome?.kind === 'failed' ? (
                <span className="psb-library-meta-error" role="alert" data-psb="asset-meta-outcome">
                  {messages.library.metaSaveFailed}：{errorKindLabels[metaOutcome.errorKind]}
                </span>
              ) : null}
            </div>
          </form>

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
}): ReactElement | null {
  const count = props.assets.length;
  const clamped =
    props.index === null || count === 0 ? null : Math.min(Math.max(props.index, 0), count - 1);
  const current = clamped === null ? null : (props.assets[clamped] ?? null);
  const imageUrl = useSafeAssetImageUrl(current?.id, 1440);
  const node = (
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
  if (clamped !== null && typeof document !== 'undefined') {
    return createPortal(node, document.body);
  }
  return node;
}
