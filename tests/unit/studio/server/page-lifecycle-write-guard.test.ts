/**
 * W16 S7 P3 · 页面生命周期只读防护（矩阵 G01 的 `/api/content/**` 页面五路写面，
 * ADR-0078 / D-227，data-model.md §11.3-5）。
 *
 * 覆盖：v1 项目下建页 / 复制页 / 结构 / 地址 / 删除五路的合法请求一律
 * `precondition / invalid-state` 拒写且零副作用（新建 path 用 `project.json`——
 * 尚未生成 id；带 id 路由 path 用目标页相对路径）；v1 内既有 v2 页不能绕过；
 * 路由层 token / body 形状 / id / confirm / kind 校验保留在门之前。
 *
 * 同请求先拒后过（验收返修轮改版）：按路由各用隔离临时项目，同一服务、同一
 * root 内先发合法 v1 请求断言拒绝与**全树递归零副作用**，再由测试外部显式准备
 * 合法 v2 项目（不重新 open，目标页保持相同 ID），**重发先前保存的同一请求描述
 * （method / URL / body / headers 引用不变）**断言成功与实际落盘。这证明的是
 * 「同一请求、不用 open 缓存」，不是锁内竞态；锁内读取位置由
 * `withWriteLock → *InsideLock → pageLifecycleWriteGate → readProjectDocument`
 * 的调用链支持。锁冲突 describe 同口径：locked → 释放测试自置的产品锁 → 同请求
 * v1 invalid-state → 同实例外部升 v2 → 同请求成功，三次 URL/body/headers 相同。
 *
 * 零副作用快照口径：HTTP 返回且产品锁释放（`.lock` 消失）后采集；覆盖全树递归
 * 路径集合与原始字节（含预置的 `.trash/manifest.json` 原样保持、`.gitignore`
 * 与 `.txn` 原本不存在不被创建）；不制造会触发产品恢复流程的未完成事务。
 *
 * 其余：坏 project.json 走既有 internal 信封零写入；未来版本由既有锁层拦截；
 * 真实 v2 的既有业务拒绝面保持。成功通知（onFilesWritten）无直接事件观测，以
 * 代码路径为据；锁内读盘抛错（env 分支）只有代码路径证据。每个 describe 用
 * 独立隔离实例，不共享可污染状态。
 */

import { existsSync } from 'node:fs';
import { mkdir as mkdirAsync, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import {
  api,
  readBytes,
  startServerOnTypical,
  stopServer,
  type ApiResponse,
  type StudioServer,
} from './helpers.js';

const PAGE_HOME = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
const PAGE_GALLERY = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const PAGE_ABOUT = '01JD8Q2W3X4Y5Z6A7B8C9DP003';
const PAGE_DETAIL = '01JD8Q2W3X4Y5Z6A7B8C9DP004';
const WORK_REFERENCED = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const V2_PAGE_FILE = '01JD8Q2W3X4Y5Z6A7B8C9DV701';
const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

function pagePath(root: string, id: string): string {
  return join(root, 'content', 'pages', `${id}.md`);
}

/** 受保护面全量字节：项目文档 + 四页 + 被引用作品 + 合集整表。 */
async function protectedBytes(root: string): Promise<Buffer[]> {
  return Promise.all([
    readBytes(join(root, 'project.json')),
    readBytes(pagePath(root, PAGE_HOME)),
    readBytes(pagePath(root, PAGE_GALLERY)),
    readBytes(pagePath(root, PAGE_ABOUT)),
    readBytes(pagePath(root, PAGE_DETAIL)),
    readBytes(join(root, 'content', 'works', `${WORK_REFERENCED}.md`)),
    readBytes(join(root, 'content', 'collections.json')),
  ]);
}

async function pagesListing(root: string): Promise<string[]> {
  return readdir(join(root, 'content', 'pages'));
}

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
async function seedTrashManifest(root: string): Promise<Buffer> {
  const trashDir = join(root, '.trash');
  await mkdirAsync(trashDir, { recursive: true });
  const manifest = join(trashDir, 'manifest.json');
  await writeFile(manifest, '[]\n', 'utf8');
  return readFile(manifest);
}

/** 保存的同一请求描述：重发时 method / URL / body / headers 全部不变。 */
interface SavedRequest {
  readonly method: 'POST';
  readonly url: string;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

async function sendSaved(server: StudioServer, saved: SavedRequest): Promise<ApiResponse> {
  return api(server, saved.method, saved.url, {
    ...(saved.body === undefined ? {} : { body: saved.body }),
    ...(saved.headers === undefined ? {} : { headers: saved.headers }),
  });
}

/** 页面 frontmatter 里一个标量键的原始文本（如 `order: 3` → `'3'`）。 */
async function frontmatterValue(root: string, id: string, key: string): Promise<string | null> {
  const text = await readFile(pagePath(root, id), 'utf8');
  const match = new RegExp(`^${key}: (.*)$`, 'mu').exec(text);
  return match === null ? null : (match[1] ?? null);
}

function layout(): Record<string, unknown> {
  return {
    mode: 'blocks',
    blocks: [],
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };
}

function v2Page(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    kind: 'custom',
    parentId: null,
    title: 'v2 页面',
    intro: { 'zh-CN': '' },
    inNavigation: false,
    order: 0,
    withdrawn: false,
    layout: layout(),
    ...overrides,
  };
}

/** v2 项目文档。`styleFamily` 用不存在的 `legacy` 引用即可（前四片守卫同一先例）。 */
function v2Project(
  nav: readonly { readonly pageId: string; readonly order: number }[],
  addresses: Record<string, Record<string, string>>,
): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name: 'page-lifecycle-guard',
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN', 'en'],
      styleFamily: LEGACY_FAMILY,
      favicon: null,
      footer: { 'zh-CN': '', en: '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: nav.map((entry) => ({
      pageId: entry.pageId,
      label: { 'zh-CN': '导航' },
      order: entry.order,
    })),
    addresses,
  };
}

