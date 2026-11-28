/**
 * W16 S7 P3 · 页面保存版本防护（矩阵 G02 收口）。
 *
 * 只覆盖 `POST /api/save` 的页面补丁这一条链：v1 项目内已存在的 v2 页必须被拒写，
 * 拒绝零副作用；真实 v2 保存与 block 草稿校验保持不变。G01 的其他 v1 可写入口、
 * G09 的混合版本读取与 Q08 的修复策略都不在本文件范围。
 */

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { buildBlock, setupFamily } from '../../templates/block-helpers.js';
import { api, readBytes, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const V2_PAGE_FILE = '01JD8Q2W3X4Y5Z6A7B8C9DV401';
const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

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

function v2Project(
  styleFamily: { id: string; version: string; digest: string },
  pageId: string,
): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name: 'page-version-guard',
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily,
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    navigation: [],
    settings: { params: { enabled: true } },
    addresses: { 'zh-CN': { [pageId]: 'index' } },
  };
}

describe('v1 项目中的 v2 页：保存被拒且零副作用（独立实例）', () => {
  let server: StudioServer;
  let root: string;
  let file: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('page-version-guard-v1');
    server = started.server;
    root = started.root;
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    file = join(root, 'content', 'pages', `${V2_PAGE_FILE}.md`);
    await writeFile(file, writeFrontMatter(v2Page(V2_PAGE_FILE, '板块页面'), 'v2 正文保留'));
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('标题 / 正文 / layout 三种补丁都返回 precondition.invalid-state，页面与 project.json 字节不变', async () => {
    const beforePage = await readBytes(file);
    const beforeProject = await readBytes(join(root, 'project.json'));
    for (const patch of [
      { title: '板块页面（已改）' },
      { body: '不该写进去的正文' },
      { layout: layout() },
    ]) {
      const response = await api(server, 'POST', '/api/save', {
        body: { kind: 'page', id: V2_PAGE_FILE, patch },
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: {
          reason: 'invalid-state',
          path: `content/pages/${V2_PAGE_FILE}.md`,
        },
      });
      expect(await readBytes(file)).toEqual(beforePage);
      expect(await readBytes(join(root, 'project.json'))).toEqual(beforeProject);
    }
  });

  it('拒绝不增长 revision：同一实例显式升 v2 后合法保存，revision 从 1 开始', async () => {
    const rejected = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: V2_PAGE_FILE, patch: { title: '再试一次' } },
    });
    expect(rejected.json()).toMatchObject({ ok: false, errorKind: 'precondition' });

    // W16 S7 P3 起 v1 项目下 kind=page 也进只读门（page-save-readonly-guard 切片）；
    // 「合法保存探针」改为同一实例显式升 v2 后保存（升级先例同下方 upgrade describe）
    // ——继续证明页面拒写不增长 revision，拒绝与字节断言不变。
    const directory = join(root, 'content', 'pages');
    await rm(directory, { recursive: true, force: true });
    await mkdir(directory, { recursive: true });
    await writeFile(file, writeFrontMatter(v2Page(V2_PAGE_FILE, '探针页面'), 'v2 正文保留'));
    await writeProjectV2(root, v2Project(LEGACY_FAMILY, V2_PAGE_FILE));

    const legal = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: V2_PAGE_FILE, patch: { title: '展列（版本门后）' } },
    });
    expect(legal.json()).toMatchObject({ ok: true, value: { revision: 1 } });
  });
});

