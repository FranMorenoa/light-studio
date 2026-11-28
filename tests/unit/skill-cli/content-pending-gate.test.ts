/**
 * 待对齐状态的 CLI 写命令前置门（W16 F1-02 第四轮，ADR-0084）。
 *
 * 场景：Studio 导入已经把提交落到 HEAD，但真实 index 还没对齐（`.txn/studio-import-pending.json`
 * 仍在）。此时用户不点导入重试，直接走 `content collection create` / `content work create`：
 *
 * - 首次导入（基线未跟踪 assets.json）：index 相对 HEAD 是 `D content/assets.json`。
 *   命令必须先自愈再写自己的文件，提交不得夹带这笔删除，HEAD 必须保留素材索引。
 * - 待对齐期间用户对同一路径做了暂存修改：命令必须在写任何文件之前退出 2，用户暂存、
 *   工作目录、HEAD、index 全部原样保留，标记不删。
 * - 没有标记时行为与既有回归完全一致（不多提交、不多写）。
 *
 * 这里用真实 Git 与真实 `main`，只通过临时 index 造出「HEAD 已更新、真实 index 未对齐」
 * 的现场（外部提交来自别处），不 mock 产品模块。
 */

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { canonicalJson, writeProjectV2 } from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import type { KernelDeps } from '../../../packages/skill-cli/src/index.js';
import { readPendingHistory, writePendingHistory } from '../../../packages/skill-cli/src/index.js';
import { makeOutsideRepoDir, TestScene } from '../../support/scene.js';
import { makeDeps, MINIMAL_FIXTURE } from './helpers.js';

const HOME = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';
const WORK_EXISTING = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';
const ASSET1 = '01JD8Q2W3X4Y5Z6A7B8C9D0E1F';
const ASSET2 = '01JD8Q2W3X4Y5Z6A7B8C9DAS02';
const C_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DCR01';
const ASSETS = 'content/assets.json';

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly errorKind?: string;
  readonly value?: Record<string, unknown>;
  readonly precondition?: { readonly reason: string; readonly path?: string };
}

let scene = new TestScene();
let idCounter = 0;

beforeEach(() => {
  scene = new TestScene();
});

function nextId(): string {
  idCounter += 1;
  return `01JD8Q2W3X4Y5Z6A7B8C9D0${String(idCounter).padStart(2, '0')}F`;
}

async function run(
  argv: readonly string[],
  root: string,
): Promise<{ code: number; envelope: Envelope; err: string }> {
  const task = (async () => {
    const made = makeDeps(root, { newId: () => nextId() });
    const deps: KernelDeps = made.deps;
    const code = await main([...argv], deps);
    return { code, envelope: JSON.parse(made.out.join('')) as Envelope, err: made.err.join('') };
  })();
  return scene.track(task);
}

/** 真实 git（只读查询加 `--no-optional-locks`，避免查询自身刷新 index）。 */
function git(args: readonly string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      [
        '--no-optional-locks',
        '-c',
        'user.name=psb-test',
        '-c',
        'user.email=psb@test.local',
        ...args,
      ],
      { cwd, windowsHide: true },
      (error, stdout) =>
        error === null ? resolve(String(stdout)) : reject(new Error(error.message)),
    );
  });
}

function v2Project(name: string): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name,
      author: '测试作者',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: LEGACY_FAMILY,
      favicon: null,
      footer: { 'zh-CN': '© 2026' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [{ pageId: HOME, label: { 'zh-CN': '首页' }, order: 0 }],
    addresses: { 'zh-CN': { [WORK_EXISTING]: 'morning', [HOME]: 'index' } },
  };
}

function prepareSite(name: string, trackedAssets: boolean): Promise<string> {
  return scene.track(prepareSiteInner(name, trackedAssets));
}

