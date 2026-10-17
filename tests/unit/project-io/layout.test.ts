/**
 * 目录结构与必备目录校验（docs/specs/project-layout.md §2、skill-commands.md §5.1）。
 */

import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  PROJECT_FILE_NAME,
  PROJECT_LAYOUT,
  checkProjectLayout,
  ensureProjectLayout,
} from '../../../packages/project-io/src/index.js';
import { makeTempDir, removeTempDir, writeSampleProject } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  for (const dir of created.splice(0)) await removeTempDir(dir);
});

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

describe('checkProjectLayout', () => {
  it('空目录：列出全部必备项缺失，且判为不完整', async () => {
    const root = await makeTempDir('layout', created);

    const check = await checkProjectLayout(root);

    expect(check.complete).toBe(false);
    expect(check.wrongKind).toEqual([]);
    expect(check.missingRequired).toContain(PROJECT_FILE_NAME);
    expect(check.missingRequired).toContain(join('content'));
    expect(check.missingRequired).toContain(join('assets', 'originals'));
  });

  it('项目齐全时判为完整', async () => {
    const root = await makeTempDir('layout', created);
    await ensureProjectLayout(root);
    await writeSampleProject(root);

    const check = await checkProjectLayout(root);

    expect(check.missingRequired).toEqual([]);
    expect(check.wrongKind).toEqual([]);
    expect(check.complete).toBe(true);
  });

  it('必需项类型不对（content 是个文件）单独报 wrongKind，且不算完整', async () => {
    const root = await makeTempDir('layout', created);
    await ensureProjectLayout(root);
    await writeSampleProject(root);
    // 把目录换成同名文件
    await removeTempDir(join(root, 'content'));
    await writeFile(join(root, 'content'), 'not a directory', 'utf8');

    const check = await checkProjectLayout(root);

    expect(check.wrongKind).toContain('content');
    expect(check.complete).toBe(false);
  });

  it('只读：校验不会顺手建目录', async () => {
    const root = await makeTempDir('layout', created);

    await checkProjectLayout(root);

    expect(await exists(join(root, 'content'))).toBe(false);
  });
});

describe('ensureProjectLayout', () => {
  it('建全部必备目录与可重建目录，但不建任何文件', async () => {
    const root = await makeTempDir('layout', created);

    await ensureProjectLayout(root);

    const directories = PROJECT_LAYOUT.filter(
      (entry) => entry.kind === 'directory' && entry.requirement !== 'optional',
    );
    for (const entry of directories) {
      expect(await exists(entry.absolute(root))).toBe(true);
    }

    // 文件一个都不建：project.json 由 writeProject 写，assets.json 只有在 --assets 时才写。
    const files = PROJECT_LAYOUT.filter((entry) => entry.kind === 'file');
    for (const entry of files) {
      expect(await exists(entry.absolute(root))).toBe(false);
    }
  });

  it('幂等：重复调用不报错、不删已有内容', async () => {
    const root = await makeTempDir('layout', created);
    await ensureProjectLayout(root);
    await writeSampleProject(root);
    await mkdir(join(root, 'content', 'works'), { recursive: true });

    await ensureProjectLayout(root);

    expect(await exists(join(root, PROJECT_FILE_NAME))).toBe(true);
  });
});

describe('PROJECT_LAYOUT 清单本身', () => {
  it('必备项只有一份定义，且路径都用相对片段拼出', () => {
    const required = PROJECT_LAYOUT.filter((entry) => entry.requirement === 'required').map(
      (entry) => entry.relativePath,
    );

    expect(required).toEqual([
      PROJECT_FILE_NAME,
      'content',
      join('content', 'works'),
      join('content', 'pages'),
      'assets',
      join('assets', 'originals'),
    ]);
  });
});
