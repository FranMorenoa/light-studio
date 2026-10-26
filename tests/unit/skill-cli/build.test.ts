/**
 * `psb build`（skill-commands.md §5.3）的端到端测试。
 *
 * 这一组用例同时是 P4 的验收证据：`tests/fixtures/minimal` 走完
 * composeSite → renderPage → finalizeManifest → 落盘 → git 提交。
 *
 * ## 首页地址与保留字
 *
 * 夹具把首页地址写成 `index`。`index` 在 `RESERVED_ADDRESSES`（ADR-0010 §2 的 12 个
 * 路由词）里，但 CHK-01 对 `kind === 'home'` 的页面豁免（ADR-0019 / D-085）：首页的地址
 * 不是用户可选的自定义 slug，它由 `pageArtifactPath` 固定为根 `index.html`。因此成功路径
 * **不带** `--allow-partial`，这条豁免由本文件的成功用例直接锁住；另有一条用例人为制造
 * error 诊断，锁住「没有 `--allow-partial` 就退出 1 且不写 dist」。
 *
 * 所有产物都落在 `tests/.tmp/skill-cli/**`，每个用例一个干净项目根。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit, gitLog, gitStatus, runGit } from '../../../packages/git-service/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import {
  movePageToTrash,
  moveWorkToTrash,
  writeTextAtomic,
} from '../../../packages/project-io/src/index.js';

import { copyMinimalFixture, freshDir, makeDeps, removeDir } from './helpers.js';

const created: string[] = [];

/** 夹具里唯一的作品（`第一张照片`，single，地址 `morning`）。 */
const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';

afterEach(async () => {
  while (created.length > 0) {
    const dir = created.pop();
    if (dir !== undefined) await removeDir(dir);
  }
});

interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly command: string;
  readonly errorKind?: string;
  readonly diagnostics?: readonly { readonly code: string; readonly severity: string }[];
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly value?: Record<string, unknown>;
}

/** 造一个「已 init 过」的项目：夹具 + `git init`（build 要提交输入侧，必须有仓库）。 */
async function project(name: string): Promise<string> {
  const dir = await copyMinimalFixture(name);
  created.push(dir);
  const init = await gitInit(dir);
  expect(init.ok).toBe(true);
  return dir;
}

async function run(
  argv: readonly string[],
  cwd: string,
): Promise<{ code: number; json: Envelope; out: string }> {
  const { deps, out } = makeDeps(cwd);
  const code = await main([...argv], deps);
  const stdout = out.join('');
  // §3.2 第 1 条：stdout 只有一个 JSON 对象，LF 结尾。
  expect(stdout.endsWith('\n')).toBe(true);
  const lines = stdout.trimEnd().split('\n');
  expect(lines).toHaveLength(1);
  return { code, json: JSON.parse(lines[0] ?? '{}') as Envelope, out: stdout };
}

function manifestOf(dir: string, locale: string): Record<string, unknown> {
  const file = join(dir, 'dist', locale, 'site-manifest.json');
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
}

/** §6：build 是「内容幂等、字节不幂等」——去掉 `buildId`/`builtAt` 后必须相等。 */
function withoutVolatile(manifest: Record<string, unknown>): Record<string, unknown> {
  const { buildId: _buildId, builtAt: _builtAt, ...rest } = manifest;
  return rest;
}

async function subjects(dir: string, limit = 10): Promise<string[]> {
  const log = await gitLog(dir, { limit });
  expect(log.ok).toBe(true);
  return log.ok ? log.value.map((entry) => entry.summary) : [];
}

