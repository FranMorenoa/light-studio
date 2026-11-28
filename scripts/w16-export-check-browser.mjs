/**
 * W16 功能二的浏览器/接口实测（本轮交付物；只读写仓外 scratch）。
 *
 * 前置：先跑 `node scripts/w16-acceptance-flow.mjs` 得到一份真实构建的 v2 站点。
 * 本脚本：启动 Studio（API + UI）→ 浏览器点「检查导出网站」→ 读报告；
 * 再在隔离副本里分别制造坏站内链接与坏图引用，核对报告指到准确页面与目标；
 * 最后用静态伺服打开实际成品做浏览器抽测。
 *
 * 用法：node scripts/w16-export-check-browser.mjs
 */
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

const ROOT = process.cwd();
const SCRATCH = join(tmpdir(), 'w16-export-check-browser');
const API_PORT = 4582;
const UI_PORT = 4583;
const SITE_PORT = 4584;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(url, tries = 100) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const response = await fetch(url);
      // Playwright 的 webServer 探活也是「有 HTTP 应答即就绪」；健康路由可能要令牌。
      if (response.status < 600) return;
    } catch {
      // 还没起来。
    }
    await sleep(100);
  }
  throw new Error(`未就绪：${url}`);
}

function start(command, args, env, name) {
  const child = spawn(command, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (chunk) => {
    log += String(chunk);
  });
  child.stderr.on('data', (chunk) => {
    log += String(chunk);
  });
  child.log = () => log;
  child.name = name;
  return child;
}

async function tokenOf(child) {
  for (let i = 0; i < 50; i += 1) {
    const found = /令牌[：:]\s*([0-9a-f]+)/u.exec(child.log())?.[1];
    if (found !== undefined) return found;
    await sleep(100);
  }
  throw new Error(`拿不到令牌：${child.log()}`);
}

