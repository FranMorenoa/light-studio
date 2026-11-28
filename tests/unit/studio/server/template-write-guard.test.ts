/**
 * W16 S7 P3 · 模板两写入口（W01/W02）v1 只读防护（G01 全入口审计矩阵模板写面，
 * ADR-0078 / D-227，data-model.md §11.3-5）。
 *
 * 覆盖：v1 项目下 `POST /api/template`（实际换版写 `site.preset`）与
 * `POST /api/templates/duplicate`（向 `templates/<to>/` 复制）的合法请求一律
 * `precondition / invalid-state` 拒写且**全树递归零副作用**（文件路径 + 原始
 * 字节 + 目录集合三层比对）；版本门是写锁回调内首个业务步骤，先于锁内旧
 * `readProject`/合并/schema/`writeProject`（换版路）与目标复核、`mkdir`/
 * `mkdtemp`/`cp`/`rewrite`/`rename`/成功通知（复制路）——复制路带 path 的
 * `templates/<to>`、换版路带 path 的 `project.json`。锁外原顺序保留：usage /
 * not-found / 不兼容等检查仍在门之前；同名换版 no-op（锁外、零写）保留成功。
 * 路由层 token / body / preset / from / to 校验与 root 未 open 优先级保留。
 *
 * 拒绝层与信封按**实际观察**分列（不冒称命中门内分支）：坏 `project.json`
 * 在锁外旧 `readProject`（v1-only）抛错 → 顶层 catch 的 `internal / stage=http`
 * 信封（门未达）；合法 v2（schemaVersion 2 > supported 1）与未来版本由旧读取
 * 返回 `ok:false` → 既有 `schema` 信封（门未达，红跑实测勘误：v2 不走抛错
 * 分支）。OS 级读盘故障未模拟，如实标注未实跑。
 *
 * 三相 saved 请求（两路各自独立同服务同 root）：测试自置产品锁 → `locked` →
 * 只释放自己的锁 → v1 新门带 path 拒绝 → 同一服务实例**外部显式**换合法 v2
 * 文档（不重新 open）→ 重发完全同一 method / URL / body / headers → 仍被
 * 锁外旧读取拒（schema 信封）。这一条固定「升 v2 也不经本路由成功写」的现状，
 * 不把升 v2 写成必成功，不裁决 Q03/P-A。
 *
 * 全部用例无产品锁 / 读盘 / 版本门 / 落盘 mock，走真实本地 HTTP。正向换版 /
 * 复制算法回归在 template-write-algorithm.test.ts（局部受控权限环境，另见
 * 该文件头说明与降版声明）；既有 13 条声明的迁移映射见本片计划文档 §5.3。
 */

import { existsSync } from 'node:fs';
import { mkdir as mkdirAsync, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  api,
  startServerOnTypical,
  stopServer,
  TYPICAL_FIXTURE,
  type StudioServer,
} from './helpers.js';

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

/** 合法 v1 写请求（旧实现下可写成功）：换版目标与当前不同且兼容（基线已证）。 */
const SWAP_SAVED = {
  method: 'POST' as const,
  url: '/api/template',
  body: { preset: 'editorial-black' },
};
/** 合法 v1 复制请求：源为合法内置模板且目标原不存在。 */
const DUP_SAVED = {
  method: 'POST' as const,
  url: '/api/templates/duplicate',
  body: { from: 'editorial-black', to: 'guard-copy' },
};

/** 全树递归快照：相对路径（POSIX）→ 原始字节。 */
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

/** 全树目录集合快照（相对路径 POSIX；不含 root 本身）。 */
async function snapshotDirs(root: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(relative(root, full).split(sep).join('/'));
        await walk(full);
      }
    }
  }
  await walk(root);
  return out.sort();
}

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

interface TemplateEnvelope {
  ok: boolean;
  errorKind?: string;
  usage?: { arg: string };
  precondition?: { reason: string; path?: string };
  params?: { stage?: string };
  lock?: Record<string, unknown> | null;
  value?: Record<string, unknown>;
}

async function readProjectJson(projectRoot: string): Promise<{
  schemaVersion: number;
  site: { preset?: string };
}> {
  return JSON.parse(await readFile(join(projectRoot, 'project.json'), 'utf8')) as {
    schemaVersion: number;
    site: { preset?: string };
  };
}

