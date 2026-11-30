import type {
  Binding,
  BlockInstance,
  StyleFamilyReference,
  DesignBlockInstance,
  PageComposition,
  PageLayout,
  Params,
  ProjectBlockInstance,
} from '@psb/core-schema';
import type { ProductionBlockListing } from '@psb/skill-cli';
import { ParamsSchema } from '@psb/core-schema';

export type ParamsNodeView = NonNullable<
  ProductionBlockListing['manifest']['variants'][number]['paramsSchema']
>;
export type BlockInputView = ProductionBlockListing['manifest']['inputs'][number];
export type BlockVariantView = Pick<
  ProductionBlockListing['manifest']['variants'][number],
  'id' | 'name' | 'paramsSchema'
>;

export interface BlockManifestView {
  readonly origin?: 'official' | 'project';
  readonly family?: StyleFamilyReference;
  readonly defaultForSite?: boolean;
  readonly blockId: string;
  readonly version: string;
  readonly digest: string;
  readonly manifest: Pick<
    ProductionBlockListing['manifest'],
    'id' | 'version' | 'styleFamilyId' | 'pageKinds' | 'name' | 'inputs'
  > & { readonly category?: string } & { readonly variants: readonly BlockVariantView[] };
}

export interface CompositionView {
  readonly family?: StyleFamilyReference;
  readonly compositionId: string;
  readonly version: string;
  readonly digest: string;
  readonly recipe: PageComposition;
}

export function newBlockId(): string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let timestamp = Date.now();
  let prefix = '';
  for (let index = 0; index < 10; index += 1) {
    prefix = alphabet[timestamp % 32] + prefix;
    timestamp = Math.floor(timestamp / 32);
  }
  const random = crypto.getRandomValues(new Uint8Array(16));
  return prefix + Array.from(random, (value) => alphabet[value % 32]).join('');
}

export function filterBlockCatalog(
  families: readonly {
    readonly id: string;
    readonly version: string;
    readonly digest: string;
    readonly blocks: readonly BlockManifestView[];
  }[],
  family: { readonly id: string; readonly version: string; readonly digest: string } | undefined,
  pageKind: string,
  includeOtherFamilies = false,
  projectBlocks: readonly BlockManifestView[] = [],
): readonly BlockManifestView[] {
  const officialBlocks = includeOtherFamilies
    ? families.flatMap(({ id, version, digest, blocks }) =>
        blocks
          .filter((block) => block.manifest.pageKinds.some((kind) => kind === pageKind))
          .map((block) => ({
            ...block,
            origin: 'official' as const,
            family: { id, version, digest },
            defaultForSite: digest === family?.digest,
          })),
      )
    : family === undefined
      ? []
      : (families
          .find(
            (entry) =>
              entry.id === family.id &&
              entry.version === family.version &&
              entry.digest === family.digest,
          )
          ?.blocks.filter(
            (entry) =>
              entry.manifest.styleFamilyId === family.id &&
              entry.manifest.pageKinds.some((kind) => kind === pageKind),
          )
          .map((block) => ({ ...block, origin: 'official' as const })) ?? []);
  const matchingProjectBlocks = projectBlocks
    .filter((block) => block.manifest.pageKinds.some((kind) => kind === pageKind))
    .map((block) => ({ ...block, origin: 'project' as const }));
  return [...officialBlocks, ...matchingProjectBlocks];
}

export function blockCatalogKey(block: BlockManifestView): string {
  const scope = block.origin === 'project' ? 'project' : block.family?.digest;
  return [scope, block.blockId, block.version].join('/');
}

export function catalogBlockForInstance(
  catalog: readonly BlockManifestView[],
  block: BlockInstance,
): BlockManifestView | undefined {
  if (block.source === 'system') return undefined;
  if (block.source === 'project') {
    return catalog.find(
      (entry) =>
        entry.origin === 'project' &&
        entry.blockId === block.blockId &&
        entry.version === block.blockVersion,
    );
  }
  return catalog.find(
    (entry) =>
      entry.origin !== 'project' &&
      entry.blockId === block.blockId &&
      entry.version === block.blockVersion &&
      (block.family === undefined
        ? entry.family === undefined || entry.defaultForSite === true
        : entry.family?.digest === block.family.digest),
  );
}

function fallbackValue(node: ParamsNodeView): unknown {
  if (node.default !== undefined) return structuredClone(node.default);
  switch (node.type) {
    case 'boolean':
      return false;
    case 'integer':
    case 'number':
      return node.minimum ?? 0;
    case 'string':
      return '';
    case 'enum':
      return structuredClone(node.values[0] ?? null);
    case 'array':
      return [];
    case 'object': {
      const required = new Set(node.required ?? []);
      return Object.fromEntries(
        Object.entries(node.properties)
          .filter(([key]) => required.has(key))
          .map(([key, child]) => [key, fallbackValue(child)]),
      );
    }
  }
}

function defaultParams(schema: ParamsNodeView | undefined): Params {
  if (schema === undefined || schema.type !== 'object') return {};
  const value = fallbackValue(schema);
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Params)
    : {};
}

function acceptsValue(node: ParamsNodeView, value: unknown): boolean {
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
      return node.values.some((candidate) => Object.is(candidate, value));
    case 'array':
      return (
        Array.isArray(value) &&
        value.every((entry) => acceptsValue(node.items, entry)) &&
        (node.minItems === undefined || value.length >= node.minItems) &&
        (node.maxItems === undefined || value.length <= node.maxItems)
      );
    case 'object':
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
      return Object.entries(value).every(([key, entry]) => {
        const child = node.properties[key];
        return child !== undefined && acceptsValue(child, entry);
      });
  }
}

