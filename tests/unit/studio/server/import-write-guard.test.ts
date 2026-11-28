/**
 * W16 S7 P3 · v1 导入写入口只读防护 + W16 F1-B Stage B · 真实 v2 导入成功路径
 * （矩阵 G01 的 `/api/import/apply` 写面，ADR-0078 / D-227；ADR-0084 / D-235）。
 *
 * 覆盖：v1 项目下 apply 的合法请求（createWorks:false、缺 assets.json 首次
 * 导入、空批次、全重复批次）一律 `precondition / invalid-state`（path:
 * `project.json`——导入没有目标实体相对路径可指）拒写且**全树递归零副作用**；
 * `createWorks:true` 在 v2 写入范围收窄后一律 `usage`，先于版本门与锁；
 * 路由层 token / body 形状校验保留在门之前；真实锁冲突（locked）优先级保留；
 * scan 只读链路在 v1 / v2 都继续可用。
 *
 * 同请求三步链（验收口径，D-235 起）：测试自置产品锁 → locked → 只释放自置锁 →
 * 同请求 v1 版本门拒写 → 同一服务实例**外部显式**换合法 v2 文档（不重新 open）→
 * 重发保存的同一请求（method / URL / body / headers 不变）→ **成功导入**——v2 已
 * 获 block-project 写权限用途（ADR-0084），素材链落盘且 `project.json` 保持 v2；
 * v1 / 未来版本 / 坏文件 / 他人锁四条拒绝路径行为原样保留（不放开旧或未知格式）。
 *
 * 零副作用快照口径（v1 与拒绝路径）：HTTP 返回且产品锁释放（`.lock` 消失）后采集；
 * 覆盖全树递归路径集合与原始字节（含预置的 `.trash/manifest.json` 原样保持、
 * `.gitignore` 与 `.txn` 原本不存在不被创建）；不制造未完成事务。坏 project.json
 * 与未来版本按**实际观察**信封记录，不强行声称命中门内分支。v2 成功路径的断言
 * 针对「新增产物 + 既有内容文件字节不变」：单测 `backgroundDerivation:false`
 * （helpers），无后台派生补全污染；`assets/public/` 只断言缩略图目录在位，不做
 * 全树相等（导入本就要新增派生文件）。
 *
 * 「拒绝先于读外部图片」只有代码路径证据（版本门是 `applyInsideLock` 的第一条
 * 语句），本文件不做读侧探针。全部用例无产品锁 / 读盘 mock，走真实本地 HTTP。
 */

