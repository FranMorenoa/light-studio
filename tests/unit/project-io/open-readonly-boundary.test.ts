/**
 * W16 S7 P3 · G14 打开 / 状态 / 迁移计划只读边界（project-io **真实库层半边**）。
 *
 * 这是当前实现事实的回归，不是产品修复、不是 Q08 修复策略的许可，也不新增产品写入 / 恢复入口。
 * 覆盖 compatibility-matrix.json gaps:G14 在库层可确认的部分，并把旧矩阵「只比一个夹具一次
 * plan 的三文件字节」扩到**字节 + 类型 + 目录 + mtime + 事务现场 + Git** 六条轴：
 * - L1（A）干净 v1：真实 `readProjectDocument` 只读；`rawText` 与磁盘字节一致。
 * - L2（A）干净 v1：真实 `planProjectMigration` → `planned`，计划字段按当前实现精确断言；
 *   **不断言两次 UUID 相等**，不调用 `applyProjectMigration`。
 * - L3（A）合法 v2：真实 `writeProjectV2` + `readProjectDocument` 复核 `kind=v2`、
 *   真实 `writeFrontMatter` + `readPageDocument` 复核 `kind=v2` → plan `already-v2` 早退；
 *   早退不等于全页一致性审计，不构成混版许可。
 * - L4（A 拒绝盘面）`schemaVersion: 3` 合法 JSON → `readProjectDocument` 返回
 *   `project.schema_too_new`（不抛）；`planProjectMigration` 原样返回同一失败。
 *   **两个入口各自「基线→调用→立即比较」**，不用后者结束后的单次比较冒充前者证据。
 * - L5（E 存量现场控制）在临时夹具构造 `.txn/` 与 `migrations/` **哨兵**（明示非合法事务），
 *   证明 `readProjectDocument` / `planProjectMigration` 不隐式 recover、不删 `.txn`、不重写存量字节；
 *   **每个入口后都重查一次存量现场**；不手写真项目锁，不调用 recover / apply。
 * - L6（F Git 轴）真实 `git init` + config + add + commit 基线；**两个入口分别**比较 HEAD、
 *   `status --porcelain -z -uall` 原字节、`ls-files -s`（index）原字节与源快照。
 * - L7（G 助手自证）与业务例分列：结构增删、类型双向翻转、字节变化、**内容与路径相同仅 mtime 改变**
 *   （文件 / 目录 / 根）全部可检出；每项都「恢复现场 → 重新取基线 → 单一变异」，并断言
 *   `diffTrees` 的差异**恰为目标项**，避免用先前残留差异冒充目标因果。
 *
 * 五轴统一口径（每例结尾逐轴列明，不笼统说「全轴零写」）：
 * - source：全树相对 POSIX 路径条目集合（含根 `'.'`），每条记 `kind` + 文件 `bytes` +
 *   `mtimeMs`；目录集合单独排序比对；`skipDirs` 只用于 L6 把 `.git` 内部排除出 bytes 轴；
 * - artifact：显式断言 `migrations/` / `exports/` / `dist/` / `.trash/` / `.txn/` 不存在
 *   （L5 例外：哨兵场景断言「保持原样」，不冒充「不存在」）；
 * - Git：L6 有真实基线；其余夹具未建仓，只写「流程未创建 `.git`」；
 * - runtime-lock：`.lock` 前后不存在；
 * - traces：库层无回环 HTTP / watcher / SSE 订阅，事件流未观察，不作「无痕迹」或无限化断言。
 *
 * mtime 口径：`stat().mtimeMs` 精确相等比较，不加容差；不纳入 atime / ctime / birthtime；
 * 不用 sleep 猜时钟。setup 末尾把文件 mtime 固定到 2020-01-01（目录尝试固定，平台拒绝时
 * 仍按实际 stat 值比较），使「入口重写相同字节」也能被检出。
 *
 * 比较基线一律取在 setup（含固定 mtime、合法 v2 的 reader 复核）之后、**对应被测入口之前**；
 * 例内有两个入口时，第二个入口重新取自己的基线，不复用第一个入口的基线。
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import {
  planProjectMigration,
  readPageDocument,
  readProjectDocument,
  writeFrontMatter,
  writeProjectV2,
} from '../../../packages/project-io/src/index.js';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTempDir, removeTempDir, writeSampleProject } from './helpers.js';

/** 26 字符 Crockford ULID（`zId`：`^[0-9A-HJKMNP-TV-Z]{26}$`），与既有 G09 测试不重名。 */
const V1_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DQ101';
const V2_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DQ102';

