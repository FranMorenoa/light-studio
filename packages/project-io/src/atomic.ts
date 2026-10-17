/**
 * 原子写：临时文件 + `rename`。
 *
 * 规格：ARCHITECTURE.md §11.4「单文件写入：临时文件 + rename（原子替换）」、
 * project-layout.md §3「写入方式必须在 `project.json` 层就定成原子替换，不做局部 patch」、
 * dev/testing.md §7.1 `F-TX-01`（内容完整、LF 落盘、无 BOM、目录里不留 `*.tmp`）与
 * `F-TX-02`（rename 之前注入异常 → 目标保持旧内容且 `*.tmp` 被清理）。
 *
 * 适用范围：**只在持锁期间用**。临时文件名固定为 `<目标>.tmp`，靠 `.lock` 保证同一
 * 项目同时只有一个写者；如果哪天要在锁外写，临时名必须改成唯一名。
 */

import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

/** 与目标同目录的临时文件。不能放系统临时目录——`rename` 跨卷会退化成复制，失去原子性。 */
function tempPathFor(target: string): string {
  return join(dirname(target), `${basename(target)}.tmp`);
}

/**
 * 原子写文本：UTF-8、不加 BOM、不做换行转换。
 *
 * 失败时尽力删掉临时文件再抛出——「目录里留半个 `.tmp`」会让下一次启动误判为残留事务。
 */
export async function writeTextAtomic(target: string, content: string): Promise<void> {
  const directory = dirname(target);
  const temp = tempPathFor(target);

  await mkdir(directory, { recursive: true });
  try {
    await writeFile(temp, content, { encoding: 'utf8' });
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** 把未知异常压成一行可读文本（只进日志/`detail`，不进用户文案）。 */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
