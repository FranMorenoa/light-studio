/**
 * git 最小命令面：`init` / `status` / `add` / `commit` / `log` / `diff`。
 *
 * 全部对 `tests/.tmp/git-service/` 下的**真临时仓**操作（testing.md §7.3），跑完即删。
 * `F-GIT-01`：一次保存恰好一个提交、提交信息格式合规、工作区干净。
 */

import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  APP_GIT_IDENTITY,
  assertCommitMessage,
  formatCommitMessage,
  gitAdd,
  gitCommit,
  gitDiff,
  gitIndexLockPath,
  gitInit,
  gitLog,
  gitStatus,
  GitServiceError,
  runGit,
  throwForFailure,
} from '../../../packages/git-service/src/index.js';
import { initTestRepo, makeTempDir, removeTempDir, trimStdout, writeRepoFile } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  while (created.length > 0) {
    const dir = created.pop();
    if (dir !== undefined) await removeTempDir(dir);
  }
});

/** 把 `Result` 的 ok 分支取出来，失败时带诊断信息抛错（比 `if (!x.ok) throw` 少噪音）。 */
function unwrap<T>(result: { ok: true; value: T } | { ok: false; diagnostics: unknown[] }): T {
  if (!result.ok) throw new Error(`预期成功，实际失败: ${JSON.stringify(result.diagnostics)}`);
  return result.value;
}

/** 取出一条命令失败的 reason（顺带断言它确实是 GitServiceError）。 */
async function reasonOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(GitServiceError);
    return (error as GitServiceError).reason;
  }
  throw new Error('预期抛出 GitServiceError，但没有抛');
}

describe('gitStatus', () => {
  it('新仓：分支名来自 git init，工作区干净', async () => {
    const root = await initTestRepo(created);
    const status = unwrap(await gitStatus(root));

    expect(status.branch).toBe('main');
    expect(status.ahead).toBe(0);
    expect(status.behind).toBe(0);
    expect(status.staged).toEqual([]);
    expect(status.unstaged).toEqual([]);
    expect(status.untracked).toEqual([]);
    expect(status.clean).toBe(true);
  });

  it('区分 未跟踪 / 已暂存 / 已修改 三态', async () => {
    const root = await initTestRepo(created);
    await writeRepoFile(root, 'content/a.md', 'hello');

    const untracked = unwrap(await gitStatus(root));
    expect(untracked.untracked).toEqual(['content/a.md']);
    expect(untracked.staged).toEqual([]);
    expect(untracked.clean).toBe(false);

    unwrap(await gitAdd(root, ['content/a.md']));
    const staged = unwrap(await gitStatus(root));
    expect(staged.staged).toEqual(['content/a.md']);
    expect(staged.untracked).toEqual([]);

    await writeRepoFile(root, 'content/a.md', 'hello again');
    const modified = unwrap(await gitStatus(root));
    expect(modified.staged).toEqual(['content/a.md']);
    expect(modified.unstaged).toEqual(['content/a.md']);
    expect(modified.clean).toBe(false);
  });

  it('中文与空格路径原样读出（不转义、不加引号）', async () => {
    const root = await initTestRepo(created);
    await writeRepoFile(root, 'content/我的 照片/第一张.md', 'x');

    const status = unwrap(await gitStatus(root));
    expect(status.untracked).toEqual(['content/我的 照片/第一张.md']);
  });

  it('不是仓库时抛 not-a-repository（按 stderr 归类，不靠退出码猜）', () => {
    const error = throwForFailure(['status'], {
      stdout: '',
      stderr: 'fatal: not a git repository (or any of the parent directories): .git\n',
      exitCode: 128,
    });
    expect(error.reason).toBe('not-a-repository');
    expect(error.exitCode).toBe(128);
  });
});

describe('gitAdd', () => {
  it('空数组等于 add --all', async () => {
    const root = await initTestRepo(created);
    await writeRepoFile(root, 'content/a.md', 'a');
    await writeRepoFile(root, 'content/b.md', 'b');

    unwrap(await gitAdd(root, []));

    const status = unwrap(await gitStatus(root));
    expect(status.staged).toEqual(['content/a.md', 'content/b.md']);
  });
});

