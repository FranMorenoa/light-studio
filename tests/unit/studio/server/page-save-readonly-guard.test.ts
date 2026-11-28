/**
 * W16 S7 P3 · v1 普通页面保存只读防护（矩阵 G01 的 `POST /api/save` `kind=page`
 * 剩余写面，ADR-0078 / D-227，data-model.md §11.3-5）。
 *
 * 覆盖：v1 项目下合法标题/元数据、`body` 正文、`modules` 与空补丁一律
 * `precondition / invalid-state` 拒写且零副作用；v1 内既有 v2 页继续拒写（G02，
 * page-version-guard.test.ts 已验收，这里作对照）；合法 v1 页加 `layout` 仍被
 * `PageV2Schema.strict` 拒收（schema 先于版本门）；格式本来非法的请求保留既有
 * usage / schema 行为；真实 v2 的合法保存、正文替换与 block 草稿校验保持。
 *
 * 版本判断在服务端写锁内读当前 `project.json`（外部显式升 v2 后同一 patch 变量
 * 由拒转成功即证）；锁内时序不以用例声称，位置由 save() → withWriteLock →
 * applyPatch → applyEntityPatch 的调用链支持。成功通知（recordSaved →
 * onFilesWritten）无直接事件观测，以代码路径为据；读盘抛错（I/O 分支）未独立
 * 实跑，只有代码路径证据。每个 describe 用独立隔离实例，不共享可污染状态。
 */

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { buildBlock, setupFamily } from '../../templates/block-helpers.js';
import { api, readBytes, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const PAGE_TARGET = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const PAGE_HOME = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
const PAGE_ABOUT = '01JD8Q2W3X4Y5Z6A7B8C9DP003';
const PAGE_DETAIL = '01JD8Q2W3X4Y5Z6A7B8C9DP004';
const WORK_REFERENCED = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const COLLECTION_FOLLOWED = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
const V2_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV501';
const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

function pagePath(root: string, id: string): string {
  return join(root, 'content', 'pages', `${id}.md`);
}

/** 受保护面全量字节：项目文档 + 目标/兄弟页面 + 被引用作品 + 合集整表。 */
async function protectedBytes(root: string): Promise<Buffer[]> {
  return Promise.all([
    readBytes(join(root, 'project.json')),
    readBytes(pagePath(root, PAGE_TARGET)),
    readBytes(pagePath(root, PAGE_HOME)),
    readBytes(pagePath(root, PAGE_ABOUT)),
    readBytes(pagePath(root, PAGE_DETAIL)),
    readBytes(join(root, 'content', 'works', `${WORK_REFERENCED}.md`)),
    readBytes(join(root, 'content', 'collections.json')),
  ]);
}

/** v1 下的合法 modules 补丁（形状与 save.test.ts 的编排用例同源）。 */
function legalModules(): Record<string, unknown>[] {
  return [
    {
      type: 'section',
      title: '不该写进去的章节',
      intro: { 'zh-CN': '简介' },
      source: { mode: 'fixed', workIds: [WORK_REFERENCED] },
    },
    {
      type: 'gallery',
      title: '不该写进去的展列',
      source: { mode: 'follow', collectionId: COLLECTION_FOLLOWED, includeDescendants: false },
    },
  ];
}

function layout(): Record<string, unknown> {
  return {
    mode: 'blocks',
    blocks: [],
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };
}

function v2Page(id: string, title: string, kind = 'custom'): Record<string, unknown> {
  return {
    id,
    kind,
    parentId: null,
    title,
    intro: { 'zh-CN': '' },
    inNavigation: false,
    order: 0,
    withdrawn: false,
    layout: layout(),
  };
}

/** v2 项目文档。`styleFamily` 用不存在的 `legacy` 引用即可（前三片守卫同一先例）。 */
function v2Project(
  pageId: string,
  styleFamily: { id: string; version: string; digest: string } = LEGACY_FAMILY,
): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name: 'page-save-readonly-guard',
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily,
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': { [pageId]: 'index' } },
  };
}

/** 在已有 v1 实例的项目里显式准备合法 v2：清掉 v1 页，只留一个 v2 页。 */
async function prepareV2(
  root: string,
  pageId: string,
  options: { readonly kind?: string; readonly styleFamily?: typeof LEGACY_FAMILY } = {},
): Promise<void> {
  const directory = join(root, 'content', 'pages');
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  await writeFile(
    pagePath(root, pageId),
    writeFrontMatter(v2Page(pageId, '升级后的页面', options.kind ?? 'custom'), 'v2 正文'),
  );
  await writeProjectV2(root, v2Project(pageId, options.styleFamily ?? LEGACY_FAMILY));
}

