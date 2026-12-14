import { describe, expect, it } from 'vitest';
import { createBlockPageView } from '../../../packages/compose/src/block-manifest.js';
import { resolvePageBlocks } from '../../../packages/compose/src/resolve-blocks.js';
import { renderBlockPage } from '../../../packages/site-runtime/src/blocks.js';
import { hash, page, snapshot } from '../compose/block-helpers.js';

describe('S5 neutral SSR', () => {
  it('renders an accessible empty page without JavaScript', () => {
    const source = snapshot([page([])]);
    source.project.addresses.zh = { P1: 'index' };
    const resolved = resolvePageBlocks(source.pages[0]!, source, { locale: 'zh', sha256Hex: hash });
    const view = { ...createBlockPageView(source, resolved), localeSwitcher: 'hidden' as const };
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
});
