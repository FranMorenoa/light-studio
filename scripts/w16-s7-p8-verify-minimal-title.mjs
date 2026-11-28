#!/usr/bin/env node
/**
 * W16 S7 P8「极简单图大标题页」修复后验收员独立补充核对脚本（review-only，只读保护面）。
 *
 * 与 tests/e2e/w16-s7-p8-visual-layout-repair.spec.ts 相互独立：本脚本由验收员亲自编写，
 * 聚焦 spec 未逐条断言的「图片解码无破图」（img naturalWidth 与背景图格请求状态），
 * 同时复测每页的控制台错误 / 页面脚本错误 / HTTP≥400 / 外网请求 / 字体请求 / 文档横向越界。
 *
 * 覆盖：类一 7 块 × {repaired 样例, repaired-stress 长标题探针} × 3 视口 = 42 页；
 *       邻近对照 5 块（P7 原预览）× 3 视口 = 15 页。
 *
 * 自带静态服务：spawn tests/visual/serve-site.mjs --port <探活空闲口>，收尾自行终止（只杀自己启动的）。
 * 零依赖（node: 内置 + 仓内已装 @playwright/test 的 chromium）；不改 pnpm-lock.yaml。
 *
 * 运行：CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000 PSB_TEST_PORT_BASE=4620 \
 *       node scripts/w16-s7-p8-verify-minimal-title.mjs
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P8_WEB = '/apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair';
const P7_PREVIEWS = '/apps/site-runtime/review-assets/w16-s7-p7-human-review/previews';
const OUT = resolve(
  REPO,
  'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/verify-minimal-title-decode.json',
);

const CLASS1 = [
  'hl-new-51',
  'hl-new-50',
  'hl-new-56',
  'fp-new-08',
  'fp-new-29',
  'fp-new-32',
  'fp-new-34',
];
const NEIGHBORS = ['hl-new-52', 'hl-new-63', 'hl-new-68', 'fp-new-25', 'fp-new-06'];
const VIEWPORTS = [
  { w: 1366, h: 900 },
  { w: 768, h: 900 },
  { w: 390, h: 844 },
];

/** 就绪端口探活（绑定后立即释放）。 */
function probeFree(start) {
  return new Promise((done) => {
    const srv = net.createServer();
    srv.once('error', () => done(false));
    srv.listen(start, '127.0.0.1', () => {
      srv.close(() => done(true));
    });
  });
}

/** 找一个空闲端口（从给定起点向上找，绝不终止他人进程）。 */
async function findFreePort(start) {
  for (let p = start; p < start + 20; p += 1) {
    if (await probeFree(p)) return p;
  }
  throw new Error('探活 20 口均被占，按硬边界不终止他人进程，退出');
}

/** 就绪探测：轮询首页面 200。 */
async function waitReady(origin, readinessPath) {
  const url = `${origin}${readinessPath}`;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* 未就绪，继续轮询 */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`静态服务 30s 未就绪：${url}`);
}

const port = await findFreePort(4631);
const serve = spawn(
  process.execPath,
  ['tests/visual/serve-site.mjs', '--root', REPO.replaceAll('\\', '/'), '--port', String(port)],
  { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] },
);
serve.stdout.on('data', () => {});
serve.stderr.on('data', (chunk) => process.stderr.write(`[serve] ${String(chunk)}`));
const origin = `http://127.0.0.1:${String(port)}`;
await waitReady(origin, `${P8_WEB}/previews/repaired/hl-new-50.html`);

const browser = await chromium.launch();
const results = [];

