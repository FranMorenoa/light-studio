import { describe, expect, it } from 'vitest';
import { prepareBlockMarkup } from '../../../packages/templates/src/block-render.js';
import { buildBlock, firstVariant } from './block-helpers.js';
function render(css: string, html = '<div>SSR</div>') {
  const built = buildBlock({ css, html });
  return prepareBlockMarkup(
    { manifest: built.manifest, variant: firstVariant(built.manifest), html, css, files: [] },
    { instanceId: 'safe', items: [] },
  );
}
describe('S5 output dependency safety', () => {
  it.each([
    '@import "https://example.invalid/style.css";',
    '@font-face{font-family:Test;src:url("https://example.invalid/font.woff2")}',
    'div{background-image:image-set("https://example.invalid/a.png" 1x)}',
  ])('rejects undeclared network dependencies: %s', (css) => {
    expect(render(css).ok).toBe(false);
  });
  it('rejects arbitrary expressions instead of evaluating them', () => {
    expect(render('div{}', '<div>{{process.env.SECRET}}</div>').ok).toBe(false);
  });
});
