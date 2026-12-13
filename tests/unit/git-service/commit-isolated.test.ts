/**
 * 隔离 index 专属提交的真实 Git 验证（ADR-0079 / D-229；第五轮返修补条件写入用例）。
 *
 * 局部注入范围（诚实清单）：全部用例都在真实临时 Git 仓上实跑 `git` 子进程；仅
 * 「HEAD 外移」一例（head-moved）按 G08 先例在 run.js 包装层对 update-ref 这一条
 * 命令做一次性注入（默认透传真实实现），其余读写、提交对象、自验证全部真实。
 * 「刷新失败」用例持续注入：在条件写入开始定位 index 路径时（`rev-parse --git-path
 * index`）把真实 `.git/index.lock` 写出来——锁从此真实存在，产品的持锁获取与
 * 有界重试全部撞同一把锁（不是一次失败后第二次侥幸成功），且产品从未持有它、
 * 不删它。
 * 「锁窗口内持锁方暂存」用例（第五轮）：同一定位点写入锁后，由异步「持锁方」在
 * 产品的锁等待窗口内真实完成「改文件 → git add 暂存 → 工作目录恢复原字节」，复现
 * 「第一次遇锁 → 持锁方完成新暂存 → 产品下一次尝试」的真实时序；持锁方动作全部
 * 走真实 git.exe。
 * 「验证命令失败」用例只拦第一次 diff，注入非零退出。
 * 「无身份」用例通过把全局/系统 Git 配置指向空文件实现，不改任何真实全局配置。
 */

import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';

import type * as fsModule from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as runModule from '../../../packages/git-service/src/run.js';
import {
  GitIsolatedCommitError,
  gitAlignIndexToCommit,
  gitCommitPathsIsolated,
  gitFindRecordedCommit,
  gitPreflightIsolatedCommit,
  runGit,
} from '../../../packages/git-service/src/index.js';
import { makeOutsideRepoDir, TestScene } from '../../support/scene.js';

// —— head-moved 受控注入：只拦 update-ref，一次（在真实调用前拦截，不真改 HEAD） ——
const headMovedInjection = vi.hoisted(() => ({ active: false, armed: true }));
// —— 真实 index 刷新失败注入：条件写入定位 index 路径时真实落盘他人锁 ——
const refreshInjection = vi.hoisted(() => ({ active: false }));
// —— 锁窗口内持锁方动作注入：pin = 'index-path'（收尾：条件写入的 index 路径探测时同步暂存）
// 或 'hash-object'（对齐：锁外最后一道检查时同步暂存）；stage=false 为占用对照。 ——
const holderInjection = vi.hoisted(() => ({
  active: false,
  armed: true,
  file: '',
  userBytes: '',
  stage: true,
  pin: 'index-path',
}));
// —— 验证命令失败注入：只拦第一次 diff，返回非零退出 ——
const verifyInjection = vi.hoisted(() => ({ active: false, armed: true }));
// —— 锁所有权注入（D-239 修补红绿用例）：renameSync 真实执行成功之后，由「下一位
// 写入者」以独占方式新建同名 index.lock 并用真实 git 写入自己的条目；注入状态记录
// 新锁的字节指纹，供用例断言「新锁存在且字节不变」。 ——
const lockOwnershipInjection = vi.hoisted(() => ({
  active: false,
  armed: true,
  root: '',
  cacheinfo: '',
  nextLockSha: '',
}));
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof fsModule>();
  const { spawnSync } = await import('node:child_process');
  const { createHash } = await import('node:crypto');
  return {
    ...actual,
    renameSync: (source: string, destination: string) => {
      actual.renameSync(source, destination);
      if (lockOwnershipInjection.active && lockOwnershipInjection.armed) {
        lockOwnershipInjection.armed = false;
        // 下一位写入者：此刻旧锁路径已空出，以独占方式新建同名 index.lock（wx），
        // 以当前真实 index 字节为影子起点，用真实 git 写入自己的条目（真实有效索引）。
        const nextFd = actual.openSync(source, 'wx');
        actual.closeSync(nextFd);
        actual.writeFileSync(source, actual.readFileSync(destination));
        const spawned = spawnSync(
          'git',
          [
            '-c',
            'core.quotepath=false',
            'update-index',
            '--add',
            '--cacheinfo',
            lockOwnershipInjection.cacheinfo,
          ],
          {
            cwd: lockOwnershipInjection.root,
            stdio: 'ignore',
            env: { ...process.env, GIT_INDEX_FILE: source },
          },
        );
        if ((spawned.status ?? 1) !== 0) {
          throw new Error('下一位写入者 update-index 失败（锁所有权注入）');
        }
        lockOwnershipInjection.nextLockSha = createHash('sha256')
          .update(actual.readFileSync(source))
          .digest('hex');
      }
    },
  };
});
vi.mock('../../../packages/git-service/src/run.js', async (importOriginal) => {
  const actual = await importOriginal<typeof runModule>();
  const guardedRunGit = async (...args: Parameters<typeof actual.runGit>) => {
    if (headMovedInjection.active && headMovedInjection.armed && args[1][0] === 'update-ref') {
      headMovedInjection.armed = false;
      // 注入「update-ref 前被外部移动」的失败形态（非零退出 + CAS 语义 stderr）。
      return { stdout: '', stderr: 'injected: HEAD moved externally', exitCode: 1 };
    }
    const isIndexPathProbe =
      args[1][0] === 'rev-parse' &&
      args[1].includes('--git-path') &&
      args[1][args[1].length - 1] === 'index';
    if (refreshInjection.active && isIndexPathProbe) {
      // 注入「真实 index 被他人锁住」的失败形态（HEAD 已经移动之后才发生）：
      // 锁文件真实落盘并保留，产品的持锁获取与有界重试每次都撞同一把锁，
      // 不会第二次侥幸成功；产品从未持有这把锁，也不删它。
      await writeFile(join(args[0], '.git', 'index.lock'), 'external index lock', 'utf8');
    }
    if (
      holderInjection.active &&
      holderInjection.armed &&
      !holderInjection.stage &&
      isIndexPathProbe
    ) {
      // 对照：持锁方占用一段时间后原样交还，不动任何条目。
      holderInjection.armed = false;
      const lockFile = join(args[0], '.git', 'index.lock');
      await writeFile(lockFile, 'external index lock', 'utf8');
      // r108：这是本用例自己启动的浮动异步动作，必须登记，超时时 afterEach 要等它退出。
      void scene.track(
        (async () => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          await rm(lockFile, { force: true });
        })(),
      );
    }
    if (
      holderInjection.active &&
      holderInjection.armed &&
      holderInjection.stage &&
      ((holderInjection.pin === 'index-path' && isIndexPathProbe) ||
        (holderInjection.pin === 'hash-object' && args[1][0] === 'hash-object'))
    ) {
      // 持锁方（真实 git，同步完成后才放行产品调用）：以「完成暂存的他人」身份把
      // 工作目录里的用户版本暂存进真实 index——复制 index 字节到锁文件，在锁文件上
      // 用 git 自己的 update-index 暂存，再原子改名安装并随之释放锁。产品的下一次
      // 持锁获取（写入前验证）面对的必然是「预期旧值已被换成用户暂存版本」的真实
      // index；工作目录恢复原字节（改动只留在暂存区）。
      holderInjection.armed = false;
      const root = args[0];
      const lockFile = join(root, '.git', 'index.lock');
      const indexFile = join(root, '.git', 'index');
      const original = await readFile(holderInjection.file);
      await writeFile(holderInjection.file, holderInjection.userBytes, 'utf8');
      const shadow = await readFile(indexFile);
      await writeFile(lockFile, shadow);
      const relPath = relative(root, holderInjection.file).split(sep).join('/');
      const staged = await actual.runGit(root, ['update-index', '--add', '--', relPath], {
        env: { GIT_INDEX_FILE: lockFile },
      });
      if (staged.exitCode !== 0) {
        throw new Error(`holder update-index failed: ${staged.stderr}`);
      }
      await rename(lockFile, indexFile);
      await writeFile(holderInjection.file, original);
    }
    if (verifyInjection.active && verifyInjection.armed && args[1][0] === 'diff') {
      verifyInjection.armed = false;
      return { stdout: '', stderr: 'injected: diff failed', exitCode: 128 };
    }
    return actual.runGit(...args);
  };
  return { ...actual, runGit: guardedRunGit };
});

