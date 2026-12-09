/**
 * 作品编辑页的纯展示层：全部状态由 props 给出，无数据请求、无副作用。
 *
 * - 左栏：大图看片台（带灯箱放大按钮）+ 缩略图条 + 所属组照使用位置；
 * - 右栏：统一 100% 宽度卡片——作品核心文本（标题、图注说明 Work.text、Markdown 正文）、
 *   自定义字段（Work.customFields 增删改）、只读拍摄参数（EXIF 摘要 + 只读地点/素材说明，
 *   严禁 GPS 经纬度）与默认折叠的「文件信息」`<details>` 披露区。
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
  Skeleton,
  SurfaceCard,
  Switch,
} from '@psb/ui-kit';
import type { PageHeaderBreadcrumb, SaveDockState } from '@psb/ui-kit';

import { interpolate, workEditorMessages } from '../../app/messages.js';
import type { StudioLang } from '../../app/messages.js';
import { routeToHash, workEditorHash } from '../../app/router.js';
import { useSafeAssetImageUrl } from '../library/use-safe-image.js';
import { u3Copy } from '../library/u3-copy.js';
import type { ErrorKind, ExifSummaryView, Localized, ParamItemView } from '../../data/types.js';
import { countGraphemes, TITLE_LIMIT } from '../../app/title.js';
import { buildExifRows, fileNameOf, pickLocalizedText } from '../library/library-filter.js';
import type { ExifDisplayFieldKey } from '../library/library-filter.js';

export interface CustomFieldItem {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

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
      textValue?: string;
      customFields?: readonly CustomFieldItem[];
      withdrawn?: boolean;
      /** 上次保存落盘的值：脏标记 = 当前值 ≠ 落盘值。 */
      savedTitle: string;
      savedBody: string;
      savedTextValue?: string;
      savedCustomFields?: readonly CustomFieldItem[];
      savedWithdrawn?: boolean;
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
  readonly exif?: ExifSummaryView | null;
  readonly params?: readonly ParamItemView[];
  readonly locationName?: Localized<string>;
  readonly assetText?: Localized<string>;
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
  readonly sourceLocale?: string;
  readonly state: WorkEditorViewState;
  readonly media?: WorkEditorMedia;
  /** 未保存离开的确认框是否打开（容器拦截导航后置真）。 */
  readonly leaveOpen?: boolean;
  readonly onTitleChange: (title: string) => void;
  readonly onBodyChange: (body: string) => void;
  readonly onTextChange?: (textValue: string) => void;
  readonly onCustomFieldsChange?: (fields: readonly CustomFieldItem[]) => void;
  readonly onWithdrawnChange?: (withdrawn: boolean) => void;
  readonly readOnly?: boolean;
  readonly onSave: () => void;
  readonly onLeaveStay?: () => void;
  readonly onLeaveDiscard?: () => void;
  readonly onLeaveSave?: () => void;
}

interface WorkEditorExtraText {
  readonly zoomOpen: string;
  readonly lightboxLabel: string;
  readonly lightboxClose: string;
  readonly lightboxPrev: string;
  readonly lightboxNext: string;
  readonly workTextLabel: string;
  readonly workTextHint: string;
  readonly workTextPlaceholder: string;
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
  readonly paramsHeading: string;
  readonly paramSourceExif: string;
  readonly paramSourceManual: string;
  readonly locationNameLabel: string;
  readonly assetCaptionLabel: string;
  readonly fileInfoSummary: string;
  readonly photoInfoReadonlyHint: string;
}

