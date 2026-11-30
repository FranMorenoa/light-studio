import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createBlockPageView } from '../../../packages/compose/src/block-manifest.js';
import { resolvePageBlocks } from '../../../packages/compose/src/resolve-blocks.js';
import {
  renderBlockPage,
  type BlockRenderBundle,
} from '../../../packages/site-runtime/src/blocks.js';
import { createNodeResourceSource } from '../../../packages/skill-cli/src/block-source.js';
import { blockResourceView } from '../../../packages/templates/src/block-resource-view.js';
import { loadBlock, loadStyleFamily } from '../../../packages/templates/src/index.js';
import { hash, page, snapshot } from '../compose/block-helpers.js';

describe('S5 neutral SSR', () => {
  it('renders an accessible empty page without JavaScript', () => {
    const source = snapshot([page([])]);
    source.project.addresses.zh = { P1: 'index' };
    const resolved = resolvePageBlocks(source.pages[0]!, source, { locale: 'zh', sha256Hex: hash });
    const view = createBlockPageView(source, resolved);
    const rendered = renderBlockPage({
      page: view,
      bundles: [],
      purpose: 'production',
      sha256Hex: hash,
    });
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) throw new Error(JSON.stringify(rendered.diagnostics));
    expect(rendered.value.rendered.html).toContain('<main');
    expect(rendered.value.rendered.html).toContain('data-neutral-state="empty"');
    expect(rendered.value.rendered.html).not.toContain('<script');
  });

  it('renders folio-author, folio-pricing, and folio-contact with external links and omits empty pricing tiers', async () => {
    const familySource = createNodeResourceSource(
      join(process.cwd(), 'apps', 'site-runtime', 'style-families', 'folio-paper'),
    );
    const family = await loadStyleFamily(familySource);
    if (!family.ok) throw new Error(JSON.stringify(family.diagnostics));

    const ids = ['folio-author', 'folio-pricing', 'folio-contact'] as const;
    const bundles: BlockRenderBundle[] = [];
    for (const blockId of ids) {
      const loaded = await loadBlock(familySource, {
        blockId,
        version: '1.0.0',
        variantId: 'default',
      });
      if (!loaded.ok) throw new Error(JSON.stringify(loaded.diagnostics));
      bundles.push({
        bundle: loaded.value,
        resource: blockResourceView(loaded.value, {
          adapterVersion: '1.0.0',
          admission: 'production-approved',
          familyDigest: family.value.digest,
        }),
      });
    }

    const familyRef = {
      id: family.value.id,
      version: family.value.version,
      digest: family.value.digest,
    };
    const aboutPage = {
      ...page([
        {
          source: 'design' as const,
          instanceId: 'I_AUTH',
          blockId: 'folio-author',
          blockVersion: '1.0.0',
          variantId: 'default',
          family: familyRef,
          params: {},
          bindings: {
            heading: { type: 'text' as const, value: { zh: '摄影师简介' } },
            bio: { type: 'text' as const, value: { zh: '第一段\n第二段' } },
          },
        },
        {
          source: 'design' as const,
          instanceId: 'I_PRICE',
          blockId: 'folio-pricing',
          blockVersion: '1.0.0',
          variantId: 'default',
          family: familyRef,
          params: {},
          bindings: {
            heading: { type: 'text' as const, value: { zh: '服务报价' } },
            'tier1-name': { type: 'text' as const, value: { zh: '人像' } },
            'tier1-price': { type: 'text' as const, value: { zh: '¥1200' } },
            'tier3-name': { type: 'text' as const, value: { zh: '' } },
          },
        },
        {
          source: 'design' as const,
          instanceId: 'I_CONTACT',
          blockId: 'folio-contact',
          blockVersion: '1.0.0',
          variantId: 'default',
          family: familyRef,
          params: {},
          bindings: {
            heading: { type: 'text' as const, value: { zh: '联系合作' } },
            links: {
              type: 'links' as const,
              entries: [
                {
                  label: { zh: '作品主页' },
                  target: { type: 'external' as const, url: 'https://example.com/works' },
                },
                {
                  label: {},
                  target: { type: 'external' as const, url: 'mailto:studio@example.com' },
                },
                {
                  label: { zh: '预约电话' },
                  target: { type: 'external' as const, url: 'tel:+86-138-0000-0000' },
                },
              ],
            },
          },
        },
      ]),
      kind: 'about' as const,
      title: '关于与联系',
    };
    const source = {
      ...snapshot([aboutPage]),
      resources: bundles.map((entry) => entry.resource),
    };
    source.project.addresses.zh = { P1: 'about-contact' };

    const resolved = resolvePageBlocks(source.pages[0]!, source, { locale: 'zh', sha256Hex: hash });
    const view = createBlockPageView(source, resolved);
    const rendered = renderBlockPage({
      page: view,
      bundles,
      purpose: 'production',
      sha256Hex: hash,
    });
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) throw new Error(JSON.stringify(rendered.diagnostics));
    const html = rendered.value.rendered.html;
    expect(html).toContain('摄影师简介');
    expect(html).toContain('第一段\n第二段');
    expect(html.match(/class="tier"/g)).toHaveLength(1);
    expect(html).toContain('href="https://example.com/works"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('href="mailto:studio@example.com"');
    expect(html).toContain('>studio@example.com</a>');
    expect(html).toContain('href="tel:+86-138-0000-0000"');
    expect(html).toContain('>预约电话</a>');
    expect(html).not.toContain('contact-qr');
  });
});
