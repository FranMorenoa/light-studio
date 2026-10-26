/**
 * 页面编辑页的纯展示层（Wave 4 S5；Wave 9 S3 起模块字段可编辑；B1 S4 改为
 * 三栏搭建器）：全部状态由 props 给出，无数据请求、无副作用。
 *
 * 与 WorkEditorView 同款分工：单测用 renderToStaticMarkup 逐态断言；容器
 * （PageEditorPage）负责取数与落库；输入与点击的交互归 e2e（D-112）。
 * 文案走 `messages.pages` 的双语表（语言由启动时的 `?lang=` 定，见 ADR-0024）。
 *
 * S3 的字段编辑边界（ADR-0031 / D-164）：section / gallery 改标题与取材，
 * section 另可改本地化 intro（gallery 在 data-model.md §6.3 里没有 intro）；
 * catalog 条目可增删移动并改字段；未知模块类型只读。模块顺序只随上移/下移变。
 *
 * S4 的布局：模块列表（168px）/ 预览（自适应）/ 设置（286px）。预览只用现有
 * 构建产物（`/api/preview/<locale>/`），构建版本经 `site-manifest.json` 的
 * buildId 拼查询串，避免换构建后 iframe 仍命中旧内存缓存。断点见 ui-kit.css。
 */
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import {
  Badge,
  ConfirmDialog,
  PageHeader,
  PreviewFrame,
  SaveDock,
  SegmentedControl,
} from '@psb/ui-kit';
import type { PageHeaderBreadcrumb, SaveDockState } from '@psb/ui-kit';

import { neighborIndexAfterDelete } from '../../app/focus-after-delete.js';
import { interpolate, messages } from '../../app/messages.js';
import { routeToHash } from '../../app/router.js';
import type {
  AssetSummaryView,
  CollectionSummaryView,
  ErrorKind,
  PageSummaryView,
  PreviewProbe,
  WorkSummaryView,
} from '../../data/types.js';
import { hasInvalidSectionTarget, isPageDirty, sectionTargetOptions } from './page-editor-model.js';
import type {
  CatalogEntryDraft,
  CatalogTargetDraft,
  GallerySourceDraft,
  PageDraft,
  PageModuleDraft,
  PageModuleContent,
} from './page-editor-model.js';

/** 保存失败时信封 schema 载荷的一条 issue（path / expected / received）。 */
export interface PageSaveIssue {
  readonly path: string;
  readonly expected?: string;
  readonly received?: string;
}

/** 一次保存的结局；失败保留信封的 errorKind、可选文件路径与 schema 定位。 */
export type PageSaveOutcome =
  | Readonly<{ kind: 'saved' }>
  | Readonly<{
      kind: 'failed';
      errorKind: ErrorKind;
      path?: string;
      issues?: readonly PageSaveIssue[];
    }>;

/** 编辑页的三种局面：读取中 / 读取失败 / 就绪（含编辑与保存的进行态）。 */
export type PageEditorViewState =
  | Readonly<{ status: 'loading' }>
  | Readonly<{ status: 'loadFailed'; errorKind: ErrorKind; path?: string }>
  | Readonly<{
      status: 'ready';
      draft: PageDraft;
      /** 上次保存落盘的值：脏标记 = 当前草稿 ≠ 落盘值。 */
      saved: PageDraft;
      saving: boolean;
      outcome: PageSaveOutcome | null;
    }>;

/**
 * 预览面板的输入（容器探测 `/api/preview/<locale>/` 与 site-manifest）：
 * `stale` 表示保存成功后预览尚未重建；`buildId` 用于 iframe 缓存失效。
 */
export interface PagePreviewState {
  readonly probe: PreviewProbe;
  readonly buildId: string | null;
  readonly builtAt: string | null;
  readonly stale: boolean;
}

/** 模块字段编辑需要的候选项（来自 `/api/state`，与页面内容同一次快照）。 */
export interface PageEditorOptions {
  readonly pages: readonly PageSummaryView[];
  readonly collections: readonly CollectionSummaryView[];
  readonly works: readonly WorkSummaryView[];
  readonly assets: readonly AssetSummaryView[];
}

export interface PageEditorViewProps extends PageEditorOptions {
  readonly state: PageEditorViewState;
  /** 简介编辑的是源语言那一条；标题旁标注语言键。 */
  readonly sourceLocale: string;
  readonly onTitleChange: (title: string) => void;
  readonly onIntroChange: (intro: string) => void;
  readonly onBodyChange: (body: string) => void;
  readonly onNavigationChange: (inNavigation: boolean) => void;
  readonly onWithdrawnChange: (withdrawn: boolean) => void;
  /** 模块编排（Wave 5 S5）：上移/下移只换位置，删除要经确认（onRemoveConfirm）。 */
  readonly onModuleMove: (index: number, delta: -1 | 1) => void;
  readonly onRemoveConfirm: (index: number) => void;
  /** 模块字段（Wave 9 S3）。 */
  readonly onModuleTitleChange: (index: number, title: string) => void;
  readonly onSectionIntroChange: (index: number, locale: string, text: string) => void;
  readonly onSourceModeChange: (index: number, mode: 'follow' | 'fixed') => void;
  readonly onFollowSourceChange: (
    index: number,
    patch: Readonly<{ collectionId?: string; includeDescendants?: boolean }>,
  ) => void;
  readonly onFixedWorkAdd: (index: number, workId: string) => void;
  readonly onFixedWorkRemove: (index: number, position: number) => void;
  readonly onFixedWorkMove: (index: number, position: number, delta: -1 | 1) => void;
  readonly onCatalogEntryChange: (
    moduleIndex: number,
    entryIndex: number,
    patch: Partial<CatalogEntryDraft>,
  ) => void;
  readonly onCatalogEntryAdd: (moduleIndex: number) => void;
  readonly onCatalogEntryRemove: (moduleIndex: number, entryIndex: number) => void;
  readonly onCatalogEntryMove: (moduleIndex: number, entryIndex: number, delta: -1 | 1) => void;
  readonly onSave: () => void;
  /** 预览状态（S4）：缺省时面板显示「还没有可看的预览」。 */
  readonly preview?: PagePreviewState;
  /** 重新探测预览；不传时刷新按钮禁用。 */
  readonly onRefreshPreview?: () => void;
}

