/**
 * Studio 服务自定义板块目录与单块隔离接口测试（ADR-0093 / D-280、D-281）。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { buildBlock, setupFamily } from '../../templates/block-helpers.js';
import { api, startServerOnV2Site, stopServer } from './helpers.js';

async function writeProjectCustomBlock(
  root: string,
  options: { readonly id: string; readonly script?: string },
): Promise<void> {
  const dir = join(root, 'blocks', options.id, '1.0.0');
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'index.html'),
    `<section class="custom-card"><h2>{{text.title}}</h2></section>`,
    'utf8',
  );
  await writeFile(join(dir, 'style.css'), `.custom-card { padding: 12px; }`, 'utf8');
  if (options.script !== undefined) {
    await writeFile(join(dir, 'script.mjs'), options.script, 'utf8');
  }
  await writeFile(
    join(dir, 'block.json'),
    JSON.stringify(
      {
        manifestVersion: 1,
        renderContractVersion: 3,
        id: options.id,
        version: '1.0.0',
        name: { 'zh-CN': '自定义块 ' + options.id },
        category: 'section',
        pageKinds: ['home', 'about', 'gallery'],
        inputs: [
          { name: 'title', type: 'text', required: false, role: 'content', localizable: true },
        ],
        variants: [
          {
            id: 'default',
            name: { 'zh-CN': '默认' },
            files: {
              html: { path: 'index.html' },
              css: { path: 'style.css' },
              ...(options.script === undefined ? {} : { script: { path: 'script.mjs' } }),
            },
            paramsSchema: { type: 'object', properties: {}, additionalProperties: false },
          },
        ],
      },
      null,
      2,
    ),
    'utf8',
  );
}

describe('GET /api/blocks & page save with site custom blocks', () => {
  it('returns projectBlocks + diagnostics alongside official blocks and saves pages using valid custom blocks', async () => {
    const officialBlock = buildBlock({ id: 'official-hero' });
    const family = await setupFamily({
      blocks: [{ build: officialBlock }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    const { server, root } = await startServerOnV2Site('project-blocks', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      await writeProjectCustomBlock(root, {
        id: 'faq-accordion',
        script: `export function init({ root }) { root.dataset.ready = '1'; }\n`,
      });
      await writeProjectCustomBlock(root, {
        id: 'official-hero',
      });
      await writeProjectCustomBlock(root, {
        id: 'bad-net-block',
        script: `export function init() { fetch('https://example.com'); }\n`,
      });

      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      const catalogRes = await api(server, 'GET', '/api/blocks');
      expect(catalogRes.status).toBe(200);
      const body = catalogRes.json() as {
        ok: boolean;
        value: {
          families: Array<{ blocks: Array<{ blockId: string }> }>;
          projectBlocks?: Array<{ blockId: string }>;
          projectBlockDiagnostics?: Array<{ code: string; params: Record<string, unknown> }>;
        };
      };
      expect(body.ok).toBe(true);
      expect(body.value.families[0]?.blocks.map((b) => b.blockId)).toEqual(['official-hero']);
      expect(
        body.value.projectBlocks?.map((b) => b.blockId),
        JSON.stringify(body.value.projectBlockDiagnostics),
      ).toEqual(['faq-accordion']);
      const reasons = (body.value.projectBlockDiagnostics ?? []).map((d) =>
        String(d.params['reason']),
      );
      expect(reasons).toContain('official-name-conflict');
      expect(reasons).toContain('script-forbidden-network');

      const stateRes = await api(server, 'GET', '/api/state');
      const targetPageId = (
        stateRes.json() as { value: { pages: Array<{ id: string; kind: string }> } }
      ).value.pages[0]!.id;

      const saveRes = await api(server, 'POST', '/api/save', {
        body: {
          kind: 'page',
          id: targetPageId,
          patch: {
            layout: {
              mode: 'blocks',
              chrome: { navigation: 'neutral', footer: 'neutral' },
              blocks: [
                {
                  source: 'project',
                  instanceId: '01JD8Q2W3X4Y5Z6A7B8C9DV399',
                  blockId: 'faq-accordion',
                  blockVersion: '1.0.0',
                  variantId: 'default',
                  params: {},
                  bindings: { title: { type: 'text', value: { 'zh-CN': '常见问题' } } },
                },
              ],
            },
          },
        },
      });
      expect(saveRes.status).toBe(200);
      expect(saveRes.json()).toMatchObject({ ok: true });
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });
});
