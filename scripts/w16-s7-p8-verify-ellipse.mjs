#!/usr/bin/env node
/**
 * W16 S7 P8「椭圆渐变遮挡」类修复后验收脚本（verify-only，验收员独立复核）。
 *
 * 与实施者相互独立：真实 Chromium（Playwright chromium-1248）访问 P8 previews/repaired/
 * 修复后派生页与 P7 邻近对照页，逐对象三视口截图落 screenshots/after/<id>-<WxH>.png，
 * 同时收集网络/控制台审计与 DOM 探针（渐变层清零、镜像清零、照片层 mask=none、
 * 邻近线性遮罩未误伤），结果写 evidence/verify-ellipse-measurements.json。
 *
 * 断言口径与 tests/e2e/w16-s7-p8-visual-layout-repair.spec.ts 的 RC-3 系列一致；
 * 本脚本不覆盖 after/asis/ 内实施者既有截图（验收截图按执行令落 after/ 直层）。
 *
 * 运行：node scripts/w16-s7-p8-verify-ellipse.mjs
 * 端口：4629 起探活（BUSY 则 4630/4631），只由本脚本拉起并只终止自己拉起的子进程。
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P8_WEB = '/apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair';
const P7_PREVIEWS = '/apps/site-runtime/review-assets/w16-s7-p7-human-review/previews';
const AFTER_DIR = join(REPO, P8_WEB.replace(/^\//, ''), 'screenshots', 'after');
const EVIDENCE_DIR = join(REPO, P8_WEB.replace(/^\//, ''), 'evidence');
const PORTS = [4629, 4630, 4631];

const OBJECTS = ['fp-new-28', 'fp-new-30', 'fp-new-24', 'fp-new-10', 'fp-new-19', 'fp-new-05'];
const RC3A = ['fp-new-28', 'fp-new-30'];
const RC3B = ['fp-new-24', 'fp-new-10', 'fp-new-19', 'fp-new-05'];
const NEIGHBORS = ['fp-new-07', 'fp-new-09', 'fp-new-12'];
const VIEWPORTS = [
  { w: 1366, h: 900 },
  { w: 768, h: 900 },
  { w: 390, h: 844 },
];
const NEIGHBOR_VIEWPORTS = [
  { w: 1366, h: 900 },
  { w: 390, h: 844 },
];

/* ---------- 端口探活 + 服务拉起（只终止自己拉起的进程） ---------- */

async function probeFree(port) {
  const net = await import('node:net');
  return new Promise((done) => {
    const server = new net.default.createServer();
    server.once('error', () => done(false));
    server.listen(port, '127.0.0.1', () => {
      server.close();
      done(true);
    });
  });
}

async function startServer() {
  let port = 0;
  const log = [];
  for (const candidate of PORTS) {
    const free = await probeFree(candidate);
    log.push(`${String(candidate)}=${free ? 'FREE' : 'BUSY'}`);
    if (free) {
      port = candidate;
      break;
    }
  }
  if (port === 0) throw new Error(`4629-4631 全被占（${log.join(' ')}）；不终止他人进程，中止`);
  console.log(`[verify-ellipse] 端口探活：${log.join(' → ')}，采用 ${String(port)}`);
  const child = spawn(
    process.execPath,
    ['tests/visual/serve-site.mjs', '--root', REPO, '--port', String(port)],
    { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  child.stdout.on('data', () => {});
  child.stderr.on('data', (chunk) => process.stderr.write(`[serve-site] ${chunk}`));
  const origin = `http://127.0.0.1:${String(port)}`;
  const readiness = `${origin}${P7_PREVIEWS}/hl-new-51-derived.html`;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const res = await fetch(readiness);
      if (res.ok) return { child, origin };
    } catch {
      /* 未就绪，继续等 */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error('静态服务 10s 内未就绪');
}

/* ---------- 页面加载（拦外网、审计、滚动触发、等待资源） ---------- */

async function load(page, url, viewport, origin) {
  const audit = {
    consoleErrors: [],
    pageErrors: [],
    httpErrors: [],
    externalBlocked: 0,
    fontRequests: 0,
    requests: 0,
  };
  await page.setViewportSize({ width: viewport.w, height: viewport.h });
  const onConsole = (msg) => {
    if (msg.type() === 'error') audit.consoleErrors.push(msg.text().slice(0, 200));
  };
  const onPageError = (err) => audit.pageErrors.push(String(err.message).slice(0, 200));
  const onResponse = (res) => {
    audit.requests += 1;
    if (res.status() >= 400) audit.httpErrors.push(`${String(res.status())} ${res.url()}`);
  };
  const onRequest = (req) => {
    if (!req.url().startsWith(`${origin}/`)) audit.externalBlocked += 1;
    if (req.resourceType() === 'font') audit.fontRequests += 1;
  };
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);
  page.on('request', onRequest);
  await page.route('**/*', async (route) => {
    const target = route.request().url();
    if (!target.startsWith(`${origin}/`)) {
      audit.externalBlocked += 1;
      await route.abort();
      return;
    }
    await route.continue();
  });
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 20_000 });
    await page.evaluate(async () => {
      const step = Math.max(320, Math.round(window.innerHeight * 0.8));
      for (let y = 0; y <= document.body.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 40));
      }
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 80));
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        const overflowX = getComputedStyle(el).overflowX;
        if (
          el.scrollWidth > el.clientWidth + 4 &&
          (overflowX === 'auto' || overflowX === 'scroll')
        ) {
          el.scrollLeft = el.scrollWidth;
          await new Promise((r) => setTimeout(r, 40));
        }
      }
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
    await page.waitForTimeout(400);
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    page.off('response', onResponse);
    page.off('request', onRequest);
    await page.unroute('**/*');
  }
  return audit;
}

