/**
 * 作品编辑页的纯展示层：全部状态由 props 给出，无数据请求、无副作用。
 *
 * 单测用 renderToStaticMarkup 逐态断言（脏标记、保存中、失败信封），容器
 * （WorkEditorPage）负责取数与落库；交互细节（输入、点击）归 e2e（D-112）。
 * 文案按 `lang` 查 `workEditorMessages` 的双语表；错误只显示 errorKind 对应的
 * 一句话，invalid-state 额外带文件路径（信封 precondition 的 path）。
 */
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';

import { interpolate, workEditorMessages } from '../../app/messages.js';
import type { StudioLang } from '../../app/messages.js';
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

/** 一次保存的结局；失败保留信封的 errorKind 与可选文件路径。 */
export type WorkSaveOutcome =
  Readonly<{ kind: 'saved' }> | Readonly<{ kind: 'failed'; errorKind: ErrorKind; path?: string }>;

/** 编辑页的三种局面：读取中 / 读取失败 / 就绪（含编辑与保存的进行态）。 */
export type WorkEditorViewState =
  | Readonly<{ status: 'loading' }>
  | Readonly<{ status: 'loadFailed'; errorKind: ErrorKind; path?: string }>
  | Readonly<{
      status: 'ready';
      title: string;
      body: string;
      /** 上次保存落盘的值：脏标记 = 当前值 ≠ 落盘值。 */
      savedTitle: string;
      savedBody: string;
      saving: boolean;
      outcome: WorkSaveOutcome | null;
    }>;

export interface WorkEditorViewProps {
  readonly lang: StudioLang;
  readonly state: WorkEditorViewState;
  readonly onTitleChange: (title: string) => void;
  readonly onBodyChange: (body: string) => void;
  readonly onSave: () => void;
}

/** 正文区：等宽、可滚动、不换行折行（Markdown 源文按用户写的行看）。 */
const bodyAreaStyle: CSSProperties = {
  ...inputStyle,
  fontFamily: 'var(--mono, ui-monospace, monospace)',
  fontSize: 'var(--text-sm)',
  width: '100%',
  minHeight: '18rem',
  resize: 'vertical',
  overflow: 'auto',
  whiteSpace: 'pre',
};

const statusStyle: CSSProperties = {
  border: '1px solid var(--line)',
  padding: 'var(--space-1) var(--space-2)',
  margin: '0 0 var(--space-3)',
};

export function WorkEditorView(props: WorkEditorViewProps): ReactElement {
  const text = workEditorMessages[props.lang];

  if (props.state.status === 'loading') {
    return (
      <div style={pageStyle}>
        <h2 style={headingStyle}>{text.heading}</h2>
        <BackLink label={text.backToList} />
        <p style={mutedStyle}>{text.loading}</p>
      </div>
    );
  }
  if (props.state.status === 'loadFailed') {
    return (
      <div style={pageStyle}>
        <h2 style={headingStyle}>{text.heading}</h2>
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
  const dirty = current.title !== current.savedTitle || current.body !== current.savedBody;
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{text.heading}</h2>
      <BackLink label={text.backToList} />
      <StatusLine text={text} dirty={dirty} saving={current.saving} outcome={current.outcome} />
      <div style={stackStyle}>
        <label htmlFor="work-editor-title" style={mutedStyle}>
          {text.titleLabel}
        </label>
        <input
          id="work-editor-title"
          value={current.title}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            props.onTitleChange(event.currentTarget.value)
          }
          style={inputStyle}
        />
        <label htmlFor="work-editor-body" style={mutedStyle}>
          {text.bodyLabel}
        </label>
        <textarea
          id="work-editor-body"
          value={current.body}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
            props.onBodyChange(event.currentTarget.value)
          }
          style={bodyAreaStyle}
          spellCheck={false}
        />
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

function BackLink(props: { label: string }): ReactElement {
  return (
    <p style={mutedStyle}>
      <a href={routeToHash('works')}>{props.label}</a>
    </p>
  );
}

function StatusLine(props: {
  text: (typeof workEditorMessages)[StudioLang];
  dirty: boolean;
  saving: boolean;
  outcome: WorkSaveOutcome | null;
}): ReactElement | null {
  if (props.saving) {
    return (
      <p role="status" style={statusStyle}>
        {props.text.saving}
      </p>
    );
  }
  if (props.outcome?.kind === 'failed') {
    return (
      <p role="alert" style={statusStyle}>
        {props.text.errorKinds[props.outcome.errorKind]}
        {props.outcome.path === undefined
          ? null
          : ' ' + interpolate(props.text.fileMissing, { path: props.outcome.path })}
      </p>
    );
  }
  if (props.outcome?.kind === 'saved' && !props.dirty) {
    return (
      <p role="status" style={statusStyle}>
        {props.text.saved}
      </p>
    );
  }
  if (props.dirty) {
    return <p style={mutedStyle}>{props.text.dirty}</p>;
  }
  return null;
}
