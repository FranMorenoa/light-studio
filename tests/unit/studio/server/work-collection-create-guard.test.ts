/**
 * W16 S7 P3 · 作品与合集创建两路 v1 只读防护（矩阵 G01 创建写面，ADR-0078 /
 * D-227，data-model.md §11.3-5/6）。
 *
 * 覆盖：v1 项目下 `POST /api/content/work` 与 `POST /api/content/collection` 的
 * 合法与「类型合法但业务非法」请求（单图、组照缺省/显式合法 cover、非法
 * cover ∉ members、缺资产、根级/带 parentId 合集）一律
 * `precondition / invalid-state` 拒写且**全树递归零副作用**；版本门是 InsideLock
 * 内首个业务步骤，先于 v1-only `loadLayersTolerant`、素材存在性 / cover /
 * 父合集存在性等业务校验、新 ID 与时间生成、目录创建、schema 校验、落盘与
 * `onFilesWritten`。ID 与通知的取证口径三层分列（验收返修 R2）：真实 HTTP
 * 只证明**信封未返回 `value.id`、counts 不增长、原文件/路径不变**（未直接
 * 监听通知事件）；双层受控 v1 对照锚（见算法文件）直接证明 idCalls/written
 * 收集器与 loader 替身零调用；门先于 newId/onFilesWritten 由产品调用链
 * （门为 InsideLock 首个业务步骤）支持。路由层 token / body / kind / members /
 * name / parentId 类型校验保留在门之前；root 未 open 与真实锁冲突优先级保留。
 *
 * 同请求三步链（验收口径，Q03 开放 v2 创建后与 import-write-guard 同款）：测试
 * 自置产品锁 → locked → 只释放自己的锁 → v1 新门带 path 拒绝 → 同一服务实例
 * **外部显式**换合法 v2 文档（不重新 open）→ 重发完全同一 method / URL / body /
 * headers → **成功写入落盘**（已获 block-project 锁用途 + v2 兼容内容读取），
 * `project.json` 逐字节保持 v2。v1 / 未来版本 / 坏文件 / 他人锁四条拒绝路径原样保留。
 *
 * 零副作用快照口径：HTTP 返回且产品锁释放（`.lock` 消失）后采集；覆盖全树
 * 递归路径集合与原始字节（含预置 `.trash/manifest.json` 原样保持、`.gitignore`
 * 与 `.txn` 原本不存在不被创建）；不制造未完成事务。坏 project.json 与未来版本
 * 按**实际观察**信封记录（坏 JSON 解析抛错已由真实 HTTP 验证；系统级读盘故障
 * 未模拟），不强行声称命中门内分支。
 *
 * 全部用例无产品锁 / 读盘 / 版本门 mock，走真实本地 HTTP。正向创建算法回归在
 * work-collection-create-algorithm.test.ts（双层受控权限环境：锁层 + v1-only
 * loader 版本适配边界，另见该文件头说明）。
 */

