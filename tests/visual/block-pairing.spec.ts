import { expect, test, type Browser, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';

import { adaptReviewBlock, type ReviewAdapterBundle } from './support/adapter-runtime.js';
import { readReviewOnlySource, type ReviewOnlySource } from './support/review-only-source.js';

const SAMPLES = ['fp-new-25', 'wf-old-03'] as const;

function adapterBundle(source: ReviewOnlySource): ReviewAdapterBundle {
  return {
    manifest: { id: source.manifest.id, version: source.manifest.version },
    variant: { id: 'default' },
    html: source.html,
    css: source.css,
    files: [],
  };
}

async function waitForStaticVisual(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map(async (image) => {
        if (image.complete) {
          if (image.decode !== undefined) await image.decode();
          return;
        }
        await new Promise<void>((resolve, reject) => {
          image.addEventListener('load', () => resolve(), { once: true });
          image.addEventListener('error', () => reject(new Error('image decode failed')), {
            once: true,
          });
        });
        if (image.decode !== undefined) await image.decode();
      }),
    );
  });
}

async function reviewImageDataUri(): Promise<string> {
  const image = await readFile(
    new URL(
      '../fixtures/typical/assets/originals/f3a0cb80ad6350d7feadec922bd910b306c2695fb6787de92431b90e578d892b.png',
      import.meta.url,
    ),
  );
  return `data:image/png;base64,${image.toString('base64')}`;
}

function documentFor(
  source: ReviewOnlySource,
  html: string,
  css: string,
  image: string,
  neutralHtml = '',
): string {
  const hydratedHtml = html
    .replaceAll('{{item.0.image}}', image)
    .replaceAll('{{item.image}}', image)
    .replaceAll('{{item.alt}}', 'review image')
    .replaceAll('{{item.0.alt}}', 'review image');
  return `<!doctype html><html><head><meta charset="utf-8"><style data-review-host>html,body{margin:0;padding:0}</style><style>${css}</style></head><body>${neutralHtml}${hydratedHtml}</body></html>`;
}

async function createReviewContext(browser: Browser) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    deviceScaleFactor: 1,
    javaScriptEnabled: false,
    offline: true,
    serviceWorkers: 'block',
  });
  await context.route('**/*', (route) => route.abort());
  return context;
}

async function renderReviewPage(
  browser: Browser,
  source: ReviewOnlySource,
  html: string,
  css: string,
  image: string,
  neutralHtml = '',
) {
  const context = await createReviewContext(browser);
  const page = await context.newPage();
  await page.setContent(documentFor(source, html, css, image, neutralHtml), { waitUntil: 'load' });
  await waitForStaticVisual(page);
  return { context, page };
}

function rgbaPixels(png: Buffer): { width: number; height: number; pixels: Uint8Array } {
  const signature = '89504e470d0a1a0a';
  if (png.subarray(0, 8).toString('hex') !== signature) throw new Error('expected PNG screenshot');
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    const data = png.subarray(offset + 8, offset + 8 + length);
    offset += length + 12;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`unsupported screenshot format: ${String(bitDepth)}/${String(colorType)}`);
  }
  const bytesPerPixel = colorType === 6 ? 4 : 3;
  const decompressed = inflateSync(Buffer.concat(idat));
  const stride = width * bytesPerPixel;
  const pixels = new Uint8Array(width * height * 4);
  let sourceOffset = 0;
  let previous = new Uint8Array(stride);
  for (let row = 0; row < height; row += 1) {
    const filter = decompressed[sourceOffset++];
    const current = new Uint8Array(stride);
    for (let column = 0; column < stride; column += 1) {
      const value = decompressed[sourceOffset++] ?? 0;
      const left = column >= bytesPerPixel ? (current[column - bytesPerPixel] ?? 0) : 0;
      const above = previous[column] ?? 0;
      const upperLeft = column >= bytesPerPixel ? (previous[column - bytesPerPixel] ?? 0) : 0;
      const predictor =
        filter === 1
          ? left
          : filter === 2
            ? above
            : filter === 3
              ? Math.floor((left + above) / 2)
              : filter === 4
                ? paeth(left, above, upperLeft)
                : 0;
      current[column] = (value + predictor) & 0xff;
    }
    for (let column = 0; column < width; column += 1) {
      const sourceOffset = column * bytesPerPixel;
      const targetOffset = (row * width + column) * 4;
      pixels[targetOffset] = current[sourceOffset] ?? 0;
      pixels[targetOffset + 1] = current[sourceOffset + 1] ?? 0;
      pixels[targetOffset + 2] = current[sourceOffset + 2] ?? 0;
      pixels[targetOffset + 3] = colorType === 6 ? (current[sourceOffset + 3] ?? 0) : 255;
    }
    previous = current;
  }
  return { width, height, pixels };
}

