/**
 * 页面编辑页的纯展示层（Wave 4 S5；Wave 9 S3 起模块字段可编辑；Wave 12 S3 改为
 * 三栏搭建器 + 编辑/预览双模式）：全部状态由 props 给出，无数据请求、无副作用。
 *
 * 与 WorkEditorView 同款分工：单测用 renderToStaticMarkup 逐态断言；容器
 * （PageEditorPage）负责取数与落库；输入与点击的交互归 e2e（D-112）。
 * 文案走 `messages.pages` 的双语表（语言由启动时的 `?lang=` 定，见 ADR-0024）。
 *
 * S3 的搭建器外壳（任务书 §2.1 / §2.5）：结构栏 240px（站点页面切换器 + 本页
 * 模块有序列表）｜画布（模块卡片竖流，选中展开编辑态摘要，行菜单 = 上移/下移/
 * 复制/删除，HTML5 原生拖拽排序）｜检查器 320px（选中模块的字段，未选中 =
 * 页面设置）。顶栏「编辑 / 预览」分段切换：预览模式整页换成既有 PreviewPane
 * 行为（本片不动它的逻辑，只挪位置，深化在 S5）。模块顺序随上移/下移/拖拽变，
 * 删除仍走两段式确认（`Delete` 键不直接删模块）；`detail-preset` 页模块区只读。
 * S3-R1 微修：Esc 取消选中挂 document 级 keydown（添加面板 / 删除确认开着时
 * 不抢）；添加 / 复制后的焦点链等 SideDialog 焦点还原落地（双 rAF）再落检查器；
 * 卡片摘要的 section 简介按 sourceLocale 取值。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, MouseEvent, ReactElement } from 'react';
import {
  Badge,
  ConfirmDialog,
  Menu,
  PageHeader,
  PreviewFrame,
  SaveDock,
  SegmentedControl,
  SideDialog,
  Toast,
} from '@psb/ui-kit';
import type { PageHeaderBreadcrumb, SaveDockState } from '@psb/ui-kit';

import { neighborIndexAfterDelete } from '../../app/focus-after-delete.js';
import { interpolate, messages } from '../../app/messages.js';
import { pageEditorHash, routeToHash } from '../../app/router.js';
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
  NewModuleKind,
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
  /** 当前页面 id：导航状态从 props.pages 的派生投影按 id 查（ADR-0057 / D-196）。 */
  readonly pageId: string;
  /** 简介编辑的是源语言那一条；标题旁标注语言键。 */
  readonly sourceLocale: string;
  /** 编辑 / 预览双模式（任务书 §2.1）；预览模式整页换成既有预览栏。 */
  readonly mode: 'edit' | 'preview';
  readonly onModeChange: (mode: 'edit' | 'preview') => void;
  readonly onTitleChange: (title: string) => void;
  readonly onIntroChange: (intro: string) => void;
  readonly onWithdrawnChange: (withdrawn: boolean) => void;
  /** 画布 / 结构栏共用的模块选中态（number | null；null = 未选中，检查器回页面设置）。 */
  readonly selectedModule: number | null;
  readonly onModuleSelect: (index: number | null) => void;
  /** 模块编排（Wave 5 S5 + Wave 12 S3）：上移/下移走相邻换位，拖拽落点走任意位移；
   * 删除要经确认（onRemoveConfirm），新建 / 复制由容器调 insert / duplicate。 */
  readonly onModuleMove: (index: number, delta: -1 | 1) => void;
  readonly onModuleMoveTo: (from: number, to: number) => void;
  readonly onModuleInsert: (afterIndex: number | null, kind: NewModuleKind) => void;
  readonly onModuleDuplicate: (index: number) => void;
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
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  // 添加模块面板（SideDialog 是传送门内容，SSR 不输出）；选中的类型在本地。
  const [addOpen, setAddOpen] = useState(false);
  const [addKind, setAddKind] = useState<NewModuleKind | null>(null);
  // 删除确认（两段式，Delete 键不直接删）；确认后的焦点迁移见 focusIndexRef。
  const [pendingRemove, setPendingRemove] = useState<number | null>(null);
  // 复制后的瞬时提示（Toast 是纯展示，自动消失的定时器由本组件管；SSR 不点
  // 菜单，不会出现）。
  const [duplicateNote, setDuplicateNote] = useState<string | null>(null);
  // 删除 / 新建后的焦点迁移（visual-restoration-plan.md:354 相邻项规则）。
  // 用 ref 不用 state：效果里只改 ref（react-hooks/set-state-in-effect）；落点
  // 用 document 查询（效果只在客户端跑）。
  const focusIndexRef = useRef<number | null | undefined>(undefined);
  const focusModuleRef = useRef<number | null | undefined>(undefined);
  // 面包屑只在就绪后出现（页面 → 标题）；读取中 / 读取失败只渲染一级会被
  // 标成「当前页」，语义不对，留给返回链接承担导航。
  const breadcrumb: readonly PageHeaderBreadcrumb[] | undefined =
    props.state.status === 'ready'
      ? [
          { label: messages.nav.pages, href: routeToHash('pages') },
          { label: props.state.draft.title.trim() || text.untitled },
        ]
      : undefined;
  // 焦点迁移效果依赖的模块数组：非就绪态给空数组（effect 内查不到落点即等待）。
  const readyModules: PageDraft['modules'] = useMemo(
    () => (props.state.status === 'ready' ? props.state.draft.modules : []),
    [props.state],
  );

  // 删除后的焦点迁移：等结构栏的相邻行落地再聚焦。
  useEffect(() => {
    const targetIndex = focusIndexRef.current;
    if (targetIndex === undefined || typeof document === 'undefined') {
      return;
    }
    if (targetIndex === null) {
      if (readyModules.length === 0) {
        focusIndexRef.current = undefined;
        document.getElementById('page-modules-empty')?.focus();
      }
      return;
    }
    const target = document.querySelector<HTMLElement>(
      `button[data-module-index="${String(targetIndex)}"]`,
    );
    if (target === null) {
      return; // 草稿更新未落地：等下一次 modules 变化
    }
    focusIndexRef.current = undefined;
    target.focus();
  }, [readyModules]);

  // 新建 / 复制后聚焦检查器的标题输入框（catalog 没有标题 → 第一个可聚焦字段）。
  // S3-R1：添加面板（SideDialog）关闭时 Base UI 会把焦点还原到触发器，且还原排在
  // 微任务里——立即聚焦会被还原盖掉；双 rAF 等还原落地后再把焦点交给字段。
  useEffect(() => {
    const targetIndex = focusModuleRef.current;
    if (targetIndex === undefined || typeof document === 'undefined') {
      return;
    }
    const field =
      document.querySelector<HTMLElement>(`[data-testid="module-${String(targetIndex)}-title"]`) ??
      document.querySelector<HTMLElement>(
        `[data-testid="module-${String(targetIndex)}-entry-add"]`,
      );
    if (field === null) {
      return;
    }
    focusModuleRef.current = undefined;
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => {
        field.focus();
      });
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [readyModules]);

  // 复制提示自动消失（纯客户端；卸载时清定时器）。
  useEffect(() => {
    if (duplicateNote === null || typeof window === 'undefined') {
      return;
    }
    const timer = window.setTimeout(() => {
      setDuplicateNote(null);
    }, 4000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [duplicateNote]);

  // S3-R1：选中态下 Esc 取消选中——挂 document 级 keydown（画布内 onKeyDown 只在
  // 焦点恰好落进画布时才收得到，检查器里按 Esc 之前不生效）。添加面板与删除
  // 确认开着时不挂（对话框自管 Esc）；Base UI 关菜单等场景会 preventDefault，
  // 已处理过的按键不抢。
  const escArmed =
    props.mode === 'edit' &&
    props.state.status === 'ready' &&
    props.selectedModule !== null &&
    props.selectedModule >= 0 &&
    props.selectedModule < readyModules.length;
  const onModuleSelect = props.onModuleSelect;
  useEffect(() => {
    if (!escArmed || addOpen || pendingRemove !== null || typeof document === 'undefined') {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        onModuleSelect(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [escArmed, addOpen, pendingRemove, onModuleSelect]);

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
  const modules = current.draft.modules;
  // 选中态按当前数组夹紧：模块被删后越界下标视同未选中（检查器回页面设置）。
  const selectedIndex =
    props.selectedModule === null ||
    props.selectedModule < 0 ||
    props.selectedModule >= modules.length
      ? null
      : props.selectedModule;
  // detail-preset 由模板渲染（任务书 §2.1）：模块区只读，只开放标题/简介/撤下。
  const detailPreset =
    props.pages.find((page) => page.id === props.pageId)?.kind === 'detail-preset';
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

  const confirmRemove = (): void => {
    if (pendingRemove === null) {
      return;
    }
    const neighbor = neighborIndexAfterDelete(modules.length, pendingRemove);
    focusIndexRef.current = neighbor;
    props.onRemoveConfirm(pendingRemove);
    // 焦点与选中同迁：相邻模块进检查器；删空回到页面设置。
    props.onModuleSelect(neighbor);
    setPendingRemove(null);
  };

  const confirmAdd = (): void => {
    if (addKind === null) {
      return;
    }
    // 插到当前选中之后（无选中则末尾），随后自动选中新模块并把焦点交给检查器。
    const after = selectedIndex;
    props.onModuleInsert(after, addKind);
    focusModuleRef.current = after === null ? modules.length : after + 1;
    props.onModuleSelect(after === null ? modules.length : after + 1);
    setAddOpen(false);
  };

  const duplicateAt = (index: number): void => {
    props.onModuleDuplicate(index);
    focusModuleRef.current = index + 1;
    props.onModuleSelect(index + 1);
    setDuplicateNote(text.builder.duplicateNote);
  };

  return (
    <div className="psb-editor-page" data-psb="page-editor">
      <PageHeader
        breadcrumb={breadcrumb}
        breadcrumbLabel={messages.app.breadcrumbLabel}
        title={text.editorHeading}
        actions={<BackLink label={text.backToList} />}
      />
      <div className="psb-builder-modebar" data-psb="builder-modebar">
        <SegmentedControl
          label={text.builder.modeLabel}
          value={props.mode}
          options={[
            { value: 'edit', label: text.builder.modeEdit },
            { value: 'preview', label: text.builder.modePreview },
          ]}
          onChange={props.onModeChange}
        />
      </div>
      {props.mode === 'preview' ? (
        <section className="psb-builder-preview" data-psb="builder-preview">
          <PreviewPane
            preview={props.preview}
            locale={props.sourceLocale}
            device={device}
            onDeviceChange={setDevice}
            onRefresh={props.onRefreshPreview}
          />
        </section>
      ) : (
        <div className="psb-builder-grid" data-psb="builder-grid">
          <aside className="psb-builder-modules" data-psb="builder-structure">
            <div className="psb-builder-panel-head">
              <h2 className="psb-builder-panel-title">{text.builder.pagesHeading}</h2>
            </div>
            <PageSwitcher pages={props.pages} pageId={props.pageId} />
            <div className="psb-builder-panel-head psb-builder-rail-head">
              <h2 className="psb-builder-panel-title">{text.builder.modulesHeading}</h2>
            </div>
            <ModuleRail
              draft={current.draft}
              selectedIndex={selectedIndex}
              {...(detailPreset ? { detailPreset: true } : {})}
              onSelect={props.onModuleSelect}
              onMove={props.onModuleMove}
            />
          </aside>
          <section
            className="psb-builder-canvas"
            data-psb="builder-canvas"
            onClick={() => {
              props.onModuleSelect(null);
            }}
          >
            {detailPreset ? (
              <p className="psb-builder-detail-note" data-testid="builder-detail-preset-note">
                {text.builder.detailPresetNote}
              </p>
            ) : (
              <>
                {modules.length === 0 ? (
                  <p className="psb-builder-empty" data-testid="page-modules-empty" tabIndex={-1}>
                    {text.modulesSection.empty}
                  </p>
                ) : (
                  <ModuleCanvas
                    draft={current.draft}
                    selectedIndex={selectedIndex}
                    sourceLocale={props.sourceLocale}
                    options={props}
                    onSelect={props.onModuleSelect}
                    onMove={props.onModuleMove}
                    onMoveTo={props.onModuleMoveTo}
                    onDuplicate={duplicateAt}
                    onRemove={setPendingRemove}
                  />
                )}
                <button
                  type="button"
                  className="psb-button psb-button--ghost psb-builder-add-module"
                  data-testid="builder-add-module"
                  onClick={(event: MouseEvent) => {
                    event.stopPropagation();
                    setAddKind(null);
                    setAddOpen(true);
                  }}
                >
                  {text.builder.addModule}
                </button>
                {duplicateNote === null ? null : <Toast message={duplicateNote} tone="info" />}
              </>
            )}
          </section>
          <aside className="psb-builder-settings" data-psb="builder-settings">
            {selectedIndex === null ? (
              <PageFields
                draft={current.draft}
                pageId={props.pageId}
                pages={props.pages}
                sourceLocale={props.sourceLocale}
                handlers={props}
              />
            ) : (
              <ModuleInspector
                draft={current.draft}
                index={selectedIndex}
                sourceLocale={props.sourceLocale}
                options={props}
                handlers={props}
              />
            )}
          </aside>
        </div>
      )}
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
      <ConfirmDialog
        open={pendingRemove !== null}
        title={text.modulesSection.removeConfirmTitle}
        message={interpolate(text.modulesSection.removeConfirmMessage, {
          label: pendingRemove === null ? '' : (moduleLabel(modules[pendingRemove] ?? null) ?? ''),
        })}
        onConfirm={confirmRemove}
        onCancel={() => {
          setPendingRemove(null);
        }}
      />
      <SideDialog
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
        }}
        title={text.builder.addDialogTitle}
        closeLabel={text.builder.addCancel}
        footer={
          <>
            <button
              type="button"
              className="psb-button psb-button--ghost"
              data-testid="builder-add-cancel"
              onClick={() => {
                setAddOpen(false);
              }}
            >
              {text.builder.addCancel}
            </button>
            <button
              type="button"
              className="psb-button psb-button--primary"
              data-testid="builder-add-confirm"
              disabled={addKind === null}
              onClick={confirmAdd}
            >
              {text.builder.addConfirm}
            </button>
          </>
        }
      >
        <div className="psb-builder-kind-options">
          {MODULE_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              className="psb-builder-kind-option"
              aria-pressed={addKind === kind}
              data-testid={`builder-add-kind-${kind}`}
              onClick={() => {
                setAddKind(kind);
              }}
            >
              <strong>{text.modulesSection.typeLabels[kind]}</strong>
              <span>{text.builder.kindHints[kind]}</span>
            </button>
          ))}
        </div>
      </SideDialog>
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

/** 添加面板的三选一（三类闭集，data-model.md §6.3；顺序即面板顺序）。 */
const MODULE_KINDS: readonly NewModuleKind[] = ['catalog', 'section', 'gallery'];

/**
 * 结构栏上段：站点页面切换器（与 #/pages 同一份数据；当前页高亮，点击换页——
 * 换页就是换 hash，容器按 key 重挂载）。
 */
function PageSwitcher(props: { pages: readonly PageSummaryView[]; pageId: string }): ReactElement {
  return (
    <ul className="psb-builder-page-list" data-testid="builder-page-list">
      {props.pages.map((page) => (
        <li key={page.id}>
          <a
            className="psb-builder-page-link"
            href={pageEditorHash(page.id)}
            aria-current={page.id === props.pageId ? 'page' : undefined}
            data-current={page.id === props.pageId ? 'true' : undefined}
            data-testid={`builder-page-link-${page.id}`}
          >
            {page.title === '' ? messages.pages.untitled : page.title}
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * 结构栏下段：本页模块有序列表（序号 / 类型 / 标题摘要），点选与画布选中态
 * 双向同步；上移/下移按钮保留在这里，作为拖拽之外的纯键盘路径（任务书 §2.11）。
 * detail-preset 只读：行退化为纯文本，无点选与编排。
 */
function ModuleRail(props: {
  draft: PageDraft;
  selectedIndex: number | null;
  detailPreset?: boolean;
  onSelect: (index: number | null) => void;
  onMove: (index: number, delta: -1 | 1) => void;
}): ReactElement {
  const text = messages.pages.modulesSection;
  const modules = props.draft.modules;
  if (modules.length === 0) {
    return (
      <p className="psb-builder-panel-note" id="page-modules-empty" tabIndex={-1}>
        {text.empty}
      </p>
    );
  }
  return (
    <ol className="psb-builder-module-list" data-testid="page-modules-list">
      {modules.map((module, index) => (
        <li key={index} className="psb-builder-module-item">
          {props.detailPreset === true ? (
            <span className="psb-builder-module-select" data-testid={`module-${index}-summary`}>
              <span className="psb-builder-module-index">
                {interpolate(messages.pages.builder.index, { index: index + 1 })}
              </span>
              <span className="psb-builder-module-type">
                {text.typeLabels[module.display.type]}
              </span>
              <span className="psb-builder-module-title">{moduleTitle(module)}</span>
              <span className="psb-builder-module-meta">{moduleMeta(module)}</span>
            </span>
          ) : (
            <>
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
                    props.onMove(index, -1);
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
                    props.onMove(index, 1);
                  }}
                >
                  {text.moveDown}
                </button>
              </div>
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * 画布：模块卡片竖流（role=list / listitem / 选中卡 aria-current）。卡片头 =
 * 拖拽手柄 + 类型名 + 标题（空标题给「待填写」徽章，不阻断保存）+ 折叠箭头 +
 * 行菜单（上移/下移/复制/删除，aria-label 带模块标题）；选中卡展开编辑态摘要
 * （字段摘要，不是渲染后的样子——完整字段编辑在检查器）。拖拽是 HTML5 原生
 * 通道（落点高亮、松手走 moveModuleTo），只做单测（Windows e2e 不稳）。
 */
function ModuleCanvas(props: {
  draft: PageDraft;
  selectedIndex: number | null;
  sourceLocale: string;
  options: PageEditorOptions;
  onSelect: (index: number | null) => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onMoveTo: (from: number, to: number) => void;
  onDuplicate: (index: number) => void;
  onRemove: (index: number) => void;
}): ReactElement {
  const text = messages.pages;
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const modules = props.draft.modules;
  return (
    <ul
      className="psb-builder-cards"
      role="list"
      aria-label={text.builder.canvasLabel}
      data-testid="builder-cards"
    >
      {modules.map((module, index) => {
        const selected = index === props.selectedIndex;
        const label = moduleLabel(module);
        const title = cardTitle(module);
        return (
          <li
            key={index}
            role="listitem"
            className="psb-builder-card"
            data-testid={`builder-card-${index}`}
            data-selected={selected ? 'true' : undefined}
            data-drop={dragOver === index && dragFrom !== null ? 'true' : undefined}
            aria-current={selected ? 'true' : undefined}
            onClick={stopCardClick(props.onSelect, index)}
            onDragOver={(event) => {
              if (dragFrom === null) {
                return;
              }
              event.preventDefault();
              setDragOver((current) => (current === index ? current : index));
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragFrom !== null && dragFrom !== index) {
                props.onMoveTo(dragFrom, index);
              }
              setDragFrom(null);
              setDragOver(null);
            }}
            onDragEnd={() => {
              setDragFrom(null);
              setDragOver(null);
            }}
          >
            <div className="psb-builder-card-head">
              <span
                className="psb-builder-card-handle"
                aria-hidden="true"
                draggable
                title={text.builder.dragHandle}
                data-testid={`builder-card-${index}-handle`}
                onDragStart={() => {
                  setDragFrom(index);
                }}
              >
                ⠿
              </span>
              <span className="psb-builder-card-type">
                {text.modulesSection.typeLabels[module.display.type]}
              </span>
              <span className="psb-builder-card-title">
                {title ?? <Badge tone="warning">{text.builder.untitledBadge}</Badge>}
              </span>
              <button
                type="button"
                className="psb-button psb-button--ghost psb-builder-card-toggle"
                aria-expanded={selected}
                aria-label={interpolate(
                  selected ? text.builder.collapseCard : text.builder.expandCard,
                  { title: label },
                )}
                data-testid={`builder-card-${index}-toggle`}
                onClick={(event) => {
                  event.stopPropagation();
                  props.onSelect(selected ? null : index);
                }}
              >
                ⌄
              </button>
              <Menu.Root>
                <Menu.Trigger
                  aria-label={interpolate(text.builder.menuAria, { title: label })}
                  className="psb-row-menu-trigger psb-builder-card-menu"
                  data-testid={`builder-card-${index}-menu`}
                >
                  ⋯
                </Menu.Trigger>
                <Menu.Portal className="psb-dialog-portal">
                  <Menu.Positioner
                    align="end"
                    className="psb-row-menu-positioner"
                    side="bottom"
                    sideOffset={4}
                  >
                    <Menu.Popup className="psb-row-menu-list">
                      {/* 菜单挂在卡片自己的 React 子树里：激活点击会沿传送门冒泡回
                      卡片 onClick（重新选中旧下标），把操作后的选中/焦点迁移覆盖
                      掉，所以每项先 stopPropagation（S3-R1）。 */}
                      <Menu.Item
                        className="psb-row-menu-item"
                        disabled={index === 0}
                        onClick={(event) => {
                          event.stopPropagation();
                          props.onMove(index, -1);
                        }}
                      >
                        {text.modulesSection.moveUp}
                      </Menu.Item>
                      <Menu.Item
                        className="psb-row-menu-item"
                        disabled={index === modules.length - 1}
                        onClick={(event) => {
                          event.stopPropagation();
                          props.onMove(index, 1);
                        }}
                      >
                        {text.modulesSection.moveDown}
                      </Menu.Item>
                      <Menu.Item
                        className="psb-row-menu-item"
                        data-psb={`module-${index}-duplicate`}
                        onClick={(event) => {
                          event.stopPropagation();
                          props.onDuplicate(index);
                        }}
                      >
                        {text.builder.duplicate}
                      </Menu.Item>
                      <Menu.Item
                        className="psb-row-menu-item psb-row-menu-item--danger"
                        data-psb={`module-${index}-remove`}
                        onClick={(event) => {
                          event.stopPropagation();
                          props.onRemove(index);
                        }}
                      >
                        {text.modulesSection.remove}
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </div>
            {selected ? (
              <div className="psb-builder-card-body" data-testid={`module-${index}-summary`}>
                <ModuleCardBody
                  module={module}
                  sourceLocale={props.sourceLocale}
                  options={props.options}
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** 卡片点击选中（stopPropagation：别让冒泡到画布空白的「取消选中」盖掉）。 */
function stopCardClick(
  onSelect: (index: number | null) => void,
  index: number,
): (event: MouseEvent) => void {
  return (event) => {
    event.stopPropagation();
    onSelect(index);
  };
}

/** 选中模块在检查器里的字段编辑（原 ModuleSettings 的单模块形态）。 */
function ModuleInspector(props: {
  draft: PageDraft;
  index: number;
  sourceLocale: string;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
}): ReactElement | null {
  const module = props.draft.modules[props.index];
  if (module === undefined) {
    return null;
  }
  return (
    <section className="psb-builder-section" data-psb="builder-module-settings">
      <h2 className="psb-builder-panel-title">{messages.pages.builder.moduleSection}</h2>
      <ModuleEditor
        module={module}
        index={props.index}
        sourceLocale={props.sourceLocale}
        options={props.options}
        handlers={props.handlers}
        sections={sectionTargetOptions(props.draft.modules)}
      />
    </section>
  );
}

/** 卡片体的编辑态摘要：字段摘要（缩略图行随 S4 取材器落地），不是渲染结果。 */
function ModuleCardBody(props: {
  module: PageModuleDraft;
  sourceLocale: string;
  options: PageEditorOptions;
}): ReactElement {
  const text = messages.pages.modulesSection;
  const content = props.module.content;
  if (content.type === 'unknown') {
    return <p className="psb-builder-hint">{text.fields.unknownModule}</p>;
  }
  if (content.type === 'catalog') {
    return (
      <ul className="psb-builder-card-list">
        {content.entries.length === 0 ? (
          <li className="psb-builder-hint">{text.fields.noEntries}</li>
        ) : null}
        {content.entries.map((entry, entryIndex) => (
          <li key={entryIndex}>{entry.title === '' ? text.fields.untitledSection : entry.title}</li>
        ))}
      </ul>
    );
  }
  const source = content.source;
  return (
    <div className="psb-builder-card-fields">
      {content.type === 'section' && (content.intro[props.sourceLocale] ?? '') !== '' ? (
        <p className="psb-builder-hint">{content.intro[props.sourceLocale]}</p>
      ) : null}
      <p className="psb-builder-hint">
        {source?.mode === 'follow'
          ? `${text.sourceLabels.follow} · ${
              props.options.collections.find((collection) => collection.id === source.collectionId)
                ?.name ?? source.collectionId
            }`
          : source?.mode === 'fixed'
            ? `${text.sourceLabels.fixed} · ${interpolate(text.entryCount, {
                count: source.workIds.length,
              })}`
            : text.fields.chooseSource}
      </p>
      {source?.mode === 'fixed' && source.workIds.length > 0 ? (
        <ul className="psb-builder-card-list">
          {source.workIds.map((workId) => (
            <li key={workId}>{workLabel(props.options.works, workId)}</li>
          ))}
        </ul>
      ) : null}
    </div>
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

/** 右栏上半：页面信息（标题 / 简介 / 导航状态 / 撤下；正文已退场，ADR-0058）。 */
function PageFields(props: {
  draft: PageDraft;
  pageId: string;
  pages: readonly PageSummaryView[];
  sourceLocale: string;
  handlers: Pick<PageEditorViewProps, 'onTitleChange' | 'onIntroChange' | 'onWithdrawnChange'>;
}): ReactElement {
  const text = messages.pages;
  // 导航状态只读展示（ADR-0057 / D-196）：inNavigation 是 /api/state 的派生投影，
  // 勾选框已退场，编辑入口是「管理导航」链接（#/navigation）。
  const inNavigation = props.pages.find((page) => page.id === props.pageId)?.inNavigation ?? false;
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
      <div className="psb-builder-field psb-builder-nav-status">
        <span className="psb-builder-nav-status-label">{text.navigationStatus}</span>
        <span className="psb-builder-nav-status-value">
          {inNavigation ? text.inNavigation : text.notInNavigation}
          <a className="psb-builder-nav-manage" data-psb="manage-navigation" href="#/navigation">
            {text.manageNavigation}
          </a>
        </span>
      </div>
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

/**
 * 画布卡片头的标题：section / gallery 空标题返回 null（渲染「待填写」徽章，
 * 不代写文字）；目录没有标题字段，退回第一条目标名或类型名，永不显示徽章。
 */
function cardTitle(module: PageModuleDraft): string | null {
  const text = messages.pages.modulesSection;
  if (module.display.title !== null) {
    return module.display.title === '' ? null : module.display.title;
  }
  const content = module.content;
  if (content.type === 'catalog') {
    const first = content.entries[0];
    return first !== undefined && first.title !== '' ? first.title : text.typeLabels.catalog;
  }
  return null;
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