import { existsSync } from 'node:fs';
import { mkdir as mkdirAsync, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const ASSET_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DA009';
const ASSET_RIDGE_02 = '01JD8Q2W3X4Y5Z6A7B8C9DA002';
const ASSET_RIDGE_03 = '01JD8Q2W3X4Y5Z6A7B8C9DA003';
const MISSING_ASSET = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
const COLLECTION_WITH_CHILDREN = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const MISSING_COLLECTION = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';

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

/** v2 项目文档（合法形状；导航与地址取空表——创建链路不读页面布局）。 */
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

interface CreateEnvelope {
  ok: boolean;
  errorKind?: string;
  usage?: { arg: string };
  precondition?: { reason: string; path?: string };
  lock?: Record<string, unknown> | null;
  value?: { id?: string };
}

describe('v1 项目：两路创建合法请求一律拒写且零副作用（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('wc-create-guard-v1');
    server = started.server;
    root = started.root;
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    // 预置一份回收区清单：拒绝不得动它（本 describe 不经创建路由，预置即最终态）。
    await seedTrashManifest(root);
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('建单图作品 → invalid-state path project.json，信封未返回 id，全树零副作用，计数不变，盘面仍 v1', async () => {
    const countsBefore = await stateCounts(server);
    const trashBefore = await readFile(join(root, '.trash', 'manifest.json'));
    const treeBefore = await snapshotTree(root);

    const response = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'single', assetId: ASSET_WILDERNESS },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as CreateEnvelope;
    expect(envelope).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    // 取证口径（返修 R2）：这里只证明**信封未返回 id**；newId 未被调用由双层
    // 受控 v1 对照锚的 idCalls 零记录直接证明，门先于 newId 由产品调用链支持
    // （HTTP 层没有 newId 调用计数观测）。
    expect(envelope.value?.id).toBeUndefined();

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

  it('建组照（缺省 cover）→ invalid-state path project.json，零副作用', async () => {
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'series', members: [ASSET_RIDGE_03, ASSET_RIDGE_02] },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });

  it('建组照（显式 cover ∈ members）→ 版本门先于 cover 校验（path project.json），零副作用', async () => {
    // 旧实现这一请求合法（cover 校验通过后落盘）；新门之下业务 cover 检查不可达。
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/content/work', {
      body: {
        kind: 'series',
        members: [ASSET_RIDGE_02, ASSET_RIDGE_03],
        coverAssetId: ASSET_RIDGE_03,
      },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });

  it('引用不存在的 asset → 版本门先于 not-found 业务检查（path project.json），零副作用', async () => {
    // 旧实现回 precondition / not-found（path content/assets.json）；门之下不可达。
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'single', assetId: MISSING_ASSET },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });

  it('建根级合集 → invalid-state path content/collections.json，零副作用', async () => {
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/content/collection', {
      body: { name: '守卫独建合集' },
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

  it('建子合集（parentId 指向夹具 DC001）→ invalid-state path content/collections.json，零副作用', async () => {
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/content/collection', {
      body: { name: '守卫子合集', parentId: COLLECTION_WITH_CHILDREN },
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

  it('建子合集（parentId 不存在）→ 版本门先于父合集存在性检查（path content/collections.json），零副作用', async () => {
    // 旧实现回 precondition / not-found（path content/collections.json）；门之下不可达。
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/content/collection', {
      body: { name: '孤儿合集', parentId: MISSING_COLLECTION },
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

describe('原本没有 .trash / .txn / .gitignore 的 v1 项目：拒写后三条路径不被创建（独立实例）', () => {
  // 快照口径只含文件：路径集合比对发现不了「空的 .trash 目录被创建」。这里用
  // 三个独立项目（都不预置 .trash/manifest）在拒写前后**显式断言**三条路径不
  // 存在，再叠加全树文件字节比对；预置 manifest 原字节保持的场景由上一 describe
  // 继续覆盖。第三例（验收返修 R1）固定「类型合法但业务非法」的非法 cover
  // 请求也由版本门先拒，而非落到业务 cover-not-in-members 信封。
  it('作品路：建单图 → invalid-state，.trash/.txn/.gitignore 均不存在，全树零副作用', async () => {
    const started = await startServerOnTypical('wc-create-guard-absent-work');
    const { server, root } = started;
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);

      const treeBefore = await snapshotTree(root);
      const response = await api(server, 'POST', '/api/content/work', {
        body: { kind: 'single', assetId: ASSET_WILDERNESS },
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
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

  it('合集路：建根级合集 → invalid-state，.trash/.txn/.gitignore 均不存在，全树零副作用', async () => {
    const started = await startServerOnTypical('wc-create-guard-absent-coll');
    const { server, root } = started;
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);

      const treeBefore = await snapshotTree(root);
      const response = await api(server, 'POST', '/api/content/collection', {
        body: { name: '守卫独建合集' },
      });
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

  it('非法 cover（members=[山径02]、coverAssetId=山径03，两素材真实存在）→ 版本门先于 cover 业务检查（path project.json，不回 cover-not-in-members），.trash/.txn/.gitignore 均不存在，全树零副作用，计数不变（返修 R1）', async () => {
    // 类型合法但业务非法：coverAssetId ∉ members——旧实现应回业务
    // precondition / cover-not-in-members；v1 新门之下业务检查不可达，必须由
    // 版本门先拒为 invalid-state + path project.json（原任务书「cover 不属于
    // members 等业务条件也须被版本门先拒」的 HTTP 固定；受控算法文件的
    // cover-not-in-members 用例验证的是门放行后的业务层行为，不能替代本例）。
    const started = await startServerOnTypical('wc-create-guard-absent-badcover');
    const { server, root } = started;
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);

      const countsBefore = await stateCounts(server);
      const treeBefore = await snapshotTree(root);
      const response = await api(server, 'POST', '/api/content/work', {
        body: {
          kind: 'series',
          members: [ASSET_RIDGE_02],
          coverAssetId: ASSET_RIDGE_03,
        },
      });
      expect(response.status).toBe(200);
      // 精确形状：invalid-state + path project.json；不得回 cover-not-in-members。
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });

      await waitForLockRelease(root);
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);
      expectTreesEqual(treeBefore, await snapshotTree(root));
      expect(await stateCounts(server)).toEqual(countsBefore);
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('路由层校验保留在门之前（v1 实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('wc-create-guard-route');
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
    for (const [url, body] of [
      ['/api/content/work', { kind: 'single', assetId: ASSET_WILDERNESS }],
      ['/api/content/collection', { name: '守卫独建合集' }],
    ] as const) {
      const response = await api(server, 'POST', url, { token: null, body });
      expect(response.status).toBe(401);
      // 传输层失败形状：reason 在信封顶层（与业务 precondition 的嵌套形状不同）。
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        reason: 'token',
      });
    }
  });

  it('body 不是对象 → usage body（先于门，两路同形）', async () => {
    for (const url of ['/api/content/work', '/api/content/collection']) {
      const response = await api(server, 'POST', url, { body: 42 });
      expect(response.status).toBe(200);
      const envelope = response.json() as CreateEnvelope;
      expect(envelope.ok).toBe(false);
      expect(envelope.errorKind).toBe('usage');
      expect(envelope.usage?.arg).toBe('body');
    }
  });

  it('kind 非法 / assetId 不是字符串 / members 不是字符串数组 → usage（先于门）', async () => {
    const badKind = await api(server, 'POST', '/api/content/work', { body: { kind: 'album' } });
    expect((badKind.json() as CreateEnvelope).errorKind).toBe('usage');
    expect((badKind.json() as CreateEnvelope).usage?.arg).toBe('kind');

    const badAsset = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'single', assetId: 42 },
    });
    expect((badAsset.json() as CreateEnvelope).usage?.arg).toBe('assetId');

    const badMembers = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'series', members: [1, 2] },
    });
    expect((badMembers.json() as CreateEnvelope).usage?.arg).toBe('members');
  });

  it('name 不是字符串 / parentId 不是字符串或 null → usage（先于门）', async () => {
    const badName = await api(server, 'POST', '/api/content/collection', { body: { name: 42 } });
    expect((badName.json() as CreateEnvelope).errorKind).toBe('usage');
    expect((badName.json() as CreateEnvelope).usage?.arg).toBe('name');

    const badParent = await api(server, 'POST', '/api/content/collection', {
      body: { name: '守卫子合集', parentId: 7 },
    });
    expect((badParent.json() as CreateEnvelope).usage?.arg).toBe('parentId');
  });
});

