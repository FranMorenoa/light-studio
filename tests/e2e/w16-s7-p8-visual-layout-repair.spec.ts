/**
 * W16 S7 P8「三类视觉问题返修」根因失败断言（docs/dev/w16-s7-p8-visual-layout-repair-plan.md §7）。
 *
 * 同一套断言、两类页面，由 `PSB_P8_TARGET` 切换：
 * - `source`：访问既有复现页（P7 asis 预览 / P8 longtitle 探针副本 / wf-old-02 自渲演示页），
 *   断言「修复后应当成立」的结论 → 在未修复页面上必须失败（先败证明，逐条记录首败）。
 * - `derived`：访问 P8 `previews/repaired/` 修复后派生预览 → 同一断言集必须全绿，
 *   并把 after 截图落到 `screenshots/after/`（stress 在 after/ 直层，样例与对照在 after/asis/）。
 *
 * 断言阈值与复现矩阵测量口径一致（祖先 overflow hidden/clip 裁切超出 ≤1px、文档横向溢出 0、
 * -webkit-line-clamp = none 且隐藏量 0、img/背景图格计数 == 条目数 5 或 22、画幅高度集合 >1）。
 * 邻近对照块（未复现未修复）断言控制台错误 0、文档横向溢出 0、无裁切 offender、
 * 线性渐变遮罩块的 computed mask-image 仍非 none（未误伤同设计语言）。
 *
 * 本 spec 不产生人工审阅结论；after 截图另由执行者逐对象目视核对并记录。
 * 运行方式见 playwright.w16-s7-p8-visual-layout-repair.config.ts 头注。
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TARGET = process.env.PSB_P8_TARGET === 'source' ? 'source' : 'derived';
const PORT_TEXT = process.env.PSB_P8_EFFECTIVE_PORT ?? '';
if (PORT_TEXT === '')
  throw new Error('PSB_P8_EFFECTIVE_PORT 未设置（应由 P8 配置文件在加载时写入）');
const ORIGIN = `http://127.0.0.1:${PORT_TEXT}`;

const P7_PREVIEWS = '/apps/site-runtime/review-assets/w16-s7-p7-human-review/previews';
const P8_WEB = '/apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair';
// 截图目录必须以仓内相对段拼 resolve（不能带前导斜杠，否则 win32.resolve 会把它当盘根绝对路径）。
// r5 起支持 PSB_P8_SHOT_DIR 切换子目录（如 after-r5 / after-r5-strikeout），旧截图一律不覆盖。
const SHOT_SUBDIR = process.env.PSB_P8_SHOT_DIR ?? 'after';
const AFTER_DIR = resolve(
  REPO,
  'apps/site-runtime',
  'review-assets',
  'w16-s7-p8-visual-layout-repair',
  'screenshots',
  SHOT_SUBDIR,
);
const AFTER_ASIS_DIR = resolve(AFTER_DIR, 'asis');
mkdirSync(AFTER_ASIS_DIR, { recursive: true });

const VIEWPORTS = [
  { w: 1366, h: 900 },
  { w: 768, h: 900 },
  { w: 390, h: 844 },
] as const;
const LG_VIEWPORT = { w: 1024, h: 900 } as const;

type PageKind = 'asis' | 'stress' | 'w02-5items' | 'w02-22items';

/** 页面地址：同一 pageKind 在 source / derived 两态各指向对应产物。 */
function urlFor(blockId: string, kind: PageKind): string {
  const repaired = `${P8_WEB}/previews/repaired`;
  switch (kind) {
    case 'asis':
      return TARGET === 'source'
        ? `${ORIGIN}${P7_PREVIEWS}/${blockId}-derived.html`
        : `${ORIGIN}${repaired}/${blockId}.html`;
    case 'stress':
      return TARGET === 'source'
        ? `${ORIGIN}${P8_WEB}/previews/${blockId}-longtitle.html`
        : `${ORIGIN}${repaired}/${blockId}-stress.html`;
    case 'w02-5items':
      return TARGET === 'source'
        ? `${ORIGIN}${P8_WEB}/previews/wf-old-02-selfrender-5items.html`
        : `${ORIGIN}${repaired}/wf-old-02-5items.html`;
    case 'w02-22items':
      return TARGET === 'source'
        ? `${ORIGIN}${P7_PREVIEWS}/wf-old-02-derived.html`
        : `${ORIGIN}${repaired}/wf-old-02-22items.html`;
  }
}

/**
 * 邻近对照块页面地址：两态一律访问 P7 原预览（对照块未修复、也不在修复清单，
 * 与运行目标无关——它们本身就是"未受影响对象保持原样"的核对对象）。
 */
const urlNeighbor = (blockId: string): string => `${ORIGIN}${P7_PREVIEWS}/${blockId}-derived.html`;

interface LoadAudit {
  consoleErrors: string[];
  pageErrors: string[];
  httpErrors: string[];
  externalBlocked: number;
  fontRequests: number;
}

