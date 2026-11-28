/**
 * v1 -> v2 migration planning and the recoverable, lock-protected apply path.
 *
 * The migration intentionally produces system legacy blocks. It does not guess
 * a production design block or silently turn an old preset into an approved
 * style-family resource.
 *
 * ADR-0079（W16 S7 P3 / Q05-A、Q06-A、Q07 冲突-A）：
 * - 前像真实落在 `migrations/<id>/preimage/`（随用户项目 Git 历史保留，不含照片字节）；
 *   事务 manifest 以 `preimageBase: 'migrations'` 标注新格式，缺省仍按旧格式读
 *   `.txn/<id>/`（存量现场兼容，不开放混合盘面写入）。
 * - 审计落盘（既有 G08 提交点）后在产品锁内自动生成专属 Git 提交；历史记录失败
 *   不回滚盘面、不假报完整成功，经 `history` 字段如实分层。
 * - 恢复覆盖前对事务清单全量预检第三种编辑，收集全部冲突后整体阻断。
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { PageV2Schema, ProjectV2Schema, type PageV2, type ProjectV2 } from '@psb/core-schema';

import { errorMessage, writeTextAtomic } from './atomic.js';
import { stableJson } from './canonical.js';
import { writeFrontMatter } from './frontmatter.js';
import { readPageDocuments, type PageDocument } from './page-layout.js';
import {
  migrationPreimageDirPath,
  migrationManifestPath,
  projectFilePath,
  txnDirPath,
} from './paths.js';
import { readProjectDocument, type ProjectDocument } from './project-file.js';
import type { LockContext, Result } from './types.js';
import { withProjectLock } from './lock.js';
import {
  recordMigrationHistory,
  type MigrationHistoryAdapter,
  type MigrationHistoryStatus,
} from './migration-history.js';
import {
  auditFilesMatchTxn,
  collectThirdPartyEdits,
  diskStateIsAllNext,
  pagePathFromRelative,
  ProjectMigrationError,
  readAppliedAuditManifest,
  readTransactionManifest,
  restorePreimage,
  sha256,
  toPosix,
  writeTransactionManifest,
  type CommittedMigrationManifest,
  type MigrationFileRecord,
  type MigrationRecoverResult,
  type TransactionManifest,
} from './migration-internal.js';

export { ProjectMigrationError } from './migration-internal.js';
export type {
  ProjectMigrationErrorReason,
  MigrationEditConflict,
  MigrationRecoverOptions,
  MigrationRecoverResult,
} from './migration-internal.js';
export type { MigrationHistoryAdapter, MigrationHistoryStatus } from './migration-history.js';

const LEGACY_BLOCK_VERSION = '1.0.0';

export interface MigrationPageFilePlan {
  pageId: string;
  relativePath: string;
  sourceText: string;
  nextText: string;
  sourceSha256: string;
  nextSha256: string;
  legacyLayoutId: string | null;
  moduleInstanceIds: string[];
  hasLegacyBody: boolean;
}

export interface ProjectMigrationPlan {
  migrationId: string;
  from: 1;
  to: 2;
  sourceProjectText: string;
  sourceProjectSha256: string;
  nextProject: ProjectV2;
  nextProjectText: string;
  pages: MigrationPageFilePlan[];
  summary: {
    pageCount: number;
    moduleCount: number;
    legacyBodyCount: number;
    legacyLayoutCount: number;
  };
  requiresLegacyStyleFamilyReview: true;
}

export type MigrationPlan =
  { status: 'planned'; plan: ProjectMigrationPlan } | { status: 'already-v2'; project: ProjectV2 };

export interface MigrationApplyOptions {
  confirm: boolean;
  allowLegacyStyleFamily: boolean;
  /** 专属迁移历史记录的 git 能力注入（ADR-0079）；缺省＝只做盘面与审计收尾。 */
  history?: MigrationHistoryAdapter;
}

export interface MigrationApplyResult {
  status: 'applied';
  migrationId: string;
  project: ProjectV2;
  /** 专属提交结果（ADR-0079）；未注入 history 能力时缺省（既有调用方行为不变）。 */
  history?: MigrationHistoryStatus;
}

function legacyStyleFamily(preset: string): ProjectV2['site']['styleFamily'] {
  return {
    id: 'legacy',
    version: '0.0.0-legacy',
    digest: sha256(`legacy-style-family:${preset}`),
  };
}

const ID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function stableInstanceId(seed: string): string {
  const hex = sha256(seed);
  return hex
    .slice(0, 26)
    .split('')
    .map((digit) => ID_ALPHABET[Number.parseInt(digit, 16)] ?? '0')
    .join('');
}

