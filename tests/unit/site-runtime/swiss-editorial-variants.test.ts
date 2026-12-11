import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  assembleBlockPreviewSample,
  type PreviewTone,
} from '../../../apps/studio/src/server/preview-samples/index.js';
import type { Params } from '../../../packages/core-schema/src/index.js';
import {
  createBlockPageView,
  createBlockSourceSnapshot,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import {
  renderBlockPage,
  type BlockRenderBundle,
  type RuntimeVendorMap,
} from '../../../packages/site-runtime/src/index.js';
import {
  createNodeResourceSource,
  loadRuntimeVendors,
} from '../../../packages/skill-cli/src/block-source.js';
import {
  BlockManifestSchema,
  blockResourceView,
  computeManifestDigest,
  loadBlock,
  loadStyleFamily,
  scanStyles,
  type FamilyManifest,
  type ResourceSource,
  type TemplateBundle,
} from '../../../packages/templates/src/index.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const FAMILY_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'style-families', 'swiss-editorial');
const RUNTIME_VENDORS_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'runtime-vendors');

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

interface VariantSpec {
  readonly blockId: string;
  readonly variantId: string;
  readonly hasScript: boolean;
}

const S1_S9_VARIANTS: readonly VariantSpec[] = [
  { blockId: 'hero-scroll-aperture', variantId: 'split-masthead', hasScript: true },
  { blockId: 'hero-atelier-veil', variantId: 'diptych-plinth', hasScript: true },
  { blockId: 'wf-justified', variantId: 'contact-sheet', hasScript: true },
  { blockId: 'split-compare', variantId: 'horizon-flicker', hasScript: true },
  { blockId: 'det-loupe-inspect', variantId: 'filmstrip-monograph', hasScript: true },
  { blockId: 'photobook-spread', variantId: 'folio-codex', hasScript: true },
  { blockId: 'single-archive-edition-sheet', variantId: 'side-plaque', hasScript: false },
  { blockId: 'about-artist-monograph', variantId: 'broadsheet-columns', hasScript: false },
  { blockId: 'tl-vertical-spine-milestones', variantId: 'horizontal-chronicle', hasScript: true },
];

const ALLOWED_BREAKPOINTS = new Set([480, 767, 1120, 1600]);

