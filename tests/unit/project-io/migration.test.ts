import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  applyProjectMigration,
  planProjectMigration,
  readPageDocument,
  readProjectDocument,
  recoverProjectMigration,
  stableJson,
  txnDirPath,
  writeFrontMatter,
  writeTextAtomic,
} from '../../../packages/project-io/src/index.js';
import type { ProjectMigrationError } from '../../../packages/project-io/src/index.js';
import { makeTempDir, removeTempDir, sampleProject, ULID } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  for (const dir of created.splice(0)) await removeTempDir(dir);
});

async function createV1Project(root: string) {
  await writeFile(join(root, 'project.json'), `${JSON.stringify(sampleProject())}\n`, 'utf8');
  const pages = join(root, 'content', 'pages');
  await mkdir(pages, { recursive: true });
  await writeFile(
    join(pages, `${ULID}.md`),
    writeFrontMatter(
      {
        id: ULID,
        kind: 'gallery',
        parentId: null,
        title: '作品',
        intro: { zh: '精选' },
        modules: [
          {
            type: 'gallery',
            title: '全部作品',
            source: { mode: 'fixed', workIds: [ULID] },
          },
        ],
        inNavigation: true,
        order: 0,
        withdrawn: false,
        layoutId: 'old-page-layout',
      },
      '# 原始正文\n',
    ),
    'utf8',
  );
}

