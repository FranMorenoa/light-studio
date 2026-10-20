/**
 * 子进程编排（ADR-0028 / D-145）：壳不复制服务端启动逻辑，spawn 既有入口。
 *
 * 两条路径（Wave 7 / ADR-0029）：
 * - 开发（`app.isPackaged === false`）：先 API（`apps/studio/scripts/serve.mjs`，
 *   端口由内核选）再界面（Vite dev，端口由壳选好经 `PSB_STUDIO_UI_PORT` 传入；
 *   Vite 配置加载时读 `session.json` 配反代，顺序反了会拿到旧端口）。
 * - 安装包（`true`）：只起 `resources/kernel/server.mjs`（esbuild 单文件，S2），
 *   内核同源提供 `resources/ui`；不起 pnpm，也不起第二个子进程。
 *
 * 就绪判定：API 侧轮询 `<项目>/.studio/session.json` 且 `pid === 子进程 pid`
 * 才认（防陈旧文件）；开发界面的就绪另轮询 `http://127.0.0.1:<uiPort>/`。
 * 退出：Windows `taskkill /pid <pid> /T /F` 杀整棵树；只杀自己 spawn 的 pid，
 * 不按名字杀（用户可能有别的 electron/node 进程）。
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer as createNetServer, type AddressInfo } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 开发布局：`dist/services.js`（apps/desktop/dist）→ 上三层 = 仓库根。
 *
 * 安装包里本文件在 `resources/app.asar/dist/services.js`，这个常量会指进 asar
 * 内部，**生产路径一律不用它**；内核、界面、模板都从 `process.resourcesPath`
 * 拼（见 `packagedLayout`）。保留模块级计算是为了开发路径零改动。
 */
const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SERVE_SCRIPT = join(REPO_ROOT, 'apps', 'studio', 'scripts', 'serve.mjs');

/** 安装包内的固定布局（electron-builder.yml 的 extraResources 与它对账）。 */
export interface PackagedLayout {
  readonly kernelEntry: string;
  readonly uiDir: string;
  readonly templatesDir: string;
}

export function packagedLayout(resourcesPath: string): PackagedLayout {
  return {
    kernelEntry: join(resourcesPath, 'kernel', 'server.mjs'),
    uiDir: join(resourcesPath, 'ui'),
    templatesDir: join(resourcesPath, 'templates'),
  };
}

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
 * 轮询 `session.json` 直到它属于 `expectedPid` 这个进程（防陈旧文件：上一轮没清
 * 干净的文件 pid 不符，继续等本次服务覆写）。纯 Node 逻辑（D-152 单测：临时目录
 * + 假 pid，含陈旧与超时分支）；`read` 供测试注入。
 */
export async function waitForSession(
  sessionFile: string,
  expectedPid: number,
  timeoutMs: number,
  read: (path: string) => Promise<string> = readFileOrEmpty,
): Promise<ApiSession> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const session = parseSessionFile(await read(sessionFile), expectedPid);
    if (session !== null) {
      return session;
    }
    if (Date.now() > deadline) {
      throw new Error(`等待 API 就绪超时（${String(timeoutMs)}ms）：${sessionFile}`);
    }
    await sleep(250);
  }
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
  return awaitWithSession(child, projectRoot, timeoutMs);
}

/**
 * 安装包路径（Wave 7 S4）：`process.execPath` 就是 `摄影建站工具.exe`，带
 * `ELECTRON_RUN_AS_NODE=1` 仍按 Node 跑 `resources/kernel/server.mjs`；`--ui-dir`
 * 让内核同源提供构建后的界面（S1），`PSB_BUILTIN_TEMPLATES` 指向随包模板。
 * 不再 spawn pnpm / Vite。
 */
