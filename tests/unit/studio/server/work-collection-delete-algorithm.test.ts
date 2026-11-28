/**
 * W16 S7 P3 · 作品与合集删除算法受控回归。
 *
 * ⚠️ 本文件是「受控权限下的算法回归」：`withWriteLock` 以**本测试文件局部的模块
 * 替身**放行（直接执行回调），让合法 v2 夹具通过真实版本门进入既有删除算法。
 * 它**不证明真实产品 HTTP 已开放 v2 删除**——真实链路上 deleteWork /
 * deleteCollection 仍用默认锁用途（supported=1），真实 v2 在锁层就被拒（由
 * work-collection-delete-guard.test.ts 无 mock 固定）。替身只放行锁这一层；
 * 版本门（contentWriteVersionGate）、回收区算法（moveWorkToTrash /
 * moveCollectionToTrash）、原子写、manifest 记账全部真实，不 mock 门、回收区
 * 函数、原子写或文件系统来伪造成功。
 *
 * 迁移说明：以下正向用例原先跑在 v1 夹具（typical）的真实 HTTP 上，v1 删除被
 * 新政策（ADR-0078 / D-227）关闭后，业务断言一条不删地迁入本受控环境，改跑
 * 合法 v2 夹具、直调 deleteWork / deleteCollection（不经 HTTP，路由层的
 * token / confirm / id 校验由真实 HTTP 守卫与原文件保留用例覆盖）。因受控
 * 边界调整的取证方式：
 * - 「删自己建的作品」的对象改由测试直写作品文件准备（作品/合集创建路由有
 *   legacy loader 适配问题，另片处理，本文件不解决）；创建语义（ULID/createdAt/
 *   标题取名）不在本片断言范围，回收区行为断言逐条保留；
 * - 「删所属合集里的作品」的归属由夹具 collections.json 原状提供（DW001 本就
 *   在山野合集），不再经创建路由搭合集；
 * - 「删叶子合集」的对象改由测试直改 collections.json 准备（同款先例：测试
 *   直改文件，回收区写路径同源可读）；
 * - 路由层 usage（confirm / id）用例不迁（受控直调不可达），留在原文件 v1
 *   实例并由真实 HTTP 守卫固定优先级。
 * 末尾的 v1 对照锚证明替身之下真实版本门仍在（v1 两路照样拒写、零写入零回调）。
 */

import { existsSync } from 'node:fs';
import { copyFile, cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  deleteCollection,
  deleteWork,
  readWorkContent,
} from '../../../../apps/studio/src/server/content.js';
import type { ImportDeps } from '../../../../apps/studio/src/server/import.js';
import { freshDir, TYPICAL_FIXTURE } from './helpers.js';

// 受控替身：只把 withWriteLock 换成「直接执行回调」，其余导出原样保留。
// 用相对源码路径（与产品侧 '@psb/skill-cli' 解析到同一模块；根 node_modules
// 没有 @psb 链接，包说明符从测试文件不可解析——import-algorithm.test.ts 同款先例）。
vi.mock('../../../../packages/skill-cli/src/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...(actual as Record<string, unknown>),
    withWriteLock: async <T>(
      _root: string,
      _context: unknown,
      _options: unknown,
      fn: () => Promise<T>,
    ): Promise<{ readonly ok: true; readonly value: T }> => ({ ok: true, value: await fn() }),
  };
});

const WORK_COLLECTION_MEMBER = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const WORK_REFERENCED = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const WORK_CREATED = '01JD8Q2W3X4Y5Z6A7B8C9DW901';
const COLLECTION_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const COLLECTION_LEAF = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
const COLLECTION_STANDALONE = '01JD8Q2W3X4Y5Z6A7B8C9DC901';
const MISSING_ID = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
const PAGE_ABOUT = '01JD8Q2W3X4Y5Z6A7B8C9DP003';
const PAGE_GALLERY = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const FIXED_NOW = '2026-11-10T00:00:00.000Z';

