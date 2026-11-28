/**
 * `psb content` 八个动作的命令面测试（ADR-0037 §2.3 ①–⑥⑪⑫）。
 *
 * 每条命令至少一个 happy path + 一个参数错；断言的是契约（退出码、信封、盘上状态、
 * 提交 subject），不是实现细节。写入命令的 happy path 先 `gitInit`：§7 要求写入命令
 * 默认产生 Git 记录，真项目永远有仓（`init` 总是 `git init`）。
 *
 * W16 S7 P3 迁移说明：本片在**合法 v1 项目**上给 CLI 源写动作加了只读门
 * （`cliSourceWriteGate`，见 `docs/dev/w16-s7-p3-cli-write-guard-plan.md`），因此
 * 原 ③–⑥⑪⑫ 的 16 个写动作 `it` 在 v1 盘面一律先被门拒，不能继续在本文件
 * 以「合法 v1 直接写」的形态存在。这 16 例的**业务断言逐条保留**，已迁入
 * `cli-source-write-algorithm.test.ts`（受控层：局部放行旧版本上限层、改跑合法
 * v2 夹具，仍走真实 `main(argv, deps)` 入口；该文件不证明真实 v2 / CLI 写权限
 * 已开放）。本文件保留 13 例不受门影响的用例：只读 `content list` / `show`、
 * 解析层 `usage`、首页不可撤下与 page 不存在的锁外检查。
 * 迁移前 16 例的首败证据见仓外 `migration-first-fail.log`；`lock-matrix.test.ts`
 * 的 4 处只算夹具准备调整，不属迁移范围。
 */

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit } from '../../../packages/git-service/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { copyMinimalFixture, makeDeps, removeDir } from './helpers.js';

const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';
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

describe('⑥ content collection delete', () => {
  it('参数错：缺 --id → usage 退出码 2', async () => {
    const dir = await fixture('collection-delete-bad');
    const { code, envelope } = await run(['content', 'collection', 'delete', '--root', dir], dir);
    expect(code).toBe(2);
    expect(envelope.usage?.arg).toBe('--id');
  });
});

describe('⑪⑫ content hide / restore', () => {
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