function compatibleParams(previous: Params, schema: ParamsNodeView | undefined): Params {
  const next = defaultParams(schema);
  if (schema?.type !== 'object') return next;
  for (const [key, value] of Object.entries(previous)) {
    const child = schema.properties[key];
    if (child !== undefined && acceptsValue(child, value)) {
      next[key] = structuredClone<Params[string]>(value);
    }
  }
  return next;
}

function bindingTypeMatches(input: BlockInputView, binding: Binding): boolean {
  if (input.type === 'context') return binding.type === 'current-work';
  if (input.type === 'text') return binding.type === 'text' || binding.type === 'entity-field';
  if (input.type === 'collection' || input.type === 'works')
    return binding.type === 'collection' || binding.type === 'works';
  return binding.type === input.type;
}

function compatibleBindings(
  bindings: Readonly<Record<string, Binding>>,
  inputs: readonly BlockInputView[],
): Record<string, Binding> {
  const inputByName = new Map(inputs.map((input) => [input.name, input] as const));
  return Object.fromEntries(
    Object.entries(bindings).filter(([name, binding]) => {
      const input = inputByName.get(name);
      return input !== undefined && bindingTypeMatches(input, binding);
    }),
  );
}

export type EditableBlockInstance = DesignBlockInstance | ProjectBlockInstance;

export function createBlockInstance(
  block: BlockManifestView,
  variantId: string,
  instanceId: string,
): EditableBlockInstance {
  const variant = block.manifest.variants.find((candidate) => candidate.id === variantId);
  if (variant === undefined) throw new Error(`Unknown variant: ${variantId}`);
  if (block.origin === 'project') {
    return {
      source: 'project',
      instanceId,
      blockId: block.blockId,
      blockVersion: block.version,
      variantId,
      params: defaultParams(variant.paramsSchema),
      bindings: {},
    };
  }
  return {
    source: 'design',
    instanceId,
    blockId: block.blockId,
    ...(block.family === undefined ? {} : { family: block.family }),
    blockVersion: block.version,
    variantId,
    params: defaultParams(variant.paramsSchema),
    bindings: {},
  };
}

export function appendBlock(
  layout: PageLayout,
  block: BlockManifestView,
  variantId: string,
  newId: () => string,
): PageLayout {
  return {
    ...layout,
    blocks: [...layout.blocks, createBlockInstance(block, variantId, newId())],
  };
}

export function installComposition(
  layout: PageLayout,
  composition: CompositionView,
  blocks: readonly BlockManifestView[],
  newId: () => string,
): PageLayout {
  const additions = composition.recipe.entries.map((entry) => {
    const block = blocks.find(
      (candidate) =>
        candidate.blockId === entry.blockId &&
        candidate.version === entry.blockVersion &&
        (composition.family === undefined ||
          candidate.family?.digest === composition.family.digest),
    );
    if (block === undefined) throw new Error(`Unknown block: ${entry.blockId}`);
    const variant = block.manifest.variants.find((candidate) => candidate.id === entry.variantId);
    if (variant === undefined) throw new Error(`Unknown variant: ${entry.variantId}`);
    return {
      source: 'design' as const,
      instanceId: newId(),
      blockId: entry.blockId,
      ...(block.family === undefined ? {} : { family: block.family }),
      blockVersion: entry.blockVersion,
      variantId: entry.variantId,
      params: { ...defaultParams(variant.paramsSchema), ...structuredClone(entry.params) },
      bindings: Object.fromEntries(
        block.manifest.inputs
          .filter((input) => input.type === 'context')
          .map((input) => [
            input.name,
            { type: 'current-work' as const, fields: [...(input.fields ?? ['title'])] },
          ]),
      ),
    };
  });
  return {
    ...layout,
    blocks: [...layout.blocks, ...additions],
    chrome: structuredClone(composition.recipe.chrome),
  };
}

export function moveBlock(
  blocks: PageLayout['blocks'],
  from: number,
  to: number,
): PageLayout['blocks'] {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= blocks.length ||
    to >= blocks.length ||
    from === to
  ) {
    return blocks;
  }
  const reordered = [...blocks];
  const [selected] = reordered.splice(from, 1);
  if (selected === undefined) return blocks;
  reordered.splice(to, 0, selected);
  return reordered;
}

export function replaceBlock(
  previous: EditableBlockInstance,
  block: BlockManifestView,
  variantId: string,
): EditableBlockInstance {
  const replacement = createBlockInstance(block, variantId, previous.instanceId);
  const variant = block.manifest.variants.find((candidate) => candidate.id === variantId);
  return {
    ...replacement,
    params: compatibleParams(previous.params, variant?.paramsSchema),
    bindings: compatibleBindings(previous.bindings, block.manifest.inputs),
  };
}

export function updateBlockParams(
  block: EditableBlockInstance,
  patch: Readonly<Record<string, unknown>>,
): EditableBlockInstance {
  return { ...block, params: ParamsSchema.parse({ ...block.params, ...structuredClone(patch) }) };
}

export function updateBlockBinding(
  block: EditableBlockInstance,
  inputName: string,
  binding: Binding | null,
): EditableBlockInstance {
  const bindings = { ...block.bindings };
  if (binding === null) delete bindings[inputName];
  else bindings[inputName] = structuredClone(binding);
  return { ...block, bindings };
}
