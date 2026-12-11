/**
 * W16-S7-P8「瀑布流照片展列」修复后验收脚本（只读被测对象 + 新建验收产物）。
 *
 * 用法：node scripts/w16-s7-p8-verify-waterfall.mjs
 * 前置：node tests/visual/serve-site.mjs --root <仓根> --port 4629 已在后台运行。
 *
 * 产出（全部新建，任何目标文件已存在则直接失败，绝不覆盖）：
 *  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/screenshots/after/<页>-<宽x高>.png
 *    （wf-old-02 另出 -5items/-22items 两版；邻近对象落 screenshots/after/asis/）
 *  - apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/evidence/verify-waterfall-metrics.json
 *
 * 测量口径与 scripts/w16-s7-p8-repro-waterfall.mjs 一致（网格列数/最右空隙、CSS 多列、
 * 横排轨道幽灵格、写死文案探针），另新增：逐列内容分布（perColumnCounts / emptyColumns /
 * lastColumnItems）、卡片高度档位、未解析占位符计数、button 计数、非 2xx 响应收集。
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
const REPAIRED_URL =
  'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/previews/repaired';
const P7PREVIEW_URL = 'apps/site-runtime/review-assets/w16-s7-p7-human-review/previews';

const VIEWPORTS = JSON.parse(process.env.VERIFY_VIEWPORTS ?? '[[1366,900],[768,900],[390,844]]');
const ONLY = (process.env.VERIFY_ONLY ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/** 修复后页面：探针用 textContent（不受 uppercase 显示变换影响）；expectButtons=0 走 RC-2f。 */
const PAGES = [
  { id: 'wf-old-01', url: `${REPAIRED_URL}/wf-old-01.html`, absentProbes: [], presentProbes: [] },
  { id: 'wf-old-07', url: `${REPAIRED_URL}/wf-old-07.html`, absentProbes: [], presentProbes: [] },
  {
    id: 'wf-old-13',
    url: `${REPAIRED_URL}/wf-old-13.html`,
    absentProbes: ['INDEX: 72 EXP', '72 EXPOSURES IN ARCHIVE'],
    presentProbes: ['INDEX: DENSE STREAM', 'EXPOSURES IN ARCHIVE'],
    expectButtonsZero: true,
  },
  {
    id: 'wf-old-04',
    url: `${REPAIRED_URL}/wf-old-04.html`,
    absentProbes: ['INDEX 08 / 24', '24 ENTRIES CURATED', 'FETCH NEXT BATCH [08 - 16]'],
    presentProbes: ['ENTRIES CURATED', 'FETCH NEXT BATCH'],
    expectButtonsZero: true,
  },
  { id: 'wf-old-11', url: `${REPAIRED_URL}/wf-old-11.html`, absentProbes: [], presentProbes: [] },
  {
    id: 'wf-old-02',
    url: `${REPAIRED_URL}/wf-old-02.html`,
    absentProbes: [],
    presentProbes: [],
    expectNoPlaceholder: true,
  },
  {
    id: 'wf-old-02-5items',
    url: `${REPAIRED_URL}/wf-old-02-5items.html`,
    absentProbes: [],
    presentProbes: [],
    expectNoPlaceholder: true,
    variant: true,
  },
  {
    id: 'wf-old-02-22items',
    url: `${REPAIRED_URL}/wf-old-02-22items.html`,
    absentProbes: [],
    presentProbes: [],
    expectNoPlaceholder: true,
    variant: true,
  },
  {
    id: 'wf-old-14',
    url: `${REPAIRED_URL}/wf-old-14.html`,
    absentProbes: ['TOTAL ENTRIES: 72', 'TIERS: 3 INDEPENDENT ROWS', '15%'],
    presentProbes: ['TOTAL ENTRIES', 'LAYOUT: SINGLE GRID'],
    expectButtonsZero: true,
  },
  { id: 'wf-old-15', url: `${REPAIRED_URL}/wf-old-15.html`, absentProbes: [], presentProbes: [] },
  { id: 'wf-old-16', url: `${REPAIRED_URL}/wf-old-16.html`, absentProbes: [], presentProbes: [] },
  {
    id: 'wf-old-10-mosaic',
    url: `${REPAIRED_URL}/wf-old-10-mosaic.html`,
    absentProbes: ['42/42 EXPOSURES'],
    presentProbes: ['LIVE EXPOSURES'],
    expectButtonsZero: true,
  },
  {
    id: 'wf-old-08',
    url: `${REPAIRED_URL}/wf-old-08.html`,
    absentProbes: ['5 COLUMNS ACTIVE', '10/120'],
    presentProbes: ['MASONRY ACTIVE'],
  },
  {
    id: 'wf-old-03',
    url: `${REPAIRED_URL}/wf-old-03.html`,
    absentProbes: ['Showing 8 of 72 Entries', '8 of 72'],
    presentProbes: ['Showing Curated Entries'],
  },
  {
    id: 'wf-old-06',
    url: `${REPAIRED_URL}/wf-old-06.html`,
    absentProbes: ['INDEX 01-08', 'TOTAL 72 ARCHIVED WORKS'],
    presentProbes: ['TOTAL ARCHIVED WORKS'],
  },
  { id: 'wf-old-09', url: `${REPAIRED_URL}/wf-old-09.html`, absentProbes: [], presentProbes: [] },
];