function paeth(left: number, above: number, upperLeft: number): number {
  const estimate = left + above - upperLeft;
  const leftDistance = Math.abs(estimate - left);
  const aboveDistance = Math.abs(estimate - above);
  const upperLeftDistance = Math.abs(estimate - upperLeft);
  return leftDistance <= aboveDistance && leftDistance <= upperLeftDistance
    ? left
    : aboveDistance <= upperLeftDistance
      ? above
      : upperLeft;
}

function pixelDiffRatio(reference: Buffer, adapted: Buffer): number {
  const left = rgbaPixels(reference);
  const right = rgbaPixels(adapted);
  if (left.width !== right.width || left.height !== right.height) return 1;
  let different = 0;
  const total = left.width * left.height;
  for (let offset = 0; offset < left.pixels.length; offset += 4) {
    if (
      Math.abs((left.pixels[offset] ?? 0) - (right.pixels[offset] ?? 0)) > 0 ||
      Math.abs((left.pixels[offset + 1] ?? 0) - (right.pixels[offset + 1] ?? 0)) > 0 ||
      Math.abs((left.pixels[offset + 2] ?? 0) - (right.pixels[offset + 2] ?? 0)) > 0 ||
      Math.abs((left.pixels[offset + 3] ?? 0) - (right.pixels[offset + 3] ?? 0)) > 0
    ) {
      different += 1;
    }
  }
  return different / total;
}

