/**
 * 迁移的内部共享层（ADR-0079）：类型、错误、manifest 读写与盘面裁决。
 *
 * 从 migration.ts 拆出的原因：apply（migration.ts）与迁移历史记录/检查/重试
 * （migration-history.ts）共用同一批 manifest 形状与裁决函数，而包内不允许
 * 出现循环引用。本文件不是公共出口——`index.ts` 只经由 migration.ts /
 * migration-history.ts 点名导出。
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, sep } from 'node:path';

import { writeTextAtomic, errorMessage } from './atomic.js';
import { stableJson } from './canonical.js';
import { migrationDirPath, migrationManifestPath, txnDirPath } from './paths.js';

export type ProjectMigrationErrorReason =
  | 'confirmation-required'
  | 'conflict'
  | 'mixed-version'
  | 'not-found'
  | 'transaction'
  | 'edit-conflict';

/** 第三种编辑（既非 preimage 也非 next）的单条冲突记录（ADR-0079 / Q07 冲突-A）。 */
export interface MigrationEditConflict {
  readonly relativePath: string;
  /** 盘面实际指纹；文件不存在时为 null。source 与 next 之外才算冲突，无需再标注哪一侧。 */
  readonly actualSha256: string | null;
}

export class ProjectMigrationError extends Error {
  readonly path: string;
  readonly reason: ProjectMigrationErrorReason;
  readonly detail: string;
  /** reason 为 'edit-conflict' 时携带完整冲突集合（全量预检后一次性给出）。 */
  readonly conflicts?: readonly MigrationEditConflict[] | undefined;

  constructor(
    path: string,
    reason: ProjectMigrationErrorReason,
    detail: string,
    conflicts?: readonly MigrationEditConflict[],
  ) {
    super(`project migration ${reason}: ${path}${detail === '' ? '' : ` (${detail})`}`);
    this.name = 'ProjectMigrationError';
    this.path = path;
    this.reason = reason;
    this.detail = detail;
    this.conflicts = conflicts;
  }
}

export interface MigrationFileRecord {
  relativePath: string;
  sourceSha256: string;
  nextSha256: string;
  preimagePath: string;
}

export interface TransactionManifest {
  schemaVersion: 1;
  migrationId: string;
  status: 'prepared' | 'writing' | 'committed' | 'failed' | 'recovered';
  files: MigrationFileRecord[];
  error?: string;
  /**
   * 前像基目录（ADR-0079）：'migrations' = 前像在 `migrations/<id>/preimage/`（新格式，
   * 随用户项目 Git 历史保留）；缺省 = 旧格式，前像在 `.txn/<id>/` 下的相对路径。
   */
  preimageBase?: 'migrations';
}

export interface CommittedMigrationManifest {
  schemaVersion: 1;
  migrationId: string;
  from: 1;
  to: 2;
  status: 'applied';
  files: MigrationFileRecord[];
  summary: {
    pageCount: number;
    moduleCount: number;
    legacyBodyCount: number;
    legacyLayoutCount: number;
  };
}

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

export function pagePathFromRelative(root: string, path: string): string {
  return join(root, ...path.split('/'));
}

export function transactionManifestPath(root: string, migrationId: string): string {
  return join(txnDirPath(root), migrationId, 'manifest.json');
}

export async function writeTransactionManifest(
  root: string,
  manifest: TransactionManifest,
): Promise<void> {
  await writeTextAtomic(transactionManifestPath(root, manifest.migrationId), stableJson(manifest));
}

/** 前像基目录：新格式在 `migrations/<id>/`，旧格式在 `.txn/<id>/`（ADR-0079 兼容）。 */
export function preimageBaseDir(
  root: string,
  migrationId: string,
  manifest: {
    preimageBase?: 'migrations';
  },
): string {
  return manifest.preimageBase === 'migrations'
    ? migrationDirPath(root, migrationId)
    : join(txnDirPath(root), migrationId);
}

export async function readTransactionManifest(
  root: string,
  migrationId: string,
): Promise<TransactionManifest> {
  const path = transactionManifestPath(root, migrationId);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    throw new ProjectMigrationError(path, 'not-found', errorMessage(error));
  }
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/u, ''));
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw new Error('manifest must be object');
    const manifest = value as Partial<TransactionManifest>;
    if (
      manifest.schemaVersion !== 1 ||
      manifest.migrationId !== migrationId ||
      !Array.isArray(manifest.files)
    ) {
      throw new Error('invalid transaction manifest');
    }
    if (manifest.preimageBase !== undefined && manifest.preimageBase !== 'migrations') {
      throw new Error('invalid preimageBase');
    }
    return manifest as TransactionManifest;
  } catch (error) {
    throw new ProjectMigrationError(path, 'transaction', errorMessage(error));
  }
}

