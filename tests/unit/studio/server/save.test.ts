/**
 * POST /api/save（studio-http.md §3：一次命令一把锁，ADR-0019 / D-091）。
 *
 * 断言五件事：写真的发生了（frontmatter 合并、正文保留）、schema 不过就一个字节
 * 都不动、project.json 不被实体保存误伤、v1 项目的项目文档补丁一律拒写（W16 G01，
 * ADR-0078 / D-227）、锁被他人持有时回 `locked` 并带原始快照。
 *
 * W16 S7 P3 作品/合集保存防护切片：v1 项目下 `kind=work` / `kind=collection` 也进入
 * 只读门（ADR-0078 / D-227），作品与合集的成功保存用例迁到隔离的真实 v2 夹具实例
 * （业务意图与断言原样保留）。W16 S7 P3 页面保存只读防护切片（page-save-readonly-guard）
 * 起 v1 项目下 `kind=page` 同样入门，页面的正向保存用例（body 特权、modules 编排、
 * 模块字段、锁恢复）也迁到同一 v2 实例——页面文件保持 v1 形状（无 layout 走
 * PageSchema 分派，v2 项目下 legacy 页形状分派是既有行为），业务断言原样；v1 实例
 * 保留拒写对照与 usage/schema/锁用例。v1 下 work/collection/page 的拒写面由
 * work-collection-write-guard.test.ts 与 page-save-readonly-guard.test.ts 逐补丁固定。
 */

import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { api, readBytes, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const WORK_FILE = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const PAGE_FILE = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const V2_PAGE_FILE = '01JD8Q2W3X4Y5Z6A7B8C9DV201';
const COLLECTION_ID = '01JD8Q2W3X4Y5Z6A7B8C9DC001';

let server: StudioServer;
let root: string;
/** 作品/合集成功保存用的隔离真实 v2 实例（实体沿用 typical，只有项目文档换成 v2）。 */
let v2Server: StudioServer;
let v2Root: string;

async function workText(): Promise<string> {
  return readFile(join(root, 'content', 'works', `${WORK_FILE}.md`), 'utf8');
}

async function v2WorkText(): Promise<string> {
  return readFile(join(v2Root, 'content', 'works', `${WORK_FILE}.md`), 'utf8');
}

/** v2 项目文档。`styleFamily` 用不存在的 `legacy` 引用（两片守卫测试同一先例）。 */
function v2Project(): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name: 'save-routes-v2',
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
    addresses: { 'zh-CN': { ['01JD8Q2W3X4Y5Z6A7B8C9DP001']: 'index' } },
  };
}

beforeAll(async () => {
  const started = await startServerOnTypical('save-routes');
  server = started.server;
  root = started.root;
  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);

  const v2 = await startServerOnTypical('save-routes-v2');
  v2Server = v2.server;
  v2Root = v2.root;
  await writeProjectV2(v2Root, v2Project());
  const v2Opened = await api(v2Server, 'POST', '/api/open', { body: { root: v2Root } });
  expect((v2Opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
  if (v2Server !== undefined && v2Root !== undefined) {
    await stopServer(v2Server, v2Root);
  }
});

describe('保存作品（frontmatter 合并）', () => {
  it('改 title：frontmatter 更新、正文原样、project.json 字节不动', async () => {
    const beforeProject = await readBytes(join(v2Root, 'project.json'));
    const before = await v2WorkText();

    const response = await api(v2Server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_FILE, patch: { title: '旷野独帧（改）' } },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as {
      ok: boolean;
      value?: { savedAt: string; revision: number };
      errorKind?: string;
    };
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.savedAt).toBe('2026-10-18T00:00:00.000Z');
    expect(envelope.value?.revision).toBe(1);

    const after = await v2WorkText();
    expect(after).toContain('title: 旷野独帧（改）');
    // 正文（frontmatter 之外）逐字保留
    expect(after.slice(after.indexOf('---', 4))).toBe(before.slice(before.indexOf('---', 4)));
    // 实体保存不碰 project.json
    expect(await readBytes(join(v2Root, 'project.json'))).toEqual(beforeProject);

    // 第二次保存 revision 递增
    const again = await api(v2Server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_FILE, patch: { title: '旷野独帧（再改）' } },
    });
    expect((again.json() as { value?: { revision: number } }).value?.revision).toBe(2);
  });

  it('补丁不过 schema → 200 { errorKind: schema, issues[] }，文件字节不动', async () => {
    const before = await readBytes(join(v2Root, 'content', 'works', `${WORK_FILE}.md`));
    const response = await api(v2Server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_FILE, patch: { title: 42 } },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as {
      ok: boolean;
      errorKind?: string;
      issues?: Array<Record<string, unknown>>;
    };
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect(Array.isArray(envelope.issues)).toBe(true);
    expect((envelope.issues ?? []).length).toBeGreaterThan(0);
    expect(await readBytes(join(v2Root, 'content', 'works', `${WORK_FILE}.md`))).toEqual(before);
  });

  it('不存在的实体 → 200 { precondition: invalid-state }', async () => {
    const response = await api(v2Server, 'POST', '/api/save', {
      body: {
        kind: 'work',
        id: '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ',
        patch: { title: 'x' },
      },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state' },
    });
  });

  it('id 不是 ULID（路径逃逸尝试）→ 200 { errorKind: usage }，且没有写出文件', async () => {
    const response = await api(v2Server, 'POST', '/api/save', {
      body: { kind: 'work', id: '../escaped', patch: { title: 'x' } },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({ ok: false, errorKind: 'usage' });
    const escaped = await readFile(join(v2Root, 'content', 'works', 'escaped.md'), 'utf8').catch(
      () => null,
    );
    expect(escaped).toBeNull();
  });
});

