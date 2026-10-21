/**
 * Wave 4 S4 合集树的服务端读写面（studio-http.md §3）：
 *
 * - 建与删的成功路径、confirm 门在 `collection-write.test.ts`（S1）已覆盖；
 *   本文件补齐树的另外几类：改名、换父、同级顺序交换（都是 `POST /api/save`
 *   的 `kind: 'collection'` 补丁，顶层字段替换）、拒绝有子合集的删除
 *   （precondition has-children + 信封顶层 `children`）；
 * - 换父的跨条目校验（ADR-0026 §3-3 拍板，2026-10-19）：parentId 指向不存在的
 *   合集给 precondition `invalid-parent`，指向自己或自己的后代给
 *   precondition `parent-cycle`——与界面侧拦截（collections-model）互为兜底。
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const COLLECTION_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const COLLECTION_LEAF = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
/** 合法 ULID 形状、夹具里没有的 id。 */
const MISSING_COLLECTION = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';

interface Envelope {
  readonly ok: boolean;
  readonly value?: { readonly id?: string; readonly revision?: number };
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly issues?: readonly unknown[];
  readonly children?: readonly string[];
}

interface CollectionRecord {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly order: number;
  readonly workIds: readonly string[];
}

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('collection-tree-routes');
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

async function readCollections(): Promise<CollectionRecord[]> {
  return JSON.parse(
    await readFile(join(root, 'content', 'collections.json'), 'utf8'),
  ) as CollectionRecord[];
}

async function save(id: string, patch: Record<string, unknown>): Promise<Envelope> {
  const response = await api(server, 'POST', '/api/save', {
    body: { kind: 'collection', id, patch },
  });
  return response.json() as Envelope;
}

describe('POST /api/save（kind: collection）的改名', () => {
  it('改名：name 顶层替换，其余字段（parentId / order / workIds）原样', async () => {
    const envelope = await save(COLLECTION_ROOT, { name: '山野合集（改）' });
    expect(envelope.ok).toBe(true);
    const collections = await readCollections();
    const renamed = collections.find((collection) => collection.id === COLLECTION_ROOT);
    expect(renamed).toEqual({
      id: COLLECTION_ROOT,
      parentId: null,
      name: '山野合集（改）',
      order: 0,
      withdrawn: false,
      workIds: [
        '01JD8Q2W3X4Y5Z6A7B8C9DW001',
        '01JD8Q2W3X4Y5Z6A7B8C9DW002',
        '01JD8Q2W3X4Y5Z6A7B8C9DW005',
      ],
    });
  });

  it('name 不是字符串 → 200 { errorKind: schema }，索引不动', async () => {
    const before = await readCollections();
    const envelope = await save(COLLECTION_ROOT, { name: 42 });
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect(await readCollections()).toEqual(before);
  });
});

describe('POST /api/save（kind: collection）的换父', () => {
  it('换父到根级：parentId 顶层替换为 null，name / order / workIds 原样', async () => {
    const envelope = await save(COLLECTION_LEAF, { parentId: null });
    expect(envelope.ok).toBe(true);
    const child = (await readCollections()).find((collection) => collection.id === COLLECTION_LEAF);
    expect(child).toMatchObject({ parentId: null, name: '河岸子集', order: 0 });
  });

  it('换回父合集下：parentId 指回 ULID，一次补丁一次落盘', async () => {
    const envelope = await save(COLLECTION_LEAF, { parentId: COLLECTION_ROOT });
    expect(envelope.ok).toBe(true);
    const child = (await readCollections()).find((collection) => collection.id === COLLECTION_LEAF);
    expect(child?.parentId).toBe(COLLECTION_ROOT);
  });

  it('parentId 不是 ULID 形状 → 200 { errorKind: schema, issues[] }', async () => {
    const envelope = await save(COLLECTION_LEAF, { parentId: 'not-an-id' });
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect((envelope.issues ?? []).length).toBeGreaterThan(0);
  });
});

