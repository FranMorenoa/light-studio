/**
 * Wave 4 S1 合集写入面（studio-http.md §3）：
 * - `POST /api/content/collection`：服务端生成 ULID，order 取同级最大值 +1（空同级
 *   为 0），workIds: []；parentId 不存在给 precondition；
 * - `POST /api/content/collection/:id/delete`：有子合集给 precondition 并回 children；
 *   只删该条，workIds 里的作品不动；confirm 门与 not-found。
 */

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const COLLECTION_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const COLLECTION_LEAF = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
const MISSING_COLLECTION = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';

let server: StudioServer;
let root: string;

interface Envelope {
  readonly ok: boolean;
  readonly value?: { readonly id?: string };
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

  it('删叶子合集：只删该条，workIds 里的作品文件原样', async () => {
    const worksBefore = await worksDirFileNames();
    expect(worksBefore).toHaveLength(5); // 夹具自带的作品，本文件没建过作品

    const response = await api(
      server,
      'POST',
      `/api/content/collection/${COLLECTION_LEAF}/delete`,
      { body: { confirm: true } },
    );
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, value: { id: COLLECTION_LEAF } });

    const collections = await readCollections();
    expect(collections.map((collection) => collection.id)).not.toContain(COLLECTION_LEAF);
    expect(collections.map((collection) => collection.id)).toContain(COLLECTION_ROOT);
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
      // 键升序（canonicalJson）：withdrawn 在 workIds 前（ADR-0041 / D-179 增字段）。
      expect(Object.keys(collection)).toEqual([
        'id',
        'name',
        'order',
        'parentId',
        'withdrawn',
        'workIds',
      ]);
    }
  });
});
