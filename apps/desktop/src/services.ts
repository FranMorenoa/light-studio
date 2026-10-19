/**
 * 子进程编排（ADR-0028 / D-145）：壳不复制服务端启动逻辑，spawn 既有入口——
 * 先 API（`apps/studio/scripts/serve.mjs`，端口由内核选）再界面（Vite dev，
 * 端口由壳选好经 `PSB_STUDIO_UI_PORT` 传入；Vite 配置加载时读 `session.json`
 * 配反代，顺序反了会拿到旧端口）。
 *
 * 就绪判定：API 侧轮询 `<项目>/.studio/session.json` 且 `pid === 子进程 pid`
 * 才认（防陈旧文件）；界面侧轮询 `http://127.0.0.1:<uiPort>/` 返回 200。
 * 退出：Windows `taskkill /pid <pid> /T /F` 杀整棵树；只杀自己 spawn 的 pid，
 * 不按名字杀（用户可能有别的 electron/node 进程）。
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer as createNetServer, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** dist/services.js → apps/desktop → 仓库根（spawn 的 cwd 与既有入口都在这）。 */
const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SERVE_SCRIPT = join(REPO_ROOT, 'apps', 'studio', 'scripts', 'serve.mjs');

/** API 就绪后从 `.studio/session.json` 读出的会话（形状见 studio-http.md §1）。 */
export interface ApiSession {
  readonly port: number;
  readonly token: string;
}

/**
 * 校验 `session.json` 的内容并只认自己 spawn 的进程：pid 不符 = 陈旧文件（上一
 * 次没清掉的），继续轮询等本次服务覆写；port/token 形状不对也视为还没就绪。
 * 纯函数（D-152 单测覆盖：正常 / 陈旧 pid / 坏 JSON / 字段缺失）。
 */
export function parseSessionFile(raw: string, expectedPid: number): ApiSession | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  if (record.pid !== expectedPid) {
    return null;
  }
  if (typeof record.port !== 'number' || !Number.isInteger(record.port) || record.port <= 0) {
    return null;
  }
  if (typeof record.token !== 'string' || record.token.length === 0) {
    return null;
  }
  return { port: record.port, token: record.token };
}

/** 环绕字符串读法：路径 a 是否在根 b 之内（含相等）。纯函数，S4 的路径校验也用它。 */
export function isInside(root: string, target: string): boolean {
  const normalize = (value: string): string =>
    value.replaceAll('/', '\\').replace(/\\+$/, '').toLowerCase();
  const a = normalize(root);
  const b = normalize(target);
  return b === a || b.startsWith(`${a}\\`);
}

/**
 * 壳级最小项目根校验（D-146）：`project.json` 存在且能读出 `schemaVersion`
 * 字段即认；是否真的是合法项目由服务端 `startStudio` 再验一次（不合法退出码 2，
 * 走启动失败路径），两次校验以服务端那次为准。
 */
export async function isProjectRootDir(dir: string): Promise<boolean> {
  try {
    const parsed = JSON.parse(await readFile(join(dir, 'project.json'), 'utf8')) as unknown;
    if (typeof parsed !== 'object' || parsed === null) {
      return false;
    }
    return (
      typeof (parsed as Record<string, unknown>).schemaVersion === 'string' ||
      typeof (parsed as Record<string, unknown>).schemaVersion === 'number'
    );
  } catch {
    return false;
  }
}

/**
 * 选一个空闲端口：`listen(0)` 由内核分配后立刻关掉再用。竞态明写在这里——
 * close 到 Vite 真正 listen 之间端口可能被抢；Vite 是 `strictPort: true`，抢不到
 * 会直接报错退出，壳在外面重选重试（见 main.ts 的 boot，最多 3 次）。
 */
export function pickFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port;
      server.close(() => {
        resolve(port);
      });
    });
  });
}

/**
 * 起 API 子进程：Electron 自带 Node（`ELECTRON_RUN_AS_NODE=1`）直接跑
 * `serve.mjs`，参数只有 `--project`（端口由内核选，D-111 的入口不变）；
 * `INIT_CWD` 指向项目根，serve.mjs 按它解析相对路径。返回子进程与会话。
 */
export async function startApi(
  projectRoot: string,
  timeoutMs: number,
): Promise<{ child: ChildProcess; session: ApiSession }> {
  const child = spawn(process.execPath, [SERVE_SCRIPT, '--project', projectRoot], {
    cwd: REPO_ROOT,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', INIT_CWD: projectRoot },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const stderrTail = createTail(child);
  const pid = child.pid;
  if (pid === undefined) {
    throw new Error('API 子进程启动失败（未拿到 pid）');
  }
  const sessionFile = join(projectRoot, '.studio', 'session.json');
  const deadline = Date.now() + timeoutMs;
  try {
    for (;;) {
      // 子进程先退了就不必等超时（多半是 --project 无效，serve.mjs 退出码 2）。
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`API 子进程提前退出（退出码 ${String(child.exitCode)}）\n${stderrTail()}`);
      }
      const session = parseSessionFile(await readFileOrEmpty(sessionFile), pid);
      if (session !== null) {
        return { child, session };
      }
      if (Date.now() > deadline) {
        throw new Error(`等待 API 就绪超时（${String(timeoutMs)}ms）\n${stderrTail()}`);
      }
      await sleep(250);
    }
  } catch (error: unknown) {
    // 失败路径不留孤儿：ELECTRON_RUN_AS_NODE 的进程名仍是 electron.exe，只能按 pid 杀。
    killTree(pid);
    throw error;
  }
}

/**
 * 起界面子进程：`pnpm --filter @psb/studio dev`。pnpm 是 .cmd 垫片，`spawn` 不做
 * PATHEXT 解析，包一层 `ComSpec /c`（已知坑：Electron 继承的 PATH 里有 pnpm，
 * 但直接 spawn 'pnpm' 在 Windows 上找不到）。就绪由调用方轮询 UI 地址。
 */
export function startUi(projectRoot: string, uiPort: number): ChildProcess {
  const comspec = process.env.ComSpec ?? 'cmd.exe';
  return spawn(comspec, ['/d', '/s', '/c', 'pnpm --filter @psb/studio dev'], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PSB_STUDIO_PROJECT: projectRoot,
      PSB_STUDIO_UI_PORT: String(uiPort),
      NODE_ENV: 'development',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
}

/** 轮询 UI 首页直到 200（Vite 起来之前连接被拒，视为未就绪继续等）。 */
export async function waitForUi(uiPort: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const response = await fetch(`http://127.0.0.1:${String(uiPort)}/`, {
        signal: AbortSignal.timeout(1500),
      });
      if (response.ok) {
        return;
      }
    } catch {
      // 还没起来：继续轮询。
    }
    if (Date.now() > deadline) {
      throw new Error(`等待界面就绪超时（端口 ${String(uiPort)}）`);
    }
    await sleep(250);
  }
}

/** 杀整棵进程树（Windows taskkill /T；其余平台 SIGTERM 单进程即可——v0 只发 Windows）。 */
export function killTree(pid: number): void {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // 进程已经不在了：退出清理不需要报错。
  }
}

async function readFileOrEmpty(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return '';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** 留 stderr 尾部（超时 / 意外退出时给弹窗看真正原因）。 */
function createTail(child: ChildProcess, maxLines = 12): () => string {
  const lines: string[] = [];
  child.stderr?.on('data', (chunk: Buffer) => {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) {
      if (line.trim().length > 0) {
        lines.push(line);
      }
    }
    while (lines.length > maxLines) {
      lines.shift();
    }
  });
  return () => lines.join('\n');
}