interface SameIdPage {
  readonly id: string;
  readonly kind?: string;
  readonly title: string;
  readonly order: number;
  readonly inNav?: boolean;
}

/** 同请求升版夹具：目标页保持相同 ID，在原 ID 下准备合法 v2 形状页面。 */
async function prepareSameIdV2(
  root: string,
  pages: readonly SameIdPage[],
  nav: readonly { readonly pageId: string; readonly order: number }[],
  addresses: Record<string, Record<string, string>>,
): Promise<void> {
  const directory = join(root, 'content', 'pages');
  await rm(directory, { recursive: true, force: true });
  await mkdirAsync(directory, { recursive: true });
  for (const page of pages) {
    await writeFile(
      pagePath(root, page.id),
      writeFrontMatter(
        v2Page(page.id, {
          ...(page.kind === undefined ? {} : { kind: page.kind }),
          title: page.title,
          order: page.order,
          ...(page.inNav === true ? { inNavigation: true } : {}),
        }),
        '',
      ),
    );
  }
  await writeProjectV2(root, v2Project(nav, addresses));
}

describe('v1 项目：五路合法请求一律拒写且零副作用（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('page-lifecycle-guard-v1');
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

  it('建页 → invalid-state 指向 project.json，零文件与目录创建', async () => {
    const before = await protectedBytes(root);
    const listing = await pagesListing(root);
    const treeBefore = await snapshotTree(root);

    const response = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '不该新建的页', address: 'no-such-page' },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });

    await waitForLockRelease(root);
    // 页面目录一个文件都不多；回收区 / 事务目录 / 项目 .gitignore 不被创建
    //（夹具原本都不存在——全树递归快照同时证明路径集合与逐文件字节零变化）。
    expect(await pagesListing(root)).toEqual(listing);
    expect(existsSync(join(root, '.trash'))).toBe(false);
    expect(existsSync(join(root, '.txn'))).toBe(false);
    expect(existsSync(join(root, '.gitignore'))).toBe(false);
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await protectedBytes(root)).toEqual(before);
  });

  it('复制/结构/地址/删除 → invalid-state 指向目标页路径，字节与清单不变', async () => {
    const before = await protectedBytes(root);
    const listing = await pagesListing(root);
    const treeBefore = await snapshotTree(root);

    const duplicate = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect(duplicate.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/pages/${PAGE_GALLERY}.md` },
    });

    const structure = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/structure`, {
      body: { order: 0 },
    });
    expect(structure.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/pages/${PAGE_GALLERY}.md` },
    });

    const address = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/address`, {
      body: { locale: 'zh-CN', address: 'studio-renamed' },
    });
    expect(address.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/pages/${PAGE_ABOUT}.md` },
    });

    const del = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/delete`, {
      body: { confirm: true },
    });
    expect(del.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/pages/${PAGE_GALLERY}.md` },
    });

    await waitForLockRelease(root);
    expect(await pagesListing(root)).toEqual(listing);
    expect(existsSync(join(root, '.trash'))).toBe(false);
    expect(existsSync(join(root, '.txn'))).toBe(false);
    expect(existsSync(join(root, '.gitignore'))).toBe(false);
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await protectedBytes(root)).toEqual(before);

    // 盘面确实还是 v1：拒写不隐式升版。
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(1);
  });

  it('v1 内既有 v2 页不能绕过：duplicate/delete 同样拒写（用完删除）', async () => {
    const v2File = pagePath(root, V2_PAGE_FILE);
    await writeFile(
      v2File,
      writeFrontMatter(v2Page(V2_PAGE_FILE, { title: '混入的板块页', order: 9 }), 'v2 混入正文'),
    );
    try {
      const beforeProject = await readBytes(join(root, 'project.json'));
      const beforeFile = await readBytes(v2File);

      const duplicate = await api(server, 'POST', `/api/content/page/${V2_PAGE_FILE}/duplicate`, {
        headers: { 'content-type': 'application/json' },
      });
      expect(duplicate.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: `content/pages/${V2_PAGE_FILE}.md` },
      });

      const del = await api(server, 'POST', `/api/content/page/${V2_PAGE_FILE}/delete`, {
        body: { confirm: true },
      });
      expect(del.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: `content/pages/${V2_PAGE_FILE}.md` },
      });

      expect(await readBytes(v2File)).toEqual(beforeFile);
      expect(await readBytes(join(root, 'project.json'))).toEqual(beforeProject);
    } finally {
      await rm(v2File, { force: true });
    }
  });

  it('路由层校验保留在门之前：confirm / id / body 形状 → usage（不遮蔽）', async () => {
    const before = await protectedBytes(root);

    const confirm = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/delete`, {
      body: { confirm: false },
    });
    expect(confirm.json()).toMatchObject({
      ok: false,
      errorKind: 'usage',
      usage: { arg: 'confirm' },
    });

    const badId = await api(server, 'POST', '/api/content/page/..%2Fescaped/delete', {
      body: { confirm: true },
    });
    expect(badId.json()).toMatchObject({ ok: false, errorKind: 'usage' });

    const structure = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/structure`, {
      body: {},
    });
    expect(structure.json()).toMatchObject({ ok: false, errorKind: 'usage' });

    const address = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/address`, {
      body: { address: 'anything' },
    });
    expect(address.json()).toMatchObject({ ok: false, errorKind: 'usage' });

    const homeKind = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'home', title: '首页', address: 'home-2' },
    });
    expect(homeKind.json()).toMatchObject({ ok: false, errorKind: 'usage' });

    expect(await protectedBytes(root)).toEqual(before);
  });
});

