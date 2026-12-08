import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const ROOT = join(process.cwd(), 'tests/.tmp/e2e-block-editor');
const PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';
const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';

/** 通过 Stage 6 缩略图取材弹窗选中作品并确认。 */
async function pickWorkInModal(
  page: Page,
  inspector: ReturnType<Page['getByRole']>,
  workId: string,
): Promise<void> {
  await inspector.locator('[data-psb="open-picker-content"]').click();
  const picker = page.locator('[data-psb="media-picker-dialog"]');
  await expect(picker).toBeVisible();
  const card = picker.locator(`[data-psb="media-picker-item-${workId}"]`);
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await picker.locator('[data-psb="media-picker-done"]').click();
  await expect(picker).toHaveCount(0);
  await expect(
    inspector.locator(
      `[data-psb="selected-list-content"] [data-psb="item-override-toggle-${workId}"]`,
    ),
  ).toBeVisible();
}

/** 保存后可能刚好撞上预览构建的锁；有界重试，不改产品语义。 */
async function saveDraft(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.getByRole('button', { name: '保存', exact: true }).click();
    try {
      await expect(page.getByText('已保存', { exact: true })).toBeVisible({ timeout: 4_000 });
      return;
    } catch {
      await page.waitForTimeout(700);
    }
  }
  throw new Error('保存未完成（重试 4 次）');
}

test('composition installs into one editable draft, keyboard reorders, replacement retains IDs and real preview reopens', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/#/pages/' + PAGE_ID);
  await expect(page.getByTestId('block-editor'))
    .toBeVisible()
    .catch((error: unknown) => {
      throw new Error(JSON.stringify(errors), { cause: error });
    });
  await page.getByRole('button', { name: '添加组合', exact: true }).click();
  const rows = page.locator('.psb-block-select');
  await expect(rows).toHaveCount(2);
  const firstId = await rows.first().getAttribute('id');
  await rows.first().click();
  await page.getByLabel('size', { exact: true }).fill('4');
  const inspector = page.getByRole('region', { name: '检查器', exact: true });
  await inspector
    .getByRole('group', { name: /^content/u })
    .getByRole('combobox', { name: '内容绑定', exact: true })
    .selectOption('works');
  await pickWorkInModal(page, inspector, WORK_ID);
  await inspector
    .getByRole('group', { name: /^copy/u })
    .getByRole('combobox', { name: '内容绑定', exact: true })
    .selectOption('text');
  await inspector.getByRole('textbox', { name: 'copy', exact: true }).fill('第一块标题');
  await rows.first().press('Control+ArrowDown');
  await expect(rows.last()).toHaveAttribute('id', firstId!);
  await inspector
    .getByRole('combobox', { name: '替换板块', exact: true })
    .selectOption({ label: '作品板块 (官方板块)' });
  await expect(rows.last()).toHaveAttribute('id', firstId!);
  await expect(
    inspector.locator(
      `[data-psb="selected-list-content"] [data-psb="item-override-toggle-${WORK_ID}"]`,
    ),
  ).toBeVisible();
  await rows.first().click();
  await inspector
    .getByRole('group', { name: /^content/u })
    .getByRole('combobox', { name: '内容绑定', exact: true })
    .selectOption('works');
  await pickWorkInModal(page, inspector, WORK_ID);
  await inspector
    .getByRole('group', { name: /^copy/u })
    .getByRole('combobox', { name: '内容绑定', exact: true })
    .selectOption('text');
  await inspector.getByRole('textbox', { name: 'copy', exact: true }).fill('第二块标题');
  await page.getByRole('button', { name: '删除 作品板块', exact: true }).first().click();
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: '撤销删除', exact: true }).click();
  await expect(rows).toHaveCount(2);
  await saveDraft(page);
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect(page.locator('[data-testid=builder-preview-building]')).toHaveCount(0, {
    timeout: 60_000,
  });
  const frame = page.locator('iframe');
  await expect(frame).toBeVisible({ timeout: 60_000 });
  await expect(page.frameLocator('iframe').locator('[data-block-instance]')).toHaveCount(2);
  const image = page.frameLocator('iframe').locator('img').first();
  await expect(image).toBeVisible();
  expect(
    await image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);
  const manifest = JSON.parse(
    await readFile(join(ROOT, 'dist/.preview/zh-CN/site-manifest.json'), 'utf8'),
  ) as { buildId: string };
  await expect(frame).toHaveAttribute('src', new RegExp(manifest.buildId));
  const saved = await readFile(join(ROOT, 'content/pages', PAGE_ID + '.md'), 'utf8');
  expect(saved).not.toMatch(/^modules:/m);
  await page.reload();
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toHaveAttribute('id', firstId!);
  await page.getByRole('button', { name: '删除 作品板块', exact: true }).first().click();
  await expect(page.getByRole('button', { name: '撤销删除', exact: true })).toBeFocused();
  await page.getByRole('button', { name: '撤销删除', exact: true }).press('Enter');
  await expect(rows.first()).toBeFocused();
  await page.getByRole('button', { name: '替换整页组合', exact: true }).click();
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation).toBeVisible();
  await expect(confirmation.getByRole('button', { name: '取消', exact: true })).toBeFocused();
  await confirmation.press('Escape');
  await expect(confirmation).toHaveCount(0);
  await expect(rows.last()).toHaveAttribute('id', firstId!);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByTestId('builder-open-structure').click();
  const structureDrawer = page.locator('[data-psb="builder-structure-drawer"]');
  await expect(structureDrawer).toBeVisible();
  await structureDrawer.locator('.psb-block-select').first().click();
  await page.keyboard.press('Escape');
  await expect(structureDrawer).toHaveCount(0);
  await page.getByTestId('builder-open-inspector').click();
  const inspectorDrawer = page.locator('[data-psb="builder-inspector-drawer"]');
  await expect(inspectorDrawer).toBeVisible();
  await inspectorDrawer
    .getByRole('group', { name: /^content/u })
    .getByRole('combobox', { name: '内容绑定', exact: true })
    .selectOption('');
  await page.keyboard.press('Escape');
  await expect(inspectorDrawer).toHaveCount(0);
  await saveDraft(page);
  await page.getByRole('button', { name: '预览', exact: true }).click();
  const problem = page.getByTestId('block-diagnostic').first();
  await expect(problem).toBeVisible({ timeout: 60_000 });
  await problem.click();
  await expect(page.locator('fieldset[aria-invalid="true"]').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await page.getByTestId('builder-open-structure').click();
  await expect(page.locator('[data-psb="builder-structure-drawer"] .psb-block-select')).toHaveCount(
    2,
  );
});