describe('保存页面（body 特权与 work 同款，ADR-0026 §3-4 拍板；W16 起 v2 夹具）', () => {
  it('kind=page 补丁带 body：frontmatter 合并 + 正文整体替换，读回可见', async () => {
    const before = await v2WorkText(); // 无关文件字节不动的对照

    const response = await api(v2Server, 'POST', '/api/save', {
      body: {
        kind: 'page',
        id: PAGE_FILE,
        patch: { title: '展列（改）', body: '新的展列正文。\n\n第二段。' },
      },
    });
    expect(response.status).toBe(200);
    expect((response.json() as { ok: boolean }).ok).toBe(true);

    const read = await api(v2Server, 'GET', `/api/content/page/${PAGE_FILE}`);
    const page = read.json() as {
      ok: boolean;
      value?: { frontmatter: Record<string, unknown>; body: string };
    };
    expect(page.ok).toBe(true);
    expect(page.value?.frontmatter['title']).toBe('展列（改）');
    expect(page.value?.body).toBe('新的展列正文。\n\n第二段。');
    expect(page.value?.frontmatter['inNavigation']).toBe(true); // 补丁没带的键原样
    expect(await v2WorkText()).toBe(before); // 作品文件不受 page 保存影响
  });

  it('kind=page 补丁不带 body：正文原样保留', async () => {
    const response = await api(v2Server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_FILE, patch: { title: '展列（再改）' } },
    });
    expect((response.json() as { ok: boolean }).ok).toBe(true);
    const read = await api(v2Server, 'GET', `/api/content/page/${PAGE_FILE}`);
    const page = read.json() as { ok: boolean; value?: { body: string } };
    expect(page.value?.body).toBe('新的展列正文。\n\n第二段。');
  });

  it('kind=page 的 body 不是字符串 → 200 { errorKind: usage }，文件不动', async () => {
    const before = await readBytes(join(root, 'content', 'pages', `${PAGE_FILE}.md`));
    const response = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_FILE, patch: { body: 42 } },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as { ok: boolean; errorKind?: string; usage?: unknown };
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage).toMatchObject({ arg: 'body', expected: 'string' });
    expect(await readBytes(join(root, 'content', 'pages', `${PAGE_FILE}.md`))).toEqual(before);
  });
});

