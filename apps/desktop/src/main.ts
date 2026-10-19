/**
 * Electron 主进程入口（`pnpm desktop` → `apps/desktop/scripts/start.mjs` → 本文件编译产物）。
 *
 * 壳只做三件事（ADR-0028 / D-144）：起服务、开窗口、转交能力（选目录 / 拖拽路径 /
 * 显示文件）。业务能力全部留在 `apps/studio` 与内核包，本文件不 import 任何
 * `packages/*` 与 `apps/studio`。
 *
 * 启动编排（D-145 / D-146）：项目根按 `--project` → 最近项目 → 原生选择器（最多
 * 3 次）解析；先 API 再界面（Vite 配置加载时读 `session.json` 配反代），界面端口
 * 由壳选好重试至多三次；任一子进程意外退出 → 弹错误框并退出，不做静默重启。
 * 单实例：第二次启动聚焦已有窗口，带 `--project` 时直接切到那个项目。
 * 会话交接（D-147）：`psb:session:sync` 在窗口加载前可同步取 `{ root, apiPort,
 * token, uiUrl }`，preload 转交界面。
 */
import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { ChildProcess } from 'node:child_process';

import { app, BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron';

import {
  isInside,
  isProjectRootDir,
  killTree,
  pickFreePort,
  startApi,
  startUi,
  waitForUi,
} from './services.js';
import { addRecent, readRecentFile, writeRecentFile } from './session.js';
import type { RecentEntry } from './session.js';
import { createMainWindow } from './window.js';
import type { ShellState } from './window.js';

/** API 与界面的就绪超时（任务书 S2：15s）。 */
const START_TIMEOUT_MS = 15_000;
/** 界面端口竞态重试上限（Vite `strictPort: true`，抢不到就重选）。 */
const UI_PORT_ATTEMPTS = 3;
/** 目录选择器的不合格重选上限（任务书 S3：3 次后退出）。 */
const PICK_ATTEMPTS = 3;

/** 界面挂载前要拿到的会话（preload 同步转交；`getSession` 的返回值）。 */
interface DesktopSession {
  readonly root: string;
  readonly apiPort: number;
  readonly token: string;
  readonly uiUrl: string;
}

/** 拖拽路径被拒的原因（界面按它出文案，壳不拼成品句子）。 */
type ImportPathsReason = 'no-project' | 'outside-root' | 'expect-one-directory';

/** 取 `--name value` 形式的参数（与 `apps/studio/scripts/serve.mjs` 同款）。 */
function argValue(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

const state: ShellState = {
  projectRoot: argValue(process.argv, '--project') ?? null,
};

/** 本壳拉起的两棵子进程树；null = 还没起或已经收尾。 */
let running: { api: ChildProcess; ui: ChildProcess } | null = null;
let session: DesktopSession | null = null;
/** 主动退出时置位：子进程 exit 监听只在意外退出时弹窗，避免退出途中自我触发。 */
let quitting = false;
/** 会话代数：重启项目时自增，旧子进程的崩溃监听随之失效。 */
let generation = 0;
/** 起会话进行中（防重入：openProject 与启动流程并发时后者直接拒绝）。 */
let booting = false;

// D-147：preload 在窗口加载时 sendSync 一次，处理器必须先于第一个窗口注册。
ipcMain.on('psb:session:sync', (event) => {
  event.returnValue = session;
});
ipcMain.handle('psb:project:pick', () => pickProjectRoot(1));
ipcMain.handle('psb:project:open', (_event, root: unknown) => openProject(root));
ipcMain.handle('psb:reveal', (_event, target: unknown) => revealInFolder(target));
ipcMain.handle('psb:import:paths', (_event, paths: unknown) => resolveImportPaths(paths));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    void handleSecondInstance(argv);
  });

  void app.whenReady().then(() => {
    void boot();
  });
}

// 关窗即退出：Studio 服务是壳的子进程，before-quit 里收尾，壳死了服务跟着死。
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  quitting = true;
  stopRunning();
});

