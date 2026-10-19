/**
 * Electron 主进程入口（`pnpm desktop` → `apps/desktop/scripts/start.mjs` → 本文件编译产物）。
 *
 * 壳只做三件事（ADR-0028 / D-144）：起服务（S2）、开窗口、转交能力（选目录 / 拖拽路径 /
 * 显示文件，S3/S4）。业务能力全部留在 `apps/studio` 与内核包，本文件不 import 任何
 * `packages/*` 与 `apps/studio`。
 *
 * 启动参数：`pnpm desktop --project <项目根>`；没有则 S3 起弹原生目录选择器。
 */
import { app } from 'electron';

import { createMainWindow } from './window.js';
import type { ShellState } from './window.js';

/** 取 `--name value` 形式的参数（与 `apps/studio/scripts/serve.mjs` 同款）。 */
function argValue(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

const state: ShellState = {
  projectRoot: argValue(process.argv, '--project') ?? null,
};

void app.whenReady().then(() => {
  createMainWindow(state);
});

// 关窗即退出：Studio 服务是壳的子进程（S2 起 before-quit 里收尾），壳死了服务跟着死。
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
