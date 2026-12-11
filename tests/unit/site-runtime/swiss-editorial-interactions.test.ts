import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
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
  blockResourceView,
  loadBlock,
  loadStyleFamily,
  type FamilyManifest,
} from '../../../packages/templates/src/index.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const FAMILY_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'style-families', 'swiss-editorial');
const RUNTIME_VENDORS_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'runtime-vendors');
const FALLBACK_CHROMIUM_PATH =
  'D:\\software\\develop\\playwright\\chromium-1248\\chrome-win64\\chrome.exe';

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

function resolveChromiumExecutable(): string | undefined {
  const fromEnv = process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH']?.trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  if (existsSync(FALLBACK_CHROMIUM_PATH)) return FALLBACK_CHROMIUM_PATH;
  return undefined;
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
    const asset = jobs.get(match[1]!)?.get(match[2]!);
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

interface BlockRenderCtx {
  readonly family: FamilyManifest;
  readonly runtimeVendors: RuntimeVendorMap;
  readonly server: MemoryServer;
}

async function buildBlockFiles(
  ctx: BlockRenderCtx,
  blockId: string,
  tone: PreviewTone,
): Promise<{ files: Map<string, ServedFile>; hasScript: boolean; isThree: boolean }> {
  const source = createNodeResourceSource(FAMILY_ROOT);
  const loaded = await loadBlock(source, { blockId, version: '1.0.0', variantId: 'default' });
  if (!loaded.ok) {
    throw new Error(`loadBlock(${blockId}) failed: ${JSON.stringify(loaded.diagnostics)}`);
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
  });
  const snapshot = createBlockSourceSnapshot(assembled.snapshot);
  const resolved = resolvePageBlocks(assembled.page, snapshot, {
    locale: assembled.locale,
    ...(assembled.currentWorkId === undefined ? {} : { currentWorkId: assembled.currentWorkId }),
    purpose: 'review',
    sha256Hex,
  });
  expect(resolved.contentReady, `${blockId} resolve failed`).toBe(true);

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
    throw new Error(`renderBlockPage(${blockId}) failed: ${JSON.stringify(rendered.diagnostics)}`);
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

  return {
    files,
    hasScript: enhancement !== undefined,
    isThree: Boolean(bundle.variant.runtimeAssets?.includes('three')),
  };
}

interface OpenedBlockSession {
  readonly page: Page;
  readonly consoleErrors: string[];
  readonly pageErrors: string[];
  readonly httpErrors: string[];
  readonly externalRequests: string[];
  readonly dialogs: string[];
  assertHealthy: (label: string, expectScriptReady?: boolean) => Promise<void>;
  close: () => Promise<void>;
}