import { existsSync } from 'node:fs';
import { cp, mkdir as mkdirAsync, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { gitChangedPaths, gitCommitCount, initGitRepo } from './helpers.js';
import {
  api,
  freshDir,
  makePng,
  startServerOnTypical,
  stopServer,
  type StudioServer,
} from './helpers.js';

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

/** v2 项目文档（合法形状；导航与地址取空表——导入不读页面）。 */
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

/** 一批可导入的源照片（隔离临时目录，不进项目树）。 */
async function makePhotos(name: string): Promise<string> {
  const dir = await freshDir(name);
  await mkdirAsync(dir, { recursive: true });
  await writeFile(join(dir, 'guard-a.png'), makePng(8, 8, 210));
  await writeFile(join(dir, 'guard-b.png'), makePng(12, 6, 95));
  return dir;
}

interface ApplyEnvelope {
  ok: boolean;
  errorKind?: string;
  usage?: { arg: string };
  precondition?: { reason: string; path?: string };
  lock?: Record<string, unknown> | null;
}

describe('v1 项目：apply 合法请求一律拒写且零副作用（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let photosDir: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('import-guard-v1');
    server = started.server;
    root = started.root;
    photosDir = await makePhotos('import-guard-photos');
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

  it('v1 正常批次（createWorks:false）→ invalid-state path project.json，全树零副作用，计数不变', async () => {
    const countsBefore = await stateCounts(server);
    const treeBefore = await snapshotTree(root);

    const response = await api(server, 'POST', '/api/import/apply', {
      body: {
        directory: photosDir,
        files: [join(photosDir, 'guard-a.png'), join(photosDir, 'guard-b.png')],
        createWorks: false,
      },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });

    await waitForLockRelease(root);
    expect(existsSync(join(root, '.txn'))).toBe(false);
    expect(existsSync(join(root, '.gitignore'))).toBe(false);
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await stateCounts(server)).toEqual(countsBefore);
    // 盘面确实还是 v1：拒写不隐式升版。
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(1);
  });

  it('createWorks:false → 同款拒写，零副作用', async () => {
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/import/apply', {
      body: {
        directory: photosDir,
        files: [join(photosDir, 'guard-a.png')],
        createWorks: false,
      },
    });
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });

  it('空批次 files:[] → 仍拒写（版本门先于锁内一切动作）', async () => {
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/import/apply', {
      body: { directory: photosDir, files: [], createWorks: false },
    });
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });

  it('全重复批次 → 重复判定不可达，照样拒写；预置回收区清单字节保持', async () => {
    // 用夹具首条 asset 的原件字节造「全重复」源（与既有 import.test.ts 同款做法）。
    const assets = JSON.parse(await readFile(join(root, 'content', 'assets.json'), 'utf8')) as {
      originalPath: string;
    }[];
    const dupSource = join(root, assets[0]!.originalPath);
    const dupDir = await freshDir('import-guard-dup');
    await mkdirAsync(dupDir, { recursive: true });
    await cp(dupSource, join(dupDir, 'dup.png'));

    const trashBefore = await readFile(join(root, '.trash', 'manifest.json'));
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/import/apply', {
      body: { directory: dupDir, files: [join(dupDir, 'dup.png')], createWorks: false },
    });
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await readFile(join(root, '.trash', 'manifest.json'))).toEqual(trashBefore);
  });

  it('缺 content/assets.json 的首次导入 → 拒写且索引不被创建（目录/索引原不存在场景）', async () => {
    // 复现口径：typical 副本删掉 assets.json，等价于 init 出来还没导过素材的项目。
    const started = await startServerOnTypical('import-guard-empty');
    const emptyServer = started.server;
    const emptyRoot = started.root;
    try {
      await rm(join(emptyRoot, 'content', 'assets.json'));
      expect(
        (await api(emptyServer, 'POST', '/api/open', { body: { root: emptyRoot } })).json(),
      ).toMatchObject({ ok: true });
      const dir = await freshDir('import-guard-empty-photos');
      await mkdirAsync(dir, { recursive: true });
      await writeFile(join(dir, 'first.png'), makePng(8, 8, 7));

      const treeBefore = await snapshotTree(emptyRoot);
      const response = await api(emptyServer, 'POST', '/api/import/apply', {
        body: { directory: dir, files: [join(dir, 'first.png')], createWorks: false },
      });
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      await waitForLockRelease(emptyRoot);
      // 全树零副作用：assets.json 依旧不存在；originals/public 不新增任何文件
      //（夹具本就带 assets/originals，是否新增由全树比对判定）。
      expect(existsSync(join(emptyRoot, 'content', 'assets.json'))).toBe(false);
      expectTreesEqual(treeBefore, await snapshotTree(emptyRoot));
    } finally {
      await stopServer(emptyServer, emptyRoot);
    }
  });

  it('scan 只读链路继续可用（同实例）', async () => {
    const response = await api(server, 'POST', '/api/import/scan', {
      body: { directory: photosDir },
    });
    const envelope = response.json() as {
      ok: boolean;
      value?: { candidates: unknown[] };
    };
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.candidates.length).toBe(2);
  });
});

