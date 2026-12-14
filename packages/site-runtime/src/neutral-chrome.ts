import type { BlockPageView } from '@psb/compose';
import { pageArtifactPath } from '@psb/core-schema';
import { LOCALE_NATIVE_NAMES } from '@psb/i18n';
import { escapeBlockText } from '@psb/templates/block-render';
import { resolveHref } from './href.js';
import { neutralMessage } from './neutral-state.js';

export const NEUTRAL_CHROME_CSS =
  'html,body{overflow-x:clip}picture[data-psb-picture]{display:contents}body{margin:0;background:var(--psb-bg,#fff);color:var(--psb-ink,#171717);font-family:var(--psb-font-body,system-ui,sans-serif)}body>.psb-neutral-header,body>.psb-neutral-footer{box-sizing:border-box;max-width:100%;display:flex;align-items:center;justify-content:space-between;gap:.75rem 1.5rem;flex-wrap:wrap;padding:1.25rem clamp(1rem,4vw,4rem);border-block:1px solid var(--psb-line,#ddd)}body>.psb-neutral-header a,body>.psb-neutral-footer a,.psb-neutral-state a{color:inherit}body>.psb-neutral-header nav{display:flex;align-items:center;gap:1.25rem;flex-wrap:wrap;min-width:0}body>.psb-neutral-footer p{margin:0}.psb-locale-menu{position:relative;flex-shrink:0;margin-inline-start:auto}.psb-locale-trigger{display:inline-flex;align-items:center;gap:.375rem;padding:.375rem .625rem;min-height:2rem;border:1px solid var(--psb-line,#ddd);border-radius:.375rem;background:var(--psb-surface,var(--psb-bg,#fff));color:var(--psb-ink,#171717);font:inherit;font-size:.875rem;line-height:1.2;cursor:pointer;list-style:none;transition:border-color .15s ease,background-color .15s ease}.psb-locale-trigger::-webkit-details-marker{display:none}.psb-locale-trigger:hover,.psb-locale-menu[open]>.psb-locale-trigger{border-color:var(--psb-ink,#171717)}.psb-locale-menu[open] .psb-locale-chevron{transform:rotate(180deg)}.psb-locale-popover{position:absolute;top:calc(100% + .375rem);inset-inline-end:0;inset-inline-start:auto;min-width:9.5rem;max-width:calc(100vw - 2rem);padding:.25rem;border:1px solid var(--psb-line,#ddd);border-radius:.5rem;background:var(--psb-surface,var(--psb-bg,#fff));color:var(--psb-ink,#171717);box-shadow:0 8px 24px rgba(0,0,0,.16);z-index:40;display:grid;gap:.125rem}.psb-locale-option{display:flex;align-items:center;justify-content:space-between;padding:.45rem .625rem;border-radius:.375rem;text-decoration:none;color:inherit;font-size:.875rem;line-height:1.3;white-space:nowrap}.psb-locale-option:hover{background:color-mix(in srgb,var(--psb-ink,#171717) 8%,transparent)}body>.psb-neutral-header .psb-locale-option.is-active,body>.psb-neutral-header .psb-locale-pill.is-active,body>.psb-neutral-footer .psb-locale-pill.is-active{background:var(--psb-ink,#171717);color:var(--psb-bg,#fff);border-color:var(--psb-ink,#171717);font-weight:600}.psb-locale-inline{display:inline-flex;align-items:center;gap:.375rem;flex-wrap:wrap;max-width:100%;margin-inline-start:auto}.psb-locale-pill{display:inline-flex;align-items:center;padding:.25rem .55rem;min-height:1.75rem;border:1px solid var(--psb-line,#ddd);border-radius:999px;text-decoration:none;color:inherit;font-size:.8125rem;line-height:1.2;background:var(--psb-surface,var(--psb-bg,#fff));transition:border-color .15s ease,background-color .15s ease}.psb-locale-pill:hover{border-color:var(--psb-ink,#171717)}.psb-locale-trigger:focus-visible,.psb-locale-option:focus-visible,.psb-locale-pill:focus-visible{outline:2px solid var(--psb-ink,#171717);outline-offset:2px}body>main{display:block;min-height:55dvh}body>main>.psb-page-heading,.psb-neutral-state,.psb-neutral-content{box-sizing:border-box;max-width:72rem;margin:auto;padding:clamp(1.5rem,5vw,4rem)}.psb-neutral-state{min-height:15rem;display:grid;align-content:center;gap:1rem}.psb-neutral-state h1,.psb-neutral-state h2,.psb-neutral-state p{margin:0}.psb-neutral-content img{display:block;max-width:100%;height:auto}.psb-neutral-content pre{white-space:pre-wrap;overflow-wrap:anywhere}.psb-skip{position:absolute;inset-inline-start:1rem;top:0;transform:translateY(-200%);background:#fff;color:#111;padding:1rem;z-index:9999}.psb-skip:focus{transform:none}.psb-enhancement-status{color:inherit;font:inherit;padding:1rem}@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition-duration:0.01ms!important;animation-duration:0.01ms!important;animation-delay:0ms!important}[data-block-instance]{scroll-behavior:auto}}';

