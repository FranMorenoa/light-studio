/**
 * `psb link set` 四模式的命令面测试（ADR-0037 §2.3 ⑦⑧⑨⑩）。
 *
 * typical 夹具有现成的合集父子与多模块页面（零诊断）；minimal 夹具有单条导航项。
 * 断言契约：before/after 对照、退出码（槽位冲突 2 而不是 1，ADR-0037 §2.4.3 注记）、
 * 盘上文件的真实变化。
 */

import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit } from '../../../packages/git-service/src/index.js';
import { readFrontMatter } from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { copyMinimalFixture, copyTypicalFixture, makeDeps, removeDir } from './helpers.js';

const C_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const C_CHILD = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
const W1 = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const P_HOME = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
const MIN_HOME = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';
const NEW_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DAAAA';
const ABSENT_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DBBBB';

interface Envelope {
  readonly exitCode: number;
  readonly ok: boolean;
  readonly value?: Record<string, unknown>;
  readonly errorKind?: string;
  readonly usage?: { readonly arg: string };
  readonly precondition?: { readonly reason: string };
}

async function run(argv: string[], cwd: string): Promise<{ code: number; envelope: Envelope }> {
  const { deps, out } = makeDeps(cwd);
  const code = await main([...argv], deps);
  return { code, envelope: JSON.parse(out.join('')) as Envelope };
}

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await removeDir(dir);
  }
});

async function typical(name: string): Promise<string> {
  const dir = await copyTypicalFixture(name);
  dirs.push(dir);
  // 写入命令默认产生 Git 记录（§7），happy path 必须有仓才能收尾。
  const initialized = await gitInit(dir);
  expect(initialized.ok).toBe(true);
  return dir;
}

async function minimal(name: string): Promise<string> {
  const dir = await copyMinimalFixture(name);
  dirs.push(dir);
  const initialized = await gitInit(dir);
  expect(initialized.ok).toBe(true);
  return dir;
}

describe('⑦ link set --work（挪成员关系）', () => {
  it('happy：从原合集移出、挪入目标合集，value 给 before/after 对照', async () => {
    const dir = await typical('link-work');
    const { code, envelope } = await run(
      ['link', 'set', '--root', dir, '--work', W1, '--collection', C_CHILD],
      dir,
    );
    expect(code).toBe(0);
    expect(envelope.value?.['before']).toEqual({ collectionIds: [C_ROOT] });
    expect(envelope.value?.['after']).toEqual({ collectionIds: [C_CHILD] });

    const collections = JSON.parse(
      readFileSync(join(dir, 'content', 'collections.json'), 'utf8'),
    ) as { id: string; workIds: string[] }[];
    const root = collections.find((entry) => entry.id === C_ROOT);
    const child = collections.find((entry) => entry.id === C_CHILD);
    expect(root?.workIds).not.toContain(W1);
    expect(child?.workIds).toContain(W1);
  });

  it('参数错：缺 --collection → usage；--work 模式带 --parent → usage', async () => {
    const dir = await typical('link-work-bad');
    const missing = await run(['link', 'set', '--root', dir, '--work', W1], dir);
    expect(missing.code).toBe(2);
    expect(missing.envelope.usage?.arg).toBe('--collection');

    const forbidden = await run(
      ['link', 'set', '--root', dir, '--work', W1, '--collection', C_CHILD, '--parent', C_ROOT],
      dir,
    );
    expect(forbidden.code).toBe(2);
    expect(forbidden.envelope.usage?.arg).toBe('--parent');
  });
});