/**
 * r107：临时仓已移到仓外专用目录（无 Git 祖先），不再依赖父进程环境变量。
 * CEILING 保留为普通目录用例的防御层，指向旧 `tests/.tmp` 也不影响仓外根。
 */
const CEILING = () => ({
  GIT_CEILING_DIRECTORIES: join(process.cwd(), 'tests', '.tmp').split('\\').join('/'),
});

/**
 * r108：本用例自己的场景。每个临时仓登记为 root；每条 Git/Hook/Promise 工作都经
 * `track()` 登记。`afterEach` 先等在飞工作退出，再删目录；5s 内无法确认退出时
 * `scene.dispose()` 保留现场并打 `[r108]` 日志，不抢在退出前删除。
 */
let scene = new TestScene();

beforeEach(() => {
  scene = new TestScene();
});

// 原始实现的别名：包装函数只做 `scene.track()`，不改调用顺序、断言或超时。
const rawCommitPathsIsolated = gitCommitPathsIsolated;
const rawPreflightIsolated = gitPreflightIsolatedCommit;
const rawAlignIsolated = gitAlignIndexToCommit;
const rawFindRecorded = gitFindRecordedCommit;
const rawRunGit = runGit;

function git(...args: Parameters<typeof runGit>): ReturnType<typeof runGit> {
  return scene.track(rawRunGit(...args));
}
function commitIsolated(
  ...args: Parameters<typeof gitCommitPathsIsolated>
): ReturnType<typeof gitCommitPathsIsolated> {
  return scene.track(rawCommitPathsIsolated(...args));
}
function preflightIsolated(
  ...args: Parameters<typeof gitPreflightIsolatedCommit>
): ReturnType<typeof gitPreflightIsolatedCommit> {
  return scene.track(rawPreflightIsolated(...args));
}
function alignIsolated(
  ...args: Parameters<typeof gitAlignIndexToCommit>
): ReturnType<typeof gitAlignIndexToCommit> {
  return scene.track(rawAlignIsolated(...args));
}
function findRecorded(
  ...args: Parameters<typeof gitFindRecordedCommit>
): ReturnType<typeof gitFindRecordedCommit> {
  return scene.track(rawFindRecorded(...args));
}

afterEach(async () => {
  headMovedInjection.active = false;
  headMovedInjection.armed = true;
  refreshInjection.active = false;
  lockOwnershipInjection.active = false;
  lockOwnershipInjection.armed = true;
  lockOwnershipInjection.root = '';
  lockOwnershipInjection.cacheinfo = '';
  lockOwnershipInjection.nextLockSha = '';
  holderInjection.active = false;
  holderInjection.armed = true;
  holderInjection.file = '';
  holderInjection.userBytes = '';
  holderInjection.stage = true;
  holderInjection.pin = 'index-path';
  verifyInjection.active = false;
  verifyInjection.armed = true;
  // 先等在飞工作退出；未退出/删不掉时 scene.dispose 保留现场并打 [r108] 日志。
  await scene.dispose('commit-isolated', 5_000);
});