async function prepareSiteInner(name: string, trackedAssets: boolean): Promise<string> {
  const root = await makeOutsideRepoDir(`skill-cli-${name}`);
  scene.addRoot(root);
  for (const entry of await readdir(MINIMAL_FIXTURE)) {
    await cp(join(MINIMAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  await writeProjectV2(root, v2Project(name));
  await writeFile(
    join(root, 'content', 'collections.json'),
    canonicalJson([{ id: C_ROOT, parentId: null, name: '根合集', order: 0, workIds: [] }]),
  );
  await git(['init', '--quiet'], root);
  await git(['add', '-A'], root);
  if (!trackedAssets) {
    // 首次导入前的空站：内容索引存在但还没有被 Git 跟踪。
    await git(['rm', '--cached', '--quiet', '--', ASSETS], root);
  }
  await git(['commit', '--quiet', '-m', 'fixture baseline'], root);
  return root;
}

/** 读当前真实 index 对 assets.json 的条目（`null` = 未跟踪）。 */
async function readRealIndexEntry(root: string): Promise<{ mode: string; blob: string } | null> {
  const out = await git(['ls-files', '--stage', '--', ASSETS], root);
  const line = out.trim();
  if (line === '') return null;
  const [meta] = line.split('\t');
  const [mode, blob] = meta!.split(' ');
  return { mode: mode!, blob: blob! };
}

/**
 * 造出「导入已把提交落到 HEAD、真实 index 未对齐」的现场，并写 v2 待对齐标记。
 *
 * 提交内容 = 当前工作目录的 assets.json（在原有素材后追加 ASSET2）；提交对象通过临时
 * index 生成（外部提交来自别处），真实 index 保持提交前状态。
 */
function makePendingState(
  root: string,
  trackedAssets: boolean,
): Promise<{ pendingHead: string; oldEntry: { mode: string; blob: string } | null }> {
  return scene.track(makePendingStateInner(root, trackedAssets));
}

async function makePendingStateInner(
  root: string,
  trackedAssets: boolean,
): Promise<{ pendingHead: string; oldEntry: { mode: string; blob: string } | null }> {
  const oldEntry = trackedAssets ? await readRealIndexEntry(root) : null;
  const oldHead = (await git(['rev-parse', 'HEAD'], root)).trim();
  const assetsFile = join(root, ...ASSETS.split('/'));
  const assets = JSON.parse(await readFile(assetsFile, 'utf8')) as Record<string, unknown>[];
  const base = assets[0] as Record<string, unknown>;
  await writeFile(assetsFile, `${JSON.stringify([...assets, { ...base, id: ASSET2 }], null, 2)}\n`);

  const tempIndex = join(root, '.txn', 'pending-index');
  await mkdir(join(root, '.txn'), { recursive: true });
  const env = { ...process.env, GIT_INDEX_FILE: tempIndex };
  await new Promise<void>((resolve, reject) => {
    execFile('git', ['read-tree', oldHead], { cwd: root, env, windowsHide: true }, (error) =>
      error === null ? resolve() : reject(new Error(error.message)),
    );
  });
  await new Promise<void>((resolve, reject) => {
    execFile('git', ['add', '--', ASSETS], { cwd: root, env, windowsHide: true }, (error) =>
      error === null ? resolve() : reject(new Error(error.message)),
    );
  });
  const tree = (
    await new Promise<string>((resolve, reject) => {
      execFile('git', ['write-tree'], { cwd: root, env, windowsHide: true }, (error, stdout) =>
        error === null ? resolve(String(stdout)) : reject(new Error(error.message)),
      );
    })
  ).trim();
  const pendingHead = (
    await new Promise<string>((resolve, reject) => {
      execFile(
        'git',
        ['commit-tree', tree, '-p', oldHead, '-m', 'studio import: assets'],
        { cwd: root, env, windowsHide: true },
        (error, stdout) =>
          error === null ? resolve(String(stdout)) : reject(new Error(error.message)),
      );
    })
  ).trim();
  await git(['update-ref', 'HEAD', pendingHead], root);
  await writePendingHistory(root, { commitId: pendingHead, path: ASSETS, indexBefore: oldEntry });
  return { pendingHead, oldEntry };
}

/** 全树文件快照（相对 POSIX 路径 → base64；排除 `.git` 元数据）。 */
async function snapshotFiles(root: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) {
        out[relative(root, full).split(sep).join('/')] = (await readFile(full)).toString('base64');
      }
    }
  }
  await walk(root);
  return out;
}

async function commitCount(root: string): Promise<number> {
  return Number.parseInt((await git(['rev-list', '--count', 'HEAD'], root)).trim(), 10);
}

async function changedPaths(root: string, spec = 'HEAD'): Promise<string[]> {
  const out = await git(['show', '--name-only', '--format=', spec], root);
  return out
    .split(/\r?\n/)
    .filter((line) => line !== '')
    .sort();
}

afterEach(async () => {
  await scene.dispose('content-pending-gate');
  idCounter = 0;
});