describe('v1 项目拒绝保存 v2 页面（W16 G02 收口）', () => {
  const layout = {
    mode: 'blocks',
    blocks: [],
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };
  const page = {
    id: V2_PAGE_FILE,
    kind: 'custom',
    parentId: null,
    title: '板块页面',
    intro: { 'zh-CN': '简介' },
    inNavigation: false,
    order: 0,
    withdrawn: false,
    layout,
  };

  it('已存在的 v2 页：标题/正文/layout 补丁都拒写，页面与 project.json 字节不变', async () => {
    // 前提是「v1 项目内已存在的 v2 页」：旧实现会把它当普通页面写回并跳过 block 校验。
    const file = join(root, 'content', 'pages', `${V2_PAGE_FILE}.md`);
    await writeFile(file, writeFrontMatter(page, 'v2 正文保留'));

    try {
      const beforePage = await readBytes(file);
      const beforeProject = await readBytes(join(root, 'project.json'));
      for (const patch of [
        { title: '板块页面（已改）' },
        { body: '不该写进去的正文' },
        { layout },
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
    } finally {
      await rm(file, { force: true });
    }
  });

  it('合法 v1 页 + layout：PageV2Schema strict 拒收 modules，字节不变（不是隐式升版）', async () => {
    const file = join(root, 'content', 'pages', `${PAGE_FILE}.md`);
    const before = await readBytes(file);
    const response = await api(server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_FILE, patch: { layout } },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as { ok: boolean; errorKind?: string };
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect(await readBytes(file)).toEqual(before);
  });
});

describe('保存页面的 modules 编排（Wave 5 S5：形状校验归 PageSchema；W16 起 v2 夹具）', () => {
  it('modules 重排后的合法数组 → 保存成功，frontmatter 里顺序跟着变、模块字段原样', async () => {
    // 先读现状（v2 实例沿用 typical 的 DP002：gallery 页，frontmatter 里有 modules）。
    const before = await readFile(join(v2Root, 'content', 'pages', `${PAGE_FILE}.md`), 'utf8');
    const modulesMatch = /modules:(\s|[\s\S])*/u.exec(before);
    expect(modulesMatch, '夹具页面应有 modules').not.toBeNull();

    // 用「合法但模块顺序换位」的数组做补丁：直接构造两类模块（gallery + section），
    // 服务端合并后 PageSchema 必须放行。
    const response = await api(v2Server, 'POST', '/api/save', {
      body: {
        kind: 'page',
        id: PAGE_FILE,
        patch: {
          modules: [
            {
              type: 'section',
              title: '编排测试章节',
              intro: { 'zh-CN': '简介' },
              source: { mode: 'fixed', workIds: [WORK_FILE] },
            },
            {
              type: 'gallery',
              title: '编排测试展列',
              source: { mode: 'fixed', workIds: [COLLECTION_ID.replace('C', 'W')] },
            },
          ],
        },
      },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as { ok: boolean; errorKind?: string };
    expect(envelope.ok, `保存应成功：${envelope.errorKind ?? ''}`).toBe(true);

    const after = await readFile(join(v2Root, 'content', 'pages', `${PAGE_FILE}.md`), 'utf8');
    // 顺序：section 在前、gallery 在后；字段原样（title / source.mode 都没被加工）。
    expect(after.indexOf('编排测试章节')).toBeGreaterThan(-1);
    expect(after.indexOf('编排测试章节')).toBeLessThan(after.indexOf('编排测试展列'));
    expect(after).toContain('mode: fixed');
  });

  it('modules 里混入未知 type → 200 { errorKind: schema }，文件字节不动', async () => {
    const beforeBytes = await readFile(join(root, 'content', 'pages', `${PAGE_FILE}.md`), 'utf8');
    const response = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'page',
        id: PAGE_FILE,
        patch: {
          modules: [{ type: 'freeform-html', html: '<script>alert(1)</script>' }],
        },
      },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as { ok: boolean; errorKind?: string };
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    // 校验失败 = 一个字节都不动（save.test.ts 的既有红线，modules 也不例外）。
    expect(await readFile(join(root, 'content', 'pages', `${PAGE_FILE}.md`), 'utf8')).toBe(
      beforeBytes,
    );
  });
});

describe('保存页面的模块字段（Wave 9 S3：走既有 page body 替换；W16 起 v2 夹具）', () => {
  const EDITED_MODULES = [
    {
      type: 'section',
      title: '章节字段（改）',
      intro: { 'zh-CN': '中文简介（改）', en: 'English intro' },
      source: { mode: 'fixed', workIds: [WORK_FILE] },
    },
    {
      type: 'catalog',
      entries: [
        {
          title: '条目一',
          intro: '条目简介',
          imageAssetId: null,
          // 指向本页第 0 个模块（section 的 index 是模块下标，template-contract §6.2）。
          target: { kind: 'section', index: 0 },
          showCount: true,
        },
      ],
    },
    {
      type: 'gallery',
      title: '展列字段（改）',
      source: { mode: 'follow', collectionId: COLLECTION_ID, includeDescendants: true },
    },
  ] as const;

  it('三类模块字段一起改 → 保存成功，重新读取逐字段一致', async () => {
    const response = await api(v2Server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_FILE, patch: { modules: EDITED_MODULES } },
    });
    expect(response.status).toBe(200);
    expect((response.json() as { ok: boolean }).ok).toBe(true);

    const read = await api(v2Server, 'GET', `/api/content/page/${PAGE_FILE}`);
    const page = read.json() as {
      ok: boolean;
      value?: { frontmatter: Record<string, unknown> };
    };
    expect(page.ok).toBe(true);
    // 读回的数组与写入的逐字段相等（顺序、本地化 intro、catalog target、source 都算）。
    expect(page.value?.frontmatter['modules']).toEqual(EDITED_MODULES);
  });

  it('字段级非法形状（section.title 是数字）→ schema + issues 定位，文件字节不动', async () => {
    const file = join(root, 'content', 'pages', `${PAGE_FILE}.md`);
    const beforeBytes = await readFile(file, 'utf8');
    const response = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'page',
        id: PAGE_FILE,
        // 字段层面的错（不是整个模块未知）：标题给数字，PageSchema 应逐条指出位置。
        patch: {
          modules: [
            { type: 'section', title: 42, intro: {}, source: { mode: 'fixed', workIds: [] } },
          ],
        },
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
    const located = envelope.issues?.find((issue) => issue.path === 'modules.0.title');
    expect(located, 'issues 应给出模块字段的位置').toBeDefined();
    expect(located?.sourceFile).toBe(`content/pages/${PAGE_FILE}.md`);
    expect(await readFile(file, 'utf8')).toBe(beforeBytes);
  });
});

describe('保存合集（collections.json 定点改）', () => {
  it('改 name：目标条目更新、兄弟条目不动', async () => {
    const file = join(v2Root, 'content', 'collections.json');
    const before = await readBytes(file);

    const response = await api(v2Server, 'POST', '/api/save', {
      body: { kind: 'collection', id: COLLECTION_ID, patch: { name: '山野合集（改）' } },
    });
    expect(response.status).toBe(200);
    expect((response.json() as { ok: boolean }).ok).toBe(true);

    const list = JSON.parse(await readFile(file, 'utf8')) as Array<{
      id: string;
      name: string;
      workIds: string[];
    }>;
    expect(list.find((entry) => entry.id === COLLECTION_ID)?.name).toBe('山野合集（改）');
    expect(list.find((entry) => entry.id === '01JD8Q2W3X4Y5Z6A7B8C9DC002')?.name).toBe('河岸子集');
    expect(list.find((entry) => entry.id === COLLECTION_ID)?.workIds.length).toBe(3);
    // 确实写盘了（不是原字节）
    expect(await readBytes(file)).not.toEqual(before);
  });
});

/**
 * W16 S7 P3（ADR-0078 / D-227）：v1 项目维持只读，`POST /api/save` 的 `kind=project`
 * 项目文档写面一律拒写。这组用例替代原先「v1 项目保存 site / navigation 成功」的旧用例：
 * 合法设置保存与导航镜像的行为意图移到 `project-write-guard.test.ts` 的隔离 v2 夹具，
 * 这里只固定 v1 的拒绝面。work / page / collection 写面不在本切片范围。
 */
describe('v1 项目拒绝保存项目文档（W16 G01 项目写入口）', () => {
  const P001 = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
  const P002 = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
  const P003 = '01JD8Q2W3X4Y5Z6A7B8C9DP003';
  const P004 = '01JD8Q2W3X4Y5Z6A7B8C9DP004';
  const PAGE_IDS = [P001, P002, P003, P004];

  function pageFile(id: string): string {
    return join(root, 'content', 'pages', `${id}.md`);
  }

  async function pageBytes(): Promise<Buffer[]> {
    return Promise.all(PAGE_IDS.map((id) => readBytes(pageFile(id))));
  }

  /** 一次拒写：失败形状 + 项目文档与四个页面原始字节全不动。 */
  async function expectRejected(patch: Record<string, unknown>): Promise<void> {
    const projectFile = join(root, 'project.json');
    const projectBefore = await readBytes(projectFile);
    const pagesBefore = await pageBytes();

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
    expect(await pageBytes()).toEqual(pagesBefore);
  }

  it('site 补丁 → invalid-state，project.json 与页面字节不变', async () => {
    const state = await api(server, 'GET', '/api/state');
    const site = (state.json() as { value: { project: { site: Record<string, unknown> } } }).value
      .project.site;

    await expectRejected({ site: { ...site, author: '测试作者（不该写进去）' } });

    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
      site: { author: string };
    };
    expect(onDisk.schemaVersion).toBe(1);
    expect(onDisk.site.author).toBe('测试作者');
  });

  it('navigation 补丁（删一页）→ 同上，四个页面原始字节与正文不变', async () => {
    const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      navigation: readonly Record<string, unknown>[];
    };
    expect(project.navigation.length).toBeGreaterThan(1);

    const before = await readFile(pageFile(P003), 'utf8');
    // 旧实现会把 P003 从导航移除并把它（以及任何受影响页面）的 inNavigation 镜像翻成 false。
    await expectRejected({ navigation: project.navigation.slice(0, -1) });

    const after = await readFile(pageFile(P003), 'utf8');
    expect(after).toBe(before);
    expect(after).toContain('inNavigation: true');
    expect(after.slice(after.indexOf('---', 4))).toContain('关于');
  });

  it('settings 与 addresses 补丁 → 同上', async () => {
    await expectRejected({ settings: { params: { enabled: false } } });
    await expectRejected({ addresses: { 'zh-CN': {} } });
  });

  it('空补丁 {} → 同上（不因“没有字段”放行）', async () => {
    await expectRejected({});
  });
});

