/**
 * W16 S7 P3 · 作品与合集删除两路 v1 只读防护（矩阵 G01 删除写面，ADR-0078 /
 * D-227，data-model.md §11.3-5/6）。
 *
 * 覆盖：v1 项目下 `POST /api/content/work/:id/delete` 与
 * `POST /api/content/collection/:id/delete` 的合法请求（本可删除对象、被引用
 * 作品 / 有子合集对象、不存在对象）一律 `precondition / invalid-state` 拒写且
 * **全树递归零副作用**；版本门先于业务引用/子合集/不存在检查与回收区动作；
 * 路由层 token / body / confirm / id 形状校验保留在门之前；真实锁冲突
 * （locked）优先级保留。
 *
 * 同请求三步链（验收口径，两路各用独立实例）：测试自置产品锁 → locked → 只
 * 释放自置锁 → 同请求 v1 版本门拒写 → 同一服务实例**外部显式**换合法 v2 文档
 * （不重新 open）→ 重发保存的同一请求（method / URL / body / headers 不变）→
 * **仍被拒**——删除未获 block-project 用途，真实 v2 被默认锁用途的版本上限
 * 挡住（Q03 未裁决的现状）。这一条固定「不开放 v2 删除」的事实，不把升 v2
 * 写成必成功。
 *
 * 零副作用快照口径：HTTP 返回且产品锁释放（`.lock` 消失）后采集；覆盖全树
 * 递归路径集合与原始字节（含预置的 `.trash/manifest.json` 原样保持、`.gitignore`
 * 与 `.txn` 原本不存在不被创建）；不制造未完成事务。坏 project.json 与未来版本
 * 按**实际观察**信封记录，不强行声称命中门内分支。
 *
 * 全部用例无产品锁 / 读盘 mock，走真实本地 HTTP。正向回收区算法回归在
 * work-collection-delete-algorithm.test.ts（受控权限环境）。
 */

import { existsSync } from 'node:fs';
import { mkdir as mkdirAsync, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, FIXED_NOW, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const WORK_REFERENCED = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const COLLECTION_WITH_CHILDREN = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const MISSING_ID = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
/** 「本可删除对象」的直写准备 id（创建路由已收口，改测试直写合法对象，ULID 形状合法）。 */
const WORK_CREATED_DIRECT = '01JD8Q2W3X4Y5Z6A7B8C9DWK01';
const COLLECTION_CREATED_DIRECT = '01JD8Q2W3X4Y5Z6A7B8C9DWC01';
/** 直写作品引用的夹具素材（旷野）。 */
const ASSET_DIRECT = '01JD8Q2W3X4Y5Z6A7B8C9DA009';

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

/** 全树递归快照：相对路径（POSIX 风格）→ 原始字节。锁瞬态由 waitForLockRelease 排除。 */
async function snapshotTree(root: string): Promise<Map<string, Buffer>> {
  const out = new Map<string, Buffer>();
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else {
        out.set(relative(root, full).split(sep).join('/'), await readFile(full));
      }
    }
  }
  await walk(root);
  return out;
}

/** 路径集合与逐文件原始字节都相等才是零副作用。 */
function expectTreesEqual(before: Map<string, Buffer>, after: Map<string, Buffer>): void {
  const beforeKeys = [...before.keys()].sort();
  const afterKeys = [...after.keys()].sort();
  expect(afterKeys).toEqual(beforeKeys);
  for (const key of beforeKeys) {
    expect(after.get(key)?.equals(before.get(key) as Buffer)).toBe(true);
  }
}

/** 产品锁释放（`.lock` 消失）后再比较，不把锁的正常瞬态判成副作用。 */
async function waitForLockRelease(root: string): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    if (!existsSync(join(root, '.lock'))) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  expect(existsSync(join(root, '.lock'))).toBe(false);
}

/** 预置一份回收区清单（`[]` 是合法形状），做「预先存在」场景的字节保持对照。 */
async function seedTrashManifest(root: string): Promise<void> {
  const trashDir = join(root, '.trash');
  await mkdirAsync(trashDir, { recursive: true });
  await writeFile(join(trashDir, 'manifest.json'), '[]\n', 'utf8');
}

