/**
 * `psb content` 八个动作的命令面测试（ADR-0037 §2.3 ①–⑥⑪⑫）。
 *
 * 每条命令至少一个 happy path + 一个参数错；断言的是契约（退出码、信封、盘上状态、
 * 提交 subject），不是实现细节。写入命令的 happy path 先 `gitInit`：§7 要求写入命令
 * 默认产生 Git 记录，真项目永远有仓（`init` 总是 `git init`）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit, gitLog } from '../../../packages/git-service/src/index.js';
import { readFrontMatter } from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { copyMinimalFixture, makeDeps, removeDir } from './helpers.js';

const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';
const ASSET_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E1F';
const HOME_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';
/** 形状合法但不存在的 ULID（precondition not-found 用）。 */
const ABSENT_ID = '01JD8Q2W3X4Y5Z6A7B8C9DFFFF';

interface Envelope {
  readonly exitCode: number;
  readonly ok: boolean;
  readonly value?: Record<string, unknown>;
  readonly errorKind?: string;
  readonly diagnostics?: readonly { code: string }[];
  readonly usage?: { readonly arg: string };
  readonly precondition?: { readonly reason: string; readonly path?: string };
}

/** 跨调用递增的 ULID：同一用例里多个实体不得撞 id。 */
let idCounter = 0;
const nextId = (): string => {
  idCounter += 1;
  return `01JD8Q2W3X4Y5Z6A7B8C9DN${String(idCounter).padStart(3, '0')}`.slice(0, 26);
};

async function run(argv: string[], cwd: string): Promise<{ code: number; envelope: Envelope }> {
  const { deps, out } = makeDeps(cwd, { newId: nextId });
  const code = await main([...argv], deps);
  return { code, envelope: JSON.parse(out.join('')) as Envelope };
}

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await removeDir(dir);
  }
});

async function fixture(name: string, withGit = true): Promise<string> {
  const dir = await copyMinimalFixture(name);
  dirs.push(dir);
  if (withGit) {
    const initialized = await gitInit(dir);
    expect(initialized.ok).toBe(true);
  }
  return dir;
}

/** 往项目里写一页引用作品的页面（fixed 模块；或 follow 合集）。 */
async function addPage(dir: string, pageId: string, front: string): Promise<void> {
  await writeFile(
    join(dir, 'content', 'pages', `${pageId}.md`),
    `---\n${front}\n---\n\n正文。\n`,
    'utf8',
  );
}

