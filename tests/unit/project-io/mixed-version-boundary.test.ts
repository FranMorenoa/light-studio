/**
 * W16 S7 P3 · G09 混合版本读取与迁移拒绝边界（project-io **真实库层**）。
 *
 * 这是当前实现事实的回归，不是产品修复、不是 Q08 修复策略的许可。覆盖 compatibility-matrix.json
 * gaps:G09 的库侧半边与 A–F 最小矩阵的库层控制：
 * - L1（A）干净 v1 项目 + 合法 v1 页 + 合法 v2 页：真实 `readProjectDocument` /
 *   `readPageDocuments` / `readPageDocument` 的分派事实。**库层不跳过 v2 页**：跳过发生在
 *   Studio 容错层（`loadContentTolerant` 的 `PageSchema`），两者不得混成一个断言。
 * - L2（D）同盘面 `planProjectMigration` 抛 `ProjectMigrationError('mixed-version')`，
 *   `path` 指向混入的 v2 页；规划只读，不生成迁移 / 事务 / 产物 / Git / 锁现场。
 * - L3（C 分层）合法 v2 页与形状 / 语法坏页分别单独成盘：库层 `readPageDocument` 对坏页
 *   **抛** `ProjectFileError('invalid-shape')`，不是跳过；证明「合法混版页」与「坏页」不是
 *   同一失败原因，也不把库层抛错说成 Studio 的跳过记 issue。
 * - L4（Git 轴）在 L2 盘面上建**真实 Git 基线**（init + config + add + commit），断言 plan
 *   前后 HEAD 与 `git status --porcelain -z -uall` 原字节相等；`.git` 内部不纳入全树 bytes
 *   快照，由 Git 命令轴单独断言。其余夹具无仓，只写「流程未创建 `.git`」，不声称 Git 记录零变化。
 * - L5/L6（E）合法 v2 项目（分别混合法 v1 页 / 形状坏页）→ `already-v2` 早退；早退发生在
 *   `readPageDocuments` **之前**，证明该入口不是全页一致性审计，也不构成混版许可或自动修复。
 * - L7/L8（F）干净 v1 `planned` 与干净 v2 `already-v2` 控制，规划只读，不调用 `applyProjectMigration`。
 * - L9 私有快照助手自证（与业务例分列），含空目录增删与文件 / 目录类型双向翻转；这是助手证据，
 *   不是产品断言，也不冒充产品缺陷红绿。
 *
 * 合法 v2 一律由真实 `writeProjectV2` + `readProjectDocument` 复核 `kind=v2`、真实
 * `writeFrontMatter` + `readPageDocument` 复核 `kind=v2`，**不只改 `schemaVersion` 伪装**。
 * 零产品模块 mock（本文件不出现 `vi.mock`）；零产品源码改动。
 *
 * 五轴统一口径（每例结尾逐轴列明，不笼统说「全轴零写」）：
 * - source：全树相对 POSIX 路径条目集合，文件记原始 bytes（`expectTreesEqual` 比对键集合 /
 *   kind / bytes），目录集合由 `expect(await snapshotDirs(root)).toEqual(dirsBefore)` 单独比对；
 * - artifact：显式断言 `migrations/` / `exports/` / `dist/` / `.trash/` / `.txn/` 不存在，不把
 *   「无 zip」说成「无目录副作用」；
 * - Git：L4 有真实基线并断言 HEAD / status 原字节；其余断言 `existsSync(join(root,'.git'))===false`，
 *   措辞是「流程未创建 `.git`」；
 * - runtime-lock：`.lock` 前后不存在；
 * - traces：库层无回环 HTTP、无 watcher、未订阅 SSE；事件流未观察，不作「无痕迹」或无限化断言。
 *
 * 比较基线一律取在 setup（含合法 v2 的 reader 复核）之后、被测入口之前。
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import {
  planProjectMigration,
  readPageDocument,
  readPageDocuments,
  readProjectDocument,
  writeFrontMatter,
  writeProjectV2,
} from '../../../packages/project-io/src/index.js';
import type { ProjectFileError } from '../../../packages/project-io/src/index.js';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTempDir, removeTempDir, writeSampleProject } from './helpers.js';

/** 26 字符 Crockford ULID（`zId`：`^[0-9A-HJKMNP-TV-Z]{26}$`），与 typical 夹具 001–004 不重名。 */
const V1_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DP101';
const V2_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DP102';
const BAD_SHAPE = '01JD8Q2W3X4Y5Z6A7B8C9DP103';
const BAD_SYNTAX = '01JD8Q2W3X4Y5Z6A7B8C9DP104';
const V1_IN_V2 = '01JD8Q2W3X4Y5Z6A7B8C9DP201';

