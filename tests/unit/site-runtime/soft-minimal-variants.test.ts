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
import { parseBlockContentMarkers } from '../../../packages/templates/src/block-markers.js';
import {
  blockResourceView,
  loadBlock,
  loadStyleFamily,
  scanStyles,
  type BlockBundle,
  type FamilyManifest,
} from '../../../packages/templates/src/index.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const FAMILY_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'style-families', 'soft-minimal');

const TARGET_VARIANTS = [
  { blockId: 'sm-open-stage', variantId: 'centered-plinth', hasImages: true },
  { blockId: 'sm-open-cinema', variantId: 'wide-curtain-split', hasImages: true },
  { blockId: 'sm-wf-justified', variantId: 'editorial-rhythm-columns', hasImages: true },
  { blockId: 'sm-pure-triptych', variantId: 'horizon-row', hasImages: true },
  { blockId: 'sm-cmp-paired', variantId: 'diptych-blink', hasImages: true },
  { blockId: 'sm-detail-08', variantId: 'filmstrip-workbench', hasImages: true },
  { blockId: 'sm-book-03', variantId: 'concertina-fold', hasImages: true },
  { blockId: 'sm-sp-asymmetric-dialogue', variantId: 'framed-letterpress', hasImages: true },
  { blockId: 'sm-about-statement', variantId: 'split-dossier', hasImages: false },
  { blockId: 'sm-tl-chronicle', variantId: 'exhibition-grid', hasImages: true },
] as const;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function resolveChromiumExecutable(): string | undefined {
  for (const key of ['PW_CHROMIUM_EXECUTABLE', 'PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'] as const) {
    const candidate = process.env[key]?.trim();
    if (candidate !== undefined && candidate.length > 0 && existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function contentTypeOf(relPath: string): string {
  return CONTENT_TYPES[extname(relPath).toLowerCase()] ?? 'application/octet-stream';
}

interface ServedJob {
  readonly files: Map<string, { bytes: Uint8Array; contentType: string }>;
  readonly scriptModulePath: string | undefined;
}

describe('soft-minimal 10 个核心多变体（M1–M10）静态契约与 Playwright 浏览器验证', () => {
  let browser: Browser;
  let baseUrl = '';
  const jobs = new Map<string, ServedJob>();
  let httpServer: ReturnType<typeof createHttpServer>;
  let family: FamilyManifest;
  const bundleCache = new Map<string, BlockBundle>();

  beforeAll(async () => {
    const source = createNodeResourceSource(FAMILY_ROOT);
    const famRes = await loadStyleFamily(source);
    if (!famRes.ok) {
      throw new Error(`loadStyleFamily failed: ${JSON.stringify(famRes.diagnostics)}`);
    }
    family = famRes.value;

    for (const target of TARGET_VARIANTS) {
      const loaded = await loadBlock(source, {
        blockId: target.blockId,
        version: '1.0.0',
        variantId: target.variantId,
      });
      if (!loaded.ok) {
        throw new Error(
          `loadBlock(${target.blockId}#${target.variantId}) failed: ${JSON.stringify(loaded.diagnostics)}`,
        );
      }
      bundleCache.set(`${target.blockId}#${target.variantId}`, loaded.value);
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

  it('全部 10 个变体通过 loadBlock、4 语种完整度与 TC-01..TC-08 CSS/HTML/JS 静态护栏', async () => {
    const source = createNodeResourceSource(FAMILY_ROOT);
    for (const target of TARGET_VARIANTS) {
      const defRes = await loadBlock(source, {
        blockId: target.blockId,
        version: '1.0.0',
        variantId: 'default',
      });
      expect(defRes.ok, `loadBlock(${target.blockId}#default)`).toBe(true);

      const varRes = await loadBlock(source, {
        blockId: target.blockId,
        version: '1.0.0',
        variantId: target.variantId,
      });
      expect(varRes.ok, `loadBlock(${target.blockId}#${target.variantId})`).toBe(true);
      if (!varRes.ok) continue;

      const bundle = varRes.value;
      expect(bundle.manifest.variants.map((v) => v.id)).toEqual(['default', target.variantId]);
      const { variant, html, css, script } = bundle;
      for (const locale of ['zh-CN', 'zh-TW', 'en', 'en-US', 'ja'] as const) {
        expect(
          variant.name[locale]?.trim().length,
          `${target.blockId} name.${locale}`,
        ).toBeGreaterThan(0);
        expect(
          variant.description?.[locale]?.trim().length,
          `${target.blockId} description.${locale}`,
        ).toBeGreaterThan(0);
      }
      expect(variant.name.en).toBe(variant.name['en-US']);

      const scan = scanStyles({
        dir: '',
        manifest: {
          templateId: `${target.blockId}-${target.variantId}`,
          version: '1.0.0',
          contractVersion: 1,
          name: { 'zh-CN': target.variantId },
          slots: [],
          layouts: {},
          tokens: { allowed: [] },
          styles: [variant.files.css.path],
        },
        styles: [{ path: variant.files.css.path, text: css }],
        assets: [],
      });
      expect(scan.ok, `${target.blockId}#${target.variantId} breakpoints`).toBe(true);
      if (scan.ok) {
        expect(
          scan.value.colorLiterals,
          `${target.blockId}#${target.variantId} colorLiterals`,
        ).toEqual([]);
        expect(
          scan.value.photoFilters,
          `${target.blockId}#${target.variantId} photoFilters`,
        ).toEqual([]);
        expect(
          scan.value.importantOverrides,
          `${target.blockId}#${target.variantId} important`,
        ).toEqual([]);
        expect(scan.value.barePixels, `${target.blockId}#${target.variantId} barePixels`).toEqual(
          [],
        );
      }
      const paramAttrs = css.match(/\[data-psb-param-[A-Za-z0-9_-]+/g) ?? [];
      expect(
        paramAttrs.every((attr) => attr === attr.toLowerCase()),
        `${target.blockId}#${target.variantId} lowercase param attr selectors`,
      ).toBe(true);

      interface LocalizedFieldSpec {
        readonly title?: Readonly<Record<string, string | undefined>>;
        readonly description?: Readonly<Record<string, string | undefined>>;
      }
      const rawSchema = variant.paramsSchema as
        | {
            readonly type?: string;
            readonly properties?: Readonly<Record<string, LocalizedFieldSpec>>;
          }
        | undefined;
      const props = rawSchema?.type === 'object' ? (rawSchema.properties ?? {}) : {};
      for (const [propKey, propNode] of Object.entries(props)) {
        if (propNode.title) {
          for (const locale of ['zh-CN', 'zh-TW', 'en', 'en-US', 'ja'] as const) {
            expect(
              propNode.title[locale]?.trim().length,
              `${target.blockId}.${propKey}.title.${locale}`,
            ).toBeGreaterThan(0);
          }
          expect(propNode.title.en).toBe(propNode.title['en-US']);
        }
        if (propNode.description) {
          for (const locale of ['zh-CN', 'zh-TW', 'en', 'en-US', 'ja'] as const) {
            expect(
              propNode.description[locale]?.trim().length,
              `${target.blockId}.${propKey}.description.${locale}`,
            ).toBeGreaterThan(0);
          }
          expect(propNode.description.en).toBe(propNode.description['en-US']);
        }
      }

      expect(css).not.toMatch(/box-shadow\s*:\s*(?!none\b)/i);
      expect(css).not.toMatch(/object-fit\s*:\s*cover/i);
      expect(css).not.toMatch(/text-transform\s*:\s*uppercase/i);
      expect(css).not.toMatch(/transition\s*:\s*all\b/i);
      expect(css).not.toMatch(/100vh\b/i);
      expect(css).not.toMatch(/position\s*:\s*fixed/i);
      expect(css).toMatch(/@media\s*\(hover:\s*hover\)/i);
      expect(css).toMatch(/@media\s*\(pointer:\s*coarse\)/i);
      expect(css).toMatch(/prefers-reduced-motion:\s*reduce/i);
      expect(css).toMatch(/overflow-x:\s*clip/i);

      expect(html).not.toMatch(/<script|\bon[a-z]+\s*=|\bsrcset\s*=|\bstyle\s*=|\bid\s*=/i);
      if (html.includes('{{#items}}')) {
        const maskedHtml = html
          .replace(/\{\{#links\.[^}]+\}\}[\s\S]*?\{\{\/links\.[^}]+\}\}/g, '')
          .replace(/\{\{(?:text|paragraphs|richtext)\.[a-z0-9._-]+\}\}/g, '');
        const markers = parseBlockContentMarkers(maskedHtml);
        expect(markers, `${target.blockId}#${target.variantId} markers`).not.toBeNull();
      }

      if (script !== undefined) {
        expect(script).toMatch(/export\s+(?:async\s+)?function\s+init\b/);
        expect(script).toMatch(/data-psb-instance/);
        expect(script).not.toMatch(/setAttribute\s*\(\s*['"]style['"]/);
        expect(script).not.toMatch(/\.style\.cssText\b/);
        expect(script).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|https?:\/\//i);
        expect(script).not.toMatch(/\bTHREE\b|three\.min/i);
        expect(script).not.toMatch(/position\s*:\s*fixed/i);
      }
    }
  });

  it('sm-cmp-paired#diptych-blink 保留双图强制对比与 0/1 图安全占位护栏', () => {
    const bundle = bundleCache.get('sm-cmp-paired#diptych-blink');
    expect(bundle).toBeDefined();
    if (!bundle) return;
    const resource = blockResourceView(bundle, {
      admission: 'production-approved',
      familyDigest: family.digest,
      adapterVersion: 'native',
    });
    const baseSample = assembleBlockPreviewSample(resource, { locale: 'zh-CN', tone: 'dark' });
    const familyRef = { id: family.id, version: family.version, digest: family.digest };

    const zeroPage = {
      ...baseSample.page,
      layout: {
        ...baseSample.page.layout,
        blocks: [
          {
            source: 'design' as const,
            instanceId: 'blk_cmp_zero',
            blockId: 'sm-cmp-paired',
            blockVersion: '1.0.0',
            variantId: 'diptych-blink',
            family: familyRef,
            params: {},
            bindings: { photos: { type: 'assets' as const, assetIds: [] } },
          },
        ],
      },
    };
    const zeroSnap = createBlockSourceSnapshot({ ...baseSample.snapshot, pages: [zeroPage] });
    const zeroResolved = resolvePageBlocks(zeroPage, zeroSnap, {
      locale: 'zh-CN',
      sha256Hex,
    });
    expect(zeroResolved.blocks[0]?.state).toBe('neutral-empty');

    const firstAsset = baseSample.snapshot.assets[0]!.id;
    const onePage = {
      ...zeroPage,
      layout: {
        ...zeroPage.layout,
        blocks: [
          {
            ...zeroPage.layout.blocks[0]!,
            instanceId: 'blk_cmp_one',
            bindings: { photos: { type: 'assets' as const, assetIds: [firstAsset] } },
          },
        ],
      },
    };
    const oneSnap = createBlockSourceSnapshot({ ...baseSample.snapshot, pages: [onePage] });
    const oneResolved = resolvePageBlocks(onePage, oneSnap, {
      locale: 'zh-CN',
      sha256Hex,
    });
    expect(oneResolved.contentReady).toBe(false);
    expect(oneResolved.diagnostics[0]?.code).toBe('block.content_insufficient');
  });

  function buildRenderedJob(blockId: string, variantId: string, tone: PreviewTone): ServedJob {
    const bundle = bundleCache.get(`${blockId}#${variantId}`);
    if (!bundle) throw new Error(`Missing cached bundle: ${blockId}#${variantId}`);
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
    expect(resolved.contentReady, `${blockId}#${variantId} (${tone}) resolvePageBlocks`).toBe(true);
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
    expect(rendered.ok, `${blockId}#${variantId} (${tone}) renderBlockPage`).toBe(true);
    if (!rendered.ok) throw new Error('renderBlockPage failed');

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

  async function verifyLayoutAndInstanceStamping(
    page: Page,
    label: string,
    expectsImages: boolean,
  ): Promise<void> {
    await page.waitForFunction(() => {
      const el = document.querySelector('section[data-block-instance]');
      return el?.getAttribute('data-enhancement') === 'ready';
    });

    const metrics = await page.evaluate(async () => {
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

      const scrollWidth = document.documentElement.scrollWidth;
      const clientWidth = document.documentElement.clientWidth;
      const brokenImgs = imgs
        .filter((img) => !img.complete || img.naturalWidth <= 0)
        .map((img) => img.getAttribute('src') ?? '(no-src)');

      const rootEl = document.querySelector('[data-psb-root]');
      const inst = rootEl?.getAttribute('data-psb-root') ?? '';
      const dialogsWithoutInst = [...document.querySelectorAll('dialog')].filter(
        (dlg) => dlg.getAttribute('data-psb-instance') !== inst,
      ).length;
      const buttonsWithoutInst = [
        ...document.querySelectorAll('section[data-block-instance] button'),
      ]
        .filter((btn) => btn.getAttribute('data-psb-instance') !== inst)
        .map((btn) => btn.className || btn.textContent || 'btn');

      return {
        scrollWidth,
        clientWidth,
        imgCount: imgs.length,
        brokenImgs,
        dialogsWithoutInst,
        buttonsWithoutInst,
      };
    });

    expect(
      metrics.scrollWidth,
      `${label}: horizontal overflow (${metrics.scrollWidth} > ${metrics.clientWidth})`,
    ).toBeLessThanOrEqual(metrics.clientWidth + 1);
    expect(metrics.brokenImgs, `${label}: broken images`).toEqual([]);
    expect(metrics.dialogsWithoutInst, `${label}: dialogs missing data-psb-instance`).toBe(0);
    expect(metrics.buttonsWithoutInst, `${label}: buttons missing data-psb-instance`).toEqual([]);
    if (expectsImages) {
      expect(metrics.imgCount, `${label}: expects >=1 image`).toBeGreaterThan(0);
    }
  }

  async function exerciseVariantSpecificBehavior(
    page: Page,
    blockId: string,
    variantId: string,
    scriptModulePath: string | undefined,
  ): Promise<void> {
    if (variantId === 'centered-plinth') {
      const pills = page.locator('.sm-op1b-pill');
      expect(await pills.count()).toBeGreaterThan(1);
      await pills.nth(1).click();
      expect(await pills.nth(1).getAttribute('aria-pressed')).toBe('true');
      await page.locator('.sm-op1b-inspect-btn').click();
      expect(await page.locator('.sm-op1b-dialog[open]').isVisible()).toBe(true);
      await page.keyboard.press('Escape');
    } else if (variantId === 'wide-curtain-split') {
      const chapters = page.locator('.sm-op3b-chapter');
      expect(await chapters.count()).toBeGreaterThan(1);
      await chapters.nth(1).click();
      expect(await chapters.nth(1).getAttribute('aria-selected')).toBe('true');
      await page.locator('.sm-op3b-inspect-btn').click();
      expect(await page.locator('.sm-op3b-dialog[open]').isVisible()).toBe(true);
      await page.keyboard.press('Escape');
    } else if (variantId === 'editorial-rhythm-columns') {
      await page.locator('.sm-wf1b-track button').first().click();
      expect(await page.locator('.sm-wf-rhythm-cols').getAttribute('data-psb-param-columns')).toBe(
        '2',
      );
      await page.locator('.sm-wf1b-item').first().click();
      expect(await page.locator('dialog.sm-wf1b-dlg[open]').isVisible()).toBe(true);
      await page.keyboard.press('Escape');
    } else if (variantId === 'horizon-row') {
      await page.locator('.sm-pptb-bar button').first().click();
      expect(
        await page.locator('.sm-pure-horizon-row').getAttribute('data-psb-param-proportion'),
      ).toBe('even');
      await page.locator('.sm-pptb-item').first().click();
      expect(await page.locator('dialog.sm-pptb-dlg[open]').isVisible()).toBe(true);
      await page.keyboard.press('Escape');
    } else if (variantId === 'diptych-blink') {
      const btns = page.locator('.sm-cmp1b-bar button');
      await btns.nth(1).click(); // A/B Blink
      const cls = await page.locator('.sm-cmp-diptych-blink').getAttribute('class');
      expect(cls?.split(/\s+/)).toContain('is-blink-mode');
      await btns.nth(3).click(); // Frame B
      const figCls = await page.locator('.sm-cmp1b-fig').nth(1).getAttribute('class');
      expect(figCls?.split(/\s+/)).toContain('is-active');
      await btns.nth(4).click(); // Lightbox
      expect(await page.locator('dialog.sm-cmp1b-dlg[open]').isVisible()).toBe(true);
      await page.keyboard.press('Escape');
    } else if (variantId === 'filmstrip-workbench') {
      const tabs = page.locator('.sm-dt08b-thumb-btn');
      if ((await tabs.count()) > 1) {
        await tabs.nth(1).click();
        expect(await tabs.nth(1).getAttribute('aria-selected')).toBe('true');
      }
      await page.locator('.sm-dt08b-bar button').last().click(); // Inspect Plate
      expect(await page.locator('dialog.sm-dt08b-dlg[open]').isVisible()).toBe(true);
      await page.keyboard.press('Escape');
    } else if (variantId === 'concertina-fold') {
      const foldBtn = page.locator('.sm-bk03b-bar button').nth(2);
      await foldBtn.click();
      expect(
        await page.locator('.sm-book-concertina').getAttribute('data-psb-param-foldstyle'),
      ).toBe('flat');
      await page.locator('.sm-bk03b-leaf').first().click();
      expect(await page.locator('dialog.sm-bk03b-dlg[open]').isVisible()).toBe(true);
      await page.keyboard.press('Escape');
    } else if (variantId === 'framed-letterpress') {
      await page.locator('.sm-sp2b-trigger').first().click();
      expect(await page.locator('dialog.sm-sp2b-dlg[open]').isVisible()).toBe(true);
      await page.keyboard.press('Escape');
    } else if (variantId === 'split-dossier') {
      expect(await page.locator('.sm-ab2b-prose').isVisible()).toBe(true);
      const notes = page.locator('.sm-ab2b-notes');
      if ((await notes.count()) > 0) {
        expect(await notes.isVisible()).toBe(true);
        const btns = page.locator('.sm-ab2b-bar button');
        await btns.first().click();
        expect(
          await page
            .locator('.sm-about-split-dossier')
            .getAttribute('data-psb-param-notesposition'),
        ).toBe('beside');
        await btns.nth(1).click();
        expect(await notes.isHidden()).toBe(true);
        await btns.nth(1).click();
        expect(await notes.isVisible()).toBe(true);
      }
    } else if (variantId === 'exhibition-grid') {
      const btns = page.locator('.sm-tl1b-grp button');
      const count = await btns.count();
      await btns.nth(count - 2).click(); // 3-Column toggle
      expect(
        await page.locator('.sm-tl-exhibition-grid').getAttribute('data-psb-param-columns'),
      ).toBe('3');
      await btns.nth(count - 1).click(); // Lightbox
      expect(await page.locator('dialog.sm-tl1b-dlg[open]').isVisible()).toBe(true);
      await page.keyboard.press('Escape');
    }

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
      expect(cleanupOk, `${blockId}#${variantId}: init() + cleanup() contract`).toBe(true);
    }
  }

  it('全部 10 个 soft-minimal 变体在桌面(1440x900)和手机(390x844)双底色下零报错、零溢出、印章完整且交互正常', async () => {
    const workItems = TARGET_VARIANTS.flatMap((t) =>
      (['dark', 'light'] as const).map((tone) => ({ ...t, tone })),
    );

    let cursor = 0;
    const poolSize = 4;
    await Promise.all(
      Array.from({ length: poolSize }, async () => {
        const {
          context: deskCtx,
          page: deskPage,
          ...deskLogs
        } = await createIsolatedContext({ width: 1440, height: 900 });
        const {
          context: mobCtx,
          page: mobPage,
          ...mobLogs
        } = await createIsolatedContext({ width: 390, height: 844 });
        try {
          while (cursor < workItems.length) {
            const item = workItems[cursor++];
            if (!item) break;
            const jobId = `var-${item.blockId}-${item.variantId}-${item.tone}`;
            const job = buildRenderedJob(item.blockId, item.variantId, item.tone);
            jobs.set(jobId, job);
            try {
              await deskPage.goto(`${baseUrl}/job/${jobId}/index.html`, {
                waitUntil: 'domcontentloaded',
                timeout: 15_000,
              });
              await verifyLayoutAndInstanceStamping(
                deskPage,
                `${item.blockId}#${item.variantId} (${item.tone} 1440)`,
                item.hasImages,
              );
              if (item.tone === 'dark') {
                await exerciseVariantSpecificBehavior(
                  deskPage,
                  item.blockId,
                  item.variantId,
                  job.scriptModulePath,
                );
              }

              await mobPage.goto(`${baseUrl}/job/${jobId}/index.html`, {
                waitUntil: 'domcontentloaded',
                timeout: 15_000,
              });
              await verifyLayoutAndInstanceStamping(
                mobPage,
                `${item.blockId}#${item.variantId} (${item.tone} 390)`,
                item.hasImages,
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
});
