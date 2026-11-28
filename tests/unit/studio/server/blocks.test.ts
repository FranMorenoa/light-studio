import { describe, expect, it } from 'vitest';

import { addBlockVariant, buildBlock, setupFamily } from '../../templates/block-helpers.js';
import { api, startServerOnTypical, stopServer } from './helpers.js';

describe('GET /api/blocks', () => {
  it('quarantined family remains absent even when its fixture contains registered blocks', async () => {
    const family = await setupFamily({ blocks: [{ build: buildBlock() }] });
    const { server, root } = await startServerOnTypical('blocks-quarantined', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      const response = await api(server, 'GET', '/api/blocks');
      expect(response.status).toBe(200);
      expect(response.json()).toEqual({ ok: true, value: { families: [] } });
      expect(response.text).not.toContain('fixture-block-1');
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });

  it('approved fixture returns its validated manifest declaration', async () => {
    const block = buildBlock();
    addBlockVariant(block, { id: 'compact' });
    const quarantined = buildBlock({ id: 'quarantined-block' });
    addBlockVariant(quarantined, { id: 'compact' });
    const family = await setupFamily({
      blocks: [
        { build: block },
        {
          build: quarantined,
          mutate: (manifest) => {
            manifest.provenance.status = 'quarantined';
            manifest.variants[1]!.files.css.sha256 = '0'.repeat(64);
          },
        },
      ],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    const { server, root } = await startServerOnTypical('blocks-approved', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      const response = await api(server, 'GET', '/api/blocks');
      expect(response.status).toBe(200);
      expect(response.text).not.toContain('quarantined-block');
      expect(response.json()).toMatchObject({
        ok: true,
        value: {
          families: [
            {
              id: family.family.id,
              blocks: [
                {
                  blockId: 'fixture-block-1',
                  version: '1.0.0',
                  manifest: {
                    id: 'fixture-block-1',
                    pageKinds: ['home'],
                    variants: [{ id: 'default' }, { id: 'compact' }],
                  },
                },
              ],
            },
          ],
        },
      });
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });
});
