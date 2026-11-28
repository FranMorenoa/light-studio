import { SiteManifestV2Schema } from '../../packages/core-schema/src/index.js';
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { blockBrowserFixture } from '../support/block-browser.js';

test('synthetic real-build composition mechanism', async ({ page }, testInfo) => {
  const fixture = await blockBrowserFixture('s5-visual-synthetic');
  try {
    await page.goto(fixture.origin + '/photos/zh-CN/index.html');
    await expect(page.locator('main [data-block-instance]')).toHaveCount(3);
    await expect(page).toHaveScreenshot('s5-synthetic-composition.png', { fullPage: true });
    await page.screenshot({ path: testInfo.outputPath('synthetic-built.png'), fullPage: true });
    await expectResourceClosure(page, fixture.origin);
  } finally {
    await fixture.close();
  }
});

test('real exported review block through v2 planner and isolated writer', async ({
  page,
}, testInfo) => {
  const fixture = await blockBrowserFixture('s5-visual-review', 'review');
  try {
    const manifest = SiteManifestV2Schema.parse(
      JSON.parse(
        await readFile(join(fixture.directory, 'zh-CN/site-manifest.json'), 'utf8'),
      ) as unknown,
    );
    expect(manifest.purpose).toBe('review');
    const detail = manifest.pages.find((entry: { kind: string }) => entry.kind === 'detail');
    expect(detail).toBeDefined();
    if (!detail) throw Error('detail missing');
    await page.goto(fixture.origin + '/photos/zh-CN/' + detail.path);
    await expect(page.locator('[data-psb-instance]')).not.toHaveCount(0);
    await expect(page.locator('[data-neutral-state=invalid]')).toHaveCount(0);
    await expect(page.locator('[id$=parallax-bg]')).toHaveCSS(
      'background-image',
      /http:\/\/127\.0\.0\.1.*\.avif|http:\/\/127\.0\.0\.1.*\.webp/,
    );
    expect(
      await page
        .locator('[id$=parallax-bg]')
        .evaluate((element) => getComputedStyle(element).backgroundImage),
    ).not.toContain('{{');
    await expect(page).toHaveScreenshot('s5-real-review-composition.png', { fullPage: true });
    await page.screenshot({ path: testInfo.outputPath('real-review-built.png'), fullPage: true });
    await expectResourceClosure(page, fixture.origin);
  } finally {
    await fixture.close();
  }
});

/**
 * D-VIS-03：组合页资源闭包（只断言，不截图、不改基线）。
 * 样式表链接必须全部落在夹具 origin 且不重复；已发生的资源加载不得出现跨源条目。
 */
async function expectResourceClosure(page: Page, origin: string): Promise<void> {
  const audit = await page.evaluate((expectedOrigin) => {
    const hrefs = [...document.querySelectorAll('link[rel=stylesheet]')].map(
      (element) => (element as HTMLLinkElement).href,
    );
    const resources = performance.getEntriesByType('resource').map((entry) => entry.name);
    return {
      hrefs,
      duplicate: new Set(hrefs).size !== hrefs.length,
      cross: resources.filter((name) => {
        try {
          return new URL(name).origin !== expectedOrigin;
        } catch {
          return true;
        }
      }),
    };
  }, origin);
  expect(audit.hrefs.length).toBeGreaterThan(0);
  expect(audit.duplicate, 'stylesheet hrefs must not repeat').toBe(false);
  for (const href of audit.hrefs)
    expect(href, href).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/photos\//u);
  expect(audit.cross).toEqual([]);
}