describe('§5.3 build 全链路（compose → render → manifest → 落盘 → 提交）', () => {
  it('minimal 夹具产出 dist/<locale>/ 与 site-manifest.json，并按 §7 提交输入侧', async () => {
    const dir = await project('build-ok');
    const result = await run(['build', '--root', dir], dir);

    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);
    expect(result.json.exitCode).toBe(0);
    expect(result.json.command).toBe('build');
    expect(result.json.value?.['locales']).toEqual(['zh-CN']);
    expect(result.json.value?.['preview']).toBe(false);

    // 首页地址 `index` → 产物根下的 index.html；作品详情页在它自己的地址目录下。
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'index.html'))).toBe(true);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'morning', 'index.html'))).toBe(true);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'site-manifest.json'))).toBe(true);
    expect(existsSync(join(dir, 'dist', 'build-index.json'))).toBe(true);

    const manifest = manifestOf(dir, 'zh-CN');
    expect(manifest['locale']).toBe('zh-CN');
    expect(manifest['schemaVersion']).toBe(1);
    expect(manifest['sourceLocale']).toBe('zh-CN');
    expect(Array.isArray(manifest['pages'])).toBe(true);
    expect((manifest['pages'] as unknown[]).length).toBe(2);
    // build-output.md §3：`builtAt` 只作展示，必须存在但不是指纹输入。
    expect(typeof manifest['builtAt']).toBe('string');
    expect(typeof manifest['buildId']).toBe('string');

    // §7：提交 message 是 `psb <command>: <summary>` + 每行 `- key: value`。
    const commitSubjects = await subjects(dir);
    expect(commitSubjects.some((subject) => subject.startsWith('psb build: '))).toBe(true);

    // process 模式的锁在正常退出时释放（§4.4 只有这一种情况自动释放）。
    expect(existsSync(join(dir, '.lock'))).toBe(false);
    // staging 必须清干净（§2）：父目录可以留着（下一次构建还要用），但里面不能有残留。
    const staging = join(dir, 'dist', '.staging');
    expect(existsSync(staging) ? readdirSync(staging) : []).toEqual([]);
  });

  it('有 error 诊断且没有 --allow-partial → 退出 1，一个字节都不写 dist', async () => {
    const dir = await project('build-blocked');
    // 人为造一条 save 级 error：地址里的非法字符（CHK-01）。
    const projectFile = join(dir, 'project.json');
    const data = JSON.parse(readFileSync(projectFile, 'utf8')) as {
      addresses: Record<string, Record<string, string>>;
    };
    data.addresses['zh-CN'] = {
      ...data.addresses['zh-CN'],
      '01JD8Q2W3X4Y5Z6A7B8C9D0E2G': 'works',
    };
    await writeTextAtomic(projectFile, `${JSON.stringify(data, null, 2)}\n`);

    const result = await run(['build', '--root', dir], dir);

    expect(result.code).toBe(1);
    expect(result.json.ok).toBe(false);
    expect(result.json.errorKind).toBe('diagnostics');
    expect(result.json.diagnostics?.map((entry) => entry.code)).toContain('address.reserved_word');
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });

  it('第二次 build 是内容幂等的：去掉 buildId/builtAt 后 manifest 相等', async () => {
    const dir = await project('build-twice');
    expect((await run(['build', '--root', dir], dir)).code).toBe(0);
    const before = withoutVolatile(manifestOf(dir, 'zh-CN'));

    expect((await run(['build', '--root', dir], dir)).code).toBe(0);
    const after = withoutVolatile(manifestOf(dir, 'zh-CN'));

    expect(after).toEqual(before);
    // 但 buildId 每次都是新的（build-output.md §3 的展示字段）。
    expect(typeof manifestOf(dir, 'zh-CN')['buildId']).toBe('string');
  });

  it('--no-commit 不产生提交', async () => {
    const dir = await project('build-no-commit');
    const result = await run(['build', '--root', dir, '--no-commit'], dir);

    expect(result.code).toBe(0);
    expect(result.json.value?.['committed']).toBe(false);
    expect(result.json.value?.['commit']).toBeUndefined();
    expect(await subjects(dir)).toEqual([]);
  });
});

