/**
 * S0 壳层基线：4 张固定视口截图 + 壳层的语义断言。
 *
 * 截图只证明「看起来没变」；侧栏宽度、推挤 / 覆盖、body 不滚动、焦点归还
 * 仍用尺寸 / 属性 / 焦点断言证明，二者互不替代（testing.md §4.7）。
 */
import { expect, test } from '@playwright/test';

import {
  closeDrawerWithTrigger,
  expectDrawerHidden,
  expectDrawerVisible,
  expectScreenshot,
  openDrawerWithTrigger,
  openStudio,
  openStudioRoute,
  readShellMetrics,
  resetVisualProject,
} from './helpers.js';

test.beforeEach(() => {
  resetVisualProject();
});

test('壳层基线：1366×900 抽屉展开（推挤式）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudio(page);
  await expectDrawerVisible(page);

  const metrics = await readShellMetrics(page);
  expect(metrics.sidebarWidth).toBe(192);
  expect(metrics.drawerWidth).toBe(320);
  expect(metrics.drawerPosition).toBe('relative');
  expect(metrics.mainWidth).toBe(854);
  expect(metrics.htmlOverflow).toBe('hidden');
  expect(metrics.bodyOverflow).toBe('hidden');
  expect(metrics.mainOverflow).toBe('auto');
  expect(metrics.sidebarOverflow).toBe('auto');
  expect(metrics.drawerOverflow).toBe('auto');

  await expectScreenshot(page, 'shell-1366x900-drawer-open.png');
});

test('壳层基线：1366×900 抽屉收起', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudio(page);
  await closeDrawerWithTrigger(page);
  await expectDrawerHidden(page);
  await expect.poll(async () => (await readShellMetrics(page)).mainWidth).toBe(1174);

  const metrics = await readShellMetrics(page);
  expect(metrics.drawerPosition).toBe('relative');
  expect(metrics.drawerWidth).toBe(320);
  expect(metrics.bodyOverflow).toBe('hidden');

  await expectScreenshot(page, 'shell-1366x900-drawer-closed.png');
});

test('壳层基线：1120×900 抽屉收起（覆盖式）', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 900 });
  await openStudio(page);

  // <1366 默认收起；手动展开是覆盖式：主区保持 928，抽屉浮在上面。
  await expectDrawerHidden(page);
  await openDrawerWithTrigger(page);
  await expectDrawerVisible(page);
  const opened = await readShellMetrics(page);
  expect(opened.drawerPosition).toBe('fixed');
  expect(opened.mainWidth).toBe(928);

  await closeDrawerWithTrigger(page);
  await expectDrawerHidden(page);
  const metrics = await readShellMetrics(page);
  expect(metrics.sidebarWidth).toBe(192);
  expect(metrics.drawerWidth).toBe(320);
  expect(metrics.drawerPosition).toBe('fixed');
  expect(metrics.mainWidth).toBe(928);
  expect(metrics.htmlOverflow).toBe('hidden');
  expect(metrics.bodyOverflow).toBe('hidden');
  expect(metrics.mainOverflow).toBe('auto');
  expect(metrics.sidebarOverflow).toBe('auto');
  expect(metrics.drawerOverflow).toBe('auto');

  await expectScreenshot(page, 'shell-1120x900-drawer-closed.png');
});

test('壳层基线：900×600 抽屉收起（最小视口）', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await openStudio(page);

  await expectDrawerHidden(page);
  await openDrawerWithTrigger(page);
  await expectDrawerVisible(page);
  const opened = await readShellMetrics(page);
  expect(opened.drawerPosition).toBe('fixed');
  expect(opened.mainWidth).toBe(708);

  await closeDrawerWithTrigger(page);
  await expectDrawerHidden(page);
  const metrics = await readShellMetrics(page);
  expect(metrics.sidebarWidth).toBe(192);
  expect(metrics.drawerWidth).toBe(320);
  expect(metrics.drawerPosition).toBe('fixed');
  expect(metrics.mainWidth).toBe(708);
  expect(metrics.htmlOverflow).toBe('hidden');
  expect(metrics.bodyOverflow).toBe('hidden');
  expect(metrics.mainOverflow).toBe('auto');
  expect(metrics.sidebarOverflow).toBe('auto');
  expect(metrics.drawerOverflow).toBe('auto');

  await expectScreenshot(page, 'shell-900x600-drawer-closed.png');
});

test('键盘：第一个停靠点是「跳到主内容」，回车聚焦主区且不改路由', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  // 从作品页进入：若跳过链接按原生 hash 跳转，路由会被打回项目总览。
  await openStudioRoute(page, 'works');
  await expect(page.getByRole('heading', { name: '作品' })).toBeVisible();

  await page.keyboard.press('Tab');
  const skip = page.locator('.psb-skip-link');
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await expect(skip).toContainText('跳到主内容');

  await page.keyboard.press('Enter');
  await expect(page.locator('#psb-main-content')).toBeFocused();
  await expect(page).toHaveURL(/#\/works$/);
  await expect(page.getByRole('heading', { name: '作品' })).toBeVisible();
});

test('键盘开合抽屉，Esc 后焦点回状态条', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudio(page);

  const trigger = page.locator('[data-psb="drawer-trigger"]');
  const drawer = page.locator('[data-psb="drawer"]');

  // 默认展开（入口在 project）；先聚焦状态条，回车收起。
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(drawer).toHaveAttribute('data-open', 'false');

  // 再回车展开：焦点进入抽屉的关闭按钮。
  await page.keyboard.press('Enter');
  await expect(drawer).toHaveAttribute('data-open', 'true');
  await expect(page.getByRole('button', { name: '关闭诊断' })).toBeFocused();

  // Esc 关闭并把焦点还给打开它的状态条。
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveAttribute('data-open', 'false');
  await expect(trigger).toBeFocused();
});

test('主题角色覆写：背景 / 文字 / 强调三个角色都被组件消费', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudio(page);

  const readColors = (): Promise<Record<string, string>> =>
    page.evaluate(() => {
      const read = (selector: string): string => {
        const element = document.querySelector(selector);
        return element === null ? '' : getComputedStyle(element).color;
      };
      const background = (selector: string): string => {
        const element = document.querySelector(selector);
        return element === null ? '' : getComputedStyle(element).backgroundColor;
      };
      return {
        shell: background('.psb-app-shell'),
        drawerTitle: read('.psb-drawer-title'),
        navActive: read('.psb-nav-item[aria-current="page"]'),
      };
    });

  const before = await readColors();
  await page.locator('.psb-theme').evaluate((theme) => {
    theme.style.setProperty('--psb-bg', 'rgb(1, 2, 3)');
    theme.style.setProperty('--psb-text', 'rgb(240, 241, 242)');
    theme.style.setProperty('--psb-accent', 'rgb(7, 8, 9)');
  });
  // reduced-motion 把全局过渡压到 0.01ms，但样式仍会先给出起始帧；轮询到落定值。
  await expect.poll(readColors).toEqual({
    shell: 'rgb(1, 2, 3)',
    drawerTitle: 'rgb(240, 241, 242)',
    navActive: 'rgb(7, 8, 9)',
  });

  // 还原三值，页面回到主题层原值（验证不残留）。
  await page.locator('.psb-theme').evaluate((theme) => {
    theme.style.removeProperty('--psb-bg');
    theme.style.removeProperty('--psb-text');
    theme.style.removeProperty('--psb-accent');
  });
  await expect.poll(readColors).toEqual(before);
});
