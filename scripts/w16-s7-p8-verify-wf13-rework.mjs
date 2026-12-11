/**
 * W16 S7 P8「wf-old-13 返工」修复后验收脚本（只读被测对象 + 全部新建产物，绝不覆盖）。
 *
 * 背景：r1 修复曾因拼接 keepCloses:0 吞掉簇收口标签，5 簇嵌套、横滚塌成单列
 * （verify-waterfall §5 不通过项）。r2 修正 keepCloses:1 并重建派生层后，本脚本以
 * 真实浏览器复核：横滚容器可滚、簇并列不嵌套、簇宽 480、每簇 1 img、页面零横向溢出，
 * 另加两个邻近修复块（wf-old-01、wf-old-15，本轮返工未触碰其产物）的回归核对。
 *
 * 用法：先起服务 node tests/visual/serve-site.mjs --root <仓根> --port 4629，
 * 再 node scripts/w16-s7-p8-verify-wf13-rework.mjs（BASE 可用环境变量覆盖）。
 *
 * 产出（全部新建，任何目标文件已存在则直接失败）：
 *  - screenshots/after/wf-old-13-rework-<宽x高>.png ×3
 *  - screenshots/after/wf-old-13-rework-neighbor-<邻近块>-1366x900.png ×2
 *  - evidence/verify-wf13-rework-metrics.json
 */
