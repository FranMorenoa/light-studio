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
 * B2 U2 为 editorial-archival、B2 柱廊批 U1 为 editorial-colonnade 各出同一矩阵的五张：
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
 * cimaise 迁移 M4 起：画轨桌面表补 custom（叙事页）与 empty（主题虚线框空态，
 * 与黑金套不同像素故在画轨项目出图）；文末画轨状态断言扩到组照单入口/封面不变、
 * 详情缺图（G-1）、叙事页不被图库布局套用、撤下页与旧地址页不走模板（prepare
 * 两遍构建真实触发 moved-alias，D-069）。
 * cimaise 迁移 M5 起（迁移任务书 §5-S5「至少验证 390、767、1120、1600 宽度」）：
 * ① 响应式像素基线补 767 与 1600 两个新档位（390 已有 home、1366 已有六页）；
 * ② 画轨四宽 × 六页 DOM 扫描（不横向滚动、槽位不越界、槽位两两不重叠、导航可见、
 *    图片原比例呈现不被裁切、srcset/alt 就位）；③ 画轨 zh/en 全站链接爬取（由
 *    dist 的 site-manifest.json 枚举地址，零死链、零绝对路径）。
 */
import { expectScreenshot, waitForStablePixels } from './helpers.js';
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
    // G-1（wave3 S4-a）已销项：compose 给详情页注入作品自带投影，
    // `detail.gallery` 渲染全组图；断言钩子仍用 `detail.meta`（series-ridge 带 customFields）。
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
  // B2 柱廊批 U1：editorial-colonnade 与 archival 同矩阵（home/about/gallery/detail
  // 四页 1366 + home 390，规划片基线口径）。
  'editorial-colonnade': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
  ],
  // B2 格窗批 U2：editorial-lattice 与 colonnade 同矩阵（home/about/gallery/detail
  // 四页 1366 + home 390，规划片基线口径）。
  'editorial-lattice': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
  ],
  // cimaise 迁移 M3：画轨四页桌面 + home 手机（同 cascade/archival 矩阵）；
  // 单图/组照/无图/无 EXIF 数据面/缺可选文案/英文页/相对链接的切片状态断言见文末专用用例。
  // cimaise 迁移 M4：补 custom（叙事页基线）与 empty（画轨主题的 list.empty 空态基线
  // ——虚线框是主题层样式，与黑金套不同像素，故在画轨项目出图）。
  'cimaise-portfolio': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
    { page: 'about', path: '/zh-CN/studio/', slot: 'page.body' },
    { page: 'custom', path: '/zh-CN/notes/', slot: 'page.body' },
    { page: 'empty', path: '/zh-CN/empty/', slot: 'page.body' },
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
  'editorial-colonnade': [{ page: 'home', path: '/zh-CN/', slot: 'page.hero' }],
  'editorial-lattice': [{ page: 'home', path: '/zh-CN/', slot: 'page.hero' }],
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
 * B2 S4 参数关闭态基线（wave3 S4-a 起语义更新）：河岸速写（夹具里唯一
 * `customFields: []` 且不在撤下样本路径上的单图作品）的详情页——G-8 后
 * `detail.meta` 常驻标题块（h1=作品名），参数行零条（I-12 的「不输出」落在
 * 参数行，不再落在整个容器），页面上的 `.tpl-caption` 只剩页脚作者一行。
 * 这是任务书 S4 要求的「关闭态证据」：参数区缺席时不留空参数行，模板 CSS
 * 也不留残留样式（规则全挂在 [data-slot='detail.meta']）。
 */