function systemBlock(
  pageId: string,
  role: 'module' | 'body',
  index: number,
  variantId: string,
  legacyPayload: string | Record<string, unknown>,
) {
  return {
    source: 'system' as const,
    instanceId: stableInstanceId(`${pageId}:${role}:${String(index)}`),
    blockId:
      role === 'module' ? ('system.legacy-module' as const) : ('system.legacy-body' as const),
    blockVersion: LEGACY_BLOCK_VERSION,
    variantId,
    params: {},
    bindings: {},
    legacyPayload,
  };
}

function pageToV2(document: Extract<PageDocument, { kind: 'v1' }>): {
  value: PageV2;
  moduleInstanceIds: string[];
  legacyLayoutId: string | null;
  hasLegacyBody: boolean;
} {
  const blocks = document.value.modules.map((module, index) =>
    systemBlock(
      document.value.id,
      'module',
      index,
      module.type,
      module as unknown as Record<string, unknown>,
    ),
  );
  const hasLegacyBody = document.body.length > 0;
  if (hasLegacyBody) {
    blocks.push(
      systemBlock(
        document.value.id,
        'body',
        document.value.modules.length,
        'markdown',
        document.body,
      ),
    );
  }
  const legacyLayoutId =
    typeof document.frontmatter['layoutId'] === 'string' ? document.frontmatter['layoutId'] : null;
  if (legacyLayoutId !== null) {
    blocks.push(
      systemBlock(
        document.value.id,
        'module',
        document.value.modules.length + (hasLegacyBody ? 1 : 0),
        'legacy-layout',
        { layoutId: legacyLayoutId },
      ),
    );
  }
  const value: PageV2 = {
    id: document.value.id,
    kind: document.value.kind,
    parentId: document.value.parentId,
    title: document.value.title,
    intro: document.value.intro,
    inNavigation: document.value.inNavigation,
    order: document.value.order,
    withdrawn: document.value.withdrawn,
    layout: {
      mode: 'blocks',
      blocks,
      chrome: { navigation: 'neutral', footer: 'neutral' },
    },
  };
  const parsed = PageV2Schema.safeParse(value);
  if (!parsed.success) {
    throw new ProjectMigrationError(
      document.path,
      'transaction',
      JSON.stringify(parsed.error.issues),
    );
  }
  return {
    value: parsed.data,
    moduleInstanceIds: blocks
      .slice(0, document.value.modules.length)
      .map((block) => block.instanceId),
    legacyLayoutId,
    hasLegacyBody,
  };
}

function projectToV2(document: Extract<ProjectDocument, { kind: 'v1' }>): ProjectV2 {
  const value: ProjectV2 = {
    schemaVersion: 2,
    site: {
      name: document.value.site.name,
      author: document.value.site.author,
      sourceLocale: document.value.site.sourceLocale,
      locales: document.value.site.locales,
      styleFamily: legacyStyleFamily(document.value.site.preset),
      favicon: document.value.site.favicon,
      footer: document.value.site.footer,
      basePath: document.value.site.basePath,
    },
    settings: document.value.settings,
    navigation: document.value.navigation,
    addresses: document.value.addresses,
  };
  const parsed = ProjectV2Schema.safeParse(value);
  if (!parsed.success) {
    throw new ProjectMigrationError(
      'project.json',
      'transaction',
      JSON.stringify(parsed.error.issues),
    );
  }
  return parsed.data;
}

/** Create a deterministic, read-only migration plan. */
export async function planProjectMigration(root: string): Promise<Result<MigrationPlan>> {
  const projectResult = await readProjectDocument(root);
  if (!projectResult.ok) return projectResult;
  if (projectResult.value.kind === 'v2') {
    return { ok: true, value: { status: 'already-v2', project: projectResult.value.value } };
  }

  const pages = await readPageDocuments(root);
  if (pages.some((page) => page.kind === 'v2')) {
    throw new ProjectMigrationError(
      pages.find((page) => page.kind === 'v2')?.path ?? '',
      'mixed-version',
      'v1 project contains v2 page',
    );
  }

  const nextProject = projectToV2(projectResult.value);
  const nextProjectText = stableJson(nextProject);
  const pagePlans: MigrationPageFilePlan[] = [];
  let moduleCount = 0;
  let legacyBodyCount = 0;
  let legacyLayoutCount = 0;
  for (const page of pages) {
    if (page.kind !== 'v1') continue;
    const next = pageToV2(page);
    const nextText = writeFrontMatter(next.value, page.body);
    const relativePath = toPosix(`content/pages/${page.value.id}.md`);
    pagePlans.push({
      pageId: page.value.id,
      relativePath,
      sourceText: page.rawText,
      nextText,
      sourceSha256: sha256(page.rawText),
      nextSha256: sha256(nextText),
      legacyLayoutId: next.legacyLayoutId,
      moduleInstanceIds: next.moduleInstanceIds,
      hasLegacyBody: next.hasLegacyBody,
    });
    moduleCount += page.value.modules.length;
    if (next.hasLegacyBody) legacyBodyCount += 1;
    if (next.legacyLayoutId !== null) legacyLayoutCount += 1;
  }

  return {
    ok: true,
    value: {
      status: 'planned',
      plan: {
        migrationId: randomUUID(),
        from: 1,
        to: 2,
        sourceProjectText: projectResult.value.rawText,
        sourceProjectSha256: sha256(projectResult.value.rawText),
        nextProject,
        nextProjectText,
        pages: pagePlans,
        summary: {
          pageCount: pagePlans.length,
          moduleCount,
          legacyBodyCount,
          legacyLayoutCount,
        },
        requiresLegacyStyleFamilyReview: true,
      },
    },
  };
}