describe('v1 项目：合法页面补丁一律拒写且零副作用（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('page-save-guard-v1');
    server = started.server;
    root = started.root;
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('标题/元数据/body/modules/空补丁 → invalid-state 指向页面路径，七个文件字节不变', async () => {
    const patches: readonly Record<string, unknown>[] = [
      { title: '不该写进去的标题' },
      { inNavigation: false },
      { intro: { 'zh-CN': '不该写进去的简介' } },
      { body: '不该写进去的正文' },
      { modules: legalModules() },
      {},
    ];
    for (const patch of patches) {
      const before = await protectedBytes(root);
      const response = await api(server, 'POST', '/api/save', {
        body: { kind: 'page', id: PAGE_TARGET, patch },
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: {
          reason: 'invalid-state',
          path: `content/pages/${PAGE_TARGET}.md`,
        },
      });
      expect(await protectedBytes(root)).toEqual(before);
    }

    // 盘面确实还是 v1：拒写不隐式升版。
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(onDisk.schemaVersion).toBe(1);
  });

  it('G02 对照：v1 内既有 v2 页拒写；合法 v1 页 + layout 仍被 PageV2Schema.strict 拒收', async () => {
    const v2File = pagePath(root, V2_PAGE_ID);
    await writeFile(v2File, writeFrontMatter(v2Page(V2_PAGE_ID, '板块页面'), 'v2 正文保留'));
    try {
      const beforePage = await readBytes(v2File);
      const beforeProject = await readBytes(join(root, 'project.json'));
      for (const patch of [
        { title: '板块页面（已改）' },
        { body: '不该写进去' },
        { layout: layout() },
      ]) {
        const response = await api(server, 'POST', '/api/save', {
          body: { kind: 'page', id: V2_PAGE_ID, patch },
        });
        expect(response.json()).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state', path: `content/pages/${V2_PAGE_ID}.md` },
        });
        expect(await readBytes(v2File)).toEqual(beforePage);
        expect(await readBytes(join(root, 'project.json'))).toEqual(beforeProject);
      }
    } finally {
      await rm(v2File, { force: true });
    }

    // strict 对照（page-version-guard 先例）：schema 失败先于版本门，不是隐式升版。
    const targetFile = pagePath(root, PAGE_TARGET);
    const before = await readBytes(targetFile);
    const response = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_TARGET, patch: { layout: layout() } },
    });
    expect(response.json()).toMatchObject({ ok: false, errorKind: 'schema' });
    expect(await readBytes(targetFile)).toEqual(before);
  });

  it('格式本来非法的请求保留 usage / schema 行为（门不遮蔽既有校验）', async () => {
    const before = await protectedBytes(root);

    const badBody = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_TARGET, patch: { body: 42 } },
    });
    expect(badBody.json()).toMatchObject({
      ok: false,
      errorKind: 'usage',
      usage: { arg: 'body', expected: 'string' },
    });

    const badModules = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'page',
        id: PAGE_TARGET,
        patch: { modules: [{ type: 'freeform-html', html: '<script>alert(1)</script>' }] },
      },
    });
    expect(badModules.json()).toMatchObject({ ok: false, errorKind: 'schema' });

    const badTitle = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_TARGET, patch: { title: 42 } },
    });
    expect(badTitle.json()).toMatchObject({ ok: false, errorKind: 'schema' });

    // 三发全是失败：受保护面字节不变。
    expect(await protectedBytes(root)).toEqual(before);
  });

  it('拒绝不增长 revision：同一实例显式升 v2 后，同一 patch 变量由拒转成功且 revision 从 1 开始', async () => {
    const patch = { title: '同一个补丁先拒后过' };
    const rejected = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_TARGET, patch },
    });
    expect(rejected.json()).toMatchObject({ ok: false, errorKind: 'precondition' });

    // 外部显式升级（真实 writeProjectV2）：清掉 v1 页只留一个 v2 页（loadBlockSource
    // 不接受混合版本，page-version-guard 升级先例）。重发同一 patch 变量、不重新 open
    // ——门读的是锁内当前盘面，不是打开时的缓存。这证明的是「不用 open 缓存」，
    // 不是锁内竞态。
    await prepareV2(root, V2_PAGE_ID);
    const retry = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: V2_PAGE_ID, patch },
    });
    expect(retry.status).toBe(200);
    expect(retry.json()).toMatchObject({ ok: true, value: { revision: 1 } });
    const saved = await readFile(pagePath(root, V2_PAGE_ID), 'utf8');
    expect(saved).toContain(`title: ${patch.title}`);
    expect(saved).not.toContain('modules:');
  });
});

