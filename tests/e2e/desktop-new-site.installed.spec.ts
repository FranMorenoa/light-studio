import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron, chromium, expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

const executablePath = process.env.PSB_INSTALLED_CANDIDATE ?? '';
const navigation = (page: Page, name: string) =>
  page.getByRole('list', { name: '工作台导航' }).getByRole('link', { name, exact: true });

test.skip(executablePath === '', '设置 PSB_INSTALLED_CANDIDATE 为本轮 NSIS 安装后的主程序路径');

async function openApp(userData: string, site: string): Promise<ElectronApplication> {
  return _electron.launch({
    executablePath,
    env: { ...process.env, PSB_DESKTOP_USER_DATA: userData, PSB_DESKTOP_E2E_PICK_DIR: site },
  });
}

async function savePage(page: Page): Promise<void> {
  const response = page.waitForResponse((item) => item.url().endsWith('/api/save'));
  await page.getByRole('button', { name: '保存', exact: true }).click();
  const result: unknown = await (await response).json();
  expect(result).toMatchObject({ ok: true });
  await expect(page.getByText(/^已保存/u)).toBeVisible();
}

async function exportSite(page: Page, root: string, portfolio: boolean): Promise<string> {
  await navigation(page, '发布').click();
  await page.getByRole('button', { name: '构建预览', exact: true }).click();
  await expect(page.locator('.psb-preview-status')).toContainText('构建完成');
  const preview = page.frameLocator('iframe.psb-preview-frame');
  await expect(preview.getByRole('heading', { name: '我的摄影档案', level: 1 })).toBeVisible();
  if (portfolio) {
    await expect(preview.getByText('把城市和远方留下', { exact: true })).toBeVisible();
    await preview.locator('main').getByRole('link', { name: '城市漫游' }).click();
    await preview.getByRole('link', { name: /Photo1/u }).click();
    await expect(preview.locator('main img')).toHaveCount(1);
  }
  await page.getByTestId('publish-button').click();
  await page.getByRole('button', { name: '确认发布', exact: true }).click();
  await expect(page.getByTestId('publish-success')).toBeVisible();
  await page.getByTestId('check-export-site').click();
  await expect(page.getByTestId('check-export-result')).toContainText('导出成品检查通过');
  const response = page.waitForResponse((item) => item.url().endsWith('/api/export'));
  await page.getByTestId('export-zip').click();
  const outcome = (await (await response).json()) as { ok: boolean; value: { out: string } };
  expect(outcome.ok).toBe(true);
  const unpacked = join(root, 'unpacked');
  mkdirSync(unpacked);
  execFileSync('tar.exe', ['-xf', outcome.value.out, '-C', unpacked]);
  return unpacked;
}

