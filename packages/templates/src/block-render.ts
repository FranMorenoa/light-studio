import { createHash } from 'node:crypto';
import { isSafeExternalUrl, type ExifSummary, type ParamItem, type Params } from '@psb/core-schema';
import { parseFragment, serialize } from 'parse5';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import valueParser from 'postcss-value-parser';
import type { BlockBundle } from './block-load.js';
import { reinstanceBlock } from './reinstance-block.js';
import { adaptBlock } from './adapt-block.js';
import { parseBlockContentMarkers } from './block-markers.js';
import type { Result } from './types.js';

export interface BlockRenderImageVariant {
  readonly url: string;
  readonly w: number;
  readonly format: 'avif' | 'webp' | 'jpeg';
}

export interface BlockRenderItem {
  readonly image: string;
  readonly alt: string;
  readonly title: string;
  readonly href?: string;
  readonly width?: number;
  readonly height?: number;
  readonly srcset?: string;
  readonly sizes?: string;
  readonly variants?: readonly BlockRenderImageVariant[];
  readonly text?: string;
  readonly sceneNote?: string;
  readonly exif?: ExifSummary | null;
  readonly params?: readonly ParamItem[];
}
export interface BlockRenderLink {
  readonly label: string;
  readonly href: string;
  readonly external?: boolean;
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

function renderParagraphsHtml(raw: string): string {
  const normalized = raw.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  const parts = normalized
    .split(/\n{2,}/u)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  return parts.map((part) => `<p>${escapeBlockText(part).replaceAll('\n', '<br />')}</p>`).join('');
}

interface LinkLoopSpan {
  readonly start: number;
  readonly end: number;
  readonly name: string;
  readonly body: string;
}

function extractLinkLoops(
  html: string,
):
  | { readonly ok: true; readonly masked: string; readonly loops: readonly LinkLoopSpan[] }
  | { readonly ok: false } {
  const tokenRe = /\{\{(#|\/)links\.([a-z0-9._-]+)\}\}/g;
  const loops: LinkLoopSpan[] = [];
  let current: {
    readonly name: string;
    readonly start: number;
    readonly bodyStart: number;
  } | null = null;
  for (const match of html.matchAll(tokenRe)) {
    const isClose = match[1] === '/';
    const name = match[2] ?? '';
    const start = match.index;
    const end = start + match[0].length;
    if (!isClose) {
      if (current !== null) return { ok: false };
      current = { name, start, bodyStart: end };
    } else {
      if (current === null || current.name !== name) return { ok: false };
      const body = html.slice(current.bodyStart, start);
      const stripped = body.replace(
        /\{\{(?:link\.(?:href|label)|(?:text|paragraphs|link)\.[a-z0-9._-]+)\}\}/g,
        '',
      );
      if (stripped.includes('{{') || stripped.includes('}}')) return { ok: false };
      loops.push({ start: current.start, end, name, body });
      current = null;
    }
  }
  if (current !== null) return { ok: false };
  let masked = '';
  let cursor = 0;
  for (const loop of loops) {
    masked += html.slice(cursor, loop.start) + ' '.repeat(loop.end - loop.start);
    cursor = loop.end;
  }
  masked += html.slice(cursor);
  return { ok: true, masked, loops };
}

function stripControlAndWhitespace(value: string): string {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    const ch = value[index]!;
    const code = value.charCodeAt(index);
    if (code > 0x1f && code !== 0x7f && !/\s/u.test(ch)) {
      result += ch;
    }
  }
  return result;
}

function hasVisibleContent(node: HtmlNode): boolean {
  if (node.nodeName === '#text') return (node.value ?? '').trim() !== '';
  if (node.tagName === 'img' || node.tagName === 'a') return true;
  return (node.childNodes ?? []).some(hasVisibleContent);
}

function hasControlChars(value: string, allowTabNewline: boolean): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x7f) return true;
    if (code <= 0x1f) {
      if (allowTabNewline && (code === 0x09 || code === 0x0a || code === 0x0d)) continue;
      return true;
    }
  }
  return false;
}

function stripUnsafeAttrControlChars(value: string): string {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x7f || (code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d)) {
      continue;
    }
    result += value[index]!;
  }
  return result;
}

