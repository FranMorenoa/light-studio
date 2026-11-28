/**
 * P8「椭圆渐变遮挡」类真实浏览器复现脚本（只读取证，不改产品代码）。
 *
 * 用法：node scripts/w16-s7-p8-repro-ellipse.mjs
 * 前置：node tests/visual/serve-site.mjs --root <仓根> --port 4629 已在跑。
 *
 * 对每个候选：
 *  - 用 P7 树里已渲染的 -derived.html 预览页（只读，不新建自渲副本）；
 *  - 1366x900 / 768x900 / 390x844 三视口各截一张 before 图；
 *  - 1366x900 再截一张「注入 CSS 移除遮挡层」的对照图（-stripped，运行时注入，不落盘到保护面）；
 *  - 记录 console / pageerror / 网络请求（拦截非 127.0.0.1 与字体请求并计数）；
 *  - DOM 测量：mask 层、渐变层、镜像层的计算样式与矩形，遮挡层与照片层几何关系，elementFromPoint 中心命中。
 * 输出：截图到 review-assets/w16-s7-p8-visual-layout-repair/screenshots/before/，
 *       测量 JSON 到 evidence/repro-ellipse-measurements.json。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const outShots = join(
  repoRoot,
  'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/screenshots/before',
);
const outEvidence = join(
  repoRoot,
  'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence',
);

const BASE = 'http://127.0.0.1:4629';
const PREVIEWS = 'apps/site-runtime/review-assets/w16-s7-p7-human-review/previews';

/** 候选清单（对象 ID → 预览页文件名；预览页均实测存在于 P7 只读树）。 */
const CANDIDATES = [
  { id: 'fp-new-28', page: 'fp-new-28-derived.html' },
  { id: 'fp-new-30', page: 'fp-new-30-derived.html' },
  { id: 'fp-new-24', page: 'fp-new-24-derived.html' },
  { id: 'fp-new-05', page: 'fp-new-05-derived.html' },
  { id: 'fp-new-10', page: 'fp-new-10-derived.html' },
  { id: 'fp-new-19', page: 'fp-new-19-derived.html' },
];

const VIEWPORTS = [
  [1366, 900],
  [768, 900],
  [390, 844],
];

/** 页内统一测量：遮挡层（mask / 渐变 / 镜像）、照片层几何、中心命中。 */
function measureScript() {
  const isOccluder = (cs) => {
    if (cs.maskImage !== 'none') return 'mask';
    if (cs.position === 'absolute' && cs.backgroundImage.includes('gradient(')) return 'gradient';
    if (cs.transform !== 'none' && /matrix\(/.test(cs.transform)) {
      const m = cs.transform.match(/matrix\(([^)]+)\)/);
      if (m) {
        const parts = m[1].split(',').map((s) => Number(s.trim()));
        if (parts[0] < 0) return 'mirror';
      }
    }
    return null;
  };
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.x),
      y: Math.round(r.y),
      w: Math.round(r.width),
      h: Math.round(r.height),
    };
  };
  const occluders = [];
  const photos = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    const kind = isOccluder(cs);
    const hasBgImage = cs.backgroundImage.includes('url(');
    if (kind || hasBgImage) {
      const rec = {
        kind: kind ?? 'photo',
        tag: el.tagName.toLowerCase(),
        cls: (el.getAttribute('class') || '').slice(0, 160),
        rect: rectOf(el),
        zIndex: cs.zIndex,
        position: cs.position,
        opacity: cs.opacity,
      };
      if (kind === 'mask') rec.maskImage = cs.maskImage.slice(0, 260);
      if (kind === 'gradient') rec.backgroundImage = cs.backgroundImage.slice(0, 300);
      if (kind === 'mirror') rec.transform = cs.transform;
      if (hasBgImage) rec.photoBackground = cs.backgroundImage.slice(0, 120);
      if (cs.mixBlendMode !== 'normal') rec.mixBlendMode = cs.mixBlendMode;
      (kind ? occluders : photos).push(rec);
    }
  }
  const hitPoints = [
    [0.5, 0.5],
    [0.5, 0.25],
    [0.5, 0.75],
    [0.15, 0.5],
    [0.85, 0.5],
  ].map(([fx, fy]) => {
    const x = Math.round(innerWidth * fx);
    const y = Math.round(innerHeight * fy);
    const el = document.elementFromPoint(x, y);
    return {
      x,
      y,
      hit: el
        ? {
            tag: el.tagName.toLowerCase(),
            cls: (el.getAttribute('class') || '').slice(0, 120),
            bg: getComputedStyle(el).backgroundImage.slice(0, 200),
            mask: getComputedStyle(el).maskImage.slice(0, 200),
          }
        : null,
    };
  });
  return {
    occluders,
    photos,
    hitPoints,
    docSize: { w: document.documentElement.clientWidth, h: document.documentElement.scrollHeight },
  };
}

