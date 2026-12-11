import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { SITE_BUTTON_KIT_IDS } from '../../../../packages/core-schema/src/index.js';
import { SiteThemePanel } from '../../../../apps/studio/src/ui/components/SiteThemePanel.js';
import {
  enMessages,
  jaMessages,
  setUiLanguage,
  zhCNMessages,
  zhTWMessages,
} from '../../../../apps/studio/src/ui/app/messages.js';
import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';

const repoRoot = join(import.meta.dirname, '..', '..', '..', '..');

afterEach(() => {
  setUiLanguage('zh-CN');
});

describe('SiteThemePanel 40 套按钮家族与四语完整渲染', () => {
  it('默认视图展示全部 40 套按钮小样及 5 个分组过滤胶囊，并正确高亮选中项', () => {
    const html = renderToStaticMarkup(
      createElement(SiteThemePanel, {
        value: {
          palette: 'darkroom',
          fontPair: 'sans-modern',
          radiusTier: 'soft',
          buttonKit: 'sm-kit-04',
          scalePreset: 'standard',
        },
        onChange: () => undefined,
      }),
    );

    expect(html).toContain('data-psb="site-theme-kit-current"');
    expect(html).toContain('data-psb="site-theme-kit-groups"');
    expect(html).toContain('data-psb="site-theme-kit-group-all"');
    expect(html).toContain('data-psb="site-theme-kit-group-classic"');
    expect(html).toContain('data-psb="site-theme-kit-group-editorial"');
    expect(html).toContain('data-psb="site-theme-kit-group-craft"');
    expect(html).toContain('data-psb="site-theme-kit-group-softMinimal"');
    expect(html).toContain(zhCNMessages.siteTheme.buttonKits['sm-kit-04']);

    const buttonKitAttrMatches = html.match(/data-psb="site-theme-button-[^"]+"/g) ?? [];
    expect(buttonKitAttrMatches).toHaveLength(40);

    for (const id of SITE_BUTTON_KIT_IDS) {
      expect(html, `missing button ${id}`).toContain(`data-psb="site-theme-button-${id}"`);
      expect(html, `missing miniature preview ${id}`).toContain(`data-kit="${id}"`);
    }

    expect(html).toMatch(
      /aria-pressed="true"[^>]*data-psb="site-theme-button-sm-kit-04"|data-psb="site-theme-button-sm-kit-04"[^>]*aria-pressed="true"/,
    );
  });

  it('compact 与 disabled 状态正确传递到面板根节点与全部按钮', () => {
    const html = renderToStaticMarkup(
      createElement(SiteThemePanel, {
        value: { buttonKit: 'liquid-glass' },
        onChange: () => undefined,
        compact: true,
        disabled: true,
      }),
    );

    expect(html).toContain('data-compact="true"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('data-psb="site-theme-button-liquid-glass"');
  });

  it('四语（zh-CN / zh-TW / en / ja）均完整渲染 40 套按钮与分组名称，en 零中日文字符', () => {
    const cases = [
      { locale: 'zh-CN' as const, table: zhCNMessages },
      { locale: 'zh-TW' as const, table: zhTWMessages },
      { locale: 'en' as const, table: enMessages },
      { locale: 'ja' as const, table: jaMessages },
    ];

    for (const { locale, table } of cases) {
      setUiLanguage(locale);
      const html = renderToStaticMarkup(
        createElement(SiteThemePanel, {
          value: { buttonKit: 'corner-reticle-marks' },
          onChange: () => undefined,
        }),
      );
      expect(html).toContain(table.siteTheme.buttonKitGroups.classic);
      expect(html).toContain(table.siteTheme.buttonKitGroups.softMinimal);
      expect(html).toContain(table.siteTheme.buttonKits['corner-reticle-marks']);
      expect(html).toContain(table.siteTheme.buttonKits['sm-kit-05']);
      if (locale === 'en') {
        expect(html).not.toMatch(/[\u4e00-\u9fff\u3040-\u30ff]/u);
      }
    }
  });

  it('site-theme-panel.css 为全部 40 套按钮提供专属小样样式规则', async () => {
    const css = await readFile(
      join(repoRoot, 'apps', 'studio', 'src', 'ui', 'components', 'site-theme-panel.css'),
      'utf8',
    );
    for (const id of SITE_BUTTON_KIT_IDS) {
      expect(css, `missing miniature CSS rule for ${id}`).toContain(
        `.psb-theme-kit-preview[data-kit='${id}']`,
      );
    }
  });
});