const created: string[] = [];
afterEach(async () => {
  for (const dir of created.splice(0)) await removeTempDir(dir);
});

// —— 私有构造：真实 writer / reader 形状，不手写另一套真相 ——

function v1Page(id: string): Record<string, unknown> {
  return {
    id,
    kind: 'custom',
    parentId: null,
    title: `v1 页 ${id}`,
    intro: { zh: '说明' },
    modules: [],
    inNavigation: true,
    order: 0,
    withdrawn: false,
  };
}

function v2Page(id: string): Record<string, unknown> {
  return {
    id,
    kind: 'custom',
    parentId: null,
    title: `v2 页 ${id}`,
    intro: { zh: '说明' },
    inNavigation: true,
    order: 0,
    withdrawn: false,
    layout: {
      mode: 'blocks',
      blocks: [],
      chrome: { navigation: 'neutral', footer: 'neutral' },
    },
  };
}

function v2Project(name: string): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name,
      author: 'test',
      sourceLocale: 'zh',
      locales: ['zh'],
      styleFamily: { id: 'black-gold', version: '1.0.0', digest: 'b'.repeat(64) },
      favicon: null,
      footer: { zh: '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { zh: {} },
  };
}

async function writePage(
  root: string,
  id: string,
  frontmatter: Record<string, unknown>,
): Promise<void> {
  const dir = join(root, 'content', 'pages');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${id}.md`), writeFrontMatter(frontmatter, '# 原始正文\n'), 'utf8');
}

async function writeRawPage(root: string, id: string, text: string): Promise<void> {
  const dir = join(root, 'content', 'pages');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${id}.md`), text, 'utf8');
}

/** 干净 v1：真实 `project.json` + 一个合法 v1 页。 */
async function setupCleanV1(root: string): Promise<void> {
  await writeSampleProject(root);
  await writePage(root, V1_PAGE, v1Page(V1_PAGE));
}

/** v1 混合盘面：**不含坏页**（`readPageDocuments` 遇坏页会抛，见 L3）。两页各经真实 reader 复核。 */
async function setupMixedV1(root: string): Promise<void> {
  await setupCleanV1(root);
  await writePage(root, V2_PAGE, v2Page(V2_PAGE));
  expect((await readPageDocument(root, V1_PAGE)).kind).toBe('v1');
  const v2 = await readPageDocument(root, V2_PAGE);
  expect(v2.kind).toBe('v2');
  if (v2.kind === 'v2') expect(v2.value.layout.mode).toBe('blocks');
}

/** 合法 v2 项目：真实 writer 落盘 + 真实 reader 复核 `kind=v2`。 */
async function setupV2Project(root: string, name: string): Promise<void> {
  await writeProjectV2(root, v2Project(name));
  const document = await readProjectDocument(root);
  expect(document.ok).toBe(true);
  if (document.ok) expect(document.value.kind).toBe('v2');
}

// —— 私有类型感知快照助手（业务例与自证分列） ——

interface TreeEntry {
  readonly kind: 'file' | 'dir';
  readonly bytes?: Buffer;
}

