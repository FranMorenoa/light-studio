/**
 * 板块清单（block.json）：资源契约 v3 的定义声明（template-contract.md §16.1、设计 C1）。
 *
 * 确定性读法（ADR-0062 §3）：`files` / `paramsSchema` / `contentRequirements` /
 * `capabilities` / `layoutBehavior` / `fallback` 落在变体层（每变体自包含），清单层只保留
 * 身份、来源、预览、pageKinds、inputs——同一字段不两处声明（数量约束归
 * contentRequirements，不另设 inputs[].cardinality）。本文件只做「形状 + 结构」；
 * 文件字节与路径越界在加载时（block-load）按 source 复核。
 *
 * 冲突会话加固（2026-11-03 并入）：参数 schema 递归深度守卫（超深按 `schema` 违例拒绝）、
 * 同一块内声明文件的大小写碰撞校验（`files` / `case-collision`）。
 */
import {
  BlockClickActionSchema,
  BlockSlugSchema,
  ExactVersionSchema,
  HeadingPresetIdSchema,
  JsonValueSchema,
  PageKindSchema,
  zLocalized,
  zSha256,
  type BlockClickAction,
  type Diagnostic,
  type HeadingPresetId,
  type Localized,
} from '@psb/core-schema';
import { z } from 'zod';

import { diagnostic } from './diagnostics.js';
import {
  BLOCK_MANIFEST_FILE,
  ProvenanceSchema,
  SupportedBlockRenderContractVersionSchema,
} from './family.js';
import { zNonEmptyLocalized } from './localized.js';

const DeclaredFileSchema = z
  .object({ path: z.string().min(1), sha256: zSha256, bytes: z.number().int().positive() })
  .strict();
export type DeclaredFile = z.infer<typeof DeclaredFileSchema>;

export const ParamsWidgetSchema = z.enum([
  'toggle',
  'select',
  'segmented',
  'slider',
  'number',
  'text',
  'palette',
  'header-preset',
]);
export type ParamsWidget = z.infer<typeof ParamsWidgetSchema>;

const paramsUiMetaShape = {
  title: zLocalized(z.string()).optional(),
  description: zLocalized(z.string()).optional(),
  uiGroup: BlockSlugSchema.optional(),
  widget: ParamsWidgetSchema.optional(),
  step: z.number().positive().optional(),
  unit: z.string().min(1).optional(),
} as const;

export interface ParamsUiMeta {
  readonly title?: Localized<string> | undefined;
  readonly description?: Localized<string> | undefined;
  readonly uiGroup?: string | undefined;
  readonly widget?: ParamsWidget | undefined;
  readonly step?: number | undefined;
  readonly unit?: string | undefined;
}

/** 参数 schema 的有限子集：object/boolean/integer/number/string/enum/array，禁远程引用。 */
export const ParamsNodeSchema: z.ZodType<ParamsNode> = z.lazy(() =>
  z.union([
    z
      .object({ type: z.literal('boolean'), default: z.boolean().optional(), ...paramsUiMetaShape })
      .strict(),
    z
      .object({
        type: z.literal('integer'),
        default: z.number().int().optional(),
        minimum: z.number().optional(),
        maximum: z.number().optional(),
        ...paramsUiMetaShape,
      })
      .strict(),
    z
      .object({
        type: z.literal('number'),
        default: z.number().optional(),
        minimum: z.number().optional(),
        maximum: z.number().optional(),
        ...paramsUiMetaShape,
      })
      .strict(),
    z
      .object({
        type: z.literal('string'),
        default: z.string().optional(),
        minLength: z.number().int().nonnegative().optional(),
        maxLength: z.number().int().nonnegative().optional(),
        ...paramsUiMetaShape,
      })
      .strict(),
    z
      .object({
        type: z.literal('enum'),
        values: z.array(JsonValueSchema).min(1),
        default: JsonValueSchema.optional(),
        ...paramsUiMetaShape,
      })
      .strict(),
    z
      .object({
        type: z.literal('array'),
        items: ParamsNodeSchema,
        default: z.array(JsonValueSchema).optional(),
        minItems: z.number().int().nonnegative().optional(),
        maxItems: z.number().int().nonnegative().optional(),
        ...paramsUiMetaShape,
      })
      .strict(),
    z
      .object({
        type: z.literal('object'),
        properties: z.record(z.string(), ParamsNodeSchema),
        required: z.array(z.string()).optional(),
        additionalProperties: z.literal(false),
        default: z.record(z.string(), JsonValueSchema).optional(),
        ...paramsUiMetaShape,
      })
      .strict(),
  ]),
);

