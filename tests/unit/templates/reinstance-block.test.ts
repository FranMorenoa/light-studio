import { describe, expect, it } from 'vitest';
import { adaptBlock } from '../../../packages/templates/src/adapt-block.js';
import { reinstanceBlock } from '../../../packages/templates/src/reinstance-block.js';
import { buildBlock, firstVariant } from './block-helpers.js';
describe('S5 AST re-instantiation', () => {
  it('relocates ID, ARIA, SVG, variables, animation, layers and font names without double scoping', () => {
    const built = buildBlock({
      html: '<div id="card" aria-labelledby="label"><h2 id="label">Title</h2><svg><clipPath id="clip"></clipPath><rect clip-path="url(#clip)"></rect></svg></div>',
      css: ':root{--tone:red}@keyframes fade{from{opacity:0}to{opacity:1}}@layer base{#card{color:var(--tone);animation:fade 1s}}@font-face{font-family:"Test Font";src:url("./test.ttf")}h2{font-family:"Test Font"}',
    });
    const adapted = adaptBlock(
      {
        manifest: built.manifest,
        variant: firstVariant(built.manifest),
        html: built.files['index.html']!,
        css: built.files['style.css']!,
        files: [],
      },
      { instanceId: 'old' },
    );
    expect(adapted.ok).toBe(true);
    if (!adapted.ok) throw Error(JSON.stringify(adapted));
    const rendered = reinstanceBlock(adapted.value.html, adapted.value.css, 'next', 'fixture');
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) throw Error(JSON.stringify(rendered));
    expect(rendered.value.html).toContain('aria-labelledby="next--label"');
    expect(rendered.value.html).toContain('url(#next--clip)');
    expect(rendered.value.css).toContain('--next-tone');
    expect(rendered.value.css).toContain('next-fade');
    expect(rendered.value.css).toContain('next-base');
    expect(rendered.value.css).toContain('next-Test Font');
    expect(rendered.value.css).not.toContain('old');
  });
  it('rejects unadapted or mixed ownership instead of inventing a scope', () => {
    expect(reinstanceBlock('<div></div>', 'div{}', 'next', 'fixture').ok).toBe(false);
    expect(
      reinstanceBlock(
        '<div data-psb-instance="old"><span data-psb-instance="other"></span></div>',
        '',
        'next',
        'fixture',
      ).ok,
    ).toBe(false);
  });
});