async function openBlockInBrowser(
  browser: Browser,
  ctx: BlockRenderCtx,
  options: {
    readonly blockId: string;
    readonly tone: PreviewTone;
    readonly viewport: ViewportKind;
    readonly reducedMotion?: 'reduce' | 'no-preference';
    readonly disableWebgl?: boolean;
    readonly grantClipboard?: boolean;
  },
): Promise<OpenedBlockSession> {
  const jobId = `${options.blockId}-${options.tone}-${options.viewport}-${Math.random().toString(36).slice(2, 8)}`;
  const built = await buildBlockFiles(ctx, options.blockId, options.tone);
  ctx.server.registerJob(jobId, built.files);

  const context: BrowserContext = await browser.newContext({
    viewport: VIEWPORTS[options.viewport],
    reducedMotion: options.reducedMotion ?? 'no-preference',
    ...(options.grantClipboard ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}),
  });

  if (options.disableWebgl) {
    await context.addInitScript(() => {
      const origDescriptor = Object.getOwnPropertyDescriptor(
        HTMLCanvasElement.prototype,
        'getContext',
      );
      const origGetContext = origDescriptor?.value as
        ((this: HTMLCanvasElement, contextId: string, ...args: unknown[]) => unknown) | undefined;
      HTMLCanvasElement.prototype.getContext = function patchedGetContext(
        this: HTMLCanvasElement,
        contextId: string,
        ...args: unknown[]
      ) {
        if (contextId === 'webgl' || contextId === 'webgl2' || contextId === 'experimental-webgl') {
          return null;
        }
        return origGetContext ? origGetContext.call(this, contextId, ...args) : null;
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
  }

  const page = await context.newPage();
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];
  const externalRequests: string[] = [];
  const dialogs: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      httpErrors.push(`${String(res.status())} ${res.url()}`);
    }
  });
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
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
    for (const img of imgs) {
      img.loading = 'eager';
    }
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
    await page.waitForTimeout(150);
  }

  const assertHealthy = async (label: string, expectScriptReady = true): Promise<void> => {
    expect(httpErrors, `${label} httpErrors`).toEqual([]);
    expect(consoleErrors, `${label} console.error`).toEqual([]);
    expect(pageErrors, `${label} pageerror`).toEqual([]);
    expect(externalRequests, `${label} external requests`).toEqual([]);
    expect(dialogs, `${label} unexpected alert/dialog`).toEqual([]);

    const metrics = await page.evaluate(() => {
      const root = document.querySelector('[data-block-instance]');
      const imgs = [...document.querySelectorAll('[data-block-instance] img')].map((img) => ({
        complete: (img as HTMLImageElement).complete,
        naturalWidth: (img as HTMLImageElement).naturalWidth,
      }));
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        enhancement: root?.getAttribute('data-enhancement') ?? null,
        hasRoot: root !== null,
        imgs,
      };
    });

    expect(metrics.hasRoot, `${label} missing [data-block-instance]`).toBe(true);
    expect(
      metrics.scrollWidth,
      `${label} horizontal overflow (${metrics.scrollWidth} > ${metrics.innerWidth})`,
    ).toBeLessThanOrEqual(metrics.innerWidth);
    expect(metrics.enhancement, `${label} enhancement must not fail`).not.toBe('failed');
    if (built.hasScript && expectScriptReady && options.reducedMotion !== 'reduce') {
      expect(metrics.enhancement, `${label} expected enhancement ready`).toBe('ready');
    }
    for (const img of metrics.imgs) {
      expect(img.complete && img.naturalWidth > 0, `${label} broken <img>`).toBe(true);
    }
  };

  return {
    page,
    consoleErrors,
    pageErrors,
    httpErrors,
    externalRequests,
    dialogs,
    assertHealthy,
    async close() {
      ctx.server.unregisterJob(jobId);
      await context.close();
    },
  };
}

async function snapshotSectionState(page: Page): Promise<string> {
  return page.evaluate(() => {
    const root = document.querySelector('[data-block-instance]');
    if (!root) return '';
    const parts: string[] = [];
    const walk = (el: Element): void => {
      const attrs = [...el.attributes]
        .filter(
          (a) =>
            a.name === 'class' ||
            a.name === 'open' ||
            a.name === 'hidden' ||
            a.name === 'style' ||
            a.name.startsWith('aria-') ||
            a.name.startsWith('data-'),
        )
        .map((a) => `${a.name}=${a.value}`)
        .sort()
        .join('|');
      const cs = getComputedStyle(el);
      parts.push(
        `${el.tagName}[${attrs}]{t=${cs.transform};o=${cs.opacity};cp=${cs.clipPath};d=${cs.display}}`,
      );
      for (const child of el.children) walk(child);
    };
    walk(root);
    return parts.join('\n');
  });
}

let browser: Browser;
let renderCtx: BlockRenderCtx;

beforeAll(async () => {
  const source = createNodeResourceSource(FAMILY_ROOT);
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
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
  });
  renderCtx = {
    family: familyRes.value,
    runtimeVendors,
    server,
  };
}, 30_000);

afterAll(async () => {
  await browser?.close();
  await renderCtx?.server.close();
});

const MATRIX: readonly { viewport: ViewportKind; tone: PreviewTone }[] = [
  { viewport: 'desktop', tone: 'dark' },
  { viewport: 'desktop', tone: 'light' },
  { viewport: 'mobile', tone: 'dark' },
  { viewport: 'mobile', tone: 'light' },
];