describe('root 未 open：两路 not-a-project（独立实例，服务层 root 判空先于门）', () => {
  it('不调用 /api/open → 两路 precondition / not-a-project，零写入', async () => {
    const started = await startServerOnTypical('wc-create-guard-unopened');
    const { server, root } = started;
    try {
      const treeBefore = await snapshotTree(root);
      for (const [url, body] of [
        ['/api/content/work', { kind: 'single', assetId: ASSET_WILDERNESS }],
        ['/api/content/collection', { name: '守卫独建合集' }],
      ] as const) {
        const response = await api(server, 'POST', url, { body });
        expect(response.status).toBe(200);
        expect(response.json()).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'not-a-project' },
        });
      }
      expectTreesEqual(treeBefore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('坏 project.json：门内读盘抛错按实际观察信封，零写入（独立实例）', () => {
  it('corrupt → 两路 env 信封零写入；恢复原始 v1 字节后回到版本门拒写', async () => {
    const started = await startServerOnTypical('wc-create-guard-readfail');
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
      for (const [url, body] of [
        ['/api/content/work', { kind: 'single', assetId: ASSET_WILDERNESS }],
        ['/api/content/collection', { name: '守卫独建合集' }],
      ] as const) {
        const response = await api(server, 'POST', url, { body });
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
      const workRetry = await api(server, 'POST', '/api/content/work', {
        body: { kind: 'single', assetId: ASSET_WILDERNESS },
      });
      expect(workRetry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      const collRetry = await api(server, 'POST', '/api/content/collection', {
        body: { name: '守卫独建合集' },
      });
      expect(collRetry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/collections.json' },
      });
      expectTreesEqual(treeAfterRestore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('未来版本：锁层拦截不绕门（独立实例）', () => {
  it('schemaVersion=99 → precondition/invalid-state（不带 path）零写入；恢复后带 path', async () => {
    const started = await startServerOnTypical('wc-create-guard-future');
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
      for (const [url, body] of [
        ['/api/content/work', { kind: 'single', assetId: ASSET_WILDERNESS }],
        ['/api/content/collection', { name: '守卫独建合集' }],
      ] as const) {
        const response = await api(server, 'POST', url, { body });
        expect(response.status).toBe(200);
        // 未来版本在锁的写权限判定就被拦（precondition / invalid-state，不带 path）；
        // 版本门的 !ok 分支是第二道防线。无论走哪层，写都不发生。
        // 精确断言（删除片返修 R2 同款口径）：toEqual 校验 precondition 恰为
        // { reason: 'invalid-state' }——**不得携带 path 键**，与带 path 的新门可区分。
        const envelope = response.json() as CreateEnvelope;
        expect(envelope.ok).toBe(false);
        expect(envelope.errorKind).toBe('precondition');
        expect(envelope.precondition).toEqual({ reason: 'invalid-state' });
        await waitForLockRelease(root);
      }
      expectTreesEqual(treeBefore, await snapshotTree(root));

      await writeFile(projectFile, projectBefore);
      // 对照基线在恢复后取：前面 treeBefore 记录的是未来版本盘面。
      const treeAfterRestore = await snapshotTree(root);
      const workRetry = await api(server, 'POST', '/api/content/work', {
        body: { kind: 'single', assetId: ASSET_WILDERNESS },
      });
      expect(workRetry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      const collRetry = await api(server, 'POST', '/api/content/collection', {
        body: { name: '守卫独建合集' },
      });
      expect(collRetry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/collections.json' },
      });
      expectTreesEqual(treeAfterRestore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('锁冲突与同请求恢复·作品路：升 v2 后同一请求放行落盘（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let lockFile: string;
  /** 保存的同一请求：三步（locked / 释放后 / 升 v2 后）URL、body、headers 完全相同。 */
  let saved: SavedRequest;

  beforeAll(async () => {
    const started = await startServerOnTypical('wc-create-guard-lock-work');
    server = started.server;
    root = started.root;
    lockFile = join(root, '.lock');
    saved = {
      method: 'POST',
      url: '/api/content/work',
      body: { kind: 'single', assetId: ASSET_WILDERNESS },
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
    //（由下一步释放），所以这里不等待锁释放，快照也排除 .lock 本身（前后都含
    // 同一字节，比对不受影响）。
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
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(baseline, await snapshotTree(root));
  });

  it('同实例外部显式换合法 v2 文档（不重新 open）后重发同一请求：成功落盘且 project.json 保持 v2', async () => {
    await writeProjectV2(root, v2Project('wc-create-guard-lock-work-v2'));
    const projectBefore = await readFile(join(root, 'project.json'));
    const retry = await sendSaved(server, saved);
    expect(retry.status).toBe(200);
    const envelope = retry.json() as CreateEnvelope;
    expect(envelope.ok).toBe(true);
    const createdId = envelope.value?.id ?? '';
    expect(createdId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(existsSync(join(root, 'content', 'works', `${createdId}.md`))).toBe(true);
    await waitForLockRelease(root);
    // 盘面 v2 逐字节保持（未被改回 v1，也未被创建链路改写 project.json）。
    expect(await readFile(join(root, 'project.json'))).toEqual(projectBefore);
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(2);
  });
});

describe('锁冲突与同请求恢复·合集路：升 v2 后同一请求放行落盘（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let lockFile: string;
  let saved: SavedRequest;

  beforeAll(async () => {
    const started = await startServerOnTypical('wc-create-guard-lock-coll');
    server = started.server;
    root = started.root;
    lockFile = join(root, '.lock');
    saved = {
      method: 'POST',
      url: '/api/content/collection',
      body: { name: '守卫独建合集' },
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

  it('同实例外部显式换合法 v2 文档（不重新 open）后重发同一请求：成功追加合集且 project.json 保持 v2', async () => {
    await writeProjectV2(root, v2Project('wc-create-guard-lock-coll-v2'));
    const projectBefore = await readFile(join(root, 'project.json'));
    const retry = await sendSaved(server, saved);
    expect(retry.status).toBe(200);
    const envelope = retry.json() as CreateEnvelope;
    expect(envelope.ok).toBe(true);
    const createdId = envelope.value?.id ?? '';
    expect(createdId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    await waitForLockRelease(root);
    const collections = JSON.parse(
      await readFile(join(root, 'content', 'collections.json'), 'utf8'),
    ) as Array<{ id: string; name: string }>;
    expect(
      collections.some((entry) => entry.id === createdId && entry.name === '守卫独建合集'),
    ).toBe(true);
    expect(await readFile(join(root, 'project.json'))).toEqual(projectBefore);
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(2);
  });
});

describe('真实 v2 项目：两路创建开放写入并落盘（独立实例）', () => {
  it('外部准备合法 v2 → open → 两路依次创建作品与合集均成功且 project.json 保持 v2', async () => {
    const started = await startServerOnTypical('wc-create-guard-v2');
    const { server, root } = started;
    try {
      // 外部显式准备合法 v2 文档（保留夹具的 works / collections），再 open。
      await writeProjectV2(root, v2Project('wc-create-guard-v2'));
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      const projectBefore = await readFile(join(root, 'project.json'));
      const workResponse = await api(server, 'POST', '/api/content/work', {
        body: { kind: 'single', assetId: ASSET_WILDERNESS },
      });
      expect(workResponse.status).toBe(200);
      const workEnvelope = workResponse.json() as CreateEnvelope;
      expect(workEnvelope.ok).toBe(true);
      const createdWorkId = workEnvelope.value?.id ?? '';
      expect(createdWorkId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
      expect(existsSync(join(root, 'content', 'works', `${createdWorkId}.md`))).toBe(true);
      await waitForLockRelease(root);

      const collResponse = await api(server, 'POST', '/api/content/collection', {
        body: { name: '守卫独建合集' },
      });
      expect(collResponse.status).toBe(200);
      const collEnvelope = collResponse.json() as CreateEnvelope;
      expect(collEnvelope.ok).toBe(true);
      const createdCollId = collEnvelope.value?.id ?? '';
      expect(createdCollId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
      await waitForLockRelease(root);

      const collections = JSON.parse(
        await readFile(join(root, 'content', 'collections.json'), 'utf8'),
      ) as Array<{ id: string; name: string }>;
      expect(
        collections.some((entry) => entry.id === createdCollId && entry.name === '守卫独建合集'),
      ).toBe(true);
      expect(await readFile(join(root, 'project.json'))).toEqual(projectBefore);
    } finally {
      await stopServer(server, root);
    }
  });
});
