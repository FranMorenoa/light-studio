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
  type RuntimeVendorMap,
} from '../../../packages/site-runtime/src/index.js';
import { blockResourceView } from '../../../packages/templates/src/block-resource-view.js';
import { computeManifestDigest } from '../../../packages/templates/src/index.js';
import { buildBlock, firstVariant } from '../templates/block-helpers.js';
import {
  hash,
  instance,
  page,
  review,
  snapshot as baseSnapshot,
} from '../compose/block-helpers.js';

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const FAKE_THREE_BYTES = new TextEncoder().encode(
  '"use strict";window.THREE={REVISION:"170"};window.THREE_ROOM_ENV={};',
);
const FAKE_THREE_SHA = sha256Hex(FAKE_THREE_BYTES);
const FAKE_VENDORS: RuntimeVendorMap = {
  three: { bytes: FAKE_THREE_BYTES, sha256: FAKE_THREE_SHA },
};

function makeSnapshot(
  pages: PageV2[],
  resources: BlockSourceSnapshot['resources'],
): BlockSourceSnapshot {
  const source = baseSnapshot(pages);
  return {
    ...source,
    resources,
    assetFiles: Object.fromEntries(
      source.assets.map((asset) => [
        asset.id,
        [
          {
            path: 'derived/' + asset.id + '.webp',
            format: 'webp' as const,
            w: 100,
            bytes: 10,
            sha256: hash(new Uint8Array([1])),
          },
        ],
      ]),
    ),
  };
}