describe('路由层校验保留在门之前（v1 实例）', () => {
  let server: StudioServer;
  let root: string;
  let photosDir: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('import-guard-route');
    server = started.server;
    root = started.root;
    photosDir = await makePhotos('import-guard-route-photos');
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('缺 token → 401 precondition/token（先于门）', async () => {
    const response = await api(server, 'POST', '/api/import/apply', {
      token: null,
      body: { directory: photosDir, files: [], createWorks: false },
    });
    expect(response.status).toBe(401);
    // 传输层失败形状：reason 在信封顶层（与业务 precondition 的嵌套形状不同）。
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      reason: 'token',
    });
  });

  it('body 非对象 / directory 空串 / files 非字符串数组 / createWorks 非 false → usage（先于门）', async () => {
    const cases: { body: unknown; arg: string }[] = [
      { body: '不是对象', arg: 'body' },
      { body: { directory: '', files: [], createWorks: false }, arg: 'directory' },
      { body: { directory: photosDir, files: 'nope', createWorks: false }, arg: 'files' },
      { body: { directory: photosDir, files: [42], createWorks: false }, arg: 'files' },
      { body: { directory: photosDir, files: [], createWorks: 'yes' }, arg: 'createWorks' },
      { body: { directory: photosDir, files: [], createWorks: true }, arg: 'createWorks' },
      { body: { directory: photosDir, files: [] }, arg: 'createWorks' },
    ];
    for (const { body, arg } of cases) {
      const response = await api(server, 'POST', '/api/import/apply', { body });
      expect(response.status).toBe(200);
      const envelope = response.json() as ApplyEnvelope;
      expect(envelope.ok).toBe(false);
      expect(envelope.errorKind).toBe('usage');
      expect(envelope.usage?.arg).toBe(arg);
    }
  });
});

