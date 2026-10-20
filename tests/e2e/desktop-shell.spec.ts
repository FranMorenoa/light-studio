/**
 * 桌面壳 e2e（Wave 8 S2）。
 *
 * 用 Playwright `_electron.launch` 起**已构建**的 `apps/desktop`（`pnpm test:desktop`
 * 会先 build），覆盖四件事：起窗与桥、`--project` 自动打开、拖拽导入、reveal 的
 * 根内放行/根外拒绝，以及单实例。默认的 `pnpm test:e2e` 用 testIgnore 排除本文件，
 * CI 不跑 Electron。
 *
 * 拖拽这条走 CDP `Input.dispatchDragEvent` 注入真实文件路径，让 Electron 的
 * `webUtils.getPathForFile` 拿到 OS 路径；若 CDP 在某个 Electron 版本上不可用，
 * 测试会失败而不是静默改成假桩（覆盖差异需要显式记录）。
 */
import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const APP_DIR = join(REPO_ROOT, 'apps', 'desktop');
const FIXTURE_DIR = join(REPO_ROOT, 'tests', 'fixtures', 'typical');
const TMP_ROOT = join(REPO_ROOT, 'tests', '.tmp', 'desktop-e2e');
const PROJECT_DIR = join(TMP_ROOT, 'project');
const ELECTRON_EXE = createRequire(join(APP_DIR, 'package.json'))('electron') as string;

const apps: ElectronApplication[] = [];

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => {
    setTimeout(resolveSleep, ms);
  });
}

/**
 * 关壳并保证测试进程树一定回收。
 *
 * 开发模式下壳会再拉 API + Vite；先 `app.close()` 偶尔会让 Electron 先退出、
 * 子进程被挂到别处，随后按壳 pid 的 `/T` 就杀不到它们（Playwright worker 会被
 * 这些孤儿进程的句柄拖住）。所以这里趁壳还活着直接杀整棵树，再让 Playwright
 * 断开连接。只有测试自己 launch 的 Electron 会被杀，不碰常驻服务。
 */
async function closeApp(app: ElectronApplication): Promise<void> {
  const pid = app.process().pid;
  if (pid !== undefined) {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
  }
  await Promise.race([app.close().catch(() => undefined), sleep(5_000)]);
}

function baseEnv(userData: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      env[key] = value;
    }
  }
  env.PSB_DESKTOP_USER_DATA = userData;
  return env;
}

function userDataFor(label: string): string {
  return mkdtempSync(join(TMP_ROOT, `userdata-${label}-`));
}

async function launchApp(
  label: string,
): Promise<{ app: ElectronApplication; page: Page; userData: string }> {
  const userData = userDataFor(label);
  const app = await electron.launch({
    executablePath: ELECTRON_EXE,
    args: [APP_DIR, '--project', PROJECT_DIR],
    cwd: REPO_ROOT,
    env: baseEnv(userData),
  });
  apps.push(app);
  const page = await app.firstWindow({ timeout: 120_000 });
  await expect(page).toHaveTitle('摄影建站工具 · Studio', { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => typeof window.psbDesktop)).toBe('object');
  await expect(page.getByRole('list', { name: '工作台导航' })).toBeVisible({ timeout: 120_000 });
  // 自动开项目完成的标志：概览读到了夹具的项目名（5 件作品由 /api/state 聚合）。
  await expect(page.getByText('典型样本').first()).toBeVisible({ timeout: 120_000 });
  return { app, page, userData };
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  rmSync(PROJECT_DIR, { recursive: true, force: true });
  cpSync(FIXTURE_DIR, PROJECT_DIR, { recursive: true });
  rmSync(join(PROJECT_DIR, '.studio'), { recursive: true, force: true });
  const git = (args: string[]): void => {
    execFileSync('git', args, { cwd: PROJECT_DIR, stdio: 'ignore' });
  };
  const identity = ['-c', 'user.name=e2e', '-c', 'user.email=e2e@example.invalid'];
  git(['init', '-q']);
  git([...identity, 'add', '-A']);
  git([...identity, 'commit', '-q', '-m', 'fixture']);
});

test.afterEach(async () => {
  while (apps.length > 0) {
    const app = apps.pop();
    if (app !== undefined) {
      await closeApp(app);
    }
  }
});

