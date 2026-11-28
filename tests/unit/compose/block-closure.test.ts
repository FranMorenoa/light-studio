import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  blockPageArtifactInputs,
  composeBlockPages,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import { BlockManifestSchema, blockResourceView } from '../../../packages/templates/src/index.js';
import { instance, page, review, snapshot, hash } from './block-helpers.js';

describe('S4 resource and page closure', () => {
  it('consumes only the 85 S3 adapted resources as review-only and leaves all 16 rejections isolated', async () => {
    const root = process.cwd();
    const matrix = JSON.parse(
      await readFile(join(root, 'docs/dev/w16-s3-batch-matrix.json'), 'utf8'),
    ) as {
      blocks: {
        blockId: string;
        adaptedPath: string | null;
        draftPath: string;
        adaptedHtmlSha256: string | null;
        adaptedCssSha256: string | null;
      }[];
    };
    const adapted = matrix.blocks.filter((block) => block.adaptedPath !== null);
    expect(adapted).toHaveLength(85);
    expect(matrix.blocks.filter((block) => block.adaptedPath === null)).toHaveLength(16);
    for (const record of adapted) {
      const manifest = BlockManifestSchema.parse(
        JSON.parse(await readFile(join(root, record.draftPath), 'utf8')),
      );
      const variant = manifest.variants[0];
      if (variant === undefined || record.adaptedPath === null) throw new Error('fixture shape');
      const html = await readFile(join(root, record.adaptedPath, 'index.html'));
      const css = await readFile(join(root, record.adaptedPath, 'style.css'));
      expect(hash(html)).toBe(record.adaptedHtmlSha256);
      expect(hash(css)).toBe(record.adaptedCssSha256);
      const resource = blockResourceView(
        {
          manifest,
          variant,
          html: html.toString(),
          css: css.toString(),
          files: [
            { path: 'index.html', bytes: html.length, sha256: hash(html) },
            { path: 'style.css', bytes: css.length, sha256: hash(css) },
          ],
        },
        { adapterVersion: 'w16-s3', admission: 'review-only' },
      );
      const selected = {
        ...page([
          instance(undefined, {
            blockId: manifest.id,
            blockVersion: manifest.version,
            variantId: variant.id,
            bindings: {},
          }),
        ]),
        kind: manifest.pageKinds[0] ?? 'gallery',
      };
      const input = snapshot([selected]);
      const result = resolvePageBlocks(
        selected,
        {
          ...input,
          resources: [resource],
          project: {
            ...input.project,
            site: {
              ...input.project.site,
              styleFamily: {
                id: manifest.styleFamilyId,
                version: manifest.familyVersion,
                digest: 'a'.repeat(64),
              },
            },
          },
        },
        review,
      );
      expect(result.contentReady, record.blockId).toBe(true);
      expect(result.publishable, record.blockId).toBe(false);
      expect(result.dependencies.assetIds, record.blockId).toEqual([]);
      expect(
        result.dependencies.entries.filter((entry) => entry.scope === 'templates'),
        record.blockId,
      ).toHaveLength(3);
    }
    const family = JSON.parse(
      await readFile(join(root, 'apps/site-runtime/style-families/black-gold/family.json'), 'utf8'),
    ) as { blocks: unknown[]; compositions: unknown[]; fonts: unknown[] };
    expect([family.blocks.length, family.compositions.length, family.fonts.length]).toEqual([
      0, 0, 0,
    ]);
  });

  it('projects scoped artifact inputs and keeps withdrawn pages free of assets', () => {
    const selected = { ...page(), withdrawn: true };
    const result = resolvePageBlocks(selected, snapshot([selected]), review);
    expect(result.blocks).toEqual([]);
    expect(result.dependencies.assetIds).toEqual([]);
    expect(blockPageArtifactInputs(result).inputScopes).toEqual(result.dependencies.fingerprints);
    expect(blockPageArtifactInputs(result).inputs.map((entry) => entry.path)).toEqual(
      [...result.dependencies.entries.map((entry) => entry.path)].sort(),
    );
  });

  it('composes automatic detail contexts through the same resolver without an HTML renderer', () => {
    const input = snapshot([page()]);
    const results = composeBlockPages(input, review);
    expect(results.map((result) => result.pageId)).toEqual(['P1', 'W1', 'W2']);
    expect(results[0]?.dependencies.assetIds).toEqual(['A1']);
    expect(results.every((result) => !('html' in result))).toBe(true);
  });
});
