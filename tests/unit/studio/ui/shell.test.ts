/**
 * U-：壳结构断言（renderToStaticMarkup，SSR 初渲）。
 * 副作用都在 effect 里，初渲只有「加载中 + 壳」；导航项、三栏骨架在此可断言。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { StudioApp } from '../../../../apps/studio/src/ui/app/StudioApp.js';
import { messages } from '../../../../apps/studio/src/ui/app/messages.js';
import { ROUTE_ORDER, routeToHash } from '../../../../apps/studio/src/ui/app/router.js';
import { createMockClient } from '../../../../apps/studio/src/ui/data/mock.js';

function renderShell(): string {
  return renderToStaticMarkup(createElement(StudioApp, { client: createMockClient() }));
}

describe('StudioApp 壳结构', () => {
  it('左侧导航包含六个入口链接，顺序固定', () => {
    const html = renderShell();
    let cursor = -1;
    for (const route of ROUTE_ORDER) {
      const at = html.indexOf(`href="${routeToHash(route)}"`);
      expect(at, `缺少入口 ${route}`).toBeGreaterThan(cursor);
      cursor = at;
    }
  });

  it('当前入口带 aria-current（默认 project）', () => {
    const html = renderShell();
    expect(html).toContain('aria-current="page"');
    expect(html.indexOf('aria-current="page"')).toBeLessThan(html.indexOf('href="#/works"'));
  });

  it('导航有可访问名，主区是加载态', () => {
    const html = renderShell();
    expect(html).toContain(messages.app.navLabel);
    expect(html).toContain(messages.app.loading);
  });

  it('右栏诊断面板在壳里（aria-label 可访问名）', () => {
    const html = renderShell();
    expect(html).toContain(`aria-label="${messages.aside.heading}"`);
    expect(html).toContain(messages.aside.empty);
  });
});