for (const template of ['blank', 'photography-portfolio']) {
  test(`实际安装候选 ${template} 从空目录到离线 ZIP`, async ({ browserName }, info) => {
    const root = mkdtempSync(join(tmpdir(), 'psb-installed-site-template-'));
    const site = join(root, 'site');
    const userData = join(root, 'profile');
    const photos = join(root, 'photos');
    mkdirSync(site);
    mkdirSync(photos);
    const originals = join('tests', 'fixtures', 'typical', 'assets', 'originals');
    readdirSync(originals)
      .filter((file) => file.endsWith('.png'))
      .slice(0, 4)
      .forEach((file, i) => {
        cpSync(join(originals, file), join(photos, `Photo${i + 1}.png`));
      });
    const portfolio = template !== 'blank';
    let app = await openApp(userData, site);
    try {
      const launcher = await app.firstWindow();
      await launcher.locator('#site-template').selectOption(template);
      const [page] = await Promise.all([
        app.waitForEvent('window'),
        launcher.getByRole('button', { name: '新建站点' }).click(),
      ]);
      if (portfolio) {
        await navigation(page, '导入照片').click();
        await page.getByRole('textbox', { name: '照片目录' }).fill(photos);
        await page.getByRole('button', { name: '扫描目录' }).click();
        await expect(page.getByRole('checkbox', { name: 'Photo4.png' })).toBeVisible();
        const imported = page.waitForResponse((item) => item.url().endsWith('/api/import/apply'));
        await page.getByRole('button', { name: '导入所选' }).click();
        expect(await (await imported).json()).toMatchObject({ ok: true });
        await expect.poll(() => readdirSync(join(site, 'assets', 'originals')).length).toBe(4);
        await navigation(page, '合集管理').click();
        await page.locator('[data-psb="collection-select"]').filter({ hasText: '街头' }).click();
        const assign = page.getByRole('group', { name: '加入合集' });
        const add = async (mode: string, names: RegExp[]): Promise<void> => {
          await assign.getByLabel('加入方式').selectOption(mode);
          for (const name of names) await assign.getByRole('checkbox', { name }).check();
          await assign.getByRole('button', { name: '加入所选内容' }).click();
          await expect(assign.getByRole('status')).toHaveText('已加入合集。');
        };
        await add('single', [/^Photo1/u, /^Photo2/u]);
        await page.locator('[data-psb="collection-select"]').filter({ hasText: '风光' }).click();
        await add('series', [/^Photo3/u, /^Photo4/u]);
        await add('works', [/^Photo1/u]);
        await navigation(page, '页面').click();
        await page.getByRole('link', { name: '街头', exact: true }).click();
        await page.locator('#page-editor-title').fill('城市漫游');
        await savePage(page);
        await page.getByRole('button', { name: '预览', exact: true }).click();
        await expect(
          page
            .frameLocator('iframe.psb-preview-frame')
            .getByRole('heading', { name: '城市漫游', level: 1 }),
        ).toBeVisible();
      }
      await navigation(page, '页面').click();
      await page.getByRole('link', { name: '首页', exact: true }).click();
      await page.locator('#page-editor-title').fill('我的摄影档案');
      if (portfolio) {
        const blocks = page.locator('.psb-block-list');
        await blocks.getByRole('button', { name: '作品集开场', exact: true }).click();
        const replacement = page.getByLabel('替换板块');
        await replacement.selectOption({ label: '主题入口' });
        await expect(blocks.getByRole('button', { name: '主题入口', exact: true })).toHaveCount(3);
        await replacement.selectOption({ label: '作品集开场' });
        await page
          .getByRole('group', { name: 'headline', exact: true })
          .getByRole('combobox')
          .selectOption('text');
        await page.getByRole('textbox', { name: 'headline', exact: true }).fill('摄影作品集');
        await page
          .getByRole('group', { name: 'caption', exact: true })
          .getByRole('combobox')
          .selectOption('text');
        await page.getByRole('textbox', { name: 'caption', exact: true }).fill('把城市和远方留下');
        await blocks.getByRole('button', { name: '下移 作品集开场' }).click();
        await blocks.getByRole('button', { name: '主题入口', exact: true }).first().click();
        await page
          .getByRole('listbox', { name: 'cover', exact: true })
          .selectOption({ label: 'Photo1' });
      }
      await savePage(page);
      await page.getByRole('button', { name: '预览', exact: true }).click();
      await expect(
        page
          .frameLocator('iframe.psb-preview-frame')
          .getByRole('heading', { name: '我的摄影档案', level: 1 }),
      ).toBeVisible();
      await app.close();
      app = await openApp(userData, site);
      const reopened = await app.firstWindow();
      await navigation(reopened, '页面').click();
      await reopened.getByRole('link', { name: '我的摄影档案', exact: true }).click();
      await expect(reopened.locator('#page-editor-title')).toHaveValue('我的摄影档案');
      const zipped = await exportSite(reopened, root, portfolio);
      expect(browserName).toBe('chromium');
      const browser = await chromium.launch();
      try {
        for (const width of [1280, 390]) {
          const context = await browser.newContext({
            offline: true,
            viewport: { width, height: 900 },
          });
          const offline = await context.newPage();
          const home = pathToFileURL(join(zipped, 'zh', 'index.html')).href;
          await offline.goto(home);
          await expect(
            offline.getByRole('heading', { name: '我的摄影档案', level: 1 }),
          ).toBeVisible();
          await offline.screenshot({ path: info.outputPath(`home-${width}.png`) });
          if (portfolio) {
            await expect(offline.getByText('把城市和远方留下', { exact: true })).toBeVisible();
            const entry = offline.locator('main').getByRole('link', { name: '城市漫游' });
            await expect(entry.locator('img')).toHaveCount(1);
            const panels = offline.locator('main [data-block-instance] .panel');
            await expect(panels).toHaveCount(3);
            await expect(panels.nth(0)).toHaveCSS('background-color', 'rgb(245, 245, 240)');
            await expect(panels.nth(1)).toHaveCSS('background-color', 'rgb(236, 227, 211)');
            await expect(panels.nth(2)).toHaveCSS('background-color', 'rgb(245, 245, 240)');
            await entry.click();
            await expect(offline.getByRole('link', { name: /Photo2/u })).toBeVisible();
            await expect(offline.getByRole('link', { name: /未命名组照/u })).toHaveCount(0);
            await offline.screenshot({ path: info.outputPath(`street-${width}.png`) });
            const streetWork = offline.getByRole('link', { name: /Photo1/u });
            const address = await streetWork.evaluate((link: HTMLAnchorElement) => link.href);
            await streetWork.click();
            await expect(offline.locator('main img')).toHaveCount(1);
            await expect
              .poll(() =>
                offline
                  .locator('main img')
                  .first()
                  .evaluate((img: HTMLImageElement) => img.naturalWidth),
              )
              .toBeGreaterThan(0);
            await offline.getByRole('navigation').getByRole('link', { name: '风光' }).click();
            await expect(offline.getByRole('link', { name: /Photo1/u })).toHaveJSProperty(
              'href',
              address,
            );
            await offline.getByRole('link', { name: /未命名组照/u }).click();
            await expect(offline.locator('main img')).toHaveCount(2);
            await expect
              .poll(() =>
                offline
                  .locator('main img')
                  .evaluateAll((images: HTMLImageElement[]) =>
                    images.every((image) => image.naturalWidth > 0),
                  ),
              )
              .toBe(true);
            await offline.screenshot({ path: info.outputPath(`detail-${width}.png`) });
          }
          await expect
            .poll(() => offline.evaluate(() => document.documentElement.scrollWidth))
            .toBe(width);
          await context.close();
        }
      } finally {
        await browser.close();
      }
    } finally {
      await app.close();
    }
  });
}