async function boot(): Promise<void> {
  const projectRoot = await resolveProjectRoot();
  if (projectRoot === null) {
    app.quit();
    return;
  }
  await startSession(projectRoot);
}

/** 项目根解析（D-146）：`--project` 优先，其次最近项目（失效条目丢弃），再选择器。 */
async function resolveProjectRoot(): Promise<string | null> {
  const arg = state.projectRoot;
  if (arg !== null) {
    const abs = resolve(arg);
    if (!(await isProjectRootDir(abs))) {
      dialog.showErrorBox('不是项目根', `--project 指向的文件夹缺 project.json：\n${abs}`);
      return null;
    }
    return abs;
  }
  for (const entry of await readValidRecent()) {
    return entry.root; // 最近列表读取时已校验，第一条就是「上次打开的项目」。
  }
  return pickProjectRoot(PICK_ATTEMPTS);
}

/**
 * 原生目录选择器 + 项目根校验；不合格弹框重选，`attempts` 次后放弃（返回 null，
 * 调用方退出）。启动期还没有窗口，`showOpenDialog` 不传 parent。
 */
async function pickProjectRoot(attempts: number): Promise<string | null> {
  for (let remaining = attempts; remaining > 0; remaining -= 1) {
    const win = BrowserWindow.getAllWindows()[0];
    const picked = await pickDirectory(win);
    if (picked === null) {
      return null;
    }
    if (await isProjectRootDir(picked)) {
      return picked;
    }
    dialog.showErrorBox(
      '不是项目根',
      `所选文件夹缺 project.json（剩 ${String(remaining - 1)} 次机会）：\n${picked}`,
    );
  }
  return null;
}

/** 起一整套会话：API → 界面 → 窗口，成功后记最近项目。失败弹框退出。 */
async function startSession(projectRoot: string): Promise<void> {
  if (booting) {
    return;
  }
  booting = true;
  try {
    const { child: api, session: apiSession } = await startApi(projectRoot, START_TIMEOUT_MS);
    watchForCrash(api, 'API 服务');
    const ui = await startUiWithRetry(projectRoot);
    watchForCrash(ui.child, '界面');
    running = { api, ui: ui.child };
    state.projectRoot = projectRoot;
    const uiUrl = `http://127.0.0.1:${String(ui.port)}/`;
    session = { root: projectRoot, apiPort: apiSession.port, token: apiSession.token, uiUrl };
    createMainWindow(state, uiUrl, { onOpenProject: () => void openProject(undefined) });
    void recordRecent(projectRoot);
  } catch (error: unknown) {
    stopRunning();
    session = null;
    dialog.showErrorBox('启动失败', error instanceof Error ? error.message : String(error));
    app.quit();
  } finally {
    booting = false;
  }
}

/** 打开/切换项目（菜单「打开项目…」与 `openProject` IPC 共用）：杀旧树、关旧窗、重开。 */
async function openProject(root: unknown): Promise<{ ok: boolean }> {
  if (booting) {
    return { ok: false };
  }
  let target: string | null;
  if (typeof root === 'string' && root.trim().length > 0) {
    const abs = resolve(root);
    target = (await isProjectRootDir(abs)) ? abs : null;
  } else {
    target = await pickProjectRoot(PICK_ATTEMPTS);
  }
  if (target === null) {
    return { ok: false };
  }
  await restartSession(target);
  return { ok: true };
}

async function restartSession(projectRoot: string): Promise<void> {
  stopRunning();
  session = null;
  for (const win of BrowserWindow.getAllWindows()) {
    win.destroy();
  }
  await startSession(projectRoot);
}

/** 起界面并轮询就绪；端口竞态（选完被抢、Vite strictPort 退出）重选重试。 */
async function startUiWithRetry(
  projectRoot: string,
): Promise<{ child: ChildProcess; port: number }> {
  let lastError: unknown = new Error('界面未启动');
  for (let attempt = 1; attempt <= UI_PORT_ATTEMPTS; attempt += 1) {
    const port = await pickFreePort();
    const child = startUi(projectRoot, port);
    try {
      await waitForUi(port, START_TIMEOUT_MS);
      return { child, port };
    } catch (error: unknown) {
      lastError = error;
      if (child.pid !== undefined) {
        killTree(child.pid);
      }
    }
  }
  throw lastError;
}