export function PageEditorView(props: PageEditorViewProps): ReactElement {
  const text = messages.pages;
  const [selected, setSelected] = useState(0);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  // 面包屑只在就绪后出现（页面 → 标题）；读取中 / 读取失败只渲染一级会被
  // 标成「当前页」，语义不对，留给返回链接承担导航。
  const breadcrumb: readonly PageHeaderBreadcrumb[] | undefined =
    props.state.status === 'ready'
      ? [
          { label: messages.nav.pages, href: routeToHash('pages') },
          { label: props.state.draft.title.trim() || text.untitled },
        ]
      : undefined;

  if (props.state.status === 'loading') {
    return (
      <div className="psb-editor-page" data-psb="page-editor">
        <PageHeader
          breadcrumb={breadcrumb}
          breadcrumbLabel={messages.app.breadcrumbLabel}
          title={text.editorHeading}
          actions={<BackLink label={text.backToList} />}
        />
        <p className="psb-builder-empty">{text.loading}</p>
      </div>
    );
  }
  if (props.state.status === 'loadFailed') {
    return (
      <div className="psb-editor-page" data-psb="page-editor">
        <PageHeader
          breadcrumb={breadcrumb}
          breadcrumbLabel={messages.app.breadcrumbLabel}
          title={text.editorHeading}
          actions={<BackLink label={text.backToList} />}
        />
        <p className="psb-builder-empty" role="alert">
          {text.loadFailed}：{text.errorKinds[props.state.errorKind]}
          {props.state.path === undefined
            ? null
            : ' ' + interpolate(text.fileMissing, { path: props.state.path })}
        </p>
      </div>
    );
  }

  const current = props.state;
  const dirty = isPageDirty(current.draft, current.saved);
  // D-164：section 目标必须落在本页章节上；失效值不能带进保存补丁。
  const sectionTargetInvalid = hasInvalidSectionTarget(current.draft.modules);
  const failure = current.outcome?.kind === 'failed' ? current.outcome : null;
  const moduleCount = current.draft.modules.length;
  const selectedIndex = moduleCount === 0 ? 0 : Math.min(selected, moduleCount - 1);
  const dockState: SaveDockState = current.saving
    ? 'saving'
    : failure !== null
      ? 'failed'
      : dirty
        ? 'dirty'
        : 'saved';
  const dockMessage = current.saving
    ? text.saving
    : failure !== null
      ? text.saveFailed
      : dirty
        ? text.dirty
        : current.outcome?.kind === 'saved'
          ? text.saved
          : text.noChanges;

  return (
    <div className="psb-editor-page" data-psb="page-editor">
      <PageHeader
        breadcrumb={breadcrumb}
        breadcrumbLabel={messages.app.breadcrumbLabel}
        title={text.editorHeading}
        actions={<BackLink label={text.backToList} />}
      />
      <div className="psb-builder-grid" data-psb="builder-grid">
        <aside className="psb-builder-modules" data-psb="builder-modules">
          <div className="psb-builder-panel-head">
            <h2 className="psb-builder-panel-title">{text.builder.modulesHeading}</h2>
          </div>
          <p className="psb-builder-panel-note">{text.builder.modulesHint}</p>
          <ModuleList
            draft={current.draft}
            selectedIndex={selectedIndex}
            onSelect={setSelected}
            options={props}
            handlers={props}
          />
        </aside>
        <section className="psb-builder-preview" data-psb="builder-preview">
          <div className="psb-builder-panel-head">
            <h2 className="psb-builder-panel-title">{text.builder.previewHeading}</h2>
          </div>
          <PreviewPane
            preview={props.preview}
            locale={props.sourceLocale}
            device={device}
            onDeviceChange={setDevice}
            onRefresh={props.onRefreshPreview}
          />
        </section>
        <aside className="psb-builder-settings" data-psb="builder-settings">
          <PageFields draft={current.draft} sourceLocale={props.sourceLocale} handlers={props} />
          <ModuleSettings
            draft={current.draft}
            selectedIndex={selectedIndex}
            sourceLocale={props.sourceLocale}
            options={props}
            handlers={props}
          />
        </aside>
      </div>
      <SaveDock
        state={dockState}
        message={dockMessage}
        saveLabel={current.saving ? text.saving : text.save}
        onSave={props.onSave}
        saveDisabled={!dirty || sectionTargetInvalid}
        saveTestId="page-save"
        shortcutLabel="Ctrl / Cmd + S"
        {...(failure === null ? {} : { error: <SaveError failure={failure} /> })}
        {...(sectionTargetInvalid
          ? {
              actions: (
                <p
                  className="psb-builder-save-blocked"
                  data-testid="page-save-blocked"
                  role="alert"
                >
                  {text.modulesSection.fields.sectionWarning}
                </p>
              ),
            }
          : {})}
      />
    </div>
  );
}