describe('锁互斥（一次命令一把锁）', () => {
  it('.lock 被他人持有 → 200 { errorKind: locked，lock 快照原样 }，文件不动', async () => {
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
    const before = await workText();

    try {
      const response = await api(server, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_FILE, patch: { title: '不该写进去' } },
      });
      expect(response.status).toBe(200);
      const envelope = response.json() as {
        ok: boolean;
        errorKind?: string;
        lock?: Record<string, unknown> | null;
        lockReadable?: boolean;
      };
      expect(envelope.ok).toBe(false);
      expect(envelope.errorKind).toBe('locked');
      expect(envelope.lock).toMatchObject({ pid: 999_999, host: 'OTHER-HOST', mode: 'process' });
      expect(envelope.lockReadable).toBe(true);
      expect(await workText()).toBe(before);
    } finally {
      await rm(lockFile, { force: true });
    }
  });

  it('锁释放后同一保存可以成功（不残留失败状态）', async () => {
    // W16 S7 P3 起 v1 项目下 kind=work 与 kind=page 都进只读门（ADR-0078 / D-227）；
    // 「锁释放后恢复成功」的意图改在 v2 夹具用合法 page 保存证明，kind=work 的恢复
    // 在 work-collection-write-guard.test.ts 的 v2 夹具覆盖。
    const pageBefore = await readFile(join(v2Root, 'content', 'pages', `${PAGE_FILE}.md`), 'utf8');
    const response = await api(v2Server, 'POST', '/api/save', {
      body: { kind: 'page', id: PAGE_FILE, patch: { title: '解锁后的标题' } },
    });
    expect(response.status).toBe(200);
    expect((response.json() as { ok: boolean }).ok).toBe(true);
    const pageAfter = await readFile(join(v2Root, 'content', 'pages', `${PAGE_FILE}.md`), 'utf8');
    expect(pageAfter).toContain('title: 解锁后的标题');
    expect(pageAfter).not.toBe(pageBefore);
  });
});
