/**
 * W16 S5 性价比阶段 C 写域：浏览器批量场景。
 *
 * 只消费既有真实入口：`blockBrowserFixture` 起本机静态服务，夹具由
 * `prepareBrowserBuild` 走真实 CLI / v2 planner / writer 产出；不修改实现、夹具或根配置。
 * 场景 ID（C-BROWSER-*）与 `docs/dev/w16-s5-batch-browser-evidence.json` 一一对应。
 */
import { SiteManifestV2Schema } from '../../packages/core-schema/src/index.js';
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { blockBrowserFixture } from '../support/block-browser.js';

const INSTANCES = [
  '01JD8Q2W3X4Y5Z6A7B8C9D0F01',
  '01JD8Q2W3X4Y5Z6A7B8C9D0F02',
  '01JD8Q2W3X4Y5Z6A7B8C9D0F03',
] as const;

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.mjs': 'javascript',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json',
};

type BrowserFixture = Awaited<ReturnType<typeof blockBrowserFixture>>;
interface ResponseRecord {
  url: string;
  status: number;
  contentType: string;
}

let fixture: BrowserFixture;
let enhanced: BrowserFixture;
let review: BrowserFixture;
let states: BrowserFixture;

test.beforeAll(async () => {
  fixture = await blockBrowserFixture('s5-batch-e2e');
  enhanced = await blockBrowserFixture('s5-batch-e2e-enhanced', 'enhanced');
  review = await blockBrowserFixture('s5-batch-e2e-review', 'review');
  states = await blockBrowserFixture('s5-batch-e2e-states', 'states');
});

test.afterAll(async () => {
  await Promise.all([fixture?.close(), enhanced?.close(), review?.close(), states?.close()]);
});

function track(page: Page): { requests: string[]; responses: ResponseRecord[] } {
  const requests: string[] = [];
  const responses: ResponseRecord[] = [];
  page.on('request', (request) => {
    requests.push(request.url());
  });
  page.on('response', (response) => {
    responses.push({
      url: response.url(),
      status: response.status(),
      contentType: response.headers()['content-type'] ?? '',
    });
  });
  return { requests, responses };
}

function extensionOf(url: string): string {
  const path = new URL(url).pathname;
  const dot = path.lastIndexOf('.');
  return dot === -1 ? '' : path.slice(dot).toLowerCase();
}

/** 离线口径：每个请求都落在夹具 origin 的 /photos/ 前缀内，零外部请求。 */
function expectLoopbackOnly(requests: readonly string[], origin: string): void {
  expect(requests.length).toBeGreaterThan(0);
  for (const url of requests) {
    expect(new URL(url).origin, url).toBe(origin);
    expect(new URL(url).pathname.startsWith('/photos/'), url).toBe(true);
  }
}

/** 实际发生的每个响应都要 200，且扩展名必须是已登记的本地资源类型。 */
function expectMime(responses: readonly ResponseRecord[], expected: readonly string[]): void {
  for (const item of responses) {
    expect(item.status, item.url).toBe(200);
    const extension = extensionOf(item.url);
    const mime = MIME[extension];
    if (mime === undefined)
      throw new Error('unexpected local resource extension ' + extension + ' at ' + item.url);
    expect(item.contentType.toLowerCase(), item.url).toContain(mime);
  }
  const seen = new Set(responses.map((item) => extensionOf(item.url)));
  for (const extension of expected) expect([...seen], extension).toContain(extension);
}

test('C-BROWSER-ORDER keeps three synthetic instances in authored DOM order', async ({ page }) => {
  await page.goto(fixture.origin + '/photos/zh-CN/index.html');
  const sections = page.locator('main > [data-block-instance]');
  await expect(sections).toHaveCount(3);
  expect(
    await sections.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('data-block-instance')),
    ),
  ).toEqual([...INSTANCES]);
  expect(await sections.evaluateAll((elements) => elements.map((element) => element.id))).toEqual(
    INSTANCES.map((instance) => 'block-' + instance),
  );
  await expect(page.locator('main [data-block-instance] h2')).toHaveText([
    'Synthetic mechanism',
    'Synthetic mechanism',
    'Synthetic mechanism',
  ]);
  await expect(page.locator('main figcaption')).toHaveText([
    '第一张照片',
    '第一张照片',
    '第一张照片',
  ]);
  await expect(page.locator('main img')).toHaveCount(3);
  const sources = await page
    .locator('main img')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('src') ?? ''));
  expect(sources).toHaveLength(3);
  expect(sources.every((source) => source.startsWith('/photos/assets/'))).toBe(true);
  for (const instance of INSTANCES) {
    const section = page.locator('#block-' + instance);
    await expect(section).toHaveCount(1);
    await expect(section.getByRole('heading', { name: 'Synthetic mechanism' })).toHaveCount(1);
    await expect(section.locator('figure')).toHaveCount(1);
    await expect(section.locator('img')).toHaveCount(1);
    await expect(section.locator('.card[data-psb-instance="i-' + instance + '"]')).toHaveCount(1);
  }
  const ids = await page
    .locator('[id]')
    .evaluateAll((elements) => elements.map((element) => element.id));
  expect(new Set(ids).size).toBe(ids.length);
});