/** 模块编辑需要的候选项与回调（PageEditorView 的 props 子集）。 */
type ModuleEditHandlers = Pick<
  PageEditorViewProps,
  | 'onModuleMove'
  | 'onRemoveConfirm'
  | 'onModuleTitleChange'
  | 'onSectionIntroChange'
  | 'onSourceModeChange'
  | 'onFollowSourceChange'
  | 'onFixedWorkAdd'
  | 'onFixedWorkRemove'
  | 'onFixedWorkMove'
  | 'onCatalogEntryChange'
  | 'onCatalogEntryAdd'
  | 'onCatalogEntryRemove'
  | 'onCatalogEntryMove'
>;

/**
 * 左栏：模块摘要列表（序号 / 类型 / 标题 / 摘要 / 上移下移删除），点选在右栏
 * 编辑。删除经 ConfirmDialog 确认一次（确认态在本组件内，不进草稿）。
 */
function ModuleList(props: {
  draft: PageDraft;
  selectedIndex: number;
  onSelect: (index: number) => void;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
}): ReactElement {
  const text = messages.pages.modulesSection;
  const [pendingRemove, setPendingRemove] = useState<number | null>(null);
  // 移除后的焦点迁移（visual-restoration-plan.md:354）：下一个模块的选择按钮 →
  // 上一个 → 空态提示（合集/页面两条删除流的同款口径，模块流按 index 定位）。
  // 用 ref 不用 state：效果里只改 ref（react-hooks/set-state-in-effect）。
  const focusIndexRef = useRef<number | null | undefined>(undefined);
  // 两个分支（空态 <p> / 模块 <ol>）共用一个落点 ref：回调式让联合类型各自匹配。
  const rootRef = useRef<HTMLElement | null>(null);
  const attachRoot = (node: HTMLElement | null): void => {
    rootRef.current = node;
  };
  const modules = props.draft.modules;

  useEffect(() => {
    const targetIndex = focusIndexRef.current;
    if (targetIndex === undefined) {
      return;
    }
    const root = rootRef.current;
    if (root === null) {
      return;
    }
    if (targetIndex === null) {
      if (modules.length === 0) {
        focusIndexRef.current = undefined;
        root.focus();
      }
      return;
    }
    const target = root.querySelector<HTMLElement>(
      `button[data-module-index="${String(targetIndex)}"]`,
    );
    if (target === null) {
      return; // 草稿更新未落地：等下一次 modules 变化
    }
    focusIndexRef.current = undefined;
    target.focus();
  }, [modules]);

  if (modules.length === 0) {
    return (
      <p
        className="psb-builder-empty"
        data-testid="page-modules-empty"
        ref={attachRoot}
        tabIndex={-1}
      >
        {text.empty}
      </p>
    );
  }
  return (
    <>
      <ol className="psb-builder-module-list" data-testid="page-modules-list" ref={attachRoot}>
        {modules.map((module, index) => (
          <li key={index} className="psb-builder-module-item">
            <button
              type="button"
              className="psb-builder-module-select"
              data-module-index={index}
              data-testid={`module-${index}-select`}
              data-selected={index === props.selectedIndex ? 'true' : undefined}
              aria-pressed={index === props.selectedIndex}
              onClick={() => {
                props.onSelect(index);
              }}
            >
              <span className="psb-builder-module-index">
                {interpolate(messages.pages.builder.index, { index: index + 1 })}
              </span>
              <span className="psb-builder-module-type">
                {text.typeLabels[module.display.type]}
              </span>
              <span className="psb-builder-module-title">{moduleTitle(module)}</span>
              <span className="psb-builder-module-meta">{moduleMeta(module)}</span>
            </button>
            <div className="psb-builder-module-actions">
              <button
                type="button"
                className="psb-button psb-button--ghost"
                disabled={index === 0}
                aria-label={interpolate(text.moveUp, { index })}
                onClick={() => {
                  props.handlers.onModuleMove(index, -1);
                }}
              >
                {text.moveUp}
              </button>
              <button
                type="button"
                className="psb-button psb-button--ghost"
                disabled={index === modules.length - 1}
                aria-label={interpolate(text.moveDown, { index })}
                onClick={() => {
                  props.handlers.onModuleMove(index, 1);
                }}
              >
                {text.moveDown}
              </button>
              <button
                type="button"
                className="psb-button psb-button--ghost"
                aria-label={interpolate(text.remove, { index })}
                onClick={() => {
                  setPendingRemove(index);
                }}
              >
                {text.remove}
              </button>
            </div>
          </li>
        ))}
      </ol>
      <ConfirmDialog
        open={pendingRemove !== null}
        title={text.removeConfirmTitle}
        message={interpolate(text.removeConfirmMessage, {
          label:
            pendingRemove === null
              ? ''
              : (moduleLabel(props.draft.modules[pendingRemove] ?? null) ?? ''),
        })}
        onConfirm={() => {
          if (pendingRemove !== null) {
            focusIndexRef.current = neighborIndexAfterDelete(
              props.draft.modules.length,
              pendingRemove,
            );
            props.handlers.onRemoveConfirm(pendingRemove);
          }
          setPendingRemove(null);
        }}
        onCancel={() => {
          setPendingRemove(null);
        }}
      />
    </>
  );
}

