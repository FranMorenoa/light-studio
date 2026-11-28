/**
 * W16 三段验收流程的可复跑实跑脚本（本轮交付物；不写仓库内项目）。
 *
 * 流程：全新隔离项目 psb init → 确认拿到三段式 psb-audit → 改首页文字 →
 * psb check --level save → psb build（正式产物）→ 静态伺服 dist/<locale> →
 * 真实浏览器打开成品并断言新标题可见。证据写到仓外 scratch。
 *
 * 用法：node scripts/w16-acceptance-flow.mjs
 */
import { spawn, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

const ROOT = process.cwd();
const SCRATCH = join(tmpdir(), 'w16-acceptance-flow');
const PORT = 4572;
const NEW_TITLE = 'W16验收首页标题';
const requireStudio = createRequire(join(ROOT, 'apps/studio/package.json'));

function runCli(args, env, cwd = ROOT) {
  const result = spawnSync(process.execPath, ['scripts/psb.mjs', ...args], {
    cwd,
    env,
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function parseEnvelope(text) {
  const line = text.split(/\r?\n/u).find((entry) => entry.trim().startsWith('{')) ?? '{}';
  return JSON.parse(line);
}

async function makeApprovedFamily() {
  const { createServer } = await import(pathToFileURL(requireStudio.resolve('vite')).href);
  const vite = await createServer({
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    resolve: { conditions: ['@psb/source', 'node', 'import'] },
    ssr: { resolve: { conditions: ['@psb/source', 'node'] } },
  });
  try {
    const { buildBlock, setupFamily } = await vite.ssrLoadModule(
      '/tests/unit/templates/block-helpers.ts',
    );
    const block = buildBlock({
      id: 'w16-flow-block',
      html: '<section class="flow"><h1>初始标题</h1></section>',
      css: '.flow h1{font-size:24px}',
    });
    const family = await setupFamily({
      blocks: [{ build: block }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    // systemDeps 读的是「族父目录」：其下每个含 family.json 的子目录才算一个候选。
    const target = join(SCRATCH, 'families', family.family.id);
    await mkdir(join(SCRATCH, 'families'), { recursive: true });
    await cp(family.root, target, { recursive: true });
    await family.cleanup();
    return join(SCRATCH, 'families');
  } finally {
    await vite.close();
  }
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // 服务还没起来。
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`静态服务未就绪：${url}`);
}

async function main() {
  await mkdir(SCRATCH, { recursive: true });
  const runDir = await mkdtemp(join(SCRATCH, 'run-'));
  const siteDir = join(runDir, 'site');
  const evidencePath = join(SCRATCH, 'w16-flow-evidence.json');
  const screenshot = join(SCRATCH, 'w16-flow-home.png');
  const env = { ...process.env, PSB_PRODUCTION_STYLE_FAMILIES: await makeApprovedFamily() };

  const init = runCli(['init', '--root', siteDir, '--name', 'W16验收站', '--no-commit'], env);
  if (init.status !== 0) throw new Error(`psb init 失败：${init.stdout}\n${init.stderr}`);
  const initOut = init.stdout;
  const hooks = await readFile(join(siteDir, '.agents/skills/psb-audit/SKILL.md'), 'utf8');
  const hasThreePhases =
    hooks.includes('第一段 · 日常改动') &&
    hooks.includes('第二段 · 导出验收') &&
    hooks.includes('第三段 · 上线后复查');

  const pageDir = join(siteDir, 'content/pages');
  const pageFiles = (await readdir(pageDir)).filter((file) => file.endsWith('.md'));
  let homeFile;
  for (const file of pageFiles) {
    const text = await readFile(join(pageDir, file), 'utf8');
    if (/^kind:\s*home$/mu.test(text)) {
      homeFile = { path: join(pageDir, file), before: text };
      break;
    }
  }
  if (homeFile === undefined) throw new Error('新建项目没有首页骨架');
  const after = homeFile.before.replace(/^title:.*$/mu, `title: ${NEW_TITLE}`);
  if (after === homeFile.before) throw new Error('首页 title 未被改写');
  await writeFile(homeFile.path, after, 'utf8');

  const check = runCli(['check', '--level', 'save', '--root', siteDir], env);
  const checkOut = check.stdout;
  const checkEnvelope = parseEnvelope(checkOut);
  const build = runCli(['build', '--root', siteDir], env);
  if (build.status !== 0) throw new Error(`psb build 失败：${build.stdout}\n${build.stderr}`);
  const buildEnvelope = parseEnvelope(build.stdout);

  const project = JSON.parse(await readFile(join(siteDir, 'project.json'), 'utf8'));
  const locale = project.site.sourceLocale;

  // 可选文案隐藏：按同一「空串不输出」语义，用页面 intro 做导出级实证。
  const introLine = new RegExp('^(  ' + locale + ':)[^\\n]*$', 'mu');
  const introWith = after.replace(introLine, "$1 'W16可选文案标记'");
  await writeFile(homeFile.path, introWith, 'utf8');
  const buildWithIntro = runCli(['build', '--root', siteDir], env);
  if (buildWithIntro.status !== 0)
    throw new Error(`带文案构建失败：${buildWithIntro.stdout}\n${buildWithIntro.stderr}`);
  const htmlWithIntro = await readFile(join(siteDir, 'dist', locale, 'index.html'), 'utf8');
  const introCleared = introWith.replace(introLine, "$1 ''");
  await writeFile(homeFile.path, introCleared, 'utf8');
  const buildCleared = runCli(['build', '--root', siteDir], env);
  if (buildCleared.status !== 0)
    throw new Error(`清空文案构建失败：${buildCleared.stdout}\n${buildCleared.stderr}`);

  const distLocale = join(siteDir, 'dist', locale);
  const formalHtml = await readFile(join(distLocale, 'index.html'), 'utf8');
  const optionalTextExport = {
    markerInHtmlWhenFilled: htmlWithIntro.includes('W16可选文案标记'),
    markerInHtmlWhenCleared: formalHtml.includes('W16可选文案标记'),
  };

  const server = spawn(
    process.execPath,
    ['tests/visual/serve-site.mjs', '--root', distLocale, '--port', String(PORT)],
    { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let serverLog = '';
  server.stdout.on('data', (chunk) => {
    serverLog += String(chunk);
  });
  const url = `http://127.0.0.1:${PORT}/`;
  await waitFor(url);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const consoleErrors = [];
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  await page.goto(url, { waitUntil: 'load' });
  const titleVisible = await page.getByRole('heading', { name: NEW_TITLE }).first().isVisible();
  const bodyTitle = (await page.locator('body').innerText()).includes(NEW_TITLE);
  await page.screenshot({ path: screenshot, fullPage: true });
  await browser.close();
  server.kill();

  const evidence = {
    at: new Date().toISOString(),
    runDir,
    project: siteDir,
    installedSkill: {
      phases: hasThreePhases,
      versionJson: await readFile(join(siteDir, '.agents/_shared/version.json'), 'utf8'),
    },
    init: parseEnvelope(initOut),
    change: { page: homeFile.path.slice(siteDir.length + 1), from: '原首页标题', to: NEW_TITLE },
    check: {
      status: check.status,
      ok: checkEnvelope.ok,
      value: checkEnvelope.value,
      errorKind: checkEnvelope.errorKind,
    },
    build: { status: build.status, ok: buildEnvelope.ok, errorKind: buildEnvelope.errorKind },
    exported: {
      dir: `dist/${locale}`,
      optionalTextExport,
      titleInHtml: formalHtml.includes(NEW_TITLE),
      locale,
      url,
      titleVisible,
      bodyTitle,
      consoleErrors,
      screenshot,
    },
    serverLog: serverLog.trim(),
  };
  await writeFile(evidencePath, JSON.stringify(evidence, null, 2), 'utf8');
  process.stdout.write(JSON.stringify({ evidencePath, summary: evidence }, null, 2) + '\n');
  if (
    !hasThreePhases ||
    checkEnvelope.ok !== true ||
    !titleVisible ||
    consoleErrors.length > 0 ||
    !optionalTextExport.markerInHtmlWhenFilled ||
    optionalTextExport.markerInHtmlWhenCleared
  )
    process.exitCode = 1;
}

await main();