/** 打开预览页：拦外网、记控制台/字体、滚动到底与横向容器右端触发懒加载、等待图片就绪。 */
async function loadPreview(
  page: Page,
  url: string,
  viewport: { readonly w: number; readonly h: number },
): Promise<LoadAudit> {
  const audit: LoadAudit = {
    consoleErrors: [],
    pageErrors: [],
    httpErrors: [],
    externalBlocked: 0,
    fontRequests: 0,
  };
  await page.setViewportSize({ width: viewport.w, height: viewport.h });
  page.on('console', (msg) => {
    if (msg.type() === 'error') audit.consoleErrors.push(msg.text().slice(0, 200));
  });
  page.on('pageerror', (err) => audit.pageErrors.push(String(err.message).slice(0, 200)));
  page.on('response', (res) => {
    if (res.status() >= 400) audit.httpErrors.push(`${String(res.status())} ${res.url()}`);
  });
  page.on('request', (req) => {
    if (!req.url().startsWith(`${ORIGIN}/`)) audit.externalBlocked += 1;
    if (req.resourceType() === 'font') audit.fontRequests += 1;
  });
  await page.route('**/*', async (route) => {
    const target = route.request().url();
    if (!target.startsWith(`${ORIGIN}/`)) {
      audit.externalBlocked += 1;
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
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const overflowX = getComputedStyle(el).overflowX;
      if (el.scrollWidth > el.clientWidth + 4 && (overflowX === 'auto' || overflowX === 'scroll')) {
        el.scrollLeft = el.scrollWidth;
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    window.scrollTo(0, 0);
    await Promise.all(
      Array.from(document.images).map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((done) => {
              img.addEventListener('load', () => done(), { once: true });
              img.addEventListener('error', () => done(), { once: true });
            }),
      ),
    );
  });
  await page.waitForTimeout(400);
  return audit;
}

function assertOfflineClean(audit: LoadAudit): void {
  expect(audit.consoleErrors, JSON.stringify(audit.consoleErrors)).toEqual([]);
  expect(audit.pageErrors, JSON.stringify(audit.pageErrors)).toEqual([]);
  expect(audit.httpErrors, JSON.stringify(audit.httpErrors)).toEqual([]);
  expect(audit.externalBlocked).toBe(0);
  expect(audit.fontRequests).toBe(0);
}

async function screenshot(page: Page, name: string): Promise<void> {
  if (TARGET !== 'derived') return;
  await page.screenshot({
    path: resolve(name.includes('/asis/') ? AFTER_ASIS_DIR : AFTER_DIR, `${name}.png`),
  });
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  text: string;
}

interface ClipOffender {
  el: string;
  clipBy: string;
  exceed: Record<string, number>;
}

interface DocOverflow {
  doc: number;
  body: number;
}

/** 文档横向溢出（复现矩阵口径：scrollWidth − clientWidth）。 */
async function docOverflow(page: Page): Promise<DocOverflow> {
  return page.evaluate(() => {
    const doc = document.scrollingElement;
    if (doc === null) throw new Error('scrollingElement 缺失');
    return {
      doc: doc.scrollWidth - doc.clientWidth,
      body: document.body.scrollWidth - document.body.clientWidth,
    };
  });
}

/**
 * 目标元素的墙裁切检查：对每个匹配元素找最近的 overflow hidden/clip 祖先，
 * 元素矩形伸出祖先盒任意一边 >1px 即记 offender（与复现矩阵测量同口径）。
 */
async function wallClip(page: Page, selector: string): Promise<ClipOffender[]> {
  return page.evaluate((sel: string) => {
    const describe = (el: Element): string => {
      const cls = (el.getAttribute('class') ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 5)
        .join(' ');
      return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`;
    };
    const offenders: ClipOffender[] = [];
    for (const el of Array.from(document.querySelectorAll(sel))) {
      if (!(el instanceof HTMLElement)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      let anc = el.parentElement;
      while (anc !== null && anc !== document.body) {
        const acs = getComputedStyle(anc);
        const clipped =
          acs.overflowX === 'hidden' ||
          acs.overflowX === 'clip' ||
          acs.overflowY === 'hidden' ||
          acs.overflowY === 'clip';
        if (clipped) {
          const ar = anc.getBoundingClientRect();
          const over = {
            left: Math.round(ar.left - rect.left),
            top: Math.round(ar.top - rect.top),
            right: Math.round(rect.right - ar.right),
            bottom: Math.round(rect.bottom - ar.bottom),
          };
          const exceed: Record<string, number> = {};
          for (const side of ['left', 'top', 'right', 'bottom'] as const) {
            if (over[side] > 1) exceed[side] = over[side];
          }
          if (Object.keys(exceed).length > 0) {
            offenders.push({ el: describe(el), clipBy: describe(anc), exceed });
          }
          break;
        }
        anc = anc.parentElement;
      }
    }
    return offenders;
  }, selector);
}

/** 全页扫描墙裁切 offender（邻近对照块用：复现轮实测这些块为零裁切）。 */
async function scanAllClipped(page: Page): Promise<ClipOffender[]> {
  return wallClip(page, 'body *');
}

async function boxes(page: Page, selector: string): Promise<Box[]> {
  return page.evaluate((sel: string) => {
    return Array.from(document.querySelectorAll(sel))
      .filter((el): el is HTMLElement => el instanceof HTMLElement)
      .filter((el) => getComputedStyle(el).display !== 'none')
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
          text: (el.textContent ?? '').trim().slice(0, 40),
        };
      });
  }, selector);
}

interface ImgStats {
  count: number;
  unique: number;
  decodedAll: boolean;
  heights: number[];
}

/** 块内 img 统计：数量、地址去重、是否全部解码、所在图框高度集合。 */
async function imgStats(page: Page, blockId: string): Promise<ImgStats> {
  return page.evaluate((id: string) => {
    const imgs = Array.from(
      document.querySelectorAll<HTMLImageElement>(`[data-psb-instance="w16s3-${id}"] img`),
    );
    const srcs = imgs.map((img) => img.getAttribute('src') ?? '');
    const frameHeights = imgs.map((img) => {
      const frame = img.parentElement;
      return frame === null ? 0 : Math.round(frame.getBoundingClientRect().height);
    });
    return {
      count: imgs.length,
      unique: new Set(srcs).size,
      decodedAll: imgs.every((img) => img.naturalWidth > 0),
      heights: frameHeights,
    };
  }, blockId);
}

interface TextProbe {
  html: string;
  buttonCount: number;
  gridColumnless: boolean;
  colSpanCount: number;
}

/** 页面文本与结构性探针（RC-2f 文案 / 列结构）。 */
async function textProbe(page: Page, blockId: string): Promise<TextProbe> {
  return page.evaluate((id: string) => {
    const scoped = document.querySelectorAll(`[data-psb-instance="w16s3-${id}"]`);
    let html = '';
    for (const el of scoped) html += el.outerHTML;
    const root = document.querySelector(`[data-psb-instance="w16s3-${id}"][data-psb-root]`);
    return {
      html,
      buttonCount:
        root === null
          ? document.querySelectorAll(`[data-psb-instance="w16s3-${id}"] button`).length
          : root.querySelectorAll('button').length,
      gridColumnless:
        document.querySelector(`[data-psb-instance="w16s3-${id}"] [class*="grid-cols"]`) === null,
      colSpanCount: document.querySelectorAll(
        `[data-psb-instance="w16s3-${id}"] [class*="col-span"]`,
      ).length,
    };
  }, blockId);
}

interface ResolvedCells {
  resolved: number;
  cells: number;
  columnCount: string;
  zeroBoxes: number;
}

/** wf-old-02 背景图格解析统计（RC-2c；格子保留 bg-cover div 形态，不按 img 计数）。 */
async function resolvedCellStats(page: Page, blockId: string): Promise<ResolvedCells> {
  return page.evaluate((id: string) => {
    const scopeSelector = `[data-psb-instance="w16s3-${id}"]`;
    const root = document.querySelector(scopeSelector);
    const container = root === null ? null : root.querySelector('[class*="columns"]');
    const columnCount = container === null ? 'absent' : getComputedStyle(container).columnCount;
    const cells = Array.from(
      document.querySelectorAll<HTMLElement>(`${scopeSelector} [class*="bg-cover"]`),
    );
    let resolved = 0;
    let zeroBoxes = 0;
    for (const cell of cells) {
      const bg = getComputedStyle(cell).backgroundImage;
      if (bg.includes('sample-images')) resolved += 1;
      const rect = cell.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) zeroBoxes += 1;
    }
    return { resolved, cells: cells.length, columnCount, zeroBoxes };
  }, blockId);
}

interface CardStats {
  count: number;
  imgless: number;
  widths: number[];
  heights: number[];
  aspects: string[];
}

/** 循环卡统计（RC-2d）：数量、无 img 卡、宽度、画幅高/宽高比集合。 */
async function cardStats(page: Page, blockId: string, cardSelector: string): Promise<CardStats> {
  return page.evaluate(
    ({ id, sel }: { id: string; sel: string }) => {
      const cards = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-psb-instance="w16s3-${id}"] ${sel}`),
      );
      const widths: number[] = [];
      const heights: number[] = [];
      const aspects: string[] = [];
      let imgless = 0;
      for (const card of cards) {
        const rect = card.getBoundingClientRect();
        widths.push(Math.round(rect.width));
        heights.push(Math.round(rect.height));
        aspects.push(getComputedStyle(card).aspectRatio);
        if (card.querySelector('img') === null) imgless += 1;
      }
      return { count: cards.length, imgless, widths, heights, aspects };
    },
    { id: blockId, sel: cardSelector },
  );
}

