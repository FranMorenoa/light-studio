import { parseFragment, serialize } from 'parse5';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import valueParser from 'postcss-value-parser';
import { isValidInstanceId, adaptationFailure } from './adaptation-utils.js';
import type { Result } from './types.js';

interface HtmlNode {
  tagName?: string;
  attrs?: Array<{ name: string; value: string }>;
  childNodes?: HtmlNode[];
}
export function reinstanceBlock(
  html: string,
  css: string,
  instanceId: string,
  blockId: string,
): Result<{ html: string; css: string }> {
  const context = { blockId, resource: 'index.html' };
  if (!isValidInstanceId(instanceId)) return adaptationFailure(context, 'namespace-collision');
  const fragment = parseFragment(html);
  const nodes: HtmlNode[] = [];
  const walk = (node: HtmlNode): void => {
    if (node.tagName) nodes.push(node);
    for (const child of node.childNodes ?? []) walk(child);
  };
  walk(fragment as HtmlNode);
  const previous = new Set(
    nodes.flatMap((node) =>
      (node.attrs ?? [])
        .filter((attribute) => attribute.name === 'data-psb-instance')
        .map((attribute) => attribute.value),
    ),
  );
  const old = [...previous][0];
  if (
    previous.size !== 1 ||
    old === undefined ||
    !isValidInstanceId(old) ||
    nodes.some(
      (node) =>
        !node.attrs?.some(
          (attribute) => attribute.name === 'data-psb-instance' && attribute.value === old,
        ),
    )
  )
    return adaptationFailure(context, 'namespace-collision');
  const token = (value: string): string => {
    if (value === old) return instanceId;
    for (const prefix of ['--' + old + '-', old + '-', '#' + old + '--'])
      if (value.startsWith(prefix))
        return prefix.replace(old, instanceId) + value.slice(prefix.length);
    return value;
  };
  const values = (value: string): string => {
    const parsed = valueParser(value);
    parsed.walk((node) => {
      if (node.type === 'word' || node.type === 'string') node.value = token(node.value);
    });
    return valueParser.stringify(parsed.nodes);
  };
  const styles = (value: string): string => {
    const parsed = postcss.parse(value, { from: undefined });
    parsed.walkDecls((declaration) => {
      declaration.prop = token(declaration.prop);
      declaration.value = values(declaration.value);
    });
    return parsed.toString();
  };
  try {
    for (const node of nodes)
      for (const attribute of node.attrs ?? []) {
        if (attribute.name === 'data-psb-instance' || attribute.name === 'data-psb-root')
          attribute.value = instanceId;
        else if (attribute.name === 'style') {
          const parsed = styles('a{' + attribute.value + '}');
          attribute.value = parsed.slice(parsed.indexOf('{') + 1, parsed.lastIndexOf('}'));
        } else if (
          attribute.name === 'id' ||
          attribute.name === 'href' ||
          attribute.name === 'xlink:href' ||
          attribute.name === 'for' ||
          attribute.name === 'headers' ||
          attribute.name === 'list' ||
          attribute.name.startsWith('aria-')
        )
          attribute.value = attribute.value.split(' ').map(token).join(' ');
        else if (
          [
            'clip-path',
            'cursor',
            'fill',
            'filter',
            'marker-end',
            'marker-mid',
            'marker-start',
            'mask',
            'stroke',
          ].includes(attribute.name)
        )
          attribute.value = values(attribute.value);
      }
    const parsed = postcss.parse(styles(css), { from: undefined });
    parsed.walkAtRules((rule) => {
      rule.params = values(rule.params).split('.').map(token).join('.');
    });
    parsed.walkRules((rule) => {
      rule.selector = selectorParser((selectors) => {
        selectors.walk((node) => {
          if (node.type === 'id') node.value = token(node.value);
          if (node.type === 'attribute' && node.value !== undefined)
            node.setValue(token(node.value), { quoteMark: '"' });
        });
      }).processSync(rule.selector);
    });
    return { ok: true, value: { html: serialize(fragment), css: parsed.toString() } };
  } catch {
    return adaptationFailure(context, 'namespace-collision');
  }
}
