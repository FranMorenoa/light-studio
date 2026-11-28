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
import type { ProjectMigrationPlan } from '../../../packages/project-io/src/index.js';
import { makeTempDir, removeTempDir, sampleProject, ULID } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  for (const dir of created.splice(0)) await removeTempDir(dir);
});

const BODY =
  '# 原始正文\n\n## 章节 A {#section-a}\n\n[跳到章节 B](#section-b)\n\n' +
  '![原图](../../assets/original.jpg)\n\n## 章节 B {#section-b}\n\n正文结束。\n';

const IMAGE_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);

function sha256(text: string | Buffer): string {
  return createHash('sha256').update(text).digest('hex');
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

async function getPlan(root: string): Promise<ProjectMigrationPlan> {
  const planned = await planProjectMigration(root);
  expect(planned.ok).toBe(true);
  if (!planned.ok || planned.value.status !== 'planned') throw new Error('unreachable');
  return planned.value.plan;
}

/** 按 apply 的真实落盘形状搭一个 writing 状态的事务现场（前像 + manifest）。 */
async function stageWritingTransaction(root: string, plan: ProjectMigrationPlan): Promise<void> {
  const txn = join(txnDirPath(root), plan.migrationId);
  const files = [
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
  await writeTextAtomic(join(txn, 'preimage', 'project.json'), plan.sourceProjectText);
  for (const page of plan.pages) {
    await writeTextAtomic(join(txn, 'preimage', page.relativePath), page.sourceText);
  }
  await writeTextAtomic(
    join(txn, 'manifest.json'),
    stableJson({ schemaVersion: 1, migrationId: plan.migrationId, status: 'writing', files }),
  );
}

async function readManifestStatus(root: string, migrationId: string): Promise<string> {
  const text = await readFile(join(txnDirPath(root), migrationId, 'manifest.json'), 'utf8');
  return (JSON.parse(text) as { status: string }).status;
}

async function editProjectName(root: string, name: string): Promise<string> {
  const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
    site: { name: string };
  };
  project.site.name = name;
  const text = `${JSON.stringify(project)}\n`;
  await writeFile(join(root, 'project.json'), text, 'utf8');
  return text;
}

describe('W16 migration recovery closure', () => {
  it('planning keeps every v1 byte unchanged (project, pages, assets)', async () => {
    const root = await makeTempDir('migration-recovery', created);
    const { projectText, pageText } = await createV1Project(root);

    const plan = await getPlan(root);
    expect(plan.summary.pageCount).toBe(1);
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(projectText);
    expect(await readFile(join(root, 'content', 'pages', `${ULID}.md`), 'utf8')).toBe(pageText);
    expect(await readFile(join(root, 'assets', 'original.jpg'))).toEqual(IMAGE_BYTES);
  });

  it('recovers a mid-write crash across project and pages byte-exactly', async () => {
    const root = await makeTempDir('migration-recovery', created);
    const { projectText, pageText } = await createV1Project(root);
    const plan = await getPlan(root);
    await stageWritingTransaction(root, plan);

    const page = plan.pages[0];
    if (!page) throw new Error('unreachable');
    // 原子写下真实的中断面只有 source 或 next：apply 先写页面再写 project，
    // 这里模拟「页面已写、project 的原子写还没发生」。
    await writeTextAtomic(join(root, ...page.relativePath.split('/')), page.nextText);

    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value.status).toBe('recovered');
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(projectText);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(pageText);
    expect(await readFile(join(root, 'assets', 'original.jpg'))).toEqual(IMAGE_BYTES);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('recovered');

    const project = await readProjectDocument(root);
    expect(project.ok).toBe(true);
    if (!project.ok) throw new Error('unreachable');
    expect(project.value.kind).toBe('v1');
    expect(project.value.value.addresses).toEqual(sampleProject().addresses);
    const restoredPage = await readPageDocument(root, ULID);
    expect(restoredPage.kind).toBe('v1');
    expect(restoredPage.body).toBe(BODY);
  });

  it('recovery is idempotent and never clobbers edits made after recovery', async () => {
    const root = await makeTempDir('migration-recovery', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    await stageWritingTransaction(root, plan);

    const first = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(first.ok).toBe(true);
    const edited = await editProjectName(root, '恢复后的新编辑');

    const second = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(second.ok).toBe(true);
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(edited);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('recovered');
  });

  it('a failed transaction (already restored by apply) never clobbers later edits', async () => {
    const root = await makeTempDir('migration-recovery', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    await stageWritingTransaction(root, plan);
    const manifestPath = join(txnDirPath(root), plan.migrationId, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>;
    manifest['status'] = 'failed';
    manifest['error'] = 'simulated write failure after restore';
    await writeTextAtomic(manifestPath, stableJson(manifest));
    const edited = await editProjectName(root, '失败现场后的新编辑');

    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(edited);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('failed');
  });

  it('committed migration recovery is a no-op that preserves post-commit edits', async () => {
    const root = await makeTempDir('migration-recovery', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    const applied = await applyProjectMigration(
      root,
      plan,
      { appVersion: '0.0.0' },
      { confirm: true, allowLegacyStyleFamily: true },
    );
    expect(applied.ok).toBe(true);
    const edited = await editProjectName(root, '提交后的新编辑');

    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value.status).toBe('already-committed');
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(edited);
  });

  it('applied migration preserves addresses, body anchors and original assets; fingerprints match disk', async () => {
    const root = await makeTempDir('migration-recovery', created);
    const { projectText } = await createV1Project(root);
    const plan = await getPlan(root);
    expect(sha256(projectText)).toBe(plan.sourceProjectSha256);

    const applied = await applyProjectMigration(
      root,
      plan,
      { appVersion: '0.0.0' },
      { confirm: true, allowLegacyStyleFamily: true },
    );
    expect(applied.ok).toBe(true);
    if (!applied.ok) throw new Error('unreachable');

    const project = await readProjectDocument(root);
    expect(project.ok).toBe(true);
    if (!project.ok) throw new Error('unreachable');
    expect(project.value.kind).toBe('v2');
    if (project.value.kind !== 'v2') throw new Error('unreachable');
    expect(project.value.value.addresses).toEqual(sampleProject().addresses);
    expect(project.value.value.navigation).toEqual(sampleProject().navigation);

    const page = await readPageDocument(root, ULID);
    expect(page.kind).toBe('v2');
    expect(page.body).toBe(BODY);
    expect(await readFile(join(root, 'assets', 'original.jpg'))).toEqual(IMAGE_BYTES);

    const audit = JSON.parse(
      await readFile(join(root, 'migrations', plan.migrationId, 'manifest.json'), 'utf8'),
    ) as { status: string; files: { relativePath: string; nextSha256: string }[] };
    expect(audit.status).toBe('applied');
    for (const file of audit.files) {
      const disk = await readFile(join(root, ...file.relativePath.split('/')), 'utf8');
      expect(sha256(disk)).toBe(file.nextSha256);
    }
  });
});

/**
 * 按给定状态搭现场（前像已写、目标文件未改写），用来构造「中断发生在某一步」的磁盘状态。
 * 与 `stageWritingTransaction` 的差别只是 manifest 的 `status`，那份既有夹具保持逐字不动。
 */
async function stageTransactionAt(
  root: string,
  plan: ProjectMigrationPlan,
  status: 'prepared' | 'writing',
): Promise<void> {
  const txn = join(txnDirPath(root), plan.migrationId);
  const files = [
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
  await writeTextAtomic(join(txn, 'preimage', 'project.json'), plan.sourceProjectText);
  for (const page of plan.pages) {
    await writeTextAtomic(join(txn, 'preimage', page.relativePath), page.sourceText);
  }
  await writeTextAtomic(
    join(txn, 'manifest.json'),
    stableJson({ schemaVersion: 1, migrationId: plan.migrationId, status, files }),
  );
}

interface TransactionManifestOnDisk {
  status: string;
  files: { relativePath: string; sourceSha256: string; nextSha256: string }[];
}

async function readTxnManifest(
  root: string,
  migrationId: string,
): Promise<TransactionManifestOnDisk> {
  return JSON.parse(
    await readFile(join(txnDirPath(root), migrationId, 'manifest.json'), 'utf8'),
  ) as TransactionManifestOnDisk;
}

async function snapshotBytes(root: string): Promise<{
  project: Buffer;
  page: Buffer;
  asset: Buffer;
}> {
  return {
    project: await readFile(join(root, 'project.json')),
    page: await readFile(join(root, 'content', 'pages', `${ULID}.md`)),
    asset: await readFile(join(root, 'assets', 'original.jpg')),
  };
}

describe('W16 migration recovery acceptance (A domain)', () => {
  it('A-UNIT-01 recovers a mid-write state that only reached project.json', async () => {
    const root = await makeTempDir('migration-recovery', created);
    const { projectText, pageText } = await createV1Project(root);
    const plan = await getPlan(root);
    await stageTransactionAt(root, plan, 'writing');
    // 真实 apply 的顺序是「先页面、后 project.json」；这里模拟只落到 project.json 的最小中断面。
    await writeFile(join(root, 'project.json'), plan.nextProjectText, 'utf8');
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(plan.nextProjectText);

    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value).toEqual({ status: 'recovered', migrationId: plan.migrationId });

    expect(await readFile(join(root, 'project.json'))).toEqual(Buffer.from(projectText, 'utf8'));
    expect(await readFile(join(root, 'content', 'pages', `${ULID}.md`))).toEqual(
      Buffer.from(pageText, 'utf8'),
    );
    expect(await readManifestStatus(root, plan.migrationId)).toBe('recovered');
  });

  it('A-UNIT-02 recovering an untouched prepared transaction changes zero bytes', async () => {
    const root = await makeTempDir('migration-recovery', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    await stageTransactionAt(root, plan, 'prepared');
    const before = await snapshotBytes(root);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('prepared');

    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value).toEqual({ status: 'recovered', migrationId: plan.migrationId });

    const after = await snapshotBytes(root);
    expect(after.project).toEqual(before.project);
    expect(after.page).toEqual(before.page);
    expect(after.asset).toEqual(before.asset);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('recovered');
  });

  it('A-UNIT-03 a second recovery stays explicit and rewrites nothing', async () => {
    const root = await makeTempDir('migration-recovery', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    await stageTransactionAt(root, plan, 'writing');

    const first = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error('unreachable');
    expect(first.value.status).toBe('recovered');
    const afterFirst = await snapshotBytes(root);

    const second = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error('unreachable');
    expect(second.value).toEqual({ status: 'recovered', migrationId: plan.migrationId });

    const afterSecond = await snapshotBytes(root);
    expect(afterSecond.project).toEqual(afterFirst.project);
    expect(afterSecond.page).toEqual(afterFirst.page);
    expect(afterSecond.asset).toEqual(afterFirst.asset);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('recovered');
  });

  it('A-UNIT-04 page-body edits after a restore survive a further recovery', async () => {
    const root = await makeTempDir('migration-recovery', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    await stageTransactionAt(root, plan, 'writing');

    const first = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(first.ok).toBe(true);

    const pagePath = join(root, 'content', 'pages', `${ULID}.md`);
    const edited = `${await readFile(pagePath, 'utf8')}
## 新增章节 {#section-c}

[回跳章节 A](#section-a)
`;
    await writeFile(pagePath, edited, 'utf8');

    const second = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error('unreachable');
    expect(second.value.status).toBe('recovered');
    expect(await readFile(pagePath, 'utf8')).toBe(edited);

    const page = await readPageDocument(root, ULID);
    expect(page.body).toContain('## 新增章节 {#section-c}');
    expect(page.body).toContain('[回跳章节 A](#section-a)');
    expect(page.body).not.toBe(BODY);
  });

  it('A-UNIT-05 asset bytes replaced after a restore are never rolled back', async () => {
    const root = await makeTempDir('migration-recovery', created);
    const { projectText, pageText } = await createV1Project(root);
    const plan = await getPlan(root);
    await stageTransactionAt(root, plan, 'writing');

    const first = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(first.ok).toBe(true);

    const assetPath = join(root, 'assets', 'original.jpg');
    const replaced = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x43, 0x00, 0xff, 0xd9]);
    await writeFile(assetPath, replaced);

    const second = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error('unreachable');
    expect(second.value.status).toBe('recovered');
    expect(await readFile(assetPath)).toEqual(replaced);
    // 恢复后仍然不该碰「与事务无关的已恢复文件」：project / page 仍是 v1 原始字节。
    expect(await readFile(join(root, 'project.json'))).toEqual(Buffer.from(projectText, 'utf8'));
    expect(await readFile(join(root, 'content', 'pages', `${ULID}.md`))).toEqual(
      Buffer.from(pageText, 'utf8'),
    );
  });

  it('A-UNIT-06 recovered terminal state closes addresses, anchors, body and manifest hashes', async () => {
    const root = await makeTempDir('migration-recovery', created);
    const { projectText, pageText } = await createV1Project(root);
    const plan = await getPlan(root);
    await stageTransactionAt(root, plan, 'writing');
    await writeFile(join(root, 'project.json'), plan.nextProjectText, 'utf8');

    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);

    const project = await readProjectDocument(root);
    expect(project.ok).toBe(true);
    if (!project.ok) throw new Error('unreachable');
    expect(project.value.kind).toBe('v1');
    if (project.value.kind !== 'v1') throw new Error('unreachable');
    expect(project.value.value.addresses).toEqual(sampleProject().addresses);
    expect(project.value.value.navigation).toEqual(sampleProject().navigation);
    expect(project.value.rawText).toBe(projectText);

    const page = await readPageDocument(root, ULID);
    expect(page.kind).toBe('v1');
    expect(page.rawText).toBe(pageText);
    expect(page.body).toBe(BODY);
    for (const literal of [
      '## 章节 A {#section-a}',
      '## 章节 B {#section-b}',
      '[跳到章节 B](#section-b)',
      '![原图](../../assets/original.jpg)',
    ]) {
      expect(page.rawText).toContain(literal);
    }

    const manifest = await readTxnManifest(root, plan.migrationId);
    expect(manifest.status).toBe('recovered');
    expect(manifest.files.length).toBe(plan.pages.length + 1);
    for (const file of manifest.files) {
      const disk = await readFile(join(root, ...file.relativePath.split('/')));
      expect(sha256(disk)).toBe(file.sourceSha256);
    }
  });

  it('A-UNIT-07 recovery after commit keeps post-commit page edits and reports committed', async () => {
    const root = await makeTempDir('migration-recovery', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    const applied = await applyProjectMigration(
      root,
      plan,
      { appVersion: '0.0.0' },
      { confirm: true, allowLegacyStyleFamily: true },
    );
    expect(applied.ok).toBe(true);

    const pagePath = join(root, 'content', 'pages', `${ULID}.md`);
    const committedPage = await readFile(pagePath, 'utf8');
    const editedPage = `${committedPage}
## 提交后新增 {#post-commit}

[回跳](#section-a)
`;
    await writeFile(pagePath, editedPage, 'utf8');

    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value).toEqual({ status: 'already-committed', migrationId: plan.migrationId });
    expect(await readFile(pagePath, 'utf8')).toBe(editedPage);

    const page = await readPageDocument(root, ULID);
    expect(page.kind).toBe('v2');
    expect(page.body).toContain('## 提交后新增 {#post-commit}');
    const project = await readProjectDocument(root);
    expect(project.ok).toBe(true);
    if (!project.ok) throw new Error('unreachable');
    expect(project.value.kind).toBe('v2');
  });
});