async function expectCommonClean(page: Page, audit: LoadAudit): Promise<DocOverflow> {
  assertOfflineClean(audit);
  const overflow = await docOverflow(page);
  expect(overflow.doc, `文档横向溢出 ${JSON.stringify(overflow)}`).toBeLessThanOrEqual(0);
  return overflow;
}

const uniqueSizes = (values: number[]): number => new Set(values.map((v) => Math.round(v))).size;

/* ------------------------------------------------------------------ */
/* 类一：文字裁切与溢出（RC-1a ~ RC-1e，7 块）                          */
/* ------------------------------------------------------------------ */

const CLASS1 = [
  'hl-new-51',
  'hl-new-50',
  'hl-new-56',
  'fp-new-08',
  'fp-new-29',
  'fp-new-32',
  'fp-new-34',
] as const;

for (const blockId of CLASS1) {
  for (const viewport of VIEWPORTS) {
    test(`${TARGET} RC-1 ${blockId} @${String(viewport.w)}x${String(viewport.h)}：样例与长标题探针均无裁切/越界/隐藏`, async ({
      page,
    }) => {
      const tag = `${String(viewport.w)}x${String(viewport.h)}`;
      for (const kind of ['asis', 'stress'] as const) {
        const pag = kind === 'asis' ? page : await page.context().newPage();
        const audit = await loadPreview(pag, urlFor(blockId, kind), viewport);
        await expectCommonClean(pag, audit);
        if (blockId === 'hl-new-51') {
          const words = await boxes(pag, '[data-psb-instance="w16s3-hl-new-51"] h1 span');
          expect(words.length, '两个词 span 应在').toBe(2);
          const offenders = await wallClip(pag, '[data-psb-instance="w16s3-hl-new-51"] h1 span');
          expect(offenders, JSON.stringify(offenders)).toEqual([]);
          for (const word of words) {
            expect(word.right, `词「${word.text}」右缘越界`).toBeLessThanOrEqual(viewport.w + 1);
            expect(word.left).toBeGreaterThanOrEqual(-1);
            expect(word.top).toBeGreaterThanOrEqual(-1);
          }
        } else if (blockId === 'hl-new-50') {
          const h1 = await boxes(pag, '[data-psb-instance="w16s3-hl-new-50"] h1');
          expect(h1.length).toBe(1);
          const whiteSpace = await pag.evaluate(() => {
            const heading = document.querySelector('[data-psb-instance="w16s3-hl-new-50"] h1');
            if (heading === null) throw new Error('h1 缺失');
            return getComputedStyle(heading).whiteSpace;
          });
          expect(whiteSpace, 'h1 white-space 应为 normal').toBe('normal');
          expect(await wallClip(pag, '[data-psb-instance="w16s3-hl-new-50"] h1')).toEqual([]);
          expect(h1[0]?.right).toBeLessThanOrEqual(viewport.w + 1);
          expect(h1[0]?.left).toBeGreaterThanOrEqual(-1);
        } else if (blockId === 'hl-new-56') {
          const wrap = await pag.evaluate(() => {
            const h1 = document.querySelector('[data-psb-instance="w16s3-hl-new-56"] h1');
            if (h1 === null) throw new Error('h1 缺失');
            return {
              scrollWidth: h1.scrollWidth,
              clientWidth: h1.clientWidth,
              right: h1.getBoundingClientRect().right,
            };
          });
          expect(wrap.scrollWidth, 'h1 内部横向越界应为 0').toBeLessThanOrEqual(
            wrap.clientWidth + 1,
          );
          expect(wrap.right).toBeLessThanOrEqual(viewport.w + 1);
          expect(await wallClip(pag, '[data-psb-instance="w16s3-hl-new-56"] h1')).toEqual([]);
        } else if (blockId === 'fp-new-08') {
          const probe = await pag.evaluate(() => {
            const container = document.querySelector(
              '[data-psb-instance="w16s3-fp-new-08"] .p8-title-band',
            );
            const h1 = document.querySelector('[data-psb-instance="w16s3-fp-new-08"] h1');
            if (container === null || h1 === null) throw new Error('标题带或 h1 缺失');
            const cs = getComputedStyle(container);
            const rect = h1.getBoundingClientRect();
            const doc = document.scrollingElement;
            return {
              transform: cs.transform,
              whiteSpace: getComputedStyle(h1).whiteSpace,
              left: rect.left,
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom,
              docWidth: doc === null ? 0 : doc.clientWidth,
              docHeight: doc === null ? 0 : doc.scrollHeight,
            };
          });
          expect(probe.transform, '标题容器 transform 应为 none').toBe('none');
          expect(probe.whiteSpace, 'h1 white-space 应为 normal').toBe('normal');
          expect(await wallClip(pag, '[data-psb-instance="w16s3-fp-new-08"] h1')).toEqual([]);
          expect(probe.top).toBeGreaterThanOrEqual(-1);
          expect(probe.left).toBeGreaterThanOrEqual(-1);
          expect(probe.right).toBeLessThanOrEqual(probe.docWidth + 1);
          expect(probe.bottom).toBeLessThanOrEqual(probe.docHeight + 1);
          // r5 定向返修：标题与右上参数面板边界盒不得相交（r4 修复版三视口交叠；修复=面板入
          // 文档流、不隐藏不缩字；r4 态先败记录 tmp/r5-fp08-strikeout-*.txt）。
          const overlap = await pag.evaluate(() => {
            const h1 = document.querySelector('[data-psb-instance="w16s3-fp-new-08"] h1');
            const panel = [
              ...document.querySelectorAll('[data-psb-instance="w16s3-fp-new-08"] aside'),
            ].find((el) => (el.textContent ?? '').includes('APERTURE'));
            if (h1 === null || panel === undefined) throw new Error('标题或右上面板缺失');
            const a = h1.getBoundingClientRect();
            const b = panel.getBoundingClientRect();
            const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
            const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
            return {
              area: ix * iy,
              title: { top: a.top, bottom: a.bottom },
              panel: { top: b.top, bottom: b.bottom },
            };
          });
          expect(
            overlap.area,
            `标题与右上面板边界盒不得相交（${JSON.stringify(overlap)}）`,
          ).toBeLessThanOrEqual(1);
        } else if (blockId === 'fp-new-29') {
          const offenders = await wallClip(
            pag,
            '[data-psb-instance="w16s3-fp-new-29"] [class*="font-code text-[10px]"], [data-psb-instance="w16s3-fp-new-29"] [class*="text-secondary tracking-wider"]',
          );
          expect(offenders, JSON.stringify(offenders)).toEqual([]);
          for (const label of await boxes(
            pag,
            '[data-psb-instance="w16s3-fp-new-29"] [class*="font-code text-[10px]"]',
          )) {
            expect(label.right).toBeLessThanOrEqual(viewport.w + 1);
          }
        } else if (blockId === 'fp-new-32') {
          const clamp = await pag.evaluate(() => {
            const desc = document.querySelector('[data-psb-instance="w16s3-fp-new-32"] p');
            if (desc === null) throw new Error('描述 p 缺失');
            const cs = getComputedStyle(desc);
            return {
              lineClamp: cs.webkitLineClamp ?? 'none',
              hidden: desc.scrollHeight - desc.clientHeight,
            };
          });
          expect(clamp.lineClamp, '描述 -webkit-line-clamp 应为 none').toBe('none');
          expect(clamp.hidden, '描述隐藏量应为 0').toBeLessThanOrEqual(1);
          expect(await wallClip(pag, '[data-psb-instance="w16s3-fp-new-32"] p')).toEqual([]);
          const buttons = await boxes(pag, '[data-psb-instance="w16s3-fp-new-32"] button');
          expect(buttons.length, '按钮组两个按钮应在').toBe(2);
          expect(await wallClip(pag, '[data-psb-instance="w16s3-fp-new-32"] button')).toEqual([]);
          const docHeight = await pag.evaluate(() => document.scrollingElement?.scrollHeight ?? 0);
          for (const button of buttons) {
            expect(button.top).toBeGreaterThanOrEqual(-1);
            expect(button.right).toBeLessThanOrEqual(viewport.w + 1);
            expect(button.bottom).toBeLessThanOrEqual(docHeight + 1);
          }
        } else {
          // fp-new-34：三处描述 clamp 移除且零隐藏
          const descs = await pag.evaluate(() => {
            return Array.from(
              document.querySelectorAll<HTMLElement>('[data-psb-instance="w16s3-fp-new-34"] p'),
            ).map((p) => {
              const cs = getComputedStyle(p);
              return {
                lineClamp: cs.webkitLineClamp ?? 'none',
                hidden: p.scrollHeight - p.clientHeight,
                text: (p.textContent ?? '').trim().slice(0, 16),
              };
            });
          });
          expect(descs.length, '三处描述应在').toBe(3);
          for (const desc of descs) {
            expect(desc.lineClamp, `「${desc.text}」-webkit-line-clamp 应为 none`).toBe('none');
            expect(desc.hidden, `「${desc.text}」隐藏量应为 0`).toBeLessThanOrEqual(1);
          }
          expect(await wallClip(pag, '[data-psb-instance="w16s3-fp-new-34"] p')).toEqual([]);
        }
        await screenshot(pag, kind === 'asis' ? `asis/${blockId}-${tag}` : `${blockId}-${tag}`);
        if (pag !== page) await pag.close();
      }
    });
  }
}

