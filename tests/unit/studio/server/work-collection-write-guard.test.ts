/**
 * W16 S7 P3 · 作品与合集保存版本防护（矩阵 G01 的 `POST /api/save` `kind=work` /
 * `kind=collection` 子集，ADR-0078 / D-227，data-model.md §11.3-5）。
 *
 * 只覆盖这两个写面：v1 项目的合法字段补丁、work 正文补丁、合集结构补丁（改名/换父/
 * 排序/workIds）与空补丁一律 `precondition / invalid-state` 拒写且零副作用（path 用
 * 实际受保护实体路径）；真实 v2 的作品标题/正文与合集树操作保持可用，原校验不丢。
 * kind=project（project-write-guard.test.ts）与 kind=page（page-save-readonly-guard.test.ts）
 * 的守卫不在本文件范围，这里只做负向对照。
 *
 * 版本判断在服务端写锁内读当前 `project.json`（外部升版后同一补丁由拒转成功即证）；
 * 锁内时序不以用例声称，位置由 save() → withWriteLock → applyPatch 的调用链支持。
 *
 * 所有断言走真实本地 HTTP + `tests/.tmp` 下的隔离项目；不 mock 版本门，也不碰真实
 * registry。成功通知（recordSaved → onFilesWritten）无直接事件观测，以代码路径为据。
 */

import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { api, readBytes, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const WORK_MAIN = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const WORK_SIBLING = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const WORK_MISSING = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
const COLLECTION_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const COLLECTION_LEAF = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
const COLLECTION_MISSING = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
/** 展列页（v1 下合法 page 保存的探针；其 modules 引用作品，作字节对照的「相关页面」）。 */
const PAGE_GALLERY = '01JD8Q2W3X4Y5Z6A7B8C9DP002';

interface Envelope {
  readonly ok: boolean;
  readonly value?: { readonly savedAt?: string; readonly revision?: number };
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg?: string };
  readonly issues?: readonly unknown[];
  readonly lock?: Record<string, unknown> | null;
  readonly params?: Record<string, unknown>;
}

function workPath(root: string, id: string): string {
  return join(root, 'content', 'works', `${id}.md`);
}

function collectionsPath(root: string): string {
  return join(root, 'content', 'collections.json');
}

function pagePath(root: string, id: string): string {
  return join(root, 'content', 'pages', `${id}.md`);
}

/** 受保护面全量字节：项目文档 + 目标/兄弟作品 + 合集整表 + 相关页面。 */
async function protectedBytes(root: string): Promise<Buffer[]> {
  return Promise.all([
    readBytes(join(root, 'project.json')),
    readBytes(workPath(root, WORK_MAIN)),
    readBytes(workPath(root, WORK_SIBLING)),
    readBytes(collectionsPath(root)),
    readBytes(pagePath(root, PAGE_GALLERY)),
  ]);
}

/** v2 项目文档。`styleFamily` 用不存在的 `legacy` 引用即可（前两片守卫同一先例）。 */
function v2Project(): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name: 'work-collection-write-guard',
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

