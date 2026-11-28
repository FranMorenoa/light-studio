import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { readStyleFamilyRoots } from '../../../../apps/studio/src/server/style-family-roots.js';

describe('readStyleFamilyRoots', () => {
  it('lists immediate family directories in stable order and ignores files', async () => {
    const root = await mkdtemp(join(tmpdir(), 'psb-style-families-'));
    try {
      await mkdir(join(root, 'z-family'));
      await mkdir(join(root, 'a-family'));
      await mkdir(join(root, 'notes'));
      await writeFile(join(root, 'z-family', 'family.json'), '{}');
      await writeFile(join(root, 'a-family', 'family.json'), '{}');
      await writeFile(join(root, 'registry.json'), '{}');

      await expect(readStyleFamilyRoots(root)).resolves.toEqual([
        join(root, 'a-family'),
        join(root, 'z-family'),
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns an empty list for an empty production directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'psb-style-families-empty-'));
    try {
      await expect(readStyleFamilyRoots(root)).resolves.toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
