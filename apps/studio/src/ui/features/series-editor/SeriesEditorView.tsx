/**
 * 组照编辑页的纯展示层：全部状态由 props 给出，无数据请求、无副作用。
 *
 * 骨架与 S3 统一：页头 + 1.5fr/1fr（成员编排 / 整组信息）+ 吸底保存条。
 * 左列成员行是 94×115 缩略图、序号、「n / total」位置提示、封面单选与
 * 上移 / 下移 / 移出；右列是标题（字素计数 n/20）与只读整组信息，解散
 * 入口放在右列底部，确认走 ConfirmDialog。
 *
 * 与单图编辑页（WorkEditorView）同款分工：单测用 renderToStaticMarkup 逐态
 * 断言，容器（SeriesEditorPage）负责取数与保存，输入点击的交互细节归 e2e
 * （D-112）。成员行的操作只是把草稿运算交给 series-editor-model 的纯函数，
 * 这里不做业务判断。
 */
import type { ChangeEvent, ReactElement } from 'react';
import {
  Badge,
  ConfirmDialog,
  FieldGroup,
  InlineAlert,
  PageHeader,
  SaveDock,
  Skeleton,
  SurfaceCard,
} from '@psb/ui-kit';
import type { PageHeaderBreadcrumb, SaveDockState } from '@psb/ui-kit';

import { interpolate, messages } from '../../app/messages.js';
import { routeToHash } from '../../app/router.js';
import { countGraphemes, TITLE_LIMIT } from '../../app/title.js';
import { useAssetImageUrl } from '../../data/image-context.js';
import type { ErrorKind } from '../../data/types.js';
import type { MemberMove, SeriesDraft } from './series-editor-model.js';
import { canRemoveMember, isDirty, memberLabel } from './series-editor-model.js';

/** 一次保存的结局；失败保留信封的 errorKind 与可选文件路径。 */
export type SeriesSaveOutcome =
  Readonly<{ kind: 'saved' }> | Readonly<{ kind: 'failed'; errorKind: ErrorKind; path?: string }>;

/** 解散（delete 路由）的进行态与结局；失败带被哪些页面引用的 paths。 */
export type DissolveState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'armed' }>
  | Readonly<{ phase: 'running' }>
  | Readonly<{
      phase: 'failed';
      errorKind: ErrorKind;
      paths?: readonly string[];
    }>;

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
      /** 本次会话保存成功的时刻（HH:mm）；失败或未保存时缺省。 */
      savedAt?: string;
    }>;

export interface SeriesEditorViewProps {
  readonly state: SeriesEditorViewState;
  /** 素材列表（`/api/state` 的 assets 投影）：成员 id 翻标题用。 */
  readonly assets: readonly { readonly id: string; readonly title: string }[];
  /** 未保存离开的确认框是否打开（容器拦截导航后置真）。 */
  readonly leaveOpen?: boolean;
  readonly onTitleChange: (title: string) => void;
  readonly onMoveMember: (id: string, direction: MemberMove) => void;
  readonly onSetCover: (id: string) => void;
  readonly onCoverFollowsFirst: () => void;
  readonly onRemoveMember: (id: string) => void;
  readonly onSave: () => void;
  readonly onArmDissolve: () => void;
  readonly onCancelDissolve: () => void;
  readonly onDissolve: () => void;
  readonly onLeaveStay?: () => void;
  readonly onLeaveDiscard?: () => void;
  readonly onLeaveSave?: () => void;
}

type ReadyState = Extract<SeriesEditorViewState, { status: 'ready' }>;
type SeriesText = typeof messages.series;

const noop = (): void => undefined;