interface TrashManifestEntryLike {
  readonly kind: string;
  readonly id: string;
  readonly commit: string;
  readonly originalPath: string;
  readonly trashPath: string;
  readonly command: string;
  readonly deletedAt: string;
  readonly title: string;
  readonly detached: readonly string[];
  readonly references: {
    readonly collectionIds: readonly string[];
    readonly pageIds: readonly string[];
    readonly workIds: readonly string[];
    readonly childCollectionIds: readonly string[];
    readonly childPageIds: readonly string[];
    readonly navigationSlots: readonly number[];
  };
}

interface CollectionRecord {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly order: number;
  readonly withdrawn: boolean;
  readonly workIds: readonly string[];
}

async function readTrashManifest(root: string): Promise<TrashManifestEntryLike[]> {
  return JSON.parse(
    await readFile(join(root, '.trash', 'manifest.json'), 'utf8'),
  ) as TrashManifestEntryLike[];
}

async function readCollections(scopeRoot: string): Promise<CollectionRecord[]> {
  return JSON.parse(
    await readFile(join(scopeRoot, 'content', 'collections.json'), 'utf8'),
  ) as CollectionRecord[];
}

async function worksDirFileNames(scopeRoot: string): Promise<string[]> {
  return readdir(join(scopeRoot, 'content', 'works')).catch(() => [] as string[]);
}

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