function hasBalancedParens(value: string): boolean {
  let depth = 0;
  for (let index = 0; index < value.length; index += 1) {
    const ch = value[index];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function escapeCssStringLiteral(value: string): string {
  let escaped = '';
  let index = 0;
  while (index < value.length) {
    const ch = value[index]!;
    const code = value.charCodeAt(index);
    if (ch === '\\') {
      escaped += '\\\\';
    } else if (ch === '"') {
      escaped += '\\"';
    } else if (ch === '{') {
      escaped += '\\7b ';
    } else if (ch === '}') {
      escaped += '\\7d ';
    } else if (ch === '\r') {
      if (value[index + 1] === '\n') index += 1;
      escaped += '\\a ';
    } else if (ch === '\n') {
      escaped += '\\a ';
    } else if (code <= 0x1f || code === 0x7f) {
      // 忽略其余不可见控制字符，防止注入声明终止符或坏字符。
    } else {
      escaped += ch;
    }
    index += 1;
  }
  return `"${escaped}"`;
}

const SAFE_PARAM_KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/u;
const CSS_UNSAFE_TOKEN_RE =
  /\b(?:url|image-set|-webkit-image-set|image|src|expression)\s*\(|@import|javascript\s*:/iu;

function formatSafeCssParamValue(value: string | number | boolean): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  const trimmed = value.trim();
  if (trimmed === '') return '""';
  if (
    trimmed.length <= 256 &&
    !hasControlChars(trimmed, false) &&
    !trimmed.includes(';') &&
    !trimmed.includes('{') &&
    !trimmed.includes('}') &&
    !trimmed.includes('\\') &&
    !trimmed.includes('"') &&
    !trimmed.includes("'") &&
    !trimmed.includes('/*') &&
    !trimmed.includes('*/') &&
    hasBalancedParens(trimmed) &&
    !CSS_UNSAFE_TOKEN_RE.test(trimmed)
  ) {
    return trimmed;
  }
  return escapeCssStringLiteral(value);
}

interface PreparedBlockParam {
  readonly attrName: string;
  readonly attrValue: string;
  readonly cssProp: string;
  readonly cssValue: string;
}

function prepareBlockParams(params: Params | undefined): readonly PreparedBlockParam[] {
  if (params === undefined) return [];
  const entries: PreparedBlockParam[] = [];
  const keys = Object.keys(params).sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  for (const key of keys) {
    if (!SAFE_PARAM_KEY_RE.test(key)) continue;
    const raw = params[key];
    if (
      typeof raw !== 'string' &&
      typeof raw !== 'boolean' &&
      !(typeof raw === 'number' && Number.isFinite(raw))
    ) {
      continue;
    }
    const attrValue =
      typeof raw === 'boolean'
        ? raw
          ? 'true'
          : 'false'
        : typeof raw === 'number'
          ? String(raw)
          : stripUnsafeAttrControlChars(raw);
    entries.push({
      attrName: `data-psb-param-${key.toLowerCase()}`,
      attrValue,
      cssProp: `--psb-param-${key}`,
      cssValue: formatSafeCssParamValue(raw),
    });
  }
  return entries;
}

const SRCSET_DESCRIPTOR_RE = /^(?:[1-9]\d*w|[1-9]\d*(?:\.\d+)?x)$/u;

function parseAndValidateSrcset(
  rawSrcset: string,
  item: BlockRenderItem,
): readonly string[] | null {
  if (hasControlChars(rawSrcset, false)) return null;
  const allowedUrls = new Set<string>([
    item.image,
    ...(item.variants ?? []).map((variant) => variant.url),
  ]);
  const validatedUrls: string[] = [];
  for (const segment of rawSrcset.split(',')) {
    const trimmed = segment.trim();
    if (trimmed === '') return null;
    const parts = trimmed.split(/\s+/u);
    if (parts.length === 0 || parts.length > 2) return null;
    const url = parts[0]!;
    if (url === '' || url.startsWith('//')) return null;
    const stripped = stripControlAndWhitespace(url);
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(stripped)) return null;
    if (!allowedUrls.has(url)) return null;
    if (parts.length === 2 && !SRCSET_DESCRIPTOR_RE.test(parts[1]!)) return null;
    validatedUrls.push(url);
  }
  return validatedUrls.length > 0 ? validatedUrls : null;
}

export function prepareBlockMarkup(
  bundle: BlockBundle,
  options: {
    readonly instanceId: string;
    readonly adapted?: boolean;
    readonly items: readonly BlockRenderItem[];
    readonly params?: Params;
    readonly assetUrls?: Readonly<Record<string, string>>;
    readonly text?: Readonly<Record<string, string>>;
    readonly links?: Readonly<Record<string, string>>;
    readonly linkLists?: Readonly<Record<string, readonly BlockRenderLink[]>>;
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
  const extracted = extractLinkLoops(bundle.html);
  if (!extracted.ok) return invalid('index.html');
  const namedMarkers = /\{\{(text|paragraphs|link)\.([a-z0-9._-]+)\}\}/g;
  const substituteNamed = (text: string): string =>
    text.replace(namedMarkers, (_marker, kind: string, key: string) => {
      if (kind === 'paragraphs') return renderParagraphsHtml(options.text?.[key] ?? '');
      if (kind === 'text') {
        const raw = (options.text?.[key] ?? '').replaceAll('\r\n', '\n').replaceAll('\r', '\n');
        return escapeBlockText(raw);
      }
      return escapeBlockText(options.links?.[key] ?? '');
    });
  const substituteLoopBody = (body: string, entry: BlockRenderLink): string =>
    body.replace(
      /\{\{(link\.href|link\.label|(text|paragraphs|link)\.([a-z0-9._-]+))\}\}/g,
      (_marker, full: string, kind: string | undefined, key: string | undefined) => {
        if (full === 'link.href') return escapeBlockText(entry.href);
        if (full === 'link.label') return escapeBlockText(entry.label);
        if (kind === 'paragraphs' && key !== undefined)
          return renderParagraphsHtml(options.text?.[key] ?? '');
        if (kind === 'text' && key !== undefined)
          return escapeBlockText(
            (options.text?.[key] ?? '').replaceAll('\r\n', '\n').replaceAll('\r', '\n'),
          );
        if (kind === 'link' && key !== undefined)
          return escapeBlockText(options.links?.[key] ?? '');
        return '';
      },
    );
  const substituteSlice = (startOffset: number, endOffset: number): string => {
    let output = '';
    let cursor = startOffset;
    for (const loop of extracted.loops) {
      if (loop.end <= startOffset || loop.start >= endOffset) continue;
      if (loop.start < startOffset || loop.end > endOffset) {
        throw new Error('Link loop crosses items boundary');
      }
      output += substituteNamed(bundle.html.slice(cursor, loop.start));
      const entries = options.linkLists?.[loop.name] ?? [];
      output += entries.map((entry) => substituteLoopBody(loop.body, entry)).join('');
      cursor = loop.end;
    }
    return output + substituteNamed(bundle.html.slice(cursor, endOffset));
  };
  // An escaped user value can contain literal braces. Parse markers from the template only.
  const markup = extracted.masked.replace(namedMarkers, (marker) => ' '.repeat(marker.length));
  const markers = markup.includes('{{') ? parseBlockContentMarkers(markup) : [];
  if (markers === null) return invalid('index.html');
  const content = (offset: number, length: number, itemIndex?: number): string => {
    let output = '';
    let cursor = offset;
    const endOffset = offset + length;
    for (const marker of markers) {
      if (marker.kind !== 'value' || marker.start < offset || marker.end > endOffset) continue;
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
      output += substituteSlice(cursor, marker.start) + escapeBlockText(value);
      cursor = marker.end;
    }
    return output + substituteSlice(cursor, endOffset);
  };
  let html: string;
  try {
    const start = markers.find((marker) => marker.kind === 'start');
    const end = markers.find((marker) => marker.kind === 'end');
    if (start !== undefined && end !== undefined) {
      html =
        content(0, start.start) +
        options.items
          .map((_item, index) => content(start.end, end.start - start.end, index))
          .join('') +
        content(end.end, bundle.html.length - end.end);
    } else html = content(0, bundle.html.length);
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
    ...Object.values(options.linkLists ?? {}).flatMap((list) => list.map((entry) => entry.href)),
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
      const paramPrefix = `--${options.instanceId}-psb-param-`;
      value.walk((node) => {
        if (node.type === 'function' && node.value.toLowerCase() === 'var') {
          const property = node.nodes.find((child) => child.type === 'word');
          if (property?.type === 'word' && property.value.startsWith(paramPrefix)) {
            property.value = `--psb-param-${property.value.slice(paramPrefix.length)}`;
          }
        }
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
  const paramEntries = prepareBlockParams(options.params);
  const itemByImageUrl = new Map<string, BlockRenderItem>();
  for (const item of options.items) {
    if (!itemByImageUrl.has(item.image)) {
      itemByImageUrl.set(item.image, item);
    }
  }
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
    const nodeAttrs = node.attrs;
    if (
      paramEntries.length > 0 &&
      nodeAttrs !== undefined &&
      nodeAttrs.some(
        (attribute) => attribute.name === 'data-psb-root' && attribute.value === options.instanceId,
      )
    ) {
      for (const entry of paramEntries) {
        const existingAttr = nodeAttrs.find((attribute) => attribute.name === entry.attrName);
        if (existingAttr === undefined) {
          nodeAttrs.push({ name: entry.attrName, value: entry.attrValue });
        } else {
          existingAttr.value = entry.attrValue;
        }
      }
      const paramStyleDecls = paramEntries
        .map((entry) => `${entry.cssProp}:${entry.cssValue}`)
        .join(';');
      const styleAttr = nodeAttrs.find((attribute) => attribute.name === 'style');
      if (styleAttr === undefined) {
        nodeAttrs.push({ name: 'style', value: paramStyleDecls });
      } else {
        const trimmedStyle = styleAttr.value.trim().replace(/;+$/u, '');
        styleAttr.value =
          trimmedStyle === '' ? paramStyleDecls : `${trimmedStyle};${paramStyleDecls}`;
      }
    }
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
        } else if (!attribute.value.startsWith('#')) {
          const stripped = stripControlAndWhitespace(attribute.value);
          if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(stripped)) {
            if (!isSafeExternalUrl(attribute.value) || !links.has(attribute.value)) {
              failed = true;
            }
          } else if (!links.has(attribute.value)) {
            attribute.value = rewriteUrl(attribute.value);
          }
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
    if (node.tagName === 'img') {
      const srcAttr = node.attrs?.find((attribute) => attribute.name === 'src');
      const matchedItem = srcAttr === undefined ? undefined : itemByImageUrl.get(srcAttr.value);
      if (matchedItem !== undefined) {
        const attrs = (node.attrs ??= []);
        if (
          matchedItem.width !== undefined &&
          Number.isInteger(matchedItem.width) &&
          matchedItem.width > 0 &&
          !attrs.some((attribute) => attribute.name === 'width')
        ) {
          attrs.push({ name: 'width', value: String(matchedItem.width) });
        }
        if (
          matchedItem.height !== undefined &&
          Number.isInteger(matchedItem.height) &&
          matchedItem.height > 0 &&
          !attrs.some((attribute) => attribute.name === 'height')
        ) {
          attrs.push({ name: 'height', value: String(matchedItem.height) });
        }
        if (matchedItem.srcset !== undefined && matchedItem.srcset.trim() !== '') {
          const validatedUrls = parseAndValidateSrcset(matchedItem.srcset, matchedItem);
          if (validatedUrls === null) {
            failed = true;
          } else {
            for (const url of validatedUrls) {
              usedUrls.add(url);
            }
            attrs.push({ name: 'srcset', value: matchedItem.srcset });
            if (
              matchedItem.sizes !== undefined &&
              matchedItem.sizes.trim() !== '' &&
              !attrs.some((attribute) => attribute.name === 'sizes')
            ) {
              attrs.push({ name: 'sizes', value: matchedItem.sizes });
            }
          }
        }
      }
    }
    if (node.tagName === 'a') {
      const hrefAttr = node.attrs?.find((attribute) => attribute.name === 'href');
      if (hrefAttr !== undefined && /^https?:\/\//i.test(hrefAttr.value)) {
        const attrs = (node.attrs ??= []);
        if (!attrs.some((attribute) => attribute.name === 'target')) {
          attrs.push({ name: 'target', value: '_blank' });
        }
        const relAttr = attrs.find((attribute) => attribute.name === 'rel');
        const tokens = new Set(
          (relAttr?.value ?? '')
            .split(/\s+/u)
            .map((token) => token.trim().toLowerCase())
            .filter(Boolean),
        );
        tokens.add('noopener');
        tokens.add('noreferrer');
        const nextRel = [...tokens].join(' ');
        if (relAttr === undefined) attrs.push({ name: 'rel', value: nextRel });
        else relAttr.value = nextRel;
      }
    }
    if (node.childNodes !== undefined) {
      const kept: HtmlNode[] = [];
      for (const child of node.childNodes) {
        walk(child);
        const omitIndex =
          child.attrs?.findIndex((attribute) => attribute.name === 'data-psb-omit-empty') ?? -1;
        if (omitIndex !== -1) {
          if (!hasVisibleContent(child)) continue;
          child.attrs?.splice(omitIndex, 1);
        }
        kept.push(child);
      }
      node.childNodes = kept;
    }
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
