/**
 * Wave 4 S1 作品写入面 + Wave 12 S1 页面生命周期（studio-http.md §3）：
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
 *   载荷 detached 记导航槽位（子页分量自 ADR-0056 / D-195 起恒空）、project.json
 *   导航条目同步摘除而 addresses 保留、没有「被引用先拒绝」前置（首页 catalog 指向
 *   它不拦）、confirm 门与 not-found；人工取回后照常可读；首页（kind: 'home'）删除
 *   在路由层拒绝——precondition / home-protected、页面原位不动、回收区与 manifest
 *   零写入（ADR-0044 / D-183）；**有子页的删除同样拒绝**——precondition /
 *   has-children + 信封顶层 children（ADR-0056 / D-195）；
 * - `POST /api/content/page`（ADR-0056 / D-195）：建页面——服务端生成 ULID
 *   （Page 无 createdAt）、withdrawn / modules / intro 初值、地址只落源语言、
 *   order 缺省同级最大 +1 / 显式插入顺延、`inNavigation: true` 同锁追加导航条目并
 *   回写；拒绝面：home / 标题字素 / 地址格式与保留字（usage），地址占用
 *   （duplicate-address）、父页不存在（invalid-parent）、I-07 前缀（usage）、
 *   detail-preset 已存在（precondition）；
 * - `POST /api/content/page/:id/duplicate`（ADR-0056 / D-195）：复制当前盘面
 *   （标题 / intro / modules / 正文深拷贝）、withdrawn 与 inNavigation 归 false、
 *   不复制导航、order 紧随原页（同级顺延）、地址逐语言 -2 自增（超 60 字素给
 *   invalid-state 不截断）；首页与 detail-preset 拒绝复制；body 可省略。
 */

import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  FIXED_NOW,
  api,
  readBytes,
  startServerOnTypical,
  stopServer,
  type StudioServer,
} from './helpers.js';

const ASSET_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DA009';
const ASSET_RIDGE_02 = '01JD8Q2W3X4Y5Z6A7B8C9DA002';
const ASSET_RIDGE_03 = '01JD8Q2W3X4Y5Z6A7B8C9DA003';
const WORK_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const PAGE_HOME = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
const PAGE_GALLERY = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const PAGE_ABOUT = '01JD8Q2W3X4Y5Z6A7B8C9DP003';
const PAGE_DETAIL = '01JD8Q2W3X4Y5Z6A7B8C9DP004';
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
    /** 删除成功载荷（ADR-0041 §2.3）：回收区落点与一并解除的引用（页面 = 导航槽位）。 */
    readonly trashPath?: string;
    readonly detached?: readonly (string | number)[];
  };
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg?: string };
  readonly paths?: readonly string[];
  /** 有子页删除被拒（ADR-0056 / D-195）：子页 id 列表，与合集删除同形（D-134）。 */
  readonly children?: readonly string[];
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

/** project.json 的导航与地址表（创建 / 复制用例的前后对照）。 */
interface ProjectFileShape {
  navigation: { pageId: string; label: Record<string, string>; order: number }[];
  addresses: Record<string, Record<string, string>>;
}

async function readProjectFile(): Promise<ProjectFileShape> {
  return JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as ProjectFileShape;
}