/** `skipDirs` 只用于 L4 把 `.git` 内部排除出 bytes 轴（Git 轴另有命令断言）。 */
async function snapshotTree(
  root: string,
  skipDirs: readonly string[] = [],
): Promise<Map<string, TreeEntry>> {
  const out = new Map<string, TreeEntry>();
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const rel = relative(root, full).split(sep).join('/');
      if (entry.isDirectory()) {
        if (skipDirs.includes(rel)) continue;
        out.set(rel, { kind: 'dir' });
        await walk(full);
      } else if (entry.isFile()) {
        out.set(rel, { kind: 'file', bytes: await readFile(full) });
      }
    }
  }
  await walk(root);
  return out;
}

async function snapshotDirs(root: string, skipDirs: readonly string[] = []): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        const rel = relative(root, full).split(sep).join('/');
        if (skipDirs.includes(rel)) continue;
        out.push(rel);
        await walk(full);
      }
    }
  }
  await walk(root);
  return out.sort();
}

function expectTreesEqual(before: Map<string, TreeEntry>, after: Map<string, TreeEntry>): void {
  const keys = [...before.keys()].sort();
  expect([...after.keys()].sort()).toEqual(keys);
  for (const key of keys) {
    const a = before.get(key) as TreeEntry;
    const b = after.get(key) as TreeEntry;
    expect(b.kind).toBe(a.kind);
    if (a.kind === 'file') expect(b.bytes?.equals(a.bytes as Buffer)).toBe(true);
  }
}

/** artifact 目录轴 + runtime-lock 轴：显式列出，不把「无 zip」说成「无目录副作用」。 */
function expectNoArtifactOrLock(root: string): void {
  for (const name of ['migrations', 'exports', 'dist', '.trash', '.txn']) {
    expect(existsSync(join(root, name)), `artifact 目录 ${name} 不应被创建`).toBe(false);
  }
  expect(existsSync(join(root, '.lock')), 'runtime-lock .lock 不应出现').toBe(false);
}

/** source 轴：文件 bytes/kind/键集合与目录集合都不变。 */
async function expectSourceUnchanged(
  root: string,
  before: Map<string, TreeEntry>,
  dirsBefore: readonly string[],
  skipDirs: readonly string[] = [],
): Promise<void> {
  expectTreesEqual(before, await snapshotTree(root, skipDirs));
  expect(await snapshotDirs(root, skipDirs)).toEqual([...dirsBefore]);
}

describe('G09 库层：v1 项目含合法 v2 页的读取分派（A / 纯读）', () => {
  it('L1 readProjectDocument=v1；readPageDocuments 恰两页且库层不跳过 v2 页；合法 v2 页经真实 reader 复核；全树零变化', async () => {
    const root = await makeTempDir('mixed-version-boundary', created);
    await setupMixedV1(root);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const project = await readProjectDocument(root);
    expect(project.ok).toBe(true);
    if (project.ok) expect(project.value.kind).toBe('v1');

    const pages = await readPageDocuments(root);
    expect(pages).toHaveLength(2);
    // `readPageDocuments` 按文件名词法序：DP101 < DP102。
    expect(pages.map((page) => page.kind)).toEqual(['v1', 'v2']);
    const v2 = pages[1];
    expect(v2?.kind).toBe('v2');
    if (v2?.kind === 'v2') {
      expect(v2.value.layout.mode).toBe('blocks');
      expect(v2.path).toBe(join(root, 'content', 'pages', `${V2_PAGE}.md`));
    }
    const single = await readPageDocument(root, V2_PAGE);
    expect(single.kind).toBe('v2');

    // source 轴
    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    // artifact 轴 + runtime-lock 轴
    expectNoArtifactOrLock(root);
    // Git 轴：本夹具未建仓，只能说「流程未创建 .git」。
    expect(existsSync(join(root, '.git'))).toBe(false);
    // traces 轴：库层无回环 HTTP / watcher / SSE 订阅，事件流未观察，不称「无痕迹」。
  }, 30_000);
});

