/**
 * U-：hash 路由的解析与序列化（纯函数，五个入口 + Wave 2 作品详情 + 未知段回退）。
 */
import { describe, expect, it } from 'vitest';

import { parseHash, routeToHash } from '../../../../apps/studio/src/ui/app/router.js';
import { parseHashRoute, workEditorHash } from '../../../../apps/studio/src/ui/app/router.js';
import { ROUTE_ORDER } from '../../../../apps/studio/src/ui/app/router.js';

describe('parseHash', () => {
  it('空 hash 与根 hash 回默认入口 project', () => {
    expect(parseHash('')).toBe('project');
    expect(parseHash('#/')).toBe('project');
  });

  it('六个入口都能解析', () => {
    for (const route of ROUTE_ORDER) {
      expect(parseHash(routeToHash(route))).toBe(route);
    }
  });

  it('未知段回 project；works 的第二段折叠成 works 页（详情由 workId 表达）', () => {
    expect(parseHash('#/nope')).toBe('project');
    expect(parseHash('#/works/extra')).toBe('works');
  });

  it('带查询串时取路径段', () => {
    expect(parseHash('#/preview?device=tablet')).toBe('preview');
  });
});

describe('parseHashRoute', () => {
  it('单段入口的 workId 恒为 null', () => {
    expect(parseHashRoute('#/works')).toEqual({ page: 'works', workId: null });
    expect(parseHashRoute('#/settings')).toEqual({ page: 'settings', workId: null });
  });

  it('#/works/<id> 解析出作品详情路由', () => {
    const id = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
    expect(parseHashRoute(`#/works/${id}`)).toEqual({ page: 'works', workId: id });
  });

  it('带查询串时取路径段、忽略参数', () => {
    expect(parseHashRoute('#/works/01JD8Q2W3X4Y5Z6A7B8C9DW001?tab=body')).toEqual({
      page: 'works',
      workId: '01JD8Q2W3X4Y5Z6A7B8C9DW001',
    });
  });

  it('尾斜杠空段折叠回列表；更深路径与未知首段都回 project', () => {
    expect(parseHashRoute('#/works/')).toEqual({ page: 'works', workId: null });
    expect(parseHashRoute('#/works/a/b')).toEqual({ page: 'project', workId: null });
    expect(parseHashRoute('#/nope/x')).toEqual({ page: 'project', workId: null });
  });
});

describe('workEditorHash', () => {
  it('生成 #/works/<id> 链接并与 parseHashRoute 互逆', () => {
    const id = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
    expect(workEditorHash(id)).toBe(`#/works/${id}`);
    expect(parseHashRoute(workEditorHash(id)).workId).toBe(id);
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
