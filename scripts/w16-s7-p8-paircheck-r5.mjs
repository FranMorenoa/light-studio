/**
 * W16 S7 P8「r5 定向返修」同输入前后配对对照脚本（review-only，全部新建产物，绝不覆盖）。
 *
 * 验收口径：极简 7 + 椭圆 6 共 13 对象，before = previews/source-r5/<id>.html（源模板经与
 * --render 完全相同的渲染器、同一组照片、同序、同文案渲染），after = previews/repaired/<id>.html
 * （修复模板同口径渲染）——前后唯一差异即模板修复本身。逐对象逐视口记录照片路径列表与列表
 * 指纹（防选图漂移），前后指纹必须一致才构成有效对照。
 * 另含：wf-old-02 22 容量同输入配对（5 容量的源渲染失败证据由 --render-source 留档）；
 * fp-new-08 标题×右上面板交叠几何测量；fp-new-29 手机档装饰标签×正文交叠实测。
 *
 * 用法：先起静态服务（本脚本自动探活 4629/4630/4631 并自启自停），
 *   node scripts/w16-s7-p8-paircheck-r5.mjs
 * 产出：screenshots/pair-r5/{before,after}/<id>-<宽x高>.png、evidence/pair-r5-manifest.json
 */
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(REPO, 'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair');
const BEFORE = path.join(OUT, 'screenshots', 'pair-r5', 'before');
const AFTER = path.join(OUT, 'screenshots', 'pair-r5', 'after');
const EVID = path.join(OUT, 'evidence');
const VIEWPORTS = [
  [1366, 900],
  [768, 900],
  [390, 844],
];
const PAIRS = [
  'hl-new-50',
  'hl-new-51',
  'hl-new-56',
  'fp-new-08',
  'fp-new-29',
  'fp-new-32',
  'fp-new-34',
  'fp-new-05',
  'fp-new-10',
  'fp-new-19',
  'fp-new-24',
  'fp-new-28',
  'fp-new-30',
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

/** 端口探活（复用 config 同款逻辑，绝不终止他人进程）。 */
function probe(port) {
  const out = spawnSync(
    process.execPath,
    [
      '-e',
      `const net=require('net');const p=net.createServer();` +
        `p.once('error',()=>{console.log('BUSY');});` +
        `p.listen(${String(port)},'127.0.0.1',()=>{console.log('FREE');p.close();});` +
        `setTimeout(()=>{try{p.close();}catch{};process.exit(0);},1500).unref();`,
    ],
    { encoding: 'utf8', timeout: 10_000 },
  );
  return String(out.stdout ?? '')
    .trim()
    .endsWith('FREE');
}

let port = 0;
let server = null;
{
  const { spawn } = await import('node:child_process');
  for (const candidate of [4629, 4630, 4631]) {
    if (!probe(candidate)) continue;
    port = candidate;
    server = spawn(
      process.execPath,
      ['tests/visual/serve-site.mjs', '--root', REPO, '--port', String(port)],
      {
        stdio: 'ignore',
      },
    );
    break;
  }
}
if (port === 0) throw new Error('4629/4630/4631 均被占用（探活实测），不终止他人进程，本轮中止');
const BASE = `http://127.0.0.1:${String(port)}`;
const WEB = `${BASE}/apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair`;
const cleanup = () => {
  if (server && typeof server.kill === 'function') server.kill();
};
process.on('exit', cleanup);

await mkdir(BEFORE, { recursive: true });
await mkdir(AFTER, { recursive: true });
await mkdir(EVID, { recursive: true });

const browser = await chromium.launch();
const results = { base: BASE, port, pairs: {}, fp08Overlap: [], fp29LabelBody: [], wf02: {} };

/** 单页打开与测量（拦外网、记控制台、滚动触发懒加载、等图就绪）。 */
async function capture(kind, url, viewport, shot) {
  await assertNotExists(shot);
  const page = await browser.newPage({ viewport: { width: viewport[0], height: viewport[1] } });
  const audit = { consoleErrors: [], pageErrors: [], httpErrors: [], external: 0, fontRequests: 0 };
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
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    window.scrollTo(0, document.body.scrollHeight);
    const sc = document.querySelector('[class*="overflow-x-auto"]');
    if (sc) sc.scrollLeft = sc.scrollWidth;
    await new Promise((r) => setTimeout(r, 400));
    window.scrollTo(0, 0);
  });
  const stats = await page.evaluate(() => {
    const doc = document.documentElement;
    const rel = (u) => {
      try {
        return new URL(u, 'http://x/').pathname.replace(
          '/apps/site-runtime/review-assets/w16-s7-p6-asset-review/',
          'p6:',
        );
      } catch {
        return u;
      }
    };
    const imgs = [...document.images].map((im) => ({
      src: rel(im.currentSrc || im.src),
      ok: im.complete && im.naturalWidth > 0,
    }));
    return {
      imgSrcs: imgs.map((im) => im.src),
      imgBroken: imgs.filter((im) => !im.ok).length,
      hPageOverflowPx: doc.scrollWidth - doc.clientWidth,
    };
  });
  const listHash = createHash('sha256').update(stats.imgSrcs.join('|')).digest('hex').slice(0, 16);
  await page.screenshot({ path: shot, fullPage: true });
  await page.close();
  return { ...stats, listHash, ...audit, screenshot: shot };
}