/* ------------------------------------------------------------------ */
/* 类二：瀑布流（RC-2a ~ RC-2f，14 块）                                 */
/* ------------------------------------------------------------------ */

for (const blockId of ['wf-old-01', 'wf-old-07'] as const) {
  for (const viewport of [...VIEWPORTS, LG_VIEWPORT]) {
    test(`${TARGET} RC-2a ${blockId} @${String(viewport.w)}x${String(viewport.h)}：img==5 无重复、columns 无伪空列`, async ({
      page,
    }) => {
      const audit = await loadPreview(page, urlFor(blockId, 'asis'), viewport);
      await expectCommonClean(page, audit);
      const stats = await imgStats(page, blockId);
      expect(stats.count, `img 数应为 5（实际 ${String(stats.count)}）`).toBe(5);
      expect(stats.unique, 'img 地址应无重复').toBe(5);
      expect(stats.decodedAll, '全部图片应解码').toBe(true);
      const probe = await textProbe(page, blockId);
      expect(probe.gridColumnless, '网格列类应已移除（columns 布局）').toBe(true);
      const offenders = await wallClip(page, `[data-psb-instance="w16s3-${blockId}"] img`);
      expect(offenders, JSON.stringify(offenders)).toEqual([]);
      await screenshot(page, `asis/${blockId}-${String(viewport.w)}x${String(viewport.h)}`);
    });
  }
}

