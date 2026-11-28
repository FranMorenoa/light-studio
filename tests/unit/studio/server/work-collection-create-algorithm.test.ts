/**
 * W16 S7 P3 · 作品与合集创建算法受控回归。
 *
 * ⚠️⚠️ 本文件是「**双层受控**权限下的创建算法回归」，与删除片「只替身锁」不同：
 * 现有 `create*InsideLock` 依赖 v1-only 的 `loadLayersTolerant`
 * （packages/skill-cli/src/project.ts:456，其内部版本门支持上限 1，磁盘换合法 v2
 * 仍会被 loader 拒绝），因此本文件**在局部同时替身两层**：
 * 1. `withWriteLock` → 直接执行回调（放行锁层；真实锁层对 v2 的拒绝由
 *    work-collection-create-guard.test.ts 无 mock 固定）；
 * 2. `loadLayersTolerant` → **版本适配替身**：每次调用先经
 *    `actual.loadContentTolerant` / `actual.loadAssetFiles` 动态读取当前真实内容
 *    （不静态缓存 collections / works，连续创建能看到上次写入），项目元数据复用
 *    预备阶段（磁盘还是 v1 时）`actual.loadLayersTolerant` 的**真实读取结果**组装层。
 *
 * 它**不证明真实产品 HTTP 已开放 v2 创建**，也不解决/裁决 Q03（loader 的 v1-only
 * 限制是产品现状，本文件不改生产 loader、不改权限、不动 schema 与落盘）。
 * 版本门（contentWriteVersionGate / readProjectDocument）、业务校验、schema、
 * `newId` / `now`、原子写与 `onFilesWritten` 全部真实，不 mock 门、不硬编码业务
 * 层数据、不运行中降版目标 project.json。
 *
 * 迁移说明：以下正向用例原先跑在 v1 夹具（typical）的真实 HTTP 上，v1 创建被
 * 新政策（ADR-0078 / D-227）关闭后，业务断言一条不删地迁入本受控环境，改跑
 * 合法 v2 夹具、直调 createWork / createCollection（不经 HTTP，路由层的
 * token / body / kind / members / name / parentId 校验由真实 HTTP 守卫与原文件
 * 保留用例覆盖）。路由 usage 用例不迁（受控直调不可达）。末尾的 v1 对照锚证明
 * 同一替身之下真实版本门仍在（两路照样拒写、loader 替身零调用、零写入零回调）。
 */

import { existsSync } from 'node:fs';
import { cp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createCollection,
  createWork,
  readWorkContent,
} from '../../../../apps/studio/src/server/content.js';
import type { ImportDeps } from '../../../../apps/studio/src/server/import.js';
import { freshDir, FIXED_NOW, TYPICAL_FIXTURE } from './helpers.js';

// 受控共享状态：actual 模块stash、loader 替身调用记录、预备阶段真实 v1 项目元数据。
const h = vi.hoisted(() => {
  return {
    actual: null as SkillCliActual | null,
    /** loader 替身每次调用的 root 记录（新鲜读取证据 + 对照锚零调用证据）。 */
    loaderCalls: [] as string[],
    /** 预备阶段（磁盘 v1 时）真实 `loadLayersTolerant` 读到的项目文档，按 root 复用。 */
    v1Projects: new Map<string, unknown>(),
  };
});

interface ContentTolerantValue {
  readonly works: readonly unknown[];
  readonly pages: readonly unknown[];
  readonly assets: readonly { readonly id: string }[];
  readonly collections: readonly unknown[];
  readonly sourceFiles: readonly unknown[];
}

interface SkillCliActual {
  readonly loadContentTolerant: (
    root: string,
  ) => Promise<{ value: ContentTolerantValue; issues: readonly unknown[] }>;
  readonly loadAssetFiles: (root: string, assets: readonly unknown[]) => Promise<unknown>;
  readonly loadLayersTolerant: (
    root: string,
  ) => Promise<
    | { readonly ok: true; readonly layers: { readonly project: unknown } }
    | { readonly ok: false; readonly failure: unknown }
  >;
}