import { mkdir, writeFile, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.VERIFY_BASE ?? 'http://127.0.0.1:4629';
const OUT = path.join(REPO, 'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair');
const AFTER = path.join(OUT, 'screenshots', 'after');
const EVID = path.join(OUT, 'evidence');
const REPAIRED = `${BASE}/apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/previews/repaired`;

const VIEWPORTS = [
  [1366, 900],
  [768, 900],
  [390, 844],
];
const NEIGHBORS = ['wf-old-01', 'wf-old-15'];

/** 目标文件存在即抛错——本轮全部新建，绝不覆盖旧文件。 */
async function assertNotExists(file) {
  try {
    await access(file, constants.F_OK);
    throw new Error(`目标文件已存在，拒绝覆盖：${file}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

await mkdir(AFTER, { recursive: true });
await mkdir(EVID, { recursive: true });

const browser = await chromium.launch();
const results = { measuredAt: 'r2-rework', base: BASE, wfOld13: [], neighbors: [] };

try {
  for (const [w, h] of VIEWPORTS) {
    const shot = path.join(AFTER, `wf-old-13-rework-${String(w)}x${String(h)}.png`);
    await assertNotExists(shot);
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const audit = {
      consoleErrors: [],
      pageErrors: [],
      httpErrors: [],
      external: 0,
      fontRequests: 0,
    };
    page.on('console', (m) => {
      if (m.type() === 'error') audit.consoleErrors.push(m.text().slice(0, 200));
    });
    page.on('pageerror', (e) => audit.pageErrors.push(String(e.message).slice(0, 200)));
    page.on('response', (r) => {
      if (r.status() >= 400) audit.httpErrors.push(`${String(r.status())} ${r.url()}`);
    });
    page.on('request', (q) => {
      if (!q.url().startsWith(`${BASE}/`)) audit.external += 1;
      if (q.resourceType() === 'font') audit.fontRequests += 1;
    });
    await page.goto(`${REPAIRED}/wf-old-13.html`, { waitUntil: 'networkidle' });
    // 滚动到底与横滚容器右端，触发懒加载/解码
    await page.evaluate(async () => {
      const sc = document.querySelector('#w16s3-wf-old-13--scroll-container');
      if (sc instanceof HTMLElement) sc.scrollLeft = sc.scrollWidth;
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 400));
      window.scrollTo(0, 0);
      if (sc instanceof HTMLElement) sc.scrollLeft = 0;
    });
    const imgs = await page.evaluate(() =>
      [...document.images].map((im) => ({
        src: (im.currentSrc || im.src).split('/').pop(),
        complete: im.complete,
        naturalWidth: im.naturalWidth,
      })),
    );
    const structure = await page.evaluate(() => {
      const doc = document.documentElement;
      const sc = document.querySelector('#w16s3-wf-old-13--scroll-container');
      const clusters = [
        ...document.querySelectorAll('[data-psb-instance="w16s3-wf-old-13"]'),
      ].filter((el) => (el.getAttribute('class') ?? '').includes('w-[480px]'));
      const nested = clusters.some((a) => clusters.some((b) => a !== b && a.contains(b)));
      const parents = clusters.map((c) =>
        (c.parentElement?.getAttribute('class') ?? '').slice(0, 60),
      );
      return {
        hPageOverflowPx: doc.scrollWidth - doc.clientWidth,
        scrollerFound: sc !== null,
        scrollerOverflowX: sc === null ? '' : getComputedStyle(sc).overflowX,
        scrollerScrollable: sc instanceof HTMLElement && sc.scrollWidth > sc.clientWidth,
        scrollerScrollWidth: sc instanceof HTMLElement ? sc.scrollWidth : 0,
        scrollerClientWidth: sc instanceof HTMLElement ? sc.clientWidth : 0,
        clusterCount: clusters.length,
        clusterNested: nested,
        clusterWidths: clusters.map((c) => c.offsetWidth),
        imgsPerCluster: clusters.map((c) => c.querySelectorAll('img').length),
        clusterParents: parents,
        probeDenseStream: document.body.textContent?.includes('INDEX: DENSE STREAM') ?? false,
        probeNo72: !(document.body.textContent?.includes('72 EXPOSURES') ?? true),
      };
    });
    const broken = imgs.filter((im) => !im.complete || im.naturalWidth === 0);
    await page.screenshot({ path: shot, fullPage: true });
    results.wfOld13.push({
      viewport: [w, h],
      screenshot: shot,
      imgTotal: imgs.length,
      imgUniqueSrc: new Set(imgs.map((im) => im.src)).size,
      imgBroken: broken,
      ...structure,
      ...audit,
    });
    await page.close();
  }

  for (const id of NEIGHBORS) {
    const shot = path.join(AFTER, `wf-old-13-rework-neighbor-${id}-1366x900.png`);
    await assertNotExists(shot);
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    const audit = { consoleErrors: [], pageErrors: [], httpErrors: [], external: 0 };
    page.on('console', (m) => {
      if (m.type() === 'error') audit.consoleErrors.push(m.text().slice(0, 200));
    });
    page.on('pageerror', (e) => audit.pageErrors.push(String(e.message).slice(0, 200)));
    page.on('response', (r) => {
      if (r.status() >= 400) audit.httpErrors.push(`${String(r.status())} ${r.url()}`);
    });
    page.on('request', (q) => {
      if (!q.url().startsWith(`${BASE}/`)) audit.external += 1;
    });
    await page.goto(`${REPAIRED}/${id}.html`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 400));
      window.scrollTo(0, 0);
    });
    const imgs = await page.evaluate(() =>
      [...document.images].map((im) => ({
        src: (im.currentSrc || im.src).split('/').pop(),
        complete: im.complete,
        naturalWidth: im.naturalWidth,
      })),
    );
    const broken = imgs.filter((im) => !im.complete || im.naturalWidth === 0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    await page.screenshot({ path: shot, fullPage: true });
    results.neighbors.push({
      id,
      screenshot: shot,
      imgTotal: imgs.length,
      imgBroken: broken,
      hPageOverflowPx: overflow,
      ...audit,
    });
    await page.close();
  }
} finally {
  await browser.close();
}

const metricsPath = path.join(EVID, 'verify-wf13-rework-metrics.json');
await assertNotExists(metricsPath);
await writeFile(metricsPath, JSON.stringify(results, null, 2), 'utf8');

// 简要判定（不替代目视核对）：wf-old-13 结构七项 + 邻近零错误零破图零横向溢出
const wf = results.wfOld13;
const structuralOk = wf.every(
  (r) =>
    r.scrollerFound &&
    r.scrollerOverflowX === 'auto' &&
    r.scrollerScrollable &&
    r.clusterCount === 5 &&
    !r.clusterNested &&
    r.clusterWidths.every((x) => x === 480) &&
    r.imgsPerCluster.every((x) => x === 1) &&
    r.hPageOverflowPx === 0 &&
    r.imgBroken.length === 0 &&
    r.consoleErrors.length === 0 &&
    r.httpErrors.length === 0 &&
    r.external === 0 &&
    r.fontRequests === 0,
);
const neighborsOk = results.neighbors.every(
  (r) =>
    r.imgBroken.length === 0 &&
    r.hPageOverflowPx === 0 &&
    r.consoleErrors.length === 0 &&
    r.httpErrors.length === 0 &&
    r.external === 0,
);
console.log(`metrics → ${metricsPath}`);
console.log(`wf-old-13 结构与网络核对：${structuralOk ? 'PASS' : 'FAIL'}`);
console.log(`邻近回归（${NEIGHBORS.join('/')}）：${neighborsOk ? 'PASS' : 'FAIL'}`);
if (!structuralOk || !neighborsOk) process.exit(1);
