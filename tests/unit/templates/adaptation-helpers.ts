import type { BlockBundle } from '../../../packages/templates/src/block-load.js';
import { buildBlock, sha256Hex } from './block-helpers.js';

export function makeBlockBundle(spec: {
  id?: string;
  html: string;
  css: string;
  script?: string;
}): BlockBundle {
  const built = buildBlock(spec);
  const variant = built.manifest.variants[0];
  if (variant === undefined) {
    throw new Error('fixture block must include a variant');
  }

  return {
    manifest: built.manifest,
    variant,
    html: spec.html,
    css: spec.css,
    ...(spec.script === undefined ? {} : { script: spec.script }),
    files: Object.entries(built.files).map(([path, text]) => {
      const bytes = new TextEncoder().encode(text);
      return { path, bytes: bytes.byteLength, sha256: sha256Hex(bytes) };
    }),
  };
}