test('C-BROWSER-REBUILD reverses DOM order and binds the second work after a real rebuild', async ({
  page,
}) => {
  const rebuilt = await blockBrowserFixture('s5-batch-e2e-rebuild');
  try {
    await rebuilt.entry.rebuildWithChangedBindings(rebuilt.root);
    await page.goto(rebuilt.origin + '/photos/zh-CN/index.html');
    const sections = page.locator('main > [data-block-instance]');
    await expect(sections).toHaveCount(3);
    expect(
      await sections.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute('data-block-instance')),
      ),
    ).toEqual([INSTANCES[2], INSTANCES[1], INSTANCES[0]]);
    await expect(page.locator('main figcaption')).toHaveText([
      '第一张照片',
      'Second binding',
      '第一张照片',
    ]);
    const sources = await page
      .locator('main img')
      .evaluateAll((elements) => elements.map((element) => element.getAttribute('src') ?? ''));
    expect(sources).toHaveLength(3);
    expect(new Set(sources).size).toBe(2);
    expect(sources.every((source) => source.startsWith('/photos/assets/'))).toBe(true);
    await page.goto(rebuilt.origin + '/photos/zh-CN/second/');
    await expect(page.locator('h1')).toHaveText('Second binding');
    await page.goto(rebuilt.origin + '/photos/zh-CN/morning/');
    await expect(page.locator('h1')).toHaveText('第一张照片');
  } finally {
    await rebuilt.close();
  }
});

test.describe('C-BROWSER-NOJS', () => {
  test.use({ javaScriptEnabled: false });

  test('serves complete SSR under /photos without scripts or unresolved tokens', async ({
    page,
    request,
  }) => {
    const { requests, responses } = track(page);
    await page.goto(fixture.origin + '/photos/zh-CN/index.html');
    await expect(page.locator('main [data-block-instance]')).toHaveCount(3);
    await expect(page.getByRole('heading', { name: 'Synthetic mechanism' })).toHaveCount(3);
    await expect(page.locator('main img')).toHaveCount(3);
    await expect(page.locator('[data-enhancement]')).toHaveCount(0);
    expect(
      await page.evaluate(() =>
        [...document.images].map((image) => image.complete && image.naturalWidth > 0),
      ),
    ).toEqual([true, true, true]);
    expect(await page.locator('body').innerText()).toContain('最小样本的首页。');
    const content = await page.content();
    expect(content).not.toMatch(/\{\{|\}\}/);
    const targets = await page.locator('[href], [src]').evaluateAll((elements) =>
      elements.map((element) => ({
        tag: element.tagName.toLowerCase(),
        value: element.getAttribute(element.hasAttribute('href') ? 'href' : 'src') ?? '',
      })),
    );
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      if (target.value.startsWith('#')) continue;
      expect(target.value, target.tag).toMatch(/^\/photos\//);
    }
    expectLoopbackOnly(requests, fixture.origin);
    expectMime(responses, ['.html', '.css', '.avif']);
    const alternates = await page
      .locator('link[rel=alternate]')
      .evaluateAll((elements) => elements.map((element) => (element as HTMLLinkElement).href));
    expect(alternates.length).toBeGreaterThan(0);
    for (const link of alternates) {
      const response = await request.get(link);
      expect(response.status(), link).toBe(200);
      expect(response.headers()['content-type']).toContain('text/html');
    }
    await page.goto(fixture.origin + '/photos/en/index.html');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Synthetic mechanism' })).toHaveCount(3);
  });
});

