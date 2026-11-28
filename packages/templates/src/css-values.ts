import valueParser from 'postcss-value-parser';

export interface ValueRewriteResult {
  readonly value: string;
  readonly missingId?: string;
}

export function namespacedProperty(property: string, instanceId: string): string {
  return property.startsWith('--') ? `--${instanceId}-${property.slice(2)}` : property;
}

export function rewriteCssValue(
  value: string,
  instanceId: string,
  idMap: ReadonlyMap<string, string>,
): ValueRewriteResult {
  const parsed = valueParser(value);
  let missingId: string | undefined;

  parsed.walk((node) => {
    if (node.type !== 'function') return undefined;

    if (node.value.toLowerCase() === 'var') {
      const property = node.nodes.find((child) => child.type === 'word');
      if (property?.type === 'word' && property.value.startsWith('--')) {
        property.value = namespacedProperty(property.value, instanceId);
      }
      return undefined;
    }

    if (node.value.toLowerCase() !== 'url') return undefined;
    const fragment = node.nodes.find((child) => child.type === 'word' || child.type === 'string');
    if (fragment === undefined) return undefined;
    const original = fragment.value.trim();
    if (!original.startsWith('#')) return undefined;
    const replacement = idMap.get(original.slice(1));
    if (replacement === undefined) {
      missingId = original.slice(1);
      return false;
    }
    fragment.value = `#${replacement}`;
    return undefined;
  });

  return missingId === undefined
    ? { value: valueParser.stringify(parsed.nodes) }
    : { value: valueParser.stringify(parsed.nodes), missingId };
}

export function rewriteInlineStyle(
  style: string,
  instanceId: string,
  idMap: ReadonlyMap<string, string>,
): ValueRewriteResult {
  const declarationList = valueParser(style);
  let missingId: string | undefined;

  declarationList.walk((node) => {
    if (node.type !== 'function') return undefined;
    if (node.value.toLowerCase() === 'var') {
      const property = node.nodes.find((child) => child.type === 'word');
      if (property?.type === 'word' && property.value.startsWith('--')) {
        property.value = namespacedProperty(property.value, instanceId);
      }
      return undefined;
    }
    if (node.value.toLowerCase() !== 'url') return undefined;
    const fragment = node.nodes.find((child) => child.type === 'word' || child.type === 'string');
    if (fragment === undefined || !fragment.value.trim().startsWith('#')) return undefined;
    const original = fragment.value.trim().slice(1);
    const replacement = idMap.get(original);
    if (replacement === undefined) {
      missingId = original;
      return false;
    }
    fragment.value = `#${replacement}`;
    return undefined;
  });

  return missingId === undefined
    ? { value: valueParser.stringify(declarationList.nodes) }
    : { value: valueParser.stringify(declarationList.nodes), missingId };
}
