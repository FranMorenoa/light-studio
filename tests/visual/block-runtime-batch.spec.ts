/**
 * W16 S5 性价比阶段 C 写域：视觉批量场景。
 *
 * 全部复用 `blockBrowserFixture` 的真实构建，固定在视觉配置的 1366x900 / DPR 1 /
 * dark / reduced-motion / zh-CN 环境下截图；基线只在首次实跑生成，之后只做比较。
 * 场景 ID（C-VISUAL-*）与 `docs/dev/w16-s5-batch-browser-evidence.json` 一一对应。
 */
import { SiteManifestV2Schema } from '../../packages/core-schema/src/index.js';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { blockBrowserFixture } from '../support/block-browser.js';

test.describe('C-VISUAL-SYNTHETIC', () => {
  test('synthetic batch composition', async ({ page }, testInfo) => {
    const fixture = await blockBrowserFixture('s5-batch-visual-synthetic');
    try {
      await page.goto(fixture.origin + '/photos/zh-CN/index.html');
      await expect(page.locator('main [data-block-instance]')).toHaveCount(3);
      await expect(page.locator('main img')).toHaveCount(3);
      await expect(page).toHaveScreenshot('s5-batch-synthetic.png', { fullPage: true });
      await page.screenshot({
        path: testInfo.outputPath('s5-batch-synthetic-actual.png'),
        fullPage: true,
      });
    } finally {
      await fixture.close();
    }
  });
});

test.describe('C-VISUAL-NOJS', () => {
  test.use({ javaScriptEnabled: false });

  test('synthetic batch composition without scripts', async ({ page }, testInfo) => {
    const fixture = await blockBrowserFixture('s5-batch-visual-nojs');
    try {
      await page.goto(fixture.origin + '/photos/zh-CN/index.html');
      await expect(page.locator('main [data-block-instance]')).toHaveCount(3);
      await expect(page.locator('main img')).toHaveCount(3);
      await expect(page).toHaveScreenshot('s5-batch-nojs.png', { fullPage: true });
      await page.screenshot({
        path: testInfo.outputPath('s5-batch-nojs-actual.png'),
        fullPage: true,
      });
      // D-VIS-02：无 JS 环境下页面只剩 SSR——没有增强标记，三个实例与三张图都完整解码。
      await expect(page.locator('[data-enhancement]')).toHaveCount(0);
      await expect(page.locator('main [data-block-instance]')).toHaveCount(3);
      expect(
        await page.evaluate(() =>
          Promise.all(
            [...document.images].map((image) =>
              image.decode().then(
                () => true,
                () => false,
              ),
            ),
          ),
        ),
      ).toEqual([true, true, true]);
    } finally {
      await fixture.close();
    }
  });
});

test.describe('C-VISUAL-REVIEW', () => {
  test('real exported review block composition', async ({ page }, testInfo) => {
    const fixture = await blockBrowserFixture('s5-batch-visual-review', 'review');
    try {
      const manifest = SiteManifestV2Schema.parse(
        JSON.parse(
          await readFile(join(fixture.directory, 'zh-CN/site-manifest.json'), 'utf8'),
        ) as unknown,
      );
      expect(manifest.purpose).toBe('review');
      const detail = manifest.pages.find((entry) => entry.kind === 'detail');
      if (!detail) throw new Error('review detail page missing');
      await page.goto(fixture.origin + '/photos/zh-CN/' + detail.path);
      await expect(page.locator('[data-psb-instance]')).not.toHaveCount(0);
      await expect(page.locator('[data-neutral-state=invalid]')).toHaveCount(0);
      await expect(page).toHaveScreenshot('s5-batch-review.png', { fullPage: true });
      await page.screenshot({
        path: testInfo.outputPath('s5-batch-review-actual.png'),
        fullPage: true,
      });
    } finally {
      await fixture.close();
    }
  });
});