/** 合法 v2 项目文档（与创建片同源形状；导航与地址取空表）。 */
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

describe('v1 项目：两路合法写请求一律拒写且零副作用（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('template-guard-v1');
    server = started.server;
    root = started.root;
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    // 预置一份回收区清单：拒绝不得动它（本 describe 不经相关写路径，预置即最终态）。
    await seedTrashManifest(root);
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('换版（user-xx → editorial-black，兼容且不同）→ invalid-state path project.json，信封无 preset，全树零副作用，盘面仍 v1', async () => {
    const trashBefore = await readFile(join(root, '.trash', 'manifest.json'));
    const treeBefore = await snapshotTree(root);

    const response = await sendSaved(server, SWAP_SAVED);
    expect(response.status).toBe(200);
    const envelope = response.json() as TemplateEnvelope;
    expect(envelope).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    // 成功值不存在：信封不带换版结果。
    expect(envelope.value).toBeUndefined();

    await waitForLockRelease(root);
    expect(existsSync(join(root, '.txn'))).toBe(false);
    expect(existsSync(join(root, '.gitignore'))).toBe(false);
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await readFile(join(root, '.trash', 'manifest.json'))).toEqual(trashBefore);
    // 盘面确实还是 v1、preset 未动：拒写不隐式升版、不隐式换版。
    const onDisk = await readProjectJson(root);
    expect(onDisk.schemaVersion).toBe(1);
    expect(onDisk.site.preset).toBe('user-xx');
  });

  it('复制（editorial-black → guard-copy，源合法且目标原不存在）→ invalid-state path templates/guard-copy，全树零副作用', async () => {
    const treeBefore = await snapshotTree(root);
    const response = await sendSaved(server, DUP_SAVED);
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'templates/guard-copy' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(treeBefore, await snapshotTree(root));
    // 复制路没有任何落盘：目标目录与临时暂存都不存在。
    expect(existsSync(join(root, 'templates', 'guard-copy'))).toBe(false);
    const templateEntries = await readdir(join(root, 'templates'));
    expect(templateEntries.some((entry) => entry.startsWith('.duplicate-'))).toBe(false);
  });

  it('复制到既有项目模板（→ user-xx）→ 新门先于锁内 target-not-empty（path templates/user-xx），旧模板一字节不改', async () => {
    // 旧实现该请求走到锁内目标复核，回 precondition / target-not-empty；新门之下
    // （v1）业务复核不可达，必须由版本门先拒为 invalid-state + path。业务层
    // target-not-empty 断言迁算法文件（合法 v2 经真实门后仍验证目标保护）。
    const manifestPath = join(root, 'templates', 'user-xx', 'template.json');
    const before = await readFile(manifestPath);
    const treeBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/templates/duplicate', {
      body: { from: 'editorial-black', to: 'user-xx' },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'templates/user-xx' },
    });
    await waitForLockRelease(root);
    expect(await readFile(manifestPath)).toEqual(before);
    expectTreesEqual(treeBefore, await snapshotTree(root));
  });
});

