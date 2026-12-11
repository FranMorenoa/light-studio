import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createStudioServer } from '../../../../apps/studio/src/server/index.js';
import { computeManifestDigest } from '../../../../packages/templates/src/index.js';
import {
  addBlockVariant,
  buildBlock,
  declaredFile,
  setupFamily,
} from '../../templates/block-helpers.js';
import { FIXED_NOW, freshDir, stopServer } from './helpers.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const RUNTIME_VENDORS_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'runtime-vendors');
const MINIMAL_WEBP = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');

describe('Studio multi-variant block thumb & preview routing', () => {
  it('routes official multi-variant thumbnails by ?variant=, falls back to default first variant and manifest.preview, and 404s on unknown variant', async () => {
    const multi = buildBlock({ id: 'hero-multi' });
    addBlockVariant(multi, { id: 'split-masthead' });
    addBlockVariant(multi, { id: 'fallback-only' });

    const family = await setupFamily({
      family: (manifest) => {
        manifest.id = 'demo-variant-family';
        manifest.provenance = { status: 'approved', archiveBatch: 'test-batch' };
      },
      blocks: [
        {
          build: multi,
          mutate: (manifest) => {
            manifest.styleFamilyId = 'demo-variant-family';
            manifest.provenance = { status: 'approved', archiveBatch: 'test-batch' };
            manifest.preview = {
              thumbnail: 'thumb-dark.webp',
              thumbnailDark: 'thumb-dark.webp',
              thumbnailLight: 'thumb-light.webp',
              sourceViewport: 'desktop-1280',
            };
            manifest.variants[0]!.description = { 'zh-CN': '默认开场', en: 'Default Hero' };
            manifest.variants[1]!.description = { 'zh-CN': '双栏开场', en: 'Split Masthead' };
            manifest.variants[1]!.preview = {
              thumbnailDark: 'variants/split-masthead/thumb-dark.webp',
              thumbnailLight: 'variants/split-masthead/thumb-light.webp',
              sourceViewport: 'desktop-1280',
            };
            manifest.variants[2]!.preview = {
              thumbnailDark: 'variants/fallback-only/missing-dark.webp',
            };
          },
        },
      ],
    });

    const blockDir = join(family.root, 'blocks', 'hero-multi', '1.0.0');
    await mkdir(join(blockDir, 'variants', 'split-masthead'), { recursive: true });
    const defaultDark = Buffer.concat([MINIMAL_WEBP, Buffer.from('default-dark')]);
    const defaultLight = Buffer.concat([MINIMAL_WEBP, Buffer.from('default-light')]);
    const splitDark = Buffer.concat([MINIMAL_WEBP, Buffer.from('split-dark')]);
    const splitLight = Buffer.concat([MINIMAL_WEBP, Buffer.from('split-light')]);
    await writeFile(join(blockDir, 'thumb-dark.webp'), defaultDark);
    await writeFile(join(blockDir, 'thumb-light.webp'), defaultLight);
    await writeFile(join(blockDir, 'variants', 'split-masthead', 'thumb-dark.webp'), splitDark);
    await writeFile(join(blockDir, 'variants', 'split-masthead', 'thumb-light.webp'), splitLight);

    const projectDir = await freshDir('thumb-variants-official');
    const server = await createStudioServer({
      root: projectDir,
      appVersion: '0.0.0-test',
      productionStyleFamilyRoots: [family.root],
      now: () => FIXED_NOW,
    });

    try {
      // 1) /api/blocks exposes variant description and variant preview cleanly
      const catalogRes = await fetch(`${server.url}/api/blocks`, {
        headers: { 'x-psb-token': server.token },
      });
      expect(catalogRes.status).toBe(200);
      const catalogBody = (await catalogRes.json()) as {
        ok: boolean;
        value: {
          families: Array<{
            blocks: Array<{
              manifest: {
                variants: Array<{
                  id: string;
                  description?: Record<string, string>;
                  preview?: Record<string, string>;
                }>;
              };
            }>;
          }>;
        };
      };
      const variants = catalogBody.value.families[0]?.blocks[0]?.manifest.variants ?? [];
      expect(variants.map((v) => v.id)).toEqual(['default', 'split-masthead', 'fallback-only']);
      expect(variants[1]?.description).toEqual({ 'zh-CN': '双栏开场', en: 'Split Masthead' });
      expect(variants[1]?.preview?.thumbnailDark).toBe('variants/split-masthead/thumb-dark.webp');

      // 2) Omitted ?variant= resolves to first variant (never variant-ambiguous!)
      const omittedRes = await fetch(
        `${server.url}/api/blocks/thumb/demo-variant-family/hero-multi/1.0.0?tone=dark`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(omittedRes.status).toBe(200);
      expect(Buffer.from(await omittedRes.arrayBuffer())).toEqual(defaultDark);

      // 3) Explicit ?variant=split-masthead returns split-masthead dark/light bytes
      const splitDarkRes = await fetch(
        `${server.url}/api/blocks/thumb/demo-variant-family/hero-multi/1.0.0?variant=split-masthead&tone=dark`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(splitDarkRes.status).toBe(200);
      expect(Buffer.from(await splitDarkRes.arrayBuffer())).toEqual(splitDark);

      const splitLightRes = await fetch(
        `${server.url}/api/blocks/thumb/demo-variant-family/hero-multi/1.0.0?variant=split-masthead&tone=light`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(splitLightRes.status).toBe(200);
      expect(Buffer.from(await splitLightRes.arrayBuffer())).toEqual(splitLight);

      // 4) Variant with missing variant thumb on disk falls back cleanly to manifest.preview
      const fallbackRes = await fetch(
        `${server.url}/api/blocks/thumb/demo-variant-family/hero-multi/1.0.0?variant=fallback-only&tone=dark`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(fallbackRes.status).toBe(200);
      expect(Buffer.from(await fallbackRes.arrayBuffer())).toEqual(defaultDark);

      // 5) Unknown variant returns 404 (not falling back to root thumb!)
      const unknownRes = await fetch(
        `${server.url}/api/blocks/thumb/demo-variant-family/hero-multi/1.0.0?variant=does-not-exist&tone=dark`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(unknownRes.status).toBe(404);

      // 6) Invalid variant slug returns 400
      const invalidSlugRes = await fetch(
        `${server.url}/api/blocks/thumb/demo-variant-family/hero-multi/1.0.0?variant=BAD_SLUG`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(invalidSlugRes.status).toBe(400);
    } finally {
      await stopServer(server, projectDir);
      await family.cleanup();
    }
  });

  it('supports origin=project multi-variant thumbnails AND omitted-variant fallback in block-preview', async () => {
    const projectDir = await freshDir('thumb-variants-project');
    const blockDir = join(projectDir, 'blocks', 'custom-split', '1.0.0');
    await mkdir(join(blockDir, 'variants', 'compact'), { recursive: true });

    const defaultHtml = '<div class="cs cs-default"><h2>{{text.title}}</h2></div>\n';
    const compactHtml = '<div class="cs cs-compact"><h2>{{text.title}}</h2></div>\n';
    const css = '.cs { padding: 16px; }\n';
    await writeFile(join(blockDir, 'index.html'), defaultHtml, 'utf8');
    await writeFile(join(blockDir, 'variants', 'compact', 'index.html'), compactHtml, 'utf8');
    await writeFile(join(blockDir, 'style.css'), css, 'utf8');

    const rootDark = Buffer.concat([MINIMAL_WEBP, Buffer.from('proj-root-dark')]);
    const compactLight = Buffer.concat([MINIMAL_WEBP, Buffer.from('proj-compact-light')]);
    await writeFile(join(blockDir, 'thumb-dark.webp'), rootDark);
    await writeFile(join(blockDir, 'variants', 'compact', 'thumb-light.webp'), compactLight);

    const manifest = {
      manifestVersion: 1,
      renderContractVersion: 4,
      id: 'custom-split',
      version: '1.0.0',
      name: { 'zh-CN': '自定义多变体', en: 'Custom Multi' },
      category: 'custom',
      preview: {
        thumbnail: 'thumb-dark.webp',
        thumbnailDark: 'thumb-dark.webp',
      },
      pageKinds: ['home', 'custom'],
      inputs: [
        { name: 'title', type: 'text', required: false, role: 'content', localizable: true },
      ],
      variants: [
        {
          id: 'default',
          name: { 'zh-CN': '默认', en: 'Default' },
          description: { 'zh-CN': '标准样式', en: 'Standard layout' },
          files: {
            html: declaredFile('index.html', defaultHtml),
            css: declaredFile('style.css', css),
          },
        },
        {
          id: 'compact',
          name: { 'zh-CN': '紧凑', en: 'Compact' },
          description: { 'zh-CN': '紧凑双栏', en: 'Compact split' },
          preview: {
            thumbnailLight: 'variants/compact/thumb-light.webp',
          },
          files: {
            html: declaredFile('variants/compact/index.html', compactHtml),
            css: declaredFile('style.css', css),
          },
        },
      ],
    };
    await writeFile(
      join(blockDir, 'block.json'),
      JSON.stringify({ ...manifest, digest: computeManifestDigest(manifest) }, null, 2),
      'utf8',
    );
    await writeFile(
      join(projectDir, 'project.json'),
      JSON.stringify(
        {
          schemaVersion: 2,
          site: {
            name: 'Project Variant Demo',
            author: 'Tester',
            sourceLocale: 'zh-CN',
            locales: ['zh-CN', 'en'],
            styleFamily: null,
            favicon: null,
            footer: { 'zh-CN': 'Footer' },
            basePath: '',
          },
          settings: { params: { enabled: true } },
          navigation: [],
          addresses: { 'zh-CN': {}, en: {} },
        },
        null,
        2,
      ),
      'utf8',
    );

    const server = await createStudioServer({
      root: projectDir,
      appVersion: '0.0.0-test',
      productionStyleFamilyRoots: [],
      runtimeVendorRoots: [RUNTIME_VENDORS_ROOT],
      now: () => FIXED_NOW,
    });

    try {
      const openRes = await fetch(`${server.url}/api/open`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-psb-token': server.token },
        body: JSON.stringify({ root: projectDir }),
      });
      expect(openRes.status).toBe(200);

      // Omitted ?variant= on origin=project thumb falls back to variants[0].id
      const omittedThumb = await fetch(
        `${server.url}/api/blocks/thumb/project/custom-split/1.0.0?origin=project&tone=dark`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(omittedThumb.status).toBe(200);
      expect(Buffer.from(await omittedThumb.arrayBuffer())).toEqual(rootDark);

      // Explicit ?variant=compact&tone=light serves variants/compact/thumb-light.webp
      const compactThumb = await fetch(
        `${server.url}/api/blocks/thumb/project/custom-split/1.0.0?origin=project&variant=compact&tone=light`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(compactThumb.status).toBe(200);
      expect(Buffer.from(await compactThumb.arrayBuffer())).toEqual(compactLight);

      // Unknown variant on origin=project returns 404
      const missingThumb = await fetch(
        `${server.url}/api/blocks/thumb/project/custom-split/1.0.0?origin=project&variant=ghost`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(missingThumb.status).toBe(404);

      // Omitted ?variant= on origin=project block-preview falls back to variants[0].id
      const omittedPreview = await fetch(
        `${server.url}/api/blocks/preview/project/custom-split/1.0.0?origin=project&locale=zh-CN`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(omittedPreview.status).toBe(200);
      expect(await omittedPreview.text()).toContain('cs-default');

      // Explicit ?variant=compact on origin=project block-preview renders compact HTML
      const compactPreview = await fetch(
        `${server.url}/api/blocks/preview/project/custom-split/1.0.0?origin=project&variant=compact&locale=zh-CN`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(compactPreview.status).toBe(200);
      expect(await compactPreview.text()).toContain('cs-compact');
    } finally {
      await stopServer(server, projectDir);
    }
  });
});
