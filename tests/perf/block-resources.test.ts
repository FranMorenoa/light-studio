/**
 * W16 §8 样式/字体资源边界计量（`docs/specs/performance.md` §8）。
 *
 * 由 `node scripts/measure-performance.mjs` 通过 `scripts/measure.vitest.config.mjs`
 * 一起跑；**不进 `pnpm check`**。只输出 `BLOCK_RESOURCES {...}`，不写 `PERF_RESULT`
 * （那是 `measure.test.ts` 的四个 G-12 预算结果）。
 *
 * 分开记录的四层口径（不互相相加）：
 * - 库体积：`tests/fixtures/legacy-test-templates` 兼容性模板夹具原始总字节，按家族列 CSS 字节；
 *   四棵保护视觉源树只读列出文件数与原始字节（不是运行时资源）。
 * - 按页资源：真实 `main build` 产物 manifest v2 中 `pages[].resources` 与
 *   `resources[]` 的 sha256/bytes 闭包，按 kind（style/script/font/image）汇总。
 * - 网络请求：增强构建（测试字体）用 chromium 冷导航实测同源请求数与就绪时延。
 * - 桌面资源：不在本文件，见 `docs/records/2026-11-07-w16-s7-perf.md` 与打包核验。
 *
 * 字体口径：合成夹具注入的是 `tests/support/s5-test.ttf`（1000B 测试字体），
 * 只证明 `@font-face`/资源闭包/请求机制；**生产字体缺失，真实字形结论 blocked**。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { RequestListener } from 'node:http';
import { cpus, platform, release, totalmem } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { performance } from 'node:perf_hooks';

import { chromium } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SiteManifestV2Schema } from '../../packages/core-schema/src/index.js';
import type { SiteManifestV2 } from '../../packages/core-schema/src/index.js';
import { sha256Hex } from '../../packages/media/src/index.js';
import { buildFixture, syntheticFixture } from '../support/block-build-fixture.js';
import { prepareBrowserBuild } from '../support/block-review-build.js';

const RUNS = 3;
const SAMPLE_MS = 50;
const TEMPLATES = join(process.cwd(), 'tests/fixtures/legacy-test-templates');
const PROTECTED = ['design-exports', 'block-drafts', 'block-adapted', 'style-families'].map(
  (name) => join(process.cwd(), 'apps/site-runtime', name),
);
/** 官方模板单家族 CSS 边界（W16 §8 设计边界；超限须开 ADR，不在测试里放宽）。 */
const FAMILY_CSS_LIMIT = 200 * 1024;

interface RunRecord {
  readonly buildMs: number;
  readonly rssPeakMb: number;
  readonly manifest: SiteManifestV2;
  readonly distRoot: string;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function startRssSampler(): () => number {
  let peak = 0;
  const timer = setInterval(() => {
    peak = Math.max(peak, process.memoryUsage().rss);
  }, SAMPLE_MS);
  return () => {
    clearInterval(timer);
    return round(peak / 1024 / 1024);
  };
}

interface TreeTotal {
  readonly files: number;
  readonly bytes: number;
}

function treeTotal(root: string): TreeTotal {
  let files = 0;
  let bytes = 0;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const target = join(dir, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.isFile()) {
        files += 1;
        bytes += statSync(target).size;
      }
    }
  };
  walk(root);
  return { files, bytes };
}

interface LibraryFamily {
  readonly family: string;
  readonly files: number;
  readonly bytes: number;
  readonly cssFiles: number;
  readonly cssBytes: number;
  readonly fontFiles: number;
  readonly fontBytes: number;
}

function scanTemplateLibrary(): { families: LibraryFamily[]; totals: TreeTotal } {
  const families: LibraryFamily[] = [];
  for (const entry of readdirSync(TEMPLATES, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const root = join(TEMPLATES, entry.name);
    let files = 0;
    let bytes = 0;
    let cssFiles = 0;
    let cssBytes = 0;
    let fontFiles = 0;
    let fontBytes = 0;
    const walk = (dir: string): void => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const target = join(dir, item.name);
        if (item.isDirectory()) {
          walk(target);
          continue;
        }
        if (!item.isFile()) continue;
        const size = statSync(target).size;
        files += 1;
        bytes += size;
        const extension = extname(item.name).toLowerCase();
        if (extension === '.css') {
          cssFiles += 1;
          cssBytes += size;
        }
        if (['.woff', '.woff2', '.ttf', '.otf'].includes(extension)) {
          fontFiles += 1;
          fontBytes += size;
        }
      }
    };
    walk(root);
    families.push({ family: entry.name, files, bytes, cssFiles, cssBytes, fontFiles, fontBytes });
  }
  return { families, totals: treeTotal(TEMPLATES) };
}

