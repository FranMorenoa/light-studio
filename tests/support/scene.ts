/**
 * r107 测试设施 + r108 清理跟踪收口：仓外临时根 + 测试场景收尾。
 *
 * 目标不是把测试做快，而是保证超时/失败时**测试操作不会触及父仓**：
 * - 临时站点/临时仓一律放在系统临时目录下的专用根，建目录时逐级断言没有 `.git` 祖先；
 * - 每个用例登记自己的 roots 和在飞 Promise；afterEach 先等在飞工作退出，再删目录；
 * - 5s 内无法确认退出时保留现场并报告，不抢在退出前删除；
 * - 需要取消时只结束本用例 Hook 写出的 PID，不碰其他进程。
 *
 * 不使用 `GIT_CEILING_DIRECTORIES`：`packages/git-service/src/run.ts` 会清除继承的
 * Git 定位变量，父进程设环境变量不足以隔离。
 */

import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const OUTSIDE_BASE = process.env['PSB_TEST_OUTSIDE_ROOT'] ?? join(tmpdir(), 'psb-tests');

/** 逐级检查 `.git`，发现临时根在某个 Git 仓内就立即失败（而不是静默逃逸）。 */
export function assertNoGitAncestor(dir: string): void {
  let current = dir;
  for (;;) {
    if (existsSync(join(current, '.git'))) {
      throw new Error(
        `[r108] 临时根存在 Git 祖先：${join(current, '.git')}（root=${dir}）。` +
          '测试临时仓必须放在无 Git 祖先的仓外专用目录。',
      );
    }
    const parent = dirname(current);
    if (parent === current) return;
    current = parent;
  }
}

/** 在系统临时目录的 `psb-tests/` 下建一个唯一目录，并确认它没有 Git 祖先。 */
export async function makeOutsideRepoDir(prefix: string): Promise<string> {
  await mkdir(OUTSIDE_BASE, { recursive: true });
  const dir = await mkdtemp(join(OUTSIDE_BASE, `${prefix}-`));
  assertNoGitAncestor(dir);
  return dir;
}

/** Windows 上句柄释放有延迟，删目录要带重试；删不掉由调用方保留并报告。 */
export async function removeOutsideRepoDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
}

export interface SceneDisposeResult {
  readonly drained: boolean;
  readonly removed: readonly string[];
  readonly retained: readonly string[];
}

/**
 * 一个用例自己的现场。
 *
 * `track()` 返回原 Promise，不改变调用方看到的成功/失败；`dispose()` 只在本用例的
 * 在飞 Promise 退出后删 roots。若超时仍未退出，保留 roots 并打印可检索的 `[r107]` 日志。
 */
export class TestScene {
  private readonly roots = new Set<string>();
  private readonly active = new Set<Promise<unknown>>();

  addRoot(root: string): void {
    this.roots.add(root);
  }

  track<T>(promise: Promise<T>): Promise<T> {
    const tracked = promise as Promise<unknown>;
    this.active.add(tracked);
    const settle = (): void => {
      this.active.delete(tracked);
    };
    void tracked.then(settle, settle);
    return promise;
  }

  get activeCount(): number {
    return this.active.size;
  }

  async drain(timeoutMs = 5_000): Promise<boolean> {
    if (this.active.size === 0) return true;
    const deadline = Date.now() + timeoutMs;
    while (this.active.size > 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return this.active.size === 0;
  }

  async dispose(label: string, timeoutMs = 5_000): Promise<SceneDisposeResult> {
    const drained = await this.drain(timeoutMs);
    if (!drained) {
      const retained = [...this.roots];
      console.error(
        `[r108] ${label}: 保留现场（active=${String(this.active.size)}，` +
          `roots=${String(retained.length)}）；在飞测试工作未退出，不删除目录。`,
      );
      return { drained: false, removed: [], retained };
    }

    const removed: string[] = [];
    const retained: string[] = [];
    for (const root of this.roots) {
      try {
        await removeOutsideRepoDir(root);
        removed.push(root);
      } catch (error) {
        retained.push(root);
        console.error(`[r108] ${label}: 清理失败，保留现场 ${root}；${String(error)}`);
      }
    }
    this.roots.clear();
    return { drained: true, removed, retained };
  }
}

/** 读取 Hook 写出的 PID 文件；只接受正整数，去重。 */
export function readPidFile(path: string): number[] {
  if (!existsSync(path)) return [];
  const pids = new Set<number>();
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const value = Number.parseInt(line.trim(), 10);
    if (Number.isInteger(value) && value > 0) pids.add(value);
  }
  return [...pids];
}

