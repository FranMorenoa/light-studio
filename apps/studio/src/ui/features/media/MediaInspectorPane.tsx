import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';

import { interpolate, messages } from '../../app/messages.js';
import { workEditorHash } from '../../app/router.js';
import type {
  AssetDetailPayload,
  AssetSummaryView,
  CollectionSummaryView,
} from '../../data/types.js';
import { buildExifRows, fileNameOf, pickLocalizedText } from '../library/library-filter.js';
import type { ExifDisplayFieldKey } from '../library/library-filter.js';
import { u3Copy } from '../library/u3-copy.js';
import {
  IconCamera,
  IconFolder,
  IconFullscreen,
  IconPlus,
  IconSeriesStack,
  IconSwapPhoto,
  IconUndoArrow,
} from '../library/u3-icons.js';
import { MediaThumbImage } from './MediaModals.js';
import { countGraphemes, readLocalizedMap } from './media-unified-model.js';
import type {
  UnifiedMediaItem,
  WorkCustomFieldItem,
  WorkMetaCacheEntry,
} from './media-unified-model.js';

export interface MediaInspectorPaneProps {
  readonly item: UnifiedMediaItem | null;
  readonly assetById: ReadonlyMap<string, AssetSummaryView>;
  readonly workMeta: WorkMetaCacheEntry | null;
  readonly workMetaLoading: boolean;
  readonly assetDetail: AssetDetailPayload | null;
  readonly collections: readonly CollectionSummaryView[];
  readonly pageTitleListByWork: Readonly<Record<string, readonly string[]>>;
  readonly sourceLocale: string;
  readonly readOnly: boolean;
  readonly canRevealInFolder: boolean;
  readonly busyAction: boolean;
  readonly onOpenLightbox: (entries: readonly AssetSummaryView[], startIndex: number) => void;
  readonly onRevealAsset: (relativePath: string) => void;
  readonly onCreateSingle: (assetId: string) => Promise<void>;
  readonly onSaveAssetMeta: (
    assetId: string,
    locationText: string,
    captionText: string,
  ) => Promise<boolean>;
  readonly onSaveWorkMeta: (
    workId: string,
    patch: Readonly<Record<string, unknown>>,
  ) => Promise<boolean>;
  readonly onToggleWorkCollection: (
    workId: string,
    collectionId: string,
    member: boolean,
  ) => Promise<void>;
  readonly onOpenSwapPhoto: (workId: string, currentAssetId: string | null) => void;
  readonly onOpenWorkEditor: (workId: string) => void;
  readonly onRequestDeleteWork: (
    workId: string,
    mode: 'demote-single' | 'dissolve-series',
    workTitle: string,
  ) => void;
}

const EXIF_LABEL_KEYS: Readonly<
  Record<
    ExifDisplayFieldKey,
    'capturedAt' | 'camera' | 'lens' | 'focalLength' | 'aperture' | 'shutter' | 'iso'
  >
> = {
  capturedAt: 'capturedAt',
  camera: 'camera',
  lens: 'lens',
  focalLength: 'focalLength',
  aperture: 'aperture',
  shutter: 'shutter',
  iso: 'iso',
};