for (const viewport of VIEWPORTS) {
  test(`${TARGET} RC-2a wf-old-13 @${String(viewport.w)}x${String(viewport.h)}：每簇 1 img、簇并列、横滚容器可滚`, async ({
    page,
  }) => {
    const audit = await loadPreview(page, urlFor('wf-old-13', 'asis'), viewport);
    await expectCommonClean(page, audit);
    const stats = await imgStats(page, 'wf-old-13');
    expect(stats.count, `img 数应为 5（实际 ${String(stats.count)}）`).toBe(5);
    expect(stats.unique, 'img 地址应无重复（同图三现消除）').toBe(5);
    expect(stats.decodedAll).toBe(true);
    // 返工新增（2026-11-19）：横滚容器与簇并列性结构断言。r1 修复曾因拼接 keepCloses:0
    // 吞掉簇收口标签，5 簇层层嵌套、横滚内容塌成单列（verify-waterfall §5 不通过项）；
    // 原 spec 只断言 img 计数与文案，对嵌套破坏不敏感——此处补上防回归。
    const structure = await page.evaluate(() => {
      const doc = document.documentElement;
      const scroller = document.querySelector('#w16s3-wf-old-13--scroll-container');
      const clusters = [
        ...document.querySelectorAll<HTMLElement>('[data-psb-instance="w16s3-wf-old-13"]'),
      ].filter((el) => (el.getAttribute('class') ?? '').includes('w-[480px]'));
      const nested = clusters.some((a) => clusters.some((b) => a !== b && a.contains(b)));
      return {
        hPageOverflowPx: doc.scrollWidth - doc.clientWidth,
        scrollerFound: scroller !== null,
        scrollerOverflowX: scroller === null ? '' : getComputedStyle(scroller).overflowX,
        scrollerScrollable:
          scroller instanceof HTMLElement && scroller.scrollWidth > scroller.clientWidth,
        clusterCount: clusters.length,
        clusterNested: nested,
        clusterWidths: clusters.map((c) => c.offsetWidth),
        imgsPerCluster: clusters.map((c) => c.querySelectorAll('img').length),
      };
    });
    expect(structure.scrollerFound, '横滚容器 #w16s3-wf-old-13--scroll-container 应存在').toBe(
      true,
    );
    expect(structure.scrollerOverflowX, '横滚容器 overflow-x 应为 auto').toBe('auto');
    expect(
      structure.scrollerScrollable,
      '横滚容器内容应超出视口（可横向滚动；r1 曾塌成单列失去横滚）',
    ).toBe(true);
    expect(structure.clusterCount, `簇应为 5 个（实际 ${String(structure.clusterCount)}）`).toBe(5);
    expect(structure.clusterNested, '簇之间不得嵌套（r1 回归：收口标签缺失致层层套娃）').toBe(
      false,
    );
    expect(structure.clusterWidths, '每簇宽度应为 480px（横排簇语义保留）').toEqual([
      480, 480, 480, 480, 480,
    ]);
    expect(structure.imgsPerCluster, '每簇应恰 1 张 img').toEqual([1, 1, 1, 1, 1]);
    expect(structure.hPageOverflowPx, '页面本身不得横向溢出（横向滚动只发生在容器内）').toBe(0);
    await screenshot(page, `asis/wf-old-13-${String(viewport.w)}x${String(viewport.h)}`);
  });
}

