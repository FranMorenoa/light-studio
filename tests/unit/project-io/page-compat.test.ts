import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  readPageDocument,
  readProject,
  readProjectDocument,
  writeFrontMatter,
} from '../../../packages/project-io/src/index.js';
import type { ProjectFileError } from '../../../packages/project-io/src/index.js';
import { makeTempDir, removeTempDir, sampleProject, ULID } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  for (const dir of created.splice(0)) await removeTempDir(dir);
});

async function writePage(root: string, frontmatter: Record<string, unknown>, body: string) {
  const pages = join(root, 'content', 'pages');
  await mkdir(pages, { recursive: true });
  await writeFile(join(pages, `${ULID}.md`), writeFrontMatter(frontmatter, body), 'utf8');
}

describe('W16 versioned project/page readers', () => {
  it('reads v1 without rewriting raw project or page fields', async () => {
    const root = await makeTempDir('page-compat', created);
    const projectText = `${JSON.stringify(sampleProject())}\n`;
    await writeFile(join(root, 'project.json'), projectText, 'utf8');
    await writePage(
      root,
      {
        ...{
          id: ULID,
          kind: 'gallery',
          parentId: null,
          title: '作品',
          intro: { zh: '精选' },
          modules: [],
          inNavigation: true,
          order: 0,
          withdrawn: false,
        },
        layoutId: 'historical-layout',
        futureField: { keep: true },
      },
      '# 原始正文\n',
    );

    const result = await readProjectDocument(root);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.value.kind).toBe('v1');
    expect(result.value.rawText).toBe(projectText);

    const page = await readPageDocument(root, ULID);
    expect(page.kind).toBe('v1');
    expect(page.rawText).toContain('layoutId: historical-layout');
    expect(page.frontmatter['futureField']).toEqual({ keep: true });
    expect(page.body).toBe('# 原始正文\n');
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(projectText);
  });

  it('uses v2 reader while the legacy reader still refuses v2 writes', async () => {
    const root = await makeTempDir('page-compat', created);
    const project = {
      schemaVersion: 2,
      site: {
        name: '摄影集',
        author: '张三',
        sourceLocale: 'zh',
        locales: ['zh'],
        styleFamily: { id: 'black-gold', version: '1.0.0', digest: 'b'.repeat(64) },
        favicon: null,
        footer: {},
        basePath: '',
      },
      settings: { params: { enabled: true } },
      navigation: [],
      addresses: { zh: {} },
    };
    await writeFile(join(root, 'project.json'), `${JSON.stringify(project)}\n`, 'utf8');

    const modern = await readProjectDocument(root);
    expect(modern.ok).toBe(true);
    if (!modern.ok) throw new Error('unreachable');
    expect(modern.value.kind).toBe('v2');

    const legacy = await readProject(root);
    expect(legacy.ok).toBe(false);
    if (legacy.ok) throw new Error('unreachable');
    expect(legacy.diagnostics[0]).toMatchObject({
      code: 'project.schema_too_new',
      params: { found: 2, supported: 1 },
    });
  });

  it('returns project.schema_too_new with the modern supported version', async () => {
    const root = await makeTempDir('page-compat', created);
    await writeFile(join(root, 'project.json'), JSON.stringify({ schemaVersion: 3 }), 'utf8');

    const result = await readProjectDocument(root);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.diagnostics[0]).toMatchObject({
      code: 'project.schema_too_new',
      params: { found: 3, supported: 2 },
    });
  });

  it('rejects a v2 page that still carries v1 layout fields', async () => {
    const root = await makeTempDir('page-compat', created);
    await writePage(
      root,
      {
        id: ULID,
        kind: 'gallery',
        parentId: null,
        title: '作品',
        intro: {},
        inNavigation: true,
        order: 0,
        withdrawn: false,
        layout: {
          mode: 'blocks',
          blocks: [],
          chrome: { navigation: 'neutral', footer: 'neutral' },
        },
        modules: [],
      },
      '',
    );
    await expect(readPageDocument(root, ULID)).rejects.toMatchObject<Partial<ProjectFileError>>({
      reason: 'invalid-shape',
    });
  });
});
