/**
 * W16 S7 P3 · G04 导出/模板列表版本边界（Studio 真实回环 HTTP）——G04 原登记
 * 「没有拒绝路径的测试」的 Studio 半边补齐（compatibility-matrix.json gaps:G04 /
 * entry E09 / E15；ADR-0050 / D-189、ADR-0078 / D-227）。
 *
 * 覆盖四格 + 一组既有产物保护对照（模板**换版/复制**两路的 v2/未来版本拒绝由
 * template-write-guard 验收在册，本片零重复新增；v1 成功导出对照由既有
 * export.test.ts 继承）：
 * 1. **合法 v2 `POST /api/export`**（真实 `writeProjectV2` 落盘 + `readProjectDocument`
 *    复核 kind=v2 + `/api/open` ok:true）→ `exportSiteZip` 先 mkdir `exports/` 并选名
 *    （apps/studio/src/server/export.ts:56-58），再进 CLI `runExport` 版本门首命中 →
 *    同步 HTTP **精确 200** 失败信封 `{ok:false, errorKind:'version',
 *    state:{found:2, supported:1}}`——非 202、无 taskId、不走任务队列（ADR-0050：
 *    不建任务流）。**产物目录轴 ≠ zip 文件轴**：`exports/` 空目录是 mkdir 先于版本门
 *    的真实副作用，zip 文件轴为零。
 * 2. **未来版本 `POST /api/export`**：明确「先 open 可打开的 v1，再外部改盘」的时序
 *    （open 在 v1 上成功后，外部把 `project.json` 改 schemaVersion=3，再发合法请求），
 *    同门拒绝 found=3。
 * 3. **合法 v2 `GET /api/templates`** → 旧 `readProject`（v1-only）返回 `ok:false` →
 *    既有 `schema` 失败信封（template.ts:121-126 schemaFailure）——**不是** CLI 版本门
 *    形态，不得把所有入口一律写成 version。纯只读：全树文件与目录零变化。
 * 4. **未来版本 `GET /api/templates`**：同「先 open v1 再外部改盘」时序，同 schema 信封。
 * 5. **既有 exports 文件保护对照**：预置两个 zip（其一命中注入时钟的本地时间戳名，
 *    迫使选名走 `-2` 探测）后发未来版本导出——version 拒绝不得删改既有产物、不得
 *    落 `-2` 文件。
 *
 * 五轴分列：源文件轴（全树文件字节 + `project.json` 显式不变 + v2 复核）、产物目录轴
 * （S1/S2/S5 `exports/` 被创建，S3/S4 无目录变化）、zip 文件轴（S1/S2 空目录、S5 恰为
 * 预置两文件）、Git 轴（夹具无仓库，流程不创建 `.git`——export 双路径均不产生 Git 记录）、
 * 运行锁轴（export 不取 `.lock`）、痕迹轴（S1 开 SSE 只读订阅，**有限窗口**内无任务流
 * 事件——实测勘误：watcher 对本实例此前 writeProjectV2 原子写的去抖追踪会在窗口内
 * 发出 file.changed（project.json），写先于订阅；除该 watcher 痕迹外零事件，且只称
 * 有限窗口内观察，不声称无限序列；信封无 taskId）。不笼统称全轴零写。
 *
 * 零产品模块 mock：真实 createStudioServer、真实回环 HTTP、真实 writeProjectV2 /
 * readProjectDocument、真实版本门与文件系统；时钟 / id 注入（helpers 既有口径）。
 * OS 级读盘故障未模拟，如实标注未实跑。快照基线一律取在 setup/open 之后、请求之前。
 */

