/**
 * W16 S7 P3 · 项目文档保存版本防护（矩阵 G01 的 `POST /api/save kind=project` 子集）。
 *
 * 只覆盖项目文档这一个写面：v1 项目的 `site` / `navigation` / `settings` / `addresses`
 * 与空补丁必须拒写且零副作用；真实 v2 项目的设置保存、导航整表替换与镜像同步保持可用，
 * 槽位冲突与 schema 失败仍然零写入。work / page / collection 写面、G09 混合版本读取、
 * Q08 修复策略与兼容窗口都不在本文件范围。
 *
 * 所有断言走真实本地 HTTP + `tests/.tmp` 下的隔离项目；不 mock 版本门，也不碰真实 registry。
 */

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { api, readBytes, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const P1 = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
const P2 = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const P3 = '01JD8Q2W3X4Y5Z6A7B8C9DP003';
const P4 = '01JD8Q2W3X4Y5Z6A7B8C9DP004';
const ALL_TYPICAL_PAGES = [P1, P2, P3, P4];

function v2Layout(): Record<string, unknown> {
  return {
    mode: 'blocks',
    blocks: [],
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };
}

function v2Page(id: string, title: string): Record<string, unknown> {
  return {
    id,
    kind: 'custom',
    parentId: null,
    title,
    intro: { 'zh-CN': '' },
    inNavigation: false,
    order: 0,
    withdrawn: false,
    layout: v2Layout(),
  };
}

/**
 * v2 项目文档。`styleFamily` 用不存在的 `legacy` 引用即可：项目保存不解析族，
 * 页面守卫切片已用同一先例（page-version-guard.test.ts）。
 */
function v2Project(): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name: 'project-write-guard',
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) },
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': { [P1]: 'index' } },
  };
}

function pagePath(root: string, id: string): string {
  return join(root, 'content', 'pages', `${id}.md`);
}

/**
 * 把 `typical` 复制出来的项目换成真实 v2：项目文档 v2 + 页面目录只留给定 v2 页。
 * 必须在 `POST /api/open` 之前调用。
 */
async function writeV2Fixture(
  root: string,
  pages: readonly { readonly id: string; readonly title: string }[],
): Promise<void> {
  await writeProjectV2(root, v2Project());
  const directory = join(root, 'content', 'pages');
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  for (const page of pages) {
    await writeFile(
      pagePath(root, page.id),
      writeFrontMatter(v2Page(page.id, page.title), `正文保留：${page.title}`),
    );
  }
}

async function readProjectJson(root: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as Record<string, unknown>;
}

describe('v1 项目：kind=project 全部拒写且零副作用（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('project-write-guard-v1');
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

  it('site / navigation / settings / addresses / 空补丁：均 invalid-state，project.json 与四个页面原始字节不变', async () => {
    const projectFile = join(root, 'project.json');
    const projectBefore = await readBytes(projectFile);
    const pagesBefore = await Promise.all(
      ALL_TYPICAL_PAGES.map((id) => readBytes(pagePath(root, id))),
    );

    const state = await api(server, 'GET', '/api/state');
    const project = (
      state.json() as {
        value: {
          project: {
            site: Record<string, unknown>;
            settings: Record<string, unknown>;
            navigation: readonly Record<string, unknown>[];
            addresses: Record<string, unknown>;
          };
        };
      }
    ).value.project;

    const patches: readonly Record<string, unknown>[] = [
      { site: { ...project.site, author: '不该写进去的作者' } },
      // 删掉最后一个导航项：旧实现会改 project.json 并把该页 inNavigation 翻成 false。
      { navigation: project.navigation.slice(0, 2) },
      { settings: { params: { enabled: false } } },
      { addresses: { 'zh-CN': {} } },
      {},
    ];

    for (const patch of patches) {
      const response = await api(server, 'POST', '/api/save', {
        body: { kind: 'project', id: 'project', patch },
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      expect(await readBytes(projectFile)).toEqual(projectBefore);
      expect(
        await Promise.all(ALL_TYPICAL_PAGES.map((id) => readBytes(pagePath(root, id)))),
      ).toEqual(pagesBefore);
    }

    const onDisk = await readProjectJson(root);
    expect(onDisk['schemaVersion']).toBe(1);
    // 正文（frontmatter 之外）逐字保留：导航拒写不得留下镜像半成品。
    const p2 = await readFile(pagePath(root, P2), 'utf8');
    expect(p2.slice(p2.indexOf('---', 4))).toContain('展列正文');
  });

  it('拒绝不增长 revision：同一实例显式升 v2 后保存页面从 revision 1 开始', async () => {
    const rejected = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch: { settings: { params: { enabled: false } } } },
    });
    expect(rejected.json()).toMatchObject({ ok: false, errorKind: 'precondition' });

    // W16 S7 P3 作品/合集防护切片起 v1 下 kind=work 进只读门；页面只读防护切片
    // （page-save-readonly-guard）起 kind=page 同样入门（ADR-0078 / D-227）。「合法
    // 保存探针」改为同一实例显式升 v2 后保存——P2 页面文件保持 v1 形状（无 layout
    // 走 PageSchema 分派，v2 项目下 legacy 页形状分派是既有行为），继续证明项目文档
    // 拒写不增长 revision，拒绝与字节断言不变。
    await writeProjectV2(root, v2Project());
    const legal = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: P2, patch: { title: '项目写门后的合法页面保存' } },
    });
    expect(legal.json()).toMatchObject({ ok: true, value: { revision: 1 } });
  });
});

