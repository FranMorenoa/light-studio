/**
 * 作品编辑页的纯展示层：全部状态由 props 给出，无数据请求、无副作用。
 *
 * 骨架与 S3 统一：页头 + 左媒体 / 右表单 + 吸底保存条。媒体列是 380px 高的
 * 图片台（960 档）+ 6 列缩略图条（480 档）+ 使用位置；右列是标题（字素计数
 * n/20）与正文，下面一张只读照片信息卡。素材接口没有 EXIF 字段，这里只展示
 * 现有尺寸 / 格式 / 文件 / 校验和，不伪造拍摄参数。
 *
 * 单测用 renderToStaticMarkup 逐态断言（脏标记、保存中、失败信封），容器
 * （WorkEditorPage）负责取数、保存与未保存离开；交互细节归 e2e（D-112）。
 */
import type { ChangeEvent, ReactElement } from 'react';
import {
  ConfirmDialog,
  FieldGroup,
  InlineAlert,
  PageHeader,
  SaveDock,
  Skeleton,
  SurfaceCard,
} from '@psb/ui-kit';
import type { PageHeaderBreadcrumb, SaveDockState } from '@psb/ui-kit';

import { interpolate, workEditorMessages } from '../../app/messages.js';
import type { StudioLang } from '../../app/messages.js';
import { routeToHash, workEditorHash } from '../../app/router.js';
import { useAssetImageUrl } from '../../data/image-context.js';
import type { ErrorKind } from '../../data/types.js';
import { countGraphemes, TITLE_LIMIT } from '../../app/title.js';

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
      /** 本次会话保存成功的时刻（HH:mm）；失败或未保存时缺省。 */
      savedAt?: string;
    }>;

/** 媒体列只需要的素材字段（来自 `/api/state` 的 assets 投影）。 */
export interface WorkEditorPhoto {
  readonly assetId: string;
  readonly width: number;
  readonly height: number;
  readonly mime: string;
  readonly path: string;
  readonly sha256: string;
}

export interface WorkEditorStripItem {
  readonly workId: string;
  readonly title: string;
  readonly assetId: string | null;
  readonly current: boolean;
}

export interface WorkEditorUsageRef {
  readonly workId: string;
  readonly title: string;
}

/** 左媒体列的全部输入；容器一次算好，视图不做数据请求。 */
export interface WorkEditorMedia {
  readonly photo: WorkEditorPhoto | null;
  readonly strip: readonly WorkEditorStripItem[];
  readonly usages: readonly WorkEditorUsageRef[];
}

export interface WorkEditorViewProps {
  readonly lang: StudioLang;
  readonly state: WorkEditorViewState;
  readonly media?: WorkEditorMedia;
  /** 未保存离开的确认框是否打开（容器拦截导航后置真）。 */
  readonly leaveOpen?: boolean;
  readonly onTitleChange: (title: string) => void;
  readonly onBodyChange: (body: string) => void;
  readonly onSave: () => void;
  readonly onLeaveStay?: () => void;
  readonly onLeaveDiscard?: () => void;
  readonly onLeaveSave?: () => void;
}

const EMPTY_MEDIA: WorkEditorMedia = { photo: null, strip: [], usages: [] };

