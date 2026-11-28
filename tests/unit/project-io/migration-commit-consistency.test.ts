import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as atomicModule from '../../../packages/project-io/src/atomic.js';
import {
  applyProjectMigration,
  migrationManifestPath,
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

/**
 * G08 提交窗口一致性：审计 manifest（migrations/<id>/manifest.json，applied）与事务
 * manifest（.txn/<id>/manifest.json）在提交点附近的配合必须以真实盘面指纹裁决。
 *
 * 局部注入范围（诚实清单）：本文件对 project-io 的原子写工具做了模块级包装，默认
 * **透传真实实现**；仅 3a/3b 两个用例在包装层内对「.txn/<id>/manifest.json 上写入
 * committed 状态」这一具体写点注入错误（3a 首次、3b 每次），其余读写、plan、apply
 * 主体、recover、schema 与锁全部真实执行。其余用例零注入。中断现场一律为按真实
 * 落盘形状构造的「构造中断状态/真实恢复」，不称 OS 进程崩溃实测。
 */
const commitInjection = vi.hoisted(() => ({
  active: false,
  root: '',
  hits: 0,
  maxHits: Number.POSITIVE_INFINITY,
}));

vi.mock('../../../packages/project-io/src/atomic.js', async (importOriginal) => {
  const actual = await importOriginal<typeof atomicModule>();
  const isTxnCommitMarkerWrite = (target: string, content: string): boolean => {
    if (!commitInjection.active) return false;
    if (!target.startsWith(commitInjection.root)) return false;
    if (!target.includes('.txn') || !target.endsWith('manifest.json')) return false;
    try {
      const parsed = JSON.parse(content) as { schemaVersion?: number; status?: string };
      return parsed.schemaVersion === 1 && parsed.status === 'committed';
    } catch {
      return false;
    }
  };
  const guardedWrite = async (target: string, content: string): Promise<void> => {
    if (isTxnCommitMarkerWrite(target, content)) {
      commitInjection.hits += 1;
      if (commitInjection.hits <= commitInjection.maxHits) {
        throw new Error('injected commit-marker write failure');
      }
    }
    await actual.writeTextAtomic(target, content);
  };
  return { ...actual, writeTextAtomic: guardedWrite };
});

const created: string[] = [];

afterEach(async () => {
  commitInjection.active = false;
  commitInjection.root = '';
  commitInjection.hits = 0;
  commitInjection.maxHits = Number.POSITIVE_INFINITY;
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

function posixPath(path: string): string {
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

/** 按 apply 的真实落盘形状写审计 manifest（applied）。 */
async function stageAuditManifest(root: string, plan: ProjectMigrationPlan): Promise<string> {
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
  const text = stableJson({
    schemaVersion: 1,
    migrationId: plan.migrationId,
    from: 1,
    to: 2,
    status: 'applied',
    files,
    summary: plan.summary,
  });
  const path = migrationManifestPath(root, plan.migrationId);
  await writeTextAtomic(path, text);
  return text;
}

/** 按 apply 的真实落盘形状写审计 manifest（applied），files 允许注入畸形项。 */
async function stageAuditManifestWith(
  root: string,
  plan: ProjectMigrationPlan,
  mutate: (files: Array<Record<string, unknown>>) => unknown[],
): Promise<void> {
  const files: Array<Record<string, unknown>> = [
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
  const text = stableJson({
    schemaVersion: 1,
    migrationId: plan.migrationId,
    from: 1,
    to: 2,
    status: 'applied',
    files: mutate(files),
    summary: plan.summary,
  });
  await writeTextAtomic(migrationManifestPath(root, plan.migrationId), text);
}

/** 按 apply 的真实落盘顺序把 project 与 pages 写成迁移后版本（构造 G08 中断现场）。 */
async function writeDiskAtNext(root: string, plan: ProjectMigrationPlan): Promise<void> {
  for (const page of plan.pages) {
    await writeTextAtomic(join(root, ...page.relativePath.split('/')), page.nextText);
  }
  await writeTextAtomic(join(root, 'project.json'), plan.nextProjectText);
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

interface TreeSnapshot {
  dirs: string[];
  json: string[];
  md: string[];
  jpg: string[];
  txt: string[];
  other: string[];
}

/** 全树分列快照：目录集合与按类型分列的文件集合（相对 posix 路径，排序后比较）。 */
async function snapshotTree(root: string): Promise<TreeSnapshot> {
  const dirs: string[] = [];
  const buckets: Record<'json' | 'md' | 'jpg' | 'txt' | 'other', string[]> = {
    json: [],
    md: [],
    jpg: [],
    txt: [],
    other: [],
  };
  const walk = async (relative: string): Promise<void> => {
    const entries = await readdir(join(root, relative), { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const child = relative === '' ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        dirs.push(posixPath(child));
        await walk(child);
      } else if (entry.isFile()) {
        if (child.endsWith('.json')) buckets.json.push(posixPath(child));
        else if (child.endsWith('.md')) buckets.md.push(posixPath(child));
        else if (child.endsWith('.jpg')) buckets.jpg.push(posixPath(child));
        else if (child.endsWith('.txt')) buckets.txt.push(posixPath(child));
        else buckets.other.push(posixPath(child));
      }
    }
  };
  await walk('');
  return { dirs: dirs.sort(), ...buckets };
}

async function stageG08Window(root: string, plan: ProjectMigrationPlan): Promise<void> {
  await stageWritingTransaction(root, plan);
  await writeDiskAtNext(root, plan);
}

/** 助手自证：断言 G08 中间态确实成立（盘面 next + 审计 applied + 事务 writing）。 */
async function assertG08IntermediateState(root: string, plan: ProjectMigrationPlan): Promise<void> {
  expect(await readManifestStatus(root, plan.migrationId)).toBe('writing');
  const audit = await readFile(migrationManifestPath(root, plan.migrationId), 'utf8');
  expect((JSON.parse(audit) as { status: string }).status).toBe('applied');
  expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(plan.nextProjectText);
  for (const page of plan.pages) {
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(page.nextText);
  }
}

describe('W16 G08 migration commit window consistency', () => {
  it('recovers the audit-applied/txn-writing window to committed without rollback', async () => {
    const root = await makeTempDir('migration-commit-consistency', created);
    const { projectText, pageText } = await createV1Project(root);
    const plan = await getPlan(root);
    await stageG08Window(root, plan);
    const auditBefore = await stageAuditManifest(root, plan);
    await assertG08IntermediateState(root, plan);

    const page = plan.pages[0];
    if (!page) throw new Error('unreachable');
    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value).toEqual({ status: 'already-committed', migrationId: plan.migrationId });

    // 盘面保持迁移后版本，不回滚到 v1。
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(plan.nextProjectText);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(page.nextText);
    // 事务补标 committed，审计逐字节不变。
    expect(await readManifestStatus(root, plan.migrationId)).toBe('committed');
    expect(await readFile(migrationManifestPath(root, plan.migrationId), 'utf8')).toBe(auditBefore);

    // 真实 schema 复核：v2 项目与 v2 页面，地址/导航/正文未被意外改变。
    const doc = await readProjectDocument(root);
    expect(doc.ok).toBe(true);
    if (!doc.ok) throw new Error('unreachable');
    expect(doc.value.kind).toBe('v2');
    if (doc.value.kind !== 'v2') throw new Error('unreachable');
    expect(doc.value.value.addresses).toEqual(sampleProject().addresses);
    expect(doc.value.value.navigation).toEqual(sampleProject().navigation);
    const pageDoc = await readPageDocument(root, ULID);
    expect(pageDoc.kind).toBe('v2');
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toContain(
      '原始正文',
    );

    // v1 前像内容已不在盘面（迁移内容真实生效）。
    expect(await readFile(join(root, 'project.json'), 'utf8')).not.toBe(projectText);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).not.toBe(pageText);
  });

  it('an all-next disk without the audit manifest stays an incomplete migration (control)', async () => {
    const root = await makeTempDir('migration-commit-consistency', created);
    const { projectText, pageText } = await createV1Project(root);
    const plan = await getPlan(root);
    await stageWritingTransaction(root, plan);
    await writeDiskAtNext(root, plan);
    // 审计未落（不 stage）。

    const page = plan.pages[0];
    if (!page) throw new Error('unreachable');
    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value.status).toBe('recovered');
    // 未完成即回滚：盘面回到 v1，无审计记录误报。
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(projectText);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(pageText);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('recovered');
    await expect(readFile(migrationManifestPath(root, plan.migrationId), 'utf8')).rejects.toThrow();
    const doc = await readProjectDocument(root);
    expect(doc.ok).toBe(true);
    if (!doc.ok) throw new Error('unreachable');
    expect(doc.value.kind).toBe('v1');
  });

  it('a failed commit-marker write after the audit retries and still reports applied', async () => {
    const root = await makeTempDir('migration-commit-consistency', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    const page = plan.pages[0];
    if (!page) throw new Error('unreachable');

    commitInjection.active = true;
    commitInjection.root = root;
    commitInjection.hits = 0;
    commitInjection.maxHits = 1; // 只拦第一次 committed 标记写，重试放行。
    const applied = await applyProjectMigration(
      root,
      plan,
      { appVersion: '0.0.0' },
      { confirm: true, allowLegacyStyleFamily: true },
    );
    commitInjection.active = false;

    expect(applied.ok).toBe(true);
    if (!applied.ok) throw new Error('unreachable');
    expect(applied.value.status).toBe('applied');
    expect(applied.value.migrationId).toBe(plan.migrationId);
    // 终态三个记录一致：盘面 v2、事务 committed、审计 applied。
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(plan.nextProjectText);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(page.nextText);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('committed');
    const audit = await readFile(migrationManifestPath(root, plan.migrationId), 'utf8');
    expect((JSON.parse(audit) as { status: string }).status).toBe('applied');
  });

  it('a persistently failing commit-marker write keeps the migrated disk and recovers to committed', async () => {
    const root = await makeTempDir('migration-commit-consistency', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    const page = plan.pages[0];
    if (!page) throw new Error('unreachable');

    commitInjection.active = true;
    commitInjection.root = root;
    commitInjection.hits = 0;
    commitInjection.maxHits = Number.POSITIVE_INFINITY; // 每次committed标记写都失败。
    let applyError: unknown;
    try {
      await applyProjectMigration(
        root,
        plan,
        { appVersion: '0.0.0' },
        { confirm: true, allowLegacyStyleFamily: true },
      );
    } catch (error) {
      applyError = error;
    }
    commitInjection.active = false;
    expect(applyError).toBeDefined();

    // 审计已落 = 迁移实质完成：不回滚，盘面保持 v2，事务停在 writing。
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(plan.nextProjectText);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(page.nextText);
    const audit = await readFile(migrationManifestPath(root, plan.migrationId), 'utf8');
    expect((JSON.parse(audit) as { status: string }).status).toBe('applied');
    expect(await readManifestStatus(root, plan.migrationId)).toBe('writing');

    // recover 以盘面指纹收尾：补标 committed，不回滚。
    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value.status).toBe('already-committed');
    expect(await readManifestStatus(root, plan.migrationId)).toBe('committed');
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(plan.nextProjectText);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(page.nextText);
  });

  it('a legacy misreported site recovers idempotently and keeps the on-disk audit (control)', async () => {
    // 构造中断状态（模拟旧实现遗留的存量误报现场）/真实恢复：盘面 v1 + 审计 applied + 事务 writing。
    const root = await makeTempDir('migration-commit-consistency', created);
    const { projectText, pageText } = await createV1Project(root);
    const plan = await getPlan(root);
    await stageWritingTransaction(root, plan);
    await stageAuditManifest(root, plan);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('writing');

    const page = plan.pages[0];
    if (!page) throw new Error('unreachable');
    const auditBefore = await readFile(migrationManifestPath(root, plan.migrationId), 'utf8');
    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value.status).toBe('recovered');
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(projectText);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(pageText);
    expect(await readManifestStatus(root, plan.migrationId)).toBe('recovered');
    // 冻结规格 §15：失败/中断不删除现场——审计文件保留且未被改写。
    expect(await readFile(migrationManifestPath(root, plan.migrationId), 'utf8')).toBe(auditBefore);
  });

  it('post-commit edits survive further recovery after the window closes', async () => {
    const root = await makeTempDir('migration-commit-consistency', created);
    await createV1Project(root);
    const plan = await getPlan(root);
    const page = plan.pages[0];
    if (!page) throw new Error('unreachable');
    await stageG08Window(root, plan);
    await stageAuditManifest(root, plan);

    const first = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error('unreachable');
    expect(first.value.status).toBe('already-committed');
    expect(await readManifestStatus(root, plan.migrationId)).toBe('committed');

    // 幂等：二次 recover 零字节变化。
    const projectBefore = await readFile(join(root, 'project.json'), 'utf8');
    const pageBefore = await readFile(join(root, ...page.relativePath.split('/')), 'utf8');
    const auditBefore = await readFile(migrationManifestPath(root, plan.migrationId), 'utf8');
    const second = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error('unreachable');
    expect(second.value.status).toBe('already-committed');
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(projectBefore);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(pageBefore);
    expect(await readFile(migrationManifestPath(root, plan.migrationId), 'utf8')).toBe(auditBefore);

    // committed 后的新编辑：project 与 page 双编辑，再 recover 必须保留。
    const editedProject = await editProjectName(root, '改名后的站点');
    const editedPage = pageBefore.replace('全部作品', '改名后的作品');
    await writeTextAtomic(join(root, ...page.relativePath.split('/')), editedPage);
    const third = await recoverProjectMigration(root, plan.migrationId, { appVersion: '0.0.0' });
    expect(third.ok).toBe(true);
    if (!third.ok) throw new Error('unreachable');
    expect(third.value.status).toBe('already-committed');
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(editedProject);
    expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(editedPage);
    // 资产字节不变，地址/导航保持，指纹前后一致。
    expect(await readFile(join(root, 'assets', 'original.jpg'))).toEqual(IMAGE_BYTES);
    const doc = await readProjectDocument(root);
    expect(doc.ok).toBe(true);
    if (!doc.ok) throw new Error('unreachable');
    expect(doc.value.kind).toBe('v2');
    if (doc.value.kind !== 'v2') throw new Error('unreachable');
    expect(doc.value.value.addresses).toEqual(sampleProject().addresses);
    expect(doc.value.value.navigation).toEqual(sampleProject().navigation);
    expect(sha256(await readFile(join(root, 'project.json'), 'utf8'))).toBe(sha256(editedProject));
    expect(sha256(await readFile(join(root, ...page.relativePath.split('/')), 'utf8'))).toBe(
      sha256(editedPage),
    );
    const pageDoc = await readPageDocument(root, ULID);
    expect(pageDoc.kind).toBe('v2');
    expect(await readManifestStatus(root, plan.migrationId)).toBe('committed');
  });

  it('recovery after the window keeps the tree inventory, sentinels, records and lock state', async () => {
    const root = await makeTempDir('migration-commit-consistency', created);
    await createV1Project(root);
    await writeFile(join(root, 'assets', 'sentinel.txt'), 'sentinel-asset', 'utf8');
    await writeFile(join(root, 'content', 'sentinel.txt'), 'sentinel-content', 'utf8');
    const plan = await getPlan(root);
    await stageG08Window(root, plan);
    await stageAuditManifest(root, plan);
    // setup（比较基线之前）：助手自证中间态 + 此时无锁文件。
    await assertG08IntermediateState(root, plan);
    await expect(readFile(join(root, '.lock'), 'utf8')).rejects.toThrow();

    const before = await snapshotTree(root);
    const auditBefore = await readFile(migrationManifestPath(root, plan.migrationId), 'utf8');

    const recovered = await recoverProjectMigration(root, plan.migrationId, {
      appVersion: '0.0.0',
    });
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) throw new Error('unreachable');
    expect(recovered.value.status).toBe('already-committed');

    const after = await snapshotTree(root);
    expect(after.dirs).toEqual(before.dirs);
    expect(after.json).toEqual(before.json);
    expect(after.md).toEqual(before.md);
    expect(after.jpg).toEqual(before.jpg);
    expect(after.txt).toEqual(before.txt);
    expect(after.other).toEqual(before.other);
    // 目录哨兵存留。
    expect(await readFile(join(root, 'assets', 'sentinel.txt'), 'utf8')).toBe('sentinel-asset');
    expect(await readFile(join(root, 'content', 'sentinel.txt'), 'utf8')).toBe('sentinel-content');
    // 事务/审计记录分列：事务 committed、审计逐字节不变。
    expect(await readManifestStatus(root, plan.migrationId)).toBe('committed');
    expect(await readFile(migrationManifestPath(root, plan.migrationId), 'utf8')).toBe(auditBefore);
    // 项目锁释放：recover 结束后 .lock 不存在。
    await expect(readFile(join(root, '.lock'), 'utf8')).rejects.toThrow();
  });

  it('a malformed audit manifest (null/missing/mistyped file record) recovers as incomplete without a bare TypeError', async () => {
    // G08 返修回归断言：审计 files 里缺失、空值或字段类型错误的文件项让整份审计
    // 视为不可信，走既有未完成迁移恢复；不得抛出裸 TypeError。
    const malformedCases: Array<(files: Array<Record<string, unknown>>) => unknown[]> = [
      (files) => [null, ...files.slice(1)], // 空值
      (files) => [{ relativePath: 'project.json' }, ...files.slice(1)], // 缺字段
      (files) => [{ ...files[0], nextSha256: 123 }, ...files.slice(1)], // 字段类型错
    ];
    for (const [, mutate] of malformedCases.entries()) {
      const root = await makeTempDir('migration-commit-consistency', created);
      const { projectText, pageText } = await createV1Project(root);
      const plan = await getPlan(root);
      await stageWritingTransaction(root, plan);
      await writeDiskAtNext(root, plan);
      await stageAuditManifestWith(root, plan, mutate);
      // 助手自证：畸形审计在场（applied 形态）、事务 writing、盘面已是迁移后版本。
      expect(await readManifestStatus(root, plan.migrationId)).toBe('writing');
      expect(
        (
          JSON.parse(await readFile(migrationManifestPath(root, plan.migrationId), 'utf8')) as {
            status: string;
          }
        ).status,
      ).toBe('applied');

      const page = plan.pages[0];
      if (!page) throw new Error('unreachable');
      const recovered = await recoverProjectMigration(root, plan.migrationId, {
        appVersion: '0.0.0',
      });
      expect(recovered.ok).toBe(true);
      if (!recovered.ok) throw new Error('unreachable');
      expect(recovered.value.status).toBe('recovered');
      // 不可信审计 → 未完成迁移：盘面回滚到 v1，事务 recovered。
      expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(projectText);
      expect(await readFile(join(root, ...page.relativePath.split('/')), 'utf8')).toBe(pageText);
      expect(await readManifestStatus(root, plan.migrationId)).toBe('recovered');
      // §15：失败/中断不删除现场——畸形审计文件保留。
      expect(await readFile(migrationManifestPath(root, plan.migrationId), 'utf8')).toContain(
        '"status": "applied"',
      );
    }
  });
});