/** 邻近未受影响对象（P7 树只读引用；wf 族除修复 14 块外仅这两个，全程未被本轮触碰）。 */
const ASIS_PAGES = [
  { id: 'wf-old-05', url: `${P7PREVIEW_URL}/wf-old-05-derived.html` },
  { id: 'wf-old-12', url: `${P7PREVIEW_URL}/wf-old-12-derived.html` },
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

/** 页面级 DOM 测量（在浏览器里执行）。 */
async function collectMetrics(page, spec) {
  return await page.evaluate(
    ({ absentProbes, presentProbes, expectButtonsZero }) => {
      const out = {};
      const doc = document.documentElement;
      out.win = [innerWidth, innerHeight];
      out.docScrollW = doc.scrollWidth;
      out.docClientW = doc.clientWidth;
      out.hPageOverflowPx = doc.scrollWidth - doc.clientWidth;

      // 图片：总数、唯一地址、自重复分组、解码失败/未完成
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

      // 背景图格子（wf-old-02 形态）：已解析 / 未解析占位符
      out.bgCells = 0;
      out.bgCellsUnresolved = 0;
      for (const el of document.querySelectorAll('*')) {
        const bi = getComputedStyle(el).backgroundImage;
        if (!bi || bi === 'none') continue;
        out.bgCells += 1;
        if (bi.includes('{{')) out.bgCellsUnresolved += 1;
      }

      // 文档残留未解析模板占位符（textContent 口径）
      out.unresolvedPlaceholders = (document.body.textContent.match(/\{\{/g) ?? []).length;

      // button 计数（RC-2f：四个块应为 0；其余块如实记录）
      out.buttonCount = document.querySelectorAll('button').length;
      out.expectButtonsZero = expectButtonsZero;

      // 网格 / CSS 多列：逐列内容分布（伪空列检测）
      out.columnLayouts = [];
      for (const el of document.querySelectorAll('div,section,main')) {
        const cs = getComputedStyle(el);
        const colCount = parseInt(cs.columnCount, 10);
        const isGrid = cs.display === 'grid';
        const gridTracks = isGrid
          ? cs.gridTemplateColumns
              .split(' ')
              .filter((v) => v.endsWith('px'))
              .map(parseFloat)
          : null;
        const isColumns = Number.isInteger(colCount) && colCount >= 2;
        if (!isColumns && !(gridTracks && gridTracks.length >= 2)) continue;
        const children = [...el.children].filter((c) => {
          const pcs = getComputedStyle(c);
          return pcs.position !== 'absolute' && pcs.position !== 'fixed';
        });
        if (children.length < 2) continue;
        const rect = el.getBoundingClientRect();
        const padL = parseFloat(cs.paddingLeft) || 0;
        const padR = parseFloat(cs.paddingRight) || 0;
        const gap = parseFloat(cs.columnGap) || parseFloat(cs.gap) || 0;
        const n = gridTracks ? gridTracks.length : colCount;
        const colW = gridTracks ? gridTracks[0] : (rect.width - padL - padR - gap * (n - 1)) / n;
        if (!(colW > 0)) continue;
        const bands = new Array(n).fill(0);
        const heights = [];
        for (const c of children) {
          const r = c.getBoundingClientRect();
          const cx = r.left + r.width / 2 - rect.left - padL;
          let idx = Math.floor(cx / (colW + gap));
          if (idx < 0) idx = 0;
          if (idx >= n) idx = n - 1;
          bands[idx] += 1;
          heights.push(Math.round(r.height));
        }
        out.columnLayouts.push({
          kind: gridTracks ? 'grid' : 'columns',
          cols: n,
          childCount: children.length,
          perColumnCounts: bands,
          emptyColumns: bands.filter((b) => b === 0).length,
          lastColumnItems: bands[n - 1],
          childHeightsUnique: [...new Set(heights)].sort((a, b) => a - b),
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

      // 写死文案探针（textContent，不受 CSS 大小写变换影响）
      const text = document.body.textContent;
      out.absentProbes = absentProbes.map((p) => ({ probe: p, found: text.includes(p) }));
      out.presentProbes = presentProbes.map((p) => ({ probe: p, found: text.includes(p) }));
      return out;
    },
    {
      absentProbes: spec.absentProbes ?? [],
      presentProbes: spec.presentProbes ?? [],
      expectButtonsZero: Boolean(spec.expectButtonsZero),
    },
  );
}

async function main() {
  for (const dir of [AFTER, EVID]) await mkdir(dir, { recursive: true });

  const allPages = [
    ...PAGES.map((p) => ({ ...p, kind: 'repaired' })),
    ...ASIS_PAGES.map((p) => ({ ...p, kind: 'asis' })),
  ];
  const report = { generatedAt: new Date().toISOString(), base: BASE, repaired: {}, asis: {} };

  const browser = await chromium.launch({ headless: true });
  try {
    for (const spec of allPages) {
      if (ONLY.length > 0 && !ONLY.includes(spec.id)) continue;
      const log = {
        viewports: {},
        consoleErrors: [],
        consoleWarnings: [],
        pageErrors: [],
        badResponses: [],
        blockedExternal: 0,
        fontRequests: 0,
        loadFailures: [],
      };
      for (const [width, height] of VIEWPORTS) {
        let context = null;
        const consoleErrors = [];
        const consoleWarnings = [];
        const pageErrors = [];
        const badResponses = [];
        let blockedExternal = 0;
        let fontRequests = 0;
        try {
          context = await browser.newContext({
            viewport: { width, height },
            deviceScaleFactor: 1,
          });
          const page = await context.newPage();
          page.on('console', (message) => {
            if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300));
            if (message.type() === 'warning') consoleWarnings.push(message.text().slice(0, 300));
          });
          page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 300)));
          page.on('request', (request) => {
            const host = new URL(request.url()).hostname;
            if (host !== '127.0.0.1') {
              blockedExternal += 1;
              void request.abort().catch(() => {});
              return;
            }
            if (request.resourceType() === 'font') fontRequests += 1;
          });
          page.on('response', (response) => {
            if (response.status() >= 400) {
              badResponses.push({ status: response.status(), url: response.url().slice(0, 200) });
            }
          });

          await page.goto(`${BASE}/${spec.url}`, { waitUntil: 'load', timeout: 30_000 });
          // 等图片就绪（单张最多等 2.5s）→ 竖向分步滚到底 + 横向容器分步滚到右端（懒加载）→ 再等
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

          const metrics = await collectMetrics(page, spec);
          const shotPath = path.join(AFTER, `${spec.id}-${width}x${height}.png`);
          await assertNotExists(shotPath);
          await page.screenshot({ path: shotPath, fullPage: true });
          log.viewports[`${width}x${height}`] = { metrics, screenshot: shotPath };

          log.consoleErrors.push(...consoleErrors);
          log.consoleWarnings.push(...consoleWarnings);
          log.pageErrors.push(...pageErrors);
          log.badResponses.push(...badResponses);
          log.blockedExternal += blockedExternal;
          log.fontRequests += fontRequests;
          await context.close();
        } catch (error) {
          log.loadFailures.push({
            viewport: `${width}x${height}`,
            error: String(error).slice(0, 300),
          });
          if (context) await context.close().catch(() => {});
        }
      }
      const bucket = spec.kind === 'asis' ? report.asis : report.repaired;
      bucket[spec.id] = log;
    }
  } finally {
    await browser.close();
  }

  const metricsFile = path.join(
    EVID,
    process.env.VERIFY_METRICS ?? 'verify-waterfall-metrics.json',
  );
  await assertNotExists(metricsFile);
  await writeFile(metricsFile, JSON.stringify(report, null, 2), 'utf8');

  // 控制台摘要 + 验收断言汇总
  let problems = 0;
  for (const kind of ['repaired', 'asis']) {
    const bucket = report[kind];
    for (const [pageId, log] of Object.entries(bucket)) {
      const first = Object.values(log.viewports)[0]?.metrics;
      if (!first) {
        console.log(`${pageId}: 加载失败 ${JSON.stringify(log.loadFailures)}`);
        problems += 1;
        continue;
      }
      const bad = [];
      if (log.consoleErrors.length > 0) bad.push(`consoleErr=${log.consoleErrors.length}`);
      if (log.pageErrors.length > 0) bad.push(`pageErr=${log.pageErrors.length}`);
      if (log.blockedExternal > 0) bad.push(`blockedExt=${log.blockedExternal}`);
      if (log.fontRequests > 0) bad.push(`fonts=${log.fontRequests}`);
      if (log.badResponses.length > 0) bad.push(`badResp=${log.badResponses.length}`);
      if (first.imgBroken > 0) bad.push(`imgBroken=${first.imgBroken}`);
      if (first.imgDupGroups.length > 0) bad.push(`imgDup=${first.imgDupGroups.length}`);
      if (first.unresolvedPlaceholders > 0)
        bad.push(`placeholders=${first.unresolvedPlaceholders}`);
      if (first.bgCellsUnresolved > 0) bad.push(`bgUnresolved=${first.bgCellsUnresolved}`);
      if (first.expectButtonsZero && first.buttonCount !== 0)
        bad.push(`buttons=${first.buttonCount}`);
      for (const vp of Object.values(log.viewports)) {
        const m = vp.metrics;
        if (m.hPageOverflowPx > 0) bad.push(`hOverflow@${m.win.join('x')}=${m.hPageOverflowPx}`);
        for (const cl of m.columnLayouts) {
          if (cl.emptyColumns > 0) {
            bad.push(
              `emptyCols@${m.win.join('x')}:${cl.kind}=${cl.emptyColumns} perCol=${JSON.stringify(cl.perColumnCounts)}`,
            );
          }
        }
        for (const fr of m.flexRows) {
          if (fr.withoutImg > 0 || fr.zeroishWidth > 0) {
            bad.push(
              `ghostRow@${m.win.join('x')}: withoutImg=${fr.withoutImg}/${fr.childCount} zeroW=${fr.zeroishWidth}`,
            );
          }
        }
        for (const p of m.absentProbes) if (p.found) bad.push(`absentProbeHit:${p.probe}`);
        for (const p of m.presentProbes) if (!p.found) bad.push(`presentProbeMiss:${p.probe}`);
      }
      if (log.loadFailures.length > 0) bad.push(`loadFailures=${log.loadFailures.length}`);
      const flag = bad.length > 0 ? 'FAIL' : 'PASS';
      if (bad.length > 0) problems += 1;
      console.log(
        `${flag} ${pageId}: img=${first.imgTotal} unique=${first.imgUniqueSrc} buttons=${first.buttonCount} layouts=${JSON.stringify(first.columnLayouts)} ${bad.length > 0 ? '| ' + bad.join(' ; ') : ''}`,
      );
    }
  }
  console.log(`metrics → ${metricsFile}`);
  console.log(problems === 0 ? 'ALL PASS' : `PROBLEMS in ${problems} page(s)`);
  if (problems > 0) process.exit(1);
}

main().catch((error) => {
  console.error('verify-failed:', error);
  process.exit(1);
});
