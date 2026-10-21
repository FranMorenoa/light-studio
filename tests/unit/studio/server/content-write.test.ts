/**
 * Wave 4 S1 作品写入面（studio-http.md §3）：
 * - `POST /api/content/work`：建单图作品 / 组照，服务端生成 ULID 与 createdAt，
 *   title 取素材文件名（导入落进 Asset.title 的那份）或「未命名组照」，写
 *   `content/works/<id>.md` 走 `.lock`，不自动提交 Git；引用不存在的 asset 与
 *   cover ∉ members 都给 precondition；
 * - `POST /api/content/work/:id/delete`：移入回收区 `.trash/`（ADR-0041 §2.3），
 *   原位置消失、manifest 记账、返回 trashPath 与 detached 牵连清单；仍被页面引用
 *   给 precondition 并回 paths；confirm 门与 not-found；人工取回后照常可读；
 * - `GET /api/content/page/:id`：形状同 work 读，找不到给 precondition / not-found；
 * - `POST /api/content/page/:id/delete`（studio-http.md §3，ADR-0043 / D-182）：移入
 *   回收区 `.trash/`、原位置消失、manifest 记账（references.navigationSlots 等）、
 *   载荷 detached 记牵连清单（导航槽位、子页 id）、project.json 导航条目同步摘除而
 *   addresses 保留、没有「被引用先拒绝」前置（首页 catalog 指向它不拦）、confirm 门
 *   与 not-found；人工取回后照常可读；首页（kind: 'home'）删除在路由层拒绝——
 *   precondition / home-protected、页面原位不动、回收区与 manifest 零写入
 *   （ADR-0044 / D-183）。
 */

import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FIXED_NOW, api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const ASSET_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DA009';
const ASSET_RIDGE_02 = '01JD8Q2W3X4Y5Z6A7B8C9DA002';
const ASSET_RIDGE_03 = '01JD8Q2W3X4Y5Z6A7B8C9DA003';
const WORK_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const PAGE_HOME = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
const PAGE_GALLERY = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const PAGE_ABOUT = '01JD8Q2W3X4Y5Z6A7B8C9DP003';
const PAGE_CHILD = '01JD8Q2W3X4Y5Z6A7B8C9DP005';
const MISSING_ASSET = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
const MISSING_WORK = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
const MISSING_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';

let server: StudioServer;
let root: string;
/** 上一个用例删进回收区的作品 id（「人工取回」用例从这里接手）。 */
let lastTrashedWorkId = '';
/** 上一个用例删进回收区的页面 id（「人工取回」用例从这里接手）。 */
let lastTrashedPageId = '';

interface Envelope {
  readonly ok: boolean;
  readonly value?: {
    readonly id?: string;
    readonly frontmatter?: Record<string, unknown>;
    readonly body?: string;
    /** 删除成功载荷（ADR-0041 §2.3）：回收区落点与一并解除的引用。 */
    readonly trashPath?: string;
    readonly detached?: readonly string[];
  };
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg?: string };
  readonly paths?: readonly string[];
}

interface TrashManifestEntryLike {
  readonly kind: string;
  readonly id: string;
  readonly commit: string;
  readonly originalPath: string;
  readonly trashPath: string;
  readonly references: {
    readonly pageIds: readonly string[];
    readonly childPageIds: readonly string[];
    readonly navigationSlots: readonly number[];
  };
}

async function readTrashManifest(rootDir: string): Promise<TrashManifestEntryLike[]> {
  return JSON.parse(
    await readFile(join(rootDir, '.trash', 'manifest.json'), 'utf8'),
  ) as TrashManifestEntryLike[];
}

async function worksDirFileNames(): Promise<string[]> {
  return readdir(join(root, 'content', 'works'));
}

async function pagesDirFileNames(): Promise<string[]> {
  return readdir(join(root, 'content', 'pages'));
}

