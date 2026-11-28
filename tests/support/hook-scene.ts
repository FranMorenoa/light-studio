/**
 * r110：首提交测试的 Hook 场景收尾。
 *
 * 目标：把「启动 → 等 ready → 放行 → 确认首提交收口 / Hook PID 退出 → 删临时仓」
 * 变成一条可验证的顺序。`TestScene` 只跟踪 Promise，无法证明 Hook 子进程已退出；
 * 而 `gitCreateInitialCommit` 在 `unconfirmed` 分档下可能在 Hook 仍等待 `release`
 * 时就返回。因此删目录前必须同时确认：
 *
 * 1. 本用例登记的在飞 Promise 已收口；
 * 2. PID 文件里记录的 Hook 进程已退出（允许一个短的静止窗口收迟到 PID）。
 *
 * 探测通道不可用、PID 归属不明、结束进程后仍无法确认退出时，一律保留现场并返回
 * 非 `ok` 原因；调用方据此打日志，绝不按裸 PID 强杀。
 */

import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  filterOwnedHookPids,
  killPidTree,
  probeHookProcesses,
  readPidFile,
  waitForPidsGone,
  type HookProcessProbe,
} from './scene.js';

export interface HookSceneDeps {
  readonly readPids: (path: string) => number[];
  readonly probe: (pids: readonly number[]) => Promise<HookProcessProbe>;
  readonly filterOwned: (pids: readonly number[]) => Promise<number[]>;
  readonly kill: (pid: number) => Promise<void>;
  readonly waitGone: (pids: readonly number[], timeoutMs?: number) => Promise<boolean>;
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}

const DEFAULT_DEPS: HookSceneDeps = {
  readPids: readPidFile,
  probe: probeHookProcesses,
  filterOwned: filterOwnedHookPids,
  kill: killPidTree,
  waitGone: waitForPidsGone,
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** 写 `release` 让 Hook 退出；失败由调用方按「放行写入失败」处理。 */
export function writeRelease(syncDir: string): boolean {
  try {
    writeFileSync(join(syncDir, 'release'), 'release');
    return true;
  } catch {
    return false;
  }
}

export type HookSceneReason =
  'ok' | 'active-work' | 'probe-unavailable' | 'hook-alive' | 'remove-failed';

export interface DisposeHookSceneResult {
  readonly reason: HookSceneReason;
  readonly drained: boolean;
  readonly hooksGone: boolean;
  readonly pids: readonly number[];
  readonly probe: HookProcessProbe;
  readonly owned: readonly number[];
  readonly killed: readonly number[];
  readonly removed: readonly string[];
  readonly retained: readonly string[];
}

export interface DisposeHookSceneInput {
  /** 只需要 `drain`；测试里可以直接传 `TestScene`。 */
  readonly scene: { drain(timeoutMs?: number): Promise<boolean> };
  readonly label: string;
  /** 本用例所有临时根的 `hook-pids.txt`（Hook 首行写入）。 */
  readonly pidFiles: readonly string[];
  /** 本用例的临时根目录。 */
  readonly dirs: readonly string[];
  /** 默认 `rmSync` 带重试；删除失败会进入 `retained`。 */
  readonly removeDir?: (dir: string) => void;
  /** 等 Promise 收口的预算，不是测试超时。 */
  readonly drainMs?: number;
  /** 观察 PID 文件的总窗口：覆盖“Hook 比首提交 Promise 更晚写 PID”。 */
  readonly pidWindowMs?: number;
  /** 窗口内连续多久没有新 PID 就认为集合稳定。 */
  readonly quietMs?: number;
  /** 放行后给 Hook 自然退出的预算；超时才探测并结束确认归属的 PID。 */
  readonly hookExitMs?: number;
  /** 结束进程后等待 PID 退出的预算。 */
  readonly killWaitMs?: number;
  readonly deps?: Partial<HookSceneDeps>;
}

function defaultRemoveDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
}

function result(
  reason: HookSceneReason,
  state: {
    readonly drained: boolean;
    readonly hooksGone: boolean;
    readonly pids: ReadonlySet<number>;
    readonly probe: HookProcessProbe;
    readonly owned: readonly number[];
    readonly killed: readonly number[];
    readonly removed: readonly string[];
    readonly retained: readonly string[];
  },
): DisposeHookSceneResult {
  return {
    reason,
    drained: state.drained,
    hooksGone: state.hooksGone,
    pids: [...state.pids],
    probe: state.probe,
    owned: state.owned,
    killed: state.killed,
    removed: state.removed,
    retained: state.retained,
  };
}

