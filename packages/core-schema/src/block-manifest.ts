import { z } from 'zod';
import { AssetArtifactSchema, PageArtifactSchema, SiteManifestSchema } from './artifacts.js';
import { StyleFamilyReferenceSchema } from './project.js';
import { zId, zSha256 } from './primitives.js';

export const BlockOutputResourceSchema = z
  .object({
    path: AssetArtifactSchema.shape.files.element.shape.path,
    kind: z.enum(['style', 'script', 'font', 'image']),
    sha256: zSha256,
    bytes: z.number().int().nonnegative(),
    usedBy: z.array(zId),
  })
  .strict();
export type BlockOutputResource = z.infer<typeof BlockOutputResourceSchema>;

export const BlockPageArtifactSchema = PageArtifactSchema.extend({
  blocks: z.array(
    z
      .object({
        instanceId: zId,
        blockId: z.string().min(1),
        blockVersion: z.string().min(1),
        variantId: z.string().min(1),
        adapterVersion: z.string().min(1),
        digest: zSha256,
      })
      .strict(),
  ),
  resources: z.array(AssetArtifactSchema.shape.files.element.shape.path),
});
export type BlockPageArtifact = z.infer<typeof BlockPageArtifactSchema>;

export const SiteManifestV2Schema = SiteManifestSchema.omit({ preset: true, presetDigest: true })
  .extend({
    schemaVersion: z.literal(2),
    renderContractVersion: z.union([z.literal(3), z.literal(4)]),
    purpose: z.enum(['production', 'review']),
    styleFamily: StyleFamilyReferenceSchema.nullable(),
    pages: z.array(BlockPageArtifactSchema),
    assets: z.array(AssetArtifactSchema),
    resources: z.array(BlockOutputResourceSchema),
  })
  .strict();
export type SiteManifestV2 = z.infer<typeof SiteManifestV2Schema>;

export const ReadableSiteManifestSchema = z.discriminatedUnion('schemaVersion', [
  SiteManifestSchema,
  SiteManifestV2Schema,
]);