export function WorkEditorView(props: WorkEditorViewProps): ReactElement {
  const text = workEditorMessages[props.lang];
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
          { label: text.worksLabel, href: routeToHash('works') },
          { label: props.state.title.trim() || text.untitled },
        ]
      : undefined;

  if (props.state.status === 'loading') {
    return (
      <div className="psb-editor-page" data-psb="work-editor">
        <PageHeader
          breadcrumb={breadcrumb}
          breadcrumbLabel={text.breadcrumbLabel}
          title={text.heading}
          actions={backLink}
        />
        <Skeleton label={text.loading} variant="card" lines={4} />
      </div>
    );
  }
  if (props.state.status === 'loadFailed') {
    return (
      <div className="psb-editor-page" data-psb="work-editor">
        <PageHeader
          breadcrumb={breadcrumb}
          breadcrumbLabel={text.breadcrumbLabel}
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
  const media = props.media ?? EMPTY_MEDIA;
  const dirty = current.title !== current.savedTitle || current.body !== current.savedBody;
  const titleCount = countGraphemes(current.title);
  const overLimit = titleCount > TITLE_LIMIT;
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
    <div className="psb-editor-page" data-psb="work-editor">
      <PageHeader
        breadcrumb={breadcrumb}
        breadcrumbLabel={text.breadcrumbLabel}
        title={text.heading}
        actions={backLink}
      />
      <div className="psb-editor-grid" data-psb="work-editor-grid">
        <section className="psb-editor-media" data-psb="work-editor-media">
          <div className="psb-editor-panel-head">
            <h2 className="psb-editor-panel-title">{text.photoPreview}</h2>
            <span className="psb-editor-panel-note">{text.originalRatio}</span>
          </div>
          <MediaStage photo={media.photo} text={text} />
          <p className="psb-media-caption">
            {media.photo === null
              ? text.photoInfoUnavailable
              : `${String(media.photo.width)} × ${String(media.photo.height)} · ${mimeLabel(media.photo.mime)}`}
          </p>
          <div className="psb-media-strip-block">
            <h2 className="psb-editor-subhead">{text.stripLabel}</h2>
            <ul className="psb-media-strip" data-psb="work-editor-strip">
              {media.strip.map((item) => (
                <li key={item.workId}>
                  <a
                    aria-current={item.current ? 'page' : undefined}
                    aria-label={item.title.length === 0 ? text.untitled : item.title}
                    className="psb-media-strip-item"
                    data-current={item.current ? 'true' : undefined}
                    href={workEditorHash(item.workId)}
                  >
                    <StripThumb assetId={item.assetId} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="psb-media-usage" data-psb="work-editor-usage">
            <h2 className="psb-editor-subhead">{text.usageTitle}</h2>
            {media.usages.length === 0 ? (
              <p className="psb-editor-muted">{text.usageEmpty}</p>
            ) : (
              <p className="psb-media-usage-links">
                {media.usages.map((usage, index) => (
                  <span key={usage.workId}>
                    {index > 0 ? ' · ' : null}
                    <a href={workEditorHash(usage.workId)}>
                      {usage.title.length === 0 ? text.untitled : usage.title}
                    </a>
                  </span>
                ))}
              </p>
            )}
          </div>
        </section>

        <div className="psb-editor-form">
          <SurfaceCard>
            <FieldGroup
              label={text.titleLabel}
              hint={text.titleHint}
              htmlFor="work-editor-title"
              {...(overLimit
                ? { error: interpolate(text.titleLimit, { limit: TITLE_LIMIT }) }
                : {})}
            >
              <div className="psb-title-field">
                <input
                  aria-describedby="work-editor-title-count"
                  aria-invalid={overLimit ? true : undefined}
                  className="psb-input"
                  id="work-editor-title"
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    props.onTitleChange(event.currentTarget.value)
                  }
                  value={current.title}
                />
                <span
                  className="psb-title-counter"
                  data-over={overLimit ? 'true' : undefined}
                  id="work-editor-title-count"
                >
                  {titleCount} / {TITLE_LIMIT}
                </span>
              </div>
            </FieldGroup>
            <FieldGroup label={text.bodyLabel} htmlFor="work-editor-body">
              <textarea
                className="psb-input psb-editor-body"
                id="work-editor-body"
                onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
                  props.onBodyChange(event.currentTarget.value)
                }
                spellCheck={false}
                value={current.body}
              />
            </FieldGroup>
          </SurfaceCard>

          <SurfaceCard>
            <h2 className="psb-editor-panel-title">{text.photoInfoTitle}</h2>
            <p className="psb-editor-muted">{text.photoInfoHint}</p>
            {media.photo === null ? (
              <p className="psb-editor-muted">{text.photoInfoUnavailable}</p>
            ) : (
              <dl className="psb-meta-list">
                <div>
                  <dt>{text.metaSize}</dt>
                  <dd>
                    {media.photo.width} × {media.photo.height}
                  </dd>
                </div>
                <div>
                  <dt>{text.metaFormat}</dt>
                  <dd>{mimeLabel(media.photo.mime)}</dd>
                </div>
                <div>
                  <dt>{text.metaPath}</dt>
                  <dd>{media.photo.path}</dd>
                </div>
                <div>
                  <dt>{text.metaChecksum}</dt>
                  <dd title={media.photo.sha256}>{shortChecksum(media.photo.sha256)}</dd>
                </div>
              </dl>
            )}
          </SurfaceCard>
        </div>
      </div>

      <SaveDock
        saveDisabled={!dirty || overLimit}
        saveLabel={current.saving ? text.saving : text.save}
        shortcutLabel={saveShortcutLabel()}
        state={dockState}
        message={dockMessage(dockState, current, text)}
        {...(dockError === undefined ? {} : { error: dockError })}
        onSave={props.onSave}
      />

      <ConfirmDialog
        open={props.leaveOpen === true}
        title={text.leaveTitle}
        message={text.leaveMessage}
        cancelLabel={text.leaveStay}
        confirmLabel={text.leaveSaveAndLeave}
        pending={current.saving}
        pendingLabel={text.saving}
        alternateAction={{
          label: text.leaveDiscard,
          onClick: props.onLeaveDiscard ?? (() => undefined),
        }}
        onCancel={props.onLeaveStay ?? (() => undefined)}
        onConfirm={props.onLeaveSave ?? (() => undefined)}
      />
    </div>
  );
}

type TextTable = (typeof workEditorMessages)[StudioLang];

function dockMessage(
  state: SaveDockState,
  current: Extract<WorkEditorViewState, { status: 'ready' }>,
  text: TextTable,
): string {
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

function MediaStage(props: {
  readonly photo: WorkEditorPhoto | null;
  readonly text: TextTable;
}): ReactElement {
  const url = useAssetImageUrl(props.photo?.assetId, 960);
  if (props.photo === null) {
    return (
      <div className="psb-media-stage" data-image="missing" data-psb="work-editor-stage">
        <span className="psb-media-stage-empty">{props.text.photoInfoUnavailable}</span>
      </div>
    );
  }
  if (url === null) {
    return (
      <div className="psb-media-stage" data-image="placeholder" data-psb="work-editor-stage">
        <span className="psb-media-stage-empty">{props.text.loading}</span>
      </div>
    );
  }
  return (
    <div className="psb-media-stage" data-image="ready" data-psb="work-editor-stage">
      <img alt="" src={url} />
    </div>
  );
}

function StripThumb(props: { readonly assetId: string | null }): ReactElement {
  const url = useAssetImageUrl(props.assetId, 480);
  if (url === null) {
    return <span className="psb-media-strip-placeholder" />;
  }
  return <img alt="" src={url} />;
}

const MIME_LABELS: Readonly<Record<string, string>> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/gif': 'GIF',
  'image/avif': 'AVIF',
};

function mimeLabel(mime: string): string {
  return MIME_LABELS[mime] ?? mime;
}

function shortChecksum(sha256: string): string {
  return sha256.length <= 16 ? sha256 : `${sha256.slice(0, 16)}…`;
}

function saveShortcutLabel(): string {
  const platform = typeof navigator === 'undefined' ? '' : navigator.platform;
  return /Mac/i.test(platform) ? '⌘S' : 'Ctrl+S';
}
