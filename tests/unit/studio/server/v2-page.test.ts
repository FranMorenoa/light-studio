import { mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { api, readBytes, startServerOnTypical, stopServer } from './helpers.js';

const PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV301';

describe('Studio v2 project page loading', () => {
  it('opens v2 project documents and projects v2 pages into state without legacy modules', async () => {
    const { server, root } = await startServerOnTypical('v2-project-open');
    try {
      const project = {
        schemaVersion: 2 as const,
        site: {
          name: 'v2 site',
          author: 'Studio test',
          sourceLocale: 'zh-CN',
          locales: ['zh-CN'],
          styleFamily: { id: 'black-gold', version: '0.1.0', digest: 'a'.repeat(64) },
          favicon: null,
          footer: { 'zh-CN': '' },
          basePath: '',
        },
        settings: { params: { enabled: true } },
        navigation: [{ pageId: PAGE_ID, label: { 'zh-CN': '导航页' }, order: 0 }],
        addresses: {},
      };
      await writeProjectV2(root, project);
      const pagesDir = join(root, 'content', 'pages');
      await rm(pagesDir, { recursive: true, force: true });
      await mkdir(pagesDir, { recursive: true });
      const page = {
        id: PAGE_ID,
        kind: 'custom',
        parentId: null,
        title: 'v2 编辑页',
        intro: { 'zh-CN': '说明' },
        inNavigation: false,
        order: 0,
        withdrawn: false,
        layout: {
          mode: 'blocks',
          blocks: [],
          chrome: { navigation: 'neutral', footer: 'neutral' },
        },
      };
      await writeFile(join(pagesDir, `${PAGE_ID}.md`), writeFrontMatter(page, '保留正文'));

      const opened = await api(server, 'POST', '/api/open', { body: { root } });
      expect(opened.json()).toMatchObject({
        ok: true,
        value: { counts: { pages: 1 }, project: { schemaVersion: 2 } },
      });
      const state = await api(server, 'GET', '/api/state');
      expect(state.json()).toMatchObject({
        ok: true,
        value: {
          project: { schemaVersion: 2 },
          pages: [{ id: PAGE_ID, title: 'v2 编辑页', kind: 'custom', inNavigation: true }],
        },
      });
      const copied = await api(server, 'POST', '/api/content/page/' + PAGE_ID + '/duplicate', {
        body: {},
      });
      expect(copied.json()).toMatchObject({ ok: true });
      const copyId = (copied.json() as { value: { id: string } }).value.id;
      const created = await api(server, 'POST', '/api/content/page', {
        body: { kind: 'custom', title: '新建页', address: 'new' },
      });
      expect(created.json()).toMatchObject({ ok: true });
      const createdId = (created.json() as { value: { id: string } }).value.id;
      const createdContent = await api(server, 'GET', '/api/content/page/' + createdId);
      expect(createdContent.json()).toMatchObject({
        ok: true,
        value: { frontmatter: { layout: { mode: 'blocks' } } },
      });
      expect(
        (createdContent.json() as { value: { frontmatter: unknown } }).value.frontmatter,
      ).not.toHaveProperty('modules');
      expect(
        (
          await api(server, 'POST', '/api/content/page/' + copyId + '/structure', {
            body: { order: 0 },
          })
        ).json(),
      ).toMatchObject({ ok: true });
      expect(
        (
          await api(server, 'POST', '/api/content/page/' + copyId + '/address', {
            body: { locale: 'zh-CN', address: 'copied' },
          })
        ).json(),
      ).toMatchObject({ ok: true });
      expect(
        (
          await api(server, 'POST', '/api/content/page/' + copyId + '/delete', {
            body: { confirm: true },
          })
        ).json(),
      ).toMatchObject({ ok: true });
      expect(
        (
          JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
            schemaVersion: number;
          }
        ).schemaVersion,
      ).toBe(2);
    } finally {
      await stopServer(server, root);
    }
  });

  // W16 S7 P3 页面生命周期只读防护（ADR-0078 / D-227）后的真实 v2 对照补强：
  // 首页删除保护与有子页删除拒绝在 v2 形状页面上保持，零写入、不隐式升版。
  it('v2 项目下首页删除保护与有子页删除拒绝保持（守卫在回收区之前，零写入）', async () => {
    const { server: guardServer, root: guardRoot } = await startServerOnTypical('v2-page-guard');
    const HOME = '01JD8Q2W3X4Y5Z6A7B8C9DV311';
    const PARENT = '01JD8Q2W3X4Y5Z6A7B8C9DV312';
    const CHILD = '01JD8Q2W3X4Y5Z6A7B8C9DV313';
    const layout = {
      mode: 'blocks',
      blocks: [],
      chrome: { navigation: 'neutral', footer: 'neutral' },
    };
    try {
      await writeProjectV2(guardRoot, {
        schemaVersion: 2,
        site: {
          name: 'v2 guard',
          author: 'Studio test',
          sourceLocale: 'zh-CN',
          locales: ['zh-CN'],
          styleFamily: { id: 'black-gold', version: '0.1.0', digest: 'a'.repeat(64) },
          favicon: null,
          footer: { 'zh-CN': '' },
          basePath: '',
        },
        settings: { params: { enabled: true } },
        navigation: [{ pageId: HOME, label: { 'zh-CN': '首页' }, order: 0 }],
        addresses: { 'zh-CN': { [PARENT]: 'branch', [CHILD]: 'branch/leaf' } },
      });
      const pagesDir = join(guardRoot, 'content', 'pages');
      await rm(pagesDir, { recursive: true, force: true });
      await mkdir(pagesDir, { recursive: true });
      const base = {
        intro: { 'zh-CN': '' },
        withdrawn: false,
      };
      await writeFile(
        join(pagesDir, `${HOME}.md`),
        writeFrontMatter(
          {
            id: HOME,
            kind: 'home',
            parentId: null,
            title: '首页',
            inNavigation: true,
            order: 0,
            layout,
            ...base,
          },
          '',
        ),
      );
      await writeFile(
        join(pagesDir, `${PARENT}.md`),
        writeFrontMatter(
          {
            id: PARENT,
            kind: 'custom',
            parentId: null,
            title: '父页',
            inNavigation: false,
            order: 1,
            layout,
            ...base,
          },
          '',
        ),
      );
      await writeFile(
        join(pagesDir, `${CHILD}.md`),
        writeFrontMatter(
          {
            id: CHILD,
            kind: 'custom',
            parentId: PARENT,
            title: '子页',
            inNavigation: false,
            order: 0,
            layout,
            ...base,
          },
          '',
        ),
      );
      const open = await api(guardServer, 'POST', '/api/open', { body: { root: guardRoot } });
      expect(open.json()).toMatchObject({ ok: true, value: { project: { schemaVersion: 2 } } });

      const homeBytes = await readBytes(join(pagesDir, `${HOME}.md`));
      const parentBytes = await readBytes(join(pagesDir, `${PARENT}.md`));
      const childBytes = await readBytes(join(pagesDir, `${CHILD}.md`));
      const projectBefore = await readBytes(join(guardRoot, 'project.json'));

      const homeDelete = await api(guardServer, 'POST', `/api/content/page/${HOME}/delete`, {
        body: { confirm: true },
      });
      expect(homeDelete.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'home-protected', path: `content/pages/${HOME}.md` },
      });

      const parentDelete = await api(guardServer, 'POST', `/api/content/page/${PARENT}/delete`, {
        body: { confirm: true },
      });
      expect(parentDelete.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'has-children', path: `content/pages/${PARENT}.md` },
        children: [CHILD],
      });

      // 守卫在回收区之前：三个页面与项目文档字节不变，回收区目录不被创建。
      expect(await readBytes(join(pagesDir, `${HOME}.md`))).toEqual(homeBytes);
      expect(await readBytes(join(pagesDir, `${PARENT}.md`))).toEqual(parentBytes);
      expect(await readBytes(join(pagesDir, `${CHILD}.md`))).toEqual(childBytes);
      expect(await readBytes(join(guardRoot, 'project.json'))).toEqual(projectBefore);
      const { existsSync } = await import('node:fs');
      expect(existsSync(join(guardRoot, '.trash'))).toBe(false);
    } finally {
      await stopServer(guardServer, guardRoot);
    }
  });
});
