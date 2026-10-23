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
 * B2 S2 起补：empty 空态页基线（prepare 副本里 `modules: []` 的 custom 页，
 * 断言 `page.body` 只有 `list.empty` 占位、无假卡片）；目录计数断言（副本首页
 * 目录追加了一条跟合集的入口：count 非 null 显示、showCount=true 但 count=null
 * 的条目运行时不输出计数位——`packages/compose/src/compose-site.ts` 的
 * `resolveCatalogCount`，D-078）。
 * B2 S4 起补：detail 手机档（390）；`site-detail-meta-off` 用无 customFields 的
 * 作品（河岸速写）当参数关闭态样本——`settings.params.enabled` 今天无运行时
 * 消费者（竞品手记 §2.4，缺口 G-4），渲染层的真实开关是「customFields 是否为
 * 空」，断言的是同一个渲染分支：`detail.meta` 整块不输出（I-12 不输出空容器）；
 * `site-withdrawn` 用 prepare 副本里撤下的 DP004（地址 `detail`）——撤下页由
 * `renderWithdrawn` 渲染、不走模板（build-shared.ts renderOne），断言无任何
 * `data-slot` 钩子，基线钉住「纯文字 + 浏览器默认样式」的现状（缺口 G-2）。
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

/** B2 S1 起补手机档（任务书 §3 S1 基线）：home / about 各一张 390×844；B2 S3 起补 gallery；B2 S4 起补 detail。 */
const SITE_MOBILE_PAGES = [
  { name: 'site-home-390x844.png', path: '/zh-CN/', slot: 'page.hero' },
  { name: 'site-about-390x844.png', path: '/zh-CN/studio/', slot: 'page.body' },
  { name: 'site-gallery-390x844.png', path: '/zh-CN/portfolio/', slot: 'page.body' },
  { name: 'site-detail-390x844.png', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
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

/**
 * B2 S2 空态基线：`page.body` 里只有 `list.empty` 占位这一种东西——
 * 一条 `.tpl-empty`，零个 `.tpl-item`（不凑假卡片，template-contract §6.1）。
 */
test('公开站基线：site-empty-1366x900.png（空态唯一占位）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${SITE_ORIGIN}/zh-CN/empty/`);
  await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
  const body = page.locator('[data-slot="page.body"]');
  await expect(body).toBeVisible();
  await expect(body.locator('.tpl-empty')).toHaveCount(1);
  await expect(body.locator('.tpl-item')).toHaveCount(0);
  await expectScreenshot(page, 'site-empty-1366x900.png');
});

/**
 * B2 S2 目录计数位：副本首页目录四条里只有「河岸展列」（目标页跟合集）有计数；
 * 「关于页」showCount=true 但 count=null → 运行时不输出计数位，页面上的
 * `.tpl-count` 恰好 1 个（既证明非 null 会显示，也证明 null 不留空位）。
 */
test('公开站目录计数：count 非 null 显示、null 不留空位', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${SITE_ORIGIN}/zh-CN/`);
  const counts = page.locator('[data-slot="page.body"] .tpl-count');
  await expect(counts).toHaveCount(1);
  await expect(counts).toHaveText('2');
});

/**
 * B2 S4 参数关闭态基线：河岸速写（夹具里唯一 `customFields: []` 且不在撤下样本
 * 路径上的单图作品）的详情页——运行时整块不输出 `detail.meta`（page.ts
 * detailMetaSlot 空 fields 返回 null，I-12「不输出空容器」），页面上的
 * `.tpl-caption` 只剩页脚作者一行。这是任务书 S4 要求的「关闭态证据」：参数区
 * 缺席时不留空容器，模板 CSS 也不留残留样式（规则全挂在 [data-slot='detail.meta']）。
 */
test('公开站基线：site-detail-meta-off-1366x900.png（参数区不输出空容器）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${SITE_ORIGIN}/zh-CN/single-river/`);
  await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
  await expect(page.locator('[data-slot="detail.meta"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="page.footer"]')).toBeVisible();
  await expect(page.locator('.tpl-caption')).toHaveCount(1);
  await expectScreenshot(page, 'site-detail-meta-off-1366x900.png');
});

/**
 * B2 S4 撤下页基线：prepare 副本里 `withdrawn: true` 的 DP004（地址 `detail`）。
 * 撤下页由 `renderWithdrawn` 渲染（aliases.ts）：完整 HTML 但**不注入模板 CSS**、
 * 无任何 `data-slot` 钩子（build-shared.ts renderOne 按种类分流，契约
 * build-output.md §9 + ADR-0017）——`toHaveCount(0)` 钉住「不走模板」这一事实，
 * 基线图钉住「纯文字 + 浏览器默认样式」的现状（竞品手记缺口 G-2，模板改不动，
 * 已登记交主会话）。内容断言只到标题/说明可见，不锁文案全文（文案归 i18n）。
 */
test('公开站基线：site-withdrawn-1366x900.png（撤下说明页）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${SITE_ORIGIN}/zh-CN/detail/`);
  await expect(page.locator('h1.tpl-title')).toBeVisible();
  await expect(page.locator('p.tpl-lede')).toBeVisible();
  await expect(page.locator('[data-slot]')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveCount(1);
  await expectScreenshot(page, 'site-withdrawn-1366x900.png');
});

/**
 * B2 S3 gallery 版式空态基线：`kind: gallery` 的页面跟一个空合集（prepare 副本里
 * `workIds: []` 的 DC003）——`page.body` 里是「模块标题 + list.empty 占位」，
 * 零个 `.tpl-item`（不凑假卡片）。同页没有目录模块 → `page.aside` 只剩占位，
 * S3 降级规则把它整条收纳：元素仍在 DOM（`toHaveCount(1)` 只断言挂载），
 * 但不可见（display:none），正文上方不再出现「暂无内容」带。
 */
test('公开站基线：site-gallery-empty-1366x900.png（gallery 版式空态）', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${SITE_ORIGIN}/zh-CN/gallery-empty/`);
  await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
  const body = page.locator('[data-slot="page.body"]');
  await expect(body).toBeVisible();
  await expect(body.locator('.tpl-empty')).toHaveCount(1);
  await expect(body.locator('.tpl-item')).toHaveCount(0);
  const aside = page.locator('[data-slot="page.aside"]');
  await expect(aside).toHaveCount(1);
  await expect(aside).not.toBeVisible();
  await expectScreenshot(page, 'site-gallery-empty-1366x900.png');
});