describe('坏 project.json：门内读盘抛错按实际观察信封，零写入（独立实例）', () => {
  it('corrupt → env 信封零写入；恢复原始 v1 字节后回到版本门拒写', async () => {
    const started = await startServerOnTypical('import-guard-readfail');
    const { server, root } = started;
    const projectFile = join(root, 'project.json');
    const photos = await makePhotos('import-guard-readfail-photos');
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const projectBefore = await readFile(projectFile);
      const corrupted = '{ 这不是 JSON';
      await writeFile(projectFile, corrupted);

      const treeBefore = await snapshotTree(root);
      const response = await api(server, 'POST', '/api/import/apply', {
        body: { directory: photos, files: [join(photos, 'guard-a.png')], createWorks: false },
      });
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
      expectTreesEqual(treeBefore, await snapshotTree(root));
      // 损坏的盘面原样保留：服务不悄悄改写项目文档。
      expect(await readFile(projectFile)).toEqual(Buffer.from(corrupted));

      // 恢复原始 v1 字节后重试：回到版本门（不是恢复放行）。对照基线在恢复后取：
      // 前面 treeBefore 记录的是损坏盘面，与恢复后的 project.json 字节必然不同。
      await writeFile(projectFile, projectBefore);
      const treeAfterRestore = await snapshotTree(root);
      const retry = await api(server, 'POST', '/api/import/apply', {
        body: { directory: photos, files: [join(photos, 'guard-a.png')], createWorks: false },
      });
      expect(retry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      expectTreesEqual(treeAfterRestore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('未来版本：锁层拦截不绕门（独立实例）', () => {
  it('schemaVersion=99 → precondition/invalid-state（不带 path）零写入；恢复后带 path', async () => {
    const started = await startServerOnTypical('import-guard-future');
    const { server, root } = started;
    const projectFile = join(root, 'project.json');
    const photos = await makePhotos('import-guard-future-photos');
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const projectBefore = await readFile(projectFile);
      const future = JSON.parse(projectBefore.toString('utf8')) as Record<string, unknown>;
      future['schemaVersion'] = 99;
      await writeFile(projectFile, JSON.stringify(future, null, 2));

      const treeBefore = await snapshotTree(root);
      const response = await api(server, 'POST', '/api/import/apply', {
        body: { directory: photos, files: [join(photos, 'guard-a.png')], createWorks: false },
      });
      expect(response.status).toBe(200);
      // 未来版本在锁的写权限判定就被拦（precondition / invalid-state，不带 path）；
      // 版本门的 !ok 分支是第二道防线。无论走哪层，写都不发生。
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      await waitForLockRelease(root);
      expectTreesEqual(treeBefore, await snapshotTree(root));

      await writeFile(projectFile, projectBefore);
      // 对照基线在恢复后取：前面 treeBefore 记录的是未来版本盘面。
      const treeAfterRestore = await snapshotTree(root);
      const restored = await api(server, 'POST', '/api/import/apply', {
        body: { directory: photos, files: [join(photos, 'guard-a.png')], createWorks: false },
      });
      expect(restored.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      expectTreesEqual(treeAfterRestore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('锁冲突与同请求恢复：升 v2 后同一请求成功导入（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let lockFile: string;
  let photosDir: string;
  /** 保存的同一请求：三步（locked / 释放后 / 升 v2 后）URL、body、headers 完全相同。 */
  let saved: SavedRequest;

  beforeAll(async () => {
    const started = await startServerOnTypical('import-guard-lock');
    server = started.server;
    root = started.root;
    lockFile = join(root, '.lock');
    photosDir = await makePhotos('import-guard-lock-photos');
    saved = {
      method: 'POST',
      url: '/api/import/apply',
      body: { directory: photosDir, files: [join(photosDir, 'guard-a.png')], createWorks: false },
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
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(baseline, await snapshotTree(root));
  });

  it('同实例外部显式换合法 v2 文档（不重新 open）后重发同一请求：成功导入且盘面保持 v2', async () => {
    // 外部显式准备：同 root 换 v2 项目文档，不重新 open，请求描述原样重发。
    // D-235 返修：v2 已获 block-project 用途，锁层放行、锁内版本门放行，照片链落盘；
    // 导入不建作品；project.json 必须逐字节不变（导入不碰项目文档）。
    await writeProjectV2(root, v2Project('import-guard-lock-v2'));
    initGitRepo(root);
    const projectBefore = await readFile(join(root, 'project.json'));
    const assetsBefore = JSON.parse(
      await readFile(join(root, 'content', 'assets.json'), 'utf8'),
    ) as unknown[];
    const worksBefore = (await readdir(join(root, 'content', 'works'))).filter((name) =>
      name.endsWith('.md'),
    );
    const commitsBefore = gitCommitCount(root);

    const retry = await sendSaved(server, saved);
    expect(retry.status).toBe(200);
    const envelope = retry.json() as {
      ok: boolean;
      value?: {
        imported: {
          assetId: string;
          sha256: string;
          originalPath: string;
          workId: string | null;
        }[];
        skipped: unknown[];
      };
    };
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.imported.length).toBe(1);
    expect(envelope.value?.skipped).toEqual([]);
    const imported = envelope.value?.imported[0];
    expect(imported?.workId).toBeNull();
    await waitForLockRelease(root);

    // 原件按内容寻址落位，字节与源图一致。
    const sourceBytes = await readFile(join(photosDir, 'guard-a.png'));
    const originalBytes = await readFile(join(root, ...imported!.originalPath.split('/')));
    expect(originalBytes.equals(sourceBytes)).toBe(true);
    expect(imported!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(imported!.originalPath).toBe(`assets/originals/${imported!.sha256}.png`);

    // 索引 +1 条且新条目指纹一致；作品零新增；自动记录只提交索引。
    const assetsAfter = JSON.parse(
      await readFile(join(root, 'content', 'assets.json'), 'utf8'),
    ) as { id: string; sha256: string }[];
    expect(assetsAfter.length).toBe(assetsBefore.length + 1);
    expect(assetsAfter.at(-1)?.sha256).toBe(imported!.sha256);
    const worksAfter = (await readdir(join(root, 'content', 'works'))).filter((name) =>
      name.endsWith('.md'),
    );
    expect(worksAfter).toEqual(worksBefore);
    expect(gitCommitCount(root)).toBe(commitsBefore + 1);
    expect(gitChangedPaths(root)).toEqual(['content/assets.json']);

    // project.json 逐字节不变，盘面 v2 保持。
    expect(await readFile(join(root, 'project.json'))).toEqual(projectBefore);
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(2);
  });
});

describe('真实 v2 项目：apply 成功导入素材链，scan 保持可用（独立实例）', () => {
  it('外部准备合法 v2 → open → apply 成功导入并落盘；scan 继续可用', async () => {
    const started = await startServerOnTypical('import-guard-v2');
    const { server, root } = started;
    const photos = await makePhotos('import-guard-v2-photos');
    try {
      // 外部显式准备合法 v2 文档（保留夹具的 assets.json / works），初始化 Git 后 open。
      await writeProjectV2(root, v2Project('import-guard-v2'));
      initGitRepo(root);
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      // D-235 返修：v2 导入只导照片（2 张新图），不建作品；project.json 逐字节不变；
      // 单测 backgroundDerivation:false，无后台补全干扰。
      const projectBefore = await readFile(join(root, 'project.json'));
      const assetsBefore = JSON.parse(
        await readFile(join(root, 'content', 'assets.json'), 'utf8'),
      ) as unknown[];
      const worksBefore = (await readdir(join(root, 'content', 'works'))).filter((name) =>
        name.endsWith('.md'),
      );

      const treeBefore = await snapshotTree(root);
      const commitsBefore = gitCommitCount(root);

      // 直接请求 createWorks:true：usage 拒绝，先于锁与版本门，零写入零提交。
      const bypass = await api(server, 'POST', '/api/import/apply', {
        body: {
          directory: photos,
          files: [join(photos, 'guard-a.png')],
          createWorks: true,
        },
      });
      expect(bypass.json()).toMatchObject({
        ok: false,
        errorKind: 'usage',
        usage: { arg: 'createWorks' },
      });
      expect(await snapshotTree(root)).toEqual(treeBefore);
      expect(existsSync(join(root, '.lock'))).toBe(false);
      expect(gitCommitCount(root)).toBe(commitsBefore);

      const applyResponse = await api(server, 'POST', '/api/import/apply', {
        body: {
          directory: photos,
          files: [join(photos, 'guard-a.png'), join(photos, 'guard-b.png')],
          createWorks: false,
        },
      });
      expect(applyResponse.status).toBe(200);
      const envelope = applyResponse.json() as {
        ok: boolean;
        value?: {
          imported: { assetId: string; originalPath: string; workId: string | null }[];
          skipped: unknown[];
        };
      };
      expect(envelope.ok).toBe(true);
      expect(envelope.value?.imported.length).toBe(2);
      expect(envelope.value?.skipped).toEqual([]);
      for (const entry of envelope.value?.imported ?? []) {
        expect(entry.workId).toBeNull();
        const originalBytes = await readFile(join(root, ...entry.originalPath.split('/')));
        expect(originalBytes.length).toBeGreaterThan(0);
      }
      await waitForLockRelease(root);

      const assetsAfter = JSON.parse(
        await readFile(join(root, 'content', 'assets.json'), 'utf8'),
      ) as unknown[];
      expect(assetsAfter.length).toBe(assetsBefore.length + 2);
      const worksAfter = (await readdir(join(root, 'content', 'works'))).filter((name) =>
        name.endsWith('.md'),
      );
      expect(worksAfter).toEqual(worksBefore);
      expect(await readFile(join(root, 'project.json'))).toEqual(projectBefore);

      // 自动记录：恰一笔新提交，实际改动只有 assets.json。
      expect(gitCommitCount(root)).toBe(commitsBefore + 1);
      expect(gitChangedPaths(root)).toEqual(['content/assets.json']);

      // v1 拒绝路径之外的变化只应是导入产物：素材原件、派生图与索引；作品零新增。
      // `.git/` 是自动记录的元数据（提交本身），不属于项目内容产物；`.txn/` 是
      // 隔离提交的临时 index，正常应清理。两者单列，不混进素材链断言。
      const added = [...(await snapshotTree(root)).keys()].filter(
        (key) => !treeBefore.has(key) && !key.startsWith('.git/') && !key.startsWith('.txn/'),
      );
      for (const key of added) {
        expect(
          key.startsWith('assets/originals/') ||
            key.startsWith('assets/public/') ||
            key === 'content/assets.json',
        ).toBe(true);
      }

      // 只读链路在 v2 继续可用：scan 不取锁、不写盘、不受版本门影响。
      const scan = await api(server, 'POST', '/api/import/scan', {
        body: { directory: photos },
      });
      const scanEnvelope = scan.json() as { ok: boolean; value?: { candidates: unknown[] } };
      expect(scanEnvelope.ok).toBe(true);
      expect(scanEnvelope.value?.candidates.length).toBe(2);
    } finally {
      await stopServer(server, root);
    }
  });
});