test('C-BROWSER-ENHANCE-ISOLATION preserves SSR on sync/async failures and cleans once', async ({
  page,
}) => {
  const { requests } = track(page);
  await page.goto(enhanced.origin + '/photos/zh-CN/index.html');
  await expect(page.locator('[data-enhancement=failed]')).toHaveCount(2);
  await expect(page.locator('[data-enhancement=ready]')).toHaveCount(1);
  await expect(page.locator('[data-test-ready=true]')).toHaveCount(1);
  await expect(page.locator('[data-test-ready=true]')).toHaveAttribute('id', /F03$/);
  await expect(page.locator('[data-motion=false]')).toHaveCount(1);
  for (const instance of [INSTANCES[0], INSTANCES[1]]) {
    const root = page.locator('#block-' + instance);
    await expect(root).toHaveCount(1);
    await expect(root.locator('.card')).toHaveCount(1);
    await expect(root.getByRole('heading', { name: 'Synthetic mechanism' })).toHaveCount(1);
    await expect(root.locator('figure')).toHaveCount(1);
    await expect(root.locator('[role=status].psb-enhancement-status')).toHaveCount(1);
    await expect(root).toHaveAttribute('data-enhancement', 'failed');
    expect(await root.getAttribute('hidden')).toBeNull();
    expect(await root.getAttribute('data-test-ready')).toBeNull();
  }
  const good = page.locator('#block-' + INSTANCES[2]);
  await expect(good.getByRole('heading', { name: 'Synthetic mechanism' })).toHaveCount(1);
  await expect(good.locator('figure')).toHaveCount(1);
  await expect(good).toHaveAttribute('data-test-ready', 'true');
  await expect(good).toHaveAttribute('data-enhancement', 'ready');
  expect(
    await page.evaluate(() => ({
      loads: (globalThis as unknown as { s5Loads?: number }).s5Loads ?? 0,
      inits: (globalThis as unknown as { s5Inits?: number }).s5Inits ?? 0,
    })),
  ).toEqual({ loads: 1, inits: 3 });
  const manifest = SiteManifestV2Schema.parse(
    JSON.parse(
      await readFile(join(enhanced.directory, 'zh-CN/site-manifest.json'), 'utf8'),
    ) as unknown,
  );
  const scripts = manifest.resources
    .filter((resource) => resource.kind === 'script')
    .map((resource) => resource.path);
  expect(scripts).toHaveLength(3);
  for (const script of scripts) {
    const hits = requests.filter((url) => url === enhanced.origin + '/photos/' + script);
    expect(hits, script).toHaveLength(1);
  }
  const cleaned = await page.evaluate(async () => {
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    return (globalThis as unknown as { s5Cleaned?: number }).s5Cleaned ?? 0;
  });
  expect(cleaned).toBe(1);
});

test.describe('C-BROWSER-ENHANCE-REDUCED', () => {
  test.use({ reducedMotion: 'reduce' });

  test('maps prefers-reduced-motion into the enhancement data-motion flag', async ({ page }) => {
    await page.goto(enhanced.origin + '/photos/zh-CN/index.html');
    await expect(page.locator('[data-enhancement=ready]')).toHaveCount(1);
    await expect(page.locator('[data-enhancement=failed]')).toHaveCount(2);
    await expect(page.locator('[data-test-ready=true]')).toHaveAttribute('data-motion', 'true');
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(
      true,
    );
  });
});

test('C-BROWSER-MIME-ENHANCED requests only loopback html/css/modules/font/image with true MIME', async ({
  page,
}) => {
  const { requests, responses } = track(page);
  await page.goto(enhanced.origin + '/photos/zh-CN/index.html');
  await expect(page.locator('[data-enhancement=ready]')).toHaveCount(1);
  await expect
    .poll(
      () => ({
        html: responses.filter((item) => extensionOf(item.url) === '.html').length,
        css: responses.filter((item) => extensionOf(item.url) === '.css').length,
        mjs: responses.filter((item) => extensionOf(item.url) === '.mjs').length,
        ttf: responses.filter((item) => extensionOf(item.url) === '.ttf').length,
        avif: responses.filter((item) => extensionOf(item.url) === '.avif').length,
      }),
      { timeout: 15_000 },
    )
    .toEqual({ html: 1, css: 4, mjs: 3, ttf: 1, avif: 1 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map(async (image) => image.decode().catch(() => undefined)),
    );
  });
  expectLoopbackOnly(requests, enhanced.origin);
  expectMime(responses, ['.html', '.css', '.mjs', '.ttf', '.avif']);
  const fontStatuses = await page.evaluate(() =>
    [...document.fonts]
      .filter((font) => font.family.includes('S5 Test'))
      .map((font) => font.status),
  );
  expect(fontStatuses).toContain('loaded');
});

