/**
 * 公开站视觉基线（B2 S0 起；B2 T1 起按预设参数化）。
 *
 * 数据面：`prepare-site.mjs --preset <id>` 把 `tests/fixtures/typical` 副本按内置预设
 * 构建成 `tests/.tmp/visual-site-<id>/dist/<locale>/`，`serve-site.mjs` 按预设各占一个
 * 端口静态伺服（清单见 `site-presets.ts`）。公开站无登录态，不需要令牌注入；等待与
 * 禁动画参数沿用 `helpers.expectScreenshot`（字体/图片 decode + 全局 `animations: 'disabled'`）。
 *
 * 基线命名：editorial-black 沿用 S0 起的历史前缀 `site`（整批改名等于无意义重录），
 * 其余预设 `site-<presetId>-`；每个预设有自己的页面表（哪些页面出基线）。用例按
 * 「页面并集」注册，用例体内按所在项目的 `sitePreset` 夹具取自己的表——表里没有
 * 的页面对本预设跳过。
 * B2 T1 为 editorial-ivory、B2 T2 为 editorial-mono、B2 U1 为 editorial-cascade、
 * B2 U2 为 editorial-archival 各出同一矩阵的五张：
 * home/about/gallery/detail 四页 1366 + home 390；附加态基线（空态/参数关闭/撤下/
 * gallery 空态）暂只由 editorial-black 出图——它们钉的运行时行为与预设无关（撤下页
 * 甚至不走模板），不为每套预设复制一份同像素基线。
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
import { expectScreenshot } from './helpers.js';
import { expect, test } from './site-presets.js';

interface SitePageTarget {
  readonly page: string;
  readonly path: string;
  readonly slot: string;
}

/** 桌面档基线表（1366×900），按预设 id 配置。 */
const DESKTOP_PAGES: Readonly<Record<string, readonly SitePageTarget[]>> = {
  'editorial-black': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    // 已知数据面缺口（S0 盘点）：作品详情页 `moduleData: []`，`detail.gallery` 现渲染为空，
    // 详情页能断言的钩子是 `detail.meta`（series-ridge 带 customFields）。
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
    { page: 'custom', path: '/zh-CN/notes/', slot: 'page.body' },
  ],
  // B2 T1：任务书要求的四页（home / gallery / detail / about）。
  'editorial-ivory': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
  ],
  // B2 T2：editorial-mono 与 ivory 同矩阵（四页桌面 + home 手机）。
  'editorial-mono': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
  ],
  // B2 U1：editorial-cascade 与 ivory/mono 同矩阵（四页桌面 + home 手机）。
  'editorial-cascade': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
  ],
  // B2 U2：editorial-archival 与 cascade 同矩阵（四页桌面 + home 手机）。
  'editorial-archival': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
  ],
  // cimaise 迁移 M3：画轨与 cascade 同矩阵（四页桌面 + home 手机）；单图/组照/
  // 无图/无 EXIF 数据面/缺可选文案/英文页/相对链接的切片状态断言见文末专用用例。
  'cimaise-portfolio': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
  ],
};

/** 手机档基线表（390×844，含不横向滚动断言），按预设 id 配置。 */
const MOBILE_PAGES: Readonly<Record<string, readonly SitePageTarget[]>> = {
  'editorial-black': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
  ],
  'editorial-ivory': [{ page: 'home', path: '/zh-CN/', slot: 'page.hero' }],
  'editorial-mono': [{ page: 'home', path: '/zh-CN/', slot: 'page.hero' }],
  'editorial-cascade': [{ page: 'home', path: '/zh-CN/', slot: 'page.hero' }],
  'editorial-archival': [{ page: 'home', path: '/zh-CN/', slot: 'page.hero' }],
  'cimaise-portfolio': [{ page: 'home', path: '/zh-CN/', slot: 'page.hero' }],
};

/**
 * 基线前缀：editorial-black 沿用 S0 起的历史名 `site`（零重录），其余 `site-<id>`。
 */
const LEGACY_PREFIXES: Readonly<Record<string, string>> = { 'editorial-black': 'site' };

