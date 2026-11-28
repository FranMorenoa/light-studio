/**
 * W16 F1-02 · v2 内容写命令与读回的真实入口回归（零产品模块 mock）。
 *
 * 覆盖 `content collection create` / `content work create`（single + series）在合法 v2
 * 盘面上的成功链路，`content list` / `show` 的读回（成员顺序、合集归属、`referencedBy`），
 * 站点 Git 记录、`--no-commit`、只读命令零写入，以及坏文件 / 未知版本 / 无效引用 /
 * 非项目根 / 锁冲突的拒写。
 *
 * 夹具准备说明：从 `tests/fixtures/minimal` 复制后，用真实 `writeProjectV2` 把项目
 * 升级为 v2，页面用 `writeFrontMatter` 落盘成 v2 形状（带 `layout.blocks`）；不经任何
 * CLI 写动作，也不手写 `project.json`。这是获准的测试准备，不冒充产品迁移路径。
 */

import { existsSync, readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  canonicalJson,
  readFrontMatter,
  writeFrontMatter,
  writeProjectV2,
  writeTextAtomic,
} from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import type { KernelDeps } from '../../../packages/skill-cli/src/index.js';
import { freshDir, makeDeps, MINIMAL_FIXTURE, removeDir } from './helpers.js';

// —— minimal 夹具里的既有实体 ——
const HOME = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';
const WORK_EXISTING = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';
const ASSET1 = '01JD8Q2W3X4Y5Z6A7B8C9D0E1F';
const ASSET2 = '01JD8Q2W3X4Y5Z6A7B8C9DAS02';
const ASSET3 = '01JD8Q2W3X4Y5Z6A7B8C9DAS03';
const C_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DCR01';
const PAGE_REF = '01JD8Q2W3X4Y5Z6A7B8C9DPGR1';
const INSTANCE_WORKS = '01JD8Q2W3X4Y5Z6A7B8C9DXN01';
const INSTANCE_COLLECTION = '01JD8Q2W3X4Y5Z6A7B8C9DXN02';
const ABSENT = '01JD8Q2W3X4Y5Z6A7B8C9DFFFF';

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly errorKind?: string;
  readonly value?: Record<string, unknown>;
  readonly state?: { readonly found?: number; readonly supported?: number };
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly issues?: ReadonlyArray<{
    readonly path: string;
    readonly expected: string;
    readonly received: string;
    readonly sourceFile: string;
  }>;
}

interface RunResult {
  readonly code: number;
  readonly envelope: Envelope;
  readonly newIdCalls: number;
  readonly err: string;
}

const roots: string[] = [];

/** 共享 id 计数：同一用例内多次 `main` 调用不会复用同一个 ULID。 */
let idCounter = 0;

function nextId(): string {
  idCounter += 1;
  return `01JD8Q2W3X4Y5Z6A7B8C9D0${String(idCounter).padStart(2, '0')}F`;
}

async function run(argv: readonly string[], root: string): Promise<RunResult> {
  let newIdCalls = 0;
  const made = makeDeps(root, {
    newId: () => {
      newIdCalls += 1;
      return nextId();
    },
  });
  const deps: KernelDeps = made.deps;
  const code = await main([...argv], deps);
  return {
    code,
    envelope: JSON.parse(made.out.join('')) as Envelope,
    newIdCalls,
    err: made.err.join(''),
  };
}

/** 只读 Git 查询：`--no-optional-locks` 阻止查询自身刷新 index。 */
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

async function waitForLockRelease(root: string): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    if (!existsSync(join(root, '.lock'))) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  expect(existsSync(join(root, '.lock'))).toBe(false);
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

/** v2 首页：无块，保留原页面 id 让导航与地址仍然成立。 */
function homePage(): Record<string, unknown> {
  return {
    id: HOME,
    kind: 'home',
    parentId: null,
    title: '首页',
    intro: { 'zh-CN': '最小样本的首页。' },
    inNavigation: true,
    order: 0,
    withdrawn: false,
    layout: { mode: 'blocks', blocks: [], chrome: { navigation: 'auto', footer: 'auto' } },
  };
}

