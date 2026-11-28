import { describe, expect, it } from 'vitest';
import type { PageComposition } from '../../../packages/core-schema/src/index.js';
import {
  computeManifestDigest,
  createBlockRegistry,
  listBlocks,
  loadBlock,
  loadProductionFamilyCatalog,
  planFamilySnapshotInstall,
} from '../../../packages/templates/src/index.js';
import {
  FAMILY_ID,
  addBlockVariant,
  buildBlock,
  setupFamily,
  type MutableBlockManifest,
} from './block-helpers.js';

const COMPOSITION_VALID = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const COMPOSITION_INVALID_PARAMS = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
const COMPOSITION_INVALID_VARIANT = '01ARZ3NDEKTSV4RRFFQ69G5FAX';

function columnsSchema(
  defaultValue: number,
): MutableBlockManifest['variants'][number]['paramsSchema'] {
  return {
    type: 'object',
    properties: { columns: { type: 'number', minimum: 1, maximum: 6, default: defaultValue } },
    additionalProperties: false,
  };
}

function composition(id: string, columns: number, variantId = 'compact'): PageComposition {
  return {
    schemaVersion: 1,
    id,
    version: '1.0.0',
    styleFamilyId: FAMILY_ID,
    name: { 'zh-CN': '多变体组合', 'en-US': 'Multi-variant recipe' },
    preview: 'preview.svg',
    pageKinds: ['home'],
    entries: [
      {
        key: 'gallery',
        blockId: 'multi-block',
        blockVersion: '1.0.0',
        variantId,
        params: { columns },
        bindingSlots: {},
      },
    ],
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };
}

