import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';

import {
  GitIsolatedCommitError,
  gitCommitPathsIsolated,
  gitFindRecordedCommit,
  gitStatus,
} from '@psb/git-service';
import {
  applyProjectMigration,
  inspectProjectMigrations,
  planProjectMigration,
  ProjectMigrationError,
  recoverMigrationWithHistory,
  type MigrationHistoryAdapter,
  type MigrationHistoryStatus,
  type MigrationInspection,
  type MigrationRecoverResult,
  type ProjectMigrationPlan,
} from '@psb/project-io';
import type { Diagnostic } from '@psb/core-schema';
import { failureOf, ioFailure, preconditionFailure } from './state.js';
import type { StudioFailure } from './types.js';

type Result<T> = { readonly ok: true; readonly value: T } | StudioFailure;

/** project-io 的 Result 失败半边（如 git.lock_conflict）→ 信封；锁冲突走 locked 载荷。 */
function libraryFailure(diagnostics: readonly Diagnostic[]): StudioFailure {
  const isLockConflict = diagnostics.some((item) => item.code === 'git.lock_conflict');
  if (!isLockConflict) {
    return failureOf({ errorKind: 'diagnostics', diagnostics });
  }
  return failureOf({ errorKind: 'locked', lock: null, lockReadable: false });
}

/** 迁移编辑冲突的诊断 code（ADR-0079 登记；diagnostics.md §6）。 */
export const MIGRATION_EDIT_CONFLICT_CODE = 'migration.edit_conflict';

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

/**
 * git 能力注入（ADR-0079 / D-229）：用 `@psb/git-service` 的隔离提交原语实现
 * project-io 的 `MigrationHistoryAdapter`。项目根本身不是 Git 仓时一律按
 * 「无仓库」处理——绝不向上发现外层仓、不代替用户建仓、不读写任何 Git 配置。
 */
export function createMigrationHistoryAdapter(root: string): MigrationHistoryAdapter {
  const hasLocalGit = () => existsSync(join(root, '.git'));
  return {
    async stagedPaths() {
      if (!hasLocalGit()) throw new GitIsolatedCommitError('no-repository', root);
      const status = await gitStatus(root);
      if (!status.ok) throw new GitIsolatedCommitError('git-failed', 'git status failed');
      return status.value.staged.map(toPosix);
    },
    async commitPaths(input) {
      if (!hasLocalGit()) throw new GitIsolatedCommitError('no-repository', root);
      const result = await gitCommitPathsIsolated(root, {
        message: input.message,
        paths: input.paths,
        indexFile: input.indexFile,
      });
      return {
        commitId: result.commitId,
        parentHead: result.parentHead,
        changedPaths: result.changedPaths,
      };
    },
    async findRecordedCommit(input) {
      if (!hasLocalGit()) return { kind: 'unavailable' };
      const found = await gitFindRecordedCommit(root, input);
      if (found.kind === 'found') return { kind: 'found', commitId: found.commitId };
      if (found.kind === 'not-found') return { kind: 'not-found' };
      return { kind: 'unavailable' };
    },
  };
}

/** 第三种编辑冲突 → `migration.edit_conflict` 诊断集合 + 结构化 value（不拼成品句子）。 */
function editConflictFailure(migrationId: string, error: ProjectMigrationError): StudioFailure {
  const conflicts = error.conflicts ?? [];
  const diagnostics: Diagnostic[] = conflicts.map((conflict) => ({
    code: MIGRATION_EDIT_CONFLICT_CODE,
    severity: 'error',
    params: {
      migrationId,
      actualSha256: conflict.actualSha256 ?? 'missing',
    },
    target:
      conflict.relativePath === 'project.json'
        ? { kind: 'project', id: 'project.json' }
        : conflict.relativePath.startsWith('content/pages/')
          ? {
              kind: 'page',
              id: conflict.relativePath.slice('content/pages/'.length).replace(/\.md$/u, ''),
            }
          : { kind: 'project', id: conflict.relativePath },
  }));
  return failureOf({
    errorKind: 'diagnostics',
    diagnostics,
    value: { migrationId, conflicts },
  });
}

function migrationErrorFailure(migrationId: string, error: unknown): StudioFailure {
  if (error instanceof ProjectMigrationError) {
    if (error.reason === 'edit-conflict') return editConflictFailure(migrationId, error);
    return preconditionFailure('invalid-state', error.path);
  }
  return ioFailure(error);
}

export class StudioMigration {
  private pending: { root: string; plan: ProjectMigrationPlan } | null = null;

  clear(): void {
    this.pending = null;
  }

  async plan(root: string | null): Promise<Result<unknown>> {
    if (root === null) return preconditionFailure('not-a-project');
    try {
      const planned = await planProjectMigration(root);
      if (!planned.ok)
        return failureOf({ errorKind: 'diagnostics', diagnostics: planned.diagnostics });
      const result = planned.value;
      if (result.status === 'already-v2') return { ok: true, value: { status: 'already-v2' } };
      this.pending = { root, plan: result.plan };
      return {
        ok: true,
        value: {
          status: 'planned',
          planId: result.plan.migrationId,
          summary: result.plan.summary,
          requiresLegacyStyleFamilyReview: true,
        },
      };
    } catch (error) {
      return ioFailure(error);
    }
  }

  async apply(root: string | null, planId: string, appVersion: string): Promise<Result<unknown>> {
    const pending = this.pending;
    if (
      root === null ||
      pending === null ||
      root !== pending.root ||
      pending.plan.migrationId !== planId
    )
      return preconditionFailure('invalid-state');
    try {
      const result = await applyProjectMigration(
        root,
        pending.plan,
        { appVersion },
        {
          confirm: true,
          allowLegacyStyleFamily: true,
          history: createMigrationHistoryAdapter(root),
        },
      );
      if (!result.ok) return libraryFailure(result.diagnostics);
      this.pending = null;
      return {
        ok: true,
        value: {
          status: 'applied',
          migrationId: result.value.migrationId,
          ...(result.value.history === undefined ? {} : { history: result.value.history }),
        },
      };
    } catch (error) {
      return migrationErrorFailure(planId, error);
    }
  }

  /** 只读检测（Q07 入口-A）：零写入、零锁、不创建目录。 */
  async inspect(root: string | null): Promise<Result<MigrationInspection>> {
    if (root === null) return preconditionFailure('not-a-project');
    try {
      const result = await inspectProjectMigrations(root, createMigrationHistoryAdapter(root));
      if (!result.ok) return libraryFailure(result.diagnostics);
      return { ok: true, value: result.value };
    } catch (error) {
      return ioFailure(error);
    }
  }

  /** 显式恢复 / 历史重试（Q07-A）：服务端二次校验在产品锁内进行，confirm 必须 true。 */
  async recover(
    root: string | null,
    migrationId: string,
    confirm: boolean,
    appVersion: string,
  ): Promise<Result<MigrationRecoverResult>> {
    if (root === null) return preconditionFailure('not-a-project');
    if (confirm !== true) return preconditionFailure('invalid-state', 'migrations');
    try {
      const result = await recoverMigrationWithHistory(
        root,
        migrationId,
        { appVersion },
        { history: createMigrationHistoryAdapter(root) },
      );
      if (!result.ok) return libraryFailure(result.diagnostics);
      return { ok: true, value: result.value };
    } catch (error) {
      return migrationErrorFailure(migrationId, error);
    }
  }
}

export type { MigrationHistoryStatus };
