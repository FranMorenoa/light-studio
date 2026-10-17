/**
 * git-service 能产出的唯一诊断：`git.lock_conflict`（diagnostics.md §6.8）。
 *
 * 两条触发路径都走这里：
 * 1. 项目 `.lock` 被另一个存活实例持有（那条判定在 `project-io` 的 `resolveWritePermission`）；
 * 2. 仓库里已经存在 `.git/index.lock`——**前置拦下，不重试**（skill-commands.md §7、
 *    testing.md §7.3 `F-GIT-04`）。
 *
 * `index.lock` 的持有者 pid 拿不到（那是 git 自己写的文件，格式不保证），所以 `pid` 写 0、
 * `holder` 写 `'unknown'`。**不要把它编成「存活 pid」**——那样界面会提示「另一个进程正在写」，
 * 而实际上可能只是一次崩溃留下的残留。
 */

import type { Diagnostic } from './types.js';

export function indexLockConflictDiagnostic(lockPath: string): Diagnostic {
  return {
    code: 'git.lock_conflict',
    severity: 'error',
    params: { lockPath, pid: 0, holder: 'unknown' },
    target: { kind: 'repo', id: 'git' },
    evidence: { path: lockPath },
  };
}
