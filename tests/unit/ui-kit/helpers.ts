/**
 * ui-kit 单测的元素树助手。
 *
 * 为什么不用 DOM 测试库：`@testing-library/react` 不在第三方白名单（toolchain §4.2），
 * 渲染断言统一走 `renderToStaticMarkup`（见 `src/test-ssr.ts`）。
 * 为什么直接调组件函数：组件是纯函数，直接调用只创建元素、不执行 hooks，
 * 能在不启 DOM 的情况下断言回调接线（Portal 内容又不进服务端渲染输出）。
 * 注意：只能对自身不调 hooks 的组件这么做（Base UI 包裹的组件交给渲染器跑）。
 */

/** React 元素的结构化视图（测试位置解析不到 react 类型，用形状收窄）。 */
export interface ElementNode {
  readonly type: unknown;
  readonly props: Record<string, unknown>;
}

export function isElementNode(node: unknown): node is ElementNode {
  return (
    typeof node === 'object' &&
    node !== null &&
    'type' in node &&
    'props' in node &&
    typeof (node as ElementNode).props === 'object' &&
    (node as ElementNode).props !== null
  );
}

/** 深度优先遍历元素树（children 里的数组与嵌套结构都会走到）。 */
export function walkElements(node: unknown, visit: (element: ElementNode) => void): void {
  if (Array.isArray(node)) {
    for (const child of node) {
      walkElements(child, visit);
    }
    return;
  }
  if (!isElementNode(node)) {
    return;
  }
  visit(node);
  walkElements(node.props['children'], visit);
}

/** 找第一个满足条件的元素（测试里按 data-psb 钩子或特定 props 找）。 */
export function findElement(
  root: unknown,
  match: (element: ElementNode) => boolean,
): ElementNode | undefined {
  let found: ElementNode | undefined;
  walkElements(root, (element) => {
    if (found === undefined && match(element)) {
      found = element;
    }
  });
  return found;
}

/** 按 `data-psb` 钩子找元素。 */
export function findByPsb(root: unknown, psb: string): ElementNode | undefined {
  return findElement(root, (element) => element.props['data-psb'] === psb);
}

/** 按 `data-psb` 钩子找全部元素（按文档顺序）。 */
export function findAllByPsb(root: unknown, psb: string): ElementNode[] {
  const found: ElementNode[] = [];
  walkElements(root, (element) => {
    if (element.props['data-psb'] === psb) {
      found.push(element);
    }
  });
  return found;
}

/** 把元素上的回调 prop 调起来（调用方自己断言副作用）。 */
export function invokeProp(element: ElementNode, key: string, ...args: unknown[]): unknown {
  const handler = element.props[key] as ((...args: unknown[]) => unknown) | undefined;
  if (handler === undefined) {
    throw new TypeError(`元素上没有 ${key} 回调`);
  }
  return handler(...args);
}
