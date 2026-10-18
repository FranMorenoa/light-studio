/**
 * 手写 hash 路由（阶段 2 第一波，五个入口）。
 *
 * 为什么不引 react-router：依赖白名单（toolchain.md §4.2）没有它，五个平铺入口
 * 也用不上嵌套路由与 loader；hash 路由零依赖，Vite dev、静态 dist 与 Electron 壳
 * 下行为一致。形状只有一层、只认单段：`#/works` → `works`；空 hash、未知段或
 * 多段路径（第一波没有详情路由）一律回 `project`（项目概览是默认入口）。
 */
export type RouteId = 'project' | 'works' | 'import' | 'pages' | 'settings' | 'preview';

/** 导航顺序（左侧导航栏按此渲染，active 高亮用同一份）。 */
export const ROUTE_ORDER: readonly RouteId[] = [
  'project',
  'works',
  'import',
  'pages',
  'settings',
  'preview',
];

const HASH_PREFIX = '#/';

export function routeToHash(route: RouteId): string {
  return `${HASH_PREFIX}${route}`;
}

export function parseHash(hash: string): RouteId {
  const rest = hash.startsWith(HASH_PREFIX) ? hash.slice(HASH_PREFIX.length) : hash;
  const segment = rest.split(/[?#]/, 1)[0] ?? '';
  return (ROUTE_ORDER as readonly string[]).includes(segment) ? (segment as RouteId) : 'project';
}

/** 读取当前路由；Node/SSR 环境（单测）没有 window，回默认入口。 */
export function readCurrentRoute(): RouteId {
  return typeof window === 'undefined' ? 'project' : parseHash(window.location.hash);
}
