import { mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { buildBlock, setupFamily } from '../../templates/block-helpers.js';
import { main } from '../../../../packages/skill-cli/src/main.js';
import { makeDeps } from '../../skill-cli/helpers.js';
import { api, startServerOnTypical, stopServer } from './helpers.js';

const ID = '01JD8Q2W3X4Y5Z6A7B8C9DV301';
const INSTANCE = '01JD8Q2W3X4Y5Z6A7B8C9DV302';

describe('v2 Studio strict block save', () => {
  it('shares CLI validation, rejects invalid params/kind/bindings and preserves bytes on failure', async () => {
    const declared = buildBlock();
    declared.manifest.inputs = [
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
      blocks: [{ build: declared }],
      family: (value) => {
        value.provenance.status = 'approved';
      },
    });
    const { server, root } = await startServerOnTypical('strict-block-save', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      await writeProjectV2(root, {
        schemaVersion: 2,
        site: {
          name: 'test',
          author: 'test',
          sourceLocale: 'zh-CN',
          locales: ['zh-CN'],
          styleFamily: {
            id: family.family.id,
            version: family.family.version,
            digest: family.family.digest,
          },
          favicon: null,
          footer: { 'zh-CN': '' },
          basePath: '',
        },
        navigation: [],
        settings: { params: { enabled: true } },
        addresses: { 'zh-CN': { [ID]: 'index' } },
      });
      const directory = join(root, 'content/pages');
      await rm(directory, { recursive: true, force: true });
      await mkdir(directory, { recursive: true });
      const initial = {
        id: ID,
        kind: 'home',
        title: 'home',
        intro: { 'zh-CN': '' },
        parentId: null,
        inNavigation: false,
        withdrawn: false,
        order: 0,
        layout: {
          mode: 'blocks',
          blocks: [],
          chrome: { navigation: 'neutral', footer: 'neutral' },
        },
      };
      const file = join(directory, ID + '.md');
      await writeFile(file, writeFrontMatter(initial, 'body'));
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const block = {
        source: 'design',
        instanceId: INSTANCE,
        blockId: 'fixture-block-1',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindings: {},
      };
      const save = (patch: Record<string, unknown>) =>
        api(server, 'POST', '/api/save', { body: { kind: 'page', id: ID, patch } });
      const valid = await save({ layout: { ...initial.layout, blocks: [block] } });
      expect(valid.json()).toMatchObject({ ok: true });
      const before = await readFile(file, 'utf8');
      for (const [changes, code] of [
        [{ params: { unknown: true } }, 'block.params_invalid'],
        [
          { bindings: { unknown: { type: 'text', value: { 'zh-CN': 'text' } } } },
          'block.incompatible',
        ],
      ] as const) {
        const invalid = await save({
          layout: { ...initial.layout, blocks: [{ ...block, ...changes }] },
        });
        expect(invalid.json()).toMatchObject({
          ok: false,
          errorKind: 'diagnostics',
          diagnostics: [
            { code, target: { kind: 'page', id: ID }, params: { instanceId: INSTANCE } },
          ],
        });
        expect(await readFile(file, 'utf8')).toBe(before);
      }
      const wrongKind = await save({ kind: 'custom' });
      expect(wrongKind.json()).toMatchObject({
        ok: false,
        diagnostics: [{ code: 'block.incompatible', params: { reason: 'page-kind' } }],
      });
      const duplicate = await save({ layout: { ...initial.layout, blocks: [block, block] } });
      const duplicateResult = duplicate.json() as {
        ok: boolean;
        diagnostics: { params: { reason?: string } }[];
      };
      expect(duplicateResult.ok).toBe(false);
      expect(
        duplicateResult.diagnostics.some((item) => item.params.reason === 'duplicate-instance'),
      ).toBe(true);
      await writeFile(
        file,
        writeFrontMatter(
          {
            ...initial,
            layout: { ...initial.layout, blocks: [{ ...block, params: { unknown: true } }] },
          },
          'body',
        ),
      );
      const cli = makeDeps(root, { productionStyleFamilyRoots: [family.root] });
      expect(await main(['check', '--root', root, '--level', 'save'], cli.deps)).toBe(1);
      expect(cli.out.join('')).toContain('block.params_invalid');
      await writeFile(file, before);
      const exported = await api(server, 'POST', '/api/compositions', {
        body: {
          pageId: ID,
          name: '我的组合',
          layout: {
            ...initial.layout,
            blocks: [{ ...block, bindings: { content: { type: 'works', workIds: [INSTANCE] } } }],
          },
        },
      });
      expect(exported.json()).toMatchObject({
        ok: true,
        value: { id: expect.any(String) as unknown },
      });
      const recipeId = (exported.json() as { value: { id: string } }).value.id;
      const recipeText = await readFile(join(root, 'compositions', recipeId + '.json'), 'utf8');
      expect(recipeText).not.toContain(INSTANCE);
      expect(recipeText).not.toContain(ID);
      expect(JSON.parse(recipeText) as unknown).toMatchObject({
        entries: [{ bindingSlots: { content: { type: 'works', required: true } } }],
      });
      expect((await api(server, 'GET', '/api/compositions')).json()).toMatchObject({
        ok: true,
        value: { families: [{ compositions: [{ compositionId: recipeId }] }] },
      });
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });
});
