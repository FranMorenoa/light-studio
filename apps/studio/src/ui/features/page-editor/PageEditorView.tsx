/**
 * 页面编辑页的纯展示层（Wave 4 S5；Wave 9 S3 起模块字段可编辑）：全部状态由
 * props 给出，无数据请求、无副作用。
 *
 * 与 WorkEditorView 同款分工：单测用 renderToStaticMarkup 逐态断言；容器
 * （PageEditorPage）负责取数与落库；输入与点击的交互归 e2e（D-112）。
 * 文案走 `messages.pages` 的双语表（语言由启动时的 `?lang=` 定，见 ADR-0024）。
 *
 * S3 的字段编辑边界（ADR-0031 / D-164）：section / gallery 改标题与取材，
 * section 另可改本地化 intro（gallery 在 data-model.md §6.3 里没有 intro）；
 * catalog 条目可增删移动并改字段；未知模块类型只读。模块顺序只随上移/下移变。
 */
import { useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import { ConfirmDialog } from '@psb/ui-kit';

import { interpolate, messages } from '../../app/messages.js';
import { routeToHash } from '../../app/router.js';
import {
  buttonStyle,
  headingStyle,
  inputStyle,
  mutedStyle,
  pageStyle,
  stackStyle,
} from '../../app/styles.js';
import type {
  AssetSummaryView,
  CollectionSummaryView,
  ErrorKind,
  PageSummaryView,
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
}

/** 简介区：多行文本域，普通换行（不是 Markdown 源文，按用户写的行看）。 */
const introAreaStyle: CSSProperties = {
  ...inputStyle,
  width: '100%',
  minHeight: '6rem',
  resize: 'vertical',
};

/** 正文区：Markdown 源文编辑（与作品编辑页的正文同款，保存随同一笔补丁落盘）。 */
const bodyAreaStyle: CSSProperties = {
  ...inputStyle,
  width: '100%',
  minHeight: '10rem',
  resize: 'vertical',
  fontFamily: 'var(--mono, monospace)',
};

const statusStyle: CSSProperties = {
  border: '1px solid var(--line)',
  padding: 'var(--space-1) var(--space-2)',
  margin: '0 0 var(--space-3)',
};

const moduleEditorStyle: CSSProperties = {
  display: 'grid',
  gap: 'var(--space-1)',
  borderLeft: '2px solid var(--line)',
  padding: 'var(--space-1) 0 var(--space-1) var(--space-2)',
  margin: 'var(--space-1) 0 var(--space-2)',
};

const entryEditorStyle: CSSProperties = {
  ...moduleEditorStyle,
  borderLeftColor: 'var(--gold-dim)',
};

const inlineRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--space-2)',
  flexWrap: 'wrap',
};

const issueListStyle: CSSProperties = {
  margin: 'var(--space-1) 0 0',
  paddingInlineStart: 'var(--space-4)',
};