/** 受控实例：typical 副本 + 合法 v2 项目文档（works / collections / pages 原样保留）。 */
async function makeControlledV2(name: string): Promise<string> {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  await writeProjectV2(root, {
    schemaVersion: 2,
    site: {
      name,
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: LEGACY_FAMILY,
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': {} },
  });
  return root;
}

/** 依赖注入：固定时钟 + onFilesWritten 收集器（newId 不参与删除链路，给合法形状）。 */
function makeDeps(): { deps: ImportDeps; written: string[] } {
  const written: string[] = [];
  return {
    written,
    deps: {
      appVersion: '0.0.0-test',
      now: () => new Date(FIXED_NOW),
      newId: () => MISSING_ID,
      onFilesWritten: (paths) => {
        written.push(...paths);
      },
    },
  };
}

/** 直写一份 single 作品文件（数据准备：创建路由的 legacy loader 适配另片处理）。 */
async function seedWorkFile(root: string, id: string, title: string): Promise<void> {
  await writeFile(
    join(root, 'content', 'works', `${id}.md`),
    writeFrontMatter(
      {
        id,
        kind: 'single',
        title,
        text: { 'zh-CN': `${title}的正文说明。` },
        customFields: [],
        createdAt: FIXED_NOW,
        assetId: '01JD8Q2W3X4Y5Z6A7B8C9DA009',
      },
      `${title}正文。\n`,
    ),
    'utf8',
  );
}

/** 直改 collections.json 追加一条叶子合集（数据准备，同「测试直改文件」先例）。 */
async function seedStandaloneCollection(root: string): Promise<void> {
  const collectionsPath = join(root, 'content', 'collections.json');
  const collections = await readCollections(root);
  collections.push({
    id: COLLECTION_STANDALONE,
    parentId: null,
    name: '受控独删合集',
    order: 9,
    withdrawn: false,
    workIds: [],
  });
  await writeFile(collectionsPath, JSON.stringify(collections), 'utf8');
}

/**
 * 数据准备：把 collections.json 全部条目补齐 schema 缺省（`withdrawn: false`）。
 * 等价于创建路由整表规范化的输入状态（CollectionSchema 六字段形状，ADR-0041
 * §2.2 / D-179），不经创建路由；随后删除仍走真实版本门与真实回收区算法。
 */
async function seedSchemaCompleteCollections(root: string): Promise<void> {
  const collectionsPath = join(root, 'content', 'collections.json');
  const collections = await readCollections(root);
  const normalized = collections.map((entry) => ({
    id: entry.id,
    parentId: entry.parentId,
    name: entry.name,
    order: entry.order,
    withdrawn: entry.withdrawn ?? false,
    workIds: [...entry.workIds],
  }));
  await writeFile(collectionsPath, JSON.stringify(normalized), 'utf8');
}

describe('受控 v2 夹具：作品删除算法完整回归（替身锁放行，门/回收区/落盘真实）', () => {
  let root: string;
  let deps: ImportDeps;
  let written: string[];

  beforeEach(async () => {
    root = await makeControlledV2('wc-del-algo-work');
    const made = makeDeps();
    deps = made.deps;
    written = made.written;
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('删本可删除的作品（直写准备）：移入回收区、原位置消失、返回 trashPath 与 detached，manifest 记账', async () => {
    await seedWorkFile(root, WORK_CREATED, '受控直写作品');
    const originalBytes = await readFile(join(root, 'content', 'works', `${WORK_CREATED}.md`));
    expect(await worksDirFileNames(root)).toContain(`${WORK_CREATED}.md`);

    const result = await deleteWork(root, WORK_CREATED, deps);
    expect(result).toMatchObject({
      ok: true,
      value: {
        id: WORK_CREATED,
        trashPath: `.trash/content/works/${WORK_CREATED}.md`,
        detached: [],
      },
    });
    // 原位置消失，回收区里字节原样（移入，不是销毁，ADR-0038 §2.2）
    expect(await worksDirFileNames(root)).not.toContain(`${WORK_CREATED}.md`);
    expect(await readFile(join(root, '.trash', 'content', 'works', `${WORK_CREATED}.md`))).toEqual(
      originalBytes,
    );
    // manifest 逐次记账（ADR-0038 §2.1 全字段集 + references）：commit 留空串待提交回填
    const entry = (await readTrashManifest(root)).find(
      (item) => item.kind === 'work' && item.id === WORK_CREATED,
    );
    expect(entry).toEqual({
      kind: 'work',
      id: WORK_CREATED,
      commit: '',
      originalPath: `content/works/${WORK_CREATED}.md`,
      trashPath: `.trash/content/works/${WORK_CREATED}.md`,
      command: 'content work delete',
      deletedAt: FIXED_NOW,
      title: '受控直写作品',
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
    // 素材索引与其它作品原样；onFilesWritten 收到回收区动作的连带路径
    expect(await worksDirFileNames(root)).toContain(`${WORK_COLLECTION_MEMBER}.md`);
    expect(written).toContain(`.trash/content/works/${WORK_CREATED}.md`);
    expect(written).toContain(`content/works/${WORK_CREATED}.md`);
  });

  it('人工从回收区把文件搬回原位后照常可读（删除可恢复，ADR-0038 §2.2）', async () => {
    await seedWorkFile(root, WORK_CREATED, '受控直写作品');
    const removed = await deleteWork(root, WORK_CREATED, deps);
    expect(removed).toMatchObject({ ok: true });
    expect(await worksDirFileNames(root)).not.toContain(`${WORK_CREATED}.md`);

    await copyFile(
      join(root, '.trash', 'content', 'works', `${WORK_CREATED}.md`),
      join(root, 'content', 'works', `${WORK_CREATED}.md`),
    );
    const read = await readWorkContent(root, WORK_CREATED);
    expect(read).toMatchObject({
      ok: true,
      value: { id: WORK_CREATED, body: '受控直写作品正文。\n' },
    });
    if (!read.ok) return;
    expect(read.value.frontmatter['title']).toBe('受控直写作品');
  });

  it('删所属合集里的作品：合集索引同步摘除（detached 记录），作品文件进回收区', async () => {
    // 数据准备（同原用例）：直写一个无页面引用的作品，直改 collections.json 把它
    // 写进山野合集（夹具 DW001 被首页 fixed 引用，不能当「本可删除」对象）。
    await seedWorkFile(root, WORK_CREATED, '受控直写作品');
    const collectionsPath = join(root, 'content', 'collections.json');
    const collections = await readCollections(root);
    expect(collections.some((entry) => entry.id === COLLECTION_ROOT)).toBe(true);
    const next = collections.map((entry) =>
      entry.id === COLLECTION_ROOT
        ? { ...entry, workIds: [...entry.workIds, WORK_CREATED] }
        : entry,
    );
    await writeFile(collectionsPath, JSON.stringify(next), 'utf8');

    const result = await deleteWork(root, WORK_CREATED, deps);
    expect(result).toMatchObject({
      ok: true,
      value: {
        id: WORK_CREATED,
        trashPath: `.trash/content/works/${WORK_CREATED}.md`,
        detached: [COLLECTION_ROOT],
      },
    });
    // 合集索引里这条引用已同步摘除（牵连清单里报过的就是被解除的）
    const after = await readCollections(root);
    expect(after.find((entry) => entry.id === COLLECTION_ROOT)?.workIds).not.toContain(
      WORK_CREATED,
    );
    // 同合集的其他成员与别的合集原样
    expect(after.find((entry) => entry.id === COLLECTION_ROOT)?.workIds).toEqual([
      '01JD8Q2W3X4Y5Z6A7B8C9DW001',
      '01JD8Q2W3X4Y5Z6A7B8C9DW002',
      '01JD8Q2W3X4Y5Z6A7B8C9DW005',
    ]);
    expect(after.find((entry) => entry.id === COLLECTION_LEAF)?.workIds).toEqual([
      '01JD8Q2W3X4Y5Z6A7B8C9DW003',
      '01JD8Q2W3X4Y5Z6A7B8C9DW004',
    ]);
    // 作品文件进了回收区
    expect(await worksDirFileNames(root)).not.toContain(`${WORK_CREATED}.md`);
    expect(await worksDirFileNames(root)).toContain(`${WORK_REFERENCED}.md`);
    // manifest references.collectionIds 记所属合集
    const entry = (await readTrashManifest(root)).find(
      (item) => item.kind === 'work' && item.id === WORK_CREATED,
    );
    expect(entry?.references.collectionIds).toEqual([COLLECTION_ROOT]);
  });

  it('仍被页面引用（夹具 DW002 在关于页的 fixed source 里）→ precondition: referenced + paths，文件不动也不进回收区', async () => {
    const before = await readFile(join(root, 'content', 'works', `${WORK_REFERENCED}.md`), 'utf8');
    const result = await deleteWork(root, WORK_REFERENCED, deps);
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'referenced', path: `content/works/${WORK_REFERENCED}.md` },
      paths: [`content/pages/${PAGE_ABOUT}.md`],
    });
    expect(await readFile(join(root, 'content', 'works', `${WORK_REFERENCED}.md`), 'utf8')).toBe(
      before,
    );
    // 被拦的删除不进回收区、不记 manifest、不触发 onFilesWritten
    expect(existsSync(join(root, '.trash'))).toBe(false);
    expect(written).toHaveLength(0);
  });

  it('作品不存在 → precondition: not-found，path 指向作品文件', async () => {
    const result = await deleteWork(root, MISSING_ID, deps);
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: `content/works/${MISSING_ID}.md` },
    });
    expect(written).toHaveLength(0);
    expect(existsSync(join(root, '.trash'))).toBe(false);
  });
});

