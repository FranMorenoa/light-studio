/**
 * 迁移历史的检查、记录与幂等重试（ADR-0079 / D-229，Q06-A / Q07-A）。
 *
 * 本包分层只到 L0（packages.md §3），不能依赖 `@psb/git-service`——专属提交的
 * git 能力经 `MigrationHistoryAdapter` 注入：apps 层（Studio）用 git-service 的
 * 隔离提交原语实现这个接口后传入。没有注入适配器时，apply/recover 只做盘面与
 * 审计收尾，`history` 字段缺省（行为与既有测试完全兼容）。
 *
 * 「Git 已记录」的权威判定是仓库历史本身（`git log` 命中树内与盘面逐字节一致的
 * 审计文件），`.txn/<id>/git-result.json` 只是缓存展示。
 */
import { readFile, readdir } from 'node:fs/promises';

import { errorMessage, writeTextAtomic } from './atomic.js';
import { stableJson } from './canonical.js';
import { withProjectLock } from './lock.js';
import {
  auditFilesMatchTxn,
  collectThirdPartyEdits,
  diskStateIsAllNext,
  formatMigrationCommitMessage,
  migrationGitPaths,
  pagePathFromRelative,
  ProjectMigrationError,
  readAppliedAuditManifest,
  readTransactionManifest,
  restorePreimage,
  toPosix,
  writeTransactionManifest,
} from './migration-internal.js';
import {
  migrationManifestPath,
  migrationsDirPath,
  txnDirPath,
  txnGitIndexPath,
  txnGitResultPath,
} from './paths.js';
import type {
  CommittedMigrationManifest,
  MigrationEditConflict,
  MigrationHistoryAdapter,
  MigrationHistoryStatus,
  MigrationRecoverOptions,
  MigrationRecoverResult,
  TransactionManifest,
} from './migration-internal.js';
import type { LockContext, Result } from './types.js';

export type {
  MigrationHistoryAdapter,
  MigrationHistoryPendingReason,
  MigrationHistoryStatus,
  MigrationRecoverOptions,
  MigrationRecoverResult,
} from './migration-internal.js';

interface GitResultCache {
  schemaVersion: 1;
  migrationId: string;
  commitId: string;
  parentHead: string;
  paths: readonly string[];
}

