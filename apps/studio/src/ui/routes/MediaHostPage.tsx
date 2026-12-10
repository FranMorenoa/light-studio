/**
 * 照片与作品主页面（1:1 对齐原型 `#view-media` + 单行 `.sub-toolbar`）：
 * - 顶层 `.media-browse-pane[data-psb="media-page"]`；
 * - 单行 `.sub-toolbar`：左「作品 / 素材库」分段切换 + 仅 2 个 `<select>` 下拉筛选 + 搜索框，
 *   右主按钮（素材库下「导入照片 / 多选建组照」，作品下「+ 新建组照」）；
 * - 素材库视图：5 列底片印样 `.library-grid` + `.media-card`（悬停复选批量建组照、原生 `.lightbox-dialog` 大图/切换/EXIF/建单作）；
 * - 作品视图：2 列横向策展 `.works-list` + `.work-card`（左缩略图右标题/副标题/类型计数/被页面引用标记/快捷打开编辑）；
 * - 保留真实 `useSafeAssetImageUrl`、补扫 EXIF、合集指派、删除保护与只读 `.lock` 保护；严禁渲染 GPS 经纬度。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent, MouseEvent, ReactElement } from 'react';
import { createPortal } from 'react-dom';

import { interpolate, messages, uiLanguage } from '../app/messages.js';
import type { StudioLang } from '../app/messages.js';
import type { MediaTab } from '../app/router.js';
import { routeToHash, workEditorHash } from '../app/router.js';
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
import {
  buildExifRows,
  fileNameOf,
  isUsed,
  pickLocalizedText,
} from '../features/library/library-filter.js';
import type { ExifDisplayFieldKey } from '../features/library/library-filter.js';
import { u3Copy } from '../features/library/u3-copy.js';
import {
  IconCamera,
  IconCheck,
  IconChevronRight,
  IconFolder,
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

type UsageFilter = 'all' | 'used' | 'unused';
type KindFilter = 'all' | 'single' | 'series';

interface MediaHostText {
  readonly worksTab: string;
  readonly libraryTab: string;
  readonly usageFilterLabel: string;
  readonly usageAll: string;
  readonly usageUsed: string;
  readonly usageUnused: string;
  readonly kindFilterLabel: string;
  readonly kindAll: string;
  readonly kindSingle: string;
  readonly kindSeries: string;
  readonly searchPlaceholder: string;
  readonly batchCreateSeries: string;
  readonly batchExit: string;
  readonly batchSelected: string;
  readonly batchSingles: string;
  readonly newSeriesCta: string;
  readonly usedInPages: string;
  readonly notInPages: string;
  readonly hiddenTag: string;
  readonly openEdit: string;
  readonly addToCollection: string;
  readonly removeWork: string;
  readonly deleteProtectedHint: string;
  readonly deleteBlockedPrefix: string;
  readonly tagSingle: string;
  readonly tagSeries: string;
  readonly tagUnused: string;
  readonly videoBadge: string;
  readonly selectPhoto: string;
  readonly unselectPhoto: string;
  readonly createSingle: string;
  readonly creatingSingle: string;
  readonly editSingle: string;
  readonly lightboxAria: string;
  readonly lightboxPrev: string;
  readonly lightboxNext: string;
  readonly rawDeleteNote: string;
  readonly noMatchTitle: string;
  readonly noMatchDesc: string;
  readonly resetFilters: string;
  readonly paramsHeading: string;
  readonly paramSourceExif: string;
  readonly paramSourceManual: string;
}

const TEXT: Readonly<Record<StudioLang, MediaHostText>> = {
  'zh-CN': {
    worksTab: '作品',
    libraryTab: '素材库',
    usageFilterLabel: '按引用状态筛选',
    usageAll: '全部状态',
    usageUsed: '已被引用',
    usageUnused: '未被引用',
    kindFilterLabel: '按类型筛选',
    kindAll: '全部类型',
    kindSingle: '单图',
    kindSeries: '组照',
    searchPlaceholder: '搜索标题或文件名…',
    batchCreateSeries: '多选建组照',
    batchExit: '退出多选',
    batchSelected: '已选 {count} 张',
    batchSingles: '批量建单作',
    newSeriesCta: '+ 新建组照',
    usedInPages: '被 {count} 个页面引用',
    notInPages: '未入页面',
    hiddenTag: '已撤下',
    openEdit: '打开编辑',
    addToCollection: '加入合集',
    removeWork: '移出作品',
    deleteProtectedHint: '该作品正被页面引用，需先解除页面引用后再移出。',
    deleteBlockedPrefix: '无法移出：作品仍被以下页面引用：',
    tagSingle: '单图',
    tagSeries: '组照 · {count}',
    tagUnused: '未入作',
    videoBadge: '▶ 视频',
    selectPhoto: '选中这张照片',
    unselectPhoto: '取消选中',
    createSingle: '建单作',
    creatingSingle: '正在建作品…',
    editSingle: '编辑单图作品',
    lightboxAria: '大图预览',
    lightboxPrev: '上一张',
    lightboxNext: '下一张',
    rawDeleteNote: '原始照片文件需在项目文件夹内管理，这里仅支持移出展出作品。',
    noMatchTitle: '没有符合条件的内容',
    noMatchDesc: '试试调整搜索词，或把两个筛选下拉框改回“全部”。',
    resetFilters: '重置筛选',
    paramsHeading: '拍摄参数',
    paramSourceExif: '相机记录',
    paramSourceManual: '手动补充',
  },
  en: {
    worksTab: 'Works',
    libraryTab: 'Library',
    usageFilterLabel: 'Filter by usage',
    usageAll: 'All status',
    usageUsed: 'Used',
    usageUnused: 'Unused',
    kindFilterLabel: 'Filter by kind',
    kindAll: 'All kinds',
    kindSingle: 'Single',
    kindSeries: 'Series',
    searchPlaceholder: 'Search title or file…',
    batchCreateSeries: 'New series',
    batchExit: 'Done selecting',
    batchSelected: '{count} selected',
    batchSingles: 'Make singles',
    newSeriesCta: '+ New series',
    usedInPages: 'Used in {count} page(s)',
    notInPages: 'Not in pages',
    hiddenTag: 'Hidden',
    openEdit: 'Edit',
    addToCollection: 'Add to collection',
    removeWork: 'Remove work',
    deleteProtectedHint: 'Referenced by pages. Remove page links before removing this work.',
    deleteBlockedPrefix: 'Cannot remove while referenced by:',
    tagSingle: 'Single',
    tagSeries: 'Series · {count}',
    tagUnused: 'Unused',
    videoBadge: '▶ Video',
    selectPhoto: 'Select photo',
    unselectPhoto: 'Unselect photo',
    createSingle: 'Make single work',
    creatingSingle: 'Creating…',
    editSingle: 'Edit single work',
    lightboxAria: 'Preview',
    lightboxPrev: 'Previous',
    lightboxNext: 'Next',
    rawDeleteNote:
      'Original files are managed in your project folder; only exhibited works can be moved out here.',
    noMatchTitle: 'Nothing matches these filters',
    noMatchDesc: 'Clear search or reset both dropdown filters.',
    resetFilters: 'Reset filters',
    paramsHeading: 'Parameters',
    paramSourceExif: 'Camera',
    paramSourceManual: 'Manual',
  },
};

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

export function MediaHostPage(props: MediaHostPageProps): ReactElement {
  const { client, focusWorkId, onFocused } = props;
  const runtime = useRuntimeContext();
  const { locked: readOnly } = useReadOnlyLock(client);
  const lang = uiLanguage();
  const copy = u3Copy();
  const text = TEXT[lang];

  const effectiveTab: 'works' | 'library' = props.activeTab === 'library' ? 'library' : 'works';

  const [usageFilter, setUsageFilter] = useState<UsageFilter>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [query, setQuery] = useState('');
  const [batchMode, setBatchMode] = useState(false);
  const [checkedAssetIds, setCheckedAssetIds] = useState<readonly string[]>([]);

  const [libraryAssetsById, setLibraryAssetsById] = useState<
    Readonly<Record<string, AssetSummaryView>>
  >({});
  const [usageByAssetId, setUsageByAssetId] = useState<Readonly<Record<string, AssetUsageView>>>(
    {},
  );
  const [seriesCounts, setSeriesCounts] = useState<Readonly<Record<string, number>>>({});
  const [collections, setCollections] = useState<readonly CollectionSummaryView[]>([]);
  const [sourceLocale, setSourceLocale] = useState('zh-CN');
  const [pageRefCounts, setPageRefCounts] = useState<Readonly<Record<string, number>>>({});
  const [workSubtitleById, setWorkSubtitleById] = useState<Readonly<Record<string, string>>>({});
  const [workWithdrawnById, setWorkWithdrawnById] = useState<Readonly<Record<string, boolean>>>({});

  const [detailAssetId, setDetailAssetId] = useState<string | null>(() => parseSelectedFromHash());
  const [detailState, setDetailState] = useState<
    | { readonly phase: 'idle' }
    | { readonly phase: 'loading'; readonly id: string }
    | { readonly phase: 'ready'; readonly id: string; readonly payload: AssetDetailPayload }
    | { readonly phase: 'failed'; readonly message: string }
  >({ phase: 'idle' });

  const [lightboxState, setLightboxState] = useState<{
    readonly assets: readonly AssetSummaryView[];
    readonly index: number;
  } | null>(null);

  const [rescanBusy, setRescanBusy] = useState(false);
  const [creatingSingle, setCreatingSingle] = useState(false);
  const [notice, setNotice] = useState<{
    readonly tone: 'ok' | 'error';
    readonly text: string;
  } | null>(null);

  const [createSeriesOpen, setCreateSeriesOpen] = useState(false);
  const [seriesTitleDraft, setSeriesTitleDraft] = useState('');
  const [seriesMemberDraft, setSeriesMemberDraft] = useState<readonly string[]>([]);
  const [keepSinglesDraft, setKeepSinglesDraft] = useState(true);
  const [createSeriesBusy, setCreateSeriesBusy] = useState(false);

  const [collectionTarget, setCollectionTarget] = useState<
    | { readonly mode: 'works'; readonly ids: readonly string[] }
    | { readonly mode: 'assets'; readonly ids: readonly string[] }
    | null
  >(null);
  const [collectionBusy, setCollectionBusy] = useState(false);

  const [deleteWorkId, setDeleteWorkId] = useState<string | null>(null);
  const [deleteBlockedPaths, setDeleteBlockedPaths] = useState<readonly string[]>([]);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);

  const refreshData = useCallback(async (): Promise<void> => {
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
    let locale = 'zh-CN';
    if (stateRes.ok) {
      nextCols = stateRes.value.collections ?? [];
      nextPages = stateRes.value.pages ?? [];
      locale = stateRes.value.project.site.sourceLocale;
      setCollections(nextCols);
      setSourceLocale(locale);
    }

    if (typeof client.getPageContent === 'function' && nextPages.length > 0) {
      const pageContents = await Promise.all(nextPages.map((p) => client.getPageContent(p.id)));
      const colMap = new Map<string, readonly string[]>(nextCols.map((c) => [c.id, c.workIds]));
      const counts: Record<string, number> = {};
      for (const res of pageContents) {
        if (!res.ok) {
          continue;
        }
        for (const workId of collectPageReferencedWorks(res.value.frontmatter, colMap)) {
          counts[workId] = (counts[workId] ?? 0) + 1;
        }
      }
      setPageRefCounts(counts);
    }

    if (typeof client.getWorkContent === 'function' && props.works.length > 0) {
      const workContents = await Promise.all(props.works.map((w) => client.getWorkContent(w.id)));
      const subs: Record<string, string> = {};
      const hidden: Record<string, boolean> = {};
      workContents.forEach((res, idx) => {
        const work = props.works[idx];
        if (!res.ok || work === undefined) {
          return;
        }
        const fm = res.value.frontmatter;
        if (fm['withdrawn'] === true) {
          hidden[work.id] = true;
        }
        const locText = pickLocalizedText(
          fm['text'] as Readonly<Record<string, string>> | undefined,
          locale,
        );
        const snippet = locText || res.value.body.trim().split('\n')[0] || '';
        if (snippet.length > 0) {
          subs[work.id] = snippet;
        }
      });
      setWorkSubtitleById(subs);
      setWorkWithdrawnById(hidden);
    }
  }, [client, props.works]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([client.library(), client.state()])
      .then(async ([libRes, stateRes]) => {
        if (cancelled) {
          return;
        }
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
        let locale = 'zh-CN';
        if (stateRes.ok) {
          nextCols = stateRes.value.collections ?? [];
          nextPages = stateRes.value.pages ?? [];
          locale = stateRes.value.project.site.sourceLocale;
          setCollections(nextCols);
          setSourceLocale(locale);
        }

        if (typeof client.getPageContent === 'function' && nextPages.length > 0) {
          const pageContents = await Promise.all(nextPages.map((p) => client.getPageContent(p.id)));
          if (cancelled) {
            return;
          }
          const colMap = new Map<string, readonly string[]>(nextCols.map((c) => [c.id, c.workIds]));
          const counts: Record<string, number> = {};
          for (const res of pageContents) {
            if (!res.ok) {
              continue;
            }
            for (const workId of collectPageReferencedWorks(res.value.frontmatter, colMap)) {
              counts[workId] = (counts[workId] ?? 0) + 1;
            }
          }
          setPageRefCounts(counts);
        }

        if (typeof client.getWorkContent === 'function' && props.works.length > 0) {
          const workContents = await Promise.all(
            props.works.map((w) => client.getWorkContent(w.id)),
          );
          if (cancelled) {
            return;
          }
          const subs: Record<string, string> = {};
          const hidden: Record<string, boolean> = {};
          workContents.forEach((res, idx) => {
            const work = props.works[idx];
            if (!res.ok || work === undefined) {
              return;
            }
            const fm = res.value.frontmatter;
            if (fm['withdrawn'] === true) {
              hidden[work.id] = true;
            }
            const locText = pickLocalizedText(
              fm['text'] as Readonly<Record<string, string>> | undefined,
              locale,
            );
            const snippet = locText || res.value.body.trim().split('\n')[0] || '';
            if (snippet.length > 0) {
              subs[work.id] = snippet;
            }
          });
          setWorkSubtitleById(subs);
          setWorkWithdrawnById(hidden);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [client, props.works]);

  useEffect(() => {
    if (focusWorkId === undefined || focusWorkId === null) {
      return;
    }
    const root = rootRef.current;
    if (root === null) {
      return;
    }
    const selector =
      focusWorkId === '' ? '[data-psb="empty-state-action"]' : `a[data-psb-id="${focusWorkId}"]`;
    const target = root.querySelector<HTMLElement>(selector);
    if (target !== null) {
      target.focus();
      onFocused?.();
    }
  }, [focusWorkId, onFocused, props.works]);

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

  const workTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const work of props.works) {
      map.set(work.id, work.title);
    }
    return map;
  }, [props.works]);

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

  const openAssetInspector = useCallback(
    (assetId: string): void => {
      setDetailAssetId(assetId);
      setDetailState({ phase: 'loading', id: assetId });
      void client.assetDetail(assetId).then((res) => {
        if (!res.ok) {
          setDetailState({ phase: 'failed', message: explainStudioFailure(res) });
          return;
        }
        setDetailState({ phase: 'ready', id: assetId, payload: res.value });
      });
    },
    [client],
  );

  useEffect(() => {
    if (
      detailAssetId === null ||
      detailState.phase !== 'idle' ||
      effectiveTab !== 'library' ||
      !assetById.has(detailAssetId)
    ) {
      return;
    }
    let cancelled = false;
    void client.assetDetail(detailAssetId).then((res) => {
      if (cancelled) {
        return;
      }
      if (!res.ok) {
        setDetailState({ phase: 'failed', message: explainStudioFailure(res) });
        return;
      }
      setDetailState({ phase: 'ready', id: detailAssetId, payload: res.value });
    });
    return () => {
      cancelled = true;
    };
  }, [assetById, client, detailAssetId, detailState.phase, effectiveTab]);

  const filteredAssets = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return effectiveAssets.filter((asset) => {
      const usage = usageByAssetId[asset.id];
      const used = usage !== undefined && isUsed(usage);
      if (usageFilter === 'used' && !used) {
        return false;
      }
      if (usageFilter === 'unused' && used) {
        return false;
      }
      if (kindFilter === 'single' && (usage === undefined || usage.singleWorkId === null)) {
        return false;
      }
      if (kindFilter === 'series' && (usage === undefined || usage.seriesWorkIds.length === 0)) {
        return false;
      }
      if (needle.length === 0) {
        return true;
      }
      const locText = pickLocalizedText(asset.locationName, sourceLocale).toLowerCase();
      return (
        asset.title.toLowerCase().includes(needle) ||
        fileNameOf(asset.path).toLowerCase().includes(needle) ||
        (asset.exif?.camera ?? '').toLowerCase().includes(needle) ||
        locText.includes(needle)
      );
    });
  }, [effectiveAssets, kindFilter, query, sourceLocale, usageByAssetId, usageFilter]);

  const filteredWorks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return props.works.filter((work) => {
      if (kindFilter !== 'all' && work.kind !== kindFilter) {
        return false;
      }
      const pageCount = pageRefCounts[work.id] ?? 0;
      const colCount = collectionsByWork.get(work.id)?.length ?? 0;
      const used = pageCount > 0 || colCount > 0;
      if (usageFilter === 'used' && !used) {
        return false;
      }
      if (usageFilter === 'unused' && used) {
        return false;
      }
      if (needle.length === 0) {
        return true;
      }
      const sub = (workSubtitleById[work.id] ?? '').toLowerCase();
      return work.title.toLowerCase().includes(needle) || sub.includes(needle);
    });
  }, [
    collectionsByWork,
    kindFilter,
    pageRefCounts,
    props.works,
    query,
    usageFilter,
    workSubtitleById,
  ]);

  const checkedSet = useMemo(() => new Set(checkedAssetIds), [checkedAssetIds]);
  const filteredAssetIdSet = useMemo(
    () => new Set(filteredAssets.map((item) => item.id)),
    [filteredAssets],
  );
  const hiddenSelectedCount = useMemo(
    () => checkedAssetIds.filter((id) => !filteredAssetIdSet.has(id)).length,
    [checkedAssetIds, filteredAssetIdSet],
  );

  const toggleAssetCheck = (assetId: string): void => {
    setCheckedAssetIds((prev) =>
      prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev, assetId],
    );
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
    if (readOnly || creatingSingle) {
      return;
    }
    setCreatingSingle(true);
    setNotice(null);
    const res = await client.createWork({ kind: 'single', assetId });
    setCreatingSingle(false);
    if (!res.ok) {
      setNotice({ tone: 'error', text: explainStudioFailure(res) });
      return;
    }
    setNotice({ tone: 'ok', text: copy.common.saved });
    await refreshData();
    props.onImported();
    if (detailAssetId === assetId) {
      openAssetInspector(assetId);
    }
  };

  const handleBatchSingles = async (): Promise<void> => {
    const targets = checkedAssetIds.filter((id) => {
      const usage = usageByAssetId[id];
      return usage === undefined || usage.singleWorkId === null;
    });
    if (readOnly || targets.length === 0 || creatingSingle) {
      return;
    }
    setCreatingSingle(true);
    setNotice(null);
    let created = 0;
    for (const assetId of targets) {
      const res = await client.createWork({ kind: 'single', assetId });
      if (res.ok) {
        created += 1;
      }
    }
    setCreatingSingle(false);
    setCheckedAssetIds([]);
    setBatchMode(false);
    setNotice({
      tone: 'ok',
      text: copy.importFlow.createdSinglesSummary.replace('{count}', String(created)),
    });
    await refreshData();
    props.onImported();
  };

  const openCreateSeriesModal = (): void => {
    if (readOnly || effectiveAssets.length === 0) {
      return;
    }
    setSeriesTitleDraft('');
    setKeepSinglesDraft(true);
    setSeriesMemberDraft(checkedAssetIds.length > 0 ? checkedAssetIds : []);
    setCreateSeriesOpen(true);
  };

  const checkedSingleWorkIds = useMemo(() => {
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
    if (!keepSinglesDraft && checkedSingleWorkIds.length > 0) {
      const replaced = new Set(checkedSingleWorkIds);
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
      for (const singleId of checkedSingleWorkIds) {
        const delRes = await client.deleteWork(singleId);
        if (!delRes.ok) {
          blocked += 1;
        }
      }
    }

    setCreateSeriesBusy(false);
    setCreateSeriesOpen(false);
    setCheckedAssetIds([]);
    setBatchMode(false);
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

  const handleConfirmCollection = async (collectionId: string): Promise<void> => {
    if (readOnly || collectionTarget === null || collectionBusy) {
      return;
    }
    setCollectionBusy(true);
    const res =
      collectionTarget.mode === 'works'
        ? await client.assignTopic({
            collectionId,
            mode: 'works',
            ids: collectionTarget.ids,
          })
        : await client.assignTopic({
            collectionId,
            mode: 'single',
            ids: collectionTarget.ids,
          });
    setCollectionBusy(false);
    if (!res.ok) {
      setNotice({ tone: 'error', text: explainStudioFailure(res) });
      return;
    }
    setCollectionTarget(null);
    setCheckedAssetIds([]);
    setBatchMode(false);
    setNotice({ tone: 'ok', text: copy.common.saved });
    await refreshData();
    props.onImported();
  };

  const handleConfirmDeleteWork = async (): Promise<void> => {
    if (readOnly || deleteWorkId === null || deleteBusy) {
      return;
    }
    setDeleteBusy(true);
    const res = await client.deleteWork(deleteWorkId);
    setDeleteBusy(false);
    if (!res.ok) {
      if (res.errorKind === 'precondition' && res.paths !== undefined && res.paths.length > 0) {
        setDeleteBlockedPaths(res.paths);
        return;
      }
      setNotice({ tone: 'error', text: explainStudioFailure(res) });
      setDeleteWorkId(null);
      setDeleteBlockedPaths([]);
      return;
    }
    setDeleteWorkId(null);
    setDeleteBlockedPaths([]);
    setNotice({ tone: 'ok', text: copy.common.saved });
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
    const nextText: Record<string, string> = {};
    if (current?.text !== undefined) {
      for (const [key, value] of Object.entries(current.text)) {
        if (typeof value === 'string') {
          nextText[key] = value;
        }
      }
    }
    if (captionText.trim().length > 0) {
      nextText[sourceLocale] = captionText.trim();
    } else {
      delete nextText[sourceLocale];
    }
    const nextLocation: Record<string, string> = {};
    if (current?.locationName !== undefined) {
      for (const [key, value] of Object.entries(current.locationName)) {
        if (typeof value === 'string') {
          nextLocation[key] = value;
        }
      }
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
    openAssetInspector(assetId);
    return true;
  };

  const hasFilters = usageFilter !== 'all' || kindFilter !== 'all' || query.trim().length > 0;
  const resetFilters = (): void => {
    setUsageFilter('all');
    setKindFilter('all');
    setQuery('');
  };

  const activeWorkPreview = (work: WorkSummaryView): void => {
    if (work.coverAssetId !== null) {
      const idx = effectiveAssets.findIndex((a) => a.id === work.coverAssetId);
      if (idx >= 0) {
        setLightboxState({ assets: effectiveAssets, index: idx });
        return;
      }
    }
    props.onOpenWork(work.id);
  };

  return (
    <div
      className="media-browse-pane"
      data-media-tab={effectiveTab}
      data-psb="media-page"
      id="view-media"
      ref={rootRef}
    >
      <div className="media-sub-toolbar sub-toolbar">
        <div className="tb-cluster">
          <div className="media-seg-tabs" data-psb="media-host-tabs" role="tablist">
            <button
              aria-selected={effectiveTab === 'works'}
              className="media-seg-btn"
              data-psb="media-tab-works"
              onClick={() => props.onTabChange('works')}
              role="tab"
              type="button"
            >
              <span>{text.worksTab}</span>
              <span className="media-seg-cnt">{props.totalWorks}</span>
            </button>
            <button
              aria-selected={effectiveTab === 'library'}
              className="media-seg-btn"
              data-psb="media-tab-library"
              onClick={() => props.onTabChange('library')}
              role="tab"
              type="button"
            >
              <span>{text.libraryTab}</span>
              <span className="media-seg-cnt">{effectiveAssets.length}</span>
            </button>
          </div>

          <select
            aria-label={text.usageFilterLabel}
            className="field-select media-filter-select"
            data-psb="media-filter-usage"
            onChange={(event: ChangeEvent<HTMLSelectElement>) =>
              setUsageFilter(event.target.value as UsageFilter)
            }
            value={usageFilter}
          >
            <option value="all">{text.usageAll}</option>
            <option value="used">{text.usageUsed}</option>
            <option value="unused">{text.usageUnused}</option>
          </select>

          <select
            aria-label={text.kindFilterLabel}
            className="field-select media-filter-select"
            data-psb="media-filter-kind"
            onChange={(event: ChangeEvent<HTMLSelectElement>) =>
              setKindFilter(event.target.value as KindFilter)
            }
            value={kindFilter}
          >
            <option value="all">{text.kindAll}</option>
            <option value="single">{text.kindSingle}</option>
            <option value="series">{text.kindSeries}</option>
          </select>

          <span className="media-search-wrap">
            <span aria-hidden="true" className="media-search-icon">
              <IconSearch size={14} />
            </span>
            <input
              aria-label={text.searchPlaceholder}
              className="field-input media-search-input"
              data-psb="media-search"
              onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)}
              placeholder={text.searchPlaceholder}
              type="search"
              value={query}
            />
          </span>
        </div>

        <div className="tb-cluster">
          {effectiveTab === 'library' ? (
            <>
              <button
                className="btn btn-sm"
                data-psb="library-rescan-exif"
                disabled={readOnly || rescanBusy || effectiveAssets.length === 0}
                onClick={handleRescanExif}
                type="button"
              >
                <IconCamera size={14} />
                <span>{rescanBusy ? copy.media.rescanning : copy.media.rescanExif}</span>
              </button>
              {checkedAssetIds.length > 0 ? (
                <>
                  <button
                    className="btn btn-primary btn-sm"
                    data-psb="create-series-btn"
                    disabled={readOnly}
                    onClick={openCreateSeriesModal}
                    type="button"
                  >
                    <IconPlus size={14} />
                    <span>{`${text.batchCreateSeries} (${checkedAssetIds.length})`}</span>
                  </button>
                  <a
                    className="btn btn-sm"
                    data-psb="media-import-link"
                    href={routeToHash('import')}
                  >
                    <IconUpload size={14} />
                    <span>{copy.media.importAction}</span>
                  </a>
                </>
              ) : (
                <>
                  <button
                    aria-pressed={batchMode}
                    className="btn btn-sm"
                    data-psb="library-batch-toggle"
                    disabled={effectiveAssets.length === 0}
                    onClick={() => setBatchMode((prev) => !prev)}
                    type="button"
                  >
                    <IconCheck size={14} />
                    <span>{batchMode ? text.batchExit : text.batchCreateSeries}</span>
                  </button>
                  <a
                    className="btn btn-primary btn-sm"
                    data-psb="media-import-link"
                    href={routeToHash('import')}
                  >
                    <IconUpload size={14} />
                    <span>{copy.media.importAction}</span>
                  </a>
                </>
              )}
            </>
          ) : (
            <button
              className="btn btn-primary btn-sm"
              data-psb="new-series-btn"
              disabled={readOnly || effectiveAssets.length === 0}
              onClick={openCreateSeriesModal}
              type="button"
            >
              <IconPlus size={14} />
              <span>{text.newSeriesCta}</span>
            </button>
          )}
        </div>
      </div>

      {readOnly ? (
        <div className="media-readonly-banner" data-psb="media-readonly-banner" role="status">
          <span>{copy.common.readonlyBanner}</span>
        </div>
      ) : null}

      {notice !== null ? (
        <div className="media-notice-banner" data-tone={notice.tone} role="status">
          <span>{notice.text}</span>
        </div>
      ) : null}

      <div
        className="media-workspace-body"
        data-has-inspector={
          effectiveTab === 'library' && detailState.phase !== 'idle' ? 'true' : 'false'
        }
      >
        <div
          className="media-scroll-area"
          data-psb={effectiveTab === 'library' ? 'library-page' : 'works-page'}
        >
          {effectiveTab === 'library' ? (
            <>
              {effectiveAssets.length === 0 ? (
                <div className="media-empty-state" data-psb="library-empty">
                  <p className="media-empty-title">{messages.library.emptyTitle}</p>
                  <p className="media-empty-desc">{messages.library.emptyDescription}</p>
                  <a
                    className="btn btn-primary"
                    data-psb="empty-state-action"
                    href={routeToHash('import')}
                  >
                    <IconUpload size={14} />
                    <span>{messages.works.importAction}</span>
                  </a>
                </div>
              ) : filteredAssets.length === 0 ? (
                <div className="media-empty-state" data-psb="library-no-match">
                  <p className="media-empty-title">{text.noMatchTitle}</p>
                  <p className="media-empty-desc">{text.noMatchDesc}</p>
                  {hasFilters ? (
                    <button className="btn btn-sm" onClick={resetFilters} type="button">
                      {text.resetFilters}
                    </button>
                  ) : null}
                </div>
              ) : (
                <ul
                  className="library-grid"
                  data-batch-mode={batchMode || checkedAssetIds.length > 0 ? 'true' : 'false'}
                  data-psb="library-grid"
                >
                  {filteredAssets.map((asset, index) => {
                    const checked = checkedSet.has(asset.id);
                    const usage = usageByAssetId[asset.id];
                    const used = usage !== undefined && isUsed(usage);
                    const title = asset.title || fileNameOf(asset.path);
                    const usageTag =
                      usage === undefined
                        ? text.tagUnused
                        : usage.seriesWorkIds.length > 0
                          ? interpolate(text.tagSeries, { count: usage.seriesWorkIds.length })
                          : usage.singleWorkId !== null
                            ? text.tagSingle
                            : text.tagUnused;

                    return (
                      <li
                        className="media-card"
                        data-active={detailAssetId === asset.id ? 'true' : 'false'}
                        data-checked={checked ? 'true' : 'false'}
                        data-psb="library-card"
                        data-psb-id={asset.id}
                        key={asset.id}
                      >
                        <div className="media-card-frame">
                          <button
                            aria-label={checked ? text.unselectPhoto : text.selectPhoto}
                            aria-pressed={checked}
                            className="media-card-check"
                            data-psb="library-card-check"
                            onClick={() => toggleAssetCheck(asset.id)}
                            title={checked ? text.unselectPhoto : text.selectPhoto}
                            type="button"
                          >
                            <IconCheck size={12} />
                          </button>

                          <button
                            aria-label={`${text.lightboxAria}: ${title}`}
                            className="media-card-thumb-btn"
                            data-psb="library-card-thumb"
                            onClick={() => setLightboxState({ assets: filteredAssets, index })}
                            title={title}
                            type="button"
                          >
                            <MediaThumb asset={asset} title={title} videoLabel={text.videoBadge} />
                          </button>

                          {asset.mime.startsWith('video/') ? (
                            <span className="media-card-corner">{text.videoBadge}</span>
                          ) : null}
                        </div>

                        <div className="media-card-foot">
                          <button
                            className="media-card-title-btn"
                            data-psb="library-card-open"
                            onClick={() => openAssetInspector(asset.id)}
                            title={title}
                            type="button"
                          >
                            {title}
                          </button>
                          <span className="media-card-tag" data-used={used ? 'true' : 'false'}>
                            {usageTag}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {checkedAssetIds.length > 0 ? (
                <div
                  aria-label={messages.library.createSeriesBarLabel}
                  className="media-batch-dock"
                  data-psb="media-batch-dock"
                  role="region"
                >
                  <span className="media-batch-count">
                    {hiddenSelectedCount > 0
                      ? interpolate(messages.library.selectedHidden, {
                          count: checkedAssetIds.length,
                          hidden: hiddenSelectedCount,
                        })
                      : interpolate(text.batchSelected, { count: checkedAssetIds.length })}
                  </span>
                  <button
                    className="btn btn-primary btn-sm"
                    data-psb="batch-create-series"
                    disabled={readOnly}
                    onClick={openCreateSeriesModal}
                    type="button"
                  >
                    <IconPlus size={13} />
                    <span>{text.batchCreateSeries}</span>
                  </button>
                  <button
                    className="btn btn-sm"
                    data-psb="batch-create-singles"
                    disabled={readOnly || creatingSingle}
                    onClick={() => void handleBatchSingles()}
                    type="button"
                  >
                    <span>{text.batchSingles}</span>
                  </button>
                  {collections.length > 0 ? (
                    <button
                      className="btn btn-sm"
                      data-psb="batch-assign-collection"
                      disabled={readOnly}
                      onClick={() => setCollectionTarget({ mode: 'assets', ids: checkedAssetIds })}
                      type="button"
                    >
                      <IconFolder size={13} />
                      <span>{text.addToCollection}</span>
                    </button>
                  ) : null}
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      setCheckedAssetIds([]);
                      setBatchMode(false);
                    }}
                    type="button"
                  >
                    <span>{copy.media.clearSelection}</span>
                  </button>
                </div>
              ) : null}
            </>
          ) : props.works.length === 0 ? (
            <div className="media-empty-state" data-psb="works-empty">
              <p className="media-empty-title">{messages.works.emptyTitle}</p>
              <p className="media-empty-desc">{messages.works.emptyDescription}</p>
              <button
                className="btn btn-primary"
                data-psb="empty-state-action"
                onClick={() => props.onTabChange('library')}
                type="button"
              >
                <span>{text.libraryTab}</span>
              </button>
            </div>
          ) : filteredWorks.length === 0 ? (
            <div className="media-empty-state" data-psb="works-no-match">
              <p className="media-empty-title">{text.noMatchTitle}</p>
              <p className="media-empty-desc">{text.noMatchDesc}</p>
              {hasFilters ? (
                <button className="btn btn-sm" onClick={resetFilters} type="button">
                  {text.resetFilters}
                </button>
              ) : null}
            </div>
          ) : (
            <ul className="works-list" data-psb="works-gallery">
              {filteredWorks.map((work) => {
                const count = seriesCounts[work.id];
                const kindText =
                  work.kind === 'single'
                    ? messages.works.kindSingle
                    : count === undefined
                      ? messages.works.kindSeries
                      : interpolate(messages.works.seriesCount, { count });
                const pageCount = pageRefCounts[work.id] ?? 0;
                const workCols = collectionsByWork.get(work.id) ?? [];
                const subtitle = workSubtitleById[work.id] ?? '';
                const withdrawn = workWithdrawnById[work.id] ?? false;
                const title = work.title || copy.common.untitledWork;

                return (
                  <li
                    className="work-card"
                    data-focused={focusWorkId === work.id ? 'true' : 'false'}
                    data-psb="works-card"
                    data-psb-id={work.id}
                    data-withdrawn={withdrawn ? 'true' : 'false'}
                    key={work.id}
                  >
                    <div className="work-card-media">
                      <button
                        aria-label={title}
                        className="work-card-thumb-btn"
                        onClick={() => activeWorkPreview(work)}
                        type="button"
                      >
                        <WorkCoverThumb assetId={work.coverAssetId} />
                      </button>
                      <span className="work-card-kind-mark">{kindText}</span>
                    </div>

                    <div className="work-card-body">
                      <div className="work-card-main">
                        <div className="work-card-head">
                          <h3 className="work-card-title">
                            <a
                              className="work-card-title-link"
                              data-psb-id={work.id}
                              href={workEditorHash(work.id)}
                            >
                              {title}
                            </a>
                          </h3>
                          {withdrawn ? (
                            <span className="work-card-pill" data-tone="hidden">
                              {text.hiddenTag}
                            </span>
                          ) : null}
                        </div>

                        {subtitle.trim().length > 0 ? (
                          <p className="work-card-sub">{subtitle}</p>
                        ) : null}

                        <div className="work-card-meta">
                          <span className="work-card-pill">{kindText}</span>
                          <span
                            className="work-card-pill"
                            data-tone={pageCount > 0 ? 'used' : 'neutral'}
                          >
                            {pageCount > 0
                              ? interpolate(text.usedInPages, { count: pageCount })
                              : text.notInPages}
                          </span>
                          {workCols.length > 0 ? (
                            <span className="work-card-pill">
                              {workCols.map((c) => c.name).join(' · ')}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="work-card-foot">
                        <a
                          className="btn btn-sm"
                          data-psb="work-card-edit"
                          href={workEditorHash(work.id)}
                        >
                          <span>{text.openEdit}</span>
                          <IconChevronRight size={13} />
                        </a>
                        <div className="work-card-actions">
                          {collections.length > 0 ? (
                            <button
                              aria-label={text.addToCollection}
                              className="icon-btn icon-btn-sm"
                              disabled={readOnly}
                              onClick={() => setCollectionTarget({ mode: 'works', ids: [work.id] })}
                              title={text.addToCollection}
                              type="button"
                            >
                              <IconFolder size={13} />
                            </button>
                          ) : null}
                          <button
                            aria-label={text.removeWork}
                            className="icon-btn icon-btn-sm"
                            data-psb="work-card-delete"
                            disabled={readOnly}
                            onClick={() => {
                              setDeleteBlockedPaths([]);
                              setDeleteWorkId(work.id);
                            }}
                            title={pageCount > 0 ? text.deleteProtectedHint : text.removeWork}
                            type="button"
                          >
                            <IconTrash size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {effectiveTab === 'library' && detailState.phase !== 'idle' ? (
          <MediaAssetInspector
            asset={detailAssetId !== null ? assetById.get(detailAssetId) : undefined}
            detailState={detailState}
            hideDesktopReveal={
              !(
                runtime.runtimeMode === 'desktop' &&
                typeof window !== 'undefined' &&
                window.psbDesktop?.revealInFolder !== undefined
              )
            }
            key={`${detailAssetId ?? detailState.phase}-${sourceLocale}`}
            onClose={() => {
              setDetailAssetId(null);
              setDetailState({ phase: 'idle' });
            }}
            onCreateSingle={(id) => void handleCreateSingle(id)}
            onOpenLightbox={(id) => {
              const idx = filteredAssets.findIndex((item) => item.id === id);
              if (idx >= 0) {
                setLightboxState({ assets: filteredAssets, index: idx });
              }
            }}
            onReveal={(path) => {
              if (typeof window !== 'undefined') {
                void window.psbDesktop?.revealInFolder(path).catch(() => undefined);
              }
            }}
            onSaveMeta={handleSaveAssetMeta}
            rawDeleteNote={text.rawDeleteNote}
            readOnly={readOnly}
            sourceLocale={sourceLocale}
            text={text}
            workTitles={workTitles}
          />
        ) : null}
      </div>

      {lightboxState !== null && typeof document !== 'undefined'
        ? createPortal(
            <MediaNativeLightbox
              assets={lightboxState.assets}
              creatingSingle={creatingSingle}
              index={lightboxState.index}
              onClose={() => setLightboxState(null)}
              onCreateSingle={(id) => void handleCreateSingle(id)}
              onNext={() =>
                setLightboxState((prev) =>
                  prev === null ? null : { ...prev, index: (prev.index + 1) % prev.assets.length },
                )
              }
              onPrev={() =>
                setLightboxState((prev) =>
                  prev === null
                    ? null
                    : {
                        ...prev,
                        index: (prev.index - 1 + prev.assets.length) % prev.assets.length,
                      },
                )
              }
              onRescanExif={handleRescanExif}
              onToggleSelect={toggleAssetCheck}
              readOnly={readOnly}
              rescanBusy={rescanBusy}
              selectedSet={checkedSet}
              text={text}
              usageByAssetId={usageByAssetId}
            />,
            document.body,
          )
        : null}

      {createSeriesOpen && typeof document !== 'undefined'
        ? createPortal(
            <CreateSeriesModal
              assets={effectiveAssets}
              busy={createSeriesBusy}
              hasSingleWorks={checkedSingleWorkIds.length > 0}
              keepSingles={keepSinglesDraft}
              members={seriesMemberDraft}
              onClose={() => setCreateSeriesOpen(false)}
              onKeepSinglesChange={setKeepSinglesDraft}
              onSubmit={() => void handleSubmitCreateSeries()}
              onTitleChange={setSeriesTitleDraft}
              onToggleMember={(id) =>
                setSeriesMemberDraft((prev) =>
                  prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
                )
              }
              title={seriesTitleDraft}
            />,
            document.body,
          )
        : null}

      {collectionTarget !== null && typeof document !== 'undefined'
        ? createPortal(
            <AssignCollectionModal
              busy={collectionBusy}
              collections={collections}
              onClose={() => setCollectionTarget(null)}
              onConfirm={(collectionId) => void handleConfirmCollection(collectionId)}
            />,
            document.body,
          )
        : null}

      {deleteWorkId !== null && typeof document !== 'undefined'
        ? createPortal(
            <DeleteWorkConfirmModal
              blockedPaths={deleteBlockedPaths}
              blockedPrefix={text.deleteBlockedPrefix}
              busy={deleteBusy}
              onClose={() => {
                setDeleteWorkId(null);
                setDeleteBlockedPaths([]);
              }}
              onConfirm={() => void handleConfirmDeleteWork()}
            />,
            document.body,
          )
        : null}
    </div>
  );
}

function MediaThumb(props: {
  readonly asset: AssetSummaryView;
  readonly title: string;
  readonly videoLabel: string;
}): ReactElement {
  const isVideo = props.asset.mime.startsWith('video/');
  const url = useSafeAssetImageUrl(isVideo ? null : props.asset.id, 480);
  if (isVideo) {
    return (
      <span className="media-card-placeholder" data-image="video">
        <span>{props.videoLabel}</span>
      </span>
    );
  }
  if (url === null) {
    return (
      <span className="media-card-placeholder" data-image="placeholder">
        <IconCamera size={20} />
      </span>
    );
  }
  return <img alt={props.title} loading="lazy" src={url} />;
}

function WorkCoverThumb(props: { readonly assetId: string | null }): ReactElement {
  const url = useSafeAssetImageUrl(props.assetId, 480);
  if (props.assetId === null || url === null) {
    return (
      <span className="work-card-placeholder" data-image="placeholder">
        <IconCamera size={22} />
      </span>
    );
  }
  return <img alt="" loading="lazy" src={url} />;
}

function MediaAssetInspector(props: {
  readonly detailState:
    | { readonly phase: 'loading'; readonly id: string }
    | { readonly phase: 'ready'; readonly id: string; readonly payload: AssetDetailPayload }
    | { readonly phase: 'failed'; readonly message: string };
  readonly asset: AssetSummaryView | undefined;
  readonly sourceLocale: string;
  readonly workTitles: ReadonlyMap<string, string>;
  readonly hideDesktopReveal: boolean;
  readonly readOnly: boolean;
  readonly rawDeleteNote: string;
  readonly text: MediaHostText;
  readonly onClose: () => void;
  readonly onOpenLightbox: (id: string) => void;
  readonly onCreateSingle: (id: string) => void;
  readonly onReveal: (path: string) => void;
  readonly onSaveMeta?:
    ((assetId: string, location: string, caption: string) => Promise<boolean>) | undefined;
}): ReactElement {
  const copy = u3Copy();
  const readyPayload = props.detailState.phase === 'ready' ? props.detailState.payload : null;
  const serverLocation =
    pickLocalizedText(props.asset?.locationName, props.sourceLocale) ||
    pickLocalizedText(readyPayload?.locationName, props.sourceLocale);
  const serverCaption =
    pickLocalizedText(props.asset?.text, props.sourceLocale) ||
    pickLocalizedText(readyPayload?.text, props.sourceLocale);
  const [locationDraftOverride, setLocationDraftOverride] = useState<string | null>(null);
  const [captionDraftOverride, setCaptionDraftOverride] = useState<string | null>(null);
  const locationDraft = locationDraftOverride ?? serverLocation;
  const captionDraft = captionDraftOverride ?? serverCaption;
  const [saving, setSaving] = useState(false);

  const previewId =
    props.detailState.phase === 'ready'
      ? props.detailState.payload.id
      : props.detailState.phase === 'loading'
        ? props.detailState.id
        : null;
  const previewUrl = useSafeAssetImageUrl(previewId, 960);

  if (props.detailState.phase === 'loading') {
    return (
      <aside className="media-detail-pane" data-psb="media-inspector">
        <div className="media-detail-head">
          <h2 className="media-detail-title">{messages.library.detailHeading}</h2>
          <button className="btn btn-sm" onClick={props.onClose} type="button">
            {copy.common.close}
          </button>
        </div>
        <p className="media-empty-desc" role="status">
          {messages.library.detailLoading}
        </p>
      </aside>
    );
  }

  if (props.detailState.phase === 'failed') {
    return (
      <aside className="media-detail-pane" data-psb="media-inspector">
        <div className="media-detail-head">
          <h2 className="media-detail-title">{messages.library.detailLoadFailed}</h2>
          <button className="btn btn-sm" onClick={props.onClose} type="button">
            {copy.common.close}
          </button>
        </div>
        <p className="media-empty-desc" role="alert">
          {props.detailState.message}
        </p>
      </aside>
    );
  }

  const info = props.detailState.payload;
  const title = info.title || fileNameOf(info.path);
  const unused = info.usage.singleWorkId === null && info.usage.seriesWorkIds.length === 0;
  const exifRows = buildExifRows(props.asset?.exif ?? info.exif, copy.media.techNoExif);
  const assetParams =
    props.asset?.params !== undefined && props.asset.params.length > 0
      ? props.asset.params
      : (info.params ?? props.asset?.params ?? []);
  const exifLabels: Readonly<Record<ExifDisplayFieldKey, string>> = {
    capturedAt: messages.library.exifCapturedAt,
    camera: messages.library.exifCamera,
    lens: messages.library.exifLens,
    focalLength: messages.library.exifFocalLength,
    aperture: messages.library.exifAperture,
    shutter: messages.library.exifShutter,
    iso: messages.library.exifIso,
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (props.readOnly || saving || props.onSaveMeta === undefined) {
      return;
    }
    setSaving(true);
    void props.onSaveMeta(info.id, locationDraft, captionDraft).then((ok) => {
      setSaving(false);
      if (ok) {
        setLocationDraftOverride(null);
        setCaptionDraftOverride(null);
      }
    });
  };

  return (
    <aside className="media-detail-pane" data-psb="media-inspector">
      <div className="media-detail-head">
        <h2 className="media-detail-title" title={title}>
          {title}
        </h2>
        <button className="btn btn-sm" onClick={props.onClose} type="button">
          {copy.common.close}
        </button>
      </div>

      <div className="media-detail-preview">
        {previewUrl !== null ? (
          <img alt={title} src={previewUrl} />
        ) : (
          <span className="media-card-placeholder">
            <IconCamera size={22} />
          </span>
        )}
        <button
          aria-label={copy.media.zoomPhoto}
          className="icon-btn icon-btn-sm media-detail-zoom"
          onClick={() => props.onOpenLightbox(info.id)}
          title={copy.media.zoomPhoto}
          type="button"
        >
          <IconZoomIn size={14} />
        </button>
      </div>

      <div className="media-detail-actions">
        {info.usage.singleWorkId === null ? (
          <button
            className="btn btn-primary btn-sm"
            disabled={props.readOnly}
            onClick={() => props.onCreateSingle(info.id)}
            type="button"
          >
            <IconPlus size={13} />
            <span>{copy.media.exhibitSingleBtn}</span>
          </button>
        ) : (
          <a className="btn btn-primary btn-sm" href={workEditorHash(info.usage.singleWorkId)}>
            {copy.media.openDetailEditor}
          </a>
        )}
        {!props.hideDesktopReveal ? (
          <button className="btn btn-sm" onClick={() => props.onReveal(info.path)} type="button">
            <IconFolder size={13} />
            <span>{messages.library.revealInFolder}</span>
          </button>
        ) : null}
      </div>

      {unused ? <p className="media-empty-desc">{props.rawDeleteNote}</p> : null}

      <div className="media-detail-section">
        <span className="media-detail-label">{messages.library.usageHeading}</span>
        {unused ? (
          <p className="media-empty-desc">{messages.library.usageNone}</p>
        ) : (
          <ul className="media-usage-list">
            {info.usage.singleWorkId !== null ? (
              <li>
                <a className="media-usage-link" href={workEditorHash(info.usage.singleWorkId)}>
                  <span>
                    {props.workTitles.get(info.usage.singleWorkId) || copy.common.untitledWork}
                  </span>
                  <IconChevronRight size={13} />
                </a>
              </li>
            ) : null}
            {info.usage.seriesWorkIds.map((seriesId) => (
              <li key={seriesId}>
                <a className="media-usage-link" href={workEditorHash(seriesId)}>
                  <span>{props.workTitles.get(seriesId) || copy.common.untitledWork}</span>
                  <IconChevronRight size={13} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="media-detail-section">
        <span className="media-detail-label">{copy.media.techSummaryLabel}</span>
        <dl className="media-detail-kv">
          <dt>{messages.library.detailLabels.dimensions}</dt>
          <dd>{info.width > 0 && info.height > 0 ? `${info.width}×${info.height}` : '—'}</dd>
          {exifRows.map((row) => (
            <div key={row.key} style={{ display: 'contents' }}>
              <dt>{exifLabels[row.key]}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {assetParams.length > 0 ? (
        <div className="media-detail-section">
          <span className="media-detail-label">{props.text.paramsHeading}</span>
          <dl className="media-detail-kv" data-psb="library-params-list">
            {assetParams.map((param) => (
              <div key={`${param.source}:${param.key}`} style={{ display: 'contents' }}>
                <dt>{param.label}</dt>
                <dd>
                  <span>{param.value}</span>{' '}
                  <span className="media-card-tag">
                    {param.source === 'manual'
                      ? props.text.paramSourceManual
                      : props.text.paramSourceExif}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <form className="media-detail-section" onSubmit={handleSubmit}>
        <span className="media-detail-label">{copy.media.assetDescLabel}</span>
        <input
          aria-label={copy.media.locationLabel}
          className="field-input"
          disabled={props.readOnly || saving || props.onSaveMeta === undefined}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            setLocationDraftOverride(event.target.value)
          }
          placeholder={copy.media.locationPlaceholder}
          value={locationDraft}
        />
        <p className="media-empty-desc" data-psb="asset-privacy-note">
          {messages.library.privacyNotice}
        </p>
        <textarea
          aria-label={copy.media.assetDescLabel}
          className="field-input"
          disabled={props.readOnly || saving || props.onSaveMeta === undefined}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
            setCaptionDraftOverride(event.target.value)
          }
          placeholder={copy.media.assetDescPlaceholder}
          rows={2}
          value={captionDraft}
        />
        {props.onSaveMeta !== undefined ? (
          <button
            className="btn btn-primary btn-sm"
            disabled={props.readOnly || saving}
            type="submit"
          >
            {saving ? copy.common.saving : copy.common.save}
          </button>
        ) : null}
      </form>
    </aside>
  );
}

function MediaNativeLightbox(props: {
  readonly assets: readonly AssetSummaryView[];
  readonly index: number;
  readonly usageByAssetId: Readonly<Record<string, AssetUsageView>>;
  readonly selectedSet: ReadonlySet<string>;
  readonly readOnly: boolean;
  readonly rescanBusy: boolean;
  readonly creatingSingle: boolean;
  readonly text: MediaHostText;
  readonly onClose: () => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onToggleSelect: (id: string) => void;
  readonly onRescanExif: () => void;
  readonly onCreateSingle: (id: string) => void;
}): ReactElement | null {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const copy = u3Copy();
  const current = props.assets[props.index];
  const isVideo = current?.mime.startsWith('video/') ?? false;
  const imageUrl = useSafeAssetImageUrl(
    current !== undefined && !isVideo ? current.id : null,
    1440,
  );

  useEffect(() => {
    const el = dialogRef.current;
    if (el === null) {
      return;
    }
    if (!el.open && typeof el.showModal === 'function') {
      try {
        el.showModal();
      } catch {
        el.setAttribute('open', '');
      }
    }
    if (typeof document !== 'undefined' && !el.contains(document.activeElement)) {
      el.focus();
    }
  }, []);

  if (current === undefined) {
    return null;
  }

  const title = current.title || fileNameOf(current.path);
  const usage = props.usageByAssetId[current.id];
  const singleWorkId = usage?.singleWorkId ?? null;
  const selected = props.selectedSet.has(current.id);
  const exifRows = buildExifRows(current.exif, copy.media.techNoExif);
  const dims =
    current.width > 0 && current.height > 0 ? `${current.width}×${current.height}` : null;
  const infoText = [title, dims, `${props.index + 1} / ${props.assets.length}`]
    .filter((item): item is string => item !== null)
    .join(' · ');

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      props.onClose();
    } else if (event.key === 'ArrowLeft' && props.assets.length > 1) {
      event.preventDefault();
      props.onPrev();
    } else if (event.key === 'ArrowRight' && props.assets.length > 1) {
      event.preventDefault();
      props.onNext();
    }
  };

  const handleStageClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget) {
      props.onClose();
    }
  };

  return (
    <dialog
      aria-label={props.text.lightboxAria}
      className="lightbox-dialog"
      data-psb="media-lightbox"
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) {
          props.onClose();
        }
      }}
      onKeyDown={handleKeyDown}
      ref={dialogRef}
      tabIndex={-1}
    >
      <div className="lb-bar">
        <span className="num lb-info" data-psb="lightbox-info">
          {infoText}
        </span>
        <button
          aria-label={copy.common.close}
          className="lb-close-btn"
          data-psb="lightbox-close"
          onClick={props.onClose}
          title={copy.common.close}
          type="button"
        >
          ✕
        </button>
      </div>

      <div className="lb-stage" onClick={handleStageClick}>
        {props.assets.length > 1 ? (
          <button
            aria-label={props.text.lightboxPrev}
            className="icon-btn lb-arrow lb-prev"
            data-psb="lightbox-prev"
            onClick={props.onPrev}
            type="button"
          >
            ←
          </button>
        ) : null}
        {isVideo ? (
          <p className="lb-fallback">{props.text.videoBadge}</p>
        ) : imageUrl === null ? (
          <p className="lb-fallback">{copy.media.techNoExif}</p>
        ) : (
          <img alt={title} data-psb="lightbox-image" src={imageUrl} />
        )}
        {props.assets.length > 1 ? (
          <button
            aria-label={props.text.lightboxNext}
            className="icon-btn lb-arrow lb-next"
            data-psb="lightbox-next"
            onClick={props.onNext}
            type="button"
          >
            →
          </button>
        ) : null}
      </div>

      <div className="lb-foot">
        <div className="lb-exif-strip">
          {exifRows
            .filter((row) => row.key !== 'capturedAt' && row.value !== copy.media.techNoExif)
            .map((row) => (
              <span key={row.key}>{row.value}</span>
            ))}
          {current.exif === undefined || current.exif === null || !current.exif.readOk ? (
            <span>{copy.media.techNoExif}</span>
          ) : null}
        </div>
        <div className="lb-actions">
          <button
            className="btn btn-sm"
            onClick={() => props.onToggleSelect(current.id)}
            type="button"
          >
            <IconCheck size={13} />
            <span>{selected ? props.text.unselectPhoto : props.text.selectPhoto}</span>
          </button>
          <button
            className="btn btn-sm"
            disabled={props.readOnly || props.rescanBusy}
            onClick={props.onRescanExif}
            type="button"
          >
            <IconCamera size={13} />
            <span>{copy.media.rescanExif}</span>
          </button>
          {singleWorkId !== null ? (
            <a className="btn btn-primary btn-sm" href={workEditorHash(singleWorkId)}>
              {props.text.editSingle}
            </a>
          ) : (
            <button
              className="btn btn-primary btn-sm"
              data-psb="lightbox-create-single"
              disabled={props.readOnly || props.creatingSingle}
              onClick={() => props.onCreateSingle(current.id)}
              type="button"
            >
              <IconPlus size={13} />
              <span>
                {props.creatingSingle ? props.text.creatingSingle : props.text.createSingle}
              </span>
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}

function CreateSeriesModal(props: {
  readonly assets: readonly AssetSummaryView[];
  readonly members: readonly string[];
  readonly title: string;
  readonly hasSingleWorks: boolean;
  readonly keepSingles: boolean;
  readonly busy: boolean;
  readonly onTitleChange: (val: string) => void;
  readonly onToggleMember: (id: string) => void;
  readonly onKeepSinglesChange: (val: boolean) => void;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
}): ReactElement {
  const copy = u3Copy();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (el !== null && !el.open && typeof el.showModal === 'function') {
      try {
        el.showModal();
      } catch {
        el.setAttribute('open', '');
      }
    }
  }, []);

  return (
    <dialog
      aria-label={copy.media.createSeriesTitle}
      className="modal-dialog"
      data-psb="create-series-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!props.busy) {
          props.onClose();
        }
      }}
      ref={dialogRef}
    >
      <div className="col-modal-head">
        <h3>{copy.media.createSeriesTitle}</h3>
        <button
          aria-label={copy.common.close}
          className="icon-btn icon-btn-sm"
          disabled={props.busy}
          onClick={props.onClose}
          type="button"
        >
          ✕
        </button>
      </div>
      <div className="media-modal-body">
        <label className="ed-field">
          <span className="ed-field-label">{copy.media.createSeriesNameLabel}</span>
          <input
            className="field-input"
            data-psb="create-series-name-input"
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              props.onTitleChange(event.target.value)
            }
            placeholder={copy.media.createSeriesNamePlaceholder}
            value={props.title}
          />
        </label>

        <ul className="media-picker-list">
          {props.assets.map((asset) => {
            const picked = props.members.includes(asset.id);
            return (
              <li key={asset.id}>
                <button
                  aria-pressed={picked}
                  className="media-picker-tile"
                  data-picked={picked ? 'true' : 'false'}
                  onClick={() => props.onToggleMember(asset.id)}
                  title={asset.title || fileNameOf(asset.path)}
                  type="button"
                >
                  <PickerThumb asset={asset} />
                </button>
              </li>
            );
          })}
        </ul>

        {props.hasSingleWorks ? (
          <label className="ed-field-label" style={{ cursor: 'pointer' }}>
            <input
              checked={props.keepSingles}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                props.onKeepSinglesChange(event.target.checked)
              }
              type="checkbox"
            />
            <span>{copy.media.createSeriesKeepSinglesLabel}</span>
          </label>
        ) : null}
      </div>
      <div className="media-modal-foot">
        <button className="btn btn-sm" disabled={props.busy} onClick={props.onClose} type="button">
          {copy.common.cancel}
        </button>
        <button
          className="btn btn-primary btn-sm"
          data-psb="create-series-confirm"
          disabled={props.busy || props.members.length === 0}
          onClick={props.onSubmit}
          type="button"
        >
          <IconCheck size={13} />
          <span>{props.busy ? copy.common.saving : copy.media.createSeriesSubmit}</span>
        </button>
      </div>
    </dialog>
  );
}

function PickerThumb(props: { readonly asset: AssetSummaryView }): ReactElement {
  const url = useSafeAssetImageUrl(props.asset.id, 480);
  if (url === null) {
    return (
      <span className="media-card-placeholder">
        <IconCamera size={18} />
      </span>
    );
  }
  return <img alt={props.asset.title || fileNameOf(props.asset.path)} src={url} />;
}

function AssignCollectionModal(props: {
  readonly collections: readonly CollectionSummaryView[];
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: (collectionId: string) => void;
}): ReactElement {
  const copy = u3Copy();
  const [selectedId, setSelectedId] = useState(props.collections[0]?.id ?? '');
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (el !== null && !el.open && typeof el.showModal === 'function') {
      try {
        el.showModal();
      } catch {
        el.setAttribute('open', '');
      }
    }
  }, []);

  return (
    <dialog
      aria-label={copy.media.addCollectionModalTitle}
      className="modal-dialog"
      data-psb="assign-collection-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!props.busy) {
          props.onClose();
        }
      }}
      ref={dialogRef}
    >
      <div className="col-modal-head">
        <h3>{copy.media.addCollectionModalTitle}</h3>
        <button
          aria-label={copy.common.close}
          className="icon-btn icon-btn-sm"
          disabled={props.busy}
          onClick={props.onClose}
          type="button"
        >
          ✕
        </button>
      </div>
      <div className="media-modal-body">
        {props.collections.length === 0 ? (
          <p className="media-empty-desc">{copy.media.addCollectionEmpty}</p>
        ) : (
          <ul className="media-collection-list">
            {props.collections.map((col) => (
              <li key={col.id}>
                <button
                  className="media-collection-option"
                  data-selected={selectedId === col.id ? 'true' : 'false'}
                  onClick={() => setSelectedId(col.id)}
                  type="button"
                >
                  <span>{col.name}</span>
                  <span className="media-card-tag">{col.workIds.length}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="media-modal-foot">
        <button className="btn btn-sm" disabled={props.busy} onClick={props.onClose} type="button">
          {copy.common.cancel}
        </button>
        <button
          className="btn btn-primary btn-sm"
          disabled={props.busy || selectedId.length === 0}
          onClick={() => props.onConfirm(selectedId)}
          type="button"
        >
          {props.busy ? copy.common.saving : copy.media.addCollectionConfirm}
        </button>
      </div>
    </dialog>
  );
}

function DeleteWorkConfirmModal(props: {
  readonly blockedPaths: readonly string[];
  readonly blockedPrefix: string;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}): ReactElement {
  const copy = u3Copy();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (el !== null && !el.open && typeof el.showModal === 'function') {
      try {
        el.showModal();
      } catch {
        el.setAttribute('open', '');
      }
    }
  }, []);

  return (
    <dialog
      aria-label={copy.media.deleteWorkConfirmTitle}
      className="modal-dialog"
      data-psb="delete-work-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!props.busy) {
          props.onClose();
        }
      }}
      ref={dialogRef}
    >
      <div className="col-modal-head">
        <h3>{copy.media.deleteWorkConfirmTitle}</h3>
        <button
          aria-label={copy.common.close}
          className="icon-btn icon-btn-sm"
          disabled={props.busy}
          onClick={props.onClose}
          type="button"
        >
          ✕
        </button>
      </div>
      <div className="media-modal-body">
        <p className="media-empty-desc">{copy.media.deleteWorkConfirmMsg}</p>
        {props.blockedPaths.length > 0 ? (
          <div className="media-notice-banner" data-tone="error" role="alert">
            <span>
              {props.blockedPrefix} {props.blockedPaths.join(' · ')}
            </span>
          </div>
        ) : null}
      </div>
      <div className="media-modal-foot">
        <button className="btn btn-sm" disabled={props.busy} onClick={props.onClose} type="button">
          {copy.common.cancel}
        </button>
        <button
          className="btn btn-danger btn-sm"
          data-psb="delete-work-confirm"
          disabled={props.busy}
          onClick={props.onConfirm}
          type="button"
        >
          {props.busy ? copy.common.saving : copy.media.deleteWorkConfirmYes}
        </button>
      </div>
    </dialog>
  );
}

function collectPageReferencedWorks(
  frontmatter: Readonly<Record<string, unknown>>,
  collectionWorks: ReadonlyMap<string, readonly string[]>,
): ReadonlySet<string> {
  const result = new Set<string>();
  const visitBinding = (binding: unknown): void => {
    if (typeof binding !== 'object' || binding === null) {
      return;
    }
    const rec = binding as Readonly<Record<string, unknown>>;
    if (rec['type'] === 'works' && Array.isArray(rec['workIds'])) {
      for (const item of rec['workIds']) {
        if (typeof item === 'string') {
          result.add(item);
        }
      }
    } else if (rec['type'] === 'collection' && typeof rec['collectionId'] === 'string') {
      for (const id of collectionWorks.get(rec['collectionId']) ?? []) {
        result.add(id);
      }
    } else if (rec['type'] === 'links' && Array.isArray(rec['entries'])) {
      for (const entry of rec['entries']) {
        if (typeof entry === 'object' && entry !== null) {
          const target = (entry as Readonly<Record<string, unknown>>)['target'];
          if (
            typeof target === 'object' &&
            target !== null &&
            (target as Readonly<Record<string, unknown>>)['type'] === 'work'
          ) {
            const wId = (target as Readonly<Record<string, unknown>>)['workId'];
            if (typeof wId === 'string') {
              result.add(wId);
            }
          }
        }
      }
    }
  };
  const layout = frontmatter['layout'];
  if (
    typeof layout === 'object' &&
    layout !== null &&
    Array.isArray((layout as Record<string, unknown>)['blocks'])
  ) {
    for (const block of (layout as { readonly blocks: readonly unknown[] }).blocks) {
      if (typeof block !== 'object' || block === null) {
        continue;
      }
      const bindings = (block as Readonly<Record<string, unknown>>)['bindings'];
      if (typeof bindings === 'object' && bindings !== null) {
        for (const val of Object.values(bindings as Readonly<Record<string, unknown>>)) {
          visitBinding(val);
        }
      }
    }
  }
  return result;
}