describe('原不存在 templates/ 的独立 v1 项目：两路拒写后 templates/ 不被创建（目录集合比对）', () => {
  it('复制路：templates/、.duplicate-*、.trash、.txn、.gitignore 均不出现，文件与目录集合零变化', async () => {
    const started = await startServerOnTypical('template-guard-absent');
    const { server, root } = started;
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      // 夹具本就带 templates/user-xx：这里删掉它，构造「原不存在 templates/」的
      // 独立场景（独立 root，不制造未完成事务）。
      await rm(join(root, 'templates'), { recursive: true, force: true });
      expect(existsSync(join(root, 'templates'))).toBe(false);
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);

      const filesBefore = await snapshotTree(root);
      const dirsBefore = await snapshotDirs(root);
      const response = await sendSaved(server, DUP_SAVED);
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'templates/guard-copy' },
      });
      await waitForLockRelease(root);
      // 显式证明：拒写没有创建模板目录、临时暂存、回收区、事务目录或 Git 忽略文件
      expect(existsSync(join(root, 'templates'))).toBe(false);
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);
      expect(await snapshotDirs(root)).toEqual(dirsBefore);
      expectTreesEqual(filesBefore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });

  it('换版路：合法换版请求同样零副作用（templates/ 仍不存在）', async () => {
    const started = await startServerOnTypical('template-guard-absent-swap');
    const { server, root } = started;
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      await rm(join(root, 'templates'), { recursive: true, force: true });
      // 准备（测试直写盘面，不走产品写路径）：夹具当前模板 user-xx 随 templates/
      // 一并删除，锁外「当前模板读不出」检查会先拒（原顺序保留、无 path）；这里把
      // preset 指到内置 full-frame，使换版链路（当前/目标加载、兼容判定）全部
      // 走通、真正到达锁内版本门。契约版本同为 1；目标 editorial-black 接得住
      // 夹具内容（原基线成功换版已证）。
      const projectFile = join(root, 'project.json');
      const parsed = JSON.parse(await readFile(projectFile, 'utf8')) as {
        site: { preset: string };
      };
      parsed.site.preset = 'full-frame';
      await writeFile(projectFile, JSON.stringify(parsed, null, 2), 'utf8');
      // 换版链路按请求实时读盘（服务不缓存 preset），无需重新 open。

      const filesBefore = await snapshotTree(root);
      const dirsBefore = await snapshotDirs(root);
      const response = await api(server, 'POST', '/api/template', {
        body: { preset: 'editorial-black' },
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      await waitForLockRelease(root);
      expect(existsSync(join(root, 'templates'))).toBe(false);
      expect(await snapshotDirs(root)).toEqual(dirsBefore);
      expectTreesEqual(filesBefore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('同名 no-op 与只读面保留（v1 共享实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('template-guard-noop');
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

  it('换成自己（user-xx）→ 仍 200 成功且 project.json 零字节变化（幂等 no-op 保留）', async () => {
    const before = await readFile(join(root, 'project.json'));
    const response = await api(server, 'POST', '/api/template', { body: { preset: 'user-xx' } });
    expect(response.status).toBe(200);
    expect((response.json() as TemplateEnvelope).ok).toBe(true);
    expect(await readFile(join(root, 'project.json'))).toEqual(before);
  });

  it('GET /api/templates → 200 清单正常（current 与盘面同源）', async () => {
    const response = await api(server, 'GET', '/api/templates');
    expect(response.status).toBe(200);
    const body = response.json() as TemplateEnvelope & {
      value?: { current?: string; presets?: readonly { templateId: string }[] };
    };
    expect(body.ok).toBe(true);
    expect(body.value?.current).toBe('user-xx');
    const ids = (body.value?.presets ?? []).map((preset) => preset.templateId);
    expect(ids).toContain('user-xx');
    expect(ids).toContain('editorial-black');
  });

  it('未知 preset → precondition / not-found（锁外原顺序，先于门）', async () => {
    const response = await api(server, 'POST', '/api/template', {
      body: { preset: 'ghost-template' },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found' },
    });
  });

  it('形状不合法 preset / from / to → usage（先于门）', async () => {
    const badPreset = await api(server, 'POST', '/api/template', { body: { preset: '../escape' } });
    expect((badPreset.json() as TemplateEnvelope).errorKind).toBe('usage');
    expect((badPreset.json() as TemplateEnvelope).usage?.arg).toBe('preset');

    const badFrom = await api(server, 'POST', '/api/templates/duplicate', {
      body: { from: '../escape', to: 'ok-id' },
    });
    expect((badFrom.json() as TemplateEnvelope).errorKind).toBe('usage');

    const badTo = await api(server, 'POST', '/api/templates/duplicate', {
      body: { from: 'editorial-black', to: 'My Black' },
    });
    expect((badTo.json() as TemplateEnvelope).errorKind).toBe('usage');
  });

  it('复制源不存在 → precondition / not-found（锁外原顺序，先于门），零写入', async () => {
    const filesBefore = await snapshotTree(root);
    const response = await api(server, 'POST', '/api/templates/duplicate', {
      body: { from: 'ghost-template', to: 'ghost-copy' },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(filesBefore, await snapshotTree(root));
  });
});

describe('路由层校验保留在门之前（v1 实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('template-guard-route');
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
      ['/api/template', { preset: 'editorial-black' }],
      ['/api/templates/duplicate', { from: 'editorial-black', to: 'guard-copy' }],
    ] as const) {
      const response = await api(server, 'POST', url, { token: null, body });
      expect(response.status).toBe(401);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        reason: 'token',
      });
    }
  });

  it('body 不是对象 → usage（先于门；template 路由把它归到 preset / from 形状检查，与 content 路由的 usage body 不同源，按实际观察）', async () => {
    // 实际观察：/api/template 对非对象 body 回 usage / preset；duplicate 回
    // usage / from——路由层形状检查先于门，这里固定该现状，不发明 usage body。
    const swapBody = await api(server, 'POST', '/api/template', { body: 42 });
    expect((swapBody.json() as TemplateEnvelope).errorKind).toBe('usage');
    expect((swapBody.json() as TemplateEnvelope).usage?.arg).toBe('preset');

    const dupBody = await api(server, 'POST', '/api/templates/duplicate', { body: 42 });
    expect((dupBody.json() as TemplateEnvelope).errorKind).toBe('usage');
    expect((dupBody.json() as TemplateEnvelope).usage?.arg).toBe('from');
  });

  it('preset / from / to 不是字符串 → usage（先于门）', async () => {
    const badPreset = await api(server, 'POST', '/api/template', { body: { preset: 42 } });
    expect((badPreset.json() as TemplateEnvelope).usage?.arg).toBe('preset');

    const badFrom = await api(server, 'POST', '/api/templates/duplicate', {
      body: { from: 42, to: 'ok-id' },
    });
    expect((badFrom.json() as TemplateEnvelope).usage?.arg).toBe('from');

    const badTo = await api(server, 'POST', '/api/templates/duplicate', {
      body: { from: 'editorial-black', to: 42 },
    });
    expect((badTo.json() as TemplateEnvelope).usage?.arg).toBe('to');
  });
});

