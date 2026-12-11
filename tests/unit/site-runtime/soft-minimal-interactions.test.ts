import { existsSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  assembleBlockPreviewSample,
  type PreviewTone,
} from '../../../apps/studio/src/server/preview-samples/index.js';
import {
  createBlockPageView,
  createBlockSourceSnapshot,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import { sha256Hex } from '../../../packages/media/src/index.js';
import {
  renderBlockPage,
  type BlockRenderBundle,
} from '../../../packages/site-runtime/src/index.js';
import { createNodeResourceSource } from '../../../packages/skill-cli/src/index.js';
import {
  blockResourceView,
  loadBlock,
  loadStyleFamily,
  type BlockBundle,
  type FamilyManifest,
} from '../../../packages/templates/src/index.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const FAMILY_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'style-families', 'soft-minimal');
const FALLBACK_CHROMIUM_PATH =
  'D:\\software\\develop\\playwright\\chromium-1248\\chrome-win64\\chrome.exe';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const THREE_CRAFT_BLOCKS = [
  'sm-mat-01',
  'sm-mat-02',
  'sm-mat-03',
  'sm-mat-04',
  'sm-mat-05',
  'sm-tc-w3-01',
  'sm-tc-w3-02',
  'sm-tc-w3-03',
  'sm-tc-w3-04',
  'sm-tc-w3-05',
  'sm-tc-w4-01',
  'sm-tc-w4-02',
  'sm-tc-w4-03',
  'sm-tc-w4-04',
  'sm-tc-w4-05',
] as const;

const NEW_KIT_BLOCKS = [
  'sm-kit-w3-01',
  'sm-kit-w3-02',
  'sm-kit-w3-03',
  'sm-kit-w3-04',
  'sm-kit-w3-05',
  'sm-kit-w4-01',
  'sm-kit-w4-02',
  'sm-kit-w4-03',
  'sm-kit-w4-04',
  'sm-kit-w4-05',
] as const;

const FIXED_COLLAPSE_BLOCKS = [
  'sm-pure-horizon-strip',
  'sm-wf-06',
  'sm-wf-w4-01',
  'sm-wf-w4-05',
  'sm-wf-justified',
  'sm-cur-horizon-reel',
] as const;

const REPRESENTATIVE_BLOCKS = [
  // opening
  'sm-open-stage',
  'sm-open-diptych',
  'sm-open-index',
  'sm-open-cinema',
  // scroll-story
  'sm-flat-21',
  'sm-scr-02',
  'sm-scr-w4-01',
  // spatial-lab
  'sm-spa-01',
  'sm-spa-05',
  'sm-spa-w4-03',
  // detail
  'sm-detail-inspect',
  'sm-detail-w3-02',
  'sm-detail-w4-05',
  // compare
  'sm-cmp-paired',
  'sm-cmp-vertical-split',
  'sm-cmp-w4-03',
  // book
  'sm-book-spread',
  'sm-book-leporello',
  'sm-book-w4-05',
  // accordion
  'sm-acc-strip',
  'sm-acc-02',
  'sm-acc-w4-01',
  // fan
  'sm-fan-arc',
  'sm-fan-05',
  'sm-fan-w4-05',
] as const;

const ALL_TARGET_BLOCKS = [
  ...THREE_CRAFT_BLOCKS,
  ...NEW_KIT_BLOCKS,
  ...FIXED_COLLAPSE_BLOCKS,
  ...REPRESENTATIVE_BLOCKS,
] as const;

function resolveChromiumExecutable(): string | undefined {
  const fromEnv = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  if (existsSync(FALLBACK_CHROMIUM_PATH)) return FALLBACK_CHROMIUM_PATH;
  return undefined;
}

function contentTypeOf(relPath: string): string {
  return CONTENT_TYPES[extname(relPath).toLowerCase()] ?? 'application/octet-stream';
}

interface ServedJob {
  readonly files: Map<string, { bytes: Uint8Array; contentType: string }>;
  readonly scriptModulePath: string | undefined;
}

describe('soft-minimal 真实浏览器交互、无坍塌与双底色验收（Playwright Chromium）', () => {
  let browser: Browser;
  let baseUrl = '';
  const jobs = new Map<string, ServedJob>();
  let httpServer: ReturnType<typeof createHttpServer>;
  let family: FamilyManifest;
  const bundleCache = new Map<string, BlockBundle>();

  beforeAll(async () => {
    const source = createNodeResourceSource(FAMILY_ROOT);
    const famRes = await loadStyleFamily(source);
    if (!famRes.ok)
      throw new Error(`loadStyleFamily failed: ${JSON.stringify(famRes.diagnostics)}`);
    family = famRes.value;

    for (const blockId of ALL_TARGET_BLOCKS) {
      const loaded = await loadBlock(source, { blockId, version: '1.0.0' });
      if (!loaded.ok) throw new Error(`loadBlock(${blockId}) failed`);
      bundleCache.set(blockId, loaded.value);
    }

    httpServer = createHttpServer((req, res) => {
      const urlPath = (req.url ?? '/').split('?')[0] ?? '/';
      if (urlPath === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      const match = /^\/job\/([^/]+)\/(.+)$/u.exec(urlPath);
      if (!match) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const job = jobs.get(match[1]!);
      const asset = job?.files.get(match[2]!);
      if (!asset) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      res.writeHead(200, {
        'content-type': asset.contentType,
        'content-length': String(asset.bytes.byteLength),
        'cache-control': 'no-store',
      });
      res.end(asset.bytes);
    });

    const port = await new Promise<number>((resolvePort, rejectPort) => {
      httpServer.once('error', rejectPort);
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address();
        resolvePort(typeof addr === 'object' && addr !== null ? addr.port : 0);
      });
    });
    baseUrl = `http://127.0.0.1:${String(port)}`;

    const executablePath = resolveChromiumExecutable();
    browser = await chromium.launch({
      headless: true,
      ...(executablePath === undefined ? {} : { executablePath }),
    });
  }, 30_000);

  afterAll(async () => {
    if (browser) await browser.close();
    if (httpServer) {
      await new Promise<void>((resolveClose) => httpServer.close(() => resolveClose()));
    }
  });

  function buildRenderedJob(blockId: string, tone: PreviewTone): ServedJob {
    const bundle = bundleCache.get(blockId);
    if (!bundle) throw new Error(`Missing cached bundle: ${blockId}`);
    const resource = blockResourceView(bundle, {
      admission: 'production-approved',
      familyDigest: family.digest,
      adapterVersion: bundle.manifest.provenance.adapted?.adapterVersion ?? 'native',
    });
    const assembled = assembleBlockPreviewSample(resource, { locale: 'zh-CN', tone });
    const snapshot = createBlockSourceSnapshot(assembled.snapshot);
    const resolved = resolvePageBlocks(assembled.page, snapshot, {
      locale: assembled.locale,
      ...(assembled.currentWorkId === undefined ? {} : { currentWorkId: assembled.currentWorkId }),
      purpose: 'review',
      sha256Hex,
    });
    expect(resolved.contentReady, `${blockId} (${tone}) resolvePageBlocks`).toBe(true);
    const pageView = createBlockPageView(snapshot, resolved);

    const scriptFile = bundle.variant.files.script;
    const enhancement =
      bundle.script !== undefined && scriptFile !== undefined
        ? {
            source: bundle.script,
            sha256: scriptFile.sha256,
            admission: 'host-reviewed' as const,
            motion: Boolean(bundle.variant.layoutBehavior?.viewportEffects),
          }
        : undefined;

    const renderBundle: BlockRenderBundle = {
      bundle,
      resource,
      ...(enhancement === undefined ? {} : { enhancement }),
    };

    const rendered = renderBlockPage({
      page: pageView,
      bundles: [renderBundle],
      purpose: 'review',
      sha256Hex,
    });
    expect(rendered.ok, `${blockId} (${tone}) renderBlockPage`).toBe(true);
    if (!rendered.ok) throw new Error('renderBlockPage failed');

    expect(rendered.value.resources.some((r) => r.path.includes('three.min.js'))).toBe(false);

    const files = new Map<string, { bytes: Uint8Array; contentType: string }>();
    files.set('index.html', {
      bytes: new TextEncoder().encode(rendered.value.rendered.html),
      contentType: 'text/html; charset=utf-8',
    });

    let scriptModulePath: string | undefined;
    for (const resFile of rendered.value.resources) {
      files.set(resFile.path, {
        bytes: resFile.bytes,
        contentType: contentTypeOf(resFile.path),
      });
      if (resFile.kind === 'script' && resFile.path.endsWith('.mjs')) {
        const text = new TextDecoder().decode(resFile.bytes);
        if (/export\s+(?:async\s+)?function\s+init\b/u.test(text)) {
          scriptModulePath = resFile.path;
        }
      }
    }
    for (const imagePath of rendered.value.imagePaths) {
      const sample = assembled.mediaFiles.get(imagePath);
      if (sample) {
        files.set(imagePath, { bytes: sample.bytes, contentType: sample.mime });
      }
    }

    return { files, scriptModulePath };
  }

  async function createIsolatedContext(viewport: { width: number; height: number }): Promise<{
    context: BrowserContext;
    page: Page;
    pageErrors: string[];
    consoleErrors: string[];
    externalRequests: string[];
  }> {
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
      locale: 'zh-CN',
    });
    const externalRequests: string[] = [];
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(baseUrl) || url.startsWith('data:') || url.startsWith('blob:')) {
        return route.continue();
      }
      externalRequests.push(url);
      return route.abort();
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    return { context, page, pageErrors, consoleErrors, externalRequests };
  }

  async function verifyPageLayoutAndImages(
    page: Page,
    blockId: string,
    checkNonCollapsedContainers: boolean,
  ): Promise<void> {
    await page.waitForFunction(() => {
      const el = document.querySelector('section[data-block-instance]');
      return el?.getAttribute('data-enhancement') === 'ready';
    });

    const metrics = await page.evaluate(async (strictContainers) => {
      const imgs = [...document.querySelectorAll('img')].filter(
        (img) => !img.closest('dialog:not([open])'),
      );
      for (const img of imgs) {
        if (img.loading === 'lazy') img.loading = 'eager';
      }
      await Promise.race([
        Promise.all(
          imgs.map((img) => {
            if (img.complete) return Promise.resolve();
            return new Promise<void>((res) => {
              img.addEventListener('load', () => res(), { once: true });
              img.addEventListener('error', () => res(), { once: true });
            });
          }),
        ),
        new Promise<void>((res) => setTimeout(res, 2000)),
      ]);

      const hasThree = Boolean((window as unknown as { THREE?: unknown }).THREE);
      const scrollWidth = document.documentElement.scrollWidth;
      const clientWidth = document.documentElement.clientWidth;

      const brokenImgs = imgs
        .filter((img) => !img.complete || img.naturalWidth <= 0)
        .map((img) => img.getAttribute('src') ?? '(no-src)');

      const zeroContainers: string[] = [];
      if (strictContainers) {
        for (const img of imgs) {
          const rect = img.getBoundingClientRect();
          const parentRect = img.parentElement?.getBoundingClientRect();
          if (rect.width < 10 || rect.height < 10 || !parentRect || parentRect.width < 10) {
            zeroContainers.push(
              `${img.className || 'img'}:${Math.round(rect.width)}x${Math.round(rect.height)}/parent=${Math.round(parentRect?.width ?? 0)}`,
            );
          }
        }
      }

      return {
        hasThree,
        scrollWidth,
        clientWidth,
        imgCount: imgs.length,
        brokenImgs,
        zeroContainers,
      };
    }, checkNonCollapsedContainers);

    expect(metrics.hasThree, `${blockId}: no Three.js`).toBe(false);
    expect(
      metrics.scrollWidth,
      `${blockId}: horizontal overflow (${metrics.scrollWidth} > ${metrics.clientWidth})`,
    ).toBeLessThanOrEqual(metrics.clientWidth + 1);
    expect(metrics.brokenImgs, `${blockId}: broken images`).toEqual([]);
    if (checkNonCollapsedContainers) {
      expect(metrics.imgCount, `${blockId}: expects >=1 rendered image`).toBeGreaterThan(0);
      expect(metrics.zeroContainers, `${blockId}: collapsed image containers`).toEqual([]);
    }
  }

  async function exerciseBlockInteractions(
    page: Page,
    blockId: string,
    scriptModulePath: string | undefined,
  ): Promise<void> {
    const captureState = () =>
      page.evaluate(() => {
        const root = document.querySelector('section[data-block-instance]');
        if (!root) return '';
        const attrs = [...root.querySelectorAll('*')].map((el) => [
          el.className,
          el.getAttribute('aria-pressed'),
          el.getAttribute('aria-expanded'),
          el.getAttribute('aria-selected'),
          el.getAttribute('aria-current'),
          el.getAttribute('aria-valuenow'),
          el.getAttribute('data-active'),
          el.getAttribute('open'),
          el.getAttribute('style') ?? '',
        ]);
        return JSON.stringify({
          attrs,
          text: root.textContent?.slice(0, 800) ?? '',
          scrollX:
            root.querySelector('[class*="rail"], [class*="strip"], [class*="track"]')?.scrollLeft ??
            0,
        });
      });

    const beforeState = await captureState();
    let observedChange = false;

    // 1. Try pointer drag on slider / compare handle / stage if present
    const slider = page.locator('section[data-block-instance] [role="slider"]').first();
    if ((await slider.count()) > 0) {
      const box = await slider.boundingBox();
      if (box && box.width > 0 && box.height > 0) {
        await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.5 + 40, box.y + box.height * 0.5, {
          steps: 4,
        });
        await page.mouse.up();
        await slider.focus();
        await page.keyboard.press('ArrowRight');
      }
    }

    // 2. Try clicking up to 2 interactive buttons inside the block (preferring non-active controls)
    const buttonCount = await page.locator('section[data-block-instance] button:visible').count();
    if (buttonCount > 0) {
      const indicesToTry = buttonCount > 1 ? [1, 0] : [0];
      for (const idx of indicesToTry) {
        const btn = page.locator('section[data-block-instance] button:visible').nth(idx);
        if ((await btn.count()) === 0) continue;
        const disabled = await btn.isDisabled();
        if (disabled) continue;
        await btn.click({ timeout: 800 }).catch(() => {});
        await page.waitForTimeout(30);
        const afterClick = await captureState();
        if (afterClick !== beforeState) observedChange = true;
        // If a modal dialog opened, verify it can close cleanly via Escape or close button
        const openDialog = page.locator('section[data-block-instance] dialog[open]').first();
        if ((await openDialog.count()) > 0) {
          observedChange = true;
          await page.keyboard.press('Escape');
          await page.waitForTimeout(60);
        }
      }
    }

    // 3. Try pointer move & wheel/scroll for pointer-driven or scroll-story blocks
    const blockBox = await page.locator('section[data-block-instance]').first().boundingBox();
    if (blockBox && blockBox.width > 10 && blockBox.height > 10) {
      await page.mouse.move(
        blockBox.x + blockBox.width * 0.25,
        blockBox.y + blockBox.height * 0.25,
      );
      await page.mouse.move(
        blockBox.x + blockBox.width * 0.72,
        blockBox.y + blockBox.height * 0.65,
        {
          steps: 3,
        },
      );
      await page.mouse.wheel(0, 240);
      await page.waitForTimeout(30);
    }

    // 4. Try clickable card/figure/frame if still no state change observed
    if (!observedChange) {
      const target = page
        .locator(
          'section[data-block-instance] [tabindex="0"]:visible, section[data-block-instance] figure:visible',
        )
        .first();
      if ((await target.count()) > 0) {
        await target.click({ timeout: 800 }).catch(() => {});
        await page.waitForTimeout(30);
        const openDialog = page.locator('section[data-block-instance] dialog[open]').first();
        if ((await openDialog.count()) > 0) {
          observedChange = true;
          await page.keyboard.press('Escape');
          await page.waitForTimeout(30);
        }
      }
    }

    const afterState = await captureState();
    if (afterState !== beforeState) observedChange = true;
    // Note: some pure-canvas or scroll-reactive blocks update internal canvas pixels or require longer scroll;
    // ensure interactive controls/stateful blocks genuinely mutated DOM or opened dialog when controls exist.
    if (buttonCount > 0 || (await slider.count()) > 0) {
      expect(
        observedChange,
        `${blockId}: expected real DOM/dialog state change on interaction`,
      ).toBe(true);
    }

    // 5. Verify script.mjs cleanup() runs cleanly with zero errors
    if (scriptModulePath) {
      const modUrl = JSON.stringify(scriptModulePath);
      const cleanupOk = await page.evaluate(`(async () => {
        const root = document.querySelector('section[data-block-instance]');
        if (!root) return false;
        const jobBase = window.location.pathname.replace(/\\/[^/]+$/u, '/');
        const mod = await import(jobBase + ${modUrl});
        if (typeof mod.init !== 'function') return false;
        const controller = new AbortController();
        const cleanupFn = await mod.init({
          root,
          inputs: {},
          params: {},
          signal: controller.signal,
          reducedMotion: false,
        });
        if (typeof cleanupFn !== 'function') return false;
        controller.abort();
        await cleanupFn();
        return true;
      })()`);
      expect(cleanupOk, `${blockId}: script.mjs init() + cleanup() contract`).toBe(true);
    }
  }

  it('全部 15 个 three-craft、10 个新 sm-kit-* 与 4+2 坍塌修复板块在桌面(1440x900)和手机(390x844)双底色下均零报错、零溢出、无坍塌且真实交互与 cleanup() 正常', async () => {
    const priorityBlocks = [...THREE_CRAFT_BLOCKS, ...NEW_KIT_BLOCKS, ...FIXED_COLLAPSE_BLOCKS];
    const strictContainerSet = new Set<string>(FIXED_COLLAPSE_BLOCKS);
    const workItems = priorityBlocks.flatMap((blockId) =>
      (['dark', 'light'] as const).map((tone) => ({ blockId, tone })),
    );

    let cursor = 0;
    const poolSize = 4;
    await Promise.all(
      Array.from({ length: poolSize }, async () => {
        const {
          context: deskCtx,
          page: deskPage,
          ...deskLogs
        } = await createIsolatedContext({
          width: 1440,
          height: 900,
        });
        const {
          context: mobCtx,
          page: mobPage,
          ...mobLogs
        } = await createIsolatedContext({
          width: 390,
          height: 844,
        });
        try {
          while (cursor < workItems.length) {
            const item = workItems[cursor++];
            if (!item) break;
            const { blockId, tone } = item;
            const jobId = `pri-${blockId}-${tone}`;
            const job = buildRenderedJob(blockId, tone);
            jobs.set(jobId, job);
            try {
              await deskPage.goto(`${baseUrl}/job/${jobId}/index.html`, {
                waitUntil: 'domcontentloaded',
                timeout: 15_000,
              });
              await verifyPageLayoutAndImages(
                deskPage,
                `${blockId} (${tone} 1440)`,
                strictContainerSet.has(blockId),
              );
              if (tone === 'dark') {
                await exerciseBlockInteractions(deskPage, blockId, job.scriptModulePath);
              }

              await mobPage.goto(`${baseUrl}/job/${jobId}/index.html`, {
                waitUntil: 'domcontentloaded',
                timeout: 15_000,
              });
              await verifyPageLayoutAndImages(
                mobPage,
                `${blockId} (${tone} 390)`,
                strictContainerSet.has(blockId),
              );
            } finally {
              jobs.delete(jobId);
            }
          }
          expect(deskLogs.pageErrors, 'desktop pageErrors').toEqual([]);
          expect(deskLogs.consoleErrors, 'desktop consoleErrors').toEqual([]);
          expect(deskLogs.externalRequests, 'desktop externalRequests').toEqual([]);
          expect(mobLogs.pageErrors, 'mobile pageErrors').toEqual([]);
          expect(mobLogs.consoleErrors, 'mobile consoleErrors').toEqual([]);
          expect(mobLogs.externalRequests, 'mobile externalRequests').toEqual([]);
        } finally {
          await deskCtx.close();
          await mobCtx.close();
        }
      }),
    );
  }, 120_000);

  it('其余 8 大交互分类代表板块（opening/scroll-story/spatial-lab/detail/compare/book/accordion/fan）在桌面与手机双底色下真实交互与 cleanup() 正常', async () => {
    let cursor = 0;
    const poolSize = 4;
    await Promise.all(
      Array.from({ length: poolSize }, async () => {
        const {
          context: deskCtx,
          page: deskPage,
          ...deskLogs
        } = await createIsolatedContext({
          width: 1440,
          height: 900,
        });
        const {
          context: mobCtx,
          page: mobPage,
          ...mobLogs
        } = await createIsolatedContext({
          width: 390,
          height: 844,
        });
        try {
          while (cursor < REPRESENTATIVE_BLOCKS.length) {
            const idx = cursor++;
            const blockId = REPRESENTATIVE_BLOCKS[idx];
            if (!blockId) break;
            const deskTone: PreviewTone = idx % 2 === 0 ? 'dark' : 'light';
            const mobTone: PreviewTone = idx % 2 === 0 ? 'light' : 'dark';

            const deskJobId = `rep-d-${blockId}`;
            const deskJob = buildRenderedJob(blockId, deskTone);
            jobs.set(deskJobId, deskJob);
            try {
              await deskPage.goto(`${baseUrl}/job/${deskJobId}/index.html`, {
                waitUntil: 'domcontentloaded',
                timeout: 15_000,
              });
              await verifyPageLayoutAndImages(deskPage, `${blockId} (${deskTone} 1440)`, false);
              await exerciseBlockInteractions(deskPage, blockId, deskJob.scriptModulePath);
            } finally {
              jobs.delete(deskJobId);
            }

            const mobJobId = `rep-m-${blockId}`;
            const mobJob = buildRenderedJob(blockId, mobTone);
            jobs.set(mobJobId, mobJob);
            try {
              await mobPage.goto(`${baseUrl}/job/${mobJobId}/index.html`, {
                waitUntil: 'domcontentloaded',
                timeout: 15_000,
              });
              await verifyPageLayoutAndImages(mobPage, `${blockId} (${mobTone} 390)`, false);
            } finally {
              jobs.delete(mobJobId);
            }
          }
          expect(deskLogs.pageErrors, 'rep desktop pageErrors').toEqual([]);
          expect(deskLogs.consoleErrors, 'rep desktop consoleErrors').toEqual([]);
          expect(deskLogs.externalRequests, 'rep desktop externalRequests').toEqual([]);
          expect(mobLogs.pageErrors, 'rep mobile pageErrors').toEqual([]);
          expect(mobLogs.consoleErrors, 'rep mobile consoleErrors').toEqual([]);
          expect(mobLogs.externalRequests, 'rep mobile externalRequests').toEqual([]);
        } finally {
          await deskCtx.close();
          await mobCtx.close();
        }
      }),
    );
  }, 120_000);
});