/**
 * 同请求先拒后过（验收返修轮）：按路由各用隔离临时项目。同一服务、同一 root 内
 * 先发合法 v1 请求断言拒绝与全树零副作用，再由测试外部显式升 v2（目标页保持
 * 相同 ID、不重新 open），重发**同一个保存的请求描述**断言成功与落盘。
 */
interface RouteCase {
  readonly key: string;
  readonly label: string;
  readonly rejectPath: string;
  readonly saved: SavedRequest;
  readonly upgrade: (root: string) => Promise<void>;
  readonly assertSuccess: (root: string, response: ApiResponse) => Promise<void>;
}

const ROUTE_CASES: readonly RouteCase[] = [
  {
    key: 'create',
    label: '建页',
    rejectPath: 'project.json',
    saved: {
      method: 'POST',
      url: '/api/content/page',
      body: { kind: 'custom', title: '同请求新建', address: 'same-request-page' },
    },
    upgrade: async (root) => {
      await prepareSameIdV2(
        root,
        [{ id: PAGE_HOME, kind: 'home', title: '首页', order: 0, inNav: true }],
        [{ pageId: PAGE_HOME, order: 0 }],
        { 'zh-CN': { [PAGE_HOME]: 'index' }, en: { [PAGE_HOME]: 'index' } },
      );
    },
    assertSuccess: async (root, response) => {
      expect(response.json()).toMatchObject({ ok: true });
      const id = (response.json() as { value?: { id?: string } }).value?.id ?? '';
      expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
      const text = await readFile(pagePath(root, id), 'utf8');
      expect(text).toContain('title: 同请求新建');
      expect(text).toContain('mode: blocks');
      expect(text).toContain('blocks: []');
      expect(text).not.toContain('modules:');
      const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
        schemaVersion: number;
        addresses: Record<string, Record<string, string>>;
        navigation: { pageId: string }[];
      };
      expect(project.schemaVersion).toBe(2);
      expect(project.addresses['zh-CN']?.[id]).toBe('same-request-page');
      expect(project.addresses['en']?.[id]).toBeUndefined();
      expect(project.navigation.map((entry) => entry.pageId)).toEqual([PAGE_HOME]);
    },
  },
  {
    key: 'duplicate',
    label: '复制页',
    rejectPath: `content/pages/${PAGE_GALLERY}.md`,
    saved: {
      method: 'POST',
      url: `/api/content/page/${PAGE_GALLERY}/duplicate`,
      headers: { 'content-type': 'application/json' },
    },
    upgrade: async (root) => {
      await prepareSameIdV2(
        root,
        [
          { id: PAGE_HOME, kind: 'home', title: '首页', order: 0, inNav: true },
          { id: PAGE_GALLERY, title: '展列', order: 1, inNav: true },
        ],
        [
          { pageId: PAGE_HOME, order: 0 },
          { pageId: PAGE_GALLERY, order: 1 },
        ],
        {
          'zh-CN': { [PAGE_HOME]: 'index', [PAGE_GALLERY]: 'gallery' },
          en: { [PAGE_HOME]: 'index', [PAGE_GALLERY]: 'gallery' },
        },
      );
    },
    assertSuccess: async (root, response) => {
      expect(response.json()).toMatchObject({ ok: true });
      const copyId = (response.json() as { value?: { id?: string } }).value?.id ?? '';
      expect(copyId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
      const text = await readFile(pagePath(root, copyId), 'utf8');
      expect(text).toContain('title: 展列');
      expect(text).toContain('mode: blocks');
      expect(text).not.toContain('modules:');
      expect(await frontmatterValue(root, copyId, 'order')).toBe('2');
      expect(await frontmatterValue(root, PAGE_GALLERY, 'order')).toBe('1');
      const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
        addresses: Record<string, Record<string, string>>;
        navigation: { pageId: string }[];
      };
      expect(project.addresses['zh-CN']?.[copyId]).toBe('gallery-2');
      expect(project.addresses['en']?.[copyId]).toBe('gallery-2');
      // 不复制导航。
      expect(project.navigation.map((entry) => entry.pageId)).toEqual([PAGE_HOME, PAGE_GALLERY]);
    },
  },
  {
    key: 'structure',
    label: '结构',
    rejectPath: `content/pages/${PAGE_GALLERY}.md`,
    saved: {
      method: 'POST',
      url: `/api/content/page/${PAGE_GALLERY}/structure`,
      body: { order: 0 },
    },
    upgrade: async (root) => {
      await prepareSameIdV2(
        root,
        [
          { id: PAGE_HOME, kind: 'home', title: '首页', order: 0, inNav: true },
          { id: PAGE_GALLERY, title: '展列', order: 1, inNav: true },
        ],
        [
          { pageId: PAGE_HOME, order: 0 },
          { pageId: PAGE_GALLERY, order: 1 },
        ],
        {
          'zh-CN': { [PAGE_HOME]: 'index', [PAGE_GALLERY]: 'gallery' },
          en: { [PAGE_HOME]: 'index', [PAGE_GALLERY]: 'gallery' },
        },
      );
    },
    assertSuccess: async (root, response) => {
      expect(response.json()).toMatchObject({ ok: true, value: { id: PAGE_GALLERY } });
      expect(await frontmatterValue(root, PAGE_GALLERY, 'order')).toBe('0');
      // 组内换位：原第 1 位（首页，order 0）补位到 1。
      expect(await frontmatterValue(root, PAGE_HOME, 'order')).toBe('1');
    },
  },
  {
    key: 'address',
    label: '地址',
    rejectPath: `content/pages/${PAGE_ABOUT}.md`,
    saved: {
      method: 'POST',
      url: `/api/content/page/${PAGE_ABOUT}/address`,
      body: { locale: 'zh-CN', address: 'studio-same' },
    },
    upgrade: async (root) => {
      await prepareSameIdV2(
        root,
        [
          { id: PAGE_HOME, kind: 'home', title: '首页', order: 0, inNav: true },
          { id: PAGE_ABOUT, title: '关于', order: 1, inNav: true },
        ],
        [
          { pageId: PAGE_HOME, order: 0 },
          { pageId: PAGE_ABOUT, order: 1 },
        ],
        {
          'zh-CN': { [PAGE_HOME]: 'index', [PAGE_ABOUT]: 'studio' },
          en: { [PAGE_HOME]: 'index' },
        },
      );
    },
    assertSuccess: async (root, response) => {
      expect(response.json()).toMatchObject({ ok: true, value: { id: PAGE_ABOUT } });
      const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
        schemaVersion: number;
        addresses: Record<string, Record<string, string>>;
      };
      expect(project.schemaVersion).toBe(2);
      expect(project.addresses['zh-CN']?.[PAGE_ABOUT]).toBe('studio-same');
      expect(project.addresses['en']?.[PAGE_ABOUT]).toBeUndefined();
    },
  },
  {
    key: 'delete',
    label: '删除',
    rejectPath: `content/pages/${PAGE_GALLERY}.md`,
    saved: {
      method: 'POST',
      url: `/api/content/page/${PAGE_GALLERY}/delete`,
      body: { confirm: true },
    },
    upgrade: async (root) => {
      await prepareSameIdV2(
        root,
        [
          { id: PAGE_HOME, kind: 'home', title: '首页', order: 0, inNav: true },
          { id: PAGE_GALLERY, title: '展列', order: 1, inNav: true },
        ],
        [
          { pageId: PAGE_HOME, order: 0 },
          { pageId: PAGE_GALLERY, order: 1 },
        ],
        {
          'zh-CN': { [PAGE_HOME]: 'index', [PAGE_GALLERY]: 'gallery' },
          en: { [PAGE_HOME]: 'index', [PAGE_GALLERY]: 'gallery' },
        },
      );
    },
    assertSuccess: async (root, response) => {
      const envelope = response.json() as {
        ok?: boolean;
        value?: { id?: string; trashPath?: string; detached?: (string | number)[] };
      };
      expect(envelope.ok).toBe(true);
      expect(envelope.value).toMatchObject({
        id: PAGE_GALLERY,
        trashPath: `.trash/content/pages/${PAGE_GALLERY}.md`,
        detached: [1],
      });
      expect(existsSync(pagePath(root, PAGE_GALLERY))).toBe(false);
      expect(existsSync(join(root, '.trash', 'content', 'pages', `${PAGE_GALLERY}.md`))).toBe(true);
      const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
        schemaVersion: number;
        navigation: { pageId: string }[];
        addresses: Record<string, Record<string, string>>;
      };
      expect(project.schemaVersion).toBe(2);
      expect(project.navigation.map((entry) => entry.pageId)).toEqual([PAGE_HOME]);
      // ADR-0038 §2.4：addresses 条目保留（旧地址落点靠它）。
      expect(project.addresses['zh-CN']?.[PAGE_GALLERY]).toBe('gallery');
    },
  },
];