/** 读某页 frontmatter 里一个标量键的原始文本（如 `order: 3` → `'3'`）。 */
async function pageFrontmatterValue(id: string, key: string): Promise<string | null> {
  const text = await readFile(join(root, 'content', 'pages', `${id}.md`), 'utf8');
  const match = new RegExp(`^${key}: (.*)$`, 'mu').exec(text);
  return match === null ? null : (match[1] ?? null);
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

  it('有子页删除被拒：precondition / has-children + 顶层 children，父页与子页文件字节不变、manifest 零追加、导航不变（ADR-0056 / D-195）', async () => {
    // 夹具没有子页：直写一个子页文件（测试直改文件与 work delete 用例补
    // collections.json 同款，loadLayersTolerant 同源可读——建页路由在后面的 describe）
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
    const parentBytes = await readFile(join(root, 'content', 'pages', `${PAGE_ABOUT}.md`));
    const childBytes = await readFile(join(root, 'content', 'pages', `${PAGE_CHILD}.md`));
    const manifestBefore = await readTrashManifest(root);
    const projectBefore = await readProjectFile();

    const response = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    // 删父页会让子页的 I-07 地址前缀悬空：「父先删光子」+ 子页 id 回显
    //（与合集删除同形，D-134 顶层机器字段）
    expect(envelope.precondition).toEqual({
      reason: 'has-children',
      path: `content/pages/${PAGE_ABOUT}.md`,
    });
    expect(envelope.children).toEqual([PAGE_CHILD]);
    // 守卫在移入回收区之前：文件、导航、manifest 零写入
    expect(await readFile(join(root, 'content', 'pages', `${PAGE_ABOUT}.md`))).toEqual(parentBytes);
    expect(await readFile(join(root, 'content', 'pages', `${PAGE_CHILD}.md`))).toEqual(childBytes);
    expect(await readTrashManifest(root)).toEqual(manifestBefore);
    expect(await readProjectFile()).toEqual(projectBefore);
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

describe('POST /api/content/page（建页面，ADR-0056 / D-195）', () => {
  it('创建成功：ULID、无 createdAt、withdrawn/modules/intro 初值、标题 trim、地址只落源语言、order = 同级最大 +1、不进导航', async () => {
    const before = await pagesDirFileNames();
    const projectBefore = await readProjectFile();
    // 期望 order 从盘面现读：同级（根级）最大值 + 1，不硬编码夹具的顺序
    const rootIds = [PAGE_HOME, PAGE_GALLERY, PAGE_ABOUT, PAGE_DETAIL];
    const rootOrders = await Promise.all(
      rootIds.map(async (id) => Number(await pageFrontmatterValue(id, 'order'))),
    );
    const expectedOrder = Math.max(...rootOrders) + 1;

    const response = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '  新建一页  ', address: 'created-page' },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const id = envelope.value?.id ?? '';
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

    const text = await readFile(join(root, 'content', 'pages', `${id}.md`), 'utf8');
    expect(text).toContain('kind: custom');
    // 标题按 trim 后存储（I-03 的校验口径也是 trim 后的字素数）
    expect(text).toContain('title: 新建一页');
    expect(text).not.toContain('title:   新建一页');
    // Page 无 createdAt 字段（data-model §6.2，S0 复核勘误），一个都不能多写
    expect(text).not.toContain('createdAt');
    // intro 源语言空串（yaml 序列化为 ""；不代写任何会印在站上的句子，M09-R02）
    expect(text).toContain('intro:\n  zh-CN: ""');
    expect(text).toContain('modules: []');
    expect(text).toContain('parentId: null');
    expect(text).toContain('inNavigation: false');
    expect(text).toContain('withdrawn: false');
    expect(text).toContain(`order: ${String(expectedOrder)}`);

    // 地址只落源语言 zh-CN，en 不写（其余语言默认「未发布此页」，12-B 页面设置里补）
    const project = await readProjectFile();
    expect(project.addresses['zh-CN']?.[id]).toBe('created-page');
    expect(project.addresses['en']?.[id]).toBeUndefined();
    // 默认不进导航（M05-R02 自建页不自动入导航）
    expect(project.navigation).toEqual(projectBefore.navigation);
    // 老文件一个不动、新文件恰好一个
    const after = await pagesDirFileNames();
    expect(after).toHaveLength(before.length + 1);
    expect(after.filter((name) => !before.includes(name))).toEqual([`${id}.md`]);
  });

  it('创建 inNavigation: true：导航末尾追加条目（label 取源语言标题），本页 frontmatter 回写 true（ADR-0057 两处字面一致）', async () => {
    const before = await readProjectFile();
    const navMax = before.navigation.reduce((max, entry) => Math.max(max, entry.order), -1);

    const response = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'about', title: '导航页', address: 'nav-page', inNavigation: true },
    });
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const id = envelope.value?.id ?? '';

    const project = await readProjectFile();
    expect(project.navigation).toEqual([
      ...before.navigation,
      { pageId: id, label: { 'zh-CN': '导航页' }, order: navMax + 1 },
    ]);
    expect(project.addresses['zh-CN']?.[id]).toBe('nav-page');
    // 同锁回写：frontmatter 与导航两处字面一致
    expect(await pageFrontmatterValue(id, 'inNavigation')).toBe('true');
  });

  it('同语言地址已被占用 → precondition / duplicate-address（I-01），盘面零写入', async () => {
    const before = await pagesDirFileNames();
    // 'portfolio' 是展列页（DP002）在 zh-CN 的地址，删除后也保留在地址表里
    const response = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '重名页', address: 'portfolio' },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({
      reason: 'duplicate-address',
      path: 'project.json',
    });
    expect(await pagesDirFileNames()).toEqual(before);
  });

  it('地址格式非法 / 命中保留字 → usage（复用 checkAddressFormat 与 RESERVED_ADDRESSES，ADR-0010）；kind: home → usage', async () => {
    const before = await pagesDirFileNames();
    const badFormat = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '页', address: 'Bad_Address' },
    });
    expect((badFormat.json() as Envelope).errorKind).toBe('usage');
    expect(((badFormat.json() as Envelope).usage ?? {}).arg).toBe('address');

    const reserved = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '页', address: 'about' },
    });
    expect((reserved.json() as Envelope).errorKind).toBe('usage');
    expect(((reserved.json() as Envelope).usage ?? {}).arg).toBe('address');

    // 首页不是可新建的类型（路由层就落 usage）
    const home = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'home', title: '首页', address: 'home-2' },
    });
    expect((home.json() as Envelope).errorKind).toBe('usage');
    expect(((home.json() as Envelope).usage ?? {}).arg).toBe('kind');
    expect(await pagesDirFileNames()).toEqual(before);
  });

  it('父页不存在 → invalid-parent；带父页时地址前缀不匹配 → usage（I-07）；前缀匹配的子页可建', async () => {
    const missing = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '孤儿页', address: 'orphan', parentId: MISSING_PAGE },
    });
    expect(missing.status).toBe(200);
    const missingEnvelope = missing.json() as Envelope;
    expect(missingEnvelope.errorKind).toBe('precondition');
    expect(missingEnvelope.precondition).toEqual({
      reason: 'invalid-parent',
      path: `content/pages/${MISSING_PAGE}.md`,
    });

    // 展列页在 zh-CN 的地址是 portfolio：子页地址必须以 portfolio/ 开头
    const badPrefix = await api(server, 'POST', '/api/content/page', {
      body: {
        kind: 'custom',
        title: '子页',
        address: 'not-portfolio/child',
        parentId: PAGE_GALLERY,
      },
    });
    const badPrefixEnvelope = badPrefix.json() as Envelope;
    expect(badPrefixEnvelope.errorKind).toBe('usage');
    expect((badPrefixEnvelope.usage ?? {}).arg).toBe('address');

    // 合法前缀：建成展列页的子页，同级（展列页下）从 0 起
    const ok = await api(server, 'POST', '/api/content/page', {
      body: {
        kind: 'custom',
        title: '合法子页',
        address: 'portfolio/child',
        parentId: PAGE_GALLERY,
      },
    });
    const okEnvelope = ok.json() as Envelope;
    expect(okEnvelope.ok).toBe(true);
    const childId = okEnvelope.value?.id ?? '';
    expect(await pageFrontmatterValue(childId, 'parentId')).toBe(PAGE_GALLERY);
    expect(await pageFrontmatterValue(childId, 'order')).toBe('0');
    expect((await readProjectFile()).addresses['zh-CN']?.[childId]).toBe('portfolio/child');
  });

  it('已有 detail-preset → precondition / detail-preset-exists，path 指向既有页面文件（I-09）', async () => {
    const before = await pagesDirFileNames();
    const response = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'detail-preset', title: '第二个详情', address: 'detail-2' },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({
      reason: 'detail-preset-exists',
      path: `content/pages/${PAGE_DETAIL}.md`,
    });
    expect(await pagesDirFileNames()).toEqual(before);
  });

  it('显式 order：非整数 / 负数 → usage；合法时同级 ≥ 该值者顺延 +1（正文与 frontmatter 原样保留，只改 order 行）', async () => {
    const fractional = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '页', address: 'ordered-a', order: 1.5 },
    });
    expect(((fractional.json() as Envelope).usage ?? {}).arg).toBe('order');
    const negative = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '页', address: 'ordered-b', order: -1 },
    });
    expect(((negative.json() as Envelope).usage ?? {}).arg).toBe('order');

    // 显式 order 1 插进根级：order ≥ 1 的兄弟顺延 +1；顺延写回保留正文与全部原键
    const galleryBefore = await readFile(join(root, 'content', 'pages', `${PAGE_GALLERY}.md`));
    const aboutOrderBefore = await pageFrontmatterValue(PAGE_ABOUT, 'order');
    const detailOrderBefore = await pageFrontmatterValue(PAGE_DETAIL, 'order');

    const response = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '插队页', address: 'ordered-page', order: 1 },
    });
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const id = envelope.value?.id ?? '';
    expect(await pageFrontmatterValue(id, 'order')).toBe('1');
    // 展列页（原 order 1 ≥ 1）顺延到 2，其余键与正文一字不动
    expect((await readFile(join(root, 'content', 'pages', `${PAGE_GALLERY}.md`))).toString()).toBe(
      galleryBefore.toString().replace('order: 1', 'order: 2'),
    );
    // 关于页 / 详情预设页各自 +1
    expect(await pageFrontmatterValue(PAGE_ABOUT, 'order')).toBe(
      String(Number(aboutOrderBefore) + 1),
    );
    expect(await pageFrontmatterValue(PAGE_DETAIL, 'order')).toBe(
      String(Number(detailOrderBefore) + 1),
    );
    // 首页 order 0 < 1：不动
    expect(await pageFrontmatterValue(PAGE_HOME, 'order')).toBe('0');
  });
});