export type ParamsNode =
  | ({ type: 'boolean'; default?: boolean | undefined } & ParamsUiMeta)
  | ({
      type: 'integer';
      default?: number | undefined;
      minimum?: number | undefined;
      maximum?: number | undefined;
    } & ParamsUiMeta)
  | ({
      type: 'number';
      default?: number | undefined;
      minimum?: number | undefined;
      maximum?: number | undefined;
    } & ParamsUiMeta)
  | ({
      type: 'string';
      default?: string | undefined;
      minLength?: number | undefined;
      maxLength?: number | undefined;
    } & ParamsUiMeta)
  | ({ type: 'enum'; values: unknown[]; default?: unknown } & ParamsUiMeta)
  | ({
      type: 'array';
      items: ParamsNode;
      default?: unknown[] | undefined;
      minItems?: number | undefined;
      maxItems?: number | undefined;
    } & ParamsUiMeta)
  | ({
      type: 'object';
      properties: Record<string, ParamsNode>;
      required?: string[] | undefined;
      additionalProperties: false;
      default?: Record<string, unknown> | undefined;
    } & ParamsUiMeta);

const InputSchema = z
  .object({
    name: BlockSlugSchema,
    type: z.enum(['collection', 'works', 'assets', 'text', 'links', 'context']),
    required: z.boolean(),
    role: z.enum(['content', 'decoration']),
    localizable: z.boolean(),
    expand: z.enum(['cover', 'members']).optional(),
    fields: z.array(BlockSlugSchema).optional(),
    richText: z.boolean().optional(),
  })
  .strict();
export type BlockInput = z.infer<typeof InputSchema>;

/**
 * 内容约束：数量阈值归变体级 contentRequirements（ADR-0069 / D-217），不另设
 * inputs[].cardinality。本形状保留每输入的裁切与策略键。overflow/empty/insufficient 是**不透明策略键**——词汇表归 P2
 * （缺图降级政策）裁决，本切片不发明枚举值。
 */
export const ContentRequirementsSchema = z
  .object({
    minItems: z.number().int().nonnegative().optional(),
    preferredItems: z.number().int().nonnegative().optional(),
    maxItems: z.number().int().nonnegative().optional(),
    crop: z
      .object({
        mode: z.enum(['none', 'cover']),
        ratio: z.string().optional(),
        focus: z.boolean().optional(),
      })
      .strict()
      .optional(),
    overflow: z.string().min(1).optional(),
    empty: z.string().min(1).optional(),
    insufficient: z.string().min(1).optional(),
    capacityMode: z.enum(['fixed', 'flexible', 'stream']).optional(),
    recommendedRange: z
      .tuple([z.number().int().nonnegative(), z.number().int().positive()])
      .optional(),
    allowUserLimit: z.boolean().optional(),
    preferredAspect: z.enum(['any', 'landscape', 'portrait', 'square', 'wide']).optional(),
    requiresExifDate: z.boolean().optional(),
    requiresPairedCompare: z.boolean().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    const ordered = [value.minItems, value.preferredItems, value.maxItems].filter(
      (item): item is number => item !== undefined,
    );
    for (let index = 1; index < ordered.length; index += 1) {
      if ((ordered[index - 1] ?? 0) > (ordered[index] ?? 0)) {
        context.addIssue({ code: 'custom', message: 'quantity-order' });
        return;
      }
    }
    if (
      value.recommendedRange !== undefined &&
      value.recommendedRange[0] > value.recommendedRange[1]
    ) {
      context.addIssue({ code: 'custom', message: 'recommended-range-order' });
    }
  });
export type ContentRequirements = z.infer<typeof ContentRequirementsSchema>;

export const VariantHeaderSchema = z
  .object({
    suppressesPageHeading: z.boolean().optional(),
    hasHeadingSlot: z.boolean().optional(),
    defaultPreset: HeadingPresetIdSchema.optional(),
  })
  .strict();
export type VariantHeader = {
  readonly suppressesPageHeading?: boolean | undefined;
  readonly hasHeadingSlot?: boolean | undefined;
  readonly defaultPreset?: HeadingPresetId | undefined;
};

export const RuntimeAssetIdSchema = z.enum(['three']);
export type RuntimeAssetId = z.infer<typeof RuntimeAssetIdSchema>;