async function api(port, token, path, body = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-psb-token': token },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}

async function patchPage(site, mutate) {
  const manifestPath = join(site, 'dist/zh/site-manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const page = manifest.pages.find((entry) => entry.path === 'index.html') ?? manifest.pages[0];
  const htmlPath = join(site, 'dist/zh', ...page.path.split('/'));
  const html = await readFile(htmlPath, 'utf8');
  const next = mutate(html);
  await writeFile(htmlPath, next, 'utf8');
  page.sha256 = createHash('sha256').update(Buffer.from(next, 'utf8')).digest('hex');
  await writeFile(manifestPath, JSON.stringify(manifest), 'utf8');
}

async function main() {
  await mkdir(SCRATCH, { recursive: true });
  const evidence = JSON.parse(
    await readFile(join(tmpdir(), 'w16-acceptance-flow/w16-flow-evidence.json'), 'utf8'),
  );
  const sourceSite = evidence.project;
  const familyParent = join(tmpdir(), 'w16-acceptance-flow/families');
  const out = { at: new Date().toISOString(), sourceSite, cases: [] };

  // 1. 真实站点：Studio 按钮 + 浏览器报告。
  const apiServer = start(
    process.execPath,
    ['apps/studio/scripts/serve.mjs', '--project', sourceSite, '--port', String(API_PORT)],
    { ...process.env, PSB_PRODUCTION_STYLE_FAMILIES: familyParent },
    'api',
  );
  try {
    await waitFor(`http://127.0.0.1:${API_PORT}/api/health`);
  } catch (error) {
    throw new Error(`${String(error)}\nAPI 日志：${apiServer.log()}`, { cause: error });
  }

  const vite = spawn('pnpm', ['--filter', '@psb/studio', 'dev', '--port', String(UI_PORT)], {
    cwd: ROOT,
    shell: true, // Windows 上 pnpm 是 .cmd shim，需要 shell 解析。
    env: {
      ...process.env,
      PSB_STUDIO_PROJECT: sourceSite,
      PSB_STUDIO_PORT: String(API_PORT),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await waitFor(`http://127.0.0.1:${UI_PORT}/`);

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.goto(`http://127.0.0.1:${UI_PORT}/#/preview`);
  await page.getByTestId('check-export-site').click();
  const report = page.getByTestId('check-export-result');
  await report.waitFor({ timeout: 30_000 });
  const cleanText = await report.innerText();
  out.cases.push({
    case: 'real-site-ui',
    ok: cleanText.includes('导出成品检查通过'),
    text: cleanText,
  });
  await page.screenshot({ path: join(SCRATCH, 'check-export-real.png'), fullPage: true });

  // 2. 隔离副本：坏站内链接（报告指到准确页面与目标）。
  const badLinkSite = await mkdtemp(join(SCRATCH, 'bad-link-'));
  const badLinkProject = join(badLinkSite, 'site');
  await cp(sourceSite, badLinkProject, { recursive: true });
  await patchPage(badLinkProject, (html) =>
    html.replace('</body>', '<a href="missing-page/">坏链接</a></body>'),
  );
  const badLinkApi = start(
    process.execPath,
    ['apps/studio/scripts/serve.mjs', '--project', badLinkProject, '--port', String(API_PORT + 10)],
    { ...process.env, PSB_PRODUCTION_STYLE_FAMILIES: familyParent },
    'bad-link-api',
  );
  await waitFor(`http://127.0.0.1:${API_PORT + 10}/api/health`);
  const badLinkToken = await tokenOf(badLinkApi);
  await api(API_PORT + 10, badLinkToken, '/api/open', { root: badLinkProject });
  const badLinkResult = await api(API_PORT + 10, badLinkToken, '/api/check-export');
  out.cases.push({
    case: 'broken-internal-link',
    status: badLinkResult.json.value?.status,
    findings: badLinkResult.json.value?.findings,
    raw: badLinkResult.json.value === undefined ? badLinkResult.json : undefined,
  });

  // 3. 隔离副本：坏图引用（src 与 picture/source srcset）。
  const badImageSite = await mkdtemp(join(SCRATCH, 'bad-image-'));
  const badImageProject = join(badImageSite, 'site');
  await cp(sourceSite, badImageProject, { recursive: true });
  await patchPage(badImageProject, (html) =>
    html.replace(
      '</body>',
      '<img src="assets/nope.webp"><picture><source srcset="assets/nope2.webp 1x"></picture></body>',
    ),
  );
  const badImageApi = start(
    process.execPath,
    [
      'apps/studio/scripts/serve.mjs',
      '--project',
      badImageProject,
      '--port',
      String(API_PORT + 11),
    ],
    { ...process.env, PSB_PRODUCTION_STYLE_FAMILIES: familyParent },
    'bad-image-api',
  );
  await waitFor(`http://127.0.0.1:${API_PORT + 11}/api/health`);
  const badImageToken = await tokenOf(badImageApi);
  await api(API_PORT + 11, badImageToken, '/api/open', { root: badImageProject });
  const badImageResult = await api(API_PORT + 11, badImageToken, '/api/check-export');
  out.cases.push({
    case: 'broken-image',
    status: badImageResult.json.value?.status,
    findings: badImageResult.json.value?.findings,
    raw: badImageResult.json.value === undefined ? badImageResult.json : undefined,
  });

  // 4. 浏览器打开真实成品：首页可见、控制台无错。
  const staticServer = start(
    process.execPath,
    [
      'tests/visual/serve-site.mjs',
      '--root',
      join(sourceSite, 'dist/zh'),
      '--port',
      String(SITE_PORT),
    ],
    { ...process.env },
    'static',
  );
  await waitFor(`http://127.0.0.1:${SITE_PORT}/`);
  const live = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  live.on('pageerror', (error) => errors.push(error.message));
  await live.goto(`http://127.0.0.1:${SITE_PORT}/`, { waitUntil: 'load' });
  await live.screenshot({ path: join(SCRATCH, 'exported-site.png'), fullPage: true });
  out.cases.push({
    case: 'open-exported-site',
    title: await live.title(),
    consoleErrors: errors,
  });
  await browser.close();

  for (const child of [apiServer, badLinkApi, badImageApi, staticServer]) child.kill();
  vite.kill('SIGTERM');
  await sleep(500);
  const outPath = join(SCRATCH, 'w16-export-check-evidence.json');
  await writeFile(outPath, JSON.stringify(out, null, 2), 'utf8');
  process.stdout.write(JSON.stringify({ outPath, cases: out.cases }, null, 2) + '\n');
  // Windows 上 shell 启动的 pnpm/vite 子进程会让事件循环一直挂着；证据写完就退出。
  process.exit(0);
}

await main();
