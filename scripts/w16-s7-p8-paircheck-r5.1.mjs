/**
 * P8 r5.1 配对证据。沿用 r5 的 Chromium、静态预览与视口。
 * 每次实采独占创建目录，逐侧落盘。--verify 只读复算，--self-test 使用内存夹具。
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '..');
const WEB = '/apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair';
const P8 = path.join(ROOT, WEB.slice(1));
const SAMPLE_PATH = '/w16-s7-p6-asset-review/sample-images/';
const VIEWPORTS = ['1366x900', '768x900', '390x844'];
const IDS = [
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
  'wf-old-02-22items',
];
const SIDES = { before: 'source-r5', after: 'repaired' };
const CASES = IDS.flatMap((id) => VIEWPORTS.map((viewport) => ({ id, viewport })));
const args = process.argv.slice(2);
const versionAt = args.indexOf('--version');
const version = versionAt === -1 ? 'pair-r5.1' : args[versionAt + 1];
if (versionAt !== -1) args.splice(versionAt, 2);
assert.match(version ?? '', /^pair-r5\.1(?:-r[2-9]\d*|-r1\d+)?$/);
assert(args.length === 0 || (args.length === 1 && ['--self-test', '--verify'].includes(args[0])));
const RUN = path.join(P8, 'evidence/pair-r5.1', version);
const SHOTS = path.join(P8, 'screenshots', version);
const sha256 = (content) => createHash('sha256').update(content).digest('hex');
const fingerprint = (urls) => sha256(JSON.stringify(urls));
const save = (file, content) => writeFile(file, content, { flag: 'wx' });
const saveJson = (file, value) => save(file, JSON.stringify(value, null, 2) + '\n');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

async function requireFresh(dir) {
  try {
    await lstat(dir);
    assert.fail('输出目标已存在，请换用新 --version：' + dir);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function startServer() {
  for (const port of [4629, 4630, 4631]) {
    const child = spawn(
      process.execPath,
      ['tests/visual/serve-site.mjs', '--root', ROOT, '--port', String(port)],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const base = 'http://127.0.0.1:' + port;
    const outcome = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code) => resolve(code));
      child.stdout.on('data', (data) => {
        process.stdout.write(data);
        if (String(data).includes(base)) resolve(0);
      });
      child.stderr.on('data', (data) => process.stderr.write(data));
    });
    if (outcome === 0 && child.exitCode === null) return { base, child };
    if (outcome !== 3) throw new Error('静态服务退出，状态码 ' + outcome);
  }
  throw new Error('4629、4630、4631 均被占用');
}

function observeRequests(page, base) {
  const audit = {
    consoleErrors: [],
    pageErrors: [],
    requests: [],
    httpErrors: [],
    requestFailures: [],
    externalRequests: [],
    fontRequests: [],
  };
  const pending = new Map();
  let phase = 'page';
  page.on('console', (message) => {
    if (message.type() === 'error') audit.consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => audit.pageErrors.push(error.message));
  page.on('request', (request) => {
    const url = request.url();
    const entry = {
      url,
      type: request.resourceType(),
      phase,
      status: null,
      mime: null,
      finished: false,
    };
    audit.requests.push(entry);
    pending.set(request, entry);
    if (/^https?:/i.test(url) && new URL(url).origin !== base) audit.externalRequests.push(url);
    if (entry.type === 'font') audit.fontRequests.push(url);
  });
  page.on('response', (response) => {
    const entry = pending.get(response.request());
    if (!entry) return;
    entry.status = response.status();
    entry.mime = response.headers()['content-type'] ?? null;
    if (entry.status >= 400) audit.httpErrors.push({ url: entry.url, status: entry.status });
  });
  page.on('requestfinished', (request) => {
    const entry = pending.get(request);
    if (entry) entry.finished = true;
  });
  page.on('requestfailed', (request) => {
    audit.requestFailures.push({
      url: request.url(),
      phase: pending.get(request)?.phase ?? phase,
      error: request.failure(),
    });
  });
  return {
    audit,
    startDecodeProbe: () => {
      phase = 'css-decode-probe';
    },
  };
}

/** 浏览器中的采集器。只遍历 document tree 中有布局盒且可见的照片容器。 */
async function collectPhotos(page) {
  return page.evaluate(async () => {
    // CSSOM 把 URL 序列化为带双引号的 token。先消耗普通字符串，排除字符串中的 url 字样。
    const urlTokens = /url\("((?:\\[\s\S]|[^"\\])*)"\)|"(?:\\[\s\S]|[^"\\])*"/gi;
    const cssUnescape = (value) =>
      value.replace(/\\(?:([a-f\d]{1,6})[\t\n\f\r ]?|([\s\S]))/gi, (_, hex, escaped) => {
        if (hex === undefined) return escaped;
        const point = Number.parseInt(hex, 16);
        return String.fromCodePoint(point > 0 && point <= 0x10ffff ? point : 0xfffd);
      });
    const elements = [...document.querySelectorAll('*')];
    const references = [];
    const skipped = [];
    const styles = [];
    function background(element, node, style, pseudo = null) {
      if (style.backgroundImage === 'none') return;
      const urls = [...style.backgroundImage.matchAll(urlTokens)]
        .filter((match) => match[1] !== undefined)
        .map((match) => new URL(cssUnescape(match[1]), document.baseURI).href);
      const visible =
        element.getClientRects().length > 0 &&
        style.visibility === 'visible' &&
        style.display !== 'none' &&
        (pseudo === null || !['none', 'normal'].includes(style.content));
      styles.push({ node, pseudo, computed: style.backgroundImage, visible, urls });
      if (!visible) return;
      urls.forEach((url, urlIndex) => {
        references.push({ channel: 'css-background', node, pseudo, urlIndex, url });
      });
    }

    const nodes = new Map(elements.map((element, index) => [element, index]));
    const decodeJobs = [];
    function visit(element) {
      const node = { index: nodes.get(element), tag: element.localName };
      const style = getComputedStyle(element);
      background(element, node, style);
      if (element instanceof HTMLImageElement) {
        const details = {
          channel: 'img',
          node,
          url: element.currentSrc,
          src: element.getAttribute('src'),
          srcset: element.getAttribute('srcset'),
          sizes: element.getAttribute('sizes'),
          loading: element.loading,
          pictureSources: [...(element.closest('picture')?.querySelectorAll('source') ?? [])].map(
            (source) => ({
              srcset: source.getAttribute('srcset'),
              sizes: source.getAttribute('sizes'),
              type: source.getAttribute('type'),
              media: source.getAttribute('media'),
            }),
          ),
        };
        if (element.getClientRects().length > 0 && style.visibility === 'visible') {
          references.push(details);
          decodeJobs.push(
            (async () => {
              try {
                await element.decode();
                details.decode = {
                  ok: element.naturalWidth > 0,
                  width: element.naturalWidth,
                  height: element.naturalHeight,
                };
              } catch (error) {
                details.decode = { ok: false, error: String(error) };
              }
              details.url = element.currentSrc;
              details.complete = element.complete;
            })(),
          );
        } else {
          skipped.push(details);
        }
      }
      background(element, node, getComputedStyle(element, '::before'), '::before');
      for (const child of element.children) visit(child);
      background(element, node, getComputedStyle(element, '::after'), '::after');
    }
    visit(document.documentElement);
    await Promise.all(decodeJobs);
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement;
    return {
      references,
      dom: {
        elementCount: elements.length,
        imgCount: document.images.length,
        skippedImages: skipped,
        backgrounds: styles,
      },
      overflow: {
        scrollWidth,
        clientWidth,
        scrollHeight,
        clientHeight,
        horizontalPx: scrollWidth - clientWidth,
        verticalPx: scrollHeight - clientHeight,
      },
    };
  });
}

