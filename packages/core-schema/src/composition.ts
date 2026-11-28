/** W16 page composition: a copyable block recipe, not a runtime page parent. */
import { z } from 'zod';

import { BlockSlugSchema, ExactVersionSchema, ParamsSchema } from './block.js';
import { PageKindSchema } from './page.js';
import { zId, zLocale } from './primitives.js';

export const CompositionBindingSlotSchema = z
  .object({
    type: z.enum(['collection', 'works', 'assets', 'text', 'links', 'entity-field']),
    required: z.boolean(),
    label: z.record(zLocale, z.string()).optional(),
  })
  .strict();
export type CompositionBindingSlot = z.infer<typeof CompositionBindingSlotSchema>;

export const CompositionEntrySchema = z
  .object({
    key: BlockSlugSchema,
    blockId: BlockSlugSchema,
    blockVersion: ExactVersionSchema,
    variantId: BlockSlugSchema,
    params: ParamsSchema,
    bindingSlots: z.record(BlockSlugSchema, CompositionBindingSlotSchema),
  })
  .strict();
export type CompositionEntry = z.infer<typeof CompositionEntrySchema>;

export const CompositionChromeSchema = z
  .object({
    navigation: z.enum(['auto', 'neutral']),
    footer: z.enum(['auto', 'neutral']),
  })
  .strict();

export const PageCompositionSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: zId,
    version: ExactVersionSchema,
    styleFamilyId: BlockSlugSchema,
    name: z.record(zLocale, z.string()),
    preview: z.string(),
    pageKinds: z.array(PageKindSchema).min(1),
    entries: z.array(CompositionEntrySchema),
    chrome: CompositionChromeSchema,
  })
  .strict();
export type PageComposition = z.infer<typeof PageCompositionSchema>;
