/**
 * U-：壳结构断言（renderToStaticMarkup，SSR 初渲）与真实检查状态胶囊断言。
 * 副作用都在 effect 里，初渲只有「加载中 + 壳」；顶栏、导航项、右栏诊断在此可断言。
 */
import { describe, expect, it } from 'vitest';

import {
  DiagnosticsPanel,
  DiagnosticsTrigger,
} from '../../../../apps/studio/src/ui/app/DiagnosticsPanel.js';
import { StudioApp } from '../../../../apps/studio/src/ui/app/StudioApp.js';
import { interpolate, messages } from '../../../../apps/studio/src/ui/app/messages.js';
import { NAV_GROUPS } from '../../../../apps/studio/src/ui/app/navigation.js';
import { routeToHash } from '../../../../apps/studio/src/ui/app/router.js';
import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { createClientFixture } from './client-fixture.js';

function renderShell(): string {
  return renderToStaticMarkup(createElement(StudioApp, { client: createClientFixture() }));
}

describe('StudioApp 壳结构', () => {
  it('左侧导航包含九个入口链接，按分组顺序排列', () => {
    const html = renderShell();
    let cursor = -1;
    for (const group of NAV_GROUPS) {
      const captionAt = html.indexOf(`>${messages.navGroups[group.id]}<`);
      expect(captionAt, `缺少分组 ${group.id}`).toBeGreaterThan(cursor);
      cursor = captionAt;
      for (const item of group.items) {
        const at = html.indexOf(`href="${routeToHash(item.id)}"`);
        expect(at, `缺少入口 ${item.id}`).toBeGreaterThan(cursor);
        cursor = at;
      }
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

  it('渲染 40px 一体化顶栏：PS 徽标、站点菜单触发器、待检查胶囊与预览快捷按钮', () => {
    const html = renderShell();
    expect(html).toContain('data-psb="topbar"');
    expect(html).toContain('data-psb="topbar-logo"');
    expect(html).toContain('data-psb="topbar-site-trigger"');
    expect(html).toContain('data-psb="drawer-trigger"');
    expect(html).toContain(messages.status.idle);
    expect(html).not.toContain(messages.status.pass);
    expect(html).toContain('data-psb="topbar-preview"');
    expect(html).toContain(messages.topbar.previewShortcut);
  });

  it('右栏诊断面板在壳里（aria-label 可访问名）', () => {
    const html = renderShell();
    expect(html).toContain(`aria-label="${messages.aside.heading}"`);
    expect(html).toContain(messages.aside.empty);
  });
});

describe('DiagnosticsTrigger 真实检查状态', () => {
  it('未运行检查且无问题时显示「待检查」而不是误报通过', () => {
    const html = renderToStaticMarkup(
      createElement(DiagnosticsTrigger, {
        items: [],
        open: false,
        hasChecked: false,
        variant: 'topbar',
        onToggle: () => undefined,
      }),
    );
    expect(html).toContain(messages.status.idle);
    expect(html).toContain('data-check-state="idle"');
    expect(html).toContain('data-tone="neutral"');
  });

  it('检查通过后显示「检查 · 通过」，Panel 区分空结果说明', () => {
    const trigger = renderToStaticMarkup(
      createElement(DiagnosticsTrigger, {
        items: [],
        open: false,
        hasChecked: true,
        variant: 'topbar',
        onToggle: () => undefined,
      }),
    );
    expect(trigger).toContain(messages.status.pass);
    expect(trigger).toContain('data-check-state="pass"');
    expect(trigger).toContain('data-tone="success"');

    const panel = renderToStaticMarkup(
      createElement(DiagnosticsPanel, {
        items: [],
        checking: false,
        hasChecked: true,
        onRunCheck: () => undefined,
      }),
    );
    expect(panel).toContain(messages.aside.passed);
  });

  it('有阻塞项优先显示阻塞计数，只有提示时显示提示计数', () => {
    const blocked = renderToStaticMarkup(
      createElement(DiagnosticsTrigger, {
        items: [
          {
            code: 'work.title_too_long',
            severity: 'error',
            message: '标题过长',
            targetLabel: '作品',
          },
          {
            code: 'work.missing_alt',
            severity: 'warning',
            message: '缺少说明',
            targetLabel: '作品',
          },
        ],
        open: false,
        hasChecked: true,
        variant: 'topbar',
        onToggle: () => undefined,
      }),
    );
    expect(blocked).toContain(interpolate(messages.status.blocked, { count: 1 }));
    expect(blocked).toContain('data-check-state="blocked"');
    expect(blocked).toContain('data-tone="danger"');

    const warningOnly = renderToStaticMarkup(
      createElement(DiagnosticsTrigger, {
        items: [
          {
            code: 'work.missing_alt',
            severity: 'warning',
            message: '缺少说明',
            targetLabel: '作品',
          },
        ],
        open: false,
        hasChecked: true,
        variant: 'topbar',
        onToggle: () => undefined,
      }),
    );
    expect(warningOnly).toContain(interpolate(messages.status.warnings, { count: 1 }));
    expect(warningOnly).toContain('data-check-state="warning"');
    expect(warningOnly).toContain('data-tone="warning"');
  });
});
