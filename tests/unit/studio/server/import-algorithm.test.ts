/**
 * W16 S7 P3 · 导入算法受控回归。
 *
 * ⚠️ 本文件是「受控权限下的算法回归」：`withWriteLock` 以**本测试文件局部的模块
 * 替身**放行（直接执行回调），让合法 v2 夹具通过真实版本门进入既有导入算法。
 * W16 F1-B Stage B（ADR-0084 / D-235）起，**真实产品链路已开放 v2 导入**——真实
 * v2 的成功路径由 import-write-guard.test.ts（真实 HTTP）与 import-v2-apply.test.ts
 * （真实锁、直调 applyImport）无 mock 固定；本文件的锁替身保留，用途是隔离后台
 * 补全等副作用、聚焦算法层断言，与真实锁行为等价（真实 v2 本就放行）。替身只放行
 * 锁这一层；版本门（importWriteGate）、导入算法、图片处理（makePng + sharp）、
 * 落盘（writeTextAtomic / 临时名+rename）全部真实，不 mock 门、算法、图片处理或
 * 落盘结果。
 *
 * 迁移说明：以下正向用例原先跑在 v1 夹具（typical）上，v1 导入被新政策（
 * ADR-0078 / D-227）关闭后，业务断言一条不删地迁入本受控环境，改跑合法 v2
 * 夹具。原「/api/state 计数 +N」断言在直调 applyImport 的受控文件里不可达，
 * 以等价的盘面断言 + `onFilesWritten` 收集器替代。末尾的 v1 对照锚证明替身
 * 之下真实版本门仍在（v1 照样拒写）。
 */

import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { AssetSchema } from '../../../../packages/core-schema/src/index.js';
import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyImport } from '../../../../apps/studio/src/server/import.js';
import type { ImportDeps } from '../../../../apps/studio/src/server/import.js';
import {
  freshDir,
  gitChangedPaths,
  gitCommitCount,
  gitShow,
  initGitRepo,
  makePng,
  TYPICAL_FIXTURE,
} from './helpers.js';

// 受控替身：只把 withWriteLock 换成「直接执行回调」，其余导出原样保留。
// 用相对源码路径（与产品侧 '@psb/skill-cli' 解析到同一模块；根 node_modules
// 没有 @psb 链接，包说明符从测试文件不可解析——check.test.ts 同款先例）。
vi.mock('../../../../packages/skill-cli/src/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...(actual as Record<string, unknown>),
    withWriteLock: async <T>(
      _root: string,
      _context: unknown,
      _options: unknown,
      fn: () => Promise<T>,
    ): Promise<{ readonly ok: true; readonly value: T }> => ({ ok: true, value: await fn() }),
  };
});

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

/** 受控实例：typical 副本 + 合法 v2 项目文档（保留 assets.json 供重复判定）。 */
async function makeControlledV2(name: string): Promise<string> {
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
  // 自动记录需要 HEAD：受控夹具也走真实 Git，不用手工提交代替。
  initGitRepo(root);
  return root;
}

/** 依赖注入：固定时钟 + ULID 形状计数器 + onFilesWritten 收集器。 */
function makeDeps(tag: string): { deps: ImportDeps; written: string[] } {
  let counter = 0;
  const written: string[] = [];
  return {
    written,
    deps: {
      appVersion: '0.0.0-test',
      now: () => new Date('2026-11-10T00:00:00.000Z'),
      newId: () => {
        counter += 1;
        // 22 + 1 + 3 = 26 位（helpers.ts 同款形状；ULID 字符集 0-9A-HJKMNP-TV-Z）。
        return `01JD8Q2W3X4Y5Z6A7B8C9D${tag}${String(counter).padStart(3, '0')}`.slice(0, 26);
      },
      onFilesWritten: (paths) => {
        written.push(...paths);
      },
    },
  };
}

/** 全树递归快照（相对路径 POSIX 化 → 原始字节）。受控替身不取锁，无锁瞬态。 */
async function snapshotTree(root: string): Promise<Map<string, Buffer>> {
  const out = new Map<string, Buffer>();
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else {
        out.set(relative(root, full).split(sep).join('/'), await readFile(full));
      }
    }
  }
  await walk(root);
  return out;
}