function makeOfficialBundle(options: {
  id: string;
  script?: string;
  runtimeAssets?: 'three'[];
  motion?: boolean;
}): BlockRenderBundle {
  const built = buildBlock({
    id: options.id,
    html: '<div class="official-stage">{{#items}}<img src="{{item.image}}" alt="{{item.alt}}"><p>{{item.title}}</p>{{/items}}</div>',
    css: '.official-stage { padding: 12px; }',
    ...(options.script === undefined ? {} : { script: options.script }),
  });
  built.manifest.styleFamilyId = 'black-gold';
  built.manifest.provenance.status = 'approved';
  built.manifest.pageKinds = ['gallery', 'home'];
  built.manifest.inputs = [
    {
      name: 'content',
      type: 'works',
      required: true,
      role: 'content',
      localizable: false,
      expand: 'cover',
    },
  ];
  const variant = firstVariant(built.manifest);
  if (options.runtimeAssets !== undefined) {
    variant.runtimeAssets = options.runtimeAssets;
  }
  if (options.motion === true) {
    variant.layoutBehavior = { viewportEffects: true };
  }
  built.manifest.digest = computeManifestDigest(built.manifest);
  const bundle = {
    manifest: built.manifest,
    variant,
    html: built.files['index.html']!,
    css: built.files['style.css']!,
    ...(options.script === undefined ? {} : { script: options.script }),
    files: [],
  };
  const resource = blockResourceView(bundle, {
    adapterVersion: 'native',
    admission: 'production-approved',
  });
  return {
    bundle,
    resource,
    ...(options.script === undefined
      ? {}
      : {
          enhancement: {
            source: options.script,
            sha256: sha256Hex(new TextEncoder().encode(options.script)),
            admission: 'host-reviewed' as const,
            motion: Boolean(options.motion),
          },
        }),
  };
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
  get attributes() {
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
  const dir = await mkdtemp(join(tmpdir(), 'psb-b1-official-enh-'));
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

describe('B1-1 official host-reviewed script & on-demand Three.js runtime', () => {
  it('emits three.min.js exactly once before boot.mjs for multiple ready 3D blocks and keeps strict CSP', () => {
    const script =
      'export function init({ root }) { root.dataset.threeReady = String(Boolean(globalThis.THREE)); }\n';
    const threeBlockA = makeOfficialBundle({
      id: 'three-stage-a',
      script,
      runtimeAssets: ['three'],
    });
    const threeBlockB = makeOfficialBundle({
      id: 'three-stage-b',
      script,
      runtimeAssets: ['three'],
    });

    const selected = page([
      instance(undefined, { instanceId: 'I_3D_A', blockId: 'three-stage-a' }),
      instance(undefined, { instanceId: 'I_3D_B', blockId: 'three-stage-b' }),
    ]);
    const source = makeSnapshot([selected], [threeBlockA.resource, threeBlockB.resource]);
    const resolved = resolvePageBlocks(selected, source, {
      locale: 'zh',
      purpose: 'production',
      sha256Hex: hash,
    });
    const view = createBlockPageView(source, resolved);

    const rendered = renderBlockPage({
      page: view,
      bundles: [threeBlockA, threeBlockB],
      purpose: 'production',
      sha256Hex,
      runtimeVendors: FAKE_VENDORS,
    });
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;

    const { html } = rendered.value.rendered;
    const vendorPath = `assets/${FAKE_THREE_SHA}.js`;
    const vendorResources = rendered.value.resources.filter((item) => item.path === vendorPath);
    expect(vendorResources).toHaveLength(1);
    expect(vendorResources[0]!.bytes).toEqual(FAKE_THREE_BYTES);

    const deferTag = `<script defer src="/photos/${vendorPath}"></script>`;
    expect(html.split(deferTag)).toHaveLength(2); // emitted exactly once

    const deferIndex = html.indexOf(deferTag);
    const bootIndex = html.indexOf('<script type="module" src="');
    expect(deferIndex).toBeGreaterThan(-1);
    expect(bootIndex).toBeGreaterThan(deferIndex);
    expect(html).toContain('script-src &#39;self&#39;');
    expect(html).not.toContain("'unsafe-inline'");
  });

  it('emits 0 bytes of three.js on regular pages and on pages where 3D block is neutral-empty', () => {
    const plain = makeOfficialBundle({
      id: 'plain-official',
      script: 'export function init({ root }) { root.dataset.ok = "1"; }\n',
    });
    const selected = page([
      instance(undefined, { instanceId: 'I_PLAIN', blockId: 'plain-official' }),
    ]);
    const source = makeSnapshot([selected], [plain.resource]);
    const resolved = resolvePageBlocks(selected, source, {
      locale: 'zh',
      purpose: 'production',
      sha256Hex: hash,
    });
    const view = createBlockPageView(source, resolved);

    const rendered = renderBlockPage({
      page: view,
      bundles: [plain],
      purpose: 'production',
      sha256Hex,
      runtimeVendors: FAKE_VENDORS,
    });
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) return;
    expect(rendered.value.resources.some((item) => item.path.endsWith('.js'))).toBe(false);
    expect(rendered.value.rendered.html).not.toContain('<script defer');
    expect(rendered.value.rendered.html).toContain('<script type="module"');

    // Empty 3D block (state !== 'ready') must also emit 0 bytes of three.js
    const empty3d = makeOfficialBundle({ id: 'empty-3d', runtimeAssets: ['three'] });
    const emptyPage = page([
      instance({ type: 'works', workIds: [] }, { instanceId: 'I_EMPTY_3D', blockId: 'empty-3d' }),
    ]);
    const emptySource = makeSnapshot([emptyPage], [empty3d.resource]);
    const emptyResolved = resolvePageBlocks(emptyPage, emptySource, review);
    const emptyRendered = renderBlockPage({
      page: createBlockPageView(emptySource, emptyResolved),
      bundles: [empty3d],
      purpose: 'review',
      sha256Hex,
      runtimeVendors: FAKE_VENDORS,
    });
    expect(emptyRendered.ok).toBe(true);
    if (!emptyRendered.ok) return;
    expect(emptyRendered.value.resources.some((item) => item.path.endsWith('.js'))).toBe(false);
    expect(emptyRendered.value.rendered.html).not.toContain('<script defer');
  });

  it('fails with block.incompatible/resource-missing in production and degrades safely in review when three.js vendor is missing', () => {
    const threeBlock = makeOfficialBundle({ id: 'missing-three', runtimeAssets: ['three'] });
    const plainBlock = makeOfficialBundle({ id: 'sibling-plain' });
    const selected = page([
      instance(undefined, { instanceId: 'I_SIBLING', blockId: 'sibling-plain' }),
      instance(undefined, { instanceId: 'I_NEED_3D', blockId: 'missing-three' }),
    ]);
    const source = makeSnapshot([selected], [plainBlock.resource, threeBlock.resource]);
    const resolved = resolvePageBlocks(selected, source, {
      locale: 'zh',
      purpose: 'production',
      sha256Hex: hash,
    });
    const view = createBlockPageView(source, resolved);

    const prodResult = renderBlockPage({
      page: view,
      bundles: [plainBlock, threeBlock],
      purpose: 'production',
      sha256Hex,
    });
    expect(prodResult.ok).toBe(false);
    if (!prodResult.ok) {
      expect(prodResult.diagnostics).toContainEqual(
        expect.objectContaining({
          code: 'block.incompatible',
          severity: 'error',
          params: { blockId: 'missing-three', reason: 'resource-missing' },
        }),
      );
    }

    const reviewResult = renderBlockPage({
      page: view,
      bundles: [plainBlock, threeBlock],
      purpose: 'review',
      sha256Hex,
    });
    expect(reviewResult.ok).toBe(true);
    if (!reviewResult.ok) return;
    expect(reviewResult.value.rendered.html).toContain('official-stage');
    expect(reviewResult.value.rendered.html).toContain('data-neutral-state="invalid"');
    expect(reviewResult.value.resources.some((item) => item.path.endsWith('.js'))).toBe(false);
  });

  it('runs official script.mjs cleanly and recovers static SSR DOM if script throws', async () => {
    const { createEnhancementController, cleanup } = await importEnhancementController();
    try {
      const doc = new FakeDocument();
      const okRoot = doc.createElement('section');
      okRoot.setAttribute('id', 'block-official-ok');
      okRoot.append(new FakeNode('静态作品展示'));

      const crashRoot = doc.createElement('section');
      crashRoot.setAttribute('id', 'block-official-crash');
      crashRoot.append(new FakeNode('静态三维占位画面'));

      const controller = createEnhancementController({
        reducedMotion: false,
        errorMessage: '交互增强未能启用，当前展示静态内容。',
        load: (id) => {
          if (id === 'official-ok.mjs') {
            return Promise.resolve({
              init({ root }: { root: FakeElement }) {
                root.setAttribute('data-interactive', 'on');
              },
            });
          }
          return Promise.resolve({
            init({ root }: { root: FakeElement }) {
              root.replaceChildren(new FakeNode('残缺 canvas'));
              throw new Error('webgl context lost');
            },
          });
        },
      });

      await controller.mount({
        root: okRoot,
        module: 'official-ok.mjs',
        inputs: {},
        params: {},
        motion: false,
      });
      await controller.mount({
        root: crashRoot,
        module: 'official-crash.mjs',
        inputs: {},
        params: {},
        motion: false,
      });

      expect(okRoot.dataset.enhancement).toBe('ready');
      expect(okRoot.attrs.get('data-interactive')).toBe('on');

      expect(crashRoot.dataset.enhancement).toBe('failed');
      expect(crashRoot.childNodes[0]?.textContent).toBe('静态三维占位画面');
      expect((crashRoot.childNodes[1] as FakeElement).className).toBe('psb-enhancement-status');

      await controller.dispose();
    } finally {
      await cleanup();
    }
  });
});
