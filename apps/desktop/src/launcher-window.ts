/**
 * 首启/新建启动页窗口（阶段 3-1 升级为 680×480 暗房无框双栏窗口）。
 *
 * - 移除默认英文菜单栏，采用与主窗口一致的 `titleBarStyle: 'hidden'` +
 *   `titleBarOverlay`（#121316 / #f2f2f0 / 40px）；
 * - 安全配置与主窗口一致（D-150）：`contextIsolation` / `sandbox` 开、
 *   `nodeIntegration` 关、preload 走同一份 `preload.cjs`、拒绝新窗口与导航。
 */
import { fileURLToPath } from 'node:url';

import { BrowserWindow, Menu } from 'electron';

export const LAUNCHER_WINDOW_SIZE = { width: 680, height: 480 } as const;

export function createLauncherWindow(): BrowserWindow {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    title: '摄影建站工具',
    width: LAUNCHER_WINDOW_SIZE.width,
    height: LAUNCHER_WINDOW_SIZE.height,
    backgroundColor: '#18191d',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#121316',
      symbolColor: '#f2f2f0',
      height: 40,
    },
    autoHideMenuBar: true,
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

  win.setMenu(null);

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