test('公开站基线：site-detail-meta-off-1366x900.png（参数区不输出空容器）', async ({
  page,
  sitePreset,
}) => {
  skipUnlessBlack(sitePreset);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/single-river/`);
  await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
  const meta = page.locator('[data-slot="detail.meta"]');
  await expect(meta).toHaveCount(1);
  await expect(meta.locator('h1.tpl-title')).toHaveText('河岸速写');
  await expect(meta.locator('.tpl-caption')).toHaveCount(0);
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
 * cimaise 迁移 M3/M4 状态断言（迁移任务书 §5-S3/S4 的页面与状态补齐），只对
 * cimaise-portfolio 项目跑、全部走 DOM 断言不出基线图（empty 的画轨主题空态基线
 * 走上方 DESKTOP_PAGES 页面表）：
 * ① 组照边界（M4 扩）：首页「近作」恰 2 条（八帧组照与单帧组照各一条，成员不摊平，
 *    template-contract §5 不得拆组照）；山径八帧条目恰 1 个媒体框、恰 1 个指向
 *    series-ridge 的链接（组照是一个详情入口，不出逐帧链接）；两条组照渲染**同一
 *    封面文件**——夹具里两者 coverAssetId 同为 DA001（DW001/DW005 frontmatter），
 *    compose 投影同封面，模板无从改写封面规则（data-model §6.3 归内容层）。
 * ② 无图 + missing 目标：目录「待补目标」条目无媒体框、无可点链接
 *    （targetPath=null 不得渲染成链接，page.ts catalogEntry）；
 * ③ 详情数据面（M4 扩；G-1/G-8/G-4 已随 wave3 S4-a 销项）：山径八帧详情页
 *    渲染全组图 8 张 img（compose 注入作品自带投影，`detail.gallery` 按
 *    member 序出图）；河岸速写 1 张 img、`detail.meta` 常驻标题块但参数行
 *    零条（customFields 空；I-12 的「不输出」落在参数行）；
 * ④ 叙事页不被图库布局套用（M4）：about/custom 的 layouts 不含 page.aside
 *    （template.json），DOM 无 aside、canvas 不进双栏网格（仍 display:flex）、
 *    正文列表是 12 栏 grid 而非 multi-col 瀑布（column-count:auto、12 条轨）；
 * ⑤ list.empty 空态（M4）：empty 页正文恰 1 个 `.tpl-empty` 占位、0 张假卡
 *    （template-contract §6.1），画轨主题虚线框生效（border-style:dashed）；
 *    gallery-empty 页同占位语义，且 page.aside 挂载不可见（S3 收纳规则）；
 * ⑥ 撤下页与旧地址页（M4）：契约规定不走模板（build-output.md §9、G-2）——
 *    两页零 `data-slot`、head 零 `<style>`（模板 CSS 未注入）；旧地址页带指向
 *    新地址的**相对**链接且点击可达（D-069，禁自动跳转的终端页）；
 * ⑦ 英文页 / hreflang / 相对链接：en 首页可达；zh 首页 head 带 alternate；
 *    页内所有 href/src 都是相对路径（模板零 URL 字面量，basePath 由运行时
 *    resolveHref 统一加，build-output.md §8）。
 */
test('公开站状态断言：cimaise-portfolio 组照边界/无图/无EXIF/缺文案/叙事页/空态/撤下/旧地址/英文页', async ({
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

  // ① 组照是一个详情入口 + 封面规则不变：山径八帧恰 1 框 1 链接，两条组照同封面文件。
  const ridgeItem = recent.locator('.tpl-item', { hasText: '山径八帧' });
  await expect(ridgeItem.locator('.tpl-frame')).toHaveCount(1);
  await expect(ridgeItem.locator('a[href*="series-ridge"]')).toHaveCount(1);
  const singleItem = recent.locator('.tpl-item', { hasText: '单帧组照' });
  const ridgeSrc = await ridgeItem.locator('.tpl-frame img').getAttribute('src');
  const singleSrc = await singleItem.locator('.tpl-frame img').getAttribute('src');
  expect(ridgeSrc).not.toBeNull();
  expect(ridgeSrc).toBe(singleSrc);

  // ② 无图 + missing 目标：无媒体框、无链接。
  const missing = page.locator('[data-slot="page.body"] .tpl-item', { hasText: '待补目标' });
  await expect(missing.locator('.tpl-frame')).toHaveCount(0);
  await expect(missing.locator('a')).toHaveCount(0);

  // ⑦zh hreflang 与相对链接（在 zh 首页上断言完再走）。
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

  /** ④ 叙事页版式判据：无 aside、canvas 仍纵向流、正文列表是 12 栏 grid 非瀑布。 */
  const expectNarrativeLayout = async (): Promise<void> => {
    await expect(page.locator('[data-slot="page.aside"]')).toHaveCount(0);
    const layout = await page.evaluate(() => {
      const canvas = document.querySelector('.tpl-canvas');
      const grid = document.querySelector('[data-slot="page.body"] .tpl-grid');
      return {
        canvasDisplay: canvas === null ? null : getComputedStyle(canvas).display,
        gridDisplay: grid === null ? null : getComputedStyle(grid).display,
        gridColumnCount: grid === null ? null : getComputedStyle(grid).columnCount,
        gridTracks:
          grid === null ? 0 : getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      };
    });
    expect(layout).toEqual({
      canvasDisplay: 'flex',
      gridDisplay: 'grid',
      gridColumnCount: 'auto',
      gridTracks: 12,
    });
  };

  // ④ about 叙事页：长文阅读节奏，不被 gallery 的双栏 + 瀑布套用。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/studio/`);
  await expectNarrativeLayout();

  // ④ custom 叙事页：同判据。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/notes/`);
  await expectNarrativeLayout();

  // ⑤ list.empty：唯一占位、零假卡、画轨虚线框生效。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/empty/`);
  const emptyBody = page.locator('[data-slot="page.body"]');
  await expect(emptyBody.locator('.tpl-empty')).toHaveCount(1);
  await expect(emptyBody.locator('.tpl-item')).toHaveCount(0);
  await expect(page.locator('[data-slot="page.aside"]')).toHaveCount(0);
  const emptyBorderStyle = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector('[data-slot="page.body"] .tpl-empty') as Element)
        .borderStyle,
  );
  expect(emptyBorderStyle).toBe('dashed');

  // ⑤ gallery 版式空态：同占位语义 + aside 收纳（挂载但不可见）。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/gallery-empty/`);
  const galleryBody = page.locator('[data-slot="page.body"]');
  await expect(galleryBody.locator('.tpl-empty')).toHaveCount(1);
  await expect(galleryBody.locator('.tpl-item')).toHaveCount(0);
  const galleryAside = page.locator('[data-slot="page.aside"]');
  await expect(galleryAside).toHaveCount(1);
  await expect(galleryAside).not.toBeVisible();

  // ③ 有手填参数：2 行 customFields（地点 / 胶片）；G-1 后详情相册渲染全组图
  //（山径八帧 = 8 帧成员按序，8 张 img）。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/series-ridge/`);
  const meta = page.locator('[data-slot="detail.meta"]');
  await expect(meta).toHaveCount(1);
  await expect(meta.locator('.tpl-caption')).toHaveCount(2);
  await expect(page.locator('img')).toHaveCount(8);

  // ③④ 缺失可选文案：参数行不输出（标题块常驻，G-8）；详情 1 张图（单图作品，G-1）。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/single-river/`);
  const riverMeta = page.locator('[data-slot="detail.meta"]');
  await expect(riverMeta).toHaveCount(1);
  await expect(riverMeta.locator('h1.tpl-title')).toHaveText('河岸速写');
  await expect(riverMeta.locator('.tpl-caption')).toHaveCount(0);
  await expect(page.locator('img')).toHaveCount(1);

  // ⑥ 撤下页：不走模板（零 data-slot、head 零 style），noindex 终端页。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/detail/`);
  await expect(page.locator('h1.tpl-title')).toBeVisible();
  await expect(page.locator('[data-slot]')).toHaveCount(0);
  await expect(page.locator('head style')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveCount(1);

  // ⑥ 旧地址页：不走模板；带指向新地址的相对链接，点击可达新页（禁自动跳转的终端页）。
  await page.goto(`${siteOrigin(sitePreset.port)}/zh-CN/old-address/`);
  await expect(page.locator('h1.tpl-title')).toHaveText('「迁址样本」已移至新地址');
  const movedLink = page.locator('a.tpl-link');
  await expect(movedLink).toHaveCount(1);
  const movedHref = await movedLink.getAttribute('href');
  expect(movedHref).not.toBeNull();
  expect(movedHref === null || /^(?:[a-z][a-z0-9+.-]*:|\/|\/\/)/i.test(movedHref)).toBe(false);
  await expect(page.locator('[data-slot]')).toHaveCount(0);
  await expect(page.locator('head style')).toHaveCount(0);
  await movedLink.click();
  await expect(page).toHaveURL(/\/zh-CN\/new-address/);
  await expect(page.locator('[data-slot="site.header"]')).toBeVisible();

  // ⑦en 英文首页可达（产物真实构建，非跳转壳）。
  await page.goto(`${siteOrigin(sitePreset.port)}/en/`);
  await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
  await expect(page.locator('[data-slot="page.hero"] .tpl-title')).toHaveText('首页');
});