const HOOK_COMMAND = /(?:reference-transaction|pre-commit|post-commit|prepared|committed)/i;

function isHookProcessName(name: string): boolean {
  const normalized = name.toLowerCase();
  return ['sh.exe', 'bash.exe', 'dash', 'sh', 'git.exe', 'sleep.exe', 'sleep'].includes(normalized);
}

export interface HookProcessInfo {
  readonly pid: number;
  readonly name: string;
  readonly commandLine: string;
}

export interface HookProcessProbe {
  /** 进程探测通道是否可用；不可用时调用方必须保留现场，不能按裸 PID 结束进程。 */
  readonly available: boolean;
  readonly processes: readonly HookProcessInfo[];
}

/**
 * 查询 PID 文件记录的进程名与命令行。
 *
 * r108：探测结果必须带“通道是否可用”。`pwsh` 缺失、CIM 查询失败、输出不可解析时，
 * `available=false`——此时宁可保留现场，也不退化成按 PID 直接结束（PID 可能已被复用）。
 */
export async function probeHookProcesses(pids: readonly number[]): Promise<HookProcessProbe> {
  if (pids.length === 0) return { available: true, processes: [] };
  if (process.platform !== 'win32') {
    const processes: HookProcessInfo[] = [];
    for (const pid of pids) {
      try {
        const commandLine = readFileSync(`/proc/${String(pid)}/cmdline`, 'utf8').replaceAll(
          '\0',
          ' ',
        );
        processes.push({ pid, name: 'unknown', commandLine });
      } catch {
        // 进程已退出，不在结果里。
      }
    }
    return { available: true, processes };
  }

  const ids = pids.join(',');
  const script = [
    `$ids = @(${ids})`,
    'Get-CimInstance Win32_Process | Where-Object { $ids -contains $_.ProcessId } |',
    '  ForEach-Object { "$($_.ProcessId)|$($_.Name)|$($_.CommandLine)" }',
  ].join('\n');
  const output = await new Promise<{ stdout: string; ok: boolean }>((resolve) => {
    execFile(
      'pwsh',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true },
      (error, stdout) => resolve({ stdout: String(stdout), ok: error === null }),
    );
  });
  if (!output.ok) return { available: false, processes: [] };
  if (output.stdout.trim() === '') return { available: true, processes: [] };

  const processes: HookProcessInfo[] = [];
  for (const line of output.stdout.split(/\r?\n/)) {
    if (!line.includes('|')) continue;
    const [pidText, name = '', commandLine = ''] = line.split('|');
    const pid = Number.parseInt(pidText ?? '', 10);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    processes.push({ pid, name, commandLine });
  }
  return { available: true, processes };
}

/**
 * 只保留“确实是 Hook 进程”的 PID（进程名 + 命令行双重校验）。
 *
 * PID 文件只证明某 PID 曾经属于本用例的 Hook；Windows 会复用 PID，直接 taskkill
 * 可能误杀无关进程（实测出现过 Hook PID 后来变成 svchost）。探测通道不可用时
 * 返回空集合，调用方据此保留现场。
 */
export async function filterOwnedHookPids(pids: readonly number[]): Promise<number[]> {
  const probe = await probeHookProcesses(pids);
  if (!probe.available) return [];
  return probe.processes
    .filter((entry) => isHookProcessName(entry.name) && HOOK_COMMAND.test(entry.commandLine))
    .map((entry) => entry.pid);
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** 只结束本用例 Hook 写出的 PID 及其子进程；失败不抛，由调用方保留现场。 */
export async function killPidTree(pid: number): Promise<void> {
  if (!pidAlive(pid)) return;
  if (process.platform === 'win32') {
    await new Promise<void>((resolve) => {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () =>
        resolve(),
      );
    });
    return;
  }
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // 已退出或权限变化；调用方会用 waitForPidsGone 再确认。
  }
}

/** 等待 PID 退出；返回是否全部退出。 */
export async function waitForPidsGone(
  pids: readonly number[],
  timeoutMs = 5_000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const alive = pids.filter((pid) => pidAlive(pid));
    if (alive.length === 0) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