describe('multi-variant resource enumeration', () => {
  it.each([true, false])(
    'discovers single and multiple variants with memory=%s while instances keep explicit variant selection',
    async (memory) => {
      const single = buildBlock({ id: 'single-block' });
      const multiple = buildBlock({ id: 'multi-block' });
      addBlockVariant(multiple, { id: 'compact', paramsSchema: columnsSchema(2) });
      const handle = await setupFamily({
        memory,
        blocks: [{ build: single }, { build: multiple }],
      });
      try {
        const registry = await createBlockRegistry(handle.source);
        expect(registry.ok).toBe(true);
        if (!registry.ok) return;
        expect(registry.value.listBlocks().map((entry) => entry.blockId)).toEqual([
          'multi-block',
          'single-block',
        ]);
        const standalone = await listBlocks(handle.source);
        expect(standalone).toMatchObject({ ok: true, value: registry.value.listBlocks() });

        const defaultSingle = await loadBlock(handle.source, {
          blockId: 'single-block',
          version: '1.0.0',
        });
        expect(defaultSingle.ok && defaultSingle.value.variant.id).toBe('default');
        const selected = await registry.value.loadBlock({
          blockId: 'multi-block',
          version: '1.0.0',
          variantId: 'compact',
        });
        expect(selected.ok && selected.value.variant.id).toBe('compact');
        expect(selected.ok && selected.value.css).toContain('display: grid');
        expect(selected.ok && selected.value.variant.paramsSchema).toEqual(columnsSchema(2));

        const ambiguous = await loadBlock(handle.source, {
          blockId: 'multi-block',
          version: '1.0.0',
        });
        expect(ambiguous.ok).toBe(false);
        if (!ambiguous.ok)
          expect(ambiguous.diagnostics[0]?.params).toMatchObject({ reason: 'variant-ambiguous' });
        const missing = await loadBlock(handle.source, {
          blockId: 'multi-block',
          version: '1.0.0',
          variantId: 'unknown',
        });
        expect(missing.ok).toBe(false);
        if (!missing.ok)
          expect(missing.diagnostics[0]?.params).toMatchObject({ reason: 'variant-missing' });
      } finally {
        await handle.cleanup();
      }
    },
  );

  it('excludes a registered multivariant block when one variant file digest is invalid', async () => {
    const valid = buildBlock({ id: 'single-block' });
    const broken = buildBlock({ id: 'multi-block' });
    addBlockVariant(broken, { id: 'compact', paramsSchema: columnsSchema(2) });
    const handle = await setupFamily({
      memory: true,
      blocks: [
        { build: valid },
        {
          build: broken,
          mutate: (manifest) => {
            const variant = manifest.variants.find((entry) => entry.id === 'compact');
            if (variant === undefined) throw new Error('missing compact fixture variant');
            variant.files.css.sha256 = '0'.repeat(64);
          },
        },
      ],
    });
    try {
      const registry = await createBlockRegistry(handle.source);
      expect(registry.ok).toBe(true);
      if (!registry.ok) return;
      expect(registry.value.listBlocks().map((entry) => entry.blockId)).toEqual(['single-block']);
      expect(
        registry.value.diagnostics.some(
          (diagnostic) =>
            diagnostic.code === 'block.resource_invalid' &&
            diagnostic.params['blockId'] === 'multi-block' &&
            diagnostic.params['reason'] === 'sha256',
        ),
      ).toBe(true);
    } finally {
      await handle.cleanup();
    }
  });

  it('does not fall back to the default variant when a sibling parameter schema is invalid', async () => {
    const block = buildBlock({ id: 'multi-block' });
    addBlockVariant(block, {
      id: 'compact',
      paramsSchema: {
        type: 'object',
        properties: { columns: { type: 'integer', minimum: 2, default: 1 } },
        additionalProperties: false,
      },
    });
    const handle = await setupFamily({
      memory: true,
      blocks: [{ build: block }],
    });
    try {
      const result = await loadBlock(handle.source, {
        blockId: 'multi-block',
        version: '1.0.0',
        variantId: 'default',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.diagnostics[0]).toMatchObject({
          code: 'block.invalid_manifest',
          params: { field: 'paramsSchema', reason: 'default-mismatch' },
        });
      }
    } finally {
      await handle.cleanup();
    }
  });

  it('projects approved multivariant catalog entries and only compositions with valid variant params', async () => {
    const multi = buildBlock({ id: 'multi-block' });
    addBlockVariant(multi, { id: 'compact', paramsSchema: columnsSchema(2) });
    const validRecipe = composition(COMPOSITION_VALID, 2);
    const invalidRecipe = composition(COMPOSITION_INVALID_PARAMS, 0);
    const unknownVariantRecipe = composition(COMPOSITION_INVALID_VARIANT, 2, 'missing-variant');
    const recipes = [validRecipe, invalidRecipe, unknownVariantRecipe];
    const handle = await setupFamily({
      memory: true,
      blocks: [{ build: multi }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
        for (const recipe of recipes) {
          manifest.compositions.push({
            id: recipe.id,
            version: recipe.version,
            digest: computeManifestDigest(recipe),
          });
        }
      },
      extraFiles: Object.fromEntries(
        recipes.map((recipe) => ['compositions/' + recipe.id + '.json', JSON.stringify(recipe)]),
      ),
    });
    try {
      const catalog = await loadProductionFamilyCatalog(handle.source);
      expect(catalog.ok).toBe(true);
      if (!catalog.ok || catalog.value === null) return;
      expect(catalog.value.blocks.map((entry) => entry.blockId)).toEqual(['multi-block']);
      expect(catalog.value.blocks[0]?.manifest.variants.map((variant) => variant.id)).toEqual([
        'default',
        'compact',
      ]);
      expect(catalog.value.compositions.map((entry) => entry.compositionId)).toEqual([
        COMPOSITION_VALID,
      ]);
      expect(catalog.value.compositions[0]?.recipe.entries[0]?.variantId).toBe('compact');
    } finally {
      await handle.cleanup();
    }
  });

  it('keeps quarantined families out of the production projection', async () => {
    const multi = buildBlock({ id: 'multi-block' });
    addBlockVariant(multi, { id: 'compact', paramsSchema: columnsSchema(2) });
    const handle = await setupFamily({ memory: true, blocks: [{ build: multi }] });
    try {
      expect(await loadProductionFamilyCatalog(handle.source)).toMatchObject({
        ok: true,
        value: null,
      });
    } finally {
      await handle.cleanup();
    }
  });

  it.each(['valid', 'resource', 'schema'])(
    'hides quarantined blocks with %s variants inside an approved family',
    async (state) => {
      const approved = buildBlock({ id: 'approved-block' });
      const quarantined = buildBlock({ id: 'quarantined-block' });
      addBlockVariant(quarantined, { id: 'compact', paramsSchema: columnsSchema(2) });
      const handle = await setupFamily({
        memory: true,
        blocks: [
          { build: approved },
          {
            build: quarantined,
            mutate: (manifest) => {
              manifest.provenance.status = 'quarantined';
              if (state === 'resource') manifest.variants[1]!.files.css.sha256 = '0'.repeat(64);
              if (state === 'schema')
                manifest.variants[1]!.paramsSchema = {
                  type: 'integer',
                  minimum: 2,
                  default: 1,
                };
            },
          },
        ],
        family: (manifest) => {
          manifest.provenance.status = 'approved';
        },
      });
      try {
        const result = await loadProductionFamilyCatalog(handle.source);
        expect(result.ok).toBe(true);
        if (!result.ok || result.value === null) return;
        expect(result.value.blocks.map((entry) => entry.blockId)).toEqual(['approved-block']);
        expect(JSON.stringify(result)).not.toContain('quarantined-block');
      } finally {
        await handle.cleanup();
      }
    },
  );

  it('rejects conflicting shared file declarations across variants in every resource enumeration', async () => {
    const block = buildBlock({ id: 'multi-block' });
    addBlockVariant(block, { id: 'compact' });
    const handle = await setupFamily({
      memory: true,
      blocks: [
        {
          build: block,
          mutate: (manifest) => {
            manifest.variants[1]!.files.html = {
              ...manifest.variants[1]!.files.html,
              sha256: '0'.repeat(64),
            };
          },
        },
      ],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    try {
      const registry = await createBlockRegistry(handle.source);
      expect(registry.ok).toBe(true);
      if (!registry.ok) return;
      expect(registry.value.listBlocks()).toEqual([]);
      expect(registry.value.diagnostics[0]).toMatchObject({
        code: 'block.invalid_manifest',
        params: { field: 'files', reason: 'case-collision' },
      });
      const catalog = await loadProductionFamilyCatalog(handle.source);
      const snapshot = await planFamilySnapshotInstall(handle.source, {
        familyId: FAMILY_ID,
        version: '1.0.0',
        targetPrefix: 'installed/demo-family/1.0.0',
      });
      expect(catalog).toMatchObject({ ok: false, diagnostics: registry.value.diagnostics });
      expect(snapshot).toMatchObject({ ok: false, diagnostics: registry.value.diagnostics });
    } finally {
      await handle.cleanup();
    }
  });

  it('returns a registered approved block resource diagnostic instead of swallowing it', async () => {
    const block = buildBlock({ id: 'multi-block' });
    addBlockVariant(block, { id: 'compact', paramsSchema: columnsSchema(2) });
    const handle = await setupFamily({
      memory: true,
      blocks: [
        {
          build: block,
          mutate: (manifest) => {
            const variant = manifest.variants.find((entry) => entry.id === 'compact');
            if (variant === undefined) throw new Error('missing compact fixture variant');
            variant.files.css.sha256 = '0'.repeat(64);
          },
        },
      ],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    try {
      const result = await loadProductionFamilyCatalog(handle.source);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { blockId: 'multi-block', resource: 'variants/compact.css', reason: 'sha256' },
        });
      }
    } finally {
      await handle.cleanup();
    }
  });

  it('plans every variant file once and rejects a missing variant resource', async () => {
    const multi = buildBlock({ id: 'multi-block' });
    addBlockVariant(multi, { id: 'compact', paramsSchema: columnsSchema(2) });
    const handle = await setupFamily({ memory: true, blocks: [{ build: multi }] });
    try {
      const plan = await planFamilySnapshotInstall(handle.source, {
        familyId: FAMILY_ID,
        version: '1.0.0',
        targetPrefix: 'installed/demo-family/1.0.0',
      });
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      const sharedHtml = 'installed/demo-family/1.0.0/blocks/multi-block/1.0.0/index.html';
      const compactCss =
        'installed/demo-family/1.0.0/blocks/multi-block/1.0.0/variants/compact.css';
      expect(plan.value.files.filter((file) => file.path === sharedHtml)).toHaveLength(1);
      expect(plan.value.files.map((file) => file.path)).toContain(compactCss);
      expect(plan.value.files.map((file) => file.path)).toContain(
        'installed/demo-family/1.0.0/blocks/multi-block/1.0.0/style.css',
      );
      expect(plan.value.files.find((file) => file.path === compactCss)).toMatchObject({
        bytes: new TextEncoder().encode(multi.files['variants/compact.css']).byteLength,
      });

      delete multi.files['variants/compact.css'];
      const missing = await setupFamily({ memory: true, blocks: [{ build: multi }] });
      try {
        const failed = await planFamilySnapshotInstall(missing.source, {
          familyId: FAMILY_ID,
          version: '1.0.0',
          targetPrefix: 'installed/demo-family/1.0.0',
        });
        expect(failed.ok).toBe(false);
        if (!failed.ok) expect(failed.diagnostics[0]?.params).toMatchObject({ reason: 'missing' });
      } finally {
        await missing.cleanup();
      }
    } finally {
      await handle.cleanup();
    }
  });
});

describe('production family scoped block loading (ADR-0087 / D-243)', () => {
  it('ignores broken unreferenced blocks, fails referenced ones, and leaves the global catalog intact', async () => {
    const used = buildBlock({ id: 'used-block' });
    const unused = buildBlock({ id: 'unused-block' });
    const handle = await setupFamily({
      memory: true,
      blocks: [{ build: used }, { build: unused }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
      extraFiles: { 'blocks/unused-block/1.0.0/block.json': '{ broken json' },
    });
    try {
      const scoped = await loadProductionFamilyCatalog(handle.source, [
        { blockId: 'used-block', version: '1.0.0', variantId: 'default' },
        { blockId: 'used-block', version: '1.0.0', variantId: 'default' },
      ]);
      expect(scoped.ok).toBe(true);
      if (!scoped.ok || scoped.value === null) return;
      expect(scoped.value.blocks.map((entry) => entry.blockId)).toEqual(['used-block']);
      expect(scoped.value.compositions).toEqual([]);

      const referencedBroken = await loadProductionFamilyCatalog(handle.source, [
        { blockId: 'unused-block', version: '1.0.0', variantId: 'default' },
      ]);
      expect(referencedBroken.ok).toBe(false);
      if (!referencedBroken.ok) {
        expect(JSON.stringify(referencedBroken.diagnostics)).toContain('block-json-parse');
      }

      const absent = await loadProductionFamilyCatalog(handle.source, [
        { blockId: 'absent-block', version: '1.0.0', variantId: 'default' },
      ]);
      expect(absent).toMatchObject({ ok: true, value: { blocks: [] } });

      const global = await loadProductionFamilyCatalog(handle.source);
      expect(global.ok).toBe(false);
      if (!global.ok) {
        expect(JSON.stringify(global.diagnostics)).toContain('block-json-parse');
      }
    } finally {
      await handle.cleanup();
    }
  });
});
