/**
 * S4 站点页基线：页面列表（正常 / 空）、三栏搭建器（1366 / 1600 抽屉开 / 1120）、
 * 设置页与换版四块变更预览。
 *
 * 搭建器预览栏没有构建产物时显示「去构建」占位，夹具未构建，截图状态稳定；
 * 若后续准备脚本开始构建，需遮罩 iframe（helpers.expectScreenshot 已统一处理）。
 * 换版弹层走真实预检接口，等兼容性结论落地再截，避免截到「正在读取」。
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import {
  expectScreenshot,
  openDrawerWithTrigger,
  openStudioRoute,
  resetVisualProject,
} from './helpers.js';

const HOME_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DP001';

test.beforeEach(() => {
  resetVisualProject();
});

async function openPages(page: Page): Promise<void> {
  await openStudioRoute(page, 'pages');
  await expect(page.getByRole('heading', { name: '页面', exact: true })).toBeVisible();
  await expect(page.getByText('共 4 个页面')).toBeVisible();
  await expect(page.locator('[data-psb="pages-page"] table')).toBeVisible();
}

async function openBuilder(page: Page, narrow = false): Promise<void> {
  await openStudioRoute(page, `pages/${HOME_PAGE}`);
  await expect(page.getByRole('heading', { name: '编辑页面' })).toBeVisible();
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();
  if (narrow) {
    // 窄屏（<1200px，Wave 13 S1）：结构栏退场进抽屉，等待画布常驻的模块卡片。
    await expect(page.locator('[data-psb="builder-grid"]')).toHaveAttribute('data-narrow', 'true');
    await expect(page.getByTestId('builder-card-2')).toBeVisible();
    return;
  }
  await expect(page.getByTestId('page-modules-list')).toBeVisible();
  await expect(page.locator('[data-testid="page-modules-list"] > li')).toHaveCount(3);
}

test('页面列表基线：1366×900', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openPages(page);
  await expectScreenshot(page, 'pages-1366x900.png');
});

test('页面列表基线：1366×900 新建向导开态（W12 S2-R1）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openPages(page);
  await page.getByRole('button', { name: '新建页面' }).click();
  // SideDialog 是 Portal 内容：等弹层出现再截（侧栏被遮罩压暗是预期状态）。
  await expect(page.locator('[data-psb="page-create-drawer"]')).toBeVisible();
  await expectScreenshot(page, 'pages-1366x900-create-open.png');
});

test('页面列表基线：1366×900 末行菜单开态（W12 S2-R2）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openPages(page);
  // 末行（详情预设）菜单开态：Base UI Menu 在传送门里定位（碰撞翻转后落在
  // 触发器上方也在视口内），锁住弹层外观与位置。
  const triggers = page.locator('[data-psb="page-menu"]');
  await triggers.nth((await triggers.count()) - 1).click();
  await expect(page.locator('.psb-row-menu-list')).toBeVisible();
  await expect(page.locator('.psb-row-menu-list [data-psb="page-delete"]')).toBeVisible();
  await expectScreenshot(page, 'pages-1366x900-menu-open.png');
});

test('导航编辑页基线：1366×900（W12 S2-R1）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudioRoute(page, 'navigation');
  await expect(page.getByRole('heading', { name: '导航', exact: true })).toBeVisible();
  await expect(page.locator('[data-psb="navigation-entry"]').first()).toBeVisible();
  await expectScreenshot(page, 'navigation-1366x900.png');
});

test('页面列表基线：1366×900 空态', async ({ page }) => {
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const envelope = (await response.json()) as {
      readonly ok?: unknown;
      readonly value?: Record<string, unknown> & { readonly counts?: Record<string, number> };
    };
    if (envelope.ok !== true) {
      await route.fulfill({ response });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...envelope,
        value: {
          ...envelope.value,
          counts: { ...(envelope.value?.counts ?? {}), pages: 0 },
          pages: [],
        },
      }),
    });
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudioRoute(page, 'pages');
  await expect(page.getByRole('heading', { name: '页面', exact: true })).toBeVisible();
  await expect(page.getByText('还没有页面')).toBeVisible();
  await expectScreenshot(page, 'pages-1366x900-empty.png');
});

test('搭建器基线：1366×900', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openBuilder(page);
  await expectScreenshot(page, 'builder-1366x900.png');
});

test('搭建器基线：1600×900 抽屉展开', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openBuilder(page);
  // pages 路由默认收起；显式展开验证三栏 + 抽屉在宽屏下的完整布局。
  await openDrawerWithTrigger(page);
  await expectScreenshot(page, 'builder-1600x900-drawer-open.png');
});

test('搭建器基线：1120×900（抽屉收起；W13 S1 起窄屏降抽屉）', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 900 });
  await openBuilder(page, true);
  await expect(page.locator('[data-psb="drawer"]')).toHaveAttribute('data-open', 'false');
  await expectScreenshot(page, 'builder-1120x900.png');
});

/* ---- W12 S6：搭建器四态新增基线（空页 / 选中模块 / 取材抽屉 / 预览模式）---- */

