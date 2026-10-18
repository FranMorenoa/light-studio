/**
 * 项目文件的监听（studio-http.md §4 的 `file.changed`：外部编辑器改了项目文件，防抖后发）。
 *
 * 四条自限：
 * 1. **尽力而为**：`fs.watch` 在各平台行为不一致（Windows 支持 recursive，出错就静默
 *    退化为没有监听），监听不可用不能影响服务本身的可用性；
 * 2. **不监听自己的写**：保存/构建刚写过的路径在窗口内抑制（`suppress`）。判定放两处——
 *    事件到达时查一次、防抖到期时**再查一次**：Windows 上 watcher 的回调可能与写完成
 *    回调同轮触发且顺序不定，只在到达时查会漏（抑制登记晚于事件就拦不住）；
 * 3. **只报文件**：Windows 会把「目录内文件变化」报成目录自身的事件（`content/works`），
 *    到期时 `stat` 一把，是目录就丢；抑制时也把父目录一并登记，自己的写两路都不漏；
 * 4. **只关心项目输入**：`dist/`、`.git/`、`.studio/`、`node_modules/`（含目录自身）
 *    与 `.lock`、原子写的 `.tmp` 中转文件不进事件。
 *
 * 防抖：同一文件在窗口内的连续改动只发一条；路径一律转成 POSIX 相对路径给界面。
 */

import { watch, type FSWatcher } from 'node:fs';
import { stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const IGNORED_ROOTS = ['dist', '.git', '.studio', 'node_modules'] as const;
const IGNORED_FILES = new Set(['.lock']);
const DEBOUNCE_MS = 300;
/** 自己刚写过的路径，在这段时间内不再广播（毫秒）。 */
const SELF_WRITE_WINDOW_MS = 1_500;

export class ProjectWatcher {
  private watcher: FSWatcher | null = null;
  private root = '';
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly selfWritten = new Map<string, number>();

  constructor(
    private readonly onChange: (path: string) => void,
    private readonly now: () => number = Date.now,
  ) {}

  start(root: string): void {
    this.stop();
    this.root = root;
    try {
      this.watcher = watch(root, { recursive: true }, (_event, filename) => {
        this.enqueue(filename);
      });
      // 监听坏了就当没有：静默吞掉错误，不重试、不让进程崩。
      this.watcher.on('error', () => {});
    } catch {
      this.watcher = null;
    }
  }

  /** 本服务刚写过的文件（相对项目根、POSIX 分隔）：窗口期内不再广播；父目录一并压住。 */
  suppress(paths: readonly string[]): void {
    const expiry = this.now() + SELF_WRITE_WINDOW_MS;
    for (const path of paths) {
      this.selfWritten.set(path, expiry);
      let parent = dirname(path);
      while (parent.length > 0 && parent !== '.' && parent !== '/') {
        this.selfWritten.set(parent, expiry);
        const upper = dirname(parent);
        if (upper === parent) {
          break;
        }
        parent = upper;
      }
    }
  }

  stop(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.selfWritten.clear();
    this.watcher?.close();
    this.watcher = null;
    this.root = '';
  }

  private enqueue(filename: string | null): void {
    if (filename === null || filename.length === 0) {
      return;
    }
    const relative = filename.split('\\').join('/');
    if (isIgnored(relative)) {
      return;
    }

    const pending = this.timers.get(relative);
    if (pending !== undefined) {
      clearTimeout(pending);
    }
    const timer = setTimeout(() => {
      this.timers.delete(relative);
      void this.emitIfFresh(relative);
    }, DEBOUNCE_MS);
    timer.unref();
    this.timers.set(relative, timer);
  }

  /**
   * 防抖到期后的三道复检（事件到达时到真正广播之间隔了一个防抖窗口，世界可能变了）：
   * 1. 自己刚写过（登记可能在事件到达之后才发生，见文件头第 2 条）；
   * 2. 目录自身的事件（Windows 报「目录内变化」时的噪声）；
   * 3. 文件已经被删（防抖窗口内被清理的中转文件）——读不到就不广播。
   */
  private async emitIfFresh(relative: string): Promise<void> {
    const expiry = this.selfWritten.get(relative);
    if (expiry !== undefined) {
      if (this.now() < expiry) {
        return;
      }
      this.selfWritten.delete(relative);
    }
    try {
      const info = await stat(join(this.root, ...relative.split('/')));
      if (info.isDirectory()) {
        return;
      }
    } catch {
      return;
    }
    this.onChange(relative);
  }
}

/** 目录本身与目录下的东西都算（`dist` 与 `dist/…` 都不进事件）；`.tmp` 是原子写的中转文件。 */
function isIgnored(relative: string): boolean {
  if (IGNORED_FILES.has(relative) || relative.endsWith('.tmp')) {
    return true;
  }
  return IGNORED_ROOTS.some((root) => relative === root || relative.startsWith(`${root}/`));
}
