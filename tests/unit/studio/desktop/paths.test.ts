/**
 * 路径校验（D-148 / D-152 单测面）：isInside 的根内/根外/边界，resolveImportPaths
 * 的目录收敛（临时目录，不起任何进程）。
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { isInside, resolveImportPaths } from '../../../../apps/desktop/src/services.js';

describe('isInside（项目根内/外）', () => {
  const root = 'E:\\proj\\site';

  it('根内（含相等）为真', () => {
    expect(isInside(root, 'E:\\proj\\site')).toBe(true);
    expect(isInside(root, 'E:\\proj\\site\\assets\\a.png')).toBe(true);
    expect(isInside(root, 'E:/proj/site/assets/a.png')).toBe(true); // 正斜杠也认
  });

  it('根外 / 前缀相同但不是同一层 → 假', () => {
    expect(isInside(root, 'E:\\proj\\site-v2\\a.png')).toBe(false);
    expect(isInside(root, 'E:\\other\\a.png')).toBe(false);
    expect(isInside(root, 'C:\\proj\\site\\a.png')).toBe(false);
  });

  it('大小写不敏感（Windows 文件系统语义）', () => {
    expect(isInside(root, 'e:\\PROJ\\SITE\\a.png')).toBe(true);
  });

  it('POSIX 路径按层级与大小写严格判定', () => {
    expect(isInside('/tmp/site', '/tmp/site', 'darwin')).toBe(true);
    expect(isInside('/tmp/site', '/tmp/site/photos/a.png', 'darwin')).toBe(true);
    expect(isInside('/tmp/site', '/tmp/site-v2/a.png', 'darwin')).toBe(false);
    expect(isInside('/tmp/site', '/tmp/SITE/photos/a.png', 'darwin')).toBe(false);
    expect(isInside('/tmp/site', '/tmp/site/../outside/a.png', 'darwin')).toBe(false);
  });
});

describe('resolveImportPaths（拖拽路径 → 单一来源目录）', () => {
  let root = '';
  let photos = '';
  let other = '';
  let file = '';

  beforeAll(async () => {
    const dir = await mkdtemp(join(tmpdir(), 'psb-desktop-paths-'));
    root = join(dir, 'project');
    photos = join(root, 'photos');
    other = join(root, 'other');
    file = join(photos, 'a.png');
    await mkdir(photos, { recursive: true });
    await mkdir(other, { recursive: true });
    await writeFile(file, 'x');
    await writeFile(join(photos, 'b.png'), 'x');
  });

  afterAll(async () => {
    if (root.length > 0) {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('项目内的目录 → 原样返回', async () => {
    expect(await resolveImportPaths(root, [photos])).toEqual({ ok: true, directory: photos });
  });

  it('项目内的文件 → 取所在目录', async () => {
    expect(await resolveImportPaths(root, [file])).toEqual({ ok: true, directory: photos });
  });

  it('根外 / 不存在的路径 → outside-root', async () => {
    expect((await resolveImportPaths(root, [join(root, 'outside.png')])).ok).toBe(false);
    expect((await resolveImportPaths(root, ['C:\\Windows\\notepad.exe'])).ok).toBe(false);
    expect((await resolveImportPaths(root, [join(root, 'missing.png')])).ok).toBe(false);
  });

  it('两个不同目录 / 空列表 → expect-one-directory', async () => {
    const result = await resolveImportPaths(root, [photos, other]);
    expect(result).toEqual({ ok: false, reason: 'expect-one-directory' });
    expect((await resolveImportPaths(root, [])).ok).toBe(false);
  });

  it('同一目录里的多个文件 → 收敛到该目录', async () => {
    expect(await resolveImportPaths(root, [file, join(photos, 'b.png')])).toEqual({
      ok: true,
      directory: photos,
    });
  });
});
