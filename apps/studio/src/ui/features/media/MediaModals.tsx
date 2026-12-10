import { useEffect, useRef } from 'react';
import type { KeyboardEvent, MouseEvent, ReactElement } from 'react';
import { createPortal } from 'react-dom';

import { interpolate, messages } from '../../app/messages.js';
import type { AssetSummaryView } from '../../data/types.js';
import type { AssetImageWidth } from '../../data/client.js';
import { fileNameOf } from '../library/library-filter.js';
import { u3Copy } from '../library/u3-copy.js';
import { IconCamera, IconCheck } from '../library/u3-icons.js';
import { useSafeAssetImageUrl } from '../library/use-safe-image.js';

export function MediaThumbImage(props: {
  readonly assetId: string | null | undefined;
  readonly alt: string;
  readonly width?: AssetImageWidth;
  readonly iconSize?: number;
}): ReactElement {
  const url = useSafeAssetImageUrl(props.assetId ?? null, props.width ?? 480);
  if (url === null) {
    return (
      <span aria-hidden="true" className="media-card-placeholder">
        <IconCamera size={props.iconSize ?? 20} />
      </span>
    );
  }
  return <img alt={props.alt} loading="lazy" src={url} />;
}

export interface LightboxPhotoEntry {
  readonly asset: AssetSummaryView;
  readonly title?: string;
}

export function MediaNativeLightbox(props: {
  readonly entries: readonly LightboxPhotoEntry[];
  readonly index: number;
  readonly onChangeIndex: (nextIndex: number) => void;
  readonly onClose: () => void;
}): ReactElement | null {
  const copy = u3Copy();
  const isEn = copy.common.close === 'Close';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const current = props.entries[props.index] ?? props.entries[0];
  const currentAsset = current?.asset;
  const isVideo = currentAsset?.mime.startsWith('video/') ?? false;
  const imageUrl = useSafeAssetImageUrl(
    currentAsset === undefined || isVideo ? null : currentAsset.id,
    1440,
  );

  // 注意：绝不在 cleanup 调用 el.close()，防止 Electron 开发态 StrictMode 二次挂载时异步 close 事件把刚打开的灯箱关掉
  useEffect(() => {
    const el = dialogRef.current;
    if (el === null) {
      return;
    }
    if (!el.open && typeof el.showModal === 'function') {
      try {
        el.showModal();
      } catch {
        el.setAttribute('open', '');
      }
    }
    if (typeof document !== 'undefined' && !el.contains(document.activeElement)) {
      el.focus();
    }
  }, []);

  if (current === undefined || currentAsset === undefined) {
    return null;
  }

  const total = props.entries.length;
  const label = current.title || currentAsset.title || fileNameOf(currentAsset.path);
  const dimLabel =
    currentAsset.width > 0 && currentAsset.height > 0
      ? `${currentAsset.width}×${currentAsset.height}`
      : '';
  const infoText = [label, dimLabel, `${props.index + 1} / ${total}`]
    .filter((item) => item.length > 0)
    .join(' · ');

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      props.onClose();
    } else if (event.key === 'ArrowLeft' && total > 1) {
      event.preventDefault();
      props.onChangeIndex((props.index - 1 + total) % total);
    } else if (event.key === 'ArrowRight' && total > 1) {
      event.preventDefault();
      props.onChangeIndex((props.index + 1) % total);
    }
  };

  const handleStageClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget) {
      props.onClose();
    }
  };

  const content = (
    <dialog
      aria-label={isEn ? 'Image preview' : '大图预览'}
      className="lightbox-dialog"
      data-psb="media-lightbox"
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) {
          props.onClose();
        }
      }}
      onKeyDown={handleKeyDown}
      ref={dialogRef}
      tabIndex={-1}
    >
      <div className="lb-bar">
        <span className="num lb-info" data-psb="lightbox-info">
          {infoText}
        </span>
        <button
          aria-label={copy.common.close}
          className="icon-btn icon-btn-sm lb-close-btn"
          data-psb="lightbox-close"
          onClick={props.onClose}
          title={copy.common.close}
          type="button"
        >
          ✕
        </button>
      </div>
      <div className="lb-stage" onClick={handleStageClick}>
        {total > 1 ? (
          <button
            aria-label={isEn ? 'Previous photo' : '上一张'}
            className="icon-btn lb-arrow lb-prev"
            onClick={() => props.onChangeIndex((props.index - 1 + total) % total)}
            type="button"
          >
            ‹
          </button>
        ) : null}
        {imageUrl !== null ? (
          <img alt={label} src={imageUrl} />
        ) : (
          <div className="lb-fallback">
            <span>{isVideo ? (isEn ? 'Video' : '视频文件') : label}</span>
          </div>
        )}
        {total > 1 ? (
          <button
            aria-label={isEn ? 'Next photo' : '下一张'}
            className="icon-btn lb-arrow lb-next"
            onClick={() => props.onChangeIndex((props.index + 1) % total)}
            type="button"
          >
            ›
          </button>
        ) : null}
      </div>
    </dialog>
  );

  return typeof document === 'undefined' ? content : createPortal(content, document.body);
}