describe('v1 项目：work 与 collection 补丁全部拒写且零副作用（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('work-collection-guard-v1');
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

  it('work：标题/正文/空/不存在/schema 非法补丁 → invalid-state 指向实体路径，五个文件字节不变', async () => {
    const patches: readonly Record<string, unknown>[] = [
      { title: '不该写进去的标题' },
      { body: '不该写进去的正文' },
      { title: '合并进来的标题', body: '合并进来的正文' },
      {},
      // schema 非法（旧实现会回 schema 失败）：版本门在 schema 之前，一律 invalid-state。
      { title: 42 },
    ];
    for (const patch of patches) {
      const before = await protectedBytes(root);
      const response = await api(server, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_MAIN, patch },
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: `content/works/${WORK_MAIN}.md` },
      });
      expect(await protectedBytes(root)).toEqual(before);
    }

    // 不存在的 id：旧实现回「实体不存在」的 invalid-state；版本门同形状同路径（路径是
    // 实际受保护实体路径——这颗 id 对应的文件并不存在）。
    const before = await protectedBytes(root);
    const missing = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_MISSING, patch: { title: '无处可写' } },
    });
    expect(missing.status).toBe(200);
    expect(missing.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/works/${WORK_MISSING}.md` },
    });
    expect(await protectedBytes(root)).toEqual(before);

    // 盘面确实还是 v1：拒写不隐式升版。
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(1);
  });

  it('collection：改名/换父/排序/workIds/空/schema 非法补丁 → invalid-state 指向整表，字节不变', async () => {
    const patches: readonly Record<string, unknown>[] = [
      { name: '不该写进去的名字' },
      { parentId: null },
      { parentId: COLLECTION_ROOT },
      { order: 3 },
      { workIds: [WORK_MAIN] },
      {},
      { name: 42 },
    ];
    for (const patch of patches) {
      const before = await protectedBytes(root);
      const response = await api(server, 'POST', '/api/save', {
        body: { kind: 'collection', id: COLLECTION_LEAF, patch },
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/collections.json' },
      });
      expect(await protectedBytes(root)).toEqual(before);
    }

    // 根合集与不存在的 id 同表同形状。
    for (const id of [COLLECTION_ROOT, COLLECTION_MISSING]) {
      const before = await protectedBytes(root);
      const response = await api(server, 'POST', '/api/save', {
        body: { kind: 'collection', id, patch: { name: 'x' } },
      });
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/collections.json' },
      });
      expect(await protectedBytes(root)).toEqual(before);
    }
  });

  it('负向对照：kind=project 仍拒写；随后同一实例显式升 v2 后 page 保存从 revision 1 开始', async () => {
    // 项目文档门（前一片已验收）不受本片影响。
    const projectRejected = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch: { settings: { params: { enabled: false } } } },
    });
    expect(projectRejected.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });

    // W16 S7 P3 页面只读防护切片（page-save-readonly-guard）起 v1 下 kind=page 也进
    // 只读门（ADR-0078 / D-227）。「合法保存探针」改为同一实例显式升 v2 后保存
    // （外部升版先例同下方 upgrade 用例）：PAGE_GALLERY 文件保持 v1 形状（modules
    // 保留）——v2 项目下 legacy 页形状分派是既有行为；本用例的证据边界是保存路径，
    // 不含混合版本读取政策。前面全部拒绝都没有碰 revision，这里从 1 开始。
    const before = await readBytes(pagePath(root, PAGE_GALLERY));
    await writeProjectV2(root, v2Project());
    const legal = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_GALLERY, patch: { title: '合法 v2 项目页面（探针）' } },
    });
    expect(legal.status).toBe(200);
    expect(legal.json()).toMatchObject({ ok: true, value: { revision: 1 } });
    const after = await readBytes(pagePath(root, PAGE_GALLERY));
    expect(after).not.toEqual(before);
    expect(after.toString('utf8')).toContain('title: 合法 v2 项目页面（探针）');
    expect(after.toString('utf8')).toContain('modules:');
  });
});

describe('门的输入：外部升版 / 读失败 / 未来版本 / 锁冲突', () => {
  it('同一补丁外部显式升 v2 后由拒转成功（work 与 collection，不重开项目）', async () => {
    const started = await startServerOnTypical('work-collection-guard-upgrade');
    const { server: upgradeServer, root: upgradeRoot } = started;
    try {
      expect(
        (await api(upgradeServer, 'POST', '/api/open', { body: { root: upgradeRoot } })).json(),
      ).toMatchObject({ ok: true });

      const workPatch = { title: '升级后再存' };
      const collectionPatch = { name: '升级后的合集名' };
      const workRejected = await api(upgradeServer, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_MAIN, patch: workPatch },
      });
      expect(workRejected.json()).toMatchObject({ ok: false, errorKind: 'precondition' });
      const collectionRejected = await api(upgradeServer, 'POST', '/api/save', {
        body: { kind: 'collection', id: COLLECTION_ROOT, patch: collectionPatch },
      });
      expect(collectionRejected.json()).toMatchObject({ ok: false, errorKind: 'precondition' });

      // 外部显式升级（真实 writeProjectV2；作品与合集实体不动——它们没有版本字段）。
      await writeProjectV2(upgradeRoot, v2Project());

      // 同一实例、同一补丁，不再 open：门读的是锁内当前盘面，不是打开时的缓存。
      const workRetry = await api(upgradeServer, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_MAIN, patch: workPatch },
      });
      expect(workRetry.status).toBe(200);
      expect(workRetry.json()).toMatchObject({ ok: true, value: { revision: 1 } });
      const savedWork = await readFile(workPath(upgradeRoot, WORK_MAIN), 'utf8');
      expect(savedWork).toContain('title: 升级后再存');

      const collectionRetry = await api(upgradeServer, 'POST', '/api/save', {
        body: { kind: 'collection', id: COLLECTION_ROOT, patch: collectionPatch },
      });
      expect(collectionRetry.json()).toMatchObject({ ok: true, value: { revision: 2 } });
      const list = JSON.parse(await readFile(collectionsPath(upgradeRoot), 'utf8')) as Array<{
        id: string;
        name: string;
      }>;
      expect(list.find((entry) => entry.id === COLLECTION_ROOT)?.name).toBe('升级后的合集名');
    } finally {
      await stopServer(started.server, started.root);
    }
  });

  it('坏 project.json → 既有 internal 信封且零写入；恢复后回到版本门拒写', async () => {
    const started = await startServerOnTypical('work-collection-guard-readfail');
    const { server: failServer, root: failRoot } = started;
    const projectFile = join(failRoot, 'project.json');
    try {
      expect(
        (await api(failServer, 'POST', '/api/open', { body: { root: failRoot } })).json(),
      ).toMatchObject({ ok: true });
      const workBefore = await readBytes(workPath(failRoot, WORK_MAIN));
      const tableBefore = await readBytes(collectionsPath(failRoot));
      const projectBefore = await readBytes(projectFile);
      const corrupted = '{ 这不是 JSON';
      await writeFile(projectFile, corrupted);

      const failed = await api(failServer, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_MAIN, patch: { title: '坏项目时不该写' } },
      });
      expect(failed.status).toBe(200);
      // 与 page-version-guard readfail 同款：锁外预读抛 ProjectFileError，路由层接住。
      expect(failed.json()).toMatchObject({
        ok: false,
        errorKind: 'internal',
        params: { stage: 'http' },
      });
      expect(await readBytes(workPath(failRoot, WORK_MAIN))).toEqual(workBefore);
      expect(await readBytes(collectionsPath(failRoot))).toEqual(tableBefore);
      // 损坏的盘面原样保留：服务不悄悄改写项目文档。
      expect(await readBytes(projectFile)).toEqual(Buffer.from(corrupted));

      // 恢复原始 v1 字节后重试：回到版本门（不是恢复放行）。
      await writeFile(projectFile, projectBefore);
      const retry = await api(failServer, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_MAIN, patch: { title: '恢复后仍应拒写' } },
      });
      expect(retry.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: `content/works/${WORK_MAIN}.md` },
      });
      expect(await readBytes(workPath(failRoot, WORK_MAIN))).toEqual(workBefore);
    } finally {
      await stopServer(started.server, started.root);
    }
  });

  it('未来版本（schemaVersion=99）→ 拒写零写入；恢复 v1 后同为拒写', async () => {
    const started = await startServerOnTypical('work-collection-guard-future');
    const { server: futureServer, root: futureRoot } = started;
    const projectFile = join(futureRoot, 'project.json');
    try {
      expect(
        (await api(futureServer, 'POST', '/api/open', { body: { root: futureRoot } })).json(),
      ).toMatchObject({ ok: true });
      const projectBefore = await readBytes(projectFile);
      const workBefore = await readBytes(workPath(futureRoot, WORK_MAIN));
      const future = JSON.parse(projectBefore.toString('utf8')) as Record<string, unknown>;
      future['schemaVersion'] = 99;
      await writeFile(projectFile, JSON.stringify(future, null, 2));

      const blocked = await api(futureServer, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_MAIN, patch: { title: '未来版本不该写' } },
      });
      expect(blocked.status).toBe(200);
      // 未来版本在锁的写权限判定就被拦（precondition / invalid-state，不带 path）；
      // 版本门的 !ok 分支是第二道防线。无论走哪层，写都不发生。
      expect(blocked.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      expect(await readBytes(workPath(futureRoot, WORK_MAIN))).toEqual(workBefore);

      await writeFile(projectFile, projectBefore);
      const restored = await api(futureServer, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_MAIN, patch: { title: '恢复后仍应拒写' } },
      });
      expect(restored.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: `content/works/${WORK_MAIN}.md` },
      });
      expect(await readBytes(workPath(futureRoot, WORK_MAIN))).toEqual(workBefore);
    } finally {
      await stopServer(started.server, started.root);
    }
  });
});

describe('真实 v2 项目：作品与合集保存保持、原校验与锁语义不丢（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('work-collection-guard-v2');
    server = started.server;
    root = started.root;
    await writeProjectV2(root, v2Project());
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('work：标题合并 + 正文整体替换 + 省略 body 保留正文；project.json 字节不动', async () => {
    const projectBefore = await readBytes(join(root, 'project.json'));
    const siblingBefore = await readBytes(workPath(root, WORK_SIBLING));

    const replaced = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'work',
        id: WORK_MAIN,
        patch: { title: '旷野独帧（v2）', body: '替换后的正文第一行\n\n第二段。' },
      },
    });
    expect(replaced.status).toBe(200);
    expect(replaced.json()).toMatchObject({ ok: true, value: { revision: 1 } });
    const afterReplace = await readFile(workPath(root, WORK_MAIN), 'utf8');
    expect(afterReplace).toContain('title: 旷野独帧（v2）');
    expect(afterReplace).toContain('---\n\n替换后的正文第一行\n\n第二段。');
    // body 是正文不是 frontmatter 字段：YAML 区不许出现 body 键。
    const frontmatter = afterReplace.slice(0, afterReplace.indexOf('\n---\n', 4));
    expect(frontmatter).not.toContain('body');

    // 省略 body：正文原样保留，只有标题动。
    const kept = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_MAIN, patch: { title: '旷野独帧（v2 再改）' } },
    });
    expect(kept.json()).toMatchObject({ ok: true, value: { revision: 2 } });
    const afterKeep = await readFile(workPath(root, WORK_MAIN), 'utf8');
    expect(afterKeep).toContain('title: 旷野独帧（v2 再改）');
    expect(afterKeep.slice(afterKeep.indexOf('\n---\n', 4) + 1)).toBe(
      afterReplace.slice(afterReplace.indexOf('\n---\n', 4) + 1),
    );

    expect(await readBytes(join(root, 'project.json'))).toEqual(projectBefore);
    expect(await readBytes(workPath(root, WORK_SIBLING))).toEqual(siblingBefore);
  });

  it('work：body 非字符串仍 usage 且文件字节不变（v2 下版本门不遮蔽类型校验）', async () => {
    const before = await readBytes(workPath(root, WORK_MAIN));
    const response = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_MAIN, patch: { body: 42 } },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('body');
    expect(await readBytes(workPath(root, WORK_MAIN))).toEqual(before);
  });

  it('collection：改名/换父/排序/workIds 连续树操作成功，兄弟条目与无关字段原样', async () => {
    const siblingBefore = await readBytes(workPath(root, WORK_SIBLING));
    const tableBefore = await readBytes(collectionsPath(root));

    const renamed = await api(server, 'POST', '/api/save', {
      body: { kind: 'collection', id: COLLECTION_ROOT, patch: { name: '山野合集（v2）' } },
    });
    expect(renamed.json()).toMatchObject({ ok: true, value: { revision: 3 } });
    let list = JSON.parse(await readFile(collectionsPath(root), 'utf8')) as Array<{
      id: string;
      parentId: string | null;
      name: string;
      order: number;
      workIds: readonly string[];
    }>;
    expect(list.find((entry) => entry.id === COLLECTION_ROOT)).toMatchObject({
      name: '山野合集（v2）',
      parentId: null,
      order: 0,
      workIds: [
        '01JD8Q2W3X4Y5Z6A7B8C9DW001',
        '01JD8Q2W3X4Y5Z6A7B8C9DW002',
        '01JD8Q2W3X4Y5Z6A7B8C9DW005',
      ],
    });
    expect(list.find((entry) => entry.id === COLLECTION_LEAF)?.name).toBe('河岸子集');

    // 换父：叶子提为根级；排序 + workIds 各一发补丁。
    const reparented = await api(server, 'POST', '/api/save', {
      body: { kind: 'collection', id: COLLECTION_LEAF, patch: { parentId: null } },
    });
    expect(reparented.json()).toMatchObject({ ok: true });
    const reordered = await api(server, 'POST', '/api/save', {
      body: { kind: 'collection', id: COLLECTION_LEAF, patch: { order: 5 } },
    });
    expect(reordered.json()).toMatchObject({ ok: true });
    const workIdsChanged = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'collection',
        id: COLLECTION_ROOT,
        patch: { workIds: ['01JD8Q2W3X4Y5Z6A7B8C9DW005', '01JD8Q2W3X4Y5Z6A7B8C9DW001'] },
      },
    });
    expect(workIdsChanged.json()).toMatchObject({ ok: true });

    list = JSON.parse(await readFile(collectionsPath(root), 'utf8')) as typeof list;
    expect(list.find((entry) => entry.id === COLLECTION_LEAF)).toMatchObject({
      parentId: null,
      order: 5,
      workIds: ['01JD8Q2W3X4Y5Z6A7B8C9DW003', '01JD8Q2W3X4Y5Z6A7B8C9DW004'],
    });
    expect(list.find((entry) => entry.id === COLLECTION_ROOT)?.workIds).toEqual([
      '01JD8Q2W3X4Y5Z6A7B8C9DW005',
      '01JD8Q2W3X4Y5Z6A7B8C9DW001',
    ]);
    // 合集保存不碰作品与（除整表外的）其他文件。
    expect(await readBytes(workPath(root, WORK_SIBLING))).toEqual(siblingBefore);
    expect(await readBytes(collectionsPath(root))).not.toEqual(tableBefore);
  });

  it('v2 原校验保持：无效父级 / 成环 / schema 失败仍拒且整表字节不变', async () => {
    const before = await readBytes(collectionsPath(root));
    const invalidParent = await api(server, 'POST', '/api/save', {
      body: { kind: 'collection', id: COLLECTION_LEAF, patch: { parentId: COLLECTION_MISSING } },
    });
    expect(invalidParent.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-parent', path: 'content/collections.json' },
    });
    const selfCycle = await api(server, 'POST', '/api/save', {
      body: { kind: 'collection', id: COLLECTION_ROOT, patch: { parentId: COLLECTION_ROOT } },
    });
    expect(selfCycle.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'parent-cycle', path: 'content/collections.json' },
    });
    const leafCycle = await api(server, 'POST', '/api/save', {
      body: { kind: 'collection', id: COLLECTION_LEAF, patch: { parentId: COLLECTION_LEAF } },
    });
    expect(leafCycle.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'parent-cycle', path: 'content/collections.json' },
    });
    const schemaFail = await api(server, 'POST', '/api/save', {
      body: { kind: 'collection', id: COLLECTION_LEAF, patch: { name: 42 } },
    });
    expect(schemaFail.json()).toMatchObject({ ok: false, errorKind: 'schema' });
    // 四发全是拒绝：整表一个字节都不动。
    expect(await readBytes(collectionsPath(root))).toEqual(before);
  });

  it('锁冲突 → locked 零写入；释放后同一补丁成功', async () => {
    const before = await readBytes(workPath(root, WORK_MAIN));
    const lockFile = join(root, '.lock');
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
    const patch = { title: '锁释放后的标题' };
    try {
      const blocked = await api(server, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_MAIN, patch },
      });
      expect(blocked.status).toBe(200);
      const envelope = blocked.json() as Envelope;
      expect(envelope.ok).toBe(false);
      expect(envelope.errorKind).toBe('locked');
      expect(envelope.lock).toMatchObject({ pid: 999_999, host: 'OTHER-HOST' });
      expect(await readBytes(workPath(root, WORK_MAIN))).toEqual(before);
    } finally {
      await rm(lockFile, { force: true });
    }
    const retry = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_MAIN, patch },
    });
    expect(retry.json()).toMatchObject({ ok: true });
    expect(await readFile(workPath(root, WORK_MAIN), 'utf8')).toContain('title: 锁释放后的标题');
  });
});
