/**
 * W16 S7 迁移终验（E2E）：真实 Studio 服务上的 plan → apply。
 *
 * 入口是 `apps/studio/scripts/serve.mjs`（真实 SSR 加载器 + 真实读写），
 * 不 mock 路由；项目夹具是磁盘上的 v1 字节。端口取 `TEST_PORTS.visualApi`
 * （根配置只占 e2eApi/e2eUi，此端口在本文件运行期间空闲）。
 *
 * 这里刻意不 import 业务包：Playwright 不走 vitest 的源码别名，`@psb/*` 的
 * dist 只有构建后才有；E2E 按黑盒断言磁盘字节与 HTTP 信封。
 */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { test, expect } from '@playwright/test';

import { TEST_PORTS } from '../ports.js';

const ROOT = join(process.cwd(), 'tests', '.tmp', 'e2e-migration');
const PAGE_ID = '01J9Z6Q8V3XK2M4N5P7R9T1W2Y';
const BODY =
  '# 原始正文\n\n## 章节 A {#section-a}\n\n[跳到章节 B](#section-b)\n\n' +
  '![原图](../../assets/original.jpg)\n\n## 章节 B {#section-b}\n\n正文结束。\n';
const PAGE_V1 = `---
id: ${PAGE_ID}
kind: gallery
parentId: null
title: 作品
intro:
  zh: 精选
modules:
  - type: gallery
    title: 全部作品
    source:
      mode: fixed
      workIds:
        - ${PAGE_ID}
inNavigation: true
order: 0
withdrawn: false
layoutId: old-page-layout
---

${BODY}`;
const IMAGE_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);
const PROJECT_V1 = {
  schemaVersion: 1,
  site: {
    name: '迁移验收项目',
    author: '林小满',
    sourceLocale: 'zh',
    locales: ['zh', 'en'],
    preset: 'editorial',
    favicon: null,
    footer: { zh: '© 2026 林小满' },
    basePath: '',
  },
  settings: { params: { enabled: true } },
  navigation: [{ pageId: PAGE_ID, label: { zh: '首页', en: 'Home' }, order: 0 }],
  addresses: { zh: { [PAGE_ID]: 'home' }, en: { [PAGE_ID]: 'home' } },
} as const;

const api = `http://127.0.0.1:${String(TEST_PORTS.visualApi)}`;
let child: ChildProcess | undefined;
let token = '';
let serverOutput = '';

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function splitFrontMatter(text: string): { yaml: string; body: string } {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n(?:[ \t]*\r?\n)?)?/u.exec(text);
  if (match === null) throw new Error('frontmatter missing');
  return { yaml: match[1] ?? '', body: text.slice(match[0].length) };
}

async function post(
  path: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(api + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

async function waitForServer(deadlineMs: number): Promise<void> {
  const deadline = Date.now() + deadlineMs;
  while (Date.now() < deadline) {
    if (child?.exitCode !== null && child?.exitCode !== undefined)
      throw new Error(`studio exited early (${String(child.exitCode)}): ${serverOutput}`);
    try {
      const session = JSON.parse(await readFile(join(ROOT, '.studio', 'session.json'), 'utf8')) as {
        token: string;
      };
      const response = await fetch(api + '/api/state', {
        headers: { 'x-psb-token': session.token },
      });
      if (response.status === 200) {
        token = session.token;
        return;
      }
    } catch {
      // 服务还没开始监听：继续轮询
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`studio did not become ready: ${serverOutput}`);
}

test.beforeAll(async () => {
  await rm(ROOT, { recursive: true, force: true });
  await mkdir(join(ROOT, 'content', 'pages'), { recursive: true });
  await mkdir(join(ROOT, 'assets'), { recursive: true });
  await writeFile(join(ROOT, 'project.json'), `${JSON.stringify(PROJECT_V1)}\n`, 'utf8');
  await writeFile(join(ROOT, 'content', 'pages', `${PAGE_ID}.md`), PAGE_V1, 'utf8');
  await writeFile(join(ROOT, 'assets', 'original.jpg'), IMAGE_BYTES);
  child = spawn(
    process.execPath,
    [
      join(process.cwd(), 'apps', 'studio', 'scripts', 'serve.mjs'),
      '--project',
      ROOT,
      '--port',
      String(TEST_PORTS.visualApi),
    ],
    { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] },
  );
  child.stdout?.on('data', (chunk: Buffer) => (serverOutput += chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => (serverOutput += chunk.toString()));
  await waitForServer(120_000);
});

test.afterAll(async () => {
  const running = child;
  child = undefined;
  if (running !== undefined && running.exitCode === null) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 5_000);
      running.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      running.kill();
    });
  }
  // 事务前像只备份被改写的页面，不复制 assets；留在 tests/.tmp 会被 docs:check
  // 规则 1 当成坏链。用例已在断言中读完 manifest，这里清掉本用例自己的临时项目。
  await rm(ROOT, { recursive: true, force: true });
});

