/**
 * 站点私有自定义板块加载、重名拦截、样式/HTML 净化与单块故障隔离测试（ADR-0093 / D-280、D-281）。
 */
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createProjectBlocksReader } from '../../../packages/project-io/src/index.js';
import {
  loadProjectBlock,
  loadProjectBlocksCatalog,
  projectBlockResourceView,
} from '../../../packages/templates/src/index.js';

function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

async function withTempProject(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'psb-project-block-load-'));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function writeCustomBlock(
  root: string,
  options: {
    readonly id: string;
    readonly version?: string;
    readonly html?: string;
    readonly css?: string;
    readonly script?: string;
    readonly withDigest?: boolean;
    readonly manifestOverride?: Record<string, unknown>;
  },
): Promise<void> {
  const version = options.version ?? '1.0.0';
  const dir = join(root, 'blocks', options.id, version);
  await mkdir(dir, { recursive: true });
  const html =
    options.html ??
    `<div class="faq-box"><h2>{{text.heading}}</h2><button type="button" aria-expanded="false">Toggle</button><div data-panel hidden><p>{{text.answer}}</p></div></div>`;
  const css =
    options.css ??
    `.faq-box { padding: 12px; border: 1px solid #333; }\n.faq-box h2 { font-size: 18px; }`;
  await writeFile(join(dir, 'index.html'), html, 'utf8');
  await writeFile(join(dir, 'style.css'), css, 'utf8');
  if (options.script !== undefined) {
    await writeFile(join(dir, 'script.mjs'), options.script, 'utf8');
  }

  const manifest: Record<string, unknown> = {
    manifestVersion: 1,
    renderContractVersion: 3,
    id: options.id,
    version,
    name: { 'zh-CN': '自定义 ' + options.id, en: 'Custom ' + options.id },
    category: 'section',
    pageKinds: ['home', 'about'],
    inputs: [
      { name: 'heading', type: 'text', required: false, role: 'content', localizable: true },
      { name: 'answer', type: 'text', required: false, role: 'content', localizable: true },
    ],
    variants: [
      {
        id: 'default',
        name: { 'zh-CN': '默认', en: 'Default' },
        files: {
          html: options.withDigest
            ? { path: 'index.html', sha256: sha256(html), bytes: Buffer.byteLength(html, 'utf8') }
            : { path: 'index.html' },
          css: options.withDigest
            ? { path: 'style.css', sha256: sha256(css), bytes: Buffer.byteLength(css, 'utf8') }
            : { path: 'style.css' },
          ...(options.script === undefined
            ? {}
            : {
                script: options.withDigest
                  ? {
                      path: 'script.mjs',
                      sha256: sha256(options.script),
                      bytes: Buffer.byteLength(options.script, 'utf8'),
                    }
                  : { path: 'script.mjs' },
              }),
        },
        paramsSchema: { type: 'object', properties: {}, additionalProperties: false },
      },
    ],
    ...(options.manifestOverride ?? {}),
  };
  await writeFile(join(dir, 'block.json'), JSON.stringify(manifest, null, 2), 'utf8');
}

const VALID_FAQ_SCRIPT = `export function init({ root, signal }) {
  const btn = root.querySelector('button[aria-expanded]');
  const panel = root.querySelector('[data-panel]');
  if (!btn || !panel) return;
  btn.addEventListener('click', () => {
    const next = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(next));
    panel.hidden = !next;
  }, { signal });
}\n`;

