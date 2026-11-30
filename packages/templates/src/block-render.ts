import { createHash } from 'node:crypto';
import { parseFragment, serialize } from 'parse5';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import valueParser from 'postcss-value-parser';
import type { BlockBundle } from './block-load.js';
import { reinstanceBlock } from './reinstance-block.js';
import { adaptBlock } from './adapt-block.js';
import { parseBlockContentMarkers } from './block-markers.js';
import type { Result } from './types.js';

export interface BlockRenderItem {
  readonly image: string;
  readonly alt: string;
  readonly title: string;
  readonly href?: string;
}
interface HtmlNode {
  tagName?: string;
  nodeName?: string;
  attrs?: Array<{ name: string; value: string }>;
  childNodes?: HtmlNode[];
  value?: string;
}
export interface PreparedBlockMarkup {
  readonly html: string;
  readonly css: string;
  readonly usedUrls: readonly string[];
  readonly styleHashes: readonly string[];
}

export function escapeBlockText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function prepareBlockMarkup(
  bundle: BlockBundle,
  options: {
    readonly instanceId: string;
    readonly adapted?: boolean;
    readonly items: readonly BlockRenderItem[];
    readonly assetUrls?: Readonly<Record<string, string>>;
    readonly text?: Readonly<Record<string, string>>;
    readonly links?: Readonly<Record<string, string>>;
  },
): Result<PreparedBlockMarkup> {
  const invalid = (
    resource: string,
    reason: 'invalid-path' | 'sha256' | 'missing' = 'invalid-path',
  ): Result<never> => ({
    ok: false,
    diagnostics: [
      {
        code: 'block.resource_invalid',
        severity: 'error',
        params: { blockId: bundle.manifest.id, resource, reason },
        target: { kind: 'artifact', id: bundle.manifest.id },
      },
    ],
  });
  const namedMarkers = /\{\{(text|link)\.([a-z0-9._-]+)\}\}/g;
  const substituteNamed = (text: string): string =>
    text.replace(namedMarkers, (_marker, kind: string, key: string) => {
      const input = kind === 'text' ? options.text : options.links;
      return escapeBlockText(input?.[key] ?? '');
    });
  // An escaped user value can contain literal braces. Parse markers from the template only.
  const markup = bundle.html.replace(namedMarkers, (marker) => ' '.repeat(marker.length));
  const markers = markup.includes('{{') ? parseBlockContentMarkers(markup) : [];
  if (markers === null) return invalid('index.html');
  const content = (text: string, offset: number, itemIndex?: number): string => {
    let output = '';
    let cursor = 0;
    for (const marker of markers) {
      if (marker.kind !== 'value' || marker.start < offset || marker.end > offset + text.length)
        continue;
      const index = marker.index ?? itemIndex;
      const item = index === undefined ? undefined : options.items[index];
      if (item === undefined || marker.field === undefined)
        throw new Error('Unresolved block marker');
      const value =
        marker.field === 'counter'
          ? String(index! + 1).padStart(2, '0')
          : marker.field === 'index'
            ? String(index! + 1)
            : (item[marker.field] ?? '');
      output += substituteNamed(text.slice(cursor, marker.start - offset)) + escapeBlockText(value);
      cursor = marker.end - offset;
    }
    return output + substituteNamed(text.slice(cursor));
  };
  let html: string;
  try {
    const start = markers.find((marker) => marker.kind === 'start');
    const end = markers.find((marker) => marker.kind === 'end');
    if (start !== undefined && end !== undefined) {
      html =
        content(bundle.html.slice(0, start.start), 0) +
        options.items
          .map((_item, index) => content(bundle.html.slice(start.end, end.start), start.end, index))
          .join('') +
        content(bundle.html.slice(end.end), end.end);
    } else html = content(bundle.html, 0);
  } catch {
    return invalid('index.html', 'missing');
  }
  const adapted = options.adapted
    ? reinstanceBlock(html, bundle.css, options.instanceId, bundle.manifest.id)
    : adaptBlock({ ...bundle, html }, { instanceId: options.instanceId });
  if (!adapted.ok) return adapted;
  const mapped = options.assetUrls ?? {};
  const allowed = new Set(options.items.map((item) => item.image));
  const links = new Set([
    ...Object.values(options.links ?? {}),
    ...options.items.flatMap((item) => item.href ?? []),
  ]);
  const usedUrls = new Set<string>();
  let failed = false;
  const rewriteUrl = (url: string): string => {
    if (url.startsWith('#')) return url;
    if (allowed.has(url)) {
      usedUrls.add(url);
      return url;
    }
    const target = mapped[url] ?? mapped[url.startsWith('./') ? url.slice(2) : url];
    if (target === undefined) {
      failed = true;
      return '';
    }
    usedUrls.add(target);
    return target;
  };
  const rewriteCss = (css: string): string => {
    const parsed = postcss.parse(css, { from: undefined });
    parsed.walkAtRules((rule) => {
      if (rule.name.toLowerCase() === 'import') failed = true;
    });
    parsed.walkRules((rule) => {
      rule.selector = selectorParser((selectors) => {
        selectors.walkTags((tag) => {
          if (tag.value === 'main')
            tag.replaceWith(
              selectorParser.attribute({
                attribute: 'data-psb-content-main',
                raws: {},
                value: undefined,
              }),
            );
        });
      }).processSync(rule.selector);
    });
    parsed.walkDecls((declaration) => {
      const value = valueParser(declaration.value);
      value.walk((node) => {
        if (
          node.type === 'function' &&
          ['image-set', '-webkit-image-set', 'image', 'src'].includes(node.value.toLowerCase())
        ) {
          for (const child of node.nodes)
            if (child.type === 'string') child.value = rewriteUrl(child.value);
        }
        if (node.type !== 'function' || node.value.toLowerCase() !== 'url') return;
        const token = node.nodes[0];
        if (
          token === undefined ||
          (token.type !== 'word' && token.type !== 'string') ||
          node.nodes.length !== 1
        ) {
          failed = true;
          return false;
        }
        token.value = rewriteUrl(token.value);
        return false;
      });
      declaration.value = valueParser.stringify(value.nodes);
    });
    return parsed.toResult().css;
  };
  const fragment = parseFragment(adapted.value.html);
  const hashes = new Set<string>();
  const walk = (node: HtmlNode): void => {
    if (node.tagName === 'main') {
      node.tagName = 'div';
      node.nodeName = 'div';
      (node.attrs ??= []).push({ name: 'data-psb-content-main', value: '' });
    }
    if (
      ['iframe', 'object', 'embed', 'base', 'link', 'meta', 'form', 'script', 'style'].includes(
        node.tagName ?? '',
      )
    )
      failed = true;
    for (const attribute of node.attrs ?? []) {
      if (
        attribute.name.startsWith('on') ||
        ['srcdoc', 'srcset', 'action', 'formaction'].includes(attribute.name)
      )
        failed = true;
      if (['src', 'poster'].includes(attribute.name)) attribute.value = rewriteUrl(attribute.value);
      if (attribute.name === 'href' || attribute.name === 'xlink:href') {
        if (attribute.value === '' && node.tagName === 'a') {
          attribute.name = 'data-psb-no-link';
        } else if (!attribute.value.startsWith('#') && !links.has(attribute.value)) {
          attribute.value = rewriteUrl(attribute.value);
        }
      }
      if (attribute.name === 'style') {
        const value = rewriteCss('a{' + attribute.value + '}');
        attribute.value = value.slice(value.indexOf('{') + 1, value.lastIndexOf('}'));
        hashes.add(
          "'sha256-" + createHash('sha256').update(attribute.value).digest('base64') + "'",
        );
      }
    }
    for (const child of node.childNodes ?? []) walk(child);
  };
  let css: string;
  try {
    css = rewriteCss(adapted.value.css);
    walk(fragment);
  } catch {
    return invalid('style.css');
  }
  if (failed) return invalid('local-resources');
  return {
    ok: true,
    value: { html: serialize(fragment), css, usedUrls: [...usedUrls], styleHashes: [...hashes] },
  };
}