/** 保存的同一请求描述：重发时 method / URL / body / headers 全部不变。 */
interface SavedRequest {
  readonly method: 'POST';
  readonly url: string;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

async function sendSaved(server: StudioServer, saved: SavedRequest) {
  return api(server, saved.method, saved.url, {
    ...(saved.body === undefined ? {} : { body: saved.body }),
    ...(saved.headers === undefined ? {} : { headers: saved.headers }),
  });
}

async function stateCounts(server: StudioServer): Promise<Record<string, number>> {
  const state = await api(server, 'GET', '/api/state');
  const value = state.json() as { value?: { counts?: Record<string, number> } };
  return value.value?.counts ?? {};
}

/** v2 项目文档（合法形状；导航与地址取空表——删除链路不读页面布局）。 */
function v2Project(name: string): Parameters<typeof writeProjectV2>[1] {
  return {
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
  };
}

interface DeleteEnvelope {
  ok: boolean;
  errorKind?: string;
  usage?: { arg: string };
  precondition?: { reason: string; path?: string };
  lock?: Record<string, unknown> | null;
}

/** 直写 collections.json 时条目的形状（与删除片受控算法的直写准备同源）。 */
interface CollectionRecord {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly order: number;
  readonly withdrawn: boolean;
  readonly workIds: readonly string[];
}

describe('v1 项目：两路删除合法请求一律拒写且零副作用（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('wc-del-guard-v1');
    server = started.server;
    root = started.root;
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    // 预置一份回收区清单：拒绝不得动它。
    await seedTrashManifest(root);
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('删除本可删除的作品（直写准备）→ invalid-state path 指向作品文件，全树零副作用，计数不变', async () => {
    // 数据准备改直写（W16 S7 P3 创建防护切片）：创建路由 v1 下已被版本门收口，
    // 「本可删除对象」改由测试直写合法作品文件（删除片受控算法同款先例）；
    // 删除请求、快照、manifest、空目录、计数与 path 等断言保持不变。
    const workId = WORK_CREATED_DIRECT;
    expect(workId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    await writeFile(
      join(root, 'content', 'works', `${workId}.md`),
      writeFrontMatter(
        {
          id: workId,
          kind: 'single',
          title: '直写准备作品',
          text: { 'zh-CN': '直写准备作品的正文说明。' },
          customFields: [],
          createdAt: FIXED_NOW.toISOString(),
          assetId: ASSET_DIRECT,
        },
        '直写准备作品正文。\n',
      ),
      'utf8',
    );

    const countsBefore = await stateCounts(server);
    const trashBefore = await readFile(join(root, '.trash', 'manifest.json'));
    const treeBefore = await snapshotTree(root);

    const response = await api(server, 'POST', `/api/content/work/${workId}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/works/${workId}.md` },
    });

    await waitForLockRelease(root);
    expect(existsSync(join(root, '.txn'))).toBe(false);
    expect(existsSync(join(root, '.gitignore'))).toBe(false);
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await stateCounts(server)).toEqual(countsBefore);
    expect(await readFile(join(root, '.trash', 'manifest.json'))).toEqual(trashBefore);
    // 盘面确实还是 v1：拒写不隐式升版。
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(1);
  });

  it('删除被页面引用的作品（夹具 DW002）→ 版本门先于 referenced 检查，零副作用', async () => {
    const treeBefore = await snapshotTree(root);
    const response = await api(server, `POST`, `/api/content/work/${WORK_REFERENCED}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    // 业务 referenced 判定在回收区写路径里，不可达：门先拒（path 指向作品文件）。
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/works/${WORK_REFERENCED}.md` },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });

  it('删除不存在的作品 → 版本门先于 not-found 检查，零副作用', async () => {
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', `/api/content/work/${MISSING_ID}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/works/${MISSING_ID}.md` },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });

  it('删除本可删除的合集（直写叶子后删）→ invalid-state path 指向索引，零副作用', async () => {
    // 数据准备改直写（W16 S7 P3 创建防护切片）：创建路由 v1 下已被版本门收口，
    // 叶子合集改由测试直改 collections.json 准备（删除片受控算法同款先例）；
    // 删除请求、快照、manifest 与 path 等断言保持不变。
    const collectionId = COLLECTION_CREATED_DIRECT;
    const collectionsPath = join(root, 'content', 'collections.json');
    const collections = JSON.parse(await readFile(collectionsPath, 'utf8')) as CollectionRecord[];
    collections.push({
      id: collectionId,
      parentId: null,
      name: '守卫独删合集',
      order: 9,
      withdrawn: false,
      workIds: [],
    });
    await writeFile(collectionsPath, JSON.stringify(collections), 'utf8');

    const trashBefore = await readFile(join(root, '.trash', 'manifest.json'));
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', `/api/content/collection/${collectionId}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/collections.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await readFile(join(root, '.trash', 'manifest.json'))).toEqual(trashBefore);
  });

  it('删除有子合集的合集（夹具 DC001）→ 版本门先于 has-children 检查，零副作用', async () => {
    const treeBefore = await snapshotTree(root);
    const response = await api(
      server,
      'POST',
      `/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`,
      { body: { confirm: true } },
    );
    expect(response.status).toBe(200);
    // 业务 has-children 判定在回收区写路径里，不可达：门先拒（path 指向索引）。
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/collections.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });

  it('删除不存在的合集（合法 ULID 不在索引）→ 版本门先于 not-found 检查（path 指向索引），零副作用', async () => {
    // 与「不存在作品」同形的 HTTP 对照：v1 下回收区写路径里的 not-found 判定
    // 不可达，门先拒为 invalid-state（path 指向索引），不能直接落 not-found。
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', `/api/content/collection/${MISSING_ID}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/collections.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });
});

describe('原本没有 .trash / .txn / .gitignore 的 v1 项目：拒写后三条路径不被创建（独立实例，验收返修 R2）', () => {
  // 快照口径只含文件：路径集合比对发现不了「空的 .trash 目录被创建」。这里用
  // 两个独立项目（都不预置 .trash/manifest）在拒写前后**显式断言**三条路径不
  // 存在，再叠加全树文件字节比对；预置 manifest 原字节保持的场景由上一 describe
  // 继续覆盖。
  it('作品路：删夹具 DW001 → invalid-state，.trash/.txn/.gitignore 均不存在，全树零副作用', async () => {
    const started = await startServerOnTypical('wc-del-guard-absent-work');
    const { server, root } = started;
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);

      const treeBefore = await snapshotTree(root);
      const response = await api(server, 'POST', `/api/content/work/${WORK_REFERENCED}/delete`, {
        body: { confirm: true },
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: `content/works/${WORK_REFERENCED}.md` },
      });
      await waitForLockRelease(root);
      // 显式证明：拒写没有创建回收区目录、事务目录或 Git 忽略文件
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);
      expectTreesEqual(treeBefore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });

  it('合集路：删夹具 DC001 → invalid-state，.trash/.txn/.gitignore 均不存在，全树零副作用', async () => {
    const started = await startServerOnTypical('wc-del-guard-absent-coll');
    const { server, root } = started;
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);

      const treeBefore = await snapshotTree(root);
      const response = await api(
        server,
        'POST',
        `/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`,
        { body: { confirm: true } },
      );
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/collections.json' },
      });
      await waitForLockRelease(root);
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);
      expectTreesEqual(treeBefore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('路由层校验保留在门之前（v1 实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('wc-del-guard-route');
    server = started.server;
    root = started.root;
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('缺 token → 401 precondition/token（先于门，两路同形）', async () => {
    for (const url of [
      `/api/content/work/${WORK_REFERENCED}/delete`,
      `/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`,
    ]) {
      const response = await api(server, 'POST', url, {
        token: null,
        body: { confirm: true },
      });
      expect(response.status).toBe(401);
      // 传输层失败形状：reason 在信封顶层（与业务 precondition 的嵌套形状不同）。
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        reason: 'token',
      });
    }
  });

  it('confirm 不是 true → usage confirm（先于门，两路同形）', async () => {
    for (const url of [
      `/api/content/work/${WORK_REFERENCED}/delete`,
      `/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`,
    ]) {
      const response = await api(server, 'POST', url, { body: { confirm: false } });
      expect(response.status).toBe(200);
      const envelope = response.json() as DeleteEnvelope;
      expect(envelope.ok).toBe(false);
      expect(envelope.errorKind).toBe('usage');
      expect(envelope.usage?.arg).toBe('confirm');
    }
  });

  it('id 不是 ULID → usage id（先于门，两路同形）', async () => {
    for (const url of [
      '/api/content/work/..%2Fescaped/delete',
      '/api/content/collection/..%2Fescaped/delete',
    ]) {
      const response = await api(server, 'POST', url, { body: { confirm: true } });
      expect(response.status).toBe(200);
      const envelope = response.json() as DeleteEnvelope;
      expect(envelope.ok).toBe(false);
      expect(envelope.errorKind).toBe('usage');
      expect(envelope.usage?.arg).toBe('id');
    }
  });
});