const CREATED: string[] = [];
afterEach(async () => {
  for (const dir of CREATED.splice(0)) await removeTempDir(dir);
});

const FROZEN_STAMP = new Date('2020-01-01T00:00:00.000Z');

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

/** 干净 v1：真实 `project.json` + 一个合法 v1 页。 */
async function setupCleanV1(root: string): Promise<void> {
  await writeSampleProject(root);
  await writePage(root, V1_PAGE, v1Page(V1_PAGE));
}

/** 合法 v2 项目 + 一个合法 v2 页；两处都经真实 reader 复核，不只改 schemaVersion 伪装。 */
async function setupV2Project(root: string, name: string): Promise<void> {
  await writeProjectV2(root, v2Project(name));
  const document = await readProjectDocument(root);
  expect(document.ok).toBe(true);
  if (document.ok) expect(document.value.kind).toBe('v2');
  await writePage(root, V2_PAGE, v2Page(V2_PAGE));
  expect((await readPageDocument(root, V2_PAGE)).kind).toBe('v2');
}

// —— 私有类型感知快照助手（业务例与自证分列） ——

interface TreeEntry {
  readonly kind: 'file' | 'dir';
  readonly bytes?: Buffer;
  readonly mtimeMs: number;
}

const ROOT_KEY = '.';

/**
 * `skipDirs` 只用于 L6 把 `.git` 内部排除出 bytes / mtime 轴（Git 轴另有命令断言）。
 * 根自身以 `'.'` 入表，`mtimeMs` 一并记录。
 */
async function snapshotTree(
  root: string,
  skipDirs: readonly string[] = [],
): Promise<Map<string, TreeEntry>> {
  const out = new Map<string, TreeEntry>();
  const rootInfo = await stat(root);
  out.set(ROOT_KEY, { kind: 'dir', mtimeMs: rootInfo.mtimeMs });
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const rel = relative(root, full).split(sep).join('/');
      if (entry.isDirectory()) {
        if (skipDirs.includes(rel)) continue;
        const info = await stat(full);
        out.set(rel, { kind: 'dir', mtimeMs: info.mtimeMs });
        await walk(full);
      } else if (entry.isFile()) {
        const info = await stat(full);
        out.set(rel, { kind: 'file', bytes: await readFile(full), mtimeMs: info.mtimeMs });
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
      if (!entry.isDirectory()) continue;
      const full = join(dir, entry.name);
      const rel = relative(root, full).split(sep).join('/');
      if (skipDirs.includes(rel)) continue;
      out.push(rel);
      await walk(full);
    }
  }
  await walk(root);
  return out.sort();
}

interface DiffOptions {
  /** 是否把 `mtimeMs` 纳入差异；结构自证用 `false` 单独证结构因果。 */
  readonly mtime?: boolean;
}

/**
 * 枚举两棵树的全部差异而不短路：键集合（`+key` / `-key`）、`kind`、`mtimeMs`、文件字节。
 * 自证用它断言「差异恰为目标项」——把「目标变化是失败原因」写成可复算的差分，而不是
 * 只看一个 `toThrow()`（后者可能由先前变异的残留差异造成）。
 */
function diffTrees(
  before: Map<string, TreeEntry>,
  after: Map<string, TreeEntry>,
  options: DiffOptions = {},
): string[] {
  const withMtime = options.mtime !== false;
  const diffs: string[] = [];
  const keys = [...new Set([...before.keys(), ...after.keys()])].sort();
  for (const key of keys) {
    const a = before.get(key);
    const b = after.get(key);
    if (a === undefined) {
      diffs.push(`+${key}`);
      continue;
    }
    if (b === undefined) {
      diffs.push(`-${key}`);
      continue;
    }
    if (a.kind !== b.kind) {
      diffs.push(`kind:${key}`);
      continue;
    }
    if (withMtime && a.mtimeMs !== b.mtimeMs) diffs.push(`mtime:${key}`);
    if (a.kind === 'file' && !(b.bytes as Buffer).equals(a.bytes as Buffer)) {
      diffs.push(`bytes:${key}`);
    }
  }
  return diffs;
}

