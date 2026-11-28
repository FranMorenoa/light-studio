/**
 * G-12 性能测量（`docs/specs/performance.md` §3）。
 *
 * 由 `node scripts/measure-performance.mjs` 通过 `scripts/measure.vitest.config.mjs`
 * 起一个独立 vitest 进程执行；**不进 `pnpm check`**（§3.4）。
 *
 * 四个预算的测量面（2026-10-26 复测起实现已在，全部落成真测量）：
 * - B-01 导入 50 张 24MP JPEG：跑 Studio 导入链的 `applyImport`（`apps/studio/src/
 *   server/import.ts`，与 `/api/import/apply` 同一实现）。注意现实现导入即全量
 *   派生（D-094），因此实测值是 B-01 口径（原图复制 + sha256 + 元数据 + 缩略图档）
 *   的**超集**；超集 ≤90s ⇒ B-01 必然 ≤90s，判定取保守方向。50 张样本用 sharp
 *   现场合成（6000×4000 噪声 JPEG，指纹两两不同），只写 `tests/.tmp/**`。
 * - B-02 单图派生：同一张 24MP JPEG 对空目录跑 `renderVariants(planVariants())`
 *   （≤4 档），3 次取中位数。
 * - B-03 内存峰值：B-01（导入场景）与「构建一次 typical 样本」两个场景各采样
 *   `process.memoryUsage().rss`（50ms），取两者较高值（§2）。
 * - B-04 预览首屏：typical 样本派生就绪后 `build --preview`，产物用静态服务直出，
 *   Playwright chromium 每次新 context 冷导航（§3.2 不做 warm-up 补偿），量
 *   navigationStart → DOMContentLoaded + 首屏图片 decode 完成。
 */
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { cpus, platform, release, totalmem } from 'node:os';
import { extname, join } from 'node:path';
import { performance } from 'node:perf_hooks';

import { chromium } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { applyImport } from '../../apps/studio/src/server/import.js';
import { gitInit } from '../../packages/git-service/src/index.js';
import {
  createWorkerPool,
  planVariants,
  readImageMeta,
  renderVariants,
  sha256File,
} from '../../packages/media/src/index.js';
import { main } from '../../packages/skill-cli/src/main.js';

import { makeDeps, setupApprovedFamily, type TestStyleFamily } from '../unit/skill-cli/helpers.js';

const FIXTURE = join(process.cwd(), 'tests', 'fixtures', 'typical');
const RUNS = 3;
const SAMPLE_MS = 50;

/** B-01 样本：50 张 24MP JPEG（规格口径 6000×4000 ≈ 8MB/张）。 */
const B01_COUNT = 50;
const B01_WIDTH = 6000;
const B01_HEIGHT = 4000;

// sharp 是 @psb/media 的依赖（0.35.5），测试不新引根依赖：运行时经 media 的包目录
// require；类型用本文件用到的最小结构面（根 tsconfig 从 tests/ 解析不到 sharp 类型）。
type SharpPipeline = {
  jpeg: (options: { quality: number }) => { toBuffer: () => Promise<Buffer> };
};
type SharpFactory = (input: {
  create: {
    width: number;
    height: number;
    channels: number;
    noise: { type: string; mean: number; sigma: number };
  };
}) => SharpPipeline;
const mediaRequire = createRequire(join(process.cwd(), 'packages', 'media', 'package.json'));
const sharp = mediaRequire('sharp') as SharpFactory;

