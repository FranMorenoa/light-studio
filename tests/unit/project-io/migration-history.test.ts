/**
 * 迁移历史：持久化前像、专属 Git 提交、只读检查与幂等重试（ADR-0079 / Q05-A、Q06-A）。
 *
 * 全部用例在真实临时用户项目 + 真实 Git 仓上实跑（git-service 原语、无产品模块 mock）；
 * 局部注入范围（诚实清单）：仅「HEAD 外移」一例按 G08 先例在 git-service 的 run.js
 * 包装层对 update-ref 做一次性拦截（默认透传真实实现），其余读写、提交对象、自验证、
 * inspect 快照与锁全部真实。项目锁内的 Git 子进程照常执行（git 不读产品 `.lock`）。
 */

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as runModule from '../../../packages/git-service/src/run.js';
import {
  GitIsolatedCommitError,
  gitCommitPathsIsolated,
  gitFindRecordedCommit,
  gitStatus,
  runGit,
} from '../../../packages/git-service/src/index.js';
import {
  applyProjectMigration,
  inspectProjectMigrations,
  migrationManifestPath,
  migrationPreimageDirPath,
  planProjectMigration,
  readPageDocument,
  readProjectDocument,
  recoverMigrationWithHistory,
  recoverProjectMigration,
  retryMigrationHistory,
  stableJson,
  txnDirPath,
  writeFrontMatter,
  writeTextAtomic,
} from '../../../packages/project-io/src/index.js';
import type {
  MigrationHistoryAdapter,
  ProjectMigrationError,
  ProjectMigrationPlan,
} from '../../../packages/project-io/src/index.js';
import { TestScene } from '../../support/scene.js';
import { makeTempDir, sampleProject, ULID } from './helpers.js';

// —— head-moved 受控注入：只拦 update-ref，一次（在真实调用前拦截） ——
const headMovedInjection = vi.hoisted(() => ({ active: false, armed: true }));
vi.mock('../../../packages/git-service/src/run.js', async (importOriginal) => {
  const actual = await importOriginal<typeof runModule>();
  const guardedRunGit = async (...args: Parameters<typeof actual.runGit>) => {
    if (headMovedInjection.active && headMovedInjection.armed && args[1][0] === 'update-ref') {
      headMovedInjection.armed = false;
      return { stdout: '', stderr: 'injected: HEAD moved externally', exitCode: 1 };
    }
    return actual.runGit(...args);
  };
  return { ...actual, runGit: guardedRunGit };
});

const created: string[] = [];
let scene = new TestScene();

beforeEach(() => {
  scene = new TestScene();
});

/**
 * r111：把整个用例的 Promise 纳入场景。Vitest 在 30s 超时后不会取消测试函数，
 * 只靠 afterEach 删目录会与仍在跑的迁移/提交竞态（EBUSY 或误删现场）。
 */
function trackedIt(name: string, fn: () => Promise<void>): void {
  it(name, () => scene.track(fn()));
}

afterEach(async () => {
  // 先等在飞迁移/查询退出；5s 内无法确认就保留仓外唯一根并报告，不抢删。
  const drained = await scene.drain(5_000);
  headMovedInjection.active = false;
  headMovedInjection.armed = true;
  if (!drained) {
    console.error(
      `[r111] migration-history: 保留现场（active=${String(scene.activeCount)}，` +
        `roots=${String(created.length)}）；在飞迁移未退出，不删除目录。`,
    );
    return;
  }
  for (const dir of created.splice(0)) {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  }
});

const BODY = '# 原始正文\n\n正文继续。\n';
const IMAGE_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function toPosix(path: string): string {
  return path.split('\\').join('/');
}