export async function restorePreimage(
  root: string,
  migrationId: string,
  manifest: TransactionManifest,
): Promise<void> {
  const base = preimageBaseDir(root, migrationId, manifest);
  for (const file of [...manifest.files].reverse()) {
    const preimage = join(base, file.preimagePath);
    const source = await readFile(preimage, 'utf8');
    await writeTextAtomic(pagePathFromRelative(root, file.relativePath), source);
  }
}

/**
 * 审计文件项的最小结构校验：任何缺失、空值或字段类型错误都让整份审计视为不可信，
 * 不得让后续逐项比较抛出裸 TypeError（G08 返修：malformed manifest 边界）。
 */
function isWellFormedMigrationFileRecord(item: unknown): boolean {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return false;
  const record = item as Partial<MigrationFileRecord>;
  return (
    typeof record.relativePath === 'string' &&
    typeof record.sourceSha256 === 'string' &&
    typeof record.nextSha256 === 'string' &&
    typeof record.preimagePath === 'string'
  );
}

/**
 * 读已落盘的迁移审计记录；文件缺失、解析失败、id 不匹配、状态不是 applied，或 files
 * 里任何一项不是结构完好的文件记录，一律视为未落（审计不可信即不作为提交依据）。
 * 这是提交判定的第一依据。
 */
export async function readAppliedAuditManifest(
  root: string,
  migrationId: string,
): Promise<CommittedMigrationManifest | null> {
  let text: string;
  try {
    text = await readFile(migrationManifestPath(root, migrationId), 'utf8');
  } catch {
    return null;
  }
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/u, ''));
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const manifest = value as Partial<CommittedMigrationManifest>;
    if (
      manifest.schemaVersion !== 1 ||
      manifest.migrationId !== migrationId ||
      manifest.status !== 'applied' ||
      !Array.isArray(manifest.files) ||
      !manifest.files.every(isWellFormedMigrationFileRecord)
    ) {
      return null;
    }
    return manifest as CommittedMigrationManifest;
  } catch {
    return null;
  }
}

/** 审计记录与事务记录的逐文件指纹必须一致，才允许以审计为提交依据。 */
export function auditFilesMatchTxn(
  audit: CommittedMigrationManifest,
  txn: TransactionManifest,
): boolean {
  if (audit.files.length !== txn.files.length) return false;
  return audit.files.every((auditFile, index) => {
    const txnFile = txn.files[index];
    if (txnFile === undefined) return false;
    return (
      auditFile.relativePath === txnFile.relativePath &&
      auditFile.sourceSha256 === txnFile.sourceSha256 &&
      auditFile.nextSha256 === txnFile.nextSha256 &&
      auditFile.preimagePath === txnFile.preimagePath
    );
  });
}

/**
 * 盘面裁决：事务清单里每个文件的当前内容指纹是否全部等于迁移后版本。任何文件缺失、
 * 仍为 v1、或被改动过（指纹对不上两侧）都返回 false——提交判定必须落在真实盘面上，
 * 不能只看记录说了什么。
 */
export async function diskStateIsAllNext(
  root: string,
  manifest: TransactionManifest,
): Promise<boolean> {
  for (const file of manifest.files) {
    let current: string;
    try {
      current = await readFile(pagePathFromRelative(root, file.relativePath), 'utf8');
    } catch {
      return false;
    }
    if (sha256(current) !== file.nextSha256) return false;
  }
  return true;
}

/**
 * 第三种编辑的全量预检（ADR-0079 / Q07 冲突-A）：逐文件核对当前指纹是否为 source
 * 或 next；**全部**文件核对完后一次性返回冲突集合（不边检边覆盖）。
 */
