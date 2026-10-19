/**
 * 手写 hash 路由（阶段 2；八个入口：Wave 4 S4 起加合集）。
 *
 * 为什么不引 react-router：依赖白名单（toolchain.md §4.2）没有它，平铺入口
 * 也用不上嵌套路由与 loader；hash 路由零依赖，Vite dev、静态 dist 与 Electron 壳
 * 下行为一致。形状最多两层：`#/works` → works 列表；`#/works/<id>` → 作品编辑
 * （第二段任意非空内容都当作 id，是否真是 ULID 由编辑页按接口结果处理）；
 * 空 hash、未知段或更深的路径一律回 `project`（项目概览是默认入口）。
 */
export type RouteId =
  'project' | 'works' | 'collections' | 'import' | 'library' | 'pages' | 'settings' | 'preview';

/** 导航顺序（左侧导航栏按此渲染，active 高亮用同一份）。 */
export const ROUTE_ORDER: readonly RouteId[] = [
  'project',
  'works',
  'collections',
  'import',
  'library',
  'pages',
  'settings',
  'preview',
];

/** 应用路由：六个入口之一；works 入口可带作品 id（详情/编辑页）。 */
export interface AppRoute {
  readonly page: RouteId;
  /** 仅 `#/works/<id>` 时非空；列表入口与其它入口恒为 null。 */
  readonly workId: string | null;
}

const HASH_PREFIX = '#/';

export function routeToHash(route: RouteId): string {
  return `${HASH_PREFIX}${route}`;
}

/** 作品编辑页的链接地址（WorksPage 行内链接与编辑页返回链接共用）。 */
export function workEditorHash(workId: string): string {
  return `${HASH_PREFIX}works/${workId}`;
}

export function parseHashRoute(hash: string): AppRoute {
  const rest = hash.startsWith(HASH_PREFIX) ? hash.slice(HASH_PREFIX.length) : hash;
  const path = rest.split(/[?#]/, 1)[0] ?? '';
  const segments = path.split('/').filter((segment) => segment.length > 0);
  if (segments.length === 2 && segments[0] === 'works') {
    return { page: 'works', workId: segments[1] ?? null };
  }
  const single = segments.length === 1 ? segments[0] : undefined;
  const page =
    single !== undefined && (ROUTE_ORDER as readonly string[]).includes(single)
      ? (single as RouteId)
      : 'project';
  return { page, workId: null };
}

/** 页面级的解析（导航高亮等只关心入口、不关心 id 的地方）。 */
export function parseHash(hash: string): RouteId {
  return parseHashRoute(hash).page;
}

/** 读取当前路由；Node/SSR 环境（单测）没有 window，回默认入口。 */
export function readCurrentRoute(): AppRoute {
  return typeof window === 'undefined'
    ? { page: 'project', workId: null }
    : parseHashRoute(window.location.hash);
}
