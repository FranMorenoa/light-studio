/**
 * W16 S7 P3 · G09 混合版本读取与迁移拒绝边界（Studio **真实 `createStudioServer` + 回环 HTTP**）。
 *
 * 当前实现事实回归，不是产品修复；不实现 Q08 修复策略与诊断归属，不实现隐式升级 / 降版 /
 * 修复入口，不批准混合盘面，不把「读取接纳」解释成「写入许可」。覆盖 compatibility-matrix.json
 * gaps:G09 的 Studio 半边与 A–F 最小矩阵：
 * - S1（A）v1 项目含合法 v2 页：`POST /api/open` 返回 `layersPayload`（**不含 `problems`**，
 *   显式断言，且不据此声称无问题），`GET /api/state` 才有 `problems`；v2 页被跳过并记一条
 *   定位到该页的 issue（`expected` 含 `modules`），typical 4 个正常页保留可见。
 * - S2（B）v2 项目含合法 v1 页：逐页按 frontmatter 是否含 `layout` 分派，合法 v1 页经
 *   `PageSchema` 静默接纳、零 issue；核页面标识与数量。与纯 v2 控制分列。
 * - S3/S4/S5（C）v1 形状坏页 / v1 语法坏页 / v2 形状坏页各自独立盘面：坏页跳过、问题路径
 *   可定位、正常页保留；与 S1 的合法混版页（`expected` 含 `modules`）分列，不误判为同一失败原因。
 * - S6（D）v1 混合盘面 `POST /api/migration/plan {}`：库层抛 `ProjectMigrationError`，Studio
 *   `StudioMigration.plan` 的 `catch` 当前映射到 `ioFailure` → 精确 HTTP 200 失败信封
 *   `{ok:false, errorKind:'env', params:{reason:'io-error', stderrTail:<异常 message>}}`，
 *   **不是** `schema` / `precondition`，无 `value`、无成功 `planId`。带有限 SSE 窗口观察。
 * - S7（E）v2 项目（混 1 合法 v1 页）plan → `already-v2`、无 `planId`；与 S6 分列，证明该入口
 *   不是全页一致性审计，不批准混版或自动修复。
 * - S8/S9（F）干净 v1 `planned`（有 `planId`）与干净 v2 `already-v2` 控制，规划只读，不调用 apply。
 * - S10 纯 v1 / 纯 v2 两个独立实例控制，与混合盘面分列。
 * - S11 私有快照助手自证（含空目录增删与类型双向翻转），与业务例分列，助手证据不冒充产品断言。
 *
 * 零产品模块 mock（本文件不出现 `vi.mock`）：真实 `createStudioServer`、真实回环 HTTP、真实
 * `@psb/project-io` 读写、真实文件系统；时钟 / id 注入沿用既有 `helpers.ts` 口径，零改写 helper。
 * 合法 v2 项目由真实 `writeProjectV2` + `readProjectDocument` 复核 `kind=v2`；合法 v2 页由真实
 * `writeFrontMatter` + `readPageDocument` 复核 `kind=v2`，**不只改 `schemaVersion` 伪装**。
 *
 * 五轴统一口径（每例结尾逐轴列明）：
 * - source：全树相对 POSIX 路径条目集合，文件记原始 bytes + kind，目录集合单独排序比对（含空目录增删）；
 * - artifact：显式断言 `migrations/` / `exports/` / `dist/` / `.trash/` / `.txn/` 前后都不存在；
 * - Git：夹具无仓，只写「流程未创建 `.git`」，不声称 Git 记录零变化；
 * - runtime-lock：`.lock` 前后不存在；`.studio/session.json` 由服务启动写入、在基线之内，其 bytes
 *   不变（由 source 轴覆盖）；
 * - traces：回环 HTTP 响应本身即输出，**不称无痕迹**；S6 做**有限 SSE 窗口**观察，只说窗口内，
 *   其余未订阅 SSE 的用例明确标注 watcher 事件流未观察，不作无限化断言。
 *
 * 比较基线一律取在 setup、服务启动、`POST /api/open` 之后、被测请求之前：服务启动本身写
 * `.studio/session.json` 并启动 watcher，不把这些算成请求副作用。
 */

