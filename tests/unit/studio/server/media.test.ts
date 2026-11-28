/**
 * 只读取图通道（studio-http.md §3 的两条路由，ADR-0047 P2）。
 *
 * 走真实 HTTP。`typical` 夹具本身没有 `assets/public/` 派生档，所以：
 * - 派生档用例现场准备一张 1000×600 的 PNG 素材并显式补全派生（导入期只落 480
 *   缩略图档，补全后 480/960/1000 三档齐全——性能批口径，见 import.ts）；
 * - 回退用例用夹具自带的 8×8 素材（无派生档且原件在场）。
 * 缩略图覆盖「未扫描 / 扫描后 / 重新扫描后失效」，LRU 容量直接对 MediaSession 断言。
 *
 * W16 S7 P3（ADR-0078 / D-227）起 v1 项目的 `POST /api/import/apply` 一律版本拒写，
 * 素材准备改走直写器（真实产品写入器 + 产品锁，逐字节复刻导入产物；与
 * build.test.ts 的 seedImportedAsset 同款先例）。
 */

import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { AssetSchema } from '../../../../packages/core-schema/src/index.js';
import {
  planVariants,
  readImageMeta,
  renderVariants,
  sha256File,
} from '../../../../packages/media/src/index.js';
import {
  assetsIndexFilePath,
  canonicalJson,
  originalsDirPath,
  publicDirPath,
  withProjectLock,
  writeTextAtomic,
} from '../../../../packages/project-io/src/index.js';
import { createUlid } from '../../../../packages/skill-cli/src/index.js';

import { makePng, freshDir, startServerOnTypical, stopServer, api } from './helpers.js';
import type { StudioServer } from './helpers.js';

import { MediaSession } from '../../../../apps/studio/src/server/media.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

interface BinaryResponse {
  readonly status: number;
  readonly contentType: string;
  readonly cacheControl: string;
  readonly etag: string;
  readonly bytes: Buffer;
}

let server: StudioServer;
let root: string;
let photosDir: string;
/** 现场导入的宽图：1000×600，派生档为 480 / 960 / 1000。 */
let wideAsset: { id: string; sha256: string };
/** 夹具自带的小图：8×8，无派生档，用来验证回退原件。 */
let tinyAsset: { id: string; sha256: string; originalPath: string };

async function getOn(
  target: StudioServer,
  path: string,
  options: {
    readonly token?: string | null;
    readonly headers?: Readonly<Record<string, string>>;
    readonly method?: 'GET' | 'POST';
  } = {},
): Promise<BinaryResponse> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.token !== null) {
    headers['x-psb-token'] = options.token ?? target.token;
  }
  const response = await fetch(`${target.url}${path}`, {
    method: options.method ?? 'GET',
    headers,
  });
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    cacheControl: response.headers.get('cache-control') ?? '',
    etag: response.headers.get('etag') ?? '',
    bytes: Buffer.from(await response.arrayBuffer()),
  };
}

function getImage(
  path: string,
  options: {
    readonly token?: string | null;
    readonly headers?: Readonly<Record<string, string>>;
    readonly method?: 'GET' | 'POST';
  } = {},
): Promise<BinaryResponse> {
  return getOn(server, path, options);
}

function jsonOf(response: BinaryResponse): Record<string, unknown> {
  return JSON.parse(response.bytes.toString('utf8')) as Record<string, unknown>;
}

/** 按导入产物形状直写一条素材（originals + 导入期最小档派生 + assets.json 追加），全程产品锁内。 */
async function seedImportedAsset(
  projectRoot: string,
  sourcePath: string,
): Promise<{
  assetId: string;
  sha256: string;
  entry: { assetId: string; sha256: string; originalPath: string; workId: null };
}> {
  const sha256 = await sha256File(sourcePath);
  const meta = await readImageMeta(sourcePath);
  const assetId = createUlid();
  const assetsFile = assetsIndexFilePath(projectRoot);
  const seeded = await withProjectLock(projectRoot, { appVersion: '0.0.0-test' }, async () => {
    await mkdir(originalsDirPath(projectRoot), { recursive: true });
    await copyFile(sourcePath, join(originalsDirPath(projectRoot), `${sha256}.png`));
    // 导入期口径：只出最小档缩略图（thumbnailPlan）；完整档由用例显式补全。
    const plan = planVariants(meta);
    const smallest = plan.widths[0];
    await renderVariants(
      {
        absPath: sourcePath,
        sha256,
        outDir: join(publicDirPath(projectRoot), sha256),
        naming: 'public',
      },
      smallest === undefined ? plan : { ...plan, widths: [smallest] },
    );
    const current = JSON.parse(await readFile(assetsFile, 'utf8')) as unknown[];
    const asset = {
      id: assetId,
      sha256,
      bytes: (await stat(sourcePath)).size,
      mime: 'image/png',
      width: meta.width,
      height: meta.height,
      originalPath: `assets/originals/${sha256}.png`,
      importedAt: new Date('2026-11-10T00:00:00.000Z').toISOString(),
      title: 'wide',
      text: {},
      exif: null,
      params: [],
    };
    const parsed = AssetSchema.safeParse(asset);
    expect(parsed.success, '夹具素材应过 AssetSchema').toBe(true);
    current.push(parsed.data);
    await writeTextAtomic(assetsFile, canonicalJson(current));
  });
  expect(seeded.ok, '夹具种子写入应成功').toBe(true);
  return {
    assetId,
    sha256,
    entry: { assetId, sha256, originalPath: `assets/originals/${sha256}.png`, workId: null },
  };
}