const baselinePrefix = (id: string): string => LEGACY_PREFIXES[id] ?? `site-${id}`;

/**
 * 取本预设的页面表；未配置的预设（含夹具漏配的空 id）在此给出明确报错，
 * 而不是误连别家端口或静默零基线。
 */
const presetPages = (
  table: Readonly<Record<string, readonly SitePageTarget[]>>,
  id: string,
): readonly SitePageTarget[] => {
  const pages = table[id];
  if (pages === undefined) {
    throw new Error(
      `公开站基线未配置预设「${id}」：请在 DESKTOP_PAGES / MOBILE_PAGES 补页面表` +
        `（预设清单见 tests/visual/site-presets.ts）`,
    );
  }
  return pages;
};

/** 用例注册面：所有预设的页面并集（同一用例在各 site 项目里各跑各的表）。 */
const DESKTOP_UNION = [
  ...new Map(
    Object.values(DESKTOP_PAGES)
      .flat()
      .map((t) => [t.page, t]),
  ).values(),
];
const MOBILE_UNION = [
  ...new Map(
    Object.values(MOBILE_PAGES)
      .flat()
      .map((t) => [t.page, t]),
  ).values(),
];

const siteOrigin = (port: number): string => `http://127.0.0.1:${String(port)}`;

for (const target of DESKTOP_UNION) {
  test(`公开站基线：${target.page}-1366x900`, async ({ page, sitePreset }) => {
    const pages = presetPages(DESKTOP_PAGES, sitePreset.id);
    const entry = pages.find((item) => item.page === target.page);
    test.skip(entry === undefined, `预设 ${sitePreset.id} 不为 ${target.page} 出桌面基线`);
    if (entry === undefined) {
      return;
    }
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto(`${siteOrigin(sitePreset.port)}${entry.path}`);
    // 到的是渲染完成的产物页：站头与目标版式的钩子都在 DOM 里。
    await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
    await expect(page.locator(`[data-slot="${entry.slot}"]`).first()).toBeVisible();
    await expectScreenshot(page, `${baselinePrefix(sitePreset.id)}-${entry.page}-1366x900.png`);
  });
}

