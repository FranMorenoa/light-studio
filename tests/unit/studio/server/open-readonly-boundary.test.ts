/**
 * W16 S7 P3 · G14 打开 / 状态 / 迁移计划只读边界（Studio **真实 `createStudioServer` + 回环 HTTP**）。
 *
 * 当前实现事实回归，不是产品修复；不新增产品写入 / 恢复入口，不实现 Q08 修复策略，
 * 不把「读取接纳」解释成「写入许可」。覆盖 compatibility-matrix.json gaps:G14 的 Studio 半边：
 * - S1（B）典型 v1：**分三段独立取证**——①服务启动后、首次 open 前 ②open 后、state 前
 *   ③state 后、plan 前；每段各自取基线并各自比较，**不先 open 再冒称覆盖 open**。
 * - S2（B）合法 v2：真实 `writeProjectV2` + `readProjectDocument` 复核 `kind=v2`，
 *   真实 `writeFrontMatter` + `readPageDocument` 复核 `kind=v2`；同样三段取证。
 * - S3（B 拒绝盘面）`schemaVersion: 3` 合法 JSON → `POST /api/open` 返回 HTTP **200**、
 *   `ok:false`、`errorKind='diagnostics'`、`project.schema_too_new`；拒绝路径同样不改源。
 * - S4（E 存量现场）`.txn/` 与 `migrations/` **哨兵**（明示非合法事务）在 open / state / plan
 *   三步后 bytes / mtime / 目录集合全等；不隐式 recover、不删除、不重写。
 * - S5（F Git 轴）真实 `git init` + config + add + commit；三步后 HEAD / status 原字节 /
 *   `ls-files -s`（index）均不变。
 * - S6（G 助手自证）与业务例分列：空目录增删、类型双向翻转、字节变化、**仅 mtime 改变**
 *   （文件 / 目录 / 根）全部可检出；每项「恢复现场 → 重新取基线 → 单一变异」，并断言
 *   `diffTrees` 的差异**恰为目标项**。另做一条 Studio 未 freeze 场景的 mtime 自然推进实测，
 *   把「同一时钟刻度内重写相同字节不可观察」写成限制，而不是已证明。
 *
 * 五轴统一口径（每例结尾逐轴列明）：
 * - source：全树相对 POSIX 路径条目集合（含根 `'.'`），每条记 `kind` + 文件 `bytes` +
 *   `mtimeMs`；目录集合单独排序比对；`skipDirs` 只用于 S5 把 `.git` 排除出 bytes 轴；
 *   `.studio/session.json` 由服务启动写入、落在基线之内，其 bytes / mtime 由 source 轴覆盖；
 * - artifact：显式断言 `migrations/` / `exports/` / `dist/` / `.trash/` / `.txn/` 不存在
 *   （S4 哨兵场景改为「保持原样」）；
 * - Git：S5 有真实基线；其余只写「流程未创建 `.git`」；
 * - runtime-lock：`.lock` 前后不存在；
 * - traces：回环 HTTP 响应本身即输出，**不称「无痕迹」**；本片不订阅 SSE，watcher 事件流
 *   未观察，不作无限化或「零事件」承诺。
 *
 * 信封口径：`state()` 的实现一定返回 `problems`（`loaded.value.issues`），因此 S1 / S2 必须
 * 显式断言该键**存在**且值为 `[]`，**不得**用 `problems ?? []` 把「字段缺失」当成「没有问题」；
 * `open()` 返回 `layersPayload` 不含 `problems`，该反例断言保留。
 *
 * mtime 口径：`stat().mtimeMs` 精确相等；不纳入 atime / ctime / birthtime；不用 sleep 猜时钟。
 * Studio 侧**不 freeze 夹具 mtime**——服务 watcher 会把逐文件 `utimes` 放大成事件风暴，反过来
 * 干扰同批并发的既有 Studio 测试（首败实测：`cp` / `chmod` 的 `UNKNOWN` 与 git 进程异常退出）。
 * 基线取 setup 与服务启动后的实际 `stat` 值，「入口是否改动 mtime」仍逐条可比较；「重写完全
 * 相同字节」的检出依赖 mtime 自然推进，本片只用 S6 的实测探测记录该限制，不写成绝对保证。
 * 库层无 watcher，保留 freeze。
 *
 * 比较基线一律取在 setup、服务启动、上一阶段请求完成之后、被测请求之前。
 * 每例在 `finally` 中立即停服，避免多实例同时存活抬高峰值（fail-safe 由 `afterAll` 兜底）。
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import {
  readPageDocument,
  readProjectDocument,
  writeFrontMatter,
  writeProjectV2,
} from '../../../../packages/project-io/src/index.js';

import { afterAll, describe, expect, it } from 'vitest';

import { api, freshDir, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

/** 26 字符 Crockford ULID，与既有 G09 测试不重名。 */
const V2_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DQ102';

