/**
 * 宿主侧的 v3 板块资源 source 装配（ADR-0062 / D-208）。
 *
 * 资源契约 v3 的磁盘位置由宿主决定：本工厂把一个真实目录绑定为族根。返回对象的形状与
 * `@psb/templates` 的 `ResourceSource` 结构同构（结构类型即可赋值）——本 app 不 import 该
 * 类型，避免为装配层增加依赖声明与锁变更；依赖方向仍是宿主 → 包，不反向。
 */
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/** 与 `@psb/templates` 的 `ResourceSource` 同构；全部路径是相对族根的 POSIX 相对路径。 */
export interface NodeResourceSource {
  readFile(relativePath: string): Promise<Uint8Array | null>;
  statFile(relativePath: string): Promise<'file' | 'directory' | 'other' | null>;
  listDir(relativePath: string): Promise<string[] | null>;
  realpath(relativePath: string): Promise<string | null>;
  rootPath(): Promise<string>;
}

function toAbsolutePath(root: string, relativePath: string): string {
  return relativePath === '' ? resolve(root) : join(resolve(root), ...relativePath.split('/'));
}

function isNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

/** 把一个真实目录绑定为 v3 族根的节点资源 source。 */
export function createNodeResourceSource(root: string): NodeResourceSource {
  const base = resolve(root);
  return {
    async readFile(relativePath: string): Promise<Uint8Array | null> {
      try {
        return new Uint8Array(await readFile(toAbsolutePath(base, relativePath)));
      } catch (error) {
        if (isNotFound(error)) {
          return null;
        }
        throw error;
      }
    },

    async statFile(relativePath: string): Promise<'file' | 'directory' | 'other' | null> {
      try {
        const info = await stat(toAbsolutePath(base, relativePath));
        if (info.isFile()) {
          return 'file';
        }
        return info.isDirectory() ? 'directory' : 'other';
      } catch (error) {
        if (isNotFound(error)) {
          return null;
        }
        throw error;
      }
    },

    async listDir(relativePath: string): Promise<string[] | null> {
      try {
        const entries = await readdir(toAbsolutePath(base, relativePath), { withFileTypes: true });
        return entries
          .map((entry) => entry.name)
          .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
      } catch (error) {
        if (isNotFound(error)) {
          return null;
        }
        throw error;
      }
    },

    async realpath(relativePath: string): Promise<string | null> {
      try {
        return await realpath(toAbsolutePath(base, relativePath));
      } catch (error) {
        if (isNotFound(error)) {
          return null;
        }
        throw error;
      }
    },

    async rootPath(): Promise<string> {
      return realpath(base);
    },
  };
}