// 受控替身：只把 withWriteLock（放行锁层）与 loadLayersTolerant（版本适配边界）
// 换掉，其余导出原样保留。用相对源码路径（与产品侧 '@psb/skill-cli' 解析到同一
// 模块；import-algorithm / delete-algorithm 同款先例）。
vi.mock('../../../../packages/skill-cli/src/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  h.actual = actual as SkillCliActual;
  const mod = actual as SkillCliActual;
  return {
    ...(actual as Record<string, unknown>),
    withWriteLock: async <T>(
      _root: string,
      _context: unknown,
      _options: unknown,
      fn: () => Promise<T>,
    ): Promise<{ readonly ok: true; readonly value: T }> => ({ ok: true, value: await fn() }),
    loadLayersTolerant: async (root: string): Promise<unknown> => {
      h.loaderCalls.push(root);
      // 动态读取当前真实内容：每次都重读盘面，不静态缓存（连续创建可见上次写入）。
      const loaded = await mod.loadContentTolerant(root);
      const project = h.v1Projects.get(root);
      if (project === undefined) {
        throw new Error(`loader 替身：root 未做预备阶段真实 v1 读取：${root}`);
      }
      return {
        ok: true as const,
        layers: {
          root,
          project,
          works: loaded.value.works,
          pages: loaded.value.pages,
          assets: loaded.value.assets,
          collections: loaded.value.collections,
          sourceFiles: loaded.value.sourceFiles,
          assetFiles: await mod.loadAssetFiles(root, loaded.value.assets),
        },
        issues: loaded.issues,
      };
    },
  };
});

const ASSET_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DA009';
const ASSET_RIDGE_02 = '01JD8Q2W3X4Y5Z6A7B8C9DA002';
const ASSET_RIDGE_03 = '01JD8Q2W3X4Y5Z6A7B8C9DA003';
const MISSING_ASSET = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
const COLLECTION_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const COLLECTION_LEAF = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
const MISSING_COLLECTION = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
const WORK_MEMBER_01 = '01JD8Q2W3X4Y5Z6A7B8C9DW001';

interface CollectionRecord {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly order: number;
  readonly withdrawn: boolean;
  readonly workIds: readonly string[];
}

async function actualModule(): Promise<SkillCliActual> {
  if (h.actual === null) {
    // 触发 mock 工厂执行（content.js 的导入链通常已触发；这里兜底）。
    await import('../../../../packages/skill-cli/src/index.js');
  }
  if (h.actual === null) {
    throw new Error('受控替身：skill-cli 模块未被替换（mock 工厂未执行）');
  }
  return h.actual;
}

/**
 * 受控 root：typical 副本 + 预备阶段真实 v1 读取（捕获项目元数据），可选显式换
 * 合法 v2 项目文档（works / collections / pages 原样保留）。
 */
