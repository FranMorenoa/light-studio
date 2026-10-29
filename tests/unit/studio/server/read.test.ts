/**
 * 读路径（studio-http.md §3 的 health / open / state / preview 只读路由）。
 *
 * 关键契约：open 之后 state 每次**重新读盘**；读路径一个字节都不写——
 * `project.json` 的原始字节在 open/state 前后必须逐字节相同。
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  api,
  readBytes,
  startServerOnTypical,
  stopServer,
  TYPICAL_FIXTURE,
  type StudioServer,
} from './helpers.js';

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('read-routes');
  server = started.server;
  root = started.root;
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

describe('GET /api/state（未打开项目）', () => {
  it('没 open 过 → 200 { precondition: not-a-project }', async () => {
    const response = await api(server, 'GET', '/api/state');
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-a-project' },
    });
  });
});

describe('POST /api/open', () => {
  it('非项目目录 → 200 { precondition: not-a-project，带 path }', async () => {
    const bad = await api(server, 'POST', '/api/open', {
      body: { root: join(root, 'content') },
    });
    expect(bad.status).toBe(200);
    expect(bad.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-a-project' },
    });
  });

  it('打开 typical → ok:true，root/project/counts 齐全', async () => {
    const before = await readBytes(join(root, 'project.json'));
    const response = await api(server, 'POST', '/api/open', { body: { root } });
    expect(response.status).toBe(200);

    const envelope = response.json() as {
      ok: boolean;
      value: {
        root: string;
        project: { site: { name: string; locales: string[] } };
        counts: Record<string, number>;
      };
    };
    expect(envelope.ok).toBe(true);
    expect(envelope.value.root.toLowerCase()).toBe(root.toLowerCase());
    expect(envelope.value.project.site.name).toBe('典型样本');
    expect(envelope.value.project.site.locales).toEqual(['zh-CN', 'en']);

    // counts 与夹具内容一致：从夹具文件里现场数，不硬编码
    const assets = JSON.parse(
      await readFile(join(root, 'content', 'assets.json'), 'utf8'),
    ) as unknown[];
    const collections = JSON.parse(
      await readFile(join(root, 'content', 'collections.json'), 'utf8'),
    ) as unknown[];
    expect(envelope.value.counts.assets).toBe(assets.length);
    expect(envelope.value.counts.collections).toBe(collections.length);
    expect(envelope.value.counts.works).toBe(5);
    expect(envelope.value.counts.pages).toBe(4);

    // open 是读路径：project.json 一个字节都没动
    expect(await readBytes(join(root, 'project.json'))).toEqual(before);
  });
});

describe('GET /api/state（已打开）', () => {
  it('返回 root/project/lock/counts；无锁时 lock 为 null', async () => {
    const before = await readBytes(join(root, 'project.json'));
    const response = await api(server, 'GET', '/api/state');
    expect(response.status).toBe(200);

    const envelope = response.json() as {
      ok: boolean;
      value: {
        root: string;
        project: { site: { name: string } };
        lock: unknown;
        counts: Record<string, number>;
        works: {
          id: string;
          kind: string;
          title: string;
          badge: string;
          coverAssetId: string | null;
        }[];
        pages: {
          id: string;
          kind: string;
          title: string;
          inNavigation: boolean;
          parentId: string | null;
        }[];
      };
    };
    expect(envelope.ok).toBe(true);
    expect(envelope.value.root.toLowerCase()).toBe(root.toLowerCase());
    expect(envelope.value.project.site.name).toBe('典型样本');
    expect(envelope.value.lock).toBeNull();
    expect(envelope.value.counts.works).toBe(5);
    // 列表是只读投影（studio-http.md §3）：条数与 counts 对齐，badge 恒为 idle。
    expect(envelope.value.works).toHaveLength(5);
    expect(envelope.value.works.map((work) => work.badge)).toEqual(Array(5).fill('idle'));
    expect(envelope.value.pages).toHaveLength(4);
    expect(envelope.value.pages.some((page) => page.kind === 'home')).toBe(true);

    // 投影收紧（ADR-0057 / D-196）：5 作品全带 coverAssetId——单图 = 其 assetId、
    // 组照 W001 = 显式封面 DA001（夹具 frontmatter 现读，不另存一份期望值）。
    const worksById = new Map(envelope.value.works.map((work) => [work.id, work]));
    expect(worksById.get('01JD8Q2W3X4Y5Z6A7B8C9DW001')?.coverAssetId).toBe(
      '01JD8Q2W3X4Y5Z6A7B8C9DA001',
    );
    const singleText = await readFile(
      join(root, 'content', 'works', '01JD8Q2W3X4Y5Z6A7B8C9DW002.md'),
      'utf8',
    );
    const singleAssetId = /assetId: (\S+)/u.exec(singleText)?.[1];
    expect(singleAssetId).toBeDefined();
    expect(worksById.get('01JD8Q2W3X4Y5Z6A7B8C9DW002')?.coverAssetId).toBe(singleAssetId);

    // parentId 原样投影（ADR-0057 / D-196）：typical 四页全是根页。
    expect(envelope.value.pages.every((page) => page.parentId === null)).toBe(true);
    // inNavigation 派生（ADR-0057 / D-196）：导航表里有 P001–P003、没有 P004；
    // typical 的 frontmatter 恰与导航一致，派生语义由下面「改导航」用例单独钉。

    expect(await readBytes(join(root, 'project.json'))).toEqual(before);
  });
});

describe('GET /api/state 的 inNavigation 派生（ADR-0057 / D-196）', () => {
  it('导航表改了投影跟变（去 P002 / 加 P004）；typical 原目录字节不动', async () => {
    const fixtureBefore = await readBytes(join(TYPICAL_FIXTURE, 'project.json'));
    const started = await startServerOnTypical('read-state-nav-derived');
    try {
      const P002 = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
      const P004 = '01JD8Q2W3X4Y5Z6A7B8C9DP004';
      // 在临时副本里改导航：去掉 P002 的条目、追加 P004（其余不动）。
      const projectPath = join(started.root, 'project.json');
      const project = JSON.parse(await readFile(projectPath, 'utf8')) as {
        navigation: { pageId: string; label: Record<string, string>; order: number }[];
      };
      project.navigation = [
        ...project.navigation.filter((entry) => entry.pageId !== P002),
        { pageId: P004, label: { 'zh-CN': '详情预设', en: 'Detail' }, order: 9 },
      ];
      await writeFile(projectPath, JSON.stringify(project, null, 2), 'utf8');

      const opened = await api(started.server, 'POST', '/api/open', {
        body: { root: started.root },
      });
      expect(opened.status).toBe(200);
      const response = await api(started.server, 'GET', '/api/state');
      expect(response.status).toBe(200);
      const envelope = response.json() as {
        ok: boolean;
        value: { pages: { id: string; inNavigation: boolean }[] };
      };
      expect(envelope.ok).toBe(true);
      const byId = new Map(envelope.value.pages.map((page) => [page.id, page.inNavigation]));
      // P002 的 frontmatter 仍写着 inNavigation: true——派生只认 Project.navigation。
      expect(byId.get(P002)).toBe(false);
      expect(byId.get(P004)).toBe(true);
      expect(byId.get('01JD8Q2W3X4Y5Z6A7B8C9DP001')).toBe(true);
    } finally {
      await stopServer(started.server, started.root);
    }
    // typical 夹具原目录零改动（改的只是临时副本）。
    expect(await readBytes(join(TYPICAL_FIXTURE, 'project.json'))).toEqual(fixtureBefore);
  });
});

describe('GET /api/preview/:locale/*（只读静态）', () => {
  it('产物还不存在 → 404', async () => {
    const response = await api(server, 'GET', '/api/preview/zh-CN/index.html');
    expect(response.status).toBe(404);
  });

  it('未打开项目就请求预览 → 404（不猜根）', async () => {
    const fresh = await startServerOnTypical('read-preview-unopened');
    try {
      const response = await api(fresh.server, 'GET', '/api/preview/zh-CN/index.html');
      expect(response.status).toBe(404);
    } finally {
      await stopServer(fresh.server, fresh.root);
    }
  });
});
