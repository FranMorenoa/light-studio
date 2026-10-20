/**
 * 主窗口与菜单（ADR-0028 / D-150 的安全基线都在这里）。
 *
 * D-150：`contextIsolation` / `sandbox` 开、`nodeIntegration` 关；新开窗口一律 deny；
 * 导航只放行本机 UI 这一个源。preload 是
 * `src/preload.cjs`（纯 CJS——探针实测沙箱 preload 不走 Node 的类型剥离，见
 * ADR-0028 执行记录），构建时被 sync-preload.mjs 拷进 dist，与本文件同目录。
 */
import { fileURLToPath } from 'node:url';

import { BrowserWindow, Menu, dialog, shell, type MenuItemConstructorOptions } from 'electron';

/** 主进程里流转的「当前会话状态」：项目根随会话更新（S3 起由 main 维护）。 */
export interface ShellState {
  projectRoot: string | null;
}

/** 窗口回调：菜单动作转回 main 处理（选目录 + 重启会话 / 关窗收托盘）。 */
export interface WindowHandlers {
  onOpenProject: () => void;
  /** true = 拦截关闭并隐藏（托盘可用且不在退出）；false = 正常关闭。 */
  shouldHideOnClose: () => boolean;
}

const WINDOW_SIZE = { width: 1200, height: 800 } as const;

export function createMainWindow(
  state: ShellState,
  uiUrl: string,
  handlers: WindowHandlers,
): BrowserWindow {
  const win = new BrowserWindow({
    title: 'Studio',
    width: WINDOW_SIZE.width,
    height: WINDOW_SIZE.height,
    show: false,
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

  // S3 关窗到托盘：真正的退出走托盘「退出」或菜单「退出」（都会进 before-quit，
  // 由 shouldHideOnClose 放行）。
  win.on('close', (event) => {
    if (handlers.shouldHideOnClose()) {
      event.preventDefault();
      win.hide();
    }
  });

  // D-150：页面不可信——新开窗口一律拒绝；导航只放行本机 UI 这一个源
  // （hash 路由不触发 will-navigate，不受影响）。
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(uiUrl)) {
      event.preventDefault();
    }
  });

  installMenu(win, state, handlers);
  void win.loadURL(uiUrl);
  return win;
}

/**
 * 菜单只留两组（任务书 S1）：文件 → 打开项目…/在文件夹中显示/退出，视图 → 重新
 * 加载/开发者工具。「打开项目…」走 main 的选目录 + 重启会话（S3）；「在文件夹中
 * 显示」S1 先作用于项目根本身，S4 换成素材路径。
 */
function installMenu(win: BrowserWindow, state: ShellState, handlers: WindowHandlers): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: '文件',
      submenu: [
        {
          label: '打开项目…',
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            handlers.onOpenProject();
          },
        },
        {
          label: '在文件夹中显示',
          click: () => {
            if (state.projectRoot === null) {
              dialog.showErrorBox('在文件夹中显示', '还没有打开任何项目。');
              return;
            }
            shell.showItemInFolder(state.projectRoot);
          },
        },
        { type: 'separator' },
        { role: 'quit', label: '退出' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