export function SeriesEditorView(props: SeriesEditorViewProps): ReactElement {
  const text = messages.series;
  const backLink = (
    <a className="psb-button psb-button--ghost" href={routeToHash('works')}>
      {text.backToList}
    </a>
  );
  // 面包屑只在就绪后出现（作品 → 标题）；读取中 / 读取失败只渲染一级会被
  // 标成「当前页」，语义不对，留给返回链接承担导航。
  const breadcrumb: readonly PageHeaderBreadcrumb[] | undefined =
    props.state.status === 'ready'
      ? [
          { label: messages.nav.works, href: routeToHash('works') },
          { label: props.state.draft.title.trim() || text.untitled },
        ]
      : undefined;

  if (props.state.status === 'loading') {
    return (
      <div className="psb-editor-page" data-psb="series-editor">
        <PageHeader
          breadcrumb={breadcrumb}
          breadcrumbLabel={messages.app.breadcrumbLabel}
          title={text.heading}
          actions={backLink}
        />
        <Skeleton label={text.loading} variant="card" lines={4} />
      </div>
    );
  }
  if (props.state.status === 'loadFailed') {
    return (
      <div className="psb-editor-page" data-psb="series-editor">
        <PageHeader
          breadcrumb={breadcrumb}
          breadcrumbLabel={messages.app.breadcrumbLabel}
          title={text.heading}
          actions={backLink}
        />
        <InlineAlert tone="danger" title={text.loadFailed}>
          <p>
            {text.errorKinds[props.state.errorKind]}
            {props.state.path === undefined
              ? null
              : ' ' + interpolate(text.fileMissing, { path: props.state.path })}
          </p>
        </InlineAlert>
      </div>
    );
  }

  const current = props.state;
  const dirty = isDirty(current.draft, current.saved);
  const removable = canRemoveMember(current.draft.members);
  const titleCount = countGraphemes(current.draft.title);
  const overLimit = titleCount > TITLE_LIMIT;
  const coverValue =
    current.draft.coverAssetId === null
      ? text.coverFollowsFirst
      : memberLabel(props.assets, current.draft.coverAssetId);
  const dockState: SaveDockState = current.saving
    ? 'saving'
    : current.outcome?.kind === 'failed'
      ? 'failed'
      : dirty
        ? 'dirty'
        : 'saved';
  const dockError =
    current.outcome?.kind === 'failed'
      ? text.errorKinds[current.outcome.errorKind] +
        (current.outcome.path === undefined
          ? ''
          : ' ' + interpolate(text.fileMissing, { path: current.outcome.path }))
      : undefined;

  return (
    <div className="psb-editor-page" data-psb="series-editor">
      <PageHeader
        breadcrumb={breadcrumb}
        breadcrumbLabel={messages.app.breadcrumbLabel}
        title={text.heading}
        actions={backLink}
      />
      <div className="psb-series-grid" data-psb="series-editor-grid">
        <section className="psb-series-members" data-psb="series-members">
          <div className="psb-editor-panel-head">
            <h2 className="psb-editor-panel-title">{text.membersHeading}</h2>
            <span className="psb-editor-panel-note">
              {interpolate(text.memberCount, { count: current.draft.members.length })}
            </span>
          </div>
          {current.draft.members.length === 0 ? (
            <p className="psb-editor-muted">{text.membersEmpty}</p>
          ) : (
            <ol className="psb-series-list">
              {current.draft.members.map((id, index) => {
                const isCover = current.draft.coverAssetId === id;
                const label = memberLabel(props.assets, id);
                return (
                  <li
                    className="psb-series-member"
                    data-cover={isCover ? 'true' : undefined}
                    data-psb="series-member"
                    key={id}
                  >
                    <span className="psb-series-index">{String(index + 1).padStart(2, '0')}</span>
                    <MemberThumb assetId={id} />
                    <div className="psb-series-member-main">
                      <strong className="psb-series-member-title">{label}</strong>
                      <label className="psb-series-cover">
                        <input
                          checked={isCover}
                          data-asset={id}
                          data-psb="series-cover-radio"
                          name="series-cover"
                          onChange={() => props.onSetCover(id)}
                          type="radio"
                        />
                        <span>{text.coverRadio}</span>
                      </label>
                      <span className="psb-series-member-meta">
                        <span className="psb-series-position" data-psb="series-position">
                          {index + 1} / {current.draft.members.length}
                        </span>
                        {isCover ? <Badge tone="gold">{text.coverMark}</Badge> : null}
                      </span>
                    </div>
                    <div className="psb-series-member-actions">
                      <button
                        className="psb-button psb-button--sm"
                        data-psb="series-up"
                        disabled={index === 0}
                        onClick={() => props.onMoveMember(id, 'up')}
                        type="button"
                      >
                        {text.moveUp}
                      </button>
                      <button
                        className="psb-button psb-button--sm"
                        data-psb="series-down"
                        disabled={index === current.draft.members.length - 1}
                        onClick={() => props.onMoveMember(id, 'down')}
                        type="button"
                      >
                        {text.moveDown}
                      </button>
                      <button
                        className="psb-button psb-button--sm"
                        data-psb="series-remove"
                        disabled={!removable}
                        onClick={() => props.onRemoveMember(id)}
                        title={removable ? undefined : text.removeLastHint}
                        type="button"
                      >
                        {text.removeMember}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <label className="psb-series-cover-mode">
            <input
              checked={current.draft.coverAssetId === null}
              data-psb="series-cover-follow"
              name="series-cover"
              onChange={props.onCoverFollowsFirst}
              type="radio"
            />
            <span>{text.coverFollowsFirst}</span>
            <span className="psb-series-cover-hint">{text.coverFollowsFirstHint}</span>
          </label>
          {removable ? null : <InlineAlert tone="warning" title={text.removeLastHint} />}
        </section>

        <div className="psb-editor-form">
          <SurfaceCard
            actions={
              <Badge tone="gold">
                {interpolate(text.memberCountBadge, { count: current.draft.members.length })}
              </Badge>
            }
            title={text.infoHeading}
          >
            <FieldGroup
              {...(overLimit
                ? { error: interpolate(text.titleLimit, { limit: TITLE_LIMIT }) }
                : {})}
              hint={text.titleHint}
              htmlFor="series-editor-title"
              label={text.titleLabel}
            >
              <div className="psb-title-field">
                <input
                  aria-describedby="series-title-count"
                  aria-invalid={overLimit ? true : undefined}
                  className="psb-input"
                  id="series-editor-title"
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    props.onTitleChange(event.currentTarget.value)
                  }
                  value={current.draft.title}
                />
                <span
                  className="psb-title-counter"
                  data-over={overLimit ? 'true' : undefined}
                  id="series-title-count"
                >
                  {titleCount} / {TITLE_LIMIT}
                </span>
              </div>
            </FieldGroup>
            <dl className="psb-meta-list">
              <div>
                <dt>{text.coverLabel}</dt>
                <dd data-psb="series-cover-value">{coverValue}</dd>
              </div>
              <div>
                <dt>{text.membersLabel}</dt>
                <dd>
                  {interpolate(text.memberCountBadge, { count: current.draft.members.length })}
                </dd>
              </div>
            </dl>
            <p className="psb-editor-muted">{text.seriesNote}</p>
          </SurfaceCard>

          <DissolveCard dissolve={current.dissolve} onArm={props.onArmDissolve} text={text} />
        </div>
      </div>

      <SaveDock
        {...(dockError === undefined ? {} : { error: dockError })}
        message={dockMessage(dockState, current, text)}
        onSave={props.onSave}
        saveDisabled={!dirty || overLimit}
        saveLabel={current.saving ? text.saving : text.save}
        shortcutLabel={saveShortcutLabel()}
        state={dockState}
      />

      <ConfirmDialog
        cancelLabel={text.dissolveCancel}
        confirmLabel={text.dissolveConfirmYes}
        message={text.dissolveConfirm}
        onCancel={props.onCancelDissolve}
        onConfirm={props.onDissolve}
        open={current.dissolve.phase === 'armed' || current.dissolve.phase === 'running'}
        pending={current.dissolve.phase === 'running'}
        pendingLabel={text.dissolving}
        title={text.dissolve}
        tone="danger"
      />

      <ConfirmDialog
        alternateAction={{
          label: text.leaveDiscard,
          onClick: props.onLeaveDiscard ?? noop,
        }}
        cancelLabel={text.leaveStay}
        confirmLabel={text.leaveSaveAndLeave}
        message={text.leaveMessage}
        onCancel={props.onLeaveStay ?? noop}
        onConfirm={props.onLeaveSave ?? noop}
        open={props.leaveOpen === true}
        pending={current.saving}
        pendingLabel={text.saving}
        title={text.leaveTitle}
      />
    </div>
  );
}

function dockMessage(state: SaveDockState, current: ReadyState, text: SeriesText): string {
  if (state === 'saving') {
    return text.saving;
  }
  if (state === 'failed') {
    return text.saveFailed;
  }
  if (state === 'dirty') {
    return text.dirty;
  }
  return current.savedAt === undefined
    ? text.clean
    : interpolate(text.savedAt, { time: current.savedAt });
}

function MemberThumb(props: { readonly assetId: string }): ReactElement {
  const url = useAssetImageUrl(props.assetId, 480);
  return (
    <span
      className="psb-series-thumb"
      data-image={url === null ? 'placeholder' : 'ready'}
      data-psb="series-thumb"
    >
      {url === null ? (
        <span aria-hidden="true" className="psb-series-thumb-placeholder" />
      ) : (
        <img alt="" src={url} />
      )}
    </span>
  );
}

function DissolveCard(props: {
  readonly dissolve: DissolveState;
  readonly onArm: () => void;
  readonly text: SeriesText;
}): ReactElement {
  const text = props.text;
  return (
    <SurfaceCard description={text.dissolveHint} title={text.dissolveHeading}>
      {props.dissolve.phase === 'failed' ? (
        <InlineAlert tone="danger" title={text.dissolveBlocked}>
          <p>{text.errorKinds[props.dissolve.errorKind]}</p>
          {props.dissolve.paths === undefined ? null : (
            <p>
              {interpolate(text.referencedPaths, {
                paths: props.dissolve.paths.join('、'),
              })}
            </p>
          )}
        </InlineAlert>
      ) : null}
      {props.dissolve.phase === 'running' ? (
        <p className="psb-editor-muted" role="status">
          {text.dissolving}
        </p>
      ) : null}
      <button
        className="psb-button psb-button--danger"
        data-psb="series-dissolve"
        disabled={props.dissolve.phase !== 'idle'}
        onClick={props.onArm}
        type="button"
      >
        {text.dissolve}
      </button>
    </SurfaceCard>
  );
}

function saveShortcutLabel(): string {
  const platform = typeof navigator === 'undefined' ? '' : navigator.platform;
  return /Mac/i.test(platform) ? '⌘S' : 'Ctrl+S';
}
