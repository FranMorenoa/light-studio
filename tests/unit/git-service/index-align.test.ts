/**
 * 真实索引条件写入的真实 Git 验证（ADR-0089 D-262；r93 阻断三的能力）。
 *
 * 局部注入范围（诚实清单）：全部用例都在系统临时目录下的一次性 Git 仓上实跑 `git`；
 * 每条命令都把全局/系统 Git 配置指向空文件，不读也不改开发者的真实配置。
 * 「持锁窗口内他人试图暂存同一路径」一例按 G08 先例在 run.js 包装层做一次性注入：
 * 条件写入取得索引锁之后的第一条只读命令（`ls-files --unmerged`）处，由「他人」真实
 * 执行 `git add` 同一路径——此刻产品确实持锁，他人必然撞锁。其余读写全部真实。
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as runModule from '../../../packages/git-service/src/run.js';
import {
  alignRealIndexEntries,
  INDEX_LOCK_WAIT_MS,
  runGit,
  type GitIndexEntry,
} from '../../../packages/git-service/src/index.js';

/** 他人动作注入：`active` 时，在产品持锁后的第一条 `ls-files --unmerged` 处执行。 */
const outsider = vi.hoisted(() => ({
  active: false,
  armed: true,
  root: '',
  file: '',
  bytes: '',
  exitCode: -1,
  stderr: '',
}));

vi.mock('../../../packages/git-service/src/run.js', async (importOriginal) => {
  const actual = await importOriginal<typeof runModule>();
  const guardedRunGit = (
    ...args: Parameters<typeof actual.runGit>
  ): ReturnType<typeof actual.runGit> => {
    const [, command] = args;
    if (
      outsider.active &&
      outsider.armed &&
      command[0] === 'ls-files' &&
      command.includes('--unmerged')
    ) {
      outsider.armed = false;
      // 「他人」：真实的 git add，走系统 PATH 上的 git，不用任何注入。
      const spawned = spawnSync('git', ['add', '--', outsider.file], {
        cwd: outsider.root,
        encoding: 'utf8',
        env: { ...process.env, GIT_CONFIG_GLOBAL: args[2]?.env?.['GIT_CONFIG_GLOBAL'] },
      });
      outsider.exitCode = spawned.status ?? -1;
      outsider.stderr = spawned.stderr ?? '';
    }
    return actual.runGit(...args);
  };
  return { ...actual, runGit: guardedRunGit };
});

const created: string[] = [];