test('起窗：标题正确、preload 桥存在，--project 自动打开夹具项目', async () => {
  const { page } = await launchApp('open');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await expect(nav.getByRole('link')).toHaveCount(8);
  await nav.getByRole('link', { name: '作品', exact: true }).click();
  await expect(page.getByText('共 5 件')).toBeVisible();
});

test('拖拽：CDP 注入项目内图片路径 → 导入页扫描到 11 张', async () => {
  const { page } = await launchApp('drop');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '导入', exact: true }).click();
  await expect(page.getByRole('heading', { name: '导入素材' })).toBeVisible();

  const hint = page.getByText('把照片或文件夹拖到这里，直接扫描');
  await expect(hint).toBeVisible();
  const box = await hint.boundingBox();
  if (box === null) {
    throw new Error('拖拽区没有布局盒');
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const assetDir = join(PROJECT_DIR, 'assets', 'originals');
  const assetFile = readdirSync(assetDir).find((name) => name.endsWith('.png'));
  if (assetFile === undefined) {
    throw new Error('夹具里没有 PNG 素材');
  }
  const assetPath = join(assetDir, assetFile);

  const cdp = await page.context().newCDPSession(page);
  const data = {
    items: [{ mimeType: 'text/plain', data: '' }],
    files: [assetPath],
    dragOperationsMask: 1,
  };
  try {
    await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', x, y, data });
    await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', x, y, data });
    await cdp.send('Input.dispatchDragEvent', { type: 'drop', x, y, data });

    // 路径由 webUtils.getPathForFile 从真实 drag 数据里取；目录收敛到 assets/originals。
    await expect(page.getByLabel('照片目录')).toHaveValue(assetDir, { timeout: 120_000 });
    await expect(page.getByText(/目录里共 11 个图片文件/)).toBeVisible({ timeout: 120_000 });
  } finally {
    await cdp.detach().catch(() => undefined);
  }
});

test('reveal：根内素材放行到 shell.showItemInFolder，根外路径拒绝', async () => {
  const { app, page } = await launchApp('reveal');
  await app.evaluate(({ shell }) => {
    const scope = globalThis as typeof globalThis & { __psbRevealCalls?: string[] };
    scope.__psbRevealCalls = [];
    shell.showItemInFolder = (target: string) => {
      scope.__psbRevealCalls?.push(target);
    };
  });

  const relative = join(
    'assets',
    'originals',
    readdirSync(join(PROJECT_DIR, 'assets', 'originals'))[0] ?? '',
  );
  await expect
    .poll(() => page.evaluate((target) => window.psbDesktop?.revealInFolder(target), relative))
    .toBe(true);

  const insideCalls = await app.evaluate(() => {
    const scope = globalThis as typeof globalThis & { __psbRevealCalls?: string[] };
    return scope.__psbRevealCalls ?? [];
  });
  expect(insideCalls).toHaveLength(1);
  expect(insideCalls[0]?.endsWith(relative)).toBe(true);

  const outside = join(process.env.WINDIR ?? 'C:\\Windows', 'notepad.exe');
  await expect
    .poll(() => page.evaluate((target) => window.psbDesktop?.revealInFolder(target), outside))
    .toBe(false);

  const afterCalls = await app.evaluate(() => {
    const scope = globalThis as typeof globalThis & { __psbRevealCalls?: string[] };
    return scope.__psbRevealCalls ?? [];
  });
  expect(afterCalls).toHaveLength(1);
});

test('单实例：同一 userData 再起一个进程立即退出，首窗还在', async () => {
  // launchApp 返回它实际使用的 userData；第二个进程必须共用它才会撞单实例锁。
  const { page, userData } = await launchApp('single');
  const second = spawn(ELECTRON_EXE, [APP_DIR], {
    cwd: REPO_ROOT,
    env: baseEnv(userData),
    stdio: 'ignore',
    windowsHide: true,
  });
  const code = await new Promise<number | null>((resolveExit, rejectExit) => {
    const timer = setTimeout(() => {
      second.kill();
      rejectExit(new Error('第二个实例 30 秒内没有退出'));
    }, 30_000);
    second.once('exit', (exitCode) => {
      clearTimeout(timer);
      resolveExit(exitCode);
    });
    second.once('error', (error) => {
      clearTimeout(timer);
      rejectExit(error);
    });
  });
  expect(code).toBe(0);
  await expect(page.getByRole('list', { name: '工作台导航' })).toBeVisible();
});
