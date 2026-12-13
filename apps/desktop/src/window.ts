/**
 * 主窗口与无框一体化外壳配置（ADR-0028 / D-150 安全基线 + 阶段 3-1 40px 顶栏）。
 *
 * - D-150：`contextIsolation` / `sandbox` 开、`nodeIntegration` 关；新开窗口一律 deny；
 *   导航只放行本机 UI 这一个源。preload 是 `src/preload.cjs`。
 * - 阶段 3-1：移除原生「文件 / 视图」菜单条，采用 `titleBarStyle: 'hidden'` +
 *   `40px` 暗房 `titleBarOverlay`（保留 Windows 原生最小化/最大化/关闭按钮及贴靠），
 *   通过 `before-input-event` 保留 `Ctrl+R` / `F12` / `Ctrl+O` 快捷键。
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BrowserWindow, Menu, type Input } from 'electron';

import { DEFAULT_DESKTOP_LOCALE, formatStudioWindowTitle, type DesktopLocale } from './i18n.js';

/** 主进程里流转的「当前会话状态」：项目根随会话更新（S3 起由 main 维护）。 */
export interface ShellState {
  projectRoot: string | null;
}

/** 窗口回调：快捷键动作转回 main 处理（选目录 + 重启会话 / 关窗收托盘）。 */
export interface WindowHandlers {
  onOpenProject: () => void;
  /** true = 拦截关闭并隐藏（托盘可用且不在退出）；false = 正常关闭。 */
  shouldHideOnClose: () => boolean;
  readonly locale?: DesktopLocale;
  readonly siteName?: string | null;
}

export const MAIN_WINDOW_SIZE = {
  width: 1280,
  height: 820,
  minWidth: 900,
  minHeight: 600,
} as const;
export const DARKROOM_TITLEBAR_OVERLAY = {
  color: '#21242b',
  symbolColor: '#e6e8ed',
  height: 42,
} as const;

export const LIGHT_TITLEBAR_OVERLAY = {
  color: '#e6ebf2',
  symbolColor: '#111827',
  height: 42,
} as const;

export function titlebarOverlayForTheme(theme: 'dark' | 'light'): {
  readonly color: string;
  readonly symbolColor: string;
  readonly height: number;
} {
  return theme === 'light' ? LIGHT_TITLEBAR_OVERLAY : DARKROOM_TITLEBAR_OVERLAY;
}

export type WindowShortcutAction = 'reload' | 'toggle-devtools' | 'open-project' | null;

/** 无原生菜单条下保留的核心窗口快捷键（纯函数，供单测直接验证）。 */
export function matchWindowShortcut(
  input: Pick<Input, 'type' | 'key' | 'control' | 'meta' | 'shift' | 'alt'>,
): WindowShortcutAction {
  if (input.type !== 'keyDown') {
    return null;
  }
  const mod = input.control || input.meta;
  const key = input.key.toLowerCase();
  if (key === 'f12' && !mod && !input.alt && !input.shift) {
    return 'toggle-devtools';
  }
  if (mod && input.shift && key === 'i' && !input.alt) {
    return 'toggle-devtools';
  }
  if (mod && !input.shift && !input.alt && key === 'r') {
    return 'reload';
  }
  if (mod && !input.shift && !input.alt && key === 'o') {
    return 'open-project';
  }
  return null;
}

export function withUiLanguageParam(uiUrl: string, locale: DesktopLocale): string {
  try {
    const parsed = new URL(uiUrl);
    const existing = parsed.searchParams.get('lang');
    if (existing === null || existing.trim() === '') {
      parsed.searchParams.set('lang', locale);
    }
    return parsed.toString();
  } catch {
    return uiUrl;
  }
}

export function resolveDesktopWindowIconPath(): string | undefined {
  const candidates = [
    typeof process.resourcesPath === 'string' && process.resourcesPath.length > 0
      ? join(process.resourcesPath, 'icon.png')
      : '',
    fileURLToPath(new URL('../build/icon.png', import.meta.url)),
  ];
  for (const candidate of candidates) {
    if (candidate !== '' && existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export function installDesktopApplicationMenu(platform: NodeJS.Platform = process.platform): void {
  if (platform === 'darwin') {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]),
    );
    return;
  }
  Menu.setApplicationMenu(null);
}

export function createMainWindow(
  _state: ShellState,
  uiUrl: string,
  handlers: WindowHandlers,
): BrowserWindow {
  installDesktopApplicationMenu();

  const locale = handlers.locale ?? DEFAULT_DESKTOP_LOCALE;
  const initialTitle = formatStudioWindowTitle(locale, handlers.siteName);
  const iconPath = resolveDesktopWindowIconPath();
  const isMac = process.platform === 'darwin';

  const win = new BrowserWindow({
    title: initialTitle,
    ...(iconPath === undefined ? {} : { icon: iconPath }),
    width: MAIN_WINDOW_SIZE.width,
    height: MAIN_WINDOW_SIZE.height,
    minWidth: MAIN_WINDOW_SIZE.minWidth,
    minHeight: MAIN_WINDOW_SIZE.minHeight,
    backgroundColor: '#21242b',
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 14, y: 14 } }
      : { titleBarOverlay: DARKROOM_TITLEBAR_OVERLAY, autoHideMenuBar: true }),
    show: false,
    webPreferences: {
      preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (!isMac) {
    win.setMenu(null);
  }

  // 防止 index.html 固定 <title> 在非简体中文语言下覆写原生窗口标题栏。
  win.on('page-title-updated', (event) => {
    event.preventDefault();
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  // S3 关窗到托盘：真正的退出走托盘「退出」（进 before-quit，由 shouldHideOnClose 放行）。
  win.on('close', (event) => {
    if (handlers.shouldHideOnClose()) {
      event.preventDefault();
      win.hide();
    }
  });

  // D-150：页面不可信——新开窗口一律拒绝；导航只放行本机 UI 这一个源。
  let allowedPrefix = uiUrl;
  try {
    const parsedBase = new URL(uiUrl);
    allowedPrefix = `${parsedBase.origin}${parsedBase.pathname}`;
  } catch {
    allowedPrefix = uiUrl;
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(allowedPrefix)) {
      event.preventDefault();
    }
  });

  // 去除原生菜单条后，继续保留刷新（Ctrl+R）、开发者工具（F12 / Ctrl+Shift+I）与打开站点（Ctrl+O）。
  win.webContents.on('before-input-event', (event, input) => {
    const action = matchWindowShortcut(input);
    if (action === 'reload') {
      event.preventDefault();
      win.webContents.reload();
    } else if (action === 'toggle-devtools') {
      event.preventDefault();
      win.webContents.toggleDevTools();
    } else if (action === 'open-project') {
      event.preventDefault();
      handlers.onOpenProject();
    }
  });

  void win.loadURL(withUiLanguageParam(uiUrl, locale));
  return win;
}