test('Studio plans read-only, then applies v1→v2 with addresses, body and asset closure', async () => {
  test.setTimeout(180_000);
  const projectPath = join(ROOT, 'project.json');
  const pagePath = join(ROOT, 'content', 'pages', `${PAGE_ID}.md`);
  const assetPath = join(ROOT, 'assets', 'original.jpg');
  const projectBefore = await readFile(projectPath, 'utf8');
  const pageBefore = await readFile(pagePath, 'utf8');
  const assetBefore = await readFile(assetPath);

  // Studio 启动后 activeRoot 为空，界面正常流程也是先 POST /api/open 再调其余路由。
  const opened = await post('/api/open', { 'x-psb-token': token }, { root: ROOT });
  expect(opened.status, JSON.stringify(opened.json)).toBe(200);
  expect(opened.json['ok'], JSON.stringify(opened.json)).toBe(true);

  const planned = await post('/api/migration/plan', { 'x-psb-token': token }, {});
  expect(planned.status).toBe(200);
  expect(planned.json['ok'], JSON.stringify(planned.json)).toBe(true);
  const planValue = planned.json['value'] as Record<string, unknown>;
  expect(planValue).toMatchObject({
    status: 'planned',
    requiresLegacyStyleFamilyReview: true,
    summary: { pageCount: 1, moduleCount: 1, legacyBodyCount: 1, legacyLayoutCount: 1 },
  });
  const planId = planValue['planId'];
  expect(typeof planId).toBe('string');
  if (typeof planId !== 'string') throw new Error('planId missing');
  expect(await readFile(projectPath, 'utf8')).toBe(projectBefore);
  expect(await readFile(pagePath, 'utf8')).toBe(pageBefore);
  expect((await readFile(assetPath)).equals(assetBefore)).toBe(true);

  const unconfirmed = await post('/api/migration/apply', { 'x-psb-token': token }, { planId });
  expect(unconfirmed.json['ok']).toBe(false);
  expect(await readFile(projectPath, 'utf8')).toBe(projectBefore);

  const applied = await post(
    '/api/migration/apply',
    { 'x-psb-token': token },
    {
      planId,
      confirm: true,
      allowLegacyStyleFamily: true,
    },
  );
  expect(applied.status).toBe(200);
  expect(applied.json['ok']).toBe(true);
  expect(applied.json['value']).toMatchObject({ status: 'applied', migrationId: planId });

  const project = JSON.parse(await readFile(projectPath, 'utf8')) as {
    schemaVersion: number;
    site: { name: string; styleFamily: { id: string; version: string } };
    navigation: unknown;
    addresses: unknown;
  };
  expect(project.schemaVersion).toBe(2);
  expect(project.site.name).toBe(PROJECT_V1.site.name);
  expect(project.site.styleFamily.id).toBe('legacy');
  expect(project.site.styleFamily.version).toBe('0.0.0-legacy');
  expect(project.navigation).toEqual(PROJECT_V1.navigation);
  expect(project.addresses).toEqual(PROJECT_V1.addresses);

  const migrated = splitFrontMatter(await readFile(pagePath, 'utf8'));
  expect(migrated.body).toBe(BODY);
  expect(migrated.yaml).toContain('layout:');
  expect(migrated.yaml).toContain('mode: blocks');
  expect(migrated.yaml).toContain('blockId: system.legacy-body');
  expect(migrated.yaml).toContain('blockId: system.legacy-module');
  expect(migrated.yaml).toContain('variantId: legacy-layout');
  expect(migrated.yaml).toContain(`id: ${PAGE_ID}`);
  expect((await readFile(assetPath)).equals(assetBefore)).toBe(true);

  const audit = JSON.parse(
    await readFile(join(ROOT, 'migrations', planId, 'manifest.json'), 'utf8'),
  ) as { status: string; files: { relativePath: string; nextSha256: string }[] };
  expect(audit.status).toBe('applied');
  for (const file of audit.files) {
    const disk = await readFile(join(ROOT, ...file.relativePath.split('/')));
    expect(sha256(disk)).toBe(file.nextSha256);
  }
});

