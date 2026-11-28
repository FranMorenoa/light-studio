/**
 * W16 F1-02 · v2 `content work create` 跨文件写入中途失败的收尾回归。
 *
 * 只在 IO 边界 mock 一处 `writeTextAtomic`：让作品文件正常落盘、写
 * `content/collections.json` 时抛 EIO，验证命令退 4、删掉刚写的作品文件、不产生
 * 提交，工作区回到调用前状态（无孤儿作品 / 半条关系 / 错误历史）。另一半用例让
 * 作品文件本身写失败，确认不会留下任何文件。
 *
 * 其余全部真实：版本门、项目锁、`loadBlockContent` 校验、v2 读盘、Git 基线。
 */

import { existsSync } from 'node:fs';
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { canonicalJson, writeProjectV2 } from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { freshDir, makeDeps, MINIMAL_FIXTURE, removeDir } from './helpers.js';

const h = vi.hoisted(() => ({
  /** 命中的路径后缀；null = 全部透传真实 `writeTextAtomic`。 */
  failOn: null as string | null,
}));

vi.mock('../../../packages/project-io/src/index.js', async (importOriginal) => {
  const original = await importOriginal();
  const actual = original as Record<string, unknown> & {
    writeTextAtomic: (path: string, text: string) => Promise<void>;
  };
  return {
    ...actual,
    writeTextAtomic: async (path: string, text: string): Promise<void> => {
      if (h.failOn !== null && path.endsWith(h.failOn)) {
        const error = new Error(`EIO: simulated mid-write failure at ${path}`);
        (error as NodeJS.ErrnoException).code = 'EIO';
        throw error;
      }
      return actual.writeTextAtomic(path, text);
    },
  };
});

const HOME = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';
const WORK_EXISTING = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';
const ASSET1 = '01JD8Q2W3X4Y5Z6A7B8C9D0E1F';
const C_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DCR01';

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

const roots: string[] = [];
let idCounter = 0;

function nextId(): string {
  idCounter += 1;
  return `01JD8Q2W3X4Y5Z6A7B8C9D0${String(idCounter).padStart(2, '0')}F`;
}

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

async function commitCount(root: string): Promise<number> {
  return Number.parseInt((await git(['rev-list', '--count', 'HEAD'], root)).trim(), 10);
}

async function waitForLockRelease(root: string): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    if (!existsSync(join(root, '.lock'))) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  expect(existsSync(join(root, '.lock'))).toBe(false);
}

/**
 * 最小合法 v2 站点：项目文档 + 根合集 + 一次 Git 基线提交。
 * 页面保持 minimal 的 v1 形状——`work create` 只严格校验 project / works / collections /
 * assets（`includePages: false`），页面不在本文件的观测面内。
 */
async function prepareV2(name: string): Promise<string> {
  const root = await freshDir(name);
  roots.push(root);
  for (const entry of await readdir(MINIMAL_FIXTURE)) {
    await cp(join(MINIMAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  await writeProjectV2(root, {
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
  });
  await writeFile(
    join(root, 'content', 'collections.json'),
    canonicalJson([{ id: C_ROOT, parentId: null, name: '根合集', order: 0, workIds: [] }]),
  );
  await git(['init', '--quiet'], root);
  await git(['add', '-A'], root);
  await git(['commit', '--quiet', '-m', 'fixture baseline'], root);
  return root;
}

afterEach(async () => {
  h.failOn = null;
  for (const root of roots.splice(0)) await removeDir(root);
  idCounter = 0;
});

describe('跨文件写入中途失败：不留下半条关系 / 孤儿文件 / 错误历史', () => {
  it('作品文件已落盘、collections.json 写失败 → 退 4，删除刚写的作品，零提交', async () => {
    const root = await prepareV2('v2-rollback-collections');
    const worksDir = join(root, 'content', 'works');
    const worksBefore = (await readdir(worksDir)).sort();
    const collectionsBytes = await readFile(join(root, 'content', 'collections.json'));
    const baseline = await commitCount(root);

    h.failOn = 'collections.json';
    const made = makeDeps(root, { newId: () => nextId() });
    const code = await main(
      ['content', 'work', 'create', '--root', root, '--collection', C_ROOT, '--assets', ASSET1],
      made.deps,
    );

    expect(code).toBe(4);
    const envelope = JSON.parse(made.out.join('')) as {
      ok: boolean;
      errorKind: string;
      exitCode: number;
      params?: { reason?: string };
    };
    expect(envelope).toMatchObject({
      ok: false,
      errorKind: 'env',
      exitCode: 4,
      params: { reason: 'io-error' },
    });

    await waitForLockRelease(root);
    // 第二步失败后删掉第一步写的作品文件：没有孤儿作品，也没有半条合集关系。
    expect((await readdir(worksDir)).sort()).toEqual(worksBefore);
    expect(
      (await readFile(join(root, 'content', 'collections.json'))).equals(collectionsBytes),
    ).toBe(true);
    expect(await commitCount(root)).toBe(baseline);
    expect(await git(['status', '--porcelain'], root)).toBe('');
  }, 60_000);

  it('作品文件本身写失败 → 退 4，零文件、零提交、工作区干净', async () => {
    const root = await prepareV2('v2-rollback-work');
    const worksDir = join(root, 'content', 'works');
    const worksBefore = (await readdir(worksDir)).sort();
    const collectionsBytes = await readFile(join(root, 'content', 'collections.json'));
    const baseline = await commitCount(root);

    h.failOn = '.md';
    const made = makeDeps(root, { newId: () => nextId() });
    const code = await main(
      ['content', 'work', 'create', '--root', root, '--collection', C_ROOT, '--assets', ASSET1],
      made.deps,
    );

    expect(code).toBe(4);
    const envelope = JSON.parse(made.out.join('')) as { errorKind: string; params?: unknown };
    expect(envelope.errorKind).toBe('env');

    await waitForLockRelease(root);
    expect((await readdir(worksDir)).sort()).toEqual(worksBefore);
    expect(
      (await readFile(join(root, 'content', 'collections.json'))).equals(collectionsBytes),
    ).toBe(true);
    expect(await commitCount(root)).toBe(baseline);
    expect(await git(['status', '--porcelain'], root)).toBe('');
  }, 60_000);
});
