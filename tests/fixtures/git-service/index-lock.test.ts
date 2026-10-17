/**
 * `F-GIT-04`：仓库里已经存在 `.git/index.lock` 时**必须前置拦下**，返回 `git.lock_conflict`。
 *
 * 这条测试要同时证明三件事：
 * 1. 拦得下来（不靠重试——重试只是把竞态往后推）；
 * 2. 没有产生提交（拦在写之前）；
 * 3. **不删别人的锁**（陈旧锁只展示持有者与时间，不自动清理，红线 7）。
 */

import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';

import { afterEach, describe, expect, it } from 'vitest';

import {
  formatCommitMessage,
  gitCommit,
  gitIndexLockPath,
  gitLog,
  gitStatus,
} from '../../../packages/git-service/src/index.js';
import { initTestRepo, removeTempDir, writeRepoFile } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  while (created.length > 0) {
    const dir = created.pop();
    if (dir !== undefined) await removeTempDir(dir);
  }
});

describe('gitCommit 的 index.lock 前置拦截', () => {
  it('存在 .git/index.lock 时返回 git.lock_conflict，且不产生提交', async () => {
    const root = await initTestRepo(created);
    await writeRepoFile(root, 'content/a.md', 'hello');

    // 手工伪造一把 git 自己会写的锁（内容无关紧要，存在即可）。
    const lockPath = gitIndexLockPath(root);
    await writeFile(lockPath, `${String(process.pid)}\n`, 'utf8');

    const committed = await gitCommit(root, {
      message: formatCommitMessage({ command: 'init', summary: '初始化项目' }),
      paths: ['content/a.md'],
    });

    expect(committed.ok).toBe(false);
    if (committed.ok) throw new Error('预期被锁拦下');

    expect(committed.diagnostics).toHaveLength(1);
    expect(committed.diagnostics[0]).toMatchObject({
      code: 'git.lock_conflict',
      severity: 'error',
      params: { lockPath, pid: 0, holder: 'unknown' },
      target: { kind: 'repo', id: 'git' },
    });

    // 没提交。
    const log = await gitLog(root);
    expect(log.ok && log.value).toEqual([]);

    // 文件也没被暂存（拦在 add 之前）。
    const status = await gitStatus(root);
    expect(status.ok && status.value.untracked).toEqual(['content/a.md']);

    // 别人的锁不动。
    expect(existsSync(lockPath)).toBe(true);
  });

  it('锁被清掉后同一个仓可以正常提交（拦截不是永久失败）', async () => {
    const root = await initTestRepo(created);
    await writeRepoFile(root, 'content/a.md', 'hello');

    const lockPath = gitIndexLockPath(root);
    await writeFile(lockPath, '', 'utf8');
    const blocked = await gitCommit(root, {
      message: formatCommitMessage({ command: 'init', summary: '初始化项目' }),
      paths: ['content/a.md'],
    });
    expect(blocked.ok).toBe(false);

    const { rm } = await import('node:fs/promises');
    await rm(lockPath);

    const committed = await gitCommit(root, {
      message: formatCommitMessage({ command: 'init', summary: '初始化项目' }),
      paths: ['content/a.md'],
    });
    expect(committed.ok).toBe(true);

    const log = await gitLog(root);
    expect(log.ok && log.value).toHaveLength(1);
  });
});
