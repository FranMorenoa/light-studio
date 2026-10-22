/**
 * S5 预览 / 发布基线：1366 阻断（抽屉开）、1366 发布成功、1120 双栏、
 * 900×600 单列、1366 抽屉收起。
 *
 * 发布相关的读接口用桩固定：阻断项（实体 + 文件级）、发布记录、SSE 完成事件
 * 都由测试给定，publishId / 时间不会随真实运行变化。预览探针与 iframe 用
 * 一段固定 HTML 顶替（截图统一遮罩 iframe）；不触发真实构建 / 发布。
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import {
  closeDrawerWithTrigger,
  expectDrawerHidden,
  expectScreenshot,
  openStudioRoute,
  resetVisualProject,
} from './helpers.js';

const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const RECORD = {
  publishId: '01JD8Q2W3X4Y5Z6A7B8C9DP009',
  buildId: '01JD8Q2W3X4Y5Z6A7B8C9DB009',
  publishedAt: '2026-10-20T09:30:00.000Z',
  previousPublishId: '01JD8Q2W3X4Y5Z6A7B8C9DP008',
  manifestDigest: 'cd'.repeat(32),
  blocking: [],
  excluded: [],
};

const OK_CHECK = {
  ok: true,
  value: { report: { diagnostics: [] }, conclusions: [] },
};

const BLOCKED_CHECK = {
  ok: true,
  value: {
    report: {
      diagnostics: [
        {
          code: 'work.title_too_long',
          severity: 'error',
          params: { entityKind: '作品', entityId: WORK_ID, length: 26, max: 20 },
          target: { kind: 'work', id: WORK_ID },
          evidence: { path: `content/works/${WORK_ID}.md` },
        },
        {
          code: 'template.missing_layout',
          severity: 'error',
          params: { templateId: 'user-xx', pageKind: 'home' },
          target: { kind: 'artifact', id: 'templates/user-xx/template.json' },
          evidence: { path: 'templates/user-xx/template.json' },
        },
      ],
    },
    conclusions: [],
  },
};

test.beforeEach(() => {
  resetVisualProject();
});

async function stubPreviewProbe(page: Page): Promise<void> {
  await page.route(/\/api\/preview\/zh-CN\//u, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>预览</title></head><body><main style="font:14px sans-serif;padding:24px">预览</main></body></html>',
    }),
  );
}

async function stubCheck(page: Page, payload: unknown): Promise<void> {
  await page.route('**/api/check', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    }),
  );
}

async function openPreview(page: Page): Promise<void> {
  await openStudioRoute(page, 'preview');
  await expect(page.getByRole('heading', { name: '站点预览', exact: true })).toBeVisible();
  await expect(page.locator('[data-psb="publish-panel"]')).toBeVisible();
}

test('预览基线：1366×900 发布阻断（抽屉开）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await stubPreviewProbe(page);
  await stubCheck(page, BLOCKED_CHECK);
  await openPreview(page);

  await expect(page.getByTestId('publish-blocking-list')).toContainText('work.title_too_long');
  await expect(page.getByTestId('publish-blocking-list')).toContainText('去处理');
  await expect(page.getByTestId('publish-blocking-list')).toContainText('复制路径');
  await expect(page.getByTestId('publish-button')).toBeDisabled();
  await expect(page.locator('[data-psb="drawer"]')).toHaveAttribute('data-open', 'true');
  await expectScreenshot(page, 'preview-1366x900-blocked.png');

  // 复制路径：Toast 走 polite 状态区回显，不抢按钮焦点，3 秒后自动消失。
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const copyPath = page.getByRole('button', { name: '复制路径', exact: true }).first();
  await copyPath.click();
  const toast = page.locator('[data-psb="toast"]');
  await expect(toast).toContainText('已复制');
  await expect(toast).toHaveAttribute('aria-live', 'polite');
  await expect(copyPath).toBeFocused();
  await expect(toast).toBeHidden({ timeout: 6_000 });
});

test('预览基线：1366×900 发布成功', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await stubPreviewProbe(page);
  await stubCheck(page, OK_CHECK);
  await page.route('**/api/publish-record', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, value: RECORD }),
    }),
  );
  await page.route('**/api/publish', (route) =>
    route.fulfill({
      status: 202,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, value: { taskId: 'task-visual' } }),
    }),
  );
  const eventsGateControl = { release: (): void => undefined };
  const eventsGate = new Promise<void>((resolve) => {
    eventsGateControl.release = resolve;
  });
  await page.route('**/api/events', async (route) => {
    await eventsGate;
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: [
        'data: {"type":"task.progress","taskId":"task-visual","phase":"write","done":1,"total":2}',
        '',
        'data: {"type":"task.done","taskId":"task-visual","ok":true}',
        '',
        '',
      ].join('\n'),
    });
  });

  await openPreview(page);
  await expect(page.getByTestId('publish-button')).toBeEnabled();
  await page.getByTestId('publish-button').click();
  const dialog = page.locator('[data-psb="confirm-dialog"]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('典型样本');
  await expect(dialog).toContainText('dist/zh-CN/');
  await expect(dialog).toContainText(RECORD.publishId);

  const response = page.waitForResponse('**/api/publish');
  await dialog.locator('[data-psb="confirm-dialog-confirm"]').click();
  await response;
  await expect(page.getByTestId('publish-button')).toContainText('正在发布');
  eventsGateControl.release();

  await expect(page.getByTestId('publish-success')).toBeVisible();
  await expect(page.getByTestId('publish-success')).toContainText(RECORD.publishId);
  // 发布任务的进度事件不能被预览构建认领：工具条仍停在「构建预览」。
  await expect(page.getByRole('button', { name: '构建预览', exact: true })).toBeEnabled();
  await expect(page.locator('.psb-preview-status')).not.toContainText('正在构建');
  await expectScreenshot(page, 'preview-1366x900-success.png');
});

test('预览基线：1120×900 双栏', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 900 });
  await stubPreviewProbe(page);
  await stubCheck(page, OK_CHECK);
  await openPreview(page);
  const grid = page.locator('[data-psb="preview-grid"]');
  await expect(grid).toHaveCSS('grid-template-columns', /.+ .+/u);
  await expect(page.locator('[data-psb="drawer"]')).toHaveAttribute('data-open', 'false');
  await expectScreenshot(page, 'preview-1120x900.png');
});

test('预览基线：900×600 单列', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await stubPreviewProbe(page);
  await stubCheck(page, OK_CHECK);
  await openPreview(page);
  await expect(page.locator('[data-psb="drawer"]')).toHaveAttribute('data-open', 'false');
  await expectScreenshot(page, 'preview-900x600.png');
});

test('预览基线：1366×900 抽屉收起', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await stubPreviewProbe(page);
  await stubCheck(page, OK_CHECK);
  await openPreview(page);
  await expect(page.locator('[data-psb="drawer"]')).toHaveAttribute('data-open', 'true');
  await closeDrawerWithTrigger(page);
  await expectDrawerHidden(page);
  await expectScreenshot(page, 'preview-1366x900-drawer-closed.png');
});