describe('真实 v2 项目：设置保存与锁冲突恢复（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('project-write-guard-v2-settings');
    server = started.server;
    root = started.root;
    await writeV2Fixture(root, [
      { id: P1, title: '首页' },
      { id: P2, title: '展列' },
      { id: P3, title: '关于' },
    ]);
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('锁被他人持有 → locked 且零写入；释放后同一补丁成功、无关页面字节不动', async () => {
    const projectFile = join(root, 'project.json');
    const projectBefore = await readBytes(projectFile);
    const pagesBefore = await Promise.all([P1, P2, P3].map((id) => readBytes(pagePath(root, id))));
    const patch = { settings: { params: { enabled: false } } };

    const lockFile = join(root, '.lock');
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
    try {
      const blocked = await api(server, 'POST', '/api/save', {
        body: { kind: 'project', id: 'project', patch },
      });
      expect(blocked.status).toBe(200);
      expect(blocked.json()).toMatchObject({
        ok: false,
        errorKind: 'locked',
        lock: { pid: 999_999, host: 'OTHER-HOST' },
      });
      expect(await readBytes(projectFile)).toEqual(projectBefore);
      expect(await Promise.all([P1, P2, P3].map((id) => readBytes(pagePath(root, id))))).toEqual(
        pagesBefore,
      );
    } finally {
      await rm(lockFile, { force: true });
    }

    // 锁释放后同一补丁成功：锁冲突没有留下失败状态；revision 从 0 走到 1（冲突未计数）。
    const retry = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch },
    });
    expect(retry.json()).toMatchObject({ ok: true, value: { revision: 1 } });

    const project = await readProjectJson(root);
    expect(project['schemaVersion']).toBe(2);
    expect(project['settings']).toEqual({ params: { enabled: false } });
    // 只改 site.settings：三个页面一个字节都不动（镜像只在 navigation 补丁时同步）。
    expect(await Promise.all([P1, P2, P3].map((id) => readBytes(pagePath(root, id))))).toEqual(
      pagesBefore,
    );
  });

  it('支持编辑保存 site.name / site.author / site.basePath，并拒绝空名称与只读字段改写（D-279）', async () => {
    const projectFile = join(root, 'project.json');
    const saved = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'project',
        id: 'project',
        patch: { site: { name: '新摄影站点', author: '林摄影', basePath: '/gallery' } },
      },
    });
    expect(saved.status).toBe(200);
    expect(saved.json()).toMatchObject({ ok: true });

    const onDisk = await readProjectJson(root);
    expect(onDisk['site']).toMatchObject({
      name: '新摄影站点',
      author: '林摄影',
      basePath: '/gallery',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
    });

    const beforeInvalid = await readBytes(projectFile);
    const emptyName = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch: { site: { name: '   ' } } },
    });
    expect(emptyName.json()).toMatchObject({ ok: false, errorKind: 'schema' });
    expect(await readBytes(projectFile)).toEqual(beforeInvalid);

    const mutateReadonly = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch: { site: { locales: ['en-US'] } } },
    });
    expect(mutateReadonly.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    expect(await readBytes(projectFile)).toEqual(beforeInvalid);
  });
});

