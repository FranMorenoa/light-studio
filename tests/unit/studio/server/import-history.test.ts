/**
 * 自动记录正式历史的回归（W16 F1-02 Stage B 返修，用户拍板「自动记录」）。
 *
 * 固定口径：
 * - 成功导入只追加一笔提交，实际改动只有 `content/assets.json`；HEAD 里能解析本次
 *   导入的素材 ID；工作目录、暂存区、HEAD 对索引三方一致。
 * - 重复导入不产生空提交。
 * - 校验失败不写索引、不提交。
 * - 用户既有暂存不被夹带；提交后暂存区仍保留用户自己的改动。
 * - 同路径存在但未跟踪的用户文件：提前拒绝，不纳入历史、字节不动。
 * - HEAD 已更新但真实 index 刷新失败：接口报 env、不回滚已提交内容、留下待对齐
 *   标记；故障解除后重导自愈（不需要用户手敲 Git）。
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as runModule from '../../../../packages/git-service/src/run.js';

import {
  applyImport,
  type ImportApplyValue,
  type ImportDeps,
  type ImportResult,
} from '../../../../apps/studio/src/server/import.js';
import { TestScene } from '../../../support/scene.js';
import {
  freshDir,
  gitChangedPaths,
  gitCommitCount,
  gitHead,
  gitShow,
  gitStagedPaths,
  initGitRepo,
  makePng,
  TYPICAL_FIXTURE,
} from './helpers.js';

/**
 * 受控注入（本文件专用）：
 * - 刷新失败：**持续**模拟真实 index 在 HEAD 更新后被他人锁住——条件写入定位 index
 *   路径时（`rev-parse --git-path index`）写真实 `.git/index.lock`，锁从此真实存在，
 *   产品的持锁获取与有界重试全部撞同一把锁，且产品从未持有它、不删它；
 * - 锁窗口内持锁方动作（第五轮）：同一定位点写锁后，由异步「持锁方」在产品的锁等待
 *   窗口内真实完成「改 assets.json → git add 暂存 → 工作目录恢复原字节」，复现
 *   「第一次遇锁 → 持锁方完成新暂存 → 产品下一次尝试」的真实时序；
 * - 外部 HEAD 变化：在 CAS 之前真实提交一笔 external，让 update-ref 的旧值失配；
 * - 预检后同路径变化（TOCTOU）：第二次 `rev-parse --show-toplevel`（第二次预检）
 *   时改写 `content/assets.json`，模拟复制/派生期间第三方写入。
 * 四者默认关闭，只影响本文件的用例。
 */
const refreshInjection = vi.hoisted(() => ({ active: false }));
const holderInjection = vi.hoisted(() => ({
  active: false,
  armed: true,
  file: '',
  userText: '',
  stage: true,
  pin: 'index-path',
}));
const externalHeadInjection = vi.hoisted(() => ({ active: false, armed: true }));
const toctouInjection = vi.hoisted(() => ({ active: false, calls: 0, file: '' }));
vi.mock('../../../../packages/git-service/src/run.js', async (importOriginal) => {
  const actual = await importOriginal<typeof runModule>();
  const guardedRunGit = async (...args: Parameters<typeof actual.runGit>) => {
    const isIndexPathProbe =
      args[1][0] === 'rev-parse' &&
      args[1].includes('--git-path') &&
      args[1][args[1].length - 1] === 'index';
    if (refreshInjection.active && isIndexPathProbe) {
      // 锁文件真实落盘并保留：产品的持锁获取与有界重试每次都撞同一把锁。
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
      void (async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        await rm(lockFile, { force: true });
      })();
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
      // 用 git 自己的 update-index 暂存，原子改名安装并随之释放锁。产品的下一次
      // 持锁获取（写入前验证）面对的必然是「预期旧值已被换成用户暂存版本」的 index；
      // 工作目录恢复原字节（改动只留在暂存区）。
      holderInjection.armed = false;
      const root = args[0];
      const lockFile = join(root, '.git', 'index.lock');
      const indexFile = join(root, '.git', 'index');
      const original = await readFile(holderInjection.file);
      await writeFile(holderInjection.file, holderInjection.userText, 'utf8');
      const shadow = await readFile(indexFile);
      await writeFile(lockFile, shadow);
      execFileSync('git', ['update-index', '--add', '--', 'content/assets.json'], {
        cwd: root,
        env: { ...process.env, GIT_INDEX_FILE: lockFile },
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      await rename(lockFile, indexFile);
      await writeFile(holderInjection.file, original);
    }
    if (
      externalHeadInjection.active &&
      externalHeadInjection.armed &&
      args[1][0] === 'update-ref'
    ) {
      externalHeadInjection.armed = false;
      execFileSync('git', ['commit', '--quiet', '--allow-empty', '-m', 'external commit'], {
        cwd: args[0],
      });
    }
    if (
      toctouInjection.active &&
      args[1][0] === 'rev-parse' &&
      args[1].includes('--show-toplevel')
    ) {
      toctouInjection.calls += 1;
      if (toctouInjection.calls === 2) {
        await writeFile(toctouInjection.file, '[\n  {"user":"changed-during-apply"}\n]\n', 'utf8');
      }
    }
    return actual.runGit(...args);
  };
  return { ...actual, runGit: guardedRunGit };
});

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };
const roots: string[] = [];
let scene = new TestScene();