async function verifyCurrentPreimages(root: string, plan: ProjectMigrationPlan): Promise<void> {
  const files = [
    {
      relativePath: 'project.json',
      sourceText: plan.sourceProjectText,
      sourceSha256: plan.sourceProjectSha256,
    },
    ...plan.pages.map((page) => ({
      relativePath: page.relativePath,
      sourceText: page.sourceText,
      sourceSha256: page.sourceSha256,
    })),
  ];
  for (const file of files) {
    const path = pagePathFromRelative(root, file.relativePath);
    let current: string;
    try {
      current = await readFile(path, 'utf8');
    } catch (error) {
      throw new ProjectMigrationError(path, 'conflict', errorMessage(error));
    }
    if (sha256(current) !== file.sourceSha256 || current !== file.sourceText) {
      throw new ProjectMigrationError(path, 'conflict', 'source changed after planning');
    }
  }
}

/**
 * 审计落盘后的历史收尾：只在注入了 history 能力时执行；失败返回 pending 状态，
 * 不拖垮已完成的迁移（盘面与审计在 G08 提交点之后不再回滚）。
 */
async function finishHistory(
  root: string,
  committed: CommittedMigrationManifest,
  adapter: MigrationHistoryAdapter | undefined,
): Promise<MigrationHistoryStatus | undefined> {
  if (adapter === undefined) return undefined;
  return await recordMigrationHistory(root, committed, adapter);
}

/** Apply a confirmed plan in one lock-protected, recoverable transaction. */
export function applyProjectMigration(
  root: string,
  plan: ProjectMigrationPlan,
  context: LockContext,
  options: MigrationApplyOptions,
): Promise<Result<MigrationApplyResult>> {
  if (!options.confirm || !options.allowLegacyStyleFamily) {
    return Promise.reject(
      new ProjectMigrationError(
        root,
        'confirmation-required',
        'explicit migration confirmation is required',
      ),
    );
  }
  return withProjectLock(root, context, async () => {
    await verifyCurrentPreimages(root, plan);
    // 前像落 `migrations/<id>/preimage/`（ADR-0079 / Q05-A：随用户项目 Git 历史保留）。
    const preimageDir = migrationPreimageDirPath(root, plan.migrationId);
    const files: MigrationFileRecord[] = [
      {
        relativePath: 'project.json',
        sourceSha256: plan.sourceProjectSha256,
        nextSha256: sha256(plan.nextProjectText),
        preimagePath: 'preimage/project.json',
      },
      ...plan.pages.map((page) => ({
        relativePath: page.relativePath,
        sourceSha256: page.sourceSha256,
        nextSha256: page.nextSha256,
        preimagePath: `preimage/${page.relativePath}`,
      })),
    ];
    const manifest: TransactionManifest = {
      schemaVersion: 1,
      migrationId: plan.migrationId,
      status: 'prepared',
      files,
      preimageBase: 'migrations',
    };
    await mkdir(preimageDir, { recursive: true });
    await writeTextAtomic(join(preimageDir, 'project.json'), plan.sourceProjectText);
    for (const page of plan.pages) {
      await writeTextAtomic(join(preimageDir, page.relativePath), page.sourceText);
    }
    await writeTransactionManifest(root, manifest);
    manifest.status = 'writing';
    await writeTransactionManifest(root, manifest);

    // 审计 manifest 落盘即迁移实质完成（提交点）；后续错误不再回滚。
    let auditWritten = false;
    const committed: CommittedMigrationManifest = {
      schemaVersion: 1,
      migrationId: plan.migrationId,
      from: 1,
      to: 2,
      status: 'applied',
      files,
      summary: plan.summary,
    };
    try {
      for (const page of plan.pages) {
        await writeTextAtomic(pagePathFromRelative(root, page.relativePath), page.nextText);
      }
      await writeTextAtomic(projectFilePath(root), plan.nextProjectText);
      await writeTextAtomic(migrationManifestPath(root, plan.migrationId), stableJson(committed));
      auditWritten = true;
      manifest.status = 'committed';
      await writeTransactionManifest(root, manifest);
      const history = await finishHistory(root, committed, options.history);
      return {
        status: 'applied',
        migrationId: plan.migrationId,
        project: plan.nextProject,
        ...(history === undefined ? {} : { history }),
      };
    } catch (error) {
      // 审计已落盘 = 迁移实质完成（审计写盘在所有迁移后文件写盘之后）。此时回滚会让盘面
      // 回到 v1 而审计仍声称 applied，正是 G08 的误报形态——所以不再回滚，改为重试事务
      // 的 committed 标记；重试仍失败就保留现场（审计 applied + 盘面迁移后版本 + 事务
      // writing），交给 recoverProjectMigration 按盘面指纹收尾。历史收尾由 recover 完成。
      if (auditWritten) {
        manifest.status = 'committed';
        try {
          await writeTransactionManifest(root, manifest);
        } catch (commitRetryError) {
          throw new ProjectMigrationError(
            join(txnDirPath(root), plan.migrationId),
            'transaction',
            `${errorMessage(error)}; commit marker retry failed: ${errorMessage(commitRetryError)}`,
          );
        }
        const history = await finishHistory(root, committed, options.history);
        return {
          status: 'applied',
          migrationId: plan.migrationId,
          project: plan.nextProject,
          ...(history === undefined ? {} : { history }),
        };
      }
      try {
        await restorePreimage(root, plan.migrationId, manifest);
        manifest.status = 'failed';
        manifest.error = errorMessage(error);
        await writeTransactionManifest(root, manifest);
      } catch (restoreError) {
        throw new ProjectMigrationError(
          join(txnDirPath(root), plan.migrationId),
          'transaction',
          `${errorMessage(error)}; restore failed: ${errorMessage(restoreError)}`,
        );
      }
      throw error;
    }
  });
}