beforeAll(async () => {
  const started = await startServerOnTypical('content-write-routes');
  server = started.server;
  root = started.root;
  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

describe('POST /api/content/work', () => {
  it('建单图作品：ULID id + createdAt 服务端生成，title 取素材标题（导入时的文件名），正文为空', async () => {
    const before = await worksDirFileNames();
    const response = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'single', assetId: ASSET_WILDERNESS },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const id = envelope.value?.id;
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

    const text = await readFile(join(root, 'content', 'works', `${id}.md`), 'utf8');
    expect(text).toContain('kind: single');
    expect(text).toContain(`assetId: ${ASSET_WILDERNESS}`);
    expect(text).toContain('title: 旷野');
    expect(text).toContain(`createdAt: ${FIXED_NOW.toISOString()}`);
    expect(text).toContain('customFields: []');
    // 夹具里没有的新文件，且老文件一个不动
    const after = await worksDirFileNames();
    expect(after).toHaveLength(before.length + 1);

    const read = await api(server, 'GET', `/api/content/work/${id}`);
    const readEnvelope = read.json() as Envelope;
    expect(readEnvelope.ok).toBe(true);
    expect(readEnvelope.value?.body).toBe('');
  });

  it('建组照：title「未命名组照」，members 有序落盘，缺省 coverAssetId 按 null（跟随首张）', async () => {
    const response = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'series', members: [ASSET_RIDGE_03, ASSET_RIDGE_02] },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const id = envelope.value?.id ?? '';

    const text = await readFile(join(root, 'content', 'works', `${id}.md`), 'utf8');
    expect(text).toContain('kind: series');
    expect(text).toContain('title: 未命名组照');
    expect(text.indexOf(`- ${ASSET_RIDGE_03}`)).toBeLessThan(text.indexOf(`- ${ASSET_RIDGE_02}`));
    expect(text).toContain('coverAssetId: null');
    expect(text).toContain('sceneNotes: {}');
  });

  it('coverAssetId 属于 members：原样落盘', async () => {
    const response = await api(server, 'POST', '/api/content/work', {
      body: {
        kind: 'series',
        members: [ASSET_RIDGE_02, ASSET_RIDGE_03],
        coverAssetId: ASSET_RIDGE_03,
      },
    });
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const text = await readFile(
      join(root, 'content', 'works', `${envelope.value?.id ?? ''}.md`),
      'utf8',
    );
    expect(text).toContain(`coverAssetId: ${ASSET_RIDGE_03}`);
  });

  it('coverAssetId 不属于 members → 200 { precondition }，一个文件都不写', async () => {
    const before = await worksDirFileNames();
    const response = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'series', members: [ASSET_RIDGE_02], coverAssetId: ASSET_RIDGE_03 },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition?.reason).toBe('cover-not-in-members');
    expect(await worksDirFileNames()).toEqual(before);
  });

  it('引用不存在的 asset → 200 { precondition: not-found }，不写文件', async () => {
    const before = await worksDirFileNames();
    const response = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'single', assetId: MISSING_ASSET },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({ reason: 'not-found', path: 'content/assets.json' });
    expect(await worksDirFileNames()).toEqual(before);
  });

  it('kind 非法 / assetId 缺失 / members 不是字符串数组 → 200 { usage }', async () => {
    const badKind = await api(server, 'POST', '/api/content/work', { body: { kind: 'album' } });
    expect((badKind.json() as Envelope).errorKind).toBe('usage');

    const badAsset = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'single', assetId: 42 },
    });
    expect((badAsset.json() as Envelope).usage?.arg).toBe('assetId');

    const badMembers = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'series', members: [1, 2] },
    });
    expect((badMembers.json() as Envelope).usage?.arg).toBe('members');
  });
});