describe('G09 库层：v1 混合盘面迁移 plan 拒绝（D / 规划只读）', () => {
  it('L2 planProjectMigration 抛 ProjectMigrationError(reason=mixed-version)；精确 reason/detail/name/message/path；全树零变化', async () => {
    const root = await makeTempDir('mixed-version-boundary', created);
    await setupMixedV1(root);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);
    const expectedPath = join(root, 'content', 'pages', `${V2_PAGE}.md`);

    await expect(planProjectMigration(root)).rejects.toMatchObject({
      name: 'ProjectMigrationError',
      reason: 'mixed-version',
      detail: 'v1 project contains v2 page',
      path: expectedPath,
      message: `project migration mixed-version: ${expectedPath} (v1 project contains v2 page)`,
    });

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactOrLock(root);
    expect(existsSync(join(root, '.git'))).toBe(false);
    // traces 轴：同上，未观察事件流，不作无限化断言。
  }, 30_000);

  it('L4 真实 Git 基线：init + config + add + commit 后 plan 抛错，HEAD 与 status 原字节前后相等', async () => {
    const root = await makeTempDir('mixed-version-boundary', created);
    await setupMixedV1(root);
    const git = (args: readonly string[]): Buffer =>
      Buffer.from(
        execFileSync('git', [...args], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }),
      );
    const gitText = (args: readonly string[]): string =>
      execFileSync('git', [...args], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();

    git(['init', '-q']);
    const settings: readonly (readonly [string, string])[] = [
      ['user.name', 'G09 测试用户'],
      ['user.email', 'g09@example.invalid'],
      ['commit.gpgsign', 'false'],
      ['core.autocrlf', 'false'],
    ];
    for (const [key, value] of settings) git(['config', key, value]);
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'G09 baseline']);
    const headBefore = gitText(['rev-parse', 'HEAD']);
    const statusBefore = git(['status', '--porcelain', '-z', '-uall']);
    // `.git` 内部不进全树 bytes 快照，由下面 Git 命令轴单独断言。
    const treeBefore = await snapshotTree(root, ['.git']);
    const dirsBefore = await snapshotDirs(root, ['.git']);

    await expect(planProjectMigration(root)).rejects.toMatchObject({
      reason: 'mixed-version',
      path: join(root, 'content', 'pages', `${V2_PAGE}.md`),
    });

    // Git 轴：真实基线存在，HEAD 与 status 原字节相等（不声称 `.git` 内部字节不变）。
    expect(existsSync(join(root, '.git'))).toBe(true);
    expect(gitText(['rev-parse', 'HEAD'])).toBe(headBefore);
    expect(git(['status', '--porcelain', '-z', '-uall']).equals(statusBefore)).toBe(true);
    // source / artifact / runtime-lock 轴
    await expectSourceUnchanged(root, treeBefore, dirsBefore, ['.git']);
    expectNoArtifactOrLock(root);
    // traces 轴：库层无 HTTP / watcher / SSE 订阅，事件流未观察。
  }, 30_000);
});