/** 键集合、类型、文件字节、**文件与目录 mtime（含根）** 全等；差异一次性列出。 */
function expectTreesEqual(before: Map<string, TreeEntry>, after: Map<string, TreeEntry>): void {
  expect(diffTrees(before, after), '树快照应完全一致（键集合 / kind / mtime / bytes）').toEqual([]);
}

/** artifact 目录轴 + runtime-lock 轴。L5 哨兵场景不用本助手。 */
function expectNoArtifactOrLock(root: string): void {
  for (const name of ['migrations', 'exports', 'dist', '.trash', '.txn']) {
    expect(existsSync(join(root, name)), `artifact 目录 ${name} 不应被创建`).toBe(false);
  }
  expect(existsSync(join(root, '.lock')), 'runtime-lock .lock 不应出现').toBe(false);
}

async function expectSourceUnchanged(
  root: string,
  before: Map<string, TreeEntry>,
  dirsBefore: readonly string[],
  skipDirs: readonly string[] = [],
): Promise<void> {
  expectTreesEqual(before, await snapshotTree(root, skipDirs));
  expect(await snapshotDirs(root, skipDirs)).toEqual([...dirsBefore]);
}

/**
 * 把 setup 产物固定到明确旧值：文件必设；目录与根尝试设置（平台 / 句柄可能拒绝），
 * 拒绝时基线仍取实际 `stat` 值——**不放宽成「仅字节相同」**，因为入口是否改动目录
 * mtime 仍可独立比较。
 */
async function freezeMtimes(root: string): Promise<void> {
  const files: string[] = [];
  const dirs: string[] = [];
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        dirs.push(full);
        await walk(full);
      } else if (entry.isFile()) {
        files.push(full);
      }
    }
  }
  await walk(root);
  for (const file of files) await utimes(file, FROZEN_STAMP, FROZEN_STAMP);
  for (const dir of dirs.reverse()) {
    try {
      await utimes(dir, FROZEN_STAMP, FROZEN_STAMP);
    } catch {
      // 目录句柄被占用（杀软 / 索引器）；基线取实际 stat 值，mtime 轴不放弃。
    }
  }
  try {
    await utimes(root, FROZEN_STAMP, FROZEN_STAMP);
  } catch {
    // 同上。
  }
}

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

describe('G14 库层 A：干净 v1 的读取与计划只读', () => {
  it('L1 readProjectDocument=kind:v1、rawText=磁盘字节；source/artifact/Git/锁五轴零变化（含 mtime）', async () => {
    const root = await makeTempDir('open-readonly-boundary', CREATED);
    await setupCleanV1(root);
    await freezeMtimes(root);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);
    const diskText = await readFile(join(root, 'project.json'), 'utf8');

    const document = await readProjectDocument(root);
    expect(document.ok).toBe(true);
    if (!document.ok) throw new Error('unreachable');
    expect(document.value.kind).toBe('v1');
    if (document.value.kind === 'v1') {
      expect(document.value.value.schemaVersion).toBe(1);
      expect(document.value.rawText).toBe(diskText);
    }

    // source 轴：键集合 / kind / bytes / 文件与目录 mtime（含根）
    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    // artifact / runtime-lock 轴
    expectNoArtifactOrLock(root);
    // Git 轴：本夹具未建仓，只能说「流程未创建 .git」。
    expect(existsSync(join(root, '.git'))).toBe(false);
    // traces 轴：库层无 HTTP / watcher / SSE 订阅，事件流未观察。
  }, 30_000);

  it('L2 planProjectMigration=planned；from/to/planId/summary/pages 精确；source 五轴零变化；不调用 apply', async () => {
    const root = await makeTempDir('open-readonly-boundary', CREATED);
    await setupCleanV1(root);
    await freezeMtimes(root);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);
    const pageText = await readFile(join(root, 'content', 'pages', `${V1_PAGE}.md`), 'utf8');

    const planned = await planProjectMigration(root);
    expect(planned.ok).toBe(true);
    if (!planned.ok || planned.value.status !== 'planned') throw new Error('unreachable');
    const plan = planned.value.plan;
    expect(plan.from).toBe(1);
    expect(plan.to).toBe(2);
    expect(typeof plan.migrationId).toBe('string');
    expect(plan.migrationId.length).toBeGreaterThan(0);
    expect(plan.summary.pageCount).toBe(1);
    expect(plan.summary.moduleCount).toBe(0);
    expect(plan.summary.legacyBodyCount).toBe(1);
    expect(plan.summary.legacyLayoutCount).toBe(0);
    expect(plan.requiresLegacyStyleFamilyReview).toBe(true);
    expect(plan.sourceProjectSha256).toBe(
      sha256(await readFile(join(root, 'project.json'), 'utf8')),
    );
    expect(plan.pages).toHaveLength(1);
    const pagePlan = plan.pages[0];
    if (pagePlan === undefined) throw new Error('unreachable');
    expect(pagePlan.relativePath).toBe(`content/pages/${V1_PAGE}.md`);
    expect(pagePlan.sourceSha256).toBe(sha256(pageText));
    expect(pagePlan.sourceText).toBe(pageText);
    // 计划只在内存里算：不产生 nextText 之外的落盘，也不调用 apply。

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactOrLock(root);
    expect(existsSync(join(root, '.git'))).toBe(false);
    // traces 轴：库层无 HTTP / watcher / SSE 订阅，事件流未观察。
  }, 30_000);
});