export const RuntimeAssetsSchema = z.array(RuntimeAssetIdSchema).superRefine((items, context) => {
  if (new Set(items).size !== items.length) {
    context.addIssue({ code: 'custom', message: 'duplicate' });
  }
});

export const BlockPreviewSchema = z
  .object({
    thumbnail: z.string().min(1).optional(),
    thumbnailDark: z.string().min(1).optional(),
    thumbnailLight: z.string().min(1).optional(),
    sourceViewport: z.string().min(1).optional(),
  })
  .strict();
export type BlockPreview = z.infer<typeof BlockPreviewSchema>;

const VariantSchema = z
  .object({
    id: BlockSlugSchema,
    name: zNonEmptyLocalized,
    description: zNonEmptyLocalized.optional(),
    preview: BlockPreviewSchema.optional(),
    files: z
      .object({
        html: DeclaredFileSchema,
        css: DeclaredFileSchema,
        script: DeclaredFileSchema.optional(),
      })
      .strict(),
    paramsSchema: ParamsNodeSchema.optional(),
    contentRequirements: z.record(BlockSlugSchema, ContentRequirementsSchema).optional(),
    capabilities: z
      .object({ provides: z.array(z.enum(['site-navigation', 'site-footer'])) })
      .strict()
      .optional(),
    layoutBehavior: z
      .object({
        minHeight: z.string().optional(),
        sticky: z.boolean().optional(),
        horizontalScroll: z.boolean().optional(),
        viewportEffects: z.boolean().optional(),
        breakpoints: z.array(z.number().int()).optional(),
        adjacency: z.string().optional(),
      })
      .strict()
      .optional(),
    header: VariantHeaderSchema.optional(),
    defaultClickAction: BlockClickActionSchema.optional(),
    runtimeAssets: RuntimeAssetsSchema.optional(),
    fallback: z.string().min(1).nullable().optional(),
  })
  .strict();
export type BlockVariant = z.infer<typeof VariantSchema> & {
  readonly defaultClickAction?: BlockClickAction | undefined;
};

export const BlockManifestSchema = z
  .object({
    manifestVersion: z.literal(1),
    renderContractVersion: SupportedBlockRenderContractVersionSchema,
    id: BlockSlugSchema,
    version: ExactVersionSchema,
    styleFamilyId: BlockSlugSchema,
    familyVersion: ExactVersionSchema,
    name: zNonEmptyLocalized,
    description: zNonEmptyLocalized.optional(),
    category: BlockSlugSchema,
    provenance: ProvenanceSchema,
    preview: BlockPreviewSchema.optional(),
    pageKinds: z.array(PageKindSchema).min(1),
    inputs: z.array(InputSchema),
    fonts: z.array(z.object({ id: BlockSlugSchema }).strict()),
    variants: z.array(VariantSchema).min(1),
    digest: zSha256,
  })
  .strict();
export type BlockManifest = z.infer<typeof BlockManifestSchema>;

// ---- 结构校验（纯函数；加载器在摘要复核之后调用）--------------------------------------

/** 参数值是否符合节点约束；default 自洽性检查与后续 S4 的参数校验共用这一份递归。 */
export function validateParamsValue(node: ParamsNode, value: unknown): boolean {
  switch (node.type) {
    case 'boolean':
      return typeof value === 'boolean';
    case 'integer':
      return (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        (node.minimum === undefined || value >= node.minimum) &&
        (node.maximum === undefined || value <= node.maximum)
      );
    case 'number':
      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        (node.minimum === undefined || value >= node.minimum) &&
        (node.maximum === undefined || value <= node.maximum)
      );
    case 'string':
      return (
        typeof value === 'string' &&
        (node.minLength === undefined || value.length >= node.minLength) &&
        (node.maxLength === undefined || value.length <= node.maxLength)
      );
    case 'enum':
      return node.values.some((candidate) => candidate === value);
    case 'array':
      return (
        Array.isArray(value) &&
        value.every((item) => validateParamsValue(node.items, item)) &&
        (node.minItems === undefined || value.length >= node.minItems) &&
        (node.maxItems === undefined || value.length <= node.maxItems)
      );
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return false;
      }
      const record = value as Record<string, unknown>;
      for (const key of node.required ?? []) {
        if (!(key in record)) {
          return false;
        }
      }
      for (const [key, item] of Object.entries(record)) {
        const propertyNode = node.properties[key];
        if (propertyNode === undefined || !validateParamsValue(propertyNode, item)) {
          return false;
        }
      }
      return true;
    }
  }
}

