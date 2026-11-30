import type { BlockResourceView, Params, ScopedSourceFile } from '@psb/core-schema';

import { validateParamsValue } from './block-manifest.js';
import type { BlockBundle } from './block-load.js';

export function blockResourceView(
  bundle: BlockBundle,
  options: {
    readonly adapterVersion: string;
    readonly familyDigest?: string;
    readonly admission: BlockResourceView['admission'];
    readonly files?: readonly ScopedSourceFile[];
  },
): BlockResourceView {
  const { manifest, variant } = bundle;
  const schema = structuredClone(variant.paramsSchema);
  return {
    blockId: manifest.id,
    blockVersion: manifest.version,
    variantId: variant.id,
    styleFamilyId: manifest.styleFamilyId,
    familyVersion: manifest.familyVersion,
    ...(options.familyDigest === undefined ? {} : { familyDigest: options.familyDigest }),
    digest: manifest.digest,
    adapterVersion: options.adapterVersion,
    admission: manifest.provenance.status === 'approved' ? options.admission : 'review-only',
    pageKinds: [...manifest.pageKinds],
    inputs: structuredClone(manifest.inputs),
    contentRequirements: structuredClone(variant.contentRequirements ?? {}),
    files:
      options.files ??
      bundle.files.map((file) => ({
        path: `templates/blocks/${manifest.id}/${manifest.version}/${file.path}`,
        sha256: file.sha256,
        scope: 'templates' as const,
      })),
    resolveParams(params: Params) {
      if (schema === undefined)
        return Object.keys(params).length === 0
          ? { ok: true, value: {} }
          : { ok: false, fields: Object.keys(params) };
      if (schema.type !== 'object' || !validateParamsValue(schema, params))
        return { ok: false, fields: ['$'] };
      return { ok: true, value: structuredClone(params) };
    },
  };
}