/**
 * 收尾一个 Hook 场景：确认 Promise 与 Hook PID 都退出后才删目录。
 *
 * 顺序：
 * 1. `drain` 等在飞 Promise；
 * 2. 在 `pidWindowMs` 内反复读 PID 文件，直到 `quietMs` 没有新 PID（迟到 PID）；
 * 3. 给 Hook 一个自然退出预算；
 * 4. 仍存活 → 探测归属；探测不可用 → 保留；确认归属 → 结束并等退出；
 * 5. 仍未收口 → 保留；已收口但 Promise 未收口 → 保留；
 * 6. 全部确认 → 删目录；删除失败 → 保留。
 */
export async function disposeHookScene(
  input: DisposeHookSceneInput,
): Promise<DisposeHookSceneResult> {
  const deps: HookSceneDeps = { ...DEFAULT_DEPS, ...input.deps };
  const pids = new Set<number>();
  const collect = (): void => {
    for (const path of input.pidFiles) {
      for (const pid of deps.readPids(path)) pids.add(pid);
    }
  };
  collect();

  let drained = await input.scene.drain(input.drainMs ?? 5_000);

  // 1) 迟到 PID：首提交 Promise 可能已经返回，Hook 才把 $$ 写进 PID 文件。
  const quietMs = input.quietMs ?? 500;
  const watchDeadline = deps.now() + (input.pidWindowMs ?? 1_500);
  let quietSince = deps.now();
  let lastSize = pids.size;
  while (deps.now() < watchDeadline) {
    await deps.sleep(25);
    collect();
    if (pids.size !== lastSize) {
      lastSize = pids.size;
      quietSince = deps.now();
    }
    if (deps.now() - quietSince >= quietMs) break;
  }

  // 2) 已放行的 Hook 通常会在毫秒级退出；先给它一个自然退出的窗口。
  let hooksGone = pids.size === 0;
  if (!hooksGone) {
    hooksGone = await deps.waitGone([...pids], input.hookExitMs ?? 2_000);
    collect();
    if (pids.size !== lastSize) hooksGone = false;
  }

  let probe: HookProcessProbe = { available: true, processes: [] };
  let owned: readonly number[] = [];
  const killed: number[] = [];

  // 3) 仍存活：只结束「PID 文件 + 进程名 + 命令行」三重确认的本例 Hook。
  if (!hooksGone) {
    probe = await deps.probe([...pids]);
    if (!probe.available) {
      return result('probe-unavailable', {
        drained,
        hooksGone: false,
        pids,
        probe,
        owned,
        killed,
        removed: [],
        retained: input.dirs,
      });
    }
    // `process.kill(pid, 0)` 在 Windows 上会被 PID 复用/伪 PID 误导；探测通道可用且
    // 查不到任何匹配进程时，以探测结果为准（PID 文件里的值已不指向活进程）。
    if (probe.processes.length === 0) {
      hooksGone = true;
    } else {
      owned = await deps.filterOwned([...pids]);
      for (const pid of owned) {
        await deps.kill(pid);
        killed.push(pid);
      }
    }
    if (killed.length > 0) {
      await deps.waitGone([...pids], input.killWaitMs ?? 3_000);
      collect();
      // 结束的是 Hook 子进程；首提交 Promise 可能还有收尾动作。重新 drain 一次，
      // 以这一次的结果为准（第二次可能因新工作重新变为未收口）。
      drained = await input.scene.drain(input.drainMs ?? 5_000);
      probe = await deps.probe([...pids]);
      hooksGone = probe.available && probe.processes.length === 0;
    }
  }

  if (!hooksGone) {
    return result(probe.available ? 'hook-alive' : 'probe-unavailable', {
      drained,
      hooksGone,
      pids,
      probe,
      owned,
      killed,
      removed: [],
      retained: input.dirs,
    });
  }

  // Hook 都退出了，但 Promise 还没收口：不能删目录，等一次有界 drain。
  if (!drained) drained = await input.scene.drain(input.drainMs ?? 5_000);
  if (!drained) {
    return result('active-work', {
      drained,
      hooksGone,
      pids,
      probe,
      owned,
      killed,
      removed: [],
      retained: input.dirs,
    });
  }

  // 4) 只有到这里才允许删目录。
  const removed: string[] = [];
  const retained: string[] = [];
  const remove = input.removeDir ?? defaultRemoveDir;
  for (const dir of input.dirs) {
    try {
      remove(dir);
      removed.push(dir);
    } catch {
      retained.push(dir);
    }
  }
  return result(retained.length > 0 ? 'remove-failed' : 'ok', {
    drained,
    hooksGone,
    pids,
    probe,
    owned,
    killed,
    removed,
    retained,
  });
}