for (const target of MOBILE_UNION) {
  test(`公开站基线：${target.page}-390x844`, async ({ page, sitePreset }) => {
    const pages = presetPages(MOBILE_PAGES, sitePreset.id);
    const entry = pages.find((item) => item.page === target.page);
    test.skip(entry === undefined, `预设 ${sitePreset.id} 不为 ${target.page} 出手机基线`);
    if (entry === undefined) {
      return;
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${siteOrigin(sitePreset.port)}${entry.path}`);
    await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
    await expect(page.locator(`[data-slot="${entry.slot}"]`).first()).toBeVisible();
    // S1 验收口径：390 宽不横向滚动（文档元素不超视口宽）。
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(390);
    await expectScreenshot(page, `${baselinePrefix(sitePreset.id)}-${entry.page}-390x844.png`);
  });
}

/** 附加态基线只归 editorial-black：运行时行为断言与预设无关，不按预设复制同像素基线。 */
const skipUnlessBlack = (sitePreset: { readonly id: string }): void => {
  test.skip(
    sitePreset.id !== 'editorial-black',
    `附加态基线暂只由 editorial-black 出图（当前预设 ${sitePreset.id}）`,
  );
};

/**
 * B2 S2 空态基线：`page.body` 里只有 `list.empty` 占位这一种东西——
 * 一条 `.tpl-empty`，零个 `.tpl-item`（不凑假卡片，template-contract §6.1）。
 */
test('公开站基线：site-empty-1366x900.png（空态唯一占位）', async ({ page, sitePreset }) => {
  skipUnlessBlack(sitePreset);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/empty/`);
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
 * 这是运行时行为、与预设无关：每套预设项目里都跑一遍，作为跨预设一致性证据。
 */
test('公开站目录计数：count 非 null 显示、null 不留空位', async ({ page, sitePreset }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/`);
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
test('公开站基线：site-detail-meta-off-1366x900.png（参数区不输出空容器）', async ({
  page,
  sitePreset,
}) => {
  skipUnlessBlack(sitePreset);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/single-river/`);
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
test('公开站基线：site-withdrawn-1366x900.png（撤下说明页）', async ({ page, sitePreset }) => {
  skipUnlessBlack(sitePreset);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/detail/`);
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
test('公开站基线：site-gallery-empty-1366x900.png（gallery 版式空态）', async ({
  page,
  sitePreset,
}) => {
  skipUnlessBlack(sitePreset);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/gallery-empty/`);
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

/**
 * cimaise 迁移 M3 状态断言（迁移任务书 §5-S3 的垂直切片状态），只对
 * cimaise-portfolio 项目跑、全部走 DOM 断言不出基线图：
 * ① 组照整体：首页「近作」一章恰 2 条（八帧组照与单帧组照各一条，成员不摊平，
 *    template-contract §5 不得拆组照）；
 * ② 无图 + missing 目标：目录「待补目标」条目无媒体框、无可点链接
 *    （targetPath=null 不得渲染成链接，page.ts catalogEntry）；
 * ③ 无 EXIF 数据面、有手填参数：山径八帧详情 detail.meta 恰 2 行——公开站数据面
 *    只有 work.customFields（core-schema artifacts.ts），EXIF 不在数据面上，
 *    「无 EXIF」是常态而非降级；
 * ④ 缺失可选文案：河岸速写（customFields: []）详情整块不输出 detail.meta
 *    （I-12 不输出空容器，page.ts detailMetaSlot）；
 * ⑤ 英文页 / hreflang / 相对链接：en 首页可达；zh 首页 head 带 alternate；
 *    页内所有 href/src 都是相对路径（不以 / 或协议开头——模板零 URL 字面量，
 *    basePath 由运行时 resolveHref 统一加，build-output.md §8）。
 */
test('公开站状态断言：cimaise-portfolio 单图/组照/无图/无EXIF/缺文案/英文页/相对链接', async ({
  page,
  sitePreset,
}) => {
  test.skip(sitePreset.id !== 'cimaise-portfolio', '仅 cimaise-portfolio 的切片状态断言');
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/`);

  // ① 组照整体：标题恰为「近作」的章节模块，列表 2 条。
  const recent = page
    .locator('[data-slot="page.body"] > section')
    .filter({ has: page.getByRole('heading', { name: '近作', exact: true }) });
  await expect(recent.locator('.tpl-item')).toHaveCount(2);

  // ② 无图 + missing 目标：无媒体框、无链接。
  const missing = page.locator('[data-slot="page.body"] .tpl-item', { hasText: '待补目标' });
  await expect(missing.locator('.tpl-frame')).toHaveCount(0);
  await expect(missing.locator('a')).toHaveCount(0);

  // ⑤zh hreflang 与相对链接（在 zh 首页上断言完再走）。
  await expect(page.locator('link[rel="alternate"]')).toHaveCount(2);
  const absoluteTargets = await page.evaluate(() => {
    const offenders: string[] = [];
    for (const el of document.querySelectorAll('a[href], img[src]')) {
      const raw = el.getAttribute('href') ?? el.getAttribute('src') ?? '';
      if (/^(?:[a-z][a-z0-9+.-]*:|\/|\/\/)/i.test(raw)) {
        offenders.push(raw);
      }
    }
    return offenders;
  });
  expect(absoluteTargets).toEqual([]);

  // ③ 有手填参数：2 行 customFields（地点 / 胶片）。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/series-ridge/`);
  const meta = page.locator('[data-slot="detail.meta"]');
  await expect(meta).toHaveCount(1);
  await expect(meta.locator('.tpl-caption')).toHaveCount(2);

  // ④ 缺失可选文案：整块不输出（不出空容器）。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/single-river/`);
  await expect(page.locator('[data-slot="detail.meta"]')).toHaveCount(0);

  // ⑤en 英文首页可达（产物真实构建，非跳转壳）。
  await page.goto(`${siteOrigin(sitePreset.port)}/en/`);
  await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
  await expect(page.locator('[data-slot="page.hero"] .tpl-title')).toHaveText('首页');
});