export const LOCALE_SWITCHER_SCRIPT_SOURCE = String.raw`export function initLocaleSwitcher(doc = typeof document !== 'undefined' ? document : undefined) {
  if (!doc) return () => {};
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : undefined);
  const menus = Array.from(doc.querySelectorAll('details.psb-locale-menu'));
  if (menus.length === 0) return () => {};

  const onDocClick = (event) => {
    const target = event.target;
    for (const menu of menus) {
      if (!menu.open) continue;
      if (target && typeof menu.contains === 'function' && menu.contains(target)) continue;
      menu.open = false;
    }
  };

  const onKeyDown = (event) => {
    if (event.key !== 'Escape') return;
    for (const menu of menus) {
      if (!menu.open) continue;
      menu.open = false;
      const summary = menu.querySelector('summary');
      if (summary && typeof summary.focus === 'function') {
        summary.focus();
      }
    }
  };

  doc.addEventListener('click', onDocClick);
  doc.addEventListener('keydown', onKeyDown);

  const cleanup = () => {
    doc.removeEventListener('click', onDocClick);
    doc.removeEventListener('keydown', onKeyDown);
  };
  if (win && win.addEventListener) {
    win.addEventListener('pagehide', cleanup, { once: true });
  }
  return cleanup;
}

if (typeof document !== 'undefined') {
  initLocaleSwitcher(document);
}
`;

const LOCALE_SHORT_CODES: Readonly<Record<string, string>> = {
  'zh-CN': '简',
  'zh-TW': '繁',
  en: 'EN',
  ja: '日本語',
};

const GLOBE_SVG =
  '<svg class="psb-locale-icon" aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="5.75"></circle><path d="M2.5 8h11M8 2.25c1.85 2 1.85 9.5 0 11.5M8 2.25c-1.85 2-1.85 9.5 0 11.5"></path></svg>';

const CHEVRON_SVG =
  '<svg class="psb-locale-chevron" aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 6l4 4 4-4" stroke-linecap="round" stroke-linejoin="round"></path></svg>';

function localeNativeName(locale: string): string {
  if (Object.hasOwn(LOCALE_NATIVE_NAMES, locale)) {
    return LOCALE_NATIVE_NAMES[locale as keyof typeof LOCALE_NATIVE_NAMES];
  }
  return locale;
}

function localeShortCode(locale: string): string {
  if (Object.hasOwn(LOCALE_SHORT_CODES, locale)) {
    return LOCALE_SHORT_CODES[locale]!;
  }
  return locale.toUpperCase();
}

function collectEffectiveLocales(page: BlockPageView): readonly string[] {
  const raw = page.locales ?? page.hreflang.map((entry) => entry.locale);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const loc of raw) {
    if (!seen.has(loc)) {
      seen.add(loc);
      result.push(loc);
    }
  }
  return result;
}

interface LocaleLinkItem {
  readonly locale: string;
  readonly href: string;
  readonly nativeName: string;
  readonly shortCode: string;
  readonly active: boolean;
}

function buildLocaleLinks(
  page: BlockPageView,
  locales: readonly string[],
): readonly LocaleLinkItem[] {
  return locales.map((loc) => {
    const targetAddress = page.hreflang.find((entry) => entry.locale === loc)?.address ?? 'index';
    const href = resolveHref({
      from: page.locale + '/' + page.path,
      to: loc + '/' + (targetAddress === 'index' ? 'index.html' : targetAddress + '/index.html'),
      basePath: page.hreflangBasePath ?? page.basePath,
    });
    return {
      locale: loc,
      href,
      nativeName: localeNativeName(loc),
      shortCode: localeShortCode(loc),
      active: loc === page.locale,
    };
  });
}

