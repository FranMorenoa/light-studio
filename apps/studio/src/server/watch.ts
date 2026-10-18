/**
 * 项目文件的监听（studio-http.md §4 的 `file.changed`：外部编辑器改了项目文件，防抖后发）。
 *
 * 三条自限：
 * 1. **尽力而为**：`fs.watch` 在各平台行为不一致（Windows 支持 recursive，出错就静默
 *    退化为没有监听），监听不可用不能影响服务本身的可用性；
 * 2. **不监听自己的写**：保存/构建刚写过的路径在短窗口内抑制（`suppress`），
 *    避免服务把自己写的文件又广播一遍；
 * 3. **只关心项目输入**：`dist/`、`.git/`、`.studio/`、`node_modules/` 与 `.lock`
 *    不进事件——它们是产物、版本库或本服务自己的状态。
 *
 * 防抖：同一文件在窗口内的连续改动只发一条；路径一律转成 POSIX 相对路径给界面。
 */

import { watch, type FSWatcher } from 'node:fs';

const IGNORED_PREFIXES = ['dist/', '.git/', '.studio/', 'node_modules/'] as const;
const IGNORED_FILES = new Set(['.lock']);
const DEBOUNCE_MS = 300;
/** 自己刚写过的路径，在这段时间内不再广播（毫秒）。 */
const SELF_WRITE_WINDOW_MS = 1_500;

export class ProjectWatcher {
  private watcher: FSWatcher | null = null;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly selfWritten = new Map<string, number>();

  constructor(
    private readonly onChange: (path: string) => void,
    private readonly now: () => number = Date.now,
  ) {}

  start(root: string): void {
    this.stop();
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

  /** 本服务刚写过的文件（相对项目根、POSIX 分隔）：窗口期内不再广播。 */
  suppress(paths: readonly string[]): void {
    const expiry = this.now() + SELF_WRITE_WINDOW_MS;
    for (const path of paths) {
      this.selfWritten.set(path, expiry);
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
  }

  private enqueue(filename: string | null): void {
    if (filename === null || filename.length === 0) {
      return;
    }
    const relative = filename.split('\\').join('/');
    if (
      IGNORED_FILES.has(relative) ||
      IGNORED_PREFIXES.some((prefix) => relative.startsWith(prefix))
    ) {
      return;
    }
    const expiry = this.selfWritten.get(relative);
    if (expiry !== undefined) {
      if (this.now() < expiry) {
        return;
      }
      this.selfWritten.delete(relative);
    }

    const pending = this.timers.get(relative);
    if (pending !== undefined) {
      clearTimeout(pending);
    }
    const timer = setTimeout(() => {
      this.timers.delete(relative);
      this.onChange(relative);
    }, DEBOUNCE_MS);
    timer.unref();
    this.timers.set(relative, timer);
  }
}