describe('坏 project.json：门内读盘抛错按实际观察信封，零写入（独立实例）', () => {
  it('corrupt → 两路 env 信封零写入；恢复原始 v1 字节后回到版本门拒写', async () => {
    const started = await startServerOnTypical('wc-del-guard-readfail');
    const { server, root } = started;
    const projectFile = join(root, 'project.json');
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const projectBefore = await readFile(projectFile);
      const corrupted = '{ 这不是 JSON';
      await writeFile(projectFile, corrupted);

      const treeBefore = await snapshotTree(root);
      for (const url of [
        `/api/content/work/${WORK_REFERENCED}/delete`,
        `/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`,
      ]) {
        const response = await api(server, 'POST', url, { body: { confirm: true } });
        expect(response.status).toBe(200);
        // 实际观察：版本门 readProjectDocument 抛 ProjectFileError → 既有 ioFailure
        // 信封（env / io-error）。锁层 readSchemaVersion 对坏文件返回 null 放行，
        // 判定落在门内的读盘抛错分支——按观察记录，不改错误形状。
        const envelope = response.json() as {
          ok: boolean;
          errorKind?: string;
          params?: { reason?: string };
        };
        expect(envelope.ok).toBe(false);
        expect(envelope.errorKind).toBe('env');
        expect(envelope.params?.reason).toBe('io-error');
        await waitForLockRelease(root);
      }
      expectTreesEqual(treeBefore, await snapshotTree(root));
      // 损坏的盘面原样保留：服务不悄悄改写项目文档。
      expect(await readFile(projectFile)).toEqual(Buffer.from(corrupted));

      // 恢复原始 v1 字节后重试：回到版本门（不是恢复放行）。对照基线在恢复后取：
      // 前面 treeBefore 记录的是损坏盘面，与恢复后的 project.json 字节必然不同。
      await writeFile(projectFile, projectBefore);
      const treeAfterRestore = await snapshotTree(root);
      for (const [url, expectedPath] of [
        [`/api/content/work/${WORK_REFERENCED}/delete`, `content/works/${WORK_REFERENCED}.md`],
        [`/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`, 'content/collections.json'],
      ] as const) {
        const retry = await api(server, 'POST', url, { body: { confirm: true } });
        expect(retry.json()).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state', path: expectedPath },
        });
      }
      expectTreesEqual(treeAfterRestore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('未来版本：锁层拦截不绕门（独立实例）', () => {
  it('schemaVersion=99 → precondition/invalid-state（不带 path）零写入；恢复后带 path', async () => {
    const started = await startServerOnTypical('wc-del-guard-future');
    const { server, root } = started;
    const projectFile = join(root, 'project.json');
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const projectBefore = await readFile(projectFile);
      const future = JSON.parse(projectBefore.toString('utf8')) as Record<string, unknown>;
      future['schemaVersion'] = 99;
      await writeFile(projectFile, JSON.stringify(future, null, 2));

      const treeBefore = await snapshotTree(root);
      for (const url of [
        `/api/content/work/${WORK_REFERENCED}/delete`,
        `/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`,
      ]) {
        const response = await api(server, 'POST', url, { body: { confirm: true } });
        expect(response.status).toBe(200);
        // 未来版本在锁的写权限判定就被拦（precondition / invalid-state，不带 path）；
        // 版本门的 !ok 分支是第二道防线。无论走哪层，写都不发生。
        // 精确断言（验收返修 R2）：toEqual 校验 precondition 恰为
        // { reason: 'invalid-state' }——**不得携带 path 键**，与带 path 的新门可区分。
        const envelope = response.json() as DeleteEnvelope;
        expect(envelope.ok).toBe(false);
        expect(envelope.errorKind).toBe('precondition');
        expect(envelope.precondition).toEqual({ reason: 'invalid-state' });
        await waitForLockRelease(root);
      }
      expectTreesEqual(treeBefore, await snapshotTree(root));

      await writeFile(projectFile, projectBefore);
      // 对照基线在恢复后取：前面 treeBefore 记录的是未来版本盘面。
      const treeAfterRestore = await snapshotTree(root);
      for (const url of [
        `/api/content/work/${WORK_REFERENCED}/delete`,
        `/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`,
      ]) {
        const restored = await api(server, 'POST', url, { body: { confirm: true } });
        expect(restored.json()).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: {
            reason: 'invalid-state',
            path: url.includes('/work/')
              ? `content/works/${WORK_REFERENCED}.md`
              : 'content/collections.json',
          },
        });
      }
      expectTreesEqual(treeAfterRestore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('锁冲突与同请求恢复·作品路：升 v2 后同一请求仍被拒（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let lockFile: string;
  /** 保存的同一请求：三步（locked / 释放后 / 升 v2 后）URL、body、headers 完全相同。 */
  let saved: SavedRequest;

  beforeAll(async () => {
    const started = await startServerOnTypical('wc-del-guard-lock-work');
    server = started.server;
    root = started.root;
    lockFile = join(root, '.lock');
    saved = {
      method: 'POST',
      url: `/api/content/work/${WORK_REFERENCED}/delete`,
      body: { confirm: true },
    };
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('持有测试自置的产品锁 → locked 且零写入', async () => {
    await writeFile(
      lockFile,
      JSON.stringify({
        pid: 999_999,
        host: 'OTHER-HOST',
        startedAt: '2026-10-17T00:00:00.000Z',
        appVersion: '0.0.0-other',
        mode: 'process',
      }),
      'utf8',
    );
    // 本步的对照基线在自置锁之后取：.lock 是测试自己写的，本步结束它仍在原地
    //（由下一步释放），所以这里不等待锁释放，快照也排除 .lock 本身。
    const baseline = await snapshotTree(root);
    const blocked = await sendSaved(server, saved);
    expect(blocked.status).toBe(200);
    expect(blocked.json()).toMatchObject({
      ok: false,
      errorKind: 'locked',
      lock: { pid: 999_999, host: 'OTHER-HOST', mode: 'process' },
    });
    expectTreesEqual(baseline, await snapshotTree(root));
  });

  it('只释放测试自置锁后，同一请求先落版本门（v1 invalid-state，零写入）', async () => {
    // 只移除测试自己放置的锁文件（本临时项目内）；不触碰其他工作树或用户项目。
    await rm(lockFile, { force: true });
    const baseline = await snapshotTree(root);
    const released = await sendSaved(server, saved);
    expect(released.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/works/${WORK_REFERENCED}.md` },
    });
    await waitForLockRelease(root);
    expectTreesEqual(baseline, await snapshotTree(root));
  });

  it('同实例外部显式换合法 v2 文档（不重新 open）后重发同一请求：仍被拒且零写入', async () => {
    // 外部显式准备：同 root 换 v2 项目文档，不重新 open，请求描述原样重发。
    // 删除未获 block-project 用途：默认锁用途版本上限（supported=1）先拦，
    // 真实 v2 到不了版本门——按实际锁层形状断言，不把升 v2 写成必成功。
    // 对照基线在本步开头（换盘之后）取，零写入断言只对本步的请求负责。
    await writeProjectV2(root, v2Project('wc-del-guard-lock-work-v2'));
    const baseline = await snapshotTree(root);
    const retry = await sendSaved(server, saved);
    expect(retry.status).toBe(200);
    // 精确断言（验收返修 R2）：锁层拒绝 **不带 path**，与带 path 的新门可区分。
    const envelope = retry.json() as DeleteEnvelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({ reason: 'invalid-state' });
    expectTreesEqual(baseline, await snapshotTree(root));
    // 盘面 v2 保持原样（未被改回 v1，也未被写入删除产物）。
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(2);
  });
});

describe('锁冲突与同请求恢复·合集路：升 v2 后同一请求仍被拒（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let lockFile: string;
  let saved: SavedRequest;

  beforeAll(async () => {
    const started = await startServerOnTypical('wc-del-guard-lock-coll');
    server = started.server;
    root = started.root;
    lockFile = join(root, '.lock');
    saved = {
      method: 'POST',
      url: `/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`,
      body: { confirm: true },
    };
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('持有测试自置的产品锁 → locked 且零写入', async () => {
    await writeFile(
      lockFile,
      JSON.stringify({
        pid: 999_999,
        host: 'OTHER-HOST',
        startedAt: '2026-10-17T00:00:00.000Z',
        appVersion: '0.0.0-other',
        mode: 'process',
      }),
      'utf8',
    );
    const baseline = await snapshotTree(root);
    const blocked = await sendSaved(server, saved);
    expect(blocked.status).toBe(200);
    expect(blocked.json()).toMatchObject({
      ok: false,
      errorKind: 'locked',
      lock: { pid: 999_999, host: 'OTHER-HOST', mode: 'process' },
    });
    expectTreesEqual(baseline, await snapshotTree(root));
  });

  it('只释放测试自置锁后，同一请求先落版本门（v1 invalid-state，零写入）', async () => {
    await rm(lockFile, { force: true });
    const baseline = await snapshotTree(root);
    const released = await sendSaved(server, saved);
    expect(released.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'content/collections.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(baseline, await snapshotTree(root));
  });

  it('同实例外部显式换合法 v2 文档（不重新 open）后重发同一请求：仍被拒且零写入', async () => {
    await writeProjectV2(root, v2Project('wc-del-guard-lock-coll-v2'));
    const baseline = await snapshotTree(root);
    const retry = await sendSaved(server, saved);
    expect(retry.status).toBe(200);
    // 精确断言（验收返修 R2）：锁层拒绝 **不带 path**，与带 path 的新门可区分。
    const envelope = retry.json() as DeleteEnvelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({ reason: 'invalid-state' });
    expectTreesEqual(baseline, await snapshotTree(root));
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(2);
  });
});

describe('真实 v2 项目：两路删除现状拒写零副作用（独立实例）', () => {
  it('外部准备合法 v2 → open → 两路按实际锁层结果拒写', async () => {
    const started = await startServerOnTypical('wc-del-guard-v2');
    const { server, root } = started;
    try {
      // 外部显式准备合法 v2 文档（保留夹具的 works / collections），再 open。
      await writeProjectV2(root, v2Project('wc-del-guard-v2'));
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      const treeBefore = await snapshotTree(root);
      for (const url of [
        `/api/content/work/${WORK_REFERENCED}/delete`,
        `/api/content/collection/${COLLECTION_WITH_CHILDREN}/delete`,
      ]) {
        const response = await api(server, 'POST', url, { body: { confirm: true } });
        expect(response.status).toBe(200);
        // 现状固定：deleteWork / deleteCollection 用默认 withWriteLock 用途，
        // v2 被版本上限拒绝（precondition / invalid-state，不带 path）。这不是
        // 「产品已支持 v2 删除」，而是 Q03 未裁决下的既有拒绝面。
        // 精确断言（验收返修 R2）：precondition 恰为 { reason }，不带 path。
        const envelope = response.json() as DeleteEnvelope;
        expect(envelope.ok).toBe(false);
        expect(envelope.errorKind).toBe('precondition');
        expect(envelope.precondition).toEqual({ reason: 'invalid-state' });
        await waitForLockRelease(root);
      }
      expectTreesEqual(treeBefore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});