describe('§5.3 build --preview 的物理分离', () => {
  it('--preview 只写 dist/.preview/<locale>/，不碰正式目录', async () => {
    const dir = await project('build-preview');
    const result = await run(['build', '--root', dir, '--preview'], dir);

    expect(result.code).toBe(0);
    expect(result.json.value?.['preview']).toBe(true);
    expect(existsSync(join(dir, 'dist', '.preview', 'zh-CN', 'index.html'))).toBe(true);
    expect(existsSync(join(dir, 'dist', '.preview', 'zh-CN', 'site-manifest.json'))).toBe(true);
    // C4：预览与正式产物物理分离，起一次 preview 不能顺手做出正式站。
    expect(existsSync(join(dir, 'dist', 'zh-CN'))).toBe(false);
  });
});

describe('§4.2 / §4.6 build 是写命令：先取锁，拿不到就 3', () => {
  it('已有他人 process 锁 → 退出 3，且一个字节都不写 dist', async () => {
    const dir = await project('build-locked');
    await writeTextAtomic(
      join(dir, '.lock'),
      JSON.stringify({
        pid: 999_001,
        host: 'other-host',
        startedAt: '2026-10-18T00:00:00.000Z',
        appVersion: '0.0.0-test',
        mode: 'process',
      }),
    );

    const result = await run(['build', '--root', dir], dir);

    expect(result.code).toBe(3);
    expect(result.json.ok).toBe(false);
    expect(result.json.errorKind).toBe('locked');
    expect(existsSync(join(dir, 'dist'))).toBe(false);
    // §4.4：不许自动解锁；锁内容原样留着，供人读持有者与时间。
    expect(existsSync(join(dir, '.lock'))).toBe(true);
  });

  it('本会话的 session 锁视为自己的：build 可以继续，且结束后不解锁', async () => {
    const dir = await project('build-session-own');
    const begun = await run(['session', 'begin', '--root', dir], dir);
    expect(begun.code).toBe(0);
    // §4.3 / §5.5：`begin` 自己发一把新 sessionId，后续写命令必须带它。
    const sessionId = begun.json.value?.['sessionId'];
    expect(typeof sessionId).toBe('string');

    const result = await run(['build', '--root', dir, '--session', String(sessionId)], dir);

    expect(result.code).toBe(0);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'index.html'))).toBe(true);
    // session 模式不因命令结束就解锁（§4.4）。
    expect(existsSync(join(dir, '.lock'))).toBe(true);
  });
});

describe('§5.3 build 的前置与参数', () => {
  it('--locale 未在 site.locales 里声明 → 退出 1 并带 project.locale_not_declared', async () => {
    const dir = await project('build-bad-locale');
    const result = await run(['build', '--root', dir, '--locale', 'en'], dir);

    // §5.3 的参数行点名这个诊断 code，所以它走 diagnostics（§3.3「退出码由结论决定」），
    // 不是 §3.4 的 usage 载荷——那里没有 code 字段。
    expect(result.code).toBe(1);
    expect(result.json.ok).toBe(false);
    expect(result.json.errorKind).toBe('diagnostics');
    expect(result.json.diagnostics?.map((entry) => entry.code)).toContain(
      'project.locale_not_declared',
    );
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });

  it('--root 指到一个没有 project.json 的目录 → 2 / not-a-project', async () => {
    const dir = await freshDir('build-not-a-project');
    created.push(dir);

    const result = await run(['build', '--root', dir], dir);

    expect(result.code).toBe(2);
    expect(result.json.ok).toBe(false);
    expect(result.json.errorKind).toBe('precondition');
    expect(result.json.precondition?.['reason']).toBe('not-a-project');
  });
});

describe('§6 build 的 git 副作用是幂等的', () => {
  it('dist/ 不进 Git：重复 build 之后没有暂存项，dist 也不在索引里', async () => {
    const dir = await project('build-git-clean');
    expect((await run(['build', '--root', dir], dir)).code).toBe(0);
    const firstSubjects = await subjects(dir);
    expect((await run(['build', '--root', dir], dir)).code).toBe(0);

    const status = await gitStatus(dir);
    expect(status.ok).toBe(true);
    // 第二次 build 输入侧没变，不该再产生提交（§6「重复 build 不产生新提交」）。
    expect(await subjects(dir)).toEqual(firstSubjects);
    if (status.ok) {
      expect(status.value.staged).toEqual([]);
    }
    // §6 / build-output.md §2：`dist/` 不进 Git。夹具没有 `.gitignore`（`init` 才写），
    // 所以 dist 会作为未跟踪文件存在——判定口径是「索引里没有 dist 下的任何路径」。
    const tracked = await runGit(dir, ['ls-files', '--', 'dist']);
    expect(tracked.exitCode).toBe(0);
    expect(tracked.stdout.trim()).toBe('');
  });
});