export async function collectThirdPartyEdits(
  root: string,
  manifest: TransactionManifest,
): Promise<MigrationEditConflict[]> {
  const conflicts: MigrationEditConflict[] = [];
  for (const file of manifest.files) {
    const current = await readFile(pagePathFromRelative(root, file.relativePath), 'utf8').catch(
      () => null,
    );
    if (current === null) {
      conflicts.push({ relativePath: file.relativePath, actualSha256: null });
      continue;
    }
    const actual = sha256(current);
    if (actual !== file.sourceSha256 && actual !== file.nextSha256) {
      conflicts.push({ relativePath: file.relativePath, actualSha256: actual });
    }
  }
  return conflicts;
}

/**
 * 专属提交应纳入的 Git 路径集合（ADR-0079 / Q06-A）：受影响的项目文件、页面与
 * `migrations/<id>/` 材料（审计 manifest + 前像）。不含照片与无关文件。
 */
export function migrationGitPaths(audit: CommittedMigrationManifest): string[] {
  const paths = audit.files.map((file) => toPosix(file.relativePath));
  paths.push(toPosix(`migrations/${audit.migrationId}/manifest.json`));
  for (const file of audit.files) {
    paths.push(toPosix(`migrations/${audit.migrationId}/${file.preimagePath}`));
  }
  return [...new Set(paths)].sort();
}

/**
 * 专属提交信息（skill-commands.md §7：不含时间戳与 UUID；migrationId 经提交树内的
 * `migrations/<id>/manifest.json` 绑定，不进提交信息）。
 */
export function formatMigrationCommitMessage(audit: CommittedMigrationManifest): string {
  const projectFile = audit.files.find((file) => file.relativePath === 'project.json');
  const lines = [
    `psb migrate: v1 -> v2 (${String(audit.files.length)} files)`,
    '',
    `- files: ${String(audit.files.length)}`,
    `- project: ${(projectFile?.sourceSha256 ?? '').slice(0, 16)}`,
  ];
  return lines.join('\n');
}

// —— 迁移历史的注入接口与状态（ADR-0079）：apps 层用 git-service 原语实现 ——
// 放在本文件是为了 migration.ts 与 migration-history.ts 共享同一组类型且无环。

/**
 * git 能力注入接口（与领域无关的三件事：读暂存、隔离提交、按 blob 找提交）。
 * 实现方不得修改用户的全局/本地 Git 配置，不得清掉或夹带用户既有暂存；
 * 项目根本身不是 Git 仓时按「无仓库」处理，绝不向上发现外层仓。
 */
export interface MigrationHistoryAdapter {
  /** 用户真实 index 的暂存路径集合（posix 相对路径）。 */
  stagedPaths(): Promise<readonly string[]>;
  /**
   * 在当前 HEAD 之上创建只含 `paths` 的提交并移动 HEAD；实现必须使用隔离 index，
   * 保证用户既有暂存保持不变。失败抛错（reason 可读）。
   */
  commitPaths(input: {
    message: string;
    paths: readonly string[];
    indexFile: string;
  }): Promise<{ commitId: string; parentHead: string; changedPaths: readonly string[] }>;
  /**
   * 仓库历史里是否存在树中 `path` 的内容与 expectedText 逐字节一致的提交；
   * 项目不是 Git 仓库时返回 `unavailable`。
   */
  findRecordedCommit(input: {
    path: string;
    expectedText: string;
  }): Promise<
    { kind: 'found'; commitId: string } | { kind: 'not-found' } | { kind: 'unavailable' }
  >;
}

/** 历史记录失败的具体原因（不新增诊断 code，经结果信封如实承载）。 */
export type MigrationHistoryPendingReason =
  | 'staged-conflict'
  | 'index-lock'
  | 'head-moved'
  | 'identity-missing'
  | 'disk-changed'
  | 'git-failed';

export type MigrationHistoryStatus =
  | { readonly status: 'recorded'; readonly commitId: string }
  | {
      readonly status: 'pending';
      readonly reason: MigrationHistoryPendingReason;
      readonly detail: string;
      readonly conflictPaths?: readonly string[];
    }
  | { readonly status: 'unavailable'; readonly reason: 'no-repository'; readonly detail: string };

export interface MigrationRecoverOptions {
  /** 专属迁移历史记录的 git 能力注入（ADR-0079）；缺省＝只做事务收尾。 */
  readonly history?: MigrationHistoryAdapter;
}

export interface MigrationRecoverResult {
  status: 'recovered' | 'already-committed';
  migrationId: string;
  /** 历史补记结果（仅注入 history 能力且审计可信时出现）。 */
  history?: MigrationHistoryStatus;
}
