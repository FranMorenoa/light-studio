/**
 * Wave 4 S1 作品写入面（studio-http.md §3）：
 * - `POST /api/content/work`：建单图作品 / 组照，服务端生成 ULID 与 createdAt，
 *   title 取素材文件名（导入落进 Asset.title 的那份）或「未命名组照」，写
 *   `content/works/<id>.md` 走 `.lock`，不自动提交 Git；引用不存在的 asset 与
 *   cover ∉ members 都给 precondition；
 * - `POST /api/content/work/:id/delete`：移入回收区 `.trash/`（ADR-0041 §2.3），
 *   原位置消失、manifest 记账、返回 trashPath 与 detached 牵连清单；仍被页面引用
 *   给 precondition 并回 paths；confirm 门与 not-found；人工取回后照常可读；
 * - `GET /api/content/page/:id`：形状同 work 读，找不到给 precondition / not-found。
 */

import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FIXED_NOW, api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const ASSET_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DA009';
const ASSET_RIDGE_02 = '01JD8Q2W3X4Y5Z6A7B8C9DA002';
const ASSET_RIDGE_03 = '01JD8Q2W3X4Y5Z6A7B8C9DA003';
const WORK_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const PAGE_GALLERY = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const MISSING_ASSET = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
const MISSING_WORK = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';

let server: StudioServer;
let root: string;
/** 上一个用例删进回收区的作品 id（「人工取回」用例从这里接手）。 */
let lastTrashedWorkId = '';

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
}

async function readTrashManifest(rootDir: string): Promise<TrashManifestEntryLike[]> {
  return JSON.parse(
    await readFile(join(rootDir, '.trash', 'manifest.json'), 'utf8'),
  ) as TrashManifestEntryLike[];
}

async function worksDirFileNames(): Promise<string[]> {
  return readdir(join(root, 'content', 'works'));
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
