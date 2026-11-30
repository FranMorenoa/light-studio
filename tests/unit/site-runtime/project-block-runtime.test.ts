/**
 * 站点私有自定义板块运行期渲染与轻量脚本出错隔离保护测试（ADR-0093 / D-281）。
 */
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createBlockPageView, resolvePageBlocks } from '../../../packages/compose/src/index.js';
import type { BlockSourceSnapshot, PageV2 } from '../../../packages/core-schema/src/index.js';
import {
  BLOCK_ENHANCEMENT_SOURCE,
  renderBlockPage,
  type BlockRenderBundle,
} from '../../../packages/site-runtime/src/index.js';
import { page, review, snapshot as baseSnapshot } from '../compose/block-helpers.js';

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

interface FakeAttribute {
  name: string;
  value: string;
}

class FakeNode {
  childNodes: FakeNode[] = [];
  constructor(public textContent: string) {}
  cloneNode(): FakeNode {
    return new FakeNode(this.textContent);
  }
}

class FakeElement extends FakeNode {
  className = '';
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  ownerDocument: FakeDocument;

  constructor(
    public readonly tagName: string,
    ownerDocument?: FakeDocument,
  ) {
    super('');
    this.ownerDocument = ownerDocument ?? (this as unknown as FakeDocument);
  }

  get attributes(): FakeAttribute[] {
    return [...this.attrs.entries()].map(([name, value]) => ({ name, value }));
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, String(value));
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }

  replaceChildren(...nodes: FakeNode[]): void {
    this.childNodes = [...nodes];
  }

  append(...nodes: FakeNode[]): void {
    this.childNodes.push(...nodes);
  }
}

class FakeDocument extends FakeElement {
  constructor() {
    super('document');
  }

  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }
}