for (const blockId of ['wf-old-04', 'wf-old-11'] as const) {
  for (const viewport of [...VIEWPORTS, LG_VIEWPORT]) {
    test(`${TARGET} RC-2b ${blockId} @${String(viewport.w)}x${String(viewport.h)}：无跨列跨行、逐卡有内容`, async ({
      page,
    }) => {
      const audit = await loadPreview(page, urlFor(blockId, 'asis'), viewport);
      await expectCommonClean(page, audit);
      const probe = await textProbe(page, blockId);
      expect(probe.gridColumnless, '网格列类应已移除').toBe(true);
      expect(probe.colSpanCount, 'col-span 类应已移除').toBe(0);
      const stats = await imgStats(page, blockId);
      expect(stats.count).toBe(5);
      expect(stats.unique).toBe(5);
      expect(stats.decodedAll).toBe(true);
      const offenders = await wallClip(page, `[data-psb-instance="w16s3-${blockId}"] img`);
      expect(offenders, JSON.stringify(offenders)).toEqual([]);
      await screenshot(page, `asis/${blockId}-${String(viewport.w)}x${String(viewport.h)}`);
    });
  }
}

for (const viewport of VIEWPORTS) {
  for (const [kind, items] of [
    ['w02-5items', 5],
    ['w02-22items', 22],
  ] as const) {
    test(`${TARGET} RC-2c wf-old-02 ${kind} @${String(viewport.w)}x${String(viewport.h)}：已解析格==${String(items)}、零占位残留`, async ({
      page,
    }) => {
      const audit = await loadPreview(page, urlFor('wf-old-02', kind), viewport);
      await expectCommonClean(page, audit);
      const probe = await textProbe(page, 'wf-old-02');
      expect(probe.html, '页面不得残留 {{ 占位符').not.toContain('{{');
      const cells = await resolvedCellStats(page, 'wf-old-02');
      expect(
        cells.resolved,
        `已解析背景图格应为 ${String(items)}（实际 ${String(cells.resolved)}，总格 ${String(cells.cells)}）`,
      ).toBe(items);
      expect(cells.cells).toBe(items);
      expect(cells.zeroBoxes, '不应有零面积空格').toBe(0);
      expect(cells.columnCount, '容器应为 columns 布局').not.toBe('absent');
      await screenshot(page, `asis/wf-old-02-${kind}-${String(viewport.w)}x${String(viewport.h)}`);
    });
  }
}

for (const viewport of VIEWPORTS) {
  test(`${TARGET} RC-2d wf-old-14 @${String(viewport.w)}x${String(viewport.h)}：单循环 5 卡、无幽灵卡、三档画幅`, async ({
    page,
  }) => {
    const audit = await loadPreview(page, urlFor('wf-old-14', 'asis'), viewport);
    await expectCommonClean(page, audit);
    const stats = await imgStats(page, 'wf-old-14');
    expect(stats.count, 'img 总数应为 5').toBe(5);
    expect(stats.unique).toBe(5);
    expect(stats.decodedAll).toBe(true);
    const cards = await cardStats(page, 'wf-old-14', '.photo-card');
    expect(cards.count, '循环卡应为 5').toBe(5);
    expect(cards.imgless, '无 img 卡应为 0').toBe(0);
    for (const width of cards.widths) {
      expect(width, `卡宽应 >100px（实际 ${String(width)}）`).toBeGreaterThan(100);
    }
    expect(
      uniqueSizes(cards.heights),
      `画幅高度集合 size 应为 3（实际 ${JSON.stringify(cards.heights)}）`,
    ).toBe(3);
    await screenshot(page, `asis/wf-old-14-${String(viewport.w)}x${String(viewport.h)}`);
  });
}