describe('坏 project.json：既有信封且零写入（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let projectFile: string;
  let targetBefore: Buffer;

  beforeAll(async () => {
    const started = await startServerOnTypical('page-save-guard-readfail');
    server = started.server;
    root = started.root;
    projectFile = join(root, 'project.json');
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    targetBefore = await readBytes(pagePath(root, PAGE_TARGET));
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('坏 JSON → 现有 internal 信封、页面字节不变；恢复后回到版本门拒写', async () => {
    const corrupted = '{ 这不是 JSON';
    const projectBefore = await readBytes(projectFile);
    await writeFile(projectFile, corrupted);

    // 坏 JSON 在锁外 save() 的项目文档预读就被接住（work-collection-guard readfail
    // 同款分层）；版本门根本没跑到。这里按实际观察记录，不改错误形状。
    const failed = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_TARGET, patch: { title: '坏项目时不该写' } },
    });
    expect(failed.status).toBe(200);
    expect(failed.json()).toMatchObject({
      ok: false,
      errorKind: 'internal',
      params: { stage: 'http' },
    });
    expect(await readBytes(pagePath(root, PAGE_TARGET))).toEqual(targetBefore);
    // 损坏的盘面原样保留：服务不悄悄改写项目文档。
    expect(await readBytes(projectFile)).toEqual(Buffer.from(corrupted));

    // 恢复原始 v1 字节后重试：回到版本门（不是恢复放行）。
    await writeFile(projectFile, projectBefore);
    const retry = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_TARGET, patch: { title: '恢复后仍应拒写' } },
    });
    expect(retry.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `content/pages/${PAGE_TARGET}.md` },
    });
    expect(await readBytes(pagePath(root, PAGE_TARGET))).toEqual(targetBefore);
  });
});

describe('未来版本与锁冲突：不绕过门（独立实例）', () => {
  it('schemaVersion=99 → 锁层拦截零写入；恢复 v1 后同为版本门拒写', async () => {
    const started = await startServerOnTypical('page-save-guard-future');
    const { server: futureServer, root: futureRoot } = started;
    const projectFile = join(futureRoot, 'project.json');
    try {
      expect(
        (await api(futureServer, 'POST', '/api/open', { body: { root: futureRoot } })).json(),
      ).toMatchObject({ ok: true });
      const projectBefore = await readBytes(projectFile);
      const pageBefore = await readBytes(pagePath(futureRoot, PAGE_TARGET));
      const future = JSON.parse(projectBefore.toString('utf8')) as Record<string, unknown>;
      future['schemaVersion'] = 99;
      await writeFile(projectFile, JSON.stringify(future, null, 2));

      const blocked = await api(futureServer, 'POST', '/api/save', {
        body: { kind: 'page', id: PAGE_TARGET, patch: { title: '未来版本不该写' } },
      });
      expect(blocked.status).toBe(200);
      // 未来版本在锁的写权限判定就被拦（precondition / invalid-state，不带 path）；
      // 版本门的 !ok 分支是第二道防线。无论走哪层，写都不发生。
      expect(blocked.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      expect(await readBytes(pagePath(futureRoot, PAGE_TARGET))).toEqual(pageBefore);

      await writeFile(projectFile, projectBefore);
      const restored = await api(futureServer, 'POST', '/api/save', {
        body: { kind: 'page', id: PAGE_TARGET, patch: { title: '恢复后仍应拒写' } },
      });
      expect(restored.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: `content/pages/${PAGE_TARGET}.md` },
      });
      expect(await readBytes(pagePath(futureRoot, PAGE_TARGET))).toEqual(pageBefore);
    } finally {
      await stopServer(started.server, started.root);
    }
  });

  it('锁冲突 → locked 且零写入；释放后显式升 v2 再保存成功', async () => {
    const started = await startServerOnTypical('page-save-guard-lock');
    const { server: lockServer, root: lockRoot } = started;
    const lockFile = join(lockRoot, '.lock');
    try {
      expect(
        (await api(lockServer, 'POST', '/api/open', { body: { root: lockRoot } })).json(),
      ).toMatchObject({ ok: true });
      const pageBefore = await readBytes(pagePath(lockRoot, PAGE_TARGET));
      await writeFile(
        lockFile,
        JSON.stringify({
          pid: 999_999,
          host: 'OTHER-HOST',
          startedAt: '2026-10-17T00:00:00.000Z',
          appVersion: '0.0.0-other',
          mode: 'process',
        }),
        'utf8',
      );
      const blocked = await api(lockServer, 'POST', '/api/save', {
        body: { kind: 'page', id: PAGE_TARGET, patch: { title: '锁着呢不该写' } },
      });
      expect(blocked.status).toBe(200);
      expect(blocked.json()).toMatchObject({
        ok: false,
        errorKind: 'locked',
        lock: { pid: 999_999, host: 'OTHER-HOST', mode: 'process' },
      });
      expect(await readBytes(pagePath(lockRoot, PAGE_TARGET))).toEqual(pageBefore);
    } finally {
      await rm(lockFile, { force: true });
    }

    // 释放后同一实例升 v2 再保存：锁冲突没有留下失败状态。
    await prepareV2(lockRoot, V2_PAGE_ID);
    const retry = await api(lockServer, 'POST', '/api/save', {
      body: { kind: 'page', id: V2_PAGE_ID, patch: { title: '解锁后的标题' } },
    });
    expect(retry.json()).toMatchObject({ ok: true, value: { revision: 1 } });
    expect(await readFile(pagePath(lockRoot, V2_PAGE_ID), 'utf8')).toContain('title: 解锁后的标题');
    await stopServer(lockServer, lockRoot);
  });
});

