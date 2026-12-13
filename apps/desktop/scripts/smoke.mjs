/**
 * 手工冒烟（任务书 S5，不进根 `pnpm check`）：以真实启动链起一次壳，60 秒内
 * 窗口标题出现「Studio」即 PASS，随杀掉整棵进程树并打印结果。
 *
 * 隔离三件套：项目用 typical 夹具的新副本（`tests/.tmp/desktop-smoke/project`）；
 * `PSB_DESKTOP_USER_DATA` 把 userData 重定向到临时目录（不碰真实最近项目，也
 * 不与正在运行的壳抢单实例锁）；调试端口由本脚本现选（`--remote-debugging-port`），
 * 用 `/json` 轮询页面标题，不需要真看窗口。Electron 日志走
 * `ELECTRON_ENABLE_LOGGING=1`，失败时把输出尾部一并打出。
 */
import { spawn, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ensureElectronBinary } from './ensure-electron.mjs';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const REPO_ROOT = resolve(APP_DIR, '..', '..');
const FIXTURE = join(REPO_ROOT, 'tests', 'fixtures', 'typical');
const PROJECT_DIR = join(REPO_ROOT, 'tests', '.tmp', 'desktop-smoke', 'project');
const TIMEOUT_MS = 60_000;

function pickFreePort() {
  return new Promise((resolvePort, rejectPort) => {
    const server = createNetServer();
    server.once('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => {
        resolvePort(port);
      });
    });
  });
}

async function waitForStudioTitle(debugPort, deadline) {
  for (;;) {
    try {
      const response = await fetch(`http://127.0.0.1:${String(debugPort)}/json`, {
        signal: AbortSignal.timeout(1500),
      });
      const targets = await response.json();
      const page = targets.find((t) => t.type === 'page' && String(t.title).includes('Studio'));
      if (page !== undefined) {
        return page;
      }
    } catch {
      // 调试端口还没起：继续轮询。
    }
    if (Date.now() > deadline) {
      return null;
    }
    await new Promise((resolveWait) => {
      setTimeout(resolveWait, 1000);
    });
  }
}

function killTree(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-pid, 'SIGTERM');
    return;
  } catch {
    // 回退单 pid。
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // 已经退出。
  }
}

const userData = await mkdtemp(join(tmpdir(), 'psb-desktop-smoke-'));
let electron = null;
let tail = '';
let pass = false;
try {
  // 每次冒烟用夹具的新副本，避免旧运行残留的 .studio/session.json 干扰。
  await rm(PROJECT_DIR, { recursive: true, force: true });
  await mkdir(join(PROJECT_DIR, '..'), { recursive: true });
  await cp(FIXTURE, PROJECT_DIR, { recursive: true });

  const electronPath = ensureElectronBinary(APP_DIR);
  const debugPort = await pickFreePort();
  electron = spawn(
    electronPath,
    ['.', '--project', PROJECT_DIR, `--remote-debugging-port=${String(debugPort)}`],
    {
      cwd: APP_DIR,
      env: {
        ...process.env,
        PSB_DESKTOP_USER_DATA: userData,
        ELECTRON_ENABLE_LOGGING: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
      windowsHide: true,
    },
  );
  const collect = (chunk) => {
    tail = `${tail}${chunk.toString('utf8')}`.split('\n').slice(-12).join('\n');
  };
  electron.stdout.on('data', collect);
  electron.stderr.on('data', collect);

  const page = await waitForStudioTitle(debugPort, Date.now() + TIMEOUT_MS);
  pass = page !== null;
  console.log(
    pass
      ? `PASS — 窗口标题「${page.title}」（调试端口 ${String(debugPort)}）`
      : `FAIL — ${String(TIMEOUT_MS / 1000)}s 内没等到「Studio」窗口标题`,
  );
} catch (error) {
  console.log(`FAIL — ${error instanceof Error ? error.message : String(error)}`);
} finally {
  if (electron !== null && electron.pid !== undefined) {
    killTree(electron.pid);
  }
  if (!pass && tail.length > 0) {
    console.log('—— Electron 输出尾部 ——');
    console.log(tail);
  }
  await rm(userData, { recursive: true, force: true }).catch(() => {});
}
process.exitCode = pass ? 0 : 1;
