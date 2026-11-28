import { t } from '@psb/i18n';
import { escapeBlockText } from '@psb/templates/block-render';

export function neutralMessage(
  key: string,
  locale: string,
  params?: Record<string, string>,
): string {
  return t(key, params, locale.startsWith('en') ? 'en' : 'zh-CN');
}

export function renderNeutralState(
  state: 'empty' | 'insufficient' | 'invalid' | 'withdrawn' | 'moved' | 'not-found',
  input: {
    readonly locale: string;
    readonly title: string;
    readonly href: string;
    readonly heading?: boolean;
  },
): string {
  const title =
    state === 'withdrawn' || state === 'moved'
      ? neutralMessage('ui.page.' + state + '.title', input.locale, { title: input.title })
      : input.title;
  const body =
    state === 'withdrawn' || state === 'moved'
      ? neutralMessage('ui.page.' + state + '.body', input.locale, {
          title: input.title,
          href: input.href,
        })
      : neutralMessage('ui.block.' + state, input.locale);
  const tag = input.heading === false ? 'h2' : 'h1';
  return (
    '<section class="psb-neutral-state" data-neutral-state="' +
    state +
    '" role="region" aria-label="' +
    escapeBlockText(title) +
    '"><' +
    tag +
    '>' +
    escapeBlockText(title) +
    '</' +
    tag +
    '><p>' +
    escapeBlockText(body) +
    '</p>' +
    (state === 'withdrawn'
      ? ''
      : '<a href="' +
        escapeBlockText(input.href) +
        '">' +
        escapeBlockText(
          neutralMessage(
            state === 'moved' ? 'ui.block.destination' : 'ui.block.home',
            input.locale,
          ),
        ) +
        '</a>') +
    '</section>'
  );
}