import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import {
  readPageDocument,
  readProjectDocument,
  writeFrontMatter,
  writeProjectV2,
} from '../../../../packages/project-io/src/index.js';

import { afterAll, describe, expect, it } from 'vitest';

import {
  api,
  freshDir,
  SseReader,
  startServerOnTypical,
  stopServer,
  type StudioServer,
} from './helpers.js';

/** 26 字符 Crockford ULID（`zId`：`^[0-9A-HJKMNP-TV-Z]{26}$`），与 typical 夹具 001–004 不重名。 */
const V2_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9DP102';
const BAD_SHAPE = '01JD8Q2W3X4Y5Z6A7B8C9DP103';
const BAD_SYNTAX = '01JD8Q2W3X4Y5Z6A7B8C9DP104';
const V1_IN_V2 = '01JD8Q2W3X4Y5Z6A7B8C9DP201';
const V2_IN_V2 = '01JD8Q2W3X4Y5Z6A7B8C9DP202';

const TYPICAL_PAGE_IDS = [
  '01JD8Q2W3X4Y5Z6A7B8C9DP001',
  '01JD8Q2W3X4Y5Z6A7B8C9DP002',
  '01JD8Q2W3X4Y5Z6A7B8C9DP003',
  '01JD8Q2W3X4Y5Z6A7B8C9DP004',
];

interface Envelope {
  ok: boolean;
  errorKind?: string;
  params?: { reason?: string; stderrTail?: string };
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
}

// —— 私有类型感知快照助手（业务例与自证分列） ——

