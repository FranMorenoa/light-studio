import type { BlockPageView } from '@psb/compose';
import { pageArtifactPath } from '@psb/core-schema';
import { escapeBlockText } from '@psb/templates/block-render';
import { resolveHref } from './href.js';
import { neutralMessage } from './neutral-state.js';

export const NEUTRAL_CHROME_CSS =
  'html,body{overflow-x:clip}picture[data-psb-picture]{display:contents}body{margin:0;background:var(--psb-bg,#fff);color:var(--psb-ink,#171717);font-family:var(--psb-font-body,system-ui,sans-serif)}body>.psb-neutral-header,body>.psb-neutral-footer{padding:1.25rem clamp(1rem,4vw,4rem);border-block:1px solid var(--psb-line,#ddd)}body>.psb-neutral-header a,body>.psb-neutral-footer a,.psb-neutral-state a{color:inherit}body>.psb-neutral-header nav{display:flex;gap:1.25rem;flex-wrap:wrap}body>main{display:block;min-height:55dvh}body>main>.psb-page-heading,.psb-neutral-state,.psb-neutral-content{box-sizing:border-box;max-width:72rem;margin:auto;padding:clamp(1.5rem,5vw,4rem)}.psb-neutral-state{min-height:15rem;display:grid;align-content:center;gap:1rem}.psb-neutral-state h1,.psb-neutral-state h2,.psb-neutral-state p{margin:0}.psb-neutral-content img{display:block;max-width:100%;height:auto}.psb-neutral-content pre{white-space:pre-wrap;overflow-wrap:anywhere}.psb-skip{position:absolute;inset-inline-start:1rem;top:0;transform:translateY(-200%);background:#fff;color:#111;padding:1rem;z-index:9999}.psb-skip:focus{transform:none}.psb-enhancement-status{color:inherit;font:inherit;padding:1rem}@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition-duration:0.01ms!important;animation-duration:0.01ms!important;animation-delay:0ms!important}[data-block-instance]{scroll-behavior:auto}}';

export function blockHref(page: BlockPageView, to: string): string {
  return resolveHref({ from: page.path, to, basePath: page.basePath });
}

export function renderNeutralChrome(
  page: BlockPageView,
  capabilities: readonly string[],
): { before: string; after: string } {
  const escaped = escapeBlockText;
  const before =
    '<a class="psb-skip" href="#psb-main">' +
    escaped(neutralMessage('ui.block.skip', page.locale)) +
    '</a>' +
    (capabilities.includes('site-navigation')
      ? ''
      : '<header class="psb-neutral-header"><nav aria-label="' +
        escaped(neutralMessage('ui.block.navigation', page.locale)) +
        '"><a href="' +
        escaped(blockHref(page, 'index.html')) +
        '">' +
        escaped(page.siteName) +
        '</a>' +
        page.navigation
          .map(
            (item) =>
              '<a href="' +
              escaped(blockHref(page, pageArtifactPath(item.address))) +
              '">' +
              escaped(item.label) +
              '</a>',
          )
          .join('') +
        '</nav></header>');
  const after = capabilities.includes('site-footer')
    ? ''
    : '<footer class="psb-neutral-footer"><p>' + escaped(page.footer) + '</p></footer>';
  return { before, after };
}
