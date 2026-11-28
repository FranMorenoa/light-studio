/**
 * W16 S7 P3 G12「构建/发布任务进度语言总数」回归——真实 `createStudioServer`
 * + 回环 HTTP + SSE，**零产品模块 mock**（沿用 helpers 的 `now` / `newId` 注入
 * 与回环脚手架）。
 *
 * 缺陷（G12，`docs/dev/w16-s7-p3-compatibility-matrix.json`）：`startBuild` /
 * `startPublish` 用 v1-only `readProject` 取 `site.locales.length` 作进度分母，
 * `readProject` 对 `schemaVersion=2` 在形状校验前就返回 `ok:false`，合法 v2 的
 * `total` 恒为 0；`tasks.ts` 把它透传到 `queued` / `precheck` 与成功时的 `write` 帧。
 *
 * 修复口径（本测试的验收形状）：
 * 1. 合法 v1 / v2 项目的任务 `total` = 本次请求实际盘面的声明语言数（不是成功
 *    语言数，不做逐语言进度）；
 * 2. 失败任务（future 版本 / 形状非法 v2 等）的 `queued` / `precheck` 保持原值——
 *    future 版本与形状非法 v2 旧行为是 `total=0`，修复后必须仍是 0；
 * 3. 全部失败层原样保持：坏 JSON / 非法 v1 形状仍是 HTTP 层 `internal(stage=http)`
 *    无任务；非法 v2 仍是 202 + 任务内失败（**不**变成锁外 HTTP 异常）；合法 v2
 *    发布仍被版本门拒绝（`task.done version`）。
 *
 * 打开时序（精确说明）：合法 v2 在 open 之前写盘（`writeProjectV2` 真实校验 +
 * `readProjectDocument` 复核）；坏 JSON / 非法形状走「先合法打开 v1，再外部改盘」
 * （时点在用例内注明），与上片 S-ST 系列一致。
 *
 * 证据边界：SSE「未发事件」是**有限窗口**（约 400ms）观察；五轴快照沿用上片通过
 * 验收的同构实现（文件 SHA + 目录哨兵入同一账，空目录增删可检出），文件末尾附
 * 助手自证例（不冒充产品红绿）；不声称 UI 点击、OS 退出码、全程持锁、真实并发。
 */

import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { cp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createStudioServer, type StudioServer } from '../../../../apps/studio/src/server/index.js';
import { ProjectV2Schema } from '../../../../packages/core-schema/src/index.js';
import {
  readPageDocuments,
  readProjectDocument,
  writeProjectV2,
} from '../../../../packages/project-io/src/index.js';
import {
  migratedFixture,
  S5_CSS,
  S5_HTML,
  S5_INSTANCES,
  S5_PAGE,
  S5_WORK,
  savePage,
} from '../../../support/block-build-fixture.js';
import { assertNoGitAncestor } from '../../../support/scene.js';
import { buildBlock, finalizeDigest, setupFamily } from '../../templates/block-helpers.js';

import {
  api,
  BUILTIN_TEMPLATES,
  FIXED_NOW,
  freshDir,
  SseReader,
  type SseEvent,
  stopServer,
  TYPICAL_FIXTURE,
} from './helpers.js';

/**
 * 目录项哨兵：快照里目录条目的值（sha256 十六进制串不会与它相撞）。
 * 目录集合与文件集合同入一账：空目录的新增 / 删除没有文件字节，只登记文件就检不出。
 */
const DIR_ENTRY = '\u0000dir';

/**
 * 夹具就绪 → 相对 POSIX 路径 → 内容 sha256（文件）或目录哨兵（目录，含空目录）
 * 的全量快照（沿用上片通过验收的同构实现）。
 */
function snapshot(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      const rel = relative(dir, path).split(sep).join('/');
      if (entry.isDirectory()) {
        files.set(rel, DIR_ENTRY);
        walk(path);
        continue;
      }
      files.set(rel, createHash('sha256').update(readFileSync(path)).digest('hex'));
    }
  };
  walk(dir);
  return files;
}

