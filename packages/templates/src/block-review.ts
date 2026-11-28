import { zSha256 } from '@psb/core-schema';
import type { BlockResourceView } from '@psb/core-schema';
import { z } from 'zod';

import { BlockManifestSchema, ContentRequirementsSchema } from './block-manifest.js';
import type { BlockBundle } from './block-load.js';
import { blockResourceView } from './block-resource-view.js';
import { diagnostic } from './diagnostics.js';
import { computeFileSha256, computeManifestDigest } from './family.js';
import type { Result } from './types.js';

export const BlockReviewDeclarationSchema = z
  .object({
    schemaVersion: z.literal(1),
    blockId: BlockManifestSchema.shape.id,
    blockVersion: BlockManifestSchema.shape.version,
    variantId: BlockManifestSchema.shape.id,
    admission: z.literal('review-only'),
    inputs: BlockManifestSchema.shape.inputs,
    contentRequirements: z.record(z.string(), ContentRequirementsSchema),
    projection: z
      .object({
        inputName: z.literal('items'),
        mode: z.enum(['indexed', 'repeat']),
        imageCount: z.number().int().positive().optional(),
        markers: z.array(z.string()).min(1),
      })
      .strict(),
    evidence: z
      .object({
        draftSha256: zSha256,
        sourceHtmlSha256: zSha256,
        sourceCssSha256: zSha256,
        archiveManifestSha256: zSha256,
        adaptationSha256: zSha256,
        adaptedHtmlSha256: zSha256,
        adaptedCssSha256: zSha256,
      })
      .strict(),
  })
  .strict();

export type BlockReviewDeclaration = z.infer<typeof BlockReviewDeclarationSchema>;

export interface BlockReviewEvidence {
  readonly draft: Uint8Array;
  readonly sourceHtml: Uint8Array;
  readonly sourceCss: Uint8Array;
  readonly archiveManifest: Uint8Array;
  readonly adaptation: Uint8Array;
}

export type { BlockReviewMarker } from './block-markers.js';
import { parseBlockContentMarkers, type BlockReviewMarker } from './block-markers.js';
const same = (left: unknown, right: unknown): boolean =>
  computeManifestDigest({ value: left }) === computeManifestDigest({ value: right });