import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { readProjectDocument, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { PSB_VERSION } from '../../../../packages/skill-cli/src/deps.js';
import { writeFormalDist, V2_LOCALE } from '../../skill-cli/helpers.js';

import { afterAll, describe, expect, it } from 'vitest';

import {
  api,
  FIXED_NOW,
  freshDir,
  SseReader,
  startServerOnTypical,
  startServerOnV2Site,
  stopServer,
  type StudioServer,
} from './helpers.js';

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

interface BoundaryEnvelope {
  ok: boolean;
  errorKind?: string;
  state?: { found?: number; supported?: number };
  issues?: readonly unknown[];
  value?: unknown;
  taskId?: unknown;
}

/** 类型感知快照条目：文件记原始字节，目录记 kind（空目录与类型互换均可检出）。 */
interface TreeEntry {
  readonly kind: 'file' | 'dir';
  readonly bytes?: Buffer;
}

/** 全树快照（相对 POSIX 路径 → 条目）。 */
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

/** 全树目录集合（相对 POSIX 路径，排序）。 */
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
    if (a.kind === 'file') {
      expect(b.bytes?.equals(a.bytes as Buffer)).toBe(true);
    }
  }
}

/**
 * 只比文件条目（kind 与字节）：导出格的目录轴由 snapshotDirs 显式断言（`exports/`
 * 是 mkdir 先于版本门的**预期**副作用，不能混进「文件零变化」断言里）。
 */
function expectFilesEqual(before: Map<string, TreeEntry>, after: Map<string, TreeEntry>): void {
  const fileKeys = [...before.entries()]
    .filter(([, e]) => e.kind === 'file')
    .map(([k]) => k)
    .sort();
  const afterFiles = [...after.entries()]
    .filter(([, e]) => e.kind === 'file')
    .map(([k]) => k)
    .sort();
  expect(afterFiles).toEqual(fileKeys);
  for (const key of fileKeys) {
    expect(after.get(key)?.bytes?.equals(before.get(key)?.bytes as Buffer)).toBe(true);
  }
}

/** 合法 v2 项目文档（与 template-write-guard 同源形状；导航与地址取空表）。 */
function v2Project(name: string): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name,
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: LEGACY_FAMILY,
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': {} },
  };
}

/** 外部改盘未来版本（先决条件：v1 已 open 成功；改盘本身不经任何产品入口）。 */
async function corruptToFutureVersion(root: string): Promise<Buffer> {
  const file = join(root, 'project.json');
  const before = await readFile(file);
  const parsed = JSON.parse(before.toString('utf8')) as Record<string, unknown>;
  await writeFile(file, JSON.stringify({ ...parsed, schemaVersion: 3 }), 'utf8');
  return readFile(file);
}

/**
 * 与 apps/studio/src/server/export.ts stampOf 同式（本地时间字段，非 UTC）；注入时钟
 * FIXED_NOW 恒定，故 stamp 逐字符确定，可预置同名文件迫使选名走 `-2` 探测。
 */
function stampOf(now: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return (
    `${String(now.getFullYear()).padStart(4, '0')}${two(now.getMonth() + 1)}${two(now.getDate())}` +
    `-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`
  );
}