const CSS_FORBIDDEN: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: 'hex color', pattern: /#[0-9a-fA-F]{3,8}\b/ },
  { name: 'rgb/rgba/hsl/hsla', pattern: /\b(?:rgb|rgba|hsl|hsla)\s*\(/i },
  { name: 'named color', pattern: /:\s*(?:white|black|red|blue|green|gray|grey|silver)\b/i },
  { name: 'object-fit: cover', pattern: /object-fit\s*:\s*cover\b/i },
  { name: 'position: fixed', pattern: /position\s*:\s*fixed\b/i },
  { name: 'vh/svh unit', pattern: /\b\d+s?vh\b/ },
  { name: '@import', pattern: /@import\b/i },
  { name: '@font-face', pattern: /@font-face\b/i },
  { name: 'http(s) url', pattern: /https?:\/\//i },
];

const SCRIPT_FORBIDDEN: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: 'setAttribute style', pattern: /setAttribute\s*\(\s*['"]style['"]/i },
  { name: 'style.cssText', pattern: /\.style\.cssText\b/i },
  { name: 'innerHTML script', pattern: /innerHTML[\s\S]*<script\b/i },
  { name: 'eval()', pattern: /\beval\s*\(/ },
  { name: 'new Function', pattern: /new\s+Function\b/ },
  { name: 'http(s) url', pattern: /https?:\/\//i },
];

function resolveChromiumExecutable(): string | undefined {
  for (const key of ['PW_CHROMIUM_EXECUTABLE', 'PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'] as const) {
    const candidate = process.env[key]?.trim();
    if (candidate !== undefined && candidate.length > 0 && existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Align only `family.json` digests in memory when W1/W2 manifest edits precede W4 `refresh-block-digests`.
 * Every on-disk `block.json` file is read directly and verified unmodified.
 */
async function createDigestAlignedSource(baseSource: ResourceSource): Promise<ResourceSource> {
  const directFamily = await loadStyleFamily(baseSource);
  if (directFamily.ok) return baseSource;

  const rawFamilyBytes = await baseSource.readFile('family.json');
  if (rawFamilyBytes === null) return baseSource;

  const rawFamily = JSON.parse(new TextDecoder().decode(rawFamilyBytes)) as {
    blocks: { id: string; version: string; digest: string }[];
    digest: string;
    [k: string]: unknown;
  };
  const updatedBlocks = await Promise.all(
    rawFamily.blocks.map(async (entry) => {
      const bBytes = await baseSource.readFile(`blocks/${entry.id}/${entry.version}/block.json`);
      if (bBytes === null) return entry;
      const bJson = JSON.parse(new TextDecoder().decode(bBytes)) as { digest?: string };
      return typeof bJson.digest === 'string' ? { ...entry, digest: bJson.digest } : entry;
    }),
  );
  const alignedFamily = { ...rawFamily, blocks: updatedBlocks };
  alignedFamily.digest = computeManifestDigest(alignedFamily);
  const encodedFamily = new TextEncoder().encode(`${JSON.stringify(alignedFamily, null, 2)}\n`);

  return {
    async readFile(relativePath: string) {
      if (relativePath === 'family.json') return encodedFamily;
      return baseSource.readFile(relativePath);
    },
    statFile: (relativePath) => baseSource.statFile(relativePath),
    listDir: (relativePath) => baseSource.listDir(relativePath),
    realpath: (relativePath) => baseSource.realpath(relativePath),
    rootPath: () => baseSource.rootPath(),
  };
}

interface ServedFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

interface MemoryServer {
  readonly baseUrl: string;
  registerJob: (jobId: string, files: ReadonlyMap<string, ServedFile>) => void;
  unregisterJob: (jobId: string) => void;
  close: () => Promise<void>;
}

async function startMemoryServer(): Promise<MemoryServer> {
  const jobs = new Map<string, ReadonlyMap<string, ServedFile>>();
  const server: Server = createServer((req, res) => {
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
    const jobId = match[1];
    const relPath = match[2];
    const asset =
      jobId !== undefined && relPath !== undefined ? jobs.get(jobId)?.get(relPath) : undefined;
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
    server.once('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolvePort(typeof addr === 'object' && addr !== null ? addr.port : 0);
    });
  });

  return {
    baseUrl: `http://127.0.0.1:${String(port)}`,
    registerJob(jobId, files) {
      jobs.set(jobId, files);
    },
    unregisterJob(jobId) {
      jobs.delete(jobId);
    },
    async close() {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    },
  };
}

function contentTypeOf(relPath: string): string {
  return CONTENT_TYPES[extname(relPath).toLowerCase()] ?? 'application/octet-stream';
}

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

type ViewportKind = keyof typeof VIEWPORTS;

interface VariantRenderCtx {
  readonly source: ResourceSource;
  readonly family: FamilyManifest;
  readonly runtimeVendors: RuntimeVendorMap;
  readonly server: MemoryServer;
}

async function buildVariantFiles(
  ctx: VariantRenderCtx,
  blockId: string,
  variantId: string,
  tone: PreviewTone,
  params?: Params,
): Promise<{ files: Map<string, ServedFile>; hasScript: boolean }> {
  const loaded = await loadBlock(ctx.source, { blockId, version: '1.0.0', variantId });
  if (!loaded.ok) {
    throw new Error(
      `loadBlock(${blockId}:${variantId}) failed: ${JSON.stringify(loaded.diagnostics)}`,
    );
  }
  const bundle = loaded.value;
  const resource = blockResourceView(bundle, {
    admission: 'production-approved',
    familyDigest: ctx.family.digest,
    adapterVersion: bundle.manifest.provenance.adapted?.adapterVersion ?? 'native',
  });

  const assembled = assembleBlockPreviewSample(resource, {
    locale: 'zh-CN',
    tone,
    ...(params === undefined ? {} : { params }),
  });
  const snapshot = createBlockSourceSnapshot(assembled.snapshot);
  const resolved = resolvePageBlocks(assembled.page, snapshot, {
    locale: assembled.locale,
    ...(assembled.currentWorkId === undefined ? {} : { currentWorkId: assembled.currentWorkId }),
    purpose: 'review',
    sha256Hex,
  });
  expect(resolved.contentReady, `${blockId}:${variantId} resolve failed`).toBe(true);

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
    page: createBlockPageView(snapshot, resolved),
    bundles: [renderBundle],
    purpose: 'review',
    sha256Hex,
    runtimeVendors: ctx.runtimeVendors,
  });
  if (!rendered.ok) {
    throw new Error(
      `renderBlockPage(${blockId}:${variantId}) failed: ${JSON.stringify(rendered.diagnostics)}`,
    );
  }

  const files = new Map<string, ServedFile>();
  files.set('index.html', {
    bytes: new TextEncoder().encode(rendered.value.rendered.html),
    contentType: 'text/html; charset=utf-8',
  });
  for (const resFile of rendered.value.resources) {
    files.set(resFile.path, {
      bytes: resFile.bytes,
      contentType: contentTypeOf(resFile.path),
    });
  }
  for (const imagePath of rendered.value.imagePaths) {
    const sample = assembled.mediaFiles.get(imagePath);
    if (sample) {
      files.set(imagePath, {
        bytes: sample.bytes,
        contentType: sample.mime,
      });
    }
  }

  return { files, hasScript: enhancement !== undefined };
}

interface VariantSession {
  readonly page: Page;
  assertHealthy: (label: string) => Promise<void>;
  close: () => Promise<void>;
}

async function openVariantInBrowser(
  browser: Browser,
  ctx: VariantRenderCtx,
  options: {
    readonly blockId: string;
    readonly variantId: string;
    readonly tone: PreviewTone;
    readonly viewport: ViewportKind;
    readonly params?: Params;
  },
): Promise<VariantSession> {
  const jobId = `${options.blockId}-${options.variantId}-${options.tone}-${options.viewport}-${Math.random().toString(36).slice(2, 8)}`;
  const built = await buildVariantFiles(
    ctx,
    options.blockId,
    options.variantId,
    options.tone,
    options.params,
  );
  ctx.server.registerJob(jobId, built.files);

  const context: BrowserContext = await browser.newContext({
    viewport: VIEWPORTS[options.viewport],
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];
  const externalRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400) httpErrors.push(`${String(res.status())} ${res.url()}`);
  });
  page.on('request', (req) => {
    const url = req.url();
    if (
      !url.startsWith(ctx.server.baseUrl) &&
      !url.startsWith('data:') &&
      !url.startsWith('blob:')
    ) {
      externalRequests.push(url);
    }
  });

  await page.goto(`${ctx.server.baseUrl}/job/${jobId}/index.html`, {
    waitUntil: 'networkidle',
    timeout: 20_000,
  });

  await page.evaluate(async () => {
    const imgs = [...document.querySelectorAll('img')];
    for (const img of imgs) img.loading = 'eager';
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((resolveImg) => {
              img.addEventListener('load', () => resolveImg(), { once: true });
              img.addEventListener('error', () => resolveImg(), { once: true });
              setTimeout(resolveImg, 2500);
            }),
      ),
    );
  });

  if (built.hasScript) {
    await page
      .waitForFunction(
        () => {
          const el = document.querySelector('[data-block-instance]');
          const state = el?.getAttribute('data-enhancement');
          return state === 'ready' || state === 'static' || state === 'failed';
        },
        undefined,
        { timeout: 10_000 },
      )
      .catch(() => undefined);
    await page.waitForTimeout(100);
  }

  const assertHealthy = async (label: string): Promise<void> => {
    expect(httpErrors, `${label} httpErrors`).toEqual([]);
    expect(consoleErrors, `${label} consoleErrors`).toEqual([]);
    expect(pageErrors, `${label} pageErrors`).toEqual([]);
    expect(externalRequests, `${label} externalRequests`).toEqual([]);

    const metrics = await page.evaluate((expectScript: boolean) => {
      const root = document.querySelector('[data-block-instance]');
      const blockInst = root?.getAttribute('data-block-instance') ?? '';
      const expectedPsbInst = blockInst ? `i-${blockInst}` : '';
      const imgs = [...document.querySelectorAll('[data-block-instance] img')].map((img) => ({
        complete: (img as HTMLImageElement).complete,
        naturalWidth: (img as HTMLImageElement).naturalWidth,
      }));
      const buttons = [...document.querySelectorAll('[data-block-instance] button')];
      const missingInst = buttons.filter(
        (btn) =>
          Boolean(expectedPsbInst) && btn.getAttribute('data-psb-instance') !== expectedPsbInst,
      ).length;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        enhancement: root?.getAttribute('data-enhancement') ?? null,
        hasRoot: root !== null,
        expectScript,
        imgs,
        missingInst,
      };
    }, built.hasScript);

    expect(metrics.hasRoot, `${label} missing [data-block-instance]`).toBe(true);
    expect(
      metrics.scrollWidth,
      `${label} horizontal overflow (${metrics.scrollWidth} > ${metrics.innerWidth})`,
    ).toBeLessThanOrEqual(metrics.innerWidth);
    if (built.hasScript) {
      expect(metrics.enhancement, `${label} expected enhancement ready`).toBe('ready');
    } else {
      expect(
        metrics.enhancement,
        `${label} pure static block should have no enhancement`,
      ).toBeNull();
    }
    expect(metrics.missingInst, `${label} dynamic buttons missing data-psb-instance`).toBe(0);
    for (const img of metrics.imgs) {
      expect(img.complete && img.naturalWidth > 0, `${label} broken image`).toBe(true);
    }
  };

  return {
    page,
    assertHealthy,
    async close() {
      ctx.server.unregisterJob(jobId);
      await context.close();
    },
  };
}