async function makeControlledRoot(name: string, upgradeToV2: boolean): Promise<string> {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  // 预备阶段：磁盘还是 v1 时用**真实** loader 读取（零替身）——只取项目元数据。
  const mod = await actualModule();
  const real = await mod.loadLayersTolerant(root);
  if (!('ok' in real) || !real.ok) {
    throw new Error(`预备阶段真实 v1 读取失败：${JSON.stringify(real)}`);
  }
  h.v1Projects.set(root, real.layers.project);
  if (upgradeToV2) {
    await writeProjectV2(root, {
      schemaVersion: 2,
      site: {
        name,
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
      addresses: { 'zh-CN': {} },
    });
  }
  return root;
}

/** 依赖注入：固定时钟 + onFilesWritten 收集器 + newId 调用记录（ULID 形状合法）。 */
function makeDeps(): { deps: ImportDeps; written: string[]; idCalls: string[] } {
  const written: string[] = [];
  const idCalls: string[] = [];
  let counter = 0;
  return {
    written,
    idCalls,
    deps: {
      appVersion: '0.0.0-test',
      now: () => new Date(FIXED_NOW),
      newId: () => {
        counter += 1;
        const id = `01JD8Q2W3X4Y5Z6A7B8C9DT${String(counter).padStart(3, '0')}`.slice(0, 26);
        idCalls.push(id);
        return id;
      },
      onFilesWritten: (paths) => {
        written.push(...paths);
      },
    },
  };
}

async function readCollections(scopeRoot: string): Promise<CollectionRecord[]> {
  return JSON.parse(
    await readFile(join(scopeRoot, 'content', 'collections.json'), 'utf8'),
  ) as CollectionRecord[];
}

async function worksDirFileNames(scopeRoot: string): Promise<string[]> {
  return readdir(join(scopeRoot, 'content', 'works')).catch(() => [] as string[]);
}

function loaderCallsFor(root: string): number {
  return h.loaderCalls.filter((entry) => entry === root).length;
}

/** root 路径在用例间同名复用：每个用例开始时清掉本 root 的历史调用记录，计数只属于本用例。 */
function resetLoaderCallsFor(root: string): void {
  h.loaderCalls = h.loaderCalls.filter((entry) => entry !== root);
}

/** v1 夹具根级合集（山野合集）经 CollectionSchema 规范化后的期望完整值。 */
const EXPECT_ROOT_NORMALIZED: CollectionRecord = {
  id: COLLECTION_ROOT,
  parentId: null,
  name: '山野合集',
  order: 0,
  withdrawn: false,
  workIds: [WORK_MEMBER_01, '01JD8Q2W3X4Y5Z6A7B8C9DW002', '01JD8Q2W3X4Y5Z6A7B8C9DW005'],
};
/** v1 夹具子合集（河岸子集）规范化期望完整值。 */
const EXPECT_LEAF_NORMALIZED: CollectionRecord = {
  id: COLLECTION_LEAF,
  parentId: COLLECTION_ROOT,
  name: '河岸子集',
  order: 0,
  withdrawn: false,
  workIds: ['01JD8Q2W3X4Y5Z6A7B8C9DW003', '01JD8Q2W3X4Y5Z6A7B8C9DW004'],
};

describe('双层受控 v2 夹具：作品创建算法完整回归（替身锁 + 版本适配 loader，门/校验/schema/落盘真实）', () => {
  let root: string;
  let deps: ImportDeps;
  let written: string[];
  let idCalls: string[];

  beforeEach(async () => {
    root = await makeControlledRoot('wc-create-algo-work', true);
    resetLoaderCallsFor(root);
    const made = makeDeps();
    deps = made.deps;
    written = made.written;
    idCalls = made.idCalls;
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('建单图作品：ULID + createdAt 服务端生成，title 取素材标题（旷野），正文为空，works 目录 +1 老文件不动', async () => {
    const before = await worksDirFileNames(root);

    const result = await createWork(root, { kind: 'single', assetId: ASSET_WILDERNESS }, deps);
    expect(result).toMatchObject({ ok: true, value: { id: idCalls[0] } });
    const id = idCalls[0] ?? '';
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

    const text = await readFile(join(root, 'content', 'works', `${id}.md`), 'utf8');
    expect(text).toContain('kind: single');
    expect(text).toContain(`assetId: ${ASSET_WILDERNESS}`);
    expect(text).toContain('title: 旷野');
    expect(text).toContain(`createdAt: ${FIXED_NOW.toISOString()}`);
    expect(text).toContain('customFields: []');
    // 夹具里没有的新文件，且老文件一个不动
    const after = await worksDirFileNames(root);
    expect(after).toHaveLength(before.length + 1);

    const read = await readWorkContent(root, id);
    expect(read).toMatchObject({ ok: true, value: { id, body: '' } });
    if (!read.ok) return;
    expect(read.value.frontmatter['title']).toBe('旷野');
    // 真实通知回调收到新作品相对路径；loader 替身恰好一次（门放行后新鲜读取）
    expect(written).toEqual([`content/works/${id}.md`]);
    expect(loaderCallsFor(root)).toBe(1);
  });

  it('建组照：title「未命名组照」，members 有序落盘，缺省 coverAssetId 按 null（跟随首张），sceneNotes 空表', async () => {
    const result = await createWork(
      root,
      { kind: 'series', members: [ASSET_RIDGE_03, ASSET_RIDGE_02] },
      deps,
    );
    expect(result).toMatchObject({ ok: true });
    const id = idCalls[0] ?? '';

    const text = await readFile(join(root, 'content', 'works', `${id}.md`), 'utf8');
    expect(text).toContain('kind: series');
    expect(text).toContain('title: 未命名组照');
    expect(text.indexOf(`- ${ASSET_RIDGE_03}`)).toBeLessThan(text.indexOf(`- ${ASSET_RIDGE_02}`));
    expect(text).toContain('coverAssetId: null');
    expect(text).toContain('sceneNotes: {}');
  });

  it('coverAssetId 属于 members：原样落盘', async () => {
    const result = await createWork(
      root,
      {
        kind: 'series',
        members: [ASSET_RIDGE_02, ASSET_RIDGE_03],
        coverAssetId: ASSET_RIDGE_03,
      },
      deps,
    );
    expect(result).toMatchObject({ ok: true });
    const id = idCalls[0] ?? '';
    const text = await readFile(join(root, 'content', 'works', `${id}.md`), 'utf8');
    expect(text).toContain(`coverAssetId: ${ASSET_RIDGE_03}`);
  });

  it('coverAssetId 不属于 members → precondition: cover-not-in-members，一个文件都不写，零回调零 newId', async () => {
    const before = await worksDirFileNames(root);
    const result = await createWork(
      root,
      { kind: 'series', members: [ASSET_RIDGE_02], coverAssetId: ASSET_RIDGE_03 },
      deps,
    );
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'cover-not-in-members' },
    });
    expect(await worksDirFileNames(root)).toEqual(before);
    expect(written).toHaveLength(0);
    expect(idCalls).toHaveLength(0);
    // 版本门已放行（loader 替身被调到），业务校验才是拦下的那层
    expect(loaderCallsFor(root)).toBeGreaterThanOrEqual(1);
  });

  it('引用不存在的 asset → precondition: not-found path content/assets.json，不写文件零回调零 newId', async () => {
    const before = await worksDirFileNames(root);
    const result = await createWork(root, { kind: 'single', assetId: MISSING_ASSET }, deps);
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: 'content/assets.json' },
    });
    expect(await worksDirFileNames(root)).toEqual(before);
    expect(written).toHaveLength(0);
    expect(idCalls).toHaveLength(0);
    expect(loaderCallsFor(root)).toBeGreaterThanOrEqual(1);
  });
});

