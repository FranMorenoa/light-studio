import { SOURCE_LOCALE, t } from '@psb/i18n';
import type { Locale } from '@psb/i18n';
import type { ComposedPage, RenderedPage } from '@psb/core-schema';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';

import { create } from './element.js';
import { resolveHref } from './href.js';
import { ok } from './result.js';
import type { Result } from './result.js';
import type { RenderContext } from './render-context.js';

/**
 * 旧地址页与撤下页（build-output.md §9；ADR-0016 D-069）。
 *
 * 两页都是**完整 HTML**，且都是终端页：不做自动跳转（禁 `meta refresh`、禁脚本），
 * 只给 `noindex` 与一条可读的说明。文案只用 i18n 预置键，渲染器不拼句子。
 */

function messageLocale(locale: string): Locale {
  return locale === 'en' ? 'en' : SOURCE_LOCALE;
}

function message(key: string, ctx: RenderContext, params?: Record<string, string>): string {
  return t(key, params, messageLocale(ctx.locale));
}

function shell(input: {
  page: ComposedPage;
  ctx: RenderContext;
  title: string;
  children: ReactNode[];
}): RenderedPage {
  const { page, ctx, title } = input;
  const html = create(
    'html',
    { lang: ctx.locale },
    create(
      'head',
      null,
      create('meta', { charSet: 'utf-8' }),
      create('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
      create('title', null, title),
      create('meta', { name: 'robots', content: 'noindex' }),
    ),
    create(
      'body',
      { className: 'tpl-canvas' },
      create('main', { className: 'tpl-stack' }, ...input.children),
    ),
  );
  return {
    kind: page.kind,
    path: page.path,
    html: `<!doctype html>\n${renderToStaticMarkup(html)}`,
  };
}

/** 旧地址页：标题 + 「已移至新地址」+ 指向 `movedTo` 的链接（不再有别的动作）。 */
export function renderMovedAlias(input: {
  page: ComposedPage;
  ctx: RenderContext;
}): Promise<Result<RenderedPage>> {
  const { page, ctx } = input;
  const title = message('ui.page.moved.title', ctx, { title: page.title });
  const movedTo = page.movedTo;
  const href =
    movedTo === null
      ? null
      : resolveHref({ from: page.path, to: movedTo.path, basePath: ctx.basePath });
  const body: ReactNode[] = [
    create('h1', { key: 'title', className: 'tpl-title' }, title),
    create(
      'p',
      { key: 'body', className: 'tpl-lede' },
      message('ui.page.moved.body', ctx, { title: page.title, href: href ?? '' }),
    ),
    href === null || movedTo === null
      ? null
      : create('p', { key: 'link' }, create('a', { className: 'tpl-link', href }, movedTo.title)),
  ];
  return Promise.resolve(ok(shell({ page, ctx, title, children: body })));
}

/** 撤下页：标题 + 「已撤下」说明，**没有**去向链接，也没有任何跳转。 */
export function renderWithdrawn(input: {
  page: ComposedPage;
  ctx: RenderContext;
}): Promise<Result<RenderedPage>> {
  const { page, ctx } = input;
  const title = message('ui.page.withdrawn.title', ctx, { title: page.title });
  const body: ReactNode[] = [
    create('h1', { key: 'title', className: 'tpl-title' }, title),
    create(
      'p',
      { key: 'body', className: 'tpl-lede' },
      message('ui.page.withdrawn.body', ctx, { title: page.title }),
    ),
  ];
  return Promise.resolve(ok(shell({ page, ctx, title, children: body })));
}
