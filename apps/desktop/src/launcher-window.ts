/**
 * 首启启动页窗口（W16 F1-B 首片 / ADR-0088 D-245）。
 *
 * 只在「没有 --project、也没有有效最近项目」时出现；两个入口都是具名 IPC：
 * - 「新建站点」：选空目录 → 桌面初始化 → 进编辑器；
 * - 「打开站点」：选已有站点 → 进编辑器。
 *
 * 安全配置与主窗口一致（D-150）：`contextIsolation` / `sandbox` 开、
 * `nodeIntegration` 关、preload 走同一份 `preload.cjs`、拒绝新窗口与导航。
 * 页面是本地文件，不需要任何远程源。
 */
import { fileURLToPath } from 'node:url';

import { BrowserWindow } from 'electron';

const WINDOW_SIZE = { width: 560, height: 460 } as const;

export function createLauncherWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: '摄影建站工具',
    width: WINDOW_SIZE.width,
    height: WINDOW_SIZE.height,
    show: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    webPreferences: {
      preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  // 启动页没有站内链接：任何导航或新窗口一律拒绝。
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  void win.loadFile(fileURLToPath(new URL('./launcher.html', import.meta.url)));
  return win;
}
