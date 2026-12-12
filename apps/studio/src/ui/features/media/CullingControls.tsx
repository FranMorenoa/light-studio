import { useCallback, useState, type ReactElement } from 'react';
import { messages, useUiLanguage } from '../../app/messages.js';
import type { AssetPickFlagView, AssetRatingView } from '../../data/types.js';

const AUTO_ADVANCE_STORAGE_KEY = 'psb.culling.autoAdvance';

export type CullingPatch =
  { readonly rating: AssetRatingView } | { readonly pickFlag: AssetPickFlagView };

export function isTextInputTarget(target: EventTarget | null): boolean {
  if (target === null || typeof target !== 'object') {
    return false;
  }
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  if (el.isContentEditable === true) {
    return true;
  }
  if (typeof el.tagName !== 'string') {
    return false;
  }
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function matchCullingShortcut(event: {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly target?: EventTarget | null;
}): CullingPatch | null {
  if (event.ctrlKey === true || event.metaKey === true || event.altKey === true) {
    return null;
  }
  if (isTextInputTarget(event.target ?? null)) {
    return null;
  }
  switch (event.key) {
    case '0':
      return { rating: 0 };
    case '1':
      return { rating: 1 };
    case '2':
      return { rating: 2 };
    case '3':
      return { rating: 3 };
    case '4':
      return { rating: 4 };
    case '5':
      return { rating: 5 };
    case 'p':
    case 'P':
      return { pickFlag: 'picked' };
    case 'x':
    case 'X':
      return { pickFlag: 'rejected' };
    case 'u':
    case 'U':
      return { pickFlag: 'unflagged' };
    default:
      return null;
  }
}

export function readAutoAdvancePreference(): boolean {
  try {
    return (
      typeof window !== 'undefined' && window.localStorage.getItem(AUTO_ADVANCE_STORAGE_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export function useAutoAdvancePreference(): readonly [boolean, (next: boolean) => void] {
  const [enabled, setEnabled] = useState<boolean>(() => readAutoAdvancePreference());
  const setAndPersist = useCallback((next: boolean) => {
    setEnabled(next);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(AUTO_ADVANCE_STORAGE_KEY, next ? '1' : '0');
      }
    } catch {
      // 隐私模式或测试环境忽略存储异常
    }
  }, []);
  return [enabled, setAndPersist] as const;
}

export function CullingCornerBadges(props: {
  readonly rating: AssetRatingView | undefined;
  readonly pickFlag: AssetPickFlagView | undefined;
}): ReactElement | null {
  useUiLanguage();
  const rating = props.rating ?? 0;
  const flag = props.pickFlag ?? 'unflagged';
  if (rating === 0 && flag === 'unflagged') {
    return null;
  }
  return (
    <div className="psb-cull-badges" data-psb="cull-corner-badges">
      {rating > 0 ? (
        <span className="psb-cull-pill" data-psb="cull-badge-rating">
          ★ {rating}
        </span>
      ) : null}
      {flag === 'picked' ? (
        <span className="psb-cull-pill" data-flag="picked" data-psb="cull-badge-flag">
          ✓ {messages.culling.flagPicked}
        </span>
      ) : flag === 'rejected' ? (
        <span className="psb-cull-pill" data-flag="rejected" data-psb="cull-badge-flag">
          ✕ {messages.culling.flagRejected}
        </span>
      ) : null}
    </div>
  );
}

const STAR_VALUES: readonly AssetRatingView[] = [1, 2, 3, 4, 5];

export function CullingToolbar(props: {
  readonly rating: AssetRatingView;
  readonly pickFlag: AssetPickFlagView;
  readonly disabled?: boolean;
  readonly compact?: boolean;
  readonly autoAdvance?: boolean;
  readonly onAutoAdvanceChange?: (next: boolean) => void;
  readonly onUpdate: (patch: CullingPatch) => void;
  readonly testPrefix?: string;
}): ReactElement {
  useUiLanguage();
  const prefix = props.testPrefix ?? 'cull';
  const compact = props.compact === true;

  return (
    <div
      className={compact ? 'psb-cull-bar psb-cull-bar--compact' : 'psb-cull-bar'}
      data-psb={`${prefix}-bar`}
    >
      <div aria-label={messages.culling.ratingLabel} className="psb-cull-group" role="group">
        {STAR_VALUES.map((star) => {
          const active = props.rating >= star;
          return (
            <button
              aria-label={messages.culling.ratingStars.replace('{n}', String(star))}
              aria-pressed={props.rating === star}
              className="psb-cull-btn"
              data-active={String(active)}
              data-psb={`${prefix}-rate-${star}`}
              disabled={props.disabled}
              key={star}
              onClick={() => props.onUpdate({ rating: props.rating === star ? 0 : star })}
              title={messages.culling.ratingStars.replace('{n}', String(star))}
              type="button"
            >
              {active ? '★' : '☆'} {star}
            </button>
          );
        })}
        <button
          aria-label={messages.culling.ratingClear}
          className="psb-cull-btn"
          data-active={String(props.rating === 0)}
          data-psb={`${prefix}-rate-0`}
          disabled={props.disabled || props.rating === 0}
          onClick={() => props.onUpdate({ rating: 0 })}
          title={messages.culling.ratingClear}
          type="button"
        >
          0
        </button>
      </div>

      <div aria-label={messages.culling.pickLabel} className="psb-cull-group" role="group">
        <button
          aria-pressed={props.pickFlag === 'picked'}
          className="psb-cull-btn"
          data-active={String(props.pickFlag === 'picked')}
          data-psb={`${prefix}-flag-picked`}
          data-tone="picked"
          disabled={props.disabled}
          onClick={() => props.onUpdate({ pickFlag: 'picked' })}
          type="button"
        >
          ✓ {messages.culling.flagPicked}
        </button>
        <button
          aria-pressed={props.pickFlag === 'rejected'}
          className="psb-cull-btn"
          data-active={String(props.pickFlag === 'rejected')}
          data-psb={`${prefix}-flag-rejected`}
          data-tone="rejected"
          disabled={props.disabled}
          onClick={() => props.onUpdate({ pickFlag: 'rejected' })}
          type="button"
        >
          ✕ {messages.culling.flagRejected}
        </button>
        <button
          aria-pressed={props.pickFlag === 'unflagged'}
          className="psb-cull-btn"
          data-active={String(props.pickFlag === 'unflagged')}
          data-psb={`${prefix}-flag-unflagged`}
          disabled={props.disabled || props.pickFlag === 'unflagged'}
          onClick={() => props.onUpdate({ pickFlag: 'unflagged' })}
          type="button"
        >
          ○ {messages.culling.flagUnflagged}
        </button>
      </div>

      {props.onAutoAdvanceChange !== undefined ? (
        <label className="psb-cull-toggle" data-psb={`${prefix}-auto-advance`}>
          <input
            checked={props.autoAdvance === true}
            onChange={(event) => props.onAutoAdvanceChange?.(event.target.checked)}
            type="checkbox"
          />
          <span>{messages.culling.autoAdvance}</span>
        </label>
      ) : null}

      {!compact ? (
        <span className="psb-cull-hint" data-psb={`${prefix}-shortcut-hint`}>
          {messages.culling.shortcutHint}
        </span>
      ) : null}
    </div>
  );
}