describe('POST /api/save（kind: collection）的换父跨条目校验（ADR-0026 拍板）', () => {
  it('parentId 指向不存在的合集 → 200 { precondition: invalid-parent }，索引不动', async () => {
    const before = await readCollections();
    const envelope = await save(COLLECTION_LEAF, { parentId: MISSING_COLLECTION });
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({
      reason: 'invalid-parent',
      path: 'content/collections.json',
    });
    expect(await readCollections()).toEqual(before);
  });

  it('parentId 指向自己 → 200 { precondition: parent-cycle }，索引不动', async () => {
    const before = await readCollections();
    const envelope = await save(COLLECTION_LEAF, { parentId: COLLECTION_LEAF });
    expect(envelope.ok).toBe(false);
    expect(envelope.precondition).toEqual({
      reason: 'parent-cycle',
      path: 'content/collections.json',
    });
    expect(await readCollections()).toEqual(before);
  });

  it('parentId 指向自己的后代 → 200 { precondition: parent-cycle }，索引不动', async () => {
    // 根合集（山野合集）的子树含河岸子集：把根挂到自己后代下会成环，服务端拒。
    const before = await readCollections();
    const envelope = await save(COLLECTION_ROOT, { parentId: COLLECTION_LEAF });
    expect(envelope.ok).toBe(false);
    expect(envelope.precondition).toEqual({
      reason: 'parent-cycle',
      path: 'content/collections.json',
    });
    expect(await readCollections()).toEqual(before);
  });

  it('parentId 给 null（移到根级）不做存在性校验，照常通过', async () => {
    const envelope = await save(COLLECTION_LEAF, { parentId: null });
    expect(envelope.ok).toBe(true);
    const child = (await readCollections()).find((collection) => collection.id === COLLECTION_LEAF);
    expect(child?.parentId).toBeNull();
    // 还原：换回父合集，后续用例的树形保持夹具原状。
    const restore = await save(COLLECTION_LEAF, { parentId: COLLECTION_ROOT });
    expect(restore.ok).toBe(true);
  });
});

describe('POST /api/save（kind: collection）的同级顺序交换', () => {
  it('建两个根级合集后相邻交换：只动这两条的 order，其它合集原样', async () => {
    // 根级此时：山野合集（改名后）order 0。新建两条取同级最大 +1 → 1、2。
    const first = await api(server, 'POST', '/api/content/collection', {
      body: { name: '街拍' },
    });
    const second = await api(server, 'POST', '/api/content/collection', {
      body: { name: '夜色' },
    });
    const idA = (first.json() as Envelope).value?.id ?? '';
    const idB = (second.json() as Envelope).value?.id ?? '';
    expect(idA).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(idB).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

    let collections = await readCollections();
    expect(collections.find((entry) => entry.id === idA)?.order).toBe(1);
    expect(collections.find((entry) => entry.id === idB)?.order).toBe(2);

    // 「夜色」上移 = 与相邻的「街拍」交换 order：两条补丁，各一个请求。
    const orderOf = (id: string): number =>
      collections.find((entry) => entry.id === id)?.order ?? -1;
    const up = await save(idB, { order: orderOf(idA) });
    const down = await save(idA, { order: orderOf(idB) });
    expect(up.ok).toBe(true);
    expect(down.ok).toBe(true);

    collections = await readCollections();
    expect(collections.find((entry) => entry.id === idA)?.order).toBe(2);
    expect(collections.find((entry) => entry.id === idB)?.order).toBe(1);
    expect(collections.find((entry) => entry.id === COLLECTION_ROOT)?.order).toBe(0);
  });
});

describe('POST /api/content/collection/:id/delete 的拦截', () => {
  it('有子合集 → 200 { precondition: has-children, children 列出下级 id }，本条不动', async () => {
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
    expect(envelope.precondition).toEqual({
      reason: 'has-children',
      path: 'content/collections.json',
    });
    expect(envelope.children).toContain(COLLECTION_LEAF);
    expect((await readCollections()).map((collection) => collection.id)).toContain(COLLECTION_ROOT);
  });

  it('删叶子合集成功：整表原子写回，别的合集与顺序保持', async () => {
    const before = await readCollections();
    const nightId = before.find((entry) => entry.name === '夜色')?.id ?? '';
    expect(nightId).not.toBe('');
    const response = await api(server, 'POST', `/api/content/collection/${nightId}/delete`, {
      body: { confirm: true },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, value: { id: nightId } });
    const after = await readCollections();
    expect(after.map((collection) => collection.id)).not.toContain(nightId);
    expect(after).toHaveLength(before.length - 1);
    // 顺序交换的成果保留：被删合集之外的 order 不受整表重写影响。
    expect(after.find((entry) => entry.name === '街拍')?.order).toBe(2);
    expect(after.find((entry) => entry.id === COLLECTION_LEAF)?.parentId).toBe(COLLECTION_ROOT);
  });

  it('合集不存在 → 200 { precondition: not-found }', async () => {
    const response = await api(
      server,
      'POST',
      `/api/content/collection/${MISSING_COLLECTION}/delete`,
      { body: { confirm: true } },
    );
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: 'content/collections.json' },
    });
  });
});