describe('G14 库层 A：合法 v2 的 plan 早退与拒绝盘面', () => {
  it('L3 合法 v2（真实 writer+reader 复核）→ already-v2、无 plan 字段；source 五轴零变化', async () => {
    const root = await makeTempDir('open-readonly-boundary', CREATED);
    await setupV2Project(root, 'g14-already-v2');
    await freezeMtimes(root);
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
    // 早退发生在 readPageDocuments 之前：不是全页一致性审计，不批准混版、不构成自动修复许可。
  }, 30_000);

  it('L4 schemaVersion:3 → read 与 plan 各自「基线→调用→立即比较」；均返回 project.schema_too_new；源零变化', async () => {
    const root = await makeTempDir('open-readonly-boundary', CREATED);
    await setupCleanV1(root);
    const current = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    current['schemaVersion'] = 3;
    await writeFile(join(root, 'project.json'), `${JSON.stringify(current, null, 2)}\n`, 'utf8');
    await freezeMtimes(root);
    const projectPath = join(root, 'project.json');

    // ① 读取入口：基线取在 readProjectDocument 之前，调用后立即比较。
    const beforeRead = await snapshotTree(root);
    const dirsRead = await snapshotDirs(root);
    const document = await readProjectDocument(root);
    expect(document.ok).toBe(false);
    if (document.ok) throw new Error('unreachable');
    expect(document.diagnostics).toHaveLength(1);
    const diagnostic = document.diagnostics[0];
    expect(diagnostic).toMatchObject({
      code: 'project.schema_too_new',
      severity: 'error',
      params: { found: 3, supported: 2 },
      target: { kind: 'project', id: 'project.json' },
    });
    expect(diagnostic?.evidence?.path).toBe(projectPath);
    await expectSourceUnchanged(root, beforeRead, dirsRead);

    // ② 计划入口：重新取自己的基线，不复用 ①。
    const beforePlan = await snapshotTree(root);
    const dirsPlan = await snapshotDirs(root);
    const planned = await planProjectMigration(root);
    expect(planned.ok).toBe(false);
    if (planned.ok) throw new Error('unreachable');
    expect(planned.diagnostics.map((entry) => entry.code)).toEqual(['project.schema_too_new']);
    await expectSourceUnchanged(root, beforePlan, dirsPlan);

    expectNoArtifactOrLock(root);
    expect(existsSync(join(root, '.git'))).toBe(false);
    // 拒绝不等于修复：本片不新增降版 / 隐式升级入口。
  }, 30_000);
});