function renderExifDetails(
  asset: AssetSummaryView | null,
  detail: AssetDetailPayload | null,
  isEn: boolean,
): ReactElement | null {
  if (asset === null && detail === null) {
    return null;
  }
  const copy = u3Copy();
  const exif = asset?.exif ?? detail?.exif ?? null;
  const rows = buildExifRows(exif, copy.media.techNoExif);
  const exifLabels: Readonly<Record<ExifDisplayFieldKey, string>> = {
    capturedAt: messages.library.exifCapturedAt,
    camera: messages.library.exifCamera,
    lens: messages.library.exifLens,
    focalLength: messages.library.exifFocalLength,
    aperture: messages.library.exifAperture,
    shutter: messages.library.exifShutter,
    iso: messages.library.exifIso,
  };
  const params =
    asset?.params !== undefined && asset.params.length > 0 ? asset.params : (detail?.params ?? []);
  const filePath = asset?.path ?? detail?.path ?? '';
  const sha = asset?.sha256 ?? detail?.sha256 ?? '';
  const width = asset?.width ?? detail?.width ?? 0;
  const height = asset?.height ?? detail?.height ?? 0;
  const mime = asset?.mime ?? detail?.mime ?? '';

  return (
    <details className="insp-details" data-psb="mi-exif-details">
      <summary>{isEn ? 'File & camera info (EXIF)' : '文件与相机参数（EXIF）'}</summary>
      <div className="insp-details-body">
        {filePath.length > 0 ? (
          <div className="meta-row">
            <span className="meta-k">{isEn ? 'Source file' : '对应原图'}</span>
            <span className="meta-v" title={filePath}>
              {fileNameOf(filePath)}
            </span>
          </div>
        ) : null}
        {width > 0 && height > 0 ? (
          <div className="meta-row">
            <span className="meta-k">{isEn ? 'Resolution' : '分辨率'}</span>
            <span className="meta-v num">{`${width}×${height}`}</span>
          </div>
        ) : null}
        {mime.length > 0 ? (
          <div className="meta-row">
            <span className="meta-k">{isEn ? 'Format' : '格式'}</span>
            <span className="meta-v num">{mime}</span>
          </div>
        ) : null}
        {rows.length === 0 ? (
          <div className="meta-row">
            <span className="meta-k">EXIF</span>
            <span className="meta-v">{copy.media.techNoExif}</span>
          </div>
        ) : (
          rows.map((row) => (
            <div className="meta-row" key={row.key}>
              <span className="meta-k">{exifLabels[EXIF_LABEL_KEYS[row.key]]}</span>
              <span className="meta-v num">{row.value}</span>
            </div>
          ))
        )}
        {params.map((p) => (
          <div className="meta-row" key={p.key}>
            <span className="meta-k">{p.label}</span>
            <span className="meta-v">{p.value}</span>
          </div>
        ))}
        {sha.length > 0 ? (
          <div className="meta-row">
            <span className="meta-k">SHA-256</span>
            <span className="meta-v num" title={sha}>
              {`${sha.slice(0, 12)}…`}
            </span>
          </div>
        ) : null}
      </div>
    </details>
  );
}

function orderedCollections(
  collections: readonly CollectionSummaryView[],
): Array<{ readonly col: CollectionSummaryView; readonly isChild: boolean }> {
  const byParent = new Map<string | null, CollectionSummaryView[]>();
  for (const c of collections) {
    const bucket = byParent.get(c.parentId) ?? [];
    bucket.push(c);
    byParent.set(c.parentId, bucket);
  }
  const sortList = (arr: CollectionSummaryView[]): CollectionSummaryView[] =>
    [...arr].sort((a, b) => a.order - b.order);

  const out: Array<{ readonly col: CollectionSummaryView; readonly isChild: boolean }> = [];
  for (const root of sortList(byParent.get(null) ?? [])) {
    out.push({ col: root, isChild: false });
    for (const child of sortList(byParent.get(root.id) ?? [])) {
      out.push({ col: child, isChild: true });
    }
  }
  const seen = new Set(out.map((e) => e.col.id));
  for (const orphan of collections) {
    if (!seen.has(orphan.id)) {
      out.push({ col: orphan, isChild: false });
    }
  }
  return out;
}

