/**
 * `psb publish`（skill-commands.md §5.4、build-output.md §6/§9/§10）的端到端测试。
 *
 * 覆盖任务书 S1 的验收：
 * 1. 成功发布（typical 夹具副本，`publish-record.json` 七字段齐全）；
 * 2. 第二次发布推进 `previousPublishId`；
 * 3. `--exclude` 指向不存在的实体 → 退出码 2；
 * 4. `--exclude` 合法实体 → 留档进 `blocking[].decision` 与 `excluded[]`；
 * 5. 排除首页 → usage / 2；未排除页面的 catalog 指向被排除页 → precondition / 2；
 * 6. 被排除页面不再进 HTML / manifest / 导航；被排除作品的详情页与专属派生图不落盘；
 * 7. 有阻塞结论（发布级 CHK-06 全量哈希抓到 `media.sha256_mismatch`）→ 退出 1 且不写产物；
 * 8. `.trash/` 只留最近 1 份。
 *
 * 清单核对（manifest-mismatch）是**拒绝不是诊断**，完整流程在同进程内造不出「构建之后、
 * 写盘之前文件被改」的窗口，所以 `manifestMismatchFailure` 单独直测（见文件中部）。
 *
 * 所有产物都落在 `tests/.tmp/skill-cli/**`，每个用例一个干净项目根。
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit, gitLog } from '../../../packages/git-service/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { readPrevPublishedWorkIds } from '../../../packages/skill-cli/src/check-input.js';
import {
  inferBlockingOrigin,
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
const HOME_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
const GALLERY_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const ABOUT_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DP003';
const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
/** 只被自身引用 DA009 的单图作品：排除它，DA009 就应从闭包里消失。 */
const UNIQUE_WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
/** 形状合法（26 位 ULID）但项目里不存在的 id：拦它的必须是「存在性」，不是 ULID 校验。 */
const UNKNOWN_ULID = '01JD8Q2W3X4Y5Z6A7B8C9DP999';

/** `content/assets.json` 里 DA001 / DA009 的 sha256（派生图目录名与产物短名都源自它）。 */
const DA001_SHA = '017f106070fc52d36283942ca5215e72bbf52dc864e8916fd84b39fbdb29fe07';
const DA009_SHA = '19f0e2efb888a3c0f128875a501b856c991655dd55e6a5e9ec6b942f22dcbc94';

/**
 * 在项目里造一档派生图（`assets/public/<sha>/<w>.webp`，project-layout.md §5）。
 * 夹具只带 `.gitkeep`；发布要证明「被排除作品的专属派生图不落盘」，就得先有可搬的文件。
 */