/** 引用页：块 0 固定作品 WORK_EXISTING，块 1 follow 合集 C_ROOT。 */
function referencePage(): Record<string, unknown> {
  const block = (instanceId: string, bindings: Record<string, unknown>): unknown => ({
    source: 'design',
    instanceId,
    blockId: 'gallery.grid',
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings,
  });
  return {
    id: PAGE_REF,
    kind: 'gallery',
    parentId: null,
    title: '引用页',
    intro: {},
    inNavigation: false,
    order: 1,
    withdrawn: false,
    layout: {
      mode: 'blocks',
      chrome: { navigation: 'auto', footer: 'auto' },
      blocks: [
        block(INSTANCE_WORKS, { works: { type: 'works', workIds: [WORK_EXISTING] } }),
        block(INSTANCE_COLLECTION, {
          source: {
            type: 'collection',
            collectionId: C_ROOT,
            includeDescendants: false,
            selection: 'all',
          },
        }),
      ],
    },
  };
}

/**
 * 落一个合法 v2 站点：项目文档、三个素材、根合集、v2 首页 + 引用页，最后建 Git 基线
 * 提交（夹具准备，不提交本工程）。
 */
async function prepareV2(name: string): Promise<string> {
  const root = await freshDir(name);
  for (const entry of await readdir(MINIMAL_FIXTURE)) {
    await cp(join(MINIMAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  await writeProjectV2(root, v2Project(name));

  const assetsFile = join(root, 'content', 'assets.json');
  const assets = JSON.parse(await readFile(assetsFile, 'utf8')) as Record<string, unknown>[];
  const base = assets[0] as Record<string, unknown>;
  await writeFile(
    assetsFile,
    JSON.stringify([base, { ...base, id: ASSET2 }, { ...base, id: ASSET3 }], null, 2) + '\n',
  );

  await writeFile(
    join(root, 'content', 'collections.json'),
    canonicalJson([{ id: C_ROOT, parentId: null, name: '根合集', order: 0, workIds: [] }]),
  );

  await writeFile(
    join(root, 'content', 'pages', `${HOME}.md`),
    writeFrontMatter(homePage(), '最小样本的首页。\n'),
  );
  await writeFile(
    join(root, 'content', 'pages', `${PAGE_REF}.md`),
    writeFrontMatter(referencePage(), '引用页。\n'),
  );

  await git(['init', '--quiet'], root);
  await git(['add', '-A'], root);
  await git(['commit', '--quiet', '-m', 'fixture baseline'], root);
  return root;
}

afterEach(async () => {
  for (const root of roots.splice(0)) await removeDir(root);
  idCounter = 0;
});

describe('合法 v2：合集 → 单图 → 组照 → list/show 读回', () => {
  it('成员顺序、合集归属、Git 记录与读回全链路；既有实体与 project.json 原字节不动', async () => {
    const root = await prepareV2('v2-chain');
    roots.push(root);
    const projectBytes = await readFile(join(root, 'project.json'));
    const existingWorkBytes = await readFile(join(root, 'content', 'works', `${WORK_EXISTING}.md`));
    const baseline = await commitCount(root);

    const collection = await run(['content', 'collection', 'create', '--root', root], root);
    expect(collection.code, collection.err).toBe(0);
    expect(collection.envelope).toMatchObject({ ok: true, exitCode: 0 });
    expect(collection.newIdCalls).toBe(1);
    expect(collection.envelope).toMatchObject({ ok: true, exitCode: 0 });
    const collectionId = String(collection.envelope.value?.['id']);
    expect(collection.envelope.value?.['parentId']).toBeNull();
    await waitForLockRelease(root);

    const single = await run(
      [
        'content',
        'work',
        'create',
        '--root',
        root,
        '--collection',
        collectionId,
        '--assets',
        ASSET1,
      ],
      root,
    );
    expect(single.code).toBe(0);
    const singleId = String(single.envelope.value?.['id']);
    expect(single.envelope.value).toMatchObject({
      path: `content/works/${singleId}.md`,
      collectionId,
    });
    const singleDoc = readFrontMatter(
      await readFile(join(root, 'content', 'works', `${singleId}.md`), 'utf8'),
    ) as Record<string, unknown>;
    expect(singleDoc).toMatchObject({
      kind: 'single',
      title: '未命名作品',
      assetId: ASSET1,
      withdrawn: false,
    });
    await waitForLockRelease(root);

    const series = await run(
      [
        'content',
        'work',
        'create',
        '--root',
        root,
        '--collection',
        collectionId,
        '--assets',
        `${ASSET2},${ASSET3}`,
      ],
      root,
    );
    expect(series.code).toBe(0);
    const seriesId = String(series.envelope.value?.['id']);
    const seriesDoc = readFrontMatter(
      await readFile(join(root, 'content', 'works', `${seriesId}.md`), 'utf8'),
    ) as Record<string, unknown>;
    expect(seriesDoc['kind']).toBe('series');
    // 成员顺序 = 参数顺序（不是字典序、不去重后重排）。
    expect(seriesDoc['members']).toEqual([ASSET2, ASSET3]);
    expect(seriesDoc['coverAssetId']).toBeNull();
    await waitForLockRelease(root);

    // 合集归属：按创建顺序追加，不覆盖既有成员。
    const collections = JSON.parse(
      await readFile(join(root, 'content', 'collections.json'), 'utf8'),
    ) as { id: string; workIds: string[] }[];
    expect(collections.find((entry) => entry.id === collectionId)?.workIds).toEqual([
      singleId,
      seriesId,
    ]);

    // Git：基线 + 三次写命令 = 三笔提交，subject 带命令名与 id。
    expect(await commitCount(root)).toBe(baseline + 3);
    const subjects = (await git(['log', '--format=%s'], root)).trim().split('\n');
    expect(subjects).toContain(`psb content collection create: ${collectionId}`);
    expect(subjects).toContain(`psb content work create: ${singleId}`);
    expect(subjects).toContain(`psb content work create: ${seriesId}`);

    // 读回：目录卡条目、归属、状态；坏文件为零。
    const list = await run(['content', 'list', '--root', root], root);
    expect(list.code).toBe(0);
    expect(list.envelope.value?.['brokenCount']).toBe(0);
    const items = list.envelope.value?.['items'] as {
      id: string;
      kind: string;
      title: string;
      ownership: string[] | string | null;
      status: string;
    }[];
    expect(items.find((item) => item.id === singleId)).toMatchObject({
      kind: 'work',
      title: '未命名作品',
      status: 'normal',
    });
    expect(items.find((item) => item.id === singleId)?.ownership).toEqual([collectionId]);
    expect(items.find((item) => item.id === seriesId)).toMatchObject({
      kind: 'series',
      status: 'normal',
    });
    expect(items.find((item) => item.id === seriesId)?.ownership).toEqual([collectionId]);
    expect(items.find((item) => item.id === collectionId)).toMatchObject({
      kind: 'collection',
      ownership: null,
    });

    // show：单图 / 组照 / 合集；referencedBy 走 v2 block 下标。
    const shownSingle = await run(
      ['content', 'show', '--root', root, '--type', 'work', '--id', singleId],
      root,
    );
    expect(shownSingle.code).toBe(0);
    expect(shownSingle.envelope.value?.['sourcePath']).toBe(`content/works/${singleId}.md`);
    expect(shownSingle.envelope.value?.['referencedBy']).toEqual([]);

    const shownSeries = await run(
      ['content', 'show', '--root', root, '--type', 'series', '--id', seriesId],
      root,
    );
    expect(shownSeries.code).toBe(0);
    expect((shownSeries.envelope.value?.['entity'] as Record<string, unknown>)['kind']).toBe(
      'series',
    );

    const shownCollection = await run(
      ['content', 'show', '--root', root, '--type', 'collection', '--id', collectionId],
      root,
    );
    expect(shownCollection.code).toBe(0);
    // 新建合集没有被任何页面引用；被引用页 follow 的是既有根合集 C_ROOT。
    expect(shownCollection.envelope.value?.['referencedBy']).toEqual([]);

    const shownRoot = await run(
      ['content', 'show', '--root', root, '--type', 'collection', '--id', C_ROOT],
      root,
    );
    expect(shownRoot.code).toBe(0);
    expect(shownRoot.envelope.value?.['referencedBy']).toEqual([
      { pageId: PAGE_REF, moduleIndex: 1 },
    ]);

    const shownExisting = await run(
      ['content', 'show', '--root', root, '--type', 'work', '--id', WORK_EXISTING],
      root,
    );
    expect(shownExisting.code).toBe(0);
    expect(shownExisting.envelope.value?.['referencedBy']).toEqual([
      { pageId: PAGE_REF, moduleIndex: 0 },
    ]);

    // 写命令只动作品文件与 collections.json：既有作品与 project.json 原字节不变。
    expect(
      (await readFile(join(root, 'content', 'works', `${WORK_EXISTING}.md`))).equals(
        existingWorkBytes,
      ),
    ).toBe(true);
    expect((await readFile(join(root, 'project.json'))).equals(projectBytes)).toBe(true);
  }, 60_000);

  it('只读命令零写入：list/show 前后全树文件字节与提交数不变', async () => {
    const root = await prepareV2('v2-readonly');
    roots.push(root);
    const before = await snapshotFiles(root);
    const commits = await commitCount(root);

    for (const argv of [
      ['content', 'list', '--root', root],
      ['content', 'list', '--root', root, '--type', 'work'],
      ['content', 'show', '--root', root, '--type', 'work', '--id', WORK_EXISTING],
      ['content', 'show', '--root', root, '--type', 'collection', '--id', C_ROOT],
      ['content', 'show', '--root', root, '--type', 'page', '--id', PAGE_REF],
    ]) {
      const result = await run(argv, root);
      expect(result.code).toBe(0);
      expect(result.newIdCalls).toBe(0);
    }

    expect(await snapshotFiles(root)).toEqual(before);
    expect(await commitCount(root)).toBe(commits);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 60_000);
});

describe('--no-commit 与拒写矩阵', () => {
  it('--no-commit：文件与合集关系落盘，但不产生提交', async () => {
    const root = await prepareV2('v2-no-commit');
    roots.push(root);
    const baseline = await commitCount(root);

    const collection = await run(
      ['content', 'collection', 'create', '--root', root, '--no-commit'],
      root,
    );
    expect(collection.code).toBe(0);
    expect(collection.envelope.value?.['commit']).toBeUndefined();
    const collectionId = String(collection.envelope.value?.['id']);
    await waitForLockRelease(root);

    const single = await run(
      [
        'content',
        'work',
        'create',
        '--root',
        root,
        '--collection',
        collectionId,
        '--assets',
        ASSET1,
        '--no-commit',
      ],
      root,
    );
    expect(single.code).toBe(0);
    expect(single.envelope.value?.['commit']).toBeUndefined();
    const singleId = String(single.envelope.value?.['id']);
    await waitForLockRelease(root);

    expect(await commitCount(root)).toBe(baseline);
    expect(existsSync(join(root, 'content', 'works', `${singleId}.md`))).toBe(true);
    const collections = JSON.parse(
      await readFile(join(root, 'content', 'collections.json'), 'utf8'),
    ) as { id: string; workIds: string[] }[];
    expect(collections.find((entry) => entry.id === collectionId)?.workIds).toEqual([singleId]);
    const status = await git(['status', '--porcelain'], root);
    expect(status).toContain('content/collections.json');
    expect(status).toContain(`content/works/${singleId}.md`);
  }, 60_000);

  it('无效引用拒写：零文件、零提交、零 id', async () => {
    const root = await prepareV2('v2-invalid-refs');
    roots.push(root);
    const worksBefore = (await readdir(join(root, 'content', 'works'))).sort();
    const collectionsBytes = await readFile(join(root, 'content', 'collections.json'));
    const projectBytes = await readFile(join(root, 'project.json'));
    const baseline = await commitCount(root);

    const ghostCollection = await run(
      ['content', 'work', 'create', '--root', root, '--collection', ABSENT, '--assets', ASSET1],
      root,
    );
    expect(ghostCollection.code).toBe(2);
    expect(ghostCollection.envelope.precondition).toEqual({
      reason: 'not-found',
      path: 'content/collections.json',
    });
    expect(ghostCollection.newIdCalls).toBe(0);

    const ghostAsset = await run(
      ['content', 'work', 'create', '--root', root, '--collection', C_ROOT, '--assets', ABSENT],
      root,
    );
    expect(ghostAsset.code).toBe(2);
    expect(ghostAsset.envelope.precondition).toEqual({
      reason: 'not-found',
      path: 'content/assets.json',
    });
    expect(ghostAsset.newIdCalls).toBe(0);

    const ghostParent = await run(
      ['content', 'collection', 'create', '--root', root, '--parent', ABSENT],
      root,
    );
    expect(ghostParent.code).toBe(2);
    expect(ghostParent.envelope.precondition).toEqual({
      reason: 'not-found',
      path: 'content/collections.json',
    });
    expect(ghostParent.newIdCalls).toBe(0);

    await waitForLockRelease(root);
    expect((await readdir(join(root, 'content', 'works'))).sort()).toEqual(worksBefore);
    expect(
      (await readFile(join(root, 'content', 'collections.json'))).equals(collectionsBytes),
    ).toBe(true);
    expect((await readFile(join(root, 'project.json'))).equals(projectBytes)).toBe(true);
    expect(await commitCount(root)).toBe(baseline);
  }, 60_000);

  it('坏 collections.json：读盘失败退 4（io-error），除坏文件外零变化', async () => {
    const root = await prepareV2('v2-bad-collections');
    roots.push(root);
    const collectionsFile = join(root, 'content', 'collections.json');
    await writeFile(collectionsFile, '{ "broken": ', 'utf8');
    const before = await snapshotFiles(root);
    const baseline = await commitCount(root);

    const result = await run(
      ['content', 'work', 'create', '--root', root, '--collection', C_ROOT, '--assets', ASSET1],
      root,
    );
    // work create 严格读盘：JSON 不可解析按读失败（env/4），不是「schema 不合法」的 2；
    // 关键断言是拒绝发生在写文件与建提交之前。
    expect(result.code).toBe(4);
    expect(result.envelope).toMatchObject({
      ok: false,
      errorKind: 'env',
      exitCode: 4,
      params: { reason: 'io-error' },
    });
    expect(result.newIdCalls).toBe(0);
    expect(await snapshotFiles(root)).toEqual(before);
    expect(await commitCount(root)).toBe(baseline);
  }, 60_000);

  it('未知版本 schemaVersion=3：两个建骨架动作退 6（supported 2），零写入', async () => {
    const root = await prepareV2('v2-future');
    roots.push(root);
    const parsed = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    await writeFile(
      join(root, 'project.json'),
      JSON.stringify({ ...parsed, schemaVersion: 3 }),
      'utf8',
    );
    const before = await snapshotFiles(root);
    const baseline = await commitCount(root);

    for (const argv of [
      ['content', 'collection', 'create', '--root', root],
      ['content', 'work', 'create', '--root', root, '--collection', C_ROOT, '--assets', ASSET1],
    ]) {
      const result = await run(argv, root);
      expect(result.code).toBe(6);
      expect(result.envelope).toMatchObject({
        ok: false,
        errorKind: 'version',
        exitCode: 6,
        state: { found: 3, supported: 2 },
      });
      expect(result.newIdCalls).toBe(0);
    }
    expect(await snapshotFiles(root)).toEqual(before);
    expect(await commitCount(root)).toBe(baseline);
  }, 60_000);

  it('非项目 root → not-a-project（锁外），不创建锁', async () => {
    const dir = await freshDir('v2-not-project');
    roots.push(dir);
    const result = await run(['content', 'collection', 'create', '--root', dir], dir);
    expect(result.code).toBe(2);
    expect(result.envelope).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      exitCode: 2,
      precondition: { reason: 'not-a-project' },
    });
    expect(existsSync(join(dir, '.lock'))).toBe(false);
  }, 30_000);

  it('他人 process 锁在场 → locked/3，锁字节原样，作品目录零新增', async () => {
    const root = await prepareV2('v2-foreign-lock');
    roots.push(root);
    const lockText = `${JSON.stringify({
      pid: 999_001,
      host: 'other-host',
      startedAt: '2026-10-18T00:00:00.000Z',
      appVersion: '0.0.0-test',
      mode: 'process',
    })}\n`;
    await writeTextAtomic(join(root, '.lock'), lockText);
    const worksBefore = (await readdir(join(root, 'content', 'works'))).sort();

    const result = await run(
      ['content', 'work', 'create', '--root', root, '--collection', C_ROOT, '--assets', ASSET1],
      root,
    );
    expect(result.code).toBe(3);
    expect(result.envelope).toMatchObject({ ok: false, errorKind: 'locked', exitCode: 3 });
    expect(result.newIdCalls).toBe(0);
    expect(readFileSync(join(root, '.lock'), 'utf8')).toBe(lockText);
    expect((await readdir(join(root, 'content', 'works'))).sort()).toEqual(worksBefore);
    expect(await git(['rev-list', '--count', 'HEAD'], root)).toBe('1\n');
  }, 60_000);
});

/**
 * 返修 Stage A 回归（原阻断：collections.json 数组里的 null / 非对象条目被静默过滤后
 * `collection create` 照常覆盖落盘并提交）。修复后 `collection create` 的 v2 分支与
 * `work create` 同源同口径走严格读盘：坏数据一律拒写（schema → 2、坏 JSON → env/4），
 * 保留源文件字节、零提交、不消耗 id、无锁残留。
 */
describe('返修 Stage A：坏合集数据拒写，collection create 与 work create 同口径', () => {
  /** 拒写公共断言：信封形状、零 id、锁释放、全树字节与提交数不变。 */
  async function expectRejection(
    root: string,
    result: RunResult,
    expected: { readonly errorKind: 'schema' | 'env'; readonly exitCode: 2 | 4 },
    before: Record<string, string>,
    baseline: number,
  ): Promise<void> {
    expect(result.code).toBe(expected.exitCode);
    expect(result.envelope).toMatchObject({
      ok: false,
      errorKind: expected.errorKind,
      exitCode: expected.exitCode,
    });
    expect(result.newIdCalls).toBe(0);
    await waitForLockRelease(root);
    expect(existsSync(join(root, '.lock'))).toBe(false);
    expect(await snapshotFiles(root)).toEqual(before);
    expect(await commitCount(root)).toBe(baseline);
  }

  it('数组含 null：collection create 退 2（schema），坏文件原字节保留、零提交、无锁残留', async () => {
    const root = await prepareV2('v2-repair-null');
    roots.push(root);
    const collectionsFile = join(root, 'content', 'collections.json');
    await writeFile(collectionsFile, '[null]', 'utf8');
    const before = await snapshotFiles(root);
    const baseline = await commitCount(root);

    const result = await run(['content', 'collection', 'create', '--root', root], root);
    await expectRejection(root, result, { errorKind: 'schema', exitCode: 2 }, before, baseline);
    expect(
      result.envelope.issues?.some((issue) => issue.sourceFile === 'content/collections.json'),
    ).toBe(true);

    // 对照：同站点同坏数据下 work create 也走 schema 拒写（两条路径同口径，不再分叉）。
    await waitForLockRelease(root);
    const workResult = await run(
      ['content', 'work', 'create', '--root', root, '--collection', C_ROOT, '--assets', ASSET1],
      root,
    );
    expect(workResult.code).toBe(2);
    expect(workResult.envelope).toMatchObject({ ok: false, errorKind: 'schema', exitCode: 2 });
    expect(workResult.newIdCalls).toBe(0);
    expect(await snapshotFiles(root)).toEqual(before);
    expect(await commitCount(root)).toBe(baseline);
  }, 60_000);

  it('混合坏条目 [合法条目, null]：退 2 拒写，合法条目不被剔除、null 不被静默过滤', async () => {
    const root = await prepareV2('v2-repair-mixed');
    roots.push(root);
    const collectionsFile = join(root, 'content', 'collections.json');
    const mixed = canonicalJson([
      { id: C_ROOT, parentId: null, name: '根合集', order: 0, workIds: [] },
      null,
    ]);
    await writeFile(collectionsFile, mixed, 'utf8');
    const before = await snapshotFiles(root);
    const baseline = await commitCount(root);

    const result = await run(
      ['content', 'collection', 'create', '--root', root, '--parent', C_ROOT],
      root,
    );
    await expectRejection(root, result, { errorKind: 'schema', exitCode: 2 }, before, baseline);
    // 盘面仍是混合坏条目：合法条目与 null 都原样保留（拒写即保留现状）。
    expect(await readFile(collectionsFile, 'utf8')).toBe(mixed);
  }, 60_000);

  it('非数组（JSON 对象）：collection create 退 2（schema），零写入', async () => {
    const root = await prepareV2('v2-repair-nonarray');
    roots.push(root);
    const collectionsFile = join(root, 'content', 'collections.json');
    await writeFile(collectionsFile, '{"broken":true}', 'utf8');
    const before = await snapshotFiles(root);
    const baseline = await commitCount(root);

    const result = await run(['content', 'collection', 'create', '--root', root], root);
    await expectRejection(root, result, { errorKind: 'schema', exitCode: 2 }, before, baseline);
    expect(
      result.envelope.issues?.some((issue) => issue.sourceFile === 'content/collections.json'),
    ).toBe(true);
  }, 60_000);

  it('坏 JSON（不可解析）：collection create 退 4（io-error），与 work create 同分档、零写入', async () => {
    const root = await prepareV2('v2-repair-badjson');
    roots.push(root);
    const collectionsFile = join(root, 'content', 'collections.json');
    await writeFile(collectionsFile, '{ "broken": ', 'utf8');
    const before = await snapshotFiles(root);
    const baseline = await commitCount(root);

    const result = await run(['content', 'collection', 'create', '--root', root], root);
    await expectRejection(root, result, { errorKind: 'env', exitCode: 4 }, before, baseline);
    expect(result.envelope).toMatchObject({ params: { reason: 'io-error' } });
  }, 60_000);

  it('坏作品文件：collection create 同样退 2（严格读盘覆盖 works/assets，与 work create 同口径），零写入', async () => {
    const root = await prepareV2('v2-repair-badwork');
    roots.push(root);
    await writeFile(
      join(root, 'content', 'works', `${WORK_EXISTING}.md`),
      'not frontmatter',
      'utf8',
    );
    const before = await snapshotFiles(root);
    const baseline = await commitCount(root);

    const result = await run(['content', 'collection', 'create', '--root', root], root);
    await expectRejection(root, result, { errorKind: 'schema', exitCode: 2 }, before, baseline);
  }, 60_000);

  it('合法盘面行为不变：创建成功、既有条目的契约外字段原样保留', async () => {
    const root = await prepareV2('v2-repair-legal');
    roots.push(root);
    const collectionsFile = join(root, 'content', 'collections.json');
    const withExtra = canonicalJson([
      { id: C_ROOT, parentId: null, name: '根合集', order: 0, workIds: [], note: 'keep-me' },
    ]);
    await writeFile(collectionsFile, withExtra, 'utf8');
    const baseline = await commitCount(root);

    const result = await run(['content', 'collection', 'create', '--root', root], root);
    expect(result.code, result.err).toBe(0);
    expect(result.envelope).toMatchObject({ ok: true, exitCode: 0 });
    expect(result.newIdCalls).toBe(1);
    await waitForLockRelease(root);

    const entries = JSON.parse(await readFile(collectionsFile, 'utf8')) as Record<
      string,
      unknown
    >[];
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ id: C_ROOT, note: 'keep-me', name: '根合集' });
    expect(entries[1]).toMatchObject({ name: '未命名合集', parentId: null, workIds: [] });
    expect(await commitCount(root)).toBe(baseline + 1);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 60_000);
});
