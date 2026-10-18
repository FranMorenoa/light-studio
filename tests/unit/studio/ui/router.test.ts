/**
 * U-：hash 路由的解析与序列化（纯函数，五个入口 + 未知段回退）。
 */
import { describe, expect, it } from 'vitest';

import { parseHash, routeToHash } from '../../../../apps/studio/src/ui/app/router.js';
import { ROUTE_ORDER } from '../../../../apps/studio/src/ui/app/router.js';

describe('parseHash', () => {
  it('空 hash 与根 hash 回默认入口 project', () => {
    expect(parseHash('')).toBe('project');
    expect(parseHash('#/')).toBe('project');
  });

  it('五个入口都能解析', () => {
    for (const route of ROUTE_ORDER) {
      expect(parseHash(routeToHash(route))).toBe(route);
    }
  });

  it('未知段与多段路径都回 project（第一波只有单段入口）', () => {
    expect(parseHash('#/nope')).toBe('project');
    expect(parseHash('#/works/extra')).toBe('project');
  });

  it('带查询串时取路径段', () => {
    expect(parseHash('#/preview?device=tablet')).toBe('preview');
  });
});

describe('routeToHash', () => {
  it('生成 #/ 前缀的链接地址', () => {
    expect(routeToHash('works')).toBe('#/works');
    expect(routeToHash('settings')).toBe('#/settings');
  });

  it('与 parseHash 互逆', () => {
    for (const route of ROUTE_ORDER) {
      expect(parseHash(routeToHash(route))).toBe(route);
    }
  });
});
