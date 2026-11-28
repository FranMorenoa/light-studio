/**
 * Wave 4 S1 合集写入面（studio-http.md §3）：
 * - `POST /api/content/collection`：服务端生成 ULID，order 取同级最大值 +1（空同级
 *   为 0），workIds: []；parentId 不存在给 precondition；
 * - `POST /api/content/collection/:id/delete`：移入回收区 `.trash/`（ADR-0041 §2.3）；
 *   有子合集给 precondition 并回 children，被页面 follow 引用给 precondition 并回
 *   paths（ADR-0037 §2.3 ⑥）；confirm 门与 not-found。
 *
 * W16 S7 P3 作品/合集删除只读防护（ADR-0078 / D-227，data-model.md §11.3-5）之后：
 * v1 项目下两路删除一律拒写（contentWriteVersionGate），删除的正向业务用例
 * （has-children / referenced / 快照与 manifest 记账 / not-found / canonicalJson
 * 写回形状）迁到 work-collection-delete-algorithm.test.ts 受控权限环境（替身只
 * 放行锁层，合法 v2 夹具经真实版本门与真实回收区算法）；v1 下两路删除的拒写
 * 与零副作用见 work-collection-delete-guard.test.ts。
 *
 * W16 S7 P3 作品/合集创建只读防护（同一政策）之后：v1 项目下两路创建一律拒写
 * （contentWriteVersionGate，首个业务步骤先于 v1-only loader），创建的正向业务
 * 用例（根级/子合集 order、parentId、withdrawn 默认、canonicalJson 写回形状）
 * 迁到 work-collection-create-algorithm.test.ts 双层受控权限环境（替身锁 +
 * v1-only loader 版本适配边界，门/校验/schema/落盘真实）；v1 下两路创建的拒写
 * 与零副作用见 work-collection-create-guard.test.ts。本文件 v1 实例保留路由层
 * name usage 与删除 confirm 门——路由层校验在版本门之前，行为不变。
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const COLLECTION_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';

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
  // 正向创建业务（根级/子合集 order、parentId、withdrawn 默认、canonicalJson
  // 写回形状、父合集不存在拦截）已迁 work-collection-create-algorithm.test.ts
  // 双层受控权限环境（替身锁 + v1-only loader 版本适配边界；W16 S7 P3 创建防护
  // 切片）。v1 下两路创建的拒写与零副作用见 work-collection-create-guard.test.ts。
  // 本实例保留路由层 name usage——它在版本门之前，v1 下行为不变。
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
  // 正向回收区业务（has-children / referenced / 快照与 manifest 记账 / not-found /
  // canonicalJson 写回形状）已迁 work-collection-delete-algorithm.test.ts 受控
  // 权限环境；v1 下两路删除的拒写与零副作用见 work-collection-delete-guard.test.ts。
  // 本实例保留路由层 confirm 门——它在版本门之前，v1 下行为不变
  //（W16 S7 P3 删除防护切片）。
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
});