describe('G09 库层：合法混版页与语法 / 形状坏页分层（C / 独立盘面独立入口）', () => {
  it('L3 合法 v2 页 kind=v2 且 layout.mode=blocks；两坏页各自抛 ProjectFileError(invalid-shape)，与 Studio 跳过层不同', async () => {
    // R1 返修：三个独立盘面各自在 setup 完成后、被测 readPageDocument 之前取 source 基线，
    // 并在该盘面成功 / 精确 rejects 断言后逐盘调用既有 expectSourceUnchanged。
    // 基线不含 setup 自身的合法写盘，也不把入口之前已发生的行为并入只读保证。
    const goodRoot = await makeTempDir('mixed-version-boundary', created);
    await writeSampleProject(goodRoot);
    await writePage(goodRoot, V2_PAGE, v2Page(V2_PAGE));
    const goodTreeBefore = await snapshotTree(goodRoot);
    const goodDirsBefore = await snapshotDirs(goodRoot);
    const good = await readPageDocument(goodRoot, V2_PAGE);
    expect(good.kind).toBe('v2');
    if (good.kind === 'v2') expect(good.value.layout.mode).toBe('blocks');
    await expectSourceUnchanged(goodRoot, goodTreeBefore, goodDirsBefore);

    const shapeRoot = await makeTempDir('mixed-version-boundary', created);
    await writeSampleProject(shapeRoot);
    await writePage(shapeRoot, BAD_SHAPE, { ...v1Page(BAD_SHAPE), title: 42 });
    const shapeTreeBefore = await snapshotTree(shapeRoot);
    const shapeDirsBefore = await snapshotDirs(shapeRoot);
    await expect(readPageDocument(shapeRoot, BAD_SHAPE)).rejects.toMatchObject<
      Partial<ProjectFileError>
    >({ name: 'ProjectFileError', reason: 'invalid-shape' });
    await expectSourceUnchanged(shapeRoot, shapeTreeBefore, shapeDirsBefore);

    const syntaxRoot = await makeTempDir('mixed-version-boundary', created);
    await writeSampleProject(syntaxRoot);
    await writeRawPage(syntaxRoot, BAD_SYNTAX, '# 这一页没有 frontmatter\n');
    const syntaxTreeBefore = await snapshotTree(syntaxRoot);
    const syntaxDirsBefore = await snapshotDirs(syntaxRoot);
    await expect(readPageDocument(syntaxRoot, BAD_SYNTAX)).rejects.toMatchObject<
      Partial<ProjectFileError>
    >({
      name: 'ProjectFileError',
      reason: 'invalid-shape',
      detail: 'page frontmatter must be an object',
    });
    await expectSourceUnchanged(syntaxRoot, syntaxTreeBefore, syntaxDirsBefore);

    for (const root of [goodRoot, shapeRoot, syntaxRoot]) {
      // 三个盘面均未建仓、无产物、无锁；库层入口只读，事件流未观察。
      expectNoArtifactOrLock(root);
      expect(existsSync(join(root, '.git'))).toBe(false);
    }
  }, 30_000);
});

describe('G09 库层：v2 项目 plan 早退（E / 与 v1 拒绝分列）', () => {
  it('L5 v2 项目混 1 合法 v1 页 → already-v2，无 plan 字段；入口不读页，不是全页一致性审计', async () => {
    const root = await makeTempDir('mixed-version-boundary', created);
    await setupV2Project(root, 'mixed-version-early-v2');
    await writePage(root, V1_IN_V2, v1Page(V1_IN_V2));
    expect((await readPageDocument(root, V1_IN_V2)).kind).toBe('v1');
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const planned = await planProjectMigration(root);
    expect(planned.ok).toBe(true);
    expect(planned).toMatchObject({
      value: { status: 'already-v2', project: { schemaVersion: 2 } },
    });
    if (planned.ok) expect(Object.keys(planned.value)).not.toContain('plan');

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactOrLock(root);
    expect(existsSync(join(root, '.git'))).toBe(false);
    // traces 轴：库层无 HTTP / watcher / SSE 订阅，事件流未观察。
    // 政策边界：早退不构成混版许可、不批准自动修复，不调用 apply。
  }, 30_000);

  it('L6 v2 项目 + 1 形状坏页仍 already-v2（坏页与 plan 早退独立说明：入口根本不读页）', async () => {
    const root = await makeTempDir('mixed-version-boundary', created);
    await setupV2Project(root, 'mixed-version-early-bad');
    await writePage(root, BAD_SHAPE, { ...v1Page(BAD_SHAPE), title: 42 });
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const planned = await planProjectMigration(root);
    expect(planned.ok).toBe(true);
    expect(planned).toMatchObject({ value: { status: 'already-v2' } });

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactOrLock(root);
    expect(existsSync(join(root, '.git'))).toBe(false);
    // 本例的坏页只用于证明「plan 早退不读页」，不并入 C 的坏页跳过层，也不是修复许可。
  }, 30_000);
});