describe('POST /api/content/work/:id/delete', () => {
  it('删自己建的作品：移入回收区、原位置消失、返回 trashPath 与 detached，manifest 记账', async () => {
    const created = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'single', assetId: ASSET_WILDERNESS },
    });
    const id = (created.json() as Envelope).value?.id ?? '';
    const originalBytes = await readFile(join(root, 'content', 'works', `${id}.md`));
    expect(await worksDirFileNames()).toContain(`${id}.md`);

    const response = await api(server, 'POST', `/api/content/work/${id}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value).toEqual({
      id,
      trashPath: `.trash/content/works/${id}.md`,
      detached: [],
    });
    // 原位置消失，回收区里字节原样（移入，不是销毁，ADR-0038 §2.2）
    expect(await worksDirFileNames()).not.toContain(`${id}.md`);
    expect(await readFile(join(root, '.trash', 'content', 'works', `${id}.md`))).toEqual(
      originalBytes,
    );
    // manifest 逐次记账（ADR-0038 §2.1 全字段集 + references）：commit 留空串待提交回填
    const entry = (await readTrashManifest(root)).find(
      (item) => item.kind === 'work' && item.id === id,
    );
    expect(entry).toEqual({
      kind: 'work',
      id,
      commit: '',
      originalPath: `content/works/${id}.md`,
      trashPath: `.trash/content/works/${id}.md`,
      command: 'content work delete',
      deletedAt: FIXED_NOW.toISOString(),
      title: '旷野',
      detached: [],
      references: {
        collectionIds: [],
        pageIds: [],
        workIds: [],
        childCollectionIds: [],
        childPageIds: [],
        navigationSlots: [],
      },
    });
    // 素材索引与其它作品原样
    expect(await worksDirFileNames()).toContain(`${WORK_WILDERNESS}.md`);
    lastTrashedWorkId = id;
  });

  it('人工从回收区把文件搬回原位后照常可读（删除可恢复，ADR-0038 §2.2）', async () => {
    expect(lastTrashedWorkId).not.toBe('');
    await copyFile(
      join(root, '.trash', 'content', 'works', `${lastTrashedWorkId}.md`),
      join(root, 'content', 'works', `${lastTrashedWorkId}.md`),
    );
    const read = await api(server, 'GET', `/api/content/work/${lastTrashedWorkId}`);
    const readEnvelope = read.json() as Envelope;
    expect(readEnvelope.ok).toBe(true);
    expect(readEnvelope.value?.id).toBe(lastTrashedWorkId);
    expect(readEnvelope.value?.frontmatter?.['title']).toBe('旷野');
  });

  it('删所属合集里的作品：合集索引同步摘除（detached 记录），作品文件进回收区', async () => {
    const createdWork = await api(server, 'POST', '/api/content/work', {
      body: { kind: 'single', assetId: ASSET_WILDERNESS },
    });
    const workId = (createdWork.json() as Envelope).value?.id ?? '';
    const createdCollection = await api(server, 'POST', '/api/content/collection', {
      body: { name: '牵连合集' },
    });
    const collectionId = (createdCollection.json() as Envelope).value?.id ?? '';

    // 把作品写进合集索引（save 补丁不收 workIds；测试直改文件，loadLayersTolerant 同源可读）
    const collectionsPath = join(root, 'content', 'collections.json');
    const collections = JSON.parse(await readFile(collectionsPath, 'utf8')) as Array<{
      id: string;
      workIds: string[];
    }>;
    const target = collections.find((entry) => entry.id === collectionId);
    expect(target).toBeDefined();
    target?.workIds.push(workId);
    await writeFile(collectionsPath, JSON.stringify(collections));

    const response = await api(server, 'POST', `/api/content/work/${workId}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.detached).toEqual([collectionId]);
    expect(envelope.value?.trashPath).toBe(`.trash/content/works/${workId}.md`);

    // 合集索引里这条引用已同步摘除（牵连清单里报过的就是被解除的）
    const after = JSON.parse(await readFile(collectionsPath, 'utf8')) as Array<{
      id: string;
      workIds: string[];
    }>;
    expect(after.find((entry) => entry.id === collectionId)?.workIds).not.toContain(workId);
    // 作品文件进了回收区
    expect(await worksDirFileNames()).not.toContain(`${workId}.md`);
    expect(await worksDirFileNames()).toContain(`${WORK_WILDERNESS}.md`);
  });

  it('仍被页面引用（夹具 DW002 在关于页的 fixed source 里）→ 200 { precondition: referenced, paths }，文件不动也不进回收区', async () => {
    const before = await readFile(join(root, 'content', 'works', `${WORK_WILDERNESS}.md`), 'utf8');
    const response = await api(server, 'POST', `/api/content/work/${WORK_WILDERNESS}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition?.reason).toBe('referenced');
    expect(envelope.paths).toEqual(['content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP003.md']);
    expect(await readFile(join(root, 'content', 'works', `${WORK_WILDERNESS}.md`), 'utf8')).toBe(
      before,
    );
    // 被拦的删除不进回收区
    const trashed = await readdir(join(root, '.trash', 'content', 'works')).catch(
      () => [] as string[],
    );
    expect(trashed).not.toContain(`${WORK_WILDERNESS}.md`);
  });

  it('作品不存在 → 200 { precondition: not-found, path 指向作品文件 }', async () => {
    const response = await api(server, 'POST', `/api/content/work/${MISSING_WORK}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.precondition).toEqual({
      reason: 'not-found',
      path: `content/works/${MISSING_WORK}.md`,
    });
  });

  it('confirm 不是 true → 200 { usage: confirm }，什么都不删', async () => {
    const before = await worksDirFileNames();
    const response = await api(server, 'POST', `/api/content/work/${WORK_WILDERNESS}/delete`, {
      body: { confirm: false },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('confirm');
    expect(await worksDirFileNames()).toEqual(before);
  });
});

