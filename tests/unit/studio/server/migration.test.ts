import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { api, freshDir, startServerOnTypical, stopServer, TYPICAL_FIXTURE } from './helpers.js';
import { createStudioServer } from '../../../../apps/studio/src/server/index.js';
import {
  migrationManifestPath,
  stableJson,
  txnDirPath,
  writeTextAtomic,
} from '../../../../packages/project-io/src/index.js';
import type { ProjectMigrationPlan } from '../../../../packages/project-io/src/index.js';

/** 每个用例自管的临时目录（git 夹具用；afterEach 统一清理）。 */
const created: string[] = [];
afterEach(async () => {
  for (const dir of created.splice(0)) {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  }
});

/** 典型夹具 + 真实 Git 仓（身份齐备）：专属提交回环用。 */
async function startServerOnGitProject(name: string) {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  const git = (args: string[]) => {
    execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  };
  git(['init', '-q']);
  git(['config', 'user.name', '测试者']);
  git(['config', 'user.email', 'test@example.com']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'init: 项目']);
  let counter = 0;
  const server = await createStudioServer({
    root,
    appVersion: '0.0.0-test',
    backgroundDerivation: false,
    now: () => new Date('2026-11-16T00:00:00.000Z'),
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9DT${String(counter).padStart(3, '0')}`.slice(0, 26);
    },
  });
  return { server, root };
}

function git(root: string, args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' });
}

/** 按 apply 的真实落盘形状搭「盘面全 next + 审计 applied + 事务 writing」的 G08 现场。 */
async function stageG08Window(root: string, plan: ProjectMigrationPlan): Promise<void> {
  const files = [
    {
      relativePath: 'project.json',
      sourceSha256: plan.sourceProjectSha256,
      nextSha256: sha256Text(plan.nextProjectText),
      preimagePath: 'preimage/project.json',
    },
    ...plan.pages.map((page) => ({
      relativePath: page.relativePath,
      sourceSha256: page.sourceSha256,
      nextSha256: page.nextSha256,
      preimagePath: `preimage/${page.relativePath}`,
    })),
  ];
  for (const page of plan.pages) {
    await writeTextAtomic(join(root, ...page.relativePath.split('/')), page.nextText);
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
      files,
      summary: plan.summary,
    }),
  );
  const { migrationPreimageDirPath } = await import('../../../../packages/project-io/src/index.js');
  await writeTextAtomic(
    join(migrationPreimageDirPath(root, plan.migrationId), 'project.json'),
    plan.sourceProjectText,
  );
  for (const page of plan.pages) {
    await writeTextAtomic(
      join(migrationPreimageDirPath(root, plan.migrationId), page.relativePath),
      page.sourceText,
    );
  }
  await writeTextAtomic(
    join(txnDirPath(root), plan.migrationId, 'manifest.json'),
    stableJson({
      schemaVersion: 1,
      migrationId: plan.migrationId,
      status: 'writing',
      preimageBase: 'migrations',
      files,
    }),
  );
}

function sha256Text(text: string): string {
  // 与 project-io 同口径的指纹（测试自算期望值用 crypto，不引产品内部函数）。
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

describe('explicit Studio migration', () => {
  it('rejects a stale migration plan without losing changed source bytes', async () => {
    const { server, root } = await startServerOnTypical('migration-s6-stale');
    try {
      await api(server, 'POST', '/api/open', { body: { root } });
      const planned = (await api(server, 'POST', '/api/migration/plan', { body: {} })).json() as {
        value: { planId: string };
      };
      const file = join(root, 'project.json');
      const changed = (await readFile(file, 'utf8')) + '\n';
      await writeFile(file, changed);
      const applied = await api(server, 'POST', '/api/migration/apply', {
        body: { planId: planned.value.planId, confirm: true, allowLegacyStyleFamily: true },
      });
      expect(applied.json()).toMatchObject({ ok: false });
      expect(await readFile(file, 'utf8')).toBe(changed);
    } finally {
      await stopServer(server, root);
    }
  });
  it('plans without writes, requires confirmation, and applies the original recoverable transaction', async () => {
    const { server, root } = await startServerOnTypical('migration-s6');
    try {
      await api(server, 'POST', '/api/open', { body: { root } });
      const before = await readFile(join(root, 'project.json'), 'utf8');
      const planned = await api(server, 'POST', '/api/migration/plan', { body: {} });
      expect(planned.json()).toMatchObject({
        ok: true,
        value: { status: 'planned', requiresLegacyStyleFamilyReview: true },
      });
      expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(before);
      const { planId } = (planned.json() as { value: { planId: string } }).value;
      expect(
        (
          await api(server, 'POST', '/api/migration/apply', { body: { planId, confirm: false } })
        ).json(),
      ).toMatchObject({ ok: false });
      expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(before);
      const applied = await api(server, 'POST', '/api/migration/apply', {
        body: { planId, confirm: true, allowLegacyStyleFamily: true },
      });
      expect(applied.json()).toMatchObject({ ok: true, value: { status: 'applied' } });
      const manifest = JSON.parse(
        await readFile(join(root, 'migrations', planId, 'manifest.json'), 'utf8'),
      ) as { status: string };
      expect(manifest.status).toBe('applied');
      expect((await api(server, 'GET', '/api/state')).json()).toMatchObject({
        ok: true,
        value: { project: { schemaVersion: 2, site: { styleFamily: { id: 'legacy' } } } },
      });
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('explicit recovery and dedicated history over real HTTP (ADR-0079)', () => {
  it('inspect is zero-write on a plain project and reports history-unavailable after apply', async () => {
    const { server, root } = await startServerOnTypical('migration-inspect-nowrite');
    try {
      await api(server, 'POST', '/api/open', { body: { root } });
      const empty = await api(server, 'POST', '/api/migration/inspect', { body: {} });
      expect(empty.json()).toMatchObject({ ok: true, value: { migrations: [] } });

      const plan = (await api(server, 'POST', '/api/migration/plan', { body: {} })).json() as {
        value: { planId: string };
      };
      const applied = await api(server, 'POST', '/api/migration/apply', {
        body: { planId: plan.value.planId, confirm: true, allowLegacyStyleFamily: true },
      });
      expect(applied.json()).toMatchObject({
        ok: true,
        value: { status: 'applied', history: { status: 'unavailable', reason: 'no-repository' } },
      });

      const inspected = await api(server, 'POST', '/api/migration/inspect', { body: {} });
      expect(inspected.json()).toMatchObject({
        ok: true,
        value: {
          migrations: [
            {
              auditApplied: true,
              txnStatus: 'committed',
              disk: 'all-next',
              verdict: 'history-unavailable',
            },
          ],
        },
      });
    } finally {
      await stopServer(server, root);
    }
  });

  it('apply records a real dedicated commit and keeps an unrelated staged entry (git project)', async () => {
    const { server, root } = await startServerOnGitProject('migration-git-loop');
    created.push(root);
    try {
      // 用户自己的无关暂存。
      await writeFile(join(root, 'notes.txt'), 'user staged note', 'utf8');
      git(root, ['add', '--', 'notes.txt']);

      await api(server, 'POST', '/api/open', { body: { root } });
      const plan = (await api(server, 'POST', '/api/migration/plan', { body: {} })).json() as {
        value: { planId: string };
      };
      const applied = await api(server, 'POST', '/api/migration/apply', {
        body: { planId: plan.value.planId, confirm: true, allowLegacyStyleFamily: true },
      });
      const appliedValue = applied.json() as {
        value: {
          status: string;
          migrationId: string;
          history: { status: string; commitId: string };
        };
      };
      expect(appliedValue.value.status).toBe('applied');
      expect(appliedValue.value.history).toMatchObject({ status: 'recorded' });
      const commitId = appliedValue.value.history.commitId;

      // 真实提交对象、提交信息、父提交。
      expect(git(root, ['rev-parse', 'HEAD']).trim()).toBe(commitId);
      const subject = git(root, ['log', '-1', '--format=%s']);
      expect(subject.trim()).toBe('psb migrate: v1 -> v2 (5 files)');
      expect(git(root, ['log', '-1', '--format=%B'])).not.toContain(plan.value.planId);
      const names = git(root, ['diff-tree', '--no-commit-id', '--name-only', '-r', commitId])
        .split('\n')
        .filter(Boolean)
        .sort();
      expect(names).toEqual([
        'content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP001.md',
        'content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP002.md',
        'content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP003.md',
        'content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP004.md',
        'migrations/' + plan.value.planId + '/manifest.json',
        'migrations/' + plan.value.planId + '/preimage/content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP001.md',
        'migrations/' + plan.value.planId + '/preimage/content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP002.md',
        'migrations/' + plan.value.planId + '/preimage/content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP003.md',
        'migrations/' + plan.value.planId + '/preimage/content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP004.md',
        'migrations/' + plan.value.planId + '/preimage/project.json',
        'project.json',
      ]);
      // 无关暂存保持；迁移路径无幻影删除。
      const status = git(root, ['status', '--porcelain', '-z']);
      expect(status).toContain('notes.txt');
      expect(status).not.toContain('project.json');

      // inspect 报 complete。
      const inspected = await api(server, 'POST', '/api/migration/inspect', { body: {} });
      expect(inspected.json()).toMatchObject({
        ok: true,
        value: { migrations: [{ verdict: 'complete' }] },
      });
    } finally {
      await stopServer(server, root);
    }
  });

  it('recover closes the G08 window over HTTP and records history; third-party edits are blocked with structured conflicts', async () => {
    const projectIo = await import('../../../../packages/project-io/src/index.js');
    const { server, root } = await startServerOnGitProject('migration-recover-loop');
    created.push(root);
    try {
      await api(server, 'POST', '/api/open', { body: { root } });
      const planned = await projectIo.planProjectMigration(root);
      if (!planned.ok || planned.value.status !== 'planned') throw new Error('unreachable');
      const migrationId = planned.value.plan.migrationId;
      // 未经 apply：手工搭 G08 中断现场（真实落盘形状，前像在 migrations/）。
      await stageG08Window(root, planned.value.plan);

      // 路由层：缺 confirm → usage；未知 id → precondition。
      const noConfirm = await api(server, 'POST', '/api/migration/recover', {
        body: { migrationId },
      });
      expect(noConfirm.json()).toMatchObject({ ok: false, errorKind: 'usage' });
      const unknownId = await api(server, 'POST', '/api/migration/recover', {
        body: { migrationId: 'no-such-migration', confirm: true },
      });
      expect(unknownId.json()).toMatchObject({ ok: false, errorKind: 'precondition' });

      const inspected = await api(server, 'POST', '/api/migration/inspect', { body: {} });
      expect(inspected.json()).toMatchObject({
        ok: true,
        value: { migrations: [{ migrationId, verdict: 'history-pending', disk: 'all-next' }] },
      });

      const recovered = await api(server, 'POST', '/api/migration/recover', {
        body: { migrationId, confirm: true },
      });
      expect(recovered.json()).toMatchObject({
        ok: true,
        value: { status: 'already-committed', migrationId, history: { status: 'recorded' } },
      });
      expect(git(root, ['log', '-1', '--format=%s']).trim()).toBe(
        'psb migrate: v1 -> v2 (5 files)',
      );

      // 第三种编辑：再搭一个未完成现场（伪造指纹）→ 结构化冲突信封，零写入。
      // 盘面已是 v2（上一步收尾），无法再 plan——这里用合成迁移 id，指纹两侧都
      // 与盘面不符，正是「第三种编辑」的判定形态。
      const thirdId = 'synthetic-third-party-scene';
      const txnDir = join(txnDirPath(root), thirdId);
      const diskBefore = await readFile(join(root, 'project.json'), 'utf8');
      await writeTextAtomic(join(txnDir, 'preimage', 'project.json'), diskBefore);
      await writeTextAtomic(
        join(txnDir, 'manifest.json'),
        stableJson({
          schemaVersion: 1,
          migrationId: thirdId,
          status: 'writing',
          files: [
            {
              relativePath: 'project.json',
              sourceSha256: createHash('sha256')
                .update(diskBefore + 'a', 'utf8')
                .digest('hex'),
              nextSha256: createHash('sha256')
                .update(diskBefore + 'b', 'utf8')
                .digest('hex'),
              preimagePath: 'preimage/project.json',
            },
          ],
        }),
      );
      const conflicted = await api(server, 'POST', '/api/migration/recover', {
        body: { migrationId: thirdId, confirm: true },
      });
      const conflictedJson = conflicted.json() as {
        ok: boolean;
        errorKind: string;
        diagnostics: { code: string; target: { kind: string; id: string } }[];
        value: { migrationId: string; conflicts: { relativePath: string }[] };
      };
      expect(conflictedJson.ok).toBe(false);
      expect(conflictedJson.errorKind).toBe('diagnostics');
      expect(conflictedJson.diagnostics[0]?.code).toBe('migration.edit_conflict');
      expect(conflictedJson.diagnostics[0]?.target).toMatchObject({
        kind: 'project',
        id: 'project.json',
      });
      expect(conflictedJson.value).toMatchObject({
        migrationId: thirdId,
        conflicts: [{ relativePath: 'project.json' }],
      });
      // 盘面零写入；inspect 报 conflict 并列出冲突。
      expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(diskBefore);
      const inspected2Json = (
        await api(server, 'POST', '/api/migration/inspect', { body: {} })
      ).json() as {
        value: {
          migrations: {
            migrationId: string;
            verdict: string;
            conflicts: { relativePath: string }[];
          }[];
        };
      };
      const thirdEntry = inspected2Json.value.migrations.find(
        (entry) => entry.migrationId === thirdId,
      );
      expect(thirdEntry).toMatchObject({
        verdict: 'conflict',
        conflicts: [{ relativePath: 'project.json' }],
      });

      // 过期检查（inspect 后外部改盘面）→ 服务端锁内二次校验仍拒绝且不覆盖。
      const inspected3 = await api(server, 'POST', '/api/migration/inspect', { body: {} });
      expect(inspected3.json()).toMatchObject({ ok: true });
      const externallyEdited = diskBefore + '<!-- external edit -->\n';
      await writeFile(join(root, 'project.json'), externallyEdited, 'utf8');
      const afterExternal = await api(server, 'POST', '/api/migration/recover', {
        body: { migrationId: thirdId, confirm: true },
      });
      expect((afterExternal.json() as { errorKind?: string }).errorKind).toBe('diagnostics');
      expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(externallyEdited);
    } finally {
      await stopServer(server, root);
    }
  });

  it('a held product lock rejects recover without unlocking', async () => {
    const projectIo = await import('../../../../packages/project-io/src/index.js');
    const { server, root } = await startServerOnTypical('migration-recover-lock');
    try {
      await api(server, 'POST', '/api/open', { body: { root } });
      // 他人进程形态的产品锁：recover 必须按 locked 拒绝且不解锁。
      const lockRecord =
        JSON.stringify(
          {
            pid: process.pid + 12345,
            host: 'other-host',
            startedAt: '2026-11-16T00:00:00.000Z',
            appVersion: '0.0.0-test',
            mode: 'process',
          },
          null,
          2,
        ) + '\n';
      await projectIo.writeTextAtomic(projectIo.lockFilePath(root), lockRecord);
      const lockBefore = await readFile(join(root, '.lock'), 'utf8');

      const plan = (await api(server, 'POST', '/api/migration/plan', { body: {} })).json() as {
        value: { planId: string };
      };
      const rejected = await api(server, 'POST', '/api/migration/recover', {
        body: { migrationId: plan.value.planId, confirm: true },
      });
      expect(rejected.json()).toMatchObject({ ok: false, errorKind: 'locked' });
      // 锁原样保留：不自动解锁。
      expect(await readFile(join(root, '.lock'), 'utf8')).toBe(lockBefore);
    } finally {
      await stopServer(server, root);
    }
  });
});