async function auditPage(label, url, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.w, height: viewport.h } });
  const page = await context.newPage();
  const audit = {
    label,
    url: url.replace(origin, ''),
    viewport: `${String(viewport.w)}x${String(viewport.h)}`,
    consoleErrors: [],
    pageErrors: [],
    httpErrors: [],
    externalRequests: 0,
    fontRequests: 0,
    img: { count: 0, decodedAll: true, srcs: [] },
    bgImageDivs: 0,
    bgImageRequests: { count: 0, bad: [] },
    docOverflowX: 0,
  };
  const originPrefix = `${origin}/`;
  const bgUrls = new Set();
  page.on('console', (msg) => {
    if (msg.type() === 'error') audit.consoleErrors.push(msg.text().slice(0, 200));
  });
  page.on('pageerror', (err) => audit.pageErrors.push(String(err.message).slice(0, 200)));
  page.on('response', (res) => {
    if (res.status() >= 400) audit.httpErrors.push(`${String(res.status())} ${res.url()}`);
  });
  page.on('request', (req) => {
    const target = req.url();
    if (!target.startsWith(originPrefix)) audit.externalRequests += 1;
    if (req.resourceType() === 'font') audit.fontRequests += 1;
    if (bgUrls.has(target)) audit.bgImageRequests.count += 1;
  });
  await page.route('**/*', async (route) => {
    if (!route.request().url().startsWith(originPrefix)) {
      audit.externalRequests += 1;
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.goto(url, { waitUntil: 'load', timeout: 20_000 });
  await page.evaluate(async () => {
    const step = Math.max(320, Math.round(window.innerHeight * 0.8));
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 50));
    }
    window.scrollTo(0, document.body.scrollHeight);
    await new Promise((r) => setTimeout(r, 100));
    window.scrollTo(0, 0);
    await Promise.all(
      Array.from(document.images).map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((done) => {
              img.addEventListener('load', () => done(), { once: true });
              img.addEventListener('error', () => done(), { once: true });
            }),
      ),
    );
  });
  const probe = await page.evaluate(() => {
    const doc = document.scrollingElement;
    const imgs = Array.from(document.images);
    const bgDivs = Array.from(document.querySelectorAll('body *')).filter((el) => {
      const cs = getComputedStyle(el);
      return cs.backgroundImage !== 'none' && cs.backgroundImage !== '';
    });
    return {
      docOverflowX: doc === null ? -1 : doc.scrollWidth - doc.clientWidth,
      imgCount: imgs.length,
      imgDecodedAll: imgs.every((img) => img.naturalWidth > 0),
      imgSrcs: imgs.map((img) => img.getAttribute('src') ?? ''),
      bgDivCount: bgDivs.length,
      bgUrls: bgDivs.map((el) => getComputedStyle(el).backgroundImage.slice(0, 300)),
    };
  });
  audit.docOverflowX = probe.docOverflowX;
  audit.img.count = probe.imgCount;
  audit.img.decodedAll = probe.imgDecodedAll;
  audit.img.srcs = probe.imgSrcs;
  audit.bgImageDivs = probe.bgDivCount;
  for (const raw of probe.bgUrls) {
    const match = raw.match(/url\("?([^")]+)"?\)/);
    if (match === null) continue;
    let abs = match[1];
    if (!abs.startsWith('http')) {
      const pagePath = new URL(page.url()).pathname;
      const dir = pagePath.slice(0, pagePath.lastIndexOf('/') + 1);
      abs = new URL(abs, `http://x${dir}`).pathname;
    } else {
      abs = new URL(abs).pathname;
    }
    bgUrls.add(`${origin}${abs}`);
    void fetch(`${origin}${abs}`).then((res) => {
      if (res.status >= 400) audit.bgImageRequests.bad.push(`${String(res.status)} ${abs}`);
    });
  }
  await context.close();
  results.push(audit);
}

for (const blockId of CLASS1) {
  for (const kind of ['repaired', 'stress']) {
    const suffix = kind === 'repaired' ? '' : '-stress';
    for (const viewport of VIEWPORTS) {
      await auditPage(
        `${blockId}${suffix}`,
        `${origin}${P8_WEB}/previews/repaired/${blockId}${suffix}.html`,
        viewport,
      );
    }
  }
}
for (const blockId of NEIGHBORS) {
  for (const viewport of VIEWPORTS) {
    await auditPage(
      `neighbor:${blockId}`,
      `${origin}${P7_PREVIEWS}/${blockId}-derived.html`,
      viewport,
    );
  }
}

await browser.close();
serve.kill();

const bad = results.filter(
  (r) =>
    r.consoleErrors.length > 0 ||
    r.pageErrors.length > 0 ||
    r.httpErrors.length > 0 ||
    r.externalRequests > 0 ||
    r.fontRequests > 0 ||
    r.docOverflowX > 0 ||
    !r.img.decodedAll ||
    r.bgImageRequests.bad.length > 0,
);
const summary = {
  pages: results.length,
  badPages: bad.length,
  totals: {
    consoleErrors: results.reduce((n, r) => n + r.consoleErrors.length, 0),
    pageErrors: results.reduce((n, r) => n + r.pageErrors.length, 0),
    httpErrors: results.reduce((n, r) => n + r.httpErrors.length, 0),
    externalRequests: results.reduce((n, r) => n + r.externalRequests, 0),
    fontRequests: results.reduce((n, r) => n + r.fontRequests, 0),
    imgNonDecodedPages: results.filter((r) => !r.img.decodedAll).length,
    bgImageBadUrls: results.reduce((n, r) => n + r.bgImageRequests.bad.length, 0),
    docOverflowPages: results.filter((r) => r.docOverflowX > 0).length,
  },
  bad,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ summary, results }, null, 2) + '\n', 'utf8');
console.log(JSON.stringify(summary, null, 2));
process.exit(bad.length === 0 ? 0 : 1);