describe('⑧ link set --collection（换父子关系）', () => {
  it('happy：省略 --parent = 提到最外层（parentId: null）', async () => {
    const dir = await typical('link-collection-root');
    const { code, envelope } = await run(
      ['link', 'set', '--root', dir, '--collection', C_CHILD],
      dir,
    );
    expect(code).toBe(0);
    expect(envelope.value?.['before']).toEqual({ collectionId: C_CHILD, parentId: C_ROOT });
    expect(envelope.value?.['after']).toEqual({ collectionId: C_CHILD, parentId: null });

    const collections = JSON.parse(
      readFileSync(join(dir, 'content', 'collections.json'), 'utf8'),
    ) as { id: string; parentId: string | null }[];
    expect(collections.find((entry) => entry.id === C_CHILD)?.parentId).toBeNull();
  });

  it('happy：--parent 换回父合集', async () => {
    const dir = await typical('link-collection-parent');
    const { code } = await run(
      ['link', 'set', '--root', dir, '--collection', C_CHILD, '--parent', C_ROOT],
      dir,
    );
    expect(code).toBe(0);
  });

  it('成环拒绝：把父挪到自己子合集名下 → parent-cycle 退出码 2', async () => {
    const dir = await typical('link-collection-cycle');
    const { code, envelope } = await run(
      ['link', 'set', '--root', dir, '--collection', C_ROOT, '--parent', C_CHILD],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.precondition?.reason).toBe('parent-cycle');
  });

  it('参数错：--parent 不存在 → invalid-parent；形状非法 → usage', async () => {
    const dir = await typical('link-collection-bad');
    const ghost = await run(
      [
        'link',
        'set',
        '--root',
        dir,
        '--collection',
        C_CHILD,
        '--parent',
        '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ',
      ],
      dir,
    );
    expect(ghost.code).toBe(2);
    expect(ghost.envelope.precondition?.reason).toBe('invalid-parent');

    const malformed = await run(
      ['link', 'set', '--root', dir, '--collection', C_CHILD, '--parent', 'nope'],
      dir,
    );
    expect(malformed.code).toBe(2);
    expect(malformed.envelope.errorKind).toBe('usage');
  });
});

describe('⑨ link set --nav（导航槽）', () => {
  /** minimal 夹具只有首页一页；导航测试统一先补一页游离页面。 */
  async function addSparePage(dir: string, pageId: string): Promise<void> {
    await writeFile(
      join(dir, 'content', 'pages', `${pageId}.md`),
      [
        '---',
        `id: ${pageId}`,
        'kind: custom',
        'parentId: null',
        'title: 新页',
        'intro: {}',
        'modules: []',
        'inNavigation: false',
        'order: 9',
        'withdrawn: false',
        '---',
        '',
        '正文。',
        '',
      ].join('\n'),
      'utf8',
    );
  }

  it('happy：空槽插入，导航数组顺序即槽位', async () => {
    const dir = await minimal('link-nav');
    await addSparePage(dir, NEW_PAGE);
    const { code, envelope } = await run(
      ['link', 'set', '--root', dir, '--nav', '--page', NEW_PAGE, '--slot', '2'],
      dir,
    );
    expect(code).toBe(0);
    expect(envelope.value?.['before']).toEqual({ pageIds: [MIN_HOME] });
    expect(envelope.value?.['after']).toEqual({ pageIds: [MIN_HOME, NEW_PAGE] });

    const project = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')) as {
      navigation: { pageId: string }[];
    };
    expect(project.navigation.map((item) => item.pageId)).toEqual([MIN_HOME, NEW_PAGE]);
  });

  it('冲突拒绝：槽位已被占 / 该页已在导航 → nav-slot-occupied 退出码 2', async () => {
    const dir = await minimal('link-nav-conflict');
    await addSparePage(dir, NEW_PAGE);
    const occupied = await run(
      ['link', 'set', '--root', dir, '--nav', '--page', NEW_PAGE, '--slot', '1'],
      dir,
    );
    expect(occupied.code).toBe(2);
    expect(occupied.envelope.precondition?.reason).toBe('nav-slot-occupied');

    const alreadyIn = await run(
      ['link', 'set', '--root', dir, '--nav', '--page', MIN_HOME, '--slot', '2'],
      dir,
    );
    expect(alreadyIn.code).toBe(2);
    expect(alreadyIn.envelope.precondition?.reason).toBe('nav-slot-occupied');
  });

  it('参数错：槽位越界 → usage；缺 --slot → usage；页面不存在 → not-found', async () => {
    const dir = await minimal('link-nav-bad');
    await addSparePage(dir, NEW_PAGE);
    const outOfRange = await run(
      ['link', 'set', '--root', dir, '--nav', '--page', NEW_PAGE, '--slot', '3'],
      dir,
    );
    expect(outOfRange.code).toBe(2);
    expect(outOfRange.envelope.usage?.arg).toBe('--slot');

    const missingSlot = await run(['link', 'set', '--root', dir, '--nav', '--page', NEW_PAGE], dir);
    expect(missingSlot.code).toBe(2);
    expect(missingSlot.envelope.usage?.arg).toBe('--slot');

    const ghostPage = await run(
      ['link', 'set', '--root', dir, '--nav', '--page', ABSENT_PAGE, '--slot', '1'],
      dir,
    );
    expect(ghostPage.code).toBe(2);
    expect(ghostPage.envelope.precondition?.reason).toBe('not-found');
  });
});