const TYPICAL_PAGE_IDS = [
  '01JD8Q2W3X4Y5Z6A7B8C9DP001',
  '01JD8Q2W3X4Y5Z6A7B8C9DP002',
  '01JD8Q2W3X4Y5Z6A7B8C9DP003',
  '01JD8Q2W3X4Y5Z6A7B8C9DP004',
];

interface DiagnosticLike {
  code?: string;
  severity?: string;
  params?: unknown;
  target?: unknown;
}

interface Envelope {
  ok: boolean;
  errorKind?: string;
  params?: { reason?: string; stderrTail?: string };
  diagnostics?: DiagnosticLike[];
  value?: {
    root?: string;
    project?: { schemaVersion?: number };
    counts?: { pages: number; works: number; collections: number; assets: number };
    pages?: { id: string }[];
    problems?: { path: string; expected: string }[];
    status?: string;
    planId?: string;
    summary?: unknown;
    requiresLegacyStyleFamilyReview?: boolean;
  };
}

interface TreeEntry {
  readonly kind: 'file' | 'dir';
  readonly bytes?: Buffer;
  readonly mtimeMs: number;
}

const ROOT_KEY = '.';

// —— 私有类型感知快照助手（业务例与自证分列） ——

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
 * 自证用它断言「差异恰为目标项」，避免先前变异的残留差异被当作目标因果。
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

function expectTreesEqual(before: Map<string, TreeEntry>, after: Map<string, TreeEntry>): void {
  expect(diffTrees(before, after), '树快照应完全一致（键集合 / kind / mtime / bytes）').toEqual([]);
}