for (const blockId of ['wf-old-15', 'wf-old-16'] as const) {
  for (const viewport of VIEWPORTS) {
    test(`${TARGET} RC-2d ${blockId} @${String(viewport.w)}x${String(viewport.h)}：单轨 5 卡、无空画框、循环档画幅`, async ({
      page,
    }) => {
      const audit = await loadPreview(page, urlFor(blockId, 'asis'), viewport);
      await expectCommonClean(page, audit);
      const stats = await imgStats(page, blockId);
      expect(stats.count, 'img 总数应为 5').toBe(5);
      expect(stats.unique).toBe(5);
      expect(stats.decodedAll).toBe(true);
      const cards = await cardStats(page, blockId, '.p8-card');
      expect(cards.count, '循环卡应为 5').toBe(5);
      expect(cards.imgless, '空 flex-none 单元应为 0').toBe(0);
      for (const width of cards.widths) {
        expect(width, `卡宽应 >100px（实际 ${String(width)}）`).toBeGreaterThan(100);
      }
      const wantAspects = blockId === 'wf-old-15' ? 2 : 3;
      expect(
        new Set(cards.aspects).size,
        `画幅宽高比集合 size 应为 ${String(wantAspects)}（实际 ${JSON.stringify(cards.aspects)}）`,
      ).toBe(wantAspects);
      await screenshot(page, `asis/${blockId}-${String(viewport.w)}x${String(viewport.h)}`);
    });
  }
}

// r5 验收划定：wf-old-03/06/08/09/10-mosaic 为现象类（画幅偏好/统计文案/死控件），
// 未复现空列/空框/重复图/缺图布局缺陷——改动已回退、不计入已修复视觉缺陷；
// RC-2e 画幅交替断言与对应文案断言随之移除（副本与源一致的核对在 tests/w16-s7-p8-derived-manifest.mjs）。

test(`${TARGET} RC-2f 失实计数文案全集清零（四块）与死按钮 span 化（三块）@1366`, async ({
  page,
}) => {
  const viewport = VIEWPORTS[0];
  const texts: Record<string, RegExp[]> = {
    'wf-old-04': [
      /24 ENTRIES CURATED/,
      /FETCH NEXT BATCH \[08 - 16\]/,
      /INDEX 08 \/ 24/,
      /PH-#\d{2}5/,
    ],
    'wf-old-13': [/72 EXP/, /72 EXPOSURES IN ARCHIVE/],
    'wf-old-14': [/TOTAL ENTRIES: 72/, />72</, />24</, /15%/],
  };
  const buttonZero = ['wf-old-04', 'wf-old-13', 'wf-old-14'];
  for (const [blockId, patterns] of Object.entries(texts)) {
    const pag = await page.context().newPage();
    const audit = await loadPreview(pag, urlFor(blockId, 'asis'), viewport);
    await expectCommonClean(pag, audit);
    const probe = await textProbe(pag, blockId);
    for (const pattern of patterns) {
      expect(pattern.test(probe.html), `${blockId} 失实文案 ${String(pattern)} 应已清零`).toBe(
        false,
      );
    }
    if (buttonZero.includes(blockId)) {
      expect(probe.buttonCount, `${blockId} 块根 button 元素数应为 0`).toBe(0);
    }
    await pag.close();
  }
});

/* ------------------------------------------------------------------ */
/* 类三：椭圆渐变/镜像压照片（RC-3a ~ RC-3c，6 块）                     */
/* ------------------------------------------------------------------ */

for (const blockId of ['fp-new-28', 'fp-new-30'] as const) {
  for (const viewport of VIEWPORTS) {
    test(`${TARGET} RC-3a/3c ${blockId} @${String(viewport.w)}x${String(viewport.h)}：前景渐变层与 CSS 镜像清零、照片层完整`, async ({
      page,
    }) => {
      const audit = await loadPreview(page, urlFor(blockId, 'asis'), viewport);
      await expectCommonClean(page, audit);
      const probe = await page.evaluate((id: string) => {
        const scopeSelector = `[data-psb-instance="w16s3-${id}"]`;
        const gradients = document.querySelectorAll(`${scopeSelector} [class*="bg-gradient-to-"]`);
        const radial = document.querySelectorAll(`${scopeSelector} [class*="radial-gradient"]`);
        const scaleX = document.querySelectorAll(`${scopeSelector} [class*="scale-x-"]`);
        let mirrored = 0;
        for (const el of Array.from(document.querySelectorAll(`${scopeSelector} *`))) {
          const transform = getComputedStyle(el).getPropertyValue('transform');
          if (transform.includes('matrix(-1')) mirrored += 1;
        }
        const photos = Array.from(
          document.querySelectorAll<HTMLElement>(`${scopeSelector} [style*="background-image"]`),
        ).map((el) => ({
          bg: getComputedStyle(el).backgroundImage,
          width: Math.round(el.getBoundingClientRect().width),
          height: Math.round(el.getBoundingClientRect().height),
        }));
        return {
          gradients: gradients.length,
          radial: radial.length,
          scaleX: scaleX.length,
          mirrored,
          photos,
        };
      }, blockId);
      expect(probe.gradients, '前景渐变叠加层应清零').toBe(0);
      expect(probe.radial, '椭圆径向渐变层应清零').toBe(0);
      if (blockId === 'fp-new-30') {
        expect(probe.scaleX, 'scale-x 镜像类应清零').toBe(0);
        expect(probe.mirrored, 'transform matrix(-1 …) 应清零').toBe(0);
      }
      expect(probe.photos.length, '两个照片层应保留').toBe(2);
      for (const photo of probe.photos) {
        expect(photo.bg).toContain('sample-images');
        expect(photo.width).toBeGreaterThan(0);
        expect(photo.height).toBeGreaterThan(0);
      }
      await screenshot(page, `asis/${blockId}-${String(viewport.w)}x${String(viewport.h)}`);
    });
  }
}