/**
 * cimaise 迁移 M5：响应式像素基线（迁移任务书 §5-S5 四宽验证的出图部分）。
 * 390（home）与 1366（六页）已有基线，这里补 767 与 1600 两个新档位：
 * 767 是 max-width:767 与 min-width:767 两档规则**同时命中**的收窄态（刊头字号降档、
 * gallery 双栏收成上下堆叠且墙两列），1600 钉「桌面三列 + 版心 --public-max 上限留白」。
 * 基线名沿用 `<prefix>-<page>-<width>x900` 约定；其余预设未配置本表即整组跳过。
 */
const RESPONSIVE_BASELINE_WIDTHS: readonly number[] = [767, 1600];
const RESPONSIVE_BASELINE_PAGES: Readonly<Record<string, readonly SitePageTarget[]>> = {
  'cimaise-portfolio': [
    { page: 'home', path: '/zh-CN/', slot: 'page.hero' },
    { page: 'gallery', path: '/zh-CN/portfolio/', slot: 'page.body' },
    { page: 'detail', path: '/zh-CN/series-ridge/', slot: 'detail.meta' },
  ],
};

const RESPONSIVE_BASELINE_UNION = [
  ...new Map(
    Object.values(RESPONSIVE_BASELINE_PAGES)
      .flat()
      .map((t) => [t.page, t]),
  ).values(),
];