beforeAll(async () => {
  const started = await startServerOnTypical('media-routes');
  server = started.server;
  root = started.root;
  const open = await api(server, 'POST', '/api/open', { body: { root } });
  expect(open.json()).toMatchObject({ ok: true });

  const assets = JSON.parse(await readFile(join(root, 'content', 'assets.json'), 'utf8')) as {
    id: string;
    sha256: string;
    originalPath: string;
  }[];
  const first = assets[0] as NonNullable<(typeof assets)[number]>;
  tinyAsset = { id: first.id, sha256: first.sha256, originalPath: first.originalPath };

  photosDir = await freshDir('media-photos');
  await mkdir(photosDir, { recursive: true });
  await writeFile(join(photosDir, 'wide.png'), makePng(1000, 600, 140));

  const scan = await api(server, 'POST', '/api/import/scan', {
    body: { directory: photosDir },
  });
  expect(scan.json()).toMatchObject({ ok: true });

  // 素材准备（直写器，见文件头说明）：HTTP 导入在 v1 已被版本门关闭。
  // 逐字节复刻导入产物：originals 原件 + 导入期只有最小档 480 的派生。
  const widePath = join(photosDir, 'wide.png');
  const seeded = await seedImportedAsset(root, widePath);
  wideAsset = { id: seeded.assetId, sha256: seeded.sha256 };
  // 性能批（站长 2026-10-26 拍板）：导入期只落最小档（480），完整档显式补全——
  // 生产由路由层后台 fire-and-forget，这里同步补齐后再断言回退语义。
  const { completePublicVariants } = await import('../../../../apps/studio/src/server/import.js');
  const summary = await completePublicVariants(root, [seeded.entry]);
  expect(summary).toEqual({ completed: 1, failed: 0 });
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

describe('GET /api/asset/:id/image', () => {
  it('缺省宽度 480：返回 480 档 WebP，带 immutable 缓存头与 ETag', async () => {
    const response = await getImage(`/api/asset/${wideAsset.id}/image`);
    expect(response.status).toBe(200);
    expect(response.contentType).toBe('image/webp');
    expect(response.cacheControl).toBe('private, max-age=86400, immutable');
    expect(response.etag).toBe(`"${wideAsset.sha256}-480"`);
    const expected = await readFile(join(root, 'assets', 'public', wideAsset.sha256, '480.webp'));
    expect(response.bytes.equals(expected)).toBe(true);
  });

  it('缺档回退：1440 取不大于它的最大档（1000），2160 同理', async () => {
    const at1440 = await getImage(`/api/asset/${wideAsset.id}/image?width=1440`);
    expect(at1440.status).toBe(200);
    expect(at1440.etag).toBe(`"${wideAsset.sha256}-1000"`);

    const at2160 = await getImage(`/api/asset/${wideAsset.id}/image?width=2160`);
    expect(at2160.etag).toBe(`"${wideAsset.sha256}-1000"`);
    expect(at2160.bytes.equals(at1440.bytes)).toBe(true);
  });

  it('无派生档 → 回原件（content-type 用 assets.json 的 mime）', async () => {
    const response = await getImage(`/api/asset/${tinyAsset.id}/image?width=960`);
    expect(response.status).toBe(200);
    expect(response.contentType).toBe('image/png');
    expect(response.etag).toBe(`"${tinyAsset.sha256}-original"`);
    const original = await readFile(join(root, tinyAsset.originalPath));
    expect(response.bytes.equals(original)).toBe(true);
  });

  it('宽度白名单：非 480/960/1440/2160 → 200 usage', async () => {
    for (const width of ['640', '0', '-480', '480.5', 'abc', '']) {
      const response = await getImage(`/api/asset/${wideAsset.id}/image?width=${width}`);
      expect(response.status, `width=${width}`).toBe(200);
      expect(jsonOf(response), `width=${width}`).toMatchObject({
        ok: false,
        errorKind: 'usage',
        usage: { arg: 'width' },
      });
    }
  });

  it('未知 id → 200 precondition / not-found', async () => {
    const response = await getImage('/api/asset/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ/image');
    expect(response.status).toBe(200);
    expect(jsonOf(response)).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: 'content/assets.json' },
    });
  });

  it('路径注入：id 里带 ../ 或绝对路径都按未知 id 拒绝，不读项目外文件', async () => {
    for (const id of [
      '..%2F..%2Fproject.json',
      '%2Fetc%2Fpasswd',
      '..%5C..%5Cproject.json',
      '%2e%2e%2f%2e%2e%2fcontent%2fassets.json',
    ]) {
      const response = await getImage(`/api/asset/${id}/image`);
      expect(response.status, id).toBe(200);
      expect(jsonOf(response), id).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-found' },
      });
    }
  });

  it('非法百分号编码 → 404（路由层拒绝，不进业务信封）', async () => {
    const response = await getImage('/api/asset/%E0%A4%A/image');
    expect(response.status).toBe(404);
  });

  it('鉴权：无 token / 错 token → 401；跨源 Origin → 403', async () => {
    const noToken = await getImage(`/api/asset/${wideAsset.id}/image`, { token: null });
    expect(noToken.status).toBe(401);

    const badToken = await getImage(`/api/asset/${wideAsset.id}/image`, {
      token: 'not-the-token',
    });
    expect(badToken.status).toBe(401);

    const crossOrigin = await getImage(`/api/asset/${wideAsset.id}/image`, {
      headers: { origin: 'https://evil.example' },
    });
    expect(crossOrigin.status).toBe(403);
  });

  it('If-None-Match 命中 → 304，只回头；不命中 → 200', async () => {
    const first = await getImage(`/api/asset/${wideAsset.id}/image?width=480`);
    const cached = await getImage(`/api/asset/${wideAsset.id}/image?width=480`, {
      headers: { 'if-none-match': first.etag },
    });
    expect(cached.status).toBe(304);
    expect(cached.etag).toBe(first.etag);
    expect(cached.cacheControl).toBe('private, max-age=86400, immutable');
    expect(cached.bytes).toHaveLength(0);

    const stale = await getImage(`/api/asset/${wideAsset.id}/image?width=480`, {
      headers: { 'if-none-match': '"stale"' },
    });
    expect(stale.status).toBe(200);
    expect(stale.bytes.length).toBeGreaterThan(0);
  });

  it('非 GET → 404', async () => {
    const response = await getImage(`/api/asset/${wideAsset.id}/image`, { method: 'POST' });
    expect(response.status).toBe(404);
  });

  it('未打开项目 → 200 precondition / not-a-project', async () => {
    const fresh = await startServerOnTypical('media-not-open');
    try {
      const response = await fetch(`${fresh.server.url}/api/asset/${wideAsset.id}/image`, {
        headers: { 'x-psb-token': fresh.server.token },
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-a-project' },
      });
    } finally {
      await stopServer(fresh.server, fresh.root);
    }
  });
});