interface ServedPage {
  readonly origin: string;
  readonly close: () => Promise<void>;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

/** 与 `tests/support/block-browser.ts` 相同的 basePath `/photos` 映射。 */
async function serveDirectory(directory: string): Promise<ServedPage> {
  const base = resolve(directory);
  const serve: RequestListener = (request, response) => {
    try {
      const path = decodeURIComponent(
        new URL(request.url ?? '/', 'http://localhost').pathname,
      ).replace(/^\/photos\//, '');
      const candidates =
        path.startsWith('zh-CN/') || path.startsWith('en/')
          ? [path]
          : ['zh-CN/' + path, 'en/' + path];
      for (const candidate of candidates) {
        const target = resolve(
          base,
          candidate.endsWith('/') ? candidate + 'index.html' : candidate,
        );
        if (!target.startsWith(base + sep)) break;
        try {
          const bytes = readFileSync(target);
          response
            .writeHead(200, { 'content-type': MIME[extname(target)] ?? 'application/octet-stream' })
            .end(bytes);
          return;
        } catch {
          continue;
        }
      }
      response.writeHead(404).end('not found');
    } catch {
      response.writeHead(500).end();
    }
  };
  const server = createServer(serve);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('server failed');
  return {
    origin: 'http://127.0.0.1:' + String(address.port),
    async close() {
      server.closeAllConnections();
      await new Promise<void>((done, reject) =>
        server.close((error) => (error ? reject(error) : done())),
      );
    },
  };
}

const runs: RunRecord[] = [];
let enhanced: { root: string; directory: string } | undefined;

describe('W16 §8 样式/字体资源边界计量', () => {
  beforeAll(async () => {
    for (let run = 0; run < RUNS; run += 1) {
      const root = await syntheticFixture('perf-block-resources-run-' + String(run));
      const stopSampler = startRssSampler();
      const start = performance.now();
      await buildFixture(root);
      const buildMs = performance.now() - start;
      const rssPeakMb = stopSampler();
      const distRoot = join(root, 'dist');
      const manifest = SiteManifestV2Schema.parse(
        JSON.parse(readFileSync(join(distRoot, 'zh-CN', 'site-manifest.json'), 'utf8')) as unknown,
      );
      runs.push({ buildMs: round(buildMs), rssPeakMb, manifest, distRoot });
    }
    enhanced = await prepareBrowserBuild('perf-block-resources-font', 'enhanced');
  }, 600_000);

  afterAll(() => {
    // tests/.tmp 由 fixtures 复用；下一次同名夹具会 freshDir 覆盖，不在这里删除用户可见产物。
  });

  it('真实构建三跑：构建时延与内存峰值', () => {
    expect(runs).toHaveLength(RUNS);
    for (const run of runs) {
      expect(run.buildMs).toBeGreaterThan(0);
      expect(run.manifest.schemaVersion).toBe(2);
      expect(run.manifest.renderContractVersion).toBe(3);
    }
    const blockPage = runs[0]!.manifest.pages.find((page) => page.blocks.length === 3);
    expect(blockPage).toBeDefined();
    expect(new Set(blockPage!.blocks.map((block) => block.instanceId)).size).toBe(3);
  });

  it('manifest v2 按页资源闭包：HTML/资源 sha256 与字节一致、图片引用去重', () => {
    const run = runs[0]!;
    const localeRoot = join(run.distRoot, 'zh-CN');
    const siteResources = new Map(run.manifest.resources.map((item) => [item.path, item]));
    expect(siteResources.size).toBe(run.manifest.resources.length);

    const perPage: Array<Record<string, unknown>> = [];
    for (const page of run.manifest.pages) {
      const htmlBytes = readFileSync(join(localeRoot, page.path));
      expect(htmlBytes.byteLength).toBe(page.bytes);
      expect(sha256Hex(htmlBytes)).toBe(page.sha256);

      const byKind: Record<string, { files: number; bytes: number }> = {};
      for (const path of page.resources) {
        const resource = siteResources.get(path);
        expect(resource, page.path + ' 引用了未登记资源 ' + path).toBeDefined();
        const bytes = readFileSync(join(localeRoot, path));
        expect(bytes.byteLength).toBe(resource!.bytes);
        expect(sha256Hex(bytes)).toBe(resource!.sha256);
        expect(resource!.usedBy).toContain(page.id);
        const bucket = (byKind[resource!.kind] ??= { files: 0, bytes: 0 });
        bucket.files += 1;
        bucket.bytes += resource!.bytes;
      }
      // 去重后的按页闭包：每个路径只出现一次。请求数口径 = 闭包 + 1 个 HTML 文档。
      const uniqueResources = new Set(page.resources);
      expect(uniqueResources.size).toBe(page.resources.length);
      perPage.push({
        id: page.id,
        kind: page.kind,
        path: page.path,
        blocks: page.blocks.length,
        resources: page.resources.length,
        requests: page.resources.length + 1,
        htmlBytes: page.bytes,
        byKind,
      });
    }

    const blockPage = run.manifest.pages.find((page) => page.blocks.length === 3);
    expect(blockPage).toBeDefined();
    const html = readFileSync(join(localeRoot, blockPage!.path), 'utf8');
    const imageRefs = [...html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/gu)].map((match) => match[1]);
    expect(imageRefs).toHaveLength(3);
    expect(new Set(imageRefs).size).toBe(1);
    expect(blockPage!.resources.filter((path) => path.endsWith('.css')).length).toBeGreaterThan(1);

    // 合成夹具是纯机制样本：不含字体与增强脚本；生产字体项另见 blocked 说明。
    expect(run.manifest.resources.filter((item) => item.kind === 'font')).toHaveLength(0);
    expect(run.manifest.resources.filter((item) => item.kind === 'script')).toHaveLength(0);

    console.log(
      'BLOCK_RESOURCES ' +
        JSON.stringify({
          machine: {
            platform: platform() + ' ' + release(),
            cpuModel: cpus()[0]?.model ?? 'unknown',
            cpus: cpus().length,
            memBytes: totalmem(),
            node: process.version,
          },
          build: {
            runs: runs.map((item) => ({ buildMs: item.buildMs, rssPeakMb: item.rssPeakMb })),
            medianBuildMs: median(runs.map((item) => item.buildMs)),
            medianRssPeakMb: median(runs.map((item) => item.rssPeakMb)),
            purpose: run.manifest.purpose,
            buildId: run.manifest.buildId,
          },
          pages: perPage,
          siteResources: run.manifest.resources.map((item) => ({
            path: item.path,
            kind: item.kind,
            bytes: item.bytes,
            usedBy: item.usedBy.length,
          })),
          dedupe: {
            imageRefs: imageRefs.length,
            uniqueImageRefs: new Set(imageRefs).size,
            dedupeRate: round((1 - new Set(imageRefs).size / imageRefs.length) * 100),
          },
        }),
    );
  });

  it('增强构建：测试字体与脚本资源、浏览器同源请求数、增强就绪时延（机制证明）', async () => {
    const built = enhanced;
    expect(built).toBeDefined();
    const localeRoot = join(built!.directory, 'zh-CN');
    const manifest = SiteManifestV2Schema.parse(
      JSON.parse(readFileSync(join(localeRoot, 'site-manifest.json'), 'utf8')) as unknown,
    );
    const fonts = manifest.resources.filter((item) => item.kind === 'font');
    const scripts = manifest.resources.filter((item) => item.kind === 'script');
    expect(fonts).toHaveLength(1);
    expect(fonts[0]!.path.endsWith('.ttf')).toBe(true);
    expect(fonts[0]!.bytes).toBe(1000);
    expect(scripts.length).toBeGreaterThanOrEqual(2);
    for (const script of scripts) {
      const bytes = readFileSync(join(localeRoot, script.path));
      expect(sha256Hex(bytes)).toBe(script.sha256);
    }

    const page = manifest.pages.find((item) => item.blocks.length === 3);
    expect(page).toBeDefined();
    const serveRoot = built!.directory;
    const server = await serveDirectory(serveRoot);
    const browser = await chromium.launch();
    const samples: Array<{
      settledMs: number;
      fontsMs: number;
      requests: number;
      ready: number;
      failed: number;
      fontStatuses: string[];
      sameOrigin: boolean;
    }> = [];
    try {
      for (let run = 0; run < RUNS; run += 1) {
        const context = await browser.newContext();
        const tab = await context.newPage();
        const urls: string[] = [];
        tab.on('request', (request) => urls.push(request.url()));
        await tab.goto(server.origin + '/photos/zh-CN/index.html', {
          waitUntil: 'domcontentloaded',
        });
        await tab.waitForSelector('[data-block-instance]', { timeout: 15_000 });
        const measured = await tab.evaluate(async () => {
          const deadline = Date.now() + 15_000;
          while (Date.now() < deadline) {
            // boot 用 getElementById("block-"+instanceId) 挂载增强根，
            // 就绪/失败信号落在这个 <section>（data-block-instance）上；
            // data-psb-root 只是适配器的内层作用域标记，不携带状态。
            const roots = Array.from(document.querySelectorAll('[data-block-instance]'));
            const settled =
              roots.length > 0 &&
              roots.every(
                (root) =>
                  root.getAttribute('data-test-ready') === 'true' ||
                  root.getAttribute('data-enhancement') === 'failed',
              );
            if (settled) break;
            await new Promise((done) => setTimeout(done, 10));
          }
          const settledMs = window.performance.now();
          await document.fonts.ready;
          const fontsMs = window.performance.now() - settledMs;
          return {
            settledMs,
            fontsMs,
            ready: document.querySelectorAll('[data-block-instance][data-test-ready="true"]')
              .length,
            failed: document.querySelectorAll('[data-block-instance][data-enhancement="failed"]')
              .length,
            fontStatuses: Array.from(document.fonts).map((font) => font.family + ':' + font.status),
            sameOrigin: true,
          };
        });
        const origin = server.origin;
        samples.push({
          ...measured,
          fontsMs: round(measured.fontsMs),
          settledMs: round(measured.settledMs),
          requests: urls.length,
          sameOrigin: urls.every((url) => url.startsWith(origin)),
        });
        await context.close();
      }
    } finally {
      await browser.close().catch(() => undefined);
      await server.close();
    }

    // TEST_ENHANCEMENT 对 F01/F02 注入同步/异步失败，只有 F03 就绪：失败隔离与就绪信号同轮验证。
    for (const sample of samples) {
      expect(sample.sameOrigin).toBe(true);
      expect(sample.ready).toBe(1);
      expect(sample.failed).toBe(2);
      // 适配器会把 font-family 作用域化成 "i-<instanceId>-S5 Test"，
      // 所以按包含匹配，不用精确族名。
      expect(
        sample.fontStatuses.some(
          (status) => status.includes('S5 Test') && status.endsWith(':loaded'),
        ),
      ).toBe(true);
      // 闭包口径：请求数 = 按页资源闭包 + 1 个 HTML 文档（无跨源、无额外远程请求）。
      expect(sample.requests).toBe(page!.resources.length + 1);
      expect(sample.settledMs).toBeGreaterThan(0);
    }
    console.log(
      'BLOCK_RESOURCES_ENHANCED ' +
        JSON.stringify({
          font: { path: fonts[0]!.path, bytes: fonts[0]!.bytes, sha256: fonts[0]!.sha256 },
          scripts: scripts.map((item) => ({ path: item.path, bytes: item.bytes })),
          perPage: {
            path: page!.path,
            resources: page!.resources.length,
            expectedRequests: page!.resources.length + 1,
          },
          samples,
        }),
    );
  });

  it('官方模板库体积边界与保护视觉源树原始总量（分开记录，不相加）', () => {
    const { families, totals } = scanTemplateLibrary();
    expect(families.length).toBeGreaterThan(0);
    for (const family of families) {
      expect(
        family.cssBytes,
        family.family + ' CSS 超过 ' + String(FAMILY_CSS_LIMIT) + 'B',
      ).toBeLessThanOrEqual(FAMILY_CSS_LIMIT);
      // 官方模板库不含字体文件：字体闭包缺口归产品决策，不在测试里填假字体。
      expect(family.fontFiles).toBe(0);
    }
    const protectedTotals = PROTECTED.map((path) => ({ path, ...treeTotal(path) }));
    console.log(
      'BLOCK_RESOURCES_LIBRARY ' +
        JSON.stringify({
          library: { root: 'tests/fixtures/legacy-test-templates', ...totals },
          families,
          protectedVisualSources: protectedTotals,
          notes: {
            fonts: '生产字体缺失：字体/字形闭包结论 blocked，测试字体仅证明机制',
            protectedTrees:
              '四棵保护视觉源树只读原始总量；逐文件 sha256 由保护树核验脚本对继承基线执行',
          },
        }),
    );
  });
});