async function importEnhancementController() {
  const dir = await mkdtemp(join(tmpdir(), 'psb-enhancement-unit-'));
  const file = join(dir, 'block-enhancement.mjs');
  await writeFile(file, BLOCK_ENHANCEMENT_SOURCE, 'utf8');
  const mod = (await import(pathToFileURL(file).href)) as {
    createEnhancementController: (options: {
      load: (id: string) => Promise<unknown>;
      reducedMotion: boolean;
      errorMessage: string;
    }) => {
      mount: (spec: {
        root: FakeElement;
        module: string;
        inputs: Record<string, unknown>;
        params: Record<string, unknown>;
        motion: boolean;
      }) => Promise<void>;
      dispose: () => Promise<void>;
    };
  };
  return {
    createEnhancementController: mod.createEnhancementController,
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

describe('project block runtime & enhancement guard', () => {
  it('emits content-hashed .mjs assets for project-guarded script and keeps strict CSP unchanged', () => {
    const script = `export function init({ root }) { root.dataset.ready = '1'; }\n`;
    const scriptSha = sha256Hex(new TextEncoder().encode(script));
    const customPage: PageV2 = page([
      {
        source: 'project',
        instanceId: 'I_CUSTOM',
        blockId: 'faq-accordion',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindings: { heading: { type: 'text', value: { zh: '常见问答' } } },
      },
    ]);
    const customResource = {
      origin: 'project' as const,
      blockId: 'faq-accordion',
      blockVersion: '1.0.0',
      variantId: 'default',
      styleFamilyId: 'project',
      familyVersion: '1.0.0',
      digest: 'a'.repeat(64),
      adapterVersion: 'project-custom-v1',
      admission: 'production-approved' as const,
      pageKinds: ['gallery', 'home'] as ('gallery' | 'home')[],
      inputs: [
        {
          name: 'heading',
          type: 'text' as const,
          required: false,
          role: 'content' as const,
          localizable: true,
        },
      ],
      contentRequirements: {},
      files: [],
      resolveParams: () => ({ ok: true as const, value: {} }),
    };
    const source: BlockSourceSnapshot = {
      ...baseSnapshot([customPage]),
      resources: [customResource],
    };
    const resolved = resolvePageBlocks(customPage, source, review);
    const view = createBlockPageView(source, resolved);
    const bundle: BlockRenderBundle = {
      resource: customResource,
      bundle: {
        manifest: {
          manifestVersion: 1,
          renderContractVersion: 3,
          id: 'faq-accordion',
          version: '1.0.0',
          styleFamilyId: 'project',
          familyVersion: '1.0.0',
          digest: 'a'.repeat(64),
          name: { zh: '常见问答' },
          category: 'section',
          provenance: { archiveBatch: 'project', status: 'approved' },
          pageKinds: ['gallery', 'home'],
          inputs: customResource.inputs,
          fonts: [],
          variants: [
            {
              id: 'default',
              name: { zh: '默认' },
              files: {
                html: { path: 'index.html', sha256: '1'.repeat(64), bytes: 10 },
                css: { path: 'style.css', sha256: '2'.repeat(64), bytes: 10 },
                script: { path: 'script.mjs', sha256: scriptSha, bytes: script.length },
              },
              paramsSchema: { type: 'object', properties: {}, additionalProperties: false },
            },
          ],
        },
        variant: {
          id: 'default',
          name: { zh: '默认' },
          files: {
            html: { path: 'index.html', sha256: '1'.repeat(64), bytes: 10 },
            css: { path: 'style.css', sha256: '2'.repeat(64), bytes: 10 },
            script: { path: 'script.mjs', sha256: scriptSha, bytes: script.length },
          },
          paramsSchema: { type: 'object', properties: {}, additionalProperties: false },
        },
        html: '<section class="faq"><h2>{{text.heading}}</h2></section>',
        css: '.faq { padding: 12px; }',
        script,
        files: [],
      },
      enhancement: {
        source: script,
        sha256: scriptSha,
        admission: 'project-guarded',
        motion: false,
      },
    };

    const rendered = renderBlockPage({
      page: view,
      bundles: [bundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;

    const { html } = rendered.value.rendered;
    expect(html).toContain('script-src &#39;self&#39;; connect-src &#39;none&#39;');
    expect(html).not.toContain("'unsafe-inline'");
    expect(html).not.toContain("'unsafe-eval'");
    const scriptFiles = rendered.value.resources.filter((r) => r.kind === 'script');
    expect(scriptFiles.length).toBeGreaterThanOrEqual(2);
    expect(scriptFiles.every((f) => f.path.startsWith('assets/') && f.path.endsWith('.mjs'))).toBe(
      true,
    );
    expect(scriptFiles.some((f) => f.sha256 === scriptSha)).toBe(true);
    const bootScript = scriptFiles.find((f) =>
      new TextDecoder().decode(f.bytes).includes('import {createEnhancementController}'),
    );
    expect(bootScript).toBeDefined();
    const bootSource = new TextDecoder().decode(bootScript!.bytes);
    expect(bootSource).toContain('from "./');
    expect(bootSource).toContain('import("./');
    expect(bootSource).not.toContain('from "assets/');
  });

  it('restores complete static SSR baseline and appends neutral notice when custom script throws synchronously or asynchronously', async () => {
    const { createEnhancementController, cleanup } = await importEnhancementController();
    try {
      const doc = new FakeDocument();
      const syncRoot = doc.createElement('section');
      syncRoot.setAttribute('id', 'block-sync');
      const staticTextSync = new FakeNode('静态问答原文：支持完全离线浏览。');
      syncRoot.append(staticTextSync);

      const asyncRoot = doc.createElement('section');
      asyncRoot.setAttribute('id', 'block-async');
      const staticTextAsync = new FakeNode('另一块静态原文：保持完整。');
      asyncRoot.append(staticTextAsync);

      const controller = createEnhancementController({
        reducedMotion: false,
        errorMessage: '交互增强未能启用，当前展示静态内容。',
        load: (id) => {
          if (id === 'sync-crash.mjs') {
            return Promise.resolve({
              init({ root }: { root: FakeElement }) {
                root.replaceChildren(new FakeNode('被破坏的残缺画面'));
                root.setAttribute('data-corrupted', 'yes');
                throw new Error('sync boom');
              },
            });
          }
          return Promise.resolve({
            async init({ root }: { root: FakeElement }) {
              root.replaceChildren();
              await Promise.resolve();
              throw new Error('async boom');
            },
          });
        },
      });

      await controller.mount({
        root: syncRoot,
        module: 'sync-crash.mjs',
        inputs: {},
        params: {},
        motion: false,
      });
      await controller.mount({
        root: asyncRoot,
        module: 'async-crash.mjs',
        inputs: {},
        params: {},
        motion: false,
      });

      expect(syncRoot.dataset.enhancement).toBe('failed');
      expect(syncRoot.attrs.has('data-corrupted')).toBe(false);
      expect(syncRoot.childNodes[0]?.textContent).toBe('静态问答原文：支持完全离线浏览。');
      expect((syncRoot.childNodes[1] as FakeElement).className).toBe('psb-enhancement-status');
      expect((syncRoot.childNodes[1] as FakeElement).textContent).toContain('静态内容');

      expect(asyncRoot.dataset.enhancement).toBe('failed');
      expect(asyncRoot.childNodes[0]?.textContent).toBe('另一块静态原文：保持完整。');
      expect((asyncRoot.childNodes[1] as FakeElement).className).toBe('psb-enhancement-status');

      await controller.dispose();
    } finally {
      await cleanup();
    }
  });
});