describe('project-block-load', () => {
  it('loads valid custom blocks with or without script.mjs and scopes CSS/HTML safely', async () => {
    await withTempProject(async (root) => {
      await writeCustomBlock(root, { id: 'plain-note', withDigest: true });
      await writeCustomBlock(root, { id: 'faq-accordion', script: VALID_FAQ_SCRIPT });

      const reader = createProjectBlocksReader(root);
      const catalog = await loadProjectBlocksCatalog(reader, {
        officialBlockIds: new Set(['folio-hero', 'folio-wall']),
      });
      expect(catalog.diagnostics).toEqual([]);
      expect(catalog.blocks.map((item) => item.blockId)).toEqual(['faq-accordion', 'plain-note']);
      expect(catalog.blocks[0]?.hasScript).toBe(true);
      expect(catalog.blocks[1]?.hasScript).toBe(false);

      const loaded = await loadProjectBlock(
        reader,
        { blockId: 'faq-accordion', version: '1.0.0', variantId: 'default' },
        { officialBlockIds: new Set(['folio-hero', 'folio-wall']) },
      );
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.value.bundle.css).toContain('.faq-box');
      expect(loaded.value.bundle.script).toContain('addEventListener');
      expect(loaded.value.scriptSha256).toMatch(/^[0-9a-f]{64}$/);

      const view = projectBlockResourceView(loaded.value);
      expect(view.origin).toBe('project');
      expect(view.files.every((file) => file.scope === 'templates')).toBe(true);
    });
  });

  it('forbids shadowing any official block ID (exact and case-insensitive)', async () => {
    await withTempProject(async (root) => {
      await writeCustomBlock(root, { id: 'folio-hero' });
      const reader = createProjectBlocksReader(root);
      const loaded = await loadProjectBlock(
        reader,
        { blockId: 'folio-hero', version: '1.0.0', variantId: 'default' },
        { officialBlockIds: new Set(['Folio-Hero', 'folio-wall']) },
      );
      expect(loaded.ok).toBe(false);
      if (loaded.ok) return;
      expect(loaded.diagnostics[0]).toMatchObject({
        code: 'block.invalid_manifest',
        params: { blockId: 'folio-hero', reason: 'official-name-conflict' },
      });
    });
  });

  it('rejects remote CSS imports/urls/fonts and dangerous HTML tags/inline attributes', async () => {
    await withTempProject(async (root) => {
      await writeCustomBlock(root, {
        id: 'bad-css-import',
        css: `@import url("https://cdn.example.com/a.css");\n.x { color: red; }`,
      });
      await writeCustomBlock(root, {
        id: 'bad-css-bg',
        css: `.x { background-image: url("https://cdn.example.com/bg.jpg"); }`,
      });
      await writeCustomBlock(root, {
        id: 'bad-css-font',
        css: `@font-face { font-family: X; src: url("https://cdn.example.com/x.woff2"); }`,
      });
      await writeCustomBlock(root, {
        id: 'bad-html-script',
        html: `<div><script>alert(1)</script></div>`,
      });
      await writeCustomBlock(root, {
        id: 'bad-html-attr',
        html: `<button type="button" onclick="alert(1)">Hi</button>`,
      });

      const reader = createProjectBlocksReader(root);
      const catalog = await loadProjectBlocksCatalog(reader, { officialBlockIds: new Set() });
      expect(catalog.blocks).toEqual([]);
      const reasons = catalog.diagnostics.map((d) => String(d.params?.reason));
      expect(reasons).toContain('remote-import');
      expect(reasons).toContain('remote-url');
      expect(reasons).toContain('remote-font');
      expect(reasons).toContain('forbidden-html-tag');
      expect(reasons).toContain('forbidden-html-attr');
    });
  });

  it('isolates broken custom blocks so remaining valid custom blocks still load', async () => {
    await withTempProject(async (root) => {
      await writeCustomBlock(root, {
        id: 'broken-net',
        script: `export function init() { fetch('https://example.com'); }`,
      });
      await writeCustomBlock(root, {
        id: 'good-faq',
        script: VALID_FAQ_SCRIPT,
      });

      const reader = createProjectBlocksReader(root);
      const catalog = await loadProjectBlocksCatalog(reader, { officialBlockIds: new Set() });
      expect(catalog.blocks.map((item) => item.blockId)).toEqual(['good-faq']);
      expect(catalog.diagnostics).toHaveLength(1);
      expect(catalog.diagnostics[0]).toMatchObject({
        code: 'block.resource_invalid',
        params: { blockId: 'broken-net', reason: 'script-forbidden-network' },
      });
    });
  });
});