test.describe('C-VISUAL-STATES', () => {
  test('neutral history status page', async ({ page }, testInfo) => {
    const fixture = await blockBrowserFixture('s5-batch-visual-states', 'states');
    try {
      for (const [name, path] of [
        ['insufficient', 'zh-CN/confirmed/'],
        ['withdrawn', 'zh-CN/withdrawn/'],
        ['moved', 'zh-CN/index/index.html'],
      ] as const) {
        await page.goto(fixture.origin + '/photos/' + path);
        await expect(page.locator('[data-neutral-state]')).toHaveCount(1);
        await page.screenshot({
          path: testInfo.outputPath('s5-batch-states-' + name + '-actual.png'),
          fullPage: true,
        });
      }
      await page.goto(fixture.origin + '/photos/zh-CN/index/index.html');
      await expect(page.locator('[data-neutral-state=moved]')).toHaveCount(1);
      await expect(page).toHaveScreenshot('s5-batch-states.png', { fullPage: true });
      await page.screenshot({
        path: testInfo.outputPath('s5-batch-states-baseline-actual.png'),
        fullPage: true,
      });
    } finally {
      await fixture.close();
    }
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * W16 S7 性价比阶段 D 写域：CSS 作用域不泄漏（只做断言，不截图、不动基线）。
 * ──────────────────────────────────────────────────────────────────────────── */
test.describe('D-VIS-SCOPE', () => {
  test('D-VIS-01 keeps block css scoped to instances and off the document root', async ({
    page,
  }) => {
    const fixture = await blockBrowserFixture('s7-cost-visual-scope');
    try {
      await page.goto(fixture.origin + '/photos/zh-CN/index.html');
      await expect(page.locator('main [data-block-instance]')).toHaveCount(3);
      const audit = await page.evaluate(() => {
        const selectors: string[] = [];
        const unreadable: string[] = [];
        const walk = (rules: CSSRuleList): void => {
          for (const rule of Array.from(rules)) {
            const style = rule as CSSStyleRule;
            if (typeof style.selectorText === 'string' && style.selectorText !== '')
              for (const part of style.selectorText.split(',')) selectors.push(part.trim());
            const grouping = rule as unknown as { cssRules?: CSSRuleList };
            if (grouping.cssRules) walk(grouping.cssRules);
          }
        };
        for (const sheet of Array.from(document.styleSheets)) {
          try {
            walk(sheet.cssRules);
          } catch {
            unreadable.push(sheet.href ?? 'inline');
          }
        }
        return {
          selectors,
          unreadable,
          tone: getComputedStyle(document.documentElement).getPropertyValue('--tone').trim(),
          cards: [...document.querySelectorAll('main [data-block-instance] .card')].map(
            (element) => ({
              color: getComputedStyle(element).color,
              animation: getComputedStyle(element).animationName,
            }),
          ),
        };
      });
      // 所有样式表都必须可读：跨源样式表会让 cssRules 抛错，等同页面闭包被外部资源打破。
      expect(audit.unreadable).toEqual([]);
      // 夹具 CSS 里的 `.card` 必须被实例前缀收窄，不能留下裸 `.card` 选择器。
      const cardSelectors = audit.selectors.filter((selector) =>
        /(?:^|[\s>+~(])\.card(?![-\w])/u.test(selector),
      );
      expect(cardSelectors.length).toBeGreaterThan(0);
      for (const selector of cardSelectors)
        expect(selector, selector).toContain('data-psb-instance');
      // 夹具 `:root{--tone:#222}` 必须被作用域化：文档根元素上不存在裸 `--tone`。
      expect(audit.tone).toBe('');
      expect(audit.cards).toHaveLength(3);
      // 三份实例各自继承同一作用域变量（同色），但关键帧名已按实例命名（互不相同）。
      expect(new Set(audit.cards.map((card) => card.color)).size).toBe(1);
      expect(new Set(audit.cards.map((card) => card.animation)).size).toBe(3);
    } finally {
      await fixture.close();
    }
  });
});