test('C-BROWSER-REVIEW renders the real review detail with local background only', async ({
  page,
  request,
}) => {
  const manifest = SiteManifestV2Schema.parse(
    JSON.parse(
      await readFile(join(review.directory, 'zh-CN/site-manifest.json'), 'utf8'),
    ) as unknown,
  );
  expect(manifest.purpose).toBe('review');
  const detail = manifest.pages.find((entry) => entry.kind === 'detail');
  if (!detail) throw new Error('review detail page missing');
  const { requests, responses } = track(page);
  await page.goto(review.origin + '/photos/zh-CN/' + detail.path);
  // 真实导出块自带 h1（Linear Gradation），页面标题在 neutral chrome 的页头里。
  await expect(page.locator('main > .psb-page-heading h1')).toHaveText('第一张照片');
  await expect(page.locator('main > [data-block-instance]')).toHaveCount(1);
  await expect(page.locator('[data-psb-instance]')).not.toHaveCount(0);
  await expect(page.locator('[data-neutral-state=invalid]')).toHaveCount(0);
  const background = await page
    .locator('[id$=parallax-bg]')
    .evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(background).toContain(review.origin + '/photos/assets/');
  expect(background).toContain('.avif');
  expect(background).not.toContain('{{');
  expect(await page.content()).not.toMatch(/\{\{|\}\}/);
  const backgroundUrl = /url\("?([^")]+)"?\)/.exec(background)?.[1];
  if (!backgroundUrl) throw new Error('background url missing: ' + background);
  const image = await request.get(backgroundUrl);
  expect(image.status(), backgroundUrl).toBe(200);
  expect(image.headers()['content-type']).toContain('image/avif');
  expectLoopbackOnly(requests, review.origin);
  await expect
    .poll(() => responses.filter((item) => extensionOf(item.url) === '.avif').length, {
      timeout: 15_000,
    })
    .toBeGreaterThan(0);
  expectMime(responses, ['.html', '.css', '.avif']);
  for (const resource of manifest.resources) {
    const response = await request.get(review.origin + '/photos/' + resource.path);
    expect(response.status(), resource.path).toBe(200);
    expect(response.headers()['content-type'], resource.path).toContain(
      resource.kind === 'style'
        ? 'text/css'
        : resource.kind === 'image'
          ? 'image/'
          : resource.kind === 'font'
            ? 'font/'
            : 'javascript',
    );
  }
});

/* ────────────────────────────────────────────────────────────────────────────
 * W16 S7 性价比阶段 D 写域：零远程请求、按页闭包与重复导航稳定性。
 * 只消费既有真实入口与既有夹具，不改实现、夹具或根配置。
 * ──────────────────────────────────────────────────────────────────────────── */

async function readSiteManifest(directory: string) {
  return SiteManifestV2Schema.parse(
    JSON.parse(await readFile(join(directory, 'zh-CN/site-manifest.json'), 'utf8')) as unknown,
  );
}

test('D-E2E-01 serves every production manifest page from loopback /photos with readable SSR', async ({
  page,
}) => {
  const manifest = await readSiteManifest(fixture.directory);
  expect(manifest.purpose).toBe('production');
  expect(manifest.pages.length).toBeGreaterThan(0);
  const seen = track(page);
  for (const entry of manifest.pages) {
    const requestMark = seen.requests.length;
    const responseMark = seen.responses.length;
    await page.goto(fixture.origin + '/photos/' + entry.path);
    // 零远程请求 / 按页闭包（docs/specs/performance.md §8）：本页所有请求都落在夹具 origin 的 /photos/ 内。
    const pageRequests = seen.requests.slice(requestMark);
    const pageResponses = seen.responses.slice(responseMark);
    expectLoopbackOnly(pageRequests, fixture.origin);
    for (const response of pageResponses) expect(response.status, response.url).toBe(200);
    // SSR 必须自洽：单一 main、无未解析模板占位。
    await expect(page.locator('main'), entry.path).toHaveCount(1);
    expect(await page.content(), entry.path).not.toMatch(/\{\{|\}\}/);
  }
});