describe('真实 v2 项目：合法保存、正文替换与 block 校验保持（独立实例）', () => {
  const ID = '01JD8Q2W3X4Y5Z6A7B8C9DV502';
  const INSTANCE = '01JD8Q2W3X4Y5Z6A7B8C9DV503';

  let server: StudioServer;
  let root: string;
  let family: Awaited<ReturnType<typeof setupFamily>>;
  let file: string;

  beforeAll(async () => {
    family = await setupFamily({
      blocks: [{ build: buildBlock() }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    const started = await startServerOnTypical('page-save-guard-v2', {
      productionStyleFamilyRoots: [family.root],
    });
    server = started.server;
    root = started.root;
    // 夹具块的 pageKinds 只有 'home'、styleFamilyId 是夹具族：页面 kind 与项目
    // styleFamily 必须与块声明一致，否则命中的是 block.incompatible（kind/族不兼容）
    // 而不是本轮要对照的参数校验诊断（page-version-guard 真实 v2 describe 同款）。
    await prepareV2(root, ID, {
      kind: 'home',
      styleFamily: {
        id: family.family.id,
        version: family.family.version,
        digest: family.family.digest,
      },
    });
    file = pagePath(root, ID);
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
    await family?.cleanup();
  });

  it('合法保存与正文整体替换仍成功（frontmatter 合并 + body 特权）', async () => {
    const replaced = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'page',
        id: ID,
        patch: { title: 'v2 页面（已改）', body: '替换后的 v2 正文。' },
      },
    });
    expect(replaced.status).toBe(200);
    expect(replaced.json()).toMatchObject({ ok: true, value: { revision: 1 } });
    const saved = await readFile(file, 'utf8');
    expect(saved).toContain('title: v2 页面（已改）');
    expect(saved).toContain('替换后的 v2 正文。');

    // 省略 body：正文原样保留，只有标题动。
    const kept = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: ID, patch: { title: 'v2 页面（再改）' } },
    });
    expect(kept.json()).toMatchObject({ ok: true, value: { revision: 2 } });
    const after = await readFile(file, 'utf8');
    expect(after).toContain('title: v2 页面（再改）');
    expect(after).toContain('替换后的 v2 正文。');
  });

  it('非法 block 参数仍被 diagnostics 拦截且字节不变', async () => {
    const before = await readBytes(file);
    const block = {
      source: 'design',
      instanceId: INSTANCE,
      blockId: 'fixture-block-1',
      blockVersion: '1.0.0',
      variantId: 'default',
      params: { unknown: true },
      bindings: {},
    };
    const response = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'page',
        id: ID,
        patch: { layout: { ...layout(), blocks: [block] } },
      },
    });
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'diagnostics',
      diagnostics: [{ code: 'block.params_invalid', target: { kind: 'page', id: ID } }],
    });
    expect(await readBytes(file)).toEqual(before);
  });
});