async function measureOverlap(page, id) {
  return page.evaluate((id) => {
    const rect = (element) => element.getBoundingClientRect().toJSON();
    const bounds = (a, b) => {
      const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return { width, height, area: width * height };
    };
    const instance = '[data-psb-instance="w16s3-' + id + '"]';
    if (id === 'fp-new-08') {
      const h1 = document.querySelector(instance + ' h1');
      const panel = [...document.querySelectorAll(instance + ' aside')].find((element) =>
        element.textContent.includes('APERTURE'),
      );
      if (!h1 || !panel) return { missing: true };
      const title = rect(h1);
      const parameters = rect(panel);
      return { missing: false, title, parameters, overlap: bounds(title, parameters) };
    }
    const labels = [...document.querySelectorAll(instance)]
      .filter(
        (element) =>
          /^(RASTER_S01|APEX_NODE)/.test(element.textContent.trim()) &&
          element.children.length === 0,
      )
      .map((element) => ({ text: element.textContent.trim(), rect: rect(element) }));
    const bodies = [...document.querySelectorAll(instance + ' p')].map(rect);
    const intersections = labels.flatMap((label) =>
      bodies.map((body, bodyIndex) => ({
        label: label.text,
        bodyIndex,
        ...bounds(label.rect, body),
      })),
    );
    return { labels, bodies, intersections };
  }, id);
}

