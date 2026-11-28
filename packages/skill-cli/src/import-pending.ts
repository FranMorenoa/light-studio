/**
 * Studio 导入「HEAD 已更新、真实 index 未对齐」的待对齐标记与恢复入口。
 *
 * 标记落在 `.txn/studio-import-pending.json`（`.txn/` 已被站点 `.gitignore` 忽略）。
 * Studio 导入预检、CLI 内容写命令与共享提交尾都先经过这里：只有当前暂存条目仍是
 * 本次故障遗留（提交前快照）且工作目录未变时，才允许自动对齐；否则保留标记并阻断，
 * 绝不覆盖用户暂存、用户文件或外部提交。
 */

import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { GitIsolatedCommitError, gitAlignIndexToCommit } from '@psb/git-service';
import type { GitIndexEntry } from '@psb/git-service';
import { writeTextAtomic } from '@psb/project-io';

/** 待对齐标记的固定位置（相对项目根）。 */
export const PENDING_HISTORY_FILE = join('.txn', 'studio-import-pending.json');

export interface PendingHistoryMarker {
  /** v1 没有 `indexBefore`，按待对齐提交的第一父推导遗留条目。 */
  readonly version: 1 | 2;
  readonly commitId: string;
  readonly path: string;
  /** 提交前真实 index 的条目；`null` = 当时未跟踪；`undefined` = v1 未记录。 */
  readonly indexBefore?: GitIndexEntry | null;
}

export interface PendingHistoryConflict {
  readonly ok: false;
  /** `conflict` = 用户/外部改动，保留现场；`git` = Git 层故障；`marker` = 标记不可读。 */
  readonly kind: 'conflict' | 'git' | 'marker';
  readonly detail: string;
  readonly path: string | null;
  /** 原始 Git 失败原因（仅 `git`/`conflict` 且有 GitIsolatedCommitError 时有值）。 */
  readonly reason: string | null;
}

export type PendingHistoryReconcile =
  | { readonly ok: true; readonly healed: boolean; readonly marker: PendingHistoryMarker | null }
  | PendingHistoryConflict;

function markerPath(root: string): string {
  return join(root, PENDING_HISTORY_FILE);
}

function isIndexEntry(value: unknown): value is GitIndexEntry {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { mode?: unknown; blob?: unknown };
  return (
    typeof candidate.mode === 'string' &&
    /^\d{6}$/.test(candidate.mode) &&
    typeof candidate.blob === 'string' &&
    /^[0-9a-f]{40,64}$/.test(candidate.blob)
  );
}

function parseMarker(text: string): PendingHistoryMarker {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('pending marker is not an object');
  }
  const candidate = parsed as {
    version?: unknown;
    commitId?: unknown;
    path?: unknown;
    indexBefore?: unknown;
  };
  if (typeof candidate.commitId !== 'string' || !/^[0-9a-f]{40,64}$/.test(candidate.commitId)) {
    throw new Error('pending marker has no valid commitId');
  }
  if (
    typeof candidate.path !== 'string' ||
    candidate.path === '' ||
    candidate.path.includes('..')
  ) {
    throw new Error('pending marker has no valid path');
  }
  if (candidate.version === 2) {
    if (candidate.indexBefore !== null && !isIndexEntry(candidate.indexBefore)) {
      throw new Error('pending marker has invalid indexBefore');
    }
    return {
      version: 2,
      commitId: candidate.commitId,
      path: candidate.path,
      indexBefore: candidate.indexBefore,
    };
  }
  if (candidate.version === 1 || candidate.version === undefined) {
    return { version: 1, commitId: candidate.commitId, path: candidate.path };
  }
  throw new Error(`pending marker has unsupported version ${JSON.stringify(candidate.version)}`);
}

/** 读标记；不存在返回 `null`，存在但不可读抛错（调用方按 `marker` 阻断）。 */
export async function readPendingHistory(root: string): Promise<PendingHistoryMarker | null> {
  let text: string;
  try {
    text = await readFile(markerPath(root), 'utf8');
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') return null;
    throw error;
  }
  return parseMarker(text);
}

/** 写标记（原子替换；父目录自动创建）。 */
export async function writePendingHistory(
  root: string,
  input: { commitId: string; path: string; indexBefore?: GitIndexEntry | null },
): Promise<void> {
  const marker: PendingHistoryMarker =
    input.indexBefore === undefined
      ? { version: 1, commitId: input.commitId, path: input.path }
      : { version: 2, commitId: input.commitId, path: input.path, indexBefore: input.indexBefore };
  await writeTextAtomic(markerPath(root), `${JSON.stringify(marker)}\n`);
}

/** 删除标记；不存在不算失败。 */
export async function clearPendingHistory(root: string): Promise<void> {
  await rm(markerPath(root), { force: true });
}

const CONFLICT_REASONS = new Set(['path-conflict', 'path-dirty', 'path-missing', 'head-moved']);

/**
 * 自愈或阻断：无标记直接放行；有标记则按「先验证遗留、再对齐」处理。
 *
 * 任何冲突都保留标记与现场（用户暂存、工作目录、HEAD 不动），由调用方按
 * `kind` 映射为前置条件失败或环境失败。成功自愈后删除标记。
 */
export async function reconcilePendingHistory(
  root: string,
  options: { readonly expectedPath?: string } = {},
): Promise<PendingHistoryReconcile> {
  let marker: PendingHistoryMarker | null;
  try {
    marker = await readPendingHistory(root);
  } catch (error) {
    return {
      ok: false,
      kind: 'marker',
      detail: error instanceof Error ? error.message : String(error),
      path: null,
      reason: null,
    };
  }
  if (marker === null) return { ok: true, healed: false, marker: null };
  if (options.expectedPath !== undefined && marker.path !== options.expectedPath) {
    return {
      ok: false,
      kind: 'marker',
      detail: `待对齐标记路径异常：${marker.path}`,
      path: marker.path,
      reason: null,
    };
  }

  try {
    await gitAlignIndexToCommit(root, {
      commitId: marker.commitId,
      path: marker.path,
      ...(marker.version === 2 ? { expectedIndex: marker.indexBefore ?? null } : {}),
    });
  } catch (error) {
    if (error instanceof GitIsolatedCommitError) {
      return {
        ok: false,
        kind: CONFLICT_REASONS.has(error.reason) ? 'conflict' : 'git',
        detail: error.detail,
        path: marker.path,
        reason: error.reason,
      };
    }
    return {
      ok: false,
      kind: 'git',
      detail: error instanceof Error ? error.message : String(error),
      path: marker.path,
      reason: null,
    };
  }

  await clearPendingHistory(root);
  return { ok: true, healed: true, marker };
}