describe('待对齐 CLI 门：首次导入残留删除', () => {
  it('合集创建先自愈再提交：新提交不含 assets.json 删除，HEAD 保留素材索引', async () => {
    const root = await prepareSite('pending-gate-d-collection', false);
    const { pendingHead, oldEntry } = await makePendingState(root, false);
    expect(oldEntry).toBeNull();
    expect((await git(['diff', '--cached', '--name-only'], root)).trim()).toBe(ASSETS);
    const commitsBefore = await commitCount(root);

    const created = await run(['content', 'collection', 'create', '--root', root], root);
    expect(created.code, created.err).toBe(0);
    expect(created.envelope).toMatchObject({ ok: true, exitCode: 0 });
    expect(await commitCount(root)).toBe(commitsBefore + 1);
    expect(await changedPaths(root)).toEqual(['content/collections.json']);
    const headAssets = JSON.parse(await git(['show', `HEAD:${ASSETS}`], root)) as { id: string }[];
    expect(headAssets.map((entry) => entry.id)).toContain(ASSET2);
    expect((await git(['diff', '--cached', '--name-only'], root)).trim()).toBe('');
    expect(await readPendingHistory(root)).toBeNull();
    expect(existsSync(join(root, '.lock'))).toBe(false);
    expect(pendingHead).not.toBe((await git(['rev-parse', 'HEAD'], root)).trim());
  });

  it('作品创建先自愈再提交：提交不含 assets.json 删除', async () => {
    const root = await prepareSite('pending-gate-d-work', false);
    await makePendingState(root, false);
    const commitsBefore = await commitCount(root);

    const created = await run(
      ['content', 'work', 'create', '--root', root, '--collection', C_ROOT, '--assets', ASSET1],
      root,
    );
    expect(created.code, created.err).toBe(0);
    expect(created.envelope).toMatchObject({ ok: true, exitCode: 0 });
    expect(await commitCount(root)).toBe(commitsBefore + 1);
    expect(await changedPaths(root)).not.toContain(ASSETS);
    const headAssets = JSON.parse(await git(['show', `HEAD:${ASSETS}`], root)) as { id: string }[];
    expect(headAssets.map((entry) => entry.id)).toContain(ASSET2);
    expect(await readPendingHistory(root)).toBeNull();
  });
});

describe('待对齐 CLI 门：用户暂存同路径', () => {
  it.each([
    ['collection', ['content', 'collection', 'create', '--root', 'ROOT']],
    [
      'work',
      ['content', 'work', 'create', '--root', 'ROOT', '--collection', C_ROOT, '--assets', ASSET1],
    ],
  ])('%s 创建在写文件前退出 2，用户暂存与现场原样保留', async (kind, template) => {
    const root = await prepareSite(`pending-gate-user-${kind}`, true);
    const { pendingHead } = await makePendingState(root, true);
    const assetsFile = join(root, ...ASSETS.split('/'));
    const userText = '[\n  {"user":"staged during pending"}\n]\n';
    await writeFile(assetsFile, userText, 'utf8');
    await git(['add', '--', ASSETS], root);
    const stagedBefore = await git(['ls-files', '--stage'], root);
    const filesBefore = await snapshotFiles(root);
    const commitsBefore = await commitCount(root);

    const argv = template.map((arg) => (arg === 'ROOT' ? root : arg));
    const result = await run(argv, root);

    expect(result.code).toBe(2);
    expect(result.envelope).toMatchObject({
      ok: false,
      exitCode: 2,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: ASSETS },
    });
    expect(await git(['ls-files', '--stage'], root)).toBe(stagedBefore);
    expect(await snapshotFiles(root)).toEqual(filesBefore);
    expect(await git(['rev-parse', 'HEAD'], root).then((text) => text.trim())).toBe(pendingHead);
    expect(await commitCount(root)).toBe(commitsBefore);
    expect(await readFile(assetsFile, 'utf8')).toBe(userText);
    expect(await readPendingHistory(root)).toMatchObject({ version: 2, path: ASSETS });
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });
});

describe('待对齐 CLI 门：无标记行为不变', () => {
  it('无待对齐标记时合集创建照常提交，不多写文件', async () => {
    const root = await prepareSite('pending-gate-clean', true);
    const commitsBefore = await commitCount(root);

    const created = await run(['content', 'collection', 'create', '--root', root], root);
    expect(created.code, created.err).toBe(0);
    expect(await commitCount(root)).toBe(commitsBefore + 1);
    expect(await changedPaths(root)).toEqual(['content/collections.json']);
    expect(await readPendingHistory(root)).toBeNull();
  });
});