/** 中栏：预览设备切换、刷新、构建版本/时间与 iframe（或待构建占位）。 */
function PreviewPane(props: {
  preview: PagePreviewState | undefined;
  locale: string;
  device: 'desktop' | 'mobile';
  onDeviceChange: (device: 'desktop' | 'mobile') => void;
  onRefresh: (() => void) | undefined;
}): ReactElement {
  const text = messages.pages.preview;
  const ready = props.preview !== undefined && props.preview.probe.state === 'ready';
  const buildId = props.preview?.buildId ?? null;
  const src =
    `/api/preview/${encodeURIComponent(props.locale)}/` +
    (buildId === null ? '' : `?v=${encodeURIComponent(buildId)}`);
  return (
    <>
      <div className="psb-builder-preview-bar">
        <SegmentedControl
          label={text.device}
          value={props.device}
          options={[
            { value: 'desktop', label: text.deviceDesktop },
            { value: 'mobile', label: text.deviceMobile },
          ]}
          onChange={props.onDeviceChange}
        />
        <button
          type="button"
          className="psb-button psb-button--ghost"
          data-testid="preview-refresh"
          disabled={props.onRefresh === undefined}
          onClick={() => {
            props.onRefresh?.();
          }}
        >
          {text.refresh}
        </button>
      </div>
      {props.preview === undefined || !ready ? null : (
        <div className="psb-builder-preview-meta" data-testid="builder-preview-meta">
          <span>{text.builtAtPrefix + formatBuiltAt(props.preview.builtAt)}</span>
          <Badge tone={props.preview.stale ? 'warning' : 'success'}>
            {props.preview.stale ? text.stale : text.fresh}
          </Badge>
        </div>
      )}
      {ready ? (
        <PreviewFrame src={src} kind="preview" device={props.device} />
      ) : (
        <div className="psb-builder-pending" data-testid="builder-preview-pending">
          <p className="psb-builder-pending-title">{text.pendingTitle}</p>
          <p className="psb-builder-pending-description">{text.pendingDescription}</p>
          <a className="psb-button psb-button--primary" href={routeToHash('preview')}>
            {text.goBuild}
          </a>
        </div>
      )}
    </>
  );
}

/** 右栏上半：页面信息（标题 / 简介 / 正文 / 导航 / 撤下）。 */
function PageFields(props: {
  draft: PageDraft;
  sourceLocale: string;
  handlers: Pick<
    PageEditorViewProps,
    'onTitleChange' | 'onIntroChange' | 'onBodyChange' | 'onNavigationChange' | 'onWithdrawnChange'
  >;
}): ReactElement {
  const text = messages.pages;
  return (
    <section className="psb-builder-section" data-psb="builder-page-settings">
      <h2 className="psb-builder-panel-title">{messages.pages.builder.pageSection}</h2>
      <div className="psb-builder-field">
        <label htmlFor="page-editor-title">{text.titleLabel}</label>
        <input
          id="page-editor-title"
          className="psb-input"
          value={props.draft.title}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            props.handlers.onTitleChange(event.currentTarget.value);
          }}
        />
      </div>
      <div className="psb-builder-field">
        <label htmlFor="page-editor-intro">
          {text.introLabel + ' ' + interpolate(text.introLocale, { locale: props.sourceLocale })}
        </label>
        <textarea
          id="page-editor-intro"
          className="psb-input psb-editor-intro"
          value={props.draft.intro}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
            props.handlers.onIntroChange(event.currentTarget.value);
          }}
          spellCheck={false}
        />
      </div>
      <div className="psb-builder-field">
        <label htmlFor="page-editor-body">{text.bodyLabel}</label>
        <textarea
          id="page-editor-body"
          className="psb-input psb-editor-body psb-builder-body"
          value={props.draft.body}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
            props.handlers.onBodyChange(event.currentTarget.value);
          }}
          spellCheck={false}
        />
      </div>
      <label className="psb-builder-check">
        <input
          type="checkbox"
          checked={props.draft.inNavigation}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            props.handlers.onNavigationChange(event.currentTarget.checked);
          }}
        />
        {text.navigationLabel}
      </label>
      <label className="psb-builder-check">
        <input
          type="checkbox"
          checked={props.draft.withdrawn}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            props.handlers.onWithdrawnChange(event.currentTarget.checked);
          }}
        />
        {text.withdrawnLabel}
      </label>
      <p className="psb-builder-hint">{text.withdrawnHint}</p>
    </section>
  );
}

/** 右栏下半：模块字段，每个模块一段折叠区；选中模块默认展开。 */
function ModuleSettings(props: {
  draft: PageDraft;
  selectedIndex: number;
  sourceLocale: string;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
}): ReactElement {
  const sections = sectionTargetOptions(props.draft.modules);
  if (props.draft.modules.length === 0) {
    return (
      <section className="psb-builder-section" data-psb="builder-module-settings">
        <h2 className="psb-builder-panel-title">{messages.pages.builder.moduleSection}</h2>
        <p className="psb-builder-hint">{messages.pages.builder.selectModule}</p>
      </section>
    );
  }
  return (
    <section className="psb-builder-section" data-psb="builder-module-settings">
      <h2 className="psb-builder-panel-title">{messages.pages.builder.moduleSection}</h2>
      {props.draft.modules.map((module, index) => (
        <details
          key={index}
          className="psb-builder-module-details"
          data-selected={index === props.selectedIndex ? 'true' : undefined}
          open={index === props.selectedIndex}
        >
          <summary>{moduleLabel(module)}</summary>
          <ModuleEditor
            module={module}
            index={index}
            sourceLocale={props.sourceLocale}
            options={props.options}
            handlers={props.handlers}
            sections={sections}
          />
        </details>
      ))}
    </section>
  );
}