async function createV1Project(root: string): Promise<{ projectText: string; pageText: string }> {
  const projectText = `${JSON.stringify(sampleProject())}\n`;
  await writeFile(join(root, 'project.json'), projectText, 'utf8');
  const pages = join(root, 'content', 'pages');
  await mkdir(pages, { recursive: true });
  const pageText = writeFrontMatter(
    {
      id: ULID,
      kind: 'gallery',
      parentId: null,
      title: '作品',
      intro: { zh: '精选' },
      modules: [{ type: 'gallery', title: '全部作品', source: { mode: 'fixed', workIds: [ULID] } }],
      inNavigation: true,
      order: 0,
      withdrawn: false,
      layoutId: 'old-page-layout',
    },
    BODY,
  );
  await writeFile(join(pages, `${ULID}.md`), pageText, 'utf8');
  await mkdir(join(root, 'assets'), { recursive: true });
  await writeFile(join(root, 'assets', 'original.jpg'), IMAGE_BYTES);
  return { projectText, pageText };
}

async function gitInitProject(root: string): Promise<void> {
  expect((await runGit(root, ['init', '--quiet'])).exitCode).toBe(0);
  expect((await runGit(root, ['config', 'user.name', '测试者'])).exitCode).toBe(0);
  expect((await runGit(root, ['config', 'user.email', 'test@example.com'])).exitCode).toBe(0);
  expect((await runGit(root, ['add', '--all'])).exitCode).toBe(0);
  expect((await runGit(root, ['commit', '--quiet', '--message', 'init: 摄影项目'])).exitCode).toBe(
    0,
  );
}

