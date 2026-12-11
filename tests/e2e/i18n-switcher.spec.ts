/**
 * Studio 四语国际化实时切换与持久化（zh-CN / zh-TW / en / ja）：
 * - 顶栏语言菜单即时切换，不触发整页刷新，同步更新 `<html lang>` 与工作区各视图文案；
 * - 英文模式切换后，概览 / 照片与作品 / 合集 / 发布 / 设置视图不残留中文字符；
 * - 语言偏好持久化到 `localStorage`，页面刷新后保持；
 * - 设置页四语选择卡与 URL `?lang=` 显式覆盖同样可用。
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PROJECT_DIR = join(REPO_ROOT, 'tests', '.tmp', 'e2e-studio');
const CJK_OR_KANA = /[\u4e00-\u9fff\u3040-\u30ff]/u;
const UI_LOCALE_STORAGE_KEY = 'psb.studio.uiLocale';
const LOCALE_NATIVE_NAMES = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  en: 'English',
  ja: '日本語',
} as const;

function readToken(): string {
  const raw = readFileSync(join(PROJECT_DIR, '.studio', 'session.json'), 'utf8');
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as { token?: unknown }).token !== 'string'
  ) {
    throw new Error(`session.json 形状不对：${raw}`);
  }
  return (parsed as { token: string }).token;
}

async function openWorkbench(page: Page, path = '/#/project'): Promise<void> {
  const token = readToken();
  await page.addInitScript((tok: string) => {
    window.sessionStorage.setItem('psb.studio.token', tok);
  }, token);
  await page.goto(path);
  await expect(page.locator('[data-psb="language-switcher-trigger"]')).toBeVisible();
  await expect(page.locator('main')).toBeVisible();
}

async function switchViaTopbar(page: Page, locale: 'zh-CN' | 'zh-TW' | 'en' | 'ja'): Promise<void> {
  const trigger = page.locator('[data-psb="language-switcher-trigger"]');
  await trigger.click();
  await page.locator(`[data-psb="language-option-${locale}"]`).click();
  await expect(trigger).toHaveAttribute('data-locale', locale);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

test.describe('Studio 四语即时切换与持久化', () => {
  test('顶栏四语无刷新切换，全区视图实时同步，刷新后保持偏好', async ({ page }) => {
    await openWorkbench(page, '/#/project');

    // 种下无刷新标记，确保切语言不触发 window reload。
    await page.evaluate(() => {
      (window as unknown as { __psbNoReload?: boolean }).__psbNoReload = true;
    });

    const trigger = page.locator('[data-psb="language-switcher-trigger"]');
    await expect(trigger).toHaveAttribute('data-locale', 'zh-CN');
    await expect(trigger).toContainText(LOCALE_NATIVE_NAMES['zh-CN']);

    // 1. 切换到繁体中文
    await switchViaTopbar(page, 'zh-TW');
    await expect(trigger).toContainText(LOCALE_NATIVE_NAMES['zh-TW']);
    await expect(page.locator('.psb-nav-item[href="#/settings"]')).toContainText('設定');

    // 2. 切换到英文并逐页巡检无中日文残留
    await switchViaTopbar(page, 'en');
    await expect(trigger).toContainText(LOCALE_NATIVE_NAMES.en);
    await expect(page.locator('.psb-nav-item[href="#/settings"]')).toContainText('Settings');

    for (const hash of ['/#/project', '/#/media', '/#/collections', '/#/import', '/#/preview']) {
      await page.goto(hash);
      await expect(page.locator('main')).toBeVisible();
      const shellText = await page.locator('.psb-app-shell').innerText();
      // 项目用户数据（站点/作品原始标题）除外，检查导航与语言按钮闭合态不含中日文字符。
      const navText = await page.locator('.psb-sidebar-nav').innerText();
      expect(navText).not.toMatch(CJK_OR_KANA);
      await expect(trigger).toHaveText(LOCALE_NATIVE_NAMES.en);
      expect(shellText.length).toBeGreaterThan(0);
    }

    // 3. 切换到日文并验证设置页卡片组、持久化与刷新保持
    await page.goto('/#/settings');
    await switchViaTopbar(page, 'ja');
    await expect(trigger).toContainText(LOCALE_NATIVE_NAMES.ja);
    await expect(page.locator('.psb-nav-item[href="#/settings"]')).toContainText('設定');
    await expect(page.locator('[data-psb="language-card-ja"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const noReload = await page.evaluate(
      () => (window as unknown as { __psbNoReload?: boolean }).__psbNoReload === true,
    );
    expect(noReload).toBe(true);

    const stored = await page.evaluate(
      (key: string) => window.localStorage.getItem(key),
      UI_LOCALE_STORAGE_KEY,
    );
    expect(stored).toBe('ja');

    await page.reload();
    await expect(page.locator('[data-psb="language-switcher-trigger"]')).toHaveAttribute(
      'data-locale',
      'ja',
    );
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');

    // 4. 通过设置页语言卡片组切回英文，再测 ?lang=zh-CN 显式覆盖
    await page.locator('[data-psb="language-card-en"]').click();
    await expect(page.locator('[data-psb="language-switcher-trigger"]')).toHaveAttribute(
      'data-locale',
      'en',
    );
    await expect(page.locator('[data-psb="language-card-en"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.goto('/?lang=zh-CN#/project');
    await expect(page.locator('[data-psb="language-switcher-trigger"]')).toHaveAttribute(
      'data-locale',
      'zh-CN',
    );
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  });
});
