import { catalogBlockForInstance } from './block-editor-model.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import type { PageLayout } from '@psb/core-schema';
import {
  AddressInput,
  Badge,
  InlineAlert,
  SegmentedControl,
  SideDialog,
  Switch,
  Tabs,
} from '@psb/ui-kit';
import type { AppDiagnostic, PageHeadingModeView, SiteThemeView } from '../../data/types.js';
import { BEFORE_ROUTE_CHANGE } from '../../app/router.js';
import { messages, uiLanguage } from '../../app/messages.js';
import { diagnosticMessage } from '../../data/mapping.js';
import { SiteThemePanel } from '../../components/SiteThemePanel.js';
import { BlockLibrary } from './BlockLibrary.js';
import { BlockList } from './BlockList.js';
import { BlockInspector } from './BlockInspector.js';
import type { BindingOptions } from './BlockInspector.js';
import { CompositionPicker } from './CompositionPicker.js';
import { appendBlock, installComposition, moveBlock, newBlockId } from './block-editor-model.js';
import type { BlockManifestView, CompositionView } from './block-editor-model.js';
import { blockText, localizedName } from './block-editor-messages.js';
import { isPageDirty, pageSubtreeIds, siblingSwapOrder } from './page-editor-model.js';
import { mountPreviewTextBridge } from './preview-edit-bridge.js';
import type { PageDraft } from './page-editor-model.js';
import type { PageEditorViewState, PageSettingsWriteResult } from './PageEditorView.js';

export type BuilderStageMode = 'split' | 'edit' | 'preview';
export type BuilderDeviceWidth = 'desktop' | 'tablet' | 'mobile';
export type LeftRailSection = 'all' | 'outline' | 'library' | 'compositions';
export type InspectorTabId = 'block' | 'page' | 'theme';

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
        railOutline: 'Outline',
        railLibrary: 'Add block',
        railCompositions: 'Compositions',
        railShowAll: 'Show all panels',
        railCollapse: 'Collapse left panel',
        railExpand: 'Expand left panel',
        tabBlock: 'Block',
        tabPage: 'Page',
        tabTheme: 'Site theme',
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
        structureCardAddHint: 'Add blocks from the left panel or compositions to build this page.',
        openStructure: 'Structure',
        openInspector: 'Inspector',
        selectBlockHint: 'Select a block from the outline or preview to edit its properties.',
        goPageSettings: 'Open page settings',
        themeUnavailable: 'Site theme editing is unavailable in standalone mode.',
        quickMoveUp: 'Move up',
        quickMoveDown: 'Move down',
      }
    : {
        modeSplit: '分屏实时预览',
        modeCards: '纯结构卡片',
        modePreview: '全屏预览',
        deviceLabel: '预览设备宽度',
        deviceDesktop: '桌面 1440',
        deviceTablet: '平板 767',
        deviceMobile: '手机 390',
        railOutline: '页面大纲',
        railLibrary: '添加板块',
        railCompositions: '页面组合',
        railShowAll: '显示全部面板',
        railCollapse: '收起左侧面板',
        railExpand: '展开左侧面板',
        tabBlock: '板块属性',
        tabPage: '页面设置',
        tabTheme: '全站外观',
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
        structureCardAddHint: '从左侧面板添加板块或套用页面组合，开始编排本页内容。',
        openStructure: '结构',
        openInspector: '检查器',
        selectBlockHint: '在左侧页面大纲或预览画布中点击任意板块，即可在此编辑属性与内容。',
        goPageSettings: '查看页面设置',
        themeUnavailable: '当前上下文未提供全站外观写入入口。',
        quickMoveUp: '上移',
        quickMoveDown: '下移',
      };
}

function defaultStageMode(): BuilderStageMode {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(min-width: 1366px)').matches ? 'split' : 'edit';
  }
  return 'edit';
}

function initialNarrowViewport(prop?: boolean): boolean {
  if (prop !== undefined) return prop;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(max-width: 1199px)').matches;
  }
  return false;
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
}