async function makeRepo(bucket: string, options: { withIdentity?: boolean } = {}) {
  const root = await makeOutsideRepoDir(`git-service-${bucket}`);
  scene.addRoot(root);
  const init = await git(root, ['init', '--quiet']);
  expect(init.exitCode).toBe(0);
  if (options.withIdentity !== false) {
    expect((await git(root, ['config', 'user.name', '测试者'])).exitCode).toBe(0);
    expect((await git(root, ['config', 'user.email', 'test@example.com'])).exitCode).toBe(0);
  }
  return root;
}

async function writeAndCommitAll(root: string, files: Record<string, string>, message: string) {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), text, 'utf8');
  }
  expect((await git(root, ['add', '--all'])).exitCode).toBe(0);
  expect((await git(root, ['commit', '--quiet', '--message', message])).exitCode).toBe(0);
  const head = await git(root, ['rev-parse', 'HEAD']);
  expect(head.exitCode).toBe(0);
  return head.stdout.trim();
}

const MESSAGE = ['psb migrate: 迁移示例项目到 v2', '', '- pages: 1', '- project: abc123'].join(
  '\n',
);

describe('isolated dedicated commit (ADR-0079)', () => {
  it('creates a real commit with exact parent/paths/blob content and keeps an unrelated staged entry', async () => {
    const root = await makeRepo('git-service-isolated');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');

    // 用户自己的无关暂存（隔离提交绝不能夹带或清掉它）。
    await writeFile(join(root, 'notes.txt'), 'user staged note', 'utf8');
    expect((await git(root, ['add', '--', 'notes.txt'])).exitCode).toBe(0);

    // 迁移要提交的目标文件。
    await writeFile(join(root, 'project.json'), '{"schemaVersion":2}\n', 'utf8');
    await mkdir(join(root, 'migrations', 'm-1', 'preimage'), { recursive: true });
    await writeFile(join(root, 'migrations', 'm-1', 'manifest.json'), '{}\n', 'utf8');
    await writeFile(join(root, 'migrations', 'm-1', 'preimage', 'project.json'), '{}\n', 'utf8');

    const parentHead = await git(root, ['rev-parse', 'HEAD']);
    // 提交前用户的暂存集合（无关条目）——提交后必须原样保持。
    const stagedBefore = await git(root, ['diff', '--cached', '--name-only']);
    expect(stagedBefore.stdout.trim()).toBe('notes.txt');

    const result = await commitIsolated(root, {
      message: MESSAGE,
      paths: [
        'project.json',
        'migrations/m-1/manifest.json',
        'migrations/m-1/preimage/project.json',
      ],
      indexFile: join(root, '.txn', 'm-1', 'git-index'),
    });

    // 真实提交对象：HEAD 已移动、父提交正确、信息逐字节一致。
    const head = await git(root, ['rev-parse', 'HEAD']);
    expect(head.stdout.trim()).toBe(result.commitId);
    expect(result.parentHead).toBe(parentHead.stdout.trim());
    const catFile = await git(root, ['cat-file', 'commit', result.commitId]);
    expect(catFile.stdout).toContain(`parent ${parentHead.stdout.trim()}`);
    const logMessage = await git(root, ['log', '-1', '--format=%B']);
    expect(logMessage.stdout.trim()).toBe(MESSAGE);

    // 变更路径集合精确等于请求集合（排序后）。
    expect(result.changedPaths).toEqual([
      'migrations/m-1/manifest.json',
      'migrations/m-1/preimage/project.json',
      'project.json',
    ]);
    // blob 内容与盘面一致。
    const blob = await git(root, ['show', `${result.commitId}:project.json`]);
    expect(blob.stdout).toBe('{"schemaVersion":2}\n');

    // 用户暂存集合不变（未被夹带、未被清掉）；迁移路径不再以幻影删除出现在 status 里。
    const stagedAfter = await git(root, ['diff', '--cached', '--name-only']);
    expect(stagedAfter.stdout.trim()).toBe('notes.txt');
    const status = await git(root, ['status', '--porcelain', '-z']);
    expect(status.stdout).toContain('notes.txt');
    expect(status.stdout).not.toContain('project.json');
    expect(status.stdout).not.toContain('D  ');
  });

  it('fails with unborn-head on a repository without any commit', async () => {
    const root = await makeRepo('git-service-isolated');
    await expect(
      commitIsolated(root, {
        message: MESSAGE,
        paths: ['a.txt'],
        indexFile: join(root, 'idx'),
      }),
    ).rejects.toMatchObject({ reason: 'unborn-head' });
  });

  it('fails with no-repository outside a git repository', async () => {
    // r108：连“普通目录”用例也放到仓外，彻底不依赖父进程环境变量做隔离。
    const root = await makeOutsideRepoDir('git-service-plain');
    scene.addRoot(root);
    await expect(
      commitIsolated(root, {
        message: MESSAGE,
        paths: ['a.txt'],
        indexFile: join(root, 'idx'),
        env: CEILING(),
      }),
    ).rejects.toMatchObject({ reason: 'no-repository' });
  });

  it('fails with identity-missing when no git identity exists, without touching global config', async () => {
    const root = await makeRepo('git-service-isolated', { withIdentity: false });
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'x', 'utf8');
    // 全局/系统配置指向仅启用显式身份校验的文件：避免 macOS runner 用系统账户与 .local 主机名自动推导出隐式身份。
    const emptyConfig = join(root, 'empty-gitconfig');
    await writeFile(emptyConfig, '[user]\n\tuseConfigOnly = true\n', 'utf8');
    await expect(
      commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, 'idx'),
        env: { GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_SYSTEM: emptyConfig },
      }),
    ).rejects.toMatchObject({ reason: 'identity-missing' });
    // HEAD 未被移动。
    const head = await git(root, ['rev-parse', 'HEAD']);
    const log = await git(root, ['log', '--format=%s']);
    expect(log.stdout.trim()).toBe('init: base');
    expect(head.exitCode).toBe(0);
  });

  it('rejects absolute paths and .. segments before touching git', async () => {
    const root = await makeRepo('git-service-isolated');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await expect(
      commitIsolated(root, {
        message: MESSAGE,
        paths: [join(root, 'x.txt')],
        indexFile: join(root, 'idx'),
      }),
    ).rejects.toMatchObject({ reason: 'path-outside' });
    await expect(
      commitIsolated(root, {
        message: MESSAGE,
        paths: ['../escape.txt'],
        indexFile: join(root, 'idx'),
      }),
    ).rejects.toMatchObject({ reason: 'path-outside' });
  });

  it('leaves HEAD untouched when update-ref reports the CAS mismatch (head moved externally)', async () => {
    // 局部注入：只拦一次 update-ref 的成功返回，注入「HEAD 被外部移动」失败。
    const root = await makeRepo('git-service-isolated');
    const parentHead = await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'x', 'utf8');
    headMovedInjection.active = true;
    await expect(
      commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, 'idx'),
      }),
    ).rejects.toMatchObject({ reason: 'head-moved' });
    headMovedInjection.active = false;
    const head = await git(root, ['rev-parse', 'HEAD']);
    expect(head.stdout.trim()).toBe(parentHead);
    const log = await git(root, ['log', '--format=%s']);
    expect(log.stdout.trim()).toBe('init: base');
  });

  it('marks headUpdated=false on CAS failure so callers know nothing was committed', async () => {
    const root = await makeRepo('git-service-isolated');
    const parentHead = await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'x', 'utf8');
    headMovedInjection.active = true;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, 'idx'),
      });
      throw new Error('unreachable');
    } catch (error) {
      expect(error).toBeInstanceOf(GitIsolatedCommitError);
      expect(error).toMatchObject({ reason: 'head-moved', headUpdated: false, commitId: null });
    }
    headMovedInjection.active = false;
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(parentHead);
  });

  it('keeps a committed HEAD and flags headUpdated/indexRefreshFailed when the real index lock persists', async () => {
    const root = await makeRepo('git-service-isolated');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(GitIsolatedCommitError);
    const error = failure as GitIsolatedCommitError;
    expect(error.reason).toBe('index-lock');
    expect(error.headUpdated).toBe(true);
    expect(error.indexRefreshFailed).toBe(true);
    expect(error.commitId).not.toBeNull();
    // 提交已落到 HEAD，提交内文件内容就是导入后的字节。
    const head = await git(root, ['rev-parse', 'HEAD']);
    expect(head.stdout.trim()).toBe(error.commitId);
    expect((await git(root, ['show', `${error.commitId}:target.txt`])).stdout).toBe(
      'imported bytes',
    );
    // 真实 index 没有被刷新（这正是失败点）：暂存区相对 HEAD 显示删除，工作目录未动。
    const staged = await git(root, ['diff', '--cached', '--name-only']);
    expect(staged.stdout.trim()).toBe('target.txt');
    const unstaged = await git(root, ['diff', '--name-only']);
    expect(unstaged.stdout.trim()).toBe('');
    // 他人的锁还在，产品没有删它。
    expect(await readFile(join(root, '.git', 'index.lock'), 'utf8')).toBe('external index lock');
    refreshInjection.active = false;
  });

  it('条件写入（D-239）：收尾锁窗口内持锁方暂存同路径新版本 → 阻断且用户暂存逐字节保留', async () => {
    const root = await makeRepo('git-service-isolated');
    await writeAndCommitAll(root, { 'target.txt': 'v1' }, 'init: base');
    const oldBlob = (await git(root, ['ls-files', '--stage', '--', 'target.txt'])).stdout
      .trim()
      .split('\t')[0]!
      .split(' ')[1]!;
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    holderInjection.active = true;
    holderInjection.file = join(root, 'target.txt');
    holderInjection.userBytes = 'user staged during finalize lock window\n';
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    const error = failure as GitIsolatedCommitError;

    expect(error).toBeInstanceOf(GitIsolatedCommitError);
    // 提交已落到 HEAD；条件写入在真正写入前发现「预期旧值（提交前快照）」不再成立，
    // 不覆盖持锁方的新暂存。
    expect(error.reason).toBe('path-conflict');
    expect(error.headUpdated).toBe(true);
    expect(error.indexRefreshFailed).toBe(true);
    expect(error.indexBefore).toEqual({ 'target.txt': { mode: '100644', blob: oldBlob } });
    // 用户在锁窗口内暂存的版本逐字节保留；HEAD 与工作目录保持提交后的状态。
    expect((await git(root, ['show', ':target.txt'])).stdout).toBe(
      'user staged during finalize lock window\n',
    );
    expect((await git(root, ['show', `${error.commitId}:target.txt`])).stdout).toBe(
      'imported bytes',
    );
    expect(await readFile(join(root, 'target.txt'), 'utf8')).toBe('imported bytes');
    // 产品自己创建的锁已随失败释放；持锁方的锁也早已由它自己交还。
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
  });

  it('条件写入（D-239）：收尾锁窗口内无人改变现场 → 有界等待后正常写入成功', async () => {
    const root = await makeRepo('git-service-isolated');
    await writeAndCommitAll(root, { 'target.txt': 'v1' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    holderInjection.active = true;
    holderInjection.stage = false; // 持锁方只占用一段时间，不动任何条目
    const result = await commitIsolated(root, {
      message: MESSAGE,
      paths: ['target.txt'],
      indexFile: join(root, '.txn', 'm-1', 'git-index'),
    });
    // 锁释放后条件写入验证预期旧值仍成立，正常完成收尾：三方一致。
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(result.commitId);
    expect((await git(root, ['diff', '--cached', '--quiet', '--', 'target.txt'])).exitCode).toBe(0);
    expect((await git(root, ['diff', '--quiet', '--', 'target.txt'])).exitCode).toBe(0);
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
  });

  it('锁所有权（D-239 修补）：收尾 rename 安装后下一位写入者独占新建的同名锁不被清理', async () => {
    const root = await makeRepo('git-service-isolated');
    await writeAndCommitAll(
      root,
      { 'target.txt': 'v1', 'notes.txt': 'next writer note\n' },
      'init: base',
    );
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    const noteBlob = (
      await git(root, ['hash-object', '-w', join(root, 'notes.txt')])
    ).stdout.trim();
    const lockFile = join(root, '.git', 'index.lock');
    lockOwnershipInjection.active = true;
    lockOwnershipInjection.root = root;
    lockOwnershipInjection.cacheinfo = `100644,${noteBlob},notes.txt`;

    // 条件写入的 rename 安装成功（注入随即让下一位写入者独占新建同名锁并写入字节）；
    // 收尾路径的返回语义：该成功成功——提交落地、索引与 HEAD 一致。
    const result = await commitIsolated(root, {
      message: MESSAGE,
      paths: ['target.txt'],
      indexFile: join(root, '.txn', 'm-1', 'git-index'),
    });

    // 下一位写入者刚以独占方式新建的锁原样保留、字节不变。
    expect(existsSync(lockFile)).toBe(true);
    expect(createHash('sha256').update(readFileSync(lockFile)).digest('hex')).toBe(
      lockOwnershipInjection.nextLockSha,
    );
    // 新锁仍是下一位写入者写入的有效索引（含其条目）。
    const nextWriterView = await git(root, ['ls-files', '--stage', '--', 'notes.txt'], {
      env: { GIT_INDEX_FILE: lockFile },
    });
    expect(nextWriterView.stdout.trim()).toBe(`100644 ${noteBlob} 0\tnotes.txt`);
    // 已有历史不变：提交数与内容（HEAD 即本次提交，没有多出的提交）。
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(result.commitId);
    expect((await git(root, ['rev-list', '--count', 'HEAD'])).stdout.trim()).toBe('2');
    expect((await git(root, ['show', `${result.commitId}:target.txt`])).stdout).toBe(
      'imported bytes',
    );
  });

  it('reports verify-failed with headUpdated when a verification command fails after the commit', async () => {
    const root = await makeRepo('git-service-isolated');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    verifyInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    verifyInjection.active = false;
    expect(failure).toBeInstanceOf(GitIsolatedCommitError);
    const error = failure as GitIsolatedCommitError;
    expect(error.reason).toBe('verify-failed');
    expect(error.headUpdated).toBe(true);
    expect(error.indexRefreshFailed).toBe(true);
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(error.commitId);
  });

  it('reports an error the caller can catch as GitIsolatedCommitError with a machine-readable reason', async () => {
    const root = await makeRepo('git-service-isolated');
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['a.txt'],
        indexFile: join(root, 'idx'),
      });
      throw new Error('unreachable');
    } catch (error) {
      expect(error).toBeInstanceOf(GitIsolatedCommitError);
      expect((error as GitIsolatedCommitError).reason).toBe('unborn-head');
    }
  });
});