function ModuleEditor(props: {
  module: PageModuleDraft;
  index: number;
  sourceLocale: string;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
  sections: ReturnType<typeof sectionTargetOptions>;
}): ReactElement {
  const content = props.module.content;
  if (content.type === 'unknown') {
    return (
      <p className="psb-builder-hint" data-testid={`module-${props.index}-unknown`}>
        {messages.pages.modulesSection.fields.unknownModule}
      </p>
    );
  }
  if (content.type === 'catalog') {
    return (
      <CatalogEditor
        moduleIndex={props.index}
        entries={content.entries}
        options={props.options}
        handlers={props.handlers}
        sections={props.sections}
      />
    );
  }
  return (
    <GalleryEditor
      index={props.index}
      content={content}
      sourceLocale={props.sourceLocale}
      options={props.options}
      handlers={props.handlers}
    />
  );
}

/** section / gallery 的字段编辑：标题（+ section 的本地化 intro）与取材。 */
function GalleryEditor(props: {
  index: number;
  content: Extract<PageModuleContent, { type: 'section' | 'gallery' }>;
  sourceLocale: string;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
}): ReactElement {
  const text = messages.pages.modulesSection.fields;
  const content = props.content;
  const introLocales = content.type === 'section' ? uniqueLocales([props.sourceLocale, 'en']) : [];
  const intro = content.type === 'section' ? content.intro : {};
  return (
    <div className="psb-module-editor" data-testid={`module-${props.index}-editor`}>
      <div className="psb-builder-field">
        <label htmlFor={`module-${props.index}-title`}>{text.title}</label>
        <input
          id={`module-${props.index}-title`}
          data-testid={`module-${props.index}-title`}
          className="psb-input"
          value={content.title}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            props.handlers.onModuleTitleChange(props.index, event.currentTarget.value);
          }}
        />
      </div>
      {introLocales.map((locale) => (
        <div className="psb-builder-field" key={locale}>
          <label htmlFor={`module-${props.index}-intro-${locale}`}>
            {text.intro + interpolate(text.locale, { locale })}
          </label>
          <textarea
            id={`module-${props.index}-intro-${locale}`}
            data-testid={`module-${props.index}-intro-${locale}`}
            className="psb-input psb-editor-intro"
            value={intro[locale] ?? ''}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
              props.handlers.onSectionIntroChange(props.index, locale, event.currentTarget.value);
            }}
            spellCheck={false}
          />
        </div>
      ))}
      <SourceEditor
        index={props.index}
        source={content.source}
        options={props.options}
        handlers={props.handlers}
      />
    </div>
  );
}

/** 取材方式：follow（合集 + 含后代）/ fixed（有序作品多选）。 */
function SourceEditor(props: {
  index: number;
  source: GallerySourceDraft | null;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
}): ReactElement {
  const text = messages.pages.modulesSection;
  const fields = text.fields;
  return (
    <>
      <div className="psb-builder-field">
        <label htmlFor={`module-${props.index}-source-mode`}>{fields.source}</label>
        <select
          id={`module-${props.index}-source-mode`}
          data-testid={`module-${props.index}-source-mode`}
          className="psb-input"
          value={props.source?.mode ?? ''}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            const mode = event.currentTarget.value;
            if (mode === 'follow' || mode === 'fixed') {
              props.handlers.onSourceModeChange(props.index, mode);
            }
          }}
        >
          <option value="" disabled>
            {fields.chooseSource}
          </option>
          <option value="follow" disabled={props.options.collections.length === 0}>
            {text.sourceLabels.follow}
          </option>
          <option value="fixed">{text.sourceLabels.fixed}</option>
        </select>
      </div>
      {props.source?.mode === 'follow' ? (
        <FollowSourceEditor
          index={props.index}
          source={props.source}
          options={props.options}
          handlers={props.handlers}
        />
      ) : null}
      {props.source?.mode === 'fixed' ? (
        <FixedSourceEditor
          index={props.index}
          source={props.source}
          options={props.options}
          handlers={props.handlers}
        />
      ) : null}
    </>
  );
}

function FollowSourceEditor(props: {
  index: number;
  source: Extract<GallerySourceDraft, { mode: 'follow' }>;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
}): ReactElement {
  const fields = messages.pages.modulesSection.fields;
  const known = props.options.collections.some(
    (collection) => collection.id === props.source.collectionId,
  );
  return (
    <>
      <div className="psb-builder-field">
        <label htmlFor={`module-${props.index}-follow-collection`}>{fields.collection}</label>
        <select
          id={`module-${props.index}-follow-collection`}
          data-testid={`module-${props.index}-follow-collection`}
          className="psb-input"
          value={props.source.collectionId}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            props.handlers.onFollowSourceChange(props.index, {
              collectionId: event.currentTarget.value,
            });
          }}
        >
          {known ? null : (
            <option value={props.source.collectionId} disabled>
              {interpolate(fields.unknownCollection, { id: props.source.collectionId })}
            </option>
          )}
          {props.options.collections.map((collection) => (
            <option key={collection.id} value={collection.id}>
              {collection.name}
            </option>
          ))}
        </select>
      </div>
      <label className="psb-builder-check">
        <input
          type="checkbox"
          data-testid={`module-${props.index}-follow-descendants`}
          checked={props.source.includeDescendants}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            props.handlers.onFollowSourceChange(props.index, {
              includeDescendants: event.currentTarget.checked,
            });
          }}
        />
        {fields.includeDescendants}
      </label>
    </>
  );
}

