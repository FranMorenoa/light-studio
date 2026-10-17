/**
 * 项目根定位（docs/specs/project-layout.md §3）。
 *
 * 契约点：`project.json` 必须在项目根、与 `.git/` 同级，所以「某目录下有
 * project.json」就是项目根的唯一判据。
 */

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  isProjectRoot,
  locateProjectRoot,
  projectFilePath,
} from '../../../packages/project-io/src/index.js';
import { makeTempDir, removeTempDir, writeSampleProject } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  for (const dir of created.splice(0)) await removeTempDir(dir);
});

describe('locateProjectRoot', () => {
  it('从深层子目录向上找到含 project.json 的目录', async () => {
    const root = await makeTempDir('locate', created);
    await writeSampleProject(root);
    const nested = join(root, 'content', 'works');
    await mkdir(nested, { recursive: true });

    expect(await locateProjectRoot(nested)).toBe(root);
  });

  it('起点本身就是项目根时返回自己', async () => {
    const root = await makeTempDir('locate', created);
    await writeSampleProject(root);

    expect(await locateProjectRoot(root)).toBe(root);
  });

  it('起点是文件时从它的父目录开始找', async () => {
    const root = await makeTempDir('locate', created);
    await writeSampleProject(root);

    expect(await locateProjectRoot(projectFilePath(root))).toBe(root);
  });

  it('一路上没有 project.json 时返回 null', async () => {
    const root = await makeTempDir('locate', created);
    const nested = join(root, 'a', 'b', 'c');
    await mkdir(nested, { recursive: true });

    expect(await locateProjectRoot(nested)).toBeNull();
  });

  it('content/ 里放了 project.json 也不会被当成项目根', async () => {
    const root = await makeTempDir('locate', created);
    const content = join(root, 'content');
    await mkdir(content, { recursive: true });
    // 只有 content/ 里有 project.json，根上没有 —— 这不是一个合法项目。
    await writeSampleProject(content);

    expect(await locateProjectRoot(content)).toBe(content);
    expect(await isProjectRoot(root)).toBe(false);
  });
});

describe('isProjectRoot', () => {
  it('只看自己、不向上找', async () => {
    const root = await makeTempDir('locate', created);
    await writeSampleProject(root);
    const nested = join(root, 'content');
    await mkdir(nested, { recursive: true });

    expect(await isProjectRoot(root)).toBe(true);
    expect(await isProjectRoot(nested)).toBe(false);
  });
});
