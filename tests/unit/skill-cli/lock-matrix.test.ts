/**
 * 命令面 18 条 ×「成功 / 失败 / 并发锁冲突」三类的收口（规划清单 §5.1 执行测试层）。
 *
 * 成功与失败两类由各命令自己的文件覆盖（main.test / check.test / build.test /
 * publish.test / content-commands.test / link-set.test / export.test）；本文件补第三类
 * 「并发锁冲突」的缺口，并给只读命令钉上另一半：
 *   - 写入命令：他人 process 锁在场 → 一律退出 3（errorKind `locked`），`.lock` 一个
 *     字节不动（M09-R03 永不自动解锁），本次要写的东西一个字节不落盘；
 *     唯一的例外是 init：它的「只对空目录初始化」门先于取锁，他人的 `.lock` 让目录
 *     非空 → 2 / target-not-empty，锁照样一个字节不动；
 *   - 只读命令（check / verify / session status / content list / content show / export）：
 *     锁在场照样工作，退出码绝不是 3，也绝不新建、修改或删除 `.lock`。
 *     唯一例外是显式 `--assert-writable`：这是调用方主动要的断言，退出 3 走 `readonly`。
 * `verify` 此前没有任何覆盖，其成功 / 失败一并补在本文件（§2.1：它是 check --level
 * publish 的纯别名，信封 `command` 必须叫 verify）。
 * session 组的锁语义 main.test 已覆盖（二次 begin 3、end 不匹配 3、坏锁 3、
 * force-unlock 人工清锁），此处不重复。
 */

import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit } from '../../../packages/git-service/src/index.js';
import { canonicalJson, writeTextAtomic } from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import {
  copyMinimalFixture,
  createV2Site,
  freshDir,
  makeDeps,
  removeDir,
  writeFormalDist,
} from './helpers.js';

const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';
const ASSET_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E1F';
const HOME_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';
/** 形状合法但拿来即用的 ULID（锁先行时根本不会走到存在性检查）。 */
const ANY_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0AAB';

interface Envelope {
  readonly command: string;
  readonly exitCode: number;
  readonly ok: boolean;
  readonly value?: Record<string, unknown>;
  readonly errorKind?: string;
  readonly diagnostics?: readonly { readonly code: string }[];
  readonly precondition?: { readonly reason: string };
  readonly lock?: Record<string, unknown> | null;
}