function writeDerived(dir: string, sha: string, width = 480): void {
  const folder = join(dir, 'assets', 'public', sha);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${String(width)}.webp`), Buffer.from(`derived:${sha.slice(0, 8)}`));
}

interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly command: string;
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string };
  readonly usage?: { readonly arg: string };
  readonly diagnostics?: readonly {
    readonly code: string;
    readonly severity: string;
    readonly params?: Record<string, unknown>;
  }[];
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

describe('§5.4 publish --exclude（摘除 + 逐件留档）', () => {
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
        `page:${GALLERY_PAGE_ID}`,
        '--exclude',
        `work:${WORK_ID}`,
      ],
      dir,
    );
    expect(result.code).toBe(0);

    const record = recordOf(dir);
    expect(record.blocking).toEqual([
      {
        code: '',
        pageId: GALLERY_PAGE_ID,
        target: 'page',
        decision: 'exclude',
        origin: 'user',
      },
      { code: '', pageId: WORK_ID, target: 'work', decision: 'exclude', origin: 'user' },
    ]);
    expect(record.excluded).toEqual([
      { kind: 'page', id: GALLERY_PAGE_ID, code: '' },
      { kind: 'work', id: WORK_ID, code: '' },
    ]);
  });

  it('排除首页 → usage（退出码 2），不写产物', async () => {
    const dir = await project('publish-exclude-home');
    const result = await run(
      ['publish', '--root', dir, '--no-commit', '--exclude', `page:${HOME_PAGE_ID}`],
      dir,
    );
    expect(result.code).toBe(2);
    expect(result.json.errorKind).toBe('usage');
    expect(result.json.usage?.['arg']).toBe('--exclude');
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });

  it('未排除页面的 catalog 指向被排除页 → precondition / invalid-state（退出码 2）', async () => {
    const dir = await project('publish-exclude-dangling');
    // 首页目录的「关于页」条目指向 P003；排除 P003 而不改条目 = 产物里悬空。
    const result = await run(
      ['publish', '--root', dir, '--no-commit', '--exclude', `page:${ABOUT_PAGE_ID}`],
      dir,
    );
    expect(result.code).toBe(2);
    expect(result.json.errorKind).toBe('precondition');
    expect(result.json.precondition?.['reason']).toBe('invalid-state');
    // 复用既有 code，severity 随码表（warning）；拒绝本身由 precondition 承担。
    expect(result.json.diagnostics?.[0]).toMatchObject({
      code: 'page.catalog_target_missing',
      severity: 'warning',
      params: { pageId: HOME_PAGE_ID, entryTitle: '关于页' },
    });
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });

  it('排除页面 → 页面 HTML 与 manifest 条目消失、导航项移除', async () => {
    const dir = await project('publish-exclude-page');
    const result = await run(
      ['publish', '--root', dir, '--no-commit', '--exclude', `page:${GALLERY_PAGE_ID}`],
      dir,
    );
    expect(result.code).toBe(0);

    expect(existsSync(join(dir, 'dist', 'zh-CN', 'portfolio', 'index.html'))).toBe(false);
    const manifest = JSON.parse(
      readFileSync(join(dir, 'dist', 'zh-CN', 'site-manifest.json'), 'utf8'),
    ) as { pages: { id: string }[] };
    expect(manifest.pages.map((page) => page.id)).not.toContain(GALLERY_PAGE_ID);
    expect(manifest.pages.map((page) => page.id)).toContain(HOME_PAGE_ID);

    // 导航项直接移除：P002 的 zh 标签「展列」不该再出现在首页 HTML 里。
    const html = readFileSync(join(dir, 'dist', 'zh-CN', 'index.html'), 'utf8');
    expect(html).not.toContain('展列');
  });

  it('排除作品 → 详情页、计数与专属派生图都不进产物', async () => {
    const dir = await project('publish-exclude-work');
    writeDerived(dir, DA001_SHA);
    writeDerived(dir, DA009_SHA);

    const result = await run(
      ['publish', '--root', dir, '--no-commit', '--exclude', `work:${UNIQUE_WORK_ID}`],
      dir,
    );
    expect(result.code).toBe(0);

    const manifest = JSON.parse(
      readFileSync(join(dir, 'dist', 'zh-CN', 'site-manifest.json'), 'utf8'),
    ) as {
      pages: { id: string }[];
      assets: { assetId: string; files: { path: string }[] }[];
      inputCounts: { works: number };
    };
    expect(manifest.pages.map((page) => page.id)).not.toContain(UNIQUE_WORK_ID);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'single-field', 'index.html'))).toBe(false);
    // 五件作品排掉一件；只被它使用的 DA009 也不在闭包里。
    expect(manifest.inputCounts.works).toBe(4);
    expect(manifest.assets.map((asset) => asset.assetId)).not.toContain(
      '01JD8Q2W3X4Y5Z6A7B8C9DA009',
    );

    const da009Artifact = join(
      dir,
      'dist',
      'zh-CN',
      'assets',
      `${DA009_SHA.slice(0, 12)}-480.webp`,
    );
    const da001Artifact = join(
      dir,
      'dist',
      'zh-CN',
      'assets',
      `${DA001_SHA.slice(0, 12)}-480.webp`,
    );
    expect(existsSync(da009Artifact)).toBe(false);
    // DA001 同时被 W001 / W005 使用，仍应正常落盘：证明过滤发生在闭包层，不是一刀切。
    expect(existsSync(da001Artifact)).toBe(true);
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

/**
 * ADR-0052 §2.2-1 的读盘投影：上一版发布记录 → 「曾公开作品 id 集」。
 * 口径按 /api/publish-record（声明语言第一份存在的记录；坏了=没有）+ §10 字段语义
 * （进了产物 = 曾公开，补集 = 当前作品 − 上一版 excluded[]/blocking[] 的 work 目标）。
 */
describe('readPrevPublishedWorkIds（发布级事实注入的读盘投影）', () => {
  /** 夹具五件作品（tests/fixtures/typical/content/works 的文件名即 id）。 */
  const WORKS = [
    '01JD8Q2W3X4Y5Z6A7B8C9DW001',
    '01JD8Q2W3X4Y5Z6A7B8C9DW002',
    '01JD8Q2W3X4Y5Z6A7B8C9DW003',
    '01JD8Q2W3X4Y5Z6A7B8C9DW004',
    '01JD8Q2W3X4Y5Z6A7B8C9DW005',
  ];
  const LOCALES = ['zh-CN', 'en'];

  async function writeRecord(dir: string, locale: string, content: string): Promise<void> {
    mkdirSync(join(dir, 'dist', locale), { recursive: true });
    await writeFile(join(dir, 'dist', locale, 'publish-record.json'), content, 'utf8');
  }

  it('没有记录 → 空集（首次发布不注入、不升级、不报错）', async () => {
    const dir = await freshDir('prev-record-missing');
    created.push(dir);
    const ids = await readPrevPublishedWorkIds(
      dir,
      LOCALES,
      WORKS.map((id) => ({ id })),
    );
    expect([...ids]).toEqual([]);
  });

  it('第一份存在的记录 → 补集投影：excluded/blocking 的 work 目标视为没进产物', async () => {
    const dir = await freshDir('prev-record-projection');
    created.push(dir);
    await writeRecord(
      dir,
      'zh-CN',
      JSON.stringify({
        publishId: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
        excluded: [
          { kind: 'work', id: '01JD8Q2W3X4Y5Z6A7B8C9DW002', code: '' },
          { kind: 'page', id: '01JD8Q2W3X4Y5Z6A7B8C9DP002', code: '' },
        ],
        blocking: [
          {
            code: 'work.series_single_member',
            pageId: '01JD8Q2W3X4Y5Z6A7B8C9DW003',
            target: 'work',
            decision: 'exclude',
          },
        ],
      }),
    );
    const ids = await readPrevPublishedWorkIds(
      dir,
      LOCALES,
      WORKS.map((id) => ({ id })),
    );
    // W001/W004/W005 上一版进了产物 = 曾公开；W002（用户排除）与 W003（升级排除）没有。
    expect([...ids].sort()).toEqual([
      '01JD8Q2W3X4Y5Z6A7B8C9DW001',
      '01JD8Q2W3X4Y5Z6A7B8C9DW004',
      '01JD8Q2W3X4Y5Z6A7B8C9DW005',
    ]);
  });

  it('第一语言没有记录、第二语言有 → 取存在的那份（与 /api/publish-record 同口径）', async () => {
    const dir = await freshDir('prev-record-second-locale');
    created.push(dir);
    await writeRecord(
      dir,
      'en',
      JSON.stringify({
        publishId: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
        excluded: [{ kind: 'work', id: '01JD8Q2W3X4Y5Z6A7B8C9DW005', code: '' }],
        blocking: [],
      }),
    );
    const ids = await readPrevPublishedWorkIds(
      dir,
      LOCALES,
      WORKS.map((id) => ({ id })),
    );
    expect([...ids].sort()).toEqual(
      WORKS.filter((id) => id !== '01JD8Q2W3X4Y5Z6A7B8C9DW005').sort(),
    );
  });

  it('第一份存在的记录损坏（坏 JSON / 缺 publishId / 列表不是数组）→ 空集，不再看后续语言', async () => {
    const dir = await freshDir('prev-record-corrupt');
    created.push(dir);
    for (const [name, content] of [
      ['bad-json', '{ not json'],
      ['no-anchor', '{"blocking":[],"excluded":[]}'],
      ['bad-shape', '{"publishId":"01JD8Q2W3X4Y5Z6A7B8C9DP001","excluded":"nope","blocking":[]}'],
    ] as const) {
      const broken = await freshDir(`prev-record-corrupt-${name}`);
      created.push(broken);
      await writeRecord(broken, 'zh-CN', content);
      await writeRecord(
        broken,
        'en',
        JSON.stringify({ publishId: '01JD8Q2W3X4Y5Z6A7B8C9DP001', excluded: [], blocking: [] }),
      );
      // zh-CN 这份坏了就算没有：不注入也不报错，且不落到 en 那份（同 API 口径）。
      const ids = await readPrevPublishedWorkIds(
        broken,
        LOCALES,
        WORKS.map((id) => ({ id })),
      );
      expect([...ids], name).toEqual([]);
    }
  });

  it('列表里形状不对的条目逐条跳过，不影响其余条目', async () => {
    const dir = await freshDir('prev-record-partial-entries');
    created.push(dir);
    await writeRecord(
      dir,
      'zh-CN',
      JSON.stringify({
        publishId: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
        excluded: ['nope', { kind: 'asset', id: 'x' }, null, { kind: 'work' }],
        blocking: [{ target: 'work' }, { target: 'page', pageId: 'p1' }],
      }),
    );
    const ids = await readPrevPublishedWorkIds(
      dir,
      LOCALES,
      WORKS.map((id) => ({ id })),
    );
    expect([...ids].sort()).toEqual([...WORKS].sort());
  });
});

/** 把 W001（山径八帧）的 members 缩到只剩 DA001；封面与现场备注都指 DA001，不用动。 */
function shrinkSeriesToSingleMember(text: string): string {
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf('members:');
  expect(start).toBeGreaterThanOrEqual(0);
  let end = start + 1;
  while (lines[end]?.startsWith('  - ') === true) {
    end += 1;
  }
  lines.splice(start + 1, end - start - 1, '  - 01JD8Q2W3X4Y5Z6A7B8C9DA001');
  return lines.join('\n');
}

describe('§5.4 发布级升级（ADR-0052：曾公开一图组照 → 逐件阻塞留档，其余照常）', () => {
  const SERIES_WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
  /** 夹具里本来就是单成员的组照：首发布让它「曾公开」，再发布同样要被升级。 */
  const ONE_FRAME_WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DW005';
  const UPGRADE_CODE = 'work.series_single_member';

  it('发布 → 组照删到剩 1 张 → 再发布：exit 0，升级作品真 code 留档、不进产物，其余照常', async () => {
    const dir = await project('publish-upgrade');
    const first = await run(['publish', '--root', dir, '--no-commit'], dir);
    expect(first.code).toBe(0);
    expect(recordOf(dir).blocking).toEqual([]);

    const workFile = join(dir, 'content', 'works', `${SERIES_WORK_ID}.md`);
    writeFileSync(workFile, shrinkSeriesToSingleMember(readFileSync(workFile, 'utf8')), 'utf8');

    const second = await run(['publish', '--root', dir, '--no-commit'], dir);
    expect(second.code).toBe(0);

    // 留档：升级条目带真 code 与 decision exclude；W005（曾公开且仍是单成员）一并升级；
    // 没有任何空 code 条目（本次没有用户 --exclude）。
    const record = recordOf(dir);
    expect(record.previousPublishId).toBe((first.json.value ?? {})['publishId']);
    expect(record.blocking).toEqual([
      {
        code: UPGRADE_CODE,
        pageId: SERIES_WORK_ID,
        target: 'work',
        decision: 'exclude',
        origin: 'rule',
      },
      {
        code: UPGRADE_CODE,
        pageId: ONE_FRAME_WORK_ID,
        target: 'work',
        decision: 'exclude',
        origin: 'rule',
      },
    ]);
    expect(record.excluded).toEqual([
      { kind: 'work', id: SERIES_WORK_ID, code: UPGRADE_CODE },
      { kind: 'work', id: ONE_FRAME_WORK_ID, code: UPGRADE_CODE },
    ]);

    // 升级作品不进产物：详情页落盘与 manifest 都没有；其余作品与首页照常。
    const manifest = JSON.parse(
      readFileSync(join(dir, 'dist', 'zh-CN', 'site-manifest.json'), 'utf8'),
    ) as { pages: { id: string }[]; inputCounts: { works: number } };
    const pageIds = manifest.pages.map((page) => page.id);
    expect(pageIds).not.toContain(SERIES_WORK_ID);
    expect(pageIds).not.toContain(ONE_FRAME_WORK_ID);
    for (const kept of [
      '01JD8Q2W3X4Y5Z6A7B8C9DP001',
      '01JD8Q2W3X4Y5Z6A7B8C9DW002',
      '01JD8Q2W3X4Y5Z6A7B8C9DW003',
      '01JD8Q2W3X4Y5Z6A7B8C9DW004',
    ]) {
      expect(pageIds).toContain(kept);
    }
    expect(manifest.inputCounts.works).toBe(3);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'series-ridge', 'index.html'))).toBe(false);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'single-field', 'index.html'))).toBe(true);
  });

  it('用户 --exclude 与升级同件：不重复留档，decision 随用户排除（code 空串）', async () => {
    const dir = await project('publish-upgrade-user-exclude');
    expect((await run(['publish', '--root', dir, '--no-commit'], dir)).code).toBe(0);

    const workFile = join(dir, 'content', 'works', `${SERIES_WORK_ID}.md`);
    writeFileSync(workFile, shrinkSeriesToSingleMember(readFileSync(workFile, 'utf8')), 'utf8');

    const result = await run(
      ['publish', '--root', dir, '--no-commit', '--exclude', `work:${SERIES_WORK_ID}`],
      dir,
    );
    expect(result.code).toBe(0);

    const record = recordOf(dir);
    expect(record.blocking).toEqual([
      {
        code: '',
        pageId: SERIES_WORK_ID,
        target: 'work',
        decision: 'exclude',
        origin: 'user',
      },
      {
        code: UPGRADE_CODE,
        pageId: ONE_FRAME_WORK_ID,
        target: 'work',
        decision: 'exclude',
        origin: 'rule',
      },
    ]);
    expect(record.excluded).toEqual([
      { kind: 'work', id: SERIES_WORK_ID, code: '' },
      { kind: 'work', id: ONE_FRAME_WORK_ID, code: UPGRADE_CODE },
    ]);
  });

  it('旧记录缺 origin 的推断（ADR-0054 §2.2-4）：全仓唯一函数，code 空 ⇒ user、非空 ⇒ rule', () => {
    expect(inferBlockingOrigin('')).toBe('user');
    expect(inferBlockingOrigin(UPGRADE_CODE)).toBe('rule');
    // 本 ADR 之前的用户排除记录与 ADR-0052 时期的升级记录，都由这一个推断收敛。
    expect(inferBlockingOrigin('media.sha256_mismatch')).toBe('rule');
  });

  it('上一版记录损坏 → 按「没有发布过」退化：不升级、不报错、内容照常进产物', async () => {
    const dir = await project('publish-upgrade-corrupt-record');
    mkdirSync(join(dir, 'dist', 'zh-CN'), { recursive: true });
    await writeFile(join(dir, 'dist', 'zh-CN', 'publish-record.json'), '{ not json', 'utf8');

    const result = await run(['publish', '--root', dir, '--no-commit'], dir);
    expect(result.code).toBe(0);

    const record = recordOf(dir);
    expect(record.blocking).toEqual([]);
    const manifest = JSON.parse(
      readFileSync(join(dir, 'dist', 'zh-CN', 'site-manifest.json'), 'utf8'),
    ) as { pages: { id: string }[] };
    // W005 仍是单成员组照，但没有「曾公开」事实：warning 照旧、不升级、进产物。
    expect(manifest.pages.map((page) => page.id)).toContain(ONE_FRAME_WORK_ID);
  });
});
