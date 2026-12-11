/**
 * W16 S6 性价比阶段·C 域 e2e（板块编辑器成本验证）。
 *
 * 四个场景（稳定 ID 保留在 test 标题里，供证据 JSON 与台账追溯）：
 * - S6C-E2E-01：quarantined 族在生产目录有资源，但真实浏览器不可见；
 * - S6C-E2E-02：无 layout 键的旧形态页只读呈现，离开后文件字节零变化；
 * - S6C-E2E-03：浏览器复制 v2 页——源页字节不动、副本全新 instanceId；
 * - S6C-E2E-04：删除→撤销删除恢复块的实例身份与顺序（不止计数）。
 *
 * 夹具与路径见 tests/e2e/prepare-block-editor-cost.mjs（cost 专用目录，
 * 与既有 e2e-block-editor / s5-* 夹具互不触碰）。用例顺序即执行顺序
 * （workers 1、单文件串行）：02 的字节比对必须在 03 的复制（会顺带改兄弟页
 * order）之前跑。
 */
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const ROOT = join(process.cwd(), 'tests/.tmp/e2e-block-editor-cost');
const FAMILY_ROOT = join(process.cwd(), 'tests/.tmp/e2e-block-families-cost');
const PAGES_DIR = join(ROOT, 'content/pages');
const HOME_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';
const CUSTOM_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E5J';
const LEGACY_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E6K';
const ULID = '[0-9A-HJKMNP-TV-Z]{26}';

/** 依序读出块行的完整行 id（block-row-<instanceId>），作为「身份」的取值点。 */
async function rowIdsInOrder(rows: ReturnType<Page['locator']>) {
  const count = await rows.count();
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    ids.push((await rows.nth(index).getAttribute('id')) ?? '');
  }
  return ids;
}

test('S6C-E2E-01 quarantined family stays invisible in the browser despite having resources on disk', async ({
  page,
}) => {
  // 前提：族 B 确实有块与配方落在生产族根，且状态保持 quarantined。
  const familyB = JSON.parse(
    await readFile(join(FAMILY_ROOT, 'cost-family-b', 'family.json'), 'utf8'),
  ) as {
    id: string;
    provenance: { status: string };
    blocks: unknown[];
    compositions: unknown[];
  };
  expect(familyB.id).toBe('cost-family-b');
  expect(familyB.provenance.status).toBe('quarantined');
  expect(familyB.blocks.length).toBeGreaterThanOrEqual(1);
  expect(familyB.compositions.length).toBeGreaterThanOrEqual(1);
  expect(
    await readFile(
      join(FAMILY_ROOT, 'cost-family-b', 'compositions', '01JD8Q2W3X4Y5Z6A7B8C9DB001.json'),
      'utf8',
    ),
  ).toContain('隔离组合B');
  const familyA = JSON.parse(
    await readFile(join(FAMILY_ROOT, 'demo-family', 'family.json'), 'utf8'),
  ) as { provenance: { status: string } };
  expect(familyA.provenance.status).toBe('approved');

  await page.goto('/#/pages/' + HOME_PAGE_ID);
  await expect(page.getByTestId('block-editor')).toBeVisible();
  // 族 A 的资源可见：两个块 + 一条 home 配方（默认位于左侧「板块」页签）。
  const library = page.locator('[data-psb="editor-left-blocks"]');
  await expect(library.getByRole('button', { name: '开场板块', exact: true })).toBeVisible();
  await expect(library.getByRole('button', { name: '作品板块', exact: true })).toBeVisible();
  await expect(page.getByText('测试双板块', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '添加组合', exact: true })).toBeVisible();
  // 族 B 的块名与组合名在整份 DOM 中不存在（count 0）。
  await expect(page.getByText('隔离板块B', { exact: true })).toHaveCount(0);
  await expect(page.getByText('隔离组合B', { exact: true })).toHaveCount(0);
});