for (const blockId of ['fp-new-24', 'fp-new-10', 'fp-new-19', 'fp-new-05'] as const) {
  for (const viewport of [VIEWPORTS[0], VIEWPORTS[2]]) {
    test(`${TARGET} RC-3b ${blockId} @${String(viewport.w)}x${String(viewport.h)}：照片层 mask=none、装饰环 mask 保留`, async ({
      page,
    }) => {
      const audit = await loadPreview(page, urlFor(blockId, 'asis'), viewport);
      await expectCommonClean(page, audit);
      const probe = await page.evaluate((id: string) => {
        const scopeSelector = `[data-psb-instance="w16s3-${id}"]`;
        const photo = document.querySelector(`${scopeSelector} [style*="background-image"]`);
        if (photo === null) throw new Error('照片层缺失');
        const photoCs = getComputedStyle(photo);
        const ring = document.querySelector(`${scopeSelector} [class*="circle_at_center"]`);
        return {
          mask: photoCs.getPropertyValue('mask-image').trim(),
          webkitMask: photoCs.getPropertyValue('-webkit-mask-image').trim(),
          ringMask:
            ring === null ? 'absent' : getComputedStyle(ring).getPropertyValue('mask-image').trim(),
          labelHits: (document.body.innerHTML ?? '').match(/MASK: ELLIPSE_CENTER/g)?.length ?? 0,
        };
      }, blockId);
      expect(probe.mask, '照片层 mask-image 应为 none').toBe('none');
      expect(probe.webkitMask, '照片层 -webkit-mask-image 应为 none').toBe('none');
      if (blockId === 'fp-new-05') {
        expect(probe.ringMask, '圆环装饰层 mask 应保留（非 none）').not.toBe('none');
        expect(probe.labelHits, '失实标签 MASK: ELLIPSE_CENTER 应清零').toBe(0);
      }
      await screenshot(page, `asis/${blockId}-${String(viewport.w)}x${String(viewport.h)}`);
    });
  }
}

/* ------------------------------------------------------------------ */
/* 邻近对照（执行令 §5：未受影响对象保持原样，零回归）                   */
/* ------------------------------------------------------------------ */

const CLASS1_NEIGHBORS = ['hl-new-52', 'hl-new-63', 'hl-new-68', 'fp-new-25', 'fp-new-06'] as const;
for (const blockId of CLASS1_NEIGHBORS) {
  for (const viewport of VIEWPORTS) {
    test(`${TARGET} 对照 ${blockId} @${String(viewport.w)}x${String(viewport.h)}：零裁切、零溢出、零错误`, async ({
      page,
    }) => {
      const audit = await loadPreview(page, urlNeighbor(blockId), viewport);
      assertOfflineClean(audit);
      const overflow = await docOverflow(page);
      expect(overflow.doc).toBeLessThanOrEqual(0);
      const offenders = (await scanAllClipped(page)).filter(
        (item) => Math.max(...Object.values(item.exceed)) > 1,
      );
      expect(offenders, JSON.stringify(offenders)).toEqual([]);
      await screenshot(page, `asis/${blockId}-${String(viewport.w)}x${String(viewport.h)}`);
    });
  }
}

const CLASS2_NEIGHBORS = ['wf-old-05', 'wf-old-12'] as const;
for (const blockId of CLASS2_NEIGHBORS) {
  for (const viewport of VIEWPORTS) {
    test(`${TARGET} 对照 ${blockId} @${String(viewport.w)}x${String(viewport.h)}：横滚单轨正常、图片可解码`, async ({
      page,
    }) => {
      const audit = await loadPreview(page, urlNeighbor(blockId), viewport);
      assertOfflineClean(audit);
      const overflow = await docOverflow(page);
      expect(overflow.doc).toBeLessThanOrEqual(0);
      const stats = await imgStats(page, blockId);
      expect(stats.count).toBe(5);
      expect(stats.unique).toBe(5);
      expect(stats.decodedAll).toBe(true);
      await screenshot(page, `asis/${blockId}-${String(viewport.w)}x${String(viewport.h)}`);
    });
  }
}

const CLASS3_NEIGHBORS = ['fp-new-07', 'fp-new-09', 'fp-new-12'] as const;
for (const blockId of CLASS3_NEIGHBORS) {
  for (const viewport of [VIEWPORTS[0], VIEWPORTS[2]]) {
    test(`${TARGET} 对照 ${blockId} @${String(viewport.w)}x${String(viewport.h)}：线性渐变遮罩未被误伤`, async ({
      page,
    }) => {
      const audit = await loadPreview(page, urlNeighbor(blockId), viewport);
      assertOfflineClean(audit);
      const overflow = await docOverflow(page);
      expect(overflow.doc).toBeLessThanOrEqual(0);
      const mask = await page.evaluate((id: string) => {
        const photo = document.querySelector(
          `[data-psb-instance="w16s3-${id}"] [style*="background-image"]`,
        );
        if (photo === null) throw new Error('照片层缺失');
        const cs = getComputedStyle(photo);
        return {
          mask: cs.getPropertyValue('mask-image').trim(),
          webkitMask: cs.getPropertyValue('-webkit-mask-image').trim(),
        };
      }, blockId);
      expect(mask.mask === 'none' && mask.webkitMask === 'none', '线性遮罩应保持非 none').toBe(
        false,
      );
      await screenshot(page, `asis/${blockId}-${String(viewport.w)}x${String(viewport.h)}`);
    });
  }
}
