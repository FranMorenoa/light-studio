/**
 * W16 F1-B Stage B · 真实锁下的 v2 导入成功路径与失败补偿两分口径
 * （ADR-0084 / D-235；`apps/studio/src/server/import.ts` 的 `applyImport`）。
 *
 * 与 import-write-guard.test.ts（真实 HTTP、真实锁）互补：本文件**直调 `applyImport`**
 * 且**无任何 mock**——真实 `withWriteLock`（process 模式产品锁）、真实锁外选锁用途、
 * 真实锁内版本门、真实导入算法与落盘。它固定三组事实：
 *
 * 1. **成功路径**（T1-T4）：严格合法 v2 上导入成功——原件内容寻址落位、
 *    `content/assets.json` 整份 canonical 重写、`assets/public/<sha>/` 最小档缩略图、
 *    自动记录一笔只含 `content/assets.json` 的提交；导入不建作品；空批次是零写入
 *    空操作；同指纹批次按 duplicate 跳过且不产生提交。
 * 2. **锁冲突**（T5）：他人持锁时 `locked` 优先于一切业务动作，锁字节原样。
 * 3. **失败补偿**（T7a / T7b）：
 *    - T7a 自动记录失败（无本地 Git）：信封 env；索引回滚到导入前字节、原件保留、
 *      零提交；重导在 Git 恢复后可继续。
 *    - T7b 索引重写之前失败（缩略图写出失败）：原件已落盘、**索引未写**；把原件
 *      字节改坏后重导必须 `precondition/invalid-state` 拒绝，**不能**按文件名复用
 *      并写出成功索引；删除坏原件后重导才成功，且原件字节 = 指纹。
 * 当前范围只导照片（ADR-0084 / D-235），作品由 CLI `content work create` 后续创建。
 *
 * 「锁外判 v2 → 锁内盘面被换」的窗口由 import-v2-window.test.ts 以受控计数替身固定。
 * 全部等待只等可观察事件（applyImport 的 Promise 完成即锁已释放）；不 sleep。
 */

import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sha256File } from '../../../../packages/media/src/index.js';

import { AssetSchema } from '../../../../packages/core-schema/src/index.js';
import { canonicalJson, writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterEach, describe, expect, it } from 'vitest';

import {
  applyImport,
  type ImportApplyValue,
  type ImportDeps,
  type ImportResult,
} from '../../../../apps/studio/src/server/import.js';
import {
  freshDir,
  gitChangedPaths,
  gitCommitCount,
  gitShow,
  initGitRepo,
  makePng,
  TYPICAL_FIXTURE,
} from './helpers.js';

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

/** 目录不存在时返回空表（Windows 句柄容错交给 afterEach）。 */
async function readdirIfExists(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch {
    return [];
  }
}