export function BlockEditorView(props: BlockEditorViewProps): ReactElement {
  const text = blockText();
  const ui = builderUiText();
  const pageMsg = messages.pages;
  const { draft } = props.state;
  const { onDraftChange } = props;
  const layout = draft.layout;

  const update = useCallback(
    (next: PageLayout): void => onDraftChange({ ...draft, layout: next }),
    [draft, onDraftChange],
  );

  const pageDirty = isPageDirty(draft, props.state.saved);
  const dirty = pageDirty || props.siteThemeDirty === true;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusRequestNonce, setFocusRequestNonce] = useState(0);
  const [mode, setMode] = useState<BuilderStageMode>(defaultStageMode);
  const [device, setDevice] = useState<BuilderDeviceWidth>('desktop');
  const [leftSection, setLeftSection] = useState<LeftRailSection>('all');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>('page');
  const [narrowViewportState, setNarrowViewportState] = useState<boolean>(() =>
    initialNarrowViewport(props.viewportNarrow),
  );
  const narrowViewport = props.viewportNarrow ?? narrowViewportState;
  const [structureOpen, setStructureOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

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

  const viewportNarrowProp = props.viewportNarrow;
  useEffect(() => {
    if (viewportNarrowProp !== undefined) {
      return;
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const query = window.matchMedia('(max-width: 1199px)');
    const onChange = (event: MediaQueryListEvent): void => {
      setNarrowViewportState(event.matches);
    };
    query.addEventListener('change', onChange);
    return () => {
      query.removeEventListener('change', onChange);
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
        if (dirty && !readyState.saving) {
          onSave();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [dirty, onSave, readyState.saving]);

  const selectBlock = useCallback((instanceId: string | null): void => {
    setSelectedId(instanceId);
    setInspectorTab(instanceId === null ? 'page' : 'block');
  }, []);

  // 预览点字 / 诊断定位 → 切回可视编辑态 + 选中板块 + 切到板块属性 + 聚焦输入框
  const selectAndFocus = useCallback(
    (instanceId: string, inputName?: string): void => {
      setMode((current) => {
        if (current === 'preview') {
          return narrowViewport ? 'edit' : 'split';
        }
        return current;
      });
      setSelectedId(instanceId);
      setInspectorTab('block');
      setFocusRequestNonce((n) => n + 1);
      if (narrowViewport) {
        setInspectorOpen(true);
      }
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

  // 在「分屏实时预览」和「全屏预览」两种含 iframe 模式下都挂载点字编辑桥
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
      cleanup = mountPreviewTextBridge(frame, {
        blocks: layout.blocks,
        manifests: props.blocks,
        locale: props.options.locale,
        sourceLocale: props.options.locale,
        options: props.options,
        labels: text,
        onPick: (target) => {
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
  }, [mode, draft, props.blocks, props.options, selectAndFocus, text, layout, update]);

  // D1/D9 页头冲突检查（前端温和提示）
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

  if (layout === undefined) return <p role="alert">{text.unavailable}</p>;

  const selected = layout.blocks.find((block) => block.instanceId === selectedId);
  const diagnostics =
    props.state.outcome?.kind === 'failed'
      ? (props.state.outcome.diagnostics ?? [])
      : (props.diagnostics ?? []);
  const selectedManifest =
    selected === undefined ? undefined : catalogBlockForInstance(props.blocks, selected);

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

  const handleRailClick = (target: Exclude<LeftRailSection, 'all'>): void => {
    if (narrowViewport) {
      setLeftSection('all');
      setStructureOpen(true);
      return;
    }
    if (leftCollapsed) {
      setLeftCollapsed(false);
      setLeftSection(target);
      return;
    }
    setLeftSection((current) => (current === target ? 'all' : target));
  };

  const showOutline = leftSection === 'all' || leftSection === 'outline';
  const showLibrary = leftSection === 'all' || leftSection === 'library';
  const showCompositions = leftSection === 'all' || leftSection === 'compositions';

  const leftPanelContent = (
    <div className="psb-builder-left-scroll">
      {props.catalogStatus === 'ready' ? null : (
        <p
          className="psb-builder-catalog-status"
          role={props.catalogStatus === 'failed' ? 'alert' : 'status'}
        >
          {props.catalogStatus === 'failed' ? text.failed : text.loading}
        </p>
      )}
      {leftSection === 'all' ? null : (
        <button
          className="psb-button psb-button--subtle psb-button--sm psb-builder-show-all"
          onClick={() => setLeftSection('all')}
          type="button"
        >
          {ui.railShowAll}
        </button>
      )}
      {showOutline ? (
        <div className="psb-builder-left-section">
          <BlockList
            blocks={layout.blocks}
            manifests={props.blocks}
            locale={props.options.locale}
            selectedId={selectedId}
            onSelect={(id) => selectBlock(id)}
            onMove={(from, to) => update({ ...layout, blocks: moveBlock(layout.blocks, from, to) })}
            onDuplicate={(index) => {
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
              const block = layout.blocks[index];
              if (!block) return;
              setRemoved({ block, index });
              requestAnimationFrame(() => document.getElementById('block-undo-delete')?.focus());
              update({
                ...layout,
                blocks: layout.blocks.filter((_, position) => position !== index),
              });
              selectBlock(
                layout.blocks[index + 1]?.instanceId ??
                  layout.blocks[index - 1]?.instanceId ??
                  null,
              );
            }}
          />
          {removed === null ? null : (
            <button
              className="psb-button psb-button--primary psb-button--sm psb-builder-undo-btn"
              id="block-undo-delete"
              type="button"
              onClick={() => {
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
      ) : null}
      {showLibrary ? (
        <div className="psb-builder-left-section">
          <BlockLibrary
            blocks={props.blocks}
            locale={props.options.locale}
            {...(props.projectBlockDiagnostics === undefined
              ? {}
              : { projectBlockDiagnostics: props.projectBlockDiagnostics })}
            onInsert={(block) => {
              const variant = block.manifest.variants[0];
              if (!variant) return;
              const next = appendBlock(layout, block, variant.id, newBlockId);
              update(next);
              selectBlock(next.blocks.at(-1)?.instanceId ?? null);
            }}
          />
        </div>
      ) : null}
      {showCompositions ? (
        <div className="psb-builder-left-section">
          <CompositionPicker
            compositions={props.compositions}
            locale={props.options.locale}
            blockCount={layout.blocks.length}
            currentBlocks={layout.blocks.map((block) => block.blockId + ' / ' + block.variantId)}
            onInstall={(composition, replace) => {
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
      ) : null}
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
          id="page-editor-intro"
          value={activeIntroText}
          onChange={(event) => {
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
          label={text.withdrawn}
          onCheckedChange={(checked) => onDraftChange({ ...draft, withdrawn: checked })}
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
          onChange={(nextMode) => update({ ...layout, pageHeading: nextMode })}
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
            disabled={settingsBusy}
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
              disabled={settingsBusy || siblingUpOrder === null}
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
              disabled={settingsBusy || siblingDownOrder === null}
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
                  disabled={settingsBusy}
                  onChange={(val) => setAddressDrafts((prev) => ({ ...prev, [loc]: val }))}
                  value={currentAddr}
                />
                <button
                  className="psb-button psb-button--secondary psb-button--sm"
                  disabled={settingsBusy || !changed}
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
            void props.onExport?.(exportName).then(setExported);
          }}
        >
          <label>
            {text.exportName}
            <input
              value={exportName}
              required
              onChange={(event) => setExportName(event.target.value)}
            />
          </label>
          <button
            className="psb-button psb-button--secondary psb-button--sm"
            type="submit"
            disabled={layout.blocks.length === 0}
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
          value={draft.title}
          onChange={(event) => props.onDraftChange({ ...draft, title: event.target.value })}
        />
      </div>
      <Tabs
        label={text.inspector}
        value={inspectorTab}
        onValueChange={(next) => setInspectorTab(next as InspectorTabId)}
        items={[
          {
            value: 'block',
            label: ui.tabBlock,
            content:
              selected?.source === 'design' || selected?.source === 'project' ? (
                <BlockInspector
                  key={selected.instanceId}
                  block={selected}
                  manifest={selectedManifest}
                  manifests={props.blocks}
                  options={{ ...props.options, blocks: layout.blocks }}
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
          {
            value: 'theme',
            label: ui.tabTheme,
            content:
              props.onSiteThemeChange === undefined ? (
                <p className="psb-builder-hint">{ui.themeUnavailable}</p>
              ) : (
                <SiteThemePanel
                  compact
                  onChange={props.onSiteThemeChange}
                  value={props.siteTheme}
                />
              ),
          },
        ]}
      />
    </div>
  );

  const stageDeviceWidth =
    device === 'desktop' ? '1440px' : device === 'tablet' ? '767px' : '390px';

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
            const blockName =
              manifest === undefined
                ? block.blockId
                : localizedName(manifest.manifest.name, props.options.locale);
            const variantObj = manifest?.manifest.variants.find((v) => v.id === block.variantId);
            const variantLabel = variantObj
              ? localizedName(variantObj.name, props.options.locale) || block.variantId
              : block.variantId;
            const isSelected = selectedId === block.instanceId;
            const originLabel =
              block.source === 'project' ? text.originProject : text.originOfficial;
            return (
              <li
                className={`psb-stage-card${isSelected ? ' is-selected' : ''}`}
                data-testid={`stage-card-${block.instanceId}`}
                key={block.instanceId}
                onClick={() => selectBlock(block.instanceId)}
              >
                <div className="psb-stage-card-head">
                  <span aria-hidden="true" className="psb-stage-card-handle">
                    ⠿
                  </span>
                  <span className="psb-stage-card-num">{String(index + 1).padStart(2, '0')}</span>
                  <strong className="psb-stage-card-title">{blockName}</strong>
                  <Badge tone={block.source === 'project' ? 'gold' : 'neutral'}>
                    {originLabel}
                  </Badge>
                </div>
                <div className="psb-stage-card-meta">
                  <span>{variantLabel}</span>
                  <span>
                    {Object.keys(block.bindings).length} {text.bindings}
                  </span>
                </div>
                <div className="psb-stage-card-actions">
                  <button
                    className="psb-button psb-button--subtle psb-button--sm"
                    disabled={index === 0}
                    onClick={(event) => {
                      event.stopPropagation();
                      update({ ...layout, blocks: moveBlock(layout.blocks, index, index - 1) });
                    }}
                    type="button"
                  >
                    {ui.quickMoveUp}
                  </button>
                  <button
                    className="psb-button psb-button--subtle psb-button--sm"
                    disabled={index === layout.blocks.length - 1}
                    onClick={(event) => {
                      event.stopPropagation();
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

  return (
    <section className="psb-block-editor" data-testid="block-editor">
      <div className="psb-builder-modebar" data-psb="builder-modebar">
        <div className="psb-builder-modebar-left">
          <h1 className="psb-builder-page-heading">{draft.title || pageMsg.untitled}</h1>
          <div
            className="psb-builder-mode-group"
            role="group"
            aria-label={pageMsg.builder.modeLabel}
          >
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
          ) : null}
        </div>

        <div className="psb-builder-modebar-center">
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
        </div>

        <div className="psb-builder-modebar-right">
          <span className="psb-builder-save-status" role="status">
            {props.state.saving
              ? text.saving
              : dirty
                ? text.dirty
                : props.state.outcome?.kind === 'saved'
                  ? text.saved
                  : text.saved}
          </span>
          <button
            className={
              dirty
                ? 'psb-button psb-button--primary psb-button--sm'
                : 'psb-button psb-button--subtle psb-button--sm'
            }
            type="button"
            onClick={props.onSave}
            disabled={!dirty || props.state.saving}
          >
            {props.state.saving ? text.saving : text.save}
          </button>
        </div>
      </div>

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
        <div className="psb-builder-full-preview" data-psb="builder-stage">
          <div
            className="psb-builder-stage-device"
            data-device={device}
            style={{ '--psb-stage-width': stageDeviceWidth } as CSSProperties}
          >
            {props.preview}
          </div>
        </div>
      ) : (
        <div
          className="psb-builder-workbench"
          data-left-collapsed={leftCollapsed ? 'true' : undefined}
          data-narrow={narrowViewport ? 'true' : undefined}
        >
          {/* Zone 1: 52px Icon Rail */}
          <nav
            aria-label={text.list}
            className="psb-builder-icon-rail"
            data-psb="builder-icon-rail"
          >
            <button
              aria-label={ui.railOutline}
              aria-pressed={!leftCollapsed && leftSection === 'outline'}
              className="psb-rail-btn"
              onClick={() => handleRailClick('outline')}
              title={ui.railOutline}
              type="button"
            >
              <svg
                aria-hidden="true"
                fill="none"
                height="16"
                stroke="currentColor"
                strokeWidth="1.5"
                viewBox="0 0 16 16"
                width="16"
              >
                <path d="M3 4h10M3 8h10M3 12h6" />
              </svg>
              <span>{ui.railOutline}</span>
            </button>
            <button
              aria-label={ui.railLibrary}
              aria-pressed={!leftCollapsed && leftSection === 'library'}
              className="psb-rail-btn"
              onClick={() => handleRailClick('library')}
              title={ui.railLibrary}
              type="button"
            >
              <svg
                aria-hidden="true"
                fill="none"
                height="16"
                stroke="currentColor"
                strokeWidth="1.5"
                viewBox="0 0 16 16"
                width="16"
              >
                <path d="M8 3v10M3 8h10" />
              </svg>
              <span>{ui.railLibrary}</span>
            </button>
            <button
              aria-label={ui.railCompositions}
              aria-pressed={!leftCollapsed && leftSection === 'compositions'}
              className="psb-rail-btn"
              onClick={() => handleRailClick('compositions')}
              title={ui.railCompositions}
              type="button"
            >
              <svg
                aria-hidden="true"
                fill="none"
                height="16"
                stroke="currentColor"
                strokeWidth="1.5"
                viewBox="0 0 16 16"
                width="16"
              >
                <rect x="2" y="2.5" width="5" height="5" rx="1" />
                <rect x="9" y="2.5" width="5" height="5" rx="1" />
                <rect x="2" y="9.5" width="12" height="4" rx="1" />
              </svg>
              <span>{ui.railCompositions}</span>
            </button>
            {narrowViewport ? null : (
              <button
                aria-label={leftCollapsed ? ui.railExpand : ui.railCollapse}
                className="psb-rail-btn psb-rail-btn-fold"
                onClick={() => setLeftCollapsed((prev) => !prev)}
                title={leftCollapsed ? ui.railExpand : ui.railCollapse}
                type="button"
              >
                <svg
                  aria-hidden="true"
                  fill="none"
                  height="14"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  viewBox="0 0 16 16"
                  width="14"
                >
                  <path d={leftCollapsed ? 'm6 3 5 5-5 5' : 'm10 3-5 5 5 5'} />
                </svg>
              </button>
            )}
          </nav>

          {/* Zone 2: 260px Collapsible Left Panel */}
          {narrowViewport || leftCollapsed ? null : (
            <aside className="psb-builder-left-panel" data-psb="builder-left-panel">
              {leftPanelContent}
            </aside>
          )}

          {/* Zone 3: Center Darkroom Stage */}
          <main className="psb-builder-stage" data-psb="builder-stage">
            {mode === 'split' ? (
              <div
                className="psb-builder-stage-device"
                data-device={device}
                style={{ '--psb-stage-width': stageDeviceWidth } as CSSProperties}
              >
                {props.preview}
              </div>
            ) : (
              structureCardsStage
            )}
          </main>

          {/* Zone 4: Right Inspector */}
          {narrowViewport ? null : (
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
    </section>
  );
}
