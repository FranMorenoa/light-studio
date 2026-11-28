import { describe, expect, it } from 'vitest';

import type { PageComposition } from '../../../../packages/core-schema/src/index.js';
import { computeManifestDigest } from '../../../../packages/templates/src/index.js';
import {
  FAMILY_ID,
  addBlockVariant,
  buildBlock,
  setupFamily,
} from '../../templates/block-helpers.js';
import { api, startServerOnTypical, stopServer } from './helpers.js';

const COMPOSITION_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAV';

function fixtureComposition(variantId = 'default', columns?: number): PageComposition {
  return {
    schemaVersion: 1,
    id: COMPOSITION_ID,
    version: '1.0.0',
    styleFamilyId: FAMILY_ID,
    name: { 'zh-CN': '隔离夹具组合', 'en-US': 'Isolated Fixture Composition' },
    preview: 'previews/composition.svg',
    pageKinds: ['home'],
    entries: [
      {
        key: 'hero',
        blockId: 'fixture-block-1',
        blockVersion: '1.0.0',
        variantId,
        params: columns === undefined ? {} : { columns },
        bindingSlots: {},
      },
    ],
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };
}

describe('GET /api/compositions', () => {
  it('returns validated recipes for an approved isolated family', async () => {
    const composition = fixtureComposition('compact', 2);
    const digest = computeManifestDigest(composition);
    const block = buildBlock();
    addBlockVariant(block, {
      id: 'compact',
      paramsSchema: {
        type: 'object',
        properties: { columns: { type: 'number', minimum: 1, maximum: 6, default: 2 } },
        additionalProperties: false,
      },
    });
    const family = await setupFamily({
      blocks: [{ build: block }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
        manifest.compositions.push({ id: composition.id, version: composition.version, digest });
      },
      extraFiles: { [`compositions/${composition.id}.json`]: JSON.stringify(composition) },
    });
    const { server, root } = await startServerOnTypical('compositions-approved', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      const response = await api(server, 'GET', '/api/compositions');
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: true,
        value: {
          families: [
            {
              id: family.family.id,
              compositions: [
                {
                  compositionId: COMPOSITION_ID,
                  version: '1.0.0',
                  digest,
                  recipe: {
                    id: COMPOSITION_ID,
                    entries: [{ key: 'hero', variantId: 'compact', params: { columns: 2 } }],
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

  it('omits an approved recipe whose block manifest is missing', async () => {
    const base = fixtureComposition();
    const composition: PageComposition = {
      ...base,
      entries: base.entries.map((entry) => ({ ...entry, blockId: 'missing-block' })),
    };
    const digest = computeManifestDigest(composition);
    const family = await setupFamily({
      blocks: [{ build: buildBlock() }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
        manifest.compositions.push({ id: composition.id, version: composition.version, digest });
      },
      extraFiles: { ['compositions/' + composition.id + '.json']: JSON.stringify(composition) },
    });
    const { server, root } = await startServerOnTypical('compositions-missing-block', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      const response = await api(server, 'GET', '/api/compositions');
      expect(response.json()).toMatchObject({
        ok: true,
        value: { families: [{ id: FAMILY_ID, compositions: [] }] },
      });
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });

  it.each(['kind', 'slot'] as const)(
    'omits a composition with an incompatible %s',
    async (mismatch) => {
      const recipe = fixtureComposition();
      if (mismatch === 'kind') recipe.pageKinds = ['custom'];
      else recipe.entries[0]!.bindingSlots = { content: { type: 'assets', required: true } };
      const block = buildBlock();
      block.manifest.inputs = [
        { name: 'content', type: 'text', required: true, role: 'content', localizable: true },
      ];
      const family = await setupFamily({
        blocks: [{ build: block }],
        family: (manifest) => {
          manifest.provenance.status = 'approved';
          manifest.compositions.push({
            id: recipe.id,
            version: recipe.version,
            digest: computeManifestDigest(recipe),
          });
        },
        extraFiles: { ['compositions/' + recipe.id + '.json']: JSON.stringify(recipe) },
      });
      const { server, root } = await startServerOnTypical('compositions-invalid-' + mismatch, {
        productionStyleFamilyRoots: [family.root],
      });
      try {
        expect((await api(server, 'GET', '/api/compositions')).json()).toMatchObject({
          ok: true,
          value: { families: [{ compositions: [] }] },
        });
      } finally {
        await stopServer(server, root);
        await family.cleanup();
      }
    },
  );

  it('requires a valid explicit write payload', async () => {
    const family = await setupFamily({
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    const { server, root } = await startServerOnTypical('compositions-method', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      const response = await api(server, 'POST', '/api/compositions');
      expect(response.json()).toMatchObject({ ok: false, errorKind: 'usage' });
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });
});