const EXTRA_TEXT: Readonly<Record<StudioLang, WorkEditorExtraText>> = {
  'zh-CN': {
    zoomOpen: '放大看图',
    lightboxLabel: '作品大图预览',
    lightboxClose: '关闭',
    lightboxPrev: '上一张',
    lightboxNext: '下一张',
    workTextLabel: '作品说明（{locale}）',
    workTextHint: '展陈时配合图片展示的简短说明文字。',
    workTextPlaceholder: '补充作品说明或创作笔记…',
    customFieldsTitle: '自定义字段',
    customFieldsEmpty: '还没有自定义字段；可按需要添加「年份 / 媒材 / 尺寸」等展签信息。',
    customFieldAdd: '添加字段',
    customFieldKey: '字段标识',
    customFieldLabel: '显示名称',
    customFieldValue: '字段内容',
    customFieldRemove: '删除',
    exifHeading: '拍摄参数（只读）',
    exifUnknown: '未知',
    exifCapturedAt: '拍摄时间',
    exifCamera: '相机机身',
    exifLens: '镜头',
    exifFocalLength: '焦段',
    exifAperture: '光圈',
    exifShutter: '快门',
    exifIso: '感光度',
    paramsHeading: '展示参数',
    paramSourceExif: '相机参数',
    paramSourceManual: '手工补充',
    locationNameLabel: '拍摄地点（只读）',
    assetCaptionLabel: '素材附注（只读）',
    fileInfoSummary: '文件信息',
    photoInfoReadonlyHint: '只读；展示照片尺寸、拍摄参数与地点附注。',
  },
  en: {
    zoomOpen: 'Zoom',
    lightboxLabel: 'Work photo preview',
    lightboxClose: 'Close',
    lightboxPrev: 'Previous',
    lightboxNext: 'Next',
    workTextLabel: 'Work caption ({locale})',
    workTextHint: 'Short caption displayed alongside the work.',
    workTextPlaceholder: 'Add a short caption or note…',
    customFieldsTitle: 'Custom fields',
    customFieldsEmpty: 'No custom fields yet. Add fields like Year, Medium, or Print size.',
    customFieldAdd: 'Add field',
    customFieldKey: 'Key',
    customFieldLabel: 'Label',
    customFieldValue: 'Value',
    customFieldRemove: 'Remove',
    exifHeading: 'Camera EXIF (read-only)',
    exifUnknown: 'Unknown',
    exifCapturedAt: 'Captured at',
    exifCamera: 'Camera',
    exifLens: 'Lens',
    exifFocalLength: 'Focal length',
    exifAperture: 'Aperture',
    exifShutter: 'Shutter',
    exifIso: 'ISO',
    paramsHeading: 'Parameters',
    paramSourceExif: 'EXIF',
    paramSourceManual: 'Manual',
    locationNameLabel: 'Location (read-only)',
    assetCaptionLabel: 'Asset note (read-only)',
    fileInfoSummary: 'File details',
    photoInfoReadonlyHint: 'Read-only photo dimensions, camera EXIF, and location notes.',
  },
};

const EXIF_EXTRA_KEYS: Readonly<Record<ExifDisplayFieldKey, keyof WorkEditorExtraText>> = {
  capturedAt: 'exifCapturedAt',
  camera: 'exifCamera',
  lens: 'exifLens',
  focalLength: 'exifFocalLength',
  aperture: 'exifAperture',
  shutter: 'exifShutter',
  iso: 'exifIso',
};

const EMPTY_MEDIA: WorkEditorMedia = { photo: null, strip: [], usages: [] };