export function reviewBlockResourceView(
  bundle: BlockBundle,
  declaration: unknown,
  evidence: BlockReviewEvidence,
): Result<{ resource: BlockResourceView; markers: readonly BlockReviewMarker[] }> {
  const invalid = (field: string, reason = 'schema'): Result<never> => ({
    ok: false,
    diagnostics: [
      diagnostic({
        code: 'block.invalid_manifest',
        severity: 'error',
        params: { blockId: bundle.manifest.id, field, reason },
        target: { kind: 'artifact', id: `review/${bundle.manifest.id}/content.json` },
      }),
    ],
  });
  const parsed = BlockReviewDeclarationSchema.safeParse(declaration);
  if (!parsed.success) return invalid('review');
  const contract = parsed.data;
  const { manifest, variant } = bundle;
  if (contract.blockId !== manifest.id) return invalid('blockId', 'id-mismatch');
  if (contract.blockVersion !== manifest.version)
    return invalid('blockVersion', 'version-mismatch');
  if (contract.variantId !== variant.id) return invalid('variantId', 'variant-missing');
  if (manifest.provenance.status !== 'quarantined' || bundle.script !== undefined)
    return invalid('provenance');
  const bytes = {
    draftSha256: evidence.draft,
    sourceHtmlSha256: evidence.sourceHtml,
    sourceCssSha256: evidence.sourceCss,
    archiveManifestSha256: evidence.archiveManifest,
    adaptationSha256: evidence.adaptation,
    adaptedHtmlSha256: new TextEncoder().encode(bundle.html),
    adaptedCssSha256: new TextEncoder().encode(bundle.css),
  };
  for (const key of Object.keys(bytes) as (keyof typeof bytes)[]) {
    if (computeFileSha256(bytes[key]) !== contract.evidence[key]) {
      return {
        ok: false,
        diagnostics: [
          diagnostic({
            code: 'block.resource_invalid',
            severity: 'error',
            params: { blockId: manifest.id, resource: key, reason: 'sha256' },
            target: { kind: 'artifact', id: `review/${manifest.id}/content.json` },
          }),
        ],
      };
    }
  }
  let adaptation: Record<string, unknown>;
  try {
    const decode = (value: Uint8Array): unknown =>
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(value));
    const draft = BlockManifestSchema.parse(decode(evidence.draft));
    if (
      !same(draft, manifest) ||
      !same(
        draft.variants.find((item) => item.id === variant.id),
        variant,
      )
    )
      return invalid('draft', 'digest-mismatch');
    adaptation = z.record(z.string(), z.unknown()).parse(decode(evidence.adaptation));
  } catch {
    return invalid('evidence');
  }
  if (
    adaptation.blockId !== manifest.id ||
    adaptation.version !== manifest.version ||
    adaptation.styleFamilyId !== manifest.styleFamilyId ||
    adaptation.familyVersion !== manifest.familyVersion ||
    adaptation.adaptationStatus !== 'adapted' ||
    adaptation.provenanceStatus !== 'quarantined' ||
    adaptation.productionStatus !== 'production-quarantined' ||
    adaptation.scriptLoaded !== false ||
    adaptation.inputVerified !== true ||
    adaptation.sourceArchiveManifestSha256 !== contract.evidence.archiveManifestSha256 ||
    adaptation.sourceHtmlSha256 !== contract.evidence.sourceHtmlSha256 ||
    adaptation.sourceCssSha256 !== contract.evidence.sourceCssSha256 ||
    adaptation.adaptedHtmlSha256 !== contract.evidence.adaptedHtmlSha256 ||
    adaptation.adaptedCssSha256 !== contract.evidence.adaptedCssSha256 ||
    manifest.provenance.sourceSha256?.html !== contract.evidence.sourceHtmlSha256 ||
    manifest.provenance.sourceSha256?.css !== contract.evidence.sourceCssSha256 ||
    manifest.digest !== computeManifestDigest(manifest) ||
    manifest.inputs.length !== 0 ||
    variant.contentRequirements !== undefined
  )
    return invalid('evidence');
  const markers = parseBlockContentMarkers(bundle.html);
  if (markers === null) return invalid('projection');
  const repeat = markers.some((marker) => marker.kind === 'start');
  const imageCount = new Set(
    markers.filter((marker) => marker.field === 'image').map((marker) => marker.index),
  ).size;
  if (
    contract.projection.mode !== (repeat ? 'repeat' : 'indexed') ||
    contract.projection.imageCount !== (repeat ? undefined : imageCount) ||
    !same(contract.projection.markers, [...new Set(markers.map((marker) => marker.token))])
  )
    return invalid('projection');
  const detail = manifest.pageKinds.length === 1 && manifest.pageKinds[0] === 'detail-preset';
  const expectedInput = {
    name: 'items',
    type: detail ? 'context' : 'works',
    required: true,
    role: 'content',
    localizable: false,
    expand: detail ? 'members' : 'cover',
    ...(detail ? { fields: ['members'] } : {}),
  };
  const expectedRequirement = {
    ...(repeat ? {} : { minItems: imageCount, maxItems: imageCount }),
    empty: 'neutral',
    insufficient: 'block',
    overflow: repeat ? 'flow' : 'block',
  };
  if (
    !same(contract.inputs, [expectedInput]) ||
    !same(contract.contentRequirements, { items: expectedRequirement })
  )
    return invalid('inputs');
  const resource = blockResourceView(bundle, {
    adapterVersion: 'w16-s3-content-v1',
    admission: 'review-only',
    files: [
      {
        path: `templates/review/${manifest.id}/index.html`,
        sha256: contract.evidence.adaptedHtmlSha256,
        scope: 'templates',
      },
      {
        path: `templates/review/${manifest.id}/style.css`,
        sha256: contract.evidence.adaptedCssSha256,
        scope: 'templates',
      },
      {
        path: `templates/review/${manifest.id}/content.json`,
        sha256: computeManifestDigest(contract),
        scope: 'templates',
      },
    ],
  });
  return {
    ok: true,
    value: {
      resource: {
        ...resource,
        inputs: contract.inputs,
        contentRequirements: contract.contentRequirements,
      },
      markers,
    },
  };
}