const normalize = (raw, base) => (raw.startsWith(base + '/') ? raw.slice(base.length) : raw);
const pagePath = (id, side) => WEB + '/previews/' + SIDES[side] + '/' + id + '.html';
const shotName = (id, viewport) => id + '-' + viewport + '.png';

async function capture(browser, base, { id, viewport }, side) {
  const [width, height] = viewport.split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  const { audit, startDecodeProbe } = observeRequests(page, base);
  try {
    await page.route('**/*', (route) => {
      const target = new URL(route.request().url());
      return /^https?:$/.test(target.protocol) && target.origin !== base
        ? route.abort('blockedbyclient')
        : route.continue();
    });
    const documentPath = pagePath(id, side);
    const response = await page.goto(base + documentPath, { waitUntil: 'networkidle' });
    const documentSha256 = sha256(await response.body());
    await page.evaluate(async () => {
      window.scrollTo(0, document.body.scrollHeight);
      const rail = document.querySelector('[class*="overflow-x-auto"]');
      if (rail) rail.scrollLeft = rail.scrollWidth;
      await new Promise((resolve) => setTimeout(resolve, 400));
      window.scrollTo(0, 0);
      await document.fonts.ready;
    });
    const { references, dom, overflow } = await collectPhotos(page);
    await page.waitForLoadState('networkidle');
    const measure = id === 'fp-new-08' || (id === 'fp-new-29' && viewport === '390x844');
    const overlap = measure ? await measureOverlap(page, id) : null;
    const screenshot = 'screenshots/' + version + '/' + side + '/' + shotName(id, viewport);
    const png = await page.screenshot({ fullPage: true });
    await save(path.join(P8, screenshot), png);

    // CSS 背景无对应 HTMLImageElement。截图后用独立的浏览器解码探针检查图片负载。
    const cssUrls = [
      ...new Set(
        references.filter((ref) => ref.channel === 'css-background').map((ref) => ref.url),
      ),
    ];
    startDecodeProbe();
    const cssDecodes = await page.evaluate(
      async (urls) =>
        Promise.all(
          urls.map(async (url) => {
            const probe = new Image();
            probe.src = url;
            try {
              await probe.decode();
              return {
                url,
                ok: probe.naturalWidth > 0,
                width: probe.naturalWidth,
                height: probe.naturalHeight,
              };
            } catch (error) {
              return { url, ok: false, error: String(error) };
            }
          }),
        ),
      cssUrls,
    );
    await page.waitForLoadState('networkidle');
    const decoded = new Map(cssDecodes.map((item) => [item.url, item]));
    const photoReferences = references.map(({ url, ...ref }) => {
      const { decode = decoded.get(url) } = ref;
      return {
        ...ref,
        url: normalize(url, base),
        decode,
        loadedByPage: audit.requests.some(
          (entry) =>
            entry.phase === 'page' &&
            entry.type === 'image' &&
            normalize(entry.url, base) === normalize(url, base).split('#')[0] &&
            entry.status >= 200 &&
            entry.status < 300 &&
            entry.finished &&
            entry.mime?.startsWith('image/'),
        ),
      };
    });
    const photoUrls = photoReferences.map((ref) => ref.url);
    return {
      id,
      viewport,
      side,
      documentPath,
      documentSha256,
      overflow,
      overlap,
      dom,
      photoReferences,
      photoUrls,
      photoSha256: fingerprint(photoUrls),
      decodeFailures: photoReferences.filter((ref) => !ref.decode?.ok).map((ref) => ref.url),
      audit,
      screenshot,
      screenshotSha256: sha256(png),
    };
  } catch (error) {
    await saveJson(path.join(RUN, side, id + '-' + viewport + '.failure.json'), {
      id,
      viewport,
      side,
      url: page.url(),
      error: String(error),
      audit,
    });
    throw error;
  } finally {
    await page.close();
  }
}