let idCounter = 0;
const nextId = (): string => {
  idCounter += 1;
  return `01JD8Q2W3X4Y5Z6A7B8C9DM${String(idCounter).padStart(3, '0')}`.slice(0, 26);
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

async function fixture(name: string): Promise<string> {
  const dir = await copyMinimalFixture(name);
  dirs.push(dir);
  const initialized = await gitInit(dir);
  expect(initialized.ok).toBe(true);
  return dir;
}

const FOREIGN_LOCK = {
  pid: 999_001,
  host: 'other-host',
  startedAt: '2026-10-18T00:00:00.000Z',
  appVersion: '0.0.0-test',
  mode: 'process',
} as const;

/** 放一把他人的 process 锁，返回锁原文（用例结束时逐字节比对，证明没人动过）。 */
async function holdLock(dir: string): Promise<string> {
  const text = `${JSON.stringify(FOREIGN_LOCK)}\n`;
  await writeTextAtomic(join(dir, '.lock'), text);
  return text;
}

function lockOf(dir: string): string {
  return readFileSync(join(dir, '.lock'), 'utf8');
}

/** 往项目里加一页（撤下/取回与 nav 用例的目标实体）。 */
async function addPage(dir: string, pageId: string): Promise<void> {
  await writeFile(
    join(dir, 'content', 'pages', `${pageId}.md`),
    [
      '---',
      `id: ${pageId}`,
      'kind: custom',
      'parentId: null',
      'title: 临时页',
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

/**
 * W16 S7 P3：本片之后 `content collection create` 在合法 v1 项目上一律被新门拒写，
 * 故锁冲突用例「先准备一个真实合集」改为直写夹具（plan §6.5.1）。只用于准备阶段，
 * 不经任何被门的 CLI 写动作；锁断言、业务实现与 `helpers.ts` 均未改动。
 */
async function addCollectionDirectly(
  dir: string,
  id: string,
  parentId: string | null = null,
): Promise<string> {
  const file = join(dir, 'content', 'collections.json');
  const entries = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>[];
  const entry = {
    id,
    parentId,
    name: '未命名合集',
    order: entries.filter((item) => item['parentId'] === parentId).length,
    workIds: [],
  };
  await writeTextAtomic(file, canonicalJson([...entries, entry]));
  return id;
}

/** 断言「退出 3 + locked + 锁原样」，返回信封供各用例补自己的盘面断言。 */
function expectLocked(result: { code: number; envelope: Envelope }, lockText: string, dir: string) {
  expect(result.code).toBe(3);
  expect(result.envelope.ok).toBe(false);
  expect(result.envelope.errorKind).toBe('locked');
  expect(result.envelope.lock?.['pid']).toBe(FOREIGN_LOCK.pid);
  // M09-R03：不许自动解锁；锁内容逐字节原样。
  expect(lockOf(dir)).toBe(lockText);
}

describe('写入命令：他人 process 锁在场 → 退出 3，要写的东西不落盘', () => {
  it('init：目录里有他人锁 → 空目录门先拒（2 / target-not-empty），且绝不顺手删锁', async () => {
    // init 的语义是「只对空目录初始化」；`.lock` 让目录非空，这个门在取锁之前（init.ts
    // 的 target-not-empty 先于 withWriteLock）。锁类目落点因此在「不动他人的锁」：
    // M09-R03 禁止用删锁的方式把目录腾空。
    const dir = await freshDir('lock-init');
    dirs.push(dir);
    const lockText = await holdLock(dir);
    const result = await run(['init', '--root', dir, '--name', '示例站'], dir);
    expect(result.code).toBe(2);
    expect(result.envelope.precondition?.reason).toBe('target-not-empty');
    expect(lockOf(dir)).toBe(lockText);
    expect(existsSync(join(dir, 'project.json'))).toBe(false);
  });

  it('publish：锁在场 → 3，dist 一个字节都没有', async () => {
    const dir = await fixture('lock-publish');
    const lockText = await holdLock(dir);
    expectLocked(await run(['publish', '--root', dir], dir), lockText, dir);
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });

  it('content work create：锁在场 → 3，collections.json 与 works/ 原样', async () => {
    const dir = await fixture('lock-work-create');
    await addCollectionDirectly(dir, ANY_ID);
    const collectionsPath = join(dir, 'content', 'collections.json');
    const before = readFileSync(collectionsPath, 'utf8');
    const lockText = await holdLock(dir);
    expectLocked(
      await run(
        ['content', 'work', 'create', '--root', dir, '--collection', ANY_ID, '--assets', ASSET_ID],
        dir,
      ),
      lockText,
      dir,
    );
    expect(readFileSync(collectionsPath, 'utf8')).toBe(before);
  });

  it('content work delete：锁在场 → 3，作品文件还在，回收区不存在', async () => {
    const dir = await fixture('lock-work-delete');
    const lockText = await holdLock(dir);
    expectLocked(
      await run(['content', 'work', 'delete', '--root', dir, '--id', WORK_ID], dir),
      lockText,
      dir,
    );
    expect(existsSync(join(dir, 'content', 'works', `${WORK_ID}.md`))).toBe(true);
    expect(existsSync(join(dir, '.trash'))).toBe(false);
  });

  it('content collection create：锁在场 → 3，collections.json 原样', async () => {
    const dir = await fixture('lock-collection-create');
    const collectionsPath = join(dir, 'content', 'collections.json');
    const before = readFileSync(collectionsPath, 'utf8');
    const lockText = await holdLock(dir);
    expectLocked(await run(['content', 'collection', 'create', '--root', dir], dir), lockText, dir);
    expect(readFileSync(collectionsPath, 'utf8')).toBe(before);
  });

  it('content collection delete：锁在场 → 3，合集原地保留，回收区不存在', async () => {
    const dir = await fixture('lock-collection-delete');
    const collectionId = await addCollectionDirectly(dir, nextId());
    const collectionsPath = join(dir, 'content', 'collections.json');
    const before = readFileSync(collectionsPath, 'utf8');
    const lockText = await holdLock(dir);
    expectLocked(
      await run(['content', 'collection', 'delete', '--root', dir, '--id', collectionId], dir),
      lockText,
      dir,
    );
    expect(readFileSync(collectionsPath, 'utf8')).toBe(before);
    expect(existsSync(join(dir, '.trash'))).toBe(false);
  });

  it('content hide：锁在场 → 3，页面 withdrawn 不翻转', async () => {
    const dir = await fixture('lock-hide');
    const pageId = nextId();
    await addPage(dir, pageId);
    const pagePath = join(dir, 'content', 'pages', `${pageId}.md`);
    const before = readFileSync(pagePath, 'utf8');
    const lockText = await holdLock(dir);
    expectLocked(
      await run(['content', 'hide', '--root', dir, '--type', 'page', '--id', pageId], dir),
      lockText,
      dir,
    );
    expect(readFileSync(pagePath, 'utf8')).toBe(before);
  });

  it('content restore：锁在场 → 3，页面原样', async () => {
    const dir = await fixture('lock-restore');
    const pageId = nextId();
    await addPage(dir, pageId);
    const pagePath = join(dir, 'content', 'pages', `${pageId}.md`);
    const before = readFileSync(pagePath, 'utf8');
    const lockText = await holdLock(dir);
    expectLocked(
      await run(['content', 'restore', '--root', dir, '--type', 'page', '--id', pageId], dir),
      lockText,
      dir,
    );
    expect(readFileSync(pagePath, 'utf8')).toBe(before);
  });
});

describe('link set 四模式：他人锁在场 → 退出 3，project 状态原样', () => {
  it('--work：锁在场 → 3，collections.json 原样', async () => {
    const dir = await fixture('lock-link-work');
    const collectionId = await addCollectionDirectly(dir, nextId());
    const collectionsPath = join(dir, 'content', 'collections.json');
    const before = readFileSync(collectionsPath, 'utf8');
    const lockText = await holdLock(dir);
    expectLocked(
      await run(
        ['link', 'set', '--root', dir, '--work', WORK_ID, '--collection', collectionId],
        dir,
      ),
      lockText,
      dir,
    );
    expect(readFileSync(collectionsPath, 'utf8')).toBe(before);
  });

  it('--collection：锁在场 → 3，collections.json 原样', async () => {
    const dir = await fixture('lock-link-collection');
    const parentId = await addCollectionDirectly(dir, nextId());
    const childId = await addCollectionDirectly(dir, nextId());
    const collectionsPath = join(dir, 'content', 'collections.json');
    const before = readFileSync(collectionsPath, 'utf8');
    const lockText = await holdLock(dir);
    expectLocked(
      await run(['link', 'set', '--root', dir, '--collection', childId, '--parent', parentId], dir),
      lockText,
      dir,
    );
    expect(readFileSync(collectionsPath, 'utf8')).toBe(before);
  });

  it('--nav：锁在场 → 3，project.json 原样', async () => {
    const dir = await fixture('lock-link-nav');
    const projectPath = join(dir, 'project.json');
    const before = readFileSync(projectPath, 'utf8');
    const lockText = await holdLock(dir);
    expectLocked(
      await run(
        ['link', 'set', '--root', dir, '--nav', '--page', HOME_PAGE_ID, '--slot', '2'],
        dir,
      ),
      lockText,
      dir,
    );
    expect(readFileSync(projectPath, 'utf8')).toBe(before);
  });

  it('--page：锁在场 → 3，页面文件原样', async () => {
    const dir = await fixture('lock-link-page');
    const modulesPath = join(dir, 'modules.json');
    await writeFile(modulesPath, '[]', 'utf8');
    const pagePath = join(dir, 'content', 'pages', `${HOME_PAGE_ID}.md`);
    const before = readFileSync(pagePath, 'utf8');
    const lockText = await holdLock(dir);
    expectLocked(
      await run(
        ['link', 'set', '--root', dir, '--page', HOME_PAGE_ID, '--modules', modulesPath],
        dir,
      ),
      lockText,
      dir,
    );
    expect(readFileSync(pagePath, 'utf8')).toBe(before);
  });
});

describe('只读命令：锁在场照样工作，退出码绝不是 3，也不碰 .lock', () => {
  it('check：锁在场 → 照常出结论（0/1），value.readOnly 恒 true，锁原样', async () => {
    const dir = await fixture('lock-check');
    const lockText = await holdLock(dir);
    const result = await run(['check', '--root', dir], dir);
    expect(result.code === 0 || result.code === 1).toBe(true);
    expect(result.envelope.value?.['readOnly']).toBe(true);
    expect(result.envelope.value?.['writable']).toBe(false);
    expect(lockOf(dir)).toBe(lockText);
  });

  it('check --assert-writable：锁在场 → 显式断言失败，3 / readonly', async () => {
    const dir = await fixture('lock-check-assert');
    const lockText = await holdLock(dir);
    const result = await run(['check', '--root', dir, '--assert-writable'], dir);
    expect(result.code).toBe(3);
    expect(result.envelope.errorKind).toBe('readonly');
    expect(lockOf(dir)).toBe(lockText);
  });

  it('session status：锁在场 → 0，把他人锁的持有者报出来，锁原样', async () => {
    const dir = await fixture('lock-status');
    const lockText = await holdLock(dir);
    const result = await run(['session', 'status', '--root', dir], dir);
    expect(result.code).toBe(0);
    expect(result.envelope.value?.['writable']).toBe(false);
    expect(result.envelope.value?.['lock']).not.toBeNull();
    const lock = result.envelope.value?.['lock'] as Record<string, unknown>;
    expect(lock['pid']).toBe(FOREIGN_LOCK.pid);
    expect(lockOf(dir)).toBe(lockText);
  });

  it('content list：锁在场 → 0，锁原样', async () => {
    const dir = await fixture('lock-list');
    const lockText = await holdLock(dir);
    const result = await run(['content', 'list', '--root', dir], dir);
    expect(result.code).toBe(0);
    expect(lockOf(dir)).toBe(lockText);
  });

  it('content show：锁在场 → 0，锁原样', async () => {
    const dir = await fixture('lock-show');
    const lockText = await holdLock(dir);
    const result = await run(
      ['content', 'show', '--root', dir, '--type', 'work', '--id', WORK_ID],
      dir,
    );
    expect(result.code).toBe(0);
    expect(lockOf(dir)).toBe(lockText);
  });

  it('export：锁在场 → 0，照样打包，锁原样（读命令与 export 永不取锁）', async () => {
    // ADR-0085 / D-240：export 的放行形态是 v2——夹具换成 v2 站 + 正式 dist
    //（manifest 指纹走 writeFormalDist 的 planBlockLocale 账本口径），
    //「永不取锁」的语义断言保持原样。
    const dir = await createV2Site('lock-export');
    dirs.push(dir);
    await writeFormalDist(dir, '0.0.0-test');
    const lockText = await holdLock(dir);
    const result = await run(['export', '--root', dir, '--out', join(dir, 'out.zip')], dir);
    expect(result.code).toBe(0);
    expect(existsSync(join(dir, 'out.zip'))).toBe(true);
    expect(lockOf(dir)).toBe(lockText);
  });
});

describe('verify：check --level publish 的纯别名（此前无覆盖，一并收口）', () => {
  it('成功：build 之后 verify 退出 0，信封 command 叫 verify，级别是发布级完整检查', async () => {
    const dir = await fixture('verify-happy');
    const built = await run(['build', '--root', dir], dir);
    expect(built.code).toBe(0);

    const result = await run(['verify', '--root', dir], dir);
    expect(result.code).toBe(0);
    expect(result.envelope.ok).toBe(true);
    expect(result.envelope.command).toBe('verify');
    expect(result.envelope.value?.['artifactPresent']).toBe(true);
    // ADR-0053 起发布级是「完整的一轮检查」（checks.md §2）：显式含 publish ⇒ 全四级，
    // 否则升级判定依据的诊断（CHK-08 等）不在 conclusions 里，wouldBlock 无从命中。
    expect(result.envelope.value?.['level']).toEqual(['save', 'relation', 'source', 'publish']);
  });

  it('失败：dist 缺失 → 1 + build.stale（不是 locked 也不是 usage），锁在场也不受影响', async () => {
    const dir = await fixture('verify-stale');
    const lockText = await holdLock(dir);
    const result = await run(['verify', '--root', dir], dir);
    expect(result.code).toBe(1);
    expect(result.envelope.command).toBe('verify');
    expect(result.envelope.errorKind).toBe('diagnostics');
    expect(result.envelope.diagnostics?.map((d) => d.code)).toContain('build.stale');
    expect(lockOf(dir)).toBe(lockText);
  });
});