function FixedSourceEditor(props: {
  index: number;
  source: Extract<GallerySourceDraft, { mode: 'fixed' }>;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
}): ReactElement {
  const text = messages.pages.modulesSection;
  const fields = text.fields;
  const [picked, setPicked] = useState('');
  const candidates = props.options.works.filter((work) => !props.source.workIds.includes(work.id));
  return (
    <>
      <ul className="psb-module-list-plain" data-testid={`module-${props.index}-fixed-list`}>
        {props.source.workIds.map((workId, position) => (
          <li key={workId}>
            {workLabel(props.options.works, workId)}
            <button
              type="button"
              className="psb-button psb-button--ghost"
              data-testid={`module-${props.index}-fixed-${position}-up`}
              disabled={position === 0}
              aria-label={`${text.moveUp} ${workId}`}
              onClick={() => {
                props.handlers.onFixedWorkMove(props.index, position, -1);
              }}
            >
              {text.moveUp}
            </button>
            <button
              type="button"
              className="psb-button psb-button--ghost"
              data-testid={`module-${props.index}-fixed-${position}-down`}
              disabled={position === props.source.workIds.length - 1}
              aria-label={`${text.moveDown} ${workId}`}
              onClick={() => {
                props.handlers.onFixedWorkMove(props.index, position, 1);
              }}
            >
              {text.moveDown}
            </button>
            <button
              type="button"
              className="psb-button psb-button--ghost"
              data-testid={`module-${props.index}-fixed-${position}-remove`}
              aria-label={`${text.remove} ${workId}`}
              onClick={() => {
                props.handlers.onFixedWorkRemove(props.index, position);
              }}
            >
              {text.remove}
            </button>
          </li>
        ))}
      </ul>
      <div className="psb-inline-row">
        <select
          data-testid={`module-${props.index}-fixed-picker`}
          className="psb-input"
          aria-label={fields.chooseWork}
          value={picked}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            setPicked(event.currentTarget.value);
          }}
        >
          <option value="">{candidates.length === 0 ? fields.noWorks : fields.chooseWork}</option>
          {candidates.map((work) => (
            <option key={work.id} value={work.id}>
              {work.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="psb-button psb-button--ghost"
          data-testid={`module-${props.index}-fixed-add`}
          disabled={picked === ''}
          onClick={() => {
            props.handlers.onFixedWorkAdd(props.index, picked);
            setPicked('');
          }}
        >
          {fields.addWork}
        </button>
      </div>
    </>
  );
}

function CatalogEditor(props: {
  moduleIndex: number;
  entries: readonly CatalogEntryDraft[];
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
  sections: ReturnType<typeof sectionTargetOptions>;
}): ReactElement {
  const fields = messages.pages.modulesSection.fields;
  return (
    <div className="psb-module-editor" data-testid={`module-${props.moduleIndex}-catalog`}>
      {props.entries.length === 0 ? <p className="psb-builder-hint">{fields.noEntries}</p> : null}
      {props.entries.map((entry, entryIndex) => (
        <CatalogEntryEditor
          key={entryIndex}
          moduleIndex={props.moduleIndex}
          entryIndex={entryIndex}
          entryCount={props.entries.length}
          entry={entry}
          options={props.options}
          handlers={props.handlers}
          sections={props.sections}
        />
      ))}
      <div>
        <button
          type="button"
          className="psb-button psb-button--ghost"
          data-testid={`module-${props.moduleIndex}-entry-add`}
          onClick={() => {
            props.handlers.onCatalogEntryAdd(props.moduleIndex);
          }}
        >
          {fields.addEntry}
        </button>
      </div>
    </div>
  );
}

function CatalogEntryEditor(props: {
  moduleIndex: number;
  entryIndex: number;
  entryCount: number;
  entry: CatalogEntryDraft;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
  sections: ReturnType<typeof sectionTargetOptions>;
}): ReactElement {
  const text = messages.pages.modulesSection;
  const fields = text.fields;
  const moduleIndex = props.moduleIndex;
  const entryIndex = props.entryIndex;
  const testPrefix = `module-${moduleIndex}-entry-${entryIndex}`;
  const entry = props.entry;
  const patch = (value: Partial<CatalogEntryDraft>): void => {
    props.handlers.onCatalogEntryChange(moduleIndex, entryIndex, value);
  };
  return (
    <section className="psb-module-entry" data-testid={testPrefix}>
      <div className="psb-inline-row">
        <strong>{interpolate(fields.entryHeading, { index: entryIndex + 1 })}</strong>
        <button
          type="button"
          className="psb-button psb-button--ghost"
          data-testid={`${testPrefix}-up`}
          disabled={entryIndex === 0}
          aria-label={`${text.moveUp} ${entryIndex + 1}`}
          onClick={() => {
            props.handlers.onCatalogEntryMove(moduleIndex, entryIndex, -1);
          }}
        >
          {text.moveUp}
        </button>
        <button
          type="button"
          className="psb-button psb-button--ghost"
          data-testid={`${testPrefix}-down`}
          disabled={entryIndex === props.entryCount - 1}
          aria-label={`${text.moveDown} ${entryIndex + 1}`}
          onClick={() => {
            props.handlers.onCatalogEntryMove(moduleIndex, entryIndex, 1);
          }}
        >
          {text.moveDown}
        </button>
        <button
          type="button"
          className="psb-button psb-button--ghost"
          data-testid={`${testPrefix}-remove`}
          aria-label={`${fields.removeEntry} ${entryIndex + 1}`}
          onClick={() => {
            props.handlers.onCatalogEntryRemove(moduleIndex, entryIndex);
          }}
        >
          {fields.removeEntry}
        </button>
      </div>
      <div className="psb-builder-field">
        <label htmlFor={`${testPrefix}-title`}>{fields.entryTitle}</label>
        <input
          id={`${testPrefix}-title`}
          data-testid={`${testPrefix}-title`}
          className="psb-input"
          value={entry.title}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            patch({ title: event.currentTarget.value });
          }}
        />
      </div>
      <div className="psb-builder-field">
        <label htmlFor={`${testPrefix}-intro`}>{fields.entryIntro}</label>
        <textarea
          id={`${testPrefix}-intro`}
          data-testid={`${testPrefix}-intro`}
          className="psb-input psb-editor-intro"
          value={entry.intro}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
            patch({ intro: event.currentTarget.value });
          }}
          spellCheck={false}
        />
      </div>
      <div className="psb-builder-field">
        <label htmlFor={`${testPrefix}-image`}>{fields.image}</label>
        <select
          id={`${testPrefix}-image`}
          data-testid={`${testPrefix}-image`}
          className="psb-input"
          value={entry.imageAssetId ?? ''}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            const value = event.currentTarget.value;
            patch({ imageAssetId: value === '' ? null : value });
          }}
        >
          <option value="">{fields.noImage}</option>
          {entry.imageAssetId !== null &&
          !props.options.assets.some((asset) => asset.id === entry.imageAssetId) ? (
            <option value={entry.imageAssetId} disabled>
              {interpolate(fields.unknownAsset, { id: entry.imageAssetId })}
            </option>
          ) : null}
          {props.options.assets.map((asset) => (
            <option key={asset.id} value={asset.id}>
              {asset.title === '' ? asset.path : asset.title}
            </option>
          ))}
        </select>
      </div>
      <div className="psb-builder-field">
        <label htmlFor={`${testPrefix}-target-kind`}>{fields.target}</label>
        <select
          id={`${testPrefix}-target-kind`}
          data-testid={`${testPrefix}-target-kind`}
          className="psb-input"
          value={entry.target.kind}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            const kind = event.currentTarget.value;
            patch({
              target: targetOfKind(kind, props.options.pages, props.sections),
            });
          }}
        >
          <option value="page" disabled={props.options.pages.length === 0}>
            {fields.targetKinds.page}
          </option>
          <option value="section" disabled={props.sections.length === 0}>
            {fields.targetKinds.section}
          </option>
          <option value="missing">{fields.targetKinds.missing}</option>
        </select>
      </div>
      {entry.target.kind === 'page' ? (
        <PageTargetSelect
          testPrefix={testPrefix}
          target={entry.target}
          pages={props.options.pages}
          onChange={(pageId) => {
            patch({ target: { kind: 'page', pageId } });
          }}
        />
      ) : null}
      {entry.target.kind === 'section' ? (
        <SectionTargetSelect
          testPrefix={testPrefix}
          target={entry.target}
          sections={props.sections}
          onChange={(index) => {
            patch({ target: { kind: 'section', index } });
          }}
        />
      ) : null}
      <label className="psb-builder-check">
        <input
          type="checkbox"
          data-testid={`${testPrefix}-show-count`}
          checked={entry.showCount}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            patch({ showCount: event.currentTarget.checked });
          }}
        />
        {fields.showCount}
      </label>
    </section>
  );
}