async function readGitResultCache(root: string, migrationId: string): Promise<string | null> {
  try {
    const text = await readFile(txnGitResultPath(root, migrationId), 'utf8');
    const value = JSON.parse(text.replace(/^\uFEFF/u, '')) as Partial<GitResultCache>;
    if (
      value.schemaVersion === 1 &&
      value.migrationId === migrationId &&
      typeof value.commitId === 'string'
    ) {
      return value.commitId;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeGitResultCache(
  root: string,
  migrationId: string,
  commitId: string,
  parentHead: string,
  paths: readonly string[],
): Promise<void> {
  const cache: GitResultCache = { schemaVersion: 1, migrationId, commitId, parentHead, paths };
  try {
    await writeTextAtomic(txnGitResultPath(root, migrationId), stableJson(cache));
  } catch {
    // 缓存写失败不影响正确性：权威判定在仓库历史本身（W9 窗口）。
  }
}

/**
 * 为一份已落盘（applied）的审计记录专属提交。幂等：先查 Git（已记录就不再提交），
 * 再做同路径暂存预检，最后隔离提交。**任何失败都返回状态，不抛错**——盘面与审计
 * 已完成（G08 提交点之后），历史失败不得假报完整成功，也不得拖垮迁移结果。
 */
export async function recordMigrationHistory(
  root: string,
  audit: CommittedMigrationManifest,
  adapter: MigrationHistoryAdapter,
): Promise<MigrationHistoryStatus> {
  const auditPath = toPosix(`migrations/${audit.migrationId}/manifest.json`);
  let auditText: string;
  try {
    auditText = await readFile(migrationManifestPath(root, audit.migrationId), 'utf8');
  } catch (error) {
    return {
      status: 'pending',
      reason: 'git-failed',
      detail: `audit manifest unreadable: ${errorMessage(error)}`,
    };
  }

  // 幂等判定（权威：仓库历史本身）。
  const recorded = await adapter.findRecordedCommit({ path: auditPath, expectedText: auditText });
  if (recorded.kind === 'found') {
    await writeGitResultCache(
      root,
      audit.migrationId,
      recorded.commitId,
      '',
      migrationGitPaths(audit),
    );
    return { status: 'recorded', commitId: recorded.commitId };
  }
  if (recorded.kind === 'unavailable') {
    return {
      status: 'unavailable',
      reason: 'no-repository',
      detail: 'the project directory is not a git repository',
    };
  }

  // 同路径暂存预检：用户的既有暂存与迁移路径重叠时拒绝（列出的路径，现场保留）。
  const paths = migrationGitPaths(audit);
  let staged: readonly string[];
  try {
    staged = await adapter.stagedPaths();
  } catch (error) {
    return { status: 'pending', reason: 'git-failed', detail: errorMessage(error) };
  }
  const conflictPaths = staged.filter((path) => paths.includes(path));
  if (conflictPaths.length > 0) {
    return {
      status: 'pending',
      reason: 'staged-conflict',
      detail: 'user has staged entries on migration paths; resolve them and retry',
      conflictPaths,
    };
  }

  try {
    const result = await adapter.commitPaths({
      message: formatMigrationCommitMessage(audit),
      paths,
      indexFile: txnGitIndexPath(root, audit.migrationId),
    });
    await writeGitResultCache(
      root,
      audit.migrationId,
      result.commitId,
      result.parentHead,
      result.changedPaths,
    );
    return { status: 'recorded', commitId: result.commitId };
  } catch (error) {
    return mapCommitError(error);
  }
}

function mapCommitError(error: unknown): MigrationHistoryStatus {
  const message = errorMessage(error);
  const reason = (error as { reason?: string }).reason;
  switch (reason) {
    case 'identity-missing':
      return {
        status: 'pending',
        reason: 'identity-missing',
        detail: 'git identity (user.name / user.email) is not configured; configure it and retry',
      };
    case 'head-moved':
      return {
        status: 'pending',
        reason: 'head-moved',
        detail:
          'HEAD moved externally during the dedicated commit; retry records on top of the new HEAD',
      };
    case 'index-lock':
      return { status: 'pending', reason: 'index-lock', detail: message };
    case 'no-repository':
      return {
        status: 'unavailable',
        reason: 'no-repository',
        detail: 'the project directory is not a git repository',
      };
    case 'unborn-head':
      return {
        status: 'unavailable',
        reason: 'no-repository',
        detail: 'the repository has no commits yet; create an initial commit and retry',
      };
    default:
      return { status: 'pending', reason: 'git-failed', detail: message };
  }
}

// —— 只读检查（Q07 入口-A：零写入、零锁、不创建目录） ——

export interface MigrationInspectionEntry {
  readonly migrationId: string;
  /** 审计记录（migrations/<id>/manifest.json）是否为结构可信的 applied。 */
  readonly auditApplied: boolean;
  /** 事务记录（.txn/<id>/manifest.json）状态；目录不存在时为 null。 */
  readonly txnStatus:
    'prepared' | 'writing' | 'committed' | 'failed' | 'recovered' | 'invalid' | null;
  /** 盘面裁决（按事务清单；无事务清单时为 null）。 */
  readonly disk: 'all-next' | 'not-all-next' | 'third-party' | null;
  /** 第三种编辑冲突集合（disk = 'third-party' 时非空）。 */
  readonly conflicts: readonly MigrationEditConflict[];
  readonly history:
    | MigrationHistoryStatus
    | { readonly status: 'unknown'; readonly detail: 'history adapter not provided' };
  readonly verdict:
    | 'complete'
    | 'incomplete'
    | 'conflict'
    | 'history-pending'
    | 'history-unavailable'
    /** 事务已收尾（recovered/failed）且没有可信审计：无可动作的现场。 */
    | 'settled';
}

export interface MigrationInspection {
  readonly migrations: readonly MigrationInspectionEntry[];
}

function isTxnStatus(value: unknown): value is TransactionManifest['status'] {
  return (
    value === 'prepared' ||
    value === 'writing' ||
    value === 'committed' ||
    value === 'failed' ||
    value === 'recovered'
  );
}

/** 单个迁移的只读检查；读不到的记录如实标注，不写任何东西。 */
async function inspectOne(
  root: string,
  migrationId: string,
  adapter: MigrationHistoryAdapter | undefined,
): Promise<MigrationInspectionEntry> {
  const audit = await readAppliedAuditManifest(root, migrationId);
  const auditApplied = audit !== null;

  let txnStatus: MigrationInspectionEntry['txnStatus'] = null;
  let txn: TransactionManifest | null;
  try {
    txn = await readTransactionManifest(root, migrationId);
    txnStatus = isTxnStatus(txn.status) ? txn.status : 'invalid';
  } catch {
    txn = null; // 没有事务记录（旧迁移或从未开始）。
  }

  let disk: MigrationInspectionEntry['disk'] = null;
  let conflicts: readonly MigrationEditConflict[] = [];
  if (txn !== null) {
    conflicts = await collectThirdPartyEdits(root, txn);
    if (conflicts.length > 0) {
      disk = 'third-party';
    } else {
      disk = (await diskStateIsAllNext(root, txn)) ? 'all-next' : 'not-all-next';
    }
  }

  let history: MigrationInspectionEntry['history'] = {
    status: 'unknown',
    detail: 'history adapter not provided',
  };
  if (adapter !== undefined && auditApplied) {
    const cache = await readGitResultCache(root, migrationId);
    const auditText = await readFile(migrationManifestPath(root, migrationId), 'utf8').catch(
      () => null,
    );
    if (auditText === null) {
      history = { status: 'pending', reason: 'git-failed', detail: 'audit manifest unreadable' };
    } else {
      const recorded = await adapter.findRecordedCommit({
        path: toPosix(`migrations/${migrationId}/manifest.json`),
        expectedText: auditText,
      });
      history =
        recorded.kind === 'found'
          ? { status: 'recorded', commitId: recorded.commitId }
          : recorded.kind === 'unavailable'
            ? {
                status: 'unavailable',
                reason: 'no-repository',
                detail: 'the project directory is not a git repository',
              }
            : cache !== null
              ? {
                  status: 'pending',
                  reason: 'head-moved',
                  detail: 'a previous commit attempt left no matching history; retry',
                }
              : {
                  status: 'pending',
                  reason: 'git-failed',
                  detail: 'not yet recorded in git history',
                };
    }
  }

  let verdict: MigrationInspectionEntry['verdict'];
  if (
    auditApplied &&
    (txnStatus === null || txnStatus === 'committed') &&
    history.status === 'recorded'
  ) {
    verdict = 'complete';
  } else if (disk === 'third-party') {
    verdict = 'conflict';
  } else if (auditApplied && (txnStatus === null || txnStatus === 'committed')) {
    verdict = history.status === 'unavailable' ? 'history-unavailable' : 'history-pending';
  } else if (auditApplied && (txnStatus === 'prepared' || txnStatus === 'writing')) {
    // G08 窗口：审计已落但事务未收尾——盘面 all-next 可安全收尾，否则按未完成回滚。
    verdict = disk === 'all-next' ? 'history-pending' : 'incomplete';
  } else if (!auditApplied && (txnStatus === 'recovered' || txnStatus === 'failed')) {
    // 已收尾的未完成迁移（回滚完成/失败后已恢复）：无可动作，不算待处理。
    verdict = 'settled';
  } else {
    verdict = 'incomplete';
  }

  return { migrationId, auditApplied, txnStatus, disk, conflicts, history, verdict };
}

/** 扫描 migrations/ 与 .txn/ 下的迁移现场。只读：不取锁、不创建目录、不写盘。 */
export async function inspectProjectMigrations(
  root: string,
  adapter?: MigrationHistoryAdapter,
): Promise<Result<MigrationInspection>> {
  const ids = new Set<string>();
  for (const base of [migrationsDirPath(root), txnDirPath(root)]) {
    let entries;
    try {
      entries = await readdir(base, { withFileTypes: true });
    } catch {
      continue; // 目录不存在＝没有现场（不创建）。
    }
    for (const entry of entries) {
      if (entry.isDirectory()) ids.add(entry.name);
    }
  }
  const migrations: MigrationInspectionEntry[] = [];
  for (const migrationId of [...ids].sort()) {
    migrations.push(await inspectOne(root, migrationId, adapter));
  }
  return { ok: true, value: { migrations } };
}

// —— 显式恢复与历史重试（锁内；Q07-A）——

/**
 * 盘面守卫下的历史补记：只有盘面仍在迁移后版本时才补专属提交——用户迁移后的
 * 新编辑绝不夹带进专属提交（那只属于用户自己的历史）；此时如实在 `pending /
 * disk-changed` 里给出处理途径（用户自行提交编辑，`migrations/` 审计保留可手动纳管）。
 */
async function recordHistoryWithDiskGuard(
  root: string,
  audit: CommittedMigrationManifest,
  adapter: MigrationHistoryAdapter,
): Promise<MigrationHistoryStatus> {
  const diskManifest: TransactionManifest = {
    schemaVersion: 1,
    migrationId: audit.migrationId,
    status: 'committed',
    files: audit.files,
  };
  if (!(await diskStateIsAllNext(root, diskManifest))) {
    return {
      status: 'pending',
      reason: 'disk-changed',
      detail:
        'disk no longer matches the migrated version; commit your own edits, then the migration audit under migrations/ can be included by your own commit',
    };
  }
  return recordMigrationHistory(root, audit, adapter);
}

/**
 * 显式恢复一个迁移现场（完整语义，ADR-0079 / Q07-A）。
 *
 * 与 `recoverProjectMigration`（纯事务收尾，G08 既有语义）的差别：
 * - 事务记录缺失/不可读时，只要审计可信就按「事务已收尾」处理（历史重试可达）；
 * - 收尾后带历史补记（盘面守卫 + 幂等），失败如实分层，不假报完整成功。
 * 真正写前在产品锁内重读复核；第三种编辑在全量预检后整体阻断。
 */
export async function recoverMigrationWithHistory(
  root: string,
  migrationId: string,
  context: LockContext,
  options: MigrationRecoverOptions = {},
): Promise<Result<MigrationRecoverResult>> {
  return withProjectLock(root, context, async () => {
    const txn = await readTransactionManifest(root, migrationId).catch(() => null);
    const audit = await readAppliedAuditManifest(root, migrationId);
    if (txn === null && audit === null) {
      throw new ProjectMigrationError(
        migrationManifestPath(root, migrationId),
        'not-found',
        'no trusted audit manifest and no transaction record for this migration',
      );
    }
    const recordHistory = async (): Promise<MigrationHistoryStatus | undefined> => {
      if (options.history === undefined || audit === null) return undefined;
      return await recordHistoryWithDiskGuard(root, audit, options.history);
    };

    // 未完成事务（prepared/writing）：G08 裁决 + 第三种编辑全量预检。
    if (txn !== null && (txn.status === 'prepared' || txn.status === 'writing')) {
      if (
        audit !== null &&
        auditFilesMatchTxn(audit, txn) &&
        (await diskStateIsAllNext(root, txn))
      ) {
        txn.status = 'committed';
        await writeTransactionManifest(root, txn);
        const history = await recordHistory();
        return {
          status: 'already-committed',
          migrationId,
          ...(history === undefined ? {} : { history }),
        };
      }
      const conflicts = await collectThirdPartyEdits(root, txn);
      if (conflicts.length > 0) {
        throw new ProjectMigrationError(
          pagePathFromRelative(root, txn.files[0]?.relativePath ?? 'project.json'),
          'edit-conflict',
          'third-party edits block recovery; resolve the listed files and retry',
          conflicts,
        );
      }
      await restorePreimage(root, migrationId, txn);
      txn.status = 'recovered';
      await writeTransactionManifest(root, txn);
      return { status: 'recovered', migrationId };
    }

    // 事务已收尾（committed / failed / recovered）或事务记录缺失但审计可信。
    if (txn !== null && (txn.status === 'failed' || txn.status === 'recovered')) {
      return { status: 'recovered', migrationId };
    }
    const history = await recordHistory();
    return {
      status: 'already-committed',
      migrationId,
      ...(history === undefined ? {} : { history }),
    };
  });
}

/**
 * 幂等重试一个已 applied 迁移的历史记录（Q06-A 重试途径）。
 * 锁内复核：审计可信 + 盘面仍全 next 才动手；已记录就直接返回，不重复提交。
 * 历史记录失败不抛错——返回 `status: 'failed'` 并携带结构化 history 状态，
 * 让调用方（Studio）按既有信封如实呈现重试途径。
 */
export async function retryMigrationHistory(
  root: string,
  migrationId: string,
  context: LockContext,
  adapter: MigrationHistoryAdapter,
): Promise<
  Result<{
    status: 'recorded' | 'already-recorded' | 'failed';
    migrationId: string;
    commitId?: string;
    history?: MigrationHistoryStatus;
  }>
> {
  return withProjectLock(root, context, async () => {
    const audit = await readAppliedAuditManifest(root, migrationId);
    if (audit === null) {
      throw new ProjectMigrationError(
        migrationManifestPath(root, migrationId),
        'not-found',
        'no trusted applied audit manifest for this migration',
      );
    }
    const txn = await readTransactionManifest(root, migrationId).catch(() => null);
    if (txn !== null && !(await diskStateIsAllNext(root, txn))) {
      const conflicts = await collectThirdPartyEdits(root, txn);
      if (conflicts.length > 0) {
        throw new ProjectMigrationError(
          pagePathFromRelative(root, conflicts[0]?.relativePath ?? 'project.json'),
          'edit-conflict',
          'disk no longer matches the migrated state',
          conflicts,
        );
      }
      throw new ProjectMigrationError(
        pagePathFromRelative(root, 'project.json'),
        'conflict',
        'disk no longer matches the migrated state (not all files are at the migrated version)',
      );
    }
    const recorded = await adapter.findRecordedCommit({
      path: toPosix(`migrations/${migrationId}/manifest.json`),
      expectedText: await readFile(migrationManifestPath(root, migrationId), 'utf8'),
    });
    if (recorded.kind === 'found') {
      return { status: 'already-recorded', migrationId, commitId: recorded.commitId };
    }
    const history = await recordMigrationHistory(root, audit, adapter);
    if (history.status !== 'recorded') {
      return { status: 'failed', migrationId, history };
    }
    return { status: 'recorded', migrationId, commitId: history.commitId };
  });
}