describe('删除页面的旧地址落点（build-output.md §9、ADR-0038 §2.4、ADR-0041 §2.1）', () => {
  it('页面进回收区后构建：旧地址生成「此页已撤下」说明页，进 manifest 且 indexable false', async () => {
    const dir = await project('build-deleted-landing');
    // 造一个带地址、不在导航里的额外页面，再走真实删除路径（movePageToTrash）移入回收区。
    const pageId = '01JD8Q2W3X4Y5Z6A7B8C9D0E4G';
    const projectFile = join(dir, 'project.json');
    const parsed: unknown = JSON.parse(readFileSync(projectFile, 'utf8'));
    expect(typeof parsed === 'object' && parsed !== null).toBe(true);
    const projectJson = parsed as { addresses: Record<string, Record<string, string>> };
    const zhAddresses = projectJson.addresses['zh-CN'];
    expect(zhAddresses).toBeDefined();
    if (zhAddresses !== undefined) {
      zhAddresses[pageId] = 'gone-page';
    }
    await writeTextAtomic(projectFile, `${JSON.stringify(projectJson, null, 2)}\n`);
    await writeTextAtomic(
      join(dir, 'content', 'pages', `${pageId}.md`),
      [
        '---',
        `id: ${pageId}`,
        'kind: custom',
        'parentId: null',
        'title: 旧页',
        'intro: {}',
        'modules: []',
        'inNavigation: false',
        'order: 1',
        'withdrawn: false',
        '---',
        '',
        '正文。',
      ].join('\n'),
    );

    const deleted = await movePageToTrash(dir, {
      id: pageId,
      deletedAt: '2026-10-21T00:00:00.000Z',
    });
    expect(deleted.ok).toBe(true);

    const result = await run(['build', '--root', dir], dir);
    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);

    expect(existsSync(join(dir, 'dist', 'zh-CN', 'gone-page', 'index.html'))).toBe(true);
    const manifest = manifestOf(dir, 'zh-CN');
    const pages = manifest['pages'] as { id: string; kind: string; indexable: boolean }[];
    const landing = pages.find((page) => page.id === pageId);
    expect(landing?.kind).toBe('withdrawn');
    expect(landing?.indexable).toBe(false);
  });

  it('作品进回收区后构建：旧详情地址落 moved-alias，去向指回组照详情（ADR-0038 §2.4 回原归属）', async () => {
    const dir = await project('build-deleted-work-landing');
    // 给一个组照（成员含被删单图作品的同一张照片）发地址；作品删除后落点应指回它。
    const seriesId = '01JD8Q2W3X4Y5Z6A7B8C9D0E5G';
    const projectFile = join(dir, 'project.json');
    const projectJson = JSON.parse(readFileSync(projectFile, 'utf8')) as {
      addresses: Record<string, Record<string, string>>;
    };
    const zhAddresses = projectJson.addresses['zh-CN'];
    expect(zhAddresses).toBeDefined();
    if (zhAddresses !== undefined) {
      zhAddresses[seriesId] = 'series-page';
    }
    await writeTextAtomic(projectFile, `${JSON.stringify(projectJson, null, 2)}\n`);
    await writeTextAtomic(
      join(dir, 'content', 'works', `${seriesId}.md`),
      [
        '---',
        `id: ${seriesId}`,
        'kind: series',
        'title: 一组两张',
        'text:',
        '  zh-CN: 组照。',
        'customFields: []',
        'createdAt: 2026-10-18T00:00:00.000Z',
        'withdrawn: false',
        'members:',
        '  - 01JD8Q2W3X4Y5Z6A7B8C9D0E1F',
        'coverAssetId: null',
        'sceneNotes: {}',
        '---',
        '',
        '组照正文。',
      ].join('\n'),
    );

    const deleted = await moveWorkToTrash(dir, {
      id: WORK_ID,
      deletedAt: '2026-10-21T00:00:00.000Z',
    });
    expect(deleted.ok).toBe(true);

    const result = await run(['build', '--root', dir], dir);
    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);

    expect(existsSync(join(dir, 'dist', 'zh-CN', 'morning', 'index.html'))).toBe(true);
    const manifest = manifestOf(dir, 'zh-CN');
    const pages = manifest['pages'] as { id: string; kind: string; indexable: boolean }[];
    const landing = pages.find((page) => page.id === WORK_ID);
    expect(landing?.kind).toBe('moved-alias');
    expect(landing?.indexable).toBe(false);
    const html = readFileSync(join(dir, 'dist', 'zh-CN', 'morning', 'index.html'), 'utf8');
    expect(html).toContain('series-page');
  });

  it('删除合集成员作品后构建：无组照时旧详情地址去向指回所属合集的呈现页', async () => {
    const dir = await project('build-deleted-work-collection-landing');
    const collectionId = '01JD8Q2W3X4Y5Z6A7B8C9D0E6G';
    const pageId = '01JD8Q2W3X4Y5Z6A7B8C9D0E7G';
    const projectFile = join(dir, 'project.json');
    const projectJson = JSON.parse(readFileSync(projectFile, 'utf8')) as {
      addresses: Record<string, Record<string, string>>;
    };
    const zhAddresses = projectJson.addresses['zh-CN'];
    expect(zhAddresses).toBeDefined();
    if (zhAddresses !== undefined) {
      zhAddresses[pageId] = 'col-page';
    }
    await writeTextAtomic(projectFile, `${JSON.stringify(projectJson, null, 2)}\n`);
    // 合集含被删作品（删除写路径会把成员摘除，manifest 的 references 快照留给落点解析）。
    await writeTextAtomic(
      join(dir, 'content', 'collections.json'),
      `${JSON.stringify(
        [
          {
            id: collectionId,
            parentId: null,
            name: '海边',
            order: 0,
            workIds: [WORK_ID],
            withdrawn: false,
          },
        ],
        null,
        2,
      )}\n`,
    );
    await writeTextAtomic(
      join(dir, 'content', 'pages', `${pageId}.md`),
      [
        '---',
        `id: ${pageId}`,
        'kind: gallery',
        'parentId: null',
        'title: 海边合集',
        'intro: {}',
        'modules:',
        '  - type: gallery',
        '    title: 展列',
        '    source:',
        '      mode: follow',
        `      collectionId: ${collectionId}`,
        '      includeDescendants: false',
        'inNavigation: false',
        'order: 1',
        'withdrawn: false',
        '---',
        '',
        '正文。',
      ].join('\n'),
    );

    const deleted = await moveWorkToTrash(dir, {
      id: WORK_ID,
      deletedAt: '2026-10-21T00:00:00.000Z',
    });
    expect(deleted.ok).toBe(true);

    const result = await run(['build', '--root', dir], dir);
    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);

    const manifest = manifestOf(dir, 'zh-CN');
    const pages = manifest['pages'] as { id: string; kind: string }[];
    expect(pages.find((page) => page.id === WORK_ID)?.kind).toBe('moved-alias');
    const html = readFileSync(join(dir, 'dist', 'zh-CN', 'morning', 'index.html'), 'utf8');
    expect(html).toContain('col-page');
  });
});

