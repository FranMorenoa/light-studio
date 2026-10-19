/**
 * Electron 主进程入口（`pnpm desktop` → `apps/desktop/scripts/start.mjs` → 本文件编译产物）。
 *
 * 壳只做三件事（ADR-0028 / D-144）：起服务、开窗口、转交能力（选目录 / 拖拽路径 /
 * 显示文件）。业务能力全部留在 `apps/studio` 与内核包，本文件不 import 任何
 * `packages/*` 与 `apps/studio`。
 *
 * 启动编排（D-145）：先 API 再界面（Vite 配置加载时读 `session.json` 配反代），
 * 界面端口由壳选好重试至多三次；任一子进程意外退出 → 弹错误框并退出，不做静默重启。
 * 单实例：第二次启动只聚焦已有窗口，新项目路径转给已运行实例。
 */
import { resolve } from 'node:path';
import type { ChildProcess } from 'node:child_process';

import { app, dialog, BrowserWindow } from 'electron';

import { killTree, pickFreePort, startApi, startUi, waitForUi } from './services.js';
import { createMainWindow } from './window.js';
import type { ShellState } from './window.js';

/** API 与界面的就绪超时（任务书 S2：15s）。 */
const START_TIMEOUT_MS = 15_000;
/** 界面端口竞态重试上限（Vite `strictPort: true`，抢不到就重选）。 */
const UI_PORT_ATTEMPTS = 3;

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
/** 主动退出时置位：子进程 exit 监听只在意外退出时弹窗，避免退出途中自我触发。 */
let quitting = false;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const project = argValue(argv, '--project');
    if (project !== undefined) {
      state.projectRoot = project;
    }
    // v0 不热切换项目（重开要重启两棵子进程树，S3 起走完整「打开项目」流程）；
    // 这里先把路径记下并聚焦已有窗口。
    focusMainWindow();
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
  const raw = state.projectRoot;
  if (raw === null) {
    // S3 起换成原生目录选择器 + 最近项目；v0 编排阶段没有项目就没法起服务。
    dialog.showErrorBox('缺少项目', '请用 `pnpm desktop --project <项目根>` 指定要打开的项目。');
    app.quit();
    return;
  }
  const projectRoot = resolve(raw);
  try {
    // S3 起 session（token）经 preload 交给界面；编排阶段先只留子进程。
    const { child: api } = await startApi(projectRoot, START_TIMEOUT_MS);
    watchForCrash(api, 'API 服务');
    const ui = await startUiWithRetry(projectRoot);
    watchForCrash(ui.child, '界面');
    running = { api, ui: ui.child };
    createMainWindow(state, `http://127.0.0.1:${String(ui.port)}/`);
  } catch (error: unknown) {
    stopRunning();
    dialog.showErrorBox('启动失败', error instanceof Error ? error.message : String(error));
    app.quit();
  }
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
  child.once('exit', (code) => {
    if (quitting) {
      return;
    }
    dialog.showErrorBox(
      `${label}已退出`,
      `${label}意外退出（退出码 ${String(code)}），应用将关闭。`,
    );
    app.quit();
  });
}

function stopRunning(): void {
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

function focusMainWindow(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isMinimized()) {
      win.restore();
    }
    win.focus();
  }
}