test('S6C-E2E-02 layout-less legacy page renders read-only summary and its file bytes stay untouched', async ({
  page,
}) => {
  const file = join(PAGES_DIR, LEGACY_PAGE_ID + '.md');
  const bytesBefore = await readFile(file);
  await page.goto('/#/pages/' + LEGACY_PAGE_ID);
  // 只读摘要：旧页提示文案出现，编辑控件一个都没有。
  await expect(
    page.getByText('旧版本站点仅支持兼容只读与预览构建；如需使用新版板块编辑器，请新建 v2 站点。', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '添加组合', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '保存', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '构建预览', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('标题', { exact: true })).toHaveAttribute('readonly', '');
  // 离开页面后读盘：文件字节与进入前完全一致。
  await page.goto('/#/pages');
  const bytesAfter = await readFile(file);
  expect(Buffer.compare(bytesBefore, bytesAfter)).toBe(0);
});

test('S6C-E2E-03 duplicating a v2 page from the browser keeps source bytes and mints fresh instance ids', async ({
  page,
}) => {
  const sourceFile = join(PAGES_DIR, CUSTOM_PAGE_ID + '.md');
  const sourceBefore = await readFile(sourceFile);
  const namesBefore = new Set(await readdir(PAGES_DIR));

  await page.goto('/#/pages/' + CUSTOM_PAGE_ID);
  await expect(page.getByTestId('block-editor')).toBeVisible();
  await page.locator('[data-psb="editor-right-tab-page"]').click();
  await page.locator('[data-psb=page-duplicate]').click();
  await expect(page).toHaveURL(new RegExp('/#/pages/(?!' + CUSTOM_PAGE_ID + ')' + ULID + '$', 'u'));

  const copyIds = (await readdir(PAGES_DIR)).filter(
    (name) => name.endsWith('.md') && !namesBefore.has(name),
  );
  expect(copyIds).toHaveLength(1);
  const copyId = copyIds[0]!.slice(0, -3);

  // 副本页能进板块编辑器，切到大纲页签可确认装好的两块还在。
  await page.goto('/#/pages/' + copyId);
  await expect(page.getByTestId('block-editor')).toBeVisible();
  await page.locator('[data-psb="editor-left-tab-outline"]').click();
  await expect(page.locator('.outline-row')).toHaveCount(2);

  // 读盘：源页字节与复制前一致；副本 instanceId 全新，与源页两两不同。
  const copyText = await readFile(join(PAGES_DIR, copyId + '.md'), 'utf8');
  const copyInstanceIds = [
    ...copyText.matchAll(new RegExp('instanceId: (' + ULID + ')', 'gu')),
  ].map((match) => match[1]!);
  expect(copyInstanceIds).toHaveLength(2);
  expect(new Set(copyInstanceIds).size).toBe(2);
  const sourceText = sourceBefore.toString('utf8');
  for (const instanceId of copyInstanceIds) {
    expect(sourceText).not.toContain(instanceId);
  }
  const sourceAfter = await readFile(sourceFile);
  expect(Buffer.compare(sourceBefore, sourceAfter)).toBe(0);
});

test('S6C-E2E-04 undo after delete restores exact block instance identity and order', async ({
  page,
}) => {
  await page.goto('/#/pages/' + HOME_PAGE_ID);
  await expect(page.getByTestId('block-editor')).toBeVisible();
  await page.getByRole('button', { name: '添加组合', exact: true }).click();
  await page.locator('[data-psb="editor-left-tab-outline"]').click();
  const rows = page.locator('.outline-row');
  await expect(rows).toHaveCount(2);
  const idsBefore = await rowIdsInOrder(rows);
  expect(idsBefore.every((id) => id.startsWith('block-row-'))).toBe(true);
  expect(new Set(idsBefore).size).toBe(2);

  await page.getByRole('button', { name: '删除 开场板块', exact: true }).click();
  const confirm = page.locator('[data-psb="confirm-dialog"]');
  await expect(confirm).toBeVisible();
  await confirm.locator('[data-psb="confirm-dialog-confirm"]').click();
  await expect(confirm).toHaveCount(0);
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: '撤销删除', exact: true }).click();
  await expect(rows).toHaveCount(2);

  const idsAfter = await rowIdsInOrder(rows);
  expect(idsAfter).toEqual(idsBefore);
});
