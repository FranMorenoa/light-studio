import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  readComposition,
  writeComposition,
  writeCompositionLocked,
} from '../../../packages/project-io/src/index.js';
import { makeTempDir, removeTempDir, ULID } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  for (const dir of created.splice(0)) await removeTempDir(dir);
});

const composition = {
  schemaVersion: 1 as const,
  id: ULID,
  version: '1.0.0',
  styleFamilyId: 'black-gold',
  name: { zh: '作品列表' },
  preview: 'previews/gallery.png',
  pageKinds: ['gallery' as const],
  entries: [
    {
      key: 'works',
      blockId: 'waterfall',
      blockVersion: '1.0.0',
      variantId: 'default',
      params: {},
      bindingSlots: { works: { type: 'works' as const, required: true } },
    },
  ],
  chrome: { navigation: 'neutral' as const, footer: 'auto' as const },
};

describe('project-local compositions', () => {
  it('writes and reads a composition without copying content ids', async () => {
    const root = await makeTempDir('compositions', created);
    await writeComposition(root, composition);
    expect(await readComposition(root, ULID)).toEqual(composition);
    expect(await readFile(join(root, 'compositions', `${ULID}.json`), 'utf8')).toContain(
      'bindingSlots',
    );
  });

  it('supports the existing project lock wrapper', async () => {
    const root = await makeTempDir('compositions', created);
    const result = await writeCompositionLocked(root, composition, { appVersion: '0.0.0' });
    expect(result.ok).toBe(true);
  });
});
