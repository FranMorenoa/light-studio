/**
 * 项目目录与文件的位置。
 *
 * 唯一真源：docs/specs/project-layout.md §2（目录树）。这里只给出「名字」与
 * 「相对于项目根的路径构造函数」，不复制目录树注释——重述即分叉。
 *
 * 硬要求：**所有路径一律用 `path.join` 拼**，禁止字符串拼接（Windows 上
 * `/` 与 `\` 混用会让某些 API 认不出来，也会让「240 字符预算」算错）。
 */

import { join } from 'node:path';

/** 项目根标记文件：与 `.git/` 同级（`project-layout.md` §3、G2-01）。 */
export const PROJECT_FILE_NAME = 'project.json';

/** 项目级锁文件（`project-layout.md` §7、G2-10）。 */
export const LOCK_FILE_NAME = '.lock';

/** 项目根下的固定目录名（`project-layout.md` §2）。 */
export const CONTENT_DIR_NAME = 'content';
export const WORKS_DIR_NAME = 'works';
export const PAGES_DIR_NAME = 'pages';
export const ASSETS_DIR_NAME = 'assets';
export const ORIGINALS_DIR_NAME = 'originals';
export const PUBLIC_DIR_NAME = 'public';
export const DRAFTS_DIR_NAME = '.drafts';
export const TXN_DIR_NAME = '.txn';
export const GIT_DIR_NAME = '.git';

/** `<root>/project.json`。 */
export function projectFilePath(root: string): string {
  return join(root, PROJECT_FILE_NAME);
}

/** `<root>/.lock`。 */
export function lockFilePath(root: string): string {
  return join(root, LOCK_FILE_NAME);
}

/** `<root>/.git`（是否真的存在由调用方判断，worktree 里它是个文件）。 */
export function gitDirPath(root: string): string {
  return join(root, GIT_DIR_NAME);
}

/** `<root>/content`。 */
export function contentDirPath(root: string): string {
  return join(root, CONTENT_DIR_NAME);
}

/** `<root>/content/works`。 */
export function worksDirPath(root: string): string {
  return join(root, CONTENT_DIR_NAME, WORKS_DIR_NAME);
}

/** `<root>/content/pages`。 */
export function pagesDirPath(root: string): string {
  return join(root, CONTENT_DIR_NAME, PAGES_DIR_NAME);
}

/** `<root>/content/assets.json`。 */
export function assetsIndexFilePath(root: string): string {
  return join(root, CONTENT_DIR_NAME, 'assets.json');
}

/** `<root>/content/collections.json`。 */
export function collectionsFilePath(root: string): string {
  return join(root, CONTENT_DIR_NAME, 'collections.json');
}

/** `<root>/assets`。 */
export function assetsDirPath(root: string): string {
  return join(root, ASSETS_DIR_NAME);
}

/** `<root>/assets/originals`。 */
export function originalsDirPath(root: string): string {
  return join(root, ASSETS_DIR_NAME, ORIGINALS_DIR_NAME);
}

/** `<root>/assets/public`。 */
export function publicDirPath(root: string): string {
  return join(root, ASSETS_DIR_NAME, PUBLIC_DIR_NAME);
}

/** `<root>/.drafts`。 */
export function draftsDirPath(root: string): string {
  return join(root, DRAFTS_DIR_NAME);
}

/** `<root>/.txn`。 */
export function txnDirPath(root: string): string {
  return join(root, TXN_DIR_NAME);
}
