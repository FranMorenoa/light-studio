/**
 * 站点私有自定义板块构建过期指纹测试（ADR-0093 / D-280）：
 * 修改 `blocks/<id>/<version>/` 下的 index.html / style.css / script.mjs 后，
 * 构建过期检测准确识别为 `stale`（scopes 含 `templates`）并可重建恢复 `fresh`。
 */
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  computeBlockPageFreshness,
  createBlockPageView,
  finalizeBlockManifest,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import {
  createProjectBlocksReader,
  writeFrontMatter,
} from '../../../packages/project-io/src/index.js';
import { loadBlockSource } from '../../../packages/skill-cli/src/block-source.js';
import { renderBlockPage } from '../../../packages/site-runtime/src/index.js';

const PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV101';
const BLOCK_INSTANCE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV102';

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

async function setupCustomSite(): Promise<{ root: string; cleanup: () => Promise<void> }> {
  const root = await mkdtemp(join(tmpdir(), 'psb-project-block-freshness-'));
  await mkdir(join(root, 'content', 'pages'), { recursive: true });
  await mkdir(join(root, 'content', 'works'), { recursive: true });
  await mkdir(join(root, 'blocks', 'faq-card', '1.0.0'), { recursive: true });

  await writeFile(
    join(root, 'project.json'),
    JSON.stringify(
      {
        schemaVersion: 2,
        site: {
          name: '自定义板块站点',
          author: 'Photographer',
          sourceLocale: 'zh-CN',
          locales: ['zh-CN'],
          favicon: null,
          footer: { 'zh-CN': '© 2026' },
          basePath: '',
          styleFamily: { id: 'folio-paper', version: '1.0.0', digest: 'a'.repeat(64) },
        },
        settings: { params: { enabled: false } },
        navigation: [{ pageId: PAGE_ID, label: { 'zh-CN': '首页' }, order: 0 }],
        addresses: { 'zh-CN': { [PAGE_ID]: 'index' } },
      },
      null,
      2,
    ),
    'utf8',
  );

  await writeFile(join(root, 'content', 'assets.json'), '[]', 'utf8');
  await writeFile(join(root, 'content', 'collections.json'), '[]', 'utf8');

  await writeFile(
    join(root, 'content', 'pages', `${PAGE_ID}.md`),
    writeFrontMatter(
      {
        id: PAGE_ID,
        kind: 'home',
        parentId: null,
        title: '首页',
        intro: { 'zh-CN': '欢迎' },
        inNavigation: true,
        order: 0,
        withdrawn: false,
        layout: {
          mode: 'blocks',
          chrome: { navigation: 'neutral', footer: 'neutral' },
          blocks: [
            {
              source: 'project',
              instanceId: BLOCK_INSTANCE_ID,
              blockId: 'faq-card',
              blockVersion: '1.0.0',
              variantId: 'default',
              params: {},
              bindings: {
                heading: { type: 'text', value: { 'zh-CN': '常见问题' } },
                answer: { type: 'text', value: { 'zh-CN': '本地完全离线可读。' } },
              },
            },
          ],
        },
      },
      '',
    ),
    'utf8',
  );

  await writeFile(
    join(root, 'blocks', 'faq-card', '1.0.0', 'block.json'),
    JSON.stringify(
      {
        manifestVersion: 1,
        renderContractVersion: 3,
        id: 'faq-card',
        version: '1.0.0',
        name: { 'zh-CN': 'FAQ 卡片' },
        category: 'section',
        pageKinds: ['home'],
        inputs: [
          { name: 'heading', type: 'text', required: false, role: 'content', localizable: true },
          { name: 'answer', type: 'text', required: false, role: 'content', localizable: true },
        ],
        variants: [
          {
            id: 'default',
            name: { 'zh-CN': '默认' },
            files: {
              html: { path: 'index.html' },
              css: { path: 'style.css' },
              script: { path: 'script.mjs' },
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

  await writeFile(
    join(root, 'blocks', 'faq-card', '1.0.0', 'index.html'),
    '<div class="faq"><h2>{{text.heading}}</h2><button type="button" aria-expanded="false">切换</button><p hidden>{{text.answer}}</p></div>',
    'utf8',
  );
  await writeFile(
    join(root, 'blocks', 'faq-card', '1.0.0', 'style.css'),
    '.faq { padding: 16px; border: 1px solid #333; }',
    'utf8',
  );
  await writeFile(
    join(root, 'blocks', 'faq-card', '1.0.0', 'script.mjs'),
    `export function init({ root, signal }) {\n  const btn = root.querySelector('button');\n  const p = root.querySelector('p');\n  if (!btn || !p) return;\n  btn.addEventListener('click', () => { p.hidden = !p.hidden; }, { signal });\n}\n`,
    'utf8',
  );

  return {
    root,
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

function resolveSnapshotDeps(
  loaded: Extract<Awaited<ReturnType<typeof loadBlockSource>>, { ok: true }>,
) {
  const page = loaded.snapshot.pages[0]!;
  const resolved = resolvePageBlocks(page, loaded.snapshot, {
    locale: 'zh-CN',
    sha256Hex,
  });
  const view = createBlockPageView(loaded.snapshot, resolved);
  const rendered = renderBlockPage({
    page: view,
    bundles: loaded.bundles,
    purpose: 'production',
    sha256Hex,
  });
  if (!rendered.ok) {
    throw new Error(JSON.stringify(rendered.diagnostics));
  }
  const manifest = finalizeBlockManifest({
    snapshot: loaded.snapshot,
    pages: [
      {
        view,
        html: rendered.value.rendered.html,
        blocks: rendered.value.blocks,
        resources: rendered.value.resources.map((item) => item.path),
      },
    ],
    resources: rendered.value.resources.map((item) => ({
      path: item.path,
      kind: item.kind,
      bytes: item.bytes.byteLength,
      sha256: item.sha256,
      usedBy: [view.id],
    })),
    assets: [],
    buildId: '01JD8Q2W3X4Y5Z6A7B8C9DV999',
    locale: 'zh-CN',
    builtAt: '2026-11-30T00:00:00.000Z',
    purpose: 'production',
    sha256Hex,
  });
  return { resolved, rendered: rendered.value, manifest };
}

describe('project block build freshness tracking', () => {
  it('marks build stale when HTML, CSS, or script.mjs changes in blocks/ and becomes fresh after rebuild', async () => {
    const { root, cleanup } = await setupCustomSite();
    try {
      const initialLoad = await loadBlockSource(root, { toolVersion: '0.1.0-test' });
      expect(initialLoad.ok).toBe(true);
      if (!initialLoad.ok) return;
      expect(initialLoad.sourceFiles.some((f) => f.path.includes('blocks/faq-card/1.0.0/'))).toBe(
        true,
      );
      let built = resolveSnapshotDeps(initialLoad);
      expect(
        computeBlockPageFreshness(built.resolved.dependencies, built.resolved.dependencies),
      ).toEqual({
        state: 'fresh',
      });

      const reader = createProjectBlocksReader(root);
      expect(await reader.exists()).toBe(true);

      const blockDir = join(root, 'blocks', 'faq-card', '1.0.0');
      const edits: Array<{ file: string; next: string }> = [
        {
          file: join(blockDir, 'index.html'),
          next: '<div class="faq faq-v2"><h2>{{text.heading}}</h2><button type="button" aria-expanded="false">切换v2</button><p hidden>{{text.answer}}</p></div>',
        },
        {
          file: join(blockDir, 'style.css'),
          next: '.faq { padding: 24px; border: 2px solid #666; }',
        },
        {
          file: join(blockDir, 'script.mjs'),
          next: `export function init({ root, signal }) {\n  const btn = root.querySelector('button');\n  const p = root.querySelector('p');\n  if (!btn || !p) return;\n  btn.addEventListener('click', () => { const open = p.hidden; p.hidden = !open; btn.setAttribute('aria-expanded', String(open)); }, { signal });\n}\n`,
        },
      ];

      for (const edit of edits) {
        await readFile(edit.file, 'utf8');
        await writeFile(edit.file, edit.next, 'utf8');
        const reloaded = await loadBlockSource(root, { toolVersion: '0.1.0-test' });
        expect(reloaded.ok).toBe(true);
        if (!reloaded.ok) return;

        const nextDeps = resolvePageBlocks(reloaded.snapshot.pages[0]!, reloaded.snapshot, {
          locale: 'zh-CN',
          sha256Hex,
        }).dependencies;
        expect(computeBlockPageFreshness(built.resolved.dependencies, nextDeps)).toEqual({
          state: 'stale',
          scopes: ['templates'],
        });

        built = resolveSnapshotDeps(reloaded);
        expect(
          computeBlockPageFreshness(built.resolved.dependencies, built.resolved.dependencies),
        ).toEqual({
          state: 'fresh',
        });
      }
    } finally {
      await cleanup();
    }
  });
});