for (const width of RESPONSIVE_BASELINE_WIDTHS) {
  for (const target of RESPONSIVE_BASELINE_UNION) {
    test(`公开站基线：${target.page}-${String(width)}x900`, async ({ page, sitePreset }) => {
      const pages = RESPONSIVE_BASELINE_PAGES[sitePreset.id];
      test.skip(pages === undefined, `预设 ${sitePreset.id} 未配置响应式基线表`);
      if (pages === undefined) {
        return;
      }
      const entry = pages.find((item) => item.page === target.page);
      test.skip(
        entry === undefined,
        `预设 ${sitePreset.id} 不为 ${target.page} 出 ${String(width)} 宽基线`,
      );
      if (entry === undefined) {
        return;
      }
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${siteOrigin(sitePreset.port)}${entry.path}`);
      await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
      await expect(page.locator(`[data-slot="${entry.slot}"]`).first()).toBeVisible();
      await expectScreenshot(
        page,
        `${baselinePrefix(sitePreset.id)}-${entry.page}-${String(width)}x900.png`,
      );
    });
  }
}

/** 一次四宽扫描的单页读数（槽位盒 + 导航 + 图片语义）。 */
interface ResponsiveScan {
  readonly scrollWidth: number;
  readonly outOfViewport: readonly string[];
  readonly overlaps: readonly string[];
  readonly navLinks: number;
  readonly images: readonly {
    readonly alt: string;
    readonly complete: boolean;
    readonly naturalWidth: number;
    readonly boxRatio: number;
    readonly attrRatio: number;
    readonly srcset: string;
  }[];
}

/**
 * cimaise 迁移 M5：四宽（390/767/1120/1600）× 六页 DOM 扫描——迁移任务书 §5-S5
 * 「标题、导航、图片和元数据无重叠或溢出；图片不因模板被裁掉关键内容，响应式变体
 * 和 alt 语义正确」的断言面。四个宽度都落在白名单档位的两侧边界上：390（<480，
 * 验收视口不是断点）、767（=767，max/min 两档同时命中）、1120（=1120，墙升三列）、
 * 1600（>1120 桌面档 + 版心上限）；断点本身只允许白名单值，由 packages/templates
 * 的 scanStyles 守住（M5 记录 §CSS 扫描另附文本级扫描证据）。
 *
 * 溢出：documentElement.scrollWidth ≤ 视口宽 + 每个槽位盒都在视口内；
 * 重叠：body.tpl-canvas 直接子元素（全部是 data-slot 槽位）两两求交，交叠宽高都
 *   >1px 记一次——纵向 flex 流与 gallery 双栏 grid 里槽位本应互不相交；
 * 图片：加载完成（complete/naturalWidth>0，先整页滚动触发 lazy）、alt 非空、
 *   srcset 非空、渲染盒宽高比与 width/height 属性比一致（≤2%，即 height:auto
 *   原比例呈现、无 cover 裁切——TC-04 的产物级证据）。
 */
test('公开站响应式扫描：cimaise-portfolio 390/767/1120/1600 无溢出无重叠、图片原比例', async ({
  page,
  sitePreset,
}) => {
  test.skip(sitePreset.id !== 'cimaise-portfolio', '仅 cimaise-portfolio 的 S5 响应式扫描');
  const pages = [
    { name: 'home', path: '/zh-CN/' },
    { name: 'gallery', path: '/zh-CN/portfolio/' },
    { name: 'detail', path: '/zh-CN/series-ridge/' },
    { name: 'about', path: '/zh-CN/studio/' },
    { name: 'custom', path: '/zh-CN/notes/' },
    { name: 'empty', path: '/zh-CN/empty/' },
  ] as const;
  for (const width of [390, 767, 1120, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    for (const target of pages) {
      await page.goto(`${siteOrigin(sitePreset.port)}${target.path}`);
      await expect(page.locator('[data-slot="site.header"]')).toBeVisible();
      // 整页滚一遍再回顶：loading="lazy" 的图不进视口就不加载（helpers.ts 同款处理）。
      await waitForStablePixels(page);
      const scan = await page.evaluate((vw: number): ResponsiveScan => {
        const canvas = document.querySelector('body.tpl-canvas');
        const children = canvas === null ? [] : Array.from(canvas.children);
        const boxes = children.map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            label:
              element.getAttribute('data-slot') ??
              element.getAttribute('data-renderer') ??
              element.tagName,
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
          };
        });
        const overlaps: string[] = [];
        for (const [index, first] of boxes.entries()) {
          for (const second of boxes.slice(index + 1)) {
            const crossWidth =
              Math.min(first.right, second.right) - Math.max(first.left, second.left);
            const crossHeight =
              Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
            if (crossWidth > 1 && crossHeight > 1) {
              overlaps.push(`${first.label}×${second.label}`);
            }
          }
        }
        return {
          scrollWidth: document.documentElement.scrollWidth,
          outOfViewport: boxes
            .filter((box) => box.left < -0.51 || box.right > vw + 0.51)
            .map((box) => `${box.label} [${Math.round(box.left)}, ${Math.round(box.right)}]`),
          overlaps,
          navLinks: Array.from(document.querySelectorAll('.tpl-nav .tpl-link')).filter((link) => {
            const rect = link.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          }).length,
          images: Array.from(document.images).map((image) => {
            const rect = image.getBoundingClientRect();
            const widthAttr = image.getAttribute('width');
            const heightAttr = image.getAttribute('height');
            return {
              alt: image.alt,
              complete: image.complete,
              naturalWidth: image.naturalWidth,
              boxRatio: rect.height > 0 ? rect.width / rect.height : 0,
              attrRatio:
                widthAttr !== null && heightAttr !== null && Number(heightAttr) > 0
                  ? Number(widthAttr) / Number(heightAttr)
                  : 0,
              srcset: image.getAttribute('srcset') ?? '',
            };
          }),
        };
      }, width);
      const label = `${String(width)} 宽 @ ${target.name}`;
      expect(scan.scrollWidth, `${label} 文档横向溢出`).toBeLessThanOrEqual(width);
      expect(scan.outOfViewport, `${label} 槽位越出视口`).toEqual([]);
      expect(scan.overlaps, `${label} 槽位两两重叠`).toEqual([]);
      expect(scan.navLinks, `${label} 可见导航链接数`).toBeGreaterThanOrEqual(1);
      for (const image of scan.images) {
        expect(image.complete, `${label} 图片未加载完成`).toBe(true);
        expect(image.naturalWidth, `${label} 图片解码宽度为 0`).toBeGreaterThan(0);
        expect(image.alt.trim(), `${label} 图片 alt 为空`).not.toBe('');
        expect(image.srcset, `${label} 图片缺 srcset 响应式变体`).not.toBe('');
        expect(
          Math.abs(image.boxRatio - image.attrRatio) / image.attrRatio,
          `${label} 图片盒宽高比偏离原比例（疑似裁切）`,
        ).toBeLessThanOrEqual(0.02);
      }
    }
  }
});

/**
 * cimaise 迁移 M5：zh/en 全站链接爬取——迁移任务书 §5-S5「所有链接在多语言下仍可达」。
 * 地址清单取自产物 `site-manifest.json` 的 `pages[].address`（含首页 `index` 特例、
 * 撤下页与 moved-alias 旧地址页，映射见 core-schema pageArtifactPath），对每页收集
 * `<a href>` 与 `<img src>` 逐个请求：全部 200、零绝对路径（basePath='' 构建，与
 * M3/M4 的零绝对路径口径一致）；basePath 非空构建见 M5 记录的临时脚本实测。
 */
test('公开站链接可达：cimaise-portfolio zh/en 全站爬取零死链零绝对路径', async ({
  page,
  sitePreset,
}) => {
  test.skip(sitePreset.id !== 'cimaise-portfolio', '仅 cimaise-portfolio 的 S5 全站链接爬取');
  for (const locale of ['zh-CN', 'en']) {
    const origin = siteOrigin(sitePreset.port);
    const manifestRes = await page.request.get(`${origin}/${locale}/site-manifest.json`);
    expect(manifestRes.status(), `${locale} site-manifest.json 可达`).toBe(200);
    const manifest = (await manifestRes.json()) as {
      readonly pages: readonly { readonly address: string }[];
    };
    const addresses = manifest.pages.map((entry) => entry.address);
    expect(addresses.length, `${locale} 清单页面数下限`).toBeGreaterThanOrEqual(12);
    const failures: string[] = [];
    const absolutePaths: string[] = [];
    let checkedLinks = 0;
    for (const address of addresses) {
      // core-schema pageArtifactPath：地址 `index` 是首页特例（locale 根 index.html）。
      const pageUrl = `${origin}/${locale}/${address === 'index' ? 'index.html' : `${address}/index.html`}`;
      const pageRes = await page.request.get(pageUrl);
      expect(pageRes.status(), `${pageUrl} 可达`).toBe(200);
      const html = await pageRes.text();
      for (const match of html.matchAll(/(?:<a[^>]*\bhref|<img[^>]*\bsrc)="([^"]+)"/g)) {
        const raw = match[1] ?? '';
        if (/^(?:[a-z][a-z0-9+.-]*:|\/|\/\/)/i.test(raw)) {
          absolutePaths.push(`${pageUrl} → ${raw}`);
        }
        const target = new URL(raw, pageUrl);
        if (target.origin !== origin) {
          continue;
        }
        const linkRes = await page.request.get(target.href);
        checkedLinks += 1;
        if (linkRes.status() !== 200) {
          failures.push(`${pageUrl} → ${target.href}（${String(linkRes.status())}）`);
        }
      }
    }
    expect(failures, `${locale} 死链`).toEqual([]);
    expect(absolutePaths, `${locale} 绝对路径`).toEqual([]);
    expect(checkedLinks, `${locale} 检查的链接数下限`).toBeGreaterThanOrEqual(30);
  }
});
