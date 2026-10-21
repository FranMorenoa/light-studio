/**
 * Wave 4 S1 合集写入面（studio-http.md §3）：
 * - `POST /api/content/collection`：服务端生成 ULID，order 取同级最大值 +1（空同级
 *   为 0），workIds: []；parentId 不存在给 precondition；
 * - `POST /api/content/collection/:id/delete`：移入回收区 `.trash/`（ADR-0041 §2.3）；
 *   有子合集给 precondition 并回 children，被页面 follow 引用给 precondition 并回
 *   paths（ADR-0037 §2.3 ⑥）；confirm 门与 not-found。
 */

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FIXED_NOW, api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const COLLECTION_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const COLLECTION_LEAF = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
const MISSING_COLLECTION = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';

let server: StudioServer;
let root: string;

interface Envelope {
  readonly ok: boolean;
  readonly value?: {
    readonly id?: string;
    /** 删除成功载荷（ADR-0041 §2.3）：回收区落点与一并解除的引用。 */
    readonly trashPath?: string;
    readonly detached?: readonly string[];
  };
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg?: string };
  readonly paths?: readonly string[];
  readonly children?: readonly string[];
}

interface CollectionRecord {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly order: number;
  readonly workIds: readonly string[];
}

async function readCollections(): Promise<CollectionRecord[]> {
  return JSON.parse(
    await readFile(join(root, 'content', 'collections.json'), 'utf8'),
  ) as CollectionRecord[];
}

async function worksDirFileNames(): Promise<string[]> {
  return readdir(join(root, 'content', 'works'));
}

