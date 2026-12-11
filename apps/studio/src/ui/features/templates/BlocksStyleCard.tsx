import type { ReactElement } from 'react';
import { SurfaceCard } from '@psb/ui-kit';
import { pickText, useUiLanguage, type Locale } from '../../app/messages.js';
import type { SiteView } from '../../data/types.js';
import { blockText } from '../page-editor/block-editor-messages.js';

const BLACK_GOLD_STYLE_LABEL: Readonly<Record<Locale, string>> = {
  'zh-CN': '黑金',
  'zh-TW': '黑金',
  en: 'Black & Gold',
  ja: 'ブラック＆ゴールド',
};

export function BlocksStyleCard(props: {
  readonly site: SiteView;
  readonly schemaVersion?: number;
  readonly flat?: boolean;
}): ReactElement {
  const lang = useUiLanguage();
  const text = blockText(lang);
  const isLegacyV1 =
    props.schemaVersion !== undefined
      ? props.schemaVersion === 1
      : props.site.styleFamily == null && props.site.preset !== undefined;

  const body = (
    <>
      <div className="psb-style-family-card">
        <p className="psb-style-family-value">
          {props.site.styleFamily?.id === 'black-gold'
            ? pickText(BLACK_GOLD_STYLE_LABEL, lang)
            : (props.site.styleFamily?.id ??
              (isLegacyV1 ? (props.site.preset ?? text.unknown) : text.noDefaultStyleFamily))}
        </p>
        <div className="psb-style-family-actions">
          <a className="psb-button psb-button--secondary psb-button--sm" href="#/pages">
            {text.openPages}
          </a>
        </div>
      </div>
      {isLegacyV1 ? <p className="psb-hint">{text.legacy}</p> : null}
    </>
  );

  if (props.flat === true) {
    return (
      <section className="psb-st-subsection" data-psb="blocks-style-section">
        <div className="psb-st-subhead">
          <h3 className="psb-st-subhead-label">{text.style}</h3>
        </div>
        {body}
      </section>
    );
  }

  return <SurfaceCard title={text.style}>{body}</SurfaceCard>;
}