test('搭建器基线：1366×900 空页（W12 S6）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudioRoute(page, 'pages');
  await expect(page.getByRole('link', { name: '首页' })).toBeVisible();
  // 建一个空页承载「空模块画布」形态（创建走真实写路径，用例内自建自截）。
  const created = await page.evaluate(async () => {
    const token = window.sessionStorage.getItem('psb.studio.token') ?? '';
    const response = await fetch('/api/content/page', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-psb-token': token },
      body: JSON.stringify({ kind: 'custom', title: '空白页', address: 'blank-canvas' }),
    });
    return (await response.json()) as { ok: boolean; value?: { id: string } };
  });
  expect(created.ok).toBe(true);
  await openStudioRoute(page, `pages/${created.value?.id ?? ''}`);
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();
  await expect(page.getByTestId('page-modules-empty')).toBeVisible();
  await expectScreenshot(page, 'builder-1366x900-empty-page.png');
});

test('搭建器基线：1366×900 选中模块（检查器展开字段，W12 S6）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openBuilder(page);
  await page.getByTestId('module-1-select').click();
  await expect(page.getByTestId('module-1-title')).toBeVisible();
  await expectScreenshot(page, 'builder-1366x900-module-selected.png');
});

test('搭建器基线：1366×900 取材抽屉开态（W12 S6）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openBuilder(page);
  // 首页第 2 个模块是章节（fixed 取材，夹具口径）：选中后从检查器开作品选择器。
  await page.getByTestId('module-1-select').click();
  await expect(page.getByTestId('module-1-fixed-add')).toBeVisible();
  await page.getByTestId('module-1-fixed-add').click();
  await expect(page.locator('[data-psb="work-picker"]')).toBeVisible();
  await expectScreenshot(page, 'builder-1366x900-picker-open.png');
});

test('搭建器基线：1366×900 预览模式（W12 S6）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openBuilder(page);
  // 夹具未构建：预览模式显示「还没有可看的预览」占位，无 iframe，像素稳定。
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect(page.getByTestId('builder-preview-pending')).toBeVisible();
  await expectScreenshot(page, 'builder-1366x900-preview-mode.png');
});

test('设置页基线：1366×900', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudioRoute(page, 'settings');
  await expect(page.getByRole('heading', { name: '设置', exact: true })).toBeVisible();
  await expect(page.getByTestId('template-card-user-xx')).toBeVisible();
  await expect(page.getByTestId('template-card-editorial-black')).toBeVisible();
  await expectScreenshot(page, 'settings-1366x900.png');
});

test('换版变更预览基线：1366×900', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudioRoute(page, 'settings');
  await expect(page.getByTestId('template-card-editorial-black')).toBeVisible();

  // 单选输入视觉隐藏（卡片整体可点），force 勾选避免卡在 actionability。
  await page.getByRole('radio', { name: /编辑黑金/u }).check({ force: true });
  await page.getByTestId('template-preview-button').click();
  const dialog = page.locator('[data-psb="confirm-dialog"]');
  await expect(dialog).toBeVisible();
  for (const block of ['compatibility', 'retention', 'schematic', 'impact']) {
    await expect(page.getByTestId(`swap-block-${block}`)).toBeVisible();
  }
  await expect(page.getByTestId('swap-block-compatibility')).toContainText('契约版本 v1');
  await expect(page.getByRole('button', { name: '确认更换' })).toBeEnabled();
  await expectScreenshot(page, 'settings-swap-preview-1366x900.png');
});