describe('G14 库层 E：存量事务 / 产物现场不被隐式 recover', () => {
  it('L5 .txn 与 migrations 哨兵在 read / plan **各自**入口后 bytes/mtime/目录集合全等；.lock 不出现', async () => {
    const root = await makeTempDir('open-readonly-boundary', CREATED);
    await setupCleanV1(root);
    // 哨兵：明示不是合法事务 / 合法会话，只用于证明「读与计划不主动清理存量现场」。
    const txnSentinel = join(root, '.txn', 'g14-sentinel');
    await mkdir(join(txnSentinel, 'preimage'), { recursive: true });
    await writeFile(
      join(txnSentinel, 'manifest.json'),
      `${JSON.stringify({ sentinel: true, note: '夹具哨兵，非合法事务' }, null, 2)}\n`,
      'utf8',
    );
    await writeFile(join(txnSentinel, 'preimage', 'project.json'), '{"sentinel":true}\n', 'utf8');
    const migrationSentinel = join(root, 'migrations', 'g14-sentinel');
    await mkdir(migrationSentinel, { recursive: true });
    await writeFile(join(migrationSentinel, 'committed.json'), '{"sentinel":true}\n', 'utf8');
    await freezeMtimes(root);
    const txnBefore = await readFile(join(txnSentinel, 'manifest.json'));
    const preimageBefore = await readFile(join(txnSentinel, 'preimage', 'project.json'));
    const committedBefore = await readFile(join(migrationSentinel, 'committed.json'));

    /** 每次入口后都重查存量现场：字节、目录子项、锁与其余产物。 */
    async function expectSentinelIntact(stage: string): Promise<void> {
      expect(
        (await readFile(join(txnSentinel, 'manifest.json'))).equals(txnBefore),
        `${stage} 后 .txn 哨兵 manifest 字节应不变`,
      ).toBe(true);
      expect(
        (await readFile(join(txnSentinel, 'preimage', 'project.json'))).equals(preimageBefore),
        `${stage} 后 .txn 哨兵 preimage 字节应不变`,
      ).toBe(true);
      expect(
        (await readFile(join(migrationSentinel, 'committed.json'))).equals(committedBefore),
        `${stage} 后 migrations 哨兵字节应不变`,
      ).toBe(true);
      // 现场结构未被改写：没有新增 .txn / migrations 子项。
      expect((await readdir(join(root, '.txn'))).sort(), `${stage} 后 .txn 子项`).toEqual([
        'g14-sentinel',
      ]);
      expect(
        (await readdir(join(root, 'migrations'))).sort(),
        `${stage} 后 migrations 子项`,
      ).toEqual(['g14-sentinel']);
      // runtime-lock：没有真实会话，也没有被读入口顺手创建的项目锁。
      expect(existsSync(join(root, '.lock')), `${stage} 后 .lock 不应出现`).toBe(false);
      // artifact：哨兵存在是 setup 事实，不能写成「不存在」；其余产物目录仍不存在。
      for (const name of ['exports', 'dist', '.trash']) {
        expect(existsSync(join(root, name)), `${stage} 后 artifact 目录 ${name} 不应被创建`).toBe(
          false,
        );
      }
      expect(existsSync(join(root, '.git')), `${stage} 后流程不应创建 .git`).toBe(false);
    }

    // ① 读取入口。
    const beforeRead = await snapshotTree(root);
    const dirsRead = await snapshotDirs(root);
    await readProjectDocument(root);
    await expectSourceUnchanged(root, beforeRead, dirsRead);
    await expectSentinelIntact('read 入口');

    // ② 计划入口：重新取自己的基线，并再次重查存量现场。
    const beforePlan = await snapshotTree(root);
    const dirsPlan = await snapshotDirs(root);
    const planned = await planProjectMigration(root);
    expect(planned.ok).toBe(true);
    await expectSourceUnchanged(root, beforePlan, dirsPlan);
    await expectSentinelIntact('plan 入口');
    // 不调用 recoverProjectMigration / applyProjectMigration：本片不证明合法事务的恢复语义。
  }, 30_000);
});