describe('真实 v2 项目：导航整表替换与镜像同步（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('project-write-guard-v2-nav');
    server = started.server;
    root = started.root;
    await writeV2Fixture(root, [
      { id: P1, title: '首页' },
      { id: P2, title: '展列' },
      { id: P3, title: '关于' },
    ]);
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('加 P2/P3 → 导航写入且两页镜像翻转、正文与其它键原样；删 P2 → 镜像翻回；未涉及页字节不动', async () => {
    const page1Before = await readBytes(pagePath(root, P1));
    const page2Before = await readFile(pagePath(root, P2), 'utf8');
    const page3Before = await readFile(pagePath(root, P3), 'utf8');

    const navigation = [
      { pageId: P2, label: { 'zh-CN': '展列' }, order: 0 },
      { pageId: P3, label: { 'zh-CN': '关于' }, order: 1 },
    ];
    const added = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch: { navigation } },
    });
    expect(added.json()).toMatchObject({ ok: true, value: { revision: 1 } });

    const project = await readProjectJson(root);
    expect(project['navigation']).toEqual(navigation);
    expect(await readFile(pagePath(root, P2), 'utf8')).toBe(
      page2Before.replace('inNavigation: false', 'inNavigation: true'),
    );
    expect(await readFile(pagePath(root, P3), 'utf8')).toBe(
      page3Before.replace('inNavigation: false', 'inNavigation: true'),
    );
    expect(await readBytes(pagePath(root, P1))).toEqual(page1Before);

    // 镜像回写只碰 inNavigation 一键：正文与 layout 仍在。
    const page2AfterAdd = await readFile(pagePath(root, P2), 'utf8');
    expect(page2AfterAdd.slice(page2AfterAdd.indexOf('---', 4))).toContain('正文保留：展列');
    expect(page2AfterAdd).toContain('mode: blocks');

    // 删 P2：project.json 只剩 P3；P2 镜像翻回 false，P3 已一致不再重写，P1 仍不动。
    const reduced = [{ pageId: P3, label: { 'zh-CN': '关于' }, order: 0 }];
    const removed = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch: { navigation: reduced } },
    });
    expect(removed.json()).toMatchObject({ ok: true, value: { revision: 2 } });
    expect((await readProjectJson(root))['navigation']).toEqual(reduced);
    expect(await readFile(pagePath(root, P2), 'utf8')).toBe(page2Before);
    expect(await readFile(pagePath(root, P3), 'utf8')).toBe(
      page3Before.replace('inNavigation: false', 'inNavigation: true'),
    );
    expect(await readBytes(pagePath(root, P1))).toEqual(page1Before);
  });

  it('槽位 order 重复 → nav-slot-occupied，project.json 与三个页面字节全不动', async () => {
    const projectFile = join(root, 'project.json');
    const projectBefore = await readBytes(projectFile);
    const pagesBefore = await Promise.all([P1, P2, P3].map((id) => readBytes(pagePath(root, id))));

    const response = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'project',
        id: 'project',
        patch: {
          navigation: [
            { pageId: P1, label: { 'zh-CN': '首页' }, order: 0 },
            { pageId: P2, label: { 'zh-CN': '展列' }, order: 0 },
          ],
        },
      },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'nav-slot-occupied', path: 'project.json' },
    });
    expect(await readBytes(projectFile)).toEqual(projectBefore);
    expect(await Promise.all([P1, P2, P3].map((id) => readBytes(pagePath(root, id))))).toEqual(
      pagesBefore,
    );
  });

  it('schema 失败（settings.params.enabled 不是布尔）→ schema + issues，字节不动', async () => {
    const projectFile = join(root, 'project.json');
    const projectBefore = await readBytes(projectFile);
    const pagesBefore = await Promise.all([P1, P2, P3].map((id) => readBytes(pagePath(root, id))));

    const response = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'project',
        id: 'project',
        patch: { settings: { params: { enabled: 'yes' } } },
      },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as {
      ok: boolean;
      errorKind?: string;
      issues?: readonly { path: string; sourceFile?: string }[];
    };
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect((envelope.issues ?? []).length).toBeGreaterThan(0);
    expect(envelope.issues?.[0]?.sourceFile).toBe('project.json');
    expect(await readBytes(projectFile)).toEqual(projectBefore);
    expect(await Promise.all([P1, P2, P3].map((id) => readBytes(pagePath(root, id))))).toEqual(
      pagesBefore,
    );
  });
});

describe('外部显式升级 v2 后同一补丁重试（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('project-write-guard-upgrade');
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

  it('同一补丁先拒后过：外部写成 v2 后保存成功（锁内读盘，不用 open 缓存）', async () => {
    const patch = { settings: { params: { enabled: false } } };
    const before = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch },
    });
    expect(before.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state' },
    });

    await writeV2Fixture(root, [{ id: P1, title: '升级后的首页' }]);

    const retry = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch },
    });
    expect(retry.json()).toMatchObject({ ok: true, value: { revision: 1 } });

    const project = await readProjectJson(root);
    expect(project['schemaVersion']).toBe(2);
    expect(project['settings']).toEqual({ params: { enabled: false } });
  });
});

describe('项目文档读取失败：既有信封且不写盘（独立实例）', () => {
  let server: StudioServer;
  let root: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('project-write-guard-readfail');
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

  it('坏 project.json → internal/stage=http、页面字节不变；恢复后同一补丁仍按 v1 拒写', async () => {
    const projectFile = join(root, 'project.json');
    const projectBefore = await readBytes(projectFile);
    const pageBefore = await readBytes(pagePath(root, P2));
    const broken = '{ 这不是 JSON';
    await writeFile(projectFile, broken, 'utf8');

    const failed = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch: { settings: { params: { enabled: false } } } },
    });
    expect(failed.status).toBe(200);
    expect(failed.json()).toMatchObject({
      ok: false,
      errorKind: 'internal',
      params: { stage: 'http' },
    });
    expect(await readBytes(projectFile)).toEqual(Buffer.from(broken, 'utf8'));
    expect(await readBytes(pagePath(root, P2))).toEqual(pageBefore);

    await writeFile(projectFile, projectBefore);
    const retry = await api(server, 'POST', '/api/save', {
      body: { kind: 'project', id: 'project', patch: { settings: { params: { enabled: false } } } },
    });
    expect(retry.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    expect(await readBytes(projectFile)).toEqual(projectBefore);
    expect(await readBytes(pagePath(root, P2))).toEqual(pageBefore);
  });
});
