/**
 * 页面列表与 1+2 页面编排工作台（Stage 6 M2）：
 * - 严格按 `order` 升序排列，首页（`kind === 'home'`）置顶并高亮标注；
 * - 每行提供高辨识度「编辑页面」主 CTA（`#/pages/<id>`）及 Base UI Menu 行操作；
 * - 「编辑视图（1+2 两段树 + 本页出口/入口与结构/地址快捷编辑 + 兼容页面表）」与
 *   「动线白板（可视化页面卡片 + SVG 连线图与孤岛页检查）」无缝切换。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import {
  AddressInput,
  Badge,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  Menu,
  PageHeader,
  SegmentedControl,
  SurfaceCard,
  WorkbenchTable,
} from '@psb/ui-kit';
import type { WorkbenchTableColumn } from '@psb/ui-kit';

import { neighborIdAfterDelete } from '../app/focus-after-delete.js';
import { errorKindLabels, interpolate, messages, uiLanguage } from '../app/messages.js';
import { pageCreateTargetHash, pageEditorHash } from '../app/router.js';
import {
  localizedIntroText,
  pageSubtreeIds,
  siblingSwapOrder,
} from '../features/page-editor/page-editor-model.js';
import { PageCreateWizard } from '../features/page-create/PageCreateWizard.js';
import type { StudioClient } from '../data/client.js';
import type { ErrorKind, PageSummaryView, ProjectView, WorkSummaryView } from '../data/types.js';
import {
  buildMovedNavigation,
  buildToggledNavigation,
  canOfferSetHome,
  computeDefaultBoardPositions,
  computePageLinkGraph,
  extractOutgoingLinksFromFrontmatter,
  partitionPages1Plus2,
  sortPagesForWorkbench,
} from './pages-page-model.js';
import type { BoardNodePosition, PageOutgoingLink } from './pages-page-model.js';

interface DeleteFailure {
  readonly errorKind: ErrorKind;
  readonly reason?: string;
  readonly children?: readonly string[];
}

interface ActionFailure {
  readonly kind: 'duplicate' | 'withdraw' | 'set-home' | 'navigation' | 'structure' | 'address';
  readonly errorKind: ErrorKind;
  readonly reason?: string;
  readonly children?: readonly string[];
  readonly incompatible?: readonly Readonly<{ pageId: string; blocks: readonly string[] }>[];
}

export interface PagesPageProps {
  readonly schemaVersion?: number;
  readonly client: StudioClient;
  readonly pages: readonly PageSummaryView[];
  readonly sourceLocale: string;
  readonly addresses?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly previewLocale?: string;
  readonly navigation?: ProjectView['navigation'];
  readonly works?: readonly WorkSummaryView[];
  readonly initialView?: 'tree' | 'board';
  readonly onSaved?: () => void;
}

function workbenchText() {
  const isEn = uiLanguage() === 'en';
  return isEn
    ? {
        viewSwitchLabel: 'Pages arrangement view',
        viewTree: 'Edit view',
        viewBoard: 'Flow whiteboard',
        editPageCta: 'Edit page',
        homeHighlight: 'Home',
        healthOk: 'All pages reachable',
        healthOrphan: '{count} page(s) unreachable',
        navSectionTitle: 'Top navigation (controls site header)',
        innerSectionTitle: 'Inner pages (reached via cards or links)',
        detailPresetTitle: 'Work detail layout',
        detailPresetSub: 'Shared across all galleries · Not in top menu',
        detailPresetAction: 'Edit layout',
        pageCountUnit: '{count} page(s)',
        putInNav: 'Add to top menu',
        removeFromNav: 'Move to inner pages',
        moveUpNav: 'Move up in menu',
        moveDownNav: 'Move down in menu',
        orphanBadge: 'No entry',
        linkedFrom: 'From {title}',
        outgoingHeading: 'Outgoing links from this page',
        outgoingEmpty: 'No outgoing page or work links yet.',
        incomingHeading: 'Incoming entry sources',
        incomingEmpty: 'No incoming link yet — add an entry or put in top menu.',
        quickStructureHeading: 'Quick structure & address',
        tidyBoard: 'Tidy layout',
        boardHubTitle: 'Site Top Navigation (Main Entry)',
        boardOrphanHint: 'No entry yet — add to top menu or link from another page',
        targetTypeLabels: {
          page: 'Page',
          work: 'Work',
          'block-anchor': 'Section',
          external: 'External',
        },
        navigationFailed: 'Failed to update navigation',
        structureFailed: 'Failed to update page structure',
        addressFailed: 'Failed to update page address',
        structureSaved: 'Page position updated',
        addressSaved: 'Address saved',
        allPagesTableHeading: 'All pages',
      }
    : {
        viewSwitchLabel: '页面编排视图',
        viewTree: '编辑视图',
        viewBoard: '动线白板',
        editPageCta: '编辑页面',
        homeHighlight: '首页置顶',
        healthOk: '全站入口通畅',
        healthOrphan: '{count} 页暂无入口',
        navSectionTitle: '顶部菜单（决定网站顶栏）',
        innerSectionTitle: '独立内页（靠卡片或按钮进入）',
        detailPresetTitle: '作品详情页样式',
        detailPresetSub: '全站画廊共用 · 不占顶部菜单',
        detailPresetAction: '编辑版式',
        pageCountUnit: '{count} 页',
        putInNav: '放入顶部菜单',
        removeFromNav: '移出顶部菜单',
        moveUpNav: '上移',
        moveDownNav: '下移',
        orphanBadge: '暂无入口',
        linkedFrom: '← {title}',
        outgoingHeading: '本页出口跳转',
        outgoingEmpty: '本页暂无向外跳转的按钮或卡片链接。',
        incomingHeading: '本页入口来源',
        incomingEmpty: '暂无其他页面或顶部菜单指向此页，访客可能无法直接进入。',
        quickStructureHeading: '层级与网址快编',
        tidyBoard: '一键整齐排布',
        boardHubTitle: '网站顶部导航栏（总入口）',
        boardOrphanHint: '暂无入口 · 可放入顶栏或由其他页连入',
        targetTypeLabels: {
          page: '页面',
          work: '作品',
          'block-anchor': '锚点',
          external: '外链',
        },
        navigationFailed: '调整顶部菜单失败',
        structureFailed: '调整页面位置失败',
        addressFailed: '保存页面地址失败',
        structureSaved: '页面位置已更新',
        addressSaved: '地址已保存',
        allPagesTableHeading: '全部页面清单',
      };
}

function columns(): readonly WorkbenchTableColumn[] {
  return [
    { key: 'title', label: messages.pages.columns.title },
    { key: 'kind', label: messages.pages.columns.kind },
    { key: 'order', label: messages.pages.columns.order },
    { key: 'navigation', label: messages.pages.columns.navigation },
    { key: 'life', label: messages.pages.columns.life },
    { key: 'intro', label: messages.pages.columns.intro },
    { key: 'actions', label: messages.pages.columns.actions },
  ];
}

export function filterBoardOutgoingEdges(
  fromPageId: string,
  outgoing: readonly PageOutgoingLink[],
  boardCards: readonly PageSummaryView[],
): readonly PageOutgoingLink[] {
  return outgoing.filter(
    (link) =>
      (link.targetType === 'page' || link.targetType === 'block-anchor') &&
      link.targetId !== undefined &&
      link.targetId !== fromPageId &&
      boardCards.some((card) => card.id === link.targetId),
  );
}

function makeCurvePath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export function PagesPage(props: PagesPageProps): ReactElement {
  const text = messages.pages;
  const wb = workbenchText();
  const sortedPages = useMemo(() => sortPagesForWorkbench(props.pages), [props.pages]);

  const [viewMode, setViewMode] = useState<'tree' | 'board'>(props.initialView ?? 'tree');
  const [selectedPageId, setSelectedPageId] = useState<string | null>(
    () => sortedPages[0]?.id ?? null,
  );
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<DeleteFailure | null>(null);
  const [setHomeId, setSetHomeId] = useState<string | null>(null);
  const [settingHome, setSettingHome] = useState(false);
  const [actionFailure, setActionFailure] = useState<ActionFailure | null>(null);
  const [duplicatedId, setDuplicatedId] = useState<string | null>(null);
  const [quickStatus, setQuickStatus] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // 客户端异步补充：navigation、works、各页 frontmatter 出口链接（绝不在 SSR 执行）
  const [loadedNav, setLoadedNav] = useState<ProjectView['navigation'] | undefined>(
    props.navigation,
  );
  const [loadedAddresses, setLoadedAddresses] = useState<
    Readonly<Record<string, Readonly<Record<string, string>>>> | undefined
  >(props.addresses);
  const [loadedLocales, setLoadedLocales] = useState<readonly string[]>([props.sourceLocale]);
  const [outgoingByPageId, setOutgoingByPageId] = useState<
    Readonly<Record<string, readonly PageOutgoingLink[]>>
  >({});
  const [navBusy, setNavBusy] = useState(false);
  const [addressDrafts, setAddressDrafts] = useState<Readonly<Record<string, string>>>({});
  const [boardPositions, setBoardPositions] = useState<Readonly<Record<string, BoardNodePosition>>>(
    {},
  );
  const [draggingCard, setDraggingCard] = useState<{
    readonly pageId: string;
    readonly startX: number;
    readonly startY: number;
    readonly origX: number;
    readonly origY: number;
  } | null>(null);

  const focusRequestRef = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const activeNav = props.navigation ?? loadedNav;
  const activeAddresses = props.addresses ?? loadedAddresses ?? {};

  useEffect(() => {
    let alive = true;
    const loadGraph = async (): Promise<void> => {
      const stateResult = await props.client.state().catch(() => null);
      if (!alive) return;
      let currentWorks = props.works ?? [];
      if (stateResult !== null && stateResult.ok) {
        if (props.navigation === undefined) {
          setLoadedNav(stateResult.value.project.navigation);
        }
        if (props.works === undefined) {
          currentWorks = stateResult.value.works ?? [];
        }
        if (props.addresses === undefined) {
          setLoadedAddresses(stateResult.value.project.addresses);
        }
        setLoadedLocales(
          stateResult.value.project.site.locales.length > 0
            ? stateResult.value.project.site.locales
            : [props.sourceLocale],
        );
      }

      if (props.pages.length === 0) {
        setOutgoingByPageId({});
        return;
      }

      const contents = await Promise.all(
        props.pages.map(async (page) => {
          const res = await props.client.getPageContent(page.id).catch(() => null);
          return [page.id, res] as const;
        }),
      );
      if (!alive) return;
      const nextOutgoing: Record<string, readonly PageOutgoingLink[]> = {};
      for (const [id, res] of contents) {
        if (res !== null && res.ok) {
          nextOutgoing[id] = extractOutgoingLinksFromFrontmatter(
            res.value.frontmatter,
            props.pages,
            currentWorks,
            props.sourceLocale,
          );
        } else {
          nextOutgoing[id] = [];
        }
      }
      setOutgoingByPageId(nextOutgoing);
    };
    void loadGraph();
    return () => {
      alive = false;
    };
  }, [
    props.client,
    props.pages,
    props.navigation,
    props.works,
    props.addresses,
    props.sourceLocale,
  ]);

  useEffect(() => {
    const request = focusRequestRef.current;
    if (request === null) return;
    const root = rootRef.current;
    if (root === null) return;
    if (request === 'empty-anchor') {
      if (props.pages.length === 0) {
        focusRequestRef.current = null;
        root.focus();
      }
      return;
    }
    const target = root.querySelector(`a[data-psb-id="${request}"]`);
    if (target instanceof HTMLElement) {
      focusRequestRef.current = null;
      target.focus();
    }
  }, [props.pages]);

  const { navPages, innerPages, detailPresetPage } = useMemo(
    () => partitionPages1Plus2(sortedPages, activeNav),
    [sortedPages, activeNav],
  );

  const linkGraph = useMemo(
    () => computePageLinkGraph(sortedPages, activeNav, outgoingByPageId),
    [sortedPages, activeNav, outgoingByPageId],
  );

  const defaultBoardPos = useMemo(
    () => computeDefaultBoardPositions(navPages, innerPages),
    [navPages, innerPages],
  );

  const getCardPos = useCallback(
    (pageId: string): BoardNodePosition =>
      boardPositions[pageId] ?? defaultBoardPos[pageId] ?? { x: 40, y: 120 },
    [boardPositions, defaultBoardPos],
  );

  useEffect(() => {
    if (draggingCard === null || typeof window === 'undefined') return;
    const onMove = (event: MouseEvent): void => {
      const nextX = Math.max(
        16,
        Math.min(920, draggingCard.origX + (event.clientX - draggingCard.startX)),
      );
      const nextY = Math.max(
        96,
        Math.min(680, draggingCard.origY + (event.clientY - draggingCard.startY)),
      );
      setBoardPositions((prev) => ({
        ...prev,
        [draggingCard.pageId]: { x: nextX, y: nextY },
      }));
    };
    const onUp = (): void => {
      setDraggingCard(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingCard]);

  const isHomeProtected = (id: string): boolean =>
    sortedPages.find((page) => page.id === id)?.kind === 'home';

  const armDelete = (id: string): void => {
    if (isHomeProtected(id)) {
      setFailure({ errorKind: 'precondition', reason: 'home-protected' });
      return;
    }
    setFailure(null);
    setDeleteId(id);
  };
  const cancelDelete = (): void => setDeleteId(null);

  const confirmDelete = (id: string): void => {
    if (deleting || isHomeProtected(id)) return;
    setDeleting(true);
    setFailure(null);
    void props.client.deletePage(id).then((result) => {
      setDeleting(false);
      setDeleteId(null);
      if (result.ok) {
        focusRequestRef.current =
          neighborIdAfterDelete(
            sortedPages.map((page) => page.id),
            id,
          ) ?? 'empty-anchor';
        props.onSaved?.();
        return;
      }
      setFailure({
        errorKind: result.errorKind,
        ...(result.precondition?.reason === undefined
          ? {}
          : { reason: result.precondition.reason }),
        ...(result.children === undefined ? {} : { children: result.children }),
      });
    });
  };

  const duplicatePage = (id: string): void => {
    setDuplicatedId(null);
    void props.client.duplicatePage(id).then((result) => {
      if (result.ok) {
        setDuplicatedId(result.value.id);
        setActionFailure(null);
        props.onSaved?.();
        return;
      }
      setActionFailure({ kind: 'duplicate', errorKind: result.errorKind });
    });
  };

  const currentHome = sortedPages.find((page) => page.kind === 'home');
  const canSetHome = (page: PageSummaryView): boolean => canOfferSetHome(page, sortedPages);

  const armSetHome = (id: string): void => {
    setDuplicatedId(null);
    setSetHomeId(id);
  };
  const cancelSetHome = (): void => setSetHomeId(null);

  const confirmSetHome = (id: string): void => {
    if (settingHome) return;
    setSettingHome(true);
    setActionFailure(null);
    void props.client.setHomePage(id).then((result) => {
      setSettingHome(false);
      setSetHomeId(null);
      if (result.ok) {
        setActionFailure(null);
        props.onSaved?.();
        return;
      }
      setActionFailure({
        kind: 'set-home',
        errorKind: result.errorKind,
        ...(result.children === undefined ? {} : { children: result.children }),
        ...(result.incompatible === undefined ? {} : { incompatible: result.incompatible }),
      });
    });
  };

  const toggleWithdrawn = (page: PageSummaryView): void => {
    setDuplicatedId(null);
    void props.client.savePage(page.id, { withdrawn: !page.withdrawn }).then((result) => {
      if (result.ok) {
        setActionFailure(null);
        props.onSaved?.();
        return;
      }
      setActionFailure({ kind: 'withdraw', errorKind: result.errorKind });
    });
  };

  const saveNavigationList = (nextNav: ProjectView['navigation']): void => {
    if (navBusy) return;
    setNavBusy(true);
    setActionFailure(null);
    void props.client
      .save({ kind: 'project', id: 'project.json', patch: { navigation: nextNav } })
      .then((result) => {
        setNavBusy(false);
        if (result.ok) {
          setLoadedNav(nextNav);
          props.onSaved?.();
        } else {
          setActionFailure({ kind: 'navigation', errorKind: result.errorKind });
        }
      });
  };

  const togglePageInNav = (page: PageSummaryView, putInNav: boolean): void => {
    const baseNav: ProjectView['navigation'] =
      activeNav ??
      navPages.map((p, index) => ({
        pageId: p.id,
        label: { [props.sourceLocale]: p.title },
        order: index,
      }));
    const nextNav = buildToggledNavigation(baseNav, page, putInNav, props.sourceLocale);
    saveNavigationList(nextNav);
  };

  const moveNavEntry = (pageId: string, delta: -1 | 1): void => {
    const baseNav: ProjectView['navigation'] =
      activeNav ??
      navPages.map((p, index) => ({
        pageId: p.id,
        label: { [props.sourceLocale]: p.title },
        order: index,
      }));
    const nextNav = buildMovedNavigation(baseNav, pageId, delta, sortedPages);
    if (nextNav !== null) {
      saveNavigationList(nextNav);
    }
  };

  const handleQuickStructure = (
    pageId: string,
    input: Readonly<{ parentId?: string | null; order?: number }>,
  ): void => {
    if (navBusy) return;
    setNavBusy(true);
    setActionFailure(null);
    setQuickStatus(null);
    void props.client.updatePageStructure(pageId, input).then((result) => {
      setNavBusy(false);
      if (result.ok) {
        setQuickStatus(wb.structureSaved);
        props.onSaved?.();
      } else {
        setActionFailure({
          kind: 'structure',
          errorKind: result.errorKind,
          ...(result.precondition?.reason === undefined
            ? {}
            : { reason: result.precondition.reason }),
          ...(result.children === undefined ? {} : { children: result.children }),
        });
      }
    });
  };

  const handleQuickAddress = (pageId: string, locale: string, address: string): void => {
    if (navBusy) return;
    setNavBusy(true);
    setActionFailure(null);
    setQuickStatus(null);
    void props.client.updatePageAddress(pageId, { locale, address }).then((result) => {
      setNavBusy(false);
      if (result.ok) {
        setAddressDrafts((prev) => {
          const next = { ...prev };
          delete next[`${pageId}:${locale}`];
          return next;
        });
        setQuickStatus(wb.addressSaved);
        props.onSaved?.();
      } else {
        setActionFailure({
          kind: 'address',
          errorKind: result.errorKind,
          ...(result.precondition?.reason === undefined
            ? {}
            : { reason: result.precondition.reason }),
          ...(result.children === undefined ? {} : { children: result.children }),
        });
      }
    });
  };

  const addressLocale = props.previewLocale ?? props.sourceLocale;

  const rowMenu = (page: PageSummaryView): ReactElement => {
    const canDuplicate = page.kind !== 'home' && page.kind !== 'detail-preset';
    return (
      <Menu.Root>
        <Menu.Trigger
          aria-label={interpolate(text.menuAria, { title: page.title })}
          className="psb-row-menu-trigger"
          data-psb="page-menu"
        >
          {text.menuSummary}
        </Menu.Trigger>
        <Menu.Portal className="psb-dialog-portal">
          <Menu.Positioner
            align="end"
            className="psb-row-menu-positioner"
            side="bottom"
            sideOffset={4}
          >
            <Menu.Popup className="psb-row-menu-list">
              <Menu.LinkItem className="psb-row-menu-item" href={pageEditorHash(page.id)}>
                {text.menuOpen}
              </Menu.LinkItem>
              {canDuplicate ? (
                <Menu.Item
                  className="psb-row-menu-item"
                  data-psb="page-duplicate"
                  onClick={() => duplicatePage(page.id)}
                >
                  {text.duplicate}
                </Menu.Item>
              ) : null}
              {canSetHome(page) ? (
                <Menu.Item
                  className="psb-row-menu-item"
                  data-psb="page-set-home"
                  onClick={() => armSetHome(page.id)}
                >
                  {text.setHome}
                </Menu.Item>
              ) : null}
              <Menu.Item
                className="psb-row-menu-item"
                data-psb="page-withdraw"
                onClick={() => toggleWithdrawn(page)}
              >
                {page.withdrawn ? text.restore : text.withdraw}
              </Menu.Item>
              {page.kind === 'home' ? null : (
                <Menu.Item
                  className="psb-row-menu-item psb-row-menu-item--danger"
                  data-psb="page-delete"
                  onClick={() => armDelete(page.id)}
                >
                  {text.delete}
                </Menu.Item>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    );
  };

  const lifeBadge = (page: PageSummaryView): ReactElement => {
    if (page.withdrawn) {
      return <Badge tone="warning">{text.withdrawn}</Badge>;
    }
    if (props.addresses === undefined && loadedAddresses === undefined) {
      return <Badge tone="success">{text.active}</Badge>;
    }
    const published = (activeAddresses[addressLocale] ?? {})[page.id] !== undefined;
    return published ? (
      <Badge tone="success">{text.active}</Badge>
    ) : (
      <Badge tone="neutral">{text.unpublished}</Badge>
    );
  };

  const orphanCount = linkGraph.orphanPageIds.length;

  const header = (
    <PageHeader
      title={messages.nav.pages}
      description={interpolate(text.total, { count: sortedPages.length })}
      actions={
        <div className="psb-pages-header-actions">
          <SegmentedControl<'tree' | 'board'>
            label={wb.viewSwitchLabel}
            value={viewMode}
            options={[
              { value: 'tree', label: wb.viewTree },
              { value: 'board', label: wb.viewBoard },
            ]}
            onChange={setViewMode}
          />
          <button
            className={`psb-pages-health-pill ${orphanCount === 0 ? 'is-ok' : 'is-warn'}`}
            data-psb="pages-health-pill"
            onClick={() => {
              const firstOrphan = linkGraph.orphanPageIds[0];
              if (firstOrphan !== undefined) {
                setSelectedPageId(firstOrphan);
              }
            }}
            type="button"
          >
            <span aria-hidden="true" className="psb-pages-health-dot" />
            <span>
              {orphanCount === 0
                ? wb.healthOk
                : interpolate(wb.healthOrphan, { count: orphanCount })}
            </span>
          </button>
          <button
            className="psb-button psb-button--primary"
            data-psb="page-create-open"
            onClick={() => setCreateOpen(true)}
            type="button"
          >
            {text.createOpen}
          </button>
        </div>
      }
    />
  );

  const rows = sortedPages.map((page) => {
    const intro = localizedIntroText(page.intro, props.sourceLocale);
    const isHome = page.kind === 'home';
    return {
      id: page.id,
      cells: {
        title: (
          <div className="psb-pages-title-cell">
            <a
              className={`psb-pages-title-link${isHome ? ' is-home' : ''}`}
              data-psb-id={page.id}
              href={pageEditorHash(page.id)}
            >
              {page.title}
            </a>
            {isHome ? (
              <Badge tone="gold">{wb.homeHighlight}</Badge>
            ) : linkGraph.orphanPageIds.includes(page.id) ? (
              <Badge tone="warning">{wb.orphanBadge}</Badge>
            ) : null}
          </div>
        ),
        kind: <span className="psb-editor-muted">{text.kindLabels[page.kind]}</span>,
        order: <span className="psb-pages-order">{page.order}</span>,
        navigation: (
          <Badge tone={page.inNavigation ? 'gold' : 'neutral'}>
            {page.inNavigation ? text.inNavigation : text.notInNavigation}
          </Badge>
        ),
        life: lifeBadge(page),
        intro:
          intro.length === 0 ? (
            <span className="psb-editor-muted">—</span>
          ) : (
            <span className="psb-pages-intro" title={intro}>
              {intro}
            </span>
          ),
        actions: (
          <div className="psb-pages-row-actions">
            <a
              className="psb-button psb-button--secondary psb-button--sm psb-pages-edit-cta"
              data-psb="page-edit-cta"
              href={pageEditorHash(page.id)}
            >
              {wb.editPageCta}
            </a>
            {rowMenu(page)}
          </div>
        ),
      },
    };
  });

  const armed = deleteId === null ? null : sortedPages.find((page) => page.id === deleteId);
  const armedSetHome =
    setHomeId === null ? null : sortedPages.find((page) => page.id === setHomeId);

  const childTitles = (f: { readonly children?: readonly string[] }): string =>
    (f.children ?? [])
      .map((id) => sortedPages.find((page) => page.id === id)?.title ?? id)
      .join('、');

  const incompatibleDetails = (f: ActionFailure): string =>
    (f.incompatible ?? [])
      .map((entry) => {
        const title = sortedPages.find((page) => page.id === entry.pageId)?.title ?? entry.pageId;
        return `「${title}」：${entry.blocks.join('、')}`;
      })
      .join('；');

  const deleteFailureText = (f: DeleteFailure): string => {
    if (f.reason === 'home-protected') return text.deleteBlockedHome;
    if (f.reason === 'has-children') {
      return interpolate(text.deleteBlockedChildren, { titles: childTitles(f) });
    }
    return errorKindLabels[f.errorKind];
  };

  const setHomeMessage = (target: PageSummaryView): string => {
    const table = activeAddresses;
    const locales = Object.keys(table);
    const homeIndexLocales =
      currentHome === undefined
        ? []
        : locales.filter((locale) => (table[locale] ?? {})[currentHome.id] === 'index');
    const targetHeldLocales = locales.filter(
      (locale) => (table[locale] ?? {})[target.id] !== undefined,
    );
    const entryLocales =
      homeIndexLocales.length > 0
        ? homeIndexLocales
        : targetHeldLocales.length > 0
          ? targetHeldLocales
          : [addressLocale];
    const newPublishedLocales = entryLocales.filter(
      (locale) => (table[locale] ?? {})[target.id] === undefined,
    );
    const oldHomeGiveLocales = entryLocales.filter((locale) => homeIndexLocales.includes(locale));
    let message = interpolate(text.setHomeConfirmTarget, {
      title: target.title,
      locales: entryLocales.join('、'),
    });
    if (newPublishedLocales.length > 0) {
      message += ` ${interpolate(text.setHomeConfirmNew, { locales: newPublishedLocales.join('、') })}`;
    }
    if (currentHome !== undefined) {
      message += ` ${interpolate(text.setHomeConfirmOld, {
        homeTitle: currentHome.title,
        locales: oldHomeGiveLocales.join('、'),
      })}`;
    }
    return message;
  };

  const boardCards = useMemo(
    () => sortedPages.filter((p) => p.kind !== 'detail-preset'),
    [sortedPages],
  );

  const selectedPage =
    sortedPages.find((page) => page.id === selectedPageId) ?? sortedPages[0] ?? null;
  const selectedOutgoing = selectedPage ? (outgoingByPageId[selectedPage.id] ?? []) : [];
  const selectedIncoming = selectedPage ? (linkGraph.incomingByPageId[selectedPage.id] ?? []) : [];

  const parentExcluded = selectedPage
    ? pageSubtreeIds(sortedPages, selectedPage.id)
    : new Set<string>();
  const parentCandidates = sortedPages.filter((page) => !parentExcluded.has(page.id));
  const siblingUpOrder = selectedPage ? siblingSwapOrder(sortedPages, selectedPage.id, -1) : null;
  const siblingDownOrder = selectedPage ? siblingSwapOrder(sortedPages, selectedPage.id, 1) : null;

  return (
    <div className="psb-editor-page" data-psb="pages-page" ref={rootRef} tabIndex={-1}>
      {header}
      {sortedPages.length === 0 ? (
        <EmptyState
          action={
            <button
              className="psb-button psb-button--primary"
              data-psb="page-create-open"
              onClick={() => setCreateOpen(true)}
              type="button"
            >
              {text.createOpen}
            </button>
          }
          title={text.emptyTitle}
          description={text.emptyDescription}
        />
      ) : (
        <>
          {viewMode === 'board' ? (
            <section className="psb-pages-board" data-psb="pages-whiteboard">
              <div className="psb-pages-board-toolbar">
                <span className="psb-pages-board-hint">{wb.boardHubTitle}</span>
                <button
                  className="psb-button psb-button--secondary psb-button--sm"
                  data-psb="pages-board-tidy"
                  onClick={() => setBoardPositions(defaultBoardPos)}
                  type="button"
                >
                  {wb.tidyBoard}
                </button>
              </div>
              <div className="psb-pages-board-viewport">
                <div className="psb-pages-board-canvas">
                  <div className="psb-pages-board-hub">
                    <strong>{wb.boardHubTitle}</strong>
                    <div className="psb-pages-board-hub-pills">
                      {navPages.map((p) => (
                        <span className="psb-pages-board-hub-chip" key={p.id}>
                          {p.title}
                        </span>
                      ))}
                    </div>
                  </div>
                  <svg aria-hidden="true" className="psb-pages-board-svg" viewBox="0 0 1120 760">
                    <defs>
                      <marker
                        id="psb-arrow-gold"
                        markerHeight="6"
                        markerWidth="6"
                        orient="auto-start-reverse"
                        refX="8"
                        refY="5"
                        viewBox="0 0 10 10"
                      >
                        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--psb-accent)" />
                      </marker>
                      <marker
                        id="psb-arrow-dim"
                        markerHeight="5"
                        markerWidth="5"
                        orient="auto-start-reverse"
                        refX="8"
                        refY="5"
                        viewBox="0 0 10 10"
                      >
                        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="rgba(255,255,255,0.28)" />
                      </marker>
                    </defs>
                    {navPages.map((p) => {
                      const pos = getCardPos(p.id);
                      const tx = pos.x + 115;
                      const ty = pos.y - 2;
                      return (
                        <path
                          d={`M ${tx} 76 L ${tx} ${ty}`}
                          fill="none"
                          key={`hub-${p.id}`}
                          markerEnd="url(#psb-arrow-dim)"
                          stroke="rgba(255,255,255,0.22)"
                          strokeDasharray="4 4"
                          strokeWidth="1.4"
                        />
                      );
                    })}
                    {boardCards.flatMap((fromPage) => {
                      const fromPos = getCardPos(fromPage.id);
                      const outgoing = outgoingByPageId[fromPage.id] ?? [];
                      return filterBoardOutgoingEdges(fromPage.id, outgoing, boardCards).map(
                        (link, idx) => {
                          const targetPos = getCardPos(link.targetId!);
                          const x1 = fromPos.x + 224;
                          const y1 = fromPos.y + 62 + idx * 14;
                          const targetOnLeft = targetPos.x + 230 < x1 - 30;
                          const x2 = targetOnLeft ? targetPos.x + 230 : targetPos.x;
                          const y2 = targetPos.y + 28;
                          return (
                            <path
                              d={makeCurvePath(x1, y1, x2, y2)}
                              fill="none"
                              key={`edge-${fromPage.id}-${link.targetId}-${idx}`}
                              markerEnd="url(#psb-arrow-gold)"
                              stroke="var(--psb-accent)"
                              strokeWidth="1.8"
                            />
                          );
                        },
                      );
                    })}
                  </svg>
                  {boardCards.map((page) => {
                    const pos = getCardPos(page.id);
                    const isOrphan = linkGraph.orphanPageIds.includes(page.id);
                    const outgoing = outgoingByPageId[page.id] ?? [];
                    return (
                      <article
                        className={`psb-pages-board-card${isOrphan ? ' is-orphan' : ''}${
                          page.kind === 'home' ? ' is-home' : ''
                        }`}
                        data-psb="pages-board-card"
                        key={page.id}
                        style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
                      >
                        <div
                          className="psb-pages-board-card-head"
                          onMouseDown={(event) => {
                            event.preventDefault();
                            setDraggingCard({
                              pageId: page.id,
                              startX: event.clientX,
                              startY: event.clientY,
                              origX: pos.x,
                              origY: pos.y,
                            });
                          }}
                        >
                          <strong>{page.title}</strong>
                          {page.kind === 'home' ? (
                            <Badge tone="gold">{text.kindLabels.home}</Badge>
                          ) : navPages.some((p) => p.id === page.id) ? (
                            <Badge tone="info">{text.inNavigation}</Badge>
                          ) : isOrphan ? (
                            <Badge tone="warning">{wb.orphanBadge}</Badge>
                          ) : (
                            <Badge tone="neutral">{text.notInNavigation}</Badge>
                          )}
                        </div>
                        <div className="psb-pages-board-card-body">
                          {outgoing.length === 0 ? (
                            <span className="psb-editor-muted">{wb.outgoingEmpty}</span>
                          ) : (
                            outgoing.slice(0, 3).map((link, idx) => (
                              <div className="psb-pages-board-link-row" key={idx}>
                                <span>{link.sourceLabel}</span>
                                <span>→ {link.label}</span>
                              </div>
                            ))
                          )}
                        </div>
                        <div className="psb-pages-board-card-foot">
                          {isOrphan ? (
                            <button
                              className="psb-button psb-button--secondary psb-button--sm"
                              disabled={navBusy}
                              onClick={() => togglePageInNav(page, true)}
                              type="button"
                            >
                              {wb.putInNav}
                            </button>
                          ) : (
                            <span className="psb-editor-muted">
                              {activeAddresses[addressLocale]?.[page.id] ?? '—'}
                            </span>
                          )}
                          <a
                            className="psb-button psb-button--primary psb-button--sm"
                            href={pageEditorHash(page.id)}
                          >
                            {wb.editPageCta}
                          </a>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>
          ) : (
            <div className="psb-pages-fusion" data-psb="pages-fusion-tree">
              <div className="psb-pages-fusion-top">
                <SurfaceCard>
                  <div className="psb-pages-tree-card">
                    <section className="psb-pages-tree-section">
                      <div className="psb-pages-tree-sec-head">
                        <span>{wb.navSectionTitle}</span>
                        <span>{interpolate(wb.pageCountUnit, { count: navPages.length })}</span>
                      </div>
                      <ul className="psb-pages-tree-list">
                        {navPages.map((page, index) => {
                          const isSelected = selectedPage?.id === page.id;
                          const isHome = page.kind === 'home';
                          return (
                            <li
                              className={`psb-pages-tree-row${isSelected ? ' is-selected' : ''}`}
                              key={page.id}
                            >
                              <button
                                className="psb-pages-tree-select"
                                onClick={() => setSelectedPageId(page.id)}
                                type="button"
                              >
                                <span className="psb-pages-tree-name">{page.title}</span>
                                {isHome ? <Badge tone="gold">{text.kindLabels.home}</Badge> : null}
                              </button>
                              {isHome ? null : (
                                <div className="psb-pages-tree-ops">
                                  <button
                                    aria-label={`${wb.moveUpNav} ${page.title}`}
                                    className="psb-button psb-button--subtle psb-button--sm"
                                    disabled={
                                      navBusy ||
                                      index === 0 ||
                                      (index === 1 && navPages[0]?.kind === 'home')
                                    }
                                    onClick={() => moveNavEntry(page.id, -1)}
                                    type="button"
                                  >
                                    ↑
                                  </button>
                                  <button
                                    aria-label={`${wb.moveDownNav} ${page.title}`}
                                    className="psb-button psb-button--subtle psb-button--sm"
                                    disabled={navBusy || index >= navPages.length - 1}
                                    onClick={() => moveNavEntry(page.id, 1)}
                                    type="button"
                                  >
                                    ↓
                                  </button>
                                  <button
                                    aria-label={`${wb.removeFromNav} ${page.title}`}
                                    className="psb-button psb-button--subtle psb-button--sm"
                                    disabled={navBusy}
                                    onClick={() => togglePageInNav(page, false)}
                                    type="button"
                                  >
                                    {wb.removeFromNav}
                                  </button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>

                    <section className="psb-pages-tree-section">
                      <div className="psb-pages-tree-sec-head">
                        <span>{wb.innerSectionTitle}</span>
                        <span>{interpolate(wb.pageCountUnit, { count: innerPages.length })}</span>
                      </div>
                      <ul className="psb-pages-tree-list">
                        {innerPages.map((page) => {
                          const isSelected = selectedPage?.id === page.id;
                          const incoming = linkGraph.incomingByPageId[page.id] ?? [];
                          const isOrphan = linkGraph.orphanPageIds.includes(page.id);
                          return (
                            <li
                              className={`psb-pages-tree-row${isSelected ? ' is-selected' : ''}`}
                              key={page.id}
                            >
                              <button
                                className="psb-pages-tree-select"
                                onClick={() => setSelectedPageId(page.id)}
                                type="button"
                              >
                                <span className="psb-pages-tree-name">{page.title}</span>
                                {incoming.length > 0 ? (
                                  <Badge tone="success">
                                    {interpolate(wb.linkedFrom, {
                                      title: incoming[0]?.fromPageTitle ?? '',
                                    })}
                                  </Badge>
                                ) : isOrphan ? (
                                  <Badge tone="warning">{wb.orphanBadge}</Badge>
                                ) : null}
                              </button>
                              <div className="psb-pages-tree-ops">
                                <button
                                  aria-label={`${wb.putInNav} ${page.title}`}
                                  className="psb-button psb-button--secondary psb-button--sm"
                                  data-psb="page-put-in-nav"
                                  disabled={navBusy}
                                  onClick={() => togglePageInNav(page, true)}
                                  type="button"
                                >
                                  {wb.putInNav}
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>

                    {detailPresetPage === null ? null : (
                      <div
                        className="psb-pages-detail-anchor"
                        data-psb="pages-detail-preset-anchor"
                      >
                        <div className="psb-pages-detail-anchor-info">
                          <strong>{wb.detailPresetTitle}</strong>
                          <span>{wb.detailPresetSub}</span>
                        </div>
                        <a
                          className="psb-button psb-button--secondary psb-button--sm"
                          href={pageEditorHash(detailPresetPage.id)}
                        >
                          {wb.detailPresetAction}
                        </a>
                      </div>
                    )}
                  </div>
                </SurfaceCard>

                {selectedPage === null ? null : (
                  <SurfaceCard>
                    <div className="psb-pages-inspector-card" data-psb="pages-link-summary">
                      <div className="psb-pages-inspector-head">
                        <div>
                          <h3 className="psb-pages-inspector-title">{selectedPage.title}</h3>
                          <span className="psb-editor-muted">
                            {text.kindLabels[selectedPage.kind]} ·{' '}
                            {activeAddresses[addressLocale]?.[selectedPage.id] ?? '—'}
                          </span>
                        </div>
                        <a
                          className="psb-button psb-button--primary psb-button--sm"
                          href={pageEditorHash(selectedPage.id)}
                        >
                          {wb.editPageCta}
                        </a>
                      </div>

                      <div className="psb-pages-inspector-block">
                        <h4>{wb.incomingHeading}</h4>
                        {navPages.some((p) => p.id === selectedPage.id) ? (
                          <p className="psb-editor-muted">{wb.navSectionTitle}</p>
                        ) : selectedIncoming.length === 0 ? (
                          <InlineAlert tone="warning">{wb.incomingEmpty}</InlineAlert>
                        ) : (
                          <ul className="psb-pages-link-list">
                            {selectedIncoming.map((item, idx) => (
                              <li key={idx}>
                                <span>{item.fromPageTitle}</span>
                                <span className="psb-editor-muted">({item.sourceLabel})</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="psb-pages-inspector-block">
                        <h4>{wb.outgoingHeading}</h4>
                        {selectedOutgoing.length === 0 ? (
                          <p className="psb-editor-muted">{wb.outgoingEmpty}</p>
                        ) : (
                          <ul className="psb-pages-link-list">
                            {selectedOutgoing.map((link, idx) => (
                              <li key={idx}>
                                <Badge tone="neutral">{wb.targetTypeLabels[link.targetType]}</Badge>
                                <span>{link.label}</span>
                                <span className="psb-editor-muted">({link.sourceLabel})</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="psb-pages-inspector-block">
                        <h4>{wb.quickStructureHeading}</h4>
                        <div className="psb-pages-quick-grid">
                          <label className="psb-pages-quick-field">
                            <span>{text.pageSettings.parentLabel}</span>
                            <select
                              className="psb-input"
                              disabled={navBusy}
                              onChange={(event) => {
                                const value = event.currentTarget.value;
                                handleQuickStructure(selectedPage.id, {
                                  parentId: value === '' ? null : value,
                                });
                              }}
                              value={selectedPage.parentId ?? ''}
                            >
                              <option value="">{text.pageSettings.parentRoot}</option>
                              {parentCandidates.map((candidate) => (
                                <option key={candidate.id} value={candidate.id}>
                                  {candidate.title}
                                </option>
                              ))}
                            </select>
                          </label>
                          <div className="psb-pages-quick-order">
                            <button
                              className="psb-button psb-button--secondary psb-button--sm"
                              disabled={navBusy || siblingUpOrder === null}
                              onClick={() => {
                                if (siblingUpOrder !== null) {
                                  handleQuickStructure(selectedPage.id, { order: siblingUpOrder });
                                }
                              }}
                              type="button"
                            >
                              {text.pageSettings.siblingMoveUp}
                            </button>
                            <button
                              className="psb-button psb-button--secondary psb-button--sm"
                              disabled={navBusy || siblingDownOrder === null}
                              onClick={() => {
                                if (siblingDownOrder !== null) {
                                  handleQuickStructure(selectedPage.id, {
                                    order: siblingDownOrder,
                                  });
                                }
                              }}
                              type="button"
                            >
                              {text.pageSettings.siblingMoveDown}
                            </button>
                          </div>
                        </div>
                        {loadedLocales.map((locale) => {
                          const key = `${selectedPage.id}:${locale}`;
                          const savedAddr = activeAddresses[locale]?.[selectedPage.id] ?? '';
                          const draftAddr = addressDrafts[key] ?? savedAddr;
                          const changed = draftAddr !== savedAddr;
                          return (
                            <div className="psb-pages-quick-addr" key={locale}>
                              <label>
                                <span>
                                  {interpolate(text.pageSettings.addressLabel, { locale })}
                                </span>
                                <AddressInput
                                  disabled={navBusy}
                                  onChange={(val) =>
                                    setAddressDrafts((prev) => ({ ...prev, [key]: val }))
                                  }
                                  value={draftAddr}
                                />
                              </label>
                              <button
                                className="psb-button psb-button--secondary psb-button--sm"
                                disabled={navBusy || !changed}
                                onClick={() =>
                                  handleQuickAddress(selectedPage.id, locale, draftAddr)
                                }
                                type="button"
                              >
                                {text.pageSettings.addressSave}
                              </button>
                            </div>
                          );
                        })}
                        {quickStatus === null ? null : (
                          <p className="psb-editor-note" role="status">
                            {quickStatus}
                          </p>
                        )}
                      </div>
                    </div>
                  </SurfaceCard>
                )}
              </div>

              <SurfaceCard flush>
                <WorkbenchTable columns={columns()} label={messages.nav.pages} rows={rows} />
              </SurfaceCard>
            </div>
          )}
        </>
      )}
      {duplicatedId === null ? null : (
        <p className="psb-editor-note" data-psb="page-duplicated" role="status">
          {text.duplicated}
        </p>
      )}
      {actionFailure === null ? null : (
        <InlineAlert
          title={
            actionFailure.kind === 'duplicate'
              ? text.duplicateFailed
              : actionFailure.kind === 'withdraw'
                ? text.withdrawFailed
                : actionFailure.kind === 'set-home'
                  ? text.setHomeFailed
                  : actionFailure.kind === 'navigation'
                    ? wb.navigationFailed
                    : actionFailure.kind === 'structure'
                      ? wb.structureFailed
                      : wb.addressFailed
          }
          tone="danger"
        >
          {actionFailure.incompatible !== undefined && actionFailure.incompatible.length > 0
            ? interpolate(text.setHomeBlockedBlocks, {
                details: incompatibleDetails(actionFailure),
              })
            : actionFailure.children === undefined
              ? errorKindLabels[actionFailure.errorKind]
              : interpolate(text.setHomeBlockedChildren, { titles: childTitles(actionFailure) })}
        </InlineAlert>
      )}
      {failure === null ? null : (
        <InlineAlert title={text.deleteFailed} tone="danger">
          {deleteFailureText(failure)}
        </InlineAlert>
      )}
      <ConfirmDialog
        cancelLabel={text.deleteCancel}
        confirmLabel={text.deleteConfirmYes}
        message={text.deleteConfirm}
        onCancel={cancelDelete}
        onConfirm={() => {
          if (deleteId !== null) confirmDelete(deleteId);
        }}
        open={armed !== undefined && armed !== null}
        pending={deleting}
        pendingLabel={text.deleting}
        title={text.deleteHeading}
        tone="danger"
      />
      <ConfirmDialog
        cancelLabel={text.setHomeCancel}
        confirmLabel={text.setHomeConfirmYes}
        message={
          armedSetHome === undefined || armedSetHome === null ? '' : setHomeMessage(armedSetHome)
        }
        onCancel={cancelSetHome}
        onConfirm={() => {
          if (setHomeId !== null) confirmSetHome(setHomeId);
        }}
        open={armedSetHome !== undefined && armedSetHome !== null}
        pending={settingHome}
        pendingLabel={text.setHomePending}
        title={text.setHomeHeading}
      />
      <PageCreateWizard
        schemaVersion={props.schemaVersion ?? 1}
        addresses={activeAddresses}
        client={props.client}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          props.onSaved?.();
          if (typeof window !== 'undefined') {
            window.location.hash = pageCreateTargetHash(id);
          }
        }}
        open={createOpen}
        pages={sortedPages}
        sourceLocale={props.sourceLocale}
      />
    </div>
  );
}