describe('① content list', () => {
  it('happy：目录卡列出 work 与 page，坏文件计数为 0', async () => {
    const dir = await fixture('list-happy');
    const { code, envelope } = await run(['content', 'list', '--root', dir], dir);
    expect(code).toBe(0);
    expect(envelope.ok).toBe(true);
    const items = envelope.value?.['items'] as { id: string; kind: string; path: string }[];
    expect(items.map((item) => item.id)).toContain(WORK_ID);
    expect(items.map((item) => item.id)).toContain(HOME_PAGE_ID);
    expect(envelope.value?.['brokenCount']).toBe(0);
    expect(envelope.value?.['nextCursor']).toBeUndefined();
  });

  it('--type work 只列单图作品；--limit/--cursor 翻页且 nextCursor 到头即消失', async () => {
    const dir = await fixture('list-type');
    const filtered = await run(['content', 'list', '--root', dir, '--type', 'work'], dir);
    expect(filtered.code).toBe(0);
    const items = filtered.envelope.value?.['items'] as { kind: string }[];
    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe('work');

    const page1 = await run(['content', 'list', '--root', dir, '--limit', '1'], dir);
    expect(page1.envelope.value?.['nextCursor']).toBe('1');
    const page2 = await run(
      ['content', 'list', '--root', dir, '--limit', '1', '--cursor', '1'],
      dir,
    );
    expect(page2.code).toBe(0);
    expect(page2.envelope.value?.['nextCursor']).toBeUndefined();
  });

  it('坏文件列末尾并计数，不让好文件陪葬（容错读，不产诊断 code）', async () => {
    const dir = await fixture('list-broken');
    await writeFile(join(dir, 'content', 'works', `${ABSENT_ID}.md`), '不是 frontmatter', 'utf8');
    const { code, envelope } = await run(['content', 'list', '--root', dir], dir);
    expect(code).toBe(0);
    const broken = envelope.value?.['broken'] as { path: string; reason: string }[];
    expect(envelope.value?.['brokenCount']).toBe(1);
    expect(broken[0]?.path).toBe(`content/works/${ABSENT_ID}.md`);
    expect(typeof broken[0]?.reason).toBe('string');
  });

  it('参数错：--type 越界 → usage 退出码 2', async () => {
    const dir = await fixture('list-badtype');
    const { code, envelope } = await run(
      ['content', 'list', '--root', dir, '--type', 'photo'],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('--type');
  });

  it('参数错：--limit 超出 1–50 → usage', async () => {
    const dir = await fixture('list-badlimit');
    const { code, envelope } = await run(['content', 'list', '--root', dir, '--limit', '99'], dir);
    expect(code).toBe(2);
    expect(envelope.errorKind).toBe('usage');
  });
});

describe('② content show', () => {
  it('happy：单实体完整 JSON + 源文件路径；无引用时 referencedBy 为空', async () => {
    const dir = await fixture('show-happy');
    const { code, envelope } = await run(
      ['content', 'show', '--root', dir, '--type', 'work', '--id', WORK_ID],
      dir,
    );
    expect(code).toBe(0);
    const entity = envelope.value?.['entity'] as { id: string; title: string };
    expect(entity.id).toBe(WORK_ID);
    expect(envelope.value?.['sourcePath']).toBe(`content/works/${WORK_ID}.md`);
    expect(envelope.value?.['referencedBy']).toEqual([]);
  });

  it('被页面 fixed 引用时 referencedBy 给出 pageId 与 moduleIndex', async () => {
    const dir = await fixture('show-referenced');
    await addPage(
      dir,
      ABSENT_ID,
      [
        `id: ${ABSENT_ID}`,
        'kind: gallery',
        'parentId: null',
        'title: 引用页',
        'intro: {}',
        'modules:',
        '  - type: gallery',
        '    title: 固定',
        '    source:',
        '      mode: fixed',
        `      workIds: [${WORK_ID}]`,
        'inNavigation: false',
        'order: 9',
        'withdrawn: false',
      ].join('\n'),
    );
    const { code, envelope } = await run(
      ['content', 'show', '--root', dir, '--type', 'work', '--id', WORK_ID],
      dir,
    );
    expect(code).toBe(0);
    expect(envelope.value?.['referencedBy']).toEqual([{ pageId: ABSENT_ID, moduleIndex: 0 }]);
  });

  it('参数错：--id 缺失或形状非法 → usage 退出码 2', async () => {
    const dir = await fixture('show-missing-id');
    const missing = await run(['content', 'show', '--root', dir, '--type', 'work'], dir);
    expect(missing.code).toBe(2);
    expect(missing.envelope.usage?.arg).toBe('--id');

    const malformed = await run(
      ['content', 'show', '--root', dir, '--type', 'work', '--id', 'not-a-ulid'],
      dir,
    );
    expect(malformed.code).toBe(2);
    expect(malformed.envelope.errorKind).toBe('usage');
  });

  it('id 不存在 → precondition not-found 退出码 2', async () => {
    const dir = await fixture('show-notfound');
    const { code, envelope } = await run(
      ['content', 'show', '--root', dir, '--type', 'collection', '--id', ABSENT_ID],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.precondition?.reason).toBe('not-found');
  });
});

describe('③ content work create', () => {
  it('happy：单素材建 single 骨架并进合集 workIds，恰好一笔提交', async () => {
    const dir = await fixture('work-create', true);
    const collection = await run(['content', 'collection', 'create', '--root', dir], dir);
    expect(collection.code).toBe(0);
    const collectionId = String(collection.envelope.value?.['id']);

    const { code, envelope } = await run(
      [
        'content',
        'work',
        'create',
        '--root',
        dir,
        '--collection',
        collectionId,
        '--assets',
        ASSET_ID,
      ],
      dir,
    );
    expect(code).toBe(0);
    const id = String(envelope.value?.['id']);
    expect(envelope.value?.['path']).toBe(`content/works/${id}.md`);
    expect(existsSync(join(dir, 'content', 'works', `${id}.md`))).toBe(true);

    const collections = JSON.parse(
      readFileSync(join(dir, 'content', 'collections.json'), 'utf8'),
    ) as { id: string; workIds: string[] }[];
    expect(collections[0]?.workIds).toContain(id);

    const front = readFrontMatter(
      readFileSync(join(dir, 'content', 'works', `${id}.md`), 'utf8'),
    ) as Record<string, unknown>;
    expect(front['kind']).toBe('single');
    expect(front['title']).toBe('未命名作品');

    const log = await gitLog(dir, { limit: 5 });
    expect(log.ok && log.value.length === 2).toBe(true); // collection create + work create
    const subjects = (log.ok ? log.value : []).map((entry) => entry.summary);
    expect(subjects.some((s) => s.startsWith(`psb content work create: ${id}`))).toBe(true);
    // 全量并行下这条要起 10 个 git 子进程（2×status/add/commit/rev-parse + init + log），
    // Windows 上偶发越过默认 5s（2026-10-21 手记追记有计时）：只放宽时限，断言原样。
  }, 15_000);

  it('happy：多个素材按参数顺序建 series', async () => {
    const dir = await fixture('work-create-series');
    const collection = await run(['content', 'collection', 'create', '--root', dir], dir);
    const collectionId = String(collection.envelope.value?.['id']);
    const { code, envelope } = await run(
      [
        'content',
        'work',
        'create',
        '--root',
        dir,
        '--collection',
        collectionId,
        '--assets',
        `${ASSET_ID},${ASSET_ID}`,
      ],
      dir,
    );
    expect(code).toBe(0);
    const id = String(envelope.value?.['id']);
    const front = readFrontMatter(
      readFileSync(join(dir, 'content', 'works', `${id}.md`), 'utf8'),
    ) as Record<string, unknown>;
    expect(front['kind']).toBe('series');
    expect(front['members']).toEqual([ASSET_ID, ASSET_ID]);
  });

  it('参数错：缺 --assets → usage；素材不存在 → precondition not-found', async () => {
    const dir = await fixture('work-create-bad');
    const collection = await run(['content', 'collection', 'create', '--root', dir], dir);
    const collectionId = String(collection.envelope.value?.['id']);

    const noAssets = await run(
      ['content', 'work', 'create', '--root', dir, '--collection', collectionId],
      dir,
    );
    expect(noAssets.code).toBe(2);
    expect(noAssets.envelope.errorKind).toBe('usage');
    expect(noAssets.envelope.usage?.arg).toBe('--assets');

    const ghostAsset = await run(
      [
        'content',
        'work',
        'create',
        '--root',
        dir,
        '--collection',
        collectionId,
        '--assets',
        ABSENT_ID,
      ],
      dir,
    );
    expect(ghostAsset.code).toBe(2);
    expect(ghostAsset.envelope.precondition?.reason).toBe('not-found');
  });

  it('合集不存在 → precondition not-found 退出码 2', async () => {
    const dir = await fixture('work-create-nocollection');
    const { code, envelope } = await run(
      ['content', 'work', 'create', '--root', dir, '--collection', ABSENT_ID, '--assets', ASSET_ID],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.precondition?.reason).toBe('not-found');
  });
});

describe('④ content work delete', () => {
  it('happy：移入回收区 + manifest 追加 + 恰好一笔 subject 带标题的提交', async () => {
    const dir = await fixture('work-delete', true);
    const { code, envelope } = await run(
      ['content', 'work', 'delete', '--root', dir, '--id', WORK_ID],
      dir,
    );
    expect(code).toBe(0);
    const trashPath = String(envelope.value?.['trashPath']);
    expect(trashPath).toBe(`.trash/content/works/${WORK_ID}.md`);
    expect(existsSync(join(dir, 'content', 'works', `${WORK_ID}.md`))).toBe(false);
    expect(existsSync(join(dir, '.trash', 'content', 'works', `${WORK_ID}.md`))).toBe(true);

    const manifest = JSON.parse(readFileSync(join(dir, '.trash', 'manifest.json'), 'utf8')) as {
      kind: string;
      id: string;
      commit: string;
    }[];
    expect(manifest).toHaveLength(1);
    expect(manifest[0]?.id).toBe(WORK_ID);
    expect(manifest[0]?.commit).not.toBe('');

    const log = await gitLog(dir, { limit: 5 });
    const subjects = (log.ok ? log.value : []).map((entry) => entry.summary);
    expect(subjects.some((s) => s.startsWith('psb content work delete: 第一张照片'))).toBe(true);
  });

  it('被页面引用时拒绝：退出码 1，diagnostics 用既有 work.missing，文件不动', async () => {
    const dir = await fixture('work-delete-blocked');
    await addPage(
      dir,
      ABSENT_ID,
      [
        `id: ${ABSENT_ID}`,
        'kind: gallery',
        'parentId: null',
        'title: 引用页',
        'intro: {}',
        'modules:',
        '  - type: gallery',
        '    title: 固定',
        '    source:',
        '      mode: fixed',
        `      workIds: [${WORK_ID}]`,
        'inNavigation: false',
        'order: 9',
        'withdrawn: false',
      ].join('\n'),
    );
    const { code, envelope } = await run(
      ['content', 'work', 'delete', '--root', dir, '--id', WORK_ID],
      dir,
    );
    expect(code).toBe(1);
    expect(envelope.errorKind).toBe('diagnostics');
    expect(envelope.diagnostics?.map((d) => d.code)).toEqual(['work.missing']);
    expect(existsSync(join(dir, 'content', 'works', `${WORK_ID}.md`))).toBe(true);
  });

  it('参数错：缺 --id → usage；id 不存在 → precondition not-found', async () => {
    const dir = await fixture('work-delete-bad');
    const missing = await run(['content', 'work', 'delete', '--root', dir], dir);
    expect(missing.code).toBe(2);
    expect(missing.envelope.usage?.arg).toBe('--id');

    const ghost = await run(['content', 'work', 'delete', '--root', dir, '--id', ABSENT_ID], dir);
    expect(ghost.code).toBe(2);
    expect(ghost.envelope.precondition?.reason).toBe('not-found');
  });
});

describe('⑤ content collection create', () => {
  it('happy：缺省名「未命名合集」，--parent 落 parentId', async () => {
    const dir = await fixture('collection-create');
    const root = await run(['content', 'collection', 'create', '--root', dir], dir);
    expect(root.code).toBe(0);
    const rootId = String(root.envelope.value?.['id']);
    expect(root.envelope.value?.['parentId']).toBeNull();
    expect(root.envelope.value?.['path']).toBe('content/collections.json');

    const child = await run(
      ['content', 'collection', 'create', '--root', dir, '--parent', rootId],
      dir,
    );
    expect(child.code).toBe(0);
    const collections = JSON.parse(
      readFileSync(join(dir, 'content', 'collections.json'), 'utf8'),
    ) as { id: string; name: string; parentId: string | null }[];
    expect(collections).toHaveLength(2);
    expect(collections[0]?.name).toBe('未命名合集');
    expect(collections[1]?.parentId).toBe(rootId);
  });

  it('参数错：--parent 形状非法 → usage；父不存在 → precondition not-found', async () => {
    const dir = await fixture('collection-create-bad');
    const malformed = await run(
      ['content', 'collection', 'create', '--root', dir, '--parent', 'oops'],
      dir,
    );
    expect(malformed.code).toBe(2);
    expect(malformed.envelope.errorKind).toBe('usage');

    const ghost = await run(
      ['content', 'collection', 'create', '--root', dir, '--parent', ABSENT_ID],
      dir,
    );
    expect(ghost.code).toBe(2);
    expect(ghost.envelope.precondition?.reason).toBe('not-found');
  });
});

describe('⑥ content collection delete', () => {
  it('happy：单实体快照落回收区，成员作品原地保留，manifest 追加', async () => {
    const dir = await fixture('collection-delete');
    const created = await run(['content', 'collection', 'create', '--root', dir], dir);
    const collectionId = String(created.envelope.value?.['id']);
    await run(
      [
        'content',
        'work',
        'create',
        '--root',
        dir,
        '--collection',
        collectionId,
        '--assets',
        ASSET_ID,
      ],
      dir,
    );

    const { code, envelope } = await run(
      ['content', 'collection', 'delete', '--root', dir, '--id', collectionId],
      dir,
    );
    expect(code).toBe(0);
    expect(envelope.value?.['trashPath']).toBe(`.trash/content/collections/${collectionId}.json`);
    expect(envelope.value?.['name']).toBe('未命名合集');
    const detached = envelope.value?.['detached'] as string[];
    expect(detached.length).toBe(1);

    const collections = JSON.parse(
      readFileSync(join(dir, 'content', 'collections.json'), 'utf8'),
    ) as unknown[];
    expect(collections).toHaveLength(0);
    // 成员作品原地保留（脱管，不级联）。
    expect(existsSync(join(dir, 'content', 'works', `${detached[0]}.md`))).toBe(true);
    expect(existsSync(join(dir, '.trash', 'content', 'collections', `${collectionId}.json`))).toBe(
      true,
    );
  });

  it('有子合集时拒绝：退出码 1 + collection.has_children（params.ids 即牵连清单）', async () => {
    const dir = await fixture('collection-delete-children');
    const root = await run(['content', 'collection', 'create', '--root', dir], dir);
    const rootId = String(root.envelope.value?.['id']);
    await run(['content', 'collection', 'create', '--root', dir, '--parent', rootId], dir);

    const { code, envelope } = await run(
      ['content', 'collection', 'delete', '--root', dir, '--id', rootId],
      dir,
    );
    expect(code).toBe(1);
    expect(envelope.diagnostics?.map((d) => d.code)).toEqual(['collection.has_children']);
  });

  it('被 follow 模块引用时拒绝：退出码 1 + collection.delete_blocked_by_page', async () => {
    const dir = await fixture('collection-delete-follow');
    const created = await run(['content', 'collection', 'create', '--root', dir], dir);
    const collectionId = String(created.envelope.value?.['id']);
    await addPage(
      dir,
      ABSENT_ID,
      [
        `id: ${ABSENT_ID}`,
        'kind: gallery',
        'parentId: null',
        'title: 跟随页',
        'intro: {}',
        'modules:',
        '  - type: gallery',
        '    title: 跟随',
        '    source:',
        '      mode: follow',
        `      collectionId: ${collectionId}`,
        '      includeDescendants: false',
        'inNavigation: false',
        'order: 9',
        'withdrawn: false',
      ].join('\n'),
    );

    const { code, envelope } = await run(
      ['content', 'collection', 'delete', '--root', dir, '--id', collectionId],
      dir,
    );
    expect(code).toBe(1);
    expect(envelope.diagnostics?.map((d) => d.code)).toEqual(['collection.delete_blocked_by_page']);
  });

  it('参数错：缺 --id → usage 退出码 2', async () => {
    const dir = await fixture('collection-delete-bad');
    const { code, envelope } = await run(['content', 'collection', 'delete', '--root', dir], dir);
    expect(code).toBe(2);
    expect(envelope.usage?.arg).toBe('--id');
  });
});

describe('⑪⑫ content hide / restore', () => {
  it('happy：页面撤下置 withdrawn=true、文件保留；取回翻回 false', async () => {
    const dir = await fixture('hide-restore');
    await addPage(
      dir,
      ABSENT_ID,
      [
        `id: ${ABSENT_ID}`,
        'kind: custom',
        'parentId: null',
        'title: 临时页',
        'intro: {}',
        'modules: []',
        'inNavigation: false',
        'order: 9',
        'withdrawn: false',
      ].join('\n'),
    );

    const hidden = await run(
      ['content', 'hide', '--root', dir, '--type', 'page', '--id', ABSENT_ID],
      dir,
    );
    expect(hidden.code).toBe(0);
    expect(hidden.envelope.value?.['status']).toBe('hidden');
    const hiddenFront = readFrontMatter(
      readFileSync(join(dir, 'content', 'pages', `${ABSENT_ID}.md`), 'utf8'),
    ) as Record<string, unknown>;
    expect(hiddenFront['withdrawn']).toBe(true);

    const restored = await run(
      ['content', 'restore', '--root', dir, '--type', 'page', '--id', ABSENT_ID],
      dir,
    );
    expect(restored.code).toBe(0);
    expect(restored.envelope.value?.['status']).toBe('normal');
    const restoredFront = readFrontMatter(
      readFileSync(join(dir, 'content', 'pages', `${ABSENT_ID}.md`), 'utf8'),
    ) as Record<string, unknown>;
    expect(restoredFront['withdrawn']).toBe(false);
  });

  it('首页不可撤下：usage 退出码 2（同 publish 首页不可排除口径）', async () => {
    const dir = await fixture('hide-home');
    const { code, envelope } = await run(
      ['content', 'hide', '--root', dir, '--type', 'page', '--id', HOME_PAGE_ID],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('--id');
  });

  it('happy：作品撤下置 withdrawn=true、文件保留、目录卡转 withdrawn；取回翻回 false', async () => {
    const dir = await fixture('hide-work-happy');

    const hidden = await run(
      ['content', 'hide', '--root', dir, '--type', 'work', '--id', WORK_ID],
      dir,
    );
    expect(hidden.code).toBe(0);
    expect(hidden.envelope.value).toEqual({ id: WORK_ID, type: 'work', status: 'hidden' });
    const hiddenFront = readFrontMatter(
      readFileSync(join(dir, 'content', 'works', `${WORK_ID}.md`), 'utf8'),
    ) as Record<string, unknown>;
    expect(hiddenFront['withdrawn']).toBe(true);
    expect(existsSync(join(dir, 'content', 'works', `${WORK_ID}.md`))).toBe(true);

    const listed = await run(['content', 'list', '--root', dir, '--type', 'work'], dir);
    expect(listed.code).toBe(0);
    const items = listed.envelope.value?.['items'] as { id: string; status: string }[];
    expect(items.find((item) => item.id === WORK_ID)?.status).toBe('withdrawn');

    const restored = await run(
      ['content', 'restore', '--root', dir, '--type', 'work', '--id', WORK_ID],
      dir,
    );
    expect(restored.code).toBe(0);
    expect(restored.envelope.value).toEqual({ id: WORK_ID, type: 'work', status: 'normal' });
    const restoredFront = readFrontMatter(
      readFileSync(join(dir, 'content', 'works', `${WORK_ID}.md`), 'utf8'),
    ) as Record<string, unknown>;
    expect(restoredFront['withdrawn']).toBe(false);
  }, 15_000);

  it('happy：合集撤下翻 collections.json 条目的 withdrawn；取回翻回 false', async () => {
    const dir = await fixture('hide-collection-happy');
    const created = await run(['content', 'collection', 'create', '--root', dir], dir);
    expect(created.code).toBe(0);
    const collectionId = String(created.envelope.value?.['id']);

    const hidden = await run(
      ['content', 'hide', '--root', dir, '--type', 'collection', '--id', collectionId],
      dir,
    );
    expect(hidden.code).toBe(0);
    expect(hidden.envelope.value).toEqual({
      id: collectionId,
      type: 'collection',
      status: 'hidden',
    });
    let entries = JSON.parse(readFileSync(join(dir, 'content', 'collections.json'), 'utf8')) as {
      id: string;
      withdrawn?: boolean;
    }[];
    expect(entries.find((entry) => entry.id === collectionId)?.withdrawn).toBe(true);

    const restored = await run(
      ['content', 'restore', '--root', dir, '--type', 'collection', '--id', collectionId],
      dir,
    );
    expect(restored.code).toBe(0);
    expect(restored.envelope.value).toEqual({
      id: collectionId,
      type: 'collection',
      status: 'normal',
    });
    entries = JSON.parse(readFileSync(join(dir, 'content', 'collections.json'), 'utf8')) as {
      id: string;
      withdrawn?: boolean;
    }[];
    expect(entries.find((entry) => entry.id === collectionId)?.withdrawn).toBe(false);
  }, 15_000);

  it('参数错：work / collection 的 id 不存在 → precondition not-found 退出码 2', async () => {
    const dir = await fixture('hide-work-ghost');
    const ghostWork = await run(
      ['content', 'hide', '--root', dir, '--type', 'work', '--id', ABSENT_ID],
      dir,
    );
    expect(ghostWork.code).toBe(2);
    expect(ghostWork.envelope.precondition?.reason).toBe('not-found');
    expect(ghostWork.envelope.precondition?.['path']).toBe(`content/works/${ABSENT_ID}.md`);

    const ghostCollection = await run(
      ['content', 'restore', '--root', dir, '--type', 'collection', '--id', ABSENT_ID],
      dir,
    );
    expect(ghostCollection.code).toBe(2);
    expect(ghostCollection.envelope.precondition?.reason).toBe('not-found');
  });

  it('参数错：缺 --id → usage 退出码 2（work / collection 同口径）', async () => {
    const dir = await fixture('hide-work-missing-id');
    const missingWork = await run(['content', 'hide', '--root', dir, '--type', 'work'], dir);
    expect(missingWork.code).toBe(2);
    expect(missingWork.envelope.usage?.arg).toBe('--id');

    const missingCollection = await run(
      ['content', 'restore', '--root', dir, '--type', 'collection'],
      dir,
    );
    expect(missingCollection.code).toBe(2);
    expect(missingCollection.envelope.usage?.arg).toBe('--id');
  });

  it('参数错：--type 越界 / 缺 --id → usage 退出码 2；页面不存在 → not-found', async () => {
    const dir = await fixture('hide-bad');
    const badType = await run(
      ['content', 'hide', '--root', dir, '--type', 'series', '--id', WORK_ID],
      dir,
    );
    expect(badType.code).toBe(2);
    expect(badType.envelope.usage?.arg).toBe('--type');

    const missingId = await run(['content', 'restore', '--root', dir, '--type', 'page'], dir);
    expect(missingId.code).toBe(2);
    expect(missingId.envelope.usage?.arg).toBe('--id');

    const ghostPage = await run(
      ['content', 'hide', '--root', dir, '--type', 'page', '--id', ABSENT_ID],
      dir,
    );
    expect(ghostPage.code).toBe(2);
    expect(ghostPage.envelope.precondition?.reason).toBe('not-found');
  });
});