for (const routeCase of ROUTE_CASES) {
  describe(`同请求先拒后过：${routeCase.label}（隔离实例）`, () => {
    let server: StudioServer;
    let root: string;
    let saved: SavedRequest;
    let treeBefore: Map<string, Buffer>;
    let manifestBefore: Buffer;

    beforeAll(async () => {
      const started = await startServerOnTypical(`page-lifecycle-same-${routeCase.key}`);
      server = started.server;
      root = started.root;
      saved = routeCase.saved;
      // 预置合法形状的回收区清单：覆盖「预先存在的 .trash/manifest 原样保持」场景。
      manifestBefore = await seedTrashManifest(root);
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      treeBefore = await snapshotTree(root);
    });

    afterAll(async () => {
      if (server !== undefined && root !== undefined) {
        await stopServer(server, root);
      }
    });

    it('v1 合法请求拒绝：信封 + 全树递归零副作用（含预置清单原样）', async () => {
      const response = await sendSaved(server, saved);
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: routeCase.rejectPath },
      });

      await waitForLockRelease(root);
      // 预置的回收区清单字节原样；.txn / .gitignore 原本不存在、也不被创建。
      expect(await readFile(join(root, '.trash', 'manifest.json'))).toEqual(manifestBefore);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(existsSync(join(root, '.gitignore'))).toBe(false);
      expectTreesEqual(treeBefore, await snapshotTree(root));
    });

    it('同实例外部显式升 v2（目标 ID 不变）后重发同一请求：成功并正确落盘', async () => {
      // 外部显式升级（真实 writeProjectV2）：在**相同目标 ID**下准备合法 v2 页面，
      // 不重新 open——门读的是锁内当前盘面，不是打开时的缓存。这证明的是
      // 「同一请求、不用 open 缓存」，不是锁内竞态。
      await routeCase.upgrade(root);
      const response = await sendSaved(server, saved);
      expect(response.status).toBe(200);
      await routeCase.assertSuccess(root, response);
    });
  });
}

