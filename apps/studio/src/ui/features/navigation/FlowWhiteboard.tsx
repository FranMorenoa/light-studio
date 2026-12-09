/**
 * 动线白板（Stage U4）：
 * 统一服务于 `#/pages?view=board` / `#/navigation`（NavigationPage）与 `#/pages` 白板模式（PagesPage）。
 * - 彻底移除绿框“全站入口通畅”胶囊及卡片右上角彩色状态胶囊；
 * - 真实异步读取 `client.getPageContent(pageId)` 与 `project.navigation[]` 构建出入边；
 * - 全图 BFS 从首页+顶部菜单出发排查孤岛页与脱离主循环环路；
 * - 支持多链接出口圆点 `.anchor-dot`、非页面出边文本角标、往左不穿卡外绕 SVG 曲线、
 *   曲线中点 `×` 取消连线、圆点拖线或点击连线（含 `elementFromPoint` 兜底）、
 *   6px 拖动死区与本地坐标缓存（不污染内容文件）、动态扩边 + ResizeObserver、全只读锁保护。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import { ConfirmDialog, InlineAlert, ReadOnlyBanner, SideDialog } from '@psb/ui-kit';

import { errorKindLabels, messages, uiLanguage } from '../../app/messages.js';
import { pageEditorHash, routeToHash } from '../../app/router.js';
import type { StudioClient } from '../../data/client.js';
import type {
  LockSnapshotView,
  PageSummaryView,
  ProjectView,
  SiteView,
  WorkSummaryView,
} from '../../data/types.js';
import { PageCreateWizard } from '../page-create/PageCreateWizard.js';
import { TopbarPortal } from '../page-editor/TopbarPortal.js';
import { boardText, formatBoardMsg } from '../page-editor/board-messages.js';
import {
  addEntry,
  buildNavigationPatch,
  moveEntryTo,
  readNavigationDraft,
  removeEntryAt,
  updateEntryLabel,
} from './navigation-model.js';
import type { NavigationEntryDraft } from './navigation-model.js';
import {
  buildToggledNavigation,
  clearBoardPositions,
  computeBoardCanvasBounds,
  computeBoardCurvePath,
  computeDefaultBoardPositions,
  computePageLinkGraph,
  extractBlockNamesFromCatalog,
  extractOutgoingLinksFromFrontmatter,
  linkPageFrontmatterTarget,
  partitionPages1Plus2,
  readBoardPositions,
  unlinkPageFrontmatterTarget,
  writeBoardPositions,
} from '../../routes/pages-page-model.js';
import type {
  BoardCardRect,
  BoardNodePosition,
  BoardSourceSlotSpec,
  PageOutgoingLink,
} from '../../routes/pages-page-model.js';

export interface FlowWhiteboardProps {
  readonly schemaVersion?: number;
  readonly client: StudioClient;
  readonly pages: readonly PageSummaryView[];
  readonly navigation: ProjectView['navigation'];
  readonly works: readonly WorkSummaryView[];
  readonly addresses: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly sourceLocale: string;
  readonly locales?: readonly string[];
  readonly site?: SiteView;
  readonly lock?: LockSnapshotView | null;
  readonly readOnly?: boolean;
  readonly preloadedOutgoingByPageId?: Readonly<Record<string, readonly PageOutgoingLink[]>>;
  readonly currentView?: 'board' | 'tree';
  readonly onSwitchToTree?: () => void;
  readonly onSaved?: () => void;
}

interface ConnectingState {
  readonly fromPageId: string;
  readonly fromTitle: string;
  readonly sourceSlot?: BoardSourceSlotSpec;
  readonly dotOffsetX: number;
  readonly dotOffsetY: number;
  readonly dragPointer?: { readonly x: number; readonly y: number } | undefined;
}

interface CardDragPending {
  readonly pageId: string;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly origX: number;
  readonly origY: number;
  readonly moved: boolean;
}

const DEFAULT_CARD_WIDTH = 244;
const DEFAULT_CARD_HEIGHT = 184;
const CARD_DRAG_DEADZONE_PX = 6;
const DOT_DRAG_THRESHOLD_PX = 8;

function isEdgeBetweenBoardCards(
  fromPageId: string,
  link: PageOutgoingLink,
  boardCards: readonly PageSummaryView[],
): boolean {
  return (
    (link.targetType === 'page' || link.targetType === 'block-anchor') &&
    link.targetId !== undefined &&
    link.targetId !== fromPageId &&
    boardCards.some((card) => card.id === link.targetId)
  );
}

export function FlowWhiteboard(props: FlowWhiteboardProps): ReactElement {
  const bt = boardText();
  const text = messages.pages;
  const isEn = uiLanguage() === 'en';

  const [liveState, setLiveState] = useState<{
    readonly lock?: LockSnapshotView | null;
    readonly site?: SiteView;
    readonly navigation?: ProjectView['navigation'];
    readonly addresses?: Readonly<Record<string, Readonly<Record<string, string>>>>;
    readonly works?: readonly WorkSummaryView[];
  }>({});

  const effectiveLock = liveState.lock !== undefined ? liveState.lock : (props.lock ?? null);
  const readOnly = props.readOnly === true || effectiveLock !== null;
  const effectiveNav = liveState.navigation ?? props.navigation;
  const effectiveAddresses = liveState.addresses ?? props.addresses;
  const effectiveWorks = liveState.works ?? props.works;
  const effectiveSite = liveState.site ?? props.site;
  const locales = effectiveSite?.locales ?? props.locales ?? [props.sourceLocale];
  const siteStorageKey = useMemo(
    () => (effectiveSite?.name ?? '') + ':' + (props.pages[0]?.id ?? 'default'),
    [effectiveSite?.name, props.pages],
  );

  const [frontmatterByPageId, setFrontmatterByPageId] = useState<
    Readonly<Record<string, Readonly<Record<string, unknown>>>>
  >({});
  const [blockNamesById, setBlockNamesById] = useState<Readonly<Record<string, string>>>({});
  const [cardSizes, setCardSizes] = useState<
    Readonly<Record<string, { readonly width: number; readonly height: number }>>
  >({});
  const [boardPositions, setBoardPositions] = useState<Readonly<
    Record<string, BoardNodePosition>
  > | null>(() => readBoardPositions(siteStorageKey));
  const [cardDrag, setCardDrag] = useState<CardDragPending | null>(null);
  const [connecting, setConnecting] = useState<ConnectingState | null>(null);
  const [dotPointerStart, setDotPointerStart] = useState<{
    readonly clientX: number;
    readonly clientY: number;
    readonly dragged: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    readonly tone: 'info' | 'danger';
    readonly message: string;
  } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [footerOpen, setFooterOpen] = useState(false);
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const cardElMap = useRef<Map<string, HTMLElement>>(new Map());

  const refreshAllContent = useCallback(async () => {
    const blocksPromise =
      typeof props.client.blocks === 'function'
        ? props.client.blocks().catch(() => ({ ok: false as const }))
        : Promise.resolve({ ok: false as const });
    const [stateRes, blocksRes, ...contentResults] = await Promise.all([
      props.client.state(),
      blocksPromise,
      ...props.pages
        .filter((p) => p.kind !== 'detail-preset')
        .map(async (page) => ({
          id: page.id,
          res: await props.client.getPageContent(page.id),
        })),
    ]);
    if (stateRes.ok) {
      setLiveState({
        lock: stateRes.value.lock,
        site: stateRes.value.project.site,
        navigation: stateRes.value.project.navigation,
        addresses: stateRes.value.project.addresses,
        works: stateRes.value.works ?? [],
      });
    }
    if (blocksRes.ok) {
      setBlockNamesById(extractBlockNamesFromCatalog(blocksRes.value, props.sourceLocale));
    }
    const fmMap: Record<string, Readonly<Record<string, unknown>>> = {};
    for (const item of contentResults) {
      if (item.res.ok) {
        fmMap[item.id] = item.res.value.frontmatter;
      }
    }
    setFrontmatterByPageId(fmMap);
  }, [props.client, props.pages, props.sourceLocale]);

  useEffect(() => {
    let active = true;
    void props.client.state().then((stateRes) => {
      if (!active || !stateRes.ok) return;
      setLiveState({
        lock: stateRes.value.lock,
        site: stateRes.value.project.site,
        navigation: stateRes.value.project.navigation,
        addresses: stateRes.value.project.addresses,
        works: stateRes.value.works ?? [],
      });
    });

    if (typeof props.client.blocks === 'function') {
      void props.client
        .blocks()
        .catch(() => ({ ok: false as const }))
        .then((blocksRes) => {
          if (!active || !blocksRes.ok) return;
          setBlockNamesById(extractBlockNamesFromCatalog(blocksRes.value, props.sourceLocale));
        });
    }

    const boardPages = props.pages.filter((p) => p.kind !== 'detail-preset');
    void Promise.all(
      boardPages.map(async (page) => ({
        id: page.id,
        res: await props.client.getPageContent(page.id),
      })),
    ).then((items) => {
      if (!active) return;
      const fmMap: Record<string, Readonly<Record<string, unknown>>> = {};
      for (const item of items) {
        if (item.res.ok) {
          fmMap[item.id] = item.res.value.frontmatter;
        }
      }
      setFrontmatterByPageId(fmMap);
    });
    return () => {
      active = false;
    };
  }, [props.client, props.pages, props.sourceLocale]);

  const { navPages, innerPages } = useMemo(
    () => partitionPages1Plus2(props.pages, effectiveNav),
    [props.pages, effectiveNav],
  );
  const boardCards = useMemo(() => [...navPages, ...innerPages], [navPages, innerPages]);

  const outgoingByPageId = useMemo<Readonly<Record<string, readonly PageOutgoingLink[]>>>(() => {
    if (props.preloadedOutgoingByPageId !== undefined) {
      return props.preloadedOutgoingByPageId;
    }
    const map: Record<string, readonly PageOutgoingLink[]> = {};
    for (const page of boardCards) {
      const fm = frontmatterByPageId[page.id];
      map[page.id] =
        fm === undefined
          ? []
          : extractOutgoingLinksFromFrontmatter(
              fm,
              props.pages,
              effectiveWorks,
              props.sourceLocale,
              blockNamesById,
            );
    }
    return map;
  }, [
    props.preloadedOutgoingByPageId,
    boardCards,
    frontmatterByPageId,
    props.pages,
    effectiveWorks,
    props.sourceLocale,
    blockNamesById,
  ]);

  const linkGraph = useMemo(
    () => computePageLinkGraph(props.pages, effectiveNav, outgoingByPageId),
    [props.pages, effectiveNav, outgoingByPageId],
  );
  const orphanSet = useMemo(() => new Set(linkGraph.orphanPageIds), [linkGraph.orphanPageIds]);
  const navSet = useMemo(() => new Set(navPages.map((p) => p.id)), [navPages]);

  const defaultPositions = useMemo(
    () => computeDefaultBoardPositions(navPages, innerPages, cardSizes),
    [navPages, innerPages, cardSizes],
  );
  const hubPages = useMemo(() => {
    const home = boardCards.find((page) => page.kind === 'home');
    if (home === undefined || navPages.some((page) => page.id === home.id)) {
      return navPages;
    }
    return [home, ...navPages];
  }, [boardCards, navPages]);

  const resolvedPositions = useMemo<Readonly<Record<string, BoardNodePosition>>>(() => {
    const out: Record<string, BoardNodePosition> = {};
    for (const page of boardCards) {
      out[page.id] = boardPositions?.[page.id] ?? defaultPositions[page.id] ?? { x: 40, y: 120 };
    }
    return out;
  }, [boardCards, boardPositions, defaultPositions]);

  // ResizeObserver 监听白板卡片实际高度，确保连线始终锚定卡片真实边缘
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const measureAll = (): void => {
      const next: Record<string, { readonly width: number; readonly height: number }> = {};
      let changed = false;
      for (const [id, el] of cardElMap.current.entries()) {
        const w = el.offsetWidth || DEFAULT_CARD_WIDTH;
        const h = el.offsetHeight || DEFAULT_CARD_HEIGHT;
        next[id] = { width: w, height: h };
        if (cardSizes[id]?.width !== w || cardSizes[id]?.height !== h) {
          changed = true;
        }
      }
      if (changed) {
        setCardSizes(next);
      }
    };
    const observer = new ResizeObserver(() => {
      measureAll();
    });
    for (const el of cardElMap.current.values()) {
      observer.observe(el);
    }
    if (canvasRef.current !== null) {
      observer.observe(canvasRef.current);
    }
    measureAll();
    return () => {
      observer.disconnect();
    };
  }, [boardCards.length, outgoingByPageId, cardSizes]);

  const cardRects = useMemo<Readonly<Record<string, BoardCardRect>>>(() => {
    const out: Record<string, BoardCardRect> = {};
    for (const page of boardCards) {
      const pos = resolvedPositions[page.id] ?? { x: 40, y: 120 };
      const size = cardSizes[page.id];
      out[page.id] = {
        x: pos.x,
        y: pos.y,
        width: size?.width ?? DEFAULT_CARD_WIDTH,
        height: size?.height ?? DEFAULT_CARD_HEIGHT,
      };
    }
    return out;
  }, [boardCards, resolvedPositions, cardSizes]);

  const canvasBounds = useMemo(
    () => computeBoardCanvasBounds(resolvedPositions, cardSizes, 1080, 620),
    [resolvedPositions, cardSizes],
  );

  // 保存页面前端跳转变更
  const commitPageLayout = useCallback(
    async (
      fromPageId: string,
      nextLayout: Record<string, unknown>,
      successMsg: string,
    ): Promise<void> => {
      if (readOnly || busy) return;
      setBusy(true);
      setStatusNotice(null);
      const res = await props.client.savePage(fromPageId, { layout: nextLayout });
      setBusy(false);
      if (!res.ok) {
        setStatusNotice({
          tone: 'danger',
          message: bt.boardSaveFailAlert + ` (${errorKindLabels[res.errorKind] ?? res.errorKind})`,
        });
        return;
      }
      setStatusNotice({ tone: 'info', message: successMsg });
      await refreshAllContent();
      props.onSaved?.();
    },
    [readOnly, busy, props, bt.boardSaveFailAlert, refreshAllContent],
  );

  const completeConnectionTo = useCallback(
    async (targetPageId: string) => {
      if (!connecting || readOnly) {
        setConnecting(null);
        return;
      }
      if (connecting.fromPageId === targetPageId) {
        setStatusNotice({ tone: 'danger', message: bt.boardSameTargetAlert });
        setConnecting(null);
        return;
      }
      const fromPage = props.pages.find((p) => p.id === connecting.fromPageId);
      const targetPage = props.pages.find((p) => p.id === targetPageId);
      if (targetPage === undefined || targetPage.withdrawn) {
        setConnecting(null);
        return;
      }
      let fm = frontmatterByPageId[connecting.fromPageId];
      if (fm === undefined) {
        const res = await props.client.getPageContent(connecting.fromPageId);
        if (res.ok) {
          fm = res.value.frontmatter;
        }
      }
      if (fm === undefined) {
        setStatusNotice({ tone: 'danger', message: bt.boardSaveFailAlert });
        setConnecting(null);
        return;
      }
      const mutated = linkPageFrontmatterTarget(
        fm,
        connecting.fromPageId,
        targetPageId,
        targetPage.title,
        props.sourceLocale,
        connecting.sourceSlot,
      );
      setConnecting(null);
      if (!mutated.ok) {
        setStatusNotice({
          tone: 'danger',
          message:
            mutated.reason === 'non-page-occupied'
              ? isEn
                ? 'Existing non-page link slot is protected; add a link slot inside the page editor first.'
                : '该位置已配置了作品/外部链接，白板已保护不予直接覆写；请在页面编辑器新增跳转槽位。'
              : isEn
                ? 'No linkable block slot available on this page yet. Add a CTA/hero block inside the page editor first.'
                : '该页面暂无可供写入的跳转槽位，请先双击进入页面添加按钮或开场板块。',
        });
        return;
      }
      await commitPageLayout(
        connecting.fromPageId,
        mutated.layout,
        formatBoardMsg(bt.boardLinkCreatedNote, {
          from: fromPage?.title ?? '',
          to: targetPage.title,
        }),
      );
    },
    [
      connecting,
      readOnly,
      props.pages,
      props.client,
      props.sourceLocale,
      frontmatterByPageId,
      bt.boardSameTargetAlert,
      bt.boardSaveFailAlert,
      bt.boardLinkCreatedNote,
      isEn,
      commitPageLayout,
    ],
  );

  const handleUnlinkEdge = useCallback(
    async (fromPageId: string, link: PageOutgoingLink) => {
      if (readOnly || busy) return;
      const fromPage = props.pages.find((p) => p.id === fromPageId);
      let fm = frontmatterByPageId[fromPageId];
      if (fm === undefined) {
        const res = await props.client.getPageContent(fromPageId);
        if (res.ok) {
          fm = res.value.frontmatter;
        }
      }
      if (fm === undefined) return;
      const mutated = unlinkPageFrontmatterTarget(fm, link);
      if (!mutated.ok) return;
      await commitPageLayout(
        fromPageId,
        mutated.layout,
        formatBoardMsg(bt.boardLinkRemovedNote, { from: fromPage?.title ?? '' }),
      );
    },
    [
      readOnly,
      busy,
      props.pages,
      props.client,
      frontmatterByPageId,
      bt.boardLinkRemovedNote,
      commitPageLayout,
    ],
  );

  const handlePutInNav = useCallback(
    async (page: PageSummaryView, putIn: boolean) => {
      if (readOnly || busy) return;
      setBusy(true);
      setStatusNotice(null);
      const nextNav = buildToggledNavigation(effectiveNav, page, putIn, props.sourceLocale);
      const res = await props.client.save({
        kind: 'project',
        id: 'project.json',
        patch: { navigation: nextNav },
      });
      setBusy(false);
      if (!res.ok) {
        setStatusNotice({
          tone: 'danger',
          message: `${bt.boardSaveFailAlert} (${errorKindLabels[res.errorKind] ?? res.errorKind})`,
        });
        return;
      }
      await refreshAllContent();
      props.onSaved?.();
    },
    [readOnly, busy, effectiveNav, props, bt.boardSaveFailAlert, refreshAllContent],
  );

  const handleTidyBoard = useCallback(() => {
    clearBoardPositions(siteStorageKey);
    const tidy = computeDefaultBoardPositions(navPages, innerPages);
    setBoardPositions(tidy);
    writeBoardPositions(siteStorageKey, tidy);
  }, [siteStorageKey, navPages, innerPages]);

  // 全局指针移动 / 抬起：处理卡片拖动（6px 死区）与圆点连线拖放（含 elementFromPoint 兜底）
  useEffect(() => {
    if (cardDrag === null && dotPointerStart === null) {
      return;
    }

    const onPointerMove = (event: PointerEvent): void => {
      if (cardDrag !== null) {
        const dx = event.clientX - cardDrag.startClientX;
        const dy = event.clientY - cardDrag.startClientY;
        if (!cardDrag.moved && Math.hypot(dx, dy) < CARD_DRAG_DEADZONE_PX) {
          return;
        }
        if (!cardDrag.moved) {
          setCardDrag((cur) => (cur === null ? null : { ...cur, moved: true }));
        }
        const nextX = Math.max(16, Math.round(cardDrag.origX + dx));
        const nextY = Math.max(96, Math.round(cardDrag.origY + dy));
        setBoardPositions((prev) => ({
          ...(prev ?? defaultPositions),
          [cardDrag.pageId]: { x: nextX, y: nextY },
        }));
      } else if (dotPointerStart !== null && connecting !== null && canvasRef.current !== null) {
        const dist = Math.hypot(
          event.clientX - dotPointerStart.clientX,
          event.clientY - dotPointerStart.clientY,
        );
        if (!dotPointerStart.dragged && dist >= DOT_DRAG_THRESHOLD_PX) {
          setDotPointerStart((prev) => (prev === null ? null : { ...prev, dragged: true }));
        }
        if (dist >= DOT_DRAG_THRESHOLD_PX || dotPointerStart.dragged) {
          const rect = canvasRef.current.getBoundingClientRect();
          setConnecting((prev) =>
            prev === null
              ? null
              : {
                  ...prev,
                  dragPointer: {
                    x: event.clientX - rect.left,
                    y: event.clientY - rect.top,
                  },
                },
          );
        }
      }
    };

    const onPointerUp = (event: PointerEvent): void => {
      if (cardDrag !== null) {
        if (cardDrag.moved && boardPositions !== null) {
          writeBoardPositions(siteStorageKey, boardPositions);
        }
        setCardDrag(null);
      }
      if (dotPointerStart !== null) {
        const wasDragged = dotPointerStart.dragged;
        setDotPointerStart(null);
        if (wasDragged && connecting !== null) {
          // 优先 event.target，失败则用 document.elementFromPoint 兜底识别终点卡片
          const rawTarget = event.target as HTMLElement | null;
          let targetCardEl = rawTarget?.closest?.('[data-board-card-id]') as HTMLElement | null;
          if (targetCardEl === null && typeof document !== 'undefined') {
            const under = document.elementFromPoint(event.clientX, event.clientY);
            targetCardEl = under?.closest?.('[data-board-card-id]') as HTMLElement | null;
          }
          const targetId = targetCardEl?.getAttribute('data-board-card-id');
          if (targetId && targetId !== connecting.fromPageId) {
            void completeConnectionTo(targetId);
          } else {
            setConnecting((prev) => (prev === null ? null : { ...prev, dragPointer: undefined }));
          }
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [
    cardDrag,
    dotPointerStart,
    connecting,
    boardPositions,
    defaultPositions,
    siteStorageKey,
    completeConnectionTo,
  ]);

  useEffect(() => {
    if (connecting === null || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setConnecting(null);
        setDotPointerStart(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [connecting]);

  const startDotInteraction = (
    event: ReactPointerEvent<HTMLButtonElement>,
    page: PageSummaryView,
    sourceSlot?: BoardSourceSlotSpec,
  ): void => {
    event.stopPropagation();
    event.preventDefault();
    if (readOnly || busy || page.withdrawn) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    const dotRect = event.currentTarget.getBoundingClientRect();
    const dotOffsetX = rect === undefined ? 0 : dotRect.left - rect.left + dotRect.width / 2;
    const dotOffsetY = rect === undefined ? 0 : dotRect.top - rect.top + dotRect.height / 2;
    setConnecting({
      fromPageId: page.id,
      fromTitle: page.title,
      ...(sourceSlot === undefined ? {} : { sourceSlot }),
      dotOffsetX,
      dotOffsetY,
    });
    setDotPointerStart({
      clientX: event.clientX,
      clientY: event.clientY,
      dragged: false,
    });
  };

  // 顶部投影栏内容
  const portalCenter = (
    <div
      className="psb-board-topbar-switch"
      role="tablist"
      aria-label={isEn ? 'Pages view mode' : '页面视图切换'}
    >
      <button
        role="tab"
        aria-selected={props.currentView === 'tree'}
        className={`psb-board-mode-btn${props.currentView === 'tree' ? ' is-active' : ''}`}
        data-psb="board-switch-tree"
        type="button"
        onClick={() => {
          if (props.onSwitchToTree !== undefined) {
            props.onSwitchToTree();
          } else if (typeof window !== 'undefined') {
            window.location.hash = routeToHash('pages');
          }
        }}
      >
        {bt.topbarPagesList}
      </button>
      <button
        role="tab"
        aria-selected={props.currentView !== 'tree'}
        className={`psb-board-mode-btn${props.currentView !== 'tree' ? ' is-active' : ''}`}
        data-psb="board-switch-board"
        type="button"
      >
        {bt.topbarFlowBoard}
      </button>
    </div>
  );

  const toolbarActions = (
    <div className="psb-board-topbar-actions">
      <button
        className="psb-board-top-btn"
        data-psb="board-tidy"
        onClick={handleTidyBoard}
        type="button"
      >
        {bt.topbarTidyBoard}
      </button>
      <button
        className="psb-board-top-btn"
        data-psb="board-footer-open"
        disabled={readOnly}
        onClick={() => setFooterOpen(true)}
        type="button"
      >
        {bt.topbarSiteFooter}
      </button>
      <button
        className="psb-button psb-button--primary psb-button--sm"
        data-psb="board-create-page"
        disabled={readOnly}
        onClick={() => setCreateOpen(true)}
        type="button"
      >
        {bt.topbarCreatePage}
      </button>
    </div>
  );

  // 预计算页面间出边曲线几何
  const renderedEdges = useMemo(() => {
    const items: Array<{
      readonly key: string;
      readonly fromPageId: string;
      readonly link: PageOutgoingLink;
      readonly geometry: ReturnType<typeof computeBoardCurvePath>;
    }> = [];
    for (const fromPage of boardCards) {
      const fromRect = cardRects[fromPage.id];
      if (fromRect === undefined) continue;
      const validLinks = (outgoingByPageId[fromPage.id] ?? []).filter((link) =>
        isEdgeBetweenBoardCards(fromPage.id, link, boardCards),
      );
      validLinks.forEach((link, idx) => {
        const toRect = link.targetId === undefined ? undefined : cardRects[link.targetId];
        if (toRect === undefined) return;
        items.push({
          key: `edge-${fromPage.id}-${link.targetId}-${idx}-${link.slotName ?? 'b'}`,
          fromPageId: fromPage.id,
          link,
          geometry: computeBoardCurvePath(fromRect, toRect, idx, validLinks.length),
        });
      });
    }
    return items;
  }, [boardCards, cardRects, outgoingByPageId]);

  return (
    <section
      className="psb-flow-board-shell"
      data-psb="flow-whiteboard"
      data-readonly={readOnly ? 'true' : undefined}
    >
      <TopbarPortal
        center={portalCenter}
        left={toolbarActions}
        fallback={
          <div className="psb-board-fallback-bar">
            <div className="psb-board-fallback-left">{portalCenter}</div>
            {toolbarActions}
          </div>
        }
      />

      {readOnly ? (
        <div className="psb-board-lock-wrap">
          <ReadOnlyBanner reason={`${bt.readOnlyBannerTitle}：${bt.readOnlyBannerDetail}`} />
        </div>
      ) : null}

      <div className="psb-board-subbar">
        <div className="psb-board-legend">
          <span className="psb-board-legend-item">
            <span className="psb-board-legend-dot is-ok" aria-hidden="true" />
            <span>{bt.boardLegendReachable}</span>
          </span>
          <span className="psb-board-legend-item">
            <span className="psb-board-legend-dot is-orphan" aria-hidden="true" />
            <span>{bt.boardLegendOrphan}</span>
          </span>
        </div>
        <p className="psb-board-tip">{readOnly ? bt.boardHintReadOnly : bt.boardHintLine1}</p>
      </div>

      {connecting !== null ? (
        <div className="psb-board-connect-banner" role="status">
          <span>{formatBoardMsg(bt.boardConnectingFrom, { title: connecting.fromTitle })}</span>
          <button
            className="psb-button psb-button--subtle psb-button--sm"
            onClick={() => {
              setConnecting(null);
              setDotPointerStart(null);
            }}
            type="button"
          >
            {bt.boardCancelConnect}
          </button>
        </div>
      ) : null}

      {statusNotice !== null ? (
        <div className="psb-board-alert-wrap">
          <InlineAlert
            title={statusNotice.message}
            tone={statusNotice.tone === 'danger' ? 'danger' : 'info'}
          />
        </div>
      ) : null}

      {boardCards.length === 0 ? (
        <div className="psb-board-empty">
          <p>{bt.boardEmptyPageHint}</p>
          <button
            className="psb-button psb-button--primary"
            disabled={readOnly}
            onClick={() => setCreateOpen(true)}
            type="button"
          >
            {bt.topbarCreatePage}
          </button>
        </div>
      ) : (
        <div className="psb-board-viewport">
          <div
            ref={canvasRef}
            className="psb-board-canvas"
            data-psb="board-canvas"
            style={{
              width: `${canvasBounds.width}px`,
              minWidth: `${canvasBounds.width}px`,
              height: `${canvasBounds.height}px`,
              minHeight: `${canvasBounds.height}px`,
            }}
          >
            {/* SVG 层位于卡片底层 (z-index: 1)，避免遮挡卡片点击 */}
            <svg
              aria-hidden="true"
              className="psb-board-svg"
              height={canvasBounds.height}
              viewBox={`0 0 ${canvasBounds.width} ${canvasBounds.height}`}
              width={canvasBounds.width}
            >
              <defs>
                <marker
                  id="psb-board-arrow"
                  markerHeight="7"
                  markerWidth="8"
                  orient="auto-start-reverse"
                  refX="6"
                  refY="3.5"
                >
                  <path d="M0 0.5 L7 3.5 L0 6.5 z" fill="var(--psb-accent)" />
                </marker>
                <marker
                  id="psb-board-arrow-muted"
                  markerHeight="6"
                  markerWidth="7"
                  orient="auto-start-reverse"
                  refX="5"
                  refY="3"
                >
                  <path d="M0 0.5 L6 3 L0 5.5 z" fill="var(--psb-text-subtle)" />
                </marker>
              </defs>

              {/* 顶部导航 Hub -> 首页与顶栏页面虚线箭头 */}
              {hubPages.map((page) => {
                const rect = cardRects[page.id];
                if (rect === undefined) return null;
                const x1 = Math.min(Math.max(rect.x + rect.width * 0.5, 140), 740);
                const y1 = 92;
                const x2 = rect.x + rect.width * 0.5;
                const y2 = rect.y;
                const midY = y1 + (y2 - y1) * 0.5;
                return (
                  <path
                    className="psb-board-hub-edge"
                    d={`M ${Math.round(x1)} ${y1} C ${Math.round(x1)} ${Math.round(midY)}, ${Math.round(x2)} ${Math.round(midY)}, ${Math.round(x2)} ${Math.round(y2)}`}
                    fill="none"
                    key={`hub-${page.id}`}
                    markerEnd="url(#psb-board-arrow-muted)"
                    stroke="var(--psb-line-strong)"
                    strokeDasharray="4 4"
                    strokeWidth="1.4"
                  />
                );
              })}

              {/* 页面间出边三次贝塞尔曲线 */}
              {renderedEdges.map((item) => (
                <path
                  className={`psb-board-edge-path${item.geometry.isLeftward ? ' is-loopback' : ''}`}
                  d={item.geometry.path}
                  fill="none"
                  key={item.key}
                  markerEnd="url(#psb-board-arrow)"
                  stroke="var(--psb-accent)"
                  strokeWidth="1.9"
                />
              ))}

              {/* 实时拖线预览 */}
              {connecting?.dragPointer !== undefined ? (
                <path
                  className="psb-board-edge-preview"
                  d={`M ${Math.round(connecting.dotOffsetX)} ${Math.round(connecting.dotOffsetY)} L ${Math.round(connecting.dragPointer.x)} ${Math.round(connecting.dragPointer.y)}`}
                  fill="none"
                  stroke="var(--psb-accent)"
                  strokeDasharray="5 4"
                  strokeWidth="2"
                />
              ) : null}
            </svg>

            {/* 顶部导航虚拟 Hub (z-index: 2) */}
            <div className="psb-board-nav-hub" data-psb="board-nav-hub">
              <div className="psb-board-nav-hub-head">
                <div className="psb-board-nav-hub-titles">
                  <strong>{bt.boardNavHubTitle}</strong>
                  <span>{bt.boardNavHubSub}</span>
                </div>
                <button
                  className="psb-button psb-button--subtle psb-button--sm"
                  data-psb="board-nav-drawer-open"
                  onClick={() => setNavDrawerOpen(true)}
                  type="button"
                >
                  {isEn ? 'Menu order' : '菜单顺序与名称'}
                </button>
              </div>
              <div className="psb-board-nav-hub-chips">
                {hubPages.map((page) => (
                  <a className="psb-board-hub-chip" href={pageEditorHash(page.id)} key={page.id}>
                    {page.kind === 'home' ? (
                      <span aria-hidden="true" className="psb-board-home-glyph">
                        ⌂
                      </span>
                    ) : null}
                    <span>{page.title}</span>
                  </a>
                ))}
              </div>
            </div>

            {/* 卡片层 (z-index: 3)：干净标题栏，禁止右上角彩色状态胶囊 */}
            <div className="psb-board-cards-layer">
              {boardCards.map((page) => {
                const rect = cardRects[page.id] ?? {
                  x: 40,
                  y: 120,
                  width: DEFAULT_CARD_WIDTH,
                  height: DEFAULT_CARD_HEIGHT,
                };
                const isOrphan = orphanSet.has(page.id);
                const isHome = page.kind === 'home';
                const inNav = navSet.has(page.id);
                const isConnectSource = connecting?.fromPageId === page.id;
                const isConnectCandidate =
                  connecting !== null && connecting.fromPageId !== page.id && !page.withdrawn;
                const outgoing = outgoingByPageId[page.id] ?? [];
                const pageEdges = outgoing.filter((link) =>
                  isEdgeBetweenBoardCards(page.id, link, boardCards),
                );
                const nonPageLinks = outgoing.filter(
                  (link) =>
                    link.targetType === 'work' ||
                    link.targetType === 'external' ||
                    (link.targetType === 'block-anchor' && link.targetId === page.id),
                );
                const addr = effectiveAddresses[props.sourceLocale]?.[page.id] ?? '';

                return (
                  <article
                    ref={(el) => {
                      if (el !== null) cardElMap.current.set(page.id, el);
                      else cardElMap.current.delete(page.id);
                    }}
                    className={[
                      'psb-board-card',
                      isHome ? 'is-home' : '',
                      isOrphan ? 'is-orphan' : '',
                      page.withdrawn ? 'is-withdrawn' : '',
                      isConnectSource ? 'is-connect-source' : '',
                      isConnectCandidate ? 'is-connect-candidate' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    data-board-card-id={page.id}
                    data-psb="board-card"
                    key={page.id}
                    onClick={() => {
                      if (isConnectCandidate) {
                        void completeConnectionTo(page.id);
                      }
                    }}
                    onDoubleClick={(event) => {
                      const target = event.target as HTMLElement;
                      if (target.closest('button, a')) return;
                      if (typeof window !== 'undefined') {
                        window.location.hash = pageEditorHash(page.id);
                      }
                    }}
                    onPointerDown={(event) => {
                      if (event.button !== 0 || isConnectCandidate) return;
                      const target = event.target as HTMLElement;
                      if (target.closest('button, a, .anchor-dot')) return;
                      setCardDrag({
                        pageId: page.id,
                        startClientX: event.clientX,
                        startClientY: event.clientY,
                        origX: rect.x,
                        origY: rect.y,
                        moved: false,
                      });
                    }}
                    style={{ left: `${rect.x}px`, top: `${rect.y}px` }}
                  >
                    <header className="psb-board-card-head">
                      <div className="psb-board-card-title-wrap">
                        {isHome ? (
                          <span
                            aria-label={bt.homeTag}
                            className="psb-board-home-icon"
                            title={bt.homeTag}
                          >
                            <svg
                              aria-hidden="true"
                              fill="none"
                              height="13"
                              stroke="currentColor"
                              strokeWidth="1.6"
                              viewBox="0 0 16 16"
                              width="13"
                            >
                              <path d="M2.5 7.5 8 3l5.5 4.5V13a1 1 0 0 1-1 1h-3v-3.5h-3V14h-3a1 1 0 0 1-1-1z" />
                            </svg>
                          </span>
                        ) : null}
                        <strong className="psb-board-card-title">{page.title}</strong>
                      </div>
                      <a
                        className="psb-board-card-edit-link"
                        data-psb="board-card-edit"
                        href={pageEditorHash(page.id)}
                      >
                        {bt.boardEditPageBtn}
                      </a>
                    </header>

                    <div className="psb-board-card-slug">
                      {page.kind === 'home' ? '/' : addr !== '' ? `/${addr}` : '—'}
                      {page.withdrawn ? ` · ${text.withdrawn}` : ''}
                    </div>

                    <div className="psb-board-card-body">
                      {pageEdges.length === 0 && nonPageLinks.length === 0 ? (
                        <p className="psb-board-card-empty">{bt.boardNoOutgoing}</p>
                      ) : (
                        <ul className="psb-board-link-list">
                          {pageEdges.map((link, idx) => (
                            <li
                              className="psb-board-link-item"
                              key={`page-out-${idx}-${link.slotName ?? 'b'}`}
                            >
                              <span className="psb-board-link-text">
                                <span className="psb-board-link-slot">{link.sourceLabel}</span>
                                <span className="psb-board-link-arrow">→ {link.label}</span>
                              </span>
                              {readOnly || page.withdrawn ? null : (
                                <button
                                  aria-label={`${bt.boardOutgoingTitle} ${link.sourceLabel}`}
                                  className="anchor-dot"
                                  data-psb="board-anchor-dot"
                                  data-slot-origin={link.linkOrigin ?? 'blockLink'}
                                  onPointerDown={(event) =>
                                    startDotInteraction(event, page, {
                                      ...(link.blockInstanceId === undefined
                                        ? {}
                                        : { blockInstanceId: link.blockInstanceId }),
                                      ...(link.linkOrigin === 'blockLink' ||
                                      link.linkOrigin === 'links'
                                        ? { linkOrigin: link.linkOrigin }
                                        : {}),
                                      ...(link.slotName === undefined
                                        ? {}
                                        : { slotName: link.slotName }),
                                      ...(link.entryIndex === undefined
                                        ? {}
                                        : { entryIndex: link.entryIndex }),
                                    })
                                  }
                                  title={formatBoardMsg(bt.boardSlotSummary, {
                                    source: link.sourceLabel,
                                  })}
                                  type="button"
                                />
                              )}
                            </li>
                          ))}

                          {nonPageLinks.slice(0, 4).map((link, idx) => (
                            <li
                              className="psb-board-link-item is-non-page"
                              data-non-page-type={link.targetType}
                              key={`nonpage-${idx}-${link.targetId ?? link.url ?? idx}`}
                            >
                              <span className="psb-board-nonpage-kind">
                                {bt.boardNonPageLabels[link.targetType] ?? link.targetType}
                              </span>
                              <span className="psb-board-link-arrow" title={link.url ?? link.label}>
                                {link.label}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {readOnly || page.withdrawn ? null : (
                        <div className="psb-board-add-dot-row">
                          <span className="psb-board-add-dot-label">
                            {isEn ? 'Link to page' : '连向其他页面'}
                          </span>
                          <button
                            aria-label={
                              isEn ? `Link ${page.title} to a page` : `从「${page.title}」连出跳转`
                            }
                            className="anchor-dot is-add"
                            data-psb="board-anchor-dot-add"
                            onPointerDown={(event) => startDotInteraction(event, page)}
                            type="button"
                          />
                        </div>
                      )}
                    </div>

                    <footer className="psb-board-card-foot">
                      {isOrphan ? (
                        <>
                          <span className="psb-board-orphan-note">{bt.boardOrphanBadge}</span>
                          <button
                            className="psb-button psb-button--secondary psb-button--sm"
                            data-psb="board-put-in-nav"
                            disabled={readOnly || busy}
                            onClick={() => void handlePutInNav(page, true)}
                            type="button"
                          >
                            {bt.boardPutInNav}
                          </button>
                        </>
                      ) : (
                        <span className="psb-board-kind-text">
                          {isHome ? bt.homeTag : inNav ? text.inNavigation : bt.sectionInnerPages}
                        </span>
                      )}
                    </footer>
                  </article>
                );
              })}
            </div>

            {/* 曲线中点 `×` 取消连线浮层 (z-index: 4) */}
            {readOnly ? null : (
              <div className="psb-board-unlink-layer">
                {renderedEdges.map((item) => (
                  <button
                    aria-label={bt.boardUnlinkLabel}
                    className="psb-board-edge-unlink"
                    data-psb="board-edge-unlink"
                    disabled={busy}
                    key={`unlink-${item.key}`}
                    onClick={() => void handleUnlinkEdge(item.fromPageId, item.link)}
                    style={{
                      left: `${Math.round(item.geometry.midX)}px`,
                      top: `${Math.round(item.geometry.midY)}px`,
                    }}
                    title={bt.boardUnlinkLabel}
                    type="button"
                  >
                    ×
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 新建页面向导 */}
      <PageCreateWizard
        addresses={effectiveAddresses}
        client={props.client}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          props.onSaved?.();
          if (typeof window !== 'undefined') {
            window.location.hash = pageEditorHash(id);
          }
        }}
        open={createOpen}
        pages={props.pages}
        {...(props.schemaVersion === undefined ? {} : { schemaVersion: props.schemaVersion })}
        sourceLocale={props.sourceLocale}
      />

      {/* 全站页脚快速设置弹窗 */}
      {footerOpen ? (
        <SiteFooterDialog
          client={props.client}
          locales={locales}
          onClose={() => setFooterOpen(false)}
          onSaved={async () => {
            await refreshAllContent();
            props.onSaved?.();
          }}
          open={footerOpen}
          readOnly={readOnly}
          site={effectiveSite}
          sourceLocale={props.sourceLocale}
        />
      ) : null}

      {/* 顶部导航顺序与多语言标题抽屉 */}
      {navDrawerOpen ? (
        <NavOrderDrawer
          addresses={effectiveAddresses}
          client={props.client}
          locales={locales}
          navigation={effectiveNav}
          onClose={() => setNavDrawerOpen(false)}
          onSaved={async () => {
            await refreshAllContent();
            props.onSaved?.();
          }}
          open={navDrawerOpen}
          pages={props.pages}
          readOnly={readOnly}
          sourceLocale={props.sourceLocale}
        />
      ) : null}
    </section>
  );
}

/** 全站页脚版权说明编辑弹框（支持多语言）。 */
export function SiteFooterDialog(props: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly client: StudioClient;
  readonly site: SiteView | undefined;
  readonly sourceLocale: string;
  readonly locales: readonly string[];
  readonly readOnly: boolean;
  readonly onSaved: () => Promise<void> | void;
}): ReactElement | null {
  const bt = boardText();
  const [draftFooter, setDraftFooter] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(props.site?.footer ?? {})) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  });
  const [activeLocale, setActiveLocale] = useState(props.sourceLocale);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (!props.open) return null;

  const handleSave = async (): Promise<void> => {
    if (props.readOnly || props.site === undefined || saving) return;
    setSaving(true);
    setNote(null);
    const cleaned: Record<string, string> = {};
    for (const [loc, val] of Object.entries(draftFooter)) {
      if (val.trim() !== '') {
        cleaned[loc] = val;
      }
    }
    const res = await props.client.save({
      kind: 'project',
      id: 'project.json',
      patch: { site: { ...props.site, footer: cleaned } },
    });
    setSaving(false);
    if (!res.ok) {
      setNote(bt.boardSaveFailAlert);
      return;
    }
    setNote(bt.footerSaved);
    await props.onSaved();
  };

  return (
    <SideDialog
      closeLabel={messages.pages.deleteCancel}
      dataPsb="site-footer-dialog"
      onClose={props.onClose}
      open={props.open}
      title={bt.topbarSiteFooter}
    >
      <div className="psb-board-dialog-body">
        {props.locales.length > 1 ? (
          <div className="psb-inline-row">
            {props.locales.map((loc) => (
              <button
                aria-pressed={activeLocale === loc}
                className="psb-button psb-button--subtle psb-button--sm"
                key={loc}
                onClick={() => setActiveLocale(loc)}
                type="button"
              >
                {loc}
              </button>
            ))}
          </div>
        ) : null}
        <label className="psb-block-field">
          <span>{bt.footerSummaryLabel}</span>
          <input
            className="psb-input"
            data-psb="site-footer-input"
            disabled={props.readOnly || saving}
            onChange={(event) =>
              setDraftFooter((prev) => ({ ...prev, [activeLocale]: event.target.value }))
            }
            placeholder={bt.footerPlaceholder}
            value={draftFooter[activeLocale] ?? ''}
          />
        </label>
        {note === null ? null : (
          <p className="psb-builder-hint" role="status">
            {note}
          </p>
        )}
        <div className="psb-inline-row">
          <button
            className="psb-button psb-button--primary psb-button--sm"
            data-psb="site-footer-save"
            disabled={props.readOnly || saving || props.site === undefined}
            onClick={() => void handleSave()}
            type="button"
          >
            {bt.footerSave}
          </button>
        </div>
      </div>
    </SideDialog>
  );
}

/** 顶部导航排序与多语言标签抽屉（复用 navigation-model.ts）。 */
function NavOrderDrawer(props: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly client: StudioClient;
  readonly navigation: ProjectView['navigation'];
  readonly pages: readonly PageSummaryView[];
  readonly addresses: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly locales: readonly string[];
  readonly sourceLocale: string;
  readonly readOnly: boolean;
  readonly onSaved: () => Promise<void> | void;
}): ReactElement | null {
  const bt = boardText();
  const navText = messages.navigationEditor;
  const [draft, setDraft] = useState<readonly NavigationEntryDraft[]>(() =>
    readNavigationDraft(props.navigation),
  );
  const [candidateId, setCandidateId] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleteTargetIndex, setDeleteTargetIndex] = useState<number | null>(null);

  if (!props.open) return null;

  const pageMap = new Map(props.pages.map((p) => [p.id, p] as const));
  const usedIds = new Set(draft.map((d) => d.pageId));
  const candidates = props.pages.filter((p) => p.kind !== 'detail-preset' && !usedIds.has(p.id));

  const handleSave = async (): Promise<void> => {
    if (props.readOnly || saving) return;
    setSaving(true);
    setErrorMsg(null);
    const fallbackTitles: Record<string, string> = {};
    for (const p of props.pages) {
      fallbackTitles[p.id] = p.title;
    }
    const patchNav = buildNavigationPatch(draft, {
      sourceLocale: props.sourceLocale,
      fallbackTitles,
    });
    const res = await props.client.save({
      kind: 'project',
      id: 'project.json',
      patch: { navigation: patchNav },
    });
    setSaving(false);
    if (!res.ok) {
      setErrorMsg(navText.saveFailed);
      return;
    }
    await props.onSaved();
    props.onClose();
  };

  return (
    <SideDialog
      closeLabel={messages.pages.deleteCancel}
      dataPsb="board-nav-order-drawer"
      onClose={props.onClose}
      open={props.open}
      title={bt.boardNavOrderDrawerTitle}
    >
      <div className="psb-board-dialog-body">
        {draft.length === 0 ? (
          <p className="psb-builder-hint">{navText.emptyDescription}</p>
        ) : (
          <ol className="psb-board-nav-drawer-list">
            {draft.map((entry, index) => {
              const page = pageMap.get(entry.pageId);
              const title = page?.title ?? entry.pageId;
              return (
                <li className="psb-board-nav-drawer-item" key={entry.pageId}>
                  <div className="psb-board-nav-drawer-head">
                    <span>
                      <strong>{index + 1}.</strong> {title}
                    </span>
                    <div className="psb-inline-row">
                      <button
                        className="psb-button psb-button--subtle psb-button--sm"
                        disabled={props.readOnly || index === 0}
                        onClick={() => setDraft((cur) => moveEntryTo(cur, index, index - 1))}
                        type="button"
                      >
                        {navText.moveUp}
                      </button>
                      <button
                        className="psb-button psb-button--subtle psb-button--sm"
                        disabled={props.readOnly || index === draft.length - 1}
                        onClick={() => setDraft((cur) => moveEntryTo(cur, index, index + 1))}
                        type="button"
                      >
                        {navText.moveDown}
                      </button>
                      <button
                        className="psb-button psb-button--subtle psb-button--sm"
                        disabled={props.readOnly || page?.kind === 'home'}
                        onClick={() => setDeleteTargetIndex(index)}
                        type="button"
                      >
                        {navText.remove}
                      </button>
                    </div>
                  </div>
                  <div className="psb-board-nav-drawer-locales">
                    {props.locales.map((loc) => (
                      <label className="psb-block-field" key={loc}>
                        <span>{loc}</span>
                        <input
                          className="psb-input"
                          disabled={props.readOnly}
                          onChange={(event) =>
                            setDraft((cur) =>
                              updateEntryLabel(cur, index, loc, event.currentTarget.value),
                            )
                          }
                          placeholder={title}
                          value={entry.label[loc] ?? ''}
                        />
                      </label>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {candidates.length > 0 && !props.readOnly ? (
          <div className="psb-inline-row">
            <select
              className="psb-select"
              onChange={(event) => setCandidateId(event.target.value)}
              value={candidateId}
            >
              <option value="">{navText.addChoose}</option>
              {candidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <button
              className="psb-button psb-button--secondary psb-button--sm"
              disabled={candidateId === ''}
              onClick={() => {
                const chosen = pageMap.get(candidateId);
                if (!chosen) return;
                setDraft((cur) => addEntry(cur, chosen.id, props.sourceLocale, chosen.title));
                setCandidateId('');
              }}
              type="button"
            >
              {navText.addLabel}
            </button>
          </div>
        ) : null}

        {errorMsg === null ? null : <InlineAlert title={errorMsg} tone="danger" />}

        <div className="psb-inline-row">
          <button
            className="psb-button psb-button--primary psb-button--sm"
            disabled={props.readOnly || saving}
            onClick={() => void handleSave()}
            type="button"
          >
            {navText.save}
          </button>
        </div>

        <ConfirmDialog
          message={
            deleteTargetIndex === null
              ? ''
              : `${navText.remove}「${
                  pageMap.get(draft[deleteTargetIndex]?.pageId ?? '')?.title ?? ''
                }」？`
          }
          cancelLabel={messages.pages.deleteCancel}
          confirmLabel={navText.remove}
          onCancel={() => setDeleteTargetIndex(null)}
          onConfirm={() => {
            if (deleteTargetIndex !== null) {
              setDraft((cur) => removeEntryAt(cur, deleteTargetIndex));
            }
            setDeleteTargetIndex(null);
          }}
          open={deleteTargetIndex !== null}
          title={navText.remove}
        />
      </div>
    </SideDialog>
  );
}
