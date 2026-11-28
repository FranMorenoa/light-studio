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
 *
 * W16 S7 P3 作品/合集保存防护切片：v1 项目下 `kind=collection` 进只读门（ADR-0078 /
 * D-227），因此 save 驱动的场景（改名/换父/跨条目校验/顺序交换）迁到隔离的真实 v2
 * 夹具实例（业务意图与断言原样保留）；v1 下 collection 的保存拒写面由
 * work-collection-write-guard.test.ts 固定。
 *
 * W16 S7 P3 作品/合集删除只读防护切片（同一政策）：v1 项目下 collection 删除
 * 一律拒写（contentWriteVersionGate），删除拦截的正向业务用例（has-children、
 * 叶子删除整表与顺序保持、not-found）迁到 work-collection-delete-algorithm.test.ts
 * 受控权限环境（替身只放行锁层，合法 v2 夹具经真实版本门与真实回收区算法）；
 * v1 下两路删除的拒写与零副作用见 work-collection-delete-guard.test.ts。
 *
 * W16 S7 P3 作品/合集创建只读防护切片（同一政策）：v1 项目下两路创建一律拒写
 * （contentWriteVersionGate，首个业务步骤先于 v1-only loader），创建正向用例
 * （连续创建 order 递增）迁到 work-collection-create-algorithm.test.ts 双层受控
 * 权限环境（替身锁 + v1-only loader 版本适配边界）；v1 下两路创建的拒写与零
 * 副作用见 work-collection-create-guard.test.ts。本文件的 v1 实例随创建用例
 * 一并移除（该实例只服务创建用例）。
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';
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

/** save 驱动场景用的隔离真实 v2 实例（实体沿用 typical，只有项目文档换成 v2）。 */
let v2Server: StudioServer;
let v2Root: string;

/** v2 项目文档。`styleFamily` 用不存在的 `legacy` 引用（两片守卫测试同一先例）。 */
function v2Project(): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name: 'collection-tree-routes-v2',
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) },
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': { ['01JD8Q2W3X4Y5Z6A7B8C9DP001']: 'index' } },
  };
}

beforeAll(async () => {
  const v2 = await startServerOnTypical('collection-tree-routes-v2');
  v2Server = v2.server;
  v2Root = v2.root;
  await writeProjectV2(v2Root, v2Project());
  const v2Opened = await api(v2Server, 'POST', '/api/open', { body: { root: v2Root } });
  expect((v2Opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (v2Server !== undefined && v2Root !== undefined) {
    await stopServer(v2Server, v2Root);
  }
});

async function readCollections(): Promise<CollectionRecord[]> {
  return JSON.parse(
    await readFile(join(v2Root, 'content', 'collections.json'), 'utf8'),
  ) as CollectionRecord[];
}

async function save(id: string, patch: Record<string, unknown>): Promise<Envelope> {
  const response = await api(v2Server, 'POST', '/api/save', {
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
  it('把子合集提为根级后相邻交换：只动这两条的 order，名称与 workIds 原样', async () => {
    // v2 实例不复刻「先建两条再交换」：创建路由走 v1 容错读取，v2 项目下真实
    // 链路不可用（锁层默认用途拒绝；v1 下创建现由创建防护切片收口为版本门拒写，
    // Q03 不变）。夹具本就有一条根合集与一条子合集——先把子合集换父到根级，
    // 再对这对根级兄弟做相邻交换，业务意图（两条 save 补丁换 order）不变。
    const promoted = await save(COLLECTION_LEAF, { parentId: null });
    expect(promoted.ok).toBe(true);
    const numbered = await save(COLLECTION_LEAF, { order: 1 });
    expect(numbered.ok).toBe(true);

    let collections = await readCollections();
    expect(collections.find((entry) => entry.id === COLLECTION_ROOT)?.order).toBe(0);
    expect(collections.find((entry) => entry.id === COLLECTION_LEAF)?.order).toBe(1);

    // 河岸子集上移 = 与相邻的山野合集交换 order：两条补丁，各一个请求。
    const up = await save(COLLECTION_LEAF, { order: 0 });
    const down = await save(COLLECTION_ROOT, { order: 1 });
    expect(up.ok).toBe(true);
    expect(down.ok).toBe(true);

    collections = await readCollections();
    const swappedRoot = collections.find((entry) => entry.id === COLLECTION_ROOT);
    const swappedLeaf = collections.find((entry) => entry.id === COLLECTION_LEAF);
    expect(swappedRoot?.order).toBe(1);
    expect(swappedLeaf?.order).toBe(0);
    // 交换只动 order：名称、换父结果与 workIds 都原样。
    expect(swappedRoot?.name).toBe('山野合集（改）');
    expect(swappedRoot?.parentId).toBeNull();
    expect(swappedRoot?.workIds).toEqual([
      '01JD8Q2W3X4Y5Z6A7B8C9DW001',
      '01JD8Q2W3X4Y5Z6A7B8C9DW002',
      '01JD8Q2W3X4Y5Z6A7B8C9DW005',
    ]);
    expect(swappedLeaf?.name).toBe('河岸子集');
    expect(swappedLeaf?.workIds).toEqual([
      '01JD8Q2W3X4Y5Z6A7B8C9DW003',
      '01JD8Q2W3X4Y5Z6A7B8C9DW004',
    ]);
  });
});

// collection 创建正向用例（连续创建 order 递增）已迁
// work-collection-create-algorithm.test.ts 双层受控权限环境；v1 下两路创建的
// 拒写与零副作用由 work-collection-create-guard.test.ts 固定（W16 S7 P3 创建
// 防护切片，ADR-0078 / D-227）。
// collection 删除路由的拦截用例（has-children / 叶子删除整表与顺序保持 /
// not-found）已迁 work-collection-delete-algorithm.test.ts 受控权限环境；
// v1 下两路删除的拒写与零副作用由 work-collection-delete-guard.test.ts 固定
// （W16 S7 P3 删除防护切片，ADR-0078 / D-227）。