function PageTargetSelect(props: {
  testPrefix: string;
  target: Extract<CatalogTargetDraft, { kind: 'page' }>;
  pages: readonly PageSummaryView[];
  onChange: (pageId: string) => void;
}): ReactElement {
  const fields = messages.pages.modulesSection.fields;
  const known = props.pages.some((page) => page.id === props.target.pageId);
  return (
    <div className="psb-builder-field">
      <label htmlFor={`${props.testPrefix}-target-page`}>{fields.targetPage}</label>
      <select
        id={`${props.testPrefix}-target-page`}
        data-testid={`${props.testPrefix}-target-page`}
        className="psb-input"
        value={props.target.pageId}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          props.onChange(event.currentTarget.value);
        }}
      >
        {known ? null : (
          <option value={props.target.pageId} disabled>
            {interpolate(fields.unknownPage, { id: props.target.pageId })}
          </option>
        )}
        {props.pages.map((page) => (
          <option key={page.id} value={page.id}>
            {page.title === '' ? page.id : page.title}
          </option>
        ))}
      </select>
    </div>
  );
}

function SectionTargetSelect(props: {
  testPrefix: string;
  target: Extract<CatalogTargetDraft, { kind: 'section' }>;
  sections: ReturnType<typeof sectionTargetOptions>;
  onChange: (index: number) => void;
}): ReactElement {
  const fields = messages.pages.modulesSection.fields;
  const known = props.sections.some((section) => section.index === props.target.index);
  return (
    <div className="psb-builder-field">
      <label htmlFor={`${props.testPrefix}-target-section`}>{fields.targetSection}</label>
      <select
        id={`${props.testPrefix}-target-section`}
        data-testid={`${props.testPrefix}-target-section`}
        className="psb-input"
        value={String(props.target.index)}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          props.onChange(Number(event.currentTarget.value));
        }}
      >
        {known ? null : (
          <option
            value={String(props.target.index)}
            disabled
            data-testid={`${props.testPrefix}-section-invalid`}
          >
            {interpolate(fields.sectionInvalid, { index: props.target.index })}
          </option>
        )}
        {props.sections.map((section, position) => (
          <option
            key={section.index}
            value={String(section.index)}
            data-testid={`${props.testPrefix}-section-option-${section.index}`}
          >
            {interpolate(fields.sectionOption, {
              ordinal: position + 1,
              title: section.title === '' ? fields.untitledSection : section.title,
            })}
          </option>
        ))}
      </select>
      {known ? null : (
        <p className="psb-builder-hint" data-testid={`${props.testPrefix}-section-warning`}>
          {fields.sectionWarning}
        </p>
      )}
    </div>
  );
}