describe('G14 库层 F：真实 Git 基线', () => {
  it('L6 init+config+add+commit 后 read / plan **各自**比较 HEAD、status 原字节、index 与源快照', async () => {
    const root = await makeTempDir('open-readonly-boundary', CREATED);
    await setupCleanV1(root);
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
      ['user.name', 'G14 测试用户'],
      ['user.email', 'g14@example.invalid'],
      ['commit.gpgsign', 'false'],
      ['core.autocrlf', 'false'],
    ];
    for (const [key, value] of settings) git(['config', key, value]);
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'G14 baseline']);

    const headBefore = gitText(['rev-parse', 'HEAD']);
    const statusBefore = git(['status', '--porcelain', '-z', '-uall']);
    const indexBefore = git(['ls-files', '-s']);

    /** 每段都重比 Git 三命令：HEAD、status 原字节、index 原字节。 */
    const assertGitUnchanged = (stage: string): void => {
      expect(gitText(['rev-parse', 'HEAD']), `${stage} 后 HEAD 应不变`).toBe(headBefore);
      expect(
        git(['status', '--porcelain', '-z', '-uall']).equals(statusBefore),
        `${stage} 后 status 原字节应不变`,
      ).toBe(true);
      expect(git(['ls-files', '-s']).equals(indexBefore), `${stage} 后 index 原字节应不变`).toBe(
        true,
      );
    };

    // ① 读取入口。
    const beforeReadTree = await snapshotTree(root, ['.git']);
    const dirsReadTree = await snapshotDirs(root, ['.git']);
    await readProjectDocument(root);
    assertGitUnchanged('read 入口');
    await expectSourceUnchanged(root, beforeReadTree, dirsReadTree, ['.git']);

    // ② 计划入口：重新取源快照基线，再比一次 Git 三命令。
    const beforePlanTree = await snapshotTree(root, ['.git']);
    const dirsPlanTree = await snapshotDirs(root, ['.git']);
    const planned = await planProjectMigration(root);
    expect(planned.ok).toBe(true);
    assertGitUnchanged('plan 入口');
    await expectSourceUnchanged(root, beforePlanTree, dirsPlanTree, ['.git']);

    // `.git` 内部不进全树 bytes / mtime 快照，由上面三条 Git 命令分别在两个入口后断言。
    expect(existsSync(join(root, '.git'))).toBe(true);
    expect(existsSync(join(root, '.lock'))).toBe(false);
    // 临时夹具的提交不等于允许提交本工作树。
  }, 30_000);
});

