import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createBlockPageView, resolvePageBlocks } from '../../../packages/compose/src/index.js';
import type { BlockSourceSnapshot, PageV2 } from '../../../packages/core-schema/src/index.js';
import {
  ANTI_THEFT_CSS,
  buildAntiTheftScriptSource,
  renderBlockPage,
} from '../../../packages/site-runtime/src/index.js';
import { blockResourceView } from '../../../packages/templates/src/block-resource-view.js';
import { computeManifestDigest } from '../../../packages/templates/src/index.js';
import { buildBlock, firstVariant } from '../templates/block-helpers.js';
import { instance, page, snapshot as baseSnapshot, hash } from '../compose/block-helpers.js';

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

function makeGalleryBundle() {
  const built = buildBlock({
    id: 'anti-theft-gallery',
    html: '<div class="gallery-wrap" data-psb-media="1">{{#items}}<a class="card-link" href="{{item.href}}"><img src="{{item.image}}" alt="{{item.alt}}"></a>{{/items}}<button type="button" class="nav-btn">Next</button></div>',
    css: '.gallery-wrap { display: grid; }',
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
  built.manifest.digest = computeManifestDigest(built.manifest);
  const rawBundle = {
    manifest: built.manifest,
    variant,
    html: built.files['index.html']!,
    css: built.files['style.css']!,
    files: [],
  };
  const resource = blockResourceView(rawBundle, {
    adapterVersion: 'native',
    admission: 'production-approved',
  });
  return { bundle: { bundle: rawBundle, resource }, resource, rawBundle };
}

function makeSnapshotWithAntiTheft(
  pages: PageV2[],
  resources: BlockSourceSnapshot['resources'],
  antiTheftEnabled: boolean,
): BlockSourceSnapshot {
  const source = baseSnapshot(pages);
  return {
    ...source,
    project: {
      ...source.project,
      settings: {
        ...source.project.settings,
        localeSwitcher: 'hidden',
        ...(antiTheftEnabled
          ? {
              mediaProtection: {
                antiTheft: {
                  enabled: true,
                  disableContextMenu: true,
                  disableDrag: true,
                  noticeText: '版权所有，禁止保存图片',
                },
              },
            }
          : {}),
      },
    },
    resources,
    assetFiles: Object.fromEntries(
      source.assets.map((asset) => [
        asset.id,
        [
          {
            path: 'derived/' + asset.id + '.webp',
            format: 'webp' as const,
            w: 480,
            bytes: 10,
            sha256: hash(new Uint8Array([1])),
          },
        ],
      ]),
    ),
  };
}

describe('@psb/site-runtime 严格 CSP 访客防盗外置脚本', () => {
  it('防盗开关关闭时产零额外脚本/样式字节，开启时严格遵循 script-src self 且零内联脚本', () => {
    const { bundle, resource, rawBundle } = makeGalleryBundle();
    const galleryPage = page(
      [
        instance(
          { type: 'works', workIds: ['W1'] },
          {
            instanceId: 'I1',
            blockId: rawBundle.manifest.id,
            blockVersion: rawBundle.manifest.version,
            variantId: rawBundle.variant.id,
          },
        ),
      ],
      'P1',
    );

    const offSnapshot = makeSnapshotWithAntiTheft([galleryPage], [resource], false);
    const offResolved = resolvePageBlocks(galleryPage, offSnapshot, { locale: 'zh', sha256Hex });
    const offView = createBlockPageView(offSnapshot, offResolved);
    const offRendered = renderBlockPage({
      page: offView,
      bundles: [bundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(offRendered.ok).toBe(true);
    if (!offRendered.ok) return;
    expect(offRendered.value.rendered.html).not.toContain('<script');
    expect(offRendered.value.resources.some((r) => r.kind === 'script')).toBe(false);

    const onSnapshot = makeSnapshotWithAntiTheft([galleryPage], [resource], true);
    const onResolved = resolvePageBlocks(galleryPage, onSnapshot, { locale: 'zh', sha256Hex });
    const onView = createBlockPageView(onSnapshot, onResolved);
    const onRendered = renderBlockPage({
      page: onView,
      bundles: [bundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(onRendered.ok).toBe(true);
    if (!onRendered.ok) return;

    const html = onRendered.value.rendered.html;
    expect(html).toContain('script-src &#39;self&#39;');
    expect(html).not.toContain('oncontextmenu=');
    expect(html).not.toContain('ondragstart=');
    const scriptMatches = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scriptMatches.length).toBeGreaterThanOrEqual(1);
    for (const match of scriptMatches) {
      expect(match[1]).toContain('src=');
      expect(match[2]?.trim()).toBe('');
    }
    const scriptResources = onRendered.value.resources.filter((r) => r.kind === 'script');
    expect(scriptResources.length).toBe(1);
    const cssResources = onRendered.value.resources.filter((r) => r.kind === 'style');
    expect(cssResources.some((r) => new TextDecoder().decode(r.bytes) === ANTI_THEFT_CSS)).toBe(
      true,
    );
  });

  it('生成的外置 ESM 模块精准拦截图片右键与拖拽并弹出提示，不阻碍链接和按钮', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'psb-anti-theft-'));
    try {
      const modPath = join(dir, 'anti-theft.mjs');
      const source = buildAntiTheftScriptSource({
        enabled: true,
        disableContextMenu: true,
        disableDrag: true,
        noticeText: '禁止未经授权保存',
      });
      await writeFile(modPath, source, 'utf8');
      const mod = (await import(pathToFileURL(modPath).href)) as {
        initAntiTheft: (doc: unknown) => () => void;
      };

      const listeners = new Map<string, (e: unknown) => void>();
      const imgEl = {
        tagName: 'IMG',
        draggable: true,
        closest: (selector: string) =>
          selector.includes('data-psb-media') ? { tagName: 'DIV' } : null,
      };
      const linkEl = {
        tagName: 'A',
        closest: (selector: string) => (selector.includes('a') ? linkEl : null),
      };
      const toastEl = {
        className: '',
        textContent: '',
        dataset: {} as Record<string, string>,
        attributes: {} as Record<string, string>,
        setAttribute(k: string, v: string) {
          this.attributes[k] = v;
        },
        classList: {
          classes: new Set<string>(),
          add(c: string) {
            this.classes.add(c);
          },
          remove(c: string) {
            this.classes.delete(c);
          },
        },
      };
      const fakeDoc = {
        body: { appendChild: () => undefined },
        defaultView: {
          setTimeout: (fn: () => void) => {
            fn();
            return 1;
          },
          clearTimeout: () => undefined,
          addEventListener: () => undefined,
        },
        querySelectorAll: () => [imgEl],
        createElement: () => toastEl,
        addEventListener: (type: string, fn: (e: unknown) => void) => {
          listeners.set(type, fn);
        },
        removeEventListener: (type: string) => {
          listeners.delete(type);
        },
      };

      const cleanup = mod.initAntiTheft(fakeDoc);
      expect(imgEl.draggable).toBe(false);

      let imgContextBlocked = false;
      listeners.get('contextmenu')?.({
        target: imgEl,
        preventDefault: () => {
          imgContextBlocked = true;
        },
      });
      expect(imgContextBlocked).toBe(true);
      expect(toastEl.textContent).toBe('禁止未经授权保存');

      let imgDragBlocked = false;
      listeners.get('dragstart')?.({
        target: imgEl,
        preventDefault: () => {
          imgDragBlocked = true;
        },
      });
      expect(imgDragBlocked).toBe(true);

      let linkContextBlocked = false;
      listeners.get('contextmenu')?.({
        target: linkEl,
        preventDefault: () => {
          linkContextBlocked = true;
        },
      });
      expect(linkContextBlocked).toBe(false);

      cleanup();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
