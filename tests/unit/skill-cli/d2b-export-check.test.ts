import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { AssetSchema, ProjectV2Schema } from '../../../packages/core-schema/src/index.js';
import { readPageDocuments, writeTextAtomic } from '../../../packages/project-io/src/index.js';
import {
  checkExportedSite,
  type ExportSiteValue,
} from '../../../packages/skill-cli/src/commands/export-check.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import {
  S5_ASSET,
  S5_PAGE,
  S5_WORK,
  savePage,
  syntheticFixture,
} from '../../support/block-build-fixture.js';
import { buildBlock, setupFamily } from '../templates/block-helpers.js';
import { cp } from 'node:fs/promises';
import { makeDeps, removeDir } from './helpers.js';

const created: string[] = [];
afterEach(async () => {
  for (const directory of created.splice(0)) await removeDir(directory);
});

describe('Stage D2-B 真实构建导出成品与 checkExportedSite 静态引用兼容性', () => {
  it('含 <picture><source type="image/avif">、<link rel="preload" imagesrcset>、旋正宽高、焦点/氛围底及 data-psb-lb-* 的站点零误报通过导出检查', async () => {
    const root = await syntheticFixture('d2b-export-check');
    created.push(root);

    const heroAndGalleryBlock = buildBlock({
      id: 'd2b-hero-gallery',
      html: [
        '<div class="d2b-hero-gallery">',
        '{{#items}}',
        '<figure class="card"><a class="card-link" href="{{item.href}}"><img src="{{item.image}}" alt="{{item.alt}}" loading="eager"></a><figcaption>{{item.caption}}</figcaption></figure>',
        '{{/items}}',
        '</div>',
      ].join(''),
      css: '.d2b-hero-gallery { display: grid; gap: 16px; } .d2b-hero-gallery img { width: 100%; height: auto; object-fit: cover; }',
    });
    heroAndGalleryBlock.manifest.pageKinds = ['home', 'gallery'];
    heroAndGalleryBlock.manifest.variants[0]!.defaultClickAction = 'none';
    heroAndGalleryBlock.manifest.inputs = [
      {
        name: 'content',
        type: 'works',
        required: true,
        role: 'content',
        localizable: false,
        expand: 'cover',
      },
    ];

    const family = await setupFamily({
      blocks: [{ build: heroAndGalleryBlock }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });

    try {
      // Update asset in content/assets.json with rotation: 90, custom focalPoint, ambientColors, and GPS EXIF
      const rawAssets = JSON.parse(
        await readFile(join(root, 'content/assets.json'), 'utf8'),
      ) as unknown[];
      const updatedAssets = rawAssets.map((entry) => {
        const parsed = AssetSchema.parse(entry);
        if (parsed.id !== S5_ASSET) return parsed;
        return {
          ...parsed,
          rotation: 90 as const,
          focalPoint: { x: 0.3, y: 0.4 },
          ambientColors: { top: '#2c3d4f', bottom: '#111820' },
          exif: {
            capturedAt: '2026-12-01T07:15:00.000Z',
            camera: 'FUJIFILM GFX100 II',
            lens: 'GF55mmF1.7 R WR',
            focalLength: '55mm',
            aperture: 'f/1.7',
            shutter: '1/800s',
            iso: 80,
            location: { lat: 31.2304, lon: 121.4737 },
            readOk: true,
          },
        };
      });
      await writeTextAtomic(
        join(root, 'content/assets.json'),
        `${JSON.stringify(updatedAssets, null, 2)}\n`,
      );

      // Enable site-level defaultLightbox and attach our approved test family
      const project = ProjectV2Schema.parse(
        JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as unknown,
      );
      project.site.basePath = '';
      project.site.styleFamily = {
        id: family.family.id,
        version: family.family.version,
        digest: family.family.digest,
      };
      project.settings = {
        ...project.settings,
        params: { enabled: true },
        defaultLightbox: true,
      };
      await writeTextAtomic(join(root, 'project.json'), `${JSON.stringify(project, null, 2)}\n`);
      await cp(
        family.root,
        join(root, 'templates/style-families', family.family.id, family.family.version),
        { recursive: true },
      );

      const pageDoc = (await readPageDocuments(root)).find((doc) => doc.value.id === S5_PAGE);
      if (pageDoc?.kind !== 'v2') throw new Error('Expected v2 page');
      await savePage(root, {
        ...pageDoc.value,
        layout: {
          ...pageDoc.value.layout,
          blocks: [
            {
              source: 'design',
              instanceId: '01JD8Q2W3X4Y5Z6A7B8C9DF901',
              blockId: 'd2b-hero-gallery',
              blockVersion: '1.0.0',
              variantId: 'default',
              params: {},
              bindings: { content: { type: 'works', workIds: [S5_WORK] } },
            },
          ],
        },
      });
    } finally {
      await family.cleanup();
    }

    const { deps, out, err } = makeDeps(root);
    const buildCode = await main(['build', '--root', root, '--no-commit'], deps);
    expect(buildCode, out.join('') + err.join('')).toBe(0);

    for (const locale of ['zh-CN', 'en']) {
      const html = await readFile(join(root, 'dist', locale, 'index.html'), 'utf8');
      expect(html).toContain('rel="preload" as="image" type="image/avif"');
      expect(html).toContain('data-psb-picture="1"');
      expect(html).toContain('type="image/avif" srcset=');
      expect(html).toContain('object-position:30% 40%');
      expect(html).toContain('linear-gradient(180deg,#2c3d4f 0%,#111820 100%)');
      expect(html).toContain('data-psb-lightbox="1"');
      expect(html).toContain('data-psb-lb-src=');
      expect(html).toContain('data-psb-lb-avif=');
      expect(html).not.toContain('31.2304');
      expect(html).not.toContain('121.4737');
    }

    const checkOutcome = await checkExportedSite(
      { cwd: root, deps, json: true },
      { global: { root, waitSeconds: 0, noCommit: true, quiet: true } },
    );
    const report = checkOutcome.value as ExportSiteValue;
    expect(report.findings).toEqual([]);
    expect(report.status).toBe('ok');
    expect(report.counts.problems).toBe(0);
    expect(report.artifacts).toHaveLength(2);
  });
});
