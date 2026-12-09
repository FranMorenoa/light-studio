/**
 * 组照编辑页的纯展示层：全部状态由 props 给出，无数据请求、无副作用。
 *
 * - 左栏：成员有序编排（序号、94×115 缩略图 + 灯箱预览、位置、封面单选、
 *   逐张分镜说明 SeriesWork.sceneNotes、只读 EXIF 摘要、上移/下移/移出 + 封面跟随首张）；
 * - 右栏：统一 100% 宽度卡片——整组信息（标题、封面与成员数、封面只读 EXIF 摘要、
 *   默认折叠的「文件信息」`<details>`）、自定义字段（Work.customFields 增删改）、解散整组。
 *
 * 隐私红线：严禁渲染或编辑任何 GPS 经纬度坐标（`exif.location` 绝不输出）。
 */
import { useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { createPortal } from 'react-dom';
import {
  Badge,
  ConfirmDialog,
  FieldGroup,
  InlineAlert,
  Lightbox,
  PageHeader,
  SaveDock,
  SideDialog,
  Skeleton,
  SurfaceCard,
  Switch,
} from '@psb/ui-kit';
import type { PageHeaderBreadcrumb, SaveDockState } from '@psb/ui-kit';

import { interpolate, messages, uiLanguage } from '../../app/messages.js';
import type { StudioLang } from '../../app/messages.js';
import { routeToHash } from '../../app/router.js';
import { countGraphemes, TITLE_LIMIT } from '../../app/title.js';
import { useSafeAssetImageUrl } from '../library/use-safe-image.js';
import { u3Copy } from '../library/u3-copy.js';
import type { ErrorKind, ExifSummaryView, Localized } from '../../data/types.js';
import { buildExifRows, fileNameOf, pickLocalizedText } from '../library/library-filter.js';
import type { ExifDisplayFieldKey } from '../library/library-filter.js';
import type { MemberMove, SeriesCustomField, SeriesDraft } from './series-editor-model.js';
import { canRemoveMember, isDirty, memberLabel } from './series-editor-model.js';

export interface SeriesAssetInfo {
  readonly id: string;
  readonly title: string;
  readonly path?: string;
  readonly sha256?: string;
  readonly width?: number;
  readonly height?: number;
  readonly mime?: string;
  readonly exif?: ExifSummaryView | null;
  readonly locationName?: Localized<string>;
}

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
  /** 素材列表（`/api/state` 的 assets 投影）：成员 id 翻标题与 EXIF 展示用。 */
  readonly assets: readonly SeriesAssetInfo[];
  readonly availableAssets?: readonly SeriesAssetInfo[];
  readonly sourceLocale?: string;
  /** 未保存离开的确认框是否打开（容器拦截导航后置真）。 */
  readonly leaveOpen?: boolean;
  readonly readOnly?: boolean;
  readonly onTitleChange: (title: string) => void;
  readonly onMoveMember: (id: string, direction: MemberMove) => void;
  readonly onSetCover: (id: string) => void;
  readonly onCoverFollowsFirst: () => void;
  readonly onRemoveMember: (id: string) => void;
  readonly onAddMembers?: (assetIds: readonly string[]) => void;
  readonly onSceneNoteChange?: (assetId: string, note: string) => void;
  readonly onTextChange?: (value: string) => void;
  readonly onBodyChange?: (body: string) => void;
  readonly onWithdrawnChange?: (withdrawn: boolean) => void;
  readonly onCustomFieldsChange?: (fields: readonly SeriesCustomField[]) => void;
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

interface SeriesExtraText {
  readonly sceneNoteLabel: string;
  readonly sceneNotePlaceholder: string;
  readonly zoomThumbAria: string;
  readonly lightboxLabel: string;
  readonly lightboxClose: string;
  readonly lightboxPrev: string;
  readonly lightboxNext: string;
  readonly customFieldsTitle: string;
  readonly customFieldsEmpty: string;
  readonly customFieldAdd: string;
  readonly customFieldKey: string;
  readonly customFieldLabel: string;
  readonly customFieldValue: string;
  readonly customFieldRemove: string;
  readonly exifHeading: string;
  readonly exifUnknown: string;
  readonly exifCapturedAt: string;
  readonly exifCamera: string;
  readonly exifLens: string;
  readonly exifFocalLength: string;
  readonly exifAperture: string;
  readonly exifShutter: string;
  readonly exifIso: string;
  readonly locationNameLabel: string;
  readonly fileInfoSummary: string;
  readonly filePathLabel: string;
  readonly checksumLabel: string;
  readonly fileInfoEmpty: string;
}

const EXTRA_TEXT: Readonly<Record<StudioLang, SeriesExtraText>> = {
  'zh-CN': {
    sceneNoteLabel: '分镜说明',
    sceneNotePlaceholder: '记录这张照片在本组照中的位置与现场故事…',
    zoomThumbAria: '放大查看「{title}」',
    lightboxLabel: '组照大图预览',
    lightboxClose: '关闭',
    lightboxPrev: '上一张',
    lightboxNext: '下一张',
    customFieldsTitle: '自定义字段',
    customFieldsEmpty: '还没有自定义字段；可按需要添加「年份 / 媒材 / 尺寸」等展签信息。',
    customFieldAdd: '添加字段',
    customFieldKey: '字段标识',
    customFieldLabel: '显示名称',
    customFieldValue: '字段内容',
    customFieldRemove: '删除',
    exifHeading: '封面拍摄参数（只读）',
    exifUnknown: '未知',
    exifCapturedAt: '拍摄时间',
    exifCamera: '相机机身',
    exifLens: '镜头',
    exifFocalLength: '焦段',
    exifAperture: '光圈',
    exifShutter: '快门',
    exifIso: '感光度',
    locationNameLabel: '拍摄地点（只读）',
    fileInfoSummary: '文件信息',
    filePathLabel: '文件',
    checksumLabel: '校验和',
    fileInfoEmpty: '暂无成员文件详情。',
  },
  en: {
    sceneNoteLabel: 'Scene note',
    sceneNotePlaceholder: 'Describe this frame within the series…',
    zoomThumbAria: 'Preview "{title}"',
    lightboxLabel: 'Series lightbox preview',
    lightboxClose: 'Close',
    lightboxPrev: 'Previous',
    lightboxNext: 'Next',
    customFieldsTitle: 'Custom fields',
    customFieldsEmpty: 'No custom fields yet. Add fields like Year, Medium, or Size.',
    customFieldAdd: 'Add field',
    customFieldKey: 'Key',
    customFieldLabel: 'Label',
    customFieldValue: 'Value',
    customFieldRemove: 'Remove',
    exifHeading: 'Cover EXIF (read-only)',
    exifUnknown: 'Unknown',
    exifCapturedAt: 'Captured at',
    exifCamera: 'Camera',
    exifLens: 'Lens',
    exifFocalLength: 'Focal length',
    exifAperture: 'Aperture',
    exifShutter: 'Shutter',
    exifIso: 'ISO',
    locationNameLabel: 'Location (read-only)',
    fileInfoSummary: 'File details',
    filePathLabel: 'File',
    checksumLabel: 'Checksum',
    fileInfoEmpty: 'No member file details available.',
  },
};

const EXIF_EXTRA_KEYS: Readonly<Record<ExifDisplayFieldKey, keyof SeriesExtraText>> = {
  capturedAt: 'exifCapturedAt',
  camera: 'exifCamera',
  lens: 'exifLens',
  focalLength: 'exifFocalLength',
  aperture: 'exifAperture',
  shutter: 'exifShutter',
  iso: 'exifIso',
};

const noop = (): void => undefined;

function compactExifChip(asset: SeriesAssetInfo | undefined): string | null {
  const exif = asset?.exif;
  if (exif === undefined || exif === null || !exif.readOk) {
    return null;
  }
  const parts = [exif.camera, exif.focalLength, exif.aperture, exif.shutter].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  );
  if (exif.iso !== null && Number.isFinite(exif.iso)) {
    parts.push(`ISO ${String(exif.iso)}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function SeriesEditorView(props: SeriesEditorViewProps): ReactElement {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [addPickerOpen, setAddPickerOpen] = useState(false);
  const [pickedAssetIds, setPickedAssetIds] = useState<readonly string[]>([]);
  const text = messages.series;
  const copy = u3Copy();
  const readOnly = props.readOnly === true;
  const extra = EXTRA_TEXT[uiLanguage()];
  const sourceLocale = props.sourceLocale ?? 'zh-CN';
  const backLink = (
    <a className="psb-button psb-button--subtle" href={routeToHash('works')}>
      {text.backToList}
    </a>
  );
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
  const effectiveCoverId = current.draft.coverAssetId ?? current.draft.members[0] ?? null;
  const coverAsset =
    effectiveCoverId === null
      ? undefined
      : props.assets.find((asset) => asset.id === effectiveCoverId);
  const coverExifRows = buildExifRows(coverAsset?.exif, extra.exifUnknown);
  const coverLocation = pickLocalizedText(coverAsset?.locationName, sourceLocale);
  const customFields = current.draft.customFields ?? [];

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

  const memberAssetsWithFiles = current.draft.members
    .map((id) => props.assets.find((asset) => asset.id === id))
    .filter((asset): asset is SeriesAssetInfo => asset !== undefined && asset.path !== undefined);

  return (
    <div className="psb-editor-page" data-psb="series-editor">
      <PageHeader
        breadcrumb={breadcrumb}
        breadcrumbLabel={messages.app.breadcrumbLabel}
        title={text.heading}
        actions={backLink}
      />
      {readOnly ? (
        <div className="psb-editor-readonly-banner" data-psb="series-editor-readonly" role="status">
          {copy.common.readonlyBanner}
        </div>
      ) : null}
      <div className="psb-series-grid" data-psb="series-editor-grid">
        <section className="psb-series-members" data-psb="series-members">
          <div className="psb-editor-panel-head">
            <h2 className="psb-editor-panel-title">{text.membersHeading}</h2>
            <div className="psb-editor-stage-actions">
              <span className="psb-editor-panel-note">
                {interpolate(text.memberCount, { count: current.draft.members.length })}
              </span>
              {props.onAddMembers !== undefined &&
              props.availableAssets !== undefined &&
              !readOnly ? (
                <button
                  className="psb-button psb-button--secondary psb-button--sm"
                  data-psb="series-add-members"
                  onClick={() => {
                    setPickedAssetIds([]);
                    setAddPickerOpen(true);
                  }}
                  type="button"
                >
                  {copy.editors.addSeriesMembersBtn}
                </button>
              ) : null}
            </div>
          </div>
          {current.draft.members.length === 0 ? (
            <p className="psb-editor-muted">{text.membersEmpty}</p>
          ) : (
            <ol className="psb-series-list">
              {current.draft.members.map((id, index) => {
                const isCover = current.draft.coverAssetId === id;
                const label = memberLabel(props.assets, id);
                const assetInfo = props.assets.find((asset) => asset.id === id);
                const exifLine = compactExifChip(assetInfo);
                const noteValue = current.draft.sceneNotes?.[id] ?? '';
                return (
                  <li
                    className="psb-series-member"
                    data-cover={isCover ? 'true' : undefined}
                    data-psb="series-member"
                    key={id}
                  >
                    <span className="psb-series-index">{String(index + 1).padStart(2, '0')}</span>
                    <button
                      type="button"
                      className="psb-series-thumb-btn"
                      data-psb="series-thumb-zoom"
                      aria-label={interpolate(extra.zoomThumbAria, { title: label })}
                      onClick={() => {
                        setLightboxIndex(index);
                      }}
                    >
                      <MemberThumb assetId={id} />
                    </button>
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
                      {exifLine === null ? null : (
                        <span className="psb-series-member-exif" data-psb="series-member-exif">
                          {exifLine}
                        </span>
                      )}
                      {props.onSceneNoteChange === undefined ? null : (
                        <div className="psb-series-scene-note">
                          <input
                            type="text"
                            className="psb-input"
                            data-psb="series-scene-note"
                            aria-label={`${extra.sceneNoteLabel}：${label}`}
                            placeholder={extra.sceneNotePlaceholder}
                            value={noteValue}
                            onChange={(event) => {
                              props.onSceneNoteChange?.(id, event.currentTarget.value);
                            }}
                          />
                        </div>
                      )}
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
            {props.onWithdrawnChange === undefined ? null : (
              <div className="psb-editor-visibility-card">
                <div className="psb-editor-visibility-text">
                  <span className="psb-editor-visibility-label">
                    {copy.editors.visibilitySection}
                  </span>
                  <span className="psb-editor-visibility-hint">
                    {current.draft.withdrawn === true
                      ? copy.editors.visibilityOff
                      : copy.editors.visibilityOn}
                  </span>
                </div>
                <Switch
                  aria-label={copy.editors.visibilitySection}
                  checked={current.draft.withdrawn !== true}
                  disabled={readOnly}
                  onCheckedChange={(checked) => props.onWithdrawnChange?.(!checked)}
                />
              </div>
            )}
            {props.onTextChange === undefined ? null : (
              <FieldGroup label={copy.editors.captionLabel} htmlFor="series-editor-text">
                <textarea
                  className="psb-input psb-editor-caption-input"
                  id="series-editor-text"
                  onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
                    props.onTextChange?.(event.currentTarget.value)
                  }
                  placeholder={copy.editors.captionPlaceholder}
                  rows={2}
                  value={current.draft.text?.[sourceLocale] ?? ''}
                />
              </FieldGroup>
            )}
            {props.onBodyChange === undefined ? null : (
              <FieldGroup label={copy.editors.detailStoryLabel} htmlFor="series-editor-body">
                <textarea
                  className="psb-input psb-editor-body"
                  id="series-editor-body"
                  onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
                    props.onBodyChange?.(event.currentTarget.value)
                  }
                  placeholder={copy.editors.detailStoryPlaceholder}
                  rows={3}
                  value={current.draft.body ?? ''}
                />
              </FieldGroup>
            )}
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
              {coverAsset === undefined ? null : (
                <div>
                  <dt>{extra.locationNameLabel}</dt>
                  <dd>{coverLocation || extra.exifUnknown}</dd>
                </div>
              )}
            </dl>
            <p className="psb-editor-muted">{text.seriesNote}</p>

            {coverAsset === undefined ? null : (
              <div className="psb-series-exif-section" data-psb="series-cover-exif">
                <h3 className="psb-editor-subhead psb-work-exif-subhead">{extra.exifHeading}</h3>
                <dl className="psb-meta-list">
                  {coverExifRows.map((row) => (
                    <div key={row.key}>
                      <dt>{extra[EXIF_EXTRA_KEYS[row.key]]}</dt>
                      <dd>{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <details className="psb-file-info-disclosure" data-psb="series-file-info">
              <summary className="psb-file-info-summary">{extra.fileInfoSummary}</summary>
              {memberAssetsWithFiles.length === 0 ? (
                <p className="psb-editor-muted">{extra.fileInfoEmpty}</p>
              ) : (
                <dl className="psb-meta-list">
                  {memberAssetsWithFiles.map((asset) => (
                    <div key={asset.id}>
                      <dt>{asset.title}</dt>
                      <dd title={asset.sha256}>
                        {asset.path}
                        {asset.sha256 ? ` (${asset.sha256.slice(0, 8)})` : ''}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </details>
          </SurfaceCard>

          {props.onCustomFieldsChange === undefined ? null : (
            <SurfaceCard
              title={extra.customFieldsTitle}
              actions={
                <button
                  type="button"
                  className="psb-button psb-button--secondary psb-button--sm"
                  data-psb="series-custom-field-add"
                  onClick={() => {
                    props.onCustomFieldsChange?.([
                      ...customFields,
                      { key: '', label: '', value: '' },
                    ]);
                  }}
                >
                  {extra.customFieldAdd}
                </button>
              }
            >
              <div className="psb-custom-fields" data-psb="series-custom-fields">
                {customFields.length === 0 ? (
                  <p className="psb-editor-muted">{extra.customFieldsEmpty}</p>
                ) : (
                  <ul className="psb-custom-fields-list">
                    {customFields.map((field, index) => (
                      <li
                        className="psb-custom-field-row"
                        data-psb="series-custom-field-row"
                        key={index}
                      >
                        <input
                          type="text"
                          className="psb-input"
                          aria-label={`${extra.customFieldKey} ${index + 1}`}
                          placeholder={extra.customFieldKey}
                          value={field.key}
                          onChange={(event) => {
                            const next = customFields.map((item, idx) =>
                              idx === index ? { ...item, key: event.currentTarget.value } : item,
                            );
                            props.onCustomFieldsChange?.(next);
                          }}
                        />
                        <input
                          type="text"
                          className="psb-input"
                          aria-label={`${extra.customFieldLabel} ${index + 1}`}
                          placeholder={extra.customFieldLabel}
                          value={field.label}
                          onChange={(event) => {
                            const next = customFields.map((item, idx) =>
                              idx === index ? { ...item, label: event.currentTarget.value } : item,
                            );
                            props.onCustomFieldsChange?.(next);
                          }}
                        />
                        <input
                          type="text"
                          className="psb-input"
                          aria-label={`${extra.customFieldValue} ${index + 1}`}
                          placeholder={extra.customFieldValue}
                          value={field.value}
                          onChange={(event) => {
                            const next = customFields.map((item, idx) =>
                              idx === index ? { ...item, value: event.currentTarget.value } : item,
                            );
                            props.onCustomFieldsChange?.(next);
                          }}
                        />
                        <button
                          type="button"
                          className="psb-button psb-button--danger psb-button--sm"
                          data-psb="series-custom-field-remove"
                          onClick={() => {
                            props.onCustomFieldsChange?.(
                              customFields.filter((_, idx) => idx !== index),
                            );
                          }}
                        >
                          {extra.customFieldRemove}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </SurfaceCard>
          )}

          <DissolveCard
            dissolve={current.dissolve}
            onArm={props.onArmDissolve}
            readOnly={readOnly}
            text={text}
          />
        </div>
      </div>

      <SaveDock
        {...(dockError === undefined ? {} : { error: dockError })}
        message={dockMessage(dockState, current, text)}
        onSave={props.onSave}
        saveDisabled={readOnly || !dirty || overLimit}
        saveLabel={current.saving ? text.saving : text.save}
        shortcutLabel={saveShortcutLabel()}
        state={dockState}
      />

      <SideDialog
        closeLabel={copy.common.close}
        onClose={() => setAddPickerOpen(false)}
        open={addPickerOpen}
        title={copy.editors.addSeriesMembersTitle}
        footer={
          <div className="psb-media-dialog-footer">
            <button
              className="psb-button psb-button--ghost psb-button--sm"
              onClick={() => setAddPickerOpen(false)}
              type="button"
            >
              {copy.common.cancel}
            </button>
            <button
              className="psb-button psb-button--primary psb-button--sm"
              disabled={readOnly || pickedAssetIds.length === 0}
              onClick={() => {
                props.onAddMembers?.(pickedAssetIds);
                setAddPickerOpen(false);
              }}
              type="button"
            >
              {copy.editors.addSeriesMembersConfirm}
            </button>
          </div>
        }
      >
        <div className="psb-series-picker-grid">
          {(props.availableAssets ?? [])
            .filter((asset) => !current.draft.members.includes(asset.id))
            .map((asset) => {
              const picked = pickedAssetIds.includes(asset.id);
              return (
                <SeriesAddThumb
                  asset={asset}
                  key={asset.id}
                  onToggle={() =>
                    setPickedAssetIds((prev) =>
                      prev.includes(asset.id)
                        ? prev.filter((id) => id !== asset.id)
                        : [...prev, asset.id],
                    )
                  }
                  picked={picked}
                />
              );
            })}
        </div>
      </SideDialog>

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

      <SeriesLightbox
        members={current.draft.members}
        assets={props.assets}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
        onClose={() => {
          setLightboxIndex(null);
        }}
        extra={extra}
      />
    </div>
  );
}

function SeriesLightbox(props: {
  readonly members: readonly string[];
  readonly assets: readonly SeriesAssetInfo[];
  readonly index: number | null;
  readonly onIndexChange: (index: number) => void;
  readonly onClose: () => void;
  readonly extra: SeriesExtraText;
}): ReactElement {
  const count = props.members.length;
  const clamped =
    props.index === null || count === 0 ? null : Math.min(Math.max(props.index, 0), count - 1);
  const currentId = clamped === null ? null : (props.members[clamped] ?? null);
  const imageUrl = useSafeAssetImageUrl(currentId, 1440);
  const currentAsset =
    currentId === null ? undefined : props.assets.find((asset) => asset.id === currentId);
  const node = (
    <Lightbox
      open={clamped !== null}
      items={props.members.map((id) => {
        const info = props.assets.find((asset) => asset.id === id);
        return {
          id,
          title: info?.title ?? id,
          imageUrl: currentId === id ? imageUrl : null,
          ...(info?.width !== undefined && info?.height !== undefined
            ? { caption: `${String(info.width)} × ${String(info.height)}` }
            : {}),
        };
      })}
      index={clamped ?? 0}
      onIndexChange={props.onIndexChange}
      onClose={props.onClose}
      label={props.extra.lightboxLabel}
      closeLabel={props.extra.lightboxClose}
      prevLabel={props.extra.lightboxPrev}
      nextLabel={props.extra.lightboxNext}
      failedLabel={currentAsset?.path === undefined ? undefined : fileNameOf(currentAsset.path)}
    />
  );
  if (clamped !== null && typeof document !== 'undefined') {
    return createPortal(node, document.body);
  }
  return node;
}

function SeriesAddThumb(props: {
  readonly asset: SeriesAssetInfo;
  readonly picked: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  const url = useSafeAssetImageUrl(props.asset.id, 480);
  return (
    <button
      aria-pressed={props.picked}
      className="psb-series-picker-item"
      data-picked={props.picked ? 'true' : 'false'}
      onClick={props.onToggle}
      type="button"
    >
      <span className="psb-series-picker-thumb">
        {url === null ? null : <img alt={props.asset.title} src={url} />}
      </span>
      <span className="psb-series-picker-label">{props.asset.title || props.asset.id}</span>
    </button>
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
  const url = useSafeAssetImageUrl(props.assetId, 480);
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
  readonly readOnly: boolean;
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
        disabled={props.readOnly || props.dissolve.phase !== 'idle'}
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
