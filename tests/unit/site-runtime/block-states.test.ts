import { describe, expect, it } from 'vitest';
import {
  composeBlockPages,
  createBlockPageView,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import type { BlockSourceSnapshot, PageV2 } from '../../../packages/core-schema/src/index.js';
import {
  renderBlockPage,
  type BlockRenderBundle,
} from '../../../packages/site-runtime/src/index.js';
import { buildBlock, firstVariant } from '../templates/block-helpers.js';
import {
  hash,
  instance,
  page,
  resource,
  snapshot as baseSnapshot,
  review,
} from '../compose/block-helpers.js';

function snapshot(pages?: PageV2[]): BlockSourceSnapshot {
  const source = baseSnapshot(pages);
  return {
    ...source,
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
function bundle(): BlockRenderBundle {
  const built = buildBlock({
    id: 'wall',
    html: '<div>{{#items}}<img src="{{item.image}}" alt="{{item.alt}}"><p>{{item.title}}</p>{{/items}}</div>',
  });
  return {
    resource: resource(),
    bundle: {
      manifest: built.manifest,
      variant: firstVariant(built.manifest),
      html: built.files['index.html']!,
      css: built.files['style.css']!,
      files: [],
    },
  };
}
function render(
  source: BlockSourceSnapshot,
  selected: PageV2,
  purpose: 'review' | 'production' = 'review',
  bundles = [bundle()],
) {
  const resolved = resolvePageBlocks(selected, source, review);
  const view = createBlockPageView(source, resolved);
  return renderBlockPage({ page: view, bundles, purpose, sha256Hex: hash });
}
function html(result: ReturnType<typeof render>) {
  expect(result.ok).toBe(true);
  if (!result.ok) throw Error(JSON.stringify(result));
  return result.value.rendered.html;
}

describe('S5 neutral states and closed content rendering', () => {
  it('uses only declared navigation capability, preserves decorative tags and enforces neutral mode', () => {
    const selected = page();
    const source = snapshot([selected]);
    const original = bundle();
    const decorated = {
      ...original,
      bundle: {
        ...original.bundle,
        html: '<header>Decorative heading</header><footer>Decorative footer</footer>',
      },
    };
    expect(html(render(source, selected, 'review', [decorated]))).toContain('psb-neutral-header');
    const capable = {
      ...decorated,
      bundle: {
        ...decorated.bundle,
        variant: {
          ...decorated.bundle.variant,
          capabilities: { provides: ['site-navigation' as const] },
        },
      },
    };
    expect(render(source, selected, 'review', [capable]).ok).toBe(false);
    const automatic = {
      ...selected,
      layout: {
        ...selected.layout,
        chrome: { navigation: 'auto' as const, footer: 'auto' as const },
      },
    };
    const text = html(render({ ...source, pages: [automatic] }, automatic, 'review', [capable]));
    expect(text).not.toContain('psb-neutral-header');
    expect(text).toContain('psb-neutral-footer');
    expect(text).toContain('<main id="psb-main">');
  });

  it('renders consumed localized navigation and footer values with source fallback', () => {
    const selected = page([]);
    const source = snapshot([selected, page([], 'P2')]);
    const content = {
      ...source,
      project: {
        ...source.project,
        site: { ...source.project.site, footer: { zh: '本地页脚' } },
        navigation: [{ pageId: 'P2', label: { zh: '作品目录' }, order: 0 }],
      },
    };
    const text = html(render(content, selected));
    expect(text).toContain('作品目录');
    expect(text).toContain('/photos/other/index.html');
    expect(text).toContain('本地页脚');
  });
  it('renders zero results but never lets empty decoration erase real main content', () => {
    const selected = page([instance({ type: 'works', workIds: [] })]);
    const source = snapshot([selected]);
    expect(html(render(source, selected))).toContain('data-neutral-state="empty"');
    const normal = page();
    const input = {
      ...snapshot([normal]),
      resources: [
        resource({
          inputs: [
            ...resource().inputs,
            {
              name: 'caption',
              type: 'text' as const,
              required: false,
              role: 'decoration' as const,
              localizable: true,
            },
          ],
          contentRequirements: { caption: { empty: 'neutral' as const } },
        }),
      ],
    };
    expect(html(render(input, normal))).toContain('<img');
    expect(html(render(input, normal))).not.toContain('data-neutral-state="empty"');
  });
  it('blocks fixed shortage until the exact acknowledgement matches and invalidates changed content', () => {
    const selected = page();
    const source = {
      ...snapshot([selected]),
      resources: [
        resource({
          contentRequirements: {
            content: {
              minItems: 2,
              preferredItems: 3,
              maxItems: 3,
              insufficient: 'neutral-insufficient' as const,
            },
          },
        }),
      ],
    };
    const unresolved = resolvePageBlocks(selected, source, review);
    expect(render(source, selected, 'production').ok).toBe(false);
    const digest = unresolved.blocks[0]!.inputs['content']!.acknowledgementDigest;
    const confirmed = page([
      instance(undefined, {
        fallbacks: { content: { mode: 'neutral-insufficient', acknowledgedDigest: digest } },
      }),
    ]);
    expect(html(render(source, confirmed))).toContain('data-neutral-state="insufficient"');
    expect(
      html(
        render(
          { ...source, assets: source.assets.map((asset) => ({ ...asset, title: 'changed' })) },
          confirmed,
        ),
      ),
    ).toContain('data-neutral-state="invalid"');
  });
  it('renders damaged review blocks locally while keeping adjacent SSR, and production refuses them', () => {
    const selected = page([
      instance(undefined, { instanceId: 'first' }),
      instance(undefined, { instanceId: 'second', blockId: 'missing' }),
    ]);
    const source = snapshot([selected]);
    const text = html(render(source, selected));
    expect(text).toContain('<img');
    expect(text).toContain('data-neutral-state="invalid"');
    expect(text).not.toContain('private-A1');
    expect(render(source, selected, 'production').ok).toBe(false);
  });
  it('never executes an unadmitted original script and confines review failure to that block', () => {
    const selected = page();
    const base = snapshot([selected]);
    const source = {
      ...base,
      project: {
        ...base.project,
        settings: { ...base.project.settings, localeSwitcher: 'hidden' as const },
      },
    };
    const original = bundle();
    const scripted = {
      ...original,
      bundle: { ...original.bundle, script: 'throw Error("original must not run")' },
    };
    const text = html(render(source, selected, 'review', [scripted]));
    expect(text).toContain('data-neutral-state="invalid"');
    expect(text).not.toContain('<script');
    expect(render(source, selected, 'production', [scripted]).ok).toBe(false);
  });
  it('withdrawn and moved pages contain no images or previous body and retain an accessible layout', () => {
    const selected = { ...page(), withdrawn: true };
    const source = snapshot([selected]);
    const withdrawn = html(render(source, selected));
    expect(withdrawn).toContain('data-neutral-state="withdrawn"');
    expect(withdrawn).not.toContain('<img');
    expect(withdrawn).not.toContain('单图');
    const resolved = resolvePageBlocks(selected, source, review);
    const moved = renderBlockPage({
      page: {
        ...createBlockPageView(source, resolved),
        kind: 'moved-alias',
        movedTo: 'new/index.html',
      },
      bundles: [],
      purpose: 'review',
      sha256Hex: hash,
    });
    expect(html(moved)).toContain('data-neutral-state="moved"');
    expect(html(moved)).toContain('noindex');
    expect(html(moved)).not.toContain('<img');
  });
  it('binds distinct content, escapes text and switches current-work details without disk reads', () => {
    const selected = page([
      instance({ type: 'works', workIds: ['W1'] }, { instanceId: 'first' }),
      instance({ type: 'works', workIds: ['W2'] }, { instanceId: 'second' }),
    ]);
    const source = snapshot([selected]);
    const text = html(
      render(
        {
          ...source,
          works: source.works.map((work) => ({ ...work, title: '<script>alert(1)</script>' })),
        },
        selected,
      ),
    );
    expect(text).toContain('&lt;script&gt;');
    expect(text).not.toContain('<script>');
    const detail = {
      ...page([instance({ type: 'current-work', fields: ['members'] })]),
      kind: 'detail-preset' as const,
    };
    const detailSource = {
      ...source,
      pages: [detail],
      resources: [
        resource({
          inputs: [
            {
              name: 'content',
              type: 'context' as const,
              fields: ['members'],
              expand: 'members' as const,
              required: true,
              role: 'content' as const,
              localizable: false,
            },
          ],
        }),
      ],
    };
    const details = composeBlockPages(detailSource, review);
    const output = details.map((resolved) => {
      const rendered = renderBlockPage({
        page: createBlockPageView(detailSource, resolved),
        bundles: [bundle()],
        purpose: 'review',
        sha256Hex: hash,
      });
      return html(rendered);
    });
    expect(output[0]).toContain('111111111111-');
    expect(output[0]).not.toContain('222222222222-');
    expect(output[1]).toContain('222222222222-');
  });
});