/** 真实锁受控实例：typical 副本 + 合法 v2 项目文档（保留夹具素材与作品供对照）。 */
async function makeV2Root(name: string): Promise<string> {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  await writeProjectV2(root, {
    schemaVersion: 2,
    site: {
      name,
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: LEGACY_FAMILY,
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': {} },
  });
  // 自动记录需要真实 HEAD；不用手工提交或 --no-commit 代替。
  initGitRepo(root);
  roots.push(root);
  return root;
}

/** 一张可导入的源照片（项目树之外的隔离目录）。 */
async function photoDir(name: string, file: string, width: number, height: number, fill: number) {
  const dir = await freshDir(name);
  await mkdir(dir, { recursive: true });
  const target = join(dir, file);
  await writeFile(target, makePng(width, height, fill));
  return { dir, file: target };
}

/** 注入点：固定时钟 / 确定性 ULID / 写入路径收集器。 */
function makeDeps() {
  const written: string[] = [];
  let counter = 0;
  const deps: ImportDeps & { readonly written: readonly string[] } = {
    appVersion: '0.0.0-test',
    now: () => new Date('2026-11-20T00:00:00.000Z'),
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9EX${String(counter).padStart(3, '0')}`.slice(0, 26);
    },
    onFilesWritten: (paths) => {
      written.push(...paths);
    },
    written,
  };
  return deps;
}

/** 断言成功并返回成功载荷（保持产品信封类型，不在测试里造第二套形状）。 */
function expectOk(result: ImportResult<ImportApplyValue>): ImportApplyValue {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('unreachable: expected success');
  return result.value;
}

/** 断言 env 失败并返回 env 分支（skill-cli 判别联合按 errorKind 窄化）。 */
function expectEnvFailure(result: ImportResult<ImportApplyValue>): {
  readonly params?: { readonly reason?: string };
} {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('unreachable: expected failure');
  expect(result.errorKind).toBe('env');
  if (result.errorKind !== 'env') throw new Error('unreachable');
  return result;
}

/** 断言 locked 失败并返回 locked 分支（锁快照在 `lock` 字段）。 */
function expectLockedFailure(result: ImportResult<ImportApplyValue>): {
  readonly lock: unknown;
} {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('unreachable: expected failure');
  expect(result.errorKind).toBe('locked');
  if (result.errorKind !== 'locked') throw new Error('unreachable');
  return result;
}

async function readAssets(
  root: string,
): Promise<{ id: string; sha256: string; originalPath: string }[]> {
  return JSON.parse(await readFile(join(root, 'content', 'assets.json'), 'utf8')) as {
    id: string;
    sha256: string;
    originalPath: string;
  }[];
}

async function workNames(root: string): Promise<string[]> {
  return (await readdirIfExists(join(root, 'content', 'works'))).filter((name) =>
    name.endsWith('.md'),
  );
}

const roots: string[] = [];

afterEach(async () => {
  // 收尾清场（stopServer 同款口径：删不掉就放弃，tests/.tmp 由仓库忽略、进程退出后
  // 句柄自释；freshDir 下轮自带 rm force）。
  for (const root of roots.splice(0)) {
    try {
      await rm(root, { recursive: true, force: true });
    } catch {
      // 留给下一轮 freshDir。
    }
  }
});

describe('真实锁 v2 成功路径（ADR-0084 / D-235）', () => {
  it('T1 正常批次：原件、索引 canonical、缩略图、自动记录全部落盘，导入不建作品', async () => {
    const root = await makeV2Root('v2-apply-t1');
    const photos = await photoDir('v2-apply-t1-photos', 'alpha.png', 10, 6, 60);
    const deps = makeDeps();
    const assetsBefore = await readAssets(root);
    const worksBefore = await workNames(root);
    const commitsBefore = gitCommitCount(root);

    const ok = expectOk(
      await applyImport(root, { directory: photos.dir, files: [photos.file] }, deps),
    );
    expect(ok.imported.length).toBe(1);
    expect(ok.skipped).toEqual([]);
    const entry = ok.imported[0]!;
    expect(entry.workId).toBeNull();

    // 原件：内容寻址名 + 字节与源图一致 + originalPath 相对 POSIX。
    const originalAbs = join(root, ...entry.originalPath.split('/'));
    expect(entry.originalPath).toBe(`assets/originals/${entry.sha256}.png`);
    expect((await readFile(originalAbs)).equals(await readFile(photos.file))).toBe(true);

    // 索引：整份 canonical JSON、条目数 +1、新条目通过 AssetSchema。
    const assets = await readAssets(root);
    const assetsRaw = await readFile(join(root, 'content', 'assets.json'), 'utf8');
    expect(assetsRaw).toBe(canonicalJson(assets));
    expect(assets.length).toBe(assetsBefore.length + 1);
    const parsedNew = AssetSchema.safeParse(assets.at(-1));
    expect(parsedNew.success).toBe(true);
    expect(assets.at(-1)?.sha256).toBe(entry.sha256);

    // 派生：assets/public/<sha>/ 至少一档缩略图（导入期最小档）。
    const variants = await readdir(join(root, 'assets', 'public', entry.sha256));
    expect(variants.length).toBeGreaterThan(0);

    // 作品：导入不建作品，目录与请求前一致。
    expect(await workNames(root)).toEqual(worksBefore);

    // 自动记录：一笔新提交，实际改动只有 assets.json；HEAD 索引含新素材。
    expect(gitCommitCount(root)).toBe(commitsBefore + 1);
    expect(gitChangedPaths(root)).toEqual(['content/assets.json']);
    const headAssets = JSON.parse(gitShow(root, 'HEAD:content/assets.json')) as { id: string }[];
    expect(headAssets.map((item) => item.id)).toContain(entry.assetId);

    // onFilesWritten 收到原件与索引路径（后台补齐与成功通知的依据）。
    expect(deps.written).toContain('content/assets.json');
    expect(deps.written).toContain(entry.originalPath);
    expect(deps.written.some((path) => path.startsWith('content/works/'))).toBe(false);

    // project.json 的版本字段保持 v2（导入不碰项目文档）。
    const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      schemaVersion: number;
    };
    expect(project.schemaVersion).toBe(2);
  });

  it('T2 只导照片：素材链落盘，works 目录零新增、workId 全空', async () => {
    const root = await makeV2Root('v2-apply-t2');
    const photos = await photoDir('v2-apply-t2-photos', 'beta.png', 8, 8, 30);
    const worksBefore = await workNames(root);

    const ok = expectOk(
      await applyImport(root, { directory: photos.dir, files: [photos.file] }, makeDeps()),
    );
    expect(ok.imported.length).toBe(1);
    expect(ok.imported[0]?.workId).toBeNull();
    expect(await workNames(root)).toEqual(worksBefore);
  });

  it('T3 空 files:[]：ok:true 空操作，索引零写入', async () => {
    const root = await makeV2Root('v2-apply-t3');
    const assetsBefore = await readFile(join(root, 'content', 'assets.json'));

    const ok = expectOk(
      await applyImport(root, { directory: join(root, 'content'), files: [] }, makeDeps()),
    );
    expect(ok.imported).toEqual([]);
    expect(ok.skipped).toEqual([]);
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(assetsBefore);
  });

  it('T4 全重复批次（与夹具素材同指纹）：skipped=duplicate、零复制、索引字节不变', async () => {
    const root = await makeV2Root('v2-apply-t4');
    const assets = await readAssets(root);
    const dupDir = await freshDir('v2-apply-t4-dup');
    await mkdir(dupDir, { recursive: true });
    const dupFile = join(dupDir, 'dup.png');
    await cp(join(root, 'assets', 'originals', `${assets[0]!.sha256}.png`), dupFile);

    const assetsBefore = await readFile(join(root, 'content', 'assets.json'));
    const originalsBefore = await readdirIfExists(join(root, 'assets', 'originals'));
    const commitsBefore = gitCommitCount(root);

    const ok = expectOk(
      await applyImport(root, { directory: dupDir, files: [dupFile] }, makeDeps()),
    );
    expect(ok.imported).toEqual([]);
    expect(ok.skipped).toEqual([{ path: dupFile, reason: 'duplicate' }]);
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(assetsBefore);
    expect(await readdirIfExists(join(root, 'assets', 'originals'))).toEqual(originalsBefore);
    // 重复导入不产生空提交。
    expect(gitCommitCount(root)).toBe(commitsBefore);
  });
});

describe('真实锁 v2 锁冲突优先级', () => {
  it('T5 他人持锁：locked、锁字节原样、零写入', async () => {
    const root = await makeV2Root('v2-apply-t5');
    const photos = await photoDir('v2-apply-t5-photos', 'delta.png', 8, 8, 120);
    await writeFile(
      join(root, '.lock'),
      JSON.stringify({
        pid: 999_999,
        host: 'OTHER-HOST',
        startedAt: '2026-10-17T00:00:00.000Z',
        appVersion: '0.0.0-other',
        mode: 'process',
      }),
      'utf8',
    );
    const lockBefore = await readFile(join(root, '.lock'));
    const assetsBefore = await readFile(join(root, 'content', 'assets.json'));

    const failure = expectLockedFailure(
      await applyImport(root, { directory: photos.dir, files: [photos.file] }, makeDeps()),
    );
    expect(failure.lock).toMatchObject({ pid: 999_999, host: 'OTHER-HOST', mode: 'process' });
    expect(await readFile(join(root, '.lock'))).toEqual(lockBefore);
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(assetsBefore);
  });
});

describe('真实锁 v2 失败补偿', () => {
  it('T7a 站点 Git 不可用：HEAD 更新前拒绝、零写入、零提交；恢复 Git 后可重导', async () => {
    const root = await makeV2Root('v2-apply-t7a');
    const photos = await photoDir('v2-apply-t7a-photos', 'echo.png', 8, 8, 200);
    const assetsBefore = await readFile(join(root, 'content', 'assets.json'));
    const worksBefore = await workNames(root);
    const commitsBefore = gitCommitCount(root);
    const sourceSha = await sha256File(photos.file);
    const original = join(root, 'assets', 'originals', `${sourceSha}.png`);

    // 注入：把 .git 挪走 → 站点没有自己的仓库（上级开发仓不可被发现/写入）。
    // 预检在复制原件与重写索引之前拒绝，因此失败态应**零写入**。
    await rename(join(root, '.git'), join(root, '.git-disabled'));
    try {
      const failure = expectEnvFailure(
        await applyImport(root, { directory: photos.dir, files: [photos.file] }, makeDeps()),
      );
      expect(failure.params?.reason).toBe('io-error');
    } finally {
      await rename(join(root, '.git-disabled'), join(root, '.git'));
    }

    // 失败态：索引原字节、原件未落盘、作品零新增、零提交、产品锁已释放、无临时 index。
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(assetsBefore);
    expect(existsSync(original)).toBe(false);
    expect(await workNames(root)).toEqual(worksBefore);
    expect(gitCommitCount(root)).toBe(commitsBefore);
    expect(existsSync(join(root, '.lock'))).toBe(false);
    expect(existsSync(join(root, '.txn', 'studio-import'))).toBe(false);

    // 恢复 Git 后重导：原件此时才落盘，索引 +1，只提交索引。
    const retry = expectOk(
      await applyImport(root, { directory: photos.dir, files: [photos.file] }, makeDeps()),
    );
    expect(retry.imported).toHaveLength(1);
    expect(retry.skipped).toEqual([]);
    expect(retry.imported[0]?.sha256).toBe(sourceSha);
    expect(await readFile(original)).toEqual(await readFile(photos.file));
    expect((await readAssets(root)).length).toBe(
      (JSON.parse(assetsBefore.toString()) as unknown[]).length + 1,
    );
    expect(gitCommitCount(root)).toBe(commitsBefore + 1);
    expect(gitChangedPaths(root)).toEqual(['content/assets.json']);
    expect(await workNames(root)).toEqual(worksBefore);
  });

  it('T7b 派生失败留下有效原件；原件字节被改坏后重导必须拒绝；删除坏原件后才成功', async () => {
    const root = await makeV2Root('v2-apply-t7b');
    const photos = await photoDir('v2-apply-t7b-photos', 'foxtrot.png', 8, 8, 220);
    const assetsBefore = await readFile(join(root, 'content', 'assets.json'));
    const worksBefore = await workNames(root);
    const commitsBefore = gitCommitCount(root);
    const sourceSha = await sha256File(photos.file);
    const sourceBytes = await readFile(photos.file);
    const original = join(root, 'assets', 'originals', `${sourceSha}.png`);

    // 注入：assets/public 换成同名文件 → writePublicVariants 失败。此刻原件已复制、
    // 索引重写（后于缩略图）未发生。
    await rm(join(root, 'assets', 'public'), { recursive: true, force: true });
    await writeFile(join(root, 'assets', 'public'), '占位', 'utf8');
    const failure = expectEnvFailure(
      await applyImport(root, { directory: photos.dir, files: [photos.file] }, makeDeps()),
    );
    expect(failure.params?.reason).toBe('io-error');

    // 派生失败的遗留态：索引未写、作品零新增、零提交；原件已落且字节有效。
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(assetsBefore);
    expect(await workNames(root)).toEqual(worksBefore);
    expect(gitCommitCount(root)).toBe(commitsBefore);
    expect(await readFile(original)).toEqual(sourceBytes);

    // 把遗留原件字节改坏。恢复 public 目录后重导同一源文件：内容寻址名相同但
    // 盘上字节不匹配，必须拒绝；不能按文件名复用，也不能覆盖坏原件。
    const junk = Buffer.from('garbage-original-bytes-for-integrity-proof');
    await writeFile(original, junk);
    await rm(join(root, 'assets', 'public'), { force: true });
    const rejected = await applyImport(
      root,
      { directory: photos.dir, files: [photos.file] },
      makeDeps(),
    );
    expect(rejected).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: `assets/originals/${sourceSha}.png` },
    });
    expect(await readFile(original)).toEqual(junk);
    expect(await readFile(join(root, 'content', 'assets.json'))).toEqual(assetsBefore);
    expect(await workNames(root)).toEqual(worksBefore);
    expect(gitCommitCount(root)).toBe(commitsBefore);

    // 删除坏原件后重导：重新复制、字节 = 源文件、索引 +1、只提交索引、作品零新增。
    await rm(original);
    const retry = expectOk(
      await applyImport(root, { directory: photos.dir, files: [photos.file] }, makeDeps()),
    );
    expect(retry.imported).toHaveLength(1);
    expect(retry.skipped).toEqual([]);
    const entry = retry.imported[0]!;
    expect(entry.sha256).toBe(sourceSha);
    expect(await readFile(original)).toEqual(sourceBytes);
    expect((await readdir(join(root, 'assets', 'public', sourceSha))).length).toBeGreaterThan(0);
    expect((await readAssets(root)).length).toBe(
      (JSON.parse(assetsBefore.toString()) as unknown[]).length + 1,
    );
    expect(gitCommitCount(root)).toBe(commitsBefore + 1);
    expect(gitChangedPaths(root)).toEqual(['content/assets.json']);
    expect(await workNames(root)).toEqual(worksBefore);
  });
});
