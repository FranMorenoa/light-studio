/**
 * W16-S7-P8「瀑布流照片展列」真实浏览器复现脚本（只读取证，不改产品代码）。
 *
 * 用法：node scripts/w16-s7-p8-repro-waterfall.mjs
 * 前置：tests/visual/serve-site.mjs --root <仓根> --port 4630 已在后台运行。
 *
 * 产出（全部新建，任何目标文件已存在则直接失败，绝不覆盖）：
 *  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/screenshots/before/<页>-<宽x高>.png
 *  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/previews/wf-old-02-selfrender-5items.html
 *  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/repro-waterfall-metrics.json
 */
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.REPRO_BASE ?? 'http://127.0.0.1:4630';
const OUT = path.join(REPO, 'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair');
const SHOTS = path.join(OUT, 'screenshots', 'before');
const P8PREVIEWS = path.join(OUT, 'previews');
const EVID = path.join(OUT, 'evidence');
const P7PREVIEW_URL = 'apps/site-runtime/review-assets/w16-s7-p7-human-review/previews';

const VIEWPORTS = JSON.parse(process.env.REPRO_VIEWPORTS ?? '[[1366,900],[768,900],[390,844]]');
const ONLY = (process.env.REPRO_ONLY ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const METRICS_SUFFIX = process.env.REPRO_METRICS_SUFFIX ?? '';

/** 逐候选：要打开的派生预览（P7 树只读，仅引用）+ 写死文案探针。 */
const CANDIDATES = [
  { id: 'wf-old-01', urls: [`${P7PREVIEW_URL}/wf-old-01-derived.html`], probes: [] },
  { id: 'wf-old-07', urls: [`${P7PREVIEW_URL}/wf-old-07-derived.html`], probes: [] },
  {
    id: 'wf-old-13',
    urls: [`${P7PREVIEW_URL}/wf-old-13-derived.html`],
    probes: ['INDEX: 72 EXP', '72 EXPOSURES IN ARCHIVE'],
  },
  {
    id: 'wf-old-04',
    urls: [`${P7PREVIEW_URL}/wf-old-04-derived.html`],
    probes: ['INDEX 08 / 24', '24 ENTRIES CURATED', 'FETCH NEXT BATCH [08 - 16]'],
  },
  { id: 'wf-old-11', urls: [`${P7PREVIEW_URL}/wf-old-11-derived.html`], probes: [] },
  {
    id: 'wf-old-02',
    urls: [
      `${P7PREVIEW_URL}/wf-old-02-derived.html`,
      'p8previews://wf-old-02-selfrender-5items.html',
    ],
    probes: [],
  },
  {
    id: 'wf-old-14',
    urls: [`${P7PREVIEW_URL}/wf-old-14-derived.html`],
    probes: ['TOTAL ENTRIES: 72'],
  },
  { id: 'wf-old-15', urls: [`${P7PREVIEW_URL}/wf-old-15-derived.html`], probes: [] },
  { id: 'wf-old-16', urls: [`${P7PREVIEW_URL}/wf-old-16-derived.html`], probes: [] },
  {
    id: 'wf-old-10-mosaic',
    urls: [`${P7PREVIEW_URL}/wf-old-10-mosaic-derived.html`],
    probes: ['42/42 EXPOSURES', '7-COL ALL'],
  },
  {
    id: 'wf-old-08',
    urls: [`${P7PREVIEW_URL}/wf-old-08-derived.html`],
    probes: ['5 COLUMNS ACTIVE', 'STREAM_FEED: 10/120 RECORDS SHOWN'],
  },
  {
    id: 'wf-old-03-06-09-group',
    urls: [
      `${P7PREVIEW_URL}/wf-old-03-derived.html`,
      `${P7PREVIEW_URL}/wf-old-06-derived.html`,
      `${P7PREVIEW_URL}/wf-old-09-derived.html`,
    ],
    probes: [],
  },
];

/** 目标文件存在即抛错——本轮全部新建，绝不覆盖旧文件。 */
async function assertNotExists(file) {
  try {
    await access(file, constants.F_OK);
    throw new Error(`目标文件已存在，拒绝覆盖：${file}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

/** 生成 wf-old-02 自渲副本：前 5 格填样例图，6..22 格保留未解析的 {{item.N.image}}。
 * 说明：这是复现员手写的可视化演示，不是产品渲染器输出；产品渲染器遇到越界索引
 * 会整块失败（block-render.ts:74-75 抛错、:98-99 转为 block.resource_invalid）。 */
async function buildWfOld02Selfrender() {
  const target = path.join(P8PREVIEWS, 'wf-old-02-selfrender-5items.html');
  await assertNotExists(target);
  const derived = await readFile(path.join(REPO, P7PREVIEW_URL, 'wf-old-02-derived.html'), 'utf8');
  const urlPattern = /url\('([^']+)'\)/g;
  const matches = [...derived.matchAll(urlPattern)];
  if (matches.length !== 22) {
    throw new Error(`wf-old-02 派生预览 url(...) 数量实测 ${matches.length}，预期 22，中止`);
  }
  let out = '';
  let last = 0;
  matches.forEach((match, position) => {
    out += derived.slice(last, match.index);
    if (position < 5) {
      out += `url('${match[1]}')`;
    } else {
      out += `url('{{item.${position}.image}}')`;
    }
    last = match.index + match[0].length;
  });
  out += derived.slice(last);
  out = out.replace(
    '<title>wf-old-02 - derived</title>',
    '<title>wf-old-02 - selfrender-5items (复现员手写演示，非产品渲染输出)</title>',
  );
  out = out.replace(
    '<aside class="sample-notice">',
    '<aside class="sample-notice" style="background:#ffe0e0;color:#5a0000"><b>自渲副本（复现员手写，非产品渲染）：</b>模拟真实项目仅 5 张照片——前 5 格已填，第 6..22 格保留未解析占位符以示意；产品渲染器实际会整块失败不渲染。</aside>\n<aside class="sample-notice">',
  );
  await writeFile(target, out, 'utf8');
  return target;
}

/** 页面级 DOM 测量（在浏览器里执行）。 */
async function collectMetrics(page, probes) {
  return await page.evaluate((probeList) => {
    const out = {};
    const doc = document.documentElement;
    out.win = [innerWidth, innerHeight];
    out.docScrollW = doc.scrollWidth;
    out.docClientW = doc.clientWidth;
    out.hPageOverflowPx = doc.scrollWidth - doc.clientWidth;

    // 图片：总数、唯一地址、自重复分组、加载失败
    const imgs = [...document.images];
    const srcCount = new Map();
    for (const im of imgs) {
      const key = im.currentSrc || im.src;
      srcCount.set(key, (srcCount.get(key) ?? 0) + 1);
    }
    out.imgTotal = imgs.length;
    out.imgUniqueSrc = srcCount.size;
    out.imgDupGroups = [...srcCount.entries()]
      .filter(([, count]) => count > 1)
      .map(([src, count]) => ({ count, file: src.split('/').pop() }));
    out.imgBroken = imgs.filter((im) => im.complete && im.naturalWidth === 0).length;
    out.imgPending = imgs.filter((im) => !im.complete).length;

    // 栅格容器：列数、子项跨列、整除余数、最右列空隙
    out.grids = [];
    for (const el of document.querySelectorAll('div,main,section')) {
      const cs = getComputedStyle(el);
      if (cs.display !== 'grid') continue;
      const tracks = cs.gridTemplateColumns.split(' ').filter((v) => v.endsWith('px'));
      if (tracks.length === 0) continue;
      const children = [...el.children].filter((c) => {
        const pcs = getComputedStyle(c);
        return pcs.position !== 'absolute' && pcs.position !== 'fixed';
      });
      if (children.length < 2) continue;
      const spans = children.map((c) => {
        const scs = getComputedStyle(c);
        const colMatch = /span (\d+)/.exec(scs.gridColumnEnd);
        const rowMatch = /span (\d+)/.exec(scs.gridRowEnd);
        return {
          col: colMatch ? Number(colMatch[1]) : 1,
          row: rowMatch ? Number(rowMatch[1]) : 1,
        };
      });
      const units = spans.reduce((sum, s) => sum + s.col, 0);
      const rect = el.getBoundingClientRect();
      const padRight = parseFloat(cs.paddingRight) || 0;
      const gridRight = rect.right - padRight;
      const lastRight = Math.max(...children.map((c) => c.getBoundingClientRect().right));
      const gap = parseFloat(cs.columnGap) || 0;
      out.grids.push({
        cols: tracks.length,
        childCount: children.length,
        colUnits: units,
        trailingEmptyCols:
          units % tracks.length === 0 ? 0 : tracks.length - (units % tracks.length),
        rightGapPx: Math.round((gridRight - lastRight) * 10) / 10,
        rightGapInColUnits:
          Math.round(((gridRight - lastRight) / (parseFloat(tracks[0]) + gap)) * 100) / 100,
        distinctColSpans: [...new Set(spans.map((s) => s.col))],
        distinctRowSpans: [...new Set(spans.map((s) => s.row))],
      });
    }

    // 横排 flex 轨道：子项数、有图/无图（幽灵格）、宽度分布
    out.flexRows = [];
    for (const el of document.querySelectorAll('div')) {
      const cs = getComputedStyle(el);
      if (cs.display !== 'flex' || !cs.flexDirection.startsWith('row')) continue;
      const children = [...el.children].filter((c) => {
        const pcs = getComputedStyle(c);
        return pcs.position !== 'absolute' && pcs.position !== 'fixed';
      });
      if (children.length < 4) continue;
      const widths = children.map((c) => Math.round(c.getBoundingClientRect().width));
      out.flexRows.push({
        childCount: children.length,
        withImg: children.filter((c) => c.querySelector('img')).length,
        withoutImg: children.filter((c) => !c.querySelector('img')).length,
        zeroishWidth: widths.filter((w) => w <= 3).length,
        widths: widths.slice(0, 24),
      });
    }

    // CSS 多列（瀑布流 columns-*）：列数与图框高度分布（均质化检测）
    out.columnBlocks = [];
    for (const el of document.querySelectorAll('div,section')) {
      const cs = getComputedStyle(el);
      const colCount = parseInt(cs.columnCount, 10);
      if (!Number.isInteger(colCount) || colCount < 2) continue;
      const boxes = [...el.querySelectorAll('[class*="aspect-"]')].map((b) =>
        Math.round(b.getBoundingClientRect().height),
      );
      out.columnBlocks.push({
        columnCount: colCount,
        itemArticles: el.children.length,
        imageBoxCount: boxes.length,
        imageBoxUniqueHeights: [...new Set(boxes)],
      });
    }

    // 横向滚动容器：内容宽 vs 视口宽
    out.hScrollers = [];
    for (const el of document.querySelectorAll('div')) {
      const cs = getComputedStyle(el);
      if (!['auto', 'scroll'].includes(cs.overflowX)) continue;
      if (el.scrollWidth - el.clientWidth < 8) continue;
      out.hScrollers.push({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        overflowPx: el.scrollWidth - el.clientWidth,
      });
    }

    // 写死文案探针
    const bodyText = document.body.innerText;
    out.textProbes = probeList.map((p) => ({ probe: p, found: bodyText.includes(p) }));
    return out;
  }, probes);
}

async function main() {
  for (const dir of [SHOTS, P8PREVIEWS, EVID]) await mkdir(dir, { recursive: true });

  const needSelfrender = ONLY.length === 0 || ONLY.includes('wf-old-02');
  const selfrenderUrl = `${BASE}/apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/previews/wf-old-02-selfrender-5items.html`;
  if (needSelfrender) await buildWfOld02Selfrender();

  const browser = await chromium.launch({ headless: true });
  const report = { generatedAt: new Date().toISOString(), base: BASE, candidates: {} };

  for (const candidate of CANDIDATES) {
    if (ONLY.length > 0 && !ONLY.includes(candidate.id)) continue;
    const entry = { pages: {} };
    for (const urlTemplate of candidate.urls) {
      const url = urlTemplate.startsWith('p8previews://')
        ? selfrenderUrl
        : `${BASE}/${urlTemplate}`;
      const pageId = urlTemplate.startsWith('p8previews://')
        ? 'wf-old-02-selfrender-5items'
        : path.basename(urlTemplate, '-derived.html');
      const pageLog = {
        viewports: {},
        consoleErrors: [],
        consoleWarnings: [],
        pageErrors: [],
        requests: [],
        blockedExternal: 0,
        fontRequests: 0,
        loadFailures: [],
      };

      for (const [width, height] of VIEWPORTS) {
        let context = null;
        try {
          context = await browser.newContext({
            viewport: { width, height },
            deviceScaleFactor: 1,
          });
          const page = await context.newPage();
          const consoleErrors = [];
          const consoleWarnings = [];
          const pageErrors = [];
          const requests = [];
          let blockedExternal = 0;
          let fontRequests = 0;
          page.on('console', (message) => {
            if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300));
            if (message.type() === 'warning') consoleWarnings.push(message.text().slice(0, 300));
          });
          page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 300)));
          page.on('request', (request) => {
            const host = new URL(request.url()).hostname;
            if (host !== '127.0.0.1') {
              blockedExternal += 1;
              requests.push({ url: request.url().slice(0, 200), blocked: true });
              void request.abort().catch(() => {});
              return;
            }
            const type = request.resourceType();
            if (type === 'font') fontRequests += 1;
            requests.push({ url: request.url().slice(0, 200), type });
          });

          await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
          // 等图片就绪（单张最多等 2.5s，防止视口外懒加载图永远不触发）→
          // 竖向分步滚到底 + 每个横向容器分步滚到右端（触发横向懒加载）→ 再等一轮
          const waitImgs = () =>
            page.evaluate(() =>
              Promise.all(
                [...document.images].map((im) =>
                  im.complete
                    ? null
                    : Promise.race([
                        new Promise((resolve) => {
                          im.addEventListener('load', resolve, { once: true });
                          im.addEventListener('error', resolve, { once: true });
                        }),
                        new Promise((resolve) => setTimeout(resolve, 2500)),
                      ]),
                ),
              ),
            );
          await waitImgs();
          await page.evaluate(async () => {
            const step = Math.max(300, Math.floor(innerHeight / 2));
            for (let y = 0; y < document.body.scrollHeight; y += step) {
              scrollTo(0, y);
              await new Promise((resolve) => setTimeout(resolve, 60));
            }
            scrollTo(0, document.body.scrollHeight);
            await new Promise((resolve) => setTimeout(resolve, 120));
            for (const el of document.querySelectorAll('div')) {
              const cs = getComputedStyle(el);
              if (!['auto', 'scroll'].includes(cs.overflowX)) continue;
              if (el.scrollWidth <= el.clientWidth + 8) continue;
              const hStep = Math.max(200, Math.floor(el.clientWidth / 2));
              for (let x = 0; x < el.scrollWidth; x += hStep) {
                el.scrollLeft = x;
                await new Promise((resolve) => setTimeout(resolve, 60));
              }
              el.scrollLeft = el.scrollWidth;
            }
            scrollTo(0, 0);
          });
          await page.waitForTimeout(400);
          await waitImgs();

          const metrics = await collectMetrics(page, candidate.probes);
          const shotPath = path.join(SHOTS, `${pageId}-${width}x${height}.png`);
          await assertNotExists(shotPath);
          await page.screenshot({ path: shotPath, fullPage: true });
          pageLog.viewports[`${width}x${height}`] = { metrics, screenshot: shotPath };

          pageLog.consoleErrors.push(...consoleErrors);
          pageLog.consoleWarnings.push(...consoleWarnings);
          pageLog.pageErrors.push(...pageErrors);
          pageLog.requests.push(...requests);
          pageLog.blockedExternal += blockedExternal;
          pageLog.fontRequests += fontRequests;
          await context.close();
        } catch (error) {
          pageLog.loadFailures.push({
            viewport: `${width}x${height}`,
            error: String(error).slice(0, 300),
          });
          if (context) await context.close().catch(() => {});
        }
      }

      pageLog.requests = pageLog.requests.slice(0, 60);
      entry.pages[pageId] = pageLog;
    }
    report.candidates[candidate.id] = entry;
  }

  await browser.close();
  const metricsFile = path.join(EVID, `repro-waterfall-metrics${METRICS_SUFFIX}.json`);
  await assertNotExists(metricsFile);
  await writeFile(metricsFile, JSON.stringify(report, null, 2), 'utf8');

  // 控制台摘要
  for (const [, entry] of Object.entries(report.candidates)) {
    for (const [pageId, log] of Object.entries(entry.pages)) {
      const first = Object.values(log.viewports)[0].metrics;
      console.log(
        `${pageId}: img=${first.imgTotal} uniqueSrc=${first.imgUniqueSrc} dup=${first.imgDupGroups.length} grids=${JSON.stringify(first.grids)} colBlocks=${JSON.stringify(first.columnBlocks)} flexGhost=${JSON.stringify(first.flexRows.filter((r) => r.withoutImg > 0))} hOverflow=${first.hPageOverflowPx} blockedExt=${log.blockedExternal} fonts=${log.fontRequests} consoleErr=${log.consoleErrors.length} pageErr=${log.pageErrors.length} probes=${JSON.stringify(first.textProbes)}`,
      );
    }
  }
  console.log(`metrics → ${metricsFile}`);
}

main().catch((error) => {
  console.error('repro-failed:', error);
  process.exit(1);
});
