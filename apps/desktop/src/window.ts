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

/** 主进程里流转的「当前会话状态」：S1 只有项目根；S2 起加端口与令牌。 */
export interface ShellState {
  projectRoot: string | null;
}

const WINDOW_SIZE = { width: 1200, height: 800 } as const;

export function createMainWindow(state: ShellState, uiUrl: string): BrowserWindow {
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

  // D-150：页面不可信——新开窗口一律拒绝；导航只放行本机 UI 这一个源
  // （hash 路由不触发 will-navigate，不受影响）。
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(uiUrl)) {
      event.preventDefault();
    }
  });

  installMenu(win, state);
  void win.loadURL(uiUrl);
  return win;
}

/**
 * 菜单只留两组（任务书 S1）：文件 → 打开项目…/在文件夹中显示/退出，视图 → 重新
 * 加载/开发者工具。「在文件夹中显示」S1 先作用于项目根本身；S4 换成素材路径。
 */
function installMenu(win: BrowserWindow, state: ShellState): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: '文件',
      submenu: [
        {
          label: '打开项目…',
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            void pickDirectory(win).then((picked) => {
              if (picked !== null) {
                state.projectRoot = picked;
                win.setTitle(`Studio — ${picked}`);
              }
            });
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

/** 原生目录选择器（D-146）；用户取消返回 null。是否「真的是项目根」S3 起才校验。 */
function pickDirectory(win: BrowserWindow): Promise<string | null> {
  return dialog
    .showOpenDialog(win, { title: '选择项目文件夹', properties: ['openDirectory'] })
    .then((result) => {
      const first = result.filePaths[0];
      return result.canceled || first === undefined ? null : first;
    });
}