describe('坏 project.json：既有信封且零写入（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let projectFile: string;
  let galleryBefore: Buffer;

  beforeAll(async () => {
    const started = await startServerOnTypical('page-lifecycle-guard-readfail');
    server = started.server;
    root = started.root;
    projectFile = join(root, 'project.json');
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    galleryBefore = await readBytes(pagePath(root, PAGE_GALLERY));
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('五路 → 现有 internal 信封、零写入；恢复后回到版本门拒写', async () => {
    const corrupted = '{ 这不是 JSON';
    const projectBefore = await readBytes(projectFile);
    await writeFile(projectFile, corrupted);

    // 坏 JSON 在锁外 pageWriteOptions 的项目文档预读就被接住（page-save-guard
    // readfail 同款分层）；版本门根本没跑到。这里按实际观察记录，不改错误形状。
    const create = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '坏项目时不该新建', address: 'no-such' },
    });
    expect(create.status).toBe(200);
    expect(create.json()).toMatchObject({
      ok: false,
      errorKind: 'internal',
      params: { stage: 'http' },
    });
    const duplicate = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect(duplicate.json()).toMatchObject({ ok: false, errorKind: 'internal' });
    const del = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/delete`, {
      body: { confirm: true },
    });
    expect(del.json()).toMatchObject({ ok: false, errorKind: 'internal' });

    expect(await readBytes(pagePath(root, PAGE_GALLERY))).toEqual(galleryBefore);
    // 损坏的盘面原样保留：服务不悄悄改写项目文档。
    expect(await readBytes(projectFile)).toEqual(Buffer.from(corrupted));

    // 恢复原始 v1 字节后重试：回到版本门（不是恢复放行）。
    await writeFile(projectFile, projectBefore);
    const retry = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect(retry.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/pages/${PAGE_GALLERY}.md` },
    });
    expect(await readBytes(pagePath(root, PAGE_GALLERY))).toEqual(galleryBefore);
  });
});