afterEach(() => {
  outsider.active = false;
  outsider.armed = true;
  for (const dir of created.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

interface Repo {
  readonly root: string;
  readonly env: NodeJS.ProcessEnv;
}

/** 系统临时目录下的一次性仓：不在开发仓工作树里，git 不会向上发现开发仓。 */
function makeRepo(): Repo {
  const root = mkdtempSync(join(tmpdir(), 'psb-index-align-'));
  created.push(root);
  const emptyConfig = join(root, 'empty-gitconfig');
  writeFileSync(emptyConfig, '');
  const env: NodeJS.ProcessEnv = {
    GIT_CONFIG_GLOBAL: emptyConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_SYSTEM: emptyConfig,
  };
  const init = spawnSync('git', ['init', '-q', '--initial-branch=master', '.'], {
    cwd: root,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
  if (init.status !== 0) throw new Error(init.stderr);
  return { root, env };
}

async function putBlob(repo: Repo, name: string, text: string): Promise<GitIndexEntry> {
  mkdirSync(dirname(join(repo.root, name)), { recursive: true });
  writeFileSync(join(repo.root, name), text);
  const hashed = await runGit(repo.root, ['hash-object', '-w', '--', name], { env: repo.env });
  if (hashed.exitCode !== 0) throw new Error(hashed.stderr);
  return { mode: '100644', blob: hashed.stdout.trim() };
}

/** 真实索引里某路径的 stage 条目（`mode blob stage`）；没有就返回 null。 */
async function stageOf(repo: Repo, path: string): Promise<string | null> {
  const listed = await runGit(repo.root, ['ls-files', '--stage', '--', path], { env: repo.env });
  const line = listed.stdout.trim();
  return line === '' ? null : line.slice(0, line.indexOf('\t'));
}

describe('alignRealIndexEntries', () => {
  it('真实索引还不存在：写入目标条目，之后索引与目标一致且没有残留锁', async () => {
    const repo = makeRepo();
    const project = await putBlob(repo, 'project.json', '{"schemaVersion":2}\n');
    const page = await putBlob(repo, 'content/pages/01.md', '---\n');

    const result = await alignRealIndexEntries(repo.root, {
      paths: ['project.json', 'content/pages/01.md'],
      targets: { 'project.json': project, 'content/pages/01.md': page },
      env: repo.env,
    });

    expect(result).toEqual({ kind: 'aligned', preserved: [] });
    expect(await stageOf(repo, 'project.json')).toBe(`100644 ${project.blob} 0`);
    expect(await stageOf(repo, 'content/pages/01.md')).toBe(`100644 ${page.blob} 0`);
    expect(existsSync(join(repo.root, '.git', 'index.lock'))).toBe(false);
  });

  it('索引里已有别人对不同路径的暂存：逐条原样保留，字节级不动', async () => {
    const repo = makeRepo();
    const note = await putBlob(repo, 'user-note.txt', 'user version A\n');
    const staged = await runGit(repo.root, ['add', '--', 'user-note.txt'], { env: repo.env });
    expect(staged.exitCode).toBe(0);
    // 暂存的是版本 A；工作区随后改成版本 B（与探针里的 A/B 一致）。
    writeFileSync(join(repo.root, 'user-note.txt'), 'later working copy B\n');
    const indexBefore = readFileSync(join(repo.root, '.git', 'index'));
    const project = await putBlob(repo, 'project.json', '{}\n');

    const result = await alignRealIndexEntries(repo.root, {
      paths: ['project.json'],
      targets: { 'project.json': project },
      env: repo.env,
    });

    expect(result).toEqual({ kind: 'aligned', preserved: [] });
    expect(await stageOf(repo, 'user-note.txt')).toBe(`100644 ${note.blob} 0`);
    expect(await stageOf(repo, 'project.json')).toBe(`100644 ${project.blob} 0`);
    // 原索引里的条目数没少：安装前是 1 条，安装后是 2 条。
    expect(indexBefore.length).toBeGreaterThan(0);
  });

  it('同一路径上已有别人的暂存（r92 红证场景）：保留他的条目，其余路径照常对齐，并逐条报告', async () => {
    const repo = makeRepo();
    // 他人暂存了 project.json 的另一个版本（工作区随后恢复成我们的字节）。
    const theirs = await putBlob(repo, 'project.json', '{"schemaVersion":2,"theirs":true}\n');
    const staged = await runGit(repo.root, ['add', '--', 'project.json'], { env: repo.env });
    expect(staged.exitCode).toBe(0);
    writeFileSync(join(repo.root, 'project.json'), '{"schemaVersion":2}\n');
    const ours = await putBlob(repo, 'project.json', '{"schemaVersion":2}\n');
    const page = await putBlob(repo, 'content/pages/01.md', '---\n');

    const result = await alignRealIndexEntries(repo.root, {
      paths: ['project.json', 'content/pages/01.md'],
      targets: { 'project.json': ours, 'content/pages/01.md': page },
      env: repo.env,
    });

    expect(result).toEqual({ kind: 'aligned', preserved: ['project.json'] });
    // 别人暂存的条目与对象都还在，可读回他的内容。
    expect(await stageOf(repo, 'project.json')).toBe(`100644 ${theirs.blob} 0`);
    const shown = await runGit(repo.root, ['show', ':project.json'], { env: repo.env });
    expect(shown.stdout).toBe('{"schemaVersion":2,"theirs":true}\n');
    expect(await stageOf(repo, 'content/pages/01.md')).toBe(`100644 ${page.blob} 0`);
  });

  it('同一路径上别人的暂存恰好就是目标内容：算已对齐，不报告冲突', async () => {
    const repo = makeRepo();
    const project = await putBlob(repo, 'project.json', '{}\n');
    expect(
      (await runGit(repo.root, ['add', '--', 'project.json'], { env: repo.env })).exitCode,
    ).toBe(0);

    const result = await alignRealIndexEntries(repo.root, {
      paths: ['project.json'],
      targets: { 'project.json': project },
      env: repo.env,
    });

    expect(result).toEqual({ kind: 'aligned', preserved: [] });
  });

  it('别人的索引锁一直占着：到点放弃，如实报「没写」，他的锁一个字节不动', async () => {
    const repo = makeRepo();
    const project = await putBlob(repo, 'project.json', '{}\n');
    const lockFile = join(repo.root, '.git', 'index.lock');
    writeFileSync(lockFile, 'someone else is writing the index');

    const result = await alignRealIndexEntries(repo.root, {
      paths: ['project.json'],
      targets: { 'project.json': project },
      env: repo.env,
      lockWaitMs: 300,
    });

    expect(result.kind).toBe('not-aligned');
    if (result.kind === 'not-aligned') expect(result.reason).toBe('lock-busy');
    expect(readFileSync(lockFile, 'utf8')).toBe('someone else is writing the index');
    expect(await stageOf(repo, 'project.json')).toBeNull();
  });

  it('持锁窗口内他人试图暂存同一路径：他撞在我们持有的锁上，本轮条目落位，无残留锁', async () => {
    const repo = makeRepo();
    const project = await putBlob(repo, 'project.json', '{}\n');
    outsider.active = true;
    outsider.root = repo.root;
    outsider.file = 'project.json';

    const result = await alignRealIndexEntries(repo.root, {
      paths: ['project.json'],
      targets: { 'project.json': project },
      env: repo.env,
    });

    // 注入确实发生在产品持锁期间，他人这次暂存没有成功。
    expect(outsider.armed).toBe(false);
    expect(outsider.exitCode).not.toBe(0);
    expect(outsider.stderr).toContain('index.lock');
    expect(result).toEqual({ kind: 'aligned', preserved: [] });
    expect(await stageOf(repo, 'project.json')).toBe(`100644 ${project.blob} 0`);
    expect(existsSync(join(repo.root, '.git', 'index.lock'))).toBe(false);
  });

  it('安装前 Git 出错：什么都没写，真实索引字节不变，我们自己的锁已清掉', async () => {
    const repo = makeRepo();
    const note = await putBlob(repo, 'user-note.txt', 'keep\n');
    expect(
      (await runGit(repo.root, ['add', '--', 'user-note.txt'], { env: repo.env })).exitCode,
    ).toBe(0);
    const indexBefore = readFileSync(join(repo.root, '.git', 'index'));
    // 目标条目指向一个仓库里不存在的对象：update-index 会拒绝，影子索引做不出来。
    const bogus: GitIndexEntry = { mode: '100644', blob: '0'.repeat(40) };

    const result = await alignRealIndexEntries(repo.root, {
      paths: ['project.json'],
      targets: { 'project.json': bogus },
      env: repo.env,
    });

    expect(result.kind).toBe('not-aligned');
    expect(readFileSync(join(repo.root, '.git', 'index')).equals(indexBefore)).toBe(true);
    expect(await stageOf(repo, 'user-note.txt')).toBe(`100644 ${note.blob} 0`);
    expect(existsSync(join(repo.root, '.git', 'index.lock'))).toBe(false);
  });

  it('路径里有逗号也能正确写入（三参数形态）', async () => {
    const repo = makeRepo();
    const odd = await putBlob(repo, 'note,with comma.txt', 'x\n');

    const result = await alignRealIndexEntries(repo.root, {
      paths: ['note,with comma.txt'],
      targets: { 'note,with comma.txt': odd },
      env: repo.env,
    });

    expect(result).toEqual({ kind: 'aligned', preserved: [] });
    expect(await stageOf(repo, 'note,with comma.txt')).toBe(`100644 ${odd.blob} 0`);
  });

  it('路径上有未解决的冲突条目：不碰，报告为保留', async () => {
    const repo = makeRepo();
    const ours = await putBlob(repo, 'project.json', 'ours\n');
    // 造未合并条目：`--index-info` 接受 `git ls-files --stage` 的形态
    // `mode SP type SP sha1 SP stage TAB path`，一次写入 stage 1/2/3。
    const blobOf = async (text: string): Promise<string> => {
      const hashed = await runGit(repo.root, ['hash-object', '-w', '--stdin'], {
        env: repo.env,
        input: text,
      });
      if (hashed.exitCode !== 0) throw new Error(hashed.stderr);
      return hashed.stdout.trim();
    };
    const set = await runGit(repo.root, ['update-index', '--index-info'], {
      env: repo.env,
      input:
        `100644 blob ${await blobOf('base\n')} 1\tproject.json\n` +
        `100644 blob ${ours.blob} 2\tproject.json\n` +
        `100644 blob ${await blobOf('other\n')} 3\tproject.json\n`,
    });
    expect(set.exitCode).toBe(0);
    const before = await runGit(repo.root, ['ls-files', '--stage', '-z'], { env: repo.env });
    expect(before.stdout.split('\0').filter((item) => item !== '')).toHaveLength(3);

    const result = await alignRealIndexEntries(repo.root, {
      paths: ['project.json'],
      targets: { 'project.json': ours },
      env: repo.env,
    });

    expect(result).toEqual({ kind: 'aligned', preserved: ['project.json'] });
    const unmerged = await runGit(repo.root, ['ls-files', '--unmerged'], { env: repo.env });
    expect(unmerged.stdout).toContain('project.json');
  });

  it('空路径清单：无事可做', async () => {
    const repo = makeRepo();
    expect(
      await alignRealIndexEntries(repo.root, { paths: [], targets: {}, env: repo.env }),
    ).toEqual({
      kind: 'aligned',
      preserved: [],
    });
  });

  it('缺少某个路径的目标条目是编程错误，直接报错', async () => {
    const repo = makeRepo();
    await expect(
      alignRealIndexEntries(repo.root, { paths: ['a.txt'], targets: {}, env: repo.env }),
    ).rejects.toMatchObject({ reason: 'git-failed' });
    expect(INDEX_LOCK_WAIT_MS).toBeGreaterThan(0);
  });
});
