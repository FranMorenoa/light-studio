/**
 * 站点私有自定义板块目录（`blocks/`）防路径逃逸读取器测试（ADR-0093 / D-280）。
 */
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  createProjectBlocksReader,
  isPathWithinRoot,
  validateProjectBlockRelativePath,
} from '../../../packages/project-io/src/index.js';

async function withTempDir(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'psb-project-blocks-io-'));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe('project-blocks path guard & reader', () => {
  it('returns empty view when blocks directory does not exist', async () => {
    await withTempDir(async (root) => {
      const reader = createProjectBlocksReader(root);
      expect(await reader.exists()).toBe(false);
      expect(await reader.listDir('')).toBeNull();
      expect(await reader.readFile('faq/1.0.0/block.json')).toBeNull();
    });
  });

  it('validates relative paths against traversal, drive prefixes, backslashes, and reserved names', () => {
    expect(validateProjectBlockRelativePath('faq/1.0.0/block.json')).toBeNull();
    expect(validateProjectBlockRelativePath('../secret.txt')).toBe('dot');
    expect(validateProjectBlockRelativePath('faq/../secret.txt')).toBe('dot');
    expect(validateProjectBlockRelativePath('faq\\1.0.0\\block.json')).toBe('backslash');
    expect(validateProjectBlockRelativePath('/etc/passwd')).toBe('absolute');
    expect(validateProjectBlockRelativePath('C:secret.txt')).toBe('drive');
    expect(validateProjectBlockRelativePath('faq/con.txt')).toBe('windows-reserved');
    expect(isPathWithinRoot('E:\\site\\blocks', 'E:\\site\\blocks\\faq\\1.0.0')).toBe(true);
    expect(isPathWithinRoot('E:\\site\\blocks', 'E:\\site\\blocks-other\\faq')).toBe(false);
  });

  it('reads valid files under blocks/ and rejects traversal attempts', async () => {
    await withTempDir(async (root) => {
      const blockDir = join(root, 'blocks', 'faq', '1.0.0');
      await mkdir(blockDir, { recursive: true });
      await writeFile(join(blockDir, 'index.html'), '<section>FAQ</section>', 'utf8');
      await writeFile(join(root, 'outside.txt'), 'secret', 'utf8');

      const reader = createProjectBlocksReader(root);
      expect(await reader.exists()).toBe(true);
      expect(await reader.listDir('')).toEqual(['faq']);
      expect(await reader.listDir('faq')).toEqual(['1.0.0']);
      expect(await reader.statFile('faq/1.0.0/index.html')).toBe('file');
      const content = await reader.readFile('faq/1.0.0/index.html');
      expect(new TextDecoder().decode(content!)).toContain('<section>FAQ</section>');

      await expect(reader.readFile('../outside.txt')).rejects.toThrow('escape');
      await expect(reader.readFile('faq/../../outside.txt')).rejects.toThrow('escape');
      await expect(reader.readFile('faq\\1.0.0\\index.html')).rejects.toThrow('escape');
    });
  });

  it('rejects symlink pointing outside project root when symlinks are supported', async () => {
    await withTempDir(async (root) => {
      const outside = await mkdtemp(join(tmpdir(), 'psb-outside-'));
      try {
        await writeFile(join(outside, 'secret.txt'), 'secret', 'utf8');
        const blockDir = join(root, 'blocks', 'evil', '1.0.0');
        await mkdir(blockDir, { recursive: true });
        try {
          await symlink(join(outside, 'secret.txt'), join(blockDir, 'escape.txt'), 'file');
        } catch (error) {
          const code = (error as { code?: string }).code;
          if (code === 'EPERM' || code === 'EACCES') {
            return;
          }
          throw error;
        }
        const reader = createProjectBlocksReader(root);
        await expect(reader.readFile('evil/1.0.0/escape.txt')).rejects.toThrow('escape');
      } finally {
        await rm(outside, { recursive: true, force: true });
      }
    });
  });
});
