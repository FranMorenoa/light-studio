/**
 * 撤下 / 取回状态层扩展到作品与合集的单测（ADR-0041 §2.2）。
 *
 * 口径与 `trash.test.ts` 的 `setPageWithdrawn` 用例一致：文件名、路径形状都从包里取
 * （`collectionsFilePath` 等），期望值用字面量写死；正文与条目其余字段不得因翻转丢失。
 */

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  canonicalJson,
  collectionsFilePath,
  readFrontMatter,
  setCollectionWithdrawn,
  setWorkWithdrawn,
  writeFrontMatter,
} from '../../../packages/project-io/src/index.js';
import { ULID, ULID_ALT, makeTempDir, removeTempDir, writeSampleProject } from './helpers.js';

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await removeTempDir(dir);
  }
});

/** 作品 id（合法 Crockford ULID）。 */
const WORK_ID = '01J9Z6Q8V3XK2M4N5P7R9T1W3X';
/** 合集 id。 */
const COLLECTION_ID = '01J9Z6Q8V3XK2M4N5P7R9T1W4X';

async function makeRoot(name: string): Promise<string> {
  const root = await makeTempDir(`withdrawn-${name}`, dirs);
  await writeSampleProject(root);
  return root;
}

async function seedWork(root: string, front: Record<string, unknown>, body = ''): Promise<void> {
  await mkdir(join(root, 'content', 'works'), { recursive: true });
  await writeFile(
    join(root, 'content', 'works', `${String(front['id'])}.md`),
    writeFrontMatter(front, body),
    'utf8',
  );
}

async function seedCollections(root: string, entries: readonly unknown[]): Promise<void> {
  await mkdir(join(root, 'content'), { recursive: true });
  await writeFile(collectionsFilePath(root), canonicalJson([...entries]), 'utf8');
}

function workFront(id: string): Record<string, unknown> {
  return {
    id,
    kind: 'single',
    title: '晨光',
    text: {},
    customFields: [],
    createdAt: '2026-10-21T00:00:00.000Z',
    assetId: ULID,
  };
}

describe('setWorkWithdrawn（ADR-0041 §2.2：作品撤下/取回状态层）', () => {
  it('撤下 → withdrawn=true、文件与正文保留；取回 → 置回 false', async () => {
    const root = await makeRoot('work');
    await seedWork(root, workFront(WORK_ID), '\n正文一字不动。\n');
    const file = join(root, 'content', 'works', `${WORK_ID}.md`);

    const hidden = await setWorkWithdrawn(root, WORK_ID, true);
    expect(hidden).toEqual({ ok: true, withdrawn: true });
    expect(existsSync(file), '撤下后文件必须保留').toBe(true);
    const text = await readFile(file, 'utf8');
    const front = readFrontMatter(text);
    expect((front as Record<string, unknown>)['withdrawn']).toBe(true);
    expect((front as Record<string, unknown>)['title']).toBe('晨光');
    expect(text).toContain('正文一字不动。');

    const restored = await setWorkWithdrawn(root, WORK_ID, false);
    expect(restored).toEqual({ ok: true, withdrawn: false });
    const frontAfter = readFrontMatter(await readFile(file, 'utf8'));
    expect((frontAfter as Record<string, unknown>)['withdrawn']).toBe(false);
  });

  it('非法 id 与不存在的作品 → not-found；frontmatter 损坏 → 拒绝翻转', async () => {
    const root = await makeRoot('work-blocked');

    const badId = await setWorkWithdrawn(root, 'not-a-ulid', true);
    expect(badId.ok).toBe(false);
    if (!badId.ok) {
      expect(badId.reason).toBe('not-found');
      expect(badId.path).toBe('');
    }

    const missing = await setWorkWithdrawn(root, WORK_ID, true);
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.reason).toBe('not-found');
      expect(missing.path).toBe(`content/works/${WORK_ID}.md`);
    }

    await seedWork(root, workFront(WORK_ID));
    await writeFile(
      join(root, 'content', 'works', `${WORK_ID}.md`),
      '没有 frontmatter 的正文',
      'utf8',
    );
    const broken = await setWorkWithdrawn(root, WORK_ID, true);
    expect(broken.ok).toBe(false);
    if (!broken.ok) {
      expect(broken.reason).toBe('unreadable');
    }
  });
});

describe('setCollectionWithdrawn（ADR-0041 §2.2：合集撤下/取回状态层）', () => {
  it('撤下 → 条目 withdrawn=true、其余字段原样；取回 → 置回 false', async () => {
    const root = await makeRoot('collection');
    const entry = {
      id: COLLECTION_ID,
      parentId: null,
      name: '旅行',
      order: 3,
      workIds: [ULID, ULID_ALT],
    };
    await seedCollections(root, [entry]);

    const hidden = await setCollectionWithdrawn(root, COLLECTION_ID, true);
    expect(hidden).toEqual({ ok: true, withdrawn: true });
    const parsed: unknown = JSON.parse(await readFile(collectionsFilePath(root), 'utf8'));
    expect(Array.isArray(parsed)).toBe(true);
    const list = parsed as Record<string, unknown>[];
    expect(list).toHaveLength(1);
    const after = list[0] ?? {};
    expect(after['withdrawn']).toBe(true);
    expect(after['name']).toBe('旅行');
    expect(after['order']).toBe(3);
    expect(after['workIds']).toEqual([ULID, ULID_ALT]);

    const restored = await setCollectionWithdrawn(root, COLLECTION_ID, false);
    expect(restored).toEqual({ ok: true, withdrawn: false });
    const restoredList = JSON.parse(await readFile(collectionsFilePath(root), 'utf8')) as Record<
      string,
      unknown
    >[];
    expect((restoredList[0] ?? {})['withdrawn']).toBe(false);
  });

  it('非法 id / 文件缺失 / 条目不在表里 → not-found；JSON 损坏与非数组 → unreadable', async () => {
    const root = await makeRoot('collection-blocked');

    const badId = await setCollectionWithdrawn(root, 'short', true);
    expect(badId.ok).toBe(false);
    if (!badId.ok) {
      expect(badId.reason).toBe('not-found');
    }

    const missingFile = await setCollectionWithdrawn(root, COLLECTION_ID, true);
    expect(missingFile.ok).toBe(false);
    if (!missingFile.ok) {
      expect(missingFile.reason).toBe('not-found');
      expect(missingFile.path).toBe('content/collections.json');
    }

    await seedCollections(root, [
      { id: ULID_ALT, parentId: null, name: '别的', order: 0, workIds: [] },
    ]);
    const absent = await setCollectionWithdrawn(root, COLLECTION_ID, true);
    expect(absent.ok).toBe(false);
    if (!absent.ok) {
      expect(absent.reason).toBe('not-found');
    }

    await writeFile(collectionsFilePath(root), '{broken', 'utf8');
    const corrupt = await setCollectionWithdrawn(root, COLLECTION_ID, true);
    expect(corrupt.ok).toBe(false);
    if (!corrupt.ok) {
      expect(corrupt.reason).toBe('unreadable');
    }

    await writeFile(collectionsFilePath(root), '{"id":"not-an-array"}', 'utf8');
    const notArray = await setCollectionWithdrawn(root, COLLECTION_ID, true);
    expect(notArray.ok).toBe(false);
    if (!notArray.ok) {
      expect(notArray.reason).toBe('unreadable');
    }
  });
});