describe('未来版本：不绕过门（独立实例）', () => {
  it('schemaVersion=99 → 五路锁层拦截零写入；恢复 v1 后回到版本门拒写', async () => {
    const started = await startServerOnTypical('page-lifecycle-guard-future');
    const { server: futureServer, root: futureRoot } = started;
    const projectFile = join(futureRoot, 'project.json');
    try {
      expect(
        (await api(futureServer, 'POST', '/api/open', { body: { root: futureRoot } })).json(),
      ).toMatchObject({ ok: true });
      const projectBefore = await readBytes(projectFile);
      const pageBefore = await readBytes(pagePath(futureRoot, PAGE_GALLERY));
      const future = JSON.parse(projectBefore.toString('utf8')) as Record<string, unknown>;
      future['schemaVersion'] = 99;
      await writeFile(projectFile, JSON.stringify(future, null, 2));

      const create = await api(futureServer, 'POST', '/api/content/page', {
        body: { kind: 'custom', title: '未来版本不该新建', address: 'no-such' },
      });
      expect(create.status).toBe(200);
      // 未来版本在锁的写权限判定就被拦（precondition / invalid-state，不带 path）；
      // 版本门的 !ok 分支是第二道防线。无论走哪层，写都不发生。
      expect(create.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      const duplicate = await api(
        futureServer,
        'POST',
        `/api/content/page/${PAGE_GALLERY}/duplicate`,
        { headers: { 'content-type': 'application/json' } },
      );
      expect(duplicate.json()).toMatchObject({ ok: false, errorKind: 'precondition' });
      const structure = await api(
        futureServer,
        'POST',
        `/api/content/page/${PAGE_GALLERY}/structure`,
        { body: { order: 0 } },
      );
      expect(structure.json()).toMatchObject({ ok: false, errorKind: 'precondition' });
      const address = await api(futureServer, 'POST', `/api/content/page/${PAGE_ABOUT}/address`, {
        body: { locale: 'zh-CN', address: 'studio-renamed' },
      });
      expect(address.json()).toMatchObject({ ok: false, errorKind: 'precondition' });
      const del = await api(futureServer, 'POST', `/api/content/page/${PAGE_GALLERY}/delete`, {
        body: { confirm: true },
      });
      expect(del.json()).toMatchObject({ ok: false, errorKind: 'precondition' });

      expect(await readBytes(pagePath(futureRoot, PAGE_GALLERY))).toEqual(pageBefore);

      await writeFile(projectFile, projectBefore);
      const restored = await api(futureServer, 'POST', `/api/content/page/${PAGE_GALLERY}/delete`, {
        body: { confirm: true },
      });
      expect(restored.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: `content/pages/${PAGE_GALLERY}.md` },
      });
      expect(await readBytes(pagePath(futureRoot, PAGE_GALLERY))).toEqual(pageBefore);
    } finally {
      await stopServer(started.server, started.root);
    }
  });
});