export async function startPackagedApi(
  projectRoot: string,
  resourcesPath: string,
  timeoutMs: number,
): Promise<{ child: ChildProcess; session: ApiSession }> {
  const layout = packagedLayout(resourcesPath);
  if (!existsSync(layout.kernelEntry)) {
    throw new Error(`安装包缺少内核：${layout.kernelEntry}`);
  }
  const child = spawn(
    process.execPath,
    [layout.kernelEntry, '--project', projectRoot, '--ui-dir', layout.uiDir],
    {
      cwd: projectRoot,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        INIT_CWD: projectRoot,
        PSB_BUILTIN_TEMPLATES: layout.templatesDir,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  return awaitWithSession(child, projectRoot, timeoutMs);
}

/** 等子进程写出的 `session.json` 并认 pid；失败路径按 pid 杀树，不留孤儿。 */
async function awaitWithSession(
  child: ChildProcess,
  projectRoot: string,
  timeoutMs: number,
): Promise<{ child: ChildProcess; session: ApiSession }> {
  const stderrTail = createTail(child);
  const pid = child.pid;
  if (pid === undefined) {
    throw new Error('API 子进程启动失败（未拿到 pid）');
  }
  const sessionFile = join(projectRoot, '.studio', 'session.json');
  const deadline = Date.now() + timeoutMs;
  try {
    for (;;) {
      // 子进程先退了就不必等超时（多半是 --project 无效，入口退出码 2）。
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`API 子进程提前退出（退出码 ${String(child.exitCode)}）\n${stderrTail()}`);
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(`等待 API 就绪超时（${String(timeoutMs)}ms）\n${stderrTail()}`);
      }
      try {
        // 短窗轮询：窗口内要么拿到会话，要么回头检查子进程是否已退、时间是否耗尽。
        const session = await waitForSession(sessionFile, pid, Math.min(remaining, 250));
        return { child, session };
      } catch {
        // 本轮窗口没等到：回循环顶。
      }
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

/** 拖拽路径被拒的原因（界面按它出文案，壳不拼成品句子）。 */
export type ImportPathsReason = 'outside-root' | 'expect-one-directory';

/**
 * 拖拽导入的路径校验（D-148）：目录原样认；文件取所在目录；全部必须落在项目根
 * 之内。最终必须收敛到**一个**来源目录（v0 不做逐文件选择），交给既有的
 * `POST /api/import/scan`——壳不读文件内容，只转交路径。纯 Node + fs（单测用
 * 临时目录覆盖根内 / 根外 / 文件 / 多目录分支）；「还没有项目」由 main 侧判断。
 */
export async function resolveImportPaths(
  root: string,
  paths: unknown,
): Promise<{ ok: true; directory: string } | { ok: false; reason: ImportPathsReason }> {
  if (!Array.isArray(paths) || paths.length === 0) {
    return { ok: false, reason: 'expect-one-directory' };
  }
  const directories = new Set<string>();
  for (const entry of paths) {
    if (typeof entry !== 'string' || entry.trim().length === 0) {
      continue;
    }
    const abs = resolve(entry);
    if (!isInside(root, abs)) {
      return { ok: false, reason: 'outside-root' };
    }
    try {
      const info = await stat(abs);
      directories.add(info.isDirectory() ? abs : dirname(abs));
    } catch {
      return { ok: false, reason: 'outside-root' };
    }
  }
  if (directories.size !== 1) {
    return { ok: false, reason: 'expect-one-directory' };
  }
  const directory = [...directories][0];
  return directory === undefined
    ? { ok: false, reason: 'expect-one-directory' }
    : { ok: true, directory };
}

/** 起界面子进程的外部依赖（main 注入真实实现，单测注入假件）。 */
export interface UiStartHooks {
  readonly pickPort: () => Promise<number>;
  readonly start: (projectRoot: string, uiPort: number) => ChildProcess;
  readonly wait: (uiPort: number) => Promise<void>;
  readonly kill: (pid: number) => void;
}

/** 界面端口竞态重试上限（Vite `strictPort: true`，抢不到就重选）。 */
export const UI_PORT_ATTEMPTS = 3;

/**
 * 起界面并轮询就绪；端口竞态（选完被抢、Vite strictPort 退出）重选重试至多
 * `UI_PORT_ATTEMPTS` 次，失败路径杀掉起了一半的子进程。逻辑在这里收拢成纯编排
 * （D-152），依赖经 `hooks` 注入，单测用假件覆盖「失败重试 / 耗尽抛错」分支。
 */
export async function startUiWithRetry(
  projectRoot: string,
  hooks: UiStartHooks,
): Promise<{ child: ChildProcess; port: number }> {
  let lastError: unknown = new Error('界面未启动');
  for (let attempt = 1; attempt <= UI_PORT_ATTEMPTS; attempt += 1) {
    const port = await hooks.pickPort();
    const child = hooks.start(projectRoot, port);
    try {
      await hooks.wait(port);
      return { child, port };
    } catch (error: unknown) {
      lastError = error;
      if (child.pid !== undefined) {
        hooks.kill(child.pid);
      }
    }
  }
  throw lastError;
}
