/**
 * 照片与作品主页面（1:1 复刻新版原型 `#view-media`）：
 * - 顶层 `.media-browse-pane[data-psb="media-page"]`；
 * - 第一行 `.media-top-bar`：左「全部 | 单图 | 组照 | 未展出原图」四切页，右「一键补扫相机参数 / 新建组照 / 导入照片 / 折叠右侧属性栏」；
 * - 主工作区 `.media-workspace`：左 `.media-stage-col`（`.media-filter-bar` 搜索 + 状态/画幅双下拉 + 网格/列表切换 + 4 列/列表视区），右常驻轻量快速编辑栏 `.media-inspector`（选中即可就地改标题/说明/自定义文字栏/所属合集/暂不公开/换图/退回或解散）；
 * - 保留真实后端协议、`.lock` 只读保护、EXIF 补扫、桌面资源管理器定位与引用删除校验；严禁渲染 GPS 经纬度。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, ReactElement } from 'react';

import { interpolate, messages, uiLanguage } from '../app/messages.js';
import type { MediaTab } from '../app/router.js';
import { routeToHash } from '../app/router.js';
import type { StudioClient } from '../data/client.js';
import { useRuntimeContext } from '../data/runtime-context.js';
import type {
  AssetDetailPayload,
  AssetSummaryView,
  AssetUsageView,
  CollectionSummaryView,
  PageSummaryView,
  WorkSummaryView,
} from '../data/types.js';
import { u3Copy } from '../features/library/u3-copy.js';
import {
  IconCamera,
  IconGrid,
  IconList,
  IconPanelRight,
  IconPencil,
  IconSeriesStack,
  IconUpload,
} from '../features/library/u3-icons.js';
import { explainStudioFailure, useReadOnlyLock } from '../features/library/use-readonly-lock.js';
import { MediaInspectorPane } from '../features/media/MediaInspectorPane.js';
import {
  CreateSeriesModal,
  DeleteWorkConfirmModal,
  MediaNativeLightbox,
  MediaThumbImage,
  SwapSinglePhotoModal,
} from '../features/media/MediaModals.js';
import type { LightboxPhotoEntry } from '../features/media/MediaModals.js';
import {
  buildUnifiedMediaItems,
  collectPageReferencedWorks,
  filterUnifiedMediaItems,
  parseWorkContentToMeta,
  readLocalizedMap,
} from '../features/media/media-unified-model.js';
import type {
  UnifiedAspectFilter,
  UnifiedMediaItem,
  UnifiedMediaKind,
  UnifiedMediaViewMode,
  UnifiedStatusFilter,
  WorkMetaCacheEntry,
} from '../features/media/media-unified-model.js';

export interface MediaHostPageProps {
  readonly activeTab: MediaTab;
  readonly works: readonly WorkSummaryView[];
  readonly totalWorks: number;
  readonly assets: readonly AssetSummaryView[];
  readonly client: StudioClient;
  readonly focusWorkId?: string | null | undefined;
  readonly onFocused?: (() => void) | undefined;
  readonly onOpenWork: (workId: string) => void;
  readonly onImported: () => void;
  readonly onTabChange: (tab: MediaTab) => void;
}

interface NoticeBannerState {
  readonly tone: 'ok' | 'error';
  readonly text: string;
}

function normalizeActiveKind(tab: MediaTab): UnifiedMediaKind {
  if (tab === 'single' || tab === 'series' || tab === 'raw') {
    return tab;
  }
  if (tab === 'library') {
    return 'raw';
  }
  return 'all';
}

export function MediaHostPage(props: MediaHostPageProps): ReactElement {
  const { client, focusWorkId, onFocused } = props;
  const { locked: readOnly } = useReadOnlyLock(client);
  const { runtimeMode } = useRuntimeContext();
  const copy = u3Copy();
  const lang = uiLanguage();
  const isEn = lang === 'en';
  const rootRef = useRef<HTMLDivElement>(null);

  const effectiveKind = normalizeActiveKind(props.activeTab);

  // 聚合状态（来自 /api/library, /api/state, 页面引用与作品元数据）
  const [libraryAssetsById, setLibraryAssetsById] = useState<
    Readonly<Record<string, AssetSummaryView>>
  >({});
  const [usageByAssetId, setUsageByAssetId] = useState<Readonly<Record<string, AssetUsageView>>>(
    {},
  );
  const [seriesCounts, setSeriesCounts] = useState<Readonly<Record<string, number>>>({});
  const [collections, setCollections] = useState<readonly CollectionSummaryView[]>([]);
  const [pageTitleListByWork, setPageTitleListByWork] = useState<
    Readonly<Record<string, readonly string[]>>
  >({});
  const [sourceLocale, setSourceLocale] = useState('zh-CN');
  const [workMetaById, setWorkMetaById] = useState<Readonly<Record<string, WorkMetaCacheEntry>>>(
    {},
  );
  const [failedWorkIds, setFailedWorkIds] = useState<Readonly<Record<string, boolean>>>({});
  const [assetDetailById, setAssetDetailById] = useState<
    Readonly<Record<string, AssetDetailPayload>>
  >({});

  // 浏览与筛选控制状态
  const [statusFilter, setStatusFilter] = useState<UnifiedStatusFilter>('all');
  const [aspectFilter, setAspectFilter] = useState<UnifiedAspectFilter>('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<UnifiedMediaViewMode>('grid');
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<readonly string[]>([]);

  // 操作与弹窗状态
  const [rescanBusy, setRescanBusy] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [notice, setNotice] = useState<NoticeBannerState | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    readonly entries: readonly LightboxPhotoEntry[];
    readonly index: number;
  } | null>(null);
  const [createSeriesOpen, setCreateSeriesOpen] = useState(false);
  const [seriesTitleDraft, setSeriesTitleDraft] = useState('');
  const [seriesMemberDraft, setSeriesMemberDraft] = useState<readonly string[]>([]);
  const [keepSinglesDraft, setKeepSinglesDraft] = useState(true);
  const [createSeriesBusy, setCreateSeriesBusy] = useState(false);
  const [swapPhotoTarget, setSwapPhotoTarget] = useState<{
    readonly workId: string;
    readonly currentAssetId: string | null;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    readonly workId: string;
    readonly mode: 'demote-single' | 'dissolve-series';
    readonly workTitle: string;
  } | null>(null);
  const [deleteBlockedPaths, setDeleteBlockedPaths] = useState<readonly string[]>([]);

  const canRevealInFolder =
    runtimeMode === 'desktop' &&
    typeof window !== 'undefined' &&
    window.psbDesktop?.revealInFolder !== undefined;

  const refreshData = useCallback(async () => {
    const [libRes, stateRes] = await Promise.all([client.library(), client.state()]);
    if (libRes.ok) {
      const nextAssets: Record<string, AssetSummaryView> = {};
      const nextUsage: Record<string, AssetUsageView> = {};
      for (const item of libRes.value.assets) {
        nextAssets[item.id] = item;
        nextUsage[item.id] = item.usage;
      }
      const nextSeries: Record<string, number> = {};
      for (const s of libRes.value.series) {
        nextSeries[s.id] = s.memberCount;
      }
      setLibraryAssetsById(nextAssets);
      setUsageByAssetId(nextUsage);
      setSeriesCounts(nextSeries);
    }

    let nextCols: readonly CollectionSummaryView[] = [];
    let nextPages: readonly PageSummaryView[] = [];
    if (stateRes.ok) {
      nextCols = stateRes.value.collections ?? [];
      nextPages = stateRes.value.pages ?? [];
      setCollections(nextCols);
      setSourceLocale(stateRes.value.project.site.sourceLocale);
    }

    if (typeof client.getPageContent === 'function' && nextPages.length > 0) {
      const pageContents = await Promise.all(nextPages.map((p) => client.getPageContent(p.id)));
      const colMap = new Map<string, readonly string[]>(nextCols.map((c) => [c.id, c.workIds]));
      const titleMap: Record<string, string[]> = {};
      pageContents.forEach((res, idx) => {
        const page = nextPages[idx];
        if (!res.ok || page === undefined) {
          return;
        }
        for (const workId of collectPageReferencedWorks(res.value.frontmatter, colMap)) {
          const list = titleMap[workId] ?? [];
          if (!list.includes(page.title)) {
            list.push(page.title);
          }
          titleMap[workId] = list;
        }
      });
      setPageTitleListByWork(titleMap);
    }

    if (typeof client.getWorkContent === 'function' && props.works.length > 0) {
      const workContents = await Promise.all(props.works.map((w) => client.getWorkContent(w.id)));
      const metaMap: Record<string, WorkMetaCacheEntry> = {};
      workContents.forEach((res, idx) => {
        const work = props.works[idx];
        if (!res.ok || work === undefined) {
          return;
        }
        metaMap[work.id] = parseWorkContentToMeta(work.id, res.value.frontmatter, res.value.body);
      });
      setWorkMetaById((prev) => ({ ...prev, ...metaMap }));
    }
  }, [client, props.works]);

  useEffect(() => {
    let alive = true;
    void Promise.resolve()
      .then(() => (alive ? refreshData().catch(() => undefined) : undefined))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [refreshData]);

  // 外部聚焦定位（如从总览点击某件作品或空态跳转）
  useEffect(() => {
    if (focusWorkId === undefined || focusWorkId === null) {
      return;
    }
    let alive = true;
    if (focusWorkId.length > 0) {
      queueMicrotask(() => {
        if (!alive) {
          return;
        }
        setSelectedKey(`work:${focusWorkId}`);
        onFocused?.();
      });
      return () => {
        alive = false;
      };
    }
    const actionBtn = rootRef.current?.querySelector<HTMLElement>(
      '[data-psb="empty-state-action"]',
    );
    if (actionBtn != null) {
      actionBtn.focus();
      onFocused?.();
    }
    return () => {
      alive = false;
    };
  }, [focusWorkId, onFocused]);

  const effectiveAssets = useMemo(
    () => props.assets.map((asset) => libraryAssetsById[asset.id] ?? asset),
    [libraryAssetsById, props.assets],
  );

  const assetById = useMemo(() => {
    const map = new Map<string, AssetSummaryView>();
    for (const asset of effectiveAssets) {
      map.set(asset.id, asset);
    }
    return map;
  }, [effectiveAssets]);

  const collectionsByWork = useMemo(() => {
    const map = new Map<string, CollectionSummaryView[]>();
    for (const col of collections) {
      for (const workId of col.workIds) {
        const list = map.get(workId) ?? [];
        list.push(col);
        map.set(workId, list);
      }
    }
    return map;
  }, [collections]);

  const pageRefCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [wid, titles] of Object.entries(pageTitleListByWork)) {
      map[wid] = titles.length;
    }
    return map;
  }, [pageTitleListByWork]);

  const allItems = useMemo(
    () =>
      buildUnifiedMediaItems({
        works: props.works,
        assets: effectiveAssets,
        assetById,
        usageByAssetId,
        collectionsByWork,
        seriesCounts,
        pageRefCounts,
        workMetaById,
        sourceLocale,
        isEn,
      }),
    [
      assetById,
      collectionsByWork,
      effectiveAssets,
      isEn,
      pageRefCounts,
      props.works,
      seriesCounts,
      sourceLocale,
      usageByAssetId,
      workMetaById,
    ],
  );

  const singleCount = useMemo(
    () => allItems.filter((item) => item.itemType === 'single').length,
    [allItems],
  );
  const seriesCount = useMemo(
    () => allItems.filter((item) => item.itemType === 'series').length,
    [allItems],
  );
  const rawCount = useMemo(
    () => allItems.filter((item) => item.itemType === 'raw').length,
    [allItems],
  );

  const visibleItems = useMemo(
    () =>
      filterUnifiedMediaItems(allItems, {
        kind: effectiveKind,
        status: statusFilter,
        aspect: aspectFilter,
        query,
      }),
    [allItems, aspectFilter, effectiveKind, query, statusFilter],
  );

  const activeItem: UnifiedMediaItem | null = useMemo(() => {
    if (visibleItems.length === 0) {
      return null;
    }
    if (selectedKey !== null) {
      const matched = visibleItems.find((item) => item.key === selectedKey);
      if (matched !== undefined) {
        return matched;
      }
    }
    return visibleItems[0] ?? null;
  }, [selectedKey, visibleItems]);

  // 选中项未加载明细时，按需补齐 Work / Asset 详情
  useEffect(() => {
    if (activeItem === null) {
      return;
    }
    let alive = true;
    if (
      activeItem.work !== null &&
      workMetaById[activeItem.work.id] === undefined &&
      failedWorkIds[activeItem.work.id] !== true
    ) {
      const wid = activeItem.work.id;
      void client.getWorkContent(wid).then((res) => {
        if (!alive) {
          return;
        }
        if (res.ok) {
          setWorkMetaById((prev) => ({
            ...prev,
            [wid]: parseWorkContentToMeta(wid, res.value.frontmatter, res.value.body),
          }));
        } else {
          setFailedWorkIds((prev) => ({ ...prev, [wid]: true }));
        }
      });
    } else if (
      activeItem.itemType === 'raw' &&
      activeItem.asset !== null &&
      assetDetailById[activeItem.asset.id] === undefined
    ) {
      const aid = activeItem.asset.id;
      void client.assetDetail(aid).then((res) => {
        if (!alive || !res.ok) {
          return;
        }
        setAssetDetailById((prev) => ({ ...prev, [aid]: res.value }));
      });
    }
    return () => {
      alive = false;
    };
  }, [activeItem, assetDetailById, client, failedWorkIds, workMetaById]);

  const itemByKey = useMemo(() => {
    const map = new Map<string, UnifiedMediaItem>();
    for (const item of allItems) {
      map.set(item.key, item);
    }
    return map;
  }, [allItems]);

  const validCheckedKeys = useMemo(
    () => checkedKeys.filter((k) => itemByKey.has(k)),
    [checkedKeys, itemByKey],
  );
  const checkedItems = useMemo(
    () =>
      validCheckedKeys
        .map((k) => itemByKey.get(k))
        .filter((it): it is UnifiedMediaItem => it !== undefined),
    [itemByKey, validCheckedKeys],
  );
  const checkedRawItems = useMemo(
    () => checkedItems.filter((it) => it.itemType === 'raw'),
    [checkedItems],
  );
  const checkedWorkItems = useMemo(
    () => checkedItems.filter((it) => it.work !== null),
    [checkedItems],
  );
  const checkedAllWithdrawn =
    checkedWorkItems.length > 0 && checkedWorkItems.every((it) => it.withdrawn);
  const checkedPhotoIdsForSeries = useMemo(() => {
    const ids: string[] = [];
    for (const it of checkedItems) {
      if (it.itemType === 'series' && it.work !== null) {
        const meta = workMetaById[it.work.id];
        const members =
          meta !== undefined && meta.members.length > 0
            ? meta.members
            : it.coverAssetId !== null
              ? [it.coverAssetId]
              : [];
        for (const mid of members) {
          if (!ids.includes(mid)) {
            ids.push(mid);
          }
        }
      } else if (it.coverAssetId !== null && !ids.includes(it.coverAssetId)) {
        ids.push(it.coverAssetId);
      }
    }
    return ids;
  }, [checkedItems, workMetaById]);

  const toggleCheckedKey = (key: string): void => {
    setCheckedKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleOpenLightbox = (entries: readonly AssetSummaryView[], startIndex: number): void => {
    if (entries.length === 0) {
      return;
    }
    setLightboxState({
      entries: entries.map((asset) => ({ asset })),
      index: Math.max(0, Math.min(startIndex, entries.length - 1)),
    });
  };

  const handleRevealAsset = (relativePath: string): void => {
    if (!canRevealInFolder) {
      return;
    }
    void window.psbDesktop?.revealInFolder(relativePath).catch(() => undefined);
  };

  const handleRescanExif = (): void => {
    if (readOnly || rescanBusy || effectiveAssets.length === 0) {
      return;
    }
    setRescanBusy(true);
    setNotice(null);
    void client.rescanAssetsExif().then(async (res) => {
      setRescanBusy(false);
      if (!res.ok) {
        setNotice({ tone: 'error', text: explainStudioFailure(res) });
        return;
      }
      setNotice({
        tone: 'ok',
        text: interpolate(messages.library.rescanExifDone, {
          scanned: res.value.scanned,
          updated: res.value.updated,
          skipped: res.value.skipped,
          failed: res.value.failed,
        }),
      });
      await refreshData();
      props.onImported();
    });
  };

  const handleCreateSingle = async (assetId: string): Promise<void> => {
    if (readOnly || busyAction) {
      return;
    }
    setBusyAction(true);
    setNotice(null);
    const res = await client.createWork({ kind: 'single', assetId });
    setBusyAction(false);
    if (!res.ok) {
      setNotice({ tone: 'error', text: explainStudioFailure(res) });
      return;
    }
    if (effectiveKind === 'raw') {
      props.onTabChange('all');
    }
    setSelectedKey(`work:${res.value.id}`);
    setNotice({
      tone: 'ok',
      text: isEn ? 'Exhibited as a single work.' : '已作为单图作品展出。',
    });
    await refreshData();
    props.onImported();
  };

  const handleSaveAssetMeta = async (
    assetId: string,
    locationText: string,
    captionText: string,
  ): Promise<boolean> => {
    if (readOnly) {
      return false;
    }
    const current = assetById.get(assetId);
    const nextText = readLocalizedMap(current?.text);
    const nextLocation = readLocalizedMap(current?.locationName);
    if (captionText.trim().length > 0) {
      nextText[sourceLocale] = captionText.trim();
    } else {
      delete nextText[sourceLocale];
    }
    if (locationText.trim().length > 0) {
      nextLocation[sourceLocale] = locationText.trim();
    } else {
      delete nextLocation[sourceLocale];
    }
    const res = await client.saveAsset(assetId, {
      text: nextText,
      locationName: nextLocation,
    });
    if (!res.ok) {
      setNotice({ tone: 'error', text: explainStudioFailure(res) });
      return false;
    }
    await refreshData();
    props.onImported();
    return true;
  };

  const handleSaveWorkMeta = async (
    workId: string,
    patch: Readonly<Record<string, unknown>>,
  ): Promise<boolean> => {
    if (readOnly) {
      return false;
    }
    const res = await client.saveWork(workId, patch);
    if (!res.ok) {
      setNotice({ tone: 'error', text: explainStudioFailure(res) });
      return false;
    }
    const detail = await client.getWorkContent(workId);
    if (detail.ok) {
      setWorkMetaById((prev) => ({
        ...prev,
        [workId]: parseWorkContentToMeta(workId, detail.value.frontmatter, detail.value.body),
      }));
    }
    await refreshData();
    props.onImported();
    return true;
  };

  const handleToggleWorkCollection = async (
    workId: string,
    collectionId: string,
    member: boolean,
  ): Promise<void> => {
    if (readOnly) {
      return;
    }
    const col = collections.find((c) => c.id === collectionId);
    if (col === undefined) {
      return;
    }
    const nextIds = member
      ? col.workIds.includes(workId)
        ? col.workIds
        : [...col.workIds, workId]
      : col.workIds.filter((id) => id !== workId);
    const res = await client.saveCollection(collectionId, { workIds: nextIds });
    if (!res.ok) {
      setNotice({ tone: 'error', text: explainStudioFailure(res) });
      return;
    }
    await refreshData();
    props.onImported();
  };

  const openCreateSeriesModal = (initialIds?: readonly string[]): void => {
    if (readOnly || effectiveAssets.length === 0) {
      return;
    }
    setSeriesTitleDraft('');
    setKeepSinglesDraft(true);
    setSeriesMemberDraft(initialIds !== undefined ? [...initialIds] : []);
    setCreateSeriesOpen(true);
  };

  const singleWorkIdsInSeriesDraft = useMemo(() => {
    const ids: string[] = [];
    for (const assetId of seriesMemberDraft) {
      const singleId = usageByAssetId[assetId]?.singleWorkId ?? null;
      if (singleId !== null && !ids.includes(singleId)) {
        ids.push(singleId);
      }
    }
    return ids;
  }, [seriesMemberDraft, usageByAssetId]);

  const handleSubmitCreateSeries = async (): Promise<void> => {
    if (readOnly || createSeriesBusy || seriesMemberDraft.length === 0) {
      return;
    }
    setCreateSeriesBusy(true);
    setNotice(null);
    const created = await client.createWork({
      kind: 'series',
      members: seriesMemberDraft,
      coverAssetId: seriesMemberDraft[0] ?? null,
    });
    if (!created.ok) {
      setCreateSeriesBusy(false);
      setNotice({ tone: 'error', text: explainStudioFailure(created) });
      return;
    }
    const newSeriesId = created.value.id;
    const title = seriesTitleDraft.trim();
    if (title.length > 0) {
      await client.saveWork(newSeriesId, { title });
    }

    let blocked = 0;
    if (!keepSinglesDraft && singleWorkIdsInSeriesDraft.length > 0) {
      const replaced = new Set(singleWorkIdsInSeriesDraft);
      for (const col of collections) {
        if (!col.workIds.some((id) => replaced.has(id))) {
          continue;
        }
        const nextIds: string[] = [];
        const seen = new Set<string>();
        for (const id of col.workIds) {
          const next = replaced.has(id) ? newSeriesId : id;
          if (!seen.has(next)) {
            seen.add(next);
            nextIds.push(next);
          }
        }
        await client.saveCollection(col.id, { workIds: nextIds });
      }
      for (const singleId of singleWorkIdsInSeriesDraft) {
        const delRes = await client.deleteWork(singleId);
        if (!delRes.ok) {
          blocked += 1;
        }
      }
    }

    setCreateSeriesBusy(false);
    setCreateSeriesOpen(false);
    setCheckedKeys([]);
    setSelectedKey(`work:${newSeriesId}`);
    await refreshData();
    props.onImported();
    if (blocked > 0) {
      setNotice({
        tone: 'error',
        text: copy.media.createSeriesPartialRemoveWarn.replace('{count}', String(blocked)),
      });
    } else {
      props.onOpenWork(newSeriesId);
    }
  };

  const handleConfirmDeleteWork = async (): Promise<void> => {
    if (readOnly || deleteTarget === null || busyAction) {
      return;
    }
    setBusyAction(true);
    const res = await client.deleteWork(deleteTarget.workId);
    setBusyAction(false);
    if (!res.ok) {
      if (res.errorKind === 'precondition' && res.paths !== undefined && res.paths.length > 0) {
        setDeleteBlockedPaths(res.paths);
        return;
      }
      setNotice({ tone: 'error', text: explainStudioFailure(res) });
      setDeleteTarget(null);
      setDeleteBlockedPaths([]);
      return;
    }
    const deletedMeta = workMetaById[deleteTarget.workId];
    const fallbackAssetKey =
      deleteTarget.mode === 'demote-single' && deletedMeta?.assetId
        ? `asset:${deletedMeta.assetId}`
        : null;
    setDeleteTarget(null);
    setDeleteBlockedPaths([]);
    setSelectedKey(fallbackAssetKey);
    setNotice({
      tone: 'ok',
      text:
        deleteTarget.mode === 'demote-single'
          ? isEn
            ? 'Demoted back to raw photo.'
            : '已退回为未展出原图，原图文件已保留。'
          : isEn
            ? 'Series dissolved.'
            : '组照已解散。',
    });
    await refreshData();
    props.onImported();
  };

  // 批量操作栏逻辑
  const handleBatchSingles = async (): Promise<void> => {
    const assetIds = checkedRawItems
      .map((it) => it.asset?.id)
      .filter((id): id is string => id !== undefined);
    if (readOnly || assetIds.length === 0 || busyAction) {
      return;
    }
    setBusyAction(true);
    let created = 0;
    for (const assetId of assetIds) {
      const res = await client.createWork({ kind: 'single', assetId });
      if (res.ok) {
        created += 1;
      }
    }
    setBusyAction(false);
    setCheckedKeys([]);
    setNotice({
      tone: 'ok',
      text: copy.importFlow.createdSinglesSummary.replace('{count}', String(created)),
    });
    await refreshData();
    props.onImported();
  };

  const handleBatchAssignCollection = async (collectionId: string): Promise<void> => {
    if (readOnly || collectionId.length === 0 || checkedWorkItems.length === 0 || busyAction) {
      return;
    }
    setBusyAction(true);
    const workIds = checkedWorkItems
      .map((it) => it.work?.id)
      .filter((id): id is string => id !== undefined);
    const res = await client.assignTopic({ collectionId, mode: 'works', ids: workIds });
    setBusyAction(false);
    if (!res.ok) {
      setNotice({ tone: 'error', text: explainStudioFailure(res) });
      return;
    }
    setCheckedKeys([]);
    setNotice({ tone: 'ok', text: copy.common.saved });
    await refreshData();
    props.onImported();
  };

  const handleBatchToggleWithdrawn = async (): Promise<void> => {
    if (readOnly || checkedWorkItems.length === 0 || busyAction) {
      return;
    }
    const nextWithdrawn = !checkedAllWithdrawn;
    setBusyAction(true);
    for (const it of checkedWorkItems) {
      if (it.work !== null) {
        await client.saveWork(it.work.id, { withdrawn: nextWithdrawn });
      }
    }
    setBusyAction(false);
    setCheckedKeys([]);
    await refreshData();
    props.onImported();
  };

  const resetFilters = (): void => {
    props.onTabChange('all');
    setStatusFilter('all');
    setAspectFilter('all');
    setQuery('');
  };

  const hasVisibleFilters =
    effectiveKind !== 'all' ||
    statusFilter !== 'all' ||
    aspectFilter !== 'all' ||
    query.trim().length > 0;

  return (
    <div
      className="media-browse-pane"
      data-media-kind={effectiveKind}
      data-psb="media-page"
      id="view-media"
      ref={rootRef}
    >
      {/* 第一行：统一 4 分类分段栏 + 右侧工具钮 */}
      <div className="media-top-bar">
        <div
          aria-label={isEn ? 'Filter by content type' : '按内容分类筛选'}
          className="media-seg-tabs"
          data-psb="media-host-tabs"
          role="tablist"
        >
          {(
            [
              { id: 'all', label: isEn ? 'All' : '全部', count: allItems.length },
              { id: 'single', label: isEn ? 'Singles' : '单图', count: singleCount },
              { id: 'series', label: isEn ? 'Series' : '组照', count: seriesCount },
              { id: 'raw', label: isEn ? 'Unexhibited' : '未展出原图', count: rawCount },
            ] as const
          ).map((tab) => (
            <button
              aria-selected={effectiveKind === tab.id}
              className="media-seg-btn"
              data-media-kind={tab.id}
              data-psb={`media-tab-${tab.id}`}
              key={tab.id}
              onClick={() => props.onTabChange(tab.id)}
              role="tab"
              type="button"
            >
              <span>{tab.label}</span>
              <span className="media-seg-cnt num">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="tb-cluster">
          <button
            className="btn btn-with-icon"
            data-psb="library-rescan-exif"
            disabled={readOnly || rescanBusy || effectiveAssets.length === 0}
            onClick={handleRescanExif}
            title={isEn ? 'Scan EXIF for existing photos' : '扫描未读取过相机参数的老照片'}
            type="button"
          >
            <IconCamera size={15} />
            <span>{rescanBusy ? copy.media.rescanning : copy.media.rescanExif}</span>
          </button>

          <button
            className="btn btn-with-icon"
            data-psb="new-series-btn"
            disabled={readOnly || effectiveAssets.length === 0}
            onClick={() => openCreateSeriesModal(checkedPhotoIdsForSeries)}
            type="button"
          >
            <IconSeriesStack size={15} />
            <span>{isEn ? 'New series' : '新建组照'}</span>
          </button>

          <a
            className="btn btn-primary btn-with-icon"
            data-psb="media-import-link"
            href={routeToHash('import')}
          >
            <IconUpload size={15} />
            <span>{copy.media.importAction}</span>
          </a>

          <button
            aria-label={isEn ? 'Toggle right inspector' : '折叠右侧属性栏'}
            aria-pressed={inspectorCollapsed}
            className="pane-fold-btn"
            data-psb="media-fold-inspector"
            onClick={() => setInspectorCollapsed((prev) => !prev)}
            title={isEn ? 'Toggle right inspector' : '折叠右侧属性栏'}
            type="button"
          >
            <IconPanelRight size={15} />
          </button>
        </div>
      </div>

      {readOnly ? (
        <div className="media-readonly-banner" data-psb="media-readonly-banner" role="status">
          <span>{copy.common.readonlyBanner}</span>
        </div>
      ) : null}

      {notice !== null ? (
        <div
          className="media-notice-banner"
          data-tone={notice.tone}
          role={notice.tone === 'error' ? 'alert' : 'status'}
        >
          <span>{notice.text}</span>
          <button
            aria-label={copy.common.close}
            className="icon-btn icon-btn-sm"
            onClick={() => setNotice(null)}
            type="button"
          >
            ✕
          </button>
        </div>
      ) : null}

      {/* 主体：左 筛选栏 + 网格/列表区，右 常驻快速编辑与属性栏 */}
      <div className="media-workspace" data-right-collapsed={String(inspectorCollapsed)}>
        <section
          aria-label={isEn ? 'Photos and works list' : '照片与作品列表'}
          className="media-stage-col"
        >
          {/* 第二行：搜索 + 状态/画幅双下拉 + 网格/列表视图切换 */}
          <div className="media-filter-bar">
            <input
              aria-label={isEn ? 'Search photos and works' : '搜索照片与作品'}
              className="field-input media-search-input"
              data-psb="media-search"
              onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)}
              placeholder={isEn ? 'Search title, story, or collection…' : '搜索标题、说明或合集…'}
              type="search"
              value={query}
            />

            <div
              aria-label={isEn ? 'Filters and view' : '筛选与视图'}
              className="tb-cluster"
              role="toolbar"
            >
              <select
                aria-label={isEn ? 'Filter by publish status' : '按公开状态筛选'}
                className="field-select media-filter-select"
                data-psb="media-filter-status"
                disabled={effectiveKind === 'raw'}
                onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                  setStatusFilter(event.target.value as UnifiedStatusFilter)
                }
                value={statusFilter}
              >
                <option value="all">{isEn ? 'All status' : '全部状态'}</option>
                <option value="public">{isEn ? 'Published' : '已公开'}</option>
                <option value="withdrawn">{isEn ? 'Hidden' : '暂不公开'}</option>
              </select>

              <select
                aria-label={isEn ? 'Filter by aspect ratio' : '按画幅筛选'}
                className="field-select media-filter-select"
                data-psb="media-filter-aspect"
                onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                  setAspectFilter(event.target.value as UnifiedAspectFilter)
                }
                value={aspectFilter}
              >
                <option value="all">{isEn ? 'All aspect' : '全部画幅'}</option>
                <option value="land">{isEn ? 'Landscape' : '横图'}</option>
                <option value="port">{isEn ? 'Portrait' : '竖图'}</option>
                <option value="square">{isEn ? 'Square' : '方图'}</option>
              </select>

              <div aria-label={isEn ? 'View mode' : '显示模式'} className="icon-group" role="group">
                <button
                  aria-label={isEn ? 'Grid view' : '网格视图'}
                  aria-pressed={viewMode === 'grid'}
                  className="icon-btn"
                  data-media-view="grid"
                  data-psb="media-view-grid"
                  onClick={() => setViewMode('grid')}
                  title={isEn ? 'Grid view' : '网格视图'}
                  type="button"
                >
                  <IconGrid size={15} />
                </button>
                <button
                  aria-label={isEn ? 'List view' : '列表视图'}
                  aria-pressed={viewMode === 'list'}
                  className="icon-btn"
                  data-media-view="list"
                  data-psb="media-view-list"
                  onClick={() => setViewMode('list')}
                  title={isEn ? 'List view' : '列表视图'}
                  type="button"
                >
                  <IconList size={15} />
                </button>
              </div>
            </div>
          </div>

          <div className="media-scroll">
            {allItems.length === 0 ? (
              <div className="media-empty" data-psb="media-empty">
                <div>{isEn ? 'No photos or works yet.' : '还没有照片或作品'}</div>
                <a
                  className="btn btn-primary"
                  data-psb="empty-state-action"
                  href={routeToHash('import')}
                >
                  {isEn ? 'Import first photos' : '导入第一批照片'}
                </a>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="media-empty" data-psb="media-no-match">
                <div>{isEn ? 'No matching photos or works.' : '没有符合当前条件的照片或作品'}</div>
                {hasVisibleFilters ? (
                  <button
                    className="btn"
                    data-psb="media-reset-filters"
                    onClick={resetFilters}
                    type="button"
                  >
                    {isEn ? 'Reset filters' : '清除筛选'}
                  </button>
                ) : null}
              </div>
            ) : viewMode === 'grid' ? (
              <div
                className="media-grid"
                data-psb="media-grid"
                data-selecting={String(validCheckedKeys.length > 0)}
              >
                {visibleItems.map((item) => {
                  const isActive = activeItem?.key === item.key;
                  const isChecked = validCheckedKeys.includes(item.key);
                  const openItemDetail = (): void => {
                    if (item.itemType === 'series' && item.work !== null) {
                      props.onOpenWork(item.work.id);
                    } else if (item.asset !== null) {
                      handleOpenLightbox([item.asset], 0);
                    }
                  };
                  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      openItemDetail();
                    } else if (event.key === ' ') {
                      event.preventDefault();
                      setSelectedKey(item.key);
                    }
                  };
                  return (
                    <div
                      aria-label={item.title}
                      className="media-tile"
                      data-active={String(isActive)}
                      data-checked={String(isChecked)}
                      data-key={item.key}
                      data-kind={item.itemType}
                      data-psb="media-tile"
                      key={item.key}
                      onClick={() => setSelectedKey(item.key)}
                      onDoubleClick={openItemDetail}
                      onKeyDown={handleKeyDown}
                      tabIndex={0}
                    >
                      <div className="media-tile-frame">
                        <MediaThumbImage alt={item.title} assetId={item.coverAssetId} width={480} />
                        <button
                          aria-label={`${isChecked ? (isEn ? 'Uncheck' : '取消勾选') : isEn ? 'Check' : '勾选'} ${item.title}`}
                          aria-pressed={isChecked}
                          className="media-tile-check"
                          data-psb="media-tile-check"
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleCheckedKey(item.key);
                          }}
                          type="button"
                        >
                          {isChecked ? '✓' : ''}
                        </button>
                        {item.itemType === 'series' || item.itemType === 'raw' || item.withdrawn ? (
                          <div className="media-tile-badges">
                            {item.itemType === 'series' ? (
                              <span className="media-badge">
                                <IconSeriesStack size={12} />
                                <span>{`${item.seriesCount} 张`}</span>
                              </span>
                            ) : item.itemType === 'raw' ? (
                              <span className="media-badge media-badge-raw">
                                {isEn ? 'Raw' : '仅原图'}
                              </span>
                            ) : null}
                            {item.withdrawn ? (
                              <span className="media-badge media-badge-warn">
                                {isEn ? 'Hidden' : '未公开'}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                      <div className="media-tile-title" title={item.title}>
                        {item.title}
                      </div>
                      <div className="media-tile-sub">
                        <span className="media-tile-sub-left">{item.subtitleLeft}</span>
                        <span className="media-tile-sub-right num">{item.subtitleRight}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <>
                <div className="media-list-head">
                  <span />
                  <span>{isEn ? 'Thumb' : '缩略图'}</span>
                  <span>{isEn ? 'Name' : '名称'}</span>
                  <span>{isEn ? 'Kind' : '类型'}</span>
                  <span>{isEn ? 'Collection / Ref' : '归属 / 引用'}</span>
                  <span>{isEn ? 'Status' : '状态'}</span>
                  <span className="media-col-date">{isEn ? 'Date / Dim' : '日期 / 尺寸'}</span>
                  <span />
                </div>
                <ul className="media-list" data-psb="media-list">
                  {visibleItems.map((item) => {
                    const isActive = activeItem?.key === item.key;
                    const isChecked = validCheckedKeys.includes(item.key);
                    const isSeries = item.itemType === 'series';
                    const kindText = isSeries
                      ? isEn
                        ? `Series ${item.seriesCount}`
                        : `组照 ${item.seriesCount}张`
                      : item.itemType === 'single'
                        ? isEn
                          ? 'Single'
                          : '单图'
                        : isEn
                          ? 'Raw'
                          : '仅原图';
                    const statusText =
                      item.itemType === 'raw'
                        ? isEn
                          ? 'Unexhibited'
                          : '未展出'
                        : item.withdrawn
                          ? isEn
                            ? 'Hidden'
                            : '暂不公开'
                          : isEn
                            ? 'Published'
                            : '已公开';
                    const statusColor =
                      item.itemType === 'raw'
                        ? 'var(--text-dim)'
                        : item.withdrawn
                          ? 'var(--warn)'
                          : 'var(--gold)';
                    const openAction = (): void => {
                      if (isSeries && item.work !== null) {
                        props.onOpenWork(item.work.id);
                      } else if (item.asset !== null) {
                        handleOpenLightbox([item.asset], 0);
                      }
                    };
                    return (
                      <li
                        className="media-list-row"
                        data-active={String(isActive)}
                        data-key={item.key}
                        data-psb="media-list-row"
                        key={item.key}
                        onClick={() => setSelectedKey(item.key)}
                        onDoubleClick={openAction}
                      >
                        <input
                          aria-label={`${isEn ? 'Check' : '勾选'} ${item.title}`}
                          checked={isChecked}
                          className="media-list-chk"
                          onChange={() => toggleCheckedKey(item.key)}
                          onClick={(event) => event.stopPropagation()}
                          type="checkbox"
                        />
                        <div className="work-list-thumb">
                          <MediaThumbImage
                            alt={item.title}
                            assetId={item.coverAssetId}
                            width={480}
                          />
                        </div>
                        <div className="media-list-title" title={item.title}>
                          {item.title}
                        </div>
                        <div className="media-list-cell-muted num">{kindText}</div>
                        <div className="media-list-cell-muted">{item.subtitleLeft}</div>
                        <div className="media-list-cell-muted" style={{ color: statusColor }}>
                          {statusText}
                        </div>
                        <div className="media-list-cell-muted media-col-date num">
                          {item.subtitleRight}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            aria-label={
                              isSeries
                                ? `${isEn ? 'Edit series' : '编排组照'} ${item.title}`
                                : `${isEn ? 'Preview' : '查看大图'} ${item.title}`
                            }
                            className="icon-btn icon-btn-sm"
                            onClick={(event) => {
                              event.stopPropagation();
                              openAction();
                            }}
                            title={
                              isSeries
                                ? isEn
                                  ? 'Edit series'
                                  : '编排组照'
                                : isEn
                                  ? 'View large'
                                  : '查看大图'
                            }
                            type="button"
                          >
                            {isSeries ? <IconPencil size={14} /> : <IconCamera size={14} />}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </section>

        <MediaInspectorPane
          assetById={assetById}
          assetDetail={
            activeItem?.itemType === 'raw' && activeItem.asset !== null
              ? (assetDetailById[activeItem.asset.id] ?? null)
              : null
          }
          busyAction={busyAction}
          canRevealInFolder={canRevealInFolder}
          collections={collections}
          item={activeItem}
          onCreateSingle={handleCreateSingle}
          onOpenLightbox={handleOpenLightbox}
          onOpenSwapPhoto={(workId, currentAssetId) =>
            setSwapPhotoTarget({ workId, currentAssetId })
          }
          onOpenWorkEditor={props.onOpenWork}
          onRequestDeleteWork={(workId, mode, workTitle) => {
            setDeleteBlockedPaths([]);
            setDeleteTarget({ workId, mode, workTitle });
          }}
          onRevealAsset={handleRevealAsset}
          onSaveAssetMeta={handleSaveAssetMeta}
          onSaveWorkMeta={handleSaveWorkMeta}
          onToggleWorkCollection={handleToggleWorkCollection}
          pageTitleListByWork={pageTitleListByWork}
          readOnly={readOnly}
          sourceLocale={sourceLocale}
          workMeta={
            activeItem?.work !== null && activeItem !== null
              ? (workMetaById[activeItem.work.id] ?? null)
              : null
          }
          workMetaLoading={
            activeItem !== null &&
            activeItem.work !== null &&
            workMetaById[activeItem.work.id] === undefined &&
            failedWorkIds[activeItem.work.id] !== true
          }
        />
      </div>

      {/* 多选批量操作底栏 (.batch-dock) */}
      {validCheckedKeys.length > 0 ? (
        <div
          aria-label={isEn ? 'Batch actions' : '批量操作'}
          className="batch-dock"
          data-psb="media-batch-dock"
          role="region"
        >
          <span
            className="num"
            data-psb="media-batch-count"
            style={{ fontSize: '12px', padding: '0 6px' }}
          >
            {isEn ? `${validCheckedKeys.length} selected` : `已选 ${validCheckedKeys.length} 项`}
          </span>

          <button
            className="btn btn-primary btn-sm"
            data-psb="batch-create-series"
            disabled={readOnly || checkedPhotoIdsForSeries.length < 2 || busyAction}
            onClick={() => openCreateSeriesModal(checkedPhotoIdsForSeries)}
            type="button"
          >
            {isEn ? 'Create series' : '建组照'}
          </button>

          {checkedRawItems.length > 0 ? (
            <button
              className="btn btn-sm"
              data-psb="batch-create-singles"
              disabled={readOnly || busyAction}
              onClick={() => void handleBatchSingles()}
              type="button"
            >
              {isEn ? 'Exhibit as singles' : '设为单图'}
            </button>
          ) : null}

          {checkedWorkItems.length > 0 && collections.length > 0 ? (
            <select
              aria-label={isEn ? 'Add selected works to collection' : '批量加入合集'}
              className="field-select batch-col-select"
              data-psb="batch-assign-collection"
              disabled={readOnly || busyAction}
              onChange={(event) => {
                const cid = event.target.value;
                event.target.value = '';
                if (cid.length > 0) {
                  void handleBatchAssignCollection(cid);
                }
              }}
              value=""
            >
              <option value="">{isEn ? 'Add to collection…' : '加入合集…'}</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.parentId !== null ? `└ ${c.name}` : c.name}
                </option>
              ))}
            </select>
          ) : null}

          {checkedWorkItems.length > 0 ? (
            <button
              className="btn btn-sm"
              data-psb="batch-toggle-withdrawn"
              disabled={readOnly || busyAction}
              onClick={() => void handleBatchToggleWithdrawn()}
              type="button"
            >
              {checkedAllWithdrawn
                ? isEn
                  ? 'Publish selected'
                  : '恢复公开'
                : isEn
                  ? 'Hide selected'
                  : '设为暂不公开'}
            </button>
          ) : null}

          <button
            className="btn btn-sm"
            data-psb="batch-clear-check"
            onClick={() => setCheckedKeys([])}
            type="button"
          >
            {copy.media.clearSelection}
          </button>
        </div>
      ) : null}

      {lightboxState !== null ? (
        <MediaNativeLightbox
          entries={lightboxState.entries}
          index={lightboxState.index}
          onChangeIndex={(next) =>
            setLightboxState((prev) => (prev === null ? null : { ...prev, index: next }))
          }
          onClose={() => setLightboxState(null)}
        />
      ) : null}

      {createSeriesOpen ? (
        <CreateSeriesModal
          assets={effectiveAssets}
          busy={createSeriesBusy}
          keepSingles={keepSinglesDraft}
          onClose={() => setCreateSeriesOpen(false)}
          onKeepSinglesChange={setKeepSinglesDraft}
          onSubmit={() => void handleSubmitCreateSeries()}
          onTitleChange={setSeriesTitleDraft}
          onToggleAsset={(aid) =>
            setSeriesMemberDraft((prev) =>
              prev.includes(aid) ? prev.filter((id) => id !== aid) : [...prev, aid],
            )
          }
          selectedIds={seriesMemberDraft}
          singleWorkCount={singleWorkIdsInSeriesDraft.length}
          titleDraft={seriesTitleDraft}
        />
      ) : null}

      {swapPhotoTarget !== null ? (
        <SwapSinglePhotoModal
          assets={effectiveAssets}
          busy={busyAction}
          currentAssetId={swapPhotoTarget.currentAssetId}
          onClose={() => setSwapPhotoTarget(null)}
          onPick={(nextAssetId) => {
            if (readOnly) {
              return;
            }
            setBusyAction(true);
            void handleSaveWorkMeta(swapPhotoTarget.workId, { assetId: nextAssetId }).finally(
              () => {
                setBusyAction(false);
                setSwapPhotoTarget(null);
              },
            );
          }}
        />
      ) : null}

      {deleteTarget !== null ? (
        <DeleteWorkConfirmModal
          blockedPaths={deleteBlockedPaths}
          busy={busyAction}
          mode={deleteTarget.mode}
          onClose={() => {
            setDeleteTarget(null);
            setDeleteBlockedPaths([]);
          }}
          onConfirm={() => void handleConfirmDeleteWork()}
          workTitle={deleteTarget.workTitle}
        />
      ) : null}
    </div>
  );
}