describe('G14 私有快照助手自证（助手证据，非产品断言；与业务例分列）', () => {
  it('L7 结构增删 / 类型双向翻转 / 字节变化 / 仅 mtime 改变（文件、目录、根）均以独立基线自证', async () => {
    // —— 结构轴：每项「恢复现场 → 重新取基线 → 施加单一变异 → 差异恰为目标项」 ——
    // 结构视图忽略 mtime：任何文件系统操作都会改写父目录 mtime，那属于 mtime 轴，不是结构因果。
    const structure = await makeTempDir('open-readonly-boundary', CREATED);
    await writeFile(join(structure, 'a.txt'), 'one', 'utf8');
    await mkdir(join(structure, 'empty1'));
    const structureView: DiffOptions = { mtime: false };

    // 对照：完全一致 → 差异为空且助手不抛。
    {
      const baseline = await snapshotTree(structure);
      const dirsBaseline = await snapshotDirs(structure);
      expect(diffTrees(baseline, await snapshotTree(structure), structureView)).toEqual([]);
      expectTreesEqual(baseline, await snapshotTree(structure));
      expect(await snapshotDirs(structure)).toEqual(dirsBaseline);
    }

    // 1. 新增空目录 → 结构差异恰为 `+empty2`。
    {
      const baseline = await snapshotTree(structure);
      const dirsBaseline = await snapshotDirs(structure);
      await mkdir(join(structure, 'empty2'));
      const after = await snapshotTree(structure);
      expect(() => expectTreesEqual(baseline, after)).toThrow();
      expect(diffTrees(baseline, after, structureView)).toEqual(['+empty2']);
      expect(await snapshotDirs(structure)).not.toEqual(dirsBaseline);
      await rm(join(structure, 'empty2'), { recursive: true, force: true });
    }

    // 2. 删除空目录 → 结构差异恰为 `-empty1`。
    {
      const baseline = await snapshotTree(structure);
      const dirsBaseline = await snapshotDirs(structure);
      await rm(join(structure, 'empty1'), { recursive: true, force: true });
      const after = await snapshotTree(structure);
      expect(() => expectTreesEqual(baseline, after)).toThrow();
      expect(diffTrees(baseline, after, structureView)).toEqual(['-empty1']);
      expect(await snapshotDirs(structure)).not.toEqual(dirsBaseline);
      await mkdir(join(structure, 'empty1'));
    }

    // 3. 新增文件 → 结构差异恰为 `+b.txt`。
    {
      const baseline = await snapshotTree(structure);
      await writeFile(join(structure, 'b.txt'), 'two', 'utf8');
      const after = await snapshotTree(structure);
      expect(() => expectTreesEqual(baseline, after)).toThrow();
      expect(diffTrees(baseline, after, structureView)).toEqual(['+b.txt']);
      expect(after.get('b.txt')?.kind).toBe('file');
      await rm(join(structure, 'b.txt'), { force: true });
    }

    // 4. 字节变化：同路径同类型 → 结构差异恰为 `bytes:a.txt`。
    {
      const baseline = await snapshotTree(structure);
      await writeFile(join(structure, 'a.txt'), 'changed', 'utf8');
      const after = await snapshotTree(structure);
      expect(() => expectTreesEqual(baseline, after)).toThrow();
      expect(diffTrees(baseline, after, structureView)).toEqual(['bytes:a.txt']);
      expect(after.get('a.txt')?.bytes?.toString()).toBe('changed');
      await writeFile(join(structure, 'a.txt'), 'one', 'utf8');
    }

    // 5. 文件 → 目录类型翻转：键集合不变 → 结构差异恰为 `kind:a.txt`。
    {
      const baseline = await snapshotTree(structure);
      await rm(join(structure, 'a.txt'), { force: true });
      await mkdir(join(structure, 'a.txt'));
      const after = await snapshotTree(structure);
      expect(after.get('a.txt')?.kind).toBe('dir');
      expect(() => expectTreesEqual(baseline, after)).toThrow();
      expect(diffTrees(baseline, after, structureView)).toEqual(['kind:a.txt']);
      await rm(join(structure, 'a.txt'), { recursive: true, force: true });
      await writeFile(join(structure, 'a.txt'), 'one', 'utf8');
    }

    // 6. 目录 → 文件类型翻转 → 结构差异恰为 `kind:empty1`。
    {
      const baseline = await snapshotTree(structure);
      await rm(join(structure, 'empty1'), { recursive: true, force: true });
      await writeFile(join(structure, 'empty1'), 'now a file', 'utf8');
      const after = await snapshotTree(structure);
      expect(after.get('empty1')?.kind).toBe('file');
      expect(() => expectTreesEqual(baseline, after)).toThrow();
      expect(diffTrees(baseline, after, structureView)).toEqual(['kind:empty1']);
    }

    // —— mtime 轴：每项「恢复 → 重新取基线 → 单一 utimes → 完整视图差异恰为目标」 ——
    const times = await makeTempDir('open-readonly-boundary', CREATED);
    await writeFile(join(times, 'a.txt'), 'same', 'utf8');
    await mkdir(join(times, 'sub'));
    await writeFile(join(times, 'sub', 'b.txt'), 'same', 'utf8');
    const atime = new Date('2021-06-01T00:00:00.000Z');
    const later = new Date('2021-06-01T01:00:00.000Z');
    await utimes(join(times, 'a.txt'), atime, atime);
    await utimes(join(times, 'sub', 'b.txt'), atime, atime);
    await utimes(join(times, 'sub'), atime, atime);
    await utimes(times, atime, atime);

    // 7. 内容与路径完全相同，仅文件 mtime 改变 → 完整视图差异恰为 `mtime:a.txt`。
    {
      const baseline = await snapshotTree(times);
      expect(diffTrees(baseline, await snapshotTree(times))).toEqual([]);
      await utimes(join(times, 'a.txt'), atime, later);
      const after = await snapshotTree(times);
      expect(() => expectTreesEqual(baseline, after)).toThrow();
      expect(diffTrees(baseline, after)).toEqual(['mtime:a.txt']);
      expect(after.get('a.txt')?.bytes?.equals(baseline.get('a.txt')?.bytes as Buffer)).toBe(true);
      await utimes(join(times, 'a.txt'), atime, atime);
    }

    // 8. 仅目录 mtime 改变 → 完整视图差异恰为 `mtime:sub`。
    {
      const baseline = await snapshotTree(times);
      await utimes(join(times, 'sub'), atime, later);
      const after = await snapshotTree(times);
      expect(() => expectTreesEqual(baseline, after)).toThrow();
      expect(diffTrees(baseline, after)).toEqual(['mtime:sub']);
      await utimes(join(times, 'sub'), atime, atime);
    }

    // 9. 仅根 mtime 改变 → 完整视图差异恰为 `mtime:.`。
    {
      const baseline = await snapshotTree(times);
      await utimes(times, atime, later);
      const after = await snapshotTree(times);
      expect(() => expectTreesEqual(baseline, after)).toThrow();
      expect(diffTrees(baseline, after)).toEqual(['mtime:.']);
      await utimes(times, atime, atime);
    }

    // 收尾：重建基线后自反通过，证明助手不是恒抛。
    const settled = await snapshotTree(times);
    expect(diffTrees(settled, await snapshotTree(times))).toEqual([]);
    expectTreesEqual(settled, await snapshotTree(times));
  }, 30_000);
});