function renderLocaleLinkAttrs(item: LocaleLinkItem): string {
  const escaped = escapeBlockText;
  return (
    'href="' +
    escaped(item.href) +
    '" hreflang="' +
    escaped(item.locale) +
    '" lang="' +
    escaped(item.locale) +
    '"' +
    (item.active ? ' aria-current="page"' : '')
  );
}

function renderLocaleSwitcher(
  page: BlockPageView,
  locales: readonly string[],
  mode: 'header-dropdown' | 'header-inline' | 'footer',
): string {
  const escaped = escapeBlockText;
  const label = escaped(neutralMessage('ui.block.languageSwitcher', page.locale));
  const items = buildLocaleLinks(page, locales);
  if (mode === 'header-dropdown') {
    const currentCode = escaped(localeShortCode(page.locale));
    const optionsHtml = items
      .map(
        (item) =>
          '<a class="psb-locale-option' +
          (item.active ? ' is-active' : '') +
          '" ' +
          renderLocaleLinkAttrs(item) +
          '><span class="psb-locale-name">' +
          escaped(item.nativeName) +
          '</span></a>',
      )
      .join('');
    return (
      '<details class="psb-locale-menu" data-psb-locale-switcher="header-dropdown"><summary class="psb-locale-trigger" aria-label="' +
      label +
      '">' +
      GLOBE_SVG +
      '<span class="psb-locale-code">' +
      currentCode +
      '</span>' +
      CHEVRON_SVG +
      '</summary><div class="psb-locale-popover" role="list">' +
      optionsHtml +
      '</div></details>'
    );
  }
  const containerClass =
    mode === 'footer' ? 'psb-locale-inline psb-locale-footer' : 'psb-locale-inline';
  const pillsHtml = items
    .map(
      (item) =>
        '<a class="psb-locale-pill' +
        (item.active ? ' is-active' : '') +
        '" ' +
        renderLocaleLinkAttrs(item) +
        ' title="' +
        escaped(item.nativeName) +
        '"><span class="psb-locale-code">' +
        escaped(mode === 'footer' ? item.nativeName : item.shortCode) +
        '</span></a>',
    )
    .join('');
  return (
    '<div class="' +
    containerClass +
    '" data-psb-locale-switcher="' +
    mode +
    '" role="navigation" aria-label="' +
    label +
    '">' +
    GLOBE_SVG +
    pillsHtml +
    '</div>'
  );
}

export function blockHref(page: BlockPageView, to: string): string {
  return resolveHref({ from: page.path, to, basePath: page.basePath });
}

export function renderNeutralChrome(
  page: BlockPageView,
  capabilities: readonly string[],
): { before: string; after: string; needsLocaleSwitcherScript: boolean } {
  const escaped = escapeBlockText;
  const effectiveLocales = collectEffectiveLocales(page);
  const mode = page.localeSwitcher ?? 'header-dropdown';
  const switcherEnabled = effectiveLocales.length > 1 && mode !== 'hidden';
  const navSuppressed = capabilities.includes('site-navigation');
  const footerSuppressed = capabilities.includes('site-footer');

  const headerSwitcher =
    switcherEnabled && !navSuppressed && (mode === 'header-dropdown' || mode === 'header-inline')
      ? renderLocaleSwitcher(page, effectiveLocales, mode)
      : '';
  const footerSwitcher =
    switcherEnabled && !footerSuppressed && mode === 'footer'
      ? renderLocaleSwitcher(page, effectiveLocales, 'footer')
      : '';

  const before =
    '<a class="psb-skip" href="#psb-main">' +
    escaped(neutralMessage('ui.block.skip', page.locale)) +
    '</a>' +
    (navSuppressed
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
        '</nav>' +
        headerSwitcher +
        '</header>');
  const after = footerSuppressed
    ? ''
    : '<footer class="psb-neutral-footer"><p>' +
      escaped(page.footer) +
      '</p>' +
      footerSwitcher +
      '</footer>';
  const needsLocaleSwitcherScript = switcherEnabled && !navSuppressed && mode === 'header-dropdown';
  return { before, after, needsLocaleSwitcherScript };
}