/**
 * 恢复一个 prepared/writing 事务现场；失败/已恢复的现场是幂等 no-op（ADR-0079：
 * 真正覆盖前全量预检第三种编辑，收集全部冲突后整体阻断）。纯事务收尾——需要连带
 * 历史补记的完整恢复入口见 `recoverMigrationWithHistory`（migration-history.ts）。
 */
export function recoverProjectMigration(
  root: string,
  migrationId: string,
  context: LockContext,
): Promise<Result<MigrationRecoverResult>> {
  return withProjectLock(root, context, async () => {
    const manifest = await readTransactionManifest(root, migrationId);
    if (manifest.status === 'committed') {
      return { status: 'already-committed', migrationId };
    }
    // 'failed' is only written after apply already restored the preimages;
    // restoring again would clobber edits made after recovery/failure.
    if (manifest.status === 'recovered' || manifest.status === 'failed') {
      return { status: 'recovered', migrationId };
    }
    // G08 提交窗口裁决：prepared/writing 不再无条件回滚。审计记录已落盘、与事务记录
    // 逐文件指纹一致、且盘面每个文件的真实内容都是迁移后版本——三者同时成立时迁移
    // 实质完成（审计写盘在 apply 中位于全部迁移后文件之后），补标 committed 收尾，
    // 不回滚。审计未落或盘面不是迁移后版本（含被编辑过）走下方全量预检。
    if (manifest.status === 'prepared' || manifest.status === 'writing') {
      const applied = await readAppliedAuditManifest(root, migrationId);
      if (
        applied !== null &&
        auditFilesMatchTxn(applied, manifest) &&
        (await diskStateIsAllNext(root, manifest))
      ) {
        manifest.status = 'committed';
        await writeTransactionManifest(root, manifest);
        return { status: 'already-committed', migrationId };
      }
    }
    // 第三种编辑全量预检（ADR-0079 / Q07 冲突-A）：先核对全部目标文件，再动手。
    const conflicts = await collectThirdPartyEdits(root, manifest);
    if (conflicts.length > 0) {
      throw new ProjectMigrationError(
        pagePathFromRelative(root, manifest.files[0]?.relativePath ?? 'project.json'),
        'edit-conflict',
        'third-party edits block recovery; resolve the listed files and retry',
        conflicts,
      );
    }
    await restorePreimage(root, migrationId, manifest);
    manifest.status = 'recovered';
    await writeTransactionManifest(root, manifest);
    return { status: 'recovered', migrationId };
  });
}
