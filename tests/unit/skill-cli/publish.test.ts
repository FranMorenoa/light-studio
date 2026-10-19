/**
 * `psb publish`（skill-commands.md §5.4、build-output.md §6/§9/§10）的端到端测试。
 *
 * 覆盖任务书 S1 的六条验收：
 * 1. 成功发布（typical 夹具副本，`publish-record.json` 七字段齐全）；
 * 2. 第二次发布推进 `previousPublishId`；
 * 3. `--exclude` 指向不存在的实体 → 退出码 2；
 * 4. `--exclude` 合法实体 → 留档进 `blocking[].decision` 与 `excluded[]`；
 * 5. 有阻塞结论（发布级 CHK-06 全量哈希抓到 `media.sha256_mismatch`）→ 退出 1 且不写产物；
 * 6. `.trash/` 只留最近 1 份。
 *
 * 清单核对（manifest-mismatch）是**拒绝不是诊断**，完整流程在同进程内造不出「构建之后、
 * 写盘之前文件被改」的窗口，所以 `manifestMismatchFailure` 单独直测（见文件中部）。
 *
 * 所有产物都落在 `tests/.tmp/skill-cli/**`，每个用例一个干净项目根。
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit, gitLog } from '../../../packages/git-service/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import {
  manifestMismatchFailure,
  readPublishRecord,
  type PublishRecord,
} from '../../../packages/skill-cli/src/commands/publish.js';
import type { LocalePlan } from '../../../packages/skill-cli/src/commands/build-shared.js';

import { copyTypicalFixture, freshDir, makeDeps, removeDir } from './helpers.js';

const created: string[] = [];

/** 跨多次 `main()` 调用递增的 ULID 工厂：模拟「每次发布是新的一次动作」。 */
function sharedIdFactory(): () => string {
  let counter = 0;
  return () => {
    counter += 1;
    return `01JD8Q2W3X4Y5Z6A7B8C9D0${String(counter).padStart(2, '0')}F`.slice(0, 26);
  };
}

afterEach(async () => {
  while (created.length > 0) {
    const dir = created.pop();
    if (dir !== undefined) await removeDir(dir);
  }
});

/** typical 夹具里已知的实体 id（`tests/fixtures/typical/content/**` 的文件名即 id）。 */
const PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
/** 形状合法（26 位 ULID）但项目里不存在的 id：拦它的必须是「存在性」，不是 ULID 校验。 */
const UNKNOWN_ULID = '01JD8Q2W3X4Y5Z6A7B8C9DP999';

interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly command: string;
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string };
  readonly usage?: { readonly arg: string };
  readonly diagnostics?: readonly { readonly code: string; readonly severity: string }[];
  readonly value?: Record<string, unknown>;
}

async function project(name: string): Promise<string> {
  const dir = await copyTypicalFixture(name);
  created.push(dir);
  return dir;
}

async function run(
  argv: readonly string[],
  cwd: string,
  overrides: Parameters<typeof makeDeps>[1] = {},
): Promise<{ code: number; json: Envelope }> {
  const { deps, out, err } = makeDeps(cwd, overrides);
  const code = await main([...argv], deps);
  if (code !== 0) {
    // 失败时把 stderr 一起打出来：§3.2 里人读的原因只在 stderr，不进信封。
    console.error('[stderr]', err.join('').trim());
  }
  const stdout = out.join('');
  // §3.2 第 1 条：stdout 只有一个 JSON 对象。
  const lines = stdout.trimEnd().split('\n');
  expect(lines).toHaveLength(1);
  return { code, json: JSON.parse(lines[0] ?? '{}') as Envelope };
}

function recordOf(dir: string): PublishRecord {
  const file = join(dir, 'dist', 'zh-CN', 'publish-record.json');
  return JSON.parse(readFileSync(file, 'utf8')) as PublishRecord;
}

/** §10 的七个字段，一字不差：多了少了都是漂移。 */
const RECORD_KEYS = [
  'blocking',
  'buildId',
  'excluded',
  'manifestDigest',
  'previousPublishId',
  'publishId',
  'publishedAt',
] as const;