function diffOf(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): { readonly added: string[]; readonly changed: string[]; readonly removed: string[] } {
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  for (const [path, hash] of after) {
    const old = before.get(path);
    if (old === undefined) added.push(path);
    else if (old !== hash) changed.push(path);
  }
  for (const path of before.keys()) {
    if (!after.has(path)) removed.push(path);
  }
  return {
    added: [...added].sort(),
    changed: [...changed].sort(),
    removed: [...removed].sort(),
  };
}

/** 拒绝例共用的五轴断言：源与目录集合逐字节不变（含空目录）、无产物、无 Git、锁轴零写。 */
function expectRejectedAxes(
  dir: string,
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): void {
  const diff = diffOf(before, after);
  expect(diff.added, '任务调用不得新增任何文件或目录（含 .lock / dist / .git）').toEqual([]);
  expect(diff.changed, '源文件轴不允许任何字节或文件↔目录类型变化').toEqual([]);
  expect(diff.removed, '不允许删除任何既有文件或目录（含空目录）').toEqual([]);
  expect(existsSync(join(dir, 'dist')), '产物轴：dist 不被创建').toBe(false);
  expect(existsSync(join(dir, '.lock')), '锁轴：锁未被取').toBe(false);
  expect(existsSync(join(dir, '.git')), 'Git 轴：不访问仓库真实 Git').toBe(false);
}

/** 成功例的产物轴断言：新增只允许 dist 目录树（含 dist 目录项本身），源轴逐字节与目录集合不变。 */
function expectArtifactOnlyDiff(
  dir: string,
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): void {
  const diff = diffOf(before, after);
  expect(
    diff.added.filter((path) => path !== 'dist' && !path.startsWith('dist/')),
    '成功例只允许 dist/ 产物轴新增',
  ).toEqual([]);
  expect(diff.changed, '源文件轴不允许任何字节变化').toEqual([]);
  expect(diff.removed, '不允许删除任何既有文件或目录（含空目录）').toEqual([]);
}

/** 复制 typical 夹具到独立临时根（逐项复制避免 fs.cp 套一层目录，同 helpers 惯例）。 */
async function copyTypical(name: string): Promise<string> {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  return root;
}

