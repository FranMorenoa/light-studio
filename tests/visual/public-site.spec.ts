/**
 * 公开站视觉基线（B2 S0）——重建前先落 `site-*` 基线，后续切片覆盖更新。
 *
 * 数据面：`prepare-site.mjs` 已把 `tests/fixtures/typical` 副本按内置
 * `editorial-black` 构建成 `dist/<locale>/`，`serve-site.mjs` 在 4326 静态伺服。
 * 公开站无登录态，不需要令牌注入；等待与禁动画参数沿用
 * `helpers.expectScreenshot`（字体/图片 decode + 全局 `animations: 'disabled'`）。
 *
 * 五种版式各一张 1366×900：home（首页）、gallery（展列页）、detail-preset（组照
 * 详情，夹具里 `series-ridge` 带 customFields，能看到 `detail.meta` 参数区）、
 * about（关于页）、custom（prepare 补的叙事页）。多语言取 zh-CN；en 页面留待
 * 后续切片验 hreflang（任务书 §5：en 挑一张即可）。
 * B2 S1 起补手机档：home / about 各一张 390×844（任务书 §3 S1 基线），并断言
 * 390 宽不横向滚动。
 */
import { expect, test } from '@playwright/test';

import { expectScreenshot } from './helpers.js';

const SITE_ORIGIN = 'http://127.0.0.1:4326';

const SITE_PAGES = [
  { name: 'site-home-1366x900.png', path: '/zh-CN/', slot: 'page.hero' },
  { name: 'site-gallery-1366x900.png', path: '/zh-CN/portfolio/', slot: 'page.body' },
  // 已知数据面缺口（S0 盘点）：作品详情页 `moduleData: []`，`detail.gallery` 现渲染为空，
  // 详情页能断言的钩子是 `detail.meta`（series-ridge 带 customFields）。
  { name: 'site-detail-1366x900.png', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
  { name: 'site-about-1366x900.png', path: '/zh-CN/studio/', slot: 'page.body' },
  { name: 'site-custom-1366x900.png', path: '/zh-CN/notes/', slot: 'page.body' },
] as const;

/** B2 S1 起补手机档（任务书 §3 S1 基线）：home / about 各一张 390×844。 */
const SITE_MOBILE_PAGES = [
  { name: 'site-home-390x844.png', path: '/zh-CN/', slot: 'page.hero' },
  { name: 'site-about-390x844.png', path: '/zh-CN/studio/', slot: 'page.body' },
] as const;

for (const target of SITE_PAGES) {
  test(`公开站基线：${target.name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto(`${SITE_ORIGIN}${target.path}`);
    // 到的是渲染完成的产物页：站头与目标版式的钩子都在 DOM 里。
    await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
    await expect(page.locator(`[data-slot="${target.slot}"]`).first()).toBeVisible();
    await expectScreenshot(page, target.name);
  });
}

for (const target of SITE_MOBILE_PAGES) {
  test(`公开站基线：${target.name}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${SITE_ORIGIN}${target.path}`);
    await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
    await expect(page.locator(`[data-slot="${target.slot}"]`).first()).toBeVisible();
    // S1 验收口径：390 宽不横向滚动（文档元素不超视口宽）。
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(390);
    await expectScreenshot(page, target.name);
  });
}
