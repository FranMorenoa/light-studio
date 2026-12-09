/**
 * 照片与作品统一策展工作台（U3 重构版，`#view-media`）：
 * - 去框线四档分段栏（全部 / 单图 / 组照 / 未展出原图 + `tabular-nums` 计数）
 * - 老照片一键补扫相机参数、新建组照、导入照片与右侧详情区折叠开关
 * - 统一网格 / 列表视图（搜索 + 构图/显示状态过滤 + 暗底衬垫图片角标按钮 + 无彩色胶囊）
 * - 加宽右侧快速编辑栏（352px：大图预览角标放大/文件夹、公开显示切换、标题、说明、合集、补建单图、折叠技术信息，零 GPS）
 * - 底部多选浮动操作栏 `batch-dock`（编为组照自动保合集 / 作为单图展出 / 批量加入合集 / 公开切换）
 * - Portal 隔离灯箱与全只读 `.lock` 保护
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { ConfirmDialog, EmptyState, FieldGroup, Lightbox, SideDialog, Switch } from '@psb/ui-kit';

import { messages, uiLanguage } from '../app/messages.js';
import type { MediaTab } from '../app/router.js';
import { workEditorHash } from '../app/router.js';
import type { StudioClient } from '../data/client.js';
import { useRuntimeContext } from '../data/runtime-context.js';
import type {
  AssetSummaryView,
  CollectionSummaryView,
  ExifSummaryView,
  LibraryAssetView,
  WorkSummaryView,
} from '../data/types.js';
import { buildExifRows, pickLocalizedText } from '../features/library/library-filter.js';
import { u3Copy } from '../features/library/u3-copy.js';
import {
  IconCamera,
  IconCheck,
  IconFolder,
  IconGrid,
  IconList,
  IconPanelRight,
  IconPlus,
  IconSearch,
  IconTrash,
  IconUpload,
  IconZoomIn,
} from '../features/library/u3-icons.js';
import { explainStudioFailure, useReadOnlyLock } from '../features/library/use-readonly-lock.js';
import { useSafeAssetImageUrl } from '../features/library/use-safe-image.js';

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

type MediaSegment = 'all' | 'works' | 'single' | 'series' | 'unexhibited';
type AspectFilter = 'all' | 'landscape' | 'portrait' | 'square';
type VisibilityFilter = 'all' | 'visible' | 'hidden';
type ViewMode = 'grid' | 'list';

interface UnifiedWorkItem {
  readonly kind: 'work';
  readonly key: string;
  readonly work: WorkSummaryView;
  readonly asset: AssetSummaryView | null;
  readonly title: string;
  readonly seriesCount: number | null;
  readonly memberAssetIds: readonly string[];
}

interface UnifiedAssetItem {
  readonly kind: 'asset';
  readonly key: string;
  readonly asset: AssetSummaryView;
  readonly title: string;
}

type UnifiedMediaItem = UnifiedWorkItem | UnifiedAssetItem;

interface CachedWorkDetail {
  readonly title: string;
  readonly text: Readonly<Record<string, string>>;
  readonly body: string;
  readonly withdrawn: boolean;
  readonly members: readonly string[];
}

function segmentForRouteTab(tab: MediaTab): MediaSegment {
  if (tab === 'library') {
    return 'unexhibited';
  }
  if (tab === 'works') {
    return 'works';
  }
  return 'all';
}

function aspectOf(asset: AssetSummaryView | null): Exclude<AspectFilter, 'all'> | null {
  if (asset === null || asset.width <= 0 || asset.height <= 0) {
    return null;
  }
  const ratio = asset.width / asset.height;
  if (ratio > 1.08) {
    return 'landscape';
  }
  if (ratio < 0.92) {
    return 'portrait';
  }
  return 'square';
}

function parseSelectedFromHash(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const hash = window.location.hash;
  const qIndex = hash.indexOf('?');
  if (qIndex < 0) {
    return null;
  }
  const params = new URLSearchParams(hash.slice(qIndex + 1));
  const raw = params.get('selected');
  if (raw === null || raw.trim() === '') {
    return null;
  }
  return raw.replace(/^asset:/u, '');
}

const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function countGraphemes(text: string): number {
  if (graphemeSegmenter === null) {
    return [...text].length;
  }
  let count = 0;
  for (const _seg of graphemeSegmenter.segment(text)) {
    count += 1;
  }
  return count;
}

export function MediaHostPage(props: MediaHostPageProps): ReactElement {
  const { client } = props;
  const copy = u3Copy();
  const { runtimeMode } = useRuntimeContext();
  const isDesktop = runtimeMode === 'desktop';
  const hasDesktopBridge =
    isDesktop && typeof window !== 'undefined' && window.psbDesktop !== undefined;
  const { locked: readOnly } = useReadOnlyLock(client);

  const [segmentState, setSegmentState] = useState<{
    readonly forTab: MediaTab;
    readonly value: MediaSegment;
  }>(() => ({ forTab: props.activeTab, value: segmentForRouteTab(props.activeTab) }));
  const segment =
    segmentState.forTab === props.activeTab
      ? segmentState.value
      : segmentForRouteTab(props.activeTab);

  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [query, setQuery] = useState('');
  const [aspectFilter, setAspectFilter] = useState<AspectFilter>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>('all');
  const [inspectorOpen, setInspectorOpen] = useState(true);

  const [libraryAssets, setLibraryAssets] = useState<readonly LibraryAssetView[] | null>(null);
  const [seriesCounts, setSeriesCounts] = useState<Readonly<Record<string, number>>>({});
  const [collections, setCollections] = useState<readonly CollectionSummaryView[]>([]);
  const [sourceLocale, setSourceLocale] = useState('zh-CN');
  const [workCache, setWorkCache] = useState<Readonly<Record<string, CachedWorkDetail>>>({});
  const [refreshTick, setRefreshTick] = useState(0);

  const [selectedItemKey, setSelectedItemKey] = useState<string | null>(null);
  const [hashSelectedRaw, setHashSelectedRaw] = useState<string | null>(() =>
    parseSelectedFromHash(),
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const onHash = (): void => {
      setHashSelectedRaw(parseSelectedFromHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
    };
  }, []);
  const [checkedKeys, setCheckedKeys] = useState<readonly string[]>([]);
  const [lightboxAssetId, setLightboxAssetId] = useState<string | null>(null);

  const [rescanBusy, setRescanBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // 弹窗态：新建组照 / 批量加入合集 / 单图删前确认
  const [createSeriesOpen, setCreateSeriesOpen] = useState(false);
  const [seriesTitleDraft, setSeriesTitleDraft] = useState('');
  const [keepSingles, setKeepSingles] = useState(false);
  const [manualAssetPick, setManualAssetPick] = useState<readonly string[]>([]);
  const [createSeriesBusy, setCreateSeriesBusy] = useState(false);

  const [collectionModalTarget, setCollectionModalTarget] = useState<
    | { readonly kind: 'batch' }
    | { readonly kind: 'single-work'; readonly workId: string }
    | { readonly kind: 'single-asset'; readonly assetId: string }
    | null
  >(null);
  const [pickedCollectionId, setPickedCollectionId] = useState('');
  const [collectionBusy, setCollectionBusy] = useState(false);

  const [deleteConfirmWorkId, setDeleteConfirmWorkId] = useState<string | null>(null);
  const [deleteWorkBusy, setDeleteWorkBusy] = useState(false);

  const refreshData = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([client.library(), client.state()]).then(([libRes, stateRes]) => {
      if (cancelled) {
        return;
      }
      if (libRes.ok) {
        setLibraryAssets(libRes.value.assets);
        const counts: Record<string, number> = {};
        for (const item of libRes.value.series) {
          counts[item.id] = item.memberCount;
        }
        setSeriesCounts(counts);
      }
      if (stateRes.ok) {
        setCollections(stateRes.value.collections ?? []);
        setSourceLocale(stateRes.value.project.site.sourceLocale);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client, props.works, props.assets, refreshTick]);

  // 当有作品需要检查可见性过滤或选中的作品需要编辑时，拉取 getWorkContent
  const ensureWorkCached = useCallback(
    (workId: string) => {
      void client.getWorkContent(workId).then((res) => {
        if (!res.ok) {
          return;
        }
        const fm = res.value.frontmatter;
        const textRaw = fm['text'];
        const textObj: Record<string, string> = {};
        if (typeof textRaw === 'object' && textRaw !== null && !Array.isArray(textRaw)) {
          for (const [k, v] of Object.entries(textRaw)) {
            if (typeof v === 'string') {
              textObj[k] = v;
            }
          }
        }
        const membersRaw = fm['members'];
        const members = Array.isArray(membersRaw)
          ? membersRaw.filter((entry): entry is string => typeof entry === 'string')
          : [];
        setWorkCache((prev) => ({
          ...prev,
          [workId]: {
            title: typeof fm['title'] === 'string' ? fm['title'] : '',
            text: textObj,
            body: res.value.body,
            withdrawn: fm['withdrawn'] === true,
            members,
          },
        }));
      });
    },
    [client],
  );

  // 如果打开「公开显示 / 暂不公开」状态筛，把所有 works 详情补齐一次
  useEffect(() => {
    if (visibilityFilter === 'all') {
      return;
    }
    for (const work of props.works) {
      if (workCache[work.id] === undefined) {
        ensureWorkCached(work.id);
      }
    }
  }, [visibilityFilter, props.works, workCache, ensureWorkCached]);

  const effectiveAssets: readonly AssetSummaryView[] = useMemo(
    () => (libraryAssets !== null ? libraryAssets : props.assets),
    [libraryAssets, props.assets],
  );

  const assetById = useMemo(
    () => new Map(effectiveAssets.map((asset) => [asset.id, asset])),
    [effectiveAssets],
  );

  const usedAssetIds = useMemo(() => {
    const used = new Set<string>();
    if (libraryAssets !== null) {
      for (const libAsset of libraryAssets) {
        if (libAsset.usage.singleWorkId !== null || libAsset.usage.seriesWorkIds.length > 0) {
          used.add(libAsset.id);
        }
      }
    } else {
      for (const work of props.works) {
        if (work.coverAssetId !== null) {
          used.add(work.coverAssetId);
        }
      }
    }
    return used;
  }, [libraryAssets, props.works]);

  const workItems = useMemo<readonly UnifiedWorkItem[]>(
    () =>
      props.works.map((work) => {
        const coverAsset =
          work.coverAssetId === null ? null : (assetById.get(work.coverAssetId) ?? null);
        const cached = workCache[work.id];
        const memberAssetIds =
          work.kind === 'series'
            ? cached?.members.length
              ? cached.members
              : work.coverAssetId !== null
                ? [work.coverAssetId]
                : []
            : work.coverAssetId !== null
              ? [work.coverAssetId]
              : [];
        return {
          kind: 'work',
          key: `work:${work.id}`,
          work,
          asset: coverAsset,
          title: work.title.trim().length > 0 ? work.title : copy.common.untitledWork,
          seriesCount:
            work.kind === 'series'
              ? (seriesCounts[work.id] ?? (cached?.members.length || null))
              : null,
          memberAssetIds,
        };
      }),
    [props.works, assetById, workCache, seriesCounts, copy.common.untitledWork],
  );

  const unexhibitedItems = useMemo<readonly UnifiedAssetItem[]>(
    () =>
      effectiveAssets
        .filter((asset) => !usedAssetIds.has(asset.id))
        .map((asset) => ({
          kind: 'asset',
          key: `asset:${asset.id}`,
          asset,
          title: asset.title.trim().length > 0 ? asset.title : copy.common.untitledPhoto,
        })),
    [effectiveAssets, usedAssetIds, copy.common.untitledPhoto],
  );

  const singleWorks = useMemo(
    () => workItems.filter((item) => item.work.kind === 'single'),
    [workItems],
  );
  const seriesWorks = useMemo(
    () => workItems.filter((item) => item.work.kind === 'series'),
    [workItems],
  );

  const allUnifiedItems = useMemo<readonly UnifiedMediaItem[]>(
    () => [...workItems, ...unexhibitedItems],
    [workItems, unexhibitedItems],
  );

  const derivedUrlSelectedKey = useMemo<string | null>(() => {
    if (hashSelectedRaw === null) {
      return null;
    }
    const matchedWork = workItems.find(
      (item) => item.work.id === hashSelectedRaw || item.work.coverAssetId === hashSelectedRaw,
    );
    if (matchedWork !== undefined) {
      return matchedWork.key;
    }
    const matchedAsset = unexhibitedItems.find((item) => item.asset.id === hashSelectedRaw);
    if (matchedAsset !== undefined) {
      return matchedAsset.key;
    }
    if (libraryAssets !== null) {
      const lib = libraryAssets.find((item) => item.id === hashSelectedRaw);
      const firstSeriesId = lib?.usage.seriesWorkIds[0];
      if (firstSeriesId !== undefined) {
        return `work:${firstSeriesId}`;
      }
    }
    return null;
  }, [hashSelectedRaw, workItems, unexhibitedItems, libraryAssets]);

  const effectiveSelectedKey =
    selectedItemKey ??
    (props.focusWorkId !== undefined && props.focusWorkId !== null
      ? `work:${props.focusWorkId}`
      : derivedUrlSelectedKey);

  const { focusWorkId, onFocused } = props;
  useEffect(() => {
    if (focusWorkId !== undefined && focusWorkId !== null) {
      ensureWorkCached(focusWorkId);
      onFocused?.();
      return;
    }
    if (derivedUrlSelectedKey !== null && derivedUrlSelectedKey.startsWith('work:')) {
      const id = derivedUrlSelectedKey.slice(5);
      if (workCache[id] === undefined) {
        ensureWorkCached(id);
      }
    }
  }, [focusWorkId, onFocused, derivedUrlSelectedKey, workCache, ensureWorkCached]);

  const segmentBaseItems = useMemo<readonly UnifiedMediaItem[]>(() => {
    switch (segment) {
      case 'all':
        return allUnifiedItems;
      case 'works':
        return workItems;
      case 'single':
        return singleWorks;
      case 'series':
        return seriesWorks;
      case 'unexhibited':
        return unexhibitedItems;
    }
  }, [segment, allUnifiedItems, workItems, singleWorks, seriesWorks, unexhibitedItems]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return segmentBaseItems.filter((item) => {
      if (aspectFilter !== 'all') {
        const aspect = aspectOf(item.asset);
        if (aspect !== aspectFilter) {
          return false;
        }
      }
      if (visibilityFilter !== 'all') {
        if (item.kind !== 'work') {
          return false;
        }
        const withdrawn = workCache[item.work.id]?.withdrawn ?? false;
        if (visibilityFilter === 'visible' && withdrawn) {
          return false;
        }
        if (visibilityFilter === 'hidden' && !withdrawn) {
          return false;
        }
      }
      if (q.length === 0) {
        return true;
      }
      const titleMatch = item.title.toLowerCase().includes(q);
      const cameraMatch = item.asset?.exif?.camera?.toLowerCase().includes(q) ?? false;
      const lensMatch = item.asset?.exif?.lens?.toLowerCase().includes(q) ?? false;
      const locMatch = item.asset?.locationName
        ? Object.values(item.asset.locationName).some((v) =>
            typeof v === 'string' ? v.toLowerCase().includes(q) : false,
          )
        : false;
      return titleMatch || cameraMatch || lensMatch || locMatch;
    });
  }, [segmentBaseItems, query, aspectFilter, visibilityFilter, workCache]);

  const itemByKey = useMemo(
    () => new Map(allUnifiedItems.map((item) => [item.key, item])),
    [allUnifiedItems],
  );

  const selectedItem =
    effectiveSelectedKey === null ? null : (itemByKey.get(effectiveSelectedKey) ?? null);

  const checkedSet = useMemo(() => new Set(checkedKeys), [checkedKeys]);

  const toggleCheck = (key: string): void => {
    setCheckedKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleSelectItem = (item: UnifiedMediaItem): void => {
    setSelectedItemKey(item.key);
    setInspectorOpen(true);
    if (item.kind === 'work' && workCache[item.work.id] === undefined) {
      ensureWorkCached(item.work.id);
    }
  };

  const handleSwitchSegment = (next: MediaSegment): void => {
    const targetTab: MediaTab =
      next === 'unexhibited'
        ? 'library'
        : next === 'single' || next === 'series' || next === 'works'
          ? 'works'
          : 'all';
    setSegmentState({ forTab: targetTab, value: next });
    props.onTabChange(targetTab);
  };

  // 老照片一键补扫相机参数
  const handleRescanExif = (): void => {
    if (readOnly || rescanBusy || effectiveAssets.length === 0) {
      return;
    }
    setRescanBusy(true);
    setFeedback(null);
    void client.rescanAssetsExif().then((result) => {
      setRescanBusy(false);
      if (!result.ok) {
        setFeedback({ kind: 'error', text: explainStudioFailure(result) });
        return;
      }
      setFeedback({
        kind: 'ok',
        text: copy.media.rescanDone
          .replace('{scanned}', String(result.value.scanned))
          .replace('{updated}', String(result.value.updated)),
      });
      refreshData();
      props.onImported();
    });
  };

  // 收集当前选中项中涉及的所有去重资产 ID 及待替代单图 ID
  const checkedItems = useMemo(
    () =>
      checkedKeys
        .map((key) => itemByKey.get(key))
        .filter((x): x is UnifiedMediaItem => x !== undefined),
    [checkedKeys, itemByKey],
  );

  const checkedSingleWorks = useMemo(
    () =>
      checkedItems
        .filter(
          (item): item is UnifiedWorkItem => item.kind === 'work' && item.work.kind === 'single',
        )
        .map((item) => item.work),
    [checkedItems],
  );

  const checkedUnexhibitedAssets = useMemo(
    () =>
      checkedItems
        .filter((item): item is UnifiedAssetItem => item.kind === 'asset')
        .map((item) => item.asset),
    [checkedItems],
  );

  const checkedAllWorks = useMemo(
    () =>
      checkedItems
        .filter((item): item is UnifiedWorkItem => item.kind === 'work')
        .map((item) => item.work),
    [checkedItems],
  );

  const resolvedCreateSeriesAssets = useMemo<readonly string[]>(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    const pushAsset = (id: string | null | undefined): void => {
      if (typeof id === 'string' && id.length > 0 && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    };
    if (checkedItems.length > 0) {
      for (const item of checkedItems) {
        if (item.kind === 'asset') {
          pushAsset(item.asset.id);
        } else if (item.work.kind === 'single') {
          pushAsset(item.work.coverAssetId);
        } else {
          for (const mId of item.memberAssetIds) {
            pushAsset(mId);
          }
          if (item.memberAssetIds.length === 0) {
            pushAsset(item.work.coverAssetId);
          }
        }
      }
      return out;
    }
    for (const id of manualAssetPick) {
      pushAsset(id);
    }
    return out;
  }, [checkedItems, manualAssetPick]);

  const openCreateSeriesModal = (): void => {
    if (readOnly) {
      return;
    }
    // 若选中项里有未拉取详情的组照，先拉详情拿到全部成员图
    for (const item of checkedItems) {
      if (
        item.kind === 'work' &&
        item.work.kind === 'series' &&
        workCache[item.work.id] === undefined
      ) {
        ensureWorkCached(item.work.id);
      }
    }
    setSeriesTitleDraft('');
    setKeepSingles(false);
    setManualAssetPick([]);
    setCreateSeriesOpen(true);
  };

  // 创建组照并严格保留被合并单图的原属合集关系
  const handleSubmitCreateSeries = (): void => {
    if (readOnly || createSeriesBusy || resolvedCreateSeriesAssets.length === 0) {
      return;
    }
    setCreateSeriesBusy(true);
    setFeedback(null);
    void (async () => {
      const created = await client.createWork({
        kind: 'series',
        members: resolvedCreateSeriesAssets,
        coverAssetId: null,
      });
      if (!created.ok) {
        setCreateSeriesBusy(false);
        setFeedback({ kind: 'error', text: explainStudioFailure(created) });
        return;
      }
      const newSeriesId = created.value.id;
      const customTitle = seriesTitleDraft.trim();
      if (customTitle.length > 0) {
        await client.saveWork(newSeriesId, { title: customTitle });
      }

      let blockedCount = 0;
      if (!keepSingles && checkedSingleWorks.length > 0) {
        const replacedIds = new Set(checkedSingleWorks.map((w) => w.id));
        // 先把新组照 ID 写回所有受影响合集，再移除旧单图，确保合集归属绝不丢失
        for (const col of collections) {
          if (!col.workIds.some((id) => replacedIds.has(id))) {
            continue;
          }
          const nextWorkIds: string[] = [];
          const deduped = new Set<string>();
          for (const wId of col.workIds) {
            const candidate = replacedIds.has(wId) ? newSeriesId : wId;
            if (!deduped.has(candidate)) {
              deduped.add(candidate);
              nextWorkIds.push(candidate);
            }
          }
          await client.saveCollection(col.id, { workIds: nextWorkIds });
        }
        for (const single of checkedSingleWorks) {
          const delRes = await client.deleteWork(single.id);
          if (!delRes.ok) {
            blockedCount += 1;
          }
        }
      }

      setCreateSeriesBusy(false);
      setCreateSeriesOpen(false);
      setCheckedKeys([]);
      setSelectedItemKey(`work:${newSeriesId}`);
      ensureWorkCached(newSeriesId);
      refreshData();
      props.onImported();
      if (blockedCount > 0) {
        setFeedback({
          kind: 'error',
          text: copy.media.createSeriesPartialRemoveWarn.replace('{count}', String(blockedCount)),
        });
      } else {
        setFeedback({
          kind: 'ok',
          text: `${copy.common.saved}：${customTitle || copy.media.kindSeries}`,
        });
      }
    })();
  };

  // 批量把未展出原图变为单图作品
  const handleBatchExhibitSingles = (): void => {
    if (readOnly || checkedUnexhibitedAssets.length === 0) {
      return;
    }
    setFeedback(null);
    void (async () => {
      let createdCount = 0;
      let lastWorkId: string | null = null;
      for (const asset of checkedUnexhibitedAssets) {
        const res = await client.createWork({ kind: 'single', assetId: asset.id });
        if (res.ok) {
          createdCount += 1;
          lastWorkId = res.value.id;
        }
      }
      setCheckedKeys([]);
      if (lastWorkId !== null) {
        setSelectedItemKey(`work:${lastWorkId}`);
      }
      refreshData();
      props.onImported();
      setFeedback({
        kind: 'ok',
        text: copy.importFlow.createdSinglesSummary.replace('{count}', String(createdCount)),
      });
    })();
  };

  // 批量切换公开 / 暂不公开
  const handleBatchVisibility = (withdrawn: boolean): void => {
    if (readOnly || checkedAllWorks.length === 0) {
      return;
    }
    void (async () => {
      let changed = 0;
      for (const work of checkedAllWorks) {
        const res = await client.saveWork(work.id, { withdrawn });
        if (res.ok) {
          changed += 1;
        }
      }
      for (const work of checkedAllWorks) {
        ensureWorkCached(work.id);
      }
      refreshData();
      props.onImported();
      setFeedback({
        kind: 'ok',
        text: `${copy.common.saved}（${changed}）`,
      });
    })();
  };

  // 打开加入合集弹窗
  const openCollectionPicker = (
    target:
      | { readonly kind: 'batch' }
      | { readonly kind: 'single-work'; readonly workId: string }
      | { readonly kind: 'single-asset'; readonly assetId: string },
  ): void => {
    if (readOnly) {
      return;
    }
    setPickedCollectionId(collections[0]?.id ?? '');
    setCollectionModalTarget(target);
  };

  const handleConfirmAddCollection = (): void => {
    if (readOnly || collectionModalTarget === null || pickedCollectionId === '' || collectionBusy) {
      return;
    }
    setCollectionBusy(true);
    void (async () => {
      let okAll = true;
      let errText = '';
      if (collectionModalTarget.kind === 'single-work') {
        const res = await client.assignTopic({
          collectionId: pickedCollectionId,
          mode: 'works',
          ids: [collectionModalTarget.workId],
        });
        if (!res.ok) {
          okAll = false;
          errText = explainStudioFailure(res);
        }
      } else if (collectionModalTarget.kind === 'single-asset') {
        const res = await client.assignTopic({
          collectionId: pickedCollectionId,
          mode: 'single',
          ids: [collectionModalTarget.assetId],
        });
        if (!res.ok) {
          okAll = false;
          errText = explainStudioFailure(res);
        }
      } else {
        const workIds = checkedAllWorks.map((w) => w.id);
        const assetIds = checkedUnexhibitedAssets.map((a) => a.id);
        if (workIds.length > 0) {
          const r1 = await client.assignTopic({
            collectionId: pickedCollectionId,
            mode: 'works',
            ids: workIds,
          });
          if (!r1.ok) {
            okAll = false;
            errText = explainStudioFailure(r1);
          }
        }
        if (assetIds.length > 0) {
          const r2 = await client.assignTopic({
            collectionId: pickedCollectionId,
            mode: 'single',
            ids: assetIds,
          });
          if (!r2.ok) {
            okAll = false;
            errText = explainStudioFailure(r2);
          }
        }
      }
      setCollectionBusy(false);
      if (!okAll) {
        setFeedback({ kind: 'error', text: errText });
        return;
      }
      setCollectionModalTarget(null);
      setCheckedKeys([]);
      refreshData();
      props.onImported();
      setFeedback({ kind: 'ok', text: copy.common.saved });
    })();
  };

  const handleConfirmDeleteWork = (): void => {
    if (readOnly || deleteConfirmWorkId === null || deleteWorkBusy) {
      return;
    }
    setDeleteWorkBusy(true);
    void client.deleteWork(deleteConfirmWorkId).then((res) => {
      setDeleteWorkBusy(false);
      if (!res.ok) {
        setFeedback({ kind: 'error', text: explainStudioFailure(res) });
        setDeleteConfirmWorkId(null);
        return;
      }
      if (selectedItemKey === `work:${deleteConfirmWorkId}`) {
        setSelectedItemKey(null);
      }
      setDeleteConfirmWorkId(null);
      refreshData();
      props.onImported();
      setFeedback({ kind: 'ok', text: copy.common.saved });
    });
  };

  // 灯箱切换顺序基于当前列表
  const lightboxAssetList = useMemo(() => {
    const out: AssetSummaryView[] = [];
    const seen = new Set<string>();
    for (const item of filteredItems) {
      if (item.asset !== null && !seen.has(item.asset.id)) {
        seen.add(item.asset.id);
        out.push(item.asset);
      }
    }
    return out;
  }, [filteredItems]);

  const lightboxIndex =
    lightboxAssetId === null
      ? null
      : lightboxAssetList.findIndex((asset) => asset.id === lightboxAssetId);
  const currentLightboxAsset =
    lightboxIndex !== null && lightboxIndex >= 0
      ? (lightboxAssetList[lightboxIndex] ?? null)
      : null;
  const lightboxImageUrl = useSafeAssetImageUrl(currentLightboxAsset?.id ?? null, 1440);

  const stageMarker = segment === 'unexhibited' ? 'library-page' : 'works-page';

  return (
    <div
      className="psb-media-host psb-media-workbench-host"
      data-media-tab={props.activeTab}
      data-psb="media-host"
      id="view-media"
    >
      {readOnly ? (
        <div className="psb-media-readonly-banner" data-psb="media-readonly" role="status">
          {copy.common.readonlyBanner}
        </div>
      ) : null}

      <header className="psb-media-topbar">
        <div
          aria-label={copy.media.heading}
          className="psb-media-segments"
          data-psb="media-host-tabs"
          role="tablist"
        >
          <SegmentTab
            active={segment === 'all'}
            count={allUnifiedItems.length}
            dataPsb="media-tab-all"
            label={copy.media.tabAll}
            onClick={() => handleSwitchSegment('all')}
          />
          <SegmentTab
            active={segment === 'single' || segment === 'works'}
            count={singleWorks.length}
            dataPsb="media-tab-works"
            label={copy.media.tabSingle}
            onClick={() => handleSwitchSegment('single')}
          />
          <SegmentTab
            active={segment === 'series'}
            count={seriesWorks.length}
            dataPsb="media-tab-series"
            label={copy.media.tabSeries}
            onClick={() => handleSwitchSegment('series')}
          />
          <SegmentTab
            active={segment === 'unexhibited'}
            count={unexhibitedItems.length}
            dataPsb="media-tab-library"
            label={copy.media.tabUnexhibited}
            onClick={() => handleSwitchSegment('unexhibited')}
          />
        </div>

        <div className="psb-media-top-actions">
          <button
            className="psb-button psb-button--ghost psb-button--sm"
            data-psb="library-rescan-exif"
            disabled={readOnly || rescanBusy || effectiveAssets.length === 0}
            onClick={handleRescanExif}
            type="button"
          >
            {rescanBusy ? copy.media.rescanning : copy.media.rescanExif}
          </button>
          <button
            className="psb-button psb-button--secondary psb-button--sm"
            data-psb="media-new-series"
            disabled={readOnly || effectiveAssets.length === 0}
            onClick={openCreateSeriesModal}
            type="button"
          >
            <IconPlus size={14} />
            <span>{copy.media.newSeries}</span>
          </button>
          <a className="psb-button psb-button--primary psb-button--sm" href="#/import">
            <IconUpload size={14} />
            <span>{copy.media.importAction}</span>
          </a>
          <button
            aria-expanded={inspectorOpen}
            aria-label={inspectorOpen ? copy.media.collapseInspector : copy.media.expandInspector}
            className="psb-button psb-button--ghost psb-button--sm psb-media-fold-btn"
            data-psb="media-toggle-inspector"
            onClick={() => setInspectorOpen((open) => !open)}
            title={inspectorOpen ? copy.media.collapseInspector : copy.media.expandInspector}
            type="button"
          >
            <IconPanelRight size={16} />
          </button>
        </div>
      </header>

      {feedback !== null ? (
        <div
          className={
            feedback.kind === 'error' ? 'psb-media-feedback is-error' : 'psb-media-feedback'
          }
          role={feedback.kind === 'error' ? 'alert' : 'status'}
        >
          <span>{feedback.text}</span>
          <button
            aria-label={copy.common.close}
            className="psb-media-feedback-close"
            onClick={() => setFeedback(null)}
            type="button"
          >
            ×
          </button>
        </div>
      ) : null}

      <div className="psb-media-filterbar">
        <div className="psb-media-search-wrap">
          <IconSearch size={14} />
          <input
            aria-label={copy.media.searchPlaceholder}
            className="psb-input"
            data-psb="media-search"
            onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)}
            placeholder={copy.media.searchPlaceholder}
            value={query}
          />
          {query.length > 0 ? (
            <button
              aria-label={copy.common.searchClear}
              className="psb-media-search-clear"
              onClick={() => setQuery('')}
              type="button"
            >
              ×
            </button>
          ) : null}
        </div>

        <div className="psb-media-filter-pills" role="group">
          {(
            [
              { key: 'all', label: copy.media.aspectAll },
              { key: 'landscape', label: copy.media.aspectLandscape },
              { key: 'portrait', label: copy.media.aspectPortrait },
              { key: 'square', label: copy.media.aspectSquare },
            ] as const
          ).map((chip) => (
            <button
              aria-pressed={aspectFilter === chip.key}
              className="psb-media-chip"
              data-active={aspectFilter === chip.key ? 'true' : 'false'}
              key={chip.key}
              onClick={() => setAspectFilter(chip.key)}
              type="button"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {segment !== 'unexhibited' ? (
          <div className="psb-media-filter-pills" role="group">
            {(
              [
                { key: 'all', label: copy.media.statusAll },
                { key: 'visible', label: copy.media.statusVisible },
                { key: 'hidden', label: copy.media.statusHidden },
              ] as const
            ).map((chip) => (
              <button
                aria-pressed={visibilityFilter === chip.key}
                className="psb-media-chip"
                data-active={visibilityFilter === chip.key ? 'true' : 'false'}
                key={chip.key}
                onClick={() => setVisibilityFilter(chip.key)}
                type="button"
              >
                {chip.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="psb-media-filter-right">
          <span className="psb-media-result-count">共 {filteredItems.length} 件</span>
          <button
            className="psb-media-chip"
            disabled={filteredItems.length === 0}
            onClick={() => {
              const visibleKeys = filteredItems.map((item) => item.key);
              const allChecked = visibleKeys.every((key) => checkedSet.has(key));
              setCheckedKeys(allChecked ? [] : visibleKeys);
            }}
            type="button"
          >
            {copy.media.selectAll}
          </button>
          <div className="psb-media-view-toggle" data-psb="works-view-toggle" role="group">
            <button
              aria-label={copy.media.viewGrid}
              aria-pressed={viewMode === 'grid'}
              className="psb-media-view-btn"
              data-active={viewMode === 'grid' ? 'true' : 'false'}
              onClick={() => setViewMode('grid')}
              title={copy.media.viewGrid}
              type="button"
            >
              <IconGrid size={14} />
            </button>
            <button
              aria-label={copy.media.viewList}
              aria-pressed={viewMode === 'list'}
              className="psb-media-view-btn"
              data-active={viewMode === 'list' ? 'true' : 'false'}
              onClick={() => setViewMode('list')}
              title={copy.media.viewList}
              type="button"
            >
              <IconList size={14} />
            </button>
          </div>
        </div>
      </div>

      <div
        className="psb-media-workbench"
        data-inspector-open={inspectorOpen ? 'true' : 'false'}
        data-psb={stageMarker}
      >
        <div className="psb-media-browser">
          {allUnifiedItems.length === 0 ? (
            <EmptyState
              description={copy.media.emptyDesc}
              title={copy.media.emptyTitle}
              action={
                <a className="psb-button psb-button--primary psb-button--sm" href="#/import">
                  <IconUpload size={14} />
                  <span>{copy.media.importAction}</span>
                </a>
              }
            />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              compact
              description={copy.media.emptyFilteredDesc}
              title={copy.media.emptyFilteredTitle}
              action={
                <button
                  className="psb-button psb-button--secondary psb-button--sm"
                  onClick={() => {
                    handleSwitchSegment('all');
                    setQuery('');
                    setAspectFilter('all');
                    setVisibilityFilter('all');
                  }}
                  type="button"
                >
                  {copy.media.clearFilters}
                </button>
              }
            />
          ) : viewMode === 'grid' ? (
            <ul className="psb-media-grid" data-psb="media-grid">
              {filteredItems.map((item) => {
                const isSelected = effectiveSelectedKey === item.key;
                const isChecked = checkedSet.has(item.key);
                const cachedWork = item.kind === 'work' ? workCache[item.work.id] : undefined;
                return (
                  <MediaGridCard
                    active={isSelected}
                    checked={isChecked}
                    hiddenWork={cachedWork?.withdrawn === true}
                    item={item}
                    key={item.key}
                    onDoubleClick={
                      item.kind === 'work' ? () => props.onOpenWork(item.work.id) : undefined
                    }
                    onSelect={() => handleSelectItem(item)}
                    onToggleCheck={() => toggleCheck(item.key)}
                    onZoom={
                      item.asset !== null
                        ? () => setLightboxAssetId(item.asset?.id ?? null)
                        : undefined
                    }
                  />
                );
              })}
            </ul>
          ) : (
            <ul className="psb-media-list" data-psb="media-list">
              {filteredItems.map((item) => {
                const isSelected = effectiveSelectedKey === item.key;
                const isChecked = checkedSet.has(item.key);
                const cachedWork = item.kind === 'work' ? workCache[item.work.id] : undefined;
                return (
                  <MediaListRow
                    active={isSelected}
                    checked={isChecked}
                    hiddenWork={cachedWork?.withdrawn === true}
                    item={item}
                    key={item.key}
                    onOpenDetail={
                      item.kind === 'work' ? () => props.onOpenWork(item.work.id) : undefined
                    }
                    onSelect={() => handleSelectItem(item)}
                    onToggleCheck={() => toggleCheck(item.key)}
                    onZoom={
                      item.asset !== null
                        ? () => setLightboxAssetId(item.asset?.id ?? null)
                        : undefined
                    }
                  />
                );
              })}
            </ul>
          )}
        </div>

        {inspectorOpen ? (
          <aside
            aria-label="详情与快速编辑"
            className="psb-media-inspector"
            data-psb="media-inspector"
            id="media-detail-pane"
          >
            <MediaInspectorPane
              assetById={assetById}
              cachedWork={
                selectedItem?.kind === 'work' ? workCache[selectedItem.work.id] : undefined
              }
              client={client}
              collections={collections}
              hasDesktopBridge={hasDesktopBridge}
              item={selectedItem}
              onClose={() => setInspectorOpen(false)}
              onDeleteSingle={(workId) => setDeleteConfirmWorkId(workId)}
              onOpenCollectionPicker={openCollectionPicker}
              onOpenWork={props.onOpenWork}
              onRefresh={() => {
                if (selectedItem?.kind === 'work') {
                  ensureWorkCached(selectedItem.work.id);
                }
                refreshData();
                props.onImported();
              }}
              onSelectAssetId={(assetId) => {
                setLightboxAssetId(assetId);
              }}
              onShowFeedback={(next) => setFeedback(next)}
              readOnly={readOnly}
              sourceLocale={sourceLocale}
            />
          </aside>
        ) : null}
      </div>

      {checkedKeys.length > 0 ? (
        <div
          aria-label="批量操作栏"
          className="psb-batch-dock"
          data-psb="batch-dock"
          id="batch-dock"
        >
          <span className="psb-batch-dock-count">
            {copy.media.batchSelected.replace('{count}', String(checkedKeys.length))}
          </span>
          <div className="psb-batch-dock-actions">
            <button
              className="psb-button psb-button--primary psb-button--sm"
              data-psb="batch-make-series"
              disabled={readOnly || checkedKeys.length === 0}
              onClick={openCreateSeriesModal}
              type="button"
            >
              {copy.media.batchMakeSeries}
            </button>
            {checkedUnexhibitedAssets.length > 0 ? (
              <button
                className="psb-button psb-button--secondary psb-button--sm"
                data-psb="batch-exhibit-singles"
                disabled={readOnly}
                onClick={handleBatchExhibitSingles}
                type="button"
              >
                {copy.media.batchExhibitSingles}
              </button>
            ) : null}
            <button
              className="psb-button psb-button--secondary psb-button--sm"
              data-psb="batch-add-collection"
              disabled={readOnly || collections.length === 0}
              onClick={() => openCollectionPicker({ kind: 'batch' })}
              type="button"
            >
              {copy.media.batchAddToCollection}
            </button>
            {checkedAllWorks.length > 0 ? (
              <>
                <button
                  className="psb-button psb-button--ghost psb-button--sm"
                  disabled={readOnly}
                  onClick={() => handleBatchVisibility(false)}
                  type="button"
                >
                  {copy.media.batchShowWorks}
                </button>
                <button
                  className="psb-button psb-button--ghost psb-button--sm"
                  disabled={readOnly}
                  onClick={() => handleBatchVisibility(true)}
                  type="button"
                >
                  {copy.media.batchHideWorks}
                </button>
              </>
            ) : null}
            <button
              className="psb-button psb-button--ghost psb-button--sm"
              onClick={() => setCheckedKeys([])}
              type="button"
            >
              {copy.media.clearSelection}
            </button>
          </div>
        </div>
      ) : null}

      <SideDialog
        closeLabel={copy.common.close}
        onClose={() => {
          if (!createSeriesBusy) {
            setCreateSeriesOpen(false);
          }
        }}
        open={createSeriesOpen}
        title={copy.media.createSeriesTitle}
        footer={
          <div className="psb-media-dialog-footer">
            <button
              className="psb-button psb-button--ghost psb-button--sm"
              disabled={createSeriesBusy}
              onClick={() => setCreateSeriesOpen(false)}
              type="button"
            >
              {copy.common.cancel}
            </button>
            <button
              className="psb-button psb-button--primary psb-button--sm"
              data-psb="create-series-confirm"
              disabled={readOnly || createSeriesBusy || resolvedCreateSeriesAssets.length === 0}
              onClick={handleSubmitCreateSeries}
              type="button"
            >
              {createSeriesBusy ? copy.common.saving : copy.media.createSeriesSubmit}
            </button>
          </div>
        }
      >
        <div className="psb-create-series-modal">
          <FieldGroup htmlFor="psb-create-series-title" label={copy.media.createSeriesNameLabel}>
            <input
              className="psb-input"
              data-psb="create-series-name-input"
              id="psb-create-series-title"
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setSeriesTitleDraft(event.target.value)
              }
              placeholder={copy.media.createSeriesNamePlaceholder}
              value={seriesTitleDraft}
            />
          </FieldGroup>

          {checkedItems.length === 0 ? (
            <div className="psb-create-series-picker">
              <p className="psb-create-series-hint">{copy.media.createSeriesNeedPhoto}</p>
              <div className="psb-create-series-thumb-grid">
                {effectiveAssets.map((asset) => {
                  const picked = manualAssetPick.includes(asset.id);
                  return (
                    <SeriesPickerThumb
                      asset={asset}
                      key={asset.id}
                      onToggle={() =>
                        setManualAssetPick((prev) =>
                          prev.includes(asset.id)
                            ? prev.filter((id) => id !== asset.id)
                            : [...prev, asset.id],
                        )
                      }
                      picked={picked}
                    />
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="psb-create-series-preview">
              <p className="psb-create-series-hint">
                {copy.media.createSeriesPreviewHeading.replace(
                  '{count}',
                  String(resolvedCreateSeriesAssets.length),
                )}
              </p>
              <div className="psb-create-series-strip">
                {resolvedCreateSeriesAssets.slice(0, 8).map((assetId) => (
                  <SeriesMiniThumb assetId={assetId} key={assetId} />
                ))}
              </div>
            </div>
          )}

          {checkedSingleWorks.length > 0 ? (
            <div className="psb-create-series-keep-box">
              <label className="psb-create-series-checkbox">
                <input
                  checked={keepSingles}
                  data-psb="create-series-keep-singles"
                  onChange={(event) => setKeepSingles(event.target.checked)}
                  type="checkbox"
                />
                <span>{copy.media.createSeriesKeepSinglesLabel}</span>
              </label>
              <p className="psb-create-series-subhint">
                {keepSingles
                  ? copy.media.createSeriesKeepSinglesHint
                  : copy.media.createSeriesCollectionPreserveHint}
              </p>
            </div>
          ) : null}
        </div>
      </SideDialog>

      <SideDialog
        closeLabel={copy.common.close}
        onClose={() => {
          if (!collectionBusy) {
            setCollectionModalTarget(null);
          }
        }}
        open={collectionModalTarget !== null}
        title={copy.media.addCollectionModalTitle}
        footer={
          <div className="psb-media-dialog-footer">
            <button
              className="psb-button psb-button--ghost psb-button--sm"
              disabled={collectionBusy}
              onClick={() => setCollectionModalTarget(null)}
              type="button"
            >
              {copy.common.cancel}
            </button>
            <button
              className="psb-button psb-button--primary psb-button--sm"
              data-psb="media-collection-confirm"
              disabled={readOnly || collectionBusy || pickedCollectionId === ''}
              onClick={handleConfirmAddCollection}
              type="button"
            >
              {collectionBusy ? copy.common.saving : copy.media.addCollectionConfirm}
            </button>
          </div>
        }
      >
        {collections.length === 0 ? (
          <p className="psb-create-series-hint">{copy.media.addCollectionEmpty}</p>
        ) : (
          <FieldGroup htmlFor="psb-media-collection-select" label={copy.media.addCollectionChoose}>
            <select
              className="psb-media-native-select"
              data-psb="media-collection-select"
              id="psb-media-collection-select"
              onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                setPickedCollectionId(event.target.value)
              }
              value={pickedCollectionId}
            >
              {collections.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name}（{col.memberCount}）
                </option>
              ))}
            </select>
          </FieldGroup>
        )}
      </SideDialog>

      <ConfirmDialog
        cancelLabel={copy.common.cancel}
        confirmLabel={copy.media.deleteWorkConfirmYes}
        message={copy.media.deleteWorkConfirmMsg}
        onCancel={() => {
          if (!deleteWorkBusy) {
            setDeleteConfirmWorkId(null);
          }
        }}
        onConfirm={handleConfirmDeleteWork}
        open={deleteConfirmWorkId !== null}
        pending={deleteWorkBusy}
        pendingLabel={copy.common.saving}
        title={copy.media.deleteWorkConfirmTitle}
        tone="danger"
      />

      {currentLightboxAsset !== null && lightboxIndex !== null && typeof document !== 'undefined'
        ? createPortal(
            <Lightbox
              closeLabel={messages.library.lightboxClose}
              failedLabel={copy.common.untitledPhoto}
              index={lightboxIndex}
              items={lightboxAssetList.map((asset) => ({
                id: asset.id,
                title: asset.title || copy.common.untitledPhoto,
                imageUrl: asset.id === currentLightboxAsset.id ? lightboxImageUrl : null,
                caption: `${asset.width}×${asset.height}`,
              }))}
              label={messages.library.lightboxLabel}
              nextLabel={messages.library.lightboxNext}
              onClose={() => setLightboxAssetId(null)}
              onIndexChange={(nextIndex) => {
                const target = lightboxAssetList[nextIndex];
                if (target !== undefined) {
                  setLightboxAssetId(target.id);
                }
              }}
              open
              prevLabel={messages.library.lightboxPrev}
            />,
            document.body,
          )
        : null}
    </div>
  );
}

function SegmentTab(props: {
  readonly active: boolean;
  readonly count: number;
  readonly dataPsb: string;
  readonly label: string;
  readonly onClick: () => void;
}): ReactElement {
  return (
    <button
      aria-selected={props.active}
      className="psb-host-tab psb-media-segment-btn"
      data-active={props.active ? 'true' : 'false'}
      data-psb={props.dataPsb}
      onClick={props.onClick}
      role="tab"
      type="button"
    >
      <span>{props.label}</span>
      <span className="psb-media-segment-count">{props.count}</span>
    </button>
  );
}

function MediaGridCard(props: {
  readonly item: UnifiedMediaItem;
  readonly active: boolean;
  readonly checked: boolean;
  readonly hiddenWork: boolean;
  readonly onSelect: () => void;
  readonly onDoubleClick?: (() => void) | undefined;
  readonly onToggleCheck: () => void;
  readonly onZoom?: (() => void) | undefined;
}): ReactElement {
  const { item } = props;
  const copy = u3Copy();
  const thumbUrl = useSafeAssetImageUrl(item.asset?.id ?? null, 480);

  const kindText =
    item.kind === 'asset'
      ? copy.media.kindUnexhibited
      : item.work.kind === 'series'
        ? item.seriesCount !== null
          ? copy.media.kindSeriesCount.replace('{count}', String(item.seriesCount))
          : copy.media.kindSeries
        : copy.media.kindSingle;

  const secondaryDetail =
    item.asset?.exif?.camera ??
    (item.asset !== null ? `${item.asset.width}×${item.asset.height}` : '');

  return (
    <li
      className="psb-media-card"
      data-active={props.active ? 'true' : 'false'}
      data-checked={props.checked ? 'true' : 'false'}
      data-psb={item.kind === 'work' ? 'works-card' : 'asset-card'}
    >
      <div className="psb-media-card-thumb-wrap" onDoubleClick={props.onDoubleClick}>
        <button
          aria-label={item.title}
          className="psb-media-card-hit"
          onClick={props.onSelect}
          type="button"
        >
          {thumbUrl === null ? (
            <span aria-hidden="true" className="psb-media-card-placeholder">
              <IconCamera size={22} />
            </span>
          ) : (
            <img alt={item.title} loading="lazy" src={thumbUrl} />
          )}
        </button>

        <button
          aria-label={`${copy.media.selectItemLabel} ${item.title}`}
          aria-pressed={props.checked}
          className="psb-media-card-check"
          data-checked={props.checked ? 'true' : 'false'}
          onClick={(event) => {
            event.stopPropagation();
            props.onToggleCheck();
          }}
          type="button"
        >
          {props.checked ? <IconCheck size={12} /> : null}
        </button>

        <div className="psb-media-card-overlay-top-right">
          {item.kind === 'work' && item.work.kind === 'series' ? (
            <span className="psb-media-overlay-pill">{kindText}</span>
          ) : item.kind === 'asset' ? (
            <span className="psb-media-overlay-pill">{copy.media.kindUnexhibited}</span>
          ) : null}
          {props.onZoom !== undefined ? (
            <button
              aria-label={`查看「${item.title}」大图`}
              className="psb-media-overlay-icon-btn"
              onClick={(event) => {
                event.stopPropagation();
                props.onZoom?.();
              }}
              title={copy.media.zoomPhoto}
              type="button"
            >
              <IconZoomIn size={13} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="psb-media-card-footer" onClick={props.onSelect}>
        <div className="psb-media-card-title-row">
          <span className="psb-media-card-title">{item.title}</span>
          {props.hiddenWork ? (
            <span className="psb-media-hidden-dot" title={copy.media.hiddenTag}>
              {copy.media.hiddenTag}
            </span>
          ) : null}
        </div>
        <div className="psb-media-card-sub-row">
          <span className="psb-media-card-sub">
            {[kindText, secondaryDetail].filter((s) => s.length > 0).join(' · ')}
          </span>
          {item.kind === 'work' ? (
            <a
              className="psb-media-card-edit-link"
              href={workEditorHash(item.work.id)}
              onClick={(event) => event.stopPropagation()}
            >
              精编
            </a>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function MediaListRow(props: {
  readonly item: UnifiedMediaItem;
  readonly active: boolean;
  readonly checked: boolean;
  readonly hiddenWork: boolean;
  readonly onSelect: () => void;
  readonly onOpenDetail?: (() => void) | undefined;
  readonly onToggleCheck: () => void;
  readonly onZoom?: (() => void) | undefined;
}): ReactElement {
  const { item } = props;
  const copy = u3Copy();
  const thumbUrl = useSafeAssetImageUrl(item.asset?.id ?? null, 480);
  const kindText =
    item.kind === 'asset'
      ? copy.media.kindUnexhibited
      : item.work.kind === 'series'
        ? item.seriesCount !== null
          ? copy.media.kindSeriesCount.replace('{count}', String(item.seriesCount))
          : copy.media.kindSeries
        : copy.media.kindSingle;

  return (
    <li
      className="psb-media-list-row"
      data-active={props.active ? 'true' : 'false'}
      data-checked={props.checked ? 'true' : 'false'}
    >
      <input
        aria-label={`${copy.media.selectItemLabel} ${item.title}`}
        checked={props.checked}
        onChange={props.onToggleCheck}
        type="checkbox"
      />
      <button className="psb-media-list-main" onClick={props.onSelect} type="button">
        <span className="psb-media-list-thumb">
          {thumbUrl === null ? <IconCamera size={15} /> : <img alt="" src={thumbUrl} />}
        </span>
        <span className="psb-media-list-title">{item.title}</span>
        <span className="psb-media-list-kind">{kindText}</span>
        <span className="psb-media-list-meta">
          {props.hiddenWork
            ? copy.media.hiddenTag
            : (item.asset?.exif?.camera ??
              (item.asset !== null ? `${item.asset.width}×${item.asset.height}` : ''))}
        </span>
      </button>
      <div className="psb-media-list-actions">
        {props.onZoom !== undefined ? (
          <button
            aria-label={`查看「${item.title}」大图`}
            className="psb-button psb-button--ghost psb-button--sm"
            onClick={props.onZoom}
            type="button"
          >
            <IconZoomIn size={14} />
          </button>
        ) : null}
        {props.onOpenDetail !== undefined ? (
          <button
            className="psb-button psb-button--secondary psb-button--sm"
            onClick={props.onOpenDetail}
            type="button"
          >
            精编
          </button>
        ) : null}
      </div>
    </li>
  );
}

function MediaInspectorPane(props: {
  readonly item: UnifiedMediaItem | null;
  readonly cachedWork: CachedWorkDetail | undefined;
  readonly assetById: ReadonlyMap<string, AssetSummaryView>;
  readonly collections: readonly CollectionSummaryView[];
  readonly sourceLocale: string;
  readonly client: StudioClient;
  readonly readOnly: boolean;
  readonly hasDesktopBridge: boolean;
  readonly onClose: () => void;
  readonly onRefresh: () => void;
  readonly onOpenWork: (workId: string) => void;
  readonly onOpenCollectionPicker: (
    target:
      | { readonly kind: 'single-work'; readonly workId: string }
      | { readonly kind: 'single-asset'; readonly assetId: string },
  ) => void;
  readonly onDeleteSingle: (workId: string) => void;
  readonly onSelectAssetId: (assetId: string) => void;
  readonly onShowFeedback: (feedback: { kind: 'ok' | 'error'; text: string }) => void;
}): ReactElement {
  const copy = u3Copy();
  const { item, cachedWork, sourceLocale, client, readOnly } = props;
  const primaryAsset = item?.asset ?? null;

  const baseTitle =
    item === null
      ? ''
      : item.kind === 'work'
        ? (cachedWork?.title ?? item.work.title)
        : item.asset.title;
  const baseText =
    item === null
      ? ''
      : item.kind === 'work'
        ? (cachedWork?.text[sourceLocale] ?? pickLocalizedText(cachedWork?.text, sourceLocale))
        : pickLocalizedText(item.asset.text, sourceLocale);
  const baseVisible =
    item !== null && item.kind === 'work' ? !(cachedWork?.withdrawn ?? false) : true;
  const baseLocation =
    item === null ? '' : pickLocalizedText(primaryAsset?.locationName, sourceLocale);
  const syncKey = `${item?.key ?? 'empty'}::${baseTitle}::${baseText}::${baseVisible ? '1' : '0'}::${baseLocation}`;

  const [draft, setDraft] = useState<{
    readonly syncKey: string;
    readonly title: string;
    readonly text: string;
    readonly visible: boolean;
    readonly location: string;
  }>({
    syncKey,
    title: baseTitle,
    text: baseText,
    visible: baseVisible,
    location: baseLocation,
  });
  const [saving, setSaving] = useState(false);

  const activeDraft =
    draft.syncKey === syncKey
      ? draft
      : { syncKey, title: baseTitle, text: baseText, visible: baseVisible, location: baseLocation };
  const titleDraft = activeDraft.title;
  const textDraft = activeDraft.text;
  const visibleOnSite = activeDraft.visible;
  const locationDraft = activeDraft.location;

  const setTitleDraft = (title: string): void => {
    setDraft({ ...activeDraft, title });
  };
  const setTextDraft = (text: string): void => {
    setDraft({ ...activeDraft, text });
  };
  const setVisibleOnSite = (visible: boolean): void => {
    setDraft({ ...activeDraft, visible });
  };
  const setLocationDraft = (location: string): void => {
    setDraft({ ...activeDraft, location });
  };

  const previewUrl = useSafeAssetImageUrl(primaryAsset?.id ?? null, 960);

  if (item === null) {
    return (
      <div className="psb-media-inspector-empty">
        <IconCamera size={26} />
        <h3>{copy.media.inspectorEmptyTitle}</h3>
        <p>{copy.media.inspectorEmptyDesc}</p>
      </div>
    );
  }

  const belongingCollections =
    item.kind === 'work'
      ? props.collections.filter((col) => col.workIds.includes(item.work.id))
      : [];

  const handleSave = (): void => {
    if (readOnly || saving) {
      return;
    }
    setSaving(true);
    void (async () => {
      if (item.kind === 'work') {
        const nextText = { ...(cachedWork?.text ?? {}), [sourceLocale]: textDraft };
        const res = await client.saveWork(item.work.id, {
          title: titleDraft.trim(),
          text: nextText,
          withdrawn: !visibleOnSite,
        });
        if (!res.ok) {
          setSaving(false);
          props.onShowFeedback({ kind: 'error', text: explainStudioFailure(res) });
          return;
        }
        // 单图且改了拍摄地点名时，一并保存到对应素材
        if (item.work.kind === 'single' && primaryAsset !== null) {
          const prevLoc = pickLocalizedText(primaryAsset.locationName, sourceLocale);
          if (locationDraft.trim() !== prevLoc.trim()) {
            const locRes = await client.saveAsset(primaryAsset.id, {
              locationName:
                locationDraft.trim().length > 0
                  ? { ...(primaryAsset.locationName ?? {}), [sourceLocale]: locationDraft.trim() }
                  : null,
            });
            if (!locRes.ok) {
              setSaving(false);
              props.onShowFeedback({ kind: 'error', text: explainStudioFailure(locRes) });
              return;
            }
          }
        }
      } else {
        const res = await client.saveAsset(item.asset.id, {
          title: titleDraft.trim(),
          text: { ...(item.asset.text ?? {}), [sourceLocale]: textDraft },
          locationName:
            locationDraft.trim().length > 0
              ? { ...(item.asset.locationName ?? {}), [sourceLocale]: locationDraft.trim() }
              : null,
        });
        if (!res.ok) {
          setSaving(false);
          props.onShowFeedback({ kind: 'error', text: explainStudioFailure(res) });
          return;
        }
      }
      setSaving(false);
      props.onShowFeedback({ kind: 'ok', text: copy.common.saved });
      props.onRefresh();
    })();
  };

  const handleExhibitSingle = (): void => {
    if (readOnly || saving || item.kind !== 'asset') {
      return;
    }
    setSaving(true);
    void client.createWork({ kind: 'single', assetId: item.asset.id }).then((res) => {
      setSaving(false);
      if (!res.ok) {
        props.onShowFeedback({ kind: 'error', text: explainStudioFailure(res) });
        return;
      }
      props.onShowFeedback({ kind: 'ok', text: copy.common.saved });
      props.onRefresh();
    });
  };

  const graphemeCount = countGraphemes(titleDraft);
  const exifRows = buildExifRows(primaryAsset?.exif, copy.media.techNoExif);

  return (
    <div className="psb-media-inspector-inner">
      <div className="psb-media-inspector-head">
        <div className="psb-media-inspector-head-title">
          <h3>{item.title}</h3>
          <span className="psb-media-inspector-kind">
            {item.kind === 'asset'
              ? copy.media.kindUnexhibited
              : item.work.kind === 'series'
                ? item.seriesCount !== null
                  ? copy.media.kindSeriesCount.replace('{count}', String(item.seriesCount))
                  : copy.media.kindSeries
                : copy.media.kindSingle}
          </span>
        </div>
        <button
          aria-label={copy.media.collapseInspector}
          className="psb-button psb-button--ghost psb-button--sm psb-media-fold-btn"
          onClick={props.onClose}
          type="button"
        >
          ×
        </button>
      </div>

      <div className="psb-media-inspector-preview">
        {previewUrl === null ? (
          <span aria-hidden="true" className="psb-media-card-placeholder">
            <IconCamera size={28} />
          </span>
        ) : (
          <img alt={item.title} src={previewUrl} />
        )}
        <div className="psb-media-preview-corner">
          {primaryAsset !== null ? (
            <button
              aria-label={`查看「${item.title}」大图`}
              className="psb-media-overlay-pill-btn"
              onClick={() => props.onSelectAssetId(primaryAsset.id)}
              type="button"
            >
              <IconZoomIn size={13} />
              <span>{copy.media.zoomPhoto}</span>
            </button>
          ) : null}
          {props.hasDesktopBridge && primaryAsset !== null ? (
            <button
              className="psb-media-overlay-pill-btn"
              onClick={() => {
                void window.psbDesktop?.revealInFolder(primaryAsset.path).catch(() => undefined);
              }}
              type="button"
            >
              <IconFolder size={13} />
              <span>{copy.overview.revealFolder}</span>
            </button>
          ) : null}
        </div>
      </div>

      {item.kind === 'work' ? (
        <button
          className="psb-button psb-button--secondary psb-button--sm"
          data-psb="media-open-full-editor"
          onClick={() => props.onOpenWork(item.work.id)}
          type="button"
        >
          <span>
            {item.work.kind === 'series'
              ? copy.media.openSeriesEditor
              : copy.media.openDetailEditor}
          </span>
          <span>→</span>
        </button>
      ) : (
        <div className="psb-media-inspector-cta-pair">
          <button
            className="psb-button psb-button--primary psb-button--sm"
            data-psb="media-exhibit-single"
            disabled={readOnly || saving}
            onClick={handleExhibitSingle}
            type="button"
          >
            {saving ? copy.media.exhibitingSingle : copy.media.exhibitSingleBtn}
          </button>
          <button
            className="psb-button psb-button--secondary psb-button--sm"
            disabled={readOnly || props.collections.length === 0}
            onClick={() =>
              props.onOpenCollectionPicker({ kind: 'single-asset', assetId: item.asset.id })
            }
            type="button"
          >
            {copy.media.addToCollectionBtn}
          </button>
        </div>
      )}

      <div className="psb-media-inspector-form">
        <FieldGroup
          {...(item.kind === 'work'
            ? { hint: copy.media.titleCount.replace('{count}', String(graphemeCount)) }
            : {})}
          htmlFor="psb-inspector-title-input"
          label={copy.media.titleLabel}
        >
          <input
            className="psb-input"
            disabled={readOnly || saving}
            id="psb-inspector-title-input"
            onChange={(event: ChangeEvent<HTMLInputElement>) => setTitleDraft(event.target.value)}
            value={titleDraft}
          />
        </FieldGroup>

        {item.kind === 'work' ? (
          <div className="psb-media-visibility-row">
            <div className="psb-media-visibility-copy">
              <span className="psb-media-visibility-label">{copy.media.visibleSwitchLabel}</span>
              <span className="psb-media-visibility-hint">
                {visibleOnSite ? copy.media.visibleOnHint : copy.media.visibleOffHint}
              </span>
            </div>
            <Switch
              aria-label={copy.media.visibleSwitchLabel}
              checked={visibleOnSite}
              disabled={readOnly || saving}
              onCheckedChange={setVisibleOnSite}
            />
          </div>
        ) : null}

        <FieldGroup
          htmlFor="psb-inspector-story-input"
          label={item.kind === 'work' ? copy.media.storyLabel : copy.media.assetDescLabel}
        >
          <textarea
            className="psb-input"
            disabled={readOnly || saving}
            id="psb-inspector-story-input"
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setTextDraft(event.target.value)}
            placeholder={
              item.kind === 'work' ? copy.media.storyPlaceholder : copy.media.assetDescPlaceholder
            }
            rows={3}
            value={textDraft}
          />
        </FieldGroup>

        {item.kind === 'asset' || (item.kind === 'work' && item.work.kind === 'single') ? (
          <FieldGroup htmlFor="psb-inspector-location-input" label={copy.media.locationLabel}>
            <input
              className="psb-input"
              disabled={readOnly || saving}
              id="psb-inspector-location-input"
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setLocationDraft(event.target.value)
              }
              placeholder={copy.media.locationPlaceholder}
              value={locationDraft}
            />
          </FieldGroup>
        ) : null}

        <div className="psb-media-inspector-save-row">
          <button
            className="psb-button psb-button--primary psb-button--sm"
            data-psb="media-inspector-save"
            disabled={readOnly || saving}
            onClick={handleSave}
            type="button"
          >
            {saving ? copy.common.saving : copy.common.save}
          </button>
          {item.kind === 'work' && item.work.kind === 'single' ? (
            <button
              className="psb-button psb-button--ghost psb-button--sm"
              disabled={readOnly || saving}
              onClick={() => props.onDeleteSingle(item.work.id)}
              type="button"
            >
              <IconTrash size={14} />
              <span>{copy.media.deleteWorkBtn}</span>
            </button>
          ) : null}
        </div>
      </div>

      {item.kind === 'work' ? (
        <div className="psb-media-inspector-section">
          <div className="psb-media-inspector-subhead">
            <span>{copy.media.collectionsLabel}</span>
            <button
              className="psb-media-inline-link"
              disabled={readOnly || props.collections.length === 0}
              onClick={() =>
                props.onOpenCollectionPicker({ kind: 'single-work', workId: item.work.id })
              }
              type="button"
            >
              + {copy.media.addToCollectionBtn}
            </button>
          </div>
          {belongingCollections.length === 0 ? (
            <p className="psb-media-inspector-muted">{copy.media.collectionsNone}</p>
          ) : (
            <ul className="psb-media-collection-tags">
              {belongingCollections.map((col) => (
                <li className="psb-media-collection-tag" key={col.id}>
                  <a href="#/collections">{col.name}</a>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {item.kind === 'work' && item.work.kind === 'series' ? (
        <div className="psb-media-inspector-section">
          <div className="psb-media-inspector-subhead">
            <span>
              {copy.media.seriesMembersHeading.replace(
                '{count}',
                String(item.seriesCount ?? item.memberAssetIds.length),
              )}
            </span>
          </div>
          <div className="psb-create-series-strip">
            {item.memberAssetIds.slice(0, 6).map((assetId) => (
              <SeriesMiniThumb assetId={assetId} key={assetId} />
            ))}
          </div>
          <button
            className="psb-media-inline-link"
            onClick={() => props.onOpenWork(item.work.id)}
            type="button"
          >
            {copy.media.seriesMembersViewAll}
          </button>
        </div>
      ) : null}

      <details className="psb-tech-details" data-psb="media-tech-details">
        <summary>{copy.media.techSummaryLabel}</summary>
        {primaryAsset === null ? (
          <p className="psb-media-inspector-muted">{copy.media.techNoExif}</p>
        ) : (
          <InspectorTechTable asset={primaryAsset} exifRows={exifRows} />
        )}
      </details>
    </div>
  );
}

function exifFieldLabel(key: string, fallback: string): string {
  const isEn = uiLanguage() === 'en';
  const map: Readonly<Record<string, string>> = isEn
    ? {
        capturedAt: fallback,
        focalLength: 'Focal length',
        aperture: 'Aperture',
        shutter: 'Shutter',
        iso: 'ISO',
        camera: 'Camera',
        lens: 'Lens',
      }
    : {
        capturedAt: fallback,
        focalLength: '焦距',
        aperture: '光圈',
        shutter: '快门',
        iso: '感光度 ISO',
        camera: '相机',
        lens: '镜头',
      };
  return map[key] ?? key;
}

function InspectorTechTable(props: {
  readonly asset: AssetSummaryView;
  readonly exifRows: readonly { readonly key: string; readonly value: string }[];
}): ReactElement {
  const copy = u3Copy();
  const exif: ExifSummaryView | null | undefined = props.asset.exif;
  return (
    <dl className="psb-media-tech-dl">
      <div>
        <dt>{copy.media.techDims}</dt>
        <dd>
          {props.asset.width} × {props.asset.height}
        </dd>
      </div>
      {exif?.camera ? (
        <div>
          <dt>{copy.media.techCamera}</dt>
          <dd>{[exif.camera, exif.lens].filter(Boolean).join(' · ')}</dd>
        </div>
      ) : null}
      {props.exifRows.length === 0 ? (
        <div>
          <dt>{copy.media.techSettings}</dt>
          <dd>{copy.media.techNoExif}</dd>
        </div>
      ) : (
        props.exifRows
          .filter((row) => row.key !== 'camera' && row.key !== 'lens')
          .map((row) => (
            <div key={row.key}>
              <dt>{exifFieldLabel(row.key, copy.media.techDate)}</dt>
              <dd>{row.value}</dd>
            </div>
          ))
      )}
    </dl>
  );
}

function SeriesMiniThumb(props: { readonly assetId: string }): ReactElement {
  const url = useSafeAssetImageUrl(props.assetId, 480);
  return (
    <span className="psb-create-series-mini">
      {url === null ? <IconCamera size={14} /> : <img alt="" src={url} />}
    </span>
  );
}

function SeriesPickerThumb(props: {
  readonly asset: AssetSummaryView;
  readonly picked: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  const url = useSafeAssetImageUrl(props.asset.id, 480);
  return (
    <button
      aria-pressed={props.picked}
      className="psb-create-series-pick-card"
      data-picked={props.picked ? 'true' : 'false'}
      onClick={props.onToggle}
      type="button"
    >
      <span className="psb-create-series-pick-thumb">
        {url === null ? <IconCamera size={16} /> : <img alt={props.asset.title} src={url} />}
      </span>
      <span className="psb-create-series-pick-title">{props.asset.title || '未命名'}</span>
    </button>
  );
}