/** 用 git-service 原语实现 MigrationHistoryAdapter（与 Studio 产品接线同一形态）。 */
function makeAdapter(root: string, env?: NodeJS.ProcessEnv): MigrationHistoryAdapter {
  // 项目本地 .git 门控：项目根本身不是 Git 仓时一律按「无仓库」处理，
  // 绝不向上发现外层仓（临时目录在开发仓工作树内，这一条在测试里同样关键）。
  const hasLocalGit = () => existsSync(join(root, '.git'));
  return {
    async stagedPaths() {
      if (!hasLocalGit()) throw new Error('not a repository');
      const status = await gitStatus(root);
      if (!status.ok) throw new Error('not a repository');
      return status.value.staged.map(toPosix);
    },
    async commitPaths(input) {
      if (!hasLocalGit()) {
        throw new GitIsolatedCommitError('no-repository', root);
      }
      const result = await gitCommitPathsIsolated(root, {
        ...input,
        ...(env === undefined ? {} : { env }),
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

async function getPlan(root: string): Promise<ProjectMigrationPlan> {
  const planned = await planProjectMigration(root);
  expect(planned.ok).toBe(true);
  if (!planned.ok || planned.value.status !== 'planned') throw new Error('unreachable');
  return planned.value.plan;
}

/** 全树相对路径 + 内容指纹快照（inspect 只读性断言用；不比 mtime）。 */
async function snapshotTree(root: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const walk = async (relative: string): Promise<void> => {
    const entries = await readdir(join(root, relative), { withFileTypes: true });
    for (const entry of entries) {
      const child = relative === '' ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) await walk(child);
      else files.set(child, sha256(await readFile(join(root, child), 'utf8')));
    }
  };
  await walk('');
  return files;
}

describe('migration persistence and dedicated history (ADR-0079)', () => {
  trackedIt(
    'persists preimages under migrations/<id>/preimage (project + pages, never photos) and records a real dedicated commit',
    async () => {
      const root = await makeTempDir('migration-history', created);
      const { projectText, pageText } = await createV1Project(root);
      await gitInitProject(root);
      // 用户自己的无关暂存。
      await writeFile(join(root, 'notes.txt'), 'user staged', 'utf8');
      expect((await runGit(root, ['add', '--', 'notes.txt'])).exitCode).toBe(0);

      const plan = await getPlan(root);
      const applied = await applyProjectMigration(
        root,
        plan,
        { appVersion: '0.0.0' },
        { confirm: true, allowLegacyStyleFamily: true, history: makeAdapter(root) },
      );
      expect(applied.ok).toBe(true);
      if (!applied.ok) throw new Error('unreachable');
      expect(applied.value.status).toBe('applied');
      expect(applied.value.history?.status).toBe('recorded');
      if (applied.value.history?.status !== 'recorded')
        throw new Error('history should be recorded');
      const commitId = applied.value.history.commitId;

      // 前像真实落 migrations/<id>/preimage/：project + 页面 v1 原字节；照片不复制。
      const preimageProject = await readFile(
        join(migrationPreimageDirPath(root, plan.migrationId), 'project.json'),
        'utf8',
      );
      expect(preimageProject).toBe(projectText);
      const preimagePage = await readFile(
        join(migrationPreimageDirPath(root, plan.migrationId), 'content', 'pages', `${ULID}.md`),
        'utf8',
      );
      expect(preimagePage).toBe(pageText);
      await expect(
        readFile(join(migrationPreimageDirPath(root, plan.migrationId), 'assets', 'original.jpg')),
      ).rejects.toThrow();

      // 真实提交对象：HEAD、父提交、提交信息、变更路径、blob 内容。
      const head = await runGit(root, ['rev-parse', 'HEAD']);
      expect(head.stdout.trim()).toBe(commitId);
      const log = await runGit(root, ['log', '-1', '--format=%B%n---PARENTS---%n%P']);
      expect(log.stdout).toContain('psb migrate: v1 -> v2 (2 files)');
      expect(log.stdout).toContain('- files: 2');
      expect(log.stdout).not.toContain(plan.migrationId); // UUID 形态不得进提交信息。
      const parents = log.stdout.split('---PARENTS---')[1]?.trim().split('\n')[0]?.trim() ?? '';
      const initHead = await runGit(root, ['rev-list', '--max-parents=0', 'HEAD']);
      expect(parents).toBe(initHead.stdout.trim());
      const names = await runGit(root, [
        'diff-tree',
        '--no-commit-id',
        '--name-only',
        '-r',
        commitId,
      ]);
      const changed = names.stdout.split('\n').filter(Boolean).sort();
      expect(changed).toEqual([
        `content/pages/${ULID}.md`,
        `migrations/${plan.migrationId}/manifest.json`,
        `migrations/${plan.migrationId}/preimage/content/pages/${ULID}.md`,
        `migrations/${plan.migrationId}/preimage/project.json`,
        'project.json',
      ]);
      const blob = await runGit(root, ['show', `${commitId}:project.json`]);
      expect(blob.stdout).toBe(await readFile(join(root, 'project.json'), 'utf8'));

      // 用户无关暂存保持；迁移路径不以幻影删除出现。
      const status = await runGit(root, ['status', '--porcelain', '-z']);
      expect(status.stdout).toContain('notes.txt');
      expect(status.stdout).not.toContain('project.json');

      // 专属提交后的历史里恰好一个迁移提交。
      const count = await runGit(root, ['rev-list', '--count', 'HEAD']);
      expect(count.stdout.trim()).toBe('2');
    },
  );

  trackedIt(
    'a staged conflict on migration paths keeps the migration applied but history pending with the conflict list',
    async () => {
      const root = await makeTempDir('migration-history', created);
      await createV1Project(root);
      await gitInitProject(root);
      const plan = await getPlan(root);

      const applied = await applyProjectMigration(
        root,
        plan,
        { appVersion: '0.0.0' },
        { confirm: true, allowLegacyStyleFamily: true, history: makeAdapter(root) },
      );
      expect(applied.ok).toBe(true);
      if (!applied.ok) throw new Error('unreachable');
      // 干净暂存上一次成功，这里另起盘面构造同路径冲突场景：重新搭一个 v1 项目。
      const root2 = await makeTempDir('migration-history', created);
      await createV1Project(root2);
      await gitInitProject(root2);
      const plan2 = await getPlan(root2);
      // 用户在迁移路径上已有暂存：预置一份会被迁移审计覆盖的 manifest 占位并暂存。
      const auditPath = join(root2, 'migrations', plan2.migrationId);
      await mkdir(auditPath, { recursive: true });
      await writeFile(join(auditPath, 'manifest.json'), '{ "placeholder": true }\n', 'utf8');
      expect(
        (await runGit(root2, ['add', '--', `migrations/${plan2.migrationId}/manifest.json`]))
          .exitCode,
      ).toBe(0);
      const applied2 = await applyProjectMigration(
        root2,
        plan2,
        { appVersion: '0.0.0' },
        { confirm: true, allowLegacyStyleFamily: true, history: makeAdapter(root2) },
      );
      expect(applied2.ok).toBe(true);
      if (!applied2.ok) throw new Error('unreachable');
      expect(applied2.value.history).toMatchObject({
        status: 'pending',
        reason: 'staged-conflict',
        conflictPaths: [`migrations/${plan2.migrationId}/manifest.json`],
      });
      // 盘面与审计完成（不回滚、不假报失败）。
      const doc = await readProjectDocument(root2);
      expect(doc.ok).toBe(true);
      if (!doc.ok) throw new Error('unreachable');
      expect(doc.value.kind).toBe('v2');
      const audit = JSON.parse(
        await readFile(migrationManifestPath(root2, plan2.migrationId), 'utf8'),
      ) as { status: string };
      expect(audit.status).toBe('applied');
      // 用户暂存未被清掉。
      const status = await runGit(root2, ['status', '--porcelain', '-z']);
      expect(status.stdout).toContain(`migrations/${plan2.migrationId}/manifest.json`);

      // 用户处理后（unstage）重试 → 记录成功；重复重试 → already-recorded，不产生第二个提交。
      expect(
        (await runGit(root2, ['reset', '--', `migrations/${plan2.migrationId}/manifest.json`]))
          .exitCode,
      ).toBe(0);
      const firstRetry = await retryMigrationHistory(
        root2,
        plan2.migrationId,
        { appVersion: '0.0.0' },
        makeAdapter(root2),
      );
      expect(firstRetry.ok).toBe(true);
      if (!firstRetry.ok) throw new Error('unreachable');
      expect(firstRetry.value.status).toBe('recorded');
      const countAfter = await runGit(root2, ['rev-list', '--count', 'HEAD']);
      expect(countAfter.stdout.trim()).toBe('2');
      const secondRetry = await retryMigrationHistory(
        root2,
        plan2.migrationId,
        { appVersion: '0.0.0' },
        makeAdapter(root2),
      );
      expect(secondRetry.ok).toBe(true);
      if (!secondRetry.ok) throw new Error('unreachable');
      expect(secondRetry.value.status).toBe('already-recorded');
      expect(secondRetry.value.commitId).toBe(firstRetry.value.commitId);
      const countFinal = await runGit(root2, ['rev-list', '--count', 'HEAD']);
      expect(countFinal.stdout.trim()).toBe('2');
    },
  );

  trackedIt(
    'identity-missing stays pending without touching HEAD, and retries once the identity exists',
    async () => {
      const root = await makeTempDir('migration-history', created);
      await createV1Project(root);
      // 建仓但不配身份，且把全局/系统配置隔离成空文件（不改真实全局配置）。
      expect((await runGit(root, ['init', '--quiet'])).exitCode).toBe(0);
      expect((await runGit(root, ['add', '--all'])).exitCode).toBe(0);
      expect(
        (await runGit(root, ['commit', '--quiet', '--message', 'init: 摄影项目'])).exitCode,
      ).toBe(0);
      const emptyConfig = join(root, 'empty-gitconfig');
      await writeFile(emptyConfig, '', 'utf8');
      const env = { GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_SYSTEM: emptyConfig };

      const plan = await getPlan(root);
      const headBefore = await runGit(root, ['rev-parse', 'HEAD']);
      const applied = await applyProjectMigration(
        root,
        plan,
        { appVersion: '0.0.0' },
        { confirm: true, allowLegacyStyleFamily: true, history: makeAdapter(root, env) },
      );
      expect(applied.ok).toBe(true);
      if (!applied.ok) throw new Error('unreachable');
      expect(applied.value.history).toMatchObject({
        status: 'pending',
        reason: 'identity-missing',
      });
      // HEAD 未动，盘面已完成。
      const headAfter = await runGit(root, ['rev-parse', 'HEAD']);
      expect(headAfter.stdout.trim()).toBe(headBefore.stdout.trim());
      const doc = await readProjectDocument(root);
      expect(doc.ok).toBe(true);
      if (!doc.ok) throw new Error('unreachable');
      expect(doc.value.kind).toBe('v2');

      // 配置身份后重试成功（历史恰多一个迁移提交）。
      expect((await runGit(root, ['config', 'user.name', '测试者'])).exitCode).toBe(0);
      expect((await runGit(root, ['config', 'user.email', 'test@example.com'])).exitCode).toBe(0);
      const retried = await retryMigrationHistory(
        root,
        plan.migrationId,
        { appVersion: '0.0.0' },
        makeAdapter(root, env),
      );
      expect(retried.ok).toBe(true);
      if (!retried.ok) throw new Error('unreachable');
      expect(retried.value.status).toBe('recorded');
      const count = await runGit(root, ['rev-list', '--count', 'HEAD']);
      expect(count.stdout.trim()).toBe('2');
      const log = await runGit(root, ['log', '-1', '--format=%s']);
      expect(log.stdout.trim()).toBe('psb migrate: v1 -> v2 (2 files)');
    },
  );

  trackedIt(
    'an externally moved HEAD keeps history pending and a retry records on top of the new HEAD',
    async () => {
      // 局部注入：只拦一次 update-ref 的真实调用（不真动 HEAD），注入 CAS 失败形态。
      const root = await makeTempDir('migration-history', created);
      await createV1Project(root);
      await gitInitProject(root);
      const plan = await getPlan(root);
      const headBefore = await runGit(root, ['rev-parse', 'HEAD']);

      headMovedInjection.active = true;
      const applied = await applyProjectMigration(
        root,
        plan,
        { appVersion: '0.0.0' },
        { confirm: true, allowLegacyStyleFamily: true, history: makeAdapter(root) },
      );
      headMovedInjection.active = false;
      expect(applied.ok).toBe(true);
      if (!applied.ok) throw new Error('unreachable');
      expect(applied.value.history).toMatchObject({ status: 'pending', reason: 'head-moved' });
      const headAfterInjection = await runGit(root, ['rev-parse', 'HEAD']);
      expect(headAfterInjection.stdout.trim()).toBe(headBefore.stdout.trim());

      // 重试：HEAD 被注入保持原值，提交成功落在其上。
      const retried = await retryMigrationHistory(
        root,
        plan.migrationId,
        { appVersion: '0.0.0' },
        makeAdapter(root),
      );
      expect(retried.ok).toBe(true);
      if (!retried.ok) throw new Error('unreachable');
      expect(retried.value.status).toBe('recorded');
      const headFinal = await runGit(root, ['rev-parse', 'HEAD']);
      expect(headFinal.stdout.trim()).toBe(retried.value.commitId);
      const log = await runGit(root, ['log', '-1', '--format=%P']);
      expect(log.stdout.trim()).toBe(headBefore.stdout.trim());
    },
  );

  trackedIt(
    'inspect is read-only and classifies complete / incomplete / conflict / history-pending scenes',
    async () => {
      const root = await makeTempDir('migration-history', created);
      await createV1Project(root);
      await gitInitProject(root);

      // 场景 1：干净项目（无迁移现场）。
      const empty = await inspectProjectMigrations(root, makeAdapter(root));
      expect(empty.ok).toBe(true);
      if (!empty.ok) throw new Error('unreachable');
      expect(empty.value.migrations).toEqual([]);

      // 场景 2：完整迁移（apply + 记录）→ complete。
      const plan = await getPlan(root);
      const applied = await applyProjectMigration(
        root,
        plan,
        { appVersion: '0.0.0' },
        { confirm: true, allowLegacyStyleFamily: true, history: makeAdapter(root) },
      );
      expect(applied.ok).toBe(true);

      // 场景 3：未完成迁移（旧格式 .txn 现场，audit 未落）。
      const root2 = await makeTempDir('migration-history', created);
      await createV1Project(root2);
      const plan2 = await getPlan(root2);
      const txn = join(txnDirPath(root2), plan2.migrationId);
      await writeTextAtomic(join(txn, 'preimage', 'project.json'), plan2.sourceProjectText);
      await writeTextAtomic(
        join(txn, 'manifest.json'),
        stableJson({
          schemaVersion: 1,
          migrationId: plan2.migrationId,
          status: 'writing',
          files: [
            {
              relativePath: 'project.json',
              sourceSha256: plan2.sourceProjectSha256,
              nextSha256: sha256(plan2.nextProjectText),
              preimagePath: 'preimage/project.json',
            },
          ],
        }),
      );

      // 场景 4：第三种编辑现场。
      const root3 = await makeTempDir('migration-history', created);
      await createV1Project(root3);
      const plan3 = await getPlan(root3);
      const txn3 = join(txnDirPath(root3), plan3.migrationId);
      await writeTextAtomic(join(txn3, 'preimage', 'project.json'), plan3.sourceProjectText);
      const thirdParty = 'third-party edit';
      await writeFile(join(root3, 'project.json'), thirdParty, 'utf8');
      await writeTextAtomic(
        join(txn3, 'manifest.json'),
        stableJson({
          schemaVersion: 1,
          migrationId: plan3.migrationId,
          status: 'writing',
          files: [
            {
              relativePath: 'project.json',
              sourceSha256: plan3.sourceProjectSha256,
              nextSha256: sha256(plan3.nextProjectText),
              preimagePath: 'preimage/project.json',
            },
          ],
        }),
      );

      // 场景 5：已迁移但无 Git 仓 → history unavailable。
      const root4 = await makeTempDir('migration-history', created);
      await createV1Project(root4);
      const plan4 = await getPlan(root4);
      await applyProjectMigration(
        root4,
        plan4,
        { appVersion: '0.0.0' },
        { confirm: true, allowLegacyStyleFamily: true, history: makeAdapter(root4) },
      );

      const inspectBefore = new Map([
        [root, await snapshotTree(root)],
        [root2, await snapshotTree(root2)],
        [root3, await snapshotTree(root3)],
        [root4, await snapshotTree(root4)],
      ]);

      const s1 = await inspectProjectMigrations(root, makeAdapter(root));
      const s2 = await inspectProjectMigrations(root2, makeAdapter(root2));
      const s3 = await inspectProjectMigrations(root3, makeAdapter(root3));
      const s4 = await inspectProjectMigrations(root4, makeAdapter(root4));
      expect(s1.ok && s2.ok && s3.ok && s4.ok).toBe(true);
      if (!s1.ok || !s2.ok || !s3.ok || !s4.ok) throw new Error('unreachable');

      expect(s1.value.migrations).toHaveLength(1);
      expect(s1.value.migrations[0]).toMatchObject({
        migrationId: plan.migrationId,
        auditApplied: true,
        txnStatus: 'committed',
        disk: 'all-next',
        verdict: 'complete',
      });
      expect(s1.value.migrations[0]?.history).toMatchObject({ status: 'recorded' });

      expect(s2.value.migrations).toHaveLength(1);
      expect(s2.value.migrations[0]).toMatchObject({
        migrationId: plan2.migrationId,
        auditApplied: false,
        txnStatus: 'writing',
        disk: 'not-all-next',
        verdict: 'incomplete',
      });

      expect(s3.value.migrations).toHaveLength(1);
      expect(s3.value.migrations[0]).toMatchObject({
        migrationId: plan3.migrationId,
        txnStatus: 'writing',
        disk: 'third-party',
        verdict: 'conflict',
      });
      expect(s3.value.migrations[0]?.conflicts).toEqual([
        { relativePath: 'project.json', actualSha256: sha256(thirdParty) },
      ]);

      expect(s4.value.migrations).toHaveLength(1);
      expect(s4.value.migrations[0]).toMatchObject({
        migrationId: plan4.migrationId,
        auditApplied: true,
        verdict: 'history-unavailable',
      });
      expect(s4.value.migrations[0]?.history).toMatchObject({
        status: 'unavailable',
        reason: 'no-repository',
      });

      // 只读性：inspect 后四棵树逐字节一致。
      expect(await snapshotTree(root)).toEqual(inspectBefore.get(root));
      expect(await snapshotTree(root2)).toEqual(inspectBefore.get(root2));
      expect(await snapshotTree(root3)).toEqual(inspectBefore.get(root3));
      expect(await snapshotTree(root4)).toEqual(inspectBefore.get(root4));

      // 无适配器时 history 如实标注 unknown。
      const noAdapter = await inspectProjectMigrations(root);
      expect(noAdapter.ok).toBe(true);
      if (!noAdapter.ok) throw new Error('unreachable');
      expect(noAdapter.value.migrations[0]?.history).toEqual({
        status: 'unknown',
        detail: 'history adapter not provided',
      });
    },
  );

  trackedIt(
    'recoverMigrationWithHistory closes the G08 window and records history; a third-party edit blocks before any write',
    async () => {
      // G08 窗口 + 历史收尾。
      const root = await makeTempDir('migration-history', created);
      await createV1Project(root);
      await gitInitProject(root);
      const plan = await getPlan(root);
      const page = plan.pages[0];
      if (!page) throw new Error('unreachable');
      // 盘面全 next + 审计 applied + 事务 writing（按 apply 真实落盘形状，前像在 migrations/）。
      for (const p of plan.pages) {
        await writeTextAtomic(join(root, ...p.relativePath.split('/')), p.nextText);
      }
      await writeTextAtomic(join(root, 'project.json'), plan.nextProjectText);
      await writeTextAtomic(
        migrationManifestPath(root, plan.migrationId),
        stableJson({
          schemaVersion: 1,
          migrationId: plan.migrationId,
          from: 1,
          to: 2,
          status: 'applied',
          files: [
            {
              relativePath: 'project.json',
              sourceSha256: plan.sourceProjectSha256,
              nextSha256: sha256(plan.nextProjectText),
              preimagePath: 'preimage/project.json',
            },
            ...plan.pages.map((p) => ({
              relativePath: p.relativePath,
              sourceSha256: p.sourceSha256,
              nextSha256: p.nextSha256,
              preimagePath: `preimage/${p.relativePath}`,
            })),
          ],
          summary: plan.summary,
        }),
      );
      // 前像真实落 migrations/<id>/preimage/（与 apply 同位）。
      await writeTextAtomic(
        join(migrationPreimageDirPath(root, plan.migrationId), 'project.json'),
        plan.sourceProjectText,
      );
      for (const p of plan.pages) {
        await writeTextAtomic(
          join(migrationPreimageDirPath(root, plan.migrationId), p.relativePath),
          p.sourceText,
        );
      }
      await writeTextAtomic(
        join(txnDirPath(root), plan.migrationId, 'manifest.json'),
        stableJson({
          schemaVersion: 1,
          migrationId: plan.migrationId,
          status: 'writing',
          preimageBase: 'migrations',
          files: [
            {
              relativePath: 'project.json',
              sourceSha256: plan.sourceProjectSha256,
              nextSha256: sha256(plan.nextProjectText),
              preimagePath: 'preimage/project.json',
            },
            ...plan.pages.map((p) => ({
              relativePath: p.relativePath,
              sourceSha256: p.sourceSha256,
              nextSha256: p.nextSha256,
              preimagePath: `preimage/${p.relativePath}`,
            })),
          ],
        }),
      );

      const recovered = await recoverMigrationWithHistory(
        root,
        plan.migrationId,
        { appVersion: '0.0.0' },
        { history: makeAdapter(root) },
      );
      expect(recovered.ok).toBe(true);
      if (!recovered.ok) throw new Error('unreachable');
      expect(recovered.value.status).toBe('already-committed');
      expect(recovered.value.history).toMatchObject({ status: 'recorded' });
      const doc = await readProjectDocument(root);
      expect(doc.ok).toBe(true);
      if (!doc.ok) throw new Error('unreachable');
      expect(doc.value.kind).toBe('v2');
      const count = await runGit(root, ['rev-list', '--count', 'HEAD']);
      expect(count.stdout.trim()).toBe('2');

      // 第三种编辑：恢复前阻断，零写入。
      const root2 = await makeTempDir('migration-history', created);
      await createV1Project(root2);
      const plan2 = await getPlan(root2);
      const txn2 = join(txnDirPath(root2), plan2.migrationId);
      const original = plan2.sourceProjectText;
      await writeTextAtomic(join(root2, 'project.json'), original);
      const thirdParty = 'user edited after interruption';
      await writeTextAtomic(join(txn2, 'preimage', 'project.json'), original);
      await writeFile(join(root2, 'project.json'), thirdParty, 'utf8');
      await writeTextAtomic(
        join(txn2, 'manifest.json'),
        stableJson({
          schemaVersion: 1,
          migrationId: plan2.migrationId,
          status: 'writing',
          files: [
            {
              relativePath: 'project.json',
              sourceSha256: plan2.sourceProjectSha256,
              nextSha256: sha256(plan2.nextProjectText),
              preimagePath: 'preimage/project.json',
            },
          ],
        }),
      );

      let error: unknown;
      try {
        await recoverMigrationWithHistory(
          root2,
          plan2.migrationId,
          { appVersion: '0.0.0' },
          { history: makeAdapter(root2) },
        );
      } catch (caught) {
        error = caught;
      }
      expect((error as ProjectMigrationError).reason).toBe('edit-conflict');
      expect((error as ProjectMigrationError).conflicts).toEqual([
        { relativePath: 'project.json', actualSha256: sha256(thirdParty) },
      ]);
      expect(await readFile(join(root2, 'project.json'), 'utf8')).toBe(thirdParty);
      // 未创建任何锁或 Git 记录。
      await expect(readFile(join(root2, '.lock'), 'utf8')).rejects.toThrow();
      const pageDoc = await readPageDocument(root2, ULID);
      expect(pageDoc.kind).toBe('v1');
    },
  );

  trackedIt(
    'recoverProjectMigration (without history adapter) keeps its legacy envelope shape',
    async () => {
      const root = await makeTempDir('migration-history', created);
      await createV1Project(root);
      await gitInitProject(root);
      const plan = await getPlan(root);
      const applied = await applyProjectMigration(
        root,
        plan,
        { appVersion: '0.0.0' },
        { confirm: true, allowLegacyStyleFamily: true },
      );
      expect(applied.ok).toBe(true);
      if (!applied.ok) throw new Error('unreachable');
      expect(applied.value.history).toBeUndefined();
      const recovered = await recoverProjectMigration(root, plan.migrationId, {
        appVersion: '0.0.0',
      });
      expect(recovered.ok).toBe(true);
      if (!recovered.ok) throw new Error('unreachable');
      expect(recovered.value).toEqual({
        status: 'already-committed',
        migrationId: plan.migrationId,
      });
      expect(recovered.value.history).toBeUndefined();
    },
  );
});