/** 有限窗口：请求返回后再等一小段，看 SSE 缓冲是否仍为空（不声称无限序列）。 */
async function waitWindow(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

const instances: { server: StudioServer; root: string }[] = [];
afterAll(async () => {
  for (const instance of instances.splice(0)) {
    await stopServer(instance.server, instance.root);
  }
});

describe('合法 v2：POST /api/export 成功导出（独立实例；ADR-0085 / D-240 反转获准路径）', () => {
  it('v2 站 + 正式 dist → 精确 200 + ok 信封、无 taskId；zip 落 exports/、.gitignore 幂等补行、重复导出恰一个 -2、无锁、有限窗口无任务流事件（watcher file.changed 除外）、源文件轴唯一新增是 exports/ 与 .gitignore', async () => {
    const started = await startServerOnV2Site('export-boundary-v2');
    instances.push(started);
    const { server, root } = started;
    // 合法 v2：真实读盘复核，再 open（open 必须成功，导出才是业务路由证据）。
    const document = await readProjectDocument(root);
    expect(document.ok).toBe(true);
    if (document.ok) {
      expect(document.value.kind).toBe('v2');
    }
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    // 正式 dist：manifest 指纹走 writeFormalDist（planBlockLocale 账本口径，
    // toolVersion = PSB_VERSION 与服务内 runExport 的 ctx.deps.version 同源）。
    await writeFormalDist(root, PSB_VERSION);

    // 基线取在 open 与手摆之后：本轮断言只对「这次导出请求」负责。
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);
    const sse = await SseReader.open(server.url, server.token);
    try {
      const response = await api(server, 'POST', '/api/export', { body: {} });
      // 同步直回：HTTP 精确 200（发布是 202 任务形态，导出不建任务流——ADR-0050）。
      expect(response.status).toBe(200);
      const envelope = response.json() as BoundaryEnvelope;
      expect(envelope.ok).toBe(true);
      const value = (envelope.value ?? {}) as { out?: string; files?: number; bytes?: number };
      // 期望条目数按清单自证动态计算（pages/resources/assets 声明条目 + manifest 自身
      // + writeFormalDist 摆的清单外杂散 index.html）——夹具按清单落盘后正式条目不再
      // 是硬编码 2（closure-1 收口复验修补）。
      const manifest = JSON.parse(
        await readFile(join(root, 'dist', V2_LOCALE, 'site-manifest.json'), 'utf8'),
      ) as {
        pages: { path: string }[];
        resources: { path: string }[];
        assets: { files: { path: string }[] }[];
      };
      const declaredCount =
        manifest.pages.length +
        manifest.resources.length +
        manifest.assets.reduce((sum, asset) => sum + asset.files.length, 0) +
        4;
      expect(value.files).toBe(declaredCount);
      expect(existsSync(value.out ?? '')).toBe(true);
      // ADR-0085：成功后幂等补 .gitignore 的 exports/ 行（夹具原本没有该文件）。
      const gitignore = await readFile(join(root, '.gitignore'), 'utf8');
      expect(gitignore.split(/\r?\n/u).filter((line) => line.trim() === 'exports/')).toHaveLength(
        1,
      );

      // 痕迹轴：窗口内只允许 watcher 的 file.changed（手摆与导出的去抖追踪）；
      // 导出请求本身不发任何任务流事件（无 task.* 事件、信封无 taskId）。
      await waitWindow(400);
      for (const event of sse.events()) {
        expect(event.type).toBe('file.changed');
      }
    } finally {
      await sse.close();
    }

    // 源文件轴：全树新增恰三项（.gitignore 文件、exports 目录、exports/ 内恰一个 zip）；
    // 新增之外全树文件字节不变（expectFilesEqual 排除目录条目，目录轴单独断言）。
    const after = await snapshotTree(root);
    const added = [...after.keys()].filter((key) => !treeBefore.has(key));
    expect(added).toHaveLength(3);
    expect(added.filter((key) => after.get(key)?.kind === 'dir')).toEqual(['exports']);
    const addedFiles = added.filter((key) => after.get(key)?.kind === 'file').sort();
    expect(addedFiles).toHaveLength(2);
    expect(addedFiles[0]).toBe('.gitignore');
    expect(addedFiles[1]?.startsWith('exports/') && addedFiles[1]?.endsWith('.zip')).toBe(true);
    // 既有文件字节不变（added 断言已限定新增恰三项；此处只核字节）。
    for (const [key, entry] of treeBefore) {
      const entryAfter = after.get(key);
      expect(entryAfter?.kind).toBe(entry.kind);
      if (entry.kind === 'file') {
        expect(entryAfter?.bytes?.equals(entry.bytes as Buffer)).toBe(true);
      }
    }
    const documentAfter = await readProjectDocument(root);
    expect(documentAfter.ok).toBe(true);
    if (documentAfter.ok) {
      expect(documentAfter.value.kind).toBe('v2');
    }
    // 产物目录轴：exports/ 被创建。
    expect(await snapshotDirs(root)).toEqual([...dirsBefore, 'exports'].sort());
    // Git 轴（夹具无仓库，流程不创建 .git）与运行锁轴（export 不取锁）。
    expect(existsSync(join(root, '.git'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 30_000);
});

describe('未来版本：先 open 可打开的 v1 再外部改盘 → POST /api/export 同步版本拒绝（独立实例）', () => {
  it('open v1 ok → 外部改 schemaVersion=3 → 精确 200 + version 信封 found 3 supported 2；拒绝后空 exports/ 被清理、无 zip、无锁、改坏盘面原字节保持', async () => {
    const started = await startServerOnTypical('export-boundary-future');
    instances.push(started);
    const { server, root } = started;
    // 时序：先 open 可打开的 v1（ok:true），再外部改盘为未来版本，再发合法请求。
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    const corrupted = await corruptToFutureVersion(root);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const response = await api(server, 'POST', '/api/export', { body: {} });
    expect(response.status).toBe(200);
    const envelope = response.json() as BoundaryEnvelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('version');
    expect(envelope.state).toMatchObject({ found: 3, supported: 2 });
    expect(envelope.value).toBeUndefined();
    expect(Object.keys(envelope)).not.toContain('taskId');

    // 源文件轴：全树文件字节不变；被外部改坏的盘面保持原字节（请求不改回 v1 也不追加）。
    expectFilesEqual(treeBefore, await snapshotTree(root));
    expect((await readFile(join(root, 'project.json'))).equals(corrupted)).toBe(true);
    // 产物目录轴 / zip 文件轴：本次创建的空 exports/ 已被清理（ADR-0085），无 zip。
    expect(await snapshotDirs(root)).toEqual(dirsBefore);
    expect(existsSync(join(root, 'exports'))).toBe(false);
    // Git 轴 / 运行锁轴。
    expect(existsSync(join(root, '.git'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 30_000);
});

describe('合法 v2：GET /api/templates schema 拒绝（独立实例）', () => {
  it('open ok → 精确 200 + schema 信封（旧 readProject ok:false，非 version 形态）；纯只读：全树文件与目录零变化、无锁、无 .git', async () => {
    const started = await startServerOnTypical('templates-boundary-v2');
    instances.push(started);
    const { server, root } = started;
    await writeProjectV2(root, v2Project('templates-boundary-v2'));
    const document = await readProjectDocument(root);
    expect(document.ok).toBe(true);
    if (document.ok) {
      expect(document.value.kind).toBe('v2');
    }
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const response = await api(server, 'GET', '/api/templates');
    expect(response.status).toBe(200);
    const envelope = response.json() as BoundaryEnvelope;
    // 实际观察：旧 readProject 对 schemaVersion > 1 返回 Result ok:false → 既有
    // schema 信封；这不是 CLI version 门形态（不得把所有入口一律写成 version）。
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect(Array.isArray(envelope.issues)).toBe(true);
    expect(envelope.issues?.length ?? 0).toBeGreaterThan(0);

    // 纯只读：全树文件与目录零变化（本路由不 mkdir exports、不写任何东西）。
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await snapshotDirs(root)).toEqual(dirsBefore);
    expect(existsSync(join(root, '.git'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 30_000);
});

describe('未来版本：先 open 可打开的 v1 再外部改盘 → GET /api/templates schema 拒绝（独立实例）', () => {
  it('open v1 ok → 外部改 schemaVersion=3 → 精确 200 + schema 信封；纯只读零变化、无锁、无 .git、改坏盘面原字节保持', async () => {
    const started = await startServerOnTypical('templates-boundary-future');
    instances.push(started);
    const { server, root } = started;
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    const corrupted = await corruptToFutureVersion(root);
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const response = await api(server, 'GET', '/api/templates');
    expect(response.status).toBe(200);
    const envelope = response.json() as BoundaryEnvelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect(Array.isArray(envelope.issues)).toBe(true);

    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await snapshotDirs(root)).toEqual(dirsBefore);
    expect((await readFile(join(root, 'project.json'))).equals(corrupted)).toBe(true);
    expect(existsSync(join(root, '.git'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 30_000);
});

describe('既有 exports 文件保护对照：版本拒绝不得删改既有产物（独立实例）', () => {
  it('预置两个 zip（其一命中注入时钟的本地时间戳名，迫使选名走 -2 探测）→ 未来版本导出被拒 → 两个预置文件字节原样、无 -2 文件落盘、全树零追加', async () => {
    const started = await startServerOnTypical('export-boundary-protect');
    instances.push(started);
    const { server, root } = started;
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    // 预置既有产物：一个任意名 + 一个命中注入时钟本地时间戳的名字。
    await mkdir(join(root, 'exports'), { recursive: true });
    const stamp = stampOf(FIXED_NOW);
    const seededStampZip = join(root, 'exports', `site-${stamp}.zip`);
    const seededPlainZip = join(root, 'exports', 'existing-site.zip');
    await writeFile(seededStampZip, Buffer.from('PK\x05\x06-seeded-stamp-bytes'));
    await writeFile(seededPlainZip, Buffer.from('PK\x05\x06-seeded-plain-bytes'));
    const stampedBefore = await readFile(seededStampZip);
    const plainBefore = await readFile(seededPlainZip);
    const corrupted = await corruptToFutureVersion(root);
    // 基线取在预置与改盘之后：本轮断言只对「这次导出请求」负责。
    const treeBefore = await snapshotTree(root);
    const dirsBefore = await snapshotDirs(root);

    const response = await api(server, 'POST', '/api/export', { body: {} });
    expect(response.status).toBe(200);
    const envelope = response.json() as BoundaryEnvelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('version');
    expect(envelope.state).toMatchObject({ found: 3, supported: 2 });

    // 既有文件不得被删改：两个预置 zip 字节原样，exports/ 恰为这两项（无 -2 落盘）。
    expect((await readFile(seededStampZip)).equals(stampedBefore)).toBe(true);
    expect((await readFile(seededPlainZip)).equals(plainBefore)).toBe(true);
    expect(await readdir(join(root, 'exports'))).toEqual(
      ['existing-site.zip', `site-${stamp}.zip`].sort(),
    );
    // 全树零追加、目录集合不变（exports/ 在基线内已存在）。
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect(await snapshotDirs(root)).toEqual(dirsBefore);
    expect((await readFile(join(root, 'project.json'))).equals(corrupted)).toBe(true);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 30_000);
});

describe('私有快照助手自证（与业务例分列）', () => {
  it('能检出新增空目录 / 新增文件 / 字节变化 / 文件目录类型互换；完全一致时通过', async () => {
    const scratch = await freshDir('export-template-boundary-selfcheck');
    await writeFile(join(scratch, 'a.txt'), 'one', 'utf8');
    await mkdir(join(scratch, 'empty1'), { recursive: true });
    const before = await snapshotTree(scratch);

    // 对照：完全一致 → 通过（不抛）。
    expectTreesEqual(before, await snapshotTree(scratch));

    // 1. 新增空目录 → 检出。
    await mkdir(join(scratch, 'empty2'), { recursive: true });
    const withEmptyDir = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withEmptyDir)).toThrow();
    await rm(join(scratch, 'empty2'), { recursive: true, force: true });

    // 2. 新增文件 → 检出。
    await writeFile(join(scratch, 'b.txt'), 'two', 'utf8');
    const withNewFile = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withNewFile)).toThrow();
    await rm(join(scratch, 'b.txt'), { force: true });

    // 3. 字节变化 → 检出。
    await writeFile(join(scratch, 'a.txt'), 'changed', 'utf8');
    const withChangedBytes = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withChangedBytes)).toThrow();
    await writeFile(join(scratch, 'a.txt'), 'one', 'utf8');

    // 4. 文件 → 目录类型互换 → 检出。
    await rm(join(scratch, 'a.txt'), { force: true });
    await mkdir(join(scratch, 'a.txt'), { recursive: true });
    const withTypeSwap = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withTypeSwap)).toThrow();
  });
});