interface RunRecord {
  readonly checkMs: number;
  readonly buildMs: number;
  readonly buildRssPeakMb: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** 50ms 采样 RSS 峰值（§3.3）；返回 stop，stop() 给出峰值 MB。 */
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

/** F1-01 起 init 只写 v2，B-01 的初始化需要恰好一个风格族。 */
let family: TestStyleFamily;

async function invoke(args: string[], cwd: string): Promise<{ code: number; out: string }> {
  const { deps, out } = makeDeps(cwd, { productionStyleFamilyRoots: [family.root] });
  const code = await main(args, deps);
  return { code, out: out.join('') };
}

/** ImportDeps：固定时钟与 ULID 序列（同 tests/visual/prepare-site.entry.ts 的手法）。 */
function importDeps() {
  const counter = { value: 0 };
  return {
    appVersion: '0.0.0',
    now: () => new Date('2026-10-18T00:00:00.000Z'),
    newId: () =>
      `01JD8Q2W3X4Y5Z6A7B8C9D0${String((counter.value += 1)).padStart(2, '0')}F`.slice(0, 26),
    onFilesWritten: () => undefined,
  };
}

/** 现场合成的 24MP 样本目录（beforeAll 一次，B-01/B-02 共用）；只写 tests/.tmp。 */
const photosDir = join(process.cwd(), 'tests', '.tmp', `perf-photos-${Date.now()}`);
const photoFiles: string[] = [];
let photoBytes = 0;

describe('G-12 性能测量', () => {
  beforeAll(async () => {
    family = await setupApprovedFamily();
    rmSync(photosDir, { recursive: true, force: true });
    mkdirSync(photosDir, { recursive: true });
    for (let index = 0; index < B01_COUNT; index += 1) {
      // 每张用不同质量档 + 随机噪声，保证 sha256 两两不同（导入去重按指纹）。
      const quality = 70 + (index % 10);
      const buffer = await sharp({
        create: {
          width: B01_WIDTH,
          height: B01_HEIGHT,
          channels: 3,
          noise: { type: 'gaussian', mean: 96, sigma: 32 },
        },
      })
        .jpeg({ quality })
        .toBuffer();
      const name = `IMG_${String(index + 1).padStart(4, '0')}.jpg`;
      writeFileSync(join(photosDir, name), buffer);
      photoFiles.push(name);
      photoBytes += buffer.byteLength;
    }
    // 指纹去重自检：50 张两两不同，否则 B-01 会静默变成「49 张 + 1 重复」。
    const shas = new Set<string>();
    for (const name of photoFiles) {
      shas.add(await sha256File(join(photosDir, name)));
    }
    expect(shas.size).toBe(B01_COUNT);
  }, 600_000);

  afterAll(async () => {
    // 合成样本约 400MB；不留残账（runs 自己的 work 目录在用例内已清）。
    rmSync(photosDir, { recursive: true, force: true });
    await family.cleanup();
  });

  const b01: { seconds: number[]; rssPeakMb: number[]; imported: number[] } = {
    seconds: [],
    rssPeakMb: [],
    imported: [],
  };

  it('B-01/B-03：空项目冷导入 50 张 24MP JPEG（applyImport 全链，含 RSS 采样）', async () => {
    for (let run = 0; run < RUNS; run += 1) {
      const work = mkdtempSync(join(process.cwd(), 'tests', '.tmp', 'perf-import-'));
      try {
        const dir = join(work, 'site');
        // 默认 init（非 --no-commit）先把 HEAD 建好，自动记录才有父提交。
        const init = await invoke(['init', '--root', dir], work);
        expect(init.code).toBe(0);
        // 已知产品缺陷（手记 §3-2）：`psb init` 不落 content/assets.json，而
        // applyImport 的 readAssetsIndex 对缺失给 invalid-state——空项目首次导入
        // 会被拒。这里预写空索引 `[]` 绕开（零素材的空项目，测量语义不变），
        // 缺陷本体交主会话修（建议：ENOENT 当空数组，与 scan 侧 readKnownShaMap 同口径）。
        writeFileSync(join(dir, 'content', 'assets.json'), '[]\n', 'utf8');

        const stopSampler = startRssSampler();
        const start = performance.now();
        const applied = await applyImport(
          dir,
          { directory: photosDir, files: photoFiles },
          importDeps(),
        );
        const seconds = (performance.now() - start) / 1000;
        const peak = stopSampler();
        expect(applied.ok).toBe(true);
        if (!applied.ok) {
          return;
        }
        expect(applied.value.imported).toHaveLength(B01_COUNT);
        expect(applied.value.skipped).toHaveLength(0);
        b01.seconds.push(round(seconds * 10) / 10);
        b01.rssPeakMb.push(peak);
        b01.imported.push(applied.value.imported.length);
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    }
    expect(b01.imported).toEqual(Array.from({ length: RUNS }, () => B01_COUNT));
  }, 1_500_000);

  it('B-02：单图派生（同一张 24MP JPEG，派生档清空后重跑）', async () => {
    const sample = join(photosDir, photoFiles[0] ?? '');
    expect(photoFiles.length).toBe(B01_COUNT);
    const meta = await readImageMeta(sample);
    const plan = planVariants(meta);
    expect(plan.widths.length).toBeLessThanOrEqual(4);

    const seconds: number[] = [];
    for (let run = 0; run < RUNS; run += 1) {
      const outDir = mkdtempSync(join(process.cwd(), 'tests', '.tmp', 'perf-derive-'));
      try {
        const sha = await sha256File(sample);
        const start = performance.now();
        // 并发度按实现默认值（§3.2）：产品路径（import.ts 的 DERIVE_POOL）就是
        // createWorkerPool()——同张图 ≤4 档 ×2 格式并行编码，不传池是串行。
        const pool = createWorkerPool();
        await renderVariants(
          { absPath: sample, sha256: sha, outDir, naming: 'public' },
          plan,
          pool,
        );
        seconds.push(round(((performance.now() - start) / 1000) * 100) / 100);
        const produced = readdirSync(outDir);
        expect(produced.length).toBeGreaterThanOrEqual(plan.widths.length);
      } finally {
        rmSync(outDir, { recursive: true, force: true });
      }
    }
    (globalThis as { __psbB02?: number[] }).__psbB02 = seconds;
  }, 300_000);

  const b04: { ms: number[] } = { ms: [] };

  it('B-04：预览首屏（typical 样本派生就绪 → build --preview → 静态直出冷导航）', async () => {
    const work = mkdtempSync(join(process.cwd(), 'tests', '.tmp', 'perf-preview-'));
    let httpServer: ReturnType<typeof createServer> | null = null;
    let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
    try {
      const dir = join(work, 'typical');
      cpSync(FIXTURE, dir, { recursive: true });
      const init = await gitInit(dir);
      expect(init.ok).toBe(true);

      // 派生就绪（与 tests/visual/prepare-site.entry.ts 的 deriveOriginals 同一口径）。
      const originalsDir = join(dir, 'assets', 'originals');
      const publicDir = join(dir, 'assets', 'public');
      for (const name of readdirSync(originalsDir)) {
        const absPath = join(originalsDir, name);
        const meta = await readImageMeta(absPath);
        const sha = await sha256File(absPath);
        await renderVariants(
          { absPath, sha256: sha, outDir: join(publicDir, sha), naming: 'public' },
          planVariants(meta),
        );
      }

      const built = await invoke(['build', '--preview', '--root', dir], work);
      expect(built.code).toBe(0);

      // 静态直出 .preview/<locale>（no-store 保证三次冷导航不共享缓存）。
      const previewRoot = join(dir, 'dist', '.preview');
      const locales = readdirSync(previewRoot).filter((name) =>
        statSync(join(previewRoot, name)).isDirectory(),
      );
      const locale = locales.includes('zh-CN') ? 'zh-CN' : (locales[0] ?? '');
      expect(locale.length).toBeGreaterThan(0);
      const serveRoot = join(previewRoot, locale);

      const mime: Record<string, string> = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.json': 'application/json',
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.avif': 'image/avif',
        '.svg': 'image/svg+xml',
      };
      const port = 4570 + Math.floor(Math.random() * 200);
      httpServer = createServer((request, response) => {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const file = join(serveRoot, rel);
        if (!file.startsWith(serveRoot) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
          response.statusCode = 404;
          response.end('not found');
          return;
        }
        response.setHeader(
          'content-type',
          mime[extname(file).toLowerCase()] ?? 'application/octet-stream',
        );
        response.setHeader('cache-control', 'no-store');
        response.end(readFileSync(file));
      });
      await new Promise<void>((resolve) => httpServer?.listen(port, '127.0.0.1', resolve));

      browser = await chromium.launch();
      for (let run = 0; run < RUNS; run += 1) {
        const context = await browser.newContext();
        const page = await context.newPage();
        await page.goto(`http://127.0.0.1:${String(port)}/`, { waitUntil: 'commit' });
        const ms = await page.evaluate(async () => {
          await new Promise<void>((resolve) => {
            if (document.readyState !== 'loading') {
              resolve();
              return;
            }
            document.addEventListener('DOMContentLoaded', () => resolve());
          });
          const viewportHeight = window.innerHeight;
          const firstScreen = Array.from(document.images).filter((img) => {
            const top = img.getBoundingClientRect().top;
            return top >= 0 && top < viewportHeight;
          });
          await Promise.all(firstScreen.map((img) => img.decode().catch(() => undefined)));
          // 用 window.performance 而不是 import 的 performance：vitest 的 SSR 改写会把
          // 顶层 import 绑定换成 __vite_ssr_import__ 引用，序列化进浏览器就 ReferenceError。
          return window.performance.now();
        });
        b04.ms.push(round(ms * 10) / 10);
        await context.close();
      }
    } finally {
      httpServer?.close();
      await browser?.close().catch(() => undefined);
      rmSync(work, { recursive: true, force: true });
    }
    expect(b04.ms).toHaveLength(RUNS);
  }, 600_000);

  it('B-03：构建 typical 场景 + 汇总四预算结果 JSON', async () => {
    const work = mkdtempSync(join(process.cwd(), 'tests', '.tmp', 'perf-build-'));
    const dir = join(work, 'typical');
    cpSync(FIXTURE, dir, { recursive: true });
    const init = await gitInit(dir);
    expect(init.ok).toBe(true);

    const runs: RunRecord[] = [];
    try {
      for (let index = 0; index < RUNS; index += 1) {
        rmSync(join(dir, 'dist'), { recursive: true, force: true });

        const checkStart = performance.now();
        const checked = await invoke(['check', '--root', dir], dir);
        const checkMs = performance.now() - checkStart;
        expect(checked.code).toBe(0);

        const stopSampler = startRssSampler();
        const buildStart = performance.now();
        const built = await invoke(['build', '--root', dir], dir);
        const buildMs = performance.now() - buildStart;
        const rssPeakMb = stopSampler();

        expect(built.code).toBe(0);
        runs.push({ checkMs: round(checkMs), buildMs: round(buildMs), buildRssPeakMb: rssPeakMb });
      }
    } finally {
      rmSync(work, { recursive: true, force: true });
    }

    const b02seconds = (globalThis as { __psbB02?: number[] }).__psbB02 ?? [];
    const b01Median = round(median(b01.seconds) * 10) / 10;
    const b02Median = round(median(b02seconds) * 100) / 100;
    const b03ImportPeak = Math.max(...b01.rssPeakMb);
    const b03BuildPeak = median(runs.map((run) => run.buildRssPeakMb));
    const b03Peak = Math.max(b03ImportPeak, b03BuildPeak);
    const b04Median = round(median(b04.ms) * 10) / 10;

    /** §5.1 判定：>110% 超预算（阻塞）；105%–110% warning；其余达标（含测量噪声带）。 */
    const verdictOf = (measured: number, limit: number): string => {
      const ratio = measured / limit;
      if (ratio > 1.1) {
        return '超预算（>110%，阻塞发布，须修或开 ADR）';
      }
      if (ratio >= 1.05) {
        return 'warning（105%–110%，记一条 records）';
      }
      return '达标';
    };

    const result = {
      machine: {
        platform: `${platform()} ${release()}`,
        cpuModel: cpus()[0]?.model ?? 'unknown',
        cpus: cpus().length,
        memBytes: totalmem(),
        node: process.version,
      },
      sample: 'tests/fixtures/typical（双语、5 类页面）+ 现场合成 24MP JPEG ×50',
      runs,
      info: {
        checkMs: median(runs.map((run) => run.checkMs)),
        buildMs: median(runs.map((run) => run.buildMs)),
        buildRssPeakMb: median(runs.map((run) => run.buildRssPeakMb)),
        b01ImportSeconds: b01.seconds,
        b01ImportRssPeakMb: b01.rssPeakMb,
        b01PhotoBytesTotal: photoBytes,
        b02Seconds: b02seconds,
        b04Ms: b04.ms,
      },
      budgets: {
        'B-01': {
          title: '导入 50 张图',
          limit: '≤90s',
          status: b01.seconds.length > 0 ? 'measured' : 'not-measurable',
          measured: b01.seconds.length > 0 ? `${String(b01Median)}s` : undefined,
          reason:
            b01.seconds.length > 0
              ? undefined
              : 'B-01 用例未产出数字（见 info.b01ImportSeconds 为空的原因）',
          method:
            'applyImport 全链——性能批（站长 2026-10-26 拍板）后导入期只出最小档缩略图，实测即 B-01 规格口径（完整档后台补全不计入）',
          verdict: verdictOf(b01Median, 90),
        },
        'B-02': {
          title: '单图派生',
          limit: '≤2s/张',
          status: b02seconds.length > 0 ? 'measured' : 'not-measurable',
          measured: b02seconds.length > 0 ? `${String(b02Median)}s/张` : undefined,
          reason:
            b02seconds.length > 0
              ? undefined
              : 'B-02 用例未产出数字（见 info.b02Seconds 为空的原因）',
          verdict: b02seconds.length > 0 ? verdictOf(b02Median, 2) : 'not-measurable',
        },
        'B-03': {
          title: '内存峰值（导入 50 张 / 构建 typical 取较高）',
          limit: '≤1GB',
          status: 'measured',
          measured: `${String(b03Peak)}MB`,
          detail: `导入场景峰值 ${String(b03ImportPeak)}MB，构建 typical 中位峰值 ${String(b03BuildPeak)}MB（§2 取较高值）`,
          verdict: verdictOf(b03Peak, 1024),
        },
        'B-04': {
          title: '预览首屏',
          limit: '≤1.5s',
          status: b04.ms.length > 0 ? 'measured' : 'not-measurable',
          measured: b04.ms.length > 0 ? `${String(b04Median)}ms` : undefined,
          reason: b04.ms.length > 0 ? undefined : 'B-04 用例未产出数字（见 info.b04Ms 为空的原因）',
          method:
            'typical 派生就绪 → build --preview → 静态直出 + chromium 新 context 冷导航，navigationStart → DCL + 首屏图片 decode',
          verdict: b04.ms.length > 0 ? verdictOf(b04Median, 1500) : 'not-measurable',
        },
      },
    };

    const target = process.env['PERF_RESULT'];
    if (target !== undefined && target !== '') {
      writeFileSync(target, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    }
    console.log(`PERF_RESULT ${JSON.stringify(result)}`);
    // 预算本身不在这里判红（§3.4）；只要求各项采样有值，避免脚本「跑了但什么也没测」。
    expect(result.info.buildMs).toBeGreaterThan(0);
    expect(result.info.buildRssPeakMb).toBeGreaterThan(0);
    expect(b01.seconds).toHaveLength(RUNS);
    expect(b02seconds).toHaveLength(RUNS);
    expect(b04.ms).toHaveLength(RUNS);
  }, 600_000);
});
