/**
 * 侧栏导航分组（B1 S0）：3 组 9 项（Wave 12 S2 起在 pages 后加导航），路由不变。
 *
 * 分组只影响壳层呈现，不引入二级菜单或权限含义；入口顺序与
 * `router.ts` 的 `ROUTE_ORDER`（解析用的全量路由）是两份数据：这里管
 * 「左侧怎么排」，那里管「哪些 hash 合法」。
 */
import type { NavIconName } from '@psb/ui-kit';

import type { RouteId } from './router.js';

export type NavGroupId = 'workspace' | 'content' | 'site';

export interface NavItem {
  readonly id: RouteId;
  readonly icon: NavIconName;
}

export interface NavGroup {
  readonly id: NavGroupId;
  readonly items: readonly NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'workspace',
    items: [
      { id: 'project', icon: 'project' },
      { id: 'import', icon: 'import' },
    ],
  },
  {
    id: 'content',
    items: [
      { id: 'works', icon: 'works' },
      { id: 'collections', icon: 'collections' },
      { id: 'library', icon: 'library' },
    ],
  },
  {
    id: 'site',
    items: [
      { id: 'pages', icon: 'pages' },
      { id: 'navigation', icon: 'navigation' },
      { id: 'settings', icon: 'settings' },
      { id: 'preview', icon: 'preview' },
    ],
  },
];

/** 抽屉与触发按钮共用同一个 id（`aria-controls`）。 */
export const DIAGNOSTICS_DRAWER_ID = 'psb-diagnostics-drawer';

/** 抽屉按路由记默认开合：总览与预览默认展开，其余收起；手动开合在本会话内保留。 */
export const DEFAULT_DRAWER_OPEN: Readonly<Record<RouteId, boolean>> = {
  project: true,
  works: false,
  collections: false,
  import: false,
  library: false,
  pages: false,
  navigation: false,
  settings: false,
  preview: true,
};

/** <1366 的覆盖式抽屉带遮罩，自动展开会挡住刚进入的页面，所以默认全收起。 */
export const DEFAULT_DRAWER_CLOSED: Readonly<Record<RouteId, boolean>> = {
  project: false,
  works: false,
  collections: false,
  import: false,
  library: false,
  pages: false,
  navigation: false,
  settings: false,
  preview: false,
};