describe('gitPreflightIsolatedCommit (W16 F1-02 repair 2/3)', () => {
  it('passes on a clean site repo when the target path truly does not exist (first import)', async () => {
    const root = await makeRepo('git-service-preflight');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await expect(
      preflightIsolated(root, {
        paths: ['content/assets.json'],
        requireCleanPaths: true,
      }),
    ).resolves.toEqual({ parentHead: (await git(root, ['rev-parse', 'HEAD'])).stdout.trim() });
  });

  it('rejects an existing but untracked target path without touching its bytes', async () => {
    const root = await makeRepo('git-service-preflight');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await mkdir(join(root, 'content'), { recursive: true });
    const userBytes = '[\n  {"user":"untracked"}\n]\n';
    await writeFile(join(root, 'content', 'assets.json'), userBytes, 'utf8');
    await expect(
      preflightIsolated(root, {
        paths: ['content/assets.json'],
        requireCleanPaths: true,
      }),
    ).rejects.toMatchObject({ reason: 'path-conflict' });
    // 用户文件、暂存区、HEAD 都原样不动。
    expect(await readFile(join(root, 'content', 'assets.json'), 'utf8')).toBe(userBytes);
    expect((await git(root, ['diff', '--cached', '--name-only'])).stdout.trim()).toBe('');
    expect((await git(root, ['status', '--porcelain'])).stdout).toContain('?? content/');
  });

  it('rejects a staged change on the target path', async () => {
    const root = await makeRepo('git-service-preflight');
    await writeAndCommitAll(root, { 'content/assets.json': '[]' }, 'init: base');
    await writeFile(join(root, 'content', 'assets.json'), '["user"]', 'utf8');
    expect((await git(root, ['add', '--', 'content/assets.json'])).exitCode).toBe(0);
    await expect(
      preflightIsolated(root, {
        paths: ['content/assets.json'],
        requireCleanPaths: true,
      }),
    ).rejects.toMatchObject({ reason: 'path-dirty' });
  });

  it('rejects an unstaged working-tree change on the target path', async () => {
    const root = await makeRepo('git-service-preflight');
    await writeAndCommitAll(root, { 'content/assets.json': '[]' }, 'init: base');
    await writeFile(join(root, 'content', 'assets.json'), '["user"]', 'utf8');
    await expect(
      preflightIsolated(root, {
        paths: ['content/assets.json'],
        requireCleanPaths: true,
      }),
    ).rejects.toMatchObject({ reason: 'path-dirty' });
  });

  it('allows a staged change on another path', async () => {
    const root = await makeRepo('git-service-preflight');
    await writeAndCommitAll(root, { 'content/assets.json': '[]' }, 'init: base');
    await writeFile(join(root, 'notes.txt'), 'user staged note', 'utf8');
    expect((await git(root, ['add', '--', 'notes.txt'])).exitCode).toBe(0);
    await expect(
      preflightIsolated(root, {
        paths: ['content/assets.json'],
        requireCleanPaths: true,
      }),
    ).resolves.toBeTruthy();
    expect((await git(root, ['diff', '--cached', '--name-only'])).stdout.trim()).toBe('notes.txt');
  });

  it('rejects an existing real index lock without deleting it', async () => {
    const root = await makeRepo('git-service-preflight');
    await writeAndCommitAll(root, { 'content/assets.json': '[]' }, 'init: base');
    const lockFile = join(root, '.git', 'index.lock');
    await writeFile(lockFile, 'external lock', 'utf8');
    await expect(
      preflightIsolated(root, {
        paths: ['content/assets.json'],
        requireCleanPaths: true,
      }),
    ).rejects.toMatchObject({ reason: 'index-lock' });
    expect((await git(root, ['rev-parse', 'HEAD'])).exitCode).toBe(0);
    await expect(readFile(lockFile, 'utf8')).resolves.toBe('external lock');
  });

  it('rejects a child directory whose only repository is a parent repo', async () => {
    const parent = await makeRepo('git-service-preflight');
    const parentHead = await writeAndCommitAll(parent, { 'README.md': 'parent' }, 'init: parent');
    const child = join(parent, 'site');
    await mkdir(join(child, 'content'), { recursive: true });
    await writeFile(join(child, 'content', 'assets.json'), '[]', 'utf8');
    // 不设 ceiling：git 会从 child 向上发现 parent 的 .git，预检必须拒绝。
    await expect(
      preflightIsolated(child, {
        paths: ['content/assets.json'],
        requireCleanPaths: true,
      }),
    ).rejects.toMatchObject({ reason: 'no-repository' });
    expect((await git(parent, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(parentHead);
  });
});

describe('gitAlignIndexToCommit (W16 F1-02 repair 3)', () => {
  it('aligns a stale real index to a commit that is still in HEAD history', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    refreshInjection.active = false;
    const error = failure as GitIsolatedCommitError;
    expect(error.indexRefreshFailed).toBe(true);
    // 故障解除：外部锁由它自己的持有方移除（不是产品删的）。
    await rm(join(root, '.git', 'index.lock'));
    expect((await git(root, ['diff', '--cached', '--name-only'])).stdout.trim()).toBe('target.txt');
    const worktreeBytes = await readFile(join(root, 'target.txt'));

    await alignIsolated(root, { commitId: error.commitId!, path: 'target.txt' });

    // 暂存区对齐到 HEAD，工作目录字节与 HEAD 都不动。
    expect((await git(root, ['diff', '--cached', '--name-only'])).stdout.trim()).toBe('');
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(error.commitId);
    expect(await readFile(join(root, 'target.txt'))).toEqual(worktreeBytes);
  });

  it('refuses a commit that is not an ancestor of HEAD and leaves HEAD/index untouched', async () => {
    const root = await makeRepo('git-service-align');
    const base = await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'v1', 'utf8');
    expect((await git(root, ['add', '--', 'target.txt'])).exitCode).toBe(0);
    expect((await git(root, ['commit', '--quiet', '-m', 'add target'])).exitCode).toBe(0);
    const branchCommit = (await git(root, ['rev-parse', 'HEAD'])).stdout.trim();
    expect((await git(root, ['reset', '--hard', base])).exitCode).toBe(0);
    const indexBefore = (await git(root, ['ls-files', '--stage'])).stdout;

    await expect(
      alignIsolated(root, { commitId: branchCommit, path: 'README.md' }),
    ).rejects.toMatchObject({ reason: 'head-moved' });

    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(base);
    expect((await git(root, ['ls-files', '--stage'])).stdout).toBe(indexBefore);
  });

  it('refuses when the path is no longer present in HEAD', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'v1', 'utf8');
    expect((await git(root, ['add', '--', 'target.txt'])).exitCode).toBe(0);
    expect((await git(root, ['commit', '--quiet', '-m', 'add target'])).exitCode).toBe(0);
    const addedCommit = (await git(root, ['rev-parse', 'HEAD'])).stdout.trim();
    await rm(join(root, 'target.txt'));
    expect((await git(root, ['add', '--all'])).exitCode).toBe(0);
    expect((await git(root, ['commit', '--quiet', '-m', 'drop target'])).exitCode).toBe(0);
    const indexBefore = (await git(root, ['ls-files', '--stage'])).stdout;
    const headBefore = (await git(root, ['rev-parse', 'HEAD'])).stdout.trim();

    await expect(
      alignIsolated(root, { commitId: addedCommit, path: 'target.txt' }),
    ).rejects.toMatchObject({ reason: 'path-missing' });

    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(headBefore);
    expect((await git(root, ['ls-files', '--stage'])).stdout).toBe(indexBefore);
  });

  it('captures indexBefore=null for a first import and the old entry for a tracked update', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'target.txt': 'v1' }, 'init: base');
    const oldEntry = (await git(root, ['ls-files', '--stage', '--', 'target.txt'])).stdout
      .trim()
      .split('\t')[0]!
      .split(' ');
    refreshInjection.active = true;
    let firstFailure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      firstFailure = error;
    }
    const error = firstFailure as GitIsolatedCommitError;
    refreshInjection.active = false;
    expect(error.indexBefore).toEqual({ 'target.txt': { mode: oldEntry[0], blob: oldEntry[1] } });
    await rm(join(root, '.git', 'index.lock'));

    // 第一次导入（路径首次进入历史）：提交前真实 index 里没有该条目。
    const firstRoot = await makeRepo('git-service-align');
    await writeAndCommitAll(firstRoot, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(firstRoot, 'fresh.txt'), 'first import', 'utf8');
    refreshInjection.active = true;
    let freshFailure: unknown;
    try {
      await commitIsolated(firstRoot, {
        message: MESSAGE,
        paths: ['fresh.txt'],
        indexFile: join(firstRoot, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      freshFailure = error;
    }
    refreshInjection.active = false;
    expect((freshFailure as GitIsolatedCommitError).indexBefore).toEqual({ 'fresh.txt': null });
  });

  it('refuses when the user staged different bytes on the same path and keeps them intact', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    refreshInjection.active = false;
    const error = failure as GitIsolatedCommitError;
    await rm(join(root, '.git', 'index.lock'));

    const userBytes = 'user staged bytes';
    await writeFile(join(root, 'target.txt'), userBytes, 'utf8');
    expect((await git(root, ['add', '--', 'target.txt'])).exitCode).toBe(0);
    const stagedBefore = (await git(root, ['show', ':target.txt'])).stdout;

    await expect(
      alignIsolated(root, {
        commitId: error.commitId!,
        path: 'target.txt',
        expectedIndex: error.indexBefore?.['target.txt'] ?? null,
      }),
    ).rejects.toMatchObject({ reason: 'path-conflict' });

    // 用户暂存版本、工作目录、HEAD 全部原样保留。
    expect((await git(root, ['show', ':target.txt'])).stdout).toBe(stagedBefore);
    expect(await readFile(join(root, 'target.txt'), 'utf8')).toBe(userBytes);
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(error.commitId);
  });

  it('is idempotent when the real index is already aligned', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    refreshInjection.active = false;
    const error = failure as GitIsolatedCommitError;
    await rm(join(root, '.git', 'index.lock'));
    await alignIsolated(root, { commitId: error.commitId!, path: 'target.txt' });
    const aligned = (await git(root, ['ls-files', '--stage'])).stdout;

    await expect(
      alignIsolated(root, {
        commitId: error.commitId!,
        path: 'target.txt',
        expectedIndex: error.indexBefore?.['target.txt'] ?? null,
      }),
    ).resolves.toBeUndefined();
    expect((await git(root, ['ls-files', '--stage'])).stdout).toBe(aligned);
  });

  it('aligns to a newer HEAD when an external commit left the target path unchanged', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    refreshInjection.active = false;
    const error = failure as GitIsolatedCommitError;
    await rm(join(root, '.git', 'index.lock'));
    const tree = (await git(root, ['rev-parse', 'HEAD^{tree}'])).stdout.trim();
    const externalHead = (
      await git(root, ['commit-tree', tree, '-p', error.commitId!, '-m', 'external: advance'])
    ).stdout.trim();
    expect((await git(root, ['update-ref', 'HEAD', externalHead])).exitCode).toBe(0);

    await alignIsolated(root, {
      commitId: error.commitId!,
      path: 'target.txt',
      expectedIndex: error.indexBefore?.['target.txt'] ?? null,
    });

    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(externalHead);
    expect((await git(root, ['diff', '--cached', '--name-only'])).stdout.trim()).toBe('');
  });

  it('refuses when an external commit changed the target path', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    refreshInjection.active = false;
    const error = failure as GitIsolatedCommitError;
    await rm(join(root, '.git', 'index.lock'));
    // 外部提交来自别处：临时 index 只把 target.txt 改成外部版本。
    const tempIndex = join(root, '.txn', 'external-index');
    const externalEnv = { ...process.env, GIT_INDEX_FILE: tempIndex };
    expect((await git(root, ['read-tree', 'HEAD'], { env: externalEnv })).exitCode).toBe(0);
    await writeFile(join(root, 'target.txt'), 'external bytes', 'utf8');
    expect((await git(root, ['add', '--', 'target.txt'], { env: externalEnv })).exitCode).toBe(0);
    const tree = (await git(root, ['write-tree'], { env: externalEnv })).stdout.trim();
    const externalHead = (
      await git(root, ['commit-tree', tree, '-p', error.commitId!, '-m', 'external: target'], {
        env: externalEnv,
      })
    ).stdout.trim();
    expect((await git(root, ['update-ref', 'HEAD', externalHead])).exitCode).toBe(0);
    // 真实工作目录恢复为导入版本；真实 index 仍是遗留状态。
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');

    await expect(
      alignIsolated(root, {
        commitId: error.commitId!,
        path: 'target.txt',
        expectedIndex: error.indexBefore?.['target.txt'] ?? null,
      }),
    ).rejects.toMatchObject({ reason: 'path-conflict' });
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(externalHead);
    expect((await git(root, ['show', `HEAD:target.txt`])).stdout).toBe('external bytes');
  });

  it('refuses when the working tree file no longer matches HEAD', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    refreshInjection.active = false;
    const error = failure as GitIsolatedCommitError;
    await rm(join(root, '.git', 'index.lock'));
    await writeFile(join(root, 'target.txt'), 'user edited in worktree', 'utf8');

    await expect(
      alignIsolated(root, {
        commitId: error.commitId!,
        path: 'target.txt',
        expectedIndex: error.indexBefore?.['target.txt'] ?? null,
      }),
    ).rejects.toMatchObject({ reason: 'path-conflict' });
    expect(await readFile(join(root, 'target.txt'), 'utf8')).toBe('user edited in worktree');
  });

  it('条件写入（D-239）：对齐锁窗口内持锁方暂存同路径新版本 → path-conflict 且用户暂存/索引逐字节保留', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    refreshInjection.active = false;
    const error = failure as GitIsolatedCommitError;
    await rm(join(root, '.git', 'index.lock'));

    holderInjection.active = true;
    holderInjection.file = join(root, 'target.txt');
    holderInjection.userBytes = 'user staged during align lock window\n';
    // 在对齐的锁外最后一道检查（工作目录 hash-object）处同步完成持锁方暂存：
    // 锁外前置全部通过之后、条件写入的持锁验证之前，同一路径被换成用户版本。
    holderInjection.pin = 'hash-object';

    await expect(
      alignIsolated(root, {
        commitId: error.commitId!,
        path: 'target.txt',
        expectedIndex: error.indexBefore?.['target.txt'] ?? null,
      }),
    ).rejects.toMatchObject({ reason: 'path-conflict' });

    // 持锁方在持锁期间完成的新暂存原样保留（未被对齐覆盖）；HEAD 与待对齐现场未动。
    expect((await git(root, ['show', ':target.txt'])).stdout).toBe(
      'user staged during align lock window\n',
    );
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(error.commitId);
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
  });

  it('条件写入（D-239）：对齐锁窗口内无人改变现场 → 有界等待后对齐成功', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(root, { 'README.md': 'base' }, 'init: base');
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    refreshInjection.active = false;
    const error = failure as GitIsolatedCommitError;
    await rm(join(root, '.git', 'index.lock'));
    const worktreeBytes = await readFile(join(root, 'target.txt'));

    holderInjection.active = true;
    holderInjection.stage = false; // 持锁方只占用一段时间，不动任何条目
    await alignIsolated(root, {
      commitId: error.commitId!,
      path: 'target.txt',
      expectedIndex: error.indexBefore?.['target.txt'] ?? null,
    });

    expect((await git(root, ['diff', '--cached', '--name-only'])).stdout.trim()).toBe('');
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(error.commitId);
    expect(await readFile(join(root, 'target.txt'))).toEqual(worktreeBytes);
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
  });

  it('锁所有权（D-239 修补）：对齐 rename 安装后下一位写入者独占新建的同名锁不被清理', async () => {
    const root = await makeRepo('git-service-align');
    await writeAndCommitAll(
      root,
      { 'target.txt': 'v1', 'notes.txt': 'next writer note\n' },
      'init: base',
    );
    await writeFile(join(root, 'target.txt'), 'imported bytes', 'utf8');
    refreshInjection.active = true;
    let failure: unknown;
    try {
      await commitIsolated(root, {
        message: MESSAGE,
        paths: ['target.txt'],
        indexFile: join(root, '.txn', 'm-1', 'git-index'),
      });
    } catch (error) {
      failure = error;
    }
    refreshInjection.active = false;
    const error = failure as GitIsolatedCommitError;
    await rm(join(root, '.git', 'index.lock'));

    const noteBlob = (
      await git(root, ['hash-object', '-w', join(root, 'notes.txt')])
    ).stdout.trim();
    const lockFile = join(root, '.git', 'index.lock');
    lockOwnershipInjection.active = true;
    lockOwnershipInjection.root = root;
    lockOwnershipInjection.cacheinfo = `100644,${noteBlob},notes.txt`;

    // 对齐的条件写入 rename 安装成功（注入随即让下一位写入者独占新建同名锁并写入
    // 字节）；恢复路径的返回语义：该成功成功——对齐完成、真实 index 与 HEAD 一致。
    await alignIsolated(root, {
      commitId: error.commitId!,
      path: 'target.txt',
      expectedIndex: error.indexBefore?.['target.txt'] ?? null,
    });

    // 下一位写入者刚以独占方式新建的锁原样保留、字节不变。
    expect(existsSync(lockFile)).toBe(true);
    expect(createHash('sha256').update(readFileSync(lockFile)).digest('hex')).toBe(
      lockOwnershipInjection.nextLockSha,
    );
    const nextWriterView = await git(root, ['ls-files', '--stage', '--', 'notes.txt'], {
      env: { GIT_INDEX_FILE: lockFile },
    });
    expect(nextWriterView.stdout.trim()).toBe(`100644 ${noteBlob} 0\tnotes.txt`);
    // 已有历史不变：提交数与内容不动；真实 index 已对齐 HEAD（与他人的锁互不相干）。
    expect((await git(root, ['rev-parse', 'HEAD'])).stdout.trim()).toBe(error.commitId);
    expect((await git(root, ['rev-list', '--count', 'HEAD'])).stdout.trim()).toBe('2');
    expect((await git(root, ['diff', '--cached', '--name-only'])).stdout.trim()).toBe('');
  });
});

