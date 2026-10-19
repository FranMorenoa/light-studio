/**
 * 页面编辑页的纯展示层（Wave 4 S5）：全部状态由 props 给出，无数据请求、无副作用。
 *
 * 与 WorkEditorView 同款分工：单测用 renderToStaticMarkup 逐态断言；容器
 * （PageEditorPage）负责取数与落库；输入与点击的交互归 e2e（D-112）。
 * 文案走 `messages.pages` 的双语表（语言由启动时的 `?lang=` 定，见 ADR-0024）。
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
import type { ErrorKind } from '../../data/types.js';
import { isPageDirty } from './page-editor-model.js';
import type { PageDraft } from './page-editor-model.js';

/** 一次保存的结局；失败保留信封的 errorKind 与可选文件路径。 */
export type PageSaveOutcome =
  Readonly<{ kind: 'saved' }> | Readonly<{ kind: 'failed'; errorKind: ErrorKind; path?: string }>;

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

export interface PageEditorViewProps {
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
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{text.editorHeading}</h2>
      <BackLink label={text.backToList} />
      <StatusLine dirty={dirty} saving={current.saving} outcome={current.outcome} />
      <ModuleList
        draft={current.draft}
        onModuleMove={props.onModuleMove}
        onRemoveConfirm={props.onRemoveConfirm}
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
            disabled={!dirty || current.saving}
            style={buttonStyle}
          >
            {current.saving ? text.saving : text.save}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * 模块编排区（Wave 5 S5）：只展示与排序，不编辑模块内部字段（范围限定）。
 * 删除经 ConfirmDialog 确认一次（确认态在本组件内，不进草稿）。
 */
function ModuleList(props: {
  draft: PageDraft;
  onModuleMove: (index: number, delta: -1 | 1) => void;
  onRemoveConfirm: (index: number) => void;
}): ReactElement {
  const text = messages.pages.modulesSection;
  const [pendingRemove, setPendingRemove] = useState<number | null>(null);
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
                props.onModuleMove(index, -1);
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
                props.onModuleMove(index, 1);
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
            props.onRemoveConfirm(pendingRemove);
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
      <p role="alert" style={statusStyle}>
        {messages.pages.errorKinds[props.outcome.errorKind]}
        {props.outcome.path === undefined
          ? null
          : ' ' +
            interpolate(messages.pages.fileMissing, {
              path: props.outcome.path,
            })}
      </p>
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