try {
  for (const id of PAIRS) {
    results.pairs[id] = {};
    for (const [w, h] of VIEWPORTS) {
      const before = await capture(
        'before',
        `${WEB}/previews/source-r5/${id}.html`,
        [w, h],
        path.join(BEFORE, `${id}-${String(w)}x${String(h)}.png`),
      );
      const after = await capture(
        'after',
        `${WEB}/previews/repaired/${id}.html`,
        [w, h],
        path.join(AFTER, `${id}-${String(w)}x${String(h)}.png`),
      );
      results.pairs[id][`${String(w)}x${String(h)}`] = {
        photoListHashMatch: before.listHash === after.listHash,
        before: before,
        after: after,
      };
    }
  }

  // wf-old-02 22 容量同输入配对
  for (const [w, h] of VIEWPORTS) {
    const before = await capture(
      'before',
      `${WEB}/previews/source-r5/wf-old-02-22items.html`,
      [w, h],
      path.join(BEFORE, `wf-old-02-22items-${String(w)}x${String(h)}.png`),
    );
    const after = await capture(
      'after',
      `${WEB}/previews/repaired/wf-old-02-22items.html`,
      [w, h],
      path.join(AFTER, `wf-old-02-22items-${String(w)}x${String(h)}.png`),
    );
    results.wf02[`${String(w)}x${String(h)}`] = {
      photoListHashMatch: before.listHash === after.listHash,
      before: before,
      after: after,
    };
  }

  // fp-new-08：标题×右上面板交叠几何（after 侧，三视口）
  for (const [w, h] of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(`${WEB}/previews/repaired/fp-new-08.html`, { waitUntil: 'networkidle' });
    const m = await page.evaluate(() => {
      const h1 = document.querySelector('[data-psb-instance="w16s3-fp-new-08"] h1');
      const panel = [
        ...document.querySelectorAll('[data-psb-instance="w16s3-fp-new-08"] aside'),
      ].find((el) => (el.textContent ?? '').includes('APERTURE'));
      if (h1 === null || panel === undefined) return { missing: true };
      const a = h1.getBoundingClientRect();
      const b = panel.getBoundingClientRect();
      const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return { missing: false, overlapArea: ix * iy, titleBottom: a.bottom, panelTop: b.top };
    });
    results.fp08Overlap.push({ viewport: [w, h], ...m });
    await page.close();
  }

  // fp-new-29：手机档装饰标签×正文交叠实测（asis 修复页，390）
  const page29 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page29.goto(`${WEB}/previews/repaired/fp-new-29.html`, { waitUntil: 'networkidle' });
  results.fp29LabelBody = await page29.evaluate(() => {
    const labels = [...document.querySelectorAll('[data-psb-instance="w16s3-fp-new-29"]')]
      .filter(
        (el) =>
          /^RASTER_S01|APEX_NODE/.test((el.textContent ?? '').trim()) && el.children.length === 0,
      )
      .map((el) => ({
        text: (el.textContent ?? '').trim(),
        rect: el.getBoundingClientRect().toJSON(),
      }));
    const bodies = [...document.querySelectorAll('[data-psb-instance="w16s3-fp-new-29"] p')].map(
      (el) => ({
        rect: el.getBoundingClientRect().toJSON(),
      }),
    );
    const hits = [];
    for (const label of labels) {
      for (const body of bodies) {
        const a = label.rect;
        const b = body.rect;
        const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ix > 0 && iy > 0) hits.push({ label: label.text, overlapW: ix, overlapH: iy });
      }
    }
    return { labels: labels.length, bodies: bodies.length, overlaps: hits };
  });
  await page29.close();
} finally {
  await browser.close();
  cleanup();
}

const metricsPath = path.join(EVID, 'pair-r5-manifest.json');
await assertNotExists(metricsPath);
await writeFile(metricsPath, JSON.stringify(results, null, 2), 'utf8');

const hashMismatches = [];
for (const [id, byVp] of Object.entries(results.pairs)) {
  for (const [vp, r] of Object.entries(byVp)) {
    if (!r.photoListHashMatch) hashMismatches.push(`${id}@${vp}`);
  }
}
for (const [vp, r] of Object.entries(results.wf02)) {
  if (!r.photoListHashMatch) hashMismatches.push(`wf-old-02@${vp}`);
}
const fp08Bad = results.fp08Overlap.filter((r) => r.missing || r.overlapArea > 1);
console.log(`metrics → ${metricsPath}`);
console.log(
  `配对照片指纹一致性：${hashMismatches.length === 0 ? '全部一致' : '不一致 ' + hashMismatches.join(',')}`,
);
console.log(
  `fp-new-08 修复后交叠：${fp08Bad.length === 0 ? '三视口零交叠' : JSON.stringify(fp08Bad)}`,
);
console.log(`fp-new-29 390 标签×正文实测：${JSON.stringify(results.fp29LabelBody)}`);
if (hashMismatches.length > 0 || fp08Bad.length > 0) process.exit(1);