export function PageEditorView(props: PageEditorViewProps): ReactElement {
  const text = messages.pages;

  if (props.state.status === 'loading') {
    return (
      <div style={pageStyle}>
        <h2 style={headingStyle}>{text.editorHeading}</h2>
        <BackLink label={text.backToList} />
        <p style={mutedStyle}>{text.loading}</p>
      </div>
    );
  }
  if (props.state.status === 'loadFailed') {
    return (
      <div style={pageStyle}>
        <h2 style={headingStyle}>{text.editorHeading}</h2>
        <BackLink label={text.backToList} />
        <p role="alert" style={statusStyle}>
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
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{text.editorHeading}</h2>
      <BackLink label={text.backToList} />
      <StatusLine dirty={dirty} saving={current.saving} outcome={current.outcome} />
      <ModuleList
        draft={current.draft}
        sourceLocale={props.sourceLocale}
        options={props}
        handlers={props}
      />
      <div style={stackStyle}>
        <label htmlFor="page-editor-title" style={mutedStyle}>
          {text.titleLabel}
        </label>
        <input
          id="page-editor-title"
          value={current.draft.title}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            props.onTitleChange(event.currentTarget.value)
          }
          style={inputStyle}
        />
        <label htmlFor="page-editor-intro" style={mutedStyle}>
          {text.introLabel + ' ' + interpolate(text.introLocale, { locale: props.sourceLocale })}
        </label>
        <textarea
          id="page-editor-intro"
          value={current.draft.intro}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
            props.onIntroChange(event.currentTarget.value)
          }
          style={introAreaStyle}
          spellCheck={false}
        />
        <label htmlFor="page-editor-body" style={mutedStyle}>
          {text.bodyLabel}
        </label>
        <textarea
          id="page-editor-body"
          value={current.draft.body}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
            props.onBodyChange(event.currentTarget.value)
          }
          style={bodyAreaStyle}
          spellCheck={false}
        />
        <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <input
            type="checkbox"
            checked={current.draft.inNavigation}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              props.onNavigationChange(event.currentTarget.checked)
            }
          />
          {text.navigationLabel}
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <input
            type="checkbox"
            checked={current.draft.withdrawn}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              props.onWithdrawnChange(event.currentTarget.checked)
            }
          />
          {text.withdrawnLabel}
        </label>
        <p style={mutedStyle}>{text.withdrawnHint}</p>
        <div>
          <button
            type="button"
            onClick={props.onSave}
            disabled={!dirty || current.saving || sectionTargetInvalid}
            style={buttonStyle}
            data-testid="page-save"
          >
            {current.saving ? text.saving : text.save}
          </button>
          {sectionTargetInvalid ? (
            <p data-testid="page-save-blocked" role="alert" style={mutedStyle}>
              {text.modulesSection.fields.sectionWarning}
            </p>
          ) : null}
        </div>
      </div>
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
 * 模块编排 + 字段编辑区（Wave 5 S5 / Wave 9 S3）：上移/下移/删除保留；
 * 每个模块下方展开字段编辑器。删除经 ConfirmDialog 确认一次（确认态在本组件
 * 内，不进草稿）。
 */
