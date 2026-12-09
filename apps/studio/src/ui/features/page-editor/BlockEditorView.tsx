import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import type { PageLayout } from '@psb/core-schema';
import {
  AddressInput,
  Badge,
  ConfirmDialog,
  InlineAlert,
  ReadOnlyBanner,
  SegmentedControl,
  SideDialog,
  Switch,
  Tabs,
} from '@psb/ui-kit';
import type {
  AppDiagnostic,
  Localized,
  PageHeadingModeView,
  PageSummaryView,
  ProjectView,
  SiteThemeView,
  SiteView,
} from '../../data/types.js';
import type { StudioClient } from '../../data/client.js';
import { ImageStoreContext, useAssetImageUrl } from '../../data/image-context.js';
import { BEFORE_ROUTE_CHANGE, pageEditorHash, routeToHash } from '../../app/router.js';
import { messages, uiLanguage } from '../../app/messages.js';
import { diagnosticMessage } from '../../data/mapping.js';
import { SiteThemePanel } from '../../components/SiteThemePanel.js';
import { PageCreateWizard } from '../page-create/PageCreateWizard.js';
import { TemplateSwapCard } from '../templates/TemplateSwapCard.js';
import {
  canOfferDeletePage,
  canOfferSetHome,
  orderPagesAsTree,
  partitionPages1Plus2,
} from '../../routes/pages-page-model.js';
import { BlockLibrary } from './BlockLibrary.js';
import { BlockList } from './BlockList.js';
import { BlockInspector } from './BlockInspector.js';
import type { BindingOptions } from './BlockInspector.js';
import { CompositionPicker } from './CompositionPicker.js';
import { TopbarPortal } from './TopbarPortal.js';
import {
  appendBlock,
  catalogBlockForInstance,
  installComposition,
  moveBlock,
  newBlockId,
  replaceBlock,
  updateBlockBinding,
} from './block-editor-model.js';
import type { BlockManifestView, CompositionView } from './block-editor-model.js';
import { blockText, friendlyFieldLabel, localizedName } from './block-editor-messages.js';
import { boardText, formatBoardMsg } from './board-messages.js';
import { isPageDirty, pageSubtreeIds, siblingSwapOrder } from './page-editor-model.js';
import { mountPreviewTextBridge } from './preview-edit-bridge.js';
import type { PageDraft } from './page-editor-model.js';
import type { PageEditorViewState, PageSettingsWriteResult } from './PageEditorView.js';

export type BuilderStageMode = 'split' | 'edit' | 'preview';
export type BuilderDeviceWidth = 'desktop' | 'tablet' | 'mobile';
export type LeftEditorTab = 'pages' | 'templates' | 'order' | 'assets';
export type InspectorTabId = 'theme' | 'block' | 'page';

const DEVICE_LOGICAL_WIDTH: Readonly<Record<BuilderDeviceWidth, number>> = {
  desktop: 1440,
  tablet: 767,
  mobile: 390,
};

function builderUiText() {
  const isEn = uiLanguage() === 'en';
  return isEn
    ? {
        modeSplit: 'Split preview',
        modeCards: 'Structure cards',
        modePreview: 'Full preview',
        deviceLabel: 'Preview viewport',
        deviceDesktop: 'Desktop 1440',
        deviceTablet: 'Tablet 767',
        deviceMobile: 'Mobile 390',
        tabTheme: 'Site theme',
        tabBlock: 'Block',
        tabPage: 'Page',
        pageHeadingLabel: 'Page heading display',
        pageHeadingAuto: 'Auto',
        pageHeadingShow: 'Always show',
        pageHeadingHide: 'Hide',
        headingConflictShow:
          'Page heading is forced visible, while the first block already has an opening heading slot — this may show two stacked titles.',
        headingConflictConsecutive:
          'Two consecutive blocks both include heading slots — consider turning one off or adjusting spacing.',
        chromeHeading: 'Header & footer bars',
        chromeNav: 'Top navigation bar',
        chromeFooter: 'Site footer',
        chromeAuto: 'Auto',
        chromeNeutral: 'Minimal neutral',
        structureCardAddHint: 'Add blocks from the Templates tab to build this page.',
        openStructure: 'Structure',
        openInspector: 'Inspector',
        selectBlockHint: 'Select a block from the Order tab or preview to edit its properties.',
        goPageSettings: 'Open page settings',
        themeUnavailable: 'Site theme editing is unavailable in standalone mode.',
        quickMoveUp: 'Move up',
        quickMoveDown: 'Move down',
        templateSwapTitle: 'Site template & presets',
      }
    : {
        modeSplit: '分屏实时预览',
        modeCards: '纯结构卡片',
        modePreview: '全屏预览',
        deviceLabel: '预览设备宽度',
        deviceDesktop: '桌面 1440',
        deviceTablet: '平板 767',
        deviceMobile: '手机 390',
        tabTheme: '全站外观',
        tabBlock: '板块属性',
        tabPage: '页面设置',
        pageHeadingLabel: '系统页头显示',
        pageHeadingAuto: '自动避让',
        pageHeadingShow: '强制显示',
        pageHeadingHide: '隐藏页头',
        headingConflictShow:
          '当前已设为「强制显示」系统页头，但首块本身带有开场标题区，预览时可能出现上下双标题重叠。',
        headingConflictConsecutive:
          '检测到相邻两个板块都带独立标题区，建议精简其中一块的标题以保持节奏干净。',
        chromeHeading: '页面头尾栏样式',
        chromeNav: '顶部导航栏',
        chromeFooter: '底部页脚栏',
        chromeAuto: '跟随全站',
        chromeNeutral: '极简中性',
        structureCardAddHint: '从左侧「模板」页签添加板块或套用页面组合，开始编排本页内容。',
        openStructure: '结构',
        openInspector: '检查器',
        selectBlockHint: '在左侧「顺序」页签或预览画布中点击任意板块，即可在此编辑属性与内容。',
        goPageSettings: '查看页面设置',
        themeUnavailable: '当前上下文未提供全站外观写入入口。',
        quickMoveUp: '上移',
        quickMoveDown: '下移',
        templateSwapTitle: '全站版式与预设切换',
      };
}

function defaultStageMode(): BuilderStageMode {
  return 'split';
}

function initialNarrowViewport(prop?: boolean): boolean {
  if (prop !== undefined) return prop;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(max-width: 1199px)').matches;
  }
  return false;
}

function AssetMiniThumbInner(props: {
  readonly assetId: string;
  readonly alt: string;
}): ReactElement {
  const url = useAssetImageUrl(props.assetId, 480);
  if (url === null) {
    return <span aria-hidden="true" className="psb-asset-pick-placeholder" />;
  }
  return <img alt={props.alt} loading="lazy" src={url} />;
}

function AssetMiniThumb(props: {
  readonly assetId: string | null | undefined;
  readonly alt: string;
}): ReactElement {
  const store = useContext(ImageStoreContext);
  if (!props.assetId || store === null) {
    return <span aria-hidden="true" className="psb-asset-pick-placeholder" />;
  }
  return <AssetMiniThumbInner assetId={props.assetId} alt={props.alt} />;
}

export interface BlockEditorViewProps {
  readonly state: Extract<PageEditorViewState, { status: 'ready' }>;
  readonly options: Omit<BindingOptions, 'blocks'>;
  readonly blocks: readonly BlockManifestView[];
  readonly compositions: readonly CompositionView[];
  readonly diagnostics?: readonly AppDiagnostic[];
  readonly projectBlockDiagnostics?: readonly AppDiagnostic[];
  readonly catalogStatus: 'loading' | 'ready' | 'failed';
  readonly onDraftChange: (draft: PageDraft) => void;
  readonly onSave: () => void;
  readonly onBuild: () => void;
  readonly preview: ReactElement;
  readonly onExport?: (name: string) => Promise<boolean>;
  readonly siteTheme?: SiteThemeView;
  readonly siteThemeDirty?: boolean;
  readonly onSiteThemeChange?: (next: SiteThemeView) => void;
  readonly locales?: readonly string[];
  readonly onIntroLocaleChange?: (locale: string, text: string) => void;
  readonly pageAddresses?: Readonly<Record<string, string>>;
  readonly allAddresses?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly onPageStructureChange?: (
    input: Readonly<{ parentId?: string | null; order?: number }>,
  ) => Promise<PageSettingsWriteResult>;
  readonly onPageAddressSave?: (
    locale: string,
    address: string,
  ) => Promise<PageSettingsWriteResult>;
  readonly building?: boolean;
  readonly viewportNarrow?: boolean;
  readonly fallbackDigests?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  // U4 extensions (all optional for full backward compatibility)
  readonly client?: StudioClient;
  readonly schemaVersion?: number;
  readonly navigation?: ProjectView['navigation'];
  readonly site?: SiteView;
  readonly readOnly?: boolean;
  readonly onDeletePage?: (pageId: string) => Promise<boolean>;
  readonly onSetHomePage?: (pageId: string) => Promise<boolean>;
  readonly onToggleNav?: (page: PageSummaryView, putInNav: boolean) => Promise<void>;
  readonly onSiteFooterSave?: (footer: Localized<string>) => Promise<boolean>;
  readonly onPagesUpdated?: () => void;
}