/** 运行时注入：隐藏遮挡层，用于 A/B 对照截图（不写任何文件）。 */
const stripScript = () => {
  let stripped = 0;
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.maskImage !== 'none') {
      el.style.maskImage = 'none';
      el.style.webkitMaskImage = 'none';
      stripped += 1;
      continue;
    }
    if (cs.position === 'absolute' && cs.backgroundImage.includes('gradient(')) {
      el.style.display = 'none';
      stripped += 1;
      continue;
    }
    const m = cs.transform.match(/matrix\(([^)]+)\)/);
    if (m) {
      const parts = m[1].split(',').map((s) => Number(s.trim()));
      if (parts[0] < 0) {
        el.style.transform = 'none';
        stripped += 1;
      }
    }
  }
  return stripped;
};

async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = Math.round(innerHeight * 0.8);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 150));
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => setTimeout(r, 300));
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(400);
}

async function waitAssets(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const imgs = [...document.images];
    await Promise.all(
      imgs.map((img) =>
        img.complete ? null : new Promise((r) => ((img.onload = r), (img.onerror = r))),
      ),
    );
  });
  await page.waitForTimeout(250);
}

const report = { base: BASE, startedAt: new Date().toISOString(), candidates: [] };

const browser = await chromium.launch({ headless: true });
try {
  for (const cand of CANDIDATES) {
    const entry = {
      id: cand.id,
      url: `${BASE}/${PREVIEWS}/${cand.page}`,
      viewports: [],
      consoleErrors: [],
      pageErrors: [],
      externalRequests: [],
      fontRequests: [],
      totalRequests: 0,
      strippedCount: null,
    };
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    // 拦截一切非本机请求并计数；字体请求单独计数。只记录，不改变本机请求。
    await context.route('**/*', (route) => {
      const url = route.request().url();
      let host;
      try {
        host = new URL(url).hostname;
      } catch {
        host = '(unparsed)';
      }
      entry.totalRequests += 1;
      const type = route.request().resourceType();
      if (host !== '127.0.0.1') {
        entry.externalRequests.push({ url, type });
        return route.abort();
      }
      if (type === 'font' || /\.(woff2?|ttf|otf|eot)(\?|$)/i.test(url)) {
        entry.fontRequests.push({ url, type });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') entry.consoleErrors.push(msg.text().slice(0, 300));
    });
    page.on('pageerror', (err) => entry.pageErrors.push(String(err).slice(0, 300)));

    await page.goto(entry.url, { waitUntil: 'networkidle', timeout: 20_000 });
    await waitAssets(page);
    await scrollThrough(page);

    const measurement = await page.evaluate(measureScript);
    entry.measurement = measurement;

    for (const [w, h] of VIEWPORTS) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      const file = join(outShots, `${cand.id}-${w}x${h}.png`);
      await page.screenshot({ path: file });
      entry.viewports.push({ viewport: `${w}x${h}`, screenshot: file });
    }

    await context.close();

    // 1366x900 的去遮挡层 A/B 对照：独立一轮（运行时注入，不落盘到保护面），
    // 计数与主轮分开记录，避免混入口径。
    const strippedContext = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await strippedContext.route('**/*', (route) => {
      const url = route.request().url();
      let host;
      try {
        host = new URL(url).hostname;
      } catch {
        host = '(unparsed)';
      }
      if (host !== '127.0.0.1') return route.abort();
      return route.continue();
    });
    const strippedPage = await strippedContext.newPage();
    await strippedPage.goto(entry.url, { waitUntil: 'networkidle', timeout: 20_000 });
    await waitAssets(strippedPage);
    await scrollThrough(strippedPage);
    entry.strippedCount = await strippedPage.evaluate(stripScript);
    await strippedPage.waitForTimeout(250);
    const strippedFile = join(outShots, `${cand.id}-1366x900-stripped.png`);
    await strippedPage.screenshot({ path: strippedFile });
    entry.strippedScreenshot = strippedFile;
    await strippedContext.close();
    report.candidates.push(entry);
    console.log(
      `done: ${cand.id} (external=${entry.externalRequests.length}, fonts=${entry.fontRequests.length}, consoleErrors=${entry.consoleErrors.length}, stripped=${entry.strippedCount})`,
    );
  }
} finally {
  await browser.close();
}

await mkdir(outEvidence, { recursive: true });
const jsonPath = join(outEvidence, 'repro-ellipse-measurements.json');
report.finishedAt = new Date().toISOString();
await writeFile(jsonPath, JSON.stringify(report, null, 2), 'utf8');
console.log(`measurements: ${jsonPath}`);
