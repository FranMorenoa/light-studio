/**
 * git 子进程的唯一入口。
 *
 * 硬约束（本次任务的原文要求 + skill-commands.md §7）：
 * - **一律数组参数**，`shell: false`，绝不把用户内容拼进 shell 字符串；
 * - 显式 `cwd`（项目根），不靠进程级 `cd`；
 * - `reject: false`：退出码与 stderr 由上层判断，才能把失败映射成诊断或 `GitServiceError`；
 * - 只加 `core.quotepath=false` 这一条项目级配置（project-layout.md §9 唯一允许的例外），
 *   不读写全局 git 配置。
 */

import { execa } from 'execa';
import { join } from 'node:path';

import { GitServiceError } from './errors.js';
import type { GitInfo, Result } from './types.js';

export interface GitRunResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
}

export interface RunGitOptions {
  /** 额外的 `-c key=value`（测试与临时用途）；不要用来改全局配置。 */
  define?: readonly (readonly [string, string])[];
  /** 追加/覆盖的环境变量（默认继承 `process.env`）。 */
  env?: NodeJS.ProcessEnv;
  /** 写进子进程 stdin 的内容（`commit -F -` 用它传多行提交信息）。 */
  input?: string;
}

/** 仓库索引锁的路径（`<root>/.git/index.lock`）。 */
export function gitIndexLockPath(root: string): string {
  return join(root, '.git', 'index.lock');
}

/**
 * 跑一条 git 子命令，返回原始 stdout / stderr / 退出码。
 *
 * 不抛「退出码非 0」的异常：那是调用方的判断（有些非 0 是正常分支，比如 `log` 在空仓）。
 * 只有「git 根本起不来」才抛 `GitServiceError`。
 */
export async function runGit(
  root: string,
  args: readonly string[],
  options: RunGitOptions = {},
): Promise<GitRunResult> {
  const argv: string[] = [];
  // 必须放在子命令之前：`-c` 是 git 的全局选项。
  argv.push('-c', 'core.quotepath=false');
  for (const [key, value] of options.define ?? []) argv.push('-c', `${key}=${value}`);
  argv.push(...args);

  try {
    const result = await execa('git', argv, {
      cwd: root,
      // 数组参数 + 关掉 shell：路径里的空格、引号、`&` 都不会被解释。
      shell: false,
      reject: false,
      // 不让 git 卡在凭据/交互提示上（技能在无人值守的 CLI 里跑）。
      env: { GIT_TERMINAL_PROMPT: '0', ...options.env },
      windowsHide: true,
      stripFinalNewline: false,
      ...(options.input === undefined ? {} : { input: options.input }),
    });

    return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode ?? 0 };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new GitServiceError('git-not-found', 'PATH 上找不到 git 可执行文件', {
        command: args,
        cause: error,
      });
    }
    throw new GitServiceError('git-failed', `git 子进程启动失败: ${String(error)}`, {
      command: args,
      cause: error,
    });
  }
}

/** 把「非 0 退出码」翻译成 `GitServiceError`，并按 stderr 区分「不是仓库」与其它失败。 */
export function throwForFailure(args: readonly string[], result: GitRunResult): GitServiceError {
  const reason = /not a git repository/i.test(result.stderr) ? 'not-a-repository' : 'git-failed';
  return new GitServiceError(reason, `git ${args.join(' ')} 失败（退出码 ${result.exitCode}）`, {
    exitCode: result.exitCode,
    stderr: result.stderr,
    command: args,
  });
}

/**
 * 探测 git 是否可用（packages.md §5.4 `probeGit`）。
 *
 * 返回类型是 `Result`，但当前实现**只会返回 `ok: true`**：diagnostics.md 的 46 条 code
 * 里没有「git 不可用」这一条，失败只能走 `GitServiceError`（见 errors.ts 顶部的说明）。
 *
 * `path` 取 `git --exec-path` 的值——那是 git 自己的执行目录，用于诊断「是哪一份 git 在跑」；
 * 不返回 exe 路径，是因为 `execa` 不暴露解析结果，用 `where` 会引入 shell 依赖。
 */
export async function probeGit(env?: NodeJS.ProcessEnv): Promise<Result<GitInfo>> {
  let version: GitRunResult;
  try {
    const result = await execa('git', ['--version'], {
      shell: false,
      reject: false,
      env: { GIT_TERMINAL_PROMPT: '0', ...env },
      windowsHide: true,
      stripFinalNewline: true,
    });
    version = { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode ?? 0 };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new GitServiceError('git-not-found', 'PATH 上找不到 git 可执行文件', {
        command: ['--version'],
        cause: error,
      });
    }
    throw new GitServiceError('git-failed', `git 子进程启动失败: ${String(error)}`, {
      command: ['--version'],
      cause: error,
    });
  }

  const matched = /^git version (\S+)/.exec(version.stdout.trim());
  if (version.exitCode !== 0 || matched === null) {
    throw throwForFailure(['--version'], version);
  }

  const execPath = await execa('git', ['--exec-path'], {
    shell: false,
    reject: false,
    env: { GIT_TERMINAL_PROMPT: '0', ...env },
    windowsHide: true,
    stripFinalNewline: true,
  });
  const execPathValue = execPath.exitCode === 0 ? execPath.stdout.trim() : '';

  return {
    ok: true,
    value: { version: matched[1] ?? '', path: execPathValue },
  };
}