describe('gitCommit', () => {
  it('F-GIT-01：一次保存恰好一个提交、信息合 §7 格式、工作区干净', async () => {
    const root = await initTestRepo(created);
    await writeRepoFile(root, 'content/a.md', 'hello');

    const message = formatCommitMessage({
      command: 'init',
      summary: '初始化项目',
      details: { works: 1 },
    });
    const committed = unwrap(await gitCommit(root, { message, paths: ['content/a.md'] }));

    expect(committed.id).toMatch(/^[0-9a-f]{40}$/);
    expect(committed.summary).toBe('psb init: 初始化项目');

    const log = unwrap(await gitLog(root));
    expect(log).toHaveLength(1);
    expect(log[0]?.id).toBe(committed.id);
    expect(log[0]?.summary).toBe('psb init: 初始化项目');
    expect(log[0]?.author).toBe('测试用户');

    // 落到磁盘上的提交信息也要合规——不只看函数的返回值。
    const raw = await runGit(root, ['log', '-1', '--format=%B']);
    expect(() => assertCommitMessage(trimStdout(raw.stdout))).not.toThrow();

    const status = unwrap(await gitStatus(root));
    expect(status.clean).toBe(true);
    expect(existsSync(gitIndexLockPath(root))).toBe(false);
  });

  it('提交信息不合规时抛 invalid-message，且不产生提交', async () => {
    const root = await initTestRepo(created);
    await writeRepoFile(root, 'content/a.md', 'hello');

    expect(await reasonOf(() => gitCommit(root, { message: 'init: 初始化' }))).toBe(
      'invalid-message',
    );

    const log = unwrap(await gitLog(root));
    expect(log).toEqual([]);
  });

  it('没有可提交内容时抛 git-failed（不会静默成功）', async () => {
    const root = await initTestRepo(created);
    const message = formatCommitMessage({ command: 'init', summary: '空提交' });

    expect(await reasonOf(() => gitCommit(root, { message }))).toBe('git-failed');
  });
});

describe('gitLog', () => {
  it('空仓返回空数组，而不是失败（空历史不是故障）', async () => {
    const root = await initTestRepo(created);
    expect(unwrap(await gitLog(root))).toEqual([]);
  });

  it('按新到旧返回，limit 生效', async () => {
    const root = await initTestRepo(created);

    for (const name of ['a', 'b'] as const) {
      await writeRepoFile(root, `content/${name}.md`, name);
      unwrap(
        await gitCommit(root, {
          message: formatCommitMessage({ command: 'build', summary: name }),
          paths: [`content/${name}.md`],
        }),
      );
    }

    const all = unwrap(await gitLog(root));
    expect(all.map((entry) => entry.summary)).toEqual(['psb build: b', 'psb build: a']);

    const limited = unwrap(await gitLog(root, { limit: 1 }));
    expect(limited).toHaveLength(1);
    expect(limited[0]?.summary).toBe('psb build: b');
  });

  it('limit 不是正整数时拒绝（调用方编程错误）', async () => {
    const root = await initTestRepo(created);
    await expect(gitLog(root, { limit: 0 })).rejects.toThrow('limit');
  });
});

describe('gitDiff', () => {
  it('默认看工作区，staged 看索引；内容原样返回', async () => {
    const root = await initTestRepo(created);
    await writeRepoFile(root, 'content/a.md', 'hello');
    unwrap(await gitAdd(root, ['content/a.md']));

    const staged = unwrap(await gitDiff(root, { staged: true }));
    expect(staged).toContain('+hello');

    // 已全部暂存，工作区没有差异。
    expect(unwrap(await gitDiff(root))).toBe('');

    await writeRepoFile(root, 'content/a.md', 'hello again');
    const unstaged = unwrap(await gitDiff(root));
    expect(unstaged).toContain('-hello');
    expect(unstaged).toContain('+hello again');
  });
});