function hasDefaultMismatch(node: ParamsNode, depth = 0): boolean {
  if (depth > 32) {
    return true;
  }
  if (node.default !== undefined && !validateParamsValue(node, node.default)) {
    return true;
  }
  if (node.type === 'object') {
    for (const property of Object.values(node.properties)) {
      if (hasDefaultMismatch(property, depth + 1)) {
        return true;
      }
    }
  }
  if (node.type === 'array') {
    return hasDefaultMismatch(node.items, depth + 1);
  }
  return false;
}

/** 收集预览配置中声明的缩略图相对路径。 */
export function collectPreviewPaths(preview: BlockPreview | undefined): readonly string[] {
  if (preview === undefined) {
    return [];
  }
  const paths: string[] = [];
  for (const candidate of [preview.thumbnail, preview.thumbnailDark, preview.thumbnailLight]) {
    if (candidate !== undefined) {
      paths.push(candidate);
    }
  }
  return paths;
}

/** 结构反例清单（block.invalid_manifest）；路径字节级问题归加载器（block.resource_invalid）。 */
export function validateBlockManifestStructure(manifest: BlockManifest): Diagnostic[] {
  const target = { kind: 'artifact', id: `${manifest.id}/${BLOCK_MANIFEST_FILE}` } as const;
  const problems: Diagnostic[] = [];
  const push = (field: string, reason: string) => {
    problems.push(
      diagnostic({
        code: 'block.invalid_manifest',
        severity: 'error',
        params: { blockId: manifest.id, field, reason },
        target,
      }),
    );
  };

  if (new Set(manifest.pageKinds).size !== manifest.pageKinds.length) {
    push('pageKinds', 'duplicate');
  }
  const variantIds = manifest.variants.map((variant) => variant.id);
  if (new Set(variantIds).size !== variantIds.length) {
    push('variants', 'duplicate');
  }
  const inputNames = manifest.inputs.map((input) => input.name);
  if (new Set(inputNames).size !== inputNames.length) {
    push('inputs', 'duplicate');
  }
  // 同一块内声明文件的大小写碰撞：同一路径不同大小写出现且声明互相冲突即拒绝
  //（完全相同的重复声明允许——多变体共享同一文件）。
  const declaredByLowerKey = new Map<string, DeclaredFile>();
  for (const variant of manifest.variants) {
    for (const declared of Object.values(variant.files)) {
      if (declared === undefined) {
        continue;
      }
      const key = declared.path.toLowerCase();
      const previous = declaredByLowerKey.get(key);
      if (
        previous !== undefined &&
        (previous.path !== declared.path ||
          previous.bytes !== declared.bytes ||
          previous.sha256 !== declared.sha256)
      ) {
        push('files', 'case-collision');
      } else if (previous === undefined) {
        declaredByLowerKey.set(key, declared);
      }
    }
  }
  // 块级与变体级 preview 缩略图路径大小写碰撞校验：同路径完全一致允许复用，大小写冲突拒绝。
  const previewByLowerKey = new Map<string, string>();
  let hasPreviewCaseCollision = false;
  for (const preview of [
    manifest.preview,
    ...manifest.variants.map((variant) => variant.preview),
  ]) {
    for (const previewPath of collectPreviewPaths(preview)) {
      const key = previewPath.toLowerCase();
      const fileConflict = declaredByLowerKey.get(key);
      if (fileConflict !== undefined && fileConflict.path !== previewPath) {
        hasPreviewCaseCollision = true;
        break;
      }
      const previous = previewByLowerKey.get(key);
      if (previous !== undefined && previous !== previewPath) {
        hasPreviewCaseCollision = true;
        break;
      }
      if (previous === undefined) {
        previewByLowerKey.set(key, previewPath);
      }
    }
    if (hasPreviewCaseCollision) {
      break;
    }
  }
  if (hasPreviewCaseCollision) {
    push('preview', 'case-collision');
  }
  for (const variant of manifest.variants) {
    const requirements = variant.contentRequirements ?? {};
    for (const key of Object.keys(requirements)) {
      if (!inputNames.includes(key)) {
        push('contentRequirements', 'unknown-input');
      }
    }
    if (variant.paramsSchema !== undefined && hasDefaultMismatch(variant.paramsSchema)) {
      push('paramsSchema', 'default-mismatch');
    }
    if (
      variant.runtimeAssets !== undefined &&
      new Set(variant.runtimeAssets).size !== variant.runtimeAssets.length
    ) {
      push('runtimeAssets', 'duplicate');
    }
  }
  return problems;
}