test('clicking preview text selects the matching block slot, and optional text hides and restores', async ({
  page,
}) => {
  await page.goto('/#/pages/' + PAGE_ID);
  await expect(page.getByTestId('block-editor')).toBeVisible();
  // 上一条用例把组合存进了同一夹具站；先清空再装，避免 4 块叠加。
  const existing = page.locator('.psb-block-select');
  const hadExisting = (await existing.count()) > 0;
  while ((await existing.count()) > 0) {
    await page.locator('.psb-block-actions button[aria-label^="删除"]').first().click();
  }
  if (hadExisting) {
    await saveDraft(page);
  }
  await page.getByRole('button', { name: '添加组合', exact: true }).click();
  const rows = page.locator('.psb-block-select');
  await expect(rows).toHaveCount(2);
  const inspector = page.getByRole('region', { name: '检查器', exact: true });
  for (let index = 0; index < 2; index += 1) {
    await rows.nth(index).click();
    await inspector
      .getByRole('group', { name: /^content/u })
      .getByRole('combobox', { name: '内容绑定', exact: true })
      .selectOption('works');
    await pickWorkInModal(page, inspector, WORK_ID);
    await inspector
      .getByRole('group', { name: /^copy/u })
      .getByRole('combobox', { name: '内容绑定', exact: true })
      .selectOption('text');
    // 夹具块的标题是静态占位文案；绑定同值即可验证「点预览文字 → 聚焦对应输入框」。
    await inspector.getByRole('textbox', { name: 'copy', exact: true }).fill('Synthetic mechanism');
  }
  await saveDraft(page);
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect(page.locator('[data-testid=builder-preview-building]')).toHaveCount(0, {
    timeout: 60_000,
  });
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('[data-block-instance]')).toHaveCount(2);
  // 两个空的可选文字位都有可键盘触发的占位片。
  await expect(frame.locator('[data-psb-empty-slot]')).toHaveCount(2);

  const emptyChip = frame.locator('[data-psb-empty-slot]').nth(1);
  await emptyChip.focus();
  await emptyChip.press('Enter');
  await expect(rows.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(inspector.getByRole('textbox', { name: 'subtitle', exact: true })).toBeFocused();
  await inspector.getByRole('textbox', { name: 'subtitle', exact: true }).fill('静态副标题');
  await saveDraft(page);

  // 点第二块的标题 → 只选中第二块并聚焦它的 copy 输入框（同页两个同类板块）。
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect(page.locator('[data-testid=builder-preview-building]')).toHaveCount(0, {
    timeout: 60_000,
  });
  await frame.locator('[data-psb-edit-input="copy"]').nth(1).click();
  await expect(rows.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await expect(rows.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(inspector.getByRole('textbox', { name: 'copy', exact: true })).toBeFocused();

  // 另一种语言（en 走源语言回退）里点同一段文字，仍能定位到本页的板块。
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await page.locator('.psb-builder-preview-bar').getByRole('button', { name: 'en' }).click();
  await expect(page.locator('[data-testid=builder-preview-building]')).toHaveCount(0, {
    timeout: 60_000,
  });
  await frame.locator('[data-psb-edit-input="copy"]').nth(0).click();
  await expect(rows.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(inspector.getByRole('textbox', { name: 'copy', exact: true })).toBeFocused();

  // 改完在既有预览链路看到结果：页面标题随保存后的自动构建更新到预览。
  await page.locator('#page-editor-title').fill('预览可见的标题');
  await saveDraft(page);
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect(page.locator('[data-testid=builder-preview-building]')).toHaveCount(0, {
    timeout: 60_000,
  });
  await expect(frame.getByRole('heading', { name: '预览可见的标题' }).first()).toBeVisible();

  // 可选文字隐藏 / 恢复：数据里写空，保存后重开仍为空；恢复后回到原值。
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await rows.nth(1).click();
  await inspector.getByRole('button', { name: '隐藏这段文字', exact: true }).click();
  await expect(inspector.getByRole('textbox', { name: 'subtitle', exact: true })).toHaveValue('');
  await saveDraft(page);
  let saved = await readFile(join(ROOT, 'content/pages', PAGE_ID + '.md'), 'utf8');
  expect(saved).toMatch(/subtitle:[\s\S]{0,80}zh-CN:\s*(?:''|"")/u);
  await inspector.getByRole('button', { name: '恢复上次文字', exact: true }).click();
  await saveDraft(page);
  saved = await readFile(join(ROOT, 'content/pages', PAGE_ID + '.md'), 'utf8');
  expect(saved).toMatch(/subtitle:[\s\S]{0,80}静态副标题/u);

  await page.reload();
  await expect(rows).toHaveCount(2);
  await rows.nth(1).click();
  await expect(inspector.getByRole('textbox', { name: 'copy', exact: true })).toHaveValue(
    'Synthetic mechanism',
  );
  await expect(page.locator('#page-editor-title')).toHaveValue('预览可见的标题');

  // 还原标题，避免夹具站影响下一条用例对“首页”链接的断言。
  await page.locator('#page-editor-title').fill('首页');
  await saveDraft(page);

  // 必填文字沿用既有校验：解绑后检查器标红（保存级不新增阻塞，沿用现有规则）。
  await rows.nth(0).click();
  await inspector
    .getByRole('group', { name: /^copy/u })
    .getByRole('combobox', { name: '内容绑定', exact: true })
    .selectOption('');
  await expect(inspector.getByRole('group', { name: /^copy/u })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
});

test('protects an unsaved block draft when browser history navigates back', async ({ page }) => {
  await page.goto('/#/pages');
  await page.evaluate((id) => {
    window.location.hash = '#/pages/' + id;
  }, PAGE_ID);
  await expect(page.getByTestId('block-editor')).toBeVisible();
  await page
    .locator('.psb-block-library')
    .getByRole('button', { name: '开场板块', exact: true })
    .click();
  await expect(page.getByText('有未保存的修改', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeEnabled();
  const count = await page.locator('.psb-block-select').count();
  let prompts = 0;
  let leave = false;
  page.on('dialog', async (dialog) => {
    prompts += 1;
    if (leave) await dialog.accept();
    else await dialog.dismiss();
  });
  await page.goBack();
  await expect.poll(() => prompts).toBe(1);
  await expect(page).toHaveURL(new RegExp('/#/pages/' + PAGE_ID + '$'));
  await expect(page.getByTestId('block-editor')).toBeVisible();
  await expect(page.locator('.psb-block-select')).toHaveCount(count);
  await page.getByRole('link', { name: '页面', exact: true }).click();
  await expect.poll(() => prompts).toBe(2);
  await expect(page.getByTestId('block-editor')).toBeVisible();
  await expect(page.locator('.psb-block-select')).toHaveCount(count);
  leave = true;
  await page.getByRole('link', { name: '页面', exact: true }).click();
  await expect.poll(() => prompts).toBe(3);
  await expect(page.getByRole('table', { name: '页面', exact: true })).toBeVisible();
  await page.getByRole('link', { name: '首页', exact: true }).click();
  await expect(page.getByTestId('block-editor')).toBeVisible();
  await expect(page.locator('.psb-block-select')).toHaveCount(count - 1);
});