describe('W16 v1 to v2 migration', () => {
  it('plans system legacy blocks and preserves body/layout metadata', async () => {
    const root = await makeTempDir('migration', created);
    await createV1Project(root);

    const planned = await planProjectMigration(root);
    expect(planned.ok).toBe(true);
    if (!planned.ok || planned.value.status !== 'planned') throw new Error('unreachable');
    expect(planned.value.plan.summary).toEqual({
      pageCount: 1,
      moduleCount: 1,
      legacyBodyCount: 1,
      legacyLayoutCount: 1,
    });
    expect(planned.value.plan.pages[0]).toMatchObject({
      legacyLayoutId: 'old-page-layout',
      hasLegacyBody: true,
    });
    expect(planned.value.plan.pages[0]?.nextText).toContain('system.legacy-module');
    expect(planned.value.plan.pages[0]?.nextText).toContain('old-page-layout');
    expect(planned.value.plan.pages[0]?.nextText).toContain('原始正文');
  });

  it('requires explicit confirmation and detects source conflicts before writing', async () => {
    const root = await makeTempDir('migration', created);
    await createV1Project(root);
    const planned = await planProjectMigration(root);
    if (!planned.ok || planned.value.status !== 'planned') throw new Error('unreachable');

    await expect(
      applyProjectMigration(
        root,
        planned.value.plan,
        { appVersion: '0.0.0' },
        {
          confirm: false,
          allowLegacyStyleFamily: false,
        },
      ),
    ).rejects.toMatchObject({ reason: 'confirmation-required' });

    const changedProject = sampleProject({
      site: { ...sampleProject().site, name: '外部修改' },
    });
    await writeFile(join(root, 'project.json'), `${JSON.stringify(changedProject)}\n`, 'utf8');
    await expect(
      applyProjectMigration(
        root,
        planned.value.plan,
        { appVersion: '0.0.0' },
        {
          confirm: true,
          allowLegacyStyleFamily: true,
        },
      ),
    ).rejects.toMatchObject<Partial<ProjectMigrationError>>({ reason: 'conflict' });
  });

  it('applies the confirmed migration under the lock and leaves a readable v2 project', async () => {
    const root = await makeTempDir('migration', created);
    await createV1Project(root);
    const planned = await planProjectMigration(root);
    if (!planned.ok || planned.value.status !== 'planned') throw new Error('unreachable');

    const applied = await applyProjectMigration(
      root,
      planned.value.plan,
      { appVersion: '0.0.0', mode: 'process' },
      { confirm: true, allowLegacyStyleFamily: true },
    );
    expect(applied.ok).toBe(true);
    if (!applied.ok) throw new Error('unreachable');
    expect(applied.value.status).toBe('applied');

    const project = await readProjectDocument(root);
    expect(project.ok).toBe(true);
    if (!project.ok) throw new Error('unreachable');
    expect(project.value.kind).toBe('v2');
    const page = await readPageDocument(root, ULID);
    expect(page.kind).toBe('v2');
    if (page.kind !== 'v2') throw new Error('unreachable');
    expect(page.value.layout.blocks.length).toBe(3);
    expect(page.body).toBe('# 原始正文\n');
    expect(
      await readFile(
        join(root, 'migrations', planned.value.plan.migrationId, 'manifest.json'),
        'utf8',
      ),
    ).toContain('applied');
  });

  it('recovers a residual old-format transaction (disk at the preimage) without automatic cleanup', async () => {
    // 旧格式现场兼容（ADR-0079）：manifest 无 preimageBase，前像仍在 .txn/<id>/ 下。
    const root = await makeTempDir('migration', created);
    const migrationId = 'residual-migration';
    const projectPath = join(root, 'project.json');
    const original = `${JSON.stringify(sampleProject())}\n`;
    await writeFile(projectPath, original, 'utf8');

    const transactionRoot = join(txnDirPath(root), migrationId);
    await writeTextAtomic(join(transactionRoot, 'preimage', 'project.json'), original);
    await writeTextAtomic(
      join(transactionRoot, 'manifest.json'),
      stableJson({
        schemaVersion: 1,
        migrationId,
        status: 'writing',
        files: [
          {
            relativePath: 'project.json',
            sourceSha256: createHash('sha256').update(original, 'utf8').digest('hex'),
            nextSha256: 'b'.repeat(64),
            preimagePath: 'preimage/project.json',
          },
        ],
      }),
    );

    const recovered = await recoverProjectMigration(root, migrationId, { appVersion: '0.0.0' });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value.status).toBe('recovered');
    expect(await readFile(projectPath, 'utf8')).toBe(original);
    expect(await readFile(join(transactionRoot, 'manifest.json'), 'utf8')).toContain('recovered');
  });

  it('blocks recovery before overwriting when the disk holds a third-party edit (ADR-0079)', async () => {
    // Q07 冲突-A：盘面既非前像也非 next（伪造的半写内容）→ 恢复前整体阻断，零覆盖。
    const root = await makeTempDir('migration', created);
    const migrationId = 'residual-third-party';
    const projectPath = join(root, 'project.json');
    const original = `${JSON.stringify(sampleProject())}\n`;
    const thirdParty = 'partially-written';
    await writeFile(projectPath, thirdParty, 'utf8');

    const transactionRoot = join(txnDirPath(root), migrationId);
    await writeTextAtomic(join(transactionRoot, 'preimage', 'project.json'), original);
    await writeTextAtomic(
      join(transactionRoot, 'manifest.json'),
      stableJson({
        schemaVersion: 1,
        migrationId,
        status: 'writing',
        files: [
          {
            relativePath: 'project.json',
            sourceSha256: createHash('sha256').update(original, 'utf8').digest('hex'),
            nextSha256: 'b'.repeat(64),
            preimagePath: 'preimage/project.json',
          },
        ],
      }),
    );

    let error: unknown;
    try {
      await recoverProjectMigration(root, migrationId, { appVersion: '0.0.0' });
    } catch (caught) {
      error = caught;
    }
    expect((error as ProjectMigrationError).reason).toBe('edit-conflict');
    expect((error as ProjectMigrationError).conflicts).toEqual([
      {
        relativePath: 'project.json',
        actualSha256: createHash('sha256').update(thirdParty, 'utf8').digest('hex'),
      },
    ]);
    // 现场（半写内容与前像）原样保留，事务记录未被改写。
    expect(await readFile(projectPath, 'utf8')).toBe(thirdParty);
    expect(await readFile(join(transactionRoot, 'preimage', 'project.json'), 'utf8')).toBe(
      original,
    );
    expect(await readFile(join(transactionRoot, 'manifest.json'), 'utf8')).toContain('writing');
  });
});
