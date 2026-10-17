/**
 * 项目根定位。
 *
 * 规格：docs/specs/project-layout.md §3——`project.json` **必须在项目根**，
 * 与 `.git/` 同级。因此「项目根」的唯一判据是：某目录下存在 `project.json`。
 *
 * 从任意起点向上找，找到第一个含 `project.json` 的目录即为项目根。找不到返回
 * `null`（「这不是一个项目」是前置条件，不是诊断——diagnostics.md 的 46 条 code
 * 里没有「非项目」这一条，对应 skill-commands.md §3.4 的 `errorKind: 'precondition'`）。
 */

import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

import { projectFilePath } from './paths.js';

/** 该路径是否是已存在的普通文件（不是目录，不是断链）。 */
async function isFile(candidate: string): Promise<boolean> {
  try {
    const info = await stat(candidate);
    return info.isFile();
  } catch {
    return false;
  }
}

/** 该路径是否可读（用于把「存在但没权限」与「不存在」区分开）。 */
export async function isReadable(candidate: string): Promise<boolean> {
  try {
    await access(candidate, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * 从一个起点向上找到项目根。
 *
 * @param start 起点，可以是目录内的任意路径（绝对或相对）。相对路径以当前工作目录为基准解析。
 * @returns 项目根的绝对路径；找不到返回 `null`。
 */
export async function locateProjectRoot(start: string): Promise<string | null> {
  let current = resolve(start);

  // 起点可能是一个文件，从它的父目录开始找。
  if (await isFile(current)) current = dirname(current);

  for (;;) {
    if (await isFile(projectFilePath(current))) return current;

    const parent = dirname(current);
    // 已经到盘符根（Windows）或 `/`（POSIX），dir 的父目录是自己。
    if (parent === current) return null;
    current = parent;
  }
}

/** 该目录本身是否就是一个项目根（只看自己，不向上找）。 */
export async function isProjectRoot(candidate: string): Promise<boolean> {
  return isFile(projectFilePath(resolve(candidate)));
}

/** 路径是否绝对；供上层在拼接前自查。 */
export function requireAbsolute(candidate: string): string {
  return isAbsolute(candidate) ? candidate : resolve(candidate);
}