describe('§9 旧地址页的 prevManifest 接线（build-output.md §9 / ADR-0016 D-069 / ADR-0048）', () => {
  /** 把唯一作品的地址 `morning` 改成 `dawn`（真实改动面：`project.json` 一个字段）。 */
  async function renameWorkAddress(dir: string): Promise<void> {
    const projectFile = join(dir, 'project.json');
    const data = JSON.parse(readFileSync(projectFile, 'utf8')) as {
      addresses: Record<string, Record<string, string>>;
    };
    data.addresses['zh-CN'] = {
      ...data.addresses['zh-CN'],
      [WORK_ID]: 'dawn',
    };
    await writeTextAtomic(projectFile, `${JSON.stringify(data, null, 2)}\n`);
  }

  it('改地址后重建：旧地址落 moved-alias 页，noindex 且去向指新地址', async () => {
    const dir = await project('build-moved-alias');
    expect((await run(['build', '--root', dir], dir)).code).toBe(0);
    await renameWorkAddress(dir);
    expect((await run(['build', '--root', dir], dir)).code).toBe(0);

    // 新地址是普通详情页；旧地址是别名页（§9：落在旧 slug 的 <old-slug>/index.html）。
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'dawn', 'index.html'))).toBe(true);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'morning', 'index.html'))).toBe(true);

    const pages = manifestOf(dir, 'zh-CN')['pages'] as {
      id: string;
      kind: string;
      address: string;
      indexable: boolean;
    }[];
    const alias = pages.find((page) => page.id === WORK_ID && page.kind === 'moved-alias');
    expect(alias?.address).toBe('morning');
    expect(alias?.indexable).toBe(false);

    const html = readFileSync(join(dir, 'dist', 'zh-CN', 'morning', 'index.html'), 'utf8');
    expect(html).toContain('noindex');
    expect(html).toContain('dawn/index.html');
  });

  it('上一版清单缺失（dist 被删）：重建成功且不生成旧地址页（§9 退化口径）', async () => {
    const dir = await project('build-moved-alias-no-prev');
    expect((await run(['build', '--root', dir], dir)).code).toBe(0);
    await removeDir(join(dir, 'dist'));
    await renameWorkAddress(dir);

    const result = await run(['build', '--root', dir], dir);

    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'dawn', 'index.html'))).toBe(true);
    expect(existsSync(join(dir, 'dist', 'zh-CN', 'morning', 'index.html'))).toBe(false);
    const pages = manifestOf(dir, 'zh-CN')['pages'] as { kind: string }[];
    expect(pages.some((page) => page.kind === 'moved-alias')).toBe(false);
  });

  it('上一版清单损坏：按退化口径不报错、不生成旧地址页（清单是缓存不是真相）', async () => {
    const dir = await project('build-moved-alias-corrupt-prev');
    expect((await run(['build', '--root', dir], dir)).code).toBe(0);
    await writeTextAtomic(join(dir, 'dist', 'zh-CN', 'site-manifest.json'), '{"pages": oops');
    await renameWorkAddress(dir);

    const result = await run(['build', '--root', dir], dir);

    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);
    const pages = manifestOf(dir, 'zh-CN')['pages'] as { kind: string }[];
    expect(pages.some((page) => page.kind === 'moved-alias')).toBe(false);
  });

  it('preview 与正式产物各自对照（C4）：preview 不从正式清单结转旧地址页', async () => {
    const dir = await project('build-moved-alias-preview');
    expect((await run(['build', '--root', dir], dir)).code).toBe(0);
    await renameWorkAddress(dir);
    expect((await run(['build', '--root', dir, '--preview'], dir)).code).toBe(0);

    // preview 系自己的上一版清单不存在（首次 preview）→ 不生成旧地址页。
    const preview = JSON.parse(
      readFileSync(join(dir, 'dist', '.preview', 'zh-CN', 'site-manifest.json'), 'utf8'),
    ) as { pages: { kind: string; address: string }[] };
    expect(preview.pages.some((page) => page.kind === 'moved-alias')).toBe(false);
    expect(existsSync(join(dir, 'dist', '.preview', 'zh-CN', 'morning', 'index.html'))).toBe(false);

    // 正式目录还是第一次构建的产物，未被 preview 构建（或其对照源）碰过。
    const formal = manifestOf(dir, 'zh-CN')['pages'] as {
      id: string;
      kind: string;
      address: string;
    }[];
    expect(formal.find((page) => page.id === WORK_ID)?.address).toBe('morning');
    expect(formal.some((page) => page.kind === 'moved-alias')).toBe(false);
  });
});