describe('swiss-editorial 14类代表板块浏览器交互与双端双色验收', () => {
  it('three-craft: WebGL 正常渲染与 WebGL-disabled / reducedMotion 诚实降级', async () => {
    for (const blockId of ['three-darkroom-bath', 'three-fluted-glass', 'three-toss-deck']) {
      for (const cell of MATRIX) {
        const session = await openBlockInBrowser(browser, renderCtx, {
          blockId,
          tone: cell.tone,
          viewport: cell.viewport,
        });
        try {
          await session.assertHealthy(`${blockId} ${cell.viewport} ${cell.tone}`);
          const threeCheck = await session.page.evaluate(() => {
            const hasThree = Boolean((window as unknown as { THREE?: unknown }).THREE);
            const canvas = document.querySelector('[data-block-instance] canvas');
            const rect = canvas?.getBoundingClientRect();
            return {
              hasThree,
              hasCanvas: canvas !== null,
              canvasW: rect?.width ?? 0,
              canvasH: rect?.height ?? 0,
            };
          });
          expect(threeCheck.hasThree, `${blockId} should load THREE`).toBe(true);
          expect(threeCheck.hasCanvas, `${blockId} should mount canvas`).toBe(true);
          expect(threeCheck.canvasW).toBeGreaterThan(0);
          expect(threeCheck.canvasH).toBeGreaterThan(0);
        } finally {
          await session.close();
        }
      }
    }

    // reducedMotion 降级：保留静态照片，不报错、不阻塞
    const reducedSession = await openBlockInBrowser(browser, renderCtx, {
      blockId: 'three-darkroom-bath',
      tone: 'dark',
      viewport: 'desktop',
      reducedMotion: 'reduce',
    });
    try {
      await reducedSession.assertHealthy('three-darkroom-bath reducedMotion', false);
      const state = await reducedSession.page.evaluate(() => ({
        enh: document.querySelector('[data-block-instance]')?.getAttribute('data-enhancement'),
        visibleImgs: [...document.querySelectorAll('[data-block-instance] img')].filter((img) => {
          const r = img.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }).length,
      }));
      expect(state.enh).toBe('static');
      expect(state.visibleImgs).toBeGreaterThan(0);
    } finally {
      await reducedSession.close();
    }

    // WebGL 禁用降级：无错误、不进 failed、原图保持可见
    const noWebglSession = await openBlockInBrowser(browser, renderCtx, {
      blockId: 'three-fluted-glass',
      tone: 'light',
      viewport: 'mobile',
      disableWebgl: true,
    });
    try {
      await noWebglSession.assertHealthy('three-fluted-glass webgl-disabled', false);
      const visibleImgs = await noWebglSession.page.evaluate(
        () =>
          [...document.querySelectorAll('[data-block-instance] img')].filter((img) => {
            const r = img.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          }).length,
      );
      expect(visibleImgs).toBeGreaterThan(0);
    } finally {
      await noWebglSession.close();
    }
  }, 90_000);

  it('compare: 指针拖拽、步进按钮与键盘触发 aria-valuenow 与视觉裁切更新', async () => {
    for (const blockId of ['split-compare', 'compare-diagonal-wipe']) {
      for (const cell of MATRIX) {
        const session = await openBlockInBrowser(browser, renderCtx, {
          blockId,
          tone: cell.tone,
          viewport: cell.viewport,
        });
        try {
          await session.assertHealthy(`${blockId} ${cell.viewport} ${cell.tone}`);
          const slider = session.page.locator('[data-block-instance] [role="slider"]').first();
          await slider.waitFor({ state: 'attached', timeout: 5000 });
          const initialVal = Number(await slider.getAttribute('aria-valuenow'));
          expect(Number.isFinite(initialVal)).toBe(true);

          const beforeSnap = await snapshotSectionState(session.page);
          const box = await slider.boundingBox();
          expect(box).not.toBeNull();
          if (box) {
            const startX = box.x + box.width * 0.5;
            const startY = box.y + box.height * 0.5;
            await session.page.mouse.move(startX, startY);
            await session.page.mouse.down();
            await session.page.mouse.move(box.x + box.width * 0.82, startY, { steps: 6 });
            await session.page.mouse.up();
          }
          await session.page.waitForTimeout(80);
          const afterDragVal = Number(await slider.getAttribute('aria-valuenow'));
          expect(afterDragVal).not.toBe(initialVal);
          const afterDragSnap = await snapshotSectionState(session.page);
          expect(afterDragSnap).not.toBe(beforeSnap);

          // 步进按钮或方向键再调节
          const stepBtn = session.page
            .locator('[data-block-instance] button')
            .filter({ hasText: /-|←|左|前|30|25|step/i })
            .first();
          if ((await stepBtn.count()) > 0) {
            await stepBtn.click();
          } else {
            await slider.focus();
            await session.page.keyboard.press('ArrowLeft');
          }
          await session.page.waitForTimeout(80);
          const afterStepVal = Number(await slider.getAttribute('aria-valuenow'));
          expect(afterStepVal).not.toBe(afterDragVal);
        } finally {
          await session.close();
        }
      }
    }
  }, 90_000);

  it('book: 翻页按钮与聚焦键盘箭头驱动跨页翻转状态', async () => {
    for (const blockId of ['photobook-spread', 'book-leporello']) {
      for (const cell of MATRIX) {
        const session = await openBlockInBrowser(browser, renderCtx, {
          blockId,
          tone: cell.tone,
          viewport: cell.viewport,
        });
        try {
          await session.assertHealthy(`${blockId} ${cell.viewport} ${cell.tone}`);
          const beforeSnap = await snapshotSectionState(session.page);
          const nextBtn = session.page
            .locator('[data-block-instance] button')
            .filter({ hasNotText: /prev|上一|←|</i })
            .last();
          expect(await nextBtn.count()).toBeGreaterThan(0);
          await nextBtn.click();
          await session.page.waitForTimeout(100);
          const afterClickSnap = await snapshotSectionState(session.page);
          expect(afterClickSnap).not.toBe(beforeSnap);

          // 聚焦块内按 ArrowLeft 翻回或切换
          await nextBtn.focus();
          await session.page.keyboard.press('ArrowLeft');
          await session.page.waitForTimeout(100);
          const afterKeySnap = await snapshotSectionState(session.page);
          expect(afterKeySnap).not.toBe(afterClickSnap);
        } finally {
          await session.close();
        }
      }
    }
  }, 90_000);

  it('accordion: 点击与键盘 Enter 驱动展开面板状态切换', async () => {
    for (const blockId of ['accordion-panels', 'bento-accordion']) {
      for (const cell of MATRIX) {
        const session = await openBlockInBrowser(browser, renderCtx, {
          blockId,
          tone: cell.tone,
          viewport: cell.viewport,
        });
        try {
          await session.assertHealthy(`${blockId} ${cell.viewport} ${cell.tone}`);
          const triggers = session.page.locator(
            '[data-block-instance] [aria-expanded], [data-block-instance] button, [data-block-instance] [tabindex="0"]',
          );
          const count = await triggers.count();
          expect(count).toBeGreaterThanOrEqual(2);

          const beforeSnap = await snapshotSectionState(session.page);
          await triggers.nth(1).click();
          await session.page.waitForTimeout(120);
          const afterClickSnap = await snapshotSectionState(session.page);
          expect(afterClickSnap).not.toBe(beforeSnap);

          const targetIdx = count > 2 ? 2 : 0;
          await triggers.nth(targetIdx).focus();
          await session.page.keyboard.press('Enter');
          await session.page.waitForTimeout(120);
          const afterKeySnap = await snapshotSectionState(session.page);
          expect(afterKeySnap).not.toBe(afterClickSnap);
        } finally {
          await session.close();
        }
      }
    }
  }, 90_000);

  it('fan: 轮播切换按钮或点击卡片更新激活牌面', async () => {
    for (const blockId of ['fan-deck', 'fan-coverflow']) {
      for (const cell of MATRIX) {
        const session = await openBlockInBrowser(browser, renderCtx, {
          blockId,
          tone: cell.tone,
          viewport: cell.viewport,
        });
        try {
          await session.assertHealthy(`${blockId} ${cell.viewport} ${cell.tone}`);
          const beforeSnap = await snapshotSectionState(session.page);
          const btn = session.page.locator('[data-block-instance] button').last();
          if ((await btn.count()) > 0) {
            await btn.click();
          } else {
            await session.page.locator('[data-block-instance] figure').nth(1).click();
          }
          await session.page.waitForTimeout(120);
          const afterSnap = await snapshotSectionState(session.page);
          expect(afterSnap).not.toBe(beforeSnap);
        } finally {
          await session.close();
        }
      }
    }
  }, 90_000);

  it('about: 多标签页切换与无 alert 剪贴板复制提示', async () => {
    for (const cell of MATRIX) {
      const tabSession = await openBlockInBrowser(browser, renderCtx, {
        blockId: 'about-darkroom-tabs',
        tone: cell.tone,
        viewport: cell.viewport,
      });
      try {
        await tabSession.assertHealthy(`about-darkroom-tabs ${cell.viewport} ${cell.tone}`);
        const tabs = tabSession.page.locator(
          '[data-block-instance] [role="tab"], [data-block-instance] summary',
        );
        expect(await tabs.count()).toBeGreaterThanOrEqual(2);
        const beforeSnap = await snapshotSectionState(tabSession.page);
        await tabs.nth(1).click();
        await tabSession.page.waitForTimeout(80);
        const afterSnap = await snapshotSectionState(tabSession.page);
        expect(afterSnap).not.toBe(beforeSnap);
      } finally {
        await tabSession.close();
      }

      const copySession = await openBlockInBrowser(browser, renderCtx, {
        blockId: 'about-contact-hub-card',
        tone: cell.tone,
        viewport: cell.viewport,
        grantClipboard: true,
      });
      try {
        await copySession.assertHealthy(`about-contact-hub-card ${cell.viewport} ${cell.tone}`);
        const copyBtn = copySession.page
          .locator('[data-block-instance] button')
          .filter({ hasText: /复制|copy/i })
          .first();
        if ((await copyBtn.count()) > 0) {
          const beforeText = await copySession.page.locator('[data-block-instance]').innerText();
          const beforeSnap = await snapshotSectionState(copySession.page);
          await copyBtn.click();
          await copySession.page.waitForTimeout(100);
          const afterText = await copySession.page.locator('[data-block-instance]').innerText();
          const afterSnap = await snapshotSectionState(copySession.page);
          expect(afterText !== beforeText || afterSnap !== beforeSnap).toBe(true);
          expect(copySession.dialogs).toEqual([]);
        }
      } finally {
        await copySession.close();
      }
    }
  }, 90_000);

  it('detail: 2400px 放大镜检视与抽屉展开交互', async () => {
    for (const blockId of ['det-loupe-inspect', 'det-darkroom-theater']) {
      for (const cell of MATRIX) {
        const session = await openBlockInBrowser(browser, renderCtx, {
          blockId,
          tone: cell.tone,
          viewport: cell.viewport,
        });
        try {
          await session.assertHealthy(`${blockId} ${cell.viewport} ${cell.tone}`);
          const beforeSnap = await snapshotSectionState(session.page);
          const stage = session.page
            .locator(
              '[data-block-instance] .se-dli-lens, [data-block-instance] .se-det-media, [data-block-instance] img:visible',
            )
            .first();
          const box = await stage.boundingBox();
          expect(box).not.toBeNull();
          if (box) {
            if (blockId === 'det-darkroom-theater') {
              await session.page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.45);
              if (cell.viewport === 'desktop') {
                await session.page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.62, {
                  steps: 4,
                });
              }
            } else if (cell.viewport === 'desktop') {
              await session.page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4);
              await session.page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.62, {
                steps: 4,
              });
            } else {
              await session.page.mouse.click(box.x + box.width * 0.65, box.y + box.height * 0.6);
            }
          }
          await session.page.waitForTimeout(80);
          const afterLoupeSnap = await snapshotSectionState(session.page);
          expect(afterLoupeSnap).not.toBe(beforeSnap);

          const drawerToggle = session.page
            .locator(
              '[data-block-instance] .se-dli-drawer-btn:visible, [data-block-instance] .se-det-drawer-btn:visible, [data-block-instance] summary:visible, [data-block-instance] button:visible:not([data-selected="true"])',
            )
            .last();
          if ((await drawerToggle.count()) > 0) {
            await drawerToggle.click();
            await session.page.waitForTimeout(100);
            const afterToggleSnap = await snapshotSectionState(session.page);
            expect(afterToggleSnap).not.toBe(afterLoupeSnap);
          }
        } finally {
          await session.close();
        }
      }
    }
  }, 90_000);

  it('hero 与 scroll-story: 滚屏驱动视觉状态变化且零横向溢出', async () => {
    for (const blockId of ['hero-scroll-aperture', 'scroll-scrollytelling-camera-pan']) {
      for (const cell of MATRIX) {
        const session = await openBlockInBrowser(browser, renderCtx, {
          blockId,
          tone: cell.tone,
          viewport: cell.viewport,
        });
        try {
          await session.assertHealthy(`${blockId} ${cell.viewport} ${cell.tone}`);
          const beforeSnap = await snapshotSectionState(session.page);
          await session.page.evaluate(() => {
            window.scrollTo(0, Math.max(240, document.body.scrollHeight * 0.45));
          });
          await session.page.waitForTimeout(150);
          const afterScrollSnap = await snapshotSectionState(session.page);
          const scrollY = await session.page.evaluate(() => window.scrollY);
          expect(scrollY).toBeGreaterThan(0);
          if (blockId.startsWith('scroll-')) {
            expect(afterScrollSnap).not.toBe(beforeSnap);
          }
          await session.assertHealthy(`${blockId} ${cell.viewport} ${cell.tone} after-scroll`);
        } finally {
          await session.close();
        }
      }
    }
  }, 90_000);

  it('spatial-lab, timeline, interactive, gallery, single-photo: 双端双色渲染与交互响应', async () => {
    const targets: readonly {
      blockId: string;
      interact: (page: Page, viewport: ViewportKind) => Promise<void>;
      requireDiff?: boolean;
    }[] = [
      {
        blockId: 'spatial-cursor-loupe',
        requireDiff: true,
        interact: async (page, viewport) => {
          const target = page.locator('[data-block-instance] img:visible').first();
          const box = await target.boundingBox();
          if (box) {
            await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
            if (viewport === 'mobile') await target.click();
          }
        },
      },
      {
        blockId: 'spatial-orbit-wheel',
        requireDiff: true,
        interact: async (page) => {
          const btn = page.locator('[data-block-instance] button').last();
          if ((await btn.count()) > 0) await btn.click();
          else await page.locator('[data-block-instance] figure').nth(1).click();
        },
      },
      {
        blockId: 'tl-accordion-node-drawer',
        requireDiff: true,
        interact: async (page) => {
          const item = page
            .locator('[data-block-instance] summary, [data-block-instance] button')
            .first();
          await item.click();
        },
      },
      {
        blockId: 'optical-loupe',
        requireDiff: true,
        interact: async (page, viewport) => {
          const canvas = page
            .locator('[data-block-instance] .se-ol-canvas, [data-block-instance] img:visible')
            .first();
          const box = await canvas.boundingBox();
          if (box) {
            await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.55);
            if (viewport === 'mobile') {
              await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.55);
            }
          }
          const summary = page
            .locator('[data-block-instance] summary:visible, [data-block-instance] button:visible')
            .first();
          if ((await summary.count()) > 0) await summary.click();
        },
      },
      {
        blockId: 'timeline-scrubber',
        requireDiff: true,
        interact: async (page) => {
          const btn = page
            .locator('[data-block-instance] button, [data-block-instance] input[type="range"]')
            .first();
          if ((await btn.count()) > 0) {
            await btn.click();
          }
        },
      },
      {
        blockId: 'wf-accordion-strip',
        requireDiff: true,
        interact: async (page) => {
          const item = page
            .locator('[data-block-instance] figure, [data-block-instance] button')
            .nth(1);
          await item.click();
        },
      },
      {
        blockId: 'wf-justified',
        requireDiff: false,
        interact: async () => {},
      },
      {
        blockId: 'single-loupe-strip',
        requireDiff: true,
        interact: async (page) => {
          const target = page
            .locator('[data-block-instance] .se-sls-stage, [data-block-instance] img:visible')
            .first();
          const box = await target.boundingBox();
          if (box) {
            await page.mouse.click(box.x + box.width * 0.72, box.y + box.height * 0.65);
          }
          const chip = page.locator('[data-block-instance] .se-sls-chip').nth(1);
          if ((await chip.count()) > 0) {
            await chip.click();
          }
        },
      },
    ];

    for (const target of targets) {
      for (const cell of MATRIX) {
        const session = await openBlockInBrowser(browser, renderCtx, {
          blockId: target.blockId,
          tone: cell.tone,
          viewport: cell.viewport,
        });
        try {
          await session.assertHealthy(`${target.blockId} ${cell.viewport} ${cell.tone}`);
          const beforeSnap = await snapshotSectionState(session.page);
          await target.interact(session.page, cell.viewport);
          await session.page.waitForTimeout(100);
          if (target.requireDiff) {
            const afterSnap = await snapshotSectionState(session.page);
            expect(afterSnap, `${target.blockId} interaction should mutate state`).not.toBe(
              beforeSnap,
            );
          }
          await session.assertHealthy(`${target.blockId} ${cell.viewport} ${cell.tone} after`);
        } finally {
          await session.close();
        }
      }
    }
  }, 120_000);
});
