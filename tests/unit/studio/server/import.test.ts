/**
 * 素材导入（studio-http.md §3 的 /api/import/scan 与 /api/import/apply）。
 *
 * 走真实 HTTP（与 read/save 的用例同一套脚手架）：夹具 typical 提供「已有一批
 * 素材」的项目现状，照片目录在 tests/.tmp 里现场生成——fresh 图用手写的最小
 * PNG（zlib + CRC32，不引第三方），重复图直接复制夹具里已有 asset 的原件。
 * 断言落在三处：信封形状、盘上文件（assets.json / originals / works）、
 * /api/state 的计数。
 */

import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { AssetSchema, WorkSchema } from '../../../../packages/core-schema/src/index.js';
import { readFrontMatter } from '../../../../packages/project-io/src/index.js';
import { sha256File } from '../../../../packages/media/src/index.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  api,
  freshDir,
  makePng,
  startServerOnTypical,
  stopServer,
  TYPICAL_FIXTURE,
  type StudioServer,
} from './helpers.js';

let server: StudioServer;
let root: string;
let photosDir: string;
/** 夹具 assets.json 的第一条（拿它的原件字节造「重复」用例）。 */
let fixtureFirstAsset: { id: string; sha256: string; originalPath: string };
let assetsCountBefore: number;
let worksCountBefore: number;