describe('受控 v2 夹具：合集删除算法完整回归（替身锁放行，门/回收区/落盘真实）', () => {
  let root: string;
  let deps: ImportDeps;
  let written: string[];

  beforeEach(async () => {
    root = await makeControlledV2('wc-del-algo-coll');
    const made = makeDeps();
    deps = made.deps;
    written = made.written;
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('有子合集 → precondition: has-children + children 列出下级 id，本条不动', async () => {
    const before = await readCollections(root);
    const result = await deleteCollection(root, COLLECTION_ROOT, deps);
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'has-children', path: 'content/collections.json' },
      children: [COLLECTION_LEAF],
    });
    expect(await readCollections(root)).toEqual(before);
    expect(written).toHaveLength(0);
    expect(existsSync(join(root, '.trash'))).toBe(false);
  });

  it('被页面 follow 引用（夹具河岸子集被展列页 P002 跟随）→ precondition: referenced + paths，条目不动', async () => {
    const before = await readCollections(root);
    const result = await deleteCollection(root, COLLECTION_LEAF, deps);
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'referenced', path: 'content/collections.json' },
      paths: [`content/pages/${PAGE_GALLERY}.md`],
    });
    expect(await readCollections(root)).toEqual(before);
    expect(written).toHaveLength(0);
    expect(existsSync(join(root, '.trash'))).toBe(false);
  });

  it('删无下级且未被引用的叶子合集（直写准备）：移入回收区，索引移除，快照与 manifest 记账，作品文件原样', async () => {
    await seedStandaloneCollection(root);
    const worksBefore = await worksDirFileNames(root);

    const result = await deleteCollection(root, COLLECTION_STANDALONE, deps);
    expect(result).toMatchObject({
      ok: true,
      value: {
        id: COLLECTION_STANDALONE,
        trashPath: `.trash/content/collections/${COLLECTION_STANDALONE}.json`,
        detached: [],
      },
    });

    // 索引里这条没了，其余原样
    const after = (await readCollections(root)).map((entry) => entry.id);
    expect(after).not.toContain(COLLECTION_STANDALONE);
    expect(after).toContain(COLLECTION_LEAF);
    // 单实体快照落 `.trash/content/collections/`（ADR-0038 §2.1），原条目字段原样
    const snapshot = JSON.parse(
      await readFile(
        join(root, '.trash', 'content', 'collections', `${COLLECTION_STANDALONE}.json`),
        'utf8',
      ),
    ) as CollectionRecord;
    expect(snapshot).toMatchObject({
      id: COLLECTION_STANDALONE,
      name: '受控独删合集',
      order: 9,
      workIds: [],
    });
    // manifest 记账（ADR-0038 §2.1 全字段集 + references）
    const manifest = await readTrashManifest(root);
    expect(
      manifest.find((entry) => entry.kind === 'collection' && entry.id === COLLECTION_STANDALONE),
    ).toEqual({
      kind: 'collection',
      id: COLLECTION_STANDALONE,
      commit: '',
      originalPath: 'content/collections.json',
      trashPath: `.trash/content/collections/${COLLECTION_STANDALONE}.json`,
      command: 'content collection delete',
      deletedAt: FIXED_NOW,
      title: '受控独删合集',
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
    expect(await worksDirFileNames(root)).toEqual(worksBefore);
    expect(written).toContain('content/collections.json');
    expect(written).toContain(`.trash/content/collections/${COLLECTION_STANDALONE}.json`);
  });

  it('合集不存在 → precondition: not-found，path 指向索引', async () => {
    const result = await deleteCollection(root, MISSING_ID, deps);
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: 'content/collections.json' },
    });
    expect(written).toHaveLength(0);
    expect(existsSync(join(root, '.trash'))).toBe(false);
  });

  it('删除后写回的索引是 canonicalJson：键升序、无换行单行、每条恰为 schema 六字段全集，幸存条目完整值不变', async () => {
    // 数据准备（验收返修 R1，恢复原 collection-write.test.ts 的精确断言口径）：
    // 先把全部合集条目补齐 schema 缺省（withdrawn: false，等价于创建路由整表
    // 规范化的输入状态），再直写叶子合集——删除的输入因此是六字段合法形状；
    // 删除本身仍走真实版本门与真实回收区算法。
    await seedSchemaCompleteCollections(root);
    await seedStandaloneCollection(root);
    const before = await readCollections(root);
    expect(before.length).toBeGreaterThanOrEqual(3);

    const removed = await deleteCollection(root, COLLECTION_STANDALONE, deps);
    expect(removed).toMatchObject({ ok: true });

    const text = await readFile(join(root, 'content', 'collections.json'), 'utf8');
    // canonicalJson（project-io）：对象键升序、数组保序、零空白
    expect(text.split('\n')).toHaveLength(1);
    const after = JSON.parse(text) as CollectionRecord[];
    expect(Array.isArray(after)).toBe(true);
    expect(after.length).toBeGreaterThan(0);
    // 数组顺序：幸存条目保持删除前相对序（数组保序）
    expect(after.map((entry) => entry.id)).toEqual(
      before.filter((entry) => entry.id !== COLLECTION_STANDALONE).map((entry) => entry.id),
    );
    for (const entry of after) {
      const keys = Object.keys(entry);
      // 键升序（canonicalJson）
      expect(keys).toEqual([...keys].sort());
      // 恰为六字段全集：ADR-0041 §2.2（D-179）给 Collection 契约加了 withdrawn，
      // 写回索引一律 schema 形状（2026-10-21 拍板收紧，撤第三轮的 arrayContaining
      // 放宽）——原 collection-write.test.ts 断言的精确口径，禁止静默丢字段。
      expect(keys).toEqual(['id', 'name', 'order', 'parentId', 'withdrawn', 'workIds']);
    }
    // 幸存条目按 id 完整值不变：删除只移除目标条目，不改写任何幸存者
    for (const beforeEntry of before) {
      if (beforeEntry.id === COLLECTION_STANDALONE) continue;
      expect(after.find((entry) => entry.id === beforeEntry.id)).toEqual(beforeEntry);
    }
  });

  it('夹具原状五字段条目按 raw 原样透传写回（独立覆盖：键集合恰为五字段全集且完整值不变）', async () => {
    // legacy raw 透传行为的独立命名覆盖（不与六字段回归互换）：不补 withdrawn、
    // 不加叶子，直接删一条夹具原条目（山野合集有子不可删、河岸被 follow 不可删，
    // 用直写的无引用叶子承载删除动作，剩余两条保持五字段原状）。
    await seedStandaloneCollection(root);
    const before = await readCollections(root);

    const removed = await deleteCollection(root, COLLECTION_STANDALONE, deps);
    expect(removed).toMatchObject({ ok: true });

    const text = await readFile(join(root, 'content', 'collections.json'), 'utf8');
    expect(text.split('\n')).toHaveLength(1);
    const after = JSON.parse(text) as CollectionRecord[];
    const LEGACY_FIXTURE_FIELDS = ['id', 'name', 'order', 'parentId', 'workIds'];
    for (const entry of after) {
      const keys = Object.keys(entry);
      expect(keys).toEqual([...keys].sort());
      // 恰为五字段全集（夹具原状 raw 透传），逐条精确比较、不做字段集任选
      expect(keys).toEqual(LEGACY_FIXTURE_FIELDS);
      expect(after.find((item) => item.id === entry.id)).toEqual(
        before.find((item) => item.id === entry.id),
      );
    }
    expect(after.map((entry) => entry.id)).toEqual(
      before.filter((entry) => entry.id !== COLLECTION_STANDALONE).map((entry) => entry.id),
    );
  });
});