describe('⑩ link set --page（模块取材与顺序）', () => {
  it('happy：--modules 文件逐项替换带 source 模块的 source，catalog 不动', async () => {
    const dir = await typical('link-page');
    const modulesFile = join(dir, '..', 'link-page-modules.json');
    await writeFile(
      modulesFile,
      JSON.stringify([
        { source: { mode: 'fixed', workIds: [W1] } },
        { source: { mode: 'follow', collectionId: C_CHILD, includeDescendants: false } },
      ]),
      'utf8',
    );
    const { code, envelope } = await run(
      ['link', 'set', '--root', dir, '--page', P_HOME, '--modules', modulesFile],
      dir,
    );
    expect(code).toBe(0);
    const after = envelope.value?.['after'] as { type: string; source: Record<string, unknown> }[];
    expect(after).toHaveLength(2);
    expect(after[0]?.source).toEqual({ mode: 'fixed', workIds: [W1] });
    expect(after[1]?.source).toEqual({
      mode: 'follow',
      collectionId: C_CHILD,
      includeDescendants: false,
    });

    const front = readFrontMatter(
      readFileSync(join(dir, 'content', 'pages', `${P_HOME}.md`), 'utf8'),
    ) as { modules: { type: string; source?: Record<string, unknown> }[] };
    // catalog（第 0 个模块）原样保留。
    expect(front.modules[0]?.type).toBe('catalog');
    expect(front.modules[1]?.source).toEqual({ mode: 'fixed', workIds: [W1] });
    expect(front.modules[2]?.source).toEqual({
      mode: 'follow',
      collectionId: C_CHILD,
      includeDescendants: false,
    });
  });

  it('参数错：条目带多余键 / 长度不符 / 文件不可读 → usage 退出码 2', async () => {
    const dir = await typical('link-page-bad');
    const extraKey = join(dir, '..', 'link-extra-key.json');
    await writeFile(
      extraKey,
      JSON.stringify([
        { source: { mode: 'fixed', workIds: [W1] }, title: '多出来的键' },
        { source: { mode: 'follow', collectionId: C_ROOT, includeDescendants: false } },
      ]),
      'utf8',
    );
    const withExtra = await run(
      ['link', 'set', '--root', dir, '--page', P_HOME, '--modules', extraKey],
      dir,
    );
    expect(withExtra.code).toBe(2);
    expect(withExtra.envelope.errorKind).toBe('usage');
    expect(withExtra.envelope.usage?.arg).toBe('--modules');

    const wrongLength = join(dir, '..', 'link-short.json');
    await writeFile(
      wrongLength,
      JSON.stringify([{ source: { mode: 'fixed', workIds: [W1] } }]),
      'utf8',
    );
    const short = await run(
      ['link', 'set', '--root', dir, '--page', P_HOME, '--modules', wrongLength],
      dir,
    );
    expect(short.code).toBe(2);
    expect(short.envelope.usage?.arg).toBe('--modules');

    const missingFile = await run(
      [
        'link',
        'set',
        '--root',
        dir,
        '--page',
        P_HOME,
        '--modules',
        join(dir, '..', 'no-such.json'),
      ],
      dir,
    );
    expect(missingFile.code).toBe(2);
    expect(missingFile.envelope.usage?.arg).toBe('--modules');
  });

  it('页面不存在 → precondition not-found 退出码 2', async () => {
    const dir = await typical('link-page-ghost');
    const modulesFile = join(dir, '..', 'link-any.json');
    await writeFile(
      modulesFile,
      JSON.stringify([{ source: { mode: 'fixed', workIds: [W1] } }]),
      'utf8',
    );
    const { code, envelope } = await run(
      ['link', 'set', '--root', dir, '--page', ABSENT_PAGE, '--modules', modulesFile],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.precondition?.reason).toBe('not-found');
  });
});