export function BlockEditorView(props: BlockEditorViewProps): ReactElement {
  const text = blockText();
  const ui = builderUiText();
  const bt = boardText();
  const pageMsg = messages.pages;
  const { draft } = props.state;
  const { onDraftChange } = props;
  const layout = draft.layout;
  const readOnly = props.readOnly === true;

  const update = useCallback(
    (next: PageLayout): void => {
      if (readOnly) return;
      onDraftChange({ ...draft, layout: next });
    },
    [draft, onDraftChange, readOnly],
  );

  const pageDirty = isPageDirty(draft, props.state.saved);
  const dirty = pageDirty || props.siteThemeDirty === true;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusRequestNonce, setFocusRequestNonce] = useState(0);
  const [mode, setMode] = useState<BuilderStageMode>(defaultStageMode);
  const [device, setDevice] = useState<BuilderDeviceWidth>('desktop');
  const [leftTab, setLeftTab] = useState<LeftEditorTab>('templates');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>('page');
  const [narrowViewportState, setNarrowViewportState] = useState<boolean>(() =>
    initialNarrowViewport(props.viewportNarrow),
  );
  const narrowViewport = props.viewportNarrow ?? narrowViewportState;
  const [structureOpen, setStructureOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [createPageOpen, setCreatePageOpen] = useState(false);
  const [swapDialogOpen, setSwapDialogOpen] = useState(false);
  const [confirmHomeTarget, setConfirmHomeTarget] = useState<PageSummaryView | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<PageSummaryView | null>(null);
  const [pageTreeBusy, setPageTreeBusy] = useState(false);
  const [pageTreeAlert, setPageTreeAlert] = useState<string | null>(null);
  const [footerDraftOverride, setFooterDraftOverride] = useState<string | null>(null);
  const footerDraft = footerDraftOverride ?? props.site?.footer[props.options.locale] ?? '';
  const [footerNote, setFooterNote] = useState<string | null>(null);
  const [assetPickNotice, setAssetPickNotice] = useState<string | null>(null);

  const [removed, setRemoved] = useState<{
    block: PageLayout['blocks'][number];
    index: number;
  } | null>(null);
  const [exportName, setExportName] = useState('');
  const [exported, setExported] = useState<boolean | null>(null);
  const [activeIntroLocale, setActiveIntroLocale] = useState(props.options.locale);
  const [addressDrafts, setAddressDrafts] = useState<Readonly<Record<string, string>>>({});
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsNote, setSettingsNote] = useState<string | null>(null);

  // 舞台可用宽度测量：确保 1100×800 下桌面 1440px 预览按比例缩放而非挤成手机宽
  const stageRef = useRef<HTMLElement | null>(null);
  const fullPreviewRef = useRef<HTMLDivElement | null>(null);
  const [stageWidthPx, setStageWidthPx] = useState<number>(0);

  useEffect(() => {
    const targetEl = mode === 'preview' ? fullPreviewRef.current : stageRef.current;
    if (targetEl === null) return;
    const updateWidth = (): void => {
      const rectWidth = Math.round(targetEl.getBoundingClientRect().width);
      const w = targetEl.clientWidth > 0 ? targetEl.clientWidth : rectWidth;
      if (w > 0) setStageWidthPx(w);
    };
    updateWidth();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateWidth);
    observer?.observe(targetEl);
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', updateWidth);
    }
    return () => {
      observer?.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', updateWidth);
      }
    };
  }, [mode, leftCollapsed, rightCollapsed, narrowViewport]);

  const viewportNarrowProp = props.viewportNarrow;
  useEffect(() => {
    if (viewportNarrowProp !== undefined) return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(max-width: 1199px)');
    const syncNarrow = (): void => {
      setNarrowViewportState(query.matches);
    };
    const onChange = (event: MediaQueryListEvent): void => {
      setNarrowViewportState(event.matches);
    };
    syncNarrow();
    query.addEventListener('change', onChange);
    window.addEventListener('resize', syncNarrow);
    return () => {
      query.removeEventListener('change', onChange);
      window.removeEventListener('resize', syncNarrow);
    };
  }, [viewportNarrowProp]);

  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return;
    const unload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    const navigate = (event: Event): void => {
      if (!window.confirm(text.leave)) event.preventDefault();
    };
    window.addEventListener('beforeunload', unload);
    window.addEventListener(BEFORE_ROUTE_CHANGE, navigate);
    return () => {
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener(BEFORE_ROUTE_CHANGE, navigate);
    };
  }, [dirty, text.leave]);

  // Ctrl/Cmd+S 快捷键保存
  const { onSave, state: readyState } = props;
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 's'
      ) {
        event.preventDefault();
        if (!readOnly && dirty && !readyState.saving) {
          onSave();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dirty, onSave, readyState.saving, readOnly]);

  const selectBlock = useCallback((id: string | null): void => {
    setSelectedId(id);
    if (id !== null) setInspectorTab('block');
  }, []);

  const selectAndFocus = useCallback(
    (instanceId: string, inputName?: string): void => {
      setSelectedId(instanceId);
      setInspectorTab('block');
      setRightCollapsed(false);
      setFocusRequestNonce((n) => n + 1);
      if (narrowViewport) setInspectorOpen(true);
      const attemptFocus = (): boolean => {
        const fieldsetId =
          inputName === undefined
            ? 'block-param-' + instanceId
            : 'block-input-' + instanceId + '-' + inputName;
        const fieldset = document.getElementById(fieldsetId);
        const focusable =
          fieldset?.querySelector<HTMLElement>('textarea') ??
          fieldset ??
          document.getElementById('block-row-' + instanceId);
        if (focusable !== null && focusable !== undefined) {
          focusable.focus();
          return true;
        }
        return false;
      };
      requestAnimationFrame(() => {
        if (!attemptFocus()) {
          requestAnimationFrame(() => {
            attemptFocus();
          });
        }
      });
    },
    [narrowViewport],
  );

  // 实时同步点字编辑桥 + 13 款滚动转场属性（让未保存的转场切换也能在预览里立刻呈现）
  useEffect(() => {
    if (
      (mode !== 'preview' && mode !== 'split') ||
      layout === undefined ||
      typeof document === 'undefined'
    ) {
      return;
    }
    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe.psb-preview-frame[data-kind="preview"]',
    );
    if (frame === null) return;
    let cleanup = (): void => undefined;
    const attach = (): void => {
      cleanup();
      try {
        const doc = frame.contentDocument;
        if (doc !== null) {
          for (const block of layout.blocks) {
            const section = doc.querySelector<HTMLElement>(
              `section[data-block-instance="${block.instanceId}"]`,
            );
            if (section !== null) {
              const trans = block.source !== 'system' ? block.surface?.scrollTransition : undefined;
              if (trans && trans !== 'none') {
                section.setAttribute('data-scroll-transition', trans);
              } else {
                section.removeAttribute('data-scroll-transition');
              }
            }
          }
        }
      } catch {
        // 跨域或沙盒不可写时跳过属性同步
      }

      if (readOnly) return;
      cleanup = mountPreviewTextBridge(frame, {
        blocks: layout.blocks,
        manifests: props.blocks,
        locale: props.options.locale,
        sourceLocale: props.options.locale,
        options: props.options,
        labels: text,
        onPick: (target) => {
          if (readOnly) return;
          if (target.ensureText === true) {
            const block = layout.blocks.find((entry) => entry.instanceId === target.instanceId);
            if (block !== undefined && block.bindings[target.inputName] === undefined) {
              update({
                ...layout,
                blocks: layout.blocks.map((entry) =>
                  entry.instanceId === target.instanceId
                    ? ({
                        ...entry,
                        bindings: {
                          ...entry.bindings,
                          [target.inputName]: {
                            type: 'text',
                            value: { [props.options.locale]: '' },
                          },
                        },
                      } as PageLayout['blocks'][number])
                    : entry,
                ),
              });
            }
          }
          selectAndFocus(target.instanceId, target.inputName);
        },
      });
    };
    attach();
    frame.addEventListener('load', attach);
    return () => {
      frame.removeEventListener('load', attach);
      cleanup();
    };
  }, [mode, draft, props.blocks, props.options, selectAndFocus, text, layout, update, readOnly]);

  // D1/D9 页头冲突检查
  const headingAdvisories = useMemo(() => {
    if (layout === undefined) return [];
    const warnings: string[] = [];
    const pageHeadingMode: PageHeadingModeView = layout.pageHeading ?? 'auto';
    const variantHeaders = layout.blocks.map((block) => {
      const manifest = catalogBlockForInstance(props.blocks, block);
      const variant = manifest?.manifest.variants.find((v) => v.id === block.variantId) as
        | {
            readonly header?: {
              readonly suppressesPageHeading?: boolean;
              readonly hasHeadingSlot?: boolean;
            };
          }
        | undefined;
      return variant?.header;
    });
    if (pageHeadingMode === 'show' && variantHeaders[0]?.suppressesPageHeading === true) {
      warnings.push(ui.headingConflictShow);
    }
    for (let i = 0; i < variantHeaders.length - 1; i += 1) {
      const cur = variantHeaders[i];
      const next = variantHeaders[i + 1];
      if (
        (cur?.hasHeadingSlot === true || cur?.suppressesPageHeading === true) &&
        (next?.hasHeadingSlot === true || next?.suppressesPageHeading === true)
      ) {
        warnings.push(ui.headingConflictConsecutive);
        break;
      }
    }
    return warnings;
  }, [layout, props.blocks, ui.headingConflictShow, ui.headingConflictConsecutive]);

  const { navPages, innerPages, detailPresetPage } = useMemo(
    () => partitionPages1Plus2(props.options.pages, props.navigation),
    [props.options.pages, props.navigation],
  );
  const innerTreeRows = useMemo(() => orderPagesAsTree(innerPages), [innerPages]);

  const selected = layout?.blocks.find((block) => block.instanceId === selectedId);
  const selectedManifest =
    selected === undefined ? undefined : catalogBlockForInstance(props.blocks, selected);

  // 检测当前选中块可速选填入的 works / assets 槽位（放在 early return 之前保证 hooks 顺序稳定）
  const pickableSlot = useMemo(() => {
    if (selected === undefined || selectedManifest === undefined) return null;
    const worksInput = selectedManifest.manifest.inputs.find((inp) => inp.type === 'works');
    if (worksInput !== undefined) {
      return { kind: 'works' as const, input: worksInput };
    }
    const assetsInput = selectedManifest.manifest.inputs.find((inp) => inp.type === 'assets');
    if (assetsInput !== undefined) {
      return { kind: 'assets' as const, input: assetsInput };
    }
    return null;
  }, [selected, selectedManifest]);

  if (layout === undefined) return <p role="alert">{text.unavailable}</p>;

  const selectedBlockTitle =
    selected === undefined
      ? null
      : selectedManifest !== undefined
        ? localizedName(selectedManifest.manifest.name, props.options.locale)
        : selected.blockId;

  const diagnostics =
    props.state.outcome?.kind === 'failed'
      ? (props.state.outcome.diagnostics ?? [])
      : (props.diagnostics ?? []);

  const locales =
    props.locales !== undefined && props.locales.length > 0
      ? props.locales
      : [props.options.locale];
  const introLocale = locales.includes(activeIntroLocale)
    ? activeIntroLocale
    : props.options.locale;
  const activeIntroText =
    introLocale === props.options.locale ? draft.intro : (draft.introLocales[introLocale] ?? '');

  const selfPage = props.options.pages.find((p) => p.id === props.options.pageId);
  const parentExcluded = pageSubtreeIds(props.options.pages, props.options.pageId);
  const parentOptions = props.options.pages.filter((p) => !parentExcluded.has(p.id));
  const siblingUpOrder = siblingSwapOrder(props.options.pages, props.options.pageId, -1);
  const siblingDownOrder = siblingSwapOrder(props.options.pages, props.options.pageId, 1);

  const handleQuickApplyWork = (workId: string): void => {
    if (
      readOnly ||
      selected === undefined ||
      selected.source === 'system' ||
      pickableSlot?.kind !== 'works'
    )
      return;
    const cur = selected.bindings[pickableSlot.input.name];
    const currentIds = cur?.type === 'works' ? cur.workIds : [];
    const nextIds = currentIds.includes(workId)
      ? currentIds.filter((id) => id !== workId)
      : [...currentIds, workId];
    const nextBlock = updateBlockBinding(selected, pickableSlot.input.name, {
      type: 'works',
      workIds: nextIds,
    });
    update({
      ...layout,
      blocks: layout.blocks.map((b) => (b.instanceId === nextBlock.instanceId ? nextBlock : b)),
    });
    setAssetPickNotice(bt.assetsPickSuccess);
  };

  const handleQuickApplyAsset = (assetId: string): void => {
    if (
      readOnly ||
      selected === undefined ||
      selected.source === 'system' ||
      pickableSlot?.kind !== 'assets'
    )
      return;
    const cur = selected.bindings[pickableSlot.input.name];
    const currentIds = cur?.type === 'assets' ? cur.assetIds : [];
    const nextIds = currentIds.includes(assetId)
      ? currentIds.filter((id) => id !== assetId)
      : [...currentIds, assetId];
    const nextBlock = updateBlockBinding(selected, pickableSlot.input.name, {
      type: 'assets',
      assetIds: nextIds,
    });
    update({
      ...layout,
      blocks: layout.blocks.map((b) => (b.instanceId === nextBlock.instanceId ? nextBlock : b)),
    });
    setAssetPickNotice(bt.assetsPickSuccess);
  };

  // 左栏 4 无框页签内容：页面 / 模板 / 顺序 / 素材
  const leftPagesTabContent = (
    <div className="psb-builder-pages-tab" data-psb="builder-left-pages">
      <div className="psb-builder-pages-tab-actions">
        {props.client !== undefined ? (
          <button
            className="psb-button psb-button--secondary psb-button--sm"
            data-psb="builder-create-page"
            disabled={readOnly}
            onClick={() => setCreatePageOpen(true)}
            type="button"
          >
            + {bt.topbarCreatePage}
          </button>
        ) : null}
      </div>
      {pageTreeAlert === null ? null : <InlineAlert title={pageTreeAlert} tone="danger" />}

      <div className="psb-builder-tree-sec">
        <div className="psb-builder-tree-head">
          <span>{bt.sectionNavPages}</span>
          <span>{navPages.length}</span>
        </div>
        {navPages.length === 0 ? (
          <p className="psb-builder-hint">{bt.emptyNavTree}</p>
        ) : (
          <ul className="psb-builder-page-list">
            {navPages.map((p) => {
              const current = p.id === props.options.pageId;
              const isHome = p.kind === 'home';
              return (
                <li className="psb-builder-tree-row" data-current={current} key={p.id}>
                  <a
                    className="psb-builder-page-link"
                    data-current={current}
                    href={pageEditorHash(p.id)}
                  >
                    <span className="psb-builder-tree-title">
                      {isHome ? '⌂ ' : ''}
                      {p.title}
                    </span>
                  </a>
                  <div className="psb-builder-tree-ops">
                    {!isHome &&
                    canOfferSetHome(p, props.options.pages) &&
                    props.onSetHomePage !== undefined ? (
                      <button
                        className="psb-button psb-button--subtle psb-button--sm"
                        disabled={readOnly || pageTreeBusy}
                        onClick={() => setConfirmHomeTarget(p)}
                        title={bt.setHomeAction}
                        type="button"
                      >
                        {bt.homeTag}
                      </button>
                    ) : null}
                    {!isHome && props.onToggleNav !== undefined ? (
                      <button
                        className="psb-button psb-button--subtle psb-button--sm"
                        disabled={readOnly || pageTreeBusy}
                        onClick={() => {
                          setPageTreeBusy(true);
                          void props.onToggleNav?.(p, false).finally(() => setPageTreeBusy(false));
                        }}
                        title={bt.removeFromNav}
                        type="button"
                      >
                        −
                      </button>
                    ) : null}
                    {canOfferDeletePage(p) && props.onDeletePage !== undefined ? (
                      <button
                        aria-label={`${bt.deletePageAction} ${p.title}`}
                        className="psb-button psb-button--subtle psb-button--sm"
                        disabled={readOnly || pageTreeBusy}
                        onClick={() => setConfirmDeleteTarget(p)}
                        title={bt.deletePageAction}
                        type="button"
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="psb-builder-tree-sec">
        <div className="psb-builder-tree-head">
          <span>{bt.sectionInnerPages}</span>
          <span>{innerPages.length}</span>
        </div>
        {innerTreeRows.length === 0 ? (
          <p className="psb-builder-hint">{bt.emptyInnerTree}</p>
        ) : (
          <ul className="psb-builder-page-list">
            {innerTreeRows.map(({ page: p, depth }) => {
              const current = p.id === props.options.pageId;
              return (
                <li
                  className="psb-builder-tree-row"
                  data-current={current}
                  data-depth={depth}
                  key={p.id}
                  style={depth > 0 ? { paddingLeft: `${depth * 14}px` } : undefined}
                >
                  <a
                    className="psb-builder-page-link"
                    data-current={current}
                    href={pageEditorHash(p.id)}
                  >
                    <span className="psb-builder-tree-title">
                      {depth > 0 ? '└ ' : ''}
                      {p.title}
                    </span>
                  </a>
                  <div className="psb-builder-tree-ops">
                    {canOfferSetHome(p, props.options.pages) &&
                    props.onSetHomePage !== undefined ? (
                      <button
                        className="psb-button psb-button--subtle psb-button--sm"
                        disabled={readOnly || pageTreeBusy}
                        onClick={() => setConfirmHomeTarget(p)}
                        title={bt.setHomeAction}
                        type="button"
                      >
                        {bt.homeTag}
                      </button>
                    ) : null}
                    {props.onToggleNav !== undefined ? (
                      <button
                        className="psb-button psb-button--subtle psb-button--sm"
                        disabled={readOnly || pageTreeBusy}
                        onClick={() => {
                          setPageTreeBusy(true);
                          void props.onToggleNav?.(p, true).finally(() => setPageTreeBusy(false));
                        }}
                        title={bt.addToNav}
                        type="button"
                      >
                        +
                      </button>
                    ) : null}
                    {canOfferDeletePage(p) && props.onDeletePage !== undefined ? (
                      <button
                        aria-label={`${bt.deletePageAction} ${p.title}`}
                        className="psb-button psb-button--subtle psb-button--sm"
                        disabled={readOnly || pageTreeBusy}
                        onClick={() => setConfirmDeleteTarget(p)}
                        title={bt.deletePageAction}
                        type="button"
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {detailPresetPage === null ? null : (
        <div className="psb-builder-tree-sec">
          <div className="psb-builder-tree-head">
            <span>{bt.sectionDetailPreset}</span>
          </div>
          <a
            className="psb-builder-page-link"
            data-current={detailPresetPage.id === props.options.pageId}
            href={pageEditorHash(detailPresetPage.id)}
          >
            {detailPresetPage.title}
          </a>
        </div>
      )}

      {props.onSiteFooterSave !== undefined ? (
        <details className="psb-builder-footer-box">
          <summary>{bt.topbarSiteFooter}</summary>
          <div className="psb-block-field">
            <label htmlFor="builder-site-footer-input">{bt.footerSummaryLabel}</label>
            <input
              id="builder-site-footer-input"
              disabled={readOnly || pageTreeBusy}
              onChange={(event) => setFooterDraftOverride(event.target.value)}
              placeholder={bt.footerPlaceholder}
              value={footerDraft}
            />
            <button
              className="psb-button psb-button--secondary psb-button--sm"
              disabled={readOnly || pageTreeBusy}
              onClick={() => {
                setPageTreeBusy(true);
                setFooterNote(null);
                const nextFooter = {
                  ...(props.site?.footer ?? {}),
                  [props.options.locale]: footerDraft,
                };
                void props.onSiteFooterSave?.(nextFooter).then((ok) => {
                  setPageTreeBusy(false);
                  if (ok) setFooterDraftOverride(null);
                  setFooterNote(ok ? bt.footerSaved : pageMsg.pageSettings.writeFailed);
                });
              }}
              type="button"
            >
              {bt.footerSave}
            </button>
            {footerNote === null ? null : (
              <span className="psb-builder-hint" role="status">
                {footerNote}
              </span>
            )}
          </div>
        </details>
      ) : null}
    </div>
  );

  const leftTemplatesTabContent = (
    <div className="psb-builder-templates-tab">
      {props.catalogStatus === 'ready' ? null : (
        <p
          className="psb-builder-catalog-status"
          role={props.catalogStatus === 'failed' ? 'alert' : 'status'}
        >
          {props.catalogStatus === 'failed' ? text.failed : text.loading}
        </p>
      )}

      {props.client !== undefined ? (
        <div className="psb-builder-swap-trigger">
          <button
            className="psb-button psb-button--secondary psb-button--sm"
            data-psb="builder-open-template-swap"
            disabled={readOnly}
            onClick={() => setSwapDialogOpen(true)}
            type="button"
          >
            {ui.templateSwapTitle}
          </button>
        </div>
      ) : null}

      <div className="psb-builder-left-section">
        <BlockLibrary
          blocks={props.blocks}
          disabled={readOnly}
          locale={props.options.locale}
          {...(props.projectBlockDiagnostics === undefined
            ? {}
            : { projectBlockDiagnostics: props.projectBlockDiagnostics })}
          selectedBlockTitle={selectedBlockTitle}
          onInsert={(block, variantId) => {
            if (readOnly) return;
            const chosenVariant = variantId ?? block.manifest.variants[0]?.id;
            if (!chosenVariant) return;
            const next = appendBlock(layout, block, chosenVariant, newBlockId);
            update(next);
            selectBlock(next.blocks.at(-1)?.instanceId ?? null);
          }}
          onReplace={(block, variantId) => {
            if (readOnly || selected === undefined) return;
            if (selected.source === 'system') return;
            const replaced = replaceBlock(selected, block, variantId);
            update({
              ...layout,
              blocks: layout.blocks.map((entry) =>
                entry.instanceId === replaced.instanceId ? replaced : entry,
              ),
            });
            selectBlock(replaced.instanceId);
          }}
        />
      </div>

      <div className="psb-builder-left-section">
        <CompositionPicker
          compositions={props.compositions}
          locale={props.options.locale}
          disabled={readOnly}
          blockCount={layout.blocks.length}
          currentBlocks={layout.blocks.map((block) => block.blockId + ' / ' + block.variantId)}
          onInstall={(composition, replace) => {
            if (readOnly) return;
            const next = installComposition(
              replace ? { ...layout, blocks: [] } : layout,
              composition,
              props.blocks,
              newBlockId,
            );
            update(next);
            setRemoved(null);
            selectBlock(next.blocks[0]?.instanceId ?? null);
          }}
        />
      </div>
    </div>
  );

  const leftOrderTabContent = (
    <div className="psb-builder-left-section">
      <BlockList
        blocks={layout.blocks}
        manifests={props.blocks}
        locale={props.options.locale}
        disabled={readOnly}
        selectedId={selectedId}
        onSelect={(id) => selectBlock(id)}
        onMove={(from, to) => {
          if (!readOnly) update({ ...layout, blocks: moveBlock(layout.blocks, from, to) });
        }}
        onDuplicate={(index) => {
          if (readOnly) return;
          const source = layout.blocks[index];
          if (!source) return;
          const clone = structuredClone(source);
          clone.instanceId = newBlockId();
          const nextBlocks = [...layout.blocks];
          nextBlocks.splice(index + 1, 0, clone);
          update({ ...layout, blocks: nextBlocks });
          selectBlock(clone.instanceId);
        }}
        onRemove={(index) => {
          if (readOnly) return;
          const block = layout.blocks[index];
          if (!block) return;
          setRemoved({ block, index });
          requestAnimationFrame(() => document.getElementById('block-undo-delete')?.focus());
          update({
            ...layout,
            blocks: layout.blocks.filter((_, position) => position !== index),
          });
          selectBlock(
            layout.blocks[index + 1]?.instanceId ?? layout.blocks[index - 1]?.instanceId ?? null,
          );
        }}
      />
      {removed === null ? null : (
        <button
          className="psb-button psb-button--primary psb-button--sm psb-builder-undo-btn"
          disabled={readOnly}
          id="block-undo-delete"
          type="button"
          onClick={() => {
            if (readOnly) return;
            const blocks = [...layout.blocks];
            blocks.splice(Math.min(removed.index, blocks.length), 0, removed.block);
            update({ ...layout, blocks });
            selectBlock(removed.block.instanceId);
            requestAnimationFrame(() =>
              document.getElementById('block-row-' + removed.block.instanceId)?.focus(),
            );
            setRemoved(null);
          }}
        >
          {text.undo}
        </button>
      )}
    </div>
  );

  const leftAssetsTabContent = (
    <div className="psb-builder-assets-tab" data-psb="builder-left-assets">
      <div className="psb-builder-assets-head">
        <strong>{bt.assetsPanelTitle}</strong>
        <a className="psb-builder-hint-link" href="#/library">
          {bt.assetsGoLibrary}
        </a>
      </div>
      <p className="psb-builder-hint">
        {pickableSlot !== null
          ? formatBoardMsg(bt.assetsPanelTargetSlot, {
              slot: friendlyFieldLabel(
                pickableSlot.input.name,
                undefined,
                props.options.locale,
                pickableSlot.input.name,
              ),
            })
          : bt.assetsPanelNoSlot}
      </p>
      {assetPickNotice === null ? null : (
        <p className="psb-builder-hint" role="status">
          {assetPickNotice}
        </p>
      )}
      <div className="psb-builder-assets-section">
        <span className="psb-builder-tree-head">
          {formatBoardMsg(bt.assetsWorksHeading, { count: props.options.works.length })}
        </span>
        <div className="psb-builder-thumb-grid">
          {props.options.works.slice(0, 32).map((w) => {
            const cur =
              selected && pickableSlot?.kind === 'works'
                ? selected.bindings[pickableSlot.input.name]
                : undefined;
            const isPicked = cur?.type === 'works' && cur.workIds.includes(w.id);
            return (
              <button
                aria-pressed={isPicked}
                className={`psb-builder-thumb-card${isPicked ? ' is-picked' : ''}`}
                disabled={readOnly || pickableSlot?.kind !== 'works'}
                key={w.id}
                onClick={() => handleQuickApplyWork(w.id)}
                title={w.title}
                type="button"
              >
                <span className="psb-builder-thumb-img">
                  <AssetMiniThumb alt={w.title} assetId={w.coverAssetId} />
                </span>
                <span className="psb-builder-thumb-title">{w.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="psb-builder-assets-section">
        <span className="psb-builder-tree-head">
          {formatBoardMsg(bt.assetsImagesHeading, { count: props.options.assets.length })}
        </span>
        <div className="psb-builder-thumb-grid">
          {props.options.assets.slice(0, 32).map((a) => {
            const cur =
              selected && pickableSlot?.kind === 'assets'
                ? selected.bindings[pickableSlot.input.name]
                : undefined;
            const isPicked = cur?.type === 'assets' && cur.assetIds.includes(a.id);
            return (
              <button
                aria-pressed={isPicked}
                className={`psb-builder-thumb-card${isPicked ? ' is-picked' : ''}`}
                disabled={readOnly || pickableSlot?.kind !== 'assets'}
                key={a.id}
                onClick={() => handleQuickApplyAsset(a.id)}
                title={a.title || a.path}
                type="button"
              >
                <span className="psb-builder-thumb-img">
                  <AssetMiniThumb alt={a.title || a.path} assetId={a.id} />
                </span>
                <span className="psb-builder-thumb-title">{a.title || a.path}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const leftPanelContent = (
    <div className="psb-builder-left-shell">
      <div
        aria-label={bt.leftTabNavLabel}
        className="psb-panel-tabs psb-left-panel-tabs"
        data-psb="builder-left-tabs"
        role="tablist"
      >
        {(
          [
            { id: 'pages' as const, label: bt.leftTabPages },
            { id: 'templates' as const, label: bt.leftTabTemplates },
            { id: 'order' as const, label: `${bt.leftTabOrder} (${layout.blocks.length})` },
            { id: 'assets' as const, label: bt.leftTabAssets },
          ] as const
        ).map((tab) => (
          <button
            aria-selected={leftTab === tab.id}
            className="psb-panel-tab"
            data-psb={`builder-left-tab-${tab.id}`}
            key={tab.id}
            onClick={() => setLeftTab(tab.id)}
            role="tab"
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="psb-builder-left-scroll">
        {leftTab === 'pages'
          ? leftPagesTabContent
          : leftTab === 'templates'
            ? leftTemplatesTabContent
            : leftTab === 'order'
              ? leftOrderTabContent
              : leftAssetsTabContent}
      </div>
    </div>
  );

  const pageSettingsPanel = (
    <div className="psb-builder-page-settings-tab" data-psb="builder-page-settings">
      <div className="psb-block-field">
        <label htmlFor="page-editor-intro">{text.intro}</label>
        {locales.length > 1 ? (
          <div className="psb-builder-locale-pills">
            {locales.map((loc) => (
              <button
                aria-pressed={introLocale === loc}
                className="psb-button psb-button--subtle psb-button--sm"
                key={loc}
                onClick={() => setActiveIntroLocale(loc)}
                type="button"
              >
                {loc}
              </button>
            ))}
          </div>
        ) : null}
        <textarea
          disabled={readOnly}
          id="page-editor-intro"
          value={activeIntroText}
          onChange={(event) => {
            if (readOnly) return;
            const val = event.target.value;
            if (introLocale === props.options.locale) {
              onDraftChange({ ...draft, intro: val });
            } else if (props.onIntroLocaleChange !== undefined) {
              props.onIntroLocaleChange(introLocale, val);
            } else {
              onDraftChange({
                ...draft,
                introLocales: { ...draft.introLocales, [introLocale]: val },
              });
            }
          }}
        />
      </div>

      <div className="psb-block-field">
        <Switch
          checked={draft.withdrawn}
          disabled={readOnly}
          label={text.withdrawn}
          onCheckedChange={(checked) => {
            if (!readOnly) onDraftChange({ ...draft, withdrawn: checked });
          }}
        />
      </div>

      <div className="psb-block-field">
        <span className="psb-builder-field-label">{ui.pageHeadingLabel}</span>
        <SegmentedControl<PageHeadingModeView>
          label={ui.pageHeadingLabel}
          value={layout.pageHeading ?? 'auto'}
          options={[
            { value: 'auto', label: ui.pageHeadingAuto },
            { value: 'show', label: ui.pageHeadingShow },
            { value: 'hide', label: ui.pageHeadingHide },
          ]}
          onChange={(nextMode) => {
            if (!readOnly) update({ ...layout, pageHeading: nextMode });
          }}
        />
        {headingAdvisories.map((msg, idx) => (
          <InlineAlert key={idx} tone="warning">
            {msg}
          </InlineAlert>
        ))}
      </div>

      <div className="psb-block-field">
        <span className="psb-builder-field-label">{ui.chromeHeading}</span>
        <div className="psb-builder-chrome-grid">
          <label>
            <span>{ui.chromeNav}</span>
            <select
              disabled={readOnly}
              value={layout.chrome.navigation}
              onChange={(event) =>
                update({
                  ...layout,
                  chrome: {
                    ...layout.chrome,
                    navigation: event.target.value as 'auto' | 'neutral',
                  },
                })
              }
            >
              <option value="auto">{ui.chromeAuto}</option>
              <option value="neutral">{ui.chromeNeutral}</option>
            </select>
          </label>
          <label>
            <span>{ui.chromeFooter}</span>
            <select
              disabled={readOnly}
              value={layout.chrome.footer}
              onChange={(event) =>
                update({
                  ...layout,
                  chrome: {
                    ...layout.chrome,
                    footer: event.target.value as 'auto' | 'neutral',
                  },
                })
              }
            >
              <option value="auto">{ui.chromeAuto}</option>
              <option value="neutral">{ui.chromeNeutral}</option>
            </select>
          </label>
        </div>
      </div>

      {props.onPageStructureChange === undefined ? null : (
        <div className="psb-block-field">
          <label htmlFor="builder-page-parent">{pageMsg.pageSettings.parentLabel}</label>
          <select
            id="builder-page-parent"
            disabled={readOnly || settingsBusy}
            value={selfPage?.parentId ?? ''}
            onChange={(event) => {
              const val = event.target.value;
              setSettingsBusy(true);
              setSettingsNote(null);
              void props
                .onPageStructureChange?.({ parentId: val === '' ? null : val })
                .then((res) => {
                  setSettingsBusy(false);
                  setSettingsNote(
                    res.ok ? pageMsg.pageSettings.structureSaved : pageMsg.pageSettings.writeFailed,
                  );
                });
            }}
          >
            <option value="">{pageMsg.pageSettings.parentRoot}</option>
            {parentOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <div className="psb-inline-row">
            <button
              className="psb-button psb-button--subtle psb-button--sm"
              disabled={readOnly || settingsBusy || siblingUpOrder === null}
              onClick={() => {
                if (siblingUpOrder === null) return;
                setSettingsBusy(true);
                void props.onPageStructureChange?.({ order: siblingUpOrder }).then((res) => {
                  setSettingsBusy(false);
                  setSettingsNote(
                    res.ok ? pageMsg.pageSettings.structureSaved : pageMsg.pageSettings.writeFailed,
                  );
                });
              }}
              type="button"
            >
              {pageMsg.pageSettings.siblingMoveUp}
            </button>
            <button
              className="psb-button psb-button--subtle psb-button--sm"
              disabled={readOnly || settingsBusy || siblingDownOrder === null}
              onClick={() => {
                if (siblingDownOrder === null) return;
                setSettingsBusy(true);
                void props.onPageStructureChange?.({ order: siblingDownOrder }).then((res) => {
                  setSettingsBusy(false);
                  setSettingsNote(
                    res.ok ? pageMsg.pageSettings.structureSaved : pageMsg.pageSettings.writeFailed,
                  );
                });
              }}
              type="button"
            >
              {pageMsg.pageSettings.siblingMoveDown}
            </button>
          </div>
        </div>
      )}

      {props.onPageAddressSave === undefined || props.pageAddresses === undefined ? null : (
        <div className="psb-block-field">
          <span className="psb-builder-field-label">{pageMsg.pageSettings.addressSection}</span>
          {locales.map((loc) => {
            const savedAddr = props.pageAddresses?.[loc] ?? '';
            const currentAddr = addressDrafts[loc] ?? savedAddr;
            const changed = currentAddr !== savedAddr;
            return (
              <div className="psb-builder-address-inline" key={loc}>
                <AddressInput
                  disabled={readOnly || settingsBusy}
                  onChange={(val) => setAddressDrafts((prev) => ({ ...prev, [loc]: val }))}
                  value={currentAddr}
                />
                <button
                  className="psb-button psb-button--secondary psb-button--sm"
                  disabled={readOnly || settingsBusy || !changed}
                  onClick={() => {
                    setSettingsBusy(true);
                    void props.onPageAddressSave?.(loc, currentAddr).then((res) => {
                      setSettingsBusy(false);
                      if (res.ok) {
                        setAddressDrafts((prev) => {
                          const next = { ...prev };
                          delete next[loc];
                          return next;
                        });
                        setSettingsNote(pageMsg.pageSettings.addressSaved);
                      } else {
                        setSettingsNote(pageMsg.pageSettings.writeFailed);
                      }
                    });
                  }}
                  type="button"
                >
                  {pageMsg.pageSettings.addressSave}
                </button>
              </div>
            );
          })}
          {settingsNote === null ? null : (
            <p className="psb-builder-hint" role="status">
              {settingsNote}
            </p>
          )}
        </div>
      )}

      {props.onExport === undefined ? null : (
        <form
          className="psb-builder-export-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!readOnly) void props.onExport?.(exportName).then(setExported);
          }}
        >
          <label>
            {text.exportName}
            <input
              disabled={readOnly}
              value={exportName}
              required
              onChange={(event) => setExportName(event.target.value)}
            />
          </label>
          <button
            className="psb-button psb-button--secondary psb-button--sm"
            type="submit"
            disabled={readOnly || layout.blocks.length === 0}
          >
            {text.export}
          </button>
          {exported === null ? null : <p role="status">{exported ? text.exported : text.failed}</p>}
        </form>
      )}
    </div>
  );

  const inspectorPanelContent = (
    <div className="psb-builder-inspector-inner">
      <div className="psb-inspector-page-bar">
        <label htmlFor="page-editor-title">{text.title}</label>
        <input
          id="page-editor-title"
          className="psb-input"
          disabled={readOnly}
          value={draft.title}
          onChange={(event) => {
            if (!readOnly) props.onDraftChange({ ...draft, title: event.target.value });
          }}
        />
      </div>
      <Tabs
        label={text.inspector}
        variant="underline"
        value={inspectorTab}
        onValueChange={(next) => setInspectorTab(next as InspectorTabId)}
        items={[
          {
            value: 'theme',
            label: ui.tabTheme,
            content:
              props.onSiteThemeChange === undefined ? (
                <p className="psb-builder-hint">{ui.themeUnavailable}</p>
              ) : (
                <SiteThemePanel
                  compact
                  disabled={readOnly}
                  onChange={(nextTheme) => {
                    if (!readOnly) props.onSiteThemeChange?.(nextTheme);
                  }}
                  value={props.siteTheme}
                />
              ),
          },
          {
            value: 'block',
            label: ui.tabBlock,
            content:
              selected?.source === 'design' || selected?.source === 'project' ? (
                <BlockInspector
                  key={selected.instanceId}
                  block={selected}
                  disabled={readOnly}
                  manifest={selectedManifest}
                  manifests={props.blocks}
                  options={{ ...props.options, blocks: layout.blocks }}
                  pageHeading={layout.pageHeading ?? 'auto'}
                  onPageHeadingChange={(nextHeading) =>
                    update({ ...layout, pageHeading: nextHeading })
                  }
                  focusRequestNonce={focusRequestNonce}
                  {...(props.fallbackDigests?.[selected.instanceId] === undefined
                    ? {}
                    : { fallbackDigests: props.fallbackDigests[selected.instanceId] })}
                  onChange={(block) =>
                    update({
                      ...layout,
                      blocks: layout.blocks.map((entry) =>
                        entry.instanceId === block.instanceId ? block : entry,
                      ),
                    })
                  }
                />
              ) : (
                <div className="psb-inspector-empty">
                  <p>{selected === undefined ? ui.selectBlockHint : text.legacy}</p>
                  <button
                    className="psb-button psb-button--secondary psb-button--sm"
                    onClick={() => setInspectorTab('page')}
                    type="button"
                  >
                    {ui.goPageSettings}
                  </button>
                </div>
              ),
          },
          {
            value: 'page',
            label: ui.tabPage,
            content: pageSettingsPanel,
          },
        ]}
      />
    </div>
  );

  // 设备比例缩放计算：保证 1100×800 下 1440px 桌面按容器等比缩放呈现
  const logicalDevicePx = DEVICE_LOGICAL_WIDTH[device];
  const stageAvailablePx = stageWidthPx > 0 ? Math.max(260, stageWidthPx - 32) : 0;
  const deviceScale =
    stageAvailablePx > 0 && logicalDevicePx > stageAvailablePx
      ? Math.max(0.28, stageAvailablePx / logicalDevicePx)
      : 1;
  const scalePercent = Math.round(deviceScale * 100);

  const renderScaledPreviewFrame = (): ReactElement => {
    const scaled = deviceScale < 0.999;
    const frameHeightPx = device === 'desktop' ? 900 : device === 'tablet' ? 840 : 720;
    return (
      <div className="psb-builder-stage-frame-wrap">
        {scaled ? (
          <div className="psb-builder-scale-chip" role="note">
            <span>{formatBoardMsg(bt.previewScaleNote, { width: logicalDevicePx })}</span>
            <span>{scalePercent}%</span>
          </div>
        ) : null}
        <div
          className="psb-builder-stage-scaler"
          style={
            scaled
              ? {
                  width: `${Math.floor(logicalDevicePx * deviceScale)}px`,
                  height: `${Math.ceil(frameHeightPx * deviceScale)}px`,
                }
              : undefined
          }
        >
          <div
            className="psb-builder-stage-device"
            data-device={device}
            style={
              {
                width: `${logicalDevicePx}px`,
                '--psb-stage-width': `${logicalDevicePx}px`,
                '--psb-stage-frame-height': `${frameHeightPx}px`,
                ...(scaled
                  ? {
                      transform: `scale(${deviceScale.toFixed(4)})`,
                      transformOrigin: 'top left',
                    }
                  : {}),
              } as CSSProperties
            }
          >
            {props.preview}
          </div>
        </div>
      </div>
    );
  };

  const structureCardsStage = (
    <div className="psb-stage-cards-wrap" data-psb="builder-structure-cards">
      {layout.blocks.length === 0 ? (
        <div className="psb-stage-empty">
          <p>{text.emptyPage}</p>
          <p className="psb-builder-hint">{ui.structureCardAddHint}</p>
        </div>
      ) : (
        <ol className="psb-stage-cards-list">
          {layout.blocks.map((block, index) => {
            const manifest = catalogBlockForInstance(props.blocks, block);
            const title =
              manifest === undefined
                ? block.blockId
                : localizedName(manifest.manifest.name, props.options.locale);
            const isSelected = block.instanceId === selectedId;
            return (
              <li
                key={block.instanceId}
                className={isSelected ? 'psb-stage-card is-selected' : 'psb-stage-card'}
                data-selected={isSelected}
                onClick={() => selectBlock(block.instanceId)}
              >
                <div className="psb-stage-card-head">
                  <span aria-hidden="true" className="psb-stage-card-handle">
                    ⠿
                  </span>
                  <span className="psb-stage-card-num">{String(index + 1).padStart(2, '0')}</span>
                  <strong className="psb-stage-card-title">{title}</strong>
                  <Badge tone={block.source === 'project' ? 'info' : 'neutral'}>
                    {block.source === 'project' ? text.originProject : text.originOfficial}
                  </Badge>
                </div>
                <div className="psb-stage-card-meta">
                  <span>
                    {text.variant}: {block.variantId}
                  </span>
                  {block.source !== 'system' &&
                  block.surface?.tone !== undefined &&
                  block.surface.tone !== 'follow' ? (
                    <span>{text.surfaceTones[block.surface.tone]}</span>
                  ) : null}
                  {block.source !== 'system' &&
                  block.surface?.scrollTransition !== undefined &&
                  block.surface.scrollTransition !== 'none' ? (
                    <span>{text.scrollTransitions[block.surface.scrollTransition]}</span>
                  ) : null}
                </div>
                <div className="psb-stage-card-actions">
                  <button
                    className="psb-button psb-button--subtle psb-button--sm"
                    disabled={readOnly || index === 0}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (!readOnly)
                        update({ ...layout, blocks: moveBlock(layout.blocks, index, index - 1) });
                    }}
                    type="button"
                  >
                    {ui.quickMoveUp}
                  </button>
                  <button
                    className="psb-button psb-button--subtle psb-button--sm"
                    disabled={readOnly || index === layout.blocks.length - 1}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (!readOnly)
                        update({ ...layout, blocks: moveBlock(layout.blocks, index, index + 1) });
                    }}
                    type="button"
                  >
                    {ui.quickMoveDown}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );

  // 顶部 Portal 左区：页标题切换弹层 + 收起/展开按钮（返回链接由 StudioApp secondaryContext 提供，避免重复）
  const portalLeftControls = (
    <div className="psb-builder-top-left-wrap">
      <div className="psb-builder-switcher-wrap">
        <button
          aria-expanded={switcherOpen}
          className="psb-builder-top-btn is-page-pill"
          data-psb="builder-page-switcher"
          onClick={() => setSwitcherOpen((open) => !open)}
          title={bt.topbarSwitcherLabel}
          type="button"
        >
          <span>{draft.title || pageMsg.untitled}</span>
          <span aria-hidden="true">▾</span>
        </button>
        {switcherOpen ? (
          <div className="psb-builder-switcher-popover" role="menu">
            {props.options.pages.map((p) => (
              <a
                className={`psb-builder-switcher-item${p.id === props.options.pageId ? ' is-current' : ''}`}
                href={pageEditorHash(p.id)}
                key={p.id}
                onClick={() => setSwitcherOpen(false)}
                role="menuitem"
              >
                <span>
                  {p.kind === 'home' ? '⌂ ' : ''}
                  {p.title}
                </span>
                {p.id === props.options.pageId ? (
                  <span className="psb-builder-hint">{bt.editCurrentTag}</span>
                ) : null}
              </a>
            ))}
          </div>
        ) : null}
      </div>
      {narrowViewport ? null : (
        <div className="psb-builder-top-collapse-group">
          <button
            aria-label={bt.topbarToggleLeft}
            aria-pressed={!leftCollapsed}
            className="psb-builder-top-icon-btn"
            data-psb="builder-toggle-left"
            onClick={() => setLeftCollapsed((prev) => !prev)}
            title={bt.topbarToggleLeft}
            type="button"
          >
            ◧
          </button>
          <button
            aria-label={bt.topbarToggleRight}
            aria-pressed={!rightCollapsed}
            className="psb-builder-top-icon-btn"
            data-psb="builder-toggle-right"
            onClick={() => setRightCollapsed((prev) => !prev)}
            title={bt.topbarToggleRight}
            type="button"
          >
            ◨
          </button>
        </div>
      )}
    </div>
  );

  // 顶部 Portal 中区：编辑视图切换 + 设备宽度 + 全站外观快捷入口
  const portalCenterControls = (
    <div className="psb-builder-top-center-wrap">
      <div className="psb-builder-mode-group" role="group" aria-label={pageMsg.builder.modeLabel}>
        <button
          aria-pressed={mode === 'split'}
          className="psb-segmented-option"
          onClick={() => setMode('split')}
          type="button"
        >
          {ui.modeSplit}
        </button>
        <button
          aria-label={text.editing}
          aria-pressed={mode === 'edit'}
          className="psb-segmented-option"
          onClick={() => setMode('edit')}
          type="button"
        >
          {ui.modeCards}
        </button>
        <button
          aria-label={text.preview}
          aria-pressed={mode === 'preview'}
          className="psb-segmented-option"
          onClick={() => setMode('preview')}
          type="button"
        >
          {ui.modePreview}
        </button>
      </div>
      {mode === 'edit' ? null : (
        <SegmentedControl<BuilderDeviceWidth>
          label={ui.deviceLabel}
          value={device}
          options={[
            { value: 'desktop', label: ui.deviceDesktop },
            { value: 'tablet', label: ui.deviceTablet },
            { value: 'mobile', label: ui.deviceMobile },
          ]}
          onChange={setDevice}
        />
      )}
      <button
        aria-pressed={!rightCollapsed && inspectorTab === 'theme'}
        className="psb-builder-top-btn"
        data-psb="builder-theme-shortcut"
        onClick={() => {
          setInspectorTab('theme');
          setRightCollapsed(false);
          if (narrowViewport) setInspectorOpen(true);
        }}
        type="button"
      >
        {bt.topbarThemeShortcut}
      </button>
    </div>
  );

  return (
    <section
      className="psb-block-editor"
      data-readonly={readOnly ? 'true' : undefined}
      data-testid="block-editor"
    >
      <TopbarPortal
        center={portalCenterControls}
        left={portalLeftControls}
        fallback={
          <div className="psb-builder-modebar" data-psb="builder-modebar">
            <div className="psb-builder-modebar-left">
              <a className="psb-builder-top-btn" href={routeToHash('pages')}>
                ← {bt.topbarBackToPages}
              </a>
              <h1 className="psb-builder-page-heading">{draft.title || pageMsg.untitled}</h1>
              {portalCenterControls}
            </div>
          </div>
        }
      />

      {/* 统一工作台动作条：窄屏抽屉按钮 + 保存状态（SaveDock 对齐） */}
      <div className="psb-builder-subbar">
        <div className="psb-builder-subbar-left">
          {narrowViewport && mode !== 'preview' ? (
            <div className="psb-builder-narrow-actions">
              <button
                type="button"
                className="psb-button psb-button--secondary psb-button--sm"
                data-testid="builder-open-structure"
                onClick={() => setStructureOpen(true)}
              >
                {ui.openStructure}
              </button>
              <button
                type="button"
                className="psb-button psb-button--secondary psb-button--sm"
                data-testid="builder-open-inspector"
                onClick={() => setInspectorOpen(true)}
              >
                {ui.openInspector}
              </button>
            </div>
          ) : (
            <span className="psb-builder-subbar-title">
              {draft.title || pageMsg.untitled} · {layout.blocks.length} {text.blocks}
            </span>
          )}
        </div>
        <div className="psb-builder-modebar-right">
          <span className="psb-builder-save-status" role="status">
            {props.state.saving ? text.saving : dirty ? text.dirty : text.saved}
          </span>
          <button
            className={
              dirty && !readOnly
                ? 'psb-button psb-button--primary psb-button--sm'
                : 'psb-button psb-button--subtle psb-button--sm'
            }
            type="button"
            onClick={() => {
              if (!readOnly) props.onSave();
            }}
            disabled={readOnly || !dirty || props.state.saving}
          >
            {props.state.saving ? text.saving : text.save}
          </button>
        </div>
      </div>

      {readOnly ? (
        <div className="psb-builder-lock-wrap">
          <ReadOnlyBanner reason={`${bt.readOnlyBannerTitle}：${bt.readOnlyBannerDetail}`} />
        </div>
      ) : null}

      {props.state.outcome?.kind === 'failed' || diagnostics.length > 0 ? (
        <div className="psb-builder-diagnostics-alert" role="alert">
          <InlineAlert
            title={
              text.failed +
              (props.state.outcome?.kind === 'failed'
                ? ' (' + props.state.outcome.errorKind + ')'
                : '')
            }
            tone="danger"
          >
            <div className="psb-builder-diagnostics-list">
              {diagnostics.map((diagnostic, index) => {
                const instanceId = diagnostic.params['instanceId'];
                const inputName = diagnostic.params['inputName'];
                if (
                  typeof instanceId !== 'string' ||
                  !layout.blocks.some((block) => block.instanceId === instanceId)
                ) {
                  return <p key={index}>{diagnosticMessage(diagnostic)}</p>;
                }
                return (
                  <button
                    className="psb-button psb-button--secondary psb-button--sm"
                    type="button"
                    key={index}
                    data-testid="block-diagnostic"
                    onClick={() => {
                      selectAndFocus(
                        instanceId,
                        typeof inputName === 'string' ? inputName : undefined,
                      );
                    }}
                  >
                    {diagnosticMessage(diagnostic)}
                  </button>
                );
              })}
            </div>
          </InlineAlert>
        </div>
      ) : null}

      {mode === 'preview' ? (
        <div className="psb-builder-full-preview" data-psb="builder-stage" ref={fullPreviewRef}>
          {renderScaledPreviewFrame()}
        </div>
      ) : (
        <div
          className="psb-builder-workbench"
          data-left-collapsed={leftCollapsed ? 'true' : undefined}
          data-narrow={narrowViewport ? 'true' : undefined}
          data-right-collapsed={rightCollapsed ? 'true' : undefined}
        >
          {/* Left Panel: 4 Borderless Tabs */}
          {narrowViewport || leftCollapsed ? null : (
            <aside className="psb-builder-left-panel" data-psb="builder-left-panel">
              {leftPanelContent}
            </aside>
          )}

          {/* Center Darkroom Stage */}
          <main className="psb-builder-stage" data-psb="builder-stage" ref={stageRef}>
            {mode === 'split' ? renderScaledPreviewFrame() : structureCardsStage}
          </main>

          {/* Right Inspector */}
          {narrowViewport || rightCollapsed ? null : (
            <aside className="psb-builder-inspector-pane" data-psb="builder-inspector">
              {inspectorPanelContent}
            </aside>
          )}
        </div>
      )}

      {narrowViewport ? (
        <>
          <SideDialog
            closeLabel={pageMsg.builder.narrowClose}
            dataPsb="builder-structure-drawer"
            onClose={() => setStructureOpen(false)}
            open={structureOpen}
            title={pageMsg.builder.structureDrawerTitle}
          >
            {leftPanelContent}
          </SideDialog>
          <SideDialog
            closeLabel={pageMsg.builder.narrowClose}
            dataPsb="builder-inspector-drawer"
            onClose={() => setInspectorOpen(false)}
            open={inspectorOpen}
            title={text.inspector}
          >
            {inspectorPanelContent}
          </SideDialog>
        </>
      ) : null}

      {props.client !== undefined ? (
        <PageCreateWizard
          addresses={props.allAddresses ?? {}}
          client={props.client}
          onClose={() => setCreatePageOpen(false)}
          onCreated={(id) => {
            props.onPagesUpdated?.();
            if (typeof window !== 'undefined') {
              window.location.hash = pageEditorHash(id);
            }
          }}
          open={createPageOpen}
          pages={props.options.pages}
          {...(props.schemaVersion === undefined ? {} : { schemaVersion: props.schemaVersion })}
          sourceLocale={props.options.locale}
        />
      ) : null}

      {props.client !== undefined && swapDialogOpen ? (
        <SideDialog
          closeLabel={text.cancel}
          dataPsb="builder-template-swap-dialog"
          onClose={() => setSwapDialogOpen(false)}
          open={swapDialogOpen}
          title={ui.templateSwapTitle}
        >
          <TemplateSwapCard
            client={props.client}
            lang={props.options.locale}
            onRebuildPreview={() => {
              props.onPagesUpdated?.();
              props.onBuild();
            }}
            pages={props.options.pages}
          />
        </SideDialog>
      ) : null}

      <ConfirmDialog
        cancelLabel={text.cancel}
        confirmLabel={bt.setHomeConfirmOk}
        message={
          confirmHomeTarget === null
            ? ''
            : formatBoardMsg(bt.setHomeConfirmBody, { title: confirmHomeTarget.title })
        }
        onCancel={() => setConfirmHomeTarget(null)}
        onConfirm={() => {
          const target = confirmHomeTarget;
          setConfirmHomeTarget(null);
          if (target === null || props.onSetHomePage === undefined) return;
          setPageTreeBusy(true);
          setPageTreeAlert(null);
          void props.onSetHomePage(target.id).then((ok) => {
            setPageTreeBusy(false);
            if (!ok) setPageTreeAlert(pageMsg.setHomeFailed);
          });
        }}
        open={confirmHomeTarget !== null}
        title={bt.setHomeConfirmTitle}
      />

      <ConfirmDialog
        cancelLabel={text.cancel}
        confirmLabel={bt.deletePageConfirmOk}
        message={
          confirmDeleteTarget === null
            ? ''
            : formatBoardMsg(bt.deletePageConfirmBody, { title: confirmDeleteTarget.title })
        }
        onCancel={() => setConfirmDeleteTarget(null)}
        onConfirm={() => {
          const target = confirmDeleteTarget;
          setConfirmDeleteTarget(null);
          if (target === null || props.onDeletePage === undefined) return;
          setPageTreeBusy(true);
          setPageTreeAlert(null);
          void props.onDeletePage(target.id).then((ok) => {
            setPageTreeBusy(false);
            if (!ok) {
              setPageTreeAlert(bt.deletePageFailed);
              return;
            }
            if (target.id === props.options.pageId && typeof window !== 'undefined') {
              window.location.hash = routeToHash('pages');
            }
          });
        }}
        open={confirmDeleteTarget !== null}
        title={bt.deletePageConfirmTitle}
        tone="danger"
      />
    </section>
  );
}
