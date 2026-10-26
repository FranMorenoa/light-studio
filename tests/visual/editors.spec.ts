/**
 * S3 内容页基线：作品列表（正常 / 空）、单图编辑器（默认 / 抽屉开 / 900×600）、
 * 组照编辑器、合集树。
 *
 * 夹具 `tests/fixtures/typical`：5 件作品、2 个合集、11 份素材。空态只在浏览器侧
 * 把 `/api/state` 的 works 投影改空，不动服务与盘上内容（测试只写 `tests/.tmp/**`）。
 * 编辑器等图片拿到 object URL（`data-image="ready"`）再截，避免截到占位框。
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import {
  expectScreenshot,
  openDrawerWithTrigger,
  openStudioRoute,
  resetVisualProject,
} from './helpers.js';

const WORK_SERIES = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const WORK_SINGLE = '01JD8Q2W3X4Y5Z6A7B8C9DW002';

test.beforeEach(() => {
  resetVisualProject();
});

async function openWorks(page: Page): Promise<void> {
  await openStudioRoute(page, 'works');
  await expect(page.getByRole('heading', { name: '作品', exact: true })).toBeVisible();
  await expect(page.getByText('共 5 件')).toBeVisible();
}

async function openWorkEditor(page: Page, workId: string): Promise<void> {
  await openStudioRoute(page, `works/${workId}`);
  await expect(page.locator('[data-psb="work-editor"]')).toBeVisible();
  await expect(page.locator('[data-psb="work-editor-stage"][data-image="ready"]')).toBeVisible({
    timeout: 30_000,
  });
  // 「作品照片」strip 走同一张图片租约（useAssetImageUrl 异步解析），解析完成前
  // 渲染的是占位 span 而非 <img>——主舞台 ready 不代表 strip 落地，占位未清时
  // 截图会拿到「像素稳定但缺缩略图」的帧（2026-10-25 门禁实测：13164 px diff、
  // 两次捕获稳定一致，document.images 等不到占位 span）。这里等占位清零；随后的
  // waitForStablePixels 再对落成的 <img> 等 decode()，两层等待各管一段。
  await expect(
    page.locator('[data-psb="work-editor-strip"] .psb-media-strip-placeholder'),
  ).toHaveCount(0, { timeout: 30_000 });
}

test('作品列表基线：1366×900', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openWorks(page);
  await expectScreenshot(page, 'works-1366x900.png');
});

test('作品列表基线：1366×900 空态', async ({ page }) => {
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
          counts: { ...(envelope.value?.counts ?? {}), works: 0 },
          works: [],
          collections: [],
        },
      }),
    });
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudioRoute(page, 'works');
  await expect(page.getByRole('heading', { name: '作品', exact: true })).toBeVisible();
  await expect(page.getByText('还没有作品')).toBeVisible();
  await expectScreenshot(page, 'works-1366x900-empty.png');
});

test('单图编辑器基线：1366×900', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openWorkEditor(page, WORK_SINGLE);
  await expectScreenshot(page, 'work-editor-1366x900.png');
});

test('单图编辑器基线：1366×900 抽屉展开', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openWorkEditor(page, WORK_SINGLE);
  await openDrawerWithTrigger(page);
  await expectScreenshot(page, 'work-editor-1366x900-drawer-open.png');
});

test('单图编辑器基线：900×600（保存条仍可见）', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await openWorkEditor(page, WORK_SINGLE);
  await expect(page.locator('[data-psb="save-dock"]')).toBeVisible();
  await expectScreenshot(page, 'work-editor-900x600.png');
});

test('单图编辑器基线：1366×900 读取失败', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.route('**/api/content/work/*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false}' }),
  );
  await openStudioRoute(page, `works/${WORK_SINGLE}`);
  await expect(page.locator('[data-psb="work-editor"]')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('失败');
  await expectScreenshot(page, 'work-editor-1366x900-error.png');
});

test('单图编辑器基线：1366×900 保存中', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  let releaseSave = (): void => undefined;
  const saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  await page.route('**/api/save', async (route) => {
    await saveGate;
    await route.abort();
  });
  await openWorkEditor(page, WORK_SINGLE);

  await page.locator('#work-editor-title').fill('保存中样本');
  const dock = page.locator('[data-psb="save-dock"]');
  await expect(dock).toHaveAttribute('data-state', 'dirty');
  await page.locator('[data-psb="save-dock-save"]').click();
  await expect(dock).toHaveAttribute('data-state', 'saving');
  await expect(page.locator('[data-psb="save-dock-save"]')).toBeDisabled();
  await expect(page.locator('[data-psb="save-dock-status"]')).toHaveAttribute('aria-busy', 'true');
  await expectScreenshot(page, 'work-editor-1366x900-saving.png');
  releaseSave();
});

test('组照编辑器基线：1366×900', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudioRoute(page, `works/${WORK_SERIES}`);
  await expect(page.locator('[data-psb="series-editor-grid"]')).toBeVisible();
  await expect(page.locator('[data-psb="series-thumb"][data-image="ready"]')).toHaveCount(8, {
    timeout: 30_000,
  });
  await expectScreenshot(page, 'series-editor-1366x900.png');
});

test('合集树基线：1366×900（选中根级合集）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await openStudioRoute(page, 'collections');
  await expect(page.getByRole('heading', { name: '合集', exact: true })).toBeVisible();
  await expect(page.locator('[data-psb="collection-row"]')).toHaveCount(2);
  await page.locator('[data-psb="collection-select"]').filter({ hasText: '山野合集' }).click();
  await expect(page.locator('[data-psb="collection-row"][data-selected="true"]')).toHaveCount(1);
  await expect(page.getByText('山径八帧')).toBeVisible();
  await expectScreenshot(page, 'collections-1366x900.png');
});
