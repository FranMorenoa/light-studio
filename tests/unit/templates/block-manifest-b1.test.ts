import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createNodeResourceSource } from '../../../packages/skill-cli/src/block-source.js';
import {
  BlockManifestSchema,
  blockResourceView,
  computeManifestDigest,
  loadBlock,
  loadProjectBlock,
  projectBlockResourceView,
} from '../../../packages/templates/src/index.js';
import { validateBlockManifestStructure } from '../../../packages/templates/src/block-manifest.js';
import { buildBlock, firstVariant, setupFamily } from './block-helpers.js';

const sha256Hex = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const tempDirs: string[] = [];
afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe('B1-1 manifest extensions: runtimeAssets & preview dual-tone thumbnails', () => {
  it('accepts valid runtimeAssets and forwards them through blockResourceView', async () => {
    const built = buildBlock({ id: 'hero-3d-stage' });
    firstVariant(built.manifest).runtimeAssets = ['three'];
    const handle = await setupFamily({
      blocks: [{ build: built }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    try {
      const loaded = await loadBlock(handle.source, {
        blockId: 'hero-3d-stage',
        version: '1.0.0',
      });
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.value.variant.runtimeAssets).toEqual(['three']);

      const view = blockResourceView(loaded.value, {
        adapterVersion: 'native',
        admission: 'production-approved',
      });
      expect(view.runtimeAssets).toEqual(['three']);
    } finally {
      await handle.cleanup();
    }
  });

  it('omits runtimeAssets from blockResourceView when not declared', async () => {
    const built = buildBlock({ id: 'plain-grid' });
    const handle = await setupFamily({ blocks: [{ build: built }] });
    try {
      const loaded = await loadBlock(handle.source, {
        blockId: 'plain-grid',
        version: '1.0.0',
      });
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      const view = blockResourceView(loaded.value, {
        adapterVersion: 'native',
        admission: 'production-approved',
      });
      expect(view.runtimeAssets).toBeUndefined();
    } finally {
      await handle.cleanup();
    }
  });

  it('rejects duplicate or unknown runtimeAssets in schema and structural validation', () => {
    const built = buildBlock({ id: 'dup-runtime' });
    const dupManifest = structuredClone(built.manifest);
    firstVariant(dupManifest).runtimeAssets = ['three', 'three'];
    expect(BlockManifestSchema.safeParse(dupManifest).success).toBe(false);
    const structural = validateBlockManifestStructure(dupManifest);
    expect(structural[0]).toMatchObject({
      code: 'block.invalid_manifest',
      params: { field: 'runtimeAssets', reason: 'duplicate' },
    });

    const unknownManifest = structuredClone(built.manifest);
    (firstVariant(unknownManifest) as Record<string, unknown>)['runtimeAssets'] = ['babylon'];
    expect(BlockManifestSchema.safeParse(unknownManifest).success).toBe(false);
  });

  it('supports thumbnailDark and thumbnailLight alongside backward-compatible thumbnail', () => {
    const legacy = buildBlock({ id: 'legacy-preview' }).manifest;
    legacy.preview = { thumbnail: 'thumb.webp', sourceViewport: 'desktop-1280' };
    legacy.digest = computeManifestDigest(legacy);
    expect(BlockManifestSchema.safeParse(legacy).success).toBe(true);

    const dualTone = buildBlock({ id: 'dual-preview' }).manifest;
    dualTone.preview = {
      thumbnail: 'thumb-dark.webp',
      thumbnailDark: 'thumb-dark.webp',
      thumbnailLight: 'thumb-light.webp',
      sourceViewport: 'desktop-1280',
    };
    dualTone.digest = computeManifestDigest(dualTone);
    const parsedDual = BlockManifestSchema.safeParse(dualTone);
    expect(parsedDual.success).toBe(true);
    if (parsedDual.success) {
      expect(parsedDual.data.preview?.thumbnailDark).toBe('thumb-dark.webp');
      expect(parsedDual.data.preview?.thumbnailLight).toBe('thumb-light.webp');
    }

    const onlyDual = buildBlock({ id: 'only-dual' }).manifest;
    onlyDual.preview = {
      thumbnailDark: 'thumb-dark.webp',
      thumbnailLight: 'thumb-light.webp',
    };
    onlyDual.digest = computeManifestDigest(onlyDual);
    expect(BlockManifestSchema.safeParse(onlyDual).success).toBe(true);

    const invalidEmpty = buildBlock({ id: 'empty-thumb' }).manifest;
    invalidEmpty.preview = { thumbnailDark: '' };
    invalidEmpty.digest = computeManifestDigest(invalidEmpty);
    expect(BlockManifestSchema.safeParse(invalidEmpty).success).toBe(false);
  });

  it('forwards runtimeAssets and supports dual-tone preview fields in project custom blocks', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'psb-b1-project-block-'));
    tempDirs.push(dir);
    const blockDir = join(dir, 'custom-3d-frame', '1.0.0');
    await mkdir(blockDir, { recursive: true });
    const html = '<div class="stage"><p>{{text.title}}</p></div>';
    const css = '.stage { padding: 16px; }';
    await writeFile(join(blockDir, 'index.html'), html, 'utf8');
    await writeFile(join(blockDir, 'style.css'), css, 'utf8');
    await writeFile(
      join(blockDir, 'block.json'),
      JSON.stringify({
        manifestVersion: 1,
        renderContractVersion: 4,
        id: 'custom-3d-frame',
        version: '1.0.0',
        name: { 'zh-CN': '自定义三维画框' },
        preview: {
          thumbnail: 'thumb-dark.webp',
          thumbnailDark: 'thumb-dark.webp',
          thumbnailLight: 'thumb-light.webp',
          sourceViewport: 'desktop-1280',
        },
        pageKinds: ['home', 'gallery'],
        inputs: [
          {
            name: 'title',
            type: 'text',
            required: false,
            role: 'content',
            localizable: true,
          },
        ],
        variants: [
          {
            id: 'default',
            name: { 'zh-CN': '默认' },
            files: {
              html: { path: 'index.html', bytes: Buffer.byteLength(html), sha256: sha256Hex(html) },
              css: { path: 'style.css', bytes: Buffer.byteLength(css), sha256: sha256Hex(css) },
            },
            runtimeAssets: ['three'],
          },
        ],
      }),
      'utf8',
    );

    const loaded = await loadProjectBlock(
      createNodeResourceSource(dir),
      { blockId: 'custom-3d-frame', version: '1.0.0', variantId: 'default' },
      { officialBlockIds: new Set() },
    );
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value.bundle.manifest.preview?.thumbnailDark).toBe('thumb-dark.webp');
    expect(loaded.value.bundle.manifest.preview?.thumbnailLight).toBe('thumb-light.webp');
    expect(loaded.value.bundle.variant.runtimeAssets).toEqual(['three']);

    const view = projectBlockResourceView(loaded.value);
    expect(view.runtimeAssets).toEqual(['three']);
  });
});
