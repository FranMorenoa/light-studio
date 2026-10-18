/**
 * 模板目录的读取工具。
 *
 * 全部走 promise 化的 `node:fs/promises`，只有 `collectPresetFiles` 例外：它的签名是同步的
 * （packages.md §5.5），为了不让调用方被迫 await，那里用 `node:fs` 的同步 API。同步读只
 * 发生在「算 digest」这种一次性、量小（≤ 几百 KB）的路径上。
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** 递归遍历时永远跳过的目录名。 */
const SKIPPED_DIRECTORIES = new Set(['node_modules']);

/** 读文本文件；不存在或不是文件时返回 `null`，其余错误照常抛出。 */
export async function readTextIfExists(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (isNotFound(error)) {
      return null;
    }
    throw error;
  }
}

/** 判断路径是否是一个目录（不存在返回 `false`）。 */
export async function isDirectory(target: string): Promise<boolean> {
  try {
    const info = await stat(target);
    return info.isDirectory();
  } catch (error) {
    if (isNotFound(error)) {
      return false;
    }
    throw error;
  }
}

/**
 * 列出目录下的所有文件，返回**相对该目录**的 POSIX 路径，已排序。
 *
 * 排序是行为的一部分：`assets` 顺序稳定，T-Q10 的目录树才是可复现的（docs/specs/
 * template-contract.md §14）。点开头的条目跳过——编辑器临时文件不该进产物。
 */
export async function listFiles(dir: string): Promise<string[]> {
  const found: string[] = [];

  const walk = async (current: string, prefix: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch (error) {
      if (isNotFound(error)) {
        return;
      }
      throw error;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') || SKIPPED_DIRECTORIES.has(entry.name)) {
        continue;
      }
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) {
        await walk(join(current, entry.name), relative);
        continue;
      }
      if (entry.isFile()) {
        found.push(relative);
      }
    }
  };

  await walk(dir, '');
  return found.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

/** `code === 'ENOENT'`（含 ENOTDIR）判定；其它错误不该被当成「文件不存在」。 */
function isNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}