beforeEach(() => {
  scene = new TestScene();
});

/** r111：整个用例纳入场景；超时后先 drain，确认退出才删仓外唯一根。 */
function trackedIt(name: string, fn: () => Promise<void>): void {
  it(name, () => scene.track(fn()));
}

async function makeV2Root(name: string): Promise<string> {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  await writeProjectV2(root, {
    schemaVersion: 2,
    site: {
      name,
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: LEGACY_FAMILY,
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': {} },
  });
  initGitRepo(root);
  roots.push(root);
  return root;
}

async function photo(name: string, fill: number): Promise<{ dir: string; file: string }> {
  const dir = await freshDir(name);
  const file = join(dir, 'photo.png');
  await writeFile(file, makePng(10, 8, fill));
  return { dir, file };
}

function makeDeps(): ImportDeps {
  let counter = 0;
  return {
    appVersion: '0.0.0-test',
    now: () => new Date('2026-11-20T00:00:00.000Z'),
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9EX${String(counter).padStart(3, '0')}`.slice(0, 26);
    },
    onFilesWritten: () => undefined,
  };
}

function expectOk(result: ImportResult<ImportApplyValue>): ImportApplyValue {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('unreachable: expected success');
  return result.value;
}

async function originalNames(root: string): Promise<string[]> {
  try {
    return (await readdir(join(root, 'assets', 'originals'))).sort();
  } catch {
    return [];
  }
}

afterEach(async () => {
  const drained = await scene.drain(5_000);
  refreshInjection.active = false;
  holderInjection.active = false;
  holderInjection.armed = true;
  holderInjection.file = '';
  holderInjection.userText = '';
  holderInjection.stage = true;
  holderInjection.pin = 'index-path';
  externalHeadInjection.active = false;
  externalHeadInjection.armed = true;
  toctouInjection.active = false;
  toctouInjection.calls = 0;
  toctouInjection.file = '';
  if (!drained) {
    console.error(
      `[r111] import-history: 保留现场（active=${String(scene.activeCount)}，` +
        `roots=${String(roots.length)}）；在飞导入未退出，不删除目录。`,
    );
    return;
  }
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('导入自动记录', () => {
  trackedIt('成功导入：一笔提交、只改 assets.json、HEAD 可解析本次素材', async () => {
    const root = await makeV2Root('import-history-ok');
    const source = await photo('import-history-ok-photo', 44);
    const commitsBefore = gitCommitCount(root);
    const assetsBefore = JSON.parse(
      await readFile(join(root, 'content', 'assets.json'), 'utf8'),
    ) as unknown[];

    const result = expectOk(
      await applyImport(root, { directory: source.dir, files: [source.file] }, makeDeps()),
    );
    expect(result.imported).toHaveLength(1);
    expect(result.imported[0]?.workId).toBeNull();

    expect(gitCommitCount(root)).toBe(commitsBefore + 1);
    expect(gitChangedPaths(root)).toEqual(['content/assets.json']);
    expect(gitStagedPaths(root)).toEqual([]);
    // 工作目录、暂存区、HEAD 三方一致：成功导入不留下幻影暂存。
    expect(
      execFileSync('git', ['status', '--porcelain', '--', 'content/assets.json'], {
        cwd: root,
        encoding: 'utf8',
      }),
    ).toBe('');
    const headAssets = JSON.parse(gitShow(root, 'HEAD:content/assets.json')) as {
      id: string;
    }[];
    expect(headAssets).toHaveLength(assetsBefore.length + 1);
    expect(headAssets.map((entry) => entry.id)).toContain(result.imported[0]?.assetId);
  });

  trackedIt('重复导入：不写索引、不产生空提交', async () => {
    const root = await makeV2Root('import-history-dup');
    const source = await photo('import-history-dup-photo', 55);
    expectOk(await applyImport(root, { directory: source.dir, files: [source.file] }, makeDeps()));
    const commitsAfterFirst = gitCommitCount(root);
    const assetsAfterFirst = await readFile(join(root, 'content', 'assets.json'));

    const duplicate = expectOk(
      await applyImport(root, { directory: source.dir, files: [source.file] }, makeDeps()),
    );
    expect(duplicate.imported).toEqual([]);
    expect(duplicate.skipped).toEqual([{ path: source.file, reason: 'duplicate' }]);
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(assetsAfterFirst);
    expect(gitCommitCount(root)).toBe(commitsAfterFirst);
  });

  trackedIt('校验失败：索引与历史都不动（坏原件拒绝）', async () => {
    const root = await makeV2Root('import-history-fail');
    const source = await photo('import-history-fail-photo', 66);
    const first = expectOk(
      await applyImport(root, { directory: source.dir, files: [source.file] }, makeDeps()),
    );
    const entry = first.imported[0]!;
    const commitsAfterFirst = gitCommitCount(root);
    const indexBefore = await readFile(join(root, 'content', 'assets.json'));
    const original = join(root, ...entry.originalPath.split('/'));
    await writeFile(original, Buffer.from('corrupted-after-first-import'));

    const failed = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    expect(failed).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: entry.originalPath },
    });
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(indexBefore);
    expect(gitCommitCount(root)).toBe(commitsAfterFirst);
  });

  trackedIt('用户既有暂存不进入自动记录，提交后仍保留在暂存区', async () => {
    const root = await makeV2Root('import-history-staged');
    const source = await photo('import-history-staged-photo', 77);
    const projectBefore = await readFile(join(root, 'project.json'), 'utf8');
    // 在项目文档末尾加一个空行并暂存；导入不应把它带进历史。
    await writeFile(join(root, 'project.json'), `${projectBefore}\n`, 'utf8');
    execFileSync('git', ['add', '--', 'project.json'], { cwd: root });
    expect(gitStagedPaths(root)).toEqual(['project.json']);

    expectOk(await applyImport(root, { directory: source.dir, files: [source.file] }, makeDeps()));

    expect(gitChangedPaths(root)).toEqual(['content/assets.json']);
    expect(gitStagedPaths(root)).toEqual(['project.json']);
    expect(gitShow(root, 'HEAD:project.json')).toBe(projectBefore);
  });

  trackedIt('assets.json 自身已暂存：拒绝、不覆盖用户字节、零写入零提交', async () => {
    const root = await makeV2Root('import-history-assets-staged');
    const source = await photo('import-history-assets-staged-photo', 88);
    const assetsFile = join(root, 'content', 'assets.json');
    const userBytes = Buffer.from('[\n  {"user":"staged"}\n]\n', 'utf8');
    await writeFile(assetsFile, userBytes);
    execFileSync('git', ['add', '--', 'content/assets.json'], { cwd: root });
    const headBefore = gitHead(root);
    const commitsBefore = gitCommitCount(root);
    const originalsBefore = await originalNames(root);

    const result = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/assets.json' },
    });
    expect(await readFile(assetsFile)).toEqual(userBytes);
    expect(gitHead(root)).toBe(headBefore);
    expect(gitCommitCount(root)).toBe(commitsBefore);
    expect(gitStagedPaths(root)).toEqual(['content/assets.json']);
    expect(await originalNames(root)).toEqual(originalsBefore);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  trackedIt('assets.json 仅工作目录有改动：拒绝、保留用户字节、零写入零提交', async () => {
    const root = await makeV2Root('import-history-assets-unstaged');
    const source = await photo('import-history-assets-unstaged-photo', 89);
    const assetsFile = join(root, 'content', 'assets.json');
    const userBytes = Buffer.from('[\n  {"user":"worktree"}\n]\n', 'utf8');
    await writeFile(assetsFile, userBytes);
    const headBefore = gitHead(root);
    const commitsBefore = gitCommitCount(root);
    const originalsBefore = await originalNames(root);

    const result = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/assets.json' },
    });
    expect(await readFile(assetsFile)).toEqual(userBytes);
    expect(gitHead(root)).toBe(headBefore);
    expect(gitCommitCount(root)).toBe(commitsBefore);
    expect(gitStagedPaths(root)).toEqual([]);
    expect(await originalNames(root)).toEqual(originalsBefore);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  trackedIt(
    '站点没有自己的 .git（上级目录是仓库）：提前拒绝，父仓 HEAD/暂存/文件不变',
    async () => {
      const parent = await freshDir('import-history-parent');
      await writeFile(join(parent, 'README.txt'), 'parent\n', 'utf8');
      initGitRepo(parent);
      const child = join(parent, 'site');
      for (const entry of await readdir(TYPICAL_FIXTURE)) {
        await cp(join(TYPICAL_FIXTURE, entry), join(child, entry), { recursive: true });
      }
      await writeProjectV2(child, {
        schemaVersion: 2,
        site: {
          name: 'parent-child',
          author: 'test',
          sourceLocale: 'zh-CN',
          locales: ['zh-CN'],
          styleFamily: LEGACY_FAMILY,
          favicon: null,
          footer: { 'zh-CN': '' },
          basePath: '',
        },
        settings: { params: { enabled: true } },
        navigation: [],
        addresses: { 'zh-CN': {} },
      });
      const source = await photo('import-history-parent-photo', 90);
      const parentHeadBefore = execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: parent,
        encoding: 'utf8',
      }).trim();
      const parentStatusBefore = execFileSync('git', ['status', '--porcelain'], {
        cwd: parent,
        encoding: 'utf8',
      });
      const parentTrackedBefore = execFileSync('git', ['ls-files', '--stage'], {
        cwd: parent,
        encoding: 'utf8',
      });
      const assetsBefore = await readFile(join(child, 'content', 'assets.json'));
      const originalsBefore = await originalNames(child);

      const result = await applyImport(
        child,
        { directory: source.dir, files: [source.file] },
        makeDeps(),
      );
      expect(result).toMatchObject({ ok: false, errorKind: 'env' });
      expect(existsSync(join(child, '.git'))).toBe(false);
      expect(
        execFileSync('git', ['rev-parse', 'HEAD'], { cwd: parent, encoding: 'utf8' }).trim(),
      ).toBe(parentHeadBefore);
      expect(
        execFileSync('git', ['status', '--porcelain'], { cwd: parent, encoding: 'utf8' }),
      ).toBe(parentStatusBefore);
      expect(execFileSync('git', ['ls-files', '--stage'], { cwd: parent, encoding: 'utf8' })).toBe(
        parentTrackedBefore,
      );
      expect(await readFile(join(child, 'content', 'assets.json'))).toEqual(assetsBefore);
      expect(await originalNames(child)).toEqual(originalsBefore);
      expect(existsSync(join(child, '.lock'))).toBe(false);
    },
  );

  trackedIt('真实 index 已被他人锁住：HEAD 更新前拒绝，不删锁、零写入零提交', async () => {
    const root = await makeV2Root('import-history-index-lock');
    const source = await photo('import-history-index-lock-photo', 91);
    const lockFile = join(root, '.git', 'index.lock');
    await writeFile(lockFile, 'external git index lock\n', 'utf8');
    const headBefore = gitHead(root);
    const commitsBefore = gitCommitCount(root);
    const assetsBefore = await readFile(join(root, 'content', 'assets.json'));
    const originalsBefore = await originalNames(root);

    const result = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    expect(result).toMatchObject({ ok: false, errorKind: 'env' });
    expect(gitHead(root)).toBe(headBefore);
    expect(gitCommitCount(root)).toBe(commitsBefore);
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(assetsBefore);
    expect(await originalNames(root)).toEqual(originalsBefore);
    expect(await readFile(lockFile, 'utf8')).toBe('external git index lock\n');
    expect(existsSync(join(root, '.lock'))).toBe(false);
    expect(existsSync(join(root, '.txn'))).toBe(false);
  });

  trackedIt(
    'assets.json 存在但未被 Git 跟踪：提前拒绝，用户文件、索引、暂存、历史均不动',
    async () => {
      const root = await makeV2Root('import-history-untracked');
      const assetsFile = join(root, 'content', 'assets.json');
      // 造出「HEAD/index 都没有该路径、工作目录有用户文件」的形态。
      execFileSync('git', ['rm', '--cached', '--quiet', 'content/assets.json'], { cwd: root });
      execFileSync('git', ['commit', '-q', '-m', 'test: untrack assets index'], { cwd: root });
      const userBytes = Buffer.from('[\n  {"user":"untracked-own-file"}\n]\n', 'utf8');
      await writeFile(assetsFile, userBytes);
      const source = await photo('import-history-untracked-photo', 94);
      const headBefore = gitHead(root);
      const commitsBefore = gitCommitCount(root);
      const originalsBefore = await originalNames(root);
      const headPathsBefore = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], {
        cwd: root,
        encoding: 'utf8',
      });

      const result = await applyImport(
        root,
        { directory: source.dir, files: [source.file] },
        makeDeps(),
      );
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/assets.json' },
      });
      // 用户文件原样保留；没有被当空表改写，也没有被顺手纳入历史。
      expect(await readFile(assetsFile)).toEqual(userBytes);
      expect(gitHead(root)).toBe(headBefore);
      expect(gitCommitCount(root)).toBe(commitsBefore);
      expect(gitStagedPaths(root)).toEqual([]);
      expect(
        execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], {
          cwd: root,
          encoding: 'utf8',
        }),
      ).toBe(headPathsBefore);
      expect(await originalNames(root)).toEqual(originalsBefore);
      expect(existsSync(join(root, '.lock'))).toBe(false);
    },
  );

  trackedIt('预检后同路径发生变化（TOCTOU）：第二次预检拒绝，不覆盖用户字节、零提交', async () => {
    const root = await makeV2Root('import-history-toctou');
    const source = await photo('import-history-toctou-photo', 95);
    const assetsFile = join(root, 'content', 'assets.json');
    const headBefore = gitHead(root);
    const commitsBefore = gitCommitCount(root);
    toctouInjection.active = true;
    toctouInjection.calls = 0;
    toctouInjection.file = assetsFile;
    expect(toctouInjection.calls).toBe(0);

    const result = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    toctouInjection.active = false;
    expect(toctouInjection.calls).toBe(2);
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/assets.json' },
    });
    // 第三方字节保留；没有提交、没有幻影暂存、HEAD 不动。
    expect(await readFile(assetsFile, 'utf8')).toBe('[\n  {"user":"changed-during-apply"}\n]\n');
    expect(gitHead(root)).toBe(headBefore);
    expect(gitCommitCount(root)).toBe(commitsBefore);
    expect(gitStagedPaths(root)).toEqual([]);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  trackedIt(
    'HEAD 更新后真实 index 刷新失败：接口报 env、不回滚已提交内容、留下待对齐标记；解除锁后重导自愈',
    async () => {
      const root = await makeV2Root('import-history-post-head');
      const source = await photo('import-history-post-head-photo', 92);
      const assetsBefore = await readFile(join(root, 'content', 'assets.json'), 'utf8');
      const headBefore = gitHead(root);
      const commitsBefore = gitCommitCount(root);
      refreshInjection.active = true;
      const result = await applyImport(
        root,
        { directory: source.dir, files: [source.file] },
        makeDeps(),
      );
      refreshInjection.active = false;

      // 不是普通成功：接口报 env（历史已记录但暂存区无法安全对齐）。
      expect(result).toMatchObject({ ok: false, errorKind: 'env' });
      const headAfterFailure = gitHead(root);
      expect(headAfterFailure).not.toBe(headBefore);
      expect(gitCommitCount(root)).toBe(commitsBefore + 1);
      // 不回滚：工作目录与 HEAD 都保留本次导入后的索引，两者逐字节一致。
      const worktreeAssets = await readFile(join(root, 'content', 'assets.json'), 'utf8');
      expect(worktreeAssets).not.toBe(assetsBefore);
      expect(gitShow(root, 'HEAD:content/assets.json')).toBe(worktreeAssets);
      // 失败点保留：真实 index 未刷新（暂存区显示删除），外部锁原样不动。
      expect(gitStagedPaths(root)).toContain('content/assets.json');
      expect(await readFile(join(root, '.git', 'index.lock'), 'utf8')).toBe('external index lock');
      // 待对齐标记指向已提交的 HEAD，并记录提交前 index 快照（v2）。
      const marker = JSON.parse(
        await readFile(join(root, '.txn', 'studio-import-pending.json'), 'utf8'),
      ) as {
        version: number;
        commitId: string;
        path: string;
        indexBefore: { mode: string; blob: string } | null;
      };
      expect(marker).toMatchObject({
        commitId: headAfterFailure,
        path: 'content/assets.json',
        version: 2,
      });
      expect(marker.indexBefore).toMatchObject({ mode: '100644' });
      expect(marker.indexBefore?.blob).toMatch(/^[0-9a-f]{40}$/);
      expect(existsSync(join(root, '.lock'))).toBe(false);

      // 故障解除：锁由外部持有方移除（不是产品删的），重导在预检开头自愈。
      await rm(join(root, '.git', 'index.lock'));
      const retried = expectOk(
        await applyImport(root, { directory: source.dir, files: [source.file] }, makeDeps()),
      );
      expect(retried.imported).toEqual([]);
      expect(retried.skipped).toEqual([{ path: source.file, reason: 'duplicate' }]);
      // 自愈只对齐暂存区，不新建提交、不改 HEAD 与工作目录。
      expect(gitHead(root)).toBe(headAfterFailure);
      expect(gitCommitCount(root)).toBe(commitsBefore + 1);
      expect(gitStagedPaths(root)).toEqual([]);
      expect(await readFile(join(root, 'content', 'assets.json'), 'utf8')).toBe(worktreeAssets);
      expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(false);
      expect(existsSync(join(root, '.lock'))).toBe(false);
    },
  );

  trackedIt('外部 HEAD 变化：回滚本次索引、保留外部提交、不重置 HEAD', async () => {
    const root = await makeV2Root('import-history-external-head');
    const source = await photo('import-history-external-head-photo', 93);
    const assetsBefore = await readFile(join(root, 'content', 'assets.json'));
    const headBefore = gitHead(root);
    const commitsBefore = gitCommitCount(root);
    externalHeadInjection.active = true;
    const result = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    externalHeadInjection.active = false;

    expect(result).toMatchObject({ ok: false, errorKind: 'env' });
    const headAfter = gitHead(root);
    expect(headAfter).not.toBe(headBefore);
    expect(gitCommitCount(root)).toBe(commitsBefore + 1);
    // 外部提交（allow-empty）仍是 HEAD；本次导入没有落进历史，工作区索引回到导入前。
    expect(gitShow(root, `${headAfter}:content/assets.json`)).toBe(assetsBefore.toString('utf8'));
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(assetsBefore);
    expect(gitStagedPaths(root)).toEqual([]);
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  async function makePending(root: string, source: { dir: string; file: string }): Promise<string> {
    refreshInjection.active = true;
    const first = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    refreshInjection.active = false;
    expect(first).toMatchObject({ ok: false, errorKind: 'env' });
    const pendingHead = gitHead(root);
    expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(true);
    // 故障解除：锁由它自己的持有方移除（不是产品删的）。
    await rm(join(root, '.git', 'index.lock'));
    return pendingHead;
  }

  trackedIt('待对齐期间用户只暂存同一素材索引：重导保留用户版本并报冲突', async () => {
    const root = await makeV2Root('import-history-pending-user-stage');
    const source = await photo('import-history-pending-user-stage-photo', 96);
    const pendingHead = await makePending(root, source);
    const commitsBefore = gitCommitCount(root);
    const assetsFile = join(root, 'content', 'assets.json');
    const headText = gitShow(root, 'HEAD:content/assets.json');
    const userAssets = JSON.parse(headText) as { title?: string }[];
    userAssets[0]!.title = '用户暂存标题';
    const userText = `${JSON.stringify(userAssets, null, 2)}\n`;
    await writeFile(assetsFile, userText, 'utf8');
    execFileSync('git', ['add', '--', 'content/assets.json'], { cwd: root });
    await writeFile(assetsFile, headText, 'utf8');
    expect(gitShow(root, ':content/assets.json')).toBe(userText);

    const retried = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    // 不允许「先对齐再检查」：用户暂存版本必须原样保留，现场与标记都不动。
    expect(retried).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/assets.json' },
    });
    expect(gitShow(root, ':content/assets.json')).toBe(userText);
    expect(await readFile(assetsFile, 'utf8')).toBe(headText);
    expect(gitHead(root)).toBe(pendingHead);
    expect(gitCommitCount(root)).toBe(commitsBefore);
    expect(gitStagedPaths(root)).toEqual(['content/assets.json']);
    expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(true);
    expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  trackedIt(
    '收尾锁窗口内持锁方暂存同路径新版本：不覆盖用户版本、报 env 留标记；撤销后重试安全自愈（D-239）',
    async () => {
      const root = await makeV2Root('import-history-finalize-window-stage');
      const source = await photo('import-history-finalize-window-stage-photo', 88);
      const headBefore = gitHead(root);
      const commitsBefore = gitCommitCount(root);
      const assetsFile = join(root, 'content', 'assets.json');
      const headText = gitShow(root, 'HEAD:content/assets.json');
      const userAssets = JSON.parse(headText) as { title?: string }[];
      userAssets[0]!.title = '收尾窗口内暂存的标题';
      const userText = `${JSON.stringify(userAssets, null, 2)}\n`;
      holderInjection.active = true;
      holderInjection.file = assetsFile;
      holderInjection.userText = userText;
      const result = await applyImport(
        root,
        { directory: source.dir, files: [source.file] },
        makeDeps(),
      );
      holderInjection.active = false;

      // 不是成功：提交已落 HEAD，但条件写入在写入前发现预期旧值不成立，不覆盖。
      expect(result).toMatchObject({ ok: false, errorKind: 'env' });
      const headAfter = gitHead(root);
      expect(headAfter).not.toBe(headBefore);
      expect(gitCommitCount(root)).toBe(commitsBefore + 1);
      // 锁窗口内完成的用户暂存逐字节保留；HEAD 是导入版本。
      expect(gitShow(root, ':content/assets.json')).toBe(userText);
      // 工作目录保持本次导入写入的版本（=HEAD 字节）：持锁方只动暂存区，
      // 恢复的是它动作时的工作目录字节（产品在提交前已把导入版本写入工作目录）。
      expect(await readFile(assetsFile, 'utf8')).toBe(
        gitShow(root, `${headAfter}:content/assets.json`),
      );
      expect(gitShow(root, `${headAfter}:content/assets.json`)).not.toBe(userText);
      // 待对齐标记（v2）带提交前 index 快照；产品自己的锁已释放；站点锁未动。
      const marker = JSON.parse(
        await readFile(join(root, '.txn', 'studio-import-pending.json'), 'utf8'),
      ) as {
        version: number;
        commitId: string;
        path: string;
        indexBefore: { mode: string; blob: string } | null;
      };
      expect(marker).toMatchObject({
        version: 2,
        commitId: headAfter,
        path: 'content/assets.json',
      });
      expect(marker.indexBefore).toMatchObject({ mode: '100644' });
      expect(marker.indexBefore?.blob).toMatch(/^[0-9a-f]{40}$/);
      expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
      expect(existsSync(join(root, '.lock'))).toBe(false);

      // 不撤销用户暂存就重试：预检在恢复入口显式阻断，现场与标记一字不动。
      const blocked = await applyImport(
        root,
        { directory: source.dir, files: [source.file] },
        makeDeps(),
      );
      expect(blocked).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/assets.json' },
      });
      expect(gitShow(root, ':content/assets.json')).toBe(userText);
      expect(gitHead(root)).toBe(headAfter);
      expect(gitCommitCount(root)).toBe(commitsBefore + 1);
      expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(true);

      // 用户撤销自己的暂存（索引回到已对齐状态）后重试：安全自愈，零新提交。
      execFileSync('git', ['restore', '--staged', 'content/assets.json'], { cwd: root });
      const healed = expectOk(
        await applyImport(root, { directory: source.dir, files: [source.file] }, makeDeps()),
      );
      expect(healed.imported).toEqual([]);
      expect(healed.skipped).toEqual([{ path: source.file, reason: 'duplicate' }]);
      expect(gitHead(root)).toBe(headAfter);
      expect(gitCommitCount(root)).toBe(commitsBefore + 1);
      expect(gitStagedPaths(root)).toEqual([]);
      expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(false);
      expect(existsSync(join(root, '.lock'))).toBe(false);
    },
  );

  trackedIt(
    '恢复对齐锁窗口内持锁方暂存同路径新版本：阻断、用户版本与标记保留（D-239）',
    async () => {
      const root = await makeV2Root('import-history-align-window-stage');
      const source = await photo('import-history-align-window-stage-photo', 89);
      const pendingHead = await makePending(root, source);
      const commitsBefore = gitCommitCount(root);
      const assetsFile = join(root, 'content', 'assets.json');
      const headText = gitShow(root, 'HEAD:content/assets.json');
      const userAssets = JSON.parse(headText) as { title?: string }[];
      userAssets[0]!.title = '恢复窗口内暂存的标题';
      const userText = `${JSON.stringify(userAssets, null, 2)}\n`;
      holderInjection.active = true;
      holderInjection.file = assetsFile;
      holderInjection.userText = userText;
      // 在对齐的锁外最后一道检查（工作目录 hash-object）处同步完成持锁方暂存：
      // 锁外前置全部通过之后、条件写入的持锁验证之前，同一路径被换成用户版本。
      holderInjection.pin = 'hash-object';
      const retried = await applyImport(
        root,
        { directory: source.dir, files: [source.file] },
        makeDeps(),
      );
      holderInjection.active = false;

      // 恢复对齐在真正写入前发现预期旧值（遗留条目）已不成立：显式阻断。
      expect(retried).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/assets.json' },
      });
      // 锁窗口内完成的用户暂存逐字节保留；HEAD、提交数、待对齐标记未动。
      expect(gitShow(root, ':content/assets.json')).toBe(userText);
      expect(await readFile(assetsFile, 'utf8')).toBe(headText);
      expect(gitHead(root)).toBe(pendingHead);
      expect(gitCommitCount(root)).toBe(commitsBefore);
      expect(gitStagedPaths(root)).toEqual(['content/assets.json']);
      expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(true);
      expect(existsSync(join(root, '.git', 'index.lock'))).toBe(false);
      expect(existsSync(join(root, '.lock'))).toBe(false);
    },
  );

  trackedIt('待对齐期间仅工作目录修改：保留用户字节、重导阻断、标记保留', async () => {
    const root = await makeV2Root('import-history-pending-worktree');
    const source = await photo('import-history-pending-worktree-photo', 97);
    const pendingHead = await makePending(root, source);
    const assetsFile = join(root, 'content', 'assets.json');
    const headText = gitShow(root, 'HEAD:content/assets.json');
    const userBytes = `${headText}\n`;
    await writeFile(assetsFile, userBytes, 'utf8');

    const retried = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    expect(retried).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/assets.json' },
    });
    expect(await readFile(assetsFile, 'utf8')).toBe(userBytes);
    expect(gitHead(root)).toBe(pendingHead);
    expect(gitStagedPaths(root)).toEqual(['content/assets.json']);
    expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(true);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  trackedIt('待对齐期间其他路径已暂存：自愈并成功，其他暂存原样保留', async () => {
    const root = await makeV2Root('import-history-pending-other-stage');
    const source = await photo('import-history-pending-other-stage-photo', 98);
    const pendingHead = await makePending(root, source);
    const projectFile = join(root, 'project.json');
    await writeFile(projectFile, `${await readFile(projectFile, 'utf8')}\n`, 'utf8');
    execFileSync('git', ['add', '--', 'project.json'], { cwd: root });

    const retried = expectOk(
      await applyImport(root, { directory: source.dir, files: [source.file] }, makeDeps()),
    );
    expect(retried.imported).toEqual([]);
    expect(retried.skipped).toEqual([{ path: source.file, reason: 'duplicate' }]);
    expect(gitHead(root)).toBe(pendingHead);
    expect(gitStagedPaths(root)).toEqual(['project.json']);
    expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  trackedIt('待对齐期间外部 HEAD 前进且目标路径未变：对齐到新 HEAD，外部提交保留', async () => {
    const root = await makeV2Root('import-history-pending-external-advance');
    const source = await photo('import-history-pending-external-advance-photo', 99);
    const pendingHead = await makePending(root, source);
    const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    const externalHead = execFileSync(
      'git',
      ['commit-tree', tree, '-p', pendingHead, '-m', 'external: advance head'],
      { cwd: root, encoding: 'utf8' },
    ).trim();
    execFileSync('git', ['update-ref', 'HEAD', externalHead], { cwd: root });
    const commitsAfterExternal = gitCommitCount(root);

    const retried = expectOk(
      await applyImport(root, { directory: source.dir, files: [source.file] }, makeDeps()),
    );
    expect(retried.imported).toEqual([]);
    expect(retried.skipped).toEqual([{ path: source.file, reason: 'duplicate' }]);
    expect(gitHead(root)).toBe(externalHead);
    expect(gitCommitCount(root)).toBe(commitsAfterExternal);
    expect(gitStagedPaths(root)).toEqual([]);
    expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  trackedIt('待对齐期间外部 HEAD 改过目标路径：阻断并保留外部提交与现场', async () => {
    const root = await makeV2Root('import-history-pending-external-path');
    const source = await photo('import-history-pending-external-path-photo', 100);
    const pendingHead = await makePending(root, source);
    const assetsFile = join(root, 'content', 'assets.json');
    const importedText = gitShow(root, 'HEAD:content/assets.json');
    const externalText = importedText.replace('山径 01', '外部提交标题');
    expect(externalText).not.toBe(importedText);
    const tempIndex = join(root, '.txn', 'external-index');
    const env = { ...process.env, GIT_INDEX_FILE: tempIndex };
    const gitWithIndex = (...args: string[]): string =>
      execFileSync('git', args, { cwd: root, encoding: 'utf8', env });
    gitWithIndex('read-tree', 'HEAD');
    await writeFile(assetsFile, externalText, 'utf8');
    gitWithIndex('add', '--', 'content/assets.json');
    const tree = gitWithIndex('write-tree').trim();
    const externalHead = gitWithIndex(
      'commit-tree',
      tree,
      '-p',
      pendingHead,
      '-m',
      'external: change assets',
    ).trim();
    execFileSync('git', ['update-ref', 'HEAD', externalHead], { cwd: root });
    // 外部提交来自别处：真实 index 仍是遗留状态，工作目录恢复为导入版本。
    await writeFile(assetsFile, importedText, 'utf8');

    const retried = await applyImport(
      root,
      { directory: source.dir, files: [source.file] },
      makeDeps(),
    );
    expect(retried).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/assets.json' },
    });
    expect(gitHead(root)).toBe(externalHead);
    expect(gitShow(root, 'HEAD:content/assets.json')).toBe(externalText);
    expect(await readFile(assetsFile, 'utf8')).toBe(importedText);
    expect(gitStagedPaths(root)).toEqual(['content/assets.json']);
    expect(existsSync(join(root, '.txn', 'studio-import-pending.json'))).toBe(true);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });
});