describe('G09 库层：干净 v1 / 干净 v2 控制（F / 规划只读）', () => {
  it('L7 干净 v1 → planned（from=1 to=2、uuid planId、summary、requiresLegacyStyleFamilyReview），不调用 apply', async () => {
    const root = await makeTempDir('mixed-version-boundary', created);
    await setupCleanV1(root);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const planned = await planProjectMigration(root);
    expect(planned.ok).toBe(true);
    if (!planned.ok || planned.value.status !== 'planned') throw new Error('unreachable');
    expect(planned.value.plan.from).toBe(1);
    expect(planned.value.plan.to).toBe(2);
    expect(typeof planned.value.plan.migrationId).toBe('string');
    expect(planned.value.plan.migrationId.length).toBeGreaterThan(0);
    expect(planned.value.plan.summary.pageCount).toBe(1);
    expect(planned.value.plan.requiresLegacyStyleFamilyReview).toBe(true);

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactOrLock(root);
    expect(existsSync(join(root, '.git'))).toBe(false);
    // traces 轴：库层无 HTTP / watcher / SSE 订阅，事件流未观察。
  }, 30_000);

  it('L8 干净 v2 → already-v2，全树零变化', async () => {
    const root = await makeTempDir('mixed-version-boundary', created);
    await setupV2Project(root, 'mixed-version-clean-v2');
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const planned = await planProjectMigration(root);
    expect(planned.ok).toBe(true);
    expect(planned).toMatchObject({ value: { status: 'already-v2' } });

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactOrLock(root);
    expect(existsSync(join(root, '.git'))).toBe(false);
  }, 30_000);
});

describe('私有快照助手自证（助手证据，非产品断言；与业务例分列）', () => {
  it('L9 完全一致通过；新增/删除空目录、新增文件、字节变化、文件→目录、目录→文件翻转全部可检出', async () => {
    const scratch = await makeTempDir('mixed-version-boundary', created);
    await writeFile(join(scratch, 'a.txt'), 'one', 'utf8');
    await mkdir(join(scratch, 'empty1'));
    const before = await snapshotTree(scratch);
    const dirsBefore = await snapshotDirs(scratch);

    // 对照：完全一致 → 不抛。
    expectTreesEqual(before, await snapshotTree(scratch));
    expect(await snapshotDirs(scratch)).toEqual(dirsBefore);

    // 1. 新增空目录。
    await mkdir(join(scratch, 'empty2'));
    const withEmptyDir = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withEmptyDir)).toThrow();
    expect(await snapshotDirs(scratch)).not.toEqual(dirsBefore);
    await rm(join(scratch, 'empty2'), { recursive: true, force: true });

    // 2. 删除空目录。
    await rm(join(scratch, 'empty1'), { recursive: true, force: true });
    const withoutEmptyDir = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withoutEmptyDir)).toThrow();
    expect(await snapshotDirs(scratch)).not.toEqual(dirsBefore);
    await mkdir(join(scratch, 'empty1'));

    // 3. 新增文件。
    await writeFile(join(scratch, 'b.txt'), 'two', 'utf8');
    const withNewFile = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withNewFile)).toThrow();
    await rm(join(scratch, 'b.txt'), { force: true });

    // 4. 字节变化。
    await writeFile(join(scratch, 'a.txt'), 'changed', 'utf8');
    const withChangedBytes = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withChangedBytes)).toThrow();
    await writeFile(join(scratch, 'a.txt'), 'one', 'utf8');

    // 5. 文件 → 目录类型翻转（键集合不变，kind 变）。
    await rm(join(scratch, 'a.txt'), { force: true });
    await mkdir(join(scratch, 'a.txt'));
    const fileToDir = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, fileToDir)).toThrow();
    await rm(join(scratch, 'a.txt'), { recursive: true, force: true });
    await writeFile(join(scratch, 'a.txt'), 'one', 'utf8');

    // 6. 目录 → 文件类型翻转。
    await rm(join(scratch, 'empty1'), { recursive: true, force: true });
    await writeFile(join(scratch, 'empty1'), 'now a file', 'utf8');
    const dirToFile = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, dirToFile)).toThrow();

    // 收尾：还原后再次完全一致，证明助手不是恒抛。
    await rm(join(scratch, 'empty1'), { force: true });
    await mkdir(join(scratch, 'empty1'));
    expectTreesEqual(before, await snapshotTree(scratch));
  }, 30_000);
});