export function CreateSeriesModal(props: {
  readonly assets: readonly AssetSummaryView[];
  readonly selectedIds: readonly string[];
  readonly singleWorkCount: number;
  readonly titleDraft: string;
  readonly keepSingles: boolean;
  readonly busy: boolean;
  readonly onTitleChange: (next: string) => void;
  readonly onKeepSinglesChange: (next: boolean) => void;
  readonly onToggleAsset: (assetId: string) => void;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
}): ReactElement {
  const copy = u3Copy();
  const isEn = copy.common.close === 'Close';
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (el !== null && !el.open && typeof el.showModal === 'function') {
      try {
        el.showModal();
      } catch {
        el.setAttribute('open', '');
      }
    }
  }, []);

  const node = (
    <dialog
      aria-label={copy.media.createSeriesTitle}
      className="modal-dialog"
      data-psb="create-series-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!props.busy) {
          props.onClose();
        }
      }}
      onClose={(event) => {
        if (!event.currentTarget.open && !props.busy) {
          props.onClose();
        }
      }}
      ref={dialogRef}
    >
      <div className="col-modal-head">
        <h3>{copy.media.createSeriesTitle}</h3>
        <button
          aria-label={copy.common.close}
          className="icon-btn icon-btn-sm"
          disabled={props.busy}
          onClick={props.onClose}
          type="button"
        >
          ✕
        </button>
      </div>
      <div className="media-modal-body">
        <div className="cs-thumbs" aria-label={isEn ? 'Selected photos' : '已选照片'}>
          {props.selectedIds.length === 0 ? (
            <span className="cs-hint">
              {isEn
                ? 'Select photos below to include in the new series.'
                : '请从下方点选要编进组照的照片。'}
            </span>
          ) : (
            props.selectedIds.map((aid, idx) => {
              const asset = props.assets.find((a) => a.id === aid);
              const name = asset ? asset.title || fileNameOf(asset.path) : aid;
              return (
                <div className="cs-thumb-item" key={aid} title={name}>
                  <MediaThumbImage alt={name} assetId={aid} width={480} />
                  {idx === 0 ? (
                    <span className="cs-thumb-cover">{isEn ? 'Cover' : '封面'}</span>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        <label className="media-modal-field">
          <span>{copy.media.createSeriesNameLabel}</span>
          <input
            className="field-input"
            disabled={props.busy}
            maxLength={20}
            onChange={(event) => props.onTitleChange(event.target.value)}
            placeholder={copy.media.createSeriesNamePlaceholder}
            type="text"
            value={props.titleDraft}
          />
        </label>

        <div className="media-modal-field">
          <span>
            {interpolate(copy.media.createSeriesPreviewHeading, {
              count: String(props.selectedIds.length),
            })}
          </span>
          <ul className="media-picker-list">
            {props.assets.map((asset) => {
              const label = asset.title || fileNameOf(asset.path);
              const picked = props.selectedIds.includes(asset.id);
              return (
                <li key={asset.id}>
                  <button
                    aria-pressed={picked}
                    className="media-picker-tile"
                    data-picked={picked ? 'true' : 'false'}
                    disabled={props.busy}
                    onClick={() => props.onToggleAsset(asset.id)}
                    title={label}
                    type="button"
                  >
                    <MediaThumbImage alt={label} assetId={asset.id} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {props.singleWorkCount > 0 ? (
          <label className="media-modal-check">
            <input
              checked={props.keepSingles}
              disabled={props.busy}
              onChange={(event) => props.onKeepSinglesChange(event.target.checked)}
              type="checkbox"
            />
            <span>
              {`${copy.media.createSeriesKeepSinglesLabel}${isEn ? ` (${props.singleWorkCount})` : `（${props.singleWorkCount}）`}`}
            </span>
          </label>
        ) : null}
      </div>
      <div className="media-modal-foot">
        <button className="btn btn-sm" disabled={props.busy} onClick={props.onClose} type="button">
          {copy.common.cancel}
        </button>
        <button
          className="btn btn-primary btn-sm"
          data-psb="create-series-confirm"
          disabled={props.busy || props.selectedIds.length === 0}
          onClick={props.onSubmit}
          type="button"
        >
          <IconCheck size={13} />
          <span>{props.busy ? copy.common.saving : copy.media.createSeriesSubmit}</span>
        </button>
      </div>
    </dialog>
  );

  return typeof document === 'undefined' ? node : createPortal(node, document.body);
}

export function SwapSinglePhotoModal(props: {
  readonly assets: readonly AssetSummaryView[];
  readonly currentAssetId: string | null;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onPick: (assetId: string) => void;
}): ReactElement {
  const copy = u3Copy();
  const isEn = copy.common.close === 'Close';
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (el !== null && !el.open && typeof el.showModal === 'function') {
      try {
        el.showModal();
      } catch {
        el.setAttribute('open', '');
      }
    }
  }, []);

  const title = isEn ? 'Swap work photo' : '更换作品照片';
  const node = (
    <dialog
      aria-label={title}
      className="modal-dialog"
      data-psb="swap-photo-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!props.busy) {
          props.onClose();
        }
      }}
      onClose={(event) => {
        if (!event.currentTarget.open && !props.busy) {
          props.onClose();
        }
      }}
      ref={dialogRef}
    >
      <div className="col-modal-head">
        <h3>{title}</h3>
        <button
          aria-label={copy.common.close}
          className="icon-btn icon-btn-sm"
          disabled={props.busy}
          onClick={props.onClose}
          type="button"
        >
          ✕
        </button>
      </div>
      <div className="media-modal-body">
        <ul className="media-picker-list">
          {props.assets.map((asset) => {
            const label = asset.title || fileNameOf(asset.path);
            const picked = props.currentAssetId === asset.id;
            return (
              <li key={asset.id}>
                <button
                  aria-pressed={picked}
                  className="media-picker-tile"
                  data-picked={picked ? 'true' : 'false'}
                  disabled={props.busy}
                  onClick={() => props.onPick(asset.id)}
                  title={label}
                  type="button"
                >
                  <MediaThumbImage alt={label} assetId={asset.id} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="media-modal-foot">
        <button className="btn btn-sm" disabled={props.busy} onClick={props.onClose} type="button">
          {copy.common.cancel}
        </button>
      </div>
    </dialog>
  );

  return typeof document === 'undefined' ? node : createPortal(node, document.body);
}

export function DeleteWorkConfirmModal(props: {
  readonly mode: 'demote-single' | 'dissolve-series';
  readonly workTitle: string;
  readonly blockedPaths: readonly string[];
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}): ReactElement {
  const copy = u3Copy();
  const isEn = copy.common.close === 'Close';
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (el !== null && !el.open && typeof el.showModal === 'function') {
      try {
        el.showModal();
      } catch {
        el.setAttribute('open', '');
      }
    }
  }, []);

  const title =
    props.mode === 'demote-single'
      ? isEn
        ? 'Demote back to raw photo?'
        : '退回为未展出原图'
      : messages.series.dissolveHeading;
  const bodyDesc =
    props.mode === 'demote-single'
      ? isEn
        ? `Remove single work "${props.workTitle}". The original photo file in your library will stay untouched.`
        : `确定把单图作品「${props.workTitle}」退回为未展出原图吗？照片库里的原始文件会完整保留。`
      : messages.series.dissolveConfirm;
  const confirmText =
    props.mode === 'demote-single'
      ? isEn
        ? 'Demote to raw'
        : '确认退回'
      : messages.series.dissolveConfirmYes;

  const node = (
    <dialog
      aria-label={title}
      className="modal-dialog"
      data-psb="delete-work-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!props.busy) {
          props.onClose();
        }
      }}
      onClose={(event) => {
        if (!event.currentTarget.open && !props.busy) {
          props.onClose();
        }
      }}
      ref={dialogRef}
    >
      <div className="col-modal-head">
        <h3>{title}</h3>
        <button
          aria-label={copy.common.close}
          className="icon-btn icon-btn-sm"
          disabled={props.busy}
          onClick={props.onClose}
          type="button"
        >
          ✕
        </button>
      </div>
      <div className="media-modal-body">
        <p className="media-empty-desc">{bodyDesc}</p>
        {props.blockedPaths.length > 0 ? (
          <div className="media-notice-banner" data-tone="error" role="alert">
            <span>
              {isEn ? 'Referenced by pages:' : '无法移出：该作品仍被以下页面引用：'}{' '}
              {props.blockedPaths.join('、')}
            </span>
          </div>
        ) : null}
      </div>
      <div className="media-modal-foot">
        <button className="btn btn-sm" disabled={props.busy} onClick={props.onClose} type="button">
          {copy.common.cancel}
        </button>
        <button
          className="btn btn-danger btn-sm"
          data-psb="delete-work-confirm"
          disabled={props.busy}
          onClick={props.onConfirm}
          type="button"
        >
          {props.busy ? copy.common.saving : confirmText}
        </button>
      </div>
    </dialog>
  );

  return typeof document === 'undefined' ? node : createPortal(node, document.body);
}