describe('对照锚：同一替身之下真实版本门仍在（受控环境不软化门）', () => {
  it('v1 夹具 → deleteWork 仍 precondition/invalid-state path 作品文件，零写入零回调', async () => {
    // 纯 v1 夹具（不换 v2 文档）：替身放行锁后，真实 contentWriteVersionGate 照样拒 v1。
    const root = await freshDir('wc-del-algo-v1-anchor-work');
    for (const entry of await readdir(TYPICAL_FIXTURE)) {
      await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
    }
    try {
      const made = makeDeps();
      const workBefore = await readFile(
        join(root, 'content', 'works', `${WORK_COLLECTION_MEMBER}.md`),
      );
      const collectionsBefore = await readFile(join(root, 'content', 'collections.json'));

      const result = await deleteWork(root, WORK_COLLECTION_MEMBER, made.deps);
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: {
          reason: 'invalid-state',
          path: `content/works/${WORK_COLLECTION_MEMBER}.md`,
        },
      });
      // 文件与索引字节原样；回收区不创建；无通知回调
      expect(
        await readFile(join(root, 'content', 'works', `${WORK_COLLECTION_MEMBER}.md`)),
      ).toEqual(workBefore);
      expect(await readFile(join(root, 'content', 'collections.json'))).toEqual(collectionsBefore);
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(made.written).toHaveLength(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('v1 夹具 → deleteCollection 仍 precondition/invalid-state path 索引，零写入零回调', async () => {
    const root = await freshDir('wc-del-algo-v1-anchor-coll');
    for (const entry of await readdir(TYPICAL_FIXTURE)) {
      await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
    }
    try {
      const made = makeDeps();
      const collectionsBefore = await readFile(join(root, 'content', 'collections.json'));

      const result = await deleteCollection(root, COLLECTION_LEAF, made.deps);
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/collections.json' },
      });
      expect(await readFile(join(root, 'content', 'collections.json'))).toEqual(collectionsBefore);
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(made.written).toHaveLength(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