describe('POST /api/content/page/:id/duplicate（复制页面，ADR-0056 / D-195）', () => {
  it('复制成功：标题/intro/modules/正文深拷贝、withdrawn 与 inNavigation 归 false、parentId 同原页、order 紧随原页（同级顺延）、地址逐语言 -2、导航不变（body 可省略）', async () => {
    const sourceOrder = Number(await pageFrontmatterValue(PAGE_GALLERY, 'order'));
    const aboutOrderBefore = Number(await pageFrontmatterValue(PAGE_ABOUT, 'order'));
    const projectBefore = await readProjectFile();
    const sourceRead = await api(server, 'GET', `/api/content/page/${PAGE_GALLERY}`);
    const source = (sourceRead.json() as Envelope).value;

    // body 可省略：只带 content-type 不带载荷（与 /api/publish 同款）
    const response = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const id = envelope.value?.id ?? '';
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(id).not.toBe(PAGE_GALLERY);

    // 深拷贝当前盘面：frontmatter 逐字段对照 + 正文原样带走（不修改任何用户文字）
    const copyRead = await api(server, 'GET', `/api/content/page/${id}`);
    const copy = (copyRead.json() as Envelope).value;
    expect(copy?.frontmatter).toMatchObject({
      id,
      kind: source?.frontmatter?.['kind'],
      parentId: source?.frontmatter?.['parentId'],
      title: source?.frontmatter?.['title'],
      intro: source?.frontmatter?.['intro'],
      modules: source?.frontmatter?.['modules'],
      inNavigation: false,
      order: sourceOrder + 1,
      withdrawn: false,
    });
    expect(copy?.body).toBe(source?.body);

    // 同级顺延：order 大于原页的兄弟各 +1，原页自己不动
    expect(await pageFrontmatterValue(PAGE_GALLERY, 'order')).toBe(String(sourceOrder));
    expect(await pageFrontmatterValue(PAGE_ABOUT, 'order')).toBe(String(aboutOrderBefore + 1));

    // 地址逐语言 -2（zh-CN 与 en 都是 portfolio）；不复制导航
    const project = await readProjectFile();
    expect(project.addresses['zh-CN']?.[id]).toBe('portfolio-2');
    expect(project.addresses['en']?.[id]).toBe('portfolio-2');
    expect(project.addresses['zh-CN']?.[PAGE_GALLERY]).toBe('portfolio');
    expect(project.navigation).toEqual(projectBefore.navigation);
  });

  it('复制 not-found → precondition / not-found，path 指向页面文件', async () => {
    const response = await api(server, 'POST', `/api/content/page/${MISSING_PAGE}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.precondition).toEqual({
      reason: 'not-found',
      path: `content/pages/${MISSING_PAGE}.md`,
    });
  });

  it('复制首页 → invalid-state；复制 detail-preset → detail-preset-exists（I-09）；盘面零写入', async () => {
    const before = await pagesDirFileNames();
    const home = await api(server, 'POST', `/api/content/page/${PAGE_HOME}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect((home.json() as Envelope).precondition).toEqual({
      reason: 'invalid-state',
      path: `content/pages/${PAGE_HOME}.md`,
    });

    const detail = await api(server, 'POST', `/api/content/page/${PAGE_DETAIL}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect((detail.json() as Envelope).precondition).toEqual({
      reason: 'detail-preset-exists',
      path: `content/pages/${PAGE_DETAIL}.md`,
    });
    expect(await pagesDirFileNames()).toEqual(before);
  });

  it('地址自增超 60 字素 → precondition / invalid-state（I-02，不静默截断用户选的地址）', async () => {
    // 先建一个 59 字素地址的页（I-02 上限内），复制时 -2 后缀会到 61 字素
    const created = await api(server, 'POST', '/api/content/page', {
      body: { kind: 'custom', title: '长地址页', address: 'a'.repeat(59) },
    });
    const createdEnvelope = created.json() as Envelope;
    expect(createdEnvelope.ok).toBe(true);
    const longId = createdEnvelope.value?.id ?? '';

    const before = await pagesDirFileNames();
    const response = await api(server, 'POST', `/api/content/page/${longId}/duplicate`, {
      headers: { 'content-type': 'application/json' },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({
      reason: 'invalid-state',
      path: `content/pages/${longId}.md`,
    });
    expect(await pagesDirFileNames()).toEqual(before);
  });
});
/* ------------------------------------------------------------------ */
/* 12-B S7：结构与地址两条路由（studio-http.md §3，ADR-0056 / D-195）      */
/* ------------------------------------------------------------------ */

/** 全部页面的 { id → { order, parentId } }（读 frontmatter 原文，作顺延前后的对照）。 */
interface PageTreeEntry {
  readonly order: number;
  readonly parentId: string | null;
}

async function readPageTree(): Promise<Record<string, PageTreeEntry>> {
  const out: Record<string, PageTreeEntry> = {};
  for (const name of await pagesDirFileNames()) {
    const id = name.replace(/\.md$/u, '');
    const order = Number(await pageFrontmatterValue(id, 'order'));
    const rawParent = await pageFrontmatterValue(id, 'parentId');
    out[id] = {
      order,
      parentId: rawParent === null || rawParent === 'null' ? null : (rawParent ?? null),
    };
  }
  return out;
}

async function readPageParent(id: string): Promise<string | null> {
  return (await readPageTree())[id]?.parentId ?? null;
}

describe('POST /api/content/page/:id/structure（结构与地址，12-B S7）', () => {
  it('换父级成功：本页 parentId / order 落盘，原同级组补位、目标组（根）让位顺延', async () => {
    // 先在展列页下建一个子页（地址带 portfolio 前缀段，I-07 合法），再把它移回根。
    const created = await api(server, 'POST', '/api/content/page', {
      body: {
        kind: 'custom',
        title: '移位用子页',
        address: 'portfolio/notes',
        parentId: PAGE_GALLERY,
      },
    });
    expect((created.json() as Envelope).ok).toBe(true);
    const moved = (created.json() as Envelope).value?.id ?? '';

    const before = await readPageTree();
    const targetOrder = before[PAGE_DETAIL]?.order as number;
    const response = await api(server, 'POST', `/api/content/page/${moved}/structure`, {
      body: { parentId: null, order: targetOrder },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, value: { id: moved } });

    expect(await readPageParent(moved)).toBeNull();
    const after = await readPageTree();
    expect(after[moved]?.order).toBe(targetOrder);
    // 根级里 order ≥ 目标值的页面顺延 +1（让位），其余（含原父组留下的兄弟）不动。
    // 根级清单动态取（前序用例已在根上建过页），不写死四个夹具 id。
    for (const [id, entry] of Object.entries(before)) {
      if (id === moved) {
        continue;
      }
      const isRootSibling = entry.parentId === null && entry.order >= targetOrder;
      expect(after[id]?.order).toBe(isRootSibling ? entry.order + 1 : entry.order);
    }
  });

  it('组内换位：把第 2 位页面移到第 1 位，轮转后相对序为 [本页, 原第1, 其余…]', async () => {
    const before = await readPageTree();
    const roots = Object.entries(before)
      .filter(([, entry]) => entry.parentId === null)
      .map(([id, entry]) => ({ id, order: entry.order }))
      .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    const second = roots[1]?.id as string;
    const firstOrder = roots[0]?.order as number;

    const response = await api(server, 'POST', `/api/content/page/${second}/structure`, {
      body: { order: firstOrder },
    });
    expect(response.status).toBe(200);
    expect((response.json() as Envelope).ok).toBe(true);

    const after = await readPageTree();
    expect(after[second]?.order).toBe(firstOrder);
    const sequence = Object.keys(after)
      .filter((id) => after[id]?.parentId === null)
      .sort((a, b) => (after[a]?.order ?? 0) - (after[b]?.order ?? 0) || (a < b ? -1 : 1));
    expect(sequence[0]).toBe(second);
    expect(sequence[1]).toBe(roots[0]?.id);
    // 其余根级的相对序不变（轮转不重排别人）。
    const restBefore = roots.slice(2).map((entry) => entry.id);
    expect(sequence.slice(2)).toEqual(restBefore);
  });

  it('parentId 指向不存在的页面 → precondition / invalid-parent，路径指向该页文件', async () => {
    const response = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/structure`, {
      body: { parentId: MISSING_PAGE },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-parent', path: `content/pages/${MISSING_PAGE}.md` },
    });
  });

  it('指向自己或自己的后代 → precondition / parent-cycle（两向都拦）', async () => {
    // 建一个子页（后续地址路由用例继续用它在展列页下验证向下 I-07）。
    const created = await api(server, 'POST', '/api/content/page', {
      body: {
        kind: 'custom',
        title: '子页甲',
        address: 'portfolio/child-a',
        parentId: PAGE_GALLERY,
      },
    });
    const childY = (created.json() as Envelope).value?.id ?? '';
    expect(childY).not.toBe('');

    const self = await api(server, 'POST', `/api/content/page/${childY}/structure`, {
      body: { parentId: childY },
    });
    expect(self.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'parent-cycle' },
    });

    const intoDescendant = await api(
      server,
      'POST',
      `/api/content/page/${PAGE_GALLERY}/structure`,
      { body: { parentId: childY } },
    );
    expect(intoDescendant.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'parent-cycle' },
    });
    expect(await readPageParent(PAGE_GALLERY)).toBeNull();
  });

  it('order 非整数或负数 → usage；空体与未知键也 → usage', async () => {
    for (const body of [{ order: -1 }, { order: 1.5 }]) {
      const response = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/structure`, {
        body,
      });
      expect(response.json()).toMatchObject({ ok: false, errorKind: 'usage' });
    }
    for (const body of [{}, { parent: PAGE_GALLERY }]) {
      const response = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/structure`, {
        body,
      });
      expect(response.json()).toMatchObject({ ok: false, errorKind: 'usage' });
    }
  });

  it('改父级导致子树地址前缀不合法（I-07）→ precondition / invalid-state + 顶层 children，且不落盘', async () => {
    // 展列页（portfolio）带着子页移到关于页（studio）下：本页地址不再以 studio/
    // 开头 → 拒；子页地址仍以本页地址开头，不进 children。
    const before = await readProjectFile();
    const response = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/structure`, {
      body: { parentId: PAGE_ABOUT },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toMatchObject({ reason: 'invalid-state' });
    expect(envelope.children).toEqual([PAGE_GALLERY]);
    // 盘面零写入：parentId 原样、地址表原样。
    expect(await readPageParent(PAGE_GALLERY)).toBeNull();
    expect(await readProjectFile()).toEqual(before);
  });
});

describe('POST /api/content/page/:id/address（结构与地址，12-B S7）', () => {
  it('成功：只改 project.addresses 的目标语言条目，页面文件字节不动；其余语言不受牵连', async () => {
    const pageFile = join(root, 'content', 'pages', `${PAGE_ABOUT}.md`);
    const bytesBefore = await readBytes(pageFile);
    const before = await readProjectFile();

    const zh = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/address`, {
      body: { locale: 'zh-CN', address: 'studio-page' },
    });
    expect(zh.status).toBe(200);
    expect(zh.json()).toMatchObject({ ok: true, value: { id: PAGE_ABOUT } });

    const after = await readProjectFile();
    expect(after.addresses['zh-CN']?.[PAGE_ABOUT]).toBe('studio-page');
    expect(after.addresses['en']?.[PAGE_ABOUT]).toBe(before.addresses['en']?.[PAGE_ABOUT]);
    expect(await readBytes(pageFile)).toEqual(bytesBefore);

    // 该语言原本没有地址（en 无关于页条目）：保存即首次发布该语言。
    const en = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/address`, {
      body: { locale: 'en', address: 'studio-en' },
    });
    expect(en.json()).toMatchObject({ ok: true });
    expect(((await readProjectFile()).addresses['en'] ?? {})[PAGE_ABOUT]).toBe('studio-en');
  });

  it('locale 不在 site.locales / 格式不合法 / 保留字 → usage（arg 指明参数）', async () => {
    const cases: { body: { locale: string; address: string }; arg: string }[] = [
      { body: { locale: 'fr', address: 'anything' }, arg: 'locale' },
      { body: { locale: 'zh-CN', address: 'Studio!' }, arg: 'address' },
      { body: { locale: 'zh-CN', address: 'works' }, arg: 'address' },
    ];
    for (const item of cases) {
      const response = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/address`, {
        body: item.body,
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'usage',
        usage: { arg: item.arg },
      });
    }
  });

  it('同语言地址被其他页面占用 → precondition / duplicate-address；与自身现值相同则放行', async () => {
    const occupied = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/address`, {
      body: { locale: 'zh-CN', address: 'portfolio' },
    });
    expect(occupied.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'duplicate-address' },
    });

    const current = await readProjectFile();
    const selfSame = await api(server, 'POST', `/api/content/page/${PAGE_ABOUT}/address`, {
      body: {
        locale: 'zh-CN',
        address: current.addresses['zh-CN']?.[PAGE_ABOUT] ?? 'studio-page',
      },
    });
    expect(selfSame.json()).toMatchObject({ ok: true });
  });

  it('向上 I-07：父页在该语言有地址而新地址不带前缀 → usage', async () => {
    const created = await api(server, 'POST', '/api/content/page', {
      body: {
        kind: 'custom',
        title: '子页乙',
        address: 'portfolio/child-z',
        parentId: PAGE_GALLERY,
      },
    });
    const childZ = (created.json() as Envelope).value?.id ?? '';
    expect(childZ).not.toBe('');

    const response = await api(server, 'POST', `/api/content/page/${childZ}/address`, {
      body: { locale: 'zh-CN', address: 'standalone' },
    });
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'usage',
      usage: { arg: 'address' },
    });
  });

  it('向下 I-07：改后子页前缀不合法 → precondition / invalid-state + 顶层 children（子页 id），地址表不动', async () => {
    const before = await readProjectFile();
    const response = await api(server, 'POST', `/api/content/page/${PAGE_GALLERY}/address`, {
      body: { locale: 'zh-CN', address: 'renamed' },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toMatchObject({ reason: 'invalid-state' });
    // 期望集合动态算：展列页（parentId 指向它）在该语言有地址、且不再以新地址
    // 开头的全部子页（含前序用例建的子页），不写死 id。
    const tree = await readPageTree();
    const zhTable = before.addresses['zh-CN'] ?? {};
    const expected = Object.keys(tree)
      .filter(
        (id) =>
          tree[id]?.parentId === PAGE_GALLERY &&
          zhTable[id] !== undefined &&
          !zhTable[id].startsWith('renamed/'),
      )
      .sort();
    expect([...(envelope.children ?? [])].sort()).toEqual(expected);
    expect(await readProjectFile()).toEqual(before);
  });
});