describe('§5.4 publish 成功路径（typical 夹具副本）', () => {
  it('首次发布：exit 0，dist/zh-CN/publish-record.json 存在且七个字段齐全', async () => {
    const dir = await project('publish-ok');
    const result = await run(['publish', '--root', dir, '--no-commit'], dir);

    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);
    expect(result.json.command).toBe('publish');

    const value = result.json.value ?? {};
    // typical 夹具声明 zh-CN + en 两个语言，缺省全量发布（§5.4 `--locale` 缺省）。
    expect(value['locales']).toEqual(['zh-CN', 'en']);
    expect(typeof value['publishId']).toBe('string');
    expect(typeof value['buildId']).toBe('string');

    const record = recordOf(dir);
    expect(Object.keys(record).sort()).toEqual([...RECORD_KEYS]);
    expect(record.publishId).toBe(value['publishId']);
    expect(record.buildId).toBe(value['buildId']);
    expect(record.previousPublishId).toBeNull();
    expect(record.publishedAt).toBe('2026-10-18T00:00:00.000Z');
    expect(record.blocking).toEqual([]);
    expect(record.excluded).toEqual([]);

    // 记录与清单成对（§10：buildId 对应 site-manifest.buildId，digest 是清单规范序列化摘要）。
    const manifest = JSON.parse(
      readFileSync(join(dir, 'dist', 'zh-CN', 'site-manifest.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(record.buildId).toBe(manifest['buildId']);
    expect(record.manifestDigest).toMatch(/^[0-9a-f]{64}$/u);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'index.html'))).toBe(true);
  });

  it('第二次发布：新 publishId，previousPublishId 指向上一次（§10 回滚指针）', async () => {
    const dir = await project('publish-twice');
    // 两次发布共用同一个 id 计数器：生产里每次新起进程自然不重号，测试里共享才等价。
    const sharedIds = sharedIdFactory();
    const first = await run(['publish', '--root', dir, '--no-commit'], dir, {
      newId: sharedIds,
    });
    expect(first.code).toBe(0);
    const firstId = (first.json.value ?? {})['publishId'] as string;

    const second = await run(['publish', '--root', dir, '--no-commit'], dir, {
      newId: sharedIds,
    });
    expect(second.code).toBe(0);
    const secondValue = second.json.value ?? {};
    expect(secondValue['publishId']).not.toBe(firstId);

    const record = recordOf(dir);
    expect(record.publishId).toBe(secondValue['publishId']);
    expect(record.previousPublishId).toBe(firstId);
    expect((secondValue['artifacts'] as readonly unknown[])[0]).toMatchObject({
      previousPublishId: firstId,
    });
  });

  it('`.trash/` 只留最近 1 份（build-output.md §6）', async () => {
    const dir = await project('publish-trash');
    const sharedIds = sharedIdFactory();
    const first = await run(['publish', '--root', dir, '--no-commit'], dir, { newId: sharedIds });
    expect(first.code).toBe(0);
    expect(
      (await run(['publish', '--root', dir, '--no-commit'], dir, { newId: sharedIds })).code,
    ).toBe(0);

    const trash = join(dir, 'dist', '.trash');
    expect(existsSync(trash)).toBe(true);
    const kept = readdirSync(trash).filter((name) => name.startsWith('zh-CN-'));
    expect(kept).toHaveLength(1);
    // 被换下来的是上一版**正式**产物：它带着上一次的 publish-record.json（§10 留档），
    // 且 publishId 指向第一次发布——这正是 previousPublishId 可以交叉核对的实物（§10）。
    const replaced = join(trash, kept[0] ?? '');
    const replacedRecord = JSON.parse(
      readFileSync(join(replaced, 'publish-record.json'), 'utf8'),
    ) as PublishRecord;
    expect(replacedRecord.publishId).toBe((first.json.value ?? {})['publishId']);
  });

  it('同一时间戳连发三次不撞 trash 同名（Windows rename 到已存在目录是确定性 EPERM）', async () => {
    const dir = await project('publish-trash-same-stamp');
    const sharedIds = sharedIdFactory();
    // 固定时钟下三次发布的 `<locale>-<ts>` trash 名完全相同：第三次必须照常成功。
    for (let round = 1; round <= 3; round += 1) {
      const result = await run(['publish', '--root', dir, '--no-commit'], dir, {
        newId: sharedIds,
      });
      expect(result.code, `第 ${round} 次发布应成功`).toBe(0);
    }
    const kept = readdirSync(join(dir, 'dist', '.trash')).filter((name) =>
      name.startsWith('zh-CN-'),
    );
    expect(kept).toHaveLength(1);
  });

  it('默认提交输入侧（§7）：git log 出现 `psb publish: ` 摘要', async () => {
    const dir = await project('publish-git');
    const init = await gitInit(dir);
    expect(init.ok).toBe(true);

    const result = await run(['publish', '--root', dir], dir);
    expect(result.code).toBe(0);
    expect(result.json.value?.['committed']).toBe(true);

    const log = await gitLog(dir, { limit: 5 });
    expect(log.ok).toBe(true);
    const subjects = log.ok ? log.value.map((entry) => entry.summary) : [];
    expect(subjects.some((subject) => subject.startsWith('psb publish: '))).toBe(true);
  });
});