describe('gitFindRecordedCommit (ADR-0079)', () => {
  it('finds the commit whose blob matches the expected text byte for byte', async () => {
    const root = await makeRepo('git-service-isolated');
    await writeAndCommitAll(root, { 'docs/a.txt': 'v1' }, 'init: v1');
    const auditText = '{\n  "status": "applied"\n}\n';
    const committed = await writeAndCommitAll(
      root,
      { 'migrations/m-1/manifest.json': auditText },
      'm: apply',
    );
    const found = await findRecorded(root, {
      path: 'migrations/m-1/manifest.json',
      expectedText: auditText,
    });
    expect(found).toEqual({ kind: 'found', commitId: committed });
    // 内容不同的历史提交不算已记录。
    const other = await findRecorded(root, {
      path: 'migrations/m-1/manifest.json',
      expectedText: '{ different }\n',
    });
    expect(other).toEqual({ kind: 'not-found' });
  });

  it('returns not-found on unborn history and unavailable outside a repository', async () => {
    const root = await makeRepo('git-service-isolated');
    expect(await findRecorded(root, { path: 'a.txt', expectedText: 'x' })).toEqual({
      kind: 'not-found',
    });
    const plain = await makeOutsideRepoDir('git-service-plain');
    scene.addRoot(plain);
    const result = await findRecorded(plain, {
      path: 'a.txt',
      expectedText: 'x',
      env: CEILING(),
    });
    expect(result.kind).toBe('unavailable');
  });
});