describe('root 未 open：两路 not-a-project（独立实例，服务层 root 判空先于门）', () => {
  it('不调用 /api/open → 两路 precondition / not-a-project，零写入', async () => {
    const started = await startServerOnTypical('template-guard-unopened');
    const { server, root } = started;
    try {
      const filesBefore = await snapshotTree(root);
      for (const saved of [SWAP_SAVED, DUP_SAVED]) {
        const response = await sendSaved(server, saved);
        expect(response.status).toBe(200);
        expect(response.json()).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'not-a-project' },
        });
      }
      expectTreesEqual(filesBefore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('坏 project.json：锁外旧读取抛错按实际观察信封（internal / stage=http），门未达（独立实例）', () => {
  it('corrupt → 两路 internal 信封零写入；恢复原始 v1 字节后回到版本门拒写', async () => {
    const started = await startServerOnTypical('template-guard-readfail');
    const { server, root } = started;
    const projectFile = join(root, 'project.json');
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const projectBefore = await readFile(projectFile);
      const corrupted = '{ 这不是 JSON';
      await writeFile(projectFile, corrupted);

      const filesBefore = await snapshotTree(root);
      for (const saved of [SWAP_SAVED, DUP_SAVED]) {
        const response = await sendSaved(server, saved);
        expect(response.status).toBe(200);
        // 实际观察：坏 JSON 在锁外旧 readProject（v1-only）抛 ProjectFileError →
        // 顶层 catch 回 internal / stage=http；版本门（锁内）未达。按观察记录，
        // 不冒称命中门内 ioFailure 分支。
        const envelope = response.json() as TemplateEnvelope;
        expect(envelope.ok).toBe(false);
        expect(envelope.errorKind).toBe('internal');
        expect(envelope.params?.stage).toBe('http');
        await waitForLockRelease(root);
      }
      expectTreesEqual(filesBefore, await snapshotTree(root));
      // 损坏的盘面原样保留：服务不悄悄改写项目文档。
      expect(await readFile(projectFile)).toEqual(Buffer.from(corrupted));

      // 恢复原始 v1 字节后重试：回到版本门（不是恢复放行）。对照基线在恢复后取。
      await writeFile(projectFile, projectBefore);
      const filesAfterRestore = await snapshotTree(root);
      const swapRetry = await sendSaved(server, SWAP_SAVED);
      expect(swapRetry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      const dupRetry = await sendSaved(server, DUP_SAVED);
      expect(dupRetry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'templates/guard-copy' },
      });
      expectTreesEqual(filesAfterRestore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('未来版本：锁外旧读取 ok:false 按实际观察信封（schema），门未达（独立实例）', () => {
  it('schemaVersion=99 → 两路 schema 信封零写入；恢复后回到版本门拒写', async () => {
    const started = await startServerOnTypical('template-guard-future');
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

      const filesBefore = await snapshotTree(root);
      for (const saved of [SWAP_SAVED, DUP_SAVED]) {
        const response = await sendSaved(server, saved);
        expect(response.status).toBe(200);
        // 实际观察：旧 readProject 对 schemaVersion > 1 返回 Result ok:false →
        // 既有 schema 信封（template.ts 的 schemaFailure）；版本门未达。写不发生。
        const envelope = response.json() as TemplateEnvelope & {
          issues?: readonly unknown[];
        };
        expect(envelope.ok).toBe(false);
        expect(envelope.errorKind).toBe('schema');
        expect(Array.isArray(envelope.issues)).toBe(true);
        await waitForLockRelease(root);
      }
      expectTreesEqual(filesBefore, await snapshotTree(root));

      await writeFile(projectFile, projectBefore);
      const filesAfterRestore = await snapshotTree(root);
      const swapRetry = await sendSaved(server, SWAP_SAVED);
      expect(swapRetry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      const dupRetry = await sendSaved(server, DUP_SAVED);
      expect(dupRetry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'templates/guard-copy' },
      });
      expectTreesEqual(filesAfterRestore, await snapshotTree(root));
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('三相 saved 请求·换版路：升 v2 后同一请求仍被拒（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let lockFile: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('template-guard-lock-swap');
    server = started.server;
    root = started.root;
    lockFile = join(root, '.lock');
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
    // 本步对照基线在自置锁之后取：.lock 前后都含同一字节，比对不受影响。
    const baseline = await snapshotTree(root);
    const blocked = await sendSaved(server, SWAP_SAVED);
    expect(blocked.status).toBe(200);
    expect(blocked.json()).toMatchObject({
      ok: false,
      errorKind: 'locked',
      lock: { pid: 999_999, host: 'OTHER-HOST', mode: 'process' },
    });
    expectTreesEqual(baseline, await snapshotTree(root));
  });

  it('只释放测试自置锁后，同一请求先落版本门（v1 invalid-state + path，零写入）', async () => {
    // 只移除测试自己放置的锁文件（本临时项目内）；不触碰其他工作树或用户项目。
    await rm(lockFile, { force: true });
    const baseline = await snapshotTree(root);
    const released = await sendSaved(server, SWAP_SAVED);
    expect(released.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(baseline, await snapshotTree(root));
  });

  it('同实例外部显式换合法 v2 文档（不重新 open）后重发同一请求：锁外旧读取 ok:false 走 schema 信封，零写入', async () => {
    // 外部显式准备：同 root 换 v2 项目文档，不重新 open，请求描述原样重发。
    // 实际观察（红跑勘误）：合法 v2（schemaVersion 2 > 旧读取 supported 1）在
    // 锁外旧 readProject 返回 Result ok:false（schema_too_new 分支，不抛错）→
    // template.ts 既有 schema 信封；真实 v2 换版在产品中不可达（不裁决 Q03/P-A）。
    // 对照基线在本步开头（换盘之后）取，零写入断言只对本步的请求负责。
    await writeProjectV2(root, v2Project('template-guard-lock-swap-v2'));
    const baseline = await snapshotTree(root);
    const retry = await sendSaved(server, SWAP_SAVED);
    expect(retry.status).toBe(200);
    const envelope = retry.json() as TemplateEnvelope & { issues?: readonly unknown[] };
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect(Array.isArray(envelope.issues)).toBe(true);
    expectTreesEqual(baseline, await snapshotTree(root));
    // 盘面 v2 保持原样（未被改回 v1，也未被写入换版结果）。
    expect((await readProjectJson(root)).schemaVersion).toBe(2);
  });
});

describe('三相 saved 请求·复制路：升 v2 后同一请求仍被拒（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let lockFile: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('template-guard-lock-dup');
    server = started.server;
    root = started.root;
    lockFile = join(root, '.lock');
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
    const blocked = await sendSaved(server, DUP_SAVED);
    expect(blocked.status).toBe(200);
    expect(blocked.json()).toMatchObject({
      ok: false,
      errorKind: 'locked',
      lock: { pid: 999_999, host: 'OTHER-HOST', mode: 'process' },
    });
    expectTreesEqual(baseline, await snapshotTree(root));
  });

  it('只释放测试自置锁后，同一请求先落版本门（v1 invalid-state + path templates/guard-copy，零写入）', async () => {
    await rm(lockFile, { force: true });
    const baseline = await snapshotTree(root);
    const released = await sendSaved(server, DUP_SAVED);
    expect(released.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'templates/guard-copy' },
    });
    await waitForLockRelease(root);
    expectTreesEqual(baseline, await snapshotTree(root));
    expect(existsSync(join(root, 'templates', 'guard-copy'))).toBe(false);
  });

  it('同实例外部显式换合法 v2 文档（不重新 open）后重发同一请求：锁外旧读取 ok:false 走 schema 信封，零写入', async () => {
    await writeProjectV2(root, v2Project('template-guard-lock-dup-v2'));
    const baseline = await snapshotTree(root);
    const retry = await sendSaved(server, DUP_SAVED);
    expect(retry.status).toBe(200);
    // 实际观察（红跑勘误）：合法 v2 在锁外旧 readProject 走 ok:false → schema 信封。
    const envelope = retry.json() as TemplateEnvelope & { issues?: readonly unknown[] };
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect(Array.isArray(envelope.issues)).toBe(true);
    expectTreesEqual(baseline, await snapshotTree(root));
    expect(existsSync(join(root, 'templates', 'guard-copy'))).toBe(false);
    expect((await readProjectJson(root)).schemaVersion).toBe(2);
  });
});

describe('真实合法 v2 项目：两路按实际观察拒绝且零写入（独立实例）', () => {
  it('外部准备合法 v2 → open → 两路锁外旧读取 ok:false 走 schema 信封', async () => {
    const started = await startServerOnTypical('template-guard-v2');
    const { server, root } = started;
    try {
      // 外部显式准备合法 v2 文档（templates/ 夹具原样保留），再 open。
      await writeProjectV2(root, v2Project('template-guard-v2'));
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      const filesBefore = await snapshotTree(root);
      for (const saved of [SWAP_SAVED, DUP_SAVED]) {
        const response = await sendSaved(server, saved);
        expect(response.status).toBe(200);
        // 实际观察（红跑勘误）：换版/复制路由的锁外旧 readProject（v1-only）对
        // 合法 v2（schemaVersion 2 > supported 1）返回 Result ok:false → 既有
        // schema 信封。这不是「产品已支持 v2 模板写」，而是 Q03/P-A 未裁决下的
        // 既有拒绝面；按实际观察记录信封，不裁决政策。
        const envelope = response.json() as TemplateEnvelope & { issues?: readonly unknown[] };
        expect(envelope.ok).toBe(false);
        expect(envelope.errorKind).toBe('schema');
        expect(Array.isArray(envelope.issues)).toBe(true);
        await waitForLockRelease(root);
      }
      expectTreesEqual(filesBefore, await snapshotTree(root));
      expect(existsSync(join(root, 'templates', 'guard-copy'))).toBe(false);
      expect((await readProjectJson(root)).schemaVersion).toBe(2);
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('清理', () => {
  it('守卫用例随工作目录清理（stopServer 逐实例完成，防夹具污染）', async () => {
    // 各实例在 afterAll/finally 中经 stopServer 清理（helpers 既有口径）；
    // 本用例只确认 TYPICAL_FIXTURE 源未被污染（只读引用）。
    const fixtureProject = JSON.parse(
      await readFile(join(TYPICAL_FIXTURE, 'project.json'), 'utf8'),
    ) as { schemaVersion: number; site: { preset: string } };
    expect(fixtureProject.schemaVersion).toBe(1);
    expect(fixtureProject.site.preset).toBe('user-xx');
  });
});