function ModuleList(props: {
  draft: PageDraft;
  sourceLocale: string;
  options: PageEditorOptions;
  handlers: ModuleEditHandlers;
}): ReactElement {
  const text = messages.pages.modulesSection;
  const [pendingRemove, setPendingRemove] = useState<number | null>(null);
  const sections = sectionTargetOptions(props.draft.modules);
  if (props.draft.modules.length === 0) {
    return (
      <p style={mutedStyle} data-testid="page-modules-empty">
        {text.empty}
      </p>
    );
  }
  return (
    <fieldset style={{ border: '1px solid var(--line)', margin: 0, padding: 'var(--space-2)' }}>
      <legend style={mutedStyle}>{text.heading}</legend>
      <ol
        style={{ margin: 0, paddingInlineStart: 'var(--space-4)' }}
        data-testid="page-modules-list"
      >
        {props.draft.modules.map((module, index) => (
          <li key={index} style={{ marginBottom: 'var(--space-1)' }}>
            {moduleLabel(module)}
            <button
              type="button"
              style={buttonStyle}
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
              style={buttonStyle}
              disabled={index === props.draft.modules.length - 1}
              aria-label={interpolate(text.moveDown, { index })}
              onClick={() => {
                props.handlers.onModuleMove(index, 1);
              }}
            >
              {text.moveDown}
            </button>
            <button
              type="button"
              style={buttonStyle}
              aria-label={interpolate(text.remove, { index })}
              onClick={() => {
                setPendingRemove(index);
              }}
            >
              {text.remove}
            </button>
            <ModuleEditor
              module={module}
              index={index}
              sourceLocale={props.sourceLocale}
              options={props.options}
              handlers={props.handlers}
              sections={sections}
            />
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
            props.handlers.onRemoveConfirm(pendingRemove);
          }
          setPendingRemove(null);
        }}
        onCancel={() => {
          setPendingRemove(null);
        }}
      />
    </fieldset>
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
      <p style={mutedStyle} data-testid={`module-${props.index}-unknown`}>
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
    <div style={moduleEditorStyle} data-testid={`module-${props.index}-editor`}>
      <label htmlFor={`module-${props.index}-title`} style={mutedStyle}>
        {text.title}
      </label>
      <input
        id={`module-${props.index}-title`}
        data-testid={`module-${props.index}-title`}
        value={content.title}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          props.handlers.onModuleTitleChange(props.index, event.currentTarget.value);
        }}
        style={inputStyle}
      />
      {introLocales.map((locale) => (
        <div key={locale}>
          <label htmlFor={`module-${props.index}-intro-${locale}`} style={mutedStyle}>
            {text.intro + interpolate(text.locale, { locale })}
          </label>
          <textarea
            id={`module-${props.index}-intro-${locale}`}
            data-testid={`module-${props.index}-intro-${locale}`}
            value={intro[locale] ?? ''}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
              props.handlers.onSectionIntroChange(props.index, locale, event.currentTarget.value);
            }}
            style={introAreaStyle}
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
      <label htmlFor={`module-${props.index}-source-mode`} style={mutedStyle}>
        {fields.source}
      </label>
      <select
        id={`module-${props.index}-source-mode`}
        data-testid={`module-${props.index}-source-mode`}
        value={props.source?.mode ?? ''}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          const mode = event.currentTarget.value;
          if (mode === 'follow' || mode === 'fixed') {
            props.handlers.onSourceModeChange(props.index, mode);
          }
        }}
        style={inputStyle}
      >
        <option value="" disabled>
          {fields.chooseSource}
        </option>
        <option value="follow" disabled={props.options.collections.length === 0}>
          {text.sourceLabels.follow}
        </option>
        <option value="fixed">{text.sourceLabels.fixed}</option>
      </select>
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
      <label htmlFor={`module-${props.index}-follow-collection`} style={mutedStyle}>
        {fields.collection}
      </label>
      <select
        id={`module-${props.index}-follow-collection`}
        data-testid={`module-${props.index}-follow-collection`}
        value={props.source.collectionId}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          props.handlers.onFollowSourceChange(props.index, {
            collectionId: event.currentTarget.value,
          });
        }}
        style={inputStyle}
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
      <label style={inlineRowStyle}>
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
      <ul
        data-testid={`module-${props.index}-fixed-list`}
        style={{ margin: 0, paddingInlineStart: 'var(--space-4)' }}
      >
        {props.source.workIds.map((workId, position) => (
          <li key={workId} style={inlineRowStyle}>
            {workLabel(props.options.works, workId)}
            <button
              type="button"
              style={buttonStyle}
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
              style={buttonStyle}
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
              style={buttonStyle}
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
      <div style={inlineRowStyle}>
        <select
          data-testid={`module-${props.index}-fixed-picker`}
          aria-label={fields.chooseWork}
          value={picked}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            setPicked(event.currentTarget.value);
          }}
          style={inputStyle}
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
          style={buttonStyle}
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
    <div style={moduleEditorStyle} data-testid={`module-${props.moduleIndex}-catalog`}>
      {props.entries.length === 0 ? <p style={mutedStyle}>{fields.noEntries}</p> : null}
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
          style={buttonStyle}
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
    <section style={entryEditorStyle} data-testid={testPrefix}>
      <div style={inlineRowStyle}>
        <strong>{interpolate(fields.entryHeading, { index: entryIndex + 1 })}</strong>
        <button
          type="button"
          style={buttonStyle}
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
          style={buttonStyle}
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
          style={buttonStyle}
          data-testid={`${testPrefix}-remove`}
          aria-label={`${fields.removeEntry} ${entryIndex + 1}`}
          onClick={() => {
            props.handlers.onCatalogEntryRemove(moduleIndex, entryIndex);
          }}
        >
          {fields.removeEntry}
        </button>
      </div>
      <label htmlFor={`${testPrefix}-title`} style={mutedStyle}>
        {fields.entryTitle}
      </label>
      <input
        id={`${testPrefix}-title`}
        data-testid={`${testPrefix}-title`}
        value={entry.title}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          patch({ title: event.currentTarget.value });
        }}
        style={inputStyle}
      />
      <label htmlFor={`${testPrefix}-intro`} style={mutedStyle}>
        {fields.entryIntro}
      </label>
      <textarea
        id={`${testPrefix}-intro`}
        data-testid={`${testPrefix}-intro`}
        value={entry.intro}
        onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
          patch({ intro: event.currentTarget.value });
        }}
        style={introAreaStyle}
        spellCheck={false}
      />
      <label htmlFor={`${testPrefix}-image`} style={mutedStyle}>
        {fields.image}
      </label>
      <select
        id={`${testPrefix}-image`}
        data-testid={`${testPrefix}-image`}
        value={entry.imageAssetId ?? ''}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          const value = event.currentTarget.value;
          patch({ imageAssetId: value === '' ? null : value });
        }}
        style={inputStyle}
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
      <label htmlFor={`${testPrefix}-target-kind`} style={mutedStyle}>
        {fields.target}
      </label>
      <select
        id={`${testPrefix}-target-kind`}
        data-testid={`${testPrefix}-target-kind`}
        value={entry.target.kind}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          const kind = event.currentTarget.value;
          patch({
            target: targetOfKind(kind, props.options.pages, props.sections),
          });
        }}
        style={inputStyle}
      >
        <option value="page" disabled={props.options.pages.length === 0}>
          {fields.targetKinds.page}
        </option>
        <option value="section" disabled={props.sections.length === 0}>
          {fields.targetKinds.section}
        </option>
        <option value="missing">{fields.targetKinds.missing}</option>
      </select>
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
      <label style={inlineRowStyle}>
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
    <>
      <label htmlFor={`${props.testPrefix}-target-page`} style={mutedStyle}>
        {fields.targetPage}
      </label>
      <select
        id={`${props.testPrefix}-target-page`}
        data-testid={`${props.testPrefix}-target-page`}
        value={props.target.pageId}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          props.onChange(event.currentTarget.value);
        }}
        style={inputStyle}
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
    </>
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
    <>
      <label htmlFor={`${props.testPrefix}-target-section`} style={mutedStyle}>
        {fields.targetSection}
      </label>
      <select
        id={`${props.testPrefix}-target-section`}
        data-testid={`${props.testPrefix}-target-section`}
        value={String(props.target.index)}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          props.onChange(Number(event.currentTarget.value));
        }}
        style={inputStyle}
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
        <p data-testid={`${props.testPrefix}-section-warning`} style={mutedStyle}>
          {fields.sectionWarning}
        </p>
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