describe('锁冲突与同请求恢复（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let lockFile: string;
  /** 保存的同一请求：三次（locked / 释放后 / 升 v2 后）URL、headers 完全相同。 */
  let saved: SavedRequest;

  beforeAll(async () => {
    const started = await startServerOnTypical('page-lifecycle-guard-lock');
    server = started.server;
    root = started.root;
    lockFile = join(root, '.lock');
    saved = {
      method: 'POST',
      url: `/api/content/page/${PAGE_GALLERY}/duplicate`,
      headers: { 'content-type': 'application/json' },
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
    const projectBefore = await readBytes(join(root, 'project.json'));
    const pageBefore = await readBytes(pagePath(root, PAGE_GALLERY));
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

    const blocked = await sendSaved(server, saved);
    expect(blocked.status).toBe(200);
    expect(blocked.json()).toMatchObject({
      ok: false,
      errorKind: 'locked',
      lock: { pid: 999_999, host: 'OTHER-HOST', mode: 'process' },
    });
    expect(await readBytes(join(root, 'project.json'))).toEqual(projectBefore);
    expect(await readBytes(pagePath(root, PAGE_GALLERY))).toEqual(pageBefore);
  });

  it('释放后同一请求先落版本门（v1 invalid-state，零写入）', async () => {
    // 只移除测试自己放置的锁文件（本临时项目内）；不触碰其他工作树或用户项目。
    await rm(lockFile, { force: true });
    const projectBefore = await readBytes(join(root, 'project.json'));
    const pageBefore = await readBytes(pagePath(root, PAGE_GALLERY));

    const released = await sendSaved(server, saved);
    expect(released.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/pages/${PAGE_GALLERY}.md` },
    });
    expect(await readBytes(join(root, 'project.json'))).toEqual(projectBefore);
    expect(await readBytes(pagePath(root, PAGE_GALLERY))).toEqual(pageBefore);
  });

  it('同实例外部显式升 v2（目标 ID 不变）后重发同一请求：成功并落盘', async () => {
    // 外部显式升级：在相同目标 ID（PAGE_GALLERY）下准备合法 v2 页面，不重新 open。
    // 与前两步共用同一个 saved 请求描述（URL / headers 不变）。
    await prepareSameIdV2(
      root,
      [
        { id: PAGE_HOME, kind: 'home', title: '首页', order: 0, inNav: true },
        { id: PAGE_GALLERY, title: '展列', order: 1, inNav: true },
      ],
      [
        { pageId: PAGE_HOME, order: 0 },
        { pageId: PAGE_GALLERY, order: 1 },
      ],
      {
        'zh-CN': { [PAGE_HOME]: 'index', [PAGE_GALLERY]: 'gallery' },
        en: { [PAGE_HOME]: 'index', [PAGE_GALLERY]: 'gallery' },
      },
    );

    const retry = await sendSaved(server, saved);
    expect(retry.status).toBe(200);
    expect(retry.json()).toMatchObject({ ok: true });
    const copyId = (retry.json() as { value?: { id?: string } }).value?.id ?? '';
    expect(copyId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(existsSync(pagePath(root, copyId))).toBe(true);
    const text = await readFile(pagePath(root, copyId), 'utf8');
    expect(text).toContain('title: 展列');
    expect(text).toContain('mode: blocks');
    const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
      addresses: Record<string, Record<string, string>>;
    };
    expect(project.schemaVersion).toBe(2);
    expect(project.addresses['zh-CN']?.[copyId]).toBe('gallery-2');
  });
});

describe('真实 v2 项目：既有业务拒绝面保持（独立实例）', () => {
  const R_HOME = '01JD8Q2W3X4Y5Z6A7B8C9DV801';
  const R_DETAIL = '01JD8Q2W3X4Y5Z6A7B8C9DV802';
  const R_PARENT = '01JD8Q2W3X4Y5Z6A7B8C9DV803';
  const R_CHILD = '01JD8Q2W3X4Y5Z6A7B8C9DV804';

  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('page-lifecycle-guard-v2');
    server = started.server;
    root = started.root;
    const directory = join(root, 'content', 'pages');
    await rm(directory, { recursive: true, force: true });
    await mkdirAsync(directory, { recursive: true });
    await writeFile(
      pagePath(root, R_HOME),
      writeFrontMatter(v2Page(R_HOME, { kind: 'home', title: '首页', inNavigation: true }), ''),
    );
    await writeFile(
      pagePath(root, R_DETAIL),
      writeFrontMatter(
        v2Page(R_DETAIL, { kind: 'detail-preset', title: '详情预设', order: 1 }),
        '',
      ),
    );
    await writeFile(
      pagePath(root, R_PARENT),
      writeFrontMatter(v2Page(R_PARENT, { title: '父页', order: 2 }), ''),
    );
    await writeFile(
      pagePath(root, R_CHILD),
      writeFrontMatter(v2Page(R_CHILD, { title: '子页', parentId: R_PARENT, order: 0 }), ''),
    );
    await writeProjectV2(root, {
      schemaVersion: 2,
      site: {
        name: 'page-lifecycle-guard-v2',
        author: 'test',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN'],
        styleFamily: LEGACY_FAMILY,
        favicon: null,
        footer: { 'zh-CN': '' },
        basePath: '',
      },
      settings: { params: { enabled: true } },
      navigation: [{ pageId: R_HOME, label: { 'zh-CN': '首页' }, order: 0 }],
      addresses: {
        'zh-CN': { [R_HOME]: 'index', [R_PARENT]: 'branch', [R_CHILD]: 'branch/leaf' },
      },
    });
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('首页 / detail-preset 拒绝复制、有子页拒绝删除（守卫在回收区之前）', async () => {
    const homeBefore = await readBytes(pagePath(root, R_HOME));
    const detailBefore = await readBytes(pagePath(root, R_DETAIL));
    const parentBefore = await readBytes(pagePath(root, R_PARENT));
    const projectBefore = await readBytes(join(root, 'project.json'));

    const home = await api(server, 'POST', `/api/content/page/${R_HOME}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect(home.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/pages/${R_HOME}.md` },
    });

    const detail = await api(server, 'POST', `/api/content/page/${R_DETAIL}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect(detail.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'detail-preset-exists', path: `content/pages/${R_DETAIL}.md` },
    });

    const del = await api(server, 'POST', `/api/content/page/${R_PARENT}/delete`, {
      body: { confirm: true },
    });
    expect(del.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'has-children', path: `content/pages/${R_PARENT}.md` },
      children: [R_CHILD],
    });

    expect(await readBytes(pagePath(root, R_HOME))).toEqual(homeBefore);
    expect(await readBytes(pagePath(root, R_DETAIL))).toEqual(detailBefore);
    expect(await readBytes(pagePath(root, R_PARENT))).toEqual(parentBefore);
    expect(await readBytes(join(root, 'project.json'))).toEqual(projectBefore);
  });

  it('parent-cycle 与地址冲突 / I-07 向下保持（零写入）', async () => {
    const projectBefore = await readBytes(join(root, 'project.json'));

    const cycle = await api(server, 'POST', `/api/content/page/${R_PARENT}/structure`, {
      body: { parentId: R_CHILD },
    });
    expect(cycle.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'parent-cycle', path: `content/pages/${R_PARENT}.md` },
    });

    const occupied = await api(server, 'POST', `/api/content/page/${R_CHILD}/address`, {
      body: { locale: 'zh-CN', address: 'branch' },
    });
    expect(occupied.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'duplicate-address', path: 'project.json' },
    });

    const downward = await api(server, 'POST', `/api/content/page/${R_PARENT}/address`, {
      body: { locale: 'zh-CN', address: 'renamed' },
    });
    expect(downward.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/pages/${R_PARENT}.md` },
      children: [R_CHILD],
    });

    const created = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '撞地址页', address: 'branch' },
    });
    expect(created.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'duplicate-address', path: 'project.json' },
    });

    expect(await readBytes(join(root, 'project.json'))).toEqual(projectBefore);
  });
});
