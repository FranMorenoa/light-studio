import { createHash } from 'node:crypto';

import type { BlockBundle } from './block-load.js';
import { adaptationFailure, isValidInstanceId } from './adaptation-utils.js';
import { localizeFonts } from './localize-fonts.js';
import { namespaceHtml } from './namespace-html.js';
import { scopeCss } from './scope-css.js';
import type { Result } from './types.js';

export interface AdaptBlockOptions {
  readonly instanceId: string;
  readonly resourceRoot?: string;
}

export interface AdaptedBlockBundle {
  readonly blockId: string;
  readonly version: string;
  readonly variantId: string;
  readonly instanceId: string;
  readonly html: string;
  readonly css: string;
  readonly fontStatus: 'unknown' | 'localized';
  readonly fonts: ReturnType<typeof localizeFonts> extends Result<infer Value>
    ? Value extends { fonts: infer Fonts }
      ? Fonts
      : never
    : never;
  readonly missingFontEvidence: readonly string[];
  readonly scriptStatus: 'excluded';
  readonly sourceSha256: { readonly html: string; readonly css: string };
  readonly adaptedSha256: { readonly html: string; readonly css: string };
}

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function adaptBlock(
  bundle: BlockBundle,
  options: AdaptBlockOptions,
): Result<AdaptedBlockBundle> {
  const context = { blockId: bundle.manifest.id, resource: 'index.html' };
  if (!isValidInstanceId(options.instanceId)) {
    return adaptationFailure(context, 'namespace-collision');
  }

  const html = namespaceHtml(bundle.html, { ...context, instanceId: options.instanceId });
  if (!html.ok) return html;

  const cssContext = { blockId: bundle.manifest.id, resource: 'style.css' };
  const css = scopeCss(bundle.css, {
    ...cssContext,
    instanceId: options.instanceId,
    idMap: html.value.idMap,
  });
  if (!css.ok) return css;

  const fonts = localizeFonts(bundle.css, cssContext);
  if (!fonts.ok) return fonts;

  return {
    ok: true,
    value: {
      blockId: bundle.manifest.id,
      version: bundle.manifest.version,
      variantId: bundle.variant.id,
      instanceId: options.instanceId,
      html: html.value.html,
      css: css.value.css,
      fontStatus: 'unknown',
      fonts: fonts.value.fonts,
      missingFontEvidence: fonts.value.missingEvidence,
      scriptStatus: 'excluded',
      sourceSha256: { html: digest(bundle.html), css: digest(bundle.css) },
      adaptedSha256: { html: digest(html.value.html), css: digest(css.value.css) },
    },
  };
}