/** artifact 目录轴 + runtime-lock 轴 + Git 轴（无仓夹具）。S4 哨兵场景不用本助手。 */
function expectNoArtifactLockOrGit(root: string): void {
  for (const name of ['migrations', 'exports', 'dist', '.trash', '.txn']) {
    expect(existsSync(join(root, name)), `artifact 目录 ${name} 不应被创建`).toBe(false);
  }
  expect(existsSync(join(root, '.lock')), 'runtime-lock .lock 不应出现').toBe(false);
  expect(existsSync(join(root, '.git')), '流程不应创建 .git').toBe(false);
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

// —— 私有构造：真实 writer / reader 形状 ——

function v2Page(id: string): Record<string, unknown> {
  return {
    id,
    kind: 'custom',
    parentId: null,
    title: `v2 页 ${id}`,
    intro: { 'zh-CN': '说明' },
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
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: { id: 'black-gold', version: '1.0.0', digest: 'b'.repeat(64) },
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': {} },
  };
}

async function writeV2Project(root: string, name: string): Promise<void> {
  await writeProjectV2(root, v2Project(name));
  const document = await readProjectDocument(root);
  expect(document.ok).toBe(true);
  if (document.ok) expect(document.value.kind).toBe('v2');
}

async function resetPages(root: string): Promise<void> {
  const dir = join(root, 'content', 'pages');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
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

// —— 实例管理：每例即时停服，afterAll 只兜底未停的实例 ——

interface Instance {
  readonly server: StudioServer;
  readonly root: string;
}

const live: Instance[] = [];

afterAll(async () => {
  for (const instance of live.splice(0)) {
    await stopServer(instance.server, instance.root);
  }
});

async function start(name: string): Promise<Instance> {
  const instance = await startServerOnTypical(name);
  live.push(instance);
  return instance;
}

async function finish(instance: Instance): Promise<void> {
  const index = live.indexOf(instance);
  if (index >= 0) live.splice(index, 1);
  await stopServer(instance.server, instance.root);
}

describe('S1（B）典型 v1：open / state / plan 三段独立取证', () => {
  it('三段各自「基线→请求→比较」；open 不含 problems、state 有且为 []、plan planned 有 planId；五轴零变化（含 mtime）', async () => {
    const instance = await start('g14-s1-typical-v1');
    const { server, root } = instance;
    try {
      // ① 首次 open：基线必须取在 open 之前，不能先 open 再冒称覆盖。
      const beforeOpen = await snapshotTree(root);
      const dirsOpen = await snapshotDirs(root);
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect(opened.status).toBe(200);
      const openEnv = opened.json() as Envelope;
      expect(openEnv.ok).toBe(true);
      expect(openEnv.value?.project?.schemaVersion).toBe(1);
      expect(openEnv.value?.counts?.pages).toBe(4);
      // `open()` 返回 layersPayload，根本没有 problems 字段；显式断言，且不据此声称「无问题」。
      expect(Object.keys(openEnv.value ?? {})).not.toContain('problems');
      await expectSourceUnchanged(root, beforeOpen, dirsOpen);

      // ② state：基线取在 open 之后、state 之前。
      const beforeState = await snapshotTree(root);
      const dirsState = await snapshotDirs(root);
      const stateResponse = await api(server, 'GET', '/api/state');
      expect(stateResponse.status).toBe(200);
      const stateEnv = stateResponse.json() as Envelope;
      expect(stateEnv.ok).toBe(true);
      // `state()` 一定返回 problems；必须断言键**存在**且为 []，不能用 `?? []` 把缺失当空。
      expect(stateEnv.value).toBeDefined();
      expect(Object.keys(stateEnv.value ?? {})).toContain('problems');
      expect(stateEnv.value?.problems).toEqual([]);
      expect(stateEnv.value?.counts?.pages).toBe(4);
      expect((stateEnv.value?.pages ?? []).map((page) => page.id).sort()).toEqual(
        [...TYPICAL_PAGE_IDS].sort(),
      );
      await expectSourceUnchanged(root, beforeState, dirsState);

      // ③ plan：基线取在 state 之后、plan 之前。
      const beforePlan = await snapshotTree(root);
      const dirsPlan = await snapshotDirs(root);
      const planned = await api(server, 'POST', '/api/migration/plan', { body: {} });
      expect(planned.status).toBe(200);
      const planEnv = planned.json() as Envelope;
      expect(planEnv.ok).toBe(true);
      expect(planEnv.value?.status).toBe('planned');
      expect(typeof planEnv.value?.planId).toBe('string');
      expect((planEnv.value?.planId ?? '').length).toBeGreaterThan(0);
      expect(planEnv.value?.summary).toBeDefined();
      expect(planEnv.value?.requiresLegacyStyleFamilyReview).toBe(true);
      await expectSourceUnchanged(root, beforePlan, dirsPlan);

      // artifact / Git / runtime-lock 轴
      expectNoArtifactLockOrGit(root);
      // traces 轴：HTTP 响应本身即输出，不称「无痕迹」；本例未订阅 SSE，watcher 事件流未观察。
      // 规划只读：不调用 apply，不触发真实迁移 / 构建 / 导出任务。
    } finally {
      await finish(instance);
    }
  }, 60_000);
});

describe('S2（B）合法 v2：三段取证与 already-v2 早退', () => {
  it('真实 writer+reader 复核 v2；open schemaVersion=2、state 有 problems 且为 []、plan already-v2 无 planId；五轴零变化', async () => {
    const instance = await start('g14-s2-v2');
    const { server, root } = instance;
    try {
      await writeV2Project(root, 'g14-s2-v2');
      await resetPages(root);
      await writePage(root, V2_PAGE, v2Page(V2_PAGE));
      expect((await readPageDocument(root, V2_PAGE)).kind).toBe('v2');

      const beforeOpen = await snapshotTree(root);
      const dirsOpen = await snapshotDirs(root);
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect(opened.status).toBe(200);
      const openEnv = opened.json() as Envelope;
      expect(openEnv.ok).toBe(true);
      expect(openEnv.value?.project?.schemaVersion).toBe(2);
      expect(openEnv.value?.counts?.pages).toBe(1);
      expect(Object.keys(openEnv.value ?? {})).not.toContain('problems');
      await expectSourceUnchanged(root, beforeOpen, dirsOpen);

      const beforeState = await snapshotTree(root);
      const dirsState = await snapshotDirs(root);
      const stateResponse = await api(server, 'GET', '/api/state');
      expect(stateResponse.status).toBe(200);
      const stateEnv = stateResponse.json() as Envelope;
      expect(stateEnv.ok).toBe(true);
      // 同 S1：state 必须显式带 problems 键，且值为 []。
      expect(stateEnv.value).toBeDefined();
      expect(Object.keys(stateEnv.value ?? {})).toContain('problems');
      expect(stateEnv.value?.problems).toEqual([]);
      expect((stateEnv.value?.pages ?? []).map((page) => page.id)).toEqual([V2_PAGE]);
      await expectSourceUnchanged(root, beforeState, dirsState);

      const beforePlan = await snapshotTree(root);
      const dirsPlan = await snapshotDirs(root);
      const planned = await api(server, 'POST', '/api/migration/plan', { body: {} });
      expect(planned.status).toBe(200);
      const planEnv = planned.json() as Envelope;
      expect(planEnv.ok).toBe(true);
      expect(planEnv.value?.status).toBe('already-v2');
      expect(Object.keys(planEnv.value ?? {})).not.toContain('planId');
      await expectSourceUnchanged(root, beforePlan, dirsPlan);

      expectNoArtifactLockOrGit(root);
      // 读取接纳不等于写入许可；早退不是全页一致性审计，也不构成自动修复。
    } finally {
      await finish(instance);
    }
  }, 60_000);
});

describe('S3（B）拒绝盘面：未来版本 open 同样不改源', () => {
  it('schemaVersion:3 → HTTP 200 / ok:false / errorKind=diagnostics / project.schema_too_new；源零变化', async () => {
    const instance = await start('g14-s3-future');
    const { server, root } = instance;
    try {
      const current = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as Record<
        string,
        unknown
      >;
      current['schemaVersion'] = 3;
      await writeFile(join(root, 'project.json'), `${JSON.stringify(current, null, 2)}\n`, 'utf8');

      const beforeOpen = await snapshotTree(root);
      const dirsOpen = await snapshotDirs(root);
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      // 业务失败统一走 sendEnvelope 默认 200；不是 4xx / 5xx。
      expect(opened.status).toBe(200);
      const env = opened.json() as Envelope;
      expect(env.ok).toBe(false);
      expect(env.errorKind).toBe('diagnostics');
      const diagnostics = env.diagnostics ?? [];
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toMatchObject({
        code: 'project.schema_too_new',
        severity: 'error',
        params: { found: 3, supported: 2 },
        target: { kind: 'project', id: 'project.json' },
      });
      expect(env.value).toBeUndefined();
      expect(['schema', 'precondition', 'env']).not.toContain(env.errorKind);

      // 拒绝路径同样不改源：键集合 / kind / bytes / mtime（含根）全等。
      await expectSourceUnchanged(root, beforeOpen, dirsOpen);
      expectNoArtifactLockOrGit(root);
      // 拒绝不等于修复：本片不新增降版 / 隐式升级入口，不擅自把 diagnostics 改写为 schema。
    } finally {
      await finish(instance);
    }
  }, 60_000);
});

describe('S4（E）存量事务 / 产物现场：open → state → plan 不隐式 recover', () => {
  it('.txn 与 migrations 哨兵（非合法事务）三步后 bytes/mtime/目录集合全等；.lock 不出现', async () => {
    const instance = await start('g14-s4-sentinel');
    const { server, root } = instance;
    try {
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

      const manifestBefore = await readFile(join(txnSentinel, 'manifest.json'));
      const preimageBefore = await readFile(join(txnSentinel, 'preimage', 'project.json'));
      const committedBefore = await readFile(join(migrationSentinel, 'committed.json'));

      const beforeOpen = await snapshotTree(root);
      const dirsOpen = await snapshotDirs(root);
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect(opened.status).toBe(200);
      expect((opened.json() as Envelope).ok).toBe(true);
      await expectSourceUnchanged(root, beforeOpen, dirsOpen);

      const beforeState = await snapshotTree(root);
      const dirsState = await snapshotDirs(root);
      const stateResponse = await api(server, 'GET', '/api/state');
      expect(stateResponse.status).toBe(200);
      expect((stateResponse.json() as Envelope).ok).toBe(true);
      await expectSourceUnchanged(root, beforeState, dirsState);

      const beforePlan = await snapshotTree(root);
      const dirsPlan = await snapshotDirs(root);
      const planned = await api(server, 'POST', '/api/migration/plan', { body: {} });
      expect(planned.status).toBe(200);
      expect((planned.json() as Envelope).value?.status).toBe('planned');
      await expectSourceUnchanged(root, beforePlan, dirsPlan);

      // 哨兵原样：三步都没有隐式 recover、没有删 .txn、没有重写存量字节。
      expect((await readFile(join(txnSentinel, 'manifest.json'))).equals(manifestBefore)).toBe(
        true,
      );
      expect(
        (await readFile(join(txnSentinel, 'preimage', 'project.json'))).equals(preimageBefore),
      ).toBe(true);
      expect(
        (await readFile(join(migrationSentinel, 'committed.json'))).equals(committedBefore),
      ).toBe(true);
      expect((await readdir(join(root, '.txn'))).sort()).toEqual(['g14-sentinel']);
      expect((await readdir(join(root, 'migrations'))).sort()).toEqual(['g14-sentinel']);
      // runtime-lock：没有真实会话，也没有被读入口顺手创建的项目锁。
      expect(existsSync(join(root, '.lock'))).toBe(false);
      for (const name of ['exports', 'dist', '.trash']) {
        expect(existsSync(join(root, name))).toBe(false);
      }
      expect(existsSync(join(root, '.git'))).toBe(false);
      // 哨兵不代表合法事务；不手写真项目锁；不调用 apply / recover。
    } finally {
      await finish(instance);
    }
  }, 60_000);
});

describe('S5（F）真实 Git 基线：三步后 HEAD / status / index 不变', () => {
  it('init+config+add+commit 后 open → state → plan；HEAD、status 原字节、ls-files -s 均不变', async () => {
    const instance = await start('g14-s5-git');
    const { server, root } = instance;
    try {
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

      const beforeOpen = await snapshotTree(root, ['.git']);
      const dirsOpen = await snapshotDirs(root, ['.git']);
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect(opened.status).toBe(200);
      expect((opened.json() as Envelope).ok).toBe(true);
      await expectSourceUnchanged(root, beforeOpen, dirsOpen, ['.git']);

      const beforeState = await snapshotTree(root, ['.git']);
      const dirsState = await snapshotDirs(root, ['.git']);
      const stateResponse = await api(server, 'GET', '/api/state');
      expect(stateResponse.status).toBe(200);
      expect((stateResponse.json() as Envelope).ok).toBe(true);
      await expectSourceUnchanged(root, beforeState, dirsState, ['.git']);

      const beforePlan = await snapshotTree(root, ['.git']);
      const dirsPlan = await snapshotDirs(root, ['.git']);
      const planned = await api(server, 'POST', '/api/migration/plan', { body: {} });
      expect(planned.status).toBe(200);
      expect((planned.json() as Envelope).value?.status).toBe('planned');
      await expectSourceUnchanged(root, beforePlan, dirsPlan, ['.git']);

      // Git 轴：`.git` 内部不进 bytes / mtime 快照，由三条命令单独断言。
      expect(existsSync(join(root, '.git'))).toBe(true);
      expect(gitText(['rev-parse', 'HEAD'])).toBe(headBefore);
      expect(git(['status', '--porcelain', '-z', '-uall']).equals(statusBefore)).toBe(true);
      expect(git(['ls-files', '-s']).equals(indexBefore)).toBe(true);
      expect(existsSync(join(root, '.lock'))).toBe(false);
      // 临时夹具的提交不等于允许提交本工作树。
    } finally {
      await finish(instance);
    }
  }, 60_000);
});

describe('G14 私有快照助手自证（助手证据，非产品断言；与业务例分列）', () => {
  it('S6 结构增删 / 类型双向翻转 / 字节变化 / 仅 mtime 改变（文件、目录、根）均以独立基线自证', async () => {
    // —— 结构轴：每项「恢复现场 → 重新取基线 → 施加单一变异 → 差异恰为目标项」 ——
    // 结构视图忽略 mtime：任何文件系统操作都会改写父目录 mtime，那属于 mtime 轴，不是结构因果。
    const structure = await freshDir('g14-selfcheck-structure');
    const structureView: DiffOptions = { mtime: false };
    try {
      await writeFile(join(structure, 'a.txt'), 'one', 'utf8');
      await mkdir(join(structure, 'empty1'));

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
    } finally {
      await rm(structure, { recursive: true, force: true });
    }

    // —— mtime 轴：每项「恢复 → 重新取基线 → 单一 utimes → 完整视图差异恰为目标」 ——
    const times = await freshDir('g14-selfcheck-mtime');
    try {
      await writeFile(join(times, 'a.txt'), 'same', 'utf8');
      await mkdir(join(times, 'sub'));
      await writeFile(join(times, 'sub', 'b.txt'), 'same', 'utf8');

      // Studio 未 freeze 时的精度限制实测：同内容连续重写两次，记录 mtimeMs 是否推进。
      // 只作助手事实记录，不称产品红绿；`advanced=false` 说明「同刻度内重写相同字节不可观察」。
      const probe = join(times, 'probe.txt');
      await writeFile(probe, 'same', 'utf8');
      const probeFirst = (await stat(probe)).mtimeMs;
      await writeFile(probe, 'same', 'utf8');
      const probeSecond = (await stat(probe)).mtimeMs;
      console.info('[G14][S6] Studio 未 freeze 场景 mtime 自然推进实测', {
        probeFirst,
        probeSecond,
        advanced: probeSecond > probeFirst,
        deltaMs: probeSecond - probeFirst,
        limit: 'advanced=false 表示同一时钟刻度内重写相同字节不可观察，本片不据此声称已证明该改写',
      });
      expect(probeSecond).toBeGreaterThanOrEqual(probeFirst);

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
        expect(after.get('a.txt')?.bytes?.equals(baseline.get('a.txt')?.bytes as Buffer)).toBe(
          true,
        );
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
    } finally {
      await rm(times, { recursive: true, force: true });
    }
  }, 60_000);
});