beforeAll(async () => {
  const started = await startServerOnTypical('import-routes');
  server = started.server;
  root = started.root;
  const open = await api(server, 'POST', '/api/open', { body: { root } });
  expect(open.json()).toMatchObject({ ok: true });

  const assets = JSON.parse(await readFile(join(root, 'content', 'assets.json'), 'utf8')) as {
    id: string;
    sha256: string;
    originalPath: string;
  }[];
  fixtureFirstAsset = assets[0] as NonNullable<(typeof assets)[number]>;
  assetsCountBefore = assets.length;

  const works = await readdir(join(root, 'content', 'works'));
  worksCountBefore = works.filter((name) => name.endsWith('.md')).length;

  photosDir = await freshDir('import-photos');
  await mkdir(photosDir, { recursive: true });
  await writeFile(join(photosDir, 'fresh-a.png'), makePng(8, 8, 200));
  await writeFile(join(photosDir, 'fresh-b.png'), makePng(12, 6, 90));
  await writeFile(join(photosDir, 'notes.txt'), '不是图片', 'utf8');
  await writeFile(join(photosDir, 'broken.avif'), 'avif 字节本服务不支持', 'utf8');
  await writeFile(join(photosDir, 'fake.png'), '这不是 PNG，只是扩展名叫 png', 'utf8');
  await mkdir(join(photosDir, 'sub'), { recursive: true });
  await writeFile(join(photosDir, 'sub', 'inner.png'), makePng(8, 8, 1));
  // 「重复」用例：夹具首条 asset 的原件换个名字放进照片目录。
  await cp(join(TYPICAL_FIXTURE, fixtureFirstAsset.originalPath), join(photosDir, 'dup.png'));
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

interface ScanEnvelope {
  ok: boolean;
  errorKind?: string;
  usage?: { arg: string };
  precondition?: { reason: string };
  value?: {
    directory: string;
    total: number;
    candidates: {
      path: string;
      fileName: string;
      bytes: number;
      mime: string;
      width: number;
      height: number;
      sha256: string;
      duplicateOf: string | null;
    }[];
  };
}

describe('POST /api/import/scan', () => {
  it('未打开项目 → 200 { precondition: not-a-project }', async () => {
    const fresh = await startServerOnTypical('import-scan-not-open');
    try {
      const response = await api(fresh.server, 'POST', '/api/import/scan', {
        body: { directory: photosDir },
      });
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-a-project' },
      });
    } finally {
      await stopServer(fresh.server, fresh.root);
    }
  });

  it('目录不存在 → 200 { usage: directory }', async () => {
    const response = await api(server, 'POST', '/api/import/scan', {
      body: { directory: join(photosDir, 'no-such-dir') },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'usage',
      usage: { arg: 'directory' },
    });
  });

  it('目录是文件 → 200 { usage: directory }', async () => {
    const response = await api(server, 'POST', '/api/import/scan', {
      body: { directory: join(root, 'project.json') },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({ ok: false, errorKind: 'usage' });
  });

  it('过滤：只列能读出元数据的图片；total 按扩展名命中数计（含列不出的 avif）', async () => {
    const response = await api(server, 'POST', '/api/import/scan', {
      body: { directory: photosDir },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as ScanEnvelope;
    expect(envelope.ok).toBe(true);
    // 扩展名命中：fresh-a/fresh-b/dup/fake 四张 png + broken.avif = 5；txt 与子目录不算。
    expect(envelope.value?.total).toBe(5);
    const names = envelope.value?.candidates.map((candidate) => candidate.fileName);
    expect(names).toEqual(['dup.png', 'fresh-a.png', 'fresh-b.png']);
  });

  it('候选字段：sha256 / 字节 / 尺寸 / mime 与盘上文件一致', async () => {
    const response = await api(server, 'POST', '/api/import/scan', {
      body: { directory: photosDir },
    });
    const envelope = response.json() as ScanEnvelope;
    const freshA = envelope.value?.candidates.find((c) => c.fileName === 'fresh-a.png');
    expect(freshA).toBeDefined();
    const file = join(photosDir, 'fresh-a.png');
    expect(freshA?.sha256).toBe(await sha256File(file));
    expect(freshA?.bytes).toBe((await stat(file)).size);
    expect(freshA?.width).toBe(8);
    expect(freshA?.height).toBe(8);
    expect(freshA?.mime).toBe('image/png');
    expect(freshA?.duplicateOf).toBeNull();
  });

  it('重复标记：与 assets.json 现有素材同指纹 → duplicateOf = 该 asset id', async () => {
    const response = await api(server, 'POST', '/api/import/scan', {
      body: { directory: photosDir },
    });
    const envelope = response.json() as ScanEnvelope;
    const dup = envelope.value?.candidates.find((c) => c.fileName === 'dup.png');
    expect(dup?.duplicateOf).toBe(fixtureFirstAsset.id);
  });
});

interface ApplyEnvelope {
  ok: boolean;
  errorKind?: string;
  lock?: Record<string, unknown> | null;
  value?: {
    imported: { assetId: string; sha256: string; originalPath: string; workId: string | null }[];
    skipped: { path: string; reason: string }[];
  };
}

async function readAssets(): Promise<unknown[]> {
  return JSON.parse(await readFile(join(root, 'content', 'assets.json'), 'utf8')) as unknown[];
}

describe('POST /api/import/apply', () => {
  it('快乐路径：复制原件、追加 assets.json、每张建单图作品，计数同步 +N', async () => {
    const files = [join(photosDir, 'fresh-a.png'), join(photosDir, 'fresh-b.png')];
    // 与 files 一一对应的源宽。低于最小固定档 480 的原图，planVariants 只出一档 = 原宽
    // （packages/media/src/variants.ts：cap = min(原宽, 2560)，固定档没有更小的）。
    const sourceWidths = [8, 12];
    const response = await api(server, 'POST', '/api/import/apply', {
      body: { directory: photosDir, files, createWorks: true },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as ApplyEnvelope;
    expect(envelope.ok).toBe(true);
    const imported = envelope.value?.imported ?? [];
    expect(imported).toHaveLength(files.length);

    for (const [index, entry] of imported.entries()) {
      // id 是 ULID 形状（26 位），originalPath 指向内容寻址的原件，且字节与源文件一致
      expect(entry.assetId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
      expect(entry.workId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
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
    const assets = await readAssets();
    expect(assets).toHaveLength(assetsCountBefore + 2);
    for (const entry of assets) {
      expect(AssetSchema.safeParse(entry).success).toBe(true);
    }
    // works：+2 个 .md，frontmatter 通过 WorkSchema（kind single，assetId 指向新素材）
    const worksDir = join(root, 'content', 'works');
    const works = (await readdir(worksDir)).filter((name) => name.endsWith('.md'));
    expect(works).toHaveLength(worksCountBefore + 2);
    const newWorkIds = new Set(imported.map((entry) => entry.workId));
    for (const entry of imported) {
      const text = await readFile(join(worksDir, `${entry.workId}.md`), 'utf8');
      const work = WorkSchema.parse(readFrontMatter(text));
      expect(work.kind).toBe('single');
      if (work.kind === 'single') {
        expect(work.assetId).toBe(entry.assetId);
      }
      expect(newWorkIds.has(entry.workId)).toBe(true);
    }
    // /api/state 计数
    const state = await api(server, 'GET', '/api/state');
    const stateValue = (state.json() as { value: { counts: Record<string, number> } }).value;
    expect(stateValue.counts.assets).toBe(assetsCountBefore + 2);
    expect(stateValue.counts.works).toBe(worksCountBefore + 2);
  });

  it('重复：assets.json 已有同指纹 → skipped duplicate，assets.json 不再追加', async () => {
    const response = await api(server, 'POST', '/api/import/apply', {
      body: { directory: photosDir, files: [join(photosDir, 'dup.png')], createWorks: false },
    });
    const envelope = response.json() as ApplyEnvelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.imported).toHaveLength(0);
    expect(envelope.value?.skipped).toEqual([
      { path: join(photosDir, 'dup.png'), reason: 'duplicate' },
    ]);
    expect(await readAssets()).toHaveLength(assetsCountBefore + 2);
  });

  it('文件不存在 → skipped missing，同批其他文件照常导入', async () => {
    const fresh = await freshDir('import-photos-missing');
    await mkdir(fresh, { recursive: true });
    await writeFile(join(fresh, 'only.png'), makePng(8, 8, 55));
    const response = await api(server, 'POST', '/api/import/apply', {
      body: {
        directory: fresh,
        files: [join(fresh, 'only.png'), join(fresh, 'gone.png')],
        createWorks: false,
      },
    });
    const envelope = response.json() as ApplyEnvelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.imported).toHaveLength(1);
    expect(envelope.value?.skipped).toEqual([{ path: join(fresh, 'gone.png'), reason: 'missing' }]);
    expect(await readAssets()).toHaveLength(assetsCountBefore + 3);
  });

  it('伪 PNG（扩展名对、内容读不出）→ skipped unsupported', async () => {
    const response = await api(server, 'POST', '/api/import/apply', {
      body: { directory: photosDir, files: [join(photosDir, 'fake.png')], createWorks: false },
    });
    const envelope = response.json() as ApplyEnvelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.imported).toHaveLength(0);
    expect(envelope.value?.skipped).toEqual([
      { path: join(photosDir, 'fake.png'), reason: 'unsupported' },
    ]);
  });

  it('createWorks: false → workId 全为 null，作品数不变', async () => {
    const fresh = await freshDir('import-photos-nowork');
    await mkdir(fresh, { recursive: true });
    await writeFile(join(fresh, 'plain.png'), makePng(9, 9, 77));
    const response = await api(server, 'POST', '/api/import/apply', {
      body: { directory: fresh, files: [join(fresh, 'plain.png')], createWorks: false },
    });
    const envelope = response.json() as ApplyEnvelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.imported[0]?.workId).toBeNull();
    const works = (await readdir(join(root, 'content', 'works'))).filter((name) =>
      name.endsWith('.md'),
    );
    expect(works).toHaveLength(worksCountBefore + 2);
  });

  it('同批两文件同指纹 → 一张 imported、一张 skipped duplicate', async () => {
    const fresh = await freshDir('import-photos-twin');
    await mkdir(fresh, { recursive: true });
    const png = makePng(8, 8, 33);
    await writeFile(join(fresh, 'twin-1.png'), png);
    await writeFile(join(fresh, 'twin-2.png'), png);
    const response = await api(server, 'POST', '/api/import/apply', {
      body: {
        directory: fresh,
        files: [join(fresh, 'twin-1.png'), join(fresh, 'twin-2.png')],
        createWorks: false,
      },
    });
    const envelope = response.json() as ApplyEnvelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.imported).toHaveLength(1);
    expect(envelope.value?.skipped).toEqual([
      { path: join(fresh, 'twin-2.png'), reason: 'duplicate' },
    ]);
  });

  it('.lock 被他人持有 → 200 { errorKind: locked }，assets.json 一个字节不动', async () => {
    const lockFile = join(root, '.lock');
    await writeFile(
      lockFile,
      JSON.stringify({
        pid: 999_999,
        host: 'OTHER-HOST',
        startedAt: '2026-10-17T00:00:00.000Z',
        appVersion: '0.0.0-other',
        mode: 'process',
      }),
      'utf8',
    );
    const before = await readFile(join(root, 'content', 'assets.json'), 'utf8');
    try {
      const fresh = await freshDir('import-photos-locked');
      await mkdir(fresh, { recursive: true });
      await writeFile(join(fresh, 'locked.png'), makePng(8, 8, 66));
      const response = await api(server, 'POST', '/api/import/apply', {
        body: { directory: fresh, files: [join(fresh, 'locked.png')], createWorks: true },
      });
      expect(response.status).toBe(200);
      const envelope = response.json() as ApplyEnvelope;
      expect(envelope.ok).toBe(false);
      expect(envelope.errorKind).toBe('locked');
      expect(envelope.lock).toMatchObject({ pid: 999_999, host: 'OTHER-HOST' });
      expect(await readFile(join(root, 'content', 'assets.json'), 'utf8')).toBe(before);
    } finally {
      await rm(lockFile, { force: true });
    }
  });
});

describe('POST /api/import/apply（空项目：content/assets.json 缺失）', () => {
  it('psb init 的空项目首次导入成功（ENOENT 按空表；站长 2026-10-26 拍板修复）', async () => {
    // 复现口径：typical 副本删掉 assets.json，等价于 init 出来、还没导过任何素材的项目。
    const started = await startServerOnTypical('import-empty-project');
    const emptyServer = started.server;
    const emptyRoot = started.root;
    try {
      await rm(join(emptyRoot, 'content', 'assets.json'));
      const open = await api(emptyServer, 'POST', '/api/open', { body: { root: emptyRoot } });
      expect(open.json()).toMatchObject({ ok: true });

      const dir = await freshDir('import-photos-empty');
      await writeFile(join(dir, 'first.png'), makePng(8, 8, 7));
      const response = await api(emptyServer, 'POST', '/api/import/apply', {
        body: { directory: dir, files: [join(dir, 'first.png')], createWorks: true },
      });
      expect(response.status).toBe(200);
      const envelope = response.json() as ApplyEnvelope;
      // 修复前：precondition / invalid-state / content/assets.json，首次导入直接被拒。
      expect(envelope.ok).toBe(true);
      expect(envelope.value?.imported).toHaveLength(1);
      expect(envelope.value?.skipped).toEqual([]);

      // 导入后索引落盘且只有这一条，整条过 schema。
      const assets = JSON.parse(
        await readFile(join(emptyRoot, 'content', 'assets.json'), 'utf8'),
      ) as unknown[];
      expect(assets).toHaveLength(1);
      expect(AssetSchema.safeParse(assets[0]).success).toBe(true);
    } finally {
      await stopServer(emptyServer, emptyRoot);
    }
  });
});

describe('导入期缩略图 + 后台补全（性能批，站长 2026-10-26 拍板）', () => {
  it('宽图导入只落最小档（480），完整档由 completePublicVariants 补齐', async () => {
    // 800 宽的图：planVariants → [480, 800]（固定档 480 + cap 800）。
    const dir = await freshDir('import-photos-wide');
    await writeFile(join(dir, 'wide.png'), makePng(800, 600, 42));
    const response = await api(server, 'POST', '/api/import/apply', {
      body: { directory: dir, files: [join(dir, 'wide.png')], createWorks: false },
    });
    const envelope = response.json() as ApplyEnvelope;
    expect(envelope.ok).toBe(true);
    const imported = envelope.value?.imported ?? [];
    expect(imported).toHaveLength(1);
    const entry = imported[0] as { sha256: string };
    const publicDir = join(root, 'assets', 'public', entry.sha256);

    // 导入期（锁内）：只有最小档 480 的 webp/avif；800 档不在。
    let names = (await readdir(publicDir)).sort();
    expect(names).toEqual(['480.avif', '480.webp']);

    // 后台补全（锁外）：显式调用（单测关了路由层自动触发），缓存复用只补缺档。
    const { completePublicVariants } = await import('../../../../apps/studio/src/server/import.js');
    const summary = await completePublicVariants(root, imported);
    expect(summary).toEqual({ completed: 1, failed: 0 });
    names = (await readdir(publicDir)).sort();
    expect(names).toEqual(['480.avif', '480.webp', '800.avif', '800.webp']);
    // 480 档没有被重编码（缓存复用）：mtime 不变太脆，断言文件仍在且非空即可。
    for (const name of names) {
      expect((await stat(join(publicDir, name))).size).toBeGreaterThan(0);
    }
  });

  it('completePublicVariants 对缺原件的条目按张计数失败、不打断其余', async () => {
    const { completePublicVariants } = await import('../../../../apps/studio/src/server/import.js');
    const summary = await completePublicVariants(root, [
      {
        assetId: 'x',
        sha256: 'a'.repeat(64),
        originalPath: 'assets/originals/gone.png',
        workId: null,
      },
    ]);
    expect(summary).toEqual({ completed: 0, failed: 1 });
  });
});