/** 真实服务（固定时钟 / ULID，后台派生关闭保确定性）。 */
async function startServer(root: string, familyRoots?: readonly string[]): Promise<StudioServer> {
  let counter = 0;
  return createStudioServer({
    root,
    appVersion: '0.0.0-test',
    builtinTemplatesDir: BUILTIN_TEMPLATES,
    backgroundDerivation: false,
    now: () => FIXED_NOW,
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9DT${String(counter).padStart(3, '0')}`.slice(0, 26);
    },
    ...(familyRoots === undefined ? {} : { productionStyleFamilyRoots: familyRoots }),
  });
}

interface BuildableV2 {
  readonly root: string;
  readonly familyRoot: string;
  cleanup(): Promise<void>;
}

/**
 * 真实可构建的 v2 隔离夹具：minimal 夹具经真实迁移事务升 v2（migratedFixture 链路，
 * 含派生图补全），再自建一份 approved 风格族——真实清单、真实 digest、真实 block
 * 文件，不注册生产资产、不 mock。族根由调用方以 `productionStyleFamilyRoots` 注入
 * （Studio 宿主职责，`blocks.test.ts` 既有用法）：Studio 的块资源只从宿主注入的
 * 生产族根取（block-source.ts 的 `family-unavailable` 分支），项目内 templates 不作
 * 生产源——这是 S6 既定边界，本夹具按它准备。
 */
async function buildableV2Fixture(name: string): Promise<BuildableV2> {
  const root = await migratedFixture(name);
  const block = buildBlock({ id: 's5-synthetic', html: S5_HTML, css: S5_CSS });
  block.manifest.pageKinds = ['home', 'gallery', 'detail-preset'];
  block.manifest.inputs = [
    {
      name: 'content',
      type: 'works',
      required: true,
      role: 'content',
      localizable: false,
      expand: 'cover',
    },
  ];
  finalizeDigest(block.manifest);
  const family = await setupFamily({
    blocks: [{ build: block }],
    family: (manifest) => {
      manifest.provenance.status = 'approved';
    },
  });
  const project = ProjectV2Schema.parse(
    JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as unknown,
  );
  project.site.styleFamily = {
    id: family.family.id,
    version: family.family.version,
    digest: family.family.digest,
  };
  project.site.locales = ['zh-CN', 'en'];
  project.site.footer.en = 'Local synthetic fixture';
  project.addresses.en = { ...(project.addresses['zh-CN'] ?? {}) };
  await writeProjectV2(root, project);
  const document = await readProjectDocument(root);
  expect(document.ok, '夹具 project.json 必须是真实可读的合法 v2').toBe(true);
  if (document.ok) {
    expect(document.value.kind).toBe('v2');
  }
  const page = (await readPageDocuments(root)).find((item) => item.value.id === S5_PAGE);
  if (page?.kind !== 'v2') throw new Error('v2 page missing');
  await savePage(root, {
    ...page.value,
    layout: {
      ...page.value.layout,
      blocks: S5_INSTANCES.map((instanceId) => ({
        source: 'design' as const,
        instanceId,
        blockId: 's5-synthetic',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindings: { content: { type: 'works' as const, workIds: [S5_WORK] } },
      })),
    },
  });
  return { root, familyRoot: family.root, cleanup: () => family.cleanup() };
}

/** 合法 v2 文档：真实 v2 writer 落盘 + `readProjectDocument` 复核 `kind:'v2'`。 */
async function writeLegalV2(root: string, locales: readonly string[]): Promise<void> {
  await writeProjectV2(root, {
    schemaVersion: 2,
    site: {
      name: 'site',
      author: 'author',
      sourceLocale: 'zh-CN',
      locales: [...locales],
      styleFamily: { id: 'black-gold', version: '1.0.0', digest: 'a'.repeat(64) },
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    navigation: [],
    settings: { params: { enabled: true } },
    addresses: {},
  });
  const document = await readProjectDocument(root);
  expect(document.ok, '夹具必须是真实可读的合法 v2').toBe(true);
  if (document.ok) {
    expect(document.value.kind).toBe('v2');
    expect(document.value.value.site.locales).toEqual(locales);
  }
}

interface ProgressEvent {
  readonly type: string;
  readonly taskId?: string;
  readonly phase?: string;
  readonly done?: number;
  readonly total?: number;
  readonly ok?: boolean;
  readonly errorKind?: string;
  readonly artifacts?: string[];
}

interface Envelope {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly params?: { readonly stage?: string };
  readonly precondition?: { readonly reason: string };
  readonly value?: { readonly taskId?: string };
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 一次「202 提交 → 收齐同一 taskId 的 queued/precheck/task.done」的公共流程。
 * 返回收到的进度帧与结束帧，供各例按层断言。
 */
async function runTask(
  server: StudioServer,
  sse: SseReader,
  path: '/api/build' | '/api/publish',
): Promise<{
  readonly status: number;
  readonly envelope: Envelope;
  readonly queued: SseEvent;
  readonly precheck: SseEvent;
  readonly done: ProgressEvent;
}> {
  const response = await api(server, 'POST', path, { body: path === '/api/publish' ? {} : {} });
  // 202 失败层防线（返修 R1）：本助手只服务「202 接受」场景（HTTP 层失败例不走这里），
  // 接受状态码本身在此精确断言——routes 层若把 202 改成别的值，这里先红，任务信封再对也拦不住。
  expect(response.status, `${path} 必须以 202 接受（非 200 业务响应）`).toBe(202);
  const envelope = response.json() as Envelope;
  expect(envelope.ok, `${path} 应被接受为 202 任务`).toBe(true);
  const taskId = envelope.value?.taskId ?? '';
  expect(taskId).not.toBe('');
  const progressOf = (phase: string): Promise<SseEvent> =>
    sse.next(
      (event) =>
        event.type === 'task.progress' && event['taskId'] === taskId && event['phase'] === phase,
    );
  const done = (await sse.next(
    (event) => event.type === 'task.done' && event['taskId'] === taskId,
  )) as ProgressEvent;
  return {
    status: response.status,
    envelope,
    queued: await progressOf('queued'),
    precheck: await progressOf('precheck'),
    done,
  };
}

describe('合法 v2：任务进度分母 = 声明语言数（G12 修复点）', () => {
  it('T1 build：queued/precheck total=2 done=0（write 帧 total=2）；task.done 如实', async () => {
    const root = await copyTypical('tpt-v2-build');
    await writeLegalV2(root, ['zh-CN', 'en-US']);
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as Envelope).ok, '合法 v2 必须能真实打开').toBe(true);

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const { queued, precheck, done } = await runTask(server, sse, '/api/build');

        expect(queued).toMatchObject({ type: 'task.progress', phase: 'queued', done: 0, total: 2 });
        expect(precheck).toMatchObject({
          type: 'task.progress',
          phase: 'precheck',
          done: 0,
          total: 2,
        });
        // 无族资源的 v2 构建在真实链路失败（family-unavailable / schema），进度分母
        // 与失败层分开断言：终态如实记录，不把它当成发布政策结论。
        expect(done.ok).toBe(false);
        expect(typeof done.errorKind).toBe('string');
        expect(done.errorKind).not.toBe('internal');
        expectRejectedAxes(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  });

  it('T2 publish：queued/precheck total=2 done=0 → task.done{ok:false,errorKind:version}，五轴零写', async () => {
    const root = await copyTypical('tpt-v2-publish');
    await writeLegalV2(root, ['zh-CN', 'en-US']);
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as Envelope).ok).toBe(true);

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const { status, queued, precheck, done } = await runTask(server, sse, '/api/publish');

        expect(status).toBe(202);
        expect(queued).toMatchObject({ phase: 'queued', done: 0, total: 2 });
        expect(precheck).toMatchObject({ phase: 'precheck', done: 0, total: 2 });
        // 进度正确 ≠ 发布权限开放：版本门仍在任务内拒绝。
        expect(done.ok).toBe(false);
        expect(done.errorKind).toBe('version');
        expect(Object.keys(done).sort()).toEqual(['errorKind', 'ok', 'taskId', 'type']);
        expectRejectedAxes(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  });

  it('T3 build 成功例（真实 v2 隔离夹具 + 宿主注入 approved 族）：write 帧 done=2 total=2，产物轴仅 dist/', async () => {
    const fixture = await buildableV2Fixture('tpt-v2-build-ok');
    const server = await startServer(fixture.root, [fixture.familyRoot]);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root: fixture.root } });
      expect((opened.json() as Envelope).ok, '真实 v2 可构建夹具必须能打开').toBe(true);

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(fixture.root);
        const { queued, precheck, done } = await runTask(server, sse, '/api/build');

        expect(queued).toMatchObject({ phase: 'queued', done: 0, total: 2 });
        expect(precheck).toMatchObject({ phase: 'precheck', done: 0, total: 2 });
        expect(done.ok, '真实 v2 构建应在隔离夹具下成功').toBe(true);
        expect([...(done.artifacts ?? [])].sort()).toEqual(
          ['dist/.preview/zh-CN', 'dist/.preview/en'].sort(),
        );

        const write = (await sse.next(
          (event) =>
            event.type === 'task.progress' &&
            event['phase'] === 'write' &&
            event['taskId'] === done['taskId'],
        )) as ProgressEvent;
        expect(write).toMatchObject({ phase: 'write', done: 2, total: 2 });

        const ready = await sse.next((event) => event.type === 'preview.ready');
        expect(ready['locales']).toEqual(['zh-CN', 'en']);

        expectArtifactOnlyDiff(fixture.root, before, snapshot(fixture.root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, fixture.root);
      await fixture.cleanup();
    }
  });
});

describe('D：已打开项目外部改语言列表后，下一次请求新鲜读盘', () => {
  it('T4 同一实例两次 build：locales [zh-CN,en] → total=2；外部改三语言 → total=3', async () => {
    const fixture = await buildableV2Fixture('tpt-v2-locale-change');
    const server = await startServer(fixture.root, [fixture.familyRoot]);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root: fixture.root } });
      expect((opened.json() as Envelope).ok).toBe(true);

      const sse = await SseReader.open(server.url, server.token);
      try {
        // 第一次：声明两语言。
        const first = await runTask(server, sse, '/api/build');
        expect(first.queued).toMatchObject({ phase: 'queued', done: 0, total: 2 });

        // 外部合法改盘：读当前真实项目文档 → 改语言列表 → 真实 v2 writer 写回并复核。
        // 不改 open 状态；前一 task.done 已在上面的 runTask 中等到，这里才发下一请求。
        const current = await readProjectDocument(fixture.root);
        expect(current.ok && current.value.kind === 'v2').toBe(true);
        if (!current.ok || current.value.kind !== 'v2') {
          throw new Error('fixture project must be v2');
        }
        const updated = {
          ...current.value.value,
          site: { ...current.value.value.site, locales: ['zh-CN', 'en', 'fr-FR'] },
        };
        await writeProjectV2(fixture.root, updated);
        const document = await readProjectDocument(fixture.root);
        expect(document.ok && document.value.kind === 'v2').toBe(true);
        if (document.ok && document.value.kind === 'v2') {
          expect(document.value.value.site.locales).toEqual(['zh-CN', 'en', 'fr-FR']);
        }

        const second = await runTask(server, sse, '/api/build');
        expect(second.queued).toMatchObject({ phase: 'queued', done: 0, total: 3 });
        expect(second.precheck).toMatchObject({ phase: 'precheck', done: 0, total: 3 });
        // D 例的断言目标是「进度分母新鲜读盘」；fr-FR 没有地址页时构建终态由真实
        // 链路决定（0 页 artifact 也可能成功），不参与本例断言。
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, fixture.root);
      await fixture.cleanup();
    }
  });
});

describe('C：合法 v1 typical 夹具两入口回归（控制例，行为不变）', () => {
  it('C1 build：queued/precheck total=2，task.done ok:true，write 帧 done=2 total=2', async () => {
    const root = await copyTypical('tpt-v1-build');
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as Envelope).ok).toBe(true);

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const { queued, precheck, done } = await runTask(server, sse, '/api/build');

        expect(queued).toMatchObject({ phase: 'queued', done: 0, total: 2 });
        expect(precheck).toMatchObject({ phase: 'precheck', done: 0, total: 2 });
        expect(done.ok).toBe(true);
        expect([...(done.artifacts ?? [])].sort()).toEqual(
          ['dist/.preview/zh-CN', 'dist/.preview/en'].sort(),
        );

        const write = (await sse.next(
          (event) =>
            event.type === 'task.progress' &&
            event['phase'] === 'write' &&
            event['taskId'] === done['taskId'],
        )) as ProgressEvent;
        expect(write).toMatchObject({ phase: 'write', done: 2, total: 2 });

        const ready = await sse.next((event) => event.type === 'preview.ready');
        expect(ready['locales']).toEqual(['zh-CN', 'en']);

        expectArtifactOnlyDiff(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  });

  it('C2 publish：queued/precheck total=2，task.done ok:true（artifacts 正式目录），产物轴仅 dist/', async () => {
    const root = await copyTypical('tpt-v1-publish');
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as Envelope).ok).toBe(true);

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const { queued, precheck, done } = await runTask(server, sse, '/api/publish');

        expect(queued).toMatchObject({ phase: 'queued', done: 0, total: 2 });
        expect(precheck).toMatchObject({ phase: 'precheck', done: 0, total: 2 });
        expect(done.ok, 'typical v1 发布应成功（既有 publish.test.ts 同款链路）').toBe(true);
        expect([...(done.artifacts ?? [])].sort()).toEqual(['dist/en', 'dist/zh-CN'].sort());
        expect(existsSync(join(root, 'dist', 'zh-CN', 'publish-record.json'))).toBe(true);

        expectArtifactOnlyDiff(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('E：失败层保持（控制例，修复不得前移/吞并任何失败层）', () => {
  it('E1a future(schemaVersion=3) build：202 + total=0（旧值）+ task.done version', async () => {
    const root = await copyTypical('tpt-future-build');
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as Envelope).ok).toBe(true);
      // 时点：先合法打开 v1，再外部改盘成未来输入。
      await writeFile(
        join(root, 'project.json'),
        JSON.stringify({ schemaVersion: 3, note: 'future-version-input' }),
        'utf8',
      );

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const { queued, precheck, done } = await runTask(server, sse, '/api/build');

        expect(queued).toMatchObject({ phase: 'queued', done: 0, total: 0 });
        expect(precheck).toMatchObject({ phase: 'precheck', done: 0, total: 0 });
        expect(done.ok).toBe(false);
        expect(done.errorKind).toBe('version');
        expectRejectedAxes(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  });

  it('E1b future(schemaVersion=3) publish：202 + total=0（旧值）+ task.done version', async () => {
    const root = await copyTypical('tpt-future-publish');
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as Envelope).ok).toBe(true);
      await writeFile(
        join(root, 'project.json'),
        JSON.stringify({ schemaVersion: 3, note: 'future-version-input' }),
        'utf8',
      );

      const sse = await SseReader.open(server.url, server.token);
      try {
        const { queued, precheck, done } = await runTask(server, sse, '/api/publish');
        expect(queued).toMatchObject({ phase: 'queued', done: 0, total: 0 });
        expect(precheck).toMatchObject({ phase: 'precheck', done: 0, total: 0 });
        expect(done.ok).toBe(false);
        expect(done.errorKind).toBe('version');
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  });

  /**
   * HTTP 层失败例（坏 JSON / 非法 v1 形状）的公共流程：先合法 open v1，再外部破坏
   * （精确时点），POST 后收 `internal(stage=http)` 兜底信封；SSE「无任务事件」是
   * **有限窗口**（约 400ms）观察——HTTP 层失败没有 taskId，无法按 id 等待。
   */
  async function corruptThenInvoke(
    name: string,
    corrupt: (root: string) => Promise<void>,
    path: '/api/build' | '/api/publish',
  ): Promise<void> {
    const root = await copyTypical(name);
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as Envelope).ok).toBe(true);
      await corrupt(root);

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const response = await api(server, 'POST', path, { body: {} });
        expect(response.status).toBe(200);
        const envelope = response.json() as Envelope;
        expect(Object.keys(envelope).sort()).toEqual(['errorKind', 'ok', 'params']);
        expect(envelope.ok).toBe(false);
        expect(envelope.errorKind).toBe('internal');
        expect(envelope.params).toEqual({ stage: 'http' });

        await sleep(400);
        expect(
          sse.events().filter((event) => event.type.startsWith('task.')),
          'HTTP 层失败不应产生任何任务事件（有限窗口观察）',
        ).toEqual([]);

        expectRejectedAxes(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  }

  it('E2a 坏 JSON → build 是 internal(stage=http)，无任务', async () => {
    await corruptThenInvoke(
      'tpt-badjson-build',
      async (root) => {
        await writeFile(join(root, 'project.json'), '{ broken json', 'utf8');
      },
      '/api/build',
    );
  });

  it('E2b 坏 JSON → publish 是 internal(stage=http)，无任务', async () => {
    await corruptThenInvoke(
      'tpt-badjson-publish',
      async (root) => {
        await writeFile(join(root, 'project.json'), '{ broken json', 'utf8');
      },
      '/api/publish',
    );
  });

  it('E3a 非法 v1 形状（schemaVersion=1, site 缺字段）→ build 同层 internal(stage=http)', async () => {
    await corruptThenInvoke(
      'tpt-badv1-build',
      async (root) => {
        await writeFile(
          join(root, 'project.json'),
          JSON.stringify({ schemaVersion: 1, site: {} }),
          'utf8',
        );
      },
      '/api/build',
    );
  });

  it('E3b 非法 v1 形状 → publish 同层 internal(stage=http)', async () => {
    await corruptThenInvoke(
      'tpt-badv1-publish',
      async (root) => {
        await writeFile(
          join(root, 'project.json'),
          JSON.stringify({ schemaVersion: 1, site: {} }),
          'utf8',
        );
      },
      '/api/publish',
    );
  });

  /**
   * 形状非法 v2（schemaVersion=2 保留 styleFamily 但缺 settings/navigation/addresses）：
   * 旧 `readProject` 对它 `ok:false → total=0`（不抛），任务提交后在任务内失败——
   * build 的读盘抛错在 `runBuild` 的 try 内被分类为 internal，publish 在
   * `loadLayers` 版本门（先于形状校验）被 version 拒。修复不得把任一入口搬到
   * 锁外 HTTP 层：两例都应仍是 **202 + taskId + task.done**（层不变、信封不变）。
   */
  async function invalidV2Task(name: string, path: '/api/build' | '/api/publish'): Promise<void> {
    const root = await copyTypical(name);
    const server = await startServer(root);
    try {
      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect((opened.json() as Envelope).ok).toBe(true);
      // 时点：先合法打开 v1，再外部写非法 v2（保留 styleFamily 使 isBlockProject 命中）。
      await writeFile(
        join(root, 'project.json'),
        JSON.stringify({
          schemaVersion: 2,
          site: {
            name: 'x',
            author: 'x',
            sourceLocale: 'zh-CN',
            locales: ['zh-CN'],
            styleFamily: { id: 'black-gold', version: '1.0.0', digest: 'a'.repeat(64) },
            favicon: null,
            footer: { 'zh-CN': '' },
            basePath: '',
          },
        }),
        'utf8',
      );

      const sse = await SseReader.open(server.url, server.token);
      try {
        const before = snapshot(root);
        const { queued, precheck, done } = await runTask(server, sse, path);

        expect(queued).toMatchObject({ phase: 'queued', done: 0, total: 0 });
        expect(precheck).toMatchObject({ phase: 'precheck', done: 0, total: 0 });
        expect(done.ok).toBe(false);
        expect(done.errorKind).toBe(path === '/api/build' ? 'internal' : 'version');
        expectRejectedAxes(root, before, snapshot(root));
      } finally {
        await sse.close();
      }
    } finally {
      await stopServer(server, root);
    }
  }

  it('E4a 非法 v2 → build：202 + 任务内 internal（不得变成锁外 HTTP 异常）', async () => {
    await invalidV2Task('tpt-badv2-build', '/api/build');
  });

  it('E4b 非法 v2 → publish：202 + 任务内 version（版本门先于形状校验）', async () => {
    await invalidV2Task('tpt-badv2-publish', '/api/publish');
  });
});

describe('snapshot/diffOf 助手自证（目录集合盲区回归，沿用上片已验证实现）', () => {
  /** 本例只自证测试助手自身，不触产品与服务、不构成产品红绿。 */
  it('文件字节不变时，空目录新增与删除均被检出（含嵌套空目录）', () => {
    const dir = freshDirSync('tpt-helper-proof');
    writeFileSync(join(dir, 'a.txt'), 'payload', 'utf8');

    const before = snapshot(dir);
    expect(before.get('a.txt')).toBeDefined();

    mkdirSync(join(dir, 'unintended-empty', 'nested'), { recursive: true });
    const withEmptyDir = snapshot(dir);
    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe('payload');
    expect(diffOf(before, withEmptyDir).added).toEqual([
      'unintended-empty',
      'unintended-empty/nested',
    ]);
    expect(diffOf(before, withEmptyDir).changed).toEqual([]);
    expect(diffOf(before, withEmptyDir).removed).toEqual([]);

    rmSync(join(dir, 'unintended-empty'), { recursive: true });
    const afterRemoval = snapshot(dir);
    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe('payload');
    const removalDiff = diffOf(withEmptyDir, afterRemoval);
    expect(removalDiff.added).toEqual([]);
    expect(removalDiff.changed).toEqual([]);
    expect(removalDiff.removed).toEqual(['unintended-empty', 'unintended-empty/nested']);

    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  });
});

/** freshDir 的同步版：仓外唯一临时目录，保留同类自证例的同步写法。 */
function freshDirSync(name: string): string {
  const base = join(tmpdir(), 'psb-tests');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, `studio-server-${name}-`));
  assertNoGitAncestor(dir);
  return dir;
}