describe('§5.4 publish --exclude（M07-R08 逐件留档）', () => {
  it('指向不存在的实体 → usage（退出码 2）', async () => {
    const dir = await project('publish-exclude-missing');

    const page = await run(
      ['publish', '--root', dir, '--no-commit', '--exclude', `page:${UNKNOWN_ULID}`],
      dir,
    );
    expect(page.code).toBe(2);
    expect(page.json.errorKind).toBe('usage');
    expect(page.json.usage?.['arg']).toBe('--exclude');
    // 拒绝发生在写盘之前：dist 不该被创建。
    expect(existsSync(join(dir, 'dist'))).toBe(false);

    const work = await run(
      ['publish', '--root', dir, '--no-commit', '--exclude', `work:${UNKNOWN_ULID}`],
      dir,
    );
    expect(work.code).toBe(2);
    expect(work.json.errorKind).toBe('usage');
  });

  it('合法实体 → 发布成功，blocking[].decision 与 excluded[] 逐件留档', async () => {
    const dir = await project('publish-exclude-ok');
    const result = await run(
      [
        'publish',
        '--root',
        dir,
        '--no-commit',
        '--exclude',
        `page:${PAGE_ID}`,
        '--exclude',
        `work:${WORK_ID}`,
      ],
      dir,
    );
    expect(result.code).toBe(0);

    const record = recordOf(dir);
    expect(record.blocking).toEqual([
      { code: '', pageId: PAGE_ID, target: 'page', decision: 'exclude' },
      { code: '', pageId: WORK_ID, target: 'work', decision: 'exclude' },
    ]);
    expect(record.excluded).toEqual([
      { kind: 'page', id: PAGE_ID, code: '' },
      { kind: 'work', id: WORK_ID, code: '' },
    ]);
  });
});

describe('§5.4 publish 阻塞结论（发布级检查，checks.md §3）', () => {
  it('原图字节被改（size+mtime 快路径抓不到）→ CHK-06 全量哈希命中，exit 1 不写产物', async () => {
    const dir = await project('publish-blocked');
    // 原位翻转一个字节：文件长度不变、mtime 变化也无妨——发布级检查不看 mtime，只看哈希。
    const originals = join(dir, 'assets', 'originals');
    const victim = readdirSync(originals)[0];
    expect(victim).toBeDefined();
    const path = join(originals, victim ?? '');
    const bytes = readFileSync(path);
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
    writeFileSync(path, bytes);

    const result = await run(['publish', '--root', dir, '--no-commit'], dir);
    expect(result.code).toBe(1);
    expect(result.json.errorKind).toBe('diagnostics');
    expect(result.json.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'media.sha256_mismatch', severity: 'error' }),
      ]),
    );
    // 「有阻塞结论 → 不写正式产物」：dist 根本不该出现。
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });
});

describe('§10 清单核对（拒绝，不是诊断）', () => {
  /** 造一个只带指纹的最小 LocalePlan：核对函数只读 `manifest.sourceFingerprints`。 */
  function planWithFingerprints(digests: Record<string, string>): LocalePlan {
    return {
      locale: 'zh-CN',
      site: {} as LocalePlan['site'],
      rendered: [],
      manifest: {
        sourceFingerprints: digests,
      } as unknown as LocalePlan['manifest'],
    };
  }

  it('四个文件型作用域任一漂移 → precondition / manifest-mismatch', () => {
    const base = {
      content: 'a'.repeat(64),
      project: 'b'.repeat(64),
      templates: 'c'.repeat(64),
      assets: 'd'.repeat(64),
    };
    const plans = [planWithFingerprints(base)];

    expect(manifestMismatchFailure(plans, base, 'E:/proj')).toBeNull();

    for (const scope of ['content', 'project', 'templates', 'assets'] as const) {
      const drifted = { ...base, [scope]: 'e'.repeat(64) };
      const failure = manifestMismatchFailure(plans, drifted, 'E:/proj');
      expect(failure, `scope ${scope} 漂移必须被拒`).not.toBeNull();
      expect(failure?.errorKind).toBe('precondition');
      if (failure?.errorKind === 'precondition') {
        expect(failure.precondition.reason).toBe('manifest-mismatch');
      }
    }
  });

  it('多语言任一清单漂移即整批拒绝（§6：多语言是一次发布）', () => {
    const base = {
      content: 'a'.repeat(64),
      project: 'b'.repeat(64),
      templates: 'c'.repeat(64),
      assets: 'd'.repeat(64),
    };
    const drifted = { ...base, content: 'e'.repeat(64) };
    const plans = [planWithFingerprints(base), planWithFingerprints(drifted)];
    expect(manifestMismatchFailure(plans, base, 'E:/proj')).not.toBeNull();
  });
});

describe('readPublishRecord（S2 Studio 发布面共用）', () => {
  it('没有记录 / 坏 JSON 都按「没有」处理（首次发布是常态，记录不是真相源）', async () => {
    const dir = await freshDir('publish-record-missing');
    created.push(dir);
    expect(await readPublishRecord(dir)).toBeNull();

    await writeFile(join(dir, 'publish-record.json'), '{ not json', 'utf8');
    expect(await readPublishRecord(dir)).toBeNull();

    await writeFile(
      join(dir, 'publish-record.json'),
      '{"publishId":"01JD8Q2W3X4Y5Z6A7B8C9DP001"}',
      'utf8',
    );
    const record = await readPublishRecord(dir);
    expect(record?.publishId).toBe('01JD8Q2W3X4Y5Z6A7B8C9DP001');
  });
});