/** 在同一个 `tests/.tmp/e2e-migration` 下另建一个 v1 项目夹具（本文件用例之间互不共享磁盘状态）。 */
async function createCaseRoot(name: string): Promise<string> {
  const root = join(ROOT, name);
  await mkdir(join(root, 'content', 'pages'), { recursive: true });
  await mkdir(join(root, 'assets'), { recursive: true });
  await writeFile(join(root, 'project.json'), `${JSON.stringify(PROJECT_V1)}\n`, 'utf8');
  await writeFile(join(root, 'content', 'pages', `${PAGE_ID}.md`), PAGE_V1, 'utf8');
  await writeFile(join(root, 'assets', 'original.jpg'), IMAGE_BYTES);
  return root;
}

async function postTo(
  base: string,
  path: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

interface SecondStudio {
  process: ChildProcess;
  output: () => string;
}

/** 起第二个 Studio 进程（跨进程持久化验证用）：端口取 `TEST_PORTS.visualUi`，与根配置互不冲突。 */
function spawnSecondStudio(projectRoot: string, port: number): SecondStudio {
  const running = spawn(
    process.execPath,
    [
      join(process.cwd(), 'apps', 'studio', 'scripts', 'serve.mjs'),
      '--project',
      projectRoot,
      '--port',
      String(port),
    ],
    { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let text = '';
  running.stdout?.on('data', (chunk: Buffer) => (text += chunk.toString()));
  running.stderr?.on('data', (chunk: Buffer) => (text += chunk.toString()));
  return { process: running, output: () => text };
}

/** 等第二个进程可用：认它自己项目根下的 `.studio/session.json`，再握手 `/api/state`。 */
async function waitForSecondStudio(
  projectRoot: string,
  port: number,
  running: SecondStudio,
  deadlineMs: number,
): Promise<string> {
  const deadline = Date.now() + deadlineMs;
  const base = `http://127.0.0.1:${String(port)}`;
  while (Date.now() < deadline) {
    if (running.process.exitCode !== null)
      throw new Error(
        `second studio exited early (${String(running.process.exitCode)}): ${running.output()}`,
      );
    try {
      const session = JSON.parse(
        await readFile(join(projectRoot, '.studio', 'session.json'), 'utf8'),
      ) as { token: string };
      const response = await fetch(base + '/api/state', {
        headers: { 'x-psb-token': session.token },
      });
      if (response.status === 200) return session.token;
    } catch {
      // 还没开始监听：继续轮询
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`second studio did not become ready: ${running.output()}`);
}

async function stopSecondStudio(running: SecondStudio): Promise<void> {
  const proc = running.process;
  if (proc.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 5_000);
    proc.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    proc.kill();
  });
}

test('A-E2E-01 plan is read-only and a source change after planning fails apply without overwriting', async () => {
  test.setTimeout(180_000);
  const caseRoot = await createCaseRoot('a-e2e-01');
  const projectPath = join(caseRoot, 'project.json');
  const pagePath = join(caseRoot, 'content', 'pages', `${PAGE_ID}.md`);
  const assetPath = join(caseRoot, 'assets', 'original.jpg');

  const opened = await post('/api/open', { 'x-psb-token': token }, { root: caseRoot });
  expect(opened.status, JSON.stringify(opened.json)).toBe(200);
  expect(opened.json['ok'], JSON.stringify(opened.json)).toBe(true);

  const projectBefore = await readFile(projectPath, 'utf8');
  const pageBefore = await readFile(pagePath, 'utf8');
  const assetBefore = await readFile(assetPath);

  const planned = await post('/api/migration/plan', { 'x-psb-token': token }, {});
  expect(planned.status).toBe(200);
  expect(planned.json['ok'], JSON.stringify(planned.json)).toBe(true);
  const planValue = planned.json['value'] as Record<string, unknown>;
  expect(planValue['status']).toBe('planned');
  const planId = planValue['planId'];
  expect(typeof planId).toBe('string');
  if (typeof planId !== 'string') throw new Error('planId missing');

  // plan 只读：project / page / asset 三处逐字节不变。
  expect(await readFile(projectPath, 'utf8')).toBe(projectBefore);
  expect(await readFile(pagePath, 'utf8')).toBe(pageBefore);
  expect((await readFile(assetPath)).equals(assetBefore)).toBe(true);

  // 外部改写 project.json（形状仍是合法 v1，只是哈希变了）→ apply 必须被冲突检查挡住。
  const changed = {
    ...PROJECT_V1,
    site: { ...PROJECT_V1.site, name: '外部改写后的名字' },
  };
  const changedText = `${JSON.stringify(changed)}\n`;
  await writeFile(projectPath, changedText, 'utf8');

  const conflicted = await post(
    '/api/migration/apply',
    { 'x-psb-token': token },
    { planId, confirm: true, allowLegacyStyleFamily: true },
  );
  expect(conflicted.status).toBe(200);
  expect(conflicted.json['ok'], JSON.stringify(conflicted.json)).toBe(false);
  expect(conflicted.json['errorKind']).toBe('precondition');
  const precondition = conflicted.json['precondition'] as Record<string, unknown>;
  expect(precondition['reason']).toBe('invalid-state');
  const preconditionPath = precondition['path'];
  expect(typeof preconditionPath).toBe('string');
  if (typeof preconditionPath !== 'string') throw new Error('precondition path missing');
  expect(preconditionPath).toContain('project.json');

  // 源变更不被覆盖：project.json 保持外部改写后的字节，页面一个字节也没被写。
  expect(await readFile(projectPath, 'utf8')).toBe(changedText);
  expect(await readFile(pagePath, 'utf8')).toBe(pageBefore);
  expect((await readFile(assetPath)).equals(assetBefore)).toBe(true);
  expect(JSON.parse(await readFile(projectPath, 'utf8'))).toMatchObject({ schemaVersion: 1 });
});

test('A-E2E-02 a freshly started server reads the applied v2 project from disk', async () => {
  test.setTimeout(240_000);
  const caseRoot = await createCaseRoot('a-e2e-02');
  const projectPath = join(caseRoot, 'project.json');
  const pagePath = join(caseRoot, 'content', 'pages', `${PAGE_ID}.md`);

  const opened = await post('/api/open', { 'x-psb-token': token }, { root: caseRoot });
  expect(opened.status, JSON.stringify(opened.json)).toBe(200);
  expect(opened.json['ok'], JSON.stringify(opened.json)).toBe(true);

  const planned = await post('/api/migration/plan', { 'x-psb-token': token }, {});
  expect(planned.json['ok'], JSON.stringify(planned.json)).toBe(true);
  const planValue = planned.json['value'] as Record<string, unknown>;
  const planId = planValue['planId'];
  if (typeof planId !== 'string') throw new Error('planId missing');

  const applied = await post(
    '/api/migration/apply',
    { 'x-psb-token': token },
    { planId, confirm: true, allowLegacyStyleFamily: true },
  );
  expect(applied.status).toBe(200);
  expect(applied.json['ok'], JSON.stringify(applied.json)).toBe(true);

  // 第一进程退出视角：manifest 落盘在项目里，磁盘指纹与 nextSha256 逐项一致。
  const audit = JSON.parse(
    await readFile(join(caseRoot, 'migrations', planId, 'manifest.json'), 'utf8'),
  ) as { status: string; files: { relativePath: string; nextSha256: string }[] };
  expect(audit.status).toBe('applied');
  for (const file of audit.files) {
    const disk = await readFile(join(caseRoot, ...file.relativePath.split('/')));
    expect(sha256(disk)).toBe(file.nextSha256);
  }

  const secondPort = TEST_PORTS.visualUi;
  const secondBase = `http://127.0.0.1:${String(secondPort)}`;
  const second = spawnSecondStudio(caseRoot, secondPort);
  try {
    const secondToken = await waitForSecondStudio(caseRoot, secondPort, second, 180_000);
    const headers = { 'x-psb-token': secondToken };

    const reopened = await postTo(secondBase, '/api/open', headers, { root: caseRoot });
    expect(reopened.status, `${JSON.stringify(reopened.json)} ${second.output()}`).toBe(200);
    expect(reopened.json['ok'], JSON.stringify(reopened.json)).toBe(true);

    const state = await fetch(secondBase + '/api/state', { headers });
    expect(state.status).toBe(200);
    const stateJson = (await state.json()) as { ok: boolean; value?: Record<string, unknown> };
    expect(stateJson.ok).toBe(true);
    const project = stateJson.value?.['project'] as Record<string, unknown>;
    expect(project['schemaVersion']).toBe(2);
    expect(project['addresses']).toEqual(PROJECT_V1.addresses);
    expect(project['navigation']).toEqual(PROJECT_V1.navigation);

    // 第二个进程的 plan 只可能来自磁盘：v1 已被迁成 v2，因此返回 already-v2。
    const secondPlan = await postTo(secondBase, '/api/migration/plan', headers, {});
    expect(secondPlan.status).toBe(200);
    expect(secondPlan.json['ok'], JSON.stringify(secondPlan.json)).toBe(true);
    expect((secondPlan.json['value'] as Record<string, unknown>)['status']).toBe('already-v2');

    const migrated = splitFrontMatter(await readFile(pagePath, 'utf8'));
    expect(migrated.body).toBe(BODY);
    expect(migrated.yaml).toContain('mode: blocks');
    expect(migrated.yaml).toContain('blockId: system.legacy-body');

    const diskProject = JSON.parse(await readFile(projectPath, 'utf8')) as {
      schemaVersion: number;
    };
    expect(diskProject.schemaVersion).toBe(2);
  } finally {
    await stopSecondStudio(second);
  }
});