async function snapshotTree(root: string): Promise<Map<string, TreeEntry>> {
  const out = new Map<string, TreeEntry>();
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const rel = relative(root, full).split(sep).join('/');
      if (entry.isDirectory()) {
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

async function snapshotDirs(root: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(relative(root, full).split(sep).join('/'));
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

/** artifact 目录轴 + runtime-lock 轴 + Git 轴（无仓夹具）逐轴显式断言。 */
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
): Promise<void> {
  expectTreesEqual(before, await snapshotTree(root));
  expect(await snapshotDirs(root)).toEqual([...dirsBefore]);
}

/** 有限窗口：请求返回后再等一小段看 SSE 缓冲，不声称无限序列。 */
async function waitWindow(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

// —— 私有构造：真实 writer / reader 形状 ——

function v1Page(id: string): Record<string, unknown> {
  return {
    id,
    kind: 'custom',
    parentId: null,
    title: `v1 页 ${id}`,
    intro: { 'zh-CN': '说明' },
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

/** 合法 v2 项目：真实 writer 落盘 + 真实 reader 复核 `kind=v2`。 */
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

// —— 实例管理：每例独立目录，afterAll 统一停服清场 ——

const instances: { server: StudioServer; root: string }[] = [];
afterAll(async () => {
  for (const instance of instances.splice(0)) {
    await stopServer(instance.server, instance.root);
  }
});

async function start(name: string): Promise<{ server: StudioServer; root: string }> {
  const started = await startServerOnTypical(name);
  instances.push(started);
  return started;
}

describe('S1（A）v1 项目含合法 v2 页：open / state 分派不对称', () => {
  it('open 精确 200 且 value 不含 problems；state 恰 1 条指向 v2 页的 problem（expected 含 modules）；typical 4 页保留、counts.pages=4；五轴纯只读', async () => {
    const { server, root } = await start('mixed-s1-v1-with-v2-page');
    await writePage(root, V2_PAGE, v2Page(V2_PAGE));
    // 合法 v2 页：真实 reader 复核，不是只改 schemaVersion 的伪装。
    expect((await readPageDocument(root, V2_PAGE)).kind).toBe('v2');

    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    const openEnv = opened.json() as Envelope;
    expect(openEnv.ok).toBe(true);
    expect(openEnv.value?.project?.schemaVersion).toBe(1);
    expect(openEnv.value?.counts?.pages).toBe(4);
    // `open()` 返回 layersPayload，根本没有 problems 字段；显式断言，且不据此声称「无问题」。
    expect(Object.keys(openEnv.value ?? {})).not.toContain('problems');

    // 基线取在 setup / 服务启动 / open 之后。
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const stateResponse = await api(server, 'GET', '/api/state');
    expect(stateResponse.status).toBe(200);
    const stateEnv = stateResponse.json() as Envelope;
    expect(stateEnv.ok).toBe(true);
    const problems = stateEnv.value?.problems ?? [];
    expect(problems).toHaveLength(1);
    expect(problems[0]?.path).toBe(`content/pages/${V2_PAGE}.md`);
    expect(problems[0]?.expected).toContain('modules');
    expect(stateEnv.value?.counts?.pages).toBe(4);
    const ids = (stateEnv.value?.pages ?? []).map((page) => page.id);
    expect(ids).not.toContain(V2_PAGE);
    expect(ids).toEqual(expect.arrayContaining(TYPICAL_PAGE_IDS));

    // source / artifact / Git / runtime-lock 轴
    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactLockOrGit(root);
    // traces 轴：HTTP 响应本身即输出，不称无痕迹；本例未订阅 SSE，watcher 事件流未观察。
  }, 30_000);
});

describe('S2（B）v2 项目含合法 v1 页：读取接纳但不构成写入许可', () => {
  it('open 精确 200 counts.pages=2、project=v2；state.problems=[]，两页 id 均可见；五轴纯只读', async () => {
    const { server, root } = await start('mixed-s2-v2-with-v1-page');
    await writeV2Project(root, 'mixed-s2-v2');
    await resetPages(root);
    await writePage(root, V2_IN_V2, v2Page(V2_IN_V2));
    await writePage(root, V1_IN_V2, v1Page(V1_IN_V2));
    expect((await readPageDocument(root, V2_IN_V2)).kind).toBe('v2');
    expect((await readPageDocument(root, V1_IN_V2)).kind).toBe('v1');

    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    const openEnv = opened.json() as Envelope;
    expect(openEnv.ok).toBe(true);
    expect(openEnv.value?.project?.schemaVersion).toBe(2);
    expect(openEnv.value?.counts?.pages).toBe(2);
    expect(Object.keys(openEnv.value ?? {})).not.toContain('problems');

    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const stateResponse = await api(server, 'GET', '/api/state');
    expect(stateResponse.status).toBe(200);
    const stateEnv = stateResponse.json() as Envelope;
    expect(stateEnv.ok).toBe(true);
    expect(stateEnv.value?.problems ?? []).toEqual([]);
    expect((stateEnv.value?.pages ?? []).map((page) => page.id).sort()).toEqual(
      [V1_IN_V2, V2_IN_V2].sort(),
    );

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactLockOrGit(root);
    // traces 轴：HTTP 响应本身即输出；本例未订阅 SSE，watcher 事件流未观察。
    // 不调用任何写接口：读取接纳不代表写入许可，也不批准自动修复。
  }, 30_000);
});

describe('S3/S4/S5（C）坏页控制：合法混版页与语法 / 形状坏页分层', () => {
  it('S3 v1 形状坏页（title:42）：state.problems 恰 1 条、path 可定位、expected 含 title；4 个正常页保留', async () => {
    const { server, root } = await start('mixed-s3-v1-shape');
    await writePage(root, BAD_SHAPE, { ...v1Page(BAD_SHAPE), title: 42 });

    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    expect((opened.json() as Envelope).ok).toBe(true);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const stateResponse = await api(server, 'GET', '/api/state');
    expect(stateResponse.status).toBe(200);
    const stateEnv = stateResponse.json() as Envelope;
    const problems = stateEnv.value?.problems ?? [];
    expect(problems).toHaveLength(1);
    expect(problems[0]?.path).toBe(`content/pages/${BAD_SHAPE}.md`);
    expect(problems[0]?.expected).toContain('title');
    expect(stateEnv.value?.counts?.pages).toBe(4);
    expect((stateEnv.value?.pages ?? []).map((page) => page.id)).toEqual(
      expect.arrayContaining(TYPICAL_PAGE_IDS),
    );

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactLockOrGit(root);
    // traces 轴：HTTP 响应本身即输出；本例未订阅 SSE，watcher 事件流未观察。
    // 与 S1 的合法 v2 页（expected 含 modules）分列，不是同一失败原因。
  }, 30_000);

  it('S4 v1 语法坏页（无 frontmatter）：state.problems 恰 1 条、expected 含 frontmatter；4 个正常页保留', async () => {
    const { server, root } = await start('mixed-s4-v1-syntax');
    await writeRawPage(root, BAD_SYNTAX, '# 这一页没有 frontmatter\n');

    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    expect((opened.json() as Envelope).ok).toBe(true);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const stateResponse = await api(server, 'GET', '/api/state');
    expect(stateResponse.status).toBe(200);
    const stateEnv = stateResponse.json() as Envelope;
    const problems = stateEnv.value?.problems ?? [];
    expect(problems).toHaveLength(1);
    expect(problems[0]?.path).toBe(`content/pages/${BAD_SYNTAX}.md`);
    expect(problems[0]?.expected).toContain('frontmatter');
    expect(stateEnv.value?.counts?.pages).toBe(4);

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactLockOrGit(root);
    // traces 轴：HTTP 响应本身即输出；本例未订阅 SSE，watcher 事件流未观察。
  }, 30_000);

  it('S5 v2 项目含形状坏页：v2 分支逐页 parse 失败记 1 条 problem，合法 v2 页保留、counts.pages=1', async () => {
    const { server, root } = await start('mixed-s5-v2-shape');
    await writeV2Project(root, 'mixed-s5-v2');
    await resetPages(root);
    await writePage(root, V2_IN_V2, v2Page(V2_IN_V2));
    await writePage(root, BAD_SHAPE, { ...v1Page(BAD_SHAPE), title: 42 });

    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    const openEnv = opened.json() as Envelope;
    expect(openEnv.ok).toBe(true);
    expect(openEnv.value?.counts?.pages).toBe(1);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const stateResponse = await api(server, 'GET', '/api/state');
    expect(stateResponse.status).toBe(200);
    const stateEnv = stateResponse.json() as Envelope;
    const problems = stateEnv.value?.problems ?? [];
    expect(problems).toHaveLength(1);
    expect(problems[0]?.path).toBe(`content/pages/${BAD_SHAPE}.md`);
    // v2 分支的 expected 是 zod issue path join，与 v1 分支「path：期望描述」格式不同。
    expect(problems[0]?.expected).toContain('title');
    expect((stateEnv.value?.pages ?? []).map((page) => page.id)).toEqual([V2_IN_V2]);

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactLockOrGit(root);
    // traces 轴：HTTP 响应本身即输出；本例未订阅 SSE，watcher 事件流未观察。
  }, 30_000);
});

describe('S6（D）v1 混合盘面 POST /api/migration/plan：当前 catch 映射 env', () => {
  it('精确 HTTP 200 失败信封 errorKind=env / reason=io-error / stderrTail=异常 message；无 value、无成功 planId；有限 SSE 窗口无任务流事件；五轴零现场', async () => {
    const { server, root } = await start('mixed-s6-plan-reject');
    // 与 S1 同盘面：干净 v1 项目 + 1 合法 v2 页，无坏页。
    await writePage(root, V2_PAGE, v2Page(V2_PAGE));
    expect((await readPageDocument(root, V2_PAGE)).kind).toBe('v2');

    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    expect((opened.json() as Envelope).ok).toBe(true);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);
    const expectedPath = join(root, 'content', 'pages', `${V2_PAGE}.md`);

    const sse = await SseReader.open(server.url, server.token);
    try {
      const response = await api(server, 'POST', '/api/migration/plan', { body: {} });
      // 业务失败统一走 sendEnvelope 默认 200。
      expect(response.status).toBe(200);
      const env = response.json() as Envelope;
      expect(env.ok).toBe(false);
      expect(env.errorKind).toBe('env');
      expect(env.params?.reason).toBe('io-error');
      expect(env.params?.stderrTail).toBe(
        `project migration mixed-version: ${expectedPath} (v1 project contains v2 page)`,
      );
      expect(env.value).toBeUndefined();
      expect(Object.keys(env)).not.toContain('planId');
      expect(Object.keys(env)).not.toContain('taskId');
      expect(['schema', 'precondition']).not.toContain(env.errorKind);

      // traces 轴（有限窗口）：请求返回后再等一小段，只说窗口内观察，不声称无限序列。
      // 窗口内允许 watcher 对本实例 setup 写盘的去抖 file.changed（写先于订阅），
      // 除此之外零事件；导出 / 迁移任务流事件（task.*、migration.*）不应出现。
      await waitWindow(400);
      const unexpected = sse.events().filter((event) => event.type !== 'file.changed');
      expect(unexpected).toEqual([]);
    } finally {
      await sse.close();
    }

    // source 轴
    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    // artifact / Git / runtime-lock 轴：不生成迁移、事务、产物、Git 仓或锁。
    expectNoArtifactLockOrGit(root);
    // 未调用 apply；Q08 修复策略与诊断归属保持未决，不把 env 映射说成已修复或已允许。
  }, 30_000);
});

describe('S7（E）v2 项目 plan 早退（与 S6 分列）', () => {
  it('v2 项目混 1 合法 v1 页 → 200 ok:true already-v2、无 planId；入口不读页，不是全页一致性审计', async () => {
    const { server, root } = await start('mixed-s7-plan-early');
    await writeV2Project(root, 'mixed-s7-v2');
    await resetPages(root);
    await writePage(root, V1_IN_V2, v1Page(V1_IN_V2));
    expect((await readPageDocument(root, V1_IN_V2)).kind).toBe('v1');

    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    expect((opened.json() as Envelope).ok).toBe(true);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const response = await api(server, 'POST', '/api/migration/plan', { body: {} });
    expect(response.status).toBe(200);
    const env = response.json() as Envelope;
    expect(env.ok).toBe(true);
    expect(env.value?.status).toBe('already-v2');
    expect(Object.keys(env.value ?? {})).not.toContain('planId');

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactLockOrGit(root);
    // traces 轴：HTTP 响应本身即输出；本例未订阅 SSE，watcher 事件流未观察。
    // 不批准混版、不构成自动修复许可，不调用 apply。
  }, 30_000);
});

describe('S8/S9（F）干净 v1 planned 与干净 v2 already-v2 控制（规划只读）', () => {
  it('S8 原样 typical v1 → 200 ok:true planned，有 uuid planId / summary / requiresLegacyStyleFamilyReview', async () => {
    const { server, root } = await start('mixed-s8-clean-v1');
    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    expect((opened.json() as Envelope).ok).toBe(true);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const response = await api(server, 'POST', '/api/migration/plan', { body: {} });
    expect(response.status).toBe(200);
    const env = response.json() as Envelope;
    expect(env.ok).toBe(true);
    expect(env.value?.status).toBe('planned');
    expect(typeof env.value?.planId).toBe('string');
    expect((env.value?.planId ?? '').length).toBeGreaterThan(0);
    expect(env.value?.summary).toBeDefined();
    expect(env.value?.requiresLegacyStyleFamilyReview).toBe(true);

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactLockOrGit(root);
    // traces 轴：HTTP 响应本身即输出；本例未订阅 SSE，watcher 事件流未观察。
    // 规划只读：不调用 apply、不做真实发布 / 构建 / 导出任务。
  }, 30_000);

  it('S9 干净 v2 项目 → 200 ok:true already-v2、无 planId，全树零变化', async () => {
    const { server, root } = await start('mixed-s9-clean-v2');
    await writeV2Project(root, 'mixed-s9-v2');
    await resetPages(root);
    await writePage(root, V2_IN_V2, v2Page(V2_IN_V2));

    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    expect((opened.json() as Envelope).ok).toBe(true);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const response = await api(server, 'POST', '/api/migration/plan', { body: {} });
    expect(response.status).toBe(200);
    const env = response.json() as Envelope;
    expect(env.ok).toBe(true);
    expect(env.value?.status).toBe('already-v2');
    expect(Object.keys(env.value ?? {})).not.toContain('planId');

    await expectSourceUnchanged(root, treeBefore, dirsBefore);
    expectNoArtifactLockOrGit(root);
    // traces 轴：HTTP 响应本身即输出；本例未订阅 SSE，watcher 事件流未观察。
  }, 30_000);
});

describe('S10 纯 v1 / 纯 v2 控制（两个独立实例，与混合盘面分列）', () => {
  it('纯 v1（typical 原样）与纯 v2（v2 项目 + 1 合法 v2 页）各自 problems=[] 且 counts.pages 与实际页数相符', async () => {
    const pureV1 = await start('mixed-s10-pure-v1');
    const openV1 = await api(pureV1.server, 'POST', '/api/open', { body: { root: pureV1.root } });
    expect(openV1.status).toBe(200);
    expect((openV1.json() as Envelope).ok).toBe(true);
    const treeV1 = await snapshotTree(pureV1.root);
    const dirsV1 = await snapshotDirs(pureV1.root);
    const stateV1 = await api(pureV1.server, 'GET', '/api/state');
    expect(stateV1.status).toBe(200);
    const envV1 = stateV1.json() as Envelope;
    expect(envV1.value?.problems ?? []).toEqual([]);
    expect(envV1.value?.counts?.pages).toBe(4);
    expect((envV1.value?.pages ?? []).map((page) => page.id).sort()).toEqual(
      [...TYPICAL_PAGE_IDS].sort(),
    );
    await expectSourceUnchanged(pureV1.root, treeV1, dirsV1);
    expectNoArtifactLockOrGit(pureV1.root);

    const pureV2 = await start('mixed-s10-pure-v2');
    await writeV2Project(pureV2.root, 'mixed-s10-v2');
    await resetPages(pureV2.root);
    await writePage(pureV2.root, V2_IN_V2, v2Page(V2_IN_V2));
    const openV2 = await api(pureV2.server, 'POST', '/api/open', { body: { root: pureV2.root } });
    expect(openV2.status).toBe(200);
    expect((openV2.json() as Envelope).ok).toBe(true);
    const treeV2 = await snapshotTree(pureV2.root);
    const dirsV2 = await snapshotDirs(pureV2.root);
    const stateV2 = await api(pureV2.server, 'GET', '/api/state');
    expect(stateV2.status).toBe(200);
    const envV2 = stateV2.json() as Envelope;
    expect(envV2.value?.problems ?? []).toEqual([]);
    expect(envV2.value?.counts?.pages).toBe(1);
    expect((envV2.value?.pages ?? []).map((page) => page.id)).toEqual([V2_IN_V2]);
    await expectSourceUnchanged(pureV2.root, treeV2, dirsV2);
    expectNoArtifactLockOrGit(pureV2.root);
    // traces 轴：两个实例的 HTTP 响应本身即输出；均未订阅 SSE，watcher 事件流未观察。
  }, 30_000);
});

describe('私有快照助手自证（助手证据，非产品断言；与业务例分列）', () => {
  it('S11 完全一致通过；新增/删除空目录、新增文件、字节变化、文件→目录、目录→文件翻转全部可检出', async () => {
    const scratch = await freshDir('mixed-version-boundary-selfcheck');
    try {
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

      // 还原后再次完全一致，证明助手不是恒抛。
      await rm(join(scratch, 'empty1'), { force: true });
      await mkdir(join(scratch, 'empty1'));
      expectTreesEqual(before, await snapshotTree(scratch));
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }, 30_000);
});
