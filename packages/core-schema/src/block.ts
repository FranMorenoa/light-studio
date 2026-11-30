/** W16 block instances and content binding shapes. */
import { z } from 'zod';

import { zId, zLocale, zSha256 } from './primitives.js';

const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export const BlockSlugSchema = z.string().regex(SLUG_PATTERN, 'slug');
export const ExactVersionSchema = z.string().regex(SEMVER_PATTERN, 'semver');
export const StyleFamilyReferenceSchema = z
  .object({
    id: BlockSlugSchema,
    version: ExactVersionSchema,
    digest: zSha256,
  })
  .strict();
export type StyleFamilyReference = z.infer<typeof StyleFamilyReferenceSchema>;

export const JsonValueSchema: z.ZodType<
  string | number | boolean | null | { [key: string]: unknown } | unknown[]
> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);

export const ParamsSchema = z.record(z.string(), JsonValueSchema);
export type Params = z.infer<typeof ParamsSchema>;

const LinkTargetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('page'), pageId: zId }).strict(),
  z.object({ type: z.literal('work'), workId: zId }).strict(),
  z.object({ type: z.literal('block-anchor'), pageId: zId, instanceId: zId }).strict(),
]);

const LinkEntrySchema = z
  .object({
    label: z.record(zLocale, z.string()),
    target: LinkTargetSchema,
  })
  .strict();

export const BindingSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('collection'),
      collectionId: zId,
      includeDescendants: z.boolean(),
      selection: z.literal('all'),
    })
    .strict(),
  z.object({ type: z.literal('works'), workIds: z.array(zId) }).strict(),
  z.object({ type: z.literal('assets'), assetIds: z.array(zId) }).strict(),
  z
    .object({
      type: z.literal('entity-field'),
      entity: z.enum(['site', 'page', 'work', 'asset']),
      id: zId.optional(),
      field: BlockSlugSchema,
    })
    .strict(),
  z.object({ type: z.literal('text'), value: z.record(zLocale, z.string()) }).strict(),
  z.object({ type: z.literal('current-work'), fields: z.array(BlockSlugSchema).min(1) }).strict(),
  z.object({ type: z.literal('links'), entries: z.array(LinkEntrySchema) }).strict(),
]);
export type Binding = z.infer<typeof BindingSchema>;

export const FallbackSchema = z
  .object({
    mode: z.literal('neutral-insufficient'),
    acknowledgedDigest: zSha256,
  })
  .strict();

export const DesignBlockInstanceSchema = z
  .object({
    source: z.literal('design'),
    instanceId: zId,
    blockId: BlockSlugSchema,
    blockVersion: ExactVersionSchema,
    variantId: BlockSlugSchema,
    family: StyleFamilyReferenceSchema.optional(),
    params: ParamsSchema,
    bindings: z.record(BlockSlugSchema, BindingSchema),
    fallbacks: z.record(BlockSlugSchema, FallbackSchema).optional(),
  })
  .strict();
export type DesignBlockInstance = z.infer<typeof DesignBlockInstanceSchema>;

export const SystemBlockInstanceSchema = z
  .object({
    source: z.literal('system'),
    instanceId: zId,
    blockId: z.enum(['system.legacy-module', 'system.legacy-body']),
    blockVersion: ExactVersionSchema,
    variantId: BlockSlugSchema,
    params: z.object({}).strict(),
    bindings: z.object({}).strict(),
    legacyPayload: z.union([z.string(), z.record(z.string(), z.unknown())]),
  })
  .strict();
export type SystemBlockInstance = z.infer<typeof SystemBlockInstanceSchema>;

export const BlockInstanceSchema = z.discriminatedUnion('source', [
  DesignBlockInstanceSchema,
  SystemBlockInstanceSchema,
]);
export type BlockInstance = z.infer<typeof BlockInstanceSchema>;