test('D-E2E-02 keeps enhancement counts and instance order stable across three reloads', async ({
  page,
}) => {
  await page.goto(enhanced.origin + '/photos/zh-CN/index.html');
  const orders: string[][] = [];
  for (let round = 1; round <= 3; round++) {
    if (round > 1) await page.reload();
    await expect(page.locator('[data-enhancement=failed]'), 'round ' + String(round)).toHaveCount(
      2,
    );
    await expect(page.locator('[data-enhancement=ready]'), 'round ' + String(round)).toHaveCount(1);
    // 每个页面生命周期重新计次：加载一次、初始化三次（每个实例一次）。
    expect(
      await page.evaluate(() => ({
        loads: (globalThis as unknown as { s5Loads?: number }).s5Loads ?? 0,
        inits: (globalThis as unknown as { s5Inits?: number }).s5Inits ?? 0,
      })),
      'round ' + String(round),
    ).toEqual({ loads: 1, inits: 3 });
    const order = await page
      .locator('main > [data-block-instance]')
      .evaluateAll((elements) =>
        elements.map((element) => element.getAttribute('data-block-instance') ?? ''),
      );
    expect(order, 'round ' + String(round)).toEqual([...INSTANCES]);
    orders.push(order);
  }
  expect(orders[1], 'reload keeps instance order').toEqual(orders[0]);
  expect(orders[2], 'reload keeps instance order').toEqual(orders[0]);
});

test('D-E2E-03 loads each enhancement script exactly once per page lifecycle', async ({ page }) => {
  const manifest = await readSiteManifest(enhanced.directory);
  const scripts = manifest.resources
    .filter((resource) => resource.kind === 'script')
    .map((resource) => resource.path);
  expect(scripts).toHaveLength(3);
  const seen = track(page);
  let mark = seen.requests.length;
  for (let round = 1; round <= 3; round++) {
    if (round === 1) await page.goto(enhanced.origin + '/photos/zh-CN/index.html');
    else await page.reload();
    await expect(page.locator('[data-enhancement=ready]'), 'round ' + String(round)).toHaveCount(1);
    const perRound = seen.requests.slice(mark);
    for (const script of scripts) {
      const hits = perRound.filter((url) => url === enhanced.origin + '/photos/' + script);
      expect(hits, 'round ' + String(round) + ' ' + script).toHaveLength(1);
    }
    mark = seen.requests.length;
  }
});

test('C-BROWSER-STATES keeps neutral pages single-main, photo-free and noindex for history', async ({
  page,
  request,
}) => {
  const pages = [
    { path: 'new/', state: 'empty', noindex: false },
    { path: 'zero/', state: 'empty', noindex: false },
    { path: 'short/', state: 'invalid', noindex: false },
    { path: 'confirmed/', state: 'insufficient', noindex: false },
    { path: 'invalid/', state: 'invalid', noindex: false },
    { path: 'withdrawn/', state: 'withdrawn', noindex: true },
    { path: 'index/index.html', state: 'moved', noindex: true },
  ] as const;
  for (const item of pages) {
    await page.goto(states.origin + '/photos/zh-CN/' + item.path);
    await expect(page.locator('[data-neutral-state=' + item.state + ']'), item.path).toHaveCount(1);
    await expect(page.locator('main'), item.path).toHaveCount(1);
    await expect(page.locator('main img'), item.path).toHaveCount(0);
    await expect(page.locator('main figure'), item.path).toHaveCount(0);
    const text = await page.locator('main').innerText();
    expect(text, item.path).not.toContain('第一张照片');
    expect(text, item.path).not.toContain('Synthetic mechanism');
    const content = await page.content();
    expect(content, item.path).not.toContain('assets/originals');
    expect(content, item.path).not.toMatch(/\{\{|\}\}/);
    await expect(page.locator('meta[name=robots][content=noindex]'), item.path).toHaveCount(
      item.noindex ? 1 : 0,
    );
  }
  await page.goto(states.origin + '/photos/zh-CN/index/index.html');
  await expect(page.getByRole('link', { name: '前往新地址' })).toHaveCount(1);
  const link = await page.getByRole('link', { name: '前往新地址' }).getAttribute('href');
  expect(link).toBe('/photos/new/index.html');
  if (!link) throw new Error('moved link missing');
  expect((await request.get(states.origin + link)).status()).toBe(200);
  await page.goto(states.origin + '/photos/zh-CN/withdrawn/');
  await expect(page.locator('[data-neutral-state=withdrawn] a')).toHaveCount(0);
});