/* ---------- DOM 探针 ---------- */

async function docOverflow(page) {
  return page.evaluate(() => {
    const doc = document.scrollingElement;
    return doc === null ? null : { doc: doc.scrollWidth - doc.clientWidth };
  });
}

async function probeRc3a(page, id) {
  return page.evaluate((blockId) => {
    const scope = `[data-psb-instance="w16s3-${blockId}"]`;
    const gradients = document.querySelectorAll(`${scope} [class*="bg-gradient-to-"]`);
    const radial = document.querySelectorAll(`${scope} [class*="radial-gradient"]`);
    const scaleX = document.querySelectorAll(`${scope} [class*="scale-x-"]`);
    let mirrored = 0;
    for (const el of Array.from(document.querySelectorAll(`${scope} *`))) {
      if (getComputedStyle(el).getPropertyValue('transform').includes('matrix(-1')) mirrored += 1;
    }
    const photos = Array.from(
      document.querySelectorAll(`${scope} [style*="background-image"]`),
    ).map((el) => {
      const rect = el.getBoundingClientRect();
      return {
        bg: getComputedStyle(el).backgroundImage.slice(0, 120),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
    });
    return {
      gradients: gradients.length,
      radial: radial.length,
      scaleX: scaleX.length,
      mirrored,
      photos,
    };
  }, id);
}

async function probeRc3b(page, id) {
  return page.evaluate((blockId) => {
    const scope = `[data-psb-instance="w16s3-${blockId}"]`;
    const photo = document.querySelector(`${scope} [style*="background-image"]`);
    if (photo === null) throw new Error('照片层缺失');
    const cs = getComputedStyle(photo);
    const ring = document.querySelector(`${scope} [class*="circle_at_center"]`);
    return {
      mask: cs.getPropertyValue('mask-image').trim(),
      webkitMask: cs.getPropertyValue('-webkit-mask-image').trim(),
      ringMask:
        ring === null ? 'absent' : getComputedStyle(ring).getPropertyValue('mask-image').trim(),
      labelHits: (document.body.innerHTML ?? '').match(/MASK: ELLIPSE_CENTER/g)?.length ?? 0,
    };
  }, id);
}

async function probeNeighborMask(page, id) {
  return page.evaluate((blockId) => {
    const photo = document.querySelector(
      `[data-psb-instance="w16s3-${blockId}"] [style*="background-image"]`,
    );
    if (photo === null) throw new Error('照片层缺失');
    const cs = getComputedStyle(photo);
    return {
      mask: cs.getPropertyValue('mask-image').trim(),
      webkitMask: cs.getPropertyValue('-webkit-mask-image').trim(),
    };
  }, id);
}

/* ---------- 主流程 ---------- */

const failures = [];
const results = {
  port: 0,
  objects: {},
  neighbors: {},
  generatedAtBasis: 'HEAD ef29e08 derived --verify EXIT=0',
};
const record = (ok, label, detail) => {
  if (!ok) failures.push(`${label}：${detail}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail === undefined ? '' : ` — ${detail}`}`);
};

const { child, origin } = await startServer();
results.port = Number(new URL(origin).port);
let browser;
try {
  const require = createRequire(join(REPO, 'package.json'));
  const { chromium } = require('@playwright/test');
  browser = await chromium.launch();
  const context = await browser.newContext({ locale: 'zh-CN' });
  const page = await context.newPage();
  mkdirSync(AFTER_DIR, { recursive: true });
  mkdirSync(EVIDENCE_DIR, { recursive: true });

  for (const id of OBJECTS) {
    const isA = RC3A.includes(id);
    const isB = RC3B.includes(id);
    const viewports = isA || isB ? VIEWPORTS : VIEWPORTS;
    for (const viewport of viewports) {
      const tag = `${String(viewport.w)}x${String(viewport.h)}`;
      const url = `${origin}${P8_WEB}/previews/repaired/${id}.html`;
      const audit = await load(page, url, viewport, origin);
      const overflow = await docOverflow(page);
      const entry = { viewport: tag, url, audit, overflow };
      record(
        audit.consoleErrors.length === 0,
        `${id}@${tag} 控制台错误 0`,
        JSON.stringify(audit.consoleErrors),
      );
      record(
        audit.pageErrors.length === 0,
        `${id}@${tag} 页面脚本错误 0`,
        JSON.stringify(audit.pageErrors),
      );
      record(
        audit.httpErrors.length === 0,
        `${id}@${tag} HTTP>=400 0`,
        JSON.stringify(audit.httpErrors),
      );
      record(audit.externalBlocked === 0, `${id}@${tag} 外网请求 0`, String(audit.externalBlocked));
      record(audit.fontRequests === 0, `${id}@${tag} 字体请求 0`, String(audit.fontRequests));
      record(
        overflow !== null && overflow.doc <= 0,
        `${id}@${tag} 文档横向溢出<=0`,
        JSON.stringify(overflow),
      );
      if (isA) {
        const probe = await probeRc3a(page, id);
        entry.probe = probe;
        record(probe.gradients === 0, `${id}@${tag} 前景渐变叠加层清零`, String(probe.gradients));
        record(probe.radial === 0, `${id}@${tag} 椭圆径向渐变层清零`, String(probe.radial));
        record(
          probe.photos.length === 2,
          `${id}@${tag} 两个照片层保留`,
          String(probe.photos.length),
        );
        for (const photo of probe.photos) {
          record(
            photo.bg.includes('sample-images') && photo.width > 0 && photo.height > 0,
            `${id}@${tag} 照片层本地图且盒>0`,
            `${photo.width}x${photo.height}`,
          );
        }
        if (id === 'fp-new-30') {
          record(probe.scaleX === 0, `${id}@${tag} scale-x 镜像类清零`, String(probe.scaleX));
          record(probe.mirrored === 0, `${id}@${tag} matrix(-1) 镜像清零`, String(probe.mirrored));
        }
      } else if (isB) {
        const probe = await probeRc3b(page, id);
        entry.probe = probe;
        record(
          probe.mask === 'none',
          `${id}@${tag} 照片层 mask-image=none`,
          probe.mask.slice(0, 60),
        );
        record(
          probe.webkitMask === 'none',
          `${id}@${tag} 照片层 -webkit-mask-image=none`,
          probe.webkitMask.slice(0, 60),
        );
        if (id === 'fp-new-05') {
          record(
            probe.ringMask !== 'none' && probe.ringMask !== 'absent',
            `${id}@${tag} 圆环装饰 mask 保留`,
            probe.ringMask.slice(0, 60),
          );
          record(probe.labelHits === 0, `${id}@${tag} 失实标签清零`, String(probe.labelHits));
        }
      }
      const shotPath = join(AFTER_DIR, `${id}-${tag}.png`);
      await page.screenshot({ path: shotPath });
      entry.screenshot = shotPath;
      results.objects[`${id}-${tag}`] = entry;
    }
  }

  for (const id of NEIGHBORS) {
    for (const viewport of NEIGHBOR_VIEWPORTS) {
      const tag = `${String(viewport.w)}x${String(viewport.h)}`;
      const url = `${origin}${P7_PREVIEWS}/${id}-derived.html`;
      const audit = await load(page, url, viewport, origin);
      const overflow = await docOverflow(page);
      const mask = await probeNeighborMask(page, id);
      const entry = { viewport: tag, url, audit, overflow, probe: mask };
      record(
        audit.consoleErrors.length === 0,
        `对照 ${id}@${tag} 控制台错误 0`,
        JSON.stringify(audit.consoleErrors),
      );
      record(
        audit.pageErrors.length === 0,
        `对照 ${id}@${tag} 页面脚本错误 0`,
        JSON.stringify(audit.pageErrors),
      );
      record(
        audit.httpErrors.length === 0,
        `对照 ${id}@${tag} HTTP>=400 0`,
        JSON.stringify(audit.httpErrors),
      );
      record(
        audit.externalBlocked === 0,
        `对照 ${id}@${tag} 外网请求 0`,
        String(audit.externalBlocked),
      );
      record(audit.fontRequests === 0, `对照 ${id}@${tag} 字体请求 0`, String(audit.fontRequests));
      record(
        overflow !== null && overflow.doc <= 0,
        `对照 ${id}@${tag} 文档横向溢出<=0`,
        JSON.stringify(overflow),
      );
      record(
        !(mask.mask === 'none' && mask.webkitMask === 'none'),
        `对照 ${id}@${tag} 线性遮罩未被误伤（非 none）`,
        `${mask.mask.slice(0, 40)} / ${mask.webkitMask.slice(0, 40)}`,
      );
      const shotPath = join(AFTER_DIR, `${id}-${tag}.png`);
      await page.screenshot({ path: shotPath });
      entry.screenshot = shotPath;
      results.neighbors[`${id}-${tag}`] = entry;
    }
  }
  await context.close();
} finally {
  if (browser !== undefined) await browser.close();
  child.kill();
  await new Promise((r) => setTimeout(r, 300));
}

writeFileSync(
  join(EVIDENCE_DIR, 'verify-ellipse-measurements.json'),
  `${JSON.stringify(results, null, 2)}\n`,
);
console.log(`[verify-ellipse] 测量 JSON 已写 evidence/verify-ellipse-measurements.json`);
console.log(
  `[verify-ellipse] 断言 ${failures.length === 0 ? '全部通过' : `失败 ${String(failures.length)} 项`}`,
);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