describe('GET /api/content/page/:id', () => {
  it('读真实夹具页面：frontmatter 字段与正文都在', async () => {
    const response = await api(server, 'GET', `/api/content/page/${PAGE_GALLERY}`);
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.id).toBe(PAGE_GALLERY);
    expect(envelope.value?.frontmatter?.['title']).toBe('展列');
    expect(envelope.value?.frontmatter?.['kind']).toBe('gallery');
    expect(envelope.value?.frontmatter?.['inNavigation']).toBe(true);
    expect(envelope.value?.body).toBe('展列正文。\n');
  });

  it('页面不存在 → 200 { precondition: not-found, path 指向页面文件 }', async () => {
    const response = await api(server, 'GET', '/api/content/page/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ');
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.precondition).toEqual({
      reason: 'not-found',
      path: 'content/pages/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ.md',
    });
  });

  it('id 不是 ULID → 200 { errorKind: usage }', async () => {
    const response = await api(server, 'GET', '/api/content/page/..%2Fescaped');
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
  });
});

describe('POST /api/content/page/:id/delete', () => {
  it('首页删除被拒：precondition / home-protected，页面原位不动，回收区与 manifest 零写入（ADR-0044 / D-183）', async () => {
    // 夹具首页（kind: home）在 navigation 下标 0：删除请求必须被路由层拦下
    const manifestBefore = await readTrashManifest(root);
    const originalBytes = await readFile(join(root, 'content', 'pages', `${PAGE_HOME}.md`));

    const response = await api(server, 'POST', `/api/content/page/${PAGE_HOME}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    // 既有 precondition 信封形状 + 既有 kebab 风格 reason token，零新增诊断 code
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({
      reason: 'home-protected',
      path: `content/pages/${PAGE_HOME}.md`,
    });
    // 首页文件原位字节不动；回收区里没有它（.trash/content/pages 此时还不存在）
    expect(await readFile(join(root, 'content', 'pages', `${PAGE_HOME}.md`))).toEqual(
      originalBytes,
    );
    const trashedPages = await readdir(join(root, '.trash', 'content', 'pages')).catch(
      () => [] as string[],
    );
    expect(trashedPages).not.toContain(`${PAGE_HOME}.md`);
    // manifest 零追加（被拦的删除不记 manifest，ADR-0038 §2.1 逐次记账口径不变）
    expect(await readTrashManifest(root)).toEqual(manifestBefore);
  });

  it('删在导航里的页面：移入回收区、原位置消失、manifest 记账、载荷 detached 记导航槽位，project.json 摘除条目而 addresses 保留', async () => {
    const originalBytes = await readFile(join(root, 'content', 'pages', `${PAGE_GALLERY}.md`));
    expect(await pagesDirFileNames()).toContain(`${PAGE_GALLERY}.md`);

    const response = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    // 展列页在夹具 project.navigation 的下标 1：牵连清单按 studio-http.md §3 记进 detached
    expect(envelope.value).toEqual({
      id: PAGE_GALLERY,
      trashPath: `.trash/content/pages/${PAGE_GALLERY}.md`,
      detached: [1],
    });
    // 原位置消失，回收区里字节原样（移入，不是销毁，ADR-0038 §2.2）
    expect(await pagesDirFileNames()).not.toContain(`${PAGE_GALLERY}.md`);
    expect(await readFile(join(root, '.trash', 'content', 'pages', `${PAGE_GALLERY}.md`))).toEqual(
      originalBytes,
    );
    // manifest 逐次记账：references.navigationSlots 记下被移除的导航槽位（写路径的
    // detached 字段语义是「解除的引用 id」，页面对它恒为空——区别于载荷的 detached）
    const entry = (await readTrashManifest(root)).find(
      (item) => item.kind === 'page' && item.id === PAGE_GALLERY,
    );
    expect(entry).toEqual({
      kind: 'page',
      id: PAGE_GALLERY,
      commit: '',
      originalPath: `content/pages/${PAGE_GALLERY}.md`,
      trashPath: `.trash/content/pages/${PAGE_GALLERY}.md`,
      command: 'content page delete',
      deletedAt: FIXED_NOW.toISOString(),
      title: '展列',
      detached: [],
      references: {
        collectionIds: [],
        pageIds: [],
        workIds: [],
        childCollectionIds: [],
        childPageIds: [],
        navigationSlots: [1],
      },
    });
    // I-10：导航条目同步摘除；ADR-0038 §2.4：addresses 条目保留（旧地址落点靠它）
    const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      navigation: { pageId: string }[];
      addresses: Record<string, Record<string, string>>;
    };
    expect(project.navigation.map((item) => item.pageId)).toEqual([
      '01JD8Q2W3X4Y5Z6A7B8C9DP001',
      PAGE_ABOUT,
    ]);
    expect(project.addresses['zh-CN']?.[PAGE_GALLERY]).toBe('portfolio');
    lastTrashedPageId = PAGE_GALLERY;
  });

  it('人工从回收区把页面文件搬回原位后照常可读（删除可恢复，ADR-0038 §2.2）', async () => {
    expect(lastTrashedPageId).not.toBe('');
    await copyFile(
      join(root, '.trash', 'content', 'pages', `${lastTrashedPageId}.md`),
      join(root, 'content', 'pages', `${lastTrashedPageId}.md`),
    );
    const read = await api(server, 'GET', `/api/content/page/${lastTrashedPageId}`);
    const readEnvelope = read.json() as Envelope;
    expect(readEnvelope.ok).toBe(true);
    expect(readEnvelope.value?.id).toBe(lastTrashedPageId);
    expect(readEnvelope.value?.frontmatter?.['title']).toBe('展列');
  });

  it('牵连清单含导航槽位与子页 id：子页文件原地保留不级联，首页 catalog 指向它不拦（无被引用前置，ADR-0043 §2.2）', async () => {
    // 夹具没有子页、命令面也没有建页路由：直写一个子页文件（测试直改文件与
    // work delete 用例补 collections.json 同款，loadLayersTolerant 同源可读）
    await writeFile(
      join(root, 'content', 'pages', `${PAGE_CHILD}.md`),
      [
        '---',
        `id: ${PAGE_CHILD}`,
        'kind: custom',
        `parentId: ${PAGE_ABOUT}`,
        'title: 子页',
        'intro: {}',
        'modules: []',
        'inNavigation: false',
        'order: 9',
        'withdrawn: false',
        '---',
        '',
      ].join('\n'),
    );
    const projectPath = join(root, 'project.json');
    const before = JSON.parse(await readFile(projectPath, 'utf8')) as {
      navigation: { pageId: string }[];
    };
    const slot = before.navigation.findIndex((item) => item.pageId === PAGE_ABOUT);
    expect(slot).toBeGreaterThanOrEqual(0);

    const response = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.trashPath).toBe(`.trash/content/pages/${PAGE_ABOUT}.md`);
    // 牵连清单 = 被移除的导航槽位 + 子页 id（studio-http.md §3 的 page delete 行）
    expect(envelope.value?.detached).toEqual([slot, PAGE_CHILD]);
    // 首页 catalog 指向关于页（DP001 → DP003）不构成拒绝前置，只进 manifest 的 references
    const entry = (await readTrashManifest(root)).find(
      (item) => item.kind === 'page' && item.id === PAGE_ABOUT,
    );
    expect(entry?.references.pageIds).toEqual(['01JD8Q2W3X4Y5Z6A7B8C9DP001']);
    expect(entry?.references.navigationSlots).toEqual([slot]);
    expect(entry?.references.childPageIds).toEqual([PAGE_CHILD]);
    // 子页不级联删除
    expect(await pagesDirFileNames()).toContain(`${PAGE_CHILD}.md`);
    // 导航里关于页的条目也摘掉了
    const after = JSON.parse(await readFile(projectPath, 'utf8')) as {
      navigation: { pageId: string }[];
    };
    expect(after.navigation.map((item) => item.pageId)).not.toContain(PAGE_ABOUT);
  });

  it('页面不存在 → 200 { precondition: not-found, path 指向页面文件 }', async () => {
    const response = await api(server, 'POST', `/api/content/page/${MISSING_PAGE}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.precondition).toEqual({
      reason: 'not-found',
      path: `content/pages/${MISSING_PAGE}.md`,
    });
  });

  it('confirm 不是 true → 200 { usage: confirm }，什么都不删', async () => {
    const before = await pagesDirFileNames();
    const response = await api(server, 'POST', `/api/content/page/${PAGE_CHILD}/delete`, {
      body: { confirm: false },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('confirm');
    expect(await pagesDirFileNames()).toEqual(before);
  });

  it('id 不是 ULID → 200 { errorKind: usage }', async () => {
    const response = await api(server, 'POST', '/api/content/page/..%2Fescaped/delete', {
      body: { confirm: true },
    });
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
  });
});
