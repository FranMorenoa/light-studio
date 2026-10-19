/**
 * 组照编辑页的纯展示层：全部状态由 props 给出，无数据请求、无副作用。
 *
 * 与单图编辑页（WorkEditorView）同款分工：单测用 renderToStaticMarkup 逐态
 * 断言，容器（SeriesEditorPage）负责取数与保存，输入点击的交互细节归 e2e
 * （D-112）。成员行的「上移 / 下移 / 设封面 / 移出」只是把草稿运算交给
 * series-editor-model 的纯函数，这里不做业务判断。
 */
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';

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
import type { MemberMove, SeriesDraft } from './series-editor-model.js';
import { canRemoveMember, isDirty, memberLabel } from './series-editor-model.js';

/** 一次保存的结局；失败保留信封的 errorKind。 */
export type SeriesSaveOutcome =
  Readonly<{ kind: 'saved' }> | Readonly<{ kind: 'failed'; errorKind: ErrorKind }>;

/** 解散（delete 路由）的进行态与结局；失败带被哪些页面引用的 paths。 */
export type DissolveState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'armed' }>
  | Readonly<{ phase: 'running' }>
  | Readonly<{ phase: 'failed'; errorKind: ErrorKind; paths?: readonly string[] }>;

/** 编辑页的三种局面：读取中 / 读取失败 / 就绪（草稿 + 上次落盘值 + 各进行态）。 */
export type SeriesEditorViewState =
  | Readonly<{ status: 'loading' }>
  | Readonly<{ status: 'loadFailed'; errorKind: ErrorKind; path?: string }>
  | Readonly<{
      status: 'ready';
      draft: SeriesDraft;
      /** 上次保存落盘的值：脏标记 = 草稿 ≠ 落盘值（series-editor-model 的 isDirty）。 */
      saved: SeriesDraft;
      saving: boolean;
      outcome: SeriesSaveOutcome | null;
      dissolve: DissolveState;
    }>;

export interface SeriesEditorViewProps {
  readonly state: SeriesEditorViewState;
  /** 素材列表（`/api/state` 的 assets 投影）：成员 id 翻标题用。 */
  readonly assets: readonly { readonly id: string; readonly title: string }[];
  readonly onTitleChange: (title: string) => void;
  readonly onMoveMember: (id: string, direction: MemberMove) => void;
  readonly onSetCover: (id: string) => void;
  readonly onCoverFollowsFirst: () => void;
  readonly onRemoveMember: (id: string) => void;
  readonly onSave: () => void;
  readonly onArmDissolve: () => void;
  readonly onCancelDissolve: () => void;
  readonly onDissolve: () => void;
}

const statusStyle: CSSProperties = {
  border: '1px solid var(--line)',
  padding: 'var(--space-1) var(--space-2)',
  margin: '0 0 var(--space-3)',
};

const memberRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 'var(--space-2)',
  padding: 'var(--space-2) var(--space-3)',
  border: '1px solid var(--line)',
};

const smallButtonStyle: CSSProperties = {
  ...buttonStyle,
  fontSize: 'var(--text-sm)',
};