function watchForCrash(child: ChildProcess, label: string): void {
  const mine = generation;
  child.once('exit', (code) => {
    if (quitting || mine !== generation) {
      return; // 主动退出或重启换代的退出都不算事故。
    }
    dialog.showErrorBox(
      `${label}已退出`,
      `${label}意外退出（退出码 ${String(code)}），应用将关闭。`,
    );
    app.quit();
  });
}

/** 杀当前两棵树并使它们的崩溃监听失效（重启与退出共用）。 */
function stopRunning(): void {
  generation += 1;
  if (running === null) {
    return;
  }
  for (const child of [running.api, running.ui]) {
    if (child.pid !== undefined) {
      killTree(child.pid);
    }
  }
  running = null;
}

async function handleSecondInstance(argv: readonly string[]): Promise<void> {
  const project = argValue(argv, '--project');
  if (project !== undefined && !booting) {
    const abs = resolve(project);
    if (await isProjectRootDir(abs)) {
      state.projectRoot = abs;
      await restartSession(abs);
      return;
    }
  }
  focusMainWindow();
}

function focusMainWindow(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isMinimized()) {
      win.restore();
    }
    win.focus();
  }
}

/**
 * 「在文件夹里显示」（D-148）：只接受项目根之内的路径——渲染进程传来的一般是
 * 相对 `session.root` 的素材路径，绝对路径也认（resolve 后落在根下才放行）。
 */
function revealInFolder(target: unknown): boolean {
  if (session === null || typeof target !== 'string' || target.trim().length === 0) {
    return false;
  }
  const abs = resolve(session.root, target);
  if (!isInside(session.root, abs) || !existsSync(abs)) {
    return false;
  }
  shell.showItemInFolder(abs);
  return true;
}

/**
 * 拖拽导入的路径校验（D-148）：目录原样认；文件取所在目录；全部必须落在项目
 * 根之内。最终必须收敛到**一个**来源目录（v0 不做逐文件选择），交给既有的
 * `POST /api/import/scan`——壳不读文件内容，只转交路径。
 */
async function resolveImportPaths(
  paths: unknown,
): Promise<{ ok: true; directory: string } | { ok: false; reason: ImportPathsReason }> {
  if (session === null) {
    return { ok: false, reason: 'no-project' };
  }
  if (!Array.isArray(paths) || paths.length === 0) {
    return { ok: false, reason: 'expect-one-directory' };
  }
  const directories = new Set<string>();
  for (const entry of paths) {
    if (typeof entry !== 'string' || entry.trim().length === 0) {
      continue;
    }
    const abs = resolve(entry);
    if (!isInside(session.root, abs)) {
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

/** 记最近项目（写失败忽略——壳私有状态，不值得打扰用户）。 */
async function recordRecent(projectRoot: string): Promise<void> {
  try {
    const dir = app.getPath('userData');
    const entries = await readRecentFile(dir);
    const next = addRecent(entries, projectRoot);
    await writeRecentFile(dir, next);
  } catch {
    // 忽略。
  }
}

/** 读最近项目并丢弃已失效的条目（目录被删 / 不再是项目根）。 */
async function readValidRecent(): Promise<RecentEntry[]> {
  const entries = await readRecentFile(app.getPath('userData'));
  const valid: RecentEntry[] = [];
  for (const entry of entries) {
    if (await isProjectRootDir(entry.root)) {
      valid.push(entry);
    }
  }
  return valid;
}

/** 原生目录选择器；用户取消返回 null。 */
async function pickDirectory(win: BrowserWindow | undefined): Promise<string | null> {
  const options: OpenDialogOptions = { title: '选择项目文件夹', properties: ['openDirectory'] };
  const result = await (win === undefined
    ? dialog.showOpenDialog(options)
    : dialog.showOpenDialog(win, options));
  const first = result.filePaths[0];
  return result.canceled || first === undefined ? null : first;
}