function customFieldsEqual(a: readonly CustomFieldItem[], b: readonly CustomFieldItem[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every(
    (item, idx) =>
      item.key === b[idx]?.key && item.label === b[idx]?.label && item.value === b[idx]?.value,
  );
}

export function WorkEditorView(props: WorkEditorViewProps): ReactElement {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const text = workEditorMessages[props.lang];
  const extra = EXTRA_TEXT[props.lang];
  const sourceLocale = props.sourceLocale ?? 'zh-CN';
  const backLink = (
    <a className="psb-button psb-button--subtle" href={routeToHash('works')}>
      {text.backToList}
    </a>
  );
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
  const readOnly = props.readOnly === true;
  const copy = u3Copy();
  const textValue = current.textValue ?? '';
  const savedTextValue = current.savedTextValue ?? '';
  const customFields = current.customFields ?? [];
  const savedCustomFields = current.savedCustomFields ?? [];
  const withdrawn = current.withdrawn === true;
  const savedWithdrawn = current.savedWithdrawn === true;
  const dirty =
    current.title !== current.savedTitle ||
    current.body !== current.savedBody ||
    textValue !== savedTextValue ||
    withdrawn !== savedWithdrawn ||
    !customFieldsEqual(customFields, savedCustomFields);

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

  const exifRows = buildExifRows(media.photo?.exif, extra.exifUnknown);
  const locationText = pickLocalizedText(media.photo?.locationName, sourceLocale);
  const assetCaptionText = pickLocalizedText(media.photo?.assetText, sourceLocale);
  const paramsList = media.photo?.params ?? [];
  const photoInfoHintText =
    text.photoInfoHint.includes('素材接口') || text.photoInfoHint.includes('asset API')
      ? extra.photoInfoReadonlyHint
      : text.photoInfoHint;

  return (
    <div className="psb-editor-page" data-psb="work-editor">
      <PageHeader
        breadcrumb={breadcrumb}
        breadcrumbLabel={text.breadcrumbLabel}
        title={text.heading}
        actions={backLink}
      />
      {readOnly ? (
        <div className="psb-editor-readonly-banner" data-psb="work-editor-readonly" role="status">
          {copy.common.readonlyBanner}
        </div>
      ) : null}
      <div className="psb-editor-grid" data-psb="work-editor-grid">
        <section className="psb-editor-media" data-psb="work-editor-media">
          <div className="psb-editor-panel-head">
            <h2 className="psb-editor-panel-title">{text.photoPreview}</h2>
            <div className="psb-editor-stage-actions">
              <span className="psb-editor-panel-note">{text.originalRatio}</span>
            </div>
          </div>
          <MediaStage
            photo={media.photo}
            text={text}
            onZoom={
              media.photo === null
                ? undefined
                : () => {
                    setLightboxOpen(true);
                  }
            }
          />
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
            <div className="psb-editor-card-fields">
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
                    disabled={readOnly}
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

              {props.onWithdrawnChange === undefined ? null : (
                <div className="psb-editor-visibility-card">
                  <div className="psb-editor-visibility-text">
                    <span className="psb-editor-visibility-label">
                      {copy.editors.visibilitySection}
                    </span>
                    <span className="psb-editor-visibility-hint">
                      {withdrawn ? copy.editors.visibilityOff : copy.editors.visibilityOn}
                    </span>
                  </div>
                  <Switch
                    aria-label={copy.editors.visibilitySection}
                    checked={!withdrawn}
                    disabled={readOnly}
                    onCheckedChange={(checked) => props.onWithdrawnChange?.(!checked)}
                  />
                </div>
              )}

              {props.onTextChange === undefined ? null : (
                <FieldGroup
                  label={interpolate(extra.workTextLabel, { locale: sourceLocale })}
                  hint={extra.workTextHint}
                  htmlFor="work-editor-text"
                >
                  <textarea
                    className="psb-input psb-editor-caption-input"
                    id="work-editor-text"
                    placeholder={extra.workTextPlaceholder}
                    rows={3}
                    value={textValue}
                    onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
                      props.onTextChange?.(event.currentTarget.value);
                    }}
                  />
                </FieldGroup>
              )}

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
            </div>
          </SurfaceCard>

          {props.onCustomFieldsChange === undefined ? null : (
            <SurfaceCard
              title={extra.customFieldsTitle}
              actions={
                <button
                  type="button"
                  className="psb-button psb-button--secondary psb-button--sm"
                  data-psb="work-custom-field-add"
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
              <div className="psb-custom-fields" data-psb="work-custom-fields">
                {customFields.length === 0 ? (
                  <p className="psb-editor-muted">{extra.customFieldsEmpty}</p>
                ) : (
                  <ul className="psb-custom-fields-list">
                    {customFields.map((field, index) => (
                      <li
                        className="psb-custom-field-row"
                        data-psb="work-custom-field-row"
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
                          data-psb="work-custom-field-remove"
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

          <SurfaceCard title={text.photoInfoTitle}>
            <div className="psb-work-photo-info" data-psb="work-editor-photo-info">
              <p className="psb-editor-muted">{photoInfoHintText}</p>
              {media.photo === null ? (
                <p className="psb-editor-muted">{text.photoInfoUnavailable}</p>
              ) : (
                <>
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
                      <dt>{extra.locationNameLabel}</dt>
                      <dd>{locationText || extra.exifUnknown}</dd>
                    </div>
                    <div>
                      <dt>{extra.assetCaptionLabel}</dt>
                      <dd>{assetCaptionText || extra.exifUnknown}</dd>
                    </div>
                  </dl>

                  <h3 className="psb-editor-subhead psb-work-exif-subhead">{extra.exifHeading}</h3>
                  <dl className="psb-meta-list" data-psb="work-editor-exif">
                    {exifRows.map((row) => (
                      <div key={row.key}>
                        <dt>{extra[EXIF_EXTRA_KEYS[row.key]]}</dt>
                        <dd>{row.value}</dd>
                      </div>
                    ))}
                  </dl>

                  {paramsList.length > 0 ? (
                    <>
                      <h3 className="psb-editor-subhead psb-work-exif-subhead">
                        {extra.paramsHeading}
                      </h3>
                      <ul className="psb-library-params-list">
                        {paramsList.map((param) => (
                          <li
                            className="psb-library-param-item"
                            key={`${param.source}:${param.key}`}
                          >
                            <span className="psb-library-param-label">{param.label}</span>
                            <span className="psb-library-param-value">{param.value}</span>
                            <Badge tone={param.source === 'manual' ? 'gold' : 'neutral'}>
                              {param.source === 'manual'
                                ? extra.paramSourceManual
                                : extra.paramSourceExif}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}

                  <details className="psb-file-info-disclosure" data-psb="work-file-info">
                    <summary className="psb-file-info-summary">{extra.fileInfoSummary}</summary>
                    <dl className="psb-meta-list">
                      <div>
                        <dt>{text.metaPath}</dt>
                        <dd>{media.photo.path}</dd>
                      </div>
                      <div>
                        <dt>{text.metaChecksum}</dt>
                        <dd title={media.photo.sha256}>{shortChecksum(media.photo.sha256)}</dd>
                      </div>
                    </dl>
                  </details>
                </>
              )}
            </div>
          </SurfaceCard>
        </div>
      </div>

      <SaveDock
        saveDisabled={readOnly || !dirty || overLimit}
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

      {media.photo === null ? null : (
        <WorkLightbox
          open={lightboxOpen}
          assetId={media.photo.assetId}
          title={current.title.trim() || text.untitled}
          caption={`${String(media.photo.width)} × ${String(media.photo.height)}`}
          failedLabel={fileNameOf(media.photo.path)}
          extra={extra}
          onClose={() => {
            setLightboxOpen(false);
          }}
        />
      )}
    </div>
  );
}

function WorkLightbox(props: {
  readonly open: boolean;
  readonly assetId: string;
  readonly title: string;
  readonly caption: string;
  readonly failedLabel: string;
  readonly extra: WorkEditorExtraText;
  readonly onClose: () => void;
}): ReactElement {
  const imageUrl = useSafeAssetImageUrl(props.open ? props.assetId : null, 1440);
  const node = (
    <Lightbox
      open={props.open}
      items={[
        {
          id: props.assetId,
          title: props.title,
          imageUrl,
          caption: props.caption,
        },
      ]}
      index={0}
      onIndexChange={() => undefined}
      onClose={props.onClose}
      label={props.extra.lightboxLabel}
      closeLabel={props.extra.lightboxClose}
      prevLabel={props.extra.lightboxPrev}
      nextLabel={props.extra.lightboxNext}
      failedLabel={props.failedLabel}
    />
  );
  if (props.open && typeof document !== 'undefined') {
    return createPortal(node, document.body);
  }
  return node;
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
  readonly onZoom?: (() => void) | undefined;
}): ReactElement {
  const url = useSafeAssetImageUrl(props.photo?.assetId, 960);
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
        {props.onZoom === undefined ? null : (
          <div className="psb-media-stage-corner-bar">
            <button
              className="psb-media-stage-corner-btn"
              data-psb="work-editor-zoom"
              onClick={props.onZoom}
              type="button"
            >
              {u3Copy().media.zoomPhoto}
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="psb-media-stage" data-image="ready" data-psb="work-editor-stage">
      {props.onZoom === undefined ? (
        <img alt="" src={url} />
      ) : (
        <button type="button" className="psb-media-stage-trigger" onClick={props.onZoom}>
          <img alt="" src={url} />
        </button>
      )}
      {props.onZoom === undefined ? null : (
        <div className="psb-media-stage-corner-bar">
          <button
            className="psb-media-stage-corner-btn"
            data-psb="work-editor-zoom"
            onClick={props.onZoom}
            type="button"
          >
            {u3Copy().media.zoomPhoto}
          </button>
        </div>
      )}
    </div>
  );
}

function StripThumb(props: { readonly assetId: string | null }): ReactElement {
  const url = useSafeAssetImageUrl(props.assetId, 480);
  if (url === null) {
    return <span className="psb-media-strip-placeholder" />;
  }
  return <img alt="" src={url} />;
}

const MIME_LABELS: Readonly<Record<string, string>> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/tiff': 'TIFF',
  'image/heic': 'HEIC',
  'image/x-adobe-dng': 'DNG (RAW)',
  'image/x-canon-cr2': 'Canon CR2',
  'image/x-canon-cr3': 'Canon CR3',
  'image/x-nikon-nef': 'Nikon NEF',
  'image/x-sony-arw': 'Sony ARW',
  'image/x-fuji-raf': 'Fujifilm RAF',
  'image/x-olympus-orf': 'Olympus ORF',
  'image/x-panasonic-rw2': 'Panasonic RW2',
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