describe('GET /api/import/thumb/:sha', () => {
  it('格式不合法或不在扫描会话 → 200 precondition / not-found', async () => {
    for (const sha of ['a'.repeat(64), 'A'.repeat(64), 'not-a-sha']) {
      const response = await getImage(`/api/import/thumb/${sha}`);
      expect(response.status, sha).toBe(200);
      expect(jsonOf(response), sha).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-found' },
      });
    }
  });

  it('扫描后按 sha 返回 128px WebP，no-store', async () => {
    const response = await getImage(`/api/import/thumb/${wideAsset.sha256}`);
    expect(response.status).toBe(200);
    expect(response.contentType).toBe('image/webp');
    expect(response.cacheControl).toBe('no-store');
    expect(response.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(response.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');

    const again = await getImage(`/api/import/thumb/${wideAsset.sha256}`);
    expect(again.bytes.equals(response.bytes)).toBe(true);
  });

  it('重新扫描后，上一轮扫描的 sha 立即失效', async () => {
    const fresh = await startServerOnTypical('media-thumb-rescan');
    try {
      const open = await api(fresh.server, 'POST', '/api/open', { body: { root: fresh.root } });
      expect(open.json()).toMatchObject({ ok: true });

      const dir = await freshDir('media-thumb-rescan-photos');
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'one.png'), makePng(64, 64, 20));
      const scan = await api(fresh.server, 'POST', '/api/import/scan', {
        body: { directory: dir },
      });
      const scanValue = (scan.json() as { value: { candidates: { sha256: string }[] } }).value;
      const sha = scanValue.candidates[0]?.sha256 as string;

      const before = await getOn(fresh.server, `/api/import/thumb/${sha}`);
      expect(before.status).toBe(200);

      const empty = await freshDir('media-thumb-rescan-empty');
      const rescan = await api(fresh.server, 'POST', '/api/import/scan', {
        body: { directory: empty },
      });
      expect(rescan.json()).toMatchObject({ ok: true });

      const after = await getOn(fresh.server, `/api/import/thumb/${sha}`);
      expect(after.status).toBe(200);
      expect(jsonOf(after)).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-found' },
      });
    } finally {
      await stopServer(fresh.server, fresh.root);
    }
  });
});

describe('MediaSession 缩略图 LRU', () => {
  it('容量满逐出最久未用；命中会把条目移到队尾', () => {
    const session = new MediaSession(2);
    const buffer = (label: string): Buffer => Buffer.from(label);
    session.setThumb('a', buffer('a'));
    session.setThumb('b', buffer('b'));
    expect(session.getThumb('a')?.toString()).toBe('a'); // b 变成最旧
    session.setThumb('c', buffer('c'));
    expect(session.thumbCount).toBe(2);
    expect(session.getThumb('a')?.toString()).toBe('a');
    expect(session.getThumb('b')).toBeUndefined();
    expect(session.getThumb('c')?.toString()).toBe('c');
  });
});