function expectTreesEqual(before: Map<string, Buffer>, after: Map<string, Buffer>): void {
  const beforeKeys = [...before.keys()].sort();
  const afterKeys = [...after.keys()].sort();
  expect(afterKeys).toEqual(beforeKeys);
  for (const key of beforeKeys) {
    expect(after.get(key)?.equals(before.get(key) as Buffer)).toBe(true);
  }
}

async function makePhotos(name: string): Promise<string> {
  const dir = await freshDir(name);
  await mkdir(dir, { recursive: true });
  return dir;
}

async function readAssets(root: string): Promise<unknown[]> {
  return JSON.parse(await readFile(join(root, 'content', 'assets.json'), 'utf8')) as unknown[];
}

describe('受控 v2 夹具：既有导入算法完整回归（替身锁放行，门/算法/落盘真实）', () => {
  let root: string;
  let fixtureAssetCount: number;
  let fixtureWorkCount: number;
  let deps: ImportDeps;
  let written: string[];

  beforeEach(async () => {
    root = await makeControlledV2('import-algo-v2');
    fixtureAssetCount = (await readAssets(root)).length;
    fixtureWorkCount = (await readdir(join(root, 'content', 'works'))).filter((name) =>
      name.endsWith('.md'),
    ).length;
    const made = makeDeps('T');
    deps = made.deps;
    written = made.written;
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('快乐路径：复制原件、追加 assets.json、自动记录只含索引的提交，不建作品', async () => {
    const dir = await makePhotos('import-algo-photos-happy');
    await writeFile(join(dir, 'fresh-a.png'), makePng(8, 8, 200));
    await writeFile(join(dir, 'fresh-b.png'), makePng(12, 6, 90));
    // 与 files 一一对应的源宽。低于最小固定档 480 的原图，planVariants 只出一档 = 原宽
    // （packages/media/src/variants.ts：cap = min(原宽, 2560)，固定档没有更小的）。
    const files = [join(dir, 'fresh-a.png'), join(dir, 'fresh-b.png')];
    const sourceWidths = [8, 12];
    const commitsBefore = gitCommitCount(root);

    const result = await applyImport(root, { directory: dir, files }, deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const imported = result.value.imported;
    expect(imported).toHaveLength(files.length);
    expect(result.value.skipped).toEqual([]);

    for (const [index, entry] of imported.entries()) {
      // id 是 ULID 形状（26 位），originalPath 指向内容寻址的原件，且字节与源文件一致
      expect(entry.assetId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
      // 当前范围只导照片：workId 恒 null，作品目录不新增。
      expect(entry.workId).toBeNull();
      expect(entry.originalPath).toBe(`assets/originals/${entry.sha256}.png`);
      const original = await readFile(join(root, entry.originalPath));
      const source = await readFile(files[index] as string);
      expect(original.equals(source)).toBe(true);
      // S5 接线（D-094）：导入时派生图真的落盘——assets/public/<sha256>/<w>.webp 与 .avif
      // 各一份（packages/media/src/formats.ts 的 publicVariantFileName：<w>.<ext>）。
      const publicDir = join(root, 'assets', 'public', entry.sha256);
      for (const format of ['webp', 'avif'] as const) {
        const variant = join(publicDir, `${sourceWidths[index]}.${format}`);
        const info = await stat(variant);
        expect(info.isFile(), `派生图应存在：${variant}`).toBe(true);
        expect(info.size, `派生图非空：${variant}`).toBeGreaterThan(0);
      }
    }

    // assets.json：数量 +2，整份通过 AssetSchema
    const assets = await readAssets(root);
    expect(assets).toHaveLength(fixtureAssetCount + 2);
    for (const entry of assets) {
      expect(AssetSchema.safeParse(entry).success).toBe(true);
    }
    // 作品目录不新增（导入不建作品）
    const worksDir = join(root, 'content', 'works');
    const works = (await readdir(worksDir)).filter((name) => name.endsWith('.md'));
    expect(works).toHaveLength(fixtureWorkCount);

    // 自动记录：恰一笔新提交，实际改动只有 content/assets.json；HEAD 索引里能解析
    // 本次导入的两条素材。
    expect(gitCommitCount(root)).toBe(commitsBefore + 1);
    expect(gitChangedPaths(root)).toEqual(['content/assets.json']);
    const headAssets = JSON.parse(gitShow(root, 'HEAD:content/assets.json')) as { id: string }[];
    const headIds = new Set(headAssets.map((entry) => entry.id));
    for (const entry of imported) {
      expect(headIds.has(entry.assetId)).toBe(true);
    }

    // onFilesWritten 收到原件 ×2 + 索引（原 /api/state 计数断言的受控等价）。
    expect(written).toHaveLength(imported.length + 1);
    expect(written.filter((path) => path.startsWith('content/works/'))).toHaveLength(0);
    expect(written).toContain('content/assets.json');
  });

  it('重复：assets.json 已有同指纹 → skipped duplicate，assets.json 不再追加', async () => {
    const assets = (await readAssets(root)) as { originalPath: string }[];
    const dir = await makePhotos('import-algo-photos-dup');
    await cp(join(TYPICAL_FIXTURE, assets[0]!.originalPath), join(dir, 'dup.png'));
    const commitsBefore = gitCommitCount(root);
    const result = await applyImport(root, { directory: dir, files: [join(dir, 'dup.png')] }, deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.imported).toHaveLength(0);
    expect(result.value.skipped).toEqual([{ path: join(dir, 'dup.png'), reason: 'duplicate' }]);
    expect(await readAssets(root)).toHaveLength(fixtureAssetCount);
    expect(written).toHaveLength(0);
    // 重复导入不产生空提交。
    expect(gitCommitCount(root)).toBe(commitsBefore);
  });

  it('文件不存在 → skipped missing，同批其他文件照常导入', async () => {
    const dir = await makePhotos('import-algo-photos-missing');
    await writeFile(join(dir, 'only.png'), makePng(8, 8, 55));
    const result = await applyImport(
      root,
      { directory: dir, files: [join(dir, 'only.png'), join(dir, 'gone.png')] },
      deps,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.imported).toHaveLength(1);
    expect(result.value.skipped).toEqual([{ path: join(dir, 'gone.png'), reason: 'missing' }]);
    expect(await readAssets(root)).toHaveLength(fixtureAssetCount + 1);
  });

  it('伪 PNG（扩展名对、内容读不出）→ skipped unsupported', async () => {
    const dir = await makePhotos('import-algo-photos-fake');
    await writeFile(join(dir, 'fake.png'), '这不是 PNG，只是扩展名叫 png', 'utf8');
    const result = await applyImport(
      root,
      { directory: dir, files: [join(dir, 'fake.png')] },
      deps,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.imported).toHaveLength(0);
    expect(result.value.skipped).toEqual([{ path: join(dir, 'fake.png'), reason: 'unsupported' }]);
    expect(await readAssets(root)).toHaveLength(fixtureAssetCount);
  });

  it('导入只导照片 → workId 全为 null，作品目录不变', async () => {
    const dir = await makePhotos('import-algo-photos-nowork');
    await writeFile(join(dir, 'plain.png'), makePng(9, 9, 77));
    const result = await applyImport(
      root,
      { directory: dir, files: [join(dir, 'plain.png')] },
      deps,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.imported[0]?.workId).toBeNull();
    const works = (await readdir(join(root, 'content', 'works'))).filter((name) =>
      name.endsWith('.md'),
    );
    expect(works).toHaveLength(fixtureWorkCount);
    // onFilesWritten：原件 + 索引两条（不建作品）。
    expect(written).toHaveLength(2);
    expect(written[0]).toMatch(/^assets\/originals\/[0-9a-f]{64}\.png$/);
    expect(written[1]).toBe('content/assets.json');
  });

  it('同批两文件同指纹 → 一张 imported、一张 skipped duplicate', async () => {
    const dir = await makePhotos('import-algo-photos-twin');
    const png = makePng(8, 8, 33);
    await writeFile(join(dir, 'twin-1.png'), png);
    await writeFile(join(dir, 'twin-2.png'), png);
    const result = await applyImport(
      root,
      {
        directory: dir,
        files: [join(dir, 'twin-1.png'), join(dir, 'twin-2.png')],
      },
      deps,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.imported).toHaveLength(1);
    expect(result.value.skipped).toEqual([{ path: join(dir, 'twin-2.png'), reason: 'duplicate' }]);
  });

  it('缺 content/assets.json 首次导入 → ENOENT 按空表，落盘索引恰一条（站长 2026-10-26 拍板语义）', async () => {
    // 「首次导入」= HEAD 与工作目录都没有 assets.json（空站点初始化后的形态）。
    // 已跟踪的文件被删则属于用户工作目录改动，预检按 path-dirty 拒绝（另一面由
    // import-history.test.ts 固定）。这里先提交删除，让仓库回到一致的无索引状态。
    await rm(join(root, 'content', 'assets.json'));
    execFileSync('git', ['add', '-A'], { cwd: root });
    execFileSync('git', ['commit', '-q', '-m', 'test: drop assets index'], { cwd: root });
    const dir = await makePhotos('import-algo-photos-empty');
    await writeFile(join(dir, 'first.png'), makePng(8, 8, 7));
    const result = await applyImport(
      root,
      { directory: dir, files: [join(dir, 'first.png')] },
      deps,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.imported).toHaveLength(1);
    expect(result.value.skipped).toEqual([]);
    const assets = await readAssets(root);
    expect(assets).toHaveLength(1);
    expect(AssetSchema.safeParse(assets[0]).success).toBe(true);
  });

  it('宽图导入只落最小档（480），completePublicVariants 补齐完整档', async () => {
    // 800 宽的图：planVariants → [480, 800]（固定档 480 + cap 800）。
    const dir = await makePhotos('import-algo-photos-wide');
    await writeFile(join(dir, 'wide.png'), makePng(800, 600, 42));
    const result = await applyImport(
      root,
      { directory: dir, files: [join(dir, 'wide.png')] },
      deps,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const imported = result.value.imported;
    expect(imported).toHaveLength(1);
    const entry = imported[0] as { sha256: string };
    const publicDir = join(root, 'assets', 'public', entry.sha256);

    // 导入期（锁内）：只有最小档 480 的 webp/avif；800 档不在。
    let names = (await readdir(publicDir)).sort();
    expect(names).toEqual(['480.avif', '480.webp']);

    // 后台补全（锁外）：显式调用（替身锁下路由层自动触发不参与），缓存复用只补缺档。
    const { completePublicVariants } = await import('../../../../apps/studio/src/server/import.js');
    const summary = await completePublicVariants(root, imported);
    expect(summary).toEqual({ completed: 1, failed: 0 });
    names = (await readdir(publicDir)).sort();
    expect(names).toEqual(['480.avif', '480.webp', '800.avif', '800.webp']);
    for (const name of names) {
      expect((await stat(join(publicDir, name))).size).toBeGreaterThan(0);
    }
  });
});

describe('对照锚：同一替身之下真实版本门仍在（受控环境不软化门）', () => {
  it('v1 夹具 → applyImport 仍 precondition/invalid-state path project.json，零写入零回调', async () => {
    // 纯 v1 夹具（不换 v2 文档）：替身放行锁后，真实 importWriteGate 照样拒 v1。
    const root = await freshDir('import-algo-v1-anchor');
    for (const entry of await readdir(TYPICAL_FIXTURE)) {
      await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
    }
    try {
      const dir = await makePhotos('import-algo-anchor-photos');
      await writeFile(join(dir, 'guard.png'), makePng(8, 8, 88));
      const made = makeDeps('A');
      const treeBefore = await snapshotTree(root);

      const result = await applyImport(
        root,
        { directory: dir, files: [join(dir, 'guard.png')] },
        made.deps,
      );
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      expectTreesEqual(treeBefore, await snapshotTree(root));
      expect(made.written).toHaveLength(0);
      // 索引原样：没被追加也没被重写。
      expect(existsSync(join(root, 'content', 'assets.json'))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