function checkPair(before, after, id, viewport) {
  const problems = [];
  for (const side of [before, after]) {
    if (side.photoUrls.length === 0)
      problems.push(side.side + ': no photo references; inspect dom');
    if (side.photoUrls.some((url) => !url)) problems.push(side.side + ': empty currentSrc');
    if (side.photoReferences.some((ref) => !ref.loadedByPage || !ref.decode?.ok)) {
      problems.push(side.side + ': photo request or decode failed');
    }
    const photoRequests = side.audit.requests.filter(
      (request) =>
        request.phase === 'page' && request.type === 'image' && request.url.includes(SAMPLE_PATH),
    );
    const urls = new Set(side.photoUrls.map((url) => url.split('#')[0]));
    if (
      photoRequests.some(
        (request) => !urls.has(new URL(request.url).pathname + new URL(request.url).search),
      )
    ) {
      problems.push(side.side + ': photo request missing from DOM/style inventory');
    }
    if (
      side.dom.backgrounds.some((style) => style.visible && /image-set\(/i.test(style.computed))
    ) {
      problems.push(side.side + ': CSS image-set selection requires separate verification');
    }
    for (const [name, entries] of Object.entries(side.audit)) {
      if (name !== 'requests' && entries.length > 0) problems.push(side.side + ': ' + name);
    }
  }
  if (JSON.stringify(before.photoUrls) !== JSON.stringify(after.photoUrls)) {
    problems.push('ordered photo URL lists differ');
  }
  if (before.photoSha256 !== after.photoSha256) problems.push('photo SHA-256 differs');
  if (id === 'wf-old-02-22items' && [before, after].some((side) => side.photoUrls.length !== 22)) {
    problems.push('capacity page must contain 22 photo references per side');
  }
  if (id === 'fp-new-08' && after.overlap?.overlap?.area !== 0) {
    problems.push('fp-new-08 title and parameter panel overlap or were not measured');
  }
  if (id === 'fp-new-29' && viewport === '390x844') {
    const measurement = after.overlap;
    if (
      measurement?.labels.length !== 2 ||
      measurement.bodies.length === 0 ||
      measurement.intersections.some((hit) => hit.area !== 0)
    ) {
      problems.push('fp-new-29 mobile labels and body overlap or were not all measured');
    }
  }
  return problems;
}

async function run() {
  await requireFresh(RUN);
  await requireFresh(SHOTS);
  await mkdir(RUN);
  await mkdir(SHOTS);
  for (const side of Object.keys(SIDES)) {
    await mkdir(path.join(RUN, side));
    await mkdir(path.join(SHOTS, side));
  }

  const { base, child } = await startServer();
  let browser;
  try {
    browser = await chromium.launch();
    const pairs = [];
    const screenshotHashes = {};
    for (const { id, viewport } of CASES) {
      const measurements = {};
      const files = {};
      for (const side of Object.keys(SIDES)) {
        const file = side + '/' + id + '-' + viewport + '.json';
        const measurement = await capture(browser, base, { id, viewport }, side);
        await saveJson(path.join(RUN, file), measurement);
        console.log(
          id +
            '@' +
            viewport +
            ' ' +
            side +
            ' photos=' +
            measurement.photoUrls.length +
            ' sha256=' +
            measurement.photoSha256 +
            ' overflowX=' +
            measurement.overflow.horizontalPx,
        );
        measurements[side] = measurement;
        files[side] = file;
        screenshotHashes[measurement.screenshot] = measurement.screenshotSha256;
      }
      const problems = checkPair(measurements.before, measurements.after, id, viewport);
      pairs.push({ id, viewport, files, problems });
      for (const problem of problems) console.error(id + '@' + viewport + ': ' + problem);
    }
    await saveJson(path.join(RUN, 'manifest.json'), {
      version,
      base,
      chromium: browser.version(),
      pairs,
    });
    await saveJson(path.join(RUN, 'screenshots-sha256.json'), screenshotHashes);
    const passed = pairs.filter((pair) => pair.problems.length === 0).length;
    console.log('Browser pairs passing: ' + passed + '/' + CASES.length);
    if (passed !== CASES.length) process.exitCode = 1;
  } finally {
    try {
      await browser?.close();
    } finally {
      child.kill();
    }
  }
}

async function verify() {
  const result = await readJson(path.join(RUN, 'manifest.json'));
  const screenshotHashes = await readJson(path.join(RUN, 'screenshots-sha256.json'));
  const expectedShots = {};
  assert.equal(result.version, version);
  assert.deepEqual(
    result.pairs.map(({ id, viewport }) => ({ id, viewport })),
    CASES,
  );
  for (const { id, viewport, files, problems } of result.pairs) {
    const measurements = {};
    for (const side of Object.keys(SIDES)) {
      assert.equal(files[side], side + '/' + id + '-' + viewport + '.json');
      const data = await readJson(path.join(RUN, files[side]));
      assert.deepEqual(
        { id: data.id, viewport: data.viewport, side: data.side },
        { id, viewport, side },
      );
      assert.equal(data.documentPath, pagePath(id, side));
      assert.equal(
        data.documentSha256,
        sha256(await readFile(path.join(ROOT, data.documentPath.slice(1)))),
      );
      const fromReferences = data.photoReferences.map((entry) => entry.url);
      assert.deepEqual(data.photoUrls, fromReferences);
      assert(fromReferences.length > 0);
      assert.equal(data.photoSha256, fingerprint(fromReferences));
      assert.equal(
        data.screenshot,
        'screenshots/' + version + '/' + side + '/' + shotName(id, viewport),
      );
      assert.equal(data.screenshotSha256, sha256(await readFile(path.join(P8, data.screenshot))));
      assert.equal(
        data.overflow.horizontalPx,
        data.overflow.scrollWidth - data.overflow.clientWidth,
      );
      assert.equal(
        data.overflow.verticalPx,
        data.overflow.scrollHeight - data.overflow.clientHeight,
      );
      expectedShots[data.screenshot] = data.screenshotSha256;
      measurements[side] = data;
    }
    const { before, after } = measurements;
    assert.deepEqual(before.photoUrls, after.photoUrls);
    assert.equal(before.photoSha256, after.photoSha256);
    assert.deepEqual(problems, []);
    assert.deepEqual(checkPair(before, after, id, viewport), []);
    console.log(
      JSON.stringify({
        id,
        viewport,
        before: files.before,
        after: files.after,
        count: before.photoUrls.length,
        sha256: before.photoSha256,
        beforeOverflow: before.overflow,
        afterOverflow: after.overflow,
      }),
    );
  }
  assert.deepEqual(screenshotHashes, expectedShots);
  for (const side of Object.keys(SIDES)) {
    assert.deepEqual(
      (await readdir(path.join(SHOTS, side))).sort(),
      CASES.map(({ id, viewport }) => shotName(id, viewport)).sort(),
    );
  }
  console.log('Verified 42 ordered URL pairs, 84 source HTML hashes and 84 screenshot hashes.');
}

async function selfTest() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 500, height: 300 } });
    await page.route('http://p8.test/**', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>',
      }),
    );
    await page.setContent('<div style="background-image: linear-gradient(red, blue)">empty</div>');
    const empty = await collectPhotos(page);
    assert.deepEqual(empty.references, []);
    assert.equal(empty.dom.backgrounds[0].urls.length, 0);
    const emptySide = {
      photoUrls: [],
      photoReferences: [],
      photoSha256: fingerprint([]),
      audit: { requests: [] },
      dom: empty.dom,
    };
    assert.deepEqual(
      checkPair(
        { ...emptySide, side: 'before' },
        { ...emptySide, side: 'after' },
        'test',
        '500x300',
      ),
      ['before: no photo references; inspect dom', 'after: no photo references; inspect dom'],
    );
    console.log(
      'Negative browser fixture: identical empty hashes rejected, gradient has zero URL tokens.',
    );
    await page.setContent(
      '<style>#photo {background-image: linear-gradient(red, blue), url("http://p8.test/repeat(1).svg"), url("http://p8.test/two.svg")}' +
        '#photo::before {content:""; display:block; height:10px; background-image:url("http://p8.test/repeat(1).svg")}' +
        '#photo::after {content:""; display:block; height:10px; background-image:url("http://p8.test/last.svg")}' +
        '#photo picture::after { background-image:url("http://p8.test/not-generated.svg") }</style>' +
        '<div id="photo"><picture><source media="(max-width: 600px)" srcset="http://p8.test/mobile.svg">' +
        '<img src="http://p8.test/fallback.svg" srcset="http://p8.test/desktop.svg 1x, http://p8.test/large.svg 2x"></picture></div>',
    );
    const mixed = await collectPhotos(page);
    assert.deepEqual(
      mixed.references.map(({ channel, pseudo, url }) => [channel, pseudo, url]),
      [
        ['css-background', null, 'http://p8.test/repeat(1).svg'],
        ['css-background', null, 'http://p8.test/two.svg'],
        ['css-background', '::before', 'http://p8.test/repeat(1).svg'],
        ['img', undefined, 'http://p8.test/mobile.svg'],
        ['css-background', '::after', 'http://p8.test/last.svg'],
      ],
    );
    assert.equal(mixed.references[3].decode.ok, true);
    assert(
      mixed.dom.backgrounds.some(
        (style) => !style.visible && style.urls.includes('http://p8.test/not-generated.svg'),
      ),
    );
    await page.setViewportSize({ width: 800, height: 300 });
    await page.waitForFunction(() => document.images[0].currentSrc.endsWith('/desktop.svg'));
    const wide = await collectPhotos(page);
    assert.equal(wide.references[3].url, 'http://p8.test/desktop.svg');
    console.log(
      'Positive browser fixture: two layers, both pseudo-elements, duplicate URL and responsive currentSrc verified.',
    );
  } finally {
    await browser.close();
  }
}

if (args[0] === '--self-test') await selfTest();
else if (args[0] === '--verify') await verify();
else await run();