describe('外部升级项目版本后重试', () => {
  let server: StudioServer;
  let root: string;
  let file: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('page-version-guard-upgrade');
    server = started.server;
    root = started.root;
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    file = join(root, 'content', 'pages', `${V2_PAGE_FILE}.md`);
    await writeFile(file, writeFrontMatter(v2Page(V2_PAGE_FILE, '升级前'), 'v2 正文保留'));
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('同一补丁先拒后过：项目换成 v2 后保存成功（锁内重新读盘，不用打开时缓存）', async () => {
    const patch = { title: '同一补丁升级后重试' };
    const beforeUpgrade = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: V2_PAGE_FILE, patch },
    });
    expect(beforeUpgrade.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state' },
    });

    // 外部把项目升级成 v2：清掉 v1 页，只留一个 v2 页（loadBlockSource 不接受混合版本）。
    const directory = join(root, 'content', 'pages');
    await rm(directory, { recursive: true, force: true });
    await mkdir(directory, { recursive: true });
    await writeFile(file, writeFrontMatter(v2Page(V2_PAGE_FILE, '升级后'), 'v2 正文保留'));
    await writeProjectV2(root, v2Project(LEGACY_FAMILY, V2_PAGE_FILE));

    const retry = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: V2_PAGE_FILE, patch },
    });
    expect(retry.json()).toMatchObject({ ok: true, value: { revision: 1 } });
    const saved = await readFile(file, 'utf8');
    expect(saved).toContain(`title: ${patch.title}`);
    expect(saved).not.toContain('modules:');
  });
});

describe('项目文档读失败：既有失败信封且不写盘', () => {
  let server: StudioServer;
  let root: string;
  let file: string;
  let projectFile: string;

  beforeAll(async () => {
    const started = await startServerOnTypical('page-version-guard-readfail');
    server = started.server;
    root = started.root;
    projectFile = join(root, 'project.json');
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });
    file = join(root, 'content', 'pages', `${V2_PAGE_FILE}.md`);
    await writeFile(file, writeFrontMatter(v2Page(V2_PAGE_FILE, '坏项目时不写'), 'v2 正文保留'));
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('坏 project.json → 现有 internal 信封、页面字节不变；恢复后重试回到版本门', async () => {
    const beforePage = await readBytes(file);
    const beforeProject = await readBytes(projectFile);
    await writeFile(projectFile, '{ 这不是 JSON');

    const failed = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: V2_PAGE_FILE, patch: { title: '坏项目时不该写' } },
    });
    expect(failed.status).toBe(200);
    expect(failed.json()).toMatchObject({
      ok: false,
      errorKind: 'internal',
      params: { stage: 'http' },
    });
    expect(await readBytes(file)).toEqual(beforePage);

    await writeFile(projectFile, beforeProject);
    const retry = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: V2_PAGE_FILE, patch: { title: '恢复后仍应拒写' } },
    });
    expect(retry.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state' },
    });
    expect(await readBytes(file)).toEqual(beforePage);
    expect(await readBytes(projectFile)).toEqual(beforeProject);
  });
});

describe('真实 v2 项目：合法保存与 block 校验保持', () => {
  const ID = '01JD8Q2W3X4Y5Z6A7B8C9DV402';
  const INSTANCE = '01JD8Q2W3X4Y5Z6A7B8C9DV403';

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
    const started = await startServerOnTypical('page-version-guard-v2', {
      productionStyleFamilyRoots: [family.root],
    });
    server = started.server;
    root = started.root;

    await writeProjectV2(
      root,
      v2Project(
        {
          id: family.family.id,
          version: family.family.version,
          digest: family.family.digest,
        },
        ID,
      ),
    );
    const directory = join(root, 'content', 'pages');
    await rm(directory, { recursive: true, force: true });
    await mkdir(directory, { recursive: true });
    file = join(directory, `${ID}.md`);
    await writeFile(file, writeFrontMatter(v2Page(ID, 'v2 页面', 'home'), 'v2 正文'));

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

  it('v2 项目的合法页面保存仍成功', async () => {
    const response = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: ID, patch: { title: 'v2 页面（已改）' } },
    });
    expect(response.json()).toMatchObject({ ok: true, value: { revision: 1 } });
    const saved = await readFile(file, 'utf8');
    expect(saved).toContain('title: v2 页面（已改）');
    expect(saved).not.toContain('modules:');
  });

  it('非法 block 参数仍被拦截且字节不变', async () => {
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