describe('随包 Git 解析与环境隔离（ADR-0089）', () => {
  it('PSB_GIT_EXECUTABLE 指向缺失文件：明确 git-not-found 且消息写随包 Git', async () => {
    const root = await initTestRepo(created);
    const missing = join(root, 'no-such-git.exe');

    const failure = await runGit(root, ['status'], { env: { PSB_GIT_EXECUTABLE: missing } }).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(GitServiceError);
    const gitError = failure as GitServiceError;
    expect(gitError.reason).toBe('git-not-found');
    expect(gitError.message).toContain('随包 Git 不可用');
  });

  it('外部 GIT_DIR / GIT_WORK_TREE / GIT_INDEX_FILE 不改变目标仓', async () => {
    const root = await initTestRepo(created);
    const other = await initTestRepo(created);
    await writeRepoFile(other, 'other.md', 'only in the other repo');

    // 如果这些变量漏进子进程，git 会去看 other 并把 other.md 当成未跟踪文件。
    vi.stubEnv('GIT_DIR', join(other, '.git'));
    vi.stubEnv('GIT_WORK_TREE', other);
    vi.stubEnv('GIT_INDEX_FILE', join(other, '.git', 'index'));

    const status = unwrap(await gitStatus(root));
    expect(status.clean).toBe(true);
    expect(status.untracked).toEqual([]);
  });

  it('应用身份只作用于本次提交：不写仓库 config，也不碰全局配置', async () => {
    const root = await makeTempDir('git-service-identity', created);
    await gitInit(root, { initialBranch: 'main' });
    await writeRepoFile(root, 'a.md', 'a');

    // 一份空全局配置 + 空系统配置：模拟「用户从没配过 Git 作者」。
    const configDir = await makeTempDir('git-service-config', created);
    const globalConfig = join(configDir, 'global.gitconfig');
    const systemConfig = join(configDir, 'system.gitconfig');
    await writeFile(globalConfig, '', 'utf8');
    await writeFile(systemConfig, '', 'utf8');
    vi.stubEnv('GIT_CONFIG_GLOBAL', globalConfig);
    vi.stubEnv('GIT_CONFIG_SYSTEM', systemConfig);
    vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');

    unwrap(
      await gitCommit(root, {
        message: formatCommitMessage({ command: 'init', summary: '初始化项目' }),
        paths: ['a.md'],
      }),
    );

    const author = await runGit(root, ['log', '-1', '--format=%an|%ae']);
    expect(trimStdout(author.stdout)).toBe(`${APP_GIT_IDENTITY.name}|${APP_GIT_IDENTITY.email}`);

    const localName = await runGit(root, ['config', '--local', 'user.name']);
    expect(localName.exitCode).not.toBe(0);
    expect(readFileSync(globalConfig, 'utf8')).toBe('');
  });

  it('用户全局开启 commit.gpgsign（ssh）时，应用提交不要求签名工具且不改用户配置', async () => {
    const root = await makeTempDir('git-service-signing', created);
    await gitInit(root, { initialBranch: 'main' });
    await writeRepoFile(root, 'a.md', 'a');

    // 模拟一台开了 SSH 签名的机器：签名密钥故意指向不存在的文件。
    // 若 `-c commit.gpgsign=false` 失效，git 会去找 ssh-keygen 并因密钥不存在而失败。
    const configDir = await makeTempDir('git-service-signing-config', created);
    const globalConfig = join(configDir, 'global.gitconfig');
    const systemConfig = join(configDir, 'system.gitconfig');
    const signingConfig = [
      '[user]',
      '\tname = 用户自己',
      '\temail = user@example.com',
      `\tsigningkey = ${join(configDir, 'missing-key.pub').replace(/\\/gu, '/')}`,
      '[gpg]',
      '\tformat = ssh',
      '[commit]',
      '\tgpgsign = true',
      '',
    ].join('\n');
    await writeFile(globalConfig, signingConfig, 'utf8');
    await writeFile(systemConfig, '', 'utf8');
    vi.stubEnv('GIT_CONFIG_GLOBAL', globalConfig);
    vi.stubEnv('GIT_CONFIG_SYSTEM', systemConfig);
    vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');

    unwrap(
      await gitCommit(root, {
        message: formatCommitMessage({ command: 'init', summary: '初始化项目' }),
        paths: ['a.md'],
        identity: APP_GIT_IDENTITY,
      }),
    );

    // 提交对象里没有 gpgsig 头：这条提交没有被用户的签名配置带进签名流程。
    const raw = await runGit(root, ['cat-file', '-p', 'HEAD']);
    expect(raw.stdout).not.toContain('gpgsig');
    // 用户配置原样保留（`-c` 只作用于这一条命令）。
    expect(readFileSync(globalConfig, 'utf8')).toBe(signingConfig);
  });
});

describe('gitInit', () => {
  it('在空目录里建仓，之后 status 可用', async () => {
    const root = await makeTempDir('git-service', created);

    const initialized = await gitInit(root, { initialBranch: 'main' });
    expect(initialized.ok).toBe(true);

    const status = unwrap(await gitStatus(root));
    expect(status.branch).toBe('main');
    expect(status.clean).toBe(true);
  });

  it('重复调用是幂等的：不重置已有历史（skill-commands.md §5.1）', async () => {
    const root = await initTestRepo(created);
    await writeRepoFile(root, 'content/a.md', 'hello');
    unwrap(
      await gitCommit(root, {
        message: formatCommitMessage({ command: 'init', summary: '初始化项目' }),
        paths: ['content/a.md'],
      }),
    );

    const again = await gitInit(root, { initialBranch: 'main' });
    expect(again.ok).toBe(true);

    const log = unwrap(await gitLog(root));
    expect(log).toHaveLength(1);
  });
});