test.describe('W16 S3 review-only 代表块独立视觉配对', () => {
  for (const sample of SAMPLES) {
    test(`${sample}: 原稿与 AST 适配稿使用相同视口独立渲染`, async ({ browser }, testInfo) => {
      const source = await readReviewOnlySource(sample);
      const image = await reviewImageDataUri();
      const adapted = await adaptReviewBlock(adapterBundle(source), {
        instanceId: `visual-${sample}`,
      });
      expect(adapted.ok, `${sample} adaptation result: ${JSON.stringify(adapted)}`).toBe(true);
      if (!adapted.ok) return;

      const referenceContext = await createReviewContext(browser);
      const adaptedContext = await createReviewContext(browser);
      try {
        const referencePage = await referenceContext.newPage();
        const adaptedPage = await adaptedContext.newPage();
        await referencePage.setContent(documentFor(source, source.html, source.css, image), {
          waitUntil: 'load',
        });
        await adaptedPage.setContent(
          documentFor(source, adapted.value.html, adapted.value.css, image),
          { waitUntil: 'load' },
        );
        await Promise.all([waitForStaticVisual(referencePage), waitForStaticVisual(adaptedPage)]);
        const referenceShot = await referencePage.screenshot({ animations: 'disabled' });
        const adaptedShot = await adaptedPage.screenshot({ animations: 'disabled' });
        const ratio = pixelDiffRatio(referenceShot, adaptedShot);
        await testInfo.attach(`${sample}-source-sha256.json`, {
          body: JSON.stringify(
            {
              sample,
              sourceSha256: source.sourceSha256,
              adaptedSha256: adapted.value.adaptedSha256,
              viewport: { width: 1366, height: 900, deviceScaleFactor: 1 },
              fontStatus: adapted.value.fontStatus,
              scriptLoaded: source.scriptLoaded,
              pixelDiffRatio: ratio,
              maxDiffPixelRatio: 0.002,
              manualReview:
                'not performed in automation; source license/font evidence remains unknown',
            },
            null,
            2,
          ),
          contentType: 'application/json',
        });
        expect(ratio).toBeLessThanOrEqual(0.002);
      } finally {
        await Promise.all([referenceContext.close(), adaptedContext.close()]);
      }
    });
  }

  test('双实例的 ID、绑定点、动画、变量和 computed style 不随调序或移除互扰', async ({
    browser,
  }) => {
    const source = await readReviewOnlySource('fp-new-25');
    const image = await reviewImageDataUri();
    const html =
      '<section id="root" aria-labelledby="title"><h2 id="title">Title</h2><svg aria-describedby="title"><defs><clipPath id="clip"><rect width="20" height="20" /></clipPath></defs><rect id="shape" width="20" height="20" clip-path="url(#clip)" /></svg></section>';
    const css =
      ':root { --tone: rgb(12, 34, 56); } @property --progress { syntax: "<number>"; inherits: false; initial-value: 0; } @keyframes pulse { to { opacity: 0.5; } } @layer base { html, body { margin: 0; } *::before { box-sizing: border-box; } } #root { color: var(--tone); animation: pulse 1s linear; } #shape { fill: var(--tone); }';
    const first = await adaptReviewBlock(
      {
        manifest: { id: 'isolation-fixture', version: '1.0.0' },
        variant: { id: 'default' },
        html,
        css,
        files: [],
      },
      { instanceId: 'isolation-a' },
    );
    const second = await adaptReviewBlock(
      {
        manifest: { id: 'isolation-fixture', version: '1.0.0' },
        variant: { id: 'default' },
        html,
        css,
        files: [],
      },
      { instanceId: 'isolation-b' },
    );
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;

    const scenarios = [
      { html: [first.value.html, second.value.html], css: [first.value.css, second.value.css] },
      { html: [second.value.html, first.value.html], css: [second.value.css, first.value.css] },
      { html: [first.value.html], css: [first.value.css] },
    ];
    const snapshots: string[] = [];
    for (const blocks of scenarios) {
      const { context, page } = await renderReviewPage(
        browser,
        source,
        blocks.html.join(''),
        blocks.css.join('\n'),
        image,
        '<div data-neutral>neutral skeleton</div>',
      );
      try {
        snapshots.push(
          await page.locator('#isolation-a--root').evaluate((element) => {
            const style = getComputedStyle(element);
            const neutral = document.querySelector('[data-neutral]');
            if (neutral === null) throw new Error('missing neutral skeleton');
            const neutralStyle = getComputedStyle(neutral);
            return JSON.stringify({
              color: style.color,
              animationName: style.animationName,
              customProperty: style.getPropertyValue('--isolation-a-tone'),
              neutral: {
                color: neutralStyle.color,
                backgroundColor: neutralStyle.backgroundColor,
                display: neutralStyle.display,
                margin: neutralStyle.margin,
              },
            });
          }),
        );
        await expect(page.locator('#isolation-a--root')).toHaveCount(1);
        await expect(page.locator('[aria-labelledby="isolation-a--title"]')).toHaveCount(1);
        await expect(
          page.locator('[data-psb-instance="isolation-a"] [clip-path="url(#isolation-a--clip)"]'),
        ).toHaveCount(1);
        await expect(page.locator('[data-psb-root="isolation-b"]')).toHaveCount(
          blocks.html.length === 2 ? 1 : 0,
        );
        const duplicateIds = await page.locator('[id]').evaluateAll((elements) => {
          const ids = elements.map((element) => element.id);
          return ids.length - new Set(ids).size;
        });
        expect(duplicateIds).toBe(0);
      } finally {
        await context.close();
      }
    }
    expect(snapshots[0]).toBe(snapshots[1]);
    expect(snapshots[0]).toBe(snapshots[2]);
  });
});