export function SeriesEditorView(props: SeriesEditorViewProps): ReactElement {
  const text = messages.series;
  if (props.state.status === 'loading') {
    return (
      <div style={pageStyle}>
        <h2 style={headingStyle}>{text.heading}</h2>
        <BackLink />
        <p style={mutedStyle}>{text.loading}</p>
      </div>
    );
  }
  if (props.state.status === 'loadFailed') {
    return (
      <div style={pageStyle}>
        <h2 style={headingStyle}>{text.heading}</h2>
        <BackLink />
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
  const dirty = isDirty(current.draft, current.saved);
  const removable = canRemoveMember(current.draft.members);
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{text.heading}</h2>
      <BackLink />
      <StatusLine
        saving={current.saving}
        dirty={dirty}
        outcome={current.outcome}
        dissolve={current.dissolve}
      />
      <div style={stackStyle}>
        <label htmlFor="series-editor-title" style={mutedStyle}>
          {text.titleLabel}
        </label>
        <input
          id="series-editor-title"
          value={current.draft.title}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            props.onTitleChange(event.currentTarget.value)
          }
          style={inputStyle}
        />

        <h3 style={{ margin: 'var(--space-3) 0 0' }}>{text.membersHeading}</h3>
        <p style={mutedStyle}>
          {interpolate(text.memberCount, { count: current.draft.members.length })}
        </p>
        <ol
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'grid',
            gap: 'var(--space-2)',
          }}
        >
          {current.draft.members.map((id, index) => {
            const isCover = current.draft.coverAssetId === id;
            return (
              <li key={id} style={memberRowStyle}>
                <span>{index + 1}</span>
                <strong>{memberLabel(props.assets, id)}</strong>
                {isCover ? <span>{text.coverMark}</span> : null}
                <button
                  type="button"
                  style={smallButtonStyle}
                  disabled={index === 0}
                  onClick={() => props.onMoveMember(id, 'up')}
                >
                  {text.moveUp}
                </button>
                <button
                  type="button"
                  style={smallButtonStyle}
                  disabled={index === current.draft.members.length - 1}
                  onClick={() => props.onMoveMember(id, 'down')}
                >
                  {text.moveDown}
                </button>
                <button
                  type="button"
                  style={smallButtonStyle}
                  disabled={isCover}
                  onClick={() => props.onSetCover(id)}
                >
                  {text.setCover}
                </button>
                <button
                  type="button"
                  style={smallButtonStyle}
                  disabled={!removable}
                  title={removable ? undefined : text.removeLastHint}
                  onClick={() => props.onRemoveMember(id)}
                >
                  {text.removeMember}
                </button>
              </li>
            );
          })}
        </ol>
        {!removable ? <p style={mutedStyle}>{text.removeLastHint}</p> : null}
        {current.draft.coverAssetId === null ? null : (
          <button type="button" style={smallButtonStyle} onClick={props.onCoverFollowsFirst}>
            {text.coverFollowsFirst}
          </button>
        )}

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

      <DissolveSection
        dissolve={current.dissolve}
        onArm={props.onArmDissolve}
        onCancel={props.onCancelDissolve}
        onConfirm={props.onDissolve}
      />
    </div>
  );
}

function BackLink(): ReactElement {
  return (
    <p style={mutedStyle}>
      <a href={routeToHash('works')}>{messages.series.backToList}</a>
    </p>
  );
}

function StatusLine(props: {
  saving: boolean;
  dirty: boolean;
  outcome: SeriesSaveOutcome | null;
  dissolve: DissolveState;
}): ReactElement | null {
  const text = messages.series;
  if (props.dissolve.phase === 'running') {
    return (
      <p role="status" style={statusStyle}>
        {text.dissolving}
      </p>
    );
  }
  if (props.saving) {
    return (
      <p role="status" style={statusStyle}>
        {text.saving}
      </p>
    );
  }
  if (props.outcome?.kind === 'failed') {
    return (
      <p role="alert" style={statusStyle}>
        {text.saveFailed}：{text.errorKinds[props.outcome.errorKind]}
      </p>
    );
  }
  if (props.outcome?.kind === 'saved' && !props.dirty) {
    return (
      <p role="status" style={statusStyle}>
        {text.saved}
      </p>
    );
  }
  if (props.dirty) {
    return <p style={mutedStyle}>{text.dirty}</p>;
  }
  return null;
}

/** 解散整组：两段式确认（先「解散整组」武装，再「确认解散」走 delete 路由）。 */
function DissolveSection(props: {
  dissolve: DissolveState;
  onArm: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  const text = messages.series;
  return (
    <section
      aria-label={text.dissolveHeading}
      style={{
        marginTop: 'var(--space-4)',
        padding: 'var(--space-3)',
        border: '1px solid var(--line)',
      }}
    >
      <h3 style={{ margin: '0 0 var(--space-2)' }}>{text.dissolveHeading}</h3>
      {props.dissolve.phase === 'failed' ? (
        <p role="alert" style={statusStyle}>
          {text.dissolveBlocked}：{text.errorKinds[props.dissolve.errorKind]}
          {props.dissolve.paths === undefined
            ? null
            : ' ' +
              interpolate(text.referencedPaths, {
                paths: props.dissolve.paths.join('、'),
              })}
        </p>
      ) : null}
      {props.dissolve.phase === 'armed' ? (
        <>
          <p style={mutedStyle}>{text.dissolveConfirm}</p>
          <button type="button" style={buttonStyle} onClick={props.onConfirm}>
            {text.dissolveConfirmYes}
          </button>{' '}
          <button type="button" style={buttonStyle} onClick={props.onCancel}>
            {text.dissolveCancel}
          </button>
        </>
      ) : (
        <button
          type="button"
          style={buttonStyle}
          disabled={props.dissolve.phase === 'running'}
          onClick={props.onArm}
        >
          {text.dissolve}
        </button>
      )}
    </section>
  );
}