beforeAll(async () => {
  const started = await startServerOnTypical('collection-write-routes');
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

describe('POST /api/content/collection', () => {
  it('根级合集：order 取同级（根）最大值 +1，workIds 为空', async () => {
    const response = await api(server, 'POST', '/api/content/collection', {
      body: { name: '夜色' },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const id = envelope.value?.id;
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

    const collections = await readCollections();
    const created = collections.find((collection) => collection.id === id);
    expect(created).toEqual({
      id,
      parentId: null,
      name: '夜色',
      order: 1, // 夹具根级只有 order 0 的山野合集
      withdrawn: false,
      workIds: [],
    });
  });

  it('子合集：挂在父下，order 取同级最大值 +1', async () => {
    const response = await api(server, 'POST', '/api/content/collection', {
      body: { name: '山脊细分', parentId: COLLECTION_ROOT },
    });
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const id = envelope.value?.id ?? '';

    const collections = await readCollections();
    const created = collections.find((collection) => collection.id === id);
    expect(created).toEqual({
      id,
      parentId: COLLECTION_ROOT,
      name: '山脊细分',
      order: 1, // 同级只有 order 0 的河岸子集
      withdrawn: false,
      workIds: [],
    });
  });

  it('parentId 不存在 → 200 { precondition: not-found }，索引不动', async () => {
    const before = await readCollections();
    const response = await api(server, 'POST', '/api/content/collection', {
      body: { name: '孤儿', parentId: MISSING_COLLECTION },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({
      reason: 'not-found',
      path: 'content/collections.json',
    });
    expect(await readCollections()).toEqual(before);
  });

  it('name 不是字符串 → 200 { usage: name }', async () => {
    const response = await api(server, 'POST', '/api/content/collection', { body: { name: 42 } });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('name');
  });
});

describe('POST /api/content/collection/:id/delete', () => {
  it('有子合集 → 200 { precondition: has-children, children }，本条不动', async () => {
    const response = await api(
      server,
      'POST',
      `/api/content/collection/${COLLECTION_ROOT}/delete`,
      { body: { confirm: true } },
    );
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition?.reason).toBe('has-children');
    // 夹具的河岸子集 + 本文件前一个用例建的「山脊细分」，都是山野合集的孩子
    expect(envelope.children).toHaveLength(2);
    expect(envelope.children).toContain(COLLECTION_LEAF);
    // 本条原样
    expect((await readCollections()).map((collection) => collection.id)).toContain(COLLECTION_ROOT);
  });

  it('被页面 follow 引用（夹具河岸子集被展列页 P002 跟随）→ 200 { precondition: referenced, paths }，条目不动', async () => {
    const response = await api(
      server,
      'POST',
      `/api/content/collection/${COLLECTION_LEAF}/delete`,
      { body: { confirm: true } },
    );
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition?.reason).toBe('referenced');
    expect(envelope.paths).toEqual(['content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP002.md']);
    // 本条原样（接回收区写路径后的新拦截：follow 引用未解除前不许删，ADR-0037 §2.3 ⑥）
    expect((await readCollections()).map((collection) => collection.id)).toContain(COLLECTION_LEAF);
  });

  it('删无下级且未被引用的合集：移入回收区，索引移除，快照与 manifest 记账，作品文件原样', async () => {
    const worksBefore = await worksDirFileNames();
    // 现建一个没有子级、没有被 follow 的合集当删除对象
    const created = await api(server, 'POST', '/api/content/collection', {
      body: { name: '独删合集' },
    });
    const id = (created.json() as Envelope).value?.id ?? '';
    expect((await readCollections()).map((collection) => collection.id)).toContain(id);

    const response = await api(server, 'POST', `/api/content/collection/${id}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value).toEqual({
      id,
      trashPath: `.trash/content/collections/${id}.json`,
      detached: [],
    });

    // 索引里这条没了，其余原样
    const after = (await readCollections()).map((collection) => collection.id);
    expect(after).not.toContain(id);
    expect(after).toContain(COLLECTION_LEAF);
    // 单实体快照落 `.trash/content/collections/`（ADR-0038 §2.1），原条目字段原样
    const snapshot = JSON.parse(
      await readFile(join(root, '.trash', 'content', 'collections', `${id}.json`), 'utf8'),
    ) as CollectionRecord;
    expect(snapshot).toMatchObject({ id, name: '独删合集', workIds: [] });
    // manifest 记账（ADR-0038 §2.1 全字段集 + references）：commit 留空串待提交回填
    const manifest = JSON.parse(
      await readFile(join(root, '.trash', 'manifest.json'), 'utf8'),
    ) as Array<{ kind: string; id: string }>;
    expect(manifest.find((entry) => entry.kind === 'collection' && entry.id === id)).toEqual({
      kind: 'collection',
      id,
      commit: '',
      originalPath: 'content/collections.json',
      trashPath: `.trash/content/collections/${id}.json`,
      command: 'content collection delete',
      deletedAt: FIXED_NOW.toISOString(),
      title: '独删合集',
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
    // 作品与素材引用一律不动
    expect(await worksDirFileNames()).toEqual(worksBefore);
  });

  it('合集不存在 → 200 { precondition: not-found, path 指向索引 }', async () => {
    const response = await api(
      server,
      'POST',
      `/api/content/collection/${MISSING_COLLECTION}/delete`,
      { body: { confirm: true } },
    );
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.precondition).toEqual({
      reason: 'not-found',
      path: 'content/collections.json',
    });
  });

  it('confirm 不是 true → 200 { usage: confirm }，索引不动', async () => {
    const before = await readCollections();
    const response = await api(
      server,
      'POST',
      `/api/content/collection/${COLLECTION_ROOT}/delete`,
      { body: { confirm: 'yes' } },
    );
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('confirm');
    expect(await readCollections()).toEqual(before);
  });

  it('删除后写回的索引是 canonicalJson：键升序、无换行的单行 JSON', async () => {
    const text = await readFile(join(root, 'content', 'collections.json'), 'utf8');
    // canonicalJson（project-io）：对象键升序、数组保序、零空白
    expect(text.split('\n')).toHaveLength(1);
    const collections = JSON.parse(text) as CollectionRecord[];
    expect(Array.isArray(collections)).toBe(true);
    expect(collections.length).toBeGreaterThan(0);
    for (const collection of collections) {
      const keys = Object.keys(collection);
      // 键升序（canonicalJson）
      expect(keys).toEqual([...keys].sort());
      // 恰为六字段全集：ADR-0041 §2.2（D-179）给 Collection 契约加了 withdrawn，
      // 写回索引一律 schema 形状（2026-10-21 拍板收紧，撤第三轮的 arrayContaining 放宽）。
      expect(keys).toEqual(['id', 'name', 'order', 'parentId', 'withdrawn', 'workIds']);
    }
  });
});