/** 保存失败摘要：信封 errorKind + 文件路径 + schema issues（供 SaveDock 的 alert 槽）。 */
function SaveError(props: { failure: Extract<PageSaveOutcome, { kind: 'failed' }> }): ReactElement {
  const text = messages.pages;
  return (
    <>
      <p>
        {text.errorKinds[props.failure.errorKind]}
        {props.failure.path === undefined
          ? null
          : ' ' + interpolate(text.fileMissing, { path: props.failure.path })}
      </p>
      {props.failure.issues === undefined || props.failure.issues.length === 0 ? null : (
        <ul data-testid="page-save-issues" className="psb-issue-list">
          {props.failure.issues.map((issue, index) => (
            <li key={index}>
              {issue.path}
              {issue.expected === undefined ? null : '：' + issue.expected}
              {issue.received === undefined
                ? null
                : ' ' + interpolate(text.receivedValue, { value: issue.received })}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** 目标类型切换时的默认值：页面取第一个、章节取本页第一个章节、其余 missing。 */
function targetOfKind(
  kind: string,
  pages: readonly PageSummaryView[],
  sections: ReturnType<typeof sectionTargetOptions>,
): CatalogTargetDraft {
  if (kind === 'page') {
    return { kind: 'page', pageId: pages[0]?.id ?? '' };
  }
  if (kind === 'section') {
    return { kind: 'section', index: sections[0]?.index ?? 0 };
  }
  return { kind: 'missing' };
}

function uniqueLocales(locales: readonly string[]): readonly string[] {
  const out: string[] = [];
  for (const locale of locales) {
    if (!out.includes(locale)) {
      out.push(locale);
    }
  }
  return out;
}

function workLabel(works: readonly WorkSummaryView[], workId: string): string {
  const work = works.find((candidate) => candidate.id === workId);
  return work === undefined ? workId : work.title === '' ? work.id : work.title;
}

/** 一个模块的列表标签：类型 + 标题/条目数/取材方式（关键字段，不拼句子）。 */
function moduleLabel(module: PageDraft['modules'][number] | null): string {
  if (module === null) {
    return '';
  }
  const text = messages.pages.modulesSection;
  const parts = [text.typeLabels[module.display.type]];
  if (module.display.title !== null && module.display.title !== '') {
    parts.push(module.display.title);
  }
  if (module.display.entryCount !== null) {
    parts.push(interpolate(text.entryCount, { count: module.display.entryCount }));
  }
  if (module.display.sourceKind !== null) {
    parts.push(text.sourceLabels[module.display.sourceKind]);
  }
  return parts.join(' · ');
}

/** 列表里的一行标题：有标题用标题；目录取第一条目标名，其余退回类型占位。 */
function moduleTitle(module: PageModuleDraft): string {
  const text = messages.pages.modulesSection;
  if (module.display.title !== null && module.display.title !== '') {
    return module.display.title;
  }
  const content = module.content;
  if (content.type === 'catalog') {
    const first = content.entries[0];
    return first !== undefined && first.title !== '' ? first.title : text.typeLabels.catalog;
  }
  return content.type === 'unknown' ? text.typeLabels.unknown : text.fields.untitledSection;
}

/** 列表里的一行副标题：条目数 / 取材方式（没有就不占位）。 */
function moduleMeta(module: PageModuleDraft): string {
  const text = messages.pages.modulesSection;
  const parts: string[] = [];
  if (module.display.entryCount !== null) {
    parts.push(interpolate(text.entryCount, { count: module.display.entryCount }));
  }
  if (module.display.sourceKind !== null) {
    parts.push(text.sourceLabels[module.display.sourceKind]);
  }
  return parts.join(' · ');
}

/** 构建时间的本地展示（`YYYY-MM-DD HH:mm`）；解析不了就明说未知。 */
function formatBuiltAt(value: string | null): string {
  if (value === null) {
    return messages.pages.preview.builtAtUnknown;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return messages.pages.preview.builtAtUnknown;
  }
  const pad = (part: number): string => String(part).padStart(2, '0');
  return (
    `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

function BackLink(props: { label: string }): ReactElement {
  return (
    <a className="psb-button psb-button--ghost" href={routeToHash('pages')}>
      {props.label}
    </a>
  );
}
