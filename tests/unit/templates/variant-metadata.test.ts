import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { PageComposition } from '../../../packages/core-schema/src/index.js';
import { createProjectBlocksReader } from '../../../packages/project-io/src/index.js';
import {
  BlockManifestSchema,
  computeManifestDigest,
  loadBlock,
  loadProductionFamilyCatalog,
  loadProjectBlock,
  loadProjectBlocksCatalog,
} from '../../../packages/templates/src/index.js';
import { validateBlockManifestStructure } from '../../../packages/templates/src/block-manifest.js';
import {
  FAMILY_ID,
  addBlockVariant,
  buildBlock,
  declaredFile,
  firstVariant,
  setupFamily,
} from './block-helpers.js';

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

describe('variant metadata & preview schema + safety validation', () => {
  it('accepts optional localized variant.description and variant.preview while keeping single-variant blocks backward compatible', async () => {
    const single = buildBlock({ id: 'single-legacy' });
    const multi = buildBlock({ id: 'multi-rich' });
    addBlockVariant(multi, {
      id: 'split-masthead',
      paramsSchema: {
        type: 'object',
        properties: { columns: { type: 'integer', minimum: 1, maximum: 4, default: 2 } },
        additionalProperties: false,
      },
    });
    multi.manifest.variants[0]!.description = {
      'zh-CN': '默认单栏开场。',
      'zh-TW': '預設單欄開場。',
      en: 'Default single-column opening.',
      ja: '標準の1カラム導入。',
    };
    multi.manifest.variants[1]!.description = {
      'zh-CN': '左右双栏导览开场。',
      'zh-TW': '左右雙欄導覽開場。',
      en: 'Split masthead and index deck.',
      ja: '左右分割マストヘッド。',
    };
    multi.manifest.variants[1]!.preview = {
      thumbnailDark: 'variants/split-masthead/thumb-dark.webp',
      thumbnailLight: 'variants/split-masthead/thumb-light.webp',
      sourceViewport: 'desktop-1280',
    };

    const handle = await setupFamily({
      blocks: [{ build: single }, { build: multi }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    try {
      const loadedSingle = await loadBlock(handle.source, {
        blockId: 'single-legacy',
        version: '1.0.0',
      });
      expect(loadedSingle.ok).toBe(true);
      if (loadedSingle.ok) {
        expect(loadedSingle.value.variant.description).toBeUndefined();
      }

      const loadedSplit = await loadBlock(handle.source, {
        blockId: 'multi-rich',
        version: '1.0.0',
        variantId: 'split-masthead',
      });
      expect(loadedSplit.ok).toBe(true);
      if (!loadedSplit.ok) return;
      expect(loadedSplit.value.variant.description?.en).toBe('Split masthead and index deck.');
      expect(loadedSplit.value.variant.preview).toEqual({
        thumbnailDark: 'variants/split-masthead/thumb-dark.webp',
        thumbnailLight: 'variants/split-masthead/thumb-light.webp',
        sourceViewport: 'desktop-1280',
      });
    } finally {
      await handle.cleanup();
    }
  });

  it('rejects empty or invalid-locale variant.description and unknown variant.preview keys', () => {
    const emptyDesc = buildBlock({ id: 'bad-desc' }).manifest;
    firstVariant(emptyDesc).description = {};
    expect(BlockManifestSchema.safeParse(emptyDesc).success).toBe(false);

    const badLocaleDesc = buildBlock({ id: 'bad-locale' }).manifest;
    (firstVariant(badLocaleDesc) as Record<string, unknown>)['description'] = {
      not_a_locale: 'oops',
    };
    expect(BlockManifestSchema.safeParse(badLocaleDesc).success).toBe(false);

    const extraPreviewKey = buildBlock({ id: 'bad-preview-key' }).manifest;
    (firstVariant(extraPreviewKey) as Record<string, unknown>)['preview'] = {
      thumbnailDark: 'thumb-dark.webp',
      unexpected: true,
    };
    expect(BlockManifestSchema.safeParse(extraPreviewKey).success).toBe(false);
  });

  it.each([
    '../outside.webp',
    '/etc/passwd.webp',
    'C:/evil.webp',
    'variants\\split\\thumb.webp',
    './thumb.webp',
    'con.webp',
  ])(
    'rejects unsafe relative path %s in variant.preview with block.resource_invalid / invalid-path',
    async (badPath) => {
      const block = buildBlock({ id: 'bad-variant-path' });
      addBlockVariant(block, { id: 'split' });
      block.manifest.variants[1]!.preview = { thumbnailDark: badPath };

      const handle = await setupFamily({
        memory: true,
        blocks: [{ build: block }],
      });
      try {
        const res = await loadBlock(handle.source, {
          blockId: 'bad-variant-path',
          version: '1.0.0',
          variantId: 'default',
        });
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.diagnostics[0]).toMatchObject({
            code: 'block.resource_invalid',
            params: { resource: badPath, reason: 'invalid-path' },
          });
        }
      } finally {
        await handle.cleanup();
      }
    },
  );

  it('rejects escaping symlink in variant.preview on disk', async () => {
    const block = buildBlock({ id: 'symlink-preview' });
    addBlockVariant(block, { id: 'split' });
    block.manifest.variants[1]!.preview = { thumbnailDark: 'variants/split/thumb-dark.webp' };

    const handle = await setupFamily({ blocks: [{ build: block }] });
    const outside = join(dirname(handle.root), 'outside-thumb.webp');
    await writeFile(outside, 'outside-bytes');
    try {
      const targetDir = join(
        handle.root,
        'blocks',
        'symlink-preview',
        '1.0.0',
        'variants',
        'split',
      );
      await mkdir(targetDir, { recursive: true });
      const linkPath = join(targetDir, 'thumb-dark.webp');
      try {
        await symlink(outside, linkPath, 'file');
      } catch {
        // Windows without Developer Mode may forbid creating file symlinks; skip gracefully.
        return;
      }
      const res = await loadBlock(handle.source, {
        blockId: 'symlink-preview',
        version: '1.0.0',
        variantId: 'split',
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { reason: 'escape' },
        });
      }
    } finally {
      await rm(outside, { force: true });
      await handle.cleanup();
    }
  });

  it('rejects case-collisions across manifest.preview, variant.preview, and variant.files while allowing identical shared files and preview paths', () => {
    const shared = buildBlock({ id: 'shared-ok' });
    addBlockVariant(shared, { id: 'split' });
    shared.manifest.preview = {
      thumbnail: 'thumb-dark.webp',
      thumbnailDark: 'thumb-dark.webp',
      thumbnailLight: 'thumb-light.webp',
    };
    shared.manifest.variants[0]!.preview = {
      thumbnailDark: 'thumb-dark.webp',
      thumbnailLight: 'thumb-light.webp',
    };
    shared.manifest.variants[1]!.preview = {
      thumbnailDark: 'variants/split/thumb-dark.webp',
      thumbnailLight: 'variants/split/thumb-light.webp',
    };
    // Variant 1 already shares index.html with variant 0 (same path, bytes, sha256).
    expect(validateBlockManifestStructure(shared.manifest)).toEqual([]);

    const vsManifest = structuredClone(shared.manifest);
    vsManifest.variants[1]!.preview = { thumbnailDark: 'Thumb-Dark.webp' };
    expect(
      validateBlockManifestStructure(vsManifest).some(
        (item) =>
          item.code === 'block.invalid_manifest' &&
          item.params['field'] === 'preview' &&
          item.params['reason'] === 'case-collision',
      ),
    ).toBe(true);

    const vsSibling = structuredClone(shared.manifest);
    vsSibling.variants[0]!.preview = { thumbnailDark: 'variants/split/Thumb-Dark.webp' };
    expect(
      validateBlockManifestStructure(vsSibling).some(
        (item) =>
          item.code === 'block.invalid_manifest' &&
          item.params['field'] === 'preview' &&
          item.params['reason'] === 'case-collision',
      ),
    ).toBe(true);

    const vsFiles = structuredClone(shared.manifest);
    vsFiles.variants[1]!.preview = { thumbnail: 'INDEX.HTML' };
    expect(
      validateBlockManifestStructure(vsFiles).some(
        (item) =>
          item.code === 'block.invalid_manifest' &&
          item.params['field'] === 'preview' &&
          item.params['reason'] === 'case-collision',
      ),
    ).toBe(true);
  });

  it('forwards variant.description and variant.preview in project custom blocks and enforces path & case-collision safety', async () => {
    const projectRoot = await makeTempDir('psb-proj-variant-meta-');
    const blockDir = join(projectRoot, 'blocks', 'custom-gallery', '1.0.0');
    await mkdir(join(blockDir, 'variants', 'grid'), { recursive: true });
    const html = '<div class="cg"><h2>{{text.title}}</h2></div>';
    const css = '.cg { display: block; }';
    const gridCss = '.cg { display: grid; }';
    await writeFile(join(blockDir, 'index.html'), html, 'utf8');
    await writeFile(join(blockDir, 'style.css'), css, 'utf8');
    await writeFile(join(blockDir, 'variants', 'grid', 'style.css'), gridCss, 'utf8');
    await writeFile(
      join(blockDir, 'block.json'),
      JSON.stringify({
        manifestVersion: 1,
        renderContractVersion: 4,
        id: 'custom-gallery',
        version: '1.0.0',
        name: { 'zh-CN': '自定义画廊', en: 'Custom Gallery' },
        pageKinds: ['home', 'gallery'],
        inputs: [
          { name: 'title', type: 'text', required: false, role: 'content', localizable: true },
        ],
        preview: { thumbnailDark: 'thumb-dark.webp' },
        variants: [
          {
            id: 'default',
            name: { 'zh-CN': '流式', en: 'Stream' },
            description: { 'zh-CN': '纵流排列。', en: 'Vertical stream.' },
            preview: { thumbnailDark: 'thumb-dark.webp' },
            files: {
              html: { path: 'index.html' },
              css: { path: 'style.css' },
            },
          },
          {
            id: 'grid',
            name: { 'zh-CN': '网格', en: 'Grid' },
            description: { 'zh-CN': '等列网格。', en: 'Uniform grid.' },
            preview: {
              thumbnailDark: 'variants/grid/thumb-dark.webp',
              thumbnailLight: 'variants/grid/thumb-light.webp',
              sourceViewport: 'desktop-1280',
            },
            files: {
              html: { path: 'index.html' },
              css: { path: 'variants/grid/style.css' },
            },
          },
        ],
      }),
      'utf8',
    );

    const reader = createProjectBlocksReader(projectRoot);
    const loaded = await loadProjectBlock(
      reader,
      { blockId: 'custom-gallery', version: '1.0.0', variantId: 'grid' },
      { officialBlockIds: new Set() },
    );
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value.bundle.variant.description).toEqual({
      'zh-CN': '等列网格。',
      en: 'Uniform grid.',
    });
    expect(loaded.value.bundle.variant.preview).toEqual({
      thumbnailDark: 'variants/grid/thumb-dark.webp',
      thumbnailLight: 'variants/grid/thumb-light.webp',
      sourceViewport: 'desktop-1280',
    });

    const catalog = await loadProjectBlocksCatalog(reader, { officialBlockIds: new Set() });
    expect(catalog.diagnostics).toEqual([]);
    expect(catalog.blocks).toHaveLength(1);
    expect(catalog.blocks[0]?.manifest.variants[1]?.description).toEqual({
      'zh-CN': '等列网格。',
      en: 'Uniform grid.',
    });
    expect(catalog.blocks[0]?.manifest.variants[1]?.preview?.thumbnailDark).toBe(
      'variants/grid/thumb-dark.webp',
    );

    // Unsafe path in project variant.preview is rejected
    const badRoot = await makeTempDir('psb-proj-variant-bad-');
    const badDir = join(badRoot, 'blocks', 'bad-custom', '1.0.0');
    await mkdir(badDir, { recursive: true });
    await writeFile(join(badDir, 'index.html'), html, 'utf8');
    await writeFile(join(badDir, 'style.css'), css, 'utf8');
    await writeFile(
      join(badDir, 'block.json'),
      JSON.stringify({
        manifestVersion: 1,
        renderContractVersion: 4,
        id: 'bad-custom',
        version: '1.0.0',
        name: { 'zh-CN': '坏块' },
        pageKinds: ['home'],
        variants: [
          {
            id: 'default',
            name: { 'zh-CN': '默认' },
            preview: { thumbnailDark: '../escape.webp' },
            files: { html: { path: 'index.html' }, css: { path: 'style.css' } },
          },
        ],
      }),
      'utf8',
    );
    const badRes = await loadProjectBlock(
      createProjectBlocksReader(badRoot),
      { blockId: 'bad-custom', version: '1.0.0', variantId: 'default' },
      { officialBlockIds: new Set() },
    );
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.diagnostics[0]).toMatchObject({
        code: 'block.resource_invalid',
        params: { resource: '../escape.webp', reason: 'invalid-path' },
      });
    }
  });

  it('dedupes loadProductionFamilyCatalog blocks[] by blockId@version when multiple variants are referenced while validating every variantId and composition params', async () => {
    const multi = buildBlock({ id: 'hero-aperture' });
    multi.manifest.variants[0]!.paramsSchema = {
      type: 'object',
      properties: { columns: { type: 'integer', minimum: 1, maximum: 4, default: 1 } },
      additionalProperties: false,
    };
    addBlockVariant(multi, {
      id: 'split-masthead',
      paramsSchema: {
        type: 'object',
        properties: { railSide: { type: 'enum', values: ['left', 'right'], default: 'left' } },
        additionalProperties: false,
      },
    });
    const html = '<section class="multi"><h2>{{text.title}}</h2></section>';
    multi.files['variants/split-masthead.html'] = html;
    multi.manifest.variants[1]!.files.html = declaredFile('variants/split-masthead.html', html);

    const validComp: PageComposition = {
      schemaVersion: 1,
      id: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
      version: '1.0.0',
      styleFamilyId: FAMILY_ID,
      name: { 'zh-CN': '双变体组合', en: 'Dual Variant Composition' },
      preview: 'preview.svg',
      pageKinds: ['home'],
      entries: [
        {
          key: 'first',
          blockId: 'hero-aperture',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: { columns: 2 },
          bindingSlots: {},
        },
        {
          key: 'second',
          blockId: 'hero-aperture',
          blockVersion: '1.0.0',
          variantId: 'split-masthead',
          params: { railSide: 'right' },
          bindingSlots: {},
        },
      ],
      chrome: { navigation: 'neutral', footer: 'neutral' },
    };

    const badParamsComp: PageComposition = {
      ...validComp,
      id: '01ARZ3NDEKTSV4RRFFQ69G5FAW',
      entries: [
        {
          key: 'bad',
          blockId: 'hero-aperture',
          blockVersion: '1.0.0',
          variantId: 'split-masthead',
          params: { railSide: 'center' },
          bindingSlots: {},
        },
      ],
    };

    const handle = await setupFamily({
      memory: true,
      blocks: [{ build: multi }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
        for (const recipe of [validComp, badParamsComp]) {
          manifest.compositions.push({
            id: recipe.id,
            version: recipe.version,
            digest: computeManifestDigest(recipe),
          });
        }
      },
      extraFiles: {
        [`compositions/${validComp.id}.json`]: JSON.stringify(validComp),
        [`compositions/${badParamsComp.id}.json`]: JSON.stringify(badParamsComp),
      },
    });
    try {
      const scoped = await loadProductionFamilyCatalog(handle.source, [
        { blockId: 'hero-aperture', version: '1.0.0', variantId: 'default' },
        { blockId: 'hero-aperture', version: '1.0.0', variantId: 'split-masthead' },
      ]);
      expect(scoped.ok).toBe(true);
      if (!scoped.ok || scoped.value === null) return;
      expect(scoped.value.blocks).toHaveLength(1);
      expect(scoped.value.blocks[0]?.blockId).toBe('hero-aperture');
      expect(scoped.value.blocks[0]?.manifest.variants.map((v) => v.id)).toEqual([
        'default',
        'split-masthead',
      ]);

      const invalidRef = await loadProductionFamilyCatalog(handle.source, [
        { blockId: 'hero-aperture', version: '1.0.0', variantId: 'default' },
        { blockId: 'hero-aperture', version: '1.0.0', variantId: 'unknown-variant' },
      ]);
      expect(invalidRef.ok).toBe(false);
      if (!invalidRef.ok) {
        expect(invalidRef.diagnostics[0]?.params).toMatchObject({ reason: 'variant-missing' });
      }

      const full = await loadProductionFamilyCatalog(handle.source);
      expect(full.ok).toBe(true);
      if (!full.ok || full.value === null) return;
      expect(full.value.blocks).toHaveLength(1);
      expect(full.value.compositions.map((entry) => entry.compositionId)).toEqual([validComp.id]);
    } finally {
      await handle.cleanup();
    }
  });
});