function BackLink(props: { label: string }): ReactElement {
  return (
    <p style={mutedStyle}>
      <a href={routeToHash('pages')}>{props.label}</a>
    </p>
  );
}

function StatusLine(props: {
  dirty: boolean;
  saving: boolean;
  outcome: PageSaveOutcome | null;
}): ReactElement | null {
  if (props.saving) {
    return (
      <p role="status" style={statusStyle}>
        {messages.pages.saving}
      </p>
    );
  }
  if (props.outcome?.kind === 'failed') {
    return (
      <div role="alert" style={statusStyle}>
        <p style={{ margin: 0 }}>
          {messages.pages.errorKinds[props.outcome.errorKind]}
          {props.outcome.path === undefined
            ? null
            : ' ' +
              interpolate(messages.pages.fileMissing, {
                path: props.outcome.path,
              })}
        </p>
        {props.outcome.issues === undefined || props.outcome.issues.length === 0 ? null : (
          <ul data-testid="page-save-issues" style={issueListStyle}>
            {props.outcome.issues.map((issue, index) => (
              <li key={index}>
                {issue.path}
                {issue.expected === undefined ? null : '：' + issue.expected}
                {issue.received === undefined
                  ? null
                  : ' ' + interpolate(messages.pages.receivedValue, { value: issue.received })}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  if (props.outcome?.kind === 'saved' && !props.dirty) {
    return (
      <p role="status" style={statusStyle}>
        {messages.pages.saved}
      </p>
    );
  }
  if (props.dirty) {
    return <p style={mutedStyle}>{messages.pages.dirty}</p>;
  }
  return null;
}