describe('双层受控 v2 夹具：合集创建算法完整回归（替身锁 + 版本适配 loader，门/校验/schema/落盘真实）', () => {
  let root: string;
  let deps: ImportDeps;
  let written: string[];
  let idCalls: string[];

  beforeEach(async () => {
    root = await makeControlledRoot('wc-create-algo-coll', true);
    resetLoaderCallsFor(root);
    const made = makeDeps();
    deps = made.deps;
    written = made.written;
    idCalls = made.idCalls;
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('根级合集：order 取同级（根）最大值 +1，withdrawn 默认 false，workIds 为空，六字段精确值', async () => {
    const result = await createCollection(root, { name: '夜色' }, deps);
    expect(result).toMatchObject({ ok: true, value: { id: idCalls[0] } });
    const id = idCalls[0] ?? '';
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

    const collections = await readCollections(root);
    const created = collections.find((collection) => collection.id === id);
    expect(created).toEqual({
      id,
      parentId: null,
      name: '夜色',
      order: 1, // 夹具根级只有 order 0 的山野合集
      withdrawn: false,
      workIds: [],
    });
    expect(written).toEqual(['content/collections.json']);
    expect(loaderCallsFor(root)).toBe(1);
  });

  it('子合集：挂在父下，order 取同级最大值 +1', async () => {
    const result = await createCollection(
      root,
      { name: '山脊细分', parentId: COLLECTION_ROOT },
      deps,
    );
    expect(result).toMatchObject({ ok: true });
    const id = idCalls[0] ?? '';

    const collections = await readCollections(root);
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

  it('parentId 不存在 → precondition: not-found path content/collections.json，索引字节不变零回调零 newId', async () => {
    const indexBefore = await readFile(join(root, 'content', 'collections.json'));
    const result = await createCollection(
      root,
      { name: '孤儿合集', parentId: MISSING_COLLECTION },
      deps,
    );
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: 'content/collections.json' },
    });
    expect(await readFile(join(root, 'content', 'collections.json'))).toEqual(indexBefore);
    expect(written).toHaveLength(0);
    expect(idCalls).toHaveLength(0);
    expect(loaderCallsFor(root)).toBeGreaterThanOrEqual(1);
  });

  it('写回索引是 canonicalJson：单行零空白、键升序、数组顺序（夹具两条规范化在前原序 + 新条目在末尾）、幸存条目完整值不变', async () => {
    const result = await createCollection(root, { name: '夜色' }, deps);
    expect(result).toMatchObject({ ok: true });
    const id = idCalls[0] ?? '';

    const text = await readFile(join(root, 'content', 'collections.json'), 'utf8');
    // canonicalJson（project-io）：对象键升序、数组保序、零空白（无换行无缩进）
    expect(text.split('\n')).toHaveLength(1);
    const after = JSON.parse(text) as CollectionRecord[];
    expect(Array.isArray(after)).toBe(true);
    // 数组顺序：夹具两条（原相对序）在前，新建条目在末尾
    expect(after.map((entry) => entry.id)).toEqual([COLLECTION_ROOT, COLLECTION_LEAF, id]);
    // 每条键集合恰为六字段全集且键升序（创建链路整表经 CollectionSchema 规范化——
    // 夹具五字段条目在此解析为 withdrawn: false，与删除片 raw 透传不同源，不混口径）
    for (const entry of after) {
      const keys = Object.keys(entry);
      expect(keys).toEqual([...keys].sort());
      expect(keys).toEqual(['id', 'name', 'order', 'parentId', 'withdrawn', 'workIds']);
    }
    // 幸存条目按 id 完整值不变（夹具值 + schema 缺省 withdrawn: false）
    expect(after.find((entry) => entry.id === COLLECTION_ROOT)).toEqual(EXPECT_ROOT_NORMALIZED);
    expect(after.find((entry) => entry.id === COLLECTION_LEAF)).toEqual(EXPECT_LEAF_NORMALIZED);
  });

  it('连续创建：同一受控 root 内两条根级合集 order 1、2（loader 替身每次新鲜读取，可见上次写入）', async () => {
    const first = await createCollection(root, { name: '街拍' }, deps);
    expect(first).toMatchObject({ ok: true });
    const firstId = idCalls[0] ?? '';
    const second = await createCollection(root, { name: '夜色' }, deps);
    expect(second).toMatchObject({ ok: true });
    const secondId = idCalls[1] ?? '';

    const collections = await readCollections(root);
    expect(collections.find((entry) => entry.id === firstId)?.order).toBe(1);
    expect(collections.find((entry) => entry.id === secondId)?.order).toBe(2);
    expect(collections.find((entry) => entry.id === COLLECTION_ROOT)?.order).toBe(0);
    // 新鲜读取证据：两次创建各触发一次 loader 替身调用（第二次看到第一次的写入）
    expect(loaderCallsFor(root)).toBe(2);
  });
});

describe('对照锚：同一双层替身之下真实版本门仍在（受控环境不软化门，loader 替身零调用）', () => {
  it('纯 v1 夹具 → createWork 仍 precondition/invalid-state path project.json，零写入零回调零 newId，loader 未被调到', async () => {
    const root = await makeControlledRoot('wc-create-algo-v1-anchor-work', false);
    try {
      const made = makeDeps();
      const worksBefore = await worksDirFileNames(root);
      const wildernessBefore = await readFile(
        join(root, 'content', 'works', `${WORK_MEMBER_01}.md`),
      );

      const result = await createWork(
        root,
        { kind: 'single', assetId: ASSET_WILDERNESS },
        made.deps,
      );
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      // 门先于 loader 的真实代码证据：替身 loader 调用计数为 0（不是替身放行了 v1）
      expect(loaderCallsFor(root)).toBe(0);
      // 文件与目录原样；回收区不创建；无通知回调；无 ID 消耗
      expect(await worksDirFileNames(root)).toEqual(worksBefore);
      expect(await readFile(join(root, 'content', 'works', `${WORK_MEMBER_01}.md`))).toEqual(
        wildernessBefore,
      );
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(made.written).toHaveLength(0);
      expect(made.idCalls).toHaveLength(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('纯 v1 夹具 → createCollection 仍 precondition/invalid-state path content/collections.json，零写入零回调零 newId，loader 未被调到', async () => {
    const root = await makeControlledRoot('wc-create-algo-v1-anchor-coll', false);
    try {
      const made = makeDeps();
      const indexBefore = await readFile(join(root, 'content', 'collections.json'));

      const result = await createCollection(root, { name: '锚点合集' }, made.deps);
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'content/collections.json' },
      });
      expect(loaderCallsFor(root)).toBe(0);
      expect(await readFile(join(root, 'content', 'collections.json'))).toEqual(indexBefore);
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(made.written).toHaveLength(0);
      expect(made.idCalls).toHaveLength(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