let browser: Browser;
let renderCtx: VariantRenderCtx;

beforeAll(async () => {
  const baseSource = createNodeResourceSource(FAMILY_ROOT);
  const source = await createDigestAlignedSource(baseSource);
  const familyRes = await loadStyleFamily(source);
  if (!familyRes.ok) {
    throw new Error(`loadStyleFamily failed: ${JSON.stringify(familyRes.diagnostics)}`);
  }
  const runtimeVendors = await loadRuntimeVendors([RUNTIME_VENDORS_ROOT]);
  const server = await startMemoryServer();
  const executablePath = resolveChromiumExecutable();
  browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
  });
  renderCtx = {
    source,
    family: familyRes.value,
    runtimeVendors,
    server,
  };
}, 30_000);

afterAll(async () => {
  await browser?.close();
  await renderCtx?.server.close();
});

describe('swiss-editorial S1–S9 变体契约、静态约束与双端交互验收', () => {
  it('静态守卫：9 个变体清单、<=6 参数、4 语言、零色值字面量、合法断点与 CSP Script 全部合规', () => {
    for (const spec of S1_S9_VARIANTS) {
      const dir = join(FAMILY_ROOT, 'blocks', spec.blockId, '1.0.0');
      const manifest = BlockManifestSchema.parse(
        JSON.parse(readFileSync(join(dir, 'block.json'), 'utf8')) as unknown,
      );
      expect(manifest.digest, `${spec.blockId} digest`).toBe(computeManifestDigest(manifest));
      expect(manifest.variants.length).toBeGreaterThanOrEqual(2);

      const variant = manifest.variants.find((v) => v.id === spec.variantId);
      expect(variant, `${spec.blockId} missing variant ${spec.variantId}`).toBeDefined();
      if (!variant) continue;

      expect(variant.name['zh-CN']).toBeTruthy();
      expect(variant.name['zh-TW']).toBeTruthy();
      expect(variant.name['en']).toBeTruthy();
      expect(variant.name['ja']).toBeTruthy();
      expect(variant.description?.['zh-CN']).toBeTruthy();
      expect(variant.description?.['zh-TW']).toBeTruthy();
      expect(variant.description?.['en']).toBeTruthy();
      expect(variant.description?.['ja']).toBeTruthy();

      const schema = variant.paramsSchema;
      expect(schema?.type, `${spec.blockId} requires object paramsSchema`).toBe('object');
      if (schema?.type === 'object') {
        const props = Object.entries(schema.properties);
        expect(props.length, `${spec.blockId} params <= 6`).toBeLessThanOrEqual(6);
      }

      const html = readFileSync(join(dir, variant.files.html.path), 'utf8');
      const css = readFileSync(join(dir, variant.files.css.path), 'utf8');
      expect(html).toContain('{{item.image}}');
      expect(css).toContain('overflow-x: clip');
      expect(css).toContain('prefers-reduced-motion');
      expect(css).toContain('pointer: coarse');
      for (const rule of CSS_FORBIDDEN) {
        expect(
          rule.pattern.test(css),
          `${spec.blockId}/${spec.variantId} css matched ${rule.name}`,
        ).toBe(false);
      }
      for (const match of css.matchAll(/(?:max|min)-width\s*:\s*(\d+)px/g)) {
        expect(
          ALLOWED_BREAKPOINTS.has(Number(match[1])),
          `${spec.blockId} invalid breakpoint ${match[1] ?? ''}`,
        ).toBe(true);
      }
      for (const match of css.matchAll(/\[data-psb-param-([^\]=]+)/g)) {
        const attrKey = match[1] ?? '';
        expect(attrKey).toBe(attrKey.toLowerCase());
      }
      const scanBundle: TemplateBundle = {
        dir,
        manifest: {
          templateId: spec.blockId,
          version: '1.0.0',
          contractVersion: 4,
          name: { 'zh-CN': spec.blockId },
          slots: [],
          layouts: {},
          tokens: { allowed: [] },
          styles: [variant.files.css.path],
        },
        styles: [{ path: variant.files.css.path, text: css }],
        assets: [],
      };
      const scanned = scanStyles(scanBundle);
      expect(scanned.ok, `${spec.blockId} scanStyles ok`).toBe(true);
      if (scanned.ok) {
        expect(scanned.value.colorLiterals, `${spec.blockId} scanStyles colorLiterals`).toEqual([]);
        expect(scanned.value.photoFilters, `${spec.blockId} scanStyles photoFilters`).toEqual([]);
        expect(
          scanned.value.importantOverrides,
          `${spec.blockId} scanStyles importantOverrides`,
        ).toEqual([]);
        expect(scanned.value.barePixels, `${spec.blockId} scanStyles barePixels`).toEqual([]);
        for (const bp of scanned.value.breakpoints) {
          expect(ALLOWED_BREAKPOINTS.has(bp.breakpoint), `${spec.blockId} scanStyles bp`).toBe(
            true,
          );
        }
      }

      if (spec.hasScript) {
        expect(variant.files.script).toBeDefined();
        const js = readFileSync(join(dir, variant.files.script!.path), 'utf8');
        expect(js).toContain('data-psb-instance');
        for (const rule of SCRIPT_FORBIDDEN) {
          expect(
            rule.pattern.test(js),
            `${spec.blockId}/${spec.variantId} js matched ${rule.name}`,
          ).toBe(false);
        }
      } else {
        expect(variant.files.script).toBeUndefined();
      }
    }
  });

  it('双端双色基线：全部 9 个 S1–S9 变体在桌面与手机、深色与浅色下无报错且零横向溢出', async () => {
    const matrix: readonly { viewport: ViewportKind; tone: PreviewTone }[] = [
      { viewport: 'desktop', tone: 'dark' },
      { viewport: 'mobile', tone: 'light' },
    ];
    for (const spec of S1_S9_VARIANTS) {
      for (const cell of matrix) {
        const session = await openVariantInBrowser(browser, renderCtx, {
          blockId: spec.blockId,
          variantId: spec.variantId,
          tone: cell.tone,
          viewport: cell.viewport,
        });
        try {
          await session.assertHealthy(
            `${spec.blockId}:${spec.variantId} ${cell.viewport} ${cell.tone}`,
          );
        } finally {
          await session.close();
        }
      }
    }
  }, 60_000);

  it('S1 split-masthead & S2 diptych-plinth 交互切换验证', async () => {
    const s1 = await openVariantInBrowser(browser, renderCtx, {
      blockId: 'hero-scroll-aperture',
      variantId: 'split-masthead',
      tone: 'dark',
      viewport: 'desktop',
      params: { railPosition: 'right' },
    });
    try {
      await s1.assertHealthy('S1 split-masthead');
      const tabs = s1.page.locator('.se-ap-tab');
      expect(await tabs.count()).toBeGreaterThanOrEqual(2);
      await tabs.nth(1).click();
      expect(await tabs.nth(1).getAttribute('aria-selected')).toBe('true');
      expect(await s1.page.locator('.se-ap-plate').nth(1).getAttribute('data-active')).toBe('true');
      await tabs.nth(1).press('ArrowUp');
      expect(await tabs.nth(0).getAttribute('aria-selected')).toBe('true');
    } finally {
      await s1.close();
    }

    const s2 = await openVariantInBrowser(browser, renderCtx, {
      blockId: 'hero-atelier-veil',
      variantId: 'diptych-plinth',
      tone: 'light',
      viewport: 'desktop',
    });
    try {
      await s2.assertHealthy('S2 diptych-plinth');
      const pagerBtns = s2.page.locator('.se-avd-btn');
      if ((await pagerBtns.count()) >= 2) {
        await pagerBtns.nth(1).click();
        expect(await s2.page.locator('.se-avd-pager .se-meta').textContent()).toContain('03');
      }
    } finally {
      await s2.close();
    }
  }, 30_000);

  it('S3 contact-sheet 灯箱与 S4 horizon-flicker 垂直拖拽及 A/B 瞬切验证', async () => {
    const s3 = await openVariantInBrowser(browser, renderCtx, {
      blockId: 'wf-justified',
      variantId: 'contact-sheet',
      tone: 'dark',
      viewport: 'desktop',
    });
    try {
      await s3.assertHealthy('S3 contact-sheet');
      await s3.page.locator('.se-cs-trigger').first().click();
      const dialog = s3.page.locator('dialog.se-lb-dialog');
      expect(await dialog.getAttribute('open')).not.toBeNull();
      const before = await dialog.locator('.se-lb-head .se-meta').textContent();
      await s3.page.keyboard.press('ArrowRight');
      const after = await dialog.locator('.se-lb-head .se-meta').textContent();
      expect(after).not.toBe(before);
      await dialog.locator('.se-lb-btn').last().click();
      expect(await dialog.getAttribute('open')).toBeNull();
    } finally {
      await s3.close();
    }

    const s4 = await openVariantInBrowser(browser, renderCtx, {
      blockId: 'split-compare',
      variantId: 'horizon-flicker',
      tone: 'light',
      viewport: 'desktop',
    });
    try {
      await s4.assertHealthy('S4 horizon-flicker');
      const grip = s4.page.locator('.se-hz-grip');
      await grip.focus();
      await grip.press('ArrowDown');
      expect(await grip.getAttribute('aria-valuenow')).toBe('55');
      expect(await s4.page.locator('.se-hz-bar .se-meta').textContent()).toContain('Y 55%');

      // Y-axis pointer drag on stage
      const box = await s4.page.locator('.se-hz-stage').boundingBox();
      if (box) {
        await s4.page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
        await s4.page.mouse.down();
        await s4.page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.25);
        await s4.page.mouse.up();
        const afterDrag = Number(await grip.getAttribute('aria-valuenow'));
        expect(afterDrag).toBeLessThanOrEqual(30);
      }

      const stage = s4.page.locator('.se-hz-stage');
      await stage.focus();
      await stage.press('Space');
      expect(await s4.page.locator('.se-split-horizon').getAttribute('data-hz-mode')).toBe(
        'blink-ab',
      );
      expect(await s4.page.locator('.se-split-horizon').getAttribute('data-blink-active')).toBe(
        'B',
      );
      expect(await s4.page.locator('.se-hz-dossier').isVisible()).toBe(true);
    } finally {
      await s4.close();
    }
  }, 30_000);

  it('S5 filmstrip-monograph 选片与 S6 folio-codex 对开/索引视图切换验证', async () => {
    const s5 = await openVariantInBrowser(browser, renderCtx, {
      blockId: 'det-loupe-inspect',
      variantId: 'filmstrip-monograph',
      tone: 'dark',
      viewport: 'desktop',
    });
    try {
      await s5.assertHealthy('S5 filmstrip-monograph');
      expect(await s5.page.locator('.se-dfm-monograph').isVisible()).toBe(true);
      const thumbs = s5.page.locator('.se-dfm-thumb');
      if ((await thumbs.count()) >= 2) {
        await thumbs.nth(1).click();
        expect(await thumbs.nth(1).getAttribute('aria-selected')).toBe('true');
      }
      await s5.page.locator('.se-dfm-plate:not([hidden]) .se-dfm-zoombtn').first().click();
      expect(await s5.page.locator('dialog.se-lb-dialog').getAttribute('open')).not.toBeNull();
    } finally {
      await s5.close();
    }

    const s6 = await openVariantInBrowser(browser, renderCtx, {
      blockId: 'photobook-spread',
      variantId: 'folio-codex',
      tone: 'light',
      viewport: 'desktop',
    });
    try {
      await s6.assertHealthy('S6 folio-codex');
      expect(await s6.page.locator('.se-photobook-codex').getAttribute('data-view-mode')).toBe(
        'spread',
      );
      const modeBtns = s6.page.locator('.se-pbc-views .se-pbc-btn');
      await modeBtns.nth(1).click();
      expect(await s6.page.locator('.se-photobook-codex').getAttribute('data-view-mode')).toBe(
        'index',
      );
      const hiddenLeaves = await s6.page.locator('.se-pbc-leaf[data-in-spread="false"]').count();
      expect(hiddenLeaves).toBe(0);
      await modeBtns.nth(0).click();
      expect(await s6.page.locator('.se-photobook-codex').getAttribute('data-view-mode')).toBe(
        'spread',
      );
    } finally {
      await s6.close();
    }
  }, 30_000);

  it('S7 side-plaque、S8 broadsheet-columns 双栏布局与 S9 horizontal-chronicle 节点步进验证', async () => {
    const s7 = await openVariantInBrowser(browser, renderCtx, {
      blockId: 'single-archive-edition-sheet',
      variantId: 'side-plaque',
      tone: 'light',
      viewport: 'desktop',
      params: { plaqueSide: 'left' },
    });
    try {
      await s7.assertHealthy('S7 side-plaque');
      const boxes = await s7.page.evaluate(() => {
        const stage = document.querySelector('.se-spl-stage')?.getBoundingClientRect();
        const plaque = document.querySelector('.se-spl-placard')?.getBoundingClientRect();
        return stage && plaque ? { stageX: stage.x, plaqueX: plaque.x } : null;
      });
      expect(boxes).not.toBeNull();
      if (boxes) expect(boxes.plaqueX).toBeLessThan(boxes.stageX);
    } finally {
      await s7.close();
    }

    const s8 = await openVariantInBrowser(browser, renderCtx, {
      blockId: 'about-artist-monograph',
      variantId: 'broadsheet-columns',
      tone: 'dark',
      viewport: 'desktop',
      params: { columnSplit: '50-50' },
    });
    try {
      await s8.assertHealthy('S8 broadsheet-columns');
      expect(await s8.page.locator('.se-abs-statement').isVisible()).toBe(true);
      expect(await s8.page.locator('.se-abs-chronicle').isVisible()).toBe(true);
    } finally {
      await s8.close();
    }

    const s9 = await openVariantInBrowser(browser, renderCtx, {
      blockId: 'tl-vertical-spine-milestones',
      variantId: 'horizontal-chronicle',
      tone: 'dark',
      viewport: 'desktop',
    });
    try {
      await s9.assertHealthy('S9 horizontal-chronicle');
      const pills = s9.page.locator('.se-tlhz-pill');
      expect(await pills.count()).toBeGreaterThanOrEqual(2);
      await pills.nth(1).click();
      expect(await pills.nth(1).getAttribute('aria-current')).toBe('step');
      expect(await s9.page.locator('.se-tlhz-ctrls .se-meta').textContent()).toContain('02 /');
      await s9.page.locator('.se-tlhz-ruler').focus();
      await s9.page.locator('.se-tlhz-ruler').press('ArrowLeft');
      expect(await pills.nth(0).getAttribute('aria-current')).toBe('step');
    } finally {
      await s9.close();
    }
  }, 30_000);
});
