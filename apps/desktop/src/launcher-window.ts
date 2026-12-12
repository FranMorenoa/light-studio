/**
 * 首启/新建启动页窗口（阶段 U2 升级为 980×680 工具蓝无框双栏启动窗口）。
 *
 * - 移除默认英文菜单栏，采用与主窗口一致的 `titleBarStyle: 'hidden'` +
 *   工具蓝 `titleBarOverlay`（默认暗房 #21242b / #e6e8ed / 42px，支持随主题切换浅色）；
 * - 安全配置与主窗口一致（D-150）：`contextIsolation` / `sandbox` 开、
 *   `nodeIntegration` 关、preload 走同一份 `preload.cjs`、拒绝新窗口与导航。
 */
import { fileURLToPath } from 'node:url';

import { BrowserWindow, Menu } from 'electron';

import { DEFAULT_DESKTOP_LOCALE, getDesktopMessages, type DesktopLocale } from './i18n.js';
import { DARKROOM_TITLEBAR_OVERLAY, resolveDesktopWindowIconPath } from './window.js';

export const LAUNCHER_WINDOW_SIZE = {
  width: 980,
  height: 680,
  minWidth: 840,
  minHeight: 580,
} as const;

export function createLauncherWindow(
  locale: DesktopLocale = DEFAULT_DESKTOP_LOCALE,
): BrowserWindow {
  Menu.setApplicationMenu(null);
  const iconPath = resolveDesktopWindowIconPath();

  const win = new BrowserWindow({
    title: getDesktopMessages(locale).window.launcher,
    ...(iconPath === undefined ? {} : { icon: iconPath }),
    width: LAUNCHER_WINDOW_SIZE.width,
    height: LAUNCHER_WINDOW_SIZE.height,
    minWidth: LAUNCHER_WINDOW_SIZE.minWidth,
    minHeight: LAUNCHER_WINDOW_SIZE.minHeight,
    backgroundColor: '#13161d',
    titleBarStyle: 'hidden',
    titleBarOverlay: DARKROOM_TITLEBAR_OVERLAY,
    autoHideMenuBar: true,
    show: false,
    resizable: true,
    maximizable: true,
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

  void win.loadFile(fileURLToPath(new URL('./launcher.html', import.meta.url)), {
    query: { lang: locale },
  });
  return win;
}
