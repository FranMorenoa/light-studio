/**
 * 项目目录结构校验与补齐。
 *
 * 规格：docs/specs/project-layout.md §2（目录树）、§3（project.json 位置）、
 * skill-commands.md §5.1（`psb init` 的写清单）。
 *
 * 分级说明（重要）：
 * - `required`：缺了就不是一个可打开的项目（`project.json`、`content/` 及其两个子目录、
 *   `assets/originals/`）。`assets/originals/` 虽默认不进 Git，但它是**不可重建**的
 *   原件目录（D-031、§5），缺了等于缺件，所以算必备。
 * - `rebuildable`：属于项目但在第一次需要时才建，缺失不算损坏（`assets/public/`、
 *   `.drafts/`、`.txn/`）。`assets/public/` 可随时重建（§5），`.drafts/` 只在有草稿时
 *   存在（§6），`.txn/` 只在有事务时存在（ARCHITECTURE §11.4）。
 * - `optional`：存在才有意义（`content/assets.json`、`content/collections.json`、
 *   `.gitignore`、`.gitattributes`）。`git init` 不在这里做——写 `.git/**` 的唯一
 *   实现是 git-service（AGENTS.md 红线 5 / packages.md §2 G4）。
 */

import { mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

import {
  ASSETS_DIR_NAME,
  CONTENT_DIR_NAME,
  DRAFTS_DIR_NAME,
  ORIGINALS_DIR_NAME,
  PAGES_DIR_NAME,
  PROJECT_FILE_NAME,
  PUBLIC_DIR_NAME,
  TXN_DIR_NAME,
  WORKS_DIR_NAME,
  assetsDirPath,
  contentDirPath,
  draftsDirPath,
  originalsDirPath,
  pagesDirPath,
  projectFilePath,
  publicDirPath,
  txnDirPath,
  worksDirPath,
  blocksDirPath,
  compositionsDirPath,
  migrationsDirPath,
  BLOCKS_DIR_NAME,
} from './paths.js';

/** 条目类型。 */
export type LayoutEntryKind = 'file' | 'directory';

/** 缺失后的处理策略。 */
export type LayoutRequirement = 'required' | 'rebuildable' | 'optional';

/** 一条目录结构要求。`relativePath` 只用于展示与断言，不参与 IO。 */
export interface LayoutEntry {
  relativePath: string;
  kind: LayoutEntryKind;
  requirement: LayoutRequirement;
  /** 相对项目根的绝对路径构造函数，保证 IO 一定走 path.join。 */
  absolute: (root: string) => string;
}

function entry(
  segments: readonly string[],
  kind: LayoutEntryKind,
  requirement: LayoutRequirement,
  absolute: (root: string) => string,
): LayoutEntry {
  return { relativePath: join(...segments), kind, requirement, absolute };
}

/**
 * 一个项目的目录结构清单（`project-layout.md` §2）。
 *
 * 新增条目要同步 `project-layout.md`——这里不是字段真源，只是它的可执行投影。
 */
export const PROJECT_LAYOUT: readonly LayoutEntry[] = [
  entry([PROJECT_FILE_NAME], 'file', 'required', projectFilePath),
  entry([CONTENT_DIR_NAME], 'directory', 'required', contentDirPath),
  entry([CONTENT_DIR_NAME, WORKS_DIR_NAME], 'directory', 'required', worksDirPath),
  entry([CONTENT_DIR_NAME, PAGES_DIR_NAME], 'directory', 'required', pagesDirPath),
  entry([ASSETS_DIR_NAME], 'directory', 'required', assetsDirPath),
  entry([ASSETS_DIR_NAME, ORIGINALS_DIR_NAME], 'directory', 'required', originalsDirPath),
  entry([ASSETS_DIR_NAME, PUBLIC_DIR_NAME], 'directory', 'rebuildable', publicDirPath),
  entry([DRAFTS_DIR_NAME], 'directory', 'rebuildable', draftsDirPath),
  entry([TXN_DIR_NAME], 'directory', 'rebuildable', txnDirPath),
  entry(['compositions'], 'directory', 'optional', compositionsDirPath),
  entry([BLOCKS_DIR_NAME], 'directory', 'optional', blocksDirPath),
  entry(['migrations'], 'directory', 'optional', migrationsDirPath),
  entry([CONTENT_DIR_NAME, 'assets.json'], 'file', 'optional', (root) =>
    join(root, CONTENT_DIR_NAME, 'assets.json'),
  ),
  entry([CONTENT_DIR_NAME, 'collections.json'], 'file', 'optional', (root) =>
    join(root, CONTENT_DIR_NAME, 'collections.json'),
  ),
  entry(['.gitignore'], 'file', 'optional', (root) => join(root, '.gitignore')),
  entry(['.gitattributes'], 'file', 'optional', (root) => join(root, '.gitattributes')),
];

/** 单条要求的实测结果。 */
export interface LayoutEntryState {
  relativePath: string;
  kind: LayoutEntryKind;
  requirement: LayoutRequirement;
  present: boolean;
  /** 存在但类型不对（例如 `content` 是个文件）。比「缺失」更需要人看一眼。 */
  wrongKind: boolean;
}

/** 目录结构校验结果。`complete` 只表示 `required` 全部就位。 */
export interface LayoutCheck {
  root: string;
  entries: LayoutEntryState[];
  /** `required` 且缺失的条目，相对路径。 */
  missingRequired: string[];
  /** 存在但类型不对的条目，相对路径。 */
  wrongKind: string[];
  complete: boolean;
}

async function describe(
  target: string,
  kind: LayoutEntryKind,
): Promise<{ present: boolean; wrongKind: boolean }> {
  try {
    const info = await stat(target);
    const matches = kind === 'file' ? info.isFile() : info.isDirectory();
    return { present: true, wrongKind: !matches && !info.isSymbolicLink() };
  } catch {
    return { present: false, wrongKind: false };
  }
}

/**
 * 校验项目目录结构。**只读**，不建目录、不修、不删。
 *
 * 它是「能不能打开这个项目」的前置判断，所以不返回 `Result`：缺目录不是诊断
 * （diagnostics.md 的业务 code 表里没有「缺目录」），上层按 `complete` 决定报
 * `errorKind: 'precondition'`。
 */
export async function checkProjectLayout(root: string): Promise<LayoutCheck> {
  const entries: LayoutEntryState[] = [];
  for (const requirement of PROJECT_LAYOUT) {
    const state = await describe(requirement.absolute(root), requirement.kind);
    entries.push({
      relativePath: requirement.relativePath,
      kind: requirement.kind,
      requirement: requirement.requirement,
      present: state.present,
      wrongKind: state.wrongKind,
    });
  }

  const missingRequired = entries
    .filter((item) => item.requirement === 'required' && !item.present)
    .map((item) => item.relativePath);
  const wrongKind = entries.filter((item) => item.wrongKind).map((item) => item.relativePath);

  return {
    root,
    entries,
    missingRequired,
    wrongKind,
    complete: missingRequired.length === 0 && wrongKind.length === 0,
  };
}

/**
 * 补齐目录结构：只建 `required` 与 `rebuildable` 里的**目录**，幂等。
 *
 * 不建文件（`project.json` 由 `writeProject` 写、`assets.json` 由调用方在需要时写），
 * 不删任何东西。调用方必须先持有 `.lock`（AGENTS.md 红线 7）——本函数不知道锁状态，
 * 请走 `withProjectLock`。
 */
export async function ensureProjectLayout(root: string): Promise<LayoutCheck> {
  for (const requirement of PROJECT_LAYOUT) {
    if (requirement.kind !== 'directory') continue;
    if (requirement.requirement === 'optional') continue;
    await mkdir(requirement.absolute(root), { recursive: true });
  }
  return checkProjectLayout(root);
}