function RawAssetInspector(props: {
  readonly item: UnifiedMediaItem;
  readonly asset: AssetSummaryView;
  readonly assetDetail: AssetDetailPayload | null;
  readonly sourceLocale: string;
  readonly readOnly: boolean;
  readonly canRevealInFolder: boolean;
  readonly busyAction: boolean;
  readonly onOpenLightbox: (entries: readonly AssetSummaryView[], startIndex: number) => void;
  readonly onRevealAsset: (relativePath: string) => void;
  readonly onCreateSingle: (assetId: string) => Promise<void>;
  readonly onSaveAssetMeta: (
    assetId: string,
    locationText: string,
    captionText: string,
  ) => Promise<boolean>;
}): ReactElement {
  const copy = u3Copy();
  const isEn = copy.common.close === 'Close';
  const { asset } = props;
  const initialLocation = pickLocalizedText(
    props.assetDetail?.locationName ?? asset.locationName,
    props.sourceLocale,
  );
  const initialCaption = pickLocalizedText(
    props.assetDetail?.text ?? asset.text,
    props.sourceLocale,
  );
  const [locationDraft, setLocationDraft] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState<string | null>(null);
  const [savingMeta, setSavingMeta] = useState(false);

  const effectiveLocation = locationDraft ?? initialLocation;
  const effectiveCaption = captionDraft ?? initialCaption;
  const fileLabel = asset.title || fileNameOf(asset.path);
  const dimText =
    asset.width > 0 && asset.height > 0
      ? `${asset.width}×${asset.height}`
      : isEn
        ? 'Unknown'
        : '未知';
  const aspectLabel =
    props.item.aspect === 'land'
      ? isEn
        ? 'Landscape'
        : '横图'
      : props.item.aspect === 'port'
        ? isEn
          ? 'Portrait'
          : '竖图'
        : isEn
          ? 'Square'
          : '方图';

  const handleMetaSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (props.readOnly || savingMeta) {
      return;
    }
    setSavingMeta(true);
    void props.onSaveAssetMeta(asset.id, effectiveLocation, effectiveCaption).then((ok) => {
      setSavingMeta(false);
      if (ok) {
        setLocationDraft(null);
        setCaptionDraft(null);
      }
    });
  };

  return (
    <aside className="media-inspector" data-psb="media-inspector">
      <div className="mi-preview-wrap">
        <div className="mi-preview-box">
          <MediaThumbImage alt={fileLabel} assetId={asset.id} iconSize={26} width={960} />
          <div className="stage-corner-bar" style={{ top: '8px', right: '8px' }}>
            <button
              aria-label={isEn ? 'View large photo' : '查看大图'}
              className="icon-btn icon-btn-sm"
              data-psb="media-open-lightbox"
              onClick={() => props.onOpenLightbox([asset], 0)}
              title={isEn ? 'View large photo' : '查看大图'}
              type="button"
            >
              <IconFullscreen size={14} />
            </button>
            {props.canRevealInFolder ? (
              <button
                aria-label={messages.library.revealInFolder}
                className="icon-btn icon-btn-sm"
                data-psb="media-reveal-asset"
                onClick={() => props.onRevealAsset(asset.path)}
                title={messages.library.revealInFolder}
                type="button"
              >
                <IconFolder size={14} />
              </button>
            ) : null}
          </div>
        </div>

        <div className="mi-head-row">
          <span className="mi-kind-pill">{isEn ? 'Unexhibited raw' : '未展出原图'}</span>
          <strong
            style={{
              fontSize: '14px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={fileLabel}
          >
            {fileLabel}
          </strong>
        </div>

        <button
          className="btn btn-primary btn-with-icon"
          data-psb="mi-to-single-btn"
          disabled={props.readOnly || props.busyAction}
          onClick={() => {
            void props.onCreateSingle(asset.id);
          }}
          style={{ width: '100%' }}
          type="button"
        >
          <IconCamera size={14} />
          <span>{isEn ? 'Exhibit as single work' : '作为单图展出'}</span>
        </button>
      </div>

      <div className="insp-group">
        <div className="meta-row">
          <span className="meta-k">{isEn ? 'Resolution' : '分辨率'}</span>
          <span className="meta-v num">{dimText}</span>
        </div>
        <div className="meta-row">
          <span className="meta-k">{isEn ? 'Aspect' : '画幅'}</span>
          <span className="meta-v">{aspectLabel}</span>
        </div>
        <div className="meta-row" style={{ borderBottom: 0 }}>
          <span className="meta-k">{isEn ? 'Format' : '格式'}</span>
          <span className="meta-v num">{asset.mime}</span>
        </div>
      </div>

      <form className="insp-group" onSubmit={handleMetaSubmit}>
        <div className="insp-row">
          <label className="insp-label" htmlFor="mi-raw-location">
            {messages.library.locationNameLabel}
          </label>
          <input
            className="field-input"
            disabled={props.readOnly || savingMeta}
            id="mi-raw-location"
            onChange={(event) => setLocationDraft(event.target.value)}
            placeholder={messages.library.locationNamePlaceholder}
            type="text"
            value={effectiveLocation}
          />
        </div>
        <div className="insp-row">
          <label className="insp-label" htmlFor="mi-raw-caption">
            {messages.library.captionLabel}
          </label>
          <textarea
            className="field-textarea"
            disabled={props.readOnly || savingMeta}
            id="mi-raw-caption"
            onChange={(event) => setCaptionDraft(event.target.value)}
            placeholder={messages.library.captionPlaceholder}
            rows={2}
            value={effectiveCaption}
          />
        </div>
        <p className="mi-note-sub" data-psb="asset-privacy-note" style={{ margin: '0 0 10px' }}>
          {messages.library.privacyNotice}
        </p>
        <button className="btn btn-sm" disabled={props.readOnly || savingMeta} type="submit">
          {savingMeta ? copy.common.saving : messages.library.metaSave}
        </button>
      </form>

      {renderExifDetails(asset, props.assetDetail, isEn)}

      <div className="mi-footer-actions">
        <div className="mi-note-sub">
          {isEn
            ? 'Original files remain safely in your project folder; this view manages exhibitions without deleting source images.'
            : '原始照片文件保留在项目目录内，这里支持一键转为单图或打包进组照展出。'}
        </div>
      </div>
    </aside>
  );
}

function WorkQuickInspector(props: {
  readonly item: UnifiedMediaItem;
  readonly assetById: ReadonlyMap<string, AssetSummaryView>;
  readonly workMeta: WorkMetaCacheEntry | null;
  readonly workMetaLoading: boolean;
  readonly collections: readonly CollectionSummaryView[];
  readonly pageTitles: readonly string[];
  readonly sourceLocale: string;
  readonly readOnly: boolean;
  readonly canRevealInFolder: boolean;
  readonly busyAction: boolean;
  readonly onOpenLightbox: (entries: readonly AssetSummaryView[], startIndex: number) => void;
  readonly onRevealAsset: (relativePath: string) => void;
  readonly onSaveWorkMeta: (
    workId: string,
    patch: Readonly<Record<string, unknown>>,
  ) => Promise<boolean>;
  readonly onToggleWorkCollection: (
    workId: string,
    collectionId: string,
    member: boolean,
  ) => Promise<void>;
  readonly onOpenSwapPhoto: (workId: string, currentAssetId: string | null) => void;
  readonly onOpenWorkEditor: (workId: string) => void;
  readonly onRequestDeleteWork: (
    workId: string,
    mode: 'demote-single' | 'dissolve-series',
    workTitle: string,
  ) => void;
}): ReactElement {
  const copy = u3Copy();
  const isEn = copy.common.close === 'Close';
  const work = props.item.work!;
  const isSeries = props.item.itemType === 'series';

  const baselineTitle = props.workMeta?.title ?? props.item.title;
  const baselineStory =
    props.workMeta !== null ? pickLocalizedText(props.workMeta.text, props.sourceLocale) : '';
  const baselineWithdrawn = props.workMeta?.withdrawn ?? props.item.withdrawn;
  const baselineCustomFields = props.workMeta?.customFields ?? [];

  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [storyDraft, setStoryDraft] = useState<string | null>(null);
  const [withdrawnDraft, setWithdrawnDraft] = useState<boolean | null>(null);
  const [customFieldsDraft, setCustomFieldsDraft] = useState<readonly WorkCustomFieldItem[] | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<'idle' | 'saved' | 'error'>('idle');
  const [previewMemberId, setPreviewMemberId] = useState<string | null>(null);
  const [colBusyId, setColBusyId] = useState<string | null>(null);

  const effectiveTitle = titleDraft ?? baselineTitle;
  const effectiveStory = storyDraft ?? baselineStory;
  const effectiveWithdrawn = withdrawnDraft ?? baselineWithdrawn;
  const effectiveCustomFields = customFieldsDraft ?? baselineCustomFields;

  const titleCount = countGraphemes(effectiveTitle);
  const titleOverLimit = titleCount > 20;
  const dirty =
    titleDraft !== null ||
    storyDraft !== null ||
    withdrawnDraft !== null ||
    customFieldsDraft !== null;

  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const buildPatchFromCurrent = (overrides?: {
    readonly withdrawn?: boolean;
  }): Record<string, unknown> => {
    const nextText = readLocalizedMap(props.workMeta?.text);
    nextText[props.sourceLocale] = effectiveStory;
    return {
      title: effectiveTitle,
      text: nextText,
      withdrawn: overrides?.withdrawn ?? effectiveWithdrawn,
      ...(isSeries ? {} : { customFields: effectiveCustomFields }),
    };
  };

  const commitSave = async (overrides?: { readonly withdrawn?: boolean }): Promise<void> => {
    if (props.readOnly || saving || titleOverLimit) {
      return;
    }
    setSaving(true);
    const ok = await props.onSaveWorkMeta(work.id, buildPatchFromCurrent(overrides));
    setSaving(false);
    if (ok) {
      setTitleDraft(null);
      setStoryDraft(null);
      setWithdrawnDraft(null);
      setCustomFieldsDraft(null);
      setSavedNotice('saved');
    } else {
      setSavedNotice('error');
    }
  };

  // 自动防抖保存（对齐原型 mi-autosave-hint 即时落盘手感，同时有显式撤销和保存按钮）
  useEffect(() => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (!dirty || props.readOnly || saving || titleOverLimit || props.workMetaLoading) {
      return;
    }
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      void commitSave();
    }, 850);
    return () => {
      if (autoSaveTimerRef.current !== null) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  });

  const handleResetEdits = (): void => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setTitleDraft(null);
    setStoryDraft(null);
    setWithdrawnDraft(null);
    setCustomFieldsDraft(null);
    setSavedNotice('idle');
  };

  const treeCollections = orderedCollections(props.collections);

  // 解析预览图（组照支持片条切换成员预览）
  const memberIds = props.workMeta?.members ?? [];
  const activeSeriesAssetId =
    previewMemberId !== null && memberIds.includes(previewMemberId)
      ? previewMemberId
      : (props.workMeta?.coverAssetId ?? memberIds[0] ?? props.item.coverAssetId);
  const singleAssetId = props.workMeta?.assetId ?? props.item.coverAssetId;
  const previewAssetId = isSeries ? activeSeriesAssetId : singleAssetId;
  const previewAsset =
    previewAssetId !== null ? (props.assetById.get(previewAssetId) ?? null) : null;
  const dimText =
    previewAsset !== null && previewAsset.width > 0 && previewAsset.height > 0
      ? `${previewAsset.width}×${previewAsset.height}`
      : '';

  const seriesMemberAssets = memberIds
    .map((mid) => props.assetById.get(mid))
    .filter((a): a is AssetSummaryView => a !== undefined);
  const activeSeriesIndex =
    activeSeriesAssetId !== null ? Math.max(0, memberIds.indexOf(activeSeriesAssetId)) : 0;
  const memberNote =
    activeSeriesAssetId !== null ? (props.workMeta?.sceneNotes[activeSeriesAssetId] ?? '') : '';

  const openCurrentLightbox = (): void => {
    if (isSeries && seriesMemberAssets.length > 0) {
      const idx =
        previewAsset !== null
          ? Math.max(
              0,
              seriesMemberAssets.findIndex((a) => a.id === previewAsset.id),
            )
          : 0;
      props.onOpenLightbox(seriesMemberAssets, idx);
    } else if (previewAsset !== null) {
      props.onOpenLightbox([previewAsset], 0);
    }
  };

  const statusLabel = saving
    ? copy.common.saving
    : savedNotice === 'error'
      ? isEn
        ? 'Save failed'
        : '保存失败'
      : dirty
        ? isEn
          ? 'Unsaved edits'
          : '待保存改动'
        : isEn
          ? 'Saved'
          : '已自动保存';

  return (
    <aside className="media-inspector" data-psb="media-inspector">
      <div className="mi-preview-wrap">
        <div className="mi-preview-box">
          <MediaThumbImage
            alt={effectiveTitle}
            assetId={previewAssetId}
            iconSize={26}
            width={960}
          />
          <div className="stage-corner-bar" style={{ top: '8px', right: '8px' }}>
            {!isSeries ? (
              <button
                aria-label={isEn ? 'Swap photo' : '更换照片'}
                className="icon-btn icon-btn-sm"
                data-psb="mi-swap-photo-btn"
                disabled={props.readOnly || props.busyAction}
                onClick={() => props.onOpenSwapPhoto(work.id, singleAssetId)}
                title={isEn ? 'Swap photo' : '更换照片'}
                type="button"
              >
                <IconSwapPhoto size={14} />
              </button>
            ) : null}
            {previewAsset !== null ? (
              <button
                aria-label={isEn ? 'View large photo' : '查看大图'}
                className="icon-btn icon-btn-sm"
                data-psb="media-open-lightbox"
                onClick={openCurrentLightbox}
                title={isEn ? 'View large photo' : '查看大图'}
                type="button"
              >
                <IconFullscreen size={14} />
              </button>
            ) : null}
            {props.canRevealInFolder && previewAsset !== null ? (
              <button
                aria-label={messages.library.revealInFolder}
                className="icon-btn icon-btn-sm"
                data-psb="media-reveal-asset"
                onClick={() => props.onRevealAsset(previewAsset.path)}
                title={messages.library.revealInFolder}
                type="button"
              >
                <IconFolder size={14} />
              </button>
            ) : null}
          </div>
        </div>

        {isSeries && memberIds.length > 0 ? (
          <>
            <div className="mi-series-strip" aria-label={isEn ? 'Series photos' : '组内照片预览'}>
              {memberIds.slice(0, 8).map((mid) => {
                const ma = props.assetById.get(mid);
                const mName = ma ? ma.title || fileNameOf(ma.path) : mid;
                return (
                  <button
                    aria-current={mid === activeSeriesAssetId ? 'true' : undefined}
                    className="mi-series-thumb"
                    key={mid}
                    onClick={() => setPreviewMemberId(mid)}
                    title={mName}
                    type="button"
                  >
                    <MediaThumbImage alt={mName} assetId={mid} width={480} />
                  </button>
                );
              })}
            </div>
            <div className="mi-mem-card">
              <div className="mi-mem-card-title">
                {`第 ${String(activeSeriesIndex + 1).padStart(2, '0')}/${String(memberIds.length).padStart(2, '0')} 张 · ${
                  previewAsset ? previewAsset.title || fileNameOf(previewAsset.path) : ''
                }`}
              </div>
              <div className={`mi-mem-card-note${memberNote.trim().length > 0 ? '' : ' is-empty'}`}>
                {memberNote.trim().length > 0
                  ? memberNote
                  : isEn
                    ? 'No scene note yet. Click "Edit this photo" to write a caption or reorder.'
                    : '暂无组内单张附注，点下方「编辑此张」可补充说明或调整顺序'}
              </div>
              <div className="mi-mem-card-foot">
                <button
                  className="btn btn-sm"
                  onClick={() => props.onOpenWorkEditor(work.id)}
                  type="button"
                >
                  {isEn ? 'Edit this photo →' : '编辑此张 →'}
                </button>
              </div>
            </div>
          </>
        ) : null}

        <div className="mi-head-row">
          <span className="mi-kind-pill" data-tone="gold">
            {isSeries
              ? isEn
                ? `Series · ${props.item.seriesCount}`
                : `组照 · ${props.item.seriesCount} 张`
              : isEn
                ? 'Single work'
                : '单图作品'}
          </span>
          {dimText.length > 0 ? <span className="mi-note-sub num">{dimText}</span> : null}
        </div>

        {isSeries ? (
          <button
            className="btn btn-primary btn-with-icon"
            data-psb="mi-arrange-series-btn"
            onClick={() => props.onOpenWorkEditor(work.id)}
            style={{ width: '100%' }}
            type="button"
          >
            <IconSeriesStack size={14} />
            <span>{isEn ? 'Edit series & photos' : '编辑组照与单张内容'}</span>
          </button>
        ) : null}
      </div>

      <div className="insp-group">
        <div className="insp-row">
          <div className="insp-label-bar">
            <label className="insp-label" htmlFor="mi-work-title">
              {isSeries ? (isEn ? 'Series title' : '组照标题') : isEn ? 'Title' : '标题'}
            </label>
            <span
              className="insp-count num"
              style={titleOverLimit ? { color: 'var(--danger)' } : undefined}
            >
              {titleCount}/20
            </span>
          </div>
          <input
            aria-invalid={titleOverLimit}
            className="field-input"
            data-psb="mi-work-title"
            disabled={props.readOnly}
            id="mi-work-title"
            onChange={(event) => {
              setTitleDraft(event.target.value);
              setSavedNotice('idle');
            }}
            type="text"
            value={effectiveTitle}
          />
        </div>

        <div className="insp-row">
          <label className="insp-label" htmlFor="mi-work-story">
            {isSeries ? (isEn ? 'Series story' : '整组简介') : isEn ? 'Description' : '说明'}
          </label>
          <textarea
            className="field-textarea"
            data-psb="mi-work-story"
            disabled={props.readOnly}
            id="mi-work-story"
            onChange={(event) => {
              setStoryDraft(event.target.value);
              setSavedNotice('idle');
            }}
            placeholder={
              isSeries
                ? isEn
                  ? 'Write the story behind this series…'
                  : '写一段这组照片的故事…'
                : isEn
                  ? 'Write a note or story for this photo…'
                  : '写一句拍摄时的故事或记忆…'
            }
            rows={3}
            value={effectiveStory}
          />
        </div>

        {!isSeries ? (
          <div className="insp-row insp-row-cf">
            <div className="insp-label-bar">
              <span className="insp-label">{isEn ? 'Custom fields' : '自定义文字栏'}</span>
              <button
                className="btn btn-sm"
                data-psb="mi-cf-add-btn"
                disabled={props.readOnly}
                onClick={() => {
                  const nextIdx = effectiveCustomFields.length + 1;
                  setCustomFieldsDraft([
                    ...effectiveCustomFields,
                    { key: `field_${Date.now()}_${nextIdx}`, label: '', value: '' },
                  ]);
                }}
                type="button"
              >
                <IconPlus size={12} />
                <span>{isEn ? 'Add field' : '新增一栏'}</span>
              </button>
            </div>
            {effectiveCustomFields.length === 0 ? (
              <div className="mi-note-sub">
                {isEn ? 'Optional shooting year, gear or location' : '可补充拍摄年份、器材或地点'}
              </div>
            ) : (
              <div className="mi-cf-rows">
                {effectiveCustomFields.map((cf, idx) => (
                  <div className="custom-field-row" key={cf.key || idx}>
                    <input
                      aria-label={isEn ? 'Label' : '栏名'}
                      className="field-input"
                      disabled={props.readOnly}
                      onChange={(event) => {
                        const updated = effectiveCustomFields.map((entry, i) =>
                          i === idx ? { ...entry, label: event.target.value } : entry,
                        );
                        setCustomFieldsDraft(updated);
                      }}
                      placeholder={isEn ? 'Label' : '栏名'}
                      type="text"
                      value={cf.label}
                    />
                    <input
                      aria-label={isEn ? 'Value' : '内容'}
                      className="field-input"
                      disabled={props.readOnly}
                      onChange={(event) => {
                        const updated = effectiveCustomFields.map((entry, i) =>
                          i === idx ? { ...entry, value: event.target.value } : entry,
                        );
                        setCustomFieldsDraft(updated);
                      }}
                      placeholder={isEn ? 'Value' : '内容'}
                      type="text"
                      value={cf.value}
                    />
                    <button
                      aria-label={isEn ? 'Remove field' : '删除此栏'}
                      className="icon-btn icon-btn-sm icon-btn-danger"
                      disabled={props.readOnly}
                      onClick={() => {
                        setCustomFieldsDraft(effectiveCustomFields.filter((_, i) => i !== idx));
                      }}
                      title={isEn ? 'Remove field' : '删除此栏'}
                      type="button"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        <div className="insp-row">
          <div className="insp-label-bar">
            <span className="insp-label">
              {isEn ? 'Collections (multi-select)' : '所属合集（可多选）'}
            </span>
            <span className="insp-count num">{props.item.collectionIds.length}</span>
          </div>
          {treeCollections.length === 0 ? (
            <div className="mi-note-sub">
              {isEn ? 'No collections yet.' : '尚未创建合集，可在「合集管理」新建。'}
            </div>
          ) : (
            <div className="mi-col-chips">
              {treeCollections.map(({ col, isChild }) => {
                const picked = col.workIds.includes(work.id);
                const label = isChild ? `${col.name}` : col.name;
                return (
                  <button
                    aria-pressed={picked}
                    className={`mi-col-chip${isChild ? ' is-child' : ''}`}
                    disabled={props.readOnly || colBusyId === col.id}
                    key={col.id}
                    onClick={() => {
                      setColBusyId(col.id);
                      void props
                        .onToggleWorkCollection(work.id, col.id, !picked)
                        .finally(() => setColBusyId(null));
                    }}
                    type="button"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="insp-row">
          <label className="ui-switch-row">
            <span className="ui-switch-copy">
              <span className="ui-switch-title">{isEn ? 'Hide from site' : '暂不公开'}</span>
              <span className="ui-switch-desc">
                {isSeries
                  ? isEn
                    ? 'Temporarily hide this series on published site'
                    : '开启后在展示站中暂时隐藏整组'
                  : isEn
                    ? 'Temporarily hide this work on published site'
                    : '开启后在展示站中暂时隐藏'}
              </span>
            </span>
            <span className="ui-switch">
              <input
                checked={effectiveWithdrawn}
                className="ui-switch-input"
                data-psb="mi-withdrawn-switch"
                disabled={props.readOnly}
                onChange={(event) => {
                  const next = event.target.checked;
                  setWithdrawnDraft(next);
                  void commitSave({ withdrawn: next });
                }}
                type="checkbox"
              />
              <span className="ui-switch-track" />
            </span>
          </label>
        </div>

        <div className="mi-autosave-bar">
          <span
            className="mi-autosave-hint"
            data-dirty={String(dirty)}
            data-state={saving ? 'saving' : savedNotice}
          >
            {statusLabel}
          </span>
          <div className="mi-autosave-actions">
            {dirty ? (
              <>
                <button
                  className="btn btn-sm btn-with-icon"
                  disabled={props.readOnly || saving}
                  onClick={handleResetEdits}
                  type="button"
                >
                  <IconUndoArrow size={13} />
                  <span>{isEn ? 'Undo' : '撤销修改'}</span>
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  data-psb="mi-save-work-btn"
                  disabled={props.readOnly || saving || titleOverLimit}
                  onClick={() => void commitSave()}
                  type="button"
                >
                  {isEn ? 'Save' : '保存'}
                </button>
              </>
            ) : !isSeries ? (
              <a
                className="btn btn-sm"
                data-psb="mi-open-detail-link"
                href={workEditorHash(work.id)}
              >
                {isEn ? 'Detail editor →' : '精编详情 →'}
              </a>
            ) : null}
          </div>
        </div>
      </div>

      {props.pageTitles.length > 0 ? (
        <div className="insp-group">
          <div className="meta-row" style={{ borderBottom: 0 }}>
            <span className="meta-k">{isEn ? 'Used in pages' : '被页面引用'}</span>
            <span className="meta-v">{props.pageTitles.join('、')}</span>
          </div>
        </div>
      ) : null}

      {!isSeries ? renderExifDetails(previewAsset, null, isEn) : null}

      {isSeries ? (
        <details className="insp-details">
          <summary>{isEn ? 'More actions' : '更多操作'}</summary>
          <div className="insp-details-body">
            <div className="meta-row">
              <span className="meta-k">{isEn ? 'Members' : '成员数'}</span>
              <span className="meta-v num">{`${props.item.seriesCount} 张`}</span>
            </div>
            <div className="meta-row" style={{ marginBottom: '10px' }}>
              <span className="meta-k">{isEn ? 'Cover' : '当前封面'}</span>
              <span className="meta-v">
                {previewAsset ? previewAsset.title || fileNameOf(previewAsset.path) : '—'}
              </span>
            </div>
            <button
              className="btn btn-danger"
              data-psb="mi-dissolve-series-btn"
              disabled={props.readOnly || props.busyAction}
              onClick={() => props.onRequestDeleteWork(work.id, 'dissolve-series', effectiveTitle)}
              style={{ width: '100%' }}
              type="button"
            >
              {isEn ? 'Dissolve series…' : '解散组照…'}
            </button>
          </div>
        </details>
      ) : (
        <div className="mi-footer-actions">
          <button
            className="btn"
            data-psb="mi-demote-raw-btn"
            disabled={props.readOnly || props.busyAction}
            onClick={() => props.onRequestDeleteWork(work.id, 'demote-single', effectiveTitle)}
            type="button"
          >
            {isEn ? 'Demote to raw photo' : '退回为未展出原图'}
          </button>
        </div>
      )}
    </aside>
  );
}

export function MediaInspectorPane(props: MediaInspectorPaneProps): ReactElement {
  const copy = u3Copy();
  const isEn = copy.common.close === 'Close';

  if (props.item === null) {
    return (
      <aside className="media-inspector" data-psb="media-inspector">
        <div className="media-empty" style={{ margin: 'auto 0' }}>
          <div>{isEn ? 'No matching item selected' : '当前筛选下暂无选中内容'}</div>
        </div>
      </aside>
    );
  }

  if (props.item.itemType === 'raw' && props.item.asset !== null) {
    return (
      <RawAssetInspector
        asset={props.item.asset}
        assetDetail={props.assetDetail}
        busyAction={props.busyAction}
        canRevealInFolder={props.canRevealInFolder}
        item={props.item}
        key={props.item.key}
        onCreateSingle={props.onCreateSingle}
        onOpenLightbox={props.onOpenLightbox}
        onRevealAsset={props.onRevealAsset}
        onSaveAssetMeta={props.onSaveAssetMeta}
        readOnly={props.readOnly}
        sourceLocale={props.sourceLocale}
      />
    );
  }

  if (props.item.work !== null) {
    return (
      <WorkQuickInspector
        assetById={props.assetById}
        busyAction={props.busyAction}
        canRevealInFolder={props.canRevealInFolder}
        collections={props.collections}
        item={props.item}
        key={props.item.key}
        onOpenLightbox={props.onOpenLightbox}
        onOpenSwapPhoto={props.onOpenSwapPhoto}
        onOpenWorkEditor={props.onOpenWorkEditor}
        onRequestDeleteWork={props.onRequestDeleteWork}
        onRevealAsset={props.onRevealAsset}
        onSaveWorkMeta={props.onSaveWorkMeta}
        onToggleWorkCollection={props.onToggleWorkCollection}
        pageTitles={props.pageTitleListByWork[props.item.work.id] ?? []}
        readOnly={props.readOnly}
        sourceLocale={props.sourceLocale}
        workMeta={props.workMeta}
        workMetaLoading={props.workMetaLoading}
      />
    );
  }

  return (
    <aside className="media-inspector" data-psb="media-inspector">
      <div className="media-empty" style={{ margin: 'auto 0' }}>
        <div>{interpolate(messages.library.detailLoading, {})}</div>
      </div>
    </aside>
  );
}
