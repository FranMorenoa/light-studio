/**
 * W16-S7-P8「极简单图大标题页」真实浏览器复现脚本（只读勘验 + 仓内 P8 目录产出）。
 *
 * 做三件事：
 * 1. 依据 P7 derived 预览生成 12 份「长中文标题自渲副本」（只换标题/描述文本，
 *    图片与结构不动），写入 review-assets/w16-s7-p8-visual-layout-repair/previews/。
 * 2. 启动 tests/visual/serve-site.mjs 静态服务（端口 4629，本类专用；只杀自己
 *    spawn 的子进程）。
 * 3. Playwright chromium 逐候选 × 3 视口 × 2 状态（asis / longtitle）截图 + DOM
 *    裁切测量 + 控制台错误 + 网络记录（拦截非 127.0.0.1 请求并计数）。
 *
 * 用法：node scripts/w16-s7-p8-repro-minimal-title.mjs
 */
import { spawn } from 'node:child_process';
import net from 'node:net';
import { mkdir, writeFile, readFile, access, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P7_PREVIEWS = join(REPO, 'apps/site-runtime/review-assets/w16-s7-p7-human-review/previews');
const P8_ROOT = join(REPO, 'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair');
const P8_PREVIEWS = join(P8_ROOT, 'previews');
const BEFORE = join(P8_ROOT, 'screenshots/before');
const BEFORE_ASIS = join(BEFORE, 'asis');
const EVIDENCE = join(P8_ROOT, 'evidence');

const PORT = 4631; // 场景报告分给本类的槽位之一；4629/4630 已被并行会话的同类服务占用（实测 netstat：PID 32520/23044），按硬边界不终止他人进程，改占剩余的 4631
const BASE_URL = `http://127.0.0.1:${PORT}`;
const VIEWPORTS = [
  { w: 1366, h: 900 },
  { w: 768, h: 900 },
  { w: 390, h: 844 },
];

/** 长标题探针用的现实中文文案（摄影站语境，非真实用户数据，仅触发用）。 */
const T = {
  twoWordA: '结构与瞬间的构成',
  twoWordB: '透视与叙事的边界',
  site16: '山川与日常：一个摄影师的行走笔记',
  site21: '山川与日常：关于时间、光线与沉默的漫长对话',
  desc90:
    '混凝土表面在低角度晨光下显出细密的颗粒与裂隙，阴影沿着结构的缝隙缓慢移动，画面在严格的秩序与偶然的光斑之间保持着一种克制的平衡，近乎沉默地记录下城市清晨的姿态。',
};

const CANDIDATES = [
  {
    id: 'hl-new-51',
    note: '35%/65% 分栏 + 根锁屏',
    edits: [
      { find: 'STRUCTURAL', replace: T.twoWordA },
      { find: 'PERSPECTIVE', replace: T.twoWordB },
    ],
  },
  {
    id: 'hl-new-50',
    note: 'nowrap 大标题 + 65vh/35vh 分割',
    edits: [{ find: 'MONOLITHIC HORIZON', replace: T.site16 }],
  },
  {
    id: 'hl-new-63',
    note: '520/640/820px 写死高度 hero',
    edits: [
      { find: 'STRUCTURAL', replace: '结构与瞬间' },
      { find: 'PERSPECTIVE', replace: '混凝土的诗意与秩序' },
    ],
  },
  {
    id: 'hl-new-52',
    note: '48–136px 巨字双行带 + 根锁屏',
    edits: [
      { find: 'MONOLITHIC', replace: T.twoWordA },
      { find: 'HORIZON', replace: '混凝土的诗意与秩序' },
    ],
  },
  {
    id: 'hl-new-56',
    note: '68–210px 巨字 + 根无裁切墙',
    edits: [{ find: 'MONOLITH // 01', replace: '结构与瞬间 // 01' }],
  },
  {
    id: 'hl-new-68',
    note: '底对齐 + 根锁屏 justify-end',
    edits: [{ find: 'MONOLITHIC HORIZON', replace: T.site21 }],
  },
  {
    id: 'fp-new-29',
    note: '外层 min-h-screen + 内层 h-screen',
    edits: [
      { regex: /(w16s3-fp-new-29">\s*)RASTER(\s*<)/g, replace: '$1序列与节奏$2', count: 1 },
      { find: 'CADENCE', replace: '城市的几何秩序' },
    ],
  },
  {
    id: 'fp-new-32',
    note: '64vh 全景带 + line-clamp-3',
    edits: [
      { find: 'INVERTED', replace: '倒置的虚空' },
      { regex: /(w16s3-fp-new-32">)VOID(<\/span>)/g, replace: '$1城市的几何秩序$2', count: 1 },
      {
        regex: /(<p class="[^"]*line-clamp-3[^"]*"[^>]*>)[^<]*(<\/p>)/g,
        replace: `$1${T.desc90}$2`,
        count: 1,
      },
    ],
  },
  {
    id: 'fp-new-34',
    note: '三卡片 line-clamp-2 隐藏截断',
    edits: [
      { find: 'VERTICAL CANTILEVER', replace: '竖向悬挑的混凝土结构' },
      { find: 'DIALECTIC MASS', replace: '对偶质量与力学平衡' },
      { find: 'OBLIQUE HORIZON', replace: '斜向地平线与消失点' },
      {
        regex: /(<p class="[^"]*line-clamp-2[^"]*"[^>]*>)[^<]*(<\/p>)/g,
        replace: `$1${T.desc90}$2`,
        count: 3,
      },
    ],
  },
  {
    id: 'fp-new-08',
    note: '旋转 90° + whitespace-nowrap 标题',
    edits: [{ find: 'OPTICAL FLUX', replace: '光学流变：非对称出血的构图实验与反差叙事' }],
  },
  {
    id: 'fp-new-25',
    note: 'clamp 超大标题（与 fp-old-30 逐字孪生）',
    edits: [
      { find: 'Linear', replace: '线性渐变' },
      { find: 'Gradation', replace: '光与影的漫长过渡' },
    ],
  },
  {
    id: 'fp-new-06',
    note: '卡片 min-h-[380px] lg:h-[460px] overflow-hidden',
    edits: [
      {
        regex: /FIG\. #(\d\d) \/ FRAME 12/g,
        replace: 'FIG. #$1 / 第十二画幅·序列与拍摄批次记录',
        count: 5,
      },
    ],
  },
];

async function ensureFreshDir(dir) {
  await mkdir(dir, { recursive: true });
}
async function assertNew(file) {
  try {
    await access(file);
    throw new Error(`目标文件已存在，禁止覆盖：${file}`);
  } catch (error) {
    if (error && /** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error;
  }
}

/** 生成自渲副本：逐条替换并核对替换次数，失败即中止该候选。 */
async function generateLongtitleCopies() {
  await ensureFreshDir(P8_PREVIEWS);
  const made = [];
  for (const cand of CANDIDATES) {
    const src = join(P7_PREVIEWS, `${cand.id}-derived.html`);
    let html = await readFile(src, 'utf8');
    const log = [];
    for (const edit of cand.edits) {
      if (edit.regex) {
        const matches = html.match(edit.regex) ?? [];
        if (matches.length !== edit.count) {
          throw new Error(
            `${cand.id}：正则替换命中 ${matches.length} 次，期望 ${edit.count}，中止`,
          );
        }
        html = html.replace(edit.regex, edit.replace);
        log.push(`regex×${matches.length}`);
      } else {
        const n = html.split(edit.find).length - 1;
        if (n !== 1)
          throw new Error(`${cand.id}：字面量「${edit.find}」命中 ${n} 次，期望 1，中止`);
        html = html.split(edit.find).join(edit.replace);
        log.push(`「${edit.find}」×1`);
      }
    }
    const out = join(P8_PREVIEWS, `${cand.id}-longtitle.html`);
    // 自渲副本是本轮自产文件，允许重跑覆盖；既有历史文件仍由 assertNew 保护。
    await unlink(out).catch(() => {});
    await writeFile(out, html, 'utf8');
    made.push(`${cand.id}-longtitle.html（${log.join('，')}）`);
  }
  return made;
}

/** 端口空闲探测：被占即退出，绝不终止任何既有进程。 */
function assertPortFree(port) {
  return new Promise((resolveFree, rejectBusy) => {
    const probe = net.createServer();
    probe.once('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        rejectBusy(
          new Error(`端口 ${port} 已被占用（他人进程），本脚本不终止任何既有进程，请人工确认。`),
        );
      } else {
        rejectBusy(error);
      }
    });
    probe.listen(port, '127.0.0.1', () => {
      probe.close(() => resolveFree());
    });
  });
}

/** 启动静态服务并等待就绪信号。 */
function startServer() {
  return new Promise((resolveReady, rejectFail) => {
    const child = spawn(
      process.execPath,
      [join(REPO, 'tests/visual/serve-site.mjs'), '--root', REPO, '--port', String(PORT)],
      { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let ready = false;
    const timer = setTimeout(() => {
      if (!ready) {
        child.kill();
        rejectFail(new Error('静态服务 15 秒内未就绪'));
      }
    }, 15_000);
    child.stdout.on('data', (chunk) => {
      const text = String(chunk);
      process.stdout.write(`[serve] ${text}`);
      if (text.includes('serving:')) {
        ready = true;
        clearTimeout(timer);
        resolveReady(child);
      }
    });
    child.stderr.on('data', (chunk) => process.stderr.write(`[serve:err] ${String(chunk)}`));
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (!ready) rejectFail(new Error(`静态服务提前退出，code=${code}`));
    });
  });
}

/** 页内测量：裁切、横向越界、行数钳制、锁屏根节点。 */
async function measurePage(page) {
  return page.evaluate(() => {
    const doc = document.scrollingElement;
    const body = document.body;
    const clampHidden = [];
    const clipped = [];
    const ownOverflow = [];

    let mainInfo = null;

    const describe = (el) => {
      const cls = (el.getAttribute('class') ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 6)
        .join(' ');
      return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`;
    };

    for (const el of document.querySelectorAll('body *')) {
      if (!(el instanceof HTMLElement)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;

      if (el.tagName === 'MAIN') {
        mainInfo = {
          height: Math.round(rect.height),
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          overflow: cs.overflow,
        };
      }

      // 行数钳制：可见高度 < 内容高度 = 文本被藏起
      const lineClamp =
        cs.webkitLineClamp && cs.webkitLineClamp !== 'none' ? Number(cs.webkitLineClamp) : 0;
      if (lineClamp > 0 && el.scrollHeight - el.clientHeight > 1) {
        clampHidden.push({
          el: describe(el),
          lineClamp,
          visible: el.clientHeight,
          hiddenPx: el.scrollHeight - el.clientHeight,
          textLen: (el.textContent ?? '').trim().length,
        });
      }

      // 祖先裁切墙：元素矩形伸出 overflow hidden/clip 祖先盒
      let anc = el.parentElement;
      while (anc && anc !== document.body) {
        const acs = getComputedStyle(anc);
        const ox = acs.overflowX;
        const oy = acs.overflowY;
        if (ox === 'hidden' || ox === 'clip' || oy === 'hidden' || oy === 'clip') {
          const ar = anc.getBoundingClientRect();
          const over = {
            left: Math.round(ar.left - rect.left),
            top: Math.round(ar.top - rect.top),
            right: Math.round(rect.right - ar.right),
            bottom: Math.round(rect.bottom - ar.bottom),
          };
          const exceed = {};
          for (const side of ['left', 'top', 'right', 'bottom']) {
            if (over[side] > 1) exceed[side] = over[side];
          }
          if (Object.keys(exceed).length > 0) {
            clipped.push({
              el: describe(el),
              text: (el.textContent ?? '').trim().slice(0, 24),
              clipBy: describe(anc),
              exceed,
            });
          }
          break;
        }
        anc = anc.parentElement;
      }

      // 自身内容溢出盒（有裁切或可滚动时才有意义）
      const hasTextChild = Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && n.textContent.trim().length > 0,
      );
      if (hasTextChild) {
        const dw = el.scrollWidth - el.clientWidth;
        const dh = el.scrollHeight - el.clientHeight;
        const anyHidden =
          cs.overflowX !== 'visible' ||
          cs.overflowY !== 'visible' ||
          el.tagName === 'BODY' ||
          el.tagName === 'HTML';
        if (anyHidden && (dw > 1 || dh > 1)) {
          ownOverflow.push({
            el: describe(el),
            dw,
            dh,
            text: (el.textContent ?? '').trim().slice(0, 24),
          });
        }
      }
    }

    // 去重：同一元素 + 同一裁切墙只留一条
    const seen = new Set();
    const uniq = (list, keyFn) =>
      list.filter((item) => {
        const key = keyFn(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      hOverflowDoc: doc.scrollWidth - doc.clientWidth,
      hOverflowBody: body.scrollWidth - body.clientWidth,
      mainInfo,
      clipped: uniq(clipped, (x) => `${x.el}|${x.clipBy}|${Object.keys(x.exceed).join(',')}`).slice(
        0,
        20,
      ),
      clampHidden: uniq(clampHidden, (x) => `${x.el}|${x.lineClamp}`).slice(0, 10),
      ownOverflow: uniq(ownOverflow, (x) => `${x.el}|${x.dw}|${x.dh}`).slice(0, 20),
      h1Font: (() => {
        const h1 = document.querySelector('h1, h2');
        return h1 ? getComputedStyle(h1).fontFamily : null;
      })(),
    };
  });
}

async function main() {
  console.log('== 1) 生成长标题自渲副本 ==');
  const made = await generateLongtitleCopies();
  made.forEach((x) => console.log('  ' + x));

  console.log('== 2) 端口探测与静态服务 ==');
  await assertPortFree(PORT);
  console.log(`  端口 ${PORT} 空闲`);
  const server = await startServer();

  await ensureFreshDir(BEFORE_ASIS);
  await ensureFreshDir(EVIDENCE);
  const measurementsPath = join(EVIDENCE, 'repro-minimal-title-measurements.json');
  await assertNew(measurementsPath);

  const records = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1366, height: 900 },
      deviceScaleFactor: 1,
    });

    for (const cand of CANDIDATES) {
      for (const state of ['asis', 'longtitle']) {
        const url =
          state === 'asis'
            ? `${BASE_URL}/apps/site-runtime/review-assets/w16-s7-p7-human-review/previews/${cand.id}-derived.html`
            : `${BASE_URL}/apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair/previews/${cand.id}-longtitle.html`;
        for (const vp of VIEWPORTS) {
          const page = await context.newPage();
          await page.setViewportSize({ width: vp.w, height: vp.h });
          const consoleErrors = [];
          const httpErrors = [];
          let externalBlocked = 0;
          const requests = [];
          let fontRequests = 0;
          page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 300));
          });
          page.on('pageerror', (err) =>
            consoleErrors.push(`pageerror: ${String(err.message).slice(0, 300)}`),
          );
          page.on('response', (res) => {
            if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
          });
          page.on('request', (req) => {
            const u = req.url();
            if (!u.startsWith(`${BASE_URL}/`)) externalBlocked += 1;
            if (req.resourceType() === 'font') fontRequests += 1;
            if (requests.length < 300)
              requests.push(`${req.resourceType()} ${u.replace(BASE_URL, '')}`);
          });
          await page.route('**/*', (route) => {
            const u = route.request().url();
            if (!u.startsWith(`${BASE_URL}/`)) {
              externalBlocked += 1;
              return route.abort();
            }
            return route.continue();
          });

          const loadErrors = [];
          try {
            await page.goto(url, { waitUntil: 'load', timeout: 20_000 });
          } catch (error) {
            loadErrors.push(String(error.message).slice(0, 200));
          }
          // 触发懒加载：滚到底再回顶
          await page.evaluate(async () => {
            window.scrollTo(0, document.body.scrollHeight);
            await new Promise((r) => setTimeout(r, 200));
            window.scrollTo(0, 0);
          });
          await page.waitForTimeout(400);

          const measure = await measurePage(page);
          const shotDir = state === 'asis' ? BEFORE_ASIS : BEFORE;
          const shot = join(shotDir, `${cand.id}-${vp.w}x${vp.h}.png`);
          await assertNew(shot);
          await page.screenshot({ path: shot });

          records.push({
            id: cand.id,
            state,
            viewport: `${vp.w}x${vp.h}`,
            url,
            consoleErrors,
            httpErrors,
            loadErrors,
            externalBlocked,
            fontRequests,
            requestCount: requests.length,
            requests,
            measure,
            screenshot: shot,
          });
          console.log(
            `  ${cand.id} [${state}] ${vp.w}x${vp.h}: hOverflow=${measure.hOverflowDoc} clipped=${measure.clipped.length} clampHidden=${measure.clampHidden.length} fontReq=${fontRequests} extBlocked=${externalBlocked} consoleErr=${consoleErrors.length}`,
          );
          await page.close();
        }
      }
    }
    await context.close();
  } finally {
    if (browser) await browser.close();
    server.kill();
    await new Promise((r) => setTimeout(r, 300));
  }

  await writeFile(measurementsPath, JSON.stringify(records, null, 2), 'utf8');
  console.log(`== 完成：测量数据 → ${measurementsPath}`);
}

main().catch((error) => {
  console.error(`复现脚本失败：${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
