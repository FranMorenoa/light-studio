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

  it('renders link lists with safe target/rel attributes, paragraphs, and omits empty containers', () => {
    const html =
      '<section><div>{{paragraphs.bio}}</div>' +
      '<p class="note">{{text.note}}</p>' +
      '<div class="empty-box" data-psb-omit-empty><p>{{text.missing}}</p></div>' +
      '<ul data-psb-omit-empty>{{#links.links}}<li><a href="{{link.href}}">{{link.label}}</a></li>{{/links.links}}</ul></section>';
    const built = buildBlock({ css: '.note{white-space:pre-wrap}', html });
    const result = prepareBlockMarkup(
      {
        manifest: built.manifest,
        variant: firstVariant(built.manifest),
        html,
        css: '.note{white-space:pre-wrap}',
        files: [],
      },
      {
        instanceId: 'safe-links',
        items: [],
        text: { bio: 'Line 1\nLine 2\n\n<script>alert(1)</script>', note: 'A\r\nB' },
        linkLists: {
          links: [
            { label: 'Site {{raw}}', href: 'https://example.com', external: true },
            { label: 'Email', href: 'mailto:a@example.com', external: true },
            { label: 'Phone', href: 'tel:+86-138-0000-0000', external: true },
          ],
        },
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    expect(result.value.html).toContain('Line 1<br');
    expect(result.value.html).toContain('Line 2</p>');
    expect(result.value.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;</p>');
    expect(result.value.html).toContain('A\nB');
    expect(result.value.html).not.toContain('empty-box');
    expect(result.value.html).not.toContain('data-psb-omit-empty');
    expect(result.value.html).toContain('href="https://example.com"');
    expect(result.value.html).toContain('target="_blank"');
    expect(result.value.html).toContain('rel="noopener noreferrer"');
    expect(result.value.html).toContain('href="mailto:a@example.com"');
    expect(result.value.html).toContain('href="tel:+86-138-0000-0000"');
    expect(result.value.html).toContain('Site {{raw}}');
  });

  it('rejects unclosed link loops and unsafe href schemes', () => {
    expect(render('div{}', '<ul>{{#links.links}}<li>{{link.label}}</li></ul>').ok).toBe(false);
    expect(render('div{}', '<a href="javascript:alert(1)">x</a>').ok).toBe(false);
    expect(render('div{}', '<a href="data:text/html,hi">x</a>').ok).toBe(false);
  });
});
