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

// ---- v3 板块资源的读取来源（ADR-0062 / D-208）--------------------------------------
//
// 资源契约 v3 的磁盘位置由宿主装配（apps/site-runtime/src 的 `createNodeResourceSource`），
// 本包只认相对族根的 POSIX 路径；单测用内存/临时目录 source，不回读真实 apps 目录。

/** 资源读取来源；全部路径是相对族根的 POSIX 相对路径，来源实现负责真实 IO 与 realpath。 */
export interface ResourceSource {
  /** 读一个文件的字节；不存在返回 `null`，其它错误照常抛出。 */
  readFile(relativePath: string): Promise<Uint8Array | null>;
  /** 判定路径是普通文件还是目录；不存在返回 `null`。 */
  statFile(relativePath: string): Promise<'file' | 'directory' | 'other' | null>;
  /** 列出某目录的直接条目名（不递归），已排序；目录不存在返回 `null`。 */
  listDir(relativePath: string): Promise<string[] | null>;
  /** 解析规范化绝对路径（跟随符号链接）；不存在返回 `null`。 */
  realpath(relativePath: string): Promise<string | null>;
  /** 族根本身的规范化绝对路径（与 `realpath` 同一口径）。 */
  rootPath(): Promise<string>;
}

/**
 * 清单声明的相对路径合法性（`block.resource_invalid` 的静态半边）。
 * 返回 `null` 表示合法，否则给出内部原因；诊断对外统一用 `invalid-path`。
 * 覆盖：空路径、反斜杠（UNC/Windows 分隔符）、根绝对路径、盘符、Windows 保留字符与
 * 控制字符、空路径段、`./`/`../` 跳转段、结尾点/空格与 Windows 保留设备名（con/prn/
 * aux/nul/com1-9/lpt1-9，冲突会话 2026-11-03 并入的加固）。规范化后的越界由调用方在
 * 拼接后再验一次。
 */
export function validateRelativePath(value: string): string | null {
  if (value === '') {
    return 'empty';
  }
  if (value.includes('\\')) {
    return 'backslash';
  }
  if (value.startsWith('/')) {
    return 'absolute';
  }
  if (/^[A-Za-z]:/.test(value)) {
    return 'drive';
  }
  if (/[:*?"<>|]/.test(value)) {
    return 'reserved-char';
  }
  for (const character of value) {
    // 控制字符（含 NUL）拒绝；用码点检查而非正则，避免 no-control-regex。
    if ((character.codePointAt(0) ?? 0) < 0x20) {
      return 'reserved-char';
    }
  }
  for (const segment of value.split('/')) {
    if (segment === '') {
      return 'segment';
    }
    if (segment === '.' || segment === '..') {
      return 'dot';
    }
    if (/[ .]$/.test(segment) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment)) {
      return 'windows-reserved';
    }
  }
  return null;
}

/** realpath 结果是否仍在根内（兼容来源返回 `/` 或 `\` 分隔）。 */
export function isWithinRoot(root: string, resolved: string): boolean {
  const normalizedRoot = root.replace(/[\\/]+$/, '');
  return (
    resolved === normalizedRoot ||
    resolved.startsWith(`${normalizedRoot}/`) ||
    resolved.startsWith(`${normalizedRoot}\\`)
  );
}
